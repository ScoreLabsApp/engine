/** Default source PDF for local split-view design work (override with ?pdf= URL). */
export const DEV_DEFAULT_SOURCE_PDF_URL =
  'https://raw.githubusercontent.com/ScoreLabsApp/public_domain/main/pdf/Qmb5bAUcRUJGM7V1xUhZvkErJ8whzDFfgeJYQH6hhidzJb.pdf';

export function resolveSourcePdfUrl(search?: string): string | null {
  const params = new URLSearchParams(search ?? window.location.search);
  const fromParam = params.get('pdf');

  if (fromParam) {
    try {
      return decodeURIComponent(fromParam);
    } catch {
      return fromParam;
    }
  }

  return null;
}
