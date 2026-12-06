import React, { useState, useEffect, useMemo } from 'react';
import {
  collection,
  getDocs,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { supabaseAdmin } from '../lib/supabase';
import {
  purgeAllShopDataForAccount,
  broadcastAccountTermination,
} from '../lib/supabaseDb';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  RefreshCw,
  Store,
  CheckCircle,
  AlertTriangle,
  Trash2,
  Cloud,
  Copy,
  Check,
  ExternalLink,
  CreditCard,
  Eye,
  Building2,
  Smartphone,
  Gift,
  Database,
  Users,
  ShieldCheck,
  X,
  Settings,
  ScanFace,
  Lock,
  Volume2,
  VolumeX,
  KeyRound,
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
import { ShopNetworkGlobeCard, GlobeShopNode } from '../components/ShopNetworkGlobeCard';
import {
  AdminFaceSecurityConfig,
  FaceVerdictState,
  isValidResNet34Face,
  loadLocalAdminFaceConfig,
  saveLocalAdminFaceConfig,
  playAdminNotificationSound,
  speakAdminVoice,
  BrandedFaceVerdictBanner,
  FaceRecognitionScannerModal,
  SuperAdminFaceLockGate,
} from '../components/AdminFaceLockSystem';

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
  const [selectedShopId, setSelectedShopId] = useState<string | null>(null);

  // Standard POS Confirmation Modal state (for Delete, Suspend/Activate, or Disconnect Drive)
  const [confirmActionModal, setConfirmActionModal] = useState<{
    mode: 'delete' | 'suspend' | 'activate' | 'disconnect_drive';
    tenant?: ShopTenant;
  } | null>(null);
  const [isExecutingAction, setIsExecutingAction] = useState<boolean>(false);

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

  // Navigation Tabs state
  const [activeTab, setActiveTab] = useState<'accounts' | 'subscriptions' | 'settings' | 'twa'>('accounts');
  const [subSettings, setSubSettings] = useState<SubscriptionSettings>(DEFAULT_SUBSCRIPTION_SETTINGS);
  const [savingSubSettings, setSavingSubSettings] = useState(false);
  const [subRequests, setSubRequests] = useState<SubscriptionRequest[]>([]);
  const [requestFilter, setRequestFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [selectedRequestModal, setSelectedRequestModal] = useState<SubscriptionRequest | null>(null);
  const [processingRequestId, setProcessingRequestId] = useState<string | null>(null);
  const [togglingSubTenantId, setTogglingSubTenantId] = useState<string | null>(null);
  const [togglingGlobalSubGate, setTogglingGlobalSubGate] = useState(false);

  // Face Recognition Lock State (Face ID Only — No Fingerprint)
  const [faceConfig, setFaceConfig] = useState<AdminFaceSecurityConfig>(() =>
    loadLocalAdminFaceConfig()
  );
  const [isFaceGateLocked, setIsFaceGateLocked] = useState<boolean>(() => {
    const initial = loadLocalAdminFaceConfig();
    if (!initial.faceLockEnabled || !isValidResNet34Face(initial)) return false;
    return sessionStorage.getItem('hf_superadmin_face_unlocked') !== 'true';
  });
  const [faceModalOperation, setFaceModalOperation] = useState<'enroll' | 'verify' | null>(null);
  const [faceVerdictBanner, setFaceVerdictBanner] = useState<FaceVerdictState | null>(null);
  const [fallbackPinDraft, setFallbackPinDraft] = useState<string>(() =>
    loadLocalAdminFaceConfig().fallbackPin || '0101'
  );
  const [savingFaceSettings, setSavingFaceSettings] = useState<boolean>(false);

  const persistFaceSecurityConfig = async (nextCfg: AdminFaceSecurityConfig) => {
    const updated: AdminFaceSecurityConfig = {
      ...nextCfg,
      updatedAt: new Date().toISOString(),
    };
    setFaceConfig(updated);
    saveLocalAdminFaceConfig(updated);
    try {
      await setDoc(doc(db, 'system', 'admin_face_security_v3'), updated, { merge: true });
    } catch {
      // local storage already saved
    }
  };

  const handleLockAdminNow = () => {
    if (!isValidResNet34Face(faceConfig)) {
      setActiveTab('settings');
      toast('Please enroll your Face ID in Settings first before locking.', 'info');
      return;
    }
    sessionStorage.removeItem('hf_superadmin_face_unlocked');
    setIsFaceGateLocked(true);
  };

  // Play Store TWA / Digital Asset Links diagnostic state
  const [twaPackageName, setTwaPackageName] = useState<string>('com.hisaabflow.pos');
  const [twaCustomSha256, setTwaCustomSha256] = useState<string>('');
  const [twaLiveStatus, setTwaLiveStatus] = useState<'checking' | 'verified' | 'error'>('checking');
  const [twaCopiedJson, setTwaCopiedJson] = useState<boolean>(false);

  useEffect(() => {
    fetch('/.well-known/assetlinks.json', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0 && data[0]?.target?.package_name) {
          setTwaLiveStatus('verified');
        } else {
          setTwaLiveStatus('error');
        }
      })
      .catch(() => setTwaLiveStatus('error'));
  }, []);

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

    const unsubFaceSec = onSnapshot(
      doc(db, 'system', 'admin_face_security_v3'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<AdminFaceSecurityConfig>;
          const validFace = Boolean(
            data.faceEnrolled &&
              data.faceHash?.startsWith('RESNET34::') &&
              Array.isArray(data.faceDescriptor) &&
              data.faceDescriptor.length === 128
          );
          const merged: AdminFaceSecurityConfig = {
            ...loadLocalAdminFaceConfig(),
            ...data,
            faceEnrolled: validFace,
            faceHash: validFace ? data.faceHash || '' : '',
          };
          setFaceConfig(merged);
          saveLocalAdminFaceConfig(merged);
          if (merged.fallbackPin) {
            setFallbackPinDraft(merged.fallbackPin);
          }
          if (
            merged.faceLockEnabled &&
            isValidResNet34Face(merged) &&
            sessionStorage.getItem('hf_superadmin_face_unlocked') !== 'true'
          ) {
            setIsFaceGateLocked(true);
          }
        }
      },
      () => {}
    );

    return () => {
      unsubs.forEach((u) => u());
      unsubSubSettings();
      unsubSubRequests();
      unsubFaceSec();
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
      setSelectedShopId((prev) => {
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
  const activeCount = tenants.filter((t) => t.status === 'active').length;
  const suspendedCount = tenants.filter((t) => t.status === 'suspended').length;

  const maxTenantBytes = useMemo(
    () => Math.max(10240, ...tenants.map((t) => t.bytesUsed || 0)),
    [tenants]
  );

  // Map tenants into 3D GlobeShopNode[]
  const globeShopNodes: GlobeShopNode[] = useMemo(
    () =>
      tenants.map((t) => {
        const isOwner = t.ownerEmail === 'threadsandtailsshop@gmail.com';
        const subEval = evaluateSubscriptionAccess(t, isOwner);
        return {
          id: t.id,
          shopName: t.shopName,
          ownerName: t.ownerName,
          ownerEmail: t.ownerEmail,
          status: t.status,
          bytesUsed: t.bytesUsed,
          recordsCount: t.recordsCount,
          isFreeAccess: subEval.effectiveStatus === 'free',
          subscriptionStatus: subEval.effectiveStatus,
          autoBackupEnabled: t.autoBackupEnabled,
        };
      }),
    [tenants]
  );

  const executeConfirmedAction = async () => {
    if (!confirmActionModal || isExecutingAction) return;
    setIsExecutingAction(true);

    const { mode, tenant } = confirmActionModal;

    try {
      if (mode === 'disconnect_drive') {
        await removeMasterDriveToken();
        setHasMasterDrive(false);
        setDriveStatus('disconnected');
        setWebhookUrlInput('');
        success('Master Google Drive disconnected.');
      } else if (mode === 'delete' && tenant) {
        if (tenant.ownerEmail === 'threadsandtailsshop@gmail.com') {
          toast('Super Admin account cannot be deleted', 'error');
        } else {
          const cleanEmail = tenant.ownerEmail.toLowerCase().trim();
          try {
            broadcastAccountTermination(cleanEmail);
          } catch {}
          try {
            const { data } = await supabaseAdmin.auth.admin.listUsers();
            const matchedAuthUsers = (data?.users || []).filter(
              (u) => u.id === tenant.ownerUid || (u.email || '').toLowerCase().trim() === cleanEmail
            );
            for (const au of matchedAuthUsers) {
              await supabaseAdmin.auth.admin.deleteUser(au.id).catch(() => {});
            }
          } catch {}
          await purgeAllShopDataForAccount(cleanEmail, tenant.ownerUid, tenant.shopId);
          await deleteDoc(doc(db, 'users', tenant.id)).catch(() => {});
          await deleteDoc(doc(db, 'shops', tenant.id)).catch(() => {});
          setTenants((prev) => prev.filter((item) => item.id !== tenant.id));
          fetchTenants(true);
          success(`Account ${tenant.ownerEmail} and all shop data permanently deleted.`);
        }
      } else if ((mode === 'suspend' || mode === 'activate') && tenant) {
        if (tenant.ownerEmail === 'threadsandtailsshop@gmail.com') {
          toast('Cannot suspend Super Admin owner account', 'error');
        } else {
          const nextStatus = mode === 'suspend' ? 'suspended' : 'active';
          await setDoc(doc(db, 'users', tenant.id), { status: nextStatus }, { merge: true });
          await setDoc(doc(db, 'shops', tenant.id), { status: nextStatus }, { merge: true });
          setTenants((prev) =>
            prev.map((item) => (item.id === tenant.id ? { ...item, status: nextStatus } : item))
          );
          success(`Shop "${tenant.shopName}" is now ${nextStatus.toUpperCase()}.`);
        }
      }
    } catch (err: any) {
      toast('Action failed: ' + (err?.message || 'Error'), 'error');
    } finally {
      setIsExecutingAction(false);
      setConfirmActionModal(null);
    }
  };

  const handleBackupTenant = async (tenant: ShopTenant) => {
    if (backingUpId) return;
    setBackingUpId(tenant.id);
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
      playAdminNotificationSound(faceConfig.voiceAndSoundEnabled, 0.75);
      success(`${res.fileName} saved to Drive! Auto-backup is now active for ${tenant.shopName}.`);
    } catch (err: any) {
      toast(err.message || 'Backup failed', 'error');
    } finally {
      setBackingUpId(null);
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

      if (nextStatus === 'free') {
        success(`${tenant.shopName} is now set to Free Access!`);
      } else {
        success(`${tenant.shopName} switched to Paid mode.`);
      }
    } catch {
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

      success(`Granted ${cleanDays}-day free trial to ${tenant.shopName}!`);
    } catch {
      toast('Failed to grant trial', 'error');
    } finally {
      setTogglingSubTenantId(null);
    }
  };

  const handleToggleGlobalSubscriptionSystem = async (enabled: boolean) => {
    if (togglingGlobalSubGate) return;
    setTogglingGlobalSubGate(true);
    try {
      const updated: SubscriptionSettings = {
        ...subSettings,
        subscriptionSystemEnabled: enabled,
        updatedAt: new Date().toISOString(),
      };
      await setDoc(doc(db, 'system', 'subscription_settings'), updated, { merge: true });
      setSubSettings(updated);
      if (enabled) {
        success('Global Subscription System ENABLED! Paid users will now see the subscription gate.');
      } else {
        success('Global Subscription System DISABLED! All shops now have free unrestricted access.');
      }
    } catch {
      toast('Failed to toggle global subscription system', 'error');
    } finally {
      setTogglingGlobalSubGate(false);
    }
  };

  const handleSaveSubscriptionSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSubSettings(true);
    try {
      const cleanPrice = Math.max(1, Number(subSettings.monthlyPricePkr) || 1999);
      const cleanTrialDays = Math.max(1, Math.round(Number(subSettings.trialDays) || 3));
      const payload: SubscriptionSettings = {
        ...subSettings,
        subscriptionSystemEnabled: subSettings.subscriptionSystemEnabled !== false,
        monthlyPricePkr: cleanPrice,
        trialDays: cleanTrialDays,
        updatedAt: new Date().toISOString(),
      };
      await setDoc(doc(db, 'system', 'subscription_settings'), payload, { merge: true });
      success(`Subscription settings saved! Monthly Price: Rs. ${cleanPrice.toLocaleString('en-PK')} | Free Trial: ${cleanTrialDays} Days`);
    } catch (err: any) {
      toast('Failed to save subscription settings: ' + (err.message || 'Error'), 'error');
    } finally {
      setSavingSubSettings(false);
    }
  };

  const handleApproveRequest = async (req: SubscriptionRequest, days: 30 | 31 = 30) => {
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
      playAdminNotificationSound(faceConfig.voiceAndSoundEnabled, 0.75);
      success(`Approved ${req.shopName} for ${days} days! Full POS access unlocked.`);
    } catch {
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
    } catch {
      toast('Failed to reject subscription request', 'error');
    } finally {
      setProcessingRequestId(null);
    }
  };

  const pendingRequestsCount = subRequests.filter((r) => r.status === 'pending').length;
  const filteredSubRequests = subRequests.filter((r) =>
    requestFilter === 'all' ? true : r.status === requestFilter
  );

  if (!isMasterAdmin) return null;

  // Show HisaabFlow Branded Face ID Gate when Face Lock is enabled & locked
  if (isFaceGateLocked && faceConfig.faceLockEnabled && isValidResNet34Face(faceConfig)) {
    return (
      <SuperAdminFaceLockGate
        config={faceConfig}
        onUnlockSuccess={() => {
          sessionStorage.setItem('hf_superadmin_face_unlocked', 'true');
          setIsFaceGateLocked(false);
        }}
        onToggleVoiceAndSound={() => {
          persistFaceSecurityConfig({
            ...faceConfig,
            voiceAndSoundEnabled: !faceConfig.voiceAndSoundEnabled,
          });
        }}
      />
    );
  }

  const dbUsedPercent = Math.min(100, (totalDbBytes / FREE_TIER_LIMIT_BYTES) * 100);
  const dbRemainingMB = Math.max(0, FREE_TIER_LIMIT_MB - totalDbBytes / (1024 * 1024));

  return (
    <div className="space-y-6 pb-16">
      {/* Compact Branded Access Granted / Access Denied Pill Banner */}
      <BrandedFaceVerdictBanner
        verdict={faceVerdictBanner}
        onDismiss={() => setFaceVerdictBanner(null)}
      />

      {/* ── TOP HEADER (CLEAN POS STYLE — RESPONSIVE ON MOBILE, TABLET & DESKTOP) ── */}
      <div className="flex flex-col md:flex-row justify-between items-stretch md:items-center gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-gray-900 tracking-tight">
            Super Admin Portal
          </h1>
          <p className="text-xs text-gray-400 mt-0.5">
            Manage client shop accounts, 3D live network globe, cloud backups, and subscriptions.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full md:w-auto">
          <button
            type="button"
            onClick={handleLockAdminNow}
            title="Lock Super Admin with Face ID"
            className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 rounded-xl bg-[#FAF5FC] hover:bg-[#F3E8FA] text-[#522D60] border border-[#522D60]/20 text-xs font-bold transition-all cursor-pointer whitespace-nowrap"
          >
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>Lock Face ID</span>
          </button>

          <button
            type="button"
            onClick={() => setShowDriveModal(true)}
            className={`flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer whitespace-nowrap ${
              driveStatus === 'connected'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
            }`}
          >
            <Cloud className="w-4 h-4 shrink-0" />
            <span className="truncate">
              {driveStatus === 'connected' ? 'Drive Connected' : 'Setup Drive'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => fetchTenants(false)}
            disabled={refreshing}
            className="col-span-2 sm:col-span-1 flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 rounded-xl bg-white hover:bg-gray-50 text-gray-700 border border-gray-200 text-xs font-bold transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${refreshing ? 'animate-spin text-[#522D60]' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* ── 4 POS KPI SUMMARY CARDS (RESPONSIVE 2-COL MOBILE / 4-COL DESKTOP) ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Card 1: Total Client Shops */}
        <div
          onClick={() => setActiveTab('accounts')}
          className="bg-white rounded-2xl p-3.5 sm:p-5 shadow-card border border-gray-100 hover:border-[#522D60]/30 transition-all cursor-pointer"
        >
          <div className="flex justify-between items-start gap-1.5 mb-3">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-white bg-[#522D60] shadow-xs shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FAF5FC] text-[#522D60] border border-[#522D60]/20 whitespace-nowrap">
              {activeCount} Active
            </span>
          </div>
          <h3 className="text-gray-400 text-xs font-semibold truncate">Client Shop Accounts</h3>
          <p className="text-base sm:text-xl font-black text-gray-900 mt-0.5 tabular-nums">
            {totalClients} Shops
          </p>
          <p className="text-[11px] text-gray-400 mt-1 truncate">
            {suspendedCount > 0 ? `${suspendedCount} suspended` : 'All shops active'}
          </p>
        </div>

        {/* Card 2: Cloud Database Storage */}
        <div className="bg-white rounded-2xl p-3.5 sm:p-5 shadow-card border border-gray-100">
          <div className="flex justify-between items-start gap-1.5 mb-3">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-white bg-emerald-600 shadow-xs shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 tabular-nums whitespace-nowrap">
              {dbRemainingMB.toFixed(0)} MB Free
            </span>
          </div>
          <h3 className="text-gray-400 text-xs font-semibold truncate">Cloud Storage Used</h3>
          <p className="text-base sm:text-xl font-black text-gray-900 mt-0.5 tabular-nums">
            {formatDataSize(totalDbBytes)}
          </p>
          <div className="w-full h-1.5 bg-gray-100 rounded-full overflow-hidden mt-2">
            <div
              className="h-full bg-emerald-600 rounded-full transition-all duration-300"
              style={{ width: `${Math.max(2, dbUsedPercent)}%` }}
            />
          </div>
        </div>

        {/* Card 3: Subscriptions & Approvals */}
        <div
          onClick={() => setActiveTab('subscriptions')}
          className="bg-white rounded-2xl p-3.5 sm:p-5 shadow-card border border-gray-100 hover:border-[#522D60]/30 transition-all cursor-pointer"
        >
          <div className="flex justify-between items-start gap-1.5 mb-3">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-white bg-amber-600 shadow-xs shrink-0">
              <CreditCard className="w-5 h-5" />
            </div>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border whitespace-nowrap ${
                pendingRequestsCount > 0
                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                  : 'bg-gray-50 text-gray-500 border-gray-200'
              }`}
            >
              {pendingRequestsCount} Pending
            </span>
          </div>
          <h3 className="text-gray-400 text-xs font-semibold truncate">Subscription Plan</h3>
          <p className="text-base sm:text-xl font-black text-gray-900 mt-0.5 tabular-nums">
            Rs. {(subSettings.monthlyPricePkr || 1999).toLocaleString('en-PK')}/mo
          </p>
          <p className="text-[11px] text-gray-400 mt-1 truncate">
            {subSettings.subscriptionSystemEnabled ? 'Subscription gate active' : 'Free mode for all'}
          </p>
        </div>

        {/* Card 4: Face ID Security & Google Drive Status */}
        <div
          onClick={() => setActiveTab('settings')}
          className="bg-white rounded-2xl p-3.5 sm:p-5 shadow-card border border-gray-100 hover:border-[#522D60]/30 transition-all cursor-pointer"
        >
          <div className="flex justify-between items-start gap-1.5 mb-3">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-white bg-gray-800 shadow-xs shrink-0">
              <ScanFace className="w-5 h-5" />
            </div>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border whitespace-nowrap ${
                isValidResNet34Face(faceConfig)
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border-amber-200'
              }`}
            >
              {isValidResNet34Face(faceConfig) ? 'Face ID Active' : 'Setup Face'}
            </span>
          </div>
          <h3 className="text-gray-400 text-xs font-semibold truncate">Admin Face Lock</h3>
          <p className="text-sm sm:text-base font-black text-gray-900 mt-1 truncate">
            {isValidResNet34Face(faceConfig) ? 'Neural Lock Ready' : 'Click to Enroll'}
          </p>
          <p className="text-[11px] text-gray-400 mt-1 truncate">
            Drive: {driveStatus === 'connected' ? 'Connected' : 'Standby'}
          </p>
        </div>
      </div>

      {/* ── CLEAN POS NAVIGATION TABS (2x2 GRID ON MOBILE/TABLET, ROW ON DESKTOP — NEVER SQUEEZES) ── */}
      <div className="bg-white rounded-2xl p-1.5 shadow-card border border-gray-100 grid grid-cols-2 lg:flex lg:flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setActiveTab('accounts')}
          className={`px-3 sm:px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap ${
            activeTab === 'accounts'
              ? 'bg-[#522D60] text-white shadow-xs'
              : 'text-gray-600 hover:bg-gray-50'
          }`}
        >
          <Store className="w-4 h-4 shrink-0" />
          <span className="truncate">Shops &amp; 3D Globe ({totalClients})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('subscriptions')}
          className={`px-3 sm:px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap ${
            activeTab === 'subscriptions'
              ? 'bg-[#522D60] text-white shadow-xs'
              : 'text-gray-600 hover:bg-gray-50'
          }`}
        >
          <CreditCard className="w-4 h-4 shrink-0" />
          <span className="truncate">Subscriptions</span>
          {pendingRequestsCount > 0 && (
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
                activeTab === 'subscriptions'
                  ? 'bg-white text-[#522D60]'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {pendingRequestsCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          className={`px-3 sm:px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap ${
            activeTab === 'settings'
              ? 'bg-[#522D60] text-white shadow-xs'
              : 'text-gray-600 hover:bg-gray-50'
          }`}
        >
          <Settings className="w-4 h-4 shrink-0" />
          <span className="truncate">Settings &amp; Face ID</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('twa')}
          className={`px-3 sm:px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap ${
            activeTab === 'twa'
              ? 'bg-[#522D60] text-white shadow-xs'
              : 'text-gray-600 hover:bg-gray-50'
          }`}
        >
          <Smartphone className="w-4 h-4 shrink-0" />
          <span className="truncate">Play Store TWA</span>
        </button>
      </div>

      {/* ══════════════════════════════════════════════════════════════════════════
          TAB 1: 3D SHOP NETWORK GLOBE + CLIENT SHOP ACCOUNTS TABLE
         ══════════════════════════════════════════════════════════════════════════ */}
      {activeTab === 'accounts' && (
        <div className="space-y-6">
          {/* 1. Full 3D Shop Data Globe with Subtle Flowing Code Backdrop */}
          <ShopNetworkGlobeCard
            shops={globeShopNodes}
            selectedShopId={selectedShopId}
            onSelectShop={(id) => setSelectedShopId(id)}
            totalDbBytes={totalDbBytes}
            totalDbRecords={totalDbRecords}
            busyShopId={togglingSubTenantId}
            backingUpShopId={backingUpId}
            onToggleFreeAccess={(id) => {
              const target = tenants.find((t) => t.id === id);
              if (target) handleToggleFreeAccess(target);
            }}
            onBackupShop={(id) => {
              const target = tenants.find((t) => t.id === id);
              if (target) handleBackupTenant(target);
            }}
            onToggleStatus={(id) => {
              const target = tenants.find((t) => t.id === id);
              if (target) {
                setConfirmActionModal({
                  mode: target.status === 'active' ? 'suspend' : 'activate',
                  tenant: target,
                });
              }
            }}
          />

          {/* 2. Registered Client Shops Table */}
          <div className="bg-white rounded-2xl shadow-card border border-gray-100 overflow-hidden">
            {/* Header & Search Bar */}
            <div className="p-4 sm:p-5 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-gray-900">
                  Registered Client Shops ({filteredTenants.length})
                </h2>
                <p className="text-xs text-gray-400 mt-0.5">
                  Click any shop row to highlight it on the 3D globe above, or manage storage, backups, and subscriptions.
                </p>
              </div>

              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search shop name or email..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-9 pr-3.5 py-2 text-xs bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:border-[#522D60] focus:bg-white text-gray-900 placeholder:text-gray-400"
                />
              </div>
            </div>

            {/* Mobile Cards View (< md) */}
            <div className="block md:hidden divide-y divide-gray-100">
              {loading ? (
                <div className="p-8 text-center text-xs text-gray-400">
                  Loading client shop accounts...
                </div>
              ) : filteredTenants.length === 0 ? (
                <div className="p-8 text-center text-xs text-gray-400">
                  No matching client shop accounts found.
                </div>
              ) : (
                filteredTenants.map((t) => {
                  const isOwner = t.ownerEmail === 'threadsandtailsshop@gmail.com';
                  const isSelected = t.id === selectedShopId;
                  const subEval = evaluateSubscriptionAccess(t, isOwner);
                  const isFree = subEval.effectiveStatus === 'free';
                  const barPercent = Math.min(
                    100,
                    Math.max(8, Math.round(((t.bytesUsed || 0) / maxTenantBytes) * 100))
                  );

                  return (
                    <div
                      key={t.id}
                      onClick={() => setSelectedShopId(t.id)}
                      className={`p-4 space-y-3 transition-colors cursor-pointer ${
                        isSelected ? 'bg-[#FAF5FC]/80' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-[#FAF5FC] text-[#522D60] border border-[#522D60]/15 flex items-center justify-center font-extrabold text-xs shrink-0">
                            {getInitials(t.shopName)}
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-gray-900 text-xs truncate">{t.shopName}</p>
                            <p className="text-[11px] text-gray-500 truncate">{t.ownerEmail}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              t.status === 'suspended'
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : isFree
                                ? 'bg-blue-50 text-blue-700 border-blue-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            }`}
                          >
                            {t.status === 'suspended'
                              ? 'Suspended'
                              : isFree
                              ? 'Free Access'
                              : subEval.effectiveStatus.toUpperCase()}
                          </span>
                        </div>
                      </div>

                      {/* Storage Bar */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] text-gray-500 tabular-nums">
                          <span>{t.recordsCount.toLocaleString()} records</span>
                          <span className="font-bold text-gray-900">{formatDataSize(t.bytesUsed)}</span>
                        </div>
                        <div className="w-full h-1.5 bg-gray-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#522D60] rounded-full transition-all duration-300"
                            style={{ width: `${barPercent}%` }}
                          />
                        </div>
                      </div>

                      {/* Action Buttons (2x2 Grid on Mobile, 4-Col on Tablet — Zero Squeezing) */}
                      <div onClick={(e) => e.stopPropagation()}>
                        {isOwner ? (
                          <span className="inline-block text-[11px] font-bold text-[#522D60]">
                            Super Admin Owner Account
                          </span>
                        ) : (
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => handleToggleFreeAccess(t)}
                              disabled={togglingSubTenantId === t.id}
                              className="py-2 px-3 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-bold text-center whitespace-nowrap cursor-pointer"
                            >
                              {isFree ? 'Make Paid' : 'Make Free'}
                            </button>

                            <button
                              type="button"
                              onClick={() => handleBackupTenant(t)}
                              disabled={backingUpId === t.id}
                              className={`py-2 px-3 rounded-xl text-xs font-bold text-center whitespace-nowrap cursor-pointer border ${
                                t.autoBackupEnabled
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-white text-[#522D60] border-gray-200'
                              }`}
                            >
                              {backingUpId === t.id
                                ? 'Saving...'
                                : t.autoBackupEnabled
                                ? 'Auto-Synced'
                                : 'Backup'}
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setConfirmActionModal({
                                  mode: t.status === 'active' ? 'suspend' : 'activate',
                                  tenant: t,
                                })
                              }
                              className="py-2 px-3 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold text-center whitespace-nowrap cursor-pointer"
                            >
                              {t.status === 'active' ? 'Suspend' : 'Activate'}
                            </button>

                            <button
                              type="button"
                              onClick={() => setConfirmActionModal({ mode: 'delete', tenant: t })}
                              className="py-2 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5 shrink-0" />
                              <span>Delete</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop Table View (>= md) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-gray-100 text-[11px] font-bold text-gray-400 uppercase bg-gray-50/60">
                    <th className="py-3 px-4">Shop &amp; Owner</th>
                    <th className="py-3 px-4">Status &amp; Plan</th>
                    <th className="py-3 px-4">Storage Usage</th>
                    <th className="py-3 px-4 text-right">Data Size</th>
                    <th className="py-3 px-4 text-right">Records</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-gray-400">
                        Loading client shop accounts...
                      </td>
                    </tr>
                  ) : filteredTenants.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-gray-400">
                        No matching client shop accounts found.
                      </td>
                    </tr>
                  ) : (
                    filteredTenants.map((t) => {
                      const isOwner = t.ownerEmail === 'threadsandtailsshop@gmail.com';
                      const isSelected = t.id === selectedShopId;
                      const subEval = evaluateSubscriptionAccess(t, isOwner);
                      const isFree = subEval.effectiveStatus === 'free';
                      const barPercent = Math.min(
                        100,
                        Math.max(8, Math.round(((t.bytesUsed || 0) / maxTenantBytes) * 100))
                      );

                      return (
                        <tr
                          key={t.id}
                          onClick={() => setSelectedShopId(t.id)}
                          className={`transition-colors cursor-pointer ${
                            isSelected ? 'bg-[#FAF5FC]' : 'hover:bg-gray-50/80'
                          }`}
                        >
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3">
                              <div className="w-9 h-9 rounded-xl bg-[#FAF5FC] text-[#522D60] border border-[#522D60]/15 flex items-center justify-center font-extrabold text-xs shrink-0">
                                {getInitials(t.shopName)}
                              </div>
                              <div className="min-w-0">
                                <p className="font-bold text-gray-900 truncate">{t.shopName}</p>
                                <p className="text-[11px] text-gray-500 truncate">{t.ownerEmail}</p>
                              </div>
                            </div>
                          </td>

                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                                  t.status === 'suspended'
                                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                }`}
                              >
                                {t.status === 'suspended' ? 'Suspended' : 'Active'}
                              </span>
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                                  isFree
                                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                                    : subEval.effectiveStatus === 'active'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-amber-50 text-amber-700 border-amber-200'
                                }`}
                              >
                                {isFree ? 'Free' : subEval.effectiveStatus.toUpperCase()}
                              </span>
                            </div>
                          </td>

                          <td className="py-3 px-4">
                            <div className="w-full max-w-[200px] h-2 bg-gray-100 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-[#522D60] rounded-full transition-all duration-300"
                                style={{ width: `${barPercent}%` }}
                              />
                            </div>
                          </td>

                          <td className="py-3 px-4 text-right font-bold text-gray-900 tabular-nums whitespace-nowrap">
                            {formatDataSize(t.bytesUsed)}
                          </td>

                          <td className="py-3 px-4 text-right text-gray-500 tabular-nums whitespace-nowrap">
                            {t.recordsCount.toLocaleString()}
                          </td>

                          <td
                            className="py-3 px-4 text-right whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {isOwner ? (
                              <span className="text-[11px] font-bold text-[#522D60]">
                                Super Admin
                              </span>
                            ) : (
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleToggleFreeAccess(t)}
                                  disabled={togglingSubTenantId === t.id}
                                  className="px-2.5 py-1.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-800 text-[11px] font-bold transition-colors cursor-pointer"
                                >
                                  {isFree ? 'Make Paid' : 'Make Free'}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleBackupTenant(t)}
                                  disabled={backingUpId === t.id}
                                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                                    t.autoBackupEnabled
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : 'bg-white hover:bg-gray-50 text-[#522D60] border-gray-200'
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
                                    setConfirmActionModal({
                                      mode: t.status === 'active' ? 'suspend' : 'activate',
                                      tenant: t,
                                    })
                                  }
                                  className="px-2.5 py-1.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 text-[11px] font-bold transition-colors cursor-pointer"
                                >
                                  {t.status === 'active' ? 'Suspend' : 'Activate'}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setConfirmActionModal({ mode: 'delete', tenant: t })}
                                  title="Delete Shop Account"
                                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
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
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════════
          TAB 2: SUBSCRIPTIONS & PAYMENT APPROVALS
         ══════════════════════════════════════════════════════════════════════════ */}
      {activeTab === 'subscriptions' && (
        <div className="space-y-6">
          {/* 0. Master Global Subscription System Toggle */}
          <div className="bg-white rounded-2xl p-5 shadow-card border border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-white ${
                  subSettings.subscriptionSystemEnabled ? 'bg-emerald-600' : 'bg-gray-400'
                }`}
              >
                <CreditCard className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm font-extrabold text-gray-900">
                    Global Subscription System
                  </h2>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      subSettings.subscriptionSystemEnabled
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-gray-100 text-gray-600 border-gray-200'
                    }`}
                  >
                    {subSettings.subscriptionSystemEnabled ? 'ACTIVE' : 'DISABLED (FREE FOR ALL)'}
                  </span>
                </div>
                <p className="text-xs text-gray-500 mt-1">
                  {subSettings.subscriptionSystemEnabled
                    ? 'Paid-mode shops must start a free trial or submit monthly payment proof to unlock POS.'
                    : 'All client shops currently enjoy free unrestricted access.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={togglingGlobalSubGate}
              onClick={() =>
                handleToggleGlobalSubscriptionSystem(!subSettings.subscriptionSystemEnabled)
              }
              className={`px-4 py-2.5 rounded-xl font-bold text-xs transition-all cursor-pointer shrink-0 disabled:opacity-50 ${
                subSettings.subscriptionSystemEnabled
                  ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
                  : 'bg-[#522D60] hover:bg-[#3f224a] text-white shadow-xs'
              }`}
            >
              {togglingGlobalSubGate
                ? 'Updating...'
                : subSettings.subscriptionSystemEnabled
                ? 'Turn OFF Subscriptions'
                : 'Turn ON Subscriptions'}
            </button>
          </div>

          {/* 1. Plan Price & Receiving Accounts Configuration */}
          <div className="bg-white rounded-2xl p-5 shadow-card border border-gray-100">
            <div className="mb-4 pb-3 border-b border-gray-100">
              <h2 className="text-sm font-extrabold text-gray-900">
                Monthly Plan &amp; Receiving Payment Accounts
              </h2>
              <p className="text-xs text-gray-400 mt-0.5">
                Configure monthly subscription price, free trial duration, and JazzCash / EasyPaisa / Bank details shown to shops.
              </p>
            </div>

            <form onSubmit={handleSaveSubscriptionSettings} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200/80 space-y-2">
                  <label className="font-bold text-gray-700 flex items-center gap-1.5">
                    <CreditCard className="w-3.5 h-3.5 text-[#522D60]" />
                    Monthly Price (PKR)
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={subSettings.monthlyPricePkr}
                    onChange={(e) =>
                      setSubSettings((s) => ({ ...s, monthlyPricePkr: Number(e.target.value) }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-white font-bold text-gray-900"
                  />
                  <label className="font-bold text-gray-700 flex items-center gap-1.5 pt-1">
                    <Gift className="w-3.5 h-3.5 text-emerald-600" />
                    Free Trial Days
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    required
                    value={subSettings.trialDays || 3}
                    onChange={(e) =>
                      setSubSettings((s) => ({
                        ...s,
                        trialDays: Math.max(1, Number(e.target.value)),
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-white font-bold text-gray-900"
                  />
                </div>

                {/* JazzCash */}
                <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200/80 space-y-2">
                  <span className="font-bold text-rose-600 flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5" />
                    JazzCash Account
                  </span>
                  <input
                    type="text"
                    placeholder="Account Title"
                    value={subSettings.jazzcashTitle}
                    onChange={(e) =>
                      setSubSettings((s) => ({ ...s, jazzcashTitle: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-white text-gray-900"
                  />
                  <input
                    type="text"
                    placeholder="03XX-XXXXXXX"
                    value={subSettings.jazzcashNumber}
                    onChange={(e) =>
                      setSubSettings((s) => ({ ...s, jazzcashNumber: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-white text-gray-900"
                  />
                </div>

                {/* EasyPaisa */}
                <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200/80 space-y-2">
                  <span className="font-bold text-emerald-600 flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5" />
                    EasyPaisa Account
                  </span>
                  <input
                    type="text"
                    placeholder="Account Title"
                    value={subSettings.easypaisaTitle}
                    onChange={(e) =>
                      setSubSettings((s) => ({ ...s, easypaisaTitle: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-white text-gray-900"
                  />
                  <input
                    type="text"
                    placeholder="03XX-XXXXXXX"
                    value={subSettings.easypaisaNumber}
                    onChange={(e) =>
                      setSubSettings((s) => ({ ...s, easypaisaNumber: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-white text-gray-900"
                  />
                </div>

                {/* Bank Transfer */}
                <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200/80 space-y-2">
                  <span className="font-bold text-blue-600 flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5" />
                    Bank Account
                  </span>
                  <input
                    type="text"
                    placeholder="Bank Name (e.g. Meezan)"
                    value={subSettings.bankName}
                    onChange={(e) => setSubSettings((s) => ({ ...s, bankName: e.target.value }))}
                    className="w-full px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-gray-900"
                  />
                  <input
                    type="text"
                    placeholder="Account Title"
                    value={subSettings.bankAccountTitle}
                    onChange={(e) =>
                      setSubSettings((s) => ({ ...s, bankAccountTitle: e.target.value }))
                    }
                    className="w-full px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-gray-900"
                  />
                  <input
                    type="text"
                    placeholder="Account # / IBAN"
                    value={subSettings.bankAccountNumber}
                    onChange={(e) =>
                      setSubSettings((s) => ({ ...s, bankAccountNumber: e.target.value }))
                    }
                    className="w-full px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-gray-900"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
                <input
                  type="text"
                  placeholder="Support WhatsApp Number"
                  value={subSettings.whatsappSupportNumber || ''}
                  onChange={(e) =>
                    setSubSettings((s) => ({ ...s, whatsappSupportNumber: e.target.value }))
                  }
                  className="px-3.5 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs text-gray-900 sm:w-72"
                />
                <button
                  type="submit"
                  disabled={savingSubSettings}
                  className="px-5 py-2.5 rounded-xl bg-[#522D60] hover:bg-[#3f224a] text-white font-bold text-xs cursor-pointer disabled:opacity-50"
                >
                  {savingSubSettings ? 'Saving...' : 'Save Subscription Settings'}
                </button>
              </div>
            </form>
          </div>

          {/* 2. Payment Verification Queue */}
          <div className="bg-white rounded-2xl shadow-card border border-gray-100 overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-extrabold text-gray-900">
                  Subscription Payment Verification Requests
                </h2>
                <p className="text-xs text-gray-400 mt-0.5">
                  Review submitted TID numbers and payment screenshots to unlock 30-day shop subscriptions.
                </p>
              </div>

              <div className="flex items-center gap-1.5">
                {(['pending', 'approved', 'rejected', 'all'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setRequestFilter(f)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize cursor-pointer border transition-colors ${
                      requestFilter === f
                        ? 'bg-[#522D60] text-white border-[#522D60]'
                        : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            {filteredSubRequests.length === 0 ? (
              <div className="p-10 text-center text-xs text-gray-400">
                No {requestFilter !== 'all' ? requestFilter : ''} payment requests found.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-gray-100 text-[11px] font-bold text-gray-400 uppercase bg-gray-50/60">
                      <th className="py-3 px-4">Shop &amp; Owner</th>
                      <th className="py-3 px-4">Method &amp; Amount</th>
                      <th className="py-3 px-4">Sender &amp; TID</th>
                      <th className="py-3 px-4">Proof</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {filteredSubRequests.map((req) => {
                      const submittedDate = parseDateSafe(req.submittedAt) || new Date();
                      const isProcessing = processingRequestId === req.id;

                      return (
                        <tr key={req.id} className="hover:bg-gray-50/80">
                          <td className="py-3 px-4">
                            <p className="font-bold text-gray-900">{req.shopName}</p>
                            <p className="text-[11px] text-gray-500">{req.ownerEmail}</p>
                            <p className="text-[10px] text-gray-400 tabular-nums">
                              {format(submittedDate, 'dd MMM yyyy, hh:mm a')}
                            </p>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className="font-bold text-emerald-700 tabular-nums block">
                              Rs. {(req.amountPkr || 1999).toLocaleString('en-PK')}
                            </span>
                            <span className="text-[11px] text-gray-500">{req.paymentMethod}</span>
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-bold text-gray-800">{req.senderAccountName}</p>
                            <p className="text-[11px] text-gray-500 tabular-nums">
                              {req.senderAccountNumber}
                            </p>
                            <span className="inline-block mt-1 px-2 py-0.5 rounded-md bg-purple-50 border border-purple-200 text-[#522D60] font-bold text-[11px] tabular-nums">
                              TID #{req.transactionIdLast6}
                            </span>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setSelectedRequestModal(req)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-bold cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>View Receipt</span>
                            </button>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                                req.status === 'approved'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : req.status === 'rejected'
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : 'bg-amber-50 text-amber-700 border-amber-200'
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
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                              >
                                Approve 30d
                              </button>
                              <button
                                type="button"
                                disabled={isProcessing}
                                onClick={() => handleApproveRequest(req, 31)}
                                className="px-2.5 py-1.5 rounded-lg bg-[#522D60] hover:bg-[#3f224a] text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                              >
                                Approve 31d
                              </button>
                              {req.status !== 'rejected' && (
                                <button
                                  type="button"
                                  disabled={isProcessing}
                                  onClick={() => handleRejectRequest(req)}
                                  className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold cursor-pointer disabled:opacity-50"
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
          <div className="bg-white rounded-2xl shadow-card border border-gray-100 overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-gray-100">
              <h2 className="text-sm font-extrabold text-gray-900">
                Per-Shop Subscription Controls ({totalClients})
              </h2>
              <p className="text-xs text-gray-400 mt-0.5">
                Grant free access, extend 30/31-day subscriptions, or reset free trials for any client shop.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-gray-100 text-[11px] font-bold text-gray-400 uppercase bg-gray-50/60">
                    <th className="py-3 px-4">Shop &amp; Email</th>
                    <th className="py-3 px-4">Current Status</th>
                    <th className="py-3 px-4">Remaining</th>
                    <th className="py-3 px-4 text-right">Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {tenants.map((t) => {
                    const isOwner = t.ownerEmail === 'threadsandtailsshop@gmail.com';
                    const subEval = evaluateSubscriptionAccess(t, isOwner);
                    const isBusy = togglingSubTenantId === t.id;
                    const isFree = subEval.effectiveStatus === 'free';

                    return (
                      <tr key={t.id} className="hover:bg-gray-50/80">
                        <td className="py-3 px-4">
                          <p className="font-bold text-gray-900">{t.shopName}</p>
                          <p className="text-[11px] text-gray-500">{t.ownerEmail}</p>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                              isFree
                                ? 'bg-blue-50 text-blue-700 border-blue-200'
                                : subEval.effectiveStatus === 'active'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : subEval.effectiveStatus === 'trial'
                                ? 'bg-purple-50 text-[#522D60] border-purple-200'
                                : 'bg-rose-50 text-rose-700 border-rose-200'
                            }`}
                          >
                            {subEval.effectiveStatus.toUpperCase()}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap font-bold text-gray-700 tabular-nums">
                          {isFree ? 'Unlimited (Free)' : subEval.remainingText}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {isOwner ? (
                            <span className="text-[11px] font-bold text-[#522D60]">
                              Super Admin
                            </span>
                          ) : (
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleToggleFreeAccess(t)}
                                className="px-2.5 py-1.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-800 text-[11px] font-bold cursor-pointer"
                              >
                                {isFree ? 'Switch to Paid' : 'Set Free'}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleGrantDaysToTenant(t, 30)}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-bold cursor-pointer"
                              >
                                +30d
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleGrantDaysToTenant(t, 31)}
                                className="px-2.5 py-1.5 rounded-lg bg-purple-50 hover:bg-purple-100 text-[#522D60] border border-purple-200 text-[11px] font-bold cursor-pointer"
                              >
                                +31d
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  handleGrantTrialToTenant(t, subSettings.trialDays || 3)
                                }
                                className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 text-[11px] font-bold cursor-pointer"
                              >
                                Reset Trial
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
      )}

      {/* ══════════════════════════════════════════════════════════════════════════
          TAB 3: ADMIN SETTINGS & FACE RECOGNITION LOCK (FACE ID ONLY)
         ══════════════════════════════════════════════════════════════════════════ */}
      {activeTab === 'settings' && (
        <div className="space-y-6">
          {/* 1. Face Recognition Lock Configuration Card */}
          <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-card border border-gray-100 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-gray-100 pb-4">
              <div className="flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-2xl bg-[#522D60] text-white flex items-center justify-center shrink-0 shadow-xs">
                  <ScanFace className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base font-extrabold text-gray-900">
                      HisaabFlow Face Recognition Lock
                    </h2>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                        isValidResNet34Face(faceConfig)
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-gray-100 text-gray-600 border-gray-200'
                      }`}
                    >
                      {isValidResNet34Face(faceConfig) ? 'FACE ID ENROLLED' : 'NOT ENROLLED'}
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 mt-1">
                    Uses 68-point facial landmark geometry and ResNet-34 128-float deep neural face recognition. Only your encrypted face vector is saved (no photo is ever stored).
                  </p>
                </div>
              </div>

              {isValidResNet34Face(faceConfig) && (
                <button
                  type="button"
                  onClick={handleLockAdminNow}
                  className="px-4 py-2.5 rounded-xl bg-[#FAF5FC] hover:bg-[#F3E8FA] text-[#522D60] border border-[#522D60]/20 text-xs font-extrabold flex items-center gap-2 self-start sm:self-auto shrink-0 cursor-pointer"
                >
                  <Lock className="w-4 h-4" />
                  <span>Lock Panel Now</span>
                </button>
              )}
            </div>

            {/* Enroll / Test / Remove Face ID Actions */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Left Box: Face Enrollment Status & Buttons */}
              <div className="p-4 rounded-2xl bg-gray-50 border border-gray-200/80 flex flex-col justify-between space-y-4">
                <div className="space-y-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                    Neural Face Signature
                  </span>
                  <p className="text-sm font-extrabold text-gray-900 font-mono truncate">
                    {isValidResNet34Face(faceConfig)
                      ? faceConfig.faceHash
                      : 'No Face ID Enrolled Yet'}
                  </p>
                  <p className="text-xs text-gray-500">
                    {isValidResNet34Face(faceConfig) && faceConfig.faceEnrolledAt
                      ? `Last updated: ${format(
                          parseDateSafe(faceConfig.faceEnrolledAt) || new Date(),
                          'dd MMM yyyy, hh:mm a'
                        )}`
                      : 'Click below to scan 3 frames of your face with the front camera.'}
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setFaceModalOperation('enroll')}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-[#522D60] hover:bg-[#3f224a] text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer whitespace-nowrap"
                  >
                    <ScanFace className="w-4 h-4 shrink-0" />
                    <span>
                      {isValidResNet34Face(faceConfig)
                        ? 'Update Face Recognition'
                        : 'Set Face Recognition'}
                    </span>
                  </button>

                  {isValidResNet34Face(faceConfig) && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setFaceModalOperation('verify')}
                        className="flex-1 sm:flex-initial py-2.5 px-3.5 rounded-xl bg-white hover:bg-gray-100 text-gray-800 border border-gray-200 text-xs font-bold cursor-pointer whitespace-nowrap"
                      >
                        Test Face ID
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          persistFaceSecurityConfig({
                            ...faceConfig,
                            faceEnrolled: false,
                            faceHash: '',
                            faceDescriptor: undefined,
                            faceSamples: undefined,
                          });
                          toast('Face Recognition removed.', 'info');
                        }}
                        title="Remove Face Recognition"
                        className="p-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Right Box: Toggles for Require Face ID on Entry + Voice & Custom Notification Sound */}
              <div className="p-4 rounded-2xl bg-gray-50 border border-gray-200/80 space-y-4">
                {/* Toggle 1: Require Face Lock on Admin Login */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-gray-200/70">
                  <div>
                    <p className="text-xs font-extrabold text-gray-900">
                      Require Face ID on Admin Entry
                    </p>
                    <p className="text-[11px] text-gray-500">
                      Prompts for your face whenever opening the Super Admin portal.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !faceConfig.faceLockEnabled;
                      persistFaceSecurityConfig({
                        ...faceConfig,
                        faceLockEnabled: next,
                      });
                      success(
                        next
                          ? 'Face ID lock enabled for Super Admin entry.'
                          : 'Face ID lock paused.'
                      );
                    }}
                    className={`w-full sm:w-auto px-4 py-2 sm:py-1.5 rounded-xl text-xs font-extrabold border transition-all cursor-pointer shrink-0 ${
                      faceConfig.faceLockEnabled
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-gray-600 border-gray-200'
                    }`}
                  >
                    {faceConfig.faceLockEnabled ? 'Enabled' : 'Disabled'}
                  </button>
                </div>

                {/* Toggle 2: Voice Announcement & Custom Notification Sound */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-extrabold text-gray-900">
                      Voice &amp; Notification Sound
                    </p>
                    <p className="text-[11px] text-gray-500">
                      Plays your custom notification chime and male voice for Access Granted / Access Denied.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        playAdminNotificationSound(true);
                        speakAdminVoice('Access Granted.', true);
                        setFaceVerdictBanner({
                          status: 'granted',
                          title: 'Access Granted',
                          subtitle: 'Voice & notification sound preview.',
                        });
                      }}
                      className="flex-1 sm:flex-initial px-3 py-2 sm:py-1.5 rounded-xl bg-white hover:bg-gray-100 text-[#522D60] border border-gray-200 text-xs font-bold cursor-pointer whitespace-nowrap"
                    >
                      Test Sound
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const next = !faceConfig.voiceAndSoundEnabled;
                        persistFaceSecurityConfig({
                          ...faceConfig,
                          voiceAndSoundEnabled: next,
                        });
                      }}
                      className={`p-2 rounded-xl border transition-colors cursor-pointer shrink-0 ${
                        faceConfig.voiceAndSoundEnabled
                          ? 'bg-[#FAF5FC] text-[#522D60] border-[#522D60]/20'
                          : 'bg-white text-gray-400 border-gray-200'
                      }`}
                    >
                      {faceConfig.voiceAndSoundEnabled ? (
                        <Volume2 className="w-4 h-4" />
                      ) : (
                        <VolumeX className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Fallback 4-Digit PIN */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const cleanPin = fallbackPinDraft.trim();
                if (cleanPin.length < 4) {
                  toast('Please enter at least 4 digits for the fallback PIN.', 'error');
                  return;
                }
                setSavingFaceSettings(true);
                await persistFaceSecurityConfig({
                  ...faceConfig,
                  fallbackPin: cleanPin,
                });
                setSavingFaceSettings(false);
                success('Fallback PIN saved!');
              }}
              className="p-4 rounded-2xl bg-gray-50 border border-gray-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-white border border-gray-200 flex items-center justify-center text-[#522D60] shrink-0">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs font-extrabold text-gray-900">Emergency Fallback PIN</p>
                  <p className="text-[11px] text-gray-500">
                    Used only if your device camera is unavailable.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={8}
                  value={fallbackPinDraft}
                  onChange={(e) => setFallbackPinDraft(e.target.value)}
                  placeholder="0101"
                  className="w-32 px-3 py-2 rounded-xl bg-white border border-gray-200 text-xs font-extrabold text-center tracking-widest text-gray-900 focus:outline-none focus:border-[#522D60]"
                />
                <button
                  type="submit"
                  disabled={savingFaceSettings}
                  className="px-4 py-2 rounded-xl bg-[#522D60] hover:bg-[#3f224a] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {savingFaceSettings ? 'Saving...' : 'Save PIN'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════════
          TAB 4: PLAY STORE FULLSCREEN TWA & SHA-256 VERIFIER
         ══════════════════════════════════════════════════════════════════════════ */}
      {activeTab === 'twa' && (
        <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-card border border-gray-100 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#FAF5FC] border border-[#522D60]/20 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5 text-[#522D60]" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-extrabold text-gray-900">
                    Play Store Fullscreen TWA &amp; Address Bar Removal
                  </h2>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                      twaLiveStatus === 'verified'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : twaLiveStatus === 'checking'
                        ? 'bg-amber-50 text-amber-700 border-amber-200'
                        : 'bg-rose-50 text-rose-700 border-rose-200'
                    }`}
                  >
                    {twaLiveStatus === 'verified'
                      ? 'assetlinks.json Active'
                      : twaLiveStatus === 'checking'
                      ? 'Checking...'
                      : 'Check Route'}
                  </span>
                </div>
                <p className="text-xs text-gray-500 mt-0.5">
                  Ensures Android Chrome hides the top URL address bar and bottom navigation bar when installed from Google Play Store.
                </p>
              </div>
            </div>

            <a
              href="/.well-known/assetlinks.json"
              target="_blank"
              rel="noreferrer"
              className="px-3.5 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-bold flex items-center gap-1.5 self-start sm:self-auto shrink-0"
            >
              <span>Inspect Live assetlinks.json</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200/80 text-xs text-gray-700 space-y-1.5">
            <p className="font-bold text-amber-900">
              Why the Top Address Bar Appears After Installing from Google Play Store:
            </p>
            <p className="text-gray-600 leading-relaxed">
              1. <strong>Service Worker &amp; Vercel Routing (Fixed Automatically):</strong> We updated{' '}
              <code className="px-1.5 py-0.5 rounded bg-white border border-amber-200 text-gray-800">
                sw.js
              </code>{' '}
              and{' '}
              <code className="px-1.5 py-0.5 rounded bg-white border border-amber-200 text-gray-800">
                vercel.json
              </code>{' '}
              so Android&apos;s Digital Asset Links verifier always receives raw JSON at{' '}
              <code className="px-1.5 py-0.5 rounded bg-white border border-amber-200 text-gray-800">
                /.well-known/assetlinks.json
              </code>
              .
            </p>
            <p className="text-gray-600 leading-relaxed">
              2. <strong>Google Play Console App Signing Key:</strong> When you upload an{' '}
              <code className="px-1.5 py-0.5 rounded bg-white border border-amber-200 text-gray-800">
                .aab
              </code>{' '}
              to Google Play, Google Play re-signs your app with its own{' '}
              <strong>App Signing Certificate</strong>. Copy the{' '}
              <strong>SHA-256 certificate fingerprint</strong> from{' '}
              <strong>Google Play Console → Test and release → Setup → App signing</strong> and paste it below if needed.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="space-y-1.5">
              <label className="font-bold text-gray-700 block">Android Package Name</label>
              <input
                type="text"
                value={twaPackageName}
                onChange={(e) => setTwaPackageName(e.target.value)}
                placeholder="com.hisaabflow.pos"
                className="w-full px-3.5 py-2.5 rounded-xl bg-gray-50 border border-gray-200 text-gray-900 font-mono text-xs focus:outline-none focus:border-[#522D60]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-gray-700 block">
                Google Play Console App Signing SHA-256 (Optional)
              </label>
              <input
                type="text"
                value={twaCustomSha256}
                onChange={(e) => setTwaCustomSha256(e.target.value.toUpperCase())}
                placeholder="AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-gray-50 border border-gray-200 text-gray-900 font-mono text-xs focus:outline-none focus:border-[#522D60]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <span className="text-xs text-gray-400">
              Active SHA-256:{' '}
              <strong className="text-gray-700 font-mono">
                5E:08:75:67:F8:C8:5C:AA:0D:B8:00:DC:AC:AA:5A:F7:54:8A:86:97:60:55:E3:43:39:F1:5E:88:34:E4:20:C1
              </strong>
            </span>

            <button
              type="button"
              onClick={() => {
                const defaultFp =
                  '5E:08:75:67:F8:C8:5C:AA:0D:B8:00:DC:AC:AA:5A:F7:54:8A:86:97:60:55:E3:43:39:F1:5E:88:34:E4:20:C1';
                const cleanCustom = twaCustomSha256.trim();
                const fingerprints =
                  cleanCustom && cleanCustom !== defaultFp
                    ? [defaultFp, cleanCustom]
                    : [defaultFp];
                const jsonPayload = JSON.stringify(
                  [
                    {
                      relation: [
                        'delegate_permission/common.handle_all_urls',
                        'delegate_permission/common.get_login_creds',
                      ],
                      target: {
                        namespace: 'android_app',
                        package_name: twaPackageName.trim() || 'com.hisaabflow.pos',
                        sha256_cert_fingerprints: fingerprints,
                      },
                    },
                  ],
                  null,
                  2
                );
                navigator.clipboard.writeText(jsonPayload);
                setTwaCopiedJson(true);
                success('Updated assetlinks.json copied to clipboard!');
                setTimeout(() => setTwaCopiedJson(false), 3000);
              }}
              className="px-4 py-2.5 rounded-xl bg-[#522D60] hover:bg-[#3f224a] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              {twaCopiedJson ? (
                <Check className="w-4 h-4" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
              <span>
                {twaCopiedJson ? 'Copied assetlinks.json' : 'Copy Updated assetlinks.json'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* ── CLEAN POS CONFIRMATION MODAL (FOR DELETE / SUSPEND / ACTIVATE / DISCONNECT DRIVE) ── */}
      {confirmActionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white border border-gray-100 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                    confirmActionModal.mode === 'delete'
                      ? 'bg-rose-50 text-rose-600'
                      : confirmActionModal.mode === 'suspend'
                      ? 'bg-amber-50 text-amber-600'
                      : 'bg-emerald-50 text-emerald-600'
                  }`}
                >
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-extrabold text-gray-900">
                  {confirmActionModal.mode === 'delete'
                    ? 'Delete Client Shop Account'
                    : confirmActionModal.mode === 'suspend'
                    ? 'Suspend Client Shop'
                    : confirmActionModal.mode === 'activate'
                    ? 'Activate Client Shop'
                    : 'Disconnect Google Drive'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => !isExecutingAction && setConfirmActionModal(null)}
                className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {confirmActionModal.tenant ? (
              <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200/80 space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-gray-500">Shop Name:</span>
                  <span className="font-bold text-gray-900">
                    {confirmActionModal.tenant.shopName}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-gray-500">Owner Email:</span>
                  <span className="font-semibold text-gray-700 truncate max-w-[220px]">
                    {confirmActionModal.tenant.ownerEmail}
                  </span>
                </div>
                <div className="flex items-center justify-between tabular-nums">
                  <span className="text-gray-500">Data Stored:</span>
                  <span className="font-bold text-[#522D60]">
                    {formatDataSize(confirmActionModal.tenant.bytesUsed)} (
                    {confirmActionModal.tenant.recordsCount} records)
                  </span>
                </div>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200/80 text-xs text-gray-700">
                Disconnect <strong className="text-gray-900">{driveEmail}</strong> Master Google Drive backup bridge?
              </div>
            )}

            <p className="text-xs text-gray-500 leading-relaxed">
              {confirmActionModal.mode === 'delete'
                ? 'This will permanently delete this client shop account and all of its cloud records. This action cannot be undone.'
                : confirmActionModal.mode === 'suspend'
                ? 'Suspending this shop will temporarily lock its POS access until you activate it again.'
                : confirmActionModal.mode === 'activate'
                ? 'Reactivating this shop will immediately restore its POS access.'
                : 'You can reconnect your Master Google Drive backup bridge at any time.'}
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
              <button
                type="button"
                disabled={isExecutingAction}
                onClick={() => setConfirmActionModal(null)}
                className="px-4 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isExecutingAction}
                onClick={executeConfirmedAction}
                className={`px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer transition-all disabled:opacity-50 ${
                  confirmActionModal.mode === 'delete'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : confirmActionModal.mode === 'suspend'
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-[#522D60] hover:bg-[#3f224a]'
                }`}
              >
                {isExecutingAction
                  ? 'Processing...'
                  : confirmActionModal.mode === 'delete'
                  ? 'Yes, Delete Shop'
                  : confirmActionModal.mode === 'suspend'
                  ? 'Yes, Suspend Shop'
                  : confirmActionModal.mode === 'activate'
                  ? 'Yes, Activate Shop'
                  : 'Disconnect Drive'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: VERIFY PAYMENT PROOF SCREENSHOT ── */}
      {selectedRequestModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="w-full max-w-2xl rounded-2xl bg-white border border-gray-100 p-5 sm:p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-sm font-extrabold text-gray-900">
                Subscription Payment Proof — {selectedRequestModal.shopName}
              </h3>
              <button
                type="button"
                onClick={() => !processingRequestId && setSelectedRequestModal(null)}
                className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-gray-50 border border-gray-200/80 text-xs">
              <div className="space-y-1">
                <p className="text-gray-500">
                  Shop: <strong className="text-gray-900">{selectedRequestModal.shopName}</strong>
                </p>
                <p className="text-gray-500">
                  Email: <strong className="text-gray-900">{selectedRequestModal.ownerEmail}</strong>
                </p>
                <p className="text-gray-500">
                  Method:{' '}
                  <strong className="text-[#522D60]">{selectedRequestModal.paymentMethod}</strong>
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-gray-500">
                  Amount:{' '}
                  <strong className="text-emerald-700 tabular-nums">
                    Rs. {(selectedRequestModal.amountPkr || 1999).toLocaleString('en-PK')}
                  </strong>
                </p>
                <p className="text-gray-500">
                  Sender:{' '}
                  <strong className="text-gray-900">
                    {selectedRequestModal.senderAccountName} ({selectedRequestModal.senderAccountNumber})
                  </strong>
                </p>
                <p className="text-gray-500">
                  TID (Last 6):{' '}
                  <span className="px-2 py-0.5 rounded bg-purple-50 text-[#522D60] border border-purple-200 font-bold tabular-nums">
                    #{selectedRequestModal.transactionIdLast6}
                  </span>
                </p>
              </div>
            </div>

            <div className="bg-gray-50 rounded-xl p-3 flex items-center justify-center max-h-[400px] overflow-auto border border-gray-200/80">
              {selectedRequestModal.screenshotDataUrl ? (
                <img
                  src={selectedRequestModal.screenshotDataUrl}
                  alt="Payment Proof Screenshot"
                  className="max-h-[370px] w-auto rounded-lg object-contain"
                />
              ) : (
                <p className="text-gray-400 py-12 text-xs">No screenshot attached</p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setSelectedRequestModal(null)}
                className="px-4 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold cursor-pointer"
              >
                Close
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={processingRequestId === selectedRequestModal.id}
                  onClick={() => handleRejectRequest(selectedRequestModal)}
                  className="px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  Reject
                </button>
                <button
                  type="button"
                  disabled={processingRequestId === selectedRequestModal.id}
                  onClick={() => handleApproveRequest(selectedRequestModal, 30)}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  Approve 30 Days
                </button>
                <button
                  type="button"
                  disabled={processingRequestId === selectedRequestModal.id}
                  onClick={() => handleApproveRequest(selectedRequestModal, 31)}
                  className="px-4 py-2 rounded-xl bg-[#522D60] hover:bg-[#3f224a] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  Approve 31 Days
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: PERMANENT MASTER GOOGLE DRIVE BRIDGE ── */}
      {showDriveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="w-full max-w-2xl rounded-2xl bg-white border border-gray-100 p-5 sm:p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-sm font-extrabold text-gray-900">
                Master Google Drive Backup Configuration
              </h3>
              <button
                type="button"
                onClick={() => setShowDriveModal(false)}
                className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div
              className={`p-4 rounded-xl border flex items-center justify-between gap-3 ${
                driveStatus === 'connected'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-gray-50 border-gray-200 text-gray-700'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <Cloud className="w-5 h-5 shrink-0" />
                <div className="min-w-0">
                  <p className="font-bold">
                    {driveStatus === 'connected'
                      ? 'Permanent Google Drive Bridge Active'
                      : 'Google Drive Bridge Not Connected'}
                  </p>
                  <p className="text-[11px] opacity-80 truncate">
                    Target Account: <strong>{driveEmail}</strong>
                  </p>
                </div>
              </div>

              {hasMasterDrive && (
                <button
                  type="button"
                  onClick={() => {
                    setShowDriveModal(false);
                    setConfirmActionModal({ mode: 'disconnect_drive' });
                  }}
                  className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold cursor-pointer shrink-0"
                >
                  Disconnect
                </button>
              )}
            </div>

            <form
              onSubmit={handleSavePermanentWebhook}
              className="p-4 bg-gray-50 border border-gray-200/80 rounded-xl space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-gray-900 flex items-center gap-1.5">
                  <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                  Permanent Apps Script Webhook (Never Expires)
                </span>
                <a
                  href="https://script.google.com/home/start"
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] font-bold text-[#522D60] hover:underline flex items-center gap-1 shrink-0"
                >
                  <span>Open script.google.com</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              <div className="p-3.5 bg-white rounded-xl border border-gray-200 space-y-2 text-[11px] text-gray-600">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-gray-800">Quick 60-Second Setup:</span>
                  <button
                    type="button"
                    onClick={handleCopyDriveScript}
                    className="px-3 py-1 rounded-lg bg-[#FAF5FC] hover:bg-[#F3E8FA] text-[#522D60] border border-[#522D60]/20 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    {copiedScript ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedScript ? 'Script Copied!' : '1. Copy Apps Script'}</span>
                  </button>
                </div>
                <ol className="list-decimal list-inside space-y-1">
                  <li>
                    Copy the script above and open <strong>script.google.com</strong>.
                  </li>
                  <li>
                    Create a New Project, paste the script, and click{' '}
                    <strong>Deploy ➔ New deployment (Web app)</strong>.
                  </li>
                  <li>
                    Set <em>Execute as: Me</em> and <em>Who has access: Anyone</em>, then paste the Web App URL below:
                  </li>
                </ol>
              </div>

              <div className="space-y-1.5">
                <label className="block font-bold text-gray-700 text-[11px]">
                  Google Apps Script Web App URL
                </label>
                <input
                  type="url"
                  placeholder="https://script.google.com/macros/s/.../exec"
                  value={webhookUrlInput}
                  onChange={(e) => setWebhookUrlInput(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-gray-200 font-mono text-[11px] bg-white text-gray-900 focus:outline-none focus:border-[#522D60]"
                />
              </div>

              <button
                type="submit"
                disabled={savingWebhook || !webhookUrlInput.trim()}
                className="w-full py-2.5 rounded-xl bg-[#522D60] hover:bg-[#3f224a] text-white font-bold text-xs cursor-pointer disabled:opacity-50"
              >
                {savingWebhook ? 'Saving...' : 'Save Permanent Google Drive Bridge'}
              </button>
            </form>

            <div className="p-3.5 bg-gray-50 border border-gray-200/80 rounded-xl flex items-center justify-between gap-3">
              <span className="text-[11px] text-gray-500">
                Or authorize directly via Google OAuth session:
              </span>
              <button
                type="button"
                onClick={handleConnectMasterDrive}
                disabled={connectingDrive}
                className="px-4 py-2 rounded-xl bg-white hover:bg-gray-100 text-gray-800 border border-gray-200 font-bold text-xs cursor-pointer shrink-0 disabled:opacity-50"
              >
                {connectingDrive ? 'Connecting...' : 'Connect with Google OAuth'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── HISAABFLOW BRANDED FACE RECOGNITION CAMERA MODAL (ENROLL / VERIFY) ── */}
      <FaceRecognitionScannerModal
        isOpen={faceModalOperation !== null}
        operation={faceModalOperation || 'enroll'}
        config={faceConfig}
        onClose={() => setFaceModalOperation(null)}
        onEnrollSuccess={(payload) => {
          setFaceModalOperation(null);
          persistFaceSecurityConfig({
            ...faceConfig,
            faceEnrolled: true,
            faceHash: payload.hash,
            faceEnrolledAt: new Date().toISOString(),
            faceDescriptor: payload.faceDescriptor,
            faceSamples: payload.faceSamples,
          });
          sessionStorage.setItem('hf_superadmin_face_unlocked', 'true');
          setFaceVerdictBanner({
            status: 'granted',
            title: 'Access Granted',
            subtitle: 'Face ID enrolled & encrypted successfully.',
          });
          success('Face Recognition enrolled! Click "Lock Face ID" anytime to test.');
        }}
        onVerifyResult={(verdict) => {
          setFaceModalOperation(null);
          setFaceVerdictBanner(verdict);
        }}
      />
    </div>
  );
}
