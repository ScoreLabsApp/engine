import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { LanguageProvider } from '../../contexts/LanguageContext';
import {
  ShortcutsProvider,
  defaultScoreLabsProfile,
  getShortcutForPaletteItem,
  museScoreProfile,
} from '../../contexts/ShortcutsContext';
import {
  HIDDEN_PALETTE_BUTTONS_STORAGE_KEY,
  PINNED_PALETTE_BUTTONS_STORAGE_KEY,
  WorkspaceProvider,
  useWorkspace,
} from '../../contexts/WorkspaceContext';
import { NoteInputStrip } from './NoteInputStrip';
import { NoteInputToolbarProps } from './NoteInputToolbarProps';
import { PalettePanel } from './PalettePanel';

function makeMinimalToolbarProps(
  overrides: Partial<NoteInputToolbarProps> = {},
): NoteInputToolbarProps & Record<string, unknown> {
  return {
    selectedDuration: 'quarter',
    onDurationChange: vi.fn(),
    isDotted: false,
    onDottedChange: vi.fn(),
    isDoubleDotted: false,
    onDoubleDottedChange: vi.fn(),
    isRestMode: false,
    onRestModeChange: vi.fn(),
    selectedAccidental: null,
    onAccidentalChange: vi.fn(),
    selectedArticulations: [],
    onArticulationChange: vi.fn(),
    selectedDynamic: null,
    onDynamicChange: vi.fn(),
    isEditMode: true,
    ...overrides,
  } as NoteInputToolbarProps & Record<string, unknown>;
}

const WorkspaceHarness: React.FC = () => {
  const { hiddenPaletteButtons, toggleHiddenPaletteButton, resetHiddenPaletteButtons } =
    useWorkspace();
  return (
    <div>
      <span data-testid="hidden-list">{Array.from(hiddenPaletteButtons).join(',')}</span>
      <button onClick={() => toggleHiddenPaletteButton('longa')}>toggle-longa</button>
      <button onClick={() => toggleHiddenPaletteButton('breve')}>toggle-breve</button>
      <button onClick={() => resetHiddenPaletteButtons(['longa'])}>reset-longa</button>
      <button onClick={() => resetHiddenPaletteButtons()}>reset-all</button>
    </div>
  );
};

describe('WorkspaceContext hiddenPaletteButtons', () => {
  let store: Map<string, string>;

  beforeEach(() => {
    store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, String(value));
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
      clear: () => {
        store.clear();
      },
      get length() {
        return store.size;
      },
      key: (index: number) => Array.from(store.keys())[index] ?? null,
    });
  });

  it('persists hidden palette buttons to localStorage and restores them', () => {
    const { unmount } = render(
      <WorkspaceProvider>
        <WorkspaceHarness />
      </WorkspaceProvider>,
    );

    expect(screen.getByTestId('hidden-list').textContent).toBe('');

    fireEvent.click(screen.getByText('toggle-longa'));
    fireEvent.click(screen.getByText('toggle-breve'));
    expect(screen.getByTestId('hidden-list').textContent).toBe('longa,breve');
    expect(JSON.parse(localStorage.getItem(HIDDEN_PALETTE_BUTTONS_STORAGE_KEY) ?? '[]')).toEqual([
      'longa',
      'breve',
    ]);

    // Unmount and remount to confirm hydration from localStorage
    unmount();
    render(
      <WorkspaceProvider>
        <WorkspaceHarness />
      </WorkspaceProvider>,
    );
    expect(screen.getByTestId('hidden-list').textContent).toBe('longa,breve');

    // Reset a single ID
    fireEvent.click(screen.getByText('reset-longa'));
    expect(screen.getByTestId('hidden-list').textContent).toBe('breve');

    // Reset all removes the key
    fireEvent.click(screen.getByText('reset-all'));
    expect(screen.getByTestId('hidden-list').textContent).toBe('');
    expect(localStorage.getItem(HIDDEN_PALETTE_BUTTONS_STORAGE_KEY)).toBeNull();
  });

  it('ignores malformed localStorage data safely', () => {
    localStorage.setItem(HIDDEN_PALETTE_BUTTONS_STORAGE_KEY, '{not-json');
    render(
      <WorkspaceProvider>
        <WorkspaceHarness />
      </WorkspaceProvider>,
    );
    expect(screen.getByTestId('hidden-list').textContent).toBe('');
  });
});

