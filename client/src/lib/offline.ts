/**
 * Tiny IndexedDB wrapper (no dependencies).
 *  cache  – last good answer of read requests, so lists and reports open without a connection
 *  drafts – reports being written on this device (synced to the server when online)
 *  photos – photos waiting to upload (stored as files, with their notes)
 */
export type StoreName = 'cache' | 'drafts' | 'photos';

let dbp: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB is not available'));
    const req = indexedDB.open('vingrity-offline', 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of ['cache', 'drafts', 'photos']) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

function run<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(db => new Promise<T>((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}

export const idbGet = <T = any>(store: StoreName, key: string) => run<T | undefined>(store, 'readonly', s => s.get(key)).catch(() => undefined);
export const idbSet = (store: StoreName, key: string, value: unknown) => run(store, 'readwrite', s => s.put(value, key)).then(() => true).catch(() => false);
export const idbDel = (store: StoreName, key: string) => run(store, 'readwrite', s => s.delete(key)).then(() => true).catch(() => false);
export const idbAll = <T = any>(store: StoreName): Promise<T[]> => run<T[]>(store, 'readonly', s => s.getAll()).catch(() => []);
export const idbClear = (store: StoreName) => run(store, 'readwrite', s => s.clear()).then(() => true).catch(() => false);

export interface LocalDraft {
  localId: string;                // also sent to the server as clientRef, so a retry can never create a duplicate
  serverId?: string | null;
  userId: string;
  type: string;
  jobId?: string | null;
  jobNumber?: string;
  data: Record<string, any>;
  technicianSignature?: string | null;
  signatureChanged?: boolean;
  wantSubmit?: boolean;
  dirty: boolean;
  updatedAt: number;
  error?: string | null;          // set when the server refused the draft (for example it was approved meanwhile)
}

export interface LocalPhoto {
  id: string;                     // clientRef
  localId: string;
  blob: Blob;
  name: string;
  mime: string;
  note: string;
  rowPhoto?: boolean;             // belongs to a result row (Rail UT), not the general photo list
  addedAt: number;
}

export const newId = () => (crypto as any).randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

export async function allDrafts(userId?: string): Promise<LocalDraft[]> {
  const list = await idbAll<LocalDraft>('drafts');
  return list.filter(d => !userId || d.userId === userId).sort((a, b) => b.updatedAt - a.updatedAt);
}
export async function photosFor(localId: string): Promise<LocalPhoto[]> {
  return (await idbAll<LocalPhoto>('photos')).filter(p => p.localId === localId).sort((a, b) => a.addedAt - b.addedAt);
}
