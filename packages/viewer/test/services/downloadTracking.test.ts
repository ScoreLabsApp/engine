import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { configureDownloadTracking, trackDownload } from '../../src/services/downloadTracking';

describe('downloadTracking', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    configureDownloadTracking(null);
    vi.unstubAllGlobals();
  });

  it('sends nothing until it is configured', () => {
    trackDownload('pdf');

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('posts the format to the lambda downloads endpoint anonymously', () => {
    configureDownloadTracking({ apiUrl: 'https://lambda.test/api', session: null });

    trackDownload('midi');

    expect(fetchMock).toHaveBeenCalledWith('https://lambda.test/api/users/downloads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ format: 'midi' }),
    });
  });

  it('attributes the download with the embedder-supplied JWT', () => {
    configureDownloadTracking({ apiUrl: 'https://lambda.test/api', session: 'jwt-123' });

    trackDownload('musicxml');

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.headers).toEqual({
      'Content-Type': 'application/json',
      Authorization: 'Bearer jwt-123',
    });
  });

  it('swallows network failures so the export is never affected', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));
    configureDownloadTracking({ apiUrl: 'https://lambda.test/api', session: null });

    expect(() => trackDownload('pdf')).not.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
});
