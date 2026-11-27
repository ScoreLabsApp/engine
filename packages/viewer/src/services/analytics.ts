/**
 * Google Analytics for the deployed viewer app (viewer.scorelabs.app).
 *
 * The editor and score player run inside a cross-origin iframe, so the website's GA tag sees
 * none of what happens in them — playback, instruments, menus. The viewer used to load its own
 * GA tag instead, which counted every embedded visit twice (once per origin), split each visitor
 * into two users with a self-referral between them, and set cookies without asking, because the
 * consent banner lives on the website.
 *
 * Now, when a ScoreLabs page embeds the viewer, events travel to it over `postMessage` and the
 * website sends them with its own tag, consent and user. Only when nobody answers — the
 * standalone viewer or a third-party embed — does the viewer load GA itself, cookieless
 * (`analytics_storage: denied`), since it has no banner to ask with.
 *
 * Off until `enableViewerAnalytics` runs: the viewer is also an npm library, and a host that
 * mounts it directly must not send anything to ScoreLabs.
 */
import { isEmbedded, isScoreLabsOrigin } from '../utils/embedAuth';

/** Viewer → embedder: "do you forward analytics?" Carries nothing. */
export const VIEWER_ANALYTICS_HELLO = 'VIEWER_ANALYTICS_HELLO';
/** Embedder → viewer: "yes, send me your events." */
export const VIEWER_ANALYTICS_HOST = 'VIEWER_ANALYTICS_HOST';
/** Viewer → embedder: one event for the embedder to send to GA. */
export const VIEWER_ANALYTICS_EVENT = 'VIEWER_ANALYTICS_EVENT';

const MEASUREMENT_ID = 'G-D4TKME7SQQ';
const HANDSHAKE_TIMEOUT_MS = 4000;
const MAX_QUEUED = 50;
/** The same button clicked again within this window is one click (double clicks, key repeat). */
const CLICK_DEDUPE_MS = 300;
const REPEATABLE_CLICK_DEDUPE_MS = 50;
const NOTE_BATCH_FLUSH_MS = 15_000;

export type ViewerAnalyticsParams = Record<string, string | number | boolean | null | undefined>;

export type NoteEntryMethod =
  | 'canvas_mouse'
  | 'canvas_drag'
  | 'keyboard_shortcut'
  | 'virtual_keyboard'
  | 'drum_pad'
  | 'midi_step'
  | 'midi_realtime'
  | 'hum'
  | 'kids_block'
  | 'piano_roll'
  | 'pen';

export type NoteEntryKind = 'note' | 'rest' | 'chord' | 'pitch_change';

export type EditorActionTrigger =
  | 'keyboard_shortcut'
  | 'palette'
  | 'palette_search'
  | 'quick_actions'
  | 'context_menu'
  | 'canvas_double_click'
  | 'top_bar'
  | 'virtual_keyboard'
  // The pen dock a teacher reviews a submission with.
  | 'review_dock'
  // A stylus writing on the score.
  | 'pen'
  // Multi-finger tap gestures on touchscreens (e.g. 2-finger undo, 3-finger redo).
  | 'touch_gesture';

interface NoteBatchCounts {
  note: number;
  rest: number;
  chord: number;
  pitch_change: number;
}

type Mode = 'off' | 'pending' | 'host' | 'direct' | 'debug';

/** gtag's globals, typed here rather than on `Window`: hosts compile this file without our d.ts. */
interface GtagWindow {
  gtag?: (...args: unknown[]) => void;
  dataLayer?: unknown[];
}
const gtagWindow = (): GtagWindow => window as unknown as GtagWindow;

let mode: Mode = 'off';
let hostOrigin: string | null = null;
let queue: Array<[string, ViewerAnalyticsParams]> = [];

const isLocalHost = (): boolean => {
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1' || host.startsWith('192.168.');
};

function send(name: string, params: ViewerAnalyticsParams): void {
  if (mode === 'host' && hostOrigin) {
    window.parent.postMessage({ type: VIEWER_ANALYTICS_EVENT, name, params }, hostOrigin);
  } else if (mode === 'direct') {
    gtagWindow().gtag?.('event', name, params);
  } else if (mode === 'debug') {
    console.debug(`[analytics] ${name}`, params);
  }
}

function flush(): void {
  const pending = queue;
  queue = [];
  for (const [name, params] of pending) send(name, params);
}

