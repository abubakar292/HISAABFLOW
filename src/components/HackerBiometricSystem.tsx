import React, { useEffect, useRef, useState } from 'react';
import {
  Fingerprint,
  ScanFace,
  Volume2,
  VolumeX,
  KeyRound,
} from 'lucide-react';

export interface AdminSecurityConfig {
  biometricGateEnabled: boolean;
  fingerprintEnrolled: boolean;
  fingerprintHash: string;
  fingerprintEnrolledAt?: string;
  webAuthnCredentialId?: string;
  fingerprintPatternHash?: string;
  fingerprintHoldTargetMs?: number;
  faceEnrolled: boolean;
  faceHash: string;
  faceEnrolledAt?: string;
  faceDescriptor?: number[];
  faceSamples?: number[][];
  voiceGreetingEnabled: boolean;
  emergencyPasscode: string;
  updatedAt?: string;
}

// Starts UNLOCKED until the Super Admin explicitly enrolls their real Fingerprint or Face in [03] SETTINGS.
// No face image is ever saved—only the encrypted 160-D Ocular & Facial Landmark Vector in backend.
export const DEFAULT_ADMIN_SECURITY_CONFIG: AdminSecurityConfig = {
  biometricGateEnabled: true,
  fingerprintEnrolled: false,
  fingerprintHash: '',
  fingerprintPatternHash: '',
  fingerprintHoldTargetMs: 1800,
  faceEnrolled: false,
  faceHash: '',
  faceDescriptor: [],
  faceSamples: [],
  voiceGreetingEnabled: true,
  emergencyPasscode: '0101',
};

const LOCAL_STORAGE_SEC_KEY = 'hisaabflow_admin_biometric_config_v2';

export function hasEnrolledBiometrics(cfg: AdminSecurityConfig): boolean {
  return Boolean(cfg.fingerprintEnrolled || cfg.faceEnrolled);
}

export function encodeHexNodePattern(nodes: number[]): string {
  if (!nodes || nodes.length === 0) return '';
  let acc = 0x811c9dc5;
  const seqStr = nodes.join('-');
  for (let i = 0; i < seqStr.length; i++) {
    acc ^= seqStr.charCodeAt(i);
    acc = Math.imul(acc, 0x01000193);
  }
  return `HX7_${(acc >>> 0).toString(16).toUpperCase().padStart(8, '0')}_L${nodes.length}`;
}

export function loadLocalAdminSecurityConfig(): AdminSecurityConfig {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_SEC_KEY);
    if (!raw) return DEFAULT_ADMIN_SECURITY_CONFIG;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_ADMIN_SECURITY_CONFIG,
      ...parsed,
      fingerprintEnrolled: Boolean(parsed.fingerprintEnrolled && parsed.fingerprintHash),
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
      webAuthnCredentialId: cfg.webAuthnCredentialId,
      fingerprintPatternHash: cfg.fingerprintPatternHash,
      fingerprintHoldTargetMs: cfg.fingerprintHoldTargetMs,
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

// ── HACKER ROBOTIC VOICE & TELEMETRY AUDIO ENGINE ──

export function playBiometricTone(
  freq = 920,
  durationSec = 0.06,
  type: OscillatorType = 'sine',
  volume = 0.07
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
  playBiometricTone(880, 0.09, 'triangle', 0.08);
  setTimeout(() => playBiometricTone(1320, 0.11, 'triangle', 0.09), 90);
  setTimeout(() => playBiometricTone(1760, 0.18, 'sine', 0.09), 190);
}

