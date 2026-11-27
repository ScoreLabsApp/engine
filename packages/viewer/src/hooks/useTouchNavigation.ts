import { useEffect, useLayoutEffect, useRef } from 'react';

import { classifyTouches, fingersOf } from '../pen/palmGuard';

interface TouchNavigationOptions {
  /**
   * The editor, whose `touch-action` keeps the browser from zooming the page. Only gestures that
   * start on the score are handled; the palette and menus keep their own native scrolling.
   */
  root: HTMLElement | null;
  /** The score's scroll area, the part that zooms and pans. */
  scroller: HTMLElement | null;
  zoom: number;
  /**
   * Sets the zoom. `at` is the screen point that was between the fingers, for the editor to keep
   * under them. The pinch preview stays on screen until the new zoom has been drawn.
   */
  onZoom?: (zoom: number, at: { x: number; y: number }) => void;
  /** Off where the zoom is fixed (performance view, a fitted preview): fingers then only pan. */
  zoomEnabled: boolean;
  /** Page views: a horizontal swipe with nowhere left to scroll turns the page. */
  onSwipePage?: (direction: 1 | -1) => void;
  /** A one-finger swipe turns pages too, unless one finger is writing (Draw). */
  oneFingerSwipe?: boolean;
  /** Quick stationary 2-finger tap on the score (e.g. Undo, matching Procreate/iPadOS). */
  onTwoFingerTap?: () => void;
  /** Quick stationary 3-finger tap on the score (e.g. Redo). */
  onThreeFingerTap?: () => void;
  min?: number;
  max?: number;
}

/** How far the fingers must spread or close before two fingers zoom rather than scroll. */
const PINCH_THRESHOLD = 0.12;
/** Maximum duration and movement for a stationary multi-finger tap (Undo / Redo). */
const MULTI_TAP_MAX_MS = 240;
const MULTI_TAP_SLOP_PX = 12;
/** A swipe that turns the page: this far sideways, mostly sideways, and quick. */
const SWIPE_MIN_PX = 80;
const SWIPE_MAX_MS = 600;
const SWIPE_EDGE_SLACK_PX = 24;
/** Momentum: slower than this (px/ms) stops; this much speed is kept per 16 ms frame. */
const MIN_FLING = 0.25;
const FRICTION = 0.95;
/** Only the last stretch of a drag sets the fling speed. */
const VELOCITY_WINDOW_MS = 100;

interface Sample {
  t: number;
  x: number;
  y: number;
}

interface TwoFingers {
  /** Two fingers pan or pinch; three only ever scroll, so they can't nudge the zoom. */
  fingers: 2 | 3;
  mode: 'pan' | 'zoom';
  startZoom: number;
  startDistance: number;
  /** The finger spacing when zooming began, so the zoom starts from where the fingers are. */
  zoomDistance: number;
  /** The pinch midpoint when zooming began, in the scroller's content coordinates. */
  originX: number;
  originY: number;
  startMidX: number;
  startMidY: number;
  startScrollLeft: number;
  startScrollTop: number;
  startTime: number;
  ratio: number;
  /** True once the fingers pan or pinch beyond stationary tap slop. */
  moved: boolean;
  /** The fingers move the score themselves: the browser was not already scrolling it. */
  pans: boolean;
  samples: Sample[];
}

interface OneFinger {
  x: number;
  y: number;
  t: number;
  scrollLeft: number;
}

/** The centre of the first `n` fingers. */
const centroid = (touches: ArrayLike<Touch>, n: number) => {
  let x = 0;
  let y = 0;

  for (let i = 0; i < n; i++) {
    x += touches[i].clientX;
    y += touches[i].clientY;
  }
  return { x: x / n, y: y / n };
};

const distance = (a: Touch, b: Touch) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);

