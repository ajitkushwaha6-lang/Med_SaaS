import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';

const pageStyle: CSSProperties = {
  fontFamily: 'Inter, system-ui, sans-serif',
  maxWidth: 480,
  margin: '10vh auto',
  padding: 24,
};

export function AccessDeniedPage() {
  return (
    <div style={pageStyle}>
      <h1 style={{ fontSize: 22 }}>Access denied</h1>
      <p style={{ color: '#555' }}>
        Your current session role does not have access to that area. Sign-in and server-side
        authorization arrive in Phase 5 — this page is UI scaffolding only.
      </p>
      <Link to="/" style={{ color: '#0B6E4F', fontWeight: 600 }}>
        Back to home
      </Link>
    </div>
  );
}
