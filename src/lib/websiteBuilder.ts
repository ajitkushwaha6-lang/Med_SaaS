/**
 * Client-side mirror of the server draft validation (PRD §4.8 / W5).
 * UX only — the server re-validates in save_website_draft() and again in
 * publish_website(); a mismatch here can never publish invalid content.
 * Messages match validate_website_draft() so the UI shows the same text.
 */

export const FONT_PRESETS = [
  { value: 'inter', label: 'Inter' },
  { value: 'poppins', label: 'Poppins' },
  { value: 'roboto', label: 'Roboto' },
  { value: 'lato', label: 'Lato' },
  { value: 'open-sans', label: 'Open Sans' },
  { value: 'montserrat', label: 'Montserrat' },
  { value: 'nunito', label: 'Nunito' },
  { value: 'playfair-display', label: 'Playfair Display' },
] as const;

export const FONT_ALLOWLIST: readonly string[] = FONT_PRESETS.map((f) => f.value);

export const PAGE_KEYS = ['home', 'medicines', 'about', 'pharmacist', 'licence', 'contact'] as const;
export type PageKey = (typeof PAGE_KEYS)[number];

export const PAGE_LABELS: Record<PageKey, string> = {
  home: 'Home',
  medicines: 'Medicines',
  about: 'About Us',
  pharmacist: 'Pharmacist',
  licence: 'Licence & Details',
  contact: 'Contact Us',
};

/** Server allowlist per page — unknown keys are rejected (PRD §4.8 Sections). */
export const SECTION_ALLOWLISTS: Record<PageKey, readonly string[]> = {
  home: ['banner', 'intro', 'featured', 'contact_strip', 'hours'],
  medicines: ['search', 'filters', 'catalogue', 'disclaimer'],
  about: ['content', 'services', 'photos'],
  pharmacist: ['profile'],
  licence: ['fields', 'disclosures'],
  contact: ['details', 'hours', 'map', 'socials'],
};

export const SECTION_LABELS: Record<string, string> = {
  banner: 'Banner',
  intro: 'Intro',
  featured: 'Featured medicines',
  contact_strip: 'Contact shortcuts',
  hours: 'Opening hours',
  search: 'Search bar',
  filters: 'Category filters',
  catalogue: 'Medicine catalogue',
  disclaimer: 'Availability disclaimer',
  content: 'Content',
  services: 'Services',
  photos: 'Photos',
  profile: 'Profile',
  fields: 'Licence fields',
  disclosures: 'Disclosures',
  details: 'Contact details',
  map: 'Map',
  socials: 'Social links',
};

export const SOCIAL_PLATFORMS = [
  'instagram',
  'facebook',
  'x',
  'youtube',
  'linkedin',
  'telegram',
] as const;

export const SOCIAL_PLATFORM_LABELS: Record<string, string> = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  x: 'X (Twitter)',
  youtube: 'YouTube',
  linkedin: 'LinkedIn',
  telegram: 'Telegram',
};

/** Preview viewport toggle (PRD §4.8 Viewports) — never affects output. */
export const VIEWPORTS = [
  { key: 'desktop', label: 'Desktop', width: 1280 },
  { key: 'tablet', label: 'Tablet', width: 768 },
  { key: 'mobile', label: 'Mobile', width: 375 },
] as const;
export type ViewportKey = (typeof VIEWPORTS)[number]['key'];

export const MAX_FEATURED = 8;
export const MAX_SOCIALS = 5;
export const MAX_SECTIONS_PER_PAGE = 20;

export interface BuilderSection {
  key: string;
  enabled: boolean;
  sort: number;
}

export interface BuilderSocial {
  platform: string;
  url: string;
}

export interface BuilderPage {
  title: string;
  body: string;
}

