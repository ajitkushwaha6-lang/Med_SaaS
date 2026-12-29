import { useCallback, useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import FormControlLabel from '@mui/material/FormControlLabel';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TablePagination from '@mui/material/TablePagination';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useSession } from '../../auth/sessionContext';
import { getSupabase } from '../../lib/supabase';

interface ActivityRow {
  id: string;
  action: string;
  entity_type: string;
  changed_fields: Record<string, unknown>;
  qualifies_for_compliance: boolean;
  created_at: string;
  actor_user_id: string | null;
}

const ACTION_LABELS: Record<string, string> = {
  medicine_created: 'Medicine added',
  medicine_updated: 'Medicine updated',
  medicine_published: 'Medicine published',
  medicine_unpublished: 'Medicine unpublished',
  stock_updated: 'Stock updated',
  profile_updated: 'Profile updated',
  website_published: 'Website published',
};

const COMPLIANCE_ONLY_KEY = 'owner.activity.complianceOnly';

/**
 * O13 — Activity (PRD §4): read-only audit trail from activity_logs.
 * Compliance-qualifying rows are flagged (W8); login/view noise is excluded
 * at write time by the DB.
 */
export function ActivityPage() {
  const { pharmacyId } = useSession();
  const [rows, setRows] = useState<ActivityRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [complianceOnly, setComplianceOnly] = useState(
    () => localStorage.getItem(COMPLIANCE_ONLY_KEY) === '1',
  );
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(25);

  const load = useCallback(async () => {
    if (!pharmacyId) return;
    await Promise.resolve();
    const supabase = getSupabase();
    if (!supabase) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const { data, error: fetchError } = await supabase
      .from('activity_logs')
      .select('id, action, entity_type, changed_fields, qualifies_for_compliance, created_at, actor_user_id')
      .eq('pharmacy_id', pharmacyId)
      .order('created_at', { ascending: false })
      .limit(500);
    if (fetchError) setError(fetchError.message);
    else setRows((data as unknown as ActivityRow[]) ?? []);
    setLoading(false);
  }, [pharmacyId]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  function toggleComplianceOnly(value: boolean) {
    setComplianceOnly(value);
    localStorage.setItem(COMPLIANCE_ONLY_KEY, value ? '1' : '0');
    setPage(0);
  }

  const filtered = rows.filter((row) => {
    if (complianceOnly && !row.qualifies_for_compliance) return false;
    if (!search.trim()) return true;
    const haystack = [
      row.action,
      row.entity_type,
      ...Object.keys(row.changed_fields),
      ...Object.values(row.changed_fields).map((v) => String(v)),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(search.trim().toLowerCase());
  });

  const pageRows = filtered.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage);

  return (
    <Box>
      <Typography variant="h5" fontWeight={700} sx={{ mb: 0.5 }}>
        Activity
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        Every catalogue, stock, profile and publish change made by your team — kept for compliance.
      </Typography>

      {error && (
        <Alert severity="error" onClose={() => setError(null)} sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      <Card>
        <CardContent>
          <Stack direction="row" spacing={2} useFlexGap flexWrap="wrap" sx={{ mb: 2 }}>
            <TextField
              size="small"
              label="Search activity"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              sx={{ minWidth: 240 }}
            />
            <FormControlLabel
              control={
                <Checkbox
                  size="small"
                  checked={complianceOnly}
                  onChange={(e) => toggleComplianceOnly(e.target.checked)}
                />
              }
              label="Compliance-relevant only"
            />
          </Stack>

          {loading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
              <CircularProgress aria-label="Loading activity" />
            </Box>
          ) : filtered.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              No activity matches these filters yet.
            </Typography>
          ) : (
            <>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>When</TableCell>
                    <TableCell>Action</TableCell>
                    <TableCell>Details</TableCell>
                    <TableCell>Flags</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {pageRows.map((row) => (
                    <TableRow key={row.id} hover>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        {new Date(row.created_at).toLocaleString()}
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={600}>
                          {ACTION_LABELS[row.action] ?? row.action}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="caption" color="text.secondary">
                          {row.entity_type}
                          {Object.keys(row.changed_fields).length > 0 &&
                            ` · ${Object.keys(row.changed_fields).join(', ')}`}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        {row.qualifies_for_compliance ? (
                          <Chip size="small" color="primary" variant="outlined" label="counts" />
                        ) : (
                          <Chip size="small" variant="outlined" label="info" />
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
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
                rowsPerPageOptions={[25, 50, 100]}
              />
            </>
          )}
        </CardContent>
      </Card>
    </Box>
  );
}
