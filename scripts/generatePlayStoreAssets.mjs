import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

const OUT_DIR = path.resolve('public/play-store-assets');
if (!fs.existsSync(OUT_DIR)) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
}

// 1. Copy the exact 512x512 App Icon
const logo512Path = path.resolve('public/pwa-512x512.png');
const iconOutPath = path.join(OUT_DIR, '1-app-icon-512x512.png');
await sharp(logo512Path)
  .resize(512, 512, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 1 } })
  .png()
  .toFile(iconOutPath);

// Prepare embedded base64 logo for SVG compositing
const logoBuf = await sharp(logo512Path).resize(140, 140).png().toBuffer();
const logoB64 = logoBuf.toString('base64');

// ---------------------------------------------------------------------------
// 2. FEATURE GRAPHIC (1024 x 500 px) — Required by Google Play
// ---------------------------------------------------------------------------
const featureGraphicSvg = `
<svg width="1024" height="500" viewBox="0 0 1024 500" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#351A40" />
      <stop offset="55%" stop-color="#522D60" />
      <stop offset="100%" stop-color="#281330" />
    </linearGradient>
    <linearGradient id="cardGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#FFFFFF" />
      <stop offset="100%" stop-color="#F8F5FA" />
    </linearGradient>
    <filter id="shadow" x="-10%" y="-10%" width="125%" height="125%">
      <feDropShadow dx="0" dy="14" stdDeviation="18" flood-color="#0F0514" flood-opacity="0.45" />
    </filter>
  </defs>

  <!-- Background -->
  <rect width="1024" height="500" fill="url(#bgGrad)" />

  <!-- Subtle Geometric Glow Circles -->
  <circle cx="920" cy="80" r="240" fill="#7C4490" opacity="0.18" />
  <circle cx="80" cy="440" r="190" fill="#8B4DA0" opacity="0.14" />

  <!-- Left Column: Brand Identity & Headline -->
  <g transform="translate(56, 52)">
    <!-- Logo Container -->
    <rect x="0" y="0" width="76" height="76" rx="20" fill="#FFFFFF" filter="url(#shadow)" />
    <image href="data:image/png;base64,${logoB64}" x="8" y="8" width="60" height="60" />

    <!-- Brand Title -->
    <text x="94" y="36" font-family="Arial, Helvetica, sans-serif" font-size="30" font-weight="900" fill="#FFFFFF" letter-spacing="1">HISAABFLOW</text>
    <rect x="94" y="48" width="196" height="24" rx="12" fill="#FFFFFF" opacity="0.15" />
    <text x="108" y="64" font-family="Arial, Helvetica, sans-serif" font-size="12" font-weight="700" fill="#F3E8F7">SHOP MANAGEMENT &amp; POS</text>

    <!-- Main Value Headline -->
    <text x="0" y="142" font-family="Arial, Helvetica, sans-serif" font-size="42" font-weight="900" fill="#FFFFFF">Smart Mobile Shop</text>
    <text x="0" y="192" font-family="Arial, Helvetica, sans-serif" font-size="42" font-weight="900" fill="#E9D0F4">POS, IMEI &amp; Khata</text>

    <text x="0" y="232" font-family="Arial, Helvetica, sans-serif" font-size="16" font-weight="500" fill="#DFC8E8">
      Track IMEI stock, print thermal &amp; A4 bills, manage
    </text>
    <text x="0" y="254" font-family="Arial, Helvetica, sans-serif" font-size="16" font-weight="500" fill="#DFC8E8">
      Customer Udhar Khata, and view live daily profit.
    </text>

    <!-- Feature Badges -->
    <g transform="translate(0, 286)">
      <rect x="0" y="0" width="145" height="38" rx="19" fill="#FFFFFF" />
      <text x="72" y="24" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="800" fill="#522D60">IMEI Stock &amp; POS</text>

      <rect x="157" y="0" width="145" height="38" rx="19" fill="#FFFFFF" opacity="0.16" />
      <text x="229" y="24" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="700" fill="#FFFFFF">Customer Khata</text>

      <rect x="314" y="0" width="145" height="38" rx="19" fill="#FFFFFF" opacity="0.16" />
      <text x="386" y="24" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="700" fill="#FFFFFF">English &amp; اردو</text>
    </g>

    <!-- Bottom Pill -->
    <g transform="translate(0, 348)">
      <text x="0" y="20" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="700" fill="#C9A8D6">
        ✓ Instant Billing   ✓ 5-Digit PIN Security   ✓ Cloud &amp; Offline Backup
      </text>
    </g>
  </g>

  <!-- Right Column: Live Dashboard UI Card Preview -->
  <g transform="translate(565, 42)" filter="url(#shadow)">
    <rect x="0" y="0" width="410" height="416" rx="26" fill="url(#cardGrad)" stroke="#E5D8EC" stroke-width="2" />

    <!-- Top Header inside Card -->
    <rect x="22" y="22" width="366" height="50" rx="14" fill="#522D60" />
    <text x="40" y="45" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="800" fill="#E9D0F4">HISAABFLOW LIVE DASHBOARD</text>
    <text x="40" y="62" font-family="Arial, Helvetica, sans-serif" font-size="11" font-weight="600" fill="#FFFFFF">Real-Time Store Performance (PKR)</text>
    <rect x="308" y="34" width="64" height="24" rx="12" fill="#10B981" />
    <text x="340" y="50" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="11" font-weight="800" fill="#FFFFFF">● LIVE</text>

    <!-- 2x2 KPI Grid -->
    <g transform="translate(22, 88)">
      <!-- KPI 1 -->
      <rect x="0" y="0" width="176" height="86" rx="16" fill="#FFFFFF" stroke="#ECE4F0" stroke-width="1.5" />
      <text x="16" y="26" font-family="Arial, Helvetica, sans-serif" font-size="11" font-weight="700" fill="#6B7280">Today's Net Profit</text>
      <text x="16" y="54" font-family="Arial, Helvetica, sans-serif" font-size="21" font-weight="900" fill="#059669">Rs. 28,500</text>
      <text x="16" y="72" font-family="Arial, Helvetica, sans-serif" font-size="10" font-weight="700" fill="#10B981">Sales Profit − Expenses</text>

      <!-- KPI 2 -->
      <rect x="190" y="0" width="176" height="86" rx="16" fill="#FFFFFF" stroke="#ECE4F0" stroke-width="1.5" />
      <text x="206" y="26" font-family="Arial, Helvetica, sans-serif" font-size="11" font-weight="700" fill="#6B7280">Total Stock Available</text>
      <text x="206" y="54" font-family="Arial, Helvetica, sans-serif" font-size="21" font-weight="900" fill="#522D60">142 Units</text>
      <text x="206" y="72" font-family="Arial, Helvetica, sans-serif" font-size="10" font-weight="700" fill="#6B7280">Verified IMEI Inventory</text>

      <!-- KPI 3 -->
      <rect x="0" y="98" width="176" height="86" rx="16" fill="#FFFFFF" stroke="#ECE4F0" stroke-width="1.5" />
      <text x="16" y="124" font-family="Arial, Helvetica, sans-serif" font-size="11" font-weight="700" fill="#6B7280">Total Stock Value</text>
      <text x="16" y="152" font-family="Arial, Helvetica, sans-serif" font-size="19" font-weight="900" fill="#111827">Rs. 4,850,000</text>
      <text x="16" y="170" font-family="Arial, Helvetica, sans-serif" font-size="10" font-weight="700" fill="#522D60">Cost Value of Stock</text>

      <!-- KPI 4 -->
      <rect x="190" y="98" width="176" height="86" rx="16" fill="#FFFFFF" stroke="#ECE4F0" stroke-width="1.5" />
      <text x="206" y="124" font-family="Arial, Helvetica, sans-serif" font-size="11" font-weight="700" fill="#6B7280">Khata Receivable</text>
      <text x="206" y="152" font-family="Arial, Helvetica, sans-serif" font-size="19" font-weight="900" fill="#D97706">Rs. 165,000</text>
      <text x="206" y="170" font-family="Arial, Helvetica, sans-serif" font-size="10" font-weight="700" fill="#D97706">Market Credit (Udhar)</text>
    </g>

    <!-- Recent Sale / Invoice Strip -->
    <g transform="translate(22, 290)">
      <rect x="0" y="0" width="366" height="104" rx="16" fill="#FAF5FC" stroke="#E2D1EA" stroke-width="1.5" />
      <text x="18" y="26" font-family="Arial, Helvetica, sans-serif" font-size="11" font-weight="800" fill="#522D60">RECENT QUICK SALE &amp; PRINTED BILL</text>
      <text x="18" y="50" font-family="Arial, Helvetica, sans-serif" font-size="15" font-weight="900" fill="#111827">iPhone 15 Pro Max (256GB)</text>
      <text x="18" y="70" font-family="Arial, Helvetica, sans-serif" font-size="11" font-weight="600" fill="#6B7280">IMEI: 356728194028194 • Bill #INV-1048</text>
      <text x="18" y="90" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="900" fill="#059669">Sold: Rs. 345,000  (+Rs. 15,000 Profit)</text>

      <rect x="266" y="34" width="84" height="36" rx="18" fill="#522D60" />
      <text x="308" y="56" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="11" font-weight="800" fill="#FFFFFF">Print Bill</text>
    </g>
  </g>
</svg>
`;

