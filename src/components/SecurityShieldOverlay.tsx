import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { KeyRound, Lock, LogOut, ShieldCheck } from 'lucide-react';
import { DEFAULT_MPIN, useSecurity } from '../contexts/SecurityContext';
import { isStaffAliasEmail } from '../services/staffAuthService';
import { formatStaffRoles, OFFICE_INFO, StaffPublic } from '../types/claims';

interface SecurityShieldOverlayProps {
  user: User;
  profile: StaffPublic;
}

export const SecurityShieldOverlay: React.FC<SecurityShieldOverlayProps> = ({
  user,
  profile,
}) => {
  const {
    isLocked,
    isAppHidden,
    unlocking,
    unlockError,
    cooldownSeconds,
    hasCustomMpin,
    verifyAndUnlockWithMpin,
    unlockWithGoogle,
    secureSignOut,
  } = useSecurity();

  const [mpin, setMpin] = useState('');
  const isGoogleUser = !isStaffAliasEmail(user.email);
  const usingDefaultMpin = !hasCustomMpin(profile.uid);

  useEffect(() => {
    if (!isLocked) {
      setMpin('');
    }
  }, [isLocked]);

  if (isLocked) {
    const handleUnlock = async (e: React.FormEvent) => {
      e.preventDefault();
      if (unlocking || cooldownSeconds > 0) return;
      const res = await verifyAndUnlockWithMpin(profile.uid, mpin);
      if (!res.ok) {
        setMpin('');
      }
    };

    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Session Locked — Enter MPIN"
        className="fixed inset-0 z-[100] bg-slate-900/95 backdrop-blur-xl flex items-center justify-center p-4 sm:p-6"
      >
        <div className="w-full max-w-sm bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 shadow-2xl text-center space-y-5">
          <div className="flex flex-col items-center gap-2.5">
            <img
              src={OFFICE_INFO.logoPath}
              alt="ESIS Logo"
              referrerPolicy="no-referrer"
              className="w-12 h-12 object-contain rounded-lg border border-slate-200 bg-white"
            />
            <div className="w-11 h-11 rounded-full bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-700">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Session Locked
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {OFFICE_INFO.dispensary} · @{profile.username}
              </p>
              <p className="mt-0.5 text-[11px] font-medium text-teal-700">
                {formatStaffRoles(profile)}
              </p>
            </div>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            Reimbursement bills and bank details are locked for privacy. Enter
            your 4-digit MPIN to continue.
            {usingDefaultMpin && (
              <span className="block mt-1 text-[11px] text-amber-800 font-medium">
                Default MPIN: <span className="font-mono">{DEFAULT_MPIN}</span>{' '}
                (change it under Security → Change MPIN)
              </span>
            )}
          </p>

          {unlockError && (
            <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 text-left">
              {unlockError}
            </div>
          )}

          <form onSubmit={handleUnlock} className="space-y-3">
            <div>
              <label htmlFor="security-unlock-mpin" className="sr-only">
                4-Digit MPIN
              </label>
              <input
                id="security-unlock-mpin"
                type="password"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                maxLength={4}
                value={mpin}
                disabled={unlocking || cooldownSeconds > 0}
                onChange={(e) =>
                  setMpin(e.target.value.replace(/\D/g, '').slice(0, 4))
                }
                placeholder="• • • •"
                className="w-full h-12 text-center text-2xl font-mono tracking-[0.55em] bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700/25 focus:border-teal-700 disabled:opacity-60"
              />
            </div>

            <button
              type="submit"
              disabled={unlocking || cooldownSeconds > 0 || mpin.length !== 4}
              className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors disabled:opacity-50 inline-flex items-center justify-center gap-2"
            >
              <KeyRound className="w-4 h-4" />
              <span>
                {cooldownSeconds > 0
                  ? `Wait ${cooldownSeconds}s...`
                  : unlocking
                  ? 'Verifying...'
                  : 'Unlock with MPIN'}
              </span>
            </button>
          </form>

          <div className="space-y-2 pt-1 border-t border-slate-100">
            {isGoogleUser && (
              <button
                type="button"
                disabled={unlocking}
                onClick={() => void unlockWithGoogle(user)}
                className="w-full py-2 px-4 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Verify with Google instead</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void secureSignOut()}
              className="w-full py-2 px-4 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center justify-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Logout &amp; Clear Drafts</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (isAppHidden) {
    return (
      <div
        aria-hidden="true"
        className="no-print fixed inset-0 z-[90] bg-slate-900/45 backdrop-blur-lg flex items-center justify-center pointer-events-none"
      >
        <div className="bg-white/95 border border-slate-200 rounded-xl px-5 py-3 shadow-lg flex items-center gap-2.5 text-xs font-semibold text-slate-800">
          <ShieldCheck className="w-4 h-4 text-teal-700" />
          <span>{OFFICE_INFO.dispensary} — Privacy Shield Active</span>
        </div>
      </div>
    );
  }

  return null;
};
