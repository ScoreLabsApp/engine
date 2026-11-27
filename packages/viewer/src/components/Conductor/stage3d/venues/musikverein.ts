import * as THREE from 'three';

import { canvasTexture, seeded } from '../materials';
import {
  R,
  STALLS_FLOOR,
  buildBoxTiers,
  buildCeiling,
  buildChandelier,
  buildOrgan,
  buildStalls,
  onWall,
  wallGeometry,
} from './auditorium';
import type { VenueBuild, VenueContext } from './types';

/**
 * A stylised Golden Hall of the Musikverein: gold on every wall, a ring of golden caryatids
 * carrying the balcony, the gilded organ above the orchestra, tall windows, and a coffered
 * ceiling of painted panels hung with crystal chandeliers. An impression built in code from the
 * hall's best-known features, not a survey of it.
 */

const CEILING = 10.5;
/** The caryatids stand on a plinth and hold up the balcony at their heads. */
const PLINTH = 2.1;
const FIGURE = 2.5;
const BALCONY = PLINTH + FIGURE + 0.25;
/** The organ's arc, either side of straight back: no caryatids or balcony there. */
const ORGAN_ARC = 0.5;

/** Gilded wall panels between pilasters, warm cream inside gold frames. */
function wallTexture(): THREE.Texture {
  const texture = canvasTexture(256, (ctx) => {
    ctx.fillStyle = '#b8893a';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#e3c88e';
    ctx.fillRect(28, 20, 200, 216);
    ctx.strokeStyle = '#f0d58f';
    ctx.lineWidth = 6;
    ctx.strokeRect(40, 32, 176, 192);
    ctx.strokeStyle = '#9a7128';
    ctx.lineWidth = 2;
    ctx.strokeRect(50, 42, 156, 172);
    // A rosette in each panel.
    ctx.fillStyle = '#c99a3e';
    ctx.beginPath();
    ctx.arc(128, 128, 22, 0, Math.PI * 2);
    ctx.fill();
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(30, 3);
  return texture;
}

/** The coffered ceiling: a gold grid round painted panels of sky and figures. */
function ceilingTexture(): THREE.Texture {
  const rand = seeded(13);
  const texture = canvasTexture(512, (ctx) => {
    ctx.fillStyle = '#b8893a';
    ctx.fillRect(0, 0, 512, 512);

    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        const px = 14 + x * 125;
        const py = 14 + y * 125;
        const sky = ctx.createLinearGradient(px, py, px, py + 110);
        sky.addColorStop(0, '#8fb0b8');
        sky.addColorStop(1, '#d9c79a');
        ctx.fillStyle = sky;
        ctx.fillRect(px, py, 110, 110);
        ctx.fillStyle = ['#a8463e', '#e6d2b4', '#6c7f5a'][Math.floor(rand() * 3)];
        ctx.beginPath();
        ctx.ellipse(px + 55, py + 60, 18, 34, rand() - 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#f0d58f';
        ctx.lineWidth = 5;
        ctx.strokeRect(px, py, 110, 110);
      }
    }
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 3);
  return texture;
}

/** A balcony front: gold relief on a deeper gold. */
function balconyTexture(): THREE.Texture {
  return canvasTexture(256, (ctx) => {
    ctx.fillStyle = '#a87c30';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#e8c97a';
    ctx.fillRect(0, 0, 256, 30);
    ctx.fillRect(0, 226, 256, 30);
    ctx.strokeStyle = '#f2d78e';
    ctx.lineWidth = 6;

    for (const x of [64, 192]) {
      ctx.beginPath();
      ctx.ellipse(x, 128, 40, 60, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  });
}

/** The balcony's back wall, warm and dim. */
function boxWallTexture(): THREE.Texture {
  const texture = canvasTexture(64, (ctx) => {
    ctx.fillStyle = '#5a3a1a';
    ctx.fillRect(0, 0, 64, 64);
  });
  return texture;
}

/** A caryatid: a draped figure on a plinth, a capital on her head carrying the balcony. */
function caryatidGeometries(): { body: THREE.BufferGeometry[]; plinth: THREE.BufferGeometry } {
  const gown = new THREE.CylinderGeometry(0.2, 0.34, 1.7, 14).translate(0, 0.85, 0);
  const torso = new THREE.CylinderGeometry(0.17, 0.2, 0.55, 12).translate(0, 1.95, 0);
  const head = new THREE.SphereGeometry(0.13, 14, 10).translate(0, 2.33, 0.02);
  const arms = new THREE.TorusGeometry(0.19, 0.04, 6, 14, Math.PI).translate(0, 2.36, 0);
  const capital = new THREE.BoxGeometry(0.62, 0.16, 0.42).translate(0, 2.52, 0);
  return {
    body: [gown, torso, head, arms, capital],
    plinth: new THREE.BoxGeometry(0.75, PLINTH, 0.5).translate(0, PLINTH / 2, 0),
  };
}

export function buildMusikverein(_ctx: VenueContext): VenueBuild {
  const group = new THREE.Group();
  const walls = wallTexture();
  const ceilingMap = ceilingTexture();
  const balcony = balconyTexture();
  const boxWall = boxWallTexture();
  const textures = [walls, ceilingMap, balcony, boxWall];

  const gold = new THREE.MeshStandardMaterial({ color: '#d4a548', roughness: 0.3, metalness: 1 });

  // Gold walls all the way round.
  const wall = new THREE.Mesh(
    wallGeometry(CEILING, 0, Math.PI * 2),
    new THREE.MeshStandardMaterial({
      map: walls,
      roughness: 0.55,
      metalness: 0.2,
      side: THREE.BackSide,
    }),
  );
  wall.receiveShadow = true;
  group.add(wall);

  // The caryatids, round the room on their plinths, except where the organ stands.
  const { body, plinth } = caryatidGeometries();
  const plinthMat = new THREE.MeshStandardMaterial({
    color: '#8a6326',
    roughness: 0.5,
    metalness: 0.4,
  });
  const placements: THREE.Matrix4[] = [];
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const one = new THREE.Vector3(1, 1, 1);
  const step = 0.19;

  for (let a = Math.PI + ORGAN_ARC; a < 3 * Math.PI - ORGAN_ARC - 0.01; a += step) {
    q.setFromAxisAngle(up, a + Math.PI);
    placements.push(new THREE.Matrix4().compose(onWall(R - 0.45, a, STALLS_FLOOR + 0.0), q, one));
  }
  // The stalls are a metre below the stage: the figures stand on the stalls' floor all round.
  for (const geo of body) {
    geo.translate(0, PLINTH, 0);
    const figures = new THREE.InstancedMesh(geo, gold, placements.length);
    placements.forEach((m, i) => figures.setMatrixAt(i, m));
    figures.castShadow = true;
    group.add(figures);
  }

  const plinths = new THREE.InstancedMesh(plinth, plinthMat, placements.length);
  placements.forEach((m, i) => plinths.setMatrixAt(i, m));
  group.add(plinths);

  // The balcony they carry, with its gilded front and lamps.
  group.add(
    buildBoxTiers({
      sides: [[Math.PI + ORGAN_ARC, 3 * Math.PI - ORGAN_ARC]],
      tiers: [STALLS_FLOOR + BALCONY],
      tierGap: 2.2,
      depth: 1.1,
      frontHeight: 0.8,
      boxWidth: 2.4,
      frontMap: balcony,
      wallMap: boxWall,
      wall: false,
      soffitColor: '#8a6326',
      partition: null,
      lamps: 'centres',
    }),
  );

  // The organ over the orchestra: silver pipes in a gilded case.
  group.add(
    buildOrgan({
      at: Math.PI,
      span: 0.9,
      radius: R - 0.9,
      base: 3.5,
      height: 4.4,
      towers: 5,
      pipe: new THREE.MeshStandardMaterial({ color: '#d9d4c7', roughness: 0.35, metalness: 0.65 }),
      case: new THREE.MeshStandardMaterial({
        color: '#c99a4a',
        roughness: 0.45,
        metalness: 0.5,
        side: THREE.DoubleSide,
      }),
    }),
  );

  // Tall windows high on the walls, warm with light from outside.
  const windowMat = new THREE.MeshStandardMaterial({
    color: '#fff1cc',
    emissive: '#ffdf9a',
    emissiveIntensity: 0.9,
  });
  const windowGeo = new THREE.PlaneGeometry(1.1, 2.4);

  for (let a = Math.PI + ORGAN_ARC + 0.25; a < 3 * Math.PI - ORGAN_ARC - 0.2; a += 0.42) {
    const win = new THREE.Mesh(windowGeo, windowMat);
    win.position.copy(onWall(R - 0.05, a, 8.2));
    win.lookAt(0, 8.2, 0);
    group.add(win);
  }

  // The stalls, the painted ceiling, and its chandeliers in two rows.
  group.add(buildStalls({ carpet: '#5a2a1c', seat: '#8a2526', frame: '#b8893a' }));
  group.add(
    buildCeiling(CEILING, new THREE.MeshStandardMaterial({ map: ceilingMap, roughness: 0.6 })),
  );

  for (const [x, z] of [
    [-4, -5],
    [4, -5],
    [-4, 1.5],
    [4, 1.5],
    [-4, 8],
    [4, 8],
  ]) {
    group.add(buildChandelier(new THREE.Vector3(x, CEILING, z), 1.4));
  }

  // Warm light off all that gold.
  const wash = new THREE.PointLight('#ffcf85', 60, 22, 2);
  wash.position.set(0, 6.5, -7);
  const house = new THREE.PointLight('#ffd7a0', 50, 20, 2);
  house.position.set(0, 6, 6);
  group.add(wash, house);

  return {
    group,
    textures,
    background: '#1a1206',
    fog: { color: '#1a1206', near: 20, far: 44 },
    environmentIntensity: 0.4,
    exposure: 1,
  };
}
