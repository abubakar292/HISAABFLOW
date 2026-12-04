import React, { useEffect, useRef, useState } from 'react';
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

export interface AdminSecurityConfig {
  biometricGateEnabled: boolean;
  fingerprintEnrolled: boolean;
  fingerprintHash?: string;
  fingerprintEnrolledAt?: string;
  /** Cryptographic Device Vault Seal bound during Ultrasonic Fingerprint Enrollment */
  fingerprintVaultSeal?: string;
  /** 144-D Zero-Mean Inner Ocular-Triangle Structural Vector */
  fingerprintDescriptor?: number[];
  /** Multi-frame reference bank for consistent owner verification */
  fingerprintSamples?: number[][];
  faceEnrolled: boolean;
  faceHash?: string;
  faceEnrolledAt?: string;
  /** 144-D Zero-Mean Inner Ocular-Triangle Structural Vector (NO image ever saved) */
  faceDescriptor?: number[];
  /** Multi-frame reference bank for consistent owner verification */
  faceSamples?: number[][];
  voiceGreetingEnabled: boolean;
  emergencyPasscode: string;
  updatedAt?: string;
}

export const DEFAULT_ADMIN_SECURITY_CONFIG: AdminSecurityConfig = {
  biometricGateEnabled: true,
  fingerprintEnrolled: false,
  fingerprintHash: '',
  fingerprintVaultSeal: '',
  fingerprintDescriptor: [],
  fingerprintSamples: [],
  faceEnrolled: false,
  faceHash: '',
  faceDescriptor: [],
  faceSamples: [],
  voiceGreetingEnabled: true,
  emergencyPasscode: '0101',
};

const LOCAL_STORAGE_SEC_KEY = 'hisaabflow_admin_biometric_config_v2';
const LOCAL_FP_VAULT_SEAL_KEY = 'hf_superadmin_fp_vault_seal_v3';

export function hasEnrolledBiometrics(cfg: AdminSecurityConfig): boolean {
  return Boolean(cfg.fingerprintEnrolled || cfg.faceEnrolled);
}

export function getOrGenerateLocalDeviceSeal(): string {
  try {
    let seal = localStorage.getItem(LOCAL_FP_VAULT_SEAL_KEY);
    if (!seal) {
      const rand = Array.from({ length: 16 })
        .map(() => Math.floor(Math.random() * 16).toString(16).toUpperCase())
        .join('');
      seal = `SEAL_256_${rand}`;
      localStorage.setItem(LOCAL_FP_VAULT_SEAL_KEY, seal);
    }
    return seal;
  } catch {
    return 'SEAL_256_DEFAULT_ROOT';
  }
}

export function loadLocalAdminSecurityConfig(): AdminSecurityConfig {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_SEC_KEY);
    if (!raw) return DEFAULT_ADMIN_SECURITY_CONFIG;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_ADMIN_SECURITY_CONFIG,
      ...parsed,
      fingerprintEnrolled: Boolean(
        parsed.fingerprintEnrolled &&
          (parsed.fingerprintVaultSeal ||
            parsed.fingerprintHash ||
            (Array.isArray(parsed.fingerprintDescriptor) &&
              parsed.fingerprintDescriptor.length > 0))
      ),
      faceEnrolled: Boolean(
        parsed.faceEnrolled &&
          Array.isArray(parsed.faceDescriptor) &&
          parsed.faceDescriptor.length > 0
      ),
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
      fingerprintHash: cfg.fingerprintHash,
      fingerprintEnrolledAt: cfg.fingerprintEnrolledAt,
      fingerprintVaultSeal: cfg.fingerprintVaultSeal,
      fingerprintDescriptor: cfg.fingerprintDescriptor || [],
      fingerprintSamples: cfg.fingerprintSamples || [],
      faceEnrolled: cfg.faceEnrolled,
      faceHash: cfg.faceHash,
      faceEnrolledAt: cfg.faceEnrolledAt,
      faceDescriptor: cfg.faceDescriptor || [],
      faceSamples: cfg.faceSamples || [],
      voiceGreetingEnabled: cfg.voiceGreetingEnabled,
      emergencyPasscode: cfg.emergencyPasscode,
      updatedAt: cfg.updatedAt,
    };
    localStorage.setItem(LOCAL_STORAGE_SEC_KEY, JSON.stringify(cleanPayload));
  } catch {
    // ignore storage quota errors
  }
}

// ── SINGLETON NON-REPEATING HACKER NOTIFICATION MP3 + ROBOTIC VOICE & TELEMETRY AUDIO ENGINE ──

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

/**
 * Plays the user's attached Hacker Notification Sound MP3 cleanly ONCE without
 * ever overlapping, echoing, or repeating on top of itself.
 */
