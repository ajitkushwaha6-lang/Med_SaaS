import { useCallback, useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import CircularProgress from '@mui/material/CircularProgress';
import FormControlLabel from '@mui/material/FormControlLabel';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { Link as RouterLink, useParams } from 'react-router-dom';
import { useSession } from '../../auth/sessionContext';
import { getSupabase } from '../../lib/supabase';
import type { Medicine, MedicineBatch } from './types';

interface BatchForm {
  batch_no: string;
  mfg_date: string;
  expiry_date: string;
}

export function BatchPage() {
  const { id } = useParams<{ id: string }>();
  const session = useSession();
  const pharmacyId = session.pharmacyId;

  const [medicine, setMedicine] = useState<Medicine | null>(null);
  const [batch, setBatch] = useState<MedicineBatch | null>(null);
  const [form, setForm] = useState<BatchForm>({ batch_no: '', mfg_date: '', expiry_date: '' });
  const [showBatch, setShowBatch] = useState(false);
  const [showMfg, setShowMfg] = useState(false);
  const [showExpiry, setShowExpiry] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [formErrors, setFormErrors] = useState<Partial<Record<keyof BatchForm, string>>>({});

  const load = useCallback(async () => {
    if (!pharmacyId || !id) return;
    const supabase = getSupabase();
    if (!supabase) {
      setLoading(false);
      return;
    }
    try {
      const medRes = await supabase
        .from('medicines')
        .select('id, name, show_batch, show_mfg, show_expiry')
        .eq('id', id)
        .eq('pharmacy_id', pharmacyId)
        .maybeSingle();
      if (medRes.error) throw new Error(medRes.error.message);
      if (!medRes.data) {
        setError('Medicine not found.');
        return;
      }
      const m = medRes.data as Medicine;
      setMedicine(m);
      setShowBatch(m.show_batch);
      setShowMfg(m.show_mfg);
      setShowExpiry(m.show_expiry);

      const batchRes = await supabase
        .from('medicine_batches')
        .select('id, medicine_id, batch_no, mfg_date, expiry_date')
        .eq('medicine_id', id)
        .eq('pharmacy_id', pharmacyId)
        .limit(1)
        .maybeSingle();
      if (batchRes.error) throw new Error(batchRes.error.message);
      if (batchRes.data) {
        const b = batchRes.data as MedicineBatch;
        setBatch(b);
        setForm({
          batch_no: b.batch_no ?? '',
          mfg_date: b.mfg_date ?? '',
          expiry_date: b.expiry_date ?? '',
        });
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : String(loadError));
    } finally {
      setLoading(false);
    }
  }, [pharmacyId, id]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  function validate(): boolean {
    const errors: Partial<Record<keyof BatchForm, string>> = {};
    const { batch_no, mfg_date, expiry_date } = form;
    if (batch_no.length > 100) errors.batch_no = 'Max 100 characters.';
    if (mfg_date && mfg_date > new Date().toISOString().slice(0, 10)) {
      errors.mfg_date = 'MFG date cannot be in the future.';
    }
    if (mfg_date && expiry_date && expiry_date <= mfg_date) {
      errors.expiry_date = 'Expiry must be after the MFG date.';
    }
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function save() {
    if (!validate()) return;
    const supabase = getSupabase();
    if (!supabase || !pharmacyId || !id) return;

    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const payload = {
        batch_no: form.batch_no.trim() || null,
        mfg_date: form.mfg_date || null,
        expiry_date: form.expiry_date || null,
      };

      if (batch) {
        const { error: updateError } = await supabase
          .from('medicine_batches')
          .update(payload)
          .eq('id', batch.id)
          .eq('pharmacy_id', pharmacyId);
        if (updateError) throw new Error(updateError.message);
      } else if (payload.batch_no || payload.mfg_date || payload.expiry_date) {
        const { data, error: insertError } = await supabase
          .from('medicine_batches')
          .insert({ ...payload, medicine_id: id, pharmacy_id: pharmacyId })
          .select('id, medicine_id, batch_no, mfg_date, expiry_date')
          .single();
        if (insertError) throw new Error(insertError.message);
        setBatch(data as MedicineBatch);
      }

      const { error: medError } = await supabase
        .from('medicines')
        .update({ show_batch: showBatch, show_mfg: showMfg, show_expiry: showExpiry })
        .eq('id', id)
        .eq('pharmacy_id', pharmacyId);
      if (medError) throw new Error(medError.message);

      setInfo('Batch settings saved.');
      await load();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : String(saveError));
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress aria-label="Loading batch settings" />
      </Box>
    );
  }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <Stack direction="row" spacing={2} alignItems="center" useFlexGap flexWrap="wrap">
        <Typography variant="h4" fontWeight={700}>
          Batch & Expiry{medicine ? ` — ${medicine.name}` : ''}
        </Typography>
        <Box sx={{ flexGrow: 1 }} />
        <Button component={RouterLink} to={`/owner/medicines/${id}`} variant="outlined">
          Back to medicine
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

      <Card>
        <CardContent>
          <Stack spacing={2.5} sx={{ maxWidth: 560 }}>
            <Typography variant="body2" color="text.secondary">
              All batch fields are optional and stored as internal data by default. Public display
              is controlled per field below — all default to OFF pending legal review (L3).
            </Typography>

            <TextField
              label="Batch number"
              size="small"
              fullWidth
              value={form.batch_no}
              onChange={(e) => setForm((p) => ({ ...p, batch_no: e.target.value }))}
              error={Boolean(formErrors.batch_no)}
              helperText={formErrors.batch_no}
            />
            <Stack direction="row" spacing={2}>
              <TextField
                label="MFG date"
                size="small"
                type="date"
                fullWidth
                value={form.mfg_date}
                onChange={(e) => setForm((p) => ({ ...p, mfg_date: e.target.value }))}
                error={Boolean(formErrors.mfg_date)}
                helperText={formErrors.mfg_date}
                slotProps={{ inputLabel: { shrink: true } }}
              />
              <TextField
                label="Expiry date"
                size="small"
                type="date"
                fullWidth
                value={form.expiry_date}
                onChange={(e) => setForm((p) => ({ ...p, expiry_date: e.target.value }))}
                error={Boolean(formErrors.expiry_date)}
                helperText={formErrors.expiry_date}
                slotProps={{ inputLabel: { shrink: true } }}
              />
            </Stack>

            <Typography variant="subtitle2">Public display toggles (default OFF)</Typography>
            <FormControlLabel
              control={
                <Switch checked={showBatch} onChange={(e) => setShowBatch(e.target.checked)} />
              }
              label="Show batch number on the public website"
            />
            <FormControlLabel
              control={<Switch checked={showMfg} onChange={(e) => setShowMfg(e.target.checked)} />}
              label="Show MFG date on the public website"
            />
            <FormControlLabel
              control={
                <Switch checked={showExpiry} onChange={(e) => setShowExpiry(e.target.checked)} />
              }
              label="Show expiry date on the public website"
            />

            <Button variant="contained" disabled={busy} onClick={() => void save()}>
              Save batch settings
            </Button>
          </Stack>
        </CardContent>
      </Card>
    </Box>
  );
}
