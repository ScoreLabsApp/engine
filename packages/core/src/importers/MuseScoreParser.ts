import JSZip from 'jszip';

import { guessInstrumentByName } from '../models/Instrument.js';
import { MeasureJSON } from '../models/Measure.js';
import { NoteJSON } from '../models/Note.js';
import { NoteSetJSON } from '../models/NoteSet.js';
import { PartJSON } from '../models/Part.js';
import { ScoreJSON } from '../models/Score.js';
import { Staff, StaffJSON } from '../models/Staff.js';
import { BarlineStyle } from '../types/BarlineStyle.js';
import { Clef } from '../types/Clef.js';
import { Duration, decomposeDuration } from '../types/Duration.js';
import { TimeSignature } from '../types/TimeSignature.js';

// Tonal Pitch Class (TPC) to (Step, Alteration) mapping from MuseScore
// Step is numeric (0=C, 1=D, 2=E, 3=F, 4=G, 5=A, 6=B)
const TPC_MAP: Record<number, [number, number]> = {
  [-1]: [3, -2], // Fbb
  0: [0, -2], // Cbb
  1: [4, -2], // Gbb
  2: [1, -2], // Dbb
  3: [5, -2], // Abb
  4: [2, -2], // Ebb
  5: [6, -2], // Bbb
  6: [3, -1], // Fb
  7: [0, -1], // Cb
  8: [4, -1], // Gb
  9: [1, -1], // Db
  10: [5, -1], // Ab
  11: [2, -1], // Eb
  12: [6, -1], // Bb
  13: [3, 0], // F
  14: [0, 0], // C
  15: [4, 0], // G
  16: [1, 0], // D
  17: [5, 0], // A
  18: [2, 0], // E
  19: [6, 0], // B
  20: [3, 1], // F#
  21: [0, 1], // C#
  22: [4, 1], // G#
  23: [1, 1], // D#
  24: [5, 1], // A#
  25: [2, 1], // E#
  26: [6, 1], // B#
  27: [3, 2], // F##
  28: [0, 2], // C##
  29: [4, 2], // G##
  30: [1, 2], // D##
  31: [5, 2], // A##
  32: [2, 2], // E##
  33: [6, 2], // B##
};

const DURATION_TYPE_MAP: Record<string, Duration> = {
  long: Duration.Longa,
  longa: Duration.Longa,
  breve: Duration.Breve,
  whole: Duration.Whole,
  half: Duration.Half,
  quarter: Duration.Quarter,
  eighth: Duration.Eighth,
  '16th': Duration.Sixteenth,
  '32nd': Duration.ThirtySecond,
  '64th': Duration.SixtyFourth,
  '128th': Duration.OneHundredTwentyEighth,
  '256th': Duration.TwoHundredFiftySixth,
};

const CLEF_MAP: Record<string, Clef> = {
  G: Clef.Treble,
  G1: Clef.FrenchViolin,
  G8va: Clef.Treble8vaAlta,
  G8vb: Clef.Treble8vaBassa,
  G15ma: Clef.Treble15maAlta,
  G15mb: Clef.Treble8vaBassa,
  F: Clef.Bass,
  F3: Clef.Baritone,
  F5: Clef.Bass,
  F8vb: Clef.Bass8vaBassa,
  F8va: Clef.Bass8vaAlta,
  F15mb: Clef.Bass15maBassa,
  C: Clef.Alto,
  C1: Clef.Soprano,
  C2: Clef.MezzoSoprano,
  C3: Clef.Alto,
  C4: Clef.Tenor,
  C5: Clef.Baritone,
  PERC: Clef.Percussion,
  TAB: Clef.Tab,
};

export class MuseScoreParser {
  private _domParser: DOMParser | unknown;

  constructor(domParser?: DOMParser | unknown) {
    this._domParser = domParser || null;
  }

  private parseFromString(xmlString: string): Document {
    const parser =
      this._domParser ||
      (typeof DOMParser !== 'undefined'
        ? new DOMParser()
        : typeof window !== 'undefined' &&
            (window as unknown as { DOMParser: new () => DOMParser }).DOMParser
          ? new (window as unknown as { DOMParser: new () => DOMParser }).DOMParser()
          : typeof globalThis !== 'undefined' &&
              (globalThis as unknown as { DOMParser: new () => DOMParser }).DOMParser
            ? new (globalThis as unknown as { DOMParser: new () => DOMParser }).DOMParser()
            : null);

    if (!parser) {
      throw new Error(
        'No DOMParser available. Please provide one in constructor for Node environments.',
      );
    }
    return (parser as DOMParser).parseFromString(xmlString, 'application/xml');
  }

