import { CheckCircleIcon, XCircleIcon, AlertCircleIcon, InfoIcon, XIcon } from '../icons';
import { create } from 'zustand';

export const useToastStore = create((set, get) => ({
  toasts: [],
  addToast: (toast) => {
    const id = Date.now();
    set((state) => ({
      toasts: [...state.toasts, { ...toast, id }]
    }));
    setTimeout(() => {
      get().removeToast(id);
    }, toast.duration || 4000);
  },
  removeToast: (id) => {
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id)
    }));
  }
}));

export const toast = {
  success: (message) => useToastStore.getState().addToast({ type: 'success', message }),
  error: (message) => useToastStore.getState().addToast({ type: 'error', message }),
  warning: (message) => useToastStore.getState().addToast({ type: 'warning', message }),
  info: (message) => useToastStore.getState().addToast({ type: 'info', message })
};

const icons = {
  success: CheckCircleIcon,
  error: XCircleIcon,
  warning: AlertCircleIcon,
  info: InfoIcon
};

const styles = {
  success: 'bg-emerald-50 border-emerald-200 text-emerald-800',
  error: 'bg-red-50 border-red-200 text-red-800',
  warning: 'bg-amber-50 border-amber-200 text-amber-800',
  info: 'bg-blue-50 border-blue-200 text-blue-800'
};

const iconStyles = {
  success: 'text-emerald-500',
  error: 'text-red-500',
  warning: 'text-amber-500',
  info: 'text-blue-500'
};

export function ToastContainer() {
  const { toasts, removeToast } = useToastStore();
  
  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2">
      {toasts.map((t) => {
        const Icon = icons[t.type];
        return (
          <div
            key={t.id}
            className={`toast flex items-center gap-3 px-4 py-3 rounded-lg border shadow-lg min-w-[280px] ${styles[t.type]}`}
          >
            <Icon className={`w-5 h-5 flex-shrink-0 ${iconStyles[t.type]}`} />
            <span className="font-medium text-sm flex-1 whitespace-pre-line break-words">{t.message}</span>
            <button 
              onClick={() => removeToast(t.id)} 
              className="p-1 hover:bg-black/5 rounded transition-colors"
            >
              <XIcon className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
