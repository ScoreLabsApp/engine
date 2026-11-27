import { describe, expect, it } from 'vitest';

import { InstrumentFamily } from '../../models/types';
import type { OrchestraSection } from '../../src/components/Conductor/orchestraMapping';
import {
  SectionPlacement,
  footprint,
  instrumentKind,
  layoutOrchestra,
} from '../../src/components/Conductor/stage3d/layout';

function section(
  name: string,
  family: InstrumentFamily,
  xPercent: number,
  yPercent: number,
  instrumentKey?: string,
): OrchestraSection {
  return {
    id: name,
    name,
    family,
    instrumentKey,
    partIndices: [0],
    xPercent,
    yPercent,
    color: '#fff',
    iconType: 'general',
  };
}

describe('instrumentKind', () => {
  it('tells instruments that share a 2D icon apart', () => {
    expect(instrumentKind({ name: 'Horn in F', family: InstrumentFamily.Brass })).toBe('horn');
    expect(instrumentKind({ name: 'Tuba', family: InstrumentFamily.Brass })).toBe('tuba');
    expect(instrumentKind({ name: 'English Horn', family: InstrumentFamily.Woodwind })).toBe(
      'oboe',
    );
    expect(instrumentKind({ name: 'Violoncello', family: InstrumentFamily.String })).toBe('cello');
    expect(instrumentKind({ name: 'Contrabass', family: InstrumentFamily.String })).toBe('bass');
  });

  it("falls back to the score's instrument when the part name says nothing", () => {
    const kinds = consort.map((s) => instrumentKind(s));
    expect(kinds).toEqual(['recorder', 'recorder', 'cello', 'cello', 'cello']);
  });

  it("trusts the score's instrument over a part name it cannot read", () => {
    expect(
      instrumentKind({
        name: 'Violonchelo',
        family: InstrumentFamily.String,
        instrumentKey: 'cello',
      }),
    ).toBe('cello');
    expect(instrumentKind({ name: 'Violonchelo', family: InstrumentFamily.String })).toBe('cello');
  });

  it('gives a harpsichord a keyboard, not a harp', () => {
    expect(
      instrumentKind({
        name: 'Clavicémbalo',
        family: InstrumentFamily.Keyboard,
        instrumentKey: 'harpsichord',
      }),
    ).toBe('keys');
    expect(instrumentKind({ name: 'Arpa', family: InstrumentFamily.String })).toBe('harp');
  });

  it('reads accented part names', () => {
    expect(instrumentKind({ name: 'Violín', family: InstrumentFamily.String })).toBe('violin');
  });

  it('does not hand the flutes a lute', () => {
    expect(instrumentKind({ name: 'Flute', family: InstrumentFamily.Woodwind })).toBe('flute');
    expect(instrumentKind({ name: 'Lute', family: InstrumentFamily.String })).toBe('guitar');
  });

  it('only makes an "Alto" a viola when it is a string part', () => {
    expect(instrumentKind({ name: 'Alto', family: InstrumentFamily.Voice })).toBe('voice');
    expect(instrumentKind({ name: 'Alto', family: InstrumentFamily.String })).toBe('viola');
  });
});

// A baroque consort as the 2D map places it: both recorders on one spot, both gambas on
// another (their instrument is the default piano), the continuo where the first violins sit.
const consort = [
  section('Recorder I', InstrumentFamily.Woodwind, 38, 52, 'recorder'),
  section('Recorder II', InstrumentFamily.Woodwind, 38, 52, 'recorder'),
  section('Gamba I', InstrumentFamily.Keyboard, 12, 55, 'piano'),
  section('Gamba II', InstrumentFamily.Keyboard, 12, 55, 'piano'),
  section('Continuo', InstrumentFamily.String, 20, 75, 'cello'),
];

/** Every player's footprint, as a circle on the floor. */
function footprints(placed: SectionPlacement[]) {
  return placed.flatMap((s) =>
    s.players.map((p) => {
      const { radius, reach } = footprint(s.kind);
      return {
        section: s.id,
        x: p.x + Math.sin(p.yaw) * reach,
        z: p.z + Math.cos(p.yaw) * reach,
        radius,
      };
    }),
  );
}

