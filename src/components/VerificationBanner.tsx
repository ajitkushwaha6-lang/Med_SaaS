import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { useRefreshSession } from '../auth/authRefresh';
import { useSession } from '../auth/sessionContext';
import { getSupabase } from '../lib/supabase';

/**
 * Owner-facing verification status (Phase 5): shows the admin's reason for
 * rejected / update_required and re-submits via the owner-only SECURITY
 * DEFINER RPC. 'pending' / 'verified' render nothing — the dashboard shows
 * neutral status elsewhere (Phase 6).
 */
export function VerificationBanner() {
  const session = useSession();
  const refresh = useRefreshSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const status = session.verificationStatus;
  if (status !== 'rejected' && status !== 'update_required') return null;

  async function resubmit() {
    const supabase = getSupabase();
    if (!supabase || !session.pharmacyId) return;
    setBusy(true);
    setError(null);
    try {
      const { error: rpcError } = await supabase.rpc('submit_verification', {
        p_pharmacy_id: session.pharmacyId,
      });
      if (rpcError) {
        setError(rpcError.message);
        return;
      }
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Alert
      severity={status === 'rejected' ? 'error' : 'warning'}
      sx={{ mb: 2 }}
      action={
        <Button color="inherit" size="small" disabled={busy} onClick={() => void resubmit()}>
          {busy ? 'Submitting…' : 'Resubmit for verification'}
        </Button>
      }
    >
      <strong>
        {status === 'rejected' ? 'Verification rejected.' : 'Changes required before verification.'}
      </strong>
      {session.verificationReason ? (
        <Typography variant="body2" sx={{ mt: 0.5 }}>
          {session.verificationReason}
        </Typography>
      ) : null}
      {error && (
        <Typography variant="body2" color="error" sx={{ mt: 0.5 }}>
          {error}
        </Typography>
      )}
    </Alert>
  );
}
