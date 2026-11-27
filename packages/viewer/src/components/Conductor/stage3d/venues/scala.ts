import * as THREE from 'three';

import { canvasTexture, seeded } from '../materials';
import {
  R,
  STALLS_FLOOR,
  buildBoxTiers,
  buildCeiling,
  buildChandelier,
  buildStalls,
  foldedCurtainGeometry,
  onWall,
} from './auditorium';
import type { VenueBuild, VenueContext } from './types';

/**
 * A stylised Teatro alla Scala, as the conductor sees it with the orchestra up on the stage:
 * the red curtain drawn up and aside in the Italian way onto a lit backdrop, the ivory-and-gold
 * proscenium with its clock, and the horseshoe of six tiers of boxes, ivory fronts on red
 * interiors with a lamp each, that runs all the way round behind the podium, the royal box in
 * the middle of it. Below are the red stalls; above, the painted ceiling and the great
 * chandelier. It's an impression built in code from the house's well-known features, not a survey
 * of it.
 */

/** The curtain's half-arc; the proscenium and the boxes take the rest. */
const CURTAIN = 0.78;
/** Top of the proscenium opening, where the valance hangs. */
const OPENING = 5;
/** Floor of each tier: four of boxes and two galleries above. */
const TIERS = [2, 3.05, 4.1, 5.15, 6.2, 7.25];
const TIER_GAP = TIERS[1] - TIERS[0];
const BOX_DEPTH = 0.75;
const FRONT_HEIGHT = 0.55;
const CEILING = TIERS[TIERS.length - 1] + 2;
/** Half the width of the royal box, as an angle round the horseshoe. */
const ROYAL = 0.13;
/** Where the proscenium meets the first box. */
const PROSCENIUM = CURTAIN + 0.16;

/** Crimson velvet with a gold band and fringe at the hem. */
function curtainTexture(): THREE.Texture {
  const texture = canvasTexture(512, (ctx) => {
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#5c0912');
    grad.addColorStop(1, '#8a1420');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
    ctx.fillStyle = 'rgba(30,0,4,0.25)';

    for (let x = 0; x < 512; x += 16) ctx.fillRect(x, 0, 3, 512);
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.set(10, 1);
  return texture;
}

/**
 * Where the drawn-up curtain is cloth (white) and where the stage shows through (black): each
 * half is gathered up towards its outer top corner, so the opening is an arch.
 */
function openingMask(): THREE.Texture {
  return canvasTexture(512, (ctx) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 512, 512);
    ctx.fillStyle = '#000000';
    ctx.beginPath();
    ctx.moveTo(0, 512);

    // The hem, from the outer edge low down, up to the middle near the top, and down again.
    for (let i = 0; i <= 64; i++) {
      const u = i / 64;
      const t = 1 - Math.abs(u - 0.5) * 2;
      const height = 0.2 + 0.72 * Math.pow(t, 0.55);
      ctx.lineTo(u * 512, 512 - height * 512);
    }
    ctx.lineTo(512, 512);
    ctx.closePath();
    ctx.fill();
  });
}

/** The backdrop beyond the curtain: a painted evening sky over far hills, lit from below. */
function backdropTexture(): THREE.Texture {
  const rand = seeded(17);
  return canvasTexture(512, (ctx) => {
    const sky = ctx.createLinearGradient(0, 0, 0, 512);
    sky.addColorStop(0, '#1d3157');
    sky.addColorStop(0.55, '#5f6f93');
    sky.addColorStop(0.8, '#d39a64');
    sky.addColorStop(1, '#e8b77a');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 512, 512);
    ctx.fillStyle = 'rgba(255,240,220,0.18)';

    for (let i = 0; i < 9; i++) {
      ctx.beginPath();
      ctx.ellipse(rand() * 512, 120 + rand() * 180, 60 + rand() * 60, 12 + rand() * 10, 0, 0, 7);
      ctx.fill();
    }
    ctx.fillStyle = '#3d3a4a';
    ctx.beginPath();
    ctx.moveTo(0, 512);

    for (let x = 0; x <= 512; x += 16) ctx.lineTo(x, 440 - Math.sin(x / 70) * 22 - rand() * 8);
    ctx.lineTo(512, 512);
    ctx.closePath();
    ctx.fill();
  });
}