function expectNoCollisions(placed: SectionPlacement[]) {
  const feet = footprints(placed);

  for (let i = 0; i < feet.length; i++) {
    for (let j = i + 1; j < feet.length; j++) {
      if (feet[i].section === feet[j].section) continue;
      const d = Math.hypot(feet[i].x - feet[j].x, feet[i].z - feet[j].z);
      expect(d, `${feet[i].section} / ${feet[j].section}`).toBeGreaterThanOrEqual(
        feet[i].radius + feet[j].radius - 1e-6,
      );
    }
  }
}

describe('layoutOrchestra', () => {
  it('keeps the instruments of a consort clear of each other', () => {
    expectNoCollisions(layoutOrchestra(consort));
  });

  it('keeps a hand-placed section where it was put and seats the rest around it', () => {
    const withIds = consort.map((sec) => ({ ...sec, partId: sec.id }));
    // Drop the continuo right on top of the recorders' automatic spot.
    const auto = layoutOrchestra(withIds);
    const recorders = auto.find((s) => s.id === 'Recorder I');
    const seat = { x: recorders?.x ?? 0, z: recorders?.z ?? -5 };

    const placed = layoutOrchestra(withIds, { Continuo: seat });

    const continuo = placed.find((s) => s.id === 'Continuo');
    expect(continuo).toMatchObject({ x: seat.x, z: seat.z, pinned: true });
    expect(placed.filter((s) => s.pinned)).toHaveLength(1);
    expectNoCollisions(placed);
  });

  it('keeps two grand pianos and their neighbours clear of each other', () => {
    expectNoCollisions(
      layoutOrchestra([
        section('Piano I', InstrumentFamily.Keyboard, 12, 55),
        section('Piano II', InstrumentFamily.Keyboard, 12, 55),
        section('Violin', InstrumentFamily.String, 20, 75),
        section('Timpani', InstrumentFamily.Percussion, 18, 22),
      ]),
    );
  });

  const orchestra = [
    section('Violin I', InstrumentFamily.String, 20, 75),
    section('Violin II', InstrumentFamily.String, 35, 70),
    section('Viola', InstrumentFamily.String, 55, 65),
    section('Violoncello', InstrumentFamily.String, 65, 70),
    section('Contrabass', InstrumentFamily.String, 85, 65),
    section('Flute 1', InstrumentFamily.Woodwind, 38, 52),
    section('Flute 2', InstrumentFamily.Woodwind, 38, 52),
    section('Trumpet', InstrumentFamily.Brass, 60, 35),
    section('Timpani', InstrumentFamily.Percussion, 18, 22),
  ];

  it('separates sections that share a spot on the 2D map', () => {
    const placed = layoutOrchestra(orchestra);

    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const d = Math.hypot(placed[i].x - placed[j].x, placed[i].z - placed[j].z);
        expect(d).toBeGreaterThan((placed[i].radius + placed[j].radius) * 0.9);
      }
    }
  });

  it('keeps everyone in front of the podium, facing it', () => {
    for (const s of layoutOrchestra(orchestra)) {
      for (const p of s.players) {
        expect(p.z).toBeLessThan(0);
        // Facing direction (sin yaw, cos yaw) points back at the origin.
        const fx = Math.sin(p.yaw);
        const fz = Math.cos(p.yaw);
        expect(fx * -p.x + fz * -p.z).toBeGreaterThan(0);
      }
    }
  });

  it('seats string desks in an orchestra but a single player in chamber music', () => {
    const big = layoutOrchestra(orchestra);
    expect(big.find((s) => s.id === 'Violin I')?.players.length).toBeGreaterThan(1);
    const quartet = layoutOrchestra(orchestra.slice(0, 4));
    expect(quartet.every((s) => s.players.length === 1)).toBe(true);
  });

  it('puts the back rows on risers', () => {
    const placed = layoutOrchestra(orchestra);
    const timpani = placed.find((s) => s.id === 'Timpani');
    const violins = placed.find((s) => s.id === 'Violin I');
    expect(timpani?.elevation).toBeGreaterThan(violins?.elevation ?? 0);
  });
});
