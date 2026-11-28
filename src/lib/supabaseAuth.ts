import { initializeApp, getApps, getApp } from 'real-firebase/app';
import {
  getAuth as getRealFirebaseAuth,
  GoogleAuthProvider as RealGoogleAuthProvider,
  signInWithPopup as realSignInWithPopup,
} from 'real-firebase/auth';
import firebaseAppletConfig from '../../firebase-applet-config.json';
import { supabase, supabaseAdmin } from './supabase';

export interface User {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL?: string | null;
  isAnonymous: boolean;
  refreshToken?: string;
  reload: () => Promise<void>;
}

const ACTIVE_USER_STORAGE_KEY = 'hf_active_supabase_user_v1';
const REAL_GOOGLE_AUTH_APP_NAME = 'hisaabflow-google-signin-bridge';
const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
const authSubscribers = new Set<(user: User | null) => void>();

function getRealFirebaseAuthInstance() {
  const existing = getApps().find((a) => a.name === REAL_GOOGLE_AUTH_APP_NAME);
  const app = existing || initializeApp(firebaseAppletConfig, REAL_GOOGLE_AUTH_APP_NAME);
  return getRealFirebaseAuth(app);
}

let gisLoadPromise: Promise<void> | null = null;
function loadGisScript(): Promise<void> {
  if (typeof window !== 'undefined' && (window as any).google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GIS_SCRIPT_SRC}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('Failed to load Google script')));
      return;
    }
    const script = document.createElement('script');
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new Error('Failed to load Google Sign-In script'));
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

async function authenticateWithGisFallback(customScopes: string[]): Promise<{
  email: string;
  displayName: string | null;
  photoURL: string | null;
  accessToken: string;
}> {
  await loadGisScript();
  const google = (window as any).google;
  const clientId = (firebaseAppletConfig as any).oAuthClientId;
  if (!google?.accounts?.oauth2 || !clientId) {
    throw new Error('Google OAuth client is not available.');
  }

  const scopeList = Array.from(new Set(['openid', 'email', 'profile', ...customScopes])).join(' ');

  const accessToken: string = await new Promise((resolve, reject) => {
    const tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: scopeList,
      prompt: 'select_account',
      callback: (resp: any) => {
        if (resp?.error) {
          reject(new Error(resp.error_description || resp.error || 'Google login cancelled'));
          return;
        }
        if (resp?.access_token) {
          resolve(resp.access_token);
        } else {
          reject(new Error('No access token returned from Google.'));
        }
      },
      error_callback: (err: any) => {
        reject(new Error(err?.message || 'Google sign-in popup was closed.'));
      },
    });
    tokenClient.requestAccessToken({ prompt: 'select_account' });
  });

  const profileRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!profileRes.ok) {
    throw new Error('Failed to fetch Google account profile.');
  }
  const profile = await profileRes.json();
  if (!profile?.email) {
    throw new Error('Google account did not provide an email address.');
  }

  return {
    email: String(profile.email).toLowerCase().trim(),
    displayName: profile.name || profile.given_name || profile.email.split('@')[0] || null,
    photoURL: profile.picture || null,
    accessToken,
  };
}

