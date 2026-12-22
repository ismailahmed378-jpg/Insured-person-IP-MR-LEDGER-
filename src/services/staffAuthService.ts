import { getApps, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  UserCredential,
} from 'firebase/auth';
import { doc, serverTimestamp, setDoc, Timestamp } from 'firebase/firestore';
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

export function isStaffAliasEmail(email?: string | null): boolean {
  if (!email) return false;
  return email.trim().toLowerCase().endsWith(`@${STAFF_AUTH_DOMAIN}`);
}

export function normalizeLoginUsername(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/\s+/g, '');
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
    return 'Username & Password sign-in is not yet enabled in Firebase Console. Sign in as Admin with Google and enable Email/Password under Authentication → Sign-in method.';
  }
  if (code === 'auth/invalid-email') {
    return 'Invalid username format. Use only lowercase letters, numbers, dots, underscores, or hyphens.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return 'Invalid username or password. Staff logins must first be created by the Admin using Google sign-in under Usernames & Roles → Create Staff Login.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many sign-in attempts. Please wait a moment and try again.';
  }
  if (code === 'auth/user-disabled') {
    return 'This account has been disabled. Contact the Office Administrator.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'That username already has a login account. Choose a different username.';
  }
  if (code === 'auth/weak-password') {
    return `Password must be at least ${MIN_STAFF_PASSWORD_LENGTH} characters long.`;
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error while contacting authentication server. Please check your connection.';
  }

  return err instanceof Error && err.message
    ? err.message
    : 'Authentication failed. Please try again.';
}

export async function signInWithUsernamePassword(
  rawUsername: string,
  password: string
): Promise<UserCredential> {
  const username = normalizeLoginUsername(rawUsername);
  if (
    username.length < VALIDATION_LIMITS.USERNAME_MIN ||
    username.length > VALIDATION_LIMITS.USERNAME_MAX ||
    !VALIDATION_LIMITS.USERNAME_REGEX.test(username)
  ) {
    throw new Error('Please enter a valid username.');
  }
  if (!password) {
    throw new Error('Please enter your password.');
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

function getSecondaryAuth() {
  const existing = getApps().find((a) => a.name === SECONDARY_APP_NAME);
  const secondaryApp = existing || initializeApp(firebaseConfig, SECONDARY_APP_NAME);
  return getAuth(secondaryApp);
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
    .slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX);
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
