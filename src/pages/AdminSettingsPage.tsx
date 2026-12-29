import { useCallback, useEffect, useState } from 'react';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { FONT_PRESETS } from '../lib/websiteBuilder';
import { getSupabase } from '../lib/supabase';

interface TemplateRow {
  id: string;
  key: string;
  name: string;
  description: string | null;
  config: Record<string, unknown> | null;
  active: boolean;
  sort_order: number;
}

interface FeatureRow {
  key: string;
  enabled: boolean;
  description: string | null;
  updated_at: string;
}

const KEY_PATTERN = /^[a-z0-9-]{3,40}$/;

interface TemplateDialogState {
  mode: 'create' | 'edit';
  id: string | null;
  key: string;
  name: string;
  description: string;
  sortOrder: string;
  defaultPrimary: string;
  defaultAccent: string;
  defaultFont: string;
}

const emptyDialog: TemplateDialogState = {
  mode: 'create',
  id: null,
  key: '',
  name: '',
  description: '',
  sortOrder: '0',
  defaultPrimary: '#1565c0',
  defaultAccent: '#00897b',
  defaultFont: 'inter',
};

/**
 * A15 — Admin Settings (PRD §5 A15).
 * Website template CRUD (platform_templates) + platform feature toggles
 * (platform_features). Roles/permissions and platform defaults arrive with
 * the Phase 8 admin suite.
 */