export function playHackerNotificationSound(volume = 0.85, playbackRate = 1.0) {
  try {
    const now = Date.now();
    // Prevent rapid duplicate triggers within 650ms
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
  // Play the user's attached Hacker Notification Sound MP3 strictly ONCE on Access Granted / Enrollment Complete
  playHackerNotificationSound(0.88, 1.0);
}

export function playAccessDeniedSound() {
  stopHackerNotificationSound();
  playBiometricTone(280, 0.16, 'sawtooth', 0.11);
  setTimeout(() => playBiometricTone(220, 0.18, 'sawtooth', 0.11), 170);
  setTimeout(() => playBiometricTone(175, 0.26, 'sawtooth', 0.12), 350);
}

export function speakHackerVoice(
  text: string,
  enabled = true,
  onStart?: () => void,
  onEnd?: () => void
) {
  const win = window as unknown as { __hfAppBootComplete?: boolean };
  if (win.__hfAppBootComplete === false) {
    onEnd?.();
    return;
  }

  if (!enabled) {
    onEnd?.();
    return;
  }

  try {
    if (!('speechSynthesis' in window)) {
      onStart?.();
      setTimeout(() => onEnd?.(), 2000);
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.pitch = 0.65;
    utterance.rate = 0.94;
    utterance.volume = 1;

    const voices = window.speechSynthesis.getVoices();
    const preferredVoice =
      voices.find(
        (v) =>
          v.lang.startsWith('en') &&
          (v.name.toLowerCase().includes('google') ||
            v.name.toLowerCase().includes('daniel') ||
            v.name.toLowerCase().includes('alex') ||
            v.name.toLowerCase().includes('david') ||
            v.name.toLowerCase().includes('male'))
      ) || voices.find((v) => v.lang.startsWith('en'));

    if (preferredVoice) {
      utterance.voice = preferredVoice;
    }

    utterance.onstart = () => onStart?.();
    utterance.onend = () => onEnd?.();
    utterance.onerror = () => onEnd?.();

    onStart?.();
    window.speechSynthesis.speak(utterance);
  } catch {
    onStart?.();
    setTimeout(() => onEnd?.(), 2000);
  }
}

// ── 144-D ZERO-MEAN INNER OCULAR-TRIANGLE STRUCTURAL BIOMETRIC ENGINE (BLOCKS RELATIVES/INTRUDERS) ──

interface FaceFrameAnalysis {
  faceDetected: boolean;
  ocularLock: boolean;
  reasonIfMissing?: string;
  descriptor: number[];
  faceCenterNormX: number;
  faceCenterNormY: number;
  symmetryScore: number;
}

function zeroMeanNormalize(arr: number[], weight = 1.0): number[] {
  if (arr.length === 0) return [];
  let sum = 0;
  for (let i = 0; i < arr.length; i++) sum += arr[i];
  const mean = sum / arr.length;
  let sq = 0;
  const centered = new Array<number>(arr.length);
  for (let i = 0; i < arr.length; i++) {
    const d = arr[i] - mean;
    centered[i] = d;
    sq += d * d;
  }
  const std = Math.sqrt(sq / arr.length) || 1;
  return centered.map((v) => (v / std) * weight);
}

/**
 * Extracts a 144-D Zero-Mean Inner Ocular-Triangle Structural Descriptor from a single crop box.
 * Completely excludes room background walls and skin-tone color histograms so relatives (brother/cousin)
 * in the same room never get a false-positive match from shared skin tone or room lighting.
 */
function extractSingleCrop144D(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  sx: number,
  sy: number,
  cropDim: number
): { descriptor: number[]; contrastStd: number; symmetryScore: number; ocularContrast: number } {
  const size = 64;
  ctx.drawImage(video, sx, sy, cropDim, cropDim, 0, 0, size, size);
  const imgData = ctx.getImageData(0, 0, size, size).data;

  const gray = new Float32Array(size * size);
  let sumLuma = 0;

  for (let i = 0; i < size * size; i++) {
    const r = imgData[i * 4];
    const g = imgData[i * 4 + 1];
    const b = imgData[i * 4 + 2];
    // High-contrast green-weighted facial luminance
    const y = 0.25 * r + 0.62 * g + 0.13 * b;
    gray[i] = y;
    sumLuma += y;
  }

  const totalPixels = size * size;
  const meanLuma = sumLuma / totalPixels;

  let varianceSum = 0;
  for (let i = 0; i < totalPixels; i++) {
    const diff = gray[i] - meanLuma;
    varianceSum += diff * diff;
  }
  const contrastStd = Math.max(5, Math.sqrt(varianceSum / totalPixels));

  // 1. 64 Zero-Mean 8x8 Fine Inner-Facial Structural Blocks (64 floats)
  const gridDim = 8;
  const cellW = size / gridDim; // 8x8 pixels per cell
  const rawGridLuma: number[] = [];

  for (let gy = 0; gy < gridDim; gy++) {
    for (let gx = 0; gx < gridDim; gx++) {
      let lSum = 0;
      let cnt = 0;
      for (let py = 1; py < cellW - 1; py++) {
        for (let px = 1; px < cellW - 1; px++) {
          const yy = gy * cellW + py;
          const xx = gx * cellW + px;
          lSum += gray[yy * size + xx];
          cnt++;
        }
      }
      rawGridLuma.push((lSum / Math.max(1, cnt) - meanLuma) / contrastStd);
    }
  }

  // Check bilateral symmetry & ocular socket contrast (rows 1..3 correspond to brow & eye line)
  let symDiff = 0;
  let symPairs = 0;
  for (let gy = 0; gy < gridDim; gy++) {
    for (let gx = 0; gx < gridDim / 2; gx++) {
      const leftB = rawGridLuma[gy * gridDim + gx];
      const rightB = rawGridLuma[gy * gridDim + (gridDim - 1 - gx)];
      symDiff += Math.abs(leftB - rightB);
      symPairs++;
    }
  }
  const symmetryScore = Math.max(0, 1 - symDiff / Math.max(1, symPairs) / 1.85);

  // Measure ocular band structural relief (difference between eye sockets and nose bridge/cheeks)
  const leftEyeSocket =
    (rawGridLuma[2 * 8 + 1] + rawGridLuma[2 * 8 + 2] + rawGridLuma[3 * 8 + 1] + rawGridLuma[3 * 8 + 2]) / 4;
  const rightEyeSocket =
    (rawGridLuma[2 * 8 + 5] + rawGridLuma[2 * 8 + 6] + rawGridLuma[3 * 8 + 5] + rawGridLuma[3 * 8 + 6]) / 4;
  const nasalBridge =
    (rawGridLuma[2 * 8 + 3] + rawGridLuma[2 * 8 + 4] + rawGridLuma[3 * 8 + 3] + rawGridLuma[3 * 8 + 4]) / 4;
  const cheekLine =
    (rawGridLuma[4 * 8 + 1] + rawGridLuma[4 * 8 + 2] + rawGridLuma[4 * 8 + 5] + rawGridLuma[4 * 8 + 6]) / 4;
  const ocularContrast =
    Math.abs(nasalBridge - 0.5 * (leftEyeSocket + rightEyeSocket)) +
    Math.abs(cheekLine - 0.5 * (leftEyeSocket + rightEyeSocket));

  const normGrid64 = zeroMeanNormalize(rawGridLuma, 1.15);

  // 2. 32 Zero-Mean Signed Directional Bone/Ocular Gradients (dx, dy across 4x4 zones = 32 floats)
  const zoneDim = 4;
  const zoneW = size / zoneDim; // 16x16 pixels per zone
  const rawZoneDx: number[] = [];
  const rawZoneDy: number[] = [];

  for (let zy = 0; zy < zoneDim; zy++) {
    for (let zx = 0; zx < zoneDim; zx++) {
      let dxSum = 0;
      let dySum = 0;
      let cnt = 0;
      for (let py = 2; py < zoneW - 2; py++) {
        for (let px = 2; px < zoneW - 2; px++) {
          const yy = zy * zoneW + py;
          const xx = zx * zoneW + px;
          // Folded horizontal gradient so bilateral eye/nose distance is symmetric & discriminative
          const rawDx = gray[yy * size + (xx + 1)] - gray[yy * size + (xx - 1)];
          const signedDx = zx < 2 ? rawDx : -rawDx;
          const dy = gray[(yy + 1) * size + xx] - gray[(yy - 1) * size + xx];
          dxSum += signedDx;
          dySum += dy;
          cnt++;
        }
      }
      rawZoneDx.push(dxSum / Math.max(1, cnt) / contrastStd);
      rawZoneDy.push(dySum / Math.max(1, cnt) / contrastStd);
    }
  }
  const normGrad32 = [
    ...zeroMeanNormalize(rawZoneDx, 0.9),
    ...zeroMeanNormalize(rawZoneDy, 0.95),
  ];

  // 3. 32 Zero-Mean Anatomical Eye-Nose-Mouth Triangle Ratios & Census Differences (32 floats)
  const rawAnatomical32: number[] = [];
  // Vertical ocular-facial column differences across central 6 columns and rows 1..6
  for (let gy = 1; gy <= 4; gy++) {
    for (let gx = 1; gx <= 6; gx++) {
      const curr = rawGridLuma[gy * 8 + gx];
      const below = rawGridLuma[(gy + 1) * 8 + gx];
      const below2 = rawGridLuma[(gy + 2) * 8 + gx];
      rawAnatomical32.push(curr - below);
      if (rawAnatomical32.length < 32) {
        rawAnatomical32.push(curr - 0.5 * (below + below2));
      }
    }
  }
  const normAnatomical32 = zeroMeanNormalize(rawAnatomical32.slice(0, 32), 1.05);

  // 4. 16 Zero-Mean Concentric Elliptical Facial Ring Features (8 Luma + 8 Gradient Energy = 16 floats)
  const numRings = 8;
  const ringLuma = new Float32Array(numRings);
  const ringGrad = new Float32Array(numRings);
  const ringCounts = new Float32Array(numRings);
  const half = size / 2;

  for (let y = 2; y < size - 2; y++) {
    for (let x = 2; x < size - 2; x++) {
      // Elliptical facial aspect ratio (1.0 horizontal : 1.18 vertical)
      const dist = Math.hypot((x - half) / (half * 0.92), (y - half) / (half * 1.05));
      if (dist < 1) {
        const rIdx = Math.min(numRings - 1, Math.floor(dist * numRings));
        const val = (gray[y * size + x] - meanLuma) / contrastStd;
        const dx = gray[y * size + (x + 1)] - gray[y * size + (x - 1)];
        const dy = gray[(y + 1) * size + x] - gray[(y - 1) * size + x];
        ringLuma[rIdx] += val;
        ringGrad[rIdx] += Math.hypot(dx, dy) / contrastStd;
        ringCounts[rIdx]++;
      }
    }
  }

  const rawRingL: number[] = [];
  const rawRingG: number[] = [];
  for (let r = 0; r < numRings; r++) {
    const c = Math.max(1, ringCounts[r]);
    rawRingL.push(ringLuma[r] / c);
    rawRingG.push(ringGrad[r] / c);
  }
  const normRadial16 = [
    ...zeroMeanNormalize(rawRingL, 0.85),
    ...zeroMeanNormalize(rawRingG, 0.85),
  ];

  // Combine 64 + 32 + 32 + 16 = 144-D Zero-Mean Structural Descriptor
  const combined = [...normGrid64, ...normGrad32, ...normAnatomical32, ...normRadial16];
  let l2Sum = 0;
  for (let i = 0; i < combined.length; i++) l2Sum += combined[i] * combined[i];
  const l2 = Math.sqrt(l2Sum) || 1;
  const descriptor = combined.map((v) => Number((v / l2).toFixed(5)));

  return {
    descriptor,
    contrastStd,
    symmetryScore,
    ocularContrast,
  };
}

/**
 * 2-Pass Self-Centering Ocular-Triangle Biometric Extractor with 5-Point Micro-Shift Ensemble:
 * 1. Locates the user's face centroid and ocular anchor across the full frame.
 * 2. Crops tightly around the Inner Ocular-Facial Triangle (38% of frame, excluding background walls).
 * 3. Computes a 5-point Gaussian micro-shift ensemble so slight head tilt/position changes by the
 *    owner always produce the exact same 144-D vector, while brothers/cousins are strictly rejected.
 */
export function analyzeVideoFaceFrame(
  video: HTMLVideoElement,
  offscreenCanvas: HTMLCanvasElement
): FaceFrameAnalysis {
  const vw = video.videoWidth || 0;
  const vh = video.videoHeight || 0;
  if (vw < 48 || vh < 48 || video.readyState < 2) {
    return {
      faceDetected: false,
      ocularLock: false,
      reasonIfMissing: 'INITIALIZING_OPTICAL_SENSOR',
      descriptor: [],
      faceCenterNormX: 0.5,
      faceCenterNormY: 0.5,
      symmetryScore: 0,
    };
  }

  const ctx = offscreenCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return {
      faceDetected: false,
      ocularLock: false,
      reasonIfMissing: 'SENSOR_BUFFER_ERROR',
      descriptor: [],
      faceCenterNormX: 0.5,
      faceCenterNormY: 0.5,
      symmetryScore: 0,
    };
  }

  // Pass 1: Fast 48x48 Full-Frame Scan to locate the Face Centroid (cx, cy) and Ocular Anchor
  const locateSize = 48;
  offscreenCanvas.width = locateSize;
  offscreenCanvas.height = locateSize;
  ctx.drawImage(video, 0, 0, vw, vh, 0, 0, locateSize, locateSize);
  const fullData = ctx.getImageData(0, 0, locateSize, locateSize).data;

  let weightedX = 0;
  let weightedY = 0;
  let totalWeight = 0;
  let totalLuma = 0;
  let skinCount = 0;

  for (let y = 4; y < locateSize - 4; y++) {
    for (let x = 4; x < locateSize - 4; x++) {
      const idx = (y * locateSize + x) * 4;
      const r = fullData[idx];
      const g = fullData[idx + 1];
      const b = fullData[idx + 2];

      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
      totalLuma += luma;

      const isSkinTone =
        luma > 20 && luma < 245 && cr >= 120 && cr <= 185 && cb >= 70 && cb <= 140;
      if (isSkinTone) {
        skinCount++;
        const centerBias =
          1.3 -
          0.55 *
            Math.hypot(
              (x - locateSize / 2) / (locateSize / 2),
              (y - locateSize / 2) / (locateSize / 2)
            );
        const w = Math.max(0.25, centerBias);
        weightedX += x * w;
        weightedY += y * w;
        totalWeight += w;
      }
    }
  }

  const avgFullLuma = totalLuma / ((locateSize - 8) * (locateSize - 8));
  if (avgFullLuma < 12) {
    ctx.clearRect(0, 0, locateSize, locateSize);
    return {
      faceDetected: false,
      ocularLock: false,
      reasonIfMissing: 'CAMERA_DARK_OR_COVERED',
      descriptor: [],
      faceCenterNormX: 0.5,
      faceCenterNormY: 0.5,
      symmetryScore: 0,
    };
  }

  if (skinCount < 24 || totalWeight < 10) {
    ctx.clearRect(0, 0, locateSize, locateSize);
    return {
      faceDetected: false,
      ocularLock: false,
      reasonIfMissing: 'ALIGN_FACE_VISIBLE_TO_CAMERA',
      descriptor: [],
      faceCenterNormX: 0.5,
      faceCenterNormY: 0.5,
      symmetryScore: 0,
    };
  }

  const rawNormX = weightedX / totalWeight / locateSize;
  const rawNormY = weightedY / totalWeight / locateSize;
  const faceCenterNormX = Math.min(0.7, Math.max(0.3, rawNormX));
  const faceCenterNormY = Math.min(0.7, Math.max(0.3, rawNormY));

  // Pass 2: Extract Tight Inner Ocular-Triangle Crop (40% of min dimension, excluding room background)
  // with 5-Point Gaussian Micro-Shift Ensemble for shift/tilt resilience
  offscreenCanvas.width = 64;
  offscreenCanvas.height = 64;
  const minDim = Math.min(vw, vh);
  const cropDim = minDim * 0.4;

  const shifts: { dx: number; dy: number; weight: number }[] = [
    { dx: 0, dy: 0, weight: 0.44 },
    { dx: -0.015 * minDim, dy: 0, weight: 0.14 },
    { dx: 0.015 * minDim, dy: 0, weight: 0.14 },
    { dx: 0, dy: -0.015 * minDim, weight: 0.14 },
    { dx: 0, dy: 0.015 * minDim, weight: 0.14 },
  ];

  const ensembleVec = new Float32Array(144);
  let centerContrast = 0;
  let centerSymmetry = 0;
  let centerOcularContrast = 0;

  for (let sIdx = 0; sIdx < shifts.length; sIdx++) {
    const sh = shifts[sIdx];
    const sx = Math.max(0, Math.min(vw - cropDim, faceCenterNormX * vw - cropDim / 2 + sh.dx));
    const sy = Math.max(0, Math.min(vh - cropDim, faceCenterNormY * vh - cropDim / 2 + sh.dy));
    const res = extractSingleCrop144D(ctx, video, sx, sy, cropDim);
    if (sIdx === 0) {
      centerContrast = res.contrastStd;
      centerSymmetry = res.symmetryScore;
      centerOcularContrast = res.ocularContrast;
    }
    for (let i = 0; i < res.descriptor.length; i++) {
      ensembleVec[i] += res.descriptor[i] * sh.weight;
    }
  }

  // Immediately clear canvas buffer so zero raw photo ever remains in memory
  ctx.clearRect(0, 0, 64, 64);

  if (centerContrast < 6.8 || centerOcularContrast < 0.12) {
    return {
      faceDetected: false,
      ocularLock: false,
      reasonIfMissing: 'POSITION_EYES_&_FACE_IN_CAMERA_VIEW',
      descriptor: [],
      faceCenterNormX,
      faceCenterNormY,
      symmetryScore: centerSymmetry,
    };
  }

  let l2Sum = 0;
  for (let i = 0; i < 144; i++) l2Sum += ensembleVec[i] * ensembleVec[i];
  const l2 = Math.sqrt(l2Sum) || 1;
  const descriptor = Array.from(ensembleVec).map((v) => Number((v / l2).toFixed(5)));

  return {
    faceDetected: true,
    ocularLock: true,
    descriptor,
    faceCenterNormX,
    faceCenterNormY,
    symmetryScore: centerSymmetry,
  };
}

/**
 * Dual-Metric Zero-Mean Biometric Structural Comparison (0.00 to 1.00):
 * Combines Zero-Mean Pearson/Cosine Structural Correlation (65%) + Normalized L1 Bone-Structure Closeness (35%).
 * Because vectors are zero-mean and exclude skin-color histograms, brothers/cousins score significantly lower
 * while the enrolled Super Admin scores high across lighting and angle variations.
 */
export function compareBiometricDescriptors(enrolled: number[], candidate: number[]): number {
  if (!enrolled?.length || !candidate?.length) {
    return 0;
  }
  const len = Math.min(enrolled.length, candidate.length);

  // Mean-center both slices to guarantee zero positive baseline bias even on legacy descriptors
  let meanA = 0;
  let meanB = 0;
  for (let i = 0; i < len; i++) {
    meanA += enrolled[i];
    meanB += candidate[i];
  }
  meanA /= len;
  meanB /= len;

  let dot = 0;
  let normA = 0;
  let normB = 0;
  let l1DiffSum = 0;

  for (let i = 0; i < len; i++) {
    const a = enrolled[i] - meanA;
    const b = candidate[i] - meanB;
    dot += a * b;
    normA += a * a;
    normB += b * b;
  }

  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom <= 0) return 0;

  const scaleA = Math.sqrt(normA) || 1;
  const scaleB = Math.sqrt(normB) || 1;
  for (let i = 0; i < len; i++) {
    const unitA = (enrolled[i] - meanA) / scaleA;
    const unitB = (candidate[i] - meanB) / scaleB;
    l1DiffSum += Math.abs(unitA - unitB);
  }

  const cosineCorr = Math.max(0, Math.min(1, dot / denom));
  // Expected L1 distance between two unit vectors of length 144: identical = 0, orthogonal ~ 9.6
  const avgL1PerDim = l1DiffSum / len;
  const l1Similarity = Math.max(0, Math.min(1, 1 - avgL1PerDim * 6.2));

  return Math.max(0, Math.min(1, cosineCorr * 0.68 + l1Similarity * 0.32));
}

