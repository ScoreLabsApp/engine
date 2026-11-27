import * as THREE from 'three';

import { canvasTexture, seeded } from '../materials';
import { buildCeiling, buildStalls, buildTerrace, wallGeometry } from './auditorium';
import type { VenueBuild, VenueContext } from './types';

/**
 * A stylised Elbphilharmonie Grand Hall: the "white skin" of dimpled plaster on every wall,
 * steep terraces of seats climbing all round the orchestra, light oak underfoot, and the great
 * white reflector hanging over the stage. An impression built in code from the hall's best-known
 * features, not a survey of it.
 */

const CEILING = 13;

/** The white skin: plaster cut with thousands of shallow cells of different sizes. */
function skinTexture(): THREE.Texture {
  const rand = seeded(61);
  const texture = canvasTexture(512, (ctx) => {
    ctx.fillStyle = '#ecebe6';
    ctx.fillRect(0, 0, 512, 512);

    for (let i = 0; i < 900; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const r = 4 + rand() * 12;
      // Each cell is a dish: shadow at its top, light at its bottom.
      const g = ctx.createRadialGradient(x, y + r * 0.35, r * 0.1, x, y, r);
      g.addColorStop(0, '#f8f8f5');
      g.addColorStop(0.7, '#d9d8d2');
      g.addColorStop(1, 'rgba(236,235,230,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(14, 2);
  return texture;
}

export function buildElbphilharmonie(_ctx: VenueContext): VenueBuild {
  const group = new THREE.Group();
  const skin = skinTexture();
  const terraceSkin = skin.clone();
  terraceSkin.repeat.set(6, 1);
  terraceSkin.needsUpdate = true;
  const ceilingSkin = skin.clone();
  ceilingSkin.repeat.set(5, 5);
  ceilingSkin.needsUpdate = true;
  const textures = [skin, terraceSkin, ceilingSkin];

  const wall = new THREE.Mesh(
    wallGeometry(CEILING, 0, Math.PI * 2),
    new THREE.MeshStandardMaterial({ map: skin, roughness: 0.85, side: THREE.BackSide }),
  );
  wall.receiveShadow = true;
  group.add(wall);

  // Terraces climbing steeply all round, the white skin on their fronts.
  const front = new THREE.MeshStandardMaterial({ map: terraceSkin, roughness: 0.85 });
  const deck = new THREE.MeshStandardMaterial({ color: '#c9a77a', roughness: 0.7 });
  const seat = '#2a3446';
  const blocks: [number, number, number, number, number][] = [
    // Behind and beside the orchestra, high and back at the wall, clear of the players.
    [Math.PI - 0.7, Math.PI + 0.7, 12.4, 13.45, 3],
    [Math.PI - 1.7, Math.PI - 0.78, 12.4, 13.45, 3.6],
    [Math.PI + 0.78, Math.PI + 1.7, 12.4, 13.45, 3.6],
    [Math.PI - 0.5, Math.PI + 0.5, 12.9, 13.45, 6.4],
    // Round the hall, at every height.
    [Math.PI - 2.45, Math.PI - 1.85, 10.4, 13.45, 1.4],
    [Math.PI + 1.85, Math.PI + 2.45, 10.4, 13.45, 1.4],
    [-0.75, -0.08, 10.2, 13.45, 2.2],
    [0.08, 0.75, 10.2, 13.45, 2.2],
    [-1.35, -0.85, 11.4, 13.45, 4.2],
    [0.85, 1.35, 11.4, 13.45, 4.2],
    [-0.5, 0.5, 12.4, 13.45, 6.2],
    [Math.PI - 2.4, Math.PI - 1.9, 12.4, 13.45, 5.6],
    [Math.PI + 1.9, Math.PI + 2.4, 12.4, 13.45, 5.6],
  ];
  blocks.forEach(([from, to, inner, outer, y], i) => {
    group.add(
      buildTerrace({ from, to, inner, outer, y, front, deck, seat, seed: 70 + i, rake: 0.36 }),
    );
  });

  group.add(buildStalls({ carpet: '#b48a5e', seat, frame: '#ecebe6' }));
  group.add(
    buildCeiling(CEILING, new THREE.MeshStandardMaterial({ map: ceilingSkin, roughness: 0.85 })),
  );

  // The reflector: a great white dish over the stage, a ring of light round its rim.
  const reflector = new THREE.Group();
  reflector.position.set(0, 9.4, -5);
  const dish = new THREE.Mesh(
    new THREE.SphereGeometry(3.2, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2)
      .scale(1, 0.28, 1)
      .rotateX(Math.PI),
    new THREE.MeshStandardMaterial({
      map: skin,
      color: '#ffffff',
      roughness: 0.7,
      side: THREE.DoubleSide,
    }),
  );
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(3.2, 0.06, 8, 96),
    new THREE.MeshStandardMaterial({
      color: '#fff8e6',
      emissive: '#ffefc8',
      emissiveIntensity: 1.6,
    }),
  );
  rim.rotation.x = Math.PI / 2;
  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.25, 0.4, CEILING - 9.4, 16),
    new THREE.MeshStandardMaterial({ color: '#e6e5df', roughness: 0.8 }),
  );
  stem.position.y = (CEILING - 9.4) / 2;
  reflector.add(dish, rim, stem);
  group.add(reflector);

  const wash = new THREE.PointLight('#fff6e8', 80, 26, 2);
  wash.position.set(0, 8.5, -5);
  const house = new THREE.PointLight('#fff2dc', 55, 22, 2);
  house.position.set(0, 7, 6);
  group.add(wash, house);

  return {
    group,
    textures,
    background: '#0d0e12',
    fog: { color: '#0d0e12', near: 22, far: 48 },
    environmentIntensity: 0.38,
    exposure: 1.05,
  };
}
