import React, { createContext, useContext, useState, useEffect, useRef } from 'react';

export type AppLanguage = 'en' | 'ur';

interface LanguageContextType {
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => void;
  toggleLanguage: () => void;
  isUrdu: boolean;
}

const STORAGE_KEY = 'hisaabflow_app_language';

const LanguageContext = createContext<LanguageContextType>({
  language: 'en',
  setLanguage: () => {},
  toggleLanguage: () => {},
  isUrdu: false,
});

export const useLanguage = () => useContext(LanguageContext);

/**
 * Comprehensive English -> Urdu dictionary covering every page, menu, button,
 * modal, table header, form label, and status badge in HISAABFLOW.
 */
const EXACT_URDU_MAP: Record<string, string> = {
  // Brand & Auth / Login
  'Shop Management & POS': 'شاپ مینجمنٹ اور پی او ایس',
  'Sign In': 'سائن ان',
  'Sign Up': 'سائن اپ',
  'Full Name': 'پورا نام',
  'Email Address': 'ای میل ایڈریس',
  'Password': 'پاس ورڈ',
  'Sign In to Workspace': 'شاپ اکاؤنٹ میں داخل ہوں',
  'Create Account': 'نیا اکاؤنٹ بنائیں',
  'or': 'یا',
  'Continue with Google': 'گوگل کے ساتھ جاری رکھیں',
  'Sign up with Google': 'گوگل کے ساتھ اکاؤنٹ بنائیں',
  'Connecting to Google...': 'گوگل سے رابطہ ہو رہا ہے...',
  'Privacy Policy, Terms of Use & Camera Permissions': 'پرائیویسی پالیسی، شرائط اور کیمرہ اجازت',
  'New accounts review 3 quick policy cards upon sign-up.': 'نئے اکاؤنٹس سائن اپ پر 3 مختصر پالیسی کارڈز کی تصدیق کرتے ہیں۔',
  'Protected by HisaabFlow multi-shop data isolation.': 'حصاب فلو ملٹی شاپ ڈیٹا سیکیورٹی سے محفوظ۔',
  'Invalid email or password.': 'ای میل یا پاس ورڈ غلط ہے۔',
  'No account found with this email.': 'اس ای میل پر کوئی اکاؤنٹ نہیں ملا۔',
  'Incorrect password. Try again.': 'پاس ورڈ غلط ہے۔ دوبارہ کوشش کریں۔',
  'This email is already registered.': 'یہ ای میل پہلے سے رجسٹرڈ ہے۔',
  'Password must be at least 6 characters.': 'پاس ورڈ کم از کم 6 حروف کا ہونا چاہیے۔',
  'Please enter a valid email address.': 'براہ کرم درست ای میل درج کریں۔',

  // Sidebar & Navigation
  'Dashboard': 'ڈیش بورڈ',
  'Inventory & Stock': 'اسٹاک اور انوینٹری',
  'Purchase Mobile': 'موبائل خریداری',
  'Mobiles Stock': 'موبائل اسٹاک',
  'IMEI & Warranty Check': 'آئی ایم ای آئی اور وارنٹی چیک',
  'IMEI Check': 'آئی ایم ای آئی چیک',
  'Sales & Accounting': 'سیلز اور اکاؤنٹنگ',
  'Quick Sale': 'فوری فروخت',
  'Sales Records': 'سیلز ریکارڈز',
  'Bills & Invoices': 'بلز اور انوائسز',
  'Shop Expenses': 'دکان کے اخراجات',
  'Customer Khata': 'کسٹمر کھاتہ',
  'Supplier Khata': 'سپلائر کھاتہ',
  'Audit & Settings': 'آڈٹ اور سیٹنگز',
  'Inventory Valuation': 'اسٹاک کی مالیت',
  'Store Settings': 'اسٹور سیٹنگز',
  'Shop Settings': 'دکان کی سیٹنگز',
  'Platform Admin': 'پلیٹ فارم ایڈمن',
  'Super Admin SaaS': 'سپر ایڈمن پورٹل',
  'Super Admin SaaS Portal': 'سپر ایڈمن پورٹل',
  'Super Admin': 'سپر ایڈمن',
  'POS': 'پی او ایس',
  'Home': 'ہوم',
  'Purchase': 'خریداری',
  'Stock': 'اسٹاک',
  'Sales': 'سیلز',
  'More': 'مزید',
  'Sign Out': 'سائن آؤٹ',
  'Delete / Manage Account': 'اکاؤنٹ منظم یا ڈیلیٹ کریں',
  'Open Account Deletion Portal': 'اکاؤنٹ ڈیلیٹ پورٹل کھولیں',
  'Back to Store Settings': 'واپس اسٹور سیٹنگز',
  'Back to App': 'واپس ایپ پر جائیں',
  'Permanently Delete My Account & Store Data': 'میرا اکاؤنٹ اور تمام ڈیٹا مستقل ڈیلیٹ کریں',
  'Delete Account & All Store Data': 'اکاؤنٹ اور تمام ڈیٹا ڈیلیٹ کریں',
  'Low Stock Alerts': 'کم اسٹاک الرٹس',
  'All mobile stocks are healthy': 'تمام موبائل اسٹاک مکمل ہے',
  'Restock': 'اسٹاک بھریں',

  // Dashboard
  'Overview': 'کاروباری خلاصہ (ڈیش بورڈ)',
  'Real-time business performance.': 'کاروبار کی براہِ راست کارکردگی۔',
  'Add Stock': 'اسٹاک شامل کریں',
  'Welcome back': 'خوش آمدید',
  "Here's what's happening in your store today.": 'آج آپ کی دکان کی مکمل کاروباری تفصیل۔',
  'Today Net Profit': 'آج کا خالص منافع',
  "Today's Net Profit": 'آج کا خالص منافع',
  'Sales Profit − Expenses': 'سیلز منافع − اخراجات',
  'Total Stock': 'کل موبائل اسٹاک',
  'Total Stock Available': 'موجود کل موبائل اسٹاک',
  'Units in Shop': 'دکان میں موجود سیٹ',
  'Total Stock Value': 'اسٹاک کی کل مالیت',
  'Cost value of stock': 'اسٹاک کی کل قیمتِ خرید',
  'Today Sales': 'آج کی فروخت',
  "Today's Sales": 'آج کی فروخت',
  "Today's Gross Sales": 'آج کی کل فروخت',
  'Cash & Credit': 'نقد اور ادھار',
  'Total Khata Receivable': 'کل کھاتہ وصول طلب',
  'Market Credit (Udhar)': 'مارکیٹ کا بقایا ادھار',
  "Today's Shop Expenses": 'آج کے دکان اخراجات',
  'Daily Shop Costs': 'روزانہ کے اخراجات',
  'Total Expenses': 'کل اخراجات',
  'Quick Actions': 'فوری بٹن',
  'Add Purchase': 'نیا موبائل خریدیں',
  'View Stock': 'اسٹاک دیکھیں',
  'Add Expense': 'خرچہ درج کریں',
  'Open Khata': 'کھاتہ کھولیں',
  "Today's Due Collections": 'آج کی واجب الادا وصولیاں',
  "Today's Due Collections (Wasooli)": 'آج کی واجب الادا وصولیاں',
  'Total Due Wasooli': 'کل واجب الادا وصولی',
  'Customers whose promised credit (Udhar) payment date is today or overdue.': 'وہ کسٹمرز جن کی ادھار واپسی کی تاریخ آج ہے یا گزر چکی ہے۔',
  'All promised customer credit collections are up to date for today.': 'آج کی تمام وعدہ شدہ کسٹمر وصولیاں مکمل ہیں۔',
  'Tip: Set a Promise / Due Date when giving Udhar in Customer Khata to get automatic collection reminders here.': 'مشورہ: کسٹمر کھاتہ میں ادھار دیتے وقت واپسی کی تاریخ درج کریں تاکہ یہاں خودکار یاد دہانی مل سکے۔',
  'Send Reminder': 'واٹس ایپ یاد دہانی',
  'Customer payments promised for today or overdue': 'آج یا پچھلی تاریخوں کے واجب الادا کسٹمر بقایا جات',
  'View All Due': 'تمام بقایا دیکھیں',
  'Customer': 'کسٹمر',
  'Promised Date': 'وعدہ کی تاریخ',
  'Status': 'حالت',
  'Due Amount': 'واجب الادا رقم',
  'Action': 'عمل',
  'Actions': 'عمل',
  'Due Today': 'آج واجب الادا',
  'Remind': 'یاد دہانی',
  'Collect': 'وصول کریں',
  '7-Day Profit Trend': '7 دن کا منافع گراف',
  'Daily net profit performance': 'روزانہ خالص منافع کی کارکردگی',
  'Recent Activity': 'حالیہ سرگرمیاں',
  'Latest sales & stock updates': 'تازہ ترین سیلز اور اسٹاک اپڈیٹس',
  'No recent activity yet': 'ابھی کوئی حالیہ سرگرمی نہیں',
  'Language / زبان': 'زبان / Language',
  'Set your PIN Password': 'اپنا پن پاس ورڈ سیٹ کریں',
  'Lock your app with a 5-digit PIN password when closed or reopened': 'ایپ بند یا دوبارہ کھولنے پر 5 ہندسوں کے پن لاک سے محفوظ رکھیں',
  'Test Action Sounds': 'آوازیں چیک کریں',
  'Sale Chime': 'فروخت کی گھنٹی',
  'Success': 'کامیابی',
  'Scan Beep': 'بارکوڈ اسکین بیپ',
  'Delete Pop': 'ڈیلیٹ ساؤنڈ',
  'Notice': 'تنبیہ',

  // Purchase Mobile
  'Manage your purchased mobile stock and seller records': 'خریدی گئی موبائل انوینٹری اور بیچنے والے کا ریکارڈ منظم کریں',
  '+ Add Mobile': '+ نیا موبائل شامل کریں',
  'Add Mobile': 'موبائل شامل کریں',
  'Edit Mobile': 'موبائل میں ترمیم کریں',
  'Company / Brand': 'کمپنی / برانڈ',
  'Company': 'کمپنی',
  'Model': 'ماڈل',
  'Model Name': 'ماڈل کا نام',
  'Reg. Page #': 'رجسٹر صفحہ نمبر',
  'Register Page No.': 'رجسٹر صفحہ نمبر',
  'RAM/ROM': 'ریم / میموری',
  'RAM / ROM': 'ریم / میموری',
  'RAM / Storage': 'ریم / اسٹوریج',
  'Base Price': 'قیمتِ خرید',
  'Base Price (Rs.)': 'قیمتِ خرید (روپے)',
  'Base Price / Cost (PKR)': 'قیمتِ خرید (روپے)',
  'Cost Price': 'قیمتِ خرید',
  'Selling Price': 'قیمتِ فروخت',
  'Sell Price (PKR)': 'قیمتِ فروخت (روپے)',
  'Qty': 'تعداد',
  'Quantity': 'تعداد',
  'Condition': 'حالت (کنڈیشن)',
  'Seller Details': 'بیچنے والے کی تفصیل',
  'Seller Details (Optional)': 'بیچنے والے کی تفصیل (اختیاری)',
  'Used mobile seller record': 'استعمال شدہ موبائل بیچنے والے کا ریکارڈ',
  'Seller Name': 'بیچنے والے کا نام',
  'Phone': 'فون نمبر',
  'Phone Number': 'فون نمبر',
  'CNIC': 'شناختی کارڈ نمبر',
  'Date': 'تاریخ',
  'Purchase Date': 'خریداری کی تاریخ',
  'Sale Date': 'فروخت کی تاریخ',
  'New': 'نیا (New)',
  'Used': 'استعمال شدہ (Used)',
  'Refurbished': 'ریفربشڈ',
  'All Companies': 'تمام کمپنیاں',
  'Supplier & Khata Payment': 'سپلائر اور کھاتہ ادائیگی',
  '+ Add New Supplier': '+ نیا سپلائر شامل کریں',
  'Select Supplier': 'سپلائر منتخب کریں',
  'Walk-in / Cash Seller': 'عام / نقد بیچنے والا',
  'Payment Mode': 'ادائیگی کا طریقہ',
  'Payment Method': 'ادائیگی کا طریقہ',
  'Cash': 'نقد (Cash)',
  'Online / Bank': 'آن لائن / بینک',
  'Bank Transfer': 'بینک ٹرانسفر',
  'Udhar': 'ادھار (کھاتہ)',
  'Khata (Credit)': 'کھاتہ (ادھار)',
  'Cancel': 'منسوخ کریں',
  'Close': 'بند کریں',
  'Save': 'محفوظ کریں',
  'Save Changes': 'تبدیلیاں محفوظ کریں',
  'Update Mobile': 'موبائل اپڈیٹ کریں',
  'Save Mobile': 'موبائل محفوظ کریں',

  // Mobiles Stock & Quick Sale
  'Sell': 'فروخت کریں',
  'Sell Multiple': 'متعدد موبائل بیچیں',
  'Sell Multiple Mobiles': 'متعدد موبائل فروخت کریں',
  'Complete Sale': 'فروخت مکمل کریں',
  'Customer Name': 'کسٹمر کا نام',
  'Customer Name (Optional)': 'کسٹمر کا نام (اختیاری)',
  'Customer Phone': 'کسٹمر کا فون نمبر',
  'Customer Phone (Optional)': 'کسٹمر کا فون نمبر (اختیاری)',
  'Mobile Company': 'موبائل کمپنی',
  'Select Khata Customer': 'کھاتہ کسٹمر منتخب کریں',
  'Select Customer (Khata) *': 'کھاتہ کسٹمر منتخب کریں *',
  '-- Choose Khata Customer --': '-- کھاتہ کسٹمر منتخب کریں --',
  '-- Select Customer --': '-- کسٹمر منتخب کریں --',
  'In Stock': 'اسٹاک میں موجود',
  'Out of Stock': 'ختم ہو گیا',
  'Net Profit': 'خالص منافع',
  'Profit': 'منافع',

  // Sales Records & Bills
  'More Filters': 'مزید فلٹرز',
  'Reset': 'ری سیٹ',
  'All Payment Methods': 'ادائیگی کے تمام طریقے',
  'All Time': 'تمام وقت',
  'Today': 'آج',
  'Yesterday': 'کل (گزشتہ)',
  'This Week': 'اس ہفتے',
  'This Month': 'اس مہینے',
  'Custom Range': 'مخصوص تاریخ',
  'Sale Status': 'فروخت کی حالت',
  'Price Range (Rs.)': 'قیمت کی حد (روپے)',

  // Khata & Suppliers
  'Add Customer': 'نیا کسٹمر شامل کریں',
  'Edit Customer': 'کسٹمر میں ترمیم کریں',
  'Save Customer': 'کسٹمر محفوظ کریں',
  'Receivable': 'وصول طلب (لینے ہیں)',
  'Payable': 'واجب الادا (دینے ہیں)',
  'Receivable (Will give you)': 'وصول طلب (کسٹمر نے دینے ہیں)',
  'Payable (You owe them)': 'واجب الادا (آپ نے دینے ہیں)',
  'Total Receivable': 'کل وصول طلب رقم',
  'Total Payable': 'کل واجب الادا رقم',
  'Edit Transaction': 'ٹرانزیکشن میں ترمیم کریں',
  'Transaction Type': 'ٹرانزیکشن کی قسم',
  'Amount (Rs.)': 'رقم (روپے)',
  'Amount (PKR)': 'رقم (روپے)',
  'Notes (Optional)': 'نوٹس (اختیاری)',

  // Expenses
  'Category': 'کیٹیگری',
  'Shop Rent': 'دکان کا کرایہ',
  'Electricity Bill': 'بجلی کا بل',
  'Staff Salary': 'اسٹاف کی تنخواہ',
  'Tea & Refreshment': 'چائے اور مہمان نوازی',
  'Repair & Maintenance': 'مرمت اور دیکھ بھال',
  'Packaging & Bags': 'پیکنگ اور شاپنگ بیگز',
  'Other': 'دیگر',

  // Store Settings
  'Store Profile & Receipt Branding': 'دکان کی پروفائل اور رسید برانڈنگ',
  'Configure your store details, logo, and receipt footer': 'اپنی دکان کا نام، لوگو اور رسید کی تفصیلات ترتیب دیں',
  'Shop / Business Name': 'دکان / کاروبار کا نام',
  'Owner / Manager Name': 'مالک / مینیجر کا نام',
  'Primary Phone Number': 'بنیادی فون نمبر',
  'Secondary Phone (Optional)': 'دوسرا فون نمبر (اختیاری)',
  'Shop Tagline / Subtitle': 'دکان کی ٹیگ لائن / ذیلی عنوان',
  'Shop Address': 'دکان کا پتہ',
  'Receipt Warranty & Footer Note': 'رسید کی وارنٹی اور فوٹر نوٹ',
  'Save Store Profile': 'دکان کی پروفائل محفوظ کریں',
  'Optional POS Modules': 'اختیاری پی او ایس فیچرز',
  'Enable or disable advanced modules for your store workflow': 'اپنی دکان کی ضرورت کے مطابق اضافی فیچرز آن یا آف کریں',
  'App Language (English / اردو)': 'ایپ کی زبان (English / اردو)',
  'Switch the entire application interface between English and Urdu': 'پوری ایپ کی زبان انگلش یا اردو میں تبدیل کریں',
  '5-Digit PIN Security Lock': '5 ہندسوں کا پن سیکیورٹی لاک',
  'Sound Effects & Audio Feedback': 'ساؤنڈ ایفیکٹس اور آڈیو الرٹس',
  'Cloud & Local Data Backup': 'کلاؤڈ اور لوکل ڈیٹا بیک اپ',
  'Download Local Backup (.JSON)': 'لوکل بیک اپ ڈاؤن لوڈ کریں (.JSON)',
  'Restore from Backup File': 'بیک اپ فائل سے ڈیٹا بحال کریں',
  'Read Policies': 'پالیسیاں پڑھیں',
  'Accepted': 'منظور شدہ',
  'Authenticated Store Account': 'تصدیق شدہ دکان اکاؤنٹ',
  'Confirm Restore': 'بحالی کی تصدیق کریں',
  'Restore Shop Data': 'دکان کا ڈیٹا بحال کریں',
};

