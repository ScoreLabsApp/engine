import * as THREE from 'three';

import { canvasTexture, seeded } from '../materials';
import {
  R,
  buildBoxTiers,
  buildOrgan,
  buildStalls,
  buildTerrace,
  onWall,
  wallGeometry,
} from './auditorium';
import type { VenueBuild, VenueContext } from './types';

/**
 * A stylised Royal Albert Hall: the great round hall with three tiers of red boxes, the choir and
 * the vast organ behind the orchestra, the gallery's colonnade high up, a ribbed dome, and the
 * acoustic "mushrooms" hanging under it. An impression built in code from the hall's best-known
 * features, not a survey of it.
 */

const DOME_BASE = 10;
const ORGAN_ARC = 0.62;
const TIERS = [2.2, 3.4, 4.6];

/** A box front: deep red with a gold rail and a cream band. */
function boxFrontTexture(): THREE.Texture {
  return canvasTexture(256, (ctx) => {
    ctx.fillStyle = '#7d1a22';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#d4a548';
    ctx.fillRect(0, 0, 256, 24);
    ctx.fillStyle = '#e9dcc0';
    ctx.fillRect(0, 200, 256, 22);
    ctx.strokeStyle = '#a0313a';
    ctx.lineWidth = 6;
    ctx.strokeRect(30, 46, 196, 136);
  });
}

