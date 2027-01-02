import {
  collection,
  deleteDoc,
  doc,
  enableNetwork,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAILS,
  db,
  handleFirestoreError,
  isOfflineFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  deletePublicBillStatus,
  syncPublicBillStatusForClaim,
} from './publicBillStatusService';
import {
  allocateNextSequence,
  deleteIpClaimCheck,
  getCounterLastSeq,
  syncIpClaimCheck,
} from './sequenceAndDuplicateService';
import {
  ATTACHMENT_OPTIONS,
  AuditAction,
  BILL_TYPE_OPTIONS,
  BillType,
  ClaimLineItem,
  ClaimStatus,
  formatDdMmYyyy,
  formatDdMmYyyySlash,
  formatIsoDate,
  formatOfficialSerialNumber,
  FormularyCompliance,
  getFinancialYear,
  getPrimaryStaffRole,
  GRIEVANCE_FORM_JSON_MAX,
  IpBankAccount,
  LineCoverageStatus,
  normalizeAssignableRole,
  normalizeIpKey,
  PharmacistRecommendation,
  sanitizePatientRelations,
  ReimbursementClaim,
  StaffPublic,
  StaffRole,
  VALIDATION_LIMITS,
} from '../types/claims';

function sanitizeStr(val: string, max: number): string {
  return (val ?? '').trim().slice(0, max);
}

function clampNum(val: number, min = 0, max = 10000000): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, Math.round(val * 100) / 100));
}

function getSafeActor(actor: StaffPublic): {
  uid: string;
  username: string;
  displayName: string;
  licenseNumber: string;
} {
  const uid = auth.currentUser?.uid || actor.uid;
  const rawUser = sanitizeStr(actor.username || '', VALIDATION_LIMITS.USERNAME_MAX);
  const rawName = sanitizeStr(
    actor.displayName || '',
    VALIDATION_LIMITS.DISPLAY_NAME_MAX
  );
  return {
    uid,
    username: rawUser.length >= 2 ? rawUser : 'staff',
    displayName: rawName.length >= 2 ? rawName : 'Office Staff',
    licenseNumber: sanitizeStr(
      actor.licenseNumber || '',
      VALIDATION_LIMITS.LICENSE_MAX
    ),
  };
}

export function normalizeUsername(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '.')
    .replace(/\.{2,}/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, VALIDATION_LIMITS.USERNAME_MAX);
  return cleaned.length >= VALIDATION_LIMITS.USERNAME_MIN
    ? cleaned
    : `staff.${cleaned || 'user'}`;
}

export function computeNextSerial(
  existingClaims: ReimbursementClaim[],
  financialYear = getFinancialYear()
): { serialNumber: string; serialSeq: number; financialYear: string } {
  let maxSeq = 0;
  for (const c of existingClaims) {
    if (
      c.financialYear === financialYear &&
      typeof c.serialSeq === 'number' &&
      Number.isFinite(c.serialSeq)
    ) {
      if (c.serialSeq > maxSeq) maxSeq = c.serialSeq;
    }
  }
  const nextSeq = Math.max(1, Math.min(99999, Math.floor(maxSeq) + 1));
  return {
    serialNumber: formatOfficialSerialNumber(nextSeq, financialYear),
    serialSeq: nextSeq,
    financialYear,
  };
}

export function isBootstrappedAdmin(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return BOOTSTRAPPED_ADMIN_EMAILS.some(
    (adminEmail) => adminEmail.toLowerCase() === normalized
  );
}

function isTransientStartupFirestoreError(error: unknown): boolean {
  if (isOfflineFirestoreError(error)) return true;
  const msg =
    error instanceof Error
      ? error.message.toLowerCase()
      : String(error).toLowerCase();
  return (
    msg.includes('deadline-exceeded') ||
    msg.includes('aborted') ||
    msg.includes('internal') ||
    msg.includes('unauthenticated') ||
    msg.includes('failed-precondition')
  );
}

export async function fetchMyStaffProfile(
  uid: string
): Promise<StaffPublic | null> {
  const path = `staffPublic/${uid}`;
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const snap = await getDoc(doc(db, 'staffPublic', uid));
      if (!snap.exists()) return null;
      return snap.data() as StaffPublic;
    } catch (error) {
      lastError = error;
      if (attempt < 2 && isTransientStartupFirestoreError(error)) {
        try {
          if (isOfflineFirestoreError(error)) {
            await enableNetwork(db);
          }
        } catch {
          // Ignore network re-enable errors during retry
        }
        await new Promise((resolve) =>
          setTimeout(resolve, 700 * (attempt + 1))
        );
        continue;
      }
      handleFirestoreError(error, OperationType.GET, path);
    }
  }
  handleFirestoreError(lastError, OperationType.GET, path);
}

