import React, { useEffect, useState } from 'react';
import { User, signInWithPopup, signOut } from 'firebase/auth';
import {
  ArrowRight,
  Clock,
  Eye,
  EyeOff,
  LogOut,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  WifiOff,
} from 'lucide-react';
import { useNudi } from '../contexts/NudiContext';
import { clearSensitiveLocalData, useSecurity } from '../contexts/SecurityContext';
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

type LoginTab = 'staff' | 'admin';

const GoogleMark: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    aria-hidden="true"
    className={className}
  >
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3h3.86c2.26-2.08 3.56-5.15 3.56-8.87Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A12 12 0 0 0 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.27 14.29a7.17 7.17 0 0 1 0-4.58V6.62H1.29a12 12 0 0 0 0 10.76l3.98-3.09Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75Z"
    />
  </svg>
);

const SecondaryAuthShell: React.FC<{
  children: React.ReactNode;
  maxWidthClass?: string;
}> = ({ children, maxWidthClass = 'max-w-lg' }) => {
  const { officeEn } = useNudi();
  return (
    <div className="min-h-[100dvh] app-canvas-bg flex items-center justify-center p-4 sm:p-6">
      <div
        className={`w-full ${maxWidthClass} bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_20px_50px_-24px_rgba(15,23,42,0.18)]`}
      >
        <div className="bg-teal-800 px-5 py-3.5 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-white p-1 shrink-0 flex items-center justify-center">
            <img
              src={OFFICE_INFO.logoPath}
              alt="ESIS Medical Services Karnataka Logo"
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-white truncate tracking-tight">
              {officeEn.dispensary}
            </p>
            <p className="text-[11px] text-white/80 truncate">
              {officeEn.government}
            </p>
          </div>
        </div>
        <div className="p-6 sm:p-7">{children}</div>
      </div>
    </div>
  );
};

