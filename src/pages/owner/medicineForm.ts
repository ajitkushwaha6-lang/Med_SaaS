import { DOSAGE_FORMS } from './types';

export interface MedicineFormValues {
  name: string;
  brand_generic: string;
  manufacturer: string;
  strength: string;
  dosage_form: string;
  category_id: string;
  new_category: string;
  description: string;
  stock_mode: 'quantity' | 'available';
  quantity: string;
  available: boolean;
}

export type MedicineFormErrors = Partial<
  Record<keyof MedicineFormValues | 'image', string>
>;

export const EMPTY_MEDICINE_FORM: MedicineFormValues = {
  name: '',
  brand_generic: '',
  manufacturer: '',
  strength: '',
  dosage_form: '',
  category_id: '',
  new_category: '',
  description: '',
  stock_mode: 'quantity',
  quantity: '',
  available: true,
};

const MAX = {
  name: 200,
  brand: 200,
  strength: 50,
  description: 2000,
  category: 100,
} as const;

export function validateMedicineForm(v: MedicineFormValues): MedicineFormErrors {
  const errors: MedicineFormErrors = {};

  const name = v.name.trim();
  if (name === '') errors.name = 'Medicine name is required.';
  else if (name.length > MAX.name) errors.name = `Max ${MAX.name} characters.`;

  if (v.brand_generic.trim().length > MAX.brand) {
    errors.brand_generic = `Max ${MAX.brand} characters.`;
  }
  if (v.manufacturer.trim().length > MAX.brand) {
    errors.manufacturer = `Max ${MAX.brand} characters.`;
  }
  if (v.strength.trim().length > MAX.strength) {
    errors.strength = `Max ${MAX.strength} characters.`;
  }
  if (v.description.length > MAX.description) {
    errors.description = `Max ${MAX.description} characters.`;
  }
  if (v.dosage_form !== '' && !(DOSAGE_FORMS as readonly string[]).includes(v.dosage_form)) {
    errors.dosage_form = 'Choose a dosage form or leave it unset.';
  }
  if (v.new_category.trim().length > MAX.category) {
    errors.new_category = `Max ${MAX.category} characters.`;
  }

  if (v.stock_mode === 'quantity') {
    const q = v.quantity.trim();
    if (q === '') errors.quantity = 'Quantity is required for quantity mode.';
    else if (!/^\d+$/.test(q)) errors.quantity = 'Quantity must be a whole number ≥ 0.';
    else if (Number(q) > 2_000_000_000) errors.quantity = 'Quantity is too large.';
  }

  return errors;
}

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;

/** PRD 4.2: png/jpeg/webp, ≤ 5 MB. Returns an error message or null. */
export function validateImageFile(file: File): string | null {
  if (!IMAGE_TYPES.includes(file.type)) return 'Image must be PNG, JPEG or WebP.';
  if (file.size > IMAGE_MAX_BYTES) return 'Image must be 5 MB or smaller.';
  return null;
}

export function hasErrors(errors: MedicineFormErrors): boolean {
  return Object.keys(errors).length > 0;
}
