import type { StagePosition } from '../../../../models';
import { InstrumentFamily } from '../../../../models/types';
import type { OrchestraSection } from '../orchestraMapping';

/** The 3D model a section gets; finer than the 2D icon (a horn and a tuba share an icon). */
export type InstrumentKind =
  | 'violin'
  | 'viola'
  | 'cello'
  | 'bass'
  | 'harp'
  | 'guitar'
  | 'flute'
  | 'recorder'
  | 'piccolo'
  | 'oboe'
  | 'clarinet'
  | 'bassoon'
  | 'saxophone'
  | 'trumpet'
  | 'horn'
  | 'trombone'
  | 'tuba'
  | 'timpani'
  | 'drums'
  | 'mallets'
  | 'piano'
  | 'keys'
  | 'voice';

/** The instrument a piece of text names ("Violoncello", "Recorder II", "cello"), if any. */
function kindFromText(text: string, family: InstrumentFamily): InstrumentKind | null {
  // Accents dropped on both sides: "Violín", "Clavicémbalo", "Flûte" match plain spellings.
  const plain = (t: string) =>
    t
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  const n = plain(text);
  const has = (...words: string[]) => words.some((w) => n.includes(plain(w)));

  // Keyboards first: "harpsichord" contains "harp".
  if (has('organ', 'orgue', 'orgel', 'organo', 'harpsichord', 'clavecin', 'cembalo', 'clave '))
    return 'keys';
  if (has('synth', 'keyboard', 'teclado', 'teclat')) return 'keys';
  if (has('harp', 'arpa', 'harfe')) return 'harp';
  if (has('piccolo', 'flautí')) return 'piccolo';
  if (has('recorder', 'flauta dulce', 'flauta de bec', 'blockflöte', 'flûte à bec'))
    return 'recorder';
  if (has('flute', 'flauta', 'flöte', 'flûte')) return 'flute';
  // Whole words only: "flute" contains "lute".
  if (/\b(guitar|guitarra|gitarre|guitare|lute|mandolin|ukulele|banjo)\b/.test(n)) return 'guitar';
  if (has('oboe', 'english horn', 'cor anglais', 'hautbois')) return 'oboe';
  if (has('clarinet', 'clarinete', 'klarinette', 'clarinette')) return 'clarinet';
  if (has('bassoon', 'fagot', 'fagott', 'basson')) return 'bassoon';
  if (has('sax')) return 'saxophone';
  if (has('trombone', 'posaune')) return 'trombone';
  if (has('tuba', 'euphonium')) return 'tuba';
  if (has('horn', 'trompa', 'cor ', 'corno')) return 'horn';
  if (has('trumpet', 'trompeta', 'trompete', 'trompette', 'cornet', 'flugel')) return 'trumpet';
  if (has('xylo', 'marimba', 'vibra', 'glock', 'celesta', 'bells')) return 'mallets';
  if (has('timp', 'pauke', 'timbal')) return 'timpani';
  // Viols are held between the knees like a cello, "viola da gamba" included.
  // "Violonchelo" (es) and "violoncel" (ca) contain "violon", so cellos come before violins.
  if (has('cello', 'violoncel', 'chelo', 'gamba', 'viol ', 'viole')) return 'cello';
  if (has('contrabass', 'double bass', 'contrabajo', 'kontrabass', 'contrebasse', 'violone'))
    return 'bass';
  // "Alto" is also a voice part; only strings get a viola.
  if (has('viola', 'bratsche') || (has('alto') && family === InstrumentFamily.String))
    return 'viola';
  if (has('violin', 'violí', 'violín', 'violine', 'violon')) return 'violin';
  if (has('piano', 'klavier')) return 'piano';
  if (family === InstrumentFamily.String && has('bass', 'bajo', 'baix', 'basse')) return 'bass';
  return null;
}

/** The instrument a new part gets when nobody picked one; it says nothing about the part. */
const DEFAULT_INSTRUMENT_KEY = 'piano';

/**
 * The model a section gets: the score's instrument when it names one (a "Violonchelo" part
 * whose instrument is a cello plays a cello), else what the part name says, else a typical
 * instrument of the family. The default piano doesn't count as naming one, because imported
 * scores often leave parts on it: a "Gamba" part that sounds as piano still gets a viol.
 */
