import * as THREE from 'three';

import { canvasTexture } from '../materials';
import {
  R,
  buildBoxTiers,
  buildCeiling,
  buildChandelier,
  buildOrgan,
  buildStalls,
  buildTerrace,
  onWall,
  wallGeometry,
} from './auditorium';
import type { VenueBuild, VenueContext } from './types';

/**
 * A stylised Concertgebouw main hall: ivory walls under a red frieze of composers' names in
 * gold, the famous staircase coming down behind the orchestra, the organ above it, seats behind
 * the players, a balcony all round, and crystal chandeliers. An impression built in code from the
 * hall's best-known features, not a survey of it.
 */

const CEILING = 10;
const FRIEZE = 5.4;
const COMPOSERS = [
  'BACH',
  'HANDEL',
  'HAYDN',
  'MOZART',
  'BEETHOVEN',
  'SCHUBERT',
  'WEBER',
  'MENDELSSOHN',
  'SCHUMANN',
  'CHOPIN',
  'BERLIOZ',
  'LISZT',
  'WAGNER',
  'VERDI',
  'BRAHMS',
  'BRUCKNER',
  'TCHAIKOVSKY',
  'DVOŘÁK',
  'GRIEG',
  'MAHLER',
  'SWEELINCK',
  'GLUCK',
  'PURCELL',
  'MONTEVERDI',
];

/** Ivory walls with pale panels and slim gold lines. */
function wallTexture(): THREE.Texture {
  const texture = canvasTexture(256, (ctx) => {
    ctx.fillStyle = '#ece4d0';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#c9a65a';
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, 208, 208);
    ctx.strokeStyle = '#d8ceb6';
    ctx.lineWidth = 8;
    ctx.strokeRect(44, 44, 168, 168);
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(26, 3);
  return texture;
}

/** The frieze: composers' names in gold capitals on a deep red band. */
function friezeTexture(): THREE.Texture {
  const texture = canvasTexture(4096, (ctx) => {
    ctx.canvas.height = 128;
    ctx.fillStyle = '#7a1a22';
    ctx.fillRect(0, 0, 4096, 128);
    ctx.fillStyle = '#c9a14a';
    ctx.fillRect(0, 0, 4096, 10);
    ctx.fillRect(0, 118, 4096, 10);
    ctx.font = 'bold 54px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const slot = 4096 / COMPOSERS.length;
    COMPOSERS.forEach((name, i) => {
      ctx.fillStyle = '#e8c76a';
      ctx.fillText(name, slot * (i + 0.5), 66, slot - 24);
    });
  });
  texture.wrapS = THREE.RepeatWrapping;
  // Seen from inside the band, the texture runs right to left: flip it so the names read.
  texture.repeat.x = -1;
  return texture;
}

/** A balcony front: ivory with a gold rail and a fine pattern. */
function balconyTexture(): THREE.Texture {
  return canvasTexture(256, (ctx) => {
    ctx.fillStyle = '#efe7d3';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#c9a14a';
    ctx.fillRect(0, 0, 256, 22);
    ctx.strokeStyle = '#cbb98f';
    ctx.lineWidth = 3;

    for (let x = 16; x < 256; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 50);
      ctx.lineTo(x + 16, 200);
      ctx.lineTo(x + 32, 50);
      ctx.stroke();
    }
  });
}

/** The ceiling: white, with gold-lined coffers. */
function ceilingTexture(): THREE.Texture {
  const texture = canvasTexture(256, (ctx) => {
    ctx.fillStyle = '#f2ecdf';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#c9a65a';
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, 236, 236);
    ctx.strokeStyle = '#dcd2bc';
    ctx.lineWidth = 14;
    ctx.strokeRect(36, 36, 184, 184);
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(7, 7);
  return texture;
}

/** The staircase down behind the orchestra, red carpet up the middle, gold rails either side. */
function buildStaircase(gold: THREE.Material): THREE.Group {
  const stairs = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: '#e6dcc6', roughness: 0.6 });
  const carpet = new THREE.MeshStandardMaterial({ color: '#8a1f2a', roughness: 0.9 });
  const steps = 12;
  const width = 2.6;

  for (let k = 0; k < steps; k++) {
    const y = 0.6 + k * 0.3;
    const r = 11.9 + k * 0.13;
    const step = new THREE.Group();
    step.position.copy(onWall(r, Math.PI, y));
    step.lookAt(0, y, 0);
    const block = new THREE.Mesh(new THREE.BoxGeometry(width, 0.3, 0.6), stone);
    block.position.z = -0.25;
    const runner = new THREE.Mesh(new THREE.BoxGeometry(width * 0.5, 0.02, 0.6), carpet);
    runner.position.set(0, 0.16, -0.25);
    step.add(block, runner);
    stairs.add(step);
  }

  // Rails down both sides.
  for (const side of [-1, 1]) {
    const top = onWall(13.4, Math.PI, 4.1);
    const bottom = onWall(11.9, Math.PI, 1);
    const along = top.clone().sub(bottom);
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, along.length(), 8), gold);
    rail.position.copy(bottom.clone().add(top).multiplyScalar(0.5));
    rail.position.x += side * (width / 2 + 0.05);
    rail.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.normalize());
    stairs.add(rail);
  }

  // The doorway at the top, dark beyond.
  const door = new THREE.Mesh(
    new THREE.PlaneGeometry(2.4, 1.8),
    new THREE.MeshStandardMaterial({ color: '#1a120c', roughness: 1 }),
  );
  door.position.copy(onWall(R - 0.04, Math.PI, 4.6));
  door.lookAt(0, 4.6, 0);
  stairs.add(door);
  return stairs;
}

