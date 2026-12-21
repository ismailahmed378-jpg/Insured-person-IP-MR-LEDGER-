import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  FileDown,
  Printer,
  Save,
  Send,
  X,
} from 'lucide-react';

export type ConfirmTone = 'save' | 'export' | 'print' | 'forward' | 'danger';

export interface ConfirmDetailItem {
  label: string;
  value: string;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  details?: ConfirmDetailItem[];
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmTone;
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

const TONE_META: Record<
  ConfirmTone,
  {
    icon: React.FC<{ className?: string }>;
    iconWrap: string;
    button: string;
    defaultConfirmLabel: string;
  }
> = {
  save: {
    icon: Save,
    iconWrap: 'bg-teal-50 text-teal-700 border-teal-200',
    button: 'bg-teal-700 hover:bg-teal-800 focus-visible:ring-teal-600 text-white',
    defaultConfirmLabel: 'Confirm & Save',
  },
  export: {
    icon: FileDown,
    iconWrap: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    button:
      'bg-indigo-700 hover:bg-indigo-800 focus-visible:ring-indigo-600 text-white',
    defaultConfirmLabel: 'Confirm & Export',
  },
  print: {
    icon: Printer,
    iconWrap: 'bg-sky-50 text-sky-700 border-sky-200',
    button: 'bg-sky-700 hover:bg-sky-800 focus-visible:ring-sky-600 text-white',
    defaultConfirmLabel: 'Confirm & Print',
  },
  forward: {
    icon: Send,
    iconWrap: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    button:
      'bg-emerald-700 hover:bg-emerald-800 focus-visible:ring-emerald-600 text-white',
    defaultConfirmLabel: 'Confirm & Forward',
  },
  danger: {
    icon: AlertTriangle,
    iconWrap: 'bg-red-50 text-red-700 border-red-200',
    button: 'bg-red-700 hover:bg-red-800 focus-visible:ring-red-600 text-white',
    defaultConfirmLabel: 'Confirm & Delete',
  },
};

export const ConfirmProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [request, setRequest] = useState<ConfirmOptions | null>(null);
  const resolverRef = useRef<((value: boolean) => void) | null>(null);
  const confirmBtnRef = useRef<HTMLButtonElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  const settle = useCallback((result: boolean) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setRequest(null);
    if (resolve) resolve(result);
  }, []);

  const confirm = useCallback<ConfirmFn>((options) => {
    if (resolverRef.current) {
      resolverRef.current(false);
      resolverRef.current = null;
    }
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
      setRequest(options);
    });
  }, []);

  useEffect(() => {
    if (!request) return;
    const prevActive = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => {
      if (request.tone === 'danger') {
        cancelBtnRef.current?.focus();
      } else {
        confirmBtnRef.current?.focus();
      }
    }, 10);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        settle(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown, true);
      prevActive?.focus?.();
    };
  }, [request, settle]);

  useEffect(() => {
    return () => {
      if (resolverRef.current) {
        resolverRef.current(false);
        resolverRef.current = null;
      }
    };
  }, []);

  const tone: ConfirmTone = request?.tone || 'save';
  const meta = TONE_META[tone];
  const Icon = meta.icon;

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {request &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="no-print fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[1px]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="rx-confirm-title"
            aria-describedby="rx-confirm-message"
            onClick={() => settle(false)}
          >
            <div
              className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 pt-5 pb-4 flex items-start gap-3.5">
                <div
                  className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${meta.iconWrap}`}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h2
                      id="rx-confirm-title"
                      className="text-sm sm:text-base font-bold text-slate-900 leading-snug"
                    >
                      {request.title}
                    </h2>
                    <button
                      type="button"
                      onClick={() => settle(false)}
                      aria-label="Close confirmation dialog"
                      className="p-1 -mr-1 -mt-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <p
                    id="rx-confirm-message"
                    className="mt-1.5 text-xs sm:text-[13px] text-slate-600 leading-relaxed"
                  >
                    {request.message}
                  </p>

                  {request.details && request.details.length > 0 && (
                    <dl className="mt-3 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 space-y-1.5">
                      {request.details.map((item, idx) => (
                        <div
                          key={`${item.label}-${idx}`}
                          className="flex items-center justify-between gap-3 text-[11px]"
                        >
                          <dt className="text-slate-500 shrink-0">
                            {item.label}
                          </dt>
                          <dd className="font-mono font-semibold text-slate-900 text-right truncate">
                            {item.value}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>
              </div>

              <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  ref={cancelBtnRef}
                  type="button"
                  onClick={() => settle(false)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 transition-colors"
                >
                  {request.cancelLabel || 'Cancel'}
                </button>
                <button
                  ref={confirmBtnRef}
                  type="button"
                  onClick={() => settle(true)}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 transition-colors inline-flex items-center gap-1.5 ${meta.button}`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{request.confirmLabel || meta.defaultConfirmLabel}</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </ConfirmContext.Provider>
  );
};

export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmContext);
  if (!ctx) {
    throw new Error('useConfirm must be used inside ConfirmProvider');
  }
  return ctx;
}
