import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

import { seeded } from '../materials';

/**
 * Pieces every hall shares now the conductor can turn round: the stalls behind the podium with
 * their seats and audience, tiers of boxes or balconies, a ceiling and a chandelier. Each hall
 * brings its own colours, textures and proportions.
 */

/** The radius the walls stand on; the same in every hall, so every seating fits. */
export const R = 13.5;
/** Where the stage ends, just behind the podium; the stalls are below and beyond. */
export const STAGE_FRONT = 2.4;
/** The stalls' floor, a metre below the stage. */
export const STALLS_FLOOR = -1;

/** A point on the room's wall at angle `a` (π is straight back from the podium, 0 behind it). */
export function onWall(radius: number, a: number, y: number): THREE.Vector3 {
  return new THREE.Vector3(radius * Math.sin(a), y, radius * Math.cos(a));
}

/** A curtain: an open cylinder round straight back whose radius ripples into vertical folds. */
export function foldedCurtainGeometry(
  halfArc: number,
  height: number,
  { radius = R, fold = 0.6, depth = 0.14 } = {},
): THREE.CylinderGeometry {
  const g = new THREE.CylinderGeometry(
    radius,
    radius,
    height,
    320,
    1,
    true,
    Math.PI - halfArc,
    halfArc * 2,
  );
  const pos = g.getAttribute('position');

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const along = radius * (Math.atan2(x, z) - Math.PI);
    const k = (radius + depth * Math.sin((along / fold) * Math.PI * 2)) / radius;
    pos.setXYZ(i, x * k, pos.getY(i), z * k);
  }
  g.computeVertexNormals();
  return g;
}

/** An open wall from the stalls' floor up, round the given arc. */
export function wallGeometry(top: number, from: number, to: number): THREE.CylinderGeometry {
  const g = new THREE.CylinderGeometry(R, R, top - STALLS_FLOOR, 96, 1, true, from, to - from);
  g.translate(0, (top + STALLS_FLOOR) / 2, 0);
  return g;
}

export interface Stalls {
  carpet: string;
  seat: string;
  /** The seats' wooden or gilded frames. */
  frame: string;
  /** Share of the seats with somebody in them. */
  occupancy?: number;
  seatColors?: string[];
}

/** The stalls behind the podium: the carpet, curved rows of seats facing the stage, an audience. */
export function buildStalls({
  carpet,
  seat,
  frame,
  occupancy = 0.8,
  seatColors,
}: Stalls): THREE.Group {
  const group = new THREE.Group();
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(R, 72).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: carpet, roughness: 0.95 }),
  );
  floor.position.y = STALLS_FLOOR;
  floor.receiveShadow = true;
  group.add(floor);

  // The stage's front edge, facing the audience.
  const apronWidth = 2 * Math.sqrt(R * R - STAGE_FRONT * STAGE_FRONT);
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(apronWidth, -STALLS_FLOOR),
    new THREE.MeshStandardMaterial({ color: frame, roughness: 0.6 }),
  );
  apron.position.set(0, STALLS_FLOOR / 2, STAGE_FRONT);
  group.add(apron);

  // Rows curve round a point on the stage, so every seat faces it.
  const focus = new THREE.Vector2(0, -3);
  const seats: THREE.Matrix4[] = [];
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const one = new THREE.Vector3(1, 1, 1);

  for (let row = 0; row < 14; row++) {
    const radius = 7 + row * 0.95;
    const step = 0.62 / radius;

    for (let a = -Math.PI; a < Math.PI; a += step) {
      const x = focus.x + radius * Math.sin(a);
      const z = focus.y + radius * Math.cos(a);
      // Clear of the stage, the centre aisle and a walkway along the walls.
      if (z < STAGE_FRONT + 1.3 || Math.abs(x) < 0.7 || Math.hypot(x, z) > R - 1.1) continue;
      q.setFromAxisAngle(up, Math.atan2(x - focus.x, z - focus.y));
      seats.push(new THREE.Matrix4().compose(new THREE.Vector3(x, STALLS_FLOOR, z), q, one));
    }
  }

  group.add(buildSeating(seats, { seat, seatColors, occupancy, seed: 97 }));
  return group;
}

export interface Seating {
  seat: string;
  /** Upholstery that varies seat by seat, chosen from these; otherwise all are `seat`. */
  seatColors?: string[];
  /** Share of the seats with somebody in them. */
  occupancy?: number;
  /** Varies who sits where, so neighbouring blocks don't look alike. */
  seed?: number;
}

