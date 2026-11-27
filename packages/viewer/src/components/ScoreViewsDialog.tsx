import { Add, Delete, GroupWork } from '@mui/icons-material';
import {
  Box,
  Button,
  Checkbox,
  Chip,
  Divider,
  IconButton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { newGroupViewId } from '@scorelabs/core';
import { useEffect, useMemo, useState } from 'react';

import { Score, ScoreView } from '../../models/Score';
import { useTranslation } from '../contexts/LanguageContext';
import { pickPlural } from '../i18n/plural';
import { viewDisplayName } from '../utils/viewNames';
import { BaseDialog } from './BaseDialog';

interface ScoreViewsDialogProps {
  open: boolean;
  onClose: () => void;
  score: Score;
  activeViewId: string;
  /** Persists one group. Called on Save with every group the user touched. */
  onSaveGroups: (groups: ScoreView[], removedIds: string[]) => void;
  onSelectView: (viewId: string) => void;
}

/**
 * Editor for instrument groups.
 *
 * Groups start out as instrument families, which is the right answer for an orchestral
 * score and the wrong one for a big band — so every group here is editable, and the
 * defaults are just a starting point the user can rename, re-scope or delete.
 */
export function ScoreViewsDialog({
  open,
  onClose,
  score,
  activeViewId,
  onSaveGroups,
  onSelectView,
}: ScoreViewsDialogProps) {
  const { t, language } = useTranslation();
  const [groups, setGroups] = useState<ScoreView[]>([]);
  const [removedIds, setRemovedIds] = useState<string[]>([]);

  const storedGroups = useMemo(() => score.getViews().filter((v) => v.kind === 'group'), [score]);

  useEffect(() => {
    if (!open) return;
    // Seeded with the translated default, so saving a group the user never renamed keeps
    // the name they actually saw rather than reverting to the English family label.
    setGroups(
      storedGroups.map((g) => ({
        ...g,
        name: viewDisplayName(g, t),
        partIds: [...(g.partIds ?? [])],
      })),
    );
    setRemovedIds([]);
  }, [open, storedGroups, t]);

  const updateGroup = (id: string, patch: Partial<ScoreView>) => {
    setGroups((prev) => prev.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  };

  const togglePart = (groupId: string, partId: string) => {
    setGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g;
        const current = g.partIds ?? [];

        return {
          ...g,
          partIds: current.includes(partId)
            ? current.filter((p) => p !== partId)
            : // Kept in score order, so the group draws its staves top to bottom.
              score.parts.filter((p) => p.id === partId || current.includes(p.id)).map((p) => p.id),
        };
      }),
    );
  };

  const addGroup = () => {
    setGroups((prev) => [
      ...prev,
      {
        id: newGroupViewId(),
        kind: 'group',
        name: `${t.newGroup || 'New group'} ${prev.length + 1}`,
        partIds: [],
        noteSize: 'auto',
      },
    ]);
  };

  const deleteGroup = (id: string) => {
    setGroups((prev) => prev.filter((g) => g.id !== id));
    setRemovedIds((prev) => [...prev, id]);
  };

  const handleSave = () => {
    // A group with nothing in it would render as the whole score, which is never what the
    // user meant — drop it instead of saving a trap.
    const keep = groups.filter((g) => (g.partIds?.length ?? 0) > 0);
    const dropped = groups.filter((g) => (g.partIds?.length ?? 0) === 0).map((g) => g.id);
    onSaveGroups(keep, [...removedIds, ...dropped]);
    onClose();
  };

  return (
    <BaseDialog
      open={open}
      onClose={onClose}
      icon={<GroupWork sx={{ fontSize: 20 }} />}
      title={t.viewsTitle || 'Instrument groups'}
      subtitle={t.viewsSubtitle || 'Group instruments so you can show and size them together'}
      maxWidth="sm"
      actions={
        <>
          <Button
            onClick={addGroup}
            startIcon={<Add sx={{ fontSize: 16 }} />}
            size="small"
            sx={{ textTransform: 'none', fontWeight: 600, mr: 'auto' }}
          >
            {t.newGroup || 'New group'}
          </Button>
          <Button
            onClick={onClose}
            color="inherit"
            size="small"
            sx={{ textTransform: 'none', fontWeight: 600, color: 'text.secondary' }}
          >
            {t.cancel}
          </Button>
          <Button
            onClick={handleSave}
            variant="contained"
            size="small"
            sx={{ textTransform: 'none', fontWeight: 700, borderRadius: '10px', px: 3 }}
          >
            {t.apply}
          </Button>
        </>
      }
    >
      <Stack spacing={2}>
        {groups.length === 0 && (
          <Typography variant="body2" color="text.secondary" sx={{ py: 3, textAlign: 'center' }}>
            {t.noGroupsYet || 'No groups yet. Create one to show a section on its own.'}
          </Typography>
        )}

        {groups.map((group) => (
          <Box
            key={group.id}
            sx={{
              borderRadius: '12px',
              border: '1px solid',
              borderColor: (theme) =>
                group.id === activeViewId
                  ? 'primary.main'
                  : theme.palette.mode === 'dark'
                    ? 'rgba(255,255,255,0.08)'
                    : 'rgba(0,0,0,0.09)',
              p: 1.5,
            }}
          >
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
              <TextField
                size="small"
                fullWidth
                value={group.name ?? ''}
                placeholder={t.groupName || 'Group name'}
                onChange={(e) => updateGroup(group.id, { name: e.target.value })}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: '8px', fontSize: '0.85rem' } }}
              />
              <Chip
                size="small"
                label={pickPlural(
                  language,
                  group.partIds?.length ?? 0,
                  t.partsInGroupOne,
                  t.partsInGroup,
                ).replace('{{count}}', String(group.partIds?.length ?? 0))}
                sx={{ fontSize: '0.7rem' }}
              />
              <Button
                size="small"
                onClick={() => {
                  onSelectView(group.id);
                  onClose();
                }}
                disabled={(group.partIds?.length ?? 0) === 0}
                sx={{ textTransform: 'none', fontWeight: 600, whiteSpace: 'nowrap' }}
              >
                {t.only || 'Only'}
              </Button>
              <IconButton
                size="small"
                aria-label={t.deleteGroup || 'Delete group'}
                onClick={() => deleteGroup(group.id)}
                sx={{ color: 'text.secondary', '&:hover': { color: 'error.main' } }}
              >
                <Delete sx={{ fontSize: 18 }} />
              </IconButton>
            </Stack>

            <Divider sx={{ mb: 1 }} />

            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
                gap: 0.25,
              }}
            >
              {score.parts.map((part, idx) => (
                <Stack key={part.id} direction="row" alignItems="center" spacing={0.5}>
                  <Checkbox
                    size="small"
                    checked={group.partIds?.includes(part.id) ?? false}
                    onChange={() => togglePart(group.id, part.id)}
                  />
                  <Typography variant="body2" noWrap title={part.name}>
                    {part.name || `${t.part || 'Part'} ${idx + 1}`}
                  </Typography>
                </Stack>
              ))}
            </Box>
          </Box>
        ))}
      </Stack>
    </BaseDialog>
  );
}
