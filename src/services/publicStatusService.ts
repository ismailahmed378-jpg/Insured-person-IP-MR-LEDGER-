import {
  collection,
  doc,
  DocumentData,
  getDoc,
  getDocs,
  limit,
  Query,
  query,
  QueryDocumentSnapshot,
  QuerySnapshot,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  where,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { formatDdMmYyyySlash, ReimbursementClaim } from '../types/claims';
import { PreApplicationRecord } from '../types/preApplications';
import { ManualFormVariant } from '../components/ManualApplicationFormModal';

export const PUBLIC_STATUS_BY_REF_COLLECTION = 'publicStatus';
const PRE_APPLICATIONS_COLLECTION = 'preApplications';
const PUBLIC_STATUS_DOC_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

export function isValidPublicStatusDocId(raw: string): boolean {
  return PUBLIC_STATUS_DOC_ID_RE.test(String(raw || '').trim());
}

export type PublicPortalStatus =
  | 'pending'
  | 'received'
  | 'under_verification'
  | 'forwarded'
  | 'approved'
  | 'paid'
  | 'returned'
  | 'rejected';

export const PUBLIC_STATUS_LABELS: Record<PublicPortalStatus, string> = {
  pending: 'Submitted (Awaiting Counter)',
  received: 'Received at Dispensary',
  under_verification: 'Under Verification',
  forwarded: 'Forwarded for Payment',
  approved: 'Approved / DC Bill Ready',
  paid: 'Paid / Settled',
  returned: 'Returned for Correction / Query',
  rejected: 'Rejected',
};

export interface PublicPortalStatusRecord {
  referenceNo: string;
  serialNumber: string;
  acceptedDate: string;
  maskedName: string;
  insuredNumberMasked: string;
  formVariant: ManualFormVariant;
  claimedAmount: number;
  sanctionedAmount: number | null;
  status: PublicPortalStatus;
  statusLabel: string;
  dcBillNumber: string;
  publicRemark: string;
  submittedAtIso: string;
  updatedAtIso: string;
}

function timestampToIso(raw: unknown): string {
  if (!raw) return '';
  if (typeof raw === 'object') {
    const obj = raw as { toDate?: () => Date; seconds?: number };
    if (typeof obj.toDate === 'function') {
      try {
        return obj.toDate().toISOString();
      } catch {
        // Fallback below
      }
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds)) {
      return new Date(obj.seconds * 1000).toISOString();
    }
  }
  return '';
}

/** Unauthenticated exact getDoc lookup by uppercase Reference No. (PRE-20261230-XXXXXX) or S.No FY (e.g. 01202627). */
export async function lookupPublicStatusByReference(
  rawRefNo: string
): Promise<PublicPortalStatusRecord | null> {
  const refId = normalizePublicRefId(rawRefNo);
  if (!refId || refId.length < 4) {
    throw new Error(
      'Please enter a valid Reference Number (e.g. PRE-20261230-XXXXXX) or Serial No. (e.g. 01202627).'
    );
  }
  const snap = await getDoc(doc(db, PUBLIC_STATUS_BY_REF_COLLECTION, refId));
  if (!snap.exists()) return null;
  const d = snap.data() as Record<string, unknown>;
  const rawStatus = String(d.status || 'pending') as PublicPortalStatus;
  const status: PublicPortalStatus =
    rawStatus in PUBLIC_STATUS_LABELS ? rawStatus : 'pending';
  const rawAmt = Number(d.claimedAmount || 0);
  const hasSanctioned =
    d.sanctionedAmount !== undefined &&
    d.sanctionedAmount !== null &&
    d.sanctionedAmount !== '' &&
    Number.isFinite(Number(d.sanctionedAmount));
  const rawSanctioned = hasSanctioned ? Number(d.sanctionedAmount) : null;
  const serialNumber = String(d.serialNumber || '');
  const rawRefField = d.referenceNo !== undefined ? String(d.referenceNo || '') : refId;
  return {
    referenceNo: rawRefField === '' && serialNumber ? '' : rawRefField,
    serialNumber,
    acceptedDate: String(d.acceptedDate || ''),
    maskedName: String(d.maskedName || ''),
    insuredNumberMasked: String(d.insuredNumberMasked || ''),
    formVariant: d.formVariant === 'above_1000' ? 'above_1000' : 'below_1000',
    claimedAmount: Number.isFinite(rawAmt) ? rawAmt : 0,
    sanctionedAmount:
      status === 'rejected'
        ? 0
        : rawSanctioned !== null && rawSanctioned >= 0
          ? rawSanctioned
          : null,
    status,
    statusLabel: String(d.statusLabel || PUBLIC_STATUS_LABELS[status]),
    dcBillNumber: String(d.dcBillNumber || ''),
    publicRemark: String(d.publicRemark || ''),
    submittedAtIso: timestampToIso(d.submittedAt),
    updatedAtIso: timestampToIso(d.updatedAt),
  };
}

export function normalizePublicRefId(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');
  if (!cleaned || cleaned === 'JSONIMPORT') return '';
  return cleaned.slice(0, 128);
}

/** Converts "Ramesh Kumar" -> "R*** K***" so full names are never exposed publicly. */
export function maskApplicantName(fullName: string): string {
  const parts = String(fullName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'I*** P***';
  return parts
    .slice(0, 5)
    .map((part) => {
      const first = Array.from(part)[0] || '';
      return first ? `${first.toUpperCase()}***` : '***';
    })
    .join(' ')
    .slice(0, 120);
}

/** Masks IP number showing only last 4 digits (e.g. "••••1234"). */
export function maskInsuredNumber(ipNumber: string): string {
  const digits = String(ipNumber || '').replace(/[^a-zA-Z0-9]/g, '');
  if (!digits) return '';
  if (digits.length <= 4) return '••••';
  return `••••${digits.slice(-4)}`.slice(0, 32);
}

/** Sanitizes a public-facing remark to remove phone numbers/emails and stay under 300 chars. */
export function sanitizePublicRemark(raw: string): string {
  const cleaned = String(raw || '')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted]')
    .replace(/(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/g, '[redacted]')
    .replace(/\b\d{10,14}\b/g, '[redacted]')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, 300);
}