await sharp(Buffer.from(featureGraphicSvg))
  .resize(1024, 500)
  .png()
  .toFile(path.join(OUT_DIR, '2-feature-graphic-1024x500.png'));

// ---------------------------------------------------------------------------
// Helper to generate 1080 x 1920 (9:16) Phone Screenshots
// ---------------------------------------------------------------------------
async function createPhoneScreenshot({
  filename,
  badgeText,
  titleLine1,
  titleLine2,
  subtitle,
  screenContentSvg,
}) {
  const svg = `
  <svg width="1080" height="1920" viewBox="0 0 1080 1920" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#381B45" />
        <stop offset="50%" stop-color="#522D60" />
        <stop offset="100%" stop-color="#271230" />
      </linearGradient>
      <filter id="phoneShadow" x="-10%" y="-5%" width="120%" height="115%">
        <feDropShadow dx="0" dy="24" stdDeviation="28" flood-color="#0A030E" flood-opacity="0.5" />
      </filter>
    </defs>

    <!-- Background -->
    <rect width="1080" height="1920" fill="url(#bg)" />
    <circle cx="940" cy="180" r="320" fill="#7D4392" opacity="0.2" />
    <circle cx="120" cy="1720" r="360" fill="#7D4392" opacity="0.16" />

    <!-- Top Brand Pill -->
    <g transform="translate(90, 88)">
      <rect x="0" y="0" width="900" height="72" rx="36" fill="#FFFFFF" opacity="0.14" />
      <text x="450" y="45" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="25" font-weight="800" fill="#F3E8F7" letter-spacing="1.5">${badgeText}</text>
    </g>

    <!-- Headline -->
    <text x="540" y="250" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="60" font-weight="900" fill="#FFFFFF">${titleLine1}</text>
    <text x="540" y="324" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="60" font-weight="900" fill="#E9D0F4">${titleLine2}</text>
    <text x="540" y="385" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="27" font-weight="600" fill="#D7BBE3">${subtitle}</text>

    <!-- Phone Frame Container -->
    <g transform="translate(76, 445)" filter="url(#phoneShadow)">
      <!-- Outer Phone Shell -->
      <rect x="0" y="0" width="928" height="1400" rx="56" fill="#1F1624" stroke="#7A5289" stroke-width="6" />
      <!-- Inner Screen -->
      <rect x="20" y="24" width="888" height="1352" rx="42" fill="#F8F9FA" />

      <!-- App Top Bar inside Phone -->
      <rect x="20" y="24" width="888" height="110" rx="42" fill="#FFFFFF" />
      <rect x="20" y="90" width="888" height="44" fill="#FFFFFF" />
      <line x1="20" y1="134" x2="908" y2="134" stroke="#E5E7EB" stroke-width="2" />

      <image href="data:image/png;base64,${logoB64}" x="52" y="44" width="68" height="68" />
      <text x="136" y="76" font-family="Arial, Helvetica, sans-serif" font-size="28" font-weight="900" fill="#111827">HISAABFLOW</text>
      <text x="136" y="104" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="700" fill="#522D60">Shop Management &amp; POS</text>

      <rect x="706" y="54" width="166" height="48" rx="24" fill="#FAF5FC" stroke="#522D60" stroke-width="2" />
      <text x="789" y="85" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="800" fill="#522D60">EN / اردو</text>

      <!-- Screen Specific Content -->
      <g transform="translate(48, 164)">
        ${screenContentSvg}
      </g>
    </g>
  </svg>
  `;

  await sharp(Buffer.from(svg))
    .resize(1080, 1920)
    .png()
    .toFile(path.join(OUT_DIR, filename));
}

