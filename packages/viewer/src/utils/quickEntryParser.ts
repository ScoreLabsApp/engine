import {
  Clef,
  Duration,
  Dynamic,
  HairpinType,
  KeySignature,
  MetricModulation,
  Score,
  Tempo,
  TimeSignature,
} from '@scorelabs/core';

import { NoteSelection } from '../hooks/types';

export type QuickEntryMode = 'auto' | 'time' | 'key' | 'dynamic' | 'tempo' | 'clef';

const KEY_SIGNATURE_MAP: Record<string, KeySignature> = {
  c: { fifths: 0 },
  g: { fifths: 1 },
  d: { fifths: 2 },
  a: { fifths: 3 },
  e: { fifths: 4 },
  b: { fifths: 5 },
  'f#': { fifths: 6 },
  'c#': { fifths: 7 },
  f: { fifths: -1 },
  bb: { fifths: -2 },
  eb: { fifths: -3 },
  ab: { fifths: -4 },
  db: { fifths: -5 },
  gb: { fifths: -6 },
  cb: { fifths: -7 },
  am: { fifths: 0 },
  em: { fifths: 1 },
  bm: { fifths: 2 },
  'f#m': { fifths: 3 },
  'c#m': { fifths: 4 },
  'g#m': { fifths: 5 },
  'd#m': { fifths: 6 },
  'a#m': { fifths: 7 },
  dm: { fifths: -1 },
  gm: { fifths: -2 },
  cm: { fifths: -3 },
  fm: { fifths: -4 },
  bbm: { fifths: -5 },
  ebm: { fifths: -6 },
  abm: { fifths: -7 },
};

const DYNAMIC_VALUES = new Set<string>(Object.values(Dynamic));

const CLEF_MAP: Record<string, Clef> = {
  treble: Clef.Treble,
  g: Clef.Treble,
  'treble+8': Clef.Treble8vaAlta,
  treble8va: Clef.Treble8vaAlta,
  'treble+15': Clef.Treble15maAlta,
  treble15ma: Clef.Treble15maAlta,
  'treble-8': Clef.Treble8vaBassa,
  treble8vb: Clef.Treble8vaBassa,
  'french-violin': Clef.FrenchViolin,
  french: Clef.FrenchViolin,
  bass: Clef.Bass,
  f: Clef.Bass,
  'bass+8': Clef.Bass8vaAlta,
  bass8va: Clef.Bass8vaAlta,
  'bass-8': Clef.Bass8vaBassa,
  bass8vb: Clef.Bass8vaBassa,
  'bass-15': Clef.Bass15maBassa,
  bass15mb: Clef.Bass15maBassa,
  alto: Clef.Alto,
  c: Clef.Alto,
  tenor: Clef.Tenor,
  soprano: Clef.Soprano,
  'mezzo-soprano': Clef.MezzoSoprano,
  mezzo: Clef.MezzoSoprano,
  baritone: Clef.Baritone,
  percussion: Clef.Percussion,
  perc: Clef.Percussion,
  tab: Clef.Tab,
};

function parseDurationToken(token: string): { duration: Duration; dots: number } | null {
  const clean = token.trim().toLowerCase();
  const dots = (clean.match(/[d.]/g) ?? []).length;
  const base = clean.replace(/[d.]/g, '');

  switch (base) {
    case 'w':
    case '1':
      return { duration: Duration.Whole, dots };
    case 'h':
    case '2':
    case '𝅗𝅥':
      return { duration: Duration.Half, dots };
    case 'q':
    case '4':
    case '♩':
    case '𝅘𝅥':
      return { duration: Duration.Quarter, dots };
    case 'e':
    case '8':
    case '♪':
    case '𝅘𝅥𝅮':
      return { duration: Duration.Eighth, dots };
    case 's':
    case '16':
      return { duration: Duration.Sixteenth, dots };
    default:
      return null;
  }
}