export function mapClaimToPublicPortalStatus(
  claim: Pick<
    ReimbursementClaim,
    | 'status'
    | 'isObjected'
    | 'sentToCasework'
    | 'sentToVerify'
    | 'sentToDcBill'
    | 'sentToStatement'
    | 'forwardedToPayment'
  >
): { status: PublicPortalStatus; statusLabel: string } {
  let status: PublicPortalStatus = 'received';
  if (claim.status === 'rejected') {
    status = 'rejected';
  } else if (claim.status === 'settled') {
    status = 'paid';
  } else if (claim.isObjected) {
    status = 'returned';
  } else if (claim.forwardedToPayment) {
    status = 'forwarded';
  } else if (
    claim.status === 'statement_ready' ||
    claim.sentToDcBill ||
    claim.sentToStatement
  ) {
    status = 'approved';
  } else if (
    claim.status === 'under_review' ||
    claim.sentToCasework ||
    claim.sentToVerify
  ) {
    status = 'under_verification';
  }
  return { status, statusLabel: PUBLIC_STATUS_LABELS[status] };
}

function resolveSubmittedAt(raw: unknown): Timestamp | ReturnType<typeof serverTimestamp> {
  if (raw && typeof raw === 'object') {
    const obj = raw as { toMillis?: () => number; seconds?: number; nanoseconds?: number };
    if (typeof obj.toMillis === 'function') {
      try {
        const ms = obj.toMillis();
        if (Number.isFinite(ms) && ms > 0) return raw as Timestamp;
      } catch {
        // fallback below
      }
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds) && obj.seconds > 0) {
      return Timestamp.fromMillis(obj.seconds * 1000);
    }
  }
  return serverTimestamp();
}

export interface PublicStatusSyncOverrides {
  status?: PublicPortalStatus;
  statusLabel?: string;
  serialNumber?: string;
  acceptedDate?: string;
  dcBillNumber?: string;
  publicRemark?: string;
  claimedAmount?: number;
  sanctionedAmount?: number | null;
  formVariant?: ManualFormVariant;
}

interface PublicStatusWritePayload {
  referenceNo: string;
  serialNumber: string;
  acceptedDate: string;
  maskedName: string;
  insuredNumberMasked: string;
  formVariant: ManualFormVariant;
  claimedAmount: number;
  sanctionedAmount: number | null;
  status: PublicPortalStatus;
  statusLabel: string;
  dcBillNumber: string;
  publicRemark: string;
  submittedAt: Timestamp | ReturnType<typeof serverTimestamp>;
  updatedAt: ReturnType<typeof serverTimestamp>;
}

/**
 * Strictly parses a rupee amount into a finite JS number (0..10000000, max 2 decimals).
 * Strips currency symbols (₹, Rs., INR), commas, and spaces; returns null if empty/invalid.
 */
export function parseStrictSanctionedNumber(raw: unknown): number | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) return null;
    return Math.min(10000000, Math.round(raw * 100) / 100);
  }
  const cleaned = String(raw)
    .replace(/₹|Rs\.?|INR/gi, '')
    .replace(/,/g, '')
    .replace(/\s+/g, '')
    .trim();
  if (!cleaned) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.min(10000000, Math.round(n * 100) / 100);
}

function resolveSanctionedAmount(status: PublicPortalStatus, raw: unknown): number | null {
  if (status === 'rejected') return 0;
  if (raw === null || raw === undefined || raw === '') return null;
  const parsed = parseStrictSanctionedNumber(raw);
  if (parsed === null) return null;
  // Before sanction (pending/received/under_verification/returned), keep null unless a positive value exists
  if (parsed === 0) return null;
  return parsed;
}

/**
 * Dual-writes the exact same privacy-safe payload (with strict numeric sanctionedAmount or null) to:
 * - `publicStatus/{referenceNo}` (when linked to a PRE-... online application)
 * - `publicStatus/{serialNumber}` (when serialNumber matches valid slash-free docId regex, e.g. 01202627)
 */
async function writePublicStatusMirror(payload: PublicStatusWritePayload): Promise<boolean> {
  const docIds = new Set<string>();
  const refId = payload.referenceNo.trim();
  const snId = payload.serialNumber.trim();
  if (refId && isValidPublicStatusDocId(refId)) {
    docIds.add(refId);
  }
  if (snId && isValidPublicStatusDocId(snId)) {
    docIds.add(snId);
  }
  if (docIds.size === 0) return false;

  const safeClaimed = parseStrictSanctionedNumber(payload.claimedAmount) ?? 0;
  let safeSanctioned: number | null;
  if (payload.status === 'rejected') {
    safeSanctioned = 0;
  } else if (payload.sanctionedAmount === null || payload.sanctionedAmount === undefined) {
    safeSanctioned = null;
  } else {
    const parsedSanctioned = parseStrictSanctionedNumber(payload.sanctionedAmount);
    safeSanctioned = parsedSanctioned !== null && parsedSanctioned > 0 ? parsedSanctioned : null;
  }

  const normalizedPayload: PublicStatusWritePayload = {
    ...payload,
    claimedAmount: safeClaimed,
    sanctionedAmount: safeSanctioned,
  };

  for (const docId of docIds) {
    await setDoc(doc(db, PUBLIC_STATUS_BY_REF_COLLECTION, docId), normalizedPayload);
  }
  return true;
}

