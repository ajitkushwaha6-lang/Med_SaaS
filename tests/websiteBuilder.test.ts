import { describe, expect, it } from 'vitest';
import {
  FONT_ALLOWLIST,
  PAGE_KEYS,
  SECTION_ALLOWLISTS,
  emptyBuilderDraft,
  errorsByField,
  validateBuilderDraft,
  type BuilderDraft,
} from '../src/lib/websiteBuilder';

const PUBLISHED = [
  '77777773-0000-4000-8000-000000000001',
  '77777773-0000-4000-8000-000000000002',
  '77777773-0000-4000-8000-000000000003',
];

function draft(overrides: Partial<BuilderDraft> = {}): BuilderDraft {
  return { ...emptyBuilderDraft(), ...overrides };
}

describe('validateBuilderDraft — happy path', () => {
  it('accepts an empty draft (nothing filled = nothing rejected, same as server)', () => {
    expect(validateBuilderDraft(draft())).toEqual([]);
  });

  it('accepts a fully valid draft', () => {
    const valid = draft({
      templateKey: 'classic',
      theme: {
        primary_color: '#1565c0',
        accent_color: '#00897b',
        font: 'poppins',
        banner_headline: 'Your trusted neighbourhood pharmacy',
        banner_url: 'https://cdn.example.com/banner.webp',
      },
      brand: {
        logo_url: 'https://cdn.example.com/logo.webp',
        favicon_url: 'https://cdn.example.com/favicon.png',
        header_tagline: 'Open 7 days',
        footer_text: 'Licensed pharmacy. Medicines dispensed by a registered pharmacist.',
      },
      display: {
        show_images: true,
        show_categories: true,
        show_availability: true,
        show_stock_quantity: false,
        featured_medicine_ids: PUBLISHED.slice(0, 3),
      },
      sections: {
        home: [
          { key: 'banner', enabled: true, sort: 0 },
          { key: 'featured', enabled: true, sort: 1 },
        ],
        contact: [
          { key: 'details', enabled: true, sort: 0 },
          { key: 'map', enabled: false, sort: 1 },
        ],
      },
      contactSections: {
        phone: '+919876543210',
        whatsapp: '+919876543210',
        address: '12 MG Road, Bengaluru 560001',
        hours: 'Mon-Sat 9:00-21:00, Sun 10:00-14:00',
        map_url: 'https://maps.google.com/?q=12+MG+Road',
        notes: 'Indicative availability only.',
        socials: [{ platform: 'instagram', url: 'https://instagram.com/example' }],
      },
      pages: {
        ...emptyBuilderDraft().pages,
        home: { title: 'Home', body: 'Welcome to our pharmacy.' },
        about: { title: 'About Us', body: 'Serving since 1998.' },
      },
    });
    expect(
      validateBuilderDraft(valid, {
        knownTemplates: ['classic', 'modern', 'minimal'],
        publishedMedicineIds: PUBLISHED,
      }),
    ).toEqual([]);
  });
});

describe('validateBuilderDraft — template', () => {
  it('rejects a template key not in the active platform_templates list', () => {
    const errors = validateBuilderDraft(draft({ templateKey: 'ghost' }), {
      knownTemplates: ['classic'],
    });
    expect(errors).toContainEqual({ field: 'template_key', message: 'unknown template' });
  });

  it('skips the template check when no list is provided', () => {
    expect(validateBuilderDraft(draft({ templateKey: 'anything' }))).toEqual([]);
  });
});

describe('validateBuilderDraft — theme', () => {
  it('rejects non-hex brand colours', () => {
    const d = draft();
    d.theme.primary_color = 'blue';
    d.theme.accent_color = '#zzz';
    const errors = validateBuilderDraft(d);
    expect(errors).toContainEqual({
      field: 'theme.colours',
      message: 'colours must be #rrggbb hex',
    });
    expect(errors.filter((e) => e.field === 'theme.colours')).toHaveLength(1);
  });

  it('accepts exactly 6 hex digits, rejects 3-digit shorthand', () => {
    const d3 = draft();
    d3.theme.primary_color = '#abc';
    expect(validateBuilderDraft(d3).some((e) => e.field === 'theme.colours')).toBe(true);
  });

  it('enforces headline ≤120 (121 fails)', () => {
    const d = draft();
    d.theme.banner_headline = 'x'.repeat(121);
    expect(validateBuilderDraft(d)).toContainEqual({
      field: 'theme.banner_headline',
      message: 'banner headline must be at most 120 characters',
    });
    d.theme.banner_headline = 'x'.repeat(120);
    expect(validateBuilderDraft(d)).toEqual([]);
  });

  it('enforces banner_url ≤2000', () => {
    const d = draft();
    d.theme.banner_url = 'https://cdn.example.com/' + 'a'.repeat(2000);
    expect(validateBuilderDraft(d)).toContainEqual({
      field: 'theme.banner_url',
      message: 'banner url too long',
    });
  });

  it('accepts only the 8 preset fonts', () => {
    expect(FONT_ALLOWLIST).toHaveLength(8);
    for (const font of FONT_ALLOWLIST) {
      const d = draft();
      d.theme.font = font;
      expect(validateBuilderDraft(d)).toEqual([]);
    }
    const d = draft();
    d.theme.font = 'comic-sans';
    expect(validateBuilderDraft(d)).toContainEqual({
      field: 'theme.font',
      message: 'font must come from the preset allowlist',
    });
  });
});

