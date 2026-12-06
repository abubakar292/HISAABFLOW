import React, { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ToastProvider } from './contexts/ToastContext';
import { ConfirmProvider } from './contexts/ConfirmContext';
import { LanguageProvider } from './contexts/LanguageContext';
import { ProtectedRoute, PublicRoute } from './components/ProtectedRoute';
import AppLoader from './components/AppLoader';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import PurchaseMobilePage from './pages/PurchaseMobilePage';
import MobilesStockPage from './pages/MobilesStockPage';
import MobileSalesPage from './pages/MobileSalesPage';
import QuickSalePage from './pages/QuickSalePage';
import BillsHistoryPage from './pages/BillsHistoryPage';
import ExpensesPage from './pages/ExpensesPage';
import KhataPage from './pages/KhataPage';
import CustomerLedgerPage from './pages/CustomerLedgerPage';
import SuppliersPage from './pages/SuppliersPage';
import SupplierLedgerPage from './pages/SupplierLedgerPage';
import ImeiCheckerPage from './pages/ImeiCheckerPage';
import InventoryValuationPage from './pages/InventoryValuationPage';
import SettingsPage from './pages/SettingsPage';
import SuperAdminPage from './pages/SuperAdminPage';
import Layout from './components/layout/Layout';
import { pinLockService } from './utils/pinLockService';
import { PinLockOverlay } from './components/PinLockOverlay';
import { PublicPrivacyPolicyPage } from './components/PolicyOnboardingFlow';
import DeleteAccountPage from './pages/DeleteAccountPage';
import PlayStoreKitPage from './pages/PlayStoreKitPage';

function PinLockGate({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const activeEmail = user?.email || '';

  const [isLocked, setIsLocked] = useState(() => {
    if (!activeEmail) return false;
    return pinLockService.isEnabled(activeEmail) && !pinLockService.isSessionUnlocked(activeEmail);
  });

  useEffect(() => {
    const handleLockStateChange = () => {
      if (!activeEmail) {
        setIsLocked(false);
        return;
      }
      setIsLocked(
        pinLockService.isEnabled(activeEmail) && !pinLockService.isSessionUnlocked(activeEmail)
      );
    };
    handleLockStateChange();
    window.addEventListener('hisaabflow_lock_state_changed', handleLockStateChange);
    return () => window.removeEventListener('hisaabflow_lock_state_changed', handleLockStateChange);
  }, [activeEmail]);

  return (
    <>
      {Boolean(user && activeEmail && isLocked) && (
        <PinLockOverlay onUnlock={() => setIsLocked(false)} />
      )}
      {children}
    </>
  );
}

function AppBootstrap({ children }: { children: React.ReactNode }) {
  // Allow loader to spin 3-4 cycles (~2.8 seconds) on initial launch
  const [minSpinsCompleted, setMinSpinsCompleted] = useState(false);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));

  useEffect(() => {
    document.documentElement.classList.remove('dark');
    document.body?.classList.remove('dark');
    document.documentElement.style.colorScheme = 'light';
    try {
      localStorage.removeItem('hisaabflow_theme');
    } catch {}

    // 3-4 full rotations of loader (1.4s per rotation = ~2.8s)
    const spinTimer = setTimeout(() => {
      setMinSpinsCompleted(true);
    }, 2800);

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Hide the Android TWA bottom purple navigation bar stripe (full-screen immersive mode)
    const engageAndroidImmersiveFullscreen = () => {
      try {
        const isAndroid = /Android/i.test(navigator.userAgent);
        const isTwaOrStandalone =
          document.referrer.includes('android-app://') ||
          window.matchMedia('(display-mode: standalone)').matches ||
          window.matchMedia('(display-mode: fullscreen)').matches;

        if (!isAndroid && !isTwaOrStandalone) return;
        if (document.fullscreenElement) return;

        const docEl = document.documentElement as HTMLElement & {
          webkitRequestFullscreen?: (options?: FullscreenOptions) => Promise<void>;
        };
        if (typeof docEl.requestFullscreen === 'function') {
          docEl.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
        } else if (typeof docEl.webkitRequestFullscreen === 'function') {
          docEl.webkitRequestFullscreen({ navigationUI: 'hide' }).catch(() => {});
        }
      } catch {
        // Ignore if blocked by browser policy
      }
    };

    // In Android Chrome, requestFullscreen requires transient user activation which is only granted on click/touchend/pointerup (not touchstart/pointerdown)
    window.addEventListener('click', engageAndroidImmersiveFullscreen);
    window.addEventListener('touchend', engageAndroidImmersiveFullscreen);
    window.addEventListener('pointerup', engageAndroidImmersiveFullscreen);

    return () => {
      clearTimeout(spinTimer);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('click', engageAndroidImmersiveFullscreen);
      window.removeEventListener('touchend', engageAndroidImmersiveFullscreen);
      window.removeEventListener('pointerup', engageAndroidImmersiveFullscreen);
    };
  }, []);

  // Show loader if 3-4 spins haven't completed yet OR if internet is not present
  const shouldShowLoader = !minSpinsCompleted || !isOnline;

  useEffect(() => {
    const win = window as unknown as { __hfAppBootComplete?: boolean };
    win.__hfAppBootComplete = !shouldShowLoader;
    if (!shouldShowLoader) {
      window.dispatchEvent(new CustomEvent('hisaabflow_boot_complete'));
    }
  }, [shouldShowLoader]);

  return (
    <>
      <AppLoader isLoading={shouldShowLoader} />
      {!shouldShowLoader && (
        <PinLockGate>
          {children}
        </PinLockGate>
      )}
    </>
  );
}

