import React, { useEffect, useRef, useState } from 'react';
import * as faceapi from '@vladmandic/face-api';
import {
  Fingerprint,
  ScanFace,
  KeyRound,
  Volume2,
  VolumeX,
} from 'lucide-react';

// User-attached Hacker Notification Sound MP3
export const HACKER_NOTIFICATION_SOUND_URL =
  '/assets/aistudio/notification-process-complete-slava-pogorelsky-1-00-03_0e701a99.mp3';

// ── 4-MODE CUSTOMIZABLE CYBER THEME SYSTEM ──

export type CyberThemeId = 'emerald' | 'crimson' | 'gold' | 'cyan';

export interface CyberThemePalette {
  id: CyberThemeId;
  name: string;
  shortLabel: string;
  primary: string;
  primaryHover: string;
  primaryRgb: string;
  secondary: string;
  secondaryHover: string;
  secondaryRgb: string;
  bgDark: string;
  bgPanel: string;
  bgElevated: string;
  border: string;
  hueRotateDeg: number;
}

export const CYBER_THEMES: Record<CyberThemeId, CyberThemePalette> = {
  emerald: {
    id: 'emerald',
    name: 'Emerald Matrix',
    shortLabel: 'MATRIX',
    primary: '#00E599',
    primaryHover: '#34D399',
    primaryRgb: '0, 229, 153',
    secondary: '#38BDF8',
    secondaryHover: '#7DD3FC',
    secondaryRgb: '56, 189, 248',
    bgDark: '#05080D',
    bgPanel: '#080D14',
    bgElevated: '#0D1722',
    border: '#142830',
    hueRotateDeg: 110,
  },
  crimson: {
    id: 'crimson',
    name: 'Red Alert / DEFCON 1',
    shortLabel: 'DEFCON 1',
    primary: '#FF2A5F',
    primaryHover: '#FB7185',
    primaryRgb: '255, 42, 95',
    secondary: '#FF7A45',
    secondaryHover: '#FDBA74',
    secondaryRgb: '255, 122, 69',
    bgDark: '#090406',
    bgPanel: '#11070B',
    bgElevated: '#1C0B12',
    border: '#2E131D',
    hueRotateDeg: 320,
  },
  gold: {
    id: 'gold',
    name: 'Cyberpunk Gold',
    shortLabel: 'VIP GOLD',
    primary: '#F59E0B',
    primaryHover: '#FBBF24',
    primaryRgb: '245, 158, 11',
    secondary: '#FDE047',
    secondaryHover: '#FEF08A',
    secondaryRgb: '253, 224, 71',
    bgDark: '#090703',
    bgPanel: '#120E06',
    bgElevated: '#1D1609',
    border: '#2E2310',
    hueRotateDeg: 15,
  },
  cyan: {
    id: 'cyan',
    name: 'Ghost Ice',
    shortLabel: 'GHOST ICE',
    primary: '#00F0FF',
    primaryHover: '#67E8F9',
    primaryRgb: '0, 240, 255',
    secondary: '#818CF8',
    secondaryHover: '#A5B4FC',
    secondaryRgb: '129, 140, 248',
    bgDark: '#030811',
    bgPanel: '#07101E',
    bgElevated: '#0D1B30',
    border: '#142B47',
    hueRotateDeg: 155,
  },
};

export function getCyberThemePalette(themeId?: CyberThemeId | string): CyberThemePalette {
  if (themeId && themeId in CYBER_THEMES) {
    return CYBER_THEMES[themeId as CyberThemeId];
  }
  return CYBER_THEMES.emerald;
}

/**
 * Injects scoped CSS rules so every Super Admin card, button, border, glow,
 * and badge inside `.sa-theme-scope` dynamically switches between the 4 Tactical Modes.
 */
export const CyberThemeStyleInjector: React.FC<{ themeId?: CyberThemeId }> = ({ themeId }) => {
  const t = getCyberThemePalette(themeId);
  if (t.id === 'emerald') return null;

  const css = `
    .sa-theme-scope {
      --sa-primary: ${t.primary};
      --sa-primary-rgb: ${t.primaryRgb};
      --sa-secondary: ${t.secondary};
      --sa-secondary-rgb: ${t.secondaryRgb};
      --sa-bg-dark: ${t.bgDark};
      --sa-bg-panel: ${t.bgPanel};
      --sa-border: ${t.border};
    }
    .sa-theme-scope .text-\\[\\#00E599\\] { color: ${t.primary} !important; }
    .sa-theme-scope .text-\\[\\#38BDF8\\] { color: ${t.secondary} !important; }
    .sa-theme-scope .bg-\\[\\#00E599\\] { background-color: ${t.primary} !important; }
    .sa-theme-scope .hover\\:bg-\\[\\#34D399\\]:hover { background-color: ${t.primaryHover} !important; }
    .sa-theme-scope .hover\\:bg-\\[\\#00E599\\]:hover { background-color: ${t.primary} !important; }
    .sa-theme-scope .bg-\\[\\#38BDF8\\] { background-color: ${t.secondary} !important; }
    .sa-theme-scope .hover\\:bg-\\[\\#7DD3FC\\]:hover { background-color: ${t.secondaryHover} !important; }
    .sa-theme-scope .bg-\\[\\#00E599\\]\\/10 { background-color: rgba(${t.primaryRgb}, 0.12) !important; }
    .sa-theme-scope .bg-\\[\\#00E599\\]\\/15 { background-color: rgba(${t.primaryRgb}, 0.16) !important; }
    .sa-theme-scope .hover\\:bg-\\[\\#00E599\\]\\/25:hover { background-color: rgba(${t.primaryRgb}, 0.26) !important; }
    .sa-theme-scope .bg-\\[\\#38BDF8\\]\\/10 { background-color: rgba(${t.secondaryRgb}, 0.12) !important; }
    .sa-theme-scope .bg-\\[\\#38BDF8\\]\\/15 { background-color: rgba(${t.secondaryRgb}, 0.16) !important; }
    .sa-theme-scope .hover\\:bg-\\[\\#38BDF8\\]\\/25:hover { background-color: rgba(${t.secondaryRgb}, 0.26) !important; }
    .sa-theme-scope .bg-\\[\\#05080D\\] { background-color: ${t.bgDark} !important; }
    .sa-theme-scope .bg-\\[\\#080D14\\] { background-color: ${t.bgPanel} !important; }
    .sa-theme-scope .bg-\\[\\#070C12\\] { background-color: ${t.bgDark} !important; }
    .sa-theme-scope .bg-\\[\\#080F17\\] { background-color: ${t.bgPanel} !important; }
    .sa-theme-scope .hover\\:bg-\\[\\#0D1722\\]:hover,
    .sa-theme-scope .hover\\:bg-\\[\\#0D1A26\\]:hover { background-color: ${t.bgElevated} !important; }
    .sa-theme-scope .border-\\[\\#142830\\] { border-color: ${t.border} !important; }
    .sa-theme-scope .divide-\\[\\#142830\\] > :not([hidden]) ~ :not([hidden]) { border-color: ${t.border} !important; }
    .sa-theme-scope .border-\\[\\#00E599\\] { border-color: ${t.primary} !important; }
    .sa-theme-scope .border-\\[\\#00E599\\]\\/30,
    .sa-theme-scope .border-\\[\\#00E599\\]\\/40,
    .sa-theme-scope .border-\\[\\#00E599\\]\\/50,
    .sa-theme-scope .border-\\[\\#00E599\\]\\/60 { border-color: rgba(${t.primaryRgb}, 0.45) !important; }
    .sa-theme-scope .border-\\[\\#38BDF8\\]\\/30,
    .sa-theme-scope .border-\\[\\#38BDF8\\]\\/40,
    .sa-theme-scope .border-\\[\\#38BDF8\\]\\/50 { border-color: rgba(${t.secondaryRgb}, 0.45) !important; }
    .sa-theme-scope .focus\\:border-\\[\\#00E599\\]:focus { border-color: ${t.primary} !important; }
    .sa-theme-scope .focus\\:border-\\[\\#38BDF8\\]:focus { border-color: ${t.secondary} !important; }
  `;

  return <style>{css}</style>;
};

export const CyberThemeSelector: React.FC<{
  activeTheme: CyberThemeId;
  onSelectTheme: (theme: CyberThemeId) => void;
}> = ({ activeTheme, onSelectTheme }) => {
  const modes: CyberThemeId[] = ['emerald', 'crimson', 'gold', 'cyan'];

  return (
    <div
      className="inline-flex items-center gap-1 p-1 rounded-md bg-[#05080D] border border-[#142830]"
      title="Switch Tactical Cyber Theme"
    >
      {modes.map((mId) => {
        const p = CYBER_THEMES[mId];
        const isActive = activeTheme === mId;
        return (
          <button
            key={mId}
            type="button"
            onClick={() => onSelectTheme(mId)}
            title={p.name}
            className={`px-2 py-1 rounded text-[10px] font-bold tracking-wider transition-all flex items-center gap-1.5 cursor-pointer shrink-0 ${
              isActive
                ? 'text-slate-100 bg-white/10 shadow-xs'
                : 'text-slate-400 hover:text-slate-200'
            }`}
            style={{
              border: isActive ? `1px solid ${p.primary}` : '1px solid transparent',
            }}
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{
                backgroundColor: p.primary,
                boxShadow: isActive ? `0 0 8px ${p.primary}` : 'none',
              }}
            />
            <span className="hidden sm:inline">{p.shortLabel}</span>
          </button>
        );
      })}
    </div>
  );
};

// ── ADMIN SECURITY CONFIG & REAL HARDWARE WEBAUTHN CREDENTIALS ──

export interface AdminSecurityConfig {
  biometricGateEnabled: boolean;
  fingerprintEnrolled: boolean;
  fingerprintHash?: string;
  fingerprintEnrolledAt?: string;
  /** Base64URL-encoded WebAuthn Hardware Credential ID from Phone/Device Platform Fingerprint Sensor */
  webauthnCredentialId?: string;
  faceEnrolled: boolean;
  faceHash?: string;
  faceEnrolledAt?: string;
  /** Real 128-D ResNet-34 Deep Neural Embedding (NO image ever saved) */
  faceDescriptor?: number[];
  /** Multi-frame ResNet-34 reference bank for consistent owner verification */
  faceSamples?: number[][];
  voiceGreetingEnabled: boolean;
  emergencyPasscode: string;
  cyberTheme?: CyberThemeId;
  updatedAt?: string;
}