/** Placed seats, each facing where its matrix turns it, with an audience in most of them. */
export function buildSeating(
  seats: THREE.Matrix4[],
  { seat, seatColors, occupancy = 0.8, seed = 97 }: Seating,
): THREE.Group {
  const group = new THREE.Group();
  if (seats.length === 0) return group;
  const chair = new THREE.BoxGeometry(0.52, 0.14, 0.46).translate(0, 0.42, 0);
  const back = new THREE.BoxGeometry(0.52, 0.62, 0.09).translate(0, 0.74, 0.22);
  const seatMesh = new THREE.InstancedMesh(
    chair,
    new THREE.MeshStandardMaterial({ color: seat, roughness: 0.85 }),
    seats.length,
  );
  const backMesh = new THREE.InstancedMesh(
    back,
    new THREE.MeshStandardMaterial({ color: seat, roughness: 0.85 }),
    seats.length,
  );
  const upholstery = new THREE.Color();
  const pick = seeded(seed + 7);
  seats.forEach((m, i) => {
    seatMesh.setMatrixAt(i, m);
    backMesh.setMatrixAt(i, m);
    if (seatColors?.length) {
      upholstery.set(seatColors[Math.floor(pick() * seatColors.length)]);
      seatMesh.setColorAt(i, upholstery);
      backMesh.setColorAt(i, upholstery);
    }
  });
  group.add(seatMesh, backMesh);

  // The audience: dark evening clothes, and a head each.
  const rand = seeded(seed);
  const taken = seats.filter(() => rand() < occupancy);
  const bodies = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.17, 0.21, 0.6, 10).translate(0, 0.78, 0.08),
    new THREE.MeshStandardMaterial({ roughness: 0.8 }),
    taken.length,
  );
  const heads = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.095, 12, 10).scale(1, 1.15, 1).translate(0, 1.19, 0.06),
    new THREE.MeshStandardMaterial({ roughness: 0.7 }),
    taken.length,
  );
  const clothes = ['#1d1f26', '#2a2320', '#3a1f24', '#1f2a36', '#2f2f33', '#4a3a2a', '#5a2630'];
  // Hair over the top and back of the head, so they read as heads from the stage.
  const hairCaps = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.105, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55)
      .rotateX(0.5)
      .translate(0, 1.21, 0.08),
    new THREE.MeshStandardMaterial({ roughness: 0.9 }),
    taken.length,
  );
  const skin = ['#e0b896', '#c99572', '#a8714e', '#7a4e33', '#f0cfb0', '#5a3a28'];
  const hair = ['#2b2018', '#4a3426', '#151210', '#8a6a46', '#b9b2a8', '#6b4a2e'];
  const colour = new THREE.Color();

  taken.forEach((m, i) => {
    bodies.setMatrixAt(i, m);
    heads.setMatrixAt(i, m);
    hairCaps.setMatrixAt(i, m);
    bodies.setColorAt(i, colour.set(clothes[Math.floor(rand() * clothes.length)]));
    heads.setColorAt(i, colour.set(skin[Math.floor(rand() * skin.length)]));
    hairCaps.setColorAt(i, colour.set(hair[Math.floor(rand() * hair.length)]));
  });
  group.add(bodies, heads, hairCaps);
  return group;
}

/** A seat at (x, y, z), turned to face the point `focus` on the stage floor. */
export function seatFacing(x: number, y: number, z: number, focus: THREE.Vector2): THREE.Matrix4 {
  const q = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0),
    Math.atan2(x - focus.x, z - focus.y),
  );
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
}

export interface Terrace {
  /** The arc it fills, as [from, to] angles round the room. */
  from: number;
  to: number;
  /** Its front edge and its back, as distances from the podium. */
  inner: number;
  outer: number;
  /** Height of its floor. */
  y: number;
  /** The front wall below it and the floor it carries. */
  front: THREE.Material;
  deck: THREE.Material;
  seat: string;
  seatColors?: string[];
  /** The point on the stage its seats face. */
  focus?: THREE.Vector2;
  /** How much each row rises over the one in front. */
  rake?: number;
  seed?: number;
  occupancy?: number;
}

/**
 * A terrace of seats on its own raised block, as in a vineyard hall: a front wall down to the
 * floor below, a raked deck, and rows of seats with an audience, facing the stage.
 */
