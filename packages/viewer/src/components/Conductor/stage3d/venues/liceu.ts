import * as THREE from 'three';

import { canvasTexture, seeded } from '../materials';
import {
  R,
  buildBoxTiers,
  buildCeiling,
  buildChandelier,
  buildStalls,
  foldedCurtainGeometry,
  onWall,
} from './auditorium';
import type { VenueBuild, VenueContext } from './types';

/**
 * A stylised Gran Teatre del Liceu, as the conductor sees it with the orchestra up on the stage:
 * the closed red velvet curtain behind them under its embroidered valance, the gilded proscenium
 * and the horseshoe of red-lined boxes, five tiers of cream-and-gold fronts with little lamps,
 * that runs from beside the stage all the way round behind the podium. Below are the red stalls,
 * above a painted ceiling and its chandelier. It's an impression built in code from the house's
 * well-known features, not a survey of it.
 */

/** The curtain's half-arc; the boxes fill the rest. */
const CURTAIN = 0.74;
const CURTAIN_HEIGHT = 6;
/** Bottom of the valance across the top of the curtain. */
const VALANCE = 4.2;
/** Floor of each tier of boxes, above the musicians' heads. */
const TIERS = [2.2, 3.35, 4.5, 5.65, 6.8];
/** How far the box fronts stand out from the wall. */
const BOX_DEPTH = 0.7;
const FRONT_HEIGHT = 0.6;
const CEILING = TIERS[TIERS.length - 1] + 2;
/** The proscenium columns reach the cornice above the valance. */
const COLUMN_HEIGHT = VALANCE + 1.75;

