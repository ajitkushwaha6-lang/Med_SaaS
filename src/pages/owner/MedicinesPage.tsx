import { useCallback, useEffect, useMemo, useState } from 'react';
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
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TablePagination from '@mui/material/TablePagination';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import EditIcon from '@mui/icons-material/Edit';
import { Link as RouterLink } from 'react-router-dom';
import { useSession } from '../../auth/sessionContext';
import { getSupabase } from '../../lib/supabase';
import {
  MEDICINE_STATUS_COLOR,
  MEDICINE_STATUS_LABEL,
  type Category,
  type Medicine,
} from './types';

type RowAction = 'publish' | 'unpublish' | 'hide' | 'archive';

const ACTION_LABEL: Record<RowAction, string> = {
  publish: 'Publish',
  unpublish: 'Unpublish',
  hide: 'Hide',
  archive: 'Archive',
};

function actionsFor(status: Medicine['status']): RowAction[] {
  switch (status) {
    case 'draft':
      return ['publish', 'archive'];
    case 'published':
      return ['unpublish', 'hide', 'archive'];
    case 'hidden':
      return ['publish', 'archive'];
    default:
      return [];
  }
}

const NEXT_STATUS: Record<RowAction, Medicine['status']> = {
  publish: 'published',
  unpublish: 'draft',
  hide: 'hidden',
  archive: 'archived',
};

