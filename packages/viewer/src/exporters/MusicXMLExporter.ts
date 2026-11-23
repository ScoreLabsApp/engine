import {
  Accidental,
  Arpeggio,
  Articulation,
  BarlineStyle,
  Bowing,
  Clef,
  Duration,
  FERMATA_SHAPE_TO_MUSICXML,
  GlissandoType,
  HairpinType,
  HarmonicType,
  KeySignature,
  MixerChannel,
  NoteheadShape,
  Ornament,
  OttavaPlacement,
  OttavaType,
  Pitch,
  Syllabic,
  Tuplet,
  accidentalForAlter,
  isUnpitchedInstrument,
  mixerChannel,
  parseChordSymbol,
  resolveUnpitched,
  transposeKeySignature,
  transposedKeyFifths,
} from '@scorelabs/core';

import { Measure } from '../../models/Measure';
import { NoteSet } from '../../models/NoteSet';
import { Part } from '../../models/Part';
import { Score } from '../../models/Score';
import { PercussionMapEntry } from '../../models/types';

/**
 * The mix, as `<midi-instrument>` writes it.
 *
 * MusicXML has no mute, so a muted part is exported at volume 0 — silent, which is what
 * the mute means, and reversible by whoever opens the file. Its `volume` is a percentage
 * of full rather than of the instrument's natural level, so a fader pushed past unity is
 * clamped to it and, being MusicXML's own default, then writes nothing at all — the boost
 * is simply not expressible. `pan` is in degrees, -90 hard left through 90 hard right.
 *
 * Nothing is written for a part left at its defaults, so scores nobody has mixed export
 * byte-for-byte as they did before the mixer existed.
 */
function midiInstrumentMix(channel: MixerChannel): string {
  const volume = channel.muted ? 0 : Math.min(100, Math.round(channel.volume));
  let xml = '';

  if (volume !== 100) xml += `        <volume>${volume}</volume>\n`;
  if (Math.round(channel.pan) !== 0) xml += `        <pan>${Math.round(channel.pan * 0.9)}</pan>\n`;

  return xml;
}

/** Readable names for the General MIDI percussion set, for `<instrument-name>`. */
const GM_DRUM_NAMES: Record<number, string> = {
  35: 'Acoustic Bass Drum',
  36: 'Bass Drum 1',
  37: 'Side Stick',
  38: 'Acoustic Snare',
  39: 'Hand Clap',
  40: 'Electric Snare',
  41: 'Low Floor Tom',
  42: 'Closed Hi Hat',
  43: 'High Floor Tom',
  44: 'Pedal Hi-Hat',
  45: 'Low Tom',
  46: 'Open Hi-Hat',
  47: 'Low-Mid Tom',
  48: 'Hi-Mid Tom',
  49: 'Crash Cymbal 1',
  50: 'High Tom',
  51: 'Ride Cymbal 1',
  52: 'Chinese Cymbal',
  53: 'Ride Bell',
  54: 'Tambourine',
  55: 'Splash Cymbal',
  56: 'Cowbell',
  57: 'Crash Cymbal 2',
  58: 'Vibraslap',
  59: 'Ride Cymbal 2',
  60: 'Hi Bongo',
  61: 'Low Bongo',
  62: 'Mute Hi Conga',
  63: 'Open Hi Conga',
  64: 'Low Conga',
  65: 'High Timbale',
  66: 'Low Timbale',
  67: 'High Agogo',
  68: 'Low Agogo',
  69: 'Cabasa',
  70: 'Maracas',
  71: 'Short Whistle',
  72: 'Long Whistle',
  73: 'Short Guiro',
  74: 'Long Guiro',
  75: 'Claves',
  76: 'Hi Wood Block',
  77: 'Low Wood Block',
  78: 'Mute Cuica',
  79: 'Open Cuica',
  80: 'Mute Triangle',
  81: 'Open Triangle',
};

/**
 * Whether this part is written as unpitched percussion.
 *
 * Percussion is exported differently at every level — the notes become
 * `<unpitched>`, each drum needs its own `<score-instrument>`, and the whole
 * part belongs on MIDI channel 10 — so the question is asked once and threaded
 * through rather than re-derived at each site.
 */
function isPercussionPart(part: Part): boolean {
  // Timpani and mallets are percussion by family but written at pitch.
  return isUnpitchedInstrument(part.instrument);
}

/**
 * The General MIDI drums this part actually plays, in order.
 *
 * MusicXML gives every unpitched instrument its own `<score-instrument>`, which
 * each note then references, so the set has to be collected before the part-list
 * is written.
 */
function drumsUsedBy(part: Part): number[] {
  const used = new Set<number>();
  part.staves.forEach((staff) =>
    staff.measures.forEach((measure) =>
      measure.voices.forEach((voice) =>
        voice.forEach((noteSet) =>
          noteSet.notes.forEach((note) => {
            if (!note.isRest) used.add(resolveUnpitched(note, part.percussionMap));
          }),
        ),
      ),
    ),
  );
  return Array.from(used).sort((a, b) => a - b);
}

/** Diatonic step index to MusicXML note letter. */
const STEP_NAMES = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

/**
 * Generates MusicXML <transpose> element for transposing instruments.
 * Transposition is in semitones from written pitch to sounding pitch (e.g. -2 for Bb instruments).
 */
function transposeXml(transposition: number): string {
  if (!transposition) return '';

  let octaveChange = 0;
  let chromatic = transposition;

  while (chromatic > 11) {
    chromatic -= 12;
    octaveChange += 1;
  }
  while (chromatic < -11) {
    chromatic += 12;
    octaveChange -= 1;
  }

  const chromaticToDiatonic: Record<number, number> = {
    '-11': -7,
    '-10': -6,
    '-9': -5,
    '-8': -5,
    '-7': -4,
    '-6': -4,
    '-5': -3,
    '-4': -2,
    '-3': -2,
    '-2': -1,
    '-1': -1,
    0: 0,
    1: 1,
    2: 1,
    3: 2,
    4: 2,
    5: 3,
    6: 3,
    7: 4,
    8: 5,
    9: 5,
    10: 6,
    11: 6,
  };

  const diatonic = chromaticToDiatonic[chromatic] ?? 0;

  let xml = '        <transpose>\n';
  xml += `          <diatonic>${diatonic}</diatonic>\n`;
  xml += `          <chromatic>${chromatic}</chromatic>\n`;
  if (octaveChange !== 0) {
    xml += `          <octave-change>${octaveChange}</octave-change>\n`;
  }
  xml += '        </transpose>\n';

  return xml;
}

/**
 * Robust MusicXML Exporter
 *
 * This class translates the ScoreLabs internal model into standard MusicXML 4.0.
 * It supports multi-staff scores, complex notations, lyrics, ornaments, and technical markings.
 */
export class MusicXMLExporter {
  /**
   * Octaves from written to sounding pitch for each note set under an ottava in the part being
   * written. ScoreLabs stores written pitch; MusicXML's `<pitch>` is the sounding one, with the
   * `<octave-shift>` saying how the print is displaced from it.
   */
  private static ottavaOctaves = new Map<NoteSet, number>();

  /** Walk each staff in time order, every voice together, from each ottava's start to its stop. */
  private static ottavaOctavesOf(part: Part): Map<NoteSet, number> {
    const out = new Map<NoteSet, number>();

    for (const staff of part.staves) {
      let active = 0;

      for (const measure of staff.measures) {
        const events: { onset: number; ns: NoteSet }[] = [];

        for (const voice of measure.voices) {
          let onset = 0;

          for (const ns of voice) {
            events.push({ onset, ns });
            onset += ns.getDurationValue();
          }
        }
        events.sort((a, b) => a.onset - b.onset);

        for (const { ns } of events) {
          const ottava = ns.notes[0]?.ottava;

          if (ottava?.placement === OttavaPlacement.Stop) {
            if (active !== 0) out.set(ns, active);
            active = 0;
            continue;
          } else if (ottava) {
            const single = ottava.placement === OttavaPlacement.StartStop;
            const octaves =
              ottava.type === OttavaType.VigesimaSecondaAlta ||
              ottava.type === OttavaType.VigesimaSecondaBassa
                ? 3
                : ottava.type === OttavaType.QuindicesimaAlta ||
                    ottava.type === OttavaType.QuindicesimaBassa
                  ? 2
                  : 1;
            const up =
              ottava.type === OttavaType.OttavaAlta ||
              ottava.type === OttavaType.QuindicesimaAlta ||
              ottava.type === OttavaType.VigesimaSecondaAlta;
            active = up ? octaves : -octaves;
            if (single) {
              out.set(ns, active);
              active = 0;
              continue;
            }
          }
          if (active !== 0) out.set(ns, active);
        }
      }
    }

    return out;
  }

