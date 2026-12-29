import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Typography from '@mui/material/Typography';
import { useNavigate, useParams } from 'react-router-dom';
import { getSupabase } from '../../lib/supabase';
import { WebsiteDraftView, type PreviewPayload } from './WebsiteDraftView';

/**
 * Anonymous share-link preview (PRD §6.2): tokenized, noindex, expiring.
 * Renders only the public-safe payload from load_preview_payload().
 */
export function PreviewPublicPage() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [payload, setPayload] = useState<PreviewPayload | null>(null);

  useEffect(() => {
    // Search engines must never index preview snapshots.
    const existing = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (existing) {
      existing.content = 'noindex, nofollow';
      return;
    }
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    return () => {
      meta.remove();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await Promise.resolve();
      if (cancelled) return;
      if (!token) {
        setError('invalid preview token');
        setLoading(false);
        return;
      }
      const supabase = getSupabase();
      if (!supabase) {
        setError('preview unavailable');
        setLoading(false);
        return;
      }
      const { data, error: rpcError } = await supabase.rpc('load_preview_payload', {
        p_token: token,
      });
      if (cancelled) return;
      if (rpcError) {
        setError(rpcError.message);
      } else {
        setPayload(data as unknown as PreviewPayload);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress aria-label="Loading preview" />
      </Box>
    );
  }

  if (error || !payload) {
    return (
      <Box sx={{ maxWidth: 560, mx: 'auto', textAlign: 'center', py: 6 }}>
        <Alert severity="warning" sx={{ mb: 2, textAlign: 'left' }}>
          {error === 'preview token expired'
            ? 'This preview link has expired.'
            : 'This preview link is invalid or has expired.'}
        </Alert>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Ask the pharmacy owner to generate a fresh preview link — they last 24 hours.
        </Typography>
        <Button variant="contained" onClick={() => navigate('/owner/website/preview')}>
          Request new preview link
        </Button>
      </Box>
    );
  }

  return <WebsiteDraftView payload={payload} draft={false} />;
}