function buildDefaultClaimRemark(
  claim: Pick<ReimbursementClaim, 'serialNumber' | 'isObjected' | 'objectionReason'> &
    Partial<Pick<ReimbursementClaim, 'pharmacistStatement'>>,
  status: PublicPortalStatus,
  dcBillNumber?: string
): string {
  if (claim.isObjected) {
    return sanitizePublicRemark(
      claim.objectionReason || 'Returned for clarification / missing document'
    );
  }
  if (status === 'paid') {
    return dcBillNumber
      ? `Bill payment settled (DC Bill ${dcBillNumber}).`
      : 'Bill payment settled.';
  }
  if (status === 'forwarded') {
    return dcBillNumber
      ? `Forwarded to payment section (DC Bill ${dcBillNumber}).`
      : 'Forwarded to payment section.';
  }
  if (status === 'approved') {
    return dcBillNumber
      ? `Approved under DC Bill ${dcBillNumber}.`
      : 'Approved / DC Bill prepared.';
  }
  if (status === 'under_verification') {
    return 'Under verification at dispensary.';
  }
  if (status === 'rejected') {
    const stmt = sanitizePublicRemark(claim.pharmacistStatement || '');
    return stmt || 'Claim rejected.';
  }
  return claim.serialNumber
    ? `Received at dispensary as S.No ${claim.serialNumber}.`
    : '';
}

function sanitizeAcceptedDate(raw: unknown): string {
  const str = String(raw || '').trim();
  if (!str) return '';
  return formatDdMmYyyySlash(str).slice(0, 20);
}

/** Upserts privacy-safe publicStatus/{referenceNo} (and publicStatus/{serialNumber} if valid) from a preApplications record. */
export async function syncPublicStatusFromPreApp(
  app: Pick<
    PreApplicationRecord,
    | 'referenceNo'
    | 'insuredFullName'
    | 'insuredNumber'
    | 'formVariant'
    | 'claimedAmount'
    | 'status'
    | 'linkedSerialNumber'
    | 'staffNote'
    | 'submittedAt'
  >,
  overrides?: PublicStatusSyncOverrides
): Promise<boolean> {
  const refId = normalizePublicRefId(app.referenceNo);
  const serialNumber = String(overrides?.serialNumber ?? app.linkedSerialNumber ?? '')
    .trim()
    .slice(0, 40);
  if (!refId && !isValidPublicStatusDocId(serialNumber)) return false;

  const fallbackStatus: PublicPortalStatus =
    app.status === 'received'
      ? 'received'
      : app.status === 'rejected'
        ? String(app.staffNote || '').toLowerCase().startsWith('returned:')
          ? 'returned'
          : 'rejected'
        : 'pending';

  const finalStatus = overrides?.status ?? fallbackStatus;
  const formVariant: ManualFormVariant =
    overrides?.formVariant ?? (app.formVariant === 'above_1000' ? 'above_1000' : 'below_1000');
  const rawAmt = overrides?.claimedAmount ?? Number(app.claimedAmount || 0);
  const safeAmt =
    Number.isFinite(rawAmt) && rawAmt >= 0 && rawAmt <= 10000000 ? rawAmt : 0;
  const safeSanctioned = resolveSanctionedAmount(finalStatus, overrides?.sanctionedAmount);

  const payload: PublicStatusWritePayload = {
    referenceNo: refId,
    serialNumber,
    acceptedDate: sanitizeAcceptedDate(overrides?.acceptedDate),
    maskedName: maskApplicantName(app.insuredFullName),
    insuredNumberMasked: maskInsuredNumber(app.insuredNumber),
    formVariant,
    claimedAmount: safeAmt,
    sanctionedAmount: safeSanctioned,
    status: finalStatus,
    statusLabel: String(overrides?.statusLabel || PUBLIC_STATUS_LABELS[finalStatus]).slice(0, 80),
    dcBillNumber: String(overrides?.dcBillNumber ?? '').trim().slice(0, 40),
    publicRemark: sanitizePublicRemark(
      overrides?.publicRemark ??
        (finalStatus === 'received' && serialNumber
          ? `Received at dispensary as S.No ${serialNumber}`
          : finalStatus === 'pending'
            ? ''
            : finalStatus === 'returned'
              ? String(app.staffNote || '').replace(/^returned:\s*/i, '').trim()
              : app.staffNote || '')
    ),
    submittedAt: resolveSubmittedAt(app.submittedAt),
    updatedAt: serverTimestamp(),
  };

  return await writePublicStatusMirror(payload);
}

type SyncClaimInput = Pick<
  ReimbursementClaim,
  | 'id'
  | 'serialNumber'
  | 'insuredFullName'
  | 'insuredNumber'
  | 'claimedAmount'
  | 'status'
  | 'isObjected'
  | 'objectionReason'
  | 'sentToCasework'
  | 'sentToVerify'
  | 'sentToDcBill'
  | 'sentToStatement'
  | 'forwardedToPayment'
> &
  Partial<
    Pick<
      ReimbursementClaim,
      'receivedDate' | 'acceptedDate' | 'createdAt' | 'approvedAmount' | 'pharmacistStatement'
    >
  >;

async function readExistingDcBillNumber(docId: string): Promise<string> {
  if (!docId || !isValidPublicStatusDocId(docId)) return '';
  try {
    const existingSnap = await getDoc(doc(db, PUBLIC_STATUS_BY_REF_COLLECTION, docId));
    if (existingSnap.exists()) {
      return String(existingSnap.data().dcBillNumber || '').trim().slice(0, 40);
    }
  } catch {
    // Ignore read failure and continue syncing
  }
  return '';
}

async function readExistingAcceptedDate(docId: string): Promise<string> {
  if (!docId || !isValidPublicStatusDocId(docId)) return '';
  try {
    const existingSnap = await getDoc(doc(db, PUBLIC_STATUS_BY_REF_COLLECTION, docId));
    if (existingSnap.exists()) {
      return sanitizeAcceptedDate(existingSnap.data().acceptedDate);
    }
  } catch {
    // Ignore read failure
  }
  return '';
}

async function readExistingSanctionedAmount(docId: string): Promise<number | null> {
  if (!docId || !isValidPublicStatusDocId(docId)) return null;
  try {
    const existingSnap = await getDoc(doc(db, PUBLIC_STATUS_BY_REF_COLLECTION, docId));
    if (existingSnap.exists()) {
      const parsed = parseStrictSanctionedNumber(existingSnap.data().sanctionedAmount);
      if (parsed !== null && parsed > 0) {
        return parsed;
      }
    }
  } catch {
    // Ignore read failure
  }
  return null;
}

