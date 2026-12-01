import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { 
  TrendingUp, Package, DollarSign,
  Plus, BarChart3, Clock, Smartphone, ReceiptText, BookOpen, Zap, ShieldCheck, Truck,
  Calendar, MessageCircle, AlertTriangle, CheckCircle2, ArrowRight
} from 'lucide-react';
import { 
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer 
} from 'recharts';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { format, subDays, startOfDay, isSameDay, differenceInCalendarDays } from 'date-fns';
import { parseDateSafe, getDocDateString, formatDateSafe } from '../utils/dateUtils';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { isDocForShop } from '../utils/multiTenantService';
import { getWhatsAppDueReminderUrl } from '../config/shopConfig';

function AnimatedCounter({ value, prefix = '', suffix = '' }: { value: number, prefix?: string, suffix?: string }) {
  const [count, setCount] = useState(0);

  useEffect(() => {
    let startTime: number;
    const duration = 800;
    
    const step = (timestamp: number) => {
      if (!startTime) startTime = timestamp;
      const progress = Math.min((timestamp - startTime) / duration, 1);
      const easeOut = 1 - Math.pow(1 - progress, 4);
      setCount(Math.round(easeOut * value));
      if (progress < 1) {
        window.requestAnimationFrame(step);
      }
    };
    
    window.requestAnimationFrame(step);
  }, [value]);

  return <span>{prefix}{count.toLocaleString()}{suffix}</span>;
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const { user, shopProfile, currentShopId } = useAuth();
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    todayNetProfit: 0,
    totalStock: 0,
    todaySales: 0,
    totalStockValue: 0,
    totalExpenses: 0,
    todayExpenses: 0,
    totalKhataReceivable: 0,
    activeKhataCustomersCount: 0,
  });
  const [chartData, setChartData] = useState<{ name: string, profit: number }[]>([]);
  const [recentActivity, setRecentActivity] = useState<any[]>([]);
  const [dueCollections, setDueCollections] = useState<any[]>([]);

  useEffect(() => {
    setStats({
      todayNetProfit: 0,
      totalStock: 0,
      todaySales: 0,
      totalStockValue: 0,
      totalExpenses: 0,
      todayExpenses: 0,
      totalKhataReceivable: 0,
      activeKhataCustomersCount: 0,
    });
    setChartData([]);
    setRecentActivity([]);
    setDueCollections([]);

    if (!user || !currentShopId) {
      setLoading(false);
      return;
    }

    setLoading(true);

    const stockQuery = collection(db, 'mobiles');
    const salesQuery = collection(db, 'sales');
    const expensesQuery = collection(db, 'expenses');
    const khataQuery = collection(db, 'khata');
    const khataTxQuery = collection(db, 'khataTransactions');

    let currentMobiles: any[] = [];
    let currentSales: any[] = [];
    let currentExpenses: any[] = [];
    let currentKhata: any[] = [];
    let currentKhataTxs: any[] = [];
    let mobilesLoaded = false;
    let salesLoaded = false;
    let expensesLoaded = false;

    const recalculateDashboard = () => {
      const today = new Date();
      const todayStr = format(today, 'yyyy-MM-dd');
      const startOfToday = startOfDay(today);
      const sevenDaysAgo = startOfDay(subDays(today, 6));

      // Stock stats
      let totalStock = 0;
      let totalStockValue = 0;
      currentMobiles.forEach(m => {
        const q = Number(m.quantity) || 0;
        if (q > 0) {
          totalStock += q;
          totalStockValue += (Number(m.basePrice) || 0) * q;
        }
      });

      // Today's Sales and Sales Profit
      let todaySales = 0;
      let todaySalesProfit = 0;

      // 7-day profit trend buckets
      const dailyData = Array.from({ length: 7 }).map((_, i) => {
        const d = subDays(today, 6 - i);
        return {
          date: d,
          name: format(d, 'EEE'),
          profit: 0
        };
      });

      const activities: any[] = [];

      currentSales.forEach(s => {
        const docDateStr = getDocDateString(s);
        const saleDate = parseDateSafe(s.saleDate || s.date || s.createdAt) || new Date();
        const isReturned = s.status === 'returned';

        activities.push({
          id: s.id,
          type: 'sale',
          desc: isReturned ? `Returned ${s.itemName || 'Mobile'}` : `Sold ${s.itemName || 'Mobile'}`,
          amount: isReturned ? -(s.sellPrice || 0) : (s.sellPrice || 0),
          isReturned,
          date: saleDate,
          icon: Smartphone,
          color: isReturned ? 'text-rose-500' : 'text-emerald-500'
        });

        if (!isReturned) {
          const isSoldToday = s.saleDate ? s.saleDate === todayStr : (docDateStr === todayStr || saleDate >= startOfToday);
          if (isSoldToday) {
            todaySales += Number(s.sellPrice) || 0;
            todaySalesProfit += Number(s.profit) || 0;
          }

          if (saleDate >= sevenDaysAgo) {
            const dayData = dailyData.find(x => isSameDay(x.date, saleDate));
            if (dayData) {
              dayData.profit += Number(s.profit) || 0;
            }
          }
        }
      });

      // Expenses stats
      let totalExpenses = 0;
      let todayExpenses = 0;
      currentExpenses.forEach(e => {
        const amt = Number(e.amount) || 0;
        totalExpenses += amt;
        const expDate = parseDateSafe(e.date) || new Date();
        if (isSameDay(expDate, today)) {
          todayExpenses += amt;
        }
      });

      // Today Net Profit = Today Sales Profit - Today Expenses
      const todayNetProfit = todaySalesProfit - todayExpenses;

      setChartData(dailyData.map(d => ({ name: d.name, profit: d.profit })));

      activities.sort((a, b) => b.date.getTime() - a.date.getTime());
      setRecentActivity(activities.slice(0, 5));

      // Compute Today's Due & Overdue Khata Collections (Wasooli) + Total Khata Receivable
      const txsByKhata = new Map<string, any[]>();
      currentKhataTxs.forEach(tx => {
        if (!tx.khataId) return;
        if (!txsByKhata.has(tx.khataId)) txsByKhata.set(tx.khataId, []);
        txsByKhata.get(tx.khataId)!.push(tx);
      });

      const dueItems: any[] = [];
      let totalKhataReceivable = 0;
      let activeKhataCustomersCount = 0;

      currentKhata.forEach(cust => {
        if (cust.type !== 'receivable') return;
        const custTxs = txsByKhata.get(cust.id) || [];
        const hasTxLoaded = currentKhataTxs.length > 0;
        const balance = hasTxLoaded
          ? custTxs.reduce((acc, tx) => {
              const amt = Number(tx.amount) || 0;
              return tx.transactionType === 'udhar' ? acc + amt : acc - amt;
            }, 0)
          : Number(cust.totalBalance || 0);

        if (balance <= 0) return;

        totalKhataReceivable += balance;
        activeKhataCustomersCount += 1;

        // Determine active due date from customer doc or latest Udhar transaction with dueDate
        let activeDue = String(cust.nextDueDate || '').trim();
        if (!activeDue && custTxs.length > 0) {
          const udharWithDue = custTxs
            .filter(tx => tx.transactionType === 'udhar' && tx.dueDate && String(tx.dueDate).trim().length > 0)
            .sort((a, b) => {
              const ta = parseDateSafe(a.createdAt || a.date)?.getTime() || 0;
              const tb = parseDateSafe(b.createdAt || b.date)?.getTime() || 0;
              return tb - ta;
            });
          if (udharWithDue.length > 0) {
            activeDue = String(udharWithDue[0].dueDate).trim();
          }
        }

        if (!activeDue || activeDue > todayStr) return;

        const isOverdue = activeDue < todayStr;
        const daysLate = isOverdue ? Math.max(1, differenceInCalendarDays(new Date(todayStr), new Date(activeDue))) : 0;

        dueItems.push({
          id: cust.id,
          name: cust.name || 'Customer',
          phone: cust.phone || '',
          balance,
          dueDate: activeDue,
          dueDateFormatted: formatDateSafe(activeDue, 'dd MMM yyyy', activeDue),
          isOverdue,
          daysLate,
        });
      });

      setStats({
        todayNetProfit,
        totalStock,
        todaySales,
        totalStockValue,
        totalExpenses,
        todayExpenses,
        totalKhataReceivable,
        activeKhataCustomersCount,
      });

      // Sort: Overdue first (most days late, then highest balance), then Due Today (highest balance)
      dueItems.sort((a, b) => {
        if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
        if (a.isOverdue && b.isOverdue && b.daysLate !== a.daysLate) return b.daysLate - a.daysLate;
        return b.balance - a.balance;
      });

      setDueCollections(dueItems);

      if (mobilesLoaded && salesLoaded && expensesLoaded) {
        setLoading(false);
      }
    };

    const unsubStock = onSnapshot(stockQuery, (snapshot) => {
      currentMobiles = snapshot.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .filter(m => isDocForShop(m, currentShopId));
      mobilesLoaded = true;
      recalculateDashboard();
    }, (err) => {
      console.warn('Dashboard stock listener notice:', err.message);
      mobilesLoaded = true;
      setLoading(false);
    });

    const unsubSales = onSnapshot(salesQuery, (snapshot) => {
      currentSales = snapshot.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .filter(s => isDocForShop(s, currentShopId));
      salesLoaded = true;
      recalculateDashboard();
    }, (err) => {
      console.warn('Dashboard sales listener notice:', err.message);
      salesLoaded = true;
      setLoading(false);
    });

    const unsubExpenses = onSnapshot(expensesQuery, (snapshot) => {
      currentExpenses = snapshot.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .filter(e => isDocForShop(e, currentShopId));
      expensesLoaded = true;
      recalculateDashboard();
    }, (err) => {
      console.warn('Dashboard expenses listener notice:', err.message);
      expensesLoaded = true;
    });

    const unsubKhata = onSnapshot(khataQuery, (snapshot) => {
      currentKhata = snapshot.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .filter(k => isDocForShop(k, currentShopId));
      recalculateDashboard();
    }, (err) => {
      console.warn('Dashboard khata listener notice:', err.message);
    });

    const unsubKhataTx = onSnapshot(khataTxQuery, (snapshot) => {
      currentKhataTxs = snapshot.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .filter(t => isDocForShop(t, currentShopId));
      recalculateDashboard();
    }, (err) => {
      console.warn('Dashboard khataTx listener notice:', err.message);
    });

    return () => {
      unsubStock();
      unsubSales();
      unsubExpenses();
      unsubKhata();
      unsubKhataTx();
    };
  }, [user, currentShopId]);

  const formatTimeAgo = (date: Date) => {
    const diff = Math.floor((new Date().getTime() - date.getTime()) / 60000);
    if (diff < 60) return `${diff}m ago`;
    const hours = Math.floor(diff / 60);
    if (hours < 24) return `${hours}h ago`;
    return `${Math.floor(hours / 24)}d ago`;
  };

  const hasChartData = chartData.some(d => d.profit !== 0);
  const overdueCount = dueCollections.filter(c => c.isOverdue).length;
  const dueTodayCount = dueCollections.filter(c => !c.isOverdue).length;
  const totalDueWasooliAmount = dueCollections.reduce((sum, c) => sum + c.balance, 0);

  return (
    <div className="space-y-6 pb-20">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-gray-900 tracking-tight">Overview</h1>
          <p className="text-xs text-gray-400 mt-0.5">
            {shopProfile?.shopName ? `${shopProfile.shopName} — ` : ''}Real-time business performance.
          </p>
        </div>

        {/* Quick Launch Shortcuts */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => navigate('/quick-sale')}
            className="jelly-btn-secondary flex items-center gap-1.5 px-4 py-2 text-xs font-extrabold transition-all active:scale-95 cursor-pointer"
          >
            <Zap className="w-3.5 h-3.5 text-[#522D60] fill-current relative z-10" />
            <span className="relative z-10">Quick Sale</span>
          </button>
          <button
            onClick={() => navigate('/purchase-mobile')}
            className="jelly-btn-primary flex items-center gap-1.5 px-4 py-2 text-xs font-extrabold transition-all active:scale-95 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 relative z-10" />
            <span className="relative z-10">Add Stock</span>
          </button>
        </div>
      </div>

      {/* STATS CARDS (6-Card Responsive Grid: 2 cols mobile, 3 cols tablet/desktop) */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
        {[
          { 
            label: "Today's Net Profit", 
            value: stats.todayNetProfit, 
            prefix: 'Rs. ', 
            icon: TrendingUp, 
            color: 'bg-[#522D60]',
            note: 'Sales Profit − Expenses',
            path: '/mobile-sales',
          },
          { 
            label: "Today's Gross Sales", 
            value: stats.todaySales, 
            prefix: 'Rs. ', 
            icon: DollarSign, 
            color: 'bg-emerald-600',
            note: 'Cash & Credit',
            path: '/mobile-sales',
          },
          { 
            label: 'Total Stock Available', 
            value: stats.totalStock, 
            icon: Package, 
            color: 'bg-[#522D60]',
            note: 'Units in Shop',
            path: '/mobiles-stock',
          },
          { 
            label: 'Inventory Valuation', 
            value: stats.totalStockValue, 
            prefix: 'Rs. ', 
            icon: BarChart3, 
            color: 'bg-gray-800',
            note: 'Cost value of stock',
            path: '/inventory-valuation',
          },
          {
            label: 'Total Khata Receivable',
            value: stats.totalKhataReceivable,
            prefix: 'Rs. ',
            icon: BookOpen,
            color: 'bg-amber-600',
            note: 'Market Credit (Udhar)',
            path: '/khata',
          },
          {
            label: "Today's Shop Expenses",
            value: stats.todayExpenses,
            prefix: 'Rs. ',
            icon: ReceiptText,
            color: 'bg-rose-600',
            note: 'Daily Shop Costs',
            path: '/expenses',
          },
        ].map((stat, i) => (
          <motion.div
            key={i}
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.06, duration: 0.3 }}
            onClick={() => navigate(stat.path)}
            className="bg-white rounded-2xl p-4 sm:p-5 shadow-card border border-gray-100 hover:border-[#522D60]/30 hover:shadow-md transition-all relative overflow-hidden cursor-pointer group"
          >
            <div className="flex justify-between items-start mb-3">
              <div className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-white ${stat.color} shadow-xs group-hover:scale-105 transition-transform`}>
                <stat.icon className="w-5 h-5" />
              </div>
              <ArrowRight className="w-4 h-4 text-gray-300 group-hover:text-[#522D60] group-hover:translate-x-0.5 transition-all" />
            </div>
            
            <div>
              <h3 className="text-gray-400 text-xs font-semibold">{stat.label}</h3>
              <p className="text-lg sm:text-xl font-black text-gray-900 mt-0.5 tabular-nums">
                <AnimatedCounter value={stat.value} prefix={stat.prefix} />
              </p>
              {stat.note && (
                <p className="text-[10px] text-gray-400 mt-1 font-medium">{stat.note}</p>
              )}
            </div>
          </motion.div>
        ))}
      </div>

      {/* TODAY'S DUE COLLECTIONS (WASOOLI) ALERT SECTION */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className={`rounded-2xl p-4 sm:p-5 shadow-card border ${
          overdueCount > 0
            ? 'bg-white border-rose-200'
            : dueTodayCount > 0
            ? 'bg-white border-amber-200'
            : 'bg-white border-gray-100'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-gray-100">
          <div className="flex items-start sm:items-center gap-3">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              overdueCount > 0
                ? 'bg-rose-100 text-rose-600'
                : dueTodayCount > 0
                ? 'bg-amber-100 text-amber-700'
                : 'bg-emerald-50 text-emerald-600'
            }`}>
              {dueCollections.length > 0 ? (
                <AlertTriangle className="w-5 h-5" />
              ) : (
                <CheckCircle2 className="w-5 h-5" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-black text-gray-900">
                  Today's Due Collections (Wasooli)
                </h2>
                {dueCollections.length > 0 && (
                  <span className="text-xs font-bold text-gray-500">
                    ({dueTodayCount} Due Today · {overdueCount} Overdue)
                  </span>
                )}
              </div>
              <p className="text-xs text-gray-500 mt-0.5">
                {dueCollections.length > 0
                  ? 'Customers whose promised credit (Udhar) payment date is today or overdue.'
                  : 'All promised customer credit collections are up to date for today.'}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-3">
            {dueCollections.length > 0 && (
              <div className="text-left sm:text-right">
                <p className="text-[11px] font-medium text-gray-400">Total Due Wasooli</p>
                <p className="text-base sm:text-lg font-black text-rose-600 tabular-nums">
                  Rs. {totalDueWasooliAmount.toLocaleString()}
                </p>
              </div>
            )}
            <button
              type="button"
              onClick={() => navigate('/khata')}
              className="jelly-btn-secondary inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-extrabold transition-all cursor-pointer shrink-0"
            >
              <span className="relative z-10">Open Khata</span>
              <ArrowRight className="w-3.5 h-3.5 relative z-10" />
            </button>
          </div>
        </div>

        {dueCollections.length === 0 ? (
          <div className="pt-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-gray-500">
            <span>Tip: Set a Promise / Due Date when giving Udhar in Customer Khata to get automatic collection reminders here.</span>
          </div>
        ) : (
          <div className="divide-y divide-gray-100 mt-2 max-h-[340px] overflow-y-auto">
            {dueCollections.map((item) => (
              <div
                key={item.id}
                onClick={() => navigate(`/khata/${item.id}`)}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-gray-50/70 px-2 -mx-2 rounded-xl transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between sm:justify-start gap-3 min-w-0 flex-1">
                  <div className={`w-9 h-9 rounded-full flex items-center justify-center font-black text-xs shrink-0 ${
                    item.isOverdue ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800'
                  }`}>
                    {item.name?.[0]?.toUpperCase() || 'C'}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-bold text-sm text-gray-900 truncate">{item.name}</p>
                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                        item.isOverdue
                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}>
                        {item.isOverdue ? `Overdue by ${item.daysLate}d` : 'Due Today'}
                      </span>
                    </div>
                    <p className="text-xs text-gray-500 flex items-center gap-2 mt-0.5 flex-wrap">
                      <span className="font-mono">{item.phone || 'No phone'}</span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1 font-medium text-gray-600">
                        <Calendar className="w-3 h-3 text-gray-400" />
                        Promised: {item.dueDateFormatted}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 pt-1 sm:pt-0">
                  <div className="text-left sm:text-right">
                    <p className="text-sm sm:text-base font-black text-gray-900 tabular-nums">
                      Rs. {item.balance.toLocaleString()}
                    </p>
                    <p className="text-[10px] font-medium text-gray-400">Receivable</p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {item.phone ? (
                      <a
                        href={getWhatsAppDueReminderUrl(
                          item.phone,
                          item.name,
                          item.balance,
                          item.dueDateFormatted,
                          item.isOverdue,
                          item.daysLate,
                          shopProfile?.shopName
                        )}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs transition-colors active:scale-95"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>Send Reminder</span>
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate(`/khata/${item.id}`);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-gray-100 hover:bg-gray-200 text-gray-700 transition-colors cursor-pointer"
                      >
                        <span>View Ledger</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </motion.div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* CHART */}
        <motion.div 
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.3 }}
          className="lg:col-span-2 bg-white rounded-2xl p-5 shadow-card border border-gray-100"
        >
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-sm font-bold text-gray-900">7-Day Profit Trend</h2>
          </div>
          
          <div className="h-[220px] sm:h-[260px] w-full flex items-center justify-center relative">
            {!hasChartData && !loading ? (
              <div className="text-center text-gray-400 flex flex-col items-center">
                <BarChart3 className="w-10 h-10 mb-2 opacity-20" />
                <p className="text-xs">No sales recorded this week</p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorProfit" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#522D60" stopOpacity={0.35}/>
                      <stop offset="95%" stopColor="#522D60" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F1F5" />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 11 }} dy={8} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 11 }} tickFormatter={(val) => `Rs.${val/1000}k`} />
                  <Tooltip 
                    contentStyle={{ backgroundColor: '#23122A', borderRadius: '12px', border: 'none', color: 'white' }}
                    itemStyle={{ color: '#E7D1F4' }}
                    formatter={(value: number) => [`Rs. ${value.toLocaleString()}`, 'Profit']}
                  />
                  <Area type="monotone" dataKey="profit" stroke="#522D60" strokeWidth={2.5} fillOpacity={1} fill="url(#colorProfit)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </motion.div>

        {/* ACTIVITY FEED */}
        <motion.div
          initial={{ opacity: 0, x: 15 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.3 }}
          className="bg-white rounded-2xl p-5 shadow-card border border-gray-100 flex flex-col"
        >
          <h2 className="text-sm font-bold text-gray-900 mb-4">Recent Activity</h2>
          
          <div className="flex-1 space-y-4">
            {recentActivity.length === 0 && !loading ? (
              <p className="text-xs text-gray-400 text-center py-8">No recent transactions.</p>
            ) : (
              recentActivity.map((activity) => (
                <div 
                  key={activity.id}
                  className="flex items-start gap-3"
                >
                  <div className={`w-8 h-8 rounded-lg bg-gray-50 flex items-center justify-center shrink-0 border border-gray-100 ${activity.color}`}>
                    <activity.icon className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-gray-900 truncate">{activity.desc}</p>
                    <p className="text-[10px] text-gray-400 flex items-center gap-1">
                      <Clock className="w-3 h-3" /> {formatTimeAgo(activity.date)}
                    </p>
                  </div>
                  <div className={`text-xs font-black whitespace-nowrap ${activity.amount >= 0 ? 'text-emerald-600' : 'text-gray-900'}`}>
                    {activity.amount >= 0 ? '+' : ''}Rs. {Math.abs(activity.amount).toLocaleString()}
                  </div>
                </div>
              ))
            )}
          </div>

          <button 
            onClick={() => navigate('/mobile-sales')} 
            className="w-full mt-4 py-2 text-xs font-bold text-[#522D60] bg-[#FAF5FC] hover:bg-[#F3E8FA] rounded-xl transition-colors cursor-pointer"
          >
            View All Sales
          </button>
        </motion.div>
      </div>

      {/* QUICK SHORTCUT ACTIONS */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Purchase Mobile', icon: Plus, color: 'bg-[#522D60]', path: '/purchase-mobile' },
          { label: 'Stock & Sell', icon: Smartphone, color: 'bg-[#42244D]', path: '/mobiles-stock' },
          { label: 'Shop Expenses', icon: ReceiptText, color: 'bg-rose-600', path: '/expenses' },
          { label: 'Customer Khata', icon: BookOpen, color: 'bg-gray-800', path: '/khata' },
          ...(shopProfile?.enableImeiCheck
            ? [{ label: 'IMEI & Warranty Check', icon: ShieldCheck, color: 'bg-[#522D60]', path: '/imei-checker' }]
            : []),
          ...(shopProfile?.enableSupplierKhata
            ? [{ label: 'Supplier Khata', icon: Truck, color: 'bg-slate-800', path: '/suppliers' }]
            : []),
        ].map((action, i) => (
          <div
            key={i}
            onClick={() => navigate(action.path)}
            className={`cursor-pointer rounded-2xl p-3.5 ${action.color} shadow-sm hover:shadow-md transition-all flex items-center gap-3 text-white active:scale-98`}
          >
            <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
              <action.icon className="w-4 h-4" />
            </div>
            <span className="font-bold text-xs truncate">{action.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
