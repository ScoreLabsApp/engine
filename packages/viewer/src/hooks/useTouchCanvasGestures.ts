import { useEffect, useRef } from 'react';

import { classifyTouches, fingersOf, isPalm, isPalmTouch, isStylusTouch } from '../pen/palmGuard';
import { canvasEventPageCoords } from '../utils/canvasBackingScale';

interface TouchCanvasGesturesOptions {
  /** Scroll container holding all score page canvases. */
  scroller: HTMLElement | null;
  /** Disabled while finger handwriting (`Draw`) is active, so `PenOverlay` owns 1-finger ink. */
  enabled: boolean;
  /** Returns true when `(x, y)` on `pageIndex` hits an already-selected note or handle that should drag immediately (`0ms`). */
  canImmediateDragAt: (x: number, y: number, pageIndex: number) => boolean;
  /** Returns true when `(x, y)` on `pageIndex` hits a rest/staff slot eligible for press-and-slide 1-gesture note entry. */
  canScrubNoteAt?: (x: number, y: number, pageIndex: number) => boolean;
  /** Live preview callback while press-and-sliding vertically across the staff to choose pitch. */
  onScrubPreview?: (x: number, y: number, pageIndex: number) => void;
  /** Commits the scrubbed note at `(x, y)` when the finger lifts. */
  onScrubCommit?: (x: number, y: number, pageIndex: number) => void;
  /** Clears any active scrub preview if cancelled or upgraded to long-press context menu. */
  onScrubCancel?: () => void;
  /** Tracks which input type (`touch`, `pen`, `mouse`) is currently interacting with the score. */
  onPointerTypeChange?: (pointerType: 'touch' | 'pen' | 'mouse') => void;
  currentPage: number;
}

/** Brief hold (ms) on a rest before sliding vertically enters 1-gesture pitch scrubbing. */
const SCRUB_ARM_MS = 180;
/** Stationary finger hold (ms) to open the context menu on tablets/iPad Safari. */
const LONG_PRESS_MS = 430;
/** Maximum finger drift (CSS px) while waiting for a long press. */
const LONG_PRESS_SLOP_PX = 10;
/** Maximum time & distance between two finger taps to synthesize a reliable bar `dblclick`. */
const DOUBLE_TAP_MS = 320;
const DOUBLE_TAP_SLOP_PX = 28;

/**
 * Bridges 1-finger touchscreen gestures onto the score canvas without breaking 1-finger pan:
 *
 * 1. Pressing directly on an already-selected notehead, marking grip, or Engrave handle cancels
 *    native touch-scroll (`preventDefault`) and drives `mousedown` → `mousemove` → `mouseup` so
 *    sliding a finger vertically drags pitch smoothly with live audio.
 * 2. Pressing on unselected music lets 1-finger scrolling glide natively — unless the finger
 *    holds still for `LONG_PRESS_MS`, which opens `ScoreContextMenu` (suppressed natively on iOS).
 * 3. Two taps within `DOUBLE_TAP_MS` & `DOUBLE_TAP_SLOP_PX` fire a clean `dblclick` so double-tapping
 *    a measure reliably selects the whole bar across staves even with slight fingertip drift.
 */