export const DEFAULT_ADMIN_SECURITY_CONFIG: AdminSecurityConfig = {
  biometricGateEnabled: true,
  fingerprintEnrolled: false,
  fingerprintHash: '',
  webauthnCredentialId: '',
  faceEnrolled: false,
  faceHash: '',
  faceDescriptor: [],
  faceSamples: [],
  voiceGreetingEnabled: true,
  emergencyPasscode: '0101',
  cyberTheme: 'emerald',
};

const LOCAL_STORAGE_SEC_KEY = 'hisaabflow_admin_biometric_config_v2';

export function isHardwareWebAuthnHash(hash?: string): boolean {
  return Boolean(hash && hash.startsWith('WEBAUTHN_HW_'));
}

export function isResNet34Hash(hash?: string): boolean {
  return Boolean(hash && hash.startsWith('RESNET34_'));
}

export function hasEnrolledBiometrics(cfg: AdminSecurityConfig): boolean {
  const fpValid =
    cfg.fingerprintEnrolled &&
    isHardwareWebAuthnHash(cfg.fingerprintHash) &&
    Boolean(cfg.webauthnCredentialId);
  const faceValid =
    cfg.faceEnrolled &&
    isResNet34Hash(cfg.faceHash) &&
    Array.isArray(cfg.faceDescriptor) &&
    cfg.faceDescriptor.length === 128;
  return Boolean(fpValid || faceValid);
}

export function loadLocalAdminSecurityConfig(): AdminSecurityConfig {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_SEC_KEY);
    if (!raw) return DEFAULT_ADMIN_SECURITY_CONFIG;
    const parsed = JSON.parse(raw);
    const fpValid =
      Boolean(parsed.fingerprintEnrolled) &&
      isHardwareWebAuthnHash(parsed.fingerprintHash) &&
      Boolean(parsed.webauthnCredentialId);
    const faceIsResNet =
      Boolean(parsed.faceEnrolled) &&
      isResNet34Hash(parsed.faceHash) &&
      Array.isArray(parsed.faceDescriptor) &&
      parsed.faceDescriptor.length === 128;

    return {
      ...DEFAULT_ADMIN_SECURITY_CONFIG,
      ...parsed,
      fingerprintEnrolled: fpValid,
      faceEnrolled: faceIsResNet,
      cyberTheme: parsed.cyberTheme && CYBER_THEMES[parsed.cyberTheme as CyberThemeId]
        ? parsed.cyberTheme
        : 'emerald',
    };
  } catch {
    return DEFAULT_ADMIN_SECURITY_CONFIG;
  }
}

export function saveLocalAdminSecurityConfig(cfg: AdminSecurityConfig) {
  try {
    const cleanPayload: AdminSecurityConfig = {
      biometricGateEnabled: cfg.biometricGateEnabled,
      fingerprintEnrolled: cfg.fingerprintEnrolled,
      fingerprintHash: cfg.fingerprintHash || '',
      fingerprintEnrolledAt: cfg.fingerprintEnrolledAt,
      webauthnCredentialId: cfg.webauthnCredentialId || '',
      faceEnrolled: cfg.faceEnrolled,
      faceHash: cfg.faceHash || '',
      faceEnrolledAt: cfg.faceEnrolledAt,
      faceDescriptor: cfg.faceDescriptor || [],
      faceSamples: cfg.faceSamples || [],
      voiceGreetingEnabled: cfg.voiceGreetingEnabled,
      emergencyPasscode: cfg.emergencyPasscode,
      cyberTheme: cfg.cyberTheme || 'emerald',
      updatedAt: cfg.updatedAt,
    };
    localStorage.setItem(LOCAL_STORAGE_SEC_KEY, JSON.stringify(cleanPayload));
  } catch {
    // ignore storage quota errors
  }
}

// ── REAL MOBILE/DEVICE HARDWARE FINGERPRINT SENSOR (WEBAUTHN PLATFORM AUTHENTICATOR) ──

function uint8ArrayToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUint8Array(base64Url: string): Uint8Array {
  const padded = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const base64 = padded + '='.repeat(padLen);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function generateRandomChallenge(byteLength = 32): Uint8Array {
  const arr = new Uint8Array(byteLength);
  if (window.crypto && window.crypto.getRandomValues) {
    window.crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < byteLength; i++) {
      arr[i] = Math.floor(Math.random() * 256);
    }
  }
  return arr;
}

/**
 * Triggers the Mobile Phone's or Laptop's physical Hardware Fingerprint Sensor
 * (Android Biometric Prompt / TouchID / Windows Hello) to register a hardware passkey.
 */
export async function enrollDeviceHardwareFingerprint(): Promise<{
  success: boolean;
  credentialId?: string;
  hash?: string;
  errorMsg?: string;
}> {
  try {
    if (
      typeof window === 'undefined' ||
      !window.PublicKeyCredential ||
      !navigator.credentials ||
      !navigator.credentials.create
    ) {
      return {
        success: false,
        errorMsg: 'HARDWARE_SENSOR_UNSUPPORTED_ON_THIS_BROWSER',
      };
    }

    const challenge = generateRandomChallenge(32);
    const userId = new TextEncoder().encode('hisaabflow_superadmin_master_root');

    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge: challenge.buffer as ArrayBuffer,
        rp: {
          name: 'HisaabFlow Super Admin Vault',
          id: window.location.hostname,
        },
        user: {
          id: userId.buffer as ArrayBuffer,
          name: 'threadsandtailsshop@gmail.com',
          displayName: 'Master Super Admin',
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 }, // ES256
          { type: 'public-key', alg: -257 }, // RS256
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 60000,
        attestation: 'none',
      },
    })) as PublicKeyCredential | null;

    if (!credential || !credential.rawId) {
      return {
        success: false,
        errorMsg: 'HARDWARE_FINGERPRINT_NOT_CAPTURED',
      };
    }

    const credentialId = uint8ArrayToBase64Url(new Uint8Array(credential.rawId));
    const shortId = credentialId.replace(/[^A-Za-z0-9]/g, '').slice(0, 10).toUpperCase();
    const hash = `WEBAUTHN_HW_${shortId}`;

    return {
      success: true,
      credentialId,
      hash,
    };
  } catch (err: any) {
    return {
      success: false,
      errorMsg: err?.name === 'NotAllowedError'
        ? 'HARDWARE_FINGERPRINT_REJECTED_OR_CANCELLED'
        : 'HARDWARE_FINGERPRINT_SENSOR_ERROR',
    };
  }
}

/**
 * Triggers the Mobile Phone's physical Hardware Fingerprint Sensor to verify
 * that the finger touching the hardware sensor is the enrolled phone owner.
 * If a brother or cousin touches the hardware sensor, the OS hardware rejects it!
 */
export async function verifyDeviceHardwareFingerprint(
  enrolledCredentialId?: string
): Promise<{
  verified: boolean;
  errorMsg?: string;
}> {
  try {
    if (!enrolledCredentialId) {
      return {
        verified: false,
        errorMsg: 'NO_HARDWARE_FINGERPRINT_ENROLLED',
      };
    }

    if (
      typeof window === 'undefined' ||
      !window.PublicKeyCredential ||
      !navigator.credentials ||
      !navigator.credentials.get
    ) {
      return {
        verified: false,
        errorMsg: 'HARDWARE_SENSOR_UNAVAILABLE',
      };
    }

    const challenge = generateRandomChallenge(32);
    const rawIdBytes = base64UrlToUint8Array(enrolledCredentialId);

    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge: challenge.buffer as ArrayBuffer,
        rpId: window.location.hostname,
        allowCredentials: [
          {
            type: 'public-key',
            id: rawIdBytes.buffer as ArrayBuffer,
            transports: ['internal', 'hybrid'],
          },
        ],
        userVerification: 'required',
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;

    if (!assertion || !assertion.rawId) {
      return {
        verified: false,
        errorMsg: 'HARDWARE_FINGERPRINT_MISMATCH',
      };
    }

    const returnedId = uint8ArrayToBase64Url(new Uint8Array(assertion.rawId));
    if (returnedId !== enrolledCredentialId) {
      return {
        verified: false,
        errorMsg: 'CREDENTIAL_ID_MISMATCH',
      };
    }

    return { verified: true };
  } catch {
    return {
      verified: false,
      errorMsg: 'HARDWARE_FINGERPRINT_DENIED',
    };
  }
}

// ── SINGLETON NON-REPEATING HACKER NOTIFICATION MP3 + DEEP MALE ROBOTIC VOICE ENGINE ──

let singletonNotificationAudio: HTMLAudioElement | null = null;
let lastNotificationPlayTimestamp = 0;

export function stopHackerNotificationSound() {
  try {
    if (singletonNotificationAudio) {
      singletonNotificationAudio.pause();
      singletonNotificationAudio.currentTime = 0;
    }
  } catch {
    // ignore audio reset errors
  }
}

export function playHackerNotificationSound(volume = 0.85, playbackRate = 1.0) {
  try {
    const now = Date.now();
    if (now - lastNotificationPlayTimestamp < 650) {
      return;
    }
    lastNotificationPlayTimestamp = now;

    if (!singletonNotificationAudio) {
      singletonNotificationAudio = new Audio(HACKER_NOTIFICATION_SOUND_URL);
      singletonNotificationAudio.loop = false;
    } else {
      singletonNotificationAudio.pause();
      singletonNotificationAudio.currentTime = 0;
    }

    singletonNotificationAudio.volume = Math.min(1, Math.max(0, volume));
    singletonNotificationAudio.playbackRate = playbackRate;
    singletonNotificationAudio.play().catch(() => {});
  } catch {
    // ignore audio playback restrictions
  }
}

export function playBiometricTone(
  freq = 920,
  durationSec = 0.055,
  type: OscillatorType = 'sine',
  volume = 0.055
) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const win = window as unknown as { __hfAdminAudioCtx?: AudioContext };
    if (!win.__hfAdminAudioCtx) {
      win.__hfAdminAudioCtx = new AudioCtx();
    }
    const ctx = win.__hfAdminAudioCtx;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);

    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(volume, ctx.currentTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + durationSec + 0.015);
  } catch {
    // ignore audio context restrictions
  }
}