export function instrumentKind(
  section: Pick<OrchestraSection, 'name' | 'family' | 'instrumentKey'>,
): InstrumentKind {
  const key = section.instrumentKey?.toLowerCase();
  const byInstrument =
    key && key !== DEFAULT_INSTRUMENT_KEY
      ? kindFromText(key.replace(/[_-]/g, ' '), section.family)
      : null;
  if (byInstrument) return byInstrument;
  const byName = kindFromText(section.name, section.family);
  if (byName) return byName;
  if (key === DEFAULT_INSTRUMENT_KEY) return 'piano';

  switch (section.family) {
    case InstrumentFamily.String:
      return 'violin';
    case InstrumentFamily.Woodwind:
      return 'clarinet';
    case InstrumentFamily.Brass:
      return 'trumpet';
    case InstrumentFamily.Percussion:
      // Kits, snare, cymbals, hand percussion: a drum kit reads better than more kettles.
      return 'drums';
    case InstrumentFamily.Keyboard:
      return 'piano';
    case InstrumentFamily.Synth:
      return 'keys';
    case InstrumentFamily.Voice:
      return 'voice';
    default:
      return 'piano';
  }
}

export interface PlayerSeat {
  x: number;
  z: number;
  elevation: number;
  /** Rotation about Y; 0 faces +Z (towards the podium). */
  yaw: number;
}

export interface SectionPlacement {
  id: string;
  kind: InstrumentKind;
  x: number;
  z: number;
  elevation: number;
  /** Footprint radius, for the floor glow and click target. */
  radius: number;
  /** Placed by hand (a saved seat or a drag in progress) rather than automatically. */
  pinned: boolean;
  players: PlayerSeat[];
}

/** Riser steps, by distance from the podium: [from radius, height]. */
export const RISERS: ReadonlyArray<readonly [number, number]> = [
  [6.6, 0.3],
  [8.4, 0.6],
];

export function riserHeight(radius: number): number {
  let h = 0;
  for (const [from, height] of RISERS) if (radius >= from) h = height;
  return h;
}

const STRING_KINDS: ReadonlySet<InstrumentKind> = new Set(['violin', 'viola', 'cello', 'bass']);

function playerCount(kind: InstrumentKind, chamber: boolean, crowded: boolean): number {
  if (chamber || !STRING_KINDS.has(kind)) return 1;
  if (crowded) return 2;
  if (kind === 'violin') return 4;
  if (kind === 'bass') return 2;
  return 3;
}

interface Footprint {
  /** Radius of the floor a player and their instrument cover. */
  radius: number;
  /** How far in front of the chair the middle of that area is (a piano reaches a long way). */
  reach: number;
}

/** Measured from the models in instruments.ts: chair back to the far end of the instrument. */
export function footprint(kind: InstrumentKind): Footprint {
  switch (kind) {
    case 'piano':
      return { radius: 1.6, reach: 1.24 };
    case 'timpani':
      return { radius: 1.1, reach: 0.4 };
    case 'drums':
      return { radius: 0.88, reach: 0.4 };
    case 'mallets':
      return { radius: 0.78, reach: 0.3 };
    case 'keys':
      return { radius: 0.68, reach: 0.2 };
    case 'trombone':
      return { radius: 0.7, reach: 0.4 };
    case 'harp':
    case 'bass':
    case 'tuba':
      return { radius: 0.58, reach: 0.18 };
    default:
      // Chair, player and music stand.
      return { radius: 0.52, reach: 0.23 };
  }
}

/** A footprint's centre and how its player faces. */
interface Spot {
  x: number;
  z: number;
}

/** Players face the podium; a pianist sits side-on so the piano runs across the stage. */
function facing(kind: InstrumentKind, at: Spot): number {
  if (kind === 'piano') return at.x <= 0 ? Math.PI / 2 : -Math.PI / 2;
  return Math.atan2(-at.x, -at.z);
}

/**
 * Turns the 2D stage map (percent across, percent towards the podium) into seats on a real
 * stage: an arc around the podium at the origin, with the back rows on risers. Every player
 * takes up their instrument's footprint, and sections that would overlap (two flute parts share
 * a spot in the 2D map) are pushed apart until none do.
 */