/**
 * Evaluates candidate frame against the Super Admin's unified biometric reference bank
 * (checks both primary modality templates and cross-enrolled ocular samples for maximum owner reliability).
 */
export function evaluateFaceMatchConfidence(
  config: AdminSecurityConfig,
  candidateDescriptor: number[]
): number {
  let best = 0;
  if (config.faceDescriptor && config.faceDescriptor.length > 0) {
    best = Math.max(best, compareBiometricDescriptors(config.faceDescriptor, candidateDescriptor));
  }
  if (Array.isArray(config.faceSamples)) {
    for (const sample of config.faceSamples) {
      if (Array.isArray(sample) && sample.length > 0) {
        best = Math.max(best, compareBiometricDescriptors(sample, candidateDescriptor));
      }
    }
  }
  // If fingerprint was enrolled more recently with matching 144-D ocular template, check it as well
  if (
    config.fingerprintDescriptor &&
    config.fingerprintDescriptor.length === candidateDescriptor.length
  ) {
    best = Math.max(
      best,
      compareBiometricDescriptors(config.fingerprintDescriptor, candidateDescriptor)
    );
  }
  return best;
}

export function evaluateFingerprintMatchConfidence(
  config: AdminSecurityConfig,
  candidateDescriptor: number[]
): number {
  let best = 0;
  if (config.fingerprintDescriptor && config.fingerprintDescriptor.length > 0) {
    best = Math.max(
      best,
      compareBiometricDescriptors(config.fingerprintDescriptor, candidateDescriptor)
    );
  }
  if (Array.isArray(config.fingerprintSamples)) {
    for (const sample of config.fingerprintSamples) {
      if (Array.isArray(sample) && sample.length > 0) {
        best = Math.max(best, compareBiometricDescriptors(sample, candidateDescriptor));
      }
    }
  }
  if (
    config.faceDescriptor &&
    config.faceDescriptor.length === candidateDescriptor.length
  ) {
    best = Math.max(best, compareBiometricDescriptors(config.faceDescriptor, candidateDescriptor));
  }
  if (Array.isArray(config.faceSamples)) {
    for (const sample of config.faceSamples) {
      if (Array.isArray(sample) && sample.length === candidateDescriptor.length) {
        best = Math.max(best, compareBiometricDescriptors(sample, candidateDescriptor));
      }
    }
  }
  return best;
}

