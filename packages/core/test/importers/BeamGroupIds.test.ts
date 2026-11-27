import { DOMParser } from '@xmldom/xmldom';
import { describe, expect, it } from 'vitest';

import { MusicXMLParser } from '../../src/importers/MusicXMLParser';

/**
 * Beam-group ids have to be unique between parts.
 *
 * A group is identified by this number alone, and the renderer reads one id appearing on more
 * than one staff as a *cross-staff* beam — which is a real thing inside a piano part. So the
 * counter restarting at each part is not a cosmetic problem: every part reused 1, 2, 3…, and a
 * four-part score came out with hundreds of collisions, each drawn as a single beam stretched
 * between two staves. A page of that is unreadable, and nothing caught it because every
 * fixture with beams in the unit suite has one part.
 */
describe('beam group ids', () => {
  const parser = new MusicXMLParser(new DOMParser() as unknown as typeof DOMParser);

  /** Two parts, each with beamed quavers — the smallest score that can show the collision. */
  const twoParts = `<?xml version="1.0" encoding="UTF-8"?>
    <score-partwise version="4.0">
      <part-list>
        <score-part id="P1"><part-name>One</part-name></score-part>
        <score-part id="P2"><part-name>Two</part-name></score-part>
      </part-list>
      ${['P1', 'P2']
        .map(
          (id) => `<part id="${id}">
        <measure number="1">
          <attributes>
            <divisions>2</divisions>
            <key><fifths>0</fifths></key>
            <time><beats>4</beats><beat-type>4</beat-type></time>
            <clef><sign>G</sign><line>2</line></clef>
          </attributes>
          ${[0, 1, 2, 3]
            .map(
              (i) => `<note>
            <pitch><step>C</step><octave>5</octave></pitch>
            <duration>1</duration>
            <type>eighth</type>
            <beam number="1">${i === 0 ? 'begin' : i === 3 ? 'end' : 'continue'}</beam>
          </note>`,
            )
            .join('')}
        </measure>
      </part>`,
        )
        .join('')}
    </score-partwise>`;

  /** Every beam-group id used anywhere in a part. */
  const idsOf = (part: {
    staves: { measures: { voices?: { notes: { beamGroup?: number }[] }[][] }[] }[];
  }) => {
    const ids = new Set<number>();

    for (const staff of part.staves)
      for (const measure of staff.measures)
        for (const voice of measure.voices ?? [])
          for (const noteSet of voice)
            for (const note of noteSet.notes)
              if (note.beamGroup !== undefined && note.beamGroup !== -1) ids.add(note.beamGroup);

    return ids;
  };

  it('never gives two parts the same id', () => {
    const score = parser.parse(twoParts);
    const [first, second] = score.parts.map(idsOf);

    expect(first.size).toBeGreaterThan(0);
    expect(second.size).toBeGreaterThan(0);

    const shared = [...first].filter((id) => second.has(id));
    expect(shared, `parts share beam ids: ${shared.join(', ')}`).toEqual([]);
  });

  it('keeps counting upward instead of restarting at each part', () => {
    const score = parser.parse(twoParts);
    const [first, second] = score.parts.map(idsOf);

    // The second part's ids all come after the first's, which is what "one counter for the
    // score" means and what makes the guarantee above hold however many parts there are.
    expect(Math.min(...second)).toBeGreaterThan(Math.max(...first));
  });
});