// Screenshot 1: Live Dashboard (6 KPI Cards + Profit Chart)
await createPhoneScreenshot({
  filename: '3-phone-screenshot-1-dashboard.png',
  badgeText: 'HISAABFLOW • REAL-TIME POS DASHBOARD',
  titleLine1: 'Live Daily Profit,',
  titleLine2: 'Sales &amp; Stock Overview',
  subtitle: '6 instant business KPI cards with daily profit tracking',
  screenContentSvg: `
    <!-- 6 KPI Cards Grid (2x3) -->
    <g transform="translate(0, 0)">
      <!-- Card 1 -->
      <rect x="0" y="0" width="398" height="190" rx="26" fill="#FFFFFF" stroke="#E5E7EB" stroke-width="2" />
      <text x="28" y="46" font-family="Arial, Helvetica, sans-serif" font-size="21" font-weight="700" fill="#6B7280">Today's Net Profit</text>
      <text x="28" y="106" font-family="Arial, Helvetica, sans-serif" font-size="44" font-weight="900" fill="#059669">Rs. 28,500</text>
      <text x="28" y="152" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="700" fill="#10B981">Sales Profit − Expenses</text>

      <!-- Card 2 -->
      <rect x="434" y="0" width="398" height="190" rx="26" fill="#FFFFFF" stroke="#E5E7EB" stroke-width="2" />
      <text x="462" y="46" font-family="Arial, Helvetica, sans-serif" font-size="21" font-weight="700" fill="#6B7280">Total Stock Available</text>
      <text x="462" y="106" font-family="Arial, Helvetica, sans-serif" font-size="44" font-weight="900" fill="#522D60">142 Units</text>
      <text x="462" y="152" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="700" fill="#6B7280">Units in Shop</text>

      <!-- Card 3 -->
      <rect x="0" y="214" width="398" height="190" rx="26" fill="#FFFFFF" stroke="#E5E7EB" stroke-width="2" />
      <text x="28" y="260" font-family="Arial, Helvetica, sans-serif" font-size="21" font-weight="700" fill="#6B7280">Total Stock Value</text>
      <text x="28" y="320" font-family="Arial, Helvetica, sans-serif" font-size="40" font-weight="900" fill="#111827">Rs. 4,850,000</text>
      <text x="28" y="366" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="700" fill="#522D60">Cost value of stock</text>

      <!-- Card 4 -->
      <rect x="434" y="214" width="398" height="190" rx="26" fill="#FFFFFF" stroke="#E5E7EB" stroke-width="2" />
      <text x="462" y="260" font-family="Arial, Helvetica, sans-serif" font-size="21" font-weight="700" fill="#6B7280">Today's Gross Sales</text>
      <text x="462" y="320" font-family="Arial, Helvetica, sans-serif" font-size="40" font-weight="900" fill="#111827">Rs. 385,000</text>
      <text x="462" y="366" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="700" fill="#2563EB">Cash &amp; Credit</text>

      <!-- Card 5 -->
      <rect x="0" y="428" width="398" height="190" rx="26" fill="#FFFFFF" stroke="#E5E7EB" stroke-width="2" />
      <text x="28" y="474" font-family="Arial, Helvetica, sans-serif" font-size="21" font-weight="700" fill="#6B7280">Total Khata Receivable</text>
      <text x="28" y="534" font-family="Arial, Helvetica, sans-serif" font-size="40" font-weight="900" fill="#D97706">Rs. 165,000</text>
      <text x="28" y="580" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="700" fill="#D97706">Market Credit (Udhar)</text>

      <!-- Card 6 -->
      <rect x="434" y="428" width="398" height="190" rx="26" fill="#FFFFFF" stroke="#E5E7EB" stroke-width="2" />
      <text x="462" y="474" font-family="Arial, Helvetica, sans-serif" font-size="21" font-weight="700" fill="#6B7280">Today's Shop Expenses</text>
      <text x="462" y="534" font-family="Arial, Helvetica, sans-serif" font-size="40" font-weight="900" fill="#E11D48">Rs. 2,400</text>
      <text x="462" y="580" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="700" fill="#E11D48">Daily Shop Costs</text>
    </g>

    <!-- 7-Day Profit Trend Card -->
    <g transform="translate(0, 650)">
      <rect x="0" y="0" width="832" height="490" rx="28" fill="#FFFFFF" stroke="#E5E7EB" stroke-width="2" />
      <text x="34" y="54" font-family="Arial, Helvetica, sans-serif" font-size="26" font-weight="900" fill="#111827">7-Day Net Profit Performance</text>
      <text x="34" y="88" font-family="Arial, Helvetica, sans-serif" font-size="19" font-weight="600" fill="#6B7280">Automatic daily profit calculation from every mobile sale</text>

      <!-- Bar Chart Bars -->
      <g transform="translate(50, 140)">
        <rect x="0" y="140" width="70" height="160" rx="14" fill="#E9D5F0" />
        <rect x="115" y="100" width="70" height="200" rx="14" fill="#D4B2E0" />
        <rect x="230" y="120" width="70" height="180" rx="14" fill="#C08FD0" />
        <rect x="345" y="70" width="70" height="230" rx="14" fill="#9B59B6" />
        <rect x="460" y="50" width="70" height="250" rx="14" fill="#763E88" />
        <rect x="575" y="25" width="70" height="275" rx="14" fill="#522D60" />
        <rect x="680" y="0" width="70" height="300" rx="14" fill="#059669" />

        <text x="35" y="335" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="700" fill="#6B7280">Mon</text>
        <text x="150" y="335" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="700" fill="#6B7280">Tue</text>
        <text x="265" y="335" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="700" fill="#6B7280">Wed</text>
        <text x="380" y="335" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="700" fill="#6B7280">Thu</text>
        <text x="495" y="335" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="700" fill="#6B7280">Fri</text>
        <text x="610" y="335" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="700" fill="#6B7280">Sat</text>
        <text x="715" y="335" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="900" fill="#059669">Today</text>
      </g>
    </g>
  `,
});