function extractSanctionMapFromRowsJson(rowsJson?: string): Map<string, number> {
  const out = new Map<string, number>();
  if (!rowsJson) return out;
  try {
    const parsed = JSON.parse(rowsJson) as unknown;
    const sumRow = (item: Record<string, unknown>): number => {
      const toNum = (v: unknown): number => {
        const n = parseStrictSanctionedNumber(v);
        return n !== null && n > 0 ? n : 0;
      };
      let total = toNum(item.sanctionAmount ?? item.sanctionedAmount);
      if (Array.isArray(item.extraLines)) {
        for (const ln of item.extraLines) {
          if (ln && typeof ln === 'object') {
            total += toNum((ln as Record<string, unknown>).sanctionAmount);
          }
        }
      }
      return Math.min(10000000, Math.round(total * 100) / 100);
    };
    if (Array.isArray(parsed)) {
      for (const raw of parsed) {
        if (raw && typeof raw === 'object') {
          const rec = raw as Record<string, unknown>;
          const cid = typeof rec.claimId === 'string' ? rec.claimId.trim() : '';
          if (!cid) continue;
          const total = sumRow(rec);
          if (total > 0) out.set(cid, total);
        }
      }
    } else if (parsed && typeof parsed === 'object') {
      for (const [k, raw] of Object.entries(parsed as Record<string, unknown>)) {
        if (!raw || typeof raw !== 'object') continue;
        const rec = raw as Record<string, unknown>;
        const cid =
          typeof rec.claimId === 'string' && rec.claimId.trim()
            ? rec.claimId.trim()
            : k;
        if (!cid) continue;
        const total = sumRow(rec);
        if (total > 0) out.set(cid, total);
      }
    }
  } catch {
    // Ignore malformed JSON
  }
  return out;
}

async function resolveClaimEffectiveSanctioned(params: {
  status: PublicPortalStatus;
  explicitSanctioned?: number | null;
  claimApprovedAmount?: number;
  existingDocIds: string[];
}): Promise<number | null> {
  if (params.status === 'rejected') return 0;
  if (
    params.explicitSanctioned !== undefined &&
    params.explicitSanctioned !== null &&
    Number.isFinite(Number(params.explicitSanctioned)) &&
    Number(params.explicitSanctioned) > 0
  ) {
    return resolveSanctionedAmount(params.status, params.explicitSanctioned);
  }
  const approvedNum = Number(params.claimApprovedAmount || 0);
  if (Number.isFinite(approvedNum) && approvedNum > 0) {
    return resolveSanctionedAmount(params.status, approvedNum);
  }
  if (
    params.status === 'approved' ||
    params.status === 'forwarded' ||
    params.status === 'paid'
  ) {
    for (const id of params.existingDocIds) {
      const existing = await readExistingSanctionedAmount(id);
      if (existing !== null && existing > 0) {
        return existing;
      }
    }
  }
  return resolveSanctionedAmount(params.status, params.claimApprovedAmount);
}

/**
 * Syncs a standalone (paper-submitted) ledger claim directly to `publicStatus/{serialNumber}`
 * with `referenceNo: ''` so IPs can search by S.No FY (e.g. 01202627).
 */
async function syncStandaloneClaimPublicStatus(
  claim: SyncClaimInput,
  extra?: {
    dcBillNumber?: string;
    publicRemark?: string;
    sanctionedAmount?: number | null;
  }
): Promise<boolean> {
  const serialNumber = String(claim.serialNumber || '').trim().slice(0, 40);
  if (!isValidPublicStatusDocId(serialNumber)) return false;

  const mapped = mapClaimToPublicPortalStatus(claim);
  const dcBillNumber =
    String(extra?.dcBillNumber || '').trim().slice(0, 40) ||
    (await readExistingDcBillNumber(serialNumber));
  const acceptedDate =
    sanitizeAcceptedDate(claim.acceptedDate || claim.receivedDate) ||
    (await readExistingAcceptedDate(serialNumber));
  const rawAmt = Number(claim.claimedAmount || 0);
  const safeAmt =
    Number.isFinite(rawAmt) && rawAmt >= 0 && rawAmt <= 10000000 ? rawAmt : 0;
  const safeSanctioned = await resolveClaimEffectiveSanctioned({
    status: mapped.status,
    explicitSanctioned: extra?.sanctionedAmount,
    claimApprovedAmount: claim.approvedAmount,
    existingDocIds: [serialNumber],
  });

  const payload: PublicStatusWritePayload = {
    referenceNo: '',
    serialNumber,
    acceptedDate,
    maskedName: maskApplicantName(claim.insuredFullName),
    insuredNumberMasked: maskInsuredNumber(claim.insuredNumber),
    formVariant: safeAmt > 1000 ? 'above_1000' : 'below_1000',
    claimedAmount: safeAmt,
    sanctionedAmount: safeSanctioned,
    status: mapped.status,
    statusLabel: mapped.statusLabel.slice(0, 80),
    dcBillNumber,
    publicRemark: sanitizePublicRemark(
      extra?.publicRemark ?? buildDefaultClaimRemark(claim, mapped.status, dcBillNumber)
    ),
    submittedAt: resolveSubmittedAt(claim.createdAt),
    updatedAt: serverTimestamp(),
  };

  return await writePublicStatusMirror(payload);
}

/**
 * Finds linked `preApplications` docs for a claim by `linkedClaimId`, with a fallback
 * lookup by `linkedSerialNumber` so both `publicStatus/{referenceNo}` and `publicStatus/{serialNumber}`
 * stay in sync even if `linkedClaimId` was not populated on an older record.
 */
