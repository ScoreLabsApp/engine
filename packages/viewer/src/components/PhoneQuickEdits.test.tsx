import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { Score } from '../../models/Score';
import { LanguageProvider } from '../contexts/LanguageContext';
import shortBarJson from '../utils/__fixtures__/shortBarScore.json';
import { PhoneQuickEdits } from './PhoneQuickEdits';

describe('PhoneQuickEdits', () => {
  it('renames, retimes and transposes the score in one save', () => {
    const score = Score.fromJSON(shortBarJson as never).withTitle('Old').withBpm(100);
    const onApply = vi.fn();

    render(
      <LanguageProvider language="en">
        <PhoneQuickEdits score={score} onApply={onApply} />
      </LanguageProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: /quick edits/i }));
    const save = screen.getByRole('button', { name: 'Save' });
    expect((save as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'New title' } });
    fireEvent.click(screen.getByRole('button', { name: 'Up a semitone' }));
    fireEvent.click(screen.getByRole('button', { name: 'Up a semitone' }));
    fireEvent.click(save);

    expect(onApply).toHaveBeenCalledTimes(1);
    const next = onApply.mock.calls[0][0] as Score;
    expect(next.title).toBe('New title');
    expect(next.bpm).toBe(100);
    expect(next.keySignature.fifths).not.toBe(score.keySignature.fifths);
  });
});