export function buildTerrace(t: Terrace): THREE.Group {
  const group = new THREE.Group();
  const rake = t.rake ?? 0.28;
  const focus = t.focus ?? new THREE.Vector2(0, -5);
  const span = t.to - t.from;
  const rows = Math.max(1, Math.floor((t.outer - t.inner - 0.4) / 0.9));
  // The front wall and the decks are seen from inside the room and from above: both faces.
  t.front.side = THREE.DoubleSide;
  t.deck.side = THREE.DoubleSide;

  // The front wall, from the floor below up to the deck and a little over, as a balustrade.
  const height = t.y - STALLS_FLOOR + 0.9;
  const front = new THREE.Mesh(
    new THREE.CylinderGeometry(t.inner, t.inner, height, 48, 1, true, t.from, span),
    t.front,
  );
  front.position.y = STALLS_FLOOR + height / 2;
  group.add(front);

  // Each row a step up, so every head clears the one in front.
  for (let r = 0; r < rows; r++) {
    const a = t.inner + r * 0.9;
    const step = new THREE.Mesh(
      new THREE.RingGeometry(a, t.outer, 48, 1, Math.PI / 2 - t.to, span).rotateX(Math.PI / 2),
      t.deck,
    );
    step.position.y = t.y + r * rake;
    group.add(step);
    if (r > 0) {
      const riser = new THREE.Mesh(
        new THREE.CylinderGeometry(a, a, rake, 48, 1, true, t.from, span),
        t.deck,
      );
      riser.position.y = t.y + (r - 0.5) * rake;
      group.add(riser);
    }
  }

  const seats: THREE.Matrix4[] = [];

  for (let r = 0; r < rows; r++) {
    const radius = t.inner + 0.55 + r * 0.9;
    const count = Math.max(1, Math.floor((span * radius) / 0.62));

    for (let k = 0; k < count; k++) {
      const a = t.from + ((k + 0.5) / count) * span;
      const p = onWall(radius, a, t.y + r * rake);
      seats.push(seatFacing(p.x, p.y, p.z, focus));
    }
  }
  group.add(
    buildSeating(seats, {
      seat: t.seat,
      seatColors: t.seatColors,
      occupancy: t.occupancy,
      seed: t.seed,
    }),
  );
  return group;
}

export interface Organ {
  /** Where it stands round the wall (π is straight back), and how wide, as an angle. */
  at: number;
  span: number;
  /** Distance from the podium to its front. */
  radius: number;
  /** Where the pipes stand, and how tall the tallest is. */
  base: number;
  height: number;
  pipe: THREE.Material;
  /** The case behind and below the pipes; omit for pipes standing free. */
  case?: THREE.Material;
  /** Towers of pipes, symmetrical about the middle; odd numbers look best. */
  towers?: number;
}

/** An organ front: towers of pipes, tallest in the middle, on a case against the wall. */
export function buildOrgan(o: Organ): THREE.Group {
  const group = new THREE.Group();
  const towers = o.towers ?? 5;
  const pipes: THREE.BufferGeometry[] = [];

  for (let k = 0; k < towers; k++) {
    const u = towers === 1 ? 0 : k / (towers - 1) - 0.5;
    const center = o.at + u * o.span;
    const tall = o.height * (1 - Math.abs(u) * 0.75);
    const count = 7;

    for (let p = 0; p < count; p++) {
      const v = p / (count - 1) - 0.5;
      const h = tall * (1 - Math.abs(v) * 0.5);
      const r = 0.06 + (1 - Math.abs(v)) * 0.04 + (1 - Math.abs(u)) * 0.03;
      const at = onWall(o.radius, center + (v * o.span) / towers, o.base);
      const pipe = new THREE.CylinderGeometry(r, r, h, 12);
      pipe.translate(at.x, at.y + h / 2 + 0.25, at.z);
      const foot = new THREE.ConeGeometry(r, 0.3, 12).rotateX(Math.PI);
      foot.translate(at.x, at.y + 0.1, at.z);
      pipes.push(pipe, foot);
    }
  }

  const merged = mergeGeometries(pipes);
  pipes.forEach((g) => g.dispose());
  if (merged) group.add(new THREE.Mesh(merged, o.pipe));

  // A light of its own in front, or polished pipes with little to reflect look black.
  const light = new THREE.PointLight('#fff1d6', 30, o.height * 2.2, 2);
  light.position.copy(onWall(o.radius - 3, o.at, o.base + o.height * 0.6));
  group.add(light);

  if (o.case) {
    const caseMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(
        o.radius + 0.35,
        o.radius + 0.35,
        o.height + 1.2,
        48,
        1,
        true,
        o.at - o.span * 0.6,
        o.span * 1.2,
      ),
      o.case,
    );
    caseMesh.position.y = o.base + (o.height + 1.2) / 2 - 0.2;
    group.add(caseMesh);
    // The ledge the pipes stand on: a narrow band, not a closed slice of cylinder, whose
    // caps would reach right across the room.
    const from = o.at - o.span * 0.6;
    const to = o.at + o.span * 0.6;
    const ledge = new THREE.Mesh(
      new THREE.RingGeometry(
        o.radius - 0.3,
        o.radius + 0.35,
        48,
        1,
        Math.PI / 2 - to,
        to - from,
      ).rotateX(Math.PI / 2),
      o.case,
    );
    ledge.position.y = o.base;
    group.add(ledge);
    const lip = new THREE.Mesh(
      new THREE.CylinderGeometry(o.radius - 0.3, o.radius - 0.3, 0.3, 48, 1, true, from, to - from),
      o.case,
    );
    lip.position.y = o.base - 0.15;
    group.add(lip);
  }
  return group;
}

