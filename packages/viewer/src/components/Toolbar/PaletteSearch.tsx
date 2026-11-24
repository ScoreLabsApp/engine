/* eslint-disable react-refresh/only-export-components */
import { Box, Typography } from '@mui/material';
import React, { useMemo } from 'react';

import { useTranslation } from '../../contexts/LanguageContext';
import { trackEditorAction } from '../../services/analytics';
import { NoteInputToolbarProps } from './NoteInputToolbarProps';
import { PaletteMenuRow } from './PaletteButtons';
import {
  ACCIDENTALS_CONFIG,
  ARPEGGIOS_CONFIG,
  ARTICULATIONS_CONFIG,
  BARLINES_CONFIG,
  DURATIONS_CONFIG,
  DYNAMICS_CONFIG,
  EDIT_ACTIONS_CONFIG,
  ENGRAVE_TOOLS_CONFIG,
  HAIRPINS_CONFIG,
  LAYOUT_CONFIG,
  LINES_CONFIG,
  MEASURES_CONFIG,
  NOTEHEADS_CONFIG,
  NOTE_CONFIG,
  ORNAMENTS_CONFIG,
  ORNAMENT_DETAIL_CONFIG,
  OTTAVAS_CONFIG,
  PEDALS_CONFIG,
  PEDAL_STYLES_CONFIG,
  PaletteItemConfig,
  REPEATS_CONFIG,
  SCORE_CONFIG,
  TEXT_CONFIG,
} from './PaletteConfig';
import {
  DoubleBarlineIcon,
  FinalBarlineIcon,
  HiddenBarlineIcon,
  SingleBarlineIcon,
} from './ToolbarIcons';
import { ASSIGNMENT_HIDDEN_ITEMS, titleFor } from './paletteResolver';

export interface SearchablePaletteItem {
  id: string;
  label: string;
  keywords: string[];
  category: string;
  icon: React.ReactNode;
  action: () => void;
  isActive?: boolean;
  /** Marked Premium in the palette config; the toolbar gates its action. */
  isPremium?: boolean;
}

/** Lowercase and strip diacritics, so "calderó" and "caldero" find the same item. */
function foldForSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

const NO_ITEMS: SearchablePaletteItem[] = [];

/**
 * Every palette item, searchable. Built only while `enabled` (a query is typed): it walks the
 * whole palette config with translations and icons, and `props` changes with every keystroke
 * in the score, so building it regardless was a sizeable part of each edit.
 */
