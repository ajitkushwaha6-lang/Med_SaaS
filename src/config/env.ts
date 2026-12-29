export type AppEnvName = 'development' | 'staging' | 'production';
export type MockRole = 'visitor' | 'owner' | 'admin';

export interface AppEnv {
  appName: string;
  appEnv: AppEnvName;
  apiBaseUrl: string;
  mockRole: MockRole;
}

export interface RawEnv {
  VITE_APP_NAME?: string;
  VITE_APP_ENV?: string;
  VITE_API_BASE_URL?: string;
  VITE_MOCK_ROLE?: string;
}

const VALID_ENVS: readonly AppEnvName[] = ['development', 'staging', 'production'];
const VALID_ROLES: readonly MockRole[] = ['visitor', 'owner', 'admin'];

/**
 * Environment validation (G2). Development gets safe defaults so `npm run dev`
 * works out of the box; staging/production fail fast on missing/invalid values.
 * Never accept secrets here — only public, client-exposed configuration.
 */
export function loadEnv(raw: RawEnv = import.meta.env as RawEnv): AppEnv {
  const rawEnv = (raw.VITE_APP_ENV ?? '').trim();
  const appEnv: AppEnvName = rawEnv === '' ? 'development' : (rawEnv as AppEnvName);
  if (!VALID_ENVS.includes(appEnv)) {
    throw new Error(`VITE_APP_ENV must be one of: ${VALID_ENVS.join(', ')}`);
  }

  const appName = (raw.VITE_APP_NAME ?? '').trim();
  if (appName === '') {
    if (appEnv === 'development') {
      return validateRole(
        { appName: 'Bizo Pharma', appEnv, apiBaseUrl: '', mockRole: 'owner' },
        raw,
      );
    }
    throw new Error('VITE_APP_NAME is required when VITE_APP_ENV is staging or production');
  }

  const apiBaseUrl = (raw.VITE_API_BASE_URL ?? '').trim();
  if (appEnv !== 'development') {
    if (apiBaseUrl === '') {
      throw new Error(`VITE_API_BASE_URL is required when VITE_APP_ENV=${appEnv}`);
    }
    if (!apiBaseUrl.startsWith('https://')) {
      throw new Error('VITE_API_BASE_URL must use https:// in staging and production');
    }
  }

  return validateRole({ appName, appEnv, apiBaseUrl, mockRole: 'owner' }, raw);
}

function validateRole(env: AppEnv, raw: RawEnv): AppEnv {
  const rawRole = (raw.VITE_MOCK_ROLE ?? 'owner').trim();
  if (!VALID_ROLES.includes(rawRole as MockRole)) {
    throw new Error(`VITE_MOCK_ROLE must be one of: ${VALID_ROLES.join(', ')}`);
  }
  return { ...env, mockRole: rawRole as MockRole };
}
