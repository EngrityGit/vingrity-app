import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { api } from './api';
import { idbGet, idbSet, newId } from './offline';
import { useAuthStore } from '../store/auth';
import { toLocalDate } from '../utils/helpers';
import { showToast } from '../components/ui';

/**
 * Clock in / clock out. The shift is kept on this device first, so it works with no signal on site.
 * Every action goes into a small queue that is sent to the server when there is a connection.
 * The server recognises each action by the id made here, so sending one twice does no harm.
 */
export type EntryKind = 'work' | 'travel' | 'standby';
export interface Shift { clientRef: string; jobId: string; jobNumber: string; jobTitle: string; clientName?: string; startedAt: string; entryType: EntryKind; sheetId?: string; synced: boolean }
type Op =
  | { kind: 'in'; clientRef: string; jobId: string; startedAt: string; workDate: string; entryType: EntryKind }
  | { kind: 'out'; clientRef: string; endedAt: string; breakMinutes: number; note: string };

interface State { active: Shift | null; queue: Op[]; ready: boolean; set: (p: Partial<State>) => void }
export const useShift = create<State>(set => ({ active: null, queue: [], ready: false, set: p => set(p) }));

const uid = () => useAuthStore.getState().user?.id || '';
const key = () => `shift:${uid()}`;
const persist = () => { const { active, queue } = useShift.getState(); return idbSet('cache', key(), { active, queue }); };
const isNetwork = (e: any) => e?.network === true || e instanceof TypeError;

let flushing: Promise<{ sheetId?: string }> | null = null;
/** Sends waiting actions in order. Stops quietly when offline. Returns the timesheet id of the last finished shift. */
export function flushShift(): Promise<{ sheetId?: string }> {
  if (flushing) return flushing;
  flushing = (async () => {
    let sheetId: string | undefined;
    while (navigator.onLine && useShift.getState().queue.length) {
      const op = useShift.getState().queue[0];
      try {
        if (op.kind === 'in') {
          const r = await api.clockIn({ jobId: op.jobId, startedAt: op.startedAt, workDate: op.workDate, clientRef: op.clientRef, entryType: op.entryType });
          const a = useShift.getState().active; if (a && a.clientRef === op.clientRef) useShift.setState({ active: { ...a, sheetId: r.sheetId, synced: true } });
        } else sheetId = (await api.clockOut({ clientRef: op.clientRef, endedAt: op.endedAt, breakMinutes: op.breakMinutes, note: op.note })).sheetId;
        useShift.setState(s => ({ queue: s.queue.slice(1) }));
      } catch (e: any) {
        if (isNetwork(e)) break;
        // the server said no and repeating will not change that: drop the action and tell the person why
        useShift.setState(s => ({ queue: s.queue.slice(1), active: op.kind === 'in' && s.active?.clientRef === op.clientRef ? null : s.active }));
        showToast(e?.message || 'Could not save your time', 'error');
      }
      await persist();
    }
    return { sheetId };
  })().finally(() => { flushing = null; });
  return flushing;
}

/** Called when the app opens: restore this device's shift, send anything waiting, and compare with the server. */
export async function loadShift() {
  if (!uid()) return;
  const saved = await idbGet('cache', key());
  useShift.setState({ active: saved?.active ?? null, queue: saved?.queue ?? [], ready: true });
  if (!navigator.onLine) return;
  await flushShift();
  try {
    const { active } = await api.activeShift();
    const local = useShift.getState().active;
    if (active && (!local || local.clientRef !== active.clientRef)) {
      useShift.setState({ active: { clientRef: active.clientRef || newId(), jobId: active.jobId, jobNumber: active.jobNumber, jobTitle: active.jobTitle, clientName: active.clientName, startedAt: active.startedAt, entryType: active.entryType, sheetId: active.timesheetId, synced: true } });
    } else if (!active && local && local.synced && !useShift.getState().queue.length) useShift.setState({ active: null });   // ended on another device
    await persist();
  } catch { /* offline: keep the local copy */ }
}

export async function clockIn(job: { id: string; jobNumber: string; title: string; clientName?: string }, entryType: EntryKind = 'work') {
  if (useShift.getState().active) throw new Error('You are already on the clock. End that first.');
  const now = new Date();
  const clientRef = newId();
  const shift: Shift = { clientRef, jobId: job.id, jobNumber: job.jobNumber, jobTitle: job.title, clientName: job.clientName, startedAt: now.toISOString(), entryType, synced: false };
  useShift.setState(s => ({ active: shift, queue: [...s.queue, { kind: 'in', clientRef, jobId: job.id, startedAt: shift.startedAt, workDate: toLocalDate(now), entryType }] }));
  await persist();
  await flushShift();
}

/** Ends the shift. Returns the timesheet id when the server has it (online), otherwise undefined (saved on the device). */
export async function clockOut(o: { endedAt: string; breakMinutes: number; note: string }): Promise<string | undefined> {
  const a = useShift.getState().active; if (!a) throw new Error('You are not on the clock.');
  useShift.setState(s => ({ active: null, queue: [...s.queue, { kind: 'out', clientRef: a.clientRef, ...o }] }));
  await persist();
  const r = await flushShift();
  return r.sheetId;
}

let started = false;
export function startShiftEngine() {
  if (started) return; started = true;
  loadShift();
  window.addEventListener('online', () => { loadShift(); });
  setInterval(() => { if (navigator.onLine && useShift.getState().queue.length) flushShift(); }, 30_000);
}

/** Re-renders every second so a running timer stays current. */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}
export const timerText = (fromIso: string, now: number) => {
  const s = Math.max(0, Math.floor((now - +new Date(fromIso)) / 1000));
  return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