export interface BuilderDraft {
  templateKey: string;
  theme: {
    primary_color: string;
    accent_color: string;
    font: string;
    banner_headline: string;
    banner_url: string;
  };
  brand: {
    logo_url: string;
    favicon_url: string;
    header_tagline: string;
    footer_text: string;
  };
  display: {
    show_images: boolean;
    show_categories: boolean;
    show_availability: boolean;
    show_stock_quantity: boolean;
    featured_medicine_ids: string[];
  };
  sections: Partial<Record<PageKey, BuilderSection[]>>;
  contactSections: {
    phone: string;
    whatsapp: string;
    address: string;
    hours: string;
    map_url: string;
    notes: string;
    socials: BuilderSocial[];
  };
  pages: Record<PageKey, BuilderPage>;
}

export interface BuilderFieldError {
  field: string;
  message: string;
}

const HEX = /^#[0-9a-fA-F]{6}$/;
const HTTPS = /^https:\/\//;
const PHONE = /^[+]?[0-9][0-9 ()-]{5,19}$/;
const UUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export function emptyBuilderDraft(): BuilderDraft {
  const pages = {} as Record<PageKey, BuilderPage>;
  for (const key of PAGE_KEYS) pages[key] = { title: '', body: '' };
  return {
    templateKey: '',
    theme: {
      primary_color: '#1565c0',
      accent_color: '#00897b',
      font: 'inter',
      banner_headline: '',
      banner_url: '',
    },
    brand: { logo_url: '', favicon_url: '', header_tagline: '', footer_text: '' },
    display: {
      show_images: true,
      show_categories: true,
      show_availability: true,
      show_stock_quantity: false,
      featured_medicine_ids: [],
    },
    sections: {},
    contactSections: {
      phone: '',
      whatsapp: '',
      address: '',
      hours: '',
      map_url: '',
      notes: '',
      socials: [],
    },
    pages,
  };
}

export interface ValidateOptions {
  /** Active template keys from platform_templates — enables the unknown-template check. */
  knownTemplates?: readonly string[];
  /** Published medicine ids of this tenant — enables the featured-pick ownership check. */
  publishedMedicineIds?: readonly string[];
}

/**
 * Validates a draft exactly like validate_website_draft() (server) and returns
 * [] when valid. Empty/blank fields are skipped (same as the server).
 */
