import React, { useState, useEffect, Suspense } from 'react';
import { Routes, Route, Navigate, useParams } from 'react-router-dom';
import { Navbar } from '../common/Navbar';
import { AdminProtectedRoute } from './AdminProtectedRoute';
import { AdminUserManagementModal } from './AdminUserManagementModal';
import { AuthorUser, subscribeAuthState } from '../../services/firebase';

const Dashboard = React.lazy(() => import('../dashboard/Dashboard').then((m) => ({ default: m.Dashboard })));
const StudioEditor = React.lazy(() => import('../studio/StudioEditor').then((m) => ({ default: m.StudioEditor })));
const AdminAuthPage = React.lazy(() => import('../../pages/AdminAuthPage').then((m) => ({ default: m.AdminAuthPage })));

const LoadingFallback: React.FC = () => (
  <div className="min-h-screen bg-slate-50 flex items-center justify-center font-['Plus_Jakarta_Sans',sans-serif]">
    <div className="flex flex-col items-center gap-3 p-6 bg-white border border-slate-200 rounded-3xl shadow-lg">
      <div className="w-8 h-8 rounded-full border-3 border-slate-200 border-t-[#0c3c60] animate-spin" />
      <span className="text-xs font-bold text-slate-700">Verifying Creator Permissions...</span>
    </div>
  </div>
);

const StudioRedirect: React.FC = () => {
  const { demoId } = useParams<{ demoId: string }>();
  return <Navigate to={demoId ? `/admin/editor/${demoId}` : '/admin'} replace />;
};

export const AdminAuthLayout: React.FC = () => {
  const [user, setUser] = useState<AuthorUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isUserManagementModalOpen, setIsUserManagementModalOpen] = useState(false);

  useEffect(() => {
    let initialLoad = true;
    const unsub = subscribeAuthState((u) => {
      setUser(u);
      if (initialLoad) {
        initialLoad = false;
        setAuthLoading(false);
      }
    });
    return () => unsub();
  }, []);

  if (authLoading) {
    return <LoadingFallback />;
  }

  return (
    <Suspense fallback={<LoadingFallback />}>
      <Routes>
        {/* Admin Login Route */}
        <Route
          path="login"
          element={<AdminAuthPage onSuccess={(u) => setUser(u)} />}
        />

        {/* Studio Editor Route */}
        <Route
          path="editor/:demoId"
          element={
            <AdminProtectedRoute user={user}>
              <div className="min-h-screen bg-slate-100 text-slate-900">
                <StudioEditor />
                <AdminUserManagementModal
                  isOpen={isUserManagementModalOpen}
                  onClose={() => setIsUserManagementModalOpen(false)}
                />
              </div>
            </AdminProtectedRoute>
          }
        />

        {/* Aliases & Redirects */}
        <Route path="studio/:demoId" element={<StudioRedirect />} />

        {/* Dashboard Workspace */}
        <Route
          path="*"
          element={
            <AdminProtectedRoute user={user}>
              <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col font-['Plus_Jakarta_Sans',sans-serif]">
                <Navbar
                  user={user}
                  onOpenAuth={() => setIsAuthModalOpen(true)}
                  onOpenUserManagement={() => setIsUserManagementModalOpen(true)}
                />
                <main className="flex-1">
                  <Dashboard
                    user={user}
                    onOpenAuth={() => setIsAuthModalOpen(true)}
                  />
                </main>

                <AdminUserManagementModal
                  isOpen={isUserManagementModalOpen}
                  onClose={() => setIsUserManagementModalOpen(false)}
                />
              </div>
            </AdminProtectedRoute>
          }
        />
      </Routes>
    </Suspense>
  );
};
