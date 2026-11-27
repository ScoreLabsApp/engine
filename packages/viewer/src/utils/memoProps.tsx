import React, { memo, useRef } from 'react';

/** How far into nested props {@link sameRenderInputs} looks before calling them different. */
const MAX_DEPTH = 6;

/**
 * Whether two prop values would render the same: equal primitives, the same function, or
 * arrays, plain objects and React elements with the same contents, compared recursively.
 *
 * Built for props that are rebuilt on every render of the parent but rarely change — an
 * `sx` object, an icon element, a list of glyph parts. Unsure means different: a function
 * other than the same one, a class instance, or anything nested too deep re-renders.
 */
export function sameRenderInputs(a: unknown, b: unknown, depth = 0): boolean {
  if (Object.is(a, b)) return true;
  if (depth > MAX_DEPTH || !a || !b || typeof a !== 'object' || typeof b !== 'object') {
    return false;
  }
  if (Array.isArray(a)) {
    return (
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((item, i) => sameRenderInputs(item, b[i], depth + 1))
    );
  }
  if (React.isValidElement(a)) {
    return (
      React.isValidElement(b) &&
      a.type === b.type &&
      a.key === b.key &&
      sameRenderInputs(a.props, b.props, depth + 1)
    );
  }

  const plain = (o: object) => {
    const proto = Object.getPrototypeOf(o);
    return proto === Object.prototype || proto === null;
  };
  if (!plain(a) || !plain(b)) return false;
  const keysA = Object.keys(a);
  if (keysA.length !== Object.keys(b).length) return false;
  return keysA.every(
    (k) =>
      Object.prototype.hasOwnProperty.call(b, k) &&
      sameRenderInputs(
        (a as Record<string, unknown>)[k],
        (b as Record<string, unknown>)[k],
        depth + 1,
      ),
  );
}

type AnyFn = (...args: never[]) => unknown;

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  !!v &&
  typeof v === 'object' &&
  !Array.isArray(v) &&
  !React.isValidElement(v) &&
  (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);

/**
 * `props` with every callback — top-level, or one level down in a plain-object prop such as
 * a button `spec` — swapped for a wrapper whose identity never changes and which calls the
 * newest version. A key that holds no function this render passes through as it is, so a
 * check like `!spec.onClick` still sees a handler come and go.
 */
function useStableCallbacks<P extends object>(props: P): P {
  const latest = useRef(props);
  latest.current = props;
  const wrappers = useRef(new Map<string, AnyFn>()).current;

  const wrapperFor = (path: [string] | [string, string]): AnyFn => {
    const id = path.join('.');
    let wrapper = wrappers.get(id);

    if (!wrapper) {
      wrapper = (...args: never[]) => {
        let current: unknown = (latest.current as Record<string, unknown>)[path[0]];
        if (path.length === 2) current = isPlainObject(current) ? current[path[1]] : undefined;
        return typeof current === 'function' ? (current as AnyFn)(...args) : undefined;
      };
      wrappers.set(id, wrapper);
    }
    return wrapper;
  };

  const out: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(props)) {
    if (typeof value === 'function') {
      out[key] = wrapperFor([key]);
    } else if (isPlainObject(value) && Object.values(value).some((v) => typeof v === 'function')) {
      const nested: Record<string, unknown> = {};

      for (const [k, v] of Object.entries(value)) {
        nested[k] = typeof v === 'function' ? wrapperFor([key, k]) : v;
      }
      out[key] = nested;
    } else {
      out[key] = value;
    }
  }
  return out as P;
}

/**
 * `React.memo` for a leaf that its parent re-creates in full on every render — callbacks,
 * `sx` and icon elements included — though what it shows rarely changes. Its callbacks get
 * stable identities that call the newest version ({@link useStableCallbacks}), and it renders
 * again only when the rest of its props differ by content ({@link sameRenderInputs}).
 *
 * The palette is the case in point: it resolves every button afresh on each keystroke, and
 * re-rendering its fifty-odd MUI buttons was a large part of what a keystroke cost.
 */
export function memoByContent<P extends object>(Component: React.ComponentType<P>): React.FC<P> {
  const Inner = memo(Component, (prev, next) => sameRenderInputs(prev, next));

  const Outer: React.FC<P> = (props) => {
    const stable = useStableCallbacks(props);
    return <Inner {...stable} />;
  };
  Outer.displayName = `MemoByContent(${Component.displayName || Component.name || 'Component'})`;
  return Outer;
}