export function validateBuilderDraft(
  draft: BuilderDraft,
  options: ValidateOptions = {},
): BuilderFieldError[] {
  const errors: BuilderFieldError[] = [];
  const push = (field: string, message: string) => errors.push({ field, message });

  // Template
  if (
    draft.templateKey &&
    options.knownTemplates &&
    !options.knownTemplates.includes(draft.templateKey)
  ) {
    push('template_key', 'unknown template');
  }

  // Theme
  for (const value of [draft.theme.primary_color, draft.theme.accent_color]) {
    if (value && !HEX.test(value)) {
      push('theme.colours', 'colours must be #rrggbb hex');
      break;
    }
  }
  if (draft.theme.banner_headline.length > 120) {
    push('theme.banner_headline', 'banner headline must be at most 120 characters');
  }
  if (draft.theme.banner_url.length > 2000) {
    push('theme.banner_url', 'banner url too long');
  }
  if (draft.theme.font && !FONT_ALLOWLIST.includes(draft.theme.font)) {
    push('theme.font', 'font must come from the preset allowlist');
  }

  // Brand
  if (draft.brand.logo_url.length > 2000) {
    push('brand.logo_url', 'logo url too long');
  }
  if (draft.brand.favicon_url.length > 2000) {
    push('brand.favicon_url', 'favicon url too long');
  }
  if (draft.brand.header_tagline.length > 120) {
    push('brand.header_tagline', 'tagline must be at most 120 characters');
  }
  if (draft.brand.footer_text.length > 300) {
    push('brand.footer_text', 'footer text must be at most 300 characters');
  }

  // Display / featured picks
  const featured = draft.display.featured_medicine_ids;
  const published = options.publishedMedicineIds;
  if (featured.length > MAX_FEATURED) {
    push('display.featured_medicine_ids', 'at most 8 featured medicines');
  } else if (featured.some((id) => !UUID.test(id))) {
    push('display.featured_medicine_ids', 'invalid medicine id');
  } else if (published && featured.some((id) => !published.includes(id))) {
    push(
      'display.featured_medicine_ids',
      'featured medicines must be published medicines of your pharmacy',
    );
  }

  // Sections
  for (const [pageKey, list] of Object.entries(draft.sections) as [PageKey, BuilderSection[]][]) {
    if (!PAGE_KEYS.includes(pageKey)) {
      push(`sections.${pageKey}`, 'unknown page key');
      continue;
    }
    if (!Array.isArray(list)) {
      push(`sections.${pageKey}`, 'must be an array');
      continue;
    }
    if (list.length > MAX_SECTIONS_PER_PAGE) {
      push(`sections.${pageKey}`, 'too many sections');
      continue;
    }
    const allow = SECTION_ALLOWLISTS[pageKey];
    const seen = new Set<string>();
    for (const section of list) {
      if (!section || typeof section.key !== 'string' || !allow.includes(section.key)) {
        push(`sections.${pageKey}`, 'section key not allowed for this page');
        continue;
      }
      if (typeof section.enabled !== 'boolean') {
        push(`sections.${pageKey}`, 'enabled must be true or false');
      }
      if (
        typeof section.sort !== 'number' ||
        !Number.isInteger(section.sort) ||
        section.sort < 0 ||
        section.sort > 99
      ) {
        push(`sections.${pageKey}`, 'sort must be an integer 0-99');
        continue;
      }
      if (seen.has(section.key)) {
        push(`sections.${pageKey}`, 'duplicate section key');
      }
      seen.add(section.key);
    }
    const sorts = list.filter((s) => typeof s.sort === 'number').map((s) => s.sort);
    if (new Set(sorts).size !== sorts.length) {
      push(`sections.${pageKey}`, 'sort values must be unique per page');
    }
  }

  // Contact
  const contact = draft.contactSections;
  if (contact.notes.length > 1000) {
    push('contact.notes', 'notes must be at most 1000 characters');
  }
  for (const [field, value] of [
    ['phone', contact.phone],
    ['whatsapp', contact.whatsapp],
  ] as const) {
    if (value && !PHONE.test(value)) {
      push(`contact.${field}`, 'invalid phone number');
    }
  }
  if (contact.address.length > 300) {
    push('contact.address', 'address must be at most 300 characters');
  }
  if (contact.hours.length > 500) {
    push('contact.hours', 'hours must be at most 500 characters');
  }
  if (contact.map_url && (!HTTPS.test(contact.map_url) || contact.map_url.length > 500)) {
    push('contact.map_url', 'map link must be an https URL');
  }
  if (contact.socials.length > MAX_SOCIALS) {
    push('contact.socials', 'at most 5 social links');
  } else {
    for (const social of contact.socials) {
      if (!(SOCIAL_PLATFORMS as readonly string[]).includes(social.platform)) {
        push('contact.socials', 'invalid social platform');
      }
      if (!social.url || !HTTPS.test(social.url) || social.url.length > 500) {
        push('contact.socials', 'social links must be https URLs');
      }
    }
  }

  // Pages (plain text, length caps)
  for (const key of PAGE_KEYS) {
    const page = draft.pages[key];
    if (!page) continue;
    if (page.title.length > 100) {
      push(`pages.${key}.title`, 'title must be at most 100 characters');
    }
    if (page.body.length > 5000) {
      push(`pages.${key}.body`, 'body must be at most 5000 characters');
    }
  }

  return errors;
}

/** Groups errors by field for inline form display. */
export function errorsByField(errors: BuilderFieldError[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const error of errors) {
    if (!map[error.field]) map[error.field] = error.message;
  }
  return map;
}
