import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

import { canvasTexture, seeded } from '../materials';
import { R, buildStalls, buildTerrace, onWall, wallGeometry } from './auditorium';
import type { VenueBuild, VenueContext } from './types';

/**
 * A stylised Walt Disney Concert Hall: Douglas-fir wood on every wall, the ceiling billowing in
 * wooden sails, the organ's pipes splaying out behind the orchestra like a bunch of straws, seats
 * on terraces all round, and upholstery printed with bright flowers. An impression built in code
 * from the hall's best-known features, not a survey of it.
 */

const CEILING = 13;
/** The flowered upholstery, one bright colour per seat. */
const FLOWERS = ['#d9534f', '#e8a23a', '#f0c84a', '#6aa84f', '#3d85c6', '#a64d79', '#e06666'];

/** Douglas fir: warm planks with a fine grain. */
function firTexture(): THREE.Texture {
  const rand = seeded(83);
  const texture = canvasTexture(256, (ctx) => {
    ctx.fillStyle = '#c88b55';
    ctx.fillRect(0, 0, 256, 256);

    for (let x = 0; x < 256; x += 32) {
      ctx.fillStyle = `rgba(${150 + rand() * 40},${90 + rand() * 30},50,0.35)`;
      ctx.fillRect(x, 0, 32, 256);
      ctx.fillStyle = 'rgba(80,45,20,0.35)';
      ctx.fillRect(x, 0, 1.5, 256);
    }
    ctx.strokeStyle = 'rgba(110,60,25,0.18)';
    ctx.lineWidth = 1;

    for (let i = 0; i < 80; i++) {
      const x = rand() * 256;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + 6, 80, x - 6, 170, x + 3, 256);
      ctx.stroke();
    }
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(26, 3);
  return texture;
}

/** A ceiling sail: a wide panel of wood, bowed into a wave. */
function sailGeometry(width: number, depth: number, swell: number): THREE.PlaneGeometry {
  const g = new THREE.PlaneGeometry(width, depth, 32, 12);
  const pos = g.getAttribute('position');

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    pos.setZ(i, swell * Math.sin((x / width) * Math.PI * 1.5) * Math.cos((y / depth) * Math.PI));
  }
  g.computeVertexNormals();
  return g;
}

/** The organ: wooden and metal pipes fanning out at all angles from a case behind the players. */
function buildOrgan(fir: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const rand = seeded(91);
  const wood: THREE.BufferGeometry[] = [];
  const metal: THREE.BufferGeometry[] = [];
  const base = onWall(R - 0.9, Math.PI, 3.1);

  for (let i = 0; i < 56; i++) {
    const u = i / 55 - 0.5;
    const h = 2.4 + (1 - Math.abs(u) * 1.6) * 3.6 + rand() * 1.2;
    const wooden = i % 3 !== 0;
    const g = wooden
      ? new THREE.BoxGeometry(0.42, h, 0.42)
      : new THREE.CylinderGeometry(0.13, 0.13, h, 12);
    g.translate(0, h / 2, 0);
    // Splayed: leaning out from the middle and a little towards the hall, every one different.
    g.rotateZ(-u * 0.9 + (rand() - 0.5) * 0.25);
    g.rotateX(0.12 + rand() * 0.15);
    g.translate(base.x + u * 5.2, base.y, base.z + Math.abs(u) * 0.6);
    (wooden ? wood : metal).push(g);
  }

  const woodGeo = mergeGeometries(wood);
  const metalGeo = mergeGeometries(metal);
  [...wood, ...metal].forEach((g) => g.dispose());
  if (woodGeo) group.add(new THREE.Mesh(woodGeo, fir));
  if (metalGeo)
    group.add(
      new THREE.Mesh(
        metalGeo,
        new THREE.MeshStandardMaterial({ color: '#cfd2d6', roughness: 0.25, metalness: 1 }),
      ),
    );
  // The case below them.
  const caseBox = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.2, 1), fir);
  caseBox.position.set(base.x, base.y - 0.4, base.z + 0.2);
  group.add(caseBox);
  const light = new THREE.PointLight('#ffe3b8', 35, 10, 2);
  light.position.set(base.x, base.y + 3, base.z + 3);
  group.add(light);
  return group;
}

export function buildDisneyHall(_ctx: VenueContext): VenueBuild {
  const group = new THREE.Group();
  const fir = firTexture();
  const textures = [fir];
  const firMat = new THREE.MeshStandardMaterial({ map: fir, roughness: 0.55 });
  const firInside = firMat.clone();
  firInside.side = THREE.BackSide;

  const wall = new THREE.Mesh(wallGeometry(CEILING, 0, Math.PI * 2), firInside);
  wall.receiveShadow = true;
  group.add(wall);

  group.add(buildOrgan(firMat));

  // Terraces round the hall, fir-fronted, the seats in flowers.
  const deck = new THREE.MeshStandardMaterial({ color: '#a8703f', roughness: 0.7 });
  const blocks: [number, number, number, number, number][] = [
    [Math.PI - 1.5, Math.PI - 0.62, 12.4, 13.45, 2.9],
    [Math.PI + 0.62, Math.PI + 1.5, 12.4, 13.45, 2.9],
    [Math.PI - 2.4, Math.PI - 1.82, 10.6, 13.45, 1.3],
    [Math.PI + 1.82, Math.PI + 2.4, 10.6, 13.45, 1.3],
    [-0.7, -0.1, 10.6, 13.45, 2.3],
    [0.1, 0.7, 10.6, 13.45, 2.3],
    [-1.3, -0.8, 11.6, 13.45, 3.9],
    [0.8, 1.3, 11.6, 13.45, 3.9],
    [-0.55, 0.55, 12.5, 13.45, 5.6],
  ];
  blocks.forEach(([from, to, inner, outer, y], i) => {
    group.add(
      buildTerrace({
        from,
        to,
        inner,
        outer,
        y,
        front: firMat,
        deck,
        seat: FLOWERS[0],
        seatColors: FLOWERS,
        seed: 110 + i,
        rake: 0.32,
      }),
    );
  });

  group.add(
    buildStalls({ carpet: '#7a4a2a', seat: FLOWERS[0], seatColors: FLOWERS, frame: '#a8703f' }),
  );

  // The ceiling: sails of fir billowing over the whole hall, a dark void above them.
  const sails: [number, number, number, number][] = [
    // z, y, depth, swell
    [-9, 10.2, 6, 0.9],
    [-3.5, 10.8, 6, -0.8],
    [2, 10.4, 6, 0.9],
    [7.5, 10.9, 6, -0.7],
  ];
  sails.forEach(([z, y, depth, swell]) => {
    const sail = new THREE.Mesh(sailGeometry(2 * R, depth, swell), firMat);
    sail.material.side = THREE.DoubleSide;
    sail.rotation.x = -Math.PI / 2;
    sail.position.set(0, y, z);
    group.add(sail);
  });
  const dark = new THREE.Mesh(
    new THREE.CircleGeometry(R + 0.1, 64).rotateX(Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#2a1a10', roughness: 1 }),
  );
  dark.position.y = CEILING;
  group.add(dark);

  const wash = new THREE.PointLight('#ffd9a8', 75, 24, 2);
  wash.position.set(0, 8, -6);
  const house = new THREE.PointLight('#ffd7a0', 55, 22, 2);
  house.position.set(0, 7, 6);
  group.add(wash, house);

  return {
    group,
    textures,
    background: '#150d07',
    fog: { color: '#150d07', near: 22, far: 48 },
    environmentIntensity: 0.4,
    exposure: 1.05,
  };
}
