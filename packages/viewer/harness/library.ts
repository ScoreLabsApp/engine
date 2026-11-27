/**
 * Renders a real library score and reports what collided, for the engraving audit of the
 * most-viewed public-domain scores.
 *
 * Unlike the other harnesses, nothing here is hand-built: the scores come from
 * `public/audit-library/`, unpacked by `scripts/extract_audit_scores.ts`, so what is being judged
 * is the engraving of files people actually open. Each page is painted through `inkProbe`, which
 * records every mark. `inkCollisions` reports the pairs that should never have met, and
 * `inkPlacement` reports the marks that touch nothing but are in the wrong place, and
 * `layoutRules` reports what the ink can no longer answer for — a stem pointing the wrong way
 * is a question about the note's pitch, which only the layout still knows.
 *
 *   /harness/library.html?file=07.xml&pages=3
 *
 * Laid out at the file's own staff size and paper, as the app does; `&page=default` lays it out
 * at `DEFAULT_LAYOUT_CONFIG` instead.
 *
 * `window.__audit` carries the report, which is what `scripts/audit_library.ts` reads.
 */
import { MusicXMLParser } from '../importers';
import {
  DEFAULT_LAYOUT_CONFIG,
  LayoutConfig,
  calculateScoreLayout,
  collectSpacingSegments,
  measureRhythmicWidth,
  resolveLayoutConfig,
  resolveViewLayoutConfig,
} from '../layouts';
import { KeySignature, Score, TimeSignature } from '../models';
import { ScoreRenderer, ensureMusicFont } from '../rendering';
import type { MarkingBox } from '../rendering/Markings';
import { Collision, findCollisions, summarise } from './inkCollisions';
import { PlacementFault, findPlacementFaults, summarisePlacement } from './inkPlacement';
import { InkRecord, createProbe } from './inkProbe';
import { LayoutCoverage, LayoutFault, findLayoutFaults, summariseLayout } from './layoutRules';
import { ShapeFault, findInstrumentFaults, findShapeFaults, summariseShape } from './markRules';

interface PageReport {
  page: number;
  collisions: Collision[];
  /** Marks placed legally but wrongly — see `inkPlacement`. */
  placement: PlacementFault[];
  inkCount: number;
  /** Categories the probe could not name, with the frames that drew them. */
  uncategorised: { frames: string[]; count: number }[];
}

/**
 * A bar given less width than its own notes ask for.
 *
 * `collectSpacingSegments` states the minimum each onset needs — Gould's spacing table with a
 * floor under it — and `distributeSpacing` shrinks every segment by a flat proportion when the
 * system cannot pay for them all. Nothing reports that it happened, and the bar is simply drawn
 * too narrow: accidentals over noteheads, stems through beams. It is the cause behind whole
 * families of collisions rather than a collision itself, so it is counted separately.
 */
export interface CrushedBar {
  page: number;
  system: number;
  staff: number;
  measure: number;
  /** What the notes asked for, in pixels. */
  required: number;
  /** What the bar was given for its music, header excluded. */
  allocated: number;
  /** Below 1 the bar is crushed; 0.5 means every gap is half what it should be. */
  ratio: number;
}

export interface AuditReport {
  file: string;
  title: string;
  composer: string;
  parts: number;
  staves: number;
  measures: number;
  pages: number;
  pagesChecked: number;
  ls: number;
  pageReports: PageReport[];
  tally: Record<string, number>;
  /** A count per placement rule, alongside `tally`'s count per collision rule. */
  placementTally: Record<string, number>;
  /** Faults read off the score layout rather than the ink — see `layoutRules`. */
  layoutFaults: LayoutFault[];
  layoutTally: Record<string, number>;
  /** What each layout rule actually examined — a zero above is only readable against this. */
  layoutCoverage: LayoutCoverage;
  crushed: CrushedBar[];
  /** Marks drawn in the wrong shape or joined to the wrong note — see `markRules`. */
  shapeFaults: ShapeFault[];
  shapeTally: Record<string, number>;
  error?: string;
}

/** The shallowest overlap, in staff spaces, the audit reports as a collision. */
const GRAZE_SPACES = 0.05;

const params = new URLSearchParams(location.search);
const file = params.get('file') ?? '01.xml';
const maxPages = Number(params.get('pages') ?? 3);
const oversample = Number(params.get('oversample') ?? 2);
/** `?colour=1` paints each kind of mark in its own colour — see `CATEGORY_COLOUR`. */
const colourValue = params.get('colour');
const colourise = colourValue === 'index' ? ('index' as const) : colourValue === '1';
/** `?only=curve` paints nothing but slurs and ties, to see one kind of mark on its own. */
const onlyCat = params.get('only') ?? undefined;
/** `?grid=1` rules the page in layout coordinates, so a report's x/y can be found by eye. */
const grid = params.get('grid') === '1';
/** `?marks=1` rings every reported collision where it was found. */
const marks = params.get('marks') === '1';
const root = document.getElementById('root')!;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

