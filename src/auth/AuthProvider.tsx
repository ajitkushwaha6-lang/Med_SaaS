import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import { loadEnv } from '../config/env';
import { getSupabase } from '../lib/supabase';
import { SessionContext } from './sessionContext';
import { AuthRefreshProvider } from './authRefresh';
import { VISITOR_SESSION, sessionFromMockRole, type Session } from './session';

/**
 * Resolves the real session from Supabase Auth + RLS-visible role tables:
 *   - any active user_roles row        → admin
 *   - active pharmacy_members row      → owner (pharmacyId + verification)
 *   - signed in, no membership yet     → onboarding
 *   - signed out                       → visitor
 *   - Supabase not configured          → mock session from VITE_MOCK_ROLE
 * Role queries that fail (e.g. schema not pushed yet) degrade to 'onboarding'
 * for signed-in users; server-side RLS remains the authority regardless.
 */
async function resolveUserSession(user: User): Promise<Session> {
  const supabase = getSupabase();
  if (!supabase) return VISITOR_SESSION;

  const base = {
    userId: user.id,
    email: user.email ?? null,
    isMock: false,
  };

  try {
    const [rolesRes, membersRes, profileRes] = await Promise.all([
      supabase.from('user_roles').select('id').eq('user_id', user.id).eq('active', true).limit(1),
      supabase
        .from('pharmacy_members')
        .select('pharmacy_id')
        .eq('user_id', user.id)
        .eq('status', 'active')
        .limit(1),
      supabase.from('user_profiles').select('display_name').eq('id', user.id).maybeSingle(),
    ]);

    const displayName = profileRes.data?.display_name ?? '';
    const member = membersRes.data?.[0];

    if (rolesRes.data && rolesRes.data.length > 0) {
      return { ...base, role: 'admin', pharmacyId: null, displayName, verificationStatus: null };
    }

    if (member) {
      const pharmacyRes = await supabase
        .from('pharmacies')
        .select('verification_status, verification_reason')
        .eq('id', member.pharmacy_id)
        .maybeSingle();
      return {
        ...base,
        role: 'owner',
        pharmacyId: member.pharmacy_id,
        displayName,
        verificationStatus: pharmacyRes.data?.verification_status ?? 'pending',
        verificationReason: pharmacyRes.data?.verification_reason ?? null,
      };
    }

    return { ...base, role: 'onboarding', pharmacyId: null, displayName, verificationStatus: null };
  } catch (error) {
    console.warn('[auth] role resolution failed, falling back to onboarding', error);
    return { ...base, role: 'onboarding', pharmacyId: null, displayName: '', verificationStatus: null };
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const supabase = getSupabase();
  const [session, setSession] = useState<Session | null>(supabase ? null : sessionFromMockRole(loadEnv().mockRole));
  const [ready, setReady] = useState(!supabase);

  const refresh = useCallback(async () => {
    if (!supabase) return;
    const {
      data: { user },
    } = await supabase.auth.getUser();
    setSession(user ? await resolveUserSession(user) : VISITOR_SESSION);
  }, [supabase]);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;

    void (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (cancelled) return;
      setSession(user ? await resolveUserSession(user) : VISITOR_SESSION);
      setReady(true);
    })();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      const user = nextSession?.user;
      void (async () => {
        const resolved = user ? await resolveUserSession(user) : VISITOR_SESSION;
        if (!cancelled) setSession(resolved);
      })();
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, [supabase]);

  if (!ready || session === null) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '60vh' }}>
        <CircularProgress aria-label="Loading session" />
      </Box>
    );
  }

  return (
    <SessionContext.Provider value={session}>
      <AuthRefreshProvider value={refresh}>{children}</AuthRefreshProvider>
    </SessionContext.Provider>
  );
}
