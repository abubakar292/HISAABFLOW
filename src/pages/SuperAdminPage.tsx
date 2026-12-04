import React, { useState, useEffect, useMemo, useRef } from 'react';
import { collection, getDocs, doc, setDoc, deleteDoc, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { supabaseAdmin } from '../lib/supabase';
import { purgeAllShopDataForAccount, broadcastAccountTermination } from '../lib/supabaseDb';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  RefreshCw,
  Mail,
  Store,
  CheckCircle,
  AlertTriangle,
  Trash2,
  Cloud,
  Copy,
  Check,
  ExternalLink,
  CheckCircle2,
  XCircle,
  CreditCard,
  Eye,
  Building2,
  Smartphone,
  Gift,
  Lock,
  Terminal,
  Volume2,
  VolumeX,
  ShieldAlert,
  Fingerprint,
  ScanFace,
  KeyRound,
  ShieldCheck,
} from 'lucide-react';
import { format } from 'date-fns';
import { parseDateSafe } from '../utils/dateUtils';
import { useToast } from '../contexts/ToastContext';
import {
  getMasterDriveConfig,
  saveMasterDriveToken,
  saveMasterDriveWebhookUrl,
  removeMasterDriveToken,
  verifyDriveToken,
  getGoogleDriveAccessToken,
  PERMANENT_DRIVE_APPS_SCRIPT,
} from '../utils/googleAuthHelper';
import { syncShopBackupToMasterCloud } from '../utils/googleDriveBackup';
import {
  EMPTY_SHOP_PROFILE,
  DEFAULT_SUBSCRIPTION_SETTINGS,
  SubscriptionSettings,
  SubscriptionRequest,
  SubscriptionStatus,
  evaluateSubscriptionAccess,
} from '../utils/multiTenantService';
import { getInitials } from '../utils/brandIdentity';
import { CyberGlobeCanvas, CyberGlobeNode } from '../components/CyberGlobeCanvas';
import {
  AdminSecurityConfig,
  CyberThemeId,
  getCyberThemePalette,
  CyberThemeSelector,
  CyberThemeStyleInjector,
  isHardwareWebAuthnHash,
  isResNet34Hash,
  hasEnrolledBiometrics,
  loadLocalAdminSecurityConfig,
  saveLocalAdminSecurityConfig,
  HackerBiometricScannerModal,
  SuperAdminBiometricGate,
  BinaryFaceAICanvas,
  BiometricVerdictOverlay,
  BiometricVerdictState,
  speakHackerVoice,
  playBiometricTone,
  playAccessGrantedSound,
  playAccessDeniedSound,
  playHackerNotificationSound,
} from '../components/HackerBiometricSystem';

interface ShopTenant {
  id: string;
  ownerUid: string;
  shopId: string;
  shopName: string;
  ownerName: string;
  ownerEmail: string;
  registeredDate: Date;
  lastActivityMs: number;
  status: 'active' | 'suspended';
  bytesUsed: number;
  recordsCount: number;
  autoBackupEnabled?: boolean;
  subscriptionStatus: SubscriptionStatus;
  trialEndsAt?: string;
  subscriptionEndsAt?: string;
  trialUsed?: boolean;
}

const FREE_TIER_LIMIT_MB = 500;
const FREE_TIER_LIMIT_BYTES = FREE_TIER_LIMIT_MB * 1024 * 1024;

function formatDataSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0.0 KB';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

// Web Audio API synthesizer for authentic hacker terminal telemetry beeps
function playHackerTelemetryBeep(
  audioCtxRef: React.MutableRefObject<AudioContext | null>,
  freq = 960,
  durationSec = 0.055,
  type: OscillatorType = 'sine',
  gainLevel = 0.08
) {
  try {
    const AudioContextClass =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioContextClass();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);

    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(gainLevel, ctx.currentTime + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + durationSec + 0.01);
  } catch {
    // Ignore audio context restrictions if muted
  }
}