// Screenshot 2: Mobiles Stock & IMEI Inventory
await createPhoneScreenshot({
  filename: '4-phone-screenshot-2-imei-stock.png',
  badgeText: 'HISAABFLOW • MOBILE &amp; IMEI INVENTORY',
  titleLine1: 'Complete Mobile Stock',
  titleLine2: '&amp; Camera IMEI Scanner',
  subtitle: 'Track New &amp; Used phones, RAM/ROM, Register Page #, and Seller CNIC',
  screenContentSvg: `
    <!-- Search & Action Bar -->
    <rect x="0" y="0" width="560" height="76" rx="22" fill="#FFFFFF" stroke="#D1D5DB" stroke-width="2" />
    <text x="30" y="47" font-family="Arial, Helvetica, sans-serif" font-size="22" font-weight="600" fill="#9CA3AF">Search Model, Brand, IMEI 1 / 2...</text>

    <rect x="584" y="0" width="248" height="76" rx="38" fill="#522D60" />
    <text x="708" y="47" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="23" font-weight="800" fill="#FFFFFF">+ Add Mobile</text>

    <!-- Mobile Item Card 1 -->
    <g transform="translate(0, 108)">
      <rect x="0" y="0" width="832" height="310" rx="28" fill="#FFFFFF" stroke="#E5E7EB" stroke-width="2" />
      <rect x="28" y="28" width="120" height="40" rx="12" fill="#FAF5FC" />
      <text x="88" y="55" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="19" font-weight="800" fill="#522D60">APPLE</text>

      <rect x="164" y="28" width="110" height="40" rx="12" fill="#ECFDF5" />
      <text x="219" y="55" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="19" font-weight="800" fill="#059669">NEW</text>

      <text x="798" y="55" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="800" fill="#6B7280">Reg. Page #14</text>

      <text x="28" y="114" font-family="Arial, Helvetica, sans-serif" font-size="34" font-weight="900" fill="#111827">iPhone 15 Pro Max • 8GB / 256GB</text>
      <text x="28" y="156" font-family="Arial, Helvetica, sans-serif" font-size="21" font-weight="700" fill="#4B5563">IMEI 1: 356728194028194   •   IMEI 2: 356728194028195</text>

      <line x1="28" y1="186" x2="804" y2="186" stroke="#F3F4F6" stroke-width="2" />

      <text x="28" y="232" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="700" fill="#6B7280">Cost Price</text>
      <text x="28" y="274" font-family="Arial, Helvetica, sans-serif" font-size="30" font-weight="900" fill="#111827">Rs. 330,000</text>

      <text x="310" y="232" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="700" fill="#6B7280">Selling Price</text>
      <text x="310" y="274" font-family="Arial, Helvetica, sans-serif" font-size="30" font-weight="900" fill="#059669">Rs. 345,000</text>

      <rect x="610" y="216" width="194" height="68" rx="34" fill="#522D60" />
      <text x="707" y="258" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="23" font-weight="800" fill="#FFFFFF">Sell Mobile</text>
    </g>

    <!-- Mobile Item Card 2 -->
    <g transform="translate(0, 444)">
      <rect x="0" y="0" width="832" height="310" rx="28" fill="#FFFFFF" stroke="#E5E7EB" stroke-width="2" />
      <rect x="28" y="28" width="150" height="40" rx="12" fill="#FAF5FC" />
      <text x="103" y="55" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="19" font-weight="800" fill="#522D60">SAMSUNG</text>

      <rect x="194" y="28" width="120" height="40" rx="12" fill="#FEF3C7" />
      <text x="254" y="55" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="19" font-weight="800" fill="#D97706">USED</text>

      <text x="798" y="55" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="800" fill="#6B7280">Reg. Page #15</text>

      <text x="28" y="114" font-family="Arial, Helvetica, sans-serif" font-size="34" font-weight="900" fill="#111827">Galaxy S24 Ultra • 12GB / 512GB</text>
      <text x="28" y="156" font-family="Arial, Helvetica, sans-serif" font-size="21" font-weight="700" fill="#4B5563">IMEI 1: 358901234567890   •   Seller CNIC Verified</text>

      <line x1="28" y1="186" x2="804" y2="186" stroke="#F3F4F6" stroke-width="2" />

      <text x="28" y="232" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="700" fill="#6B7280">Cost Price</text>
      <text x="28" y="274" font-family="Arial, Helvetica, sans-serif" font-size="30" font-weight="900" fill="#111827">Rs. 275,000</text>

      <text x="310" y="232" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="700" fill="#6B7280">Selling Price</text>
      <text x="310" y="274" font-family="Arial, Helvetica, sans-serif" font-size="30" font-weight="900" fill="#059669">Rs. 292,000</text>

      <rect x="610" y="216" width="194" height="68" rx="34" fill="#522D60" />
      <text x="707" y="258" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="23" font-weight="800" fill="#FFFFFF">Sell Mobile</text>
    </g>

    <!-- Mobile Item Card 3 -->
    <g transform="translate(0, 780)">
      <rect x="0" y="0" width="832" height="310" rx="28" fill="#FFFFFF" stroke="#E5E7EB" stroke-width="2" />
      <rect x="28" y="28" width="130" height="40" rx="12" fill="#FAF5FC" />
      <text x="93" y="55" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="19" font-weight="800" fill="#522D60">INFINIX</text>

      <rect x="174" y="28" width="110" height="40" rx="12" fill="#ECFDF5" />
      <text x="229" y="55" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="19" font-weight="800" fill="#059669">NEW</text>

      <text x="28" y="114" font-family="Arial, Helvetica, sans-serif" font-size="34" font-weight="900" fill="#111827">Infinix Note 40 Pro • 8GB / 256GB</text>
      <text x="28" y="156" font-family="Arial, Helvetica, sans-serif" font-size="21" font-weight="700" fill="#4B5563">IMEI 1: 354192837465019   •   Qty: 5 Units in Stock</text>

      <line x1="28" y1="186" x2="804" y2="186" stroke="#F3F4F6" stroke-width="2" />

      <text x="28" y="232" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="700" fill="#6B7280">Cost Price</text>
      <text x="28" y="274" font-family="Arial, Helvetica, sans-serif" font-size="30" font-weight="900" fill="#111827">Rs. 64,000</text>

      <text x="310" y="232" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="700" fill="#6B7280">Selling Price</text>
      <text x="310" y="274" font-family="Arial, Helvetica, sans-serif" font-size="30" font-weight="900" fill="#059669">Rs. 69,500</text>

      <rect x="610" y="216" width="194" height="68" rx="34" fill="#522D60" />
      <text x="707" y="258" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="23" font-weight="800" fill="#FFFFFF">Sell Mobile</text>
    </g>
  `,
});

