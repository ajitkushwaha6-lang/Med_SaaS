import { Navigate, Route, Routes } from 'react-router-dom';
import { AccessDeniedPage } from '../pages/AccessDeniedPage';
import { LoginPage } from '../pages/LoginPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { OnboardingPage } from '../pages/OnboardingPage';
import { PlaceholderPage } from '../pages/PlaceholderPage';
import { SignupPage } from '../pages/SignupPage';
import { VerificationQueuePage } from '../pages/VerificationQueuePage';
import { ActivityPage } from '../pages/owner/ActivityPage';
import { BatchPage } from '../pages/owner/BatchPage';
import { MedicinesDashboard } from '../pages/owner/DashboardPage';
import { LicencePage } from '../pages/owner/LicencePage';
import { MedicineFormPage } from '../pages/owner/MedicineFormPage';
import { MedicinesPage } from '../pages/owner/MedicinesPage';
import { ProfilePage } from '../pages/owner/ProfilePage';
import { StockPage } from '../pages/owner/StockPage';
import { SupportPage } from '../pages/owner/SupportPage';
import { WebsitePage } from '../pages/owner/WebsitePage';
import { WebsitePreviewPage } from '../pages/owner/WebsitePreviewPage';
import { WebsiteQrPage } from '../pages/owner/WebsiteQrPage';
import { WebsiteVersionsPage } from '../pages/owner/WebsiteVersionsPage';
import { AdminSettingsPage } from '../pages/AdminSettingsPage';
import { MedLandingPage } from '../pages/med/MedLandingPage';
import { PreviewPublicPage } from '../pages/website/PreviewPublicPage';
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
      {/* Bizo marketing landing — bizo.in/med (shop sites arrive at /med/:slug in Phase 7) */}
      <Route path="/med" element={<MedLandingPage />} />

      {/* Root redirects to the marketing landing */}
      <Route index element={<Navigate to="/med" replace />} />

      {/* Experience C — Public pharmacy website (final slug URLs arrive in Phase 7) */}
      <Route element={<PublicShell />}>
        {publicNav
          .filter((item) => item.path !== '')
          .map((item) => (
            <Route key={`public-${item.path}`} path={item.path} element={placeholder(item, '')} />
          ))}

        {/* Phase 5 — authentication & onboarding */}
        <Route path="login" element={<LoginPage />} />
        <Route path="signup" element={<SignupPage />} />
        <Route
          path="onboarding"
          element={
            <RequireRole allow={['onboarding', 'owner']}>
              <OnboardingPage />
            </RequireRole>
          }
        />
        {/* Phase 6 O9 — anonymous share-link preview (tokenized, noindex) */}
        <Route path="preview/:token" element={<PreviewPublicPage />} />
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
        {ownerNav
          .filter(
            (item) =>
              ![
                '',
                'profile',
                'licence',
                'medicines',
                'medicines/new',
                'stock',
                'website',
                'website/preview',
                'website/qr',
                'website/versions',
                'activity',
                'support',
              ].includes(item.path),
          )
          .map((item) => (
            <Route
              key={`owner-${item.path}`}
              path={item.path}
              element={placeholder(item, '/owner')}
            />
          ))}
        {/* Phase 6 — dashboard, profile, licence, catalogue, stock, website, activity, support */}
        <Route index element={<MedicinesDashboard />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route path="licence" element={<LicencePage />} />
        <Route path="medicines" element={<MedicinesPage />} />
        <Route path="medicines/new" element={<MedicineFormPage />} />
        <Route path="medicines/:id" element={<MedicineFormPage />} />
        <Route path="medicines/:id/batch" element={<BatchPage />} />
        <Route path="stock" element={<StockPage />} />
        <Route path="website" element={<WebsitePage />} />
        <Route path="website/preview" element={<WebsitePreviewPage />} />
        <Route path="website/qr" element={<WebsiteQrPage />} />
        <Route path="website/versions" element={<WebsiteVersionsPage />} />
        <Route path="activity" element={<ActivityPage />} />
        <Route path="support" element={<SupportPage />} />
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
        {adminNav
          .filter((item) => !['verification', 'settings'].includes(item.path))
          .map((item) => (
            <Route
              key={`admin-${item.path}`}
              {...(item.path === '' ? { index: true } : { path: item.path })}
              element={placeholder(item, '/admin')}
            />
          ))}
        {/* Phase 5 (A8/A4) — real verification queue */}
        <Route path="verification" element={<VerificationQueuePage />} />
        {/* Phase 7 (A15) — website template CRUD + feature toggles */}
        <Route path="settings" element={<AdminSettingsPage />} />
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
