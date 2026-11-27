/* eslint-disable react-refresh/only-export-components */
import { type ReactNode, createContext, useCallback, useContext, useMemo, useState } from 'react';

export type WorkspaceType = 'PERSONAL' | 'SCHOOL';

export const HIDDEN_PALETTE_BUTTONS_STORAGE_KEY = 'scorelabs_hidden_palette_buttons';
export const PINNED_PALETTE_BUTTONS_STORAGE_KEY = 'scorelabs_pinned_palette_buttons';
export const SHOW_NOTE_INPUT_STRIP_STORAGE_KEY = 'scorelabs_show_note_input_strip';

function loadStringArray(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    return [];
  }
}

function saveStringArray(key: string, ids: string[]): void {
  try {
    if (ids.length === 0) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(ids));
    }
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function loadShowNoteInputStrip(): boolean {
  try {
    const raw = localStorage.getItem(SHOW_NOTE_INPUT_STRIP_STORAGE_KEY);
    return raw !== 'false';
  } catch {
    return true;
  }
}

interface SchoolWorkspaceInfo {
  uuid: string;
  name: string;
  role: 'ADMIN' | 'TEACHER' | 'STUDENT';
}

interface WorkspaceContextType {
  workspaceType: WorkspaceType;
  activeSchool: SchoolWorkspaceInfo | null;
  advancedPalette: boolean;
  simplifiedMode: boolean;
  hiddenPaletteButtons: ReadonlySet<string>;
  pinnedPaletteButtons: string[];
  showNoteInputStrip: boolean;
  setWorkspace: (type: WorkspaceType, school?: SchoolWorkspaceInfo) => void;
  toggleAdvancedPalette: () => void;
  toggleSimplifiedMode: () => void;
  toggleHiddenPaletteButton: (id: string) => void;
  resetHiddenPaletteButtons: (ids?: Iterable<string>) => void;
  togglePinnedPaletteButton: (id: string) => void;
  clearPinnedPaletteButtons: () => void;
  toggleNoteInputStrip: () => void;
}

const WorkspaceContext = createContext<WorkspaceContextType | undefined>(undefined);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [workspaceType, setWorkspaceType] = useState<WorkspaceType>(() => {
    const saved = localStorage.getItem('scorelabs_workspace_type');
    return (saved as WorkspaceType) || 'PERSONAL';
  });

  const [activeSchool, setActiveSchool] = useState<SchoolWorkspaceInfo | null>(() => {
    const saved = localStorage.getItem('scorelabs_active_school');
    return saved ? JSON.parse(saved) : null;
  });

  const [advancedPalette, setAdvancedPalette] = useState<boolean>(() => {
    const savedPersonal = localStorage.getItem('scorelabs_advanced_palette_PERSONAL');
    const savedSchool = localStorage.getItem('scorelabs_advanced_palette_SCHOOL');
    const type = (localStorage.getItem('scorelabs_workspace_type') as WorkspaceType) || 'PERSONAL';
    const saved = type === 'PERSONAL' ? savedPersonal : savedSchool;
    // Off until asked for. This used to default on (`saved !== 'false'`), so
    // every new user met the full palette and the simple one was opt-out —
    // through a switch most people never found.
    return saved === 'true';
  });

  const [simplifiedMode, setSimplifiedMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('scorelabs_simplified_mode');
    return saved === 'true';
  });

  const [hiddenPaletteButtonList, setHiddenPaletteButtonList] = useState<string[]>(() =>
    loadStringArray(HIDDEN_PALETTE_BUTTONS_STORAGE_KEY),
  );

  const [pinnedPaletteButtons, setPinnedPaletteButtons] = useState<string[]>(() =>
    loadStringArray(PINNED_PALETTE_BUTTONS_STORAGE_KEY),
  );

  const [showNoteInputStrip, setShowNoteInputStrip] = useState<boolean>(loadShowNoteInputStrip);

  const hiddenPaletteButtons = useMemo<ReadonlySet<string>>(
    () => new Set(hiddenPaletteButtonList),
    [hiddenPaletteButtonList],
  );

  const toggleHiddenPaletteButton = useCallback((id: string) => {
    setHiddenPaletteButtonList((prev) => {
      const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
      saveStringArray(HIDDEN_PALETTE_BUTTONS_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const resetHiddenPaletteButtons = useCallback((ids?: Iterable<string>) => {
    setHiddenPaletteButtonList((prev) => {
      if (!ids) {
        saveStringArray(HIDDEN_PALETTE_BUTTONS_STORAGE_KEY, []);
        return [];
      }

      const toRestore = new Set(ids);
      const next = prev.filter((item) => !toRestore.has(item));
      saveStringArray(HIDDEN_PALETTE_BUTTONS_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const togglePinnedPaletteButton = useCallback((id: string) => {
    setPinnedPaletteButtons((prev) => {
      const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
      saveStringArray(PINNED_PALETTE_BUTTONS_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const clearPinnedPaletteButtons = useCallback(() => {
    setPinnedPaletteButtons([]);
    saveStringArray(PINNED_PALETTE_BUTTONS_STORAGE_KEY, []);
  }, []);

  const toggleNoteInputStrip = useCallback(() => {
    setShowNoteInputStrip((prev) => {
      const next = !prev;

      try {
        localStorage.setItem(SHOW_NOTE_INPUT_STRIP_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const toggleAdvancedPalette = () => {
    setAdvancedPalette((prev) => {
      const next = !prev;
      localStorage.setItem('scorelabs_advanced_palette_' + workspaceType, String(next));
      return next;
    });
  };

  const toggleSimplifiedMode = () => {
    setSimplifiedMode((prev) => {
      const next = !prev;
      localStorage.setItem('scorelabs_simplified_mode', String(next));
      return next;
    });
  };

  const setWorkspace = (type: WorkspaceType, school?: SchoolWorkspaceInfo) => {
    setWorkspaceType(type);
    setActiveSchool(school || null);
    localStorage.setItem('scorelabs_workspace_type', type);

    // Update advanced palette state based on new workspace type
    const saved = localStorage.getItem('scorelabs_advanced_palette_' + type);
    setAdvancedPalette(saved !== 'false');

    if (school) {
      localStorage.setItem('scorelabs_active_school', JSON.stringify(school));
    } else {
      localStorage.setItem('scorelabs_active_school', 'null');
    }
  };

  return (
    <WorkspaceContext.Provider
      value={{
        workspaceType,
        activeSchool,
        advancedPalette,
        simplifiedMode,
        hiddenPaletteButtons,
        pinnedPaletteButtons,
        showNoteInputStrip,
        setWorkspace,
        toggleAdvancedPalette,
        toggleSimplifiedMode,
        toggleHiddenPaletteButton,
        resetHiddenPaletteButtons,
        togglePinnedPaletteButton,
        clearPinnedPaletteButtons,
        toggleNoteInputStrip,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const context = useContext(WorkspaceContext);

  if (!context) {
    throw new Error('useWorkspace must be used within a WorkspaceProvider');
  }
  return context;
}
