import { useCallback, useEffect, useState } from 'react';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Divider from '@mui/material/Divider';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import Grid from '@mui/material/Grid';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { Link as RouterLink } from 'react-router-dom';
import { useSession } from '../../auth/sessionContext';
import {
  FONT_PRESETS,
  MAX_FEATURED,
  MAX_SOCIALS,
  PAGE_KEYS,
  PAGE_LABELS,
  SECTION_ALLOWLISTS,
  SECTION_LABELS,
  SOCIAL_PLATFORMS,
  SOCIAL_PLATFORM_LABELS,
  VIEWPORTS,
  emptyBuilderDraft,
  errorsByField,
  validateBuilderDraft,
  type BuilderDraft,
  type BuilderSection,
  type PageKey,
  type ViewportKey,
} from '../../lib/websiteBuilder';
import { getSupabase } from '../../lib/supabase';
import { WebsiteDraftView, type PreviewPayload } from '../website/WebsiteDraftView';

type TabKey = 'template' | 'branding' | 'homepage' | 'pages' | 'sections' | 'settings';

interface TemplateRow {
  key: string;
  name: string;
  description: string | null;
  config: Record<string, unknown> | null;
}

interface MedicineRow {
  id: string;
  name: string;
  strength: string | null;
  dosage_form: string | null;
  brand_generic: string | null;
}

const TABS: { key: TabKey; label: string }[] = [
  { key: 'template', label: 'Template' },
  { key: 'branding', label: 'Branding' },
  { key: 'homepage', label: 'Homepage' },
  { key: 'pages', label: 'Pages' },
  { key: 'sections', label: 'Sections' },
  { key: 'settings', label: 'Settings' },
];

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function parseSections(raw: unknown): Partial<Record<PageKey, BuilderSection[]>> {
  const out: Partial<Record<PageKey, BuilderSection[]>> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const pageKey of PAGE_KEYS) {
    const list = (raw as Record<string, unknown>)[pageKey];
    if (!Array.isArray(list)) continue;
    out[pageKey] = list.map((entry) => {
      const item = (entry ?? {}) as Record<string, unknown>;
      return {
        key: str(item.key),
        enabled: item.enabled !== false,
        sort: typeof item.sort === 'number' ? item.sort : 0,
      };
    });
  }
  return out;
}

function parseSocials(raw: unknown): { platform: string; url: string }[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((entry) => {
    const item = (entry ?? {}) as Record<string, unknown>;
    return { platform: str(item.platform), url: str(item.url) };
  });
}

