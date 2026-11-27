import { Alert, Snackbar } from '@mui/material';
import React, { useCallback, useEffect, useMemo, useState } from 'react';

import type {
  InkMarkData,
  MarkedNoteRef,
  ScoreAnnotation,
  TextMarkData,
} from '../../layouts/LayoutConfig';
import type { ScoreLayout } from '../../layouts/ScoreLayout';
import { useTranslation } from '../contexts/LanguageContext';
import type { NoteSelection } from '../hooks/types';
import { trackEditorAction } from '../services/analytics';
import { type QuickActionAnchor, computeQuickActionAnchor } from '../utils/quickActions';
import { ReviewCommentDialog } from './ReviewCommentDialog';
import { ReviewDock } from './ReviewDock';
import {
  DEFAULT_PEN_COLOR,
  REVIEW_COLORS,
  type ReviewCallbacks,
  type ReviewTool,
  type StaffPlacement,
  commentNumbers,
  isPlacedData,
  isReviewMark,
  isTextData,
  markBox,
  markedNotes,
  placementAboveNotes,
  sameNotes,
  selectionToRefs,
  touchesNotes,
} from './reviewModel';

interface UseReviewArgs {
  /** The teacher reviewing; false shows the review read-only (the student, or no review). */
  canReview: boolean;
  annotations: ScoreAnnotation[] | undefined;
  layout: ScoreLayout | null | undefined;
  selection: NoteSelection[];
  setSelection: (selection: NoteSelection[]) => void;
  measureToPageMap: Map<number, number>;
  callbacks: ReviewCallbacks | undefined;
  /** Bars the student changed from the original, or null when there is nothing to compare. */
  changedMeasures?: number[] | null;
}

interface CommentDialogState {
  /** The comment's annotation, or null for a new one on `refs`. */
  id: number | null;
  refs: MarkedNoteRef[];
  text: string;
  authorName?: string;
  canEdit: boolean;
}

/**
 * Everything the canvas needs to review a submission: the marks to draw, the pen, the
 * quick-actions panel for the selection, the dock and the comment dialog.
 */
