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
    });
    expect(env.appEnv).toBe('production');
    expect(env.apiBaseUrl).toBe('https://api.example.com');
    expect(env.mockRole).toBe('visitor');
  });

  it('rejects an unknown mock role', () => {
    expect(() => loadEnv({ VITE_MOCK_ROLE: 'superuser' })).toThrow(/VITE_MOCK_ROLE/);
  });
});
