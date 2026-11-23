/* eslint-disable react-refresh/only-export-components */
import { type ReactNode, createContext, useContext, useState } from 'react';

export type WorkspaceType = 'PERSONAL' | 'SCHOOL';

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
  setWorkspace: (type: WorkspaceType, school?: SchoolWorkspaceInfo) => void;
  toggleAdvancedPalette: () => void;
  toggleSimplifiedMode: () => void;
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
        setWorkspace,
        toggleAdvancedPalette,
        toggleSimplifiedMode,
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