export function useReview({
  canReview,
  annotations,
  layout,
  selection,
  setSelection,
  measureToPageMap,
  callbacks,
  changedMeasures = null,
}: UseReviewArgs) {
  const { t } = useTranslation();
  // On by default: where the student worked is the first thing a reviewer looks for.
  const [showChanges, setShowChanges] = useState(true);
  const changedSet = useMemo(
    () => (changedMeasures && showChanges ? new Set(changedMeasures) : null),
    [changedMeasures, showChanges],
  );
  const [tool, setTool] = useState<ReviewTool>('select');
  const [penColor, setPenColor] = useState<string>(DEFAULT_PEN_COLOR);
  const [selectedMarkId, setSelectedMarkId] = useState<number | null>(null);
  const [dialog, setDialog] = useState<CommentDialogState | null>(null);
  const [failed, setFailed] = useState(false);

  const marks = useMemo(() => (annotations ?? []).filter(isReviewMark), [annotations]);
  // The score renderer still draws bar comments; a stable array keeps its repaint check cheap.
  const barComments = useMemo(
    () => (annotations ?? []).filter((a) => !isReviewMark(a)),
    [annotations],
  );
  const numbers = useMemo(() => commentNumbers(marks), [marks]);
  const editable = canReview && !!callbacks;

  const guard = useCallback(async (request: () => Promise<void>) => {
    try {
      await request();
    } catch (err) {
      console.error('Review request failed:', err);
      setFailed(true);
    }
  }, []);

  const refs = useMemo(
    () => (editable && layout && selection.length > 0 ? selectionToRefs(selection) : []),
    [editable, layout, selection],
  );
  const onSelection = useMemo(
    () => marks.filter((m) => !isPlacedData(m.data) && touchesNotes(markedNotes(m.data), refs)),
    [marks, refs],
  );
  const exactComment = onSelection.find(
    (m) => m.type === 'NOTE_COMMENT' && sameNotes(markedNotes(m.data), refs),
  );
  const highlights = onSelection.filter((m) => m.type === 'HIGHLIGHT');
  const crossOuts = onSelection.filter((m) => m.type === 'CROSS_OUT');
  // A handwritten glyph or a piece of text, picked up by clicking it.
  const selectedInk = marks.find((m) => m.id === selectedMarkId && isPlacedData(m.data)) ?? null;
  const selectedText = selectedInk && isTextData(selectedInk.data) ? selectedInk : null;
  const [textDraft, setTextDraft] = useState<{
    placement: StaffPlacement;
    value: string;
    id: number | null;
  } | null>(null);

  const startText = (placement: StaffPlacement, existing: ScoreAnnotation | null = null) => {
    setSelectedMarkId(null);
    setTextDraft({
      placement,
      value: existing && isTextData(existing.data) ? existing.data.text : '',
      id: existing?.id ?? null,
    });
  };

  /** Saves what was typed: new text, changed text, or — emptied — removes it. */
  const commitText = () => {
    const draft = textDraft;
    if (!draft || !callbacks) return;
    setTextDraft(null);
    const text = draft.value.trim();
    const existing = draft.id !== null ? marks.find((m) => m.id === draft.id) : null;

    if (existing && isTextData(existing.data)) {
      if (text === existing.data.text) return;
      trackEditorAction(text ? 'review_text_edit' : 'review_text_delete', 'quick_actions');
      void guard(() =>
        text
          ? callbacks.onUpdateMark(existing.id, {
              data: { ...existing.data, text } as TextMarkData,
            })
          : callbacks.onDeleteMark(existing.id),
      );
      return;
    }
    if (!text) return;
    trackEditorAction('review_text', 'review_dock');
    void guard(() =>
      callbacks.onCreateMark({
        type: 'TEXT',
        data: { ...draft.placement, text },
        color: penColor,
      }),
    );
  };

  // A note selected puts any picked-up handwriting down, and the other way round.
  useEffect(() => {
    if (selection.length > 0) setSelectedMarkId(null);
  }, [selection]);

  const toggle = (type: 'HIGHLIGHT' | 'CROSS_OUT', existing: ScoreAnnotation[]) => {
    if (!callbacks || refs.length === 0) return;
    trackEditorAction(`review_${type.toLowerCase()}`, 'quick_actions');
    void guard(async () => {
      if (existing.length > 0) {
        for (const m of existing) await callbacks.onDeleteMark(m.id);
      } else {
        await callbacks.onCreateMark({
          type,
          data: { notes: refs },
          color: penColor,
        });
      }
    });
  };

  const openComment = (mark: ScoreAnnotation | null) => {
    setDialog({
      id: mark?.id ?? null,
      refs: mark ? markedNotes(mark.data) : refs,
      text: mark?.comment ?? '',
      authorName: mark?.author_name,
      canEdit: editable,
    });
  };

  const saveComment = (text: string) => {
    if (!callbacks || !dialog) return;
    const current = dialog;
    setDialog(null);
    trackEditorAction('review_comment', 'quick_actions');
    void guard(async () => {
      if (current.id !== null) {
        await callbacks.onUpdateMark(current.id, { comment: text });
      } else {
        await callbacks.onCreateMark({
          type: 'NOTE_COMMENT',
          data: { notes: current.refs },
          color: penColor,
          comment: text,
        });
      }
    });
  };

  const deleteComment = () => {
    if (!callbacks || dialog?.id == null) return;
    const id = dialog.id;
    const mark = marks.find((m) => m.id === id);
    setDialog(null);
    void guard(async () => {
      // A highlight or cross-out with words keeps its ink and loses only the words.
      if (mark && mark.type !== 'NOTE_COMMENT') await callbacks.onUpdateMark(id, { comment: '' });
      else await callbacks.onDeleteMark(id);
    });
  };

  const deleteInk = useCallback(() => {
    if (!callbacks || !selectedInk) return;
    const id = selectedInk.id;
    setSelectedMarkId(null);
    trackEditorAction('review_delete_ink', 'quick_actions');
    void guard(() => callbacks.onDeleteMark(id));
  }, [callbacks, guard, selectedInk]);

  const placeInk = (placement: InkMarkData) => {
    if (!callbacks) return;
    trackEditorAction(`review_ink:${placement.glyph}`, 'review_dock');
    void guard(() =>
      callbacks.onCreateMark({
        type: 'INK',
        data: placement,
        color: penColor,
      }),
    );
  };

  /** Picking a colour recolours what is selected, and is the colour of the next mark. */
  const pickColor = (color: string) => {
    setPenColor(color);
    if (!callbacks) return;
    const targets = selectedInk ? [selectedInk] : [...highlights, ...crossOuts];
    if (targets.length === 0) return;
    void guard(async () => {
      for (const m of targets) await callbacks.onUpdateMark(m.id, { color });
    });
  };

  // Esc puts the pen down or lets go of a mark; Delete removes the picked-up handwriting.
  useEffect(() => {
    if (!editable) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key === 'Escape' && (tool !== 'select' || selectedMarkId !== null)) {
        e.preventDefault();
        e.stopPropagation();
        setTool('select');
        setSelectedMarkId(null);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedInk) {
        e.preventDefault();
        e.stopPropagation();
        deleteInk();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [editable, tool, selectedMarkId, selectedInk, deleteInk]);

  /** The quick-actions panel for what is selected while reviewing, or null. */
  const panel = ((): {
    context: 'review-notes' | 'review-ink' | 'review-text';
    anchor: QuickActionAnchor;
  } | null => {
    if (!editable || !layout || tool !== 'select' || textDraft) return null;

    if (selectedInk) {
      for (let p = 0; p < layout.pages.length; p++) {
        const box = markBox(layout, p, selectedInk);

        if (box) {
          return {
            context: selectedText ? 'review-text' : 'review-ink',
            anchor: { pageIndex: p, x: (box.x0 + box.x1) / 2, y: box.y1 + 6 },
          };
        }
      }
      return null;
    }

    if (refs.length === 0) return null;
    const anchor = computeQuickActionAnchor(layout, selection, measureToPageMap);
    return anchor ? { context: 'review-notes', anchor } : null;
  })();

  const panelProps = panel && {
    context: panel.context,
    anchor: panel.anchor,
    actions: {
      onReviewComment: () => openComment(exactComment ?? null),
      onReviewHighlight: () => toggle('HIGHLIGHT', highlights),
      onReviewCrossOut: () => toggle('CROSS_OUT', crossOuts),
      onReviewClear:
        onSelection.length > 0
          ? () => {
              if (!callbacks) return;
              trackEditorAction('review_clear', 'quick_actions');
              void guard(async () => {
                for (const m of onSelection) await callbacks.onDeleteMark(m.id);
              });
            }
          : undefined,
      onDelete: deleteInk,
      onReviewText: () => {
        if (!layout) return;
        const placement = placementAboveNotes(layout, refs);
        if (placement) startText(placement);
      },
      onEdit: selectedText
        ? () => {
            if (isTextData(selectedText.data)) startText(selectedText.data, selectedText);
          }
        : undefined,
    },
    colorChoices: {
      current: selectedInk?.color || penColor,
      options: REVIEW_COLORS,
      onPick: pickColor,
    },
    reviewState: {
      commented: !!exactComment,
      highlighted: highlights.length > 0,
      crossedOut: crossOuts.length > 0,
    },
    title: selectedText ? t.reviewTextMark : selectedInk ? t.reviewInkMark : undefined,
  };

  const overlayProps = (pageIndex: number) => ({
    pageIndex,
    changedMeasures: changedSet,
    marks,
    numbers,
    canEdit: editable,
    tool,
    penColor,
    selectedMarkId,
    onSelectMark: (id: number | null) => {
      setSelectedMarkId(id);
      if (id !== null) setSelection([]);
    },
    onOpenComment: (id: number) => openComment(marks.find((m) => m.id === id) ?? null),
    onPlaceInk: placeInk,
    onPlaceText: (placement: StaffPlacement) => startText(placement),
    textDraft,
    onTextDraftChange: (value: string) =>
      setTextDraft((draft) => (draft ? { ...draft, value } : draft)),
    onTextDraftCommit: commitText,
    onTextDraftCancel: () => setTextDraft(null),
    textDraftLabel: t.reviewText,
    textDraftPlaceholder: t.reviewTextPlaceholder,
  });

  const elements = (
    <>
      {editable && (
        <ReviewDock
          tool={tool}
          onToolChange={(next) => {
            setTool(next);
            if (next !== 'select') {
              setSelection([]);
              setSelectedMarkId(null);
            }
          }}
          penColor={penColor}
          onPenColorChange={pickColor}
          changedCount={changedMeasures ? changedMeasures.length : null}
          showChanges={showChanges}
          onShowChangesChange={setShowChanges}
        />
      )}
      <ReviewCommentDialog
        open={!!dialog}
        initialText={dialog?.text ?? ''}
        authorName={dialog?.authorName}
        canEdit={!!dialog?.canEdit}
        canDelete={dialog?.id != null}
        onClose={() => setDialog(null)}
        onSave={saveComment}
        onDelete={deleteComment}
      />
      <Snackbar
        open={failed}
        autoHideDuration={4000}
        onClose={() => setFailed(false)}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      >
        <Alert severity="error" onClose={() => setFailed(false)}>
          {t.reviewSaveFailed}
        </Alert>
      </Snackbar>
    </>
  );

  return {
    /** Whether anything about a review needs drawing on this score. */
    active: marks.length > 0 || editable || !!changedSet,
    barComments,
    tool,
    panelProps,
    overlayProps,
    elements,
  };
}