describe('PalettePanel customize mode', () => {
  it('hides configured buttons in normal mode and shows the hidden count hint', () => {
    const onToggleCustomize = vi.fn();
    const props = makeMinimalToolbarProps();

    const { container } = render(
      <PalettePanel
        tab="note"
        layout="column"
        props={props}
        t={{}}
        advancedPalette
        hiddenItemIds={new Set(['longa', 'breve'])}
        onToggleCustomize={onToggleCustomize}
      />,
    );

    expect(container.querySelector('[data-analytics-label="longa"]')).toBeNull();
    expect(container.querySelector('[data-analytics-label="breve"]')).toBeNull();
    expect(container.querySelector('[data-analytics-label="quarter"]')).not.toBeNull();

    expect(screen.getByText('2 hidden')).toBeDefined();
    fireEvent.click(screen.getByText('Customize buttons'));
    expect(onToggleCustomize).toHaveBeenCalledTimes(1);
  });

  it('shows hidden buttons in customize mode and toggles visibility instead of firing notation actions', () => {
    const onDurationChange = vi.fn();
    const onToggleHideItem = vi.fn();
    const onResetHidden = vi.fn();
    const onToggleCustomize = vi.fn();
    const props = makeMinimalToolbarProps({ onDurationChange });

    const { container } = render(
      <PalettePanel
        tab="note"
        layout="column"
        props={props}
        t={{}}
        advancedPalette
        isCustomizing
        hiddenItemIds={new Set(['longa'])}
        onToggleCustomize={onToggleCustomize}
        onToggleHideItem={onToggleHideItem}
        onResetHidden={onResetHidden}
      />,
    );

    const longaBtn = container.querySelector('[data-analytics-label="longa"]');
    expect(longaBtn).not.toBeNull();

    fireEvent.click(longaBtn as HTMLElement);
    expect(onToggleHideItem).toHaveBeenCalledWith('longa');
    expect(onDurationChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('Reset'));
    expect(onResetHidden).toHaveBeenCalledWith(['longa']);

    fireEvent.click(screen.getByText('Done'));
    expect(onToggleCustomize).toHaveBeenCalledTimes(1);
  });

  it('renders Favorites section for pinned items and lets users pin in customize mode', () => {
    const onTogglePinItem = vi.fn();
    const props = makeMinimalToolbarProps();

    const { rerender, container } = render(
      <PalettePanel
        tab="note"
        layout="column"
        props={props}
        t={{}}
        advancedPalette
        pinnedItemIds={['quarter', 'sharp']}
      />,
    );

    expect(screen.getByText('Favorites')).toBeDefined();

    rerender(
      <PalettePanel
        tab="note"
        layout="column"
        props={props}
        t={{}}
        advancedPalette
        isCustomizing
        pinnedItemIds={['quarter']}
        onToggleCustomize={vi.fn()}
        onTogglePinItem={onTogglePinItem}
      />,
    );

    const pinQuarter = container.querySelector('[data-analytics-label="pin_quarter"]');
    expect(pinQuarter).not.toBeNull();
    fireEvent.click(pinQuarter as HTMLElement);
    expect(onTogglePinItem).toHaveBeenCalledWith('quarter');
  });
});

describe('MuseScore shortcut preset & NoteInputStrip', () => {
  let store: Map<string, string>;

  beforeEach(() => {
    store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, String(value));
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
      clear: () => {
        store.clear();
      },
      get length() {
        return store.size;
      },
      key: (index: number) => Array.from(store.keys())[index] ?? null,
    });
  });

  it('resolves live shortcuts per profile (MuseScore vs ScoreLabs)', () => {
    expect(getShortcutForPaletteItem(museScoreProfile, { id: 'quarter', value: 'quarter' })).toBe(
      '5',
    );
    expect(getShortcutForPaletteItem(museScoreProfile, { id: 'tie' })).toBe('T');
    expect(getShortcutForPaletteItem(museScoreProfile, { id: 'flipDirection' })).toBe('X');
    expect(
      getShortcutForPaletteItem(defaultScoreLabsProfile, { id: 'quarter', value: 'quarter' }),
    ).toBe('3');
  });

  it('renders NoteInputStrip with voices, Re-pitch toggle, and respects hidden buttons', () => {
    localStorage.setItem(HIDDEN_PALETTE_BUTTONS_STORAGE_KEY, JSON.stringify(['whole']));
    localStorage.setItem(PINNED_PALETTE_BUTTONS_STORAGE_KEY, JSON.stringify(['quarter']));
    const onVoiceChange = vi.fn();
    const onToggleRepitchMode = vi.fn();
    const props = makeMinimalToolbarProps({
      activeVoice: 0,
      onVoiceChange,
      isRepitchMode: false,
      onToggleRepitchMode,
    });

    const { container } = render(
      <LanguageProvider language="en">
        <WorkspaceProvider>
          <ShortcutsProvider>
            <NoteInputStrip toolbarProps={props} />
          </ShortcutsProvider>
        </WorkspaceProvider>
      </LanguageProvider>,
    );

    expect(screen.getByTestId('note-input-strip')).toBeDefined();
    expect(container.querySelector('[data-analytics-label="strip_whole"]')).toBeNull();
    expect(container.querySelector('[data-analytics-label="strip_quarter"]')).not.toBeNull();

    fireEvent.click(
      container.querySelector('[data-analytics-label="strip_voice_2"]') as HTMLElement,
    );
    expect(onVoiceChange).toHaveBeenCalledWith(1);

    fireEvent.click(
      container.querySelector('[data-analytics-label="strip_repitch_mode"]') as HTMLElement,
    );
    expect(onToggleRepitchMode).toHaveBeenCalledWith(true);
  });
});
