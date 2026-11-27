import React, { useEffect, useRef, useState } from 'react';

import type { InkMarkData, ScoreAnnotation } from '../../layouts/LayoutConfig';
import type { ScoreLayout } from '../../layouts/ScoreLayout';
import { CrossOutSvg, InkGlyphSvg } from './handwriting';
import {
  DEFAULT_HIGHLIGHT_COLOR,
  DEFAULT_PEN_COLOR,
  HAND_FONT,
  type ReviewTool,
  type StaffPlacement,
  TEXT_SIZE_SPACES,
  inkPlacementAt,
  inkPoint,
  isInkData,
  isTextData,
  markBox,
  markedNotes,
  noteBoxes,
} from './reviewModel';

/** Amber, the school pages' colour for "look at this"; distinct from the pen colours. */
const CHANGED_BAR_COLOR = '#d97706';

interface ReviewOverlayProps {
  layout: ScoreLayout;
  pageIndex: number;
  /** The review marks only; bar comments are drawn by the score renderer. */
  marks: ScoreAnnotation[];
  /** Comment number per annotation id, shared with the comments panel. */
  numbers: Map<number, number>;
  /** False for the student: they see the review, they do not edit it. */
  canEdit: boolean;
  tool: ReviewTool;
  penColor: string;
  selectedMarkId: number | null;
  onSelectMark: (id: number | null) => void;
  onOpenComment: (id: number) => void;
  onPlaceInk: (placement: InkMarkData) => void;
  /** With the text tool: a click on a staff starts typing there. */
  onPlaceText: (placement: StaffPlacement) => void;
  /** Text being typed, and where; drawn as a live box on the page it belongs to. */
  textDraft: { placement: StaffPlacement; value: string; id: number | null } | null;
  onTextDraftChange: (value: string) => void;
  onTextDraftCommit: () => void;
  onTextDraftCancel: () => void;
  textDraftLabel: string;
  textDraftPlaceholder: string;
  /** Bars the student changed from the original, outlined so the reviewer finds them. */
  changedMeasures?: Set<number> | null;
}

/** A staff space on this page, for sizing markers; any staff will do. */
function pageStaffSpace(layout: ScoreLayout, pageIndex: number): number {
  return layout.pages[pageIndex]?.systemLayouts[0]?.staffLayouts[0]?.staffLineSpacing ?? 10;
}

/**
 * The teacher's review of one page, drawn over the student's score in its own layer.
 *
 * The layer lets clicks through to the score except on the marks themselves, so the teacher
 * still selects the student's notes as usual. With a pen tool picked it takes every click
 * instead, and a click on a staff writes the glyph there.
 */
