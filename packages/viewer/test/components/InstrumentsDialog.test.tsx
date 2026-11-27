// @vitest-environment jsdom
import { ThemeProvider, createTheme } from '@mui/material';
import {
  Clef,
  DEFAULT_LAYOUT_CONFIG,
  Duration,
  InstrumentPreset,
  Measure,
  Note,
  NoteSet,
  PRESET_INSTRUMENTS,
  Part,
  Pitch,
  Score,
  Staff,
  StaffGroupSymbol,
} from '@scorelabs/core';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';

import { InstrumentsDialog } from '../../src/components/InstrumentsDialog';
import { Language, LanguageProvider } from '../../src/contexts/LanguageContext';

function createTestScore(): Score {
  const staff1 = new Staff(Clef.Treble, [
    new Measure([[new NoteSet([new Note(Duration.Whole, new Pitch(60, 0, 0, 4))])]], {
      fifths: 0,
    }),
  ]);
  const staff2 = new Staff(Clef.Treble, [
    new Measure([[new NoteSet([new Note(Duration.Whole, new Pitch(60, 0, 0, 4))])]], {
      fifths: 0,
    }),
  ]);

  const part1 = new Part('Piano', [staff1], 'Pn.', PRESET_INSTRUMENTS[InstrumentPreset.Piano]);
  const part2 = new Part('Violí', [staff2], 'Vl.', PRESET_INSTRUMENTS[InstrumentPreset.Violin]);

  return new Score('Test Score', 'Composer', { fifths: 0 }, [part1, part2]);
}

