import { useEffect, useState, type ChangeEvent } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Stepper from '@mui/material/Stepper';
import Step from '@mui/material/Step';
import StepLabel from '@mui/material/StepLabel';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useNavigate } from 'react-router-dom';
import { useRefreshSession } from '../auth/authRefresh';
import { useSession } from '../auth/sessionContext';
import { getSupabase } from '../lib/supabase';

const STEPS = ['Pharmacy', 'Licence & pharmacist', 'Documents', 'Review'];
const DOC_MAX_BYTES = 10 * 1024 * 1024;
const DOC_MIME = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

interface UploadedDoc {
  kind: 'licence' | 'pharmacist_id';
  storagePath: string;
  mimeType: string | null;
  sizeBytes: number;
  originalName: string;
}

export function OnboardingPage() {
  const session = useSession();
  const refresh = useRefreshSession();
  const navigate = useNavigate();

  const [step, setStep] = useState(0);
  const [pharmacyId, setPharmacyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Step 1 — pharmacy basics
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [pharmacyType, setPharmacyType] = useState('retail');

  // Step 2 — licence, pharmacist, contact
  const [licenceNo, setLicenceNo] = useState('');
  const [licenceType, setLicenceType] = useState('');
  const [issuedBy, setIssuedBy] = useState('');
  const [issueDate, setIssueDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [licState, setLicState] = useState('');
  const [pharmacistName, setPharmacistName] = useState('');
  const [qualification, setQualification] = useState('');
  const [registrationNo, setRegistrationNo] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [city, setCity] = useState('');
  const [pincode, setPincode] = useState('');
  const [phone, setPhone] = useState('');

  // Step 3 — documents
  const [licenceFile, setLicenceFile] = useState<File | null>(null);
  const [idFile, setIdFile] = useState<File | null>(null);
  const [uploaded, setUploaded] = useState<UploadedDoc[]>([]);

  useEffect(() => {
    // Reload with an existing membership (page refresh after creation) → dashboard.
    if (session.role === 'owner' && pharmacyId === null) {
      navigate('/owner', { replace: true });
    }
  }, [session.role, pharmacyId, navigate]);

  function handleNameChange(value: string) {
    setName(value);
    if (!slugTouched) setSlug(slugify(value));
  }

  async function createPharmacy() {
    const trimmedName = name.trim();
    if (trimmedName.length < 2 || trimmedName.length > 200) {
      setError('Pharmacy name must be 2-200 characters.');
      return;
    }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      setError('Slug may contain lowercase letters, digits and single hyphens only.');
      return;
    }
    const supabase = getSupabase();
    if (!supabase) return setError('Authentication is not configured.');

    setBusy(true);
    setError(null);
    try {
      const { data, error: rpcError } = await supabase.rpc('create_pharmacy_with_owner', {
        p_name: trimmedName,
        p_slug: slug,
        p_pharmacy_type: pharmacyType,
        p_display_name: session.displayName ?? '',
      });
      if (rpcError) {
        setError(
          rpcError.message.includes('slug already taken')
            ? 'That slug is already taken — pick another.'
            : rpcError.message,
        );
        return;
      }
      setPharmacyId(data as string);
      setStep(1);
    } finally {
      setBusy(false);
    }
  }

  async function saveDetails() {
    if (licenceNo.trim().length < 1 || licenceNo.trim().length > 100) {
      setError('Licence number is required (1-100 characters).');
      return;
    }
    if (pharmacistName.trim().length < 2) {
      setError('Pharmacist name is required (2+ characters).');
      return;
    }
    if (pincode !== '' && !/^[0-9]{6}$/.test(pincode)) {
      setError('Pincode must be 6 digits.');
      return;
    }
    if (issueDate !== '' && expiryDate !== '' && expiryDate < issueDate) {
      setError('Expiry date cannot be before issue date.');
      return;
    }
    const supabase = getSupabase();
    if (!supabase || !pharmacyId) return;

    setBusy(true);
    setError(null);
    try {
      const licencePayload: Record<string, unknown> = {
        pharmacy_id: pharmacyId,
        licence_no: licenceNo.trim(),
        licence_type: licenceType.trim() || null,
        issued_by: issuedBy.trim() || null,
        issue_date: issueDate || null,
        expiry_date: expiryDate || null,
        state: licState.trim() || null,
      };
      const { error: licError } = await supabase.from('pharmacy_licenses').insert(licencePayload);
      if (licError) {
        setError(licError.message);
        return;
      }

      const { error: pharmError } = await supabase.from('pharmacists').insert({
        pharmacy_id: pharmacyId,
        name: pharmacistName.trim(),
        qualification: qualification.trim() || null,
        registration_no: registrationNo.trim() || null,
      });
      if (pharmError) {
        setError(pharmError.message);
        return;
      }

      if (addressLine.trim() !== '' || city.trim() !== '' || phone.trim() !== '') {
        const { data: existingProfile } = await supabase
          .from('pharmacy_profiles')
          .select('pharmacy_id')
          .eq('pharmacy_id', pharmacyId)
          .maybeSingle();
        const profilePayload = {
          address_line: addressLine.trim() || null,
          city: city.trim() || null,
          pincode: pincode || null,
          phone: phone.trim() || null,
        };
        const profileError = existingProfile
          ? (
              await supabase
                .from('pharmacy_profiles')
                .update(profilePayload)
                .eq('pharmacy_id', pharmacyId)
            ).error
          : (
              await supabase
                .from('pharmacy_profiles')
                .insert({ pharmacy_id: pharmacyId, ...profilePayload })
            ).error;
        if (profileError) {
          setError(profileError.message);
          return;
        }
      }

      setStep(2);
    } finally {
      setBusy(false);
    }
  }

  async function uploadFile(file: File, kind: 'licence' | 'pharmacist_id'): Promise<string | null> {
    const supabase = getSupabase();
    if (!supabase || !pharmacyId) return 'Missing pharmacy id.';
    if (!DOC_MIME.includes(file.type)) {
      return `Unsupported file type for ${file.name} (PDF, PNG, JPEG or WebP only).`;
    }
    if (file.size > DOC_MAX_BYTES) {
      return `${file.name} is larger than 10 MB.`;
    }
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `${pharmacyId}/${kind}-${Date.now()}-${safeName}`;

    const { error: uploadError } = await supabase.storage
      .from('pharmacy-documents')
      .upload(storagePath, file, { contentType: file.type || undefined, upsert: false });
    if (uploadError) return uploadError.message;

    const { error: rowError } = await supabase.from('pharmacy_documents').insert({
      pharmacy_id: pharmacyId,
      kind,
      storage_path: storagePath,
      mime_type: file.type || null,
      size_bytes: file.size,
      original_name: file.name,
    });
    if (rowError) return rowError.message;

    setUploaded((prev) => [
      ...prev,
      { kind, storagePath, mimeType: file.type || null, sizeBytes: file.size, originalName: file.name },
    ]);
    return null;
  }

  async function uploadDocuments() {
    if (!licenceFile && uploaded.length === 0) {
      setError('Upload at least one licence document — admins cannot verify without evidence.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (licenceFile) {
        const licenceUploadError = await uploadFile(licenceFile, 'licence');
        if (licenceUploadError) {
          setError(licenceUploadError);
          return;
        }
        setLicenceFile(null);
      }
      if (idFile) {
        const idUploadError = await uploadFile(idFile, 'pharmacist_id');
        if (idUploadError) {
          setError(idUploadError);
          return;
        }
        setIdFile(null);
      }
      setStep(3);
    } finally {
      setBusy(false);
    }
  }

  async function finish() {
    setBusy(true);
    setError(null);
    try {
      await refresh();
      navigate('/owner', { replace: true });
    } finally {
      setBusy(false);
    }
  }

  function onFilePicked(
    setter: (file: File | null) => void,
  ) {
    return (event: ChangeEvent<HTMLInputElement>) => {
      setter(event.target.files?.[0] ?? null);
    };
  }

  return (
    <Box sx={{ maxWidth: 760, mx: 'auto', px: 2, py: 5 }}>
      <Typography variant="h4" fontWeight={700} gutterBottom>
        Set up your pharmacy
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        Four short steps — you can sign out and continue later; your account keeps its place.
      </Typography>

      <Stepper activeStep={step} sx={{ mb: 4 }}>
        {STEPS.map((label) => (
          <Step key={label}>
            <StepLabel>{label}</StepLabel>
          </Step>
        ))}
      </Stepper>

      <Card>
        <CardContent>
          <Stack spacing={2}>
            {error && <Alert severity="error">{error}</Alert>}

            {step === 0 && (
              <>
                <TextField
                  label="Pharmacy name"
                  required
                  fullWidth
                  size="small"
                  value={name}
                  onChange={(e) => handleNameChange(e.target.value)}
                />
                <TextField
                  label="Website slug"
                  required
                  fullWidth
                  size="small"
                  helperText={`Public URL: /${slug || 'your-pharmacy'} — lowercase letters, digits, hyphens`}
                  value={slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setSlug(e.target.value);
                  }}
                />
                <TextField
                  label="Pharmacy type"
                  select
                  fullWidth
                  size="small"
                  SelectProps={{ native: true }}
                  value={pharmacyType}
                  onChange={(e) => setPharmacyType(e.target.value)}
                >
                  <option value="retail">Retail</option>
                  <option value="hospital">Hospital</option>
                  <option value="clinic">Clinic</option>
                  <option value="other">Other</option>
                </TextField>
                <Button variant="contained" disabled={busy} onClick={() => void createPharmacy()}>
                  {busy ? 'Creating…' : 'Continue'}
                </Button>
              </>
            )}

            {step === 1 && (
              <>
                <Typography variant="subtitle2">Licence details</Typography>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                  <TextField
                    label="Licence number"
                    required
                    fullWidth
                    size="small"
                    value={licenceNo}
                    onChange={(e) => setLicenceNo(e.target.value)}
                  />
                  <TextField
                    label="Licence type"
                    fullWidth
                    size="small"
                    value={licenceType}
                    onChange={(e) => setLicenceType(e.target.value)}
                  />
                </Stack>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                  <TextField
                    label="Issued by"
                    fullWidth
                    size="small"
                    value={issuedBy}
                    onChange={(e) => setIssuedBy(e.target.value)}
                  />
                  <TextField
                    label="State"
                    fullWidth
                    size="small"
                    value={licState}
                    onChange={(e) => setLicState(e.target.value)}
                  />
                </Stack>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                  <TextField
                    label="Issue date"
                    type="date"
                    fullWidth
                    size="small"
                    InputLabelProps={{ shrink: true }}
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                  />
                  <TextField
                    label="Expiry date"
                    type="date"
                    fullWidth
                    size="small"
                    InputLabelProps={{ shrink: true }}
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                  />
                </Stack>

                <Typography variant="subtitle2" sx={{ pt: 1 }}>
                  Pharmacist
                </Typography>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                  <TextField
                    label="Pharmacist name"
                    required
                    fullWidth
                    size="small"
                    value={pharmacistName}
                    onChange={(e) => setPharmacistName(e.target.value)}
                  />
                  <TextField
                    label="Qualification"
                    fullWidth
                    size="small"
                    value={qualification}
                    onChange={(e) => setQualification(e.target.value)}
                  />
                </Stack>
                <TextField
                  label="Registration number"
                  fullWidth
                  size="small"
                  value={registrationNo}
                  onChange={(e) => setRegistrationNo(e.target.value)}
                />

                <Typography variant="subtitle2" sx={{ pt: 1 }}>
                  Contact (optional)
                </Typography>
                <TextField
                  label="Address"
                  fullWidth
                  size="small"
                  value={addressLine}
                  onChange={(e) => setAddressLine(e.target.value)}
                />
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                  <TextField
                    label="City"
                    fullWidth
                    size="small"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                  />
                  <TextField
                    label="Pincode"
                    fullWidth
                    size="small"
                    inputProps={{ inputMode: 'numeric', maxLength: 6 }}
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value)}
                  />
                  <TextField
                    label="Phone"
                    fullWidth
                    size="small"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </Stack>

                <Stack direction="row" spacing={1}>
                  {/* No Back: the pharmacy is already created; slug is editable later (O2). */}
                  <Button variant="contained" disabled={busy} onClick={() => void saveDetails()}>
                    {busy ? 'Saving…' : 'Continue'}
                  </Button>
                </Stack>
              </>
            )}

            {step === 2 && (
              <>
                <Alert severity="info">
                  Upload your licence document (required for admin verification) and optionally the
                  pharmacist ID. Files stay private in storage.
                </Alert>
                <TextField
                  type="file"
                  label="Licence document (PDF/PNG/JPEG, max 10 MB)"
                  fullWidth
                  size="small"
                  InputLabelProps={{ shrink: true }}
                  inputProps={{ accept: DOC_MIME.join(',') }}
                  onChange={onFilePicked(setLicenceFile)}
                />
                <TextField
                  type="file"
                  label="Pharmacist ID (optional)"
                  fullWidth
                  size="small"
                  InputLabelProps={{ shrink: true }}
                  inputProps={{ accept: DOC_MIME.join(',') }}
                  onChange={onFilePicked(setIdFile)}
                />
                {uploaded.length > 0 && (
                  <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                    {uploaded.map((doc) => (
                      <Chip
                        key={doc.storagePath}
                        label={`${doc.kind === 'licence' ? 'Licence' : 'ID'}: ${doc.originalName}`}
                        color="success"
                        variant="outlined"
                      />
                    ))}
                  </Stack>
                )}
                <Stack direction="row" spacing={1}>
                  <Button variant="outlined" onClick={() => setStep(1)} disabled={busy}>
                    Back
                  </Button>
                  <Button variant="contained" disabled={busy} onClick={() => void uploadDocuments()}>
                    {busy ? 'Uploading…' : 'Continue'}
                  </Button>
                </Stack>
              </>
            )}

            {step === 3 && (
              <>
                <Alert severity="success">
                  <strong>{name}</strong> is created and submitted for verification. Our team will
                  review your documents — you will see the status on your dashboard.
                </Alert>
                <Stack spacing={0.5}>
                  <Typography variant="body2">Slug: {slug}</Typography>
                  <Typography variant="body2">Type: {pharmacyType}</Typography>
                  <Typography variant="body2">Licence: {licenceNo}</Typography>
                  <Typography variant="body2">Pharmacist: {pharmacistName}</Typography>
                  <Typography variant="body2">
                    Documents uploaded: {uploaded.length || (licenceFile ? 1 : 0)}
                  </Typography>
                </Stack>
                <Stack direction="row" spacing={1}>
                  <Button variant="outlined" onClick={() => setStep(2)} disabled={busy}>
                    Back
                  </Button>
                  <Button variant="contained" disabled={busy} onClick={() => void finish()}>
                    {busy ? 'Finishing…' : 'Go to dashboard'}
                  </Button>
                </Stack>
              </>
            )}
          </Stack>
        </CardContent>
      </Card>
    </Box>
  );
}
