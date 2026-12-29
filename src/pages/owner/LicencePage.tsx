import { useCallback, useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import FormControlLabel from '@mui/material/FormControlLabel';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useSession } from '../../auth/sessionContext';
import { getSupabase } from '../../lib/supabase';

interface LicenceRow {
  id: string;
  licence_no: string;
  licence_type: string | null;
  issued_by: string | null;
  issue_date: string | null;
  expiry_date: string | null;
  state: string | null;
}

interface PharmacistRow {
  id: string;
  name: string;
  qualification: string | null;
  registration_no: string | null;
  public_display: boolean;
}

interface DocRow {
  id: string;
  kind: string;
  original_name: string | null;
  storage_path: string;
  created_at: string;
}

const VERIF_COLOR: Record<string, 'success' | 'error' | 'warning' | 'default'> = {
  verified: 'success',
  rejected: 'error',
  update_required: 'warning',
  pending: 'default',
};

export function LicencePage() {
  const session = useSession();
  const pharmacyId = session.pharmacyId;

  const [licence, setLicence] = useState<LicenceRow | null>(null);
  const [pharmacist, setPharmacist] = useState<PharmacistRow | null>(null);
  const [documents, setDocuments] = useState<DocRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const [licForm, setLicForm] = useState({
    licence_no: '',
    licence_type: '',
    issued_by: '',
    issue_date: '',
    expiry_date: '',
    state: '',
  });
  const [phForm, setPhForm] = useState({
    name: '',
    qualification: '',
    registration_no: '',
    public_display: false,
  });

  const load = useCallback(async () => {
    if (!pharmacyId) return;
    const supabase = getSupabase();
    if (!supabase) {
      setLoading(false);
      return;
    }
    try {
      const [licRes, phRes, docRes] = await Promise.all([
        supabase
          .from('pharmacy_licenses')
          .select('id, licence_no, licence_type, issued_by, issue_date, expiry_date, state')
          .eq('pharmacy_id', pharmacyId)
          .limit(1)
          .maybeSingle(),
        supabase
          .from('pharmacists')
          .select('id, name, qualification, registration_no, public_display')
          .eq('pharmacy_id', pharmacyId)
          .limit(1)
          .maybeSingle(),
        supabase
          .from('pharmacy_documents')
          .select('id, kind, original_name, storage_path, created_at')
          .eq('pharmacy_id', pharmacyId)
          .order('created_at', { ascending: false }),
      ]);
      if (licRes.error) throw new Error(licRes.error.message);
      if (phRes.error) throw new Error(phRes.error.message);
      if (docRes.error) throw new Error(docRes.error.message);

      if (licRes.data) {
        const l = licRes.data as LicenceRow;
        setLicence(l);
        setLicForm({
          licence_no: l.licence_no,
          licence_type: l.licence_type ?? '',
          issued_by: l.issued_by ?? '',
          issue_date: l.issue_date ?? '',
          expiry_date: l.expiry_date ?? '',
          state: l.state ?? '',
        });
      }
      if (phRes.data) {
        const p = phRes.data as PharmacistRow;
        setPharmacist(p);
        setPhForm({
          name: p.name,
          qualification: p.qualification ?? '',
          registration_no: p.registration_no ?? '',
          public_display: p.public_display,
        });
      }
      setDocuments((docRes.data as DocRow[]) ?? []);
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

  async function saveLicence() {
    if (licForm.licence_no.trim().length < 1) {
      setError('Licence number is required.');
      return;
    }
    const supabase = getSupabase();
    if (!supabase || !pharmacyId) return;
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const payload = {
        pharmacy_id: pharmacyId,
        licence_no: licForm.licence_no.trim(),
        licence_type: licForm.licence_type.trim() || null,
        issued_by: licForm.issued_by.trim() || null,
        issue_date: licForm.issue_date || null,
        expiry_date: licForm.expiry_date || null,
        state: licForm.state.trim() || null,
      };
      const { error: saveError } = licence
        ? await supabase
            .from('pharmacy_licenses')
            .update(payload)
            .eq('id', licence.id)
            .eq('pharmacy_id', pharmacyId)
        : await supabase.from('pharmacy_licenses').insert(payload);
      if (saveError) throw new Error(saveError.message);
      setInfo('Licence details saved.');
      await load();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : String(saveError));
    } finally {
      setBusy(false);
    }
  }

  async function savePharmacist() {
    if (phForm.name.trim().length < 2) {
      setError('Pharmacist name must be at least 2 characters.');
      return;
    }
    const supabase = getSupabase();
    if (!supabase || !pharmacyId) return;
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const payload = {
        pharmacy_id: pharmacyId,
        name: phForm.name.trim(),
        qualification: phForm.qualification.trim() || null,
        registration_no: phForm.registration_no.trim() || null,
        public_display: phForm.public_display,
      };
      const { error: saveError } = pharmacist
        ? await supabase
            .from('pharmacists')
            .update(payload)
            .eq('id', pharmacist.id)
            .eq('pharmacy_id', pharmacyId)
        : await supabase.from('pharmacists').insert(payload);
      if (saveError) throw new Error(saveError.message);
      setInfo('Pharmacist details saved.');
      await load();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : String(saveError));
    } finally {
      setBusy(false);
    }
  }

  async function uploadDocument(file: File, kind: 'licence' | 'pharmacist_id') {
    const supabase = getSupabase();
    if (!supabase || !pharmacyId) return;
    if (file.size > 10 * 1024 * 1024) {
      setError('Document must be 10 MB or smaller.');
      return;
    }
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const path = `${pharmacyId}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]+/g, '_')}`;
      const { error: uploadError } = await supabase.storage
        .from('pharmacy-documents')
        .upload(path, file, { contentType: file.type, upsert: false });
      if (uploadError) throw new Error(uploadError.message);

      const { error: insertError } = await supabase.from('pharmacy_documents').insert({
        pharmacy_id: pharmacyId,
        kind,
        original_name: file.name,
        storage_path: path,
        mime_type: file.type || null,
        size_bytes: file.size,
      });
      if (insertError) throw new Error(insertError.message);
      setInfo('Document uploaded.');
      await load();
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : String(uploadError));
    } finally {
      setBusy(false);
    }
  }

  async function deleteDocument(doc: DocRow) {
    const supabase = getSupabase();
    if (!supabase || !pharmacyId) return;
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const { error: delError } = await supabase
        .from('pharmacy_documents')
        .delete()
        .eq('id', doc.id)
        .eq('pharmacy_id', pharmacyId);
      if (delError) throw new Error(delError.message);
      await supabase.storage.from('pharmacy-documents').remove([doc.storage_path]);
      setInfo('Document removed.');
      await load();
    } catch (delError) {
      setError(delError instanceof Error ? delError.message : String(delError));
    } finally {
      setBusy(false);
    }
  }

  async function viewDocument(doc: DocRow) {
    const supabase = getSupabase();
    if (!supabase) return;
    const { data, error: signError } = await supabase.storage
      .from('pharmacy-documents')
      .createSignedUrl(doc.storage_path, 3600);
    if (signError || !data) {
      setError(signError?.message ?? 'Could not open document.');
      return;
    }
    window.open(data.signedUrl, '_blank', 'noopener');
  }

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress aria-label="Loading licence" />
      </Box>
    );
  }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <Stack direction="row" spacing={2} alignItems="center" useFlexGap flexWrap="wrap">
        <Typography variant="h4" fontWeight={700}>
          Licence & Pharmacist
        </Typography>
        <Chip
          size="small"
          color={VERIF_COLOR[session.verificationStatus ?? 'pending'] ?? 'default'}
          label={`Verification: ${session.verificationStatus ?? 'pending'}`}
        />
      </Stack>

      {session.verificationStatus === 'rejected' && session.verificationReason && (
        <Alert severity="error">
          Verification rejected: {session.verificationReason}
        </Alert>
      )}
      {session.verificationStatus === 'update_required' && session.verificationReason && (
        <Alert severity="warning">
          Changes requested: {session.verificationReason}
        </Alert>
      )}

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
            Licence metadata
          </Typography>
          <Stack spacing={2} sx={{ maxWidth: 640 }}>
            <TextField
              label="Licence number *"
              size="small"
              fullWidth
              value={licForm.licence_no}
              onChange={(e) => setLicForm((p) => ({ ...p, licence_no: e.target.value }))}
            />
            <Stack direction="row" spacing={2}>
              <TextField
                label="Licence type"
                size="small"
                fullWidth
                value={licForm.licence_type}
                onChange={(e) => setLicForm((p) => ({ ...p, licence_type: e.target.value }))}
                placeholder="e.g. Drug License"
              />
              <TextField
                label="State"
                size="small"
                fullWidth
                value={licForm.state}
                onChange={(e) => setLicForm((p) => ({ ...p, state: e.target.value }))}
              />
            </Stack>
            <TextField
              label="Issued by"
              size="small"
              fullWidth
              value={licForm.issued_by}
              onChange={(e) => setLicForm((p) => ({ ...p, issued_by: e.target.value }))}
            />
            <Stack direction="row" spacing={2}>
              <TextField
                label="Issue date"
                size="small"
                type="date"
                fullWidth
                value={licForm.issue_date}
                onChange={(e) => setLicForm((p) => ({ ...p, issue_date: e.target.value }))}
                slotProps={{ inputLabel: { shrink: true } }}
              />
              <TextField
                label="Expiry date"
                size="small"
                type="date"
                fullWidth
                value={licForm.expiry_date}
                onChange={(e) => setLicForm((p) => ({ ...p, expiry_date: e.target.value }))}
                slotProps={{ inputLabel: { shrink: true } }}
              />
            </Stack>
            <Button
              variant="contained"
              disabled={busy}
              onClick={() => void saveLicence()}
              sx={{ alignSelf: 'flex-start' }}
            >
              Save licence
            </Button>
          </Stack>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6" gutterBottom>
            Pharmacist
          </Typography>
          <Stack spacing={2} sx={{ maxWidth: 640 }}>
            <TextField
              label="Name *"
              size="small"
              fullWidth
              value={phForm.name}
              onChange={(e) => setPhForm((p) => ({ ...p, name: e.target.value }))}
            />
            <Stack direction="row" spacing={2}>
              <TextField
                label="Qualification"
                size="small"
                fullWidth
                value={phForm.qualification}
                onChange={(e) => setPhForm((p) => ({ ...p, qualification: e.target.value }))}
              />
              <TextField
                label="Registration number"
                size="small"
                fullWidth
                value={phForm.registration_no}
                onChange={(e) => setPhForm((p) => ({ ...p, registration_no: e.target.value }))}
              />
            </Stack>
            <FormControlLabel
              control={
                <Switch
                  checked={phForm.public_display}
                  onChange={(e) => setPhForm((p) => ({ ...p, public_display: e.target.checked }))}
                />
              }
              label="Show on public Pharmacist page (subject to legal review, L2)"
            />
            <Button
              variant="contained"
              disabled={busy}
              onClick={() => void savePharmacist()}
              sx={{ alignSelf: 'flex-start' }}
            >
              Save pharmacist
            </Button>
          </Stack>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6" gutterBottom>
            Private documents
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Stored privately — never shown on the public website. Verification requires at least one
            document.
          </Typography>
          <Stack direction="row" spacing={1.5} useFlexGap flexWrap="wrap" sx={{ mb: 2 }}>
            <Button variant="outlined" component="label" disabled={busy}>
              Upload licence doc
              <input
                type="file"
                hidden
                accept=".pdf,.jpg,.jpeg,.png"
                aria-label="Upload licence document"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void uploadDocument(file, 'licence');
                  e.target.value = '';
                }}
              />
            </Button>
            <Button variant="outlined" component="label" disabled={busy}>
              Upload ID doc
              <input
                type="file"
                hidden
                accept=".pdf,.jpg,.jpeg,.png"
                aria-label="Upload ID document"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void uploadDocument(file, 'pharmacist_id');
                  e.target.value = '';
                }}
              />
            </Button>
          </Stack>
          {documents.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              No documents uploaded yet.
            </Typography>
          ) : (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Kind</TableCell>
                  <TableCell>Name</TableCell>
                  <TableCell>Uploaded</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {documents.map((doc) => (
                  <TableRow key={doc.id}>
                    <TableCell>
                      <Chip
                        size="small"
                        label={doc.kind === 'licence' ? 'Licence' : 'ID'}
                        color={doc.kind === 'licence' ? 'primary' : 'default'}
                      />
                    </TableCell>
                    <TableCell>{doc.original_name ?? doc.storage_path.split('/').pop()}</TableCell>
                    <TableCell>{new Date(doc.created_at).toLocaleDateString()}</TableCell>
                    <TableCell align="right">
                      <Stack direction="row" spacing={1} justifyContent="flex-end">
                        <Button size="small" onClick={() => void viewDocument(doc)}>
                          View
                        </Button>
                        <Button
                          size="small"
                          color="error"
                          onClick={() => void deleteDocument(doc)}
                          disabled={busy}
                        >
                          Delete
                        </Button>
                      </Stack>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </Box>
  );
}
