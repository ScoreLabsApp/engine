// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  cleanupLegacyAutosaves,
  clearScoreDraft,
  getScoreDraft,
  saveScoreDraft,
  saveScoreDraftSyncFallback,
} from '../../src/utils/draftStorage';

describe('draftStorage', () => {
  let store: Record<string, string> = {};

  beforeEach(() => {
    store = {};
    const mockStorage = {
      getItem: vi.fn((key: string) => store[key] ?? null),
      setItem: vi.fn((key: string, val: string) => {
        store[key] = val;
      }),
      removeItem: vi.fn((key: string) => {
        delete store[key];
      }),
      clear: vi.fn(() => {
        store = {};
      }),
      key: vi.fn((i: number) => Object.keys(store)[i] ?? null),
      get length() {
        return Object.keys(store).length;
      },
    };

    vi.stubGlobal('localStorage', mockStorage);
    vi.restoreAllMocks();
  });

  describe('cleanupLegacyAutosaves', () => {
    it('removes other autosave keys but preserves the specified score', () => {
      localStorage.setItem('scorelabs-autosave-score-1', JSON.stringify({ title: 'One' }));
      localStorage.setItem('scorelabs-autosave-score-2', JSON.stringify({ title: 'Two' }));
      localStorage.setItem('unrelated-key', 'keep-me');

      cleanupLegacyAutosaves('score-1');

      expect(localStorage.getItem('scorelabs-autosave-score-1')).not.toBeNull();
      expect(localStorage.getItem('scorelabs-autosave-score-2')).toBeNull();
      expect(localStorage.getItem('unrelated-key')).toBe('keep-me');
    });

    it('removes all autosave keys when no preserveScoreId is given', () => {
      localStorage.setItem('scorelabs-autosave-score-1', JSON.stringify({ title: 'One' }));
      localStorage.setItem('scorelabs-autosave-score-2', JSON.stringify({ title: 'Two' }));

      cleanupLegacyAutosaves();

      expect(localStorage.getItem('scorelabs-autosave-score-1')).toBeNull();
      expect(localStorage.getItem('scorelabs-autosave-score-2')).toBeNull();
    });
  });

  describe('saveScoreDraftSyncFallback', () => {
    it('saves draft to localStorage successfully', () => {
      const data = { title: 'Test Score', measures: [1, 2, 3] };
      saveScoreDraftSyncFallback('score-123', data);

      const saved = localStorage.getItem('scorelabs-autosave-score-123');
      expect(saved).not.toBeNull();
      expect(JSON.parse(saved!)).toEqual(data);
    });

    it('handles QuotaExceededError without throwing', () => {
      const setItemSpy = vi.spyOn(localStorage, 'setItem');
      setItemSpy.mockImplementation(() => {
        const error = new Error('Quota exceeded');
        error.name = 'QuotaExceededError';
        throw error;
      });

      expect(() => {
        saveScoreDraftSyncFallback('huge-score', { large: 'data' });
      }).not.toThrow();
    });
  });

  describe('saveScoreDraft and getScoreDraft', () => {
    it('can save and retrieve a draft', async () => {
      const data = { title: 'Async Score', id: 'score-abc' };
      await saveScoreDraft('score-abc', data);

      const retrieved = await getScoreDraft('score-abc');
      expect(retrieved).toEqual(data);
    });

    it('clears a draft properly', async () => {
      const data = { title: 'To Delete' };
      await saveScoreDraft('score-del', data);
      await clearScoreDraft('score-del');

      const retrieved = await getScoreDraft('score-del');
      expect(retrieved).toBeNull();
    });
  });
});