describe('validateBuilderDraft — brand', () => {
  it('enforces tagline ≤120 and footer ≤300', () => {
    const d = draft();
    d.brand.header_tagline = 'x'.repeat(121);
    d.brand.footer_text = 'x'.repeat(301);
    const errors = validateBuilderDraft(d);
    expect(errors).toContainEqual({
      field: 'brand.header_tagline',
      message: 'tagline must be at most 120 characters',
    });
    expect(errors).toContainEqual({
      field: 'brand.footer_text',
      message: 'footer text must be at most 300 characters',
    });
  });

  it('enforces logo/favicon url length caps', () => {
    const d = draft();
    d.brand.logo_url = 'a'.repeat(2001);
    d.brand.favicon_url = 'b'.repeat(2001);
    const errors = validateBuilderDraft(d);
    expect(errors).toContainEqual({ field: 'brand.logo_url', message: 'logo url too long' });
    expect(errors).toContainEqual({ field: 'brand.favicon_url', message: 'favicon url too long' });
  });
});

describe('validateBuilderDraft — featured products', () => {
  it('caps featured picks at 8', () => {
    const d = draft();
    d.display.featured_medicine_ids = Array.from(
      { length: 9 },
      (_, i) => `77777773-0000-4000-8000-${String(i).padStart(12, '0')}`,
    );
    expect(validateBuilderDraft(d)).toContainEqual({
      field: 'display.featured_medicine_ids',
      message: 'at most 8 featured medicines',
    });
    d.display.featured_medicine_ids = d.display.featured_medicine_ids.slice(0, 8);
    expect(validateBuilderDraft(d)).toEqual([]);
  });

  it('rejects malformed uuids', () => {
    const d = draft();
    d.display.featured_medicine_ids = ['not-a-uuid'];
    expect(validateBuilderDraft(d)).toContainEqual({
      field: 'display.featured_medicine_ids',
      message: 'invalid medicine id',
    });
  });

  it('rejects ids that are not published medicines of this pharmacy', () => {
    const d = draft();
    d.display.featured_medicine_ids = ['77777773-0000-4000-8000-000000000009'];
    const errors = validateBuilderDraft(d, { publishedMedicineIds: PUBLISHED });
    expect(errors).toContainEqual({
      field: 'display.featured_medicine_ids',
      message: 'featured medicines must be published medicines of your pharmacy',
    });
  });

  it('skips ownership check when the published list is unknown', () => {
    const d = draft();
    d.display.featured_medicine_ids = ['77777773-0000-4000-8000-000000000009'];
    expect(validateBuilderDraft(d)).toEqual([]);
  });
});

describe('validateBuilderDraft — sections', () => {
  it('rejects section keys not on the page allowlist', () => {
    const d = draft();
    d.sections = { home: [{ key: 'catalogue', enabled: true, sort: 0 }] };
    expect(validateBuilderDraft(d)).toContainEqual({
      field: 'sections.home',
      message: 'section key not allowed for this page',
    });
  });

  it('allows every key on each page allowlist', () => {
    for (const page of PAGE_KEYS) {
      const d = draft();
      d.sections = {
        [page]: SECTION_ALLOWLISTS[page].map((key, i) => ({ key, enabled: true, sort: i })),
      };
      expect(validateBuilderDraft(d)).toEqual([]);
    }
  });

  it('rejects sort outside 0-99 and non-integers', () => {
    const d = draft();
    d.sections = { home: [{ key: 'banner', enabled: true, sort: 100 }] };
    expect(validateBuilderDraft(d)).toContainEqual({
      field: 'sections.home',
      message: 'sort must be an integer 0-99',
    });
    d.sections = { home: [{ key: 'banner', enabled: true, sort: 1.5 }] };
    expect(validateBuilderDraft(d)).toContainEqual({
      field: 'sections.home',
      message: 'sort must be an integer 0-99',
    });
  });

  it('rejects duplicate keys and duplicate sort values per page', () => {
    const dupKey = draft();
    dupKey.sections = {
      home: [
        { key: 'banner', enabled: true, sort: 0 },
        { key: 'banner', enabled: false, sort: 1 },
      ],
    };
    expect(validateBuilderDraft(dupKey)).toContainEqual({
      field: 'sections.home',
      message: 'duplicate section key',
    });

    const dupSort = draft();
    dupSort.sections = {
      home: [
        { key: 'banner', enabled: true, sort: 0 },
        { key: 'intro', enabled: true, sort: 0 },
      ],
    };
    expect(validateBuilderDraft(dupSort)).toContainEqual({
      field: 'sections.home',
      message: 'sort values must be unique per page',
    });
  });

  it('caps sections at 20 per page', () => {
    const d = draft();
    d.sections = {
      home: Array.from({ length: 21 }, (_, i) => ({ key: 'banner', enabled: true, sort: i })),
    };
    expect(validateBuilderDraft(d)).toContainEqual({
      field: 'sections.home',
      message: 'too many sections',
    });
  });

  it('rejects enabled that is not boolean', () => {
    const d = draft();
    d.sections = {
      home: [{ key: 'banner', enabled: 'yes' as unknown as boolean, sort: 0 }],
    };
    expect(validateBuilderDraft(d)).toContainEqual({
      field: 'sections.home',
      message: 'enabled must be true or false',
    });
  });

  it('rejects unknown page keys in sections', () => {
    const d = draft();
    (d.sections as Record<string, unknown>).blog = [];
    expect(validateBuilderDraft(d)).toContainEqual({
      field: 'sections.blog',
      message: 'unknown page key',
    });
  });
});

