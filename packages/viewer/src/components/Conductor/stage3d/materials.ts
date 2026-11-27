import * as THREE from 'three';

/**
 * Every material and texture the hall uses, made once per scene and shared by all musicians,
 * so a full orchestra costs a handful of shader programs rather than hundreds.
 */
export interface StageMaterials {
  suit: THREE.MeshStandardMaterial;
  skins: THREE.MeshStandardMaterial[];
  hair: THREE.MeshStandardMaterial[];
  chair: THREE.MeshStandardMaterial;
  standMetal: THREE.MeshStandardMaterial;
  paper: THREE.MeshStandardMaterial;
  standLight: THREE.MeshBasicMaterial;
  varnish: THREE.MeshPhysicalMaterial;
  darkVarnish: THREE.MeshPhysicalMaterial;
  ebony: THREE.MeshStandardMaterial;
  maple: THREE.MeshStandardMaterial;
  bowHair: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  silver: THREE.MeshStandardMaterial;
  blackwood: THREE.MeshStandardMaterial;
  copper: THREE.MeshStandardMaterial;
  drumHead: THREE.MeshStandardMaterial;
  lacquer: THREE.MeshPhysicalMaterial;
  ivory: THREE.MeshStandardMaterial;
  floor: THREE.MeshStandardMaterial;
  riser: THREE.MeshStandardMaterial;
  wall: THREE.MeshStandardMaterial;
  glowTexture: THREE.Texture;
  textures: THREE.Texture[];
}

export function canvasTexture(
  size: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Deterministic noise, so the planks look the same on every visit. */
export function seeded(seed: number): () => number {
  let s = seed;

  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function woodFloorTexture(): THREE.Texture {
  const rand = seeded(7);
  const texture = canvasTexture(512, (ctx) => {
    const plank = 512 / 8;

    for (let i = 0; i < 8; i++) {
      const tone = 0.82 + rand() * 0.3;
      const r = Math.round(118 * tone);
      const g = Math.round(74 * tone);
      const b = Math.round(42 * tone);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(i * plank, 0, plank, 512);
      // Grain
      for (let k = 0; k < 40; k++) {
        ctx.strokeStyle = `rgba(40,22,10,${0.05 + rand() * 0.08})`;
        ctx.lineWidth = 0.5 + rand() * 1.5;
        const x = i * plank + rand() * plank;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.bezierCurveTo(x + rand() * 6 - 3, 170, x + rand() * 6 - 3, 340, x, 512);
        ctx.stroke();
      }
      // Seams between planks and their staggered ends
      ctx.fillStyle = 'rgba(20,10,4,0.55)';
      ctx.fillRect(i * plank, 0, 1.5, 512);
      ctx.fillRect(i * plank, ((i * 197) % 512) + 0.5, plank, 1.5);
    }
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(20, 20);
  return texture;
}

function wallPanelTexture(): THREE.Texture {
  const rand = seeded(11);
  const texture = canvasTexture(256, (ctx) => {
    ctx.fillStyle = '#3a2416';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 16; i++) {
      const tone = 0.75 + rand() * 0.35;
      ctx.fillStyle = `rgb(${Math.round(92 * tone)},${Math.round(58 * tone)},${Math.round(34 * tone)})`;
      ctx.fillRect(i * 16 + 2, 0, 12, 256);
    }
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(10, 1);
  return texture;
}

function glowTexture(): THREE.Texture {
  return canvasTexture(128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });
}

export function createStageMaterials(): StageMaterials {
  const floorMap = woodFloorTexture();
  const wallMap = wallPanelTexture();
  const glow = glowTexture();

  const std = (color: string, roughness: number, metalness = 0) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness });

  return {
    suit: std('#16161c', 0.85),
    skins: ['#f1c9a5', '#e0ac69', '#c68642', '#8d5524', '#ffdbac'].map((c) => std(c, 0.7)),
    hair: ['#1c140f', '#3b2a1d', '#6b4a2b', '#9a9a9a', '#0d0d0d'].map((c) => std(c, 0.9)),
    chair: std('#141418', 0.6),
    standMetal: std('#1d1d22', 0.45, 0.6),
    paper: std('#f3eedf', 0.9),
    standLight: new THREE.MeshBasicMaterial({ color: '#ffe2a8' }),
    varnish: new THREE.MeshPhysicalMaterial({
      color: '#8a3c12',
      roughness: 0.32,
      clearcoat: 1,
      clearcoatRoughness: 0.15,
    }),
    darkVarnish: new THREE.MeshPhysicalMaterial({
      color: '#5a2610',
      roughness: 0.35,
      clearcoat: 1,
      clearcoatRoughness: 0.2,
    }),
    ebony: std('#0f0d0c', 0.4),
    maple: std('#d9b98a', 0.6),
    bowHair: std('#efe9dc', 0.8),
    brass: std('#d6aa4c', 0.22, 1),
    silver: std('#dcdde3', 0.18, 1),
    blackwood: std('#17110e', 0.35),
    copper: std('#b9733e', 0.3, 1),
    drumHead: std('#ece3cc', 0.75),
    lacquer: new THREE.MeshPhysicalMaterial({
      color: '#08080a',
      roughness: 0.18,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
    }),
    ivory: std('#f4f0e6', 0.5),
    floor: new THREE.MeshStandardMaterial({ map: floorMap, roughness: 0.5, color: '#9c8270' }),
    riser: new THREE.MeshStandardMaterial({ map: floorMap, roughness: 0.6, color: '#8a7466' }),
    wall: new THREE.MeshStandardMaterial({ map: wallMap, roughness: 0.8, color: '#6e5a4e' }),
    glowTexture: glow,
    textures: [floorMap, wallMap, glow],
  };
}
