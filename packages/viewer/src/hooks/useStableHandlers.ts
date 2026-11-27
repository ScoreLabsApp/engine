import { useMemo, useRef } from 'react';

/**
 * Gives every function in `props` an identity that survives re-renders, while still
 * calling the newest version of that function.
 *
 * A large props object built inline — as the note toolbar's is — hands its child a fresh
 * closure for every callback on every render, so `React.memo` can never match and the
 * whole subtree re-renders whenever anything above it changes. Memoising each callback by
 * hand is the usual answer, but with a hundred of them it is both a large change and an
 * easy one to get subtly wrong.
 *
 * The alternative of simply ignoring function props in a custom `memo` comparator is
 * *not* equivalent: the child would keep the closures it first received, so a button
 * pressed later would act on the score as it was, silently discarding intervening edits.
 * Here the child keeps a stable wrapper, and the wrapper always dispatches to the current
 * closure — so identities are stable and behaviour is always up to date.
 *
 * A key whose value is not a function this render is passed through untouched, so a child
 * testing `props.onFoo && ...` still sees the handler appear and disappear.
 */
export function useStableHandlers<T extends object>(props: T): T {
  const latest = useRef(props);
  latest.current = props;

  const wrappers = useRef(new Map<string, (...args: never[]) => unknown>());

  return useMemo(() => {
    const out: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(props)) {
      if (typeof value !== 'function') {
        out[key] = value;
        continue;
      }

      let wrapper = wrappers.current.get(key);

      if (!wrapper) {
        wrapper = (...args: never[]) => {
          const current = (latest.current as Record<string, unknown>)[key];
          // Still guarded: a handler can be swapped for `undefined` between the render
          // that captured this wrapper and the call.
          return typeof current === 'function'
            ? (current as (...a: never[]) => unknown)(...args)
            : undefined;
        };
        wrappers.current.set(key, wrapper);
      }

      out[key] = wrapper;
    }

    return out as T;
  }, [props]);
}
