import {
  supabase,
  supabaseAdmin,
  SUPABASE_BUCKET,
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
} from './supabase';
import { pinLockService } from '../utils/pinLockService';

// ---------------------------------------------------------------------------
// Types & Sentinels
// ---------------------------------------------------------------------------

export interface CollectionRef {
  __type: 'collection';
  name: string;
}

export interface DocRef {
  __type: 'doc';
  collectionName: string;
  id: string;
}

export interface QueryConstraint {
  __type: 'where' | 'orderBy' | 'limit';
  field?: string;
  op?: string;
  value?: any;
  direction?: 'asc' | 'desc';
  limitCount?: number;
}

export interface QueryRef {
  __type: 'query';
  collectionName: string;
  constraints: QueryConstraint[];
}

export function serverTimestamp() {
  return { __type: 'serverTimestamp' };
}

export function increment(delta: number) {
  return { __type: 'increment', delta };
}

export function getFirestore(_app?: any) {
  return { __type: 'supabase_db' };
}

// ---------------------------------------------------------------------------
// Real-Time Cross-Device Sync + Durable Local Queue + Supabase Storage Engine
// ---------------------------------------------------------------------------

const CLIENT_INSTANCE_ID = `inst_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

const SHOP_DATA_COLLECTIONS = new Set([
  'mobiles',
  'sales',
  'bills',
  'expenses',
  'khata',
  'khataTransactions',
  'suppliers',
  'supplierTransactions',
  'imeiClaims',
]);

const ALL_KNOWN_COLLECTIONS = [
  'users',
  'shops',
  'mobiles',
  'sales',
  'bills',
  'expenses',
  'khata',
  'khataTransactions',
  'suppliers',
  'supplierTransactions',
  'imeiClaims',
  'purchases',
  'backups',
];

interface DirtyOp {
  mode: 'set' | 'merge';
  data: Record<string, any>;
  patch?: Record<string, any>;
  opSeq: number;
  ts: number;
}

interface DeletedOp {
  opSeq: number;
  ts: number;
  email?: string;
}

interface RecentBroadcastOp {
  type: 'upsert' | 'delete';
  data?: Record<string, any>;
  ts: number;
}

type RemoteFetchResult =
  | { status: 'ok'; data: Record<string, Record<string, any>> }
  | { status: 'not_found'; data: Record<string, Record<string, any>> }
  | { status: 'error' };

const memoryStore = new Map<string, Map<string, Record<string, any>>>();
const syncedFromRemoteCollections = new Set<string>();
const lastKnownRemoteDocCount = new Map<string, number>();
const loadingPromises = new Map<string, Promise<Map<string, Record<string, any>>>>();
const listeners = new Map<string, Set<() => void>>();
const pgTableStatus = new Map<string, boolean>();

// Durable local unsaved mutations per collection (mirrored to localStorage so reloads/offline NEVER lose entries)
const dirtyDocs = new Map<string, Map<string, DirtyOp>>();
const deletedDocIds = new Map<string, Map<string, DeletedOp>>();
const recentBroadcastOps = new Map<string, Map<string, RecentBroadcastOp>>();
const lastRemoteJsonHash = new Map<string, string>();

// Per-collection serialized persistence state
let globalOpSeq = 0;
const persistDirtyVersion = new Map<string, number>();
const persistSyncedVersion = new Map<string, number>();
const persistInFlight = new Map<string, Promise<boolean>>();
const persistingCollections = new Set<string>();
const lastLocalMutationAt = new Map<string, number>();
const lastSuccessfulPersistAt = new Map<string, number>();
const pendingPersistTimers = new Map<string, any>();

// Account termination callbacks (for instant real-time kick-out on delete/suspend)
type AccountTerminationPayload = {
  email?: string;
  uid?: string;
  shopId?: string;
  reason?: 'deleted' | 'suspended';
};
const accountTerminationSubscribers = new Set<(payload: AccountTerminationPayload) => void>();

export function onAccountTerminated(
  cb: (payload: AccountTerminationPayload) => void
): () => void {
  accountTerminationSubscribers.add(cb);
  return () => {
    accountTerminationSubscribers.delete(cb);
  };
}

export function isCollectionSyncedFromRemote(colName: string): boolean {
  return syncedFromRemoteCollections.has(colName);
}

function nextOpSeq(): number {
  globalOpSeq += 1;
  return globalOpSeq;
}

function getDirtyMap(colName: string): Map<string, DirtyOp> {
  if (!dirtyDocs.has(colName)) {
    dirtyDocs.set(colName, new Map());
  }
  return dirtyDocs.get(colName)!;
}

function getDeletedMap(colName: string): Map<string, DeletedOp> {
  if (!deletedDocIds.has(colName)) {
    deletedDocIds.set(colName, new Map());
  }
  return deletedDocIds.get(colName)!;
}

function getRecentBroadcastMap(colName: string): Map<string, RecentBroadcastOp> {
  if (!recentBroadcastOps.has(colName)) {
    recentBroadcastOps.set(colName, new Map());
  }
  return recentBroadcastOps.get(colName)!;
}

function getLocalCacheKey(colName: string): string {
  return `sb_col_cache_v1_${colName}`;
}

function getPendingOpsKey(colName: string): string {
  return `sb_pending_ops_v2_${colName}`;
}

const PENDING_COLS_INDEX_KEY = 'sb_pending_cols_v2';

function savePendingOpsToStorage(colName: string) {
  if (typeof window === 'undefined') return;
  try {
    const dirty = getDirtyMap(colName);
    const deleted = getDeletedMap(colName);

    let indexSet = new Set<string>();
    try {
      const rawIdx = localStorage.getItem(PENDING_COLS_INDEX_KEY);
      if (rawIdx) {
        const arr = JSON.parse(rawIdx);
        if (Array.isArray(arr)) indexSet = new Set(arr);
      }
    } catch {
      // ignore
    }

    if (dirty.size === 0 && deleted.size === 0) {
      localStorage.removeItem(getPendingOpsKey(colName));
      indexSet.delete(colName);
    } else {
      const dirtyObj: Record<string, any> = {};
      for (const [docId, op] of dirty.entries()) {
        dirtyObj[docId] = {
          mode: op.mode,
          data: serializeDates(op.data),
          patch: op.patch ? serializeDates(op.patch) : undefined,
          opSeq: op.opSeq,
          ts: op.ts,
        };
      }
      const deletedObj: Record<string, DeletedOp> = {};
      for (const [docId, op] of deleted.entries()) {
        deletedObj[docId] = { ...op };
      }
      localStorage.setItem(
        getPendingOpsKey(colName),
        JSON.stringify({ dirty: dirtyObj, deleted: deletedObj })
      );
      indexSet.add(colName);
    }

    if (indexSet.size === 0) {
      localStorage.removeItem(PENDING_COLS_INDEX_KEY);
    } else {
      localStorage.setItem(PENDING_COLS_INDEX_KEY, JSON.stringify(Array.from(indexSet)));
    }
  } catch {
    // ignore storage quota errors
  }
}

function restorePendingOpsFromStorage() {
  if (typeof window === 'undefined') return;
  try {
    const colsToCheck = new Set<string>(ALL_KNOWN_COLLECTIONS);
    const rawIdx = localStorage.getItem(PENDING_COLS_INDEX_KEY);
    if (rawIdx) {
      try {
        const arr = JSON.parse(rawIdx);
        if (Array.isArray(arr)) {
          for (const c of arr) colsToCheck.add(String(c));
        }
      } catch {
        // ignore
      }
    }

    for (const colName of colsToCheck) {
      const raw = localStorage.getItem(getPendingOpsKey(colName));
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') continue;

        const dirty = getDirtyMap(colName);
        const deleted = getDeletedMap(colName);
        const map = getCollectionMapSync(colName);
        let restoredAny = false;

        if (parsed.dirty && typeof parsed.dirty === 'object') {
          for (const [docId, rawOp] of Object.entries(parsed.dirty)) {
            const op = rawOp as any;
            if (!op || !op.data) continue;
            const revivedData = reviveDates(op.data);
            const revivedPatch = op.patch ? reviveDates(op.patch) : undefined;
            const seq = nextOpSeq();
            dirty.set(docId, {
              mode: op.mode === 'merge' ? 'merge' : 'set',
              data: revivedData,
              patch: revivedPatch,
              opSeq: seq,
              ts: Number(op.ts) || Date.now(),
            });
            deleted.delete(docId);
            map.set(docId, revivedData);
            restoredAny = true;
          }
        }

        if (parsed.deleted && typeof parsed.deleted === 'object') {
          for (const [docId, rawOp] of Object.entries(parsed.deleted)) {
            const op = rawOp as any;
            if (dirty.has(docId)) continue;
            const seq = nextOpSeq();
            deleted.set(docId, {
              opSeq: seq,
              ts: Number(op?.ts) || Date.now(),
              email: op?.email,
            });
            map.delete(docId);
            restoredAny = true;
          }
        }

        if (restoredAny) {
          bumpDirtyVersion(colName);
          saveLocalCache(colName, map);
        }
      } catch {
        // ignore malformed entry
      }
    }
  } catch {
    // ignore
  }
}

function bumpDirtyVersion(colName: string): number {
  const next = (persistDirtyVersion.get(colName) || 0) + 1;
  persistDirtyVersion.set(colName, next);
  return next;
}

function extractEmailFromDoc(docData: Record<string, any> | undefined): string {
  if (!docData) return '';
  const email = String(docData.userEmail || docData.ownerEmail || docData.email || '')
    .toLowerCase()
    .trim();
  return email.includes('@') ? email : '';
}

function recordLocalMutation(colName: string) {
  lastLocalMutationAt.set(colName, Date.now());
}

function markDocDirty(
  colName: string,
  docId: string,
  fullData: Record<string, any>,
  mode: 'set' | 'merge',
  resolvedPatch?: Record<string, any>
): number {
  const dirty = getDirtyMap(colName);
  const deleted = getDeletedMap(colName);
  const existingDirty = dirty.get(docId);
  const seq = nextOpSeq();
  const now = Date.now();

  if (mode === 'set' || !resolvedPatch) {
    dirty.set(docId, {
      mode: 'set',
      data: { ...fullData },
      opSeq: seq,
      ts: now,
    });
  } else if (existingDirty && existingDirty.mode === 'set') {
    dirty.set(docId, {
      mode: 'set',
      data: { ...existingDirty.data, ...resolvedPatch },
      opSeq: seq,
      ts: now,
    });
  } else {
    const mergedPatch = {
      ...(existingDirty?.patch || {}),
      ...resolvedPatch,
    };
    dirty.set(docId, {
      mode: 'merge',
      data: { ...fullData },
      patch: mergedPatch,
      opSeq: seq,
      ts: now,
    });
  }

  deleted.delete(docId);
  recordLocalMutation(colName);
  const ver = bumpDirtyVersion(colName);
  savePendingOpsToStorage(colName);
  return ver;
}

function markDocDeleted(colName: string, docId: string, previousDoc?: Record<string, any>): number {
  const dirty = getDirtyMap(colName);
  const deleted = getDeletedMap(colName);
  const prevEmail = extractEmailFromDoc(previousDoc || dirty.get(docId)?.data);

  dirty.delete(docId);
  deleted.set(docId, {
    opSeq: nextOpSeq(),
    ts: Date.now(),
    email: prevEmail || undefined,
  });

  recordLocalMutation(colName);
  const ver = bumpDirtyVersion(colName);
  savePendingOpsToStorage(colName);
  return ver;
}

export function clearAllLocalDbCaches() {
  try {
    for (const c of ALL_KNOWN_COLLECTIONS) {
      localStorage.removeItem(getLocalCacheKey(c));
      localStorage.removeItem(getPendingOpsKey(c));
    }
    localStorage.removeItem(PENDING_COLS_INDEX_KEY);
  } catch {
    // ignore
  }
}

function getCollectionMapSync(colName: string): Map<string, Record<string, any>> {
  if (!memoryStore.has(colName)) {
    const map = new Map<string, Record<string, any>>();
    try {
      const raw = localStorage.getItem(getLocalCacheKey(colName));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          for (const [k, v] of Object.entries(parsed)) {
            map.set(k, reviveDates(v as Record<string, any>));
          }
        }
      }
    } catch {
      // ignore localStorage read errors
    }
    memoryStore.set(colName, map);
  }
  return memoryStore.get(colName)!;
}

function saveLocalCache(colName: string, map: Map<string, Record<string, any>>) {
  try {
    const obj: Record<string, any> = {};
    for (const [k, v] of map.entries()) {
      obj[k] = serializeDates(v);
    }
    localStorage.setItem(getLocalCacheKey(colName), JSON.stringify(obj));
  } catch {
    // ignore quota errors
  }
}

function serializeDates(val: any): any {
  if (val === null || val === undefined) return val;
  if (val instanceof Date) {
    return isNaN(val.getTime()) ? new Date().toISOString() : val.toISOString();
  }
  if (Array.isArray(val)) {
    return val.map(serializeDates);
  }
  if (typeof val === 'object') {
    if (val.__type === 'serverTimestamp') {
      return new Date().toISOString();
    }
    if (typeof val.toDate === 'function') {
      return val.toDate().toISOString();
    }
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = serializeDates(v);
    }
    return out;
  }
  return val;
}

function reviveDates(val: any): any {
  if (!val || typeof val !== 'object') return val;
  if (Array.isArray(val)) return val.map(reviveDates);
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(val)) {
    if (
      typeof v === 'string' &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(v) &&
      (k.toLowerCase().includes('date') || k.toLowerCase().includes('at'))
    ) {
      out[k] = v;
    } else if (v && typeof v === 'object') {
      out[k] = reviveDates(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isStorageNotFoundMessage(text: string): boolean {
  const lower = (text || '').toLowerCase();
  return (
    lower.includes('not_found') ||
    lower.includes('not found') ||
    lower.includes('no such key') ||
    lower.includes('"statuscode":"404"')
  );
}

// ---------------------------------------------------------------------------
// Cache-Busted Remote Storage Fetch & Verified Upload (With Automatic Retries)
// ---------------------------------------------------------------------------

async function downloadRemoteCollectionJsonOnce(colName: string): Promise<RemoteFetchResult> {
  try {
    const url = `${SUPABASE_URL}/storage/v1/object/${SUPABASE_BUCKET}/_db/${colName}.json?t=${Date.now()}&r=${Math.random()
      .toString(36)
      .slice(2, 8)}`;
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        apikey: SUPABASE_SERVICE_ROLE_KEY,
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
      cache: 'no-store',
    });

    if (res.ok) {
      const text = await res.text();
      if (!text || text.trim().length === 0) {
        return { status: 'ok', data: {} };
      }
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return { status: 'ok', data: parsed };
      }
      return { status: 'error' };
    }

    if (res.status === 404) {
      return { status: 'not_found', data: {} };
    }

    if (res.status === 400) {
      const errText = await res.text().catch(() => '');
      if (isStorageNotFoundMessage(errText)) {
        return { status: 'not_found', data: {} };
      }
      return { status: 'error' };
    }

    return { status: 'error' };
  } catch {
    // Fallback to SDK download if direct fetch threw a network/CORS error
  }

  try {
    const { data: blob, error: stErr } = await supabaseAdmin.storage
      .from(SUPABASE_BUCKET)
      .download(`_db/${colName}.json`);
    if (!stErr && blob) {
      const text = await blob.text();
      if (!text || text.trim().length === 0) {
        return { status: 'ok', data: {} };
      }
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return { status: 'ok', data: parsed };
      }
      return { status: 'error' };
    }
    if (stErr) {
      const msg = `${(stErr as any).statusCode || ''} ${(stErr as any).message || ''}`;
      if (isStorageNotFoundMessage(msg) || (stErr as any).statusCode === '404') {
        return { status: 'not_found', data: {} };
      }
    }
  } catch {
    // ignore
  }

  return { status: 'error' };
}

async function downloadRemoteCollectionJson(
  colName: string,
  maxAttempts = 3
): Promise<RemoteFetchResult> {
  const backoff = [250, 700, 1500];
  let lastResult: RemoteFetchResult = { status: 'error' };

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const res = await downloadRemoteCollectionJsonOnce(colName);
    lastResult = res;

    if (res.status === 'ok') {
      const count = Object.keys(res.data).length;
      if (count > 0) {
        lastKnownRemoteDocCount.set(colName, count);
      }
      return res;
    }

    if (res.status === 'not_found') {
      // Guard against transient 404 glitches on a collection we already know had remote docs
      const prevKnownCount = lastKnownRemoteDocCount.get(colName) || 0;
      if (prevKnownCount > 0 && attempt < maxAttempts - 1) {
        await sleep(backoff[attempt] || 500);
        continue;
      }
      if (prevKnownCount > 0) {
        return { status: 'error' };
      }
      return res;
    }

    if (attempt < maxAttempts - 1) {
      await sleep(backoff[attempt] || 500);
    }
  }

  return lastResult;
}

async function uploadStorageJsonVerified(
  path: string,
  serializedJson: string,
  maxAttempts = 4
): Promise<boolean> {
  const backoff = [300, 800, 1600, 2600];

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const blob = new Blob([serializedJson], { type: 'application/json' });
      const { error } = await supabaseAdmin.storage
        .from(SUPABASE_BUCKET)
        .upload(path, blob, {
          upsert: true,
          contentType: 'application/json',
          cacheControl: '0',
        });

      if (!error) {
        return true;
      }
      console.warn(`Supabase storage upload attempt ${attempt + 1} failed for ${path}:`, error);
    } catch (err) {
      console.warn(`Supabase storage upload exception ${attempt + 1} for ${path}:`, err);
    }

    if (attempt < maxAttempts - 1) {
      await sleep(backoff[attempt] || 1000);
    }
  }

  return false;
}

// ---------------------------------------------------------------------------
// Supabase Realtime Broadcast Channel (Instant <100ms Cross-Device Sync)
// ---------------------------------------------------------------------------

let syncChannel: ReturnType<typeof supabase.channel> | null = null;

function pruneOldRecentBroadcasts(colName: string) {
  const rec = getRecentBroadcastMap(colName);
  const cutoff = Date.now() - 20000;
  for (const [docId, entry] of rec.entries()) {
    if (entry.ts < cutoff) {
      rec.delete(docId);
    }
  }
}

function initRealtimeSyncChannel() {
  if (typeof window === 'undefined' || syncChannel) return;

  try {
    syncChannel = supabase.channel('hf_global_sync_v1', {
      config: {
        broadcast: { self: false },
      },
    });

    syncChannel
      .on('broadcast', { event: 'doc_mutation' }, ({ payload }) => {
        if (!payload || payload.senderId === CLIENT_INSTANCE_ID) return;
        const { colName, upserts, deletes } = payload;
        if (!colName) return;

        const map = getCollectionMapSync(colName);
        const dirty = getDirtyMap(colName);
        const deleted = getDeletedMap(colName);
        const rec = getRecentBroadcastMap(colName);
        const now = Date.now();
        let changed = false;

        if (upserts && typeof upserts === 'object') {
          for (const [docId, docData] of Object.entries(upserts)) {
            // Never overwrite an in-flight local edit or local deletion!
            if (dirty.has(docId) || deleted.has(docId)) continue;
            const revived = reviveDates(docData as Record<string, any>);
            map.set(docId, revived);
            rec.set(docId, { type: 'upsert', data: revived, ts: now });
            changed = true;
          }
        }

        if (Array.isArray(deletes)) {
          for (const docId of deletes) {
            if (dirty.has(docId) || deleted.has(docId)) continue;
            rec.set(docId, { type: 'delete', ts: now });
            if (map.has(docId)) {
              map.delete(docId);
              changed = true;
            }
          }
        }

        if (changed) {
          saveLocalCache(colName, map);
          notifyCollectionListeners(colName);
        }
      })
      .on('broadcast', { event: 'collection_persisted' }, ({ payload }) => {
        if (!payload || payload.senderId === CLIENT_INSTANCE_ID) return;
        const { colName } = payload;
        if (colName) {
          refreshCollectionFromRemote(colName).catch(() => {});
        }
      })
      .on('broadcast', { event: 'account_terminated' }, ({ payload }) => {
        if (!payload) return;
        for (const cb of Array.from(accountTerminationSubscribers)) {
          try {
            cb(payload);
          } catch (e) {
            console.error('Account termination listener error:', e);
          }
        }
      })
      .subscribe();
  } catch (err) {
    console.warn('Realtime channel init notice:', err);
  }
}

function broadcastDocMutation(
  colName: string,
  upserts?: Record<string, Record<string, any>>,
  deletes?: string[]
) {
  initRealtimeSyncChannel();
  if (!syncChannel) return;
  try {
    syncChannel
      .send({
        type: 'broadcast',
        event: 'doc_mutation',
        payload: {
          senderId: CLIENT_INSTANCE_ID,
          colName,
          upserts: upserts ? serializeDates(upserts) : undefined,
          deletes,
          ts: Date.now(),
        },
      })
      .catch(() => {});
  } catch {
    // ignore
  }
}

function broadcastCollectionPersisted(colName: string) {
  initRealtimeSyncChannel();
  if (!syncChannel) return;
  try {
    syncChannel
      .send({
        type: 'broadcast',
        event: 'collection_persisted',
        payload: {
          senderId: CLIENT_INSTANCE_ID,
          colName,
          ts: Date.now(),
        },
      })
      .catch(() => {});
  } catch {
    // ignore
  }
}

export function broadcastAccountTermination(payload: AccountTerminationPayload) {
  initRealtimeSyncChannel();
  for (const cb of Array.from(accountTerminationSubscribers)) {
    try {
      cb(payload);
    } catch {}
  }
  if (!syncChannel) return;
  try {
    syncChannel
      .send({
        type: 'broadcast',
        event: 'account_terminated',
        payload: {
          ...payload,
          senderId: CLIENT_INSTANCE_ID,
          ts: Date.now(),
        },
      })
      .catch(() => {});
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// Remote Collection Loading & Live Refresh
// ---------------------------------------------------------------------------

function applyDirtyOpOntoBase(
  remoteDoc: Record<string, any> | undefined,
  op: DirtyOp
): Record<string, any> {
  if (op.mode === 'merge' && op.patch && remoteDoc) {
    return reviveDates({
      ...reviveDates(remoteDoc),
      ...op.patch,
    });
  }
  return reviveDates(op.data);
}

function hasPendingLocalOps(colName: string): boolean {
  return getDirtyMap(colName).size > 0 || getDeletedMap(colName).size > 0;
}

export async function refreshCollectionFromRemote(colName: string): Promise<boolean> {
  // Never overwrite local memory while any local write/delete is pending, uploading, or inside CDN propagation cooldown
  if (
    pendingPersistTimers.has(colName) ||
    persistingCollections.has(colName) ||
    hasPendingLocalOps(colName) ||
    Date.now() - (lastLocalMutationAt.get(colName) || 0) < 5000 ||
    Date.now() - (lastSuccessfulPersistAt.get(colName) || 0) < 4000
  ) {
    return false;
  }

  try {
    const res = await downloadRemoteCollectionJson(colName, 1);
    if (res.status === 'error') return false;

    // Re-check guards after async fetch in case a local write occurred mid-download
    if (
      pendingPersistTimers.has(colName) ||
      persistingCollections.has(colName) ||
      hasPendingLocalOps(colName) ||
      Date.now() - (lastLocalMutationAt.get(colName) || 0) < 5000 ||
      Date.now() - (lastSuccessfulPersistAt.get(colName) || 0) < 4000
    ) {
      return false;
    }

    syncedFromRemoteCollections.add(colName);

    const map = getCollectionMapSync(colName);
    const nextMap = new Map<string, Record<string, any>>();
    for (const [docId, docData] of Object.entries(res.data)) {
      nextMap.set(docId, reviveDates(docData as Record<string, any>));
    }

    // Compare serialized snapshots before triggering listener re-renders
    const currentSnapshotObj: Record<string, any> = {};
    for (const [k, v] of map.entries()) currentSnapshotObj[k] = serializeDates(v);
    const nextSnapshotObj: Record<string, any> = {};
    for (const [k, v] of nextMap.entries()) nextSnapshotObj[k] = serializeDates(v);

    const currentJson = JSON.stringify(currentSnapshotObj);
    const nextJson = JSON.stringify(nextSnapshotObj);

    if (currentJson !== nextJson) {
      map.clear();
      for (const [k, v] of nextMap.entries()) {
        map.set(k, v);
      }
      lastRemoteJsonHash.set(colName, nextJson);
      saveLocalCache(colName, map);
      notifyCollectionListeners(colName);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function refreshAllCollectionsNow(): Promise<void> {
  // Always try to flush any unsynced local writes first before polling remote
  await flushAllPendingPersists().catch(() => {});

  const activeCols = new Set<string>([
    ...Array.from(listeners.keys()),
    'users',
    'shops',
  ]);
  await Promise.all(
    Array.from(activeCols).map((colName) => refreshCollectionFromRemote(colName))
  );
}

export async function flushAllPendingPersists(): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

  const colsWithPending = new Set<string>();
  for (const [colName, m] of dirtyDocs.entries()) {
    if (m.size > 0) colsWithPending.add(colName);
  }
  for (const [colName, m] of deletedDocIds.entries()) {
    if (m.size > 0) colsWithPending.add(colName);
  }

  if (colsWithPending.size === 0) return;

  await Promise.all(
    Array.from(colsWithPending).map((colName) => flushCollectionPersist(colName).catch(() => false))
  );
}

// Restore any unsaved pending writes from localStorage immediately on module load
if (typeof window !== 'undefined') {
  restorePendingOpsFromStorage();
  initRealtimeSyncChannel();

  // Immediately upload any entries that were pending before a page refresh / app restart
  setTimeout(() => {
    flushAllPendingPersists().catch(() => {});
  }, 300);

  // Poll active collections every 4 seconds & auto-retry any pending offline/failed writes
  setInterval(() => {
    flushAllPendingPersists().catch(() => {});
    if (document.visibilityState === 'visible') {
      refreshAllCollectionsNow().catch(() => {});
    }
  }, 4000);

  window.addEventListener('focus', () => {
    flushAllPendingPersists().catch(() => {});
    refreshAllCollectionsNow().catch(() => {});
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      flushAllPendingPersists().catch(() => {});
      refreshAllCollectionsNow().catch(() => {});
    } else {
      flushAllPendingPersists().catch(() => {});
    }
  });

  window.addEventListener('online', () => {
    flushAllPendingPersists()
      .then(() => refreshAllCollectionsNow())
      .catch(() => {});
  });

  window.addEventListener('pagehide', () => {
    flushAllPendingPersists().catch(() => {});
  });
}

async function ensureCollectionLoaded(colName: string): Promise<Map<string, Record<string, any>>> {
  initRealtimeSyncChannel();
  const map = getCollectionMapSync(colName);
  if (syncedFromRemoteCollections.has(colName)) {
    return map;
  }
  if (loadingPromises.has(colName)) {
    return loadingPromises.get(colName)!;
  }

  const promise = (async () => {
    try {
      const res = await downloadRemoteCollectionJson(colName, 3);
      if (res.status === 'ok' || res.status === 'not_found') {
        const dirty = getDirtyMap(colName);
        const deleted = getDeletedMap(colName);

        map.clear();
        for (const [docId, docData] of Object.entries(res.data)) {
          if (!deleted.has(docId)) {
            map.set(docId, reviveDates(docData as Record<string, any>));
          }
        }
        for (const [docId, op] of dirty.entries()) {
          if (!deleted.has(docId)) {
            map.set(docId, applyDirtyOpOntoBase(res.data[docId], op));
          }
        }

        saveLocalCache(colName, map);
        syncedFromRemoteCollections.add(colName);
        return map;
      }
      // On network error: keep localStorage cache intact and do NOT mark syncedFromRemoteCollections
      // so the next operation / poll retries downloading remote truth!
    } catch (err) {
      console.warn(`Supabase load notice for ${colName}:`, err);
    } finally {
      loadingPromises.delete(colName);
    }
    return map;
  })();

  loadingPromises.set(colName, promise);
  return promise;
}

// ---------------------------------------------------------------------------
// Serialized, Verified Per-Collection Persistence Queue
// ---------------------------------------------------------------------------

function dispatchShopDataChanged(colName: string) {
  if (typeof window !== 'undefined' && SHOP_DATA_COLLECTIONS.has(colName)) {
    window.dispatchEvent(
      new CustomEvent('hisaabflow_shop_data_changed', { detail: { collection: colName } })
    );
  }
}

async function persistCollectionPassToSupabase(colName: string): Promise<boolean> {
  const dirty = getDirtyMap(colName);
  const deleted = getDeletedMap(colName);
  if (dirty.size === 0 && deleted.size === 0) return true;

  // Snapshot exact pending operations (with their opSeq) being committed in this pass
  const committedDirty = new Map<string, DirtyOp>(dirty);
  const committedDeleted = new Map<string, DeletedOp>(deleted);
  const passTargetVersion = persistDirtyVersion.get(colName) || 0;

  // 1. Fetch latest authoritative remote collection FIRST so we NEVER overwrite changes from other devices/shops
  const remoteRes = await downloadRemoteCollectionJson(colName, 3);
  if (remoteRes.status === 'error') {
    // CRITICAL: Never blindly overwrite remote storage when download failed!
    // Leave pending ops intact in RAM + localStorage so automatic retry persists them safely once network recovers.
    console.warn(`Skipping upload for ${colName}: could not fetch latest remote state; queued for retry.`);
    return false;
  }

  syncedFromRemoteCollections.add(colName);
  pruneOldRecentBroadcasts(colName);
  const recentBroadcast = getRecentBroadcastMap(colName);

  // 2. Build merged authoritative map starting fresh from remote truth + active local mutations
  //    (Starting from remoteRes.data prevents stale local RAM from resurrecting deleted docs or dropping other shops' docs)
  const mergedMap = new Map<string, Record<string, any>>();

  for (const [docId, remoteDoc] of Object.entries(remoteRes.data)) {
    mergedMap.set(docId, reviveDates(remoteDoc as Record<string, any>));
  }

  // Preserve very recent Realtime broadcast upserts from sibling devices that may still be propagating to Storage
  for (const [docId, bOp] of recentBroadcast.entries()) {
    if (bOp.type === 'upsert' && bOp.data && !mergedMap.has(docId) && !committedDeleted.has(docId) && !deleted.has(docId)) {
      mergedMap.set(docId, reviveDates(bOp.data));
    }
  }

  // Apply committed + any newer dirty docs (merging patches onto latest remote doc when mode === 'merge')
  const affectedEmails = new Set<string>();

  for (const [docId, op] of committedDirty.entries()) {
    if (deleted.has(docId)) continue;
    const remoteDoc = remoteRes.data[docId];
    const finalDoc = applyDirtyOpOntoBase(remoteDoc, op);
    mergedMap.set(docId, finalDoc);
    const em = extractEmailFromDoc(finalDoc) || extractEmailFromDoc(remoteDoc);
    if (em) affectedEmails.add(em);
  }
  for (const [docId, op] of dirty.entries()) {
    if (deleted.has(docId)) continue;
    const remoteDoc = remoteRes.data[docId];
    const finalDoc = applyDirtyOpOntoBase(remoteDoc, op);
    mergedMap.set(docId, finalDoc);
    const em = extractEmailFromDoc(finalDoc) || extractEmailFromDoc(remoteDoc);
    if (em) affectedEmails.add(em);
  }

  // Apply committed + any newer deletions
  for (const [docId, delOp] of committedDeleted.entries()) {
    if (dirty.has(docId)) continue;
    const em = delOp.email || extractEmailFromDoc(remoteRes.data[docId]);
    if (em) affectedEmails.add(em);
    mergedMap.delete(docId);
  }
  for (const [docId, delOp] of deleted.entries()) {
    const em = delOp.email || extractEmailFromDoc(remoteRes.data[docId]);
    if (em) affectedEmails.add(em);
    mergedMap.delete(docId);
  }

  // Serialize master payload
  const plainObj: Record<string, any> = {};
  for (const [docId, docData] of mergedMap.entries()) {
    plainObj[docId] = serializeDates(docData);
  }

  const serializedMaster = JSON.stringify(plainObj, null, 2);

  // 3. Upload merged master collection JSON to Supabase Storage (`_db/{colName}.json`) with strict error verification & retries
  const uploadOk = await uploadStorageJsonVerified(`_db/${colName}.json`, serializedMaster, 4);
  if (!uploadOk) {
    // CRITICAL: Keep dirty/deleted intact in RAM + localStorage so next retry succeeds and poll never reverts!
    return false;
  }

  // 4. Upload SUCCEEDED! Update memoryStore, localStorage cache, and clear ONLY the exact opSeqs we committed
  const map = getCollectionMapSync(colName);
  map.clear();
  for (const [docId, docData] of mergedMap.entries()) {
    map.set(docId, docData);
  }

  for (const [docId, committedOp] of committedDirty.entries()) {
    const currentOp = dirty.get(docId);
    if (currentOp && currentOp.opSeq === committedOp.opSeq) {
      dirty.delete(docId);
    }
  }
  for (const [docId, committedDel] of committedDeleted.entries()) {
    const currentDel = deleted.get(docId);
    if (currentDel && currentDel.opSeq === committedDel.opSeq) {
      deleted.delete(docId);
    }
  }

  savePendingOpsToStorage(colName);
  saveLocalCache(colName, map);
  lastKnownRemoteDocCount.set(colName, mergedMap.size);
  lastRemoteJsonHash.set(colName, JSON.stringify(plainObj));
  lastSuccessfulPersistAt.set(colName, Date.now());
  if ((persistSyncedVersion.get(colName) || 0) < passTargetVersion) {
    persistSyncedVersion.set(colName, passTargetVersion);
  }

  // Notify local listeners if remote merge brought in sibling-device docs
  notifyCollectionListeners(colName);

  // Notify all other connected devices that remote storage is updated
  broadcastCollectionPersisted(colName);
  dispatchShopDataChanged(colName);

  // 5. Asynchronously mirror ONLY the affected shop email(s) to `shops/{email}/{colName}.json` in the background
  //    (Never blocks or delays master persistence or uploads unrelated shops!)
  if (affectedEmails.size > 0) {
    const emailSnapshots: Array<{ email: string; payload: string }> = [];
    for (const email of affectedEmails) {
      const docsForEmail: Record<string, any> = {};
      for (const [docId, clean] of Object.entries(plainObj)) {
        if (extractEmailFromDoc(clean) === email) {
          docsForEmail[docId] = clean;
        }
      }
      emailSnapshots.push({
        email,
        payload: JSON.stringify(docsForEmail, null, 2),
      });
    }

    // Fire-and-forget secondary per-email backup after master truth is already safely persisted
    Promise.all(
      emailSnapshots.map(({ email, payload }) =>
        uploadStorageJsonVerified(`shops/${email}/${colName}.json`, payload, 2).catch(() => false)
      )
    ).catch(() => {});
  }

  return true;
}

function startSerializedDrain(colName: string): Promise<boolean> {
  const existing = persistInFlight.get(colName);
  if (existing) return existing;

  const runner = (async () => {
    persistingCollections.add(colName);
    let succeeded = true;
    try {
      let passes = 0;
      while (passes < 12) {
        if (!hasPendingLocalOps(colName)) break;
        passes += 1;
        const ok = await persistCollectionPassToSupabase(colName);
        if (!ok) {
          succeeded = false;
          break;
        }
      }
    } catch (err) {
      console.warn(`Supabase persist error for ${colName}:`, err);
      succeeded = false;
    } finally {
      persistingCollections.delete(colName);
      persistInFlight.delete(colName);
    }
    return succeeded;
  })();

  persistInFlight.set(colName, runner);
  return runner;
}

async function flushCollectionPersist(colName: string, targetVersion?: number): Promise<boolean> {
  const map = getCollectionMapSync(colName);
  saveLocalCache(colName, map);

  // If browser is offline, data is already safely saved in localStorage pending queue; don't hang UI
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }

  const neededVer = targetVersion ?? (persistDirtyVersion.get(colName) || 0);

  // Run serialized drain until our targetVersion is synced (or a network error stops the loop for background retry)
  for (let guard = 0; guard < 4; guard++) {
    const ok = await startSerializedDrain(colName);
    if (!ok) return false;
    if ((persistSyncedVersion.get(colName) || 0) >= neededVer || !hasPendingLocalOps(colName)) {
      return true;
    }
  }
  return !hasPendingLocalOps(colName);
}

function notifyCollectionListeners(colName: string) {
  const subs = listeners.get(colName);
  if (!subs) return;
  for (const cb of Array.from(subs)) {
    try {
      cb();
    } catch (e) {
      console.error('Snapshot listener error:', e);
    }
  }
}

// ---------------------------------------------------------------------------
// Document Helpers
// ---------------------------------------------------------------------------

function generateId(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let id = '';
  for (let i = 0; i < 20; i++) {
    id += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return id;
}

function applyFieldMutations(
  existing: Record<string, any> | undefined,
  incoming: Record<string, any>,
  merge: boolean
): { full: Record<string, any>; patch: Record<string, any> } {
  const base = merge && existing ? { ...existing } : {};
  const patch: Record<string, any> = {};

  for (const [k, v] of Object.entries(incoming)) {
    if (v && typeof v === 'object' && v.__type === 'serverTimestamp') {
      const ts = new Date().toISOString();
      base[k] = ts;
      patch[k] = ts;
    } else if (v && typeof v === 'object' && v.__type === 'increment') {
      const currentVal = Number(base[k]) || 0;
      const nextVal = currentVal + (Number(v.delta) || 0);
      base[k] = nextVal;
      patch[k] = nextVal;
    } else if (v instanceof Date) {
      const iso = isNaN(v.getTime()) ? new Date().toISOString() : v.toISOString();
      base[k] = iso;
      patch[k] = iso;
    } else if (v !== undefined) {
      base[k] = v;
      patch[k] = v;
    }
  }
  return { full: base, patch };
}

function createDocSnapshot(id: string, data: Record<string, any> | undefined) {
  return {
    id,
    exists: () => Boolean(data),
    data: () => (data ? { ...data } : undefined),
  };
}

function evaluateQuery(
  map: Map<string, Record<string, any>>,
  constraints: QueryConstraint[]
) {
  let entries = Array.from(map.entries()).map(([id, data]) => ({
    id,
    data: { ...data },
  }));

  // 1. Apply where filters
  for (const c of constraints) {
    if (c.__type === 'where' && c.field) {
      const f = c.field;
      const op = c.op;
      const val = c.value;
      entries = entries.filter((item) => {
        const itemVal = item.data[f];
        if (op === '==') return itemVal === val;
        if (op === '!=') return itemVal !== val;
        if (op === '>') return itemVal > val;
        if (op === '>=') return itemVal >= val;
        if (op === '<') return itemVal < val;
        if (op === '<=') return itemVal <= val;
        if (op === 'in' && Array.isArray(val)) return val.includes(itemVal);
        if (op === 'array-contains' && Array.isArray(itemVal)) return itemVal.includes(val);
        return true;
      });
    }
  }

  // 2. Apply orderBy
  const orderConstraints = constraints.filter((c) => c.__type === 'orderBy' && c.field);
  if (orderConstraints.length > 0) {
    entries.sort((a, b) => {
      for (const oc of orderConstraints) {
        const f = oc.field!;
        const dir = oc.direction === 'desc' ? -1 : 1;
        const va = a.data[f];
        const vb = b.data[f];
        if (va === vb) continue;
        const da = typeof va === 'string' && !isNaN(Date.parse(va)) ? Date.parse(va) : va;
        const db = typeof vb === 'string' && !isNaN(Date.parse(vb)) ? Date.parse(vb) : vb;
        if (da > db) return 1 * dir;
        if (da < db) return -1 * dir;
      }
      return 0;
    });
  }

  // 3. Apply limit
  const limitConstraint = constraints.find((c) => c.__type === 'limit');
  if (limitConstraint && typeof limitConstraint.limitCount === 'number') {
    entries = entries.slice(0, limitConstraint.limitCount);
  }

  const docs = entries.map((e) => ({
    id: e.id,
    exists: () => true,
    data: () => ({ ...e.data }),
  }));

  return {
    docs,
    empty: docs.length === 0,
    size: docs.length,
    forEach: (cb: (d: (typeof docs)[0]) => void) => {
      docs.forEach(cb);
    },
  };
}

// ---------------------------------------------------------------------------
// Public Firestore-Compatible API Backed by Supabase
// ---------------------------------------------------------------------------

export function collection(_dbOrRef: any, name: string): CollectionRef {
  return { __type: 'collection', name };
}

export function doc(first: any, second?: string, third?: string): DocRef {
  if (first && first.__type === 'collection') {
    return {
      __type: 'doc',
      collectionName: first.name,
      id: second || generateId(),
    };
  }
  return {
    __type: 'doc',
    collectionName: second || 'default',
    id: third || generateId(),
  };
}

export function where(field: string, op: string, value: any): QueryConstraint {
  return { __type: 'where', field, op, value };
}

export function orderBy(field: string, direction: 'asc' | 'desc' = 'asc'): QueryConstraint {
  return { __type: 'orderBy', field, direction };
}

export function limit(limitCount: number): QueryConstraint {
  return { __type: 'limit', limitCount };
}

export function query(
  colOrQuery: CollectionRef | QueryRef,
  ...constraints: QueryConstraint[]
): QueryRef {
  if (colOrQuery.__type === 'query') {
    return {
      __type: 'query',
      collectionName: colOrQuery.collectionName,
      constraints: [...colOrQuery.constraints, ...constraints],
    };
  }
  return {
    __type: 'query',
    collectionName: colOrQuery.name,
    constraints,
  };
}

export async function getDoc(docRef: DocRef) {
  const map = await ensureCollectionLoaded(docRef.collectionName);
  const data = map.get(docRef.id);
  return createDocSnapshot(docRef.id, data);
}

export async function getDocs(colOrQuery: CollectionRef | QueryRef) {
  const colName =
    colOrQuery.__type === 'collection' ? colOrQuery.name : colOrQuery.collectionName;
  const constraints = colOrQuery.__type === 'query' ? colOrQuery.constraints : [];
  const map = await ensureCollectionLoaded(colName);
  return evaluateQuery(map, constraints);
}

export async function setDoc(
  docRef: DocRef,
  data: Record<string, any>,
  options?: { merge?: boolean }
) {
  const map = await ensureCollectionLoaded(docRef.collectionName);
  const existing = map.get(docRef.id);
  const isMerge = Boolean(options?.merge);
  const { full, patch } = applyFieldMutations(existing, data, isMerge);
  map.set(docRef.id, full);
  const ver = markDocDirty(
    docRef.collectionName,
    docRef.id,
    full,
    isMerge ? 'merge' : 'set',
    isMerge ? patch : undefined
  );
  saveLocalCache(docRef.collectionName, map);
  notifyCollectionListeners(docRef.collectionName);
  broadcastDocMutation(docRef.collectionName, { [docRef.id]: full });
  await flushCollectionPersist(docRef.collectionName, ver);
}

export async function addDoc(colRef: CollectionRef, data: Record<string, any>): Promise<DocRef> {
  const map = await ensureCollectionLoaded(colRef.name);
  const newId = generateId();
  const { full } = applyFieldMutations(undefined, data, false);
  map.set(newId, full);
  const ver = markDocDirty(colRef.name, newId, full, 'set');
  saveLocalCache(colRef.name, map);
  notifyCollectionListeners(colRef.name);
  broadcastDocMutation(colRef.name, { [newId]: full });
  await flushCollectionPersist(colRef.name, ver);
  return { __type: 'doc', collectionName: colRef.name, id: newId };
}

export async function updateDoc(docRef: DocRef, data: Record<string, any>) {
  const map = await ensureCollectionLoaded(docRef.collectionName);
  const existing = map.get(docRef.id) || {};
  const { full, patch } = applyFieldMutations(existing, data, true);
  map.set(docRef.id, full);
  const ver = markDocDirty(docRef.collectionName, docRef.id, full, 'merge', patch);
  saveLocalCache(docRef.collectionName, map);
  notifyCollectionListeners(docRef.collectionName);
  broadcastDocMutation(docRef.collectionName, { [docRef.id]: full });
  await flushCollectionPersist(docRef.collectionName, ver);
}

export async function deleteDoc(docRef: DocRef) {
  const map = await ensureCollectionLoaded(docRef.collectionName);
  const previous = map.get(docRef.id);
  map.delete(docRef.id);
  const ver = markDocDeleted(docRef.collectionName, docRef.id, previous);
  saveLocalCache(docRef.collectionName, map);
  notifyCollectionListeners(docRef.collectionName);
  broadcastDocMutation(docRef.collectionName, undefined, [docRef.id]);

  if (pgTableStatus.get(docRef.collectionName) !== false) {
    supabaseAdmin
      .from(docRef.collectionName)
      .delete()
      .eq('id', docRef.id)
      .then(() => {}, () => {});
  }

  await flushCollectionPersist(docRef.collectionName, ver);
}

export function onSnapshot(
  target: CollectionRef | QueryRef | DocRef,
  onNext: (snap: any) => void,
  onError?: (err: any) => void
) {
  initRealtimeSyncChannel();

  if (target.__type === 'doc') {
    const colName = target.collectionName;
    const emit = () => {
      const map = getCollectionMapSync(colName);
      onNext(createDocSnapshot(target.id, map.get(target.id)));
    };
    if (!listeners.has(colName)) listeners.set(colName, new Set());
    listeners.get(colName)!.add(emit);

    ensureCollectionLoaded(colName)
      .then(() => {
        emit();
        refreshCollectionFromRemote(colName).catch(() => {});
      })
      .catch((err) => onError?.(err));

    return () => {
      listeners.get(colName)?.delete(emit);
    };
  }

  const colName = target.__type === 'collection' ? target.name : target.collectionName;
  const constraints = target.__type === 'query' ? target.constraints : [];

  const emit = () => {
    const map = getCollectionMapSync(colName);
    const snap = evaluateQuery(map, constraints);
    onNext(snap);
  };

  if (!listeners.has(colName)) listeners.set(colName, new Set());
  listeners.get(colName)!.add(emit);

  ensureCollectionLoaded(colName)
    .then(() => {
      emit();
      refreshCollectionFromRemote(colName).catch(() => {});
    })
    .catch((err) => onError?.(err));

  return () => {
    listeners.get(colName)?.delete(emit);
  };
}

export function writeBatch(_db?: any) {
  const ops: Array<() => Promise<void>> = [];
  const touchedCollections = new Map<string, number>();
  const batchUpserts = new Map<string, Record<string, Record<string, any>>>();
  const batchDeletes = new Map<string, string[]>();

  return {
    set(docRef: DocRef, data: Record<string, any>, options?: { merge?: boolean }) {
      ops.push(async () => {
        const map = await ensureCollectionLoaded(docRef.collectionName);
        const existing = map.get(docRef.id);
        const isMerge = Boolean(options?.merge);
        const { full, patch } = applyFieldMutations(existing, data, isMerge);
        map.set(docRef.id, full);
        const ver = markDocDirty(
          docRef.collectionName,
          docRef.id,
          full,
          isMerge ? 'merge' : 'set',
          isMerge ? patch : undefined
        );
        touchedCollections.set(docRef.collectionName, ver);
        if (!batchUpserts.has(docRef.collectionName)) {
          batchUpserts.set(docRef.collectionName, {});
        }
        batchUpserts.get(docRef.collectionName)![docRef.id] = full;
      });
    },
    update(docRef: DocRef, data: Record<string, any>) {
      ops.push(async () => {
        const map = await ensureCollectionLoaded(docRef.collectionName);
        const existing = map.get(docRef.id) || {};
        const { full, patch } = applyFieldMutations(existing, data, true);
        map.set(docRef.id, full);
        const ver = markDocDirty(docRef.collectionName, docRef.id, full, 'merge', patch);
        touchedCollections.set(docRef.collectionName, ver);
        if (!batchUpserts.has(docRef.collectionName)) {
          batchUpserts.set(docRef.collectionName, {});
        }
        batchUpserts.get(docRef.collectionName)![docRef.id] = full;
      });
    },
    delete(docRef: DocRef) {
      ops.push(async () => {
        const map = await ensureCollectionLoaded(docRef.collectionName);
        const previous = map.get(docRef.id);
        map.delete(docRef.id);
        const ver = markDocDeleted(docRef.collectionName, docRef.id, previous);
        touchedCollections.set(docRef.collectionName, ver);
        if (!batchDeletes.has(docRef.collectionName)) {
          batchDeletes.set(docRef.collectionName, []);
        }
        batchDeletes.get(docRef.collectionName)!.push(docRef.id);
        if (pgTableStatus.get(docRef.collectionName) !== false) {
          supabaseAdmin
            .from(docRef.collectionName)
            .delete()
            .eq('id', docRef.id)
            .then(() => {}, () => {});
        }
      });
    },
    async commit() {
      for (const op of ops) {
        await op();
      }
      for (const colName of touchedCollections.keys()) {
        saveLocalCache(colName, getCollectionMapSync(colName));
        notifyCollectionListeners(colName);
        broadcastDocMutation(
          colName,
          batchUpserts.get(colName),
          batchDeletes.get(colName)
        );
      }
      await Promise.all(
        Array.from(touchedCollections.entries()).map(([colName, ver]) =>
          flushCollectionPersist(colName, ver)
        )
      );
    },
  };
}

/**
 * Completely deletes all shop data (mobiles, sales, bills, khata, khataTransactions,
 * expenses, backups, users, shops) and per-email storage files associated with a deleted account,
 * and broadcasts a real-time termination signal so any open mobile/laptop session is signed out immediately.
 */
export async function purgeAllShopDataForAccount(
  email?: string,
  uid?: string,
  shopId?: string
): Promise<void> {
  const cleanEmail = (email || '').toLowerCase().trim();
  const derivedShopId = shopId || (uid ? `shop_${uid.slice(0, 8)}` : '');

  // 0. Clear local PIN keys for this deleted email immediately
  if (cleanEmail) {
    pinLockService.clearPinForEmail(cleanEmail);
  }

  // 1. Broadcast immediate real-time account termination to all connected devices
  broadcastAccountTermination({
    email: cleanEmail || undefined,
    uid: uid || undefined,
    shopId: derivedShopId || undefined,
    reason: 'deleted',
  });

  const dataCollections = [
    'mobiles',
    'sales',
    'bills',
    'khata',
    'khataTransactions',
    'suppliers',
    'supplierTransactions',
    'imeiClaims',
    'expenses',
    'backups',
    'users',
    'shops',
  ];

  for (const colName of dataCollections) {
    try {
      const map = await ensureCollectionLoaded(colName);
      const removedIds: string[] = [];
      let lastVer = 0;

      for (const [docId, docData] of Array.from(map.entries())) {
        const docEmail = String(
          docData?.userEmail || docData?.ownerEmail || docData?.email || ''
        )
          .toLowerCase()
          .trim();
        const matchesEmail = cleanEmail && docEmail === cleanEmail;
        const matchesUid =
          uid && (docData?.userId === uid || docData?.ownerUid === uid || docData?.uid === uid || docId === uid);
        const matchesShopId = derivedShopId && docData?.shopId === derivedShopId;

        if (matchesEmail || matchesUid || matchesShopId) {
          map.delete(docId);
          lastVer = markDocDeleted(colName, docId, docData);
          removedIds.push(docId);
          if (pgTableStatus.get(colName) !== false) {
            supabaseAdmin.from(colName).delete().eq('id', docId).then(() => {}, () => {});
          }
        }
      }

      if (removedIds.length > 0) {
        saveLocalCache(colName, map);
        notifyCollectionListeners(colName);
        broadcastDocMutation(colName, undefined, removedIds);
        await flushCollectionPersist(colName, lastVer);
      }
    } catch {
      // ignore individual collection errors
    }
  }

  // Also remove the per-email folder files inside `shop-assets/shops/{email}/`
  if (cleanEmail) {
    const safeEmail = cleanEmail.replace(/[^a-z0-9@._-]/g, '_');
    const pathsToRemove = [
      ...dataCollections.map((c) => `shops/${safeEmail}/${c}.json`),
      `shops/${safeEmail}/backup.json`,
    ];
    try {
      await supabaseAdmin.storage.from(SUPABASE_BUCKET).remove(pathsToRemove);
    } catch {
      // ignore storage cleanup warning
    }
  }
}

/**
 * Deletes only business/store records (mobiles, sales, bills, khata, expenses, suppliers, backups)
 * for an account while keeping the user account (`users`) and shop profile (`shops`) active.
 * Satisfies Google Play Console's "Delete data without deleting account" requirement.
 */
export async function purgeShopRecordsOnly(
  email?: string,
  uid?: string,
  shopId?: string
): Promise<number> {
  const cleanEmail = (email || '').toLowerCase().trim();
  const derivedShopId = shopId || (uid ? `shop_${uid.slice(0, 8)}` : '');
  let totalDeleted = 0;

  const businessDataCollections = [
    'mobiles',
    'sales',
    'bills',
    'khata',
    'khataTransactions',
    'suppliers',
    'supplierTransactions',
    'imeiClaims',
    'expenses',
    'backups',
  ];

  for (const colName of businessDataCollections) {
    try {
      const map = await ensureCollectionLoaded(colName);
      const removedIds: string[] = [];
      let lastVer = 0;

      for (const [docId, docData] of Array.from(map.entries())) {
        const docEmail = String(
          docData?.userEmail || docData?.ownerEmail || docData?.email || ''
        )
          .toLowerCase()
          .trim();
        const matchesEmail = cleanEmail && docEmail === cleanEmail;
        const matchesUid =
          uid && (docData?.userId === uid || docData?.ownerUid === uid || docData?.uid === uid);
        const matchesShopId = derivedShopId && docData?.shopId === derivedShopId;

        if (matchesEmail || matchesUid || matchesShopId) {
          map.delete(docId);
          lastVer = markDocDeleted(colName, docId, docData);
          removedIds.push(docId);
          totalDeleted++;
          if (pgTableStatus.get(colName) !== false) {
            supabaseAdmin.from(colName).delete().eq('id', docId).then(() => {}, () => {});
          }
        }
      }

      if (removedIds.length > 0) {
        saveLocalCache(colName, map);
        notifyCollectionListeners(colName);
        broadcastDocMutation(colName, undefined, removedIds);
        await flushCollectionPersist(colName, lastVer);
      }
    } catch {
      // ignore individual collection errors
    }
  }

  return totalDeleted;
}
