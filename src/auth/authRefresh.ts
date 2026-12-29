import { createContext, useContext } from 'react';

/**
 * Re-resolves the session from Supabase (roles, membership, verification).
 * Default no-op for tests that inject a static session via SessionProvider.
 */
export type RefreshSession = () => Promise<void>;

const AuthRefreshContext = createContext<RefreshSession>(async () => {});

export const AuthRefreshProvider = AuthRefreshContext.Provider;

export function useRefreshSession(): RefreshSession {
  return useContext(AuthRefreshContext);
}
