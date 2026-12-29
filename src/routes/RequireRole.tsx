import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useSession } from '../auth/sessionContext';
import type { Role } from '../auth/session';

/**
 * UI scaffolding only (Phase 3). This client-side guard shapes navigation;
 * it is NOT a substitute for server-side authorization or Supabase RLS,
 * which arrive in Phase 5.
 */
export function RequireRole({ allow, children }: { allow: readonly Role[]; children: ReactNode }) {
  const session = useSession();
  const location = useLocation();

  if (!allow.includes(session.role)) {
    return <Navigate to="/access-denied" replace state={{ from: location.pathname }} />;
  }

  return <>{children}</>;
}
