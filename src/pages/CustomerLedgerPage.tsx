import React, { useState, useEffect, useRef } from 'react';
import {
  collection,
  query,
  getDocs,
  addDoc,
  doc,
  getDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  where,
  writeBatch,
  onSnapshot,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useParams, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  MessageCircle,
  ArrowUpRight,
  ArrowDownLeft,
  BookOpen,
  X,
  Edit2,
  Trash2,
  AlertTriangle,
  BarChart3,
  Clock,
  CheckCircle2,
  Phone,
  Calendar,
} from 'lucide-react';
import {
  format,
  startOfWeek,
  startOfMonth,
  endOfMonth,
  subMonths,
  addDays,
  addMonths,
  differenceInCalendarDays,
} from 'date-fns';
import { parseDateSafe, formatDateSafe } from '../utils/dateUtils';
import { Input } from '../components/ui/Input';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { useToast } from '../contexts/ToastContext';
import { useAuth } from '../contexts/AuthContext';
import { isDocForShop } from '../utils/multiTenantService';
import {
  getWhatsAppKhataUrl,
  getWhatsAppTransactionUrl,
  getWhatsAppDueReminderUrl,
  convertShopNameToUrdu,
  convertTextToUrdu,
} from '../config/shopConfig';

const getTxDayStr = (tx: any): string => {
  const raw = tx.dateStr || tx.saleDate;
  if (raw && typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) {
    return raw.trim();
  }
  const d = parseDateSafe(tx.date || tx.createdAt) || new Date();
  return format(d, 'yyyy-MM-dd');
};

const getTxCreatedMs = (tx: any): number => {
  const c = parseDateSafe(tx.createdAt);
  if (c) return c.getTime();
  const d = parseDateSafe(tx.date);
  return d ? d.getTime() : 0;
};

/**
 * Computes the customer's active Promise / Due Date from their Udhar transactions.
 * Smart Auto-Settlement Rule: If finalTotalBalance <= 0, the customer owes nothing,
 * so any past promise date is automatically settled ('').
 */
const computeActiveNextDueDate = (txList: any[], finalTotalBalance: number): string => {
  if (finalTotalBalance <= 0 || !txList || txList.length === 0) {
    return '';
  }
  const chronological = [...txList].sort((a, b) => {
    const dayA = getTxDayStr(a);
    const dayB = getTxDayStr(b);
    if (dayA !== dayB) return dayA.localeCompare(dayB);
    return getTxCreatedMs(a) - getTxCreatedMs(b);
  });

  let latestPromisedDueDate = '';
  for (const tx of chronological) {
    if (
      tx.transactionType === 'udhar' &&
      tx.dueDate &&
      typeof tx.dueDate === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(tx.dueDate.trim())
    ) {
      latestPromisedDueDate = tx.dueDate.trim();
    }
  }
  return latestPromisedDueDate;
};

