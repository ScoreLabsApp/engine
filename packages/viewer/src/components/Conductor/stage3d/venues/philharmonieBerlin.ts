import * as THREE from 'three';

import { canvasTexture } from '../materials';
import { buildCeiling, buildStalls, buildTerrace, wallGeometry } from './auditorium';
import type { VenueBuild, VenueContext } from './types';

/**
 * A stylised Berlin Philharmonie: the vineyard hall, its seats in terraces stepping up all round
 * the orchestra (behind it too), pale wood and white walls at odd angles, the tent of a ceiling,
 * and the cluster of reflectors hung over the stage. An impression built in code from the hall's
 * best-known features, not a survey of it.
 */

const CEILING = 12;

/** Walls of pale wood below, white above, in tilted panels. */
function wallTexture(): THREE.Texture {
  const texture = canvasTexture(256, (ctx) => {
    ctx.fillStyle = '#efe9dd';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#c9a074';
    ctx.fillRect(0, 160, 256, 96);
    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
    ctx.lineWidth = 3;

    for (let x = 0; x < 256; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 30, 160);
      ctx.stroke();
    }
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.set(20, 1);
  return texture;
}

/** The ceiling: a tent of pale convex panels. */
function ceilingTexture(): THREE.Texture {
  const texture = canvasTexture(256, (ctx) => {
    const g = ctx.createRadialGradient(128, 128, 20, 128, 128, 140);
    g.addColorStop(0, '#f6f1e6');
    g.addColorStop(1, '#d6cfc0');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#c4baa6';
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, 252, 252);
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(6, 6);
  return texture;
}

export function buildPhilharmonieBerlin(_ctx: VenueContext): VenueBuild {
  const group = new THREE.Group();
  const walls = wallTexture();
  const ceilingMap = ceilingTexture();
  const textures = [walls, ceilingMap];

  const wall = new THREE.Mesh(
    wallGeometry(CEILING, 0, Math.PI * 2),
    new THREE.MeshStandardMaterial({ map: walls, roughness: 0.7, side: THREE.BackSide }),
  );
  wall.receiveShadow = true;
  group.add(wall);

  // The vineyard: blocks of seats at different heights, all facing the orchestra.
  const front = new THREE.MeshStandardMaterial({ color: '#f1ece2', roughness: 0.7 });
  const deck = new THREE.MeshStandardMaterial({ color: '#b98a5e', roughness: 0.75 });
  const seat = '#7a2a3a';
  const blocks: [number, number, number, number, number][] = [
    // from, to, inner, outer, height
    [Math.PI - 0.9, Math.PI - 0.1, 12.3, 13.45, 2.8],
    [Math.PI + 0.1, Math.PI + 0.9, 12.3, 13.45, 2.8],
    // Over the stage, the blocks stay clear of the players: high, and back at the wall.
    [Math.PI - 1.75, Math.PI - 1.0, 12.3, 13.45, 2.9],
    [Math.PI + 1.0, Math.PI + 1.75, 12.3, 13.45, 2.9],
    [Math.PI - 2.5, Math.PI - 1.85, 10.6, 13.45, 1.2],
    [Math.PI + 1.85, Math.PI + 2.5, 10.6, 13.45, 1.2],
    [-0.6, -0.12, 10.8, 13.45, 2.4],
    [0.12, 0.6, 10.8, 13.45, 2.4],
    [-1.25, -0.7, 11.2, 13.45, 3.4],
    [0.7, 1.25, 11.2, 13.45, 3.4],
  ];
  blocks.forEach(([from, to, inner, outer, y], i) => {
    group.add(
      buildTerrace({ from, to, inner, outer, y, front, deck, seat, seed: 30 + i, rake: 0.32 }),
    );
  });

  // Higher blocks, round the back of the hall and above the orchestra.
  for (const [from, to] of [
    [Math.PI - 0.55, Math.PI + 0.55],
    [-0.45, 0.45],
  ]) {
    group.add(
      buildTerrace({
        from,
        to,
        inner: 12.6,
        outer: 13.45,
        y: from < 0 ? 5 : 5.2,
        front,
        deck,
        seat,
        seed: 50 + Math.round(from),
      }),
    );
  }

  group.add(buildStalls({ carpet: '#8a6a4e', seat, frame: '#efe9dd' }));
  group.add(
    buildCeiling(CEILING, new THREE.MeshStandardMaterial({ map: ceilingMap, roughness: 0.8 })),
  );

  // The reflectors over the stage: pale, five-sided, each tilted a little differently.
  const reflectorMat = new THREE.MeshStandardMaterial({
    color: '#efe7d8',
    roughness: 0.6,
    side: THREE.DoubleSide,
  });
  const pentagon = new THREE.CircleGeometry(1.1, 5);
  const spots = [
    [0, 7.6, -6],
    [-2.6, 7.9, -5],
    [2.6, 7.9, -5],
    [-1.4, 8.2, -8],
    [1.4, 8.2, -8],
    [0, 8.5, -3.2],
    [-3.6, 8.4, -7.6],
    [3.6, 8.4, -7.6],
  ];
  spots.forEach(([x, y, z], i) => {
    const panel = new THREE.Mesh(pentagon, reflectorMat);
    panel.position.set(x, y, z);
    panel.rotation.set(Math.PI / 2 + (i % 2 ? 0.25 : -0.2), 0, i * 0.7);
    group.add(panel);
  });

  const wash = new THREE.PointLight('#fff4e0', 70, 24, 2);
  wash.position.set(0, 8, -6);
  const house = new THREE.PointLight('#fff0d8', 55, 22, 2);
  house.position.set(0, 7, 6);
  group.add(wash, house);

  return {
    group,
    textures,
    background: '#15120e',
    fog: { color: '#15120e', near: 22, far: 48 },
    environmentIntensity: 0.4,
    exposure: 1.05,
  };
}
