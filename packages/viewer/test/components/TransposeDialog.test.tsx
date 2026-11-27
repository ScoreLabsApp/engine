import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';

import { TransposeDialog } from '../../src/components/TransposeDialog';

describe('TransposeDialog', () => {
  it('names its up and down buttons, so a screen reader can tell them apart', async () => {
    render(<TransposeDialog open onClose={vi.fn()} onTranspose={vi.fn()} currentKeyFifths={0} />);

    await userEvent.click(screen.getByRole('button', { name: 'Up a semitone' }));
    await userEvent.click(screen.getByRole('button', { name: 'Up a semitone' }));
    await userEvent.click(screen.getByRole('button', { name: 'Down a semitone' }));

    expect(screen.getByText('+1')).toBeTruthy();
  });
});
