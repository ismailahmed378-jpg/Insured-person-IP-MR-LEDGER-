import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  Timestamp,
  where,
} from 'firebase/firestore';
import {
  Banknote,
  BarChart3,
  ClipboardCheck,
  ClipboardList,
  FilePlus2,
  GraduationCap,
  Landmark,
  LogOut,
  Menu,
  Plus,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import { AuthGate } from './components/AuthGate';
import { ClaimsQueueView } from './components/ClaimsQueueView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Nudi6Toolbar } from './components/NudiInput';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PublicBillStatusView } from './components/PublicBillStatusView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SecurityShieldOverlay } from './components/SecurityShieldOverlay';
import { SecurityToolbarControl } from './components/SecurityToolbarControl';
import { ThemeToolbarControl } from './components/ThemeToolbarControl';
import { ConfirmProvider } from './contexts/ConfirmContext';
import { NudiProvider, useNudi } from './contexts/NudiContext';
import { SecurityProvider, useSecurity } from './contexts/SecurityContext';
import { ThemeProvider, useTheme } from './contexts/ThemeContext';
import { auth, db, formatFriendlyError } from './lib/firebase';

const CHUNK_RELOAD_KEY = 'rxclaim_chunk_reload_at';

function isDynamicImportError(err: unknown): boolean {
  const msg =
    err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  return (
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('Loading chunk') ||
    msg.includes('error loading dynamically imported module')
  );
}

function lazyWithRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>
): React.LazyExoticComponent<T> {
  return React.lazy(async () => {
    try {
      return await factory();
    } catch (firstErr) {
      if (!isDynamicImportError(firstErr)) throw firstErr;
      // Retry once after a short delay in case the dev server was restarting
      await new Promise((resolve) => setTimeout(resolve, 350));
      try {
        return await factory();
      } catch (secondErr) {
        if (isDynamicImportError(secondErr)) {
          try {
            const lastReload = Number(
              window.sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0'
            );
            // Prevent reload loops: only auto-reload if we haven't done so in the last 10s
            if (Date.now() - lastReload > 10000) {
              window.sessionStorage.setItem(
                CHUNK_RELOAD_KEY,
                String(Date.now())
              );
              window.location.reload();
              return new Promise<{ default: T }>(() => {});
            }
          } catch {
            // Fall through and let ErrorBoundary show the reload button
          }
        }
        throw secondErr;
      }
    }
  });
}

const BankDirectoryView = lazyWithRetry(() =>
  import('./components/BankDirectoryView').then((m) => ({
    default: m.BankDirectoryView,
  }))
);
const BillIntakeView = lazyWithRetry(() =>
  import('./components/BillIntakeView').then((m) => ({
    default: m.BillIntakeView,
  }))
);
const ClaimDetailWorkbench = lazyWithRetry(() =>
  import('./components/ClaimDetailWorkbench').then((m) => ({
    default: m.ClaimDetailWorkbench,
  }))
);
const PaymentSectionView = lazyWithRetry(() =>
  import('./components/PaymentSectionView').then((m) => ({
    default: m.PaymentSectionView,
  }))
);
const loadPharmacistCaseWorkView = () =>
  import('./components/PharmacistCaseWorkView').then((m) => ({
    default: m.PharmacistCaseWorkView,
  }));
const loadReportsView = () =>
  import('./components/ReportsView').then((m) => ({
    default: m.ReportsView,
  }));

const PharmacistCaseWorkView = lazyWithRetry(loadPharmacistCaseWorkView);
const ReportsView = lazyWithRetry(loadReportsView);
const TeamRolesView = lazyWithRetry(() =>
  import('./components/TeamRolesView').then((m) => ({
    default: m.TeamRolesView,
  }))
);
const TrainingGuideView = lazyWithRetry(() =>
  import('./components/TrainingGuideView').then((m) => ({
    default: m.TrainingGuideView,
  }))
);

const PROFILE_CACHE_PREFIX = 'rxclaim_profile_cache_v1:';
const VALID_STAFF_ROLES = new Set([
  'intake',
  'pharmacist',
  'casework',
  'mis_report',
  'admin',
]);

