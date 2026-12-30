import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  ExternalLink,
  HardDriveDownload,
  History,
  KeyRound,
  Palette,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
  UserCircle,
  UserPlus,
  Users,
  Wifi,
  Wrench,
  X,
} from 'lucide-react';
import { useConfirm } from '../contexts/ConfirmContext';
import { useNudi } from '../contexts/NudiContext';
import {
  FONT_FAMILY_OPTIONS,
  FONT_SIZE_OPTIONS,
  THEME_COLOR_OPTIONS,
  useTheme,
} from '../contexts/ThemeContext';
import {
  formatFriendlyError,
  isFirestoreInternalAssertionError,
  markFirestoreAssertionFallback,
  setFirestoreAutoReconnectPaused,
} from '../lib/firebase';
import {
  clearAdminData,
  ClearDataTarget,
  DataCollectionCounts,
  exportFullAdminBackupJson,
  fetchAdminDataCounts,
  parseAdminBackupPreview,
  restoreAdminBackupJson,
} from '../services/adminDataService';
import {
  checkAppConnection,
  clearBrowserCachesOnly,
  ConnectionCheckResult,
  FIREBASE_AUTH_USERS_URL,
  FIREBASE_DB_CONSOLE_URL,
  hardRefreshApp,
  reconnectDatabase,
  resetLocalDatabaseCacheAndReload,
} from '../services/appHealthService';
import {
  adminDeleteStaffMember,
  adminUpdateStaffMember,
  fetchStaffDirectory,
  isBootstrappedAdmin,
  normalizeUsername,
  saveMyStaffProfile,
} from '../services/claimsService';
import {
  createStaffAccountWithPassword,
  DEFAULT_STAFF_PASSWORD,
  DEFAULT_STAFF_USERNAME,
  extractAuthUsername,
  fetchStaffAuthEmails,
  FIREBASE_AUTH_PROVIDERS_URL,
  isStaffAliasEmail,
  MAX_STAFF_PASSWORD_LENGTH,
  MIN_STAFF_PASSWORD_LENGTH,
  normalizeLoginUsername,
  reissueStaffLoginAccount,
  resetStaffCredentials,
  SEVEN_DIGIT_USERNAME_REGEX,
} from '../services/staffAuthService';
import {
  ASSIGNABLE_STAFF_ROLES,
  formatStaffRoles,
  getDesignationOptionsForRoles,
  getPrimaryStaffRole,
  getStaffRoles,
  hasAdminAccess,
  ROLE_DESIGNATION_OPTIONS,
  STAFF_ROLE_LABELS,
  StaffPublic,
  StaffRole,
  VALIDATION_LIMITS,
} from '../types/claims';
import { StartingNumbersCard } from './StartingNumbersCard';
import { StatusPortalControlCard } from './StatusPortalControlCard';
import { AdminAuditLogPanel } from './AdminAuditLogPanel';

interface TeamRolesViewProps {
  currentUser: StaffPublic;
  userEmail: string;
  onProfileUpdated: (updated: StaffPublic) => void;
  onDataCleared?: () => void;
  onBulkCleanupChange?: (active: boolean) => void;
  onOpenClaim?: (claimId: string) => void;
}

const ROLE_LABELS = STAFF_ROLE_LABELS;

type TeamRolesTab = 'directory' | 'add_user' | 'audit' | 'profile' | 'tools';

