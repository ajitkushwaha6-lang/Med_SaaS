import { Route, Routes } from 'react-router-dom';
import { AccessDeniedPage } from '../pages/AccessDeniedPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { PlaceholderPage } from '../pages/PlaceholderPage';
import { AdminShell } from '../shells/AdminShell';
import { OwnerShell } from '../shells/OwnerShell';
import { PublicShell } from '../shells/PublicShell';
import { RequireRole } from './RequireRole';
import { adminNav, ownerNav, publicNav, type NavItem } from './nav';

function placeholder(item: NavItem, basePath: string) {
  const routePath = item.path === '' ? basePath : `${basePath}/${item.path}`;
  return (
    <PlaceholderPage title={item.title} prd={item.prd} phase={item.phase} routePath={routePath} />
  );
}

export function AppRoutes() {
  return (
    <Routes>
      {/* Experience C — Public pharmacy website (final slug URLs arrive in Phase 7) */}
      <Route element={<PublicShell />}>
        {publicNav.map((item) => (
          <Route
            key={`public-${item.path}`}
            {...(item.path === '' ? { index: true } : { path: item.path })}
            element={placeholder(item, '')}
          />
        ))}
      </Route>

      {/* Experience B — Pharmacy Owner dashboard */}
      <Route
        path="/owner"
        element={
          <RequireRole allow={['owner']}>
            <OwnerShell />
          </RequireRole>
        }
      >
        {ownerNav.map((item) => (
          <Route
            key={`owner-${item.path}`}
            {...(item.path === '' ? { index: true } : { path: item.path })}
            element={placeholder(item, '/owner')}
          />
        ))}
        <Route
          path="medicines/:id"
          element={
            <PlaceholderPage
              title="Medicine Form (edit)"
              prd="O5"
              phase="Phase 6"
              routePath="/owner/medicines/:id"
            />
          }
        />
        <Route
          path="medicines/:id/batch"
          element={
            <PlaceholderPage
              title="Batch & Expiry Settings"
              prd="O7"
              phase="Phase 6"
              routePath="/owner/medicines/:id/batch"
            />
          }
        />
      </Route>

      {/* Experience A — Super Admin dashboard */}
      <Route
        path="/admin"
        element={
          <RequireRole allow={['admin']}>
            <AdminShell />
          </RequireRole>
        }
      >
        {adminNav.map((item) => (
          <Route
            key={`admin-${item.path}`}
            {...(item.path === '' ? { index: true } : { path: item.path })}
            element={placeholder(item, '/admin')}
          />
        ))}
        <Route
          path="pharmacies/:id"
          element={
            <PlaceholderPage
              title="Pharmacy Detail"
              prd="A16"
              phase="Phase 8"
              routePath="/admin/pharmacies/:id"
            />
          }
        />
      </Route>

      <Route path="/access-denied" element={<AccessDeniedPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