export function buildConcertgebouw(_ctx: VenueContext): VenueBuild {
  const group = new THREE.Group();
  const walls = wallTexture();
  const frieze = friezeTexture();
  const balcony = balconyTexture();
  const ceilingMap = ceilingTexture();
  const textures = [walls, frieze, balcony, ceilingMap];

  const gold = new THREE.MeshStandardMaterial({ color: '#c9a14a', roughness: 0.35, metalness: 1 });
  const ivory = new THREE.MeshStandardMaterial({
    map: walls,
    roughness: 0.7,
    side: THREE.BackSide,
  });

  const wall = new THREE.Mesh(wallGeometry(CEILING, 0, Math.PI * 2), ivory);
  wall.receiveShadow = true;
  group.add(wall);

  // The frieze of composers, all the way round.
  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(R - 0.05, R - 0.05, 0.62, 128, 1, true),
    new THREE.MeshStandardMaterial({ map: frieze, roughness: 0.6, side: THREE.BackSide }),
  );
  band.position.y = FRIEZE;
  group.add(band);

  group.add(buildStaircase(gold));

  // The organ above the stairs.
  group.add(
    buildOrgan({
      at: Math.PI,
      span: 0.75,
      radius: R - 0.7,
      base: 5.5,
      height: 3.8,
      towers: 5,
      pipe: new THREE.MeshStandardMaterial({ color: '#d8d6d0', roughness: 0.35, metalness: 0.65 }),
      case: new THREE.MeshStandardMaterial({
        color: '#e6dcc6',
        roughness: 0.5,
        side: THREE.DoubleSide,
      }),
    }),
  );

  // Seats behind the orchestra, either side of the stairs, above the players' heads.
  const front = new THREE.MeshStandardMaterial({ color: '#e6dcc6', roughness: 0.6 });
  const deck = new THREE.MeshStandardMaterial({ color: '#6a4a36', roughness: 0.8 });

  for (const [from, to] of [
    [Math.PI - 1.15, Math.PI - 0.16],
    [Math.PI + 0.16, Math.PI + 1.15],
  ]) {
    group.add(
      buildTerrace({
        from,
        to,
        inner: 12.4,
        outer: 13.45,
        y: 2.7,
        front,
        deck,
        seat: '#8a1f2a',
        seed: Math.round(from * 10),
      }),
    );
  }

  // The balcony round the hall, ivory and gold.
  group.add(
    buildBoxTiers({
      sides: [[Math.PI + 1.25, 3 * Math.PI - 1.25]],
      tiers: [3.3],
      tierGap: 2.1,
      depth: 1.5,
      frontHeight: 0.85,
      boxWidth: 2.6,
      frontMap: balcony,
      wallMap: walls,
      wall: false,
      soffitColor: '#d8ceb6',
      partition: null,
      lamps: 'centres',
    }),
  );

  group.add(buildStalls({ carpet: '#5a3a2e', seat: '#8a1f2a', frame: '#e6dcc6' }));
  group.add(
    buildCeiling(CEILING, new THREE.MeshStandardMaterial({ map: ceilingMap, roughness: 0.7 })),
  );

  for (const [x, z] of [
    [0, -4.5],
    [-5, 0.5],
    [5, 0.5],
    [0, 6],
  ]) {
    group.add(buildChandelier(new THREE.Vector3(x, CEILING, z), 1.6));
  }

  const wash = new THREE.PointLight('#fff0d8', 55, 22, 2);
  wash.position.set(0, 7, -7);
  const house = new THREE.PointLight('#ffe2b8', 45, 20, 2);
  house.position.set(0, 6, 6);
  group.add(wash, house);

  return {
    group,
    textures,
    background: '#16110b',
    fog: { color: '#16110b', near: 20, far: 44 },
    environmentIntensity: 0.35,
    exposure: 1,
  };
}
