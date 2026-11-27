/**
 * Offline-first IndexedDB cache & pending-sync queue for ScoreLabs scores.
 *
 * - `cacheScoreSnapshot` stores every loaded/saved score locally so reopening a score
 *   without internet (on stage, on flights, or in Wi-Fi-dead rehearsal rooms) works seamlessly.
 * - `enqueueOfflineSave` queues unsynced edits while offline; when connectivity returns,
 *   the host app flushes the queue via `listPendingOfflineSaves` / `clearPendingOfflineSave`.
 * - Falls back cleanly to an in-memory Map in environments without IndexedDB (jsdom/SSR).
 */

export interface CachedScoreSnapshot {
  scoreId: string;
  data: unknown;
  title?: string;
  updatedAt: number;
}

export interface PendingOfflineSave {
  scoreId: string;
  xml: string;
  json: unknown;
  instrumentSettings?: unknown;
  layoutConfig?: unknown;
  quickEdit?: boolean;
  queuedAt: number;
}

const DB_NAME = 'scorelabs_offline_v1';
const DB_VERSION = 1;
const SNAPSHOTS_STORE = 'score_snapshots';
const PENDING_SAVES_STORE = 'pending_saves';

const memorySnapshots = new Map<string, CachedScoreSnapshot>();
const memoryPendingSaves = new Map<string, PendingOfflineSave>();

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.resolve(null);
  }

  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);

      req.onupgradeneeded = () => {
        const db = req.result;

        if (!db.objectStoreNames.contains(SNAPSHOTS_STORE)) {
          db.createObjectStore(SNAPSHOTS_STORE, { keyPath: 'scoreId' });
        }
        if (!db.objectStoreNames.contains(PENDING_SAVES_STORE)) {
          db.createObjectStore(PENDING_SAVES_STORE, { keyPath: 'scoreId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

export async function cacheScoreSnapshot(
  scoreId: string,
  data: unknown,
  title?: string,
): Promise<void> {
  if (!scoreId) return;
  const record: CachedScoreSnapshot = { scoreId, data, title, updatedAt: Date.now() };
  memorySnapshots.set(scoreId, record);

  const db = await openOfflineDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(SNAPSHOTS_STORE, 'readwrite');
      tx.objectStore(SNAPSHOTS_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadCachedScoreSnapshot(
  scoreId: string,
): Promise<CachedScoreSnapshot | null> {
  if (!scoreId) return null;

  const db = await openOfflineDb();

  if (db) {
    const found = await new Promise<CachedScoreSnapshot | null>((resolve) => {
      try {
        const tx = db.transaction(SNAPSHOTS_STORE, 'readonly');
        const req = tx.objectStore(SNAPSHOTS_STORE).get(scoreId);
        req.onsuccess = () => resolve((req.result as CachedScoreSnapshot | undefined) ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (found) return found;
  }

  return memorySnapshots.get(scoreId) ?? null;
}

export async function enqueueOfflineSave(
  save: Omit<PendingOfflineSave, 'queuedAt'>,
): Promise<void> {
  if (!save.scoreId) return;
  const record: PendingOfflineSave = { ...save, queuedAt: Date.now() };
  memoryPendingSaves.set(save.scoreId, record);

  // Also keep the cached snapshot in sync with the latest offline edit.
  await cacheScoreSnapshot(save.scoreId, save.json);

  const db = await openOfflineDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(PENDING_SAVES_STORE, 'readwrite');
      tx.objectStore(PENDING_SAVES_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function listPendingOfflineSaves(): Promise<PendingOfflineSave[]> {
  const db = await openOfflineDb();

  if (db) {
    const records = await new Promise<PendingOfflineSave[] | null>((resolve) => {
      try {
        const tx = db.transaction(PENDING_SAVES_STORE, 'readonly');
        const req = tx.objectStore(PENDING_SAVES_STORE).getAll();
        req.onsuccess = () => resolve((req.result as PendingOfflineSave[] | undefined) ?? []);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (records) return records.sort((a, b) => a.queuedAt - b.queuedAt);
  }

  return Array.from(memoryPendingSaves.values()).sort((a, b) => a.queuedAt - b.queuedAt);
}

export async function clearPendingOfflineSave(scoreId: string): Promise<void> {
  if (!scoreId) return;
  memoryPendingSaves.delete(scoreId);

  const db = await openOfflineDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(PENDING_SAVES_STORE, 'readwrite');
      tx.objectStore(PENDING_SAVES_STORE).delete(scoreId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