// Screenshot 3: Quick Sale & Thermal / A4 Printed Invoice
await createPhoneScreenshot({
  filename: '5-phone-screenshot-3-pos-billing.png',
  badgeText: 'HISAABFLOW • INSTANT POS RECEIPTS',
  titleLine1: 'Thermal &amp; A4 Invoices',
  titleLine2: 'With Your Shop Logo',
  subtitle: 'Print professional bills with IMEI warranty notes &amp; WhatsApp sharing',
  screenContentSvg: `
    <!-- Branded Receipt Preview Card -->
    <g transform="translate(26, 10)">
      <rect x="0" y="0" width="780" height="1110" rx="32" fill="#FFFFFF" stroke="#D1D5DB" stroke-width="2.5" />

      <!-- Receipt Plum Header -->
      <rect x="30" y="30" width="720" height="170" rx="24" fill="#522D60" />
      <text x="390" y="92" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="38" font-weight="900" fill="#FFFFFF">USMAN MOBILE CENTER</text>
      <text x="390" y="136" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="22" font-weight="600" fill="#E9D0F4">Main Mobile Market • Tel: 0300-1234567</text>
      <text x="390" y="174" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="700" fill="#FFFFFF">OFFICIAL SALES INVOICE • #INV-1048</text>

      <!-- Customer & Bill Meta -->
      <text x="46" y="254" font-family="Arial, Helvetica, sans-serif" font-size="22" font-weight="800" fill="#111827">Customer: Muhammad Bilal</text>
      <text x="46" y="290" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="600" fill="#6B7280">Phone: 0312-9876543   •   Payment: Cash</text>
      <text x="734" y="254" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="700" fill="#522D60">Date: 01 Dec 2026</text>

      <line x1="46" y1="324" x2="734" y2="324" stroke="#E5E7EB" stroke-width="2" />

      <!-- Table Header -->
      <rect x="46" y="346" width="688" height="56" rx="12" fill="#FAF5FC" />
      <text x="70" y="382" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="800" fill="#522D60">ITEM &amp; IMEI DETAILS</text>
      <text x="710" y="382" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="800" fill="#522D60">AMOUNT (PKR)</text>

      <!-- Sold Item 1 -->
      <text x="70" y="454" font-family="Arial, Helvetica, sans-serif" font-size="28" font-weight="900" fill="#111827">1. Apple iPhone 15 Pro Max</text>
      <text x="70" y="492" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="600" fill="#4B5563">RAM/ROM: 8GB / 256GB • Condition: New</text>
      <text x="70" y="528" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="700" fill="#522D60">IMEI 1: 356728194028194</text>
      <text x="710" y="470" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="30" font-weight="900" fill="#111827">Rs. 345,000</text>

      <line x1="46" y1="566" x2="734" y2="566" stroke="#E5E7EB" stroke-width="2" />

      <!-- Sold Item 2 -->
      <text x="70" y="624" font-family="Arial, Helvetica, sans-serif" font-size="28" font-weight="900" fill="#111827">2. Apple 20W USB-C Power Adapter</text>
      <text x="70" y="662" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="600" fill="#4B5563">Original Fast Charger Accessory • Qty: 1</text>
      <text x="710" y="644" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="30" font-weight="900" fill="#111827">Rs. 5,500</text>

      <line x1="46" y1="704" x2="734" y2="704" stroke="#E5E7EB" stroke-width="2" />

      <!-- Total Summary Box -->
      <rect x="46" y="734" width="688" height="120" rx="22" fill="#FAF5FC" stroke="#522D60" stroke-width="2" />
      <text x="80" y="786" font-family="Arial, Helvetica, sans-serif" font-size="24" font-weight="800" fill="#522D60">GRAND TOTAL PAID</text>
      <text x="80" y="824" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="600" fill="#6B7280">Warranty claim requires original bill slip</text>
      <text x="700" y="810" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="42" font-weight="900" fill="#522D60">Rs. 350,500</text>

      <!-- Action Buttons -->
      <rect x="46" y="990" width="330" height="78" rx="39" fill="#522D60" />
      <text x="211" y="1038" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="24" font-weight="800" fill="#FFFFFF">Print Thermal / A4</text>

      <rect x="404" y="990" width="330" height="78" rx="39" fill="#059669" />
      <text x="569" y="1038" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="24" font-weight="800" fill="#FFFFFF">Share on WhatsApp</text>
    </g>
  `,
});

