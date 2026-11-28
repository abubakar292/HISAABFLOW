import React, { useState, useEffect, useRef } from 'react';
import { collection, query, getDocs, addDoc, doc, updateDoc, deleteDoc, serverTimestamp, where, writeBatch, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { TrendingDown, TrendingUp, Search, Plus, ChevronRight, X, Edit2, Trash2, AlertTriangle, MessageCircle, Calendar, Clock } from 'lucide-react';
import { format, differenceInCalendarDays } from 'date-fns';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { useToast } from '../contexts/ToastContext';
import { useAuth } from '../contexts/AuthContext';
import { isDocForShop } from '../utils/multiTenantService';
import { getWhatsAppKhataUrl, getWhatsAppDueReminderUrl } from '../config/shopConfig';
import { parseDateSafe, formatDateSafe } from '../utils/dateUtils';

export default function KhataPage() {
  const { user, currentShopId, shopProfile } = useAuth();
  const [activeTab, setActiveTab] = useState<'receivable' | 'payable'>('receivable');
  const [dueFilterOnly, setDueFilterOnly] = useState(false);
  const [customers, setCustomers] = useState<any[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const { success, error } = useToast();

  // Form State for Add
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [type, setType] = useState<'receivable' | 'payable'>('receivable');
  const [notes, setNotes] = useState('');
  const [isAddingCustomer, setIsAddingCustomer] = useState(false);
  const isAddingCustomerRef = useRef(false);

  // Edit Customer State
  const [customerToEdit, setCustomerToEdit] = useState<any>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editType, setEditType] = useState<'receivable' | 'payable'>('receivable');
  const [editNotes, setEditNotes] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const isSavingEditRef = useRef(false);

  // Delete Customer State
  const [customerToDelete, setCustomerToDelete] = useState<any>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const isDeletingRef = useRef(false);

  useEffect(() => {
    if (!user || !currentShopId) {
      setCustomers([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsub = onSnapshot(
      collection(db, 'khata'),
      (custSnap) => {
        const cust: any[] = [];
        custSnap.forEach(docSnap => {
          const data = docSnap.data();
          if (isDocForShop(data, currentShopId)) {
            cust.push({ id: docSnap.id, ...data });
          }
        });
        cust.sort((a, b) => {
          const da = a.createdAt?.toMillis ? a.createdAt.toMillis() : (new Date(a.createdAt || 0).getTime());
          const db = b.createdAt?.toMillis ? b.createdAt.toMillis() : (new Date(b.createdAt || 0).getTime());
          return db - da;
        });
        setCustomers(cust);
        setLoading(false);
      },
      (err) => {
        console.warn('Khata listener error:', err);
        setLoading(false);
      }
    );

    return unsub;
  }, [user, currentShopId]);

  // Self-heal customer balances and active nextDueDate on the Khata list
  useEffect(() => {
    if (!user || !currentShopId || customers.length === 0) return;

    let cancelled = false;
    const reconcileBalances = async () => {
      try {
        const txSnap = await getDocs(collection(db, 'khataTransactions'));
        if (cancelled) return;

        const txsByKhataId = new Map<string, any[]>();
        txSnap.forEach((d) => {
          const data = d.data();
          const kId = data.khataId;
          if (!kId) return;
          if (!txsByKhataId.has(kId)) txsByKhataId.set(kId, []);
          txsByKhataId.get(kId)!.push({ id: d.id, ...data });
        });

        const batch = writeBatch(db);
        let hasChanges = false;

        for (const cust of customers) {
          const custTxs = txsByKhataId.get(cust.id) || [];
          const computedBal = custTxs.reduce((acc, tx) => {
            const amt = Number(tx.amount) || 0;
            return tx.transactionType === 'udhar' ? acc + amt : acc - amt;
          }, 0);

          // Compute active nextDueDate (auto-clear if balance <= 0)
          let computedNextDue = '';
          if (computedBal > 0) {
            const udharWithDue = custTxs
              .filter(tx => tx.transactionType === 'udhar' && tx.dueDate && String(tx.dueDate).trim().length > 0)
              .sort((a, b) => {
                const ta = parseDateSafe(a.createdAt || a.date)?.getTime() || 0;
                const tb = parseDateSafe(b.createdAt || b.date)?.getTime() || 0;
                return tb - ta;
              });
            if (udharWithDue.length > 0) {
              computedNextDue = String(udharWithDue[0].dueDate).trim();
            }
          }

          const currentBal = Number(cust.totalBalance || 0);
          const currentNextDue = String(cust.nextDueDate || '');

          if (currentBal !== computedBal || currentNextDue !== computedNextDue) {
            batch.update(doc(db, 'khata', cust.id), {
              totalBalance: computedBal,
              nextDueDate: computedNextDue,
              updatedAt: serverTimestamp(),
            });
            hasChanges = true;
          }
        }

        if (hasChanges && !cancelled) {
          await batch.commit();
        }
      } catch (err) {
        console.warn('Khata balance reconciliation notice:', err);
      }
    };

    reconcileBalances();
    return () => {
      cancelled = true;
    };
  }, [user, currentShopId, customers.length]);

  const fetchCustomers = async () => {
    if (!user || !currentShopId) return;
    setLoading(true);
    try {
      const custSnap = await getDocs(collection(db, 'khata'));
      const cust: any[] = [];
      custSnap.forEach(docSnap => {
        const data = docSnap.data();
        if (isDocForShop(data, currentShopId)) {
          cust.push({ id: docSnap.id, ...data });
        }
      });
      // Sort client-side by createdAt descending
      cust.sort((a, b) => {
        const da = a.createdAt?.toMillis ? a.createdAt.toMillis() : (new Date(a.createdAt || 0).getTime());
        const db = b.createdAt?.toMillis ? b.createdAt.toMillis() : (new Date(b.createdAt || 0).getTime());
        return db - da;
      });
      setCustomers(cust);
    } catch (e: any) {
      console.error(e);
      error(e.message || 'Error fetching customers');
    } finally {
      setLoading(false);
    }
  };

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return error('Please sign in to add customers');
    if (!name || !type || isAddingCustomerRef.current || isAddingCustomer) return;
    
    isAddingCustomerRef.current = true;
    setIsAddingCustomer(true);
    try {
      await addDoc(collection(db, 'khata'), {
        shopId: currentShopId,
        userId: user.uid,
        userEmail: (user.email || '').toLowerCase(),
        name: name.trim(),
        phone: phone.trim(),
        type,
        notes: notes.trim(),
        totalBalance: 0,
        nextDueDate: '',
        createdAt: serverTimestamp()
      });
      setShowAddCustomer(false);
      setName(''); setPhone(''); setNotes('');
      success('Customer added to Khata');
      fetchCustomers();
    } catch (err: any) {
      console.error(err);
      error(err.message || 'Error adding customer');
    } finally {
      setIsAddingCustomer(false);
      isAddingCustomerRef.current = false;
    }
  };

  const handleOpenEdit = (customer: any, e: React.MouseEvent) => {
    e.stopPropagation();
    setCustomerToEdit(customer);
    setEditName(customer.name || '');
    setEditPhone(customer.phone || '');
    setEditType(customer.type || 'receivable');
    setEditNotes(customer.notes || '');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerToEdit || !editName || isSavingEditRef.current || isSavingEdit) return;

    isSavingEditRef.current = true;
    setIsSavingEdit(true);
    try {
      const custRef = doc(db, 'khata', customerToEdit.id);
      await updateDoc(custRef, {
        name: editName.trim(),
        phone: editPhone.trim(),
        type: editType,
        notes: editNotes.trim(),
        updatedAt: serverTimestamp()
      });

      // Also update customerName across their transactions
      try {
        const txQuery = query(collection(db, 'khataTransactions'), where('khataId', '==', customerToEdit.id));
        const txSnap = await getDocs(txQuery);
        if (!txSnap.empty) {
          const batch = writeBatch(db);
          txSnap.forEach(tDoc => {
            batch.update(doc(db, 'khataTransactions', tDoc.id), { customerName: editName.trim() });
          });
          await batch.commit();
        }
      } catch (txErr) {
        console.error('Error updating customer name in transactions', txErr);
      }

      success('Customer updated successfully');
      setCustomerToEdit(null);
      fetchCustomers();
    } catch (err: any) {
      console.error(err);
      error(err.message || 'Error updating customer');
    } finally {
      setIsSavingEdit(false);
      isSavingEditRef.current = false;
    }
  };

  const handleOpenDelete = (customer: any, e: React.MouseEvent) => {
    e.stopPropagation();
    setCustomerToDelete(customer);
  };

  const handleConfirmDelete = async () => {
    if (!customerToDelete || isDeletingRef.current || isDeleting) return;
    isDeletingRef.current = true;
    setIsDeleting(true);
    try {
      // 1. Delete all transactions associated with this customer
      const txQuery = query(collection(db, 'khataTransactions'), where('khataId', '==', customerToDelete.id));
      const txSnap = await getDocs(txQuery);
      if (!txSnap.empty) {
        const batch = writeBatch(db);
        txSnap.forEach(tDoc => {
          batch.delete(doc(db, 'khataTransactions', tDoc.id));
        });
        await batch.commit();
      }

      // 2. Delete customer document
      await deleteDoc(doc(db, 'khata', customerToDelete.id));

      success(`Customer "${customerToDelete.name}" and ledger deleted`);
      setCustomerToDelete(null);
      fetchCustomers();
    } catch (err: any) {
      console.error(err);
      error(err.message || 'Error deleting customer');
    } finally {
      setIsDeleting(false);
      isDeletingRef.current = false;
    }
  };

  const todayStr = format(new Date(), 'yyyy-MM-dd');

  const dueOrOverdueReceivableCount = customers.filter(c => {
    const bal = Number(c.totalBalance) || 0;
    const due = String(c.nextDueDate || '').trim();
    return c.type === 'receivable' && bal > 0 && due.length > 0 && due <= todayStr;
  }).length;

  const filteredCustomers = customers.filter(c => {
    const matchesSearch = c.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          c.phone?.toLowerCase().includes(searchTerm.toLowerCase());
    if (c.type !== activeTab || !matchesSearch) return false;
    if (activeTab === 'receivable' && dueFilterOnly) {
      const bal = Number(c.totalBalance) || 0;
      const due = String(c.nextDueDate || '').trim();
      return bal > 0 && due.length > 0 && due <= todayStr;
    }
    return true;
  });

  const totalReceivable = customers.filter(c => c.type === 'receivable').reduce((s, c) => s + (c.totalBalance || 0), 0);
  const receivableCount = customers.filter(c => c.type === 'receivable').length;
  const totalPayable = customers.filter(c => c.type === 'payable').reduce((s, c) => s + (c.totalBalance || 0), 0);
  const payableCount = customers.filter(c => c.type === 'payable').length;

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      
      {/* TOP SUMMARY TABS */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 mb-4">
        {/* Tab 1: Receivable */}
        <button
          onClick={() => {
            setActiveTab('receivable');
          }}
          className={`p-4 sm:p-5 rounded-2xl border-2 text-left transition-all cursor-pointer ${
            activeTab === 'receivable'
              ? 'border-[#522D60] bg-[#522D60] text-white shadow-md'
              : 'border-gray-100 bg-white hover:border-[#522D60]/30 shadow-card'
          }`}
        >
          <div className="flex items-center gap-2.5 mb-2">
            <div className={`p-1.5 rounded-lg ${activeTab === 'receivable' ? 'bg-white/20' : 'bg-purple-50'}`}>
              <TrendingDown className={`w-4 h-4 ${activeTab === 'receivable' ? 'text-white' : 'text-[#522D60]'}`} />
            </div>
            <span className="font-bold text-xs sm:text-sm">Receivable</span>
          </div>
          <p className={`text-xl sm:text-2xl font-black tabular-nums ${activeTab === 'receivable' ? 'text-white' : 'text-gray-900'}`}>
            Rs. {totalReceivable.toLocaleString()}
          </p>
          <p className={`text-[11px] mt-1 font-medium ${activeTab === 'receivable' ? 'text-white/80' : 'text-gray-400'}`}>
            {receivableCount} customers owe you
          </p>
        </button>

        {/* Tab 2: Payable */}
        <button
          onClick={() => {
            setActiveTab('payable');
            setDueFilterOnly(false);
          }}
          className={`p-4 sm:p-5 rounded-2xl border-2 text-left transition-all cursor-pointer ${
            activeTab === 'payable'
              ? 'border-[#522D60] bg-[#522D60] text-white shadow-md'
              : 'border-gray-100 bg-white hover:border-[#522D60]/30 shadow-card'
          }`}
        >
          <div className="flex items-center gap-2.5 mb-2">
            <div className={`p-1.5 rounded-lg ${activeTab === 'payable' ? 'bg-white/20' : 'bg-gray-100'}`}>
              <TrendingUp className={`w-4 h-4 ${activeTab === 'payable' ? 'text-white' : 'text-gray-700'}`} />
            </div>
            <span className="font-bold text-xs sm:text-sm">Payable</span>
          </div>
          <p className={`text-xl sm:text-2xl font-black tabular-nums ${activeTab === 'payable' ? 'text-white' : 'text-gray-900'}`}>
            Rs. {totalPayable.toLocaleString()}
          </p>
          <p className={`text-[11px] mt-1 font-medium ${activeTab === 'payable' ? 'text-white/80' : 'text-gray-400'}`}>
            You owe {payableCount} suppliers
          </p>
        </button>
      </div>

      {/* SEARCH + ADD BUTTON */}
      <div className="flex flex-col sm:flex-row gap-2.5 mb-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search by customer name or phone..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-gray-200 bg-white text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-[#522D60] focus:ring-1 focus:ring-[#522D60] shadow-sm transition-all"
          />
        </div>
        <Button 
          variant="primary" 
          onClick={() => setShowAddCustomer(true)}
          className="bg-[#522D60] hover:bg-[#42244D] text-white px-4 py-2.5 text-xs sm:text-sm shrink-0"
        >
          <Plus className="w-4 h-4 mr-1.5" />
          <span>Add Account</span>
        </Button>
      </div>

      {/* QUICK DUE FILTER BAR (Receivable Tab) */}
      {activeTab === 'receivable' && (
        <div className="flex items-center justify-between gap-2 pb-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDueFilterOnly(false)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                !dueFilterOnly
                  ? 'bg-[#522D60] text-white border-[#522D60]'
                  : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
              }`}
            >
              All Customers ({receivableCount})
            </button>
            <button
              type="button"
              onClick={() => setDueFilterOnly(!dueFilterOnly)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                dueFilterOnly
                  ? 'bg-rose-600 text-white border-rose-600 shadow-2xs'
                  : dueOrOverdueReceivableCount > 0
                  ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                  : 'bg-white text-gray-500 border-gray-200 hover:bg-gray-50'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Due Today & Overdue ({dueOrOverdueReceivableCount})</span>
            </button>
          </div>
        </div>
      )}

      {/* CUSTOMER LIST */}
      <div className="space-y-2 pb-8">
        {loading ? (
          <p className="text-center text-gray-500 py-8">Loading...</p>
        ) : filteredCustomers.length === 0 ? (
          <div className="text-center text-gray-500 py-10 bg-white rounded-2xl border border-gray-100">
            <p className="text-sm font-semibold text-gray-700">
              {dueFilterOnly ? 'No customers due today or overdue.' : 'No customers found.'}
            </p>
            {dueFilterOnly && (
              <button
                type="button"
                onClick={() => setDueFilterOnly(false)}
                className="mt-2 text-xs font-bold text-[#522D60] underline cursor-pointer"
              >
                Show all customers
              </button>
            )}
          </div>
        ) : (
          filteredCustomers.map(customer => {
            const bal = Number(customer.totalBalance) || 0;
            const activeDueStr = bal > 0 && customer.nextDueDate ? String(customer.nextDueDate).trim() : '';
            const isOverdue = activeDueStr.length > 0 && activeDueStr < todayStr;
            const isDueToday = activeDueStr.length > 0 && activeDueStr === todayStr;
            const daysLate = isOverdue ? Math.max(1, differenceInCalendarDays(new Date(todayStr), new Date(activeDueStr))) : 0;
            const formattedDue = activeDueStr ? formatDateSafe(activeDueStr, 'dd MMM yyyy', activeDueStr) : '';

            const whatsappHref = customer.phone
              ? (isOverdue || isDueToday)
                ? getWhatsAppDueReminderUrl(
                    customer.phone,
                    customer.name,
                    bal,
                    formattedDue,
                    isOverdue,
                    daysLate,
                    shopProfile.shopName
                  )
                : getWhatsAppKhataUrl(customer.phone, customer.name, bal, customer.type, shopProfile.shopName)
              : '';

            return (
              <motion.div
                key={customer.id}
                whileHover={{ x: 2 }}
                onClick={() => navigate(`/khata/${customer.id}`)}
                className={`bg-white rounded-2xl p-3.5 sm:p-4 shadow-card cursor-pointer hover:shadow-card-hover transition-all border flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-4 group ${
                  isOverdue
                    ? 'border-rose-200 hover:border-rose-300'
                    : isDueToday
                    ? 'border-amber-200 hover:border-amber-300'
                    : 'border-gray-100 hover:border-[#522D60]/20'
                }`}
              >
                {/* Row 1: Avatar + Name & Phone + Balance Amount */}
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center font-black text-sm shrink-0 shadow-2xs ${
                    isOverdue
                      ? 'bg-rose-100 text-rose-700'
                      : isDueToday
                      ? 'bg-amber-100 text-amber-800'
                      : customer.type === 'receivable'
                      ? 'bg-purple-100 text-[#522D60]'
                      : 'bg-gray-100 text-gray-700'
                  }`}>
                    {customer.name?.[0]?.toUpperCase() || 'C'}
                  </div>

                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-gray-900 text-sm sm:text-base leading-snug truncate">
                      {customer.name}
                    </p>
                    <p className="text-xs text-gray-400 font-mono truncate mt-0.5">
                      {customer.phone || 'No phone'}
                    </p>
                    {activeDueStr && (
                      <p className={`text-[11px] font-bold mt-1 flex items-center gap-1 ${
                        isOverdue
                          ? 'text-rose-600'
                          : isDueToday
                          ? 'text-amber-700'
                          : 'text-[#522D60]'
                      }`}>
                        <Calendar className="w-3 h-3 shrink-0" />
                        <span>
                          {isOverdue
                            ? `Overdue by ${daysLate}d · Promised ${formattedDue}`
                            : isDueToday
                            ? `Due Today · Promised ${formattedDue}`
                            : `Promised: ${formattedDue}`}
                        </span>
                      </p>
                    )}
                  </div>

                  <div className="text-right shrink-0 pl-1">
                    <p className={`font-black text-sm sm:text-base tracking-tight tabular-nums ${
                      isOverdue
                        ? 'text-rose-600'
                        : customer.type === 'receivable'
                        ? 'text-[#522D60]'
                        : 'text-gray-800'
                    }`}>
                      Rs. {bal.toLocaleString()}
                    </p>
                    <p className="text-[11px] font-medium text-gray-400 leading-none mt-0.5">
                      {customer.type === 'receivable' ? 'will give you' : 'you owe'}
                    </p>
                  </div>
                </div>

                {/* Row 2 (Mobile) / Right Side (Desktop): Action Buttons */}
                <div className="flex items-center justify-between sm:justify-end gap-1.5 pt-2 sm:pt-0 border-t border-gray-100/70 sm:border-0 shrink-0">
                  {customer.phone ? (
                    <a
                      href={whatsappHref}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      title={(isOverdue || isDueToday) ? 'Send Due Collection Reminder on WhatsApp' : 'Send WhatsApp Reminder'}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-xl border transition-colors shadow-2xs active:scale-95 ${
                        isOverdue || isDueToday
                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600'
                          : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                      }`}
                    >
                      <MessageCircle className={`w-3.5 h-3.5 ${isOverdue || isDueToday ? 'text-white' : 'text-emerald-600 fill-emerald-500/20'}`} />
                      <span>{isOverdue || isDueToday ? 'Remind Wasooli' : 'WhatsApp'}</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenEdit(customer, e);
                      }}
                      title="Phone number missing — Click to add phone for WhatsApp"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-50 hover:bg-emerald-50 text-slate-500 hover:text-emerald-700 text-xs font-medium rounded-xl border border-dashed border-slate-300 transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>+ Add Phone</span>
                    </button>
                  )}

                  <div className="flex items-center gap-0.5 ml-auto sm:ml-0">
                    <button
                      type="button"
                      title="Edit Customer"
                      onClick={(e) => handleOpenEdit(customer, e)}
                      className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors cursor-pointer"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      title="Delete Customer"
                      onClick={(e) => handleOpenDelete(customer, e)}
                      className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    <ChevronRight className="w-4 h-4 text-gray-300 ml-0.5 hidden sm:block" />
                  </div>
                </div>
              </motion.div>
            );
          })
        )}
      </div>

      {/* ADD CUSTOMER MODAL */}
      <AnimatePresence>
        {showAddCustomer && (
          <>
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/40 z-40 backdrop-blur-sm"
              onClick={() => setShowAddCustomer(false)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="fixed inset-0 sm:inset-auto sm:left-1/2 sm:top-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 z-50 w-full sm:max-w-md bg-white sm:rounded-2xl shadow-2xl flex flex-col"
            >
              <div className="flex items-center justify-between p-4 border-b border-gray-100">
                <h3 className="text-lg font-bold">Add Customer</h3>
                <button onClick={() => setShowAddCustomer(false)}><X className="w-5 h-5 text-gray-500" /></button>
              </div>
              <div className="p-6">
                <form onSubmit={handleAddCustomer} className="space-y-4">
                  <Input label="Name" required value={name} onChange={e => setName(e.target.value)} />
                  <Input label="Phone" value={phone} onChange={e => setPhone(e.target.value)} />
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1 ml-1">Type</label>
                    <select
                      value={type}
                      onChange={e => setType(e.target.value as any)}
                      className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 outline-none focus:border-forest"
                    >
                      <option value="receivable">Receivable (Will give you)</option>
                      <option value="payable">Payable (You owe them)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1 ml-1">Notes (Optional)</label>
                    <textarea
                      value={notes}
                      onChange={e => setNotes(e.target.value)}
                      rows={2}
                      className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 outline-none focus:border-forest resize-none"
                    />
                  </div>
                  <Button type="submit" className="w-full" isLoading={isAddingCustomer} disabled={isAddingCustomer}>Save Customer</Button>
                </form>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* EDIT CUSTOMER MODAL */}
      <Modal isOpen={!!customerToEdit} onClose={() => setCustomerToEdit(null)} title="Edit Customer" size="md">
        {customerToEdit && (
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <Input label="Customer Name" required value={editName} onChange={e => setEditName(e.target.value)} />
            <Input label="Phone Number" value={editPhone} onChange={e => setEditPhone(e.target.value)} />
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1 ml-1">Type</label>
              <select
                value={editType}
                onChange={e => setEditType(e.target.value as any)}
                className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 outline-none focus:border-forest"
              >
                <option value="receivable">Receivable (Will give you)</option>
                <option value="payable">Payable (You owe them)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1 ml-1">Notes (Optional)</label>
              <textarea
                value={editNotes}
                onChange={e => setEditNotes(e.target.value)}
                rows={2}
                className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 outline-none focus:border-forest resize-none"
              />
            </div>
            <div className="flex gap-3 pt-2">
              <Button type="button" variant="secondary" className="flex-1" disabled={isSavingEdit} onClick={() => setCustomerToEdit(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" className="flex-1" isLoading={isSavingEdit} disabled={isSavingEdit}>
                Save Changes
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* DELETE CUSTOMER CONFIRMATION MODAL */}
      <Modal isOpen={!!customerToDelete} onClose={() => setCustomerToDelete(null)} title="Delete Customer" size="sm">
        {customerToDelete && (
          <div className="space-y-4 text-center">
            <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <h4 className="font-bold text-gray-900 text-base">Delete {customerToDelete.name}?</h4>
              <p className="text-xs text-gray-500 mt-1">
                This will delete the customer and all associated Khata ledger transactions. Current balance: <span className="font-semibold text-gray-800">Rs. {(customerToDelete.totalBalance || 0).toLocaleString()}</span>. This action cannot be undone.
              </p>
            </div>
            <div className="flex gap-3 pt-2">
              <Button type="button" variant="secondary" className="flex-1" onClick={() => setCustomerToDelete(null)} disabled={isDeleting}>
                Cancel
              </Button>
              <Button type="button" variant="danger" className="flex-1" onClick={handleConfirmDelete} isLoading={isDeleting} disabled={isDeleting}>
                Delete
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