export function usePaletteSearchItems(
  props: NoteInputToolbarProps,
  enabled = true,
): SearchablePaletteItem[] {
  const { t } = useTranslation();

  return useMemo(() => {
    if (!enabled) return NO_ITEMS;
    const dict = t as unknown as Record<string, string>;
    const propsMap = props as unknown as Record<string, unknown>;
    const items: SearchablePaletteItem[] = [];

    const getKeywords = (configKw: string[] = [], id: string): string[] => {
      const translatedKw = dict[`searchKeywords_${id}`] || '';
      const tKwArr = translatedKw.split(',').map((s: string) => s.trim());
      const arr = [...configKw, ...tKwArr].map((s) => s.trim()).filter((s) => s.length > 0);
      return Array.from(new Set(arr));
    };

    const addFromConfig = <T = unknown,>(
      configList: PaletteItemConfig<T>[],
      category: string,
      actionFn?: (val: T) => void,
      getLabel?: (id: string, val: T | undefined) => string,
      getIcon?: (id: string, val: T | undefined, label?: string) => React.ReactNode,
    ) => {
      configList.forEach((config) => {
        let action: (() => void) | undefined;

        if (config.actionKey) {
          const fn = propsMap[config.actionKey] as ((arg?: unknown) => void) | undefined;
          // Same rule as the palette: no save handler, no save entry.
          if ((config.id === 'saveScore' || config.id === 'duplicateScore') && !fn) return;
          if (
            props.assignmentWork &&
            ASSIGNMENT_HIDDEN_ITEMS[props.assignmentWork].has(config.id)
          ) {
            return;
          }

          if (config.isToggle && config.toggleKey) {
            const toggleKey = config.toggleKey;
            action = () => fn?.(!propsMap[toggleKey]);
          } else {
            action = () => fn?.(config.actionValue !== undefined ? config.actionValue : undefined);
          }
        } else if (actionFn) {
          action = () => actionFn(config.value as T);
        }

        if (!action) return;

        let label = config.label;
        if (getLabel) label = getLabel(config.id, config.value);
        // `(id) => id` callers above would otherwise put a raw id in the row.
        if (label === config.id) label = undefined;
        // Fallbacks for label translation if it exists in translation dictionary
        const fallbackLabel =
          (config.labelKey ? dict[config.labelKey] : undefined) ||
          dict[config.id] ||
          dict[`add${config.id.charAt(0).toUpperCase() + config.id.slice(1)}`] ||
          dict[`${config.id}Tooltip`] ||
          label ||
          titleFor(config as PaletteItemConfig<unknown>, dict);

        items.push({
          id: config.id,
          label: fallbackLabel,
          keywords: getKeywords(config.keywords, config.id),
          category,
          icon: getIcon ? (
            getIcon(config.id, config.value, config.label)
          ) : (
            <Box sx={{ fontSize: 14 }}>
              {config.label || config.shortcut || fallbackLabel.slice(0, 2)}
            </Box>
          ),
          action,
          isPremium: config.isPremium,
        });
      });
    };

    const tabMeasures = dict.tabMeasures || 'Measures';
    addFromConfig(
      MEASURES_CONFIG,
      tabMeasures,
      undefined,
      (id) => {
        if (id === 'measureBefore') return dict.addMeasureBefore || 'Insert Measure Before';
        if (id === 'measureAfter') return dict.addMeasureAfter || 'Insert Measure After';
        if (id === 'measureRemove') return dict.removeMeasure || 'Remove Measure';
        if (id === 'timeSignature') return dict.timeSignature || 'Time Signature';
        if (id === 'keySignature') return dict.keySignature || 'Key Signature';
        if (id === 'pickup') return dict.pickupTooltip || 'Pickup';
        if (id === 'clef') return dict.clefTooltip || 'Clef';
        if (id === 'tempo') return dict.tempoTooltip || 'Tempo';
        return id;
      },
      (id) => {
        if (id.startsWith('measure')) return '+';
        if (id === 'timeSignature') return '4/4';
        if (id === 'keySignature') return '♯♯♯';
        if (id === 'pickup') return 'P';
        if (id === 'clef') return 'C';
        if (id === 'tempo') return 'bpm';
        return '';
      },
    );

    addFromConfig(
      LAYOUT_CONFIG,
      tabMeasures,
      undefined,
      (id) => {
        if (id === 'systemBreak') return dict.systemBreakTooltip || 'System Break';
        if (id === 'pageBreak') return dict.pageBreakTooltip || 'Page Break';
        if (id === 'movementBreak') return dict.movementBreakTooltip || 'Movement Break';
        return id;
      },
      (id) => {
        if (id === 'systemBreak') return '↵';
        if (id === 'pageBreak') return 'Pg';
        if (id === 'movementBreak') return 'Mvt';
        return '';
      },
    );

    addFromConfig(
      REPEATS_CONFIG,
      tabMeasures,
      undefined,
      (id) => {
        if (id === 'repeatStart') return dict.repeatStartTooltip || 'Start Repeat';
        if (id === 'repeatEnd') return dict.repeatEndTooltip || 'End Repeat';
        if (id === 'volta') return dict.volta1 || 'Volta';
        return id;
      },
      (id) => {
        if (id === 'repeatStart') return '||:';
        if (id === 'repeatEnd') return ':||';
        if (id === 'volta') return '1.';
        return '';
      },
    );

    addFromConfig(
      BARLINES_CONFIG,
      tabMeasures,
      undefined,
      (id) => {
        if (id === 'barlineSingle') return dict.barlineSingleTooltip || 'Single Barline';
        if (id === 'barlineDouble') return dict.barlineDoubleTooltip || 'Double Barline';
        if (id === 'barlineFinal') return dict.barlineFinalTooltip || 'Final Barline';
        if (id === 'barlineHidden') return dict.barlineHiddenTooltip || 'Hidden Barline';
        return id;
      },
      (id) => {
        if (id === 'barlineSingle') return <SingleBarlineIcon sx={{ fontSize: 20 }} />;
        if (id === 'barlineDouble') return <DoubleBarlineIcon sx={{ fontSize: 20 }} />;
        if (id === 'barlineFinal') return <FinalBarlineIcon sx={{ fontSize: 20 }} />;
        if (id === 'barlineHidden') return <HiddenBarlineIcon sx={{ fontSize: 20 }} />;
        return '';
      },
    );

    const tabNote = dict.tabNote || 'Note';
    addFromConfig(
      NOTE_CONFIG,
      tabNote,
      undefined,
      (id) => {
        if (id === 'tie') return dict.tieTooltip || 'Tie';
        if (id === 'slur') return dict.slurTooltip || 'Slur';
        return id;
      },
      (id) => {
        if (id === 'tie') return 'T';
        if (id === 'slur') return 'S';
        return '';
      },
    );

    const tabText = dict.tabText || 'Text';
    addFromConfig(
      TEXT_CONFIG,
      tabText,
      undefined,
      (id) => {
        if (id === 'textStaff') return dict.addStaffText || 'Staff Text';
        if (id === 'textSystem') return dict.addSystemText || 'System Text';
        if (id === 'rehearsalMark') return dict.addRehearsalMark || 'Rehearsal Mark';
        if (id === 'chordSymbol') return dict.addChordSymbol || 'Chord Symbol';
        return id;
      },
      (id) => {
        if (id === 'textStaff') return 'Txt';
        if (id === 'textSystem') return 'Sys';
        if (id === 'rehearsalMark') return '[A]';
        if (id === 'chordSymbol') return 'C7';
        return '';
      },
    );

    // Durations
    addFromConfig(
      DURATIONS_CONFIG,
      tabNote,
      props.onDurationChange,
      (id) => id,
      (_, __, label) => label || '♩',
    );

    // Accidentals
    addFromConfig(
      ACCIDENTALS_CONFIG,
      tabNote,
      props.onAccidentalChange,
      (id) => id,
      (_, __, label) => label || '#',
    );

    // Articulations
    addFromConfig(
      ARTICULATIONS_CONFIG,
      dict.tabArticulations || 'Articulations',
      props.onArticulationChange,
      (id) => id,
      (_, __, label) => label || '.',
    );

    // Dynamics
    addFromConfig(
      DYNAMICS_CONFIG,
      dict.tabDynamics || 'Dynamics',
      props.onDynamicChange,
      (id) => id,
      (_, val) => (typeof val === 'string' ? val : undefined) || 'p',
    );

    // Noteheads
    addFromConfig(
      NOTEHEADS_CONFIG,
      tabNote,
      props.onNoteheadChange,
      (id) => id,
      (_, __, label) => label || 'X',
    );

    // Ornaments
    addFromConfig(
      ORNAMENTS_CONFIG,
      dict.tabOrnaments || 'Ornaments',
      props.onOrnamentChange,
      (id) => id,
      (_, __, label) => label || 'tr',
    );

    // Groups that config now owns. Every one of these was unreachable from
    // search before — Score and Edit were never indexed at all, and the pedal,
    // ottava, arpeggio and hairpin buttons only existed as inline JSX.
    const resolvedLabel = (config: PaletteItemConfig<unknown>) => titleFor(config, dict);

    addFromConfig(HAIRPINS_CONFIG, dict.tabExpression || 'Expression', undefined, (id) =>
      resolvedLabel({ id }),
    );
    addFromConfig(ORNAMENT_DETAIL_CONFIG, dict.tabOrnaments || 'Ornaments');
    addFromConfig(ARPEGGIOS_CONFIG, dict.tabOrnaments || 'Ornaments');
    addFromConfig(LINES_CONFIG, dict.tabOrnaments || 'Ornaments');
    addFromConfig(PEDALS_CONFIG, dict.tabLines || 'Lines');
    addFromConfig(PEDAL_STYLES_CONFIG, dict.tabLines || 'Lines');
    addFromConfig(OTTAVAS_CONFIG, dict.tabLines || 'Lines');
    addFromConfig(SCORE_CONFIG, dict.score || 'Score');
    addFromConfig(EDIT_ACTIONS_CONFIG, dict.tabEdit || 'Edit');
    addFromConfig(ENGRAVE_TOOLS_CONFIG, dict.tabEngraveLayout || 'Engrave');

    return items;
  }, [props, t, enabled]);
}

