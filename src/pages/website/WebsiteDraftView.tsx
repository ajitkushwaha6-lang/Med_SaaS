import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

export interface PreviewPayload {
  pharmacy: {
    id: string;
    name: string;
    slug: string;
    pharmacy_type: string;
    verification_status: string;
  } | null;
  settings: {
    status: string;
    theme: Record<string, unknown> | null;
    brand?: Record<string, unknown> | null;
    display?: Record<string, unknown> | null;
    contact_sections: Record<string, unknown> | null;
    published_at: string | null;
  } | null;
  pages: Record<string, Record<string, unknown> | null>;
  profile: Record<string, unknown> | null;
  pharmacists: Record<string, unknown>[];
  licences: Record<string, unknown>[];
  categories: { id: string; name: string }[];
  medicines: {
    medicine: Record<string, unknown>;
    stock: Record<string, unknown> | null;
    batches: Record<string, unknown>[];
  }[];
}

const PAGE_SECTIONS: { key: string; label: string }[] = [
  { key: 'home', label: 'Home' },
  { key: 'medicines', label: 'Medicines' },
  { key: 'about', label: 'About Us' },
  { key: 'pharmacist', label: 'Pharmacist' },
  { key: 'licence', label: 'Licence & Details' },
  { key: 'contact', label: 'Contact Us' },
];

function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

function stockLabel(medicine: Record<string, unknown>, stock: Record<string, unknown> | null) {
  if (medicine.stock_mode === 'quantity') {
    const qty = typeof stock?.quantity === 'number' ? stock.quantity : null;
    if (qty === null) return { label: 'Availability unknown', color: 'default' as const };
    return qty > 0
      ? { label: `In stock (${qty})`, color: 'success' as const }
      : { label: 'Out of stock', color: 'error' as const };
  }
  return stock?.available
    ? { label: 'Available', color: 'success' as const }
    : { label: 'Out of stock', color: 'error' as const };
}

/**
 * Renders the public-safe draft payload returned by load_preview_payload().
 * Used by the owner's O9 preview and the anonymous /preview/:token page.
 */