interface CachedStaffProfile {
  uid: string;
  username: string;
  displayName: string;
  role: StaffPublic['role'];
  roles?: StaffPublic['roles'];
  department: string;
  licenseNumber: string;
  active: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

function readCachedProfile(uid: string): StaffPublic | null {
  try {
    const raw = window.localStorage.getItem(`${PROFILE_CACHE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedStaffProfile>;
    if (
      !parsed ||
      parsed.uid !== uid ||
      parsed.active !== true ||
      typeof parsed.role !== 'string' ||
      !VALID_STAFF_ROLES.has(parsed.role) ||
      typeof parsed.username !== 'string' ||
      typeof parsed.displayName !== 'string'
    ) {
      return null;
    }
    const validRoles = Array.isArray(parsed.roles)
      ? (parsed.roles.filter(
          (r) => typeof r === 'string' && VALID_STAFF_ROLES.has(r)
        ) as StaffPublic['role'][])
      : undefined;
    return {
      uid: parsed.uid,
      username: parsed.username,
      displayName: parsed.displayName,
      role: parsed.role as StaffPublic['role'],
      roles: validRoles && validRoles.length > 0 ? validRoles : undefined,
      department: typeof parsed.department === 'string' ? parsed.department : '',
      licenseNumber:
        typeof parsed.licenseNumber === 'string' ? parsed.licenseNumber : '',
      active: true,
      createdAt: Timestamp.fromMillis(
        typeof parsed.createdAtMs === 'number' ? parsed.createdAtMs : 0
      ),
      updatedAt: Timestamp.fromMillis(
        typeof parsed.updatedAtMs === 'number' ? parsed.updatedAtMs : 0
      ),
    };
  } catch {
    return null;
  }
}

function writeCachedProfile(profile: StaffPublic): void {
  try {
    const payload: CachedStaffProfile = {
      uid: profile.uid,
      username: profile.username,
      displayName: profile.displayName,
      role: profile.role,
      roles: Array.isArray(profile.roles) ? profile.roles : [profile.role],
      department: profile.department || '',
      licenseNumber: profile.licenseNumber || '',
      active: Boolean(profile.active),
      createdAtMs:
        profile.createdAt && typeof profile.createdAt.toMillis === 'function'
          ? profile.createdAt.toMillis()
          : 0,
      updatedAtMs:
        profile.updatedAt && typeof profile.updatedAt.toMillis === 'function'
          ? profile.updatedAt.toMillis()
          : 0,
    };
    window.localStorage.setItem(
      `${PROFILE_CACHE_PREFIX}${profile.uid}`,
      JSON.stringify(payload)
    );
  } catch {
    // Ignore storage quota errors
  }
}

function clearCachedProfile(uid?: string | null): void {
  try {
    if (uid) {
      window.localStorage.removeItem(`${PROFILE_CACHE_PREFIX}${uid}`);
      return;
    }
    for (let i = window.localStorage.length - 1; i >= 0; i--) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(PROFILE_CACHE_PREFIX)) {
        window.localStorage.removeItem(key);
      }
    }
  } catch {
    // Ignore storage errors
  }
}
import {
  fetchMyStaffProfile,
  isBootstrappedAdmin,
} from './services/claimsService';
import { isStaffAliasEmail } from './services/staffAuthService';
import { FirstLoginSetupScreen } from './components/FirstLoginSetupScreen';

function isAllowedAuthAccount(candidate: User | null): boolean {
  return Boolean(
    candidate &&
      ((candidate.emailVerified && isBootstrappedAdmin(candidate.email)) ||
        isStaffAliasEmail(candidate.email))
  );
}
import {
  formatStaffRoles,
  hasAdminAccess,
  hasIntakeAccess,
  hasMisReportAccess,
  hasVerifierAccess,
  IpBankAccount,
  OFFICE_INFO,
  ReimbursementClaim,
  StaffPublic,
} from './types/claims';
import { UI_LABELS } from './utils/nudiKannada';

type NavTab =
  | 'queue'
  | 'casework'
  | 'payment'
  | 'intake'
  | 'bank'
  | 'reports'
  | 'team'
  | 'training';

function getAllowedTabsForProfile(
  profile: Pick<StaffPublic, 'role' | 'roles'>
): NavTab[] {
  if (hasAdminAccess(profile)) {
    return ['queue', 'casework', 'payment', 'intake', 'bank', 'reports', 'team', 'training'];
  }
  const tabs: NavTab[] = ['queue'];
  if (hasVerifierAccess(profile)) {
    tabs.push('casework', 'payment');
  }
  if (hasIntakeAccess(profile)) {
    tabs.push('intake');
  }
  if (hasIntakeAccess(profile) || hasVerifierAccess(profile)) {
    tabs.push('bank');
  }
  if (hasMisReportAccess(profile)) {
    tabs.push('reports');
  }
  tabs.push('team', 'training');
  return tabs;
}

function getDefaultTabForProfile(
  profile: Pick<StaffPublic, 'role' | 'roles'>
): NavTab {
  if (hasAdminAccess(profile)) return 'queue';
  if (hasVerifierAccess(profile)) return 'casework';
  if (hasIntakeAccess(profile)) return 'queue';
  if (hasMisReportAccess(profile)) return 'reports';
  return 'queue';
}

function WorkspaceApp() {
  const { uiLang } = useNudi();
  const { setActiveRole } = useTheme();
  const { isLocked, secureSignOut } = useSecurity();
  const labels = UI_LABELS[uiLang];
  const NAV_LABELS: Record<NavTab, string> = {
    queue: labels.navQueue,
    casework: labels.navCaseWork,
    payment: labels.navPayment,
    intake: labels.navIntake,
    bank: labels.navBank,
    reports: labels.navReports,
    team: labels.navTeam,
    training: labels.navTraining,
  };
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<StaffPublic | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [profileLoadError, setProfileLoadError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('queue');
  const [selectedClaimId, setSelectedClaimId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);

  const [claims, setClaims] = useState<ReimbursementClaim[]>([]);
  const [claimsLoading, setClaimsLoading] = useState(true);
  const [bankAccounts, setBankAccounts] = useState<IpBankAccount[]>([]);
  const [bankLoading, setBankLoading] = useState(true);
  const [dataSyncError, setDataSyncError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [listenerRetryTick, setListenerRetryTick] = useState(0);
  const [pendingDcBillId, setPendingDcBillId] = useState<string | null>(null);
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

  const loadedUidRef = React.useRef<string | null>(null);

  const loadProfileForUser = React.useCallback(
    async (nextUser: User, options?: { background?: boolean }) => {
      const background = options?.background === true;
      if (!background) {
        setProfileLoadError(null);
        if (loadedUidRef.current !== nextUser.uid) {
          setProfileLoaded(false);
        }
      }
      try {
        const loadedProfile = await fetchMyStaffProfile(nextUser.uid);
        if (loadedProfile && loadedProfile.active) {
          writeCachedProfile(loadedProfile);
        } else {
          clearCachedProfile(nextUser.uid);
        }
        setProfile(loadedProfile);
        loadedUidRef.current = nextUser.uid;
        if (!background && loadedProfile) {
          setActiveTab(getDefaultTabForProfile(loadedProfile));
        }
      } catch (err) {
        console.error('Error loading staff profile:', err);
        if (!background) {
          setProfileLoadError(
            formatFriendlyError(
              err,
              'Could not reach the Cloud Firestore backend. Please check your internet connection and retry.'
            )
          );
        }
      } finally {
        if (!background) {
          setProfileLoaded(true);
        }
      }
    },
    []
  );

  // 1. Auth readiness gate (renders immediately from cached profile while refreshing in background)
  useEffect(() => {
    let active = true;
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      if (!active) return;

      if (!nextUser) {
        clearCachedProfile(loadedUidRef.current);
        loadedUidRef.current = null;
        setUser(null);
        setProfile(null);
        setProfileLoadError(null);
        setDataSyncError(null);
        setSelectedClaimId(null);
        setClaims([]);
        setBankAccounts([]);
        setActiveTab('queue');
        setProfileLoaded(true);
        setAuthReady(true);
        return;
      }

      setUser(nextUser);
      setProfileLoadError(null);

      // Skip full reload/unmount if the same authorized user's profile is already loaded
      if (loadedUidRef.current === nextUser.uid) {
        setProfileLoaded(true);
        setAuthReady(true);
        return;
      }

      if (isAllowedAuthAccount(nextUser)) {
        const cached = readCachedProfile(nextUser.uid);
        if (cached) {
          setProfile(cached);
          loadedUidRef.current = nextUser.uid;
          setActiveTab(getDefaultTabForProfile(cached));
          setProfileLoaded(true);
          setAuthReady(true);
          void loadProfileForUser(nextUser, { background: true });
          return;
        }
        try {
          await loadProfileForUser(nextUser);
        } catch {
          // Handled inside loadProfileForUser
        }
      } else {
        clearCachedProfile(nextUser.uid);
        loadedUidRef.current = null;
        setProfile(null);
        setProfileLoaded(true);
      }

      if (active) {
        setAuthReady(true);
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, [loadProfileForUser]);

  const uid = user?.uid;
  const isAuthorizedAccount = isAllowedAuthAccount(user);
  const userRole = profile?.role;
  const rolesKey = profile ? (profile.roles || [profile.role]).join(',') : '';
  const profileActive = (profile?.active ?? false) && isAuthorizedAccount;
  const canReadAllClaims = Boolean(
    profile && (hasVerifierAccess(profile) || hasMisReportAccess(profile))
  );

  useEffect(() => {
    if (userRole && profile) {
      setActiveRole(userRole);
      setActiveTab((prev) => {
        const allowed = getAllowedTabsForProfile(profile);
        return allowed.includes(prev) ? prev : getDefaultTabForProfile(profile);
      });
    }
  }, [userRole, rolesKey, setActiveRole]);

  // Keep secondary tabs strictly lazy-loaded on demand so first open stays fast on mobile networks

  // 2. Live Claims listener
  useEffect(() => {
    if (
      !authReady ||
      !uid ||
      !isAuthorizedAccount ||
      !profileLoaded ||
      !userRole ||
      !profileActive
    ) {
      setClaims([]);
      if (authReady && profileLoaded) {
        setClaimsLoading(false);
      }
      return;
    }

    setClaimsLoading(true);
    const claimsPath = 'claims';
    const q = !canReadAllClaims
      ? query(
          collection(db, claimsPath),
          where('receivedByUid', '==', uid),
          limit(200)
        )
      : query(
          collection(db, claimsPath),
          orderBy('createdAt', 'desc'),
          limit(200)
        );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const docs = snapshot.docs.map(
          (d) => ({ id: d.id, ...d.data() }) as ReimbursementClaim
        );
        docs.sort((a, b) => {
          const ta =
            a.createdAt && typeof a.createdAt.toMillis === 'function'
              ? a.createdAt.toMillis()
              : 0;
          const tb =
            b.createdAt && typeof b.createdAt.toMillis === 'function'
              ? b.createdAt.toMillis()
              : 0;
          return tb - ta;
        });
        setClaims(docs);
        setClaimsLoading(false);
        setDataSyncError(null);
      },
      (error) => {
        setClaimsLoading(false);
        setDataSyncError(
          formatFriendlyError(error, 'Unable to sync reimbursement bills right now.')
        );
      }
    );

    return unsubscribe;
  }, [authReady, uid, isAuthorizedAccount, profileLoaded, userRole, canReadAllClaims, profileActive, listenerRetryTick]);

  // 3. Live IP Bank Accounts listener
  useEffect(() => {
    if (
      !authReady ||
      !uid ||
      !isAuthorizedAccount ||
      !profileLoaded ||
      !userRole ||
      !profileActive
    ) {
      setBankAccounts([]);
      if (authReady && profileLoaded) {
        setBankLoading(false);
      }
      return;
    }

    setBankLoading(true);
    const bankPath = 'ipBankAccounts';
    const q = query(collection(db, bankPath), limit(2000));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const rows = snapshot.docs.map((d) => d.data() as IpBankAccount);
        rows.sort((a, b) =>
          String(a?.insuredNumber || '').localeCompare(
            String(b?.insuredNumber || '')
          )
        );
        setBankAccounts(rows);
        setBankLoading(false);
      },
      (error) => {
        setBankLoading(false);
        setDataSyncError(
          formatFriendlyError(error, 'Unable to sync IP bank accounts right now.')
        );
      }
    );

    return unsubscribe;
  }, [authReady, uid, isAuthorizedAccount, profileLoaded, userRole, profileActive, listenerRetryTick]);

  const bankMap = useMemo(() => {
    const map: Record<string, IpBankAccount> = {};
    for (const acct of bankAccounts) {
      if (acct?.ipKey) {
        map[acct.ipKey] = acct;
      }
    }
    return map;
  }, [bankAccounts]);

  if (statusLookup.open) {
    return (
      <PublicBillStatusView
        initialIp={statusLookup.ip}
        initialSerial={statusLookup.serial}
        backLabel={
          user && isAuthorizedAccount && profile && profile.active
            ? 'Back to Workspace'
            : 'Staff Login'
        }
        onBackToLogin={() => {
          setStatusLookup({ open: false, ip: '', serial: '' });
          try {
            const url = new URL(window.location.href);
            url.searchParams.delete('status');
            url.searchParams.delete('ip');
            url.searchParams.delete('sn');
            url.searchParams.delete('s');
            url.searchParams.delete('i');
            url.searchParams.delete('n');
            window.history.replaceState({}, '', url.pathname + url.search + url.hash);
          } catch {
            // Ignore history errors
          }
        }}
      />
    );
  }

  if (
    !authReady ||
    !user ||
    !isAuthorizedAccount ||
    !profileLoaded ||
    !profile ||
    !profile.active
  ) {
    return (
      <AuthGate
        user={user}
        profile={profile}
        authReady={authReady && (!user || profileLoaded)}
        profileLoadError={profileLoadError}
        onRetryProfile={user ? () => void loadProfileForUser(user) : undefined}
        onProfileSaved={(saved) => {
          setProfileLoadError(null);
          if (saved.active) {
            writeCachedProfile(saved);
          }
          setProfile(saved);
        }}
      />
    );
  }

  if (profile.mustChangeCredentials && isStaffAliasEmail(user.email)) {
    return (
      <FirstLoginSetupScreen
        user={user}
        profile={profile}
        onComplete={(updated) => {
          writeCachedProfile(updated);
          setProfile(updated);
        }}
        onLogout={() => void secureSignOut()}
      />
    );
  }

  const navigateTo = (tab: NavTab) => {
    setActiveTab(tab);
    setSelectedClaimId(null);
    setMobileMenuOpen(false);
    setMobileToolsOpen(false);
  };

  const openClaim = (claimId: string) => {
    setSelectedClaimId(claimId);
    setMobileMenuOpen(false);
    setMobileToolsOpen(false);
  };

  const allowedTabs = getAllowedTabsForProfile(profile);
  const canReceiveBills = hasIntakeAccess(profile);
  const isAdminProfile = hasAdminAccess(profile);
  const canViewReportsDcBills =
    hasVerifierAccess(profile) || hasMisReportAccess(profile);
  const effectiveTab: NavTab = allowedTabs.includes(activeTab)
    ? activeTab
    : getDefaultTabForProfile(profile);
  const myProfileLabel =
    uiLang === 'kn'
      ? 'ನನ್ನ ಪ್ರೊಫೈಲ್'
      : uiLang === 'both'
        ? 'MY PROFILE · ನನ್ನ ಪ್ರೊಫೈಲ್'
        : 'MY PROFILE';

  const navLabelForTab = (tab: NavTab): string => {
    if (tab === 'team' && !isAdminProfile) {
      return myProfileLabel;
    }
    return NAV_LABELS[tab];
  };

  const breadcrumbTitle = selectedClaimId
    ? 'DASHBOARD / PHARMACIST STATEMENT'
    : navLabelForTab(effectiveTab);

  const allNavItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'queue',
      label: labels.navQueue,
      icon: <ClipboardList className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'intake',
      label: labels.navIntake,
      icon: <FilePlus2 className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'casework',
      label: labels.navCaseWork,
      icon: <ClipboardCheck className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'payment',
      label: labels.navPayment,
      icon: <Banknote className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'bank',
      label: labels.navBank,
      icon: <Landmark className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'reports',
      label: labels.navReports,
      icon: <BarChart3 className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'team',
      label: navLabelForTab('team'),
      icon: <Users className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'training',
      label: labels.navTraining,
      icon: <GraduationCap className="w-4 h-4 shrink-0" />,
    },
  ];
  const navItems = allNavItems.filter((item) => allowedTabs.includes(item.id));

  const mobileCandidates: Array<{
    id: NavTab;
    label: string;
    icon: React.ReactNode;
  }> = [
    { id: 'intake', label: uiLang === 'kn' ? 'ಸ್ವೀಕಾರ' : 'BILL RECEIVE', icon: <FilePlus2 className="w-[18px] h-[18px]" /> },
    { id: 'casework', label: uiLang === 'kn' ? 'ಪರಿಶೀಲನೆ' : 'VERIFIER', icon: <ClipboardCheck className="w-[18px] h-[18px]" /> },
    { id: 'payment', label: uiLang === 'kn' ? 'ಪಾವತಿ' : 'PAYMENT', icon: <Banknote className="w-[18px] h-[18px]" /> },
    { id: 'reports', label: uiLang === 'kn' ? 'ವರದಿ' : 'MIS REPORT', icon: <BarChart3 className="w-[18px] h-[18px]" /> },
    { id: 'bank', label: uiLang === 'kn' ? 'ಬ್ಯಾಂಕ್' : 'BANK', icon: <Landmark className="w-[18px] h-[18px]" /> },
    { id: 'team', label: uiLang === 'kn' ? (isAdminProfile ? 'ಪಾತ್ರಗಳು' : 'ಪ್ರೊಫೈಲ್') : (isAdminProfile ? 'ROLES' : 'PROFILE'), icon: <Users className="w-[18px] h-[18px]" /> },
    { id: 'queue', label: uiLang === 'kn' ? 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್' : 'DASHBOARD', icon: <ClipboardList className="w-[18px] h-[18px]" /> },
  ];
  const mobileNavItems = mobileCandidates
    .filter((item) => allowedTabs.includes(item.id))
    .slice(0, 4);

  return (
    <>
      <div
        aria-hidden={isLocked ? true : undefined}
        className={`min-h-[100dvh] app-canvas-bg flex ${
          isLocked ? 'pointer-events-none select-none print:hidden' : ''
        }`}
      >
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:sticky lg:top-0 lg:h-screen bg-white border-r border-slate-200 shrink-0">
        <div className="px-4 h-[68px] border-b border-slate-200 flex items-center gap-3 shrink-0">
          <img
            src={OFFICE_INFO.logoPath}
            alt="ESIS Logo"
            referrerPolicy="no-referrer"
            className="w-10 h-10 object-contain shrink-0"
          />
          <span className="text-sm font-bold tracking-tight text-slate-900 font-display leading-tight">
            {OFFICE_INFO.dispensary}
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const active = !selectedClaimId && effectiveTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-xs font-medium rounded-lg transition-colors text-left leading-snug ${
                  active
                    ? 'app-nav-active'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200">
          <div className="text-xs">
            <p className="font-semibold text-slate-900 truncate uppercase">
              {profile.displayName}
            </p>
            <p className="font-mono text-slate-500 truncate">
              @{profile.username}
            </p>
            <p className="mt-0.5 text-[11px] text-teal-700 leading-snug">
              {formatStaffRoles(profile)}
            </p>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-white border-r border-slate-200 flex flex-col z-50 h-full">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <img
                  src={OFFICE_INFO.logoPath}
                  alt="ESIS Logo"
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 object-contain shrink-0"
                />
                <span className="text-sm font-bold text-slate-900 font-display truncate">
                  {OFFICE_INFO.dispensary}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-1.5 text-slate-500 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-xs font-medium rounded-lg text-left leading-snug ${
                    !selectedClaimId && effectiveTab === item.id
                      ? 'app-nav-active'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </nav>
            <div className="p-4 border-t border-slate-200">
              <p className="text-xs font-semibold text-slate-900 uppercase">
                {profile.displayName}
              </p>
              <p className="text-xs font-mono text-slate-500">
                @{profile.username}
              </p>
              <p className="mt-0.5 text-[11px] text-teal-700 leading-snug">
                {formatStaffRoles(profile)}
              </p>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 flex flex-col min-w-0 overflow-x-hidden">
        <header className="no-print sticky top-0 z-20 lg:static bg-white/95 backdrop-blur-sm border-b border-slate-200 px-3 min-h-14 py-1.5 lg:min-h-[68px] lg:px-6 lg:py-2 flex items-center">
          <div className="flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 lg:gap-4 w-full min-w-0">
            <div className="flex items-center gap-2 lg:gap-3 min-w-0 flex-1 lg:flex-initial">
              <button
                type="button"
                onClick={() => {
                  setMobileToolsOpen(false);
                  setMobileMenuOpen(true);
                }}
                className="lg:hidden p-2 text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 shrink-0"
                aria-label="Open navigation menu"
              >
                <Menu className="w-4 h-4" />
              </button>
              {/* Mobile single-line title + active role(s) */}
              <div className="sm:hidden min-w-0">
                <span className="block text-sm font-bold text-slate-900 truncate leading-tight">
                  {selectedClaimId
                    ? 'Pharmacist Statement'
                    : navLabelForTab(effectiveTab)}
                </span>
                <span className="block text-[11px] font-semibold text-teal-700 truncate leading-tight">
                  {formatStaffRoles(profile)}
                </span>
              </div>
              {/* Tablet & Desktop title/breadcrumb + active role(s) */}
              <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 min-w-0">
                <span className="lg:hidden truncate max-w-[14rem]">{OFFICE_INFO.dispensary}</span>
                <span aria-hidden="true" className="lg:hidden shrink-0">/</span>
                <span className="font-semibold text-slate-900 lg:text-sm lg:font-bold lg:tracking-tight truncate">
                  {breadcrumbTitle}
                </span>
                <span
                  title={`Assigned Role(s): ${formatStaffRoles(profile)}`}
                  className="px-2 py-0.5 text-[11px] font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-md whitespace-nowrap shrink-0"
                >
                  {formatStaffRoles(profile)}
                </span>
              </div>
            </div>

            {/* Desktop utility controls + Primary CTA + Logout (wraps cleanly on 1024-1366px laptops so Logout never clips) */}
            <div className="hidden lg:flex flex-wrap items-center justify-end gap-2 min-w-0">
              <PWAInstallButton />
              <SecurityToolbarControl userUid={profile.uid} />
              {isAdminProfile && <ThemeToolbarControl />}
              <Nudi6Toolbar />
              <span className="hidden xl:inline text-xs font-mono text-slate-500 whitespace-nowrap pl-1 border-l border-slate-200">
                @{profile.username}
              </span>
              {canReceiveBills && effectiveTab !== 'intake' && (
                <button
                  type="button"
                  onClick={() => navigateTo('intake')}
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{labels.receiveNewBill}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void secureSignOut()}
                title="Logout"
                className="px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Logout</span>
              </button>
            </div>

            {/* Mobile & Tablet compact actions with Logout in top-right corner */}
            <div className="lg:hidden flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setMobileToolsOpen((prev) => !prev)}
                aria-expanded={mobileToolsOpen}
                aria-label="Language, Nudi 6, Theme and Security options"
                className={`p-2 rounded-lg border transition-colors shrink-0 ${
                  mobileToolsOpen
                    ? 'bg-teal-50 text-teal-800 border-teal-300'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>

              {canReceiveBills && effectiveTab !== 'intake' && (
                <button
                  type="button"
                  onClick={() => navigateTo('intake')}
                  className="px-2.5 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span className="sm:hidden">New Bill</span>
                  <span className="hidden sm:inline">{labels.receiveNewBill}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void secureSignOut()}
                aria-label="Logout"
                title="Logout"
                className="px-2 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          </div>

          {/* Mobile & Tablet Overflow Menu Panel */}
          {mobileToolsOpen && (
            <>
              <div
                className="lg:hidden fixed inset-0 z-30 bg-slate-900/20"
                onClick={() => setMobileToolsOpen(false)}
              />
              <div className="lg:hidden fixed right-3 left-3 sm:left-auto sm:w-80 top-[60px] z-40 bg-white border border-slate-200 rounded-xl shadow-xl p-3.5 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <span className="text-xs font-semibold text-slate-900">
                    Language, Input &amp; Display
                  </span>
                  <button
                    type="button"
                    onClick={() => setMobileToolsOpen(false)}
                    aria-label="Close options menu"
                    className="p-1 text-slate-400 hover:text-slate-700 rounded"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <Nudi6Toolbar layout="stacked" />

                <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
                  {isAdminProfile && <ThemeToolbarControl />}
                  <SecurityToolbarControl userUid={profile.uid} />
                  <PWAInstallButton />
                </div>
              </div>
            </>
          )}
        </header>

        <main className="flex-1 p-2.5 pb-20 sm:p-4 sm:pb-20 lg:p-8 lg:pb-8 overflow-y-auto">
          {dataSyncError && (
            <div className="no-print mb-4 px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-center justify-between gap-3">
              <span>{dataSyncError}</span>
              <button
                type="button"
                onClick={() => {
                  setDataSyncError(null);
                  setListenerRetryTick((t) => t + 1);
                }}
                className="px-2.5 py-1 text-[11px] font-medium text-red-800 bg-white border border-red-200 rounded hover:bg-red-50 whitespace-nowrap"
              >
                Retry
              </button>
            </div>
          )}
          <Suspense
            fallback={
              <div className="p-8 text-center text-xs text-slate-500">
                Loading section...
              </div>
            }
          >
            {selectedClaimId ? (
              <ClaimDetailWorkbench
                claimId={selectedClaimId}
                actor={profile}
                bankMap={bankMap}
                onBack={() => setSelectedClaimId(null)}
                onClaimMutated={() => setRefreshTick((t) => t + 1)}
              />
            ) : effectiveTab === 'queue' ? (
              <ClaimsQueueView
                claims={claims}
                bankMap={bankMap}
                loading={claimsLoading}
                actor={profile}
                refreshTick={refreshTick}
                canCreateBill={canReceiveBills}
                onSelectClaim={openClaim}
                onNewBill={() => navigateTo('intake')}
                onNavigate={(tab) => navigateTo(tab)}
                onBankUpdated={() => setRefreshTick((t) => t + 1)}
              />
            ) : effectiveTab === 'casework' ? (
              <PharmacistCaseWorkView
                claims={claims}
                bankMap={bankMap}
                loading={claimsLoading}
                actor={profile}
                onSelectClaim={openClaim}
                onNewBill={() => navigateTo('intake')}
                onCaseMutated={() => setRefreshTick((t) => t + 1)}
                initialDcBillId={pendingDcBillId}
                onInitialDcBillLoaded={() => setPendingDcBillId(null)}
              />
            ) : effectiveTab === 'payment' ? (
              <PaymentSectionView
                claims={claims}
                bankMap={bankMap}
                loading={claimsLoading}
                actor={profile}
                refreshTick={refreshTick}
                onSelectClaim={openClaim}
                onNewBill={() => navigateTo('intake')}
                onPaymentMutated={() => setRefreshTick((t) => t + 1)}
              />
            ) : effectiveTab === 'intake' ? (
              <BillIntakeView
                actor={profile}
                existingClaims={claims}
                bankMap={bankMap}
                onClaimCreated={() => setRefreshTick((t) => t + 1)}
                onOpenClaim={(claimId) => openClaim(claimId)}
                onClaimDeleted={() => setRefreshTick((t) => t + 1)}
                onOpenBankDirectory={() => navigateTo('bank')}
                onCancel={() => navigateTo('queue')}
              />
            ) : effectiveTab === 'bank' ? (
              <BankDirectoryView
                bankAccounts={bankAccounts}
                claims={claims}
                loading={bankLoading}
                actor={profile}
                onRefresh={() => setListenerRetryTick((t) => t + 1)}
              />
            ) : effectiveTab === 'reports' ? (
              <ReportsView
                claims={claims}
                bankMap={bankMap}
                onSelectClaim={openClaim}
                actor={profile}
                onNewBill={canReceiveBills ? () => navigateTo('intake') : undefined}
                onDcBillMutated={() => setRefreshTick((t) => t + 1)}
                canViewDcBills={canViewReportsDcBills}
                refreshTick={refreshTick}
                onOpenDcBill={(billId) => {
                  if (!allowedTabs.includes('casework')) return;
                  setPendingDcBillId(billId);
                  setSelectedClaimId(null);
                  setActiveTab('casework');
                }}
              />
            ) : effectiveTab === 'training' ? (
              <TrainingGuideView />
            ) : (
              <TeamRolesView
                currentUser={profile}
                userEmail={user.email || ''}
                onProfileUpdated={(updated) => {
                  if (updated.active) {
                    writeCachedProfile(updated);
                  }
                  setProfile(updated);
                }}
                onDataCleared={() => {
                  setRefreshTick((t) => t + 1);
                  setListenerRetryTick((t) => t + 1);
                }}
              />
            )}
          </Suspense>
        </main>
      </div>
      </div>

      {/* Mobile & Tablet Thumb-Friendly Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="no-print lg:hidden fixed inset-x-0 bottom-0 z-30 bg-white/95 backdrop-blur-sm border-t border-slate-200 px-1.5 pt-1 pb-[max(0.35rem,env(safe-area-inset-bottom))]"
      >
        <div className="grid grid-cols-4 gap-1 max-w-lg mx-auto">
          {mobileNavItems.map((item) => {
            const active = !selectedClaimId && effectiveTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => navigateTo(item.id)}
                className={`flex flex-col items-center justify-center gap-1 min-h-[50px] py-1.5 px-1 rounded-xl text-[11px] tracking-tight transition-colors min-w-0 ${
                  active
                    ? 'text-[#0F3D5E] bg-[#0F3D5E]/8 font-semibold'
                    : 'text-slate-500 font-medium hover:text-slate-800 active:bg-slate-100'
                }`}
              >
                {item.icon}
                <span className="leading-none whitespace-nowrap truncate max-w-full">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <SecurityShieldOverlay user={user} profile={profile} />
      <OfflineIndicator />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SecurityProvider>
        <ThemeProvider>
          <NudiProvider>
            <ConfirmProvider>
              <WorkspaceApp />
            </ConfirmProvider>
          </NudiProvider>
        </ThemeProvider>
      </SecurityProvider>
    </ErrorBoundary>
  );
}