export default function CustomerLedgerPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, currentShopId, shopProfile } = useAuth();
  const [customer, setCustomer] = useState<any>(null);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const { success, error } = useToast();
  const healingRef = useRef(false);

  // Reports Modal State
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [reportStartDate, setReportStartDate] = useState(
    format(startOfMonth(new Date()), 'yyyy-MM-dd')
  );
  const [reportEndDate, setReportEndDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [reportHasCalculated, setReportHasCalculated] = useState(false);
  const [reportPreset, setReportPreset] = useState<
    'today' | 'this_week' | 'this_month' | 'last_month' | 'all' | 'custom'
  >('this_month');

  // Quick Customer Phone Edit
  const [isEditingPhone, setIsEditingPhone] = useState(false);
  const [phoneToUpdate, setPhoneToUpdate] = useState('');
  const [isSavingPhone, setIsSavingPhone] = useState(false);
  const isSavingPhoneRef = useRef(false);

  // Modal State for New Transaction
  const [txModalType, setTxModalType] = useState<'udhar' | 'wasooli' | null>(null);
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [dueDate, setDueDate] = useState('');
  const [isAddingTx, setIsAddingTx] = useState(false);
  const isAddingTxRef = useRef(false);

  // Edit Transaction State
  const [txToEdit, setTxToEdit] = useState<any>(null);
  const [editTxType, setEditTxType] = useState<'udhar' | 'wasooli'>('udhar');
  const [editTxAmount, setEditTxAmount] = useState('');
  const [editTxDescription, setEditTxDescription] = useState('');
  const [editTxDate, setEditTxDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [editTxDueDate, setEditTxDueDate] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const isSavingEditRef = useRef(false);

  // Delete Transaction State
  const [txToDelete, setTxToDelete] = useState<any>(null);
  const [isDeletingTx, setIsDeletingTx] = useState(false);
  const isDeletingTxRef = useRef(false);

  useEffect(() => {
    if (!id || !user || !currentShopId) return;

    const unsubCustomer = onSnapshot(
      doc(db, 'khata', id),
      (snap) => {
        if (snap.exists()) {
          const custData = snap.data();
          if (isDocForShop(custData, currentShopId)) {
            setCustomer({ id: snap.id, ...custData });
          }
        }
        setLoading(false);
      },
      () => setLoading(false)
    );

    const txQuery = query(collection(db, 'khataTransactions'), where('khataId', '==', id));
    const unsubTxs = onSnapshot(
      txQuery,
      (txSnap) => {
        const txs: any[] = [];
        txSnap.forEach((d) => {
          const data = d.data();
          const rawDate = data.dateStr || data.saleDate;
          let parsedDate = rawDate ? parseDateSafe(rawDate) : parseDateSafe(data.date);
          if (
            !rawDate &&
            parsedDate &&
            parsedDate.getUTCHours() === 0 &&
            parsedDate.getUTCMinutes() === 0 &&
            parsedDate.getUTCSeconds() === 0 &&
            parsedDate.getUTCMilliseconds() === 0
          ) {
            parsedDate = new Date(
              parsedDate.getUTCFullYear(),
              parsedDate.getUTCMonth(),
              parsedDate.getUTCDate(),
              12,
              0,
              0
            );
          }
          const createdDate = parseDateSafe(data.createdAt) || parsedDate || new Date();
          const finalDate = parsedDate || createdDate;
          const canonicalDateStr =
            rawDate && typeof rawDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawDate.trim())
              ? rawDate.trim()
              : format(finalDate, 'yyyy-MM-dd');

          txs.push({
            id: d.id,
            ...data,
            date: finalDate,
            dateStr: canonicalDateStr,
            saleDate: canonicalDateStr,
            createdAt: createdDate,
          });
        });

        // Sort newest first by calendar day, then by exact createdAt timestamp (so 4:45 PM is ALWAYS above 4:37 PM)
        txs.sort((a, b) => {
          const dayA = getTxDayStr(a);
          const dayB = getTxDayStr(b);
          if (dayA !== dayB) return dayB.localeCompare(dayA);
          return getTxCreatedMs(b) - getTxCreatedMs(a);
        });

        setTransactions(txs);
        setLoading(false);
      },
      () => setLoading(false)
    );

    return () => {
      unsubCustomer();
      unsubTxs();
    };
  }, [id, user, currentShopId]);

  // Self-heal & recalculate chronological running balances and totalBalance
  // (Ensures if all transactions are deleted, totalBalance becomes 0 automatically)
  useEffect(() => {
    if (!id || !user || !currentShopId || !customer || loading || healingRef.current) return;

    const healLedgerBalances = async () => {
      try {
        healingRef.current = true;
        const chronological = [...transactions].sort((a, b) => {
          const dayA = getTxDayStr(a);
          const dayB = getTxDayStr(b);
          if (dayA !== dayB) return dayA.localeCompare(dayB);
          return getTxCreatedMs(a) - getTxCreatedMs(b);
        });

        let running = 0;
        const batch = writeBatch(db);
        let hasChanges = false;

        for (const tx of chronological) {
          const amt = Number(tx.amount) || 0;
          if (tx.transactionType === 'udhar') {
            running += amt;
          } else {
            running -= amt;
          }
          if (Number(tx.runningBalance) !== running) {
            batch.update(doc(db, 'khataTransactions', tx.id), {
              runningBalance: running,
            });
            hasChanges = true;
          }
        }

        const expectedNextDue = computeActiveNextDueDate(chronological, running);
        if (
          Number(customer.totalBalance || 0) !== running ||
          (customer.nextDueDate || '') !== expectedNextDue
        ) {
          batch.update(doc(db, 'khata', id), {
            totalBalance: running,
            nextDueDate: expectedNextDue,
            updatedAt: serverTimestamp(),
          });
          hasChanges = true;
        }

        if (hasChanges) {
          await batch.commit();
        }
      } catch (err) {
        console.warn('Customer ledger balance sync notice:', err);
      } finally {
        healingRef.current = false;
      }
    };

    healLedgerBalances();
  }, [id, user, currentShopId, customer, transactions, loading]);

  const recalculateAndSyncLedger = async (updatedList: any[]) => {
    if (!id) return;
    const chronological = [...updatedList].sort((a, b) => {
      const dayA = getTxDayStr(a);
      const dayB = getTxDayStr(b);
      if (dayA !== dayB) return dayA.localeCompare(dayB);
      return getTxCreatedMs(a) - getTxCreatedMs(b);
    });

    let running = 0;
    const batch = writeBatch(db);

    const withBalances = chronological.map((tx) => {
      const amt = Number(tx.amount) || 0;
      if (tx.transactionType === 'udhar') {
        running += amt;
      } else {
        running -= amt;
      }
      batch.update(doc(db, 'khataTransactions', tx.id), {
        runningBalance: running,
      });
      return {
        ...tx,
        runningBalance: running,
      };
    });

    const nextDueDate = computeActiveNextDueDate(withBalances, running);

    batch.update(doc(db, 'khata', id), {
      totalBalance: running,
      nextDueDate,
      updatedAt: serverTimestamp(),
    });

    // Instant 0ms local state update so UI reflects edit/delete immediately
    const newestFirst = [...withBalances].sort((a, b) => {
      const dayA = getTxDayStr(a);
      const dayB = getTxDayStr(b);
      if (dayA !== dayB) return dayB.localeCompare(dayA);
      return getTxCreatedMs(b) - getTxCreatedMs(a);
    });
    setTransactions(newestFirst);
    setCustomer((prev: any) =>
      prev ? { ...prev, totalBalance: running, nextDueDate } : prev
    );

    await batch.commit();
  };

  const applyQuickDueDatePreset = (
    preset: 'tomorrow' | '3d' | '7d' | '15d' | '1m' | 'clear',
    setter: (val: string) => void
  ) => {
    const now = new Date();
    if (preset === 'clear') {
      setter('');
    } else if (preset === 'tomorrow') {
      setter(format(addDays(now, 1), 'yyyy-MM-dd'));
    } else if (preset === '3d') {
      setter(format(addDays(now, 3), 'yyyy-MM-dd'));
    } else if (preset === '7d') {
      setter(format(addDays(now, 7), 'yyyy-MM-dd'));
    } else if (preset === '15d') {
      setter(format(addDays(now, 15), 'yyyy-MM-dd'));
    } else if (preset === '1m') {
      setter(format(addMonths(now, 1), 'yyyy-MM-dd'));
    }
  };

  const handleTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return error('Please sign in to record transactions');
    if (!id || !amount || !txModalType || !customer || isAddingTxRef.current || isAddingTx) return;

    const amt = Number(amount);
    if (isNaN(amt) || amt <= 0) return error('Please enter a valid amount');

    isAddingTxRef.current = true;
    setIsAddingTx(true);
    try {
      const now = new Date();
      const safeTxDate = parseDateSafe(date) || now;
      // Preserve actual current time of day so same-day entries sort accurately by time
      safeTxDate.setHours(
        now.getHours(),
        now.getMinutes(),
        now.getSeconds(),
        now.getMilliseconds()
      );
      const canonicalDateStr = format(safeTxDate, 'yyyy-MM-dd');
      const cleanDueDate = txModalType === 'udhar' ? dueDate.trim() : '';

      const docRef = doc(collection(db, 'khataTransactions'));
      const newTxObj = {
        id: docRef.id,
        shopId: currentShopId,
        userId: user.uid,
        userEmail: (user.email || '').toLowerCase(),
        khataId: id,
        customerName: customer.name,
        transactionType: txModalType,
        amount: amt,
        description: description.trim(),
        runningBalance: 0,
        date: safeTxDate,
        dateStr: canonicalDateStr,
        saleDate: canonicalDateStr,
        dueDate: cleanDueDate,
        createdAt: now,
      };

      const nextList = [...transactions, newTxObj];
      const chronological = [...nextList].sort((a, b) => {
        const dayA = getTxDayStr(a);
        const dayB = getTxDayStr(b);
        if (dayA !== dayB) return dayA.localeCompare(dayB);
        return getTxCreatedMs(a) - getTxCreatedMs(b);
      });

      let running = 0;
      const batch = writeBatch(db);

      const withBalances = chronological.map((tx) => {
        const txAmt = Number(tx.amount) || 0;
        if (tx.transactionType === 'udhar') {
          running += txAmt;
        } else {
          running -= txAmt;
        }
        if (tx.id === docRef.id) {
          batch.set(docRef, {
            ...newTxObj,
            runningBalance: running,
            createdAt: serverTimestamp(),
          });
        } else if (Number(tx.runningBalance) !== running) {
          batch.update(doc(db, 'khataTransactions', tx.id), {
            runningBalance: running,
          });
        }
        return {
          ...tx,
          runningBalance: running,
        };
      });

      const nextDueDate = computeActiveNextDueDate(withBalances, running);

      batch.update(doc(db, 'khata', id), {
        totalBalance: running,
        nextDueDate,
        updatedAt: serverTimestamp(),
      });

      // Instant 0ms local state update so UI reflects new transaction immediately
      const newestFirst = [...withBalances].sort((a, b) => {
        const dayA = getTxDayStr(a);
        const dayB = getTxDayStr(b);
        if (dayA !== dayB) return dayB.localeCompare(dayA);
        return getTxCreatedMs(b) - getTxCreatedMs(a);
      });
      setTransactions(newestFirst);
      setCustomer((prev: any) =>
        prev ? { ...prev, totalBalance: running, nextDueDate } : prev
      );

      await batch.commit();

      setTxModalType(null);
      setAmount('');
      setDescription('');
      setDate(format(new Date(), 'yyyy-MM-dd'));
      setDueDate('');
      success('Transaction recorded');
    } catch (err: any) {
      console.error(err);
      error(err.message || 'Error saving transaction');
    } finally {
      setIsAddingTx(false);
      isAddingTxRef.current = false;
    }
  };

  // Open Edit Modal for a Transaction
  const handleOpenEditTx = (tx: any) => {
    setTxToEdit(tx);
    setEditTxType(tx.transactionType);
    setEditTxAmount(String(tx.amount || ''));
    setEditTxDescription(tx.description || '');
    setEditTxDate(getTxDayStr(tx));
    setEditTxDueDate(tx.dueDate || '');
  };

  // Save Edited Transaction & Recalculate All Running Balances
  const handleSaveEditTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !customer || !txToEdit || !editTxAmount || isSavingEditRef.current || isSavingEdit)
      return;

    const newAmount = Number(editTxAmount);
    if (isNaN(newAmount) || newAmount <= 0) return error('Please enter a valid amount');

    isSavingEditRef.current = true;
    setIsSavingEdit(true);
    try {
      const safeEditDate = parseDateSafe(editTxDate) || new Date();
      const canonicalStr = format(safeEditDate, 'yyyy-MM-dd');
      const cleanEditDueDate = editTxType === 'udhar' ? editTxDueDate.trim() : '';

      const txRef = doc(db, 'khataTransactions', txToEdit.id);
      await updateDoc(txRef, {
        transactionType: editTxType,
        amount: newAmount,
        description: editTxDescription.trim(),
        date: safeEditDate,
        dateStr: canonicalStr,
        saleDate: canonicalStr,
        dueDate: cleanEditDueDate,
        updatedAt: serverTimestamp(),
      });

      const updatedList = transactions.map((t) =>
        t.id === txToEdit.id
          ? {
              ...t,
              transactionType: editTxType,
              amount: newAmount,
              description: editTxDescription.trim(),
              date: safeEditDate,
              dateStr: canonicalStr,
              saleDate: canonicalStr,
              dueDate: cleanEditDueDate,
            }
          : t
      );

      await recalculateAndSyncLedger(updatedList);
      success('Transaction updated successfully');
      setTxToEdit(null);
    } catch (err: any) {
      console.error(err);
      error(err.message || 'Error updating transaction');
    } finally {
      setIsSavingEdit(false);
      isSavingEditRef.current = false;
    }
  };

  // Open Delete Confirmation for a Transaction
  const handleOpenDeleteTx = (tx: any) => {
    setTxToDelete(tx);
  };

  // Delete Transaction & Recalculate Balance from Remaining Transactions (0 if empty)
  const handleConfirmDeleteTx = async () => {
    if (!id || !customer || !txToDelete || isDeletingTxRef.current || isDeletingTx) return;

    isDeletingTxRef.current = true;
    setIsDeletingTx(true);
    try {
      await deleteDoc(doc(db, 'khataTransactions', txToDelete.id));
      const remaining = transactions.filter((t) => t.id !== txToDelete.id);
      await recalculateAndSyncLedger(remaining);

      success('Transaction deleted');
      setTxToDelete(null);
    } catch (err: any) {
      console.error(err);
      error(err.message || 'Error deleting transaction');
    } finally {
      setIsDeletingTx(false);
      isDeletingTxRef.current = false;
    }
  };

  const handleSavePhone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !customer || isSavingPhoneRef.current || isSavingPhone) return;
    isSavingPhoneRef.current = true;
    setIsSavingPhone(true);
    try {
      await updateDoc(doc(db, 'khata', id), {
        phone: phoneToUpdate.trim(),
        updatedAt: serverTimestamp(),
      });
      setCustomer({ ...customer, phone: phoneToUpdate.trim() });
      success('Customer phone updated successfully');
      setIsEditingPhone(false);
    } catch (err: any) {
      error(err.message || 'Error updating phone');
    } finally {
      setIsSavingPhone(false);
      isSavingPhoneRef.current = false;
    }
  };

  // Apply quick period preset inside the Report Modal
  const applyReportPreset = (
    preset: 'today' | 'this_week' | 'this_month' | 'last_month' | 'all'
  ) => {
    const n = new Date();
    setReportPreset(preset);
    if (preset === 'today') {
      const d = format(n, 'yyyy-MM-dd');
      setReportStartDate(d);
      setReportEndDate(d);
    } else if (preset === 'this_week') {
      setReportStartDate(format(startOfWeek(n, { weekStartsOn: 1 }), 'yyyy-MM-dd'));
      setReportEndDate(format(n, 'yyyy-MM-dd'));
    } else if (preset === 'this_month') {
      setReportStartDate(format(startOfMonth(n), 'yyyy-MM-dd'));
      setReportEndDate(format(endOfMonth(n), 'yyyy-MM-dd'));
    } else if (preset === 'last_month') {
      const lm = subMonths(n, 1);
      setReportStartDate(format(startOfMonth(lm), 'yyyy-MM-dd'));
      setReportEndDate(format(endOfMonth(lm), 'yyyy-MM-dd'));
    } else if (preset === 'all') {
      setReportStartDate('');
      setReportEndDate('');
    }
    setReportHasCalculated(false);
  };

  // Calculate GIVEN and GOT for the report modal
  const reportFilteredTxs = transactions.filter((tx) => {
    const txDateStr = getTxDayStr(tx);
    if (reportStartDate && txDateStr < reportStartDate) return false;
    if (reportEndDate && txDateStr > reportEndDate) return false;
    return true;
  });

  const reportTotalGiven = reportFilteredTxs
    .filter((tx) => tx.transactionType === 'udhar')
    .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);

  const reportTotalGot = reportFilteredTxs
    .filter((tx) => tx.transactionType === 'wasooli')
    .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);

  // Compute authoritative ledger totals directly from transactions
  const totalCreditGiven = transactions
    .filter((tx) => tx.transactionType === 'udhar')
    .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);

  const totalPaymentReceived = transactions
    .filter((tx) => tx.transactionType === 'wasooli')
    .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);

  const computedTotalBalance =
    transactions.length === 0 ? 0 : totalCreditGiven - totalPaymentReceived;

  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const activeNextDueDate =
    computedTotalBalance > 0
      ? computeActiveNextDueDate(transactions, computedTotalBalance) || customer?.nextDueDate || ''
      : '';
  const isDueToday = Boolean(activeNextDueDate && activeNextDueDate === todayStr);
  const isOverdue = Boolean(activeNextDueDate && activeNextDueDate < todayStr);
  const overdueDaysCount =
    isOverdue && activeNextDueDate
      ? Math.max(
          1,
          differenceInCalendarDays(new Date(), parseDateSafe(activeNextDueDate) || new Date())
        )
      : 0;

  const filteredTransactions = transactions;

  if (loading) return <div className="p-8 text-center text-gray-500">Loading ledger...</div>;
  if (!customer) return <div className="p-8 text-center text-red-500">Customer not found</div>;

  return (
    <div className="max-w-3xl mx-auto pb-14 space-y-4">
      {/* ── TOP HEADER BAR ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 sm:p-5 rounded-2xl border border-gray-100 shadow-card">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={() => navigate(-1)}
            className="w-10 h-10 rounded-xl bg-gray-100 hover:bg-gray-200/80 text-gray-700 flex items-center justify-center transition-colors shrink-0 active:scale-95 cursor-pointer"
            aria-label="Back"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <div className="w-10 h-10 rounded-xl bg-[#FAF5FC] border border-[#522D60]/20 text-[#522D60] flex items-center justify-center font-black text-base shrink-0">
            {customer.name?.[0]?.toUpperCase() || 'C'}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h1
                className="text-base sm:text-xl font-black text-gray-900 tracking-tight truncate"
                style={{ fontFamily: 'Sora, sans-serif' }}
              >
                {customer.name}
              </h1>
              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#FAF5FC] text-[#522D60] border border-[#522D60]/20">
                {customer.type === 'receivable' ? 'Customer Khata' : 'Payable Khata'}
              </span>
            </div>

            <div className="flex items-center gap-1.5 mt-0.5">
              <Phone className="w-3 h-3 text-gray-400 shrink-0" />
              <span className="text-xs text-gray-500 font-mono truncate">
                {customer.phone || 'No phone number added'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setPhoneToUpdate(customer.phone || '');
                  setIsEditingPhone(true);
                }}
                title="Edit Phone Number"
                className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-bold text-[#522D60] hover:bg-[#FAF5FC] rounded-md transition-colors cursor-pointer"
              >
                <Edit2 className="w-3 h-3" />
                <span>Edit</span>
              </button>
            </div>
          </div>
        </div>

        {/* Header Action Group (Reports & WhatsApp) */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setIsReportModalOpen(true);
              setReportHasCalculated(false);
            }}
            className="flex-1 sm:flex-initial min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FAF5FC] hover:bg-purple-100/80 text-[#522D60] border border-[#522D60]/25 font-bold text-xs transition-all active:scale-95 cursor-pointer"
            title="Customer Ledger Report"
          >
            <BarChart3 className="w-4 h-4 text-[#522D60]" />
            <span>Statement Report</span>
          </button>

          {customer.phone ? (
            <a
              href={getWhatsAppKhataUrl(
                customer.phone,
                customer.name,
                computedTotalBalance,
                customer.type,
                shopProfile.shopName
              )}
              target="_blank"
              rel="noreferrer"
              className="flex-1 sm:flex-initial min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs transition-all active:scale-95"
            >
              <MessageCircle className="w-4 h-4 fill-white/20" />
              <span>WhatsApp Reminder</span>
            </a>
          ) : (
            <button
              type="button"
              onClick={() => {
                setPhoneToUpdate('');
                setIsEditingPhone(true);
              }}
              className="flex-1 sm:flex-initial min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-xs border border-emerald-300 transition-all cursor-pointer"
            >
              <MessageCircle className="w-4 h-4 text-emerald-600" />
              <span>+ Add WhatsApp</span>
            </button>
          )}
        </div>
      </div>

      {/* ── SUMMARY & BALANCE OVERVIEW CARD ── */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-card overflow-hidden">
        {/* Main Balance Row */}
        <div className="p-4 sm:p-5 bg-[#522D60] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-purple-200">Current Total Balance</p>
            <p
              className="text-2xl sm:text-3xl font-black mt-0.5 text-white tracking-tight tabular-nums"
              style={{ fontFamily: 'Sora, sans-serif' }}
            >
              Rs. {computedTotalBalance.toLocaleString('en-PK')}
            </p>
          </div>

          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/10 border border-white/15 backdrop-blur-xs w-fit">
            {computedTotalBalance === 0 ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
                <span className="text-xs font-bold text-white">Account Settled (Zero Balance)</span>
              </>
            ) : computedTotalBalance > 0 ? (
              <>
                <ArrowUpRight className="w-4 h-4 text-rose-300 shrink-0" />
                <span className="text-xs font-bold text-white">
                  {customer.type === 'receivable'
                    ? 'Customer Owes You (Receivable)'
                    : 'You Owe Customer (Payable)'}
                </span>
              </>
            ) : (
              <>
                <ArrowDownLeft className="w-4 h-4 text-emerald-300 shrink-0" />
                <span className="text-xs font-bold text-white">Advance / Overpaid Balance</span>
              </>
            )}
          </div>
        </div>

        {/* Active Promise / Due Date Banner (Only shown when balance > 0 and a Promise Due Date is set) */}
        {computedTotalBalance > 0 && activeNextDueDate && (
          <div
            className={`px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs ${
              isOverdue
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : isDueToday
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : 'bg-[#FAF5FC] border-purple-100 text-[#522D60]'
            }`}
          >
            <div className="flex items-center gap-2 font-bold">
              <Calendar className="w-4 h-4 shrink-0" />
              <span>
                {isOverdue
                  ? `Payment Overdue by ${overdueDaysCount} ${
                      overdueDaysCount === 1 ? 'day' : 'days'
                    } · Promised: ${formatDateSafe(activeNextDueDate, 'dd MMM yyyy')}`
                  : isDueToday
                  ? `Payment Due Today · Promised: ${formatDateSafe(
                      activeNextDueDate,
                      'dd MMM yyyy'
                    )}`
                  : `Promised Collection Date: ${formatDateSafe(
                      activeNextDueDate,
                      'dd MMM yyyy'
                    )}`}
              </span>
            </div>

            {customer.phone && (
              <a
                href={getWhatsAppDueReminderUrl(
                  customer.phone,
                  customer.name,
                  computedTotalBalance,
                  formatDateSafe(activeNextDueDate, 'dd MMM yyyy'),
                  isOverdue,
                  overdueDaysCount,
                  shopProfile?.shopName
                )}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] transition-colors shadow-2xs"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>Send Due Reminder</span>
              </a>
            )}
          </div>
        )}

        {/* Sub-metrics Row: Total Credit Given vs Total Payment Received */}
        <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-gray-100 bg-white">
          <div className="p-3.5 sm:p-4 flex items-center justify-between gap-3 min-w-0">
            <div className="min-w-0 flex-1">
              <span className="text-[11px] font-semibold text-gray-500 block">
                Total Credit Given (Udhar)
              </span>
              <span
                className="text-base sm:text-lg font-black text-rose-600 tabular-nums block mt-0.5 break-words"
                style={{ fontFamily: 'Sora, sans-serif' }}
              >
                + Rs. {totalCreditGiven.toLocaleString('en-PK')}
              </span>
            </div>
            <div className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 border border-rose-200/70 flex items-center justify-center shrink-0">
              <ArrowUpRight className="w-4 h-4 stroke-[2.5]" />
            </div>
          </div>

          <div className="p-3.5 sm:p-4 flex items-center justify-between gap-3 min-w-0">
            <div className="min-w-0 flex-1">
              <span className="text-[11px] font-semibold text-gray-500 block">
                Total Received (Wasooli)
              </span>
              <span
                className="text-base sm:text-lg font-black text-emerald-700 tabular-nums block mt-0.5 break-words"
                style={{ fontFamily: 'Sora, sans-serif' }}
              >
                - Rs. {totalPaymentReceived.toLocaleString('en-PK')}
              </span>
            </div>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200/70 flex items-center justify-center shrink-0">
              <ArrowDownLeft className="w-4 h-4 stroke-[2.5]" />
            </div>
          </div>
        </div>
      </div>

      {/* ── QUICK RECORD ACTION BUTTONS ── */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => {
            setDueDate('');
            setTxModalType('udhar');
          }}
          className="min-h-[46px] py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm transition-all active:scale-98 cursor-pointer"
        >
          <ArrowUpRight className="w-4 h-4 shrink-0 stroke-[2.5]" />
          <span>Give Credit (Udhar)</span>
        </button>

        <button
          type="button"
          onClick={() => setTxModalType('wasooli')}
          className="min-h-[46px] py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm transition-all active:scale-98 cursor-pointer"
        >
          <ArrowDownLeft className="w-4 h-4 shrink-0 stroke-[2.5]" />
          <span>Receive Payment (Wasooli)</span>
        </button>
      </div>

      {/* ── TRANSACTION HISTORY LEDGER ── */}
      <div className="bg-white rounded-2xl shadow-card overflow-hidden border border-gray-100">
        <div className="px-4 sm:px-5 py-3.5 border-b border-gray-100 flex items-center justify-between gap-2 bg-gray-50/60">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#522D60]" />
            <h3 className="font-extrabold text-sm sm:text-base text-gray-900">
              Ledger Entries
            </h3>
          </div>
          <span className="text-xs font-bold text-[#522D60] bg-[#FAF5FC] border border-[#522D60]/20 px-2.5 py-1 rounded-lg tabular-nums">
            {filteredTransactions.length}{' '}
            {filteredTransactions.length === 1 ? 'Entry' : 'Entries'}
          </span>
        </div>

        {filteredTransactions.length === 0 ? (
          <div className="p-10 text-center text-gray-400">
            <BookOpen className="w-10 h-10 mx-auto mb-2.5 opacity-30 text-[#522D60]" />
            <p className="text-sm font-bold text-gray-600">No ledger transactions yet</p>
            <p className="text-xs text-gray-400 mt-1">
              Use Give Credit or Receive Payment above to add an entry.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {filteredTransactions.map((tx, index) => {
              const isUdhar = tx.transactionType === 'udhar';
              return (
                <motion.div
                  key={tx.id}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(index * 0.02, 0.25) }}
                  className="p-4 sm:p-5 hover:bg-purple-50/15 transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    {/* Left: Indicator Icon + Type Badge + Timestamp + Description */}
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                          isUdhar
                            ? 'bg-rose-50 text-rose-600 border border-rose-200'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        }`}
                      >
                        {isUdhar ? (
                          <ArrowUpRight className="w-5 h-5 stroke-[2.5]" />
                        ) : (
                          <ArrowDownLeft className="w-5 h-5 stroke-[2.5]" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-extrabold ${
                              isUdhar
                                ? 'bg-rose-50 text-rose-700 border border-rose-200/80'
                                : 'bg-emerald-50 text-emerald-800 border border-emerald-200/80'
                            }`}
                          >
                            {isUdhar ? 'Credit Given (Udhar)' : 'Payment Received (Wasooli)'}
                          </span>

                          <span className="inline-flex items-center gap-1 text-xs text-gray-500 font-medium tabular-nums">
                            <Clock className="w-3 h-3 text-gray-400 shrink-0" />
                            <span>{formatDateSafe(tx.date, 'dd MMM yyyy')}</span>
                            <span>•</span>
                            <span className="font-semibold text-gray-700">
                              {formatDateSafe(tx.createdAt, 'hh:mm a')}
                            </span>
                          </span>
                        </div>

                        {isUdhar && tx.dueDate && (
                          <div className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold tabular-nums">
                            <Calendar className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                            {computedTotalBalance <= 0 ? (
                              <span className="text-gray-500">
                                Promised: {formatDateSafe(tx.dueDate, 'dd MMM yyyy')} · Settled
                              </span>
                            ) : tx.dueDate < todayStr ? (
                              <span className="text-rose-600 font-bold">
                                Promised: {formatDateSafe(tx.dueDate, 'dd MMM yyyy')} · Overdue
                              </span>
                            ) : tx.dueDate === todayStr ? (
                              <span className="text-amber-700 font-bold">
                                Promised: {formatDateSafe(tx.dueDate, 'dd MMM yyyy')} · Due Today
                              </span>
                            ) : (
                              <span className="text-[#522D60]">
                                Promised: {formatDateSafe(tx.dueDate, 'dd MMM yyyy')}
                              </span>
                            )}
                          </div>
                        )}

                        {tx.description && (
                          <p className="mt-2 px-3 py-2 rounded-xl bg-gray-50 border border-gray-200/70 text-xs text-gray-800 font-medium break-words">
                            {tx.description}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Right: Amount & Running Balance */}
                    <div className="text-right shrink-0">
                      <p
                        className={`text-base sm:text-lg font-black tracking-tight tabular-nums ${
                          isUdhar ? 'text-rose-600' : 'text-emerald-700'
                        }`}
                        style={{ fontFamily: 'Sora, sans-serif' }}
                      >
                        {isUdhar ? '+' : '-'} Rs. {(Number(tx.amount) || 0).toLocaleString('en-PK')}
                      </p>
                      <span className="inline-block mt-1 px-2 py-0.5 rounded-md bg-gray-100 text-[11px] font-semibold text-gray-600 tabular-nums">
                        Bal:{' '}
                        <strong className="text-gray-900">
                          Rs. {(Number(tx.runningBalance) || 0).toLocaleString('en-PK')}
                        </strong>
                      </span>
                    </div>
                  </div>

                  {/* Bottom Action Row */}
                  <div className="mt-3 pt-2.5 border-t border-gray-100 flex items-center justify-between gap-2 flex-wrap">
                    {customer.phone ? (
                      <a
                        href={getWhatsAppTransactionUrl(
                          customer.phone,
                          customer.name,
                          tx.transactionType,
                          tx.amount,
                          tx.description,
                          tx.runningBalance,
                          formatDateSafe(tx.date, 'dd MMM yyyy'),
                          shopProfile.shopName,
                          tx.dueDate ? formatDateSafe(tx.dueDate, 'dd MMM yyyy') : undefined
                        )}
                        target="_blank"
                        rel="noreferrer"
                        title="Send WhatsApp receipt for this transaction"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-xs transition-colors"
                      >
                        <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                        <span>WhatsApp Receipt</span>
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setPhoneToUpdate('');
                          setIsEditingPhone(true);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-gray-50 hover:bg-emerald-50 text-gray-600 hover:text-emerald-700 text-xs font-semibold border border-dashed border-gray-300 transition-colors cursor-pointer"
                      >
                        <MessageCircle className="w-3.5 h-3.5 text-gray-400" />
                        <span>+ Add Phone for WhatsApp</span>
                      </button>
                    )}

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        title="Edit Transaction"
                        onClick={() => handleOpenEditTx(tx)}
                        className="px-2.5 py-1.5 rounded-lg text-gray-600 hover:text-[#522D60] hover:bg-[#FAF5FC] border border-transparent hover:border-[#522D60]/20 text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        title="Delete Transaction"
                        onClick={() => handleOpenDeleteTx(tx)}
                        className="px-2.5 py-1.5 rounded-lg text-gray-600 hover:text-rose-700 hover:bg-rose-50 border border-transparent hover:border-rose-200 text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>

      {/* NEW TRANSACTION MODAL */}
      <AnimatePresence>
        {txModalType && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/40 z-40 backdrop-blur-sm"
              onClick={() => setTxModalType(null)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="fixed inset-0 sm:inset-auto sm:left-1/2 sm:top-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 z-50 w-full sm:max-w-md bg-white sm:rounded-2xl shadow-2xl flex flex-col max-h-[92vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between p-4 border-b border-gray-100">
                <h3 className="text-lg font-bold text-gray-900">
                  {txModalType === 'udhar' ? 'Record Credit Given' : 'Record Payment Received'}
                </h3>
                <button onClick={() => setTxModalType(null)} className="cursor-pointer">
                  <X className="w-5 h-5 text-gray-500" />
                </button>
              </div>
              <div className="p-6">
                <form onSubmit={handleTransaction} className="space-y-4">
                  <Input
                    label="Amount (Rs.)"
                    type="number"
                    required
                    min="1"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                  <Input
                    label="Date"
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />

                  {/* Optional Promise / Due Date with Quick Presets (Only for Udhar) */}
                  {txModalType === 'udhar' && (
                    <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-gray-700 flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-[#522D60]" />
                          <span>Promise / Due Date (Optional)</span>
                        </label>
                        {dueDate && (
                          <button
                            type="button"
                            onClick={() => setDueDate('')}
                            className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                          >
                            Clear
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-5 gap-1.5">
                        {[
                          { id: 'tomorrow', label: 'Tomorrow' },
                          { id: '3d', label: '+3 Days' },
                          { id: '7d', label: '+7 Days' },
                          { id: '15d', label: '+15 Days' },
                          { id: '1m', label: '+1 Month' },
                        ].map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => applyQuickDueDatePreset(p.id as any, setDueDate)}
                            className="py-1.5 px-1 rounded-lg text-[11px] font-bold bg-white hover:bg-[#FAF5FC] text-gray-700 hover:text-[#522D60] border border-gray-200 hover:border-[#522D60]/30 transition-colors cursor-pointer"
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>

                      <input
                        type="date"
                        value={dueDate}
                        onChange={(e) => setDueDate(e.target.value)}
                        className="w-full h-[40px] rounded-xl border border-gray-200 bg-white px-3 text-xs font-medium text-gray-900 outline-none focus:border-[#522D60]"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1 ml-1">
                      Description (Optional)
                    </label>
                    <textarea
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      rows={2}
                      placeholder={
                        txModalType === 'udhar'
                          ? 'e.g. Mobile balance / credit note'
                          : 'e.g. Cash / Easypaisa payment received'
                      }
                      className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm outline-none focus:border-[#522D60] resize-none"
                    />
                  </div>
                  <Button
                    type="submit"
                    className="w-full"
                    variant={txModalType === 'udhar' ? 'danger' : 'primary'}
                    isLoading={isAddingTx}
                    disabled={isAddingTx}
                  >
                    Save Transaction
                  </Button>
                </form>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* EDIT TRANSACTION MODAL */}
      <Modal
        isOpen={!!txToEdit}
        onClose={() => setTxToEdit(null)}
        title="Edit Transaction"
        size="md"
      >
        {txToEdit && (
          <form onSubmit={handleSaveEditTx} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1 ml-1">
                Transaction Type
              </label>
              <select
                value={editTxType}
                onChange={(e) => setEditTxType(e.target.value as any)}
                className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm outline-none focus:border-[#522D60]"
              >
                <option value="udhar">Credit Given (Debit / Customer owes you)</option>
                <option value="wasooli">Payment Received (Credit / From customer)</option>
              </select>
            </div>
            <Input
              label="Amount (Rs.)"
              type="number"
              required
              min="1"
              value={editTxAmount}
              onChange={(e) => setEditTxAmount(e.target.value)}
            />
            <Input
              label="Date"
              type="date"
              required
              value={editTxDate}
              onChange={(e) => setEditTxDate(e.target.value)}
            />

            {editTxType === 'udhar' && (
              <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-gray-700 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#522D60]" />
                    <span>Promise / Due Date (Optional)</span>
                  </label>
                  {editTxDueDate && (
                    <button
                      type="button"
                      onClick={() => setEditTxDueDate('')}
                      className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-5 gap-1.5">
                  {[
                    { id: 'tomorrow', label: 'Tomorrow' },
                    { id: '3d', label: '+3 Days' },
                    { id: '7d', label: '+7 Days' },
                    { id: '15d', label: '+15 Days' },
                    { id: '1m', label: '+1 Month' },
                  ].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyQuickDueDatePreset(p.id as any, setEditTxDueDate)}
                      className="py-1.5 px-1 rounded-lg text-[11px] font-bold bg-white hover:bg-[#FAF5FC] text-gray-700 hover:text-[#522D60] border border-gray-200 hover:border-[#522D60]/30 transition-colors cursor-pointer"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <input
                  type="date"
                  value={editTxDueDate}
                  onChange={(e) => setEditTxDueDate(e.target.value)}
                  className="w-full h-[40px] rounded-xl border border-gray-200 bg-white px-3 text-xs font-medium text-gray-900 outline-none focus:border-[#522D60]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1 ml-1">
                Description (Optional)
              </label>
              <textarea
                value={editTxDescription}
                onChange={(e) => setEditTxDescription(e.target.value)}
                rows={2}
                className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm outline-none focus:border-[#522D60] resize-none"
              />
            </div>
            <div className="flex gap-3 pt-2">
              <Button
                type="button"
                variant="secondary"
                className="flex-1"
                disabled={isSavingEdit}
                onClick={() => setTxToEdit(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                className="flex-1"
                isLoading={isSavingEdit}
                disabled={isSavingEdit}
              >
                Save Changes
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* DELETE TRANSACTION CONFIRMATION MODAL */}
      <Modal
        isOpen={!!txToDelete}
        onClose={() => setTxToDelete(null)}
        title="Delete Transaction"
        size="sm"
      >
        {txToDelete && (
          <div className="space-y-4 text-center">
            <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <h4 className="font-bold text-gray-900 text-base">Delete this transaction?</h4>
              <p className="text-xs text-gray-500 mt-1">
                Are you sure you want to delete the{' '}
                <span className="font-semibold text-gray-800">
                  {txToDelete.transactionType === 'udhar' ? 'Credit Given' : 'Payment Received'}
                </span>{' '}
                transaction of{' '}
                <span className="font-bold text-gray-900">
                  Rs. {Number(txToDelete.amount || 0).toLocaleString('en-PK')}
                </span>
                ? The customer balance will automatically recalculate.
              </p>
            </div>
            <div className="flex gap-3 pt-2">
              <Button
                type="button"
                variant="secondary"
                className="flex-1"
                onClick={() => setTxToDelete(null)}
                disabled={isDeletingTx}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                className="flex-1"
                onClick={handleConfirmDeleteTx}
                isLoading={isDeletingTx}
                disabled={isDeletingTx}
              >
                Delete
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* EDIT CUSTOMER PHONE MODAL */}
      <Modal
        isOpen={isEditingPhone}
        onClose={() => setIsEditingPhone(false)}
        title="Customer WhatsApp Number"
        size="sm"
      >
        <form onSubmit={handleSavePhone} className="space-y-4">
          <div className="text-center pb-1">
            <div className="w-11 h-11 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-2">
              <MessageCircle className="w-6 h-6 fill-emerald-500/20" />
            </div>
            <p className="text-xs text-slate-500">
              Enter phone number for <strong className="text-slate-800">{customer?.name}</strong> to
              enable 1-Click WhatsApp reminders and receipts.
            </p>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Mobile / WhatsApp Number *
            </label>
            <Input
              type="text"
              placeholder="03001234567 or 923001234567"
              value={phoneToUpdate}
              onChange={(e) => setPhoneToUpdate(e.target.value)}
              required
              autoFocus
            />
          </div>
          <div className="flex gap-3 pt-2">
            <Button
              type="button"
              variant="secondary"
              className="flex-1"
              onClick={() => setIsEditingPhone(false)}
              disabled={isSavingPhone}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              className="flex-1"
              isLoading={isSavingPhone}
              disabled={isSavingPhone}
            >
              Save Number
            </Button>
          </div>
        </form>
      </Modal>

      {/* ── CUSTOMER LEDGER DATE RANGE REPORT MODAL ── */}
      <Modal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
        title="Customer Ledger Report"
        size="md"
      >
        <div className="space-y-4">
          <div className="flex items-center gap-3 p-3 bg-purple-50/80 border border-purple-100 rounded-xl">
            <div className="w-10 h-10 rounded-xl bg-[#522D60] text-white flex items-center justify-center font-bold text-base shrink-0 shadow-xs">
              {customer?.name?.slice(0, 1)?.toUpperCase() || 'C'}
            </div>
            <div className="min-w-0 flex-1">
              <h4 className="font-extrabold text-sm text-gray-900 break-words">{customer?.name}</h4>
              <p className="text-xs text-purple-900/80 font-medium break-words">
                Current Total Balance:{' '}
                <span className="font-bold tabular-nums">
                  Rs. {computedTotalBalance.toLocaleString('en-PK')}
                </span>
              </p>
            </div>
          </div>

          {/* Quick Preset Buttons */}
          <div>
            <label className="block text-[11px] font-bold text-gray-500 mb-1.5">
              Select Quick Period
            </label>
            <div className="grid grid-cols-5 gap-1">
              {[
                { id: 'today', label: 'Today' },
                { id: 'this_week', label: 'Week' },
                { id: 'this_month', label: 'Month' },
                { id: 'last_month', label: 'Last M' },
                { id: 'all', label: 'All' },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyReportPreset(p.id as any)}
                  className={`py-1.5 px-1.5 rounded-lg text-xs font-bold transition-all border text-center cursor-pointer ${
                    reportPreset === p.id
                      ? 'bg-[#522D60] text-white border-[#522D60] shadow-xs'
                      : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Date Range Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Starting Date *
              </label>
              <input
                type="date"
                value={reportStartDate}
                onChange={(e) => {
                  setReportStartDate(e.target.value);
                  setReportPreset('custom');
                  setReportHasCalculated(false);
                }}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-medium text-gray-900 focus:outline-none focus:border-[#522D60] focus:ring-2 focus:ring-[#522D60]/20"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Ending Date *
              </label>
              <input
                type="date"
                value={reportEndDate}
                onChange={(e) => {
                  setReportEndDate(e.target.value);
                  setReportPreset('custom');
                  setReportHasCalculated(false);
                }}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-medium text-gray-900 focus:outline-none focus:border-[#522D60] focus:ring-2 focus:ring-[#522D60]/20"
              />
            </div>
          </div>

          {/* "Show" Button */}
          <button
            type="button"
            onClick={() => setReportHasCalculated(true)}
            className="w-full py-2.5 px-4 bg-[#522D60] hover:bg-[#432350] text-white font-bold text-xs sm:text-sm rounded-xl transition-all shadow-md active:scale-98 flex items-center justify-center gap-2 cursor-pointer"
          >
            <BarChart3 className="w-4 h-4 text-purple-200" />
            <span>Show Report</span>
          </button>

          {/* ── THE 2 BOXES: GIVEN AND GOT ── */}
          {reportHasCalculated && (
            <div className="space-y-3 pt-2 border-t border-gray-100 animate-in fade-in duration-200">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500 font-medium">
                <span>
                  Period:{' '}
                  <strong>
                    {reportStartDate ? formatDateSafe(reportStartDate, 'dd MMM yyyy') : 'Start'}
                  </strong>{' '}
                  to{' '}
                  <strong>
                    {reportEndDate ? formatDateSafe(reportEndDate, 'dd MMM yyyy') : 'Today'}
                  </strong>
                </span>
                <span className="text-[11px] bg-purple-50 text-[#522D60] font-bold px-2.5 py-0.5 rounded-full border border-purple-100 shrink-0">
                  {reportFilteredTxs.length} Transactions
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* GIVEN BOX */}
                <div className="p-4 rounded-2xl bg-rose-50/90 border border-rose-200 text-rose-800 flex flex-col justify-between shadow-xs min-w-0">
                  <div className="min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-rose-600 block">
                        Total Credit Given (Udhar)
                      </span>
                      <span className="text-[10px] text-rose-600 bg-rose-100/80 px-2 py-0.5 rounded-md font-bold shrink-0">
                        {reportFilteredTxs.filter((t) => t.transactionType === 'udhar').length}{' '}
                        entries
                      </span>
                    </div>
                    <p
                      className="text-xl sm:text-2xl font-black text-rose-700 mt-1.5 tracking-tight tabular-nums break-words"
                      style={{ fontFamily: 'Sora, sans-serif' }}
                    >
                      Rs. {reportTotalGiven.toLocaleString('en-PK')}
                    </p>
                  </div>
                </div>

                {/* GOT BOX */}
                <div className="p-4 rounded-2xl bg-emerald-50/90 border border-emerald-200 text-emerald-800 flex flex-col justify-between shadow-xs min-w-0">
                  <div className="min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-emerald-700 block">
                        Total Received (Wasooli)
                      </span>
                      <span className="text-[10px] text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded-md font-bold shrink-0">
                        {reportFilteredTxs.filter((t) => t.transactionType === 'wasooli').length}{' '}
                        entries
                      </span>
                    </div>
                    <p
                      className="text-xl sm:text-2xl font-black text-emerald-700 mt-1.5 tracking-tight tabular-nums break-words"
                      style={{ fontFamily: 'Sora, sans-serif' }}
                    >
                      Rs. {reportTotalGot.toLocaleString('en-PK')}
                    </p>
                  </div>
                </div>
              </div>

              {/* Net Period Difference Summary */}
              <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs">
                <span className="text-gray-600 font-semibold">Net Period Change:</span>
                <span className="font-extrabold text-gray-900 tabular-nums break-words">
                  Rs. {Math.abs(reportTotalGiven - reportTotalGot).toLocaleString('en-PK')}{' '}
                  <span
                    className={
                      reportTotalGiven >= reportTotalGot
                        ? 'text-rose-600 font-bold'
                        : 'text-emerald-600 font-bold'
                    }
                  >
                    ({reportTotalGiven >= reportTotalGot ? '+ More Given' : '- More Received'})
                  </span>
                </span>
              </div>

              {/* WhatsApp Share Button if customer has phone */}
              {customer?.phone &&
                (() => {
                  const rawPhone = customer.phone.replace(/[^0-9]/g, '');
                  const formattedWaPhone = rawPhone.startsWith('0')
                    ? '92' + rawPhone.slice(1)
                    : rawPhone;
                  const urduShop = convertShopNameToUrdu(shopProfile?.shopName);
                  const urduCustomer = convertTextToUrdu(customer.name) || customer.name;
                  return (
                    <a
                      href={`https://wa.me/${formattedWaPhone}?text=${encodeURIComponent(
                        `السلام علیکم ${urduCustomer} صاحب،\n\n` +
                          `*${urduShop}* — کھاتہ سٹیٹمنٹ:\n` +
                          `📅 مدت: *${reportStartDate || 'شروع'} تا ${reportEndDate || 'آج'}*\n\n` +
                          `🔴 کل ادھار (دی گئی رقم): *Rs. ${reportTotalGiven.toLocaleString('en-PK')}*\n` +
                          `🟢 کل وصولی (ملی ہوئی رقم): *Rs. ${reportTotalGot.toLocaleString('en-PK')}*\n` +
                          `📌 موجودہ کل بقایا: *Rs. ${computedTotalBalance.toLocaleString('en-PK')}*\n\n` +
                          `شکریہ!\n*${urduShop}*`
                      )}`}
                      target="_blank"
                      rel="noreferrer"
                      className="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-xs"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Send Report on WhatsApp</span>
                    </a>
                  );
                })()}
            </div>
          )}

          <div className="pt-1 flex justify-end">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setIsReportModalOpen(false)}
            >
              Close
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