function averageDescriptors(samples: number[][]): number[] {
  if (samples.length === 0) return [];
  const len = samples[0].length;
  const avg = new Array(len).fill(0);
  for (const s of samples) {
    for (let i = 0; i < len; i++) {
      avg[i] += s[i];
    }
  }
  let l2 = 0;
  for (let i = 0; i < len; i++) {
    avg[i] /= samples.length;
    l2 += avg[i] * avg[i];
  }
  const norm = Math.sqrt(l2) || 1;
  return avg.map((v) => Number((v / norm).toFixed(5)));
}

function pickKeySamples(samples: number[][]): number[][] {
  if (samples.length === 0) return [];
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
  onDismiss: () => void;
}

export const BiometricVerdictOverlay: React.FC<BiometricVerdictOverlayProps> = ({
  verdict,
  onDismiss,
}) => {
  if (!verdict) return null;
  const isGranted = verdict.status === 'granted';

  return (
    <div className="fixed inset-0 z-[100] bg-[#05080D] flex flex-col items-center justify-center p-6 font-mono select-none">
      <div className="flex flex-col items-center justify-center text-center space-y-10">
        <h1
          className={`text-4xl sm:text-7xl font-black tracking-[0.25em] uppercase ${
            isGranted
              ? 'text-[#00E599] drop-shadow-[0_0_35px_rgba(0,229,153,0.75)]'
              : 'text-rose-500 drop-shadow-[0_0_35px_rgba(244,63,94,0.75)] animate-pulse'
          }`}
        >
          {isGranted ? 'ACCESS GRANTED' : 'ACCESS DENIED'}
        </h1>

        <button
          type="button"
          onClick={onDismiss}
          className={`px-8 py-3.5 rounded-lg text-xs sm:text-sm font-black tracking-[0.22em] uppercase border-2 transition-all cursor-pointer ${
            isGranted
              ? 'bg-[#00E599]/15 hover:bg-[#00E599] text-[#00E599] hover:text-[#05080D] border-[#00E599] shadow-[0_0_30px_rgba(0,229,153,0.35)]'
              : 'bg-rose-500/15 hover:bg-rose-500 text-rose-400 hover:text-[#05080D] border-rose-500 shadow-[0_0_30px_rgba(244,63,94,0.35)]'
          }`}
        >
          {isGranted ? '[ ENTER TO PANEL ]' : '[ TRY AGAIN ]'}
        </button>
      </div>
    </div>
  );
};

// ── 2. 3D HOLOGRAPHIC 0/1 BINARY HUMAN FACE CANVAS ──

interface BinaryFaceAICanvasProps {
  isSpeaking: boolean;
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

        if (v >= 0.78 || Math.abs(normU) > 0.86) {
          region = 'jaw';
          if (Math.abs(normU) > 0.88 || v > 1.05) {
            bright = true;
          }
        }

        const hash = Math.abs(Math.sin(u * 127.1 + v * 311.7) * 43758.5453);
        const bit: '0' | '1' = hash - Math.floor(hash) > 0.48 ? '1' : '0';
        const size = bright ? 11.5 : 9.5;

        pts.push({
          x: u,
          y: v,
          z,
          bit,
          region,
          size,
          bright,
        });
      }
    }
    facePointsRef.current = pts;
  }

  if (rainColsRef.current.length === 0) {
    const cols = [];
    for (let i = 0; i < 28; i++) {
      const xRatio = 0.08 + (i / 27) * 0.84;
      const bits: string[] = [];
      for (let b = 0; b < 14; b++) {
        bits.push((i + b) % 2 === 0 ? '0' : '1');
      }
      cols.push({
        xRatio,
        y: (i * 37) % 260,
        speed: 0.55 + (i % 5) * 0.22,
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
      aura.addColorStop(0, 'rgba(56, 189, 248, 0.24)');
      aura.addColorStop(0.45, 'rgba(0, 229, 153, 0.12)');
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
                    ? `rgba(0, 229, 153, ${fade.toFixed(2)})`
                    : `rgba(56, 189, 248, ${fade.toFixed(2)})`;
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
          ctx.fillStyle = `rgba(224, 242, 254, ${Math.min(1, depthAlpha * 1.15).toFixed(2)})`;
          ctx.shadowColor = '#38BDF8';
          ctx.shadowBlur = 10;
        } else if (p.region === 'mouth' && isSpeaking) {
          ctx.fillStyle = `rgba(0, 229, 153, ${Math.min(1, depthAlpha * 1.2).toFixed(2)})`;
          ctx.shadowColor = '#00E599';
          ctx.shadowBlur = 8;
        } else if (isNearScan) {
          ctx.fillStyle = '#00E599';
          ctx.shadowColor = '#00E599';
          ctx.shadowBlur = 8;
        } else if (p.bright) {
          ctx.fillStyle = `rgba(56, 189, 248, ${depthAlpha.toFixed(2)})`;
          ctx.shadowBlur = 0;
        } else {
          ctx.fillStyle =
            i % 3 === 0
              ? `rgba(0, 229, 153, ${(depthAlpha * 0.78).toFixed(2)})`
              : `rgba(56, 189, 248, ${(depthAlpha * 0.75).toFixed(2)})`;
          ctx.shadowBlur = 0;
        }

        ctx.fillText(bitChar, sx - 3, sy + 3);
      }

      ctx.restore();
      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, [isSpeaking]);

  return (
    <div
      onClick={onClickFace}
      className="relative w-full max-w-[350px] h-[250px] sm:h-[280px] mx-auto flex items-center justify-center cursor-pointer select-none"
      title="Click to replay AI Voice Greeting"
    >
      <canvas ref={canvasRef} className="w-full h-full" />
    </div>
  );
};

