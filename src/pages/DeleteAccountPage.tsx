import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Trash2,
  AlertTriangle,
  ShieldCheck,
  CheckCircle2,
  Download,
  UserX,
  Database,
  Lock,
  Mail,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { Button } from '../components/ui/Button';
import { purgeAllShopDataForAccount, clearAllLocalDbCaches } from '../lib/supabaseDb';
import { downloadShopBackupLocally } from '../utils/googleDriveBackup';
import { collection, getDocs } from 'firebase/firestore';
import { db } from '../lib/firebase';

export default function DeleteAccountPage() {
  const navigate = useNavigate();
  const { user, shopProfile, logout } = useAuth();
  const { success, error, toast } = useToast();

  // State for logged-in instant account deletion
  const [confirmText, setConfirmText] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [isDownloadingBackup, setIsDownloadingBackup] = useState(false);

  // State for logged-out self-service web account deletion (Google Play requirement)
  const [emailInput, setEmailInput] = useState('');
  const [reasonInput, setReasonInput] = useState('');
  const [webConfirmText, setWebConfirmText] = useState('');
  const [isWebDeleting, setIsWebDeleting] = useState(false);
  const [deletionSuccessInfo, setDeletionSuccessInfo] = useState<string | null>(null);

  const handleDownloadBackupBeforeDelete = async () => {
    if (!shopProfile?.shopId) return;
    setIsDownloadingBackup(true);
    try {
      const total = await downloadShopBackupLocally(shopProfile);
      success(`Downloaded offline backup (${total} records) before deletion.`);
    } catch {
      error('Could not download backup file.');
    } finally {
      setIsDownloadingBackup(false);
    }
  };

  const handleDeleteAuthenticatedAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.email) return;

    if (confirmText.trim().toUpperCase() !== 'DELETE') {
      error('Please type DELETE in the confirmation box to permanently delete your account.');
      return;
    }

    setIsDeleting(true);
    try {
      const targetEmail = user.email.toLowerCase().trim();
      const targetUid = user.uid;
      const targetShopId = shopProfile?.shopId || (targetUid ? `shop_${targetUid.slice(0, 8)}` : '');

      await purgeAllShopDataForAccount(targetEmail, targetUid, targetShopId);
      clearAllLocalDbCaches();
      setDeletionSuccessInfo(targetEmail);
      success('Your store account and all associated cloud data have been permanently deleted.');
      await logout();
    } catch (err: any) {
      error(err.message || 'Failed to delete account. Please try again.');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleWebAccountDeletion = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmail = emailInput.toLowerCase().trim();
    if (!targetEmail || !targetEmail.includes('@')) {
      error('Please enter your registered store email address.');
      return;
    }
    if (webConfirmText.trim().toUpperCase() !== 'DELETE') {
      error('Please type DELETE to confirm permanent account and data deletion.');
      return;
    }

    setIsWebDeleting(true);
    try {
      // Locate any matching user or shop profile by email
      let matchedUid: string | undefined;
      let matchedShopId: string | undefined;

      try {
        const usersSnap = await getDocs(collection(db, 'users'));
        usersSnap.docs.forEach((d) => {
          const data = d.data();
          const docEmail = String(data?.email || data?.ownerEmail || '').toLowerCase().trim();
          if (docEmail === targetEmail) {
            matchedUid = d.id;
            matchedShopId = data?.shopId;
          }
        });

        const shopsSnap = await getDocs(collection(db, 'shops'));
        shopsSnap.docs.forEach((d) => {
          const data = d.data();
          const docEmail = String(data?.ownerEmail || data?.email || '').toLowerCase().trim();
          if (docEmail === targetEmail) {
            matchedUid = matchedUid || data?.ownerUid || d.id;
            matchedShopId = matchedShopId || data?.shopId;
          }
        });
      } catch {
        // Proceed with email-based purge even if lookup has no prior index
      }

      await purgeAllShopDataForAccount(targetEmail, matchedUid, matchedShopId);
      setDeletionSuccessInfo(targetEmail);
      setEmailInput('');
      setReasonInput('');
      setWebConfirmText('');
      toast('Account and all store records permanently deleted.', 'success');
    } catch (err: any) {
      error(err.message || 'Could not process account deletion request.');
    } finally {
      setIsWebDeleting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-gray-900 py-5 sm:py-8 px-3.5 sm:px-6">
      <div className="max-w-3xl mx-auto space-y-5 sm:space-y-6">
        {/* Top Brand Bar */}
        <div className="bg-white rounded-2xl border border-gray-200/80 shadow-xs p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/logo.png"
              alt="HISAABFLOW"
              className="w-10 h-10 rounded-xl object-contain shrink-0 border border-gray-100 p-1"
            />
            <div className="min-w-0">
              <h1 className="text-base sm:text-xl font-black text-gray-900 tracking-tight truncate">
                HISAABFLOW — Manage & Delete Account
              </h1>
              <p className="text-xs text-[#522D60] font-bold">
                Official Account & Store Data Deletion Portal (com.hisaabflow.pos)
              </p>
            </div>
          </div>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => navigate(user ? '/settings' : '/login')}
            className="w-full sm:w-auto shrink-0 justify-center text-xs font-bold"
          >
            <ArrowLeft className="w-3.5 h-3.5 mr-1.5" />
            {user ? 'Back to Store Settings' : 'Back to App'}
          </Button>
        </div>

        {/* Success Banner after deletion */}
        {deletionSuccessInfo && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 sm:p-5 flex items-start gap-3.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="text-sm font-extrabold text-emerald-900">
                Account & Store Data Permanently Deleted
              </h2>
              <p className="text-xs text-emerald-800 leading-relaxed">
                All account credentials, shop profile settings, mobile inventory, sales invoices,
                expenses, and Khata ledgers associated with <strong>{deletionSuccessInfo}</strong>{' '}
                have been permanently erased from HisaabFlow cloud servers.
              </p>
            </div>
          </div>
        )}

        {/* Section 1: Active Account Deletion Action (In-App or Web Self-Service) */}
        <div className="bg-white rounded-2xl border border-rose-200/90 shadow-xs overflow-hidden">
          <div className="px-4 sm:px-6 py-4 bg-rose-50/70 border-b border-rose-100 flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
              <UserX className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-gray-900">
                {user
                  ? `Delete Authenticated Store Account (${user.email})`
                  : 'Request Immediate Account & Data Deletion'}
              </h2>
              <p className="text-xs text-gray-600">
                Permanently erase your HisaabFlow account and 100% of your store records
              </p>
            </div>
          </div>

          <div className="p-4 sm:p-6 space-y-5">
            {user ? (
              <>
                <div className="p-3.5 sm:p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div className="text-xs text-amber-900 space-y-1">
                    <p className="font-bold">
                      Signed in as {shopProfile?.shopName || 'Store Owner'} ({user.email})
                    </p>
                    <p className="leading-relaxed">
                      Before deleting your account, we recommend downloading a complete offline JSON
                      backup of your inventory, bills, and Khata ledgers. Once deleted, cloud data
                      cannot be recovered.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={handleDownloadBackupBeforeDelete}
                    disabled={isDownloadingBackup}
                    isLoading={isDownloadingBackup}
                    className="text-xs font-bold"
                  >
                    <Download className="w-3.5 h-3.5 mr-1.5" />
                    Download Offline Backup (.json) First
                  </Button>
                </div>

                <form onSubmit={handleDeleteAuthenticatedAccount} className="space-y-4 pt-2 border-t border-gray-100">
                  <div>
                    <label className="block text-xs font-bold text-gray-800 mb-1.5">
                      Type <span className="text-rose-600 font-black">DELETE</span> to confirm permanent deletion
                    </label>
                    <input
                      type="text"
                      required
                      value={confirmText}
                      onChange={(e) => setConfirmText(e.target.value)}
                      placeholder="Type DELETE in capital letters"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 bg-white focus:outline-none focus:border-rose-600 focus:ring-1 focus:ring-rose-600"
                    />
                  </div>

                  <Button
                    type="submit"
                    variant="danger"
                    disabled={isDeleting || confirmText.trim().toUpperCase() !== 'DELETE'}
                    isLoading={isDeleting}
                    className="w-full sm:w-auto justify-center text-xs sm:text-sm font-bold"
                  >
                    <Trash2 className="w-4 h-4 mr-1.5" />
                    Permanently Delete My Account & Store Data
                  </Button>
                </form>
              </>
            ) : (
              <form onSubmit={handleWebAccountDeletion} className="space-y-4">
                <p className="text-xs text-gray-600 leading-relaxed">
                  Enter the email address registered with your <strong>HISAABFLOW</strong> account to
                  permanently delete your account profile and all associated store data without
                  needing to open the mobile app.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Registered Account Email <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        value={emailInput}
                        onChange={(e) => setEmailInput(e.target.value)}
                        placeholder="shopowner@example.com"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 bg-white focus:outline-none focus:border-[#522D60] focus:ring-1 focus:ring-[#522D60]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Type <span className="text-rose-600 font-black">DELETE</span> to Confirm <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={webConfirmText}
                      onChange={(e) => setWebConfirmText(e.target.value)}
                      placeholder="Type DELETE"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 bg-white focus:outline-none focus:border-rose-600 focus:ring-1 focus:ring-rose-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Reason for Deletion (Optional)
                  </label>
                  <input
                    type="text"
                    value={reasonInput}
                    onChange={(e) => setReasonInput(e.target.value)}
                    placeholder="e.g. Closing shop or switching accounts"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 bg-white focus:outline-none focus:border-[#522D60] focus:ring-1 focus:ring-[#522D60]"
                  />
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
                  <Button
                    type="submit"
                    variant="danger"
                    disabled={
                      isWebDeleting ||
                      !emailInput.trim() ||
                      webConfirmText.trim().toUpperCase() !== 'DELETE'
                    }
                    isLoading={isWebDeleting}
                    className="w-full sm:w-auto justify-center text-xs sm:text-sm font-bold"
                  >
                    <Trash2 className="w-4 h-4 mr-1.5" />
                    Delete Account & All Store Data
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>

        {/* Section 2: Step-by-Step Instructions for Google Play Users */}
        <div className="bg-white rounded-2xl border border-gray-200/80 shadow-xs p-4 sm:p-6 space-y-4">
          <div className="flex items-center gap-3 pb-3 border-b border-gray-100">
            <div className="w-9 h-9 rounded-xl bg-[#FAF5FC] text-[#522D60] flex items-center justify-center font-bold shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-gray-900">
                How to Delete Your Account Inside the HISAABFLOW App
              </h2>
              <p className="text-xs text-gray-500">
                Step-by-step guide for Android & Web store owners
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-100 space-y-1.5">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-[#522D60] text-white text-xs font-black">
                1
              </span>
              <h3 className="text-xs font-bold text-gray-900">Open Store Settings</h3>
              <p className="text-xs text-gray-600 leading-relaxed">
                Sign in to HISAABFLOW and tap <strong>Store Settings</strong> from the sidebar or
                bottom menu.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-100 space-y-1.5">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-[#522D60] text-white text-xs font-black">
                2
              </span>
              <h3 className="text-xs font-bold text-gray-900">Scroll to Account Management</h3>
              <p className="text-xs text-gray-600 leading-relaxed">
                At the bottom of Store Settings, locate the <strong>Manage & Delete Account</strong>{' '}
                section and tap <strong>Delete / Manage Account</strong>.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-100 space-y-1.5">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-[#522D60] text-white text-xs font-black">
                3
              </span>
              <h3 className="text-xs font-bold text-gray-900">Confirm Immediate Erasure</h3>
              <p className="text-xs text-gray-600 leading-relaxed">
                Type <strong>DELETE</strong> and confirm. Your account and all store data are
                permanently erased immediately.
              </p>
            </div>
          </div>
        </div>

        {/* Section 3: What Data is Deleted vs Retained (Google Play Data Safety Disclosure) */}
        <div className="bg-white rounded-2xl border border-gray-200/80 shadow-xs p-4 sm:p-6 space-y-4">
          <div className="flex items-center gap-3 pb-3 border-b border-gray-100">
            <div className="w-9 h-9 rounded-xl bg-[#FAF5FC] text-[#522D60] flex items-center justify-center font-bold shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-gray-900">
                Data Deletion & Retention Summary
              </h2>
              <p className="text-xs text-gray-500">
                Transparent disclosure in compliance with Google Play Data Safety standards
              </p>
            </div>
          </div>

          <div className="space-y-2.5 text-xs text-gray-700">
            <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-100 flex items-start gap-3">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-gray-900">
                  Data Permanently Deleted Immediately (Zero Retention Period)
                </p>
                <p className="text-gray-600 mt-0.5 leading-relaxed">
                  Owner profile (email, name, phone, shop address, shop logo, profile avatar),
                  mobile stock & IMEI records, sales transactions, printed invoice history, shop
                  expenses, customer Khata ledgers, supplier Khata ledgers, and cloud backup files.
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-100 flex items-start gap-3">
              <Lock className="w-4 h-4 text-[#522D60] shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-gray-900">Local Device Storage & Offline Backups</p>
                <p className="text-gray-600 mt-0.5 leading-relaxed">
                  Local browser caches and 5-digit PIN hashes on your device are cleared
                  automatically upon deletion. Any offline <code>.json</code> backup files you
                  manually downloaded to your device remain under your personal control.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