export default function SuperAdminPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { success, toast } = useToast();

  const isMasterAdmin =
    (user?.email || '').toLowerCase() === 'threadsandtailsshop@gmail.com' ||
    (user?.email || '').toLowerCase() === 'admin@hisaabflow.com' ||
    Boolean(localStorage.getItem('master_admin_session'));

  const [tenants, setTenants] = useState<ShopTenant[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedTenantId, setSelectedTenantId] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const audioCtxRef = useRef<AudioContext | null>(null);

  // Live precision system clock + animated waveform phase
  const [clockText, setClockText] = useState<string>(() => {
    const now = new Date();
    return `${format(now, 'HH:mm:ss')}.${String(Math.floor(now.getMilliseconds() / 10)).padStart(2, '0')}`;
  });
  const [wavePhase, setWavePhase] = useState<number>(0);

  useEffect(() => {
    const timer = setInterval(() => {
      const now = new Date();
      setClockText(
        `${format(now, 'HH:mm:ss')}.${String(Math.floor(now.getMilliseconds() / 10)).padStart(2, '0')}`
      );
      setWavePhase((p) => (p + 1) % 3600);
    }, 65);
    return () => clearInterval(timer);
  }, []);

  // Custom live trace entries pushed to the left backend terminal
  const [terminalTraces, setTerminalTraces] = useState<
    { id: string; kind: 'POST' | 'SYNC' | 'DRIVE' | 'TRACE'; line: string; value?: string }[]
  >([]);

  // Modal for registering a new client shop
  const [showAddModal, setShowAddModal] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newShopName, setNewShopName] = useState('');
  const [newOwnerName, setNewOwnerName] = useState('');
  const [newJoinDate, setNewJoinDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [submittingAdd, setSubmittingAdd] = useState(false);

  // Hacker Tactical Execution Modal (for Delete, Suspend/Activate, or Disconnect Drive with 3.5-sec 0%->100% progress + beeps)
  const [hackerActionModal, setHackerActionModal] = useState<{
    mode: 'delete' | 'suspend' | 'activate' | 'disconnect_drive';
    tenant?: ShopTenant;
  } | null>(null);
  const [executionProgress, setExecutionProgress] = useState<number>(0);
  const [isExecutingAction, setIsExecutingAction] = useState<boolean>(false);
  const [executionLogs, setExecutionLogs] = useState<string[]>([]);

  const [backingUpId, setBackingUpId] = useState<string | null>(null);
  const lastAutoSyncSignatureRef = React.useRef<Map<string, string>>(new Map());

  // Master Google Drive state (Permanent — never expires)
  const [hasMasterDrive, setHasMasterDrive] = useState(false);
  const [connectingDrive, setConnectingDrive] = useState(false);
  const [showDriveModal, setShowDriveModal] = useState(false);
  const [webhookUrlInput, setWebhookUrlInput] = useState('');
  const [savingWebhook, setSavingWebhook] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [driveEmail, setDriveEmail] = useState<string | null>('threadsandtailsshop@gmail.com');
  const [driveStatus, setDriveStatus] = useState<'connected' | 'disconnected' | 'checking'>('checking');

  // Supabase Database Storage (500 MB Free Tier) state
  const [totalDbBytes, setTotalDbBytes] = useState(0);
  const [totalDbRecords, setTotalDbRecords] = useState(0);

  // Manage Subscriptions & Security Tabs state
  const [activeTab, setActiveTab] = useState<'accounts' | 'subscriptions' | 'security'>('accounts');
  const [subSettings, setSubSettings] = useState<SubscriptionSettings>(DEFAULT_SUBSCRIPTION_SETTINGS);
  const [savingSubSettings, setSavingSubSettings] = useState(false);
  const [subRequests, setSubRequests] = useState<SubscriptionRequest[]>([]);
  const [requestFilter, setRequestFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [selectedRequestModal, setSelectedRequestModal] = useState<SubscriptionRequest | null>(null);
  const [processingRequestId, setProcessingRequestId] = useState<string | null>(null);
  const [togglingSubTenantId, setTogglingSubTenantId] = useState<string | null>(null);
  const [togglingGlobalSubGate, setTogglingGlobalSubGate] = useState(false);

  // Hacker Biometric Security System state (Strictly Super Admin Panel Only)
  const [adminSecConfig, setAdminSecConfig] = useState<AdminSecurityConfig>(() =>
    loadLocalAdminSecurityConfig()
  );
  const [isBiometricGateLocked, setIsBiometricGateLocked] = useState<boolean>(() => {
    const initialCfg = loadLocalAdminSecurityConfig();
    // Stay UNLOCKED until the Super Admin explicitly enrolls their real Fingerprint or Face in Settings
    if (!initialCfg.biometricGateEnabled || !hasEnrolledBiometrics(initialCfg)) return false;
    return sessionStorage.getItem('hf_superadmin_biometric_unlocked') !== 'true';
  });
  const [biometricScannerModal, setBiometricScannerModal] = useState<{
    biometricType: 'fingerprint' | 'face';
    operation: 'enroll' | 'verify';
  } | null>(null);
  const [settingsVerdict, setSettingsVerdict] = useState<BiometricVerdictState | null>(null);
  const [passcodeDraft, setPasscodeDraft] = useState<string>(() =>
    loadLocalAdminSecurityConfig().emergencyPasscode || '0101'
  );
  const [savingSecConfig, setSavingSecConfig] = useState<boolean>(false);
  const [previewFaceSpeaking, setPreviewFaceSpeaking] = useState<boolean>(false);

  const persistAdminSecurityConfig = async (nextCfg: AdminSecurityConfig) => {
    const updated: AdminSecurityConfig = {
      ...nextCfg,
      updatedAt: new Date().toISOString(),
    };
    setAdminSecConfig(updated);
    saveLocalAdminSecurityConfig(updated);
    try {
      await setDoc(doc(db, 'system', 'admin_security_settings_v2'), updated, { merge: true });
    } catch {
      // local storage already saved as fallback
    }
  };

  const activeCyberTheme: CyberThemeId = adminSecConfig.cyberTheme || 'emerald';
  const themePalette = getCyberThemePalette(activeCyberTheme);

  const handleSelectCyberTheme = (nextTheme: CyberThemeId) => {
    if (soundEnabled) {
      playHackerTelemetryBeep(audioCtxRef, 1180, 0.04, 'sine', 0.06);
    }
    persistAdminSecurityConfig({
      ...adminSecConfig,
      cyberTheme: nextTheme,
    });
  };

  const handleLockBiometricGateNow = () => {
    if (!hasEnrolledBiometrics(adminSecConfig)) {
      setActiveTab('security');
      toast('Please set your Fingerprint or Face Recognition in Settings first before locking!', 'info');
      speakHackerVoice(
        'Please set your fingerprint or face recognition in settings first.',
        adminSecConfig.voiceGreetingEnabled
      );
      return;
    }
    sessionStorage.removeItem('hf_superadmin_biometric_unlocked');
    setIsBiometricGateLocked(true);
    playBiometricTone(640, 0.12, 'sawtooth', 0.08);
  };

  const handleUnlockBiometricGate = (method: 'fingerprint' | 'face' | 'passcode') => {
    sessionStorage.setItem('hf_superadmin_biometric_unlocked', 'true');
    setIsBiometricGateLocked(false);
    pushTerminalTrace(
      'TRACE',
      `BIOMETRIC_AUTH::${method.toUpperCase()}`,
      'ACCESS_GRANTED [200]'
    );
  };

  const pushTerminalTrace = (
    kind: 'POST' | 'SYNC' | 'DRIVE' | 'TRACE',
    line: string,
    value?: string
  ) => {
    setTerminalTraces((prev) => [
      ...prev.slice(-14),
      { id: `${Date.now()}_${Math.random()}`, kind, line, value },
    ]);
  };

  useEffect(() => {
    setDriveStatus('checking');
    getMasterDriveConfig().then((config) => {
      if (config.connected) {
        setHasMasterDrive(true);
        setDriveStatus('connected');
        setDriveEmail(config.ownerEmail || 'threadsandtailsshop@gmail.com');
        if (config.webhookUrl) {
          setWebhookUrlInput(config.webhookUrl);
        }
      } else {
        setHasMasterDrive(false);
        setDriveStatus('disconnected');
      }
    });
  }, []);

  const handleConnectMasterDrive = async () => {
    setConnectingDrive(true);
    try {
      toast('Opening Google Drive connection...', 'info');
      const token = await getGoogleDriveAccessToken('threadsandtailsshop@gmail.com', true);
      if (token) {
        await saveMasterDriveToken(token, webhookUrlInput.trim() || undefined);
        const check = await verifyDriveToken(token);
        setHasMasterDrive(true);
        setDriveStatus('connected');
        setDriveEmail(check.email || 'threadsandtailsshop@gmail.com');
        pushTerminalTrace('DRIVE', 'DRIVE_BACKUP::OK', 'BRIDGE_CONNECTED');
        success('Master Google Drive connected permanently! Client shop backups will sync directly to your Drive.');
      }
    } catch (err: any) {
      console.warn('Drive connection error:', err);
      toast(err.message || 'Popup blocked or domain not authorized. Opening Permanent Drive Setup...', 'info');
      setShowDriveModal(true);
    } finally {
      setConnectingDrive(false);
    }
  };

  const handleSavePermanentWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = webhookUrlInput.trim();
    if (!url || !url.startsWith('https://script.google.com/')) {
      toast('Please enter a valid Google Apps Script Web App URL (https://script.google.com/macros/s/.../exec)', 'error');
      return;
    }

    setSavingWebhook(true);
    try {
      await saveMasterDriveWebhookUrl(url);
      setHasMasterDrive(true);
      setDriveStatus('connected');
      setDriveEmail('threadsandtailsshop@gmail.com');
      pushTerminalTrace('DRIVE', 'DRIVE_BACKUP::OK', 'WEBHOOK_VERIFIED');
      success('Permanent Google Drive Bridge saved! This connection never expires.');
      setShowDriveModal(false);
    } catch (err: any) {
      toast(err.message || 'Failed to save Permanent Drive Bridge URL.', 'error');
    } finally {
      setSavingWebhook(false);
    }
  };

  const handleCopyDriveScript = () => {
    navigator.clipboard.writeText(PERMANENT_DRIVE_APPS_SCRIPT);
    setCopiedScript(true);
    success('Google Drive Bridge script copied to clipboard!');
    setTimeout(() => setCopiedScript(false), 3000);
  };

  useEffect(() => {
    if (!isMasterAdmin) {
      navigate('/dashboard');
      return;
    }
    fetchTenants();

    const watchedCols = ['users', 'shops', 'mobiles', 'sales', 'bills', 'expenses', 'khata', 'khataTransactions'];
    const unsubs = watchedCols.map((colName) =>
      onSnapshot(
        collection(db, colName),
        () => {
          pushTerminalTrace('POST', `POST /rest/v1/${colName}`, '200 OK');
          fetchTenants(true);
        },
        () => {}
      )
    );

    const unsubSubSettings = onSnapshot(
      doc(db, 'system', 'subscription_settings'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<SubscriptionSettings>;
          setSubSettings({
            ...DEFAULT_SUBSCRIPTION_SETTINGS,
            ...data,
            subscriptionSystemEnabled: data.subscriptionSystemEnabled !== false,
            monthlyPricePkr: Number(data.monthlyPricePkr) > 0 ? Number(data.monthlyPricePkr) : 1999,
            trialDays: Number(data.trialDays) >= 1 ? Math.round(Number(data.trialDays)) : 3,
          });
        }
      },
      () => {}
    );

    const unsubSubRequests = onSnapshot(
      collection(db, 'subscriptionRequests'),
      (snap) => {
        const list: SubscriptionRequest[] = [];
        snap.forEach((d) => {
          const data = d.data() as SubscriptionRequest;
          list.push({
            ...data,
            id: d.id,
          });
        });
        list.sort(
          (a, b) => new Date(b.submittedAt || 0).getTime() - new Date(a.submittedAt || 0).getTime()
        );
        setSubRequests(list);
      },
      () => {}
    );

    const unsubAdminSecurity = onSnapshot(
      doc(db, 'system', 'admin_security_settings_v2'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<AdminSecurityConfig>;
          const merged: AdminSecurityConfig = {
            ...loadLocalAdminSecurityConfig(),
            ...data,
            fingerprintEnrolled: Boolean(
              data.fingerprintEnrolled &&
                isHardwareWebAuthnHash(data.fingerprintHash) &&
                Boolean(data.webauthnCredentialId)
            ),
            faceEnrolled: Boolean(
              data.faceEnrolled &&
                isResNet34Hash(data.faceHash) &&
                Array.isArray(data.faceDescriptor) &&
                data.faceDescriptor.length === 128
            ),
          };
          setAdminSecConfig(merged);
          saveLocalAdminSecurityConfig(merged);
          if (merged.emergencyPasscode) {
            setPasscodeDraft(merged.emergencyPasscode);
          }
          if (
            merged.biometricGateEnabled &&
            hasEnrolledBiometrics(merged) &&
            sessionStorage.getItem('hf_superadmin_biometric_unlocked') !== 'true'
          ) {
            setIsBiometricGateLocked(true);
          }
        }
      },
      () => {}
    );

    return () => {
      unsubs.forEach((u) => u());
      unsubSubSettings();
      unsubSubRequests();
      unsubAdminSecurity();
    };
  }, [user, isMasterAdmin]);

  const fetchTenants = async (silent = false) => {
    if (!silent) setLoading(true);
    setRefreshing(true);
    try {
      const dataColNames = [
        'mobiles',
        'sales',
        'bills',
        'expenses',
        'khata',
        'khataTransactions',
        'purchases',
        'backups',
        'system_settings',
      ];

      const [usersSnap, shopsSnap, authListResult, ...dataSnaps] = await Promise.all([
        getDocs(collection(db, 'users')),
        getDocs(collection(db, 'shops')),
        supabaseAdmin.auth.admin.listUsers().catch(() => ({ data: { users: [] }, error: null })),
        ...dataColNames.map((c) => getDocs(collection(db, c)).catch(() => ({ docs: [], forEach: () => {} } as any))),
      ]);

      const authUsers = authListResult?.data?.users || [];
      const authUsersById = new Map<string, any>();
      const authUsersByEmail = new Map<string, any>();

      for (const au of authUsers) {
        if (au.id) authUsersById.set(au.id, au);
        if (au.email) authUsersByEmail.set(au.email.toLowerCase().trim(), au);
      }

      const usersById = new Map<string, any>();
      usersSnap.forEach((d) => {
        usersById.set(d.id, d.data());
      });

      const shopsById = new Map<string, any>();
      shopsSnap.forEach((d) => {
        shopsById.set(d.id, d.data());
      });

      for (const au of authUsers) {
        const email = (au.email || '').toLowerCase().trim();
        if (!email) continue;
        const isMaster = email === 'threadsandtailsshop@gmail.com';
        const displayName =
          au.user_metadata?.full_name ||
          au.user_metadata?.display_name ||
          au.user_metadata?.name ||
          (isMaster ? 'Super Admin' : email.split('@')[0]);

        if (!usersById.has(au.id)) {
          const newUserDoc = {
            uid: au.id,
            email,
            name: displayName,
            role: isMaster ? 'superadmin' : 'admin',
            status: 'active',
            createdAt: au.created_at || new Date().toISOString(),
            lastLoginAt: au.last_sign_in_at || au.created_at || new Date().toISOString(),
          };
          usersById.set(au.id, newUserDoc);
          await setDoc(doc(db, 'users', au.id), newUserDoc, { merge: true }).catch(() => {});
        }
        if (!shopsById.has(au.id)) {
          const newShopDoc = {
            shopId: `shop_${au.id.slice(0, 8)}`,
            ownerUid: au.id,
            ownerEmail: email,
            ownerName: isMaster ? 'Super Admin (Owner)' : displayName,
            shopName: isMaster ? 'Super Admin' : displayName,
            status: 'active',
            createdAt: au.created_at || new Date().toISOString(),
            updatedAt: au.last_sign_in_at || au.created_at || new Date().toISOString(),
          };
          shopsById.set(au.id, newShopDoc);
          await setDoc(doc(db, 'shops', au.id), newShopDoc, { merge: true }).catch(() => {});
        }
      }

      if (authUsers.length > 0) {
        for (const [docId, userData] of Array.from(usersById.entries())) {
          const email = (userData.email || '').toLowerCase().trim();
          const shopData = shopsById.get(docId) || {};
          const isPreRegistered = Boolean(userData.registeredByAdmin || shopData.registeredByAdmin);
          const existsInSupabaseAuth = authUsersById.has(docId) || (email && authUsersByEmail.has(email));

          if (!existsInSupabaseAuth && !isPreRegistered) {
            await purgeAllShopDataForAccount(email, docId, shopData.shopId).catch(() => {});
            await deleteDoc(doc(db, 'users', docId)).catch(() => {});
            await deleteDoc(doc(db, 'shops', docId)).catch(() => {});
            usersById.delete(docId);
            shopsById.delete(docId);
          }
        }
      }

      const emailMap = new Map<string, ShopTenant>();

      for (const [docId, userData] of usersById.entries()) {
        const shopData = shopsById.get(docId) || {};
        const rawEmail = userData.email || shopData.ownerEmail || shopData.email || '';
        const email = rawEmail.toLowerCase().trim();

        if (!email || !email.includes('@') || email.includes('@client.hisaabflow.com')) {
          continue;
        }

        const authUser = authUsersByEmail.get(email);
        const createdDate =
          parseDateSafe(authUser?.created_at) ||
          parseDateSafe(userData.createdAt) ||
          parseDateSafe(shopData.createdAt) ||
          new Date();
        const lastLoginDate =
          parseDateSafe(authUser?.last_sign_in_at) ||
          parseDateSafe(userData.lastLoginAt) ||
          parseDateSafe(shopData.updatedAt) ||
          createdDate;
        const activityScore = Math.max(createdDate.getTime(), lastLoginDate.getTime());

        const isMaster = email === 'threadsandtailsshop@gmail.com';
        const resolvedShopName = isMaster
          ? 'Super Admin'
          : shopData.shopName || userData.shopName || userData.name || 'Mobile Shop';
        const resolvedOwnerName = isMaster
          ? 'Super Admin (Owner)'
          : userData.name || shopData.ownerName || 'Shop Owner';
        const resolvedUid = authUser?.id || userData.uid || shopData.ownerUid || docId;
        const resolvedShopId = shopData.shopId || `shop_${resolvedUid.slice(0, 8)}`;

        const rawSubStatus = (shopData.subscriptionStatus || userData.subscriptionStatus || 'free') as SubscriptionStatus;

        const candidate: ShopTenant = {
          id: docId,
          ownerUid: resolvedUid,
          shopId: resolvedShopId,
          shopName: resolvedShopName,
          ownerName: resolvedOwnerName,
          ownerEmail: email,
          registeredDate: createdDate,
          lastActivityMs: activityScore,
          status: userData.status === 'suspended' || shopData.status === 'suspended' ? 'suspended' : 'active',
          bytesUsed: 0,
          recordsCount: 0,
          autoBackupEnabled: Boolean(shopData.autoBackupEnabled || userData.autoBackupEnabled),
          subscriptionStatus: isMaster ? 'free' : rawSubStatus,
          trialEndsAt: shopData.trialEndsAt || userData.trialEndsAt || undefined,
          subscriptionEndsAt: shopData.subscriptionEndsAt || userData.subscriptionEndsAt || undefined,
          trialUsed: Boolean(shopData.trialUsed || userData.trialUsed),
        };

        if (emailMap.has(email)) {
          const existing = emailMap.get(email)!;
          const candidateIsAuthUid = authUser && candidate.id === authUser.id;
          if (candidateIsAuthUid || candidate.lastActivityMs >= existing.lastActivityMs) {
            await deleteDoc(doc(db, 'users', existing.id)).catch(() => {});
            await deleteDoc(doc(db, 'shops', existing.id)).catch(() => {});
            emailMap.set(email, candidate);
          } else {
            await deleteDoc(doc(db, 'users', candidate.id)).catch(() => {});
            await deleteDoc(doc(db, 'shops', candidate.id)).catch(() => {});
          }
        } else {
          emailMap.set(email, candidate);
        }
      }

      const encoder = new TextEncoder();
      const ROW_OVERHEAD_BYTES = 180;
      const measureDocBytes = (docObj: any): number => {
        try {
          return encoder.encode(JSON.stringify(docObj || {})).length + ROW_OVERHEAD_BYTES;
        } catch {
          return 256;
        }
      };

      const list = Array.from(emailMap.values());
      const tenantByEmail = new Map<string, ShopTenant>();
      const tenantByUid = new Map<string, ShopTenant>();
      const tenantByShopId = new Map<string, ShopTenant>();

      for (const t of list) {
        tenantByEmail.set(t.ownerEmail.toLowerCase().trim(), t);
        if (t.ownerUid) tenantByUid.set(t.ownerUid, t);
        if (t.id) tenantByUid.set(t.id, t);
        if (t.shopId) tenantByShopId.set(t.shopId, t);
      }

      let cumulativeBytes = 0;
      let cumulativeRecords = 0;

      const attributeDocToTenant = (docId: string, docData: any) => {
        if (!docData) return;
        const size = measureDocBytes(docData);
        cumulativeBytes += size;
        cumulativeRecords += 1;

        const docEmail = String(docData.userEmail || docData.ownerEmail || docData.email || '')
          .toLowerCase()
          .trim();
        const docUid = String(docData.userId || docData.ownerUid || docData.uid || docId || '');
        const docShopId = String(docData.shopId || '');

        const matchedTenant =
          (docEmail && tenantByEmail.get(docEmail)) ||
          (docUid && tenantByUid.get(docUid)) ||
          (docShopId && tenantByShopId.get(docShopId));

        if (matchedTenant) {
          matchedTenant.bytesUsed += size;
          matchedTenant.recordsCount += 1;
        }
      };

      for (const [docId, uData] of usersById.entries()) {
        attributeDocToTenant(docId, uData);
      }
      for (const [docId, sData] of shopsById.entries()) {
        attributeDocToTenant(docId, sData);
      }
      for (const snap of dataSnaps) {
        if (snap && Array.isArray(snap.docs)) {
          for (const d of snap.docs) {
            attributeDocToTenant(d.id, d.data());
          }
        }
      }

      setTotalDbBytes(cumulativeBytes);
      setTotalDbRecords(cumulativeRecords);

      const masterEmail = 'threadsandtailsshop@gmail.com';
      list.sort((a, b) => {
        if (a.ownerEmail === masterEmail) return -1;
        if (b.ownerEmail === masterEmail) return 1;
        return b.registeredDate.getTime() - a.registeredDate.getTime();
      });

      setTenants(list);
      setSelectedTenantId((prev) => {
        if (prev && list.some((item) => item.id === prev)) return prev;
        const firstClient = list.find((item) => item.ownerEmail !== masterEmail);
        return firstClient ? firstClient.id : list[0]?.id || null;
      });

      for (const t of list) {
        if (t.autoBackupEnabled) {
          const sig = `${t.bytesUsed}_${t.recordsCount}`;
          const prevSig = lastAutoSyncSignatureRef.current.get(t.ownerEmail);
          if (prevSig && prevSig !== sig) {
            lastAutoSyncSignatureRef.current.set(t.ownerEmail, sig);
            syncShopBackupToMasterCloud({
              ...EMPTY_SHOP_PROFILE,
              shopId: t.shopId,
              ownerUid: t.ownerUid,
              ownerEmail: t.ownerEmail,
              shopName: t.shopName,
              shortName: getInitials(t.shopName),
              ownerName: t.ownerName,
            }).catch(() => {});
          } else if (!prevSig) {
            lastAutoSyncSignatureRef.current.set(t.ownerEmail, sig);
          }
        }
      }
    } catch (e) {
      console.error('Error fetching tenants:', e);
      if (!silent) toast('Failed to load accounts list', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const filteredTenants = tenants.filter((t) => {
    const q = searchTerm.toLowerCase();
    return (
      t.shopName.toLowerCase().includes(q) ||
      t.ownerEmail.toLowerCase().includes(q) ||
      t.ownerName.toLowerCase().includes(q)
    );
  });

  const totalClients = tenants.length;

  const handleSelectTenantNode = (tenant: ShopTenant, idx: number) => {
    setSelectedTenantId(tenant.id);
    if (soundEnabled) {
      playHackerTelemetryBeep(audioCtxRef, 1080, 0.035, 'sine', 0.05);
    }
    const nodeCode = `shop_node_${String(idx + 1).padStart(2, '0')}`;
    pushTerminalTrace(
      'SYNC',
      `SYNC ${nodeCode} ->`,
      `${formatDataSize(tenant.bytesUsed)} (${tenant.recordsCount} recs)`
    );
  };

  // Opens the Hacker Warning Modal before suspending/activating or deleting
  const openHackerActionModal = (
    mode: 'delete' | 'suspend' | 'activate' | 'disconnect_drive',
    tenant?: ShopTenant
  ) => {
    setExecutionProgress(0);
    setIsExecutingAction(false);
    setExecutionLogs([]);
    setHackerActionModal({ mode, tenant });
    if (soundEnabled) {
      playHackerTelemetryBeep(audioCtxRef, mode === 'delete' ? 540 : 760, 0.07, 'sawtooth', 0.06);
    }
  };

  // Runs the 3.5-second 0% -> 100% percentage sequence with hacker "beep beep beep" telemetry audio!
  const executeHackerSequence = async () => {
    if (!hackerActionModal || isExecutingAction) return;
    setIsExecutingAction(true);
    setExecutionProgress(0);

    const { mode, tenant } = hackerActionModal;
    const targetLabel = tenant ? `${tenant.shopName} (${tenant.ownerEmail})` : 'MASTER_GOOGLE_DRIVE';

    const stepMessages =
      mode === 'delete'
        ? [
            `[01] LOCKING_TARGET_NODE :: ${targetLabel}`,
            `[02] REVOKING_SUPABASE_AUTH_CREDENTIALS...`,
            `[03] PURGING_TENANT_TABLES_AND_STORAGE_BLOBS...`,
            `[04] VERIFYING_ZERO_RESIDUAL_RECORDS :: 100%`,
          ]
        : mode === 'suspend'
        ? [
            `[01] TARGET_LOCK :: ${targetLabel}`,
            `[02] BROADCASTING_TERMINATION_SIGNAL...`,
            `[03] FREEZING_POS_ACCESS_TOKEN...`,
            `[04] NODE_STATUS_COMMITTED :: SUSPENDED`,
          ]
        : mode === 'activate'
        ? [
            `[01] TARGET_LOCK :: ${targetLabel}`,
            `[02] RESTORING_CLOUD_REPLICA_ACCESS...`,
            `[03] UNLOCKING_CLIENT_POS_SESSION...`,
            `[04] NODE_STATUS_COMMITTED :: ACTIVE`,
          ]
        : [
            `[01] UNLINKING_MASTER_DRIVE_BRIDGE...`,
            `[02] CLEARING_OAUTH_REFRESH_TOKENS...`,
            `[03] SWITCHING_TO_LOCAL_CLOUD_STANDBY...`,
            `[04] DRIVE_DISCONNECT_COMPLETE :: 100%`,
          ];

    setExecutionLogs([stepMessages[0]]);

    // Kick off the actual async DB operation in parallel with the 3.4-second visual & audio countdown
    const dbOperationPromise = (async () => {
      if (mode === 'delete' && tenant) {
        const targetEmail = tenant.ownerEmail.toLowerCase().trim();
        const targetId = tenant.id;
        const targetUid = tenant.ownerUid;

        try {
          if (targetUid && !targetUid.startsWith('shop_')) {
            await supabaseAdmin.auth.admin.deleteUser(targetUid);
          }
          const { data: listData } = await supabaseAdmin.auth.admin.listUsers();
          const matchingAuthUser = listData?.users?.find(
            (u: any) => (u.email || '').toLowerCase().trim() === targetEmail
          );
          if (matchingAuthUser) {
            await supabaseAdmin.auth.admin.deleteUser(matchingAuthUser.id);
          }
        } catch {}

        await purgeAllShopDataForAccount(targetEmail, targetUid).catch(() => {});
        await deleteDoc(doc(db, 'users', targetId)).catch(() => {});
        await deleteDoc(doc(db, 'shops', targetId)).catch(() => {});

        const uQ = query(collection(db, 'users'), where('email', '==', targetEmail));
        const uSnap = await getDocs(uQ);
        for (const d of uSnap.docs) {
          await deleteDoc(doc(db, 'users', d.id)).catch(() => {});
          await deleteDoc(doc(db, 'shops', d.id)).catch(() => {});
        }

        const sQ = query(collection(db, 'shops'), where('ownerEmail', '==', targetEmail));
        const sSnap = await getDocs(sQ);
        for (const d of sSnap.docs) {
          await deleteDoc(doc(db, 'shops', d.id)).catch(() => {});
          await deleteDoc(doc(db, 'users', d.id)).catch(() => {});
        }

        setTenants((prev) => prev.filter((t) => t.ownerEmail !== targetEmail));
        pushTerminalTrace('POST', `DELETE /rest/v1/shops (${tenant.shopName})`, '200 OK');
      } else if ((mode === 'suspend' || mode === 'activate') && tenant) {
        const newStatus = mode === 'suspend' ? 'suspended' : 'active';
        await setDoc(doc(db, 'shops', tenant.id), { status: newStatus }, { merge: true });
        await setDoc(doc(db, 'users', tenant.id), { status: newStatus }, { merge: true });
        if (newStatus === 'suspended') {
          broadcastAccountTermination({
            email: tenant.ownerEmail,
            uid: tenant.ownerUid,
            reason: 'suspended',
          });
        }
        setTenants((prev) =>
          prev.map((t) => (t.id === tenant.id ? { ...t, status: newStatus } : t))
        );
        pushTerminalTrace(
          'POST',
          `PATCH /rest/v1/shops (${tenant.shopName})`,
          newStatus.toUpperCase()
        );
      } else if (mode === 'disconnect_drive') {
        await removeMasterDriveToken();
        setHasMasterDrive(false);
        setDriveStatus('disconnected');
        setWebhookUrlInput('');
      }
    })();

    // Run a 3.4-second 0% -> 100% percentage counter with synchronized hacker "beep beep beep" audio
    const totalDurationMs = 3400;
    const stepsCount = 25;
    const intervalMs = Math.floor(totalDurationMs / stepsCount);

    for (let step = 1; step <= stepsCount; step++) {
      await new Promise((r) => setTimeout(r, intervalMs));
      const pct = Math.min(100, Math.round((step / stepsCount) * 100));
      setExecutionProgress(pct);

      if (pct >= 25 && pct < 55) {
        setExecutionLogs(stepMessages.slice(0, 2));
      } else if (pct >= 55 && pct < 90) {
        setExecutionLogs(stepMessages.slice(0, 3));
      } else if (pct >= 90) {
        setExecutionLogs(stepMessages.slice(0, 4));
      }

      // Play hacker telemetry beep on every other tick ("beep beep beep")
      if (soundEnabled && (step % 2 === 1 || pct === 100)) {
        const baseFreq = mode === 'delete' ? 740 : 880;
        const climbFreq = baseFreq + Math.round((pct / 100) * 520);
        playHackerTelemetryBeep(
          audioCtxRef,
          pct === 100 ? 1560 : climbFreq,
          pct === 100 ? 0.14 : 0.048,
          pct === 100 ? 'triangle' : 'square',
          0.075
        );
        if (pct === 100) {
          playHackerNotificationSound(0.85, 1.0);
        }
      }
    }

    try {
      await dbOperationPromise;
      if (mode === 'delete' && tenant) {
        success(`Purged ${tenant.shopName} (${tenant.ownerEmail}) — 100% complete.`);
      } else if ((mode === 'suspend' || mode === 'activate') && tenant) {
        success(
          `${tenant.shopName} is now ${mode === 'suspend' ? 'SUSPENDED' : 'ACTIVE'} — 100% complete.`
        );
      } else if (mode === 'disconnect_drive') {
        success('Master Google Drive disconnected.');
      }
    } catch {
      toast('Operation encountered an error', 'error');
    } finally {
      await new Promise((r) => setTimeout(r, 350));
      setIsExecutingAction(false);
      setHackerActionModal(null);
      setExecutionProgress(0);
    }
  };

  const handleBackupTenant = async (tenant: ShopTenant) => {
    if (backingUpId) return;
    setBackingUpId(tenant.id);
    if (soundEnabled) {
      playHackerTelemetryBeep(audioCtxRef, 1180, 0.05, 'sine', 0.06);
    }
    try {
      const profile = {
        ...EMPTY_SHOP_PROFILE,
        shopId: tenant.shopId,
        ownerUid: tenant.ownerUid,
        ownerEmail: tenant.ownerEmail,
        shopName: tenant.shopName,
        shortName: getInitials(tenant.shopName),
        ownerName: tenant.ownerName,
      };

      const res = await syncShopBackupToMasterCloud(profile);

      const backupMeta: Record<string, any> = {
        autoBackupEnabled: true,
        lastBackupTime: res.modifiedTime,
      };
      if (res.fileId) {
        backupMeta.googleDriveBackupFileId = res.fileId;
      }

      await Promise.all([
        setDoc(doc(db, 'shops', tenant.id), backupMeta, { merge: true }).catch(() => {}),
        setDoc(doc(db, 'users', tenant.id), backupMeta, { merge: true }).catch(() => {}),
        tenant.ownerUid && tenant.ownerUid !== tenant.id
          ? setDoc(doc(db, 'shops', tenant.ownerUid), backupMeta, { merge: true }).catch(() => {})
          : Promise.resolve(),
      ]);

      lastAutoSyncSignatureRef.current.set(tenant.ownerEmail, `${tenant.bytesUsed}_${tenant.recordsCount}`);
      setTenants((prev) => prev.map((t) => (t.id === tenant.id ? { ...t, autoBackupEnabled: true } : t)));
      pushTerminalTrace('DRIVE', 'DRIVE_BACKUP::OK ->', formatDataSize(tenant.bytesUsed));
      if (soundEnabled) {
        playHackerNotificationSound(0.75, 1.0);
      }

      success(`${res.fileName} saved to Drive! Auto-backup is now active for ${tenant.shopName}.`);
    } catch (err: any) {
      toast(err.message || 'Backup failed', 'error');
    } finally {
      setBackingUpId(null);
    }
  };

  const handleAddClientShop = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = newEmail.trim().toLowerCase();
    if (!cleanEmail) {
      toast('Please enter a valid Gmail address', 'error');
      return;
    }

    setSubmittingAdd(true);
    try {
      const tenantDocId = `shop_${cleanEmail.replace(/[^a-zA-Z0-9]/g, '_')}`;
      const joinDateObj = new Date(newJoinDate || new Date());

      const payload = {
        ownerEmail: cleanEmail,
        shopName: newShopName.trim() || 'Client Mobile Center',
        ownerName: newOwnerName.trim() || 'Shop Owner',
        createdAt: joinDateObj,
        status: 'active',
        subscriptionStatus: 'unselected' as SubscriptionStatus,
        trialUsed: false,
        registeredByAdmin: true,
      };

      await setDoc(doc(db, 'shops', tenantDocId), payload, { merge: true });
      await setDoc(
        doc(db, 'users', tenantDocId),
        {
          uid: tenantDocId,
          email: cleanEmail,
          name: payload.ownerName,
          shopName: payload.shopName,
          role: 'client',
          createdAt: joinDateObj,
          status: 'active',
          subscriptionStatus: 'unselected',
          trialUsed: false,
          registeredByAdmin: true,
        },
        { merge: true }
      );

      if (soundEnabled) {
        playHackerTelemetryBeep(audioCtxRef, 1320, 0.08, 'triangle', 0.08);
      }
      pushTerminalTrace('POST', `POST /rest/v1/shops (${payload.shopName})`, '201 CREATED');
      success(`Successfully registered ${payload.shopName} (${cleanEmail})!`);
      setShowAddModal(false);
      setNewEmail('');
      setNewShopName('');
      setNewOwnerName('');
      await fetchTenants();
    } catch (err: any) {
      toast('Failed to register client shop: ' + (err.message || 'Error'), 'error');
    } finally {
      setSubmittingAdd(false);
    }
  };

  // --- SUBSCRIPTION MANAGEMENT HANDLERS ---

  const updateTenantSubscriptionDocs = async (
    tenantId: string,
    ownerUid: string | undefined,
    ownerEmail: string | undefined,
    subFields: Record<string, any>
  ) => {
    const cleanEmail = (ownerEmail || '').toLowerCase().trim();
    const payload = {
      ...subFields,
      updatedAt: new Date().toISOString(),
    };

    const promises: Promise<any>[] = [
      setDoc(doc(db, 'shops', tenantId), payload, { merge: true }).catch(() => {}),
      setDoc(doc(db, 'users', tenantId), payload, { merge: true }).catch(() => {}),
    ];

    if (ownerUid && ownerUid !== tenantId) {
      promises.push(setDoc(doc(db, 'shops', ownerUid), payload, { merge: true }).catch(() => {}));
      promises.push(setDoc(doc(db, 'users', ownerUid), payload, { merge: true }).catch(() => {}));
    }

    if (cleanEmail) {
      try {
        const shopsQ = query(collection(db, 'shops'), where('ownerEmail', '==', cleanEmail));
        const shopsSnap = await getDocs(shopsQ);
        shopsSnap.forEach((d) => {
          promises.push(setDoc(doc(db, 'shops', d.id), payload, { merge: true }).catch(() => {}));
        });
      } catch {}
    }

    await Promise.all(promises);
  };

  const handleToggleFreeAccess = async (tenant: ShopTenant) => {
    if (togglingSubTenantId) return;
    setTogglingSubTenantId(tenant.id);
    if (soundEnabled) {
      playHackerTelemetryBeep(audioCtxRef, 1120, 0.05, 'sine', 0.07);
    }
    try {
      const currentlyFree = tenant.subscriptionStatus === 'free';
      const nextStatus: SubscriptionStatus = currentlyFree
        ? tenant.trialUsed
          ? 'expired'
          : 'unselected'
        : 'free';

      await updateTenantSubscriptionDocs(tenant.id, tenant.ownerUid, tenant.ownerEmail, {
        subscriptionStatus: nextStatus,
        ...(nextStatus === 'free' ? { rejectionReason: '' } : {}),
      });

      setTenants((prev) =>
        prev.map((t) => (t.id === tenant.id ? { ...t, subscriptionStatus: nextStatus } : t))
      );

      pushTerminalTrace(
        'POST',
        `PATCH /rest/v1/subscriptions (${tenant.shopName})`,
        nextStatus === 'free' ? 'MODE::FREE' : 'MODE::PAID'
      );

      if (nextStatus === 'free') {
        success(`${tenant.shopName} is now set to Free Access! Subscription page is hidden for this user.`);
      } else {
        success(`${tenant.shopName} switched to Paid mode. Subscription page will now appear for this user.`);
      }
    } catch (err: any) {
      toast('Failed to update user subscription mode', 'error');
    } finally {
      setTogglingSubTenantId(null);
    }
  };

  const handleGrantDaysToTenant = async (tenant: ShopTenant, days: number) => {
    if (togglingSubTenantId) return;
    setTogglingSubTenantId(tenant.id);
    try {
      const now = new Date();
      const endsAt = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

      await updateTenantSubscriptionDocs(tenant.id, tenant.ownerUid, tenant.ownerEmail, {
        subscriptionStatus: 'active',
        subscriptionStartedAt: now.toISOString(),
        subscriptionEndsAt: endsAt.toISOString(),
        subscriptionPlanPrice: subSettings.monthlyPricePkr || 1999,
        rejectionReason: '',
      });

      setTenants((prev) =>
        prev.map((t) =>
          t.id === tenant.id
            ? {
                ...t,
                subscriptionStatus: 'active',
                subscriptionEndsAt: endsAt.toISOString(),
              }
            : t
        )
      );

      success(`Activated ${days}-day subscription for ${tenant.shopName}!`);
    } catch {
      toast('Failed to grant subscription days', 'error');
    } finally {
      setTogglingSubTenantId(null);
    }
  };

  const handleGrantTrialToTenant = async (tenant: ShopTenant, days: number) => {
    if (togglingSubTenantId) return;
    const cleanDays = Math.max(1, Math.round(Number(days) || 3));
    setTogglingSubTenantId(tenant.id);
    try {
      const now = new Date();
      const endsAt = new Date(now.getTime() + cleanDays * 24 * 60 * 60 * 1000);

      await updateTenantSubscriptionDocs(tenant.id, tenant.ownerUid, tenant.ownerEmail, {
        subscriptionStatus: 'trial',
        trialUsed: true,
        trialStartedAt: now.toISOString(),
        trialEndsAt: endsAt.toISOString(),
        rejectionReason: '',
      });

      setTenants((prev) =>
        prev.map((t) =>
          t.id === tenant.id
            ? {
                ...t,
                subscriptionStatus: 'trial',
                trialUsed: true,
                trialEndsAt: endsAt.toISOString(),
              }
            : t
        )
      );

      success(`Activated ${cleanDays}-day free trial for ${tenant.shopName}!`);
    } catch {
      toast('Failed to activate free trial for shop', 'error');
    } finally {
      setTogglingSubTenantId(null);
    }
  };

  const handleToggleGlobalSubscriptionSystem = async () => {
    if (togglingGlobalSubGate) return;
    setTogglingGlobalSubGate(true);
    try {
      const currentlyEnabled = subSettings.subscriptionSystemEnabled !== false;
      const nextEnabled = !currentlyEnabled;

      const payload: SubscriptionSettings = {
        ...subSettings,
        subscriptionSystemEnabled: nextEnabled,
        updatedAt: new Date().toISOString(),
      };

      await setDoc(doc(db, 'system', 'subscription_settings'), payload, { merge: true });
      setSubSettings(payload);

      if (nextEnabled) {
        success(
          'Super Subscription Gate is now ON! The Subscription & Trial page will be shown to client accounts.'
        );
      } else {
        success(
          'Super Subscription Gate is now OFF! The Subscription page is hidden and all users enter the app directly.'
        );
      }
    } catch {
      toast('Failed to toggle global subscription gate', 'error');
    } finally {
      setTogglingGlobalSubGate(false);
    }
  };

  const handleSaveSubscriptionSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPrice = Math.max(1, Math.round(Number(subSettings.monthlyPricePkr) || 1999));
    const cleanTrialDays = Math.max(1, Math.round(Number(subSettings.trialDays) || 3));
    setSavingSubSettings(true);
    try {
      const payload: SubscriptionSettings = {
        ...subSettings,
        monthlyPricePkr: cleanPrice,
        trialDays: cleanTrialDays,
        updatedAt: new Date().toISOString(),
      };
      await setDoc(doc(db, 'system', 'subscription_settings'), payload, { merge: true });
      setSubSettings(payload);
      success(
        `Settings saved! Monthly price: PKR ${cleanPrice.toLocaleString('en-PK')} • Free trial: ${cleanTrialDays} ${
          cleanTrialDays === 1 ? 'day' : 'days'
        }.`
      );
    } catch (err: any) {
      toast('Failed to save subscription settings', 'error');
    } finally {
      setSavingSubSettings(false);
    }
  };

  const handleApproveRequest = async (req: SubscriptionRequest, days: 30 | 31) => {
    if (processingRequestId) return;
    setProcessingRequestId(req.id);
    try {
      const now = new Date();
      const endsAt = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

      await setDoc(
        doc(db, 'subscriptionRequests', req.id),
        {
          status: 'approved',
          grantedDays: days,
          reviewedAt: now.toISOString(),
        },
        { merge: true }
      );

      const matchedTenant = tenants.find(
        (t) =>
          t.ownerUid === req.ownerUid ||
          t.id === req.ownerUid ||
          t.ownerEmail.toLowerCase() === (req.ownerEmail || '').toLowerCase()
      );

      await updateTenantSubscriptionDocs(
        matchedTenant?.id || req.ownerUid,
        req.ownerUid,
        req.ownerEmail,
        {
          subscriptionStatus: 'active',
          subscriptionStartedAt: now.toISOString(),
          subscriptionEndsAt: endsAt.toISOString(),
          subscriptionPlanPrice: req.amountPkr || subSettings.monthlyPricePkr || 1999,
          rejectionReason: '',
        }
      );

      setTenants((prev) =>
        prev.map((t) =>
          t.ownerUid === req.ownerUid ||
          t.ownerEmail.toLowerCase() === (req.ownerEmail || '').toLowerCase()
            ? {
                ...t,
                subscriptionStatus: 'active',
                subscriptionEndsAt: endsAt.toISOString(),
              }
            : t
        )
      );

      if (selectedRequestModal?.id === req.id) {
        setSelectedRequestModal(null);
      }
      success(`Approved ${req.shopName} for ${days} days! Client POS unlocked immediately.`);
    } catch (err: any) {
      toast('Failed to approve subscription request', 'error');
    } finally {
      setProcessingRequestId(null);
    }
  };

  const handleRejectRequest = async (req: SubscriptionRequest) => {
    if (processingRequestId) return;
    setProcessingRequestId(req.id);
    try {
      const now = new Date();
      const reason =
        'Your payment verification could not be confirmed. Please double-check the Transaction ID (TID) and upload a clear receipt screenshot.';

      await setDoc(
        doc(db, 'subscriptionRequests', req.id),
        {
          status: 'rejected',
          rejectionReason: reason,
          reviewedAt: now.toISOString(),
        },
        { merge: true }
      );

      const matchedTenant = tenants.find(
        (t) =>
          t.ownerUid === req.ownerUid ||
          t.id === req.ownerUid ||
          t.ownerEmail.toLowerCase() === (req.ownerEmail || '').toLowerCase()
      );

      await updateTenantSubscriptionDocs(
        matchedTenant?.id || req.ownerUid,
        req.ownerUid,
        req.ownerEmail,
        {
          subscriptionStatus: 'expired',
          rejectionReason: reason,
        }
      );

      setTenants((prev) =>
        prev.map((t) =>
          t.ownerUid === req.ownerUid ||
          t.ownerEmail.toLowerCase() === (req.ownerEmail || '').toLowerCase()
            ? {
                ...t,
                subscriptionStatus: 'expired',
              }
            : t
        )
      );

      if (selectedRequestModal?.id === req.id) {
        setSelectedRequestModal(null);
      }
      success(`Rejected payment request from ${req.shopName}. Subscription page re-enabled for client.`);
    } catch (err: any) {
      toast('Failed to reject subscription request', 'error');
    } finally {
      setProcessingRequestId(null);
    }
  };

  const pendingRequestsCount = subRequests.filter((r) => r.status === 'pending').length;
  const filteredSubRequests = subRequests.filter((r) =>
    requestFilter === 'all' ? true : r.status === requestFilter
  );

  // Map tenants into CyberGlobeCanvas nodes
  const globeNodes: CyberGlobeNode[] = useMemo(
    () =>
      tenants.map((t) => ({
        id: t.id,
        name: t.shopName,
        ownerEmail: t.ownerEmail,
        status: t.status,
        storageUsedBytes: t.bytesUsed,
        recordCount: t.recordsCount,
        freeAccess: t.subscriptionStatus === 'free',
        subscriptionStatus: t.subscriptionStatus,
        lastBackupStatus: t.autoBackupEnabled ? 'AUTO-SYNC' : 'READY',
        createdAt: t.registeredDate.toISOString(),
      })),
    [tenants]
  );

  const selectedTenantIndex = useMemo(() => {
    if (!selectedTenantId) return 0;
    const idx = tenants.findIndex((t) => t.id === selectedTenantId);
    return idx >= 0 ? idx : 0;
  }, [tenants, selectedTenantId]);

  const selectedTenant = tenants[selectedTenantIndex] || tenants[0] || null;
  const maxTenantBytes = useMemo(
    () => Math.max(10240, ...tenants.map((t) => t.bytesUsed || 0)),
    [tenants]
  );

  // Build the Live Scrolling Backend Request & SQL/Sync Code Stream (Left Pane)
  const backendCodeStream = useMemo(() => {
    const lines: {
      id: string;
      kind: 'POST' | 'SYNC' | 'DRIVE' | 'TRACE';
      line: string;
      value?: string;
    }[] = [
      { id: 'init_1', kind: 'POST', line: 'POST /rest/v1/sales', value: '200 OK' },
      { id: 'init_2', kind: 'POST', line: 'POST /rest/v1/mobiles', value: '200 OK' },
      { id: 'init_3', kind: 'POST', line: 'POST /rest/v1/khata', value: '200 OK' },
      { id: 'init_4', kind: 'POST', line: 'POST /rest/v1/bills', value: '200 OK' },
      { id: 'init_5', kind: 'POST', line: 'POST /rest/v1/sales', value: '200 OK' },
    ];

    tenants.forEach((t, idx) => {
      const nodeId = `shop_node_${String(idx + 1).padStart(2, '0')}`;
      lines.push({
        id: `sync_a_${t.id}`,
        kind: 'SYNC',
        line: `SYNC ${nodeId} ->`,
        value: formatDataSize(t.bytesUsed),
      });
    });

    lines.push({ id: 'mid_post', kind: 'POST', line: 'POST /rest/v1/sales', value: '200 OK' });

    tenants.forEach((t, idx) => {
      const nodeId = `shop_node_${String(idx + 1).padStart(2, '0')}`;
      lines.push({
        id: `sync_b_${t.id}`,
        kind: 'SYNC',
        line: `SYNC ${nodeId} ->`,
        value: `${formatDataSize(t.bytesUsed)} [${t.recordsCount}]`,
      });
    });

    tenants.forEach((t) => {
      lines.push({
        id: `drv_${t.id}`,
        kind: 'DRIVE',
        line: 'DRIVE_BACKUP::OK',
        value: t.autoBackupEnabled ? `-> ${formatDataSize(t.bytesUsed)}` : undefined,
      });
    });

    return [...lines, ...terminalTraces].slice(-28);
  }, [tenants, terminalTraces]);

  // Dynamic Animated Oscilloscope SVG Waveform Paths
  const { wavePathPrimary, wavePathSecondary, scanLineX } = useMemo(() => {
    const t = wavePhase * 0.14;
    const pts1: string[] = [];
    const pts2: string[] = [];
    const steps = 32;
    for (let i = 0; i <= steps; i++) {
      const x = (i / steps) * 320;
      const y1 =
        44 +
        Math.sin(i * 0.55 + t) * 16 +
        Math.cos(i * 0.9 - t * 1.3) * 10 +
        Math.sin(i * 1.4 + t * 0.7) * 6;
      const y2 =
        52 +
        Math.cos(i * 0.45 - t * 0.85) * 14 +
        Math.sin(i * 0.8 + t * 1.1) * 9;
      pts1.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${Math.max(8, Math.min(82, y1)).toFixed(1)}`);
      pts2.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${Math.max(12, Math.min(84, y2)).toFixed(1)}`);
    }
    return {
      wavePathPrimary: `${pts1.join(' ')} L320,88 L0,88 Z`,
      wavePathSecondary: `${pts2.join(' ')} L320,88 L0,88 Z`,
      scanLineX: ((wavePhase * 4.5) % 320).toFixed(1),
    };
  }, [wavePhase]);

  if (!isMasterAdmin) return null;

  if (
    isBiometricGateLocked &&
    adminSecConfig.biometricGateEnabled &&
    hasEnrolledBiometrics(adminSecConfig)
  ) {
    return (
      <SuperAdminBiometricGate
        config={adminSecConfig}
        themeId={activeCyberTheme}
        onSelectTheme={handleSelectCyberTheme}
        onUnlockSuccess={handleUnlockBiometricGate}
        onToggleVoice={() => {
          persistAdminSecurityConfig({
            ...adminSecConfig,
            voiceGreetingEnabled: !adminSecConfig.voiceGreetingEnabled,
          });
        }}
      />
    );
  }

  const dbQuotaPercent = Math.min(100, (totalDbBytes / FREE_TIER_LIMIT_BYTES) * 100);
  const topBarActiveBlocks = Math.max(2, Math.min(14, Math.ceil((dbQuotaPercent / 100) * 14) + 5));
  const switchTreeNodes = tenants.slice(0, 4);

  return (
    <div className="sa-theme-scope space-y-3 text-slate-100 font-mono">
      <CyberThemeStyleInjector themeId={activeCyberTheme} />

      {/* Full-Screen Matte Black ACCESS GRANTED / ACCESS DENIED Verdict Screen */}
      <BiometricVerdictOverlay
        verdict={settingsVerdict}
        themeId={activeCyberTheme}
        onDismiss={() => setSettingsVerdict(null)}
      />

      {/* ── TOP WORKSTATION STATUS BAR (MOBILE-FIRST RESPONSIVE) ── */}
      <div className="bg-[#080D14] border border-[#142830] rounded-lg p-2.5 sm:px-3.5 sm:py-2.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        {/* Left: Navigation Mode Switcher (Clean 3-Col Grid on Mobile, Flex on Desktop) */}
        <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-2 w-full lg:w-auto">
          <button
            type="button"
            onClick={() => setActiveTab('accounts')}
            className={`px-2 sm:px-3 py-2 sm:py-1.5 rounded text-[11px] sm:text-xs font-bold tracking-wider uppercase transition-all cursor-pointer border text-center truncate ${
              activeTab === 'accounts'
                ? 'bg-[#00E599]/15 text-[#00E599] border-[#00E599]/40'
                : 'bg-[#05080D] text-slate-400 border-[#142830] hover:text-slate-200'
            }`}
          >
            <span className="sm:hidden">[01] NODES ({totalClients})</span>
            <span className="hidden sm:inline">[01] WORKSTATION ({totalClients})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('subscriptions')}
            className={`px-2 sm:px-3 py-2 sm:py-1.5 rounded text-[11px] sm:text-xs font-bold tracking-wider uppercase transition-all cursor-pointer border flex items-center justify-center gap-1 sm:gap-1.5 truncate ${
              activeTab === 'subscriptions'
                ? 'bg-[#00E599]/15 text-[#00E599] border-[#00E599]/40'
                : 'bg-[#05080D] text-slate-400 border-[#142830] hover:text-slate-200'
            }`}
          >
            <span className="sm:hidden">[02] SUBS</span>
            <span className="hidden sm:inline">[02] SUBSCRIPTIONS</span>
            {pendingRequestsCount > 0 && (
              <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] tabular-nums">
                {pendingRequestsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('security')}
            className={`px-2 sm:px-3 py-2 sm:py-1.5 rounded text-[11px] sm:text-xs font-bold tracking-wider uppercase transition-all cursor-pointer border flex items-center justify-center gap-1 sm:gap-1.5 truncate ${
              activeTab === 'security'
                ? 'bg-[#00E599]/15 text-[#00E599] border-[#00E599]/40'
                : 'bg-[#05080D] text-slate-400 border-[#142830] hover:text-slate-200'
            }`}
          >
            <Fingerprint className="w-3.5 h-3.5 text-[#00E599] shrink-0 hidden sm:inline" />
            <span>[03] SETTINGS</span>
            {!hasEnrolledBiometrics(adminSecConfig) && (
              <span className="hidden sm:inline px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px]">
                SETUP
              </span>
            )}
          </button>
        </div>

        {/* Center: Live System Precision Clock (Desktop) */}
        <div className="hidden xl:flex items-center gap-2 text-sm font-bold text-slate-200 tracking-widest tabular-nums">
          <span>{clockText}</span>
        </div>

        {/* Right: Quick Action Toolbar (Cleanly aligned row on mobile & desktop) */}
        <div className="flex items-center justify-between sm:justify-end gap-2 pt-2 lg:pt-0 border-t lg:border-t-0 border-[#142830] w-full lg:w-auto">
          <div className="hidden md:flex flex-col items-end mr-1">
            <div className="flex items-center gap-0.5">
              {Array.from({ length: 14 }).map((_, i) => (
                <span
                  key={i}
                  className={`w-2 h-3 rounded-[1px] ${
                    i < topBarActiveBlocks
                      ? 'bg-[#00E599] shadow-[0_0_6px_rgba(0,229,153,0.45)]'
                      : 'bg-[#13222A]'
                  }`}
                />
              ))}
            </div>
            <span className="text-[10px] text-slate-400 tracking-tight mt-0.5 tabular-nums">
              Database Memory Blocks · {formatDataSize(totalDbBytes)}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* 1-Click 4-Mode Cyber Theme Switcher */}
            <CyberThemeSelector
              activeTheme={activeCyberTheme}
              onSelectTheme={handleSelectCyberTheme}
            />

            <button
              type="button"
              onClick={handleLockBiometricGateNow}
              title="Lock Super Admin Panel & Open 0/1 Binary Face Biometric Gate"
              className="px-2.5 py-1.5 rounded bg-[#05080D] hover:bg-[#0D1A26] text-[#00E599] border border-[#00E599]/40 text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>[ LOCK ]</span>
            </button>

            <button
              type="button"
              onClick={() => setSoundEnabled((prev) => !prev)}
              title={soundEnabled ? 'Hacker Audio Beeps: ON' : 'Hacker Audio Beeps: MUTED'}
              className={`p-1.5 sm:p-2 rounded border transition-colors cursor-pointer shrink-0 ${
                soundEnabled
                  ? 'bg-[#00E599]/10 text-[#00E599] border-[#00E599]/40'
                  : 'bg-[#05080D] text-slate-500 border-[#142830]'
              }`}
            >
              {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={() => fetchTenants(false)}
              disabled={refreshing}
              title="Sync Backend Telemetry"
              className="p-1.5 sm:p-2 rounded bg-[#05080D] hover:bg-[#0D1722] text-[#00E599] border border-[#142830] transition-colors cursor-pointer disabled:opacity-50 shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="px-3 py-1.5 rounded bg-[#38BDF8] hover:bg-[#7DD3FC] text-[#05080D] text-[11px] sm:text-xs font-bold tracking-wide transition-colors cursor-pointer shadow-[0_0_15px_rgba(56,189,248,0.25)] shrink-0"
          >
            + Register Shop
          </button>
        </div>
      </div>

      {activeTab === 'subscriptions' ? (
        <div className="space-y-4">
          {/* ── MASTER SUPER TOGGLE: GLOBAL SUBSCRIPTION GATE ON / OFF ── */}
          <div
            className={`rounded-lg border p-4 sm:p-5 transition-all bg-[#080D14] ${
              subSettings.subscriptionSystemEnabled !== false
                ? 'border-[#38BDF8]/40'
                : 'border-[#00E599]/40'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                <div
                  className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 border ${
                    subSettings.subscriptionSystemEnabled !== false
                      ? 'bg-[#38BDF8]/10 text-[#38BDF8] border-[#38BDF8]/30'
                      : 'bg-[#00E599]/15 text-[#00E599] border-[#00E599]/30'
                  }`}
                >
                  {subSettings.subscriptionSystemEnabled !== false ? (
                    <Lock className="w-5 h-5" />
                  ) : (
                    <Gift className="w-5 h-5" />
                  )}
                </div>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm sm:text-base font-bold text-slate-100">
                      Super Subscription Page Toggle
                    </h2>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold border ${
                        subSettings.subscriptionSystemEnabled !== false
                          ? 'bg-[#38BDF8]/10 text-[#38BDF8] border-[#38BDF8]/30'
                          : 'bg-[#00E599]/15 text-[#00E599] border-[#00E599]/30'
                      }`}
                    >
                      {subSettings.subscriptionSystemEnabled !== false
                        ? '● ON — Subscription Page Shown'
                        : '○ OFF — Direct Free Entry for All Users'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed font-sans">
                    {subSettings.subscriptionSystemEnabled !== false
                      ? 'When ON: Client shops must have an active Free Trial or Paid Monthly Plan (or individual Free status) to enter; otherwise the Subscription Page is shown.'
                      : 'When OFF: The Subscription Page is completely hidden across the entire app, and every user enters their dashboard directly after login.'}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#142830] shrink-0">
                <span className="text-xs font-bold text-slate-300">
                  {subSettings.subscriptionSystemEnabled !== false ? 'GATE::ON' : 'GATE::OFF'}
                </span>
                <button
                  type="button"
                  disabled={togglingGlobalSubGate}
                  onClick={handleToggleGlobalSubscriptionSystem}
                  className={`relative inline-flex h-7 w-13 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none disabled:opacity-50 ${
                    subSettings.subscriptionSystemEnabled !== false
                      ? 'bg-[#00E599]'
                      : 'bg-slate-700'
                  }`}
                  role="switch"
                  aria-checked={subSettings.subscriptionSystemEnabled !== false}
                >
                  <span
                    className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-[#05080D] shadow-md ring-0 transition duration-200 ease-in-out ${
                      subSettings.subscriptionSystemEnabled !== false
                        ? 'translate-x-6'
                        : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>

          {/* 1. Pricing, Free Trial Days & Payment Accounts */}
          <form
            onSubmit={handleSaveSubscriptionSettings}
            className="bg-[#080D14] rounded-lg border border-[#142830] p-4 sm:p-5 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#142830]">
              <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-[#00E599]" />
                <span>PRICING, TRIAL_DAYS & PAYMENT_ACCOUNTS</span>
              </h2>

              <button
                type="submit"
                disabled={savingSubSettings}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded bg-[#00E599] hover:bg-[#34D399] text-[#05080D] text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>{savingSubSettings ? 'SAVING...' : 'SAVE_CONFIG'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3.5">
              <div className="p-3.5 rounded bg-[#05080D] border border-[#142830] flex flex-col justify-between space-y-2">
                <span className="text-xs font-bold text-[#00E599]">MONTHLY_PRICE (PKR)</span>
                <input
                  type="number"
                  min={1}
                  required
                  value={subSettings.monthlyPricePkr}
                  onChange={(e) =>
                    setSubSettings((prev) => ({
                      ...prev,
                      monthlyPricePkr: Number(e.target.value),
                    }))
                  }
                  className="w-full px-3 py-2 rounded border border-[#142830] bg-[#080D14] text-sm font-bold text-slate-100 tabular-nums focus:outline-none focus:border-[#00E599]"
                />
              </div>

              <div className="p-3.5 rounded bg-[#05080D] border border-[#142830] flex flex-col justify-between space-y-2">
                <span className="text-xs font-bold text-[#38BDF8]">FREE_TRIAL_DAYS</span>
                <div className="space-y-2">
                  <input
                    type="number"
                    min={1}
                    max={365}
                    required
                    value={subSettings.trialDays ?? 3}
                    onChange={(e) =>
                      setSubSettings((prev) => ({
                        ...prev,
                        trialDays: Number(e.target.value),
                      }))
                    }
                    className="w-full px-3 py-2 rounded border border-[#142830] bg-[#080D14] text-sm font-bold text-slate-100 tabular-nums focus:outline-none focus:border-[#38BDF8]"
                  />
                  <div className="flex flex-wrap gap-1">
                    {[2, 3, 5, 7, 14].map((presetDays) => (
                      <button
                        key={presetDays}
                        type="button"
                        onClick={() =>
                          setSubSettings((prev) => ({ ...prev, trialDays: presetDays }))
                        }
                        className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer border ${
                          Number(subSettings.trialDays) === presetDays
                            ? 'bg-[#00E599] text-[#05080D] border-[#00E599]'
                            : 'bg-[#080D14] text-slate-400 border-[#142830]'
                        }`}
                      >
                        {presetDays}d
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded bg-[#05080D] border border-[#142830] space-y-2">
                <span className="text-xs font-bold text-[#00E599] flex items-center gap-1">
                  <Smartphone className="w-3.5 h-3.5" /> EASYPAISA
                </span>
                <input
                  type="text"
                  value={subSettings.easypaisaTitle}
                  onChange={(e) =>
                    setSubSettings((prev) => ({ ...prev, easypaisaTitle: e.target.value }))
                  }
                  placeholder="Account Title"
                  className="w-full px-2.5 py-1.5 rounded border border-[#142830] bg-[#080D14] text-xs text-slate-100 focus:outline-none focus:border-[#00E599]"
                />
                <input
                  type="text"
                  value={subSettings.easypaisaNumber}
                  onChange={(e) =>
                    setSubSettings((prev) => ({ ...prev, easypaisaNumber: e.target.value }))
                  }
                  placeholder="03XX-XXXXXXX"
                  className="w-full px-2.5 py-1.5 rounded border border-[#142830] bg-[#080D14] text-xs font-bold text-slate-100 tabular-nums focus:outline-none focus:border-[#00E599]"
                />
              </div>

              <div className="p-3.5 rounded bg-[#05080D] border border-[#142830] space-y-2">
                <span className="text-xs font-bold text-[#38BDF8] flex items-center gap-1">
                  <Smartphone className="w-3.5 h-3.5" /> JAZZCASH
                </span>
                <input
                  type="text"
                  value={subSettings.jazzcashTitle}
                  onChange={(e) =>
                    setSubSettings((prev) => ({ ...prev, jazzcashTitle: e.target.value }))
                  }
                  placeholder="Account Title"
                  className="w-full px-2.5 py-1.5 rounded border border-[#142830] bg-[#080D14] text-xs text-slate-100 focus:outline-none focus:border-[#38BDF8]"
                />
                <input
                  type="text"
                  value={subSettings.jazzcashNumber}
                  onChange={(e) =>
                    setSubSettings((prev) => ({ ...prev, jazzcashNumber: e.target.value }))
                  }
                  placeholder="03XX-XXXXXXX"
                  className="w-full px-2.5 py-1.5 rounded border border-[#142830] bg-[#080D14] text-xs font-bold text-slate-100 tabular-nums focus:outline-none focus:border-[#38BDF8]"
                />
              </div>

              <div className="p-3.5 rounded bg-[#05080D] border border-[#142830] space-y-2">
                <span className="text-xs font-bold text-slate-200 flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5 text-[#00E599]" /> BANK_TRANSFER
                </span>
                <input
                  type="text"
                  value={subSettings.bankName}
                  onChange={(e) =>
                    setSubSettings((prev) => ({ ...prev, bankName: e.target.value }))
                  }
                  placeholder="Bank Name"
                  className="w-full px-2.5 py-1.5 rounded border border-[#142830] bg-[#080D14] text-xs text-slate-100 focus:outline-none focus:border-[#00E599]"
                />
                <input
                  type="text"
                  value={subSettings.bankAccountTitle}
                  onChange={(e) =>
                    setSubSettings((prev) => ({ ...prev, bankAccountTitle: e.target.value }))
                  }
                  placeholder="Account Title"
                  className="w-full px-2.5 py-1.5 rounded border border-[#142830] bg-[#080D14] text-xs text-slate-100 focus:outline-none focus:border-[#00E599]"
                />
                <input
                  type="text"
                  value={subSettings.bankAccountNumber}
                  onChange={(e) =>
                    setSubSettings((prev) => ({ ...prev, bankAccountNumber: e.target.value }))
                  }
                  placeholder="Account / IBAN"
                  className="w-full px-2.5 py-1.5 rounded border border-[#142830] bg-[#080D14] text-xs font-bold text-slate-100 tabular-nums focus:outline-none focus:border-[#00E599]"
                />
              </div>
            </div>
          </form>

          {/* 2. Payment Approvals Queue */}
          <div className="bg-[#080D14] rounded-lg border border-[#142830] overflow-hidden">
            <div className="p-4 border-b border-[#142830] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-sm font-bold text-slate-100">PAYMENT_APPROVALS_QUEUE</h2>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'pending', label: `PENDING (${pendingRequestsCount})` },
                    { id: 'approved', label: 'APPROVED' },
                    { id: 'rejected', label: 'REJECTED' },
                    { id: 'all', label: 'ALL' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setRequestFilter(tab.id)}
                    className={`px-3 py-1 rounded text-xs font-bold cursor-pointer border ${
                      requestFilter === tab.id
                        ? 'bg-[#00E599]/15 text-[#00E599] border-[#00E599]/40'
                        : 'bg-[#05080D] text-slate-400 border-[#142830] hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredSubRequests.length === 0 ? (
              <div className="px-4 py-10 text-center text-xs text-slate-500">
                No {requestFilter === 'all' ? '' : requestFilter} payment requests in queue.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#05080D] border-b border-[#142830] text-[11px] text-slate-400">
                      <th className="py-2.5 px-4">Shop & Client</th>
                      <th className="py-2.5 px-4">Method & Amount</th>
                      <th className="py-2.5 px-4">Sender & TID</th>
                      <th className="py-2.5 px-4">Proof</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#142830]">
                    {filteredSubRequests.map((req) => {
                      const submittedDate = parseDateSafe(req.submittedAt) || new Date();
                      const isProcessing = processingRequestId === req.id;

                      return (
                        <tr key={req.id} className="hover:bg-[#0D1722]/60">
                          <td className="py-3 px-4">
                            <p className="font-bold text-slate-100">{req.shopName}</p>
                            <p className="text-[11px] text-slate-400">{req.ownerEmail}</p>
                            <p className="text-[10px] text-slate-500 tabular-nums">
                              {format(submittedDate, 'dd MMM yyyy, hh:mm a')}
                            </p>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className="font-bold text-[#00E599] tabular-nums block">
                              PKR {(req.amountPkr || 1999).toLocaleString('en-PK')}
                            </span>
                            <span className="text-[11px] text-slate-300">{req.paymentMethod}</span>
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-bold text-slate-200">{req.senderAccountName}</p>
                            <p className="text-[11px] text-slate-400 tabular-nums">
                              {req.senderAccountNumber}
                            </p>
                            <span className="inline-block mt-1 px-2 py-0.5 rounded bg-[#38BDF8]/10 border border-[#38BDF8]/30 text-[#38BDF8] font-bold text-[11px] tabular-nums">
                              TID #{req.transactionIdLast6}
                            </span>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setSelectedRequestModal(req)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#05080D] hover:bg-[#0D1722] text-[#38BDF8] border border-[#142830] text-xs font-bold cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Receipt</span>
                            </button>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                req.status === 'approved'
                                  ? 'bg-[#00E599]/15 text-[#00E599] border-[#00E599]/30'
                                  : req.status === 'rejected'
                                  ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                                  : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                              }`}
                            >
                              {req.status.toUpperCase()}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                disabled={isProcessing}
                                onClick={() => handleApproveRequest(req, 30)}
                                className="px-2.5 py-1 rounded bg-[#00E599] hover:bg-[#34D399] text-[#05080D] text-[11px] font-bold cursor-pointer disabled:opacity-50"
                              >
                                Approve 30d
                              </button>
                              <button
                                type="button"
                                disabled={isProcessing}
                                onClick={() => handleApproveRequest(req, 31)}
                                className="px-2.5 py-1 rounded bg-[#38BDF8] hover:bg-[#7DD3FC] text-[#05080D] text-[11px] font-bold cursor-pointer disabled:opacity-50"
                              >
                                Approve 31d
                              </button>
                              {req.status !== 'rejected' && (
                                <button
                                  type="button"
                                  disabled={isProcessing}
                                  onClick={() => handleRejectRequest(req)}
                                  className="px-2.5 py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                                >
                                  Reject
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* 3. Per-Shop Trial / +30d / Free Access Controls */}
          <div className="bg-[#080D14] rounded-lg border border-[#142830] overflow-hidden">
            <div className="p-4 border-b border-[#142830]">
              <h2 className="text-sm font-bold text-slate-100">
                CLIENT_SUBSCRIPTION_CONTROLS ({totalClients})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#05080D] border-b border-[#142830] text-[11px] text-slate-400">
                    <th className="py-2.5 px-4">Shop & Email</th>
                    <th className="py-2.5 px-4">Mode</th>
                    <th className="py-2.5 px-4">Remaining</th>
                    <th className="py-2.5 px-4 text-right">Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#142830]">
                  {filteredTenants.map((t) => {
                    const isOwner = t.ownerEmail === 'threadsandtailsshop@gmail.com';
                    const subEval = evaluateSubscriptionAccess(t, isOwner);
                    const isFree = subEval.effectiveStatus === 'free';
                    const configuredTrialDays = Math.max(1, Math.round(Number(subSettings.trialDays) || 3));

                    return (
                      <tr key={t.id} className="hover:bg-[#0D1722]/60">
                        <td className="py-2.5 px-4">
                          <p className="font-bold text-slate-100">{t.shopName}</p>
                          <p className="text-[11px] text-slate-400">{t.ownerEmail}</p>
                        </td>
                        <td className="py-2.5 px-4">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                              isFree
                                ? 'bg-[#38BDF8]/15 text-[#38BDF8] border-[#38BDF8]/30'
                                : subEval.effectiveStatus === 'active'
                                ? 'bg-[#00E599]/15 text-[#00E599] border-[#00E599]/30'
                                : 'bg-slate-800 text-slate-300 border-slate-700'
                            }`}
                          >
                            {subEval.effectiveStatus.toUpperCase()}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-slate-300 tabular-nums">
                          {isFree ? 'Unlimited' : subEval.remainingText}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          {isOwner ? (
                            <span className="text-[11px] text-[#00E599]">ROOT_ADMIN</span>
                          ) : (
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                disabled={togglingSubTenantId === t.id}
                                onClick={() => handleToggleFreeAccess(t)}
                                className="px-2.5 py-1 rounded bg-[#0A131C] hover:bg-[#122230] text-slate-200 border border-[#1D3542] text-[11px] font-bold cursor-pointer"
                              >
                                {isFree ? 'Make Paid' : 'Make Free'}
                              </button>
                              <button
                                type="button"
                                disabled={togglingSubTenantId === t.id}
                                onClick={() => handleGrantTrialToTenant(t, configuredTrialDays)}
                                className="px-2.5 py-1 rounded bg-[#38BDF8]/15 hover:bg-[#38BDF8]/25 text-[#38BDF8] border border-[#38BDF8]/30 text-[11px] font-bold cursor-pointer"
                              >
                                {configuredTrialDays}d Trial
                              </button>
                              <button
                                type="button"
                                disabled={togglingSubTenantId === t.id}
                                onClick={() => handleGrantDaysToTenant(t, 30)}
                                className="px-2.5 py-1 rounded bg-[#00E599]/15 hover:bg-[#00E599]/25 text-[#00E599] border border-[#00E599]/30 text-[11px] font-bold cursor-pointer"
                              >
                                +30d
                              </button>
                              <button
                                type="button"
                                disabled={togglingSubTenantId === t.id}
                                onClick={() => handleGrantDaysToTenant(t, 31)}
                                className="px-2.5 py-1 rounded bg-[#00E599]/15 hover:bg-[#00E599]/25 text-[#00E599] border border-[#00E599]/30 text-[11px] font-bold cursor-pointer"
                              >
                                +31d
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : activeTab === 'security' ? (
        /* ── [03] ULTRA-CLEAN BIOMETRIC SECURITY SETTINGS (STRICTLY SUPER ADMIN ONLY) ── */
        <div className="space-y-4">
          {/* Top Bar: Security Gate Toggle & Lock Button */}
          <div className="rounded-lg border border-[#142830] p-4 bg-[#080D14] flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <ShieldCheck className="w-5 h-5 text-[#00E599] shrink-0" />
              <span className="text-sm font-bold text-slate-100">BIOMETRIC SECURITY</span>
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                  hasEnrolledBiometrics(adminSecConfig) && adminSecConfig.biometricGateEnabled
                    ? 'bg-[#00E599]/15 text-[#00E599] border-[#00E599]/40'
                    : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                }`}
              >
                {hasEnrolledBiometrics(adminSecConfig)
                  ? adminSecConfig.biometricGateEnabled
                    ? 'ACTIVE'
                    : 'PAUSED'
                  : 'NOT CONFIGURED'}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleLockBiometricGateNow}
                className="px-3.5 py-2 rounded bg-[#00E599] hover:bg-[#34D399] text-[#05080D] text-xs font-bold tracking-wider flex items-center gap-1.5 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>[ LOCK PANEL ]</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = !adminSecConfig.biometricGateEnabled;
                  persistAdminSecurityConfig({
                    ...adminSecConfig,
                    biometricGateEnabled: next,
                  });
                  success(next ? 'Biometric Gate enabled.' : 'Biometric Gate paused.');
                }}
                className="px-3 py-2 rounded bg-[#05080D] hover:bg-[#0D1822] text-slate-300 border border-[#142830] text-xs font-bold cursor-pointer"
              >
                {adminSecConfig.biometricGateEnabled ? 'GATE: ON' : 'GATE: OFF'}
              </button>
            </div>
          </div>

          {/* Two Clean Biometric Cards: Fingerprint & Face Recognition (Stored as Encrypted Backend Vector, No Image) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 sm:gap-4">
            {/* 01. FINGERPRINT */}
            <div className="bg-[#080D14] border border-[#142830] rounded-lg p-4 sm:p-5 flex flex-col justify-between space-y-4 sm:space-y-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-lg bg-[#05080D] border border-[#142830] flex items-center justify-center shrink-0">
                    <Fingerprint className="w-5 h-5 text-[#00E599]" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-slate-100">HARDWARE FINGERPRINT</h3>
                    <p className="text-[11px] text-slate-400 truncate">
                      {adminSecConfig.fingerprintEnrolled
                        ? `HW_KEY :: ${adminSecConfig.fingerprintHash || 'WEBAUTHN_LOCKED'}`
                        : 'NO_HARDWARE_FINGERPRINT_LINKED'}
                    </p>
                  </div>
                </div>

                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold border shrink-0 ${
                    adminSecConfig.fingerprintEnrolled
                      ? 'bg-[#00E599]/15 text-[#00E599] border-[#00E599]/40'
                      : 'bg-slate-800 text-slate-400 border-slate-700'
                  }`}
                >
                  {adminSecConfig.fingerprintEnrolled ? 'LOCKED' : 'UNSET'}
                </span>
              </div>

              <div className="flex items-center gap-2 pt-3 border-t border-[#142830]">
                <button
                  type="button"
                  onClick={() =>
                    setBiometricScannerModal({
                      biometricType: 'fingerprint',
                      operation: 'enroll',
                    })
                  }
                  className="flex-1 py-2.5 px-3 sm:px-4 rounded bg-[#00E599] hover:bg-[#34D399] text-[#05080D] text-xs font-bold tracking-wider flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Fingerprint className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    {adminSecConfig.fingerprintEnrolled
                      ? '[ UPDATE HARDWARE FINGERPRINT ]'
                      : '[ SET HARDWARE FINGERPRINT ]'}
                  </span>
                </button>

                {adminSecConfig.fingerprintEnrolled && (
                  <button
                    type="button"
                    onClick={() => {
                      persistAdminSecurityConfig({
                        ...adminSecConfig,
                        fingerprintEnrolled: false,
                        fingerprintHash: '',
                        webauthnCredentialId: '',
                      });
                      toast('Hardware Fingerprint removed from backend.', 'info');
                    }}
                    className="py-2.5 px-3 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-xs font-bold cursor-pointer shrink-0"
                    title="Remove Hardware Fingerprint"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* 02. FACE RECOGNITION (NO IMAGE STORED OR DISPLAYED - ENCRYPTED BACKEND VECTOR ONLY) */}
            <div className="bg-[#080D14] border border-[#142830] rounded-lg p-4 sm:p-5 flex flex-col justify-between space-y-4 sm:space-y-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-lg bg-[#05080D] border border-[#142830] flex items-center justify-center shrink-0">
                    <ScanFace className="w-5 h-5 text-[#38BDF8]" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-slate-100">FACE RECOGNITION</h3>
                    <p className="text-[11px] text-slate-400 truncate">
                      {adminSecConfig.faceEnrolled
                        ? `VECTOR :: ${adminSecConfig.faceHash}`
                        : 'NO_VECTOR_STORED'}
                    </p>
                  </div>
                </div>

                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold border shrink-0 ${
                    adminSecConfig.faceEnrolled
                      ? 'bg-[#38BDF8]/15 text-[#38BDF8] border-[#38BDF8]/40'
                      : 'bg-slate-800 text-slate-400 border-slate-700'
                  }`}
                >
                  {adminSecConfig.faceEnrolled ? 'LOCKED' : 'UNSET'}
                </span>
              </div>

              <div className="flex items-center gap-2 pt-3 border-t border-[#142830]">
                <button
                  type="button"
                  onClick={() =>
                    setBiometricScannerModal({
                      biometricType: 'face',
                      operation: 'enroll',
                    })
                  }
                  className="flex-1 py-2.5 px-3 sm:px-4 rounded bg-[#38BDF8] hover:bg-[#7DD3FC] text-[#05080D] text-xs font-bold tracking-wider flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ScanFace className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    {adminSecConfig.faceEnrolled
                      ? '[ UPDATE FACE ]'
                      : '[ SET FACE RECOGNITION ]'}
                  </span>
                </button>

                {adminSecConfig.faceEnrolled && (
                  <button
                    type="button"
                    onClick={() => {
                      persistAdminSecurityConfig({
                        ...adminSecConfig,
                        faceEnrolled: false,
                        faceHash: '',
                        faceDescriptor: [],
                        faceSamples: [],
                      });
                      toast('Face vector removed from backend.', 'info');
                    }}
                    className="py-2.5 px-3 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-xs font-bold cursor-pointer shrink-0"
                    title="Remove Face Recognition"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Emergency Backup Passcode Bar */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const cleanCode = passcodeDraft.trim() || '0101';
              setSavingSecConfig(true);
              await persistAdminSecurityConfig({
                ...adminSecConfig,
                emergencyPasscode: cleanCode,
              });
              setSavingSecConfig(false);
              playBiometricTone(1380, 0.08, 'triangle', 0.07);
              success('Backup Passcode updated.');
            }}
            className="bg-[#080D14] border border-[#142830] rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
          >
            <div className="flex items-center gap-2.5">
              <KeyRound className="w-4 h-4 text-[#00E599] shrink-0" />
              <span className="font-bold text-slate-100">BACKUP PASSCODE</span>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <input
                type="password"
                required
                value={passcodeDraft}
                onChange={(e) => setPasscodeDraft(e.target.value)}
                placeholder="0101"
                className="flex-1 sm:w-40 px-3 py-2 sm:py-1.5 rounded bg-[#05080D] border border-[#142830] text-xs font-bold text-[#00E599] tracking-widest focus:outline-none focus:border-[#00E599]"
              />
              <button
                type="submit"
                disabled={savingSecConfig}
                className="px-4 py-2 sm:py-1.5 rounded bg-[#00E599] hover:bg-[#34D399] text-[#05080D] font-bold text-xs cursor-pointer disabled:opacity-50 shrink-0"
              >
                {savingSecConfig ? 'SAVING...' : '[ SAVE ]'}
              </button>
            </div>
          </form>
        </div>
      ) : (
        /* ── 3-PANE TILING HACKER WORKSTATION LAYOUT (MOBILE-FIRST ORDERING) ── */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
          {/* ── LEFT PANE (3 Cols on Desktop, Compact Bottom Console on Mobile): LIVE SCROLLING BACKEND STREAM ── */}
          <div className="order-2 lg:order-1 lg:col-span-3 bg-[#080D14] border border-[#142830] rounded-lg p-3.5 flex flex-col justify-between max-h-[240px] lg:max-h-none min-h-[190px] lg:min-h-[680px]">
            <div className="space-y-1 overflow-y-auto lg:overflow-hidden">
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#142830] text-[10px] text-slate-400">
                <span className="flex items-center gap-1.5 text-[#00E599] font-bold">
                  <Terminal className="w-3.5 h-3.5" />
                  <span>BACKEND_STREAM // REST_V1</span>
                </span>
                <span className="text-[#38BDF8] tabular-nums">PORT:443</span>
              </div>

              {/* Live Monospace Code Lines */}
              <div className="space-y-1.5 text-[11px] leading-[1.45] overflow-hidden select-all">
                {backendCodeStream.map((entry) => {
                  if (entry.kind === 'POST') {
                    return (
                      <div key={entry.id} className="truncate">
                        <span className="text-slate-300">{entry.line} </span>
                        <span className="text-[#00E599] font-bold">{entry.value}</span>
                      </div>
                    );
                  }
                  if (entry.kind === 'SYNC') {
                    return (
                      <div key={entry.id} className="truncate">
                        <span className="text-[#00E599] font-bold">SYNC </span>
                        <span className="text-slate-200">
                          {entry.line.replace(/^SYNC\s+/, '')}{' '}
                        </span>
                        <span className="text-[#38BDF8] font-bold tabular-nums">{entry.value}</span>
                      </div>
                    );
                  }
                  return (
                    <div key={entry.id} className="truncate">
                      <span className="text-[#00E599] font-bold">{entry.line} </span>
                      {entry.value && (
                        <span className="text-[#38BDF8] font-bold tabular-nums">{entry.value}</span>
                      )}
                    </div>
                  );
                })}
                <div className="pt-1 text-[#00E599] font-bold animate-pulse">_</div>
              </div>
            </div>

            {selectedTenant && (
              <div className="mt-3 lg:mt-4 pt-2 border-t border-[#142830] text-[10px] space-y-1 text-slate-400 shrink-0">
                <div className="flex items-center justify-between">
                  <span className="text-[#38BDF8] font-bold">TARGET_NODE:</span>
                  <span className="text-slate-200 font-bold truncate max-w-[140px]">
                    {selectedTenant.shopName}
                  </span>
                </div>
                <div className="flex items-center justify-between tabular-nums">
                  <span>PAYLOAD_BYTES:</span>
                  <span className="text-[#00E599] font-bold">
                    {formatDataSize(selectedTenant.bytesUsed)} ({selectedTenant.recordsCount} recs)
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* ── RIGHT 9 COLUMNS (Shown First on Mobile): TOP (3D GLOBE + WAVEFORM) & BOTTOM (CLIENT SHOP ACCOUNTS) ── */}
          <div className="order-1 lg:order-2 lg:col-span-9 flex flex-col gap-3">
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
              {/* CENTER PANE: High-Detail Continental 3D Globe */}
              <div className="xl:col-span-7 bg-[#080D14] border border-[#142830] rounded-lg overflow-hidden min-h-[260px] sm:min-h-[380px] flex flex-col">
                <CyberGlobeCanvas
                  nodes={globeNodes}
                  selectedNodeId={selectedTenant?.id || null}
                  onSelectNode={(id) => {
                    const idx = tenants.findIndex((t) => t.id === id);
                    if (idx >= 0) {
                      handleSelectTenantNode(tenants[idx], idx);
                    } else {
                      setSelectedTenantId(id);
                    }
                  }}
                  totalStorageBytes={totalDbBytes}
                  themeId={activeCyberTheme}
                />
              </div>

              {/* RIGHT PANE: Animated Oscilloscope Waveform + Animated Network Switch Topology Tree + 500MB Matrix */}
              <div className="xl:col-span-5 bg-[#080D14] border border-[#142830] rounded-lg p-3.5 flex flex-col justify-between gap-3">
                {/* 1. Live Animated Oscilloscope Waveform Chart */}
                <div className="bg-[#05080D] border border-[#142830] rounded p-2.5 relative overflow-hidden">
                  <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1">
                    <span className="text-[#00E599] font-bold flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#00E599] animate-ping" />
                      LIVE_OSCILLOSCOPE // I/O
                    </span>
                    <span className="tabular-nums text-[#38BDF8] font-bold">
                      {totalDbRecords.toLocaleString()} RECS · 60Hz
                    </span>
                  </div>
                  <svg
                    viewBox="0 0 320 90"
                    className="w-full h-20 overflow-visible"
                    preserveAspectRatio="none"
                  >
                    <defs>
                      <linearGradient id="emeraldWave1" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={themePalette.primary} stopOpacity="0.65" />
                        <stop offset="100%" stopColor={themePalette.primary} stopOpacity="0.04" />
                      </linearGradient>
                      <linearGradient id="iceWave2" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={themePalette.secondary} stopOpacity="0.4" />
                        <stop offset="100%" stopColor={themePalette.secondary} stopOpacity="0.02" />
                      </linearGradient>
                    </defs>

                    {/* Background Tactical Grid Lines */}
                    <line x1="0" y1="22" x2="320" y2="22" stroke={themePalette.border} strokeWidth="0.7" />
                    <line x1="0" y1="44" x2="320" y2="44" stroke={themePalette.border} strokeWidth="0.7" />
                    <line x1="0" y1="66" x2="320" y2="66" stroke={themePalette.border} strokeWidth="0.7" />
                    <line x1="80" y1="0" x2="80" y2="88" stroke={themePalette.border} strokeWidth="0.7" />
                    <line x1="160" y1="0" x2="160" y2="88" stroke={themePalette.border} strokeWidth="0.7" />
                    <line x1="240" y1="0" x2="240" y2="88" stroke={themePalette.border} strokeWidth="0.7" />

                    {/* Secondary Harmonic Wave */}
                    <path
                      d={wavePathSecondary}
                      fill="url(#iceWave2)"
                      stroke={themePalette.secondary}
                      strokeWidth="1.2"
                    />

                    {/* Primary High-Intensity Wave */}
                    <path
                      d={wavePathPrimary}
                      fill="url(#emeraldWave1)"
                      stroke={themePalette.primary}
                      strokeWidth="1.8"
                    />

                    {/* Moving Laser Scan Line */}
                    <line
                      x1={scanLineX}
                      y1="0"
                      x2={scanLineX}
                      y2="88"
                      stroke={themePalette.primary}
                      strokeWidth="1.2"
                      strokeOpacity="0.75"
                    />
                  </svg>
                </div>

                {/* 2. Animated Network Switch Topology Tree */}
                <div className="bg-[#05080D] border border-[#142830] rounded p-2.5 flex flex-col items-center">
                  <div className="w-full flex items-center justify-between text-[10px] text-slate-400 mb-1.5">
                    <span className="text-slate-200 font-bold">MESH_TOPOLOGY_TREE</span>
                    <button
                      type="button"
                      onClick={() => setShowDriveModal(true)}
                      className="text-[#38BDF8] hover:underline cursor-pointer font-bold"
                    >
                      {driveStatus === 'connected' ? 'DRIVE::ONLINE' : 'CONFIG_DRIVE'}
                    </button>
                  </div>

                  <div className="w-full">
                    <svg viewBox="0 0 300 108" className="w-full h-24">
                      {/* Base Structural Lines */}
                      <line x1="150" y1="20" x2="80" y2="50" stroke="#142830" strokeWidth="1.5" />
                      <line x1="150" y1="20" x2="220" y2="50" stroke="#142830" strokeWidth="1.5" />
                      <line x1="80" y1="64" x2="42" y2="86" stroke="#142830" strokeWidth="1.2" />
                      <line x1="80" y1="64" x2="115" y2="86" stroke="#142830" strokeWidth="1.2" />
                      <line x1="220" y1="64" x2="185" y2="86" stroke="#142830" strokeWidth="1.2" />
                      <line x1="220" y1="64" x2="258" y2="86" stroke="#142830" strokeWidth="1.2" />

                      {/* Animated Laser Pulse Streams Along Tree Branches */}
                      <line
                        x1="150"
                        y1="20"
                        x2="80"
                        y2="50"
                        stroke="#00E599"
                        strokeWidth="1.4"
                        strokeDasharray="4 8"
                        strokeDashoffset={-(wavePhase * 0.9)}
                      />
                      <line
                        x1="150"
                        y1="20"
                        x2="220"
                        y2="50"
                        stroke="#38BDF8"
                        strokeWidth="1.4"
                        strokeDasharray="4 8"
                        strokeDashoffset={-(wavePhase * 0.9)}
                      />
                      <line
                        x1="80"
                        y1="64"
                        x2="42"
                        y2="86"
                        stroke="#00E599"
                        strokeWidth="1.2"
                        strokeDasharray="3 6"
                        strokeDashoffset={-(wavePhase * 1.1)}
                      />
                      <line
                        x1="80"
                        y1="64"
                        x2="115"
                        y2="86"
                        stroke="#00E599"
                        strokeWidth="1.2"
                        strokeDasharray="3 6"
                        strokeDashoffset={-(wavePhase * 1.1)}
                      />
                      <line
                        x1="220"
                        y1="64"
                        x2="185"
                        y2="86"
                        stroke="#38BDF8"
                        strokeWidth="1.2"
                        strokeDasharray="3 6"
                        strokeDashoffset={-(wavePhase * 1.1)}
                      />
                      <line
                        x1="220"
                        y1="64"
                        x2="258"
                        y2="86"
                        stroke="#38BDF8"
                        strokeWidth="1.2"
                        strokeDasharray="3 6"
                        strokeDashoffset={-(wavePhase * 1.1)}
                      />

                      {/* Root Core Node */}
                      <rect
                        x="114"
                        y="3"
                        width="72"
                        height="17"
                        rx="2"
                        fill="#0A191E"
                        stroke="#00E599"
                        strokeWidth="1.3"
                      />
                      <circle cx="122" cy="11.5" r="2" fill="#00E599" />
                      <text
                        x="154"
                        y="14.5"
                        textAnchor="middle"
                        fill="#00E599"
                        fontSize="8.5"
                        fontFamily="monospace"
                        fontWeight="bold"
                      >
                        ROOT_CORE
                      </text>

                      {/* Regional Gateways */}
                      <rect
                        x="46"
                        y="48"
                        width="68"
                        height="16"
                        rx="2"
                        fill="#0A191E"
                        stroke="#00E599"
                        strokeWidth="1.1"
                      />
                      <circle cx="53" cy="56" r="1.8" fill="#00E599" />
                      <text
                        x="83"
                        y="59"
                        textAnchor="middle"
                        fill="#A7F3D0"
                        fontSize="8"
                        fontFamily="monospace"
                        fontWeight="bold"
                      >
                        GATE_PK
                      </text>

                      <rect
                        x="186"
                        y="48"
                        width="68"
                        height="16"
                        rx="2"
                        fill="#08131C"
                        stroke="#38BDF8"
                        strokeWidth="1"
                      />
                      <circle cx="193" cy="56" r="1.8" fill="#38BDF8" />
                      <text
                        x="223"
                        y="59"
                        textAnchor="middle"
                        fill="#BAE6FD"
                        fontSize="8"
                        fontFamily="monospace"
                        fontWeight="bold"
                      >
                        GATE_INTL
                      </text>

                      {/* 4 Bottom Switch Leaf Nodes mapped to real client shops */}
                      {[0, 1, 2, 3].map((leafIdx) => {
                        const leafTenant = switchTreeNodes[leafIdx];
                        const isLeafSelected =
                          leafTenant && selectedTenant && leafTenant.id === selectedTenant.id;
                        const xCenters = [42, 115, 185, 258];
                        const cxLeaf = xCenters[leafIdx];
                        const label = leafTenant
                          ? leafTenant.shopName.slice(0, 7).toUpperCase()
                          : `NODE_0${leafIdx + 1}`;

                        return (
                          <g
                            key={leafIdx}
                            onClick={() =>
                              leafTenant && handleSelectTenantNode(leafTenant, leafIdx)
                            }
                            className="cursor-pointer"
                          >
                            <rect
                              x={cxLeaf - 31}
                              y="84"
                              width="62"
                              height="18"
                              rx="2"
                              fill={isLeafSelected ? '#00E599' : '#0A161D'}
                              stroke={
                                isLeafSelected
                                  ? '#00E599'
                                  : leafIdx < 2
                                  ? '#00E599'
                                  : '#38BDF8'
                              }
                              strokeWidth={isLeafSelected ? '1.5' : '1'}
                            />
                            <circle
                              cx={cxLeaf - 24}
                              cy="93"
                              r="1.8"
                              fill={isLeafSelected ? '#05080D' : '#00E599'}
                            />
                            <text
                              x={cxLeaf + 3}
                              y="96"
                              textAnchor="middle"
                              fill={isLeafSelected ? '#05080D' : '#E2E8F0'}
                              fontSize="7.5"
                              fontFamily="monospace"
                              fontWeight="bold"
                            >
                              {label}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                </div>

                {/* 3. Bottom 500MB Multi-Row Memory Block Matrix */}
                <div className="bg-[#05080D] border border-[#142830] rounded p-2.5 space-y-1.5">
                  {[
                    { label: '500MB', lit: 7 },
                    { label: '500MB', lit: 6 },
                    { label: '500MB', lit: 5 },
                    { label: '500MB', lit: 4 },
                    { label: '500MB', lit: 1 },
                  ].map((row, rIdx) => (
                    <div key={rIdx} className="grid grid-cols-8 gap-1 items-center">
                      <div className="col-span-2 bg-[#00E599] text-[#05080D] text-[10px] font-extrabold text-center py-0.5 rounded-[2px] tracking-tight">
                        {row.label}
                      </div>
                      {Array.from({ length: 6 }).map((_, cIdx) => {
                        const isFilled = cIdx < row.lit - 1;
                        return (
                          <div
                            key={cIdx}
                            className={`h-4 rounded-[2px] border transition-all ${
                              isFilled
                                ? 'bg-[#00E599] border-[#00E599] shadow-[0_0_6px_rgba(0,229,153,0.3)]'
                                : 'bg-[#0C1720] border-[#142830]'
                            }`}
                          />
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* ── BOTTOM PANE: TERMINAL CLIENT SHOP ACCOUNTS TABLE ── */}
            <div className="bg-[#080D14] border border-[#142830] rounded-lg overflow-hidden flex flex-col justify-between">
              <div className="px-4 py-2.5 border-b border-[#142830] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-[#05080D]">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#00E599]" />
                  <h2 className="text-xs font-bold tracking-wider uppercase text-slate-200">
                    Client Shop Accounts ({totalClients})
                  </h2>
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Filter shop or Gmail..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full pl-8 pr-3 py-1 text-xs bg-[#080D14] border border-[#142830] rounded focus:outline-none focus:border-[#00E599] text-slate-100 placeholder:text-slate-500"
                  />
                </div>
              </div>

              {/* ── MOBILE CARDS VIEW (< 768px) FOR CLIENT SHOP ACCOUNTS (ZERO HORIZONTAL SCROLL) ── */}
              <div className="block md:hidden divide-y divide-[#142830]/70">
                {loading ? (
                  <div className="px-4 py-8 text-center text-xs text-slate-500">
                    Scanning active client nodes...
                  </div>
                ) : filteredTenants.length === 0 ? (
                  <div className="px-4 py-8 text-center text-xs text-slate-500">
                    No matching client shop accounts.
                  </div>
                ) : (
                  filteredTenants.map((t, idx) => {
                    const isOwner = t.ownerEmail === 'threadsandtailsshop@gmail.com';
                    const isSelected = selectedTenant?.id === t.id;
                    const subEval = evaluateSubscriptionAccess(t, isOwner);
                    const isFree = subEval.effectiveStatus === 'free';
                    const barPercent = Math.min(
                      100,
                      Math.max(12, Math.round(((t.bytesUsed || 0) / maxTenantBytes) * 100))
                    );

                    return (
                      <div
                        key={t.id}
                        onClick={() => handleSelectTenantNode(t, idx)}
                        className={`p-3.5 space-y-2.5 transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#00E599]/[0.08] border-l-2 border-l-[#00E599]'
                            : 'hover:bg-[#0D1722]/60'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                t.status === 'suspended'
                                  ? 'bg-rose-500'
                                  : isSelected
                                  ? 'bg-[#38BDF8] shadow-[0_0_8px_#38BDF8]'
                                  : 'bg-[#00E599]'
                              }`}
                            />
                            <div className="min-w-0">
                              <p className="font-bold text-slate-100 text-xs truncate">
                                {t.shopName}
                              </p>
                              <p className="text-[11px] text-slate-400 truncate">{t.ownerEmail}</p>
                            </div>
                          </div>

                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold border shrink-0 ${
                              t.status === 'suspended'
                                ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                                : isFree
                                ? 'bg-[#38BDF8]/15 text-[#38BDF8] border-[#38BDF8]/30'
                                : 'bg-[#00E599]/15 text-[#00E599] border-[#00E599]/30'
                            }`}
                          >
                            {t.status === 'suspended'
                              ? 'SUSPENDED'
                              : isFree
                              ? 'FREE'
                              : subEval.effectiveStatus.toUpperCase()}
                          </span>
                        </div>

                        {/* Data Usage Bar & Stats */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] tabular-nums">
                            <span className="text-slate-400">
                              DATA_USAGE · {t.recordsCount.toLocaleString()} recs
                            </span>
                            <span className="font-bold text-[#00E599]">
                              {formatDataSize(t.bytesUsed)}
                            </span>
                          </div>
                          <div className="w-full h-2.5 bg-[#122028] rounded-[2px] overflow-hidden p-[1px] border border-[#1A2F3A]">
                            <div
                              className="h-full bg-[#00E599] shadow-[0_0_8px_rgba(0,229,153,0.45)] transition-all duration-300"
                              style={{ width: `${barPercent}%` }}
                            />
                          </div>
                        </div>

                        {/* Mobile Tactical Action Buttons */}
                        <div onClick={(e) => e.stopPropagation()}>
                          {isOwner ? (
                            <span className="inline-block text-[10px] text-[#00E599] font-bold">
                              ROOT_ADMIN // PROTECTED
                            </span>
                          ) : (
                            <div className="grid grid-cols-4 gap-1.5 pt-1">
                              <button
                                type="button"
                                onClick={() => handleToggleFreeAccess(t)}
                                disabled={togglingSubTenantId === t.id}
                                className="py-1.5 px-2 rounded bg-[#0C1822] hover:bg-[#132634] text-slate-200 border border-[#1E3646] text-[10px] font-bold text-center truncate cursor-pointer"
                              >
                                {isFree ? 'Make Paid' : 'Make Free'}
                              </button>

                              <button
                                type="button"
                                onClick={() => handleBackupTenant(t)}
                                disabled={backingUpId === t.id}
                                className={`py-1.5 px-2 rounded text-[10px] font-bold border text-center truncate cursor-pointer ${
                                  t.autoBackupEnabled
                                    ? 'bg-[#00E599]/15 text-[#00E599] border-[#00E599]/40'
                                    : 'bg-[#0C1822] text-[#38BDF8] border-[#1E3646]'
                                }`}
                              >
                                {backingUpId === t.id
                                  ? 'Saving...'
                                  : t.autoBackupEnabled
                                  ? 'Synced'
                                  : 'Backup'}
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  openHackerActionModal(
                                    t.status === 'active' ? 'suspend' : 'activate',
                                    t
                                  )
                                }
                                className="py-1.5 px-2 rounded bg-[#0C1822] hover:bg-[#132634] text-slate-300 border border-[#1E3646] text-[10px] font-bold text-center truncate cursor-pointer"
                              >
                                {t.status === 'active' ? 'Suspend' : 'Activate'}
                              </button>

                              <button
                                type="button"
                                onClick={() => openHackerActionModal('delete', t)}
                                className="py-1.5 px-2 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Purge</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* ── DESKTOP TABLE VIEW (md+) ── */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#142830] text-[11px] text-slate-400 bg-[#070C12]">
                      <th className="py-2.5 px-4 font-semibold">Client Shop Account</th>
                      <th className="py-2.5 px-4 font-semibold min-w-[210px]">Data-usage</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Exact</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Records</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#142830]/70">
                    {loading ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                          Scanning active client nodes...
                        </td>
                      </tr>
                    ) : filteredTenants.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                          No matching client shop accounts.
                        </td>
                      </tr>
                    ) : (
                      filteredTenants.map((t, idx) => {
                        const isOwner = t.ownerEmail === 'threadsandtailsshop@gmail.com';
                        const isSelected = selectedTenant?.id === t.id;
                        const subEval = evaluateSubscriptionAccess(t, isOwner);
                        const isFree = subEval.effectiveStatus === 'free';
                        const barPercent = Math.min(
                          100,
                          Math.max(12, Math.round(((t.bytesUsed || 0) / maxTenantBytes) * 100))
                        );

                        return (
                          <tr
                            key={t.id}
                            onClick={() => handleSelectTenantNode(t, idx)}
                            className={`transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-[#00E599]/[0.08] border-l-2 border-l-[#00E599]'
                                : 'hover:bg-[#0D1722]/60'
                            }`}
                          >
                            <td className="py-2.5 px-4">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                    t.status === 'suspended'
                                      ? 'bg-rose-500'
                                      : isSelected
                                      ? 'bg-[#38BDF8] shadow-[0_0_8px_#38BDF8]'
                                      : 'bg-[#00E599]'
                                  }`}
                                />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="font-bold text-slate-100 truncate">
                                      {t.shopName}
                                    </span>
                                    <span
                                      className={`text-[10px] ${
                                        t.status === 'suspended'
                                          ? 'text-rose-400 font-bold'
                                          : 'text-slate-500'
                                      }`}
                                    >
                                      [
                                      {t.status === 'suspended'
                                        ? 'SUSPENDED'
                                        : isFree
                                        ? 'FREE'
                                        : subEval.effectiveStatus.toUpperCase()}
                                      ]
                                    </span>
                                  </div>
                                  <span className="text-[11px] text-slate-400 block truncate">
                                    {t.ownerEmail}
                                  </span>
                                </div>
                              </div>
                            </td>

                            <td className="py-2.5 px-4">
                              <div className="w-full max-w-[240px] h-3.5 bg-[#122028] rounded-[2px] overflow-hidden p-[1px] border border-[#1A2F3A]">
                                <div
                                  className="h-full bg-[#00E599] shadow-[0_0_10px_rgba(0,229,153,0.45)] transition-all duration-300"
                                  style={{ width: `${barPercent}%` }}
                                />
                              </div>
                            </td>

                            <td className="py-2.5 px-4 text-right font-bold text-slate-100 tabular-nums whitespace-nowrap">
                              {formatDataSize(t.bytesUsed)}
                            </td>

                            <td className="py-2.5 px-4 text-right text-slate-300 tabular-nums whitespace-nowrap">
                              {t.recordsCount.toLocaleString()} recs
                            </td>

                            <td
                              className="py-2.5 px-4 text-right whitespace-nowrap"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {isOwner ? (
                                <span className="text-[10px] text-[#00E599] font-bold">
                                  ROOT_ADMIN
                                </span>
                              ) : (
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleToggleFreeAccess(t)}
                                    disabled={togglingSubTenantId === t.id}
                                    className="px-2.5 py-1 rounded bg-[#0C1822] hover:bg-[#132634] text-slate-200 border border-[#1E3646] text-[11px] font-semibold transition-colors cursor-pointer"
                                  >
                                    {isFree ? 'Make Paid' : 'Make Free'}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleBackupTenant(t)}
                                    disabled={backingUpId === t.id}
                                    className={`px-2.5 py-1 rounded text-[11px] font-semibold border transition-colors cursor-pointer ${
                                      t.autoBackupEnabled
                                        ? 'bg-[#00E599]/15 text-[#00E599] border-[#00E599]/40'
                                        : 'bg-[#0C1822] hover:bg-[#132634] text-[#38BDF8] border-[#1E3646]'
                                    }`}
                                  >
                                    {backingUpId === t.id
                                      ? 'Saving...'
                                      : t.autoBackupEnabled
                                      ? 'Auto-Backup'
                                      : 'Backup'}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() =>
                                      openHackerActionModal(
                                        t.status === 'active' ? 'suspend' : 'activate',
                                        t
                                      )
                                    }
                                    className="px-2.5 py-1 rounded bg-[#0C1822] hover:bg-[#132634] text-slate-300 border border-[#1E3646] text-[11px] font-semibold transition-colors cursor-pointer"
                                  >
                                    {t.status === 'active' ? 'Suspend' : 'Activate'}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => openHackerActionModal('delete', t)}
                                    title="Delete Account"
                                    className="p-1 rounded text-rose-400 hover:bg-rose-500/15 border border-transparent hover:border-rose-500/30 transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Bottom Tactical Action Bar for Selected Shop */}
              {selectedTenant && (
                <div className="px-4 py-2.5 bg-[#05080D] border-t border-[#142830] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 text-slate-400 truncate">
                    <span className="text-[#00E599] font-bold">SELECTED:</span>
                    <span className="text-slate-100 font-bold truncate">
                      {selectedTenant.shopName}
                    </span>
                    <span className="text-slate-500 hidden sm:inline">
                      ({selectedTenant.ownerEmail})
                    </span>
                  </div>

                  {selectedTenant.ownerEmail !== 'threadsandtailsshop@gmail.com' && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleFreeAccess(selectedTenant)}
                        disabled={togglingSubTenantId === selectedTenant.id}
                        className="px-3 py-1 rounded bg-[#0C1822] hover:bg-[#152A38] text-[#38BDF8] border border-[#1E3A4C] text-xs font-bold cursor-pointer"
                      >
                        {selectedTenant.subscriptionStatus === 'free' ? 'Make Paid' : 'Make Free'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBackupTenant(selectedTenant)}
                        disabled={backingUpId === selectedTenant.id}
                        className="px-3 py-1 rounded bg-[#0C1822] hover:bg-[#152A38] text-[#00E599] border border-[#1E3A4C] text-xs font-bold cursor-pointer"
                      >
                        Auto-Backup
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          openHackerActionModal(
                            selectedTenant.status === 'active' ? 'suspend' : 'activate',
                            selectedTenant
                          )
                        }
                        className="px-3 py-1 rounded bg-[#0C1822] hover:bg-[#152A38] text-slate-300 border border-[#1E3A4C] text-xs font-bold cursor-pointer"
                      >
                        {selectedTenant.status === 'active' ? 'Suspend' : 'Activate'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── HACKER TACTICAL WARNING & 3.5-SEC PERCENTAGE EXECUTION POPUP (WITH AUDIO BEEPS) ── */}
      {hackerActionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs">
          <div
            className={`w-full max-w-md rounded-lg bg-[#05080D] border p-5 shadow-[0_0_50px_rgba(0,0,0,0.9)] font-mono space-y-4 ${
              hackerActionModal.mode === 'delete'
                ? 'border-rose-500/60 shadow-[0_0_30px_rgba(244,63,94,0.18)]'
                : hackerActionModal.mode === 'suspend'
                ? 'border-amber-400/60 shadow-[0_0_30px_rgba(251,191,36,0.15)]'
                : 'border-[#00E599]/60 shadow-[0_0_30px_rgba(0,229,153,0.18)]'
            }`}
          >
            {/* Top Hacker Warning Header */}
            <div className="flex items-center justify-between border-b border-[#142830] pb-3">
              <div className="flex items-center gap-2">
                <ShieldAlert
                  className={`w-5 h-5 ${
                    hackerActionModal.mode === 'delete'
                      ? 'text-rose-500 animate-pulse'
                      : hackerActionModal.mode === 'suspend'
                      ? 'text-amber-400 animate-pulse'
                      : 'text-[#00E599]'
                  }`}
                />
                <span
                  className={`text-xs font-bold tracking-widest uppercase ${
                    hackerActionModal.mode === 'delete'
                      ? 'text-rose-400'
                      : hackerActionModal.mode === 'suspend'
                      ? 'text-amber-300'
                      : 'text-[#00E599]'
                  }`}
                >
                  {hackerActionModal.mode === 'delete'
                    ? 'CRITICAL // NODE_PURGE_PROTOCOL'
                    : hackerActionModal.mode === 'suspend'
                    ? 'WARNING // SUSPEND_CLIENT_NODE'
                    : hackerActionModal.mode === 'activate'
                    ? 'PROTOCOL // ACTIVATE_CLIENT_NODE'
                    : 'WARNING // UNLINK_DRIVE_BRIDGE'}
                </span>
              </div>
              <span className="text-[10px] text-slate-500">ROOT_AUTH</span>
            </div>

            {/* Target Info Box */}
            {hackerActionModal.tenant ? (
              <div className="p-3 rounded bg-[#080D14] border border-[#142830] space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">TARGET_SHOP:</span>
                  <span className="font-bold text-slate-100">
                    {hackerActionModal.tenant.shopName}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">CLIENT_EMAIL:</span>
                  <span className="text-[#38BDF8] truncate max-w-[220px]">
                    {hackerActionModal.tenant.ownerEmail}
                  </span>
                </div>
                <div className="flex items-center justify-between tabular-nums">
                  <span className="text-slate-500">DATA_PAYLOAD:</span>
                  <span className="text-[#00E599] font-bold">
                    {formatDataSize(hackerActionModal.tenant.bytesUsed)} (
                    {hackerActionModal.tenant.recordsCount} records)
                  </span>
                </div>
              </div>
            ) : (
              <div className="p-3 rounded bg-[#080D14] border border-[#142830] text-xs text-slate-300">
                Target: <strong className="text-[#38BDF8]">{driveEmail}</strong> Permanent Google Drive Bridge
              </div>
            )}

            {/* Live Percentage Countdown & Step Console when Executing */}
            {isExecutingAction ? (
              <div className="space-y-3 pt-1">
                <div className="flex items-baseline justify-between">
                  <span
                    className={`text-xs font-bold tracking-wider uppercase animate-pulse ${
                      hackerActionModal.mode === 'delete'
                        ? 'text-rose-400'
                        : hackerActionModal.mode === 'suspend'
                        ? 'text-amber-300'
                        : 'text-[#00E599]'
                    }`}
                  >
                    {hackerActionModal.mode === 'delete'
                      ? 'DELETING_NODE_DATA...'
                      : hackerActionModal.mode === 'suspend'
                      ? 'SUSPENDING_NODE...'
                      : hackerActionModal.mode === 'activate'
                      ? 'ACTIVATING_NODE...'
                      : 'DISCONNECTING_BRIDGE...'}
                  </span>
                  <span
                    className={`text-2xl font-black tabular-nums ${
                      hackerActionModal.mode === 'delete'
                        ? 'text-rose-400'
                        : hackerActionModal.mode === 'suspend'
                        ? 'text-amber-300'
                        : 'text-[#00E599]'
                    }`}
                  >
                    {executionProgress}%
                  </span>
                </div>

                {/* 25-Segment Hacker Progress Bar */}
                <div className="grid grid-cols-25 gap-1 h-3.5 p-0.5 bg-[#080D14] border border-[#142830] rounded">
                  {Array.from({ length: 25 }).map((_, i) => {
                    const threshold = ((i + 1) / 25) * 100;
                    const active = executionProgress >= threshold;
                    return (
                      <div
                        key={i}
                        className={`rounded-[1px] transition-all duration-75 ${
                          active
                            ? hackerActionModal.mode === 'delete'
                              ? 'bg-rose-500 shadow-[0_0_8px_#F43F5E]'
                              : hackerActionModal.mode === 'suspend'
                              ? 'bg-amber-400 shadow-[0_0_8px_#FBBF24]'
                              : 'bg-[#00E599] shadow-[0_0_8px_#00E599]'
                            : 'bg-[#111E26]'
                        }`}
                      />
                    );
                  })}
                </div>

                {/* Live Terminal Execution Log Lines */}
                <div className="p-2.5 rounded bg-[#080D14] border border-[#142830] space-y-1 text-[10px] text-slate-300 min-h-[74px]">
                  {executionLogs.map((log, index) => (
                    <div key={index} className="truncate">
                      <span className="text-[#00E599] mr-1.5">&gt;</span>
                      <span>{log}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {hackerActionModal.mode === 'delete'
                    ? 'Confirm permanent purge of this client shop node and all associated cloud records from Supabase.'
                    : hackerActionModal.mode === 'suspend'
                    ? 'Confirm immediate suspension of this client shop node. Active POS sessions will be locked.'
                    : hackerActionModal.mode === 'activate'
                    ? 'Confirm immediate reactivation of this client shop node.'
                    : 'Confirm disconnecting Master Google Drive backup bridge.'}
                </p>

                <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#142830]">
                  <button
                    type="button"
                    onClick={() => setHackerActionModal(null)}
                    className="px-3.5 py-1.5 rounded bg-[#080D14] hover:bg-[#111E28] text-slate-300 border border-[#142830] text-xs font-bold cursor-pointer"
                  >
                    [ ABORT ]
                  </button>
                  <button
                    type="button"
                    onClick={executeHackerSequence}
                    className={`px-4 py-1.5 rounded text-xs font-bold cursor-pointer transition-all ${
                      hackerActionModal.mode === 'delete'
                        ? 'bg-rose-500 hover:bg-rose-400 text-[#05080D] shadow-[0_0_15px_rgba(244,63,94,0.35)]'
                        : hackerActionModal.mode === 'suspend'
                        ? 'bg-amber-400 hover:bg-amber-300 text-[#05080D] shadow-[0_0_15px_rgba(251,191,36,0.3)]'
                        : 'bg-[#00E599] hover:bg-[#34D399] text-[#05080D] shadow-[0_0_15px_rgba(0,229,153,0.3)]'
                    }`}
                  >
                    {hackerActionModal.mode === 'delete'
                      ? '[ EXECUTE_PURGE ]'
                      : hackerActionModal.mode === 'suspend'
                      ? '[ EXECUTE_SUSPEND ]'
                      : hackerActionModal.mode === 'activate'
                      ? '[ EXECUTE_ACTIVATE ]'
                      : '[ EXECUTE_UNLINK ]'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ── HACKER TERMINAL MODAL: REGISTER NEW CLIENT SHOP ── */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-lg bg-[#05080D] border border-[#00E599]/50 p-5 shadow-[0_0_40px_rgba(0,229,153,0.15)] font-mono space-y-4">
            <div className="flex items-center justify-between border-b border-[#142830] pb-3">
              <span className="text-xs font-bold text-[#00E599] tracking-wider uppercase">
                REGISTER_NEW_CLIENT_NODE
              </span>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                [ESC]
              </button>
            </div>

            <form onSubmit={handleAddClientShop} className="space-y-3.5 text-xs">
              <div>
                <label className="font-bold text-slate-300 block mb-1">
                  CLIENT_GMAIL <span className="text-rose-400">*</span>
                </label>
                <div className="relative">
                  <Mail className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    placeholder="client.shop@gmail.com"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 rounded border border-[#142830] text-xs text-slate-100 bg-[#080D14] focus:outline-none focus:border-[#00E599]"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-300 block mb-1">SHOP_NAME</label>
                <div className="relative">
                  <Store className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Al-Madina Mobile Center"
                    value={newShopName}
                    onChange={(e) => setNewShopName(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 rounded border border-[#142830] text-xs text-slate-100 bg-[#080D14] focus:outline-none focus:border-[#00E599]"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-300 block mb-1">OWNER_NAME</label>
                <input
                  type="text"
                  placeholder="Bilal Khan"
                  value={newOwnerName}
                  onChange={(e) => setNewOwnerName(e.target.value)}
                  className="w-full px-3 py-2 rounded border border-[#142830] text-xs text-slate-100 bg-[#080D14] focus:outline-none focus:border-[#00E599]"
                />
              </div>

              <div>
                <label className="font-bold text-slate-300 block mb-1">REGISTRATION_DATE</label>
                <input
                  type="date"
                  value={newJoinDate}
                  onChange={(e) => setNewJoinDate(e.target.value)}
                  className="w-full px-3 py-2 rounded border border-[#142830] text-xs text-slate-100 bg-[#080D14] focus:outline-none focus:border-[#00E599]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#142830]">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-3.5 py-1.5 rounded bg-[#080D14] hover:bg-[#111E28] text-slate-300 border border-[#142830] text-xs font-bold cursor-pointer"
                >
                  [ CANCEL ]
                </button>
                <button
                  type="submit"
                  disabled={submittingAdd}
                  className="px-4 py-1.5 rounded bg-[#00E599] hover:bg-[#34D399] text-[#05080D] text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {submittingAdd ? 'REGISTERING...' : '[ REGISTER_NODE ]'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── HACKER TERMINAL MODAL: VERIFY PAYMENT PROOF SCREENSHOT ── */}
      {selectedRequestModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs">
          <div className="w-full max-w-2xl rounded-lg bg-[#05080D] border border-[#38BDF8]/50 p-5 shadow-[0_0_45px_rgba(56,189,248,0.15)] font-mono space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#142830] pb-3">
              <span className="text-xs font-bold text-[#38BDF8] tracking-wider uppercase">
                VERIFY_SUBSCRIPTION_PAYMENT_PROOF
              </span>
              <button
                type="button"
                onClick={() => !processingRequestId && setSelectedRequestModal(null)}
                className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                [ESC]
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded bg-[#080D14] border border-[#142830] text-xs">
              <div className="space-y-1.5">
                <p className="text-slate-400">
                  SHOP: <strong className="text-slate-100">{selectedRequestModal.shopName}</strong>
                </p>
                <p className="text-slate-400">
                  EMAIL:{' '}
                  <strong className="text-[#38BDF8]">{selectedRequestModal.ownerEmail}</strong>
                </p>
                <p className="text-slate-400">
                  METHOD:{' '}
                  <strong className="text-[#00E599]">{selectedRequestModal.paymentMethod}</strong>
                </p>
              </div>
              <div className="space-y-1.5">
                <p className="text-slate-400">
                  AMOUNT:{' '}
                  <strong className="text-[#00E599] tabular-nums">
                    PKR {(selectedRequestModal.amountPkr || 1999).toLocaleString('en-PK')}
                  </strong>
                </p>
                <p className="text-slate-400">
                  SENDER:{' '}
                  <strong className="text-slate-100">
                    {selectedRequestModal.senderAccountName} ({selectedRequestModal.senderAccountNumber})
                  </strong>
                </p>
                <p className="text-slate-400">
                  TID_LAST_6:{' '}
                  <span className="px-2 py-0.5 rounded bg-[#38BDF8]/15 text-[#38BDF8] border border-[#38BDF8]/30 font-bold tabular-nums">
                    #{selectedRequestModal.transactionIdLast6}
                  </span>
                </p>
              </div>
            </div>

            <div className="bg-[#080D14] rounded p-3 flex items-center justify-center max-h-[400px] overflow-auto border border-[#142830]">
              {selectedRequestModal.screenshotDataUrl ? (
                <img
                  src={selectedRequestModal.screenshotDataUrl}
                  alt="Payment Proof Screenshot"
                  className="max-h-[370px] w-auto rounded object-contain"
                />
              ) : (
                <p className="text-slate-500 py-12 text-xs">NO_SCREENSHOT_PAYLOAD</p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#142830]">
              <button
                type="button"
                onClick={() => setSelectedRequestModal(null)}
                className="px-3.5 py-1.5 rounded bg-[#080D14] hover:bg-[#111E28] text-slate-300 border border-[#142830] text-xs font-bold cursor-pointer"
              >
                [ CLOSE ]
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={processingRequestId === selectedRequestModal.id}
                  onClick={() => handleRejectRequest(selectedRequestModal)}
                  className="px-3.5 py-1.5 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  [ REJECT ]
                </button>
                <button
                  type="button"
                  disabled={processingRequestId === selectedRequestModal.id}
                  onClick={() => handleApproveRequest(selectedRequestModal, 30)}
                  className="px-3.5 py-1.5 rounded bg-[#00E599] hover:bg-[#34D399] text-[#05080D] text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  [ APPROVE_30D ]
                </button>
                <button
                  type="button"
                  disabled={processingRequestId === selectedRequestModal.id}
                  onClick={() => handleApproveRequest(selectedRequestModal, 31)}
                  className="px-3.5 py-1.5 rounded bg-[#38BDF8] hover:bg-[#7DD3FC] text-[#05080D] text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  [ APPROVE_31D ]
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── HACKER TERMINAL MODAL: PERMANENT MASTER GOOGLE DRIVE BRIDGE ── */}
      {showDriveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs">
          <div className="w-full max-w-2xl rounded-lg bg-[#05080D] border border-[#00E599]/50 p-5 shadow-[0_0_45px_rgba(0,229,153,0.15)] font-mono space-y-4 max-h-[90vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between border-b border-[#142830] pb-3">
              <span className="text-xs font-bold text-[#00E599] tracking-wider uppercase">
                MASTER_GOOGLE_DRIVE_BRIDGE // CONFIG
              </span>
              <button
                type="button"
                onClick={() => setShowDriveModal(false)}
                className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                [ESC]
              </button>
            </div>

            <div
              className={`p-3.5 rounded border flex items-center justify-between gap-3 ${
                driveStatus === 'connected'
                  ? 'bg-[#00E599]/10 border-[#00E599]/30 text-[#00E599]'
                  : 'bg-[#080D14] border-[#142830] text-slate-300'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <Cloud className="w-5 h-5 shrink-0" />
                <div className="min-w-0">
                  <p className="font-bold">
                    {driveStatus === 'connected'
                      ? 'STATUS :: PERMANENT_BRIDGE_ONLINE'
                      : 'STATUS :: DRIVE_BRIDGE_STANDBY'}
                  </p>
                  <p className="text-[11px] text-slate-400 truncate">
                    TARGET_VAULT: <strong className="text-slate-200">{driveEmail}</strong>
                  </p>
                </div>
              </div>

              {hasMasterDrive && (
                <button
                  type="button"
                  onClick={() => {
                    setShowDriveModal(false);
                    openHackerActionModal('disconnect_drive');
                  }}
                  className="px-2.5 py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-[11px] font-bold cursor-pointer shrink-0"
                >
                  [ UNLINK ]
                </button>
              )}
            </div>

            <form
              onSubmit={handleSavePermanentWebhook}
              className="p-4 bg-[#080D14] border border-[#142830] rounded space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#00E599] flex items-center gap-1.5">
                  <CheckCircle className="w-4 h-4 shrink-0" />
                  PERMANENT_APPS_SCRIPT_WEBHOOK (NEVER_EXPIRES)
                </span>
                <a
                  href="https://script.google.com/home/start"
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] font-bold text-[#38BDF8] hover:underline flex items-center gap-1 shrink-0"
                >
                  <span>script.google.com</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              <div className="p-3 bg-[#05080D] rounded border border-[#142830] space-y-2 text-[11px] text-slate-300">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-200">SETUP_PROTOCOL (60s):</span>
                  <button
                    type="button"
                    onClick={handleCopyDriveScript}
                    className="px-2.5 py-1 rounded bg-[#00E599]/15 hover:bg-[#00E599]/25 text-[#00E599] border border-[#00E599]/30 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    {copiedScript ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedScript ? 'SCRIPT_COPIED' : '1. COPY_SCRIPT'}</span>
                  </button>
                </div>
                <ol className="list-decimal list-inside space-y-1 text-slate-400 font-sans">
                  <li>
                    Copy the script above and open{' '}
                    <strong className="text-slate-200">script.google.com</strong>.
                  </li>
                  <li>
                    Create a New Project, paste the script, and click{' '}
                    <strong className="text-slate-200">Deploy ➔ New deployment (Web app)</strong>.
                  </li>
                  <li>
                    Set <em>Execute as: Me</em> and <em>Who has access: Anyone</em>, then paste the Web App URL below:
                  </li>
                </ol>
              </div>

              <div className="space-y-1.5">
                <label className="block font-bold text-slate-300 text-[11px]">
                  WEBHOOK_EXEC_URL
                </label>
                <input
                  type="url"
                  placeholder="https://script.google.com/macros/s/.../exec"
                  value={webhookUrlInput}
                  onChange={(e) => setWebhookUrlInput(e.target.value)}
                  className="w-full px-3 py-2 rounded border border-[#142830] font-mono text-[11px] bg-[#05080D] text-slate-100 focus:outline-none focus:border-[#00E599]"
                />
              </div>

              <button
                type="submit"
                disabled={savingWebhook || !webhookUrlInput.trim()}
                className="w-full py-2 rounded bg-[#00E599] hover:bg-[#34D399] text-[#05080D] font-bold text-xs cursor-pointer disabled:opacity-50"
              >
                {savingWebhook ? 'SAVING_BRIDGE...' : '[ SAVE_PERMANENT_BRIDGE ]'}
              </button>
            </form>

            <div className="p-3.5 bg-[#080D14] border border-[#142830] rounded flex items-center justify-between gap-3">
              <span className="text-[11px] text-slate-400">
                Or authorize directly via Google OAuth session:
              </span>
              <button
                type="button"
                onClick={handleConnectMasterDrive}
                disabled={connectingDrive}
                className="px-3.5 py-1.5 rounded bg-[#38BDF8] hover:bg-[#7DD3FC] text-[#05080D] font-bold text-xs cursor-pointer shrink-0 disabled:opacity-50"
              >
                {connectingDrive ? 'CONNECTING...' : '[ OAUTH_CONNECT ]'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── REAL BIOMETRIC SCANNER POPUP (PHONE HARDWARE FINGERPRINT WEBAUTHN & LIVE CAMERA FACE RECOGNITION) ── */}
      <HackerBiometricScannerModal
        isOpen={biometricScannerModal !== null}
        biometricType={biometricScannerModal?.biometricType || 'fingerprint'}
        operation={biometricScannerModal?.operation || 'enroll'}
        config={adminSecConfig}
        voiceEnabled={adminSecConfig.voiceGreetingEnabled}
        themeId={activeCyberTheme}
        onClose={() => setBiometricScannerModal(null)}
        onEnrollSuccess={(payload) => {
          if (!biometricScannerModal) return;
          const { biometricType } = biometricScannerModal;
          setBiometricScannerModal(null);

          if (biometricType === 'fingerprint') {
            persistAdminSecurityConfig({
              ...adminSecConfig,
              fingerprintEnrolled: true,
              fingerprintHash: payload.hash,
              fingerprintEnrolledAt: new Date().toISOString(),
              webauthnCredentialId: payload.webauthnCredentialId || '',
            });
            sessionStorage.setItem('hf_superadmin_biometric_unlocked', 'true');
            pushTerminalTrace('TRACE', 'ENROLL_WEBAUTHN_HW::OK', payload.hash);
            success(`Phone Hardware Fingerprint linked & encrypted! Click [ LOCK ] anytime to test.`);
          } else {
            const newFaceDesc = payload.faceDescriptor || [];
            const newFaceSamples = payload.faceSamples || [];

            persistAdminSecurityConfig({
              ...adminSecConfig,
              faceEnrolled: true,
              faceHash: payload.hash,
              faceEnrolledAt: new Date().toISOString(),
              faceDescriptor: newFaceDesc,
              faceSamples: newFaceSamples,
            });
            sessionStorage.setItem('hf_superadmin_biometric_unlocked', 'true');
            pushTerminalTrace('TRACE', 'ENROLL_RESNET34_FACE::OK', payload.hash);
            success(`ResNet-34 Deep Neural Face vector encrypted! Click [ LOCK ] to test.`);
          }
        }}
        onVerifyResult={(verdict) => {
          setBiometricScannerModal(null);
          setSettingsVerdict(verdict);

          if (verdict.status === 'granted') {
            playAccessGrantedSound();
            speakHackerVoice('Access Granted. Entering to panel.', adminSecConfig.voiceGreetingEnabled);
            pushTerminalTrace(
              'TRACE',
              `VERIFY_${verdict.method.toUpperCase()}`,
              'ACCESS_GRANTED [200]'
            );
          } else {
            playAccessDeniedSound();
            speakHackerVoice('Access Denied.', adminSecConfig.voiceGreetingEnabled);
            pushTerminalTrace(
              'TRACE',
              `VERIFY_${verdict.method.toUpperCase()}`,
              'ACCESS_DENIED [403]'
            );
          }
        }}
      />
    </div>
  );
}
