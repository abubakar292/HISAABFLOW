import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '../components/ui/Button';
import { 
  Store, User, LogOut, Download, 
  RefreshCw, HardDrive, Cloud, AlertTriangle,
  Upload, Trash2, Image as ImageIcon, Camera, CheckCircle2, Eye, Receipt,
  Volume2, VolumeX, Bell, Lock, KeyRound, CreditCard, Clock, ShieldCheck, Calendar,
  FileCheck2, Languages, UserX, ExternalLink
} from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import { Modal } from '../components/ui/Modal';
import { pinLockService } from '../utils/pinLockService';
import { PinLockModal } from '../components/PinLockModal';
import { PolicyViewerModal } from '../components/PolicyOnboardingFlow';
import { LanguageTogglePill } from '../contexts/LanguageContext';
import { purgeAllShopDataForAccount, clearAllLocalDbCaches } from '../lib/supabaseDb';
import { 
  syncShopBackupToMasterCloud, 
  syncShopBackupToGoogleDrive,
  downloadShopBackupLocally, 
  BackupSyncResult 
} from '../utils/googleDriveBackup';
import { getMasterDriveToken } from '../utils/googleAuthHelper';
import { restoreShopBackup, ShopBackupData } from '../utils/backupService';
import { compressImage } from '../utils/imageUtils';
import { 
  isSoundEffectsEnabled, 
  setSoundEffectsEnabled, 
  playSaleSound, 
  playSuccessSound, 
  playErrorSound, 
  playDeleteSound, 
  playScanSound 
} from '../utils/soundEffects';
import { evaluateSubscriptionAccess } from '../utils/multiTenantService';
import { format } from 'date-fns';

