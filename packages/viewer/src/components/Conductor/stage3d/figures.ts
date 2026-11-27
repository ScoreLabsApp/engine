import * as THREE from 'three';

import type { StageMaterials } from './materials';

/**
 * Geometry shared by every figure. Limbs are unit cylinders standing on their base, so one mesh
 * can be stretched and aimed between any two points.
 */
export interface FigureGeometry {
  limb: THREE.CylinderGeometry;
  joint: THREE.SphereGeometry;
  head: THREE.SphereGeometry;
  hair: THREE.SphereGeometry;
  torso: THREE.CapsuleGeometry;
  seat: THREE.BoxGeometry;
  chairLeg: THREE.CylinderGeometry;
  backrest: THREE.BoxGeometry;
  standPole: THREE.CylinderGeometry;
  standDesk: THREE.BoxGeometry;
  standPaper: THREE.PlaneGeometry;
  standLamp: THREE.BoxGeometry;
}

export function createFigureGeometry(): FigureGeometry {
  const limb = new THREE.CylinderGeometry(1, 1, 1, 8, 1);
  limb.translate(0, 0.5, 0);
  return {
    limb,
    joint: new THREE.SphereGeometry(1, 10, 8),
    head: new THREE.SphereGeometry(0.1, 16, 12),
    hair: new THREE.SphereGeometry(0.106, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
    torso: new THREE.CapsuleGeometry(0.15, 0.36, 6, 12),
    seat: new THREE.BoxGeometry(0.44, 0.04, 0.42),
    chairLeg: new THREE.CylinderGeometry(0.012, 0.012, 0.46, 6),
    backrest: new THREE.BoxGeometry(0.42, 0.34, 0.03),
    standPole: new THREE.CylinderGeometry(0.01, 0.014, 1, 6),
    standDesk: new THREE.BoxGeometry(0.46, 0.28, 0.012),
    standPaper: new THREE.PlaneGeometry(0.42, 0.25),
    standLamp: new THREE.BoxGeometry(0.14, 0.02, 0.03),
  };
}

const UP = new THREE.Vector3(0, 1, 0);
const tmpDir = new THREE.Vector3();

/** A cylinder mesh aimed from `a` to `b` with the given radius. */
export class Segment {
  readonly mesh: THREE.Mesh;
  private readonly radius: number;

  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, radius: number) {
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.castShadow = true;
    this.radius = radius;
  }

  set(a: THREE.Vector3, b: THREE.Vector3): void {
    tmpDir.subVectors(b, a);
    const len = tmpDir.length();
    this.mesh.position.copy(a);
    this.mesh.scale.set(this.radius, Math.max(len, 1e-4), this.radius);
    if (len > 1e-6) this.mesh.quaternion.setFromUnitVectors(UP, tmpDir.divideScalar(len));
  }
}

/**
 * Two-bone limb solved analytically: given the root, the target and a pole that says which way
 * the joint bends, place the elbow (or knee) and aim both segments.
 */
export class Limb {
  readonly upper: Segment;
  readonly lower: Segment;
  readonly joint: THREE.Mesh;
  readonly end: THREE.Mesh;
  private readonly a: number;
  private readonly b: number;
  private readonly mid = new THREE.Vector3();
  private readonly target = new THREE.Vector3();

  constructor(
    geo: FigureGeometry,
    material: THREE.Material,
    endMaterial: THREE.Material,
    lengths: [number, number],
    radii: [number, number, number],
    parent: THREE.Object3D,
  ) {
    [this.a, this.b] = lengths;
    this.upper = new Segment(geo.limb, material, radii[0]);
    this.lower = new Segment(geo.limb, material, radii[1]);
    this.joint = new THREE.Mesh(geo.joint, material);
    this.joint.scale.setScalar(radii[0]);
    this.end = new THREE.Mesh(geo.joint, endMaterial);
    this.end.scale.setScalar(radii[2]);
    parent.add(this.upper.mesh, this.lower.mesh, this.joint, this.end);
  }

  solve(root: THREE.Vector3, target: THREE.Vector3, pole: THREE.Vector3): void {
    const a = this.a;
    const b = this.b;
    this.target.copy(target);
    const toTarget = tmpDir.subVectors(this.target, root);
    let d = toTarget.length();
    // Out of reach: stretch toward it; too close: keep a little bend.
    const maxReach = (a + b) * 0.999;
    const minReach = Math.abs(a - b) + 1e-3;
    if (d > maxReach) {
      toTarget.multiplyScalar(maxReach / d);
      this.target.copy(root).add(toTarget);
      d = maxReach;
    } else if (d < minReach) d = minReach;
    const dirX = toTarget.clone().normalize();

    // Pole direction, made perpendicular to the root→target axis.
    const bend = pole.clone().sub(dirX.clone().multiplyScalar(pole.dot(dirX)));
    if (bend.lengthSq() < 1e-8) bend.set(0, 0, 1);
    bend.normalize();

    const along = (a * a - b * b + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, a * a - along * along));
    this.mid.copy(root).addScaledVector(dirX, along).addScaledVector(bend, h);

    this.upper.set(root, this.mid);
    this.lower.set(this.mid, this.target);
    this.joint.position.copy(this.mid);
    this.end.position.copy(this.target);
  }
}

export interface Figure {
  root: THREE.Group;
  /** Moves with breathing and sway; instruments held to the body hang from it. */
  body: THREE.Group;
  leftArm: Limb;
  rightArm: Limb;
  /** Shoulder positions in `root` space at rest. */
  leftShoulder: THREE.Vector3;
  rightShoulder: THREE.Vector3;
  seated: boolean;
  /** Height of the mouth, for wind instruments. */
  mouthY: number;
}

