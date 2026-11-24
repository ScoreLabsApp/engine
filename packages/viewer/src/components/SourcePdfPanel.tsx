import {
  CenterFocusStrong,
  ChevronLeft,
  ChevronRight,
  DescriptionOutlined,
  ZoomIn,
  ZoomOut,
} from '@mui/icons-material';
import {
  Box,
  CircularProgress,
  IconButton,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
/* eslint-disable react-refresh/only-export-components */
import type * as pdfjsLib from 'pdfjs-dist';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useTranslation } from '../contexts/LanguageContext';
import { fillTemplate } from '../utils/kidsBlockText';

async function loadPdfJs(): Promise<typeof pdfjsLib> {
  const mod = await import('pdfjs-dist');

  if (typeof window !== 'undefined' && !mod.GlobalWorkerOptions.workerSrc) {
    mod.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${mod.version}/pdf.worker.min.mjs`;
  }
  return mod;
}

interface CancelableRenderTask {
  promise: Promise<void>;
  cancel: () => void;
}

/** A rectangle on a page of the PDF, in fractions of the page's width and height. */
export interface SourcePdfRegion {
  /** Zero-based page index. */
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface SourcePdfPanelProps {
  pdfUrl: string;
  onHide: () => void;
  /** Called when the PDF cannot be opened at all (corrupt file, 404, …) so the host can drop it. */
  onLoadError?: (message: string) => void;
  /** Where the selected bar is in the PDF: the panel turns to its page and outlines it. */
  highlight?: SourcePdfRegion | null;
  /** Regions for each measure index in the score so clicking a bar in the PDF selects it in the score. */
  measureSources?: (SourcePdfRegion | null)[];
  /** Called when the user clicks a measure region on the PDF page. */
  onSelectMeasure?: (measureIndex: number) => void;
}

export function SourcePdfPanel({
  pdfUrl,
  onHide,
  onLoadError,
  highlight,
  measureSources,
  onSelectMeasure,
}: SourcePdfPanelProps): React.JSX.Element {
  const { t } = useTranslation();
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [pageNum, setPageNum] = useState(1);
  const [pageCount, setPageCount] = useState(0);
  const [scale, setScale] = useState(1);
  const [autoZoomToBar, setAutoZoomToBar] = useState(false);
  const renderTaskRef = useRef<CancelableRenderTask | null>(null);
  const onLoadErrorRef = useRef(onLoadError);
  onLoadErrorRef.current = onLoadError;
  // The render effects key off the PDF, not the language, so they read the
  // current strings through a ref instead of re-running on every t change.
  const tRef = useRef(t);
  tRef.current = t;

  const renderPage = useCallback(
    async (doc: pdfjsLib.PDFDocumentProxy, page: number, zoom: number) => {
      const container = containerRef.current;
      const canvas = canvasRef.current;
      if (!container || !canvas) return;

      // Cancel any ongoing render task
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // Ignore cancellation errors
        }
        renderTaskRef.current = null;
      }

      const pdfPage = await doc.getPage(page);
      const baseViewport = pdfPage.getViewport({ scale: 1 });
      const containerWidth = Math.max(container.clientWidth - 32, 200);
      const fitScale = (containerWidth / baseViewport.width) * zoom;
      const viewport = pdfPage.getViewport({ scale: fitScale });
      const outputScale = window.devicePixelRatio || 1;

      canvas.width = Math.floor(viewport.width * outputScale);
      canvas.height = Math.floor(viewport.height * outputScale);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(outputScale, 0, 0, outputScale, 0, 0);

      const renderTask = pdfPage.render({ canvasContext: ctx, viewport });
      renderTaskRef.current = renderTask;

      try {
        await renderTask.promise;
      } catch (err: unknown) {
        const errObj = err as Record<string, unknown>;

        if (
          errObj &&
          (errObj.name === 'RenderingCancelledException' ||
            errObj.message === 'Rendering cancelled, closed or replaced.')
        ) {
          return;
        }
        throw err;
      } finally {
        if (renderTaskRef.current === renderTask) {
          renderTaskRef.current = null;
        }
      }
    },
    [],
  );

  useEffect(() => {
    return () => {
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // Ignore
        }
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setPdfDoc(null);

    loadPdfJs()
      .then((pdfjs) => pdfjs.getDocument({ url: pdfUrl, withCredentials: false }).promise)
      .then((doc) => {
        if (cancelled) return;
        setPdfDoc(doc);
        setPageCount(doc.numPages);
        setPageNum(1);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : tRef.current.pdfLoadError;
        setError(message);
        setLoading(false);
        // A PDF we can't even open is worse than no PDF: let the host close the panel
        // instead of parking an error message next to the score.
        onLoadErrorRef.current?.(message);
      });

    return () => {
      cancelled = true;
    };
  }, [pdfUrl]);

  useEffect(() => {
    if (!pdfDoc || loading || error) return;
    let cancelled = false;
    renderPage(pdfDoc, pageNum, scale).catch((err: unknown) => {
      const errObj = err as Record<string, unknown>;

      if (
        errObj &&
        (errObj.name === 'RenderingCancelledException' ||
          errObj.message === 'Rendering cancelled, closed or replaced.')
      ) {
        return;
      }
      if (!cancelled) setError(tRef.current.pdfRenderError);
    });
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, loading, error, pageNum, scale, renderPage]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !pdfDoc || loading || error) return;
    const observer = new ResizeObserver(() => {
      renderPage(pdfDoc, pageNum, scale).catch((err: unknown) => {
        const errObj = err as Record<string, unknown>;

        if (
          errObj &&
          (errObj.name === 'RenderingCancelledException' ||
            errObj.message === 'Rendering cancelled, closed or replaced.')
        ) {
          return;
        }
      });
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [pdfDoc, loading, error, pageNum, scale, renderPage]);

  // Follow the selected bar to its page, and bring its outline into view.
  const highlightRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!highlight || pageCount === 0) return;
    const page = Math.min(pageCount, Math.max(1, highlight.page + 1));
    setPageNum(page);
    if (autoZoomToBar && scale < 1.35) {
      setScale(1.45);
    }
  }, [highlight, pageCount, autoZoomToBar, scale]);
  useEffect(() => {
    if (!highlight || highlight.page + 1 !== pageNum) return;
    const id = window.setTimeout(
      () =>
        highlightRef.current?.scrollIntoView({
          block: 'center',
          inline: 'center',
          behavior: 'smooth',
        }),
      80,
    );
    return () => window.clearTimeout(id);
  }, [highlight, pageNum, scale]);

  const borderColor = isDark ? 'rgba(148, 163, 184, 0.2)' : 'rgba(148, 163, 184, 0.35)';

  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        minWidth: 0,
        bgcolor: isDark ? 'rgba(15, 23, 42, 0.55)' : 'rgba(248, 250, 252, 0.98)',
        borderRight: `1px solid ${borderColor}`,
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 0.5,
          px: 1.5,
          py: 1,
          borderBottom: `1px solid ${borderColor}`,
          flexShrink: 0,
        }}
      >
        <DescriptionOutlined sx={{ fontSize: 18, color: 'primary.main' }} />
        <Typography variant="subtitle2" sx={{ fontWeight: 700, flex: 1 }} noWrap>
          {t.originalPdf}
        </Typography>
        {!loading && pageCount > 0 && (
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
            {pageNum}/{pageCount}
          </Typography>
        )}
        <Tooltip title={t.autoZoomToBar}>
          <span>
            <IconButton
              size="small"
              disabled={loading}
              aria-pressed={autoZoomToBar}
              onClick={() => {
                setAutoZoomToBar((prev) => {
                  const next = !prev;

                  if (next && highlight && scale < 1.35) {
                    setScale(1.45);
                  } else if (!next && scale === 1.45) {
                    setScale(1);
                  }
                  return next;
                });
              }}
              sx={{
                color: autoZoomToBar ? 'primary.main' : 'text.secondary',
                bgcolor: autoZoomToBar ? 'action.selected' : 'transparent',
              }}
            >
              <CenterFocusStrong fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title={t.zoomOut}>
          <span>
            <IconButton
              size="small"
              disabled={scale <= 0.75 || loading}
              onClick={() => setScale((s) => Math.max(0.75, s - 0.15))}
            >
              <ZoomOut fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title={t.zoomIn}>
          <span>
            <IconButton
              size="small"
              disabled={scale >= 2 || loading}
              onClick={() => setScale((s) => Math.min(2, s + 0.15))}
            >
              <ZoomIn fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title={t.hidePdf}>
          <IconButton size="small" onClick={onHide} aria-label={t.hidePdf}>
            <ChevronLeft fontSize="small" />
          </IconButton>
        </Tooltip>
      </Box>

      <Box
        ref={containerRef}
        sx={{
          flex: 1,
          overflow: 'auto',
          display: 'flex',
          justifyContent: 'center',
          alignItems: loading || error ? 'center' : 'flex-start',
          p: 2,
          bgcolor: isDark ? 'rgba(2, 6, 23, 0.35)' : 'rgba(241, 245, 249, 0.75)',
        }}
      >
        {loading && <CircularProgress size={28} />}
        {error && !loading && (
          <Typography variant="body2" color="error" sx={{ textAlign: 'center', px: 2 }}>
            {error}
          </Typography>
        )}
        {!loading && !error && (
          <Box sx={{ position: 'relative', lineHeight: 0 }}>
            <Box
              component="canvas"
              ref={canvasRef}
              sx={{
                boxShadow: isDark
                  ? '0 8px 32px rgba(0,0,0,0.45)'
                  : '0 8px 28px rgba(15, 23, 42, 0.12)',
                borderRadius: 1,
                bgcolor: '#fff',
              }}
            />
            {onSelectMeasure &&
              measureSources &&
              measureSources.map((region, mIdx) => {
                if (!region || region.page + 1 !== pageNum) return null;
                return (
                  <Box
                    key={mIdx}
                    role="button"
                    tabIndex={0}
                    aria-label={t.reviewBarLabel.replace('{{bar}}', String(mIdx + 1))}
                    data-testid={`source-pdf-bar-${mIdx}`}
                    onClick={() => onSelectMeasure(mIdx)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectMeasure(mIdx);
                      }
                    }}
                    sx={{
                      position: 'absolute',
                      left: `${region.x * 100}%`,
                      top: `${region.y * 100}%`,
                      width: `${region.width * 100}%`,
                      height: `${region.height * 100}%`,
                      cursor: 'pointer',
                      borderRadius: 0.5,
                      border: '1px solid transparent',
                      transition: 'background-color 0.12s ease, border-color 0.12s ease',
                      '&:hover': {
                        borderColor: 'primary.main',
                        bgcolor: 'rgba(59, 130, 246, 0.08)',
                      },
                    }}
                  />
                );
              })}
            {highlight && highlight.page + 1 === pageNum && (
              <Box
                ref={highlightRef}
                data-testid="source-pdf-highlight"
                sx={{
                  position: 'absolute',
                  left: `${highlight.x * 100}%`,
                  top: `${highlight.y * 100}%`,
                  width: `${highlight.width * 100}%`,
                  height: `${highlight.height * 100}%`,
                  border: '2px solid',
                  borderColor: 'warning.main',
                  borderRadius: 0.5,
                  bgcolor: 'rgba(245, 158, 11, 0.12)',
                  pointerEvents: 'none',
                }}
              />
            )}
          </Box>
        )}
      </Box>

      {pageCount > 1 && (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 1,
            py: 0.75,
            borderTop: `1px solid ${borderColor}`,
          }}
        >
          <IconButton
            size="small"
            disabled={pageNum <= 1}
            onClick={() => setPageNum((p) => Math.max(1, p - 1))}
          >
            <ChevronLeft fontSize="small" />
          </IconButton>
          <Typography variant="caption" color="text.secondary">
            {fillTemplate(t.sourcePageOf, { current: pageNum, total: pageCount })}
          </Typography>
          <IconButton
            size="small"
            disabled={pageNum >= pageCount}
            onClick={() => setPageNum((p) => Math.min(pageCount, p + 1))}
          >
            <ChevronRight fontSize="small" />
          </IconButton>
        </Box>
      )}
    </Box>
  );
}

export function SourcePdfRevealTab({ onShow }: { onShow: () => void }): React.JSX.Element {
  const { t } = useTranslation();
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  return (
    <Tooltip title={t.showOriginalPdf} placement="right">
      <Box
        component="button"
        type="button"
        onClick={onShow}
        aria-label={t.showOriginalPdf}
        sx={{
          position: 'absolute',
          left: 0,
          top: '50%',
          transform: 'translateY(-50%)',
          zIndex: 4,
          border: 'none',
          borderRadius: '0 10px 10px 0',
          cursor: 'pointer',
          py: 1,
          px: 0.5,
          bgcolor: isDark ? 'rgba(30, 41, 59, 0.95)' : 'rgba(255, 255, 255, 0.96)',
          boxShadow: '0 4px 14px rgba(15, 23, 42, 0.15)',
          color: 'primary.main',
          display: 'flex',
          alignItems: 'center',
        }}
      >
        <ChevronRight fontSize="small" />
        <DescriptionOutlined sx={{ fontSize: 16 }} />
      </Box>
    </Tooltip>
  );
}

export function useStackedSourcePdfLayout(): boolean {
  const theme = useTheme();
  return useMediaQuery(theme.breakpoints.down('md'));
}