describe('validateBuilderDraft — contact', () => {
  it('rejects phone/WhatsApp failing the pattern', () => {
    const d = draft();
    d.contactSections.phone = 'call-us';
    d.contactSections.whatsapp = '12';
    const errors = validateBuilderDraft(d);
    expect(errors).toContainEqual({ field: 'contact.phone', message: 'invalid phone number' });
    expect(errors).toContainEqual({ field: 'contact.whatsapp', message: 'invalid phone number' });
  });

  it('accepts common Indian phone formats (server regex parity)', () => {
    for (const phone of ['+919876543210', '9876543210', '+91 98765 43210', '080 4123 5678']) {
      const d = draft();
      d.contactSections.phone = phone;
      expect(validateBuilderDraft(d)).toEqual([]);
    }
    // Leading paren fails — same as validate_website_draft() v_phone.
    const d = draft();
    d.contactSections.phone = '(080) 4123 5678';
    expect(validateBuilderDraft(d)).toContainEqual({
      field: 'contact.phone',
      message: 'invalid phone number',
    });
  });

  it('enforces address ≤300, hours ≤500, notes ≤1000', () => {
    const d = draft();
    d.contactSections.address = 'x'.repeat(301);
    d.contactSections.hours = 'x'.repeat(501);
    d.contactSections.notes = 'x'.repeat(1001);
    const fields = validateBuilderDraft(d).map((e) => e.field);
    expect(fields).toContain('contact.address');
    expect(fields).toContain('contact.hours');
    expect(fields).toContain('contact.notes');
  });

  it('requires https map links', () => {
    const d = draft();
    d.contactSections.map_url = 'http://maps.google.com/?q=x';
    expect(validateBuilderDraft(d)).toContainEqual({
      field: 'contact.map_url',
      message: 'map link must be an https URL',
    });
    d.contactSections.map_url = 'https://maps.google.com/?q=x';
    expect(validateBuilderDraft(d)).toEqual([]);
  });

  it('caps socials at 5, validates platform enum and https urls', () => {
    const tooMany = draft();
    tooMany.contactSections.socials = Array.from({ length: 6 }, () => ({
      platform: 'instagram',
      url: 'https://instagram.com/x',
    }));
    expect(validateBuilderDraft(tooMany)).toContainEqual({
      field: 'contact.socials',
      message: 'at most 5 social links',
    });

    const badPlatform = draft();
    badPlatform.contactSections.socials = [{ platform: 'tiktok', url: 'https://tiktok.com/x' }];
    expect(validateBuilderDraft(badPlatform)).toContainEqual({
      field: 'contact.socials',
      message: 'invalid social platform',
    });

    const badUrl = draft();
    badUrl.contactSections.socials = [{ platform: 'instagram', url: 'http://instagram.com/x' }];
    expect(validateBuilderDraft(badUrl)).toContainEqual({
      field: 'contact.socials',
      message: 'social links must be https URLs',
    });
  });
});

describe('validateBuilderDraft — pages', () => {
  it('enforces title ≤100 and body ≤5000 per page', () => {
    const d = draft();
    d.pages.about = { title: 'x'.repeat(101), body: 'x'.repeat(5001) };
    const fields = validateBuilderDraft(d).map((e) => e.field);
    expect(fields).toContain('pages.about.title');
    expect(fields).toContain('pages.about.body');
  });

  it('checks every page key', () => {
    const d = draft();
    for (const key of PAGE_KEYS) d.pages[key] = { title: 'x'.repeat(101), body: '' };
    const fields = validateBuilderDraft(d).map((e) => e.field);
    expect(new Set(fields).size).toBe(PAGE_KEYS.length);
  });
});

describe('errorsByField', () => {
  it('keeps the first message per field', () => {
    const map = errorsByField([
      { field: 'theme.font', message: 'first' },
      { field: 'theme.font', message: 'second' },
      { field: 'contact.notes', message: 'other' },
    ]);
    expect(map).toEqual({ 'theme.font': 'first', 'contact.notes': 'other' });
  });
});
