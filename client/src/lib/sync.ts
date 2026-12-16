import { api } from './api';
import { allDrafts, idbDel, idbGet, idbSet, idbAll, LocalDraft, LocalPhoto, photosFor } from './offline';
import { useSyncStore } from '../store/sync';
import { useAuthStore } from '../store/auth';

/**
 * Sync engine. Everything the technician does is written to this device first.
 * Whenever there is a connection, drafts are created / updated on the server, then photos are uploaded,
 * then (if the technician pressed Submit while offline) the report is submitted.
 * Every call can be repeated safely: the server recognises the report and each photo by the ids made on the device.
 */

type Listener = (localId: string, serverId: string | null) => void;
const listeners = new Set<Listener>();
export const onSynced = (fn: Listener) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

const running = new Map<string, Promise<SyncResult>>();
export type SyncResult = { status: 'synced' | 'offline' | 'blocked' | 'error' | 'needs-job'; serverId?: string | null; submitted?: boolean; message?: string };

export const isNetworkError = (e: unknown) => (e as any)?.network === true || (e instanceof TypeError) || /failed to fetch|network|offline|load failed/i.test((e as Error)?.message || '');

export async function refreshSyncStatus() {
  const uid = useAuthStore.getState().user?.id;
  const drafts = (await allDrafts(uid)).filter(d => d.userId === uid);
  const photos = await idbAll<LocalPhoto>('photos');
  const ids = new Set(drafts.map(d => d.localId));
  const waiting = drafts.filter(d => (d.dirty || d.wantSubmit) && !d.error).length + photos.filter(p => ids.has(p.localId) && !drafts.find(d => d.localId === p.localId && d.dirty)).length;
  useSyncStore.getState().set({ waiting, failed: drafts.filter(d => d.error).length });
}

export async function saveDraftLocal(partial: Partial<LocalDraft> & { localId: string }): Promise<LocalDraft> {
  const uid = useAuthStore.getState().user?.id || '';
  const prev = (await idbGet<LocalDraft>('drafts', partial.localId)) || ({ localId: partial.localId, userId: uid, type: 'MT', data: {}, dirty: true, updatedAt: Date.now() } as LocalDraft);
  const next: LocalDraft = { ...prev, ...partial, dirty: partial.dirty ?? true, updatedAt: Date.now(), error: partial.error === undefined ? (partial.data || partial.technicianSignature !== undefined ? null : prev.error) : partial.error };
  await idbSet('drafts', next.localId, next);
  refreshSyncStatus();
  return next;
}

export function syncDraft(localId: string): Promise<SyncResult> {
  const existing = running.get(localId);
  if (existing) return existing;
  const p = doSync(localId).finally(() => { running.delete(localId); refreshSyncStatus(); });
  running.set(localId, p);
  return p;
}

async function doSync(localId: string): Promise<SyncResult> {
  if (!navigator.onLine) return { status: 'offline' };
  let draft = await idbGet<LocalDraft>('drafts', localId);
  if (!draft) return { status: 'synced' };
  try {
    // 1. report on the server (anything typed while the request runs stays marked as unsynced)
    const settle = async (snap: LocalDraft, patch: Partial<LocalDraft>) => {
      const latest = (await idbGet<LocalDraft>('drafts', localId)) || snap;
      const unchanged = latest.updatedAt === snap.updatedAt;
      draft = { ...latest, ...patch, dirty: unchanged ? false : true, signatureChanged: unchanged ? false : latest.signatureChanged };
      await idbSet('drafts', localId, draft);
    };
    if (!draft.serverId) {
      if (!draft.jobId) return { status: 'needs-job' };
      const snap = draft;
      const r = await api.createReport({ jobId: snap.jobId, type: snap.type, data: snap.data, clientRef: snap.localId, technicianSignature: snap.technicianSignature || undefined });
      await settle(snap, { serverId: r.id });
    } else if (draft.dirty || draft.signatureChanged) {
      const snap = draft;
      const body: any = { data: snap.data };
      if (snap.signatureChanged) body.technicianSignature = snap.technicianSignature ?? null;
      await api.updateReport(snap.serverId!, body);
      await settle(snap, {});
    }

    // 2. photos
    const serverId = draft!.serverId!;
    const photos = await photosFor(localId);
    for (let i = 0; i < photos.length; i += 4) {
      const batch = photos.slice(i, i + 4);
      const files = batch.map(p => new File([p.blob], p.name, { type: p.mime }));
      await api.uploadAttachments(serverId, files, batch.map(p => p.id), batch.map(p => p.note));
      for (const p of batch) await idbDel('photos', p.id);
    }

    // 3. submit, if the technician pressed Submit
    let submitted = false;
    const cur = ((await idbGet<LocalDraft>('drafts', localId)) || draft)!;
    if (cur.wantSubmit && !cur.dirty) {
      await api.updateReport(serverId, { status: 'pending_review' });
      await idbSet('drafts', localId, { ...cur, wantSubmit: false });
      submitted = true;
    }
    useSyncStore.getState().set({ lastSyncedAt: Date.now() });
    listeners.forEach(f => f(localId, serverId));
    // a finished, submitted draft no longer needs to live on the device
    if (submitted) await idbDel('drafts', localId);
    return { status: 'synced', serverId, submitted };
  } catch (e: any) {
    if (isNetworkError(e)) return { status: 'offline' };
    const msg = e?.message || 'Could not sync';
    // 4xx answers will not fix themselves: stop retrying until the technician changes something
    const d = await idbGet<LocalDraft>('drafts', localId);
    if (d) await idbSet('drafts', localId, { ...d, error: msg, wantSubmit: false });
    return { status: 'blocked', message: msg };
  }
}

export async function syncAll(): Promise<void> {
  if (!navigator.onLine || !useAuthStore.getState().user) return;
  const st = useSyncStore.getState();
  if (st.syncing) return;
  st.set({ syncing: true });
  try {
    const uid = useAuthStore.getState().user!.id;
    const drafts = (await allDrafts(uid)).filter(d => !d.error);
    const photoIds = new Set((await idbAll<LocalPhoto>('photos')).map(p => p.localId));
    for (const d of drafts) if (d.dirty || d.signatureChanged || d.wantSubmit || photoIds.has(d.localId)) await syncDraft(d.localId);
  } finally { useSyncStore.getState().set({ syncing: false }); refreshSyncStatus(); }
}

let started = false;
export function startSyncEngine() {
  if (started) return; started = true;
  const set = useSyncStore.getState().set;
  const update = () => { set({ online: navigator.onLine }); if (navigator.onLine) syncAll(); };
  window.addEventListener('online', update);
  window.addEventListener('offline', () => set({ online: false }));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') update(); });
  setInterval(() => { if (navigator.onLine) syncAll(); }, 45_000);
  refreshSyncStatus();
  setTimeout(syncAll, 2000);
}