/** Inside the boxes, red velvet curtains drawn to the sides. */
function boxWallTexture(): THREE.Texture {
  const texture = canvasTexture(128, (ctx) => {
    ctx.fillStyle = '#3a080d';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#8a1f2a';

    for (const x of [0, 104]) ctx.fillRect(x, 0, 24, 128);
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(36, 4);
  return texture;
}

/** The dome: cream ribs running up to the oculus, panels between them. */
function domeTexture(): THREE.Texture {
  const texture = canvasTexture(512, (ctx) => {
    ctx.fillStyle = '#d9cdb2';
    ctx.fillRect(0, 0, 512, 512);
    ctx.fillStyle = '#b8a47e';

    for (let x = 0; x < 512; x += 32) ctx.fillRect(x, 0, 6, 512);
    for (let y = 40; y < 512; y += 70) ctx.fillRect(0, y, 512, 4);
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.set(2, 1);
  return texture;
}

export function buildRoyalAlbertHall(_ctx: VenueContext): VenueBuild {
  const group = new THREE.Group();
  const front = boxFrontTexture();
  const boxWall = boxWallTexture();
  const dome = domeTexture();
  const textures = [front, boxWall, dome];

  const gold = new THREE.MeshStandardMaterial({ color: '#c9a14a', roughness: 0.35, metalness: 1 });

  // Three tiers of boxes round the hall, broken only by the organ and choir.
  group.add(
    buildBoxTiers({
      sides: [[Math.PI + ORGAN_ARC, 3 * Math.PI - ORGAN_ARC]],
      tiers: TIERS,
      depth: 0.9,
      frontHeight: 0.6,
      boxWidth: 1.6,
      frontMap: front,
      wallMap: boxWall,
      wallTop: DOME_BASE,
      soffitColor: '#2a0508',
      partition: gold,
      lamps: 'centres',
    }),
  );

  // The wall behind the organ and choir.
  const back = new THREE.Mesh(
    wallGeometry(DOME_BASE, Math.PI - ORGAN_ARC - 0.01, Math.PI + ORGAN_ARC + 0.01),
    new THREE.MeshStandardMaterial({ color: '#4a2a1a', roughness: 0.8, side: THREE.BackSide }),
  );
  group.add(back);

  // The choir, rising behind the orchestra under the organ.
  const choirFront = new THREE.MeshStandardMaterial({ color: '#7d1a22', roughness: 0.7 });
  const choirDeck = new THREE.MeshStandardMaterial({ color: '#4a2a1a', roughness: 0.8 });
  group.add(
    buildTerrace({
      from: Math.PI - ORGAN_ARC,
      to: Math.PI + ORGAN_ARC,
      inner: 12.2,
      outer: 13.45,
      y: 2.6,
      front: choirFront,
      deck: choirDeck,
      seat: '#8a1f2a',
      seed: 3,
    }),
  );

  // The organ: a wall of tall silver pipes in a dark case.
  group.add(
    buildOrgan({
      at: Math.PI,
      span: 1.15,
      radius: R - 0.6,
      base: 4.3,
      height: 5.4,
      towers: 7,
      pipe: new THREE.MeshStandardMaterial({ color: '#c9ccd2', roughness: 0.35, metalness: 0.65 }),
      case: new THREE.MeshStandardMaterial({
        color: '#6a4a32',
        roughness: 0.6,
        side: THREE.DoubleSide,
      }),
    }),
  );

  // The gallery: a colonnade running round under the dome.
  const columns = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.16, 0.18, 2.2, 10),
    new THREE.MeshStandardMaterial({ color: '#e9dcc0', roughness: 0.6 }),
    72,
  );
  const m = new THREE.Matrix4();

  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    m.makeTranslation(onWall(R - 0.5, a, 7.9));
    columns.setMatrixAt(i, m);
  }
  group.add(columns);
  for (const y of [6.75, 9.05]) {
    const ledge = new THREE.Mesh(
      new THREE.CylinderGeometry(R - 0.4, R - 0.4, 0.25, 96, 1, true),
      new THREE.MeshStandardMaterial({ color: '#e9dcc0', roughness: 0.6, side: THREE.DoubleSide }),
    );
    ledge.position.y = y;
    group.add(ledge);
  }

  // The dome, low and ribbed, with the oculus at its crown.
  const domeMesh = new THREE.Mesh(
    new THREE.SphereGeometry(R + 0.05, 64, 24, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.32, 1),
    new THREE.MeshStandardMaterial({ map: dome, roughness: 0.8, side: THREE.BackSide }),
  );
  domeMesh.position.y = DOME_BASE;
  group.add(domeMesh);
  const oculus = new THREE.Mesh(
    new THREE.CircleGeometry(1.6, 32).rotateX(Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#fff6dc', emissive: '#ffe7b0', emissiveIntensity: 1 }),
  );
  oculus.position.y = DOME_BASE + R * 0.32 - 0.05;
  group.add(oculus);

  // The mushrooms: dished acoustic diffusers hung in rings under the dome.
  const rand = seeded(19);
  const diffusers: THREE.Matrix4[] = [];

  for (let ring = 0; ring < 4; ring++) {
    const radius = 2.2 + ring * 2.3;
    const count = 6 + ring * 7;

    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2 + ring * 0.3;
      const p = new THREE.Vector3(radius * Math.sin(a), 8.4 + rand() * 1.1, radius * Math.cos(a));
      diffusers.push(new THREE.Matrix4().makeTranslation(p));
    }
  }

  const mushrooms = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.75, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2)
      .scale(1, 0.32, 1)
      .rotateX(Math.PI),
    new THREE.MeshStandardMaterial({
      color: '#c7ccd4',
      roughness: 0.35,
      metalness: 0.3,
      side: THREE.DoubleSide,
    }),
    diffusers.length,
  );
  diffusers.forEach((d, i) => mushrooms.setMatrixAt(i, d));
  group.add(mushrooms);

  group.add(buildStalls({ carpet: '#5a1a1e', seat: '#8a1f2a', frame: '#4a2a1a' }));

  const wash = new THREE.PointLight('#ffd9a8', 70, 24, 2);
  wash.position.set(0, 7.5, -6);
  const house = new THREE.PointLight('#ffd7a0', 50, 22, 2);
  house.position.set(0, 7, 6);
  group.add(wash, house);

  return {
    group,
    textures,
    background: '#120808',
    fog: { color: '#120808', near: 20, far: 46 },
    environmentIntensity: 0.32,
    exposure: 1,
  };
}
