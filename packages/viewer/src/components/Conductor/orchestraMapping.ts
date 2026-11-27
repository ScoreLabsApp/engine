import { Score } from '../../../models';
import { InstrumentFamily } from '../../../models/types';
import { instrumentKind } from './stage3d/layout';

export interface OrchestraSection {
  id: string;
  /** The part this section plays; the key for its saved seat on the stage. */
  partId?: string;
  name: string;
  family: InstrumentFamily;
  /** The score's own instrument ("cello", "recorder"), when the part name doesn't say. */
  instrumentKey?: string;
  partIndices: number[];
  xPercent: number; // 0 to 100 on stage
  yPercent: number; // 0 to 100 on stage (0 = back, 100 = front near podium)
  color: string;
  iconType: 'violin' | 'cello' | 'bass' | 'flute' | 'trumpet' | 'timpani' | 'piano' | 'general';
}

/**
 * Assigns score parts to physical orchestra sections on stage based on InstrumentFamily.
 */
export function mapScoreToSections(score: Score): OrchestraSection[] {
  const sections: OrchestraSection[] = [];
  const parts = score.parts;

  if (parts.length === 0) return sections;

  parts.forEach((part, partIdx) => {
    const family = part.instrument?.family || InstrumentFamily.Keyboard;
    const nameLower = (part.name || part.instrument?.name || '').toLowerCase();
    // The same reading of the part as the 3D stage: "Violonchelo" with a cello is a cello.
    const kind = instrumentKind({
      name: part.name || '',
      family,
      instrumentKey: part.instrument?.key,
    });

    let x = 50;
    let y = 50;
    let color = '#3b82f6';
    let iconType: OrchestraSection['iconType'] = 'general';

    if (parts.length === 1) {
      // Soloist sits front and center downstage
      x = 50;
      y = 62;
    } else if (parts.length === 2) {
      // Duo balanced around center stage
      x = partIdx === 0 ? 38 : 62;
      y = 62;
    } else if (parts.length === 3) {
      // Trio in a balanced arc
      x = partIdx === 0 ? 32 : partIdx === 1 ? 50 : 68;
      y = partIdx === 1 ? 55 : 62;
    } else if (family === InstrumentFamily.String) {
      color = '#f59e0b';
      if (kind === 'cello') {
        x = 65;
        y = 70;
        iconType = 'cello';
      } else if (kind === 'bass') {
        x = 85;
        y = 65;
        iconType = 'bass';
      } else if (kind === 'viola') {
        x = 55;
        y = 65;
        iconType = 'cello';
      } else if (kind === 'harp') {
        x = 10;
        y = 45;
      } else if (/\b(2|ii)\b/.test(nameLower)) {
        // Second violins.
        x = 35;
        y = 70;
        iconType = 'violin';
      } else {
        x = 20;
        y = 75;
        iconType = 'violin';
      }
    } else if (family === InstrumentFamily.Woodwind) {
      color = '#10b981';
      iconType = 'flute';
      if (kind === 'oboe') {
        x = 45;
        y = 50;
      } else if (kind === 'clarinet' || kind === 'saxophone') {
        x = 55;
        y = 50;
      } else if (kind === 'bassoon') {
        x = 62;
        y = 45;
      } else {
        x = 38;
        y = 52;
      }
    } else if (family === InstrumentFamily.Brass) {
      color = '#f97316';
      iconType = 'trumpet';
      if (kind === 'horn') {
        x = 25;
        y = 35;
      } else if (kind === 'trombone' || kind === 'tuba') {
        x = 75;
        y = 32;
      } else {
        x = 60;
        y = 35;
      }
    } else if (family === InstrumentFamily.Percussion) {
      color = '#ef4444';
      iconType = 'timpani';
      x = 18;
      y = 22;
    } else if (family === InstrumentFamily.Keyboard) {
      color = '#8b5cf6';
      iconType = 'piano';
      x = 12;
      y = 55;
    } else {
      // General fallbacks spread evenly across arc
      const fraction = parts.length > 1 ? partIdx / (parts.length - 1) : 0.5;
      x = 20 + fraction * 60;
      y = 45 + Math.sin(fraction * Math.PI) * 20;
    }

    sections.push({
      id: `section-${partIdx}-${part.id}`,
      partId: part.id,
      name: part.name || `Part ${partIdx + 1}`,
      family,
      instrumentKey: part.instrument?.key,
      partIndices: [partIdx],
      xPercent: x,
      yPercent: y,
      color,
      iconType,
    });
  });

  // Parts with the same name ("Violín", "Violín", "Violín") are told apart by number, in
  // score order, so each tag on the stage says which part it is.
  const totals = new Map<string, number>();
  for (const sec of sections) totals.set(sec.name, (totals.get(sec.name) ?? 0) + 1);
  const seen = new Map<string, number>();

  for (const sec of sections) {
    if ((totals.get(sec.name) ?? 0) < 2) continue;
    const n = (seen.get(sec.name) ?? 0) + 1;
    seen.set(sec.name, n);
    sec.name = `${sec.name} ${n}`;
  }

  return sections;
}