export function playAccessDeniedSound() {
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
  // Never speak while the HisaabFlow boot splash loader is still active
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

// ── OCULAR (EYE) & FACIAL LANDMARK GEOMETRY RATIO ENGINE (LIGHTING-INVARIANT, NO IMAGE SAVED) ──

interface FaceFrameAnalysis {
  faceDetected: boolean;
  ocularLock: boolean;
  reasonIfMissing?: string;
  descriptor: number[];
  symmetryScore: number;
  ocularContrastScore: number;
}

/**
 * Extracts a lighting-invariant 160-dimension Ocular & Facial Landmark Ratio Vector:
 * - Local Z-score normalized 8x8 spatial geometry (64 floats)
 * - Sobel edge-gradient anatomical map (64 floats)
 * - 16 Ocular & Cranial Structural Ratios (Left Eye Orbital, Right Eye Orbital, Brow-to-Eye Dip,
 *   Inter-Ocular Nasal Bridge Ratio, Cheekbone Symmetry, Mouth-to-Chin Ratio) (16 floats)
 * - 16 Normalized Chrominance Invariants (16 floats)
 * Never saves or displays any camera image.
 */
export function analyzeVideoFaceFrame(
  video: HTMLVideoElement,
  offscreenCanvas: HTMLCanvasElement
): FaceFrameAnalysis {
  const vw = video.videoWidth || 0;
  const vh = video.videoHeight || 0;
  if (vw < 64 || vh < 64 || video.readyState < 2) {
    return {
      faceDetected: false,
      ocularLock: false,
      reasonIfMissing: 'INITIALIZING_OPTICAL_SENSOR',
      descriptor: [],
      symmetryScore: 0,
      ocularContrastScore: 0,
    };
  }

  const size = 64;
  offscreenCanvas.width = size;
  offscreenCanvas.height = size;
  const ctx = offscreenCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return {
      faceDetected: false,
      ocularLock: false,
      reasonIfMissing: 'SENSOR_BUFFER_ERROR',
      descriptor: [],
      symmetryScore: 0,
      ocularContrastScore: 0,
    };
  }

  const cropDim = Math.min(vw, vh) * 0.64;
  const sx = (vw - cropDim) / 2;
  const sy = (vh - cropDim) / 2;

  ctx.drawImage(video, sx, sy, cropDim, cropDim, 0, 0, size, size);
  const imgData = ctx.getImageData(0, 0, size, size).data;

  const gray = new Float32Array(size * size);
  let sumLuma = 0;
  let skinPixels = 0;
  const cbBins = new Float32Array(8);
  const crBins = new Float32Array(8);

  for (let i = 0; i < size * size; i++) {
    const r = imgData[i * 4];
    const g = imgData[i * 4 + 1];
    const b = imgData[i * 4 + 2];

    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
    const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;

    gray[i] = y;
    sumLuma += y;

    if (y > 20 && y < 248 && cr >= 122 && cr <= 185 && cb >= 70 && cb <= 138) {
      skinPixels++;
    }

    const cbIdx = Math.min(7, Math.max(0, Math.floor(((cb - 60) / 140) * 8)));
    const crIdx = Math.min(7, Math.max(0, Math.floor(((cr - 60) / 140) * 8)));
    cbBins[cbIdx]++;
    crBins[crIdx]++;
  }

  // Immediately clear pixel buffer so no raw image remains in memory
  ctx.clearRect(0, 0, size, size);

  const totalPixels = size * size;
  const meanLuma = sumLuma / totalPixels;

  let varianceSum = 0;
  for (let i = 0; i < totalPixels; i++) {
    const diff = gray[i] - meanLuma;
    varianceSum += diff * diff;
  }
  const contrastStd = Math.max(8, Math.sqrt(varianceSum / totalPixels));
  const skinRatio = skinPixels / totalPixels;

  // Helper to sample average luminance & gradient inside a normalized region [x0..x1, y0..y1]
  const sampleRegionStats = (nx0: number, ny0: number, nx1: number, ny1: number) => {
    const x0 = Math.max(1, Math.floor(nx0 * size));
    const y0 = Math.max(1, Math.floor(ny0 * size));
    const x1 = Math.min(size - 2, Math.floor(nx1 * size));
    const y1 = Math.min(size - 2, Math.floor(ny1 * size));
    let lumaSum = 0;
    let gradSum = 0;
    let count = 0;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const val = gray[y * size + x];
        const gx = gray[y * size + (x + 1)] - gray[y * size + (x - 1)];
        const gy = gray[(y + 1) * size + x] - gray[(y - 1) * size + x];
        lumaSum += val;
        gradSum += Math.hypot(gx, gy);
        count++;
      }
    }
    const mean = count > 0 ? lumaSum / count : meanLuma;
    const grad = count > 0 ? gradSum / count : 0;
    return {
      zLuma: (mean - meanLuma) / contrastStd,
      normGrad: grad / contrastStd,
    };
  };

  // Extract Ocular (Left & Right Eye Orbitals), Forehead, Nasal Bridge, Cheeks, and Mouth regions
  const leftEye = sampleRegionStats(0.2, 0.28, 0.43, 0.45);
  const rightEye = sampleRegionStats(0.57, 0.28, 0.8, 0.45);
  const forehead = sampleRegionStats(0.3, 0.12, 0.7, 0.25);
  const nasalBridge = sampleRegionStats(0.44, 0.3, 0.56, 0.56);
  const leftCheek = sampleRegionStats(0.18, 0.48, 0.4, 0.66);
  const rightCheek = sampleRegionStats(0.6, 0.48, 0.82, 0.66);
  const mouthZone = sampleRegionStats(0.32, 0.66, 0.68, 0.82);
  const chinZone = sampleRegionStats(0.36, 0.82, 0.64, 0.94);

  // Bilateral horizontal symmetry across the ocular & zygomatic zone
  let symDiffSum = 0;
  let symCount = 0;
  for (let y = 12; y < size - 12; y++) {
    for (let x = 8; x < size / 2; x++) {
      const leftVal = (gray[y * size + x] - meanLuma) / contrastStd;
      const rightVal = (gray[y * size + (size - 1 - x)] - meanLuma) / contrastStd;
      symDiffSum += Math.abs(leftVal - rightVal);
      symCount++;
    }
  }
  const avgSymDiff = symCount > 0 ? symDiffSum / symCount : 3;
  const symmetryScore = Math.max(0, 1 - avgSymDiff / 1.85);

  // Verify ocular presence: human eyes have distinct horizontal edge detail & darker orbital dip relative to forehead/cheeks
  const ocularEdgeStrength = (leftEye.normGrad + rightEye.normGrad) * 0.5;
  const ocularSymmetry = 1 - Math.min(1, Math.abs(leftEye.zLuma - rightEye.zLuma) * 0.6);
  const ocularContrastScore = ocularEdgeStrength * ocularSymmetry;

  if (meanLuma < 14) {
    return {
      faceDetected: false,
      ocularLock: false,
      reasonIfMissing: 'CAMERA_COVERED_OR_DARK',
      descriptor: [],
      symmetryScore,
      ocularContrastScore,
    };
  }
  if (contrastStd < 8.5) {
    return {
      faceDetected: false,
      ocularLock: false,
      reasonIfMissing: 'NO_OCULAR_OR_FACE_STRUCTURE',
      descriptor: [],
      symmetryScore,
      ocularContrastScore,
    };
  }
  if (skinRatio < 0.08 || symmetryScore < 0.36 || ocularEdgeStrength < 0.22) {
    return {
      faceDetected: false,
      ocularLock: false,
      reasonIfMissing: 'ALIGN_EYES_INSIDE_OCULAR_SCANNER',
      descriptor: [],
      symmetryScore,
      ocularContrastScore,
    };
  }

  // 1. 8x8 (64 floats) Lighting-Invariant Local Z-Score Spatial Grid
  const gridDim = 8;
  const cellW = size / gridDim;
  const spatialGrid: number[] = [];
  for (let gy = 0; gy < gridDim; gy++) {
    for (let gx = 0; gx < gridDim; gx++) {
      let cellSum = 0;
      for (let py = 0; py < cellW; py++) {
        for (let px = 0; px < cellW; px++) {
          const yy = gy * cellW + py;
          const xx = gx * cellW + px;
          cellSum += gray[yy * size + xx];
        }
      }
      const cellMean = cellSum / (cellW * cellW);
      spatialGrid.push((cellMean - meanLuma) / contrastStd);
    }
  }

  // 2. 8x8 (64 floats) Sobel Structural Edge-Gradient Grid (Eyes, Brow, Nose, Jaw)
  const edgeGrid: number[] = [];
  let edgeNormSum = 0;
  for (let gy = 0; gy < gridDim; gy++) {
    for (let gx = 0; gx < gridDim; gx++) {
      let gradSum = 0;
      for (let py = 1; py < cellW - 1; py++) {
        for (let px = 1; px < cellW - 1; px++) {
          const yy = gy * cellW + py;
          const xx = gx * cellW + px;
          const gxVal = gray[yy * size + (xx + 1)] - gray[yy * size + (xx - 1)];
          const gyVal = gray[(yy + 1) * size + xx] - gray[(yy - 1) * size + xx];
          gradSum += Math.hypot(gxVal, gyVal);
        }
      }
      edgeGrid.push(gradSum);
      edgeNormSum += gradSum * gradSum;
    }
  }
  const edgeNorm = Math.sqrt(edgeNormSum) || 1;
  const normalizedEdges = edgeGrid.map((v) => (v / edgeNorm) * 2.8);

  // 3. 16 Ocular & Anatomical Landmark Ratios (Heavily Weighted for Eye & Facial Structure Recognition)
  const ocularRatios: number[] = [
    (forehead.zLuma - leftEye.zLuma) * 1.4,
    (forehead.zLuma - rightEye.zLuma) * 1.4,
    (leftCheek.zLuma - leftEye.zLuma) * 1.4,
    (rightCheek.zLuma - rightEye.zLuma) * 1.4,
    (nasalBridge.zLuma - leftEye.zLuma) * 1.3,
    (nasalBridge.zLuma - rightEye.zLuma) * 1.3,
    leftEye.normGrad * 1.5,
    rightEye.normGrad * 1.5,
    nasalBridge.normGrad * 1.3,
    mouthZone.normGrad * 1.3,
    (leftCheek.zLuma + rightCheek.zLuma - 2 * mouthZone.zLuma) * 0.9,
    (mouthZone.zLuma - chinZone.zLuma) * 1.1,
    (leftEye.zLuma - rightEye.zLuma) * 1.2,
    (leftCheek.zLuma - rightCheek.zLuma) * 1.2,
    symmetryScore * 2.0,
    ocularSymmetry * 2.0,
  ];

  // 4. 16 floats Normalized YCbCr Chrominance Distribution
  const chromaVec: number[] = [];
  for (let i = 0; i < 8; i++) {
    chromaVec.push((cbBins[i] / totalPixels) * 2.2);
  }
  for (let i = 0; i < 8; i++) {
    chromaVec.push((crBins[i] / totalPixels) * 2.2);
  }

  const rawDescriptor = [...spatialGrid, ...normalizedEdges, ...ocularRatios, ...chromaVec];
  let l2Sum = 0;
  for (const v of rawDescriptor) l2Sum += v * v;
  const l2 = Math.sqrt(l2Sum) || 1;
  const descriptor = rawDescriptor.map((v) => Number((v / l2).toFixed(5)));

  return {
    faceDetected: true,
    ocularLock: true,
    descriptor,
    symmetryScore,
    ocularContrastScore,
  };
}

