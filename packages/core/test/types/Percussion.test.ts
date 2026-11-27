import { describe, expect, it } from 'vitest';

import { Articulation } from '../../src/types/Articulation.js';
import { NoteheadShape } from '../../src/types/NoteheadShape.js';
import {
  DEFAULT_PERCUSSION_MAP,
  PercussionMapEntry,
  SINGLE_LINE_PERCUSSION_MAPS,
  adjacentKitPiece,
  isDrumKit,
  isUnpitchedInstrument,
  kitPieceForKey,
  kitPiecesFor,
  percussionMapFor,
  resolveNotehead,
  resolveUnpitched,
} from '../../src/types/Percussion.js';

/**
 * The percussion map is read in both directions.
 *
 * `resolveUnpitched` reads it the way a writer works — this shape, on this line, means that
 * drum. `resolveNotehead` reads it the way a reader does — the note names its drum, so what
 * should it look like? Only the first existed, which is why an imported drum part drew every
 * kit piece as an ordinary notehead: MusicXML carries the drum in `<unpitched>` and the shape
 * in a separate `<notehead>`, and exporters routinely write the first without the second.
 */
describe('resolveNotehead', () => {
  it('gives the metal half of the kit its own heads', () => {
    expect(resolveNotehead({ unpitched: 42 })).toBe(NoteheadShape.Cross); // closed hi-hat
    expect(resolveNotehead({ unpitched: 51 })).toBe(NoteheadShape.Cross); // ride
    expect(resolveNotehead({ unpitched: 49 })).toBe(NoteheadShape.Cross); // crash
    expect(resolveNotehead({ unpitched: 53 })).toBe(NoteheadShape.Diamond); // ride bell
  });

  it('leaves the drums with an ordinary notehead', () => {
    expect(resolveNotehead({ unpitched: 38 })).toBeUndefined(); // snare
    expect(resolveNotehead({ unpitched: 36 })).toBeUndefined(); // kick
    expect(resolveNotehead({ unpitched: 48 })).toBeUndefined(); // high tom
  });

  it('tells a hi-hat from a snare — the thing that was broken', () => {
    // Both are written on the staff, both arrive from an import with only a drum number, and
    // before this they were the same notehead.
    expect(resolveNotehead({ unpitched: 42 })).not.toBe(resolveNotehead({ unpitched: 38 }));
  });

  it('lets the note override the map', () => {
    // An explicit <notehead> is the writer overruling the map, which is what a map is for.
    expect(resolveNotehead({ unpitched: 38, notehead: NoteheadShape.Cross })).toBe(
      NoteheadShape.Cross,
    );
    expect(resolveNotehead({ unpitched: 42, notehead: NoteheadShape.Normal })).toBe(
      NoteheadShape.Normal,
    );
  });

  it('has no shape to offer a note that does not name a drum', () => {
    // The map is keyed on position *and* shape together, so a line alone is ambiguous by
    // construction — 72 is a cross side-stick and an ordinary snare. An ordinary notehead is
    // the right answer rather than a guess.
    expect(resolveNotehead({})).toBeUndefined();
  });

  it("reads the part's own map, not the default", () => {
    const map: PercussionMapEntry[] = [
      { staffPosition: 72, notehead: NoteheadShape.Triangle, unpitched: 38 },
    ];

    expect(resolveNotehead({ unpitched: 38 }, map)).toBe(NoteheadShape.Triangle);
    // A drum the part does not map has no shape of its own.
    expect(resolveNotehead({ unpitched: 42 }, map)).toBeUndefined();
  });
});

