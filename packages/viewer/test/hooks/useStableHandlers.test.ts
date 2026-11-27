import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useStableHandlers } from '../../src/hooks/useStableHandlers';

describe('useStableHandlers', () => {
  it('keeps a handler identity stable across renders', () => {
    const { result, rerender } = renderHook(({ n }) => useStableHandlers({ onGo: () => n }), {
      initialProps: { n: 1 },
    });

    const first = result.current.onGo;
    rerender({ n: 2 });

    expect(result.current.onGo).toBe(first);
  });

  it('calls the newest closure, not the one captured first', () => {
    const { result, rerender } = renderHook(({ n }) => useStableHandlers({ onGo: () => n }), {
      initialProps: { n: 1 },
    });

    const captured = result.current.onGo;
    rerender({ n: 2 });

    // The whole point: holding the old identity must not mean holding old state.
    expect(captured()).toBe(2);
  });

  it('passes non-function values straight through', () => {
    const list = [1, 2, 3];
    const { result } = renderHook(() => useStableHandlers({ list, count: 3, flag: false }));

    expect(result.current.list).toBe(list);
    expect(result.current.count).toBe(3);
    expect(result.current.flag).toBe(false);
  });

  it('lets a handler disappear, so optional-callback checks still work', () => {
    const { result, rerender } = renderHook(
      ({ on }: { on?: () => number }) => useStableHandlers({ onGo: on }),
      { initialProps: { on: () => 1 } as { on?: () => number } },
    );

    expect(typeof result.current.onGo).toBe('function');
    rerender({ on: undefined });
    expect(result.current.onGo).toBeUndefined();
  });

  it('does not throw when a handler is removed after a wrapper was handed out', () => {
    const { result, rerender } = renderHook(
      ({ on }: { on?: () => number }) => useStableHandlers({ onGo: on }),
      { initialProps: { on: () => 1 } as { on?: () => number } },
    );

    const captured = result.current.onGo!;
    rerender({ on: undefined });

    expect(() => captured()).not.toThrow();
    expect(captured()).toBeUndefined();
  });

  it('reuses the same wrapper when a handler comes back', () => {
    const { result, rerender } = renderHook(
      ({ on }: { on?: () => number }) => useStableHandlers({ onGo: on }),
      { initialProps: { on: () => 1 } as { on?: () => number } },
    );

    const first = result.current.onGo;
    rerender({ on: undefined });
    rerender({ on: () => 5 });

    expect(result.current.onGo).toBe(first);
    expect(result.current.onGo!()).toBe(5);
  });

  it('keeps every handler stable when only a value prop changes', () => {
    const { result, rerender } = renderHook(
      ({ v }) => useStableHandlers({ a: () => 1, b: () => 2, value: v }),
      { initialProps: { v: 'x' } },
    );

    const { a, b } = result.current;
    rerender({ v: 'y' });

    expect(result.current.a).toBe(a);
    expect(result.current.b).toBe(b);
    expect(result.current.value).toBe('y');
  });

  it('forwards arguments and return values', () => {
    const { result } = renderHook(() =>
      useStableHandlers({ add: (a: number, b: number) => a + b }),
    );

    expect(result.current.add(2, 3)).toBe(5);
  });
});