describe('InstrumentsDialog', () => {
  const renderDialog = (language: Language = 'ca') => {
    const score = createTestScore();
    const instrumentSettings = [
      { partIndex: 0, visible: true, volume: 100 },
      { partIndex: 1, visible: true, volume: 100 },
    ];

    render(
      <ThemeProvider theme={createTheme()}>
        <LanguageProvider language={language}>
          <InstrumentsDialog
            open={true}
            onClose={vi.fn()}
            score={score}
            instrumentSettings={instrumentSettings}
            onToggleVisibility={vi.fn()}
            onVolumeChange={vi.fn()}
            onStaffChange={vi.fn()}
            onInstrumentChange={vi.fn()}
            onAddInstrument={vi.fn()}
            onDeleteInstrument={vi.fn()}
            onReorderInstruments={vi.fn()}
            onRenamePart={vi.fn()}
            onRenameAbbreviation={vi.fn()}
            layoutConfig={DEFAULT_LAYOUT_CONFIG}
            setLayoutConfig={vi.fn()}
          />
        </LanguageProvider>
      </ThemeProvider>,
    );
  };

  it('translates instrument dropdown options in Catalan', () => {
    renderDialog('ca');

    // Dialog title in Catalan
    expect(screen.getByText('Instruments de la partitura')).toBeDefined();

    // Check that Catalan names 'Piano' and 'Violí' are present, not English 'Acoustic Grand Piano'
    expect(screen.queryByText('Acoustic Grand Piano')).toBeNull();
    expect(screen.getByText('Piano')).toBeDefined();
    expect(screen.getAllByText('Violí').length).toBeGreaterThan(0);
  });

  it('displays instrument dropdown options in English when language is en', () => {
    renderDialog('en');

    // Dialog title in English
    expect(screen.getByText('Score Instruments')).toBeDefined();

    // In English, it should show 'Acoustic Grand Piano'
    expect(screen.getByText('Acoustic Grand Piano')).toBeDefined();
  });

  it('enables the delete buttons when there are multiple instruments', () => {
    const score = createTestScore();
    const onDeleteInstrument = vi.fn();

    render(
      <ThemeProvider theme={createTheme()}>
        <LanguageProvider language="en">
          <InstrumentsDialog
            open={true}
            onClose={vi.fn()}
            score={score}
            instrumentSettings={[
              { partIndex: 0, visible: true, volume: 100 },
              { partIndex: 1, visible: true, volume: 100 },
            ]}
            isEditMode={true}
            onToggleVisibility={vi.fn()}
            onVolumeChange={vi.fn()}
            onStaffChange={vi.fn()}
            onInstrumentChange={vi.fn()}
            onAddInstrument={vi.fn()}
            onDeleteInstrument={onDeleteInstrument}
            onReorderInstruments={vi.fn()}
            onRenamePart={vi.fn()}
            onRenameAbbreviation={vi.fn()}
            layoutConfig={DEFAULT_LAYOUT_CONFIG}
            setLayoutConfig={vi.fn()}
          />
        </LanguageProvider>
      </ThemeProvider>,
    );

    const deleteButtons = screen.getAllByRole('button', { name: 'Delete instrument' });
    expect(deleteButtons).toHaveLength(2);
    expect(deleteButtons[0]).toBeEnabled();
    deleteButtons[0].click();
    expect(onDeleteInstrument).toHaveBeenCalledWith(0);
  });

  it('disables the delete button when only one instrument remains so it cannot be removed', () => {
    const singlePartScore = new Score('Single Part', 'Composer', { fifths: 0 }, [
      new Part(
        'Piano',
        [new Staff(Clef.Treble, [new Measure([])])],
        'Pn.',
        PRESET_INSTRUMENTS[InstrumentPreset.Piano],
      ),
    ]);
    const onDeleteInstrument = vi.fn();

    render(
      <ThemeProvider theme={createTheme()}>
        <LanguageProvider language="en">
          <InstrumentsDialog
            open={true}
            onClose={vi.fn()}
            score={singlePartScore}
            instrumentSettings={[{ partIndex: 0, visible: true, volume: 100 }]}
            isEditMode={true}
            onToggleVisibility={vi.fn()}
            onVolumeChange={vi.fn()}
            onStaffChange={vi.fn()}
            onInstrumentChange={vi.fn()}
            onAddInstrument={vi.fn()}
            onDeleteInstrument={onDeleteInstrument}
            onReorderInstruments={vi.fn()}
            onRenamePart={vi.fn()}
            onRenameAbbreviation={vi.fn()}
            layoutConfig={DEFAULT_LAYOUT_CONFIG}
            setLayoutConfig={vi.fn()}
          />
        </LanguageProvider>
      </ThemeProvider>,
    );

    const deleteButton = screen.getByRole('button', { name: 'Delete instrument' });
    expect(deleteButton).toBeDisabled();
    deleteButton.click();
    expect(onDeleteInstrument).not.toHaveBeenCalled();
  });

  it('does not reference deleted instruments in the bracket section and allows selecting parts', () => {
    const score = createTestScore();
    // Attach a staff group containing part0 and an orphan/deleted partId
    const scoreWithOrphanGroup = score.withStaffGroups([
      {
        id: 'group-1',
        symbol: StaffGroupSymbol.Bracket,
        partIds: [score.parts[0].id, 'deleted-uuid-12345'],
      },
    ]);
    const onStaffGroupsChange = vi.fn();

    render(
      <ThemeProvider theme={createTheme()}>
        <LanguageProvider language="ca">
          <InstrumentsDialog
            open={true}
            onClose={vi.fn()}
            score={scoreWithOrphanGroup}
            instrumentSettings={[
              { partIndex: 0, visible: true, volume: 100 },
              { partIndex: 1, visible: true, volume: 100 },
            ]}
            isEditMode={true}
            onToggleVisibility={vi.fn()}
            onVolumeChange={vi.fn()}
            onStaffChange={vi.fn()}
            onInstrumentChange={vi.fn()}
            onAddInstrument={vi.fn()}
            onDeleteInstrument={vi.fn()}
            onReorderInstruments={vi.fn()}
            onRenamePart={vi.fn()}
            onRenameAbbreviation={vi.fn()}
            onStaffGroupsChange={onStaffGroupsChange}
            layoutConfig={DEFAULT_LAYOUT_CONFIG}
            setLayoutConfig={vi.fn()}
          />
        </LanguageProvider>
      </ThemeProvider>,
    );

    // Verify deleted-uuid-12345 chip is never rendered
    expect(screen.queryByText('deleted-uuid-12345')).toBeNull();
    // Only the valid part 'Piano' is rendered in the chips
    expect(screen.getAllByText('Piano').length).toBeGreaterThan(0);
  });

  it('triggers onUpgrade when free tier user at instrument limit tries to add an instrument', () => {
    const parts = Array.from(
      { length: 6 },
      (_, i) =>
        new Part(
          `Part ${i + 1}`,
          [new Staff(Clef.Treble, [new Measure([])])],
          `P${i + 1}`,
          PRESET_INSTRUMENTS[InstrumentPreset.Piano],
        ),
    );
    const scoreAtLimit = new Score('Score with 6', 'Composer', { fifths: 0 }, parts);
    const mockOnUpgrade = vi.fn();
    const mockOnAddInstrument = vi.fn();

    render(
      <ThemeProvider theme={createTheme()}>
        <LanguageProvider language="en">
          <InstrumentsDialog
            open={true}
            onClose={vi.fn()}
            score={scoreAtLimit}
            instrumentSettings={parts.map((_, i) => ({ partIndex: i, visible: true, volume: 100 }))}
            isEditMode={true}
            userTier="free"
            onUpgrade={mockOnUpgrade}
            onToggleVisibility={vi.fn()}
            onVolumeChange={vi.fn()}
            onStaffChange={vi.fn()}
            onInstrumentChange={vi.fn()}
            onAddInstrument={mockOnAddInstrument}
            onDeleteInstrument={vi.fn()}
            onReorderInstruments={vi.fn()}
            onRenamePart={vi.fn()}
            onRenameAbbreviation={vi.fn()}
            layoutConfig={DEFAULT_LAYOUT_CONFIG}
            setLayoutConfig={vi.fn()}
          />
        </LanguageProvider>
      </ThemeProvider>,
    );

    // The add instrument button should indicate premium and call onUpgrade
    const addBtn = screen.getByRole('button', { name: /Add Instrument \(Premium\)/i });
    expect(addBtn).toBeDefined();
    addBtn.click();

    expect(mockOnUpgrade).toHaveBeenCalledWith(
      expect.objectContaining({
        feature: expect.stringContaining('Instrument limit (6 instruments)'),
        tier: 'premium',
      }),
    );
    expect(mockOnAddInstrument).not.toHaveBeenCalled();
  });

  it('allows adding instruments up to grandfathered maxInstruments for a score with >6 instruments', () => {
    // Score originally had 8 instruments (e.g. from library or created as premium)
    // Currently has 7 parts and maxInstruments is 8
    const parts = Array.from(
      { length: 7 },
      (_, i) =>
        new Part(
          `Part ${i + 1}`,
          [new Staff(Clef.Treble, [new Measure([])])],
          `P${i + 1}`,
          PRESET_INSTRUMENTS[InstrumentPreset.Piano],
        ),
    );
    const grandfatheredScore = new Score(
      'Grandfathered Score',
      'Composer',
      { fifths: 0 },
      parts,
    ).withLayoutConfig({
      ...DEFAULT_LAYOUT_CONFIG,
      maxInstruments: 8,
    });
    const mockOnUpgrade = vi.fn();
    const mockOnAddInstrument = vi.fn();

    render(
      <ThemeProvider theme={createTheme()}>
        <LanguageProvider language="en">
          <InstrumentsDialog
            open={true}
            onClose={vi.fn()}
            score={grandfatheredScore}
            instrumentSettings={parts.map((_, i) => ({ partIndex: i, visible: true, volume: 100 }))}
            isEditMode={true}
            userTier="free"
            onUpgrade={mockOnUpgrade}
            onToggleVisibility={vi.fn()}
            onVolumeChange={vi.fn()}
            onStaffChange={vi.fn()}
            onInstrumentChange={vi.fn()}
            onAddInstrument={mockOnAddInstrument}
            onDeleteInstrument={vi.fn()}
            onReorderInstruments={vi.fn()}
            onRenamePart={vi.fn()}
            onRenameAbbreviation={vi.fn()}
            layoutConfig={{ ...DEFAULT_LAYOUT_CONFIG, maxInstruments: 8 }}
            setLayoutConfig={vi.fn()}
          />
        </LanguageProvider>
      </ThemeProvider>,
    );

    // Because allowedMax is 8 and current count is 7, the button should NOT be restricted to Premium
    const addBtn = screen.getByRole('button', { name: /^Add Instrument$/i });
    expect(addBtn).toBeDefined();
    addBtn.click();

    expect(mockOnUpgrade).not.toHaveBeenCalled();
    expect(mockOnAddInstrument).toHaveBeenCalled();
  });
});