async function findPreAppsForClaim(
  claimId: string,
  serialNumber?: string
): Promise<PreApplicationRecord[]> {
  const byId = new Map<string, PreApplicationRecord>();
  const qByClaimId = query(
    collection(db, PRE_APPLICATIONS_COLLECTION),
    where('linkedClaimId', '==', claimId),
    limit(5)
  );
  const snapById = await getDocs(qByClaimId);
  for (const d of snapById.docs) {
    byId.set(d.id, { id: d.id, ...(d.data() as Omit<PreApplicationRecord, 'id'>) });
  }
  const cleanSerial = String(serialNumber || '').trim();
  if (byId.size === 0 && cleanSerial) {
    const qBySerial = query(
      collection(db, PRE_APPLICATIONS_COLLECTION),
      where('linkedSerialNumber', '==', cleanSerial),
      limit(5)
    );
    const snapBySerial = await getDocs(qBySerial);
    for (const d of snapBySerial.docs) {
      byId.set(d.id, { id: d.id, ...(d.data() as Omit<PreApplicationRecord, 'id'>) });
    }
  }
  return Array.from(byId.values());
}

/**
 * Syncs privacy-safe `publicStatus` for a ledger claim:
 * - If linked to `preApplications`, dual-writes the exact same payload to BOTH `publicStatus/{referenceNo}` and `publicStatus/{serialNumber}`.
 * - If paper-submitted (no `preApplications` link), writes `publicStatus/{serialNumber}` with `referenceNo: ''`.
 * Non-blocking: never breaks primary claim workflow updates.
 */
export async function syncPublicStatusForLinkedClaim(
  claim: SyncClaimInput,
  extra?: {
    dcBillNumber?: string;
    publicRemark?: string;
    sanctionedAmount?: number | null;
  }
): Promise<void> {
  if (!claim.id) return;
  try {
    const linkedApps = await findPreAppsForClaim(claim.id, claim.serialNumber);

    if (linkedApps.length === 0) {
      await syncStandaloneClaimPublicStatus(claim, extra);
      return;
    }

    const mapped = mapClaimToPublicPortalStatus(claim);
    const claimAcceptedDate = sanitizeAcceptedDate(claim.acceptedDate || claim.receivedDate);

    for (const app of linkedApps) {
      const refId = normalizePublicRefId(app.referenceNo);
      const serialNumber = String(claim.serialNumber || app.linkedSerialNumber || '').trim();
      const dcBillNumber =
        String(extra?.dcBillNumber || '').trim().slice(0, 40) ||
        (await readExistingDcBillNumber(refId)) ||
        (await readExistingDcBillNumber(serialNumber));
      const acceptedDate =
        claimAcceptedDate ||
        (await readExistingAcceptedDate(refId)) ||
        (await readExistingAcceptedDate(serialNumber));
      const defaultRemark = buildDefaultClaimRemark(claim, mapped.status, dcBillNumber);
      const safeSanctioned = await resolveClaimEffectiveSanctioned({
        status: mapped.status,
        explicitSanctioned: extra?.sanctionedAmount,
        claimApprovedAmount: claim.approvedAmount,
        existingDocIds: [refId, serialNumber],
      });

      await syncPublicStatusFromPreApp(app, {
        status: mapped.status,
        statusLabel: mapped.statusLabel,
        serialNumber,
        acceptedDate,
        dcBillNumber,
        publicRemark: extra?.publicRemark ?? defaultRemark,
        claimedAmount: Number(claim.claimedAmount ?? app.claimedAmount ?? 0),
        sanctionedAmount: safeSanctioned,
        formVariant: app.formVariant,
      });
    }
  } catch {
    // Non-blocking mirror sync
  }
}

/**
 * Sequential non-blocking sync invoked when staff create or update a DC Bill.
 * Dual-writes updated dcBillNumber, sanctionedAmount (from DC Bill rowsJson), and status
 * to both `publicStatus/{referenceNo}` (if linked) and `publicStatus/{serialNumber}`.
 */
export async function syncPublicStatusDcBillForClaims(
  claimIds: string[],
  dcBillNumber: string,
  sanctionByClaimId?: Map<string, number>
): Promise<void> {
  const cleanDcNo = String(dcBillNumber || '').trim().slice(0, 40);
  if (!cleanDcNo || claimIds.length === 0) return;
  try {
    const uniqueIds = Array.from(new Set(claimIds.filter(Boolean)));
    for (const claimId of uniqueIds) {
      const claimSnap = await getDoc(doc(db, 'claims', claimId));
      const claimData = claimSnap.exists()
        ? ({ id: claimSnap.id, ...(claimSnap.data() as Omit<ReimbursementClaim, 'id'>) })
        : null;
      const linkedApps = await findPreAppsForClaim(claimId, claimData?.serialNumber);
      const explicitSanction = sanctionByClaimId?.get(claimId);

      if (linkedApps.length === 0) {
        if (claimData && isValidPublicStatusDocId(claimData.serialNumber)) {
          const mapped = mapClaimToPublicPortalStatus(claimData);
          const status: PublicPortalStatus =
            mapped.status === 'paid' ||
            mapped.status === 'forwarded' ||
            mapped.status === 'rejected' ||
            mapped.status === 'returned'
              ? mapped.status
              : 'approved';
          const rawAmt = Number(claimData.claimedAmount || 0);
          const safeAmt =
            Number.isFinite(rawAmt) && rawAmt >= 0 && rawAmt <= 10000000 ? rawAmt : 0;
          const safeSanctioned = await resolveClaimEffectiveSanctioned({
            status,
            explicitSanctioned: explicitSanction,
            claimApprovedAmount: claimData.approvedAmount,
            existingDocIds: [claimData.serialNumber.trim()],
          });
          const payload: PublicStatusWritePayload = {
            referenceNo: '',
            serialNumber: claimData.serialNumber.trim().slice(0, 40),
            acceptedDate: sanitizeAcceptedDate(claimData.acceptedDate || claimData.receivedDate),
            maskedName: maskApplicantName(claimData.insuredFullName),
            insuredNumberMasked: maskInsuredNumber(claimData.insuredNumber),
            formVariant: safeAmt > 1000 ? 'above_1000' : 'below_1000',
            claimedAmount: safeAmt,
            sanctionedAmount: safeSanctioned,
            status,
            statusLabel: PUBLIC_STATUS_LABELS[status].slice(0, 80),
            dcBillNumber: cleanDcNo,
            publicRemark: sanitizePublicRemark(
              buildDefaultClaimRemark(claimData, status, cleanDcNo)
            ),
            submittedAt: resolveSubmittedAt(claimData.createdAt),
            updatedAt: serverTimestamp(),
          };
          await writePublicStatusMirror(payload);
        }
        continue;
      }

      for (const app of linkedApps) {
        const refId = normalizePublicRefId(app.referenceNo);
        let status: PublicPortalStatus = 'approved';
        let statusLabel = PUBLIC_STATUS_LABELS.approved;
        let serialNumber = app.linkedSerialNumber || '';
        let acceptedDate = '';
        let claimedAmount = Number(app.claimedAmount || 0);
        let sanctionedAmount: number | null =
          explicitSanction !== undefined && explicitSanction > 0
            ? resolveSanctionedAmount(status, explicitSanction)
            : null;
        let publicRemark = `Approved under DC Bill ${cleanDcNo}.`;

        if (claimData) {
          const mapped = mapClaimToPublicPortalStatus(claimData);
          if (
            mapped.status === 'paid' ||
            mapped.status === 'forwarded' ||
            mapped.status === 'rejected' ||
            mapped.status === 'returned'
          ) {
            status = mapped.status;
            statusLabel = mapped.statusLabel;
            publicRemark = buildDefaultClaimRemark(claimData, mapped.status, cleanDcNo);
          }
          serialNumber = claimData.serialNumber || serialNumber;
          acceptedDate = sanitizeAcceptedDate(claimData.acceptedDate || claimData.receivedDate);
          claimedAmount = Number(claimData.claimedAmount ?? claimedAmount);
          sanctionedAmount = await resolveClaimEffectiveSanctioned({
            status,
            explicitSanctioned: explicitSanction,
            claimApprovedAmount: claimData.approvedAmount,
            existingDocIds: [refId, serialNumber],
          });
        }

        await syncPublicStatusFromPreApp(app, {
          status,
          statusLabel,
          serialNumber,
          acceptedDate,
          dcBillNumber: cleanDcNo,
          publicRemark,
          claimedAmount,
          sanctionedAmount,
        });
      }
    }
  } catch {
    // Non-blocking mirror sync
  }
}

