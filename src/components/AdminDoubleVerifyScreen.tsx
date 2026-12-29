import React, { useState } from 'react';
import { User } from 'firebase/auth';
import { CheckCircle2, KeyRound, LogOut, ShieldCheck } from 'lucide-react';
import { useNudi } from '../contexts/NudiContext';
import { DEFAULT_MPIN, useSecurity } from '../contexts/SecurityContext';
import { isStaffAliasEmail } from '../services/staffAuthService';
import { formatStaffRoles, OFFICE_INFO, StaffPublic } from '../types/claims';

interface AdminDoubleVerifyScreenProps {
  user: User;
  profile: StaffPublic;
}

/**
 * Mandatory Step 2 of 2 verification screen shown on every Admin login
 * before granting access to the workspace.
 */
export const AdminDoubleVerifyScreen: React.FC<AdminDoubleVerifyScreenProps> = ({
  user,
  profile,
}) => {
  const { bi } = useNudi();
  const {
    unlocking,
    unlockError,
    cooldownSeconds,
    hasCustomMpin,
    verifyAndUnlockWithMpin,
    unlockWithGoogle,
    markAdminDoubleVerified,
    secureSignOut,
  } = useSecurity();

  const [mpin, setMpin] = useState('');
  const isGoogleUser = !isStaffAliasEmail(user.email);
  const usingDefaultMpin = !hasCustomMpin(profile.uid);

  const handleMpinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (unlocking || cooldownSeconds > 0) return;
    const res = await verifyAndUnlockWithMpin(profile.uid, mpin);
    if (res.ok) {
      markAdminDoubleVerified(profile.uid);
    } else {
      setMpin('');
    }
  };

  const handleGoogleReverify = async () => {
    if (unlocking) return;
    const ok = await unlockWithGoogle(user);
    if (ok) {
      markAdminDoubleVerified(profile.uid);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Admin Double-Login Verification"
      className="min-h-[100dvh] app-canvas-bg flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
    >
      <div className="w-full max-w-md my-auto bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_24px_60px_-24px_rgba(15,23,42,0.22)]">
        {/* Official Header */}
        <div className="bg-teal-800 px-5 py-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-white p-1 shrink-0 flex items-center justify-center">
            <img
              src={OFFICE_INFO.logoPath}
              alt="ESIS Logo"
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-white truncate">
              {bi('Admin Double-Login Security', 'ಆಡಳಿತಾಧಿಕಾರಿ ದ್ವಿ-ಲಾಗಿನ್ ಭದ್ರತೆ')}
            </p>
            <p className="text-[11px] text-white/80 truncate">
              {user.email || `@${profile.username}`} · {formatStaffRoles(profile)}
            </p>
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-4">
          {/* 2-Step Indicator */}
          <div className="grid grid-cols-2 gap-2 text-[11px] font-semibold">
            <div className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{bi('Step 1: Signed In', 'ಹಂತ 1: ಲಾಗಿನ್ ಆಗಿದೆ')}</span>
            </div>
            <div className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-teal-50 border border-teal-300 text-teal-900">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{bi('Step 2: Verify Again', 'ಹಂತ 2: ಮತ್ತೆ ದೃಢೀಕರಿಸಿ')}</span>
            </div>
          </div>

          <div className="space-y-1">
            <h1 className="text-base font-bold text-slate-900">
              {bi('Confirm Admin Identity (Step 2 of 2)', 'ಆಡಳಿತಾಧಿಕಾರಿ ದೃಢೀಕರಣ (ಹಂತ 2 / 2)')}
            </h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              {bi(
                'Every Admin login requires double verification before opening records. Enter your 4-digit Admin MPIN or re-verify with Google.',
                'ಪ್ರತಿ ಆಡಳಿತ ಲಾಗಿನ್‌ಗೆ ಎರಡು ಹಂತದ ದೃಢೀಕರಣ ಕಡ್ಡಾಯವಾಗಿದೆ. ನಿಮ್ಮ 4 ಅಂಕಿಯ MPIN ನಮೂದಿಸಿ ಅಥವಾ ಗೂಗಲ್ ಮೂಲಕ ಮತ್ತೆ ದೃಢೀಕರಿಸಿ.'
              )}
            </p>
            {usingDefaultMpin && (
              <p className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 mt-2">
                {bi(
                  `Default MPIN is ${DEFAULT_MPIN}. Change it anytime under Security → Change 4-Digit MPIN.`,
                  `ಡೀಫಾಲ್ಟ್ MPIN: ${DEFAULT_MPIN}. Security → Change MPIN ನಲ್ಲಿ ಬದಲಾಯಿಸಿ.`
                )}
              </p>
            )}
          </div>

          {unlockError && (
            <div
              role="alert"
              className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700"
            >
              {unlockError}
            </div>
          )}

          <form onSubmit={handleMpinSubmit} className="space-y-3">
            <div>
              <label
                htmlFor="admin-double-verify-mpin"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                {bi('4-Digit Admin Security MPIN', '4 ಅಂಕಿಯ ಆಡಳಿತ MPIN')}
              </label>
              <input
                id="admin-double-verify-mpin"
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
              className="w-full min-h-[44px] px-4 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors disabled:opacity-50 inline-flex items-center justify-center gap-2"
            >
              <KeyRound className="w-4 h-4" />
              <span>
                {cooldownSeconds > 0
                  ? bi(`Wait ${cooldownSeconds}s...`, `${cooldownSeconds} ಸೆ. ಕಾಯಿರಿ...`)
                  : unlocking
                    ? bi('Verifying...', 'ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ...')
                    : bi('Verify & Enter Admin Workspace', 'ದೃಢೀಕರಿಸಿ & ಪ್ರವೇಶಿಸಿ')}
              </span>
            </button>
          </form>

          {isGoogleUser && (
            <button
              type="button"
              disabled={unlocking}
              onClick={() => void handleGoogleReverify()}
              className="w-full min-h-[42px] px-4 text-xs font-semibold text-teal-900 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-xl transition-colors disabled:opacity-50 inline-flex items-center justify-center gap-2"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>
                {bi('Re-Verify with Google Account Instead', 'ಗೂಗಲ್ ಖಾತೆಯಿಂದ ಮತ್ತೆ ದೃಢೀಕರಿಸಿ')}
              </span>
            </button>
          )}

          <div className="pt-3 border-t border-slate-100 space-y-2.5">
            <p className="text-[11px] text-slate-500 text-center leading-relaxed">
              {bi(
                'Auto-logout is active after 10 minutes of inactivity and whenever the app updates.',
                '10 ನಿಮಿಷ ಬಳಸದಿದ್ದಾಗ ಮತ್ತು ಆ್ಯಪ್ ಅಪ್‌ಡೇಟ್ ಆದಾಗ ಸ್ವಯಂ ಲಾಗ್‌ಔಟ್ ಆಗುತ್ತದೆ.'
              )}
            </p>
            <button
              type="button"
              onClick={() => void secureSignOut()}
              className="w-full min-h-[40px] px-4 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl inline-flex items-center justify-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{bi('Cancel & Sign Out', 'ರದ್ದು & ಸೈನ್ ಔಟ್')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
