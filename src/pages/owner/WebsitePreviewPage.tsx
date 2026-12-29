import { useCallback, useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useSession } from '../../auth/sessionContext';
import { VIEWPORTS, type ViewportKey } from '../../lib/websiteBuilder';
import { getSupabase } from '../../lib/supabase';
import { WebsiteDraftView, type PreviewPayload } from '../website/WebsiteDraftView';

/**
 * O9 — Website Preview (PRD §4 / §6.2).
 * Generates a short-lived (24h) hashed share link via create_preview_token()
 * and renders the same public-safe draft payload inline.
 */
export function WebsitePreviewPage() {
  const { pharmacyId } = useSession();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [payload, setPayload] = useState<PreviewPayload | null>(null);
  const [viewport, setViewport] = useState<ViewportKey>('desktop');

  const previewUrl = token ? `${window.location.origin}/preview/${token}` : null;

  const loadDraft = useCallback(async () => {
    if (!pharmacyId) return;
    const supabase = getSupabase();
    if (!supabase) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc('create_preview_token', {
      p_pharmacy_id: pharmacyId,
    });
    if (rpcError) {
      setError(rpcError.message);
      setLoading(false);
      return;
    }
    const raw = String(data);
    setToken(raw);
    const { data: body, error: payloadError } = await supabase.rpc('load_preview_payload', {
      p_token: raw,
    });
    if (payloadError) {
      setError(payloadError.message);
    } else {
      setPayload(body as unknown as PreviewPayload);
    }
    setLoading(false);
  }, [pharmacyId]);

  useEffect(() => {
    void (async () => {
      await loadDraft();
    })();
  }, [loadDraft]);

  async function copyLink() {
    if (!previewUrl) return;
    try {
      await navigator.clipboard.writeText(previewUrl);
    } catch {
      // Clipboard unavailable (http origin / permissions) — the field is selectable.
    }
  }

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
            Website preview
          </Typography>
          <Typography variant="body2" color="text.secondary">
            A secure, shareable draft link that expires in 24 hours. Search engines are told not to
            index it.
          </Typography>
        </Box>
        <Button variant="outlined" onClick={() => void loadDraft()} disabled={loading}>
          Generate new link
        </Button>
      </Stack>

      {error && (
        <Alert severity="error" onClose={() => setError(null)} sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {previewUrl && (
        <Alert severity="info" sx={{ mb: 2 }}>
          <Stack direction="row" spacing={2} alignItems="center" useFlexGap flexWrap="wrap">
            <TextField
              size="small"
              value={previewUrl}
              fullWidth
              inputProps={{ readOnly: 'readonly', 'aria-label': 'Preview link' }}
              sx={{ flexGrow: 1, minWidth: 280 }}
            />
            <Button variant="contained" onClick={() => void copyLink()}>
              Copy link
            </Button>
            <Button variant="outlined" href={previewUrl} target="_blank" rel="noreferrer">
              Open in new tab
            </Button>
          </Stack>
        </Alert>
      )}

      {payload && (
        <Stack
          direction="row"
          spacing={1}
          alignItems="center"
          useFlexGap
          flexWrap="wrap"
          sx={{ mb: 2 }}
        >
          <Typography variant="body2" color="text.secondary">
            Viewport:
          </Typography>
          {VIEWPORTS.map((vp) => (
            <Button
              key={vp.key}
              size="small"
              variant={viewport === vp.key ? 'contained' : 'outlined'}
              onClick={() => setViewport(vp.key)}
            >
              {vp.label} ({vp.width}px)
            </Button>
          ))}
        </Stack>
      )}

      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
          <CircularProgress aria-label="Loading draft preview" />
        </Box>
      ) : payload ? (
        <Box
          sx={{
            overflowX: 'auto',
            border: 1,
            borderColor: 'divider',
            borderRadius: 1,
            bgcolor: 'grey.50',
          }}
        >
          <Box
            sx={{
              width: (VIEWPORTS.find((v) => v.key === viewport) ?? VIEWPORTS[0]).width,
              mx: 'auto',
              p: 1,
              bgcolor: 'background.paper',
              minHeight: 420,
            }}
          >
            <WebsiteDraftView payload={payload} />
          </Box>
        </Box>
      ) : !error ? (
        <Typography color="text.secondary">Preview unavailable — try generating a new link.</Typography>
      ) : (
        <Button variant="contained" onClick={() => void loadDraft()}>
          Request new preview link
        </Button>
      )}
    </Box>
  );
}
