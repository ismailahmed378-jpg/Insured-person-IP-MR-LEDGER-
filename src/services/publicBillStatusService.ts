import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { ReimbursementClaim } from '../types/claims';

export type PublicBillStage =
  | 'received'
  | 'under_review'
  | 'objected'
  | 'dc_bill_ready'
  | 'payment_sent'
  | 'settled'
  | 'rejected';

export interface PublicBillStatusRecord {
  lookupId: string;
  claimId: string;
  serialNumber: string;
  receivedDate: string;
  insuredInitials: string;
  billType: string;
  patientRelation: string;
  stage: PublicBillStage;
  claimedAmount: number;
  sanctionedAmount: number;
  objectionReason: string;
  dcBillNumber: string;
  paymentDate: string;
  bankLast4: string;
  updatedAtIso: string;
  updatedByUid: string;
}

const PUBLIC_STATUS_COLLECTION = 'publicBillStatus';

export function normalizeLookupToken(raw: string): string {
  return (raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/** Deterministic 32-char lowercase hex SHA-256 digest of (IP Number + Serial Number). */
export async function computePublicStatusLookupId(
  insuredNumber: string,
  serialNumber: string
): Promise<string> {
  const ipTok = normalizeLookupToken(insuredNumber);
  const snTok = normalizeLookupToken(serialNumber);
  const combined = `esis-bill-status::${ipTok}::${snTok}`;

  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const bytes = new TextEncoder().encode(combined);
    const digest = await window.crypto.subtle.digest('SHA-256', bytes);
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return hex.slice(0, 32);
  }

  // Fallback non-cryptographic deterministic hash for environments without subtle crypto
  let h1 = 0xdeadbeef ^ combined.length;
  let h2 = 0x41c6ce57 ^ combined.length;
  for (let i = 0; i < combined.length; i++) {
    const ch = combined.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const a = (h1 >>> 0).toString(16).padStart(8, '0');
  const b = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${a}${b}${a}${b}`.slice(0, 32);
}

/** Masks full name for privacy while keeping it recognizable (e.g. "RAMESH KUMAR" -> "RA**** KU***"). */
export function maskInsuredName(fullName: string): string {
  const clean = (fullName || '').trim();
  if (!clean) return '—';
  const masked = clean
    .split(/\s+/)
    .slice(0, 4)
    .map((word) => {
      if (word.length <= 2) return `${word[0] || ''}*`;
      const keep = Math.min(2, word.length - 1);
      return `${word.slice(0, keep).toUpperCase()}${'*'.repeat(
        Math.min(4, word.length - keep)
      )}`;
    })
    .join(' ');
  return masked.slice(0, 80);
}

export function maskBankLast4(accountNumber: string): string {
  const digits = (accountNumber || '').replace(/[^0-9A-Za-z]/g, '');
  if (digits.length < 4) return '';
  return digits.slice(-4);
}

export function derivePublicBillStage(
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
): PublicBillStage {
  if (claim.status === 'settled') return 'settled';
  if (claim.status === 'rejected') return 'rejected';
  if (claim.isObjected) return 'objected';
  if (claim.forwardedToPayment || claim.status === 'statement_ready') {
    return 'payment_sent';
  }
  if (claim.sentToDcBill || claim.sentToStatement) {
    return 'dc_bill_ready';
  }
  if (
    claim.status === 'under_review' ||
    claim.sentToVerify ||
    claim.sentToCasework
  ) {
    return 'under_review';
  }
  return 'received';
}

function safeNum(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(100000000, Math.round(n * 100) / 100);
}

function buildRecordPayload(
  lookupId: string,
  claim: Pick<
    ReimbursementClaim,
    | 'id'
    | 'serialNumber'
    | 'receivedDate'
    | 'insuredFullName'
    | 'billType'
    | 'patientRelation'
    | 'status'
    | 'isObjected'
    | 'objectionReason'
    | 'sentToCasework'
    | 'sentToVerify'
    | 'sentToDcBill'
    | 'sentToStatement'
    | 'forwardedToPayment'
    | 'claimedAmount'
    | 'approvedAmount'
    | 'accountNumber'
    | 'certifiedAtIso'
    | 'forwardedToPaymentAtIso'
  >,
  actorUid: string,
  extra?: { dcBillNumber?: string; paymentDate?: string; bankLast4?: string }
) {
  const stage = derivePublicBillStage(claim);
  const sanitizedReason =
    stage === 'objected'
      ? String(claim.objectionReason || '').trim().slice(0, 400)
      : '';

  const fallbackPayDate =
    stage === 'settled'
      ? String(claim.certifiedAtIso || claim.forwardedToPaymentAtIso || '').slice(
          0,
          10
        )
      : '';

  return {
    lookupId,
    claimId: String(claim.id || '').slice(0, 128),
    serialNumber: String(claim.serialNumber || '').trim().slice(0, 40),
    receivedDate: String(claim.receivedDate || '').trim().slice(0, 20),
    insuredInitials: maskInsuredName(claim.insuredFullName || ''),
    billType: String(claim.billType || 'Medicine').trim().slice(0, 60),
    patientRelation: String(claim.patientRelation || 'Self').trim().slice(0, 40),
    stage,
    claimedAmount: safeNum(claim.claimedAmount),
    sanctionedAmount: safeNum(claim.approvedAmount),
    objectionReason: sanitizedReason,
    dcBillNumber: String(extra?.dcBillNumber || '').trim().slice(0, 60),
    paymentDate: String(extra?.paymentDate || fallbackPayDate).trim().slice(0, 20),
    bankLast4: String(extra?.bankLast4 ?? maskBankLast4(claim.accountNumber || ''))
      .trim()
      .slice(0, 8),
    updatedAtIso: new Date().toISOString().slice(0, 30),
    updatedByUid: actorUid,
    updatedAt: serverTimestamp(),
  };
}

/** Upserts a single claim's public-safe status mirror. Never throws so staff actions stay resilient. */
export async function syncPublicBillStatusForClaim(
  claim: Pick<
    ReimbursementClaim,
    | 'id'
    | 'serialNumber'
    | 'receivedDate'
    | 'insuredFullName'
    | 'insuredNumber'
    | 'billType'
    | 'patientRelation'
    | 'status'
    | 'isObjected'
    | 'objectionReason'
    | 'sentToCasework'
    | 'sentToVerify'
    | 'sentToDcBill'
    | 'sentToStatement'
    | 'forwardedToPayment'
    | 'claimedAmount'
    | 'approvedAmount'
    | 'accountNumber'
    | 'certifiedAtIso'
    | 'forwardedToPaymentAtIso'
  >,
  actorUid: string,
  extra?: { dcBillNumber?: string; paymentDate?: string; bankLast4?: string }
): Promise<void> {
  if (!claim.id || !claim.insuredNumber || !claim.serialNumber || !actorUid) {
    return;
  }
  try {
    const lookupId = await computePublicStatusLookupId(
      claim.insuredNumber,
      claim.serialNumber
    );
    const payload = buildRecordPayload(lookupId, claim, actorUid, extra);
    await setDoc(doc(db, PUBLIC_STATUS_COLLECTION, lookupId), payload);
  } catch {
    // Non-blocking mirror sync: never fail primary claim save/update
  }
}

/** Deletes a claim's public status mirror when the bill is deleted by staff. */
export async function deletePublicBillStatus(
  insuredNumber: string,
  serialNumber: string
): Promise<void> {
  if (!insuredNumber || !serialNumber) return;
  try {
    const lookupId = await computePublicStatusLookupId(
      insuredNumber,
      serialNumber
    );
    await deleteDoc(doc(db, PUBLIC_STATUS_COLLECTION, lookupId));
  } catch {
    // Non-blocking cleanup
  }
}

/** Batched manual sync so Admin/Verifier can publish all existing historical bills in 1 click. */
export async function syncAllClaimsToPublicStatus(
  claims: ReimbursementClaim[],
  actorUid: string,
  extraByClaimId?: Record<
    string,
    { dcBillNumber?: string; paymentDate?: string; bankLast4?: string }
  >
): Promise<number> {
  if (!actorUid || claims.length === 0) return 0;

  const CHUNK = 400;
  let written = 0;

  for (let i = 0; i < claims.length; i += CHUNK) {
    const slice = claims.slice(i, i + CHUNK);
    const batch = writeBatch(db);
    let batchCount = 0;
    for (const c of slice) {
      if (!c.id || !c.insuredNumber || !c.serialNumber) continue;
      const lookupId = await computePublicStatusLookupId(
        c.insuredNumber,
        c.serialNumber
      );
      const payload = buildRecordPayload(
        lookupId,
        c,
        actorUid,
        extraByClaimId?.[c.id]
      );
      batch.set(doc(db, PUBLIC_STATUS_COLLECTION, lookupId), payload);
      batchCount += 1;
    }
    if (batchCount > 0) {
      await batch.commit();
      written += batchCount;
    }
  }

  return written;
}

/** Unauthenticated 2-field exact lookup by IP Number + Receipt/Serial Number. */
export async function lookupPublicBillStatus(
  insuredNumber: string,
  serialNumber: string
): Promise<PublicBillStatusRecord | null> {
  const ipTok = normalizeLookupToken(insuredNumber);
  const snTok = normalizeLookupToken(serialNumber);
  if (ipTok.length < 3 || snTok.length < 1) {
    throw new Error(
      'Please enter both your IP Number and Receipt/Serial Number. / ದಯವಿಟ್ಟು ನಿಮ್ಮ ವಿಮಾ ಸಂಖ್ಯೆ ಮತ್ತು ಸ್ವೀಕೃತಿ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.'
    );
  }
  const lookupId = await computePublicStatusLookupId(insuredNumber, serialNumber);
  const snap = await getDoc(doc(db, PUBLIC_STATUS_COLLECTION, lookupId));
  if (!snap.exists()) return null;
  const d = snap.data();
  return {
    lookupId: String(d.lookupId || lookupId),
    claimId: String(d.claimId || ''),
    serialNumber: String(d.serialNumber || ''),
    receivedDate: String(d.receivedDate || ''),
    insuredInitials: String(d.insuredInitials || ''),
    billType: String(d.billType || 'Medicine'),
    patientRelation: String(d.patientRelation || 'Self'),
    stage: (d.stage || 'received') as PublicBillStage,
    claimedAmount: safeNum(d.claimedAmount),
    sanctionedAmount: safeNum(d.sanctionedAmount),
    objectionReason: String(d.objectionReason || ''),
    dcBillNumber: String(d.dcBillNumber || ''),
    paymentDate: String(d.paymentDate || ''),
    bankLast4: String(d.bankLast4 || ''),
    updatedAtIso: String(d.updatedAtIso || ''),
    updatedByUid: String(d.updatedByUid || ''),
  };
}
