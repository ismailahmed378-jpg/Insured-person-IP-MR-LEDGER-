import React from 'react';
import { User } from 'firebase/auth';
import { Lock, LogOut, ShieldCheck } from 'lucide-react';
import { useSecurity } from '../contexts/SecurityContext';
import { OFFICE_INFO, StaffPublic } from '../types/claims';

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
    unlockWithGoogle,
    secureSignOut,
  } = useSecurity();

  if (isLocked) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Session Locked"
        className="fixed inset-0 z-[100] bg-slate-900/95 backdrop-blur-xl flex items-center justify-center p-6"
      >
        <div className="w-full max-w-sm bg-white border border-slate-200 rounded-2xl p-7 shadow-2xl text-center space-y-5">
          <div className="flex flex-col items-center gap-3">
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
              <p className="mt-1 text-xs text-slate-500">
                {OFFICE_INFO.dispensary} · @{profile.username}
              </p>
            </div>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            Reimbursement bills and bank details are hidden to protect patient
            and staff privacy. Re-verify with Google to continue.
          </p>

          {unlockError && (
            <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 text-left">
              {unlockError}
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              disabled={unlocking}
              onClick={() => void unlockWithGoogle(user)}
              className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors disabled:opacity-60 inline-flex items-center justify-center gap-2"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>
                {unlocking ? 'Verifying...' : 'Unlock with Google Account'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => void secureSignOut()}
              className="w-full py-2 px-4 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center justify-center gap-2"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out &amp; Clear Drafts</span>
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
        className="no-print fixed inset-0 z-[90] bg-slate-900/40 backdrop-blur-lg flex items-center justify-center pointer-events-none"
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