const PLACEHOLDER_URDU_MAP: Record<string, string> = {
  'e.g. Usman Afridi': 'مثلاً عثمان آفریدی',
  'name@example.com': 'name@example.com',
  'Quick search...': 'فوری تلاش کریں...',
  'Search models, company, IMEI, or seller details...': 'ماڈل، کمپنی، آئی ایم ای آئی یا بیچنے والے کا نام تلاش کریں...',
  'Search by Model name, Company, IMEI 1 / 2, Customer name, Phone, Bill #...': 'ماڈل، کمپنی، آئی ایم ای آئی، کسٹمر یا بل نمبر سے تلاش کریں...',
  'Search by Model, Brand, IMEI, Bill #, Customer name, Phone...': 'ماڈل، برانڈ، آئی ایم ای آئی، بل نمبر یا کسٹمر سے تلاش کریں...',
  'e.g. iPhone 13 Pro / Galaxy A54': 'مثلاً iPhone 13 Pro / Galaxy A54',
  'e.g. iPhone 13 / Galaxy A54': 'مثلاً iPhone 13 / Galaxy A54',
  'e.g. 8GB / 128GB': 'مثلاً 8GB / 128GB',
  'e.g. Muhammad Bilal': 'مثلاً محمد بلال',
  'e.g. 0300-1234567': 'مثلاً 0300-1234567',
  'Walk-in Customer (Optional)': 'عام کسٹمر (اختیاری)',
  'e.g. Monthly Shop Rent': 'مثلاً ماہانہ دکان کا کرایہ',
};

