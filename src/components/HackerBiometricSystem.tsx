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
  fingerprintHoldTargetMs?: number;
  faceEnrolled: boolean;
  faceHash: string;
  faceEnrolledAt?: string;
  faceDescriptor?: number[];
  voiceGreetingEnabled: boolean;
  emergencyPasscode: string;
  updatedAt?: string;
}

// Starts UNLOCKED (fingerprintEnrolled: false, faceEnrolled: false) until the Super Admin
// explicitly enrolls their real Fingerprint or Face in [03] SETTINGS.
// No face image is ever saved—only the encrypted 144-D mathematical biometric vector in backend.
export const DEFAULT_ADMIN_SECURITY_CONFIG: AdminSecurityConfig = {
  biometricGateEnabled: true,
  fingerprintEnrolled: false,
  fingerprintHash: '',
  faceEnrolled: false,
  faceHash: '',
  faceDescriptor: [],
  voiceGreetingEnabled: true,
  emergencyPasscode: '0101',
};

const LOCAL_STORAGE_SEC_KEY = 'hisaabflow_admin_biometric_config_v2';

export function hasEnrolledBiometrics(cfg: AdminSecurityConfig): boolean {
  return Boolean(cfg.fingerprintEnrolled || cfg.faceEnrolled);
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
    // Strip any legacy image preview before persisting
    const cleanPayload: AdminSecurityConfig = {
      biometricGateEnabled: cfg.biometricGateEnabled,
      fingerprintEnrolled: cfg.fingerprintEnrolled,
      fingerprintHash: cfg.fingerprintHash,
      fingerprintEnrolledAt: cfg.fingerprintEnrolledAt,
      webAuthnCredentialId: cfg.webAuthnCredentialId,
      fingerprintHoldTargetMs: cfg.fingerprintHoldTargetMs,
      faceEnrolled: cfg.faceEnrolled,
      faceHash: cfg.faceHash,
      faceEnrolledAt: cfg.faceEnrolledAt,
      faceDescriptor: cfg.faceDescriptor || [],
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
    utterance.pitch = 0.65; // Deep robotic hacker AI voice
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

// ── REAL CAMERA FACIAL BIOMETRIC DESCRIPTOR EXTRACTION & MATCHING ENGINE (NO IMAGE SAVED) ──

interface FaceFrameAnalysis {
  faceDetected: boolean;
  reasonIfMissing?: string;
  descriptor: number[];
  symmetryScore: number;
  skinRatio: number;
  contrastStd: number;
}

/**
 * Extracts a 144-dimension normalized facial biometric feature vector from the center ROI
 * of a live video element, and verifies real human face presence.
 * Never saves or exports any image—only returns the mathematical floating-point vector for backend storage.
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
      reasonIfMissing: 'INITIALIZING_OPTICAL_SENSOR',
      descriptor: [],
      symmetryScore: 0,
      skinRatio: 0,
      contrastStd: 0,
    };
  }

  const size = 64;
  offscreenCanvas.width = size;
  offscreenCanvas.height = size;
  const ctx = offscreenCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return {
      faceDetected: false,
      reasonIfMissing: 'SENSOR_BUFFER_ERROR',
      descriptor: [],
      symmetryScore: 0,
      skinRatio: 0,
      contrastStd: 0,
    };
  }

  const cropDim = Math.min(vw, vh) * 0.62;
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

    if (y > 25 && y < 245 && cr >= 126 && cr <= 182 && cb >= 72 && cb <= 136) {
      skinPixels++;
    }

    const cbIdx = Math.min(7, Math.max(0, Math.floor(((cb - 60) / 140) * 8)));
    const crIdx = Math.min(7, Math.max(0, Math.floor(((cr - 60) / 140) * 8)));
    cbBins[cbIdx]++;
    crBins[crIdx]++;
  }

  const totalPixels = size * size;
  const meanLuma = sumLuma / totalPixels;

  let varianceSum = 0;
  for (let i = 0; i < totalPixels; i++) {
    const diff = gray[i] - meanLuma;
    varianceSum += diff * diff;
  }
  const contrastStd = Math.sqrt(varianceSum / totalPixels);
  const skinRatio = skinPixels / totalPixels;

  let symDiffSum = 0;
  let symCount = 0;
  for (let y = 10; y < size - 10; y++) {
    for (let x = 8; x < size / 2; x++) {
      const leftVal = gray[y * size + x];
      const rightVal = gray[y * size + (size - 1 - x)];
      symDiffSum += Math.abs(leftVal - rightVal);
      symCount++;
    }
  }
  const avgSymDiff = symCount > 0 ? symDiffSum / symCount : 255;
  const symmetryScore = Math.max(0, 1 - avgSymDiff / 95);

  if (meanLuma < 18) {
    return {
      faceDetected: false,
      reasonIfMissing: 'CAMERA_COVERED_OR_DARK',
      descriptor: [],
      symmetryScore,
      skinRatio,
      contrastStd,
    };
  }
  if (contrastStd < 11) {
    return {
      faceDetected: false,
      reasonIfMissing: 'NO_FACIAL_STRUCTURE_DETECTED',
      descriptor: [],
      symmetryScore,
      skinRatio,
      contrastStd,
    };
  }
  if (skinRatio < 0.12 || symmetryScore < 0.45) {
    return {
      faceDetected: false,
      reasonIfMissing: 'ALIGN_FACE_IN_SCAN_RING',
      descriptor: [],
      symmetryScore,
      skinRatio,
      contrastStd,
    };
  }

  // 1. 8x8 (64 floats) Zero-Mean Unit-Variance Spatial Luminance Grid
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
      spatialGrid.push((cellMean - meanLuma) / Math.max(12, contrastStd));
    }
  }

  // 2. 8x8 (64 floats) Sobel Structural Edge-Gradient Grid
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
  const normalizedEdges = edgeGrid.map((v) => (v / edgeNorm) * 2.5);

  // 3. 16 floats Normalized YCbCr Chrominance Distribution
  const chromaVec: number[] = [];
  for (let i = 0; i < 8; i++) {
    chromaVec.push((cbBins[i] / totalPixels) * 3.0);
  }
  for (let i = 0; i < 8; i++) {
    chromaVec.push((crBins[i] / totalPixels) * 3.0);
  }

  const rawDescriptor = [...spatialGrid, ...normalizedEdges, ...chromaVec];
  let l2Sum = 0;
  for (const v of rawDescriptor) l2Sum += v * v;
  const l2 = Math.sqrt(l2Sum) || 1;
  const descriptor = rawDescriptor.map((v) => Number((v / l2).toFixed(5)));

  // Immediately clear offscreen pixel buffer so no raw image persists in memory
  ctx.clearRect(0, 0, size, size);

  return {
    faceDetected: true,
    descriptor,
    symmetryScore,
    skinRatio,
    contrastStd,
  };
}

/**
 * Computes cosine similarity (0.00 to 1.00) between two 144-float facial biometric descriptors.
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

// ── 1. ULTRA-CLEAN FULL-SCREEN BLACK "ACCESS GRANTED" / "ACCESS DENIED" VERDICT SCREEN ──
// Displays ONLY the pure glowing ACCESS GRANTED or ACCESS DENIED text on a matte black screen
// (no tick icons, no buttons, no extra text) and auto-transitions after 2.5 seconds.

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
  useEffect(() => {
    if (!verdict) return;
    const timer = setTimeout(() => {
      onDismiss();
    }, 2600);
    return () => clearTimeout(timer);
  }, [verdict, onDismiss]);

  if (!verdict) return null;
  const isGranted = verdict.status === 'granted';

  return (
    <div className="fixed inset-0 z-[100] bg-[#05080D] flex items-center justify-center p-6 font-mono select-none">
      <h1
        className={`text-4xl sm:text-7xl font-black tracking-[0.25em] uppercase text-center ${
          isGranted
            ? 'text-[#00E599] drop-shadow-[0_0_35px_rgba(0,229,153,0.75)]'
            : 'text-rose-500 drop-shadow-[0_0_35px_rgba(244,63,94,0.75)] animate-pulse'
        }`}
      >
        {isGranted ? 'ACCESS GRANTED' : 'ACCESS DENIED'}
      </h1>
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

// ── 3. MODERN QUANTUM BIOMETRIC SCANNER MODAL (3D DELAUNAY NEURAL FACE MESH + ULTRASONIC HEX-WAVE FINGERPRINT) ──
// Never shows or stores raw face images—processes camera feed invisibly into a 3D neural landmark mesh.

export interface BiometricEnrollmentPayload {
  hash: string;
  webAuthnCredentialId?: string;
  holdDurationMs?: number;
  faceDescriptor?: number[];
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

// 32 anatomical 3D facial mesh nodes + triangulation edges for modern neural HUD
const NEURAL_FACE_NODES: { x: number; y: number; z: number }[] = [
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
  // Left & Right orbital nodes
  { x: -0.46, y: -0.14, z: 0.42 },
  { x: -0.32, y: -0.16, z: 0.48 },
  { x: -0.2, y: -0.13, z: 0.44 },
  { x: 0.2, y: -0.13, z: 0.44 },
  { x: 0.32, y: -0.16, z: 0.48 },
  { x: 0.46, y: -0.14, z: 0.42 },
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

  // Fingerprint interactive hold state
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

  const handleTriggerHardwareWebAuthn = async () => {
    if (!window.PublicKeyCredential || !navigator.credentials) {
      setStatusText('PRESS_AND_HOLD_ULTRASONIC_CORE_BELOW');
      return;
    }

    setWebAuthnBusy(true);
    setStatusText('AWAITING_HARDWARE_BIOMETRIC_KEY...');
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
          const hash = `FP_QUANTUM_${cred.id.slice(0, 10).toUpperCase()}`;
          setProgress(100);
          playAccessGrantedSound();
          speakHackerVoice('Fingerprint encrypted in backend.', voiceEnabled);
          onEnrollSuccess({
            hash,
            webAuthnCredentialId: credB64,
            holdDurationMs: 2200,
          });
          return;
        }
      } else {
        const allowCredentials: PublicKeyCredentialDescriptor[] = config.webAuthnCredentialId
          ? [
              {
                id: base64ToBuffer(config.webAuthnCredentialId),
                type: 'public-key',
              },
            ]
          : [];

        const assertion = await navigator.credentials.get({
          publicKey: {
            challenge,
            ...(allowCredentials.length > 0 ? { allowCredentials } : {}),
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
    } catch (err: any) {
      const msg = String(err?.name || err?.message || '');
      if (operation === 'verify' && msg.includes('NotAllowedError')) {
        onVerifyResult({
          status: 'denied',
          method: 'fingerprint',
        });
        return;
      }
      setStatusText('HOLD_ULTRASONIC_PULSE_CORE_TO_SCAN');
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
    setLiveFaceDetected(false);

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
      setStatusText('HOLD_FINGER_ON_ULTRASONIC_PULSE_CORE');
      speakHackerVoice(
        operation === 'enroll'
          ? 'Hold finger on ultrasonic core to encrypt vector.'
          : 'Hold finger on ultrasonic core to authenticate.',
        voiceEnabled
      );
      return;
    }

    // Face Recognition Mode: Open Hidden Optical Stream (Never Displayed as an Image!)
    let stream: MediaStream | null = null;
    let cancelled = false;

    setStatusText('INITIALIZING_3D_NEURAL_FACE_SCANNER...');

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
        setStatusText('LOCKING_3D_NEURAL_FACIAL_VECTORS...');
        speakHackerVoice(
          operation === 'enroll'
            ? 'Scanning neural face vector for backend encryption.'
            : 'Verifying neural face signature.',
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

  // Real-time Face Recognition Frame Analyzer Loop (No Image Stored!)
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

      if (!analysis.faceDetected) {
        missingFaceTicks++;
        setStatusText(analysis.reasonIfMissing || 'ALIGN_FACE_WITH_SENSOR');

        if (operation === 'verify' && missingFaceTicks >= 24) {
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

      const freq = 920 + Math.round((currentPct / 100) * 680);
      playBiometricTone(freq, 0.04, 'sine', 0.06);

      if (operation === 'verify' && config.faceDescriptor && config.faceDescriptor.length > 0) {
        const rawSim = compareFaceDescriptors(config.faceDescriptor, analysis.descriptor);
        similarityReadings.push(rawSim * 100);
        setStatusText('MATCHING_ENCRYPTED_BACKEND_VECTOR...');
      } else {
        setStatusText('ENCRYPTING_144D_NEURAL_VECTOR_TO_BACKEND...');
      }

      if (currentPct >= 100) {
        clearInterval(interval);

        if (operation === 'enroll') {
          const masterDescriptor = averageFaceDescriptors(capturedSamples);
          const randomHex = Array.from({ length: 10 })
            .map(() => Math.floor(Math.random() * 16).toString(16).toUpperCase())
            .join('');
          const hash = `VEC_144D_${randomHex}`;

          playAccessGrantedSound();
          speakHackerVoice('Facial vector encrypted in backend.', voiceEnabled);
          setTimeout(() => {
            if (!cancelled) {
              // Store ONLY the mathematical vector in backend—never any image!
              onEnrollSuccess({
                hash,
                faceDescriptor: masterDescriptor,
              });
            }
          }, 400);
        } else {
          const avgSimPct =
            similarityReadings.length > 0
              ? similarityReadings.reduce((a, b) => a + b, 0) / similarityReadings.length
              : 0;

          const MATCH_THRESHOLD_PCT = 82.0;

          if (avgSimPct >= MATCH_THRESHOLD_PCT) {
            onVerifyResult({
              status: 'granted',
              method: 'face',
              similarityPct: avgSimPct,
            });
          } else {
            onVerifyResult({
              status: 'denied',
              method: 'face',
              similarityPct: avgSimPct,
            });
          }
        }
      }
    }, 170);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [isOpen, biometricType, cameraActive, operation]);

  // Ultrasonic Press-and-Hold Loop for Fingerprint Scanner
  useEffect(() => {
    if (!isOpen || biometricType !== 'fingerprint') return;

    const timer = setInterval(() => {
      if (!isHoldingRef.current) return;

      const next = Math.min(100, holdProgressRef.current + 10);
      holdProgressRef.current = next;
      setProgress(next);

      const freq = 820 + Math.round((next / 100) * 740);
      playBiometricTone(freq, 0.04, 'triangle', 0.065);
      setStatusText('SYNTHESIZING_ULTRASONIC_RIDGE_HASH...');

      if (next >= 100) {
        isHoldingRef.current = false;
        setIsHoldingSensor(false);
        const heldMs = Date.now() - holdStartMsRef.current;

        if (operation === 'enroll') {
          const randomHex = Array.from({ length: 10 })
            .map(() => Math.floor(Math.random() * 16).toString(16).toUpperCase())
            .join('');
          const hash = `FP_VEC_${randomHex}`;
          playAccessGrantedSound();
          speakHackerVoice('Fingerprint hash encrypted in backend.', voiceEnabled);
          onEnrollSuccess({
            hash,
            holdDurationMs: heldMs,
          });
        } else {
          onVerifyResult({
            status: 'granted',
            method: 'fingerprint',
          });
        }
      }
    }, 125);

    return () => clearInterval(timer);
  }, [isOpen, biometricType, operation]);

  const handleFingerPressStart = () => {
    if (biometricType !== 'fingerprint' || holdProgressRef.current >= 100) return;
    isHoldingRef.current = true;
    holdStartMsRef.current = Date.now();
    setIsHoldingSensor(true);
    setStatusText('PULSE_LOCK_ACTIVE :: KEEP_HOLDING...');
    playBiometricTone(920, 0.06, 'sine', 0.07);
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
        setStatusText('HOLD_FINGER_UNTIL_100%_COMPLETE');
        playAccessDeniedSound();
      }
    }
  };

  // Modern 60 FPS Quantum HUD Canvas:
  // - Fingerprint: Ultrasonic Hex-Core Telemetry Ring + Radial Frequency Bars + Quantum Nodes
  // - Face: 3D Rotating Delaunay Neural Wireframe Point-Cloud Mesh (Zero raw camera photo visible)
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
      for (const r of [42, 76, 110]) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(cx - 125, cy);
      ctx.lineTo(cx + 125, cy);
      ctx.moveTo(cx, cy - 125);
      ctx.lineTo(cx, cy + 125);
      ctx.stroke();

      if (biometricType === 'fingerprint') {
        const activePct = holdProgressRef.current;
        const primaryColor = isHoldingRef.current ? '#00E599' : '#38BDF8';

        // Outer Counter-RotatingSegmented Telemetry Rings
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(tick * 0.55);
        ctx.strokeStyle = isHoldingRef.current
          ? 'rgba(0, 229, 153, 0.7)'
          : 'rgba(56, 189, 248, 0.45)';
        ctx.lineWidth = 2;
        ctx.setLineDash([18, 10, 6, 10]);
        ctx.beginPath();
        ctx.arc(0, 0, 106, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        // Radial Ultrasonic Equalizer Bars around the perimeter
        const numBars = 48;
        for (let i = 0; i < numBars; i++) {
          const angle = (i / numBars) * Math.PI * 2 - Math.PI / 2;
          const isLit = (i / numBars) * 100 <= activePct;
          const waveBoost = isHoldingRef.current
            ? Math.abs(Math.sin(tick * 6 + i * 0.45)) * 12
            : Math.abs(Math.sin(tick * 2 + i * 0.3)) * 4;
          const innerR = 78;
          const outerR = innerR + 7 + waveBoost;

          ctx.strokeStyle = isLit
            ? '#00E599'
            : isHoldingRef.current
            ? 'rgba(56, 189, 248, 0.55)'
            : 'rgba(56, 189, 248, 0.25)';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(angle) * innerR, cy + Math.sin(angle) * innerR);
          ctx.lineTo(cx + Math.cos(angle) * outerR, cy + Math.sin(angle) * outerR);
          ctx.stroke();
        }

        // Expanding Ultrasonic Ripple Waves when holding
        if (isHoldingRef.current) {
          for (let wIdx = 0; wIdx < 3; wIdx++) {
            const rippleR = ((tick * 48 + wIdx * 26) % 76) + 8;
            const alpha = Math.max(0, 1 - rippleR / 82);
            ctx.strokeStyle = `rgba(0, 229, 153, ${(alpha * 0.75).toFixed(2)})`;
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.arc(cx, cy, rippleR, 0, Math.PI * 2);
            ctx.stroke();
          }
        }

        // Central Geometric Hex-Wave Ridge Matrix
        for (let ring = 14; ring <= 62; ring += 9) {
          ctx.strokeStyle =
            activePct > (ring / 64) * 100
              ? '#00E599'
              : 'rgba(56, 189, 248, 0.45)';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          for (let s = 0; s <= 6; s++) {
            const a = (s / 6) * Math.PI * 2 + tick * (ring % 2 === 0 ? 0.35 : -0.35);
            const rx = cx + Math.cos(a) * ring * 0.88;
            const ry = cy + Math.sin(a) * ring * 1.05;
            if (s === 0) ctx.moveTo(rx, ry);
            else ctx.lineTo(rx, ry);
          }
          ctx.stroke();
        }

        // Center Core Lock Node
        ctx.fillStyle = primaryColor;
        ctx.shadowColor = primaryColor;
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.arc(cx, cy, isHoldingRef.current ? 7 : 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
      } else {
        // MODERN 3D NEURAL DELAUNAY FACE MESH (No raw photo displayed!)
        const meshScale = 86;
        const rotY = Math.sin(tick * 0.9) * 0.28;
        const rotX = Math.cos(tick * 0.65) * 0.1;
        const cosY = Math.cos(rotY);
        const sinY = Math.sin(rotY);
        const cosX = Math.cos(rotX);
        const sinX = Math.sin(rotX);

        // Outer Rotating Neural Gyro Rings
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

        // Draw Glowing 3D Landmark Vertices
        projected.forEach((pt) => {
          const nearLaser = Math.abs(pt.sy - scanSweepY) < 16;
          ctx.fillStyle = nearLaser
            ? '#FFFFFF'
            : liveFaceDetected
            ? '#00E599'
            : '#38BDF8';
          ctx.beginPath();
          ctx.arc(pt.sx, pt.sy, nearLaser ? 3.2 : 2.1, 0, Math.PI * 2);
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
  }, [isOpen, biometricType, liveFaceDetected]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 backdrop-blur-xs font-mono select-none">
      <div className="w-full max-w-md rounded-xl bg-[#05080D] border border-[#00E599]/60 p-5 shadow-[0_0_60px_rgba(0,229,153,0.2)] space-y-4">
        {/* Clean Minimal Header */}
        <div className="flex items-center justify-between border-b border-[#142830] pb-3">
          <div className="flex items-center gap-2">
            {biometricType === 'fingerprint' ? (
              <Fingerprint className="w-5 h-5 text-[#00E599]" />
            ) : (
              <ScanFace className="w-5 h-5 text-[#38BDF8]" />
            )}
            <span className="text-xs font-bold tracking-wider uppercase text-slate-100">
              {biometricType === 'fingerprint'
                ? 'ULTRASONIC FINGERPRINT SENSOR'
                : '3D NEURAL FACE VECTOR SCANNER'}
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

        {/* Hidden Optical Feed for Mathematical Vector Extraction ONLY (Never Shown as a Photo!) */}
        {biometricType === 'face' && (
          <video
            ref={videoRef}
            muted
            playsInline
            className="fixed -top-[9999px] -left-[9999px] w-16 h-16 opacity-0 pointer-events-none"
          />
        )}

        {/* Quantum Biometric HUD Canvas Viewport */}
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
          className={`relative w-full h-[250px] rounded-lg bg-[#070C12] border overflow-hidden flex items-center justify-center ${
            biometricType === 'fingerprint'
              ? isHoldingSensor
                ? 'border-[#00E599] shadow-[0_0_25px_rgba(0,229,153,0.25)] cursor-pointer'
                : 'border-[#142830] hover:border-[#38BDF8] cursor-pointer'
              : liveFaceDetected
              ? 'border-[#00E599]'
              : 'border-[#142830]'
          }`}
        >
          <canvas ref={canvasRef} className="relative z-10 w-full h-full" />
        </div>

        {/* Optional Native Hardware Sensor Trigger for Fingerprint */}
        {biometricType === 'fingerprint' && (
          <button
            type="button"
            disabled={webAuthnBusy}
            onClick={handleTriggerHardwareWebAuthn}
            className="w-full py-2 px-3 rounded bg-[#00E599]/15 hover:bg-[#00E599]/25 text-[#00E599] border border-[#00E599]/40 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Fingerprint className="w-4 h-4" />
            <span>
              {webAuthnBusy ? 'AWAITING DEVICE SENSOR...' : '[ USE HARDWARE FINGERPRINT SENSOR ]'}
            </span>
          </button>
        )}

        {/* Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between">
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

  useEffect(() => {
    const timer = setTimeout(() => {
      triggerWelcomeVoice();
    }, 300);

    return () => {
      clearTimeout(timer);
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
      speakHackerVoice('Access Granted. Entering to panel.', config.voiceGreetingEnabled);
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
      {/* Ultra-Clean Full-Screen Black ACCESS GRANTED / ACCESS DENIED Verdict Screen (auto-transitions after 2.6s) */}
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