export function layoutOrchestra(
  sections: OrchestraSection[],
  /** Seats arranged by hand, by part id. Those sections stay put; the rest make room. */
  pinned: Record<string, StagePosition> = {},
): SectionPlacement[] {
  const chamber = sections.length <= 6;
  const crowded = sections.length > 12;
  const minR = chamber ? 3.2 : 3.6;
  const depth = chamber ? 4 : 8;

  const placed = sections.map((sec) => {
    const kind = instrumentKind(sec);
    const theta = ((sec.xPercent - 50) / 50) * (chamber ? 0.85 : 1.25);
    const r = minR + ((100 - sec.yPercent) / 100) * depth;
    const count = playerCount(kind, chamber, crowded);
    const foot = footprint(kind);
    const perRow = count >= 2 ? 2 : 1;
    const rows = Math.ceil(count / perRow);
    // Footprint centres relative to the section centre: `across` along the arc, `out` away
    // from the podium. Desk partners sit a little closer than two full footprints.
    const offsets = Array.from({ length: count }, (_, k) => ({
      across: perRow === 1 ? 0 : ((k % perRow) - 0.5) * foot.radius * 1.75,
      out: (Math.floor(k / perRow) - (rows - 1) / 2) * foot.radius * 2,
    }));
    const radius = Math.max(...offsets.map((o) => Math.hypot(o.across, o.out))) + foot.radius;
    const seat = sec.partId ? pinned[sec.partId] : undefined;
    return {
      sec,
      kind,
      foot,
      offsets,
      x: seat ? seat.x : r * Math.sin(theta),
      z: seat ? seat.z : -r * Math.cos(theta),
      radius,
      pinned: !!seat,
    };
  });

  // Push overlapping sections apart; ties are broken sideways so identical spots still separate.
  for (let iter = 0; iter < 80; iter++) {
    let moved = false;

    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i];
        const b = placed[j];
        // Two hand-placed sections stay where they were put, even touching.
        if (a.pinned && b.pinned) continue;
        let dx = b.x - a.x;
        let dz = b.z - a.z;
        let dist = Math.hypot(dx, dz);
        const need = a.radius + b.radius + 0.1;
        if (dist >= need) continue;
        if (dist < 1e-4) {
          // Split along the arc, by order, so the left part stays on the left.
          dx = -a.z;
          dz = a.x;
          dist = Math.hypot(dx, dz) || 1;
        }
        dx /= dist;
        dz /= dist;
        // A hand-placed section doesn't budge; whoever it lands next to moves the whole way.
        const overlap = need - Math.min(dist, need) + 0.01;
        const aShare = a.pinned ? 0 : b.pinned ? 1 : 0.5;
        a.x -= dx * overlap * aShare;
        a.z -= dz * overlap * aShare;
        b.x += dx * overlap * (1 - aShare);
        b.z += dz * overlap * (1 - aShare);
        moved = true;
      }
    }
    // Nobody stands on the podium or behind the conductor.
    for (const p of placed) {
      if (p.pinned) continue;
      const r = Math.hypot(p.x, p.z);
      const least = minR + p.radius * 0.5;

      if (r < least) {
        const k = least / Math.max(r, 1e-4);
        p.x *= k;
        p.z *= k;
      }
      if (p.z > -1) p.z = -1;
    }
    if (!moved) break;
  }

  return placed.map((p) => {
    const r = Math.hypot(p.x, p.z);
    // Unit vectors: out from the podium, and along the arc.
    const ox = p.x / r;
    const oz = p.z / r;
    const tx = -oz;
    const tz = ox;

    const players: PlayerSeat[] = p.offsets.map(({ across, out }) => {
      const centre = { x: p.x + tx * across + ox * out, z: p.z + tz * across + oz * out };
      const yaw = facing(p.kind, centre);
      // The chair sits behind the footprint's centre, by the instrument's reach.
      const x = centre.x - Math.sin(yaw) * p.foot.reach;
      const z = centre.z - Math.cos(yaw) * p.foot.reach;
      return { x, z, elevation: riserHeight(Math.hypot(centre.x, centre.z)), yaw };
    });

    return {
      id: p.sec.id,
      kind: p.kind,
      x: p.x,
      z: p.z,
      elevation: riserHeight(r),
      radius: p.radius,
      pinned: p.pinned,
      players,
    };
  });
}
