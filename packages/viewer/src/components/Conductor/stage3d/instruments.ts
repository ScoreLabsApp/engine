import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

import { Figure, Segment } from './figures';
import type { InstrumentKind } from './layout';
import type { StageMaterials } from './materials';

/** Geometry made once per scene and shared by every copy of an instrument. */
export class GeometryCache {
  private readonly map = new Map<string, THREE.BufferGeometry>();

  get<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
    let g = this.map.get(key);

    if (!g) {
      g = make();
      this.map.set(key, g);
    }
    return g as T;
  }

  dispose(): void {
    this.map.forEach((g) => g.dispose());
    this.map.clear();
  }
}

export interface InstrumentContext {
  mats: StageMaterials;
  geo: GeometryCache;
  fig: Figure;
  /** Per-player offset in radians, so a section doesn't bow in lockstep. */
  phase: number;
}

export interface PlayedInstrument {
  /**
   * `energy` is how hard the section is playing right now (0–1, smoothed); `hold` is whether
   * the instrument is up, which stays raised through short rests. `bow` is where a string
   * player's bow is on the string, -1 (frog) to +1 (tip), following the notes (see `bowing.ts`);
   * without it the bow just saws while the section plays.
   */
  update(t: number, energy: number, hold: number, bow?: number): void;
}

/** Which seat a kind needs. */
export function figureSpec(kind: InstrumentKind): { seated: boolean; noStand: boolean } {
  switch (kind) {
    case 'bass':
    case 'timpani':
    case 'mallets':
    case 'voice':
      return { seated: false, noStand: kind !== 'voice' };
    case 'drums':
    case 'piano':
    case 'harp':
      return { seated: true, noStand: true };
    default:
      return { seated: true, noStand: false };
  }
}

// ---------------------------------------------------------------------------------------------
// Helpers

function mesh(geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.castShadow = true;
  return m;
}

/** A tube standing on its base at y = 0, `len` tall. */
function tubeGeo(geo: GeometryCache, len: number, r0: number, r1: number, seg = 12) {
  return geo.get(`tube:${len}:${r0}:${r1}:${seg}`, () => {
    const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, false);
    g.translate(0, len / 2, 0);
    return g;
  });
}

/** An open flared bell: narrow at y = 0, `mouth` wide at y = len. */
function bellGeo(geo: GeometryCache, len: number, throat: number, mouth: number) {
  return geo.get(`bell:${len}:${throat}:${mouth}`, () => {
    const pts: THREE.Vector2[] = [];

    for (let i = 0; i <= 12; i++) {
      const s = i / 12;
      // Exponential-ish flare, the shape that makes brass read as brass.
      pts.push(new THREE.Vector2(throat + (mouth - throat) * Math.pow(s, 3.2), s * len));
    }

    const g = new THREE.LatheGeometry(pts, 24);
    return g;
  });
}

function boxGeo(geo: GeometryCache, w: number, h: number, d: number) {
  return geo.get(`box:${w}:${h}:${d}`, () => new THREE.BoxGeometry(w, h, d));
}

const tmpM = new THREE.Matrix4();
const tmpX = new THREE.Vector3();
const tmpY = new THREE.Vector3();
const tmpZ = new THREE.Vector3();

interface Pose {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
}

/** A position plus an orientation whose local +Y points along `yDir`, with +Z near `zHint`. */
function pose(
  pos: [number, number, number],
  yDir: [number, number, number],
  zHint: [number, number, number],
): Pose {
  tmpY.set(...yDir).normalize();
  tmpZ.set(...zHint);
  tmpX.crossVectors(tmpY, tmpZ).normalize();
  tmpZ.crossVectors(tmpX, tmpY);
  tmpM.makeBasis(tmpX, tmpY, tmpZ);
  return {
    pos: new THREE.Vector3(...pos),
    quat: new THREE.Quaternion().setFromRotationMatrix(tmpM),
  };
}

function applyPose(obj: THREE.Object3D, rest: Pose, play: Pose, k: number): void {
  const s = k * k * (3 - 2 * k);
  obj.position.lerpVectors(rest.pos, play.pos, s);
  obj.quaternion.slerpQuaternions(rest.quat, play.quat, s);
}

const handTmp = new THREE.Vector3();

/** Where `anchor` is, in the figure's body space (where the arms are solved). */
function bodyPoint(fig: Figure, anchor: THREE.Object3D, out: THREE.Vector3): THREE.Vector3 {
  anchor.updateWorldMatrix(true, false);
  anchor.getWorldPosition(out);
  return fig.body.worldToLocal(out);
}

const RIGHT_POLE = new THREE.Vector3(-1, -0.5, -0.4);
const LEFT_POLE = new THREE.Vector3(1, -0.5, -0.4);

function reach(
  fig: Figure,
  left: THREE.Object3D | null,
  right: THREE.Object3D | null,
  leftPole = LEFT_POLE,
  rightPole = RIGHT_POLE,
): void {
  fig.body.updateWorldMatrix(true, false);
  if (left) fig.leftArm.solve(fig.leftShoulder, bodyPoint(fig, left, handTmp), leftPole);
  if (right) fig.rightArm.solve(fig.rightShoulder, bodyPoint(fig, right, handTmp), rightPole);
}

function anchor(parent: THREE.Object3D, x: number, y: number, z: number): THREE.Object3D {
  const a = new THREE.Object3D();
  a.position.set(x, y, z);
  parent.add(a);
  return a;
}

/** A gentle, playing-driven sway of the upper body. */
function sway(fig: Figure, t: number, phase: number, energy: number, amount = 1): void {
  const breathe = Math.sin(t * 1.6 + phase) * 0.006;
  fig.body.rotation.z = Math.sin(t * 1.1 + phase) * 0.035 * energy * amount;
  fig.body.rotation.x = Math.sin(t * 1.7 + phase * 1.3) * 0.03 * energy * amount + breathe;
}

// ---------------------------------------------------------------------------------------------
// Bowed and plucked strings

interface StringSpec {
  L: number;
  depth: number;
  lower: number;
  waist: number;
  upper: number;
  dark: boolean;
  endpin: number;
  guitar?: boolean;
}

const STRING_SPECS: Record<'violin' | 'viola' | 'cello' | 'bass' | 'guitar', StringSpec> = {
  violin: { L: 0.36, depth: 0.032, lower: 0.57, waist: 0.31, upper: 0.46, dark: false, endpin: 0 },
  viola: { L: 0.41, depth: 0.038, lower: 0.58, waist: 0.32, upper: 0.46, dark: false, endpin: 0 },
  cello: { L: 0.76, depth: 0.11, lower: 0.58, waist: 0.32, upper: 0.46, dark: false, endpin: 0.32 },
  bass: { L: 1.1, depth: 0.19, lower: 0.62, waist: 0.4, upper: 0.5, dark: true, endpin: 0.22 },
  guitar: {
    L: 0.49,
    depth: 0.09,
    lower: 0.78,
    waist: 0.52,
    upper: 0.6,
    dark: false,
    endpin: 0,
    guitar: true,
  },
};