  public static export(score: Score): string {
    const effectiveScore = score.isConcertPitch
      ? score.withParts(
          score.parts.map((p) => {
            const trans = p.instrument?.transposition || 0;
            if (trans === 0) return p;
            return p.transpose(trans);
          }),
        )
      : score;

    let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
    xml +=
      '<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">\n';
    xml += '<score-partwise version="4.0">\n';

    // 1. Work / Information
    xml += `  <work>\n    <work-title>${score.title || 'Untitled'}</work-title>\n  </work>\n`;
    xml += '  <identification>\n';
    if (score.composer) {
      xml += `    <creator type="composer">${score.composer}</creator>\n`;
    }
    if (score.lyricist) {
      xml += `    <creator type="lyricist">${score.lyricist}</creator>\n`;
    }
    if (score.copyright) {
      xml += `    <rights>${score.copyright}</rights>\n`;
    }
    xml += '    <encoding>\n';
    xml += '      <software>ScoreLabs Music Engine</software>\n';
    xml += `      <encoding-date>${new Date().toISOString().split('T')[0]}</encoding-date>\n`;
    xml += '    </encoding>\n';
    xml += '  </identification>\n';

    const layout = score.layoutConfig;
    const hasScaling = typeof layout?.staffLineSpacing === 'number' && layout.staffLineSpacing > 0;
    const hasPageSize =
      hasScaling &&
      typeof layout?.pageWidth === 'number' &&
      layout.pageWidth > 0 &&
      typeof layout?.pageHeight === 'number' &&
      layout.pageHeight > 0;

    if (score.isConcertPitch || hasScaling) {
      xml += '  <defaults>\n';
      if (hasScaling) {
        const pxPerMm = 96 / 25.4;
        const mmPerTenth = layout!.staffLineSpacing! / (10 * pxPerMm);
        const millimeters = Number((mmPerTenth * 40).toFixed(4));
        const pxToTenths = (px: number) => Number((px / (mmPerTenth * pxPerMm)).toFixed(2));
        xml += '    <scaling>\n';
        xml += `      <millimeters>${millimeters}</millimeters>\n`;
        xml += '      <tenths>40</tenths>\n';
        xml += '    </scaling>\n';
        if (hasPageSize) {
          xml += '    <page-layout>\n';
          xml += `      <page-height>${pxToTenths(layout!.pageHeight!)}</page-height>\n`;
          xml += `      <page-width>${pxToTenths(layout!.pageWidth!)}</page-width>\n`;
          if (
            layout?.marginLeft !== undefined ||
            layout?.marginRight !== undefined ||
            layout?.marginTop !== undefined ||
            layout?.marginBottom !== undefined
          ) {
            xml += '      <page-margins type="both">\n';
            if (layout.marginLeft !== undefined) {
              xml += `        <left-margin>${pxToTenths(layout.marginLeft)}</left-margin>\n`;
            }
            if (layout.marginRight !== undefined) {
              xml += `        <right-margin>${pxToTenths(layout.marginRight)}</right-margin>\n`;
            }
            if (layout.marginTop !== undefined) {
              xml += `        <top-margin>${pxToTenths(layout.marginTop)}</top-margin>\n`;
            }
            if (layout.marginBottom !== undefined) {
              xml += `        <bottom-margin>${pxToTenths(layout.marginBottom)}</bottom-margin>\n`;
            }
            xml += '      </page-margins>\n';
          }
          xml += '    </page-layout>\n';
        }
      }
      if (score.isConcertPitch) {
        xml += '    <concert-score/>\n';
      }
      xml += '  </defaults>\n';
    }

    if (score.subtitle) {
      xml += '  <credit page="1">\n';
      xml += '    <credit-type>subtitle</credit-type>\n';
      xml += `    <credit-words>${this.escapeXml(score.subtitle)}</credit-words>\n`;
      xml += '  </credit>\n';
    }

    // 2. Part List
    xml += '  <part-list>\n';

    // Bracket groupings. MusicXML expresses them as <part-group> markers that
    // open before the first member and close after the last, so a group has to
    // be turned into a pair of events keyed by part index.
    const groupStarts = new Map<
      number,
      { number: number; symbol: string; name?: string; barlinesThrough?: boolean }[]
    >();
    const groupStops = new Map<number, number[]>();

    (effectiveScore.staffGroups ?? []).forEach((group, gIdx) => {
      const indices = group.partIds
        .map((id) => effectiveScore.parts.findIndex((p) => p.id === id))
        .filter((i) => i >= 0)
        .sort((a, b) => a - b);
      if (indices.length < 2) return;

      const number = gIdx + 1;
      const symbol =
        group.symbol === 'brace'
          ? 'brace'
          : group.symbol === 'line'
            ? 'line'
            : group.symbol === 'square-bracket'
              ? 'square'
              : 'bracket';

      const first = indices[0];
      const last = indices[indices.length - 1];
      if (!groupStarts.has(first)) groupStarts.set(first, []);
      groupStarts
        .get(first)!
        .push({ number, symbol, name: group.name, barlinesThrough: group.barlinesThrough });
      if (!groupStops.has(last)) groupStops.set(last, []);
      groupStops.get(last)!.push(number);
    });

    effectiveScore.parts.forEach((part, i) => {
      for (const start of groupStarts.get(i) ?? []) {
        xml += `    <part-group type="start" number="${start.number}">\n`;
        if (start.name) xml += `      <group-name>${this.escapeXml(start.name)}</group-name>\n`;
        xml += `      <group-symbol>${start.symbol}</group-symbol>\n`;
        if (start.barlinesThrough !== undefined) {
          xml += `      <group-barline>${start.barlinesThrough ? 'yes' : 'no'}</group-barline>\n`;
        }
        xml += '    </part-group>\n';
      }

      xml += `    <score-part id="P${i + 1}">\n`;
      xml += `      <part-name>${part.name}</part-name>\n`;
      if (part.abbreviation) {
        xml += `      <part-abbreviation>${part.abbreviation}</part-abbreviation>\n`;
      }

      const mix = midiInstrumentMix(mixerChannel(score.mixer, part.id));

      if (part.instrument && isPercussionPart(part)) {
        // Each drum is its own instrument in MusicXML, identified by its General
        // MIDI percussion number and sounded on the percussion channel.
        drumsUsedBy(part).forEach((gm) => {
          const id = `P${i + 1}-I${gm}`;
          xml += `      <score-instrument id="${id}">\n`;
          xml += `        <instrument-name>${GM_DRUM_NAMES[gm] || `Percussion ${gm}`}</instrument-name>\n`;
          xml += '      </score-instrument>\n';
          xml += `      <midi-instrument id="${id}">\n`;
          xml += '        <midi-channel>10</midi-channel>\n';
          xml += `        <midi-unpitched>${gm}</midi-unpitched>\n`;
          xml += mix;
          xml += '      </midi-instrument>\n';
        });
      } else if (part.instrument) {
        xml += `      <score-instrument id="P${i + 1}-I1">\n`;
        xml += `        <instrument-name>${part.instrument.name || part.name}</instrument-name>\n`;
        xml += '      </score-instrument>\n';
        xml += `      <midi-instrument id="P${i + 1}-I1">\n`;
        xml += `        <midi-program>${(part.instrument.midiProgram || 0) + 1}</midi-program>\n`;
        xml += mix;
        xml += '      </midi-instrument>\n';
      }
      xml += '    </score-part>\n';

      for (const number of groupStops.get(i) ?? []) {
        xml += `    <part-group type="stop" number="${number}"/>\n`;
      }
    });
    xml += '  </part-list>\n';

    // 3. Parts Data
    effectiveScore.parts.forEach((part, partIdx) => {
      this.ottavaOctaves = this.ottavaOctavesOf(part);
      xml += `  <part id="P${partIdx + 1}">\n`;
      const measureCount = part.getMeasureCount();
      const percussionContext = isPercussionPart(part)
        ? { partId: `P${partIdx + 1}`, map: part.percussionMap }
        : undefined;

      for (let mIdx = 0; mIdx < measureCount; mIdx++) {
        // First staff measure is used as the reference for measure-level attributes
        const m = part.staves[0].measures[mIdx];
        const isPickup = Boolean(m.isPickup || effectiveScore.measureMetadata[mIdx]?.isPickup);
        xml += `    <measure number="${mIdx + 1}"${isPickup ? ' implicit="yes"' : ''}>\n`;

        // Layout / Print (once per measure if changed)
        if (
          mIdx === 0 ||
          effectiveScore.measureMetadata[mIdx]?.systemBreak ||
          effectiveScore.measureMetadata[mIdx]?.pageBreak ||
          effectiveScore.measureMetadata[mIdx]?.systemDistance ||
          effectiveScore.measureMetadata[mIdx]?.topSystemDistance
        ) {
          let printAttr = '';
          if (effectiveScore.measureMetadata[mIdx]?.pageBreak) printAttr = ' new-page="yes"';
          else if (mIdx > 0 && effectiveScore.measureMetadata[mIdx]?.systemBreak)
            printAttr = ' new-system="yes"';
          xml += `      <print${printAttr}>\n`;
          if (
            effectiveScore.measureMetadata[mIdx]?.systemDistance ||
            effectiveScore.measureMetadata[mIdx]?.topSystemDistance
          ) {
            xml += '        <system-layout>\n';
            if (effectiveScore.measureMetadata[mIdx]?.systemDistance)
              xml += `          <system-distance>${effectiveScore.measureMetadata[mIdx]?.systemDistance}</system-distance>\n`;
            if (effectiveScore.measureMetadata[mIdx]?.topSystemDistance)
              xml += `          <top-system-distance>${effectiveScore.measureMetadata[mIdx]?.topSystemDistance}</top-system-distance>\n`;
            xml += '        </system-layout>\n';
          }
          if (m.staffDistance && part.staves.length > 1) {
            xml += '        <staff-layout number="2">\n';
            xml += `          <staff-distance>${m.staffDistance}</staff-distance>\n`;
            xml += '        </staff-layout>\n';
          }
          xml += '      </print>\n';
        }

        // Attributes (Time, Key, Clef, Divisions)
        const ts =
          m.timeSignature ||
          effectiveScore.measureMetadata[mIdx]?.timeSignature ||
          (mIdx === 0 ? effectiveScore.timeSignature : null);
        let ks = m.keySignature || (mIdx === 0 ? effectiveScore.keySignature : null);

        if (
          mIdx === 0 &&
          !m.keySignature &&
          effectiveScore.keySignature &&
          part.instrument?.transposition &&
          !score.isConcertPitch
        ) {
          // Kept within seven sharps or flats: `fifths - trans * 7` unreduced wrote a B-flat
          // clarinet in C major as fourteen sharps, and a glockenspiel — two octaves, no change
          // of key at all — as a hundred and sixty-eight flats.
          const trans = part.instrument.transposition;
          ks = transposeKeySignature(
            effectiveScore.keySignature,
            -trans,
            transposedKeyFifths(effectiveScore.keySignature.fifths, -trans),
          );
        }

        const clef = m.clef;

        // A measure-repeat lives inside <attributes>, so it has to open the
        // block too — otherwise a repeat on a bar with no key/time/clef change
        // would be silently dropped on export.
        if (
          mIdx === 0 ||
          ts ||
          m.unmetered ||
          ks ||
          clef ||
          m.measureRepeatCount !== undefined ||
          m.slashNotation ||
          m.multiMeasureRestCount !== undefined
        ) {
          xml += '      <attributes>\n';
          if (mIdx === 0) xml += '        <divisions>256</divisions>\n';
          if (ks) {
            xml += keySignatureXml(ks);
          }
          if (m.unmetered) {
            xml += '        <time symbol="none">\n';
            xml += '          <senza-misura/>\n';
            xml += '        </time>\n';
          } else if (ts) {
            const symbolAttr =
              ts.symbol === 'common' || ts.symbol === 'cut' ? ` symbol="${ts.symbol}"` : '';
            xml += `        <time${symbolAttr}>\n`;
            // An additive meter writes its groups: <beats>3+2</beats>.
            xml += `          <beats>${
              ts.beatGroups && ts.beatGroups.length > 1 ? ts.beatGroups.join('+') : ts.beats
            }</beats>\n`;
            xml += `          <beat-type>${ts.beatType}</beat-type>\n`;
            if (ts.alternating) {
              xml += `          <beats>${ts.alternating.beats}</beats>\n`;
              xml += `          <beat-type>${ts.alternating.beatType}</beat-type>\n`;
            }
            xml += '        </time>\n';
          }
          if (mIdx === 0) {
            xml += `        <staves>${part.staves.length}</staves>\n`;
          }

          // A tablature staff is defined by its line count and its open strings; without
          // both, other programs reopen the file as a five-line staff of bare pitches.
          if (mIdx === 0) {
            part.staves.forEach((s, sIdx) => {
              const hasCustomSize = s.sizeScale !== undefined && s.sizeScale !== 1;
              if (s.clef !== Clef.Tab && s.lineCount === 5 && !hasCustomSize) return;
              xml += `        <staff-details number="${sIdx + 1}">\n`;
              xml += `          <staff-lines>${s.lineCount}</staff-lines>\n`;

              if (s.clef === Clef.Tab) {
                const tuning = s.getTuning();
                // MusicXML numbers staff-tuning lines from the bottom up, the reverse of
                // our string numbering.
                tuning.strings
                  .slice()
                  .reverse()
                  .forEach((midi, i) => {
                    const pitch = new Pitch(midi);
                    xml += `          <staff-tuning line="${i + 1}">\n`;
                    xml += `            <tuning-step>${STEP_NAMES[pitch.step]}</tuning-step>\n`;
                    if (pitch.alter) {
                      xml += `            <tuning-alter>${pitch.alter}</tuning-alter>\n`;
                    }
                    xml += `            <tuning-octave>${pitch.octave}</tuning-octave>\n`;
                    xml += '          </staff-tuning>\n';
                  });
                if (s.capo) xml += `          <capo>${s.capo}</capo>\n`;
              }
              if (hasCustomSize && s.sizeScale !== undefined) {
                xml += `          <staff-size>${Math.round(s.sizeScale * 100)}</staff-size>\n`;
              }
              xml += '        </staff-details>\n';
            });
          }

          if (clef || mIdx === 0) {
            part.staves.forEach((s, sIdx) => {
              const c = sIdx === 0 && clef ? clef : mIdx === 0 ? s.clef : null;

              if (c) {
                xml += `        <clef number="${sIdx + 1}">\n`;
                xml += `          <sign>${this.getClefSign(c)}</sign>\n`;
                xml += `          <line>${this.getClefLine(c, s.lineCount)}</line>\n`;
                const octChange = this.getClefOctaveChange(c);

                if (octChange !== 0) {
                  xml += `          <clef-octave-change>${octChange}</clef-octave-change>\n`;
                }
                xml += '        </clef>\n';
              }
            });
          }

          if (mIdx === 0 && part.instrument?.transposition) {
            xml += transposeXml(part.instrument.transposition);
          }

          // "Play the previous N bars again". Written on the first bar of the
          // group; the notes are exported too, so a reader that ignores
          // <measure-repeat> still gets the right music.
          if (m.measureRepeatCount !== undefined) {
            xml += '        <measure-style>\n';
            xml += `          <measure-repeat type="start">${m.measureRepeatCount}</measure-repeat>\n`;
            xml += '        </measure-style>\n';
          }
          if (m.slashNotation) {
            xml += '        <measure-style>\n';
            xml += '          <slash type="start" use-stems="yes"/>\n';
            xml += '        </measure-style>\n';
          }
          if (m.multiMeasureRestCount !== undefined) {
            xml += '        <measure-style>\n';
            xml += `          <multiple-rest>${m.multiMeasureRestCount}</multiple-rest>\n`;
            xml += '        </measure-style>\n';
          }

          xml += '      </attributes>\n';
        }

        // Directions (Tempo, Words, Rehearsal)
        if (
          score.measureMetadata[mIdx]?.tempo ||
          (mIdx === 0 && !score.layoutConfig?.hideScoreTempo && (score.bpm || score.tempoText))
        ) {
          const tempo = score.measureMetadata[mIdx]?.tempo || {
            bpm: score.bpm,
            duration: score.tempoDuration,
            text: score.tempoText,
            dotCount: score.tempoDotCount,
          };
          xml += '      <direction placement="above">\n';
          xml += '        <direction-type>\n';
          if (tempo.text) {
            xml += `          <words font-weight="bold">${this.escapeXml(tempo.text)}</words>\n`;
          }
          if (tempo.metricModulation) {
            xml += '          <metronome>\n';
            xml += `            <beat-unit>${this.getXMLNoteType(tempo.metricModulation.fromDuration)}</beat-unit>\n`;
            for (let i = 0; i < (tempo.metricModulation.fromDots || 0); i++) {
              xml += '            <beat-unit-dot/>\n';
            }
            xml += `            <beat-unit>${this.getXMLNoteType(tempo.metricModulation.toDuration)}</beat-unit>\n`;
            for (let i = 0; i < (tempo.metricModulation.toDots || 0); i++) {
              xml += '            <beat-unit-dot/>\n';
            }
            xml += '          </metronome>\n';
          } else if (tempo.bpm) {
            xml += '          <metronome>\n';
            xml += `            <beat-unit>${this.getXMLNoteType(tempo.duration)}</beat-unit>\n`;
            for (let i = 0; i < (tempo.dotCount || 0); i++) {
              xml += '            <beat-unit-dot/>\n';
            }
            xml += `            <per-minute>${tempo.bpm}</per-minute>\n`;
            xml += '          </metronome>\n';
          }
          xml += '        </direction-type>\n';
          if (tempo.bpm) xml += `        <sound tempo="${tempo.bpm}"/>\n`;
          xml += '      </direction>\n';
        }

        if (score.measureMetadata[mIdx]?.rehearsalMark) {
          xml += '      <direction placement="above">\n';
          xml += '        <direction-type>\n';
          xml += `          <rehearsal>${this.escapeXml(score.measureMetadata[mIdx]?.rehearsalMark ?? '')}</rehearsal>\n`;
          xml += '        </direction-type>\n';
          xml += '      </direction>\n';
        }

        if (score.measureMetadata[mIdx]?.systemText) {
          xml += '      <direction placement="above">\n';
          xml += '        <direction-type>\n';
          xml += `          <words>${this.escapeXml(score.measureMetadata[mIdx]?.systemText ?? '')}</words>\n`;
          xml += '        </direction-type>\n';
          xml += '      </direction>\n';
        }

        if (score.measureMetadata[mIdx]?.systemBlock) {
          xml += '      <direction placement="above">\n';
          xml += '        <direction-type>\n';
          xml += `          <words enclosure="rectangle">${this.escapeXml(score.measureMetadata[mIdx]?.systemBlock ?? '')}</words>\n`;
          xml += '        </direction-type>\n';
          xml += '      </direction>\n';
        }

        // Staff text used to be stored on the bar rather than on a note, and scores saved
        // then still carry it there. It was drawn but never exported.
        part.staves.forEach((s, sIdx) => {
          const text = s.measures[mIdx]?.staffText;
          if (!text) return;
          xml += '      <direction placement="above">\n';
          xml += '        <direction-type>\n';
          xml += `          <words font-style="italic">${this.escapeXml(text)}</words>\n`;
          xml += '        </direction-type>\n';
          if (part.staves.length > 1) xml += `        <staff>${sIdx + 1}</staff>\n`;
          xml += '      </direction>\n';
        });

        part.staves.forEach((s, sIdx) => {
          const ossiaVoices = s.measures[mIdx]?.ossiaVoices;
          if (!ossiaVoices || ossiaVoices.length === 0) return;
          const payload = JSON.stringify(ossiaVoices.map((v) => v.map((ns) => ns.toJSON())));
          xml += '      <direction placement="above">\n';
          xml += '        <direction-type>\n';
          xml += `          <other-direction print-object="no">ossia:${this.escapeXml(payload)}</other-direction>\n`;
          xml += '        </direction-type>\n';
          if (part.staves.length > 1) xml += `        <staff>${sIdx + 1}</staff>\n`;
          xml += '      </direction>\n';
        });

        part.staves.forEach((s, sIdx) => {
          const divisiVoices = s.measures[mIdx]?.divisiVoices;
          const prevDivisi = mIdx > 0 && Boolean(s.measures[mIdx - 1]?.divisiVoices?.length);

          if (divisiVoices && divisiVoices.length > 0) {
            if (!prevDivisi) {
              xml += '      <direction placement="above">\n';
              xml += '        <direction-type>\n';
              xml += '          <words font-style="italic">div.</words>\n';
              xml += '        </direction-type>\n';
              if (part.staves.length > 1) xml += `        <staff>${sIdx + 1}</staff>\n`;
              xml += '      </direction>\n';
            }

            const payload = JSON.stringify(divisiVoices.map((v) => v.map((ns) => ns.toJSON())));
            xml += '      <direction placement="below">\n';
            xml += '        <direction-type>\n';
            xml += `          <other-direction print-object="no">divisi:${this.escapeXml(payload)}</other-direction>\n`;
            xml += '        </direction-type>\n';
            if (part.staves.length > 1) xml += `        <staff>${sIdx + 1}</staff>\n`;
            xml += '      </direction>\n';
          } else if (prevDivisi) {
            xml += '      <direction placement="above">\n';
            xml += '        <direction-type>\n';
            xml += '          <words font-style="italic">unis.</words>\n';
            xml += '        </direction-type>\n';
            if (part.staves.length > 1) xml += `        <staff>${sIdx + 1}</staff>\n`;
            xml += '      </direction>\n';
          }

          const polyBars = s.measures[mIdx]?.polymeterBarlines;

          if (polyBars && polyBars.length > 0) {
            xml += '      <direction placement="above">\n';
            xml += '        <direction-type>\n';
            xml += `          <other-direction print-object="no">polymeter-bars:${this.escapeXml(JSON.stringify(polyBars))}</other-direction>\n`;
            xml += '        </direction-type>\n';
            if (part.staves.length > 1) xml += `        <staff>${sIdx + 1}</staff>\n`;
            xml += '      </direction>\n';
          }

          const harpPedals = s.measures[mIdx]?.harpPedals;

          if (harpPedals && harpPedals.length === 7) {
            const steps = ['D', 'C', 'B', 'E', 'F', 'G', 'A'];
            xml += '      <direction placement="below">\n';
            xml += '        <direction-type>\n';
            xml += '          <harp-pedals>\n';
            steps.forEach((step, pIdx) => {
              xml += '            <pedal-tuning>\n';
              xml += `              <pedal-step>${step}</pedal-step>\n`;
              xml += `              <pedal-alter>${harpPedals[pIdx] ?? 0}</pedal-alter>\n`;
              xml += '            </pedal-tuning>\n';
            });
            xml += '          </harp-pedals>\n';
            xml += '        </direction-type>\n';
            if (part.staves.length > 1) xml += `        <staff>${sIdx + 1}</staff>\n`;
            xml += '      </direction>\n';
          }
        });

        // Roadmap directions (Segno, Coda, D.C., D.S., To Coda, Fine). Without
        // this the whole roadmap was dropped on export — a score round-tripped
        // through MusicXML came back with its repeat structure missing.
        // Segno and Coda have dedicated MusicXML elements; the rest are words.
        for (const direction of score.measureMetadata[mIdx]?.roadmapDirections ?? []) {
          const lower = direction.trim().toLowerCase();
          const isSegno = lower === 'segno' || lower === '𝄋' || lower === '𝄋 segno';
          const isCoda = lower === 'coda' || lower === '𝄌' || lower === '𝄌 coda';

          xml += '      <direction placement="above">\n';
          xml += '        <direction-type>\n';
          if (isSegno) {
            xml += '          <segno/>\n';
          } else if (isCoda) {
            xml += '          <coda/>\n';
          } else {
            xml += `          <words>${this.escapeXml(direction)}</words>\n`;
          }
          xml += '        </direction-type>\n';
          // <sound> is what makes a player actually take the jump, rather than
          // just drawing the word.
          if (isSegno) xml += '        <sound segno="segno"/>\n';
          else if (isCoda) xml += '        <sound coda="coda"/>\n';
          else if (lower.startsWith('d.c.')) xml += '        <sound dacapo="yes"/>\n';
          else if (lower.startsWith('d.s.')) xml += '        <sound dalsegno="segno"/>\n';
          else if (lower.startsWith('to coda')) xml += '        <sound tocoda="coda"/>\n';
          else if (lower === 'fine') xml += '        <sound fine="yes"/>\n';
          xml += '      </direction>\n';
        }

        // Symbols / Barlines
        xml += this.exportBarlines(m, mIdx, score);

        // All Staff Notes
        //
        // MusicXML reads a bar as one timeline: every note moves the reader on by its
        // <duration>. A second voice, or the second staff of a grand staff, has to be preceded
        // by a <backup> to the start of the bar, or a reader sets it after the first — the left
        // hand of every exported piano score came out a bar late in other editors, and the
        // feet of a drum kit after its hands.
        let ticksIntoBar = 0;

        part.staves.forEach((s, sIdx) => {
          const staffMeasure = s.measures[mIdx];
          staffMeasure.voices.forEach((voice, vIdx) => {
            if (voice.length === 0) return;

            if (ticksIntoBar > 0) {
              xml += '      <backup>\n';
              xml += `        <duration>${ticksIntoBar}</duration>\n`;
              xml += '      </backup>\n';
              ticksIntoBar = 0;
            }

            voice.forEach((noteSet) => {
              // <harmony> is a sibling of <note>, not part of it, and has to be written
              // immediately before the note it sits above.
              xml += this.harmonyToXML(noteSet);
              xml += this.figuredBassToXML(noteSet);
              xml += this.romanNumeralToXML(noteSet);
              xml += this.noteSetToXML(noteSet, sIdx + 1, vIdx + 1, percussionContext);

              // What the reader just moved on by: the chord's first note, as written.
              const lead = noteSet.notes[0];

              if (lead && !lead.isGrace) {
                ticksIntoBar += this.getDurationDivisions(
                  lead.duration,
                  lead.dotCount,
                  lead.tuplet,
                );
              }
            });
            const hasPedalAtMeasureEnd = voice.some((ns) => ns.notes[0]?.pedal?.atMeasureEnd);

            if (hasPedalAtMeasureEnd) {
              const staffTag = sIdx > 0 ? `        <staff>${sIdx + 1}</staff>\n` : '';
              xml += `      <direction placement="below">\n        <direction-type>\n          <pedal type="stop" line="yes"/>\n        </direction-type>\n${staffTag}      </direction>\n`;
            }
          });
        });

        xml += '    </measure>\n';
      }
      xml += '  </part>\n';
    });

    xml += '</score-partwise>';
    return xml;
  }