export function ReviewOverlay({
  layout,
  pageIndex,
  marks,
  numbers,
  canEdit,
  tool,
  penColor,
  selectedMarkId,
  onSelectMark,
  onOpenComment,
  onPlaceInk,
  onPlaceText,
  textDraft,
  onTextDraftChange,
  onTextDraftCommit,
  onTextDraftCancel,
  textDraftLabel,
  textDraftPlaceholder,
  changedMeasures = null,
}: ReviewOverlayProps): React.JSX.Element | null {
  const page = layout.pages[pageIndex];
  const [preview, setPreview] = useState<StaffPlacement | null>(null);
  const draftInputRef = useRef<HTMLInputElement | null>(null);
  const draftKey = textDraft
    ? `${textDraft.id ?? 'new'}:${JSON.stringify(textDraft.placement)}`
    : '';

  // The score takes focus back whenever its selection changes, which opening a draft does; so
  // focus the box once that has settled, caret at the end, or the first keys go to the score.
  useEffect(() => {
    if (!draftKey) return;
    const timer = window.setTimeout(() => {
      const input = draftInputRef.current;
      if (!input) return;
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [draftKey]);

  // Typing ends with Enter, Esc, or a click anywhere else, which saves it. Losing focus any
  // other way does not end it: the score pulls focus back to itself on its own, and the box
  // takes it back again rather than closing under the teacher's fingers.
  const pointerLeftDraft = useRef(false);
  const commitRef = useRef(onTextDraftCommit);
  commitRef.current = onTextDraftCommit;
  useEffect(() => {
    if (!draftKey) return;
    pointerLeftDraft.current = false;
    const onPointerDown = (e: PointerEvent) => {
      if (e.target === draftInputRef.current) return;
      pointerLeftDraft.current = true;
      commitRef.current();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [draftKey]);
  if (!page) return null;

  const writing = canEdit && tool !== 'select';
  const ls = pageStaffSpace(layout, pageIndex);

  /** Layout-space point of a pointer event; the page is scaled by the zoom around us. */
  const toLayout = (e: React.PointerEvent<SVGSVGElement>): { x: number; y: number } => {
    const rect = e.currentTarget.getBoundingClientRect();
    const scale = rect.width / page.width || 1;
    return { x: (e.clientX - rect.left) / scale, y: (e.clientY - rect.top) / scale };
  };

  const placementAt = (e: React.PointerEvent<SVGSVGElement>): StaffPlacement | null => {
    if (tool === 'select') return null;
    const { x, y } = toLayout(e);
    return inkPlacementAt(layout, pageIndex, x, y);
  };

  const place = (placement: StaffPlacement) => {
    if (tool === 'text') onPlaceText(placement);
    else if (tool !== 'select') onPlaceInk({ ...placement, glyph: tool });
  };

  const changes: React.ReactNode[] = [];

  if (changedMeasures && changedMeasures.size > 0) {
    page.systemLayouts.forEach((system, systemIndex) => {
      for (const staff of system.staffLayouts) {
        const pad = staff.staffLineSpacing;

        for (const m of staff.measureLayouts) {
          if (!changedMeasures.has(m.measureIndex)) continue;
          changes.push(
            <rect
              key={`${systemIndex}.${staff.partIndex}.${staff.staffIndex}.${m.measureIndex}`}
              data-review-changed={m.measureIndex}
              x={m.x}
              y={staff.y - staff.height / 2 - pad}
              width={m.width}
              height={staff.height + pad * 2}
              rx={pad * 0.4}
              fill={CHANGED_BAR_COLOR}
              fillOpacity={0.08}
              stroke={CHANGED_BAR_COLOR}
              strokeWidth={pad * 0.12}
              strokeDasharray={`${pad * 0.5} ${pad * 0.3}`}
            />,
          );
        }
      }
    });
  }

  const highlights: React.ReactNode[] = [];
  const inks: React.ReactNode[] = [];
  const overlays: React.ReactNode[] = [];

  for (const mark of marks) {
    const box = markBox(layout, pageIndex, mark);
    if (!box) continue;

    const selected = mark.id === selectedMarkId;
    // Only handwriting is picked up by clicking it. A highlight or a cross-out lies on the
    // student's note, and a click there selects the note — whose panel toggles them.
    const clickable = canEdit && !writing && (mark.type === 'INK' || mark.type === 'TEXT');

    const select = (e: React.MouseEvent) => {
      e.stopPropagation();
      onSelectMark(mark.id);
    };

    const hit = (
      <rect
        x={box.x0}
        y={box.y0}
        width={box.x1 - box.x0}
        height={box.y1 - box.y0}
        fill="transparent"
        style={{ pointerEvents: clickable ? 'all' : 'none', cursor: 'pointer' }}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={select}
      />
    );

    if (mark.type === 'HIGHLIGHT' || mark.type === 'NOTE_COMMENT') {
      const color = mark.color || (mark.type === 'HIGHLIGHT' ? DEFAULT_HIGHLIGHT_COLOR : '#1e63d6');
      const boxes = noteBoxes(layout, pageIndex, markedNotes(mark.data));
      highlights.push(
        <g key={mark.id} data-review-mark={mark.id}>
          {boxes.map((b, i) =>
            mark.type === 'HIGHLIGHT' ? (
              <rect
                key={i}
                x={b.x0}
                y={b.y0}
                width={b.x1 - b.x0}
                height={b.y1 - b.y0}
                rx={ls * 0.5}
                fill={color}
                opacity={0.38}
                style={{ mixBlendMode: 'multiply' }}
              />
            ) : (
              <rect
                key={i}
                x={b.x0}
                y={b.y0}
                width={b.x1 - b.x0}
                height={b.y1 - b.y0}
                rx={ls * 0.5}
                fill="none"
                stroke={color}
                strokeWidth={ls * 0.14}
                strokeDasharray={`${ls * 0.45} ${ls * 0.3}`}
              />
            ),
          )}
          {hit}
        </g>,
      );
    } else if (mark.type === 'CROSS_OUT') {
      const boxes = noteBoxes(layout, pageIndex, markedNotes(mark.data));
      inks.push(
        <g key={mark.id} data-review-mark={mark.id}>
          {boxes.map((b, i) => (
            <CrossOutSvg
              key={i}
              box={b}
              ls={ls}
              color={mark.color || DEFAULT_PEN_COLOR}
              seed={mark.id * 31 + i}
            />
          ))}
          {hit}
        </g>,
      );
    } else if (isTextData(mark.data)) {
      const at = inkPoint(layout, pageIndex, mark.data);

      // The box being typed in stands in for the text it edits.
      if (at && textDraft?.id !== mark.id) {
        inks.push(
          <g key={mark.id} data-review-mark={mark.id}>
            <text
              x={at.x}
              y={at.y}
              fontFamily={HAND_FONT}
              fontSize={at.ls * TEXT_SIZE_SPACES}
              fill={mark.color || DEFAULT_PEN_COLOR}
              style={{ whiteSpace: 'pre' }}
            >
              {mark.data.text}
            </text>
            {hit}
          </g>,
        );
      }
    } else if (isInkData(mark.data)) {
      const at = inkPoint(layout, pageIndex, mark.data);

      if (at) {
        inks.push(
          <g key={mark.id} data-review-mark={mark.id}>
            <InkGlyphSvg
              glyph={mark.data.glyph}
              x={at.x}
              y={at.y}
              ls={at.ls}
              staffPos={mark.data.staffPos}
              color={mark.color || DEFAULT_PEN_COLOR}
              seed={mark.id}
            />
            {hit}
          </g>,
        );
      }
    }

    if (selected) {
      overlays.push(
        <rect
          key={`sel-${mark.id}`}
          x={box.x0 - ls * 0.3}
          y={box.y0 - ls * 0.3}
          width={box.x1 - box.x0 + ls * 0.6}
          height={box.y1 - box.y0 + ls * 0.6}
          rx={ls * 0.4}
          fill="none"
          stroke="#33a854"
          strokeWidth={1.5}
          strokeDasharray="4 3"
          style={{ pointerEvents: 'none' }}
        />,
      );
    }

    // A numbered pin for every mark with words, matching its entry in the comments panel.
    const number = numbers.get(mark.id);

    if (number !== undefined) {
      const r = Math.max(7, ls * 0.85);
      const cx = box.x1 + r * 0.4;
      const cy = box.y0 - r * 0.4;
      overlays.push(
        <g
          key={`pin-${mark.id}`}
          role="button"
          aria-label={mark.comment}
          style={{ cursor: 'pointer', pointerEvents: writing ? 'none' : 'all' }}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onOpenComment(mark.id);
          }}
        >
          <title>{mark.comment}</title>
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill={mark.color || '#1e63d6'}
            stroke="#fff"
            strokeWidth={1.5}
          />
          <text
            x={cx}
            y={cy}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={r * 1.15}
            fontWeight={800}
            fontFamily="Outfit, system-ui, sans-serif"
            fill="#fff"
          >
            {number}
          </text>
        </g>,
      );
    }
  }

  const draftAt = textDraft ? inkPoint(layout, pageIndex, textDraft.placement) : null;

  const svg = (
    <svg
      width={page.width}
      height={page.height}
      viewBox={`0 0 ${page.width} ${page.height}`}
      data-review-overlay={pageIndex}
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        zIndex: 12,
        overflow: 'visible',
        pointerEvents: writing ? 'all' : 'none',
        cursor: writing ? 'crosshair' : undefined,
      }}
      onPointerMove={writing ? (e) => setPreview(placementAt(e)) : undefined}
      onPointerLeave={writing ? () => setPreview(null) : undefined}
      onClick={
        writing
          ? (e) => {
              const placement = placementAt(e as unknown as React.PointerEvent<SVGSVGElement>);
              if (placement) place(placement);
            }
          : undefined
      }
    >
      <g>{changes}</g>
      <g>{highlights}</g>
      <g>{inks}</g>
      {writing &&
        preview &&
        (() => {
          const at = inkPoint(layout, pageIndex, preview);

          if (at && tool === 'text') {
            return (
              <g style={{ pointerEvents: 'none' }} opacity={0.4}>
                <line
                  x1={at.x}
                  y1={at.y - at.ls * TEXT_SIZE_SPACES * 0.85}
                  x2={at.x}
                  y2={at.y + at.ls * 0.3}
                  stroke={penColor}
                  strokeWidth={1.5}
                />
                <text
                  x={at.x + at.ls * 0.3}
                  y={at.y}
                  fontFamily={HAND_FONT}
                  fontSize={at.ls * TEXT_SIZE_SPACES}
                  fill={penColor}
                >
                  Abc
                </text>
              </g>
            );
          }
          return at && tool !== 'text' ? (
            <g style={{ pointerEvents: 'none' }}>
              <InkGlyphSvg
                glyph={tool}
                x={at.x}
                y={at.y}
                ls={at.ls}
                staffPos={preview.staffPos}
                color={penColor}
                seed={7}
                opacity={0.45}
              />
            </g>
          ) : null;
        })()}
      <g>{overlays}</g>
    </svg>
  );

  if (!textDraft || !draftAt) return svg;

  const size = draftAt.ls * TEXT_SIZE_SPACES;
  return (
    <>
      {svg}
      {/* Typed straight onto the page, in the hand it will be drawn in. The page is scaled by the
          zoom around it, so layout units place it exactly where the text will sit. */}
      <input
        ref={draftInputRef}
        autoFocus
        aria-label={textDraftLabel}
        value={textDraft.value}
        maxLength={300}
        placeholder={textDraftPlaceholder}
        onChange={(e) => onTextDraftChange(e.target.value)}
        onBlur={() => {
          if (pointerLeftDraft.current) return;
          window.setTimeout(() => draftInputRef.current?.focus(), 0);
        }}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          // The score listens for keys too; while typing, every key is the text's.
          e.stopPropagation();
          if (e.key === 'Enter') {
            e.preventDefault();
            onTextDraftCommit();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            onTextDraftCancel();
          }
        }}
        style={{
          position: 'absolute',
          left: draftAt.x - draftAt.ls * 0.2,
          top: draftAt.y - size * 0.95,
          zIndex: 13,
          width: Math.max(textDraft.value.length + 4, 14) * size * 0.5,
          height: size * 1.3,
          padding: `0 ${draftAt.ls * 0.2}px`,
          font: `${size}px ${HAND_FONT}`,
          color: penColor,
          background: 'rgba(255, 255, 255, 0.85)',
          border: `1px dashed ${penColor}`,
          borderRadius: 4,
          outline: 'none',
        }}
      />
    </>
  );
}