export function playAccessGrantedSound() {
  playHackerNotificationSound(0.88, 1.0);
}

export function playAccessDeniedSound() {
  stopHackerNotificationSound();
  playBiometricTone(280, 0.16, 'sawtooth', 0.11);
  setTimeout(() => playBiometricTone(220, 0.18, 'sawtooth', 0.11), 170);
  setTimeout(() => playBiometricTone(175, 0.26, 'sawtooth', 0.12), 350);
}

// ── STRICT DEEP MASCULINE MAN VOICE SELECTOR FOR MOBILE PHONES (ANDROID & IOS) AND DESKTOP ──

const FEMALE_VOICE_KEYWORDS = [
  'female',
  'woman',
  'girl',
  'samantha',
  'victoria',
  'karen',
  'moira',
  'tessa',
  'serena',
  'veena',
  'fiona',
  'zira',
  'hazel',
  'susan',
  'linda',
  'catherine',
  'heera',
  'aria',
  'jenny',
  'sonia',
  'libby',
  'natasha',
  'clara',
  'nicky',
  'allison',
  'ava',
  'Nicky',
  'siri female',
  'en-us-x-sfg',
  'en-us-x-iob',
  'en-us-x-tpf',
  'en-gb-x-gba',
  'en-gb-x-rjs#female',
  'en-in-x-end',
];

const CONFIRMED_MALE_VOICE_KEYWORDS = [
  'male',
  'man',
  'daniel',
  'alex',
  'david',
  'mark',
  'fred',
  'oliver',
  'ARTHUR',
  'arthur',
  'aaron',
  'gordon',
  'rishi',
  'thomas',
  'james',
  'ryan',
  'guy',
  'christopher',
  'eric',
  'steffan',
  'roger',
  'liam',
  'conor',
  'prabhat',
  'en-us-x-iom',
  'en-us-x-tpd',
  'en-us-x-iol',
  'en-gb-x-gbd',
  'en-gb-x-rjs',
  'en-in-x-ene',
  'en-au-x-aud',
];

function isKnownFemaleVoice(v: SpeechSynthesisVoice): boolean {
  const descriptor = `${v.name} ${v.voiceURI}`.toLowerCase();
  if (descriptor.includes('google us english') && !descriptor.includes('male')) {
    return true;
  }
  return FEMALE_VOICE_KEYWORDS.some((kw) => descriptor.includes(kw.toLowerCase()));
}

function isConfirmedMaleVoice(v: SpeechSynthesisVoice): boolean {
  const descriptor = `${v.name} ${v.voiceURI}`.toLowerCase();
  if (isKnownFemaleVoice(v)) return false;
  return CONFIRMED_MALE_VOICE_KEYWORDS.some((kw) => descriptor.includes(kw.toLowerCase()));
}

function selectConfirmedMaleVoice(voices: SpeechSynthesisVoice[]): {
  voice: SpeechSynthesisVoice | null;
  isGuaranteedMale: boolean;
} {
  if (!voices || voices.length === 0) {
    return { voice: null, isGuaranteedMale: false };
  }

  const enMale = voices.find(
    (v) => v.lang.toLowerCase().startsWith('en') && isConfirmedMaleVoice(v)
  );
  if (enMale) {
    return { voice: enMale, isGuaranteedMale: true };
  }

  const anyMale = voices.find((v) => isConfirmedMaleVoice(v));
  if (anyMale) {
    return { voice: anyMale, isGuaranteedMale: true };
  }

  const nonFemaleEn = voices.find(
    (v) => v.lang.toLowerCase().startsWith('en') && !isKnownFemaleVoice(v)
  );
  if (nonFemaleEn) {
    return { voice: nonFemaleEn, isGuaranteedMale: false };
  }

  const nonFemaleAny = voices.find((v) => !isKnownFemaleVoice(v));
  if (nonFemaleAny) {
    return { voice: nonFemaleAny, isGuaranteedMale: false };
  }

  return { voice: voices[0], isGuaranteedMale: false };
}

function playMaleVocoderBassPulse(durationMs = 1400) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const win = window as unknown as { __hfAdminAudioCtx?: AudioContext };
    if (!win.__hfAdminAudioCtx) {
      win.__hfAdminAudioCtx = new AudioCtx();
    }
    const ctx = win.__hfAdminAudioCtx;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const durSec = Math.min(2.4, Math.max(0.4, durationMs / 1000));
    const osc = ctx.createOscillator();
    const subOsc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(98, ctx.currentTime);
    subOsc.type = 'triangle';
    subOsc.frequency.setValueAtTime(65, ctx.currentTime);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(240, ctx.currentTime);

    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.028, ctx.currentTime + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + durSec);

    osc.connect(filter);
    subOsc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(ctx.currentTime);
    subOsc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + durSec + 0.02);
    subOsc.stop(ctx.currentTime + durSec + 0.02);
  } catch {
    // ignore audio restrictions
  }
}

export function speakHackerVoice(
  text: string,
  enabled = true,
  onStart?: () => void,
  onEnd?: () => void
) {
  if (!enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onEnd?.();
    return;
  }

  try {
    window.speechSynthesis.cancel();

    const triggerWithLoadedVoices = (voicesList: SpeechSynthesisVoice[]) => {
      const utterance = new SpeechSynthesisUtterance(text);
      const { voice, isGuaranteedMale } = selectConfirmedMaleVoice(voicesList);

      if (voice) {
        utterance.voice = voice;
      }

      utterance.pitch = isGuaranteedMale ? 0.52 : 0.32;
      utterance.rate = isGuaranteedMale ? 0.92 : 0.88;
      utterance.volume = 1;

      utterance.onstart = () => {
        playMaleVocoderBassPulse(Math.max(900, text.length * 55));
        onStart?.();
      };
      utterance.onend = () => onEnd?.();
      utterance.onerror = () => onEnd?.();

      window.speechSynthesis.speak(utterance);
    };

    const existingVoices = window.speechSynthesis.getVoices();
    if (existingVoices && existingVoices.length > 0) {
      triggerWithLoadedVoices(existingVoices);
    } else {
      let handled = false;
      const handleVoicesChanged = () => {
        if (handled) return;
        handled = true;
        window.speechSynthesis.removeEventListener('voiceschanged', handleVoicesChanged);
        triggerWithLoadedVoices(window.speechSynthesis.getVoices());
      };
      window.speechSynthesis.addEventListener('voiceschanged', handleVoicesChanged);
      setTimeout(() => {
        if (!handled) {
          handled = true;
          window.speechSynthesis.removeEventListener('voiceschanged', handleVoicesChanged);
          triggerWithLoadedVoices(window.speechSynthesis.getVoices());
        }
      }, 280);
    }
  } catch {
    onEnd?.();
  }
}

// ── REAL PRE-TRAINED DEEP LEARNING NEURAL NETWORK ENGINE (@vladmandic/face-api ResNet-34 + 68-Point Landmarks) ──

const FACE_API_MODELS_PATH = '/models/face-api';
let neuralModelsLoaded = false;
let neuralModelsLoadingPromise: Promise<boolean> | null = null;

export async function ensureNeuralFaceModelsLoaded(): Promise<boolean> {
  if (neuralModelsLoaded) return true;
  if (neuralModelsLoadingPromise) return neuralModelsLoadingPromise;

  neuralModelsLoadingPromise = (async () => {
    try {
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(FACE_API_MODELS_PATH),
        faceapi.nets.faceLandmark68TinyNet.loadFromUri(FACE_API_MODELS_PATH),
        faceapi.nets.faceRecognitionNet.loadFromUri(FACE_API_MODELS_PATH),
      ]);
      neuralModelsLoaded = true;
      return true;
    } catch (err) {
      console.error('Failed to load ResNet-34 neural face models:', err);
      neuralModelsLoadingPromise = null;
      return false;
    }
  })();

  return neuralModelsLoadingPromise;
}

export interface LiveNeuralFaceAnalysis {
  faceDetected: boolean;
  ocularLock: boolean;
  descriptor: number[];
  landmarks68: { x: number; y: number }[];
  faceCenter: { x: number; y: number };
  boxScore: number;
}

export async function analyzeVideoWithDeepNeuralNet(
  video: HTMLVideoElement
): Promise<LiveNeuralFaceAnalysis> {
  const empty: LiveNeuralFaceAnalysis = {
    faceDetected: false,
    ocularLock: false,
    descriptor: [],
    landmarks68: [],
    faceCenter: { x: 0.5, y: 0.5 },
    boxScore: 0,
  };

  if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
    return empty;
  }

  const loaded = await ensureNeuralFaceModelsLoaded();
  if (!loaded) return empty;

  try {
    const detection = await faceapi
      .detectSingleFace(
        video,
        new faceapi.TinyFaceDetectorOptions({
          inputSize: 224,
          scoreThreshold: 0.45,
        })
      )
      .withFaceLandmarks(true)
      .withFaceDescriptor();

    if (!detection) {
      return empty;
    }

    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const box = detection.detection.box;
    const centerX = 1 - (box.x + box.width / 2) / vw;
    const centerY = (box.y + box.height / 2) / vh;

    const rawPts = detection.landmarks.positions;
    const normalizedLandmarks = rawPts.map((pt) => ({
      x: 1 - pt.x / vw,
      y: pt.y / vh,
    }));

    const leftEye = detection.landmarks.getLeftEye();
    const rightEye = detection.landmarks.getRightEye();
    const nose = detection.landmarks.getNose();
    const hasOcularTriangle = leftEye.length >= 4 && rightEye.length >= 4 && nose.length >= 4;

    return {
      faceDetected: true,
      ocularLock: hasOcularTriangle,
      descriptor: Array.from(detection.descriptor),
      landmarks68: normalizedLandmarks,
      faceCenter: { x: centerX, y: centerY },
      boxScore: detection.detection.score,
    };
  } catch {
    return empty;
  }
}

export function computeResNet34EuclideanDistance(a: number[], b: number[]): number {
  if (!a || !b || a.length !== 128 || b.length !== 128) return 1.5;
  let sumSq = 0;
  for (let i = 0; i < 128; i++) {
    const diff = a[i] - b[i];
    sumSq += diff * diff;
  }
  return Math.sqrt(sumSq);
}

