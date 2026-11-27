// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { TurnInConfirmDialog } from '../../src/components/TurnInConfirmDialog';
import { LanguageProvider } from '../../src/contexts/LanguageContext';

function renderDialog(onClose = vi.fn(), onConfirm = vi.fn()) {
  render(
    <LanguageProvider language="en">
      <TurnInConfirmDialog open onClose={onClose} onConfirm={onConfirm} />
    </LanguageProvider>,
  );
  return { onClose, onConfirm };
}

describe('TurnInConfirmDialog', () => {
  it('warns that the score cannot be edited after turning in', () => {
    renderDialog();
    expect(screen.getByText('Turn in your work?')).toBeTruthy();
    expect(screen.getByText(/won’t be able to edit this score/)).toBeTruthy();
  });

  it('turns in only when confirmed', () => {
    const { onClose, onConfirm } = renderDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Turn In' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does not turn in when cancelled', () => {
    const { onClose, onConfirm } = renderDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('TurnInConfirmDialog for untouched work', () => {
  it('says nothing was changed only when that is so', () => {
    const { unmount } = render(
      <LanguageProvider language="en">
        <TurnInConfirmDialog open unchanged onClose={vi.fn()} onConfirm={vi.fn()} />
      </LanguageProvider>,
    );
    expect(screen.getByText(/haven’t changed anything/)).toBeTruthy();
    unmount();

    renderDialog();
    expect(screen.queryByText(/haven’t changed anything/)).toBeNull();
  });
});