export function PaletteSearchResults({
  query,
  items,
  isPremium,
}: {
  query: string;
  items: SearchablePaletteItem[];
  isPremium?: boolean;
}) {
  const { t } = useTranslation();
  const q = foldForSearch(query.trim());

  const results = useMemo(() => {
    if (!q) return [];
    return items.filter((item) => {
      const matchLabel = item.label ? foldForSearch(item.label).includes(q) : false;
      const matchKeywords = item.keywords.some((k) => foldForSearch(k).includes(q));
      return matchLabel || matchKeywords;
    });
  }, [q, items]);

  if (results.length === 0) {
    return (
      <Box sx={{ p: 2, textAlign: 'center', color: 'text.secondary' }}>
        <Typography variant="body2">{t.noResults || 'No results found'}</Typography>
      </Box>
    );
  }

  return (
    <Box
      data-analytics-context="palette_search"
      sx={{ display: 'flex', flexDirection: 'column', gap: 0.75, p: 2 }}
    >
      <Typography variant="overline" sx={{ color: 'text.secondary', fontWeight: 700 }}>
        {t.searchResults || 'Search Results'} ({results.length})
      </Typography>
      {results.map((item, i) => (
        <PaletteMenuRow
          key={`${item.id}-${i}`}
          analyticsLabel={item.id}
          label={item.label}
          description={item.category}
          icon={<Box sx={{ fontSize: 16, fontWeight: 'bold' }}>{item.icon}</Box>}
          isPremium={!isPremium && !!item.isPremium}
          onClick={() => {
            trackEditorAction(item.id, 'palette_search');
            item.action();
          }}
          accent="slate"
        />
      ))}
    </Box>
  );
}