/** Crimson velvet with a faint damask and a gold fringe along the hem. */
function curtainTexture(): THREE.Texture {
  const texture = canvasTexture(512, (ctx) => {
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#5a0a10');
    grad.addColorStop(0.6, '#7d121b');
    grad.addColorStop(1, '#6a0d15');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // A faint damask lozenge, darker than the cloth.
    ctx.strokeStyle = 'rgba(30,0,4,0.35)';
    ctx.lineWidth = 3;

    for (let y = 30; y < 460; y += 64) {
      for (let x = 0; x <= 512; x += 64) {
        const cx = x + ((y / 64) % 2 ? 32 : 0);
        ctx.beginPath();
        ctx.moveTo(cx, y - 22);
        ctx.quadraticCurveTo(cx + 18, y, cx, y + 22);
        ctx.quadraticCurveTo(cx - 18, y, cx, y - 22);
        ctx.stroke();
      }
    }

    // The hem: a gold band and its fringe.
    ctx.fillStyle = '#c99a3e';
    ctx.fillRect(0, 474, 512, 14);
    ctx.fillStyle = '#a37a2c';

    for (let x = 0; x < 512; x += 4) ctx.fillRect(x, 488, 2, 24);
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.set(10, 1);
  return texture;
}

/** The valance: red with gold embroidery, a scalloped hem and tassels, clear below. */
function valanceTexture(): THREE.Texture {
  const texture = canvasTexture(512, (ctx) => {
    const scallops = 4;
    const w = 512 / scallops;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(512, 0);
    ctx.lineTo(512, 330);

    for (let k = scallops - 1; k >= 0; k--) {
      ctx.quadraticCurveTo(k * w + w / 2, 470, k * w, 330);
    }
    ctx.closePath();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#760f18';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = '#d4a548';

    // Gold bands top and along the scallops, and a wreath in each swag.
    ctx.lineWidth = 16;
    ctx.strokeRect(-10, 8, 532, 0);

    for (let k = 0; k < scallops; k++) {
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(k * w, 320);
      ctx.quadraticCurveTo(k * w + w / 2, 458, (k + 1) * w, 320);
      ctx.stroke();
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(k * w + w / 2, 190, 42, 0, Math.PI * 2);
      ctx.stroke();

      for (let j = 0; j < 8; j++) {
        const a = (j / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.ellipse(
          k * w + w / 2 + Math.cos(a) * 42,
          190 + Math.sin(a) * 42,
          11,
          5,
          a + Math.PI / 2,
          0,
          Math.PI * 2,
        );
        ctx.fillStyle = '#d4a548';
        ctx.fill();
      }
    }
    ctx.restore();

    // A tassel where each pair of swags meets.
    ctx.fillStyle = '#d4a548';

    for (let k = 0; k <= scallops; k++) {
      const x = Math.min(506, Math.max(6, k * w));
      ctx.fillRect(x - 3, 320, 6, 70);
      ctx.beginPath();
      ctx.moveTo(x - 14, 440);
      ctx.lineTo(x + 14, 440);
      ctx.lineTo(x + 5, 380);
      ctx.lineTo(x - 5, 380);
      ctx.closePath();
      ctx.fill();
    }
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.set(5, 1);
  return texture;
}

/** One box front: a cream panel in a gilded frame with a medallion, a red rail along the top. */
function frontTexture(): THREE.Texture {
  return canvasTexture(256, (ctx) => {
    ctx.fillStyle = '#b8893a';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#5e0b12';
    ctx.fillRect(0, 0, 256, 44);
    ctx.fillStyle = '#e7d9b8';
    ctx.fillRect(18, 66, 220, 160);
    ctx.strokeStyle = '#d9b058';
    ctx.lineWidth = 8;
    ctx.strokeRect(26, 74, 204, 144);

    // Medallion and scrolls.
    ctx.fillStyle = '#c99a3e';
    ctx.beginPath();
    ctx.ellipse(128, 146, 30, 38, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7d121b';
    ctx.beginPath();
    ctx.ellipse(128, 146, 18, 25, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#c99a3e';
    ctx.lineWidth = 6;

    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(128 + side * 34, 146);
      ctx.bezierCurveTo(128 + side * 70, 110, 128 + side * 90, 190, 128 + side * 60, 170);
      ctx.stroke();
    }
  });
}

/** The inside of the boxes: dark red damask, so the fronts and lamps stand out against it. */
function boxWallTexture(): THREE.Texture {
  const rand = seeded(31);
  const texture = canvasTexture(256, (ctx) => {
    ctx.fillStyle = '#3c070c';
    ctx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 160; i++) {
      ctx.fillStyle = `rgba(110,18,26,${0.25 + rand() * 0.3})`;
      ctx.beginPath();
      ctx.arc(rand() * 256, rand() * 256, 2 + rand() * 5, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(16, 4);
  return texture;
}

/** The ceiling: a ring of painted panels in gilded frames round a central rose. */
function ceilingTexture(): THREE.Texture {
  return canvasTexture(1024, (ctx) => {
    const c = 512;
    ctx.fillStyle = '#d8c39a';
    ctx.fillRect(0, 0, 1024, 1024);
    const panels = 10;

    for (let k = 0; k < panels; k++) {
      const a0 = (k / panels) * Math.PI * 2 + 0.04;
      const a1 = ((k + 1) / panels) * Math.PI * 2 - 0.04;
      ctx.beginPath();
      ctx.arc(c, c, 440, a0, a1);
      ctx.arc(c, c, 250, a1, a0, true);
      ctx.closePath();
      const sky = ctx.createRadialGradient(c, c, 250, c, c, 440);
      sky.addColorStop(0, '#9fb6c4');
      sky.addColorStop(1, '#d9b98a');
      ctx.fillStyle = sky;
      ctx.fill();
      ctx.strokeStyle = '#b8893a';
      ctx.lineWidth = 14;
      ctx.stroke();
      // A painted figure: a draped shape against the sky.
      const mid = (a0 + a1) / 2;
      ctx.fillStyle = k % 2 ? '#a8463e' : '#e6d2b4';
      ctx.beginPath();
      ctx.ellipse(c + Math.cos(mid) * 345, c + Math.sin(mid) * 345, 30, 62, mid, 0, Math.PI * 2);
      ctx.fill();
    }

    // The rose the chandelier hangs from.
    ctx.fillStyle = '#b8893a';
    ctx.beginPath();
    ctx.arc(c, c, 200, 0, Math.PI * 2);
    ctx.fill();

    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      ctx.fillStyle = k % 2 ? '#d9b058' : '#7d121b';
      ctx.beginPath();
      ctx.ellipse(c + Math.cos(a) * 120, c + Math.sin(a) * 120, 60, 22, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#8a6526';
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.arc(c, c, 470, 0, Math.PI * 2);
    ctx.stroke();
  });
}

export function buildLiceu(_ctx: VenueContext): VenueBuild {
  const group = new THREE.Group();
  const curtainMap = curtainTexture();
  const valanceMap = valanceTexture();
  const frontMap = frontTexture();
  const boxWall = boxWallTexture();
  const ceilingMap = ceilingTexture();
  const textures = [curtainMap, valanceMap, frontMap, boxWall, ceilingMap];

  const gold = new THREE.MeshStandardMaterial({
    color: '#c9a14a',
    roughness: 0.35,
    metalness: 1,
    side: THREE.DoubleSide,
  });

  // The closed curtain behind the orchestra.
  const velvet = new THREE.MeshPhysicalMaterial({
    map: curtainMap,
    roughness: 0.85,
    sheen: 1,
    sheenColor: new THREE.Color('#ff6b6b'),
    sheenRoughness: 0.45,
    side: THREE.BackSide,
  });
  const curtain = new THREE.Mesh(foldedCurtainGeometry(CURTAIN, CURTAIN_HEIGHT), velvet);
  curtain.position.y = CURTAIN_HEIGHT / 2;
  curtain.receiveShadow = true;
  group.add(curtain);

  // The embroidered valance across its top, hung just in front.
  const valance = new THREE.Mesh(
    new THREE.CylinderGeometry(
      R - 0.3,
      R - 0.3,
      1.5,
      96,
      1,
      true,
      Math.PI - CURTAIN - 0.04,
      (CURTAIN + 0.04) * 2,
    ),
    new THREE.MeshStandardMaterial({
      map: valanceMap,
      alphaTest: 0.5,
      roughness: 0.75,
      side: THREE.BackSide,
    }),
  );
  valance.position.y = VALANCE + 0.75;
  group.add(valance);

  // The gilded proscenium: a column each side of the curtain, a cornice and a crest above.
  const columnGeo = new THREE.CylinderGeometry(0.24, 0.28, COLUMN_HEIGHT, 20);
  const plinthGeo = new THREE.BoxGeometry(0.8, 0.9, 0.8);
  const capitalGeo = new THREE.BoxGeometry(0.85, 0.35, 0.85);

  for (const side of [-1, 1]) {
    const a = Math.PI + side * (CURTAIN + 0.05);
    const at = onWall(R - 0.45, a, 0);
    const column = new THREE.Mesh(columnGeo, gold);
    column.position.set(at.x, COLUMN_HEIGHT / 2, at.z);
    const plinth = new THREE.Mesh(plinthGeo, gold);
    plinth.position.set(at.x, 0.45, at.z);
    const capital = new THREE.Mesh(capitalGeo, gold);
    capital.position.set(at.x, COLUMN_HEIGHT, at.z);

    for (const m of [column, plinth, capital]) {
      m.rotation.y = a;
      m.castShadow = true;
      group.add(m);
    }
  }

  const cornice = new THREE.Mesh(
    new THREE.CylinderGeometry(
      R - 0.4,
      R - 0.4,
      0.55,
      96,
      1,
      true,
      Math.PI - CURTAIN - 0.1,
      (CURTAIN + 0.1) * 2,
    ),
    gold,
  );
  cornice.position.y = VALANCE + 1.75;
  group.add(cornice);

  const crest = new THREE.Group();
  crest.position.copy(onWall(R - 0.5, Math.PI, VALANCE + 1.1));
  crest.lookAt(0, VALANCE + 1.1, 0);
  const shield = new THREE.Mesh(new THREE.CircleGeometry(0.55, 32).scale(0.8, 1, 1), gold);
  const field = new THREE.Mesh(
    new THREE.CircleGeometry(0.38, 32).scale(0.8, 1, 1),
    new THREE.MeshStandardMaterial({ color: '#7d121b', roughness: 0.6 }),
  );
  field.position.z = 0.02;
  const crown = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.32, 5), gold);
  crown.position.set(0, 0.68, 0.02);
  crest.add(shield, field, crown);
  group.add(crest);

  // The proscenium wall: behind the curtain's edges and above it, up to the ceiling.
  const proscenium = new THREE.Mesh(
    new THREE.CylinderGeometry(
      R + 0.05,
      R + 0.05,
      CEILING,
      64,
      1,
      true,
      Math.PI - CURTAIN - 0.16,
      (CURTAIN + 0.16) * 2,
    ),
    new THREE.MeshStandardMaterial({ map: boxWall, roughness: 0.9, side: THREE.BackSide }),
  );
  proscenium.position.y = CEILING / 2;
  group.add(proscenium);

  // The horseshoe of boxes, from beside the stage all the way round behind the podium.
  group.add(
    buildBoxTiers({
      sides: [[Math.PI + CURTAIN + 0.15, 3 * Math.PI - CURTAIN - 0.15]],
      tiers: TIERS,
      depth: BOX_DEPTH,
      frontHeight: FRONT_HEIGHT,
      boxWidth: 1.7,
      frontMap,
      wallMap: boxWall,
      soffitColor: '#2a0508',
      partition: gold,
      lamps: 'partitions',
    }),
  );

  // The red stalls, the painted ceiling and the chandelier over them.
  group.add(buildStalls({ carpet: '#4a0d12', seat: '#8a1520', frame: '#3a2016' }));
  group.add(
    buildCeiling(CEILING, new THREE.MeshStandardMaterial({ map: ceilingMap, roughness: 0.8 })),
  );
  group.add(buildChandelier(new THREE.Vector3(0, CEILING, 5.5), 2.2));

  // Footlights warming the curtain from below, and a soft gold glow on each side's boxes.
  const footlights = new THREE.PointLight('#ffb070', 70, 20, 2);
  footlights.position.set(0, 1.2, -10.5);
  group.add(footlights);

  for (const side of [-1, 1]) {
    const glow = new THREE.PointLight('#ffc27a', 30, 11, 2);
    glow.position.copy(onWall(R - 4, Math.PI + side * 1.4, 4.5));
    group.add(glow);
  }

  // The house lights, low, so the audience and the boxes show when you turn round.
  const house = new THREE.PointLight('#ffd7a0', 45, 20, 2);
  house.position.set(0, 6, 7);
  group.add(house);
  return {
    group,
    textures,
    background: '#120506',
    fog: { color: '#120506', near: 18, far: 40 },
    environmentIntensity: 0.3,
    exposure: 0.95,
  };
}