export const AuthGate: React.FC<AuthGateProps> = ({
  user,
  profile,
  authReady,
  profileLoadError,
  onRetryProfile,
  onProfileSaved,
}) => {
  const { uiLang, setUiLang, bi, t, officeEn, officeKn } = useNudi();
  const { logoutNotice, clearLogoutNotice } = useSecurity();
  const [loginTab, setLoginTab] = useState<LoginTab>('staff');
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
      <div className="min-h-[100dvh] app-canvas-bg flex items-center justify-center p-6">
        <div className="w-full max-w-xs bg-white border border-slate-200 rounded-2xl p-7 text-center space-y-3 shadow-sm">
          <img
            src={OFFICE_INFO.logoPath}
            alt="ESIS Logo"
            referrerPolicy="no-referrer"
            className="w-12 h-12 mx-auto object-contain"
          />
          <div>
            <p className="text-sm font-bold text-slate-900 font-display">
              {officeEn.dispensary}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {bi('Opening workspace...', 'ಕಾರ್ಯಕ್ಷೇತ್ರ ತೆರೆಯಲಾಗುತ್ತಿದೆ...')}
            </p>
          </div>
        </div>
      </div>
    );
  }

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    clearLogoutNotice();
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const signedInUser = cred.user;
      if (!signedInUser.emailVerified) {
        clearSensitiveLocalData();
        await signOut(auth);
        setAuthError(
          bi(
            'Access denied. Only a verified Google email ID is allowed to sign in.',
            'ಪ್ರವೇಶ ನಿರಾಕರಿಸಲಾಗಿದೆ. ಪರಿಶೀಲಿಸಿದ ಗೂಗಲ್ ಇಮೇಲ್ ಐಡಿ ಮೂಲಕ ಮಾತ್ರ ಸೈನ್ ಇನ್ ಮಾಡಲು ಅನುಮತಿ ಇದೆ.',
            '\n'
          )
        );
        return;
      }
      if (!isBootstrappedAdmin(signedInUser.email)) {
        clearSensitiveLocalData();
        await signOut(auth);
        setAuthError(
          bi(
            'This Google account is not allowed. Google Sign-In is restricted strictly to the verified Office Administrator email ID. Staff must sign in with Username & Password.',
            'ಈ ಗೂಗಲ್ ಖಾತೆಗೆ ಅನುಮತಿ ಇಲ್ಲ. ಗೂಗಲ್ ಸೈನ್ ಇನ್ ಕೇವಲ ಪರಿಶೀಲಿಸಿದ ಕಚೇರಿ ಆಡಳಿತಾಧಿಕಾರಿ ಇಮೇಲ್ ಐಡಿಗೆ ಮಾತ್ರ ಸೀಮಿತವಾಗಿದೆ. ಸಿಬ್ಬಂದಿ ಬಳಕೆದಾರರ ಹೆಸರು ಮತ್ತು ಪಾಸ್‌ವರ್ಡ್ ಬಳಸಿ ಲಾಗಿನ್ ಆಗಿ.',
            '\n'
          )
        );
        return;
      }
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request'
      ) {
        setAuthError(null);
      } else if (code === 'auth/popup-blocked') {
        setAuthError(
          bi(
            'Popup was blocked by Google Chrome. Click the popup-blocked icon in the Chrome address bar, allow popups for this site, and try again.',
            'ಗೂಗಲ್ ಕ್ರೋಮ್ ಪಾಪ್‌ಅಪ್ ತಡೆದಿದೆ. ಅಡ್ರೆಸ್ ಬಾರ್‌ನಲ್ಲಿ ಪಾಪ್‌ಅಪ್ ಅನುಮತಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
            '\n'
          )
        );
      } else {
        setAuthError(
          err instanceof Error
            ? err.message
            : bi(
                'Unable to complete sign-in. Please allow popups and try again.',
                'ಸೈನ್ ಇನ್ ಪೂರ್ಣಗೊಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
                '\n'
              )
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
        err instanceof Error ? err.message : 'Invalid username or password.'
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

    const busy = signingInPassword || signingIn;

    return (
      <div className="min-h-[100dvh] app-canvas-bg flex flex-col justify-center px-3 py-4 sm:px-6 sm:py-8 overflow-x-hidden">
        {/* Minimal top-right utility controls (no repeated office name) */}
        <div className="w-full max-w-[440px] lg:max-w-[920px] mx-auto mb-3 flex items-center justify-end gap-2">
          <PWAInstallButton />
          <div
            role="group"
            aria-label="Language mode"
            className="inline-flex items-center p-0.5 bg-white border border-slate-200 rounded-lg"
          >
            {(
              [
                { id: 'en' as const, label: 'EN', title: 'English' },
                { id: 'kn' as const, label: 'ಕನ್ನಡ', title: 'Kannada' },
                { id: 'both' as const, label: 'Both', title: 'English & Kannada' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                title={opt.title}
                aria-pressed={uiLang === opt.id}
                onClick={() => setUiLang(opt.id)}
                className={`px-2.5 py-1.5 min-h-[34px] text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  uiLang === opt.id
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Single Split-Screen Login Card */}
        <main className="w-full max-w-[440px] lg:max-w-[920px] mx-auto bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_24px_60px_-28px_rgba(15,23,42,0.22)]">
          <div className="lg:grid lg:grid-cols-[0.95fr_1.05fr] items-stretch">
            {/* Left Official Crest Panel */}
            <section className="bg-gradient-to-br from-teal-800 via-teal-800 to-teal-950 text-white px-5 py-5 sm:px-7 sm:py-6 lg:px-9 lg:py-9 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-3.5 lg:flex-col lg:items-start lg:gap-5">
                  <div className="w-12 h-12 sm:w-14 sm:h-14 lg:w-16 lg:h-16 rounded-2xl bg-white p-1.5 shrink-0 flex items-center justify-center shadow-sm">
                    <img
                      src={OFFICE_INFO.logoPath}
                      alt="ESIS Medical Services Karnataka Logo"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs font-medium text-white/80 leading-snug">
                      {bi(
                        officeEn.government,
                        officeKn.government
                      )}
                    </p>
                    <h1 className="text-sm sm:text-base lg:text-xl font-bold tracking-tight leading-snug text-white font-display">
                      {bi(officeEn.dispensary, officeKn.dispensary)}
                    </h1>
                    {uiLang === 'en' && (
                      <p className="text-[11px] text-white/75 leading-snug">
                        {officeKn.dispensary}
                      </p>
                    )}
                    <p className="text-xs text-white/80 leading-snug">
                      {bi(officeEn.title, officeKn.title)}
                    </p>
                  </div>
                </div>

                {/* Desktop workflow overview & office address */}
                <div className="hidden lg:block mt-7 pt-6 border-t border-white/15 space-y-3">
                  <p className="text-xs font-semibold text-white/95">
                    {t(
                      'auth.portalTitle',
                      'Medical Reimbursement Portal',
                      'ವೈದ್ಯಕೀಯ ಮರುಪಾವತಿ ಪೋರ್ಟಲ್'
                    )}
                  </p>
                  <ol className="space-y-2 text-xs text-white/80">
                    <li className="flex items-center gap-2.5">
                      <span className="font-mono text-[11px] font-semibold text-white/90 tabular-nums w-5">
                        01.
                      </span>
                      <span>
                        {bi(
                          'Receive bills & print IP acknowledgement',
                          'ಬಿಲ್ ಸ್ವೀಕಾರ ಮತ್ತು ಸ್ವೀಕೃತಿ ಚೀಟಿ ಮುದ್ರಣ'
                        )}
                      </span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <span className="font-mono text-[11px] font-semibold text-white/90 tabular-nums w-5">
                        02.
                      </span>
                      <span>
                        {bi(
                          'Verify claims & prepare DC Bill statements',
                          'ಪರಿಶೀಲನೆ ಮತ್ತು ಡಿ.ಸಿ ಬಿಲ್ ತಯಾರಿಕೆ'
                        )}
                      </span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <span className="font-mono text-[11px] font-semibold text-white/90 tabular-nums w-5">
                        03.
                      </span>
                      <span>
                        {bi(
                          'Payment annexure, UTR tracking & MIS reports',
                          'ಪಾವತಿ ಅನುಬಂಧ, UTR ಟ್ರ್ಯಾಕಿಂಗ್ ಮತ್ತು MIS ವರದಿ'
                        )}
                      </span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <span className="font-mono text-[11px] font-semibold text-white/90 tabular-nums w-5">
                        04.
                      </span>
                      <span>
                        {bi(
                          'Office bills, attendance & statutory registers',
                          'ಕಚೇರಿ ಬಿಲ್‌ಗಳು, ಹಾಜರಾತಿ ಮತ್ತು ರಿಜಿಸ್ಟರ್‌ಗಳು'
                        )}
                      </span>
                    </li>
                  </ol>
                  <p className="pt-3 text-[11px] text-white/65 leading-relaxed">
                    {bi(officeEn.address, officeKn.address)}
                  </p>
                </div>
              </div>

              {/* Desktop-only Public Bill Status CTA (single button on desktop) */}
              <div className="hidden lg:block mt-7 pt-5 border-t border-white/15">
                {publicStatusEnabled ? (
                  <button
                    type="button"
                    onClick={() =>
                      setStatusLookup({ open: true, ip: '', serial: '' })
                    }
                    className="w-full min-h-[44px] px-4 py-2.5 bg-white/10 hover:bg-white/20 border border-white/25 text-white text-xs font-semibold rounded-xl flex items-center justify-between gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <Search className="w-4 h-4 shrink-0" />
                      <span className="truncate">
                        {t(
                          'auth.checkBillStatus',
                          'Check Bill Status (Insured Person)',
                          'ಬಿಲ್ಲಿನ ಸ್ಥಿತಿ ಪರಿಶೀಲಿಸಿ (ವಿಮಾದಾರರು)'
                        )}
                      </span>
                    </span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </button>
                ) : (
                  <p className="text-xs font-medium text-white/80 leading-snug">
                    {bi(
                      'Official Staff Workspace · Authorised Access Only',
                      'ಅಧಿಕೃತ ಸಿಬ್ಬಂದಿ ಕಾರ್ಯಕ್ಷೇತ್ರ · ಅಧಿಕೃತ ಪ್ರವೇಶ ಮಾತ್ರ'
                    )}
                  </p>
                )}
              </div>
            </section>

            {/* Right Sign-In Form Panel */}
            <section className="px-5 py-6 sm:px-8 sm:py-7 lg:px-10 lg:py-9 flex flex-col justify-center bg-white">
              <div className="space-y-1">
                <h2 className="text-lg sm:text-xl font-bold text-slate-900 font-display tracking-tight">
                  {t('auth.heading', 'Sign in to your account', 'ನಿಮ್ಮ ಖಾತೆಗೆ ಲಾಗಿನ್ ಆಗಿ')}
                </h2>
                <p className="text-xs text-slate-500">
                  {t(
                    'auth.subtitle',
                    'Select Staff or Administrator login to continue.',
                    'ಮುಂದುವರಿಯಲು ಸಿಬ್ಬಂದಿ ಅಥವಾ ಆಡಳಿತಾಧಿಕಾರಿ ಲಾಗಿನ್ ಆಯ್ಕೆಮಾಡಿ.'
                  )}
                </p>
              </div>

              {/* Tab Switcher: Staff Login | Admin Login */}
              <div
                role="tablist"
                aria-label="Login type"
                className="mt-5 grid grid-cols-2 gap-1 p-1 bg-slate-100 border border-slate-200/80 rounded-xl"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={loginTab === 'staff'}
                  onClick={() => {
                    setLoginTab('staff');
                    setAuthError(null);
                  }}
                  className={`min-h-[40px] px-3 py-2 text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                    loginTab === 'staff'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('auth.staffTab', 'Staff Login', 'ಸಿಬ್ಬಂದಿ ಲಾಗಿನ್')}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={loginTab === 'admin'}
                  onClick={() => {
                    setLoginTab('admin');
                    setAuthError(null);
                  }}
                  className={`min-h-[40px] px-3 py-2 text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                    loginTab === 'admin'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('auth.adminTab', 'Admin Login', 'ಆಡಳಿತ ಲಾಗಿನ್')}</span>
                </button>
              </div>

              {logoutNotice && (
                <div
                  role="status"
                  aria-live="polite"
                  className="mt-4 p-3 bg-amber-50 border border-amber-300 rounded-xl text-xs text-amber-900 flex items-start justify-between gap-2"
                >
                  <p className="leading-relaxed">
                    {logoutNotice === 'app_updated'
                      ? bi(
                          'App was updated. For security, Admin was signed out automatically — please sign in again with Double Verification.',
                          'ಆ್ಯಪ್ ಅಪ್‌ಡೇಟ್ ಆಗಿದೆ. ಭದ್ರತೆಗಾಗಿ ಆಡಳಿತ ಖಾತೆಯನ್ನು ಸ್ವಯಂ ಲಾಗ್‌ಔಟ್ ಮಾಡಲಾಗಿದೆ — ದಯವಿಟ್ಟು ದ್ವಿ-ದೃಢೀಕರಣದೊಂದಿಗೆ ಮತ್ತೆ ಲಾಗಿನ್ ಆಗಿ.'
                        )
                      : bi(
                          'Admin session logged out after 10 minutes of inactivity. Please sign in again with Double Verification.',
                          '10 ನಿಮಿಷ ಬಳಸದ ಕಾರಣ ಆಡಳಿತ ಖಾತೆಯನ್ನು ಲಾಗ್‌ಔಟ್ ಮಾಡಲಾಗಿದೆ. ದಯವಿಟ್ಟು ದ್ವಿ-ದೃಢೀಕರಣದೊಂದಿಗೆ ಮತ್ತೆ ಲಾಗಿನ್ ಆಗಿ.'
                        )}
                  </p>
                  <button
                    type="button"
                    onClick={clearLogoutNotice}
                    className="shrink-0 text-[11px] font-semibold text-amber-800 hover:underline"
                  >
                    {bi('OK', 'ಸರಿ')}
                  </button>
                </div>
              )}

              {authError && (
                <div
                  role="alert"
                  aria-live="polite"
                  className="mt-4 p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 space-y-2"
                >
                  <p className="whitespace-pre-line leading-relaxed">{authError}</p>
                  {authError.includes('not yet enabled in Firebase Console') && (
                    <a
                      href={FIREBASE_AUTH_PROVIDERS_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center font-semibold text-red-800 underline underline-offset-2 hover:text-red-900"
                    >
                      Open Firebase Sign-in Method Settings
                    </a>
                  )}
                </div>
              )}

              {loginTab === 'staff' ? (
                <form
                  onSubmit={handlePasswordSignIn}
                  className="mt-5 space-y-4"
                >
                  <div>
                    <label
                      htmlFor="staff-login-username"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      {t('auth.username', 'Username', 'ಬಳಕೆದಾರರ ಹೆಸರು')}
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400 font-mono select-none">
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
                        placeholder={bi(
                          '7-digit ID or username',
                          '7 ಅಂಕಿಯ ಐಡಿ ಅಥವಾ ಹೆಸರು'
                        )}
                        maxLength={VALIDATION_LIMITS.USERNAME_MAX}
                        disabled={busy}
                        className="w-full h-11 pl-8 pr-3 text-base sm:text-sm font-mono bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:font-sans placeholder:text-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700 disabled:opacity-60"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="staff-login-password"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      {t('auth.password', 'Password', 'ಪಾಸ್‌ವರ್ಡ್')}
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
                        placeholder={bi(
                          'Enter password',
                          'ಪಾಸ್‌ವರ್ಡ್ ನಮೂದಿಸಿ'
                        )}
                        disabled={busy}
                        className="w-full h-11 pl-3.5 pr-11 text-base sm:text-sm bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700 disabled:opacity-60"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={
                          showPassword
                            ? bi('Hide password', 'ಪಾಸ್‌ವರ್ಡ್ ಮರೆಮಾಡಿ')
                            : bi('Show password', 'ಪಾಸ್‌ವರ್ಡ್ ತೋರಿಸಿ')
                        }
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 inline-flex items-center justify-center text-slate-500 hover:text-slate-800 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/40"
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
                        className="mt-1.5 text-xs font-medium text-amber-800"
                      >
                        {bi('Caps Lock is ON', 'ಕ್ಯಾಪ್ಸ್ ಲಾಕ್ ಆನ್ ಆಗಿದೆ')}
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[44px] py-2.5 px-4 bg-teal-800 hover:bg-teal-900 active:scale-[0.99] text-white text-sm font-semibold rounded-xl shadow-sm transition-all duration-150 disabled:opacity-60 flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
                  >
                    <span>
                      {signingInPassword
                        ? bi('Signing in...', 'ಲಾಗಿನ್ ಆಗುತ್ತಿದೆ...')
                        : t('auth.signIn', 'Sign In', 'ಸೈನ್ ಇನ್')}
                    </span>
                  </button>

                  <p className="text-xs text-slate-500 leading-relaxed text-center pt-1">
                    {t(
                      'auth.forgotHelp',
                      'Forgot password? Contact the Office Administrator to reset.',
                      'ಪಾಸ್‌ವರ್ಡ್ ಮರೆತಿದ್ದರೆ, ರೀಸೆಟ್ ಮಾಡಲು ಕಚೇರಿ ಆಡಳಿತಾಧಿಕಾರಿಯನ್ನು ಸಂಪರ್ಕಿಸಿ.'
                    )}
                  </p>
                </form>
              ) : (
                <div className="mt-5 space-y-4">
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
                    <p className="text-xs font-semibold text-slate-900">
                      {bi(
                        'Verified Office Administrator Only',
                        'ಪರಿಶೀಲಿಸಿದ ಕಚೇರಿ ಆಡಳಿತಾಧಿಕಾರಿ ಮಾತ್ರ'
                      )}
                    </p>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {bi(
                        'Use your authorized Google account. Other Google accounts cannot access this portal.',
                        'ನಿಮ್ಮ ಅಧಿಕೃತ ಗೂಗಲ್ ಖಾತೆಯನ್ನು ಬಳಸಿ. ಇತರ ಗೂಗಲ್ ಖಾತೆಗಳಿಗೆ ಪ್ರವೇಶವಿಲ್ಲ.'
                      )}
                    </p>
                    <p className="pt-1 text-[11px] font-medium text-teal-800 leading-relaxed">
                      {bi(
                        '2-Step Double Login required every time · Auto-logout on app updates & after 10 min idle.',
                        'ಪ್ರತಿ ಬಾರಿ 2-ಹಂತದ ದ್ವಿ-ಲಾಗಿನ್ ಕಡ್ಡಾಯ · ಆ್ಯಪ್ ಅಪ್‌ಡೇಟ್ ಮತ್ತು 10 ನಿಮಿಷ ಬಳಸದಿದ್ದಾಗ ಸ್ವಯಂ ಲಾಗ್‌ಔಟ್.'
                      )}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    disabled={busy}
                    className="w-full min-h-[44px] py-2.5 px-4 bg-white hover:bg-slate-50 active:scale-[0.99] text-slate-800 border border-slate-300 text-sm font-semibold rounded-xl shadow-sm transition-all duration-150 disabled:opacity-60 inline-flex items-center justify-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
                  >
                    <GoogleMark className="w-4 h-4 shrink-0" />
                    <span>
                      {signingIn
                        ? bi('Signing in...', 'ಲಾಗಿನ್ ಆಗುತ್ತಿದೆ...')
                        : t('auth.googleSignIn', 'Continue with Google', 'ಗೂಗಲ್ ಮೂಲಕ ಮುಂದುವರಿಯಿರಿ')}
                    </span>
                  </button>

                  <p className="text-xs text-slate-500 text-center leading-relaxed">
                    {bi(
                      'Office staff should switch to Staff Login and use their assigned username & password.',
                      'ಕಚೇರಿ ಸಿಬ್ಬಂದಿ ಸಿಬ್ಬಂದಿ ಲಾಗಿನ್ ಟ್ಯಾಬ್‌ನಲ್ಲಿ ಬಳಕೆದಾರರ ಹೆಸರು ಮತ್ತು ಪಾಸ್‌ವರ್ಡ್ ಬಳಸಿ.'
                    )}
                  </p>
                </div>
              )}

              {/* Mobile/Tablet-only Public Bill Status button (single CTA per viewport) */}
              <div className="lg:hidden mt-6 pt-5 border-t border-slate-200">
                {publicStatusEnabled ? (
                  <button
                    type="button"
                    onClick={() =>
                      setStatusLookup({ open: true, ip: '', serial: '' })
                    }
                    className="w-full min-h-[44px] px-4 py-2.5 bg-teal-50 hover:bg-teal-100 text-teal-900 border border-teal-200 text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <Search className="w-4 h-4 text-teal-700 shrink-0" />
                    <span>
                      {t(
                        'auth.checkBillStatus',
                        'Check Bill Status (Insured Person)',
                        'ಬಿಲ್ಲಿನ ಸ್ಥಿತಿ ಪರಿಶೀಲಿಸಿ (ವಿಮಾದಾರರು)'
                      )}
                    </span>
                  </button>
                ) : (
                  <p className="text-center text-xs font-medium text-slate-600 leading-snug">
                    {bi(
                      'Official Staff Workspace · Authorised Access Only',
                      'ಅಧಿಕೃತ ಸಿಬ್ಬಂದಿ ಕಾರ್ಯಕ್ಷೇತ್ರ · ಅಧಿಕೃತ ಪ್ರವೇಶ ಮಾತ್ರ'
                    )}
                  </p>
                )}
                <p className="mt-3 text-center text-[11px] text-slate-500 leading-snug">
                  {bi(officeEn.address, officeKn.address)}
                </p>
              </div>
            </section>
          </div>
        </main>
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
      <SecondaryAuthShell>
        <div className="space-y-5">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-base sm:text-lg font-bold text-slate-900">
                {bi('Verified Email Required', 'ಪರಿಶೀಲಿಸಿದ ಇಮೇಲ್ ಅಗತ್ಯವಿದೆ')}
              </h1>
              <p className="text-xs text-slate-600 leading-relaxed">
                {bi(
                  `Your account (${user.email || 'unknown email'}) does not have a verified email address. Only the verified authorized email ID is allowed to sign in with Google.`,
                  'ಈ ಖಾತೆಯ ಇಮೇಲ್ ವಿಳಾಸ ಪರಿಶೀಲಿಸಲ್ಪಟ್ಟಿಲ್ಲ. ಪರಿಶೀಲಿಸಿದ ಅಧಿಕೃತ ಇಮೇಲ್ ಐಡಿ ಮೂಲಕ ಮಾತ್ರ ಗೂಗಲ್ ಸೈನ್ ಇನ್ ಮಾಡಬಹುದು.',
                  '\n'
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={handleSafeSignOut}
              className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 inline-flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{t('common.logout', 'Logout', 'ಲಾಗ್‌ಔಟ್')}</span>
            </button>
          </div>
        </div>
      </SecondaryAuthShell>
    );
  }

  const adminMatch = isBootstrappedAdmin(user.email);

  if (!adminMatch && !staffAlias) {
    return (
      <SecondaryAuthShell>
        <div className="space-y-5">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-base sm:text-lg font-bold text-slate-900">
                {bi('Access Denied', 'ಪ್ರವೇಶ ನಿರಾಕರಿಸಲಾಗಿದೆ')}
              </h1>
              <p className="text-xs text-slate-600 leading-relaxed">
                Google Sign-In is allowed only for the verified Office
                Administrator email ID. Your account (
                <span className="font-mono text-slate-800">
                  {user.email || 'unknown email'}
                </span>
                ) is not allowed. Office staff must use Username &amp; Password.
              </p>
              {uiLang !== 'en' && (
                <p className="text-xs text-slate-600 leading-relaxed">
                  ಗೂಗಲ್ ಸೈನ್ ಇನ್ ಕೇವಲ ಪರಿಶೀಲಿಸಿದ ಕಚೇರಿ ಆಡಳಿತಾಧಿಕಾರಿ ಇಮೇಲ್ ಐಡಿಗೆ
                  ಮಾತ್ರ ಅನುಮತಿ ಇದೆ. ಇತರ ಖಾತೆಗಳಿಗೆ ಅನುಮತಿ ಇಲ್ಲ.
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={handleSafeSignOut}
              className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 inline-flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{t('common.logout', 'Logout', 'ಲಾಗ್‌ಔಟ್')}</span>
            </button>
          </div>
        </div>
      </SecondaryAuthShell>
    );
  }

  if (profileLoadError) {
    return (
      <SecondaryAuthShell>
        <div className="space-y-5">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 shrink-0">
              <WifiOff className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-base sm:text-lg font-bold text-slate-900">
                {bi('Unable to Connect to Server', 'ಸರ್ವರ್ ಸಂಪರ್ಕ ಸಾಧ್ಯವಾಗಲಿಲ್ಲ')}
              </h1>
              <p className="text-xs text-slate-600 leading-relaxed">
                Signed in as {user.email}, but Cloud Firestore did not respond
                in time. Check your internet connection or network proxy and
                retry.
              </p>
            </div>
          </div>

          <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 break-words">
            {profileLoadError}
          </div>

          <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={handleSafeSignOut}
              className="min-h-[40px] px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{t('common.logout', 'Logout', 'ಲಾಗ್‌ಔಟ್')}</span>
            </button>
            {onRetryProfile && (
              <button
                type="button"
                onClick={onRetryProfile}
                className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{bi('Retry Connection', 'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ')}</span>
              </button>
            )}
          </div>
        </div>
      </SecondaryAuthShell>
    );
  }

  if (profile && !profile.active) {
    return (
      <SecondaryAuthShell>
        <div className="space-y-5">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-teal-50 border border-teal-200 text-teal-700 shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-base sm:text-lg font-bold text-slate-900">
                {bi('Account Pending Admin Approval', 'ಖಾತೆ ಅನುಮೋದನೆ ಬಾಕಿಯಿದೆ')}
              </h1>
              <p className="text-xs text-slate-600 leading-relaxed">
                Your office profile has been registered, but access to patient
                claims and bank details is restricted until an Office
                Administrator activates your account.
              </p>
            </div>
          </div>

          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-2">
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

          <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={handleSafeSignOut}
              className="min-h-[40px] px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{t('common.logout', 'Logout', 'ಲಾಗ್‌ಔಟ್')}</span>
            </button>
            {onRetryProfile && (
              <button
                type="button"
                onClick={onRetryProfile}
                className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{bi('Check Status', 'ಸ್ಥಿತಿ ಪರಿಶೀಲಿಸಿ')}</span>
              </button>
            )}
          </div>
        </div>
      </SecondaryAuthShell>
    );
  }

  if (staffAlias && !profile) {
    return (
      <SecondaryAuthShell>
        <div className="space-y-5">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-base sm:text-lg font-bold text-slate-900">
                {bi(
                  'Access Denied — Contact Office Administrator',
                  'ಪ್ರವೇಶ ನಿರಾಕರಿಸಲಾಗಿದೆ — ಆಡಳಿತಾಧಿಕಾರಿಯನ್ನು ಸಂಪರ್ಕಿಸಿ'
                )}
              </h1>
              <p className="text-xs text-slate-600 leading-relaxed">
                This login account does not have an active office profile. Ask
                the Office Administrator to verify or recreate your staff login.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={handleSafeSignOut}
              className="min-h-[40px] px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{t('common.logout', 'Logout', 'ಲಾಗ್‌ಔಟ್')}</span>
            </button>
            {onRetryProfile && (
              <button
                type="button"
                onClick={onRetryProfile}
                className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{bi('Refresh Status', 'ಮತ್ತೆ ಪರಿಶೀಲಿಸಿ')}</span>
              </button>
            )}
          </div>
        </div>
      </SecondaryAuthShell>
    );
  }

  return (
    <SecondaryAuthShell maxWidthClass="max-w-xl">
      <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <p className="text-xs font-semibold text-teal-700">
            First-Time Setup
          </p>
          <h1 className="mt-1 text-lg sm:text-xl font-bold text-slate-900">
            Confirm Your Office Username
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Signed in as {user.email} ·{' '}
            {adminMatch
              ? 'Administrator (Full BILL RECEIVE & VERIFIER Access)'
              : 'Office Staff (BILL RECEIVE)'}
          </p>
          {!adminMatch && (
            <p className="mt-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              Your profile will be created as Pending Approval until an Office
              Administrator activates your account.
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={handleSafeSignOut}
          className="px-3 py-2 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Logout</span>
        </button>
      </div>

      <form onSubmit={handleProfileSubmit} className="mt-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Office Username
            </label>
            <div className="relative">
              <span className="absolute left-3 top-2.5 text-sm text-slate-400 font-mono">
                @
              </span>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. ismail.ahmed"
                maxLength={VALIDATION_LIMITS.USERNAME_MAX}
                className="w-full h-10 pl-7 pr-3 text-base sm:text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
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
              className="w-full h-10 px-3 text-base sm:text-sm uppercase border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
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
            className="w-full h-10 px-3 text-base sm:text-sm border border-slate-200 rounded-lg"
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
            className="w-full h-10 px-3 text-base sm:text-sm border border-slate-200 rounded-lg"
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
            className="min-h-[42px] px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            {savingProfile
              ? 'Saving Office Profile...'
              : 'Save & Enter Workspace'}
          </button>
        </div>
      </form>
    </SecondaryAuthShell>
  );
};
