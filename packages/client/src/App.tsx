import React, { useEffect, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useParams, useLocation } from 'react-router-dom';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { APP_GA_MEASUREMENT_ID } from '@serverless-tour/common';

declare global {
  interface Window {
    dataLayer?: any[];
    gtag?: (...args: any[]) => void;
  }
}

const AnalyticsTracker: React.FC = () => {
  const location = useLocation();

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.gtag !== 'function') return;
    // Skip query strings on admin routes (may include redirect targets)
    const pagePath = location.pathname.startsWith('/admin')
      ? location.pathname
      : location.pathname + location.search;
    window.gtag('config', APP_GA_MEASUREMENT_ID, {
      page_path: pagePath
    });
  }, [location]);

  return null;
};

// Lazy loaded page components
const PublicLandingPage = React.lazy(() =>
  import('./pages/PublicLandingPage').then((m) => ({ default: m.PublicLandingPage }))
);
const PublicTourPlayer = React.lazy(() =>
  import('./components/player/PublicTourPlayer').then((m) => ({ default: m.PublicTourPlayer }))
);
const AdminAuthLayout = React.lazy(() =>
  import('./components/admin/AdminAuthLayout').then((m) => ({ default: m.AdminAuthLayout }))
);
const PrivacyPolicyPage = React.lazy(() =>
  import('./pages/PrivacyPolicyPage').then((m) => ({ default: m.PrivacyPolicyPage }))
);
const TermsPage = React.lazy(() =>
  import('./pages/TermsPage').then((m) => ({ default: m.TermsPage }))
);

const StudioRedirect: React.FC = () => {
  const { demoId } = useParams<{ demoId: string }>();
  return <Navigate to={demoId ? `/admin/editor/${demoId}` : '/admin'} replace />;
};

const LoadingFallback = () => (
  <div className="min-h-screen bg-[#f8fafc] flex flex-col items-center justify-center font-['Plus_Jakarta_Sans',sans-serif]">
    <div className="flex flex-col items-center gap-4">
      <img src="/rsamdio.webp" alt="Rotaract South Asia MDIO" className="h-9 w-auto max-w-[80vw] object-contain" />
      <div className="w-7 h-7 rounded-full border-3 border-slate-200 border-t-[#0c3c60] animate-spin" />
    </div>
  </div>
);

export const App: React.FC = () => {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AnalyticsTracker />
        <Suspense fallback={<LoadingFallback />}>
          <Routes>
            {/* ================= 1. Public Landing Page (Showcase of Published Demos) ================= */}
            <Route path="/" element={<PublicLandingPage />} />

            {/* ================= 2. Public Player Routes (Legacy /view/) ================= */}
            <Route path="/view/:demoId" element={<PublicTourPlayer />} />

            {/* ================= 3. Admin & Creator Studio Routes (Lazy Loaded with Isolated Auth) ================= */}
            <Route path="/admin/*" element={<AdminAuthLayout />} />
            <Route path="/studio/:demoId" element={<StudioRedirect />} />

            {/* ================= 4. Legal & Policy Pages ================= */}
            <Route path="/privacy" element={<PrivacyPolicyPage />} />
            <Route path="/terms" element={<TermsPage />} />

            {/* ================= 5. Clean Root Vanity Slug Route (e.g. /my-guide-slug) ================= */}
            <Route path="/:demoId" element={<PublicTourPlayer />} />

            {/* Fallback to Public Landing */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </ErrorBoundary>
  );
};

