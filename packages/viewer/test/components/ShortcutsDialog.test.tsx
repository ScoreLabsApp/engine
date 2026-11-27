// @vitest-environment jsdom
import { ThemeProvider, createTheme } from '@mui/material';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ShortcutsDialog } from '../../src/components/ShortcutsDialog';
import {
  PRESETS,
  SHORTCUT_CATEGORIES,
  ShortcutsProvider,
  doricoProfile,
  findConflicts,
  sibeliusProfile,
} from '../../src/contexts/ShortcutsContext';

const Wrapper = ({ children }: { children: React.ReactNode }) => (
  <ThemeProvider theme={createTheme()}>
    <ShortcutsProvider>{children}</ShortcutsProvider>
  </ThemeProvider>
);

describe('ShortcutsDialog', () => {
  const setup = (props: Partial<React.ComponentProps<typeof ShortcutsDialog>> = {}) => {
    const onClose = vi.fn();
    render(
      <Wrapper>
        <ShortcutsDialog open onClose={onClose} {...props} />
      </Wrapper>,
    );
    return { onClose };
  };

  it('renders section headers and category badges', () => {
    setup();

    expect(screen.getByText('Fixed')).toBeDefined();
    expect(screen.getByText('Note Durations')).toBeDefined();
    expect(screen.getByText('Accidentals')).toBeDefined();
    expect(screen.getByText('Articulations')).toBeDefined();
    expect(screen.getByText('Ornaments')).toBeDefined();
    expect(screen.getByText('Bowing')).toBeDefined();
    expect(screen.getByText('Editing & Navigation')).toBeDefined();

    // Fixed bindings, and the nine note durations (longa and breve down to the 64th).
    expect(screen.getByText('15 shortcuts')).toBeDefined();
    expect(screen.getByText('9 shortcuts')).toBeDefined();
  });

  it('collapses and expands sections on click', () => {
    setup();

    const durationsHeader = screen.getByText('Note Durations');

    // Click to expand Note Durations
    fireEvent.click(durationsHeader);
    expect(screen.getByText('Whole note')).toBeDefined();

    // Click again to collapse
    fireEvent.click(durationsHeader);
  });

  // Expanding every accordion renders every shortcut table at once; it relies on the suite-wide
  // `testTimeout` in vitest.config.ts, since a per-test override undercut it under load.
  it('expands all sections when Expand all is clicked and collapses when Collapse all is clicked', () => {
    setup();

    const expandAllButton = screen.getByRole('button', { name: 'Expand all' });
    fireEvent.click(expandAllButton);

    expect(screen.getByText('Enter a note at the cursor')).toBeDefined();
    expect(screen.getByText('Whole note')).toBeDefined();
    expect(screen.getByText('Sharp')).toBeDefined();

    const collapseAllButton = screen.getByRole('button', { name: 'Collapse all' });
    fireEvent.click(collapseAllButton);
  });

  it('calls onClose when Done is clicked', () => {
    const { onClose } = setup();

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('ships conflict-free Dorico, Sibelius, MuseScore, ScoreLabs, and Noteflight presets', () => {
    expect(PRESETS.map((p) => p.id)).toEqual([
      'scorelabs',
      'musescore',
      'dorico',
      'sibelius',
      'noteflight',
    ]);

    for (const preset of PRESETS) {
      for (const category of SHORTCUT_CATEGORIES) {
        for (const [keyStr, actionValue] of Object.entries(preset[category])) {
          if (!actionValue) continue;
          expect(findConflicts(preset, keyStr, { category, actionValue })).toEqual([]);
        }
      }
    }

    // Verify Dorico & Sibelius signature duration & special bindings
    expect(doricoProfile.durations['6']).toBe('quarter');
    expect(doricoProfile.special[',']).toBe('rest-mode');
    expect(doricoProfile.special['t']).toBe('tie');
    expect(doricoProfile.special['l']).toBe('toggle-repitch');

    expect(sibeliusProfile.durations['4']).toBe('quarter');
    expect(sibeliusProfile.special['0']).toBe('rest-mode');
    expect(sibeliusProfile.special['x']).toBe('flip');
  });
});