function translateTextToUrdu(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return raw;

  if (EXACT_URDU_MAP[trimmed]) {
    return raw.replace(trimmed, EXACT_URDU_MAP[trimmed]);
  }

  // Pattern-based dynamic strings
  if (/^Slide \d+ of \d+$/i.test(trimmed)) {
    return trimmed.replace(/Slide (\d+) of (\d+)/i, 'سلائیڈ $1 از $2');
  }
  if (/^Step \d+ of \d+$/i.test(trimmed)) {
    return trimmed.replace(/Step (\d+) of (\d+)/i, 'مرحلہ $1 از $2');
  }
  if (/^Remaining:\s*(\d+)$/i.test(trimmed)) {
    return trimmed.replace(/Remaining:\s*(\d+)/i, 'باقی اسٹاک: $1');
  }
  if (/^(\d+)\s+items$/i.test(trimmed)) {
    return trimmed.replace(/(\d+)\s+items/i, '$1 آئٹمز');
  }
  if (/^Sold\s+(.+)$/i.test(trimmed)) {
    return trimmed.replace(/^Sold\s+(.+)$/i, '$1 فروخت ہوا');
  }
  if (/^Returned\s+(.+)$/i.test(trimmed)) {
    return trimmed.replace(/^Returned\s+(.+)$/i, '$1 واپس ہوا');
  }

  return raw;
}

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<AppLanguage>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved === 'ur' ? 'ur' : 'en';
    } catch {
      return 'en';
    }
  });

  const originalTextsRef = useRef<WeakMap<Text, string>>(new WeakMap());
  const originalPlaceholdersRef = useRef<WeakMap<Element, string>>(new WeakMap());

  const setLanguage = (lang: AppLanguage) => {
    setLanguageState(lang);
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {}
  };

  const toggleLanguage = () => {
    setLanguage(language === 'en' ? 'ur' : 'en');
  };

  useEffect(() => {
    const root = document.documentElement;
    if (language === 'ur') {
      root.setAttribute('lang', 'ur');
      root.classList.add('lang-ur');
    } else {
      root.setAttribute('lang', 'en');
      root.classList.remove('lang-ur');
    }

    const applyTranslationsToDOM = () => {
      if (typeof document === 'undefined' || !document.body) return;

      // 1. Translate text nodes
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
        acceptNode: (node) => {
          const parent = node.parentElement;
          if (!parent) return NodeFilter.FILTER_REJECT;
          const tag = parent.tagName;
          if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEXTAREA') {
            return NodeFilter.FILTER_REJECT;
          }
          if (parent.closest('[data-no-translate="true"]')) {
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        },
      });

      const textNodes: Text[] = [];
      let current = walker.nextNode();
      while (current) {
        textNodes.push(current as Text);
        current = walker.nextNode();
      }

      for (const textNode of textNodes) {
        const currentVal = textNode.nodeValue || '';
        if (!currentVal.trim()) continue;

        if (language === 'ur') {
          if (!originalTextsRef.current.has(textNode)) {
            originalTextsRef.current.set(textNode, currentVal);
          }
          const baseText = originalTextsRef.current.get(textNode) || currentVal;
          const translated = translateTextToUrdu(baseText);
          if (translated !== currentVal) {
            textNode.nodeValue = translated;
          }
        } else {
          const orig = originalTextsRef.current.get(textNode);
          if (orig && orig !== currentVal) {
            textNode.nodeValue = orig;
          }
        }
      }

      // 2. Translate input placeholders
      const inputs = document.querySelectorAll('input[placeholder], textarea[placeholder]');
      inputs.forEach((el) => {
        const currentPh = el.getAttribute('placeholder') || '';
        if (!currentPh) return;

        if (language === 'ur') {
          if (!originalPlaceholdersRef.current.has(el)) {
            originalPlaceholdersRef.current.set(el, currentPh);
          }
          const basePh = originalPlaceholdersRef.current.get(el) || currentPh;
          const translatedPh = PLACEHOLDER_URDU_MAP[basePh] || EXACT_URDU_MAP[basePh] || basePh;
          if (translatedPh !== currentPh) {
            el.setAttribute('placeholder', translatedPh);
          }
        } else {
          const origPh = originalPlaceholdersRef.current.get(el);
          if (origPh && origPh !== currentPh) {
            el.setAttribute('placeholder', origPh);
          }
        }
      });
    };

    applyTranslationsToDOM();

    const observer = new MutationObserver(() => {
      applyTranslationsToDOM();
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });

    return () => {
      observer.disconnect();
    };
  }, [language]);

  return (
    <LanguageContext.Provider
      value={{
        language,
        setLanguage,
        toggleLanguage,
        isUrdu: language === 'ur',
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
};

/**
 * Clean 3D Jelly Language Toggle (English / اردو) for Login & Store Settings
 */
export const LanguageTogglePill: React.FC<{ className?: string; darkSurface?: boolean }> = ({
  className = '',
  darkSurface = false,
}) => {
  const { language, setLanguage } = useLanguage();

  return (
    <div
      data-no-translate="true"
      className={`inline-flex items-center p-1 rounded-full border select-none ${
        darkSurface
          ? 'bg-white/10 border-white/20 backdrop-blur-md'
          : 'bg-gray-100 border-gray-200/90 shadow-inner'
      } ${className}`}
    >
      <button
        type="button"
        onClick={() => setLanguage('en')}
        className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold transition-all cursor-pointer ${
          language === 'en'
            ? 'jelly-btn-primary text-white'
            : darkSurface
            ? 'text-white/75 hover:text-white'
            : 'text-gray-600 hover:text-gray-900'
        }`}
      >
        English
      </button>
      <button
        type="button"
        onClick={() => setLanguage('ur')}
        className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold transition-all cursor-pointer ${
          language === 'ur'
            ? 'jelly-btn-primary text-white'
            : darkSurface
            ? 'text-white/75 hover:text-white'
            : 'text-gray-600 hover:text-gray-900'
        }`}
      >
        اردو
      </button>
    </div>
  );
};
