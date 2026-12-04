import { useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import AppLoader from '../components/AppLoader';
import { evaluateSubscriptionAccess, SubscriptionSettings } from '../utils/multiTenantService';
import SubscriptionPage from '../pages/SubscriptionPage';
import { PolicyOnboardingFlow } from './PolicyOnboardingFlow';

export function ProtectedRoute() {
  const { user, shopProfile, loading, isMasterAdmin, updateProfileData } = useAuth();
  const location = useLocation();
  const [, setTick] = useState(0);
  const [subscriptionSystemEnabled, setSubscriptionSystemEnabled] = useState<boolean>(true);
  const [pendingOnboardingFlag, setPendingOnboardingFlag] = useState<boolean>(() => {
    try {
      return localStorage.getItem('hf_policy_onboarding_pending') === 'true';
    } catch {
      return false;
    }
  });

  // Listen in real-time to the Super Admin Master Subscription Toggle (system/subscription_settings)
  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'system', 'subscription_settings'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<SubscriptionSettings>;
          setSubscriptionSystemEnabled(data.subscriptionSystemEnabled !== false);
        } else {
          setSubscriptionSystemEnabled(true);
        }
      },
      () => {}
    );
    return () => unsub();
  }, []);

  // Listen for manual replay trigger from Store Settings or Login Sign-Up
  useEffect(() => {
    const syncFlag = () => {
      try {
        setPendingOnboardingFlag(localStorage.getItem('hf_policy_onboarding_pending') === 'true');
      } catch {
        setPendingOnboardingFlag(false);
      }
    };
    syncFlag();
    window.addEventListener('hf_policy_onboarding_changed', syncFlag);
    return () => window.removeEventListener('hf_policy_onboarding_changed', syncFlag);
  }, [user?.uid]);

  // Re-evaluate time-based trial or monthly subscription expiry every 30 seconds while tab is open
  useEffect(() => {
    const timer = setInterval(() => {
      setTick((t) => t + 1);
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  if (loading && !user) return <AppLoader isLoading={true} />;

  if (!user) return <Navigate to="/login" replace />;

  // Super Admin credentials have exclusive access to Admin Panel (/super-admin); POS is not available
  if (isMasterAdmin && location.pathname !== '/super-admin') {
    return <Navigate to="/super-admin" replace />;
  }

  // 1. Sequential 3-Step Policy Consent & Animated Welcome to HISAABFLOW Onboarding Gate for New Sign-Ups
  const needsPolicyOnboarding =
    !isMasterAdmin &&
    (pendingOnboardingFlag || shopProfile?.policiesAccepted === false);

  if (needsPolicyOnboarding) {
    return (
      <PolicyOnboardingFlow
        shopName={shopProfile?.shopName}
        ownerName={shopProfile?.ownerName || user.displayName || undefined}
        onComplete={async () => {
          const acceptedAt = new Date().toISOString();
          try {
            localStorage.removeItem('hf_policy_onboarding_pending');
            localStorage.setItem('hf_policies_accepted_at', acceptedAt);
          } catch {}
          setPendingOnboardingFlag(false);
          try {
            await updateProfileData({
              policiesAccepted: true,
              policiesAcceptedAt: acceptedAt,
            });
          } catch {
            // ignore offline error
          }
        }}
      />
    );
  }

  // 2. Enforce Subscription & Free Trial Gate for client accounts (only when Super Toggle is ON)
  if (!isMasterAdmin && subscriptionSystemEnabled) {
    const access = evaluateSubscriptionAccess(
      shopProfile,
      isMasterAdmin,
      subscriptionSystemEnabled
    );
    if (access.isLocked) {
      return <SubscriptionPage />;
    }
  }

  return <Outlet />;
}

export function PublicRoute() {
  const { user, loading, isMasterAdmin } = useAuth();

  if (loading && !user) return <AppLoader isLoading={true} />;

  if (user) return <Navigate to={isMasterAdmin ? '/super-admin' : '/dashboard'} replace />;

  return <Outlet />;
}
