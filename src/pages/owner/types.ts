export interface Medicine {
  id: string;
  pharmacy_id: string;
  category_id: string | null;
  name: string;
  brand_generic: string | null;
  manufacturer: string | null;
  strength: string | null;
  dosage_form: 'tablet' | 'syrup' | 'capsule' | 'injection' | 'other' | null;
  description: string | null;
  image_path: string | null;
  stock_mode: 'quantity' | 'available';
  status: 'draft' | 'published' | 'hidden' | 'archived';
  featured: boolean;
  show_batch: boolean;
  show_mfg: boolean;
  show_expiry: boolean;
  created_at: string;
  updated_at: string;
  stock_records?: StockRecord | null;
}

export interface StockRecord {
  medicine_id: string;
  quantity: number | null;
  available: boolean;
  updated_at: string;
  updated_by: string | null;
}

export interface Category {
  id: string;
  name: string;
}

export interface MedicineBatch {
  id: string;
  medicine_id: string;
  batch_no: string | null;
  mfg_date: string | null;
  expiry_date: string | null;
}

export const DOSAGE_FORMS = ['tablet', 'syrup', 'capsule', 'injection', 'other'] as const;

export const MEDICINE_STATUS_LABEL: Record<Medicine['status'], string> = {
  draft: 'Draft',
  published: 'Published',
  hidden: 'Hidden',
  archived: 'Archived',
};

export const MEDICINE_STATUS_COLOR: Record<
  Medicine['status'],
  'default' | 'success' | 'warning' | 'error'
> = {
  draft: 'default',
  published: 'success',
  hidden: 'warning',
  archived: 'error',
};
