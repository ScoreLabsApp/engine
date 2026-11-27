/**
 * Records exports a user starts from the viewer's own menus, so the admin Downloads tab counts
 * the standalone viewer as well as the website. The website records the exports it starts
 * itself (its header menu and buttons call into the viewer), so the viewer only reports clicks
 * made inside its own UI and the two never count the same click twice.
 *
 * Off until the app calls `configureDownloadTracking`: the viewer is also an npm library, and
 * a host that mounts it directly must not send anything to ScoreLabs.
 */
import { type ApiSession, apiAuthInit } from '../utils/embedAuth';
import { trackViewerEvent } from './analytics';

/** Export formats the viewer reports. Same names the lambda's `score_downloads` table stores. */
export type DownloadFormat =
  | 'pdf'
  | 'individual_parts'
  | 'musicxml'
  | 'midi'
  | 'mp3'
  | 'json'
  | 'waterfall';

interface DownloadTrackingConfig {
  /** The lambda API base, ending in `/api`. */
  apiUrl: string;
  /** The signed-in user's API session (see `apiSessionOf`). Null for anonymous visitors. */
  session: ApiSession;
}

let config: DownloadTrackingConfig | null = null;

export function configureDownloadTracking(next: DownloadTrackingConfig | null): void {
  config = next;
}

/** Fire-and-forget: a failed report must never block or break the export. */
export function trackDownload(format: DownloadFormat): void {
  trackViewerEvent('export_score', { format, export_origin: 'viewer' });
  if (!config) return;

  fetch(`${config.apiUrl}/users/downloads`, {
    method: 'POST',
    ...apiAuthInit(config.session, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ format }),
  }).catch(() => {
    // Analytics only; the user already has their file or the failure is shown elsewhere.
  });
}