/** The valance: red velvet between gold braid, a heavy fringe and a gold lyre in the middle. */
function valanceTexture(): THREE.Texture {
  return canvasTexture(512, (ctx) => {
    ctx.fillStyle = '#7d121b';
    ctx.fillRect(0, 0, 512, 400);
    ctx.fillStyle = '#d4a548';
    ctx.fillRect(0, 20, 512, 22);
    ctx.fillRect(0, 360, 512, 26);

    for (let x = 0; x < 512; x += 6) ctx.fillRect(x, 386, 3, 90 + ((x / 6) % 3) * 8);
    // The lyre, centred on the arc.
    ctx.strokeStyle = '#e0b85a';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(220, 300);
    ctx.bezierCurveTo(170, 230, 190, 120, 220, 90);
    ctx.moveTo(292, 300);
    ctx.bezierCurveTo(342, 230, 322, 120, 292, 90);
    ctx.moveTo(200, 120);
    ctx.lineTo(312, 120);
    ctx.moveTo(214, 300);
    ctx.lineTo(298, 300);
    ctx.stroke();
    ctx.lineWidth = 4;

    for (const x of [236, 256, 276]) {
      ctx.beginPath();
      ctx.moveTo(x, 120);
      ctx.lineTo(x, 300);
      ctx.stroke();
    }
  });
}

