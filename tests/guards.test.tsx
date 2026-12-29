import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { SessionProvider } from '../src/auth/SessionProvider';
import type { Session } from '../src/auth/session';
import { AppRoutes } from '../src/routes';

function renderWithSession(session: Session, initialPath: string) {
  return render(
    <SessionProvider value={session}>
      <MemoryRouter initialEntries={[initialPath]}>
        <AppRoutes />
      </MemoryRouter>
    </SessionProvider>,
  );
}

const visitor: Session = { role: 'visitor', pharmacyId: null };
const owner: Session = { role: 'owner', pharmacyId: 'demo-pharmacy' };
const admin: Session = { role: 'admin', pharmacyId: null };

describe('route guards (UI scaffolding only)', () => {
  it('redirects / to the /med marketing landing for visitors', () => {
    renderWithSession(visitor, '/');
    expect(screen.getByText(/your pharmacy’s own website/i)).toBeInTheDocument();
    expect(screen.getByText(/medical advice/i)).toBeInTheDocument();
  });

  it('redirects visitors from /owner to access denied', () => {
    renderWithSession(visitor, '/owner');
    expect(screen.getByRole('heading', { name: /access denied/i })).toBeInTheDocument();
  });

  it('allows owners into the owner shell', () => {
    renderWithSession(owner, '/owner');
    // No configured Supabase in tests → shell falls back to the generic name.
    expect(screen.getByText('My Pharmacy')).toBeInTheDocument();
    expect(screen.getAllByText('Dashboard Overview').length).toBeGreaterThan(0);
  });

  it('redirects owners from /admin to access denied', () => {
    renderWithSession(owner, '/admin');
    expect(screen.getByRole('heading', { name: /access denied/i })).toBeInTheDocument();
  });

  it('allows admins into the admin shell', () => {
    renderWithSession(admin, '/admin');
    expect(screen.getByText('Bizo Pharma — Super Admin')).toBeInTheDocument();
    expect(screen.getAllByText('Overview').length).toBeGreaterThan(0);
  });

  it('shows not found for unknown routes', () => {
    renderWithSession(visitor, '/definitely-not-a-route');
    expect(screen.getByRole('heading', { name: /page not found/i })).toBeInTheDocument();
  });
});