export interface BoxTiers {
  /** The arcs the boxes fill, as [from, to] angles; `to` may run past 2π to wrap round. */
  sides: [number, number][];
  /** Floor of each tier, lowest first, evenly spaced. */
  tiers: number[];
  /** Floor to floor; by default the spacing of `tiers` (needed when there is only one). */
  tierGap?: number;
  /** How far the box fronts stand out from the wall. */
  depth: number;
  frontHeight: number;
  /** About how wide each box is, in metres; each arc gets a whole number of them. */
  boxWidth: number;
  /** One box's front panel; repeated once per box. */
  frontMap: THREE.Texture;
  /** The inside of the boxes, and the wall below them. */
  wallMap: THREE.Texture;
  /** Where the wall behind stops; by default two metres above the top tier. */
  wallTop?: number;
  /** False when another set of tiers on the same arc already built the wall. */
  wall?: boolean;
  /** Lights the wall from behind, for stained glass: how strongly. */
  wallGlow?: number;
  soffitColor: string;
  /** The partitions between boxes; none for open balconies. */
  partition: THREE.Material | null;
  /** Where each tier's little lamps hang: on the partitions, in the middle of each box, or none. */
  lamps: 'partitions' | 'centres' | 'none';
}

/** A flat band of floor between the wall and the box fronts, under one arc of boxes. */
function soffitGeometry(from: number, to: number, depth: number): THREE.RingGeometry {
  // A ring lies in the xy plane from +x; tipped flat it runs the same way as `onWall`.
  return new THREE.RingGeometry(R - depth, R, 64, 1, Math.PI / 2 - to, to - from).rotateX(
    Math.PI / 2,
  );
}