describe('the two directions agree', () => {
  /**
   * The map overlaps: the same staff position is a cross-stick or a snare depending only on how
   * the head is drawn, so `isMetalHead` is what sends a written note to the right half. A shape used
   * by the map but missing from that predicate sends its note to the drums — which is exactly
   * how a diamond ride bell would have resolved to a tom.
   */
  it('round-trips every mapped drum back to itself', () => {
    for (const entry of DEFAULT_PERCUSSION_MAP) {
      const notehead = resolveNotehead({ unpitched: entry.unpitched });
      // A written note carries the entry's mark as well as its head: the open hi-hat's `o`.
      const back = resolveUnpitched({
        notehead,
        pitch: { midiNumber: entry.staffPosition },
        articulations: entry.articulation ? [entry.articulation] : [],
      });

      expect(back, `drum ${entry.unpitched} at ${entry.staffPosition}`).toBe(entry.unpitched);
    }
  });

  it('tells the ride from its bell on the top line by the shape of the head alone', () => {
    // PAS writes both on the top line; only a cross or a diamond separates them.
    expect(resolveUnpitched({ notehead: NoteheadShape.Diamond, pitch: { midiNumber: 77 } })).toBe(
      53,
    );
    expect(resolveUnpitched({ notehead: NoteheadShape.Cross, pitch: { midiNumber: 77 } })).toBe(51);
    expect(resolveUnpitched({ pitch: { midiNumber: 76 } })).toBe(50); // an ordinary head is the tom
  });
});

describe('the drum-kit map follows the PAS standard', () => {
  const drumAt = (midiNumber: number, notehead?: NoteheadShape): number =>
    resolveUnpitched({ notehead, pitch: { midiNumber } });

  it('puts the drums where a drummer reads them', () => {
    expect(drumAt(65)).toBe(36); // bass drum: first space
    expect(drumAt(69)).toBe(43); // floor tom: second space
    expect(drumAt(72)).toBe(38); // snare: third space
    expect(drumAt(74)).toBe(48); // middle tom: fourth line
    expect(drumAt(76)).toBe(50); // small tom: fourth space
  });

  it('puts the cymbals and hi-hat where a drummer reads them', () => {
    expect(drumAt(62, NoteheadShape.Cross)).toBe(44); // hi-hat with the foot: below the staff
    expect(drumAt(72, NoteheadShape.Cross)).toBe(37); // cross-stick: the snare's space
    expect(drumAt(77, NoteheadShape.Cross)).toBe(51); // ride: top line
    expect(drumAt(79, NoteheadShape.Cross)).toBe(42); // hi-hat: space above
    expect(drumAt(81, NoteheadShape.Cross)).toBe(49); // crash: ledger line above
  });

  it('still lands a kick written on the old bottom-line position on a bass drum', () => {
    // Kit parts entered before the map followed PAS put the kick on E4.
    expect(drumAt(64)).toBe(36);
  });
});

describe('single-line percussion', () => {
  it('maps every note on a single-instrument line to that instrument', () => {
    const triangle = percussionMapFor({ sound: 'triangle' });

    expect(resolveUnpitched({ pitch: { midiNumber: 71 } }, triangle)).toBe(81);
    // Whatever pitch the line carries — a one-line staff draws every head on its line.
    expect(resolveUnpitched({ pitch: { midiNumber: 60 } }, triangle)).toBe(81);
    // A cross on a triangle line is still the triangle, not a snare out of nowhere.
    expect(
      resolveUnpitched({ notehead: NoteheadShape.Cross, pitch: { midiNumber: 71 } }, triangle),
    ).toBe(81);
  });

  it('draws single-instrument lines with ordinary noteheads', () => {
    for (const [sound, map] of Object.entries(SINGLE_LINE_PERCUSSION_MAPS)) {
      const main = map[0];
      expect(main.notehead, sound).toBeUndefined();
      expect(resolveNotehead({ unpitched: main.unpitched }, map), sound).toBeUndefined();
    }
  });

  it("reads a cross on the snare drum's line as a cross-stick", () => {
    const snare = percussionMapFor({ sound: 'snare-drum' });

    expect(resolveUnpitched({ pitch: { midiNumber: 71 } }, snare)).toBe(38);
    expect(
      resolveUnpitched({ notehead: NoteheadShape.Cross, pitch: { midiNumber: 71 } }, snare),
    ).toBe(37);
  });
});

