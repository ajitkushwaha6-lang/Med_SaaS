import type { MockRole } from '../config/env';

/**
 * UI session role. 'onboarding' = signed-in user with no pharmacy membership
 * yet (must complete the Phase 5 onboarding wizard). Server-side authorization
 * is independent: RLS + SECURITY DEFINER RPCs enforce the real rules.
 */
export type Role = 'visitor' | 'onboarding' | 'owner' | 'admin';

export type VerificationStatus = 'pending' | 'verified' | 'rejected' | 'update_required';

export interface Session {
  role: Role;
  /** Active pharmacy membership, when the user belongs to one. */
  pharmacyId: string | null;
  userId?: string | null;
  email?: string | null;
  displayName?: string;
  verificationStatus?: VerificationStatus | null;
  /** Admin's reason when rejected / update_required. */
  verificationReason?: string | null;
  /** True for the local mock session used when Supabase is not configured. */
  isMock?: boolean;
}

export const VISITOR_SESSION: Session = {
  role: 'visitor',
  pharmacyId: null,
  userId: null,
  email: null,
  displayName: '',
  verificationStatus: null,
  verificationReason: null,
  isMock: false,
};

/**
 * UI-only session used when Supabase is not configured (local scaffolding /
 * CI). NOT authorization — real checks happen server-side (RLS).
 */
export function sessionFromMockRole(role: MockRole): Session {
  const base: Session = { ...VISITOR_SESSION, isMock: true };
  if (role === 'admin') return { ...base, role: 'admin' };
  if (role === 'owner') return { ...base, role: 'owner', pharmacyId: 'demo-pharmacy' };
  return base;
}