export async function saveMyStaffProfile(params: {
  uid: string;
  email: string;
  username: string;
  displayName: string;
  department: string;
  licenseNumber: string;
  contactPhone: string;
  existingProfile: StaffPublic | null;
}): Promise<StaffPublic> {
  const cleanUsername = normalizeUsername(params.username);
  const cleanDisplayName = sanitizeStr(
    params.displayName,
    VALIDATION_LIMITS.DISPLAY_NAME_MAX
  ).toUpperCase();
  if (cleanDisplayName.length < VALIDATION_LIMITS.DISPLAY_NAME_MIN) {
    throw new Error('Full name must be at least 2 characters.');
  }
  const cleanDept = sanitizeStr(
    params.department,
    VALIDATION_LIMITS.DEPARTMENT_MAX
  );
  const cleanLicense = sanitizeStr(
    params.licenseNumber,
    VALIDATION_LIMITS.LICENSE_MAX
  );
  const cleanEmail = sanitizeStr(params.email, VALIDATION_LIMITS.EMAIL_MAX);
  const cleanPhone = sanitizeStr(
    params.contactPhone,
    VALIDATION_LIMITS.PHONE_MAX
  );

  const isAdminEmail = isBootstrappedAdmin(params.email);

  if (!params.existingProfile) {
    const role: StaffRole = isAdminEmail ? 'admin' : 'intake';
    const publicPath = `staffPublic/${params.uid}`;
    const privatePath = `staffPrivate/${params.uid}`;
    try {
      await setDoc(doc(db, 'staffPublic', params.uid), {
        uid: params.uid,
        username: cleanUsername,
        displayName: cleanDisplayName,
        role,
        roles: [role],
        department:
          cleanDept ||
          (isAdminEmail ? 'ESI Dispensary Administration' : 'BILL RECEIVE'),
        licenseNumber: cleanLicense,
        active: isAdminEmail,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, publicPath);
    }

    try {
      await setDoc(doc(db, 'staffPrivate', params.uid), {
        uid: params.uid,
        email: cleanEmail,
        contactPhone: cleanPhone,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, privatePath);
    }

    const created = await fetchMyStaffProfile(params.uid);
    if (!created) throw new Error('Failed to load created staff profile.');
    return created;
  } else {
    const publicPath = `staffPublic/${params.uid}`;
    const privatePath = `staffPrivate/${params.uid}`;
    try {
      const updatePayload: Record<string, unknown> = {
        displayName: cleanDisplayName,
        department: cleanDept,
        licenseNumber: cleanLicense,
        updatedAt: serverTimestamp(),
      };
      if (params.existingProfile.role === 'admin' || isAdminEmail) {
        updatePayload.username = cleanUsername;
      }
      await updateDoc(doc(db, 'staffPublic', params.uid), updatePayload);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, publicPath);
    }

    try {
      const privSnap = await getDoc(doc(db, 'staffPrivate', params.uid));
      if (privSnap.exists()) {
        await updateDoc(doc(db, 'staffPrivate', params.uid), {
          email: cleanEmail,
          contactPhone: cleanPhone,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'staffPrivate', params.uid), {
          uid: params.uid,
          email: cleanEmail,
          contactPhone: cleanPhone,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, privatePath);
    }

    const updated = await fetchMyStaffProfile(params.uid);
    if (!updated) throw new Error('Failed to load updated staff profile.');
    return updated;
  }
}

export async function fetchStaffDirectory(
  isAdminUser: boolean
): Promise<StaffPublic[]> {
  const path = 'staffPublic';
  try {
    const q = isAdminUser
      ? query(collection(db, path), limit(100))
      : query(collection(db, path), where('active', '==', true), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as StaffPublic);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminUpdateStaffMember(
  targetUid: string,
  adminUid: string,
  updates: {
    role?: StaffRole;
    roles?: StaffRole[];
    username?: string;
    displayName?: string;
    active: boolean;
    department: string;
    licenseNumber?: string;
  }
): Promise<void> {
  const path = `staffPublic/${targetUid}`;
  const rawRoles =
    Array.isArray(updates.roles) && updates.roles.length > 0
      ? updates.roles
      : updates.role
      ? [updates.role]
      : ['intake' as StaffRole];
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

  const payload: Record<string, unknown> = {
    role: primaryRole,
    roles: cleanRoles,
    active: updates.active,
    department: sanitizeStr(
      updates.department,
      VALIDATION_LIMITS.DEPARTMENT_MAX
    ),
    licenseNumber: sanitizeStr(
      updates.licenseNumber || '',
      VALIDATION_LIMITS.LICENSE_MAX
    ),
    updatedAt: serverTimestamp(),
  };

  if (typeof updates.username === 'string') {
    const cleanUser = updates.username.trim().toLowerCase().replace(/^@+/, '');
    if (
      cleanUser.length < VALIDATION_LIMITS.USERNAME_MIN ||
      cleanUser.length > VALIDATION_LIMITS.USERNAME_MAX ||
      !VALIDATION_LIMITS.USERNAME_REGEX.test(cleanUser)
    ) {
      throw new Error(
        `Username must be ${VALIDATION_LIMITS.USERNAME_MIN}-${VALIDATION_LIMITS.USERNAME_MAX} characters (e.g. a 7-digit number or lowercase letters/numbers/._-).`
      );
    }
    payload.username = cleanUser;
  }

  if (typeof updates.displayName === 'string') {
    const cleanName = sanitizeStr(
      updates.displayName,
      VALIDATION_LIMITS.DISPLAY_NAME_MAX
    );
    if (cleanName.length < VALIDATION_LIMITS.DISPLAY_NAME_MIN) {
      throw new Error('Full Display Name must be at least 2 characters.');
    }
    payload.displayName = cleanName;
  }

  try {
    await updateDoc(doc(db, 'staffPublic', targetUid), payload);
    if (cleanRoles.includes('admin')) {
      await setDoc(doc(db, 'admins', targetUid), {
        uid: targetUid,
        grantedBy: adminUid,
        createdAt: serverTimestamp(),
      });
    } else if (targetUid !== adminUid) {
      await deleteDoc(doc(db, 'admins', targetUid)).catch(() => {});
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminDeleteStaffMember(
  targetUid: string,
  adminUid: string
): Promise<void> {
  if (targetUid === adminUid) {
    throw new Error('You cannot remove your own Administrator account.');
  }
  const path = `staffPublic/${targetUid}`;
  try {
    await deleteDoc(doc(db, 'staffPublic', targetUid));
    await deleteDoc(doc(db, 'staffPrivate', targetUid)).catch(() => {});
    await deleteDoc(doc(db, 'admins', targetUid)).catch(() => {});
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface UpsertIpBankInput {
  insuredNumber: string;
  insuredName: string;
  mobileNumber: string;
  accountNumber: string;
  bankName: string;
  branchName: string;
  ifscCode: string;
  micrCode?: string;
  accountHolderName?: string;
}

export async function upsertIpBankAccount(
  input: UpsertIpBankInput,
  actor: StaffPublic
): Promise<IpBankAccount> {
  const cleanInsuredNumber = sanitizeStr(
    input.insuredNumber,
    VALIDATION_LIMITS.INSURED_NUMBER_MAX
  );
  const cleanInsuredName = sanitizeStr(
    input.insuredName,
    VALIDATION_LIMITS.INSURED_NAME_MAX
  ).toUpperCase();
  const cleanMobile = sanitizeStr(
    input.mobileNumber,
    VALIDATION_LIMITS.MOBILE_MAX
  );
  const ipKey = normalizeIpKey(cleanInsuredNumber);
  const cleanIfsc = sanitizeStr(input.ifscCode, VALIDATION_LIMITS.IFSC_MAX)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  const cleanMicr = sanitizeStr(
    input.micrCode || '',
    VALIDATION_LIMITS.MICR_MAX
  ).replace(/\D/g, '');
  const cleanAccountHolderName = sanitizeStr(
    (input.accountHolderName || '').replace(/[^A-Za-z0-9 .,&'()/-]/g, ''),
    VALIDATION_LIMITS.ACCOUNT_HOLDER_MAX
  ).toUpperCase();

  if (cleanInsuredNumber.length < VALIDATION_LIMITS.INSURED_NUMBER_MIN) {
    throw new Error('Please enter a valid Insured Number (IP).');
  }
  if (cleanInsuredName.length < VALIDATION_LIMITS.INSURED_NAME_MIN) {
    throw new Error('Please enter the Insured Person Name (IP).');
  }
  if (cleanIfsc.length < VALIDATION_LIMITS.IFSC_MIN) {
    throw new Error('IFSC code must be at least 4 alphanumeric characters.');
  }
  if (input.accountNumber.trim().length < VALIDATION_LIMITS.ACCOUNT_MIN) {
    throw new Error('Bank account number must be at least 4 characters.');
  }
  if (input.bankName.trim().length < VALIDATION_LIMITS.BANK_NAME_MIN) {
    throw new Error('Please enter the bank name.');
  }
  if (input.branchName.trim().length < VALIDATION_LIMITS.BRANCH_NAME_MIN) {
    throw new Error('Please enter the branch name.');
  }

  const ref = doc(db, 'ipBankAccounts', ipKey);
  const path = `ipBankAccounts/${ipKey}`;
  const safeActor = getSafeActor(actor);

  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        ipKey,
        insuredNumber: cleanInsuredNumber,
        insuredName: cleanInsuredName,
        mobileNumber: cleanMobile,
        accountNumber: sanitizeStr(
          input.accountNumber,
          VALIDATION_LIMITS.ACCOUNT_MAX
        ),
        bankName: sanitizeStr(
          input.bankName,
          VALIDATION_LIMITS.BANK_NAME_MAX
        ).toUpperCase(),
        branchName: sanitizeStr(
          input.branchName,
          VALIDATION_LIMITS.BRANCH_NAME_MAX
        ).toUpperCase(),
        ifscCode: cleanIfsc,
        micrCode: cleanMicr,
        accountHolderName: cleanAccountHolderName,
        createdByUid: safeActor.uid,
        updatedByUid: safeActor.uid,
        createdByUsername: safeActor.username,
        updatedByUsername: safeActor.username,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        insuredName: cleanInsuredName,
        mobileNumber: cleanMobile,
        accountNumber: sanitizeStr(
          input.accountNumber,
          VALIDATION_LIMITS.ACCOUNT_MAX
        ),
        bankName: sanitizeStr(
          input.bankName,
          VALIDATION_LIMITS.BANK_NAME_MAX
        ).toUpperCase(),
        branchName: sanitizeStr(
          input.branchName,
          VALIDATION_LIMITS.BRANCH_NAME_MAX
        ).toUpperCase(),
        ifscCode: cleanIfsc,
        micrCode: cleanMicr,
        ...(input.accountHolderName !== undefined
          ? { accountHolderName: cleanAccountHolderName }
          : {}),
        updatedByUid: safeActor.uid,
        updatedByUsername: safeActor.username,
        updatedAt: serverTimestamp(),
      });
    }
    const savedSnap = await getDoc(ref);
    return savedSnap.data() as IpBankAccount;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteIpBankAccount(ipKey: string): Promise<void> {
  const path = `ipBankAccounts/${ipKey}`;
  try {
    await deleteDoc(doc(db, 'ipBankAccounts', ipKey));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateClaimBankDetails(params: {
  claim: ReimbursementClaim;
  bank: UpsertIpBankInput;
  actor: StaffPublic;
}): Promise<void> {
  const savedBank = await upsertIpBankAccount(params.bank, params.actor);
  const claimId = params.claim.id;
  const safeActor = getSafeActor(params.actor);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'claims', claimId), {
      accountNumber: savedBank.accountNumber,
      bankName: savedBank.bankName,
      branchName: savedBank.branchName,
      ifscCode: savedBank.ifscCode,
      micrCode: savedBank.micrCode || '',
      accountHolderName: savedBank.accountHolderName || '',
      updatedAt: serverTimestamp(),
    });
    const logRef = doc(collection(db, 'claims', claimId, 'auditLogs'));
    batch.set(logRef, {
      claimId,
      action: 'bank_updated' as AuditAction,
      actorUid: safeActor.uid,
      actorUsername: safeActor.username,
      actorName: safeActor.displayName,
      summary: sanitizeStr(
        `Updated bank details for IP ${savedBank.insuredNumber} (${savedBank.bankName} · ${savedBank.ifscCode})`,
        VALIDATION_LIMITS.SUMMARY_MAX
      ),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `claims/${claimId}`);
  }
}

export async function syncBankAccountToOpenClaims(params: {
  bank: IpBankAccount;
  claims: ReimbursementClaim[];
  actor: StaffPublic;
}): Promise<{ synced: number; skipped: number }> {
  const safeActor = getSafeActor(params.actor);
  const { bank } = params;
  const openClaims = params.claims.filter(
    (c) =>
      c.ipKey === bank.ipKey &&
      c.status !== 'settled' &&
      c.status !== 'rejected'
  );
  let synced = 0;
  let skipped = 0;
  for (const claim of openClaims) {
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'claims', claim.id), {
        accountNumber: bank.accountNumber,
        bankName: bank.bankName,
        branchName: bank.branchName,
        ifscCode: bank.ifscCode,
        micrCode: bank.micrCode || '',
        accountHolderName: bank.accountHolderName || '',
        updatedAt: serverTimestamp(),
      });
      const logRef = doc(collection(db, 'claims', claim.id, 'auditLogs'));
      batch.set(logRef, {
        claimId: claim.id,
        action: 'bank_updated' as AuditAction,
        actorUid: safeActor.uid,
        actorUsername: safeActor.username,
        actorName: safeActor.displayName,
        summary: sanitizeStr(
          `Synced bank details from IP Bank Directory (${bank.bankName} · ${bank.ifscCode})`,
          VALIDATION_LIMITS.SUMMARY_MAX
        ),
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      synced += 1;
    } catch {
      skipped += 1;
    }
  }
  return { synced, skipped };
}

export interface NewClaimInput {
  insuredFullName: string;
  insuredNumber: string;
  mobileNumber: string;
  billNumber?: string;
  patientRelation: string;
  billType: BillType;
  providerFacility: string;
  diagnosisOrNotes: string;
  attachmentsChecklist: string[];
  claimedAmount: number;
  accountNumber: string;
  bankName: string;
  branchName: string;
  ifscCode: string;
  micrCode?: string;
  accountHolderName?: string;
  lineItems: Array<{
    medicationName: string;
    dosageForm: string;
    quantity: number;
    unitPrice: number;
  }>;
}

export async function createReimbursementClaim(
  input: NewClaimInput,
  actor: StaffPublic,
  existingClaims: ReimbursementClaim[]
): Promise<string> {
  const now = new Date();
  const { serialNumber, serialSeq, financialYear } = computeNextSerial(
    existingClaims,
    getFinancialYear(now)
  );
  const receivedDate = formatDdMmYyyy(now);
  const receivedDateIso = formatIsoDate(now);

  const cleanInsuredNumber = sanitizeStr(
    input.insuredNumber,
    VALIDATION_LIMITS.INSURED_NUMBER_MAX
  );
  const ipKey = normalizeIpKey(cleanInsuredNumber);

  const cleanAccount = sanitizeStr(
    input.accountNumber,
    VALIDATION_LIMITS.ACCOUNT_MAX
  );
  const cleanBankName = sanitizeStr(
    input.bankName,
    VALIDATION_LIMITS.BANK_NAME_MAX
  );
  const cleanBranchName = sanitizeStr(
    input.branchName,
    VALIDATION_LIMITS.BRANCH_NAME_MAX
  );
  const cleanIfsc = sanitizeStr(input.ifscCode, VALIDATION_LIMITS.IFSC_MAX)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  const cleanMicr = sanitizeStr(
    input.micrCode || '',
    VALIDATION_LIMITS.MICR_MAX
  ).replace(/\D/g, '');
  const cleanAccountHolderName = sanitizeStr(
    (input.accountHolderName || '').replace(/[^A-Za-z0-9 .,&'()/-]/g, ''),
    VALIDATION_LIMITS.ACCOUNT_HOLDER_MAX
  ).toUpperCase();

  // If complete bank details were entered during intake, save them to IpBankAccounts
  if (
    cleanAccount.length >= VALIDATION_LIMITS.ACCOUNT_MIN &&
    cleanBankName.length >= VALIDATION_LIMITS.BANK_NAME_MIN &&
    cleanBranchName.length >= VALIDATION_LIMITS.BRANCH_NAME_MIN &&
    cleanIfsc.length >= VALIDATION_LIMITS.IFSC_MIN
  ) {
    await upsertIpBankAccount(
      {
        insuredNumber: cleanInsuredNumber,
        insuredName: input.insuredFullName,
        mobileNumber: input.mobileNumber,
        accountNumber: cleanAccount,
        bankName: cleanBankName,
        branchName: cleanBranchName,
        ifscCode: cleanIfsc,
        micrCode: cleanMicr,
        accountHolderName: cleanAccountHolderName,
      },
      actor
    );
  }

  const claimRef = doc(collection(db, 'claims'));
  const claimId = claimRef.id;

  const allowedAttachments = input.attachmentsChecklist
    .filter((item) => (ATTACHMENT_OPTIONS as readonly string[]).includes(item))
    .slice(0, 6);

  const validItems = input.lineItems
    .filter((li) => li.medicationName.trim().length > 0)
    .slice(0, 100);

  const computedLineSum = validItems.reduce(
    (sum, li) =>
      sum +
      clampNum(li.quantity, 1, 10000) * clampNum(li.unitPrice, 0, 1000000),
    0
  );
  const claimedAmount =
    input.claimedAmount > 0
      ? clampNum(input.claimedAmount)
      : clampNum(computedLineSum);

  const cleanRelation = sanitizePatientRelations(input.patientRelation);
  const cleanBillType: BillType = (
    BILL_TYPE_OPTIONS as readonly string[]
  ).includes(input.billType)
    ? input.billType
    : 'Medicine';

  const claimPayload = {
    serialNumber,
    serialSeq,
    financialYear,
    receivedDate,
    receivedDateIso,
    acceptedDate: formatDdMmYyyySlash(receivedDate),
    insuredFullName: sanitizeStr(
      input.insuredFullName,
      VALIDATION_LIMITS.INSURED_NAME_MAX
    ).toUpperCase(),
    insuredNumber: cleanInsuredNumber,
    ipKey,
    mobileNumber: sanitizeStr(input.mobileNumber, VALIDATION_LIMITS.MOBILE_MAX),
    billNumber: sanitizeStr(
      input.billNumber || '',
      VALIDATION_LIMITS.BILL_NUMBER_MAX
    ),
    patientRelation: cleanRelation,
    billType: cleanBillType,
    providerFacility: sanitizeStr(
      input.providerFacility || '',
      VALIDATION_LIMITS.FACILITY_MAX
    ),
    diagnosisOrNotes: sanitizeStr(
      input.diagnosisOrNotes,
      VALIDATION_LIMITS.NOTES_MAX
    ),
    attachmentsChecklist: allowedAttachments,
    accountNumber: cleanAccount,
    bankName: cleanBankName,
    branchName: cleanBranchName,
    ifscCode: cleanIfsc,
    micrCode: cleanMicr,
    accountHolderName: cleanAccountHolderName,
    claimedAmount,
    approvedAmount: 0,
    disallowedAmount: 0,
    currency: 'INR',
    lineItemCount: validItems.length,
    status: 'received' as ClaimStatus,
    receivedByUid: actor.uid,
    receivedByUsername: actor.username,
    receivedByName: actor.displayName,
    pharmacistUid: '',
    pharmacistUsername: '',
    pharmacistName: '',
    pharmacistLicense: '',
    pharmacistStatement: '',
    formularyCompliance: 'pending' as FormularyCompliance,
    recommendation: 'pending' as PharmacistRecommendation,
    isCertified: false,
    certifiedAtIso: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(claimRef, claimPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `claims/${claimId}`);
  }

  try {
    const batch = writeBatch(db);
    for (const item of validItems) {
      const itemRef = doc(collection(db, 'claims', claimId, 'lineItems'));
      const qty = clampNum(item.quantity, 1, 10000);
      const price = clampNum(item.unitPrice, 0, 1000000);
      const lineTotal = clampNum(qty * price);
      batch.set(itemRef, {
        claimId,
        medicationName: sanitizeStr(
          item.medicationName,
          VALIDATION_LIMITS.MEDICATION_MAX
        ),
        dosageForm: sanitizeStr(item.dosageForm, VALIDATION_LIMITS.DOSAGE_MAX),
        quantity: qty,
        unitPrice: price,
        claimedLineTotal: lineTotal,
        approvedLineTotal: 0,
        coverageStatus: 'pending' as LineCoverageStatus,
        pharmacistNote: '',
        createdByUid: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const logRef = doc(collection(db, 'claims', claimId, 'auditLogs'));
    batch.set(logRef, {
      claimId,
      action: 'bill_received' as AuditAction,
      actorUid: actor.uid,
      actorUsername: actor.username,
      actorName: actor.displayName,
      summary: sanitizeStr(
        `Received S.No ${serialNumber} on ${receivedDate} · IP ${cleanInsuredNumber} (${cleanRelation}) · ${cleanBillType} · Rs. ${claimedAmount.toFixed(2)}`,
        VALIDATION_LIMITS.SUMMARY_MAX
      ),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `claims/${claimId}/lineItems`
    );
  }

  return claimId;
}

export interface BatchClaimEntry {
  patientRelation: string;
  billType: BillType;
  claimedAmount: number;
  grievanceFormJson?: string;
  diagnosisOrNotes?: string;
  autoObjectionReason?: string;
}

export interface CreatedClaimReceipt {
  id: string;
  serialNumber: string;
  receivedDate: string;
  insuredFullName: string;
  insuredNumber: string;
  mobileNumber: string;
  patientRelation: string;
  billType: BillType;
  claimedAmount: number;
  receivedByUsername: string;
  receivedByName: string;
}

export interface BatchClaimInput {
  insuredFullName: string;
  insuredNumber: string;
  mobileNumber: string;
  accountNumber: string;
  bankName: string;
  branchName: string;
  ifscCode: string;
  micrCode?: string;
  accountHolderName?: string;
  sentToCasework?: boolean;
  assignedCasework?: Pick<StaffPublic, 'uid' | 'username' | 'displayName'> | null;
  bills: BatchClaimEntry[];
}

function assertValidClaimCreatePayload(
  claimId: string,
  data: Record<string, unknown>
): void {
  const fail = (field: string): never => {
    throw new Error(`Invalid claim field "${field}" before saving.`);
  };
  if (!VALIDATION_LIMITS.ID_REGEX.test(claimId) || claimId.length > 128) {
    fail('claimId');
  }
  if (
    typeof data.serialNumber !== 'string' ||
    !(
      /^[0-9]{1,5}\/[0-9]{4}-[0-9]{4}$/.test(data.serialNumber) ||
      /^[0-9]{2,5}[0-9]{4}[0-9]{2}$/.test(data.serialNumber)
    )
  ) {
    fail('serialNumber');
  }
  if (
    typeof data.serialSeq !== 'number' ||
    !Number.isInteger(data.serialSeq) ||
    data.serialSeq < 1 ||
    data.serialSeq > 99999
  ) {
    fail('serialSeq');
  }
  if (
    typeof data.financialYear !== 'string' ||
    !/^[0-9]{4}-[0-9]{4}$/.test(data.financialYear)
  ) {
    fail('financialYear');
  }
  if (
    typeof data.receivedDate !== 'string' ||
    !/^[0-9]{2}-[0-9]{2}-[0-9]{4}$/.test(data.receivedDate)
  ) {
    fail('receivedDate');
  }
  if (
    typeof data.receivedDateIso !== 'string' ||
    !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(data.receivedDateIso)
  ) {
    fail('receivedDateIso');
  }
  if (
    typeof data.insuredFullName !== 'string' ||
    data.insuredFullName.length < 2 ||
    data.insuredFullName.length > 120
  ) {
    fail('insuredFullName');
  }
  if (
    typeof data.insuredNumber !== 'string' ||
    data.insuredNumber.length < 1 ||
    data.insuredNumber.length > 60
  ) {
    fail('insuredNumber');
  }
  if (
    typeof data.ipKey !== 'string' ||
    !VALIDATION_LIMITS.ID_REGEX.test(data.ipKey) ||
    data.ipKey.length > 60
  ) {
    fail('ipKey');
  }
  if (
    typeof data.receivedByUid !== 'string' ||
    !VALIDATION_LIMITS.ID_REGEX.test(data.receivedByUid)
  ) {
    fail('receivedByUid');
  }
  if (
    typeof data.receivedByUsername !== 'string' ||
    data.receivedByUsername.length < 2 ||
    data.receivedByUsername.length > 40
  ) {
    fail('receivedByUsername');
  }
  if (
    typeof data.receivedByName !== 'string' ||
    data.receivedByName.length < 2 ||
    data.receivedByName.length > 100
  ) {
    fail('receivedByName');
  }
  if (
    typeof data.claimedAmount !== 'number' ||
    !Number.isFinite(data.claimedAmount) ||
    data.claimedAmount < 0 ||
    data.claimedAmount > 10000000
  ) {
    fail('claimedAmount');
  }
  if (
    typeof data.micrCode === 'string' &&
    (data.micrCode.length > 15 || !/^[0-9]*$/.test(data.micrCode))
  ) {
    fail('micrCode');
  }
  if (
    typeof data.accountHolderName === 'string' &&
    (data.accountHolderName.length > VALIDATION_LIMITS.ACCOUNT_HOLDER_MAX ||
      !VALIDATION_LIMITS.ENGLISH_BANK_TEXT_REGEX.test(data.accountHolderName))
  ) {
    fail('accountHolderName');
  }
  if (
    typeof data.sentToCaseworkAtIso === 'string' &&
    data.sentToCaseworkAtIso.length > 40
  ) {
    fail('sentToCaseworkAtIso');
  }
  if (
    typeof data.grievanceFormJson === 'string' &&
    data.grievanceFormJson.length > GRIEVANCE_FORM_JSON_MAX
  ) {
    fail('grievanceFormJson');
  }
}

export async function createBatchReimbursementClaims(
  input: BatchClaimInput,
  actor: StaffPublic,
  existingClaims: ReimbursementClaim[]
): Promise<CreatedClaimReceipt[]> {
  const validBills = input.bills
    .filter((b) => clampNum(b.claimedAmount) > 0)
    .slice(0, 20);
  if (validBills.length === 0) {
    throw new Error('Please enter at least one bill with Claim Amount > 0.');
  }

  const now = new Date();
  const fy = getFinancialYear(now);
  let maxSerialSeq = computeNextSerial(existingClaims, fy).serialSeq - 1;
  if (auth.currentUser) {
    let counterExists = false;
    try {
      const existingCounterSeq = await getCounterLastSeq('claims', fy);
      if (existingCounterSeq !== null) {
        counterExists = true;
        if (existingCounterSeq > maxSerialSeq) {
          maxSerialSeq = existingCounterSeq;
        }
      }
    } catch {
      // Proceed to fallback scan
    }

    if (!counterExists) {
      try {
        const canListAll =
          isBootstrappedAdmin(auth.currentUser.email) ||
          actor.roles?.some((r) =>
            ['admin', 'pharmacist', 'verifier', 'casework', 'mis_report', 'payment'].includes(
              String(r)
            )
          ) ||
          ['admin', 'pharmacist', 'verifier', 'casework', 'mis_report', 'payment'].includes(
            String(actor.role)
          );
        const q = canListAll
          ? query(collection(db, 'claims'), where('financialYear', '==', fy))
          : query(
              collection(db, 'claims'),
              where('receivedByUid', '==', auth.currentUser.uid)
            );
        const freshSnap = await getDocs(q);
        freshSnap.forEach((d) => {
          const data = d.data();
          if (
            data.financialYear === fy &&
            typeof data.serialSeq === 'number' &&
            Number.isFinite(data.serialSeq) &&
            data.serialSeq > maxSerialSeq
          ) {
            maxSerialSeq = data.serialSeq;
          }
        });
      } catch {
        // Fallback to cached existingClaims if offline or restricted
      }
    }
  }
  let firstSerialSeq = Math.max(1, Math.min(99999, Math.floor(maxSerialSeq) + 1));
  if (auth.currentUser) {
    try {
      const allocated = await allocateNextSequence({
        kind: 'claims',
        fy,
        count: validBills.length,
        seedMinLastSeq: maxSerialSeq,
        uid: auth.currentUser.uid,
      });
      firstSerialSeq = allocated.firstSeq;
    } catch {
      // Fallback to computed maxSerialSeq + 1 if offline or counter unavailable
    }
  }
  const receivedDate = formatDdMmYyyy(now);
  const receivedDateIso = formatIsoDate(now);

  const cleanInsuredNumber = sanitizeStr(
    input.insuredNumber,
    VALIDATION_LIMITS.INSURED_NUMBER_MAX
  );
  const cleanInsuredName = sanitizeStr(
    input.insuredFullName,
    VALIDATION_LIMITS.INSURED_NAME_MAX
  ).toUpperCase();
  const cleanMobile = sanitizeStr(
    input.mobileNumber,
    VALIDATION_LIMITS.MOBILE_MAX
  );
  const ipKey = normalizeIpKey(cleanInsuredNumber);

  const cleanAccount = sanitizeStr(
    input.accountNumber,
    VALIDATION_LIMITS.ACCOUNT_MAX
  );
  const cleanBankName = sanitizeStr(
    input.bankName,
    VALIDATION_LIMITS.BANK_NAME_MAX
  ).toUpperCase();
  const cleanBranchName = sanitizeStr(
    input.branchName,
    VALIDATION_LIMITS.BRANCH_NAME_MAX
  ).toUpperCase();
  const cleanIfsc = sanitizeStr(input.ifscCode, VALIDATION_LIMITS.IFSC_MAX)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  const cleanMicr = sanitizeStr(
    input.micrCode || '',
    VALIDATION_LIMITS.MICR_MAX
  ).replace(/\D/g, '');
  const cleanAccountHolderName = sanitizeStr(
    (input.accountHolderName || '').replace(/[^A-Za-z0-9 .,&'()/-]/g, ''),
    VALIDATION_LIMITS.ACCOUNT_HOLDER_MAX
  ).toUpperCase();

  if (
    cleanAccount.length >= VALIDATION_LIMITS.ACCOUNT_MIN &&
    cleanBankName.length >= VALIDATION_LIMITS.BANK_NAME_MIN &&
    cleanBranchName.length >= VALIDATION_LIMITS.BRANCH_NAME_MIN &&
    cleanIfsc.length >= VALIDATION_LIMITS.IFSC_MIN
  ) {
    await upsertIpBankAccount(
      {
        insuredNumber: cleanInsuredNumber,
        insuredName: cleanInsuredName,
        mobileNumber: cleanMobile,
        accountNumber: cleanAccount,
        bankName: cleanBankName,
        branchName: cleanBranchName,
        ifscCode: cleanIfsc,
        micrCode: cleanMicr,
        accountHolderName: cleanAccountHolderName,
      },
      actor
    );
  }

  const claimsBatch = writeBatch(db);
  const createdReceipts: CreatedClaimReceipt[] = [];

  if (!auth.currentUser) {
    throw new Error('Please sign in again before saving reimbursement bills.');
  }
  const actorUid = auth.currentUser.uid;
  const safeReceivedByUsername =
    sanitizeStr(actor.username || '', VALIDATION_LIMITS.USERNAME_MAX).length >= 2
      ? sanitizeStr(actor.username, VALIDATION_LIMITS.USERNAME_MAX)
      : 'staff';
  const safeReceivedByName =
    sanitizeStr(actor.displayName || '', VALIDATION_LIMITS.DISPLAY_NAME_MAX)
      .length >= 2
      ? sanitizeStr(actor.displayName, VALIDATION_LIMITS.DISPLAY_NAME_MAX)
      : 'Office Staff';

  validBills.forEach((bill, index) => {
    const seq = Math.max(1, Math.min(99999, firstSerialSeq + index));
    const serialNumber = formatOfficialSerialNumber(seq, fy);
    const cleanRelation = sanitizePatientRelations(bill.patientRelation);
    const cleanBillType: BillType = (
      BILL_TYPE_OPTIONS as readonly string[]
    ).includes(bill.billType)
      ? bill.billType
      : 'Medicine';
    const claimedAmount = clampNum(bill.claimedAmount);

    const claimRef = doc(collection(db, 'claims'));
    const sentToCasework = Boolean(input.sentToCasework || input.assignedCasework);
    const sentAtIso = sentToCasework ? new Date().toISOString().slice(0, 40) : '';

    const claimDocData: Record<string, unknown> = {
      serialNumber,
      serialSeq: seq,
      financialYear: fy,
      receivedDate,
      receivedDateIso,
      acceptedDate: formatDdMmYyyySlash(receivedDate),
      insuredFullName: cleanInsuredName,
      insuredNumber: cleanInsuredNumber,
      ipKey,
      mobileNumber: cleanMobile,
      billNumber: '',
      patientRelation: cleanRelation,
      billType: cleanBillType,
      providerFacility: '',
      diagnosisOrNotes: sanitizeStr(
        bill.diagnosisOrNotes || '',
        VALIDATION_LIMITS.NOTES_MAX
      ),
      attachmentsChecklist: [],
      accountNumber: cleanAccount,
      bankName: cleanBankName,
      branchName: cleanBranchName,
      ifscCode: cleanIfsc,
      micrCode: cleanMicr,
      accountHolderName: cleanAccountHolderName,
      claimedAmount,
      approvedAmount: 0,
      disallowedAmount: 0,
      currency: 'INR',
      lineItemCount: 0,
      status: 'received' as ClaimStatus,
      receivedByUid: actorUid,
      receivedByUsername: safeReceivedByUsername,
      receivedByName: safeReceivedByName,
      pharmacistUid: '',
      pharmacistUsername: '',
      pharmacistName: '',
      pharmacistLicense: '',
      pharmacistStatement: '',
      formularyCompliance: 'pending' as FormularyCompliance,
      recommendation: 'pending' as PharmacistRecommendation,
      isCertified: false,
      certifiedAtIso: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const autoObjection = sanitizeStr(
      bill.autoObjectionReason || '',
      VALIDATION_LIMITS.OBJECTION_REASON_MAX
    );
    const hasAutoObjection = autoObjection.length >= 2;

    if (hasAutoObjection) {
      claimDocData.isObjected = true;
      claimDocData.objectionReason = autoObjection;
      claimDocData.objectionRaisedAtIso = new Date().toISOString().slice(0, 40);
      claimDocData.objectionRaisedByUid = actorUid;
      claimDocData.objectionRaisedByUsername = safeReceivedByUsername;
      claimDocData.objectionRaisedByName = safeReceivedByName;
      claimDocData.sentToCasework = false;
    } else if (sentToCasework) {
      claimDocData.sentToCasework = true;
      claimDocData.sentToCaseworkAtIso = sentAtIso;
      if (
        input.assignedCasework &&
        VALIDATION_LIMITS.ID_REGEX.test(input.assignedCasework.uid)
      ) {
        claimDocData.assignedCaseworkUid = input.assignedCasework.uid;
        claimDocData.assignedCaseworkUsername = sanitizeStr(
          input.assignedCasework.username || '',
          VALIDATION_LIMITS.USERNAME_MAX
        );
        claimDocData.assignedCaseworkName = sanitizeStr(
          input.assignedCasework.displayName || '',
          VALIDATION_LIMITS.DISPLAY_NAME_MAX
        );
      }
    }

    if (
      cleanBillType === 'Grievance Cell Bill' &&
      typeof bill.grievanceFormJson === 'string' &&
      bill.grievanceFormJson.trim().length > 0 &&
      bill.grievanceFormJson.length <= GRIEVANCE_FORM_JSON_MAX
    ) {
      claimDocData.grievanceFormJson = bill.grievanceFormJson;
    }

    assertValidClaimCreatePayload(claimRef.id, claimDocData);
    claimsBatch.set(claimRef, claimDocData);

    createdReceipts.push({
      id: claimRef.id,
      serialNumber,
      receivedDate,
      insuredFullName: cleanInsuredName,
      insuredNumber: cleanInsuredNumber,
      mobileNumber: cleanMobile,
      patientRelation: cleanRelation,
      billType: cleanBillType,
      claimedAmount,
      receivedByUsername: safeReceivedByUsername,
      receivedByName: safeReceivedByName,
    });
  });

  try {
    await claimsBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'claims');
  }

  try {
    const logsBatch = writeBatch(db);
    for (const r of createdReceipts) {
      const logRef = doc(collection(db, 'claims', r.id, 'auditLogs'));
      logsBatch.set(logRef, {
        claimId: r.id,
        action: 'bill_received' as AuditAction,
        actorUid,
        actorUsername: safeReceivedByUsername,
        actorName: safeReceivedByName,
        summary: sanitizeStr(
          `Received S.No ${r.serialNumber} on ${r.receivedDate} · IP ${r.insuredNumber} (${r.patientRelation}) · ${r.billType} · Rs. ${r.claimedAmount.toFixed(2)}${
            input.assignedCasework
              ? ` · Sent to Pharmacist Case Work (@${input.assignedCasework.username})`
              : input.sentToCasework
                ? ' · Sent to Pharmacist Case Work Queue'
                : ''
          }`,
          VALIDATION_LIMITS.SUMMARY_MAX
        ),
        createdAt: serverTimestamp(),
      });
    }
    await logsBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'claims/auditLogs');
  }

  void Promise.allSettled(
    createdReceipts.flatMap((r) => [
      syncIpClaimCheck({
        id: r.id,
        ipKey,
        insuredNumber: r.insuredNumber,
        serialNumber: r.serialNumber,
        receivedDate: r.receivedDate,
        receivedDateIso,
        billType: r.billType,
        patientRelation: r.patientRelation,
        claimedAmount: r.claimedAmount,
        status: 'received',
        isObjected: Boolean(
          validBills.find((b) => b.claimedAmount === r.claimedAmount)?.autoObjectionReason
        ),
        financialYear: fy,
        receivedByUid: actorUid,
      }),
      syncPublicBillStatusForClaim(
        {
          id: r.id,
          serialNumber: r.serialNumber,
          receivedDate: r.receivedDate,
          insuredFullName: r.insuredFullName,
          insuredNumber: r.insuredNumber,
          mobileNumber: r.mobileNumber || input.mobileNumber || '',
          billType: r.billType,
          patientRelation: r.patientRelation,
          status: 'received',
          isObjected: false,
          objectionReason: '',
          sentToCasework: Boolean(input.sentToCasework || input.assignedCasework),
          sentToVerify: false,
          sentToDcBill: false,
          sentToStatement: false,
          forwardedToPayment: false,
          claimedAmount: r.claimedAmount,
          approvedAmount: 0,
          accountNumber: input.accountNumber || '',
          certifiedAtIso: '',
          forwardedToPaymentAtIso: '',
        },
        actorUid
      ),
    ])
  );

  return createdReceipts;
}

export async function fetchClaimDetail(claimId: string): Promise<{
  claim: ReimbursementClaim | null;
  lineItems: ClaimLineItem[];
}> {
  try {
    const claimSnap = await getDoc(doc(db, 'claims', claimId));
    if (!claimSnap.exists()) {
      return { claim: null, lineItems: [] };
    }
    const claim = {
      id: claimSnap.id,
      ...claimSnap.data(),
    } as ReimbursementClaim;

    const itemsSnap = await getDocs(
      query(
        collection(db, 'claims', claimId, 'lineItems'),
        orderBy('createdAt', 'asc'),
        limit(200)
      )
    );
    const lineItems = itemsSnap.docs.map(
      (d) => ({ id: d.id, ...d.data() }) as ClaimLineItem
    );

    return { claim, lineItems };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `claims/${claimId}`);
  }
}

export async function savePharmacistStatement(params: {
  claim: ReimbursementClaim;
  actor: StaffPublic;
  pharmacistStatement: string;
  formularyCompliance: FormularyCompliance;
  recommendation: PharmacistRecommendation;
  approvedAmount: number;
  status: ClaimStatus;
  isCertified: boolean;
  lineItemUpdates: Array<{
    id: string;
    approvedLineTotal: number;
    coverageStatus: LineCoverageStatus;
    pharmacistNote: string;
  }>;
  auditAction: AuditAction;
  auditSummary: string;
}): Promise<void> {
  const claimId = params.claim.id;
  const safeActor = getSafeActor(params.actor);
  const approved = clampNum(params.approvedAmount, 0, params.claim.claimedAmount);
  const disallowed = clampNum(
    Math.max(0, params.claim.claimedAmount - approved)
  );
  const nowIso = new Date().toISOString();
  const certifiedAtIso = params.isCertified
    ? sanitizeStr(params.claim.certifiedAtIso || nowIso, 40)
    : '';
  const settledAtIso =
    params.status === 'settled'
      ? sanitizeStr(params.claim.settledAtIso || nowIso, 40)
      : undefined;
  const rejectedAtIso =
    params.status === 'rejected'
      ? sanitizeStr(params.claim.rejectedAtIso || nowIso, 40)
      : undefined;
  const safeLineCount = Math.max(
    0,
    Math.min(200, Math.floor(params.claim.lineItemCount || 0))
  );

  try {
    const batch = writeBatch(db);
    const updatePayload: Record<string, unknown> = {
      status: params.status,
      approvedAmount: approved,
      disallowedAmount: disallowed,
      lineItemCount: safeLineCount,
      pharmacistUid: safeActor.uid,
      pharmacistUsername: safeActor.username,
      pharmacistName: safeActor.displayName,
      pharmacistLicense: safeActor.licenseNumber,
      pharmacistStatement: sanitizeStr(
        params.pharmacistStatement,
        VALIDATION_LIMITS.STATEMENT_MAX
      ),
      formularyCompliance: params.formularyCompliance,
      recommendation: params.recommendation,
      isCertified: params.isCertified,
      certifiedAtIso,
      updatedAt: serverTimestamp(),
    };
    if (settledAtIso) updatePayload.settledAtIso = settledAtIso;
    if (rejectedAtIso) updatePayload.rejectedAtIso = rejectedAtIso;
    batch.update(doc(db, 'claims', claimId), updatePayload);

    for (const item of params.lineItemUpdates) {
      batch.update(doc(db, 'claims', claimId, 'lineItems', item.id), {
        approvedLineTotal: clampNum(item.approvedLineTotal),
        coverageStatus: item.coverageStatus,
        pharmacistNote: sanitizeStr(
          item.pharmacistNote,
          VALIDATION_LIMITS.PHARMACIST_NOTE_MAX
        ),
        updatedAt: serverTimestamp(),
      });
    }

    const logRef = doc(collection(db, 'claims', claimId, 'auditLogs'));
    batch.set(logRef, {
      claimId,
      action: params.auditAction,
      actorUid: safeActor.uid,
      actorUsername: safeActor.username,
      actorName: safeActor.displayName,
      summary: sanitizeStr(params.auditSummary, VALIDATION_LIMITS.SUMMARY_MAX),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    void syncPublicBillStatusForClaim(
      {
        ...params.claim,
        status: params.status,
        approvedAmount: approved,
        pharmacistStatement: params.pharmacistStatement,
        certifiedAtIso,
      },
      safeActor.uid
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `claims/${claimId}`);
  }
}

export async function pickupCaseForReview(params: {
  claim: ReimbursementClaim;
  actor: StaffPublic;
}): Promise<void> {
  const claimId = params.claim.id;
  const safeActor = getSafeActor(params.actor);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'claims', claimId), {
      status: 'under_review',
      pharmacistUid: safeActor.uid,
      pharmacistUsername: safeActor.username,
      pharmacistName: safeActor.displayName,
      pharmacistLicense: safeActor.licenseNumber,
      updatedAt: serverTimestamp(),
    });

    const logRef = doc(collection(db, 'claims', claimId, 'auditLogs'));
    batch.set(logRef, {
      claimId,
      action: 'statement_saved',
      actorUid: safeActor.uid,
      actorUsername: safeActor.username,
      actorName: safeActor.displayName,
      summary: sanitizeStr(
        `Picked up case for pharmacist case work (@${safeActor.username})`,
        VALIDATION_LIMITS.SUMMARY_MAX
      ),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    void syncPublicBillStatusForClaim(
      { ...params.claim, status: 'under_review' },
      safeActor.uid
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `claims/${claimId}`);
  }
}

export async function sendClaimToCasework(params: {
  claim: ReimbursementClaim;
  actor: StaffPublic;
  targetCasework?: Pick<StaffPublic, 'uid' | 'username' | 'displayName'> | null;
}): Promise<void> {
  const claimId = params.claim.id;
  const wasObjected = Boolean(params.claim.isObjected);
  if (
    !wasObjected &&
    (Boolean(params.claim.sentToVerify) ||
      Boolean(params.claim.sentToDcBill) ||
      Boolean(params.claim.sentToStatement) ||
      Boolean(params.claim.forwardedToPayment) ||
      params.claim.status === 'statement_ready' ||
      params.claim.status === 'settled' ||
      params.claim.status === 'rejected')
  ) {
    throw new Error(
      'This bill has already moved forward and cannot be sent again.'
    );
  }
  const safeActor = getSafeActor(params.actor);
  const validTarget =
    params.targetCasework &&
    VALIDATION_LIMITS.ID_REGEX.test(params.targetCasework.uid)
      ? params.targetCasework
      : null;

  try {
    const batch = writeBatch(db);
    const nowIso = new Date().toISOString();
    const updatePayload: Record<string, unknown> = {
      sentToCasework: true,
      assignedCaseworkUid: validTarget ? validTarget.uid : '',
      assignedCaseworkUsername: sanitizeStr(
        validTarget?.username || '',
        VALIDATION_LIMITS.USERNAME_MAX
      ),
      assignedCaseworkName: sanitizeStr(
        validTarget?.displayName || '',
        VALIDATION_LIMITS.DISPLAY_NAME_MAX
      ),
      sentToCaseworkAtIso: nowIso,
      updatedAt: serverTimestamp(),
    };
    if (wasObjected) {
      updatePayload.isObjected = false;
      updatePayload.objectionResolvedAtIso = nowIso;
    }
    batch.update(doc(db, 'claims', claimId), updatePayload);

    const logRef = doc(collection(db, 'claims', claimId, 'auditLogs'));
    batch.set(logRef, {
      claimId,
      action: 'sent_to_casework' as AuditAction,
      actorUid: safeActor.uid,
      actorUsername: safeActor.username,
      actorName: safeActor.displayName,
      summary: sanitizeStr(
        wasObjected
          ? validTarget
            ? `Cleared objection and re-sent bill ${params.claim.serialNumber} to VERIFIER login @${validTarget.username} (${validTarget.displayName})`
            : `Cleared objection and re-sent bill ${params.claim.serialNumber} to VERIFIER queue`
          : validTarget
            ? `Sent bill ${params.claim.serialNumber} to Pharmacist Case Work login @${validTarget.username} (${validTarget.displayName})`
            : `Sent bill ${params.claim.serialNumber} to Pharmacist Case Work queue`,
        VALIDATION_LIMITS.SUMMARY_MAX
      ),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    void syncPublicBillStatusForClaim(
      {
        ...params.claim,
        sentToCasework: true,
        isObjected: wasObjected ? false : params.claim.isObjected,
        objectionReason: wasObjected ? '' : params.claim.objectionReason,
      },
      safeActor.uid
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `claims/${claimId}`);
  }
}

export async function raiseBillObjections(params: {
  claims: ReimbursementClaim[];
  reason: string;
  actor: StaffPublic;
}): Promise<{ count: number; raisedAtIso: string }> {
  const uniqueClaims = Array.from(
    new Map(params.claims.map((c) => [c.id, c])).values()
  ).filter(
    (c) =>
      c.id &&
      VALIDATION_LIMITS.ID_REGEX.test(c.id) &&
      c.status !== 'settled' &&
      c.status !== 'rejected' &&
      !c.forwardedToPayment
  );

  if (uniqueClaims.length === 0) {
    throw new Error('No eligible bills selected for objection.');
  }

  const cleanReason = sanitizeStr(
    params.reason,
    VALIDATION_LIMITS.OBJECTION_REASON_MAX
  );
  if (cleanReason.length < 2) {
    throw new Error('Please enter an objection reason (minimum 2 characters).');
  }

  const safeActor = getSafeActor(params.actor);
  const raisedAtIso = new Date().toISOString();
  const slabNote = (c: ReimbursementClaim) =>
    (Number(c.claimedAmount) || 0) > 10000 ||
    (Number(c.approvedAmount) || 0) > 10000
      ? 'Above Rs. 10,000'
      : 'Rs. 10,000 & Below';

  // Firestore writeBatch limit is 500 ops; 2 ops per claim => chunk by 200
  const CHUNK_SIZE = 200;
  try {
    for (let i = 0; i < uniqueClaims.length; i += CHUNK_SIZE) {
      const chunk = uniqueClaims.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const claim of chunk) {
        batch.update(doc(db, 'claims', claim.id), {
          status: 'received',
          isObjected: true,
          objectionReason: cleanReason,
          objectionRaisedAtIso: raisedAtIso,
          objectionRaisedByUid: safeActor.uid,
          objectionRaisedByUsername: safeActor.username,
          objectionRaisedByName: safeActor.displayName,
          sentToCasework: false,
          assignedCaseworkUid: '',
          assignedCaseworkUsername: '',
          assignedCaseworkName: '',
          sentToVerify: false,
          sentToDcBill: false,
          sentToStatement: false,
          updatedAt: serverTimestamp(),
        });

        const logRef = doc(collection(db, 'claims', claim.id, 'auditLogs'));
        batch.set(logRef, {
          claimId: claim.id,
          action: 'bill_objected' as AuditAction,
          actorUid: safeActor.uid,
          actorUsername: safeActor.username,
          actorName: safeActor.displayName,
          summary: sanitizeStr(
            `Objection on bill ${claim.serialNumber} (${slabNote(claim)}): ${cleanReason}`,
            VALIDATION_LIMITS.SUMMARY_MAX
          ),
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
    void Promise.allSettled(
      uniqueClaims.map((claim) =>
        syncPublicBillStatusForClaim(
          {
            ...claim,
            status: 'received',
            isObjected: true,
            objectionReason: cleanReason,
            sentToCasework: false,
            sentToVerify: false,
            sentToDcBill: false,
            sentToStatement: false,
          },
          safeActor.uid
        )
      )
    );
    return { count: uniqueClaims.length, raisedAtIso };
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `claims/${uniqueClaims[0].id}`
    );
  }
}

export async function sendClaimsToVerify(params: {
  claims: ReimbursementClaim[];
  actor: StaffPublic;
}): Promise<{ count: number; sentAtIso: string }> {
  const uniqueClaims = Array.from(
    new Map(params.claims.map((c) => [c.id, c])).values()
  ).filter(
    (c) =>
      c.id &&
      VALIDATION_LIMITS.ID_REGEX.test(c.id) &&
      !c.sentToVerify &&
      !c.sentToDcBill &&
      !c.sentToStatement &&
      !c.forwardedToPayment &&
      !c.isObjected &&
      c.status !== 'statement_ready' &&
      c.status !== 'settled' &&
      c.status !== 'rejected'
  );

  if (uniqueClaims.length === 0) {
    return { count: 0, sentAtIso: new Date().toISOString() };
  }

  const safeActor = getSafeActor(params.actor);
  const sentAtIso = new Date().toISOString();
  const slabNote = (c: ReimbursementClaim) =>
    (Number(c.claimedAmount) || 0) > 10000
      ? 'Above Rs. 10,000'
      : 'Rs. 10,000 & Below';

  const CHUNK_SIZE = 200;
  try {
    for (let i = 0; i < uniqueClaims.length; i += CHUNK_SIZE) {
      const chunk = uniqueClaims.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const claim of chunk) {
        batch.update(doc(db, 'claims', claim.id), {
          sentToVerify: true,
          sentToVerifyAtIso: sentAtIso,
          sentToVerifyByUid: safeActor.uid,
          sentToVerifyByUsername: safeActor.username,
          updatedAt: serverTimestamp(),
        });

        const logRef = doc(collection(db, 'claims', claim.id, 'auditLogs'));
        batch.set(logRef, {
          claimId: claim.id,
          action: 'sent_to_verify' as AuditAction,
          actorUid: safeActor.uid,
          actorUsername: safeActor.username,
          actorName: safeActor.displayName,
          summary: sanitizeStr(
            `Sent bill ${claim.serialNumber} (${slabNote(claim)}) to Verify Queue (@${safeActor.username})`,
            VALIDATION_LIMITS.SUMMARY_MAX
          ),
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
    void Promise.allSettled(
      uniqueClaims.map((claim) =>
        syncPublicBillStatusForClaim(
          { ...claim, sentToVerify: true },
          safeActor.uid
        )
      )
    );
    return { count: uniqueClaims.length, sentAtIso };
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `claims/${uniqueClaims[0].id}`
    );
  }
}

export async function sendClaimsToDcBill(params: {
  claims: ReimbursementClaim[];
  actor: StaffPublic;
}): Promise<{ count: number; sentAtIso: string }> {
  const uniqueClaims = Array.from(
    new Map(params.claims.map((c) => [c.id, c])).values()
  ).filter(
    (c) =>
      c.id &&
      VALIDATION_LIMITS.ID_REGEX.test(c.id) &&
      !c.sentToDcBill &&
      !c.sentToStatement &&
      !c.forwardedToPayment &&
      !c.isObjected &&
      c.status !== 'settled' &&
      c.status !== 'rejected'
  );

  if (uniqueClaims.length === 0) {
    return { count: 0, sentAtIso: new Date().toISOString() };
  }

  const safeActor = getSafeActor(params.actor);
  const sentAtIso = new Date().toISOString();
  const slabNote = (c: ReimbursementClaim) =>
    (Number(c.claimedAmount) || 0) > 10000
      ? 'Above Rs. 10,000'
      : 'Rs. 10,000 & Below';

  // Firestore writeBatch limit is 500 ops; 2 ops per claim => chunk by 200
  const CHUNK_SIZE = 200;
  try {
    for (let i = 0; i < uniqueClaims.length; i += CHUNK_SIZE) {
      const chunk = uniqueClaims.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const claim of chunk) {
        batch.update(doc(db, 'claims', claim.id), {
          sentToDcBill: true,
          sentToDcBillAtIso: sentAtIso,
          sentToDcBillByUid: safeActor.uid,
          sentToDcBillByUsername: safeActor.username,
          updatedAt: serverTimestamp(),
        });

        const logRef = doc(collection(db, 'claims', claim.id, 'auditLogs'));
        batch.set(logRef, {
          claimId: claim.id,
          action: 'sent_to_dc_bill' as AuditAction,
          actorUid: safeActor.uid,
          actorUsername: safeActor.username,
          actorName: safeActor.displayName,
          summary: sanitizeStr(
            `Sent bill ${claim.serialNumber} (${slabNote(claim)}) to DC Bill section (@${safeActor.username})`,
            VALIDATION_LIMITS.SUMMARY_MAX
          ),
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
    void Promise.allSettled(
      uniqueClaims.map((claim) =>
        syncPublicBillStatusForClaim(
          { ...claim, sentToDcBill: true },
          safeActor.uid
        )
      )
    );
    return { count: uniqueClaims.length, sentAtIso };
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `claims/${uniqueClaims[0].id}`
    );
  }
}

export async function sendClaimsToStatement(params: {
  claims: ReimbursementClaim[];
  actor: StaffPublic;
}): Promise<{ count: number; sentAtIso: string }> {
  const uniqueClaims = Array.from(
    new Map(params.claims.map((c) => [c.id, c])).values()
  ).filter(
    (c) =>
      c.id &&
      VALIDATION_LIMITS.ID_REGEX.test(c.id) &&
      !c.sentToStatement &&
      !c.forwardedToPayment &&
      !c.isObjected &&
      c.status !== 'settled' &&
      c.status !== 'rejected'
  );

  if (uniqueClaims.length === 0) {
    return { count: 0, sentAtIso: new Date().toISOString() };
  }

  const safeActor = getSafeActor(params.actor);
  const sentAtIso = new Date().toISOString();
  const slabNote = (c: ReimbursementClaim) =>
    (Number(c.claimedAmount) || 0) > 10000
      ? 'Above Rs. 10,000'
      : 'Rs. 10,000 & Below';

  const CHUNK_SIZE = 200;
  try {
    for (let i = 0; i < uniqueClaims.length; i += CHUNK_SIZE) {
      const chunk = uniqueClaims.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const claim of chunk) {
        batch.update(doc(db, 'claims', claim.id), {
          sentToStatement: true,
          sentToStatementAtIso: sentAtIso,
          sentToStatementByUid: safeActor.uid,
          sentToStatementByUsername: safeActor.username,
          updatedAt: serverTimestamp(),
        });

        const logRef = doc(collection(db, 'claims', claim.id, 'auditLogs'));
        batch.set(logRef, {
          claimId: claim.id,
          action: 'sent_to_statement' as AuditAction,
          actorUid: safeActor.uid,
          actorUsername: safeActor.username,
          actorName: safeActor.displayName,
          summary: sanitizeStr(
            `Sent bill ${claim.serialNumber} (${slabNote(claim)}) to Pharmacist Scrutiny Statement (@${safeActor.username})`,
            VALIDATION_LIMITS.SUMMARY_MAX
          ),
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
    void Promise.allSettled(
      uniqueClaims.map((claim) =>
        syncPublicBillStatusForClaim(
          { ...claim, sentToStatement: true },
          safeActor.uid
        )
      )
    );
    return { count: uniqueClaims.length, sentAtIso };
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `claims/${uniqueClaims[0].id}`
    );
  }
}

export async function forwardClaimsToPayment(params: {
  claims: ReimbursementClaim[];
  actor: StaffPublic;
  dcBillNumber?: string;
  sanctionByClaimId?: Record<string, number>;
}): Promise<{ count: number; forwardedAtIso: string }> {
  const uniqueClaims = Array.from(
    new Map(params.claims.map((c) => [c.id, c])).values()
  ).filter(
    (c) =>
      c.id &&
      VALIDATION_LIMITS.ID_REGEX.test(c.id) &&
      !c.forwardedToPayment &&
      c.status !== 'rejected' &&
      c.status !== 'settled'
  );

  if (uniqueClaims.length === 0) {
    return { count: 0, forwardedAtIso: new Date().toISOString() };
  }

  const safeActor = getSafeActor(params.actor);
  const forwardedAtIso = new Date().toISOString();
  const billRef = (params.dcBillNumber || '').trim();
  const slabNote = (c: ReimbursementClaim) =>
    (Number(c.claimedAmount) || 0) > 10000 ||
    (Number(c.approvedAmount) || 0) > 10000
      ? 'Above Rs. 10,000'
      : 'Rs. 10,000 & Below';

  const CHUNK_SIZE = 200;
  try {
    const sanctionedOverrides = new Map<string, number>();
    for (let i = 0; i < uniqueClaims.length; i += CHUNK_SIZE) {
      const chunk = uniqueClaims.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const claim of chunk) {
        const shouldMarkCertified =
          claim.status === 'received' || claim.status === 'under_review';
        const rawSanctioned = params.sanctionByClaimId?.[claim.id];
        const hasSanctionOverride =
          typeof rawSanctioned === 'number' &&
          Number.isFinite(rawSanctioned) &&
          rawSanctioned > 0;
        const clampedApproved = hasSanctionOverride
          ? clampNum(rawSanctioned, 0, Math.max(claim.claimedAmount || 0, rawSanctioned))
          : 0;
        const clampedDisallowed = hasSanctionOverride
          ? clampNum(Math.max(0, (claim.claimedAmount || 0) - clampedApproved))
          : 0;
        if (hasSanctionOverride) {
          sanctionedOverrides.set(claim.id, clampedApproved);
        }
        const shouldWritePharmacistFields =
          shouldMarkCertified || hasSanctionOverride;

        batch.update(doc(db, 'claims', claim.id), {
          ...(shouldWritePharmacistFields
            ? {
                status: 'statement_ready',
                pharmacistUid: safeActor.uid,
                pharmacistUsername: safeActor.username,
                pharmacistName: safeActor.displayName,
                isCertified: true,
                certifiedAtIso: claim.certifiedAtIso || forwardedAtIso,
              }
            : {}),
          ...(hasSanctionOverride
            ? {
                approvedAmount: clampedApproved,
                disallowedAmount: clampedDisallowed,
              }
            : {}),
          forwardedToPayment: true,
          forwardedToPaymentAtIso: forwardedAtIso,
          forwardedToPaymentByUid: safeActor.uid,
          forwardedToPaymentByUsername: safeActor.username,
          updatedAt: serverTimestamp(),
        });

        const logRef = doc(collection(db, 'claims', claim.id, 'auditLogs'));
        batch.set(logRef, {
          claimId: claim.id,
          action: 'forwarded_to_payment' as AuditAction,
          actorUid: safeActor.uid,
          actorUsername: safeActor.username,
          actorName: safeActor.displayName,
          summary: sanitizeStr(
            `Forwarded bill ${claim.serialNumber} (${slabNote(claim)})${billRef ? ` via DC Bill ${billRef}` : ''} to Payment (@${safeActor.username})`,
            VALIDATION_LIMITS.SUMMARY_MAX
          ),
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
    await Promise.allSettled(
      uniqueClaims.map((claim) => {
        const overrideAmt = sanctionedOverrides.get(claim.id);
        return syncPublicBillStatusForClaim(
          {
            ...claim,
            status:
              claim.status === 'received' ||
              claim.status === 'under_review' ||
              overrideAmt !== undefined
                ? 'statement_ready'
                : claim.status,
            ...(overrideAmt !== undefined ? { approvedAmount: overrideAmt } : {}),
            forwardedToPayment: true,
            forwardedToPaymentAtIso: forwardedAtIso,
          },
          safeActor.uid,
          {
            dcBillNumber: billRef || undefined,
            ...(overrideAmt !== undefined ? { sanctionedAmount: overrideAmt } : {}),
          }
        );
      })
    );
    return { count: uniqueClaims.length, forwardedAtIso };
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `claims/${uniqueClaims[0].id}`
    );
  }
}

export async function addClaimLineItem(params: {
  claim: ReimbursementClaim;
  actor: StaffPublic;
  medicationName: string;
  dosageForm: string;
  quantity: number;
  unitPrice: number;
}): Promise<void> {
  const claimId = params.claim.id;
  const safeActor = getSafeActor(params.actor);
  const qty = clampNum(params.quantity, 1, 10000);
  const price = clampNum(params.unitPrice, 0, 1000000);
  const lineTotal = clampNum(qty * price);
  const nextLineCount = Math.max(
    1,
    Math.min(200, Math.floor(params.claim.lineItemCount || 0) + 1)
  );

  try {
    const batch = writeBatch(db);
    const itemRef = doc(collection(db, 'claims', claimId, 'lineItems'));
    batch.set(itemRef, {
      claimId,
      medicationName: sanitizeStr(
        params.medicationName,
        VALIDATION_LIMITS.MEDICATION_MAX
      ),
      dosageForm: sanitizeStr(params.dosageForm, VALIDATION_LIMITS.DOSAGE_MAX),
      quantity: qty,
      unitPrice: price,
      claimedLineTotal: lineTotal,
      approvedLineTotal: 0,
      coverageStatus: 'pending' as LineCoverageStatus,
      pharmacistNote: '',
      createdByUid: safeActor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'claims', claimId), {
      lineItemCount: nextLineCount,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `claims/${claimId}/lineItems`
    );
  }
}

export async function updateClaimBillType(params: {
  claim: ReimbursementClaim;
  billType: BillType;
  actor: StaffPublic;
}): Promise<void> {
  const claimId = params.claim.id;
  const safeActor = getSafeActor(params.actor);
  const cleanBillType: BillType = (
    BILL_TYPE_OPTIONS as readonly string[]
  ).includes(params.billType)
    ? params.billType
    : 'Medicine';

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'claims', claimId), {
      billType: cleanBillType,
      updatedAt: serverTimestamp(),
    });
    const logRef = doc(collection(db, 'claims', claimId, 'auditLogs'));
    batch.set(logRef, {
      claimId,
      action: 'bill_updated' as AuditAction,
      actorUid: safeActor.uid,
      actorUsername: safeActor.username,
      actorName: safeActor.displayName,
      summary: sanitizeStr(
        `Updated Bill Type to ${cleanBillType}`,
        VALIDATION_LIMITS.SUMMARY_MAX
      ),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `claims/${claimId}`);
  }
}

export async function updateClaimGrievanceForm(params: {
  claim: ReimbursementClaim;
  grievanceFormJson: string;
  actor: StaffPublic;
}): Promise<void> {
  const claimId = params.claim.id;
  const safeActor = getSafeActor(params.actor);
  const cleanJson =
    params.grievanceFormJson.length <= GRIEVANCE_FORM_JSON_MAX
      ? params.grievanceFormJson
      : '';
  if (!cleanJson) {
    throw new Error('Grievance Cell form data exceeds allowed size limit.');
  }

  let hospitalApprovalUpdatedAtIso: string | undefined;
  try {
    const parsed = JSON.parse(cleanJson) as Record<string, unknown>;
    const approvalStatus = String(parsed?.hospitalApprovalStatus || '').trim();
    const approvalDate = String(parsed?.hospitalApprovalDate || '').trim();
    let prevStatus = '';
    let prevDate = '';
    if (params.claim.grievanceFormJson) {
      try {
        const prev = JSON.parse(params.claim.grievanceFormJson) as Record<string, unknown>;
        prevStatus = String(prev?.hospitalApprovalStatus || '').trim();
        prevDate = String(prev?.hospitalApprovalDate || '').trim();
      } catch {
        // ignore previous JSON parse error
      }
    }
    if (
      (approvalStatus === 'approved' || approvalStatus === 'objection') &&
      (!params.claim.hospitalApprovalUpdatedAtIso ||
        prevStatus !== approvalStatus ||
        prevDate !== approvalDate)
    ) {
      hospitalApprovalUpdatedAtIso = new Date().toISOString().slice(0, 40);
    }
  } catch {
    // ignore JSON parse issues — already validated string size
  }

  try {
    const batch = writeBatch(db);
    const updatePayload: Record<string, unknown> = {
      grievanceFormJson: cleanJson,
      updatedAt: serverTimestamp(),
    };
    if (hospitalApprovalUpdatedAtIso) {
      updatePayload.hospitalApprovalUpdatedAtIso = hospitalApprovalUpdatedAtIso;
    }
    batch.update(doc(db, 'claims', claimId), updatePayload);
    const logRef = doc(collection(db, 'claims', claimId, 'auditLogs'));
    batch.set(logRef, {
      claimId,
      action: 'bill_updated' as AuditAction,
      actorUid: safeActor.uid,
      actorUsername: safeActor.username,
      actorName: safeActor.displayName,
      summary: sanitizeStr(
        'Updated Grievance Cell Committee Application Form',
        VALIDATION_LIMITS.SUMMARY_MAX
      ),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `claims/${claimId}`);
  }
}

export async function syncClaimsSettlementFromDcBill(params: {
  entries: Array<{
    claim: ReimbursementClaim;
    amountSanctionedDate: string;
    bankUtrNumber: string;
    dcBillNumber?: string;
    sanctionedAmount?: number;
  }>;
  actor: StaffPublic;
}): Promise<{ syncedCount: number; settledCount: number }> {
  const safeActor = getSafeActor(params.actor);
  const nowIso = new Date().toISOString().slice(0, 40);

  const validEntries = Array.from(
    new Map(params.entries.map((e) => [e.claim.id, e])).values()
  ).filter(
    (e) =>
      e.claim.id &&
      VALIDATION_LIMITS.ID_REGEX.test(e.claim.id) &&
      e.claim.status !== 'rejected'
  );

  if (validEntries.length === 0) {
    return { syncedCount: 0, settledCount: 0 };
  }

  const normalizeSettledIso = (sanctionedDate: string, existingIso?: string) => {
    const trimmed = sanctionedDate.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return `${trimmed}T00:00:00.000Z`;
    }
    const dmy = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(trimmed);
    if (dmy) {
      return `${dmy[3]}-${dmy[2]}-${dmy[1]}T00:00:00.000Z`;
    }
    return existingIso || nowIso;
  };

  let settledCount = 0;
  const CHUNK_SIZE = 200;
  const settledForPublicSync: Array<{
    claim: ReimbursementClaim;
    dcBillNumber?: string;
    sanctionedAmount?: number;
  }> = [];

  try {
    for (let i = 0; i < validEntries.length; i += CHUNK_SIZE) {
      const chunk = validEntries.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const entry of chunk) {
        const cleanDate = sanitizeStr(entry.amountSanctionedDate, 20);
        const cleanUtr = sanitizeStr(entry.bankUtrNumber, 80).toUpperCase();
        const shouldMarkSettled =
          cleanUtr.length >= 4 || entry.claim.status === 'settled';
        const settledAtIso = shouldMarkSettled
          ? sanitizeStr(
              normalizeSettledIso(cleanDate, entry.claim.settledAtIso),
              40
            )
          : '';

        const updatePayload: Record<string, unknown> = {
          amountSanctionedDate: cleanDate,
          bankUtrNumber: cleanUtr,
          updatedAt: serverTimestamp(),
        };
        if (shouldMarkSettled) {
          updatePayload.status = 'settled';
          updatePayload.settledAtIso = settledAtIso;
          if (entry.claim.status !== 'settled') settledCount += 1;
        }
        batch.update(doc(db, 'claims', entry.claim.id), updatePayload);

        const logRef = doc(collection(db, 'claims', entry.claim.id, 'auditLogs'));
        batch.set(logRef, {
          claimId: entry.claim.id,
          action: (shouldMarkSettled ? 'claim_settled' : 'bill_updated') as AuditAction,
          actorUid: safeActor.uid,
          actorUsername: safeActor.username,
          actorName: safeActor.displayName,
          summary: sanitizeStr(
            shouldMarkSettled
              ? `Settled via DC Bill${entry.dcBillNumber ? ` ${entry.dcBillNumber}` : ''} — UTR ${cleanUtr || '—'}${cleanDate ? `, Date ${cleanDate}` : ''}`
              : `Updated settlement details${entry.dcBillNumber ? ` (DC ${entry.dcBillNumber})` : ''}${cleanDate ? ` · Date ${cleanDate}` : ''}`,
            VALIDATION_LIMITS.SUMMARY_MAX
          ),
          createdAt: serverTimestamp(),
        });

        settledForPublicSync.push({
          claim: {
            ...entry.claim,
            status: shouldMarkSettled ? 'settled' : entry.claim.status,
            amountSanctionedDate: cleanDate,
            bankUtrNumber: cleanUtr,
            ...(settledAtIso ? { settledAtIso } : {}),
          },
          dcBillNumber: entry.dcBillNumber,
          sanctionedAmount:
            typeof entry.sanctionedAmount === 'number' &&
            Number.isFinite(entry.sanctionedAmount) &&
            entry.sanctionedAmount > 0
              ? entry.sanctionedAmount
              : undefined,
        });
      }
      await batch.commit();
    }

    await Promise.allSettled(
      settledForPublicSync.map(({ claim, dcBillNumber, sanctionedAmount }) =>
        syncPublicBillStatusForClaim(claim, safeActor.uid, {
          dcBillNumber: dcBillNumber || undefined,
          sanctionedAmount,
        })
      )
    );

    return { syncedCount: validEntries.length, settledCount };
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `claims/${validEntries[0].claim.id}`
    );
  }
}

export async function updateClaimMsSanction(params: {
  claim: ReimbursementClaim;
  grievanceFormJson: string;
  summary: string;
  actor: StaffPublic;
}): Promise<void> {
  const claimId = params.claim.id;
  const safeActor = getSafeActor(params.actor);
  const cleanJson =
    params.grievanceFormJson.length <= GRIEVANCE_FORM_JSON_MAX
      ? params.grievanceFormJson
      : '';
  if (!cleanJson) {
    throw new Error('MS Sanction tracking data exceeds allowed size limit.');
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'claims', claimId), {
      grievanceFormJson: cleanJson,
      updatedAt: serverTimestamp(),
    });
    const logRef = doc(collection(db, 'claims', claimId, 'auditLogs'));
    batch.set(logRef, {
      claimId,
      action: 'bill_updated' as AuditAction,
      actorUid: safeActor.uid,
      actorUsername: safeActor.username,
      actorName: safeActor.displayName,
      summary: sanitizeStr(
        params.summary || 'Updated MS, ESI Hospital Mysore Sanction status',
        VALIDATION_LIMITS.SUMMARY_MAX
      ),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `claims/${claimId}`);
  }
}

export async function deleteReimbursementClaim(
  claimId: string
): Promise<void> {
  try {
    const claimSnap = await getDoc(doc(db, 'claims', claimId)).catch(() => null);
    const itemsSnap = await getDocs(
      query(collection(db, 'claims', claimId, 'lineItems'), limit(200))
    );
    const batch = writeBatch(db);
    for (const itemDoc of itemsSnap.docs) {
      batch.delete(itemDoc.ref);
    }
    batch.delete(doc(db, 'claims', claimId));
    await batch.commit();
    if (claimSnap?.exists()) {
      const data = claimSnap.data();
      void deleteIpClaimCheck(claimId);
      void deletePublicBillStatus(
        String(data.insuredNumber || ''),
        String(data.serialNumber || ''),
        String(data.mobileNumber || '')
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `claims/${claimId}`);
  }
}

export async function removeClaimLineItem(params: {
  claim: ReimbursementClaim;
  itemId: string;
}): Promise<void> {
  const claimId = params.claim.id;
  try {
    await deleteDoc(doc(db, 'claims', claimId, 'lineItems', params.itemId));
    await updateDoc(doc(db, 'claims', claimId), {
      lineItemCount: Math.max(
        0,
        Math.min(200, Math.floor(params.claim.lineItemCount || 0) - 1)
      ),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `claims/${claimId}/lineItems/${params.itemId}`
    );
  }
}
