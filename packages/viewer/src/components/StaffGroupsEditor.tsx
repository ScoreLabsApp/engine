import { Add, Delete } from '@mui/icons-material';
import {
  Box,
  Button,
  Checkbox,
  Chip,
  IconButton,
  ListItemText,
  MenuItem,
  Select,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import { useMemo } from 'react';

import { Score, StaffGroup, StaffGroupSymbol, newStaffGroupId } from '../../models/types';
import { useTranslation } from '../contexts/LanguageContext';

interface StaffGroupsEditorProps {
  score: Score;
  onChange: (groups: StaffGroup[]) => void;
  disabled?: boolean;
}

/** Miniature of each sign, so the choice is made by looking rather than reading. */
function SymbolPreview({ symbol }: { symbol: StaffGroupSymbol }) {
  const common = { width: 14, height: 26, display: 'block' } as const;

  if (symbol === StaffGroupSymbol.Brace) {
    return (
      <Box component="svg" viewBox="0 0 14 26" sx={common}>
        <path
          d="M10,1 Q5,4 5,8 Q5,12 2,13 Q5,14 5,18 Q5,22 10,25"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
        />
      </Box>
    );
  }
  if (symbol === StaffGroupSymbol.Bracket) {
    return (
      <Box component="svg" viewBox="0 0 14 26" sx={common}>
        <rect x="4" y="1" width="3.4" height="24" fill="currentColor" />
        <rect x="4" y="1" width="7" height="2.4" fill="currentColor" />
        <rect x="4" y="22.6" width="7" height="2.4" fill="currentColor" />
      </Box>
    );
  }
  if (symbol === StaffGroupSymbol.SquareBracket) {
    return (
      <Box component="svg" viewBox="0 0 14 26" sx={common}>
        <rect x="5" y="1" width="1.4" height="24" fill="currentColor" />
        <rect x="5" y="1" width="6" height="1.4" fill="currentColor" />
        <rect x="5" y="23.6" width="6" height="1.4" fill="currentColor" />
      </Box>
    );
  }
  return (
    <Box component="svg" viewBox="0 0 14 26" sx={common}>
      <rect x="5.5" y="1" width="1.6" height="24" fill="currentColor" />
    </Box>
  );
}

/**
 * Tooltip text per symbol. Read through explicit accessors rather than an index
 * signature: the translation object holds a `string[]` under one key, so casting
 * the whole thing to `Record<string, string>` would be a lie.
 */
const SYMBOL_LABEL_KEYS: Record<
  StaffGroupSymbol,
  (t: ReturnType<typeof useTranslation>['t']) => string
> = {
  [StaffGroupSymbol.Brace]: (t) => t.staffGroupBrace,
  [StaffGroupSymbol.Bracket]: (t) => t.staffGroupBracket,
  [StaffGroupSymbol.SquareBracket]: (t) => t.staffGroupSquareBracket,
  [StaffGroupSymbol.Line]: (t) => t.staffGroupLine,
};

const SYMBOLS: StaffGroupSymbol[] = [
  StaffGroupSymbol.Bracket,
  StaffGroupSymbol.Brace,
  StaffGroupSymbol.SquareBracket,
  StaffGroupSymbol.Line,
];

/**
 * Edit the bracket groupings drawn down the left of every system.
 *
 * Groups reference parts by id, so this list survives reordering and renaming
 * of the instruments above it.
 */
export function StaffGroupsEditor({ score, onChange, disabled = false }: StaffGroupsEditorProps) {
  const { t } = useTranslation();
  const knownPartIds = useMemo(() => new Set(score.parts.map((p) => p.id)), [score.parts]);

  const groups = useMemo(() => {
    return (score.staffGroups ?? []).map((g) => ({
      ...g,
      partIds: g.partIds.filter((id) => knownPartIds.has(id)),
    }));
  }, [score.staffGroups, knownPartIds]);

  const update = (id: string, patch: Partial<StaffGroup>) =>
    onChange(groups.map((g) => (g.id === id ? { ...g, ...patch } : g)));

  const addGroup = () =>
    onChange([
      ...groups,
      {
        id: newStaffGroupId(),
        symbol: StaffGroupSymbol.Bracket,
        // Two parts is the minimum a group can draw, so a new one starts with
        // the first two rather than empty and invisible.
        partIds: score.parts.slice(0, 2).map((p) => p.id),
      },
    ]);

  return (
    <Stack spacing={1.5}>
      <Typography variant="caption" color="text.secondary">
        {t.staffGroupsHelp}
      </Typography>

      {groups.map((group) => {
        const tooFewParts = group.partIds.length < 2;

        return (
          <Stack
            key={group.id}
            direction="row"
            spacing={1.5}
            alignItems="center"
            sx={{
              p: 1.25,
              border: '1px solid',
              borderColor: tooFewParts ? 'warning.light' : 'divider',
              borderRadius: '10px',
            }}
          >
            <ToggleButtonGroup
              exclusive
              size="small"
              value={group.symbol}
              onChange={(_, v) => v && update(group.id, { symbol: v })}
              disabled={disabled}
              sx={{ '& .MuiToggleButton-root': { px: 1, py: 0.25 } }}
            >
              {SYMBOLS.map((symbol) => (
                <ToggleButton key={symbol} value={symbol}>
                  <Tooltip title={SYMBOL_LABEL_KEYS[symbol](t)}>
                    <Box sx={{ display: 'flex' }}>
                      <SymbolPreview symbol={symbol} />
                    </Box>
                  </Tooltip>
                </ToggleButton>
              ))}
            </ToggleButtonGroup>

            <Select
              multiple
              size="small"
              value={group.partIds}
              onChange={(e) => {
                const value = e.target.value;
                const newPartIds =
                  typeof value === 'string' ? value.split(',') : (value as string[]);
                update(group.id, { partIds: newPartIds });
              }}
              disabled={disabled}
              MenuProps={{ autoFocus: false }}
              sx={{ flexGrow: 1, minWidth: 180 }}
              renderValue={(selected) => (
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                  {selected.map((id) => {
                    const part = score.parts.find((p) => p.id === id);
                    if (!part) return null;
                    return <Chip key={id} size="small" label={part.name} />;
                  })}
                </Box>
              )}
            >
              {score.parts.map((part) => {
                const isChecked = group.partIds.includes(part.id);
                return (
                  <MenuItem key={part.id} value={part.id}>
                    <Checkbox size="small" checked={isChecked} sx={{ p: 0.5, mr: 1 }} />
                    <ListItemText primary={part.name} />
                  </MenuItem>
                );
              })}
            </Select>

            {tooFewParts && (
              <Tooltip title={t.staffGroupNeedsTwo}>
                <Chip size="small" color="warning" variant="outlined" label="!" />
              </Tooltip>
            )}

            <IconButton
              size="small"
              color="error"
              disabled={disabled}
              onClick={() => onChange(groups.filter((g) => g.id !== group.id))}
            >
              <Delete sx={{ fontSize: 16 }} />
            </IconButton>
          </Stack>
        );
      })}

      <Button
        onClick={addGroup}
        startIcon={<Add />}
        variant="outlined"
        size="small"
        disabled={disabled || score.parts.length < 2}
        sx={{
          alignSelf: 'flex-start',
          borderRadius: '10px',
          textTransform: 'none',
          fontWeight: 700,
        }}
      >
        {t.addStaffGroup}
      </Button>
    </Stack>
  );
}
