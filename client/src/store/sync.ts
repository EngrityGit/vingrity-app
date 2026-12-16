import { create } from 'zustand';

interface SyncState {
  online: boolean;
  syncing: boolean;
  waiting: number;          // drafts / photos waiting to go to the server
  failed: number;           // drafts the server refused
  lastSyncedAt: number | null;
  set: (p: Partial<SyncState>) => void;
}

export const useSyncStore = create<SyncState>(set => ({
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  syncing: false, waiting: 0, failed: 0, lastSyncedAt: null,
  set: p => set(p),
}));