async function syncGoogleUserToSupabaseAuth(
  email: string,
  displayName: string | null,
  photoURL: string | null,
  fallbackId?: string
): Promise<any> {
  const cleanEmail = email.toLowerCase().trim();
  const resolvedName = displayName || cleanEmail.split('@')[0] || 'Shop Owner';

  try {
    const { data: listData } = await supabaseAdmin.auth.admin.listUsers({
      page: 1,
      perPage: 1000,
    });
    const existing = listData?.users?.find(
      (u: any) => (u.email || '').toLowerCase().trim() === cleanEmail
    );

    if (existing) {
      const updatedMeta = {
        ...existing.user_metadata,
        full_name: existing.user_metadata?.full_name || resolvedName,
        display_name: existing.user_metadata?.display_name || resolvedName,
        name: existing.user_metadata?.name || resolvedName,
        avatar_url: photoURL || existing.user_metadata?.avatar_url || null,
      };
      const { data: updated } = await supabaseAdmin.auth.admin.updateUserById(existing.id, {
        email_confirm: true,
        user_metadata: updatedMeta,
      });
      return updated?.user || { ...existing, user_metadata: updatedMeta };
    }

    // Create new Supabase Auth user for first-time Google Sign-Up / Sign-In
    const randomPassword = `Gf_${Math.random().toString(36).slice(2, 10)}_${Date.now()}!9A`;
    const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
      email: cleanEmail,
      password: randomPassword,
      email_confirm: true,
      user_metadata: {
        full_name: resolvedName,
        display_name: resolvedName,
        name: resolvedName,
        avatar_url: photoURL || null,
        provider: 'google',
      },
    });

    if (!createErr && created?.user) {
      return created.user;
    }
  } catch (err) {
    console.warn('Supabase Auth sync warning for Google user:', err);
  }

  // Fallback user object if Admin API is temporarily unreachable
  return {
    id: fallbackId || `google_${cleanEmail.replace(/[^a-z0-9]/g, '_')}`,
    email: cleanEmail,
    user_metadata: {
      full_name: resolvedName,
      display_name: resolvedName,
      name: resolvedName,
      avatar_url: photoURL || null,
    },
    is_anonymous: false,
  };
}

export function isStandardUuid(uid: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uid);
}

function notifyAuthSubscribers(user: User | null) {
  auth.currentUser = user;
  for (const cb of authSubscribers) {
    try {
      cb(user);
    } catch (e) {
      console.error('Auth subscriber error:', e);
    }
  }
}

function savePersistedUser(user: User | null) {
  try {
    if (!user || user.isAnonymous) {
      localStorage.removeItem(ACTIVE_USER_STORAGE_KEY);
      return;
    }
    localStorage.setItem(
      ACTIVE_USER_STORAGE_KEY,
      JSON.stringify({
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        photoURL: user.photoURL || null,
        refreshToken: user.refreshToken || user.uid,
      })
    );
  } catch {
    // ignore storage errors
  }
}

export function getPersistedUser(): User | null {
  try {
    const raw = localStorage.getItem(ACTIVE_USER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.uid) return null;
    return createUserObject(
      {
        id: parsed.uid,
        email: parsed.email,
        user_metadata: {
          full_name: parsed.displayName,
          avatar_url: parsed.photoURL,
        },
        is_anonymous: false,
      },
      parsed.refreshToken
    );
  } catch {
    return null;
  }
}

function createUserObject(sbUser: any, refreshToken?: string): User {
  const displayName =
    sbUser?.user_metadata?.full_name ||
    sbUser?.user_metadata?.display_name ||
    sbUser?.user_metadata?.name ||
    null;

  const userObj: User = {
    uid: sbUser.id,
    email: sbUser.email || null,
    displayName,
    photoURL: sbUser?.user_metadata?.avatar_url || null,
    isAnonymous: Boolean(sbUser.is_anonymous),
    refreshToken: refreshToken || sbUser.id,
    reload: async () => {
      if (!isStandardUuid(sbUser.id)) return;
      const { data, error } = await supabaseAdmin.auth.admin.getUserById(sbUser.id);
      if (error || !data?.user) {
        const err: any = new Error('User not found in Supabase Authentication');
        err.code = 'auth/user-not-found';
        throw err;
      }
      userObj.email = data.user.email || userObj.email;
      userObj.displayName =
        data.user.user_metadata?.full_name ||
        data.user.user_metadata?.display_name ||
        data.user.user_metadata?.name ||
        userObj.displayName;
      savePersistedUser(userObj);
    },
  };

  return userObj;
}

export const auth = {
  currentUser: getPersistedUser(),
};

export function getAuth(_app?: any) {
  return auth;
}

