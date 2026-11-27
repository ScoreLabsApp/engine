// @vitest-environment jsdom
import { ThemeProvider, createTheme } from '@mui/material';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';

import { KeySignatureDialog } from '../../src/components/KeySignatureDialog';
import { TimeSignatureDialog } from '../../src/components/TimeSignatureDialog';
import { LanguageProvider } from '../../src/contexts/LanguageContext';

const Wrapper = ({ children }: { children: React.ReactNode }) => (
  <ThemeProvider theme={createTheme()}>{children}</ThemeProvider>
);

describe('KeySignatureDialog', () => {
  /**
   * The letters are notation, but what a reader calls them is not: a solfège reader picks Mi,
   * not E. The advanced editor names them the same way every other note name in the app is
   * named, rather than from a table of its own.
   */
  it("names the letters in the reader's own note names", () => {
    render(
      <ThemeProvider theme={createTheme()}>
        <LanguageProvider language="ca" noteNameStyle="solfege">
          <KeySignatureDialog
            open
            onClose={() => {}}
            onSave={() => {}}
            currentKeySignature={{ fifths: 1 }}
          />
        </LanguageProvider>
      </ThemeProvider>,
    );

    fireEvent.click(screen.getByRole('tab', { name: 'Avançat' }));
    // The letter list is the seven names, spelled the reader's way: Mi, never E.
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Nota' }));
    expect(screen.getByRole('option', { name: 'Mi' })).toBeTruthy();
    expect(screen.queryByRole('option', { name: 'E' })).toBeNull();
  });

  it('starts the advanced editor from the chosen key and saves it accidental by accidental', () => {
    const onSave = vi.fn();
    render(
      <Wrapper>
        <KeySignatureDialog
          open
          onClose={() => {}}
          onSave={onSave}
          currentKeySignature={{ fifths: 2 }}
        />
      </Wrapper>,
    );

    fireEvent.click(screen.getByRole('tab', { name: 'Advanced' }));
    // D major's F♯ and C♯, one row each, plus a third added by hand.
    expect(screen.getAllByRole('button', { name: 'Remove accidental' })).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Add accidental' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply Key' }));

    expect(onSave).toHaveBeenCalledWith({
      fifths: 3,
      accidentals: [
        { step: 3, alter: 1 },
        { step: 0, alter: 1 },
        { step: 4, alter: 1 },
      ],
    });
  });

  it('opens a custom signature on the advanced tab, so saving does not drop it', () => {
    const onSave = vi.fn();
    const custom = {
      fifths: -1,
      accidentals: [
        { step: 6, alter: -1 },
        { step: 3, alter: 1 },
      ],
    };
    render(
      <Wrapper>
        <KeySignatureDialog open onClose={() => {}} onSave={onSave} currentKeySignature={custom} />
      </Wrapper>,
    );

    expect(screen.getByRole('tab', { name: 'Advanced' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Apply Key' }));
    expect(onSave).toHaveBeenCalledWith({ fifths: 1, accidentals: custom.accidentals });
  });

  it('still saves a plain key from the standard tab', () => {
    const onSave = vi.fn();
    render(
      <Wrapper>
        <KeySignatureDialog
          open
          onClose={() => {}}
          onSave={onSave}
          currentKeySignature={{ fifths: 0 }}
        />
      </Wrapper>,
    );

    // The count reads with the engraved sign, not an ASCII stand-in for it.
    fireEvent.click(screen.getByText('G Major (1\u266f)'));
    fireEvent.click(screen.getByRole('button', { name: 'Apply Key' }));
    expect(onSave).toHaveBeenCalledWith({ fifths: 1 });
  });
});

describe('TimeSignatureDialog — polymeter', () => {
  const setup = (partName?: string) => {
    const onSave = vi.fn();
    render(
      <Wrapper>
        <TimeSignatureDialog
          open
          onClose={() => {}}
          onSave={onSave}
          currentTimeSignature={{ beats: 3, beatType: 4 }}
          scoreTimeSignature={{ beats: 3, beatType: 4 }}
          partName={partName}
        />
      </Wrapper>,
    );
    return { onSave };
  };

  it('does not offer it without a selected part', () => {
    setup();
    expect(screen.queryByText(/polymeter/)).toBeNull();
  });

  it('saves a meter of the same length for the part alone', () => {
    const { onSave } = setup('Flute');

    fireEvent.click(screen.getByLabelText('Only for Flute (polymeter)'));
    fireEvent.click(screen.getByText('6/8'));
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ beats: 6, beatType: 8 }),
      undefined,
      true,
    );
  });

  it('refuses a meter that would make the part’s bar a different length', () => {
    const { onSave } = setup('Flute');

    fireEvent.click(screen.getByLabelText('Only for Flute (polymeter)'));
    fireEvent.click(screen.getByText('4/4'));

    expect(screen.getByRole('button', { name: /apply/i })).toBeDisabled();
    expect(onSave).not.toHaveBeenCalled();
  });
});
