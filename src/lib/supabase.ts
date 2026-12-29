import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { loadEnv } from '../config/env';

let client: SupabaseClient | null | undefined;

/**
 * Lazy Supabase browser client (Phase 5). Returns null when the project is
 * not configured (development without VITE_SUPABASE_URL) — callers fall back
 * to the mock session. Only the publishable key ever reaches the browser.
 */
export function getSupabase(): SupabaseClient | null {
  if (client !== undefined) return client;

  const env = loadEnv();
  client =
    env.supabaseUrl !== '' && env.supabasePublishableKey !== ''
      ? createClient(env.supabaseUrl, env.supabasePublishableKey, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
          },
        })
      : null;
  return client;
}

/** Test hook: reset the cached client. */
export function resetSupabaseClient(): void {
  client = undefined;
}
