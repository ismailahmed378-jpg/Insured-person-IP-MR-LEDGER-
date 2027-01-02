import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  collection,
  documentId,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  QueryDocumentSnapshot,
  startAfter,
  Timestamp,
  where,
} from 'firebase/firestore';
import {
  Banknote,
  BarChart3,
  BookOpen,
  Building2,
  ClipboardCheck,
  FilePlus2,
  GraduationCap,
  Landmark,
  Languages,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Users,
  X,
} from 'lucide-react';
import { AdminDoubleVerifyScreen } from './components/AdminDoubleVerifyScreen';
import { AuthGate } from './components/AuthGate';
import { ClaimsQueueView } from './components/ClaimsQueueView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GlobalClaimSearch } from './components/GlobalClaimSearch';
import { NudiKeypadFloating } from './components/NudiInput';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PipelineCounts, PipelineStrip } from './components/PipelineStrip';
import { SecurityShieldOverlay } from './components/SecurityShieldOverlay';
import { WorkspaceOptionsMenu } from './components/WorkspaceOptionsMenu';
import { ConfirmProvider } from './contexts/ConfirmContext';
import { NudiProvider, useNudi } from './contexts/NudiContext';
import { buildLegacyStatusRedirectUrl } from './utils/trackingUrl';
import { SecurityProvider, useSecurity } from './contexts/SecurityContext';
import { ThemeProvider, useTheme } from './contexts/ThemeContext';
import { auth, db, formatFriendlyError } from './lib/firebase';
import { resetLocalDatabaseCacheAndReload } from './services/appHealthService';
import {
  buildRecentFyLongOptions,
  getCurrentFyLong,
} from './services/sequenceAndDuplicateService';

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
const IpBillBookView = lazyWithRetry(() =>
  import('./components/IpBillBookView').then((m) => ({
    default: m.IpBillBookView,
  }))
);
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
const LanguageEditorView = lazyWithRetry(() =>
  import('./components/LanguageEditorView').then((m) => ({
    default: m.LanguageEditorView,
  }))
);
const OfficeBillsView = lazyWithRetry(() =>
  import('./components/OfficeBillsView').then((m) => ({
    default: m.OfficeBillsView,
  }))
);
const FirstLoginSetupScreen = lazyWithRetry(() =>
  import('./components/FirstLoginSetupScreen').then((m) => ({
    default: m.FirstLoginSetupScreen,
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
type NavTab =
  | 'queue'
  | 'casework'
  | 'payment'
  | 'office'
  | 'intake'
  | 'bank'
  | 'billbook'
  | 'reports'
  | 'team'
  | 'language'
  | 'training';

function getAllowedTabsForProfile(
  profile: Pick<StaffPublic, 'role' | 'roles'>
): NavTab[] {
  if (hasAdminAccess(profile)) {
    return ['queue', 'casework', 'payment', 'office', 'intake', 'bank', 'billbook', 'reports', 'team', 'language', 'training'];
  }
  const tabs: NavTab[] = ['queue'];
  if (hasVerifierAccess(profile)) {
    tabs.push('casework', 'payment');
  }
  if (hasVerifierAccess(profile) || hasMisReportAccess(profile)) {
    tabs.push('office', 'billbook');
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
  const { uiLang, labels, officeEn, officeKn, t } = useNudi();
  const { setActiveRole } = useTheme();
  const {
    isLocked,
    secureSignOut,
    adminDoubleVerified,
    setAdminSession,
  } = useSecurity();
  const languageNavLabel =
    uiLang === 'kn'
      ? 'ಭಾಷಾ ಸಂಪಾದಕ'
      : uiLang === 'both'
        ? 'LANGUAGE EDITOR · ಭಾಷಾ ಸಂಪಾದಕ'
        : 'LANGUAGE EDITOR';
  const officeNavLabel =
    uiLang === 'kn'
      ? 'ಕಛೇರಿ ಬಿಲ್‌ಗಳು'
      : uiLang === 'both'
        ? 'OFFICE BILLS · ಕಛೇರಿ ಬಿಲ್‌ಗಳು'
        : 'OFFICE BILLS';
  const billBookNavLabel =
    uiLang === 'kn'
      ? 'IP ಬಿಲ್ ಪುಸ್ತಕ'
      : uiLang === 'both'
        ? 'IP BILL BOOK · IP ಬಿಲ್ ಪುಸ್ತಕ'
        : 'IP BILL BOOK';
  const NAV_LABELS: Record<NavTab, string> = {
    queue: labels.navQueue,
    casework: labels.navCaseWork,
    payment: labels.navPayment,
    office: officeNavLabel,
    intake: labels.navIntake,
    bank: labels.navBank,
    billbook: billBookNavLabel,
    reports: labels.navReports,
    team: labels.navTeam,
    language: languageNavLabel,
    training: labels.navTraining,
  };
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<StaffPublic | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [profileLoadError, setProfileLoadError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('queue');
  const [pendingReportsTab, setPendingReportsTab] = useState<'verification_handoff' | null>(null);
  const [selectedClaimId, setSelectedClaimId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('ipmr_desktop_sidebar_open') !== '0';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(
        'ipmr_desktop_sidebar_open',
        desktopSidebarOpen ? '1' : '0'
      );
    } catch {
      // Ignore storage errors in private browsing modes
    }
  }, [desktopSidebarOpen]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    const onResize = () => {
      if (window.innerWidth >= 1024) setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
    };
  }, [mobileMenuOpen]);

  const [liveClaims, setLiveClaims] = useState<ReimbursementClaim[]>([]);
  const [extraClaims, setExtraClaims] = useState<ReimbursementClaim[]>([]);
  const [claimsLoading, setClaimsLoading] = useState(true);
  const [hasMoreClaims, setHasMoreClaims] = useState(false);
  const [loadingOlderClaims, setLoadingOlderClaims] = useState(false);
  const [loadedFyList, setLoadedFyList] = useState<string[]>([]);
  const [selectedLoadFy, setSelectedLoadFy] = useState<string>(() =>
    getCurrentFyLong()
  );
  const [claimsLoadNotice, setClaimsLoadNotice] = useState<string | null>(null);
  const lastClaimCursorRef = React.useRef<QueryDocumentSnapshot | null>(null);
  const [bankAccounts, setBankAccounts] = useState<IpBankAccount[]>([]);
  const [bankLoading, setBankLoading] = useState(true);
  const [dataSyncError, setDataSyncError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [listenerRetryTick, setListenerRetryTick] = useState(0);
  const [bulkCleanupActive, setBulkCleanupActive] = useState(false);

  useEffect(() => {
    const onFatal = () => {
      setDataSyncError(
        'Sync cache hit a temporary conflict. Please click "Reset Cache & Reload" to restore live sync.'
      );
    };
    window.addEventListener('ipmr:firestore-fatal', onFatal);
    return () => window.removeEventListener('ipmr:firestore-fatal', onFatal);
  }, []);
  const [pendingDcBillId, setPendingDcBillId] = useState<string | null>(null);

  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get('status') === '1' || sp.get('s') === '1') {
        window.location.replace(
          buildLegacyStatusRedirectUrl(window.location.search)
        );
      }
    } catch {
      // Ignore URL parsing issues
    }
  }, []);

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
        setLiveClaims([]);
        setExtraClaims([]);
        setHasMoreClaims(false);
        setLoadedFyList([]);
        setClaimsLoadNotice(null);
        lastClaimCursorRef.current = null;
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

  const isAdminAccount = Boolean(
    profile ? hasAdminAccess(profile) : isBootstrappedAdmin(user?.email)
  );

  // Sync Admin security policy (app-update logout + strict 10-min idle hard logout)
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setAdminSession(null, false);
      return;
    }
    if (!profileLoaded) return;
    setAdminSession(user.uid, isAdminAccount);
  }, [authReady, user?.uid, profileLoaded, isAdminAccount, setAdminSession]);

  useEffect(() => {
    if (userRole && profile) {
      setActiveRole(userRole);
      setActiveTab((prev) => {
        const allowed = getAllowedTabsForProfile(profile);
        return allowed.includes(prev) ? prev : getDefaultTabForProfile(profile);
      });
    }
  }, [userRole, rolesKey, setActiveRole]);

  // Auto-retry live listeners when the browser regains network connectivity
  useEffect(() => {
    const handleOnline = () => {
      setDataSyncError((prev) => (prev ? null : prev));
      setListenerRetryTick((t) => t + 1);
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, []);

  // Keep secondary tabs strictly lazy-loaded on demand so first open stays fast on mobile networks

  // 2. Live Claims listener
  useEffect(() => {
    if (
      !authReady ||
      !uid ||
      !isAuthorizedAccount ||
      !profileLoaded ||
      !userRole ||
      !profileActive ||
      bulkCleanupActive
    ) {
      if (!bulkCleanupActive) {
        setLiveClaims([]);
        setExtraClaims([]);
        setHasMoreClaims(false);
        lastClaimCursorRef.current = null;
        if (authReady && profileLoaded) {
          setClaimsLoading(false);
        }
      }
      return;
    }

    setClaimsLoading(true);
    const claimsPath = 'claims';
    const q = !canReadAllClaims
      ? query(
          collection(db, claimsPath),
          where('receivedByUid', '==', uid),
          limit(250)
        )
      : query(
          collection(db, claimsPath),
          orderBy('createdAt', 'desc'),
          orderBy(documentId(), 'desc'),
          limit(250)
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
        setLiveClaims(docs);
        if (snapshot.docs.length >= 250) {
          setHasMoreClaims(true);
          if (!lastClaimCursorRef.current && canReadAllClaims) {
            lastClaimCursorRef.current = snapshot.docs[snapshot.docs.length - 1];
          }
        } else if (extraClaims.length === 0) {
          setHasMoreClaims(false);
        }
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
  }, [authReady, uid, isAuthorizedAccount, profileLoaded, userRole, canReadAllClaims, profileActive, listenerRetryTick, bulkCleanupActive]);

  const claims = useMemo(() => {
    if (extraClaims.length === 0) return liveClaims;
    const byId = new Map<string, ReimbursementClaim>();
    for (const c of extraClaims) byId.set(c.id, c);
    for (const c of liveClaims) byId.set(c.id, c);
    const merged = Array.from(byId.values());
    merged.sort((a, b) => {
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
    return merged;
  }, [liveClaims, extraClaims]);

  const fyOptions = useMemo(() => buildRecentFyLongOptions(10), []);

  const handleLoadOlderClaims = React.useCallback(async () => {
    if (!uid || !canReadAllClaims || loadingOlderClaims || !lastClaimCursorRef.current) {
      return;
    }
    setLoadingOlderClaims(true);
    setClaimsLoadNotice(null);
    try {
      const snap = await getDocs(
        query(
          collection(db, 'claims'),
          orderBy('createdAt', 'desc'),
          orderBy(documentId(), 'desc'),
          startAfter(lastClaimCursorRef.current),
          limit(300)
        )
      );
      if (snap.docs.length > 0) {
        const fetched = snap.docs.map(
          (d) => ({ id: d.id, ...d.data() }) as ReimbursementClaim
        );
        lastClaimCursorRef.current = snap.docs[snap.docs.length - 1];
        setExtraClaims((prev) => {
          const map = new Map<string, ReimbursementClaim>();
          for (const item of prev) map.set(item.id, item);
          for (const item of fetched) map.set(item.id, item);
          return Array.from(map.values());
        });
        setClaimsLoadNotice(`Loaded ${fetched.length} older bill${fetched.length === 1 ? '' : 's'}.`);
      } else {
        setClaimsLoadNotice('All older bills are already loaded.');
      }
      setHasMoreClaims(snap.docs.length >= 300);
    } catch (err) {
      setDataSyncError(
        formatFriendlyError(err, 'Could not load older bills right now.')
      );
    } finally {
      setLoadingOlderClaims(false);
    }
  }, [uid, canReadAllClaims, loadingOlderClaims]);

  const handleLoadFullYear = React.useCallback(
    async (fy: string) => {
      if (!uid || loadingOlderClaims) return;
      setLoadingOlderClaims(true);
      setClaimsLoadNotice(null);
      try {
        const q = canReadAllClaims
          ? query(
              collection(db, 'claims'),
              where('financialYear', '==', fy),
              limit(1500)
            )
          : query(
              collection(db, 'claims'),
              where('receivedByUid', '==', uid),
              where('financialYear', '==', fy),
              limit(1500)
            );
        const snap = await getDocs(q);
        const fetched = snap.docs.map(
          (d) => ({ id: d.id, ...d.data() }) as ReimbursementClaim
        );
        setExtraClaims((prev) => {
          const map = new Map<string, ReimbursementClaim>();
          for (const item of prev) map.set(item.id, item);
          for (const item of fetched) map.set(item.id, item);
          return Array.from(map.values());
        });
        setLoadedFyList((prev) => (prev.includes(fy) ? prev : [...prev, fy]));
        setClaimsLoadNotice(
          fetched.length > 0
            ? `Loaded ${fetched.length} bill${fetched.length === 1 ? '' : 's'} for FY ${fy}.`
            : `No bills found for FY ${fy}.`
        );
      } catch (err) {
        setDataSyncError(
          formatFriendlyError(err, `Could not load FY ${fy} bills right now.`)
        );
      } finally {
        setLoadingOlderClaims(false);
      }
    },
    [uid, canReadAllClaims, loadingOlderClaims]
  );

  // 3. Live IP Bank Accounts listener
  useEffect(() => {
    if (
      !authReady ||
      !uid ||
      !isAuthorizedAccount ||
      !profileLoaded ||
      !userRole ||
      !profileActive ||
      bulkCleanupActive
    ) {
      if (!bulkCleanupActive) {
        setBankAccounts([]);
        if (authReady && profileLoaded) {
          setBankLoading(false);
        }
      }
      return;
    }

    let unsubscribe: (() => void) | null = null;
    let cancelled = false;
    const startBankListener = () => {
      if (cancelled) return;
      setBankLoading(true);
      const bankPath = 'ipBankAccounts';
      const q = query(collection(db, bankPath), limit(5000));

      unsubscribe = onSnapshot(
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
    };

    const timer = window.setTimeout(startBankListener, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (unsubscribe) unsubscribe();
    };
  }, [authReady, uid, isAuthorizedAccount, profileLoaded, userRole, profileActive, listenerRetryTick, bulkCleanupActive]);

  const bankMap = useMemo(() => {
    const map: Record<string, IpBankAccount> = {};
    for (const acct of bankAccounts) {
      if (acct?.ipKey) {
        map[acct.ipKey] = acct;
      }
    }
    return map;
  }, [bankAccounts]);

  const pipelineCounts = useMemo<PipelineCounts>(() => {
    let received = 0;
    let toVerify = 0;
    let paymentReady = 0;
    let settled = 0;
    let objections = 0;
    for (const c of claims) {
      if (c.status === 'rejected') continue;
      if (c.status === 'settled') {
        settled++;
        continue;
      }
      if (c.isObjected) {
        objections++;
        continue;
      }
      if (c.status === 'statement_ready' || c.forwardedToPayment) {
        paymentReady++;
        continue;
      }
      if (c.status === 'received') {
        received++;
      }
      if (c.status === 'received' || c.status === 'under_review') {
        toVerify++;
      }
    }
    return { received, toVerify, paymentReady, settled, objections };
  }, [claims]);

  const heldInIntakeCount = useMemo(
    () =>
      claims.filter(
        (c) =>
          c.status === 'received' &&
          !c.isObjected &&
          !c.sentToCasework &&
          !c.assignedCaseworkUsername &&
          !c.pharmacistUsername
      ).length,
    [claims]
  );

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

  if (isAdminAccount && !adminDoubleVerified) {
    return <AdminDoubleVerifyScreen user={user} profile={profile} />;
  }

  if (profile.mustChangeCredentials && isStaffAliasEmail(user.email)) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-600">Loading Setup...</div>}>
        <FirstLoginSetupScreen
          user={user}
          profile={profile}
          onComplete={(updated) => {
            writeCachedProfile(updated);
            setProfile(updated);
          }}
          onLogout={() => void secureSignOut()}
        />
      </Suspense>
    );
  }

  const navigateTo = (tab: NavTab) => {
    setActiveTab(tab);
    setSelectedClaimId(null);
    setMobileMenuOpen(false);
  };

  const openClaim = (claimId: string) => {
    setSelectedClaimId(claimId);
    setMobileMenuOpen(false);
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
    ? 'DASHBOARD / PHARMACIST SCRUTINY STATEMENT'
    : navLabelForTab(effectiveTab);

  const badgeForTab = (tab: NavTab): { count: number; warn?: boolean } | null => {
    if (tab === 'casework' && pipelineCounts.toVerify > 0) {
      return { count: pipelineCounts.toVerify };
    }
    if (tab === 'payment' && pipelineCounts.paymentReady > 0) {
      return { count: pipelineCounts.paymentReady };
    }
    if (tab === 'intake') {
      if (pipelineCounts.objections > 0) {
        return { count: pipelineCounts.objections, warn: true };
      }
      if (heldInIntakeCount > 0) {
        return { count: heldInIntakeCount };
      }
    }
    return null;
  };

  const rawNavGroups: Array<{
    id: string;
    heading: string;
    items: Array<{
      id: NavTab;
      label: string;
      icon: React.ReactNode;
    }>;
  }> = [
    {
      id: 'daily',
      heading:
        uiLang === 'kn'
          ? 'ದೈನಂದಿನ ಕೆಲಸ'
          : uiLang === 'both'
            ? 'Daily Work · ದೈನಂದಿನ ಕೆಲಸ'
            : 'Daily Work',
      items: [
        {
          id: 'queue',
          label: labels.navQueue,
          icon: <LayoutDashboard className="w-4 h-4 shrink-0" />,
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
      ],
    },
    {
      id: 'records',
      heading:
        uiLang === 'kn'
          ? 'ದಾಖಲೆ & ವರದಿ'
          : uiLang === 'both'
            ? 'Records & Reports · ದಾಖಲೆ & ವರದಿ'
            : 'Records & Reports',
      items: [
        {
          id: 'bank',
          label: labels.navBank,
          icon: <Landmark className="w-4 h-4 shrink-0" />,
        },
        {
          id: 'billbook',
          label: billBookNavLabel,
          icon: <BookOpen className="w-4 h-4 shrink-0" />,
        },
        {
          id: 'reports',
          label: labels.navReports,
          icon: <BarChart3 className="w-4 h-4 shrink-0" />,
        },
      ],
    },
    {
      id: 'system',
      heading: uiLang === 'kn' ? 'ಕಚೇರಿ' : uiLang === 'both' ? 'Office · ಕಚೇರಿ' : 'Office',
      items: [
        {
          id: 'office',
          label: officeNavLabel,
          icon: <Building2 className="w-4 h-4 shrink-0" />,
        },
        {
          id: 'team',
          label: navLabelForTab('team'),
          icon: <Users className="w-4 h-4 shrink-0" />,
        },
        {
          id: 'language',
          label: languageNavLabel,
          icon: <Languages className="w-4 h-4 shrink-0" />,
        },
        {
          id: 'training',
          label: labels.navTraining,
          icon: <GraduationCap className="w-4 h-4 shrink-0" />,
        },
      ],
    },
  ];
  const navGroups = rawNavGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => allowedTabs.includes(item.id)),
    }))
    .filter((group) => group.items.length > 0);

  const dispensaryNameEn = officeEn.dispensary.replace(/\.$/, '');
  const dispensaryNameKn = officeKn.dispensary.replace(/\.$/, '');
  const renderDispensaryBrand = () => (
    <div className="flex items-center gap-3 min-w-0">
      <img
        src="/assets/esis-logo.png?v=4"
        alt="ESIS Logo"
        className="w-9 h-9 object-contain rounded-xl shrink-0 shadow-xs"
      />
      <div className="min-w-0 leading-snug">
        {uiLang !== 'kn' && (
          <p className="text-[12.5px] font-bold tracking-tight text-slate-900 font-display leading-snug">
            {dispensaryNameEn}
          </p>
        )}
        {uiLang === 'kn' && (
          <p className="text-[12.5px] font-bold text-slate-900 leading-snug">
            {dispensaryNameKn}
          </p>
        )}
        {uiLang === 'both' && (
          <p className="text-[10.5px] font-medium text-slate-600 leading-snug mt-0.5">
            {dispensaryNameKn}
          </p>
        )}
      </div>
    </div>
  );

  const renderNavItemLabel = (label: string, active: boolean) => {
    if (uiLang === 'both' && label.includes(' · ')) {
      const [enPart, ...knParts] = label.split(' · ');
      const knPart = knParts.join(' · ');
      return (
        <span className="min-w-0 leading-tight">
          <span className="block">{enPart}</span>
          <span
            className={`block text-[10.5px] font-normal mt-0.5 ${
              active ? 'text-white/85' : 'text-slate-500'
            }`}
          >
            {knPart}
          </span>
        </span>
      );
    }
    return <span className="leading-snug">{label}</span>;
  };

  const mobileCandidates: Array<{
    id: NavTab;
    label: string;
    icon: React.ReactNode;
  }> = [
    { id: 'intake', label: uiLang === 'kn' ? 'ಸ್ವೀಕಾರ' : 'BILL RECEIVE', icon: <FilePlus2 className="w-[18px] h-[18px]" /> },
    { id: 'casework', label: uiLang === 'kn' ? 'ಪರಿಶೀಲನೆ' : 'VERIFICATION', icon: <ClipboardCheck className="w-[18px] h-[18px]" /> },
    { id: 'payment', label: uiLang === 'kn' ? 'ಪಾವತಿ' : 'PAYMENT', icon: <Banknote className="w-[18px] h-[18px]" /> },
    { id: 'office', label: uiLang === 'kn' ? 'ಕಚೇರಿ' : 'OFFICE', icon: <Building2 className="w-[18px] h-[18px]" /> },
    { id: 'reports', label: uiLang === 'kn' ? 'ವರದಿ' : 'MIS REPORT', icon: <BarChart3 className="w-[18px] h-[18px]" /> },
    { id: 'billbook', label: uiLang === 'kn' ? 'ಬಿಲ್ ಪುಸ್ತಕ' : 'BILL BOOK', icon: <BookOpen className="w-[18px] h-[18px]" /> },
    { id: 'bank', label: uiLang === 'kn' ? 'ಬ್ಯಾಂಕ್' : 'BANK', icon: <Landmark className="w-[18px] h-[18px]" /> },
    { id: 'team', label: uiLang === 'kn' ? (isAdminProfile ? 'ಪಾತ್ರಗಳು' : 'ಪ್ರೊಫೈಲ್') : (isAdminProfile ? 'USERS' : 'PROFILE'), icon: <Users className="w-[18px] h-[18px]" /> },
    { id: 'queue', label: uiLang === 'kn' ? 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್' : 'DASHBOARD', icon: <LayoutDashboard className="w-[18px] h-[18px]" /> },
  ];
  const mobileNavItems = mobileCandidates
    .filter((item) => allowedTabs.includes(item.id))
    .slice(0, 5);

  return (
    <>
      <div
        aria-hidden={isLocked ? true : undefined}
        className={`min-h-[100dvh] app-canvas-bg flex ${
          isLocked ? 'pointer-events-none select-none print:hidden' : ''
        }`}
      >
      {/* Desktop Sidebar */}
      {desktopSidebarOpen && (
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:sticky lg:top-0 lg:h-screen supports-[height:100dvh]:lg:h-[100dvh] bg-white border-r border-slate-200 shrink-0 pl-[env(safe-area-inset-left)]">
        <div className="px-4 py-3.5 min-h-[72px] border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0 flex-1">{renderDispensaryBrand()}</div>
          <button
            type="button"
            onClick={() => setDesktopSidebarOpen(false)}
            aria-label={uiLang === 'kn' ? 'ಮೆನು ಮುಚ್ಚಿ' : 'Close sidebar menu'}
            title={uiLang === 'kn' ? 'ಮೆನು ಮುಚ್ಚಿ' : 'Hide menu'}
            className="h-8 w-8 inline-flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg shrink-0 touch-manipulation transition-colors"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        </div>

        <nav
          aria-label="Primary navigation"
          className="flex-1 overflow-y-auto px-3 py-4 space-y-5"
        >
          {navGroups.map((group) => (
            <div key={group.id} className="space-y-1">
              <p className="px-3 pb-1.5 text-[11px] font-semibold text-slate-500 tracking-wide">
                {group.heading}
              </p>
              {group.items.map((item) => {
                const active = !selectedClaimId && effectiveTab === item.id;
                const badge = badgeForTab(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => navigateTo(item.id)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-xs font-medium rounded-lg transition-colors text-left leading-snug ${
                      active
                        ? 'app-nav-active shadow-xs'
                        : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      {item.icon}
                      {renderNavItemLabel(item.label, active)}
                    </span>
                    {badge && (
                      <span
                        className={`text-[11px] font-mono font-bold tabular-nums shrink-0 ${
                          active
                            ? 'text-white/90'
                            : badge.warn
                              ? 'text-amber-700'
                              : 'text-slate-500'
                        }`}
                      >
                        {badge.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-200 bg-slate-50/60">
          <div className="text-xs space-y-0.5">
            <p className="font-semibold text-slate-900 truncate uppercase">
              {profile.displayName}
            </p>
            <p className="font-mono text-[11px] text-slate-500 truncate">
              @{profile.username}
            </p>
            <p className="pt-0.5 text-[11px] font-medium text-teal-700 leading-snug">
              {formatStaffRoles(profile)}
            </p>
          </div>
        </div>
      </aside>
      )}

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/35 touch-none"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-white border-r border-slate-200 flex flex-col z-50 h-full max-h-[100dvh] pl-[env(safe-area-inset-left)] shadow-xl">
            <div className="px-4 pt-[max(0.65rem,env(safe-area-inset-top))] pb-2.5 min-h-14 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0 flex-1">{renderDispensaryBrand()}</div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label={uiLang === 'kn' ? 'ಮೆನು ಮುಚ್ಚಿ' : 'Close navigation menu'}
                className="h-10 w-10 inline-flex items-center justify-center text-slate-500 rounded-lg hover:bg-slate-100 shrink-0 touch-manipulation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav
              aria-label="Mobile drawer navigation"
              className="flex-1 overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch] px-3 py-4 space-y-5"
            >
              {navGroups.map((group) => (
                <div key={group.id} className="space-y-1">
                  <p className="px-3 pb-1 text-[11px] font-semibold text-slate-500 tracking-wide">
                    {group.heading}
                  </p>
                  {group.items.map((item) => {
                    const active = !selectedClaimId && effectiveTab === item.id;
                    const badge = badgeForTab(item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigateTo(item.id)}
                        className={`w-full min-h-[42px] flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium rounded-lg text-left leading-snug ${
                          active
                            ? 'app-nav-active'
                            : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          {item.icon}
                          {renderNavItemLabel(item.label, active)}
                        </span>
                        {badge && (
                          <span
                            className={`text-xs font-mono font-bold tabular-nums shrink-0 ${
                              active
                                ? 'text-white/90'
                                : badge.warn
                                  ? 'text-amber-700'
                                  : 'text-slate-500'
                            }`}
                          >
                            {badge.count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </nav>
            <div className="px-4 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-slate-200 bg-slate-50/60">
              <p className="text-xs font-semibold text-slate-900 uppercase">
                {profile.displayName}
              </p>
              <p className="text-[11px] font-mono text-slate-500">
                @{profile.username}
              </p>
              <p className="mt-0.5 text-[11px] font-medium text-teal-700 leading-snug">
                {formatStaffRoles(profile)}
              </p>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 flex flex-col min-w-0 overflow-x-hidden">
        {/* Clean single-row header on every viewport (mobile, tablet, Chrome desktop) */}
        <header className="no-print sticky top-0 z-20 lg:sticky bg-white/95 backdrop-blur-sm border-b border-slate-200 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] lg:pl-[max(1.5rem,env(safe-area-inset-left))] lg:pr-[max(1.5rem,env(safe-area-inset-right))] pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 min-h-14 lg:min-h-16 flex items-center gap-2 lg:gap-4">
          {/* Left: Menu trigger (mobile/iOS + desktop toggle) + Page Title */}
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden h-10 w-10 inline-flex items-center justify-center text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 shrink-0 touch-manipulation"
              aria-label={uiLang === 'kn' ? 'ಮೆನು ತೆರೆಯಿರಿ' : 'Open navigation menu'}
            >
              <Menu className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setDesktopSidebarOpen((prev) => !prev)}
              className="hidden lg:inline-flex h-9 w-9 items-center justify-center text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 hover:text-slate-900 shrink-0 touch-manipulation transition-colors"
              aria-label={
                desktopSidebarOpen
                  ? uiLang === 'kn'
                    ? 'ಮೆನು ಮುಚ್ಚಿ'
                    : 'Close sidebar menu'
                  : uiLang === 'kn'
                    ? 'ಮೆನು ತೆರೆಯಿರಿ'
                    : 'Open sidebar menu'
              }
              aria-expanded={desktopSidebarOpen}
              title={
                desktopSidebarOpen
                  ? uiLang === 'kn'
                    ? 'ಮೆನು ಮುಚ್ಚಿ'
                    : 'Hide menu'
                  : uiLang === 'kn'
                    ? 'ಮೆನು ತೆರೆಯಿರಿ'
                    : 'Show menu'
              }
            >
              {desktopSidebarOpen ? (
                <PanelLeftClose className="w-4 h-4" />
              ) : (
                <PanelLeftOpen className="w-4 h-4" />
              )}
            </button>
            <h1 className="text-sm lg:text-[15px] font-bold tracking-tight text-slate-900 font-display truncate">
              {selectedClaimId
                ? uiLang === 'kn'
                  ? 'ಫಾರ್ಮಸಿಸ್ಟ್ ಪರಿಶೀಲನಾ ಪಟ್ಟಿ'
                  : 'Pharmacist Scrutiny Statement'
                : navLabelForTab(effectiveTab)}
            </h1>
            <span className="hidden 2xl:inline text-xs text-slate-400 truncate">
              {breadcrumbTitle !== navLabelForTab(effectiveTab) ? breadcrumbTitle : ''}
            </span>
          </div>

          {/* Right: Quick Search + Options + Primary Action + Logout (always 1 crisp row) */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <GlobalClaimSearch
              claims={claims}
              onSelectClaim={openClaim}
              canSearchOffice={allowedTabs.includes('office')}
              onOpenOfficeBills={() => setActiveTab('office')}
            />

            <WorkspaceOptionsMenu
              userUid={profile.uid}
              isAdmin={isAdminProfile}
              onOpenLanguageEditor={
                isAdminProfile ? () => navigateTo('language') : undefined
              }
            />

            {canReceiveBills && effectiveTab !== 'intake' && (
              <button
                type="button"
                onClick={() => navigateTo('intake')}
                className="h-9 px-2.5 sm:px-3.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">{labels.receiveNewBill}</span>
                <span className="sm:hidden">New</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void secureSignOut()}
              aria-label={t('common.logout', 'Logout', 'ಲಾಗ್‌ಔಟ್')}
              title={t('common.logout', 'Logout', 'ಲಾಗ್‌ಔಟ್')}
              className="h-9 px-2.5 sm:px-3 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">{t('common.logout', 'Logout', 'ಲಾಗ್‌ಔಟ್')}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-2.5 pb-24 sm:p-4 sm:pb-24 lg:p-6 lg:pb-8 overflow-y-auto">
          {!selectedClaimId &&
            (effectiveTab === 'intake' ||
              effectiveTab === 'casework' ||
              effectiveTab === 'payment') && (
              <PipelineStrip
                counts={pipelineCounts}
                activeTab={effectiveTab}
                allowedTabs={allowedTabs}
                onNavigate={(tab) => navigateTo(tab)}
              />
            )}
          {!selectedClaimId &&
            (effectiveTab === 'queue' ||
              effectiveTab === 'casework' ||
              effectiveTab === 'payment' ||
              effectiveTab === 'billbook' ||
              effectiveTab === 'reports') &&
            (hasMoreClaims || claimsLoadNotice) && (
              <div className="no-print mb-3 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span className="font-medium tabular-nums">
                  {claimsLoadNotice ||
                    `Showing ${claims.length} recent bills. Load full year for complete reports & history.`}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    value={selectedLoadFy}
                    onChange={(e) => setSelectedLoadFy(e.target.value)}
                    aria-label="Financial year to load"
                    className="h-8 px-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-800"
                  >
                    {fyOptions.map((fy) => (
                      <option key={fy} value={fy}>
                        FY {fy}
                        {loadedFyList.includes(fy) ? ' ✓' : ''}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={loadingOlderClaims}
                    onClick={() => void handleLoadFullYear(selectedLoadFy)}
                    className="h-8 px-2.5 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 disabled:opacity-60 whitespace-nowrap"
                  >
                    {loadingOlderClaims ? 'Loading...' : 'Load Full Year'}
                  </button>
                  {canReadAllClaims && hasMoreClaims && (
                    <button
                      type="button"
                      disabled={loadingOlderClaims}
                      onClick={() => void handleLoadOlderClaims()}
                      className="h-8 px-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 disabled:opacity-60 whitespace-nowrap"
                    >
                      Load Older (+300)
                    </button>
                  )}
                </div>
              </div>
            )}
          {dataSyncError && (
            <div className="no-print mb-4 px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex flex-wrap items-center justify-between gap-2">
              <span>{dataSyncError}</span>
              <div className="flex items-center gap-2">
                {dataSyncError.includes('Reset Cache & Reload') && (
                  <button
                    type="button"
                    onClick={() => void resetLocalDatabaseCacheAndReload()}
                    className="px-2.5 py-1 text-[11px] font-semibold text-white bg-red-700 rounded hover:bg-red-800 whitespace-nowrap"
                  >
                    Reset Cache &amp; Reload
                  </button>
                )}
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
                onOpenHandoffReport={() => {
                  setPendingReportsTab('verification_handoff');
                  navigateTo('reports');
                }}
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
            ) : effectiveTab === 'billbook' ? (
              <IpBillBookView
                claims={claims}
                bankMap={bankMap}
                actor={profile}
                onSelectClaim={openClaim}
                onNewBill={canReceiveBills ? () => navigateTo('intake') : undefined}
                onDcBillMutated={() => setRefreshTick((t) => t + 1)}
                refreshTick={refreshTick}
                onOpenDcBill={(billId) => {
                  if (!allowedTabs.includes('casework')) return;
                  setPendingDcBillId(billId);
                  setSelectedClaimId(null);
                  setActiveTab('casework');
                }}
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
                initialTab={pendingReportsTab}
                onInitialTabConsumed={() => setPendingReportsTab(null)}
                onOpenDcBill={(billId) => {
                  if (!allowedTabs.includes('casework')) return;
                  setPendingDcBillId(billId);
                  setSelectedClaimId(null);
                  setActiveTab('casework');
                }}
              />
            ) : effectiveTab === 'office' ? (
              <OfficeBillsView actor={profile} />
            ) : effectiveTab === 'language' && isAdminProfile ? (
              <LanguageEditorView actor={profile} />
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
                  setBulkCleanupActive(false);
                  setRefreshTick((t) => t + 1);
                  setListenerRetryTick((t) => t + 1);
                }}
                onBulkCleanupChange={setBulkCleanupActive}
                onOpenClaim={openClaim}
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
        <div className={`grid gap-1 max-w-lg mx-auto ${mobileNavItems.length >= 5 ? 'grid-cols-5' : mobileNavItems.length === 3 ? 'grid-cols-3' : mobileNavItems.length === 2 ? 'grid-cols-2' : 'grid-cols-4'}`}>
          {mobileNavItems.map((item) => {
            const active = !selectedClaimId && effectiveTab === item.id;
            const badge = badgeForTab(item.id);
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => navigateTo(item.id)}
                className={`relative flex flex-col items-center justify-center gap-1 min-h-[50px] py-1.5 px-1 rounded-xl text-[10px] sm:text-[11px] tracking-tight transition-colors min-w-0 ${
                  active
                    ? 'text-teal-700 bg-teal-50 font-semibold'
                    : 'text-slate-500 font-medium hover:text-slate-800 active:bg-slate-100'
                }`}
              >
                <span className="relative inline-flex">
                  {item.icon}
                  {badge && (
                    <span
                      className={`absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full text-[10px] font-mono font-bold tabular-nums leading-4 text-center ${
                        badge.warn
                          ? 'bg-amber-600 text-white'
                          : 'bg-teal-700 text-white'
                      }`}
                    >
                      {badge.count > 99 ? '99+' : badge.count}
                    </span>
                  )}
                </span>
                <span className="leading-none whitespace-nowrap truncate max-w-full">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <NudiKeypadFloating />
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