  private static exportBarlines(m: Measure, mIdx: number, score: Score): string {
    let xml = '';
    const startRepeat = (score.measureMetadata[mIdx]?.repeats || []).find(
      (r) => r.type === 'start',
    );

    if (startRepeat) {
      xml += '      <barline location="left">\n';
      xml += '        <repeat direction="forward"/>\n';
      xml += '      </barline>\n';
    }

    const endRepeat = (score.measureMetadata[mIdx]?.repeats || []).find((r) => r.type === 'end');

    const barlineFermata = score.measureMetadata[mIdx]?.barlineFermata;

    if (
      endRepeat ||
      score.measureMetadata[mIdx]?.volta ||
      barlineFermata ||
      m.barlineStyle !== BarlineStyle.Regular
    ) {
      xml += '      <barline location="right">\n';
      if (m.barlineStyle !== BarlineStyle.Regular) {
        xml += `        <bar-style>${m.barlineStyle}</bar-style>\n`;
      }
      if (score.measureMetadata[mIdx]?.volta) {
        // Mapping internal volta to XMLending (both -> discontinue)
        const type =
          score.measureMetadata[mIdx]?.volta.type === 'both'
            ? 'discontinue'
            : score.measureMetadata[mIdx]?.volta.type;
        const num = score.measureMetadata[mIdx]?.volta.numbers.join(',');
        xml += `        <ending type="${type}" number="${num}"/>\n`;
      }
      if (barlineFermata) {
        // The one mark MusicXML attaches to a barline rather than a note.
        xml +=
          barlineFermata.placement === 'below'
            ? '        <fermata type="inverted"/>\n'
            : '        <fermata type="upright"/>\n';
      }
      if (endRepeat) {
        // A play count above two is carried on the repeat itself.
        const times = endRepeat.times !== undefined && endRepeat.times > 2 ? endRepeat.times : null;
        xml += times
          ? `        <repeat direction="backward" times="${times}"/>\n`
          : '        <repeat direction="backward"/>\n';
      }
      xml += '      </barline>\n';
    }
    return xml;
  }

