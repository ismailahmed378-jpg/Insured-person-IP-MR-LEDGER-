import React, { useEffect, useRef, useState } from 'react';
import { KeyRound, Lock, ShieldCheck } from 'lucide-react';
import {
  DEFAULT_MPIN,
  IdleLockMinutes,
  useSecurity,
} from '../contexts/SecurityContext';

interface SecurityToolbarControlProps {
  userUid: string;
  isAdmin?: boolean;
  embedded?: boolean;
  onActionClose?: () => void;
}

export const SecurityToolbarControl: React.FC<SecurityToolbarControlProps> = ({
  userUid,
  isAdmin = false,
  embedded = false,
  onActionClose,
}) => {
  const {
    idleMinutes,
    privacyBlur,
    setIdleMinutes,
    setPrivacyBlur,
    hasCustomMpin,
    changeMpin,
    lockNow,
  } = useSecurity();
  const [open, setOpen] = useState(false);
  const [showMpinForm, setShowMpinForm] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [mpinMsg, setMpinMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [savingMpin, setSavingMpin] = useState(false);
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

  const handleMpinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMpinMsg(null);
    if (newPin !== confirmPin) {
      setMpinMsg({ type: 'err', text: 'New MPIN and confirm MPIN do not match.' });
      return;
    }
    setSavingMpin(true);
    try {
      const res = await changeMpin(userUid, currentPin, newPin);
      if (!res.ok) {
        setMpinMsg({ type: 'err', text: res.error || 'Could not update MPIN.' });
        return;
      }
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setMpinMsg({ type: 'ok', text: '4-digit MPIN updated successfully.' });
    } finally {
      setSavingMpin(false);
    }
  };

  const usingDefault = !hasCustomMpin(userUid);

  const panelContent = (
    <div className="space-y-3.5 text-xs">
      {!embedded && (
        <div className="pb-2.5 border-b border-slate-100">
          <p className="font-semibold text-slate-900">
            Security, MPIN &amp; Privacy Wall
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Auto-locks with your 4-digit MPIN after inactivity on all roles.
          </p>
        </div>
      )}

          {isAdmin ? (
            <div className="p-2.5 bg-teal-50 border border-teal-200 rounded-lg space-y-1">
              <p className="font-semibold text-teal-900">
                Admin Security Policy (Enforced)
              </p>
              <p className="text-[11px] text-teal-800 leading-relaxed">
                Auto-logout after <strong>10 minutes</strong> of inactivity and whenever the app updates. <strong>Double Login</strong> (Step 2 MPIN / Google verify) is required on every sign-in.
              </p>
            </div>
          ) : (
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
                <option value={10}>After 10 minutes (Default)</option>
                <option value={15}>After 15 minutes</option>
                <option value={30}>After 30 minutes</option>
                <option value={0}>Off</option>
              </select>
            </div>
          )}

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

          {/* 4-Digit MPIN Management */}
          <div className="pt-2.5 border-t border-slate-100 space-y-2">
            <button
              type="button"
              onClick={() => {
                setShowMpinForm((prev) => !prev);
                setMpinMsg(null);
              }}
              className="w-full flex items-center justify-between px-2.5 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg font-medium text-slate-800"
            >
              <span className="inline-flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-teal-700" />
                <span>Change 4-Digit MPIN</span>
              </span>
              <span className="text-[11px] font-mono text-slate-500">
                {usingDefault ? `Default: ${DEFAULT_MPIN}` : 'Custom'}
              </span>
            </button>

            {showMpinForm && (
              <form onSubmit={handleMpinSubmit} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                {mpinMsg && (
                  <p
                    className={`text-[11px] font-medium ${
                      mpinMsg.type === 'ok' ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {mpinMsg.text}
                  </p>
                )}
                <div className="grid grid-cols-3 gap-1.5">
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-0.5">
                      Current
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      required
                      maxLength={4}
                      value={currentPin}
                      onChange={(e) =>
                        setCurrentPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                      }
                      placeholder={DEFAULT_MPIN}
                      className="w-full px-2 py-1.5 text-center font-mono text-xs bg-white border border-slate-300 rounded"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-0.5">
                      New 4-digit
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      required
                      maxLength={4}
                      value={newPin}
                      onChange={(e) =>
                        setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                      }
                      placeholder="0000"
                      className="w-full px-2 py-1.5 text-center font-mono text-xs bg-white border border-slate-300 rounded"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-0.5">
                      Confirm
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      required
                      maxLength={4}
                      value={confirmPin}
                      onChange={(e) =>
                        setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                      }
                      placeholder="0000"
                      className="w-full px-2 py-1.5 text-center font-mono text-xs bg-white border border-slate-300 rounded"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={savingMpin}
                  className="w-full py-1.5 text-[11px] font-semibold text-white bg-teal-700 rounded hover:bg-teal-800 disabled:opacity-50"
                >
                  {savingMpin ? 'Saving...' : 'Save New MPIN'}
                </button>
              </form>
            )}
          </div>

          <div className="pt-2.5 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onActionClose?.();
                lockNow();
              }}
              className="w-full py-2 px-3 font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 inline-flex items-center justify-center gap-1.5"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Lock Screen Now</span>
            </button>
          </div>
    </div>
  );

  if (embedded) {
    return panelContent;
  }

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        title="Security, MPIN & Privacy Controls"
        aria-label="Security, MPIN & Privacy Controls"
        className="px-2 py-1.5 lg:px-2.5 lg:py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
      >
        <ShieldCheck className="w-3.5 h-3.5 text-teal-700 shrink-0" />
        <span className="hidden md:inline">Security</span>
      </button>

      {open && (
        <div className="fixed inset-x-3 top-20 lg:absolute lg:inset-auto lg:right-0 lg:mt-2 lg:w-80 max-h-[75vh] overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-xl p-4 z-50">
          {panelContent}
        </div>
      )}
    </div>
  );
};