/** Load GA in the viewer itself, cookieless, for visits no ScoreLabs page is hosting. */
function startDirect(): void {
  if (isLocalHost()) {
    mode = 'debug';
    flush();
    return;
  }

  const win = gtagWindow();
  const dataLayer = (win.dataLayer = win.dataLayer || []);
  const gtag = function gtag() {
    // gtag.js reads the `arguments` object itself, not an array copy.
    // eslint-disable-next-line prefer-rest-params
    dataLayer.push(arguments);
  } as (...args: unknown[]) => void;
  win.gtag = gtag;
  gtag('consent', 'default', {
    analytics_storage: 'denied',
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
  });
  gtag('js', new Date());
  gtag('config', MEASUREMENT_ID, { viewer_context: isEmbedded() ? 'embed' : 'standalone' });

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}`;
  document.head.appendChild(script);

  mode = 'direct';
  flush();
}

function onHostMessage(event: MessageEvent): void {
  if (event.data?.type !== VIEWER_ANALYTICS_HOST) return;
  if (event.source !== window.parent || !isScoreLabsOrigin(event.origin)) return;
  if (mode !== 'pending') return;

  hostOrigin = event.origin;
  mode = 'host';
  window.removeEventListener('message', onHostMessage);
  flush();
}

/**
 * If a button is wrapped inside a MUI `<Tooltip><Box/span><Button>` or `<Badge>`,
 * MUI places `aria-label` or `title` on the wrapper rather than the `<button>`.
 */
function wrapperTooltipLabel(el: Element): string {
  let node: Element | null = el.parentElement;

  for (let depth = 0; depth < 3 && node; depth += 1) {
    const label = node.getAttribute('aria-label')?.trim() || node.getAttribute('title')?.trim();

    if (label) {
      const buttonsInside = node.querySelectorAll('button, [role="button"], [role="tab"]');
      if (buttonsInside.length <= 1) return label;
    }
    node = node.parentElement;
  }
  return '';
}

/** The label a person (or canonical `data-analytics-label`) would use for the control they clicked. */
function controlLabel(el: Element): string {
  const attribute = (name: string): string => el.getAttribute(name)?.trim() || '';
  const explicit =
    attribute('data-analytics-label') ||
    el.closest('[data-analytics-label]')?.getAttribute('data-analytics-label')?.trim() ||
    '';
  if (explicit) return explicit.slice(0, 60);

  const labelled =
    attribute('aria-label') ||
    attribute('title') ||
    wrapperTooltipLabel(el) ||
    attribute('data-testid') ||
    // Palette toggle buttons are icons whose only name is their value (`eighth`, `sharp`).
    attribute('value');
  if (labelled) return labelled.slice(0, 60);

  // A card's first line is its title; the description underneath only adds noise.
  const html = el as HTMLElement;
  const text = (html.innerText ?? el.textContent ?? '')
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean);
  if (text) return text.slice(0, 60);

  // MUI's auto ids (`:r1a:`, `mui-123`) change every render and say nothing.
  const id = el.id;
  return id && !/^(:r|mui-)/.test(id) ? id : 'unlabelled';
}

function editorContext(control: Element): string {
  const explicit = control
    .closest('[data-analytics-context]')
    ?.getAttribute('data-analytics-context')
    ?.trim();
  if (explicit) return explicit.slice(0, 50);

  const dialog = control.closest('[role="dialog"]');

  if (dialog) {
    const dialogTitle = dialog.querySelector('h2, [id$="-title"]')?.textContent?.trim();
    return `dialog:${(dialogTitle || 'untitled').slice(0, 40)}`;
  }

  if (control.closest('[role="menu"]')) return 'menu';
  return 'editor';
}

let lastClick = { label: '', at: 0 };

function onClick(event: MouseEvent): void {
  const target = event.target as Element | null;
  const control = target?.closest?.(
    'button, a, [role="button"], [role="menuitem"], [role="tab"], [role="option"], [role="switch"], [role="checkbox"]',
  );
  if (!control || control.closest('[data-analytics-ignore]')) return;

  const label = controlLabel(control);
  const now = Date.now();
  const dedupeMs = control.closest('[data-analytics-repeatable]')
    ? REPEATABLE_CLICK_DEDUPE_MS
    : CLICK_DEDUPE_MS;
  if (label === lastClick.label && now - lastClick.at < dedupeMs) return;
  lastClick = { label, at: now };

  const role = control.getAttribute('role');

  trackViewerEvent('editor_click', {
    element_label: label,
    element_type: role || control.tagName.toLowerCase(),
    ui_context: editorContext(control),
  });
}

const noteBatch = new Map<NoteEntryMethod, NoteBatchCounts>();
let noteBatchTimer: number | null = null;

/**
 * Flush any accumulated `trackNoteEntry` counts immediately as `note_entry_batch` events
 * (one event per input method used during the batch window).
 */
export function flushNoteEntryBatch(): void {
  if (noteBatchTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(noteBatchTimer);
    noteBatchTimer = null;
  }
  if (noteBatch.size === 0) return;

  const entries = Array.from(noteBatch.entries());
  noteBatch.clear();

  for (const [method, counts] of entries) {
    const total = counts.note + counts.rest + counts.chord + counts.pitch_change;
    if (total <= 0) continue;
    trackViewerEvent('note_entry_batch', {
      input_method: method,
      note_count: counts.note,
      rest_count: counts.rest,
      chord_count: counts.chord,
      pitch_change_count: counts.pitch_change,
      total_count: total,
    });
  }
}

function onVisibilityChange(): void {
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
    flushNoteEntryBatch();
  }
}

/**
 * Record note/rest/chord entry or pitch drag by input method (`canvas_mouse`,
 * `keyboard_shortcut`, `virtual_keyboard`, `midi_step`, `midi_realtime`, `hum`, etc.).
 * Batched over 15s (and flushed on tab hide/unload) so rapid note entry never floods GA4.
 */
export function trackNoteEntry(
  method: NoteEntryMethod,
  kind: NoteEntryKind = 'note',
  count = 1,
): void {
  if (mode === 'off' || count <= 0) return;

  const existing = noteBatch.get(method) ?? {
    note: 0,
    rest: 0,
    chord: 0,
    pitch_change: 0,
  };
  existing[kind] += count;
  noteBatch.set(method, existing);

  if (noteBatchTimer === null && typeof window !== 'undefined') {
    noteBatchTimer = window.setTimeout(() => {
      noteBatchTimer = null;
      flushNoteEntryBatch();
    }, NOTE_BATCH_FLUSH_MS);
  }
}

/**
 * Record an editor command (`duration:quarter`, `tie`, `slur`, `undo`, `delete`, …)
 * along with how the user triggered it (`keyboard_shortcut`, `palette`, `quick_actions`,
 * `context_menu`, `canvas_double_click`, `top_bar`, etc.).
 */
export function trackEditorAction(
  actionId: string,
  triggerSource: EditorActionTrigger,
  extra: ViewerAnalyticsParams = {},
): void {
  trackViewerEvent('editor_action', {
    action_id: actionId,
    trigger_source: triggerSource,
    ...extra,
  });
}

/**
 * Start sending analytics. Call once, from the deployed app's entry point only.
 *
 * Embedded: asks the parent whether it forwards events, queueing until it answers.
 * Standalone, or an embedder that never answers: loads GA in the viewer, cookieless.
 */
export function enableViewerAnalytics(): void {
  if (mode !== 'off' || typeof window === 'undefined') return;

  document.addEventListener('click', onClick, true);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', flushNoteEntryBatch);

  if (!isEmbedded()) {
    startDirect();
    return;
  }

  mode = 'pending';
  window.addEventListener('message', onHostMessage);
  window.parent.postMessage({ type: VIEWER_ANALYTICS_HELLO }, '*');
  window.setTimeout(() => {
    if (mode !== 'pending') return;
    window.removeEventListener('message', onHostMessage);
    startDirect();
  }, HANDSHAKE_TIMEOUT_MS);
}

/**
 * Record a product event (`playback_start`, `instrument_add`, …). A no-op until
 * `enableViewerAnalytics` has run, so library code may call it freely.
 */
export function trackViewerEvent(name: string, params: ViewerAnalyticsParams = {}): void {
  if (mode === 'off') return;

  if (mode === 'pending') {
    if (queue.length < MAX_QUEUED) queue.push([name, params]);
    return;
  }

  send(name, params);
}

/** For tests: forget everything `enableViewerAnalytics` set up. */
export function resetViewerAnalyticsForTests(): void {
  if (noteBatchTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(noteBatchTimer);
    noteBatchTimer = null;
  }
  noteBatch.clear();
  document.removeEventListener('click', onClick, true);
  document.removeEventListener('visibilitychange', onVisibilityChange);
  window.removeEventListener('pagehide', flushNoteEntryBatch);
  window.removeEventListener('message', onHostMessage);
  mode = 'off';
  hostOrigin = null;
  queue = [];
  lastClick = { label: '', at: 0 };
}