  /**
   * Figured bass for a note, as MusicXML `<figured-bass>`. Like `<harmony>` it
   * is a sibling of `<note>` written immediately before it, not a child.
   *
   * A figure's leading accidental is split out into `<prefix>`, which is where
   * MusicXML expects it; the rest is the number.
   */
  private static figuredBassToXML(noteSet: NoteSet): string {
    const figures = noteSet.notes[0]?.figuredBass;
    if (!figures?.length) return '';

    let xml = '      <figured-bass>\n';

    for (const figure of figures) {
      const match = /^([#b\u266F\u266D\u266E+]?)(.*)$/.exec(figure.trim());
      const prefix = match?.[1] ?? '';
      const number = match?.[2] ?? figure;

      xml += '        <figure>\n';
      if (prefix) xml += `          <prefix>${this.figuredBassPrefix(prefix)}</prefix>\n`;
      if (number) xml += `          <figure-number>${this.escapeXml(number)}</figure-number>\n`;
      xml += '        </figure>\n';
    }
    xml += '      </figured-bass>\n';
    return xml;
  }

  private static figuredBassPrefix(prefix: string): string {
    switch (prefix) {
      case '#':
      case '\u266F':
        return 'sharp';
      case 'b':
      case '\u266D':
        return 'flat';
      case '\u266E':
        return 'natural';
      default:
        return 'sharp';
    }
  }

  /**
   * MusicXML's `<ornaments>` child for an ornament, or null where there is no
   * direct equivalent. The single-stem tremolos are not among these — they need
   * a stroke count as well as a tag, so `tremoloStrokes` handles them.
   */
  private static getOrnamentTag(ornament?: Ornament): string | null {
    switch (ornament) {
      case Ornament.Trill:
        return 'trill-mark';
      case Ornament.Mordent:
        return 'mordent';
      case Ornament.InvertedMordent:
        return 'inverted-mordent';
      case Ornament.Turn:
        return 'turn';
      case Ornament.InvertedTurn:
        return 'inverted-turn';
      case Ornament.DelayedTurn:
        return 'delayed-turn';
      case Ornament.Schleifer:
        return 'schleifer';
      case Ornament.Haydn:
        return 'haydn';
      // MusicXML has no tremblement; a vertical turn is what the editors that write one use.
      case Ornament.Tremblement:
        return 'vertical-turn';
      default:
        return null;
    }
  }

  /**
   * Strokes through the stem for a single-stem tremolo, or null for anything else.
   *
   * Both families land on `<tremolo type="single">`: it is the form every reader has
   * understood since MusicXML 1.0, whereas the `unmeasured` type that would separate them
   * arrived in 3.1 and is widely ignored. So the measured/unmeasured distinction is not
   * carried out of the file — but the tremolo itself is, which it was not before: nothing
   * mapped these, so a tremolo drawn on a single stem was dropped on export entirely.
   */
  private static tremoloStrokes(ornament?: Ornament): number | null {
    switch (ornament) {
      case Ornament.Tremolo1:
      case Ornament.TremoloMeasured1:
        return 1;
      case Ornament.Tremolo2:
      case Ornament.TremoloMeasured2:
        return 2;
      // A bare `Tremolo` names no count; three strokes is the conventional reading.
      case Ornament.Tremolo:
      case Ornament.Tremolo3:
      case Ornament.TremoloMeasured3:
        return 3;
      case Ornament.Tremolo4:
      case Ornament.TremoloMeasured4:
        return 4;
      default:
        return null;
    }
  }

  /**
   * Roman-numeral analysis as MusicXML `<harmony><function>`, which is the
   * element the format reserves for functional analysis — distinct from the
   * `<root>`/`<kind>` a chord symbol uses.
   */
  private static romanNumeralToXML(noteSet: NoteSet): string {
    const numeral = noteSet.notes[0]?.romanNumeral;
    if (!numeral) return '';

    return (
      '      <harmony>\n' +
      `        <function>${this.escapeXml(numeral)}</function>\n` +
      '        <kind>none</kind>\n' +
      '      </harmony>\n'
    );
  }

  /** Escape text destined for an XML attribute or text node. */
  private static escapeXml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /**
   * Chord symbol and fretboard diagram for a note, as MusicXML `<harmony>`. Symbols are
   * stored as the text a player writes (`Am7`, `G/B`), so they are parsed back into root,
   * kind and bass here.
   */
  private static harmonyToXML(noteSet: NoteSet): string {
    const note = noteSet.notes[0];
    if (!note?.chord) return '';
    const chord = parseChordSymbol(note.chord);
    if (!chord) return '';

    let xml = '      <harmony>\n';
    xml += '        <root>\n';
    xml += `          <root-step>${STEP_NAMES[chord.step]}</root-step>\n`;
    if (chord.alter) xml += `          <root-alter>${chord.alter}</root-alter>\n`;
    xml += '        </root>\n';
    xml += `        <kind text="${this.escapeXml(chord.quality)}">${chord.kind}</kind>\n`;

    if (chord.bass) {
      xml += '        <bass>\n';
      xml += `          <bass-step>${STEP_NAMES[chord.bass.step]}</bass-step>\n`;
      if (chord.bass.alter) xml += `          <bass-alter>${chord.bass.alter}</bass-alter>\n`;
      xml += '        </bass>\n';
    }

    const diagram = note.fretboardDiagram;

    if (diagram) {
      xml += '        <frame>\n';
      xml += `          <frame-strings>${diagram.strings}</frame-strings>\n`;
      xml += `          <frame-frets>${diagram.frets}</frame-frets>\n`;
      if (diagram.startingFret && diagram.startingFret > 1) {
        xml += `          <first-fret>${diagram.startingFret}</first-fret>\n`;
      }
      (diagram.mutedStrings || []).forEach((string) => {
        xml += `          <frame-note><string>${string}</string><fret>-1</fret></frame-note>\n`;
      });
      (diagram.openStrings || []).forEach((string) => {
        xml += `          <frame-note><string>${string}</string><fret>0</fret></frame-note>\n`;
      });
      diagram.dots.forEach((dot) => {
        xml += `          <frame-note><string>${dot.string}</string><fret>${dot.fret}</fret></frame-note>\n`;
      });
      xml += '        </frame>\n';
    }

    xml += '      </harmony>\n';
    return xml;
  }

  private static noteSetToXML(
    noteSet: NoteSet,
    staffIdx: number,
    voiceIdx: number,
    percussion?: { partId: string; map?: PercussionMapEntry[] },
  ): string {
    let xml = '';
    const dirStaffTag = staffIdx > 1 ? `        <staff>${staffIdx}</staff>\n` : '';
    noteSet.notes.forEach((note, idx) => {
      // A clef changed between the bar's notes is written where it stands — an `<attributes>`
      // just before its note — which is where the importer reads it back from.
      if (idx === 0 && note.clefBefore) {
        const c = note.clefBefore;
        // `staffIdx` is already the staff's number, counted from 1.
        xml += `      <attributes>\n        <clef number="${staffIdx}">\n`;
        xml += `          <sign>${this.getClefSign(c)}</sign>\n`;
        xml += `          <line>${this.getClefLine(c)}</line>\n`;
        const octChange = this.getClefOctaveChange(c);

        if (octChange !== 0) {
          xml += `          <clef-octave-change>${octChange}</clef-octave-change>\n`;
        }
        xml += '        </clef>\n      </attributes>\n';
      }

      // Directions (Wedges, Pedal, Ottava, Dyn) on first note of chord
      if (idx === 0) {
        if (note.dynamic) {
          // The side the writer chose, where they chose one (`Note.dynamicPlacement`).
          xml += `      <direction placement="${note.dynamicPlacement ?? 'below'}">\n        <direction-type>\n          <dynamics>\n            <${note.dynamic.toLowerCase()}/>\n          </dynamics>\n        </direction-type>\n${dirStaffTag}      </direction>\n`;
        }
        if (note.hairpin) {
          const isCresc = note.hairpin.type === HairpinType.Crescendo;
          const isStop = note.hairpin.placement === 'stop';
          const stopAfterNote =
            note.hairpin.placement === 'startStop' || (isStop && !!note.hairpin.endsAfter);

          if (note.hairpin.style === 'text') {
            const label = isCresc ? 'cresc.' : 'dim.';

            if (!isStop) {
              xml += `      <direction placement="below">\n        <direction-type>\n          <words font-style="italic">${label}</words>\n        </direction-type>\n        <direction-type>\n          <dashes type="start" number="1"/>\n        </direction-type>\n${dirStaffTag}      </direction>\n`;
            } else if (!stopAfterNote) {
              xml += `      <direction placement="below">\n        <direction-type>\n          <dashes type="stop" number="1"/>\n        </direction-type>\n${dirStaffTag}      </direction>\n`;
            }
          } else {
            // MusicXML puts `niente` on the wedge that meets the silence: a crescendo's start, a
            // diminuendo's stop.
            const nienteOnStart = note.hairpin.niente && isCresc ? ' niente="yes"' : '';
            const nienteOnStop = note.hairpin.niente && !isCresc ? ' niente="yes"' : '';

            if (!isStop) {
              const startType = isCresc ? 'crescendo' : 'diminuendo';
              xml += `      <direction placement="below">\n        <direction-type>\n          <wedge type="${startType}" number="1"${nienteOnStart}/>\n        </direction-type>\n${dirStaffTag}      </direction>\n`;
            } else if (!stopAfterNote) {
              xml += `      <direction placement="below">\n        <direction-type>\n          <wedge type="stop" number="1"${nienteOnStop}/>\n        </direction-type>\n${dirStaffTag}      </direction>\n`;
            }
          }
        }
        if (note.ottava && note.ottava.placement !== OttavaPlacement.Stop) {
          const size =
            note.ottava.type === OttavaType.VigesimaSecondaAlta ||
            note.ottava.type === OttavaType.VigesimaSecondaBassa
              ? 22
              : note.ottava.type === OttavaType.QuindicesimaAlta ||
                  note.ottava.type === OttavaType.QuindicesimaBassa
                ? 15
                : 8;
          // Written down from the true pitch is an 8va: `down`, and `up` for an 8vb.
          const shiftType =
            note.ottava.type === OttavaType.OttavaAlta ||
            note.ottava.type === OttavaType.QuindicesimaAlta ||
            note.ottava.type === OttavaType.VigesimaSecondaAlta
              ? 'down'
              : 'up';
          xml += `      <direction placement="above">\n        <direction-type>\n          <octave-shift type="${shiftType}" size="${size}" number="1"/>\n        </direction-type>\n${dirStaffTag}      </direction>\n`;
        }
        if (note.pedal) {
          const pedalType = note.pedal.placement === 'half' ? 'change' : note.pedal.placement;
          const halfAttr = note.pedal.placement === 'half' ? ' abbreviated="half"' : '';
          xml += `      <direction placement="below">\n        <direction-type>\n          <pedal type="${pedalType}" line="${note.pedal.style === 'bracket' ? 'yes' : 'no'}"${halfAttr}/>\n        </direction-type>\n${dirStaffTag}      </direction>\n`;
        }
        /*
         * A worded line. `<bracket>` when it has hooks, `<dashes>` when it does not, and the
         * words in the same `<direction>` so a reader keeps them together as one mark.
         */
        if (note.bracketLine) {
          const line = note.bracketLine;
          const side = line.placementSide === 'below' ? 'below' : 'above';
          const hooked = (line.lineEnd ?? 'down') !== 'none';
          // `<dashes>` is always dashed on import; keep `<bracket>` for solid lines even without hooks.
          const useBracket = hooked || line.lineType === 'solid';
          const tag = useBracket ? 'bracket' : 'dashes';
          const attrs = [
            `type="${line.placement}"`,
            `number="${line.number ?? 1}"`,
            `line-type="${line.lineType ?? 'solid'}"`,
            useBracket ? `line-end="${line.lineEnd ?? 'down'}"` : '',
          ]
            .filter(Boolean)
            .join(' ');

          xml += `      <direction placement="${side}">\n`;
          if (line.text && line.placement === 'start') {
            xml += `        <direction-type>\n          <words font-style="italic">${this.escapeXml(line.text)}</words>\n        </direction-type>\n`;
          }
          xml += `        <direction-type>\n          <${tag} ${attrs}/>\n        </direction-type>\n${dirStaffTag}      </direction>\n`;
        }
        if (note.staffText) {
          const placementAttr = note.staffTextPlacement
            ? ` placement="${note.staffTextPlacement}"`
            : '';
          xml += `      <direction${placementAttr}>\n        <direction-type>\n          <words font-style="italic">${this.escapeXml(note.staffText)}</words>\n        </direction-type>\n${dirStaffTag}      </direction>\n`;
        }
      }

      // `print-object="no"` is an attribute of <note>, not a child element.
      const noteAttrs = [
        note.noteheadDisplay?.hidden ? 'print-object="no"' : '',
        note.color ? `color="${this.escapeXml(note.color)}"` : '',
      ]
        .filter(Boolean)
        .join(' ');
      xml += noteAttrs ? `      <note ${noteAttrs}>\n` : '      <note>\n';
      // A grace note says so first, and takes no time: it has no <duration>. Written as an
      // ordinary note, as this exporter did, every grace note came back as a real one and
      // pushed the rest of its bar along. The slash defaults as the editor draws it: on a
      // single quaver, the acciaccatura.
      const graceSlash = note.grace?.slash ?? (note.isGrace && note.duration === Duration.Eighth);

      if (note.isGrace) {
        const graceAttrs = [
          graceSlash ? 'slash="yes"' : '',
          note.grace?.isAfterNote
            ? `steal-time-previous="${note.grace.stealTimePrevious ?? 25}"`
            : note.grace?.stealTimePrevious
              ? `steal-time-previous="${note.grace.stealTimePrevious}"`
              : '',
          note.grace?.stealTimeFollowing
            ? `steal-time-following="${note.grace.stealTimeFollowing}"`
            : '',
        ]
          .filter(Boolean)
          .join(' ');
        xml += graceAttrs ? `        <grace ${graceAttrs}/>\n` : '        <grace/>\n';
      }
      if (idx > 0) xml += '        <chord/>\n';

      const steps = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

      if (note.isRest) {
        if (
          note.restDisplay?.displayStep !== undefined &&
          note.restDisplay?.displayOctave !== undefined
        ) {
          xml += '        <rest>\n';
          xml += `          <display-step>${steps[note.restDisplay.displayStep] ?? 'B'}</display-step>\n`;
          xml += `          <display-octave>${note.restDisplay.displayOctave}</display-octave>\n`;
          xml += '        </rest>\n';
        } else {
          xml += '        <rest/>\n';
        }
      } else if (percussion && note.pitch) {
        // An unpitched note says where it is drawn, and names its drum through
        // <instrument>. Writing it as a <pitch> instead — which is what this
        // exporter used to do — turns a drum part into a tune on reimport.
        xml += '        <unpitched>\n';
        xml += `          <display-step>${steps[note.pitch.step]}</display-step>\n`;
        xml += `          <display-octave>${note.pitch.octave}</display-octave>\n`;
        xml += '        </unpitched>\n';
      } else if (note.pitch) {
        xml += '        <pitch>\n';
        xml += `          <step>${steps[note.pitch.step]}</step>\n`;
        if (note.pitch.alter !== 0) {
          xml += `          <alter>${note.pitch.alter}</alter>\n`;
        }

        // Sounding, not written: an ottava's notes sound its octave away from their print.
        const octave = note.pitch.octave + (this.ottavaOctaves.get(noteSet) ?? 0);
        xml += `          <octave>${octave}</octave>\n`;
        xml += '        </pitch>\n';
      }

      if (percussion && !note.isRest) {
        const gm = resolveUnpitched(note, percussion.map);
        xml += `        <instrument id="${percussion.partId}-I${gm}"/>\n`;
      }

      if (!note.isGrace) {
        const divisions = this.getDurationDivisions(note.duration, note.dotCount, note.tuplet);
        xml += `        <duration>${divisions}</duration>\n`;
      }
      xml += `        <voice>${voiceIdx}</voice>\n`;
      const cueAttr = note.isCue ? ' size="cue"' : '';
      xml += `        <type${cueAttr}>${this.getXMLNoteType(note.duration)}</type>\n`;
      for (let i = 0; i < note.dotCount; i++) xml += '        <dot/>\n';

      const effectiveAccidental =
        note.accidental ??
        (note.accidentalDisplay && note.pitch
          ? (accidentalForAlter(note.pitch.alter) ?? Accidental.Natural)
          : undefined);

      if (effectiveAccidental) {
        const accAttrs = [
          note.accidentalDisplay?.cautionary ? 'cautionary="yes"' : '',
          note.accidentalDisplay?.editorial ? 'editorial="yes"' : '',
          note.accidentalDisplay?.parenthesized ? 'parentheses="yes"' : '',
          note.accidentalDisplay?.bracketed ? 'bracket="yes"' : '',
        ]
          .filter(Boolean)
          .join(' ');
        xml += `        <accidental${accAttrs ? ` ${accAttrs}` : ''}>${effectiveAccidental.toLowerCase()}</accidental>\n`;
      }
      if (note.stemDirection) {
        xml += `        <stem>${note.stemDirection.toLowerCase()}</stem>\n`;
      }

      // Notehead shape and presentation. Neither was exported before, so a
      // score with cross or diamond heads came back from a round-trip with
      // every head normal.
      const noteheadShape =
        note.notehead && note.notehead !== NoteheadShape.Normal
          ? note.notehead === NoteheadShape.Cross
            ? 'x'
            : note.notehead
          : undefined;
      const parenthesized = note.noteheadDisplay?.parenthesized;
      const bracketed = note.noteheadDisplay?.bracketed;

      if (noteheadShape || parenthesized || bracketed) {
        const attrs = [parenthesized ? 'parentheses="yes"' : '', bracketed ? 'bracket="yes"' : '']
          .filter(Boolean)
          .join(' ');
        xml += `        <notehead${attrs ? ` ${attrs}` : ''}>${noteheadShape ?? 'normal'}</notehead>\n`;
      }

      const targetStaffNumber =
        note.crossStaff === 'down'
          ? staffIdx + 1
          : note.crossStaff === 'up'
            ? staffIdx - 1
            : staffIdx;
      xml += `        <staff>${targetStaffNumber}</staff>\n`;

      if (note.beamLevels) {
        Object.entries(note.beamLevels).forEach(([lvl, type]) => {
          // `fan` describes the whole group, so it rides on its first beam.
          const fan = note.beamFan && lvl === '1' ? ` fan="${note.beamFan}"` : '';
          xml += `        <beam number="${lvl}"${fan}>${type}</beam>\n`;
        });
      }

      note.allLyrics.forEach((l, lIdx) => {
        xml += `        <lyric number="${lIdx + 1}">\n`;
        if (l.syllabic) {
          xml += `          <syllabic>${l.syllabic === Syllabic.Single ? 'single' : l.syllabic.toLowerCase()}</syllabic>\n`;
        }
        if (l.text.includes('‿') || l.text.includes('_')) {
          const elidedParts = l.text.split(/[_‿]/);
          elidedParts.forEach((part, pIdx) => {
            if (pIdx > 0) {
              xml += '          <elision>‿</elision>\n';
            }
            xml += `          <text>${this.escapeXml(part)}</text>\n`;
          });
        } else {
          xml += `          <text>${this.escapeXml(l.text)}</text>\n`;
        }
        if (l.isExtension) {
          xml += '          <extend/>\n';
        }
        xml += '        </lyric>\n';
      });

      // Notations
      let notations = '';

      if (note.tieSpans && note.tieSpans.length > 0) {
        note.tieSpans.forEach((ts) => {
          const lineAttr =
            ts.lineType && ts.lineType !== 'solid' ? ` line-type="${ts.lineType}"` : '';

          if (ts.placement === 'continue') {
            notations += `          <tied type="stop"${lineAttr}/>\n          <tied type="start"${lineAttr}/>\n`;
          } else {
            notations += `          <tied type="${ts.placement}"${lineAttr}/>\n`;
          }
        });
      }
      if (note.laissezVibrer) {
        notations += '          <tied type="let-ring"/>\n';
      }
      if (note.slurs && note.slurs.length > 0) {
        note.slurs.forEach((s) => {
          const lineAttr = s.lineType && s.lineType !== 'solid' ? ` line-type="${s.lineType}"` : '';
          const sCurveAttr = s.sCurve ? ' s-curve="yes"' : '';
          notations += `          <slur type="${s.placement}" number="${s.number || 1}"${lineAttr}${sCurveAttr}/>\n`;
        });
      }

      // Only the ones with a tag of their own: a note whose sole articulation is a fermata
      // has nothing to put here, and an empty `<articulations/>` is not valid MusicXML.
      const articulationTags = (note.articulations ?? [])
        .map((art) => this.getArticulationTag(art))
        .filter((tag): tag is string => tag !== null);
      const hasLegato = note.articulations?.includes(Articulation.Legato) ?? false;

      if (articulationTags.length > 0 || hasLegato) {
        notations += '          <articulations>\n';
        articulationTags.forEach((tag) => {
          notations += `            <${tag}/>\n`;
        });
        if (hasLegato) {
          notations += '            <other-articulation>legato</other-articulation>\n';
        }
        notations += '          </articulations>\n';
      }

      /*
       * The fermata is a child of `<notations>`, not of `<articulations>` — it was written
       * inside them, which no other reader accepts. Its shape is the element's own text, and
       * an ordinary round fermata writes none so the file stays as plain as it was.
       */
      if (note.articulations?.includes(Articulation.Fermata)) {
        const shape = note.fermataShape;
        notations +=
          shape && shape !== 'normal'
            ? `          <fermata>${FERMATA_SHAPE_TO_MUSICXML[shape]}</fermata>\n`
            : '          <fermata/>\n';
      }

      // Ornaments. None of these were exported before, so a trill, mordent,
      // turn or tremolo was lost the moment a score left as MusicXML.
      const ornamentTag = this.getOrnamentTag(note.ornament);
      const tremoloStrokes = this.tremoloStrokes(note.ornament);
      const tremoloSpan = note.tremoloSpan;
      const wavyLine = note.ornamentDetails?.wavyLine;
      const accidentalMarks = note.ornamentDetails?.accidentalMarks;

      const isBuzz = note.ornament === Ornament.BuzzRoll;

      if (
        ornamentTag ||
        tremoloSpan ||
        tremoloStrokes !== null ||
        isBuzz ||
        note.vibrato ||
        wavyLine ||
        (accidentalMarks && accidentalMarks.length > 0)
      ) {
        notations += '          <ornaments>\n';
        if (ornamentTag) notations += `            <${ornamentTag}/>\n`;
        if (wavyLine) {
          notations += `            <wavy-line type="${wavyLine.type}" number="${wavyLine.number ?? 1}"/>\n`;
        }
        if (accidentalMarks && accidentalMarks.length > 0) {
          accidentalMarks.forEach((am) => {
            const placeAttr = am.placement ? ` placement="${am.placement}"` : '';
            notations += `            <accidental-mark${placeAttr}>${am.accidental.toLowerCase()}</accidental-mark>\n`;
          });
        }
        if (tremoloStrokes !== null) {
          notations += `            <tremolo type="single">${tremoloStrokes}</tremolo>\n`;
        }
        // The buzz roll is the one place the `unmeasured` type (MusicXML 3.1) is the only
        // way to say it: a Z on the stem, not strokes.
        if (note.ornament === Ornament.BuzzRoll) {
          notations += '            <tremolo type="unmeasured">0</tremolo>\n';
        }
        if (tremoloSpan) {
          notations += `            <tremolo type="${tremoloSpan.placement}">${tremoloSpan.beams}</tremolo>\n`;
        }
        if (note.vibrato) {
          notations += `            <vibrato type="${note.vibrato}"/>\n`;
        }
        notations += '          </ornaments>\n';
      }
      if (note.tuplet) {
        const tuplet = note.tuplet;
        xml += '        <time-modification>\n';
        xml += `          <actual-notes>${tuplet.actual}</actual-notes>\n`;
        xml += `          <normal-notes>${tuplet.normal}</normal-notes>\n`;
        xml += '        </time-modification>\n';

        // `<tuplet>` marks the ends of the group; the notes between them carry only the
        // time-modification. The model calls those 'middle', which is not a value MusicXML
        // has — writing it produced a `<tuplet type="middle"/>` on every inner note, which is
        // invalid against the DTD and read back by other editors as a malformed group.
        if (tuplet.type === 'start' || tuplet.type === 'stop') {
          let attrs = `type="${tuplet.type}"`;
          if (tuplet.number !== undefined) attrs += ` number="${tuplet.number}"`;

          // How the group is *shown* belongs to the note that opens it. These were dropped on
          // export — `bracket` was hardcoded to "yes" and `show-number` never written — so a
          // file whose tuplets ask for neither came back with a bracket and a figure over
          // every group. Op. 27's 269 triplets are the case: all of them say
          // `bracket="no" show-number="none"`, and a round trip printed all 269.
          if (tuplet.type === 'start') {
            if (tuplet.bracket === 'yes' || tuplet.bracket === 'no') {
              attrs += ` bracket="${tuplet.bracket}"`;
            }
            if (tuplet.showNumber) attrs += ` show-number="${tuplet.showNumber}"`;
            if (tuplet.placement) attrs += ` placement="${tuplet.placement}"`;
          }
          if (
            tuplet.type === 'start' &&
            (tuplet.actualDisplay !== undefined || tuplet.normalDisplay !== undefined)
          ) {
            notations += `          <tuplet ${attrs}>\n`;
            if (tuplet.actualDisplay !== undefined) {
              notations += `            <tuplet-actual>\n              <tuplet-number>${tuplet.actualDisplay}</tuplet-number>\n            </tuplet-actual>\n`;
            }
            if (tuplet.normalDisplay !== undefined) {
              notations += `            <tuplet-normal>\n              <tuplet-number>${tuplet.normalDisplay}</tuplet-number>\n            </tuplet-normal>\n`;
            }
            notations += '          </tuplet>\n';
          } else {
            notations += `          <tuplet ${attrs}/>\n`;
          }
        }
      }
      if (note.nestedTuplets && note.nestedTuplets.length > 0) {
        note.nestedTuplets.forEach((nt, nIdx) => {
          if (nt.type === 'start' || nt.type === 'stop') {
            const num = nt.number ?? nIdx + 2;
            let attrs = `type="${nt.type}" number="${num}"`;

            if (nt.type === 'start') {
              attrs += ` bracket="${nt.bracket === 'no' ? 'no' : 'yes'}"`;
              if (nt.showNumber) attrs += ` show-number="${nt.showNumber}"`;
            }
            notations += `          <tuplet ${attrs}/>\n`;
          }
        });
      }

      // Technical: the guitar half of the score. Everything here was previously dropped on
      // export, which meant tab could be imported but never saved.
      let technical = '';

      note.articulations?.forEach((art) => {
        const t = this.getTechnicalArticulationTag(art);
        if (t) technical += `            <${t}/>\n`;
        if (art === Articulation.SulPonticello) {
          technical += '            <other-technical>sul-pont-glyph</other-technical>\n';
        } else if (art === Articulation.SulTasto) {
          technical += '            <other-technical>sul-tasto-glyph</other-technical>\n';
        } else if (
          art === Articulation.Choke ||
          art === Articulation.BeaterSoftYarn ||
          art === Articulation.BeaterHardYarn ||
          art === Articulation.BeaterWood ||
          art === Articulation.BeaterMetal ||
          art === Articulation.BeaterWireBrush ||
          art === Articulation.BeaterSoftTimpani ||
          art === Articulation.BeaterHand ||
          art === Articulation.PictSuspendedCymbal ||
          art === Articulation.PictTamTam ||
          art === Articulation.PictTriangle ||
          art === Articulation.PictWoodBlock ||
          art === Articulation.HalfStopped ||
          art === Articulation.MuteStraight ||
          art === Articulation.MuteCup ||
          art === Articulation.MuteHarmon ||
          art === Articulation.Sprechstimme
        ) {
          technical += `            <other-technical>${art}</other-technical>\n`;
        }
      });

      if (note.string !== undefined) technical += `            <string>${note.string}</string>\n`;
      if (note.fret !== undefined) technical += `            <fret>${note.fret}</fret>\n`;
      if (note.fingering !== undefined) {
        const side = note.fingeringPlacement ? ` placement="${note.fingeringPlacement}"` : '';
        technical += `            <fingering${side}>${note.fingering}</fingering>\n`;
      }
      if (note.bowing === Bowing.UpBow) technical += '            <up-bow/>\n';
      else if (note.bowing === Bowing.DownBow) technical += '            <down-bow/>\n';
      if (note.hammerOn) technical += `            <hammer-on type="${note.hammerOn}"/>\n`;
      if (note.pullOff) technical += `            <pull-off type="${note.pullOff}"/>\n`;
      if (note.palmMute)
        technical += `            <other-technical>palm-mute ${note.palmMute}</other-technical>\n`;
      if (note.letRing)
        technical += `            <other-technical>let-ring ${note.letRing}</other-technical>\n`;
      if (note.tapping) technical += '            <tap/>\n';
      if (note.rake) technical += '            <other-technical>rake</other-technical>\n';
      if (note.deadNote) technical += '            <other-technical>dead-note</other-technical>\n';
      if (note.tremoloPicking)
        technical += `            <other-technical>tremolo-picking ${note.tremoloPicking}</other-technical>\n`;
      if (note.sticking)
        technical += `            <other-technical>sticking ${note.sticking}</other-technical>\n`;
      if (note.secondaryBeamBreak)
        technical += '            <other-technical>secondary-beam-break</other-technical>\n';
      if (note.stemlet) technical += '            <other-technical>stemlet</other-technical>\n';
      if (note.frenchBeam)
        technical += '            <other-technical>french-beam</other-technical>\n';
      if (note.nestedTuplets && note.nestedTuplets.length > 0) {
        note.nestedTuplets.forEach((nt, nIdx) => {
          const num = nt.number ?? nIdx + 2;
          technical += `            <other-technical>nested-tuplet ${nt.actual}:${nt.normal}:${nt.type}:${num}</other-technical>\n`;
        });
      }
      if (note.crossBarlineBeam) {
        const cbVal = typeof note.crossBarlineBeam === 'string' ? note.crossBarlineBeam : 'start';
        technical += `            <other-technical>cross-barline-beam ${cbVal}</other-technical>\n`;
      }
      if (note.whammyBar)
        technical += `            <other-technical>whammy-${note.whammyBar}</other-technical>\n`;
      if (note.slide && note.slide.type !== 'legato' && note.slide.type !== 'shift') {
        technical += `            <other-technical>slide ${note.slide.type}</other-technical>\n`;
      }
      if (note.harmonic) {
        technical += '            <harmonic>\n';
        technical += `              <${note.harmonic.type === HarmonicType.Natural ? 'natural' : 'artificial'}/>\n`;
        technical += '            </harmonic>\n';
      }
      if (note.bend) {
        technical += '            <bend>\n';
        if (note.bend.preBend) technical += '              <pre-bend/>\n';
        technical += `              <bend-alter>${note.bend.alter}</bend-alter>\n`;
        if (note.bend.release) technical += '              <release/>\n';
        technical += '            </bend>\n';
      }

      if (technical) {
        notations += '          <technical>\n' + technical + '          </technical>\n';
      }

      if (note.glissando) {
        const lineType = note.glissando.type === GlissandoType.Wavy ? 'wavy' : 'solid';
        const arrowAttr =
          note.glissando.arrow || note.glissando.type === GlissandoType.Arrow ? ' arrow="yes"' : '';
        const labelText =
          note.glissando.text ??
          (note.glissando.type === GlissandoType.StraightGliss
            ? 'gliss.'
            : note.glissando.type === GlissandoType.StraightPort
              ? 'port.'
              : undefined);

        if (labelText && note.glissando.placement === 'start') {
          notations += `          <glissando type="${note.glissando.placement}" line-type="${lineType}" number="1"${arrowAttr}>${labelText}</glissando>\n`;
        } else {
          notations += `          <glissando type="${note.glissando.placement}" line-type="${lineType}" number="1"${arrowAttr}/>\n`;
        }
      }

      if (note.slide && (note.slide.type === 'legato' || note.slide.type === 'shift')) {
        const lineAttr = note.slide.type === 'shift' ? ' line-type="dashed"' : '';
        notations += `          <slide type="${note.slide.placement || 'start'}" number="${note.slide.number || 1}"${lineAttr}/>\n`;
      }
      if (note.arpeggio) {
        if (note.arpeggio === Arpeggio.NonArpeggiate) {
          notations += '          <non-arpeggiate type="bottom"/>\n';
        } else if (note.arpeggio === Arpeggio.CrossStaff) {
          notations += '          <arpeggiate number="1" cross-staff="yes"/>\n';
        } else if (note.arpeggio === Arpeggio.Up) {
          notations += '          <arpeggiate direction="up"/>\n';
        } else if (note.arpeggio === Arpeggio.Down) {
          notations += '          <arpeggiate direction="down"/>\n';
        } else {
          notations += '          <arpeggiate/>\n';
        }
      }

      if (notations) xml += '        <notations>\n' + notations + '        </notations>\n';

      xml += '      </note>\n';
    });

    // A hairpin that spans this note alone (`startStop`) or reaches its end (`endsAfter`)
    // closes after the note so a reader attaches the stop to this note rather than the previous one.
    const closingHairpin = noteSet.notes[0]?.hairpin;

    if (
      closingHairpin &&
      (closingHairpin.placement === 'startStop' ||
        (closingHairpin.placement === 'stop' && closingHairpin.endsAfter))
    ) {
      if (closingHairpin.style === 'text') {
        xml += `      <direction placement="below">\n        <direction-type>\n          <dashes type="stop" number="1"/>\n        </direction-type>\n${dirStaffTag}      </direction>\n`;
      } else {
        const isCresc = closingHairpin.type === HairpinType.Crescendo;
        const nienteOnStop = closingHairpin.niente && !isCresc ? ' niente="yes"' : '';
        xml += `      <direction placement="below">\n        <direction-type>\n          <wedge type="stop" number="1"${nienteOnStop}/>\n        </direction-type>\n${dirStaffTag}      </direction>\n`;
      }
    }

    // A worded bracket/dashes line that closes on the same note it opened on.
    const closingBracket = noteSet.notes[0]?.bracketLine;

    if (closingBracket?.placement === 'start' && closingBracket.closesOnItsNote) {
      const side = closingBracket.placementSide === 'below' ? 'below' : 'above';
      const hooked = (closingBracket.lineEnd ?? 'down') !== 'none';
      const useBracket = hooked || closingBracket.lineType === 'solid';
      const tag = useBracket ? 'bracket' : 'dashes';
      const attrs = [
        'type="stop"',
        `number="${closingBracket.number ?? 1}"`,
        `line-type="${closingBracket.lineType ?? 'solid'}"`,
        useBracket ? `line-end="${closingBracket.lineEnd ?? 'down'}"` : '',
      ]
        .filter(Boolean)
        .join(' ');
      xml += `      <direction placement="${side}">\n        <direction-type>\n          <${tag} ${attrs}/>\n        </direction-type>\n${dirStaffTag}      </direction>\n`;
    }

    // A shift ends after the last note it covers (`Stop` or `StartStop`).
    const closingOttava = noteSet.notes[0]?.ottava;

    if (
      closingOttava?.placement === OttavaPlacement.StartStop ||
      closingOttava?.placement === OttavaPlacement.Stop
    ) {
      const size =
        closingOttava.type === OttavaType.VigesimaSecondaAlta ||
        closingOttava.type === OttavaType.VigesimaSecondaBassa
          ? 22
          : closingOttava.type === OttavaType.QuindicesimaAlta ||
              closingOttava.type === OttavaType.QuindicesimaBassa
            ? 15
            : 8;
      xml += `      <direction placement="above">\n        <direction-type>\n          <octave-shift type="stop" size="${size}" number="1"/>\n        </direction-type>\n${dirStaffTag}      </direction>\n`;
    }
    return xml;
  }

  private static getDurationDivisions(
    duration: Duration,
    dotCountOrIsDotted: number | boolean,
    tuplet?: Tuplet,
  ): number {
    const base = 256;
    let val = 0;

    switch (duration) {
      case Duration.Longa:
        val = base * 16;
        break;
      case Duration.Breve:
        val = base * 8;
        break;
      case Duration.Whole:
        val = base * 4;
        break;
      case Duration.Half:
        val = base * 2;
        break;
      case Duration.Quarter:
        val = base;
        break;
      case Duration.Eighth:
        val = base / 2;
        break;
      case Duration.Sixteenth:
        val = base / 4;
        break;
      case Duration.ThirtySecond:
        val = base / 8;
        break;
      case Duration.SixtyFourth:
        val = base / 16;
        break;
      case Duration.OneHundredTwentyEighth:
        val = base / 32;
        break;
      case Duration.TwoHundredFiftySixth:
        val = base / 64;
        break;
    }

    const dotCount =
      typeof dotCountOrIsDotted === 'boolean' ? (dotCountOrIsDotted ? 1 : 0) : dotCountOrIsDotted;
    let multiplier = 1;
    let add = 0.5;

    for (let i = 0; i < dotCount; i++) {
      multiplier += add;
      add /= 2;
    }
    val = val * multiplier;
    if (tuplet && tuplet.actual > 0 && tuplet.normal > 0) {
      val = (val * tuplet.normal) / tuplet.actual;
    }
    return Math.round(val);
  }

  private static getXMLNoteType(duration: Duration): string {
    switch (duration) {
      case Duration.Longa:
        return 'long';
      case Duration.Breve:
        return 'breve';
      case Duration.Whole:
        return 'whole';
      case Duration.Half:
        return 'half';
      case Duration.Quarter:
        return 'quarter';
      case Duration.Eighth:
        return 'eighth';
      case Duration.Sixteenth:
        return '16th';
      case Duration.ThirtySecond:
        return '32nd';
      case Duration.SixtyFourth:
        return '64th';
      case Duration.OneHundredTwentyEighth:
        return '128th';
      case Duration.TwoHundredFiftySixth:
        return '256th';
      default:
        return 'quarter';
    }
  }

  private static getClefSign(clef: Clef): string {
    switch (clef) {
      case Clef.Bass:
      case Clef.Bass8vaBassa:
      case Clef.Bass8vaAlta:
      case Clef.Bass15maBassa:
        return 'F';
      case Clef.Soprano:
      case Clef.MezzoSoprano:
      case Clef.Alto:
      case Clef.Tenor:
      case Clef.Baritone:
        return 'C';
      case Clef.Percussion:
        return 'percussion';
      case Clef.Tab:
        return 'TAB';
      default:
        return 'G';
    }
  }

  private static getClefLine(clef: Clef, lineCount: number = 5): number {
    switch (clef) {
      case Clef.Bass:
      case Clef.Bass8vaBassa:
      case Clef.Bass8vaAlta:
      case Clef.Bass15maBassa:
        return 4;
      case Clef.Soprano:
      case Clef.FrenchViolin:
        return 1;
      case Clef.MezzoSoprano:
        return 2;
      case Clef.Alto:
        return 3;
      case Clef.Tenor:
        return 4;
      case Clef.Baritone:
        return 5;
      case Clef.Tab:
        // The TAB sign is centred on the staff, so its line is the top one.
        return lineCount;
      default:
        return 2;
    }
  }

  private static getClefOctaveChange(clef: Clef): number {
    switch (clef) {
      case Clef.Treble8vaAlta:
      case Clef.Bass8vaAlta:
        return 1;
      case Clef.Treble15maAlta:
        return 2;
      case Clef.Treble8vaBassa:
      case Clef.Bass8vaBassa:
        return -1;
      case Clef.Bass15maBassa:
        return -2;
      default:
        return 0;
    }
  }

  /**
   * Marks that MusicXML files under `<technical>` rather than `<articulations>`.
   * They are `Articulation` values in our model because that is how a user
   * thinks of them, but writing them in the wrong parent produces invalid
   * MusicXML, so they are separated here.
   */
  private static getTechnicalArticulationTag(art: Articulation): string | null {
    switch (art) {
      case Articulation.Stopped:
        return 'stopped';
      case Articulation.Open:
        return 'open';
      case Articulation.SnapPizzicato:
        return 'snap-pizzicato';
      case Articulation.OrganToe:
        return 'toe';
      case Articulation.OrganHeel:
        return 'heel';
      case Articulation.ThumbPosition:
        return 'thumb-position';
      case Articulation.HarpDamped:
        return 'damp';
      default:
        return null;
    }
  }

  private static getArticulationTag(art: Articulation): string | null {
    switch (art) {
      case Articulation.Staccato:
        return 'staccato';
      case Articulation.Accent:
        return 'accent';
      case Articulation.Tenuto:
        return 'tenuto';
      case Articulation.Marcato:
        return 'marcato';
      case Articulation.Staccatissimo:
        return 'staccatissimo';
      case Articulation.Caesura:
        return 'caesura';
      case Articulation.BreathMark:
        return 'breath-mark';
      // MusicXML spells a fall "falloff"; the other three match their names.
      case Articulation.Doit:
        return 'doit';
      case Articulation.Fall:
        return 'falloff';
      case Articulation.Scoop:
        return 'scoop';
      case Articulation.Plop:
        return 'plop';
      case Articulation.SoftAccent:
        return 'soft-accent';
      case Articulation.Stress:
        return 'stress';
      case Articulation.Unstress:
        return 'unstress';
      case Articulation.Spiccato:
        return 'spiccato';
      case Articulation.Portato:
        return 'detached-legato';
      default:
        return null;
    }
  }
}

/** C = 0 … B = 6, the letters `Pitch` numbers. */
const KEY_STEP_NAMES = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

/**
 * A `<key>` element.
 *
 * A traditional signature is a number of fifths and nothing else. A non-traditional one has no
 * such number, so MusicXML has it written out accidental by accidental instead: `<key-step>`
 * and `<key-alter>` in pairs, an optional `<key-accidental>` for the sign where the alteration
 * does not name it, and `<key-octave>` afterwards for any that were pinned to an octave. The
 * two spellings are mutually exclusive — writing `<fifths>` as well would make readers take the
 * traditional key and drop the signature the piece is actually in.
 */
function keySignatureXml(ks: KeySignature): string {
  if (!ks.accidentals) {
    return `        <key>\n          <fifths>${ks.fifths}</fifths>\n        </key>\n`;
  }

  let xml = '        <key>\n';

  for (const acc of ks.accidentals) {
    xml += `          <key-step>${KEY_STEP_NAMES[acc.step] ?? 'C'}</key-step>\n`;
    xml += `          <key-alter>${acc.alter}</key-alter>\n`;
    if (acc.accidental) xml += `          <key-accidental>${acc.accidental}</key-accidental>\n`;
  }

  ks.accidentals.forEach((acc, i) => {
    if (acc.octave !== undefined) {
      xml += `          <key-octave number="${i + 1}">${acc.octave}</key-octave>\n`;
    }
  });

  return xml + '        </key>\n';
}