export default function SettingsPage() {
  const navigate = useNavigate();
  const { 
    user, 
    logout, 
    shopProfile, 
    updateProfileData, 
    connectGoogleDrive,
    isMasterAdmin
  } = useAuth();
  const { success, error, toast } = useToast();
  
  // Clean Store Profile State
  const [shopName, setShopName] = useState(shopProfile.shopName || '');
  const [ownerName, setOwnerName] = useState(shopProfile.ownerName || '');
  const [phone, setPhone] = useState(shopProfile.phone || '');
  const [secondaryPhone, setSecondaryPhone] = useState(shopProfile.secondaryPhone || '');
  const [address, setAddress] = useState(shopProfile.address || '');
  const [subTitle, setSubTitle] = useState(shopProfile.subTitle || '');
  const [receiptNote, setReceiptNote] = useState(shopProfile.receiptNote || '');
  const [logoUrl, setLogoUrl] = useState(shopProfile.logoUrl || '');
  const [avatarUrl, setAvatarUrl] = useState(shopProfile.avatarUrl || '');
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isProcessingLogo, setIsProcessingLogo] = useState(false);
  const [isProcessingAvatar, setIsProcessingAvatar] = useState(false);

  const logoInputRef = useRef<HTMLInputElement>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  // Backup State
  const [isSyncingDrive, setIsSyncingDrive] = useState(false);
  const [driveSyncResult, setDriveSyncResult] = useState<BackupSyncResult | null>(null);
  const [isDownloadingLocal, setIsDownloadingLocal] = useState(false);
  const [hasMasterDrive, setHasMasterDrive] = useState<boolean | null>(null);
  const [isAuthorizingMaster, setIsAuthorizingMaster] = useState(false);

  // Sound Effects State
  const [soundEnabled, setSoundEnabled] = useState(() => isSoundEffectsEnabled());

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    setSoundEffectsEnabled(next);
    if (next) {
      playSuccessSound();
      success('Sound effects enabled.');
    } else {
      toast('Sound effects muted.', 'info');
    }
  };

  // Restore State
  const [showRestoreModal, setShowRestoreModal] = useState(false);
  const [restoreCandidate, setRestoreCandidate] = useState<ShopBackupData | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 5-Digit PIN Lock State (scoped per user email)
  const [pinLockEnabled, setPinLockEnabled] = useState(() => pinLockService.isEnabled(user?.email));
  const [pinModalMode, setPinModalMode] = useState<'set' | 'change' | 'disable' | null>(null);
  const [showPoliciesModal, setShowPoliciesModal] = useState(false);

  const handleTogglePinLock = () => {
    if (pinLockEnabled) {
      setPinModalMode('disable');
    } else {
      setPinModalMode('set');
    }
  };

  const handleLockNow = () => {
    toast('Locking session...', 'info');
    pinLockService.lockSession(user?.email);
  };

  useEffect(() => {
    const syncPinState = () => {
      setPinLockEnabled(pinLockService.isEnabled(user?.email));
    };
    syncPinState();
    window.addEventListener('hisaabflow_lock_state_changed', syncPinState);
    return () => window.removeEventListener('hisaabflow_lock_state_changed', syncPinState);
  }, [user?.email, shopProfile?.pinEnabled, shopProfile?.pinCodeHash]);

  useEffect(() => {
    if (shopProfile) {
      setShopName(shopProfile.shopName || '');
      setOwnerName(shopProfile.ownerName || '');
      setPhone(shopProfile.phone || '');
      setSecondaryPhone(shopProfile.secondaryPhone || '');
      setAddress(shopProfile.address || '');
      setSubTitle(shopProfile.subTitle || '');
      setReceiptNote(shopProfile.receiptNote || '');
      setLogoUrl(shopProfile.logoUrl || '');
      setAvatarUrl(shopProfile.avatarUrl || '');
    }
    getMasterDriveToken().then(tok => setHasMasterDrive(Boolean(tok)));
  }, [shopProfile]);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsProcessingLogo(true);
    try {
      const compressedDataUrl = await compressImage(file, 480, 0.85);
      setLogoUrl(compressedDataUrl);
      success('Shop logo loaded. Click "Save Details" below to apply it across all bills.');
    } catch (err: any) {
      error(err.message || 'Failed to process image file');
    } finally {
      setIsProcessingLogo(false);
      if (logoInputRef.current) logoInputRef.current.value = '';
    }
  };

  const handleRemoveLogo = () => {
    setLogoUrl('');
    success('Shop logo removed. Clean typography will be used on bills.');
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsProcessingAvatar(true);
    try {
      const compressedDataUrl = await compressImage(file, 300, 0.85);
      setAvatarUrl(compressedDataUrl);
      success('Profile picture loaded. Click "Save Details" to apply.');
    } catch (err: any) {
      error(err.message || 'Failed to process avatar');
    } finally {
      setIsProcessingAvatar(false);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    }
  };

  const handleRemoveAvatar = () => {
    setAvatarUrl('');
    success('Profile picture removed.');
  };

  const handleAuthorizeMasterDrive = async () => {
    setIsAuthorizingMaster(true);
    try {
      toast('Connecting Master Google Drive...', 'info');
      await connectGoogleDrive(true);
      setHasMasterDrive(true);
      success('Master Google Drive connected successfully.');
    } catch (err: any) {
      const msg = err.message?.includes('popup') || err.message?.includes('unauthorized')
        ? 'Google authorization window was closed. Please allow popups and try again.'
        : (err.message || 'Failed to connect Master Google Drive.');
      error(msg);
    } finally {
      setIsAuthorizingMaster(false);
    }
  };

  const handleSaveShopProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingProfile(true);
    try {
      await updateProfileData({
        shopName: shopName.trim(),
        ownerName: ownerName.trim(),
        phone: phone.trim(),
        secondaryPhone: secondaryPhone.trim(),
        address: address.trim(),
        subTitle: subTitle.trim(),
        receiptNote: receiptNote.trim(),
        logoUrl: logoUrl.trim(),
        avatarUrl: avatarUrl.trim(),
      });
      success('Store profile, logo, and avatar updated successfully.');
    } catch (err: any) {
      error(err.message || 'Error updating store profile');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleSyncToGoogleDrive = async () => {
    setIsSyncingDrive(true);
    try {
      toast('Syncing shop backup to Master Cloud...', 'info');
      
      const res = await syncShopBackupToMasterCloud(shopProfile);
      setDriveSyncResult(res);
      await updateProfileData({
        lastBackupTime: res.modifiedTime,
        googleDriveBackupFileId: res.fileId || shopProfile.googleDriveBackupFileId,
      });

      if (res.driveSynced) {
        success(`Synced ${res.totalRecords} records to Master Cloud & Google Drive ("${shopProfile.shopName || 'Shop'} Backup.json").`);
      } else {
        success(`Synced ${res.totalRecords} records to Master Cloud Backup ("${shopProfile.shopName || 'Shop'} Backup.json").`);
      }
    } catch (err: any) {
      console.warn('Drive sync error:', err);
      error(err.message || 'Failed to sync backup to Cloud.');
    } finally {
      setIsSyncingDrive(false);
    }
  };

  const handleDownloadLocalBackup = async () => {
    setIsDownloadingLocal(true);
    try {
      const total = await downloadShopBackupLocally(shopProfile);
      success(`Downloaded offline backup (${total} records).`);
    } catch (err: any) {
      error('Failed to export local backup.');
    } finally {
      setIsDownloadingLocal(false);
    }
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const rawJson = event.target?.result as string;
        const parsed = JSON.parse(rawJson) as ShopBackupData;
        if (!parsed.data) {
          throw new Error('Invalid backup file structure.');
        }
        setRestoreCandidate(parsed);
        setShowRestoreModal(true);
      } catch (err: any) {
        error(err.message || 'Invalid backup JSON file.');
      }
    };
    reader.readAsText(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const executeRestore = async () => {
    if (!restoreCandidate) return;
    setIsRestoring(true);
    try {
      const res = await restoreShopBackup(
        restoreCandidate,
        user?.uid,
        shopProfile.shopId,
        user?.email || shopProfile.ownerEmail
      );
      if (res.success) {
        const total = Object.values(res.restoredCount).reduce((a, b) => a + b, 0);
        success(`Restored ${total} records successfully.`);
        setShowRestoreModal(false);
        setRestoreCandidate(null);
      } else {
        error(res.message || 'Failed to restore backup.');
      }
    } catch (err: any) {
      error(err.message || 'Failed to restore backup.');
    } finally {
      setIsRestoring(false);
    }
  };

  // Compute Subscription Remaining Days & Validity Details
  const subEval = evaluateSubscriptionAccess(shopProfile, isMasterAdmin);
  const nowMs = Date.now();
  const isPaidPlan = subEval.effectiveStatus === 'active' && Boolean(shopProfile.subscriptionEndsAt);
  const isTrialPlan = subEval.effectiveStatus === 'trial' && Boolean(shopProfile.trialEndsAt);
  const isFreePlan = subEval.effectiveStatus === 'free';

  const endTimestampMs = isPaidPlan
    ? new Date(shopProfile.subscriptionEndsAt!).getTime()
    : isTrialPlan
    ? new Date(shopProfile.trialEndsAt!).getTime()
    : 0;
  const startTimestampMs = isPaidPlan && shopProfile.subscriptionStartedAt
    ? new Date(shopProfile.subscriptionStartedAt).getTime()
    : isTrialPlan && shopProfile.trialStartedAt
    ? new Date(shopProfile.trialStartedAt).getTime()
    : 0;

  const remainingMs = Math.max(0, endTimestampMs - nowMs);
  const remainingDaysCount = Math.ceil(remainingMs / (1000 * 60 * 60 * 24));
  const totalCycleDays =
    startTimestampMs > 0 && endTimestampMs > startTimestampMs
      ? Math.max(1, Math.round((endTimestampMs - startTimestampMs) / (1000 * 60 * 60 * 24)))
      : isTrialPlan
      ? Math.max(3, remainingDaysCount)
      : 30;
  const remainingProgressPct = isFreePlan
    ? 100
    : Math.min(100, Math.max(6, Math.round((remainingDaysCount / totalCycleDays) * 100)));

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-16">
      {/* Page Header */}
      <div className="flex items-center justify-between pb-3 border-b border-gray-100">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-gray-900 tracking-tight">
            Store Settings
          </h1>
        </div>
      </div>

      {/* ── SUBSCRIPTION PLAN & REMAINING DAYS CARD ── */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-[#FAF5FC] text-[#522D60] border border-[#522D60]/20 flex items-center justify-center shrink-0">
              <CreditCard className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold text-gray-900">
                  Subscription Plan
                </h2>
                {isPaidPlan && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                    Active Monthly Plan
                  </span>
                )}
                {isTrialPlan && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-[#FAF5FC] text-[#522D60] border border-[#522D60]/20">
                    <Clock className="w-3 h-3 text-[#522D60]" />
                    {totalCycleDays}-Day Free Trial
                  </span>
                )}
                {isFreePlan && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <ShieldCheck className="w-3 h-3 text-emerald-600" />
                    Free Access
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1 text-xs text-gray-500">
                {isPaidPlan && shopProfile.subscriptionEndsAt && (
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <Calendar className="w-3.5 h-3.5 text-[#522D60]" />
                    Valid until{' '}
                    <strong className="text-gray-900">
                      {format(new Date(shopProfile.subscriptionEndsAt), 'dd MMM yyyy')}
                    </strong>
                  </span>
                )}
                {isTrialPlan && shopProfile.trialEndsAt && (
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <Calendar className="w-3.5 h-3.5 text-[#522D60]" />
                    Trial ends{' '}
                    <strong className="text-gray-900">
                      {format(new Date(shopProfile.trialEndsAt), 'dd MMM yyyy, hh:mm a')}
                    </strong>
                  </span>
                )}
                {isFreePlan && (
                  <span className="text-gray-500 font-medium">
                    Unlimited validity • No monthly expiry
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right: Remaining Days Counter */}
          <div className="flex items-center justify-between sm:justify-end gap-4 px-4 py-3 rounded-2xl bg-[#FAF5FC] border border-[#522D60]/20 shrink-0">
            <div>
              <p className="text-[11px] font-semibold text-gray-500">Remaining Validity</p>
              {isFreePlan ? (
                <p
                  className="text-lg sm:text-xl font-black text-[#522D60] tabular-nums"
                  style={{ fontFamily: 'Sora, sans-serif' }}
                >
                  Unlimited
                </p>
              ) : (
                <div className="flex items-baseline gap-1.5">
                  <span
                    className="text-2xl sm:text-3xl font-black text-[#522D60] tabular-nums"
                    style={{ fontFamily: 'Sora, sans-serif' }}
                  >
                    {remainingDaysCount}
                  </span>
                  <span className="text-xs font-bold text-[#522D60]">
                    {remainingDaysCount === 1 ? 'Day Remaining' : 'Days Remaining'}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Clean Progress Bar for Paid or Trial Plan */}
        {(isPaidPlan || isTrialPlan) && (
          <div className="mt-4 pt-3.5 border-t border-gray-100 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-gray-500 tabular-nums">
              <span>
                Plan Duration: <strong className="text-gray-800">{totalCycleDays} Days</strong>
              </span>
              <span className="font-bold text-[#522D60]">
                {remainingDaysCount} of {totalCycleDays} days left
              </span>
            </div>
            <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#522D60] rounded-full transition-all duration-500"
                style={{ width: `${remainingProgressPct}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Hidden File Inputs */}
      <input
        ref={avatarInputRef}
        type="file"
        accept="image/*"
        onChange={handleAvatarUpload}
        className="hidden"
      />
      <input
        ref={logoInputRef}
        type="file"
        accept="image/*"
        onChange={handleLogoUpload}
        className="hidden"
      />

      {/* ── 1. PROFILE PICTURE & SHOP LOGO BRANDING ── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        
        {/* Card A: Owner Profile Picture */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 mb-3">
              <div className="w-8 h-8 rounded-xl bg-purple-50 text-[#522D60] flex items-center justify-center">
                <Camera className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-bold text-gray-900 text-sm">Owner Profile Photo</h3>
                <p className="text-[11px] text-gray-400">Displayed in top navigation bar and account profile</p>
              </div>
            </div>

            <div className="flex items-center gap-4 py-3">
              <div className="relative">
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt="Owner Avatar"
                    className="w-20 h-20 rounded-2xl object-cover border-2 border-[#522D60]/20 shadow-md"
                  />
                ) : (
                  <div className="w-20 h-20 rounded-2xl bg-[#522D60] text-white flex items-center justify-center font-black text-2xl uppercase shadow-md">
                    {(ownerName || shopName || 'H').slice(0, 1)}
                  </div>
                )}
                {avatarUrl && (
                  <button
                    type="button"
                    onClick={handleRemoveAvatar}
                    title="Remove Photo"
                    className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-rose-500 hover:bg-rose-600 text-white flex items-center justify-center shadow-md transition-transform active:scale-90"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex-1 space-y-2">
                <p className="text-xs text-gray-600">
                  {avatarUrl ? 'Photo loaded successfully.' : 'Upload a clear headshot or personal photo.'}
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isProcessingAvatar}
                    onClick={() => avatarInputRef.current?.click()}
                    className="flex items-center gap-1.5 text-xs font-semibold py-1.5 px-3"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {avatarUrl ? 'Change Photo' : 'Upload Photo'}
                  </Button>
                  {avatarUrl && (
                    <button
                      type="button"
                      onClick={handleRemoveAvatar}
                      className="text-xs text-rose-600 hover:text-rose-700 font-semibold px-2 py-1"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
          <p className="text-[10px] text-gray-400 border-t border-gray-50 pt-2.5 mt-2">
            Auto-compressed & stored securely in your shop profile.
          </p>
        </div>

        {/* Card B: Shop Logo & Bill Header */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 mb-3">
              <div className="w-8 h-8 rounded-xl bg-purple-50 text-[#522D60] flex items-center justify-center">
                <Receipt className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-bold text-gray-900 text-sm">Shop Logo for Invoices</h3>
                <p className="text-[11px] text-gray-400">Printed on all customer thermal bills, A4 invoices, and receipts</p>
              </div>
            </div>

            <div className="flex items-center gap-4 py-3">
              <div className="relative">
                {logoUrl ? (
                  <div className="w-24 h-16 rounded-xl bg-white border border-gray-200 p-1 flex items-center justify-center shadow-xs">
                    <img
                      src={logoUrl}
                      alt="Shop Logo"
                      className="max-w-full max-h-full object-contain"
                    />
                  </div>
                ) : (
                  <div className="w-24 h-16 rounded-xl bg-gray-50 border border-dashed border-gray-300 flex flex-col items-center justify-center text-gray-400 p-2 text-center">
                    <ImageIcon className="w-5 h-5 text-gray-300 mb-0.5" />
                    <span className="text-[9px] font-bold">NO LOGO</span>
                  </div>
                )}
                {logoUrl && (
                  <button
                    type="button"
                    onClick={handleRemoveLogo}
                    title="Remove Logo"
                    className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-rose-500 hover:bg-rose-600 text-white flex items-center justify-center shadow-md transition-transform active:scale-90"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex-1 space-y-2">
                <p className="text-xs text-gray-600">
                  {logoUrl 
                    ? 'Uploaded logo will replace generic monograms on customer receipts.' 
                    : 'Upload your store emblem or trademark PNG/JPEG.'}
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isProcessingLogo}
                    onClick={() => logoInputRef.current?.click()}
                    className="flex items-center gap-1.5 text-xs font-semibold py-1.5 px-3"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {logoUrl ? 'Change Logo' : 'Upload Logo'}
                  </Button>
                  {logoUrl && (
                    <button
                      type="button"
                      onClick={handleRemoveLogo}
                      className="text-xs text-rose-600 hover:text-rose-700 font-semibold px-2 py-1"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Live Bill Header Mini Preview */}
          <div className="mt-3 p-3 bg-gray-900 rounded-xl text-white">
            <div className="flex items-center justify-between text-[10px] text-gray-300 font-bold mb-1.5 uppercase tracking-wider">
              <span>Live Printed Bill Header Preview</span>
              <Eye className="w-3 h-3 text-purple-300" />
            </div>
            <div className="bg-[#522D60] rounded-lg p-2.5 flex items-center justify-center gap-3">
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt="Bill Logo"
                  className="max-h-9 max-w-[70px] object-contain bg-white rounded p-0.5 shrink-0"
                />
              ) : null}
              <div className="text-center min-w-0">
                <p className="font-black text-xs text-white tracking-wide truncate">
                  {shopName || 'Shop Name'}
                </p>
                <p className="text-[9px] text-purple-100 font-medium truncate">
                  {(subTitle || 'Market Subtitle')} • Tel: {(phone || '0300-XXXXXXX')}
                </p>
              </div>
            </div>
          </div>
        </div>

      </div>

      {/* ── 2. STORE PROFILE FORM ── */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-gray-100 bg-gray-50/50 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Store className="w-4 h-4 text-[#522D60]" />
            <h2 className="font-bold text-gray-900 text-sm">Store Information & Invoicing Contact</h2>
          </div>
          {(logoUrl || avatarUrl) && (
            <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
              Custom Branding Active
            </span>
          )}
        </div>

        <form onSubmit={handleSaveShopProfile} className="p-5 sm:p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">
                Shop Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={shopName}
                onChange={e => setShopName(e.target.value)}
                placeholder="e.g. Usman Afridi Mobile Center"
                className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 bg-white focus:outline-none focus:border-[#522D60] focus:ring-1 focus:ring-[#522D60] transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">
                Owner / Contact Person
              </label>
              <input
                type="text"
                value={ownerName}
                onChange={e => setOwnerName(e.target.value)}
                placeholder="e.g. Usman Afridi"
                className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 bg-white focus:outline-none focus:border-[#522D60] focus:ring-1 focus:ring-[#522D60] transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">
                Primary WhatsApp / Phone <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={phone}
                onChange={e => setPhone(e.target.value)}
                placeholder="0300-1234567"
                className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 bg-white focus:outline-none focus:border-[#522D60] focus:ring-1 focus:ring-[#522D60] transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">
                Market / Subtitle
              </label>
              <input
                type="text"
                value={subTitle}
                onChange={e => setSubTitle(e.target.value)}
                placeholder="e.g. Bara Bazar, Khyber"
                className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 bg-white focus:outline-none focus:border-[#522D60] focus:ring-1 focus:ring-[#522D60] transition-all"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-gray-700 mb-1">
                Shop Address
              </label>
              <input
                type="text"
                value={address}
                onChange={e => setAddress(e.target.value)}
                placeholder="Shop #, Plaza / Market Name"
                className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 bg-white focus:outline-none focus:border-[#522D60] focus:ring-1 focus:ring-[#522D60] transition-all"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-gray-700 mb-1">
                Receipt Footer Terms / Note
              </label>
              <input
                type="text"
                value={receiptNote}
                onChange={e => setReceiptNote(e.target.value)}
                placeholder="3 days checking warranty. No cash refund."
                className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 bg-white focus:outline-none focus:border-[#522D60] focus:ring-1 focus:ring-[#522D60] transition-all"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <Button 
              type="submit" 
              disabled={isSavingProfile} 
              isLoading={isSavingProfile}
              className="bg-[#522D60] hover:bg-[#42244D] text-white px-5 py-2 text-xs sm:text-sm"
            >
              Save Details
            </Button>
          </div>
        </form>
      </div>

      {/* ── OPTIONAL STORE MODULES (LIVE SIDEBAR TOGGLES) ── */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-gray-100 bg-gray-50/50 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-purple-50 text-[#522D60] flex items-center justify-center font-bold">
              <Store className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-bold text-gray-900 text-sm">Optional Store Features</h2>
              <p className="text-[11px] text-gray-400">
                Disabled by default for new accounts — toggle on to show live in your sidebar menu
              </p>
            </div>
          </div>
        </div>

        <div className="divide-y divide-gray-100">
          {/* Toggle 1: IMEI & Warranty Check */}
          <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-sm font-bold text-gray-900">IMEI & Warranty Check</p>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                    Boolean(shopProfile.enableImeiCheck)
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-gray-100 text-gray-500 border-gray-200'
                  }`}
                >
                  {Boolean(shopProfile.enableImeiCheck) ? 'Active in Sidebar' : 'Disabled'}
                </span>
              </div>
              <p className="text-xs text-gray-500 mt-0.5">
                Instant IMEI verification, purchase source lookup, and automatic warranty countdown
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                const next = !Boolean(shopProfile.enableImeiCheck);
                await updateProfileData({ enableImeiCheck: next });
                if (next) {
                  success('IMEI & Warranty Check enabled in sidebar.');
                } else {
                  toast('IMEI & Warranty Check hidden from sidebar.', 'info');
                }
              }}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                Boolean(shopProfile.enableImeiCheck) ? 'bg-[#522D60]' : 'bg-gray-200'
              }`}
              role="switch"
              aria-checked={Boolean(shopProfile.enableImeiCheck)}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                  Boolean(shopProfile.enableImeiCheck) ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Toggle 2: Supplier Khata */}
          <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-sm font-bold text-gray-900">Supplier Khata</p>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                    Boolean(shopProfile.enableSupplierKhata)
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-gray-100 text-gray-500 border-gray-200'
                  }`}
                >
                  {Boolean(shopProfile.enableSupplierKhata) ? 'Active in Sidebar' : 'Disabled'}
                </span>
              </div>
              <p className="text-xs text-gray-500 mt-0.5">
                Track wholesale supplier credit purchases, payments, and payable ledgers
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                const next = !Boolean(shopProfile.enableSupplierKhata);
                await updateProfileData({ enableSupplierKhata: next });
                if (next) {
                  success('Supplier Khata enabled in sidebar.');
                } else {
                  toast('Supplier Khata hidden from sidebar.', 'info');
                }
              }}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                Boolean(shopProfile.enableSupplierKhata) ? 'bg-[#522D60]' : 'bg-gray-200'
              }`}
              role="switch"
              aria-checked={Boolean(shopProfile.enableSupplierKhata)}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                  Boolean(shopProfile.enableSupplierKhata) ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* ── 2. AUDIO & SOUND EFFECTS ── */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-gray-100 bg-gray-50/50 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-purple-50 text-[#522D60] flex items-center justify-center font-bold">
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-gray-400" />}
            </div>
            <div>
              <h2 className="font-bold text-gray-900 text-sm">App Sound Effects</h2>
              <p className="text-[11px] text-gray-400">Light, elegant audio cues for sales, scans, and system actions</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleToggleSound}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
              soundEnabled ? 'bg-[#522D60]' : 'bg-gray-200'
            }`}
            role="switch"
            aria-checked={soundEnabled}
            title={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                soundEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-gray-600">
            <div>
              <p className="font-semibold text-gray-800">
                Status:{' '}
                <span className={soundEnabled ? 'text-emerald-600 font-bold' : 'text-gray-400 font-bold'}>
                  {soundEnabled ? 'Enabled (Light, Clear & Non-intrusive)' : 'Disabled / Muted'}
                </span>
              </p>
              <p className="text-[11px] text-gray-400 mt-0.5">
                Mathematical Web Audio synthesis. No heavy media downloads, zero latency, works 100% offline.
              </p>
            </div>
          </div>

          {/* Interactive Sound Test Strip */}
          <div>
            <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-2">Test Action Sounds</p>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <button
                type="button"
                onClick={() => playSaleSound()}
                disabled={!soundEnabled}
                className="flex flex-col items-center justify-center p-3 rounded-xl border border-gray-200 hover:border-[#522D60] hover:bg-purple-50/50 transition-all text-center disabled:opacity-40 disabled:hover:border-gray-200 disabled:hover:bg-transparent cursor-pointer group"
                title="Play Sale Bell"
              >
                <Bell className="w-4 h-4 text-[#522D60] mb-1.5 group-hover:scale-110 transition-transform" />
                <span className="text-xs font-bold text-gray-800 group-hover:text-[#522D60]">Sale Chime</span>
                <span className="text-[10px] text-gray-400 mt-0.5">Checkout ding</span>
              </button>

              <button
                type="button"
                onClick={() => playSuccessSound()}
                disabled={!soundEnabled}
                className="flex flex-col items-center justify-center p-3 rounded-xl border border-gray-200 hover:border-emerald-500 hover:bg-emerald-50/50 transition-all text-center disabled:opacity-40 disabled:hover:border-gray-200 disabled:hover:bg-transparent cursor-pointer group"
                title="Play Success Chord"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-600 mb-1.5 group-hover:scale-110 transition-transform" />
                <span className="text-xs font-bold text-gray-800 group-hover:text-emerald-700">Success</span>
                <span className="text-[10px] text-gray-400 mt-0.5">Save / add data</span>
              </button>

              <button
                type="button"
                onClick={() => playScanSound()}
                disabled={!soundEnabled}
                className="flex flex-col items-center justify-center p-3 rounded-xl border border-gray-200 hover:border-blue-500 hover:bg-blue-50/50 transition-all text-center disabled:opacity-40 disabled:hover:border-gray-200 disabled:hover:bg-transparent cursor-pointer group"
                title="Play Barcode Beep"
              >
                <Camera className="w-4 h-4 text-blue-600 mb-1.5 group-hover:scale-110 transition-transform" />
                <span className="text-xs font-bold text-gray-800 group-hover:text-blue-700">Scan Beep</span>
                <span className="text-[10px] text-gray-400 mt-0.5">IMEI camera</span>
              </button>

              <button
                type="button"
                onClick={() => playDeleteSound()}
                disabled={!soundEnabled}
                className="flex flex-col items-center justify-center p-3 rounded-xl border border-gray-200 hover:border-rose-500 hover:bg-rose-50/50 transition-all text-center disabled:opacity-40 disabled:hover:border-gray-200 disabled:hover:bg-transparent cursor-pointer group"
                title="Play Delete Drop"
              >
                <Trash2 className="w-4 h-4 text-rose-600 mb-1.5 group-hover:scale-110 transition-transform" />
                <span className="text-xs font-bold text-gray-800 group-hover:text-rose-700">Delete Pop</span>
                <span className="text-[10px] text-gray-400 mt-0.5">Item removed</span>
              </button>

              <button
                type="button"
                onClick={() => playErrorSound()}
                disabled={!soundEnabled}
                className="flex flex-col items-center justify-center p-3 rounded-xl border border-gray-200 hover:border-amber-500 hover:bg-amber-50/50 transition-all text-center disabled:opacity-40 disabled:hover:border-gray-200 disabled:hover:bg-transparent cursor-pointer group"
                title="Play Notice Warning"
              >
                <AlertTriangle className="w-4 h-4 text-amber-600 mb-1.5 group-hover:scale-110 transition-transform" />
                <span className="text-xs font-bold text-gray-800 group-hover:text-amber-700">Notice</span>
                <span className="text-[10px] text-gray-400 mt-0.5">Polite warning</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ── 2B. APP LANGUAGE (ENGLISH / اردو) ── */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-card overflow-hidden">
        <div className="px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-purple-50 text-[#522D60] flex items-center justify-center font-bold shrink-0">
              <Languages className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-bold text-gray-900 text-xs sm:text-sm">
                App Language (English / اردو)
              </h2>
              <p className="text-[11px] text-gray-400">
                Switch the entire application interface between English and Urdu
              </p>
            </div>
          </div>

          <div className="shrink-0 self-start sm:self-center">
            <LanguageTogglePill />
          </div>
        </div>
      </div>

      {/* ── 3. APP PIN LOCK PASSWORD ── */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-gray-100 bg-gray-50/50 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-purple-50 text-[#522D60] flex items-center justify-center font-bold">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-bold text-gray-900 text-sm">Set your PIN Password</h2>
              <p className="text-[11px] text-gray-400">Lock your app with a 5-digit PIN password when closed or reopened</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleTogglePinLock}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
              pinLockEnabled ? 'bg-[#522D60]' : 'bg-gray-200'
            }`}
            role="switch"
            aria-checked={pinLockEnabled}
            title={pinLockEnabled ? 'Disable PIN Password' : 'Set 5-digit PIN Password'}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                pinLockEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-gray-600">
            <div>
              <p className="font-semibold text-gray-800">
                Status:{' '}
                <span className={pinLockEnabled ? 'text-emerald-600 font-bold' : 'text-gray-400 font-bold'}>
                  {pinLockEnabled ? '● Active (5-Digit Security PIN Enabled)' : '○ Inactive (PIN Lock is turned off)'}
                </span>
              </p>
              <p className="text-[11px] text-gray-400 mt-0.5">
                {pinLockEnabled
                  ? 'Whenever you close and reopen HisaabFlow, your animated waving mascot and 5-digit PIN prompt will protect your store data.'
                  : 'Turn on the switch to set a 5-digit PIN password. Only authorized users with your PIN can unlock the app.'}
              </p>
            </div>

            {pinLockEnabled && (
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setPinModalMode('change')}
                  className="text-xs font-semibold"
                >
                  <KeyRound className="w-3.5 h-3.5 mr-1 text-[#522D60]" />
                  Change PIN
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleLockNow}
                  className="bg-[#522D60] hover:bg-[#42244E] text-white text-xs font-semibold cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5 mr-1" />
                  Lock App Now (Test)
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── 4. OFFLINE BACKUP & RESTORE ── */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-gray-100 bg-gray-50/50 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <HardDrive className="w-4 h-4 text-[#522D60]" />
            <h2 className="font-bold text-gray-900 text-sm">Offline Backup & Restore</h2>
          </div>
        </div>

        <div className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-2.5">
            <Button 
              variant="secondary"
              onClick={handleDownloadLocalBackup}
              disabled={isDownloadingLocal}
              isLoading={isDownloadingLocal}
              className="text-xs sm:text-sm"
            >
              <Download className="w-3.5 h-3.5 mr-1.5 text-gray-500" />
              Download Offline Backup (.json)
            </Button>

            <Button
              variant="secondary"
              onClick={() => fileInputRef.current?.click()}
              className="text-xs sm:text-sm"
            >
              <HardDrive className="w-3.5 h-3.5 mr-1.5 text-gray-500" />
              Restore from File
            </Button>
            <input 
              type="file" 
              ref={fileInputRef} 
              accept=".json" 
              className="hidden" 
              onChange={handleFileSelected} 
            />
          </div>
        </div>
      </div>

      {/* ── 5. STORE POLICIES, TERMS & DEVICE PERMISSIONS ── */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-card overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-gray-100 bg-gray-50/50 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-purple-50 text-[#522D60] flex items-center justify-center font-bold shrink-0">
              <FileCheck2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-bold text-gray-900 text-xs sm:text-sm leading-snug">
                Privacy Policy, Terms of Use & Camera Permissions
              </h2>
              <p className="text-[11px] text-gray-400">
                Official store policies, data isolation rules, and device permission disclosures
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
            Accepted
          </span>
        </div>

        <div className="p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-bold text-gray-800 leading-relaxed">
              3-Step Store Policy Agreement: Data Privacy · Terms of Use · Camera & Device Access
            </p>
            <p className="text-xs text-gray-500">
              {shopProfile.policiesAcceptedAt
                ? `Accepted on ${format(new Date(shopProfile.policiesAcceptedAt), 'dd MMM yyyy, hh:mm a')}`
                : 'Your store account has consented to all HisaabFlow privacy and POS operating terms.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => navigate('/play-store-kit')}
              className="w-full sm:w-auto min-h-[42px] sm:min-h-[36px] justify-center text-xs font-semibold"
            >
              <Download className="w-3.5 h-3.5 mr-1.5 text-[#522D60]" />
              Play Store Graphics & Listing Kit
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setShowPoliciesModal(true)}
              className="w-full sm:w-auto min-h-[42px] sm:min-h-[36px] justify-center text-xs font-semibold"
            >
              <ShieldCheck className="w-3.5 h-3.5 mr-1.5 text-[#522D60]" />
              Read Policies
            </Button>
          </div>
        </div>
      </div>

      {/* ── 6. USER ACCOUNT, MANAGE / DELETE ACCOUNT & SIGN OUT ── */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-card overflow-hidden p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-purple-50 text-[#522D60] flex items-center justify-center font-bold shrink-0">
              <User className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-gray-900 truncate">{user?.email || 'Logged In'}</p>
              <p className="text-[11px] text-gray-400">Authenticated Store Account</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => navigate('/delete-account')}
              className="w-full sm:w-auto min-h-[42px] sm:min-h-[36px] justify-center text-xs font-bold"
            >
              <UserX className="w-3.5 h-3.5 mr-1.5 text-rose-600" />
              Delete / Manage Account
            </Button>

            <Button 
              onClick={logout} 
              variant="danger" 
              size="sm"
              className="w-full sm:w-auto min-h-[42px] sm:min-h-[36px] justify-center text-xs font-bold"
            >
              <LogOut className="w-3.5 h-3.5 mr-1.5" />
              Sign Out
            </Button>
          </div>
        </div>

        <div className="pt-3 border-t border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-gray-500">
          <span>
            Want to permanently remove your store account and cloud records? Use the{' '}
            <strong className="text-gray-700">Delete / Manage Account</strong> option at any time.
          </span>
          <button
            type="button"
            onClick={() => navigate('/delete-account')}
            className="inline-flex items-center gap-1 text-[#522D60] font-bold hover:underline shrink-0 cursor-pointer"
          >
            <span>Open Account Deletion Portal</span>
            <ExternalLink className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* RESTORE CONFIRMATION MODAL */}
      <Modal
        isOpen={showRestoreModal}
        onClose={() => !isRestoring && setShowRestoreModal(false)}
        title="Restore Shop Data"
        size="sm"
      >
        {restoreCandidate && (
          <div className="space-y-4">
            <div className="flex items-center gap-2.5 p-3 bg-amber-50 rounded-xl border border-amber-200 text-amber-900 text-xs">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <p className="font-semibold">
                Importing {restoreCandidate.meta?.totalRecords || 0} records into {shopProfile.shopName}.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <Button 
                variant="secondary" 
                onClick={() => setShowRestoreModal(false)} 
                disabled={isRestoring}
                className="w-full sm:flex-1 text-xs"
              >
                Cancel
              </Button>
              <Button 
                onClick={executeRestore} 
                disabled={isRestoring} 
                isLoading={isRestoring}
                className="w-full sm:flex-1 bg-[#522D60] text-white text-xs"
              >
                Confirm Restore
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ── 5-DIGIT PIN MODAL ── */}
      {pinModalMode && (
        <PinLockModal
          isOpen={Boolean(pinModalMode)}
          onClose={() => setPinModalMode(null)}
          mode={pinModalMode}
          onSuccess={() => setPinLockEnabled(pinLockService.isEnabled(user?.email))}
        />
      )}

      {/* ── POLICIES & TERMS READER MODAL ── */}
      <PolicyViewerModal
        isOpen={showPoliciesModal}
        onClose={() => setShowPoliciesModal(false)}
      />
    </div>
  );
}
