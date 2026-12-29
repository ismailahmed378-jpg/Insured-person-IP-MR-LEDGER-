import { getApps, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  getAuth,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  User,
  UserCredential,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  initializeFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  getPrimaryStaffRole,
  hasAdminAccess,
  normalizeAssignableRole,
  StaffPublic,
  StaffRole,
  VALIDATION_LIMITS,
} from '../types/claims';
import { normalizeUsername } from './claimsService';

export const STAFF_AUTH_DOMAIN = 'ipmrledger.local';

export const FIREBASE_AUTH_PROVIDERS_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;

const SECONDARY_APP_NAME = 'staff-provisioning-app';

export const MIN_STAFF_PASSWORD_LENGTH = 8;
export const MAX_STAFF_PASSWORD_LENGTH = 128;
export const DEFAULT_STAFF_USERNAME = '1234567';
export const DEFAULT_STAFF_PASSWORD = 'Password';
export const SEVEN_DIGIT_USERNAME_REGEX = /^\d{7}$/;

const KANNADA_DIGITS = ['೦', '೧', '೨', '೩', '೪', '೫', '೬', '೭', '೮', '೯'];

function convertKannadaDigits(value: string): string {
  let out = value;
  for (let i = 0; i < KANNADA_DIGITS.length; i += 1) {
    out = out.split(KANNADA_DIGITS[i]).join(String(i));
  }
  return out;
}

export function isStaffAliasEmail(email?: string | null): boolean {
  if (!email) return false;
  return email.trim().toLowerCase().endsWith(`@${STAFF_AUTH_DOMAIN}`);
}

export function extractAuthUsername(email?: string | null): string | null {
  if (!isStaffAliasEmail(email)) return null;
  const localPart = String(email).trim().toLowerCase().split('@')[0] || '';
  return localPart || null;
}

export function normalizeLoginUsername(raw: string): string {
  let cleaned = convertKannadaDigits(raw)
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/\s+/g, '');
  const suffix = `@${STAFF_AUTH_DOMAIN}`;
  if (cleaned.endsWith(suffix)) {
    cleaned = cleaned.slice(0, -suffix.length);
  }
  return cleaned;
}

export function usernameToAuthEmail(rawUsername: string): string {
  const cleaned = normalizeLoginUsername(rawUsername);
  return `${cleaned}@${STAFF_AUTH_DOMAIN}`;
}

