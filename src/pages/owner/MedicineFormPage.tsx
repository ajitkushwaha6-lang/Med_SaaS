import { useCallback, useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import CircularProgress from '@mui/material/CircularProgress';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import FormLabel from '@mui/material/FormLabel';
import MenuItem from '@mui/material/MenuItem';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import { useSession } from '../../auth/sessionContext';
import { getSupabase } from '../../lib/supabase';
import {
  EMPTY_MEDICINE_FORM,
  hasErrors,
  validateImageFile,
  validateMedicineForm,
  type MedicineFormErrors,
  type MedicineFormValues,
} from './medicineForm';
import { DOSAGE_FORMS, type Category, type Medicine } from './types';

function imagePublicUrl(path: string): string {
  const supabase = getSupabase();
  if (!supabase) return '';
  return supabase.storage.from('pharmacy-assets').getPublicUrl(path).data.publicUrl;
}

export function MedicineFormPage() {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const session = useSession();
  const pharmacyId = session.pharmacyId;
  const navigate = useNavigate();

  const [values, setValues] = useState<MedicineFormValues>(EMPTY_MEDICINE_FORM);
  const [errors, setErrors] = useState<MedicineFormErrors>({});
  const [categories, setCategories] = useState<Category[]>([]);
  const [medicine, setMedicine] = useState<Medicine | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setField = <K extends keyof MedicineFormValues>(key: K, value: MedicineFormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const load = useCallback(async () => {
    if (!pharmacyId) return;
    const supabase = getSupabase();
    if (!supabase) {
      setLoading(false);
      return;
    }
    try {
      const catRes = await supabase
        .from('medicine_categories')
        .select('id, name')
        .eq('pharmacy_id', pharmacyId)
        .order('name');
      if (catRes.error) throw new Error(catRes.error.message);
      setCategories((catRes.data as Category[]) ?? []);

      if (id) {
        const medRes = await supabase
          .from('medicines')
          .select('*, stock_records (quantity, available)')
          .eq('id', id)
          .eq('pharmacy_id', pharmacyId)
          .maybeSingle();
        if (medRes.error) throw new Error(medRes.error.message);
        const m = medRes.data as Medicine | null;
        if (!m) {
          setError('Medicine not found.');
          return;
        }
        setMedicine(m);
        setValues({
          name: m.name,
          brand_generic: m.brand_generic ?? '',
          manufacturer: m.manufacturer ?? '',
          strength: m.strength ?? '',
          dosage_form: m.dosage_form ?? '',
          category_id: m.category_id ?? '',
          new_category: '',
          description: m.description ?? '',
          stock_mode: m.stock_mode,
          quantity: m.stock_records?.quantity?.toString() ?? '',
          available: m.stock_records?.available ?? true,
        });
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : String(loadError));
    } finally {
      setLoading(false);
    }
  }, [pharmacyId, id]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  function onImageChange(file: File | null) {
    if (!file) {
      setImageFile(null);
      setImageError(null);
      return;
    }
    const validationError = validateImageFile(file);
    if (validationError) {
      setImageFile(null);
      setImageError(validationError);
      return;
    }
    setImageFile(file);
    setImageError(null);
  }

  async function ensureCategory(supabase: NonNullable<ReturnType<typeof getSupabase>>): Promise<string | null> {
    const newName = values.new_category.trim();
    if (newName === '') return values.category_id || null;

    const { data, error: insertError } = await supabase
      .from('medicine_categories')
      .insert({ pharmacy_id: pharmacyId, name: newName })
      .select('id')
      .single();
    if (insertError) {
      if (insertError.code === '23505') {
        setError(`Category "${newName}" already exists — pick it from the list instead.`);
      } else {
        setError(insertError.message);
      }
      return null;
    }
    return data.id as string;
  }

  async function uploadImage(
    supabase: NonNullable<ReturnType<typeof getSupabase>>,
  ): Promise<string | null> {
    if (!imageFile || !pharmacyId) return medicine?.image_path ?? null;
    const ext =
      imageFile.type === 'image/png' ? 'png' : imageFile.type === 'image/webp' ? 'webp' : 'jpg';
    const path = `${pharmacyId}/${crypto.randomUUID()}.${ext}`;
    const { error: uploadError } = await supabase.storage
      .from('pharmacy-assets')
      .upload(path, imageFile, { contentType: imageFile.type, upsert: false });
    if (uploadError) {
      setError(uploadError.message);
      return null;
    }
    return path;
  }

  async function save(publish: boolean, keepStatus: boolean) {
    const validation = validateMedicineForm(values);
    if (hasErrors(validation) || imageError) {
      setErrors(validation);
      return;
    }
    const supabase = getSupabase();
    if (!supabase || !pharmacyId) return;

    setBusy(true);
    setError(null);
    try {
      const categoryId = await ensureCategory(supabase);
      if (values.new_category.trim() !== '' && categoryId === null) return;

      const imagePath = await uploadImage(supabase);
      if (imageFile && imagePath === null) return;

      const payload = {
        pharmacy_id: pharmacyId,
        name: values.name.trim(),
        brand_generic: values.brand_generic.trim() || null,
        manufacturer: values.manufacturer.trim() || null,
        strength: values.strength.trim() || null,
        dosage_form: values.dosage_form === '' ? null : values.dosage_form,
        category_id: categoryId,
        description: values.description.trim() || null,
        image_path: imagePath,
        stock_mode: values.stock_mode,
        status: publish
          ? 'published'
          : keepStatus && medicine
            ? medicine.status
            : 'draft',
      };

      let medicineId = medicine?.id;
      if (medicine) {
        const { error: updateError } = await supabase
          .from('medicines')
          .update(payload)
          .eq('id', medicine.id)
          .eq('pharmacy_id', pharmacyId);
        if (updateError) throw new Error(updateError.message);
      } else {
        const { data, error: insertError } = await supabase
          .from('medicines')
          .insert(payload)
          .select('id')
          .single();
        if (insertError) throw new Error(insertError.message);
        medicineId = data.id as string;
      }

      const { error: stockError } = await supabase
        .from('stock_records')
        .update({
          quantity: values.stock_mode === 'quantity' ? Number(values.quantity) : null,
          available: values.stock_mode === 'available' ? values.available : true,
        })
        .eq('medicine_id', medicineId)
        .eq('pharmacy_id', pharmacyId);
      if (stockError) throw new Error(stockError.message);

      navigate('/owner/medicines');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : String(saveError));
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress aria-label="Loading medicine" />
      </Box>
    );
  }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <Stack direction="row" spacing={2} alignItems="center" useFlexGap flexWrap="wrap">
        <Typography variant="h4" fontWeight={700}>
          {isEdit ? 'Edit Medicine' : 'Add Medicine'}
        </Typography>
        <Box sx={{ flexGrow: 1 }} />
        <Button component={RouterLink} to="/owner/medicines" variant="outlined">
          Back to list
        </Button>
      </Stack>

      {error && <Alert severity="error">{error}</Alert>}

      <Card>
        <CardContent>
          <Stack spacing={2.5} sx={{ maxWidth: 640 }}>
            <TextField
              label="Medicine name *"
              size="small"
              fullWidth
              value={values.name}
              onChange={(e) => setField('name', e.target.value)}
              error={Boolean(errors.name)}
              helperText={errors.name}
              inputProps={{ maxLength: 220 }}
            />
            <TextField
              label="Brand / generic name"
              size="small"
              fullWidth
              value={values.brand_generic}
              onChange={(e) => setField('brand_generic', e.target.value)}
              error={Boolean(errors.brand_generic)}
              helperText={errors.brand_generic}
            />
            <TextField
              label="Manufacturer"
              size="small"
              fullWidth
              value={values.manufacturer}
              onChange={(e) => setField('manufacturer', e.target.value)}
              error={Boolean(errors.manufacturer)}
              helperText={errors.manufacturer}
            />
            <Stack direction="row" spacing={2}>
              <TextField
                label="Strength"
                size="small"
                fullWidth
                value={values.strength}
                onChange={(e) => setField('strength', e.target.value)}
                error={Boolean(errors.strength)}
                helperText={errors.strength ?? 'e.g. 500 mg'}
              />
              <TextField
                select
                label="Dosage form"
                size="small"
                fullWidth
                value={values.dosage_form}
                onChange={(e) => setField('dosage_form', e.target.value)}
                error={Boolean(errors.dosage_form)}
                helperText={errors.dosage_form}
              >
                <MenuItem value="">Not set</MenuItem>
                {DOSAGE_FORMS.map((form) => (
                  <MenuItem key={form} value={form}>
                    {form}
                  </MenuItem>
                ))}
              </TextField>
            </Stack>

            <Stack direction="row" spacing={2}>
              <TextField
                select
                label="Category"
                size="small"
                fullWidth
                value={values.category_id}
                onChange={(e) => setField('category_id', e.target.value)}
              >
                <MenuItem value="">None</MenuItem>
                {categories.map((c) => (
                  <MenuItem key={c.id} value={c.id}>
                    {c.name}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                label="…or create new"
                size="small"
                fullWidth
                value={values.new_category}
                onChange={(e) => setField('new_category', e.target.value)}
                error={Boolean(errors.new_category)}
                helperText={errors.new_category}
              />
            </Stack>

            <TextField
              label="Description"
              size="small"
              fullWidth
              multiline
              minRows={3}
              value={values.description}
              onChange={(e) => setField('description', e.target.value)}
              error={Boolean(errors.description)}
              helperText={errors.description}
            />

            <FormControl component="fieldset" error={Boolean(errors.quantity)}>
              <FormLabel component="legend">Stock mode *</FormLabel>
              <RadioGroup
                row
                value={values.stock_mode}
                onChange={(e) =>
                  setField('stock_mode', e.target.value as 'quantity' | 'available')
                }
              >
                <FormControlLabel value="quantity" control={<Radio />} label="Quantity" />
                <FormControlLabel value="available" control={<Radio />} label="Available / out of stock" />
              </RadioGroup>
              {values.stock_mode === 'quantity' ? (
                <TextField
                  label="Initial quantity"
                  size="small"
                  type="number"
                  sx={{ maxWidth: 220 }}
                  value={values.quantity}
                  onChange={(e) => setField('quantity', e.target.value)}
                  error={Boolean(errors.quantity)}
                  helperText={errors.quantity}
                  inputProps={{ min: 0 }}
                />
              ) : (
                <FormControlLabel
                  control={
                    <Switch
                      checked={values.available}
                      onChange={(e) => setField('available', e.target.checked)}
                    />
                  }
                  label="Currently available"
                />
              )}
              {errors.quantity && values.stock_mode === 'quantity' && (
                <FormHelperText>{errors.quantity}</FormHelperText>
              )}
            </FormControl>

            <Box>
              <Typography variant="subtitle2" gutterBottom>
                Product image (optional)
              </Typography>
              {medicine?.image_path && !imageFile && (
                <Box
                  component="img"
                  src={imagePublicUrl(medicine.image_path)}
                  alt={medicine.name}
                  sx={{ width: 120, height: 120, objectFit: 'cover', borderRadius: 1, mb: 1 }}
                />
              )}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                aria-label="Product image"
                onChange={(e) => onImageChange(e.target.files?.[0] ?? null)}
              />
              {imageError && (
                <FormHelperText error>{imageError}</FormHelperText>
              )}
              <FormHelperText>PNG, JPEG or WebP — max 5 MB.</FormHelperText>
            </Box>

            {isEdit && medicine && (
              <Button
                component={RouterLink}
                to={`/owner/medicines/${medicine.id}/batch`}
                variant="outlined"
                size="small"
                sx={{ alignSelf: 'flex-start' }}
              >
                Batch & expiry settings
              </Button>
            )}

            <Stack direction="row" spacing={1.5} useFlexGap flexWrap="wrap">
              <Button
                variant="outlined"
                disabled={busy}
                onClick={() => void save(false, isEdit)}
              >
                {isEdit ? 'Save' : 'Save draft'}
              </Button>
              <Button variant="contained" disabled={busy} onClick={() => void save(true, false)}>
                {medicine?.status === 'published' ? 'Save & keep published' : 'Publish'}
              </Button>
            </Stack>
          </Stack>
        </CardContent>
      </Card>
    </Box>
  );
}