/** Group the ink the probe could not name, so a missing category shows up once. */
function uncategorised(ink: InkRecord[]): { frames: string[]; count: number }[] {
  const seen = new Map<string, { frames: string[]; count: number }>();

  for (const r of ink) {
    if (r.cat !== 'other' || !r.frames) continue;
    const key = r.frames.slice(0, 3).join('<');
    const found = seen.get(key);
    if (found) found.count++;
    else seen.set(key, { frames: r.frames.slice(0, 4), count: 1 });
  }
  return [...seen.values()].sort((a, b) => b.count - a.count).slice(0, 12);
}

/** A 50-unit rule over the page, labelled every 100, in the coordinates the report uses. */
function drawGrid(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.save();
  ctx.lineWidth = 0.3;
  ctx.font = '7px ui-monospace, monospace';

  for (let x = 0; x <= w; x += 50) {
    ctx.strokeStyle = x % 100 === 0 ? 'rgba(37,99,235,0.45)' : 'rgba(37,99,235,0.18)';
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
    if (x % 100 === 0) {
      ctx.fillStyle = 'rgba(37,99,235,0.85)';
      ctx.fillText(String(x), x + 1, 8);
    }
  }

  for (let y = 0; y <= h; y += 50) {
    ctx.strokeStyle = y % 100 === 0 ? 'rgba(37,99,235,0.45)' : 'rgba(37,99,235,0.18)';
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
    if (y % 100 === 0) {
      ctx.fillStyle = 'rgba(37,99,235,0.85)';
      ctx.fillText(String(y), 1, y - 1);
    }
  }

  ctx.restore();
}