export function mapAuthErrorMessage(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';

  if (code === 'auth/operation-not-allowed') {
    return 'Username & Password sign-in is not yet enabled in Firebase Console. Sign in as Admin with Google and enable Email/Password under Authentication → Sign-in method.\nಬಳಕೆದಾರರ ಹೆಸರು ಮತ್ತು ಪಾಸ್‌ವರ್ಡ್ ಲಾಗಿನ್ ಇನ್ನೂ Firebase Console ನಲ್ಲಿ ಸಕ್ರಿಯಗೊಂಡಿಲ್ಲ.';
  }
  if (code === 'auth/invalid-email') {
    return 'Invalid username format. Use lowercase letters, numbers (e.g. 7-digit ID), dots, underscores, or hyphens.\nತಪ್ಪಾದ ಬಳಕೆದಾರರ ಹೆಸರು ಸ್ವರೂಪ.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return 'Invalid username or password. Check the exact Login ID (if renamed, check Usernames & Roles → Login ID) and password. For Google Admin accounts, click "Sign in with Google".\nತಪ್ಪಾದ ಬಳಕೆದಾರರ ಹೆಸರು ಅಥವಾ ಪಾಸ್‌ವರ್ಡ್. ದಯವಿಟ್ಟು ಸರಿಯಾದ ಲಾಗಿನ್ ಐಡಿ ಮತ್ತು ಪಾಸ್‌ವರ್ಡ್ ಪರಿಶೀಲಿಸಿ. ಗೂಗಲ್ ಖಾತೆಗೆ ಕೆಳಗಿನ "Sign in with Google" ಬಟನ್ ಬಳಸಿ.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many sign-in attempts. Please wait a moment and try again.\nಹೆಚ್ಚು ಪ್ರಯತ್ನಗಳು. ದಯವಿಟ್ಟು ಸ್ವಲ್ಪ ಸಮಯದ ನಂತರ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.';
  }
  if (code === 'auth/user-disabled') {
    return 'This account has been disabled. Contact the Office Administrator.\nಈ ಖಾತೆಯನ್ನು ನಿಷ್ಕ್ರಿಯಗೊಳಿಸಲಾಗಿದೆ. ಕಚೇರಿ ಆಡಳಿತಾಧಿಕಾರಿಯನ್ನು ಸಂಪರ್ಕಿಸಿ.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'That username already has a login account. Choose a different username (for example a 7-digit employee ID).\nಈ ಬಳಕೆದಾರರ ಹೆಸರಿಗೆ ಈಗಾಗಲೇ ಲಾಗಿನ್ ಖಾತೆ ಇದೆ. ಬೇರೆ ಬಳಕೆದಾರರ ಹೆಸರು ಆಯ್ಕೆಮಾಡಿ.';
  }
  if (code === 'auth/weak-password') {
    return `Password must be at least ${MIN_STAFF_PASSWORD_LENGTH} characters long.\nಪಾಸ್‌ವರ್ಡ್ ಕನಿಷ್ಠ ${MIN_STAFF_PASSWORD_LENGTH} ಅಕ್ಷರಗಳಿರಬೇಕು.`;
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error while contacting authentication server. Please check your connection.\nನೆಟ್‌ವರ್ಕ್ ದೋಷ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಇಂಟರ್ನೆಟ್ ಸಂಪರ್ಕವನ್ನು ಪರಿಶೀಲಿಸಿ.';
  }

  return err instanceof Error && err.message
    ? err.message
    : 'Authentication failed. Please try again.\nಲಾಗಿನ್ ವಿಫಲವಾಗಿದೆ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.';
}

export async function signInWithUsernamePassword(
  rawUsername: string,
  password: string
): Promise<UserCredential> {
  const username = normalizeLoginUsername(rawUsername);
  if (username.includes('@')) {
    throw new Error(
      'Google email accounts must use the "Sign in with Google" button below, not Username & Password.\nಗೂಗಲ್ ಇಮೇಲ್ ಖಾತೆಗಳಿಗೆ ಕೆಳಗಿನ "Sign in with Google" ಬಟನ್ ಬಳಸಿ.'
    );
  }
  if (
    username.length < VALIDATION_LIMITS.USERNAME_MIN ||
    username.length > VALIDATION_LIMITS.USERNAME_MAX ||
    !VALIDATION_LIMITS.USERNAME_REGEX.test(username)
  ) {
    throw new Error(
      'Please enter a valid username (3–40 letters, digits, dots, underscores, or hyphens).\nದಯವಿಟ್ಟು ಸರಿಯಾದ ಬಳಕೆದಾರರ ಹೆಸರನ್ನು ನಮೂದಿಸಿ.'
    );
  }
  if (!password) {
    throw new Error(
      'Please enter your password.\nದಯವಿಟ್ಟು ನಿಮ್ಮ ಪಾಸ್‌ವರ್ಡ್ ನಮೂದಿಸಿ.'
    );
  }

  const { auth } = await import('../lib/firebase');
  try {
    return await signInWithEmailAndPassword(
      auth,
      usernameToAuthEmail(username),
      password
    );
  } catch (err) {
    throw new Error(mapAuthErrorMessage(err));
  }
}

function getSecondaryApp() {
  const existing = getApps().find((a) => a.name === SECONDARY_APP_NAME);
  return existing || initializeApp(firebaseConfig, SECONDARY_APP_NAME);
}

