import { describe, expect, it } from 'vitest';
import { loadEnv, type RawEnv } from '../src/config/env';

describe('loadEnv', () => {
  it('applies safe development defaults for an empty environment', () => {
    const env = loadEnv({});
    expect(env.appEnv).toBe('development');
    expect(env.appName).toBe('Bizo Pharma');
    expect(env.apiBaseUrl).toBe('');
    expect(env.mockRole).toBe('owner');
  });

  it('accepts a valid development environment', () => {
    const raw: RawEnv = {
      VITE_APP_NAME: 'Bizo Pharma',
      VITE_APP_ENV: 'development',
      VITE_MOCK_ROLE: 'admin',
    };
    const env = loadEnv(raw);
    expect(env.appName).toBe('Bizo Pharma');
    expect(env.mockRole).toBe('admin');
  });

  it('rejects an unknown VITE_APP_ENV value', () => {
    expect(() => loadEnv({ VITE_APP_ENV: 'prod' })).toThrow(/VITE_APP_ENV/);
  });

  it('requires VITE_APP_NAME in production', () => {
    expect(() =>
      loadEnv({ VITE_APP_ENV: 'production', VITE_API_BASE_URL: 'https://api.example.com' }),
    ).toThrow(/VITE_APP_NAME/);
  });

  it('requires an API base URL in production', () => {
    expect(() => loadEnv({ VITE_APP_ENV: 'production', VITE_APP_NAME: 'Bizo Pharma' })).toThrow(
      /VITE_API_BASE_URL/,
    );
  });

  it('rejects non-https API URLs in production', () => {
    expect(() =>
      loadEnv({
        VITE_APP_ENV: 'production',
        VITE_APP_NAME: 'Bizo Pharma',
        VITE_API_BASE_URL: 'http://api.example.com',
      }),
    ).toThrow(/https/);
  });

  it('accepts a valid production environment', () => {
    const env = loadEnv({
      VITE_APP_ENV: 'production',
      VITE_APP_NAME: 'Bizo Pharma',
      VITE_API_BASE_URL: 'https://api.example.com',
      VITE_MOCK_ROLE: 'visitor',
      VITE_SUPABASE_URL: 'https://example.supabase.co',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    });
    expect(env.appEnv).toBe('production');
    expect(env.apiBaseUrl).toBe('https://api.example.com');
    expect(env.mockRole).toBe('visitor');
    expect(env.supabaseUrl).toBe('https://example.supabase.co');
  });

  it('rejects an unknown mock role', () => {
    expect(() => loadEnv({ VITE_MOCK_ROLE: 'superuser' })).toThrow(/VITE_MOCK_ROLE/);
  });

  it('leaves Supabase unconfigured in development by default', () => {
    const env = loadEnv({});
    expect(env.supabaseUrl).toBe('');
    expect(env.supabasePublishableKey).toBe('');
    expect(env.supabaseJwksUrl).toBe('');
  });

  it('derives the JWKS URL from the Supabase URL', () => {
    const env = loadEnv({
      VITE_SUPABASE_URL: 'https://example.supabase.co',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    });
    expect(env.supabaseUrl).toBe('https://example.supabase.co');
    expect(env.supabaseJwksUrl).toBe('https://example.supabase.co/auth/v1/.well-known/jwks.json');
  });

  it('requires VITE_SUPABASE_URL in production', () => {
    expect(() =>
      loadEnv({
        VITE_APP_ENV: 'production',
        VITE_APP_NAME: 'Bizo Pharma',
        VITE_API_BASE_URL: 'https://api.example.com',
        VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
      }),
    ).toThrow(/VITE_SUPABASE_URL/);
  });

  it('requires VITE_SUPABASE_PUBLISHABLE_KEY in production', () => {
    expect(() =>
      loadEnv({
        VITE_APP_ENV: 'production',
        VITE_APP_NAME: 'Bizo Pharma',
        VITE_API_BASE_URL: 'https://api.example.com',
        VITE_SUPABASE_URL: 'https://example.supabase.co',
      }),
    ).toThrow(/VITE_SUPABASE_PUBLISHABLE_KEY/);
  });

  it('rejects non-https Supabase URLs outside localhost', () => {
    expect(() =>
      loadEnv({
        VITE_SUPABASE_URL: 'http://example.supabase.co',
        VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
      }),
    ).toThrow(/https/);
  });

  it('allows the local http Supabase URL in development', () => {
    const env = loadEnv({
      VITE_SUPABASE_URL: 'http://127.0.0.1:54321',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_local',
    });
    expect(env.supabaseUrl).toBe('http://127.0.0.1:54321');
    expect(env.supabaseJwksUrl).toBe('http://127.0.0.1:54321/auth/v1/.well-known/jwks.json');
  });
});
