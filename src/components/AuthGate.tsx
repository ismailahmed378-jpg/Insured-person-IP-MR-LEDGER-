import React, { useEffect, useState } from 'react';
import { User, signInWithPopup, signOut } from 'firebase/auth';
import {
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  RefreshCw,
  Search,
  ShieldAlert,
  WifiOff,
} from 'lucide-react';
import { clearSensitiveLocalData } from '../contexts/SecurityContext';
import { auth, googleProvider } from '../lib/firebase';
import {
  isBootstrappedAdmin,
  normalizeUsername,
  saveMyStaffProfile,
} from '../services/claimsService';
import { fetchPublicStatusEnabled } from '../services/publicBillStatusService';
import {
  FIREBASE_AUTH_PROVIDERS_URL,
  isStaffAliasEmail,
  signInWithUsernamePassword,
} from '../services/staffAuthService';
import {
  OFFICE_INFO,
  STAFF_ROLE_LABELS,
  StaffPublic,
  VALIDATION_LIMITS,
} from '../types/claims';
import { KANNADA_OFFICE_INFO } from '../utils/nudiKannada';
import { PWAInstallButton } from './PWAInstallButton';
import { PublicBillStatusView } from './PublicBillStatusView';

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
  const [signingInPassword, setSigningInPassword] = useState(false);
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [statusLookup, setStatusLookup] = useState<{
    open: boolean;
    ip: string;
    serial: string;
  }>(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get('status') === '1' || sp.get('s') === '1') {
        return {
          open: true,
          ip: sp.get('ip') || sp.get('i') || '',
          serial: sp.get('sn') || sp.get('n') || '',
        };
      }
    } catch {
      // Ignore URL parsing issues
    }
    return { open: false, ip: '', serial: '' };
  });
  const [publicStatusEnabled, setPublicStatusEnabled] = useState<boolean>(true);

  useEffect(() => {
    if (user) return;
    let active = true;
    void fetchPublicStatusEnabled()
      .then((enabled) => {
        if (active) setPublicStatusEnabled(enabled);
      })
      .catch(() => {
        // Keep button visible on transient error
      });
    return () => {
      active = false;
    };
  }, [user]);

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
        : 'BILL RECEIVE')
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
          : 'BILL RECEIVE')
    );
    setProfileError(null);
  }, [
    user?.uid,
    user?.email,
    user?.displayName,
    profile?.uid,
    profile?.username,
    profile?.displayName,
    profile?.department,
  ]);

  if (!authReady) {
    return (
      <div className="min-h-[100dvh] bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl p-6 text-center space-y-2.5">
          <img
            src={OFFICE_INFO.logoPath}
            alt="ESIS Logo"
            referrerPolicy="no-referrer"
            className="w-11 h-11 mx-auto object-contain"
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
      const cred = await signInWithPopup(auth, googleProvider);
      const signedInUser = cred.user;
      if (!signedInUser.emailVerified) {
        clearSensitiveLocalData();
        await signOut(auth);
        setAuthError(
          'Access denied. Only a verified Google email ID is allowed to sign in.\nಪ್ರವೇಶ ನಿರಾಕರಿಸಲಾಗಿದೆ. ಪರಿಶೀಲಿಸಿದ ಗೂಗಲ್ ಇಮೇಲ್ ಐಡಿ ಮೂಲಕ ಮಾತ್ರ ಸೈನ್ ಇನ್ ಮಾಡಲು ಅನುಮತಿ ಇದೆ.'
        );
        return;
      }
      if (!isBootstrappedAdmin(signedInUser.email)) {
        clearSensitiveLocalData();
        await signOut(auth);
        setAuthError(
          'This Google account is not allowed. Google Sign-In is restricted strictly to the verified Office Administrator email ID. Staff must sign in with their 7-digit Username & Password.\nಈ ಗೂಗಲ್ ಖಾತೆಗೆ ಅನುಮತಿ ಇಲ್ಲ. ಗೂಗಲ್ ಸೈನ್ ಇನ್ ಕೇವಲ ಪರಿಶೀಲಿಸಿದ ಕಚೇರಿ ಆಡಳಿತಾಧಿಕಾರಿ ಇಮೇಲ್ ಐಡಿಗೆ ಮಾತ್ರ ಸೀಮಿತವಾಗಿದೆ. ಸಿಬ್ಬಂದಿ ತಮ್ಮ 7 ಅಂಕಿಯ ಬಳಕೆದಾರರ ಹೆಸರು ಮತ್ತು ಪಾಸ್‌ವರ್ಡ್ ಬಳಸಿ ಲಾಗಿನ್ ಆಗಿ.'
        );
        return;
      }
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError(null);
      } else if (code === 'auth/popup-blocked') {
        setAuthError(
          'Popup was blocked by Google Chrome. Click the popup-blocked icon in the Chrome address bar, allow popups for this site, and try again.\nಗೂಗಲ್ ಕ್ರೋಮ್ ಪಾಪ್‌ಅಪ್ ತಡೆದಿದೆ. ಅಡ್ರೆಸ್ ಬಾರ್‌ನಲ್ಲಿ ಪಾಪ್‌ಅಪ್ ಅನುಮತಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
        );
      } else {
        setAuthError(
          err instanceof Error
            ? err.message
            : 'Unable to complete sign-in. Please allow popups and try again.\nಸೈನ್ ಇನ್ ಪೂರ್ಣಗೊಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
        );
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handlePasswordSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedUsername = loginUsername.trim();
    if (trimmedUsername !== loginUsername) {
      setLoginUsername(trimmedUsername);
    }
    setSigningInPassword(true);
    setAuthError(null);
    try {
      await signInWithUsernamePassword(trimmedUsername, loginPassword);
      setLoginPassword('');
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Invalid username or password.'
      );
    } finally {
      setSigningInPassword(false);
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
        licenseNumber: profile?.licenseNumber || '',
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
    if (statusLookup.open) {
      return (
        <PublicBillStatusView
          initialIp={statusLookup.ip}
          initialSerial={statusLookup.serial}
          onBackToLogin={() => setStatusLookup({ open: false, ip: '', serial: '' })}
        />
      );
    }
    return (
      <div className="min-h-[100dvh] bg-gradient-to-br from-slate-100 via-slate-50 to-teal-50/40 flex flex-col justify-between text-slate-900 overflow-x-hidden">
        <header className="border-b border-slate-200/80 bg-white/85 backdrop-blur-md px-3.5 sm:px-8 py-2.5 sm:py-3 flex items-center justify-between gap-3 sm:gap-4">
          <div className="min-w-0">
            <p className="text-sm sm:text-base font-bold tracking-tight text-slate-900 font-display truncate">
              {OFFICE_INFO.dispensary}
            </p>
            <p className="text-[11px] font-medium text-teal-800 truncate">
              {KANNADA_OFFICE_INFO.dispensary}
            </p>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {publicStatusEnabled ? (
              <button
                type="button"
                onClick={() => setStatusLookup({ open: true, ip: '', serial: '' })}
                className="px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Search className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Check Bill Status</span>
                <span className="sm:hidden">Bill Status</span>
              </button>
            ) : (
              <span className="px-2.5 py-1 text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg whitespace-nowrap">
                Portal Paused
              </span>
            )}
            <div className="hidden md:block text-right">
              <p className="text-xs text-slate-600 leading-tight">
                Reimbursement Bill &amp; Pharmacist Statement Portal
              </p>
              <p className="text-[11px] text-slate-500 leading-tight">
                ವೈದ್ಯಕೀಯ ಮರುಪಾವತಿ ಬಿಲ್ ಮತ್ತು ಫಾರ್ಮಸಿಸ್ಟ್ ಹೇಳಿಕೆ ಪೋರ್ಟಲ್
              </p>
            </div>
            <PWAInstallButton />
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-3 sm:px-6 py-4 sm:py-6">
          <div className="w-full max-w-[460px] lg:max-w-[920px] bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_24px_60px_-28px_rgba(15,23,42,0.22)]">
            <div className="h-1.5 w-full bg-teal-700" aria-hidden="true" />

            <div className="lg:grid lg:grid-cols-[0.95fr_1.05fr]">
              {/* Left Identity Panel (compact on mobile, full crest on desktop) */}
              <div className="px-4 py-4 sm:px-7 sm:py-5 lg:px-9 lg:py-8 text-center border-b lg:border-b-0 lg:border-r border-slate-100 lg:border-slate-200/80 lg:bg-gradient-to-b lg:from-teal-50/60 lg:via-white lg:to-slate-50 flex flex-col items-center justify-center">
                <div className="flex items-center gap-3 lg:flex-col lg:gap-0">
                  <div className="w-12 h-12 sm:w-14 sm:h-14 lg:w-20 lg:h-20 shrink-0 flex items-center justify-center">
                    <img
                      src={OFFICE_INFO.logoPath}
                      alt="ESIS Medical Services Karnataka Logo"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain"
                    />
                  </div>

                  <div className="text-left lg:text-center lg:mt-4 space-y-0.5 lg:space-y-1.5">
                    <div>
                      <p className="text-[11px] lg:text-xs font-semibold text-teal-800 tracking-wide">
                        {OFFICE_INFO.government}
                      </p>
                      <p className="text-[11px] lg:text-xs font-semibold text-teal-700/90">
                        {KANNADA_OFFICE_INFO.government}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs sm:text-sm lg:text-base font-bold text-slate-900 leading-snug tracking-tight font-display uppercase text-balance">
                        {OFFICE_INFO.title}
                      </p>
                      <p className="text-[11px] lg:text-xs font-semibold text-slate-800 leading-snug">
                        {KANNADA_OFFICE_INFO.title}
                      </p>
                    </div>
                    <div className="hidden lg:block pt-1">
                      <p className="text-xs font-semibold text-slate-700 leading-snug uppercase">
                        {OFFICE_INFO.dispensary}
                      </p>
                      <p className="text-[11px] font-medium text-slate-600 leading-snug">
                        {KANNADA_OFFICE_INFO.dispensary}
                      </p>
                    </div>
                    <div className="hidden lg:block pt-0.5">
                      <p className="text-[11px] text-slate-500 leading-snug uppercase">
                        {OFFICE_INFO.address}
                      </p>
                      <p className="text-[11px] text-slate-500 leading-snug">
                        {KANNADA_OFFICE_INFO.address}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Sign-In Form Panel */}
              <div className="px-4 py-4 sm:px-8 sm:py-6 lg:px-9 lg:py-6 bg-slate-50/50 flex flex-col items-center justify-center">
                <div className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 font-display text-center">
                  <KeyRound className="w-4 h-4 text-teal-700 shrink-0" />
                  <span>Office Staff Sign-In / ಕಚೇರಿ ಸಿಬ್ಬಂದಿ ಲಾಗಿನ್</span>
                </div>
                <p className="mt-1 text-xs text-slate-600 leading-snug text-center max-w-[40ch]">
                  Sign in with your Admin-issued username and password, or use
                  your verified Admin Google account.
                </p>

                {authError && (
                  <div
                    role="alert"
                    aria-live="polite"
                    className="mt-4 w-full p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 text-left space-y-2"
                  >
                    <p className="whitespace-pre-line leading-relaxed">{authError}</p>
                    {authError.includes('not yet enabled in Firebase Console') && (
                      <a
                        href={FIREBASE_AUTH_PROVIDERS_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center font-semibold text-red-800 underline underline-offset-2 hover:text-red-900"
                      >
                        Open Firebase Sign-in Method Settings →
                      </a>
                    )}
                  </div>
                )}

                <form
                  onSubmit={handlePasswordSignIn}
                  className="mt-4 sm:mt-5 w-full space-y-3.5 text-left"
                >
                  <div>
                    <label
                      htmlFor="staff-login-username"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Username / <span className="text-slate-600">ಬಳಕೆದಾರರ ಹೆಸರು</span>
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-400 font-mono select-none">
                        @
                      </span>
                      <input
                        id="staff-login-username"
                        name="username"
                        type="text"
                        required
                        autoComplete="username"
                        enterKeyHint="next"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        value={loginUsername}
                        onChange={(e) => setLoginUsername(e.target.value)}
                        onBlur={() => setLoginUsername((prev) => prev.trim())}
                        placeholder="1234567 or username / ಬಳಕೆದಾರರ ಹೆಸರು"
                        maxLength={VALIDATION_LIMITS.USERNAME_MAX}
                        disabled={signingInPassword || signingIn}
                        className="w-full h-10 pl-7 pr-3 text-base sm:text-sm font-mono bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:font-sans placeholder:text-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700 disabled:opacity-60"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="staff-login-password"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Password / <span className="text-slate-600">ಪಾಸ್‌ವರ್ಡ್</span>
                    </label>
                    <div className="relative">
                      <input
                        id="staff-login-password"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        enterKeyHint="go"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        onKeyDown={(e) =>
                          setCapsLockOn(e.getModifierState('CapsLock'))
                        }
                        onKeyUp={(e) =>
                          setCapsLockOn(e.getModifierState('CapsLock'))
                        }
                        onBlur={() => setCapsLockOn(false)}
                        placeholder="Enter password / ಪಾಸ್‌ವರ್ಡ್ ನಮೂದಿಸಿ"
                        disabled={signingInPassword || signingIn}
                        className="w-full h-10 pl-3 pr-11 text-base sm:text-sm bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700 disabled:opacity-60"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={
                          showPassword
                            ? 'Hide password / ಪಾಸ್‌ವರ್ಡ್ ಮರೆಮಾಡಿ'
                            : 'Show password / ಪಾಸ್‌ವರ್ಡ್ ತೋರಿಸಿ'
                        }
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 text-slate-500 hover:text-slate-800 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/40"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                    {capsLockOn && (
                      <p
                        role="status"
                        className="mt-1.5 px-2.5 py-1 text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg inline-block"
                      >
                        Caps Lock is ON · ಕ್ಯಾಪ್ಸ್ ಲಾಕ್ ಆನ್ ಆಗಿದೆ
                      </p>
                    )}
                    <p className="mt-1.5 text-[11px] text-slate-500 leading-snug">
                      Forgot username or password? Contact the Office Admin to reset.
                      <br />
                      ಬಳಕೆದಾರರ ಹೆಸರು ಅಥವಾ ಪಾಸ್‌ವರ್ಡ್ ಮರೆತಿದ್ದರೆ, ರೀಸೆಟ್ ಮಾಡಲು ಕಚೇರಿ
                      ಆಡಳಿತಾಧಿಕಾರಿಯನ್ನು ಸಂಪರ್ಕಿಸಿ.
                    </p>
                  </div>

                  <button
                    type="submit"
                    disabled={signingInPassword || signingIn}
                    className="mt-0.5 w-full min-h-11 py-2 px-4 bg-teal-800 hover:bg-teal-900 active:scale-[0.99] text-white text-sm font-semibold rounded-xl shadow-sm transition-all duration-150 disabled:opacity-60 flex items-center justify-center gap-2 text-center leading-snug focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
                  >
                    {signingInPassword
                      ? 'Signing in... / ಲಾಗಿನ್ ಆಗುತ್ತಿದೆ...'
                      : 'Sign In / ಸೈನ್ ಇನ್'}
                  </button>
                </form>

                <div className="my-3 w-full flex items-center gap-3">
                  <div className="flex-1 h-px bg-slate-200" />
                  <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    or / ಅಥವಾ
                  </span>
                  <div className="flex-1 h-px bg-slate-200" />
                </div>

                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={signingIn || signingInPassword}
                  className="w-full min-h-10 py-2 px-4 bg-white hover:bg-slate-50 active:scale-[0.99] text-slate-700 border border-slate-300 text-xs font-semibold rounded-xl transition-all duration-150 disabled:opacity-60 inline-flex items-center justify-center gap-1.5 text-center leading-snug focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
                >
                  {signingIn
                    ? 'Signing in... / ಲಾಗಿನ್ ಆಗುತ್ತಿದೆ...'
                    : 'Sign in with Google / ಗೂಗಲ್ ಮೂಲಕ ಸೈನ್ ಇನ್'}
                </button>

                <p className="mt-1.5 text-[11px] font-medium text-amber-800 text-center leading-snug">
                  Verified Admin email ID only · Other Google accounts are not allowed.
                  <br />
                  ಪರಿಶೀಲಿಸಿದ ಆಡಳಿತಾಧಿಕಾರಿ ಇಮೇಲ್ ಐಡಿ ಮಾತ್ರ · ಇತರ ಖಾತೆಗಳಿಗೆ ಅನುಮತಿ ಇಲ್ಲ.
                </p>

                <p className="mt-1.5 text-[11px] text-slate-500 leading-snug text-center max-w-[40ch]">
                  Staff accounts are created by the Office Administrator only.
                </p>

                <div className="mt-3 pt-3 border-t border-slate-200/80 w-full text-center">
                  {publicStatusEnabled ? (
                    <>
                      <p className="text-[11px] font-medium text-slate-600 mb-1.5">
                        Insured Person (IP)? Track your reimbursement bill without signing in:
                      </p>
                      <button
                        type="button"
                        onClick={() => setStatusLookup({ open: true, ip: '', serial: '' })}
                        className="w-full min-h-10 py-2 px-4 bg-teal-50 hover:bg-teal-100 text-teal-900 border border-teal-200 text-xs font-bold rounded-xl inline-flex items-center justify-center gap-2 text-center leading-snug transition-colors"
                      >
                        <Search className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                        <span>Check Bill Status / ಬಿಲ್ಲಿನ ಸ್ಥಿತಿ ಪರಿಶೀಲಿಸಿ</span>
                      </button>
                    </>
                  ) : (
                    <div className="px-3 py-2.5 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 leading-snug">
                      <p className="font-bold">
                        Online Bill Status Under Maintenance
                      </p>
                      <p className="text-amber-800">
                        ಆನ್‌ಲೈನ್ ಬಿಲ್ ಸ್ಥಿತಿ ಸೇವೆ ನಿರ್ವಹಣೆಯಲ್ಲಿದೆ
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </main>

        <footer className="border-t border-slate-200/70 bg-white/70 px-4 sm:px-8 py-2.5 sm:py-3 text-[11px] sm:text-xs text-slate-500 flex flex-col sm:flex-row items-center justify-between gap-1 text-center sm:text-left">
          <span className="hidden sm:inline font-medium text-slate-600">
            {OFFICE_INFO.dispensary} · {KANNADA_OFFICE_INFO.dispensary}
          </span>
          <span>
            {OFFICE_INFO.address} · {KANNADA_OFFICE_INFO.address}
          </span>
        </footer>
      </div>
    );
  }

  const handleSafeSignOut = () => {
    clearSensitiveLocalData();
    void signOut(auth);
  };

  const staffAlias = isStaffAliasEmail(user.email);

  if (!user.emailVerified && !staffAlias) {
    return (
      <div className="min-h-[100dvh] bg-slate-50 flex items-center justify-center p-6">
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
                Verified Email Required / ಪರಿಶೀಲಿಸಿದ ಇಮೇಲ್ ಅಗತ್ಯವಿದೆ
              </h1>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                Your account ({user.email || 'unknown email'}) does not have a
                verified email address. Only the verified authorized email ID is
                allowed to sign in with Google.
              </p>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                ಈ ಖಾತೆಯ ಇಮೇಲ್ ವಿಳಾಸ ಪರಿಶೀಲಿಸಲ್ಪಟ್ಟಿಲ್ಲ. ಪರಿಶೀಲಿಸಿದ ಅಧಿಕೃತ ಇಮೇಲ್
                ಐಡಿ ಮೂಲಕ ಮಾತ್ರ ಗೂಗಲ್ ಸೈನ್ ಇನ್ ಮಾಡಬಹುದು.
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
              <span>Logout</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const adminMatch = isBootstrappedAdmin(user.email);

  if (!adminMatch && !staffAlias) {
    return (
      <div className="min-h-[100dvh] bg-slate-50 flex items-center justify-center p-6">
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
                Access Denied / ಪ್ರವೇಶ ನಿರಾಕರಿಸಲಾಗಿದೆ
              </h1>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                Google Sign-In is allowed only for the verified Office
                Administrator email ID. Your account (
                <span className="font-mono text-slate-800">
                  {user.email || 'unknown email'}
                </span>
                ) is not allowed. Office staff must use Username &amp; Password.
              </p>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                ಗೂಗಲ್ ಸೈನ್ ಇನ್ ಕೇವಲ ಪರಿಶೀಲಿಸಿದ ಕಚೇರಿ ಆಡಳಿತಾಧಿಕಾರಿ ಇಮೇಲ್ ಐಡಿಗೆ
                ಮಾತ್ರ ಅನುಮತಿ ಇದೆ. ಇತರ ಖಾತೆಗಳಿಗೆ ಅನುಮತಿ ಇಲ್ಲ.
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
              <span>Logout</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (profileLoadError) {
    return (
      <div className="min-h-[100dvh] bg-slate-50 flex items-center justify-center p-6">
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
              <span>Logout</span>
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
      <div className="min-h-[100dvh] bg-slate-50 flex items-center justify-center p-6">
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
              <span>Logout</span>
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

  if (staffAlias && !profile) {
    return (
      <div className="min-h-[100dvh] bg-slate-50 flex items-center justify-center p-6">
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
                Access Denied — Contact Office Administrator
              </h1>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                This login account does not have an active office profile. Ask
                the Office Administrator to verify or recreate your staff login.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={handleSafeSignOut}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Logout</span>
            </button>
            {onRetryProfile && (
              <button
                type="button"
                onClick={onRetryProfile}
                className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh Status</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-slate-50 flex items-center justify-center p-6">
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
                ? 'Administrator (Full BILL RECEIVE & VERIFIER Access)'
                : 'Office Staff (BILL RECEIVE)'}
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
            <span>Logout</span>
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
                onChange={(e) => setDisplayName(e.target.value.toUpperCase())}
                placeholder="e.g. DR. ISMAIL AHMED"
                maxLength={VALIDATION_LIMITS.DISPLAY_NAME_MAX}
                className="w-full px-3 py-2 text-sm uppercase border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Designation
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
