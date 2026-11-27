import {
  Arpeggio,
  Clef,
  Duration,
  Measure,
  MusicXMLParser,
  Note,
  NoteSet,
  Ornament,
  Part,
  Pitch,
  Score,
  Staff,
} from '@scorelabs/core';
import { describe, expect, it, vi } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG } from '../../layouts/LayoutConfig';
import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';
import { NoteInputToolbarProps } from '../../src/components/Toolbar/NoteInputToolbarProps';
import { resolveSubmenuItems } from '../../src/components/Toolbar/paletteResolver';
import { MusicXMLExporter } from '../../src/exporters/MusicXMLExporter';
import { viewerTranslations } from '../../src/i18n/translations';

describe('After-Notes (Nachschlag) & Cross-Staff Arpeggios (T5B-3)', () => {
  it('round-trips After-Notes (isAfterNote) and Cross-Staff Arpeggios through MusicXML and renders them', () => {
    const trillPrincipal = new Note(Duration.Half, new Pitch(67, 4, 0, 4))
      .withOrnament(Ornament.Trill)
      .withArpeggio(Arpeggio.CrossStaff);
    const nachschlag1 = new Note(Duration.Sixteenth, new Pitch(65, 3, 0, 4))
      .withGrace(true)
      .withGraceDetails({ isAfterNote: true, stealTimePrevious: 25, slash: false });
    const nachschlag2 = new Note(Duration.Sixteenth, new Pitch(67, 4, 0, 4))
      .withGrace(true)
      .withGraceDetails({ isAfterNote: true, stealTimePrevious: 25, slash: false });
    const targetNote = new Note(Duration.Half, new Pitch(69, 5, 0, 4));

    const rhMeasure = new Measure([
      [
        new NoteSet([trillPrincipal]),
        new NoteSet([nachschlag1]),
        new NoteSet([nachschlag2]),
        new NoteSet([targetNote]),
      ],
    ]);
    const lhMeasure = new Measure([
      [
        new NoteSet([new Note(Duration.Half, new Pitch(48, 0, 0, 3))]),
        new NoteSet([new Note(Duration.Half, new Pitch(53, 3, 0, 3))]),
      ],
    ]);

    const score = new Score(
      'After-Notes and Cross-Staff Arpeggio',
      'Test',
      { fifths: 0 },
      [new Part('Piano', [new Staff(Clef.Treble, [rhMeasure]), new Staff(Clef.Bass, [lhMeasure])])],
      120,
    );

    const xml = MusicXMLExporter.export(score);
    expect(xml).toContain('steal-time-previous="25"');
    expect(xml).toContain('<arpeggiate number="1" cross-staff="yes"/>');

    const parsed = Score.fromJSON(new MusicXMLParser().parse(xml));
    const parsedVoice = parsed.parts[0].staves[0].measures[0].voices[0];
    expect(parsedVoice[0].notes[0].arpeggio).toBe(Arpeggio.CrossStaff);
    expect(parsedVoice[1].notes[0].isGrace).toBe(true);
    expect(parsedVoice[1].notes[0].grace?.isAfterNote).toBe(true);
    expect(parsedVoice[1].notes[0].grace?.stealTimePrevious).toBe(25);

    const layout = calculateScoreLayout(parsed, DEFAULT_LAYOUT_CONFIG);
    const rhLayouts =
      layout.pages[0].systemLayouts[0].staffLayouts[0].measureLayouts[0].noteLayouts;
    expect(rhLayouts[1].x).toBeGreaterThan(rhLayouts[0].x);
    expect(rhLayouts[1].x).toBeLessThan(rhLayouts[3].x);

    const fillSpy = vi.fn();
    const mockCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      bezierCurveTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      arc: vi.fn(),
      ellipse: vi.fn(),
      rect: vi.fn(),
      closePath: vi.fn(),
      stroke: vi.fn(),
      fill: fillSpy,
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      clearRect: vi.fn(),
      fillText: vi.fn(),
      strokeText: vi.fn(),
      measureText: vi.fn(() => ({
        width: 12,
        actualBoundingBoxAscent: 8,
        actualBoundingBoxDescent: 2,
      })),
      setLineDash: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
      rotate: vi.fn(),
      clip: vi.fn(),
      canvas: { width: 1200, height: 1600 },
    } as unknown as CanvasRenderingContext2D;

    const renderer = new ScoreRenderer(mockCtx, DEFAULT_LAYOUT_CONFIG);
    renderer.render(parsed, layout, 0);
    expect(fillSpy).toHaveBeenCalled();
  });

  it('exposes graceAfter and arpeggioCrossStaff in the Note Palette', () => {
    let graceAfterToggled = false;
    let selectedArp: Arpeggio | null = null;
    const items = resolveSubmenuItems(
      ['graceAfter', 'arpeggioCrossStaff'],
      {
        isGraceAfter: false,
        onGraceAfterChange: (val: boolean) => {
          graceAfterToggled = val;
        },
        selectedArpeggio: Arpeggio.CrossStaff,
        onArpeggioChange: (val: Arpeggio | null) => {
          selectedArp = val;
        },
      } as unknown as NoteInputToolbarProps & Record<string, unknown>,
      {
        advancedPalette: true,
        t: viewerTranslations.en as unknown as Record<string, string>,
      },
    );

    expect(items).toHaveLength(2);
    expect(items[0].selected).toBe(false);
    items[0].action();
    expect(graceAfterToggled).toBe(true);

    expect(items[1].selected).toBe(true);
    items[1].action();
    expect(selectedArp).toBeNull();
  });
});