/**
 * Ensures publicStatus/{referenceNo} (and publicStatus/{serialNumber} if valid) exists
 * and repairs stale docs (e.g. stuck on 'pending' after rejection/return/acceptance,
 * or missing sanctionedAmount) when staff view a preApplication in the inbox.
 */
export async function syncPublicStatusOnView(
  app: PreApplicationRecord
): Promise<boolean> {
  if (app.fromJsonImport) return false;
  const refId = normalizePublicRefId(app.referenceNo);
  if (!refId) return false;
  try {
    const existingSnap = await getDoc(doc(db, PUBLIC_STATUS_BY_REF_COLLECTION, refId));
    const existingData = existingSnap.exists()
      ? (existingSnap.data() as Record<string, unknown>)
      : null;

    if (app.linkedClaimId) {
      const claimSnap = await getDoc(doc(db, 'claims', app.linkedClaimId));
      if (claimSnap.exists()) {
        const claim = {
          id: claimSnap.id,
          ...(claimSnap.data() as Omit<ReimbursementClaim, 'id'>),
        };
        const mapped = mapClaimToPublicPortalStatus(claim);
        const parsedExistingSanctioned =
          existingData ? parseStrictSanctionedNumber(existingData.sanctionedAmount) : null;
        const existingSanctioned =
          parsedExistingSanctioned !== null && parsedExistingSanctioned > 0
            ? parsedExistingSanctioned
            : null;
        const claimApproved = parseStrictSanctionedNumber(claim.approvedAmount) ?? 0;
        const safeSanctioned =
          claimApproved > 0
            ? resolveSanctionedAmount(mapped.status, claimApproved)
            : existingSanctioned !== null &&
                (mapped.status === 'approved' ||
                  mapped.status === 'forwarded' ||
                  mapped.status === 'paid')
              ? existingSanctioned
              : resolveSanctionedAmount(mapped.status, claimApproved);
        const serialNumber = String(claim.serialNumber || app.linkedSerialNumber || '').trim();
        const existingDcNo =
          (existingData ? String(existingData.dcBillNumber || '').trim().slice(0, 40) : '') ||
          (await readExistingDcBillNumber(serialNumber));
        const existingIsNumeric =
          existingData !== null &&
          (existingData.sanctionedAmount === null ||
            (typeof existingData.sanctionedAmount === 'number' &&
              Number.isFinite(existingData.sanctionedAmount)));
        const isUpToDate =
          existingData !== null &&
          existingData.status === mapped.status &&
          existingIsNumeric &&
          existingData.sanctionedAmount === safeSanctioned &&
          String(existingData.serialNumber || '') === serialNumber &&
          String(existingData.referenceNo || '') === refId &&
          String(existingData.dcBillNumber || '').trim() === existingDcNo;
        if (isUpToDate) return false;

        return await syncPublicStatusFromPreApp(app, {
          status: mapped.status,
          statusLabel: mapped.statusLabel,
          serialNumber,
          acceptedDate: sanitizeAcceptedDate(claim.acceptedDate || claim.receivedDate),
          dcBillNumber: existingDcNo,
          publicRemark: buildDefaultClaimRemark(claim, mapped.status, existingDcNo),
          claimedAmount: Number(claim.claimedAmount ?? app.claimedAmount ?? 0),
          sanctionedAmount: safeSanctioned,
        });
      }
    }

    const expectedPreAppStatus: PublicPortalStatus =
      app.status === 'received'
        ? 'received'
        : app.status === 'rejected'
          ? String(app.staffNote || '').trim().toLowerCase().startsWith('returned:')
            ? 'returned'
            : 'rejected'
          : 'pending';

    // For pending pre-applications, only create if no doc exists — never overwrite accepted/processed status.
    if (expectedPreAppStatus === 'pending') {
      if (existingData !== null) return false;
      return await syncPublicStatusFromPreApp(app, {
        status: 'pending',
        statusLabel: 'Submitted (Awaiting Counter)',
        serialNumber: '',
        dcBillNumber: '',
        publicRemark: '',
        sanctionedAmount: null,
      });
    }

    const expectedSanctioned = expectedPreAppStatus === 'rejected' ? 0 : null;
    if (existingData !== null) {
      const existingStatus = String(existingData.status || 'pending');
      const needsRepair =
        existingStatus === 'pending' ||
        (expectedPreAppStatus === 'rejected' && existingStatus !== 'rejected') ||
        (expectedPreAppStatus === 'returned' && existingStatus !== 'returned') ||
        existingData.sanctionedAmount !== expectedSanctioned;
      if (!needsRepair) return false;
    }

    return await syncPublicStatusFromPreApp(app, {
      status: expectedPreAppStatus,
      sanctionedAmount: expectedSanctioned,
    });
  } catch {
    return false;
  }
}

