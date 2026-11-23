import '@testing-library/jest-dom';

import { registerViewerLanguage } from '../src/i18n/languageLoader';
import { viewerTranslations } from '../src/i18n/translations';

// Preload all 5 languages synchronously in Vitest so component tests rendering
// `<LanguageProvider language="ca">` can assert translated labels without awaiting chunks.
registerViewerLanguage('ca', viewerTranslations.ca);
registerViewerLanguage('es', viewerTranslations.es);
registerViewerLanguage('de', viewerTranslations.de);
registerViewerLanguage('fr', viewerTranslations.fr);

// jsdom ships neither IntersectionObserver nor ResizeObserver, but ScoreCanvas
// uses the first to virtualise pages in Flow mode and the second to track the
// container size. Without these stubs any test that renders ScoreCanvas throws
// "IntersectionObserver is not defined" from inside a passive effect.
// The stubs never fire callbacks, so components keep their initial state -
// ScoreCanvas starts with pages 0 and 1 visible, which is what layout tests expect.
if (typeof globalThis.IntersectionObserver === 'undefined') {
  globalThis.IntersectionObserver = class IntersectionObserver {
    readonly root: Element | Document | null = null;
    readonly rootMargin: string = '';
    readonly thresholds: ReadonlyArray<number> = [];
    constructor(_callback: IntersectionObserverCallback, _options?: IntersectionObserverInit) {}
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords(): IntersectionObserverEntry[] {
      return [];
    }
  } as unknown as typeof globalThis.IntersectionObserver;
}

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    constructor(_callback: ResizeObserverCallback) {}
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof globalThis.ResizeObserver;
}

// jsdom has no Path2D, and the engraved glyphs that are built from SVG path
// data (segno, coda, the trill wave, the jazz inflections) all guard on it and
// silently draw nothing without it. Stubbing it keeps those code paths live in
// tests, so a test asserting "this mark gets drawn" is actually exercising the
// draw rather than passing through a no-op.
if (typeof globalThis.Path2D === 'undefined') {
  globalThis.Path2D = class Path2D {
    constructor(public readonly d?: string) {}
    addPath() {}
  } as unknown as typeof globalThis.Path2D;
}

// Global mock for Canvas getContext (for LayoutUtils.measureText in jsdom)
if (typeof HTMLCanvasElement !== 'undefined') {
  const originalGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (
    this: HTMLCanvasElement,
    type: string,
    options?: unknown,
  ) {
    if (type === '2d') {
      return {
        measureText: (text: string) => ({
          width: text.length * 10,
          actualBoundingBoxAscent: 10,
          actualBoundingBoxDescent: 2,
        }),
        font: '',
        fillText: () => {},
        strokeText: () => {},
        beginPath: () => {},
        moveTo: () => {},
        lineTo: () => {},
        stroke: () => {},
        fill: () => {},
        setLineDash: () => {},
        getLineDash: () => [],
        arc: () => {},
        // Curves and clipping are what the engraved glyphs are actually built
        // from - a clef or a notehead is mostly quadraticCurveTo - so a stub
        // without them makes any test that renders real notation throw.
        quadraticCurveTo: () => {},
        bezierCurveTo: () => {},
        arcTo: () => {},
        rect: () => {},
        clip: () => {},
        ellipse: () => {},
        roundRect: () => {},
        save: () => {},
        restore: () => {},
        fillRect: () => {},
        strokeRect: () => {},
        clearRect: () => {},
        closePath: () => {},
        translate: () => {},
        scale: () => {},
        rotate: () => {},
        transform: () => {},
        setTransform: () => {},
        resetTransform: () => {},
        drawImage: () => {},
        createLinearGradient: () => ({ addColorStop: () => {} }),
        createRadialGradient: () => ({ addColorStop: () => {} }),
      } as unknown as CanvasRenderingContext2D;
    }
    return (
      originalGetContext as (type: string, options?: unknown) => RenderingContext | null
    ).call(this, type, options);
  } as unknown as typeof HTMLCanvasElement.prototype.getContext;
}