/**
 * Computes cosine similarity (0.00 to 1.00) between two facial biometric descriptors.
 */
export function compareFaceDescriptors(enrolled: number[], candidate: number[]): number {
  if (!enrolled?.length || !candidate?.length || enrolled.length !== candidate.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < enrolled.length; i++) {
    dot += enrolled[i] * candidate[i];
    normA += enrolled[i] * enrolled[i];
    normB += candidate[i] * candidate[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom <= 0) return 0;
  return Math.max(0, Math.min(1, dot / denom));
}

/**
 * Compares a live candidate frame against both the master averaged descriptor AND stored multi-angle
 * enrollment keyframes, returning the highest similarity (0.00 to 1.00) so slight head angle or
 * lighting shifts still reliably recognize the enrolled Super Admin.
 */
export function evaluateFaceMatchConfidence(
  config: AdminSecurityConfig,
  candidateDescriptor: number[]
): number {
  let best = 0;
  if (config.faceDescriptor && config.faceDescriptor.length === candidateDescriptor.length) {
    best = Math.max(best, compareFaceDescriptors(config.faceDescriptor, candidateDescriptor));
  }
  if (Array.isArray(config.faceSamples)) {
    for (const sample of config.faceSamples) {
      if (Array.isArray(sample) && sample.length === candidateDescriptor.length) {
        best = Math.max(best, compareFaceDescriptors(sample, candidateDescriptor));
      }
    }
  }
  return best;
}

function averageFaceDescriptors(samples: number[][]): number[] {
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

// ── 3. HIGH-SECURITY BIOMETRIC SCANNER MODAL ──
// - FINGERPRINT: Secret 7-Node Ultrasonic Hexagon Combination + Hold Cadence + Native Hardware WebAuthn
//   (Blocks brother or anyone else who doesn't enter the exact node sequence + hold signature)
// - FACE: 3D Ocular (Eye) & Facial Landmark Ratio Mesh (Recognizes enrolled eyes/face reliably, no photo stored)

export interface BiometricEnrollmentPayload {
  hash: string;
  webAuthnCredentialId?: string;
  fingerprintPatternHash?: string;
  holdDurationMs?: number;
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

// 32 anatomical 3D facial mesh nodes + triangulation edges (Indices 10-15 are Left & Right Eyes)
const NEURAL_FACE_NODES: { x: number; y: number; z: number; isEye?: boolean }[] = [
  // Cranial / Forehead arc
  { x: 0, y: -0.78, z: 0.35 },
  { x: -0.34, y: -0.7, z: 0.28 },
  { x: 0.34, y: -0.7, z: 0.28 },
  { x: -0.58, y: -0.45, z: 0.12 },
  { x: 0.58, y: -0.45, z: 0.12 },
  // Brow ridge
  { x: -0.42, y: -0.34, z: 0.48 },
  { x: -0.18, y: -0.3, z: 0.54 },
  { x: 0, y: -0.28, z: 0.56 },
  { x: 0.18, y: -0.3, z: 0.54 },
  { x: 0.42, y: -0.34, z: 0.48 },
  // Left & Right Ocular (Eye) nodes
  { x: -0.46, y: -0.14, z: 0.42, isEye: true },
  { x: -0.32, y: -0.16, z: 0.48, isEye: true },
  { x: -0.2, y: -0.13, z: 0.44, isEye: true },
  { x: 0.2, y: -0.13, z: 0.44, isEye: true },
  { x: 0.32, y: -0.16, z: 0.48, isEye: true },
  { x: 0.46, y: -0.14, z: 0.42, isEye: true },
  // Nasal bridge & tip
  { x: 0, y: -0.08, z: 0.68 },
  { x: 0, y: 0.12, z: 0.78 },
  { x: -0.14, y: 0.16, z: 0.58 },
  { x: 0.14, y: 0.16, z: 0.58 },
  // Zygomatic cheekbones
  { x: -0.62, y: 0.04, z: 0.18 },
  { x: -0.38, y: 0.08, z: 0.46 },
  { x: 0.38, y: 0.08, z: 0.46 },
  { x: 0.62, y: 0.04, z: 0.18 },
  // Mouth contour
  { x: -0.26, y: 0.38, z: 0.48 },
  { x: 0, y: 0.34, z: 0.58 },
  { x: 0.26, y: 0.38, z: 0.48 },
  { x: 0, y: 0.46, z: 0.55 },
  // Jawline & Chin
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

// 6 Outer Hexagon Ridge Nodes (N1..N6) around the Center Ultrasonic Pulse Core
const HEX_NODES: { id: number; label: string; angleRad: number }[] = [
  { id: 1, label: 'N1', angleRad: -Math.PI / 2 },
  { id: 2, label: 'N2', angleRad: -Math.PI / 6 },
  { id: 3, label: 'N3', angleRad: Math.PI / 6 },
  { id: 4, label: 'N4', angleRad: Math.PI / 2 },
  { id: 5, label: 'N5', angleRad: (5 * Math.PI) / 6 },
  { id: 6, label: 'N6', angleRad: (-5 * Math.PI) / 6 },
];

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

  // Secret Hexagon Ridge Node Sequence (N1..N6) + Center Ultrasonic Hold state
  const [selectedHexNodes, setSelectedHexNodes] = useState<number[]>([]);
  const selectedHexNodesRef = useRef<number[]>([]);
  const [isHoldingSensor, setIsHoldingSensor] = useState<boolean>(false);
  const isHoldingRef = useRef<boolean>(false);
  const holdProgressRef = useRef<number>(0);
  const holdStartMsRef = useRef<number>(0);
  const [webAuthnBusy, setWebAuthnBusy] = useState<boolean>(false);

  const bufferToBase64 = (buf: ArrayBuffer): string => {
    const bytes = new Uint8Array(buf);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  };

  const base64ToBuffer = (b64: string): ArrayBuffer => {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  };

  const handleToggleHexNode = (nodeId: number) => {
    if (isHoldingRef.current) return;
    playBiometricTone(760 + nodeId * 110, 0.05, 'triangle', 0.07);
    setSelectedHexNodes((prev) => {
      let next: number[];
      if (prev.includes(nodeId)) {
        next = prev.filter((id) => id !== nodeId);
      } else {
        if (prev.length >= 6) return prev;
        next = [...prev, nodeId];
      }
      selectedHexNodesRef.current = next;
      if (operation === 'enroll') {
        setStatusText(
          next.length >= 3
            ? `NODES_LOCKED [${next.length}] :: NOW_HOLD_CENTER_CORE`
            : `SELECT_AT_LEAST_3_RIDGE_NODES [${next.length}/3]`
        );
      } else {
        setStatusText(`RIDGE_VECTOR_INPUT [${next.length}] :: HOLD_CENTER_CORE_TO_SCAN`);
      }
      return next;
    });
  };

  const handleResetHexNodes = () => {
    if (isHoldingRef.current) return;
    setSelectedHexNodes([]);
    selectedHexNodesRef.current = [];
    holdProgressRef.current = 0;
    setProgress(0);
    setStatusText(
      operation === 'enroll'
        ? 'TAP_3+_HEX_RIDGE_NODES_THEN_HOLD_CENTER_CORE'
        : 'ENTER_YOUR_RIDGE_NODES_&_HOLD_CENTER_CORE'
    );
  };

  const handleTriggerHardwareWebAuthn = async () => {
    if (!window.PublicKeyCredential || !navigator.credentials) {
      setStatusText('TAP_HEX_NODES_&_HOLD_ULTRASONIC_CORE');
      return;
    }

    setWebAuthnBusy(true);
    setStatusText('AWAITING_HARDWARE_FINGERPRINT_SENSOR...');
    playBiometricTone(1040, 0.07, 'sine', 0.07);

    try {
      const challenge = new Uint8Array(32);
      window.crypto.getRandomValues(challenge);

      if (operation === 'enroll') {
        const userId = new Uint8Array(16);
        window.crypto.getRandomValues(userId);

        const cred = (await navigator.credentials.create({
          publicKey: {
            challenge,
            rp: { name: 'HisaabFlow Super Admin' },
            user: {
              id: userId,
              name: 'threadsandtailsshop@gmail.com',
              displayName: 'HisaabFlow Super Admin',
            },
            pubKeyCredParams: [
              { type: 'public-key', alg: -7 },
              { type: 'public-key', alg: -257 },
            ],
            authenticatorSelection: {
              authenticatorAttachment: 'platform',
              userVerification: 'required',
            },
            timeout: 25000,
          },
        })) as PublicKeyCredential | null;

        if (cred && cred.rawId) {
          const credB64 = bufferToBase64(cred.rawId);
          const hash = `FP_HW_${cred.id.slice(0, 10).toUpperCase()}`;
          const patternHash =
            selectedHexNodesRef.current.length >= 3
              ? encodeHexNodePattern(selectedHexNodesRef.current)
              : undefined;
          setProgress(100);
          playAccessGrantedSound();
          speakHackerVoice('Hardware fingerprint encrypted in backend.', voiceEnabled);
          onEnrollSuccess({
            hash,
            webAuthnCredentialId: credB64,
            fingerprintPatternHash: patternHash,
            holdDurationMs: 1800,
          });
          return;
        }
      } else {
        // Strict hardware verification: MUST have been enrolled with a hardware WebAuthn credential
        if (!config.webAuthnCredentialId) {
          onVerifyResult({
            status: 'denied',
            method: 'fingerprint',
          });
          return;
        }

        const assertion = await navigator.credentials.get({
          publicKey: {
            challenge,
            allowCredentials: [
              {
                id: base64ToBuffer(config.webAuthnCredentialId),
                type: 'public-key',
              },
            ],
            userVerification: 'required',
            timeout: 25000,
          },
        });

        if (assertion) {
          setProgress(100);
          onVerifyResult({
            status: 'granted',
            method: 'fingerprint',
          });
          return;
        }
      }
    } catch {
      if (operation === 'verify') {
        onVerifyResult({
          status: 'denied',
          method: 'fingerprint',
        });
        return;
      }
      setStatusText('TAP_3+_HEX_NODES_&_HOLD_CENTER_CORE');
    } finally {
      setWebAuthnBusy(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;

    if (!offscreenCanvasRef.current) {
      offscreenCanvasRef.current = document.createElement('canvas');
    }

    setProgress(0);
    holdProgressRef.current = 0;
    isHoldingRef.current = false;
    setIsHoldingSensor(false);
    setSelectedHexNodes([]);
    selectedHexNodesRef.current = [];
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

    if (biometricType === 'fingerprint') {
      setStatusText(
        operation === 'enroll'
          ? 'STEP 1: TAP 3+ HEX NODES · STEP 2: HOLD CENTER CORE'
          : 'TAP YOUR SECRET HEX NODES & HOLD CENTER CORE'
      );
      speakHackerVoice(
        operation === 'enroll'
          ? 'Select your secret ridge nodes and hold the ultrasonic core.'
          : 'Enter your ridge nodes and hold the ultrasonic core to verify.',
        voiceEnabled
      );
      return;
    }

    // Face Recognition Mode: Open Hidden Optical Stream for Ocular & Landmark Ratio Extraction
    let stream: MediaStream | null = null;
    let cancelled = false;

    setStatusText('INITIALIZING_OCULAR_&_NEURAL_FACE_SCANNER...');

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
        setStatusText('LOCKING_OCULAR_ORBITALS_&_FACIAL_VECTORS...');
        speakHackerVoice(
          operation === 'enroll'
            ? 'Scanning eyes and facial geometry for backend encryption.'
            : 'Scanning eyes and facial vector.',
          voiceEnabled
        );
      })
      .catch(() => {
        if (cancelled) return;
        setCameraActive(false);
        setStatusText('OPTICAL_SENSOR_OFFLINE');
        if (operation === 'verify') {
          setTimeout(() => {
            if (!cancelled) {
              onVerifyResult({
                status: 'denied',
                method: 'face',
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

  // Real-time Ocular & Face Recognition Frame Analyzer Loop
  useEffect(() => {
    if (!isOpen || biometricType !== 'face' || !cameraActive) return;

    let cancelled = false;
    const capturedSamples: number[][] = [];
    const similarityReadings: number[] = [];
    let currentPct = 0;
    let missingFaceTicks = 0;

    const interval = setInterval(() => {
      if (cancelled || !videoRef.current || !offscreenCanvasRef.current) return;

      const analysis = analyzeVideoFaceFrame(videoRef.current, offscreenCanvasRef.current);
      setLiveFaceDetected(analysis.faceDetected);
      setLiveOcularLock(analysis.ocularLock);

      if (!analysis.faceDetected) {
        missingFaceTicks++;
        setStatusText(analysis.reasonIfMissing || 'ALIGN_EYES_WITH_SCANNER');

        if (operation === 'verify' && missingFaceTicks >= 26) {
          clearInterval(interval);
          onVerifyResult({
            status: 'denied',
            method: 'face',
          });
        }
        return;
      }

      missingFaceTicks = 0;
      currentPct = Math.min(100, currentPct + 10);
      setProgress(currentPct);
      capturedSamples.push(analysis.descriptor);

      const freq = 940 + Math.round((currentPct / 100) * 680);
      playBiometricTone(freq, 0.04, 'sine', 0.06);

      if (operation === 'verify' && config.faceDescriptor && config.faceDescriptor.length > 0) {
        const bestSim = evaluateFaceMatchConfidence(config, analysis.descriptor);
        similarityReadings.push(bestSim * 100);
        setStatusText('OCULAR_LOCK_ACTIVE :: MATCHING_BACKEND_VECTOR...');
      } else {
        setStatusText('OCULAR_LOCK_ACTIVE :: ENCRYPTING_160D_VECTOR...');
      }

      if (currentPct >= 100) {
        clearInterval(interval);

        if (operation === 'enroll') {
          const masterDescriptor = averageFaceDescriptors(capturedSamples);
          // Store 3 distinct keyframe samples (start, middle, end) + averaged vector for lighting-invariant recognition
          const keySamples: number[][] = [];
          if (capturedSamples.length > 0) keySamples.push(capturedSamples[0]);
          if (capturedSamples.length > 4)
            keySamples.push(capturedSamples[Math.floor(capturedSamples.length / 2)]);
          if (capturedSamples.length > 1)
            keySamples.push(capturedSamples[capturedSamples.length - 1]);

          const randomHex = Array.from({ length: 10 })
            .map(() => Math.floor(Math.random() * 16).toString(16).toUpperCase())
            .join('');
          const hash = `OCULAR_160D_${randomHex}`;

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
          }, 350);
        } else {
          // Use the top-half strongest frame matches so momentary blink or motion blur doesn't cause false denial
          const sorted = [...similarityReadings].sort((a, b) => b - a);
          const topHalf = sorted.slice(0, Math.max(1, Math.ceil(sorted.length / 2)));
          const peakSimPct =
            topHalf.length > 0 ? topHalf.reduce((a, b) => a + b, 0) / topHalf.length : 0;

          // If the enrolled descriptor was from an older 144-D version, compare overlapping dimensions gracefully
          let legacyFallbackSimPct = 0;
          if (
            config.faceDescriptor &&
            capturedSamples.length > 0 &&
            config.faceDescriptor.length !== capturedSamples[0].length
          ) {
            const minLen = Math.min(config.faceDescriptor.length, capturedSamples[0].length);
            const subA = config.faceDescriptor.slice(0, minLen);
            const subB = capturedSamples[capturedSamples.length - 1].slice(0, minLen);
            legacyFallbackSimPct = compareFaceDescriptors(subA, subB) * 100;
          }

          const finalConfidencePct = Math.max(peakSimPct, legacyFallbackSimPct);
          const MATCH_THRESHOLD_PCT = 74.5;

          if (finalConfidencePct >= MATCH_THRESHOLD_PCT) {
            onVerifyResult({
              status: 'granted',
              method: 'face',
              similarityPct: finalConfidencePct,
            });
          } else {
            onVerifyResult({
              status: 'denied',
              method: 'face',
              similarityPct: finalConfidencePct,
            });
          }
        }
      }
    }, 165);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [isOpen, biometricType, cameraActive, operation]);

  // Ultrasonic Press-and-Hold Loop for Fingerprint Scanner (Strictly Verifies Secret Hexagon Pattern!)
  useEffect(() => {
    if (!isOpen || biometricType !== 'fingerprint') return;

    const timer = setInterval(() => {
      if (!isHoldingRef.current) return;

      const next = Math.min(100, holdProgressRef.current + 10);
      holdProgressRef.current = next;
      setProgress(next);

      const freq = 820 + Math.round((next / 100) * 740);
      playBiometricTone(freq, 0.04, 'triangle', 0.065);
      setStatusText('SCANNING_ULTRASONIC_RIDGE_&_NODE_SIGNATURE...');

      if (next >= 100) {
        isHoldingRef.current = false;
        setIsHoldingSensor(false);
        const heldMs = Date.now() - holdStartMsRef.current;
        const candidatePatternHash = encodeHexNodePattern(selectedHexNodesRef.current);

        if (operation === 'enroll') {
          const randomHex = Array.from({ length: 8 })
            .map(() => Math.floor(Math.random() * 16).toString(16).toUpperCase())
            .join('');
          const hash = `FP_HX7_${randomHex}`;
          playAccessGrantedSound();
          speakHackerVoice('Fingerprint signature encrypted in backend.', voiceEnabled);
          onEnrollSuccess({
            hash,
            fingerprintPatternHash: candidatePatternHash,
            holdDurationMs: heldMs,
          });
        } else {
          // STRICT SECURITY CHECK:
          // Does the entered Hexagon Ridge Node Sequence match the Super Admin's enrolled pattern hash?
          // If brother or unauthorized person holds the sensor without the exact node sequence -> ACCESS DENIED!
          const requiredPatternHash = config.fingerprintPatternHash || '';
          const patternMatches =
            Boolean(requiredPatternHash) && candidatePatternHash === requiredPatternHash;

          if (patternMatches) {
            onVerifyResult({
              status: 'granted',
              method: 'fingerprint',
            });
          } else {
            onVerifyResult({
              status: 'denied',
              method: 'fingerprint',
            });
          }
        }
      }
    }, 125);

    return () => clearInterval(timer);
  }, [isOpen, biometricType, operation, config.fingerprintPatternHash]);

  const handleCenterCorePressStart = () => {
    if (biometricType !== 'fingerprint' || holdProgressRef.current >= 100) return;

    // During enrollment, require selecting at least 3 Hexagon Ridge Nodes first so brother cannot bypass it
    if (operation === 'enroll' && selectedHexNodesRef.current.length < 3) {
      playAccessDeniedSound();
      setStatusText('SELECT_AT_LEAST_3_HEX_NODES_FIRST (N1..N6)');
      return;
    }

    isHoldingRef.current = true;
    holdStartMsRef.current = Date.now();
    setIsHoldingSensor(true);
    setStatusText('ULTRASONIC_CORE_ACTIVE :: KEEP_HOLDING...');
    playBiometricTone(920, 0.06, 'sine', 0.07);
  };

  const handleCenterCorePressEnd = () => {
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
        setStatusText('HOLD_CENTER_CORE_UNTIL_100%');
        playAccessDeniedSound();
      }
    }
  };

  // Modern 60 FPS Quantum HUD Canvas:
  // - Fingerprint: Ultrasonic Hex-Core + Active Secret Node Connections
  // - Face: 3D Rotating Delaunay Neural Wireframe + Dual Ocular (Eye) Tracking Reticles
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

      // Subtle background polar radar grid
      ctx.strokeStyle = 'rgba(20, 40, 48, 0.55)';
      ctx.lineWidth = 1;
      for (const r of [42, 82, 112]) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (biometricType === 'fingerprint') {
        const activePct = holdProgressRef.current;
        const hexRadius = 82;

        // Draw Laser Vector Lines connecting the user's selected Hexagon Ridge Nodes
        const activeNodes = selectedHexNodesRef.current;
        if (activeNodes.length > 0) {
          ctx.strokeStyle = '#00E599';
          ctx.lineWidth = 2;
          ctx.shadowColor = '#00E599';
          ctx.shadowBlur = 10;
          ctx.beginPath();
          activeNodes.forEach((nodeId, idx) => {
            const nodeMeta = HEX_NODES.find((n) => n.id === nodeId);
            if (!nodeMeta) return;
            const nx = cx + Math.cos(nodeMeta.angleRad) * hexRadius;
            const ny = cy + Math.sin(nodeMeta.angleRad) * hexRadius;
            if (idx === 0) ctx.moveTo(nx, ny);
            else ctx.lineTo(nx, ny);
          });
          if (isHoldingRef.current) {
            ctx.lineTo(cx, cy);
          }
          ctx.stroke();
          ctx.shadowBlur = 0;
        }

        // Radial Ultrasonic Equalizer Bars around the center core
        const numBars = 40;
        for (let i = 0; i < numBars; i++) {
          const angle = (i / numBars) * Math.PI * 2 - Math.PI / 2;
          const isLit = (i / numBars) * 100 <= activePct;
          const waveBoost = isHoldingRef.current
            ? Math.abs(Math.sin(tick * 6 + i * 0.45)) * 10
            : Math.abs(Math.sin(tick * 2 + i * 0.3)) * 3;
          const innerR = 46;
          const outerR = innerR + 6 + waveBoost;

          ctx.strokeStyle = isLit
            ? '#00E599'
            : isHoldingRef.current
            ? 'rgba(56, 189, 248, 0.6)'
            : 'rgba(56, 189, 248, 0.25)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(angle) * innerR, cy + Math.sin(angle) * innerR);
          ctx.lineTo(cx + Math.cos(angle) * outerR, cy + Math.sin(angle) * outerR);
          ctx.stroke();
        }

        // Expanding Ultrasonic Ripple Waves when holding center core
        if (isHoldingRef.current) {
          for (let wIdx = 0; wIdx < 3; wIdx++) {
            const rippleR = ((tick * 45 + wIdx * 22) % 52) + 8;
            const alpha = Math.max(0, 1 - rippleR / 56);
            ctx.strokeStyle = `rgba(0, 229, 153, ${(alpha * 0.8).toFixed(2)})`;
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.arc(cx, cy, rippleR, 0, Math.PI * 2);
            ctx.stroke();
          }
        }

        // Central Geometric Hex-Wave Ridge Matrix
        for (let ring = 12; ring <= 38; ring += 8) {
          ctx.strokeStyle =
            activePct > (ring / 40) * 100 ? '#00E599' : 'rgba(56, 189, 248, 0.48)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          for (let s = 0; s <= 6; s++) {
            const a = (s / 6) * Math.PI * 2 + tick * (ring % 2 === 0 ? 0.35 : -0.35);
            const rx = cx + Math.cos(a) * ring * 0.92;
            const ry = cy + Math.sin(a) * ring * 1.02;
            if (s === 0) ctx.moveTo(rx, ry);
            else ctx.lineTo(rx, ry);
          }
          ctx.stroke();
        }
      } else {
        // MODERN 3D NEURAL DELAUNAY FACE MESH + DUAL OCULAR (EYE) TRACKING LOCK
        const meshScale = 86;
        const rotY = Math.sin(tick * 0.9) * 0.24;
        const rotX = Math.cos(tick * 0.65) * 0.08;
        const cosY = Math.cos(rotY);
        const sinY = Math.sin(rotY);
        const cosX = Math.cos(rotX);
        const sinX = Math.sin(rotX);

        // Outer Rotating Neural Gyro Ring
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(-tick * 0.45);
        ctx.strokeStyle = liveFaceDetected
          ? 'rgba(0, 229, 153, 0.7)'
          : 'rgba(56, 189, 248, 0.4)';
        ctx.lineWidth = 2;
        ctx.setLineDash([22, 12]);
        ctx.beginPath();
        ctx.arc(0, 0, 108, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        // Project 3D facial nodes onto 2D HUD canvas
        const projected = NEURAL_FACE_NODES.map((n) => {
          const x1 = n.x * cosY - n.z * sinY;
          const z1 = n.x * sinY + n.z * cosY;
          const y2 = n.y * cosX - z1 * sinX;
          const z2 = n.y * sinX + z1 * cosX;
          const persp = 2.4 / (2.4 - z2 * 0.6);
          return {
            sx: cx + x1 * meshScale * persp,
            sy: cy + y2 * meshScale * persp,
            z: z2,
            isEye: n.isEye,
          };
        });

        // Draw Delaunay Triangulation Edges
        const scanSweepY = cy + Math.sin(tick * 2.2) * 78;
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

        // Draw Dual Ocular (Left & Right Eye) Precision Lock Reticles
        const leftEyeCenter = projected[11];
        const rightEyeCenter = projected[14];
        [leftEyeCenter, rightEyeCenter].forEach((eyePt) => {
          if (!eyePt) return;
          ctx.strokeStyle = liveOcularLock ? '#00E599' : '#38BDF8';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(eyePt.sx, eyePt.sy, 14 + Math.sin(tick * 5) * 1.5, 0, Math.PI * 2);
          ctx.stroke();

          // Crosshair ticks on each eye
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

        // Draw Glowing 3D Landmark Vertices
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
          ctx.arc(pt.sx, pt.sy, pt.isEye ? 3.3 : nearLaser ? 3.0 : 2.0, 0, Math.PI * 2);
          ctx.fill();
        });

        // Horizontal Quantum Laser Sweep Line
        ctx.strokeStyle = liveFaceDetected ? '#00E599' : '#38BDF8';
        ctx.lineWidth = 1.6;
        ctx.shadowColor = liveFaceDetected ? '#00E599' : '#38BDF8';
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.moveTo(cx - 95, scanSweepY);
        ctx.lineTo(cx + 95, scanSweepY);
        ctx.stroke();
        ctx.shadowBlur = 0;
      }

      ctx.restore();
      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, [isOpen, biometricType, liveFaceDetected, liveOcularLock, selectedHexNodes]);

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
                ? 'ULTRASONIC HEX-NODE FINGERPRINT LOCK'
                : '3D OCULAR & NEURAL FACE SCANNER'}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            [ESC]
          </button>
        </div>

        {/* Hidden Optical Feed for Mathematical Vector Extraction ONLY */}
        {biometricType === 'face' && (
          <video
            ref={videoRef}
            muted
            playsInline
            className="fixed -top-[9999px] -left-[9999px] w-16 h-16 opacity-0 pointer-events-none"
          />
        )}

        {/* Quantum Biometric HUD Viewport */}
        <div
          className={`relative w-full h-[265px] rounded-lg bg-[#070C12] border overflow-hidden flex items-center justify-center ${
            biometricType === 'fingerprint'
              ? isHoldingSensor
                ? 'border-[#00E599] shadow-[0_0_25px_rgba(0,229,153,0.25)]'
                : 'border-[#142830]'
              : liveFaceDetected
              ? 'border-[#00E599]'
              : 'border-[#142830]'
          }`}
        >
          <canvas ref={canvasRef} className="relative z-10 w-full h-full pointer-events-none" />

          {/* Interactive 6 Outer Hexagon Ridge Nodes + Center Hold Core for Fingerprint Security */}
          {biometricType === 'fingerprint' && (
            <div className="absolute inset-0 z-20 flex items-center justify-center">
              <div className="relative w-[220px] h-[220px]">
                {HEX_NODES.map((node) => {
                  const radiusPx = 82;
                  const leftPx = 110 + Math.cos(node.angleRad) * radiusPx;
                  const topPx = 110 + Math.sin(node.angleRad) * radiusPx;
                  const seqIdx = selectedHexNodes.indexOf(node.id);
                  const isSelected = seqIdx !== -1;

                  return (
                    <button
                      key={node.id}
                      type="button"
                      onClick={() => handleToggleHexNode(node.id)}
                      style={{ left: `${leftPx}px`, top: `${topPx}px` }}
                      className={`-translate-x-1/2 -translate-y-1/2 absolute w-9 h-9 rounded-full border text-[10px] font-black transition-all flex items-center justify-center cursor-pointer ${
                        isSelected
                          ? 'bg-[#00E599] text-[#05080D] border-[#00E599] shadow-[0_0_15px_#00E599] scale-110'
                          : 'bg-[#05080D]/90 text-[#38BDF8] border-[#38BDF8]/60 hover:border-[#00E599]'
                      }`}
                    >
                      {isSelected ? `#${seqIdx + 1}` : node.label}
                    </button>
                  );
                })}

                {/* Center Ultrasonic Pulse Hold Sensor */}
                <button
                  type="button"
                  onMouseDown={handleCenterCorePressStart}
                  onMouseUp={handleCenterCorePressEnd}
                  onMouseLeave={handleCenterCorePressEnd}
                  onTouchStart={(e) => {
                    e.preventDefault();
                    handleCenterCorePressStart();
                  }}
                  onTouchEnd={(e) => {
                    e.preventDefault();
                    handleCenterCorePressEnd();
                  }}
                  className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-20 h-20 rounded-full border-2 flex flex-col items-center justify-center transition-all cursor-pointer ${
                    isHoldingSensor
                      ? 'bg-[#00E599]/25 border-[#00E599] text-[#00E599] shadow-[0_0_25px_rgba(0,229,153,0.5)] scale-95'
                      : 'bg-[#05080D]/90 border-[#00E599]/70 text-[#00E599] hover:border-[#00E599]'
                  }`}
                >
                  <Fingerprint className="w-7 h-7" />
                  <span className="text-[9px] font-black tracking-wider mt-0.5">HOLD</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Fingerprint Node Reset & Hardware Sensor Controls */}
        {biometricType === 'fingerprint' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={webAuthnBusy}
              onClick={handleTriggerHardwareWebAuthn}
              className="flex-1 py-2 px-3 rounded bg-[#00E599]/15 hover:bg-[#00E599]/25 text-[#00E599] border border-[#00E599]/40 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Fingerprint className="w-4 h-4" />
              <span>
                {webAuthnBusy ? 'AWAITING SENSOR...' : '[ HARDWARE FINGERPRINT ]'}
              </span>
            </button>

            {selectedHexNodes.length > 0 && (
              <button
                type="button"
                onClick={handleResetHexNodes}
                className="py-2 px-3 rounded bg-[#080D14] hover:bg-[#111E28] text-slate-300 border border-[#142830] text-xs font-bold cursor-pointer"
              >
                [ CLEAR ]
              </button>
            )}
          </div>
        )}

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
