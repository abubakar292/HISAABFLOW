import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  KeyRound,
  ScanFace,
  ShieldCheck,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import * as faceapi from '@vladmandic/face-api';

export interface AdminFaceSecurityConfig {
  faceLockEnabled: boolean;
  faceEnrolled: boolean;
  faceHash: string;
  faceEnrolledAt?: string;
  faceDescriptor?: number[]; // 128-float ResNet-34 face embedding
  faceSamples?: number[][]; // Multi-frame 128-float embeddings
  fallbackPin: string;
  voiceAndSoundEnabled: boolean;
  updatedAt?: string;
}

export const DEFAULT_ADMIN_FACE_SECURITY_CONFIG: AdminFaceSecurityConfig = {
  faceLockEnabled: true,
  faceEnrolled: false,
  faceHash: '',
  fallbackPin: '0101',
  voiceAndSoundEnabled: true,
};

export interface FaceVerdictState {
  status: 'granted' | 'denied';
  title: string;
  subtitle: string;
  confidenceText?: string;
}

const LOCAL_STORAGE_KEY = 'hf_superadmin_face_security_v3';
const FACE_API_MODEL_URL = '/models/face-api';
const CUSTOM_NOTIFICATION_SOUND_URL =
  '/assets/aistudio/notification-process-complete-slava-pogorelsky-1-00-03_0e701a99.mp3';

// Strict ResNet-34 Euclidean distance threshold so only the enrolled Super Admin face unlocks
const RESNET34_STRICT_MAX_DISTANCE = 0.44;

export function isValidResNet34Face(config: AdminFaceSecurityConfig): boolean {
  return Boolean(
    config.faceEnrolled &&
      config.faceHash?.startsWith('RESNET34::') &&
      Array.isArray(config.faceDescriptor) &&
      config.faceDescriptor.length === 128
  );
}

export function loadLocalAdminFaceConfig(): AdminFaceSecurityConfig {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return DEFAULT_ADMIN_FACE_SECURITY_CONFIG;
    const parsed = JSON.parse(raw) as Partial<AdminFaceSecurityConfig>;
    const validFace = Boolean(
      parsed.faceEnrolled &&
        parsed.faceHash?.startsWith('RESNET34::') &&
        Array.isArray(parsed.faceDescriptor) &&
        parsed.faceDescriptor.length === 128
    );
    return {
      ...DEFAULT_ADMIN_FACE_SECURITY_CONFIG,
      ...parsed,
      faceEnrolled: validFace,
      faceHash: validFace ? parsed.faceHash || '' : '',
      faceDescriptor: validFace ? parsed.faceDescriptor : undefined,
      faceSamples: validFace ? parsed.faceSamples : undefined,
    };
  } catch {
    return DEFAULT_ADMIN_FACE_SECURITY_CONFIG;
  }
}

export function saveLocalAdminFaceConfig(cfg: AdminFaceSecurityConfig): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage quota errors
  }
}

// Plays the user's custom notification MP3 chime
export function playAdminNotificationSound(enabled = true, volume = 0.9): void {
  if (!enabled) return;
  try {
    const audio = new Audio(CUSTOM_NOTIFICATION_SOUND_URL);
    audio.volume = Math.max(0.1, Math.min(1, volume));
    audio.play().catch(() => {});
  } catch {
    // ignore audio autoplay block
  }
}

// Speaks "Access Granted" or "Access Denied" in a consistent Male Baritone voice across desktop & mobile
let cachedVoices: SpeechSynthesisVoice[] = [];
if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  const loadVoices = () => {
    cachedVoices = window.speechSynthesis.getVoices() || [];
  };
  loadVoices();
  window.speechSynthesis.onvoiceschanged = loadVoices;
}

export function speakAdminVoice(text: string, enabled = true): void {
  if (!enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const voices =
      cachedVoices.length > 0 ? cachedVoices : window.speechSynthesis.getVoices() || [];

    const englishVoices = voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith('en'));
    const explicitMale = englishVoices.find((v) =>
      /male|david|daniel|alex|guy|james|mark|richard|george|arthur|fred|aaron|matthew|en-gb-x-rjs|en-us-x-iom|en-us-x-tpd/i.test(
        v.name
      )
    );
    const nonFemaleEnglish = englishVoices.find(
      (v) => !/female|zira|samantha|victoria|karen|moira|tessa|siri|google us english/i.test(v.name)
    );
    const chosenVoice = explicitMale || nonFemaleEnglish || englishVoices[0] || voices[0];

    if (chosenVoice) {
      utterance.voice = chosenVoice;
    }
    // Deep male baritone pitch so mobile phones never sound like a female voice
    utterance.pitch = explicitMale ? 0.88 : 0.72;
    utterance.rate = 0.96;
    utterance.volume = 1;
    window.speechSynthesis.speak(utterance);
  } catch {
    // ignore speech synthesis restrictions
  }
}