export function onAuthStateChanged(
  _authInstance: any,
  callback: (user: User | null) => void
): () => void {
  authSubscribers.add(callback);

  // 1. Immediately emit persisted user if present so UI never gets stuck on login
  const persisted = getPersistedUser();
  if (persisted) {
    auth.currentUser = persisted;
    callback(persisted);

    // Verify in background that the persisted user was not deleted from Supabase Auth
    if (
      persisted.uid &&
      persisted.uid !== 'master_admin' &&
      !persisted.uid.startsWith('anon_') &&
      isStandardUuid(persisted.uid)
    ) {
      supabaseAdmin.auth.admin
        .getUserById(persisted.uid)
        .then(({ data, error }) => {
          const isDeleted =
            (error && (error.status === 404 || error.message?.toLowerCase().includes('not found'))) ||
            (!error && !data?.user);
          if (isDeleted) {
            savePersistedUser(null);
            supabase.auth.signOut().catch(() => {});
            notifyAuthSubscribers(null);
          }
        })
        .catch(() => {});
    }
  }

  // 2. Check Supabase session in background
  supabase.auth.getSession().then(({ data }) => {
    if (!authSubscribers.has(callback)) return;
    if (data?.session?.user) {
      const uid = data.session.user.id;
      supabaseAdmin.auth.admin
        .getUserById(uid)
        .then(({ data: adminData, error: adminErr }) => {
          const isDeleted =
            (adminErr &&
              (adminErr.status === 404 || adminErr.message?.toLowerCase().includes('not found'))) ||
            (!adminErr && !adminData?.user);
          if (isDeleted) {
            savePersistedUser(null);
            supabase.auth.signOut().catch(() => {});
            notifyAuthSubscribers(null);
            return;
          }
          const mapped = createUserObject(data.session!.user, data.session!.refresh_token);
          savePersistedUser(mapped);
          auth.currentUser = mapped;
          callback(mapped);
        })
        .catch(() => {
          const mapped = createUserObject(data.session!.user, data.session!.refresh_token);
          savePersistedUser(mapped);
          auth.currentUser = mapped;
          callback(mapped);
        });
    } else if (!getPersistedUser()) {
      auth.currentUser = null;
      callback(null);
    }
  });

  // 3. Listen to Supabase auth changes
  const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
    if (!authSubscribers.has(callback)) return;
    if (session?.user) {
      const mapped = createUserObject(session.user, session.refresh_token);
      savePersistedUser(mapped);
      auth.currentUser = mapped;
      callback(mapped);
    } else if (event === 'SIGNED_OUT' && !getPersistedUser()) {
      auth.currentUser = null;
      callback(null);
    }
  });

  return () => {
    authSubscribers.delete(callback);
    listener?.subscription?.unsubscribe();
  };
}

export async function signInWithEmailAndPassword(
  _authInstance: any,
  email: string,
  password: string
): Promise<{ user: User }> {
  const cleanEmail = email.trim().toLowerCase();

  let { data, error } = await supabase.auth.signInWithPassword({
    email: cleanEmail,
    password,
  });

  // If the account exists in Supabase Auth with an unconfirmed email, auto-confirm via Admin API and retry
  if (error && error.message?.toLowerCase().includes('email not confirmed')) {
    const { data: listData } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    const target = listData?.users?.find((u: any) => (u.email || '').toLowerCase() === cleanEmail);
    if (target) {
      await supabaseAdmin.auth.admin.updateUserById(target.id, { email_confirm: true });
      const retry = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });
      data = retry.data;
      error = retry.error;
    }
  }

  if (error || !data?.user) {
    const err: any = new Error(error?.message || 'Invalid email or password.');
    err.code = 'auth/invalid-credential';
    throw err;
  }

  const mapped = createUserObject(data.user, data.session?.refresh_token);
  savePersistedUser(mapped);
  notifyAuthSubscribers(mapped);
  return { user: mapped };
}

