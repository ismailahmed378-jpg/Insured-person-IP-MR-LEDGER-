import React, { useState } from 'react';
import { useNudi } from '../contexts/NudiContext';
import { User } from 'firebase/auth';
import { Eye, EyeOff, KeyRound, LogOut, ShieldCheck } from 'lucide-react';
import {
  completeFirstLoginSetup,
  DEFAULT_STAFF_PASSWORD,
  MAX_STAFF_PASSWORD_LENGTH,
  MIN_STAFF_PASSWORD_LENGTH,
  SEVEN_DIGIT_USERNAME_REGEX,
} from '../services/staffAuthService';
import { OFFICE_INFO, StaffPublic, VALIDATION_LIMITS } from '../types/claims';

interface FirstLoginSetupScreenProps {
  user: User;
  profile: StaffPublic;
  onComplete: (updatedProfile: StaffPublic) => void;
  onLogout: () => void;
}

export const FirstLoginSetupScreen: React.FC<FirstLoginSetupScreenProps> = ({
  user,
  profile,
  onComplete,
  onLogout,
}) => {
  const { bi } = useNudi();
  const [currentPassword, setCurrentPassword] = useState(DEFAULT_STAFF_PASSWORD);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [preferredUsername, setPreferredUsername] = useState(profile.username);
  const [displayName, setDisplayName] = useState(
    (profile.displayName || '').toUpperCase()
  );
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (newPassword.length < MIN_STAFF_PASSWORD_LENGTH) {
      setError(
        `New password must be at least ${MIN_STAFF_PASSWORD_LENGTH} characters.`
      );
      return;
    }
    if (newPassword === DEFAULT_STAFF_PASSWORD) {
      setError(
        `Choose a personal password different from default "${DEFAULT_STAFF_PASSWORD}".`
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and Confirm password do not match.');
      return;
    }
    const cleanPreferred = preferredUsername.trim().replace(/\D/g, '');
    if (
      cleanPreferred !== profile.username &&
      !SEVEN_DIGIT_USERNAME_REGEX.test(cleanPreferred)
    ) {
      setError('Preferred Username must be a 7-digit number (e.g. 2480179).');
      return;
    }

    setSaving(true);
    try {
      const updated = await completeFirstLoginSetup({
        user,
        profile,
        currentPassword,
        newPassword,
        newDisplayName: displayName,
        requestedUsername: cleanPreferred,
      });
      onComplete(updated);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not update your login credentials.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-slate-50 flex items-center justify-center p-3 sm:p-6 overflow-x-hidden">
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden">
        <div className="h-1.5 bg-teal-700" aria-hidden="true" />
        <div className="px-4 py-4 sm:px-6 sm:py-5 border-b border-slate-200 flex flex-wrap sm:flex-nowrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 sm:gap-3 min-w-0 flex-1">
            <div className="p-2 rounded-xl bg-teal-50 border border-teal-200 text-teal-700 shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-teal-700 uppercase leading-snug">
                {OFFICE_INFO.dispensary} · First Login Security Setup
              </p>
              <h1 className="mt-0.5 text-base sm:text-lg font-bold text-slate-900 leading-snug">
                {bi(
                  'Change Default Password & Confirm Username',
                  'ಡೀಫಾಲ್ಟ್ ಪಾಸ್‌ವರ್ಡ್ ಬದಲಿಸಿ ಮತ್ತು ಬಳಕೆದಾರ ಹೆಸರು ಖಚಿತಪಡಿಸಿ'
                )}
              </h1>
              <p className="mt-1 text-xs text-slate-500">
                {bi(
                  'For security, update your default password before entering the portal.',
                  'ಸುರಕ್ಷತೆಗಾಗಿ ಪೋರ್ಟಲ್ ಪ್ರವೇಶಿಸುವ ಮೊದಲು ನಿಮ್ಮ ಡೀಫಾಲ್ಟ್ ಪಾಸ್‌ವರ್ಡ್ ಬದಲಿಸಿ.'
                )}{' '}
                (<span className="font-mono">@{profile.username}</span>)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ml-auto"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{bi('Logout', 'ಲಾಗೌಟ್')}</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4 text-xs">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 leading-relaxed whitespace-pre-line">
              {error}
            </div>
          )}

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Full Display Name (UPPERCASE) *
            </label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value.toUpperCase())}
              maxLength={VALIDATION_LIMITS.DISPLAY_NAME_MAX}
              className="w-full px-3 py-2 text-sm uppercase bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Preferred 7-Digit Username (e.g. 2480179)
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-mono">
                @
              </span>
              <input
                type="text"
                name="username"
                autoComplete="username"
                inputMode="numeric"
                maxLength={7}
                value={preferredUsername}
                onChange={(e) =>
                  setPreferredUsername(e.target.value.replace(/\D/g, '').slice(0, 7))
                }
                placeholder="1234567"
                className="w-full pl-7 pr-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              Your new 7-digit username and new password activate immediately
              after saving. Use them the next time you log in.
            </p>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Current Default Password *
            </label>
            <div className="relative">
              <input
                type={showCurrent ? 'text' : 'password'}
                name="current-password"
                autoComplete="current-password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder={DEFAULT_STAFF_PASSWORD}
                className="w-full pl-3 pr-9 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
              <button
                type="button"
                onClick={() => setShowCurrent((p) => !p)}
                aria-label="Toggle current password"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
              >
                {showCurrent ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                New Password * (min {MIN_STAFF_PASSWORD_LENGTH} chars)
              </label>
              <div className="relative">
                <input
                  type={showNew ? 'text' : 'password'}
                  name="new-password"
                  autoComplete="new-password"
                  required
                  minLength={MIN_STAFF_PASSWORD_LENGTH}
                  maxLength={MAX_STAFF_PASSWORD_LENGTH}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Enter new password"
                  className="w-full pl-3 pr-9 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
                <button
                  type="button"
                  onClick={() => setShowNew((p) => !p)}
                  aria-label="Toggle new password"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                >
                  {showNew ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Confirm New Password *
              </label>
              <input
                type={showNew ? 'text' : 'password'}
                name="confirm-password"
                autoComplete="new-password"
                required
                minLength={MIN_STAFF_PASSWORD_LENGTH}
                maxLength={MAX_STAFF_PASSWORD_LENGTH}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>
          </div>

          <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
            <span className="text-[11px] text-slate-500 text-center sm:text-left">
              After login, your 4-digit MPIN (default <span className="font-mono">1234</span>)
              protects idle sessions after 10 minutes.
            </span>
            <button
              type="submit"
              disabled={saving}
              className="w-full sm:w-auto px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{saving ? 'Updating...' : 'Save & Continue'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
