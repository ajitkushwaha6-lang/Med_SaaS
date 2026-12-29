import type { MockRole } from '../config/env';

export type Role = MockRole;

export interface Session {
  role: Role;
  /** Placeholder tenant id until Phase 5 authentication exists. */
  pharmacyId: string | null;
}

export const VISITOR_SESSION: Session = { role: 'visitor', pharmacyId: null };

/**
 * UI-only session used by route-guard scaffolding until Phase 5.
 * This is NOT authorization — all real checks happen server-side (RLS).
 */
export function sessionFromMockRole(role: MockRole): Session {
  if (role === 'admin') return { role: 'admin', pharmacyId: null };
  if (role === 'owner') return { role: 'owner', pharmacyId: 'demo-pharmacy' };
  return VISITOR_SESSION;
}
