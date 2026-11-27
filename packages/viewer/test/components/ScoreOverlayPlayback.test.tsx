// @vitest-environment jsdom
import { render } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ScoreLayout } from '../../layouts';
import { DEFAULT_LAYOUT_CONFIG } from '../../layouts/LayoutConfig';
import { ScoreOverlay } from '../../src/components/ScoreOverlay';

describe('ScoreOverlay Playback Cursor Across Pages', () => {
  let rafCallbacks: ((time: number) => void)[] = [];
  let rafIdCounter = 0;

  beforeEach(() => {
    rafCallbacks = [];
    rafIdCounter = 0;
    vi.stubGlobal('requestAnimationFrame', (cb: (time: number) => void) => {
      rafCallbacks.push(cb);
      return ++rafIdCounter;
    });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function triggerAnimationFrame(time = 16) {
    const cbs = [...rafCallbacks];
    rafCallbacks = [];
    cbs.forEach((cb) => cb(time));
  }

  // Create a minimal 2-page layout
  const mockLayout = {
    pages: [
      {
        width: 800,
        height: 1000,
        systemLayouts: [
          {
            y: 100,
            height: 120,
            staffLayouts: [
              {
                partIndex: 0,
                staffIndex: 0,
                measureLayouts: [
                  {
                    measureIndex: 0,
                    x: 50,
                    width: 300,
                    noteLayouts: [],
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        width: 800,
        height: 1000,
        systemLayouts: [
          {
            y: 100,
            height: 120,
            staffLayouts: [
              {
                partIndex: 0,
                staffIndex: 0,
                measureLayouts: [
                  {
                    measureIndex: 1,
                    x: 50,
                    width: 300,
                    noteLayouts: [],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  } as unknown as ScoreLayout;

  const measureToPageMap = new Map<number, number>([
    [0, 0],
    [1, 1],
  ]);

  const mockTimings = [
    { measureIndex: 0, startTime: 0, duration: 4 },
    { measureIndex: 1, startTime: 4, duration: 4 },
  ];

  it('keeps animation frame loop running on page 1 while playback is on page 0, and draws cursor on page 1 when jumping to page 1', () => {
    let currentTime = 1.0; // on measure 0 (page 0)

    const mockAudioPlayer = {
      getCurrentTime: () => currentTime,
      getMeasureTimings: () => mockTimings,
    } as unknown as import('../../audio/AudioPlayer').AudioPlayer;

    const strokesPage0: string[] = [];
    const strokesPage1: string[] = [];

    const mockContextPage0 = {
      clearRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(() => {
        if (mockContextPage0.strokeStyle) {
          strokesPage0.push(String(mockContextPage0.strokeStyle));
        }
      }),
      scale: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      strokeStyle: '',
      lineWidth: 0,
    } as unknown as CanvasRenderingContext2D;

    const mockContextPage1 = {
      clearRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(() => {
        if (mockContextPage1.strokeStyle) {
          strokesPage1.push(String(mockContextPage1.strokeStyle));
        }
      }),
      scale: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      strokeStyle: '',
      lineWidth: 0,
    } as unknown as CanvasRenderingContext2D;

    let canvasCount = 0;
    const canvasContextMap = new Map<HTMLCanvasElement, CanvasRenderingContext2D>();

    const getContextMock = vi.fn(function (this: HTMLCanvasElement) {
      if (!canvasContextMap.has(this)) {
        canvasContextMap.set(this, canvasCount++ === 0 ? mockContextPage0 : mockContextPage1);
      }
      return canvasContextMap.get(this)!;
    });

    HTMLCanvasElement.prototype.getContext =
      getContextMock as unknown as typeof HTMLCanvasElement.prototype.getContext;

    // Render Page 0 overlay
    const { container: container0 } = render(
      <ScoreOverlay
        layout={mockLayout}
        currentPage={0}
        audioPlayer={mockAudioPlayer}
        isPlaying={true}
        layoutConfig={DEFAULT_LAYOUT_CONFIG}
        measureToPageMap={measureToPageMap}
        onPageChange={vi.fn()}
        selection={[]}
        hoveredMeasure={null}
        isEditMode={false}
        dragStart={null}
        dragCurrent={null}
      />,
    );
    const canvas0 = container0.querySelector('canvas')!;
    canvas0.setAttribute('data-test-page', '0');

    // Render Page 1 overlay
    const { container: container1 } = render(
      <ScoreOverlay
        layout={mockLayout}
        currentPage={1}
        audioPlayer={mockAudioPlayer}
        isPlaying={true}
        layoutConfig={DEFAULT_LAYOUT_CONFIG}
        measureToPageMap={measureToPageMap}
        onPageChange={vi.fn()}
        selection={[]}
        hoveredMeasure={null}
        isEditMode={false}
        dragStart={null}
        dragCurrent={null}
      />,
    );
    const canvas1 = container1.querySelector('canvas')!;
    canvas1.setAttribute('data-test-page', '1');

    // On initial mount at time = 1.0 (measure 0, page 0)
    // Page 0 should have stroked the green playback cursor '#33a854'
    expect(strokesPage0).toContain('#33a854');
    // Page 1 should NOT have stroked the green playback cursor
    expect(strokesPage1).not.toContain('#33a854');

    // Crucial check: BOTH page 0 and page 1 MUST have scheduled their next animation frame!
    // (Previously, page 1 returned early and cancelled/stopped its RAF loop)
    expect(rafCallbacks.length).toBe(2);

    // Clear stroke history
    strokesPage0.length = 0;
    strokesPage1.length = 0;

    // Advance playback time to jump to page 1 (time = 5.0s, measure 1, latency offset = 0.1s -> 4.9s)
    currentTime = 5.0;

    // Trigger animation frame for both overlays
    triggerAnimationFrame(32);

    // Now page 1 MUST draw the green playback cursor!
    expect(strokesPage1).toContain('#33a854');
    // Page 0 should NOT draw the green playback cursor on page 0 anymore
    expect(strokesPage0).not.toContain('#33a854');

    // And both overlays must continue scheduling animation frames
    expect(rafCallbacks.length).toBe(2);
  });

  it('correctly maps measure geometry across multiple staves in a system', () => {
    const mockMultiStaffLayout = {
      pages: [
        {
          width: 800,
          height: 1000,
          systemLayouts: [
            {
              y: 100,
              height: 120,
              staffLayouts: [
                {
                  partIndex: 0,
                  staffIndex: 0,
                  measureLayouts: [], // first staff has no measure layout
                },
                {
                  partIndex: 0,
                  staffIndex: 1,
                  measureLayouts: [
                    {
                      measureIndex: 0,
                      x: 60,
                      width: 250,
                      noteLayouts: [],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    } as unknown as ScoreLayout;

    const mockAudioPlayer = {
      getCurrentTime: () => 1.0,
      getMeasureTimings: () => [{ measureIndex: 0, startTime: 0, duration: 4 }],
    } as unknown as import('../../audio/AudioPlayer').AudioPlayer;

    const lines: { x: number; top: number; bottom: number }[] = [];
    const mockContext = {
      clearRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn((x: number, y: number) => {
        lines.push({ x, top: y, bottom: 0 });
      }),
      lineTo: vi.fn((_x: number, y: number) => {
        if (lines.length > 0) lines[lines.length - 1].bottom = y;
      }),
      stroke: vi.fn(),
      scale: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      strokeStyle: '',
      lineWidth: 0,
    } as unknown as CanvasRenderingContext2D;

    HTMLCanvasElement.prototype.getContext = vi.fn(
      () => mockContext,
    ) as unknown as typeof HTMLCanvasElement.prototype.getContext;

    render(
      <ScoreOverlay
        layout={mockMultiStaffLayout}
        currentPage={0}
        audioPlayer={mockAudioPlayer}
        isPlaying={true}
        layoutConfig={DEFAULT_LAYOUT_CONFIG}
        measureToPageMap={new Map([[0, 0]])}
        onPageChange={vi.fn()}
        selection={[]}
        hoveredMeasure={null}
        isEditMode={false}
        dragStart={null}
        dragCurrent={null}
      />,
    );

    expect(lines.length).toBeGreaterThan(0);
    // Verified cursor top and bottom correspond to the whole system height
    expect(lines[0].top).toBe(100);
    expect(lines[0].bottom).toBe(220); // 100 + 120
  });

  it('draws cursor directly at start measure when playback starts from a measure > 0', () => {
    // 2-measure single page layout
    const singlePageLayout = {
      pages: [
        {
          width: 800,
          height: 1000,
          systemLayouts: [
            {
              y: 100,
              height: 120,
              staffLayouts: [
                {
                  partIndex: 0,
                  staffIndex: 0,
                  measureLayouts: [
                    {
                      measureIndex: 0,
                      x: 50,
                      width: 200,
                      noteLayouts: [],
                    },
                    {
                      measureIndex: 1,
                      x: 270,
                      width: 200,
                      noteLayouts: [],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    } as unknown as ScoreLayout;

    // Measure 1 timings: starts at measureIndex: 1, startTime: 0, duration: 4
    let activeTimings = [{ measureIndex: 1, startTime: 0, duration: 4 }];
    let currentTime = 0;

    const mockAudioPlayer = {
      getCurrentTime: () => currentTime,
      getMeasureTimings: () => activeTimings,
    } as unknown as import('../../audio/AudioPlayer').AudioPlayer;

    const lines: { x: number; top: number; bottom: number }[] = [];
    const mockContext = {
      clearRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn((x: number, y: number) => {
        lines.push({ x, top: y, bottom: 0 });
      }),
      lineTo: vi.fn((_x: number, y: number) => {
        if (lines.length > 0) lines[lines.length - 1].bottom = y;
      }),
      stroke: vi.fn(),
      scale: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      strokeStyle: '',
      lineWidth: 0,
    } as unknown as CanvasRenderingContext2D;

    HTMLCanvasElement.prototype.getContext = vi.fn(
      () => mockContext,
    ) as unknown as typeof HTMLCanvasElement.prototype.getContext;

    render(
      <ScoreOverlay
        layout={singlePageLayout}
        currentPage={0}
        audioPlayer={mockAudioPlayer}
        isPlaying={true}
        layoutConfig={DEFAULT_LAYOUT_CONFIG}
        measureToPageMap={
          new Map([
            [0, 0],
            [1, 0],
          ])
        }
        onPageChange={vi.fn()}
        selection={[]}
        hoveredMeasure={null}
        isEditMode={false}
        dragStart={null}
        dragCurrent={null}
      />,
    );

    expect(lines.length).toBeGreaterThan(0);
    // Cursor x should start at measure 1 (x: 270), NOT measure 0 (x: 50)
    expect(lines[0].x).toBe(270);

    // Test transition when switching start measures dynamically
    lines.length = 0;
    activeTimings = [
      { measureIndex: 0, startTime: 0, duration: 4 },
      { measureIndex: 1, startTime: 4, duration: 4 },
    ];
    currentTime = 0;

    triggerAnimationFrame(16);
    expect(lines.length).toBeGreaterThan(0);
    // When timings switch to start at measure 0, cursor x is at measure 0 (x: 50)
    expect(lines[lines.length - 1].x).toBe(50);
  });
});
