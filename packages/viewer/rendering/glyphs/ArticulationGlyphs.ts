import {
  Arpeggio,
  Articulation,
  Bowing,
  FermataShape,
  Ornament,
  OrnamentDetails,
} from '../../models/types';
import { isMusicFontReady } from '../musicFont';
import { SMUFL, drawSmuflGlyph, smuflAdvanceSpaces, smuflInkBox } from './smufl';

/**
 * Draw professional musical articulations
 */
export function drawArticulation(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  articulation: Articulation,
  stemDirection: 'up' | 'down',
  ls: number,
  color: string = '#000',
  _musicFont: 'Standard' | 'Leland' | 'Jazz' = 'Standard',
  /** Only read for a fermata, which is the one articulation whose sign has lengths. */
  fermataShape: FermataShape = 'normal',
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = ls * 0.12;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // `y` is the near edge of the mark — the bottom of one placed above the staff, the top of
  // one placed below — matching what the caller registers with the collision engine. It used
  // to be an anchor a space and a half away from the drawing, which put every articulation's
  // ink well outside the rectangle reserved for it: the engine kept clear a strip the mark
  // was not in, and the mark itself sat on whatever was beyond. It also quietly defeated the
  // snap-to-space rule, which was snapping the anchor rather than the dot.
  const isAbove = stemDirection === 'down';
  const ay = y + (isAbove ? -ls * 0.4 : ls * 0.4);

  // The engraved mark. SMuFL cuts each articulation as an above/below pair whose ink lies
  // wholly on one side of the baseline, which is the same contract `y` already carries — the
  // near edge of the mark — so the baseline is `y` and the glyph reaches away from the note.
  const fontGlyph = isMusicFontReady()
    ? articulationGlyph(articulation, isAbove, fermataShape)
    : undefined;

  if (fontGlyph) {
    const halfWidth = (smuflAdvanceSpaces(fontGlyph) / 2) * ls;
    const yOffset = articulation === Articulation.Caesura ? ls * 1.06 : 0;

    drawSmuflGlyph(ctx, fontGlyph, x - halfWidth, y + yOffset, ls, { color });
    ctx.restore();
    return;
  }

  let aw, ah, fy, fw, cy, cx, by, bx, pathData, scale;

  switch (articulation) {
    case Articulation.Staccato:
      ctx.beginPath();
      ctx.arc(x, ay, ls * 0.15, 0, Math.PI * 2);
      ctx.fill();
      break;

    case Articulation.Spiccato:
      // A filled wedge, point away from the note — narrower and taller than a
      // staccatissimo, which is the mark it is most often confused with.
      ctx.beginPath();
      if (isAbove) {
        ctx.moveTo(x, ay - ls * 0.42);
        ctx.lineTo(x - ls * 0.17, ay + ls * 0.2);
        ctx.lineTo(x + ls * 0.17, ay + ls * 0.2);
      } else {
        ctx.moveTo(x, ay + ls * 0.42);
        ctx.lineTo(x - ls * 0.17, ay - ls * 0.2);
        ctx.lineTo(x + ls * 0.17, ay - ls * 0.2);
      }
      ctx.closePath();
      ctx.fill();
      break;

    case Articulation.Stopped:
      // A plus sign.
      ctx.beginPath();
      ctx.lineWidth = ls * 0.14;
      ctx.moveTo(x - ls * 0.3, ay);
      ctx.lineTo(x + ls * 0.3, ay);
      ctx.moveTo(x, ay - ls * 0.3);
      ctx.lineTo(x, ay + ls * 0.3);
      ctx.stroke();
      break;

    case Articulation.Open:
      // A small open circle.
      ctx.beginPath();
      ctx.lineWidth = ls * 0.12;
      ctx.arc(x, ay, ls * 0.26, 0, Math.PI * 2);
      ctx.stroke();
      break;

    case Articulation.SnapPizzicato:
      // A circle with a stem rising from its top — the string being pulled up.
      ctx.beginPath();
      ctx.lineWidth = ls * 0.12;
      ctx.arc(x, ay, ls * 0.26, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, ay - ls * 0.26);
      ctx.lineTo(x, ay - ls * 0.62);
      ctx.stroke();
      break;

    // Jazz inflections are placed against the notehead rather than stacked
    // above or below it like the other articulations, so they ignore `ay`.
    case Articulation.Doit:
    case Articulation.Fall:
    case Articulation.Scoop:
    case Articulation.Plop:
      drawJazzInflection(ctx, x, y, articulation, ls, color);
      break;

    case Articulation.Accent: {
      ctx.beginPath();
      ctx.lineWidth = ls * 0.15;
      aw = ls * 0.45;
      ah = ls * 0.22;
      ctx.moveTo(x - aw, ay - ah);
      ctx.lineTo(x + aw, ay);
      ctx.lineTo(x - aw, ay + ah);
      ctx.stroke();
      break;
    }

    case Articulation.Tenuto:
      ctx.beginPath();
      ctx.lineWidth = ls * 0.18;
      ctx.moveTo(x - ls * 0.5, ay);
      ctx.lineTo(x + ls * 0.5, ay);
      ctx.stroke();
      break;

    case Articulation.Marcato: {
      pathData = 'M2.85,16.7L-0.95,5.95L-1.05,5.95L-4,16.7L-5,16.7L-0.3,0L5.6,16.7L2.85,16.7';
      ctx.save();
      ctx.translate(x, ay);
      // Height is ~16.7. Scale to ~ls * 0.7
      scale = (ls * 0.7) / 16.7;
      ctx.scale(scale, scale);
      if (!isAbove) {
        ctx.scale(1, -1);
      }
      // Center the path (it goes from -5 to 5.6, center is 0.3)
      ctx.translate(-0.3, -8.35);
      ctx.fill(new Path2D(pathData));
      ctx.restore();
      break;
    }

    case Articulation.Staccatissimo: {
      pathData = 'M0.1,6.5L-2.5,0L2.8,0L0.1,6.5';
      ctx.save();
      ctx.translate(x, ay);
      // Height is 6.5. Scale to ~ls * 0.5
      scale = (ls * 0.5) / 6.5;
      ctx.scale(scale, scale);
      if (isAbove) {
        // Point should face towards the note (down).
        // Path already points from y=0 (top) to y=6.5 (bottom).
      } else {
        // Point should face towards the note (up).
        ctx.scale(1, -1);
      }
      // Center the path (width is -2.5 to 2.8, center at 0.15)
      ctx.translate(-0.15, -3.25);
      ctx.fill(new Path2D(pathData));
      ctx.restore();
      break;
    }

    case Articulation.Fermata: {
      fy = y + (isAbove ? -ls * 2.2 : ls * 2.2);
      fw = ls * 0.8;
      ctx.beginPath();
      ctx.lineWidth = ls * 0.12;
      if (isAbove) {
        ctx.arc(x, fy + ls * 0.3, fw, Math.PI, 0, false);
      } else {
        ctx.arc(x, fy - ls * 0.3, fw, 0, Math.PI, false);
      }
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, fy, ls * 0.15, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case Articulation.Caesura: {
      // Straddles the line it is given — the top staff line, when the caller anchors it there.
      cy = y;
      cx = x;
      ctx.lineWidth = ls * 0.2;
      ctx.beginPath();
      // Two slanted lines
      ctx.moveTo(cx - ls * 0.2, cy - ls * 0.5);
      ctx.lineTo(cx + ls * 0.1, cy + ls * 0.5);
      ctx.moveTo(cx + ls * 0.1, cy - ls * 0.5);
      ctx.lineTo(cx + ls * 0.4, cy + ls * 0.5);
      ctx.stroke();
      break;
    }

    case Articulation.BreathMark: {
      // The comma's ink hangs below its baseline, so a baseline a quarter space above the
      // line it is given leaves the body of the comma sitting just clear of that line.
      by = y + (isAbove ? -ls * 0.25 : ls * 1.6);
      bx = x;
      ctx.font = `bold ${ls * 2}px serif`;
      ctx.textAlign = 'center';
      ctx.fillText(',', bx, by);
      break;
    }

    case Articulation.Portato: {
      // Dash (tenuto)
      ctx.beginPath();
      ctx.lineWidth = ls * 0.18;
      ctx.moveTo(x - ls * 0.5, ay);
      ctx.lineTo(x + ls * 0.5, ay);
      ctx.stroke();
      // Dot (staccato) - placed slightly further from the note
      const dotOffset = isAbove ? -ls * 0.4 : ls * 0.4;
      ctx.beginPath();
      ctx.arc(x, ay + dotOffset, ls * 0.15, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case Articulation.SoftAccent: {
      // A hairpin that opens and closes inside the note: the accent swells rather than strikes.
      ctx.beginPath();
      ctx.lineWidth = ls * 0.12;
      aw = ls * 0.65;
      ah = ls * 0.22;
      ctx.moveTo(x - aw, ay);
      ctx.lineTo(x, ay - ah);
      ctx.lineTo(x + aw, ay);
      ctx.lineTo(x, ay + ah);
      ctx.closePath();
      ctx.stroke();
      break;
    }

    case Articulation.Stress: {
      // A short wedge leaning into the beat, thick end trailing.
      ctx.beginPath();
      ctx.lineWidth = ls * 0.1;
      aw = ls * 0.22;
      ah = ls * 0.42;
      ctx.moveTo(x - aw, ay + ah);
      ctx.lineTo(x + aw, ay - ah);
      ctx.lineTo(x + aw * 0.2, ay - ah);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case Articulation.Unstress: {
      // The cup: a weak beat, drawn as a shallow bowl open away from the note.
      ctx.beginPath();
      ctx.lineWidth = ls * 0.12;
      aw = ls * 0.4;
      ctx.moveTo(x - aw, ay - ls * 0.3);
      ctx.quadraticCurveTo(x - aw, ay + ls * 0.25, x, ay + ls * 0.25);
      ctx.quadraticCurveTo(x + aw, ay + ls * 0.25, x + aw, ay - ls * 0.3);
      ctx.stroke();
      break;
    }

    case Articulation.OrganToe: {
      // Pipe organ pedal toe mark (`^` above for right foot, `v` below for left foot; Behind Bars p. 346).
      ctx.beginPath();
      ctx.lineWidth = ls * 0.14;
      aw = ls * 0.32;
      ah = ls * 0.38;
      if (isAbove) {
        ctx.moveTo(x - aw, ay + ah * 0.4);
        ctx.lineTo(x, ay - ah * 0.6);
        ctx.lineTo(x + aw, ay + ah * 0.4);
      } else {
        ctx.moveTo(x - aw, ay - ah * 0.4);
        ctx.lineTo(x, ay + ah * 0.6);
        ctx.lineTo(x + aw, ay - ah * 0.4);
      }
      ctx.stroke();
      break;
    }

    case Articulation.OrganHeel: {
      // Pipe organ pedal heel mark (`o`, Behind Bars p. 346).
      ctx.beginPath();
      ctx.lineWidth = ls * 0.12;
      ctx.arc(x, ay, ls * 0.26, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case Articulation.Legato:
      // Typically no symbol, but could be implied
      break;

    case Articulation.ThumbPosition: {
      // Cello / double-bass thumb position (ϙ, Behind Bars p. 412): vertical oval with short tick below
      const cy = y + (isAbove ? -ls * 0.45 : ls * 0.45);
      ctx.beginPath();
      ctx.lineWidth = ls * 0.14;
      ctx.ellipse(x, cy, ls * 0.24, ls * 0.34, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, cy + ls * 0.34);
      ctx.lineTo(x, cy + ls * 0.62);
      ctx.stroke();
      break;
    }

    case Articulation.SulPonticello: {
      // Bow on bridge glyph (\uE620, Behind Bars p. 409)
      const cy = y + (isAbove ? -ls * 0.45 : ls * 0.45);
      ctx.beginPath();
      ctx.lineWidth = ls * 0.13;
      ctx.arc(x, cy - ls * 0.15, ls * 0.25, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, cy + ls * 0.1);
      ctx.lineTo(x, cy + ls * 0.55);
      ctx.stroke();
      break;
    }

    case Articulation.SulTasto: {
      // Bow over fingerboard glyph (\uE621, Behind Bars p. 409)
      const cy = y + (isAbove ? -ls * 0.45 : ls * 0.45);
      ctx.beginPath();
      ctx.lineWidth = ls * 0.13;
      ctx.moveTo(x - ls * 0.3, cy - ls * 0.3);
      ctx.lineTo(x + ls * 0.3, cy - ls * 0.3);
      ctx.moveTo(x, cy - ls * 0.3);
      ctx.lineTo(x, cy + ls * 0.35);
      ctx.stroke();
      break;
    }

    case Articulation.Choke:
    case Articulation.HarpDamped:
    case Articulation.HalfStopped: {
      // Circled cross (⊕): cymbal choke, harp damping (Behind Bars p. 351), or brass half-stopped (p. 388)
      const cy = y + (isAbove ? -ls * 0.45 : ls * 0.45);
      const r = ls * 0.38;
      ctx.beginPath();
      ctx.lineWidth = ls * 0.13;
      ctx.arc(x, cy, r, 0, Math.PI * 2);
      ctx.moveTo(x - r, cy);
      ctx.lineTo(x + r, cy);
      ctx.moveTo(x, cy - r);
      ctx.lineTo(x, cy + r);
      ctx.stroke();
      break;
    }

    case Articulation.MuteStraight:
    case Articulation.MuteCup:
    case Articulation.MuteHarmon: {
      // Brass mute silhouettes (Behind Bars pp. 390–394)
      const cy = y + (isAbove ? -ls * 0.45 : ls * 0.45);
      ctx.beginPath();
      ctx.lineWidth = ls * 0.13;
      if (articulation === Articulation.MuteStraight) {
        // Tapered cone
        ctx.moveTo(x, cy + ls * 0.35);
        ctx.lineTo(x - ls * 0.3, cy - ls * 0.35);
        ctx.lineTo(x + ls * 0.3, cy - ls * 0.35);
        ctx.closePath();
        ctx.stroke();
      } else if (articulation === Articulation.MuteCup) {
        // Cone with cup rim
        ctx.moveTo(x, cy + ls * 0.35);
        ctx.lineTo(x - ls * 0.25, cy - ls * 0.2);
        ctx.lineTo(x + ls * 0.25, cy - ls * 0.2);
        ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, cy - ls * 0.2, ls * 0.3, Math.PI, 0, false);
        ctx.stroke();
      } else {
        // Harmon bulb + stem
        ctx.arc(x, cy, ls * 0.3, 0, Math.PI * 2);
        ctx.moveTo(x, cy - ls * 0.3);
        ctx.lineTo(x, cy - ls * 0.48);
        ctx.stroke();
      }
      break;
    }

    case Articulation.BeaterSoftYarn:
    case Articulation.BeaterHardYarn:
    case Articulation.BeaterWood:
    case Articulation.BeaterMetal:
    case Articulation.BeaterWireBrush:
    case Articulation.BeaterSoftTimpani:
    case Articulation.BeaterHand: {
      const cy = y + (isAbove ? -ls * 0.5 : ls * 0.5);
      ctx.beginPath();
      ctx.lineWidth = ls * 0.13;
      if (articulation === Articulation.BeaterWireBrush) {
        // Fan of 3 wire bristles on a handle
        ctx.moveTo(x, cy + ls * 0.4);
        ctx.lineTo(x, cy - ls * 0.35);
        ctx.moveTo(x, cy);
        ctx.lineTo(x - ls * 0.3, cy - ls * 0.35);
        ctx.moveTo(x, cy);
        ctx.lineTo(x + ls * 0.3, cy - ls * 0.35);
        ctx.stroke();
      } else if (articulation === Articulation.BeaterMetal) {
        // Hammer T-head on shaft
        ctx.moveTo(x, cy + ls * 0.4);
        ctx.lineTo(x, cy - ls * 0.25);
        ctx.moveTo(x - ls * 0.32, cy - ls * 0.25);
        ctx.lineTo(x + ls * 0.32, cy - ls * 0.25);
        ctx.stroke();
      } else {
        // Mallet shaft + head (open for soft yarn/timpani, filled for hard/wood)
        ctx.moveTo(x, cy + ls * 0.42);
        ctx.lineTo(x, cy - ls * 0.05);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, cy - ls * 0.25, ls * 0.22, 0, Math.PI * 2);
        if (
          articulation === Articulation.BeaterHardYarn ||
          articulation === Articulation.BeaterWood
        ) {
          ctx.fill();
        } else {
          ctx.stroke();
        }
      }
      break;
    }

    case Articulation.PictSuspendedCymbal:
    case Articulation.PictTamTam:
    case Articulation.PictTriangle:
    case Articulation.PictWoodBlock: {
      const cy = y + (isAbove ? -ls * 0.5 : ls * 0.5);
      ctx.beginPath();
      ctx.lineWidth = ls * 0.13;
      if (articulation === Articulation.PictTriangle) {
        ctx.moveTo(x, cy - ls * 0.35);
        ctx.lineTo(x - ls * 0.35, cy + ls * 0.3);
        ctx.lineTo(x + ls * 0.35, cy + ls * 0.3);
        ctx.closePath();
        ctx.stroke();
      } else if (articulation === Articulation.PictTamTam) {
        ctx.arc(x, cy, ls * 0.36, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, cy, ls * 0.15, 0, Math.PI * 2);
        ctx.fill();
      } else if (articulation === Articulation.PictWoodBlock) {
        ctx.strokeRect(x - ls * 0.38, cy - ls * 0.22, ls * 0.76, ls * 0.44);
      } else {
        // Suspended cymbaldome + line
        ctx.moveTo(x - ls * 0.4, cy + ls * 0.1);
        ctx.lineTo(x + ls * 0.4, cy + ls * 0.1);
        ctx.moveTo(x, cy + ls * 0.1);
        ctx.lineTo(x, cy - ls * 0.25);
        ctx.stroke();
      }
      break;
    }
  }

  ctx.restore();
}

/**
 * Draw professional musical ornaments
 */
export function drawOrnament(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  ornament: Ornament,
  ls: number,
  color: string = '#000',
  musicFont: 'Standard' | 'Leland' | 'Jazz' = 'Standard',
  details?: OrnamentDetails,
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = ls * 0.15;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // `y` is the bottom of the ornament, matching every other mark the stack engine places.
  // It used to be an arbitrary anchor three and a half spaces below the drawing, which meant
  // the rectangle the caller registered and the ink it drew were two spaces apart — the
  // engine kept a space clear that nothing was in, while the sign itself sat over whatever
  // was above it.
  const oy = y - ls * 0.85;

  // The engraved sign. A SMuFL ornament's ink sits on and above its baseline, which is exactly
  // what "the bottom of the ornament" means here, so `y` is the baseline with no offset.
  const fontGlyph = isMusicFontReady() ? ornamentGlyph(ornament) : undefined;

  if (fontGlyph) {
    const halfWidth = (smuflAdvanceSpaces(fontGlyph) / 2) * ls;

    drawSmuflGlyph(ctx, fontGlyph, x - halfWidth, y, ls, { color });

    // The trill's wavy extender is a separate decision from its sign, and stays where it was.
    if (ornament === Ornament.Trill && !details?.wavyLine) {
      drawTrillWave(ctx, x + halfWidth, y - ls * 0.9, ls, color);
    }

    ctx.restore();
    return;
  }

  let trFont, waveStart, waveEnd, waveY, waveAmp, waveFreq, pathData, scale;

  switch (ornament) {
    case Ornament.Trill: {
      trFont = musicFont === 'Jazz' ? `"Patrick Hand", cursive` : `"Times New Roman", Times, serif`;
      ctx.font = `italic bold ${ls * 1.6}px ${trFont}`;
      ctx.fillText('tr', x - ls * 0.8, oy + ls * 0.4);
      // Wavy line is omitted when an explicit wavy-line extender is present in MusicXML.
      if (!details?.wavyLine) {
        ctx.beginPath();
        waveStart = x;
        waveEnd = x + ls * 2.5;
        waveY = oy - ls * 0.2;
        waveAmp = ls * 0.2;
        waveFreq = ls * 0.6;
        ctx.moveTo(waveStart, waveY);
        for (let wx = waveStart; wx <= waveEnd; wx += 2) {
          ctx.lineTo(wx, waveY + Math.sin(((wx - waveStart) / waveFreq) * Math.PI * 2) * waveAmp);
        }
        ctx.stroke();
      }
      break;
    }

    case Ornament.Mordent:
    case Ornament.InvertedMordent: {
      // The stroke is what tells them apart, and it belongs to the *mordent*: the zigzag with
      // a vertical line through it drops to the note below, the plain zigzag rises to the note
      // above (Gould p. 123; MusicXML says the same of `<mordent>` and `<inverted-mordent>`).
      // The two paths used to be the other way round, so every mordent in the app was drawn as
      // an upper mordent while playback correctly sounded the lower note.
      const hasStroke = ornament === Ornament.Mordent;
      const pathData = hasStroke
        ? 'M12.8,7.1L8,12.5Q7.45,13.15 6.7,12.65L2.1,8.85Q1.5,8.15 0.8,8.7L0.5,9L0.5,16.4L-0.85,16.4L-0.85,10.4L-2.8,12.5Q-3.35,13.15 -4.05,12.65L-8.7,8.85Q-9.3,8.15 -9.95,8.7L-13,11.9L-13,9.55L-7.25,3.4Q-6.55,2.9 -5.95,3.55L-0.85,7.75L-0.85,0.25L0.5,0.25L0.5,6.7L3.55,3.4Q4.2,2.9 4.8,3.55L9.5,7.3Q10.25,7.85 10.75,7.2L12.8,4.95L12.8,7.1'
        : 'M4.85,-1.774L9.45,2.045Q10.05,2.698 10.75,2.196L13.8,-1.021L13.8,1.291L8.05,7.523Q7.45,8.176 6.75,7.673L2.15,3.854Q1.55,3.201 0.85,3.703L-2.75,7.523Q-3.35,8.176 -4,7.673L-8.65,3.854Q-9.25,3.151 -9.95,3.703L-13,6.92L-13,4.558L-7.25,-1.573Q-6.65,-2.277 -5.95,-1.774L-1.3,2.045Q-0.75,2.698 -0.05,2.196L3.55,-1.573Q4.15,-2.277 4.85,-1.774';

      ctx.save();
      ctx.translate(x, oy);
      const scale = ls / 13;
      ctx.scale(scale, scale);

      // The stroked path is taller and hangs lower in its own box; this recentres it on the
      // same line as the plain one.
      if (hasStroke) ctx.translate(0, -5);

      ctx.fill(new Path2D(pathData));
      ctx.restore();
      break;
    }

    case Ornament.Turn:
    case Ornament.InvertedTurn: {
      // The inverted turn is the turn mirrored, and nothing else — it starts from the note
      // below instead of the note above (Gould p. 124). It used to be drawn as a turn with a
      // vertical line through it, which is a different sign again: MusicXML's `vertical-turn`,
      // a turn played on the beat, which ScoreLabs does not carry.
      pathData =
        'M14.3,5.4Q14.35,7.6 12.55,9.05Q10.75,10.55 8.35,10.6Q4.05,10.35 0.75,7.7L-4.15,4.4Q-6.05,2.95 -8.3,2.8Q-9.95,3.05 -10.65,3.95Q-11.35,4.85 -11.3,5.85Q-11.3,6.8 -10.75,7.45Q-10.2,8.15 -9.1,8.15Q-8.35,8.05 -7.75,7.55Q-7.15,7.05 -6.05,7Q-4.6,7 -4.05,8.15Q-3.95,9.5 -5.15,10.05L-7.5,10.6Q-10.15,10.4 -11.55,8.75Q-13,7.05 -13,4.75Q-12.75,2.6 -11.1,1.4Q-9.5,0.25 -7.1,0Q-2.75,0.2 0.65,2.9L5.45,6.3L7.35,7.35L9.55,7.8Q11.5,7.55 12.2,6.4Q12.9,5.25 12.65,4.15Q12.3,2.5 10.55,2.45Q9.8,2.55 9.15,3.05L7.35,3.6Q5.65,3.5 5.45,2Q5.55,0.9 6.7,0.45L8.85,0Q11.35,0.1 12.75,1.65Q14.15,3.25 14.3,5.4';

      ctx.save();
      ctx.translate(x, oy);
      scale = ls / 13;
      ctx.scale(ornament === Ornament.InvertedTurn ? -scale : scale, scale);
      ctx.fill(new Path2D(pathData));
      ctx.restore();
      break;
    }

    case Ornament.DelayedTurn: {
      pathData =
        'M14.3,5.4Q14.35,7.6 12.55,9.05Q10.75,10.55 8.35,10.6Q4.05,10.35 0.75,7.7L-4.15,4.4Q-6.05,2.95 -8.3,2.8Q-9.95,3.05 -10.65,3.95Q-11.35,4.85 -11.3,5.85Q-11.3,6.8 -10.75,7.45Q-10.2,8.15 -9.1,8.15Q-8.35,8.05 -7.75,7.55Q-7.15,7.05 -6.05,7Q-4.6,7 -4.05,8.15Q-3.95,9.5 -5.15,10.05L-7.5,10.6Q-10.15,10.4 -11.55,8.75Q-13,7.05 -13,4.75Q-12.75,2.6 -11.1,1.4Q-9.5,0.25 -7.1,0Q-2.75,0.2 0.65,2.9L5.45,6.3L7.35,7.35L9.55,7.8Q11.5,7.55 12.2,6.4Q12.9,5.25 12.65,4.15Q12.3,2.5 10.55,2.45Q9.8,2.55 9.15,3.05L7.35,3.6Q5.65,3.5 5.45,2Q5.55,0.9 6.7,0.45L8.85,0Q11.35,0.1 12.75,1.65Q14.15,3.25 14.3,5.4';
      ctx.save();
      ctx.translate(x + ls * 1.3, oy);
      scale = ls / 13;
      ctx.scale(scale, scale);
      ctx.fill(new Path2D(pathData));
      ctx.restore();
      break;
    }
  }

  ctx.restore();
}

/**
 * Draw arpeggio squiggle
 */
export function drawArpeggio(
  ctx: CanvasRenderingContext2D,
  x: number,
  yStart: number,
  yEnd: number,
  ls: number,
  color: string = '#000',
  type?: Arpeggio,
): void {
  ctx.save();
  ctx.fillStyle = color;

  // A non-arpeggiate is not a wavy line at all: it is a straight bracket beside the chord,
  // hooked toward the noteheads at both ends, and it means the opposite — play the chord
  // together (Gould p. 133). Drawing it as a squiggle told the player to roll it.
  if (type === Arpeggio.NonArpeggiate) {
    const hook = ls * 0.45;
    ctx.strokeStyle = color;
    ctx.lineWidth = ls * 0.13;
    ctx.beginPath();
    ctx.moveTo(x + hook, yStart);
    ctx.lineTo(x, yStart);
    ctx.lineTo(x, yEnd);
    ctx.lineTo(x + hook, yEnd);
    ctx.stroke();
    ctx.restore();
    return;
  }

  const segmentHeight = 10;
  const targetSegmentHeight = ls * 0.8;
  const numSegments = Math.max(1, Math.round((yEnd - yStart) / targetSegmentHeight));
  const actualScaledHeight = (yEnd - yStart) / numSegments;
  const pathScale = actualScaledHeight / segmentHeight;

  const arpeggioPath = new Path2D(
    'M2.95,-10L4.35,-8.5Q5.05,-7.65 5.25,-6.7Q5.05,-5.25 3.6,-4.15Q2.3,-3.2 2.05,-1.85Q2.15,-1.05 2.95,0L2.25,0L0.9,-1.5Q0.2,-2.35 0,-3.3Q0.2,-4.8 1.65,-5.8Q2.95,-6.8 3.2,-8.1Q3,-9.25 2.25,-10L2.95,-10',
  );

  ctx.save();
  ctx.translate(x, yStart);
  ctx.scale(pathScale, pathScale);

  for (let i = 0; i < numSegments; i++) {
    ctx.save();
    // Path goes from y=-10 to y=0. Translate by (i+1)*10 to align.
    // X range is 0 to ~5.25, center at ~2.6.
    ctx.translate(-2.6, (i + 1) * segmentHeight);
    ctx.fill(arpeggioPath);
    ctx.restore();
  }
  ctx.restore();

  // Draw arrows if specified
  const arrowWidth = ls * 0.35;

  if (type === Arpeggio.Up) {
    ctx.beginPath();
    ctx.moveTo(x - arrowWidth, yStart + ls * 0.4);
    ctx.lineTo(x + arrowWidth, yStart + ls * 0.4);
    ctx.lineTo(x, yStart - ls * 0.2);
    ctx.fill();
  } else if (type === Arpeggio.Down) {
    ctx.beginPath();
    ctx.moveTo(x - arrowWidth, yEnd - ls * 0.4);
    ctx.lineTo(x + arrowWidth, yEnd - ls * 0.4);
    ctx.lineTo(x, yEnd + ls * 0.2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Draw professional bowing marks
 */
export function drawBowing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  bowing: Bowing,
  ls: number,
  isAbove: boolean,
  color: string = '#000',
): void {
  /*
   * Set on `y` — its bottom there over the note, its top there under it — which is where the
   * stack engine placed it and where it is registered. It was drawn a space and a half further
   * out than that, floating over whatever stood in the space it had claimed, and hand-drawn at
   * eight-tenths of a space where the engraved sign is the width of a notehead.
   */
  if (isMusicFontReady()) {
    const glyph = bowing === Bowing.DownBow ? SMUFL.stringsDownBow : SMUFL.stringsUpBow;
    const ink = smuflInkBox(glyph);
    const baseline = isAbove ? y - ink.bottom * ls : y - ink.top * ls;
    drawSmuflGlyph(ctx, glyph, x, baseline, ls, { align: 'center', color });
    return;
  }

  ctx.save();
  ctx.fillStyle = color;

  const by = y + (isAbove ? -ls * 0.4 : ls * 0.4);

  if (bowing === Bowing.DownBow) {
    // Path provided: M7.6,14.05L6.35,14.05L6.35,6.1L-4.75,6.1L-4.75,14.05L-6,14.05L-6,0L7.6,0L7.6,14.05
    const pathData =
      'M7.6,14.05L6.35,14.05L6.35,6.1L-4.75,6.1L-4.75,14.05L-6,14.05L-6,0L7.6,0L7.6,14.05';
    ctx.save();
    ctx.translate(x, by);
    // Scale to fit ls. The path is ~13.6 units wide and ~14 units high.
    const scale = (ls / 14) * 0.8;
    ctx.scale(scale, scale);
    // Center the path (it goes from -6 to 7.6, center is 0.8)
    ctx.translate(-0.8, -7);
    ctx.fill(new Path2D(pathData));
    ctx.restore();
  } else {
    // Up bow professional path: M0.65,16.7L-4,0L-2.8,0L0.65,13.2L0.7,13.2L4.1,0L5.2,0L0.65,16.7
    const pathData = 'M0.65,16.7L-4,0L-2.8,0L0.65,13.2L0.7,13.2L4.1,0L5.2,0L0.65,16.7';
    ctx.save();
    ctx.translate(x, by);
    // Height is ~16.7. Scale to ~ls * 0.8
    const scale = (ls * 0.8) / 16.7;
    ctx.scale(scale, scale);
    // Path points down (0 to 16.7). Up bow should point DOWN towards the notehead.
    // Center the path (width is -4 to 5.2, center is 0.6)
    ctx.translate(-0.6, -8.35);
    ctx.fill(new Path2D(pathData));
    ctx.restore();
  }

  ctx.restore();
}

// ─── Trill extension line ─────────────────────────────────────────────────────

/**
 * One period of the engraved trill wave — two humps, spanning x 0→26.8 in glyph
 * units and centred on y = 0. It is drawn as a filled ribbon rather than a
 * stroke, which is what gives the wave its thick-thin taper; a plain sine
 * stroke reads as a spring rather than as engraving.
 *
 * The tile is designed to repeat: its right edge continues the shape its left
 * edge starts, so consecutive copies join without a seam.
 */
const TRILL_WAVE_PATH =
  'M17.85,-4.8L22.45,-1Q23.05,-0.35 23.75,-0.85L26.8,-4.05L26.8,-1.75L21.05,4.45Q20.45,5.1 19.75,4.6L15.15,0.8Q14.55,0.15 13.85,0.65L10.25,4.45Q9.65,5.1 9,4.6L4.35,0.8Q3.75,0.1 3.05,0.65L0,3.85L0,1.5L5.75,-4.6Q6.35,-5.3 7.05,-4.8L11.7,-1Q12.25,-0.35 12.95,-0.85L16.55,-4.6Q17.15,-5.3 17.85,-4.8';

/** Width of one tile in the path's own units. */
const TRILL_WAVE_TILE_UNITS = 26.8;

/**
 * How wide one tile should be on the page, in staff spaces. Two humps per tile,
 * so each hump lands near 0.6 staff spaces — the wavelength the old sine
 * approximation used, kept so existing scores don't shift.
 */
const TRILL_WAVE_TILE_STAFF_SPACES = 1.2;

let cachedTrillWavePath: Path2D | null = null;

function getTrillWavePath(): Path2D | null {
  if (typeof Path2D === 'undefined') return null;
  if (!cachedTrillWavePath) cachedTrillWavePath = new Path2D(TRILL_WAVE_PATH);
  return cachedTrillWavePath;
}

/**
 * Draw a trill's wavy extension line from `x1` to `x2`, centred on `y`.
 *
 * The tile is repeated across the span and clipped to it, so the line stops
 * exactly where the trill stops instead of overshooting by up to a whole tile.
 */
export function drawTrillWavyLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  x2: number,
  y: number,
  staffLineSpacing: number,
  color: string = '#000',
): void {
  const path = getTrillWavePath();
  const width = x2 - x1;
  if (!path || width <= 0) return;

  const ls = staffLineSpacing;
  const scale = (ls * TRILL_WAVE_TILE_STAFF_SPACES) / TRILL_WAVE_TILE_UNITS;
  const tileWidth = TRILL_WAVE_TILE_UNITS * scale;
  // The path reaches about ±5.3 units either side of its centreline.
  const halfHeight = 5.3 * scale;

  ctx.save();

  ctx.beginPath();
  ctx.rect(x1, y - halfHeight, width, halfHeight * 2);
  ctx.clip();

  ctx.fillStyle = color;
  ctx.translate(x1, y);
  ctx.scale(scale, scale);

  // One extra tile so the clip, not the loop, decides where the line ends.
  const tiles = Math.ceil(width / tileWidth) + 1;

  for (let i = 0; i < tiles; i++) {
    ctx.fill(path);
    ctx.translate(TRILL_WAVE_TILE_UNITS, 0);
  }

  ctx.restore();
}

// ─── Jazz pitch inflections ───────────────────────────────────────────────────
//
// Doit, fall, scoop and plop: the note is bent away from or into. All four are
// built from one curve, placed and mirrored differently — a doit rises away to
// the right, a scoop rises into the note from the left, and a plop is the same
// curve flipped to drop into it from above.
//
// The coordinates below come from engraved reference glyphs whose own notehead
// is this notehead path at half scale, which fixes the conversion: one glyph
// unit is `ls / 5.2`.

/** Rises left-to-right. Used as-is for doit and scoop, mirrored for plop. */
const JAZZ_CURVE_PATH =
  'M0.8946198,5.0775169Q7.707703275,4.809784475 13.416165,1.1625042Q19.983456,-3.692162125 22.15731,-11.625713Q24.272541,-11.799181275 23.723043,-9.4144189Q19.2641204,3.242417425 6.7027564,7.9250343Q3.9189615825,8.8722898 0.99414587,9.0346622Q-0.4527988525,7.993417775 0.18496889,6.0314828Q0.2840982475,5.318978625 0.8946198,5.0775169Z';

let cachedJazzCurve: Path2D | null = null;

function getJazzCurve(): Path2D | null {
  if (typeof Path2D === 'undefined') return null;
  if (!cachedJazzCurve) cachedJazzCurve = new Path2D(JAZZ_CURVE_PATH);
  return cachedJazzCurve;
}

/** One glyph unit, in pixels. */
const jazzUnit = (ls: number) => ls / 5.2;

/**
 * Where each mark sits relative to the notehead centre, in glyph units, and
 * whether the curve is flipped vertically. Straight from the reference glyphs'
 * own transforms.
 */
const JAZZ_PLACEMENT: Record<string, { dx: number; dy: number; flipY: boolean }> = {
  doit: { dx: 7.9, dy: -10.1, flipY: false },
  scoop: { dx: -9.5725, dy: -2.3, flipY: false },
  plop: { dx: -9.7825, dy: -15.2, flipY: true },
};

/** The curve is drawn inside its own 0.35 scale, as the reference does. */
const JAZZ_CURVE_SCALE = 0.35;

export function drawJazzInflection(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  kind: 'doit' | 'fall' | 'scoop' | 'plop',
  staffLineSpacing: number,
  color: string = '#000',
): void {
  const ls = staffLineSpacing;
  const unit = jazzUnit(ls);

  if (kind === 'fall') {
    // A fall is a wavy diagonal dropping away to the right — the trill wave on
    // a 45 degree slope, which is exactly how the reference builds it.
    ctx.save();
    ctx.translate(x + 8.15 * unit, y + 11.25 * unit - ls * 2.2);
    ctx.rotate(Math.PI / 4);
    drawTrillWavyLine(ctx, 0, ls * 1.6, 0, ls, color);
    ctx.restore();
    return;
  }

  const path = getJazzCurve();
  const place = JAZZ_PLACEMENT[kind];
  if (!path || !place) return;

  ctx.save();
  ctx.fillStyle = color;
  ctx.translate(x + place.dx * unit, y + place.dy * unit);
  ctx.scale(JAZZ_CURVE_SCALE * unit, JAZZ_CURVE_SCALE * unit * (place.flipY ? -1 : 1));
  ctx.fill(path);
  ctx.restore();
}

/**
 * The music font's sign for an ornament, or `undefined` where it has none to give.
 *
 * The tremolos are the deliberate gap: they are strokes cut across a stem, positioned against
 * the stem's own geometry, not a stamp placed above a note — so they stay hand-drawn.
 *
 * `Mordent` takes SMuFL's `ornamentMordent` and `InvertedMordent` takes `ornamentShortTrill`.
 * The names disagree; the signs are what matter. The stroke belongs to the mordent, which drops
 * to the note below (Gould p. 123, and MusicXML's `<mordent>`/`<inverted-mordent>` agree). This
 * pair was drawn the wrong way round once already — see `NOT-O1`.
 */
export function ornamentGlyph(ornament: Ornament): string | undefined {
  switch (ornament) {
    case Ornament.Trill:
      return SMUFL.ornamentTrill;
    case Ornament.Mordent:
      return SMUFL.ornamentMordent;
    case Ornament.InvertedMordent:
      return SMUFL.ornamentShortTrill;
    case Ornament.Turn:
    case Ornament.DelayedTurn:
      return SMUFL.ornamentTurn;
    case Ornament.InvertedTurn:
      return SMUFL.ornamentTurnInverted;
    case Ornament.Schleifer:
      return SMUFL.ornamentSchleifer;
    case Ornament.Haydn:
      return SMUFL.ornamentHaydn;
    case Ornament.Tremblement:
      return SMUFL.ornamentTremblement;
    default:
      return undefined;
  }
}

/** The trill's wavy extender, drawn from the end of the `tr`. */
function drawTrillWave(
  ctx: CanvasRenderingContext2D,
  startX: number,
  y: number,
  ls: number,
  color: string,
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = ls * 0.15;
  // Wave length of 1.4 spaces attached to SMuFL ornamentTrill (halfWidth ~1.04 spaces)
  // keeps the total reach at ~2.44 spaces, well inside elementRight (2.7 spaces).
  const end = startX + ls * 1.4;
  const amp = ls * 0.2;
  const freq = ls * 0.5;

  ctx.moveTo(startX, y);
  for (let wx = startX; wx < end; wx += 1) {
    ctx.lineTo(wx, y + Math.sin(((wx - startX) / freq) * Math.PI) * amp);
  }
  ctx.stroke();
  ctx.restore();
}

/**
 * The music font's sign for an articulation, given which side of the note it sits on.
 *
 * `undefined` leaves the hand-drawn version in charge, and several do on purpose. The jazz
 * inflections — doit, fall, scoop, plop — are drawn as curves whose length and angle are
 * decided by the caller rather than stamps of a fixed size, and legato is a line, not a mark.
 * Substituting a fixed glyph for any of them would be a change of design, not of typeface.
 */
export function articulationGlyph(
  articulation: Articulation,
  isAbove: boolean,
  fermataShape: FermataShape = 'normal',
): string | undefined {
  const pair = (above: string, below: string) => (isAbove ? above : below);

  switch (articulation) {
    case Articulation.Staccato:
      return pair(SMUFL.articStaccatoAbove, SMUFL.articStaccatoBelow);
    case Articulation.Accent:
      return pair(SMUFL.articAccentAbove, SMUFL.articAccentBelow);
    case Articulation.Tenuto:
      return pair(SMUFL.articTenutoAbove, SMUFL.articTenutoBelow);
    case Articulation.Marcato:
      return pair(SMUFL.articMarcatoAbove, SMUFL.articMarcatoBelow);
    case Articulation.Staccatissimo:
      return pair(SMUFL.articStaccatissimoAbove, SMUFL.articStaccatissimoBelow);
    case Articulation.Portato:
      return pair(SMUFL.articTenutoStaccatoAbove, SMUFL.articTenutoStaccatoBelow);
    case Articulation.Fermata:
      switch (fermataShape) {
        case 'short':
          return pair(SMUFL.fermataShortAbove, SMUFL.fermataShortBelow);
        case 'long':
          return pair(SMUFL.fermataLongAbove, SMUFL.fermataLongBelow);
        case 'veryLong':
          return pair(SMUFL.fermataVeryLongAbove, SMUFL.fermataVeryLongBelow);
        default:
          return pair(SMUFL.fermataAbove, SMUFL.fermataBelow);
      }
    case Articulation.SoftAccent:
      return pair(SMUFL.articSoftAccentAbove, SMUFL.articSoftAccentBelow);
    case Articulation.Stress:
      return pair(SMUFL.articStressAbove, SMUFL.articStressBelow);
    case Articulation.Unstress:
      return pair(SMUFL.articUnstressAbove, SMUFL.articUnstressBelow);
    case Articulation.BreathMark:
      return SMUFL.breathMarkComma;
    case Articulation.Caesura:
      return SMUFL.caesura;
    case Articulation.Stopped:
      return SMUFL.brassMuteClosed;
    case Articulation.Open:
      return SMUFL.brassMuteOpen;
    case Articulation.SnapPizzicato:
      return SMUFL.pluckedSnapPizzicatoAbove;
    case Articulation.OrganToe:
      return pair(SMUFL.keyboardPedalToe1, SMUFL.keyboardPedalToe2);
    case Articulation.OrganHeel:
      return SMUFL.keyboardPedalHeel1;
    case Articulation.ThumbPosition:
      return SMUFL.stringsThumbPosition;
    case Articulation.SulPonticello:
      return SMUFL.stringsBowOnBridge;
    case Articulation.SulTasto:
      return SMUFL.stringsBowOnTailpiece;
    case Articulation.Choke:
      return SMUFL.pluckedDamp;
    case Articulation.BeaterSoftYarn:
      return SMUFL.pictBeaterSoftYarnUp;
    case Articulation.BeaterHardYarn:
      return SMUFL.pictBeaterHardYarnUp;
    case Articulation.BeaterWood:
      return SMUFL.pictBeaterWoodXylophoneUp;
    case Articulation.BeaterMetal:
      return SMUFL.pictBeaterMetalHammerUp;
    case Articulation.BeaterWireBrush:
      return SMUFL.pictBeaterWireBrushesUp;
    case Articulation.BeaterSoftTimpani:
      return SMUFL.pictBeaterSoftTimpaniUp;
    case Articulation.BeaterHand:
      return SMUFL.pictBeaterHand;
    case Articulation.PictSuspendedCymbal:
      return SMUFL.pictSuspendedCymbal;
    case Articulation.PictTamTam:
      return SMUFL.pictTamTam;
    case Articulation.PictTriangle:
      return SMUFL.pictTriangle;
    case Articulation.PictWoodBlock:
      return SMUFL.pictWoodBlock;
    case Articulation.HarpDamped:
      return SMUFL.harpPedalDamp;
    case Articulation.HalfStopped:
      return SMUFL.brassMuteHalfClosed;
    case Articulation.MuteStraight:
      return SMUFL.brassMuteStraight;
    case Articulation.MuteCup:
      return SMUFL.brassMuteCup;
    case Articulation.MuteHarmon:
      return SMUFL.brassMuteHarmonStemIn;
    default:
      return undefined;
  }
}
