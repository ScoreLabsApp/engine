import { Close, OpenInNew, Search } from '@mui/icons-material';
import {
  Box,
  IconButton,
  InputAdornment,
  Link,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { plainText, userGuideFor } from './content';
import type { UserGuideChapter } from './types';

export interface UserGuideViewProps {
  /** Language code; falls back to English. */
  language: string;
  /**
   * `panel` fits the editor's side panel: compact header, index at the top, its own scroll.
   * `page` is the website's full page: large title, index beside the text on wide screens.
   */
  variant: 'panel' | 'page';
  onClose?: () => void;
  /** Where "Open as a page" leads, in the panel. Omitted, the link is not shown. */
  fullPageHref?: string;
}

/** Lower-case and without accents, so "compas" finds "compàs". */
function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Chapters with only the sections matching `query`; a matching chapter title keeps them all. */
function filterChapters(chapters: UserGuideChapter[], query: string): UserGuideChapter[] {
  const q = normalize(query.trim());
  if (!q) return chapters;

  return chapters
    .map((chapter) => {
      if (normalize(chapter.title).includes(q)) return chapter;
      const sections = chapter.sections.filter(
        (s) => normalize(s.title).includes(q) || normalize(plainText(s.html)).includes(q),
      );
      return { ...chapter, sections };
    })
    .filter((chapter) => chapter.sections.length > 0);
}

/**
 * Styles for the guide's hand-written HTML: keys, shortcut tables, worked examples and tips.
 * Colours come from the theme so the guide reads well in light and dark mode.
 */
const contentSx = {
  '& p': { my: 1.25, lineHeight: 1.65 },
  '& ul, & ol': { pl: 3, my: 1.25 },
  '& li': { mb: 0.5, lineHeight: 1.6 },
  '& a': { color: 'primary.main', fontWeight: 600 },
  '& kbd': {
    display: 'inline-block',
    minWidth: '1.5em',
    px: 0.6,
    py: 0.1,
    mx: 0.15,
    fontFamily: 'inherit',
    fontSize: '0.82em',
    fontWeight: 600,
    lineHeight: 1.5,
    textAlign: 'center',
    border: '1px solid',
    borderColor: 'divider',
    borderBottomWidth: 2,
    borderRadius: '5px',
    bgcolor: 'action.hover',
    whiteSpace: 'nowrap',
  },
  '& table.ug-keys': {
    width: '100%',
    borderCollapse: 'collapse',
    my: 1.5,
    fontSize: '0.92em',
  },
  '& table.ug-keys td, & table.ug-keys th': {
    py: 0.75,
    px: 1,
    borderBottom: '1px solid',
    borderColor: 'divider',
    verticalAlign: 'top',
    textAlign: 'left',
  },
  '& table.ug-keys td:first-of-type': { width: '42%' },
  '& table.ug-keys th': {
    pt: 2,
    fontSize: '0.78em',
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    color: 'text.secondary',
  },
  '& .ug-usecase': {
    my: 2,
    px: 2,
    py: 1.25,
    borderLeft: '3px solid',
    borderColor: 'primary.main',
    borderRadius: '0 8px 8px 0',
    bgcolor: 'action.hover',
  },
  '& .ug-usecase-title': { fontWeight: 700, mb: 0.5 },
  '& .ug-tip': {
    px: 2,
    py: 1.25,
    borderRadius: '8px',
    bgcolor: 'action.hover',
    color: 'text.secondary',
  },
};

/** The score editor's user guide: index, search and every chapter, in the reader's language. */
export function UserGuideView({ language, variant, onClose, fullPageHref }: UserGuideViewProps) {
  const guide = userGuideFor(language);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const isPage = variant === 'page';

  const chapters = useMemo(() => filterChapters(guide.chapters, query), [guide, query]);
  const searching = query.trim().length > 0;

  /** Scrolls to an anchor inside the guide; on the page, the address follows for sharing. */
  const goTo = useCallback(
    (id: string, behavior: ScrollBehavior = 'smooth') => {
      const target = rootRef.current?.querySelector<HTMLElement>(`[id="${CSS.escape(id)}"]`);
      if (!target) return;
      target.scrollIntoView({ behavior, block: 'start' });
      if (isPage) window.history.replaceState(null, '', `#${id}`);
    },
    [isPage],
  );

  // Links written into the guide's HTML (`<a href="#panels">`) are in-page jumps too.
  const handleContentClick = (event: React.MouseEvent<HTMLElement>) => {
    const anchor = (event.target as HTMLElement).closest('a');
    const href = anchor?.getAttribute('href');
    if (!href?.startsWith('#')) return;
    event.preventDefault();
    setQuery('');
    // Clearing the search may bring the target back into the document first.
    requestAnimationFrame(() => goTo(href.slice(1)));
  };

  // A shared link to a section opens there. The jump is instant and made twice: the site
  // scrolls to the top on every navigation, and the page is still settling when it first mounts.
  useEffect(() => {
    if (!isPage || !window.location.hash) return;
    const id = decodeURIComponent(window.location.hash.slice(1));
    const timers = [100, 600].map((delay) => window.setTimeout(() => goTo(id, 'auto'), delay));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [isPage, goTo]);

  const index = (
    <Box component="nav" aria-label={guide.labels.contents}>
      <Typography
        variant="overline"
        sx={{ display: 'block', color: 'text.secondary', fontWeight: 700, mb: 0.5 }}
      >
        {guide.labels.contents}
      </Typography>
      {/* On a phone the full page lists chapters only, as 44px tap rows; the sections
          come back from md up. The editor's side panel keeps its compact list. */}
      <Box
        component="ol"
        sx={{ m: 0, pl: 2.5, '& > li': { mb: isPage ? { xs: 0, md: 0.75 } : 0.75 } }}
      >
        {guide.chapters.map((chapter) => (
          <li key={chapter.id}>
            <Link
              href={`#${chapter.id}`}
              underline="hover"
              onClick={(e: React.MouseEvent) => {
                e.preventDefault();
                setQuery('');
                requestAnimationFrame(() => goTo(chapter.id));
              }}
              sx={{
                fontWeight: 700,
                fontSize: isPage ? '0.95rem' : '0.85rem',
                ...(isPage && {
                  display: { xs: 'flex', md: 'inline' },
                  alignItems: 'center',
                  minHeight: { xs: 44, md: 'auto' },
                }),
              }}
            >
              {chapter.title}
            </Link>
            {isPage && (
              <Box
                component="ul"
                sx={{
                  display: { xs: 'none', md: 'block' },
                  m: 0,
                  mt: 0.25,
                  pl: 2,
                  listStyle: 'none',
                }}
              >
                {chapter.sections.map((section) => (
                  <li key={section.id}>
                    <Link
                      href={`#${section.id}`}
                      underline="hover"
                      color="text.secondary"
                      onClick={(e: React.MouseEvent) => {
                        e.preventDefault();
                        setQuery('');
                        requestAnimationFrame(() => goTo(section.id));
                      }}
                      sx={{ fontSize: '0.85rem' }}
                    >
                      {section.title}
                    </Link>
                  </li>
                ))}
              </Box>
            )}
          </li>
        ))}
      </Box>
    </Box>
  );

  const searchField = (
    <TextField
      fullWidth
      size="small"
      value={query}
      sx={isPage ? { '& .MuiInputBase-root': { minHeight: { xs: 44, md: 'auto' } } } : undefined}
      onChange={(e) => setQuery(e.target.value)}
      placeholder={guide.labels.search}
      slotProps={{
        input: {
          startAdornment: (
            <InputAdornment position="start">
              <Search fontSize="small" />
            </InputAdornment>
          ),
        },
        htmlInput: { 'aria-label': guide.labels.search },
      }}
    />
  );

  const body = (
    <Box onClick={handleContentClick} sx={contentSx}>
      {!searching && <Box sx={{ mb: 3 }} dangerouslySetInnerHTML={{ __html: guide.intro }} />}
      {!isPage && !searching && <Box sx={{ mb: 3 }}>{index}</Box>}

      {chapters.length === 0 && (
        <Typography color="text.secondary" sx={{ py: 4, textAlign: 'center' }}>
          {guide.labels.noResults}
        </Typography>
      )}

      {chapters.map((chapter) => (
        <Box
          component="section"
          key={chapter.id}
          id={chapter.id}
          sx={{ scrollMarginTop: isPage ? 96 : 16 }}
        >
          <Typography
            component="h2"
            variant={isPage ? 'h5' : 'h6'}
            sx={{ fontWeight: 800, mt: 4, mb: 1, pb: 0.5, borderBottom: 1, borderColor: 'divider' }}
          >
            {chapter.title}
          </Typography>
          {chapter.sections.map((section) => (
            <Box
              component="section"
              key={section.id}
              id={section.id}
              sx={{ scrollMarginTop: isPage ? 96 : 16 }}
            >
              <Typography
                component="h3"
                variant="subtitle1"
                sx={{ fontWeight: 700, mt: 2.5, mb: 0.5 }}
              >
                {section.title}
              </Typography>
              <div dangerouslySetInnerHTML={{ __html: section.html }} />
            </Box>
          ))}
        </Box>
      ))}
    </Box>
  );

  if (isPage) {
    return (
      <Box
        ref={rootRef}
        lang={guide.language}
        sx={{ maxWidth: 1180, mx: 'auto', px: { xs: 2, md: 4 }, py: 5 }}
      >
        <Typography component="h1" variant="h3" sx={{ fontWeight: 800, mb: 1 }}>
          {guide.title}
        </Typography>
        <Typography color="text.secondary" sx={{ mb: 4, maxWidth: 760, fontSize: '1.1rem' }}>
          {guide.description}
        </Typography>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: '280px minmax(0, 1fr)' },
            gap: { xs: 3, md: 5 },
            alignItems: 'start',
          }}
        >
          <Box
            sx={{
              position: { md: 'sticky' },
              top: { md: 88 },
              maxHeight: { md: 'calc(100vh - 110px)' },
              overflowY: { md: 'auto' },
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
            }}
          >
            {searchField}
            {index}
          </Box>
          <Box sx={{ minWidth: 0, maxWidth: 780 }}>{body}</Box>
        </Box>
      </Box>
    );
  }

  return (
    <Box
      ref={rootRef}
      lang={guide.language}
      sx={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          px: 2,
          pt: 1.5,
          pb: 1,
          borderBottom: 1,
          borderColor: 'divider',
        }}
      >
        <Typography component="h2" sx={{ flex: 1, fontWeight: 800, fontSize: '1rem' }}>
          {guide.title}
        </Typography>
        {fullPageHref && (
          <Tooltip title={guide.labels.openFullPage}>
            <IconButton
              size="small"
              component="a"
              href={fullPageHref}
              target="_blank"
              rel="noopener"
              aria-label={guide.labels.openFullPage}
            >
              <OpenInNew fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
        {onClose && (
          <Tooltip title={guide.labels.close}>
            <IconButton size="small" onClick={onClose} aria-label={guide.labels.close}>
              <Close fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
      </Box>
      <Box sx={{ px: 2, py: 1.5 }}>{searchField}</Box>
      <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', px: 2.5, pb: 4 }}>{body}</Box>
    </Box>
  );
}