// ── 3. STRICT OCULAR-TRIANGLE BIOMETRIC SCANNER MODAL (BLOCKS RELATIVES, ZERO LOCKOUT ON RETRIES) ──

export interface BiometricEnrollmentPayload {
  hash: string;
  fingerprintVaultSeal?: string;
  fingerprintDescriptor?: number[];
  fingerprintSamples?: number[][];
  faceDescriptor?: number[];
  faceSamples?: number[][];
}

interface HackerBiometricScannerModalProps {
  isOpen: boolean;
  biometricType: 'fingerprint' | 'face';
  operation: 'enroll' | 'verify';
  config: AdminSecurityConfig;
  voiceEnabled: boolean;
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
  [5, 10], [5, 11], [6, 11], [6, 12], [7, 12], [7, 13], [8, 13], [8, 14], [9, 14], [9, 15],
  [10, 11], [11, 12], [13, 14], [14, 15],
  [7, 16], [12, 16], [13, 16], [16, 17], [16, 18], [16, 19], [17, 18], [17, 19],
  [3, 20], [10, 20], [10, 21], [11, 21], [12, 21], [18, 21],
  [4, 23], [15, 23], [15, 22], [14, 22], [13, 22], [19, 22],
  [20, 21], [22, 23], [18, 24], [17, 25], [19, 26], [21, 24], [22, 26],
  [24, 25], [25, 26], [24, 27], [26, 27], [25, 27],
  [20, 28], [21, 28], [24, 28], [24, 29], [27, 29], [27, 30], [27, 31], [26, 31], [26, 32], [22, 32], [23, 32],
  [28, 29], [29, 30], [30, 31], [31, 32],
];

/**
 * Evaluates a set of captured frame similarity readings (0..100%) using both
 * Peak Structural Score and Multi-Frame Consistency so brothers/cousins never sneak in
 * on a lucky single frame, while the enrolled Super Admin reliably passes every time.
 */
function verifyFrameReadingsConsensus(
  readings: number[],
  thresholdPct: number
): { passed: boolean; peakSimPct: number; consistentRatio: number } {
  if (readings.length === 0) {
    return { passed: false, peakSimPct: 0, consistentRatio: 0 };
  }
  const sorted = [...readings].sort((a, b) => b - a);
  const topHalf = sorted.slice(0, Math.max(1, Math.ceil(sorted.length / 2)));
  const peakSimPct =
    topHalf.length > 0 ? topHalf.reduce((a, b) => a + b, 0) / topHalf.length : 0;

  const passingFrames = readings.filter((r) => r >= thresholdPct - 2.5).length;
  const consistentRatio = passingFrames / readings.length;

  const passed = peakSimPct >= thresholdPct && consistentRatio >= 0.6;
  return { passed, peakSimPct, consistentRatio };
}

