import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Download,
  Copy,
  Check,
  Image as ImageIcon,
  Smartphone,
  Sparkles,
  CheckCircle2,
  FileText,
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { useToast } from '../contexts/ToastContext';

const APP_NAME = 'HISAABFLOW';

const SHORT_DESCRIPTION =
  'Smart Mobile Shop POS, IMEI Stock, Billing, Expenses & Customer Khata App.';

const FULL_DESCRIPTION = `HISAABFLOW is a complete Point of Sale (POS), Mobile Inventory, IMEI Tracker, and Khata (Ledger) management application built for mobile shops and retail businesses.

KEY FEATURES:
• Mobile Stock & IMEI Inventory: Track new and used mobile phones with brand, model, RAM/ROM, purchase cost, selling price, condition, seller CNIC verification, and register page numbers.
• Camera Barcode & IMEI Scanner: Quickly scan 15-digit IMEI barcodes during purchase, sale, or warranty checks using your device camera.
• Quick Sale & Thermal/A4 Billing: Generate professional customer bills and receipts with your custom shop logo, warranty notes, and instant WhatsApp sharing.
• Customer & Supplier Khata (Udhar Ledger): Record credit sales, cash collections (Wasooli), promised due dates, and send automatic WhatsApp payment reminders.
• Real-Time Daily Net Profit & Expenses: Monitor today's net profit, total stock available, total stock value, gross sales, Khata receivables, and daily shop expenses from one live dashboard.
• English & Urdu (اردو) Interface: Switch the entire application between English and Urdu with a single tap.
• 5-Digit PIN Security & Cloud Backup: Protect your business data with a 5-digit PIN lock and download offline JSON backups anytime.`;

interface PlayAssetItem {
  id: string;
  title: string;
  spec: string;
  filename: string;
  url: string;
  whereToUpload: string;
  aspectClass: string;
}

const PLAY_STORE_ASSETS: PlayAssetItem[] = [
  {
    id: 'app-icon',
    title: '1. App Icon (512 × 512 px)',
    spec: '512 × 512 px • 32-bit PNG • Official HISAABFLOW Emblem',
    filename: 'HISAABFLOW-App-Icon-512x512.png',
    url: '/play-store-assets/1-app-icon-512x512.png',
    whereToUpload: 'Upload under Main store listing → Graphics → App icon',
    aspectClass: 'w-32 h-32 mx-auto',
  },
  {
    id: 'feature-graphic',
    title: '2. Feature Graphic Banner (1024 × 500 px)',
    spec: '1024 × 500 px • PNG • Required Store Header Banner',
    filename: 'HISAABFLOW-Feature-Graphic-1024x500.png',
    url: '/play-store-assets/2-feature-graphic-1024x500.png',
    whereToUpload: 'Upload under Main store listing → Graphics → Feature graphic',
    aspectClass: 'w-full aspect-[1024/500]',
  },
  {
    id: 'screenshot-1',
    title: '3. Phone Screenshot 1 — Live POS Dashboard & Profit',
    spec: '1080 × 1920 px (9:16) • PNG • Phone Screenshot #1',
    filename: 'HISAABFLOW-Phone-Screenshot-1-Dashboard.png',
    url: '/play-store-assets/3-phone-screenshot-1-dashboard.png',
    whereToUpload: 'Upload under Main store listing → Phone → Phone screenshots',
    aspectClass: 'w-full aspect-[9/16]',
  },
  {
    id: 'screenshot-2',
    title: '4. Phone Screenshot 2 — Mobile Stock & IMEI Inventory',
    spec: '1080 × 1920 px (9:16) • PNG • Phone Screenshot #2',
    filename: 'HISAABFLOW-Phone-Screenshot-2-IMEI-Stock.png',
    url: '/play-store-assets/4-phone-screenshot-2-imei-stock.png',
    whereToUpload: 'Upload under Main store listing → Phone → Phone screenshots',
    aspectClass: 'w-full aspect-[9/16]',
  },
  {
    id: 'screenshot-3',
    title: '5. Phone Screenshot 3 — Thermal & A4 Invoices',
    spec: '1080 × 1920 px (9:16) • PNG • Phone Screenshot #3',
    filename: 'HISAABFLOW-Phone-Screenshot-3-POS-Billing.png',
    url: '/play-store-assets/5-phone-screenshot-3-pos-billing.png',
    whereToUpload: 'Upload under Main store listing → Phone → Phone screenshots',
    aspectClass: 'w-full aspect-[9/16]',
  },
  {
    id: 'screenshot-4',
    title: '6. Phone Screenshot 4 — Customer & Supplier Khata',
    spec: '1080 × 1920 px (9:16) • PNG • Phone Screenshot #4',
    filename: 'HISAABFLOW-Phone-Screenshot-4-Khata-Ledger.png',
    url: '/play-store-assets/6-phone-screenshot-4-khata-ledger.png',
    whereToUpload: 'Upload under Main store listing → Phone → Phone screenshots',
    aspectClass: 'w-full aspect-[9/16]',
  },
];

