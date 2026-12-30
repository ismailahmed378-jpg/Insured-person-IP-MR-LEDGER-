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
import { syncPublicStatusForLinkedClaim } from './publicStatusService';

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
const APP_SETTINGS_COLLECTION = 'appSettings';
const PUBLIC_STATUS_SETTING_ID = 'publicStatus';

export interface PublicStatusSettings {
  enabled: boolean;
  publicQrBaseUrl: string;
}

/**
 * Reads the admin-controlled public status settings doc (`enabled` flag + optional separate QR web URL).
 * Defaults to `{ enabled: true, publicQrBaseUrl: '' }` when the settings doc does not exist yet.
 */
export async function fetchPublicStatusSettings(): Promise<PublicStatusSettings> {
  const snap = await getDoc(
    doc(db, APP_SETTINGS_COLLECTION, PUBLIC_STATUS_SETTING_ID)
  );
  if (!snap.exists()) return { enabled: true, publicQrBaseUrl: '' };
  const data = snap.data();
  return {
    enabled: data?.enabled !== false,
    publicQrBaseUrl:
      typeof data?.publicQrBaseUrl === 'string'
        ? data.publicQrBaseUrl.trim()
        : '',
  };
}

/** Reads the admin-controlled ON/OFF switch for public bill status checks. */
export async function fetchPublicStatusEnabled(): Promise<boolean> {
  const settings = await fetchPublicStatusSettings();
  return settings.enabled;
}

/** Admin-only write toggling the public bill status lookup feature ON or OFF (preserves saved QR URL). */
export async function setPublicStatusEnabled(
  enabled: boolean,
  actor: { uid: string; username: string }
): Promise<void> {
  if (!actor.uid) {
    throw new Error('Please sign in as Administrator to change this setting.');
  }
  const current = await fetchPublicStatusSettings().catch(() => ({
    enabled: true,
    publicQrBaseUrl: '',
  }));
  const cleanUsername = String(actor.username || 'admin').trim().slice(0, 40);
  const payload: Record<string, unknown> = {
    enabled: Boolean(enabled),
    updatedByUid: actor.uid,
    updatedByUsername: cleanUsername.length >= 2 ? cleanUsername : 'admin',
    updatedAtIso: new Date().toISOString().slice(0, 30),
    updatedAt: serverTimestamp(),
  };
  if (current.publicQrBaseUrl) {
    payload.publicQrBaseUrl = current.publicQrBaseUrl.slice(0, 200);
  }
  await setDoc(doc(db, APP_SETTINGS_COLLECTION, PUBLIC_STATUS_SETTING_ID), payload);
}

/** Admin-only write setting a single office-wide separate web URL for all Acknowledgement Slip QR codes. */
export async function setPublicQrBaseUrl(
  publicQrBaseUrl: string,
  actor: { uid: string; username: string }
): Promise<void> {
  if (!actor.uid) {
    throw new Error('Please sign in as Administrator to update the office QR link.');
  }
  const current = await fetchPublicStatusSettings().catch(() => ({
    enabled: true,
    publicQrBaseUrl: '',
  }));
  const cleanUrl = String(publicQrBaseUrl || '').trim().slice(0, 200);
  if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
    throw new Error('Enter a valid https:// web address.');
  }
  const cleanUsername = String(actor.username || 'admin').trim().slice(0, 40);
  await setDoc(doc(db, APP_SETTINGS_COLLECTION, PUBLIC_STATUS_SETTING_ID), {
    enabled: current.enabled,
    publicQrBaseUrl: cleanUrl,
    updatedByUid: actor.uid,
    updatedByUsername: cleanUsername.length >= 2 ? cleanUsername : 'admin',
    updatedAtIso: new Date().toISOString().slice(0, 30),
    updatedAt: serverTimestamp(),
  });
}