/** Tiers of boxes (or balconies): the wall behind, the fronts, partitions and lamps. */
export function buildBoxTiers(opts: BoxTiers): THREE.Group {
  const { sides, tiers, depth, frontHeight, frontMap } = opts;
  const group = new THREE.Group();
  const gap = opts.tierGap ?? (tiers.length > 1 ? tiers[1] - tiers[0] : 1.2);
  frontMap.wrapS = THREE.RepeatWrapping;

  const wallMat = new THREE.MeshStandardMaterial({
    map: opts.wallMap,
    roughness: 0.9,
    side: THREE.BackSide,
  });

  if (opts.wallGlow) {
    wallMat.emissive.set('#ffffff');
    wallMat.emissiveMap = opts.wallMap;
    wallMat.emissiveIntensity = opts.wallGlow;
  }

  const frontMat = new THREE.MeshStandardMaterial({
    map: frontMap,
    roughness: 0.55,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  const soffitMat = new THREE.MeshStandardMaterial({
    color: opts.soffitColor,
    roughness: 0.9,
    side: THREE.DoubleSide,
  });
  const top = opts.wallTop ?? tiers[tiers.length - 1] + 2;
  const partitions: THREE.Matrix4[] = [];
  const lamps: THREE.Matrix4[] = [];
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const one = new THREE.Vector3(1, 1, 1);

  const lampAt = (a: number, floor: number) => {
    q.setFromAxisAngle(up, a);
    lamps.push(
      new THREE.Matrix4().compose(onWall(R - depth - 0.02, a, floor + frontHeight + 0.18), q, one),
    );
  };

  for (const [from, to] of sides) {
    const span = to - from;
    const boxes = Math.max(1, Math.round((span * (R - depth)) / opts.boxWidth));

    if (opts.wall !== false) {
      const wall = new THREE.Mesh(wallGeometry(top, from, to), wallMat);
      wall.receiveShadow = true;
      group.add(wall);
    }

    for (const floor of tiers) {
      const front = new THREE.Mesh(
        new THREE.CylinderGeometry(R - depth, R - depth, frontHeight, 96, 1, true, from, span),
        frontMat,
      );
      // One panel per box.
      const uv = front.geometry.getAttribute('uv');

      for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * boxes);
      front.position.y = floor + frontHeight / 2;
      group.add(front);

      const soffit = new THREE.Mesh(soffitGeometry(from, to, depth), soffitMat);
      soffit.position.y = floor;
      group.add(soffit);

      for (let b = 0; b <= boxes; b++) {
        const a = from + (b / boxes) * span;
        q.setFromAxisAngle(up, a);
        if (opts.partition)
          partitions.push(
            new THREE.Matrix4().compose(onWall(R - depth / 2, a, floor + gap / 2), q, one),
          );
        if (opts.lamps === 'partitions' && b > 0 && b < boxes) lampAt(a, floor);
        if (opts.lamps === 'centres' && b < boxes) lampAt(from + ((b + 0.5) / boxes) * span, floor);
      }
    }
  }

  if (opts.partition && partitions.length) {
    const partitionMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.08, gap, depth),
      opts.partition,
      partitions.length,
    );
    partitions.forEach((m, i) => partitionMesh.setMatrixAt(i, m));
    group.add(partitionMesh);
  }
  if (lamps.length) {
    const lampMesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.07, 12, 8).scale(1, 1.3, 1),
      new THREE.MeshStandardMaterial({
        color: '#ffe2a8',
        emissive: '#ffc46b',
        emissiveIntensity: 2.2,
      }),
      lamps.length,
    );
    lamps.forEach((m, i) => lampMesh.setMatrixAt(i, m));
    group.add(lampMesh);
  }
  return group;
}

/** A flat ceiling over the whole room at `height`, seen from below. */
export function buildCeiling(height: number, material: THREE.Material): THREE.Mesh {
  const ceiling = new THREE.Mesh(
    new THREE.CircleGeometry(R + 0.1, 96).rotateX(Math.PI / 2),
    material,
  );
  ceiling.position.y = height;
  return ceiling;
}

/**
 * A crystal chandelier: rings of glowing drops round a gilded frame, hung from `at` (its top),
 * `size` metres across, with a warm light of its own.
 */
export function buildChandelier(at: THREE.Vector3, size: number): THREE.Group {
  const group = new THREE.Group();
  group.position.copy(at);
  const gold = new THREE.MeshStandardMaterial({ color: '#c9a14a', roughness: 0.35, metalness: 1 });
  const crystal = new THREE.MeshStandardMaterial({
    color: '#fff4dc',
    emissive: '#ffd89a',
    emissiveIntensity: 1.6,
    roughness: 0.2,
  });
  const r = size / 2;
  const drops: THREE.Matrix4[] = [];
  const one = new THREE.Vector3(1, 1, 1);
  const q = new THREE.Quaternion();
  // Tiers of drops, widest in the middle, as the frame bellies out and closes again.
  const rings = [
    [0.35, -0.25],
    [0.7, -0.55],
    [1, -0.95],
    [0.8, -1.3],
    [0.45, -1.6],
  ];

  for (const [k, y] of rings) {
    const n = Math.round(14 + k * 26);
    const ringRadius = r * k;
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(ringRadius, 0.025, 6, 48), gold);
    hoop.rotation.x = Math.PI / 2;
    hoop.position.y = y * r;
    group.add(hoop);

    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const p = new THREE.Vector3(Math.cos(a) * ringRadius, y * r - 0.12, Math.sin(a) * ringRadius);
      drops.push(new THREE.Matrix4().compose(p, q, one));
    }
  }

  const dropMesh = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(0.07).scale(1, 1.8, 1),
    crystal,
    drops.length,
  );
  drops.forEach((m, i) => dropMesh.setMatrixAt(i, m));
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, r * 1.7, 8), gold);
  stem.position.y = -r * 0.85;
  const bowl = new THREE.Mesh(new THREE.SphereGeometry(r * 0.3, 16, 10), crystal);
  bowl.position.y = -r * 1.75;
  const light = new THREE.PointLight('#ffd49a', 45, 16, 2);
  light.position.y = -r;
  group.add(dropMesh, stem, bowl, light);
  return group;
}