/** Ring each collision, so the report and the paper can be read side by side. */
function markCollisions(ctx: CanvasRenderingContext2D, collisions: Collision[]): void {
  ctx.save();
  ctx.lineWidth = 0.6;

  for (const c of collisions) {
    ctx.strokeStyle = c.severity === 'hard' ? 'rgba(220,38,38,0.9)' : 'rgba(245,158,11,0.9)';
    ctx.beginPath();
    ctx.arc(c.x, c.y, 5, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Box each placement fault, so the two kinds of finding can be told apart on the paper.
 *
 * A collision is ringed; a mark in the wrong place is boxed. Both are drawn in the same pass,
 * and a mark carrying both is the interesting case.
 */
function markPlacement(ctx: CanvasRenderingContext2D, faults: PlacementFault[]): void {
  ctx.save();
  ctx.lineWidth = 0.6;

  for (const f of faults) {
    ctx.strokeStyle = f.severity === 'hard' ? 'rgba(37,99,235,0.9)' : 'rgba(14,165,233,0.7)';
    ctx.strokeRect(f.x - 6, f.y - 6, 12, 12);
  }

  ctx.restore();
}

/** A shape fault is drawn as a magenta diamond, apart from the rings and boxes. */
function markShape(ctx: CanvasRenderingContext2D, faults: ShapeFault[], ls: number): void {
  ctx.save();
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = 'rgba(219,39,119,0.9)';
  const r = ls * 1.2;

  for (const f of faults) {
    ctx.beginPath();
    ctx.moveTo(f.x, f.y - r);
    ctx.lineTo(f.x + r, f.y);
    ctx.lineTo(f.x, f.y + r);
    ctx.lineTo(f.x - r, f.y);
    ctx.closePath();
    ctx.stroke();
  }

  ctx.restore();
}

/** Every bar on the page that was squeezed below the width its own notes ask for. */
function findCrushedBars(
  layout: ReturnType<typeof calculateScoreLayout>,
  config: LayoutConfig,
  score?: Score,
): CrushedBar[] {
  const out: CrushedBar[] = [];
  /** The key in force on each staff, carried across systems — a bar rarely restates it. */
  const runningKey = new Map<number, KeySignature | undefined>();
  const runningTime = new Map<number, TimeSignature | undefined>();

  layout.pages.forEach((page, pageIndex) => {
    page.systemLayouts.forEach((system, systemIndex) => {
      system.staffLayouts.forEach((staff, staffIndex) => {
        staff.measureLayouts.forEach((ml) => {
          const clef = ml.noteLayouts[0]?.clef;
          if (!clef) return;
          if (ml.measure?.keySignature !== undefined) {
            runningKey.set(staffIndex, ml.measure.keySignature);
          }
          if (ml.measure?.timeSignature !== undefined) {
            runningTime.set(staffIndex, ml.measure.timeSignature);
          }

          const mTimeSig = runningTime.get(staffIndex) ?? score?.timeSignature;
          const fullBarQuarters = mTimeSig ? mTimeSig.beats * (4 / mTimeSig.beatType) : 4;
          let barQuarters = 0;

          for (const voice of ml.measure?.voices ?? []) {
            const vDur = voice.reduce((sum, ns) => sum + ns.getDurationValue(), 0);
            if (vDur > barQuarters) barQuarters = vDur;
          }

          const durationRatio =
            fullBarQuarters > 0 && barQuarters > 0
              ? Math.min(1.0, barQuarters / fullBarQuarters)
              : 1.0;

          const required = measureRhythmicWidth(
            collectSpacingSegments(ml.measure, config, clef, runningKey.get(staffIndex)),
            config.staffLineSpacing,
            durationRatio,
          );
          // The header — clef, key, meter — is not part of what the notes were given.
          const header = ml.headerConfig ? ml.headerConfig.timeSigX - ml.x : 0;
          const allocated = ml.width - header;

          if (allocated >= required || required <= 0) return;

          out.push({
            page: pageIndex,
            system: systemIndex,
            staff: staffIndex,
            measure: ml.measureNumber,
            required: Math.round(required),
            allocated: Math.round(allocated),
            ratio: Number((allocated / required).toFixed(3)),
          });
        });
      });
    });
  });

  return out;
}

async function run(): Promise<AuditReport> {
  await ensureMusicFont();

  const res = await fetch(`/audit-library/${file}`);
  let score: Score;

  if (file.endsWith('.json')) {
    const data = await res.json();
    score = Score.fromJSON(data.score ?? data);
  } else {
    const xml = await res.text();
    score = Score.fromJSON(new MusicXMLParser().parse(xml));
  }

  // The page the file was engraved on — its staff size and paper — as the app lays it out.
  // Laying out at the defaults, as this did, audited every score at 9 px a space on A4: the
  // Debussy song asks for 5.5, the Nutcracker full score for 3 on a taller sheet (HAR-1).
  // `?page=default` gives the old behaviour.
  const config: LayoutConfig =
    params.get('page') === 'default'
      ? { ...DEFAULT_LAYOUT_CONFIG }
      : resolveViewLayoutConfig(
          score,
          { ...DEFAULT_LAYOUT_CONFIG, ...score.layoutConfig },
          undefined,
        );
  const layout = calculateScoreLayout(score, config);
  const ls = layout.layoutConfig?.staffLineSpacing ?? config.staffLineSpacing;

  const report: AuditReport = {
    file,
    title: score.title ?? '',
    composer: score.composer ?? '',
    parts: score.parts.length,
    staves: score.parts.reduce((n, p) => n + p.staves.length, 0),
    measures: score.parts[0]?.staves[0]?.measures.length ?? 0,
    pages: layout.pages.length,
    pagesChecked: 0,
    ls,
    pageReports: [],
    tally: {},
    placementTally: {},
    layoutFaults: [],
    layoutTally: {},
    layoutCoverage: {
      notes: 0,
      forced: 0,
      byPitch: 0,
      beamGroups: 0,
      stems: 0,
      accidentals: 0,
      spacingGaps: 0,
    },
    // Resolved here rather than read off the layout: `ScoreLayout.layoutConfig` hands back the
    // *raw* config, whose spacing fields are still multipliers of the staff space, while the
    // layout works internally in pixels. Measuring against it divides every width by the
    // rastral and reports that nothing is ever crushed.
    crushed: findCrushedBars(layout, resolveLayoutConfig(config), score),
    shapeFaults: [],
    shapeTally: {},
  };

  const head = el('h2', undefined, `${file} — ${report.title || '(untitled)'}`);
  root.appendChild(head);
  root.appendChild(
    el(
      'p',
      'meta',
      `${report.composer} · ${report.parts} part(s), ${report.staves} stave(s), ` +
        `${report.measures} bars, ${report.pages} page(s), ls=${ls.toFixed(2)}`,
    ),
  );

  const reportBox = el('div');
  reportBox.id = 'report';
  root.appendChild(reportBox);

  window.__layout = layout;

  // Read off the layout rather than the page, so it does not depend on which pages are painted
  // below — but limited to the same pages, so every number in the report covers the same music.
  const layoutCheck = findLayoutFaults(layout, maxPages);
  report.layoutFaults = layoutCheck.faults;
  report.layoutCoverage = layoutCheck.coverage;
  report.layoutTally = summariseLayout(report.layoutFaults);

  const all: Collision[] = [];
  const allPlacement: PlacementFault[] = [];
  const allShape: ShapeFault[] = findInstrumentFaults(score);

  for (let p = 0; p < Math.min(maxPages, layout.pages.length); p++) {
    const page = layout.pages[p];

    const holder = el('div', 'page');
    holder.id = `page-${p}`;
    root.appendChild(holder);

    const canvas = el('canvas');
    canvas.width = page.width * oversample;
    canvas.height = page.height * oversample;
    // Shown at exactly one CSS pixel per layout unit, so a screenshot of this element can be
    // cropped with the coordinates the collision report gives.
    canvas.style.width = `${page.width}px`;
    canvas.style.height = `${page.height}px`;
    holder.appendChild(canvas);

    const real = canvas.getContext('2d')!;
    real.fillStyle = '#fff';
    real.fillRect(0, 0, canvas.width, canvas.height);
    real.scale(oversample, oversample);

    const probe = createProbe(real, oversample, colourise, onlyCat);

    const renderer = new ScoreRenderer(probe.ctx, config);

    try {
      renderer.render(score, layout, p);
    } catch (err) {
      const pre = el('pre', 'err', String(err instanceof Error ? err.stack : err));
      holder.appendChild(pre);
      report.error = String(err);
    }

    // Kept for poking at from the console: `__ink[0].filter(r => r.x1 > 900)` is how a
    // mysterious shape on the page is identified.
    (window.__ink ??= [])[p] = probe.ink;
    // What the renderer says it drew — each mark's kind, note and path — for `markRules`.
    (window.__marks ??= [])[p] = [...renderer.markingBoxes];

    // A touch under a twentieth of a space is a quarter of a pixel at print size: ink that grazes
    // ink, not marks set on each other. Counted, it hid the real ones among Moonlight's thirteen
    // hairpin grazes; a regression has to start deeper than this to be missed.
    const collisions = findCollisions(probe.ink, ls).filter((c) => c.depth >= GRAZE_SPACES);
    const placement = findPlacementFaults(probe.ink, ls);
    const shape = findShapeFaults(renderer.markingBoxes, page, probe.ink, ls, p);
    allShape.push(...shape);

    if (grid) drawGrid(real, page.width, page.height);

    if (marks) {
      markCollisions(real, collisions);
      markPlacement(real, placement);
      markShape(real, shape, ls);
    }
    all.push(...collisions);
    allPlacement.push(...placement);
    report.pageReports.push({
      page: p,
      collisions,
      placement,
      inkCount: probe.ink.length,
      uncategorised: uncategorised(probe.ink),
    });
    report.pagesChecked++;
  }

  report.tally = summarise(all);
  report.placementTally = summarisePlacement(allPlacement);
  report.shapeFaults = allShape;
  report.shapeTally = summariseShape(allShape);

  const table = el('table');
  const entries = [
    ...Object.entries(report.tally),
    ...Object.entries(report.placementTally).map(([k, v]): [string, number] => [
      `${k} (placement)`,
      v,
    ]),
  ].sort((a, b) => b[1] - a[1]);

  if (entries.length === 0) {
    reportBox.appendChild(el('div', undefined, 'no collisions, nothing misplaced'));
  } else {
    for (const [k, n] of entries) {
      const tr = el('tr');
      tr.appendChild(el('td', undefined, String(n)));
      tr.appendChild(el('td', undefined, k));
      table.appendChild(tr);
    }
    reportBox.appendChild(table);
  }

  return report;
}

declare global {
  interface Window {
    __audit?: AuditReport;
    __ink?: InkRecord[][];
    /** The score layout itself, for questions the ink cannot answer — a measure's own x and
     * width, what the spacing pass decided, where a header really ends. */
    __layout?: ReturnType<typeof calculateScoreLayout>;
    __marks?: MarkingBox[][];
  }
}

try {
  window.__audit = await run();
} catch (err) {
  window.__audit = {
    file,
    title: '',
    composer: '',
    parts: 0,
    staves: 0,
    measures: 0,
    pages: 0,
    pagesChecked: 0,
    ls: 0,
    pageReports: [],
    tally: {},
    placementTally: {},
    layoutFaults: [],
    layoutTally: {},
    layoutCoverage: {
      notes: 0,
      forced: 0,
      byPitch: 0,
      beamGroups: 0,
      stems: 0,
      accidentals: 0,
      spacingGaps: 0,
    },
    crushed: [],
    shapeFaults: [],
    shapeTally: {},
    error: String(err instanceof Error ? err.stack : err),
  };
  root.appendChild(el('pre', 'err', window.__audit.error));
}

document.body.dataset.ready = 'true';
