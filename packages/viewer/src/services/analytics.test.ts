// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  VIEWER_ANALYTICS_EVENT,
  VIEWER_ANALYTICS_HELLO,
  VIEWER_ANALYTICS_HOST,
  enableViewerAnalytics,
  flushNoteEntryBatch,
  resetViewerAnalyticsForTests,
  trackEditorAction,
  trackNoteEntry,
  trackViewerEvent,
} from './analytics';

/** Pretend to be embedded: give the window a parent that records what it is sent. */
function embedIn(): { posted: Array<[unknown, string]>; parent: Window } {
  const posted: Array<[unknown, string]> = [];
  const parent = {
    postMessage: (data: unknown, origin: string) => posted.push([data, origin]),
  } as unknown as Window;
  vi.spyOn(window, 'parent', 'get').mockReturnValue(parent);
  return { posted, parent };
}

function hostReplies(parent: Window, origin: string): void {
  window.dispatchEvent(
    new MessageEvent('message', {
      data: { type: VIEWER_ANALYTICS_HOST },
      origin,
      source: parent as unknown as MessageEventSource,
    }),
  );
}

describe('viewer analytics', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetViewerAnalyticsForTests();
  });

  afterEach(() => {
    resetViewerAnalyticsForTests();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('sends nothing until enabled, so library hosts stay silent', () => {
    const { posted } = embedIn();
    trackViewerEvent('playback_start');
    expect(posted).toEqual([]);
  });

  it('queues events until a ScoreLabs host answers, then forwards them to that origin only', () => {
    const { posted, parent } = embedIn();
    enableViewerAnalytics();
    expect(posted).toEqual([[{ type: VIEWER_ANALYTICS_HELLO }, '*']]);

    trackViewerEvent('playback_start', { speed: 1 });
    expect(posted).toHaveLength(1);

    hostReplies(parent, 'https://scorelabs.app');
    expect(posted[1]).toEqual([
      { type: VIEWER_ANALYTICS_EVENT, name: 'playback_start', params: { speed: 1 } },
      'https://scorelabs.app',
    ]);

    trackViewerEvent('instrument_add', { instrument: 'violin' });
    expect(posted[2][1]).toBe('https://scorelabs.app');
  });

  it('ignores a host reply from a page that is not ScoreLabs', () => {
    const { posted, parent } = embedIn();
    enableViewerAnalytics();
    trackViewerEvent('playback_start');

    hostReplies(parent, 'https://evil.example');
    expect(posted).toHaveLength(1);
  });

  it('reports button clicks inside the viewer by their label', () => {
    const { posted, parent } = embedIn();
    enableViewerAnalytics();
    hostReplies(parent, 'https://scorelabs.app');

    const button = document.createElement('button');
    button.setAttribute('aria-label', 'Add instrument');
    document.body.appendChild(button);
    button.click();
    button.click(); // A double click is one click.

    const clicks = posted.filter(([data]) => (data as { name?: string }).name === 'editor_click');
    expect(clicks).toHaveLength(1);
    expect((clicks[0][0] as { params: Record<string, unknown> }).params).toMatchObject({
      element_label: 'Add instrument',
      element_type: 'button',
      ui_context: 'editor',
    });
    button.remove();
  });

  it('prefers canonical data-analytics-label and data-analytics-context on editor clicks', () => {
    const { posted, parent } = embedIn();
    enableViewerAnalytics();
    hostReplies(parent, 'https://scorelabs.app');

    const container = document.createElement('div');
    container.setAttribute('data-analytics-context', 'palette:pitch');
    const button = document.createElement('button');
    button.setAttribute('data-analytics-label', 'sharp');
    button.setAttribute('aria-label', 'Sostingut (#)');
    container.appendChild(button);
    document.body.appendChild(container);

    button.click();

    const clicks = posted.filter(([data]) => (data as { name?: string }).name === 'editor_click');
    expect(clicks).toHaveLength(1);
    expect((clicks[0][0] as { params: Record<string, unknown> }).params).toMatchObject({
      element_label: 'sharp',
      element_type: 'button',
      ui_context: 'palette:pitch',
    });
    container.remove();
  });

  it('falls back to a single-button wrapper aria-label when MUI Tooltip wraps a Box/Span', () => {
    const { posted, parent } = embedIn();
    enableViewerAnalytics();
    hostReplies(parent, 'https://scorelabs.app');

    const tooltipWrapper = document.createElement('span');
    tooltipWrapper.setAttribute('aria-label', 'Metronome');
    const button = document.createElement('button');
    tooltipWrapper.appendChild(button);
    document.body.appendChild(tooltipWrapper);

    button.click();

    const clicks = posted.filter(([data]) => (data as { name?: string }).name === 'editor_click');
    expect(clicks).toHaveLength(1);
    expect((clicks[0][0] as { params: Record<string, unknown> }).params).toMatchObject({
      element_label: 'Metronome',
      element_type: 'button',
      ui_context: 'editor',
    });
    tooltipWrapper.remove();
  });

  it('emits editor_action with action_id and trigger_source', () => {
    const { posted, parent } = embedIn();
    enableViewerAnalytics();
    hostReplies(parent, 'https://scorelabs.app');

    trackEditorAction('staccato', 'keyboard_shortcut');
    trackEditorAction('staccato', 'palette', { palette_tab: 'articulations' });

    const actions = posted.filter(([data]) => (data as { name?: string }).name === 'editor_action');
    expect(actions).toHaveLength(2);
    expect((actions[0][0] as { params: Record<string, unknown> }).params).toEqual({
      action_id: 'staccato',
      trigger_source: 'keyboard_shortcut',
    });
    expect((actions[1][0] as { params: Record<string, unknown> }).params).toEqual({
      action_id: 'staccato',
      trigger_source: 'palette',
      palette_tab: 'articulations',
    });
  });

  it('batches note entries per input_method and flushes after 15s or explicit flush', () => {
    const { posted, parent } = embedIn();
    enableViewerAnalytics();
    hostReplies(parent, 'https://scorelabs.app');

    trackNoteEntry('canvas_mouse', 'note', 2);
    trackNoteEntry('canvas_mouse', 'chord', 1);
    trackNoteEntry('keyboard_shortcut', 'note', 3);
    trackNoteEntry('keyboard_shortcut', 'rest', 1);
    trackNoteEntry('keyboard_shortcut', 'pitch_change', 2);

    const beforeFlush = posted.filter(
      ([data]) => (data as { name?: string }).name === 'note_entry_batch',
    );
    expect(beforeFlush).toHaveLength(0);

    vi.advanceTimersByTime(15_000);

    const afterTimer = posted.filter(
      ([data]) => (data as { name?: string }).name === 'note_entry_batch',
    );
    expect(afterTimer).toHaveLength(2);
    expect((afterTimer[0][0] as { params: Record<string, unknown> }).params).toEqual({
      input_method: 'canvas_mouse',
      note_count: 2,
      rest_count: 0,
      chord_count: 1,
      pitch_change_count: 0,
      total_count: 3,
    });
    expect((afterTimer[1][0] as { params: Record<string, unknown> }).params).toEqual({
      input_method: 'keyboard_shortcut',
      note_count: 3,
      rest_count: 1,
      chord_count: 0,
      pitch_change_count: 2,
      total_count: 6,
    });

    trackNoteEntry('virtual_keyboard', 'note', 1);
    flushNoteEntryBatch();

    const afterExplicitFlush = posted.filter(
      ([data]) => (data as { name?: string }).name === 'note_entry_batch',
    );
    expect(afterExplicitFlush).toHaveLength(3);
    expect((afterExplicitFlush[2][0] as { params: Record<string, unknown> }).params).toEqual({
      input_method: 'virtual_keyboard',
      note_count: 1,
      rest_count: 0,
      chord_count: 0,
      pitch_change_count: 0,
      total_count: 1,
    });
  });
});