/**
 * Finger navigation for the score on a touchscreen.
 *
 * - Two fingers scroll, and only zoom once they clearly spread or close: moving them together
 *   never nudges the zoom. The page itself never zooms (its toolbars would grow with it).
 *   While zooming the score is scaled with a CSS transform, which is cheap; the real zoom is set
 *   when the fingers lift, with the point under them kept in place.
 * - Three fingers only scroll — up, down or sideways — whatever their spacing does. With Draw on,
 *   when one finger writes, that is the steady way to move around the score.
 * - A two- or three-finger flick keeps gliding and slows down, like a native one-finger scroll.
 * - In page views, a quick sideways swipe with nowhere further to scroll turns the page.
 */
export function useTouchNavigation({
  root,
  scroller,
  zoom,
  onZoom,
  zoomEnabled,
  onSwipePage,
  oneFingerSwipe = false,
  onTwoFingerTap,
  onThreeFingerTap,
  min = 0.25,
  max = 4,
}: TouchNavigationOptions) {
  const latest = useRef({
    zoom,
    onZoom,
    zoomEnabled,
    onSwipePage,
    oneFingerSwipe,
    onTwoFingerTap,
    onThreeFingerTap,
    min,
    max,
  });
  latest.current = {
    zoom,
    onZoom,
    zoomEnabled,
    onSwipePage,
    oneFingerSwipe,
    onTwoFingerTap,
    onThreeFingerTap,
    min,
    max,
  };
  // The pinch preview (a CSS scale on the score) waiting for the zoom it previews to be drawn.
  const previewRef = useRef<{ clear: () => void; fallback: number } | null>(null);

  // The new zoom is in the page now: drop the preview in the same frame, so the score never
  // flashes back to its old size. Runs before the editor puts the anchor point back in place.
  useLayoutEffect(() => {
    const preview = previewRef.current;

    if (preview) {
      window.clearTimeout(preview.fallback);
      preview.clear();
      previewRef.current = null;
    }
  }, [zoom]);

  useEffect(() => {
    if (!root || !scroller) return;

    let two: TwoFingers | null = null;
    let one: OneFinger | null = null;
    let pendingMultiTap: { fingers: 2 | 3; startTime: number } | null = null;
    let fling = 0;
    const content = () => scroller.firstElementChild as HTMLElement | null;
    const clamp = (z: number) => Math.min(latest.current.max, Math.max(latest.current.min, z));
    const maxScrollLeft = () => scroller.scrollWidth - scroller.clientWidth;

    const resetTransform = () => {
      const el = content();

      if (el) {
        el.style.transform = '';
        el.style.transformOrigin = '';
        el.style.willChange = '';
      }
    };

    const stopFling = () => {
      cancelAnimationFrame(fling);
      fling = 0;
    };

    const startFling = (vx: number, vy: number) => {
      let last = performance.now();

      const step = (now: number) => {
        const dt = Math.min(48, now - last);
        last = now;
        scroller.scrollLeft -= vx * dt;
        scroller.scrollTop -= vy * dt;
        const k = Math.pow(FRICTION, dt / 16);
        vx *= k;
        vy *= k;
        fling = Math.hypot(vx, vy) > 0.02 ? requestAnimationFrame(step) : 0;
      };
      fling = requestAnimationFrame(step);
    };

    /** Sideways swipe: turn the page only if the score could not scroll that way any more. */
    const trySwipe = (dx: number, dy: number, ms: number, scrollLeftAtStart: number) => {
      const turn = latest.current.onSwipePage;
      if (!turn || ms > SWIPE_MAX_MS) return false;
      if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) < 2 * Math.abs(dy)) return false;
      const direction = dx < 0 ? 1 : -1;
      // Room left to scroll that way when the swipe began; a few pixels of overhang don't count.
      const room = direction === 1 ? maxScrollLeft() - scrollLeftAtStart : scrollLeftAtStart;
      if (room > SWIPE_EDGE_SLACK_PX) return false;
      turn(direction);
      return true;
    };

    const inScore = (e: TouchEvent) => scroller.contains(e.target as Node);
    const fingersOnScore = (e: TouchEvent) =>
      fingersOf(e.touches).every((t) => scroller.contains(t.target as Node));

    // The hand resting on the glass while a stylus writes is not a finger: it is left out of
    // every count below, so it neither scrolls nor turns a finger into a pinch or a two-finger tap.
    const onStart = (e: TouchEvent) => {
      classifyTouches(e);
      const touches = fingersOf(e.touches);
      if (touches.length === 0) return;
      stopFling();

      if (touches.length === 1) {
        const t = touches[0];
        one = inScore(e)
          ? { x: t.clientX, y: t.clientY, t: performance.now(), scrollLeft: scroller.scrollLeft }
          : null;
        return;
      }
      one = null;
      pendingMultiTap = null;
      const fingers = touches.length;

      // More than 3 fingers cancels any multi-finger gesture cleanly.
      if (fingers > 3) {
        if (two?.mode === 'zoom') resetTransform();
        two = null;
        return;
      }
      // Fingers on the palette or a menu scroll that, natively; only the score is handled here.
      if ((fingers !== 2 && fingers !== 3) || !fingersOnScore(e)) return;

      // A third finger joining a pinch makes it a scroll: whatever zoom it previewed is dropped.
      if (fingers === 3 && two?.mode === 'zoom') resetTransform();

      const [a, b] = [touches[0], touches[1]];
      const mid = centroid(touches, fingers);
      const d = Math.max(1, distance(a, b));
      two = {
        fingers,
        mode: 'pan',
        startZoom: latest.current.zoom,
        startDistance: d,
        zoomDistance: d,
        originX: 0,
        originY: 0,
        startMidX: mid.x,
        startMidY: mid.y,
        startScrollLeft: scroller.scrollLeft,
        startScrollTop: scroller.scrollTop,
        startTime: two ? two.startTime : performance.now(),
        ratio: 1,
        moved: two ? two.moved : false,
        pans: e.cancelable,
        samples: [{ t: performance.now(), x: mid.x, y: mid.y }],
      };
      // Stops the browser's own pinch and scroll for this gesture; both are done below.
      if (e.cancelable) e.preventDefault();
    };

    const onMove = (e: TouchEvent) => {
      const touches = fingersOf(e.touches);
      if (!two || touches.length < two.fingers) return;
      if (e.cancelable) e.preventDefault();
      const [a, b] = [touches[0], touches[1]];
      const g = two;
      const mid = centroid(touches, g.fingers);
      const d = distance(a, b);

      if (
        Math.hypot(mid.x - g.startMidX, mid.y - g.startMidY) > MULTI_TAP_SLOP_PX ||
        Math.abs(d - g.startDistance) > MULTI_TAP_SLOP_PX
      ) {
        g.moved = true;
      }

      if (
        g.fingers === 2 &&
        g.mode === 'pan' &&
        latest.current.zoomEnabled &&
        latest.current.onZoom &&
        Math.abs(d / g.startDistance - 1) > PINCH_THRESHOLD
      ) {
        // Clearly a pinch: zoom from here, about the point between the fingers now.
        const rect = scroller.getBoundingClientRect();
        g.mode = 'zoom';
        g.moved = true;
        g.zoomDistance = d;
        g.originX = scroller.scrollLeft + mid.x - rect.left;
        g.originY = scroller.scrollTop + mid.y - rect.top;
      }

      if (g.mode === 'zoom') {
        g.ratio = clamp((g.startZoom * d) / g.zoomDistance) / g.startZoom;
        const el = content();

        if (el) {
          el.style.willChange = 'transform';
          el.style.transformOrigin = `${g.originX}px ${g.originY}px`;
          el.style.transform = `scale(${g.ratio})`;
        }
      }

      if (g.pans) {
        scroller.scrollLeft = g.startScrollLeft - (mid.x - g.startMidX);
        scroller.scrollTop = g.startScrollTop - (mid.y - g.startMidY);
      }

      const now = performance.now();
      g.samples.push({ t: now, x: mid.x, y: mid.y });
      while (g.samples.length > 2 && now - g.samples[0].t > VELOCITY_WINDOW_MS) g.samples.shift();
    };

    const endTwo = (g: TwoFingers) => {
      const lastSample = g.samples[g.samples.length - 1];

      if (g.mode === 'zoom') {
        const next = clamp(g.startZoom * g.ratio);

        if (Math.abs(next - g.startZoom) < 0.01) {
          resetTransform();
          return;
        }
        // The preview stays until the zoom lands; if it never does (the editor capped it at the
        // zoom it already had), it goes anyway.
        previewRef.current = {
          clear: resetTransform,
          fallback: window.setTimeout(() => {
            resetTransform();
            previewRef.current = null;
          }, 500),
        };
        latest.current.onZoom?.(next, { x: lastSample.x, y: lastSample.y });
        return;
      }

      const dx = lastSample.x - g.startMidX;
      const dy = lastSample.y - g.startMidY;
      if (trySwipe(dx, dy, performance.now() - g.startTime, g.startScrollLeft)) return;
      if (!g.pans) return; // The browser scrolled, and glides on by itself.

      const first = g.samples[0];
      const dt = lastSample.t - first.t;
      if (dt <= 0 || performance.now() - lastSample.t > VELOCITY_WINDOW_MS) return;
      const vx = (lastSample.x - first.x) / dt;
      const vy = (lastSample.y - first.y) / dt;
      if (Math.hypot(vx, vy) >= MIN_FLING) startFling(vx, vy);
    };

    const fireMultiTap = (fingers: 2 | 3) => {
      if (fingers === 2) latest.current.onTwoFingerTap?.();
      else latest.current.onThreeFingerTap?.();
    };

    const onEnd = (e: TouchEvent) => {
      classifyTouches(e);
      const left = fingersOf(e.touches).length;

      // Lifting any finger ends the gesture; the ones still down do nothing until they lift.
      if (two && left < two.fingers) {
        const g = two;
        two = null;
        const elapsed = performance.now() - g.startTime;

        if (!g.moved && g.mode === 'pan' && elapsed <= MULTI_TAP_MAX_MS) {
          if (left === 0) {
            fireMultiTap(g.fingers);
            return;
          }
          pendingMultiTap = { fingers: g.fingers, startTime: g.startTime };
          return;
        }
        endTwo(g);
        return;
      }

      if (pendingMultiTap && left === 0) {
        const tap = pendingMultiTap;
        pendingMultiTap = null;
        if (performance.now() - tap.startTime <= MULTI_TAP_MAX_MS) {
          fireMultiTap(tap.fingers);
          return;
        }
      }

      if (one && left === 0) {
        const start = one;
        one = null;
        const t = e.changedTouches[0];

        if (t && latest.current.oneFingerSwipe) {
          trySwipe(
            t.clientX - start.x,
            t.clientY - start.y,
            performance.now() - start.t,
            start.scrollLeft,
          );
        }
      }
    };

    const onCancel = () => {
      two = null;
      one = null;
      pendingMultiTap = null;
      resetTransform();
    };

    // iPad Safari zooms the page on its own gesture events whatever touch-action says.
    const onGesture = (e: Event) => e.preventDefault();
    // A wheel or trackpad takes over from a glide still running.
    const onWheel = () => stopFling();

    // On the score only: a listener that can cancel touches makes the browser wait on it before
    // scrolling, so none sits over the palette or the menus.
    scroller.addEventListener('touchstart', onStart, { passive: false });
    scroller.addEventListener('touchmove', onMove, { passive: false });
    scroller.addEventListener('touchend', onEnd);
    scroller.addEventListener('touchcancel', onCancel);
    root.addEventListener('gesturestart', onGesture);
    root.addEventListener('gesturechange', onGesture);
    scroller.addEventListener('wheel', onWheel, { passive: true });

    return () => {
      scroller.removeEventListener('touchstart', onStart);
      scroller.removeEventListener('touchmove', onMove);
      scroller.removeEventListener('touchend', onEnd);
      scroller.removeEventListener('touchcancel', onCancel);
      root.removeEventListener('gesturestart', onGesture);
      root.removeEventListener('gesturechange', onGesture);
      scroller.removeEventListener('wheel', onWheel);
      if (previewRef.current) window.clearTimeout(previewRef.current.fallback);
      previewRef.current = null;
      stopFling();
      resetTransform();
    };
  }, [root, scroller]);
}