export function normalizeLookupToken(raw: string): string {
  return (raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

const MAX_QR_SERIALS = 20;

/**
 * Compactly encodes 1 or more receipt serial numbers for a QR code query param.
 * - Single bill: "12/2026-2027"
 * - Multiple bills sharing the same /FY suffix: "2026-2027:12,13,14" (saves QR size)
 * - Mixed FY suffixes: "99/2025-2026,1/2026-2027"
 */
export function encodeSerialsForQr(serials: string[]): string {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const s of serials) {
    const clean = (s || '').trim();
    if (!clean) continue;
    const tok = normalizeLookupToken(clean);
    if (!tok || seen.has(tok)) continue;
    seen.add(tok);
    unique.push(clean);
    if (unique.length >= MAX_QR_SERIALS) break;
  }
  if (unique.length === 0) return '';
  if (unique.length === 1) return unique[0];

  const firstSlash = unique[0].lastIndexOf('/');
  if (firstSlash > 0 && unique[0].indexOf('/') === firstSlash) {
    const suffix = unique[0].slice(firstSlash + 1);
    const allSameSingleSlash = unique.every((s) => {
      const idx = s.lastIndexOf('/');
      return idx > 0 && s.indexOf('/') === idx && s.slice(idx + 1) === suffix;
    });
    if (allSameSingleSlash && /^[0-9]{4}-[0-9]{2,4}$/.test(suffix)) {
      const nums = unique.map((s) => s.slice(0, s.lastIndexOf('/')));
      return `${suffix}:${nums.join(',')}`;
    }
  }

  return unique.join(',');
}

/**
 * Decodes serial numbers from either:
 * - Compact FY-grouped QR syntax: "2026-2027:12,13,14" -> ["12/2026-2027", "13/2026-2027", "14/2026-2027"]
 * - Comma-separated list: "12/2026-2027, 13/2026-2027"
 * - Single serial: "12/2026-2027"
 */
export function decodeSerialsFromQr(raw: string): string[] {
  const trimmed = (raw || '').trim();
  if (!trimmed) return [];

  let candidates: string[] = [];
  const colonIdx = trimmed.indexOf(':');
  if (colonIdx > 0 && !trimmed.includes('/')) {
    const suffix = trimmed.slice(colonIdx + 1) ? trimmed.slice(0, colonIdx).trim() : '';
    const listPart = trimmed.slice(colonIdx + 1);
    if (suffix && /^[0-9]{4}-[0-9]{2,4}$/.test(suffix)) {
      candidates = listPart
        .split(',')
        .map((n) => n.trim())
        .filter(Boolean)
        .map((n) => `${n}/${suffix}`);
    } else {
      candidates = trimmed.split(',').map((s) => s.trim()).filter(Boolean);
    }
  } else {
    candidates = trimmed.split(',').map((s) => s.trim()).filter(Boolean);
  }

  const unique: string[] = [];
  const seen = new Set<string>();
  for (const c of candidates) {
    const tok = normalizeLookupToken(c);
    if (!tok || seen.has(tok)) continue;
    seen.add(tok);
    unique.push(c);
    if (unique.length >= MAX_QR_SERIALS) break;
  }
  return unique;
}

/** Extracts the last 4 digits of a mobile number, or empty string if fewer than 4 digits. */
export function extractMobileLast4(raw: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.length < 4) return '';
  return digits.slice(-4);
}

