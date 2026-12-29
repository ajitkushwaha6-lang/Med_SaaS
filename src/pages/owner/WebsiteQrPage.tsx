import { useCallback, useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import CircularProgress from '@mui/material/CircularProgress';
import Divider from '@mui/material/Divider';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import QRCode from 'qrcode';
import { Link as RouterLink } from 'react-router-dom';
import { useSession } from '../../auth/sessionContext';
import { getSupabase } from '../../lib/supabase';

/**
 * O10 — Website & QR (PRD §4).
 * Public URL (path-based slug, arrives live in Phase 7), QR PNG download,
 * copy/share link. QR generation is client-side (qrcode) from the public URL.
 */
export function WebsiteQrPage() {
  const { pharmacyId } = useSession();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [slug, setSlug] = useState('');
  const [status, setStatus] = useState('draft');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrBusy, setQrBusy] = useState(false);

  const publicUrl = slug ? `${window.location.origin}/${slug}` : null;

  const load = useCallback(async () => {
    if (!pharmacyId) return;
    const supabase = getSupabase();
    if (!supabase) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const [pharmacyRes, settingsRes] = await Promise.all([
      supabase.from('pharmacies').select('slug').eq('id', pharmacyId).maybeSingle(),
      supabase.from('website_settings').select('status').eq('pharmacy_id', pharmacyId).maybeSingle(),
    ]);
    if (pharmacyRes.error) setError(pharmacyRes.error.message);
    else setSlug(String(pharmacyRes.data?.slug ?? ''));
    if (!settingsRes.error && settingsRes.data) setStatus(String(settingsRes.data.status));
    setLoading(false);
  }, [pharmacyId]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  useEffect(() => {
    if (!publicUrl) return;
    let cancelled = false;
    void (async () => {
      await Promise.resolve();
      if (cancelled) return;
      setQrBusy(true);
      try {
        const url = await QRCode.toDataURL(publicUrl, { width: 320, margin: 1 });
        if (!cancelled) setQrDataUrl(url);
      } catch {
        if (!cancelled) setQrDataUrl(null);
      } finally {
        if (!cancelled) setQrBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [publicUrl]);

  async function copyLink() {
    if (!publicUrl) return;
    try {
      await navigator.clipboard.writeText(publicUrl);
      setInfo('Public link copied to clipboard.');
    } catch {
      setError('Could not access the clipboard — copy the link manually.');
    }
  }

  function downloadQr() {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `${slug}-qr.png`;
    link.click();
  }

  async function shareLink() {
    if (!publicUrl) return;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Pharmacy website', url: publicUrl });
        return;
      } catch {
        // User cancelled the share sheet — fall through to copy.
      }
    }
    await copyLink();
  }

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress aria-label="Loading website link" />
      </Box>
    );
  }

  if (!publicUrl) {
    return <Alert severity="warning">Could not determine your pharmacy slug.</Alert>;
  }

  return (
    <Box>
      <Typography variant="h5" fontWeight={700} sx={{ mb: 0.5 }}>
        Website link & QR code
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        Share your pharmacy site with customers — print the QR for your counter or share the link.
      </Typography>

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

      {status !== 'published' && (
        <Alert severity="info" sx={{ mb: 2 }}>
          Your site is currently a draft — the link below will serve the public site once you
          publish.{' '}
          <Button component={RouterLink} to="/owner/website" size="small">
            Go to website settings
          </Button>
        </Alert>
      )}

      <Card sx={{ maxWidth: 560 }}>
        <CardContent>
          <Typography variant="overline" color="text.secondary">
            Public URL
          </Typography>
          <TextField
            size="small"
            fullWidth
            value={publicUrl}
            inputProps={{ readOnly: 'readonly', 'aria-label': 'Public website URL' }}
            sx={{ mb: 2 }}
          />
          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
            <Button variant="contained" onClick={() => void copyLink()}>
              Copy link
            </Button>
            <Button variant="outlined" onClick={() => void shareLink()}>
              Share
            </Button>
            <Button
              variant="outlined"
              href={publicUrl}
              target="_blank"
              rel="noreferrer"
              disabled={status !== 'published'}
            >
              Open site
            </Button>
          </Stack>

          <Divider sx={{ my: 3 }} />

          <Typography variant="overline" color="text.secondary">
            QR code
          </Typography>
          <Stack direction="row" spacing={3} alignItems="center" useFlexGap flexWrap="wrap">
            <Box
              sx={{
                width: 200,
                height: 200,
                bgcolor: 'white',
                border: 1,
                borderColor: 'divider',
                borderRadius: 2,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                p: 1.5,
              }}
            >
              {qrBusy ? (
                <CircularProgress size={32} aria-label="Generating QR code" />
              ) : qrDataUrl ? (
                <Box component="img" src={qrDataUrl} alt="QR code for your pharmacy website" sx={{ width: '100%' }} />
              ) : (
                <Typography variant="caption" color="text.secondary" textAlign="center">
                  QR unavailable
                </Typography>
              )}
            </Box>
            <Stack spacing={1}>
              <Typography variant="body2" color="text.secondary">
                Scanning opens <b>{publicUrl}</b>
              </Typography>
              <Button variant="contained" onClick={downloadQr} disabled={!qrDataUrl}>
                Download PNG
              </Button>
              <Typography variant="caption" color="text.secondary">
                Print-ready at 320px — place it near the counter or on packaging.
              </Typography>
            </Stack>
          </Stack>
        </CardContent>
      </Card>
    </Box>
  );
}
