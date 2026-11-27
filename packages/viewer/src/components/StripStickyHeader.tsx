import React, { useEffect, useMemo, useRef, useState } from 'react';

import {
  LayoutConfig,
  ScoreLayout,
  StripStickyMetrics,
  computeStripStickyMetrics,
  resolveLayoutConfig,
} from '../../layouts';
import { Score } from '../../models';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';
import { canvasBackingScale } from '../utils/canvasBackingScale';

export interface StripStickyHeaderProps {
  score: Score;
  layout: ScoreLayout;
  layoutConfig: LayoutConfig;
  theme: 'light' | 'dark';
  zoomLevel: number;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  contentWrapperRef: React.RefObject<HTMLDivElement | null>;
  musicFontReady: boolean;
  onStickyWidthChange?: (widthPx: number) => void;
}

/**
 * Sticky left header for Strip view.
 *
 * Stays hidden while the real opening of the system is still on screen; once the user scrolls
 * past it, pins to the left edge of the Strip viewport (via CSS `position: sticky; left: 0`,
 * so horizontal pinning runs on the browser compositor while vertical scroll stays 1:1 with
 * the staves) and dynamically updates to the clef, key signature and time signature active at
 * the leftmost visible measure.
 */
export const StripStickyHeader: React.FC<StripStickyHeaderProps> = ({
  score,
  layout,
  layoutConfig,
  theme,
  zoomLevel,
  scrollContainerRef,
  contentWrapperRef,
  musicFontReady,
  onStickyWidthChange,
}) => {
  const page = layout.pages[0];
  const systemLayout = page?.systemLayouts[0];
  const firstStaff = systemLayout?.staffLayouts[0];

  const resolvedConfig = useMemo(
    () =>
      resolveLayoutConfig({
        ...layoutConfig,
        theme,
        stripMode: true,
        pageless: true,
      }),
    [layoutConfig, theme],
  );

  const baseMetrics = useMemo(() => {
    if (!systemLayout) return null;
    return computeStripStickyMetrics(score, systemLayout, resolvedConfig, 0);
  }, [score, systemLayout, resolvedConfig]);

  const [visible, setVisible] = useState(false);
  const [metrics, setMetrics] = useState<StripStickyMetrics | null>(baseMetrics);

  const visibleRef = useRef(false);
  const metricsRef = useRef<StripStickyMetrics | null>(baseMetrics);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Sync base metrics whenever score/layout/config changes (e.g. toggling hideStripStickyPartNames).
  useEffect(() => {
    metricsRef.current = baseMetrics;
    setMetrics(baseMetrics);
  }, [baseMetrics]);

  // Report current sticky header width in CSS pixels so playback auto-scroll clears it.
  useEffect(() => {
    onStickyWidthChange?.(metrics ? metrics.width * zoomLevel : 0);
    return () => {
      onStickyWidthChange?.(0);
    };
  }, [metrics, zoomLevel, onStickyWidthChange]);

  // Track horizontal scroll to toggle visibility and refresh mid-score clef/key/time changes.
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || !systemLayout || !firstStaff || !baseMetrics) return;

    const realSystemStartX = firstStaff.x - firstStaff.preMeasureLayout.width;
    const stickySystemStartPx = baseMetrics.systemStartX * zoomLevel;

    const syncFromScroll = () => {
      const wrapper = contentWrapperRef.current;
      if (!wrapper) return;

      const contentOffsetLeft =
        wrapper.getBoundingClientRect().left -
        container.getBoundingClientRect().left +
        container.scrollLeft;
      const scrollLeft = container.scrollLeft;

      // Show the sticky header at the exact scroll offset where the real system line aligns
      // with the sticky header's system line (and never before the paper's left edge scrolls off).
      const realSystemStartPx = contentOffsetLeft + realSystemStartX * zoomLevel;
      const triggerScrollLeft = Math.max(
        contentOffsetLeft + 2,
        realSystemStartPx - stickySystemStartPx,
      );

      const nextVisible = scrollLeft >= triggerScrollLeft;

      if (nextVisible !== visibleRef.current) {
        visibleRef.current = nextVisible;
        setVisible(nextVisible);
      }

      if (nextVisible) {
        // Use baseMetrics.width (constant for a layout) so key-signature width changes never
        // feed back into anchorLogicalX and flicker near a barline.
        const anchorLogicalX = Math.max(
          0,
          (scrollLeft - contentOffsetLeft) / Math.max(0.1, zoomLevel) + baseMetrics.width,
        );
        const nextMetrics = computeStripStickyMetrics(
          score,
          systemLayout,
          resolvedConfig,
          anchorLogicalX,
        );

        if (nextMetrics && nextMetrics.stateKey !== metricsRef.current?.stateKey) {
          metricsRef.current = nextMetrics;
          setMetrics(nextMetrics);
        }
      }
    };

    syncFromScroll();
    container.addEventListener('scroll', syncFromScroll, { passive: true });
    window.addEventListener('resize', syncFromScroll, { passive: true });
    return () => {
      container.removeEventListener('scroll', syncFromScroll);
      window.removeEventListener('resize', syncFromScroll);
    };
  }, [
    scrollContainerRef,
    contentWrapperRef,
    score,
    systemLayout,
    firstStaff,
    baseMetrics,
    resolvedConfig,
    zoomLevel,
  ]);

  // Paint the sticky canvas only when its active state, layout, theme, zoom, or font changes.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !page || !systemLayout || !metrics) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const deviceDpr = window.devicePixelRatio || 1;
    const dpr = canvasBackingScale(
      metrics.width,
      page.height,
      deviceDpr * Math.max(0.1, zoomLevel),
    );
    const targetWidth = Math.max(1, Math.round(metrics.width * dpr));
    const targetHeight = Math.max(1, Math.round(page.height * dpr));

    if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
      canvas.width = targetWidth;
      canvas.height = targetHeight;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const renderer = new ScoreRenderer(ctx, resolvedConfig);
    renderer.renderStripStickyHeader(score, systemLayout, metrics, page.height);
  }, [score, page, systemLayout, metrics, resolvedConfig, zoomLevel, musicFontReady]);

  if (!page || !systemLayout || !metrics) return null;

  const isDark = theme === 'dark';
  const displayWidth = metrics.width * zoomLevel;
  const displayHeight = page.height * zoomLevel;

  return (
    <div
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        zIndex: 12,
      }}
    >
      <div
        data-testid="strip-sticky-header"
        data-visible={visible ? 'true' : 'false'}
        style={{
          position: 'sticky',
          left: 0,
          width: displayWidth,
          height: displayHeight,
          opacity: visible ? 1 : 0,
          visibility: visible ? 'visible' : 'hidden',
          boxShadow: visible
            ? isDark
              ? '8px 0 16px -6px rgba(0, 0, 0, 0.55)'
              : '8px 0 16px -6px rgba(15, 23, 42, 0.14)'
            : 'none',
          borderRight: visible
            ? isDark
              ? '1px solid rgba(255, 255, 255, 0.08)'
              : '1px solid rgba(15, 23, 42, 0.08)'
            : 'none',
        }}
      >
        <canvas
          ref={canvasRef}
          style={{
            display: 'block',
            width: displayWidth,
            height: displayHeight,
          }}
        />
      </div>
    </div>
  );
};