export function evaluateBestResNet34Distance(
  enrolledConfig: AdminSecurityConfig,
  liveDescriptor: number[]
): { minDistance: number; avgDistance: number } {
  const candidates: number[][] = [];

  if (Array.isArray(enrolledConfig.faceSamples)) {
    for (const s of enrolledConfig.faceSamples) {
      if (Array.isArray(s) && s.length === 128) {
        candidates.push(s);
      }
    }
  }
  if (
    Array.isArray(enrolledConfig.faceDescriptor) &&
    enrolledConfig.faceDescriptor.length === 128
  ) {
    candidates.push(enrolledConfig.faceDescriptor);
  }

  if (candidates.length === 0 || liveDescriptor.length !== 128) {
    return { minDistance: 1.5, avgDistance: 1.5 };
  }

  const distances = candidates.map((ref) => computeResNet34EuclideanDistance(ref, liveDescriptor));
  const minDistance = Math.min(...distances);
  const avgDistance = distances.reduce((acc, v) => acc + v, 0) / distances.length;

  return { minDistance, avgDistance };
}

export function verifyResNet34DistanceReadings(
  distanceReadings: number[]
): { passed: boolean; bestDistance: number; similarityPct: number } {
  if (distanceReadings.length === 0) {
    return { passed: false, bestDistance: 1.5, similarityPct: 0 };
  }

  const sorted = [...distanceReadings].sort((a, b) => a - b);
  const bestDistance = sorted[0];
  const topCount = Math.min(3, sorted.length);
  const topAvgDistance =
    sorted.slice(0, topCount).reduce((acc, d) => acc + d, 0) / topCount;

  const passed = bestDistance <= 0.43 && topAvgDistance <= 0.46;
  const similarityPct = Math.max(
    0,
    Math.min(99.9, Number(((1 - bestDistance * 0.72) * 100).toFixed(1)))
  );

  return { passed, bestDistance, similarityPct };
}

export function averageResNetDescriptors(samples: number[][]): number[] {
  if (samples.length === 0) return [];
  const len = samples[0].length;
  const avg = new Array(len).fill(0);
  for (const s of samples) {
    for (let i = 0; i < len; i++) {
      avg[i] += s[i] / samples.length;
    }
  }
  let norm = 0;
  for (let i = 0; i < len; i++) norm += avg[i] * avg[i];
  norm = Math.sqrt(norm) || 1;
  return avg.map((v) => Number((v / norm).toFixed(6)));
}

export function pickKeySamples(samples: number[][]): number[][] {
  if (samples.length <= 5) return samples;
  const indices = [
    0,
    Math.floor(samples.length * 0.25),
    Math.floor(samples.length * 0.5),
    Math.floor(samples.length * 0.75),
    samples.length - 1,
  ];
  return indices.map((idx) => samples[idx]);
}

// ── 1. FULL-SCREEN MATTE BLACK "ACCESS GRANTED" / "ACCESS DENIED" VERDICT SCREEN WITH MANUAL HACKER BUTTONS ──

export interface BiometricVerdictState {
  status: 'granted' | 'denied';
  method: 'fingerprint' | 'face' | 'passcode';
  detail?: string;
  similarityPct?: number;
}

interface BiometricVerdictOverlayProps {
  verdict: BiometricVerdictState | null;
  themeId?: CyberThemeId;
  onDismiss: () => void;
}

export const BiometricVerdictOverlay: React.FC<BiometricVerdictOverlayProps> = ({
  verdict,
  themeId,
  onDismiss,
}) => {
  if (!verdict) return null;
  const isGranted = verdict.status === 'granted';
  const theme = getCyberThemePalette(themeId);

  return (
    <div
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center p-6 font-mono select-none"
      style={{ backgroundColor: theme.bgDark }}
    >
      <div className="flex flex-col items-center justify-center text-center space-y-6 sm:space-y-8 max-w-lg w-full">
        <h1
          className={`text-3xl sm:text-7xl font-black tracking-[0.2em] sm:tracking-[0.25em] uppercase leading-tight ${
            isGranted ? '' : 'text-rose-500 drop-shadow-[0_0_35px_rgba(244,63,94,0.75)] animate-pulse'
          }`}
          style={
            isGranted
              ? {
                  color: theme.primary,
                  filter: `drop-shadow(0 0 35px rgba(${theme.primaryRgb}, 0.75))`,
                }
              : undefined
          }
        >
          {isGranted ? 'ACCESS GRANTED' : 'ACCESS DENIED'}
        </h1>

        {verdict.detail && (
          <p className="text-xs sm:text-sm font-bold tracking-widest uppercase text-slate-400">
            {verdict.detail}
          </p>
        )}

        <button
          type="button"
          onClick={onDismiss}
          className={`w-full sm:w-auto px-8 py-4 sm:py-3.5 rounded-lg text-xs sm:text-sm font-black tracking-[0.22em] uppercase border-2 transition-all cursor-pointer ${
            isGranted
              ? 'bg-[#00E599]/15 hover:bg-[#00E599] text-[#00E599] hover:text-[#05080D] border-[#00E599]'
              : 'bg-rose-500/15 hover:bg-rose-500 text-rose-400 hover:text-[#05080D] border-rose-500 shadow-[0_0_30px_rgba(244,63,94,0.35)]'
          }`}
        >
          {isGranted ? '[ ENTER TO PANEL ]' : '[ TRY AGAIN ]'}
        </button>
      </div>
    </div>
  );
};

// ── 2. 3D HOLOGRAPHIC 0/1 BINARY HUMAN FACE CANVAS (DYNAMICALLY THEMED) ──

interface BinaryFaceAICanvasProps {
  isSpeaking: boolean;
  themeId?: CyberThemeId;
  onClickFace?: () => void;
}

interface BinaryFacePoint {
  x: number;
  y: number;
  z: number;
  bit: '0' | '1';
  region: 'cranium' | 'eye_visor' | 'nose' | 'mouth' | 'jaw' | 'cheek';
  size: number;
  bright: boolean;
}

