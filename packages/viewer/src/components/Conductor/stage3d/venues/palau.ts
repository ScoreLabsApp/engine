import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

import { canvasTexture, seeded } from '../materials';
import {
  R,
  STAGE_FRONT,
  STALLS_FLOOR,
  buildBoxTiers,
  buildCeiling,
  buildStalls,
  onWall,
} from './auditorium';
import type { VenueBuild, VenueContext } from './types';

/**
 * A stylised Palau de la Música Catalana, as the conductor sees it: the curved stage wall in
 * broken-tile mosaic, its eighteen muses (stone above the waist, mosaic below) holding their
 * instruments, the gilded organ above them, tall stained-glass windows either side and a frieze
 * of ceramic roses. Behind the podium: the stalls under two balconies, the side walls of stained
 * glass, the great skylight hanging from the ceiling, and the sculptures either side of the stage
 * front. It's an impression built in code from the hall's well-known features, not a survey of it.
 */

/** The wall's arc, either side of straight back. */
const SPAN = 1.8;
const MUSES = 18;
/** Top of the wooden wall, where the muses stand. */
const BASE = 1.6;
/** Where the organ and the windows start, just above the muses' heads. */
const ORGAN = 4.95;
const CEILING = 10.6;

/** Broken-tile mosaic (trencadís): cream and ochre shards with a few coloured ones. */
function mosaicTexture(): THREE.Texture {
  const rand = seeded(23);
  // Muted, so the orchestra stays the brightest thing on stage.
  const palette = [
    '#cbbd9c',
    '#c4b38f',
    '#d2c5a8',
    '#bfa982',
    '#cbbd9c',
    '#c4b38f',
    '#b59656',
    '#a8743a',
    '#7f9d8c',
    '#b07766',
  ];
  const texture = canvasTexture(512, (ctx) => {
    ctx.fillStyle = '#9a8b70';
    ctx.fillRect(0, 0, 512, 512);
    const cells = 18;
    const cell = 512 / cells;

    for (let i = 0; i < cells; i++) {
      for (let j = 0; j < cells; j++) {
        const cx = (i + 0.5 + (rand() - 0.5) * 0.3) * cell;
        const cy = (j + 0.5 + (rand() - 0.5) * 0.3) * cell;
        const sides = 4 + Math.floor(rand() * 3);
        const turn = rand() * Math.PI;
        ctx.fillStyle = palette[Math.floor(rand() * palette.length)];
        ctx.beginPath();

        for (let k = 0; k < sides; k++) {
          const ang = turn + (k / sides) * Math.PI * 2;
          const rad = cell * (0.38 + rand() * 0.14);
          const x = cx + Math.cos(ang) * rad;
          const y = cy + Math.sin(ang) * rad;
          if (k === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fill();
      }
    }
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(12, 2);
  return texture;
}

/** A muse's skirt: a flared mosaic shape in one colour family, transparent around it. */
function dressTexture(seed: number, colors: string[]): THREE.Texture {
  const rand = seeded(seed);
  return canvasTexture(256, (ctx) => {
    ctx.beginPath();
    ctx.moveTo(98, 0);
    ctx.lineTo(158, 0);
    ctx.bezierCurveTo(182, 90, 214, 180, 226, 246);
    // A wavy hem.
    for (let x = 226; x > 30; x -= 24) ctx.quadraticCurveTo(x - 12, 256, x - 24, 246);
    ctx.bezierCurveTo(42, 180, 74, 90, 98, 0);
    ctx.closePath();
    ctx.clip();

    for (let y = 0; y < 256; y += 9) {
      for (let x = 20; x < 236; x += 9) {
        ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
        ctx.fillRect(x + rand() * 2, y + rand() * 2, 7 + rand() * 2, 7 + rand() * 2);
      }
    }
    // Folds falling from the waist.
    ctx.strokeStyle = 'rgba(40,30,20,0.25)';
    ctx.lineWidth = 3;

    for (let k = 0; k < 5; k++) {
      ctx.beginPath();
      ctx.moveTo(110 + k * 9, 10);
      ctx.lineTo(60 + k * 34, 250);
      ctx.stroke();
    }
  });
}

/** Leaded stained glass: small panes in blues, greens and amber round a flower. */
function glassTexture(): THREE.Texture {
  const rand = seeded(41);
  const panes = ['#2f6fa8', '#3f8f7a', '#7fb7c9', '#e0a63a', '#5a9a52', '#2d4f8c', '#f2d37a'];
  return canvasTexture(256, (ctx) => {
    ctx.fillStyle = '#1b1712';
    ctx.fillRect(0, 0, 256, 256);
    const step = 16;

    for (let y = 0; y < 256; y += step) {
      for (let x = 0; x < 256; x += step) {
        ctx.fillStyle = panes[Math.floor(rand() * panes.length)];
        ctx.fillRect(x + 1.5, y + 1.5, step - 3, step - 3);
      }
    }

    // The flower in the middle, and an amber border.
    const petals = 8;

    for (let k = 0; k < petals; k++) {
      const a = (k / petals) * Math.PI * 2;
      ctx.fillStyle = k % 2 ? '#d2483a' : '#e9774a';
      ctx.beginPath();
      ctx.ellipse(128 + Math.cos(a) * 34, 120 + Math.sin(a) * 34, 26, 13, a, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#1b1712';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    ctx.fillStyle = '#f6d36b';
    ctx.beginPath();
    ctx.arc(128, 120, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d99a2b';
    ctx.lineWidth = 12;
    ctx.strokeRect(6, 6, 244, 244);
  });
}

/** A window with a rounded top, `w` wide and `h` tall, its UVs spanning the whole shape. */
function archGeometry(w: number, h: number): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, 0);
  shape.lineTo(w / 2, 0);
  shape.lineTo(w / 2, h - w / 2);
  shape.absarc(0, h - w / 2, w / 2, 0, Math.PI, false);
  shape.lineTo(-w / 2, 0);
  const g = new THREE.ShapeGeometry(shape, 16);
  const pos = g.getAttribute('position');
  const uv = g.getAttribute('uv');

  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / w + 0.5, pos.getY(i) / h);
  return g;
}

/**
 * The side walls: tall windows between brick piers, mostly pale amber glass in a coloured
 * border, a flower at the top of each.
 */
function sideGlassTexture(): THREE.Texture {
  const rand = seeded(53);
  const texture = canvasTexture(256, (ctx) => {
    ctx.fillStyle = '#6e3220';
    ctx.fillRect(0, 0, 256, 256);
    const x0 = 40;
    const w = 176;

    // Large panes of warm, pale glass, each a little different.
    for (let y = 18; y < 250; y += 29) {
      for (let x = x0; x < x0 + w; x += 44) {
        const tone = 190 + Math.floor(rand() * 40);
        ctx.fillStyle = `rgb(${tone + 20}, ${tone - 5}, ${tone - 70})`;
        ctx.fillRect(x + 2, y + 2, 40, 25);
      }
    }
    // The coloured border, and a flower at the top.
    ctx.strokeStyle = '#3f8f7a';
    ctx.lineWidth = 8;
    ctx.strokeRect(x0 + 2, 16, w - 4, 236);
    ctx.strokeStyle = '#2f6fa8';
    ctx.lineWidth = 3;
    ctx.strokeRect(x0 + 9, 23, w - 18, 222);

    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      ctx.fillStyle = '#c4566a';
      ctx.beginPath();
      ctx.ellipse(128 + Math.cos(a) * 16, 52 + Math.sin(a) * 16, 13, 7, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#f2d37a';
    ctx.beginPath();
    ctx.arc(128, 52, 8, 0, Math.PI * 2);
    ctx.fill();
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(16, 1);
  return texture;
}

/** A balcony front: cream with ceramic flowers, under a wooden rail. */
function balconyTexture(): THREE.Texture {
  return canvasTexture(256, (ctx) => {
    ctx.fillStyle = '#e6d6b4';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#6a4024';
    ctx.fillRect(0, 0, 256, 30);
    ctx.fillStyle = '#c9a14a';
    ctx.fillRect(0, 30, 256, 6);

    for (const [x, c] of [
      [64, '#d9667a'],
      [192, '#e0a63a'],
    ] as const) {
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.ellipse(x + Math.cos(a) * 22, 140 + Math.sin(a) * 22, 18, 10, a, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#4f8a3c';
      ctx.beginPath();
      ctx.ellipse(x, 200, 40, 10, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

/** The skylight, unrolled: blue at the rim with a ring of figures, gold at the heart. */
function skylightTexture(): THREE.Texture {
  const rand = seeded(71);
  return canvasTexture(512, (ctx) => {
    // The canvas top is the rim; its bottom is the middle of the bowl.
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#2d5f9c');
    grad.addColorStop(0.45, '#6fa6c9');
    grad.addColorStop(0.7, '#f2cf72');
    grad.addColorStop(1, '#f7a83a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // Small panes across it, and leading running to the middle.
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = `rgba(255,255,255,${rand() * 0.18})`;
      ctx.fillRect(rand() * 512, rand() * 512, 10, 10);
    }
    ctx.strokeStyle = 'rgba(40,30,20,0.6)';
    ctx.lineWidth = 3;

    for (let x = 0; x < 512; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 512);
      ctx.stroke();
    }
    // The ring of maidens round the rim.
    ctx.fillStyle = '#efe2c4';

    for (let x = 16; x < 512; x += 32) {
      ctx.beginPath();
      ctx.ellipse(x, 120, 7, 30, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

/** The ceiling: cream between ribs, ceramic roses all over. */
function ceilingTexture(): THREE.Texture {
  const rand = seeded(83);
  const texture = canvasTexture(512, (ctx) => {
    ctx.fillStyle = '#e2d2ae';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = '#b07446';
    ctx.lineWidth = 8;

    for (let k = 0; k <= 512; k += 128) {
      ctx.beginPath();
      ctx.moveTo(k, 0);
      ctx.lineTo(k, 512);
      ctx.moveTo(0, k);
      ctx.lineTo(512, k);
      ctx.stroke();
    }
    for (let i = 0; i < 70; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      ctx.fillStyle = rand() < 0.7 ? '#d9667a' : '#e0a63a';
      ctx.beginPath();
      ctx.arc(x, y, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4f8a3c';
      ctx.beginPath();
      ctx.ellipse(x + 10, y + 6, 8, 3, 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 3);
  return texture;
}

export function buildPalau({ mats }: VenueContext): VenueBuild {
  const group = new THREE.Group();
  const mosaic = mosaicTexture();
  const glass = glassTexture();
  const dressColors = [
    ['#2f8f86', '#5fb3a5', '#9cd0c3', '#e0c56a'],
    ['#c4566a', '#e08a95', '#f2c1b8', '#e0c56a'],
    ['#d9a032', '#efc76a', '#f5e2a8', '#b86f2a'],
    ['#2f5f9f', '#5f8fcf', '#a9c6e8', '#e0c56a'],
    ['#4f8a3c', '#86b86a', '#c4dca8', '#e0c56a'],
    ['#7a5aa0', '#a68ac6', '#d6c6e6', '#e0c56a'],
  ];
  const dresses = dressColors.map((c, i) => dressTexture(60 + i, c));
  const sideGlass = sideGlassTexture();
  const balconyMap = balconyTexture();
  const skylightMap = skylightTexture();
  const ceilingMap = ceilingTexture();
  const textures = [mosaic, glass, ...dresses, sideGlass, balconyMap, skylightMap, ceilingMap];

  const gold = new THREE.MeshStandardMaterial({ color: '#c9a14a', roughness: 0.35, metalness: 1 });
  const stone = new THREE.MeshStandardMaterial({ color: '#eee6d6', roughness: 0.75 });

  // The wall: warm wood up to the muses, mosaic above, with gilded mouldings between.
  const wood = mats.wall.clone();
  wood.color.set('#b07446');
  wood.side = THREE.BackSide;
  const wainscot = new THREE.Mesh(
    new THREE.CylinderGeometry(R, R, BASE - STALLS_FLOOR, 72, 1, true, Math.PI - SPAN, SPAN * 2),
    wood,
  );
  wainscot.position.y = (BASE + STALLS_FLOOR) / 2;
  wainscot.receiveShadow = true;
  group.add(wainscot);

  const wall = new THREE.Mesh(
    new THREE.CylinderGeometry(R, R, 12 - BASE, 96, 1, true, Math.PI - SPAN, SPAN * 2),
    new THREE.MeshStandardMaterial({
      map: mosaic,
      color: '#c9bba0',
      roughness: 0.7,
      side: THREE.BackSide,
    }),
  );
  wall.position.y = (12 + BASE) / 2;
  wall.receiveShadow = true;
  group.add(wall);

  const moulding = new THREE.CylinderGeometry(
    R - 0.06,
    R - 0.06,
    0.16,
    96,
    1,
    true,
    Math.PI - SPAN,
    SPAN * 2,
  );
  const goldInside = gold.clone();
  goldInside.side = THREE.DoubleSide;

  for (const y of [BASE + 0.02, ORGAN - 0.25, 9.6]) {
    const band = new THREE.Mesh(moulding, goldInside);
    band.position.y = y;
    group.add(band);
  }

  // The muses: stone from the waist up, mosaic skirts on the wall, each with an instrument.
  const torsoGeo = new THREE.CylinderGeometry(0.15, 0.21, 0.52, 14);
  const headGeo = new THREE.SphereGeometry(0.12, 16, 12);
  const bunGeo = new THREE.SphereGeometry(0.09, 12, 10);
  const crownGeo = new THREE.TorusGeometry(0.1, 0.014, 6, 20);
  const skirtGeo = new THREE.PlaneGeometry(0.85, 1.35);
  const instruments = [
    new THREE.TorusGeometry(0.13, 0.014, 6, 18, Math.PI), // lyre
    new THREE.CylinderGeometry(0.012, 0.012, 0.5, 8).rotateZ(1.15), // flute
    new THREE.CylinderGeometry(0.12, 0.12, 0.035, 20).rotateX(Math.PI / 2), // tambourine
    new THREE.SphereGeometry(0.1, 12, 10).scale(0.75, 1.6, 0.35), // fiddle
  ];
  const skirts = dresses.map(
    (map) =>
      new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, roughness: 0.5, transparent: false }),
  );

  for (let i = 0; i < MUSES; i++) {
    const a = Math.PI - 1.3 + (i / (MUSES - 1)) * 2.6;
    const muse = new THREE.Group();
    muse.position.copy(onWall(R - 0.05, a, BASE + 0.05));
    muse.lookAt(0, BASE + 0.05, 0);
    // Larger than life, as on the real wall.
    muse.scale.setScalar(1.4);

    const skirt = new THREE.Mesh(skirtGeo, skirts[i % skirts.length]);
    skirt.position.set(0, 0.68, 0.01);
    const torso = new THREE.Mesh(torsoGeo, stone);
    torso.position.set(0, 1.6, 0.12);
    torso.scale.z = 0.7;
    const head = new THREE.Mesh(headGeo, stone);
    head.position.set(0, 1.99, 0.17);
    const bun = new THREE.Mesh(bunGeo, stone);
    bun.position.set(0, 2.04, 0.07);
    const crown = new THREE.Mesh(crownGeo, gold);
    crown.position.set(0, 2.08, 0.15);
    crown.rotation.x = Math.PI / 2;
    const held = new THREE.Mesh(instruments[i % instruments.length], gold);
    held.position.set(i % 2 ? 0.1 : -0.1, 1.55, 0.3);
    held.rotation.z = (i % 2 ? -1 : 1) * 0.3;

    for (const m of [torso, head, bun, held]) m.castShadow = true;
    muse.add(skirt, torso, head, bun, crown, held);
    group.add(muse);
  }

  // The organ above them: gilded towers of pipes on a balustrade, a dark case behind.
  const caseMat = mats.darkVarnish.clone();
  caseMat.side = THREE.DoubleSide;
  const organCase = new THREE.Mesh(
    new THREE.CylinderGeometry(R - 0.12, R - 0.12, 4.4, 32, 1, true, Math.PI - 0.33, 0.66),
    caseMat,
  );
  organCase.position.y = ORGAN + 2;
  group.add(organCase);

  const balustrade = new THREE.Mesh(
    new THREE.CylinderGeometry(R - 0.7, R - 0.7, 0.45, 40, 1, true, Math.PI - 0.36, 0.72),
    goldInside,
  );
  balustrade.position.y = ORGAN + 0.1;
  group.add(balustrade);

  const pipes: THREE.BufferGeometry[] = [];
  const finials: THREE.BufferGeometry[] = [];
  const towers = [-2, -1, 0, 1, 2];

  for (const k of towers) {
    const tall = [3.4, 2.7, 2.1][Math.abs(k)];
    const center = Math.PI + k * 0.115;
    const count = Math.abs(k) === 0 ? 9 : 7;

    for (let p = 0; p < count; p++) {
      const u = p / (count - 1) - 0.5;
      // Each tower peaks in the middle and fans slightly forward.
      const h = tall * (1 - Math.abs(u) * 0.55);
      const r = 0.07 + (1 - Math.abs(u)) * 0.035;
      const at = onWall(R - 0.55 - (0.5 - Math.abs(u)) * 0.25, center + u * 0.07, ORGAN + 0.25);
      const pipe = new THREE.CylinderGeometry(r, r, h, 12);
      pipe.translate(at.x, at.y + h / 2 + 0.2, at.z);
      const foot = new THREE.ConeGeometry(r, 0.4, 12).rotateX(Math.PI);
      foot.translate(at.x, at.y + 0.2, at.z);
      pipes.push(pipe, foot);
    }

    const top = onWall(R - 0.5, center, ORGAN + 0.45 + tall);
    const finial = new THREE.SphereGeometry(0.13, 12, 10);
    finial.translate(top.x, top.y, top.z);
    finials.push(finial);
  }

  const pipeGeo = mergeGeometries(pipes);
  const finialGeo = mergeGeometries(finials);
  [...pipes, ...finials].forEach((g) => g.dispose());
  if (pipeGeo)
    group.add(
      new THREE.Mesh(
        pipeGeo,
        new THREE.MeshStandardMaterial({ color: '#d8c79a', roughness: 0.3, metalness: 1 }),
      ),
    );
  if (finialGeo) group.add(new THREE.Mesh(finialGeo, gold));

  // Stained-glass windows either side of the organ, lit from outside.
  const windowGeo = archGeometry(2.1, 3.3);
  const frameGeo = archGeometry(2.4, 3.5);
  const glassMat = new THREE.MeshStandardMaterial({
    map: glass,
    emissive: '#ffffff',
    emissiveMap: glass,
    emissiveIntensity: 0.85,
    roughness: 0.3,
  });

  for (const side of [-1, 1]) {
    for (let j = 0; j < 4; j++) {
      const a = Math.PI + side * (0.45 + j * 0.24);
      const win = new THREE.Group();
      win.position.copy(onWall(R - 0.04, a, ORGAN));
      win.lookAt(0, ORGAN, 0);
      const frame = new THREE.Mesh(frameGeo, gold);
      frame.position.set(0, -0.1, 0.005);
      const pane = new THREE.Mesh(windowGeo, glassMat);
      pane.position.z = 0.02;
      win.add(frame, pane);
      group.add(win);
    }
  }

  // The frieze of ceramic roses along the top of the wall.
  const roseCount = 64;
  const roses = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.17, 12, 8).scale(1, 1, 0.6),
    new THREE.MeshStandardMaterial({ color: '#d9667a', roughness: 0.45 }),
    roseCount,
  );
  const leaves = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.13, 8, 6).scale(1.8, 0.7, 0.3),
    new THREE.MeshStandardMaterial({ color: '#4f8a3c', roughness: 0.5 }),
    roseCount,
  );
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i < roseCount; i++) {
    const a = Math.PI - SPAN + 0.05 + (i / (roseCount - 1)) * (SPAN * 2 - 0.1);
    q.setFromAxisAngle(up, a + Math.PI);
    m.compose(onWall(R - 0.12, a, 10.1), q, new THREE.Vector3(1, 1, 1));
    roses.setMatrixAt(i, m);
    m.compose(onWall(R - 0.08, a, 9.85), q, new THREE.Vector3(1, 1, 1));
    leaves.setMatrixAt(i, m);
  }
  group.add(roses, leaves);

  // Behind the podium: two balconies in front of walls of stained glass, the stalls below.
  group.add(
    buildBoxTiers({
      sides: [[Math.PI + SPAN, 3 * Math.PI - SPAN]],
      tiers: [3, 6.2],
      depth: 1.4,
      frontHeight: 0.85,
      boxWidth: 2.4,
      frontMap: balconyMap,
      wallMap: sideGlass,
      wallTop: CEILING,
      wallGlow: 0.4,
      soffitColor: '#3a2618',
      partition: null,
      lamps: 'none',
    }),
  );
  group.add(buildStalls({ carpet: '#5a2a1e', seat: '#9a3b2a', frame: '#6a4024' }));

  // The ceiling of ceramic roses, and the skylight: a bowl of glass, gold at its heart.
  group.add(
    buildCeiling(CEILING, new THREE.MeshStandardMaterial({ map: ceilingMap, roughness: 0.7 })),
  );
  const skylight = new THREE.Mesh(
    new THREE.SphereGeometry(3.4, 48, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(
      1,
      0.5,
      1,
    ),
    new THREE.MeshStandardMaterial({
      map: skylightMap,
      emissive: '#ffffff',
      emissiveMap: skylightMap,
      emissiveIntensity: 0.9,
      roughness: 0.3,
      side: THREE.DoubleSide,
    }),
  );
  skylight.position.set(0, CEILING, 5.5);
  group.add(skylight);
  const skyRing = new THREE.Mesh(new THREE.TorusGeometry(3.45, 0.12, 8, 64), gold);
  skyRing.rotation.x = Math.PI / 2;
  skyRing.position.set(0, CEILING - 0.05, 5.5);
  group.add(skyRing);

  // The sculptures framing the stage front: a bust under a willow on the left (folk song), a
  // bust under billowing clouds on the right (the great composers).
  for (const side of [-1, 1]) {
    const x = side * 11.6;
    const pier = new THREE.Mesh(new THREE.BoxGeometry(1.4, 7.5 - STALLS_FLOOR, 1.4), stone);
    pier.position.set(x, (7.5 + STALLS_FLOOR) / 2, STAGE_FRONT);
    pier.castShadow = true;
    const bust = new THREE.Group();
    bust.position.set(x - side * 0.2, 4.4, STAGE_FRONT - 0.2);
    const shoulders = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 16, 10).scale(1.3, 0.8, 0.8),
      stone,
    );
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), stone);
    head.position.y = 0.55;
    bust.add(shoulders, head);
    const cloud = new THREE.Group();
    const rand = seeded(side > 0 ? 7 : 11);
    const willow = new THREE.MeshStandardMaterial({ color: '#8f9a82', roughness: 0.8 });

    for (let k = 0; k < 14; k++) {
      const puff = new THREE.Mesh(
        new THREE.SphereGeometry(0.35 + rand() * 0.45, 12, 10),
        side < 0 ? willow : stone,
      );
      puff.position.set(
        (rand() - 0.5) * 2.2 - side * 0.8,
        5.4 + rand() * 2.2,
        (rand() - 0.5) * 1.2,
      );
      cloud.add(puff);
    }
    cloud.position.set(x, 0, STAGE_FRONT);
    group.add(pier, bust, cloud);
  }

  // Warm light off the gold and mosaic, and a little colour from the glass.
  const wash = new THREE.PointLight('#ffb36b', 75, 24, 2);
  wash.position.set(0, 7, -8.5);
  group.add(wash);

  for (const side of [-1, 1]) {
    const tint = new THREE.PointLight('#6fc1b0', 16, 11, 2);
    tint.position.set(side * 7.5, 6.5, -8.5);
    group.add(tint);
  }

  // Daylight down through the skylight onto the stalls.
  const sky = new THREE.PointLight('#ffd27a', 40, 16, 2);
  sky.position.set(0, CEILING - 2, 5.5);
  group.add(sky);

  return {
    group,
    textures,
    background: '#160f09',
    fog: { color: '#160f09', near: 18, far: 40 },
    environmentIntensity: 0.3,
    exposure: 0.95,
  };
}
