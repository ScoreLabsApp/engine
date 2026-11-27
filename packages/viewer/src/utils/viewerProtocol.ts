/**
 * Typed `window.postMessage` protocol shared between `@scorelabs/viewer` (iframe) and
 * host applications (`frontend/website`, `apps/mobile`, `apps/extension`).
 */

export type ViewerInboundMessage =
  | { type: 'REQUEST_TOGGLE_PLAY' }
  | { type: 'REQUEST_PAUSE' }
  | { type: 'REQUEST_STOP' }
  | { type: 'REQUEST_SAVE' }
  | { type: 'REQUEST_TURN_IN' }
  | { type: 'REQUEST_PRINT' }
  | { type: 'REQUEST_EXPORT_PDF' }
  | { type: 'REQUEST_EXPORT_MIDI' }
  | { type: 'REQUEST_EXPORT_MUSICXML' }
  | { type: 'REQUEST_OPEN_TRANSPOSE' }
  | { type: 'REQUEST_OPEN_INSTRUMENTS' }
  | { type: 'REQUEST_OPEN_SCORE_INFO' }
  | { type: 'REQUEST_TOGGLE_MIDI' }
  | { type: 'REQUEST_TRANSCRIBE' }
  | { type: 'START_AUDIO_RECORDING' }
  | { type: 'STOP_AUDIO_RECORDING' }
  | { type: 'TOGGLE_EDIT_MODE' }
  | { type: 'SET_EDIT_MODE'; isEditMode: boolean }
  | { type: 'TOGGLE_VIEW_MODE' }
  | { type: 'SET_VIEW_MODE'; viewMode: string }
  | { type: 'TOGGLE_CONDUCTOR_STAGE' }
  | { type: 'SET_THEME'; mode: 'light' | 'dark' }
  | { type: 'SCORE_SAVE_SUCCESS' }
  | { type: 'SCORELABS_PENCIL_UNDO' }
  | { type: 'SCORELABS_AUDIO_SESSION_RESUMED' }
  | { type: 'SCORE_API'; method: string; args?: unknown[] }
  | { type: 'SET_SOURCE_PDF'; bytes: ArrayBuffer | Uint8Array }
  | { type: 'SET_SOURCE_AUDIO'; bytes: ArrayBuffer | Uint8Array; mimeType?: string };

export type ViewerOutboundMessage =
  | { type: 'VIEWER_AUTH_REQUEST' }
  | { type: 'SCORE_PLAYING_STATE'; isPlaying: boolean; isPaused?: boolean }
  | { type: 'SCORE_DIRTY'; isDirty: boolean }
  | { type: 'SCORE_SAVE_SUCCESS' }
  | { type: 'SCORE_MODE'; isEditMode: boolean; isEngraveMode?: boolean }
  | { type: 'SCORE_VIEW_MODE_SYNC'; viewMode: string }
  | { type: 'SCORE_TITLE_CHANGED'; title: string }
  | {
      type: 'SCORE_PARTS_INFO';
      parts: Array<{ name?: string; [key: string]: unknown }>;
      visiblePartIndices?: number[];
      mutedPartIndices?: number[];
      views?: Array<{ id: string; kind: string; name?: string }>;
      activeViewId?: string;
    }
  | { type: 'SCORELABS_NATIVE_SHARE_FILE'; filename: string; mimeType: string; base64: string };
