export const NATIVE_SHARE_FILE_MESSAGE = 'SCORELABS_NATIVE_SHARE_FILE';

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
}

/**
 * True when the viewer runs inside the ScoreLabs iOS / Android Capacitor shell (either directly
 * or inside a same-origin / flagged iframe), where `<a download>` and hidden-iframe `print()`
 * are ignored by the mobile WebView.
 */
export function isNativeMobileViewer(): boolean {
  if (typeof window === 'undefined') return false;

  if (window.location.protocol === 'capacitor:') return true;

  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('nativeApp') === 'true') return true;
  } catch {
    // Ignore malformed query strings
  }

  try {
    const ownCap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
    if (ownCap?.isNativePlatform?.()) return true;

    if (window.parent && window.parent !== window) {
      const parentCap = (window.parent as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
      if (parentCap?.isNativePlatform?.()) return true;
    }
  } catch {
    // Cross-origin parent access throws SecurityError on web embeds — not a native shell
  }

  return false;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const chunks: string[] = [];

  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    chunks.push(String.fromCharCode(...slice));
  }

  return btoa(chunks.join(''));
}

/**
 * Downloads `blob` as `filename` on desktop/mobile web browsers, or forwards it to the Capacitor
 * host shell to open the native iOS / Android Share Sheet (Save to Files, AirDrop, AirPrint, etc.).
 */
export async function triggerViewerBlobDownload(blob: Blob, filename: string): Promise<void> {
  if (isNativeMobileViewer() && typeof window !== 'undefined' && window.parent !== window) {
    const buffer = await blob.arrayBuffer();
    const base64 = arrayBufferToBase64(buffer);
    window.parent.postMessage(
      {
        type: NATIVE_SHARE_FILE_MESSAGE,
        filename,
        mimeType: blob.type || 'application/octet-stream',
        base64,
      },
      '*',
    );
    return;
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
