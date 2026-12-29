import { describe, expect, it } from 'vitest';
import {
  EMPTY_MEDICINE_FORM,
  IMAGE_MAX_BYTES,
  hasErrors,
  validateImageFile,
  validateMedicineForm,
  type MedicineFormValues,
} from '../src/pages/owner/medicineForm';

function values(overrides: Partial<MedicineFormValues> = {}): MedicineFormValues {
  return { ...EMPTY_MEDICINE_FORM, ...overrides };
}

describe('validateMedicineForm (O5 client validation)', () => {
  it('accepts a minimal valid quantity-mode form', () => {
    const errors = validateMedicineForm(values({ name: 'Paracetamol 500mg', quantity: '12' }));
    expect(hasErrors(errors)).toBe(false);
  });

  it('requires a medicine name', () => {
    expect(validateMedicineForm(values({ quantity: '1' })).name).toBe(
      'Medicine name is required.',
    );
    expect(validateMedicineForm(values({ name: '   ', quantity: '1' })).name).toBe(
      'Medicine name is required.',
    );
  });

  it('enforces max lengths from the DB checks', () => {
    const errors = validateMedicineForm(
      values({
        name: 'x'.repeat(201),
        brand_generic: 'x'.repeat(201),
        strength: 'x'.repeat(51),
        description: 'x'.repeat(2001),
        quantity: '1',
      }),
    );
    expect(errors.name).toBe('Max 200 characters.');
    expect(errors.brand_generic).toBe('Max 200 characters.');
    expect(errors.strength).toBe('Max 50 characters.');
    expect(errors.description).toBe('Max 2000 characters.');
  });

  it('rejects unknown dosage forms but allows empty', () => {
    expect(validateMedicineForm(values({ dosage_form: 'suppository', quantity: '1' })).dosage_form)
      .toBe('Choose a dosage form or leave it unset.');
    expect(validateMedicineForm(values({ dosage_form: '', quantity: '1' })).dosage_form)
      .toBeUndefined();
  });

  it('requires a whole-number quantity in quantity mode', () => {
    expect(validateMedicineForm(values({ name: 'A' })).quantity).toBe(
      'Quantity is required for quantity mode.',
    );
    expect(validateMedicineForm(values({ name: 'A', quantity: '1.5' })).quantity).toBe(
      'Quantity must be a whole number ≥ 0.',
    );
    expect(validateMedicineForm(values({ name: 'A', quantity: '-3' })).quantity).toBe(
      'Quantity must be a whole number ≥ 0.',
    );
    expect(validateMedicineForm(values({ name: 'A', quantity: '9999999999' })).quantity).toBe(
      'Quantity is too large.',
    );
  });

  it('does not require quantity in availability mode', () => {
    const errors = validateMedicineForm(
      values({ name: 'A', stock_mode: 'available', quantity: '' }),
    );
    expect(errors.quantity).toBeUndefined();
    expect(hasErrors(errors)).toBe(false);
  });
});

describe('validateImageFile (PRD 4.2: png/jpeg/webp, ≤ 5 MB)', () => {
  it('accepts a png under the limit', () => {
    const file = new File(['x'], 'pill.png', { type: 'image/png' });
    expect(validateImageFile(file)).toBeNull();
  });

  it('rejects other mime types', () => {
    const file = new File(['x'], 'doc.pdf', { type: 'application/pdf' });
    expect(validateImageFile(file)).toBe('Image must be PNG, JPEG or WebP.');
  });

  it('rejects files over 5 MB', () => {
    const file = new File([new Uint8Array(IMAGE_MAX_BYTES + 1)], 'big.png', {
      type: 'image/png',
    });
    expect(validateImageFile(file)).toBe('Image must be 5 MB or smaller.');
  });
});
