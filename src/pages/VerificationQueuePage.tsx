import { useCallback, useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import Collapse from '@mui/material/Collapse';
import IconButton from '@mui/material/IconButton';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { getSupabase } from '../lib/supabase';

interface DocRow {
  id: string;
  kind: string;
  original_name: string | null;
  storage_path: string;
}

interface PendingPharmacy {
  id: string;
  name: string;
  slug: string;
  created_at: string;
  verification_reason: string | null;
  pharmacy_documents: DocRow[];
  pharmacy_licenses: { licence_no: string; licence_type: string | null; expiry_date: string | null }[];
  pharmacists: { name: string; qualification: string | null; registration_no: string | null }[];
}

interface DecidedPharmacy {
  id: string;
  name: string;
  slug: string;
  verification_status: string;
  verification_reason: string | null;
  verified_at: string | null;
  updated_at: string;
}

type Decision = 'verified' | 'rejected' | 'update_required';

const STATUS_COLOR: Record<string, 'success' | 'error' | 'warning'> = {
  verified: 'success',
  rejected: 'error',
  update_required: 'warning',
};

async function fetchQueue(): Promise<{ pending: PendingPharmacy[]; decided: DecidedPharmacy[] }> {
  const supabase = getSupabase();
  if (!supabase) return { pending: [], decided: [] };

  const [pendingRes, decidedRes] = await Promise.all([
    supabase
      .from('pharmacies')
      .select(
        `id, name, slug, created_at, verification_reason,
         pharmacy_documents (id, kind, original_name, storage_path),
         pharmacy_licenses (licence_no, licence_type, expiry_date),
         pharmacists (name, qualification, registration_no)`,
      )
      .eq('verification_status', 'pending')
      .order('created_at', { ascending: true }),
    supabase
      .from('pharmacies')
      .select('id, name, slug, verification_status, verification_reason, verified_at, updated_at')
      .neq('verification_status', 'pending')
      .order('updated_at', { ascending: false })
      .limit(15),
  ]);

  if (pendingRes.error) throw new Error(pendingRes.error.message);
  if (decidedRes.error) throw new Error(decidedRes.error.message);
  return {
    pending: (pendingRes.data as PendingPharmacy[]) ?? [],
    decided: (decidedRes.data as DecidedPharmacy[]) ?? [],
  };
}

export function VerificationQueuePage() {
  const [pending, setPending] = useState<PendingPharmacy[]>([]);
  const [decided, setDecided] = useState<DecidedPharmacy[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await fetchQueue();
      setPending(data.pending);
      setDecided(data.decided);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : String(loadError));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const data = await fetchQueue();
        if (cancelled) return;
        setPending(data.pending);
        setDecided(data.decided);
      } catch (loadError) {
        if (!cancelled) setError(loadError instanceof Error ? loadError.message : String(loadError));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function ensureSignedUrl(doc: DocRow): Promise<string | null> {
    if (signedUrls[doc.storage_path]) return signedUrls[doc.storage_path];
    const supabase = getSupabase();
    if (!supabase) return null;
    const { data, error } = await supabase.storage
      .from('pharmacy-documents')
      .createSignedUrl(doc.storage_path, 3600);
    if (error || !data) {
      setError(error?.message ?? 'Could not open document.');
      return null;
    }
    setSignedUrls((prev) => ({ ...prev, [doc.storage_path]: data.signedUrl }));
    return data.signedUrl;
  }

  async function submitDecision(pharmacyId: string, decision: Decision) {
    if (decision !== 'verified' && reason.trim() === '') {
      setError('A reason is required for reject / request changes.');
      return;
    }
    const supabase = getSupabase();
    if (!supabase) return;

    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const { error: rpcError } = await supabase.rpc('review_verification', {
        p_pharmacy_id: pharmacyId,
        p_decision: decision,
        p_reason: decision === 'verified' ? null : reason.trim(),
      });
      if (rpcError) {
        setError(rpcError.message);
        return;
      }
      setInfo(
        decision === 'verified'
          ? 'Pharmacy verified and activated.'
          : decision === 'rejected'
            ? 'Pharmacy rejected — the owner has been notified.'
            : 'Changes requested — the owner has been notified.',
      );
      setReason('');
      setExpandedId(null);
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <Typography variant="h4" fontWeight={700}>
        Pharmacy Verification
      </Typography>

      {error && <Alert severity="error" onClose={() => setError(null)}>{error}</Alert>}
      {info && <Alert severity="success" onClose={() => setInfo(null)}>{info}</Alert>}

      <Card>
        <CardContent>
          <Typography variant="h6" gutterBottom>
            Pending review ({pending.length})
          </Typography>
          {pending.length === 0 && (
            <Typography variant="body2" color="text.secondary">
              Nothing waiting for review.
            </Typography>
          )}
          <Stack spacing={1.5}>
            {pending.map((pharmacy) => (
              <Card key={pharmacy.id} variant="outlined">
                <CardContent sx={{ py: 1.5, '&:last-child': { pb: 1.5 } }}>
                  <Stack
                    direction="row"
                    spacing={1}
                    alignItems="center"
                    useFlexGap
                    flexWrap="wrap"
                  >
                    <Typography variant="subtitle1" fontWeight={700}>
                      {pharmacy.name}
                    </Typography>
                    <Chip size="small" label={`/${pharmacy.slug}`} variant="outlined" />
                    <Chip
                      size="small"
                      color="primary"
                      label={`${pharmacy.pharmacy_documents.length} document(s)`}
                    />
                    <Box sx={{ flexGrow: 1 }} />
                    <IconButton
                      size="small"
                      aria-label={expandedId === pharmacy.id ? 'Collapse' : 'Expand'}
                      onClick={() =>
                        setExpandedId(expandedId === pharmacy.id ? null : pharmacy.id)
                      }
                    >
                      <ExpandMoreIcon
                        sx={{
                          transform: expandedId === pharmacy.id ? 'rotate(180deg)' : 'none',
                          transition: 'transform 0.2s',
                        }}
                      />
                    </IconButton>
                  </Stack>

                  <Collapse in={expandedId === pharmacy.id}>
                    <Stack spacing={1.5} sx={{ pt: 1.5 }}>
                      <Typography variant="body2">
                        Submitted: {new Date(pharmacy.created_at).toLocaleString()}
                      </Typography>

                      {pharmacy.pharmacy_licenses.length > 0 && (
                        <Typography variant="body2">
                          Licence: {pharmacy.pharmacy_licenses[0].licence_no}
                          {pharmacy.pharmacy_licenses[0].licence_type
                            ? ` (${pharmacy.pharmacy_licenses[0].licence_type})`
                            : ''}
                          {pharmacy.pharmacy_licenses[0].expiry_date
                            ? ` — expires ${pharmacy.pharmacy_licenses[0].expiry_date}`
                            : ''}
                        </Typography>
                      )}
                      {pharmacy.pharmacists.length > 0 && (
                        <Typography variant="body2">
                          Pharmacist: {pharmacy.pharmacists[0].name}
                          {pharmacy.pharmacists[0].qualification
                            ? `, ${pharmacy.pharmacists[0].qualification}`
                            : ''}
                          {pharmacy.pharmacists[0].registration_no
                            ? ` (Reg. ${pharmacy.pharmacists[0].registration_no})`
                            : ''}
                        </Typography>
                      )}

                      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                        {pharmacy.pharmacy_documents.map((doc) => (
                          <Button
                            key={doc.id}
                            size="small"
                            variant="outlined"
                            onClick={async () => {
                              const url = await ensureSignedUrl(doc);
                              if (url) window.open(url, '_blank', 'noopener');
                            }}
                          >
                            {doc.kind === 'licence' ? 'Licence doc' : 'ID doc'}
                            {doc.original_name ? `: ${doc.original_name}` : ''}
                          </Button>
                        ))}
                        {pharmacy.pharmacy_documents.length === 0 && (
                          <Alert severity="warning" sx={{ py: 0 }}>
                            No documents uploaded — verification will be blocked.
                          </Alert>
                        )}
                      </Stack>

                      <TextField
                        label="Reason (required for reject / request changes)"
                        size="small"
                        fullWidth
                        multiline
                        minRows={2}
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                      />
                      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                        <Button
                          variant="contained"
                          color="success"
                          disabled={busy}
                          onClick={() => void submitDecision(pharmacy.id, 'verified')}
                        >
                          Verify & activate
                        </Button>
                        <Button
                          variant="outlined"
                          color="warning"
                          disabled={busy}
                          onClick={() => void submitDecision(pharmacy.id, 'update_required')}
                        >
                          Request changes
                        </Button>
                        <Button
                          variant="outlined"
                          color="error"
                          disabled={busy}
                          onClick={() => void submitDecision(pharmacy.id, 'rejected')}
                        >
                          Reject
                        </Button>
                      </Stack>
                    </Stack>
                  </Collapse>
                </CardContent>
              </Card>
            ))}
          </Stack>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6" gutterBottom>
            Recently decided
          </Typography>
          {decided.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              No decisions yet.
            </Typography>
          ) : (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Pharmacy</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Reason</TableCell>
                  <TableCell>Decided</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {decided.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      {row.name}{' '}
                      <Link href={`/${row.slug}`} target="_blank" rel="noopener">
                        /{row.slug}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        color={STATUS_COLOR[row.verification_status] ?? 'default'}
                        label={row.verification_status}
                      />
                    </TableCell>
                    <TableCell sx={{ maxWidth: 280 }}>
                      <Typography variant="body2" noWrap title={row.verification_reason ?? ''}>
                        {row.verification_reason ?? '—'}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      {row.verified_at
                        ? new Date(row.verified_at).toLocaleString()
                        : new Date(row.updated_at).toLocaleString()}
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