describe('isUnpitchedInstrument', () => {
  it('counts the kit and the single-line instruments', () => {
    expect(isUnpitchedInstrument({ sound: 'drums' })).toBe(true);
    expect(isUnpitchedInstrument({ sound: 'snare-drum' })).toBe(true);
    expect(isUnpitchedInstrument({ sound: 'triangle' })).toBe(true);
  });

  it('leaves out percussion that is written at pitch', () => {
    // These are in the percussion family, but they play and export as pitches, not drums.
    for (const sound of ['timpani', 'xylophone', 'marimba', 'vibraphone', 'glockenspiel']) {
      expect(isUnpitchedInstrument({ sound }), sound).toBe(false);
    }
    expect(isUnpitchedInstrument(undefined)).toBe(false);
  });

  it('gives the kit no stored map, so it keeps reading the default', () => {
    expect(percussionMapFor({ sound: 'drums' })).toBeUndefined();
    expect(percussionMapFor({ sound: 'xylophone' })).toBeUndefined();
  });
});

describe('the open hi-hat', () => {
  it('is the hi-hat with an o: the mark decides, on the same line and head', () => {
    const hh = { notehead: NoteheadShape.Cross, pitch: { midiNumber: 79 } };
    expect(resolveUnpitched(hh)).toBe(42);
    expect(resolveUnpitched({ ...hh, articulations: [Articulation.Open] })).toBe(46);
    // A mark the map does not use changes nothing.
    expect(resolveUnpitched({ ...hh, articulations: [Articulation.Accent] })).toBe(42);
  });

  it('draws an imported open hi-hat with a cross', () => {
    expect(resolveNotehead({ unpitched: 46 })).toBe(NoteheadShape.Cross);
  });
});

describe('kit pieces', () => {
  const kit = kitPiecesFor({ sound: 'drums' });
  const gm = (p?: { unpitched: number }) => p?.unpitched;

  it('binds A–G to the core of the kit', () => {
    expect(['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((k) => gm(kitPieceForKey(kit, k)))).toEqual([
      42, 36, 49, 38, 51, 43, 50,
    ]);
    expect(gm(kitPieceForKey(kit, 'D'))).toBe(38); // case does not matter
  });

  it('puts the bass drum and hi-hat pedal under the feet, everything else in the hands', () => {
    const feet = kit.filter((p) => p.limb === 'foot').map(gm);
    expect(feet.sort()).toEqual([36, 44]);
    expect(isDrumKit(kit)).toBe(true);
  });

  it('offers a drum the map lists twice once', () => {
    expect(kit.filter((p) => p.unpitched === 36)).toHaveLength(1);
    expect(kit.find((p) => p.unpitched === 36)?.staffPosition).toBe(65);
  });

  it('walks up the kit with ↑, from the plain head to the marked one on a line', () => {
    const up = (from: number) => gm(adjacentKitPiece(kit, from, 'up'));
    expect(up(38)).toBe(37); // snare → cross-stick, same space
    expect(up(37)).toBe(40); // → rimshot, still the snare's space
    expect(up(40)).toBe(48); // → middle tom
    expect(up(51)).toBe(53); // ride → ride bell
    expect(up(42)).toBe(46); // hi-hat → open hi-hat
    expect(up(46)).toBe(49); // → crash
    expect(up(49)).toBeUndefined(); // the top of the kit
  });

  it('keeps ↑/↓ within one limb, so a step never moves a note between voices', () => {
    expect(gm(adjacentKitPiece(kit, 36, 'down'))).toBe(44); // bass drum → pedal
    expect(gm(adjacentKitPiece(kit, 36, 'up'))).toBeUndefined();
    expect(gm(adjacentKitPiece(kit, 41, 'down'))).toBeUndefined(); // lowest tom, not the kick
  });

  it('enters a single-line instrument with any letter, and has no feet', () => {
    const triangle = kitPiecesFor({ sound: 'triangle' });
    expect(gm(kitPieceForKey(triangle, 'g'))).toBe(81);
    expect(isDrumKit(triangle)).toBe(false);

    const snare = kitPiecesFor({ sound: 'snare-drum' });
    expect(gm(adjacentKitPiece(snare, 38, 'up'))).toBe(37); // the cross-stick
  });

  it("follows the part's own map", () => {
    const map: PercussionMapEntry[] = [
      { staffPosition: 79, notehead: NoteheadShape.Cross, unpitched: 51 }, // ride where the hi-hat goes
      { staffPosition: 65, unpitched: 36 },
    ];
    const pieces = kitPiecesFor({ sound: 'drums' }, map);
    expect(pieces.find((p) => p.unpitched === 51)?.staffPosition).toBe(79);
    expect(gm(kitPieceForKey(pieces, 'a'))).toBeUndefined(); // this kit has no hi-hat
  });
});