/**
 * O8 — Website Builder (PRD §4.1 O8 / §4.8 / §7 W5-W10).
 * Six-tab draft editor writing through save_website_draft(); Publish goes
 * through publish_website() (server re-validates + snapshots + versioning).
 * Embedded preview reuses the public-safe payload with a viewport toggle.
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
  const [draft, setDraft] = useState<BuilderDraft>(emptyBuilderDraft);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [medicines, setMedicines] = useState<MedicineRow[]>([]);
  const [uploading, setUploading] = useState<'logo' | 'favicon' | 'banner' | null>(null);

  const [tab, setTab] = useState<TabKey>('template');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewPayload, setPreviewPayload] = useState<PreviewPayload | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [viewport, setViewport] = useState<ViewportKey>('desktop');
  const [addSection, setAddSection] = useState<Partial<Record<PageKey, string>>>({});

  const load = useCallback(async () => {
    if (!pharmacyId) return;
    const supabase = getSupabase();
    if (!supabase) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);

    const [pharmacyRes, settingsRes, pagesRes, templatesRes, medicinesRes] = await Promise.all([
      supabase.from('pharmacies').select('slug').eq('id', pharmacyId).maybeSingle(),
      supabase
        .from('website_settings')
        .select('status, theme, brand, display, sections, contact_sections, template_key')
        .eq('pharmacy_id', pharmacyId)
        .maybeSingle(),
      supabase.from('website_pages').select('page_key, content').eq('pharmacy_id', pharmacyId),
      supabase
        .from('platform_templates')
        .select('key, name, description, config')
        .eq('active', true)
        .order('sort_order'),
      supabase
        .from('medicines')
        .select('id, name, strength, dosage_form, brand_generic')
        .eq('pharmacy_id', pharmacyId)
        .eq('published', true)
        .order('name'),
    ]);

    if (pharmacyRes.error) setError(pharmacyRes.error.message);
    else setSlug(String(pharmacyRes.data?.slug ?? ''));

    if (templatesRes.error) setError(templatesRes.error.message);
    else {
      setTemplates((templatesRes.data ?? []) as TemplateRow[]);
    }

    if (medicinesRes.error) setError(medicinesRes.error.message);
    else setMedicines((medicinesRes.data ?? []) as MedicineRow[]);

    if (settingsRes.error) setError(settingsRes.error.message);
    else if (settingsRes.data) {
      const row = settingsRes.data;
      setStatus(String(row.status));
      const savedTheme = (row.theme ?? {}) as Record<string, unknown>;
      const savedBrand = (row.brand ?? {}) as Record<string, unknown>;
      const savedDisplay = (row.display ?? {}) as Record<string, unknown>;
      const savedContact = (row.contact_sections ?? {}) as Record<string, unknown>;
      const featured = Array.isArray(savedDisplay.featured_medicine_ids)
        ? (savedDisplay.featured_medicine_ids as unknown[]).filter(
            (id): id is string => typeof id === 'string',
          )
        : [];
      setDraft({
        templateKey: str(row.template_key),
        theme: {
          primary_color: str(savedTheme.primary_color) || '#1565c0',
          accent_color: str(savedTheme.accent_color) || '#00897b',
          font: str(savedTheme.font) || 'inter',
          banner_headline: str(savedTheme.banner_headline),
          banner_url: str(savedTheme.banner_url),
        },
        brand: {
          // older drafts stored the logo under theme.logo_url
          logo_url: str(savedBrand.logo_url) || str(savedTheme.logo_url),
          favicon_url: str(savedBrand.favicon_url),
          header_tagline: str(savedBrand.header_tagline),
          footer_text: str(savedBrand.footer_text),
        },
        display: {
          show_images: savedDisplay.show_images !== false,
          show_categories: savedDisplay.show_categories !== false,
          show_availability: savedDisplay.show_availability !== false,
          show_stock_quantity: savedDisplay.show_stock_quantity === true,
          featured_medicine_ids: featured,
        },
        sections: parseSections(row.sections),
        contactSections: {
          phone: str(savedContact.phone),
          whatsapp: str(savedContact.whatsapp),
          address: str(savedContact.address),
          hours: str(savedContact.hours),
          map_url: str(savedContact.map_url),
          notes: str(savedContact.notes),
          socials: parseSocials(savedContact.socials),
        },
        pages: {
          home: { title: '', body: '' },
          medicines: { title: '', body: '' },
          about: { title: '', body: '' },
          pharmacist: { title: '', body: '' },
          licence: { title: '', body: '' },
          contact: { title: '', body: '' },
        },
      });
    }

    if (pagesRes.error) setError(pagesRes.error.message);
    else {
      const rows = (pagesRes.data ?? []) as { page_key: string; content: Record<string, unknown> }[];
      setDraft((prev) => {
        const next = { ...prev, pages: { ...prev.pages } };
        for (const row of rows) {
          if ((PAGE_KEYS as readonly string[]).includes(String(row.page_key))) {
            const key = row.page_key as PageKey;
            next.pages[key] = {
              title: str(row.content?.title),
              body: str(row.content?.body),
            };
          }
        }
        return next;
      });
    }

    setLoading(false);
  }, [pharmacyId]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  const loadPreview = useCallback(async () => {
    if (!pharmacyId) return;
    const supabase = getSupabase();
    if (!supabase) return;
    setPreviewLoading(true);
    const { data: token, error: tokenError } = await supabase.rpc('create_preview_token', {
      p_pharmacy_id: pharmacyId,
    });
    if (tokenError) {
      setError(tokenError.message);
      setPreviewLoading(false);
      return;
    }
    const { data: body, error: payloadError } = await supabase.rpc('load_preview_payload', {
      p_token: String(token),
    });
    if (payloadError) setError(payloadError.message);
    else setPreviewPayload(body as unknown as PreviewPayload);
    setPreviewLoading(false);
  }, [pharmacyId]);

  function togglePreview() {
    const next = !previewOpen;
    setPreviewOpen(next);
    if (next && !previewPayload) void loadPreview();
  }

  async function uploadImage(file: File, target: 'logo' | 'favicon' | 'banner'): Promise<string | null> {
    if (!pharmacyId) return null;
    if (target === 'favicon') {
      if (file.size > 512 * 1024) {
        setError('Favicon must be 512 KB or smaller.');
        return null;
      }
      if (file.type !== 'image/png') {
        setError('Favicon must be a PNG image.');
        return null;
      }
    } else if (file.size > 5 * 1024 * 1024) {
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

  function applyServerErrors(message: string): boolean {
    const marker = 'website draft invalid: ';
    const index = message.indexOf(marker);
    if (index === -1) return false;
    try {
      const parsed = JSON.parse(message.slice(index + marker.length)) as {
        field?: string;
        message?: string;
      }[];
      const map: Record<string, string> = {};
      for (const entry of parsed) {
        if (entry.field && entry.message && !map[entry.field]) map[entry.field] = entry.message;
      }
      if (Object.keys(map).length > 0) {
        setFieldErrors(map);
        return true;
      }
    } catch {
      // fall through to the raw message
    }
    return false;
  }

  async function save() {
    if (!pharmacyId) return;
    const supabase = getSupabase();
    if (!supabase) return;

    const clientErrors = errorsByField(
      validateBuilderDraft(draft, {
        knownTemplates: templates.map((t) => t.key),
        publishedMedicineIds: medicines.map((m) => m.id),
      }),
    );
    setFieldErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) {
      setError(`Fix ${Object.keys(clientErrors).length} highlighted field(s) before saving.`);
      return;
    }

    setSaving(true);
    setError(null);
    setInfo(null);

    const pagesPayload: Record<string, { title: string; body: string }> = {};
    for (const key of PAGE_KEYS) {
      pagesPayload[key] = { title: draft.pages[key].title, body: draft.pages[key].body };
    }

    const { error: rpcError } = await supabase.rpc('save_website_draft', {
      p_pharmacy_id: pharmacyId,
      p_theme: draft.theme as unknown as Record<string, unknown>,
      p_brand: draft.brand as unknown as Record<string, unknown>,
      p_display: draft.display as unknown as Record<string, unknown>,
      p_sections: draft.sections as unknown as Record<string, unknown>,
      p_contact_sections: draft.contactSections as unknown as Record<string, unknown>,
      p_template_key: draft.templateKey || null,
      p_pages: pagesPayload,
    });
    setSaving(false);
    if (rpcError) {
      if (!applyServerErrors(rpcError.message)) setError(rpcError.message);
      return;
    }
    setFieldErrors({});
    setInfo('Draft saved. The public site keeps serving the last published version until you publish.');
    if (previewOpen) void loadPreview();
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
      p_note: 'Published from the website builder',
    });
    setPublishing(false);
    if (rpcError) {
      if (!applyServerErrors(rpcError.message)) setError(rpcError.message);
      return;
    }
    setStatus('published');
    setInfo('Website published — it is now live for visitors.');
    if (previewOpen) void loadPreview();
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

  function updateDraft(patch: Partial<BuilderDraft>) {
    setDraft((prev) => ({ ...prev, ...patch }));
  }

  function updateSections(pageKey: PageKey, list: BuilderSection[]) {
    setDraft((prev) => ({ ...prev, sections: { ...prev.sections, [pageKey]: list } }));
  }

  function pickTemplate(key: string) {
    const template = templates.find((t) => t.key === key);
    const config = template?.config ?? {};
    const font = str(config.default_font);
    updateDraft({
      templateKey: key,
      theme: {
        ...draft.theme,
        primary_color: str(config.default_primary) || draft.theme.primary_color,
        accent_color: str(config.default_accent) || draft.theme.accent_color,
        font:
          font && (FONT_PRESETS as readonly { value: string }[]).some((f) => f.value === font)
            ? font
            : draft.theme.font,
      },
    });
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next.template_key;
      return next;
    });
  }

  function toggleFeatured(medicineId: string) {
    const current = draft.display.featured_medicine_ids;
    const next = current.includes(medicineId)
      ? current.filter((id) => id !== medicineId)
      : [...current, medicineId];
    if (next.length > MAX_FEATURED) return;
    updateDraft({ display: { ...draft.display, featured_medicine_ids: next } });
  }

  function fieldError(field: string, base?: string): { error: boolean; helperText: string } {
    const message = fieldErrors[field];
    return { error: Boolean(message), helperText: message ?? base ?? '' };
  }

  const errorCount = Object.keys(fieldErrors).length;
  const verified = verificationStatus === 'verified';
  const suspended = status === 'suspended';
  const selectedViewport = VIEWPORTS.find((v) => v.key === viewport) ?? VIEWPORTS[0];

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress aria-label="Loading website builder" />
      </Box>
    );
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
            Website builder
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Design your public pharmacy site. Drafts are saved separately — the live site only
            changes when you publish.
            {slug && (
              <>
                {' '}
                Public path: <b>/{slug}</b>
              </>
            )}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
          <Chip
            size="small"
            color={status === 'published' ? 'success' : suspended ? 'error' : 'default'}
            variant={status === 'published' ? 'filled' : 'outlined'}
            label={status === 'published' ? 'Live' : suspended ? 'Suspended' : 'Draft'}
          />
          <Button component={RouterLink} to="/owner/website/versions" variant="outlined">
            Version history
          </Button>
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
      {suspended && (
        <Alert severity="error" sx={{ mb: 2 }}>
          This website is suspended — editing and publishing are disabled until an administrator
          reactivates it.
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
      {errorCount > 0 && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {errorCount} field(s) need attention — fix the highlighted inputs before saving.
        </Alert>
      )}

      <Grid container spacing={2} alignItems="flex-start">
        <Grid item xs={12} lg={previewOpen ? 7 : 12}>
          <Card>
            <Tabs
              value={tab}
              onChange={(_event, value: TabKey) => setTab(value)}
              variant="scrollable"
              scrollButtons="auto"
              allowScrollButtonsMobile
              aria-label="Website builder sections"
            >
              {TABS.map((entry) => (
                <Tab key={entry.key} value={entry.key} label={entry.label} />
              ))}
            </Tabs>
            <Divider />

            <CardContent>
              {tab === 'template' && (
                <Stack spacing={2}>
                  <Typography variant="body2" color="text.secondary">
                    Templates set the look of your public site. Picking one applies its default
                    colours and font — you can still change them under Branding.
                  </Typography>
                  <RadioGroup
                    value={draft.templateKey}
                    onChange={(event) => pickTemplate(event.target.value)}
                  >
                    {templates.map((template) => (
                      <FormControlLabel
                        key={template.key}
                        value={template.key}
                        control={<Radio />}
                        label={
                          <Box>
                            <Typography variant="subtitle2">{template.name}</Typography>
                            {template.description && (
                              <Typography variant="body2" color="text.secondary">
                                {template.description}
                              </Typography>
                            )}
                          </Box>
                        }
                      />
                    ))}
                  </RadioGroup>
                  {templates.length === 0 && (
                    <Typography color="text.secondary">
                      No active templates are available yet — contact support.
                    </Typography>
                  )}
                  {fieldErrors.template_key && (
                    <FormHelperText error>{fieldErrors.template_key}</FormHelperText>
                  )}
                </Stack>
              )}

              {tab === 'branding' && (
                <Stack spacing={2}>
                  <Stack direction="row" spacing={3} useFlexGap flexWrap="wrap">
                    <Box>
                      <Button variant="outlined" component="label" disabled={uploading === 'logo'}>
                        {uploading === 'logo'
                          ? 'Uploading…'
                          : draft.brand.logo_url
                            ? 'Replace logo'
                            : 'Upload logo'}
                        <input
                          hidden
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (!file) return;
                            const url = await uploadImage(file, 'logo');
                            if (url) updateDraft({ brand: { ...draft.brand, logo_url: url } });
                          }}
                        />
                      </Button>
                      {draft.brand.logo_url && (
                        <Box
                          component="img"
                          src={draft.brand.logo_url}
                          alt="Logo preview"
                          sx={{
                            width: 64,
                            height: 64,
                            mt: 1,
                            borderRadius: 1,
                            objectFit: 'contain',
                            bgcolor: 'grey.100',
                          }}
                        />
                      )}
                      <FormHelperText>PNG/JPEG/WebP, 5 MB max</FormHelperText>
                    </Box>
                    <Box>
                      <Button
                        variant="outlined"
                        component="label"
                        disabled={uploading === 'favicon'}
                      >
                        {uploading === 'favicon'
                          ? 'Uploading…'
                          : draft.brand.favicon_url
                            ? 'Replace favicon'
                            : 'Upload favicon'}
                        <input
                          hidden
                          type="file"
                          accept="image/png"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (!file) return;
                            const url = await uploadImage(file, 'favicon');
                            if (url) updateDraft({ brand: { ...draft.brand, favicon_url: url } });
                          }}
                        />
                      </Button>
                      {draft.brand.favicon_url && (
                        <Box
                          component="img"
                          src={draft.brand.favicon_url}
                          alt="Favicon preview"
                          sx={{
                            width: 32,
                            height: 32,
                            mt: 1,
                            borderRadius: 0.5,
                            objectFit: 'contain',
                            bgcolor: 'grey.100',
                          }}
                        />
                      )}
                      <FormHelperText>PNG only, 512 KB max</FormHelperText>
                    </Box>
                  </Stack>

                  <Stack direction="row" spacing={2} useFlexGap flexWrap="wrap">
                    <TextField
                      label="Primary colour"
                      type="color"
                      value={draft.theme.primary_color}
                      onChange={(e) =>
                        updateDraft({ theme: { ...draft.theme, primary_color: e.target.value } })
                      }
                      InputLabelProps={{ shrink: true }}
                      sx={{ width: 160 }}
                      {...fieldError('theme.colours')}
                    />
                    <TextField
                      label="Accent colour"
                      type="color"
                      value={draft.theme.accent_color}
                      onChange={(e) =>
                        updateDraft({ theme: { ...draft.theme, accent_color: e.target.value } })
                      }
                      InputLabelProps={{ shrink: true }}
                      sx={{ width: 160 }}
                      {...fieldError('theme.colours')}
                    />
                    <TextField
                      select
                      label="Font"
                      value={draft.theme.font}
                      onChange={(e) =>
                        updateDraft({ theme: { ...draft.theme, font: e.target.value } })
                      }
                      sx={{ minWidth: 200 }}
                      {...fieldError('theme.font')}
                    >
                      {FONT_PRESETS.map((font) => (
                        <MenuItem key={font.value} value={font.value}>
                          {font.label}
                        </MenuItem>
                      ))}
                    </TextField>
                  </Stack>

                  <TextField
                    label="Header tagline"
                    placeholder="Your trusted neighbourhood pharmacy"
                    value={draft.brand.header_tagline}
                    onChange={(e) =>
                      updateDraft({ brand: { ...draft.brand, header_tagline: e.target.value } })
                    }
                    inputProps={{ maxLength: 120 }}
                    {...fieldError(
                      'brand.header_tagline',
                      `${draft.brand.header_tagline.length}/120 characters`,
                    )}
                  />
                  <TextField
                    label="Footer text"
                    multiline
                    minRows={2}
                    value={draft.brand.footer_text}
                    onChange={(e) =>
                      updateDraft({ brand: { ...draft.brand, footer_text: e.target.value } })
                    }
                    {...fieldError(
                      'brand.footer_text',
                      `${draft.brand.footer_text.length}/300 characters`,
                    )}
                  />
                  <Alert severity="info">
                    The compliance disclaimer is always rendered at the bottom of the public site and
                    cannot be toggled off.
                  </Alert>
                </Stack>
              )}

              {tab === 'homepage' && (
                <Stack spacing={2}>
                  <Stack direction="row" spacing={3} useFlexGap flexWrap="wrap">
                    <Box>
                      <Button variant="outlined" component="label" disabled={uploading === 'banner'}>
                        {uploading === 'banner'
                          ? 'Uploading…'
                          : draft.theme.banner_url
                            ? 'Replace banner'
                            : 'Upload banner'}
                        <input
                          hidden
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (!file) return;
                            const url = await uploadImage(file, 'banner');
                            if (url) updateDraft({ theme: { ...draft.theme, banner_url: url } });
                          }}
                        />
                      </Button>
                      {draft.theme.banner_url && (
                        <Box
                          component="img"
                          src={draft.theme.banner_url}
                          alt="Banner preview"
                          sx={{
                            width: 160,
                            height: 64,
                            mt: 1,
                            borderRadius: 1,
                            objectFit: 'cover',
                          }}
                        />
                      )}
                      <FormHelperText>PNG/JPEG/WebP, 5 MB max</FormHelperText>
                    </Box>
                    <TextField
                      label="Banner headline"
                      placeholder="Your trusted neighbourhood pharmacy"
                      value={draft.theme.banner_headline}
                      onChange={(e) =>
                        updateDraft({ theme: { ...draft.theme, banner_headline: e.target.value } })
                      }
                      inputProps={{ maxLength: 120 }}
                      sx={{ flexGrow: 1, minWidth: 260 }}
                      {...fieldError(
                        'theme.banner_headline',
                        `${draft.theme.banner_headline.length}/120 characters`,
                      )}
                    />
                  </Stack>

                  <TextField
                    label="Welcome text"
                    multiline
                    minRows={3}
                    value={draft.pages.home.body}
                    onChange={(e) =>
                      updateDraft({
                        pages: { ...draft.pages, home: { ...draft.pages.home, body: e.target.value } },
                      })
                    }
                    {...fieldError(
                      'pages.home.body',
                      `${draft.pages.home.body.length}/5000 characters — plain text`,
                    )}
                  />

                  <Divider />
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Typography variant="subtitle1">
                      Featured products ({draft.display.featured_medicine_ids.length}/{MAX_FEATURED})
                    </Typography>
                    {fieldErrors['display.featured_medicine_ids'] && (
                      <Typography variant="caption" color="error">
                        {fieldErrors['display.featured_medicine_ids']}
                      </Typography>
                    )}
                  </Stack>
                  {medicines.length === 0 ? (
                    <Typography color="text.secondary">
                      No published medicines yet — publish products from Medicines first.
                    </Typography>
                  ) : (
                    <Box sx={{ maxHeight: 320, overflowY: 'auto', pr: 1 }}>
                      {medicines.map((medicine) => {
                        const checked = draft.display.featured_medicine_ids.includes(medicine.id);
                        const full =
                          !checked && draft.display.featured_medicine_ids.length >= MAX_FEATURED;
                        return (
                          <FormControlLabel
                            key={medicine.id}
                            control={
                              <Checkbox
                                size="small"
                                checked={checked}
                                disabled={full}
                                onChange={() => toggleFeatured(medicine.id)}
                              />
                            }
                            label={
                              <Typography variant="body2">
                                {medicine.name}
                                {medicine.strength ? ` — ${medicine.strength}` : ''}
                                {medicine.brand_generic ? ` · ${medicine.brand_generic}` : ''}
                              </Typography>
                            }
                          />
                        );
                      })}
                    </Box>
                  )}
                </Stack>
              )}

              {tab === 'pages' && (
                <Stack spacing={2}>
                  <Typography variant="body2" color="text.secondary">
                    Plain-text content for each public page. HTML and scripts are never accepted.
                  </Typography>
                  {PAGE_KEYS.map((key) => (
                    <Box key={key}>
                      <Typography variant="subtitle2" gutterBottom>
                        {PAGE_LABELS[key]}
                      </Typography>
                      <Stack direction="row" spacing={2} useFlexGap flexWrap="wrap">
                        <TextField
                          size="small"
                          label="Page title"
                          value={draft.pages[key].title}
                          onChange={(e) =>
                            updateDraft({
                              pages: { ...draft.pages, [key]: { ...draft.pages[key], title: e.target.value } },
                            })
                          }
                          inputProps={{ maxLength: 100 }}
                          sx={{ minWidth: 220 }}
                          {...fieldError(`pages.${key}.title`)}
                        />
                        <TextField
                          size="small"
                          label="Body"
                          multiline
                          minRows={2}
                          value={draft.pages[key].body}
                          onChange={(e) =>
                            updateDraft({
                              pages: { ...draft.pages, [key]: { ...draft.pages[key], body: e.target.value } },
                            })
                          }
                          sx={{ flexGrow: 1, minWidth: 300 }}
                          {...fieldError(
                            `pages.${key}.body`,
                            `${draft.pages[key].body.length}/5000 characters`,
                          )}
                        />
                      </Stack>
                      {PAGE_KEYS.indexOf(key) < PAGE_KEYS.length - 1 && <Divider sx={{ mt: 2 }} />}
                    </Box>
                  ))}
                </Stack>
              )}

              {tab === 'sections' && (
                <Stack spacing={2}>
                  <Typography variant="body2" color="text.secondary">
                    Choose which sections each page shows and in what order. Sort must be a unique
                    integer between 0 and 99 per page.
                  </Typography>
                  {PAGE_KEYS.map((pageKey) => {
                    const list = draft.sections[pageKey] ?? [];
                    const available = SECTION_ALLOWLISTS[pageKey].filter(
                      (key) => !list.some((section) => section.key === key),
                    );
                    return (
                      <Card key={pageKey} variant="outlined">
                        <CardContent>
                          <Stack
                            direction="row"
                            spacing={2}
                            justifyContent="space-between"
                            alignItems="center"
                            useFlexGap
                            flexWrap="wrap"
                            sx={{ mb: list.length > 0 ? 1 : 0 }}
                          >
                            <Typography variant="subtitle2">{PAGE_LABELS[pageKey]}</Typography>
                            <Stack direction="row" spacing={1} alignItems="center">
                              <TextField
                                select
                                size="small"
                                label="Add section"
                                value={addSection[pageKey] ?? ''}
                                onChange={(e) =>
                                  setAddSection((prev) => ({ ...prev, [pageKey]: e.target.value }))
                                }
                                sx={{ minWidth: 190 }}
                              >
                                <MenuItem value="">
                                  <em>None</em>
                                </MenuItem>
                                {available.map((key) => (
                                  <MenuItem key={key} value={key}>
                                    {SECTION_LABELS[key] ?? key}
                                  </MenuItem>
                                ))}
                              </TextField>
                              <Button
                                size="small"
                                variant="outlined"
                                startIcon={<AddIcon />}
                                disabled={!addSection[pageKey]}
                                onClick={() => {
                                  const key = addSection[pageKey];
                                  if (!key) return;
                                  updateSections(pageKey, [
                                    ...list,
                                    { key, enabled: true, sort: list.length },
                                  ]);
                                  setAddSection((prev) => ({ ...prev, [pageKey]: '' }));
                                }}
                              >
                                Add
                              </Button>
                            </Stack>
                          </Stack>

                          {list.length === 0 ? (
                            <Typography variant="body2" color="text.secondary">
                              No custom sections — the page uses its default layout.
                            </Typography>
                          ) : (
                            <Stack spacing={1}>
                              {list.map((section, index) => (
                                <Stack
                                  key={section.key}
                                  direction="row"
                                  spacing={1}
                                  alignItems="center"
                                  useFlexGap
                                  flexWrap="wrap"
                                >
                                  <Typography variant="body2" sx={{ minWidth: 170 }}>
                                    {SECTION_LABELS[section.key] ?? section.key}
                                  </Typography>
                                  <FormControlLabel
                                    control={
                                      <Switch
                                        size="small"
                                        checked={section.enabled}
                                        onChange={(e) => {
                                          const next = list.map((entry, i) =>
                                            i === index ? { ...entry, enabled: e.target.checked } : entry,
                                          );
                                          updateSections(pageKey, next);
                                        }}
                                      />
                                    }
                                    label="Enabled"
                                  />
                                  <TextField
                                    size="small"
                                    type="number"
                                    label="Sort"
                                    value={section.sort}
                                    inputProps={{ min: 0, max: 99 }}
                                    onChange={(e) => {
                                      const raw = Number(e.target.value);
                                      const value = Number.isFinite(raw) ? Math.trunc(raw) : 0;
                                      const next = list.map((entry, i) =>
                                        i === index ? { ...entry, sort: value } : entry,
                                      );
                                      updateSections(pageKey, next);
                                    }}
                                    sx={{ width: 90 }}
                                  />
                                  <IconButton
                                    size="small"
                                    aria-label={`Remove ${section.key} section`}
                                    onClick={() =>
                                      updateSections(
                                        pageKey,
                                        list.filter((_, i) => i !== index),
                                      )
                                    }
                                  >
                                    <DeleteIcon fontSize="small" />
                                  </IconButton>
                                </Stack>
                              ))}
                            </Stack>
                          )}
                          {fieldErrors[`sections.${pageKey}`] && (
                            <FormHelperText error>{fieldErrors[`sections.${pageKey}`]}</FormHelperText>
                          )}
                        </CardContent>
                      </Card>
                    );
                  })}
                </Stack>
              )}

              {tab === 'settings' && (
                <Stack spacing={2}>
                  <Typography variant="h6" fontSize={15}>
                    Catalogue display
                  </Typography>
                  <Stack>
                    <FormControlLabel
                      control={
                        <Switch
                          checked={draft.display.show_images}
                          onChange={(e) =>
                            updateDraft({
                              display: { ...draft.display, show_images: e.target.checked },
                            })
                          }
                        />
                      }
                      label="Show medicine images"
                    />
                    <FormControlLabel
                      control={
                        <Switch
                          checked={draft.display.show_categories}
                          onChange={(e) =>
                            updateDraft({
                              display: { ...draft.display, show_categories: e.target.checked },
                            })
                          }
                        />
                      }
                      label="Show categories"
                    />
                    <FormControlLabel
                      control={
                        <Switch
                          checked={draft.display.show_availability}
                          onChange={(e) =>
                            updateDraft({
                              display: { ...draft.display, show_availability: e.target.checked },
                            })
                          }
                        />
                      }
                      label="Show availability"
                    />
                    <FormControlLabel
                      control={
                        <Switch
                          checked={draft.display.show_stock_quantity}
                          onChange={(e) =>
                            updateDraft({
                              display: { ...draft.display, show_stock_quantity: e.target.checked },
                            })
                          }
                        />
                      }
                      label="Show stock quantity"
                    />
                  </Stack>
                  <Alert severity="info">
                    Batch, MFG and expiry details stay off by default and are controlled per medicine
                    — the builder can hide them site-wide but never force-show them.
                  </Alert>

                  <Divider />
                  <Typography variant="h6" fontSize={15}>
                    Contact details
                  </Typography>
                  <Stack direction="row" spacing={2} useFlexGap flexWrap="wrap">
                    <TextField
                      size="small"
                      label="Phone"
                      placeholder="+91 98765 43210"
                      value={draft.contactSections.phone}
                      onChange={(e) =>
                        updateDraft({
                          contactSections: { ...draft.contactSections, phone: e.target.value },
                        })
                      }
                      sx={{ minWidth: 200 }}
                      {...fieldError('contact.phone')}
                    />
                    <TextField
                      size="small"
                      label="WhatsApp"
                      placeholder="+91 98765 43210"
                      value={draft.contactSections.whatsapp}
                      onChange={(e) =>
                        updateDraft({
                          contactSections: { ...draft.contactSections, whatsapp: e.target.value },
                        })
                      }
                      sx={{ minWidth: 200 }}
                      {...fieldError('contact.whatsapp')}
                    />
                    <TextField
                      size="small"
                      label="Map URL"
                      placeholder="https://maps.google.com/…"
                      value={draft.contactSections.map_url}
                      onChange={(e) =>
                        updateDraft({
                          contactSections: { ...draft.contactSections, map_url: e.target.value },
                        })
                      }
                      sx={{ flexGrow: 1, minWidth: 260 }}
                      {...fieldError('contact.map_url')}
                    />
                  </Stack>
                  <TextField
                    size="small"
                    label="Address"
                    multiline
                    minRows={2}
                    value={draft.contactSections.address}
                    onChange={(e) =>
                      updateDraft({
                        contactSections: { ...draft.contactSections, address: e.target.value },
                      })
                    }
                    {...fieldError(
                      'contact.address',
                      `${draft.contactSections.address.length}/300 characters`,
                    )}
                  />
                  <TextField
                    size="small"
                    label="Opening hours"
                    multiline
                    minRows={2}
                    placeholder="Mon-Sat 9:00-21:00, Sun 10:00-14:00"
                    value={draft.contactSections.hours}
                    onChange={(e) =>
                      updateDraft({
                        contactSections: { ...draft.contactSections, hours: e.target.value },
                      })
                    }
                    {...fieldError(
                      'contact.hours',
                      `${draft.contactSections.hours.length}/500 characters`,
                    )}
                  />
                  <TextField
                    size="small"
                    label="Extra notes"
                    multiline
                    minRows={2}
                    placeholder="Delivery area, emergency number, WhatsApp ordering…"
                    value={draft.contactSections.notes}
                    onChange={(e) =>
                      updateDraft({
                        contactSections: { ...draft.contactSections, notes: e.target.value },
                      })
                    }
                    {...fieldError(
                      'contact.notes',
                      `${draft.contactSections.notes.length}/1000 characters`,
                    )}
                  />

                  <Divider />
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Typography variant="h6" fontSize={15}>
                      Social links ({draft.contactSections.socials.length}/{MAX_SOCIALS})
                    </Typography>
                    <Button
                      size="small"
                      startIcon={<AddIcon />}
                      disabled={draft.contactSections.socials.length >= MAX_SOCIALS}
                      onClick={() =>
                        updateDraft({
                          contactSections: {
                            ...draft.contactSections,
                            socials: [
                              ...draft.contactSections.socials,
                              { platform: 'instagram', url: '' },
                            ],
                          },
                        })
                      }
                    >
                      Add link
                    </Button>
                  </Stack>
                  {fieldErrors['contact.socials'] && (
                    <FormHelperText error>{fieldErrors['contact.socials']}</FormHelperText>
                  )}
                  <Stack spacing={1}>
                    {draft.contactSections.socials.map((social, index) => (
                      <Stack key={index} direction="row" spacing={1} alignItems="center">
                        <TextField
                          select
                          size="small"
                          label="Platform"
                          value={social.platform}
                          onChange={(e) => {
                            const socials = draft.contactSections.socials.map((entry, i) =>
                              i === index ? { ...entry, platform: e.target.value } : entry,
                            );
                            updateDraft({
                              contactSections: { ...draft.contactSections, socials },
                            });
                          }}
                          sx={{ minWidth: 160 }}
                        >
                          {SOCIAL_PLATFORMS.map((platform) => (
                            <MenuItem key={platform} value={platform}>
                              {SOCIAL_PLATFORM_LABELS[platform]}
                            </MenuItem>
                          ))}
                        </TextField>
                        <TextField
                          size="small"
                          label="URL"
                          placeholder="https://…"
                          value={social.url}
                          onChange={(e) => {
                            const socials = draft.contactSections.socials.map((entry, i) =>
                              i === index ? { ...entry, url: e.target.value } : entry,
                            );
                            updateDraft({
                              contactSections: { ...draft.contactSections, socials },
                            });
                          }}
                          sx={{ flexGrow: 1, minWidth: 220 }}
                        />
                        <IconButton
                          size="small"
                          aria-label="Remove social link"
                          onClick={() => {
                            const socials = draft.contactSections.socials.filter(
                              (_, i) => i !== index,
                            );
                            updateDraft({
                              contactSections: { ...draft.contactSections, socials },
                            });
                          }}
                        >
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </Stack>
                    ))}
                    {draft.contactSections.socials.length === 0 && (
                      <Typography variant="body2" color="text.secondary">
                        No social links yet.
                      </Typography>
                    )}
                  </Stack>
                </Stack>
              )}
            </CardContent>
          </Card>

          <Stack direction="row" spacing={2} useFlexGap flexWrap="wrap" sx={{ mt: 2 }}>
            <Button variant="contained" disabled={saving || suspended} onClick={() => void save()}>
              {saving ? 'Saving…' : 'Save draft'}
            </Button>
            {status !== 'published' ? (
              <Button
                variant="contained"
                color="success"
                disabled={publishing || !verified || suspended}
                onClick={() => void publish()}
                title={verified ? undefined : 'Publishing requires a verified pharmacy'}
              >
                {publishing ? 'Publishing…' : 'Publish website'}
              </Button>
            ) : (
              <Button
                variant="outlined"
                color="warning"
                disabled={unpublishing || suspended}
                onClick={() => void unpublish()}
              >
                {unpublishing ? 'Unpublishing…' : 'Unpublish (return to draft)'}
              </Button>
            )}
            <Button variant="outlined" onClick={togglePreview}>
              {previewOpen ? 'Hide preview' : 'Show preview'}
            </Button>
          </Stack>
        </Grid>

        {previewOpen && (
          <Grid item xs={12} lg={5}>
            <Card>
              <CardContent>
                <Stack
                  direction="row"
                  justifyContent="space-between"
                  alignItems="center"
                  spacing={1}
                  sx={{ mb: 1 }}
                  useFlexGap
                  flexWrap="wrap"
                >
                  <Typography variant="subtitle1" fontWeight={700}>
                    Live preview
                  </Typography>
                  <Stack direction="row" spacing={0.5}>
                    {VIEWPORTS.map((vp) => (
                      <Button
                        key={vp.key}
                        size="small"
                        variant={viewport === vp.key ? 'contained' : 'outlined'}
                        onClick={() => setViewport(vp.key)}
                      >
                        {vp.label}
                      </Button>
                    ))}
                  </Stack>
                </Stack>
                <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1 }}>
                  Renders the saved draft at {selectedViewport.width}px — preview only, never affects
                  the published output.
                </Typography>
                {previewLoading && !previewPayload ? (
                  <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
                    <CircularProgress aria-label="Loading preview" />
                  </Box>
                ) : previewPayload ? (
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
                        width: selectedViewport.width,
                        mx: 'auto',
                        p: 1,
                        bgcolor: 'background.paper',
                        minHeight: 420,
                      }}
                    >
                      <WebsiteDraftView payload={previewPayload} />
                    </Box>
                  </Box>
                ) : (
                  <Typography color="text.secondary">Preview unavailable.</Typography>
                )}
                <Button
                  size="small"
                  sx={{ mt: 1 }}
                  disabled={previewLoading}
                  onClick={() => void loadPreview()}
                >
                  {previewLoading ? 'Refreshing…' : 'Refresh preview'}
                </Button>
              </CardContent>
            </Card>
          </Grid>
        )}
      </Grid>
    </Box>
  );
}
