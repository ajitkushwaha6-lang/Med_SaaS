import { useCallback, useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Divider from '@mui/material/Divider';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { Link as RouterLink } from 'react-router-dom';
import { useSession } from '../../auth/sessionContext';
import { getSupabase } from '../../lib/supabase';

const PAGE_KEYS = ['home', 'medicines', 'about', 'pharmacist', 'licence', 'contact'] as const;
type PageKey = (typeof PAGE_KEYS)[number];

const PAGE_LABELS: Record<PageKey, string> = {
  home: 'Home',
  medicines: 'Medicines',
  about: 'About Us',
  pharmacist: 'Pharmacist',
  licence: 'Licence & Details',
  contact: 'Contact Us',
};

interface ThemeForm {
  primary_color: string;
  accent_color: string;
  banner_headline: string;
  logo_url: string;
  banner_url: string;
}

interface PageForm {
  title: string;
  body: string;
}

interface ContactSections {
  notes: string;
}

const DEFAULT_THEME: ThemeForm = {
  primary_color: '#1565c0',
  accent_color: '#00897b',
  banner_headline: '',
  logo_url: '',
  banner_url: '',
};

const EMPTY_PAGES: Record<PageKey, PageForm> = {
  home: { title: '', body: '' },
  medicines: { title: '', body: '' },
  about: { title: '', body: '' },
  pharmacist: { title: '', body: '' },
  licence: { title: '', body: '' },
  contact: { title: '', body: '' },
};

function toPageForms(content: Record<string, unknown> | null): PageForm {
  return {
    title: typeof content?.title === 'string' ? content.title : '',
    body: typeof content?.body === 'string' ? content.body : '',
  };
}

/**
 * O8 — Website Customization (PRD §4 / §6).
 * Theme + logo/banner + per-page content + contact sections; Publish goes
 * through publish_website() (server enforces verification + subscription).
 */
export function WebsitePage() {
  const { pharmacyId, verificationStatus } = useSession();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [unpublishing, setUnpublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const [slug, setSlug] = useState('');
  const [status, setStatus] = useState('draft');
  const [theme, setTheme] = useState<ThemeForm>(DEFAULT_THEME);
  const [pages, setPages] = useState<Record<PageKey, PageForm>>(EMPTY_PAGES);
  const [contact, setContact] = useState<ContactSections>({ notes: '' });
  const [uploading, setUploading] = useState<'logo' | 'banner' | null>(null);

  const load = useCallback(async () => {
    if (!pharmacyId) return;
    const supabase = getSupabase();
    if (!supabase) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);

    const [pharmacyRes, settingsRes, pagesRes] = await Promise.all([
      supabase.from('pharmacies').select('slug').eq('id', pharmacyId).maybeSingle(),
      supabase.from('website_settings').select('status, theme, contact_sections').eq('pharmacy_id', pharmacyId).maybeSingle(),
      supabase.from('website_pages').select('page_key, content').eq('pharmacy_id', pharmacyId),
    ]);

    if (pharmacyRes.error) setError(pharmacyRes.error.message);
    else setSlug(String(pharmacyRes.data?.slug ?? ''));

    if (settingsRes.error) setError(settingsRes.error.message);
    else if (settingsRes.data) {
      setStatus(String(settingsRes.data.status));
      const savedTheme = (settingsRes.data.theme ?? {}) as Record<string, unknown>;
      setTheme({
        primary_color:
          typeof savedTheme.primary_color === 'string' ? savedTheme.primary_color : DEFAULT_THEME.primary_color,
        accent_color:
          typeof savedTheme.accent_color === 'string' ? savedTheme.accent_color : DEFAULT_THEME.accent_color,
        banner_headline: typeof savedTheme.banner_headline === 'string' ? savedTheme.banner_headline : '',
        logo_url: typeof savedTheme.logo_url === 'string' ? savedTheme.logo_url : '',
        banner_url: typeof savedTheme.banner_url === 'string' ? savedTheme.banner_url : '',
      });
      const savedContact = (settingsRes.data.contact_sections ?? {}) as Record<string, unknown>;
      setContact({
        notes: typeof savedContact.notes === 'string' ? savedContact.notes : '',
      });
    }

    if (pagesRes.error) setError(pagesRes.error.message);
    else {
      const next: Record<PageKey, PageForm> = { ...EMPTY_PAGES };
      for (const row of pagesRes.data ?? []) {
        if ((PAGE_KEYS as readonly string[]).includes(String(row.page_key))) {
          next[row.page_key as PageKey] = toPageForms(row.content as Record<string, unknown> | null);
        }
      }
      setPages(next);
    }

    setLoading(false);
  }, [pharmacyId]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  async function uploadImage(file: File, target: 'logo' | 'banner'): Promise<string | null> {
    if (!pharmacyId) return null;
    if (file.size > 5 * 1024 * 1024) {
      setError('Image must be 5 MB or smaller.');
      return null;
    }
    const ext = (file.name.split('.').pop() ?? 'png').toLowerCase();
    const path = `${pharmacyId}/website/${target}-${Date.now()}.${ext}`;
    const supabase = getSupabase();
    if (!supabase) return null;
    setUploading(target);
    const { error: uploadError } = await supabase.storage.from('pharmacy-assets').upload(path, file, {
      contentType: file.type,
    });
    setUploading(null);
    if (uploadError) {
      setError(uploadError.message);
      return null;
    }
    const { data } = supabase.storage.from('pharmacy-assets').getPublicUrl(path);
    return data.publicUrl;
  }

  async function save() {
    if (!pharmacyId) return;
    setSaving(true);
    setError(null);
    setInfo(null);
    const supabase = getSupabase();
    if (!supabase) {
      setSaving(false);
      return;
    }

    const settingsUpsert = await supabase.from('website_settings').upsert(
      {
        pharmacy_id: pharmacyId,
        theme: theme as unknown as Record<string, unknown>,
        contact_sections: { notes: contact.notes },
      },
      { onConflict: 'pharmacy_id' },
    );
    if (settingsUpsert.error) {
      setError(settingsUpsert.error.message);
      setSaving(false);
      return;
    }

    const pageRows = PAGE_KEYS.map((key) => ({
      pharmacy_id: pharmacyId,
      page_key: key,
      content: { title: pages[key].title, body: pages[key].body },
    }));
    const pagesUpsert = await supabase.from('website_pages').upsert(pageRows, {
      onConflict: 'pharmacy_id,page_key',
    });
    if (pagesUpsert.error) {
      setError(pagesUpsert.error.message);
      setSaving(false);
      return;
    }

    setInfo('Website customisation saved.');
    setSaving(false);
  }

  async function publish() {
    if (!pharmacyId) return;
    setPublishing(true);
    setError(null);
    setInfo(null);
    const supabase = getSupabase();
    if (!supabase) {
      setPublishing(false);
      return;
    }
    const { error: rpcError } = await supabase.rpc('publish_website', {
      p_pharmacy_id: pharmacyId,
      p_note: 'Published from website customisation',
    });
    setPublishing(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    setStatus('published');
    setInfo('Website published — it is now live for visitors.');
  }

  async function unpublish() {
    if (!pharmacyId) return;
    setUnpublishing(true);
    setError(null);
    setInfo(null);
    const supabase = getSupabase();
    if (!supabase) {
      setUnpublishing(false);
      return;
    }
    const { error: updateError } = await supabase
      .from('website_settings')
      .update({ status: 'draft' })
      .eq('pharmacy_id', pharmacyId);
    setUnpublishing(false);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setStatus('draft');
    setInfo('Website unpublished — visitors now see the draft state.');
  }

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress aria-label="Loading website settings" />
      </Box>
    );
  }

  const verified = verificationStatus === 'verified';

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
            Website customisation
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Theme, logo/banner and page content for your public pharmacy site.
            {slug && <> Public path: <b>/{slug}</b></>}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
          <Chip
            size="small"
            color={status === 'published' ? 'success' : 'default'}
            variant={status === 'published' ? 'filled' : 'outlined'}
            label={status === 'published' ? 'Live' : status === 'suspended' ? 'Suspended' : 'Draft'}
          />
          <Button component={RouterLink} to="/owner/website/preview" variant="outlined">
            Preview
          </Button>
          <Button component={RouterLink} to="/owner/website/qr" variant="outlined">
            QR & link
          </Button>
        </Stack>
      </Stack>

      {!verified && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Your pharmacy is not verified yet — saving drafts works, but publishing is blocked until
          verification passes.
        </Alert>
      )}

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

      <Card sx={{ mb: 2 }}>
        <CardContent>
          <Typography variant="h6" gutterBottom>
            Branding
          </Typography>
          <Stack direction="row" spacing={2} useFlexGap flexWrap="wrap">
            <TextField
              label="Primary colour"
              type="color"
              value={theme.primary_color}
              onChange={(e) => setTheme((t) => ({ ...t, primary_color: e.target.value }))}
              InputLabelProps={{ shrink: true }}
              sx={{ width: 160 }}
            />
            <TextField
              label="Accent colour"
              type="color"
              value={theme.accent_color}
              onChange={(e) => setTheme((t) => ({ ...t, accent_color: e.target.value }))}
              InputLabelProps={{ shrink: true }}
              sx={{ width: 160 }}
            />
            <TextField
              label="Banner headline"
              placeholder="Your trusted neighbourhood pharmacy"
              value={theme.banner_headline}
              onChange={(e) => setTheme((t) => ({ ...t, banner_headline: e.target.value }))}
              sx={{ minWidth: 260, flexGrow: 1 }}
            />
          </Stack>
          <Divider sx={{ my: 2 }} />
          <Stack direction="row" spacing={3} useFlexGap flexWrap="wrap">
            <Box>
              <Button variant="outlined" component="label" disabled={uploading === 'logo'}>
                {uploading === 'logo' ? 'Uploading…' : theme.logo_url ? 'Replace logo' : 'Upload logo'}
                <input
                  hidden
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    const url = await uploadImage(file, 'logo');
                    if (url) setTheme((t) => ({ ...t, logo_url: url }));
                  }}
                />
              </Button>
              {theme.logo_url && (
                <Box
                  component="img"
                  src={theme.logo_url}
                  alt="Logo preview"
                  sx={{ width: 64, height: 64, mt: 1, borderRadius: 1, objectFit: 'contain', bgcolor: 'grey.100' }}
                />
              )}
            </Box>
            <Box>
              <Button variant="outlined" component="label" disabled={uploading === 'banner'}>
                {uploading === 'banner' ? 'Uploading…' : theme.banner_url ? 'Replace banner' : 'Upload banner'}
                <input
                  hidden
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    const url = await uploadImage(file, 'banner');
                    if (url) setTheme((t) => ({ ...t, banner_url: url }));
                  }}
                />
              </Button>
              {theme.banner_url && (
                <Box
                  component="img"
                  src={theme.banner_url}
                  alt="Banner preview"
                  sx={{ width: 160, height: 64, mt: 1, borderRadius: 1, objectFit: 'cover' }}
                />
              )}
            </Box>
          </Stack>
        </CardContent>
      </Card>

      <Card sx={{ mb: 2 }}>
        <CardContent>
          <Typography variant="h6" gutterBottom>
            Contact sections
          </Typography>
          <TextField
            label="Extra contact notes"
            multiline
            minRows={2}
            fullWidth
            placeholder="Delivery area, emergency number, WhatsApp ordering notes…"
            value={contact.notes}
            onChange={(e) => setContact({ notes: e.target.value })}
          />
        </CardContent>
      </Card>

      <Card sx={{ mb: 2 }}>
        <CardContent>
          <Typography variant="h6" gutterBottom>
            Page content
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Draft text for each public page. Preview before publishing.
          </Typography>
          <Stack spacing={2}>
            {PAGE_KEYS.map((key) => (
              <Box key={key}>
                <Typography variant="subtitle2" gutterBottom>
                  {PAGE_LABELS[key]}
                </Typography>
                <Stack direction="row" spacing={2} useFlexGap flexWrap="wrap">
                  <TextField
                    size="small"
                    label="Section title"
                    value={pages[key].title}
                    onChange={(e) =>
                      setPages((prev) => ({ ...prev, [key]: { ...prev[key], title: e.target.value } }))
                    }
                    sx={{ minWidth: 220 }}
                  />
                  <TextField
                    size="small"
                    label="Body"
                    multiline
                    minRows={2}
                    value={pages[key].body}
                    onChange={(e) =>
                      setPages((prev) => ({ ...prev, [key]: { ...prev[key], body: e.target.value } }))
                    }
                    sx={{ flexGrow: 1, minWidth: 300 }}
                  />
                </Stack>
                {PAGE_KEYS.indexOf(key) < PAGE_KEYS.length - 1 && <Divider sx={{ mt: 2 }} />}
              </Box>
            ))}
          </Stack>
        </CardContent>
      </Card>

      <Stack direction="row" spacing={2} useFlexGap flexWrap="wrap">
        <Button variant="contained" disabled={saving} onClick={() => void save()}>
          {saving ? 'Saving…' : 'Save customisation'}
        </Button>
        {status !== 'published' ? (
          <Button
            variant="contained"
            color="success"
            disabled={publishing || !verified}
            onClick={() => void publish()}
            title={verified ? undefined : 'Publishing requires a verified pharmacy'}
          >
            {publishing ? 'Publishing…' : 'Publish website'}
          </Button>
        ) : (
          <Button variant="outlined" color="warning" disabled={unpublishing} onClick={() => void unpublish()}>
            {unpublishing ? 'Unpublishing…' : 'Unpublish (return to draft)'}
          </Button>
        )}
      </Stack>
    </Box>
  );
}
