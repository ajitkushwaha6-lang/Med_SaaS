import { useCallback, useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import CircularProgress from '@mui/material/CircularProgress';
import FormControlLabel from '@mui/material/FormControlLabel';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useSession } from '../../auth/sessionContext';
import { getSupabase } from '../../lib/supabase';

interface PharmacyRow {
  id: string;
  name: string;
  slug: string;
  pharmacy_type: string;
}

interface ProfileRow {
  pharmacy_id: string;
  logo_path: string | null;
  address_line: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  phone: string | null;
  whatsapp: string | null;
  hours: string[];
  map_link: string | null;
  about: string | null;
  public_address: boolean;
  public_phone: boolean;
  public_whatsapp: boolean;
  public_hours: boolean;
  public_map: boolean;
  public_about: boolean;
}

interface FormState {
  name: string;
  pharmacy_type: string;
  address_line: string;
  city: string;
  state: string;
  pincode: string;
  phone: string;
  whatsapp: string;
  hours_text: string;
  map_link: string;
  about: string;
}

const EMPTY_FORM: FormState = {
  name: '',
  pharmacy_type: 'retail',
  address_line: '',
  city: '',
  state: '',
  pincode: '',
  phone: '',
  whatsapp: '',
  hours_text: '',
  map_link: '',
  about: '',
};

