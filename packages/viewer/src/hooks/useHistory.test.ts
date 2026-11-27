/** @vitest-environment jsdom */
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useHistory } from './useHistory';

describe('useHistory', () => {
  it('should initialize with the provided state', () => {
    const { result } = renderHook(() => useHistory(10));
    expect(result.current.state).toBe(10);
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);
  });

  it('should handle set correctly', () => {
    const { result } = renderHook(() => useHistory(0));
    act(() => {
      result.current.set(1);
    });
    expect(result.current.state).toBe(1);
    expect(result.current.canUndo).toBe(true);
    expect(result.current.canRedo).toBe(false);
  });

  it('should handle undo and redo', () => {
    const { result } = renderHook(() => useHistory(0));
    act(() => {
      result.current.set(1);
    });
    act(() => {
      result.current.set(2);
    });
    expect(result.current.state).toBe(2);

    act(() => {
      result.current.undo();
    });
    expect(result.current.state).toBe(1);
    expect(result.current.canUndo).toBe(true);
    expect(result.current.canRedo).toBe(true);

    act(() => {
      result.current.undo();
    });
    expect(result.current.state).toBe(0);
    expect(result.current.canUndo).toBe(false);

    act(() => {
      result.current.redo();
    });
    expect(result.current.state).toBe(1);
    expect(result.current.canUndo).toBe(true);
    expect(result.current.canRedo).toBe(true);
  });

  it('should clear future on set', () => {
    const { result } = renderHook(() => useHistory(0));
    act(() => {
      result.current.set(1);
    });
    act(() => {
      result.current.undo();
    });
    expect(result.current.canRedo).toBe(true);

    act(() => {
      result.current.set(2);
    });
    expect(result.current.state).toBe(2);
    expect(result.current.canRedo).toBe(false);
  });

  it('should limit history size', () => {
    const { result } = renderHook(() => useHistory(0));

    // Set 55 times
    for (let i = 1; i <= 55; i++) {
      act(() => {
        result.current.set(i);
      });
    }

    expect(result.current.state).toBe(55);

    // Undo 50 times
    for (let i = 0; i < 50; i++) {
      act(() => {
        result.current.undo();
      });
    }
    expect(result.current.canUndo).toBe(false);
    // 55 - 50 = 5. So current state is 5?
    // Wait, the history is [1..50]. [51..55] were added.
    // If limit is 50, then [1..5] were shifted out.
    // So 50 steps in past.
    // Total states = 50 past + 1 present = 51.
    // 55 is present. 54..5 is past (50 items).
    // So 50 undos should get us to 5.
    expect(result.current.state).toBe(5);
  });

  it('should handle reset', () => {
    const { result } = renderHook(() => useHistory(0));
    act(() => {
      result.current.set(1);
    });
    act(() => {
      result.current.reset(100);
    });
    expect(result.current.state).toBe(100);
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);
  });
});

describe('useHistory steps', () => {
  it('counts undo and redo, not edits', () => {
    const { result } = renderHook(() => useHistory(0));
    act(() => result.current.set(1));
    expect(result.current.historyStep).toBe(0);
    act(() => result.current.undo());
    expect(result.current.historyStep).toBe(1);
    act(() => result.current.redo());
    expect(result.current.historyStep).toBe(2);
  });

  it('does not record an edit that changed nothing', () => {
    const { result } = renderHook(() => useHistory({ v: 0 }, (a, b) => a.v === b.v));
    act(() => result.current.set({ v: 0 }));
    expect(result.current.canUndo).toBe(false);
    act(() => result.current.set({ v: 1 }));
    expect(result.current.canUndo).toBe(true);
  });
});