function stringBodyGeo(geo: GeometryCache, kind: string, s: StringSpec) {
  return geo.get(`stringbody:${kind}`, () => {
    const { L } = s;
    const lw = (s.lower * L) / 2;
    const ww = (s.waist * L) / 2;
    const uw = (s.upper * L) / 2;
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.bezierCurveTo(lw * 1.05, 0, lw, 0.12 * L, lw, 0.26 * L);
    shape.bezierCurveTo(lw, 0.38 * L, ww, 0.4 * L, ww, 0.5 * L);
    shape.bezierCurveTo(ww, 0.6 * L, uw, 0.62 * L, uw, 0.74 * L);
    shape.bezierCurveTo(uw, 0.88 * L, uw * 0.8, L, 0, L);
    shape.bezierCurveTo(-uw * 0.8, L, -uw, 0.88 * L, -uw, 0.74 * L);
    shape.bezierCurveTo(-uw, 0.62 * L, -ww, 0.6 * L, -ww, 0.5 * L);
    shape.bezierCurveTo(-ww, 0.4 * L, -lw, 0.38 * L, -lw, 0.26 * L);
    shape.bezierCurveTo(-lw, 0.12 * L, -lw * 1.05, 0, 0, 0);
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: s.depth,
      bevelEnabled: true,
      bevelThickness: s.depth * 0.3,
      bevelSize: L * 0.012,
      bevelSegments: 3,
      curveSegments: 14,
    });
    g.translate(0, 0, -s.depth / 2);
    return g;
  });
}

interface StringParts {
  group: THREE.Group;
  /** Left hand on the fingerboard. */
  neckHand: THREE.Object3D;
  /** Where the bow crosses the strings (or the plucking hand sits). */
  contact: THREE.Vector3;
}

/** A string instrument standing on its tail at the origin, top plate facing +Z. */
function buildStringInstrument(
  ctx: InstrumentContext,
  kind: keyof typeof STRING_SPECS,
): StringParts {
  const { mats, geo } = ctx;
  const s = STRING_SPECS[kind];
  const L = s.L;
  const top = s.depth / 2 + s.depth * 0.3;
  const group = new THREE.Group();

  group.add(mesh(stringBodyGeo(geo, kind, s), s.dark ? mats.darkVarnish : mats.varnish));

  if (s.guitar) {
    const hole = mesh(
      geo.get('guitar:hole', () => new THREE.CircleGeometry(L * 0.09, 20)),
      mats.ebony,
    );
    hole.position.set(0, 0.62 * L, top + 0.001);
    group.add(hole);
    const board = mesh(boxGeo(geo, 0.11 * L, 1.15 * L, 0.02 * L), mats.ebony);
    board.position.set(0, 1.2 * L, top);
    group.add(board);
    const head = mesh(boxGeo(geo, 0.16 * L, 0.36 * L, 0.03 * L), mats.darkVarnish);
    head.position.set(0, 1.92 * L, top - 0.01);
    head.rotation.x = -0.25;
    group.add(head);
    const bridge = mesh(boxGeo(geo, 0.3 * L, 0.04 * L, 0.02 * L), mats.ebony);
    bridge.position.set(0, 0.25 * L, top + 0.005);
    group.add(bridge);
    return {
      group,
      neckHand: anchor(group, 0, 1.5 * L, top + 0.04),
      contact: new THREE.Vector3(0, 0.45 * L, top + 0.04),
    };
  }

  const board = mesh(boxGeo(geo, 0.1 * L, 0.75 * L, 0.025 * L), mats.ebony);
  board.position.set(0, 0.93 * L, top + 0.045 * L);
  board.rotation.x = 0.04;
  group.add(board);

  const neck = mesh(boxGeo(geo, 0.075 * L, 0.36 * L, 0.06 * L), mats.varnish);
  neck.position.set(0, 1.14 * L, top - 0.005 * L);
  group.add(neck);

  const pegbox = mesh(boxGeo(geo, 0.065 * L, 0.2 * L, 0.07 * L), mats.varnish);
  pegbox.position.set(0, 1.4 * L, top);
  pegbox.rotation.x = -0.2;
  group.add(pegbox);

  const scroll = mesh(
    geo.get('scroll', () => new THREE.SphereGeometry(1, 12, 10)),
    s.dark ? mats.darkVarnish : mats.varnish,
  );
  scroll.scale.set(0.045 * L, 0.06 * L, 0.06 * L);
  scroll.position.set(0, 1.52 * L, top - 0.01 * L);
  group.add(scroll);

  const bridge = mesh(boxGeo(geo, 0.12 * L, 0.012 * L, 0.09 * L), mats.maple);
  bridge.position.set(0, 0.42 * L, top + 0.045 * L);
  group.add(bridge);

  const tail = mesh(boxGeo(geo, 0.09 * L, 0.3 * L, 0.015 * L), mats.ebony);
  tail.position.set(0, 0.2 * L, top + 0.02 * L);
  group.add(tail);

  const strings = mesh(boxGeo(geo, 0.04 * L, 1.05 * L, 0.003 * L), mats.bowHair);
  strings.position.set(0, 0.85 * L, top + 0.075 * L);
  group.add(strings);

  if (s.endpin > 0) {
    const pin = mesh(tubeGeo(geo, s.endpin, 0.006, 0.01, 6), mats.silver);
    pin.rotation.x = Math.PI;
    group.add(pin);
  }

  return {
    group,
    neckHand: anchor(group, 0, 1.18 * L, top + 0.06 * L),
    contact: new THREE.Vector3(0, 0.36 * L, top + 0.09 * L),
  };
}

function buildBow(ctx: InstrumentContext, len: number, frogSide: 1 | -1) {
  const { mats, geo } = ctx;
  const bow = new THREE.Group();
  const stick = mesh(tubeGeo(geo, len, 0.005, 0.0035, 6), mats.darkVarnish);
  stick.rotation.z = frogSide > 0 ? Math.PI / 2 : -Math.PI / 2;
  stick.position.set((frogSide * len) / 2, 0, 0.018);
  bow.add(stick);
  const hair = mesh(boxGeo(geo, len * 0.94, 0.008, 0.002), mats.bowHair);
  bow.add(hair);
  const frog = mesh(boxGeo(geo, 0.045, 0.012, 0.028), mats.ebony);
  frog.position.set(frogSide * len * 0.44, 0, 0.01);
  bow.add(frog);
  return { bow, frog: anchor(bow, frogSide * len * 0.44, 0, 0.025) };
}