export function WebsiteDraftView({
  payload,
  draft = true,
}: {
  payload: PreviewPayload;
  /** true = banner says "draft preview"; false = rendered from a share link. */
  draft?: boolean;
}) {
  const pharmacy = payload.pharmacy;
  const theme = payload.settings?.theme ?? {};
  const contactSections = payload.settings?.contact_sections ?? {};
  const profile = payload.profile ?? {};
  const primaryColor = str(theme.primary_color) ?? '#1565c0';
  const bannerHeadline = str(theme.banner_headline);
  // logo lives under brand (migration 10); older drafts kept it in theme
  const logoUrl = str(payload.settings?.brand?.logo_url) ?? str(theme.logo_url);
  const bannerUrl = str(theme.banner_url);

  const address = profile.public_address === false ? null : str(profile.address_line);
  const phone = profile.public_phone === false ? null : str(profile.phone);
  const whatsapp = profile.public_whatsapp === false ? null : str(profile.whatsapp);
  const mapLink = profile.public_map === false ? null : str(profile.map_link);
  const hours = Array.isArray(profile.hours) ? (profile.hours as string[]) : [];
  const about = profile.public_about === false ? null : str(profile.about);

  const sectionTitle = (key: string) =>
    str(payload.pages?.[key]?.title) ?? PAGE_SECTIONS.find((p) => p.key === key)?.label ?? key;

  const sectionBody = (key: string) => str(payload.pages?.[key]?.body);

  const publicPharmacists = payload.pharmacists.filter((p) => p.public_display === true);

  const licenceRows = payload.licences.map((licence) => {
    const visibility =
      licence.public_field_visibility && typeof licence.public_field_visibility === 'object'
        ? (licence.public_field_visibility as Record<string, boolean>)
        : {};
    const fields: { label: string; value: string }[] = [];
    if (visibility.licence_no) {
      const v = str(licence.licence_no);
      if (v) fields.push({ label: 'Licence number', value: v });
    }
    if (visibility.licence_type) {
      const v = str(licence.licence_type);
      if (v) fields.push({ label: 'Type', value: v });
    }
    if (visibility.issued_by) {
      const v = str(licence.issued_by);
      if (v) fields.push({ label: 'Issued by', value: v });
    }
    if (visibility.issue_date) {
      const v = str(licence.issue_date);
      if (v) fields.push({ label: 'Issue date', value: v });
    }
    if (visibility.expiry_date) {
      const v = str(licence.expiry_date);
      if (v) fields.push({ label: 'Expiry date', value: v });
    }
    if (visibility.state) {
      const v = str(licence.state);
      if (v) fields.push({ label: 'State', value: v });
    }
    return fields;
  });

  return (
    <Box>
      <Alert severity="info" icon={false} sx={{ mb: 2 }}>
        {draft
          ? 'Draft preview — this content is not public yet and the link expires in 24 hours.'
          : 'Preview link — content is a draft snapshot and expires 24 hours after generation.'}
      </Alert>

      <Box
        sx={{
          bgcolor: 'grey.50',
          border: 1,
          borderColor: 'divider',
          borderRadius: 2,
          overflow: 'hidden',
        }}
      >
        {/* Hero */}
        <Box
          sx={{
            bgcolor: primaryColor,
            color: 'primary.contrastText',
            p: { xs: 3, md: 5 },
            backgroundImage: bannerUrl ? `url(${bannerUrl})` : undefined,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        >
          <Stack direction="row" spacing={2} alignItems="center" useFlexGap flexWrap="wrap">
            {logoUrl && (
              <Box
                component="img"
                src={logoUrl}
                alt={`${pharmacy?.name ?? 'Pharmacy'} logo`}
                sx={{ width: 56, height: 56, borderRadius: 2, bgcolor: 'white', objectFit: 'contain' }}
              />
            )}
            <Box>
              <Typography variant="h4" fontWeight={700}>
                {pharmacy?.name ?? 'Pharmacy'}
              </Typography>
              <Typography variant="body2" sx={{ opacity: 0.9 }}>
                {bannerHeadline ?? 'Your trusted pharmacy'}
              </Typography>
            </Box>
          </Stack>
        </Box>

        <Stack spacing={3} sx={{ p: { xs: 2, md: 4 } }}>
          {/* Home / intro */}
          <Card variant="outlined">
            <CardContent>
              <Typography variant="h6" gutterBottom color={primaryColor}>
                {sectionTitle('home')}
              </Typography>
              <Typography variant="body2" color="text.secondary" whiteSpace="pre-line">
                {sectionBody('home') ?? 'Welcome! Add an intro on the Website page in your dashboard.'}
              </Typography>
              <Divider sx={{ my: 2 }} />
              <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                {address && <Chip size="small" label={`📍 ${address}`} />}
                {phone && <Chip size="small" label={`☎ ${phone}`} />}
                {hours.length > 0 && <Chip size="small" label={`🕒 ${hours.join(' · ')}`} />}
              </Stack>
            </CardContent>
          </Card>

          {/* Medicines */}
          <Card variant="outlined">
            <CardContent>
              <Typography variant="h6" gutterBottom color={primaryColor}>
                {sectionTitle('medicines')}
              </Typography>
              <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 2 }}>
                {sectionBody('medicines') ??
                  'Availability is indicative and maintained by the pharmacy owner — not a medical recommendation.'}
              </Typography>
              {payload.medicines.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  No medicines published yet.
                </Typography>
              ) : (
                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: 'repeat(3, 1fr)' },
                    gap: 2,
                  }}
                >
                  {payload.medicines.map(({ medicine, stock, batches }) => {
                    const stockInfo = stockLabel(medicine, stock);
                    const categoryName = payload.categories.find((c) => c.id === medicine.category_id)
                      ?.name;
                    const showBatch =
                      medicine.show_batch === true ||
                      medicine.show_mfg === true ||
                      medicine.show_expiry === true;
                    return (
                      <Card key={String(medicine.id)} variant="outlined">
                        <CardContent>
                          <Stack direction="row" spacing={1} justifyContent="space-between" alignItems="flex-start">
                            <Typography variant="subtitle1" fontWeight={600}>
                              {String(medicine.name)}
                            </Typography>
                            <Chip size="small" color={stockInfo.color} label={stockInfo.label} />
                          </Stack>
                          <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
                            {[
                              str(medicine.strength),
                              str(medicine.dosage_form),
                              categoryName,
                              str(medicine.manufacturer),
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </Typography>
                          {medicine.status !== 'published' && (
                            <Chip
                              size="small"
                              sx={{ mt: 1 }}
                              color="warning"
                              variant="outlined"
                              label={`Draft (${String(medicine.status)})`}
                            />
                          )}
                          {showBatch && batches.length > 0 && (
                            <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>
                              {batches
                                .map((batch) => {
                                  const parts: string[] = [];
                                  if (medicine.show_batch === true && str(batch.batch_no))
                                    parts.push(`Batch ${String(batch.batch_no)}`);
                                  if (medicine.show_mfg === true && str(batch.mfg_date))
                                    parts.push(`MFG ${String(batch.mfg_date)}`);
                                  if (medicine.show_expiry === true && str(batch.expiry_date))
                                    parts.push(`Exp ${String(batch.expiry_date)}`);
                                  return parts.join(' · ');
                                })
                                .filter(Boolean)
                                .join(' | ')}
                            </Typography>
                          )}
                        </CardContent>
                      </Card>
                    );
                  })}
                </Box>
              )}
            </CardContent>
          </Card>

          {/* About */}
          <Card variant="outlined">
            <CardContent>
              <Typography variant="h6" gutterBottom color={primaryColor}>
                {sectionTitle('about')}
              </Typography>
              <Typography variant="body2" color="text.secondary" whiteSpace="pre-line">
                {sectionBody('about') ?? about ?? 'No about content yet.'}
              </Typography>
            </CardContent>
          </Card>

          {/* Pharmacist */}
          {publicPharmacists.length > 0 && (
            <Card variant="outlined">
              <CardContent>
                <Typography variant="h6" gutterBottom color={primaryColor}>
                  {sectionTitle('pharmacist')}
                </Typography>
                <Stack spacing={1}>
                  {publicPharmacists.map((person) => (
                    <Box key={String(person.id)}>
                      <Typography variant="subtitle2">{String(person.name)}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        {[str(person.qualification), str(person.registration_no)]
                          .filter(Boolean)
                          .join(' · ')}
                      </Typography>
                    </Box>
                  ))}
                </Stack>
              </CardContent>
            </Card>
          )}

          {/* Licence */}
          <Card variant="outlined">
            <CardContent>
              <Typography variant="h6" gutterBottom color={primaryColor}>
                {sectionTitle('licence')}
              </Typography>
              {licenceRows.every((fields) => fields.length === 0) ? (
                <Typography variant="body2" color="text.secondary">
                  No public licence details shared. Uploaded documents are never shown here.
                </Typography>
              ) : (
                <Stack spacing={1}>
                  {licenceRows.map((fields, index) => (
                    <Box key={index}>
                      {fields.map((field) => (
                        <Typography key={field.label} variant="body2">
                          <b>{field.label}:</b> {field.value}
                        </Typography>
                      ))}
                      {index < licenceRows.length - 1 && <Divider sx={{ mt: 1 }} />}
                    </Box>
                  ))}
                </Stack>
              )}
              <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>
                Licence details are informational only — no government approval is implied.
              </Typography>
            </CardContent>
          </Card>

          {/* Contact */}
          <Card variant="outlined">
            <CardContent>
              <Typography variant="h6" gutterBottom color={primaryColor}>
                {sectionTitle('contact')}
              </Typography>
              <Stack spacing={0.5}>
                {address && (
                  <Typography variant="body2">
                    <b>Address:</b> {address}
                    {str(profile.city) ? `, ${String(profile.city)}` : ''}
                    {str(profile.state) ? `, ${String(profile.state)}` : ''}
                    {str(profile.pincode) ? ` — ${String(profile.pincode)}` : ''}
                  </Typography>
                )}
                {phone && (
                  <Typography variant="body2">
                    <b>Phone:</b> {phone}
                  </Typography>
                )}
                {whatsapp && (
                  <Typography variant="body2">
                    <b>WhatsApp:</b> {whatsapp}
                  </Typography>
                )}
                {hours.length > 0 && (
                  <Typography variant="body2">
                    <b>Hours:</b> {hours.join(' · ')}
                  </Typography>
                )}
                {mapLink && (
                  <Typography variant="body2">
                    <b>Map:</b>{' '}
                    <a href={mapLink} target="_blank" rel="noreferrer">
                      {mapLink}
                    </a>
                  </Typography>
                )}
                {!address && !phone && !whatsapp && hours.length === 0 && !mapLink && (
                  <Typography variant="body2" color="text.secondary">
                    No public contact details shared.
                  </Typography>
                )}
                {Object.keys(contactSections).length > 0 && (
                  <Typography variant="caption" color="text.secondary" sx={{ mt: 1 }}>
                    {Object.values(contactSections)
                      .filter((v) => typeof v === 'string' && v.length > 0)
                      .join(' · ')}
                  </Typography>
                )}
              </Stack>
            </CardContent>
          </Card>

          <Typography variant="caption" color="text.secondary" textAlign="center">
            Availability is indicative and owner-maintained. Not a substitute for professional medical
            advice.
          </Typography>
        </Stack>
      </Box>
    </Box>
  );
}
