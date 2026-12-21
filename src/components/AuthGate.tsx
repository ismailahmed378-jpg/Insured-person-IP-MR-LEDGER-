import React, { useEffect, useState } from 'react';
import { User, signInWithPopup, signOut } from 'firebase/auth';
import {
  Clock,
  FileCheck2,
  KeyRound,
  Landmark,
  LogOut,
  RefreshCw,
  ShieldAlert,
  UserCheck,
  WifiOff,
} from 'lucide-react';
import { clearSensitiveLocalData } from '../contexts/SecurityContext';
import { auth, googleProvider } from '../lib/firebase';
import {
  isBootstrappedAdmin,
  normalizeUsername,
  saveMyStaffProfile,
} from '../services/claimsService';
import {
  getDcFinancialYearShort,
  OFFICE_INFO,
  STAFF_ROLE_LABELS,
  StaffPublic,
  VALIDATION_LIMITS,
} from '../types/claims';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthGateProps {
  user: User | null;
  profile: StaffPublic | null;
  authReady: boolean;
  profileLoadError?: string | null;
  onRetryProfile?: () => void;
  onProfileSaved: (profile: StaffPublic) => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  user,
  profile,
  authReady,
  profileLoadError,
  onRetryProfile,
  onProfileSaved,
}) => {
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const defaultUsername = user?.email
    ? normalizeUsername(user.email.split('@')[0])
    : '';
  const [username, setUsername] = useState(
    profile?.username || defaultUsername
  );
  const [displayName, setDisplayName] = useState(
    profile?.displayName || user?.displayName || ''
  );
  const [department, setDepartment] = useState(
    profile?.department ||
      (isBootstrappedAdmin(user?.email)
        ? 'ESI Dispensary Administration'
        : 'Bill Intake Desk')
  );
  const [licenseNumber, setLicenseNumber] = useState(
    profile?.licenseNumber || ''
  );
  const [contactPhone, setContactPhone] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  useEffect(() => {
    const nextDefaultUsername = user?.email
      ? normalizeUsername(user.email.split('@')[0])
      : '';
    setUsername(profile?.username || nextDefaultUsername);
    setDisplayName(profile?.displayName || user?.displayName || '');
    setDepartment(
      profile?.department ||
        (isBootstrappedAdmin(user?.email)
          ? 'ESI Dispensary Administration'
          : 'Bill Intake Desk')
    );
    setLicenseNumber(profile?.licenseNumber || '');
    setProfileError(null);
  }, [
    user?.uid,
    user?.email,
    user?.displayName,
    profile?.uid,
    profile?.username,
    profile?.displayName,
    profile?.department,
    profile?.licenseNumber,
  ]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl p-6 text-center space-y-2.5">
          <img
            src={OFFICE_INFO.logoPath}
            alt="ESIS Logo"
            referrerPolicy="no-referrer"
            className="w-11 h-11 mx-auto object-contain rounded border border-slate-200 bg-white"
          />
          <p className="text-sm font-bold text-slate-900">
            {OFFICE_INFO.dispensary}
          </p>
          <p className="text-xs text-slate-500">Opening workspace...</p>
        </div>
      </div>
    );
  }

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Unable to complete sign-in. Please allow popups and try again.'
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !user.email) return;

    const normalized = normalizeUsername(username);
    if (!VALIDATION_LIMITS.USERNAME_REGEX.test(normalized)) {
      setProfileError(
        'Username may only contain lowercase letters, numbers, dots, underscores, or hyphens.'
      );
      return;
    }

    setSavingProfile(true);
    setProfileError(null);
    try {
      const saved = await saveMyStaffProfile({
        uid: user.uid,
        email: user.email,
        username: normalized,
        displayName,
        department,
        licenseNumber,
        contactPhone,
        existingProfile: profile,
      });
      onProfileSaved(saved);
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : 'Failed to save office profile.'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-between">
        <header className="border-b border-slate-200 bg-white px-6 sm:px-8 py-4 flex items-center justify-between gap-4">
          <span className="text-lg font-bold tracking-tight text-slate-900 font-display truncate">
            {OFFICE_INFO.dispensary}
          </span>
          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-xs text-slate-500">
              Reimbursement Bill &amp; Pharmacist Statement Portal
            </span>
            <PWAInstallButton />
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-6 py-12">
          <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="lg:col-span-7 p-8 lg:p-10 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-slate-200">
              <div>
                <div className="flex items-center gap-4 pb-5 border-b border-slate-200">
                  <img
                    src={OFFICE_INFO.logoPath}
                    alt="ESIS Medical Services Karnataka Logo"
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 object-contain rounded border border-slate-200 bg-white shrink-0"
                  />
                  <div>
                    <p className="text-xs font-semibold text-teal-800 leading-snug">
                      {OFFICE_INFO.government}
                    </p>
                    <p className="text-sm font-bold text-slate-900 leading-snug uppercase">
                      {OFFICE_INFO.title}
                    </p>
                    <p className="text-xs font-semibold text-slate-800 leading-snug uppercase">
                      {OFFICE_INFO.dispensary}
                    </p>
                    <p className="text-xs text-slate-600 leading-snug uppercase">
                      {OFFICE_INFO.address}
                    </p>
                  </div>
                </div>

                <h1 className="mt-6 text-2xl font-bold text-slate-900 tracking-tight text-balance">
                  Insured Person Reimbursement Bill &amp; Pharmacist Statement
                  System
                </h1>
                <p className="mt-3 text-sm text-slate-600 leading-relaxed">
                  Receive IP reimbursement bills with automated S.No and
                  financial year, automated dd-mm-yyyy dates, unique IP bank
                  account linking, pharmacist statements, and Date / Month /
                  Year PDF &amp; Excel reports.
                </p>
              </div>

              <div className="mt-8 pt-6 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-6">
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                    <FileCheck2 className="w-4 h-4 text-teal-700 shrink-0" />
                    <span>Auto S.No &amp; Date</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                    Generates 01/{getDcFinancialYearShort()} serials and dd-mm-yyyy receipt dates.
                  </p>
                </div>
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                    <Landmark className="w-4 h-4 text-teal-700 shrink-0" />
                    <span>IP Bank Directory</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                    Unique IP Number lookup for Account, Bank, Branch &amp;
                    IFSC.
                  </p>
                </div>
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                    <UserCheck className="w-4 h-4 text-teal-700 shrink-0" />
                    <span>PDF &amp; Excel Reports</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                    Date, Month &amp; Year reports with A4, Legal, A5 &amp;
                    Letter print.
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 p-8 lg:p-10 bg-slate-50/70 flex flex-col justify-center">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <KeyRound className="w-4 h-4 text-slate-700" />
                <span>Office Staff Sign-In</span>
              </div>
              <p className="mt-2 text-xs text-slate-600 leading-relaxed">
                Sign in with your verified Google account to access the ESI
                Dispensary Belawadi reimbursement portal.
              </p>

              {authError && (
                <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                  {authError}
                </div>
              )}

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={signingIn}
                className="mt-6 w-full py-2.5 px-4 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-60 flex items-center justify-center gap-2 whitespace-nowrap"
              >
                {signingIn ? 'Signing in...' : 'Sign in with Google'}
              </button>

              <p className="mt-4 text-xs text-slate-500 leading-relaxed">
                All bills, bank details, and pharmacist statements are
                automatically saved under your office username.
              </p>
            </div>
          </div>
        </main>

        <footer className="border-t border-slate-200 bg-white px-8 py-4 text-xs text-slate-500 flex items-center justify-between">
          <span>{OFFICE_INFO.dispensary}</span>
          <span>{OFFICE_INFO.address}</span>
        </footer>
      </div>
    );
  }

  const handleSafeSignOut = () => {
    clearSensitiveLocalData();
    void signOut(auth);
  };

  if (!user.emailVerified) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-8 space-y-5">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">
                {OFFICE_INFO.dispensary}
              </p>
              <h1 className="mt-1 text-lg font-bold text-slate-900">
                Verified Email Required
              </h1>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                Your account ({user.email || 'unknown email'}) does not have a
                verified email address. Please sign in with a verified Google
                account to access the reimbursement portal.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={handleSafeSignOut}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const adminMatch = isBootstrappedAdmin(user.email);

  if (!adminMatch) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-8 space-y-5">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">
                {OFFICE_INFO.dispensary}
              </p>
              <h1 className="mt-1 text-lg font-bold text-slate-900">
                Private Portal — Access Denied
              </h1>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                This application is private. Your account (
                <span className="font-mono text-slate-800">
                  {user.email || 'unknown email'}
                </span>
                ) does not have permission to access this portal.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={handleSafeSignOut}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (profileLoadError) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-8 space-y-5">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 shrink-0">
              <WifiOff className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">
                {OFFICE_INFO.dispensary}
              </p>
              <h1 className="mt-1 text-lg font-bold text-slate-900">
                Unable to Connect to Server
              </h1>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                Signed in as {user.email}, but Cloud Firestore did not respond
                in time. Check your internet connection or network proxy and
                retry.
              </p>
            </div>
          </div>

          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 break-words">
            {profileLoadError}
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={handleSafeSignOut}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out</span>
            </button>
            {onRetryProfile && (
              <button
                type="button"
                onClick={onRetryProfile}
                className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry Connection</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (profile && !profile.active) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-8 space-y-5">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-lg bg-teal-50 border border-teal-200 text-teal-700 shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">
                {OFFICE_INFO.dispensary}
              </p>
              <h1 className="mt-1 text-lg font-bold text-slate-900">
                Account Pending Admin Approval
              </h1>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                Your office profile has been registered, but access to patient
                claims and bank details is restricted until an Office
                Administrator activates your account.
              </p>
            </div>
          </div>

          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">Staff Name</span>
              <span className="font-semibold text-slate-900">
                {profile.displayName}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">Username</span>
              <span className="font-mono text-slate-800">
                @{profile.username}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">Assigned Role</span>
              <span className="font-medium text-teal-800">
                {STAFF_ROLE_LABELS[profile.role]}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={handleSafeSignOut}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out</span>
            </button>
            {onRetryProfile && (
              <button
                type="button"
                onClick={onRetryProfile}
                className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Check Status / Refresh</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="w-full max-w-xl bg-white border border-slate-200 rounded-xl p-8">
        <div className="flex items-start justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <p className="text-xs font-medium text-teal-700">
              {OFFICE_INFO.dispensary} · First-Time Setup
            </p>
            <h1 className="mt-1 text-xl font-bold text-slate-900">
              Confirm Your Office Username
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              Signed in as {user.email} ·{' '}
              {adminMatch
                ? 'Administrator (Full Intake & Pharmacist Access)'
                : 'Office Staff (Bill Intake Desk)'}
            </p>
            {!adminMatch && (
              <p className="mt-1.5 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
                Your profile will be created as Pending Approval until an Office
                Administrator activates your account.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={handleSafeSignOut}
            className="px-3 py-1.5 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        </div>

        <form onSubmit={handleProfileSubmit} className="mt-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Office Username
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2 text-sm text-slate-400 font-mono">
                  @
                </span>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. ismail.ahmed"
                  maxLength={VALIDATION_LIMITS.USERNAME_MAX}
                  className="w-full pl-7 pr-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Full Display Name
              </label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Dr. Ismail Ahmed"
                maxLength={VALIDATION_LIMITS.DISPLAY_NAME_MAX}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Department / Desk
              </label>
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                maxLength={VALIDATION_LIMITS.DEPARTMENT_MAX}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Pharmacist License / Staff ID
              </label>
              <input
                type="text"
                value={licenseNumber}
                onChange={(e) => setLicenseNumber(e.target.value)}
                placeholder="Optional"
                maxLength={VALIDATION_LIMITS.LICENSE_MAX}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Contact Phone (Private)
            </label>
            <input
              type="text"
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              placeholder="Optional office number"
              maxLength={VALIDATION_LIMITS.PHONE_MAX}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          {profileError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
              {profileError}
            </div>
          )}

          <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
            <button
              type="submit"
              disabled={savingProfile}
              className="px-5 py-2.5 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              {savingProfile
                ? 'Saving Office Profile...'
                : 'Save & Enter Workspace'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