export function parseQuickTimeSignature(raw: string): TimeSignature | null {
  const text = raw.trim().toLowerCase();

  if (text === 'c' || text === 'common') {
    return { beats: 4, beatType: 4, symbol: 'common' };
  }
  if (text === 'cut' || text === 'alla breve' || text === 'c/') {
    return { beats: 2, beatType: 2, symbol: 'cut' };
  }

  // Alternating meter: e.g. "3/4 + 2/4" or "3/4+2/4"
  const altMatch = text.match(/^(\d+)\s*\/\s*(\d+)\s*\+\s*(\d+)\s*\/\s*(\d+)$/);

  if (altMatch) {
    const beats = parseInt(altMatch[1], 10);
    const beatType = parseInt(altMatch[2], 10);
    const altBeats = parseInt(altMatch[3], 10);
    const altBeatType = parseInt(altMatch[4], 10);

    if (beats > 0 && beatType > 0 && altBeats > 0 && altBeatType > 0) {
      return {
        beats,
        beatType,
        alternating: { beats: altBeats, beatType: altBeatType },
      };
    }
  }

  // Additive meter: e.g. "2+2+3/8"
  const additiveMatch = text.match(/^(\d+(?:\+\d+)+)\s*\/\s*(\d+)$/);

  if (additiveMatch) {
    const groups = additiveMatch[1].split('+').map((n) => parseInt(n, 10));
    const beatType = parseInt(additiveMatch[2], 10);
    const beats = groups.reduce((s, n) => s + n, 0);

    if (beats > 0 && beatType > 0 && groups.every((g) => g > 0)) {
      return { beats, beatType, beatGroups: groups };
    }
  }

  const stdMatch = text.match(/^(\d+)\s*\/\s*(\d+)$/);

  if (stdMatch) {
    const beats = parseInt(stdMatch[1], 10);
    const beatType = parseInt(stdMatch[2], 10);

    if (beats > 0 && beatType > 0) {
      return { beats, beatType };
    }
  }

  return null;
}