export function AdminSettingsPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [features, setFeatures] = useState<FeatureRow[]>([]);

  const [dialog, setDialog] = useState<TemplateDialogState | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [savingDialog, setSavingDialog] = useState(false);

  const load = useCallback(async () => {
    const supabase = getSupabase();
    if (!supabase) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);

    const [templatesRes, featuresRes] = await Promise.all([
      supabase
        .from('platform_templates')
        .select('id, key, name, description, config, active, sort_order')
        .order('sort_order'),
      supabase
        .from('platform_features')
        .select('key, enabled, description, updated_at')
        .order('key'),
    ]);

    if (templatesRes.error) setError(templatesRes.error.message);
    else setTemplates((templatesRes.data ?? []) as TemplateRow[]);

    if (featuresRes.error) setError(featuresRes.error.message);
    else setFeatures((featuresRes.data ?? []) as FeatureRow[]);

    setLoading(false);
  }, []);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  async function saveTemplate() {
    if (!dialog) return;
    const supabase = getSupabase();
    if (!supabase) return;

    const name = dialog.name.trim();
    const key = dialog.key.trim();
    if (!name || name.length > 100) {
      setDialogError('Name is required (1-100 characters).');
      return;
    }
    if (dialog.mode === 'create' && !KEY_PATTERN.test(key)) {
      setDialogError('Key must be 3-40 characters: lowercase letters, digits, hyphens.');
      return;
    }
    const sortOrder = Number(dialog.sortOrder);
    if (!Number.isInteger(sortOrder)) {
      setDialogError('Sort order must be an integer.');
      return;
    }

    const config = {
      default_primary: dialog.defaultPrimary,
      default_accent: dialog.defaultAccent,
      default_font: dialog.defaultFont,
    };

    setSavingDialog(true);
    setDialogError(null);
    const result =
      dialog.mode === 'create'
        ? await supabase
            .from('platform_templates')
            .insert({
              key,
              name,
              description: dialog.description.trim() || null,
              sort_order: sortOrder,
              config,
              active: true,
            })
        : await supabase
            .from('platform_templates')
            .update({
              name,
              description: dialog.description.trim() || null,
              sort_order: sortOrder,
              config,
            })
            .eq('id', dialog.id ?? '');
    setSavingDialog(false);

    if (result.error) {
      setDialogError(result.error.message);
      return;
    }
    setDialog(null);
    setInfo(dialog.mode === 'create' ? `Template “${name}” created.` : `Template “${name}” updated.`);
    await load();
  }

  async function toggleTemplateActive(template: TemplateRow) {
    const supabase = getSupabase();
    if (!supabase) return;
    setError(null);
    const { error: updateError } = await supabase
      .from('platform_templates')
      .update({ active: !template.active })
      .eq('id', template.id);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setInfo(
      template.active
        ? `Template “${template.name}” deactivated — owners can no longer pick it.`
        : `Template “${template.name}” activated.`,
    );
    await load();
  }

  async function toggleFeature(feature: FeatureRow) {
    const supabase = getSupabase();
    if (!supabase) return;
    setError(null);
    const next = !feature.enabled;
    const { error: updateError } = await supabase
      .from('platform_features')
      .update({ enabled: next })
      .eq('key', feature.key);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setInfo(`Feature “${feature.key}” ${next ? 'enabled' : 'disabled'}.`);
    await load();
  }

  function openEdit(template: TemplateRow) {
    const config = template.config ?? {};
    setDialog({
      mode: 'edit',
      id: template.id,
      key: template.key,
      name: template.name,
      description: template.description ?? '',
      sortOrder: String(template.sort_order),
      defaultPrimary:
        typeof config.default_primary === 'string' ? config.default_primary : '#1565c0',
      defaultAccent: typeof config.default_accent === 'string' ? config.default_accent : '#00897b',
      defaultFont: typeof config.default_font === 'string' ? config.default_font : 'inter',
    });
    setDialogError(null);
  }

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress aria-label="Loading admin settings" />
      </Box>
    );
  }

  return (
    <Box>
      <Box sx={{ mb: 3 }}>
        <Typography variant="h5" fontWeight={700}>
          Admin settings
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Platform-level controls: website templates for the owner builder and feature permissions.
        </Typography>
      </Box>

      {error && (
        <Alert severity="error" onClose={() => setError(null)} sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      {info && (
        <Alert severity="success" onClose={() => setInfo(null)} sx={{ mb: 2 }}>
          {info}
        </Alert>
      )}

      <Card sx={{ mb: 2 }}>
        <CardContent>
          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="center"
            spacing={2}
            sx={{ mb: 1 }}
            useFlexGap
            flexWrap="wrap"
          >
            <Box>
              <Typography variant="h6">Website templates</Typography>
              <Typography variant="body2" color="text.secondary">
                Templates offered in the owner website builder (O8). Deactivating hides a template
                from new picks without touching sites already using it.
              </Typography>
            </Box>
            <Button
              variant="contained"
              startIcon={<AddIcon />}
              onClick={() => {
                setDialog({ ...emptyDialog });
                setDialogError(null);
              }}
            >
              New template
            </Button>
          </Stack>

          {templates.length === 0 ? (
            <Typography color="text.secondary" sx={{ py: 2 }}>
              No templates seeded — run migration 10 or create one.
            </Typography>
          ) : (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Sort</TableCell>
                  <TableCell>Key</TableCell>
                  <TableCell>Name</TableCell>
                  <TableCell>Description</TableCell>
                  <TableCell>Active</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {templates.map((template) => (
                  <TableRow key={template.id}>
                    <TableCell>{template.sort_order}</TableCell>
                    <TableCell>
                      <Typography variant="body2" fontFamily="monospace">
                        {template.key}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2" fontWeight={600}>
                        {template.name}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 320 }}>
                        {template.description || '—'}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Switch
                        size="small"
                        checked={template.active}
                        onChange={() => void toggleTemplateActive(template)}
                        inputProps={{ 'aria-label': `Toggle ${template.name}` }}
                      />
                    </TableCell>
                    <TableCell align="right">
                      <Button
                        size="small"
                        startIcon={<EditIcon fontSize="small" />}
                        onClick={() => openEdit(template)}
                      >
                        Edit
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card sx={{ mb: 2 }}>
        <CardContent>
          <Typography variant="h6">Feature permissions</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            Platform-wide switches that gate owner capabilities. Changes apply immediately.
          </Typography>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Feature</TableCell>
                <TableCell>Description</TableCell>
                <TableCell>Enabled</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {features.map((feature) => (
                <TableRow key={feature.key}>
                  <TableCell>
                    <Typography variant="body2" fontFamily="monospace">
                      {feature.key}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" color="text.secondary">
                      {feature.description || '—'}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Switch
                        size="small"
                        checked={feature.enabled}
                        onChange={() => void toggleFeature(feature)}
                        inputProps={{ 'aria-label': `Toggle ${feature.key}` }}
                      />
                      <Chip
                        size="small"
                        variant="outlined"
                        color={feature.enabled ? 'success' : 'default'}
                        label={feature.enabled ? 'On' : 'Off'}
                      />
                    </Stack>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6">Roles, permissions & platform defaults</Typography>
          <Divider sx={{ my: 1 }} />
          <Alert severity="info">
            Role matrices, permission editing and pricing/currency defaults arrive with the Phase 8
            admin suite. Until then roles are managed by the platform seed and support.
          </Alert>
        </CardContent>
      </Card>

      <Dialog open={dialog !== null} onClose={() => setDialog(null)} maxWidth="sm" fullWidth>
        <DialogTitle>{dialog?.mode === 'create' ? 'New template' : 'Edit template'}</DialogTitle>
        {dialog && (
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              {dialogError && <Alert severity="error">{dialogError}</Alert>}
              <TextField
                size="small"
                label="Key"
                placeholder="classic-care"
                value={dialog.key}
                onChange={(e) => setDialog({ ...dialog, key: e.target.value })}
                disabled={dialog.mode === 'edit'}
                helperText={
                  dialog.mode === 'edit'
                    ? 'The key is immutable after creation.'
                    : '3-40 chars: lowercase letters, digits, hyphens.'
                }
                inputProps={{ maxLength: 40 }}
              />
              <TextField
                size="small"
                label="Name"
                value={dialog.name}
                onChange={(e) => setDialog({ ...dialog, name: e.target.value })}
                inputProps={{ maxLength: 100 }}
              />
              <TextField
                size="small"
                label="Description"
                multiline
                minRows={2}
                value={dialog.description}
                onChange={(e) => setDialog({ ...dialog, description: e.target.value })}
                helperText={`${dialog.description.length}/500`}
                inputProps={{ maxLength: 500 }}
              />
              <TextField
                size="small"
                type="number"
                label="Sort order"
                value={dialog.sortOrder}
                onChange={(e) => setDialog({ ...dialog, sortOrder: e.target.value })}
              />
              <Stack direction="row" spacing={2}>
                <TextField
                  size="small"
                  label="Default primary"
                  type="color"
                  value={dialog.defaultPrimary}
                  onChange={(e) => setDialog({ ...dialog, defaultPrimary: e.target.value })}
                  InputLabelProps={{ shrink: true }}
                  sx={{ width: 150 }}
                />
                <TextField
                  size="small"
                  label="Default accent"
                  type="color"
                  value={dialog.defaultAccent}
                  onChange={(e) => setDialog({ ...dialog, defaultAccent: e.target.value })}
                  InputLabelProps={{ shrink: true }}
                  sx={{ width: 150 }}
                />
                <TextField
                  size="small"
                  select
                  label="Default font"
                  value={dialog.defaultFont}
                  onChange={(e) => setDialog({ ...dialog, defaultFont: e.target.value })}
                  sx={{ minWidth: 170 }}
                >
                  {FONT_PRESETS.map((font) => (
                    <MenuItem key={font.value} value={font.value}>
                      {font.label}
                    </MenuItem>
                  ))}
                </TextField>
              </Stack>
              <Typography variant="caption" color="text.secondary">
                Defaults are applied when an owner picks this template in the builder.
              </Typography>
            </Stack>
          </DialogContent>
        )}
        <DialogActions>
          <Button onClick={() => setDialog(null)} disabled={savingDialog}>
            Cancel
          </Button>
          <Button variant="contained" disabled={savingDialog} onClick={() => void saveTemplate()}>
            {savingDialog ? 'Saving…' : 'Save template'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
