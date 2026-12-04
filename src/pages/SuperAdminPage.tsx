import React, { useState, useEffect } from 'react';
import { collection, getDocs, doc, setDoc, deleteDoc, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { supabaseAdmin } from '../lib/supabase';
import { purgeAllShopDataForAccount, broadcastAccountTermination } from '../lib/supabaseDb';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { 
  ShieldCheck, Users, Search, RefreshCw, UserPlus, Mail, Store, CheckCircle, AlertTriangle, Trash2,
  Cloud, Database, Copy, Check, ExternalLink, Key, CheckCircle2, XCircle, HardDrive,
  CreditCard, Clock, Eye, Sparkles, Building2, Smartphone, Gift, Lock
} from 'lucide-react';
import { format } from 'date-fns';
import { parseDateSafe } from '../utils/dateUtils';
import { useToast } from '../contexts/ToastContext';
import { useConfirm } from '../contexts/ConfirmContext';
import { SUPABASE_SQL_SCHEMA } from '../lib/supabase';
import { 
  getMasterDriveConfig,
  saveMasterDriveToken, 
  saveMasterDriveWebhookUrl,
  removeMasterDriveToken, 
  verifyDriveToken, 
  getGoogleDriveAccessToken,
  PERMANENT_DRIVE_APPS_SCRIPT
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
  if (!bytes || bytes <= 0) return '0 KB';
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
  const { confirm } = useConfirm();

  const isMasterAdmin = 
    (user?.email || '').toLowerCase() === 'threadsandtailsshop@gmail.com' ||
    (user?.email || '').toLowerCase() === 'admin@hisaabflow.com' ||
    Boolean(localStorage.getItem('master_admin_session'));

  const [tenants, setTenants] = useState<ShopTenant[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  
  // Modal for registering a new client shop
  const [showAddModal, setShowAddModal] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newShopName, setNewShopName] = useState('');
  const [newOwnerName, setNewOwnerName] = useState('');
  const [newJoinDate, setNewJoinDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [submittingAdd, setSubmittingAdd] = useState(false);

  // Modal for deleting a client shop account
  const [tenantToDelete, setTenantToDelete] = useState<ShopTenant | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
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

  // Supabase PostgreSQL Schema & Database Storage (500 MB Free Tier) state
  const [copiedSql, setCopiedSql] = useState(false);
  const [syncingSql, setSyncingSql] = useState(false);
  const [totalDbBytes, setTotalDbBytes] = useState(0);
  const [totalDbRecords, setTotalDbRecords] = useState(0);

  // Manage Subscriptions state
  const [activeTab, setActiveTab] = useState<'accounts' | 'subscriptions'>('accounts');
  const [subSettings, setSubSettings] = useState<SubscriptionSettings>(DEFAULT_SUBSCRIPTION_SETTINGS);
  const [savingSubSettings, setSavingSubSettings] = useState(false);
  const [subRequests, setSubRequests] = useState<SubscriptionRequest[]>([]);
  const [requestFilter, setRequestFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [selectedRequestModal, setSelectedRequestModal] = useState<SubscriptionRequest | null>(null);
  const [processingRequestId, setProcessingRequestId] = useState<string | null>(null);
  const [togglingSubTenantId, setTogglingSubTenantId] = useState<string | null>(null);

  useEffect(() => {
    setDriveStatus('checking');
    getMasterDriveConfig().then(config => {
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

  const handleDisconnectDrive = async () => {
    const isConfirmed = await confirm({
      title: 'Disconnect Master Google Drive',
      message: 'Are you sure you want to disconnect Master Google Drive? Client shops will continue to sync to Master Cloud Storage.',
      confirmText: 'Disconnect Drive',
      cancelText: 'Cancel',
      type: 'warning',
    });
    if (isConfirmed) {
      await removeMasterDriveToken();
      setHasMasterDrive(false);
      setDriveStatus('disconnected');
      setWebhookUrlInput('');
      success('Master Google Drive disconnected.');
    }
  };

  const handleCopySql = () => {
    navigator.clipboard.writeText(SUPABASE_SQL_SCHEMA);
    setCopiedSql(true);
    success('Supabase SQL Schema copied! Paste it in Supabase Dashboard -> SQL Editor and click Run.');
    setTimeout(() => setCopiedSql(false), 3000);
  };

  const handleSyncStorageToSql = async () => {
    setSyncingSql(true);
    try {
      toast('Syncing existing shop data to Supabase PostgreSQL tables...', 'info');
      const collections = ['users', 'shops', 'mobiles', 'sales', 'bills', 'expenses', 'khata', 'khataTransactions'];
      let syncedCols = 0;
      for (const col of collections) {
        const snap = await getDocs(collection(db, col));
        if (!snap.empty) {
          const rows = snap.docs.map(d => {
            const data = d.data();
            return {
              id: d.id,
              shop_id: data.shopId || null,
              user_id: data.userId || null,
              user_email: data.userEmail || data.ownerEmail || null,
              data,
              updated_at: new Date().toISOString(),
            };
          });
          const { error: pgErr } = await supabaseAdmin.from(col).upsert(rows, { onConflict: 'id' });
          if (!pgErr) syncedCols++;
        }
      }
      if (syncedCols > 0) {
        success(`Synced data into ${syncedCols} PostgreSQL tables in Supabase Table Editor!`);
      } else {
        toast('PostgreSQL tables not found in schema yet. Please run the SQL schema in SQL Editor first.', 'info');
      }
    } catch (err: any) {
      toast('Sync completed with notices.', 'info');
    } finally {
      setSyncingSql(false);
    }
  };

  useEffect(() => {
    if (!isMasterAdmin) {
      navigate('/dashboard');
      return;
    }
    fetchTenants();

    // Real-time listeners on core collections so tenant accounts & database storage usage update live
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

    // Real-time listener on subscription settings (system/subscription_settings)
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

    // Real-time listener on subscriptionRequests collection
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

    return () => {
      unsubs.forEach((u) => u());
      unsubSubSettings();
      unsubSubRequests();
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

      // 1. Ensure every Supabase Auth user has a corresponding `users` and `shops` entry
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

      // 2. If a user was deleted in Supabase Authentication Console, remove stale non-admin-registered records AND all their shop data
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

      // 3. Build deduplicated list by email, always keeping the active Supabase Auth UID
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
          : (shopData.shopName || userData.shopName || userData.name || 'Mobile Shop');
        const resolvedOwnerName = isMaster
          ? 'Super Admin (Owner)'
          : (userData.name || shopData.ownerName || 'Shop Owner');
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
          status: (userData.status === 'suspended' || shopData.status === 'suspended') ? 'suspended' : 'active',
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

      // 4. Calculate real-time database storage (bytes & record count) per email and across entire database
      const encoder = new TextEncoder();
      const ROW_OVERHEAD_BYTES = 180; // PostgreSQL heap tuple + index entry overhead per document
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

        const docEmail = String(
          docData.userEmail || docData.ownerEmail || docData.email || ''
        )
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

      // Background auto-sync for any account with autoBackupEnabled whose data changed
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

  const handleToggleStatus = async (tenant: ShopTenant) => {
    const newStatus = tenant.status === 'active' ? 'suspended' : 'active';
    try {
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
      success(`Updated status of ${tenant.shopName} to ${newStatus}.`);
    } catch (e) {
      toast('Failed to update shop status', 'error');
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
      setTenants((prev) =>
        prev.map((t) => (t.id === tenant.id ? { ...t, autoBackupEnabled: true } : t))
      );

      success(`${res.fileName} saved to Drive! Auto-backup is now active for ${tenant.shopName}.`);
    } catch (err: any) {
      toast(err.message || 'Backup failed', 'error');
    } finally {
      setBackingUpId(null);
    }
  };

  const handleDeleteTenant = async () => {
    if (!tenantToDelete) return;
    setIsDeleting(true);
    try {
      const targetEmail = tenantToDelete.ownerEmail.toLowerCase().trim();
      const targetId = tenantToDelete.id;
      const targetUid = tenantToDelete.ownerUid;

      // 1. Delete from Supabase Authentication if present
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
      } catch (e) {
        // ignore if already deleted from Auth
      }

      // 2. Purge all shop data (mobiles, sales, bills, khata, khataTransactions, expenses, backups, storage files)
      await purgeAllShopDataForAccount(targetEmail, targetUid).catch(() => {});

      // 3. Delete primary documents by ID in Supabase DB
      await deleteDoc(doc(db, 'users', targetId)).catch(() => {});
      await deleteDoc(doc(db, 'shops', targetId)).catch(() => {});

      // 4. Also delete any other documents matching this email in users and shops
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
      success(`Removed ${tenantToDelete.shopName} (${targetEmail}) and all associated shop data.`);
      setTenantToDelete(null);
    } catch (err) {
      toast('Failed to delete account', 'error');
    } finally {
      setIsDeleting(false);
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
      await setDoc(doc(db, 'users', tenantDocId), {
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
      }, { merge: true });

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
        prev.map((t) =>
          t.id === tenant.id ? { ...t, subscriptionStatus: nextStatus } : t
        )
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

  const [togglingGlobalSubGate, setTogglingGlobalSubGate] = useState(false);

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

  if (!isMasterAdmin) return null;

  return (
    <div className="space-y-5 sm:space-y-6 max-w-7xl mx-auto pb-16">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-gray-100">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="p-2 rounded-xl bg-[#FAF5FC] text-[#522D60] border border-[#522D60]/20 shrink-0">
            <ShieldCheck className="w-5 h-5 text-[#522D60]" />
          </span>
          <h1 className="text-xl sm:text-2xl font-black text-gray-900 tracking-tight truncate">
            HisaabFlow Admin
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            onClick={() => fetchTenants(false)}
            variant="secondary"
            disabled={refreshing}
            className="text-xs font-bold min-h-[40px]"
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </Button>

          <Button
            onClick={() => setShowAddModal(true)}
            className="bg-[#522D60] hover:bg-[#42244E] text-white text-xs font-bold min-h-[40px]"
          >
            <UserPlus className="w-3.5 h-3.5 mr-1.5" />
            Register Client Shop
          </Button>
        </div>
      </div>

      {/* Section Navigation Tabs */}
      <div className="grid grid-cols-1 sm:inline-flex sm:flex-wrap items-center gap-2 bg-white p-1.5 rounded-2xl border border-gray-200/80 shadow-xs w-full sm:w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('accounts')}
          className={`inline-flex items-center justify-center sm:justify-start gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer min-h-[44px] ${
            activeTab === 'accounts'
              ? 'bg-[#522D60] text-white shadow-sm'
              : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
          }`}
        >
          <Users className="w-4 h-4 shrink-0" />
          <span className="truncate">Client Accounts ({totalClients})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('subscriptions')}
          className={`inline-flex items-center justify-center sm:justify-start gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer min-h-[44px] ${
            activeTab === 'subscriptions'
              ? 'bg-[#522D60] text-white shadow-sm'
              : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
          }`}
        >
          <CreditCard className="w-4 h-4 shrink-0" />
          <span className="truncate">Manage Subscriptions</span>
          {pendingRequestsCount > 0 && (
            <span
              className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold tabular-nums shrink-0 ${
                activeTab === 'subscriptions'
                  ? 'bg-white text-[#522D60]'
                  : 'bg-[#FAF5FC] text-[#522D60] border border-[#522D60]/20'
              }`}
            >
              {pendingRequestsCount} Pending
            </span>
          )}
        </button>
      </div>

      {activeTab === 'subscriptions' ? (
        <div className="space-y-5 sm:space-y-6">
          {/* ── MASTER SUPER TOGGLE: GLOBAL SUBSCRIPTION GATE ON / OFF ── */}
          <div
            className={`rounded-2xl border p-4 sm:p-5 shadow-card transition-all ${
              subSettings.subscriptionSystemEnabled !== false
                ? 'bg-white border-[#522D60]/30'
                : 'bg-emerald-50/70 border-emerald-200'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                <div
                  className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border ${
                    subSettings.subscriptionSystemEnabled !== false
                      ? 'bg-[#FAF5FC] text-[#522D60] border-[#522D60]/20'
                      : 'bg-emerald-100 text-emerald-700 border-emerald-200'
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
                    <h2 className="text-sm sm:text-base font-extrabold text-gray-900">
                      Super Subscription Page Toggle
                    </h2>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-extrabold border ${
                        subSettings.subscriptionSystemEnabled !== false
                          ? 'bg-[#FAF5FC] text-[#522D60] border-[#522D60]/25'
                          : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                      }`}
                    >
                      {subSettings.subscriptionSystemEnabled !== false
                        ? '● ON — Subscription Page Shown'
                        : '○ OFF — Direct Free Entry for All Users'}
                    </span>
                  </div>
                  <p className="text-xs text-gray-600 mt-1 leading-relaxed">
                    {subSettings.subscriptionSystemEnabled !== false
                      ? 'When ON: Client shops must have an active Free Trial or Paid Monthly Plan (or individual Free status) to enter; otherwise the Subscription Page is shown.'
                      : 'When OFF: The Subscription Page is completely hidden across the entire app, and every user enters their dashboard directly after login.'}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-gray-100 shrink-0">
                <span className="text-xs font-bold text-gray-700">
                  {subSettings.subscriptionSystemEnabled !== false
                    ? 'Subscription Gate Active'
                    : 'Subscription Gate Disabled'}
                </span>
                <button
                  type="button"
                  disabled={togglingGlobalSubGate}
                  onClick={handleToggleGlobalSubscriptionSystem}
                  className={`relative inline-flex h-7 w-13 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none disabled:opacity-50 ${
                    subSettings.subscriptionSystemEnabled !== false
                      ? 'bg-[#522D60]'
                      : 'bg-gray-300'
                  }`}
                  role="switch"
                  aria-checked={subSettings.subscriptionSystemEnabled !== false}
                  title={
                    subSettings.subscriptionSystemEnabled !== false
                      ? 'Turn OFF Subscription Page (Allow all users direct entry)'
                      : 'Turn ON Subscription Page'
                  }
                >
                  <span
                    className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                      subSettings.subscriptionSystemEnabled !== false
                        ? 'translate-x-6'
                        : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>

          {/* Subscription KPI Summary Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-100 shadow-card flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-[#FAF5FC] text-[#522D60] border border-[#522D60]/20 flex items-center justify-center shrink-0">
                <CreditCard className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-gray-400 truncate">Monthly Price</p>
                <p
                  className="text-lg sm:text-2xl font-black text-gray-900 tabular-nums truncate"
                  style={{ fontFamily: 'Sora, sans-serif' }}
                >
                  PKR {(subSettings.monthlyPricePkr || 1999).toLocaleString('en-PK')}
                </p>
              </div>
            </div>

            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-100 shadow-card flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-[#FAF5FC] text-[#522D60] border border-[#522D60]/20 flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-gray-400 truncate">HisaabFlow Trial Days</p>
                <p
                  className="text-lg sm:text-2xl font-black text-gray-900 tabular-nums truncate"
                  style={{ fontFamily: 'Sora, sans-serif' }}
                >
                  {subSettings.trialDays || 3} {(subSettings.trialDays || 3) === 1 ? 'Day' : 'Days'}
                </p>
              </div>
            </div>

            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-100 shadow-card flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-gray-400 truncate">Active & Trial Shops</p>
                <p
                  className="text-lg sm:text-2xl font-black text-gray-900 tabular-nums truncate"
                  style={{ fontFamily: 'Sora, sans-serif' }}
                >
                  {
                    tenants.filter((t) => {
                      const ev = evaluateSubscriptionAccess(t, false);
                      return ev.effectiveStatus === 'active' || ev.effectiveStatus === 'trial';
                    }).length
                  }
                </p>
              </div>
            </div>

            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-100 shadow-card flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-[#FAF5FC] text-[#522D60] border border-[#522D60]/20 flex items-center justify-center shrink-0">
                <Gift className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-gray-400 truncate">Free Shops</p>
                <p
                  className="text-lg sm:text-2xl font-black text-gray-900 tabular-nums truncate"
                  style={{ fontFamily: 'Sora, sans-serif' }}
                >
                  {tenants.filter((t) => t.subscriptionStatus === 'free').length}
                </p>
              </div>
            </div>
          </div>

          {/* 1. Pricing, Free Trial Days & Payment Accounts */}
          <form
            onSubmit={handleSaveSubscriptionSettings}
            className="bg-white rounded-2xl shadow-card border border-gray-100 p-4 sm:p-6 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-gray-100">
              <h2 className="text-sm sm:text-base font-bold text-gray-900 flex items-center gap-2 min-w-0">
                <CreditCard className="w-4 h-4 text-[#522D60] shrink-0" />
                <span className="break-words">Pricing, Trial Days & Payment Accounts</span>
              </h2>

              <Button
                type="submit"
                disabled={savingSubSettings}
                isLoading={savingSubSettings}
                className="bg-[#522D60] hover:bg-[#42244E] text-white text-xs font-bold shrink-0 min-h-[42px] w-full sm:w-auto justify-center"
              >
                <Check className="w-3.5 h-3.5 mr-1.5" />
                Save Changes
              </Button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3.5 sm:gap-4">
              {/* Monthly Price */}
              <div className="p-4 rounded-2xl bg-[#FAF5FC] border border-[#522D60]/20 flex flex-col justify-between space-y-2.5 min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#522D60]">
                  <CreditCard className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Monthly Plan Price</span>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                    Amount (PKR / Month)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-500">
                      PKR
                    </span>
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
                      className="w-full min-h-[42px] pl-11 pr-3 py-2 rounded-xl border border-[#522D60]/30 bg-white text-base font-black text-gray-900 tabular-nums focus:outline-none focus:border-[#522D60]"
                      style={{ fontFamily: 'Sora, sans-serif' }}
                    />
                  </div>
                </div>
              </div>

              {/* Set HisaabFlow Trial Days */}
              <div className="p-4 rounded-2xl bg-[#FAF5FC] border border-[#522D60]/20 flex flex-col justify-between space-y-2.5 min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#522D60]">
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Set HisaabFlow Trial Days</span>
                </div>
                <div className="space-y-2">
                  <label className="block text-[11px] font-semibold text-gray-600">
                    Free Trial Duration (Days)
                  </label>
                  <div className="relative">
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
                      className="w-full min-h-[42px] pl-3.5 pr-14 py-2 rounded-xl border border-[#522D60]/30 bg-white text-base font-black text-gray-900 tabular-nums focus:outline-none focus:border-[#522D60]"
                      style={{ fontFamily: 'Sora, sans-serif' }}
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-[#522D60]">
                      {(Number(subSettings.trialDays) || 3) === 1 ? 'Day' : 'Days'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {[2, 3, 5, 7, 14].map((presetDays) => {
                      const isCurrent = Number(subSettings.trialDays) === presetDays;
                      return (
                        <button
                          key={presetDays}
                          type="button"
                          onClick={() =>
                            setSubSettings((prev) => ({
                              ...prev,
                              trialDays: presetDays,
                            }))
                          }
                          className={`px-2 py-1 rounded-lg text-[11px] font-bold tabular-nums transition-colors cursor-pointer ${
                            isCurrent
                              ? 'bg-[#522D60] text-white'
                              : 'bg-white text-[#522D60] border border-[#522D60]/25 hover:bg-purple-100/60'
                          }`}
                        >
                          {presetDays}d
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Easypaisa */}
              <div className="p-4 rounded-2xl bg-gray-50 border border-gray-200/80 space-y-2.5 min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#522D60]">
                  <Smartphone className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Easypaisa</span>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                    Account Title
                  </label>
                  <input
                    type="text"
                    value={subSettings.easypaisaTitle}
                    onChange={(e) =>
                      setSubSettings((prev) => ({ ...prev, easypaisaTitle: e.target.value }))
                    }
                    placeholder="Account Title"
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-xs text-gray-900 focus:outline-none focus:border-[#522D60]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                    Mobile Number
                  </label>
                  <input
                    type="text"
                    value={subSettings.easypaisaNumber}
                    onChange={(e) =>
                      setSubSettings((prev) => ({ ...prev, easypaisaNumber: e.target.value }))
                    }
                    placeholder="03XX-XXXXXXX"
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-mono font-bold text-gray-900 tabular-nums focus:outline-none focus:border-[#522D60]"
                  />
                </div>
              </div>

              {/* JazzCash */}
              <div className="p-4 rounded-2xl bg-gray-50 border border-gray-200/80 space-y-2.5 min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#522D60]">
                  <Smartphone className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">JazzCash</span>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                    Account Title
                  </label>
                  <input
                    type="text"
                    value={subSettings.jazzcashTitle}
                    onChange={(e) =>
                      setSubSettings((prev) => ({ ...prev, jazzcashTitle: e.target.value }))
                    }
                    placeholder="Account Title"
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-xs text-gray-900 focus:outline-none focus:border-[#522D60]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                    Mobile Number
                  </label>
                  <input
                    type="text"
                    value={subSettings.jazzcashNumber}
                    onChange={(e) =>
                      setSubSettings((prev) => ({ ...prev, jazzcashNumber: e.target.value }))
                    }
                    placeholder="03XX-XXXXXXX"
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-mono font-bold text-gray-900 tabular-nums focus:outline-none focus:border-[#522D60]"
                  />
                </div>
              </div>

              {/* Bank Transfer */}
              <div className="p-4 rounded-2xl bg-gray-50 border border-gray-200/80 space-y-2 md:col-span-2 xl:col-span-1 min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#522D60]">
                  <Building2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Bank Transfer</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                      Bank Name
                    </label>
                    <input
                      type="text"
                      value={subSettings.bankName}
                      onChange={(e) =>
                        setSubSettings((prev) => ({ ...prev, bankName: e.target.value }))
                      }
                      placeholder="Bank Name"
                      className="w-full min-h-[40px] px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-xs text-gray-900 focus:outline-none focus:border-[#522D60]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                      Account Title
                    </label>
                    <input
                      type="text"
                      value={subSettings.bankAccountTitle}
                      onChange={(e) =>
                        setSubSettings((prev) => ({ ...prev, bankAccountTitle: e.target.value }))
                      }
                      placeholder="Title"
                      className="w-full min-h-[40px] px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-xs text-gray-900 focus:outline-none focus:border-[#522D60]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                    Account Number / IBAN
                  </label>
                  <input
                    type="text"
                    value={subSettings.bankAccountNumber}
                    onChange={(e) =>
                      setSubSettings((prev) => ({ ...prev, bankAccountNumber: e.target.value }))
                    }
                    placeholder="Account / IBAN"
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-mono font-bold text-gray-900 tabular-nums focus:outline-none focus:border-[#522D60]"
                  />
                </div>
              </div>
            </div>
          </form>

          {/* 2. Payment Approvals */}
          <div className="bg-white rounded-2xl shadow-card border border-gray-100 overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-sm sm:text-base font-bold text-gray-900">
                Payment Approvals
              </h2>

              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 bg-gray-100 p-1 rounded-xl w-full sm:w-auto">
                {(
                  [
                    { id: 'pending', label: `Pending (${pendingRequestsCount})` },
                    { id: 'approved', label: 'Approved' },
                    { id: 'rejected', label: 'Rejected' },
                    { id: 'all', label: 'All' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setRequestFilter(tab.id)}
                    className={`px-3 py-2 sm:py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer min-h-[38px] text-center truncate ${
                      requestFilter === tab.id
                        ? 'bg-white text-[#522D60] shadow-xs'
                        : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Mobile Stacked Cards for Payment Approvals */}
            <div className="md:hidden divide-y divide-gray-100">
              {filteredSubRequests.length === 0 ? (
                <div className="px-4 py-10 text-center text-xs text-gray-400">
                  No {requestFilter === 'all' ? '' : requestFilter} payment requests.
                </div>
              ) : (
                filteredSubRequests.map((req) => {
                  const submittedDate = parseDateSafe(req.submittedAt) || new Date();
                  const isProcessing = processingRequestId === req.id;

                  return (
                    <div key={req.id} className="p-4 space-y-3 text-xs">
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="min-w-0">
                          <p className="font-bold text-gray-900 text-sm break-words">{req.shopName}</p>
                          <p className="text-[11px] text-gray-500 font-mono break-all mt-0.5">
                            {req.ownerEmail}
                          </p>
                        </div>
                        <div className="shrink-0">
                          {req.status === 'pending' && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold bg-[#FAF5FC] text-[#522D60] border border-[#522D60]/20">
                              <Clock className="w-3 h-3 text-[#522D60]" />
                              Pending
                            </span>
                          )}
                          {req.status === 'approved' && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <CheckCircle className="w-3 h-3 text-emerald-600" />
                              Approved ({req.grantedDays || 30}d)
                            </span>
                          )}
                          {req.status === 'rejected' && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                              <XCircle className="w-3 h-3 text-rose-600" />
                              Rejected
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 p-3 rounded-xl bg-gray-50 border border-gray-200/70">
                        <div className="min-w-0">
                          <span className="text-[11px] text-gray-500 block">Amount & Method</span>
                          <span
                            className="font-black text-gray-900 tabular-nums block mt-0.5"
                            style={{ fontFamily: 'Sora, sans-serif' }}
                          >
                            PKR {(req.amountPkr || 1999).toLocaleString('en-PK')}
                          </span>
                          <span className="text-[11px] font-semibold text-[#522D60]">
                            {req.paymentMethod}
                          </span>
                        </div>

                        <div className="min-w-0">
                          <span className="text-[11px] text-gray-500 block">TID (Last 6 Digits)</span>
                          <span className="inline-block mt-1 px-2 py-0.5 rounded-md bg-[#FAF5FC] border border-[#522D60]/20 text-[#522D60] font-mono font-black text-xs tabular-nums">
                            #{req.transactionIdLast6}
                          </span>
                        </div>

                        <div className="col-span-2 min-w-0 pt-1.5 border-t border-gray-200/60 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-[11px] text-gray-500 block">Sender Account</span>
                            <p className="font-bold text-gray-800 break-words">
                              {req.senderAccountName} ({req.senderAccountNumber})
                            </p>
                          </div>
                          <span className="text-[10px] text-gray-400 tabular-nums shrink-0">
                            {format(submittedDate, 'dd MMM, hh:mm a')}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setSelectedRequestModal(req)}
                          className="min-h-[42px] px-3 py-2 rounded-xl bg-[#FAF5FC] hover:bg-purple-100 text-[#522D60] border border-[#522D60]/20 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 shrink-0" />
                          <span>View Receipt</span>
                        </button>

                        {req.status !== 'rejected' ? (
                          <button
                            type="button"
                            disabled={isProcessing}
                            onClick={() => handleRejectRequest(req)}
                            className="min-h-[42px] px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
                          >
                            Reject
                          </button>
                        ) : (
                          <div />
                        )}

                        <button
                          type="button"
                          disabled={isProcessing}
                          onClick={() => handleApproveRequest(req, 30)}
                          className="min-h-[42px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
                        >
                          Approve 30d
                        </button>

                        <button
                          type="button"
                          disabled={isProcessing}
                          onClick={() => handleApproveRequest(req, 31)}
                          className="min-h-[42px] px-3 py-2 rounded-xl bg-[#522D60] hover:bg-[#42244E] text-white text-xs font-bold flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
                        >
                          Approve 31d
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop Table for Payment Approvals */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[800px] text-left text-xs">
                <thead>
                  <tr className="bg-gray-50/80 border-b border-gray-100 text-[11px] font-bold text-gray-500">
                    <th className="px-5 py-3">Shop</th>
                    <th className="px-5 py-3">Amount & Method</th>
                    <th className="px-5 py-3">Sender Account</th>
                    <th className="px-5 py-3">TID (6 Digits)</th>
                    <th className="px-5 py-3">Date</th>
                    <th className="px-5 py-3 text-center">Receipt</th>
                    <th className="px-5 py-3 text-center">Status</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredSubRequests.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-5 py-10 text-center text-gray-400">
                        No {requestFilter === 'all' ? '' : requestFilter} payment requests.
                      </td>
                    </tr>
                  ) : (
                    filteredSubRequests.map((req) => {
                      const submittedDate = parseDateSafe(req.submittedAt) || new Date();
                      const isProcessing = processingRequestId === req.id;

                      return (
                        <tr key={req.id} className="hover:bg-purple-50/20 transition-colors">
                          <td className="px-5 py-3.5 whitespace-nowrap">
                            <div className="flex flex-col">
                              <span className="font-bold text-gray-900">{req.shopName}</span>
                              <span className="text-[11px] text-gray-500 font-mono">
                                {req.ownerEmail}
                              </span>
                            </div>
                          </td>
                          <td className="px-5 py-3.5 whitespace-nowrap">
                            <div className="flex flex-col">
                              <span
                                className="font-black text-gray-900 tabular-nums"
                                style={{ fontFamily: 'Sora, sans-serif' }}
                              >
                                PKR {(req.amountPkr || 1999).toLocaleString('en-PK')}
                              </span>
                              <span className="text-[11px] font-semibold text-[#522D60]">
                                {req.paymentMethod}
                              </span>
                            </div>
                          </td>
                          <td className="px-5 py-3.5 whitespace-nowrap">
                            <div className="flex flex-col">
                              <span className="font-bold text-gray-800">
                                {req.senderAccountName}
                              </span>
                              <span className="text-[11px] font-mono text-gray-500 tabular-nums">
                                {req.senderAccountNumber}
                              </span>
                            </div>
                          </td>
                          <td className="px-5 py-3.5 whitespace-nowrap">
                            <span className="px-2.5 py-1 rounded-lg bg-[#FAF5FC] border border-[#522D60]/20 text-[#522D60] font-mono font-black text-xs tabular-nums">
                              #{req.transactionIdLast6}
                            </span>
                          </td>
                          <td className="px-5 py-3.5 text-gray-600 whitespace-nowrap tabular-nums">
                            {format(submittedDate, 'dd MMM yyyy, hh:mm a')}
                          </td>
                          <td className="px-5 py-3.5 text-center whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setSelectedRequestModal(req)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FAF5FC] hover:bg-purple-100 text-[#522D60] border border-[#522D60]/20 text-[11px] font-bold transition-colors cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>View</span>
                            </button>
                          </td>
                          <td className="px-5 py-3.5 text-center whitespace-nowrap">
                            {req.status === 'pending' && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-[#FAF5FC] text-[#522D60] border border-[#522D60]/20">
                                <Clock className="w-3 h-3 text-[#522D60]" />
                                Pending
                              </span>
                            )}
                            {req.status === 'approved' && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <CheckCircle className="w-3 h-3 text-emerald-600" />
                                Approved ({req.grantedDays || 30}d)
                              </span>
                            )}
                            {req.status === 'rejected' && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                <XCircle className="w-3 h-3 text-rose-600" />
                                Rejected
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-3.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                disabled={isProcessing}
                                onClick={() => handleApproveRequest(req, 30)}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50"
                              >
                                Approve 30d
                              </button>
                              <button
                                type="button"
                                disabled={isProcessing}
                                onClick={() => handleApproveRequest(req, 31)}
                                className="px-2.5 py-1.5 rounded-lg bg-[#522D60] hover:bg-[#42244E] text-white text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50"
                              >
                                Approve 31d
                              </button>
                              {req.status !== 'rejected' && (
                                <button
                                  type="button"
                                  disabled={isProcessing}
                                  onClick={() => handleRejectRequest(req)}
                                  className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  Reject
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* 3. Client Subscriptions */}
          <div className="bg-white rounded-2xl shadow-card border border-gray-100 overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-sm sm:text-base font-bold text-gray-900">
                Client Subscriptions
              </h2>
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search shop or email..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full min-h-[40px] pl-9 pr-3 py-1.5 rounded-xl border border-gray-200 text-xs text-gray-900 bg-gray-50 focus:bg-white focus:outline-none focus:border-[#522D60]"
                />
              </div>
            </div>

            {/* Mobile Stacked Cards for Client Subscriptions */}
            <div className="md:hidden divide-y divide-gray-100">
              {filteredTenants.map((t) => {
                const isOwner =
                  t.ownerEmail.toLowerCase() === 'threadsandtailsshop@gmail.com' ||
                  t.ownerEmail.toLowerCase() === 'admin@hisaabflow.com';
                const subEval = evaluateSubscriptionAccess(t, isOwner);
                const isFree = t.subscriptionStatus === 'free';
                const configuredTrial = Math.max(1, Math.round(Number(subSettings.trialDays) || 3));

                return (
                  <div key={t.id} className="p-4 space-y-3 text-xs">
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="min-w-0">
                        <p className="font-bold text-gray-900 text-sm break-words">{t.shopName}</p>
                        <p className="text-[11px] text-gray-500 font-mono break-all mt-0.5">
                          {t.ownerEmail}
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold shrink-0 ${
                          subEval.effectiveStatus === 'free'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : subEval.effectiveStatus === 'active' ||
                              subEval.effectiveStatus === 'trial' ||
                              subEval.effectiveStatus === 'pending_approval'
                            ? 'bg-[#FAF5FC] text-[#522D60] border border-[#522D60]/20'
                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}
                      >
                        {subEval.remainingText}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-gray-50 border border-gray-200/70">
                      <span className="text-[11px] text-gray-500">Validity</span>
                      <span className="font-semibold text-gray-800 tabular-nums text-right">
                        {subEval.effectiveStatus === 'active' && t.subscriptionEndsAt
                          ? `Until ${format(new Date(t.subscriptionEndsAt), 'dd MMM yyyy')}`
                          : subEval.effectiveStatus === 'trial' && t.trialEndsAt
                          ? `Trial ends ${format(new Date(t.trialEndsAt), 'dd MMM, hh:mm a')}`
                          : subEval.effectiveStatus === 'free'
                          ? 'Unlimited'
                          : 'Subscription Required'}
                      </span>
                    </div>

                    {!isOwner && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-0.5">
                        <button
                          type="button"
                          disabled={togglingSubTenantId === t.id}
                          onClick={() => handleToggleFreeAccess(t)}
                          className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer col-span-2 ${
                            isFree
                              ? 'bg-[#FAF5FC] text-[#522D60] border border-[#522D60]/25 hover:bg-purple-100/70'
                              : 'bg-[#522D60] text-white hover:bg-[#42244E] shadow-xs'
                          }`}
                        >
                          {isFree ? (
                            <>
                              <Lock className="w-3.5 h-3.5 shrink-0" />
                              <span>Make Paid</span>
                            </>
                          ) : (
                            <>
                              <Gift className="w-3.5 h-3.5 shrink-0" />
                              <span>Make Free</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={togglingSubTenantId === t.id}
                          onClick={() => handleGrantTrialToTenant(t, configuredTrial)}
                          className="min-h-[42px] px-2.5 py-2 rounded-xl bg-[#FAF5FC] hover:bg-purple-100 text-[#522D60] border border-[#522D60]/20 text-xs font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                        >
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>Trial ({configuredTrial}d)</span>
                        </button>

                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            disabled={togglingSubTenantId === t.id}
                            onClick={() => handleGrantDaysToTenant(t, 30)}
                            className="min-h-[42px] px-2 py-2 rounded-xl bg-[#FAF5FC] hover:bg-purple-100 text-[#522D60] border border-[#522D60]/20 text-xs font-bold transition-colors cursor-pointer"
                          >
                            +30d
                          </button>
                          <button
                            type="button"
                            disabled={togglingSubTenantId === t.id}
                            onClick={() => handleGrantDaysToTenant(t, 31)}
                            className="min-h-[42px] px-2 py-2 rounded-xl bg-[#FAF5FC] hover:bg-purple-100 text-[#522D60] border border-[#522D60]/20 text-xs font-bold transition-colors cursor-pointer"
                          >
                            +31d
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Desktop Table for Client Subscriptions */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[740px] text-left text-xs">
                <thead>
                  <tr className="bg-gray-50/80 border-b border-gray-100 text-[11px] font-bold text-gray-500">
                    <th className="px-5 py-3">Shop</th>
                    <th className="px-5 py-3">Email</th>
                    <th className="px-5 py-3 text-center">Plan Status</th>
                    <th className="px-5 py-3">Validity</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredTenants.map((t) => {
                    const isOwner =
                      t.ownerEmail.toLowerCase() === 'threadsandtailsshop@gmail.com' ||
                      t.ownerEmail.toLowerCase() === 'admin@hisaabflow.com';
                    const subEval = evaluateSubscriptionAccess(t, isOwner);
                    const isFree = t.subscriptionStatus === 'free';
                    const configuredTrial = Math.max(1, Math.round(Number(subSettings.trialDays) || 3));

                    return (
                      <tr key={t.id} className="hover:bg-purple-50/20 transition-colors">
                        <td className="px-5 py-3.5 font-bold text-gray-900 whitespace-nowrap">
                          <div className="flex flex-col">
                            <span>{t.shopName}</span>
                            <span className="text-[10px] font-normal text-gray-400">
                              {t.ownerName}
                            </span>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 font-mono text-gray-700 whitespace-nowrap">
                          {t.ownerEmail}
                        </td>
                        <td className="px-5 py-3.5 text-center whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-bold ${
                              subEval.effectiveStatus === 'free'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : subEval.effectiveStatus === 'active' ||
                                  subEval.effectiveStatus === 'trial' ||
                                  subEval.effectiveStatus === 'pending_approval'
                                ? 'bg-[#FAF5FC] text-[#522D60] border border-[#522D60]/20'
                                : 'bg-rose-50 text-rose-700 border border-rose-200'
                            }`}
                          >
                            {subEval.remainingText}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-gray-600 whitespace-nowrap tabular-nums">
                          {subEval.effectiveStatus === 'active' && t.subscriptionEndsAt
                            ? `Until ${format(new Date(t.subscriptionEndsAt), 'dd MMM yyyy')}`
                            : subEval.effectiveStatus === 'trial' && t.trialEndsAt
                            ? `Trial ends ${format(new Date(t.trialEndsAt), 'dd MMM, hh:mm a')}`
                            : subEval.effectiveStatus === 'free'
                            ? 'Unlimited'
                            : 'Subscription Required'}
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          {isOwner ? (
                            <span className="text-[11px] text-gray-400 italic">Admin</span>
                          ) : (
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                disabled={togglingSubTenantId === t.id}
                                onClick={() => handleToggleFreeAccess(t)}
                                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                                  isFree
                                    ? 'bg-[#FAF5FC] text-[#522D60] border border-[#522D60]/25 hover:bg-purple-100/70'
                                    : 'bg-[#522D60] text-white hover:bg-[#42244E] shadow-xs'
                                }`}
                              >
                                {isFree ? (
                                  <>
                                    <Lock className="w-3 h-3" />
                                    <span>Make Paid</span>
                                  </>
                                ) : (
                                  <>
                                    <Gift className="w-3 h-3" />
                                    <span>Make Free</span>
                                  </>
                                )}
                              </button>

                              <button
                                type="button"
                                disabled={togglingSubTenantId === t.id}
                                onClick={() => handleGrantTrialToTenant(t, configuredTrial)}
                                title={`Start ${configuredTrial}-day free trial for this shop`}
                                className="px-2.5 py-1.5 rounded-lg bg-[#FAF5FC] hover:bg-purple-100 text-[#522D60] border border-[#522D60]/20 text-[11px] font-bold transition-colors cursor-pointer"
                              >
                                Trial ({configuredTrial}d)
                              </button>

                              <button
                                type="button"
                                disabled={togglingSubTenantId === t.id}
                                onClick={() => handleGrantDaysToTenant(t, 30)}
                                className="px-2.5 py-1.5 rounded-lg bg-[#FAF5FC] hover:bg-purple-100 text-[#522D60] border border-[#522D60]/20 text-[11px] font-bold transition-colors cursor-pointer"
                              >
                                +30d
                              </button>
                              <button
                                type="button"
                                disabled={togglingSubTenantId === t.id}
                                onClick={() => handleGrantDaysToTenant(t, 31)}
                                className="px-2.5 py-1.5 rounded-lg bg-[#FAF5FC] hover:bg-purple-100 text-[#522D60] border border-[#522D60]/20 text-[11px] font-bold transition-colors cursor-pointer"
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
      ) : (
        <>
          {/* KPI Stats + Master Integrations Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: Total Client Shops */}
        <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-card flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-[#FAF5FC] text-[#522D60] border border-[#522D60]/20 flex items-center justify-center shrink-0">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-semibold text-gray-400">Total Client Shops</p>
            <p className="text-3xl font-black text-gray-900">{totalClients}</p>
          </div>
        </div>

        {/* Card 2: Database Storage (500 MB Free Tier) */}
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-100 shadow-card flex flex-col justify-between overflow-hidden">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="p-2 rounded-xl bg-purple-50 text-[#522D60] shrink-0">
                  <HardDrive className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-gray-900 truncate">Database Storage</p>
                  <p className="text-[10px] text-gray-400 truncate">500 MB Free Tier Quota</p>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FAF5FC] text-[#522D60] border border-[#522D60]/20 shrink-0 tabular-nums">
                {((totalDbBytes / FREE_TIER_LIMIT_BYTES) * 100).toFixed(2)}%
              </span>
            </div>

            <div className="pt-1">
              <div className="flex items-baseline justify-between gap-2 mb-1.5">
                <span className="text-sm font-black text-gray-900 tabular-nums">
                  {(totalDbBytes / (1024 * 1024)).toFixed(2)} MB
                  <span className="text-[11px] font-semibold text-gray-400 ml-1">
                    ({formatDataSize(totalDbBytes)})
                  </span>
                </span>
                <span className="text-[11px] font-bold text-gray-500 tabular-nums">
                  / {FREE_TIER_LIMIT_MB} MB
                </span>
              </div>
              <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden border border-gray-200/60">
                <div
                  className="h-full bg-[#522D60] rounded-full transition-all duration-500"
                  style={{
                    width: `${Math.min(100, Math.max(totalDbBytes > 0 ? 2 : 0, (totalDbBytes / FREE_TIER_LIMIT_BYTES) * 100))}%`,
                  }}
                />
              </div>
            </div>
          </div>

          <div className="pt-2.5 mt-2 border-t border-gray-100 flex items-center justify-between text-[11px] text-gray-500 tabular-nums">
            <span>
              Free: <strong className="text-emerald-700">{Math.max(0, FREE_TIER_LIMIT_MB - totalDbBytes / (1024 * 1024)).toFixed(2)} MB</strong>
            </span>
            <span>
              <strong className="text-gray-800">{totalDbRecords.toLocaleString()}</strong> records
            </span>
          </div>
        </div>

        {/* Card 2: Central Master Google Drive */}
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-100 shadow-card flex flex-col justify-between overflow-hidden">
          <div className="space-y-2 mb-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 min-w-0">
                <div className="p-2 rounded-xl bg-purple-50 text-[#522D60] shrink-0">
                  <Cloud className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-gray-900 truncate">Master Google Drive</p>
                  <p className="text-[10px] text-gray-400 font-mono truncate" title="threadsandtailsshop@gmail.com">
                    threadsandtailsshop@gmail.com
                  </p>
                </div>
              </div>
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                driveStatus === 'connected'
                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                  : driveStatus === 'checking'
                  ? 'bg-blue-50 text-blue-700 border border-blue-200'
                  : 'bg-gray-100 text-gray-700 border border-gray-200'
              }`}>
                <span className={`w-1.5 h-1.5 rounded-full ${
                  driveStatus === 'connected'
                    ? 'bg-emerald-500'
                    : driveStatus === 'checking'
                    ? 'bg-blue-500 animate-spin'
                    : 'bg-gray-400'
                }`} />
                {driveStatus === 'connected'
                  ? 'Connected (Permanent)'
                  : driveStatus === 'checking'
                  ? 'Checking...'
                  : 'Not Connected'}
              </span>
            </div>
            <p className="text-[11px] text-gray-500 leading-snug">
              Client shops automatically upload their <span className="font-semibold text-gray-700">[ShopName] Backup.json</span> to Master Cloud Storage & Google Drive.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setShowDriveModal(true)}
              className="text-xs font-bold border-purple-200 text-[#522D60] hover:bg-purple-50 cursor-pointer justify-center"
            >
              <Cloud className="w-3.5 h-3.5 mr-1 shrink-0" />
              <span>Setup / Manage</span>
            </Button>
            <Button
              size="sm"
              onClick={handleConnectMasterDrive}
              disabled={connectingDrive}
              isLoading={connectingDrive}
              className="text-xs font-bold bg-[#522D60] hover:bg-[#42244E] text-white cursor-pointer justify-center"
            >
              <Cloud className="w-3.5 h-3.5 mr-1 shrink-0" />
              <span>{driveStatus === 'connected' ? 'Connected' : 'Connect'}</span>
            </Button>
          </div>
        </div>

        {/* Card 3: Supabase PostgreSQL Schema & Table Editor */}
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-100 shadow-card flex flex-col justify-between overflow-hidden">
          <div className="space-y-2 mb-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="p-2 rounded-xl bg-emerald-50 text-emerald-700 shrink-0">
                  <Database className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-gray-900 truncate">Supabase Table Editor</p>
                  <p className="text-[10px] text-gray-400 truncate">PostgreSQL Public Schema</p>
                </div>
              </div>
            </div>
            <p className="text-[11px] text-gray-500 leading-snug">
              Tables created in Supabase SQL Editor. Every row has <span className="font-mono font-semibold text-gray-700">user_email</span> to see data per shop.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={handleCopySql}
              className="text-xs font-bold cursor-pointer justify-center"
            >
              {copiedSql ? <Check className="w-3.5 h-3.5 mr-1 text-emerald-600 shrink-0" /> : <Copy className="w-3.5 h-3.5 mr-1 shrink-0" />}
              <span className="truncate">{copiedSql ? 'Copied!' : 'Copy SQL'}</span>
            </Button>
            <Button
              size="sm"
              onClick={handleSyncStorageToSql}
              disabled={syncingSql}
              isLoading={syncingSql}
              className="text-xs font-bold bg-[#522D60] hover:bg-[#42244E] text-white cursor-pointer justify-center"
            >
              <RefreshCw className={`w-3.5 h-3.5 mr-1 shrink-0 ${syncingSql ? 'animate-spin' : ''}`} />
              <span className="truncate">Push Data</span>
            </Button>
          </div>
        </div>
      </div>

      {/* Search & Tenants Table */}
      <div className="bg-white rounded-2xl shadow-card border border-gray-100 overflow-hidden">
        <div className="p-4 border-b border-gray-100 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-gray-900">Registered Client Accounts</h2>
            <p className="text-[11px] text-gray-400">
              Live-synced accounts from Firestore & Authentication • Use &ldquo;Make Free&rdquo; or &ldquo;Make Paid&rdquo; per user row
            </p>
          </div>
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by shop name or Gmail..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-gray-200 text-xs text-gray-900 bg-gray-50 focus:bg-white focus:outline-none focus:border-[#522D60]"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-left text-xs">
            <thead>
              <tr className="bg-gray-50/80 border-b border-gray-100 text-[11px] font-bold text-gray-500">
                <th className="px-5 py-3">Shop / Client</th>
                <th className="px-5 py-3">Logged-in Gmail</th>
                <th className="px-5 py-3">Data Used</th>
                <th className="px-5 py-3">Join Date</th>
                <th className="px-5 py-3 text-center">Subscription</th>
                <th className="px-5 py-3 text-center">Status</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-gray-400">
                    <div className="flex items-center justify-center gap-2">
                      <RefreshCw className="w-4 h-4 animate-spin text-[#522D60]" />
                      <span>Syncing client accounts...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredTenants.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-gray-400">
                    No client accounts found.
                  </td>
                </tr>
              ) : (
                filteredTenants.map((t) => {
                  const isOwner =
                    t.ownerEmail.toLowerCase() === 'threadsandtailsshop@gmail.com' ||
                    t.ownerEmail.toLowerCase() === 'threadsandtailsusa@gmail.com';
                  const subEval = evaluateSubscriptionAccess(t, isOwner);
                  const isFree = t.subscriptionStatus === 'free';

                  return (
                    <tr key={t.id} className="hover:bg-purple-50/20 transition-colors">
                      <td className="px-5 py-3.5 font-bold text-gray-900 whitespace-nowrap">
                        <div className="flex flex-col">
                          <div className="flex items-center gap-1.5">
                            <span>{t.shopName}</span>
                            {isOwner && (
                              <span className="text-[9px] font-extrabold bg-[#522D60] text-white px-1.5 py-0.5 rounded-sm">
                                SUPER ADMIN
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] font-normal text-gray-400">{t.ownerName}</span>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 font-mono text-gray-700 whitespace-nowrap font-medium">
                        <div className="flex items-center gap-1.5">
                          <Mail className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                          <span>{t.ownerEmail}</span>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <div className="flex flex-col">
                          <span className="inline-flex items-center gap-1 font-bold text-gray-900 tabular-nums">
                            <HardDrive className="w-3 h-3 text-[#522D60] shrink-0" />
                            {formatDataSize(t.bytesUsed)}
                          </span>
                          <span className="text-[10px] text-gray-400 tabular-nums">
                            {t.recordsCount} {t.recordsCount === 1 ? 'record' : 'records'}
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-gray-600 whitespace-nowrap font-medium tabular-nums">
                        {format(t.registeredDate, 'dd MMM yyyy')}
                      </td>
                      <td className="px-5 py-3.5 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-bold ${
                            subEval.effectiveStatus === 'free'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : subEval.effectiveStatus === 'active' ||
                                subEval.effectiveStatus === 'trial' ||
                                subEval.effectiveStatus === 'pending_approval'
                              ? 'bg-[#FAF5FC] text-[#522D60] border border-[#522D60]/20'
                              : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}
                        >
                          {subEval.remainingText}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-center whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          t.status === 'active'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}>
                          {t.status === 'active' ? (
                            <CheckCircle className="w-2.5 h-2.5 text-emerald-600" />
                          ) : (
                            <AlertTriangle className="w-2.5 h-2.5 text-rose-600" />
                          )}
                          {t.status.toUpperCase()}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        {isOwner ? (
                          <span className="text-[11px] text-gray-400 italic">Super Admin</span>
                        ) : (
                          <div className="inline-flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => handleToggleFreeAccess(t)}
                              disabled={togglingSubTenantId === t.id}
                              title={
                                isFree
                                  ? 'Currently Free — Click to require Paid Subscription for this user'
                                  : 'Click to make HisaabFlow completely Free for this user'
                              }
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                                isFree
                                  ? 'bg-[#FAF5FC] text-[#522D60] border border-[#522D60]/25 hover:bg-purple-100/70'
                                  : 'bg-[#522D60] text-white hover:bg-[#42244E] shadow-xs'
                              }`}
                            >
                              {isFree ? (
                                <>
                                  <Lock className="w-3 h-3" />
                                  <span>Make Paid</span>
                                </>
                              ) : (
                                <>
                                  <Gift className="w-3 h-3" />
                                  <span>Make Free</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => handleBackupTenant(t)}
                              disabled={backingUpId === t.id}
                              title={
                                t.autoBackupEnabled
                                  ? 'Auto-Backup Active — updates automatically when client makes changes'
                                  : 'Click once to create .json file in Drive & enable automatic sync'
                              }
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                                t.autoBackupEnabled
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                                  : 'bg-[#FAF5FC] text-[#522D60] border border-[#522D60]/20 hover:bg-purple-100/60'
                              }`}
                            >
                              {backingUpId === t.id ? (
                                <RefreshCw className="w-3 h-3 animate-spin" />
                              ) : t.autoBackupEnabled ? (
                                <Check className="w-3 h-3 text-emerald-600 stroke-[2.5]" />
                              ) : (
                                <Cloud className="w-3 h-3" />
                              )}
                              <span>
                                {backingUpId === t.id
                                  ? 'Saving...'
                                  : t.autoBackupEnabled
                                  ? 'Auto-Backup'
                                  : 'Backup'}
                              </span>
                            </button>
                            <button
                              onClick={() => handleToggleStatus(t)}
                              className="text-[11px] font-bold text-[#522D60] hover:underline cursor-pointer"
                            >
                              {t.status === 'active' ? 'Suspend' : 'Activate'}
                            </button>
                            <button
                              onClick={() => setTenantToDelete(t)}
                              title="Delete Account"
                              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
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
      </div>
        </>
      )}

      {/* Modal: View Payment Proof Screenshot & Approve / Reject */}
      <Modal
        isOpen={!!selectedRequestModal}
        onClose={() => !processingRequestId && setSelectedRequestModal(null)}
        title="Verify Subscription Payment Proof"
        size="lg"
      >
        {selectedRequestModal && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-2xl bg-gray-50 border border-gray-200">
              <div className="space-y-1.5">
                <p className="text-gray-500">
                  Shop Name:{' '}
                  <strong className="text-gray-900">{selectedRequestModal.shopName}</strong>
                </p>
                <p className="text-gray-500">
                  Client Email:{' '}
                  <strong className="text-gray-900 font-mono">
                    {selectedRequestModal.ownerEmail}
                  </strong>
                </p>
                <p className="text-gray-500">
                  Method:{' '}
                  <strong className="text-[#522D60]">{selectedRequestModal.paymentMethod}</strong>
                </p>
              </div>
              <div className="space-y-1.5">
                <p className="text-gray-500">
                  Amount:{' '}
                  <strong className="text-gray-900 tabular-nums">
                    PKR {(selectedRequestModal.amountPkr || 1999).toLocaleString('en-PK')}
                  </strong>
                </p>
                <p className="text-gray-500">
                  Sender:{' '}
                  <strong className="text-gray-900">
                    {selectedRequestModal.senderAccountName} ({selectedRequestModal.senderAccountNumber})
                  </strong>
                </p>
                <p className="text-gray-500">
                  Last 6 Digits TID:{' '}
                  <span className="px-2 py-0.5 rounded bg-[#FAF5FC] text-[#522D60] border border-[#522D60]/20 font-mono font-black tabular-nums">
                    #{selectedRequestModal.transactionIdLast6}
                  </span>
                </p>
              </div>
            </div>

            <div className="bg-gray-50 rounded-2xl p-3 flex items-center justify-center max-h-[420px] overflow-auto border border-gray-200">
              {selectedRequestModal.screenshotDataUrl ? (
                <img
                  src={selectedRequestModal.screenshotDataUrl}
                  alt="Payment Proof Screenshot"
                  className="max-h-[390px] w-auto rounded-lg object-contain"
                />
              ) : (
                <p className="text-gray-400 py-12">No screenshot attached.</p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-gray-100">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setSelectedRequestModal(null)}
                className="text-xs"
              >
                Close
              </Button>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="danger"
                  disabled={processingRequestId === selectedRequestModal.id}
                  onClick={() => handleRejectRequest(selectedRequestModal)}
                  className="text-xs font-bold"
                >
                  Reject Payment
                </Button>
                <Button
                  type="button"
                  disabled={processingRequestId === selectedRequestModal.id}
                  onClick={() => handleApproveRequest(selectedRequestModal, 30)}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                >
                  Approve 30 Days
                </Button>
                <Button
                  type="button"
                  disabled={processingRequestId === selectedRequestModal.id}
                  onClick={() => handleApproveRequest(selectedRequestModal, 31)}
                  className="bg-[#522D60] hover:bg-[#42244E] text-white text-xs font-bold"
                >
                  Approve 31 Days
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal: Confirm Delete Client Account */}
      <Modal
        isOpen={!!tenantToDelete}
        onClose={() => !isDeleting && setTenantToDelete(null)}
        title="Remove Client Account"
        size="sm"
      >
        {tenantToDelete && (
          <div className="space-y-4 text-xs">
            <p className="text-gray-600 leading-relaxed">
              Remove <span className="font-bold text-gray-900">{tenantToDelete.shopName}</span> ({tenantToDelete.ownerEmail}) from the Admin Panel and Firestore?
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setTenantToDelete(null)}
                disabled={isDeleting}
                className="text-xs"
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                onClick={handleDeleteTenant}
                disabled={isDeleting}
                isLoading={isDeleting}
                className="text-xs font-bold"
              >
                Delete Account
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal: Register Client Shop */}
      <Modal
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        title="Register New Client Shop"
        size="md"
      >
        <form onSubmit={handleAddClientShop} className="space-y-4 text-xs">
          <div>
            <label className="font-bold text-gray-700 block mb-1">
              Client's Google Account / Gmail <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                placeholder="e.g. client.shop@gmail.com"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-gray-200 text-xs text-gray-900 bg-gray-50 focus:bg-white focus:outline-none focus:border-[#522D60]"
              />
            </div>
          </div>

          <div>
            <label className="font-bold text-gray-700 block mb-1">Shop Name</label>
            <div className="relative">
              <Store className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="e.g. Al-Madina Mobile Center"
                value={newShopName}
                onChange={(e) => setNewShopName(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-gray-200 text-xs text-gray-900 bg-gray-50 focus:bg-white focus:outline-none focus:border-[#522D60]"
              />
            </div>
          </div>

          <div>
            <label className="font-bold text-gray-700 block mb-1">Owner Name</label>
            <input
              type="text"
              placeholder="e.g. Bilal Khan"
              value={newOwnerName}
              onChange={(e) => setNewOwnerName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs text-gray-900 bg-gray-50 focus:bg-white focus:outline-none focus:border-[#522D60]"
            />
          </div>

          <div>
            <label className="font-bold text-gray-700 block mb-1">Joining / Registration Date</label>
            <input
              type="date"
              value={newJoinDate}
              onChange={(e) => setNewJoinDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs text-gray-900 bg-gray-50 focus:bg-white focus:outline-none focus:border-[#522D60]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setShowAddModal(false)}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={submittingAdd}
              isLoading={submittingAdd}
              className="bg-[#522D60] hover:bg-[#42244E] text-white text-xs font-bold px-4"
            >
              Save & Register
            </Button>
          </div>
        </form>
      </Modal>

      {/* GOOGLE DRIVE CONNECTION MANAGER MODAL */}
      <Modal
        isOpen={showDriveModal}
        onClose={() => setShowDriveModal(false)}
        title="Permanent Master Google Drive Connection"
        size="lg"
      >
        <div className="space-y-4 text-xs">
          {/* Connection Status Box */}
          <div className={`p-4 rounded-2xl border flex items-center justify-between gap-3 ${
            driveStatus === 'connected' 
              ? 'bg-emerald-50/80 border-emerald-200 text-emerald-900' 
              : 'bg-slate-50 border-slate-200 text-slate-800'
          }`}>
            <div className="flex items-center gap-3 min-w-0">
              <div className={`p-2.5 rounded-xl ${
                driveStatus === 'connected' 
                  ? 'bg-emerald-100 text-emerald-700' 
                  : 'bg-slate-200 text-slate-600'
              }`}>
                {driveStatus === 'connected' ? (
                  <CheckCircle2 className="w-5 h-5 stroke-[2.5]" />
                ) : (
                  <Cloud className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0">
                <p className="font-bold text-sm">
                  {driveStatus === 'connected'
                    ? 'Master Google Drive is Connected (Permanent)'
                    : 'Master Google Drive is Not Connected'}
                </p>
                <p className="text-[11px] opacity-80 truncate">
                  Target Drive Account: <strong>{driveEmail || 'threadsandtailsshop@gmail.com'}</strong>
                </p>
              </div>
            </div>

            {hasMasterDrive && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={handleDisconnectDrive}
                className="text-rose-600 hover:bg-rose-50 text-xs font-semibold shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5 mr-1" />
                Disconnect
              </Button>
            )}
          </div>

          {/* Method 1: Permanent Google Drive Bridge (Recommended — Never Expires) */}
          <form onSubmit={handleSavePermanentWebhook} className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-900 flex items-center gap-1.5 text-xs">
                <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                Permanent Google Drive Bridge (Set Once — Never Expires)
              </span>
              <a
                href="https://script.google.com/home/start"
                target="_blank"
                rel="noreferrer"
                className="text-[11px] font-bold text-[#522D60] hover:underline flex items-center gap-1 shrink-0"
              >
                <span>Open Google Apps Script</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            <p className="text-[11px] text-slate-600 leading-relaxed">
              Connect your Google Drive permanently so you <strong>never have to reconnect after 48 hours</strong>. All client shops&apos; <code className="font-mono font-bold text-slate-800">[ShopName] Backup.json</code> files will automatically save inside a <strong>HisaabFlow Client Backups</strong> folder in your Google Drive forever:
            </p>

            <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-2 text-[11px] text-slate-700">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">1-Time Setup Steps (Takes 60 seconds):</span>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={handleCopyDriveScript}
                  className="text-[11px] py-1 px-2.5 h-auto bg-purple-50 border-purple-200 text-[#522D60] font-bold"
                >
                  {copiedScript ? <Check className="w-3 h-3 mr-1 text-emerald-600" /> : <Copy className="w-3 h-3 mr-1" />}
                  {copiedScript ? 'Script Copied!' : '1. Copy Drive Script'}
                </Button>
              </div>
              <ol className="list-decimal list-inside space-y-1 text-slate-600">
                <li>Click <strong>1. Copy Drive Script</strong> above, then open <a href="https://script.google.com" target="_blank" rel="noreferrer" className="text-[#522D60] font-semibold underline">script.google.com</a> (signed into <strong>threadsandtailsshop@gmail.com</strong>).</li>
                <li>Click <strong>New Project</strong>, paste the copied code into the editor, and click <strong>Deploy ➔ New deployment</strong>.</li>
                <li>Select type: <strong>Web app</strong>, set <em>Execute as</em> to <strong>Me</strong>, and set <em>Who has access</em> to <strong>Anyone</strong>, then click <strong>Deploy</strong>.</li>
                <li>Copy the generated <strong>Web App URL</strong> (<code className="font-mono text-[10px]">https://script.google.com/macros/s/.../exec</code>) and paste it below:</li>
              </ol>
            </div>

            <div className="space-y-2">
              <label className="block font-bold text-slate-700 text-[11px]">
                Permanent Google Drive Web App URL
              </label>
              <input
                type="url"
                placeholder="https://script.google.com/macros/s/.../exec"
                value={webhookUrlInput}
                onChange={(e) => setWebhookUrlInput(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-[11px] bg-white text-slate-900 focus:outline-none focus:border-[#522D60]"
              />
            </div>

            <Button
              type="submit"
              disabled={savingWebhook || !webhookUrlInput.trim()}
              isLoading={savingWebhook}
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2 text-xs justify-center cursor-pointer"
            >
              <Check className="w-4 h-4 mr-1.5" />
              Save Permanent Google Drive Connection
            </Button>
          </form>

          {/* Method 2: Direct Google Account Sign-In */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-800 flex items-center gap-1.5 text-xs">
                <Cloud className="w-4 h-4 text-[#522D60]" />
                Or Connect Directly via Google Account Sign-In
              </span>
            </div>

            <p className="text-[11px] text-slate-500">
              Sign in with <strong>threadsandtailsshop@gmail.com</strong> to authorize Google Drive directly from your browser.
            </p>

            <Button
              type="button"
              onClick={handleConnectMasterDrive}
              disabled={connectingDrive}
              isLoading={connectingDrive}
              className="w-full bg-[#522D60] hover:bg-[#42244E] text-white font-bold py-2 text-xs cursor-pointer justify-center"
            >
              <Cloud className="w-4 h-4 mr-1.5" />
              {hasMasterDrive ? 'Connected — Click to Re-authorize Google Account' : 'Connect with Google Account'}
            </Button>
          </div>

          <div className="pt-1 flex justify-end">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setShowDriveModal(false)}
              className="text-xs font-medium"
            >
              Close
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