/** Ivory with gilded panel mouldings, for the proscenium. */
function ivoryTexture(): THREE.Texture {
  const texture = canvasTexture(256, (ctx) => {
    ctx.fillStyle = '#e9dfc7';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#c99a3e';
    ctx.lineWidth = 6;
    ctx.strokeRect(20, 20, 216, 216);
    ctx.lineWidth = 3;
    ctx.strokeRect(36, 36, 184, 184);
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

/** One box front: an ivory panel with a gilded garland, gold bands top and bottom. */
function frontTexture(): THREE.Texture {
  return canvasTexture(256, (ctx) => {
    ctx.fillStyle = '#efe6d0';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#c99a3e';
    ctx.fillRect(0, 0, 256, 26);
    ctx.fillRect(0, 230, 256, 26);
    ctx.strokeStyle = '#c99a3e';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(14, 70);
    ctx.quadraticCurveTo(128, 190, 242, 70);
    ctx.stroke();

    for (const x of [14, 242]) {
      ctx.fillStyle = '#c99a3e';
      ctx.beginPath();
      ctx.arc(x, 70, 12, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.ellipse(128, 160, 18, 24, 0, 0, Math.PI * 2);
    ctx.fill();
  });
}

/** The red silk inside the boxes. */
function boxWallTexture(): THREE.Texture {
  const rand = seeded(29);
  const texture = canvasTexture(256, (ctx) => {
    ctx.fillStyle = '#4a0910';
    ctx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 140; i++) {
      ctx.fillStyle = `rgba(140,24,34,${0.2 + rand() * 0.3})`;
      ctx.fillRect(rand() * 256, rand() * 256, 2, 10 + rand() * 20);
    }
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(18, 5);
  return texture;
}

/** The clock over the proscenium: a white face, gold rim, Roman hours. */
function clockTexture(): THREE.Texture {
  return canvasTexture(256, (ctx) => {
    ctx.fillStyle = '#c99a3e';
    ctx.beginPath();
    ctx.arc(128, 128, 128, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f6f0e2';
    ctx.beginPath();
    ctx.arc(128, 128, 108, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2a2018';
    ctx.font = 'bold 22px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const hours = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
    hours.forEach((h, k) => {
      const a = (k / 12) * Math.PI * 2 - Math.PI / 2;
      ctx.fillText(h, 128 + Math.cos(a) * 84, 128 + Math.sin(a) * 84);
    });
    ctx.strokeStyle = '#2a2018';
    ctx.lineCap = 'round';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(128, 128);
    ctx.lineTo(128 + 38, 128 - 22);
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(128, 128);
    ctx.lineTo(128 - 10, 128 - 66);
    ctx.stroke();
  });
}

/** The ceiling: ivory, gilded rays from the central rose, painted figures in a ring. */
function ceilingTexture(): THREE.Texture {
  return canvasTexture(1024, (ctx) => {
    const c = 512;
    ctx.fillStyle = '#e8dcc0';
    ctx.fillRect(0, 0, 1024, 1024);
    const sky = ctx.createRadialGradient(c, c, 160, c, c, 470);
    sky.addColorStop(0, '#c9d6dc');
    sky.addColorStop(1, '#e8dcc0');
    ctx.fillStyle = sky;
    ctx.beginPath();
    ctx.arc(c, c, 470, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#c99a3e';
    ctx.lineWidth = 10;

    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a) * 160, c + Math.sin(a) * 160);
      ctx.lineTo(c + Math.cos(a) * 470, c + Math.sin(a) * 470);
      ctx.stroke();
      // A painted muse between each pair of rays.
      const mid = a + Math.PI / 16;
      ctx.fillStyle = k % 2 ? '#b0523f' : '#5e7fa6';
      ctx.beginPath();
      ctx.ellipse(c + Math.cos(mid) * 330, c + Math.sin(mid) * 330, 26, 58, mid, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const r of [160, 470]) {
      ctx.lineWidth = 18;
      ctx.beginPath();
      ctx.arc(c, c, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#c99a3e';
    ctx.beginPath();
    ctx.arc(c, c, 110, 0, Math.PI * 2);
    ctx.fill();
  });
}

/** The royal box: two tiers tall at the back of the horseshoe, gilded, curtained, crowned. */
function royalBox(gold: THREE.Material, velvet: THREE.Material): THREE.Group {
  const box = new THREE.Group();
  const floor = TIERS[1];
  const height = TIERS[3] - floor;
  const width = 2 * ROYAL * (R - BOX_DEPTH) - 0.2;
  box.position.copy(onWall(R - BOX_DEPTH, 0, floor));
  box.lookAt(0, floor, 0);

  const back = new THREE.Mesh(new THREE.PlaneGeometry(width, height), velvet);
  back.position.set(0, height / 2, -BOX_DEPTH + 0.05);
  const balustrade = new THREE.Mesh(new THREE.BoxGeometry(width + 0.3, 0.75, 0.16), gold);
  balustrade.position.set(0, 0.37, 0.1);
  const pediment = new THREE.Mesh(new THREE.BoxGeometry(width + 0.6, 0.4, 0.3), gold);
  pediment.position.set(0, height + 0.05, 0.1);
  box.add(back, balustrade, pediment);

  for (const side of [-1, 1]) {
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, height, 14), gold);
    column.position.set((side * (width + 0.2)) / 2, height / 2, 0.12);
    // Drapes tied back to each side.
    const drape = new THREE.Mesh(new THREE.PlaneGeometry(0.7, height - 0.2), velvet);
    drape.position.set((side * (width - 0.7)) / 2, height / 2 + 0.05, -0.05);
    drape.rotation.y = side * -0.3;
    box.add(column, drape);
  }

  // The crown on top.
  const crown = new THREE.Group();
  crown.position.set(0, height + 0.5, 0.1);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.26, 0.28, 16, 1, true), gold);
  crown.add(band);

  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2;
    const point = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), gold);
    point.position.set(Math.cos(a) * 0.32, 0.22, Math.sin(a) * 0.32);
    crown.add(point);
  }
  box.add(crown);
  return box;
}

export function buildScala(_ctx: VenueContext): VenueBuild {
  const group = new THREE.Group();
  const curtainMap = curtainTexture();
  const mask = openingMask();
  const backdropMap = backdropTexture();
  const valanceMap = valanceTexture();
  const ivoryMap = ivoryTexture();
  const frontMap = frontTexture();
  const boxWall = boxWallTexture();
  const clockMap = clockTexture();
  const ceilingMap = ceilingTexture();
  const textures = [
    curtainMap,
    mask,
    backdropMap,
    valanceMap,
    ivoryMap,
    frontMap,
    boxWall,
    clockMap,
    ceilingMap,
  ];

  const gold = new THREE.MeshStandardMaterial({
    color: '#c9a14a',
    roughness: 0.35,
    metalness: 1,
    side: THREE.DoubleSide,
  });
  const velvet = new THREE.MeshPhysicalMaterial({
    map: curtainMap,
    roughness: 0.85,
    sheen: 1,
    sheenColor: new THREE.Color('#ff6b6b'),
    sheenRoughness: 0.45,
    side: THREE.DoubleSide,
  });
  const ivory = new THREE.MeshStandardMaterial({ map: ivoryMap, roughness: 0.6 });

  // The backdrop, a little way up the stage beyond the curtain.
  const backdrop = new THREE.Mesh(
    new THREE.CylinderGeometry(R + 2.5, R + 2.5, OPENING + 1, 48, 1, true, Math.PI - 0.9, 1.8),
    new THREE.MeshStandardMaterial({
      map: backdropMap,
      emissive: '#ffffff',
      emissiveMap: backdropMap,
      emissiveIntensity: 0.42,
      roughness: 0.9,
      side: THREE.BackSide,
    }),
  );
  backdrop.position.y = (OPENING + 1) / 2;
  group.add(backdrop);

  // The curtain, drawn up and aside: cloth where the mask is white.
  const drawn = new THREE.MeshPhysicalMaterial({
    map: curtainMap,
    alphaMap: mask,
    alphaTest: 0.5,
    roughness: 0.85,
    sheen: 1,
    sheenColor: new THREE.Color('#ff6b6b'),
    sheenRoughness: 0.45,
    side: THREE.BackSide,
  });
  const curtain = new THREE.Mesh(foldedCurtainGeometry(CURTAIN, OPENING + 0.4), drawn);
  curtain.position.y = (OPENING + 0.4) / 2;
  group.add(curtain);

  const valance = new THREE.Mesh(
    new THREE.CylinderGeometry(
      R - 0.25,
      R - 0.25,
      1.3,
      96,
      1,
      true,
      Math.PI - CURTAIN - 0.03,
      (CURTAIN + 0.03) * 2,
    ),
    new THREE.MeshStandardMaterial({
      map: valanceMap,
      alphaTest: 0.5,
      roughness: 0.75,
      side: THREE.BackSide,
    }),
  );
  valance.position.y = OPENING + 0.05;
  group.add(valance);

  // The ivory proscenium: broad pilasters either side, the wall above with its clock.
  const head = new THREE.Mesh(
    new THREE.CylinderGeometry(
      R + 0.05,
      R + 0.05,
      CEILING - OPENING + 0.6,
      64,
      1,
      true,
      Math.PI - PROSCENIUM,
      PROSCENIUM * 2,
    ),
    ivory,
  );
  ivory.side = THREE.BackSide;
  ivoryMap.repeat.set(8, 2);
  head.position.y = (CEILING + OPENING - 0.6) / 2;
  group.add(head);

  const pilasterWidth = (PROSCENIUM - CURTAIN) * R + 0.1;
  const pilasterHeight = OPENING + 0.7 - STALLS_FLOOR;

  for (const side of [-1, 1]) {
    const a = Math.PI + side * (CURTAIN + (PROSCENIUM - CURTAIN) / 2);
    const pilaster = new THREE.Group();
    pilaster.position.copy(onWall(R - 0.15, a, STALLS_FLOOR));
    pilaster.lookAt(0, STALLS_FLOOR, 0);
    const face = new THREE.Mesh(
      new THREE.BoxGeometry(pilasterWidth, pilasterHeight, 0.3),
      new THREE.MeshStandardMaterial({ color: '#e9dfc7', roughness: 0.6 }),
    );
    face.position.y = pilasterHeight / 2;
    pilaster.add(face);

    for (const edge of [-1, 1]) {
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.1, pilasterHeight, 0.34), gold);
      trim.position.set((edge * pilasterWidth) / 2, pilasterHeight / 2, 0);
      pilaster.add(trim);
    }

    const capital = new THREE.Mesh(new THREE.BoxGeometry(pilasterWidth + 0.2, 0.3, 0.4), gold);
    capital.position.y = pilasterHeight;
    pilaster.add(capital);
    group.add(pilaster);
  }

  const arch = new THREE.Mesh(
    new THREE.CylinderGeometry(
      R - 0.3,
      R - 0.3,
      0.35,
      96,
      1,
      true,
      Math.PI - PROSCENIUM,
      PROSCENIUM * 2,
    ),
    gold,
  );
  arch.position.y = OPENING + 0.85;
  group.add(arch);

  const clock = new THREE.Mesh(
    new THREE.CircleGeometry(0.55, 48),
    new THREE.MeshStandardMaterial({ map: clockMap, roughness: 0.5 }),
  );
  clock.position.copy(onWall(R - 0.1, Math.PI, OPENING + 1.75));
  clock.lookAt(0, OPENING + 1.75, 0);
  group.add(clock);

  // The horseshoe: six tiers from the proscenium all the way round, broken at the back by the
  // royal box, which takes the second and third tiers.
  const tiers = {
    tiers: TIERS,
    depth: BOX_DEPTH,
    frontHeight: FRONT_HEIGHT,
    boxWidth: 1.45,
    frontMap,
    wallMap: boxWall,
    wallTop: CEILING,
    soffitColor: '#2a0508',
    partition: gold,
    lamps: 'centres' as const,
  };
  const royal = 2 * Math.PI;
  group.add(
    buildBoxTiers({
      ...tiers,
      sides: [
        [Math.PI + PROSCENIUM, royal - ROYAL],
        [royal + ROYAL, 3 * Math.PI - PROSCENIUM],
      ],
    }),
    buildBoxTiers({
      ...tiers,
      sides: [[royal - ROYAL, royal + ROYAL]],
      tiers: [TIERS[0]],
      tierGap: TIER_GAP,
    }),
    buildBoxTiers({
      ...tiers,
      sides: [[royal - ROYAL, royal + ROYAL]],
      tiers: TIERS.slice(3),
      wall: false,
    }),
  );
  group.add(royalBox(gold, velvet));

  // The red stalls, the painted ceiling, the great chandelier.
  group.add(buildStalls({ carpet: '#5a1218', seat: '#9a1b24', frame: '#3a2416' }));
  group.add(
    buildCeiling(CEILING, new THREE.MeshStandardMaterial({ map: ceilingMap, roughness: 0.8 })),
  );
  group.add(buildChandelier(new THREE.Vector3(0, CEILING, 5.5), 3));

  // Footlights on the curtain, a soft gold glow along the boxes.
  const footlights = new THREE.PointLight('#ffb070', 60, 20, 2);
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
    fog: { color: '#120506', near: 18, far: 42 },
    environmentIntensity: 0.3,
    exposure: 0.95,
  };
}