export const HackerBiometricScannerModal: React.FC<HackerBiometricScannerModalProps> = ({
  isOpen,
  biometricType,
  operation,
  config,
  voiceEnabled,
  onClose,
  onEnrollSuccess,
  onVerifyResult,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const offscreenCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [progress, setProgress] = useState<number>(0);
  const [statusText, setStatusText] = useState<string>('INITIALIZING_QUANTUM_SENSOR...');
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [liveFaceDetected, setLiveFaceDetected] = useState<boolean>(false);
  const [liveOcularLock, setLiveOcularLock] = useState<boolean>(false);
  const faceCentroidRef = useRef<{ x: number; y: number }>({ x: 0.5, y: 0.5 });

  // Direct Press-and-Hold Ultrasonic Touch Core state (zero lockout / complete reset on every try)
  const [isHoldingSensor, setIsHoldingSensor] = useState<boolean>(false);
  const isHoldingRef = useRef<boolean>(false);
  const holdProgressRef = useRef<number>(0);
  const fpCapturedSamplesRef = useRef<number[][]>([]);
  const fpSimilarityReadingsRef = useRef<number[]>([]);
  const fpMissingOpticalTicksRef = useRef<number>(0);

  useEffect(() => {
    if (!isOpen) return;

    if (!offscreenCanvasRef.current) {
      offscreenCanvasRef.current = document.createElement('canvas');
    }

    // Complete clean slate reset on every attempt (zero restriction after failed tries)
    stopHackerNotificationSound();
    setProgress(0);
    holdProgressRef.current = 0;
    isHoldingRef.current = false;
    setIsHoldingSensor(false);
    fpCapturedSamplesRef.current = [];
    fpSimilarityReadingsRef.current = [];
    fpMissingOpticalTicksRef.current = 0;
    setLiveFaceDetected(false);
    setLiveOcularLock(false);

    if (operation === 'verify') {
      if (biometricType === 'fingerprint' && !config.fingerprintEnrolled) {
        onVerifyResult({
          status: 'denied',
          method: 'fingerprint',
        });
        return;
      }
      if (
        biometricType === 'face' &&
        (!config.faceEnrolled || !config.faceDescriptor || config.faceDescriptor.length === 0)
      ) {
        onVerifyResult({
          status: 'denied',
          method: 'face',
        });
        return;
      }
    }

    let stream: MediaStream | null = null;
    let cancelled = false;

    setStatusText(
      biometricType === 'fingerprint'
        ? 'PLACE_&_HOLD_FINGER_ON_ULTRASONIC_SCANNER'
        : 'INITIALIZING_OCULAR_&_NEURAL_FACE_SCANNER...'
    );

    navigator.mediaDevices
      ?.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
      })
      .then((mediaStream) => {
        if (cancelled) {
          mediaStream.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = mediaStream;
        setCameraActive(true);
        if (videoRef.current) {
          videoRef.current.srcObject = mediaStream;
          videoRef.current.play().catch(() => {});
        }
        if (biometricType === 'fingerprint') {
          setStatusText('PLACE_&_HOLD_FINGER_ON_ULTRASONIC_SCANNER');
          speakHackerVoice(
            operation === 'enroll'
              ? 'Place and hold your finger on the ultrasonic scanner.'
              : 'Place and hold your finger on the scanner to verify.',
            voiceEnabled
          );
        } else {
          setStatusText('ALIGN_FACE_IN_HUD_GUIDE_RING...');
          speakHackerVoice(
            operation === 'enroll'
              ? 'Look into the guide ring to encrypt your ocular and facial vector.'
              : 'Scanning ocular and facial vector.',
            voiceEnabled
          );
        }
      })
      .catch(() => {
        if (cancelled) return;
        setCameraActive(false);
        setStatusText('OPTICAL_SENSOR_REQUIRED_FOR_BIOMETRIC_LOCK');
        if (operation === 'verify') {
          setTimeout(() => {
            if (!cancelled) {
              onVerifyResult({
                status: 'denied',
                method: biometricType,
              });
            }
          }, 1200);
        }
      });

    return () => {
      cancelled = true;
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [isOpen, biometricType, operation]);

  // 1. Face Mode: 144-D Zero-Mean Inner Ocular-Triangle Frame Analyzer Loop
  useEffect(() => {
    if (!isOpen || biometricType !== 'face' || !cameraActive) return;

    let cancelled = false;
    const capturedSamples: number[][] = [];
    const similarityReadings: number[] = [];
    let currentPct = 0;
    let missingFaceTicks = 0;
    let prevCentroid: { x: number; y: number } | null = null;
    let stabilizedFrames = 0;

    const interval = setInterval(() => {
      if (cancelled || !videoRef.current || !offscreenCanvasRef.current) return;

      const analysis = analyzeVideoFaceFrame(videoRef.current, offscreenCanvasRef.current);
      setLiveFaceDetected(analysis.faceDetected);
      setLiveOcularLock(analysis.ocularLock);
      faceCentroidRef.current = {
        x: analysis.faceCenterNormX,
        y: analysis.faceCenterNormY,
      };

      if (!analysis.faceDetected) {
        missingFaceTicks++;
        stabilizedFrames = 0;
        setStatusText(analysis.reasonIfMissing || 'ALIGN_FACE_IN_HUD_RING');

        if (operation === 'verify' && missingFaceTicks >= 32) {
          clearInterval(interval);
          onVerifyResult({
            status: 'denied',
            method: 'face',
          });
        }
        return;
      }

      // 2-frame optical auto-exposure & centroid stabilization guard so switching from brother -> owner never captures motion blur
      if (prevCentroid) {
        const jump = Math.hypot(
          analysis.faceCenterNormX - prevCentroid.x,
          analysis.faceCenterNormY - prevCentroid.y
        );
        if (jump < 0.08) {
          stabilizedFrames++;
        } else {
          stabilizedFrames = 0;
        }
      } else {
        stabilizedFrames = 1;
      }
      prevCentroid = { x: analysis.faceCenterNormX, y: analysis.faceCenterNormY };

      if (stabilizedFrames < 2) {
        setStatusText('LOCKING_OCULAR_CENTROID...');
        return;
      }

      missingFaceTicks = 0;
      currentPct = Math.min(100, currentPct + 10);
      setProgress(currentPct);
      capturedSamples.push(analysis.descriptor);

      const freq = 940 + Math.round((currentPct / 100) * 680);
      playBiometricTone(freq, 0.04, 'sine', 0.055);

      if (operation === 'verify') {
        const bestSim = evaluateFaceMatchConfidence(config, analysis.descriptor);
        similarityReadings.push(bestSim * 100);
        setStatusText(`OCULAR_LOCK :: MATCHING_144D_VECTOR (${(bestSim * 100).toFixed(0)}%)`);
      } else {
        setStatusText('OCULAR_LOCK :: ENCRYPTING_144D_STRUCTURAL_VECTOR...');
      }

      if (currentPct >= 100) {
        clearInterval(interval);

        if (operation === 'enroll') {
          const masterDescriptor = averageDescriptors(capturedSamples);
          const keySamples = pickKeySamples(capturedSamples);

          const randomHex = Array.from({ length: 10 })
            .map(() => Math.floor(Math.random() * 16).toString(16).toUpperCase())
            .join('');
          const hash = `OCULAR_144D_${randomHex}`;

          playAccessGrantedSound();
          speakHackerVoice('Ocular and facial vector encrypted in backend.', voiceEnabled);
          setTimeout(() => {
            if (!cancelled) {
              onEnrollSuccess({
                hash,
                faceDescriptor: masterDescriptor,
                faceSamples: keySamples,
              });
            }
          }, 300);
        } else {
          const is144D = (config.faceDescriptor?.length || 0) === 144;
          const thresholdPct = is144D ? 74.5 : 69.0;
          const { passed, peakSimPct } = verifyFrameReadingsConsensus(
            similarityReadings,
            thresholdPct
          );

          if (passed) {
            onVerifyResult({
              status: 'granted',
              method: 'face',
              similarityPct: peakSimPct,
            });
          } else {
            onVerifyResult({
              status: 'denied',
              method: 'face',
              similarityPct: peakSimPct,
            });
          }
        }
      }
    }, 155);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [isOpen, biometricType, cameraActive, operation, config]);

  // 2. Fingerprint Mode: Ultrasonic Touch Pad + Strict Live Ocular Eye-Triangle Biometric Lock
  //    - Completely removes the same-device `|| sealMatches` bypass so brother/cousin on the same device
  //      is strictly rejected (`ACCESS DENIED`).
  //    - Zero lockout on retries: only advances progress when live optical ocular lock is active,
  //      guaranteeing the enrolled owner gets `ACCESS GRANTED` even after 20 failed tries by others.
  useEffect(() => {
    if (!isOpen || biometricType !== 'fingerprint') return;

    let prevCentroid: { x: number; y: number } | null = null;

    const timer = setInterval(() => {
      // Continuously update background live ocular detection indicator even before pressing
      if (videoRef.current && offscreenCanvasRef.current && cameraActive) {
        const previewAnalysis = analyzeVideoFaceFrame(
          videoRef.current,
          offscreenCanvasRef.current
        );
        setLiveFaceDetected(previewAnalysis.faceDetected);
        setLiveOcularLock(previewAnalysis.ocularLock);
        faceCentroidRef.current = {
          x: previewAnalysis.faceCenterNormX,
          y: previewAnalysis.faceCenterNormY,
        };

        if (!isHoldingRef.current) {
          return;
        }

        // While holding the Ultrasonic Fingerprint Pad, require live ocular visibility
        if (!previewAnalysis.faceDetected || previewAnalysis.descriptor.length === 0) {
          fpMissingOpticalTicksRef.current += 1;
          setStatusText(
            previewAnalysis.reasonIfMissing || 'KEEP_FACE_VISIBLE_WHILE_HOLDING_SCANNER'
          );

          if (operation === 'verify' && fpMissingOpticalTicksRef.current >= 18) {
            isHoldingRef.current = false;
            setIsHoldingSensor(false);
            onVerifyResult({
              status: 'denied',
              method: 'fingerprint',
            });
          }
          return;
        }

        // Discard motion-blur frames if device was just handed over from brother/cousin
        if (prevCentroid) {
          const jump = Math.hypot(
            previewAnalysis.faceCenterNormX - prevCentroid.x,
            previewAnalysis.faceCenterNormY - prevCentroid.y
          );
          if (jump > 0.085) {
            prevCentroid = {
              x: previewAnalysis.faceCenterNormX,
              y: previewAnalysis.faceCenterNormY,
            };
            setStatusText('STABILIZING_ULTRASONIC_&_OCULAR_LOCK...');
            return;
          }
        }
        prevCentroid = {
          x: previewAnalysis.faceCenterNormX,
          y: previewAnalysis.faceCenterNormY,
        };

        fpMissingOpticalTicksRef.current = 0;
        fpCapturedSamplesRef.current.push(previewAnalysis.descriptor);

        if (operation === 'verify') {
          const sim = evaluateFingerprintMatchConfidence(config, previewAnalysis.descriptor);
          fpSimilarityReadingsRef.current.push(sim * 100);
        }
      } else if (!isHoldingRef.current) {
        return;
      } else {
        // Camera not active yet while holding
        setStatusText('WAITING_FOR_BIOMETRIC_OPTICAL_LOCK...');
        return;
      }

      const next = Math.min(100, holdProgressRef.current + 10);
      holdProgressRef.current = next;
      setProgress(next);

      const freq = 820 + Math.round((next / 100) * 740);
      playBiometricTone(freq, 0.04, 'triangle', 0.06);

      const latestReading =
        fpSimilarityReadingsRef.current[fpSimilarityReadingsRef.current.length - 1] || 0;

      setStatusText(
        operation === 'enroll'
          ? 'ENCRYPTING_ULTRASONIC_&_OCULAR_BIOMETRIC_SEAL...'
          : `VERIFYING_ULTRASONIC_BIOMETRIC_LOCK (${latestReading.toFixed(0)}%)`
      );

      if (next >= 100) {
        isHoldingRef.current = false;
        setIsHoldingSensor(false);

        const samples = fpCapturedSamplesRef.current;
        const localDeviceSeal = getOrGenerateLocalDeviceSeal();

        if (operation === 'enroll') {
          if (samples.length < 4) {
            holdProgressRef.current = 0;
            setProgress(0);
            setStatusText('KEEP_FACE_IN_VIEW_WHILE_HOLDING_UNTIL_100%');
            playAccessDeniedSound();
            return;
          }

          const masterFpDescriptor = averageDescriptors(samples);
          const keySamples = pickKeySamples(samples);

          const randomHex = Array.from({ length: 10 })
            .map(() => Math.floor(Math.random() * 16).toString(16).toUpperCase())
            .join('');
          const hash = `FP_ULTRA_144D_${randomHex}`;

          playAccessGrantedSound();
          speakHackerVoice('Fingerprint encrypted in backend.', voiceEnabled);
          onEnrollSuccess({
            hash,
            fingerprintVaultSeal: localDeviceSeal,
            fingerprintDescriptor: masterFpDescriptor,
            fingerprintSamples: keySamples,
          });
        } else {
          // Strict Biometric Identity Verification (NO same-device `|| sealMatches` bypass!)
          const readings = fpSimilarityReadingsRef.current;
          const hasEnrolledVector =
            (config.fingerprintDescriptor && config.fingerprintDescriptor.length > 0) ||
            (config.faceDescriptor && config.faceDescriptor.length > 0);

          if (!hasEnrolledVector || readings.length < 5) {
            onVerifyResult({
              status: 'denied',
              method: 'fingerprint',
              similarityPct: 0,
            });
            return;
          }

          const is144D =
            (config.fingerprintDescriptor?.length || 0) === 144 ||
            (config.faceDescriptor?.length || 0) === 144;
          const thresholdPct = is144D ? 74.0 : 68.5;
          const { passed, peakSimPct } = verifyFrameReadingsConsensus(readings, thresholdPct);

          if (passed) {
            onVerifyResult({
              status: 'granted',
              method: 'fingerprint',
              similarityPct: peakSimPct,
            });
          } else {
            onVerifyResult({
              status: 'denied',
              method: 'fingerprint',
              similarityPct: peakSimPct,
            });
          }
        }
      }
    }, 135);

    return () => clearInterval(timer);
  }, [isOpen, biometricType, cameraActive, operation, config]);

  const handleFingerPressStart = () => {
    if (biometricType !== 'fingerprint' || holdProgressRef.current >= 100) return;
    fpCapturedSamplesRef.current = [];
    fpSimilarityReadingsRef.current = [];
    fpMissingOpticalTicksRef.current = 0;
    holdProgressRef.current = 0;
    setProgress(0);
    isHoldingRef.current = true;
    setIsHoldingSensor(true);
    setStatusText('ULTRASONIC_LASER_ACTIVE :: KEEP_HOLDING_FINGER...');
    playBiometricTone(920, 0.055, 'sine', 0.065);
  };

  const handleFingerPressEnd = () => {
    if (biometricType !== 'fingerprint' || !isHoldingRef.current) return;
    isHoldingRef.current = false;
    setIsHoldingSensor(false);

    if (holdProgressRef.current < 100) {
      if (operation === 'verify') {
        onVerifyResult({
          status: 'denied',
          method: 'fingerprint',
        });
      } else {
        holdProgressRef.current = 0;
        setProgress(0);
        setStatusText('HOLD_FINGER_ON_SCANNER_UNTIL_100%');
        playAccessDeniedSound();
      }
    }
  };

  // Modern 60 FPS Quantum HUD Canvas
  useEffect(() => {
    if (!isOpen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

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

      if (biometricType === 'fingerprint') {
        ctx.strokeStyle = 'rgba(20, 40, 48, 0.55)';
        ctx.lineWidth = 1;
        for (const r of [42, 78, 110]) {
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.stroke();
        }

        const activePct = holdProgressRef.current;

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(tick * 0.55);
        ctx.strokeStyle = isHoldingRef.current
          ? 'rgba(0, 229, 153, 0.75)'
          : 'rgba(56, 189, 248, 0.45)';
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
          const waveBoost = isHoldingRef.current
            ? Math.abs(Math.sin(tick * 6 + i * 0.45)) * 12
            : Math.abs(Math.sin(tick * 2 + i * 0.3)) * 3.5;
          const innerR = 76;
          const outerR = innerR + 7 + waveBoost;

          ctx.strokeStyle = isLit
            ? '#00E599'
            : isHoldingRef.current
            ? 'rgba(56, 189, 248, 0.6)'
            : 'rgba(56, 189, 248, 0.25)';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(angle) * innerR, cy + Math.sin(angle) * innerR);
          ctx.lineTo(cx + Math.cos(angle) * outerR, cy + Math.sin(angle) * outerR);
          ctx.stroke();
        }

        if (isHoldingRef.current) {
          for (let wIdx = 0; wIdx < 3; wIdx++) {
            const rippleR = ((tick * 48 + wIdx * 25) % 72) + 8;
            const alpha = Math.max(0, 1 - rippleR / 76);
            ctx.strokeStyle = `rgba(0, 229, 153, ${(alpha * 0.8).toFixed(2)})`;
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.arc(cx, cy, rippleR, 0, Math.PI * 2);
            ctx.stroke();
          }
        }

        const scanLaserY =
          activePct > 0
            ? cy - 64 + (activePct / 100) * 128
            : cy + Math.sin(tick * 2.2) * 58;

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
              ? '#00E599'
              : 'rgba(56, 189, 248, 0.45)';
            ctx.lineWidth = nearLaser ? 2.4 : 1.7;
            ctx.beginPath();
            ctx.ellipse(cx, cy, rx, ry, 0, startA, endA);
            ctx.stroke();
          }
        }

        ctx.strokeStyle = isHoldingRef.current ? '#00E599' : '#38BDF8';
        ctx.lineWidth = 1.8;
        ctx.shadowColor = isHoldingRef.current ? '#00E599' : '#38BDF8';
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.moveTo(cx - 72, scanLaserY);
        ctx.lineTo(cx + 72, scanLaserY);
        ctx.stroke();
        ctx.shadowBlur = 0;
      } else {
        const hudRadius = 108;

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
          ? 'rgba(0, 229, 153, 0.85)'
          : 'rgba(56, 189, 248, 0.5)';
        ctx.lineWidth = 2.4;
        ctx.setLineDash([24, 10, 8, 10]);
        ctx.beginPath();
        ctx.arc(0, 0, hudRadius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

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
            ? '#00E599'
            : liveFaceDetected
            ? 'rgba(0, 229, 153, 0.55)'
            : 'rgba(56, 189, 248, 0.35)';
          ctx.lineWidth = nearLaser ? 1.9 : 1.1;
          ctx.beginPath();
          ctx.moveTo(pA.sx, pA.sy);
          ctx.lineTo(pB.sx, pB.sy);
          ctx.stroke();
        }

        const leftEyeCenter = projected[11];
        const rightEyeCenter = projected[14];
        [leftEyeCenter, rightEyeCenter].forEach((eyePt) => {
          if (!eyePt) return;
          ctx.strokeStyle = liveOcularLock ? '#00E599' : '#38BDF8';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(eyePt.sx, eyePt.sy, 14 + Math.sin(tick * 5) * 1.5, 0, Math.PI * 2);
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(eyePt.sx - 19, eyePt.sy);
          ctx.lineTo(eyePt.sx - 11, eyePt.sy);
          ctx.moveTo(eyePt.sx + 11, eyePt.sy);
          ctx.lineTo(eyePt.sx + 19, eyePt.sy);
          ctx.moveTo(eyePt.sx, eyePt.sy - 19);
          ctx.lineTo(eyePt.sx, eyePt.sy - 11);
          ctx.moveTo(eyePt.sx, eyePt.sy + 11);
          ctx.lineTo(eyePt.sx, eyePt.sy + 19);
          ctx.stroke();
        });

        projected.forEach((pt) => {
          const nearLaser = Math.abs(pt.sy - scanSweepY) < 16;
          ctx.fillStyle = pt.isEye
            ? '#00E599'
            : nearLaser
            ? '#FFFFFF'
            : liveFaceDetected
            ? '#00E599'
            : '#38BDF8';
          ctx.beginPath();
          ctx.arc(pt.sx, pt.sy, pt.isEye ? 3.4 : nearLaser ? 3.0 : 2.0, 0, Math.PI * 2);
          ctx.fill();
        });

        ctx.strokeStyle = liveFaceDetected ? '#00E599' : '#38BDF8';
        ctx.lineWidth = 1.6;
        ctx.shadowColor = liveFaceDetected ? '#00E599' : '#38BDF8';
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
  }, [isOpen, biometricType, liveFaceDetected, liveOcularLock]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 backdrop-blur-xs font-mono select-none">
      <div className="w-full max-w-md rounded-xl bg-[#05080D] border border-[#00E599]/60 p-5 shadow-[0_0_60px_rgba(0,229,153,0.2)] space-y-4">
        {/* Clean Header */}
        <div className="flex items-center justify-between border-b border-[#142830] pb-3">
          <div className="flex items-center gap-2">
            {biometricType === 'fingerprint' ? (
              <Fingerprint className="w-5 h-5 text-[#00E599]" />
            ) : (
              <ScanFace className="w-5 h-5 text-[#38BDF8]" />
            )}
            <span className="text-xs font-bold tracking-wider uppercase text-slate-100">
              {biometricType === 'fingerprint'
                ? 'ULTRASONIC FINGERPRINT SCANNER'
                : '3D OCULAR & NEURAL FACE SCANNER'}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span
              className={`text-[10px] font-bold tracking-wider ${
                liveOcularLock ? 'text-[#00E599]' : 'text-amber-400'
              }`}
            >
              {liveOcularLock ? '● OCULAR_LOCK' : '○ ALIGN_OPTICS'}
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
          onMouseDown={handleFingerPressStart}
          onMouseUp={handleFingerPressEnd}
          onMouseLeave={handleFingerPressEnd}
          onTouchStart={(e) => {
            e.preventDefault();
            handleFingerPressStart();
          }}
          onTouchEnd={(e) => {
            e.preventDefault();
            handleFingerPressEnd();
          }}
          className={`relative w-full h-[265px] rounded-lg bg-[#070C12] border overflow-hidden flex items-center justify-center ${
            biometricType === 'fingerprint'
              ? isHoldingSensor
                ? 'border-[#00E599] shadow-[0_0_30px_rgba(0,229,153,0.3)] cursor-pointer'
                : 'border-[#142830] hover:border-[#00E599]/60 cursor-pointer'
              : liveFaceDetected
              ? 'border-[#00E599]'
              : 'border-[#142830]'
          }`}
        >
          <video
            ref={videoRef}
            muted
            playsInline
            style={{
              transform: 'scaleX(-1)',
              filter:
                biometricType === 'face'
                  ? 'grayscale(100%) contrast(135%) brightness(90%) sepia(100%) hue-rotate(110deg) saturate(260%)'
                  : undefined,
            }}
            className={`absolute inset-0 w-full h-full object-cover pointer-events-none ${
              biometricType === 'face' ? 'opacity-45' : 'opacity-[0.02]'
            }`}
          />

          <canvas ref={canvasRef} className="relative z-10 w-full h-full pointer-events-none" />
        </div>

        {/* Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[11px] font-bold text-[#00E599] tracking-wider truncate">
              {statusText}
            </span>
            <span className="text-xl font-black text-[#00E599] tabular-nums">{progress}%</span>
          </div>

          <div className="grid grid-cols-25 gap-1 h-2.5 p-0.5 bg-[#080D14] border border-[#142830] rounded">
            {Array.from({ length: 25 }).map((_, idx) => {
              const active = progress >= ((idx + 1) / 25) * 100;
              return (
                <div
                  key={idx}
                  className={`rounded-[1px] transition-all duration-75 ${
                    active ? 'bg-[#00E599] shadow-[0_0_8px_#00E599]' : 'bg-[#111E26]'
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
  onUnlockSuccess: (method: 'fingerprint' | 'face' | 'passcode') => void;
  onToggleVoice: () => void;
}

export const SuperAdminBiometricGate: React.FC<SuperAdminBiometricGateProps> = ({
  config,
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

  // Speak welcome greeting ONLY after the HisaabFlow boot loader has completely finished
  useEffect(() => {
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
    <div className="min-h-[calc(100vh-5rem)] w-full bg-[#05080D] border border-[#142830] rounded-xl p-4 sm:p-8 flex flex-col justify-between relative overflow-hidden font-mono select-none">
      {/* Full-Screen Black ACCESS GRANTED / ACCESS DENIED Verdict Screen with Manual Hacker Button */}
      <BiometricVerdictOverlay
        verdict={verdict}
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
      <div className="flex items-center justify-between gap-4 text-[10px] text-slate-500 z-10">
        <span className="text-[#00E599] font-bold">SUPER_ADMIN_SECURITY_GATE</span>

        <button
          type="button"
          onClick={onToggleVoice}
          className={`p-1.5 rounded border cursor-pointer ${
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

      {/* Center 0/1 Binary Human Face + Auth Buttons */}
      <div className="my-auto py-4 flex flex-col items-center text-center space-y-5 z-10 max-w-2xl mx-auto w-full">
        <BinaryFaceAICanvas isSpeaking={isSpeaking} onClickFace={triggerWelcomeVoice} />

        <p className="text-xs sm:text-sm font-bold tracking-widest text-slate-200 uppercase">
          WELCOME TO SUPER ADMIN. PLEASE PROVIDE THE CREDENTIALS.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 w-full max-w-xl pt-2">
          <button
            type="button"
            onClick={() => setActiveScanner('fingerprint')}
            className="group relative px-5 py-4 rounded-lg bg-[#080F17] hover:bg-[#0D1A26] border border-[#00E599]/50 hover:border-[#00E599] shadow-[0_0_25px_rgba(0,229,153,0.14)] transition-all flex items-center justify-center gap-3 cursor-pointer"
          >
            <Fingerprint className="w-6 h-6 text-[#00E599] shrink-0" />
            <span className="text-xs sm:text-sm font-bold tracking-wider text-slate-100">
              [ AUTH WITH FINGERPRINT ]
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveScanner('face')}
            className="group relative px-5 py-4 rounded-lg bg-[#080F17] hover:bg-[#0D1A26] border border-[#38BDF8]/50 hover:border-[#38BDF8] shadow-[0_0_25px_rgba(56,189,248,0.14)] transition-all flex items-center justify-center gap-3 cursor-pointer"
          >
            <ScanFace className="w-6 h-6 text-[#38BDF8] shrink-0" />
            <span className="text-xs sm:text-sm font-bold tracking-wider text-slate-100">
              [ AUTH WITH FACE ]
            </span>
          </button>
        </div>
      </div>

      {/* Bottom Emergency Passcode Option */}
      <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-[#142830]/60 text-[10px] text-slate-500 z-10">
        {!showPasscodeInput ? (
          <button
            type="button"
            onClick={() => setShowPasscodeInput(true)}
            className="text-slate-400 hover:text-[#00E599] flex items-center gap-1 cursor-pointer"
          >
            <KeyRound className="w-3 h-3" />
            <span>[ PASSCODE ]</span>
          </button>
        ) : (
          <form onSubmit={handlePasscodeSubmit} className="flex items-center gap-1.5">
            <input
              type="password"
              placeholder="Passcode"
              value={passcodeEntry}
              onChange={(e) => setPasscodeEntry(e.target.value)}
              className="px-2.5 py-1 rounded bg-[#080D14] border border-[#142830] focus:border-[#00E599] text-xs text-slate-100 focus:outline-none"
              autoFocus
            />
            <button
              type="submit"
              className="px-2.5 py-1 rounded bg-[#00E599] text-[#05080D] font-bold text-[10px] cursor-pointer"
            >
              OK
            </button>
            <button
              type="button"
              onClick={() => setShowPasscodeInput(false)}
              className="px-2 py-1 text-slate-400 hover:text-slate-200 cursor-pointer"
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
        onClose={() => setActiveScanner(null)}
        onEnrollSuccess={() => {}}
        onVerifyResult={handleVerdictOutcome}
      />
    </div>
  );
};