export const BinaryFaceAICanvas: React.FC<BinaryFaceAICanvasProps> = ({
  isSpeaking,
  themeId = 'emerald',
  onClickFace,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const facePointsRef = useRef<BinaryFacePoint[]>([]);
  const rainColsRef = useRef<
    { xRatio: number; y: number; speed: number; bits: string[]; alpha: number; size: number }[]
  >([]);

  if (facePointsRef.current.length === 0) {
    const pts: BinaryFacePoint[] = [];
    for (let v = -1.22; v <= 1.22; v += 0.068) {
      let maxU = Math.sqrt(Math.max(0, 1 - (v / 1.24) * (v / 1.24)));
      if (v > 0.25) {
        maxU *= Math.max(0.32, 1 - (v - 0.25) * 0.52);
      }

      for (let u = -maxU; u <= maxU; u += 0.072) {
        const normU = maxU > 0 ? u / maxU : 0;
        let z = Math.sqrt(Math.max(0.05, 1 - normU * normU - (v / 1.26) * (v / 1.26))) * 0.85;
        let region: BinaryFacePoint['region'] = 'cranium';
        let bright = false;

        if (v > -0.36 && v < -0.18 && Math.abs(u) < 0.72) {
          z += 0.12 * Math.cos((u / 0.72) * (Math.PI / 2));
          bright = true;
        }

        const leftEyeDist = Math.hypot((u + 0.34) / 0.24, (v + 0.08) / 0.13);
        const rightEyeDist = Math.hypot((u - 0.34) / 0.24, (v + 0.08) / 0.13);
        if (leftEyeDist < 1.05 || rightEyeDist < 1.05) {
          region = 'eye_visor';
          if (
            (leftEyeDist > 0.72 && leftEyeDist < 1.05) ||
            (rightEyeDist > 0.72 && rightEyeDist < 1.05) ||
            leftEyeDist < 0.28 ||
            rightEyeDist < 0.28
          ) {
            bright = true;
            z += 0.08;
          } else {
            z -= 0.09;
          }
        }

        if (Math.abs(u) < 0.16 && v >= -0.14 && v <= 0.42) {
          region = 'nose';
          const noseRidge = (1 - Math.abs(u) / 0.16) * (0.18 + (v + 0.14) * 0.25);
          z += noseRidge;
          bright = true;
        }

        if (v > 0.02 && v < 0.38 && Math.abs(u) > 0.24 && Math.abs(u) < 0.75) {
          region = 'cheek';
          z += 0.06;
        }

        if (Math.abs(u) < 0.32 && v > 0.54 && v < 0.78) {
          region = 'mouth';
          z += 0.09 * Math.cos((u / 0.32) * (Math.PI / 2));
          bright = true;
        }

        if (v >= 0.78) {
          region = 'jaw';
        }

        const hash = Math.abs(Math.round(u * 1000 + v * 2000));
        pts.push({
          x: u,
          y: v,
          z,
          bit: hash % 2 === 0 ? '1' : '0',
          region,
          size: bright ? 12.5 : 10,
          bright,
        });
      }
    }
    facePointsRef.current = pts;
  }

  if (rainColsRef.current.length === 0) {
    const cols = [];
    for (let i = 0; i < 28; i++) {
      const bits: string[] = [];
      for (let j = 0; j < 20; j++) {
        bits.push((i + j) % 2 === 0 ? '1' : '0');
      }
      cols.push({
        xRatio: (i + 0.5) / 28,
        y: (i * 29) % 220,
        speed: 0.45 + (i % 5) * 0.16,
        bits,
        alpha: i > 7 && i < 20 ? 0.32 : 0.16,
        size: i % 3 === 0 ? 13 : 10,
      });
    }
    rainColsRef.current = cols;
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const palette = getCyberThemePalette(themeId);
    let animId: number;
    let tick = 0;

    const render = () => {
      tick += 0.04;
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      if (
        canvas.width !== Math.floor(rect.width * dpr) ||
        canvas.height !== Math.floor(rect.height * dpr)
      ) {
        canvas.width = Math.floor(rect.width * dpr);
        canvas.height = Math.floor(rect.height * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      const w = rect.width;
      const h = rect.height;
      ctx.clearRect(0, 0, w, h);

      const cx = w / 2;
      const cy = h / 2;
      const scale = Math.min(w, h) * 0.36;

      const aura = ctx.createRadialGradient(cx, cy, scale * 0.15, cx, cy, scale * 1.45);
      aura.addColorStop(0, `rgba(${palette.secondaryRgb}, 0.24)`);
      aura.addColorStop(0.45, `rgba(${palette.primaryRgb}, 0.12)`);
      aura.addColorStop(1, 'rgba(5, 8, 13, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(cx, cy, scale * 1.45, 0, Math.PI * 2);
      ctx.fill();

      rainColsRef.current.forEach((col, idx) => {
        col.y += col.speed;
        const stepY = col.size + 6;
        const totalH = col.bits.length * stepY;
        if (col.y > totalH) col.y = 0;

        const xPos = w * col.xRatio;
        ctx.font = `700 ${col.size}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;

        for (let loop = -1; loop <= 1; loop++) {
          col.bits.forEach((b, bIdx) => {
            const yPos = col.y + loop * totalH + bIdx * stepY;
            if (yPos > 10 && yPos < h - 10) {
              const distFromCenter = Math.hypot(
                (xPos - cx) / (scale * 1.2),
                (yPos - cy) / (scale * 1.25)
              );
              if (distFromCenter < 1.35) {
                const fade = Math.max(0.05, (1.35 - distFromCenter) * col.alpha);
                ctx.fillStyle =
                  (idx + bIdx) % 3 === 0
                    ? `rgba(${palette.primaryRgb}, ${fade.toFixed(2)})`
                    : `rgba(${palette.secondaryRgb}, ${fade.toFixed(2)})`;
                ctx.fillText(b, xPos, yPos);
              }
            }
          });
        }
      });

      const rotY = Math.sin(tick * 0.55) * 0.22;
      const rotX = Math.cos(tick * 0.4) * 0.08;
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const cosX = Math.cos(rotX);
      const sinX = Math.sin(rotX);

      const jawOpenOffset = isSpeaking ? (Math.sin(tick * 6.5) + 1) * 0.055 : 0.008;
      const scanWaveV = ((tick * 0.65) % 2.6) - 1.3;

      const pts = facePointsRef.current;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        let py = p.y;
        let pz = p.z;

        if (p.region === 'mouth' || p.y > 0.62) {
          py += jawOpenOffset * (p.y > 0.62 ? 1 : 0.6);
        }

        const x1 = p.x * cosY - pz * sinY;
        const z1 = p.x * sinY + pz * cosY;
        const y2 = py * cosX - z1 * sinX;
        const z2 = py * sinX + z1 * cosX;

        if (z2 < -0.25) continue;

        const perspective = 2.6 / (2.6 - z2 * 0.65);
        const sx = cx + x1 * scale * perspective;
        const sy = cy + y2 * scale * perspective;

        const isNearScan = Math.abs(p.y - scanWaveV) < 0.14;
        const depthAlpha = Math.min(1, Math.max(0.22, (z2 + 0.2) * 0.95));

        const bitChar =
          (isSpeaking && p.region === 'mouth' && Math.sin(tick * 8 + i) > 0) ||
          (isNearScan && i % 2 === 0)
            ? p.bit === '1'
              ? '0'
              : '1'
            : p.bit;

        ctx.font = `${p.bright || isNearScan ? '800' : '600'} ${Math.round(
          p.size * perspective * 0.82
        )}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;

        if (p.region === 'eye_visor' && p.bright) {
          ctx.fillStyle = `rgba(240, 249, 255, ${Math.min(1, depthAlpha * 1.15).toFixed(2)})`;
          ctx.shadowColor = palette.secondary;
          ctx.shadowBlur = 10;
        } else if (p.region === 'mouth' && isSpeaking) {
          ctx.fillStyle = `rgba(${palette.primaryRgb}, ${Math.min(1, depthAlpha * 1.2).toFixed(2)})`;
          ctx.shadowColor = palette.primary;
          ctx.shadowBlur = 8;
        } else if (isNearScan) {
          ctx.fillStyle = palette.primary;
          ctx.shadowColor = palette.primary;
          ctx.shadowBlur = 8;
        } else if (p.bright) {
          ctx.fillStyle = `rgba(${palette.secondaryRgb}, ${depthAlpha.toFixed(2)})`;
          ctx.shadowBlur = 0;
        } else {
          ctx.fillStyle =
            i % 3 === 0
              ? `rgba(${palette.primaryRgb}, ${(depthAlpha * 0.78).toFixed(2)})`
              : `rgba(${palette.secondaryRgb}, ${(depthAlpha * 0.75).toFixed(2)})`;
          ctx.shadowBlur = 0;
        }

        ctx.fillText(bitChar, sx - 3, sy + 3);
      }

      ctx.restore();
      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, [isSpeaking, themeId]);

  return (
    <div
      onClick={onClickFace}
      className="relative w-full max-w-[320px] sm:max-w-[350px] h-[210px] sm:h-[275px] mx-auto flex items-center justify-center cursor-pointer select-none"
      title="Click to replay AI Voice Greeting"
    >
      <canvas ref={canvasRef} className="w-full h-full" />
    </div>
  );
};

// ── 3. REAL MOBILE HARDWARE FINGERPRINT (WEBAUTHN) + HACKER SCAN ANIMATION & RESNET-34 DEEP NEURAL FACE SCANNER MODAL ──

export interface BiometricEnrollmentPayload {
  hash: string;
  webauthnCredentialId?: string;
  faceDescriptor?: number[];
  faceSamples?: number[][];
}

interface HackerBiometricScannerModalProps {
  isOpen: boolean;
  biometricType: 'fingerprint' | 'face';
  operation: 'enroll' | 'verify';
  config: AdminSecurityConfig;
  voiceEnabled: boolean;
  themeId?: CyberThemeId;
  onClose: () => void;
  onEnrollSuccess: (payload: BiometricEnrollmentPayload) => void;
  onVerifyResult: (verdict: BiometricVerdictState) => void;
}

const NEURAL_FACE_NODES: { x: number; y: number; z: number; isEye?: boolean }[] = [
  { x: 0, y: -0.78, z: 0.35 },
  { x: -0.34, y: -0.7, z: 0.28 },
  { x: 0.34, y: -0.7, z: 0.28 },
  { x: -0.58, y: -0.45, z: 0.12 },
  { x: 0.58, y: -0.45, z: 0.12 },
  { x: -0.42, y: -0.34, z: 0.48 },
  { x: -0.18, y: -0.3, z: 0.54 },
  { x: 0, y: -0.28, z: 0.56 },
  { x: 0.18, y: -0.3, z: 0.54 },
  { x: 0.42, y: -0.34, z: 0.48 },
  { x: -0.46, y: -0.14, z: 0.42, isEye: true },
  { x: -0.32, y: -0.16, z: 0.48, isEye: true },
  { x: -0.2, y: -0.13, z: 0.44, isEye: true },
  { x: 0.2, y: -0.13, z: 0.44, isEye: true },
  { x: 0.32, y: -0.16, z: 0.48, isEye: true },
  { x: 0.46, y: -0.14, z: 0.42, isEye: true },
  { x: 0, y: -0.08, z: 0.68 },
  { x: 0, y: 0.12, z: 0.78 },
  { x: -0.14, y: 0.16, z: 0.58 },
  { x: 0.14, y: 0.16, z: 0.58 },
  { x: -0.62, y: 0.04, z: 0.18 },
  { x: -0.38, y: 0.08, z: 0.46 },
  { x: 0.38, y: 0.08, z: 0.46 },
  { x: 0.62, y: 0.04, z: 0.18 },
  { x: -0.26, y: 0.38, z: 0.48 },
  { x: 0, y: 0.34, z: 0.58 },
  { x: 0.26, y: 0.38, z: 0.48 },
  { x: 0, y: 0.46, z: 0.55 },
  { x: -0.52, y: 0.44, z: 0.16 },
  { x: -0.3, y: 0.68, z: 0.32 },
  { x: 0, y: 0.8, z: 0.44 },
  { x: 0.3, y: 0.68, z: 0.32 },
  { x: 0.52, y: 0.44, z: 0.16 },
];

const NEURAL_FACE_EDGES: [number, number][] = [
  [0, 1], [0, 2], [1, 3], [2, 4], [0, 7], [1, 5], [1, 6], [2, 8], [2, 9],
  [5, 6], [6, 7], [7, 8], [8, 9], [3, 5], [4, 9],
  [5, 10], [6, 11], [7, 16], [8, 14], [9, 15],
  [10, 11], [11, 12], [12, 16], [16, 13], [13, 14], [14, 15],
  [10, 20], [11, 21], [12, 18], [13, 19], [14, 22], [15, 23],
  [16, 17], [17, 18], [17, 19], [18, 21], [19, 22],
  [20, 21], [22, 23], [20, 28], [23, 32],
  [18, 24], [17, 25], [19, 26], [21, 24], [22, 26],
  [24, 25], [25, 26], [24, 27], [26, 27], [25, 27],
  [28, 29], [29, 30], [30, 31], [31, 32],
  [24, 29], [27, 30], [26, 31],
];

export const HackerBiometricScannerModal: React.FC<HackerBiometricScannerModalProps> = ({
  isOpen,
  biometricType,
  operation,
  config,
  voiceEnabled,
  themeId = 'emerald',
  onClose,
  onEnrollSuccess,
  onVerifyResult,
}) => {
  const palette = getCyberThemePalette(themeId);
  const [progress, setProgress] = useState<number>(0);
  const [statusText, setStatusText] = useState<string>('INITIALIZING_NEURAL_CORE...');
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [liveFaceDetected, setLiveFaceDetected] = useState<boolean>(false);
  const [liveOcularLock, setLiveOcularLock] = useState<boolean>(false);
  const [isHardwarePromptActive, setIsHardwarePromptActive] = useState<boolean>(false);
  const [scanToneState, setScanToneState] = useState<'idle' | 'scanning_pass' | 'scanning_fail'>('idle');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const holdProgressRef = useRef<number>(0);
  const faceCentroidRef = useRef<{ x: number; y: number }>({ x: 0.5, y: 0.5 });
  const liveLandmarksRef = useRef<{ x: number; y: number }[]>([]);
  const scanTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const hardwareTriggeredRef = useRef<boolean>(false);

  const stopCameraStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const clearScanTimer = () => {
    if (scanTimerRef.current) {
      clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
  };

  /**
   * Plays the visual Hacker Ultrasonic Laser Scan animation (0% -> 100%)
   * AFTER the Mobile Hardware Fingerprint Sensor returns a pass or fail result.
   * ("When I put fingerprint direct appear the popup where it is scanning the fingerprint
   * like hacker type then show ACCESS GRANTED or ACCESS DENIED - the scanning is for only looking good")
   */
  const playHackerUltrasonicScanAnimation = (
    didHardwarePass: boolean,
    onComplete: () => void
  ) => {
    clearScanTimer();
    holdProgressRef.current = 0;
    setProgress(0);
    setScanToneState(didHardwarePass ? 'scanning_pass' : 'scanning_fail');
    setStatusText(
      didHardwarePass
        ? 'HARDWARE_SENSOR_MATCH :: DECODING_BIOMETRIC_HASH...'
        : 'HARDWARE_SENSOR_MISMATCH :: ANALYZING_SIGNATURE...'
    );

    scanTimerRef.current = setInterval(() => {
      const step = didHardwarePass ? 12 : 16;
      const next = Math.min(100, holdProgressRef.current + step);
      holdProgressRef.current = next;
      setProgress(next);

      const freq = didHardwarePass
        ? 860 + Math.round((next / 100) * 760)
        : 340 - Math.round((next / 100) * 130);
      playBiometricTone(freq, 0.045, didHardwarePass ? 'triangle' : 'sawtooth', 0.065);

      if (next >= 100) {
        clearScanTimer();
        setTimeout(() => {
          onComplete();
        }, 120);
      }
    }, 75);
  };

  /**
   * Invokes the Phone/Device Physical Hardware Fingerprint Sensor (WebAuthn Platform Authenticator)
   * and immediately drives the Hacker Ultrasonic Scan Animation to ACCESS GRANTED or ACCESS DENIED.
   */
  const triggerMobileHardwareFingerprintFlow = async () => {
    if (isHardwarePromptActive) return;
    setIsHardwarePromptActive(true);
    holdProgressRef.current = 0;
    setProgress(0);
    setScanToneState('idle');

    if (operation === 'enroll') {
      setStatusText('TOUCH_YOUR_PHONE_HARDWARE_FINGERPRINT_SENSOR...');
      playBiometricTone(980, 0.06, 'sine', 0.07);

      const res = await enrollDeviceHardwareFingerprint();
      setIsHardwarePromptActive(false);

      if (res.success && res.credentialId && res.hash) {
        playHackerUltrasonicScanAnimation(true, () => {
          playAccessGrantedSound();
          speakHackerVoice('Hardware fingerprint encrypted in backend.', voiceEnabled);
          onEnrollSuccess({
            hash: res.hash!,
            webauthnCredentialId: res.credentialId!,
          });
        });
      } else {
        setScanToneState('scanning_fail');
        playAccessDeniedSound();
        setStatusText(
          res.errorMsg || 'HARDWARE_SENSOR_CANCELLED :: TAP_SCANNER_TO_RETRY'
        );
      }
    } else {
      // VERIFY MODE: Strictly requires real hardware fingerprint match against enrolled webauthnCredentialId!
      if (!config.fingerprintEnrolled || !config.webauthnCredentialId) {
        setIsHardwarePromptActive(false);
        playHackerUltrasonicScanAnimation(false, () => {
          onVerifyResult({
            status: 'denied',
            method: 'fingerprint',
            detail: 'NO_HARDWARE_FINGERPRINT_ENROLLED_IN_SETTINGS',
          });
        });
        return;
      }

      setStatusText('TOUCH_YOUR_PHONE_HARDWARE_FINGERPRINT_SENSOR...');
      playBiometricTone(980, 0.06, 'sine', 0.07);

      const res = await verifyDeviceHardwareFingerprint(config.webauthnCredentialId);
      setIsHardwarePromptActive(false);

      if (res.verified) {
        playHackerUltrasonicScanAnimation(true, () => {
          onVerifyResult({
            status: 'granted',
            method: 'fingerprint',
            detail: 'HARDWARE_FINGERPRINT_VERIFIED',
            similarityPct: 99.9,
          });
        });
      } else {
        playHackerUltrasonicScanAnimation(false, () => {
          onVerifyResult({
            status: 'denied',
            method: 'fingerprint',
            detail: res.errorMsg || 'HARDWARE_FINGERPRINT_REJECTED',
            similarityPct: 0,
          });
        });
      }
    }
  };

  useEffect(() => {
    if (!isOpen) {
      stopCameraStream();
      clearScanTimer();
      setProgress(0);
      holdProgressRef.current = 0;
      setLiveFaceDetected(false);
      setLiveOcularLock(false);
      setIsHardwarePromptActive(false);
      setScanToneState('idle');
      hardwareTriggeredRef.current = false;
      liveLandmarksRef.current = [];
      return;
    }

    let cancelled = false;
    setProgress(0);
    holdProgressRef.current = 0;

    if (biometricType === 'fingerprint') {
      // Fingerprint mode uses the phone's physical hardware fingerprint sensor (no camera required!)
      stopCameraStream();
      if (!hardwareTriggeredRef.current) {
        hardwareTriggeredRef.current = true;
        triggerMobileHardwareFingerprintFlow();
      }
      return () => {
        cancelled = true;
        clearScanTimer();
      };
    }

    // Face mode: Initialize ResNet-34 Deep Neural Network + Front Camera
    const initFaceCameraAndModels = async () => {
      setStatusText('LOADING_RESNET34_DEEP_NEURAL_NETWORK...');
      await ensureNeuralFaceModelsLoaded();
      if (cancelled) return;

      setStatusText('INITIALIZING_BIOMETRIC_OPTICS...');
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraActive(true);
        setStatusText('CENTER_YOUR_FACE_INSIDE_HACKER_GUIDE_RING...');
      } catch {
        if (!cancelled) {
          setCameraActive(false);
          setStatusText('CAMERA_ACCESS_BLOCKED_ENABLE_PERMISSIONS');
        }
      }
    };

    initFaceCameraAndModels();
    return () => {
      cancelled = true;
      stopCameraStream();
      clearScanTimer();
    };
  }, [isOpen, biometricType, operation]);

  // Face Recognition Mode: Real ResNet-34 Deep Neural Network + 68-Point Landmark Detection
  useEffect(() => {
    if (!isOpen || biometricType !== 'face' || !cameraActive) return;

    const capturedSamples: number[][] = [];
    const distanceReadings: number[] = [];
    let currentPct = 0;
    let isBusy = false;
    let cancelled = false;

    const interval = setInterval(async () => {
      if (cancelled || isBusy || !videoRef.current) return;
      isBusy = true;

      try {
        const analysis = await analyzeVideoWithDeepNeuralNet(videoRef.current);
        if (cancelled) return;

        setLiveFaceDetected(analysis.faceDetected);
        setLiveOcularLock(analysis.ocularLock);
        faceCentroidRef.current = analysis.faceCenter;
        liveLandmarksRef.current = analysis.landmarks68;

        if (!analysis.faceDetected || !analysis.ocularLock || analysis.descriptor.length !== 128) {
          setStatusText('POSITION_YOUR_EYES_AND_FACE_IN_GUIDE_RING...');
          playBiometricTone(310, 0.035, 'sawtooth', 0.03);
          return;
        }

        if (operation === 'verify') {
          const { minDistance } = evaluateBestResNet34Distance(config, analysis.descriptor);
          distanceReadings.push(minDistance);
        }

        capturedSamples.push(analysis.descriptor);
        currentPct = Math.min(100, currentPct + 20);
        setProgress(currentPct);

        const freq = 760 + Math.round((currentPct / 100) * 680);
        playBiometricTone(freq, 0.045, 'sine', 0.055);
        setStatusText(
          operation === 'enroll'
            ? `RESNET34_68PT_ENCODING (${currentPct}%)...`
            : `RESNET34_NEURAL_MATCHING (${currentPct}%)...`
        );

        if (currentPct >= 100) {
          clearInterval(interval);

          if (operation === 'enroll') {
            const masterDescriptor = averageResNetDescriptors(capturedSamples);
            const keySamples = pickKeySamples(capturedSamples);

            const randomHex = Array.from({ length: 10 })
              .map(() => Math.floor(Math.random() * 16).toString(16).toUpperCase())
              .join('');
            const hash = `RESNET34_FACE_${randomHex}`;

            playAccessGrantedSound();
            speakHackerVoice('Deep neural face vector encrypted in backend.', voiceEnabled);
            setTimeout(() => {
              if (!cancelled) {
                onEnrollSuccess({
                  hash,
                  faceDescriptor: masterDescriptor,
                  faceSamples: keySamples,
                });
              }
            }, 280);
          } else {
            const { passed, similarityPct } = verifyResNet34DistanceReadings(distanceReadings);
            if (passed) {
              onVerifyResult({
                status: 'granted',
                method: 'face',
                similarityPct,
              });
            } else {
              onVerifyResult({
                status: 'denied',
                method: 'face',
                similarityPct,
              });
            }
          }
        }
      } finally {
        isBusy = false;
      }
    }, 175);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [isOpen, biometricType, cameraActive, operation, config]);

  // 60 FPS Quantum HUD Canvas (Themed for all 4 Tactical Modes)
  useEffect(() => {
    if (!isOpen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId: number;
    let tick = 0;

    const render = () => {
      tick += 0.045;
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      if (
        canvas.width !== Math.floor(rect.width * dpr) ||
        canvas.height !== Math.floor(rect.height * dpr)
      ) {
        canvas.width = Math.floor(rect.width * dpr);
        canvas.height = Math.floor(rect.height * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      const w = rect.width;
      const h = rect.height;
      ctx.clearRect(0, 0, w, h);

      const cx = w / 2;
      const cy = h / 2;
      const isFailScan = scanToneState === 'scanning_fail';
      const activePrimary = isFailScan ? '#F43F5E' : palette.primary;
      const activePrimaryRgb = isFailScan ? '244, 63, 94' : palette.primaryRgb;
      const activeSecondary = isFailScan ? '#FB7185' : palette.secondary;
      const activeSecondaryRgb = isFailScan ? '251, 113, 133' : palette.secondaryRgb;

      if (biometricType === 'fingerprint') {
        ctx.strokeStyle = `rgba(${activePrimaryRgb}, 0.18)`;
        ctx.lineWidth = 1;
        for (const r of [42, 78, 110]) {
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.stroke();
        }

        const activePct = holdProgressRef.current;
        const isActivelyAnimating = isHardwarePromptActive || activePct > 0;

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(tick * 0.65);
        ctx.strokeStyle = isActivelyAnimating
          ? `rgba(${activePrimaryRgb}, 0.85)`
          : `rgba(${activeSecondaryRgb}, 0.45)`;
        ctx.lineWidth = 2;
        ctx.setLineDash([20, 10, 6, 10]);
        ctx.beginPath();
        ctx.arc(0, 0, 106, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        const numBars = 48;
        for (let i = 0; i < numBars; i++) {
          const angle = (i / numBars) * Math.PI * 2 - Math.PI / 2;
          const isLit = (i / numBars) * 100 <= activePct;
          const waveBoost = isActivelyAnimating
            ? Math.abs(Math.sin(tick * 6 + i * 0.45)) * 12
            : Math.abs(Math.sin(tick * 2 + i * 0.3)) * 3.5;
          const innerR = 76;
          const outerR = innerR + 7 + waveBoost;

          ctx.strokeStyle = isLit
            ? activePrimary
            : isActivelyAnimating
            ? `rgba(${activeSecondaryRgb}, 0.65)`
            : `rgba(${activeSecondaryRgb}, 0.25)`;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(angle) * innerR, cy + Math.sin(angle) * innerR);
          ctx.lineTo(cx + Math.cos(angle) * outerR, cy + Math.sin(angle) * outerR);
          ctx.stroke();
        }

        if (isActivelyAnimating) {
          for (let wIdx = 0; wIdx < 3; wIdx++) {
            const rippleR = ((tick * 48 + wIdx * 25) % 72) + 8;
            const alpha = Math.max(0, 1 - rippleR / 76);
            ctx.strokeStyle = `rgba(${activePrimaryRgb}, ${(alpha * 0.8).toFixed(2)})`;
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.arc(cx, cy, rippleR, 0, Math.PI * 2);
            ctx.stroke();
          }
        }

        const scanLaserY =
          activePct > 0
            ? cy - 64 + (activePct / 100) * 128
            : cy + Math.sin(tick * 2.5) * 58;

        for (let r = 10; r <= 64; r += 6.5) {
          const rx = r * 0.82;
          const ry = r * 1.08;
          const segments = 5;
          for (let s = 0; s < segments; s++) {
            const startA = (s / segments) * Math.PI * 2 + (r % 13) * 0.12 + tick * 0.15;
            const endA = startA + (Math.PI * 2) / segments - 0.22;
            const arcMidY = cy + Math.sin((startA + endA) / 2) * ry;
            const nearLaser = Math.abs(arcMidY - scanLaserY) < 14;
            const isScanned = activePct > 0 && arcMidY <= scanLaserY;

            ctx.strokeStyle = nearLaser
              ? '#FFFFFF'
              : isScanned
              ? activePrimary
              : `rgba(${activeSecondaryRgb}, 0.45)`;
            ctx.lineWidth = nearLaser ? 2.4 : 1.7;
            ctx.beginPath();
            ctx.ellipse(cx, cy, rx, ry, 0, startA, endA);
            ctx.stroke();
          }
        }

        ctx.strokeStyle = activePrimary;
        ctx.lineWidth = 2;
        ctx.shadowColor = activePrimary;
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.moveTo(cx - 72, scanLaserY);
        ctx.lineTo(cx + 72, scanLaserY);
        ctx.stroke();
        ctx.shadowBlur = 0;
      } else {
        // FACE MODE: Circular Hacker HUD Guide Ring + Real 68-Point Deep Neural Landmarks + 3D Mesh
        const hudRadius = Math.min(108, Math.min(w, h) * 0.42);

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, w, h);
        ctx.arc(cx, cy, hudRadius, 0, Math.PI * 2, true);
        ctx.fillStyle = 'rgba(5, 8, 13, 0.86)';
        ctx.fill();
        ctx.restore();

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(-tick * 0.45);
        ctx.strokeStyle = liveFaceDetected
          ? `rgba(${palette.primaryRgb}, 0.85)`
          : `rgba(${palette.secondaryRgb}, 0.5)`;
        ctx.lineWidth = 2.4;
        ctx.setLineDash([24, 10, 8, 10]);
        ctx.beginPath();
        ctx.arc(0, 0, hudRadius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        const detectedLandmarks = liveLandmarksRef.current;
        if (liveFaceDetected && detectedLandmarks.length >= 68) {
          for (let i = 0; i < detectedLandmarks.length; i++) {
            const pt = detectedLandmarks[i];
            const lx = pt.x * w;
            const ly = pt.y * h;
            const isEyePt = i >= 36 && i <= 47;
            ctx.fillStyle = isEyePt ? '#FFFFFF' : palette.primary;
            ctx.beginPath();
            ctx.arc(lx, ly, isEyePt ? 2.4 : 1.7, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        const offsetX = (0.5 - faceCentroidRef.current.x) * 45;
        const offsetY = (faceCentroidRef.current.y - 0.5) * 45;
        const meshCx = cx + offsetX;
        const meshCy = cy + offsetY;

        const meshScale = 82;
        const rotY = Math.sin(tick * 0.85) * 0.18;
        const rotX = Math.cos(tick * 0.6) * 0.06;
        const cosY = Math.cos(rotY);
        const sinY = Math.sin(rotY);
        const cosX = Math.cos(rotX);
        const sinX = Math.sin(rotX);

        const projected = NEURAL_FACE_NODES.map((n) => {
          const x1 = n.x * cosY - n.z * sinY;
          const z1 = n.x * sinY + n.z * cosY;
          const y2 = n.y * cosX - z1 * sinX;
          const z2 = n.y * sinX + z1 * cosX;
          const persp = 2.4 / (2.4 - z2 * 0.6);
          return {
            sx: meshCx + x1 * meshScale * persp,
            sy: meshCy + y2 * meshScale * persp,
            z: z2,
            isEye: n.isEye,
          };
        });

        const scanSweepY = cy + Math.sin(tick * 2.2) * 82;
        for (const [i, j] of NEURAL_FACE_EDGES) {
          const pA = projected[i];
          const pB = projected[j];
          const midY = (pA.sy + pB.sy) / 2;
          const nearLaser = Math.abs(midY - scanSweepY) < 18;

          ctx.strokeStyle = nearLaser
            ? palette.primary
            : liveFaceDetected
            ? `rgba(${palette.primaryRgb}, 0.45)`
            : `rgba(${palette.secondaryRgb}, 0.35)`;
          ctx.lineWidth = nearLaser ? 1.8 : 1.0;
          ctx.beginPath();
          ctx.moveTo(pA.sx, pA.sy);
          ctx.lineTo(pB.sx, pB.sy);
          ctx.stroke();
        }

        const leftEyeCenter = projected[11];
        const rightEyeCenter = projected[14];
        [leftEyeCenter, rightEyeCenter].forEach((eyePt) => {
          if (!eyePt) return;
          ctx.strokeStyle = liveOcularLock ? palette.primary : palette.secondary;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(eyePt.sx, eyePt.sy, 14 + Math.sin(tick * 5) * 1.5, 0, Math.PI * 2);
          ctx.stroke();
        });

        ctx.strokeStyle = liveFaceDetected ? palette.primary : palette.secondary;
        ctx.lineWidth = 1.6;
        ctx.shadowColor = liveFaceDetected ? palette.primary : palette.secondary;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.moveTo(cx - 98, scanSweepY);
        ctx.lineTo(cx + 98, scanSweepY);
        ctx.stroke();
        ctx.shadowBlur = 0;
      }

      ctx.restore();
      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, [
    isOpen,
    biometricType,
    operation,
    liveFaceDetected,
    liveOcularLock,
    isHardwarePromptActive,
    scanToneState,
    themeId,
  ]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/90 backdrop-blur-xs font-mono select-none">
      <div className="w-full max-w-md rounded-xl bg-[#05080D] border border-[#00E599]/60 p-4 sm:p-5 shadow-[0_0_60px_rgba(0,229,153,0.2)] space-y-3.5 sm:space-y-4">
        {/* Clean Header */}
        <div className="flex items-center justify-between border-b border-[#142830] pb-2.5 sm:pb-3 gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {biometricType === 'fingerprint' ? (
              <Fingerprint className="w-4 h-4 sm:w-5 sm:h-5 text-[#00E599] shrink-0" />
            ) : (
              <ScanFace className="w-4 h-4 sm:w-5 sm:h-5 text-[#38BDF8] shrink-0" />
            )}
            <span className="text-[11px] sm:text-xs font-bold tracking-wider uppercase text-slate-100 truncate">
              {biometricType === 'fingerprint'
                ? 'HARDWARE FINGERPRINT SCANNER'
                : 'RESNET-34 DEEP NEURAL FACE SCANNER'}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`text-[10px] font-bold tracking-wider ${
                biometricType === 'fingerprint'
                  ? isHardwarePromptActive || progress > 0
                    ? 'text-[#00E599]'
                    : 'text-[#38BDF8]'
                  : liveOcularLock
                  ? 'text-[#00E599]'
                  : 'text-amber-400'
              }`}
            >
              {biometricType === 'fingerprint'
                ? isHardwarePromptActive
                  ? '● HW_SENSOR_WAIT'
                  : progress > 0
                  ? '● LASER_SCAN'
                  : '● HW_READY'
                : liveOcularLock
                ? '● RESNET34_LOCK'
                : '○ ALIGN_OPTICS'}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              [ESC]
            </button>
          </div>
        </div>

        {/* Quantum Biometric HUD Viewport */}
        <div
          onClick={() => {
            if (biometricType === 'fingerprint' && !isHardwarePromptActive && progress === 0) {
              triggerMobileHardwareFingerprintFlow();
            }
          }}
          className={`relative w-full h-[240px] sm:h-[265px] rounded-lg bg-[#070C12] border overflow-hidden flex items-center justify-center touch-none ${
            biometricType === 'fingerprint'
              ? isHardwarePromptActive || progress > 0
                ? 'border-[#00E599] shadow-[0_0_30px_rgba(0,229,153,0.3)] cursor-pointer'
                : 'border-[#142830] hover:border-[#00E599]/60 cursor-pointer'
              : liveFaceDetected
              ? 'border-[#00E599]'
              : 'border-[#142830]'
          }`}
        >
          {biometricType === 'face' && (
            <video
              ref={videoRef}
              muted
              playsInline
              style={{
                transform: 'scaleX(-1)',
                filter: `grayscale(100%) contrast(135%) brightness(90%) sepia(100%) hue-rotate(${palette.hueRotateDeg}deg) saturate(260%)`,
              }}
              className="absolute inset-0 w-full h-full object-cover pointer-events-none opacity-45"
            />
          )}

          <canvas ref={canvasRef} className="relative z-10 w-full h-full pointer-events-none" />
        </div>

        {/* Hardware Sensor Re-Trigger Button (if browser needs a direct tap inside modal) */}
        {biometricType === 'fingerprint' && !isHardwarePromptActive && progress === 0 && (
          <button
            type="button"
            onClick={triggerMobileHardwareFingerprintFlow}
            className="w-full py-2.5 px-4 rounded-lg bg-[#00E599] hover:bg-[#34D399] text-[#05080D] text-xs font-black tracking-wider uppercase flex items-center justify-center gap-2 cursor-pointer"
          >
            <Fingerprint className="w-4 h-4 shrink-0" />
            <span>[ SCAN PHONE HARDWARE FINGERPRINT ]</span>
          </button>
        )}

        {/* Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[10px] sm:text-[11px] font-bold text-[#00E599] tracking-wider truncate">
              {statusText}
            </span>
            <span className="text-lg sm:text-xl font-black text-[#00E599] tabular-nums">
              {progress}%
            </span>
          </div>

          <div className="grid grid-cols-25 gap-1 h-2.5 p-0.5 bg-[#080D14] border border-[#142830] rounded">
            {Array.from({ length: 25 }).map((_, idx) => {
              const active = progress >= ((idx + 1) / 25) * 100;
              return (
                <div
                  key={idx}
                  className={`rounded-[1px] transition-all duration-75 ${
                    active ? 'bg-[#00E599]' : 'bg-[#111E26]'
                  }`}
                />
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

// ── 4. FULL-SCREEN SUPER ADMIN 0/1 BINARY FACE BIOMETRIC LOGIN GATE ──

interface SuperAdminBiometricGateProps {
  config: AdminSecurityConfig;
  themeId?: CyberThemeId;
  onSelectTheme?: (theme: CyberThemeId) => void;
  onUnlockSuccess: (method: 'fingerprint' | 'face' | 'passcode') => void;
  onToggleVoice: () => void;
}

export const SuperAdminBiometricGate: React.FC<SuperAdminBiometricGateProps> = ({
  config,
  themeId = 'emerald',
  onSelectTheme,
  onUnlockSuccess,
  onToggleVoice,
}) => {
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [activeScanner, setActiveScanner] = useState<'fingerprint' | 'face' | null>(null);
  const [verdict, setVerdict] = useState<BiometricVerdictState | null>(null);
  const [showPasscodeInput, setShowPasscodeInput] = useState<boolean>(false);
  const [passcodeEntry, setPasscodeEntry] = useState<string>('');

  const triggerWelcomeVoice = () => {
    speakHackerVoice(
      'Welcome to Super Admin. Please provide the credentials.',
      config.voiceGreetingEnabled,
      () => setIsSpeaking(true),
      () => setIsSpeaking(false)
    );
  };

  useEffect(() => {
    ensureNeuralFaceModelsLoaded().catch(() => {});
    if ('speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
    }

    let timer: ReturnType<typeof setTimeout> | null = null;

    const scheduleGreetingIfBootComplete = () => {
      const win = window as unknown as { __hfAppBootComplete?: boolean };
      if (win.__hfAppBootComplete === false) return;
      timer = setTimeout(() => {
        triggerWelcomeVoice();
      }, 350);
    };

    scheduleGreetingIfBootComplete();
    window.addEventListener('hisaabflow_boot_complete', scheduleGreetingIfBootComplete);

    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('hisaabflow_boot_complete', scheduleGreetingIfBootComplete);
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const handleVerdictOutcome = (outcome: BiometricVerdictState) => {
    setActiveScanner(null);
    setVerdict(outcome);

    if (outcome.status === 'granted') {
      playAccessGrantedSound();
      speakHackerVoice('Access Granted.', config.voiceGreetingEnabled);
    } else {
      playAccessDeniedSound();
      speakHackerVoice('Access Denied.', config.voiceGreetingEnabled);
    }
  };

  const handlePasscodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const expected = (config.emergencyPasscode || '0101').trim();
    if (passcodeEntry.trim() === expected) {
      handleVerdictOutcome({
        status: 'granted',
        method: 'passcode',
      });
    } else {
      setPasscodeEntry('');
      handleVerdictOutcome({
        status: 'denied',
        method: 'passcode',
      });
    }
  };

  return (
    <div className="sa-theme-scope min-h-[calc(100dvh-5rem)] w-full bg-[#05080D] border border-[#142830] rounded-xl p-3.5 sm:p-8 flex flex-col justify-between relative overflow-hidden font-mono select-none">
      <CyberThemeStyleInjector themeId={themeId} />

      {/* Full-Screen Black ACCESS GRANTED / ACCESS DENIED Verdict Screen with Manual Hacker Button */}
      <BiometricVerdictOverlay
        verdict={verdict}
        themeId={themeId}
        onDismiss={() => {
          stopHackerNotificationSound();
          if (verdict?.status === 'granted') {
            onUnlockSuccess(verdict.method);
          } else {
            setVerdict(null);
          }
        }}
      />

      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500 z-10">
        <span className="text-[#00E599] font-bold tracking-wider truncate">
          SUPER_ADMIN_SECURITY_GATE
        </span>

        <div className="flex items-center gap-2">
          {onSelectTheme && (
            <CyberThemeSelector activeTheme={themeId} onSelectTheme={onSelectTheme} />
          )}

          <button
            type="button"
            onClick={onToggleVoice}
            className={`p-2 sm:p-1.5 rounded border cursor-pointer shrink-0 ${
              config.voiceGreetingEnabled
                ? 'bg-[#00E599]/10 text-[#00E599] border-[#00E599]/40'
                : 'bg-[#080D14] text-slate-500 border-[#142830]'
            }`}
          >
            {config.voiceGreetingEnabled ? (
              <Volume2 className="w-3.5 h-3.5" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Center 0/1 Binary Human Face + Auth Buttons */}
      <div className="my-auto py-3 sm:py-4 flex flex-col items-center text-center space-y-4 sm:space-y-5 z-10 max-w-2xl mx-auto w-full">
        <BinaryFaceAICanvas
          isSpeaking={isSpeaking}
          themeId={themeId}
          onClickFace={triggerWelcomeVoice}
        />

        <p className="text-[11px] sm:text-sm font-bold tracking-widest text-slate-200 uppercase px-2 leading-relaxed">
          WELCOME TO SUPER ADMIN. PLEASE PROVIDE THE CREDENTIALS.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 w-full max-w-xl pt-1 sm:pt-2">
          <button
            type="button"
            onClick={() => setActiveScanner('fingerprint')}
            className="group relative px-4 py-3.5 sm:px-5 sm:py-4 rounded-lg bg-[#080F17] hover:bg-[#0D1A26] border border-[#00E599]/50 hover:border-[#00E599] transition-all flex items-center justify-center gap-2.5 sm:gap-3 cursor-pointer"
          >
            <Fingerprint className="w-5 h-5 sm:w-6 sm:h-6 text-[#00E599] shrink-0" />
            <span className="text-xs sm:text-sm font-bold tracking-wider text-slate-100">
              [ AUTH WITH FINGERPRINT ]
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveScanner('face')}
            className="group relative px-4 py-3.5 sm:px-5 sm:py-4 rounded-lg bg-[#080F17] hover:bg-[#0D1A26] border border-[#38BDF8]/50 hover:border-[#38BDF8] transition-all flex items-center justify-center gap-2.5 sm:gap-3 cursor-pointer"
          >
            <ScanFace className="w-5 h-5 sm:w-6 sm:h-6 text-[#38BDF8] shrink-0" />
            <span className="text-xs sm:text-sm font-bold tracking-wider text-slate-100">
              [ AUTH WITH FACE ]
            </span>
          </button>
        </div>
      </div>

      {/* Bottom Emergency Passcode Option */}
      <div className="flex flex-wrap items-center justify-end gap-3 pt-3 sm:pt-4 border-t border-[#142830]/60 text-[10px] text-slate-500 z-10">
        {!showPasscodeInput ? (
          <button
            type="button"
            onClick={() => setShowPasscodeInput(true)}
            className="text-slate-400 hover:text-[#00E599] flex items-center gap-1 cursor-pointer py-1"
          >
            <KeyRound className="w-3 h-3" />
            <span>[ PASSCODE ]</span>
          </button>
        ) : (
          <form onSubmit={handlePasscodeSubmit} className="flex items-center gap-1.5 w-full sm:w-auto justify-end">
            <input
              type="password"
              placeholder="Passcode"
              value={passcodeEntry}
              onChange={(e) => setPasscodeEntry(e.target.value)}
              className="flex-1 sm:flex-initial px-2.5 py-1.5 sm:py-1 rounded bg-[#080D14] border border-[#142830] focus:border-[#00E599] text-xs text-slate-100 focus:outline-none"
              autoFocus
            />
            <button
              type="submit"
              className="px-3 py-1.5 sm:py-1 rounded bg-[#00E599] text-[#05080D] font-bold text-[10px] cursor-pointer"
            >
              OK
            </button>
            <button
              type="button"
              onClick={() => setShowPasscodeInput(false)}
              className="px-2 py-1.5 sm:py-1 text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              X
            </button>
          </form>
        )}
      </div>

      {/* Real Biometric Verification Scanner Modal */}
      <HackerBiometricScannerModal
        isOpen={activeScanner !== null}
        biometricType={activeScanner || 'fingerprint'}
        operation="verify"
        config={config}
        voiceEnabled={config.voiceGreetingEnabled}
        themeId={themeId}
        onClose={() => setActiveScanner(null)}
        onEnrollSuccess={() => {}}
        onVerifyResult={handleVerdictOutcome}
      />
    </div>
  );
};
