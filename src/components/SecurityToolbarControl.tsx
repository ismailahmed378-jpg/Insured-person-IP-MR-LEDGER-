import React, { useEffect, useRef, useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { IdleLockMinutes, useSecurity } from '../contexts/SecurityContext';

export const SecurityToolbarControl: React.FC = () => {
  const {
    idleMinutes,
    privacyBlur,
    setIdleMinutes,
    setPrivacyBlur,
    lockNow,
  } = useSecurity();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        title="Security & Privacy Controls"
        aria-label="Security & Privacy Controls"
        className="px-2 py-1.5 lg:px-2.5 lg:py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
      >
        <ShieldCheck className="w-3.5 h-3.5 text-teal-700 shrink-0" />
        <span className="hidden md:inline">Security</span>
      </button>

      {open && (
        <div className="fixed inset-x-3 top-24 lg:absolute lg:inset-auto lg:right-0 lg:mt-2 lg:w-72 bg-white border border-slate-200 rounded-xl shadow-xl p-4 z-50 space-y-3.5 text-xs">
          <div className="pb-2.5 border-b border-slate-100">
            <p className="font-semibold text-slate-900">
              Security &amp; Privacy Shield
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Works on desktop web and installed mobile/desktop app.
            </p>
          </div>

          <div>
            <label
              htmlFor="security-idle-select"
              className="block font-medium text-slate-700 mb-1"
            >
              Auto-Lock When Idle
            </label>
            <select
              id="security-idle-select"
              value={idleMinutes}
              onChange={(e) =>
                setIdleMinutes(Number(e.target.value) as IdleLockMinutes)
              }
              className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-teal-700"
            >
              <option value={5}>After 5 minutes</option>
              <option value={15}>After 15 minutes (Recommended)</option>
              <option value={30}>After 30 minutes</option>
              <option value={0}>Off</option>
            </select>
          </div>

          <label className="flex items-start gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={privacyBlur}
              onChange={(e) => setPrivacyBlur(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
            />
            <span>
              <span className="block font-medium text-slate-800">
                App-Switch Privacy Blur
              </span>
              <span className="block text-[11px] text-slate-500">
                Hides bank &amp; bill data when switching tabs or apps.
              </span>
            </span>
          </label>

          <div className="pt-2.5 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                lockNow();
              }}
              className="w-full py-2 px-3 font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 inline-flex items-center justify-center gap-1.5"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Lock Screen Now</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