export default function PlayStoreKitPage() {
  const navigate = useNavigate();
  const { success } = useToast();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [downloadingAll, setDownloadingAll] = useState(false);

  const handleCopyText = (key: string, text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    success(`${label} copied to clipboard!`);
    setTimeout(() => setCopiedKey(null), 2500);
  };

  const triggerDownload = (url: string, filename: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleDownloadAllAssets = async () => {
    setDownloadingAll(true);
    for (let i = 0; i < PLAY_STORE_ASSETS.length; i++) {
      const item = PLAY_STORE_ASSETS[i];
      triggerDownload(item.url, item.filename);
      await new Promise((r) => setTimeout(r, 450));
    }
    setDownloadingAll(false);
    success('Downloaded all 6 Google Play Store images!');
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-gray-900 py-5 sm:py-8 px-3.5 sm:px-6">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Top Header */}
        <div className="bg-white rounded-2xl border border-gray-200/80 shadow-xs p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <img
              src="/logo.png"
              alt="HISAABFLOW"
              className="w-11 h-11 rounded-xl object-contain shrink-0 border border-gray-100 p-1"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-base sm:text-xl font-black text-gray-900 tracking-tight">
                  HISAABFLOW — Google Play Store Listing Kit
                </h1>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <CheckCircle2 className="w-3 h-3" />
                  Exact Play Console Dimensions
                </span>
              </div>
              <p className="text-xs text-[#522D60] font-bold mt-0.5">
                Download your 512×512 Icon, 1024×500 Feature Graphic, 4 Phone Screenshots & Copy Descriptions
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Button
              type="button"
              onClick={handleDownloadAllAssets}
              disabled={downloadingAll}
              isLoading={downloadingAll}
              className="w-full sm:w-auto justify-center text-xs sm:text-sm font-bold"
            >
              <Download className="w-4 h-4 mr-1.5" />
              Download All 6 Images
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => navigate('/settings')}
              className="w-full sm:w-auto justify-center text-xs font-bold"
            >
              <ArrowLeft className="w-3.5 h-3.5 mr-1.5" />
              Back to App
            </Button>
          </div>
        </div>

        {/* PART 1: COPY-PASTE STORE LISTING TEXTS */}
        <div className="bg-white rounded-2xl border border-gray-200/80 shadow-xs p-4 sm:p-6 space-y-5">
          <div className="flex items-center gap-3 pb-3 border-b border-gray-100">
            <div className="w-9 h-9 rounded-xl bg-[#FAF5FC] text-[#522D60] flex items-center justify-center font-bold shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-gray-900">
                Step 1: Copy & Paste Main Store Listing Text
              </h2>
              <p className="text-xs text-gray-500">
                In Google Play Console → left sidebar → Grow users → Store presence → Main store listing
              </p>
            </div>
          </div>

          {/* 1. App Name */}
          <div className="p-4 rounded-xl bg-gray-50 border border-gray-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-[11px] font-bold text-[#522D60]">
                App name (Max 30 characters • 10/30 used)
              </span>
              <p className="text-sm sm:text-base font-black text-gray-900 mt-0.5">{APP_NAME}</p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => handleCopyText('app_name', APP_NAME, 'App name')}
              className="text-xs font-bold shrink-0"
            >
              {copiedKey === 'app_name' ? (
                <>
                  <Check className="w-3.5 h-3.5 mr-1.5 text-emerald-600" />
                  Copied!
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 mr-1.5" />
                  Copy App Name
                </>
              )}
            </Button>
          </div>

          {/* 2. Short Description */}
          <div className="p-4 rounded-xl bg-gray-50 border border-gray-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <span className="text-[11px] font-bold text-[#522D60]">
                Short description (Max 80 characters • {SHORT_DESCRIPTION.length}/80 used)
              </span>
              <p className="text-xs sm:text-sm font-bold text-gray-900 mt-1 leading-relaxed">
                {SHORT_DESCRIPTION}
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() =>
                handleCopyText('short_desc', SHORT_DESCRIPTION, 'Short description')
              }
              className="text-xs font-bold shrink-0"
            >
              {copiedKey === 'short_desc' ? (
                <>
                  <Check className="w-3.5 h-3.5 mr-1.5 text-emerald-600" />
                  Copied!
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 mr-1.5" />
                  Copy Short Description
                </>
              )}
            </Button>
          </div>

          {/* 3. Full Description */}
          <div className="p-4 rounded-xl bg-gray-50 border border-gray-200/80 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-[#522D60]">
                Full description (Max 4000 characters • {FULL_DESCRIPTION.length}/4000 used)
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() =>
                  handleCopyText('full_desc', FULL_DESCRIPTION, 'Full description')
                }
                className="text-xs font-bold shrink-0"
              >
                {copiedKey === 'full_desc' ? (
                  <>
                    <Check className="w-3.5 h-3.5 mr-1.5 text-emerald-600" />
                    Copied!
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 mr-1.5" />
                    Copy Full Description
                  </>
                )}
              </Button>
            </div>
            <pre className="text-xs text-gray-700 whitespace-pre-wrap font-sans leading-relaxed bg-white p-3.5 rounded-xl border border-gray-200/70">
              {FULL_DESCRIPTION}
            </pre>
          </div>
        </div>

        {/* PART 2: APP ICON (512x512) & FEATURE GRAPHIC (1024x500) */}
        <div className="bg-white rounded-2xl border border-gray-200/80 shadow-xs p-4 sm:p-6 space-y-5">
          <div className="flex items-center gap-3 pb-3 border-b border-gray-100">
            <div className="w-9 h-9 rounded-xl bg-[#FAF5FC] text-[#522D60] flex items-center justify-center font-bold shrink-0">
              <ImageIcon className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-gray-900">
                Step 2: Download App Icon (512×512) & Feature Graphic (1024×500)
              </h2>
              <p className="text-xs text-gray-500">
                Exact pixel dimensions required by Google Play Console Graphics section
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* App Icon Card */}
            <div className="p-4 rounded-2xl bg-gray-50 border border-gray-200/80 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <span className="inline-block text-[11px] font-bold text-[#522D60] bg-[#FAF5FC] px-2.5 py-0.5 rounded-md border border-[#522D60]/20">
                  512 × 512 px PNG
                </span>
                <h3 className="text-sm font-extrabold text-gray-900">
                  {PLAY_STORE_ASSETS[0].title}
                </h3>
                <p className="text-xs text-gray-500">{PLAY_STORE_ASSETS[0].whereToUpload}</p>
              </div>

              <div className="bg-white p-4 rounded-xl border border-gray-200 flex items-center justify-center">
                <img
                  src={PLAY_STORE_ASSETS[0].url}
                  alt="App Icon 512x512"
                  className="w-32 h-32 rounded-2xl object-contain shadow-xs"
                />
              </div>

              <Button
                type="button"
                onClick={() =>
                  triggerDownload(PLAY_STORE_ASSETS[0].url, PLAY_STORE_ASSETS[0].filename)
                }
                className="w-full justify-center text-xs font-bold"
              >
                <Download className="w-3.5 h-3.5 mr-1.5" />
                Download 512×512 Icon
              </Button>
            </div>

            {/* Feature Graphic Card */}
            <div className="lg:col-span-2 p-4 rounded-2xl bg-gray-50 border border-gray-200/80 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <span className="inline-block text-[11px] font-bold text-[#522D60] bg-[#FAF5FC] px-2.5 py-0.5 rounded-md border border-[#522D60]/20">
                  1024 × 500 px PNG
                </span>
                <h3 className="text-sm font-extrabold text-gray-900">
                  {PLAY_STORE_ASSETS[1].title}
                </h3>
                <p className="text-xs text-gray-500">{PLAY_STORE_ASSETS[1].whereToUpload}</p>
              </div>

              <div className="bg-white p-2 rounded-xl border border-gray-200 overflow-hidden">
                <img
                  src={PLAY_STORE_ASSETS[1].url}
                  alt="Feature Graphic 1024x500"
                  className="w-full h-auto rounded-lg object-contain"
                />
              </div>

              <Button
                type="button"
                onClick={() =>
                  triggerDownload(PLAY_STORE_ASSETS[1].url, PLAY_STORE_ASSETS[1].filename)
                }
                className="w-full justify-center text-xs font-bold"
              >
                <Download className="w-3.5 h-3.5 mr-1.5" />
                Download 1024×500 Feature Graphic
              </Button>
            </div>
          </div>
        </div>

        {/* PART 3: 4 PHONE SCREENSHOTS (1080x1920) */}
        <div className="bg-white rounded-2xl border border-gray-200/80 shadow-xs p-4 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-gray-100">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#FAF5FC] text-[#522D60] flex items-center justify-center font-bold shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-extrabold text-gray-900">
                  Step 3: Download 4 Phone Screenshots (1080 × 1920 px • 9:16)
                </h2>
                <p className="text-xs text-gray-500">
                  Google Play requires 2 to 8 phone screenshots (you can upload these 4 directly under Phone screenshots AND 7-inch / 10-inch Tablet screenshots)
                </p>
              </div>
            </div>

            <Button
              type="button"
              onClick={handleDownloadAllAssets}
              disabled={downloadingAll}
              size="sm"
              className="text-xs font-bold shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5 mr-1.5" />
              Download All Screenshots
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {PLAY_STORE_ASSETS.slice(2).map((shot) => (
              <div
                key={shot.id}
                className="p-3.5 rounded-2xl bg-gray-50 border border-gray-200/80 flex flex-col justify-between gap-3"
              >
                <div>
                  <span className="inline-block text-[10px] font-bold text-[#522D60] bg-[#FAF5FC] px-2 py-0.5 rounded-md border border-[#522D60]/20 mb-1.5">
                    1080 × 1920 px (9:16)
                  </span>
                  <h3 className="text-xs font-extrabold text-gray-900 leading-snug">
                    {shot.title}
                  </h3>
                </div>

                <div className="bg-white p-1.5 rounded-xl border border-gray-200 overflow-hidden">
                  <img
                    src={shot.url}
                    alt={shot.title}
                    className="w-full h-auto rounded-lg object-contain"
                  />
                </div>

                <Button
                  type="button"
                  size="sm"
                  onClick={() => triggerDownload(shot.url, shot.filename)}
                  className="w-full justify-center text-xs font-bold"
                >
                  <Download className="w-3.5 h-3.5 mr-1.5" />
                  Download PNG
                </Button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