// Singleton loader for @vladmandic/face-api neural networks
let faceModelsLoaded = false;
let faceModelsLoadingPromise: Promise<void> | null = null;

export async function ensureFaceApiModelsLoaded(): Promise<void> {
  if (faceModelsLoaded) return;
  if (faceModelsLoadingPromise) return faceModelsLoadingPromise;

  faceModelsLoadingPromise = (async () => {
    await Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(FACE_API_MODEL_URL),
      faceapi.nets.faceLandmark68Net.loadFromUri(FACE_API_MODEL_URL),
      faceapi.nets.faceRecognitionNet.loadFromUri(FACE_API_MODEL_URL),
    ]);
    faceModelsLoaded = true;
  })();

  return faceModelsLoadingPromise;
}

function computeEuclideanDistance(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 999;
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const diff = a[i] - b[i];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

function buildFaceSignatureHash(descriptor: number[]): string {
  const slice = descriptor.slice(0, 8).map((n) =>
    Math.abs(Math.round(n * 1000))
      .toString(16)
      .padStart(2, '0')
      .toUpperCase()
  );
  return `RESNET34::${slice.join('')}`;
}

// ── RESPONSIVE BRANDED VERDICT PILL BANNER (NEVER SQUEEZES ON MOBILE OR TABLET) ──
export const BrandedFaceVerdictBanner: React.FC<{
  verdict: FaceVerdictState | null;
  onDismiss: () => void;
}> = ({ verdict, onDismiss }) => {
  useEffect(() => {
    if (!verdict) return;
    const timer = setTimeout(onDismiss, 3500);
    return () => clearTimeout(timer);
  }, [verdict, onDismiss]);

  return (
    <AnimatePresence>
      {verdict && (
        <motion.div
          initial={{ opacity: 0, y: -18, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -14, scale: 0.95 }}
          transition={{ type: 'spring', stiffness: 380, damping: 26 }}
          className="fixed top-4 inset-x-3 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 z-[90] flex justify-center pointer-events-none"
        >
          <div
            onClick={onDismiss}
            className={`pointer-events-auto w-full max-w-[360px] sm:w-auto sm:min-w-[300px] flex items-center gap-3 px-4 py-3 rounded-2xl shadow-2xl border cursor-pointer backdrop-blur-md ${
              verdict.status === 'granted'
                ? 'bg-white/95 border-emerald-200 text-gray-900 shadow-emerald-500/15'
                : 'bg-white/95 border-rose-200 text-gray-900 shadow-rose-500/15'
            }`}
          >
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0 shadow-xs ${
                verdict.status === 'granted' ? 'bg-emerald-600' : 'bg-rose-600'
              }`}
            >
              {verdict.status === 'granted' ? (
                <CheckCircle2 className="w-5 h-5" />
              ) : (
                <XCircle className="w-5 h-5" />
              )}
            </div>

            <div className="min-w-0 flex-1 text-left">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-xs sm:text-sm font-black tracking-tight whitespace-nowrap ${
                    verdict.status === 'granted' ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {verdict.title}
                </span>
                {verdict.confidenceText && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FAF5FC] text-[#522D60] border border-[#522D60]/15 whitespace-nowrap shrink-0">
                    {verdict.confidenceText}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-gray-500 truncate mt-0.5">{verdict.subtitle}</p>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

// ── HISAABFLOW BRANDED FACE ID ENROLLMENT & VERIFICATION CAMERA MODAL ──
interface FaceRecognitionScannerModalProps {
  isOpen: boolean;
  operation: 'enroll' | 'verify';
  config: AdminFaceSecurityConfig;
  onClose: () => void;
  onEnrollSuccess: (payload: {
    hash: string;
    faceDescriptor: number[];
    faceSamples: number[][];
  }) => void;
  onVerifyResult: (verdict: FaceVerdictState) => void;
}

export const FaceRecognitionScannerModal: React.FC<FaceRecognitionScannerModalProps> = ({
  isOpen,
  operation,
  config,
  onClose,
  onEnrollSuccess,
  onVerifyResult,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [statusText, setStatusText] = useState<string>('Initializing neural face engine...');
  const [progress, setProgress] = useState<number>(0);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [verdictBadge, setVerdictBadge] = useState<'scanning' | 'granted' | 'denied'>('scanning');

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    let scanTimer: ReturnType<typeof setTimeout> | null = null;
    const collectedSamples: number[][] = [];

    setProgress(0);
    setCameraError(null);
    setVerdictBadge('scanning');
    setStatusText('Loading HisaabFlow Face ID neural engine...');

    const stopCamera = () => {
      if (scanTimer) clearTimeout(scanTimer);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };

    const startFacePipeline = async () => {
      try {
        await ensureFaceApiModelsLoaded();
        if (cancelled) return;

        setStatusText('Starting front camera...');
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: 480 },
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

        const targetFrames = operation === 'enroll' ? 3 : 2;
        let missedFrames = 0;

        setStatusText(
          operation === 'enroll'
            ? 'Center your face inside the ring (0/3 frames)...'
            : 'Verifying your Face ID...'
        );

        const runDetectionStep = async () => {
          if (cancelled || !videoRef.current) return;
          const video = videoRef.current;

          if (video.readyState < 2) {
            scanTimer = setTimeout(runDetectionStep, 180);
            return;
          }

          const detection = await faceapi
            .detectSingleFace(
              video,
              new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.5 })
            )
            .withFaceLandmarks()
            .withFaceDescriptor();

          // Draw clean HisaabFlow Royal Plum & Emerald 68-point facial landmarks on overlay canvas
          const canvas = overlayCanvasRef.current;
          if (canvas && video.videoWidth > 0) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.clearRect(0, 0, canvas.width, canvas.height);
              if (detection?.landmarks) {
                const pts = detection.landmarks.positions;
                ctx.fillStyle = '#10B981';
                for (const pt of pts) {
                  ctx.beginPath();
                  ctx.arc(pt.x, pt.y, 2.2, 0, Math.PI * 2);
                  ctx.fill();
                }
              }
            }
          }

          if (!detection) {
            missedFrames += 1;
            setStatusText('Align your face clearly inside the circle...');
            if (operation === 'verify' && missedFrames > 26) {
              setVerdictBadge('denied');
              setStatusText('No face detected');
              playAdminNotificationSound(config.voiceAndSoundEnabled);
              speakAdminVoice('Access Denied.', config.voiceAndSoundEnabled);
              setTimeout(() => {
                if (!cancelled) {
                  onVerifyResult({
                    status: 'denied',
                    title: 'Access Denied',
                    subtitle: 'No matching face detected in camera frame.',
                  });
                }
              }, 950);
              return;
            }
            scanTimer = setTimeout(runDetectionStep, 220);
            return;
          }

          const descriptorArr = Array.from(detection.descriptor);
          collectedSamples.push(descriptorArr);
          const nextPct = Math.min(100, Math.round((collectedSamples.length / targetFrames) * 100));
          setProgress(nextPct);

          if (collectedSamples.length < targetFrames) {
            setStatusText(
              operation === 'enroll'
                ? `Capturing neural facial landmarks (${collectedSamples.length}/${targetFrames})...`
                : `Analyzing facial geometry (${nextPct}%)...`
            );
            scanTimer = setTimeout(runDetectionStep, 260);
            return;
          }

          // Average the 128-float descriptor across captured frames
          const averaged = new Array(128).fill(0);
          for (const sample of collectedSamples) {
            for (let i = 0; i < 128; i++) {
              averaged[i] += sample[i] / collectedSamples.length;
            }
          }

          if (operation === 'enroll') {
            const hash = buildFaceSignatureHash(averaged);
            setVerdictBadge('granted');
            setStatusText('Face ID Enrolled Successfully');
            playAdminNotificationSound(config.voiceAndSoundEnabled);
            speakAdminVoice('Face ID enrolled. Access Granted.', config.voiceAndSoundEnabled);
            setTimeout(() => {
              if (!cancelled) {
                onEnrollSuccess({
                  hash,
                  faceDescriptor: averaged,
                  faceSamples: collectedSamples,
                });
              }
            }, 900);
          } else {
            // Verify against stored ResNet-34 face vector & samples
            const storedPrimary = config.faceDescriptor || [];
            const storedSamples =
              Array.isArray(config.faceSamples) && config.faceSamples.length > 0
                ? config.faceSamples
                : [storedPrimary];

            const distances = [
              computeEuclideanDistance(averaged, storedPrimary),
              ...storedSamples.map((s) => computeEuclideanDistance(averaged, s)),
            ];
            const minDistance = Math.min(...distances);
            const isMatch = minDistance <= RESNET34_STRICT_MAX_DISTANCE;
            const confidencePct = Math.max(
              0,
              Math.min(99.8, Math.round((1 - minDistance / 0.85) * 1000) / 10)
            );

            if (isMatch) {
              setVerdictBadge('granted');
              setStatusText('Access Granted');
              playAdminNotificationSound(config.voiceAndSoundEnabled);
              speakAdminVoice('Access Granted.', config.voiceAndSoundEnabled);
              setTimeout(() => {
                if (!cancelled) {
                  onVerifyResult({
                    status: 'granted',
                    title: 'Access Granted',
                    subtitle: 'Super Admin Face ID verified.',
                    confidenceText: `${confidencePct}% Match`,
                  });
                }
              }, 950);
            } else {
              setVerdictBadge('denied');
              setStatusText('Access Denied');
              playAdminNotificationSound(config.voiceAndSoundEnabled);
              speakAdminVoice('Access Denied.', config.voiceAndSoundEnabled);
              setTimeout(() => {
                if (!cancelled) {
                  onVerifyResult({
                    status: 'denied',
                    title: 'Access Denied',
                    subtitle: 'Face does not match enrolled Super Admin profile.',
                  });
                }
              }, 1050);
            }
          }
        };

        scanTimer = setTimeout(runDetectionStep, 300);
      } catch (err: any) {
        if (!cancelled) {
          setCameraError(
            err?.message || 'Camera permission denied. Please allow camera access and try again.'
          );
        }
      }
    };

    startFacePipeline();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [isOpen, operation]);

  // SVG Ring geometry
  const ringRadius = 96;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const strokeDashoffset = ringCircumference - (progress / 100) * ringCircumference;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 12 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            className="w-full max-w-[360px] sm:max-w-sm rounded-3xl bg-white border border-gray-100 p-5 sm:p-6 shadow-2xl text-center space-y-5 relative overflow-hidden"
          >
            {/* Top Branded Header */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/logo.png"
                  alt="HisaabFlow"
                  className="w-8 h-8 rounded-xl object-contain shrink-0"
                />
                <div className="text-left min-w-0">
                  <h3 className="text-xs sm:text-sm font-extrabold text-gray-900 truncate">
                    {operation === 'enroll' ? 'Setup HisaabFlow Face ID' : 'HisaabFlow Face ID'}
                  </h3>
                  <p className="text-[10px] text-gray-400 truncate">
                    {operation === 'enroll'
                      ? '3-Frame Neural Face Enrollment'
                      : 'Super Admin Verification'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-xl text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Circular Apple Face ID Style Camera Viewport + Smooth Animated Ring */}
            <div className="relative w-52 h-52 sm:w-56 sm:h-56 mx-auto flex items-center justify-center">
              {/* Outer Animated SVG Ring */}
              <svg className="absolute inset-0 w-full h-full -rotate-90" viewBox="0 0 208 208">
                <circle
                  cx="104"
                  cy="104"
                  r={ringRadius}
                  fill="none"
                  stroke="#F3E8FA"
                  strokeWidth="6"
                />
                <circle
                  cx="104"
                  cy="104"
                  r={ringRadius}
                  fill="none"
                  stroke={
                    verdictBadge === 'granted'
                      ? '#10B981'
                      : verdictBadge === 'denied'
                      ? '#F43F5E'
                      : '#522D60'
                  }
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={strokeDashoffset}
                  className="transition-all duration-300"
                />
              </svg>

              {/* Circular Video Feed + 68-Point Landmark Canvas */}
              <div className="w-44 h-44 sm:w-48 sm:h-48 rounded-full overflow-hidden bg-gray-900 relative shadow-inner border-4 border-white">
                {cameraError ? (
                  <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center text-white space-y-2">
                    <Camera className="w-7 h-7 text-rose-400" />
                    <p className="text-[11px] text-gray-200 leading-snug">{cameraError}</p>
                  </div>
                ) : (
                  <>
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      autoPlay
                      className="w-full h-full object-cover scale-x-[-1]"
                    />
                    <canvas
                      ref={overlayCanvasRef}
                      className="absolute inset-0 w-full h-full object-cover scale-x-[-1] pointer-events-none"
                    />
                  </>
                )}
              </div>
            </div>

            {/* Compact Branded Verdict Pill (Access Granted / Access Denied) or Live Progress */}
            <div className="min-h-[52px] flex flex-col items-center justify-center px-2">
              {verdictBadge === 'granted' ? (
                <motion.div
                  initial={{ scale: 0.9, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs sm:text-sm font-extrabold shadow-xs whitespace-nowrap"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Access Granted</span>
                </motion.div>
              ) : verdictBadge === 'denied' ? (
                <motion.div
                  initial={{ scale: 0.9, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm font-extrabold shadow-xs whitespace-nowrap"
                >
                  <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>Access Denied</span>
                </motion.div>
              ) : (
                <div className="space-y-1.5">
                  <span className="inline-block px-3.5 py-1 rounded-full bg-[#FAF5FC] text-[#522D60] border border-[#522D60]/15 text-xs font-extrabold tabular-nums whitespace-nowrap">
                    Scanning Face ID • {progress}%
                  </span>
                  <p className="text-xs text-gray-500 leading-snug">{statusText}</p>
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

// ── FULL-PAGE HISAABFLOW WELCOME & FACE VERIFICATION GATE ──
interface SuperAdminFaceLockGateProps {
  config: AdminFaceSecurityConfig;
  onUnlockSuccess: () => void;
  onToggleVoiceAndSound: () => void;
}

export const SuperAdminFaceLockGate: React.FC<SuperAdminFaceLockGateProps> = ({
  config,
  onUnlockSuccess,
  onToggleVoiceAndSound,
}) => {
  // Starts CLOSED so the user first sees the HisaabFlow Logo + "Welcome to HisaabFlow / Please Verify Your Face" screen
  const [scannerOpen, setScannerOpen] = useState<boolean>(false);
  const [verdict, setVerdict] = useState<FaceVerdictState | null>(null);
  const [showPinInput, setShowPinInput] = useState<boolean>(false);
  const [pinInput, setPinInput] = useState<string>('');
  const [pinError, setPinError] = useState<boolean>(false);

  const handleVerifyPin = (e: React.FormEvent) => {
    e.preventDefault();
    const expected = (config.fallbackPin || '0101').trim();
    if (pinInput.trim() === expected) {
      setPinError(false);
      setVerdict({
        status: 'granted',
        title: 'Access Granted',
        subtitle: 'Fallback PIN verified.',
      });
      playAdminNotificationSound(config.voiceAndSoundEnabled);
      speakAdminVoice('Access Granted.', config.voiceAndSoundEnabled);
      setTimeout(() => {
        onUnlockSuccess();
      }, 750);
    } else {
      setPinError(true);
      setVerdict({
        status: 'denied',
        title: 'Access Denied',
        subtitle: 'Incorrect fallback PIN.',
      });
      playAdminNotificationSound(config.voiceAndSoundEnabled);
      speakAdminVoice('Access Denied.', config.voiceAndSoundEnabled);
    }
  };

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-3 py-6 sm:p-6">
      <BrandedFaceVerdictBanner verdict={verdict} onDismiss={() => setVerdict(null)} />

      <motion.div
        initial={{ opacity: 0, y: 16, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 320, damping: 28 }}
        className="w-full max-w-md rounded-3xl bg-white border border-gray-100 shadow-card p-6 sm:p-8 text-center space-y-6 relative overflow-hidden"
      >
        {/* Top Decorative Soft Plum Accent */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-72 h-48 rounded-full bg-[#522D60]/10 blur-3xl"
        />

        {/* Top Bar: Security Badge & Sound Toggle */}
        <div className="relative z-10 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FAF5FC] text-[#522D60] border border-[#522D60]/15 text-[11px] font-bold whitespace-nowrap">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>Super Admin Security</span>
          </span>

          <button
            type="button"
            onClick={onToggleVoiceAndSound}
            title={
              config.voiceAndSoundEnabled
                ? 'Voice & Notification Sound: ON'
                : 'Voice & Sound: Muted'
            }
            className={`p-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer shrink-0 ${
              config.voiceAndSoundEnabled
                ? 'bg-[#FAF5FC] text-[#522D60] border-[#522D60]/20'
                : 'bg-gray-50 text-gray-400 border-gray-200'
            }`}
          >
            {config.voiceAndSoundEnabled ? (
              <Volume2 className="w-4 h-4" />
            ) : (
              <VolumeX className="w-4 h-4" />
            )}
          </button>
        </div>

        {/* Center HisaabFlow Logo + Welcome Heading */}
        <div className="relative z-10 space-y-4 pt-1">
          <motion.div
            initial={{ scale: 0.9 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 260, damping: 20 }}
            className="w-20 h-20 sm:w-24 sm:h-24 rounded-3xl bg-[#FAF5FC] border-2 border-[#522D60]/15 mx-auto flex items-center justify-center shadow-md shadow-[#522D60]/10 p-3.5"
          >
            <img
              src="/logo.png"
              alt="HisaabFlow Logo"
              className="w-full h-full object-contain"
            />
          </motion.div>

          <div className="space-y-1.5">
            <h1 className="text-xl sm:text-2xl font-black text-gray-900 tracking-tight">
              Welcome to HisaabFlow
            </h1>
            <p className="text-sm sm:text-base font-extrabold text-[#522D60]">
              Please Verify Your Face
            </p>
            <p className="text-xs text-gray-400 max-w-xs mx-auto leading-relaxed">
              Tap the button below to open the Face ID camera scanner and unlock the Super Admin Portal.
            </p>
          </div>
        </div>

        {/* Compact Access Granted / Access Denied Pill inside Card */}
        <AnimatePresence>
          {verdict && (
            <motion.div
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.92 }}
              className="flex justify-center"
            >
              <div
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs sm:text-sm font-extrabold border whitespace-nowrap shadow-xs ${
                  verdict.status === 'granted'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-rose-50 text-rose-700 border-rose-200'
                }`}
              >
                {verdict.status === 'granted' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <span>{verdict.title}</span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Primary Action: Verify Your Face Button */}
        <div className="relative z-10 space-y-3 pt-1">
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="w-full py-3.5 px-5 rounded-2xl bg-[#522D60] hover:bg-[#3f224a] active:scale-[0.99] text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2.5 shadow-lg shadow-[#522D60]/25 transition-all cursor-pointer"
          >
            <ScanFace className="w-5 h-5 shrink-0" />
            <span>Verify Your Face</span>
          </button>

          <button
            type="button"
            onClick={() => setShowPinInput((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-400 hover:text-[#522D60] transition-colors cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>{showPinInput ? 'Hide Fallback PIN' : 'Use 4-Digit Fallback PIN'}</span>
          </button>
        </div>

        {/* Optional Fallback PIN Input */}
        <AnimatePresence>
          {showPinInput && (
            <motion.form
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              onSubmit={handleVerifyPin}
              className="relative z-10 pt-3 border-t border-gray-100 overflow-hidden"
            >
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  placeholder="Enter Fallback PIN"
                  value={pinInput}
                  onChange={(e) => {
                    setPinError(false);
                    setPinInput(e.target.value);
                  }}
                  className={`flex-1 px-3.5 py-2.5 rounded-xl border text-xs font-bold text-center tracking-widest bg-gray-50 focus:outline-none ${
                    pinError
                      ? 'border-rose-300 text-rose-700'
                      : 'border-gray-200 text-gray-900 focus:border-[#522D60]'
                  }`}
                />
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-gray-900 hover:bg-gray-800 text-white text-xs font-bold cursor-pointer shrink-0"
                >
                  Unlock
                </button>
              </div>
            </motion.form>
          )}
        </AnimatePresence>
      </motion.div>

      {/* Live Face ID Camera Scanner Popup Modal (opens smoothly when "Verify Your Face" is clicked) */}
      <FaceRecognitionScannerModal
        isOpen={scannerOpen}
        operation="verify"
        config={config}
        onClose={() => setScannerOpen(false)}
        onEnrollSuccess={() => {}}
        onVerifyResult={(result) => {
          setScannerOpen(false);
          setVerdict(result);
          if (result.status === 'granted') {
            setTimeout(() => {
              onUnlockSuccess();
            }, 650);
          }
        }}
      />
    </div>
  );
};
