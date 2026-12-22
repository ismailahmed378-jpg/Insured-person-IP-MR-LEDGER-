import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Eye,
  EyeOff,
  Palette,
  Pencil,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useConfirm } from '../contexts/ConfirmContext';
import {
  FONT_FAMILY_OPTIONS,
  FONT_SIZE_OPTIONS,
  THEME_COLOR_OPTIONS,
  useTheme,
} from '../contexts/ThemeContext';
import { formatFriendlyError } from '../lib/firebase';
import {
  clearAdminData,
  ClearDataTarget,
  DataCollectionCounts,
  fetchAdminDataCounts,
} from '../services/adminDataService';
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
  FIREBASE_AUTH_PROVIDERS_URL,
  MAX_STAFF_PASSWORD_LENGTH,
  MIN_STAFF_PASSWORD_LENGTH,
  normalizeLoginUsername,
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

interface TeamRolesViewProps {
  currentUser: StaffPublic;
  userEmail: string;
  onProfileUpdated: (updated: StaffPublic) => void;
  onDataCleared?: () => void;
}

const ROLE_LABELS = STAFF_ROLE_LABELS;

export const TeamRolesView: React.FC<TeamRolesViewProps> = ({
  currentUser,
  userEmail,
  onProfileUpdated,
  onDataCleared,
}) => {
  const confirmAction = useConfirm();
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

  // Own profile edit state
  const [myUsername, setMyUsername] = useState(currentUser.username);
  const [myDisplayName, setMyDisplayName] = useState(currentUser.displayName);
  const [myDepartment, setMyDepartment] = useState(currentUser.department);
  const [savingMine, setSavingMine] = useState(false);
  const [mineMessage, setMineMessage] = useState<string | null>(null);

  // Admin-only Create Staff Login (Username & Password) state
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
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
  const [editingMember, setEditingMember] = useState<StaffPublic | null>(null);
  const [editUsername, setEditUsername] = useState('');
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editRoles, setEditRoles] = useState<StaffRole[]>(['intake']);
  const [editDesignation, setEditDesignation] = useState('');
  const [editActive, setEditActive] = useState(true);
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Admin-only Clear Data state
  const [dataCounts, setDataCounts] = useState<DataCollectionCounts | null>(null);
  const [loadingCounts, setLoadingCounts] = useState(false);
  const [clearingTarget, setClearingTarget] = useState<ClearDataTarget | null>(null);
  const [clearProgress, setClearProgress] = useState<string | null>(null);
  const [clearSuccess, setClearSuccess] = useState<string | null>(null);
  const [clearError, setClearError] = useState<string | null>(null);
  const [clearAllConfirmText, setClearAllConfirmText] = useState('');

  const loadDirectory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchStaffDirectory(isAdmin);
      setStaffList(list);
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
    if (!isStrictAdmin || clearingTarget) return;

    if (target === 'all' && clearAllConfirmText.trim().toUpperCase() !== 'CLEAR ALL') {
      setClearError('Please type CLEAR ALL in the confirmation box first.');
      return;
    }

    const ok = await confirmAction({
      tone: 'danger',
      title: target === 'all' ? 'Clear ALL Application Data?' : `Clear ${label}?`,
      message:
        target === 'all'
          ? 'This will permanently delete all reimbursement claims, line items, saved DC Bills, Payment Annexures, IP Bank Directory entries, and local drafts. Staff accounts, roles, themes, and append-only audit history are preserved. This cannot be undone.'
          : `This will permanently delete ${label}. This action cannot be undone.`,
      details: [
        { label: 'Target', value: label },
        ...(count !== null ? [{ label: 'Current Records', value: String(count) }] : []),
        { label: 'Authorized By', value: `${currentUser.displayName} (Admin)` },
      ],
      confirmLabel: target === 'all' ? 'Delete All Data' : `Clear ${label}`,
    });
    if (!ok) return;

    setClearingTarget(target);
    setClearError(null);
    setClearSuccess(null);
    setClearProgress('Starting cleanup...');
    try {
      const res = await clearAdminData(currentUser, target, (msg) => {
        setClearProgress(msg);
      });
      const summaryParts: string[] = [];
      if (res.deletedClaims > 0) summaryParts.push(`${res.deletedClaims} claim(s)`);
      if (res.deletedLineItems > 0) summaryParts.push(`${res.deletedLineItems} line item(s)`);
      if (res.deletedDcBills > 0) summaryParts.push(`${res.deletedDcBills} DC Bill(s)`);
      if (res.deletedPaymentPrints > 0) summaryParts.push(`${res.deletedPaymentPrints} Payment Annexure(s)`);
      if (res.deletedIpBankAccounts > 0) summaryParts.push(`${res.deletedIpBankAccounts} IP Bank record(s)`);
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
      onDataCleared?.();
    } catch (err) {
      setClearError(formatFriendlyError(err, `Unable to clear ${label}.`));
    } finally {
      setClearingTarget(null);
      setClearProgress(null);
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
    setEditError(null);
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

    setSavingEdit(true);
    setEditError(null);
    setError(null);
    try {
      const primaryRole = getPrimaryStaffRole(editRoles);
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
      setEditingMember(null);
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
    const cleanName = newDisplayName.trim();
    if (
      cleanUsername.length < VALIDATION_LIMITS.USERNAME_MIN ||
      cleanUsername.length > VALIDATION_LIMITS.USERNAME_MAX ||
      !VALIDATION_LIMITS.USERNAME_REGEX.test(cleanUsername)
    ) {
      setCreateStaffError(
        `Username must be ${VALIDATION_LIMITS.USERNAME_MIN}-${VALIDATION_LIMITS.USERNAME_MAX} characters (e.g. a 7-digit number like 1234567, or lowercase letters/numbers/._-).`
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
      setNewUsername('');
      setNewPassword('');
      setShowNewPassword(false);
      setNewDisplayName('');
      setNewRoles(['intake']);
      setNewDesignation(ROLE_DESIGNATION_OPTIONS.intake?.[0] || '');
      setCreateStaffSuccess(
        `Created login @${created.username} (${formatStaffRoles(created)}). Share the username and password directly with the staff member.`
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

  return (
    <div className="max-w-5xl mx-auto space-y-3.5 sm:space-y-6">
      <div className="pb-3 sm:pb-5 border-b border-slate-200">
        <h1 className="text-base sm:text-xl font-bold text-slate-900 leading-snug">
          {isAdmin
            ? 'Office Usernames & Role Permissions'
            : 'My Profile & Display Settings'}
        </h1>
        <p className="mt-0.5 sm:mt-1 text-[11px] sm:text-xs text-slate-500">
          {isAdmin
            ? 'Manage your verified office username, staff logins, and colleague permissions.'
            : 'View your office username, update your designation, and customize your display preferences.'}
        </p>
      </div>

      {error && (
        <div className="p-3 sm:p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Own Profile Section */}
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
              onChange={(e) => setMyDisplayName(e.target.value)}
              maxLength={VALIDATION_LIMITS.DISPLAY_NAME_MAX}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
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

      {/* Role Appearance: Theme Colours, Fonts & Sizes */}
      <section className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-6 space-y-3 sm:space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <Palette className="w-4 h-4 text-teal-700 shrink-0" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {isAdmin
                  ? 'Theme Colours, Fonts & Sizes (All Roles)'
                  : 'My Display Colours, Fonts & Sizes'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {isAdmin
                  ? 'Customize theme colour palette, typography font, and screen text size for any role or apply across all roles.'
                  : 'Customize theme colour palette, typography font, and screen text size for your workspace.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && (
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
            )}
            <button
              type="button"
              onClick={() => resetRoleTheme(selectedThemeRole)}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
            {isAdmin && (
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
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div>
            <span className="block text-xs font-medium text-slate-700 mb-2">
              Theme Colour
            </span>
            <div className="grid grid-cols-2 gap-2">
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

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-2">
              Font Family
            </label>
            <div className="space-y-1.5">
              {FONT_FAMILY_OPTIONS.map((f) => {
                const isSelected = allRolePrefs[selectedThemeRole].font === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFontFamily(f.id, selectedThemeRole)}
                    className={`w-full flex items-center justify-between px-3 py-1.5 text-xs rounded-lg border text-left transition-colors ${
                      isSelected
                        ? 'border-teal-700 bg-teal-50 font-semibold text-slate-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span>{f.label}</span>
                    <span className="text-[11px] text-slate-500">{f.sample}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-700 mb-2">
              Font Size
            </span>
            <div className="grid grid-cols-2 gap-2">
              {FONT_SIZE_OPTIONS.map((sz) => {
                const isSelected = allRolePrefs[selectedThemeRole].size === sz.id;
                return (
                  <button
                    key={sz.id}
                    type="button"
                    onClick={() => setFontSize(sz.id, selectedThemeRole)}
                    className={`px-3 py-2 text-xs rounded-lg border text-left transition-colors ${
                      isSelected
                        ? 'bg-teal-700 text-white border-teal-700 font-semibold'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span className="block">{sz.label}</span>
                    <span
                      className={`block text-[11px] font-mono ${
                        isSelected ? 'text-white/80' : 'text-slate-400'
                      }`}
                    >
                      {sz.hint} root scale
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

      {/* Admin-only Create Staff Login (Username & Password) */}
      {isAdmin && (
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
                  required
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="e.g. 1234567 or ravi.sda"
                  maxLength={VALIDATION_LIMITS.USERNAME_MAX}
                  className="w-full pl-7 pr-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>
              <p className="mt-1 text-[10px] text-slate-400">
                Supports 7-digit employee numbers (e.g. 1234567) or names.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Password * (min {MIN_STAFF_PASSWORD_LENGTH} chars)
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
                  placeholder="Set strong password"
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
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Full Display Name *
              </label>
              <input
                type="text"
                required
                value={newDisplayName}
                onChange={(e) => setNewDisplayName(e.target.value)}
                placeholder="e.g. Ravi Kumar"
                maxLength={VALIDATION_LIMITS.DISPLAY_NAME_MAX}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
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
      {isAdmin && (
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-3.5 py-3 sm:px-6 sm:py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Office Staff Directory
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Edit users to assign multiple roles (Case Worker, VERIFIER, MIS
              Report, Admin), update 7-digit usernames, or remove accounts.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500">
            {staffList.length} users
          </span>
        </div>

        {loading ? (
          <div className="p-6 text-xs text-slate-500">Loading directory...</div>
        ) : staffList.length === 0 ? (
          <div className="p-6 text-xs text-slate-500">
            No office staff profiles registered yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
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
                {staffList.map((m) => {
                  const memberRoles = getStaffRoles(m);
                  const isSelf = m.uid === currentUser.uid;
                  return (
                  <tr key={m.uid}>
                    <td className="py-3 px-5 font-mono text-slate-900 whitespace-nowrap">
                      @{m.username}
                    </td>
                    <td className="py-3 px-3 font-medium text-slate-900">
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
                          className="px-2.5 py-1 text-[11px] font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 inline-flex items-center gap-1"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        {!isSelf && (
                          <button
                            type="button"
                            disabled={savingId === m.uid}
                            onClick={() => void handleDeleteMember(m)}
                            className="px-2.5 py-1 text-[11px] font-medium text-red-700 bg-red-50 border border-red-200 rounded-md hover:bg-red-100 inline-flex items-center gap-1"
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
        )}
      </section>
      )}

      {/* Admin Edit User Modal */}
      {isAdmin && editingMember && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Edit user ${editingMember.username}`}
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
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

            <form onSubmit={handleSaveEdit} className="p-5 space-y-4">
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
                    onChange={(e) => setEditDisplayName(e.target.value)}
                    maxLength={VALIDATION_LIMITS.DISPLAY_NAME_MAX}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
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

              <p className="text-[11px] text-slate-500 leading-relaxed">
                Note: Updating the username changes how this employee appears in
                the directory and reports. Their original sign-in credential
                created during setup remains unchanged.
              </p>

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
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin-Only Clear Data Control Panel */}
      {isStrictAdmin && (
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
            <button
              type="button"
              onClick={() => void loadDataCounts()}
              disabled={loadingCounts || Boolean(clearingTarget)}
              className="px-2.5 py-1.5 text-xs font-medium text-red-900 bg-white border border-red-200 rounded-lg hover:bg-red-50 inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loadingCounts ? 'animate-spin' : ''}`}
              />
              <span>{loadingCounts ? 'Refreshing...' : 'Refresh Counts'}</span>
            </button>
          </div>

          <div className="p-3.5 sm:p-6 space-y-4">
            {clearError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                {clearError}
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
                    desc: 'All saved Payment Section print records',
                    count: dataCounts?.paymentPrints ?? null,
                  },
                  {
                    target: 'ipBankAccounts' as const,
                    label: 'IP Bank Directory',
                    desc: 'Saved insured person bank account records',
                    count: dataCounts?.ipBankAccounts ?? null,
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
                          dataCounts.ipBankAccounts +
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
    </div>
  );
};