export interface FigureOptions {
  seated: boolean;
  /** Pick of skin and hair, so a section isn't a row of clones. */
  variant: number;
  /** Omit the music stand (pianists, timpanists, harpists read from their own desks). */
  noStand?: boolean;
}

function addChair(root: THREE.Group, geo: FigureGeometry, mats: StageMaterials): void {
  const seat = new THREE.Mesh(geo.seat, mats.chair);
  seat.position.set(0, 0.46, -0.02);
  seat.castShadow = true;
  root.add(seat);
  for (const [x, z] of [
    [-0.19, 0.17],
    [0.19, 0.17],
    [-0.19, -0.2],
    [0.19, -0.2],
  ]) {
    const leg = new THREE.Mesh(geo.chairLeg, mats.standMetal);
    leg.position.set(x, 0.23, z);
    root.add(leg);
  }

  const back = new THREE.Mesh(geo.backrest, mats.chair);
  back.position.set(0, 0.74, -0.24);
  back.rotation.x = -0.12;
  back.castShadow = true;
  root.add(back);
}

function addStand(root: THREE.Group, geo: FigureGeometry, mats: StageMaterials, seated: boolean) {
  const stand = new THREE.Group();
  const deskY = seated ? 0.9 : 1.15;
  stand.position.set(0, 0, 0.72);
  const pole = new THREE.Mesh(geo.standPole, mats.standMetal);
  pole.scale.y = deskY;
  pole.position.y = deskY / 2;
  stand.add(pole);
  const desk = new THREE.Group();
  desk.position.y = deskY;
  // Leaning back, away from the player (who is at -z), so the music faces them and the
  // conductor sees the back of the desk.
  desk.rotation.x = 0.45;
  const board = new THREE.Mesh(geo.standDesk, mats.standMetal);
  board.castShadow = true;
  desk.add(board);
  const paper = new THREE.Mesh(geo.standPaper, mats.paper);
  paper.position.z = -0.008;
  paper.rotation.y = Math.PI;
  desk.add(paper);
  const lamp = new THREE.Mesh(geo.standLamp, mats.standLight);
  lamp.position.set(0, 0.16, -0.03);
  desk.add(lamp);
  stand.add(desk);
  root.add(stand);
}

/**
 * A musician in concert black, facing +Z. Arms are left loose; the instrument decides where
 * the hands go each frame.
 */
export function createFigure(
  geo: FigureGeometry,
  mats: StageMaterials,
  opts: FigureOptions,
): Figure {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const skin = mats.skins[opts.variant % mats.skins.length];
  const hair = mats.hair[(opts.variant * 3 + 1) % mats.hair.length];
  const lift = opts.seated ? 0 : 0.42;

  if (opts.seated) addChair(root, geo, mats);
  if (!opts.noStand) addStand(root, geo, mats, opts.seated);

  const torso = new THREE.Mesh(geo.torso, mats.suit);
  torso.position.set(0, 0.84 + lift, 0);
  torso.scale.set(1.2, 1, 0.78);
  torso.castShadow = true;
  body.add(torso);

  const neck = new THREE.Mesh(geo.joint, skin);
  neck.scale.set(0.045, 0.06, 0.045);
  neck.position.set(0, 1.2 + lift, 0.01);
  body.add(neck);

  const head = new THREE.Mesh(geo.head, skin);
  head.position.set(0, 1.33 + lift, 0.015);
  head.castShadow = true;
  body.add(head);
  const hairCap = new THREE.Mesh(geo.hair, hair);
  hairCap.position.copy(head.position);
  hairCap.position.z -= 0.012;
  hairCap.rotation.x = -0.35;
  body.add(hairCap);

  // Legs: thighs forward along the seat, shins down to the floor.
  for (const side of [-1, 1]) {
    const leg = new Limb(geo, mats.suit, mats.chair, [0.44, 0.46], [0.065, 0.055, 0.06], root);
    const hip = new THREE.Vector3(side * 0.1, opts.seated ? 0.52 : 0.92, 0);
    const foot = new THREE.Vector3(side * 0.13, 0.05, opts.seated ? 0.44 : 0.04);
    leg.solve(hip, foot, new THREE.Vector3(0, 0, 1));
  }

  // The player's right is -X when facing +Z.
  const rightShoulder = new THREE.Vector3(-0.2, 1.1 + lift, 0);
  const leftShoulder = new THREE.Vector3(0.2, 1.1 + lift, 0);
  const rightArm = new Limb(geo, mats.suit, skin, [0.29, 0.28], [0.045, 0.04, 0.04], body);
  const leftArm = new Limb(geo, mats.suit, skin, [0.29, 0.28], [0.045, 0.04, 0.04], body);

  // Loose arms until an instrument says otherwise.
  rightArm.solve(
    rightShoulder,
    new THREE.Vector3(-0.17, 0.62 + lift, 0.25),
    new THREE.Vector3(-1, -1, 0),
  );
  leftArm.solve(
    leftShoulder,
    new THREE.Vector3(0.17, 0.62 + lift, 0.25),
    new THREE.Vector3(1, -1, 0),
  );

  return {
    root,
    body,
    leftArm,
    rightArm,
    leftShoulder,
    rightShoulder,
    seated: opts.seated,
    mouthY: 1.29 + lift,
  };
}
