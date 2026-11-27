/**
 * Resilient score draft storage.
 *
 * Automatically uses IndexedDB for robust, high-quota, non-blocking storage
 * of complex score JSON structures. Gracefully falls back to localStorage
 * with proactive quota management, LRU eviction, and complete QuotaExceededError
 * suppression so that autosave operations NEVER crash the score editor or React lifecycle.
 */

const DB_NAME = 'scorelabs_viewer_db';
const STORE_NAME = 'autosave_drafts';
const DB_VERSION = 1;
const LS_AUTOSAVE_PREFIX = 'scorelabs-autosave-';

interface DraftRecord {
  scoreId: string;
  data: unknown;
  updatedAt: number;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function getIndexedDB(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.resolve(null);
  }

  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;

        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'scoreId' });
        }
      };

      request.onsuccess = () => {
        resolve(request.result);
      };

      request.onerror = () => {
        console.warn('[DraftStorage] Failed to open IndexedDB, falling back to localStorage');
        resolve(null);
      };

      request.onblocked = () => {
        console.warn('[DraftStorage] IndexedDB open blocked');
        resolve(null);
      };
    } catch (e: unknown) {
      console.warn('[DraftStorage] Error initializing IndexedDB:', e);
      resolve(null);
    }
  });

  return dbPromise;
}

/**
 * Remove legacy autosaves from localStorage to free up browser quota.
 * Optionally preserve a specific scoreId's autosave.
 */
export function cleanupLegacyAutosaves(preserveScoreId?: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;

  try {
    const keysToRemove: string[] = [];
    const preserveKey = preserveScoreId ? `${LS_AUTOSAVE_PREFIX}${preserveScoreId}` : null;

    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);

      if (key && key.startsWith(LS_AUTOSAVE_PREFIX) && key !== preserveKey) {
        keysToRemove.push(key);
      }
    }

    for (const key of keysToRemove) {
      localStorage.removeItem(key);
    }
  } catch (e: unknown) {
    console.warn('[DraftStorage] Error cleaning legacy autosaves:', e);
  }
}

/**
 * Fallback to safely save draft into localStorage without ever crashing the app.
 * Automatically evicts older autosave keys to maximize available space.
 */
export function saveScoreDraftSyncFallback(scoreId: string, scoreData: unknown): void {
  if (typeof window === 'undefined' || !window.localStorage) return;

  const key = `${LS_AUTOSAVE_PREFIX}${scoreId}`;
  let serialized: string;

  try {
    serialized = JSON.stringify(scoreData);
  } catch (e: unknown) {
    console.warn('[DraftStorage] Failed to serialize score data:', e);
    return;
  }

  try {
    // Proactively clean up other score autosaves so this origin's quota is freed
    cleanupLegacyAutosaves(scoreId);
    localStorage.setItem(key, serialized);
  } catch (firstError: unknown) {
    // QuotaExceededError or SecurityError: purge all autosaves and retry once
    console.warn(
      '[DraftStorage] localStorage write failed, purging all autosaves and retrying...',
      firstError,
    );
    try {
      cleanupLegacyAutosaves(); // Purge even current one to free maximal space
      localStorage.setItem(key, serialized);
    } catch (secondError: unknown) {
      // If the score is larger than the 5MB browser quota, do not throw — log and continue
      console.warn(
        '[DraftStorage] Score is too large for localStorage quota. Draft skipped; relying on backend save.',
        secondError,
      );
    }
  }
}

/**
 * Save draft: IndexedDB is preferred (no 5MB limit, async, doesn't freeze UI).
 * Falls back to localStorage with quota protection if IndexedDB is unavailable.
 */
export async function saveScoreDraft(scoreId: string, scoreData: unknown): Promise<void> {
  const db = await getIndexedDB();

  if (db) {
    return new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const record: DraftRecord = {
          scoreId,
          data: scoreData,
          updatedAt: Date.now(),
        };
        const putReq = store.put(record);

        putReq.onsuccess = () => resolve();
        putReq.onerror = () => {
          console.warn('[DraftStorage] IDB put failed, attempting localStorage fallback');
          saveScoreDraftSyncFallback(scoreId, scoreData);
          resolve();
        };

        tx.onerror = () => {
          console.warn('[DraftStorage] IDB transaction failed, attempting localStorage fallback');
          saveScoreDraftSyncFallback(scoreId, scoreData);
          resolve();
        };
      } catch (e: unknown) {
        console.warn('[DraftStorage] Error writing to IndexedDB:', e);
        saveScoreDraftSyncFallback(scoreId, scoreData);
        resolve();
      }
    });
  }

  saveScoreDraftSyncFallback(scoreId, scoreData);
}

/**
 * Retrieve draft for a score if one exists.
 */
export async function getScoreDraft(scoreId: string): Promise<unknown | null> {
  const db = await getIndexedDB();

  if (db) {
    const idbData = await new Promise<unknown | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const getReq = store.get(scoreId);

        getReq.onsuccess = () => {
          const record = getReq.result as DraftRecord | undefined;
          resolve(record ? record.data : null);
        };
        getReq.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (idbData !== null) return idbData;
  }

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = localStorage.getItem(`${LS_AUTOSAVE_PREFIX}${scoreId}`);
      if (raw) return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Clear draft when score is successfully saved to backend.
 */
export async function clearScoreDraft(scoreId: string): Promise<void> {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      localStorage.removeItem(`${LS_AUTOSAVE_PREFIX}${scoreId}`);
    } catch {
      // Ignore
    }
  }

  const db = await getIndexedDB();

  if (db) {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(scoreId);
    } catch {
      // Ignore
    }
  }
}
