import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { Score } from '../../models/Score';
import { Clef } from '../../models/types';
import { LanguageProvider } from '../contexts/LanguageContext';
import shortBarJson from '../utils/__fixtures__/shortBarScore.json';
import { ImportReviewBar } from './ImportReviewBar';

const makeOcrScore = () => {
  const base = Score.fromJSON(shortBarJson as never);
  return base.withLayoutConfig({
    ...base.layoutConfig,
    pdfOcrV2: {
      measureConfidence: [[0.95, 0.32]],
      checkedBars: [],
    },
  });
};

describe('ImportReviewBar', () => {
  it('renders flagged bar controls and applies rhythm, clef, key, and checked repairs', () => {
    const score = makeOcrScore();
    const onSelectBar = vi.fn();
    let latestScore = score;
    const onUpdateScore = vi.fn((next: Score) => {
      latestScore = next;
    });

    render(
      <LanguageProvider language="en">
        <ImportReviewBar
          score={score}
          selectedBar={1}
          selectedPartIndex={0}
          selectedStaffIndex={0}
          onSelectBar={onSelectBar}
          onUpdateScore={onUpdateScore}
        />
      </LanguageProvider>,
    );

    expect(screen.getByTestId('import-review-bar')).toBeDefined();
    expect(screen.getByTestId('review-beats-off').textContent).toBe('−2');

    // 1. One-click fill with rests
    fireEvent.click(screen.getByTestId('review-fill-rests'));
    expect(onUpdateScore).toHaveBeenCalledTimes(1);
    expect(
      latestScore.parts[0].staves[0].measures[1].getTotalDuration(
        0,
        latestScore.getTimeSignatureAt(1),
      ),
    ).toBe(4);

    // 2. One-click clef repair (`withBarClef` -> Bass)
    const clefInput = screen.getByTestId('review-clef-select');
    fireEvent.change(clefInput, { target: { value: Clef.Bass } });
    expect(latestScore.parts[0].staves[0].measures[1].clef).toBe(Clef.Bass);

    // 3. One-click key-signature repair (`withBarKey` -> -2 flats)
    const keyInput = screen.getByTestId('review-key-select');
    fireEvent.change(keyInput, { target: { value: '-2' } });
    expect(latestScore.parts[0].staves[0].measures[1].keySignature).toEqual({ fifths: -2 });

    // 4. One-click octave shift (`+8va`)
    const origOctave = score.parts[0].staves[0].measures[1].voices[0][0].notes[0].pitch!.octave;
    fireEvent.click(screen.getByTestId('review-octave-up'));
    expect(latestScore.parts[0].staves[0].measures[1].voices[0][0].notes[0].pitch!.octave).toBe(
      origOctave + 1,
    );

    // 5. Mark low-confidence bar as checked
    fireEvent.click(screen.getByTestId('review-mark-checked'));
    const checked = (
      (latestScore.layoutConfig as Record<string, unknown>).pdfOcrV2 as { checkedBars?: string[] }
    ).checkedBars;
    expect(checked?.length).toBe(1);
  });
});