function OptionalFeatureRoute({
  feature,
  children,
}: {
  feature: 'enableImeiCheck' | 'enableSupplierKhata';
  children: React.ReactNode;
}) {
  const { shopProfile, loading } = useAuth();
  if (loading) return null;
  if (!shopProfile?.[feature]) {
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children}</>;
}

export default function App() {
  return (
    <LanguageProvider>
      <ToastProvider>
        <ConfirmProvider>
          <AuthProvider>
            <AppBootstrap>
            <Router>
            <Routes>
              <Route path="/privacy-policy" element={<PublicPrivacyPolicyPage />} />
              <Route path="/delete-account" element={<DeleteAccountPage />} />
              <Route path="/delete-data" element={<DeleteAccountPage />} />
              <Route path="/play-store-kit" element={<PlayStoreKitPage />} />

              <Route element={<PublicRoute />}>
                <Route path="/login" element={<LoginPage />} />
              </Route>

              <Route element={<ProtectedRoute />}>
                <Route element={<Layout />}>
                  <Route path="/dashboard" element={<DashboardPage />} />
                  <Route path="/purchase-mobile" element={<PurchaseMobilePage />} />
                  <Route path="/mobiles-stock" element={<MobilesStockPage />} />
                  <Route
                    path="/imei-checker"
                    element={
                      <OptionalFeatureRoute feature="enableImeiCheck">
                        <ImeiCheckerPage />
                      </OptionalFeatureRoute>
                    }
                  />
                  <Route path="/quick-sale" element={<QuickSalePage />} />
                  <Route path="/mobile-sales" element={<MobileSalesPage />} />
                  <Route path="/bills-history" element={<BillsHistoryPage />} />
                  <Route path="/expenses" element={<ExpensesPage />} />
                  <Route path="/khata" element={<KhataPage />} />
                  <Route path="/khata/:id" element={<CustomerLedgerPage />} />
                  <Route
                    path="/suppliers"
                    element={
                      <OptionalFeatureRoute feature="enableSupplierKhata">
                        <SuppliersPage />
                      </OptionalFeatureRoute>
                    }
                  />
                  <Route
                    path="/suppliers/:id"
                    element={
                      <OptionalFeatureRoute feature="enableSupplierKhata">
                        <SupplierLedgerPage />
                      </OptionalFeatureRoute>
                    }
                  />
                  <Route path="/inventory-valuation" element={<InventoryValuationPage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route path="/super-admin" element={<SuperAdminPage />} />
                  <Route path="/" element={<Navigate to="/dashboard" replace />} />
                </Route>
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Router>
        </AppBootstrap>
      </AuthProvider>
      </ConfirmProvider>
    </ToastProvider>
    </LanguageProvider>
  );
}
