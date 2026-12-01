import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ShieldCheck,
  FileCheck2,
  Camera,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Lock,
  Sparkles,
  X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export interface PolicyPoint {
  title: string;
  description: string;
}

export interface PolicyStepDefinition {
  stepNumber: number;
  indexLabel: string;
  shortTitle: string;
  mobileTabTitle: string;
  headline: string;
  subtitle: string;
  icon: 'privacy' | 'terms' | 'camera';
  points: PolicyPoint[];
  buttonLabel: string;
}

export const HISAABFLOW_POLICIES: PolicyStepDefinition[] = [
  {
    stepNumber: 1,
    indexLabel: '01. Data Privacy & Isolation',
    shortTitle: 'Data Privacy',
    mobileTabTitle: 'Privacy',
    headline: 'Your Shop Data Stays 100% Private',
    subtitle:
      'How HisaabFlow protects your store inventory, profit margins, and customer ledgers.',
    icon: 'privacy',
    points: [
      {
        title: 'Strict Multi-Shop Data Isolation',
        description:
          'Your mobile stock, purchase rates, daily sales, profit figures, and customer Khata ledgers are isolated exclusively to your shop account.',
      },
      {
        title: 'Zero Third-Party Sharing or Selling',
        description:
          'HisaabFlow never sells, shares, or exposes your supplier contacts, customer phone numbers, or business transactions to any external party.',
      },
      {
        title: 'Encrypted Cloud & Offline Protection',
        description:
          'All store records are synchronized over encrypted HTTPS connections so your customer balances remain safe even if your phone or PC is replaced.',
      },
    ],
    buttonLabel: 'I Agree & Continue (1/3)',
  },
  {
    stepNumber: 2,
    indexLabel: '02. Terms of Use & Ownership',
    shortTitle: 'Terms of Use',
    mobileTabTitle: 'Terms',
    headline: 'Store Ownership & Accurate Record Keeping',
    subtitle:
      'Your rights as the store owner and best practices for billing and used mobile logs.',
    icon: 'terms',
    points: [
      {
        title: '100% Ownership of Your Store Records',
        description:
          'You retain full ownership of every invoice, stock item, and Khata entry created in your shop and can export a full backup from Store Settings anytime.',
      },
      {
        title: 'Used Mobile Purchase Verification',
        description:
          'When recording used mobile purchases, the shopkeeper is responsible for verifying optional seller details (Name, Phone, CNIC) in accordance with local market rules.',
      },
      {
        title: 'Accurate Thermal Receipts & Khata Balances',
        description:
          'All generated thermal slips, A4 invoices, and WhatsApp due-date reminders reflect the exact amounts and dates entered by your store.',
      },
    ],
    buttonLabel: 'I Agree & Continue (2/3)',
  },
  {
    stepNumber: 3,
    indexLabel: '03. Camera & Device Access',
    shortTitle: 'Device Access',
    mobileTabTitle: 'Permissions',
    headline: 'Camera & Device Access Disclosure',
    subtitle:
      'Required disclosure for barcode scanning, receipt printing, and Google Play compliance.',
    icon: 'camera',
    points: [
      {
        title: 'Camera Used Strictly for IMEI Barcode Scanning',
        description:
          'HisaabFlow requests camera permission only when you tap the barcode scanner button to scan mobile box IMEI numbers or upload an optional shop logo.',
      },
      {
        title: 'No Background Recording or Contact Scraping',
        description:
          'The camera never operates in the background, and HisaabFlow never accesses personal photos, call logs, or private device contacts.',
      },
      {
        title: 'Local Storage & Thermal Printer Connectivity',
        description:
          'Local storage and Bluetooth are used solely for instant POS counter speed, offline caching, and connecting to thermal receipt printers.',
      },
    ],
    buttonLabel: 'I Agree & Finish Setup',
  },
];

function renderPolicyIcon(type: PolicyStepDefinition['icon'], className = 'w-6 h-6') {
  if (type === 'privacy') return <ShieldCheck className={className} />;
  if (type === 'terms') return <FileCheck2 className={className} />;
  return <Camera className={className} />;
}

interface PolicyOnboardingFlowProps {
  shopName?: string;
  ownerName?: string;
  onComplete: () => Promise<void> | void;
}