export async function createUserWithEmailAndPassword(
  _authInstance: any,
  email: string,
  password: string
): Promise<{ user: User }> {
  const cleanEmail = email.trim().toLowerCase();

  if (!password || password.length < 6) {
    const err: any = new Error('Password must be at least 6 characters.');
    err.code = 'auth/weak-password';
    throw err;
  }

  // Create user via Supabase Admin API with email_confirm: true so shop owners can log in immediately
  const { data: createdData, error: createError } = await supabaseAdmin.auth.admin.createUser({
    email: cleanEmail,
    password,
    email_confirm: true,
  });

  if (createError) {
    const msg = createError.message?.toLowerCase() || '';
    const isAlreadyRegistered =
      msg.includes('already') || msg.includes('registered') || msg.includes('exists');

    if (isAlreadyRegistered) {
      // 1. Try signing in directly if the user typed their existing password on the Sign Up tab
      const directSignIn = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });
      if (!directSignIn.error && directSignIn.data?.user) {
        const mapped = createUserObject(
          directSignIn.data.user,
          directSignIn.data.session?.refresh_token
        );
        savePersistedUser(mapped);
        notifyAuthSubscribers(mapped);
        return { user: mapped };
      }

      // 2. Check if the account in Supabase Auth is an unconfirmed or Google/orphaned account
      try {
        const { data: listData } = await supabaseAdmin.auth.admin.listUsers({
          page: 1,
          perPage: 1000,
        });
        const existingUser = listData?.users?.find(
          (u: any) => (u.email || '').toLowerCase().trim() === cleanEmail
        );
        if (existingUser) {
          // Check if a shop user doc exists in local cache; if not or if they set a password for their Google account, update password & confirm
          let hasActivePasswordUser = false;
          try {
            const rawUsers = localStorage.getItem('sb_col_cache_v1_users');
            if (rawUsers) {
              const parsedUsers = JSON.parse(rawUsers);
              if (parsedUsers && parsedUsers[existingUser.id] && existingUser.user_metadata?.provider !== 'google') {
                hasActivePasswordUser = true;
              }
            }
          } catch {
            // ignore
          }

          if (!hasActivePasswordUser) {
            const { data: updatedUser } = await supabaseAdmin.auth.admin.updateUserById(
              existingUser.id,
              {
                password,
                email_confirm: true,
              }
            );
            const retrySignIn = await supabase.auth.signInWithPassword({
              email: cleanEmail,
              password,
            });
            const sbUser = retrySignIn.data?.user || updatedUser?.user || existingUser;
            const mapped = createUserObject(sbUser, retrySignIn.data?.session?.refresh_token);
            savePersistedUser(mapped);
            notifyAuthSubscribers(mapped);
            return { user: mapped };
          }
        }
      } catch {
        // fall through to standard error
      }
    }

    const err: any = new Error(createError.message || 'Could not create account.');
    if (isAlreadyRegistered) {
      err.code = 'auth/email-already-in-use';
    } else if (msg.includes('password')) {
      err.code = 'auth/weak-password';
    } else {
      err.code = 'auth/invalid-email';
    }
    throw err;
  }

  // Sign in immediately to establish the active browser session
  const { data: signInData } = await supabase.auth.signInWithPassword({
    email: cleanEmail,
    password,
  });

  const sbUser = signInData?.user || createdData.user;
  if (!sbUser) {
    const err: any = new Error('Account created, please sign in.');
    err.code = 'auth/invalid-credential';
    throw err;
  }

  const mapped = createUserObject(sbUser, signInData?.session?.refresh_token);
  savePersistedUser(mapped);
  notifyAuthSubscribers(mapped);
  return { user: mapped };
}

export async function updateProfile(
  user: User,
  profile: { displayName?: string | null; photoURL?: string | null }
): Promise<void> {
  if (profile.displayName !== undefined) {
    user.displayName = profile.displayName;
  }
  if (profile.photoURL !== undefined) {
    user.photoURL = profile.photoURL;
  }

  savePersistedUser(user);
  notifyAuthSubscribers(user);

  if (!isStandardUuid(user.uid)) return;

  try {
    await supabaseAdmin.auth.admin.updateUserById(user.uid, {
      user_metadata: {
        full_name: user.displayName,
        display_name: user.displayName,
        name: user.displayName,
        avatar_url: user.photoURL,
      },
    });
  } catch (e) {
    console.warn('Supabase updateProfile warning:', e);
  }
}

