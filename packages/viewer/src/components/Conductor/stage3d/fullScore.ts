import * as THREE from 'three';

import { canvasTexture, seeded } from './materials';

/** The instruments down the left of each page, top to bottom, as a full score orders them. */
const STAVES: { name: string; clef: 'treble' | 'bass' | 'alto'; group: number }[] = [
  { name: 'Fl.', clef: 'treble', group: 0 },
  { name: 'Ob.', clef: 'treble', group: 0 },
  { name: 'Cl.', clef: 'treble', group: 0 },
  { name: 'Bn.', clef: 'bass', group: 0 },
  { name: 'Hn.', clef: 'treble', group: 1 },
  { name: 'Tpt.', clef: 'treble', group: 1 },
  { name: 'Timp.', clef: 'bass', group: 2 },
  { name: 'Vln. I', clef: 'treble', group: 3 },
  { name: 'Vln. II', clef: 'treble', group: 3 },
  { name: 'Vla.', clef: 'alto', group: 3 },
  { name: 'Vc.', clef: 'bass', group: 3 },
  { name: 'Cb.', clef: 'bass', group: 3 },
];

const W = 2048;
const H = 1120;
const INK = '#2b241b';

function treble(ctx: CanvasRenderingContext2D, x: number, top: number, gap: number): void {
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(x + gap * 0.5, top + gap * 5.6);
  ctx.bezierCurveTo(
    x - gap * 0.4,
    top + gap * 5.3,
    x + gap * 0.2,
    top - gap * 1.2,
    x + gap * 0.9,
    top - gap * 0.6,
  );
  ctx.bezierCurveTo(
    x + gap * 1.4,
    top + gap * 0.4,
    x - gap * 0.6,
    top + gap * 2.2,
    x - gap * 0.4,
    top + gap * 3.2,
  );
  ctx.bezierCurveTo(
    x - gap * 0.2,
    top + gap * 4.4,
    x + gap * 1.5,
    top + gap * 4.2,
    x + gap * 1.3,
    top + gap * 3,
  );
  ctx.bezierCurveTo(
    x + gap * 1.1,
    top + gap * 2,
    x - gap * 0.1,
    top + gap * 2.3,
    x + gap * 0.3,
    top + gap * 3.3,
  );
  ctx.stroke();
}

function bass(ctx: CanvasRenderingContext2D, x: number, top: number, gap: number): void {
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(x, top + gap * 1.2);
  ctx.bezierCurveTo(
    x + gap * 0.2,
    top - gap * 0.2,
    x + gap * 1.7,
    top - gap * 0.1,
    x + gap * 1.5,
    top + gap * 1.5,
  );
  ctx.bezierCurveTo(
    x + gap * 1.3,
    top + gap * 2.8,
    x + gap * 0.4,
    top + gap * 3.5,
    x - gap * 0.1,
    top + gap * 3.8,
  );
  ctx.stroke();
  for (const dy of [0.6, 1.6]) {
    ctx.beginPath();
    ctx.arc(x + gap * 2.1, top + gap * dy, gap * 0.22, 0, Math.PI * 2);
    ctx.fill();
  }
}

function alto(ctx: CanvasRenderingContext2D, x: number, top: number, gap: number): void {
  ctx.fillRect(x, top, gap * 0.35, gap * 4);
  ctx.fillRect(x + gap * 0.5, top, gap * 0.12, gap * 4);
  ctx.lineWidth = 2.2;
  for (const dy of [0, 2]) {
    ctx.beginPath();
    ctx.moveTo(x + gap * 0.7, top + gap * (dy + 2) - 0.5);
    ctx.bezierCurveTo(
      x + gap * 1.8,
      top + gap * (dy + 1.6),
      x + gap * 1.8,
      top + gap * dy,
      x + gap * 0.9,
      top + gap * dy,
    );
    ctx.stroke();
  }
}