function bowed(
  ctx: InstrumentContext,
  kind: 'violin' | 'viola' | 'cello' | 'bass',
): PlayedInstrument {
  const { fig, phase } = ctx;
  const parts = buildStringInstrument(ctx, kind);
  const holder = new THREE.Group();
  holder.add(parts.group);
  const lift = fig.seated ? 0 : 0.42;
  const underChin = kind === 'violin' || kind === 'viola';

  let play: Pose;
  let rest: Pose;
  let frogSide: 1 | -1;
  let bowLen: number;

  if (underChin) {
    const scale = kind === 'viola' ? 1.04 : 1;
    play = pose([0.1, 1.12 + lift, 0.03], [0.55, -0.12, 1], [-0.55, 1, 0]);
    rest = pose([0.13, 0.6 + lift, 0.3], [0.05, 1, 0.3], [0, 0, 1]);
    parts.group.scale.setScalar(scale);
    frogSide = 1;
    bowLen = 0.74;
    fig.body.add(holder);
  } else if (kind === 'cello') {
    play = pose([0.03, 0.3, 0.38], [0.18, 1, -0.42], [0, 0.2, 1]);
    rest = play;
    frogSide = -1;
    bowLen = 0.72;
    fig.root.add(holder);
  } else {
    play = pose([0.18, 0.21, 0.36], [0.12, 1, -0.22], [-0.2, 0.1, 1]);
    rest = play;
    frogSide = -1;
    bowLen = 0.68;
    fig.root.add(holder);
  }

  const { bow, frog } = buildBow(ctx, bowLen, frogSide);
  parts.group.add(bow);
  const rightPole = underChin
    ? new THREE.Vector3(-1, -0.4, -0.5)
    : new THREE.Vector3(-1, -0.2, -0.3);
  const leftPole = underChin ? new THREE.Vector3(0.3, -1, 0) : new THREE.Vector3(1, -0.3, -0.4);
  const omega = Math.PI * 2 * (kind === 'bass' ? 0.6 : 0.85);

  return {
    update(t, energy, hold, bowPos) {
      applyPose(holder, rest, play, hold);
      // Frog side at -1, tip at +1: the bow slides the other way to bring that point to the string.
      const stroke =
        bowPos === undefined
          ? Math.sin(t * omega + phase) * bowLen * 0.3 * energy
          : frogSide * bowPos * bowLen * 0.4;
      bow.position.set(
        parts.contact.x + stroke,
        parts.contact.y,
        parts.contact.z + 0.05 * (1 - hold),
      );
      sway(fig, t, phase, energy, underChin ? 1.2 : 0.8);
      reach(fig, parts.neckHand, frog, leftPole, rightPole);
    },
  };
}

function guitar(ctx: InstrumentContext): PlayedInstrument {
  const { fig, phase } = ctx;
  const parts = buildStringInstrument(ctx, 'guitar');
  const holder = new THREE.Group();
  holder.add(parts.group);
  fig.body.add(holder);
  const play = pose([-0.2, 0.6, 0.2], [1, 0.4, 0.05], [0, 0.15, 1]);
  const pluck = anchor(parts.group, 0, parts.contact.y, parts.contact.z);
  return {
    update(t, energy) {
      applyPose(holder, play, play, 1);
      pluck.position.y = parts.contact.y + Math.sin(t * 9 + phase) * 0.03 * energy;
      sway(fig, t, phase, energy);
      reach(fig, parts.neckHand, pluck);
    },
  };
}