export function ProfilePage() {
  const session = useSession();
  const pharmacyId = session.pharmacyId;

  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [publicFlags, setPublicFlags] = useState({
    public_address: true,
    public_phone: true,
    public_whatsapp: true,
    public_hours: true,
    public_map: true,
    public_about: true,
  });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof FormState, string>>>({});

  const setField = (key: keyof FormState, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const load = useCallback(async () => {
    if (!pharmacyId) return;
    const supabase = getSupabase();
    if (!supabase) {
      setLoading(false);
      return;
    }
    try {
      const [pharmRes, profRes] = await Promise.all([
        supabase
          .from('pharmacies')
          .select('id, name, slug, pharmacy_type')
          .eq('id', pharmacyId)
          .maybeSingle(),
        supabase
          .from('pharmacy_profiles')
          .select('*')
          .eq('pharmacy_id', pharmacyId)
          .maybeSingle(),
      ]);
      if (pharmRes.error) throw new Error(pharmRes.error.message);
      if (profRes.error) throw new Error(profRes.error.message);

      const pharmacy = pharmRes.data as PharmacyRow | null;
      const prof = profRes.data as ProfileRow | null;
      if (pharmacy) {
        setForm({
          ...EMPTY_FORM,
          name: pharmacy.name,
          pharmacy_type: pharmacy.pharmacy_type,
          address_line: prof?.address_line ?? '',
          city: prof?.city ?? '',
          state: prof?.state ?? '',
          pincode: prof?.pincode ?? '',
          phone: prof?.phone ?? '',
          whatsapp: prof?.whatsapp ?? '',
          hours_text: Array.isArray(prof?.hours) ? prof.hours.join('\n') : '',
          map_link: prof?.map_link ?? '',
          about: prof?.about ?? '',
        });
      }
      if (prof) {
        setProfile(prof);
        setPublicFlags({
          public_address: prof.public_address,
          public_phone: prof.public_phone,
          public_whatsapp: prof.public_whatsapp,
          public_hours: prof.public_hours,
          public_map: prof.public_map,
          public_about: prof.public_about,
        });
      }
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

  function validate(): boolean {
    const errors: Partial<Record<keyof FormState, string>> = {};
    if (form.name.trim().length < 2 || form.name.trim().length > 200) {
      errors.name = 'Name must be 2-200 characters.';
    }
    if (form.pincode && !/^[0-9]{6}$/.test(form.pincode)) {
      errors.pincode = 'Pincode must be 6 digits.';
    }
    if (form.phone && !/^\+?[0-9][0-9 -]{6,14}$/.test(form.phone)) {
      errors.phone = 'Enter a valid phone number.';
    }
    if (form.whatsapp && !/^\+?[0-9][0-9 -]{6,14}$/.test(form.whatsapp)) {
      errors.whatsapp = 'Enter a valid WhatsApp number.';
    }
    if (form.map_link && form.map_link.length > 500) {
      errors.map_link = 'Max 500 characters.';
    }
    if (form.about.length > 5000) errors.about = 'Max 5000 characters.';
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function save() {
    if (!validate()) return;
    const supabase = getSupabase();
    if (!supabase || !pharmacyId) return;

    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const { error: pharmError } = await supabase
        .from('pharmacies')
        .update({ name: form.name.trim(), pharmacy_type: form.pharmacy_type })
        .eq('id', pharmacyId);
      if (pharmError) throw new Error(pharmError.message);

      const profilePayload = {
        pharmacy_id: pharmacyId,
        address_line: form.address_line.trim() || null,
        city: form.city.trim() || null,
        state: form.state.trim() || null,
        pincode: form.pincode.trim() || null,
        phone: form.phone.trim() || null,
        whatsapp: form.whatsapp.trim() || null,
        hours: form.hours_text
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean),
        map_link: form.map_link.trim() || null,
        about: form.about.trim() || null,
        ...publicFlags,
      };

      const { error: profError } = profile
        ? await supabase
            .from('pharmacy_profiles')
            .update(profilePayload)
            .eq('pharmacy_id', pharmacyId)
        : await supabase.from('pharmacy_profiles').insert(profilePayload);
      if (profError) throw new Error(profError.message);

      setInfo('Profile saved.');
      await load();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : String(saveError));
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress aria-label="Loading profile" />
      </Box>
    );
  }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <Typography variant="h4" fontWeight={700}>
        My Pharmacy Profile
      </Typography>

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
          <Stack spacing={2.5} sx={{ maxWidth: 640 }}>
            <TextField
              label="Pharmacy name *"
              size="small"
              fullWidth
              value={form.name}
              onChange={(e) => setField('name', e.target.value)}
              error={Boolean(fieldErrors.name)}
              helperText={fieldErrors.name}
            />
            <TextField
              select
              label="Pharmacy type"
              size="small"
              fullWidth
              value={form.pharmacy_type}
              onChange={(e) => setField('pharmacy_type', e.target.value)}
            >
              <MenuItem value="retail">Retail</MenuItem>
              <MenuItem value="hospital">Hospital</MenuItem>
              <MenuItem value="clinic">Clinic</MenuItem>
              <MenuItem value="other">Other</MenuItem>
            </TextField>
            <TextField
              label="Address"
              size="small"
              fullWidth
              value={form.address_line}
              onChange={(e) => setField('address_line', e.target.value)}
            />
            <Stack direction="row" spacing={2}>
              <TextField
                label="City"
                size="small"
                fullWidth
                value={form.city}
                onChange={(e) => setField('city', e.target.value)}
              />
              <TextField
                label="State"
                size="small"
                fullWidth
                value={form.state}
                onChange={(e) => setField('state', e.target.value)}
              />
              <TextField
                label="Pincode"
                size="small"
                fullWidth
                value={form.pincode}
                onChange={(e) => setField('pincode', e.target.value)}
                error={Boolean(fieldErrors.pincode)}
                helperText={fieldErrors.pincode}
              />
            </Stack>
            <Stack direction="row" spacing={2}>
              <TextField
                label="Phone"
                size="small"
                fullWidth
                value={form.phone}
                onChange={(e) => setField('phone', e.target.value)}
                error={Boolean(fieldErrors.phone)}
                helperText={fieldErrors.phone}
              />
              <TextField
                label="WhatsApp"
                size="small"
                fullWidth
                value={form.whatsapp}
                onChange={(e) => setField('whatsapp', e.target.value)}
                error={Boolean(fieldErrors.whatsapp)}
                helperText={fieldErrors.whatsapp}
              />
            </Stack>
            <TextField
              label="Opening hours (one line per entry)"
              size="small"
              fullWidth
              multiline
              minRows={3}
              value={form.hours_text}
              onChange={(e) => setField('hours_text', e.target.value)}
              placeholder={'Mon-Sat: 9:00 AM – 10:00 PM\nSunday: 10:00 AM – 6:00 PM'}
            />
            <TextField
              label="Map link"
              size="small"
              fullWidth
              value={form.map_link}
              onChange={(e) => setField('map_link', e.target.value)}
              error={Boolean(fieldErrors.map_link)}
              helperText={fieldErrors.map_link}
            />
            <TextField
              label="About"
              size="small"
              fullWidth
              multiline
              minRows={4}
              value={form.about}
              onChange={(e) => setField('about', e.target.value)}
              error={Boolean(fieldErrors.about)}
              helperText={fieldErrors.about}
            />

            <Typography variant="subtitle2">Public visibility</Typography>
            {(
              [
                ['public_address', 'Show address publicly'],
                ['public_phone', 'Show phone publicly'],
                ['public_whatsapp', 'Show WhatsApp publicly'],
                ['public_hours', 'Show hours publicly'],
                ['public_map', 'Show map link publicly'],
                ['public_about', 'Show about publicly'],
              ] as const
            ).map(([key, label]) => (
              <FormControlLabel
                key={key}
                control={
                  <Switch
                    checked={publicFlags[key]}
                    onChange={(e) =>
                      setPublicFlags((prev) => ({ ...prev, [key]: e.target.checked }))
                    }
                  />
                }
                label={label}
              />
            ))}

            <Button variant="contained" disabled={busy} onClick={() => void save()}>
              Save profile
            </Button>
          </Stack>
        </CardContent>
      </Card>
    </Box>
  );
}