/** One page of a full score: a single system of every instrument, bracketed by section. */
function drawPage(ctx: CanvasRenderingContext2D, x0: number, pageW: number, seed: number): void {
  const rand = seeded(seed);
  const gap = 10;
  const staffH = gap * 4;
  const spacing = 78;
  const top0 = 92;
  const left = x0 + 150;
  const right = x0 + pageW - 60;
  ctx.fillStyle = INK;
  ctx.strokeStyle = INK;

  // Bar lengths for the page; the first bar is wider for the clefs.
  const bars = 4;
  const firstExtra = 70;
  const barW = (right - left - firstExtra) / bars;
  const barX = (b: number) => left + firstExtra + b * barW;

  STAVES.forEach((staff, i) => {
    const top = top0 + i * spacing;

    // The five lines.
    ctx.lineWidth = 1.2;
    for (let l = 0; l < 5; l++) {
      ctx.beginPath();
      ctx.moveTo(left, top + l * gap);
      ctx.lineTo(right, top + l * gap);
      ctx.stroke();
    }

    // Name and clef.
    ctx.font = 'italic 22px Georgia, serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(staff.name, left - 18, top + staffH / 2);
    if (staff.clef === 'treble') treble(ctx, left + 14, top, gap);
    else if (staff.clef === 'bass') bass(ctx, left + 10, top, gap);
    else alto(ctx, left + 10, top, gap);

    // Notes: a few per bar, each a filled head with a stem, some pairs beamed.
    for (let b = 0; b < bars; b++) {
      const resting = rand() < 0.18;

      if (resting) {
        ctx.fillRect(barX(b) + barW / 2 - 9, top + gap * 1, 18, gap * 0.5);
        continue;
      }

      const count = [2, 3, 4, 4][Math.floor(rand() * 4)];
      let prev: { x: number; y: number } | null = null;

      for (let n = 0; n < count; n++) {
        const x = barX(b) + ((n + 0.6) / count) * barW;
        const step = Math.floor(rand() * 9) - 1;
        const y = top + staffH - step * (gap / 2);
        ctx.beginPath();
        ctx.ellipse(x, y, gap * 0.62, gap * 0.45, -0.35, 0, Math.PI * 2);
        ctx.fill();
        // Ledger line below or above the staff.
        if (y > top + staffH + 1 || y < top - 1) ctx.fillRect(x - gap, y - 0.6, gap * 2, 1.2);
        const up = y > top + staffH / 2;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        const sx = up ? x + gap * 0.55 : x - gap * 0.55;
        ctx.moveTo(sx, y);
        ctx.lineTo(sx, up ? y - gap * 3.4 : y + gap * 3.4);
        ctx.stroke();

        // Beam the pairs of a four-note bar.
        if (count === 4 && n % 2 === 1 && prev) {
          const by = up ? Math.min(prev.y, y) - gap * 3.4 : Math.max(prev.y, y) + gap * 3.4;
          ctx.fillRect(prev.x + (up ? gap * 0.55 : -gap * 0.55), by - (up ? 0 : 4), x - prev.x, 4);
        }
        prev = { x, y };
      }
    }
  });

  // Barlines through each bracketed group, and the system's left line and brackets.
  const groups = [...new Set(STAVES.map((s) => s.group))];
  ctx.lineWidth = 1.6;

  for (const g of groups) {
    const idx = STAVES.map((s, i) => (s.group === g ? i : -1)).filter((i) => i >= 0);
    const gTop = top0 + idx[0] * spacing;
    const gBottom = top0 + idx[idx.length - 1] * spacing + staffH;

    for (let b = 0; b <= bars; b++) {
      const x = b === bars ? right : barX(b);
      ctx.beginPath();
      ctx.moveTo(x, gTop);
      ctx.lineTo(x, gBottom);
      ctx.stroke();
    }
    // The section bracket, with its hooks.
    ctx.fillRect(left - 12, gTop - 4, 5, gBottom - gTop + 8);
    ctx.fillRect(left - 12, gTop - 6, 14, 3);
    ctx.fillRect(left - 12, gBottom + 3, 14, 3);
  }
  ctx.fillRect(left - 1, top0, 2, top0 + (STAVES.length - 1) * spacing + staffH - top0);

  // A bar number over the first bar.
  ctx.font = 'italic 20px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText(String(5 + seed * 4), left + firstExtra, top0 - 26);
}

/**
 * The conductor's own copy, open on the desk: two facing pages of a full score, every
 * instrument of the orchestra down the side, bracketed by section. Drawn once, in code.
 */
export function fullScoreTexture(maxAnisotropy: number): THREE.Texture {
  const texture = canvasTexture(W, (ctx) => {
    // canvasTexture makes a square canvas; the book is wider than it is tall.
    ctx.canvas.height = H;
    const pageW = W / 2;

    for (const side of [0, 1]) {
      const x0 = side * pageW;
      const paper = ctx.createLinearGradient(x0, 0, x0 + pageW, 0);
      // Darker towards the spine, where the pages curve into the binding.
      paper.addColorStop(side ? 0 : 0.85, side ? '#d9d0bb' : '#f4eedf');
      paper.addColorStop(side ? 0.15 : 1, side ? '#f4eedf' : '#d9d0bb');
      ctx.fillStyle = paper;
      ctx.fillRect(x0, 0, pageW, H);
      drawPage(ctx, x0, pageW, side + 1);
    }
    ctx.fillStyle = 'rgba(60, 45, 30, 0.35)';
    ctx.fillRect(W / 2 - 2, 0, 4, H);
  });
  texture.anisotropy = maxAnisotropy;
  return texture;
}
