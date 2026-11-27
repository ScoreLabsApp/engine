import { useCallback, useState } from 'react';

export interface HistoryState<T> {
  past: T[];
  present: T;
  future: T[];
  /** Bumped by every undo and redo that moved, so views can tell those apart from edits. */
  step: number;
}

/**
 * @param isSame When given, a `set` whose value it deems the same as the present replaces the
 *   present without adding a step, so an edit that changed nothing is not one to undo.
 */
export function useHistory<T>(initialState: T | (() => T), isSame?: (a: T, b: T) => boolean) {
  // We use ref for immediate access in callbacks, but state for rendering
  const [state, setState] = useState<HistoryState<T>>(() => {
    const init = typeof initialState === 'function' ? (initialState as () => T)() : initialState;
    return {
      past: [],
      present: init,
      future: [],
      step: 0,
    };
  });

  const canUndo = state.past.length > 0;
  const canRedo = state.future.length > 0;

  const undo = useCallback(() => {
    setState((currentState) => {
      const { past, present, future } = currentState;
      if (past.length === 0) return currentState;

      const previous = past[past.length - 1];
      const newPast = past.slice(0, past.length - 1);

      return {
        past: newPast,
        present: previous,
        future: [present, ...future],
        step: currentState.step + 1,
      };
    });
  }, []);

  const redo = useCallback(() => {
    setState((currentState) => {
      const { past, present, future } = currentState;
      if (future.length === 0) return currentState;

      const next = future[0];
      const newFuture = future.slice(1);

      return {
        past: [...past, present],
        present: next,
        future: newFuture,
        step: currentState.step + 1,
      };
    });
  }, []);

  const set = useCallback(
    (newPresent: T | ((prev: T) => T)) => {
      setState((currentState) => {
        const { past, present } = currentState;
        const resolvedPresent =
          typeof newPresent === 'function' ? (newPresent as (prev: T) => T)(present) : newPresent;

        if (resolvedPresent === present || isSame?.(present, resolvedPresent)) {
          return { ...currentState, present: resolvedPresent };
        }

        // Limit history size if needed (e.g. 50 steps)
        const newPast = [...past, present];

        if (newPast.length > 50) {
          newPast.shift();
        }

        return {
          past: newPast,
          present: resolvedPresent,
          future: [],
          step: currentState.step,
        };
      });
    },
    [isSame],
  );

  const reset = useCallback((newPresent: T) => {
    setState((currentState) => ({
      past: [],
      present: newPresent,
      future: [],
      step: currentState.step,
    }));
  }, []);

  return {
    state: state.present,
    set,
    undo,
    redo,
    canUndo,
    canRedo,
    reset,
    historyStep: state.step,
  };
}