export const TeamRolesView: React.FC<TeamRolesViewProps> = ({
  currentUser,
  userEmail,
  onProfileUpdated,
  onDataCleared,
  onBulkCleanupChange,
  onOpenClaim,
}) => {
  const confirmAction = useConfirm();
  const { bi } = useNudi();
  const isAdmin = hasAdminAccess(currentUser);
  const isStrictAdmin = isAdmin && isBootstrappedAdmin(userEmail);
  const {
    allRolePrefs,
    setThemeColor,
    setFontFamily,
    setFontSize,
    applyToAllRoles,
    resetRoleTheme,
  } = useTheme();
  const [selectedThemeRole, setSelectedThemeRole] = useState<StaffRole>(
    currentUser.role === 'pharmacist' ? 'casework' : currentUser.role
  );
  const [themeAppliedMsg, setThemeAppliedMsg] = useState<string | null>(null);
  const [staffList, setStaffList] = useState<StaffPublic[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  // Navigation & directory filter state
  const [activeTab, setActiveTab] = useState<TeamRolesTab>(
    isAdmin ? 'directory' : 'profile'
  );
  const [dirSearch, setDirSearch] = useState('');
  const [dirStatusFilter, setDirStatusFilter] = useState<
    'all' | 'active' | 'suspended'
  >('all');
  const [dirRoleFilter, setDirRoleFilter] = useState<'all' | StaffRole>('all');
  const [resetCopiedText, setResetCopiedText] = useState<string | null>(null);
  const [copiedNotice, setCopiedNotice] = useState(false);

  // Own profile edit state
  const [myUsername, setMyUsername] = useState(currentUser.username);
  const [myDisplayName, setMyDisplayName] = useState(currentUser.displayName);
  const [myDepartment, setMyDepartment] = useState(currentUser.department);
  const [savingMine, setSavingMine] = useState(false);
  const [mineMessage, setMineMessage] = useState<string | null>(null);

  // Admin-only Create Staff Login (Username & Password) state
  const [newUsername, setNewUsername] = useState(DEFAULT_STAFF_USERNAME);
  const [newPassword, setNewPassword] = useState(DEFAULT_STAFF_PASSWORD);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newRoles, setNewRoles] = useState<StaffRole[]>(['intake']);
  const [newDesignation, setNewDesignation] = useState(
    ROLE_DESIGNATION_OPTIONS.intake?.[0] || ''
  );
  const [creatingStaff, setCreatingStaff] = useState(false);
  const [createStaffError, setCreateStaffError] = useState<string | null>(null);
  const [createStaffSuccess, setCreateStaffSuccess] = useState<string | null>(
    null
  );

  // Admin-only Edit User modal state
  const [authEmailsByUid, setAuthEmailsByUid] = useState<Record<string, string>>({});
  const [directoryNotice, setDirectoryNotice] = useState<string | null>(null);
  const [editingMember, setEditingMember] = useState<StaffPublic | null>(null);
  const [editUsername, setEditUsername] = useState('');
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editRoles, setEditRoles] = useState<StaffRole[]>(['intake']);
  const [editDesignation, setEditDesignation] = useState('');
  const [editActive, setEditActive] = useState(true);
  const [editReissuePassword, setEditReissuePassword] = useState('');
  const [showEditReissuePassword, setShowEditReissuePassword] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Admin-only Reset Username & Password modal state
  const [resettingMember, setResettingMember] = useState<StaffPublic | null>(null);
  const [resetUsername, setResetUsername] = useState(DEFAULT_STAFF_USERNAME);
  const [resetPassword, setResetPassword] = useState(DEFAULT_STAFF_PASSWORD);
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [savingReset, setSavingReset] = useState(false);

  // Admin-only App Speed & Recovery state
  const [healthResult, setHealthResult] = useState<ConnectionCheckResult | null>(null);
  const [healthBusy, setHealthBusy] = useState<
    null | 'check' | 'reconnect' | 'cache' | 'reset_local'
  >(null);
  const [healthNotice, setHealthNotice] = useState<string | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);

  // Admin-only Clear Data state
  const [dataCounts, setDataCounts] = useState<DataCollectionCounts | null>(null);
  const [loadingCounts, setLoadingCounts] = useState(false);
  const [clearingTarget, setClearingTarget] = useState<ClearDataTarget | null>(null);
  const [clearProgress, setClearProgress] = useState<string | null>(null);
  const [clearSuccess, setClearSuccess] = useState<string | null>(null);
  const [clearError, setClearError] = useState<string | null>(null);
  const [clearErrorNeedsReset, setClearErrorNeedsReset] = useState(false);
  const [clearAllConfirmText, setClearAllConfirmText] = useState('');
  const [downloadingBackup, setDownloadingBackup] = useState(false);
  const [restoringBackup, setRestoringBackup] = useState(false);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const clearingLockRef = useRef(false);

  const loadDirectory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchStaffDirectory(isAdmin);
      setStaffList(list);
      if (isAdmin) {
        try {
          const emailMap = await fetchStaffAuthEmails();
          setAuthEmailsByUid(emailMap);
        } catch {
          setAuthEmailsByUid({});
        }
      } else {
        setAuthEmailsByUid({});
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load office directory.'
      );
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  const loadDataCounts = useCallback(async () => {
    if (!isStrictAdmin) return;
    setLoadingCounts(true);
    setClearError(null);
    try {
      const counts = await fetchAdminDataCounts(currentUser);
      setDataCounts(counts);
    } catch (err) {
      setClearError(formatFriendlyError(err, 'Unable to load record counts.'));
    } finally {
      setLoadingCounts(false);
    }
  }, [isStrictAdmin, currentUser]);

  useEffect(() => {
    if (isStrictAdmin) {
      void loadDataCounts();
    }
  }, [isStrictAdmin, loadDataCounts]);

  const handleClearData = async (
    target: ClearDataTarget,
    label: string,
    count: number | null
  ) => {
    if (!isStrictAdmin || clearingTarget || clearingLockRef.current) return;

    if (target === 'all' && clearAllConfirmText.trim().toUpperCase() !== 'CLEAR ALL') {
      setClearError('Please type CLEAR ALL in the confirmation box first.');
      return;
    }

    clearingLockRef.current = true;
    const ok = await confirmAction({
      tone: 'danger',
      title: target === 'all' ? 'Clear ALL Application Data?' : `Clear ${label}?`,
      message:
        target === 'all'
          ? 'This will permanently delete all reimbursement claims, line items, saved DC Bills, Payment Annexures, printed MR IP Bill Book copies, IP Bank Directory entries, saved Office Bills, Office Bill Payees, and local drafts. Staff accounts, roles, themes, and append-only audit history are preserved. This cannot be undone.'
          : `This will permanently delete ${label}. This action cannot be undone.`,
      details: [
        { label: 'Target', value: label },
        ...(count !== null ? [{ label: 'Current Records', value: String(count) }] : []),
        { label: 'Authorized By', value: `${currentUser.displayName} (Admin)` },
      ],
      confirmLabel: target === 'all' ? 'Delete All Data' : `Clear ${label}`,
    });
    if (!ok) {
      clearingLockRef.current = false;
      return;
    }

    setClearingTarget(target);
    setClearError(null);
    setClearErrorNeedsReset(false);
    setClearSuccess(null);
    setClearProgress('Pausing live sync and starting cleanup...');
    let hitAssertion = false;
    let notifiedCleared = false;
    setFirestoreAutoReconnectPaused(true);
    onBulkCleanupChange?.(true);
    try {
      // Allow active onSnapshot listeners to unsubscribe before bulk deletes
      await new Promise((resolve) => window.setTimeout(resolve, 250));
      const res = await clearAdminData(currentUser, target, (msg) => {
        setClearProgress(msg);
      });
      const summaryParts: string[] = [];
      if (res.deletedClaims > 0) summaryParts.push(`${res.deletedClaims} claim(s)`);
      if (res.deletedLineItems > 0) summaryParts.push(`${res.deletedLineItems} line item(s)`);
      if (res.deletedDcBills > 0) summaryParts.push(`${res.deletedDcBills} DC Bill(s)`);
      if (res.deletedPaymentPrints > 0) summaryParts.push(`${res.deletedPaymentPrints} Payment Annexure(s)`);
      if (res.deletedIpBillBookPrints > 0) summaryParts.push(`${res.deletedIpBillBookPrints} IP Bill Book print(s)`);
      if (res.deletedIpBankAccounts > 0) summaryParts.push(`${res.deletedIpBankAccounts} IP Bank record(s)`);
      if (res.deletedOfficeBills > 0) summaryParts.push(`${res.deletedOfficeBills} Office Bill(s)`);
      if (res.deletedOfficePayees > 0) summaryParts.push(`${res.deletedOfficePayees} Office Payee(s)`);
      if (res.clearedLocalKeys > 0) summaryParts.push(`${res.clearedLocalKeys} local draft(s)`);
      setClearSuccess(
        summaryParts.length > 0
          ? `Cleared: ${summaryParts.join(', ')}.`
          : `${label} is already empty.`
      );
      if (target === 'all') {
        setClearAllConfirmText('');
      }
      await loadDataCounts();
      notifiedCleared = true;
      onDataCleared?.();
    } catch (err) {
      hitAssertion = isFirestoreInternalAssertionError(err);
      if (hitAssertion) {
        markFirestoreAssertionFallback();
      }
      setClearErrorNeedsReset(hitAssertion);
      setClearError(formatFriendlyError(err, `Unable to clear ${label}.`));
    } finally {
      if (!hitAssertion) {
        setFirestoreAutoReconnectPaused(false);
        if (!notifiedCleared) {
          onBulkCleanupChange?.(false);
        }
      }
      clearingLockRef.current = false;
      setClearingTarget(null);
      setClearProgress(null);
    }
  };

  const handleDownloadFullBackup = async () => {
    if (!isStrictAdmin || downloadingBackup || restoringBackup || clearingTarget) return;
    setDownloadingBackup(true);
    setClearError(null);
    setClearSuccess(null);
    setClearProgress('Starting full JSON backup...');
    try {
      const res = await exportFullAdminBackupJson(currentUser, (msg) => {
        setClearProgress(msg);
      });
      setClearSuccess(
        `Backup downloaded (${res.fileName}): ${res.counts.claims} claim(s), ${res.counts.lineItems} line item(s), ${res.counts.dcBills} DC Bill(s), ${res.counts.paymentPrints} Payment Annexure(s), ${res.counts.ipBillBookPrints} Bill Book print(s), ${res.counts.ipBankAccounts} IP Bank record(s), ${res.counts.officeBills} Office Bill(s), ${res.counts.officePayees} Office Payee(s).`
      );
    } catch (err) {
      setClearError(
        formatFriendlyError(err, 'Unable to download full backup.')
      );
    } finally {
      setDownloadingBackup(false);
      setClearProgress(null);
    }
  };

  const handleRestoreFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !isStrictAdmin || restoringBackup || downloadingBackup || clearingTarget) {
      return;
    }
    setClearError(null);
    setClearSuccess(null);
    try {
      const preview = await parseAdminBackupPreview(file);
      const totalInFile =
        preview.counts.claims +
        preview.counts.lineItems +
        preview.counts.dcBills +
        preview.counts.paymentPrints +
        preview.counts.ipBillBookPrints +
        preview.counts.ipBankAccounts +
        preview.counts.officeBills +
        preview.counts.officePayees;
      const ok = await confirmAction({
        tone: 'save',
        title: 'Restore Missing Records from Backup?',
        message:
          'Safe restore adds only records that are missing from the database. Existing records will NOT be overwritten.',
        details: [
          { label: 'Backup File', value: file.name },
          {
            label: 'Exported',
            value: preview.exportedAt
              ? new Date(preview.exportedAt).toLocaleString('en-IN')
              : 'Unknown',
          },
          { label: 'Claims / Line Items', value: `${preview.counts.claims} / ${preview.counts.lineItems}` },
          { label: 'DC / Payment / Bill Book', value: `${preview.counts.dcBills} / ${preview.counts.paymentPrints} / ${preview.counts.ipBillBookPrints}` },
          { label: 'Bank / Office Bills / Payees', value: `${preview.counts.ipBankAccounts} / ${preview.counts.officeBills} / ${preview.counts.officePayees}` },
          { label: 'Total Records in File', value: String(totalInFile) },
        ],
        confirmLabel: 'Restore Missing Records',
      });
      if (!ok) return;

      setRestoringBackup(true);
      setClearProgress('Starting safe backup restore...');
      const res = await restoreAdminBackupJson(
        currentUser,
        file,
        { overwriteExisting: false },
        (msg) => setClearProgress(msg)
      );
      setClearSuccess(
        `Restore finished: ${res.restored} restored, ${res.skipped} already existed (skipped)${
          res.failed > 0 ? `, ${res.failed} could not be restored` : ''
        }.`
      );
      await loadDataCounts();
      onDataCleared?.();
    } catch (err) {
      setClearError(formatFriendlyError(err, 'Unable to restore backup file.'));
    } finally {
      setRestoringBackup(false);
      setClearProgress(null);
    }
  };

  const handleCheckConnection = async () => {
    if (!isAdmin || healthBusy) return;
    setHealthBusy('check');
    setHealthNotice(null);
    setHealthError(null);
    try {
      const result = await checkAppConnection(currentUser.uid);
      setHealthResult(result);
    } catch (err) {
      setHealthError(
        formatFriendlyError(err, 'Unable to check app connection right now.')
      );
    } finally {
      setHealthBusy(null);
    }
  };

  const handleReconnectDb = async () => {
    if (!isAdmin || healthBusy) return;
    setHealthBusy('reconnect');
    setHealthNotice(null);
    setHealthError(null);
    try {
      await reconnectDatabase();
      const result = await checkAppConnection(currentUser.uid);
      setHealthResult(result);
      setHealthNotice('Database connection refreshed.');
    } catch (err) {
      setHealthError(
        formatFriendlyError(err, 'Unable to reconnect to the database.')
      );
    } finally {
      setHealthBusy(null);
    }
  };

  const handleClearBrowserCache = async () => {
    if (!isAdmin || healthBusy) return;
    setHealthBusy('cache');
    setHealthNotice(null);
    setHealthError(null);
    try {
      const res = await clearBrowserCachesOnly();
      setHealthNotice(
        `Cleared ${res.cachesCleared} cached bundle(s), ${res.tempKeysCleared} temp key(s), and checked ${res.workersUpdated} background worker(s). Cloud data and logins were not touched.`
      );
    } catch (err) {
      setHealthError(
        formatFriendlyError(err, 'Unable to clear browser cache.')
      );
    } finally {
      setHealthBusy(null);
    }
  };

  const handleResetLocalDbCache = async () => {
    if (!isAdmin || healthBusy) return;
    const ok = await confirmAction({
      tone: 'save',
      title: 'Reset Local Device Cache & Reload?',
      message:
        'This clears only the temporary offline cache stored on this browser/device and reloads the app. All saved claims, DC Bills, Payment records, bank details, and staff accounts in the cloud database remain completely safe.',
      details: [
        { label: 'Device Cache', value: 'Cleared & rebuilt cleanly' },
        { label: 'Cloud Database', value: 'Preserved (no data deleted)' },
      ],
      confirmLabel: 'Reset Cache & Reload',
    });
    if (!ok) return;
    setHealthBusy('reset_local');
    setHealthNotice(null);
    setHealthError(null);
    try {
      await resetLocalDatabaseCacheAndReload();
    } catch (err) {
      setHealthError(
        formatFriendlyError(err, 'Unable to reset local device cache.')
      );
      setHealthBusy(null);
    }
  };

  const handleSaveMine = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await confirmAction({
      tone: 'save',
      title: 'Save Profile Changes?',
      message: 'Confirm updating your office username and profile details.',
      details: [
        { label: 'Username', value: `@${normalizeUsername(myUsername)}` },
        { label: 'Display Name', value: myDisplayName || '—' },
      ],
      confirmLabel: 'Save Profile',
    });
    if (!ok) return;
    setSavingMine(true);
    setMineMessage(null);
    setError(null);
    try {
      const updated = await saveMyStaffProfile({
        uid: currentUser.uid,
        email: userEmail,
        username: normalizeUsername(myUsername),
        displayName: myDisplayName,
        department: myDepartment,
        licenseNumber: '',
        contactPhone: '',
        existingProfile: currentUser,
      });
      onProfileUpdated(updated);
      setMineMessage('Your office username and profile have been updated.');
      await loadDirectory();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to update profile.'
      );
    } finally {
      setSavingMine(false);
    }
  };

  const toggleRoleInList = (list: StaffRole[], role: StaffRole): StaffRole[] => {
    if (list.includes(role)) {
      if (list.length === 1) return list; // keep at least one role
      return list.filter((r) => r !== role);
    }
    return [...list, role];
  };

  const handleToggleNewRole = (role: StaffRole) => {
    setNewRoles((prev) => {
      const next = toggleRoleInList(prev, role);
      const opts = getDesignationOptionsForRoles(next);
      if (opts.length > 0 && !opts.includes(newDesignation)) {
        setNewDesignation(opts[0]);
      }
      return next;
    });
  };

  const openEditModal = (member: StaffPublic) => {
    setEditingMember(member);
    setEditUsername(member.username);
    setEditDisplayName(member.displayName);
    setEditRoles(getStaffRoles(member));
    setEditDesignation(member.department || '');
    setEditActive(member.active);
    setEditReissuePassword('');
    setShowEditReissuePassword(false);
    setEditError(null);
  };

  const openResetModal = (member: StaffPublic) => {
    setResettingMember(member);
    setResetUsername(DEFAULT_STAFF_USERNAME);
    setResetPassword(DEFAULT_STAFF_PASSWORD);
    setShowResetPassword(false);
    setResetError(null);
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !resettingMember || savingReset) return;
    const cleanUser = normalizeLoginUsername(resetUsername);
    if (
      cleanUser.length < VALIDATION_LIMITS.USERNAME_MIN ||
      cleanUser.length > VALIDATION_LIMITS.USERNAME_MAX ||
      !VALIDATION_LIMITS.USERNAME_REGEX.test(cleanUser)
    ) {
      setResetError(
        `Username must be ${VALIDATION_LIMITS.USERNAME_MIN}-${VALIDATION_LIMITS.USERNAME_MAX} characters (default: ${DEFAULT_STAFF_USERNAME}).`
      );
      return;
    }
    if (
      resetPassword.length < MIN_STAFF_PASSWORD_LENGTH ||
      resetPassword.length > MAX_STAFF_PASSWORD_LENGTH
    ) {
      setResetError(
        `Password must be between ${MIN_STAFF_PASSWORD_LENGTH} and ${MAX_STAFF_PASSWORD_LENGTH} characters (default: ${DEFAULT_STAFF_PASSWORD}).`
      );
      return;
    }

    setSavingReset(true);
    setResetError(null);
    setError(null);
    setDirectoryNotice(null);
    setResetCopiedText(null);
    setCopiedNotice(false);
    try {
      const result = await resetStaffCredentials(
        {
          member: resettingMember,
          oldAuthEmail: authEmailsByUid[resettingMember.uid] || null,
          newUsername: cleanUser,
          newPassword: resetPassword,
        },
        currentUser,
        staffList,
        authEmailsByUid
      );
      const usedDefaultPwd = resetPassword === DEFAULT_STAFF_PASSWORD;
      setDirectoryNotice(
        `Reset login for ${result.member.displayName}. New Login ID: @${result.member.username} · ${
          usedDefaultPwd
            ? `Default password set (${DEFAULT_STAFF_PASSWORD}).`
            : 'Custom password set.'
        } On next sign-in, the user will immediately set their personal 7-digit username and password.`
      );
      setResetCopiedText(
        usedDefaultPwd
          ? `Username: ${result.member.username}\nPassword: ${DEFAULT_STAFF_PASSWORD}`
          : null
      );
      setResettingMember(null);
      setResetUsername(DEFAULT_STAFF_USERNAME);
      setResetPassword(DEFAULT_STAFF_PASSWORD);
      setShowResetPassword(false);
      await loadDirectory();
    } catch (err) {
      setResetError(
        formatFriendlyError(err, 'Unable to reset staff username and password.')
      );
    } finally {
      setSavingReset(false);
    }
  };

  const handleToggleEditRole = (role: StaffRole) => {
    if (
      editingMember &&
      editingMember.uid === currentUser.uid &&
      role === 'admin' &&
      editRoles.includes('admin')
    ) {
      return; // prevent removing own admin role
    }
    setEditRoles((prev) => {
      const next = toggleRoleInList(prev, role);
      const opts = getDesignationOptionsForRoles(next);
      if (opts.length > 0 && !opts.includes(editDesignation)) {
        setEditDesignation(opts[0]);
      }
      return next;
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !editingMember || savingEdit) return;
    const cleanUser = normalizeLoginUsername(editUsername);
    const cleanName = editDisplayName.trim();
    if (
      cleanUser.length < VALIDATION_LIMITS.USERNAME_MIN ||
      cleanUser.length > VALIDATION_LIMITS.USERNAME_MAX ||
      !VALIDATION_LIMITS.USERNAME_REGEX.test(cleanUser)
    ) {
      setEditError(
        `Username must be ${VALIDATION_LIMITS.USERNAME_MIN}-${VALIDATION_LIMITS.USERNAME_MAX} characters (e.g. a 7-digit number like 1234567, or lowercase letters/numbers/._-).`
      );
      return;
    }
    if (cleanName.length < VALIDATION_LIMITS.DISPLAY_NAME_MIN) {
      setEditError('Full Display Name must be at least 2 characters.');
      return;
    }
    if (editRoles.length === 0) {
      setEditError('Select at least one role.');
      return;
    }

    const editingAuthEmail = authEmailsByUid[editingMember.uid] || '';
    const editingIsPasswordAccount =
      editingAuthEmail === '' || isStaffAliasEmail(editingAuthEmail);
    const shouldReissue =
      editingMember.uid !== currentUser.uid &&
      editingIsPasswordAccount &&
      editReissuePassword.length > 0;

    if (
      shouldReissue &&
      (editReissuePassword.length < MIN_STAFF_PASSWORD_LENGTH ||
        editReissuePassword.length > MAX_STAFF_PASSWORD_LENGTH)
    ) {
      setEditError(
        `New password must be between ${MIN_STAFF_PASSWORD_LENGTH} and ${MAX_STAFF_PASSWORD_LENGTH} characters.`
      );
      return;
    }

    setSavingEdit(true);
    setEditError(null);
    setError(null);
    setDirectoryNotice(null);
    setResetCopiedText(null);
    setCopiedNotice(false);
    try {
      const primaryRole = getPrimaryStaffRole(editRoles);
      if (shouldReissue) {
        const reissued = await reissueStaffLoginAccount(
          {
            oldMember: editingMember,
            oldAuthEmail: editingAuthEmail || null,
            newUsername: cleanUser,
            newPassword: editReissuePassword,
            displayName: cleanName,
            roles: editRoles,
            department: editDesignation,
            active: editActive,
          },
          currentUser,
          staffList
        );
        setDirectoryNotice(
          `Issued working login @${reissued.username}. The staff member can now sign in with @${reissued.username} and the new password.`
        );
      } else {
        await adminUpdateStaffMember(editingMember.uid, currentUser.uid, {
          username: cleanUser,
          displayName: cleanName,
          role: primaryRole,
          roles: editRoles,
          department: editDesignation,
          active: editingMember.uid === currentUser.uid ? true : editActive,
          licenseNumber: '',
        });
        if (editingMember.uid === currentUser.uid) {
          onProfileUpdated({
            ...currentUser,
            username: cleanUser,
            displayName: cleanName,
            role: primaryRole,
            roles: editRoles,
            department: editDesignation,
            licenseNumber: '',
            active: true,
          });
        }
      }
      setEditingMember(null);
      setEditReissuePassword('');
      setShowEditReissuePassword(false);
      await loadDirectory();
    } catch (err) {
      setEditError(formatFriendlyError(err, 'Unable to update staff user.'));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleActive = async (member: StaffPublic) => {
    if (!isAdmin || member.uid === currentUser.uid) return;
    setSavingId(member.uid);
    setError(null);
    try {
      await adminUpdateStaffMember(member.uid, currentUser.uid, {
        roles: getStaffRoles(member),
        active: !member.active,
        department: member.department,
        licenseNumber: '',
      });
      await loadDirectory();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to update staff status.'
      );
    } finally {
      setSavingId(null);
    }
  };

  const handleDeleteMember = async (member: StaffPublic) => {
    if (!isAdmin || member.uid === currentUser.uid) return;
    const ok = await confirmAction({
      tone: 'danger',
      title: `Remove @${member.username}?`,
      message:
        'This will permanently remove this user from the office directory and immediately revoke their access to the portal.',
      details: [
        { label: 'Username', value: `@${member.username}` },
        { label: 'Display Name', value: member.displayName },
        { label: 'Roles', value: formatStaffRoles(member) },
      ],
      confirmLabel: 'Remove User',
    });
    if (!ok) return;
    setSavingId(member.uid);
    setError(null);
    try {
      await adminDeleteStaffMember(member.uid, currentUser.uid);
      await loadDirectory();
    } catch (err) {
      setError(formatFriendlyError(err, 'Unable to remove user.'));
    } finally {
      setSavingId(null);
    }
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || creatingStaff) return;

    const cleanUsername = normalizeLoginUsername(newUsername);
    const cleanName = newDisplayName.trim().toUpperCase();
    if (!SEVEN_DIGIT_USERNAME_REGEX.test(cleanUsername)) {
      setCreateStaffError(
        'Username must be exactly a 7-digit number (for example: 1234567 or 2480179).'
      );
      return;
    }
    if (
      newPassword.length < MIN_STAFF_PASSWORD_LENGTH ||
      newPassword.length > MAX_STAFF_PASSWORD_LENGTH
    ) {
      setCreateStaffError(
        `Password must be between ${MIN_STAFF_PASSWORD_LENGTH} and ${MAX_STAFF_PASSWORD_LENGTH} characters.`
      );
      return;
    }
    if (cleanName.length < VALIDATION_LIMITS.DISPLAY_NAME_MIN) {
      setCreateStaffError('Full Display Name must be at least 2 characters.');
      return;
    }
    if (newRoles.length === 0) {
      setCreateStaffError('Select at least one role for the employee.');
      return;
    }

    const ok = await confirmAction({
      tone: 'save',
      title: 'Create Staff Login Account?',
      message:
        'This will create a new staff login with the assigned roles and immediately allow access to the portal.',
      details: [
        { label: 'Username', value: `@${cleanUsername}` },
        { label: 'Display Name', value: cleanName },
        {
          label: 'Roles',
          value: newRoles.map((r) => ROLE_LABELS[r]).join(' · '),
        },
        { label: 'Designation', value: newDesignation || '—' },
      ],
      confirmLabel: 'Create Login',
    });
    if (!ok) return;

    setCreatingStaff(true);
    setCreateStaffError(null);
    setCreateStaffSuccess(null);
    try {
      const primaryRole = getPrimaryStaffRole(newRoles);
      const created = await createStaffAccountWithPassword(
        {
          username: cleanUsername,
          password: newPassword,
          displayName: cleanName,
          role: primaryRole,
          roles: newRoles,
          department: newDesignation,
          licenseNumber: '',
        },
        currentUser,
        staffList
      );
      setNewUsername(DEFAULT_STAFF_USERNAME);
      setNewPassword(DEFAULT_STAFF_PASSWORD);
      setShowNewPassword(false);
      setNewDisplayName('');
      setNewRoles(['intake']);
      setNewDesignation(ROLE_DESIGNATION_OPTIONS.intake?.[0] || '');
      setCreateStaffSuccess(
        `Created login @${created.username} (${formatStaffRoles(created)}). On first login, the user must replace the default password ("${DEFAULT_STAFF_PASSWORD}") and can set their personal 7-digit username immediately.`
      );
      await loadDirectory();
    } catch (err) {
      setCreateStaffError(
        formatFriendlyError(err, 'Unable to create staff login.')
      );
    } finally {
      setCreatingStaff(false);
    }
  };

  const effectiveTab: TeamRolesTab = isAdmin ? activeTab : 'profile';

  const normalizedSearch = dirSearch.trim().toLowerCase();
  const filteredStaffList = staffList.filter((m) => {
    if (dirStatusFilter === 'active' && !m.active) return false;
    if (dirStatusFilter === 'suspended' && m.active) return false;
    const memberRoles = getStaffRoles(m);
    if (dirRoleFilter !== 'all' && !memberRoles.includes(dirRoleFilter)) {
      return false;
    }
    if (!normalizedSearch) return true;
    const authEmail = (authEmailsByUid[m.uid] || '').toLowerCase();
    const roleText = memberRoles
      .map((r) => ROLE_LABELS[r].toLowerCase())
      .join(' ');
    return (
      m.username.toLowerCase().includes(normalizedSearch) ||
      m.displayName.toLowerCase().includes(normalizedSearch) ||
      (m.department || '').toLowerCase().includes(normalizedSearch) ||
      authEmail.includes(normalizedSearch) ||
      roleText.includes(normalizedSearch)
    );
  });

  const hasActiveDirFilter =
    normalizedSearch !== '' ||
    dirStatusFilter !== 'all' ||
    dirRoleFilter !== 'all';

  const handleCopyDefaultLogin = async () => {
    if (!resetCopiedText) return;
    try {
      await navigator.clipboard.writeText(resetCopiedText);
      setCopiedNotice(true);
      window.setTimeout(() => setCopiedNotice(false), 2000);
    } catch {
      // Clipboard API may be blocked in restricted contexts
    }
  };

  const adminTabs: Array<{
    id: TeamRolesTab;
    label: string;
    shortLabel: string;
    icon: React.FC<{ className?: string }>;
    badge?: number;
  }> = [
    {
      id: 'directory',
      label: 'Directory',
      shortLabel: 'Directory',
      icon: Users,
      badge: staffList.length,
    },
    {
      id: 'add_user',
      label: 'Add User',
      shortLabel: 'Add User',
      icon: UserPlus,
    },
    {
      id: 'audit',
      label: 'Audit Log',
      shortLabel: 'Audit',
      icon: History,
    },
    {
      id: 'profile',
      label: 'My Profile',
      shortLabel: 'Profile',
      icon: UserCircle,
    },
    {
      id: 'tools',
      label: 'Tools & Recovery',
      shortLabel: 'Tools',
      icon: Wrench,
    },
  ];

  return (
    <div className="max-w-5xl mx-auto space-y-3.5 sm:space-y-5">
      <div className="pb-3 sm:pb-4 border-b border-slate-200">
        <h1 className="text-base sm:text-xl font-bold text-slate-900 leading-snug">
          {isAdmin
            ? bi('Office Usernames & Role Permissions', 'ಕಚೇರಿ ಬಳಕೆದಾರ ಹೆಸರುಗಳು ಮತ್ತು ಪಾತ್ರಗಳು')
            : bi('My Profile & Display Settings', 'ನನ್ನ ಪ್ರೊಫೈಲ್ ಮತ್ತು ಡಿಸ್‌ಪ್ಲೇ ಸೆಟ್ಟಿಂಗ್ಸ್')}
        </h1>
        <p className="mt-0.5 sm:mt-1 text-[11px] sm:text-xs text-slate-500">
          {isAdmin
            ? bi(
                'Manage your verified office username, staff logins, and colleague permissions.',
                'ಕಚೇರಿ ಬಳಕೆದಾರ ಹೆಸರುಗಳು, ಸಿಬ್ಬಂದಿ ಲಾಗಿನ್‌ಗಳು ಮತ್ತು ಅನುಮತಿಗಳನ್ನು ನಿರ್ವಹಿಸಿ.'
              )
            : bi(
                'View your office username, update your designation, and customize your display preferences.',
                'ನಿಮ್ಮ ಕಚೇರಿ ಬಳಕೆದಾರ ಹೆಸರು, ಹುದ್ದೆ ಮತ್ತು ಡಿಸ್‌ಪ್ಲೇ ಆಯ್ಕೆಗಳನ್ನು ನವೀಕರಿಸಿ.'
              )}
        </p>

        {isAdmin && (
          <nav
            aria-label="Usernames and Roles sections"
            className="mt-3 sm:mt-4 -mb-3 sm:-mb-4 flex items-center gap-1 overflow-x-auto no-scrollbar"
          >
            {adminTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = effectiveTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`shrink-0 px-3 sm:px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                    isActive
                      ? 'border-teal-700 text-teal-800 bg-teal-50/50 rounded-t-lg'
                      : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-t-lg'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">{tab.label}</span>
                  <span className="sm:hidden">{tab.shortLabel}</span>
                  {typeof tab.badge === 'number' && (
                    <span
                      className={`ml-0.5 px-1.5 py-0.5 text-[11px] font-mono rounded-full leading-none ${
                        isActive
                          ? 'bg-teal-100 text-teal-800'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        )}
      </div>

      {error && (
        <div className="p-3 sm:p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Own Profile Section */}
      {effectiveTab === 'profile' && (
      <section className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              My Office Login Identity
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Signed in as {userEmail} · Roles: {formatStaffRoles(currentUser)}
            </p>
          </div>
          <span className="font-mono text-xs text-teal-800">
            @{currentUser.username}
          </span>
        </div>

        <form
          onSubmit={handleSaveMine}
          className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4 items-end"
        >
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Username
            </label>
            <input
              type="text"
              required
              readOnly={!isAdmin}
              value={myUsername}
              onChange={(e) => setMyUsername(e.target.value)}
              maxLength={VALIDATION_LIMITS.USERNAME_MAX}
              className={`w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg ${
                !isAdmin ? 'bg-slate-50 text-slate-600 cursor-not-allowed' : ''
              }`}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Full Display Name
            </label>
            <input
              type="text"
              required
              value={myDisplayName}
              onChange={(e) => setMyDisplayName(e.target.value.toUpperCase())}
              maxLength={VALIDATION_LIMITS.DISPLAY_NAME_MAX}
              className="w-full px-3 py-2 text-xs uppercase border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Designation
            </label>
            {getDesignationOptionsForRoles(getStaffRoles(currentUser)).length >
            0 ? (
              <select
                value={myDepartment}
                onChange={(e) => setMyDepartment(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
              >
                <option value="">Select Designation</option>
                {getDesignationOptionsForRoles(getStaffRoles(currentUser)).map(
                  (opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  )
                )}
                {myDepartment &&
                  !getDesignationOptionsForRoles(
                    getStaffRoles(currentUser)
                  ).includes(myDepartment) && (
                    <option value={myDepartment}>{myDepartment}</option>
                  )}
              </select>
            ) : (
              <input
                type="text"
                value={myDepartment}
                onChange={(e) => setMyDepartment(e.target.value)}
                maxLength={VALIDATION_LIMITS.DEPARTMENT_MAX}
                placeholder="Enter designation"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            )}
          </div>

          <div className="sm:col-span-3 flex items-center justify-between pt-2">
            <span className="text-xs text-emerald-700">{mineMessage || ''}</span>
            <button
              type="submit"
              disabled={savingMine}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
            >
              {savingMine ? 'Saving...' : 'Update My Profile'}
            </button>
          </div>
        </form>
      </section>
      )}

      {/* Role Appearance: Theme Colours, Fonts & Sizes (Admin Only, Separate Columns) */}
      {isAdmin && effectiveTab === 'profile' && (
      <section className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <Palette className="w-4 h-4 text-teal-700 shrink-0" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Theme Colours, Fonts &amp; Sizes (Admin Only)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Customize theme colour palette, typography font, and screen text
                size for any role or apply across all roles.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Select role for theme customization"
              value={selectedThemeRole}
              onChange={(e) =>
                setSelectedThemeRole(e.target.value as StaffRole)
              }
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800"
            >
              {ASSIGNABLE_STAFF_ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                  {r === currentUser.role ? ' (Current Login)' : ''}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => resetRoleTheme(selectedThemeRole)}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={() => {
                applyToAllRoles(allRolePrefs[selectedThemeRole]);
                setThemeAppliedMsg(
                  'Theme colour, font, and size applied to all roles.'
                );
                window.setTimeout(() => setThemeAppliedMsg(null), 2500);
              }}
              className="px-3 py-1.5 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
            >
              Apply to All Roles
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
          <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-3.5 flex flex-col">
            <span className="block text-xs font-bold text-slate-800 uppercase tracking-wide pb-2 mb-2.5 border-b border-slate-200">
              1. Theme Colour
            </span>
            <div className="grid grid-cols-1 gap-1.5 flex-1">
              {THEME_COLOR_OPTIONS.map((c) => {
                const isSelected = allRolePrefs[selectedThemeRole].color === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setThemeColor(c.id, selectedThemeRole)}
                    className={`flex items-center justify-between px-2.5 py-2 text-xs rounded-lg border text-left transition-colors ${
                      isSelected
                        ? 'border-teal-700 bg-teal-50 font-semibold text-slate-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <span
                        className="w-3 h-3 rounded-full shrink-0 border border-black/15"
                        style={{ backgroundColor: c.swatch }}
                      />
                      <span className="truncate">{c.label}</span>
                    </span>
                    {isSelected && (
                      <Check className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-3.5 flex flex-col">
            <span className="block text-xs font-bold text-slate-800 uppercase tracking-wide pb-2 mb-2.5 border-b border-slate-200">
              2. Font Family
            </span>
            <div className="grid grid-cols-1 gap-1.5 flex-1">
              {FONT_FAMILY_OPTIONS.map((f) => {
                const isSelected = allRolePrefs[selectedThemeRole].font === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFontFamily(f.id, selectedThemeRole)}
                    className={`w-full flex items-center justify-between px-2.5 py-2 text-xs rounded-lg border text-left transition-colors ${
                      isSelected
                        ? 'border-teal-700 bg-teal-50 font-semibold text-slate-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="truncate">{f.label}</span>
                    <span className="text-[11px] text-slate-500 shrink-0 ml-2">
                      {f.sample}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-3.5 flex flex-col">
            <span className="block text-xs font-bold text-slate-800 uppercase tracking-wide pb-2 mb-2.5 border-b border-slate-200">
              3. Font Size
            </span>
            <div className="grid grid-cols-1 gap-1.5 flex-1">
              {FONT_SIZE_OPTIONS.map((sz) => {
                const isSelected = allRolePrefs[selectedThemeRole].size === sz.id;
                return (
                  <button
                    key={sz.id}
                    type="button"
                    onClick={() => setFontSize(sz.id, selectedThemeRole)}
                    className={`px-3 py-2 text-xs rounded-lg border text-left transition-colors flex items-center justify-between ${
                      isSelected
                        ? 'bg-teal-700 text-white border-teal-700 font-semibold'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span>{sz.label}</span>
                    <span
                      className={`text-[11px] font-mono ${
                        isSelected ? 'text-white/80' : 'text-slate-400'
                      }`}
                    >
                      {sz.hint}
                    </span>
                  </button>
                );
              })}
            </div>
            {themeAppliedMsg && (
              <p className="mt-2.5 text-xs font-medium text-emerald-700">
                {themeAppliedMsg}
              </p>
            )}
          </div>
        </div>
      </section>
      )}

      {/* Admin-only Create Staff Login (Username & Password) */}
      {isAdmin && effectiveTab === 'add_user' && (
        <section className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-6">
          <div className="flex items-start gap-2.5 pb-4 border-b border-slate-200">
            <UserPlus className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Create Staff Login (Username &amp; Password)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Admin only. Provision a username and password for a staff member.
                Passwords are stored securely by authentication services and are
                never saved in the database.
              </p>
            </div>
          </div>

          {createStaffError && (
            <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 space-y-2">
              <p>{createStaffError}</p>
              {createStaffError.includes('not yet enabled in Firebase Console') && (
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

          {createStaffSuccess && (
            <div className="mt-4 p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
              {createStaffSuccess}
            </div>
          )}

          <form
            onSubmit={handleCreateStaff}
            className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
          >
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Username *
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 font-mono select-none">
                  @
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={newUsername}
                  onChange={(e) =>
                    setNewUsername(e.target.value.replace(/\D/g, '').slice(0, 7))
                  }
                  placeholder={DEFAULT_STAFF_USERNAME}
                  maxLength={7}
                  className="w-full pl-7 pr-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                7-digit number only (default: {DEFAULT_STAFF_USERNAME}).
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Password * (default: {DEFAULT_STAFF_PASSWORD})
              </label>
              <div className="relative">
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  minLength={MIN_STAFF_PASSWORD_LENGTH}
                  maxLength={MAX_STAFF_PASSWORD_LENGTH}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={DEFAULT_STAFF_PASSWORD}
                  className="w-full pl-3 pr-9 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((prev) => !prev)}
                  aria-label={
                    showNewPassword ? 'Hide password' : 'Show password'
                  }
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 rounded"
                >
                  {showNewPassword ? (
                    <EyeOff className="w-3.5 h-3.5" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                User must change password on first login.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Full Display Name * (UPPERCASE)
              </label>
              <input
                type="text"
                required
                value={newDisplayName}
                onChange={(e) => setNewDisplayName(e.target.value.toUpperCase())}
                placeholder="e.g. RAVI KUMAR"
                maxLength={VALIDATION_LIMITS.DISPLAY_NAME_MAX}
                className="w-full px-3 py-2 text-xs uppercase border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-2">
              <span className="block text-xs font-medium text-slate-700 mb-1.5">
                Assign Roles * (select 1 or multiple for the same employee)
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {ASSIGNABLE_STAFF_ROLES.map((r) => {
                  const checked = newRoles.includes(r);
                  return (
                    <label
                      key={r}
                      className={`flex items-center gap-2 px-2.5 py-2 text-xs rounded-lg border cursor-pointer transition-colors ${
                        checked
                          ? 'bg-teal-50 border-teal-700 text-teal-900 font-semibold'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => handleToggleNewRole(r)}
                        className="accent-teal-700 w-3.5 h-3.5 rounded shrink-0"
                      />
                      <span className="leading-tight">{ROLE_LABELS[r]}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Designation
              </label>
              {getDesignationOptionsForRoles(newRoles).length > 0 ? (
                <select
                  value={newDesignation}
                  onChange={(e) => setNewDesignation(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                >
                  <option value="">Select Designation</option>
                  {getDesignationOptionsForRoles(newRoles).map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={newDesignation}
                  onChange={(e) => setNewDesignation(e.target.value)}
                  placeholder="e.g. MIS Officer"
                  maxLength={VALIDATION_LIMITS.DEPARTMENT_MAX}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              )}
            </div>

            <div className="sm:col-span-2 lg:col-span-3 flex items-center justify-end pt-1">
              <button
                type="submit"
                disabled={creatingStaff}
                className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>
                  {creatingStaff ? 'Creating Login...' : 'Create Staff Login'}
                </span>
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Office Directory (Admin Only) */}
      {isAdmin && effectiveTab === 'directory' && (
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-3.5 py-3 sm:px-6 sm:py-4 border-b border-slate-200 flex flex-wrap items-start justify-between gap-2 sm:gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold text-slate-900">
              Office Staff Directory
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Edit users to assign multiple roles (Case Worker, VERIFIER, MIS
              REPORT, Admin), reset username &amp; password (default{' '}
              {DEFAULT_STAFF_USERNAME} / {DEFAULT_STAFF_PASSWORD}), or remove
              accounts.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-mono text-slate-600 whitespace-nowrap px-2 py-0.5 bg-slate-100 rounded-md">
              {hasActiveDirFilter
                ? `${filteredStaffList.length} / ${staffList.length}`
                : `${staffList.length} users`}
            </span>
            <button
              type="button"
              disabled={filteredStaffList.length === 0}
              onClick={() => {
                const headers = ['Username', 'Display Name', 'Roles', 'Department', 'Status'];
                const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
                const csv = [
                  headers.map(esc).join(','),
                  ...filteredStaffList.map((m) =>
                    [
                      m.username,
                      m.displayName,
                      formatStaffRoles(m),
                      m.department || '',
                      m.active ? 'Active' : 'Suspended',
                    ]
                      .map(esc)
                      .join(',')
                  ),
                ].join('\r\n');
                const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `Office_Staff_Roles_${new Date().toISOString().slice(0, 10)}.csv`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                URL.revokeObjectURL(url);
              }}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('add_user')}
              className="px-2.5 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Add User</span>
              <span className="sm:hidden">Add</span>
            </button>
          </div>
        </div>

        {/* Search & Quick Filters */}
        {!loading && staffList.length > 0 && (
          <div className="px-3.5 py-2.5 sm:px-6 sm:py-3 bg-slate-50/70 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={dirSearch}
                onChange={(e) => setDirSearch(e.target.value)}
                placeholder="Search by username, name, designation, or role..."
                aria-label="Search office staff directory"
                className="w-full h-9 pl-8 pr-8 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
              {dirSearch && (
                <button
                  type="button"
                  onClick={() => setDirSearch('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 rounded"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'active', label: 'Active' },
                    { id: 'suspended', label: 'Suspended' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDirStatusFilter(opt.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      dirStatusFilter === opt.id
                        ? 'bg-teal-700 text-white'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <select
                value={dirRoleFilter}
                onChange={(e) =>
                  setDirRoleFilter(e.target.value as 'all' | StaffRole)
                }
                aria-label="Filter by role"
                className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              >
                <option value="all">All Roles</option>
                {ASSIGNABLE_STAFF_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>

              {hasActiveDirFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setDirSearch('');
                    setDirStatusFilter('all');
                    setDirRoleFilter('all');
                  }}
                  className="text-xs font-medium text-teal-700 hover:text-teal-900 hover:underline px-1 whitespace-nowrap"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        )}

        {directoryNotice && (
          <div className="mx-3.5 mt-3 sm:mx-6 sm:mt-4 p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <span className="leading-relaxed">{directoryNotice}</span>
            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
              {resetCopiedText && (
                <button
                  type="button"
                  onClick={() => void handleCopyDefaultLogin()}
                  className="px-2.5 py-1.5 text-xs font-semibold text-emerald-900 bg-white border border-emerald-300 rounded-md hover:bg-emerald-100 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  {copiedNotice ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Copy Default Login</span>
                    </>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setDirectoryNotice(null);
                  setResetCopiedText(null);
                  setCopiedNotice(false);
                }}
                aria-label="Dismiss notice"
                className="p-1 text-emerald-700 hover:text-emerald-900 rounded shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {loading ? (
          <div className="p-6 text-xs text-slate-500">Loading directory...</div>
        ) : staffList.length === 0 ? (
          <div className="p-6 text-xs text-slate-500">
            No office staff profiles registered yet.
          </div>
        ) : filteredStaffList.length === 0 ? (
          <div className="p-6 text-center space-y-2">
            <p className="text-xs text-slate-600">
              No staff accounts match your search or filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setDirSearch('');
                setDirStatusFilter('all');
                setDirRoleFilter('all');
              }}
              className="text-xs font-semibold text-teal-700 hover:underline"
            >
              Show all {staffList.length} users
            </button>
          </div>
        ) : (
          <>
            {/* Mobile Stacked Cards */}
            <div className="md:hidden divide-y divide-slate-200">
              {filteredStaffList.map((m) => {
                const memberRoles = getStaffRoles(m);
                const isSelf = m.uid === currentUser.uid;
                const memberAuthEmail = authEmailsByUid[m.uid] || '';
                const memberAuthUser = extractAuthUsername(memberAuthEmail);
                const isGoogleAccount =
                  memberAuthEmail !== '' && !isStaffAliasEmail(memberAuthEmail);
                const hasLoginMismatch =
                  memberAuthUser !== null && memberAuthUser !== m.username;
                return (
                  <div key={m.uid} className="p-3.5 space-y-2.5 bg-white">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-900 uppercase leading-snug break-words">
                          {m.displayName}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-mono text-xs font-medium text-teal-800">
                            @{m.username}
                          </span>
                          {isGoogleAccount ? (
                            <span className="text-[11px] text-teal-700 font-medium">
                              Google sign-in
                            </span>
                          ) : hasLoginMismatch ? (
                            <span className="text-[11px] text-amber-700 font-semibold font-mono">
                              Login ID: @{memberAuthUser}
                            </span>
                          ) : memberAuthUser ? (
                            <span className="text-[11px] text-slate-400">
                              Password login
                            </span>
                          ) : null}
                        </div>
                        {m.requestedUsername &&
                          m.requestedUsername !== m.username && (
                            <p className="mt-0.5 text-[11px] text-blue-700 font-semibold font-mono">
                              Requested: @{m.requestedUsername}
                            </p>
                          )}
                        {m.mustChangeCredentials && (
                          <p className="mt-0.5 text-[11px] font-medium text-amber-700">
                            First login pending
                          </p>
                        )}
                      </div>

                      {!isSelf ? (
                        <button
                          type="button"
                          disabled={savingId === m.uid}
                          onClick={() => void handleToggleActive(m)}
                          className={`shrink-0 px-2.5 py-1 text-[11px] font-semibold rounded-md border ${
                            m.active
                              ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                              : 'text-red-800 bg-red-50 border-red-200'
                          }`}
                        >
                          {m.active ? 'Active' : 'Suspended'}
                        </button>
                      ) : (
                        <span className="shrink-0 px-2.5 py-1 text-[11px] font-semibold rounded-md border text-emerald-800 bg-emerald-50 border-emerald-200">
                          Active
                        </span>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <p className="text-xs text-slate-600">
                        <span className="text-slate-400">Designation: </span>
                        {m.department || '—'}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {memberRoles.map((r) => (
                          <span
                            key={r}
                            className="inline-block px-2 py-0.5 text-[11px] font-medium rounded bg-slate-100 text-slate-700 whitespace-nowrap"
                          >
                            {ROLE_LABELS[r]}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="pt-1 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={savingId === m.uid}
                        onClick={() => openEditModal(m)}
                        className="flex-1 min-w-[92px] min-h-9 px-3 py-2 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 inline-flex items-center justify-center gap-1.5"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                      {!isSelf && !isGoogleAccount && (
                        <button
                          type="button"
                          disabled={savingId === m.uid}
                          onClick={() => openResetModal(m)}
                          className="flex-1 min-w-[116px] min-h-9 px-3 py-2 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>Reset Login</span>
                        </button>
                      )}
                      {!isSelf && (
                        <button
                          type="button"
                          disabled={savingId === m.uid}
                          onClick={() => void handleDeleteMember(m)}
                          className="flex-1 min-w-[96px] min-h-9 px-3 py-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 inline-flex items-center justify-center gap-1.5"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                    <th className="py-2.5 px-5">Username</th>
                    <th className="py-2.5 px-3">Display Name</th>
                    <th className="py-2.5 px-3">Designation</th>
                    <th className="py-2.5 px-3">Assigned Roles</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStaffList.map((m) => {
                    const memberRoles = getStaffRoles(m);
                    const isSelf = m.uid === currentUser.uid;
                    const memberAuthEmail = authEmailsByUid[m.uid] || '';
                    const memberAuthUser = extractAuthUsername(memberAuthEmail);
                    const isGoogleAccount =
                      memberAuthEmail !== '' && !isStaffAliasEmail(memberAuthEmail);
                    const hasLoginMismatch =
                      memberAuthUser !== null && memberAuthUser !== m.username;
                    return (
                    <tr key={m.uid} className="hover:bg-slate-50/60">
                      <td className="py-3 px-5 whitespace-nowrap">
                        <span className="font-mono text-slate-900 block">
                          @{m.username}
                        </span>
                        {isGoogleAccount ? (
                          <span className="block text-[11px] text-teal-700 font-medium">
                            Google sign-in
                          </span>
                        ) : hasLoginMismatch ? (
                          <span className="block text-[11px] text-amber-700 font-semibold font-mono">
                            Login ID: @{memberAuthUser}
                          </span>
                        ) : memberAuthUser ? (
                          <span className="block text-[11px] text-slate-400">
                            Password login
                          </span>
                        ) : null}
                        {m.requestedUsername &&
                          m.requestedUsername !== m.username && (
                            <span className="block text-[11px] text-blue-700 font-semibold font-mono">
                              Requested: @{m.requestedUsername}
                            </span>
                          )}
                        {m.mustChangeCredentials && (
                          <span className="block text-[11px] text-amber-700">
                            First login pending
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-medium text-slate-900 uppercase">
                        {m.displayName}
                      </td>
                      <td className="py-3 px-3 text-slate-600">
                        {m.department || '—'}
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex flex-wrap gap-1">
                          {memberRoles.map((r) => (
                            <span
                              key={r}
                              className="inline-block px-2 py-0.5 text-[11px] font-medium rounded bg-slate-100 text-slate-700 whitespace-nowrap"
                            >
                              {ROLE_LABELS[r]}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {!isSelf ? (
                          <button
                            type="button"
                            disabled={savingId === m.uid}
                            onClick={() => void handleToggleActive(m)}
                            className={`text-xs font-medium ${
                              m.active
                                ? 'text-emerald-700 hover:underline'
                                : 'text-red-700 hover:underline'
                            }`}
                          >
                            {m.active ? 'Active' : 'Suspended'}
                          </button>
                        ) : (
                          <span className="text-emerald-700">Active</span>
                        )}
                      </td>
                      <td className="py-3 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={savingId === m.uid}
                            onClick={() => openEditModal(m)}
                            className="px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 inline-flex items-center gap-1.5"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                          {!isSelf && !isGoogleAccount && (
                            <button
                              type="button"
                              disabled={savingId === m.uid}
                              onClick={() => openResetModal(m)}
                              className="px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-md hover:bg-amber-100 inline-flex items-center gap-1.5"
                            >
                              <KeyRound className="w-3 h-3" />
                              <span>Reset Login</span>
                            </button>
                          )}
                          {!isSelf && (
                            <button
                              type="button"
                              disabled={savingId === m.uid}
                              onClick={() => void handleDeleteMember(m)}
                              className="px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md hover:bg-red-100 inline-flex items-center gap-1.5"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Remove</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
      )}

      {/* Read-only Role Permission Matrix */}
      {isAdmin && effectiveTab === 'directory' && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-3.5 py-2.5 sm:px-6 sm:py-3 bg-slate-50/70 border-b border-slate-200">
            <h3 className="text-xs sm:text-sm font-semibold text-slate-900">
              Role Permission Matrix
            </h3>
            <p className="text-[11px] text-slate-500">
              Quick overview of module access across all 4 office roles (including MS Sanction &gt; ₹10,000 gate).
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-600 font-semibold bg-white">
                  <th className="py-2 px-4">Module / Action</th>
                  <th className="py-2 px-3 text-center">Case Worker</th>
                  <th className="py-2 px-3 text-center">Verifier</th>
                  <th className="py-2 px-3 text-center">MIS Report</th>
                  <th className="py-2 px-3 text-center">Admin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[
                  ['Bill Receive & Ack Slip (QR)', '✓', 'View', 'View', '✓'],
                  ['Spectacles 5-Yr Check & Auto-Objection', '✓', '✓', 'View', '✓'],
                  ['Verify Queue & DC Bill (≤ / > ₹10k)', '—', '✓', 'View', '✓'],
                  ['MS Sanction (> ₹10k) Approval Entry', '—', '✓', '✓', '✓'],
                  ['Payment Section & UTR Settlement', '—', '✓', 'View', '✓'],
                  ['IP Bank Details & Sync Open Bills', '✓', '✓', 'View', '✓'],
                  ['MIS Reports (3M/6M, Year-End, Budget)', '—', '✓', '✓', '✓'],
                  ['Usernames, Roles & Reset Login', '—', '—', '—', '✓'],
                ].map(([label, cw, ver, mis, adm]) => (
                  <tr key={label} className="hover:bg-slate-50/70">
                    <td className="py-1.5 px-4 font-medium text-slate-800 whitespace-nowrap">{label}</td>
                    {[cw, ver, mis, adm].map((cell, i) => (
                      <td
                        key={i}
                        className={`py-1.5 px-3 text-center font-semibold ${
                          cell === '✓'
                            ? 'text-emerald-700'
                            : cell === 'View'
                              ? 'text-sky-700 text-[11px]'
                              : 'text-slate-300'
                        }`}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Admin Edit User Modal */}
      {isAdmin && editingMember && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Edit user ${editingMember.username}`}
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
        >
          <div className="w-full max-w-lg max-h-[90dvh] flex flex-col bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden my-auto">
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Edit Staff User
                </h3>
                <p className="text-[11px] text-slate-500">
                  Update username, name, multiple roles, and designation.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                aria-label="Close edit dialog"
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-4 sm:p-5 space-y-4 overflow-y-auto">
              {editError && (
                <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                  {editError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Username (7-digit number or name) *
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 font-mono select-none">
                      @
                    </span>
                    <input
                      type="text"
                      required
                      value={editUsername}
                      onChange={(e) => setEditUsername(e.target.value)}
                      placeholder="e.g. 1234567"
                      maxLength={VALIDATION_LIMITS.USERNAME_MAX}
                      className="w-full pl-7 pr-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Full Display Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={editDisplayName}
                    onChange={(e) =>
                      setEditDisplayName(e.target.value.toUpperCase())
                    }
                    maxLength={VALIDATION_LIMITS.DISPLAY_NAME_MAX}
                    className="w-full px-3 py-2 text-xs uppercase border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                  />
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-700 mb-1.5">
                  Assigned Roles * (select 1 or more at a time)
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {ASSIGNABLE_STAFF_ROLES.map((r) => {
                    const checked = editRoles.includes(r);
                    const lockedSelfAdmin =
                      editingMember.uid === currentUser.uid &&
                      r === 'admin' &&
                      checked;
                    return (
                      <label
                        key={r}
                        className={`flex items-center gap-2 px-3 py-2 text-xs rounded-lg border transition-colors ${
                          lockedSelfAdmin
                            ? 'bg-slate-50 border-slate-200 text-slate-500 cursor-not-allowed'
                            : checked
                            ? 'bg-teal-50 border-teal-700 text-teal-900 font-semibold cursor-pointer'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={lockedSelfAdmin}
                          onChange={() => handleToggleEditRole(r)}
                          className="accent-teal-700 w-3.5 h-3.5 rounded shrink-0"
                        />
                        <span>{ROLE_LABELS[r]}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Designation
                  </label>
                  {getDesignationOptionsForRoles(editRoles).length > 0 ? (
                    <select
                      value={editDesignation}
                      onChange={(e) => setEditDesignation(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                    >
                      <option value="">Select Designation</option>
                      {getDesignationOptionsForRoles(editRoles).map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                      {editDesignation &&
                        !getDesignationOptionsForRoles(editRoles).includes(
                          editDesignation
                        ) && (
                          <option value={editDesignation}>
                            {editDesignation}
                          </option>
                        )}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={editDesignation}
                      onChange={(e) => setEditDesignation(e.target.value)}
                      maxLength={VALIDATION_LIMITS.DEPARTMENT_MAX}
                      placeholder="Enter designation"
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                    />
                  )}
                </div>

                {editingMember.uid !== currentUser.uid && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Account Status
                    </label>
                    <select
                      value={editActive ? 'active' : 'suspended'}
                      onChange={(e) =>
                        setEditActive(e.target.value === 'active')
                      }
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                    >
                      <option value="active">Active</option>
                      <option value="suspended">Suspended</option>
                    </select>
                  </div>
                )}
              </div>

              {(() => {
                const modalEmail = authEmailsByUid[editingMember.uid] || '';
                const modalAuthUser = extractAuthUsername(modalEmail);
                const modalIsGoogle =
                  modalEmail !== '' && !isStaffAliasEmail(modalEmail);
                const modalIsSelf = editingMember.uid === currentUser.uid;
                const cleanEdited = normalizeLoginUsername(editUsername);
                const usernameChanged =
                  modalAuthUser !== null && cleanEdited !== modalAuthUser;

                if (modalIsGoogle) {
                  return (
                    <div className="p-3 bg-teal-50/70 border border-teal-200 rounded-lg text-[11px] text-teal-900 leading-relaxed">
                      <strong>Google Sign-In Account:</strong> This user signs in
                      with the <strong>Sign in with Google</strong> button ({modalEmail}
                      ), not Username &amp; Password.
                    </div>
                  );
                }

                if (modalIsSelf) {
                  return null;
                }

                return (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                    <div className="text-[11px] text-slate-700 leading-relaxed">
                      <strong>Active Login ID:</strong>{' '}
                      <span className="font-mono font-semibold text-slate-900">
                        @{modalAuthUser || editingMember.username}
                      </span>
                      {usernameChanged ? (
                        <span className="block mt-1 text-amber-800 font-medium">
                          You changed the username to{' '}
                          <span className="font-mono">@{cleanEdited}</span>. Enter
                          a new password below to issue a working login for{' '}
                          <span className="font-mono">@{cleanEdited}</span> (otherwise
                          they must keep logging in with{' '}
                          <span className="font-mono">@{modalAuthUser}</span>).
                        </span>
                      ) : (
                        <span className="block mt-0.5 text-slate-500">
                          Optional: to reset this user&apos;s login with a new
                          password, change the username above (e.g. a 7-digit ID)
                          and set a new password below.
                        </span>
                      )}
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        New Password to Issue Login (optional, min{' '}
                        {MIN_STAFF_PASSWORD_LENGTH} chars)
                      </label>
                      <div className="relative">
                        <input
                          type={showEditReissuePassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          maxLength={MAX_STAFF_PASSWORD_LENGTH}
                          value={editReissuePassword}
                          onChange={(e) => setEditReissuePassword(e.target.value)}
                          placeholder="Leave blank to keep existing login"
                          className="w-full pl-3 pr-9 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setShowEditReissuePassword((prev) => !prev)
                          }
                          aria-label={
                            showEditReissuePassword
                              ? 'Hide new password'
                              : 'Show new password'
                          }
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 rounded"
                        >
                          {showEditReissuePassword ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingMember(null)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60"
                >
                  {savingEdit
                    ? 'Saving...'
                    : editReissuePassword.length > 0
                    ? 'Save & Issue Login'
                    : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin Reset Username & Password Modal */}
      {isAdmin && resettingMember && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Reset login for ${resettingMember.username}`}
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
        >
          <div className="w-full max-w-md max-h-[90dvh] flex flex-col bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden my-auto">
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="p-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 shrink-0">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900">
                    Reset Username &amp; Password
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5 break-words">
                    {resettingMember.displayName} (currently{' '}
                    <span className="font-mono">@{resettingMember.username}</span>)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setResettingMember(null)}
                aria-label="Close reset dialog"
                className="p-1 text-slate-400 hover:text-slate-700 rounded shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmReset} className="p-4 sm:p-5 space-y-4 overflow-y-auto">
              {resetError && (
                <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 leading-relaxed">
                  {resetError}
                </div>
              )}

              <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg text-[11px] text-amber-900 leading-relaxed space-y-1">
                <p>
                  This replaces the staff member&apos;s current login with the
                  credentials below. The old login is immediately revoked and
                  they will be prompted to set a personal password on next
                  sign-in.
                </p>
                {getStaffRoles(resettingMember).includes('intake') && (
                  <p className="text-amber-800">
                    Note: Existing bills submitted by this user stay in the
                    ledger for Admin and VERIFIER review.
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="text-[11px] font-medium text-slate-600">
                  New Login Credentials
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setResetUsername(DEFAULT_STAFF_USERNAME);
                    setResetPassword(DEFAULT_STAFF_PASSWORD);
                    setResetError(null);
                  }}
                  className="text-[11px] font-medium text-teal-700 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>
                    Use Default ({DEFAULT_STAFF_USERNAME} / {DEFAULT_STAFF_PASSWORD})
                  </span>
                </button>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Username * (default: {DEFAULT_STAFF_USERNAME})
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 font-mono select-none">
                    @
                  </span>
                  <input
                    type="text"
                    required
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={resetUsername}
                    onChange={(e) =>
                      setResetUsername(e.target.value.replace(/\s+/g, ''))
                    }
                    placeholder={DEFAULT_STAFF_USERNAME}
                    maxLength={VALIDATION_LIMITS.USERNAME_MAX}
                    className="w-full pl-7 pr-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/20 focus:border-amber-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Password * (default: {DEFAULT_STAFF_PASSWORD})
                </label>
                <div className="relative">
                  <input
                    type={showResetPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    minLength={MIN_STAFF_PASSWORD_LENGTH}
                    maxLength={MAX_STAFF_PASSWORD_LENGTH}
                    value={resetPassword}
                    onChange={(e) => setResetPassword(e.target.value)}
                    placeholder={DEFAULT_STAFF_PASSWORD}
                    className="w-full pl-3 pr-9 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/20 focus:border-amber-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetPassword((prev) => !prev)}
                    aria-label={
                      showResetPassword ? 'Hide password' : 'Show password'
                    }
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 rounded"
                  >
                    {showResetPassword ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResettingMember(null)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingReset}
                  className="px-4 py-2 text-xs font-semibold text-white bg-amber-600 rounded-lg hover:bg-amber-700 disabled:opacity-60 inline-flex items-center gap-1.5"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>
                    {savingReset ? 'Resetting...' : 'Reset Username & Password'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin-Only Starting Bill Numbers, Public Portal Toggle & App Speed Recovery Options */}
      {isAdmin && effectiveTab === 'tools' && (
        <StatusPortalControlCard
          actorUid={currentUser.uid}
          actorUsername={currentUser.username}
          actorEmail={userEmail}
        />
      )}
      {isAdmin && effectiveTab === 'tools' && (
        <StartingNumbersCard adminUid={currentUser.uid} />
      )}
      {isAdmin && effectiveTab === 'tools' && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-3.5 py-3 sm:px-6 sm:py-4 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Wifi className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  App Speed &amp; Recovery (Admin Only)
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Use these safe tools if the app loads slowly, hangs, or goes
                  offline. None of these actions delete saved cloud records or
                  staff logins.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleCheckConnection()}
              disabled={Boolean(healthBusy)}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 inline-flex items-center gap-1.5 disabled:opacity-60 whitespace-nowrap"
            >
              <Wifi
                className={`w-3.5 h-3.5 ${healthBusy === 'check' ? 'animate-pulse' : ''}`}
              />
              <span>
                {healthBusy === 'check' ? 'Checking...' : 'Check Speed & Connection'}
              </span>
            </button>
          </div>

          <div className="p-3.5 sm:p-6 space-y-4">
            {healthError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                {healthError}
              </div>
            )}

            {healthNotice && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
                {healthNotice}
              </div>
            )}

            {healthResult && (
              <div
                className={`p-3.5 rounded-lg border text-xs space-y-1 ${
                  healthResult.status === 'fast'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : healthResult.status === 'slow'
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-red-50 border-red-200 text-red-900'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{healthResult.message}</span>
                  <span className="text-[11px] font-mono opacity-80">
                    Checked {healthResult.checkedAtLabel}
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed opacity-90">
                  {healthResult.suggestion}
                </p>
                {healthResult.status === 'quota' && (
                  <a
                    href={FIREBASE_DB_CONSOLE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold underline underline-offset-2 pt-0.5"
                  >
                    <span>Open Database Usage &amp; Quota Settings</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="flex flex-col justify-between gap-3 p-3.5 rounded-lg border border-slate-200 bg-slate-50/50">
                <div>
                  <span className="text-xs font-semibold text-slate-900 block">
                    1. Reconnect Database
                  </span>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Restarts the live database connection when bills or pages
                    stop updating.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={Boolean(healthBusy)}
                  onClick={() => void handleReconnectDb()}
                  className="w-full px-3 py-1.5 text-xs font-medium text-teal-800 bg-white border border-teal-200 rounded-md hover:bg-teal-50 inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${healthBusy === 'reconnect' ? 'animate-spin' : ''}`}
                  />
                  <span>
                    {healthBusy === 'reconnect' ? 'Reconnecting...' : 'Reconnect Now'}
                  </span>
                </button>
              </div>

              <div className="flex flex-col justify-between gap-3 p-3.5 rounded-lg border border-slate-200 bg-slate-50/50">
                <div>
                  <span className="text-xs font-semibold text-slate-900 block">
                    2. Clear App Cache
                  </span>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Removes stale browser files so the latest fast version loads
                    cleanly.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={Boolean(healthBusy)}
                  onClick={() => void handleClearBrowserCache()}
                  className="w-full px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-100 inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>
                    {healthBusy === 'cache' ? 'Clearing...' : 'Clear App Cache'}
                  </span>
                </button>
              </div>

              <div className="flex flex-col justify-between gap-3 p-3.5 rounded-lg border border-amber-200 bg-amber-50/40">
                <div>
                  <span className="text-xs font-semibold text-slate-900 block">
                    3. Reset Local Cache
                  </span>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Rebuilds the offline device cache if syncing is stuck or
                    very slow.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={Boolean(healthBusy)}
                  onClick={() => void handleResetLocalDbCache()}
                  className="w-full px-3 py-1.5 text-xs font-medium text-amber-900 bg-white border border-amber-300 rounded-md hover:bg-amber-50 inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <Database className="w-3.5 h-3.5" />
                  <span>
                    {healthBusy === 'reset_local'
                      ? 'Resetting...'
                      : 'Reset & Reload'}
                  </span>
                </button>
              </div>

              <div className="flex flex-col justify-between gap-3 p-3.5 rounded-lg border border-slate-200 bg-slate-50/50">
                <div>
                  <span className="text-xs font-semibold text-slate-900 block">
                    4. Fresh Reload App
                  </span>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Reloads the portal immediately if a screen freezes or looks
                    blank.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={Boolean(healthBusy)}
                  onClick={hardRefreshApp}
                  className="w-full px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-100 inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <HardDriveDownload className="w-3.5 h-3.5" />
                  <span>Reload App</span>
                </button>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-slate-500">
              <span className="font-medium text-slate-600">
                Admin Console Links:
              </span>
              <a
                href={FIREBASE_DB_CONSOLE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-teal-700 font-medium hover:underline"
              >
                <span>Database Usage &amp; Quota</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href={FIREBASE_AUTH_USERS_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-teal-700 font-medium hover:underline"
              >
                <span>Authentication Users</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </section>
      )}

      {/* Admin-Only Clear Data Control Panel */}
      {isStrictAdmin && effectiveTab === 'tools' && (
        <section className="bg-white border border-red-200 rounded-xl overflow-hidden">
          <div className="px-3.5 py-3 sm:px-6 sm:py-4 bg-red-50/70 border-b border-red-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-semibold text-red-950">
                  Clear Data (Admin Only)
                </h2>
                <p className="mt-0.5 text-xs text-red-800/80">
                  Permanently remove test or old office records. Staff accounts,
                  roles, theme settings, and append-only audit logs are preserved.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={restoreInputRef}
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleRestoreFileSelected(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => void handleDownloadFullBackup()}
                disabled={downloadingBackup || restoringBackup || Boolean(clearingTarget)}
                className="px-2.5 py-1.5 text-xs font-semibold text-teal-900 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>
                  {downloadingBackup
                    ? 'Preparing Backup...'
                    : 'Download Full Backup (.json)'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => restoreInputRef.current?.click()}
                disabled={restoringBackup || downloadingBackup || Boolean(clearingTarget)}
                className="px-2.5 py-1.5 text-xs font-semibold text-sky-900 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>
                  {restoringBackup ? 'Restoring...' : 'Restore Backup (.json)'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => void loadDataCounts()}
                disabled={
                  loadingCounts ||
                  Boolean(clearingTarget) ||
                  downloadingBackup ||
                  restoringBackup
                }
                className="px-2.5 py-1.5 text-xs font-medium text-red-900 bg-white border border-red-200 rounded-lg hover:bg-red-50 inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loadingCounts ? 'animate-spin' : ''}`}
                />
                <span>{loadingCounts ? 'Refreshing...' : 'Refresh Counts'}</span>
              </button>
            </div>
          </div>

          <div className="p-3.5 sm:p-6 space-y-4">
            {clearError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 space-y-2.5">
                <p className="break-words">{clearError}</p>
                {clearErrorNeedsReset && (
                  <button
                    type="button"
                    disabled={Boolean(healthBusy)}
                    onClick={() => void handleResetLocalDbCache()}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-red-700 rounded-md hover:bg-red-800 inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Cache &amp; Reload</span>
                  </button>
                )}
              </div>
            )}
            {clearProgress && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 font-medium">
                {clearProgress}
              </div>
            )}
            {clearSuccess && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 font-medium">
                {clearSuccess}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {(
                [
                  {
                    target: 'claims' as const,
                    label: 'Reimbursement Claims',
                    desc: 'All received bills and medication line items',
                    count: dataCounts?.claims ?? null,
                  },
                  {
                    target: 'dcBills' as const,
                    label: 'Saved DC Bills',
                    desc: 'All DC Bill statements and settlement entries',
                    count: dataCounts?.dcBills ?? null,
                  },
                  {
                    target: 'paymentPrints' as const,
                    label: 'Payment Annexures',
                    desc: 'All saved PAYMENT SECTION print records',
                    count: dataCounts?.paymentPrints ?? null,
                  },
                  {
                    target: 'ipBillBookPrints' as const,
                    label: 'MR IP Bill Book Prints',
                    desc: 'Archived printed copies of MR IP Bill Book',
                    count: dataCounts?.ipBillBookPrints ?? null,
                  },
                  {
                    target: 'ipBankAccounts' as const,
                    label: 'IP Bank Directory',
                    desc: 'Saved insured person bank account records',
                    count: dataCounts?.ipBankAccounts ?? null,
                  },
                  {
                    target: 'officeBills' as const,
                    label: 'Office Bills',
                    desc: 'Saved Doctor Salary, KEB, Rent, Stationery & TDS bills',
                    count: dataCounts?.officeBills ?? null,
                  },
                  {
                    target: 'officePayees' as const,
                    label: 'Office Bill Payees',
                    desc: 'Saved payee master records for the 5 office categories',
                    count: dataCounts?.officePayees ?? null,
                  },
                  {
                    target: 'localDrafts' as const,
                    label: 'Local Drafts',
                    desc: 'Browser draft entries for DC Bill & Payment',
                    count: dataCounts?.localDrafts ?? null,
                  },
                ] as const
              ).map((item) => (
                <div
                  key={item.target}
                  className="flex flex-col justify-between gap-3 p-3.5 rounded-lg border border-slate-200 bg-slate-50/50"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900">
                        {item.label}
                      </span>
                      <span className="font-mono text-xs font-bold text-slate-700">
                        {item.count === null ? '—' : item.count}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {item.desc}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={Boolean(clearingTarget)}
                    onClick={() =>
                      void handleClearData(item.target, item.label, item.count)
                    }
                    className="w-full px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>
                      {clearingTarget === item.target
                        ? 'Clearing...'
                        : `Clear ${item.label}`}
                    </span>
                  </button>
                </div>
              ))}
            </div>

            <div className="pt-4 border-t border-red-100 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="flex-1 max-w-md space-y-1.5">
                <label
                  htmlFor="admin-clear-all-confirm"
                  className="flex items-center gap-1.5 text-xs font-semibold text-red-900"
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-red-700 shrink-0" />
                  <span>Type CLEAR ALL to wipe all operational data</span>
                </label>
                <input
                  id="admin-clear-all-confirm"
                  type="text"
                  autoComplete="off"
                  value={clearAllConfirmText}
                  onChange={(e) => setClearAllConfirmText(e.target.value)}
                  placeholder="Type CLEAR ALL"
                  disabled={Boolean(clearingTarget)}
                  className="w-full px-3 py-2 text-xs font-mono border border-red-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500"
                />
              </div>
              <button
                type="button"
                disabled={
                  Boolean(clearingTarget) ||
                  clearAllConfirmText.trim().toUpperCase() !== 'CLEAR ALL'
                }
                onClick={() =>
                  void handleClearData(
                    'all',
                    'All Operational Data',
                    dataCounts
                      ? dataCounts.claims +
                          dataCounts.dcBills +
                          dataCounts.paymentPrints +
                          dataCounts.ipBillBookPrints +
                          dataCounts.ipBankAccounts +
                          dataCounts.officeBills +
                          dataCounts.officePayees +
                          dataCounts.localDrafts
                      : null
                  )
                }
                className="px-4 py-2 text-xs font-semibold text-white bg-red-700 rounded-lg hover:bg-red-800 inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>
                  {clearingTarget === 'all' ? 'Clearing All...' : 'Clear All Data'}
                </span>
              </button>
            </div>
          </div>
        </section>
      )}

      {isAdmin && effectiveTab === 'audit' && (
        <AdminAuditLogPanel onOpenClaim={onOpenClaim} />
      )}
    </div>
  );
};