export async function signOut(_authInstance?: any): Promise<void> {
  savePersistedUser(null);
  notifyAuthSubscribers(null);
  await supabase.auth.signOut().catch(() => {});
}

export async function signInAnonymously(_authInstance?: any): Promise<{ user: User }> {
  const anonUser: User = {
    uid: 'anon_' + Date.now(),
    email: null,
    displayName: 'Anonymous',
    isAnonymous: true,
    reload: async () => {},
  };
  return { user: anonUser };
}

export class GoogleAuthProvider {
  public scopes: string[] = [];
  public customParams: Record<string, string> = {};

  addScope(scope: string) {
    this.scopes.push(scope);
  }

  setCustomParameters(params: Record<string, string>) {
    this.customParams = { ...this.customParams, ...params };
  }

  static credentialFromResult(result: any): { accessToken?: string } | null {
    if (result?.credential?.accessToken) {
      return { accessToken: result.credential.accessToken };
    }
    if (result?.session?.provider_token) {
      return { accessToken: result.session.provider_token };
    }
    return null;
  }
}

export async function signInWithPopup(
  _authInstance: any,
  provider?: GoogleAuthProvider
): Promise<{ user: User; credential?: { accessToken?: string } }> {
  const requestedScopes = provider?.scopes || [];

  try {
    const realAuth = getRealFirebaseAuthInstance();
    const realProvider = new RealGoogleAuthProvider();
    for (const s of requestedScopes) {
      realProvider.addScope(s);
    }
    realProvider.setCustomParameters({
      prompt: 'select_account',
      ...(provider?.customParams || {}),
    });

    const result = await realSignInWithPopup(realAuth, realProvider);
    const credential = RealGoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken || undefined;
    const fbUser = result.user;
    const email = (fbUser?.email || '').toLowerCase().trim();

    if (!email) {
      throw new Error('Google sign-in did not return an email address.');
    }

    const sbUser = await syncGoogleUserToSupabaseAuth(
      email,
      fbUser.displayName || email.split('@')[0],
      fbUser.photoURL || null,
      fbUser.uid
    );

    const mapped = createUserObject(sbUser, accessToken || sbUser.id);
    savePersistedUser(mapped);
    notifyAuthSubscribers(mapped);
    return {
      user: mapped,
      credential: { accessToken },
    };
  } catch (firebaseErr: any) {
    const errCode = firebaseErr?.code || '';
    const errMsg = (firebaseErr?.message || '').toLowerCase();

    // If user explicitly closed the popup, report a clean cancellation message
    if (
      errCode === 'auth/popup-closed-by-user' ||
      errCode === 'auth/cancelled-popup-request' ||
      errMsg.includes('popup-closed-by-user')
    ) {
      const cancelErr: any = new Error('Google sign-in popup was closed. Please try again.');
      cancelErr.code = 'auth/popup-closed-by-user';
      throw cancelErr;
    }

    // Fallback to Google Identity Services OAuth2 popup if Firebase Auth popup encountered a domain/config issue
    try {
      const gisUser = await authenticateWithGisFallback(requestedScopes);
      const sbUser = await syncGoogleUserToSupabaseAuth(
        gisUser.email,
        gisUser.displayName,
        gisUser.photoURL
      );
      const mapped = createUserObject(sbUser, gisUser.accessToken || sbUser.id);
      savePersistedUser(mapped);
      notifyAuthSubscribers(mapped);
      return {
        user: mapped,
        credential: { accessToken: gisUser.accessToken },
      };
    } catch (gisErr: any) {
      const finalErr: any = new Error(
        gisErr?.message || firebaseErr?.message || 'Google Sign-In could not be completed.'
      );
      finalErr.code = firebaseErr?.code || 'auth/popup-closed-by-user';
      throw finalErr;
    }
  }
}
