import { useCallback, useEffect, useState } from 'react';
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
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { Link as RouterLink } from 'react-router-dom';
import { useSession } from '../../auth/sessionContext';
import { getSupabase } from '../../lib/supabase';

interface VersionRow {
  id: string;
  version_no: number;
  note: string | null;
  restored_from: string | null;
  published_at: string;
}

/**
 * O15 — Version History (PRD §4.8 / §7 W10).
 * Immutable published snapshots; restore is append-only (creates a new live
 * version) and gated by the website.version_history feature flag (A15).
 */
export function WebsiteVersionsPage() {
  const { pharmacyId } = useSession();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [versions, setVersions] = useState<VersionRow[]>([]);
  const [liveVersionId, setLiveVersionId] = useState<string | null>(null);
  const [status, setStatus] = useState('draft');
  const [featureEnabled, setFeatureEnabled] = useState(true);
  const [restoring, setRestoring] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<VersionRow | null>(null);

  const load = useCallback(async () => {
    if (!pharmacyId) return;
    const supabase = getSupabase();
    if (!supabase) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);

    const [settingsRes, versionsRes, featureRes] = await Promise.all([
      supabase
        .from('website_settings')
        .select('status, live_version_id')
        .eq('pharmacy_id', pharmacyId)
        .maybeSingle(),
      supabase
        .from('website_versions')
        .select('id, version_no, note, restored_from, published_at')
        .eq('pharmacy_id', pharmacyId)
        .order('version_no', { ascending: false }),
      supabase
        .from('platform_features')
        .select('enabled')
        .eq('key', 'website.version_history')
        .maybeSingle(),
    ]);

    if (settingsRes.error) setError(settingsRes.error.message);
    else if (settingsRes.data) {
      setStatus(String(settingsRes.data.status));
      setLiveVersionId(settingsRes.data.live_version_id as string | null);
    }

    if (versionsRes.error) setError(versionsRes.error.message);
    else setVersions((versionsRes.data ?? []) as VersionRow[]);

    if (featureRes.error) setError(featureRes.error.message);
    else setFeatureEnabled(featureRes.data?.enabled === true);

    setLoading(false);
  }, [pharmacyId]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  async function confirmRestore() {
    if (!pendingRestore || !pharmacyId) return;
    const supabase = getSupabase();
    if (!supabase) return;
    setRestoring(true);
    setError(null);
    setInfo(null);
    const { error: rpcError } = await supabase.rpc('restore_website_version', {
      p_version_id: pendingRestore.id,
    });
    setRestoring(false);
    setPendingRestore(null);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    setInfo(
      `Version ${pendingRestore.version_no} restored — it is now the live version of your website.`,
    );
    await load();
  }

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress aria-label="Loading version history" />
      </Box>
    );
  }

  const versionNoById = new Map(versions.map((row) => [row.id, row.version_no]));
  const suspended = status === 'suspended';

  return (
    <Box>
      <Stack
        direction="row"
        spacing={2}
        justifyContent="space-between"
        alignItems="flex-start"
        useFlexGap
        flexWrap="wrap"
        sx={{ mb: 3 }}
      >
        <Box>
          <Typography variant="h5" fontWeight={700}>
            Version history
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Every publish creates an immutable snapshot. Restoring appends a new version from an old
            snapshot and makes it live immediately — nothing is ever overwritten.
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
          <Chip
            size="small"
            color={status === 'published' ? 'success' : suspended ? 'error' : 'default'}
            variant={status === 'published' ? 'filled' : 'outlined'}
            label={status === 'published' ? 'Live' : suspended ? 'Suspended' : 'Draft'}
          />
          <Button component={RouterLink} to="/owner/website" variant="outlined">
            Back to builder
          </Button>
        </Stack>
      </Stack>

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
      {!featureEnabled && (
        <Alert severity="info" sx={{ mb: 2 }}>
          Version history is currently disabled on this platform. Past versions are still recorded,
          but restoring is turned off — contact support if you need to roll back.
        </Alert>
      )}
      {suspended && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          This website is suspended — restoring a version is disabled until an administrator
          reactivates it.
        </Alert>
      )}

      <Card>
        <CardContent>
          <Typography variant="h6" gutterBottom>
            Published versions ({versions.length})
          </Typography>
          {versions.length === 0 ? (
            <Typography color="text.secondary">
              No versions yet — publish your website from the builder to create the first snapshot.
            </Typography>
          ) : (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Version</TableCell>
                  <TableCell>Note</TableCell>
                  <TableCell>Published</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {versions.map((row) => {
                  const isLive = row.id === liveVersionId;
                  const restoredFromNo = row.restored_from
                    ? versionNoById.get(row.restored_from)
                    : undefined;
                  return (
                    <TableRow key={row.id}>
                      <TableCell>
                        <Typography variant="body2" fontWeight={700}>
                          v{row.version_no}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2">{row.note || '—'}</Typography>
                        {restoredFromNo !== undefined && (
                          <Typography variant="caption" color="text.secondary">
                            Restored from v{restoredFromNo}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2">
                          {new Date(row.published_at).toLocaleString()}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        {isLive ? (
                          <Chip size="small" color="success" label="Live" />
                        ) : (
                          <Chip size="small" variant="outlined" label="Archived" />
                        )}
                      </TableCell>
                      <TableCell align="right">
                        <Button
                          size="small"
                          variant="outlined"
                          disabled={
                            !featureEnabled || suspended || restoring || isLive
                          }
                          onClick={() => setPendingRestore(row)}
                          title={
                            isLive
                              ? 'This version is already live'
                              : 'Restore this snapshot as the new live version'
                          }
                        >
                          Restore
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
          <Divider sx={{ my: 2 }} />
          <Typography variant="caption" color="text.secondary">
            The oldest versions are pruned automatically beyond 50 snapshots — the live version is
            never removed.
          </Typography>
        </CardContent>
      </Card>

      <Dialog open={pendingRestore !== null} onClose={() => setPendingRestore(null)}>
        <DialogTitle>Restore version {pendingRestore?.version_no}?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            This copies the snapshot from v{pendingRestore?.version_no} into a new version and
            publishes it immediately — your public website starts serving it right away. Nothing is
            deleted; you can restore a newer version again at any time.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPendingRestore(null)} disabled={restoring}>
            Cancel
          </Button>
          <Button variant="contained" color="warning" disabled={restoring} onClick={() => void confirmRestore()}>
            {restoring ? 'Restoring…' : 'Restore & publish'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
