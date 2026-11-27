import * as THREE from 'three';

import { canvasTexture } from '../materials';
import { R, buildBoxTiers, buildCeiling, buildStalls, onWall, wallGeometry } from './auditorium';
import type { VenueBuild, VenueContext } from './types';

/**
 * A stylised Carnegie Hall: the white-and-gold stage shell with its tall arched panels behind the
 * orchestra, framed by a great arch, tiers of white balconies over red velvet sweeping round the
 * hall, and the oval ceiling with its ring of lights. An impression built in code from the hall's
 * best-known features, not a survey of it.
 */

const CEILING = 11;
const SHELL = 1.05;
const TIERS = [2.6, 4, 5.4, 6.8];

/** The stage walls: tall arched panels in cream, picked out in gold. */
function shellTexture(): THREE.Texture {
  const texture = canvasTexture(256, (ctx) => {
    ctx.fillStyle = '#efe7d6';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#c9a65a';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(48, 250);
    ctx.lineTo(48, 90);
    ctx.arc(128, 90, 80, Math.PI, 0);
    ctx.lineTo(208, 250);
    ctx.stroke();
    ctx.fillStyle = '#e4d9c2';
    ctx.beginPath();
    ctx.moveTo(62, 250);
    ctx.lineTo(62, 92);
    ctx.arc(128, 92, 66, Math.PI, 0);
    ctx.lineTo(194, 250);
    ctx.closePath();
    ctx.fill();
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.set(11, 1);
  return texture;
}

/** A balcony front: white with gold mouldings. */
function balconyTexture(): THREE.Texture {
  return canvasTexture(256, (ctx) => {
    ctx.fillStyle = '#f1ebdf';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#c9a14a';
    ctx.fillRect(0, 0, 256, 20);
    ctx.fillRect(0, 236, 256, 20);
    ctx.strokeStyle = '#d9b968';
    ctx.lineWidth = 5;
    ctx.strokeRect(26, 50, 204, 156);
  });
}

/** Behind the balconies: deep red. */
function redWallTexture(): THREE.Texture {
  return canvasTexture(32, (ctx) => {
    ctx.fillStyle = '#5a0f18';
    ctx.fillRect(0, 0, 32, 32);
  });
}

/** The ceiling: white, an oval medallion in gold at its centre. */
function ceilingTexture(): THREE.Texture {
  return canvasTexture(1024, (ctx) => {
    ctx.fillStyle = '#f3eee4';
    ctx.fillRect(0, 0, 1024, 1024);
    ctx.strokeStyle = '#c9a65a';

    for (const [r, w] of [
      [430, 10],
      [380, 4],
      [220, 12],
      [180, 4],
    ]) {
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.ellipse(512, 512, r, r * 0.8, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#e8dcc0';
    ctx.beginPath();
    ctx.ellipse(512, 512, 170, 136, 0, 0, Math.PI * 2);
    ctx.fill();
  });
}

export function buildCarnegieHall(_ctx: VenueContext): VenueBuild {
  const group = new THREE.Group();
  const shell = shellTexture();
  const balcony = balconyTexture();
  const red = redWallTexture();
  const ceilingMap = ceilingTexture();
  const textures = [shell, balcony, red, ceilingMap];

  const gold = new THREE.MeshStandardMaterial({ color: '#c9a14a', roughness: 0.35, metalness: 1 });

  // The stage shell: arched panels round the back of the stage.
  const stageWall = new THREE.Mesh(
    wallGeometry(CEILING, Math.PI - SHELL, Math.PI + SHELL),
    new THREE.MeshStandardMaterial({ map: shell, roughness: 0.6, side: THREE.BackSide }),
  );
  stageWall.receiveShadow = true;
  group.add(stageWall);

  // The great arch framing the stage: a gold band where the shell meets the hall.
  for (const side of [-1, 1]) {
    const a = Math.PI + side * SHELL;
    const pier = new THREE.Group();
    pier.position.copy(onWall(R - 0.3, a, 0));
    pier.lookAt(0, 0, 0);
    const face = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, CEILING, 0.5),
      new THREE.MeshStandardMaterial({ color: '#efe7d6', roughness: 0.6 }),
    );
    face.position.y = CEILING / 2 - 1;
    const trim = new THREE.Mesh(new THREE.BoxGeometry(1.25, CEILING, 0.12), gold);
    trim.position.set(0, CEILING / 2 - 1, 0.28);
    pier.add(face, trim);
    group.add(pier);
  }

  const archBand = new THREE.Mesh(
    new THREE.CylinderGeometry(R - 0.35, R - 0.35, 0.6, 96, 1, true, Math.PI - SHELL, SHELL * 2),
    gold,
  );
  archBand.position.y = 8.6;
  gold.side = THREE.DoubleSide;
  group.add(archBand);

  // Balconies sweeping round the hall: white fronts on red.
  group.add(
    buildBoxTiers({
      sides: [[Math.PI + SHELL + 0.06, 3 * Math.PI - SHELL - 0.06]],
      tiers: TIERS,
      depth: 1,
      frontHeight: 0.65,
      boxWidth: 2,
      frontMap: balcony,
      wallMap: red,
      wallTop: CEILING,
      soffitColor: '#d9cfbc',
      partition: null,
      lamps: 'centres',
    }),
  );

  group.add(buildStalls({ carpet: '#6a1820', seat: '#9a1d2a', frame: '#efe7d6' }));
  group.add(
    buildCeiling(CEILING, new THREE.MeshStandardMaterial({ map: ceilingMap, roughness: 0.7 })),
  );

  // The ring of lights round the ceiling's medallion.
  const lights = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.16, 12, 8),
    new THREE.MeshStandardMaterial({ color: '#fff4d6', emissive: '#ffe2a8', emissiveIntensity: 2 }),
    28,
  );
  const m = new THREE.Matrix4();

  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    m.makeTranslation(new THREE.Vector3(8.2 * Math.sin(a), CEILING - 0.2, 6.6 * Math.cos(a)));
    lights.setMatrixAt(i, m);
  }
  group.add(lights);

  const wash = new THREE.PointLight('#fff0dc', 60, 22, 2);
  wash.position.set(0, 7, -7);
  const house = new THREE.PointLight('#ffe0b0', 55, 22, 2);
  house.position.set(0, 7, 6);
  group.add(wash, house);

  return {
    group,
    textures,
    background: '#140c0b',
    fog: { color: '#140c0b', near: 20, far: 44 },
    environmentIntensity: 0.35,
    exposure: 1,
  };
}
