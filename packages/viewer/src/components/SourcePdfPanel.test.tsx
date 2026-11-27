import { render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LanguageProvider } from '../contexts/LanguageContext';
import { SourcePdfPanel } from './SourcePdfPanel';

const mockRender = vi.fn();
const mockGetPage = vi.fn();
const mockGetDocument = vi.fn();

vi.mock('pdfjs-dist', () => ({
  version: '4.0.0',
  GlobalWorkerOptions: { workerSrc: '' },
  getDocument: (...args: unknown[]) => mockGetDocument(...args),
}));

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

describe('SourcePdfPanel', () => {
  const originalResizeObserver = globalThis.ResizeObserver;
  const originalGetContext = HTMLCanvasElement.prototype.getContext;

  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.ResizeObserver = NoopResizeObserver as unknown as typeof ResizeObserver;
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
      setTransform: vi.fn(),
    })) as unknown as typeof HTMLCanvasElement.prototype.getContext;

    mockRender.mockReturnValue({
      promise: Promise.resolve(),
      cancel: vi.fn(),
    });
    mockGetPage.mockResolvedValue({
      getViewport: ({ scale }: { scale: number }) => ({
        width: 600 * scale,
        height: 400 * scale,
      }),
      render: mockRender,
    });
    mockGetDocument.mockReturnValue({
      promise: Promise.resolve({
        numPages: 1,
        getPage: mockGetPage,
      }),
    });
  });

  afterEach(() => {
    globalThis.ResizeObserver = originalResizeObserver;
    HTMLCanvasElement.prototype.getContext = originalGetContext;
  });

  it('renders page 1 onto the canvas as soon as loading completes', async () => {
    render(
      <LanguageProvider language="en">
        <SourcePdfPanel pdfUrl="https://example.com/source.pdf" onHide={vi.fn()} />
      </LanguageProvider>,
    );

    await waitFor(() => {
      expect(mockGetPage).toHaveBeenCalledWith(1);
      expect(mockRender).toHaveBeenCalledTimes(1);
    });
  });
});
