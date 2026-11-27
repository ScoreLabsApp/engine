import * as THREE from 'three';

import { canvasTexture } from '../materials';
import {
  R,
  buildBoxTiers,
  buildOrgan,
  buildStalls,
  buildTerrace,
  wallGeometry,
} from './auditorium';
import type { VenueBuild, VenueContext } from './types';

/**
 * A stylised Sydney Opera House Concert Hall: walls of pale white birch over red brush-box
 * timber, the choir and the grand organ behind the orchestra, the ring of clear acrylic
 * "doughnut" reflectors hung over the stage, and the tall ribbed vault above. An impression built
 * in code from the hall's best-known features, not a survey of it.
 */

const VAULT_BASE = 10;

/** White birch above, brush box (a warm red-brown timber) below, in vertical ribs. */
function wallTexture(): THREE.Texture {
  const texture = canvasTexture(256, (ctx) => {
    ctx.fillStyle = '#ece3d2';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#8f4a2e';
    ctx.fillRect(0, 176, 256, 80);
    ctx.fillStyle = 'rgba(0,0,0,0.08)';

    for (let x = 0; x < 256; x += 16) ctx.fillRect(x, 0, 3, 176);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (let x = 0; x < 256; x += 24) ctx.fillRect(x, 176, 2, 80);
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.set(24, 1);
  return texture;
}

/** A balcony front: brush box with a pale birch rail. */
function balconyTexture(): THREE.Texture {
  return canvasTexture(128, (ctx) => {
    ctx.fillStyle = '#8f4a2e';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#ece3d2';
    ctx.fillRect(0, 0, 128, 18);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';

    for (let x = 0; x < 128; x += 16) ctx.fillRect(x, 18, 2, 110);
  });
}

/** The vault: pale ribs rising to the crown. */
function vaultTexture(): THREE.Texture {
  const texture = canvasTexture(512, (ctx) => {
    ctx.fillStyle = '#d8d0c2';
    ctx.fillRect(0, 0, 512, 512);
    ctx.fillStyle = '#f2ede4';

    for (let x = 0; x < 512; x += 24) ctx.fillRect(x, 0, 14, 512);
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.set(3, 1);
  return texture;
}

export function buildSydney(_ctx: VenueContext): VenueBuild {
  const group = new THREE.Group();
  const walls = wallTexture();
  const balcony = balconyTexture();
  const vault = vaultTexture();
  const textures = [walls, balcony, vault];

  const wall = new THREE.Mesh(
    wallGeometry(VAULT_BASE, 0, Math.PI * 2),
    new THREE.MeshStandardMaterial({ map: walls, roughness: 0.6, side: THREE.BackSide }),
  );
  wall.receiveShadow = true;
  group.add(wall);

  // The choir behind the orchestra, and the grand organ above it.
  const front = new THREE.MeshStandardMaterial({ color: '#8f4a2e', roughness: 0.6 });
  const deck = new THREE.MeshStandardMaterial({ color: '#6a3a24', roughness: 0.7 });
  group.add(
    buildTerrace({
      from: Math.PI - 0.9,
      to: Math.PI + 0.9,
      inner: 12.3,
      outer: 13.45,
      y: 2.8,
      front,
      deck,
      seat: '#a5553a',
      seed: 130,
      rake: 0.4,
    }),
  );
  group.add(
    buildOrgan({
      at: Math.PI,
      span: 1.2,
      radius: R - 0.55,
      base: 4.6,
      height: 4.8,
      towers: 9,
      pipe: new THREE.MeshStandardMaterial({ color: '#d6d3cc', roughness: 0.35, metalness: 0.65 }),
      // Brush box behind the pipes, so they stand out from the pale walls.
      case: new THREE.MeshStandardMaterial({
        color: '#6a3a24',
        roughness: 0.5,
        side: THREE.DoubleSide,
      }),
    }),
  );

  // Boxes and a balcony round the sides and back of the hall.
  group.add(
    buildBoxTiers({
      sides: [[Math.PI + 1.3, 3 * Math.PI - 1.3]],
      tiers: [3, 4.6],
      depth: 1.4,
      frontHeight: 0.8,
      boxWidth: 3,
      frontMap: balcony,
      wallMap: walls,
      wall: false,
      soffitColor: '#6a3a24',
      partition: null,
      lamps: 'none',
    }),
  );

  group.add(buildStalls({ carpet: '#5a3324', seat: '#a5553a', frame: '#8f4a2e' }));

  // The vault: tall and ribbed, closing at a crown far above.
  const vaultMesh = new THREE.Mesh(
    new THREE.SphereGeometry(R + 0.05, 64, 24, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.55, 1),
    new THREE.MeshStandardMaterial({ map: vault, roughness: 0.8, side: THREE.BackSide }),
  );
  vaultMesh.position.y = VAULT_BASE;
  group.add(vaultMesh);

  // The acrylic reflectors: clear rings like doughnuts, hung in a circle over the stage.
  const acrylic = new THREE.MeshPhysicalMaterial({
    color: '#dfeef5',
    roughness: 0.08,
    transmission: 0.6,
    transparent: true,
    opacity: 0.55,
    thickness: 0.4,
  });
  const ring = new THREE.TorusGeometry(0.85, 0.28, 16, 40);

  for (let k = 0; k < 18; k++) {
    const a = (k / 18) * Math.PI * 2;
    const doughnut = new THREE.Mesh(ring, acrylic);
    doughnut.position.set(4.6 * Math.sin(a), 7.6 + (k % 2) * 0.35, -5.5 + 3.4 * Math.cos(a));
    doughnut.rotation.x = Math.PI / 2;
    group.add(doughnut);
  }

  const wash = new THREE.PointLight('#fff2dc', 75, 24, 2);
  wash.position.set(0, 8, -6);
  const house = new THREE.PointLight('#ffe8c8', 55, 22, 2);
  house.position.set(0, 7, 6);
  group.add(wash, house);

  return {
    group,
    textures,
    background: '#120d0a',
    fog: { color: '#120d0a', near: 22, far: 50 },
    environmentIntensity: 0.38,
    exposure: 1.02,
  };
}
