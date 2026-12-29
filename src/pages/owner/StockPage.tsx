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
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useSession } from '../../auth/sessionContext';
import { getSupabase } from '../../lib/supabase';

interface StockRow {
  id: string;
  name: string;
  stock_mode: 'quantity' | 'available';
  status: string;
  stock_records: { quantity: number | null; available: boolean; updated_at: string }[] | null;
}

interface StockLogRow {
  id: string;
  prev_quantity: number | null;
  new_quantity: number | null;
  prev_available: boolean | null;
  new_available: boolean | null;
  created_at: string;
  medicines: { name: string }[] | { name: string } | null;
}

type PendingChange =
  | { kind: 'quantity'; medicine: StockRow; next: number }
  | { kind: 'available'; medicine: StockRow; next: boolean };

export function StockPage() {
  const session = useSession();
  const pharmacyId = session.pharmacyId;

  const [rows, setRows] = useState<StockRow[]>([]);
  const [logs, setLogs] = useState<StockLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingChange | null>(null);
  const [busy, setBusy] = useState(false);
  const [draftQty, setDraftQty] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    if (!pharmacyId) return;
    const supabase = getSupabase();
    if (!supabase) {
      setLoading(false);
      return;
    }
    try {
      const [medRes, logRes] = await Promise.all([
        supabase
          .from('medicines')
          .select('id, name, stock_mode, status, stock_records (quantity, available, updated_at)')
          .eq('pharmacy_id', pharmacyId)
          .neq('status', 'archived')
          .order('name'),
        supabase
          .from('stock_update_logs')
          .select('id, prev_quantity, new_quantity, prev_available, new_available, created_at, medicines (name)')
          .eq('pharmacy_id', pharmacyId)
          .order('created_at', { ascending: false })
          .limit(10),
      ]);
      if (medRes.error) throw new Error(medRes.error.message);
      if (logRes.error) throw new Error(logRes.error.message);
      const medicineRows = (medRes.data as unknown as StockRow[]) ?? [];
      setRows(medicineRows);
      setDraftQty(
        Object.fromEntries(
          medicineRows
            .filter((r) => r.stock_mode === 'quantity')
            .map((r) => [r.id, (r.stock_records?.[0]?.quantity ?? 0).toString()]),
        ),
      );
      setLogs((logRes.data as unknown as StockLogRow[]) ?? []);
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

  async function commit(change: PendingChange) {
    const supabase = getSupabase();
    if (!supabase || !pharmacyId) return;
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const { error: updateError } = await supabase
        .from('stock_records')
        .update(
          change.kind === 'quantity'
            ? { quantity: change.next }
            : { available: change.next },
        )
        .eq('medicine_id', change.medicine.id)
        .eq('pharmacy_id', pharmacyId);
      if (updateError) throw new Error(updateError.message);
      setInfo(
        change.kind === 'quantity'
          ? `${change.medicine.name}: quantity set to ${change.next}.`
          : `${change.medicine.name} marked ${change.next ? 'available' : 'out of stock'}.`,
      );
      setPending(null);
      await load();
    } catch (commitError) {
      setError(commitError instanceof Error ? commitError.message : String(commitError));
    } finally {
      setBusy(false);
    }
  }

  function requestQuantityChange(row: StockRow) {
    const raw = (draftQty[row.id] ?? '').trim();
    if (!/^\d+$/.test(raw)) {
      setError('Quantity must be a whole number ≥ 0.');
      return;
    }
    setPending({ kind: 'quantity', medicine: row, next: Number(raw) });
  }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <Typography variant="h4" fontWeight={700}>
        Stock Management
      </Typography>
      <Alert severity="info">
        Stock is updated manually only — nothing is ever deducted automatically. Every change is
        recorded in the history below.
      </Alert>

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

      <Card>
        <CardContent>
          <Typography variant="h6" gutterBottom>
            Current stock
          </Typography>
          {loading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
              <CircularProgress aria-label="Loading stock" />
            </Box>
          ) : rows.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              No medicines yet — add one from Manage Medicines first.
            </Typography>
          ) : (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Medicine</TableCell>
                  <TableCell>Mode</TableCell>
                  <TableCell>Quantity</TableCell>
                  <TableCell>Availability</TableCell>
                  <TableCell>Last updated</TableCell>
                  <TableCell align="right">Action</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map((row) => {
                  const stock = row.stock_records?.[0] ?? null;
                  return (
                    <TableRow key={row.id} hover>
                      <TableCell>
                        <Typography variant="body2" fontWeight={600}>
                          {row.name}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          variant="outlined"
                          label={row.stock_mode === 'quantity' ? 'Quantity' : 'Available only'}
                        />
                      </TableCell>
                      <TableCell sx={{ width: 160 }}>
                        {row.stock_mode === 'quantity' ? (
                          <TextField
                            size="small"
                            type="number"
                            fullWidth
                            value={draftQty[row.id] ?? ''}
                            onChange={(e) =>
                              setDraftQty((prev) => ({ ...prev, [row.id]: e.target.value }))
                            }
                            inputProps={{ min: 0 }}
                            aria-label={`Quantity for ${row.name}`}
                          />
                        ) : (
                          (stock?.quantity ?? '—')
                        )}
                      </TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          color={stock?.available ? 'success' : 'error'}
                          label={stock?.available ? 'Available' : 'Out of stock'}
                        />
                      </TableCell>
                      <TableCell>
                        {stock?.updated_at ? new Date(stock.updated_at).toLocaleString() : '—'}
                      </TableCell>
                      <TableCell align="right">
                        <Stack direction="row" spacing={1} justifyContent="flex-end">
                          {row.stock_mode === 'quantity' && (
                            <Button
                              size="small"
                              variant="outlined"
                              onClick={() => requestQuantityChange(row)}
                            >
                              Update qty
                            </Button>
                          )}
                          <Button
                            size="small"
                            variant="outlined"
                            color={stock?.available ? 'error' : 'success'}
                            onClick={() =>
                              setPending({
                                kind: 'available',
                                medicine: row,
                                next: !(stock?.available ?? true),
                              })
                            }
                          >
                            {stock?.available ? 'Mark out of stock' : 'Mark available'}
                          </Button>
                        </Stack>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6" gutterBottom>
            Recent stock changes
          </Typography>
          {logs.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              No stock updates yet.
            </Typography>
          ) : (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Medicine</TableCell>
                  <TableCell>Change</TableCell>
                  <TableCell>When</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {logs.map((log) => {
                  const medicineName = Array.isArray(log.medicines)
                    ? log.medicines[0]?.name
                    : log.medicines?.name;
                  return (
                    <TableRow key={log.id}>
                      <TableCell>{medicineName ?? '—'}</TableCell>
                      <TableCell>
                        {log.prev_quantity !== null || log.new_quantity !== null
                          ? `${log.prev_quantity ?? '—'} → ${log.new_quantity ?? '—'}`
                          : `${log.prev_available ? 'available' : 'out'} → ${log.new_available ? 'available' : 'out'}`}
                      </TableCell>
                      <TableCell>{new Date(log.created_at).toLocaleString()}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={pending !== null} onClose={() => setPending(null)}>
        <DialogTitle>Confirm stock update</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {pending?.kind === 'quantity'
              ? `Set quantity of ${pending.medicine.name} to ${pending.next}? An immutable history entry will be recorded.`
              : pending
                ? `Mark ${pending.medicine.name} as ${pending.next ? 'available' : 'out of stock'}? An immutable history entry will be recorded.`
                : ''}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPending(null)}>Cancel</Button>
          <Button
            variant="contained"
            disabled={busy}
            onClick={() => pending && void commit(pending)}
          >
            Confirm
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