export function parseQuickKeySignature(raw: string): KeySignature | null {
  const text = raw.trim().toLowerCase().replace(/\s+/g, '');

  if (KEY_SIGNATURE_MAP[text]) {
    return KEY_SIGNATURE_MAP[text];
  }

  const numMatch = text.match(/^([+-]?\d+)$/);

  if (numMatch) {
    const fifths = parseInt(numMatch[1], 10);

    if (fifths >= -7 && fifths <= 7) {
      return { fifths };
    }
  }

  const accMatch = text.match(/^(\d+)(#|b)$/);

  if (accMatch) {
    const count = parseInt(accMatch[1], 10);

    if (count >= 0 && count <= 7) {
      return { fifths: accMatch[2] === '#' ? count : -count };
    }
  }
  return null;
}

export function parseQuickClef(raw: string): Clef | null {
  const text = raw.trim().toLowerCase().replace(/\s+/g, '-');
  return CLEF_MAP[text] ?? null;
}

export function parseQuickTempo(raw: string, fallbackBpm = 120): Tempo | null {
  const text = raw.trim();
  if (!text) return null;

  let metricModulation: MetricModulation | undefined;
  let working = text;

  // Check for metric modulation token like q=q., q.=q, qd=q, e=e, h=q
  const modRegex = /(?:^|\s)([whqes4821][d.]*)\s*=\s*([whqes4821][d.]*)(?=\s|$)/i;
  const modMatch = working.match(modRegex);

  if (modMatch) {
    const left = parseDurationToken(modMatch[1]);
    const right = parseDurationToken(modMatch[2]);
    // Only treat as metric modulation if the right side is a duration letter (not a pure BPM number >= 20)
    const rightNum = Number(modMatch[2]);

    if (left && right && !(Number.isFinite(rightNum) && rightNum >= 20)) {
      metricModulation = {
        fromDuration: left.duration,
        fromDots: left.dots || undefined,
        toDuration: right.duration,
        toDots: right.dots || undefined,
      };
      working = working.replace(modMatch[0], '').trim();
    }
  }

  let duration = Duration.Quarter;
  let dotCount = 0;
  let bpm: number | undefined;

  const explicitBeatBpm = working.match(/(?:^|\s)([whqes♩♪][d.]*)\s*=\s*(\d{2,3})\b/i);

  if (explicitBeatBpm) {
    const parsedDur = parseDurationToken(explicitBeatBpm[1]);

    if (parsedDur) {
      duration = parsedDur.duration;
      dotCount = parsedDur.dots;
    }
    bpm = parseInt(explicitBeatBpm[2], 10);
    working = working.replace(explicitBeatBpm[0], '').trim();
  } else {
    const bareBpm = working.match(/(?:=\s*)?\b(\d{2,3})\b/);

    if (bareBpm) {
      bpm = parseInt(bareBpm[1], 10);
      working = working.replace(bareBpm[0], '').trim();
    }
  }

  const label = working.replace(/^[-=,]+|[-=,]+$/g, '').trim() || undefined;
  if (bpm === undefined && !metricModulation && !label) return null;

  return {
    bpm: bpm ?? fallbackBpm,
    duration,
    dotCount: dotCount || undefined,
    text: label,
    metricModulation,
  };
}

/**
 * Parses and applies a quick-entry popover command (`Shift+T`, `Shift+K`, `Shift+D`, `Shift+M`, `Shift+C`)
 * directly to `score` at `selection`.
 */
export function applyQuickEntryCommand(
  score: Score,
  selection: NoteSelection[],
  rawInput: string,
  mode: QuickEntryMode = 'auto',
): Score | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  let effectiveMode = mode;
  let body = trimmed;

  const prefixMatch = trimmed.match(/^(t|time|k|key|d|dyn|m|tempo|c|clef)\s*:\s*(.+)$/i);

  if (prefixMatch) {
    const p = prefixMatch[1].toLowerCase();
    body = prefixMatch[2].trim();
    if (p === 't' || p === 'time') effectiveMode = 'time';
    else if (p === 'k' || p === 'key') effectiveMode = 'key';
    else if (p === 'd' || p === 'dyn') effectiveMode = 'dynamic';
    else if (p === 'm' || p === 'tempo') effectiveMode = 'tempo';
    else if (p === 'c' || p === 'clef') effectiveMode = 'clef';
  }

  const firstSel: NoteSelection = selection[0] ?? {
    partIndex: 0,
    staffIndex: 0,
    measureIndex: 0,
    noteIndex: 0,
    voiceIndex: 0,
  };
  const mIdx = firstSel.measureIndex;

  // 1. Time Signature
  if (effectiveMode === 'time' || effectiveMode === 'auto') {
    const ts = parseQuickTimeSignature(body);

    if (
      ts &&
      (effectiveMode === 'time' || body.includes('/') || body === 'cut' || body === 'common')
    ) {
      let next = score.withMeasureMetadata(mIdx, { timeSignature: ts });

      if (mIdx === 0) {
        next = next.withTimeSignature(ts);
      }
      return next;
    }
    if (effectiveMode === 'time') return null;
  }

  // 2. Dynamic / Hairpin
  if (effectiveMode === 'dynamic' || effectiveMode === 'auto') {
    const hairpinMatch = body.match(/^([a-z]+)?\s*(<|>|cresc\.?|dim\.?|decresc\.?)\s*([a-z]+)?$/i);

    if (hairpinMatch) {
      const startDynRaw = hairpinMatch[1]?.toLowerCase();
      const hpSymbol = hairpinMatch[2].toLowerCase();
      const endDynRaw = hairpinMatch[3]?.toLowerCase();
      const startDyn =
        startDynRaw && DYNAMIC_VALUES.has(startDynRaw) ? (startDynRaw as Dynamic) : undefined;
      const endDyn =
        endDynRaw && DYNAMIC_VALUES.has(endDynRaw) ? (endDynRaw as Dynamic) : undefined;
      const hpType =
        hpSymbol === '<' || hpSymbol.startsWith('cresc')
          ? HairpinType.Crescendo
          : HairpinType.Decrescendo;

      const startSel = firstSel;
      const endSel =
        selection.length > 1
          ? selection[selection.length - 1]
          : { ...firstSel, noteIndex: firstSel.noteIndex + 1 };

      let next = score;
      const startStaff = next.parts[startSel.partIndex]?.staves[startSel.staffIndex];
      const startVoice = startStaff?.measures[startSel.measureIndex]?.getVoice(
        startSel.voiceIndex || 0,
      );
      const startNs = startVoice?.[startSel.noteIndex];
      if (!startNs) return null;

      let updatedStart = startNs.withHairpin({ type: hpType, placement: 'start' });
      if (startDyn) updatedStart = updatedStart.withDynamic(startDyn);
      next = next.replaceNote(
        startSel.partIndex,
        startSel.staffIndex,
        startSel.measureIndex,
        startSel.noteIndex,
        updatedStart,
        startSel.voiceIndex || 0,
      );

      const endStaff = next.parts[endSel.partIndex]?.staves[endSel.staffIndex];
      const endVoice = endStaff?.measures[endSel.measureIndex]?.getVoice(endSel.voiceIndex || 0);
      const endNs = endVoice?.[endSel.noteIndex];

      if (endNs) {
        let updatedEnd = endNs.withHairpin({ type: hpType, placement: 'stop' });
        if (endDyn) updatedEnd = updatedEnd.withDynamic(endDyn);
        next = next.replaceNote(
          endSel.partIndex,
          endSel.staffIndex,
          endSel.measureIndex,
          endSel.noteIndex,
          updatedEnd,
          endSel.voiceIndex || 0,
        );
      }
      return next;
    }

    const lowerDyn = body.toLowerCase();

    if (DYNAMIC_VALUES.has(lowerDyn)) {
      const dyn = lowerDyn as Dynamic;
      const targets = selection.length > 0 ? selection : [firstSel];
      let next = score;

      for (const sel of targets) {
        const ns = next.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[
          sel.measureIndex
        ]?.getVoice(sel.voiceIndex || 0)?.[sel.noteIndex];
        if (!ns) continue;
        next = next.replaceNote(
          sel.partIndex,
          sel.staffIndex,
          sel.measureIndex,
          sel.noteIndex,
          ns.withDynamic(dyn),
          sel.voiceIndex || 0,
        );
      }
      return next;
    }
    if (effectiveMode === 'dynamic') return null;
  }

  // 3. Clef
  if (effectiveMode === 'clef' || effectiveMode === 'auto') {
    const clef = parseQuickClef(body);

    if (
      clef &&
      (effectiveMode === 'clef' || body.toLowerCase().length > 1) // Avoid matching single letters 'c', 'f', 'g' as clefs in auto mode when they could be keys
    ) {
      let next = score;
      const staff = next.parts[firstSel.partIndex]?.staves[firstSel.staffIndex];
      const measure = staff?.measures[mIdx];
      if (!staff || !measure) return null;
      next = next.replaceMeasure(
        firstSel.partIndex,
        firstSel.staffIndex,
        mIdx,
        measure.withClef(clef),
      );
      if (mIdx === 0) {
        const updatedStaff =
          next.parts[firstSel.partIndex].staves[firstSel.staffIndex].withClef(clef);
        const newStaves = [...next.parts[firstSel.partIndex].staves];
        newStaves[firstSel.staffIndex] = updatedStaff;
        const newParts = [...next.parts];
        newParts[firstSel.partIndex] = next.parts[firstSel.partIndex].withStaves(newStaves);
        next = next.withParts(newParts);
      }
      return next;
    }
    if (effectiveMode === 'clef') return null;
  }

  // 4. Key Signature
  if (effectiveMode === 'key' || effectiveMode === 'auto') {
    const ks = parseQuickKeySignature(body);

    if (ks) {
      let next = score.updateMeasureSignatures(mIdx, { keySignature: ks });

      if (mIdx === 0) {
        next = next.withKeySignature(ks);
      }
      return next;
    }
    if (effectiveMode === 'key') return null;
  }

  // 5. Tempo & Metric Modulation
  if (effectiveMode === 'tempo' || effectiveMode === 'auto') {
    const tempo = parseQuickTempo(body, score.bpm);

    if (tempo) {
      let next = score.withMeasureMetadata(mIdx, { tempo });

      if (mIdx === 0) {
        next = next.withTempo(tempo.bpm, tempo.duration, tempo.dotCount ?? 0, tempo.text);
      }
      return next;
    }
  }

  return null;
}