function getSecondaryAuth() {
  return getAuth(getSecondaryApp());
}

function getSecondaryDb() {
  const secondaryApp = getSecondaryApp();
  try {
    return initializeFirestore(
      secondaryApp,
      {
        experimentalForceLongPolling: true,
        experimentalLongPollingOptions: { timeoutSeconds: 20 },
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(secondaryApp, firebaseConfig.firestoreDatabaseId);
  }
}

export interface CreateStaffAccountInput {
  username: string;
  password: string;
  displayName: string;
  role: StaffRole;
  roles?: StaffRole[];
  department: string;
  licenseNumber?: string;
}

export async function createStaffAccountWithPassword(
  input: CreateStaffAccountInput,
  actor: StaffPublic,
  existingStaff: StaffPublic[]
): Promise<StaffPublic> {
  if (!hasAdminAccess(actor)) {
    throw new Error('Only Office Administrators can create staff logins.');
  }

  const cleanUsername = normalizeLoginUsername(input.username);
  if (
    cleanUsername.length < VALIDATION_LIMITS.USERNAME_MIN ||
    cleanUsername.length > VALIDATION_LIMITS.USERNAME_MAX ||
    !VALIDATION_LIMITS.USERNAME_REGEX.test(cleanUsername)
  ) {
    throw new Error(
      `Username must be ${VALIDATION_LIMITS.USERNAME_MIN}-${VALIDATION_LIMITS.USERNAME_MAX} characters (e.g. a 7-digit number like 1234567, or lowercase letters/numbers/._-).`
    );
  }
  const normalizedCheck = normalizeUsername(cleanUsername);
  if (
    existingStaff.some(
      (s) => s.username.trim().toLowerCase() === cleanUsername || s.username.trim().toLowerCase() === normalizedCheck
    )
  ) {
    throw new Error(`Username @${cleanUsername} is already registered.`);
  }

  if (
    input.password.length < MIN_STAFF_PASSWORD_LENGTH ||
    input.password.length > MAX_STAFF_PASSWORD_LENGTH
  ) {
    throw new Error(
      `Password must be between ${MIN_STAFF_PASSWORD_LENGTH} and ${MAX_STAFF_PASSWORD_LENGTH} characters.`
    );
  }

  const cleanDisplayName = input.displayName
    .trim()
    .slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX)
    .toUpperCase();
  if (cleanDisplayName.length < VALIDATION_LIMITS.DISPLAY_NAME_MIN) {
    throw new Error('Full Display Name must be at least 2 characters.');
  }

  const rawRoles =
    Array.isArray(input.roles) && input.roles.length > 0
      ? input.roles
      : [input.role];
  const cleanRoles: StaffRole[] = [];
  for (const r of rawRoles) {
    if (
      r === 'intake' ||
      r === 'pharmacist' ||
      r === 'casework' ||
      r === 'mis_report' ||
      r === 'admin'
    ) {
      const normalized = normalizeAssignableRole(r);
      if (!cleanRoles.includes(normalized)) {
        cleanRoles.push(normalized);
      }
    }
  }
  if (cleanRoles.length === 0) {
    throw new Error('Select at least one role for the employee.');
  }
  const primaryRole = getPrimaryStaffRole(cleanRoles);

  const cleanDepartment = input.department
    .trim()
    .slice(0, VALIDATION_LIMITS.DEPARTMENT_MAX);
  const cleanLicense = (input.licenseNumber || '')
    .trim()
    .slice(0, VALIDATION_LIMITS.LICENSE_MAX);
  const aliasEmail = usernameToAuthEmail(cleanUsername);

  const secondaryAuth = getSecondaryAuth();
  let createdCred: UserCredential | null = null;

  try {
    createdCred = await createUserWithEmailAndPassword(
      secondaryAuth,
      aliasEmail,
      input.password
    );
    const newUid = createdCred.user.uid;

    try {
      await setDoc(doc(db, 'staffPublic', newUid), {
        uid: newUid,
        username: cleanUsername,
        displayName: cleanDisplayName,
        role: primaryRole,
        roles: cleanRoles,
        department: cleanDepartment,
        licenseNumber: cleanLicense,
        active: true,
        mustChangeCredentials: true,
        requestedUsername: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      await deleteUser(createdCred.user).catch(() => {});
      handleFirestoreError(err, OperationType.CREATE, `staffPublic/${newUid}`);
    }

    try {
      await setDoc(doc(db, 'staffPrivate', newUid), {
        uid: newUid,
        email: aliasEmail,
        contactPhone: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `staffPrivate/${newUid}`);
    }

    const now = Timestamp.now();
    return {
      uid: newUid,
      username: cleanUsername,
      displayName: cleanDisplayName,
      role: primaryRole,
      roles: cleanRoles,
      department: cleanDepartment,
      licenseNumber: cleanLicense,
      active: true,
      mustChangeCredentials: true,
      requestedUsername: '',
      createdAt: now,
      updatedAt: now,
    };
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('{')) {
      throw err;
    }
    throw new Error(mapAuthErrorMessage(err));
  } finally {
    await signOut(secondaryAuth).catch(() => {});
  }
}

export async function fetchStaffAuthEmails(): Promise<Record<string, string>> {
  const path = 'staffPrivate';
  try {
    const snap = await getDocs(query(collection(db, path), limit(100)));
    const map: Record<string, string> = {};
    snap.docs.forEach((d) => {
      const data = d.data() as { uid?: string; email?: string };
      const uid = data.uid || d.id;
      if (uid && typeof data.email === 'string') {
        map[uid] = data.email.trim().toLowerCase();
      }
    });
    return map;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export interface ReissueStaffLoginInput {
  oldMember: StaffPublic;
  oldAuthEmail?: string | null;
  newUsername: string;
  newPassword: string;
  displayName: string;
  roles: StaffRole[];
  department: string;
  active: boolean;
}

export async function reissueStaffLoginAccount(
  input: ReissueStaffLoginInput,
  actor: StaffPublic,
  existingStaff: StaffPublic[]
): Promise<StaffPublic> {
  if (!hasAdminAccess(actor)) {
    throw new Error('Only Office Administrators can re-issue staff logins.');
  }
  if (input.oldMember.uid === actor.uid) {
    throw new Error('You cannot re-issue your own Administrator login.');
  }
  if (input.oldAuthEmail && !isStaffAliasEmail(input.oldAuthEmail)) {
    throw new Error(
      'Google Sign-In accounts cannot be converted to a password login here.'
    );
  }

  const cleanUsername = normalizeLoginUsername(input.newUsername);
  const oldAuthUser = extractAuthUsername(input.oldAuthEmail);
  if (oldAuthUser && cleanUsername === oldAuthUser) {
    throw new Error(
      `Login ID @${cleanUsername} is already registered in authentication. To issue a new working login without the old password, enter a different username (for example a 7-digit employee ID).`
    );
  }

  const others = existingStaff.filter((s) => s.uid !== input.oldMember.uid);
  const primaryRole = getPrimaryStaffRole(input.roles);

  const created = await createStaffAccountWithPassword(
    {
      username: cleanUsername,
      password: input.newPassword,
      displayName: input.displayName,
      role: primaryRole,
      roles: input.roles,
      department: input.department,
      licenseNumber: '',
    },
    actor,
    others
  );

  // Preserve suspended status or admin grant if applicable
  if (!input.active) {
    await setDoc(
      doc(db, 'staffPublic', created.uid),
      { active: false, updatedAt: serverTimestamp() },
      { merge: true }
    );
  }
  if (created.roles?.includes('admin')) {
    await setDoc(doc(db, 'admins', created.uid), {
      uid: created.uid,
      grantedBy: actor.uid,
      createdAt: serverTimestamp(),
    });
  }

  // Retire the old Firestore directory entry so only the new working login remains
  await deleteDoc(doc(db, 'staffPublic', input.oldMember.uid));
  await deleteDoc(doc(db, 'staffPrivate', input.oldMember.uid)).catch(() => {});
  await deleteDoc(doc(db, 'admins', input.oldMember.uid)).catch(() => {});

  return { ...created, active: input.active };
}

export interface ResetStaffCredentialsInput {
  member: StaffPublic;
  oldAuthEmail?: string | null;
  newUsername: string;
  newPassword: string;
}

export interface ResetStaffCredentialsResult {
  member: StaffPublic;
  mode: 'reissued' | 'reclaimed_orphan' | 'flagged_existing';
}

export async function resetStaffCredentials(
  input: ResetStaffCredentialsInput,
  actor: StaffPublic,
  existingStaff: StaffPublic[],
  authEmailsByUid: Record<string, string>
): Promise<ResetStaffCredentialsResult> {
  if (!hasAdminAccess(actor)) {
    throw new Error('Only Office Administrators can reset staff logins.');
  }
  if (input.member.uid === actor.uid) {
    throw new Error('You cannot reset your own Administrator login here.');
  }
  if (input.oldAuthEmail && !isStaffAliasEmail(input.oldAuthEmail)) {
    throw new Error(
      'Google Sign-In accounts manage their password through Google and cannot be reset here.'
    );
  }

  const cleanUsername = normalizeLoginUsername(input.newUsername);
  if (
    cleanUsername.length < VALIDATION_LIMITS.USERNAME_MIN ||
    cleanUsername.length > VALIDATION_LIMITS.USERNAME_MAX ||
    !VALIDATION_LIMITS.USERNAME_REGEX.test(cleanUsername)
  ) {
    throw new Error(
      `Username must be ${VALIDATION_LIMITS.USERNAME_MIN}-${VALIDATION_LIMITS.USERNAME_MAX} characters (for example: ${DEFAULT_STAFF_USERNAME}).`
    );
  }
  if (
    input.newPassword.length < MIN_STAFF_PASSWORD_LENGTH ||
    input.newPassword.length > MAX_STAFF_PASSWORD_LENGTH
  ) {
    throw new Error(
      `Password must be between ${MIN_STAFF_PASSWORD_LENGTH} and ${MAX_STAFF_PASSWORD_LENGTH} characters.`
    );
  }

  const aliasEmail = usernameToAuthEmail(cleanUsername);
  const others = existingStaff.filter((s) => s.uid !== input.member.uid);
  const collidingMember = others.find((s) => {
    const u = s.username.trim().toLowerCase();
    const otherEmail = (authEmailsByUid[s.uid] || '').trim().toLowerCase();
    return u === cleanUsername || (otherEmail !== '' && otherEmail === aliasEmail);
  });
  if (collidingMember) {
    throw new Error(
      `Username @${cleanUsername} is already assigned to ${collidingMember.displayName}. Choose another 7-digit username or reset/remove that user first.`
    );
  }

  const rawRoles = Array.isArray(input.member.roles) && input.member.roles.length > 0
    ? input.member.roles
    : [input.member.role];
  const cleanRoles: StaffRole[] = [];
  for (const r of rawRoles) {
    if (
      r === 'intake' ||
      r === 'pharmacist' ||
      r === 'casework' ||
      r === 'mis_report' ||
      r === 'admin'
    ) {
      const normalized = normalizeAssignableRole(r);
      if (!cleanRoles.includes(normalized)) {
        cleanRoles.push(normalized);
      }
    }
  }
  if (cleanRoles.length === 0) {
    cleanRoles.push('intake');
  }
  const primaryRole = getPrimaryStaffRole(cleanRoles);
  const cleanDisplayName = input.member.displayName
    .trim()
    .slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX)
    .toUpperCase();
  const cleanDepartment = (input.member.department || '')
    .trim()
    .slice(0, VALIDATION_LIMITS.DEPARTMENT_MAX);
  const cleanLicense = (input.member.licenseNumber || '')
    .trim()
    .slice(0, VALIDATION_LIMITS.LICENSE_MAX);

  const secondaryAuth = getSecondaryAuth();
  const writeReplacementDocs = async (targetUid: string): Promise<StaffPublic> => {
    await setDoc(doc(db, 'staffPublic', targetUid), {
      uid: targetUid,
      username: cleanUsername,
      displayName: cleanDisplayName,
      role: primaryRole,
      roles: cleanRoles,
      department: cleanDepartment,
      licenseNumber: cleanLicense,
      active: input.member.active,
      mustChangeCredentials: true,
      requestedUsername: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'staffPrivate', targetUid), {
      uid: targetUid,
      email: aliasEmail,
      contactPhone: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (cleanRoles.includes('admin')) {
      await setDoc(doc(db, 'admins', targetUid), {
        uid: targetUid,
        grantedBy: actor.uid,
        createdAt: serverTimestamp(),
      });
    }

    await deleteDoc(doc(db, 'staffPublic', input.member.uid));
    await deleteDoc(doc(db, 'staffPrivate', input.member.uid)).catch(() => {});
    await deleteDoc(doc(db, 'admins', input.member.uid)).catch(() => {});

    const now = Timestamp.now();
    return {
      uid: targetUid,
      username: cleanUsername,
      displayName: cleanDisplayName,
      role: primaryRole,
      roles: cleanRoles,
      department: cleanDepartment,
      licenseNumber: cleanLicense,
      active: input.member.active,
      mustChangeCredentials: true,
      requestedUsername: '',
      createdAt: now,
      updatedAt: now,
    };
  };

  try {
    try {
      const createdCred = await createUserWithEmailAndPassword(
        secondaryAuth,
        aliasEmail,
        input.newPassword
      );
      const newUid = createdCred.user.uid;
      try {
        const member = await writeReplacementDocs(newUid);
        return { member, mode: 'reissued' };
      } catch (writeErr) {
        await deleteUser(createdCred.user).catch(() => {});
        handleFirestoreError(writeErr, OperationType.CREATE, `staffPublic/${newUid}`);
      }
    } catch (authErr) {
      const code =
        authErr && typeof authErr === 'object' && 'code' in authErr
          ? String((authErr as { code?: unknown }).code || '')
          : '';
      if (code !== 'auth/email-already-in-use') {
        if (authErr instanceof Error && authErr.message.startsWith('{')) {
          throw authErr;
        }
        throw new Error(mapAuthErrorMessage(authErr));
      }

      // Existing Firebase Auth user owns this alias email — only proceed if it is
      // this exact staff member or an orphaned Auth record matching the requested password.
      try {
        const existingCred = await signInWithEmailAndPassword(
          secondaryAuth,
          aliasEmail,
          input.newPassword
        );
        const existingUid = existingCred.user.uid;
        if (others.some((s) => s.uid === existingUid)) {
          throw new Error(
            `Username @${cleanUsername} is already linked to another active staff account.`
          );
        }

        if (existingUid === input.member.uid) {
          await updateDoc(doc(db, 'staffPublic', input.member.uid), {
            username: cleanUsername,
            mustChangeCredentials: true,
            requestedUsername: '',
            updatedAt: serverTimestamp(),
          });
          return {
            member: {
              ...input.member,
              username: cleanUsername,
              mustChangeCredentials: true,
              requestedUsername: '',
            },
            mode: 'flagged_existing',
          };
        }

        const reclaimed = await writeReplacementDocs(existingUid);
        return { member: reclaimed, mode: 'reclaimed_orphan' };
      } catch (reclaimErr) {
        if (
          reclaimErr instanceof Error &&
          (reclaimErr.message.includes('already linked') ||
            reclaimErr.message.startsWith('{'))
        ) {
          throw reclaimErr;
        }
        throw new Error(
          `@${cleanUsername} already exists in authentication with a different password, so it cannot be overwritten from the browser. Enter another 7-digit username with password "${input.newPassword}" to reset immediately, or delete ${aliasEmail} in Firebase Console → Authentication → Users first.`
        );
      }
    }
  } finally {
    await signOut(secondaryAuth).catch(() => {});
  }
}


export async function completeFirstLoginSetup(params: {
  user: User;
  profile: StaffPublic;
  currentPassword: string;
  newPassword: string;
  newDisplayName: string;
  requestedUsername?: string;
}): Promise<StaffPublic> {
  if (!params.user.email) {
    throw new Error('Missing login account email.');
  }
  if (params.newPassword.length < MIN_STAFF_PASSWORD_LENGTH) {
    throw new Error(
      `New password must be at least ${MIN_STAFF_PASSWORD_LENGTH} characters.`
    );
  }
  if (params.newPassword === DEFAULT_STAFF_PASSWORD) {
    throw new Error(
      `Please choose a personal password different from "${DEFAULT_STAFF_PASSWORD}".`
    );
  }

  const cleanDisplayName = params.newDisplayName
    .trim()
    .slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX)
    .toUpperCase();
  if (cleanDisplayName.length < VALIDATION_LIMITS.DISPLAY_NAME_MIN) {
    throw new Error('Full Display Name must be at least 2 characters.');
  }

  const currentUsername =
    extractAuthUsername(params.user.email) || params.profile.username;
  const cleanRequested = normalizeLoginUsername(params.requestedUsername || '');
  const wantsUsernameChange =
    cleanRequested !== '' && cleanRequested !== currentUsername;

  if (wantsUsernameChange && !SEVEN_DIGIT_USERNAME_REGEX.test(cleanRequested)) {
    throw new Error(
      'New username must be exactly a 7-digit number (for example: 2480179).'
    );
  }

  // Always verify the user knows their current temporary password first.
  try {
    const credential = EmailAuthProvider.credential(
      params.user.email,
      params.currentPassword
    );
    await reauthenticateWithCredential(params.user, credential);
  } catch (err) {
    throw new Error(mapAuthErrorMessage(err));
  }

  // Case 1: Username unchanged — just update password and clear first-login flag.
  if (!wantsUsernameChange) {
    try {
      await updatePassword(params.user, params.newPassword);
    } catch (err) {
      throw new Error(mapAuthErrorMessage(err));
    }

    try {
      await updateDoc(doc(db, 'staffPublic', params.profile.uid), {
        displayName: cleanDisplayName,
        mustChangeCredentials: false,
        requestedUsername: '',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `staffPublic/${params.profile.uid}`
      );
    }

    return {
      ...params.profile,
      displayName: cleanDisplayName,
      mustChangeCredentials: false,
      requestedUsername: '',
    };
  }

  // Case 2: Username changed — atomically migrate Auth login + Firestore profile
  // to the new 7-digit username and free up the temporary default username.
  const newUsername = cleanRequested;
  const newEmail = usernameToAuthEmail(newUsername);
  const oldUid = params.profile.uid;
  const secondaryAuth = getSecondaryAuth();
  const secondaryDb = getSecondaryDb();
  const { auth } = await import('../lib/firebase');

  // Read exact existing staffPublic doc so migration ticket matches security rules verbatim.
  const oldSnap = await getDoc(doc(db, 'staffPublic', oldUid));
  if (!oldSnap.exists()) {
    throw new Error('Your staff profile could not be found. Contact the Admin.');
  }
  const oldData = oldSnap.data() as {
    role: StaffRole;
    roles?: StaffRole[];
    department: string;
    licenseNumber: string;
    active: boolean;
  };
  const exactRole = oldData.role;
  const exactRoles =
    Array.isArray(oldData.roles) && oldData.roles.length > 0
      ? oldData.roles
      : [exactRole];
  const exactDepartment = oldData.department || '';
  const exactLicense = oldData.licenseNumber || '';

  let newCred: UserCredential | null = null;
  let ticketCreated = false;
  let migrated = false;

  try {
    try {
      newCred = await createUserWithEmailAndPassword(
        secondaryAuth,
        newEmail,
        params.newPassword
      );
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (code === 'auth/email-already-in-use') {
        throw new Error(
          `Username @${newUsername} is already taken. Please choose a different 7-digit username.`
        );
      }
      throw new Error(mapAuthErrorMessage(err));
    }

    const newUid = newCred.user.uid;

    // Step 1: Create one-time migration ticket as oldUid
    await setDoc(doc(db, 'staffMigrations', newUid), {
      oldUid,
      newUid,
      newUsername,
      newEmail,
      displayName: cleanDisplayName,
      role: exactRole,
      roles: exactRoles,
      department: exactDepartment,
      licenseNumber: exactLicense,
      active: true,
      createdAt: serverTimestamp(),
    });
    ticketCreated = true;

    // Step 2: Create new staffPublic, staffPrivate (and admins grant if applicable) as newUid
    const batch = writeBatch(secondaryDb);
    batch.set(doc(secondaryDb, 'staffPublic', newUid), {
      uid: newUid,
      username: newUsername,
      displayName: cleanDisplayName,
      role: exactRole,
      roles: exactRoles,
      department: exactDepartment,
      licenseNumber: exactLicense,
      active: true,
      mustChangeCredentials: false,
      requestedUsername: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(secondaryDb, 'staffPrivate', newUid), {
      uid: newUid,
      email: newEmail,
      contactPhone: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (exactRoles.includes('admin')) {
      batch.set(doc(secondaryDb, 'admins', newUid), {
        uid: newUid,
        grantedBy: oldUid,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
    migrated = true;

    // Step 3: Clean up old Firestore docs BEFORE deleting staffPublic/{oldUid}
    await deleteDoc(doc(db, 'staffPrivate', oldUid)).catch(() => {});
    await deleteDoc(doc(db, 'admins', oldUid)).catch(() => {});
    await deleteDoc(doc(db, 'staffMigrations', newUid)).catch(() => {});
    await deleteDoc(doc(db, 'staffPublic', oldUid)).catch(() => {});

    // Step 4: Delete old temporary Auth user so default 1234567 is free again
    await deleteUser(params.user).catch(() => {});

    // Step 5: Sign out secondaryAuth and sign primary auth in with the new username & password
    await signOut(secondaryAuth).catch(() => {});
    await signInWithEmailAndPassword(auth, newEmail, params.newPassword);

    const now = Timestamp.now();
    return {
      ...params.profile,
      uid: newUid,
      username: newUsername,
      displayName: cleanDisplayName,
      role: exactRole,
      roles: exactRoles,
      department: exactDepartment,
      licenseNumber: exactLicense,
      active: true,
      mustChangeCredentials: false,
      requestedUsername: '',
      createdAt: now,
      updatedAt: now,
    };
  } catch (err) {
    // Roll back cleanly ONLY if anything failed before committing new staffPublic
    if (!migrated) {
      if (ticketCreated && newCred) {
        await deleteDoc(doc(db, 'staffMigrations', newCred.user.uid)).catch(() => {});
      }
      if (newCred) {
        await deleteUser(newCred.user).catch(() => {});
      }
    }
    if (err instanceof Error && err.message.startsWith('{')) {
      throw err;
    }
    if (err instanceof Error && err.message.includes('already taken')) {
      throw err;
    }
    throw new Error(mapAuthErrorMessage(err));
  } finally {
    await signOut(secondaryAuth).catch(() => {});
  }
}