export function PolicyOnboardingFlow({
  shopName,
  ownerName,
  onComplete,
}: PolicyOnboardingFlowProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [stage, setStage] = useState<'policies' | 'welcome'>('policies');
  const [isCompleting, setIsCompleting] = useState(false);

  const currentPolicy = HISAABFLOW_POLICIES[stepIndex];
  const displayShopName =
    shopName && shopName.trim().length > 0 && shopName !== 'Mobile Center'
      ? shopName
      : ownerName || 'Your Mobile Store';

  const handleNextStep = () => {
    if (stepIndex < HISAABFLOW_POLICIES.length - 1) {
      setStepIndex((prev) => prev + 1);
    } else {
      setStage('welcome');
    }
  };

  const handleBackStep = () => {
    if (stepIndex > 0) {
      setStepIndex((prev) => prev - 1);
    }
  };

  const finishOnboarding = async () => {
    if (isCompleting) return;
    setIsCompleting(true);
    try {
      await onComplete();
    } finally {
      setIsCompleting(false);
    }
  };

  useEffect(() => {
    if (stage !== 'welcome') return;
    // Extended duration (~4.6 seconds) so the welcome animation and tagline feel unhurried
    const timer = setTimeout(() => {
      finishOnboarding();
    }, 4600);
    return () => clearTimeout(timer);
  }, [stage]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 md:p-8 overflow-y-auto"
      style={{
        background:
          'radial-gradient(circle at 50% 35%, #2A1533 0%, #170B1E 58%, #0B040F 100%)',
      }}
    >
      {/* Ambient Radial Orbs */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <div className="absolute top-1/4 left-1/4 w-72 sm:w-80 h-72 sm:h-80 bg-[#522D60]/25 rounded-full blur-[110px]" />
        <div className="absolute bottom-1/4 right-1/4 w-80 sm:w-96 h-80 sm:h-96 bg-purple-500/15 rounded-full blur-[130px]" />
      </div>

      <AnimatePresence mode="wait">
        {stage === 'policies' ? (
          <motion.div
            key={`policy-step-${currentPolicy.stepNumber}`}
            initial={{ opacity: 0, y: 18, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -14, scale: 0.97 }}
            transition={{ type: 'spring', damping: 26, stiffness: 320 }}
            className="relative z-10 w-full max-w-lg sm:max-w-xl bg-white rounded-2xl sm:rounded-3xl border border-gray-100 shadow-[0_24px_70px_rgba(0,0,0,0.45)] overflow-hidden max-h-[calc(100dvh-1.5rem)] sm:max-h-[90dvh] flex flex-col my-auto"
          >
            {/* Top Step Progress Strip */}
            <div className="px-4 sm:px-6 pt-4 sm:pt-6 pb-3.5 sm:pb-4 border-b border-gray-100 bg-gray-50/70 shrink-0">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-gray-500 mb-3">
                <div className="flex items-center gap-2 min-w-0">
                  <img
                    src="/logo.png"
                    alt="HISAABFLOW"
                    className="w-6 h-6 rounded-lg object-contain shrink-0"
                  />
                  <span className="font-extrabold text-gray-900 tracking-tight shrink-0">
                    HISAABFLOW
                  </span>
                  <span aria-hidden="true" className="hidden xs:inline">
                    ·
                  </span>
                  <span className="truncate hidden xs:inline">
                    {currentPolicy.indexLabel}
                  </span>
                </div>
                <span className="tabular-nums font-bold text-[#522D60] shrink-0">
                  Step {currentPolicy.stepNumber} of {HISAABFLOW_POLICIES.length}
                </span>
              </div>

              {/* 3-Segment Progress Bar */}
              <div className="grid grid-cols-3 gap-2">
                {HISAABFLOW_POLICIES.map((p, idx) => {
                  const isDone = idx < stepIndex;
                  const isCurrent = idx === stepIndex;
                  return (
                    <div
                      key={p.stepNumber}
                      className="h-1.5 rounded-full bg-gray-200 overflow-hidden"
                    >
                      <motion.div
                        initial={{ width: isDone ? '100%' : '0%' }}
                        animate={{
                          width: isDone || isCurrent ? '100%' : '0%',
                        }}
                        transition={{ duration: 0.3, ease: 'easeOut' }}
                        className={`h-full rounded-full ${
                          isDone
                            ? 'bg-emerald-500'
                            : isCurrent
                            ? 'bg-[#522D60]'
                            : 'bg-transparent'
                        }`}
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Scrollable Policy Card Body (Responsive for Mobile, Tablet & Desktop) */}
            <div className="p-4 sm:p-6 md:p-7 space-y-4 sm:space-y-5 overflow-y-auto flex-1">
              {/* Icon & Headline */}
              <div className="flex items-start gap-3.5 sm:gap-4">
                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-[#FAF5FC] text-[#522D60] border border-[#522D60]/15 flex items-center justify-center shrink-0 shadow-xs">
                  {renderPolicyIcon(currentPolicy.icon, 'w-5 h-5 sm:w-6 sm:h-6')}
                </div>
                <div className="min-w-0 flex-1">
                  <span className="text-[11px] font-bold text-[#522D60] block mb-0.5 sm:hidden">
                    {currentPolicy.indexLabel}
                  </span>
                  <h2
                    className="text-base sm:text-xl font-extrabold text-gray-900 tracking-tight leading-snug"
                    style={{ textWrap: 'balance' }}
                  >
                    {currentPolicy.headline}
                  </h2>
                  <p className="text-xs sm:text-sm text-gray-500 mt-1 leading-relaxed">
                    {currentPolicy.subtitle}
                  </p>
                </div>
              </div>

              {/* 3 Clean Policy Points */}
              <div className="space-y-2.5 sm:space-y-3">
                {currentPolicy.points.map((pt, i) => (
                  <motion.div
                    key={pt.title}
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.06 * (i + 1), duration: 0.22 }}
                    className="p-3.5 sm:p-4 rounded-2xl bg-gray-50/85 border border-gray-100 flex items-start gap-3"
                  >
                    <div className="w-6 h-6 rounded-lg bg-[#FAF5FC] text-[#522D60] flex items-center justify-center shrink-0 mt-0.5 font-extrabold text-xs tabular-nums border border-[#522D60]/20">
                      {i + 1}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-xs sm:text-sm font-bold text-gray-900 leading-snug">
                        {pt.title}
                      </h3>
                      <p className="text-xs text-gray-600 mt-1 leading-relaxed">
                        {pt.description}
                      </p>
                    </div>
                  </motion.div>
                ))}
              </div>
            </div>

            {/* Sticky Bottom Action Footer (44px+ touch targets on mobile & tablet) */}
            <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-t border-gray-100 bg-gray-50/70 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
              {stepIndex > 0 ? (
                <button
                  type="button"
                  onClick={handleBackStep}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs sm:text-sm font-bold text-gray-700 transition-colors cursor-pointer w-full sm:w-auto shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back</span>
                </button>
              ) : (
                <div className="flex items-center justify-center sm:justify-start gap-1.5 text-[11px] text-gray-400 font-medium py-1">
                  <Lock className="w-3.5 h-3.5 text-[#522D60] shrink-0" />
                  <span>Official Store Policy Agreement</span>
                </div>
              )}

              <button
                type="button"
                onClick={handleNextStep}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#522D60] hover:bg-[#42244D] text-white text-xs sm:text-sm font-bold shadow-md transition-all cursor-pointer active:scale-[0.99] w-full sm:w-auto sm:ml-auto whitespace-nowrap"
              >
                <span>{currentPolicy.buttonLabel}</span>
                {stepIndex === HISAABFLOW_POLICIES.length - 1 ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <ArrowRight className="w-4 h-4 shrink-0" />
                )}
              </button>
            </div>
          </motion.div>
        ) : (
          /* ================================================================
             ANIMATED "WELCOME TO HISAABFLOW" CELEBRATION STAGE (~4.6s)
             Responsive across mobile, tablet & desktop
             ================================================================ */
          <motion.div
            key="welcome-celebration-stage"
            initial={{ opacity: 0, scale: 0.92, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ type: 'spring', damping: 24, stiffness: 240 }}
            className="relative z-10 w-full max-w-md sm:max-w-lg bg-white rounded-2xl sm:rounded-3xl border border-white/20 shadow-[0_28px_80px_rgba(0,0,0,0.55)] p-6 sm:p-9 md:p-10 text-center overflow-hidden my-auto"
          >
            {/* Subtle Top Shimmer Line */}
            <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-[#522D60] via-purple-500 to-amber-500" />

            {/* Animated Emblem & Expanding Aura */}
            <div className="relative mx-auto w-20 h-20 sm:w-24 sm:h-24 mb-5 sm:mb-6 flex items-center justify-center">
              <motion.div
                initial={{ scale: 0.6, opacity: 0 }}
                animate={{ scale: [0.85, 1.28, 1.12], opacity: [0, 0.35, 0.15] }}
                transition={{ duration: 2.2, ease: 'easeOut' }}
                className="absolute inset-0 rounded-3xl bg-[#522D60]"
              />
              <motion.div
                initial={{ scale: 0.5, rotate: -8, opacity: 0 }}
                animate={{ scale: 1, rotate: 0, opacity: 1 }}
                transition={{
                  type: 'spring',
                  damping: 16,
                  stiffness: 220,
                  delay: 0.15,
                }}
                className="relative w-18 h-18 sm:w-20 sm:h-20 rounded-2xl bg-white shadow-xl border border-gray-100 p-2.5 flex items-center justify-center"
              >
                <img
                  src="/logo.png"
                  alt="HISAABFLOW"
                  className="w-full h-full object-contain"
                />
                <motion.div
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{
                    type: 'spring',
                    damping: 14,
                    stiffness: 280,
                    delay: 0.55,
                  }}
                  className="absolute -bottom-1.5 -right-1.5 w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-md ring-2 ring-white"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </motion.div>
              </motion.div>
            </div>

            {/* Staggered Welcome Title & Tagline */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.42, duration: 0.45, ease: 'easeOut' }}
            >
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#522D60] mb-2">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>All Store Policies Accepted</span>
              </div>

              <h1
                className="text-xl sm:text-2xl md:text-3xl font-black text-gray-900 tracking-tight"
                style={{ textWrap: 'balance' }}
              >
                Welcome to HISAABFLOW
              </h1>
            </motion.div>

            <motion.p
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.72, duration: 0.45, ease: 'easeOut' }}
              className="text-xs sm:text-sm font-bold text-[#522D60] mt-2 tracking-wide leading-relaxed"
            >
              Smart Mobile Shop POS, IMEI Stock & Khata Engine
            </motion.p>

            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 1.0, duration: 0.45 }}
              className="text-xs text-gray-500 mt-3 leading-relaxed"
            >
              Preparing workspace for{' '}
              <strong className="text-gray-900">{displayShopName}</strong>...
            </motion.p>

            {/* Smooth Auto-Transition Progress Bar */}
            <div className="mt-6 sm:mt-7 space-y-3">
              <div className="w-full h-1.5 bg-gray-100 rounded-full overflow-hidden">
                <motion.div
                  initial={{ width: '0%' }}
                  animate={{ width: '100%' }}
                  transition={{ duration: 4.1, ease: 'easeInOut', delay: 0.35 }}
                  className="h-full bg-[#522D60] rounded-full"
                />
              </div>

              <motion.button
                type="button"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 1.2 }}
                onClick={finishOnboarding}
                disabled={isCompleting}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 text-xs sm:text-sm font-bold text-[#522D60] hover:text-[#3E2149] transition-colors cursor-pointer"
              >
                <span>{isCompleting ? 'Opening Dashboard...' : 'Continue to Dashboard'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </motion.button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ============================================================================
   MODAL VIEWER FOR READING POLICIES ANYTIME (LOGIN PAGE & STORE SETTINGS)
   Fully responsive across mobile phones, tablets, and desktops
   ============================================================================ */
interface PolicyViewerModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function PolicyViewerModal({
  isOpen,
  onClose,
}: PolicyViewerModalProps) {
  const [activeTab, setActiveTab] = useState<number>(0);

  if (!isOpen) return null;

  const selectedPolicy = HISAABFLOW_POLICIES[activeTab] || HISAABFLOW_POLICIES[0];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-5 md:p-6 overflow-y-auto">
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-xs"
        onClick={onClose}
      />

      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 10 }}
        transition={{ type: 'spring', damping: 26, stiffness: 320 }}
        className="relative z-10 w-full max-w-lg sm:max-w-xl md:max-w-2xl bg-white rounded-2xl border border-gray-200 shadow-2xl overflow-hidden my-auto max-h-[calc(100dvh-1.25rem)] sm:max-h-[86dvh] flex flex-col"
      >
        {/* Top Modal Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-gray-100 bg-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <img
              src="/logo.png"
              alt="HISAABFLOW"
              className="w-8 h-8 rounded-xl object-contain shrink-0 border border-gray-100 p-0.5"
            />
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-gray-900 truncate">
                Store Policies & Terms of Use
              </h2>
              <p className="text-[11px] text-gray-500 truncate">
                Data Privacy · Record Ownership · Camera & Device Access
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl text-gray-400 hover:text-gray-700 hover:bg-gray-100 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            aria-label="Close policies modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Responsive 3-Tab Segmented Bar (Short label on mobile, full title on tablet/desktop) */}
        <div className="px-4 sm:px-6 py-2.5 sm:py-3 bg-gray-50/80 border-b border-gray-100 shrink-0">
          <div className="grid grid-cols-3 gap-1 sm:gap-1.5 p-1 bg-gray-200/70 rounded-xl">
            {HISAABFLOW_POLICIES.map((p, idx) => {
              const isSelected = activeTab === idx;
              return (
                <button
                  key={p.stepNumber}
                  type="button"
                  onClick={() => setActiveTab(idx)}
                  className={`min-h-[38px] sm:min-h-[40px] py-1.5 px-2 rounded-lg text-[11px] sm:text-xs font-bold transition-all cursor-pointer flex items-center justify-center text-center whitespace-nowrap ${
                    isSelected
                      ? 'bg-[#522D60] text-white shadow-xs'
                      : 'text-gray-600 hover:text-gray-900 hover:bg-white/60'
                  }`}
                >
                  <span className="sm:hidden">
                    {p.stepNumber}. {p.mobileTabTitle}
                  </span>
                  <span className="hidden sm:inline">
                    {p.stepNumber}. {p.shortTitle}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Policy Content */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4 sm:space-y-5 flex-1 bg-white">
          {/* Policy Section Banner */}
          <div className="flex items-start gap-3 sm:gap-3.5 pb-3.5 sm:pb-4 border-b border-gray-100">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-[#FAF5FC] text-[#522D60] border border-[#522D60]/15 flex items-center justify-center shrink-0">
              {renderPolicyIcon(selectedPolicy.icon, 'w-5 h-5')}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] font-bold text-[#522D60]">
                  {selectedPolicy.indexLabel}
                </span>
                <span className="text-[11px] font-semibold text-gray-400 tabular-nums">
                  Policy {selectedPolicy.stepNumber} of {HISAABFLOW_POLICIES.length}
                </span>
              </div>
              <h3 className="text-sm sm:text-lg font-extrabold text-gray-900 mt-0.5 leading-snug">
                {selectedPolicy.headline}
              </h3>
              <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                {selectedPolicy.subtitle}
              </p>
            </div>
          </div>

          {/* 3 Numbered Policy Clauses */}
          <div className="space-y-2.5 sm:space-y-3">
            {selectedPolicy.points.map((pt, idx) => (
              <div
                key={pt.title}
                className="p-3.5 sm:p-4 rounded-xl bg-gray-50/90 border border-gray-100 flex items-start gap-3 sm:gap-3.5"
              >
                <div className="w-6 h-6 rounded-lg bg-[#FAF5FC] text-[#522D60] border border-[#522D60]/20 flex items-center justify-center text-xs font-extrabold shrink-0 mt-0.5 tabular-nums">
                  {idx + 1}
                </div>
                <div className="min-w-0 flex-1">
                  <h4 className="text-xs sm:text-sm font-bold text-gray-900 leading-snug">
                    {pt.title}
                  </h4>
                  <p className="text-xs text-gray-600 mt-1 leading-relaxed">
                    {pt.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Clean Modal Footer with 44px+ touch targets */}
        <div className="px-4 sm:px-6 py-3 sm:py-3.5 border-t border-gray-100 bg-gray-50/80 flex items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center">
            {activeTab > 0 ? (
              <button
                type="button"
                onClick={() => setActiveTab((prev) => prev - 1)}
                className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-bold text-gray-700 cursor-pointer transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </button>
            ) : (
              <span className="text-[11px] text-gray-400 font-medium hidden xs:inline">
                HISAABFLOW Official Store Policies
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            {activeTab < HISAABFLOW_POLICIES.length - 1 ? (
              <button
                type="button"
                onClick={() => setActiveTab((prev) => prev + 1)}
                className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 py-2 rounded-xl bg-[#522D60] hover:bg-[#42244D] text-white text-xs font-bold cursor-pointer transition-colors"
              >
                <span>Next Policy</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-5 py-2 rounded-xl bg-[#522D60] hover:bg-[#42244D] text-white text-xs font-bold cursor-pointer transition-colors"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Done</span>
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}

/* ============================================================================
   PUBLIC PRIVACY POLICY & TERMS PAGE (/privacy-policy) FOR GOOGLE PLAY STORE
   Responsive across mobile phones, tablets, and desktops
   ============================================================================ */
export function PublicPrivacyPolicyPage() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-gray-900 py-5 sm:py-8 px-3.5 sm:px-6">
      <div className="max-w-3xl mx-auto space-y-5 sm:space-y-6">
        {/* Top Brand Bar */}
        <div className="bg-white rounded-2xl border border-gray-200/80 shadow-xs p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/logo.png"
              alt="HISAABFLOW"
              className="w-10 h-10 rounded-xl object-contain shrink-0 border border-gray-100 p-1"
            />
            <div className="min-w-0">
              <h1 className="text-base sm:text-xl font-black text-gray-900 tracking-tight truncate">
                HISAABFLOW
              </h1>
              <p className="text-xs text-[#522D60] font-bold">
                Privacy Policy, Terms of Use & Device Permissions
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate('/login')}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 py-2.5 rounded-xl bg-[#522D60] hover:bg-[#42244D] text-white text-xs font-bold cursor-pointer w-full sm:w-auto shrink-0 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to App</span>
          </button>
        </div>

        {/* All 3 Policy Sections */}
        {HISAABFLOW_POLICIES.map((policy) => (
          <div
            key={policy.stepNumber}
            className="bg-white rounded-2xl border border-gray-200/80 shadow-xs p-4 sm:p-6 space-y-4"
          >
            <div className="flex items-start gap-3 sm:gap-3.5 pb-3.5 sm:pb-4 border-b border-gray-100">
              <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-[#FAF5FC] text-[#522D60] border border-[#522D60]/15 flex items-center justify-center shrink-0">
                {renderPolicyIcon(policy.icon, 'w-5 h-5')}
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-xs font-bold text-[#522D60]">
                  {policy.indexLabel}
                </span>
                <h2 className="text-sm sm:text-lg font-extrabold text-gray-900 mt-0.5 leading-snug">
                  {policy.headline}
                </h2>
                <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                  {policy.subtitle}
                </p>
              </div>
            </div>

            <div className="space-y-2.5 sm:space-y-3">
              {policy.points.map((pt, i) => (
                <div
                  key={pt.title}
                  className="p-3.5 sm:p-4 rounded-xl bg-gray-50/90 border border-gray-100 flex items-start gap-3 sm:gap-3.5"
                >
                  <div className="w-6 h-6 rounded-lg bg-[#FAF5FC] text-[#522D60] border border-[#522D60]/20 flex items-center justify-center text-xs font-extrabold shrink-0 mt-0.5 tabular-nums">
                    {i + 1}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-xs sm:text-sm font-bold text-gray-900 leading-snug">
                      {pt.title}
                    </h3>
                    <p className="text-xs text-gray-600 mt-1 leading-relaxed">
                      {pt.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}

        {/* Account & Data Deletion Rights Footer */}
        <div className="bg-white rounded-2xl border border-gray-200/80 shadow-xs p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <h2 className="text-sm font-extrabold text-gray-900">
              Account Data Export & Deletion Rights
            </h2>
            <p className="text-xs text-gray-600 leading-relaxed">
              Store owners can download a complete offline JSON backup of their inventory, sales,
              expenses, and Khata records at any time from <strong>Store Settings</strong>, or
              permanently delete their store account and cloud records via our dedicated Account
              Deletion portal.
            </p>
          </div>

          <button
            type="button"
            onClick={() => navigate('/delete-account')}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer w-full sm:w-auto shrink-0 transition-colors"
          >
            <span>Delete / Manage Account</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