describe('the techniques that are sounds of their own', () => {
  it('reads a slashed head on the snare as a rimshot', () => {
    expect(resolveUnpitched({ notehead: NoteheadShape.Slashed, pitch: { midiNumber: 72 } })).toBe(
      40,
    );
    expect(resolveNotehead({ unpitched: 40 })).toBe(NoteheadShape.Slashed);
    // and the same on the snare drum's single line
    const snare = percussionMapFor({ sound: 'snare-drum' });
    expect(
      resolveUnpitched({ notehead: NoteheadShape.Slashed, pitch: { midiNumber: 71 } }, snare),
    ).toBe(40);
  });

  it('mutes the triangle with a +', () => {
    const triangle = percussionMapFor({ sound: 'triangle' });
    expect(resolveUnpitched({ pitch: { midiNumber: 71 } }, triangle)).toBe(81);
    expect(
      resolveUnpitched(
        { pitch: { midiNumber: 71 }, articulations: [Articulation.Stopped] },
        triangle,
      ),
    ).toBe(80);
  });

  it('gives the suspended cymbal its bell', () => {
    const cymbal = percussionMapFor({ sound: 'suspended-cymbal' });
    expect(
      resolveUnpitched({ notehead: NoteheadShape.Diamond, pitch: { midiNumber: 71 } }, cymbal),
    ).toBe(53);
    expect(kitPiecesFor({ sound: 'suspended-cymbal' }).map((p) => p.unpitched)).toEqual([57, 53]);
  });
});

describe('the two wood blocks', () => {
  const blocks = kitPiecesFor({ sound: 'wood-block' });

  it('writes the high block on the top line and the low one on the bottom', () => {
    expect(blocks.map((p) => [p.unpitched, p.staffPosition])).toEqual([
      [77, 69],
      [76, 72],
    ]);
    expect(isDrumKit(blocks)).toBe(false);
  });

  it('reads the letters as the lines’ note names: C the top line, A the bottom', () => {
    expect(kitPieceForKey(blocks, 'c')?.unpitched).toBe(76);
    expect(kitPieceForKey(blocks, 'a')?.unpitched).toBe(77);
    expect(kitPieceForKey(blocks, 'g')?.unpitched).toBe(76); // any other: the high block
  });

  it('steps between them with ↑/↓', () => {
    expect(adjacentKitPiece(blocks, 76, 'down')?.unpitched).toBe(77);
    expect(adjacentKitPiece(blocks, 77, 'up')?.unpitched).toBe(76);
  });

  it('plays each block from where it is written', () => {
    const map = percussionMapFor({ sound: 'wood-block' });
    expect(resolveUnpitched({ pitch: { midiNumber: 72 } }, map)).toBe(76);
    expect(resolveUnpitched({ pitch: { midiNumber: 69 } }, map)).toBe(77);
  });
});
