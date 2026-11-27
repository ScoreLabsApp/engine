import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

import { canvasTexture } from '../materials';
import { buildBoxTiers, buildCeiling, buildStalls, onWall, wallGeometry } from './auditorium';
import type { VenueBuild, VenueContext } from './types';

/** The stage shell's half-arc; the balconies wrap round the rest of the room. */
const SHELL = 1.5;
const CEILING = 10;

/** A balcony front: wood panels under a brass rail. */
function balconyTexture(): THREE.Texture {
  return canvasTexture(256, (ctx) => {
    ctx.fillStyle = '#5a3a24';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#c9a14a';
    ctx.fillRect(0, 0, 256, 22);
    ctx.strokeStyle = '#3a2416';
    ctx.lineWidth = 6;

    for (let x = 12; x < 256; x += 82) ctx.strokeRect(x, 46, 68, 190);
  });
}

/** Dark wood panelling for the walls round the audience. */
function panellingTexture(): THREE.Texture {
  const texture = canvasTexture(256, (ctx) => {
    ctx.fillStyle = '#3a2416';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#4a2f1d';

    for (let x = 0; x < 256; x += 32) ctx.fillRect(x + 3, 0, 26, 256);
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(24, 3);
  return texture;
}

/**
 * The default hall: a dark wooden shell round the orchestra with organ pipes high at the back,
 * and behind the podium the stalls under two wooden balconies, a dark ceiling with reflectors.
 */
export function buildConcertHall({ mats }: VenueContext): VenueBuild {
  const group = new THREE.Group();
  const balcony = balconyTexture();
  const panelling = panellingTexture();

  // Curved wooden shell behind and around the orchestra.
  const shellMat = mats.wall.clone();
  shellMat.side = THREE.BackSide;
  const shell = new THREE.Mesh(wallGeometry(CEILING, Math.PI - SHELL, Math.PI + SHELL), shellMat);
  shell.receiveShadow = true;
  group.add(shell);

  // Organ pipes high on the back wall: the thing every concert hall photo has.
  const pipes: THREE.BufferGeometry[] = [];
  const count = 31;

  for (let i = 0; i < count; i++) {
    const u = i / (count - 1) - 0.5;
    const h = 2.2 + Math.cos(u * Math.PI * 2.2) * 1.2 + (1 - Math.abs(u) * 2) * 1.4;
    const r = 0.09 + (1 - Math.abs(u) * 2) * 0.05;
    const g = new THREE.CylinderGeometry(r, r, h, 12);
    const a = Math.PI + u * 0.9;
    g.translate(13.1 * Math.sin(a), 4.2 + h / 2, 13.1 * Math.cos(a));
    pipes.push(g);
  }

  const organ = mergeGeometries(pipes);
  pipes.forEach((g) => g.dispose());
  if (organ)
    group.add(
      new THREE.Mesh(
        organ,
        new THREE.MeshStandardMaterial({ color: '#7c7c86', roughness: 0.45, metalness: 1 }),
      ),
    );
  const caseMat = mats.darkVarnish.clone();
  caseMat.side = THREE.DoubleSide;
  const organCase = new THREE.Mesh(
    new THREE.CylinderGeometry(13.25, 13.25, 0.5, 48, 1, true, Math.PI - 0.5, 1.0),
    caseMat,
  );
  organCase.position.y = 4.0;
  group.add(organCase);

  // Two balconies wrapping round the audience, the stalls below.
  group.add(
    buildBoxTiers({
      sides: [[Math.PI + SHELL, 3 * Math.PI - SHELL]],
      tiers: [3.2, 6],
      depth: 1.6,
      frontHeight: 0.9,
      boxWidth: 2.6,
      frontMap: balcony,
      wallMap: panelling,
      wallTop: CEILING,
      soffitColor: '#2a1a10',
      partition: null,
      lamps: 'centres',
    }),
  );
  group.add(buildStalls({ carpet: '#2b2622', seat: '#34405e', frame: '#3a2416' }));

  // A dark ceiling, with acoustic reflectors hung over the stage and downlights over the seats.
  group.add(
    buildCeiling(CEILING, new THREE.MeshStandardMaterial({ color: '#1c130d', roughness: 0.9 })),
  );
  const reflectorMat = new THREE.MeshStandardMaterial({
    color: '#6b4a32',
    roughness: 0.6,
    side: THREE.DoubleSide,
  });

  for (let i = 0; i < 5; i++) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.08, 1.8), reflectorMat);
    panel.position.set((i - 2) * 3, 8.6, -7 + Math.abs(i - 2) * 0.8);
    panel.rotation.x = 0.18;
    group.add(panel);
  }

  const lights = new THREE.InstancedMesh(
    new THREE.CircleGeometry(0.12, 16).rotateX(Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#fff3d6', emissive: '#ffe2a8', emissiveIntensity: 2 }),
    48,
  );
  const m = new THREE.Matrix4();

  for (let i = 0; i < 48; i++) {
    const ring = i < 20 ? 5 : 9.5;
    const a = ((i % 28) / (i < 20 ? 20 : 28)) * Math.PI * 2;
    m.makeTranslation(onWall(ring, a, CEILING - 0.02).add(new THREE.Vector3(0, 0, 4)));
    lights.setMatrixAt(i, m);
  }
  group.add(lights);

  // A cool wash on the back shell so the hall has depth; the house lights low behind.
  const wash = new THREE.PointLight('#6d8cff', 60, 22, 2);
  wash.position.set(0, 7, -9);
  const house = new THREE.PointLight('#ffd7a0', 30, 18, 2);
  house.position.set(0, 7, 7);
  group.add(wash, house);

  return {
    group,
    textures: [balcony, panelling],
    background: '#07080d',
    fog: { color: '#07080d', near: 16, far: 34 },
    environmentIntensity: 0.28,
    exposure: 0.95,
  };
}
