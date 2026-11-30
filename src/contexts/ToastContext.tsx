import { createContext, useContext, useState, useCallback, ReactNode } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Check, AlertTriangle, Info, XCircle, X } from 'lucide-react';
import { playSuccessSound, playErrorSound } from '../utils/soundEffects';

type ToastType = 'success' | 'error' | 'warning' | 'info';

interface Toast {
  id: string;
  message: string;
  type: ToastType;
}

interface ToastContextType {
  toast: (message: string, type?: ToastType) => void;
  success: (message: string) => void;
  error: (message: string) => void;
  addToast: (arg1: string, arg2?: string) => void;
}

const ToastContext = createContext<ToastContextType | null>(null);

const TOAST_STYLES: Record<
  ToastType,
  {
    container: string;
    iconWrap: string;
    icon: ReactNode;
  }
> = {
  success: {
    container: 'bg-[#181020] text-white border-[#352044]',
    iconWrap: 'bg-emerald-500 text-white',
    icon: <Check className="w-3.5 h-3.5 stroke-[3]" />,
  },
  error: {
    container: 'bg-rose-600 text-white border-rose-700',
    iconWrap: 'bg-white/20 text-white',
    icon: <XCircle className="w-4 h-4 stroke-[2.5]" />,
  },
  warning: {
    container: 'bg-amber-600 text-white border-amber-700',
    iconWrap: 'bg-white/20 text-white',
    icon: <AlertTriangle className="w-3.5 h-3.5 stroke-[2.5]" />,
  },
  info: {
    container: 'bg-[#522D60] text-white border-[#3E2149]',
    iconWrap: 'bg-white/20 text-white',
    icon: <Info className="w-3.5 h-3.5 stroke-[2.5]" />,
  },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    (message: string, type: ToastType = 'info') => {
      const id = Math.random().toString(36).substring(2, 9);
      setToasts((prev) => [...prev.slice(-2), { id, message, type }]);

      if (type === 'success') {
        playSuccessSound();
      } else if (type === 'error' || type === 'warning') {
        playErrorSound();
      }

      setTimeout(() => {
        removeToast(id);
      }, 3200);
    },
    [removeToast]
  );

  const success = useCallback((msg: string) => toast(msg, 'success'), [toast]);
  const error = useCallback((msg: string) => toast(msg, 'error'), [toast]);

  const addToast = useCallback(
    (arg1: string, arg2?: string) => {
      if (arg2) {
        const validTypes: ToastType[] = ['success', 'error', 'warning', 'info'];
        if (validTypes.includes(arg1 as ToastType)) {
          toast(arg2, arg1 as ToastType);
        } else if (validTypes.includes(arg2 as ToastType)) {
          toast(arg1, arg2 as ToastType);
        } else {
          toast(arg2, 'info');
        }
      } else {
        toast(arg1, 'info');
      }
    },
    [toast]
  );

  return (
    <ToastContext.Provider value={{ toast, success, error, addToast }}>
      {children}
      <div className="fixed top-4 inset-x-4 sm:inset-x-auto sm:right-5 z-[9999] flex flex-col items-center sm:items-end gap-2 pointer-events-none">
        <AnimatePresence mode="popLayout">
          {toasts.map((t) => {
            const style = TOAST_STYLES[t.type];
            return (
              <motion.div
                key={t.id}
                layout
                initial={{ opacity: 0, y: -16, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -10, scale: 0.95, transition: { duration: 0.16 } }}
                transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                className={`pointer-events-auto flex items-center gap-3 px-4 py-3 rounded-2xl border shadow-[0_12px_30px_-4px_rgba(20,13,25,0.35)] w-full max-w-sm ${style.container}`}
              >
                <div
                  className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${style.iconWrap}`}
                >
                  {style.icon}
                </div>

                <div className="flex-1 text-xs sm:text-sm font-bold leading-snug">
                  {t.message}
                </div>

                <button
                  type="button"
                  onClick={() => removeToast(t.id)}
                  aria-label="Dismiss notification"
                  className="w-6 h-6 rounded-lg flex items-center justify-center text-white/65 hover:text-white hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
};