export interface PublicStatusBackfillResult {
  synced: number;
  updatedSanctioned: number;
  missingSanctioned: number;
  skipped: number;
  failed: number;
}

async function loadDcBillLookupMaps(): Promise<{
  dcByClaimId: Map<string, string>;
  sanctionByClaimId: Map<string, number>;
}> {
  const dcByClaimId = new Map<string, string>();
  const sanctionByClaimId = new Map<string, number>();
  try {
    let dcCursor: QueryDocumentSnapshot<DocumentData> | null = null;
    for (let page = 0; page < 10; page += 1) {
      const dcQ: Query<DocumentData> = dcCursor
        ? query(collection(db, 'dcBills'), startAfter(dcCursor), limit(200))
        : query(collection(db, 'dcBills'), limit(200));
      const dcSnap: QuerySnapshot<DocumentData> = await getDocs(dcQ);
      if (dcSnap.empty) break;
      for (const d of dcSnap.docs) {
        const dcData = d.data() as {
          dcBillNumber?: string;
          includedClaimIdsJson?: string;
          rowsJson?: string;
        };
        const dcNo = String(dcData.dcBillNumber || '').trim();
        if (dcNo && dcData.includedClaimIdsJson) {
          try {
            const ids = JSON.parse(dcData.includedClaimIdsJson) as unknown;
            if (Array.isArray(ids)) {
              for (const cid of ids) {
                if (typeof cid === 'string' && cid) {
                  dcByClaimId.set(cid, dcNo);
                }
              }
            }
          } catch {
            // ignore bad json
          }
        }
        const rowSanctions = extractSanctionMapFromRowsJson(dcData.rowsJson);
        for (const [cid, amt] of rowSanctions.entries()) {
          if (amt > 0) {
            sanctionByClaimId.set(cid, amt);
            if (dcNo && !dcByClaimId.has(cid)) {
              dcByClaimId.set(cid, dcNo);
            }
          }
        }
      }
      if (dcSnap.docs.length < 200) break;
      dcCursor = dcSnap.docs[dcSnap.docs.length - 1];
    }
  } catch {
    // Staff without dcBills read access still backfill preApplications safely
  }
  return { dcByClaimId, sanctionByClaimId };
}

async function loadClaimsIndex(): Promise<{
  claimById: Map<string, ReimbursementClaim>;
  claimBySerial: Map<string, ReimbursementClaim>;
}> {
  const claimById = new Map<string, ReimbursementClaim>();
  const claimBySerial = new Map<string, ReimbursementClaim>();
  try {
    let claimCursor: QueryDocumentSnapshot<DocumentData> | null = null;
    for (let page = 0; page < 25; page += 1) {
      const claimQ: Query<DocumentData> = claimCursor
        ? query(collection(db, 'claims'), startAfter(claimCursor), limit(200))
        : query(collection(db, 'claims'), limit(200));
      const claimSnap: QuerySnapshot<DocumentData> = await getDocs(claimQ);
      if (claimSnap.empty) break;
      for (const d of claimSnap.docs) {
        const claim = {
          id: d.id,
          ...(d.data() as Omit<ReimbursementClaim, 'id'>),
        };
        claimById.set(claim.id, claim);
        const sn = String(claim.serialNumber || '').trim();
        if (sn) {
          claimBySerial.set(sn, claim);
        }
      }
      if (claimSnap.docs.length < 200) break;
      claimCursor = claimSnap.docs[claimSnap.docs.length - 1];
    }
  } catch {
    // Staff without full claims list access still complete preApplications backfill
  }
  return { claimById, claimBySerial };
}