// Screenshot 4: Customer & Supplier Khata (Udhar Ledger)
await createPhoneScreenshot({
  filename: '6-phone-screenshot-4-khata-ledger.png',
  badgeText: 'HISAABFLOW • CUSTOMER &amp; SUPPLIER KHATA',
  titleLine1: 'Digital Udhar Khata',
  titleLine2: '&amp; Due Date Wasooli',
  subtitle: 'Track receivables, payables, promised collection dates &amp; WhatsApp reminders',
  screenContentSvg: `
    <!-- Top Summary Banner -->
    <g transform="translate(0, 0)">
      <rect x="0" y="0" width="400" height="176" rx="26" fill="#ECFDF5" stroke="#A7F3D0" stroke-width="2" />
      <text x="28" y="48" font-family="Arial, Helvetica, sans-serif" font-size="21" font-weight="800" fill="#065F46">Total Receivable (Wasooli)</text>
      <text x="28" y="110" font-family="Arial, Helvetica, sans-serif" font-size="42" font-weight="900" fill="#059669">Rs. 165,000</text>
      <text x="28" y="148" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="700" fill="#047857">Customers will pay you</text>

      <rect x="432" y="0" width="400" height="176" rx="26" fill="#FFF1F2" stroke="#FECDD3" stroke-width="2" />
      <text x="460" y="48" font-family="Arial, Helvetica, sans-serif" font-size="21" font-weight="800" fill="#9F1239">Total Payable</text>
      <text x="460" y="110" font-family="Arial, Helvetica, sans-serif" font-size="42" font-weight="900" fill="#E11D48">Rs. 45,000</text>
      <text x="460" y="148" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="700" fill="#BE123C">Balance you owe</text>
    </g>

    <!-- Khata Customer Card 1 -->
    <g transform="translate(0, 212)">
      <rect x="0" y="0" width="832" height="280" rx="28" fill="#FFFFFF" stroke="#E5E7EB" stroke-width="2" />
      <circle cx="72" cy="76" r="40" fill="#FAF5FC" />
      <text x="72" y="88" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="30" font-weight="900" fill="#522D60">H</text>

      <text x="134" y="68" font-family="Arial, Helvetica, sans-serif" font-size="32" font-weight="900" fill="#111827">Hamza Khan</text>
      <text x="134" y="106" font-family="Arial, Helvetica, sans-serif" font-size="21" font-weight="600" fill="#6B7280">0301-5554321 • Promised Date: Due Today</text>

      <text x="798" y="68" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="34" font-weight="900" fill="#059669">Rs. 65,000</text>
      <text x="798" y="106" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="19" font-weight="800" fill="#059669">RECEIVABLE</text>

      <line x1="28" y1="146" x2="804" y2="146" stroke="#F3F4F6" stroke-width="2" />

      <rect x="28" y="176" width="372" height="72" rx="36" fill="#059669" />
      <text x="214" y="220" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="22" font-weight="800" fill="#FFFFFF">WhatsApp Reminder</text>

      <rect x="432" y="176" width="372" height="72" rx="36" fill="#522D60" />
      <text x="618" y="220" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="22" font-weight="800" fill="#FFFFFF">Collect Wasooli</text>
    </g>

    <!-- Khata Customer Card 2 -->
    <g transform="translate(0, 520)">
      <rect x="0" y="0" width="832" height="280" rx="28" fill="#FFFFFF" stroke="#E5E7EB" stroke-width="2" />
      <circle cx="72" cy="76" r="40" fill="#FAF5FC" />
      <text x="72" y="88" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="30" font-weight="900" fill="#522D60">T</text>

      <text x="134" y="68" font-family="Arial, Helvetica, sans-serif" font-size="32" font-weight="900" fill="#111827">Tariq Mobile Accessories</text>
      <text x="134" y="106" font-family="Arial, Helvetica, sans-serif" font-size="21" font-weight="600" fill="#6B7280">0333-8887766 • Credit Sale Bill #INV-1039</text>

      <text x="798" y="68" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="34" font-weight="900" fill="#059669">Rs. 100,000</text>
      <text x="798" y="106" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="19" font-weight="800" fill="#059669">RECEIVABLE</text>

      <line x1="28" y1="146" x2="804" y2="146" stroke="#F3F4F6" stroke-width="2" />

      <rect x="28" y="176" width="372" height="72" rx="36" fill="#059669" />
      <text x="214" y="220" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="22" font-weight="800" fill="#FFFFFF">WhatsApp Reminder</text>

      <rect x="432" y="176" width="372" height="72" rx="36" fill="#522D60" />
      <text x="618" y="220" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="22" font-weight="800" fill="#FFFFFF">Open Full Ledger</text>
    </g>

    <!-- Bottom Security & Backup Notice -->
    <g transform="translate(0, 832)">
      <rect x="0" y="0" width="832" height="260" rx="28" fill="#FAF5FC" stroke="#D8B4E2" stroke-width="2" />
      <text x="416" y="75" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="30" font-weight="900" fill="#522D60">English &amp; اردو • 5-Digit PIN Security</text>
      <text x="416" y="125" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="22" font-weight="600" fill="#4B5563">Switch your entire POS between English and Urdu anytime.</text>
      <text x="416" y="165" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="22" font-weight="600" fill="#4B5563">Protected by multi-shop cloud isolation &amp; JSON backup.</text>
    </g>
  `,
});

console.log('All Play Store assets generated successfully in public/play-store-assets');