function harp(ctx: InstrumentContext): PlayedInstrument {
  const { fig, mats, geo, phase } = ctx;
  const harpGroup = new THREE.Group();
  harpGroup.position.set(0.02, 0, 0.3);
  // The harp leans back onto the player's right shoulder.
  harpGroup.rotation.x = -0.18;
  fig.root.add(harpGroup);

  const base = mesh(boxGeo(geo, 0.32, 0.12, 0.42), mats.varnish);
  base.position.set(0, 0.06, 0);
  harpGroup.add(base);
  const column = mesh(tubeGeo(geo, 1.62, 0.04, 0.035), mats.varnish);
  column.position.set(0, 0.1, 0.2);
  harpGroup.add(column);
  const crown = mesh(
    geo.get('harp:crown', () => new THREE.SphereGeometry(0.07, 12, 8)),
    mats.brass,
  );
  crown.position.set(0, 1.75, 0.2);
  harpGroup.add(crown);

  const soundboard = mesh(tubeGeo(geo, 1.5, 0.13, 0.05, 4), mats.varnish);
  soundboard.position.set(0, 0.12, -0.17);
  soundboard.rotation.x = 0.28;
  harpGroup.add(soundboard);

  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 1.72, 0.2),
    new THREE.Vector3(0, 1.62, 0.05),
    new THREE.Vector3(0, 1.72, -0.15),
    new THREE.Vector3(0, 1.58, -0.38),
  ]);
  const neck = mesh(
    geo.get('harp:neck', () => new THREE.TubeGeometry(neckCurve, 24, 0.035, 8, false)),
    mats.varnish,
  );
  harpGroup.add(neck);

  const strings = new THREE.Mesh(
    geo.get('harp:strings', () => {
      const shape = new THREE.Shape();
      shape.moveTo(0.18, 0.2);
      shape.lineTo(0.18, 1.62);
      shape.lineTo(-0.36, 1.55);
      shape.lineTo(-0.18, 0.3);
      const g = new THREE.ShapeGeometry(shape);
      g.rotateY(Math.PI / 2);
      return g;
    }),
    new THREE.MeshBasicMaterial({
      color: '#f2e6c9',
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  harpGroup.add(strings);

  const leftHand = anchor(harpGroup, 0.02, 1.0, -0.02);
  const rightHand = anchor(harpGroup, -0.02, 0.95, 0.05);
  return {
    update(t, energy) {
      leftHand.position.y = 1.05 + Math.sin(t * 2.3 + phase) * 0.15 * energy;
      rightHand.position.y = 0.9 + Math.sin(t * 2.7 + phase + 1) * 0.15 * energy;
      sway(fig, t, phase, energy);
      reach(
        fig,
        leftHand,
        rightHand,
        new THREE.Vector3(1, -0.5, 0.2),
        new THREE.Vector3(-1, -0.5, 0.2),
      );
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Woodwinds

interface WindSpec {
  len: number;
  r: number;
  bell: [number, number, number];
  mat: 'blackwood' | 'silver' | 'brass' | 'darkVarnish' | 'maple';
  hands: [number, number];
}

const WIND_SPECS: Record<
  'flute' | 'piccolo' | 'recorder' | 'oboe' | 'clarinet' | 'saxophone',
  WindSpec
> = {
  flute: { len: 0.67, r: 0.0095, bell: [0, 0, 0], mat: 'silver', hands: [0.2, 0.52] },
  piccolo: { len: 0.32, r: 0.008, bell: [0, 0, 0], mat: 'silver', hands: [0.12, 0.25] },
  // A wooden alto recorder: no keywork, a slight flare at the foot.
  recorder: { len: 0.47, r: 0.014, bell: [0.05, 0.016, 0.022], mat: 'maple', hands: [0.14, 0.32] },
  oboe: { len: 0.6, r: 0.011, bell: [0.07, 0.014, 0.03], mat: 'blackwood', hands: [0.2, 0.42] },
  clarinet: { len: 0.6, r: 0.013, bell: [0.09, 0.016, 0.04], mat: 'blackwood', hands: [0.2, 0.44] },
  saxophone: { len: 0.55, r: 0.022, bell: [0.16, 0.03, 0.075], mat: 'brass', hands: [0.18, 0.38] },
};

function woodwind(ctx: InstrumentContext, kind: keyof typeof WIND_SPECS): PlayedInstrument {
  const { fig, mats, geo, phase } = ctx;
  const s = WIND_SPECS[kind];
  const holder = new THREE.Group();
  const mat = mats[s.mat];
  const body = mesh(tubeGeo(geo, s.len, s.r, s.r * (kind === 'saxophone' ? 1.6 : 1)), mat);
  holder.add(body);
  if (s.bell[0] > 0) {
    const bell = mesh(bellGeo(geo, ...s.bell), mat);
    bell.position.y = s.len;
    if (kind === 'saxophone') {
      // The sax bell turns back up towards the player's face.
      bell.position.set(0, s.len + 0.03, 0.06);
      bell.rotation.x = Math.PI * 0.8;
    }
    holder.add(bell);
  }
  if (s.mat === 'silver' || s.mat === 'blackwood') {
    // Key work: a few rings that catch the light.
    const ring = geo.get(
      `ring:${s.r}`,
      () => new THREE.TorusGeometry(s.r * 1.25, s.r * 0.28, 4, 12),
    );

    for (let i = 1; i < 6; i++) {
      const r = mesh(ring, mats.silver);
      r.rotation.x = Math.PI / 2;
      r.position.y = (s.len * i) / 6;
      holder.add(r);
    }
  }
  fig.body.add(holder);

  const transverse = kind === 'flute' || kind === 'piccolo';
  const m = fig.mouthY;
  const play = transverse
    ? pose([0.09, m - 0.01, 0.1], [-1, -0.12, 0.22], [0, 1, 0.2])
    : kind === 'saxophone'
      ? pose([0, m - 0.02, 0.13], [0.05, -0.9, 0.35], [0, 0.3, 1])
      : pose([0, m - 0.02, 0.12], [0, -0.78, 0.62], [0, 0.6, 0.78]);
  const rest = transverse
    ? pose([0.25, 0.62, 0.32], [-1, 0, 0], [0, 1, 0])
    : pose([-0.12, 0.6 + s.len, 0.3], [0, -1, 0.08], [0, 0, 1]);

  // Left hand nearer the mouth on every woodwind; `hands` are metres along the tube.
  const upper = anchor(holder, 0, s.hands[0], 0);
  const lower = anchor(holder, 0, s.hands[1], 0);
  const leftPole = transverse ? new THREE.Vector3(0.4, -1, 0.3) : LEFT_POLE;
  const rightPole = transverse ? new THREE.Vector3(-0.6, -1, -0.2) : RIGHT_POLE;

  return {
    update(t, energy, hold) {
      applyPose(holder, rest, play, hold);
      holder.position.y += Math.sin(t * 2.2 + phase) * 0.008 * energy;
      sway(fig, t, phase, energy);
      reach(fig, upper, lower, leftPole, rightPole);
    },
  };
}

function bassoon(ctx: InstrumentContext): PlayedInstrument {
  const { fig, mats, geo, phase } = ctx;
  const holder = new THREE.Group();
  const len = 1.25;
  const tube = mesh(tubeGeo(geo, len, 0.03, 0.028), mats.darkVarnish);
  holder.add(tube);
  const boot = mesh(boxGeo(geo, 0.1, 0.12, 0.07), mats.darkVarnish);
  boot.position.set(0.02, 0.04, 0);
  holder.add(boot);
  const cap = mesh(
    geo.get('bassoon:cap', () => new THREE.TorusGeometry(0.03, 0.006, 4, 12)),
    mats.silver,
  );
  cap.rotation.x = Math.PI / 2;
  cap.position.y = len;
  holder.add(cap);
  fig.body.add(holder);
  // The bocal is a thin silver crook from the tube to the reed.
  const bocal = new Segment(tubeGeo(geo, 1, 1, 1, 6), mats.silver, 0.004);
  fig.body.add(bocal.mesh);
  const bocalRoot = anchor(holder, 0, len * 0.62, 0.03);
  const reed = new THREE.Vector3(0, fig.mouthY - 0.01, 0.12);
  const rootTmp = new THREE.Vector3();

  const play = pose([-0.2, 0.22, 0.24], [0.22, 1, -0.1], [0, 0, 1]);
  const rest = pose([-0.36, 0.05, 0.12], [0, 1, 0], [0, 0, 1]);
  const upper = anchor(holder, 0, len * 0.5, 0.03);
  const lower = anchor(holder, 0, len * 0.3, 0.03);
  return {
    update(t, energy, hold) {
      applyPose(holder, rest, play, hold);
      sway(fig, t, phase, energy);
      reach(fig, upper, lower);
      fig.body.updateWorldMatrix(true, false);
      bodyPoint(fig, bocalRoot, rootTmp);
      const mouth = rootTmp.clone().lerp(reed, hold);
      bocal.set(rootTmp, mouth);
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Brass

function trumpet(ctx: InstrumentContext): PlayedInstrument {
  const { fig, mats, geo, phase } = ctx;
  const holder = new THREE.Group();
  const pipe = mesh(tubeGeo(geo, 0.36, 0.006, 0.008, 8), mats.brass);
  holder.add(pipe);
  const bell = mesh(bellGeo(geo, 0.18, 0.009, 0.062), mats.brass);
  bell.position.y = 0.36;
  holder.add(bell);
  const loop = mesh(tubeGeo(geo, 0.3, 0.007, 0.007, 8), mats.brass);
  loop.position.set(0, 0.06, -0.05);
  holder.add(loop);
  for (let i = 0; i < 3; i++) {
    const valve = mesh(tubeGeo(geo, 0.1, 0.009, 0.009, 10), mats.brass);
    valve.position.set(0, 0.17 + i * 0.024, -0.075);
    valve.rotation.x = Math.PI / 2;
    holder.add(valve);
  }
  fig.body.add(holder);
  const m = fig.mouthY;
  const play = pose([0, m - 0.01, 0.12], [0, -0.1, 1], [0, 1, 0]);
  const rest = pose([-0.12, 0.62, 0.28], [0, 0.85, 0.5], [0, -0.5, 0.85]);
  const valves = anchor(holder, 0, 0.2, -0.03);
  const grip = anchor(holder, 0.01, 0.24, -0.08);
  return {
    update(t, energy, hold) {
      applyPose(holder, rest, play, hold);
      holder.rotation.x += Math.sin(t * 1.4 + phase) * 0.03 * energy;
      sway(fig, t, phase, energy, 0.6);
      reach(fig, grip, valves);
    },
  };
}

function horn(ctx: InstrumentContext): PlayedInstrument {
  const { fig, mats, geo, phase } = ctx;
  const holder = new THREE.Group();
  const coil = mesh(
    geo.get('horn:coil', () => new THREE.TorusGeometry(0.14, 0.011, 8, 32)),
    mats.brass,
  );
  holder.add(coil);
  const inner = mesh(
    geo.get('horn:inner', () => new THREE.TorusGeometry(0.1, 0.009, 8, 28)),
    mats.brass,
  );
  holder.add(inner);
  const bell = mesh(bellGeo(geo, 0.22, 0.02, 0.15), mats.brass);
  // Bell flares out to the player's right and back.
  bell.position.set(-0.12, -0.1, 0);
  bell.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(-0.8, -0.25, -0.55).normalize(),
  );
  holder.add(bell);
  fig.body.add(holder);
  const pipe = new Segment(tubeGeo(geo, 1, 1, 1, 6), mats.brass, 0.006);
  fig.body.add(pipe.mesh);
  const pipeRoot = anchor(holder, 0.04, 0.13, 0);
  const rootTmp = new THREE.Vector3();
  const mouth = new THREE.Vector3(0, fig.mouthY - 0.02, 0.11);

  const play = pose([-0.08, 1.0, 0.25], [0, 1, 0], [0.3, 0, 1]);
  const rest = pose([-0.06, 0.72, 0.3], [0, 0.8, -0.6], [0.3, 0.6, 0.8]);
  const valves = anchor(holder, 0.12, 0.05, 0.02);
  const inBell = anchor(holder, -0.2, -0.13, -0.08);
  return {
    update(t, energy, hold) {
      applyPose(holder, rest, play, hold);
      sway(fig, t, phase, energy, 0.6);
      reach(fig, valves, inBell);
      fig.body.updateWorldMatrix(true, false);
      bodyPoint(fig, pipeRoot, rootTmp);
      pipe.set(rootTmp, rootTmp.clone().lerp(mouth, hold));
    },
  };
}

function trombone(ctx: InstrumentContext): PlayedInstrument {
  const { fig, mats, geo, phase } = ctx;
  const holder = new THREE.Group();
  const inner = new THREE.Group();
  holder.add(inner);
  for (const x of [-0.03, 0.03]) {
    const t = mesh(tubeGeo(geo, 0.42, 0.006, 0.006, 8), mats.brass);
    t.position.set(x, 0.02, 0);
    inner.add(t);
  }

  const slide = new THREE.Group();

  for (const x of [-0.03, 0.03]) {
    const t = mesh(tubeGeo(geo, 0.5, 0.008, 0.008, 8), mats.brass);
    t.position.set(x, 0, 0);
    slide.add(t);
  }

  const crook = mesh(
    geo.get('trombone:crook', () => new THREE.TorusGeometry(0.03, 0.008, 6, 12, Math.PI)),
    mats.brass,
  );
  crook.position.y = 0.5;
  slide.add(crook);
  const brace = anchor(slide, -0.03, 0.06, 0);
  slide.position.y = 0.2;
  inner.add(slide);
  const bellPipe = mesh(tubeGeo(geo, 0.7, 0.008, 0.012, 8), mats.brass);
  bellPipe.position.set(0.09, -0.2, 0);
  inner.add(bellPipe);
  const bell = mesh(bellGeo(geo, 0.2, 0.013, 0.11), mats.brass);
  bell.position.set(0.09, 0.5, 0);
  inner.add(bell);
  fig.body.add(holder);

  const m = fig.mouthY;
  const play = pose([0, m - 0.01, 0.12], [0, -0.18, 1], [0, 1, 0.18]);
  const rest = pose([-0.3, 1.0, 0.32], [0, -1, 0.05], [0, 0, 1]);
  const grip = anchor(inner, 0.07, 0.12, 0);
  return {
    update(t, energy, hold) {
      applyPose(holder, rest, play, hold);
      slide.position.y = 0.2 + (0.5 + 0.5 * Math.sin(t * 2.6 + phase)) * 0.32 * energy;
      sway(fig, t, phase, energy, 0.6);
      reach(fig, grip, brace, LEFT_POLE, new THREE.Vector3(-1, -0.6, 0));
    },
  };
}

function tuba(ctx: InstrumentContext): PlayedInstrument {
  const { fig, mats, geo, phase } = ctx;
  const holder = new THREE.Group();
  const body = mesh(tubeGeo(geo, 0.62, 0.075, 0.1, 16), mats.brass);
  holder.add(body);
  const bell = mesh(bellGeo(geo, 0.28, 0.1, 0.25), mats.brass);
  bell.position.y = 0.62;
  holder.add(bell);
  const bow = mesh(
    geo.get('tuba:bow', () => new THREE.TorusGeometry(0.11, 0.035, 8, 20, Math.PI)),
    mats.brass,
  );
  bow.rotation.z = Math.PI;
  bow.position.set(0.11, 0, 0);
  holder.add(bow);
  const branch = mesh(tubeGeo(geo, 0.5, 0.05, 0.035, 12), mats.brass);
  branch.position.set(0.22, 0, 0);
  holder.add(branch);
  for (let i = 0; i < 4; i++) {
    const valve = mesh(tubeGeo(geo, 0.12, 0.014, 0.014, 10), mats.brass);
    valve.position.set(0.22, 0.3, -0.07 + i * 0.035);
    valve.rotation.z = Math.PI / 2;
    holder.add(valve);
  }
  fig.body.add(holder);
  const pipe = new Segment(tubeGeo(geo, 1, 1, 1, 6), mats.brass, 0.01);
  fig.body.add(pipe.mesh);
  const pipeRoot = anchor(holder, 0.18, 0.5, 0);
  const rootTmp = new THREE.Vector3();
  const mouth = new THREE.Vector3(0, fig.mouthY - 0.02, 0.1);

  const play = pose([-0.1, 0.56, 0.22], [-0.15, 1, -0.12], [0, 0, 1]);
  const rest = pose([-0.08, 0.5, 0.26], [-0.25, 1, 0.05], [0, 0, 1]);
  const valves = anchor(holder, 0.32, 0.33, 0);
  const side = anchor(holder, -0.05, 0.45, 0.08);
  return {
    update(t, energy, hold) {
      applyPose(holder, rest, play, hold);
      sway(fig, t, phase, energy, 0.5);
      reach(fig, valves, side);
      fig.body.updateWorldMatrix(true, false);
      bodyPoint(fig, pipeRoot, rootTmp);
      pipe.set(rootTmp, rootTmp.clone().lerp(mouth, hold));
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Percussion

function malletStick(ctx: InstrumentContext, parent: THREE.Object3D, felt: THREE.Material) {
  const { geo, mats } = ctx;
  const g = new THREE.Group();
  const stick = mesh(tubeGeo(geo, 0.34, 0.006, 0.005, 6), mats.maple);
  stick.rotation.x = Math.PI / 2;
  g.add(stick);
  const head = mesh(
    geo.get('mallet:head', () => new THREE.SphereGeometry(0.022, 10, 8)),
    felt,
  );
  head.position.z = 0.34;
  g.add(head);
  parent.add(g);
  return g;
}

function timpani(ctx: InstrumentContext): PlayedInstrument {
  const { fig, mats, geo, phase } = ctx;
  const drums: { x: number; z: number; r: number; h: number }[] = [
    { x: 0.62, z: 0.52, r: 0.36, h: 0.72 },
    { x: 0, z: 0.68, r: 0.33, h: 0.74 },
    { x: -0.62, z: 0.52, r: 0.3, h: 0.76 },
  ];

  for (const d of drums) {
    const kettle = mesh(
      geo.get(
        `timp:kettle:${d.r}`,
        () => new THREE.SphereGeometry(d.r, 28, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
      ),
      mats.copper,
    );
    kettle.position.set(d.x, d.h, d.z);
    kettle.scale.y = 0.85;
    fig.root.add(kettle);
    const head = new THREE.Mesh(
      geo.get(`timp:head:${d.r}`, () =>
        new THREE.CircleGeometry(d.r * 1.02, 28).rotateX(-Math.PI / 2),
      ),
      mats.drumHead,
    );
    head.position.set(d.x, d.h + 0.004, d.z);
    head.receiveShadow = true;
    fig.root.add(head);
    const rim = mesh(
      geo.get(`timp:rim:${d.r}`, () =>
        new THREE.TorusGeometry(d.r * 1.02, 0.012, 6, 28).rotateX(Math.PI / 2),
      ),
      mats.silver,
    );
    rim.position.set(d.x, d.h + 0.004, d.z);
    fig.root.add(rim);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.4;
      const leg = mesh(tubeGeo(geo, d.h * 0.7, 0.012, 0.012, 6), mats.standMetal);
      leg.position.set(d.x + Math.cos(a) * d.r * 0.55, 0, d.z + Math.sin(a) * d.r * 0.55);
      fig.root.add(leg);
    }
  }

  const leftHand = anchor(fig.root, 0, 0, 0);
  const rightHand = anchor(fig.root, 0, 0, 0);
  const leftMallet = malletStick(ctx, leftHand, mats.ivory);
  const rightMallet = malletStick(ctx, rightHand, mats.ivory);
  const omega = Math.PI * 3;
  return {
    update(t, energy) {
      // Which drum each hand is over drifts slowly, so the timpanist moves around the set.
      const drift = Math.sin(t * 0.4 + phase) * 0.5 + 0.5;
      const ld = drift > 0.5 ? drums[1] : drums[0];
      const rd = drift > 0.5 ? drums[2] : drums[1];
      const lh = Math.abs(Math.sin(t * omega + phase)) * 0.18 * energy + 0.12 * (1 - energy) + 0.06;
      const rh =
        Math.abs(Math.sin(t * omega + phase + Math.PI / 2)) * 0.18 * energy +
        0.12 * (1 - energy) +
        0.06;
      leftHand.position.set(ld.x * 0.5 + 0.12, ld.h + lh + 0.03, ld.z - 0.3);
      rightHand.position.set(rd.x * 0.5 - 0.12, rd.h + rh + 0.03, rd.z - 0.3);
      // Mallets point down at the head; they dip as the hand drops.
      leftMallet.rotation.x = 0.35 + (0.18 - lh) * 1.5;
      rightMallet.rotation.x = 0.35 + (0.18 - rh) * 1.5;
      sway(fig, t, phase, energy, 0.6);
      reach(
        fig,
        leftHand,
        rightHand,
        new THREE.Vector3(1, -0.4, -0.6),
        new THREE.Vector3(-1, -0.4, -0.6),
      );
    },
  };
}

function drums(ctx: InstrumentContext): PlayedInstrument {
  const { fig, mats, geo, phase } = ctx;
  const kit = new THREE.Group();
  kit.position.set(0, 0, 0.5);
  fig.root.add(kit);

  const shell = (r: number, depth: number) =>
    geo.get(`drum:shell:${r}:${depth}`, () => {
      const g = new THREE.CylinderGeometry(r, r, depth, 24, 1, true);
      g.translate(0, -depth / 2, 0);
      return g;
    });
  const head = (r: number) =>
    geo.get(`drum:head:${r}`, () => new THREE.CircleGeometry(r, 24).rotateX(-Math.PI / 2));

  const drum = (r: number, depth: number, x: number, y: number, z: number, tilt = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.x = tilt;
    const s = mesh(shell(r, depth), mats.darkVarnish);
    g.add(s);
    const top = mesh(head(r), mats.drumHead);
    g.add(top);
    kit.add(g);
    return g;
  };

  const cymbal = (r: number, x: number, y: number, z: number, tilt: number) => {
    const stand = mesh(tubeGeo(geo, y, 0.01, 0.01, 6), mats.standMetal);
    stand.position.set(x, 0, z);
    kit.add(stand);
    const c = mesh(
      geo.get(`cymbal:${r}`, () => new THREE.ConeGeometry(r, 0.04, 28, 1, true).rotateX(Math.PI)),
      mats.brass,
    );
    c.position.set(x, y, z);
    c.rotation.x = tilt;
    kit.add(c);
    return c;
  };

  // Bass drum on its side, front head towards the conductor.
  const bass = drum(0.26, 0.38, 0, 0.27, 0.32, Math.PI / 2);
  bass.position.z = 0.13;
  drum(0.17, 0.14, 0.24, 0.62, -0.02, -0.15);
  drum(0.12, 0.12, 0.1, 0.78, 0.18, -0.4);
  drum(0.13, 0.13, -0.12, 0.78, 0.18, -0.4);
  drum(0.18, 0.4, -0.38, 0.55, 0.05);
  const hihat = cymbal(0.17, 0.42, 0.85, 0.05, 0);
  const crash = cymbal(0.22, 0.3, 1.25, 0.45, -0.35);
  cymbal(0.24, -0.45, 1.15, 0.38, -0.3);

  const leftHand = anchor(kit, 0.2, 0.75, -0.18);
  const rightHand = anchor(kit, -0.05, 0.75, -0.18);
  const ls = malletStick(ctx, leftHand, mats.maple);
  const rs = malletStick(ctx, rightHand, mats.maple);
  ls.scale.setScalar(1.1);
  rs.scale.setScalar(1.1);
  const omega = Math.PI * 4;
  return {
    update(t, energy) {
      // Right hand rides the hi-hat, left hand plays the snare.
      const l = Math.abs(Math.sin(t * omega * 0.5 + phase)) * 0.14 * energy;
      const r = Math.abs(Math.sin(t * omega + phase)) * 0.1 * energy;
      leftHand.position.set(0.2, 0.74 + l, -0.2);
      rightHand.position.set(0.24, 0.92 + r, -0.12);
      ls.rotation.x = 0.55 - l * 2;
      ls.rotation.y = -0.15;
      rs.rotation.x = 0.4 - r * 2;
      rs.rotation.y = 0.5;
      hihat.rotation.z = Math.sin(t * omega + phase) * 0.03 * energy;
      crash.rotation.z = Math.sin(t * 5 + phase) * 0.06 * energy;
      sway(fig, t, phase, energy, 0.8);
      reach(
        fig,
        leftHand,
        rightHand,
        new THREE.Vector3(1, -0.4, -0.6),
        new THREE.Vector3(-1, -0.4, -0.6),
      );
    },
  };
}

function mallets(ctx: InstrumentContext): PlayedInstrument {
  const { fig, mats, geo, phase } = ctx;
  const bars = geo.get('mallets:bars', () => {
    const parts: THREE.BufferGeometry[] = [];

    for (let i = 0; i < 22; i++) {
      const len = 0.38 - i * 0.01;
      const b = new THREE.BoxGeometry(0.045, 0.022, len);
      b.translate(-0.55 + i * 0.052, 0, 0);
      parts.push(b);
    }
    return mergeGeometries(parts) ?? new THREE.BoxGeometry(1.1, 0.02, 0.3);
  });
  const bar = mesh(bars, mats.darkVarnish);
  bar.position.set(0, 0.9, 0.55);
  fig.root.add(bar);
  const frame = mesh(boxGeo(geo, 1.25, 0.05, 0.42), mats.standMetal);
  frame.position.set(0, 0.86, 0.55);
  fig.root.add(frame);
  for (const x of [-0.55, 0.55]) {
    for (const z of [0.4, 0.7]) {
      const leg = mesh(tubeGeo(geo, 0.84, 0.014, 0.014, 6), mats.standMetal);
      leg.position.set(x, 0, z);
      fig.root.add(leg);
    }
  }

  const leftHand = anchor(fig.root, 0.2, 1.0, 0.35);
  const rightHand = anchor(fig.root, -0.2, 1.0, 0.35);
  const lm = malletStick(ctx, leftHand, mats.ebony);
  const rm = malletStick(ctx, rightHand, mats.ebony);
  return {
    update(t, energy) {
      const across = Math.sin(t * 0.8 + phase) * 0.3 * energy;
      leftHand.position.set(
        0.18 + across,
        1.0 + Math.abs(Math.sin(t * 8 + phase)) * 0.08 * energy,
        0.32,
      );
      rightHand.position.set(
        -0.18 + across,
        1.0 + Math.abs(Math.sin(t * 8 + phase + 1.5)) * 0.08 * energy,
        0.32,
      );
      lm.rotation.x = 0.5;
      rm.rotation.x = 0.5;
      sway(fig, t, phase, energy, 0.6);
      reach(fig, leftHand, rightHand);
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Keyboards

function keyGeometry(geo: GeometryCache, width: number) {
  const white = geo.get(`keys:white:${width}`, () => new THREE.BoxGeometry(width, 0.025, 0.15));
  const black = geo.get(`keys:black:${width}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    const whiteCount = Math.round(width / 0.0235);
    const pattern = [1, 1, 0, 1, 1, 1, 0];

    for (let i = 0; i < whiteCount - 1; i++) {
      if (!pattern[i % 7]) continue;
      const k = new THREE.BoxGeometry(0.012, 0.018, 0.09);
      k.translate(-width / 2 + (i + 1) * (width / whiteCount), 0.018, 0.03);
      parts.push(k);
    }
    return mergeGeometries(parts) ?? new THREE.BoxGeometry(width, 0.01, 0.09);
  });
  return { white, black };
}

function piano(ctx: InstrumentContext): PlayedInstrument {
  const { fig, mats, geo, phase } = ctx;
  const piano = new THREE.Group();
  piano.position.set(0, 0, 0.45);
  fig.root.add(piano);

  const outline = () => {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(1.5, 0);
    s.lineTo(1.5, 0.75);
    s.bezierCurveTo(1.5, 1.25, 0.95, 1.2, 0.82, 1.6);
    s.bezierCurveTo(0.66, 2.05, 0.35, 2.15, 0, 2.15);
    s.lineTo(0, 0);
    return s;
  };

  const caseGeo = geo.get('piano:case', () => {
    const g = new THREE.ExtrudeGeometry(outline(), {
      depth: 0.3,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.01,
      bevelSegments: 2,
      curveSegments: 24,
    });
    // Lay it flat: the shape's +Y runs away from the pianist, the extrusion hangs downward.
    g.rotateX(Math.PI / 2);
    g.translate(-0.75, 1.0, 0.12);
    return g;
  });
  piano.add(mesh(caseGeo, mats.lacquer));

  const lidGeo = geo.get('piano:lid', () => {
    const g = new THREE.ExtrudeGeometry(outline(), {
      depth: 0.018,
      bevelEnabled: false,
      curveSegments: 24,
    });
    g.rotateX(Math.PI / 2);
    g.translate(0, 0.018, 0.12);
    return g;
  });
  const lid = mesh(lidGeo, mats.lacquer);
  lid.position.set(-0.75, 1.02, 0);
  // Hinged on the long bass side, propped open towards the audience.
  lid.rotation.z = 0.62;
  piano.add(lid);
  const prop = mesh(tubeGeo(geo, 0.6, 0.008, 0.008, 6), mats.lacquer);
  prop.position.set(0.62, 1.0, 0.9);
  prop.rotation.z = 0.3;
  piano.add(prop);

  // The golden soundboard, seen under the open lid.
  const soundboard = new THREE.Mesh(lidGeo, mats.maple);
  soundboard.position.set(-0.71, 1.0, 0.05);
  soundboard.scale.set(0.95, 1, 0.95);
  piano.add(soundboard);

  const keybed = mesh(boxGeo(geo, 1.5, 0.12, 0.2), mats.lacquer);
  keybed.position.set(0, 0.68, 0.02);
  piano.add(keybed);
  const keys = keyGeometry(geo, 1.24);
  const white = mesh(keys.white, mats.ivory);
  white.position.set(0, 0.755, 0.02);
  piano.add(white);
  const black = mesh(keys.black, mats.ebony);
  black.position.set(0, 0.755, 0.02);
  piano.add(black);
  const desk = mesh(boxGeo(geo, 0.7, 0.24, 0.015), mats.lacquer);
  desk.position.set(0, 1.12, 0.24);
  desk.rotation.x = -0.25;
  piano.add(desk);

  for (const [x, z] of [
    [-0.66, 0.05],
    [0.66, 0.05],
    [-0.5, 1.9],
  ]) {
    const leg = mesh(tubeGeo(geo, 0.72, 0.045, 0.06, 10), mats.lacquer);
    leg.position.set(x, 0, z + 0.12);
    piano.add(leg);
  }

  const leftHand = anchor(piano, 0.2, 0.79, -0.02);
  const rightHand = anchor(piano, -0.2, 0.79, -0.02);
  return {
    update(t, energy) {
      leftHand.position.set(
        0.22 + Math.sin(t * 0.7 + phase) * 0.12 * energy,
        0.79 + Math.abs(Math.sin(t * 6 + phase)) * 0.03 * energy,
        -0.02,
      );
      rightHand.position.set(
        -0.22 + Math.sin(t * 0.9 + phase + 2) * 0.12 * energy,
        0.79 + Math.abs(Math.sin(t * 7 + phase + 1)) * 0.03 * energy,
        -0.02,
      );
      sway(fig, t, phase, energy, 1.3);
      reach(
        fig,
        leftHand,
        rightHand,
        new THREE.Vector3(1, -0.6, -0.3),
        new THREE.Vector3(-1, -0.6, -0.3),
      );
    },
  };
}

function keys(ctx: InstrumentContext): PlayedInstrument {
  const { fig, mats, geo, phase } = ctx;
  const board = new THREE.Group();
  board.position.set(0, 0, 0.42);
  fig.root.add(board);
  const box = mesh(boxGeo(geo, 1.1, 0.08, 0.3), mats.lacquer);
  box.position.set(0, 0.72, 0.05);
  board.add(box);
  const k = keyGeometry(geo, 0.96);
  const white = mesh(k.white, mats.ivory);
  white.position.set(0, 0.77, 0);
  board.add(white);
  const black = mesh(k.black, mats.ebony);
  black.position.set(0, 0.77, 0);
  board.add(black);
  for (const x of [-0.4, 0.4]) {
    const leg = mesh(tubeGeo(geo, 0.7, 0.015, 0.015, 6), mats.standMetal);
    leg.position.set(x, 0, 0.05);
    board.add(leg);
  }

  const leftHand = anchor(board, 0.18, 0.8, -0.02);
  const rightHand = anchor(board, -0.18, 0.8, -0.02);
  return {
    update(t, energy) {
      leftHand.position.y = 0.8 + Math.abs(Math.sin(t * 5 + phase)) * 0.025 * energy;
      rightHand.position.y = 0.8 + Math.abs(Math.sin(t * 6 + phase + 1)) * 0.025 * energy;
      sway(fig, t, phase, energy);
      reach(fig, leftHand, rightHand);
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Voices

function voice(ctx: InstrumentContext): PlayedInstrument {
  const { fig, mats, geo, phase } = ctx;
  const folder = new THREE.Group();

  for (const side of [-1, 1]) {
    const leaf = mesh(boxGeo(geo, 0.16, 0.24, 0.01), mats.ebony);
    leaf.position.set(side * 0.08, 0, 0);
    leaf.rotation.y = side * -0.25;
    folder.add(leaf);
  }
  fig.body.add(folder);
  const m = fig.mouthY;
  const play = pose([0, m - 0.3, 0.3], [0, 1, 0.45], [0, -0.45, 1]);
  const rest = pose([0, m - 0.55, 0.22], [0, 1, 0.2], [0, -0.2, 1]);
  const left = anchor(folder, 0.15, -0.05, 0);
  const right = anchor(folder, -0.15, -0.05, 0);
  return {
    update(t, energy, hold) {
      applyPose(folder, rest, play, hold);
      sway(fig, t, phase, energy, 1.4);
      reach(fig, left, right);
    },
  };
}

// ---------------------------------------------------------------------------------------------

export function buildInstrument(kind: InstrumentKind, ctx: InstrumentContext): PlayedInstrument {
  switch (kind) {
    case 'violin':
    case 'viola':
    case 'cello':
    case 'bass':
      return bowed(ctx, kind);
    case 'guitar':
      return guitar(ctx);
    case 'harp':
      return harp(ctx);
    case 'flute':
    case 'piccolo':
    case 'recorder':
    case 'oboe':
    case 'clarinet':
    case 'saxophone':
      return woodwind(ctx, kind);
    case 'bassoon':
      return bassoon(ctx);
    case 'trumpet':
      return trumpet(ctx);
    case 'horn':
      return horn(ctx);
    case 'trombone':
      return trombone(ctx);
    case 'tuba':
      return tuba(ctx);
    case 'timpani':
      return timpani(ctx);
    case 'drums':
      return drums(ctx);
    case 'mallets':
      return mallets(ctx);
    case 'piano':
      return piano(ctx);
    case 'keys':
      return keys(ctx);
    case 'voice':
      return voice(ctx);
  }
}