async function runPublicStatusSync(options: {
  onlyPaidOrApproved: boolean;
}): Promise<PublicStatusBackfillResult> {
  const { dcByClaimId, sanctionByClaimId } = await loadDcBillLookupMaps();
  const { claimById, claimBySerial } = await loadClaimsIndex();

  let synced = 0;
  let updatedSanctioned = 0;
  let missingSanctioned = 0;
  let skipped = 0;
  let failed = 0;
  const syncedClaimIds = new Set<string>();
  let appCursor: QueryDocumentSnapshot<DocumentData> | null = null;

  const isTargetStatus = (mappedStatus: PublicPortalStatus, claimId: string): boolean => {
    if (!options.onlyPaidOrApproved) return true;
    return (
      mappedStatus === 'paid' ||
      mappedStatus === 'approved' ||
      mappedStatus === 'forwarded' ||
      dcByClaimId.has(claimId) ||
      sanctionByClaimId.has(claimId)
    );
  };

  // Pass 1: Backfill online preApplications (dual-writing BOTH publicStatus/{referenceNo} and publicStatus/{serialNumber})
  for (let page = 0; page < 25; page += 1) {
    const appQ: Query<DocumentData> = appCursor
      ? query(
          collection(db, PRE_APPLICATIONS_COLLECTION),
          startAfter(appCursor),
          limit(200)
        )
      : query(collection(db, PRE_APPLICATIONS_COLLECTION), limit(200));
    const snap: QuerySnapshot<DocumentData> = await getDocs(appQ);
    if (snap.empty) break;

    for (const d of snap.docs) {
      const app = { id: d.id, ...(d.data() as Omit<PreApplicationRecord, 'id'>) };
      const refId = normalizePublicRefId(app.referenceNo);
      if (!refId) {
        skipped += 1;
        continue;
      }

      try {
        const serialHint = String(app.linkedSerialNumber || '').trim();
        const claim =
          (app.linkedClaimId ? claimById.get(app.linkedClaimId) : undefined) ||
          (serialHint ? claimBySerial.get(serialHint) : undefined);

        if (claim) {
          const mapped = mapClaimToPublicPortalStatus(claim);
          if (!isTargetStatus(mapped.status, claim.id)) {
            skipped += 1;
            continue;
          }
          const dcBillNumber = dcByClaimId.get(claim.id) || '';
          const dcSanctioned = sanctionByClaimId.get(claim.id);
          const serialNumber = String(claim.serialNumber || serialHint || '').trim();
          const effectiveSanctioned = await resolveClaimEffectiveSanctioned({
            status: mapped.status,
            explicitSanctioned: dcSanctioned,
            claimApprovedAmount: claim.approvedAmount,
            existingDocIds: [refId, serialNumber],
          });
          const ok = await syncPublicStatusFromPreApp(app, {
            status: mapped.status,
            statusLabel: mapped.statusLabel,
            serialNumber,
            acceptedDate: sanitizeAcceptedDate(claim.acceptedDate || claim.receivedDate),
            dcBillNumber,
            publicRemark: buildDefaultClaimRemark(claim, mapped.status, dcBillNumber),
            claimedAmount: parseStrictSanctionedNumber(claim.claimedAmount ?? app.claimedAmount) ?? 0,
            sanctionedAmount: effectiveSanctioned,
          });
          if (ok) {
            synced += 1;
            syncedClaimIds.add(claim.id);
            if (typeof effectiveSanctioned === 'number' && effectiveSanctioned > 0) {
              updatedSanctioned += 1;
            } else if (
              mapped.status === 'paid' ||
              mapped.status === 'approved' ||
              mapped.status === 'forwarded'
            ) {
              missingSanctioned += 1;
            }
          } else {
            skipped += 1;
          }
          continue;
        }

        if (options.onlyPaidOrApproved) {
          skipped += 1;
          continue;
        }

        if (app.status === 'pending') {
          const existingSnap = await getDoc(doc(db, PUBLIC_STATUS_BY_REF_COLLECTION, refId));
          if (existingSnap.exists()) {
            skipped += 1;
            continue;
          }
          const ok = await syncPublicStatusFromPreApp(app, {
            status: 'pending',
            statusLabel: 'Submitted (Awaiting Counter)',
            serialNumber: '',
            dcBillNumber: '',
            publicRemark: '',
            sanctionedAmount: null,
          });
          if (ok) synced += 1;
          else skipped += 1;
          continue;
        }

        const isPreAppRejected =
          app.status === 'rejected' &&
          !String(app.staffNote || '').trim().toLowerCase().startsWith('returned:');
        const existingSanctioned = await readExistingSanctionedAmount(refId);
        const existingDcNo = await readExistingDcBillNumber(refId);
        const ok = await syncPublicStatusFromPreApp(app, {
          ...(existingDcNo ? { dcBillNumber: existingDcNo } : {}),
          sanctionedAmount: isPreAppRejected ? 0 : existingSanctioned,
        });
        if (ok) synced += 1;
        else skipped += 1;
      } catch {
        failed += 1;
      }
    }

    if (snap.docs.length < 200) break;
    appCursor = snap.docs[snap.docs.length - 1];
  }

  // Pass 2: Backfill paper-submitted claims keyed by slash-free S.No FY (e.g. 01202627)
  for (const claim of claimById.values()) {
    if (syncedClaimIds.has(claim.id)) continue;
    if (!isValidPublicStatusDocId(claim.serialNumber)) {
      continue;
    }
    const mapped = mapClaimToPublicPortalStatus(claim);
    if (!isTargetStatus(mapped.status, claim.id)) {
      skipped += 1;
      continue;
    }
    try {
      const dcSanctioned = sanctionByClaimId.get(claim.id);
      const effectiveSanctioned = await resolveClaimEffectiveSanctioned({
        status: mapped.status,
        explicitSanctioned: dcSanctioned,
        claimApprovedAmount: claim.approvedAmount,
        existingDocIds: [String(claim.serialNumber || '').trim()],
      });
      const ok = await syncStandaloneClaimPublicStatus(claim, {
        dcBillNumber: dcByClaimId.get(claim.id) || '',
        sanctionedAmount: effectiveSanctioned,
      });
      if (ok) {
        synced += 1;
        if (typeof effectiveSanctioned === 'number' && effectiveSanctioned > 0) {
          updatedSanctioned += 1;
        } else if (
          mapped.status === 'paid' ||
          mapped.status === 'approved' ||
          mapped.status === 'forwarded'
        ) {
          missingSanctioned += 1;
        }
      } else {
        skipped += 1;
      }
    } catch {
      failed += 1;
    }
  }

  return { synced, updatedSanctioned, missingSanctioned, skipped, failed };
}

/**
 * Staff backfill: scans ALL preApplications AND paper-submitted claims (along with DC bill numbers
 * and exact numeric sanctioned amounts from DC Bill rowsJson) and creates/refreshes privacy-safe
 * `publicStatus` records under both `{referenceNo}` and `{serialNumber}`.
 */
export async function backfillAllPublicStatus(): Promise<PublicStatusBackfillResult> {
  return runPublicStatusSync({ onlyPaidOrApproved: false });
}

/**
 * Targeted re-sync for already-paid / approved / DC-bill-included claims so existing
 * `publicStatus/{serialNumber}` and `publicStatus/{referenceNo}` documents receive their
 * exact finite numeric `sanctionedAmount` (without touching pending applications).
 */
export async function resyncPaidPublicStatus(): Promise<PublicStatusBackfillResult> {
  return runPublicStatusSync({ onlyPaidOrApproved: true });
}