async function sha256Hex32(combined: string): Promise<string> {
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

/** Legacy 2-factor hash (IP + Serial only) — used solely to delete old un-gated mirror docs. */
async function computeLegacyLookupId(
  insuredNumber: string,
  serialNumber: string
): Promise<string> {
  const ipTok = normalizeLookupToken(insuredNumber);
  const snTok = normalizeLookupToken(serialNumber);
  return sha256Hex32(`esis-bill-status::${ipTok}::${snTok}`);
}

/**
 * Deterministic 32-char lowercase hex SHA-256 digest of:
 * (IP Number + Serial Number + Last 4 Mobile Digits).
 * Because the last 4 mobile digits are baked into the document ID hash itself,
 * NO mobile digits are stored in the public document and Firestore itself enforces the check.
 */
export async function computePublicStatusLookupId(
  insuredNumber: string,
  serialNumber: string,
  mobileLast4: string
): Promise<string> {
  const ipTok = normalizeLookupToken(insuredNumber);
  const snTok = normalizeLookupToken(serialNumber);
  const mobTok = extractMobileLast4(mobileLast4);
  return sha256Hex32(`esis-bill-status::${ipTok}::${snTok}::${mobTok}`);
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

/** Upserts a single claim's 3-factor public-safe status mirror. Never throws so staff actions stay resilient. */
export async function syncPublicBillStatusForClaim(
  claim: Pick<
    ReimbursementClaim,
    | 'id'
    | 'serialNumber'
    | 'receivedDate'
    | 'insuredFullName'
    | 'insuredNumber'
    | 'mobileNumber'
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
    // Always remove any legacy 2-factor (IP+Serial only) mirror doc so it cannot bypass mobile verification
    const legacyId = await computeLegacyLookupId(
      claim.insuredNumber,
      claim.serialNumber
    );
    await deleteDoc(doc(db, PUBLIC_STATUS_COLLECTION, legacyId)).catch(() => {});

    // Keep privacy-safe publicStatus/{referenceNo} in sync even when mobileLast4 is absent
    void syncPublicStatusForLinkedClaim(claim, {
      dcBillNumber: extra?.dcBillNumber,
    });

    const mobileLast4 = extractMobileLast4(claim.mobileNumber || '');
    if (mobileLast4.length !== 4) {
      return;
    }

    const lookupId = await computePublicStatusLookupId(
      claim.insuredNumber,
      claim.serialNumber,
      mobileLast4
    );
    const payload = buildRecordPayload(lookupId, claim, actorUid, extra);
    await setDoc(doc(db, PUBLIC_STATUS_COLLECTION, lookupId), payload);
  } catch {
    // Non-blocking mirror sync: never fail primary claim save/update
  }
}

/** Deletes a claim's public status mirror (both 3-factor and legacy 2-factor) when the bill is deleted by staff. */
export async function deletePublicBillStatus(
  insuredNumber: string,
  serialNumber: string,
  mobileNumber = ''
): Promise<void> {
  if (!insuredNumber || !serialNumber) return;
  try {
    const legacyId = await computeLegacyLookupId(insuredNumber, serialNumber);
    await deleteDoc(doc(db, PUBLIC_STATUS_COLLECTION, legacyId)).catch(() => {});

    const mobileLast4 = extractMobileLast4(mobileNumber);
    if (mobileLast4.length === 4) {
      const lookupId = await computePublicStatusLookupId(
        insuredNumber,
        serialNumber,
        mobileLast4
      );
      await deleteDoc(doc(db, PUBLIC_STATUS_COLLECTION, lookupId)).catch(() => {});
    }
  } catch {
    // Non-blocking cleanup
  }
}

/** Batched manual sync so Admin/Verifier can publish/re-index all bills with 3-factor mobile lock in 1 click. */
export async function syncAllClaimsToPublicStatus(
  claims: ReimbursementClaim[],
  actorUid: string,
  extraByClaimId?: Record<
    string,
    { dcBillNumber?: string; paymentDate?: string; bankLast4?: string }
  >
): Promise<{ synced: number; skippedNoMobile: number }> {
  if (!actorUid || claims.length === 0) {
    return { synced: 0, skippedNoMobile: 0 };
  }

  // Up to 200 claims per batch × 2 ops (delete legacy + set 3-factor) = 400 ops (< 500 Firestore limit)
  const CHUNK = 200;
  let synced = 0;
  let skippedNoMobile = 0;

  for (let i = 0; i < claims.length; i += CHUNK) {
    const slice = claims.slice(i, i + CHUNK);
    const batch = writeBatch(db);
    let batchOps = 0;
    for (const c of slice) {
      if (!c.id || !c.insuredNumber || !c.serialNumber) continue;
      const legacyId = await computeLegacyLookupId(
        c.insuredNumber,
        c.serialNumber
      );
      batch.delete(doc(db, PUBLIC_STATUS_COLLECTION, legacyId));
      batchOps += 1;

      const mobileLast4 = extractMobileLast4(c.mobileNumber || '');
      if (mobileLast4.length !== 4) {
        skippedNoMobile += 1;
        continue;
      }

      const lookupId = await computePublicStatusLookupId(
        c.insuredNumber,
        c.serialNumber,
        mobileLast4
      );
      const payload = buildRecordPayload(
        lookupId,
        c,
        actorUid,
        extraByClaimId?.[c.id]
      );
      batch.set(doc(db, PUBLIC_STATUS_COLLECTION, lookupId), payload);
      batchOps += 1;
      synced += 1;
    }
    if (batchOps > 0) {
      await batch.commit();
    }
  }

  return { synced, skippedNoMobile };
}

/** Unauthenticated 3-factor exact lookup by IP Number + Receipt/Serial Number + Last 4 Mobile Digits. */
export async function lookupPublicBillStatus(
  insuredNumber: string,
  serialNumber: string,
  mobileLast4: string
): Promise<PublicBillStatusRecord | null> {
  const ipTok = normalizeLookupToken(insuredNumber);
  const snTok = normalizeLookupToken(serialNumber);
  const mobTok = extractMobileLast4(mobileLast4);
  if (ipTok.length < 3 || snTok.length < 1) {
    throw new Error(
      'Please enter both your IP Number and Receipt/Serial Number. / ದಯವಿಟ್ಟು ನಿಮ್ಮ ವಿಮಾ ಸಂಖ್ಯೆ ಮತ್ತು ಸ್ವೀಕೃತಿ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.'
    );
  }
  if (mobTok.length !== 4) {
    throw new Error(
      'Please enter the last 4 digits of the registered mobile number. / ದಯವಿಟ್ಟು ನೋಂದಾಯಿತ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯ ಕೊನೆಯ 4 ಅಂಕಿಗಳನ್ನು ನಮೂದಿಸಿ.'
    );
  }
  const lookupId = await computePublicStatusLookupId(
    insuredNumber,
    serialNumber,
    mobTok
  );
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

/**
 * Unauthenticated exact 3-factor lookup for 1 or more receipt serial numbers sharing an IP Number + Last 4 Mobile Digits.
 * Performs individual SHA-256 getDoc reads only (collection listing stays completely blocked).
 */
export async function lookupMultiplePublicBillStatuses(
  insuredNumber: string,
  serialNumbers: string[],
  mobileLast4: string
): Promise<{ found: PublicBillStatusRecord[]; missing: string[] }> {
  const ipTok = normalizeLookupToken(insuredNumber);
  const cleanSerials = decodeSerialsFromQr(serialNumbers.join(','));
  const mobTok = extractMobileLast4(mobileLast4);
  if (ipTok.length < 3 || cleanSerials.length === 0) {
    throw new Error(
      'Please enter both your IP Number and Receipt/Serial Number. / ದಯವಿಟ್ಟು ನಿಮ್ಮ ವಿಮಾ ಸಂಖ್ಯೆ ಮತ್ತು ಸ್ವೀಕೃತಿ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.'
    );
  }
  if (mobTok.length !== 4) {
    throw new Error(
      'Please enter the last 4 digits of the registered mobile number. / ದಯವಿಟ್ಟು ನೋಂದಾಯಿತ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯ ಕೊನೆಯ 4 ಅಂಕಿಗಳನ್ನು ನಮೂದಿಸಿ.'
    );
  }

  const results = await Promise.all(
    cleanSerials.map(async (sn) => ({
      sn,
      record: await lookupPublicBillStatus(insuredNumber, sn, mobTok),
    }))
  );

  const found: PublicBillStatusRecord[] = [];
  const missing: string[] = [];
  for (const r of results) {
    if (r.record) {
      found.push(r.record);
    } else {
      missing.push(r.sn);
    }
  }
  return { found, missing };
}
