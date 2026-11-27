// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import {
  cacheScoreSnapshot,
  clearPendingOfflineSave,
  enqueueOfflineSave,
  listPendingOfflineSaves,
  loadCachedScoreSnapshot,
} from './offlineCache';

describe('offlineCache', () => {
  it('caches and restores score snapshots offline', async () => {
    const payload = { title: 'Moonlight', parts: [] };
    await cacheScoreSnapshot('score-offline-1', payload, 'Moonlight');

    const loaded = await loadCachedScoreSnapshot('score-offline-1');
    expect(loaded).not.toBeNull();
    expect(loaded?.scoreId).toBe('score-offline-1');
    expect(loaded?.data).toEqual(payload);
    expect(loaded?.title).toBe('Moonlight');
  });

  it('queues pending offline saves, keeps snapshots updated, and clears after sync', async () => {
    const json = { title: 'Edited Offline', parts: [{ id: 'p1' }] };
    await enqueueOfflineSave({
      scoreId: 'score-offline-2',
      xml: '<score-partwise/>',
      json,
    });

    const pending = await listPendingOfflineSaves();
    expect(pending.some((p) => p.scoreId === 'score-offline-2')).toBe(true);

    const snapshot = await loadCachedScoreSnapshot('score-offline-2');
    expect(snapshot?.data).toEqual(json);

    await clearPendingOfflineSave('score-offline-2');
    const afterClear = await listPendingOfflineSaves();
    expect(afterClear.some((p) => p.scoreId === 'score-offline-2')).toBe(false);
  });
});