  static async getMSCXFromBinary(data: ArrayBuffer | Uint8Array): Promise<string> {
    const uint8 = data instanceof Uint8Array ? data : new Uint8Array(data);

    // Check ZIP header: PK (0x50, 0x4B)
    if (uint8[0] === 0x50 && uint8[1] === 0x4b) {
      const zip = await JSZip.loadAsync(data);
      // Look for .mscx file in archive
      const mscxFile = Object.keys(zip.files).find(
        (f) => f.endsWith('.mscx') && !f.startsWith('__MACOSX') && !f.startsWith('.'),
      );

      if (!mscxFile) {
        throw new Error('Invalid MuseScore archive (.mscz): No .mscx file found inside.');
      }

      const mscxContent = await zip.file(mscxFile)?.async('text');

      if (!mscxContent) {
        throw new Error(`Failed to read file ${mscxFile} from .mscz archive.`);
      }
      return mscxContent;
    } else {
      const decoder = new TextDecoder();
      return decoder.decode(data);
    }
  }

  async parse(input: string | ArrayBuffer | Uint8Array): Promise<ScoreJSON> {
    let xmlString: string;

    if (typeof input === 'string') {
      xmlString = input;
    } else {
      xmlString = await MuseScoreParser.getMSCXFromBinary(input);
    }

    const firstBracket = xmlString.indexOf('<');

    if (firstBracket === -1) {
      throw new Error("Invalid MuseScore file: No '<' found in content.");
    }
    xmlString = xmlString.substring(firstBracket).trim();

    const doc = this.parseFromString(xmlString);
    const scoreNode = doc.getElementsByTagName('Score')[0] || doc.documentElement;
    const cpElem = scoreNode.getElementsByTagName('concertPitch')[0];
    const isConcertPitch = cpElem
      ? cpElem.textContent?.trim() === '1' || cpElem.textContent?.trim().toLowerCase() === 'true'
      : false;

    // 1. Metadata
    let title = 'Untitled';
    let composer = 'Unknown';
    let lyricist = '';
    let arranger = '';
    let subtitle = '';

    const metaTags = Array.from(scoreNode.getElementsByTagName('metaTag'));

    for (const meta of metaTags) {
      const name = meta.getAttribute('name') || '';
      const text = (meta.textContent || '').trim();
      if (!text) continue;

      if ((name === 'workTitle' || name === 'title') && title === 'Untitled') {
        title = text;
      } else if (name === 'composer' && composer === 'Unknown') {
        composer = text;
      } else if (name === 'arranger' && !arranger) {
        arranger = text;
      } else if ((name === 'lyricist' || name === 'poet') && !lyricist) {
        lyricist = text;
      } else if (name === 'subtitle' && !subtitle) {
        subtitle = text;
      }
    }

    // Fallback: VBox text styles
    const vboxes = Array.from(scoreNode.getElementsByTagName('VBox'));

    for (const vbox of vboxes) {
      const texts = Array.from(vbox.getElementsByTagName('Text'));

      for (const t of texts) {
        const style = t.getElementsByTagName('style')[0]?.textContent?.trim() || '';
        const txt = t.getElementsByTagName('text')[0]?.textContent?.trim() || '';
        if (!txt) continue;

        if (style === 'Title' && title === 'Untitled') {
          title = txt;
        } else if (style === 'Composer' && composer === 'Unknown') {
          composer = txt;
        } else if (style === 'Lyricist' && !lyricist) {
          lyricist = txt;
        } else if (style === 'Subtitle' && !subtitle) {
          subtitle = txt;
        }
      }
    }

    // 2. Part & Staff Mapping
    const mscParts = Array.from(scoreNode.getElementsByTagName('Part'));
    const partInfoList: Array<{
      name: string;
      staffIds: string[];
      transposition?: number;
    }> = [];

    if (mscParts.length > 0) {
      for (let idx = 0; idx < mscParts.length; idx++) {
        const p = mscParts[idx];
        let pname =
          p.getElementsByTagName('trackName')[0]?.textContent?.trim() ||
          p.getElementsByTagName('longName')[0]?.textContent?.trim() ||
          p.getElementsByTagName('name')[0]?.textContent?.trim() ||
          `Part ${idx + 1}`;
        pname = pname.replace(/<[^>]+>/g, '').trim() || `Part ${idx + 1}`;

        const staffIds: string[] = [];
        const stavesInPart = Array.from(p.getElementsByTagName('Staff'));

        for (const st of stavesInPart) {
          const sid = st.getAttribute('id');
          if (sid) staffIds.push(sid);
        }
        if (staffIds.length === 0) {
          staffIds.push(String(idx + 1));
        }

        let parsedTranspose: number | undefined = undefined;
        const transposeNode = p.getElementsByTagName('transpose')[0];

        if (transposeNode) {
          const chrom = transposeNode.getElementsByTagName('chromatic')[0]?.textContent;

          if (chrom) {
            const oct = transposeNode.getElementsByTagName('octave-change')[0]?.textContent;
            parsedTranspose = parseInt(chrom, 10) + (oct ? parseInt(oct, 10) * 12 : 0);
          }
        }
        if (parsedTranspose === undefined) {
          const chromNode = p.getElementsByTagName('transposeChromatic')[0];

          if (chromNode?.textContent) {
            parsedTranspose = parseInt(chromNode.textContent, 10);
          }
        }

        partInfoList.push({ name: pname, staffIds, transposition: parsedTranspose });
      }
    } else {
      partInfoList.push({ name: 'Piano', staffIds: ['1'] });
    }

    // Collect all Staff elements directly from Score
    const allStavesMap = new Map<string, Element>();
    const staffElements = Array.from(scoreNode.childNodes).filter(
      (node): node is Element => node.nodeType === 1 && (node as Element).tagName === 'Staff',
    );

    if (staffElements.length > 0) {
      for (let idx = 0; idx < staffElements.length; idx++) {
        const st = staffElements[idx];
        const sid = st.getAttribute('id') || String(idx + 1);
        allStavesMap.set(sid, st);
      }
    } else {
      // Look recursively for Staff elements
      const recStaves = Array.from(scoreNode.getElementsByTagName('Staff'));

      for (let idx = 0; idx < recStaves.length; idx++) {
        const st = recStaves[idx];
        const sid = st.getAttribute('id') || String(idx + 1);

        if (!allStavesMap.has(sid)) {
          allStavesMap.set(sid, st);
        }
      }
    }

    let globalBpm = 120;
    let globalTimeSignature: TimeSignature = { beats: 4, beatType: 4 };
    let globalFifths = 0;

    const parts: PartJSON[] = [];

    for (const pinfo of partInfoList) {
      let staves: StaffJSON[] = [];

      for (const sid of pinfo.staffIds) {
        const staffNode: Element | undefined =
          allStavesMap.get(sid) || Array.from(allStavesMap.values())[0];
        if (!staffNode) continue;

        let currentClef: Clef = Clef.Treble;
        let currentFifths: number = 0;
        let currentTimeSig: TimeSignature = { beats: 4, beatType: 4 };

        const measures: MeasureJSON[] = [];
        const measureElements = Array.from(staffNode.childNodes).filter(
          (n): n is Element => n.nodeType === 1 && (n as Element).tagName === 'Measure',
        );

        for (let mIdx = 0; mIdx < measureElements.length; mIdx++) {
          const mNode = measureElements[mIdx];

          // Key Signature
          const keySigAcc = mNode
            .getElementsByTagName('KeySig')[0]
            ?.getElementsByTagName('accidental')[0];

          if (keySigAcc && keySigAcc.textContent) {
            currentFifths = parseInt(keySigAcc.textContent, 10) || 0;
            if (mIdx === 0 && parts.length === 0 && staves.length === 0) {
              globalFifths = currentFifths;
            }
          }

          // Time Signature
          const timeSigNode = mNode.getElementsByTagName('TimeSig')[0];

          if (timeSigNode) {
            const sigN = timeSigNode.getElementsByTagName('sigN')[0]?.textContent;
            const sigD = timeSigNode.getElementsByTagName('sigD')[0]?.textContent;

            if (sigN && sigD) {
              currentTimeSig = {
                beats: parseInt(sigN, 10) || 4,
                beatType: parseInt(sigD, 10) || 4,
              };
              if (mIdx === 0 && parts.length === 0 && staves.length === 0) {
                globalTimeSignature = currentTimeSig;
              }
            }
          }

          // Clef
          const clefNode =
            mNode.getElementsByTagName('Clef')[0]?.getElementsByTagName('concertClefType')[0] ||
            mNode.getElementsByTagName('Clef')[0];

          if (clefNode && clefNode.textContent) {
            const val = clefNode.textContent.trim();
            currentClef = CLEF_MAP[val] || currentClef;
          }

          // Tempo
          const tempoNode = mNode.getElementsByTagName('Tempo')[0];

          if (tempoNode) {
            const tempoVal =
              tempoNode.getElementsByTagName('tempo')[0]?.textContent ||
              tempoNode.getElementsByTagName('text')[0]?.textContent;

            if (tempoVal) {
              let bpm = parseFloat(tempoVal);

              if (bpm > 0) {
                if (bpm < 10) bpm = Math.round(bpm * 60); // beats per second to BPM
                if (mIdx === 0 && parts.length === 0 && staves.length === 0) {
                  globalBpm = Math.round(bpm);
                }
              }
            }
          }

          // Parse Voice Notes
          const voiceNodes = Array.from(mNode.getElementsByTagName('voice'));
          const targetVoiceNodes = voiceNodes.length > 0 ? voiceNodes : [mNode];
          const voices: NoteSetJSON[][] = [];

          for (const vNode of targetVoiceNodes) {
            const voiceNotes: NoteSetJSON[] = [];

            // Elements in voice can be Chord, Rest
            const childElements = Array.from(vNode.childNodes).filter(
              (n): n is Element => n.nodeType === 1,
            );

            for (const elem of childElements) {
              if (elem.tagName === 'Chord') {
                const durTypeStr =
                  elem.getElementsByTagName('durationType')[0]?.textContent?.trim() || 'quarter';
                const dots =
                  parseInt(elem.getElementsByTagName('dots')[0]?.textContent?.trim() || '0', 10) ||
                  0;
                const duration = DURATION_TYPE_MAP[durTypeStr] || Duration.Quarter;

                const noteElements = Array.from(elem.getElementsByTagName('Note'));
                const notesInChord: NoteJSON[] = [];

                for (const noteNode of noteElements) {
                  const pitchVal =
                    parseInt(
                      noteNode.getElementsByTagName('pitch')[0]?.textContent?.trim() || '60',
                      10,
                    ) || 60;
                  const tpcNode =
                    noteNode.getElementsByTagName('tpc')[0] ||
                    noteNode.getElementsByTagName('tpc1')[0];
                  const tpcVal = parseInt(tpcNode?.textContent?.trim() || '14', 10);

                  let step = 0;
                  let alter: number = 0;

                  if (TPC_MAP[tpcVal]) {
                    [step, alter] = TPC_MAP[tpcVal];
                  } else {
                    const steps = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];
                    step = steps[((pitchVal % 12) + 12) % 12];
                  }

                  const octave = Math.floor(pitchVal / 12) - 1;

                  // Tie check
                  const hasTie = !!noteNode.getElementsByTagName('Tie')[0];

                  // Lyrics
                  const lyricNode = noteNode.getElementsByTagName('Lyrics')[0];
                  const lyricText = lyricNode?.getElementsByTagName('text')[0]?.textContent?.trim();

                  notesInChord.push({
                    duration,
                    isRest: false,
                    dotCount: dots,
                    tie: hasTie || undefined,
                    pitch: {
                      midiNumber: pitchVal,
                      step,
                      octave,
                      alter,
                    },
                    lyric: lyricText ? { text: lyricText } : undefined,
                  });
                }

                if (notesInChord.length > 0) {
                  voiceNotes.push({ notes: notesInChord });
                }
              } else if (elem.tagName === 'Rest') {
                const durTypeStr =
                  elem.getElementsByTagName('durationType')[0]?.textContent?.trim() || 'quarter';
                const dots =
                  parseInt(elem.getElementsByTagName('dots')[0]?.textContent?.trim() || '0', 10) ||
                  0;
                const duration = DURATION_TYPE_MAP[durTypeStr] || Duration.Quarter;

                voiceNotes.push({
                  notes: [
                    {
                      duration,
                      isRest: true,
                      dotCount: dots,
                    },
                  ],
                });
              }
            }

            if (voiceNotes.length > 0) {
              voices.push(voiceNotes);
            }
          }

          // If no notes in measure, add full measure rest
          if (voices.length === 0) {
            const measureQuarters = (currentTimeSig.beats * 4) / currentTimeSig.beatType;
            const decomposed = decomposeDuration(measureQuarters);
            const fallbackVoice: NoteSetJSON[] = decomposed.map((d) => ({
              notes: [{ duration: d.duration, isRest: true, dotCount: d.dotCount }],
            }));
            voices.push(fallbackVoice);
          }

          measures.push({
            voices,
            keySignature: { fifths: currentFifths },
            clef: currentClef,
            barlineStyle:
              mIdx === measureElements.length - 1 ? BarlineStyle.Final : BarlineStyle.Regular,
          });
        }

        staves.push({
          clef: measures[0]?.clef || Clef.Treble,
          measures,
        });
      }

      const guessed = guessInstrumentByName(pinfo.name);
      const finalTransposition =
        pinfo.transposition !== undefined ? pinfo.transposition : guessed.transposition;
      const instrument = {
        ...guessed.toJSON(),
        transposition: finalTransposition,
      };

      if (finalTransposition !== 0) {
        staves = staves.map((staff) => {
          const s = Staff.fromJSON(staff);
          return s.transpose(-finalTransposition).toJSON();
        });
      }

      parts.push({
        name: pinfo.name,
        instrument,
        staves,
      });
    }

    return {
      title,
      subtitle: subtitle || undefined,
      composer,
      lyricist: lyricist || undefined,
      arranger: arranger || undefined,
      timeSignature: globalTimeSignature,
      keySignature: { fifths: globalFifths },
      bpm: globalBpm,
      parts,
      isConcertPitch,
    };
  }
}