export function useTouchCanvasGestures({
  scroller,
  enabled,
  canImmediateDragAt,
  canScrubNoteAt,
  onScrubPreview,
  onScrubCommit,
  onScrubCancel,
  onPointerTypeChange,
  currentPage,
}: TouchCanvasGesturesOptions): void {
  const latest = useRef({
    enabled,
    canImmediateDragAt,
    canScrubNoteAt,
    onScrubPreview,
    onScrubCommit,
    onScrubCancel,
    onPointerTypeChange,
    currentPage,
  });
  latest.current = {
    enabled,
    canImmediateDragAt,
    canScrubNoteAt,
    onScrubPreview,
    onScrubCommit,
    onScrubCancel,
    onPointerTypeChange,
    currentPage,
  };

  useEffect(() => {
    if (!scroller) return;

    let session: {
      canvas: HTMLCanvasElement;
      pageIndex: number;
      touchId: number;
      startX: number;
      startY: number;
      lastX: number;
      lastY: number;
      mode: 'pending' | 'scrub-armed' | 'scrubbing' | 'dragging' | 'scrolling' | 'longpress-opened';
      scrubTimer?: number;
      longPressTimer?: number;
    } | null = null;

    let lastTap: {
      time: number;
      x: number;
      y: number;
      canvas: HTMLCanvasElement;
    } | null = null;

    let suppressSyntheticMouseUntil = 0;

    const clearTimer = () => {
      if (session?.scrubTimer !== undefined) {
        window.clearTimeout(session.scrubTimer);
        session.scrubTimer = undefined;
      }
      if (session?.longPressTimer !== undefined) {
        window.clearTimeout(session.longPressTimer);
        session.longPressTimer = undefined;
      }
    };

    const dispatchMouse = (
      canvas: HTMLCanvasElement,
      type: 'mousedown' | 'mousemove' | 'mouseup' | 'dblclick' | 'contextmenu',
      clientX: number,
      clientY: number,
    ) => {
      canvas.dispatchEvent(
        new MouseEvent(type, {
          bubbles: true,
          cancelable: true,
          clientX,
          clientY,
          button: type === 'contextmenu' ? 2 : 0,
          buttons: type === 'mousedown' || type === 'mousemove' ? 1 : 0,
        }),
      );
    };

    const onPointerDown = (e: PointerEvent) => {
      // The hand resting while a stylus writes does not make this a touch session.
      if (e.pointerType === 'touch' && isPalm(e)) return;
      const kind = e.pointerType === 'pen' ? 'pen' : e.pointerType === 'touch' ? 'touch' : 'mouse';
      latest.current.onPointerTypeChange?.(kind);
    };

    // Swallow delayed browser-synthesized mouse/click events right after a handled drag or long-press.
    const onSuppressMouse = (e: MouseEvent) => {
      if (e.isTrusted && performance.now() < suppressSyntheticMouseUntil) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (!latest.current.enabled) return;
      classifyTouches(e);
      // The pen, or the hand holding it, landing: not a tap, a hold or a drag — and no reason
      // to end one a finger is making.
      const changed = Array.from(e.changedTouches);
      if (changed.length > 0 && changed.every((t) => isStylusTouch(t) || isPalmTouch(t))) return;
      const fingers = fingersOf(e.touches);

      // Multi-finger touch (pinch-zoom / 2-finger pan / 2-finger undo): abort any 1-finger session cleanly.
      if (fingers.length !== 1) {
        if (session?.mode === 'dragging') {
          dispatchMouse(session.canvas, 'mouseup', session.startX, session.startY);
        } else if (session?.mode === 'scrub-armed' || session?.mode === 'scrubbing') {
          latest.current.onScrubCancel?.();
        }
        clearTimer();
        session = null;
        return;
      }

      const touch = fingers[0] as Touch & { touchType?: string };
      // Apple Pencil touches (`stylus`) are managed by `PenOverlay`, not finger gestures.
      if (touch.touchType === 'stylus') return;

      const target = touch.target as Element | null;
      if (!target || target.tagName !== 'CANVAS') return;
      const canvas = target as HTMLCanvasElement;

      latest.current.onPointerTypeChange?.('touch');

      const pageAttr = canvas.getAttribute('data-page-index');
      const pIdx = pageAttr !== null ? parseInt(pageAttr, 10) : latest.current.currentPage;
      const { x, y } = canvasEventPageCoords(canvas, touch.clientX, touch.clientY);

      if (latest.current.canImmediateDragAt(x, y, pIdx)) {
        if (e.cancelable) e.preventDefault();
        clearTimer();
        session = {
          canvas,
          pageIndex: pIdx,
          touchId: touch.identifier,
          startX: touch.clientX,
          startY: touch.clientY,
          lastX: touch.clientX,
          lastY: touch.clientY,
          mode: 'dragging',
        };
        dispatchMouse(canvas, 'mousedown', touch.clientX, touch.clientY);
        session.longPressTimer = window.setTimeout(() => {
          if (!session || session.mode !== 'dragging') return;
          if (
            Math.hypot(session.lastX - session.startX, session.lastY - session.startY) <=
            LONG_PRESS_SLOP_PX
          ) {
            const { canvas: c, startX, startY } = session;
            session.mode = 'longpress-opened';
            suppressSyntheticMouseUntil = performance.now() + 600;
            if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
              navigator.vibrate(10);
            }
            dispatchMouse(c, 'mouseup', startX, startY);
            dispatchMouse(c, 'contextmenu', startX, startY);
          }
        }, LONG_PRESS_MS);
        return;
      }

      clearTimer();
      session = {
        canvas,
        pageIndex: pIdx,
        touchId: touch.identifier,
        startX: touch.clientX,
        startY: touch.clientY,
        lastX: touch.clientX,
        lastY: touch.clientY,
        mode: 'pending',
      };

      if (latest.current.canScrubNoteAt?.(x, y, pIdx)) {
        session.scrubTimer = window.setTimeout(() => {
          if (!session || session.mode !== 'pending') return;
          session.mode = 'scrub-armed';
          const coords = canvasEventPageCoords(session.canvas, session.lastX, session.lastY);
          latest.current.onScrubPreview?.(coords.x, coords.y, session.pageIndex);
        }, SCRUB_ARM_MS);
      }

      session.longPressTimer = window.setTimeout(() => {
        if (!session || (session.mode !== 'pending' && session.mode !== 'scrub-armed')) return;
        const { canvas: c, startX, startY, mode: prevMode } = session;

        if (prevMode === 'scrub-armed') {
          latest.current.onScrubCancel?.();
        }
        session.mode = 'longpress-opened';
        suppressSyntheticMouseUntil = performance.now() + 600;
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(10);
        }
        dispatchMouse(c, 'contextmenu', startX, startY);
      }, LONG_PRESS_MS);
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!session) return;
      const touch = Array.from(e.touches).find((t) => t.identifier === session?.touchId);
      if (!touch) return;

      session.lastX = touch.clientX;
      session.lastY = touch.clientY;
      const drift = Math.hypot(touch.clientX - session.startX, touch.clientY - session.startY);

      if (session.mode === 'dragging') {
        if (e.cancelable) e.preventDefault();
        if (drift > LONG_PRESS_SLOP_PX) clearTimer();
        dispatchMouse(session.canvas, 'mousemove', touch.clientX, touch.clientY);
        return;
      }

      if (session.mode === 'scrub-armed' || session.mode === 'scrubbing') {
        if (e.cancelable) e.preventDefault();
        if (session.mode === 'scrub-armed' && drift > 6) {
          clearTimer();
          session.mode = 'scrubbing';
        }
        if (session.mode === 'scrubbing') {
          const coords = canvasEventPageCoords(session.canvas, touch.clientX, touch.clientY);
          latest.current.onScrubPreview?.(coords.x, coords.y, session.pageIndex);
        }
        return;
      }

      if (session.mode === 'pending' && drift > LONG_PRESS_SLOP_PX) {
        clearTimer();
        session.mode = 'scrolling';
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (!session) return;
      const ended = Array.from(e.changedTouches).find((t) => t.identifier === session?.touchId);
      if (!ended) return;

      const current = session;
      clearTimer();
      session = null;

      if (current.mode === 'dragging') {
        if (e.cancelable) e.preventDefault();
        suppressSyntheticMouseUntil = performance.now() + 450;
        dispatchMouse(current.canvas, 'mouseup', ended.clientX, ended.clientY);
        return;
      }

      if (current.mode === 'scrubbing') {
        if (e.cancelable) e.preventDefault();
        suppressSyntheticMouseUntil = performance.now() + 450;
        const coords = canvasEventPageCoords(current.canvas, ended.clientX, ended.clientY);
        latest.current.onScrubCommit?.(coords.x, coords.y, current.pageIndex);
        return;
      }

      if (current.mode === 'scrub-armed') {
        latest.current.onScrubCancel?.();
        // Fall through to normal tap handling if user released quickly without sliding.
      }

      if (current.mode === 'longpress-opened') {
        if (e.cancelable) e.preventDefault();
        suppressSyntheticMouseUntil = performance.now() + 450;
        return;
      }

      // Stationary 1-finger tap: check for double-tap so bar selection works reliably on touch.
      if (current.mode === 'pending' || current.mode === 'scrub-armed') {
        const now = performance.now();

        if (
          lastTap &&
          lastTap.canvas === current.canvas &&
          now - lastTap.time <= DOUBLE_TAP_MS &&
          Math.hypot(ended.clientX - lastTap.x, ended.clientY - lastTap.y) <= DOUBLE_TAP_SLOP_PX
        ) {
          lastTap = null;
          // Let the browser's tap select first, or fire dblclick directly on the target point.
          window.setTimeout(() => {
            dispatchMouse(current.canvas, 'dblclick', ended.clientX, ended.clientY);
          }, 0);
        } else {
          lastTap = {
            time: now,
            x: ended.clientX,
            y: ended.clientY,
            canvas: current.canvas,
          };
        }
      }
    };

    const onTouchCancel = () => {
      if (session?.mode === 'scrub-armed' || session?.mode === 'scrubbing') {
        latest.current.onScrubCancel?.();
      }
      clearTimer();
      session = null;
    };

    scroller.addEventListener('pointerdown', onPointerDown, true);
    scroller.addEventListener('touchstart', onTouchStart, { passive: false });
    scroller.addEventListener('touchmove', onTouchMove, { passive: false });
    scroller.addEventListener('touchend', onTouchEnd, { passive: false });
    scroller.addEventListener('touchcancel', onTouchCancel);
    scroller.addEventListener('mousedown', onSuppressMouse, true);
    scroller.addEventListener('mouseup', onSuppressMouse, true);
    scroller.addEventListener('click', onSuppressMouse, true);

    return () => {
      clearTimer();
      scroller.removeEventListener('pointerdown', onPointerDown, true);
      scroller.removeEventListener('touchstart', onTouchStart);
      scroller.removeEventListener('touchmove', onTouchMove);
      scroller.removeEventListener('touchend', onTouchEnd);
      scroller.removeEventListener('touchcancel', onTouchCancel);
      scroller.removeEventListener('mousedown', onSuppressMouse, true);
      scroller.removeEventListener('mouseup', onSuppressMouse, true);
      scroller.removeEventListener('click', onSuppressMouse, true);
    };
  }, [scroller]);
}
