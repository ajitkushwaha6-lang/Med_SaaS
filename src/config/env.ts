export type AppEnvName = 'development' | 'staging' | 'production';
export type MockRole = 'visitor' | 'owner' | 'admin';

export interface AppEnv {
  appName: string;
  appEnv: AppEnvName;
  apiBaseUrl: string;
  mockRole: MockRole;
  /** Supabase project URL ('' = not configured → dev mock session fallback). */
  supabaseUrl: string;
  /** Publishable (anon) key — safe for browser exposure by design. */
  supabasePublishableKey: string;
  /** JWKS endpoint for token verification ('' = derive from supabaseUrl). */
  supabaseJwksUrl: string;
}

export interface RawEnv {
  VITE_APP_NAME?: string;
  VITE_APP_ENV?: string;
  VITE_API_BASE_URL?: string;
  VITE_MOCK_ROLE?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  VITE_SUPABASE_JWKS_URL?: string;
}

const VALID_ENVS: readonly AppEnvName[] = ['development', 'staging', 'production'];
const VALID_ROLES: readonly MockRole[] = ['visitor', 'owner', 'admin'];

const BASE_ENV: Pick<
  AppEnv,
  'appName' | 'appEnv' | 'apiBaseUrl' | 'mockRole' | 'supabaseUrl' | 'supabasePublishableKey' | 'supabaseJwksUrl'
> = {
  appName: 'Bizo Pharma',
  appEnv: 'development',
  apiBaseUrl: '',
  mockRole: 'owner',
  supabaseUrl: '',
  supabasePublishableKey: '',
  supabaseJwksUrl: '',
};

/**
 * Environment validation (G2, extended Phase 5). Development gets safe
 * defaults so `npm run dev` works out of the box; staging/production fail
 * fast on missing/invalid values. Never accept secrets here — only public,
 * client-exposed configuration (Supabase publishable key included).
 */
export function loadEnv(raw: RawEnv = import.meta.env as RawEnv): AppEnv {
  const rawEnv = (raw.VITE_APP_ENV ?? '').trim();
  const appEnv: AppEnvName = rawEnv === '' ? 'development' : (rawEnv as AppEnvName);
  if (!VALID_ENVS.includes(appEnv)) {
    throw new Error(`VITE_APP_ENV must be one of: ${VALID_ENVS.join(', ')}`);
  }

  const appName = (raw.VITE_APP_NAME ?? '').trim();
  if (appName === '' && appEnv !== 'development') {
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

  const supabaseUrl = (raw.VITE_SUPABASE_URL ?? '').trim();
  const supabasePublishableKey = (raw.VITE_SUPABASE_PUBLISHABLE_KEY ?? '').trim();
  const supabaseJwksUrl = (raw.VITE_SUPABASE_JWKS_URL ?? '').trim();

  if (appEnv !== 'development') {
    if (supabaseUrl === '') {
      throw new Error(`VITE_SUPABASE_URL is required when VITE_APP_ENV=${appEnv}`);
    }
    if (supabasePublishableKey === '') {
      throw new Error(`VITE_SUPABASE_PUBLISHABLE_KEY is required when VITE_APP_ENV=${appEnv}`);
    }
  }
  const isLocalHttp = (url: string): boolean =>
    appEnv === 'development' && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(url);

  if (supabaseUrl !== '' && !supabaseUrl.startsWith('https://') && !isLocalHttp(supabaseUrl)) {
    throw new Error('VITE_SUPABASE_URL must use https:// (http allowed for localhost in development)');
  }
  if (supabaseJwksUrl !== '' && !supabaseJwksUrl.startsWith('https://') && !isLocalHttp(supabaseJwksUrl)) {
    throw new Error('VITE_SUPABASE_JWKS_URL must use https://');
  }

  return validateRole({
    ...BASE_ENV,
    appName: appName === '' ? BASE_ENV.appName : appName,
    appEnv,
    apiBaseUrl,
    supabaseUrl,
    supabasePublishableKey,
    supabaseJwksUrl:
      supabaseJwksUrl !== ''
        ? supabaseJwksUrl
        : supabaseUrl !== ''
          ? `${supabaseUrl}/auth/v1/.well-known/jwks.json`
          : '',
  }, raw);
}

function validateRole(env: AppEnv, raw: RawEnv): AppEnv {
  const rawRole = (raw.VITE_MOCK_ROLE ?? 'owner').trim();
  if (!VALID_ROLES.includes(rawRole as MockRole)) {
    throw new Error(`VITE_MOCK_ROLE must be one of: ${VALID_ROLES.join(', ')}`);
  }
  return { ...env, mockRole: rawRole as MockRole };
}
