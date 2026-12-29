import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';

const pageStyle: CSSProperties = {
  fontFamily: 'Inter, system-ui, sans-serif',
  maxWidth: 480,
  margin: '10vh auto',
  padding: 24,
};

export function NotFoundPage() {
  return (
    <div style={pageStyle}>
      <h1 style={{ fontSize: 22 }}>Page not found</h1>
      <p style={{ color: '#555' }}>This route does not exist in the Bizo Pharma prototype.</p>
      <Link to="/" style={{ color: '#0B6E4F', fontWeight: 600 }}>
        Back to home
      </Link>
    </div>
  );
}