export function MedicinesPage() {
  const session = useSession();
  const pharmacyId = session.pharmacyId;

  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);

  const [archiveTarget, setArchiveTarget] = useState<Medicine | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!pharmacyId) return;
    const supabase = getSupabase();
    if (!supabase) {
      setLoading(false);
      return;
    }
    try {
      const [medRes, catRes] = await Promise.all([
        supabase
          .from('medicines')
          .select('*, stock_records (quantity, available, updated_at)')
          .eq('pharmacy_id', pharmacyId)
          .order('created_at', { ascending: false }),
        supabase
          .from('medicine_categories')
          .select('id, name')
          .eq('pharmacy_id', pharmacyId)
          .order('name'),
      ]);
      if (medRes.error) throw new Error(medRes.error.message);
      if (catRes.error) throw new Error(catRes.error.message);
      setMedicines((medRes.data as Medicine[]) ?? []);
      setCategories((catRes.data as Category[]) ?? []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : String(loadError));
    } finally {
      setLoading(false);
    }
  }, [pharmacyId]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return medicines.filter((m) => {
      if (q !== '' && !m.name.toLowerCase().includes(q)) return false;
      if (statusFilter !== '' && m.status !== statusFilter) return false;
      if (categoryFilter !== '' && m.category_id !== categoryFilter) return false;
      return true;
    });
  }, [medicines, search, statusFilter, categoryFilter]);

  async function applyAction(medicine: Medicine, action: RowAction) {
    const supabase = getSupabase();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const { error: updateError } = await supabase
        .from('medicines')
        .update({ status: NEXT_STATUS[action] })
        .eq('id', medicine.id)
        .eq('pharmacy_id', medicine.pharmacy_id);
      if (updateError) throw new Error(updateError.message);
      setInfo(`${medicine.name} — ${ACTION_LABEL[action].toLowerCase()}d.`);
      setArchiveTarget(null);
      await load();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : String(actionError));
    } finally {
      setBusy(false);
    }
  }

  const isEmpty = medicines.length === 0;

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <Stack direction="row" spacing={2} alignItems="center" useFlexGap flexWrap="wrap">
        <Typography variant="h4" fontWeight={700}>
          Manage Medicines
        </Typography>
        <Box sx={{ flexGrow: 1 }} />
        <Button component={RouterLink} to="/owner/medicines/new" variant="contained">
          Add medicine
        </Button>
      </Stack>

      {error && (
        <Alert severity="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}
      {info && (
        <Alert severity="success" onClose={() => setInfo(null)}>
          {info}
        </Alert>
      )}

      {loading && (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
          <CircularProgress aria-label="Loading medicines" />
        </Box>
      )}

      {!loading && isEmpty && (
        <Card>
          <CardContent sx={{ textAlign: 'center', py: 6 }}>
            <Typography variant="h6" gutterBottom>
              No medicines yet
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Add your first medicine to start building your catalogue.
            </Typography>
            <Button component={RouterLink} to="/owner/medicines/new" variant="contained">
              Add your first medicine
            </Button>
          </CardContent>
        </Card>
      )}

      {!loading && !isEmpty && (
        <Card>
          <CardContent>
            <Stack direction="row" spacing={2} useFlexGap flexWrap="wrap" sx={{ mb: 2 }}>
              <TextField
                size="small"
                label="Search by name"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(0);
                }}
                sx={{ minWidth: 220 }}
              />
              <TextField
                size="small"
                select
                label="Status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(0);
                }}
                sx={{ minWidth: 150 }}
              >
                <MenuItem value="">All statuses</MenuItem>
                {(['draft', 'published', 'hidden', 'archived'] as const).map((s) => (
                  <MenuItem key={s} value={s}>
                    {MEDICINE_STATUS_LABEL[s]}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                size="small"
                select
                label="Category"
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setPage(0);
                }}
                sx={{ minWidth: 180 }}
              >
                <MenuItem value="">All categories</MenuItem>
                {categories.map((c) => (
                  <MenuItem key={c.id} value={c.id}>
                    {c.name}
                  </MenuItem>
                ))}
              </TextField>
              {(search !== '' || statusFilter !== '' || categoryFilter !== '') && (
                <Button
                  size="small"
                  onClick={() => {
                    setSearch('');
                    setStatusFilter('');
                    setCategoryFilter('');
                    setPage(0);
                  }}
                >
                  Clear filters
                </Button>
              )}
            </Stack>

            {filtered.length === 0 ? (
              <Stack alignItems="center" spacing={1} sx={{ py: 4 }}>
                <Typography variant="body1">No medicines match your filters.</Typography>
                <Button
                  size="small"
                  onClick={() => {
                    setSearch('');
                    setStatusFilter('');
                    setCategoryFilter('');
                    setPage(0);
                  }}
                >
                  Clear filters
                </Button>
              </Stack>
            ) : (
              <>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Medicine</TableCell>
                      <TableCell>Category</TableCell>
                      <TableCell>Stock</TableCell>
                      <TableCell>Status</TableCell>
                      <TableCell align="right">Actions</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {filtered
                      .slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage)
                      .map((m) => {
                        const stock = m.stock_records;
                        return (
                          <TableRow key={m.id} hover>
                            <TableCell>
                              <Typography variant="body2" fontWeight={600}>
                                {m.name}
                              </Typography>
                              <Typography variant="caption" color="text.secondary">
                                {[m.strength, m.dosage_form].filter(Boolean).join(' · ')}
                                {m.brand_generic ? ` · ${m.brand_generic}` : ''}
                              </Typography>
                            </TableCell>
                            <TableCell>
                              {categories.find((c) => c.id === m.category_id)?.name ?? '—'}
                            </TableCell>
                            <TableCell>
                              {m.stock_mode === 'quantity'
                                ? `${stock?.quantity ?? 0} units`
                                : stock?.available
                                  ? 'Available'
                                  : 'Out of stock'}
                            </TableCell>
                            <TableCell>
                              <Chip
                                size="small"
                                color={MEDICINE_STATUS_COLOR[m.status]}
                                label={MEDICINE_STATUS_LABEL[m.status]}
                              />
                            </TableCell>
                            <TableCell align="right">
                              <Stack
                                direction="row"
                                spacing={0.5}
                                justifyContent="flex-end"
                                useFlexGap
                                flexWrap="wrap"
                              >
                                <IconButton
                                  size="small"
                                  aria-label={`Edit ${m.name}`}
                                  component={RouterLink}
                                  to={`/owner/medicines/${m.id}`}
                                >
                                  <EditIcon fontSize="small" />
                                </IconButton>
                                {actionsFor(m.status).map((action) =>
                                  action === 'archive' ? (
                                    <Button
                                      key={action}
                                      size="small"
                                      color="error"
                                      variant="outlined"
                                      onClick={() => setArchiveTarget(m)}
                                    >
                                      Archive
                                    </Button>
                                  ) : (
                                    <Button
                                      key={action}
                                      size="small"
                                      variant="outlined"
                                      disabled={busy}
                                      onClick={() => void applyAction(m, action)}
                                    >
                                      {ACTION_LABEL[action]}
                                    </Button>
                                  ),
                                )}
                              </Stack>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                  </TableBody>
                </Table>
                <TablePagination
                  component="div"
                  count={filtered.length}
                  page={page}
                  onPageChange={(_, p) => setPage(p)}
                  rowsPerPage={rowsPerPage}
                  onRowsPerPageChange={(e) => {
                    setRowsPerPage(Number(e.target.value));
                    setPage(0);
                  }}
                  rowsPerPageOptions={[10, 25, 50]}
                />
              </>
            )}
          </CardContent>
        </Card>
      )}

      <Dialog open={archiveTarget !== null} onClose={() => setArchiveTarget(null)}>
        <DialogTitle>Archive medicine?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {archiveTarget?.name} will be archived and removed from your active catalogue and the
            public website. This cannot be undone from this screen.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setArchiveTarget(null)}>Cancel</Button>
          <Button
            color="error"
            variant="contained"
            disabled={busy}
            onClick={() => archiveTarget && void applyAction(archiveTarget, 'archive')}
          >
            Archive
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
