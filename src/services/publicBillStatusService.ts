import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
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
const PUBLIC_SETTINGS_COLLECTION = 'publicSettings';
const STATUS_PORTAL_DOC_ID = 'statusPortal';

export const DEFAULT_STATUS_PORTAL_MESSAGE_EN =
  'Online bill status tracking is temporarily paused for maintenance. Please try again later or enquire at the dispensary counter.';

export const DEFAULT_STATUS_PORTAL_MESSAGE_KN =
  'ನಿರ್ವಹಣಾ ಕಾರ್ಯದ ಕಾರಣ ಆನ್‌ಲೈನ್ ಬಿಲ್ ಸ್ಥಿತಿ ಪರಿಶೀಲನೆ ತಾತ್ಕಾಲಿಕವಾಗಿ ನಿಲ್ಲಿಸಲಾಗಿದೆ. ದಯವಿಟ್ಟು ಸ್ವಲ್ಪ ಸಮಯದ ನಂತರ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ ಅಥವಾ ಚಿಕಿತ್ಸಾಲಯದ ಕೌಂಟರ್‌ನಲ್ಲಿ ವಿಚಾರಿಸಿ.';

export interface PublicStatusSettings {
  enabled: boolean;
  messageEn: string;
  messageKn: string;
  updatedBy: string;
  updatedAtIso: string;
  updatedAtMs: number;
  publicQrBaseUrl: string;
}

function parseTimestampMeta(raw: unknown): { iso: string; ms: number } {
  if (raw instanceof Timestamp) {
    const ms = raw.toMillis();
    return { iso: new Date(ms).toISOString(), ms };
  }
  if (raw && typeof (raw as { toMillis?: () => number }).toMillis === 'function') {
    const ms = (raw as { toMillis: () => number }).toMillis();
    if (Number.isFinite(ms)) return { iso: new Date(ms).toISOString(), ms };
  }
  if (typeof raw === 'string' && raw.trim()) {
    const ms = Date.parse(raw);
    if (Number.isFinite(ms)) return { iso: new Date(ms).toISOString(), ms };
  }
  return { iso: '', ms: 0 };
}

/**
 * Formats the audit line shown in Admin/Settings:
 * "Last changed by <staff> on <DD/MM/YYYY, HH:MM AM/PM>"
 */
export function formatStatusPortalLastChanged(
  updatedBy: string,
  updatedAtMs: number
): string {
  const staff = (updatedBy || '').trim();
  if (!staff && !updatedAtMs) return '';
  if (!updatedAtMs) return `Last changed by ${staff}`;
  const d = new Date(updatedAtMs);
  if (Number.isNaN(d.getTime())) return staff ? `Last changed by ${staff}` : '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const time = d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  return `Last changed by ${staff || 'staff'} on ${dd}/${mm}/${yyyy}, ${time}`;
}

/**
 * Reads the shared public settings doc (`publicSettings/statusPortal`).
 * Only fetches legacy `appSettings/publicStatus` when `publicSettings/statusPortal`
 * does not exist yet or when `options.includeLegacyQrUrl` is requested.
 */
export async function fetchPublicStatusSettings(options?: {
  includeLegacyQrUrl?: boolean;
}): Promise<PublicStatusSettings> {
  const includeLegacy = options?.includeLegacyQrUrl !== false;
  const portalSnap = await getDoc(
    doc(db, PUBLIC_SETTINGS_COLLECTION, STATUS_PORTAL_DOC_ID)
  );

  let publicQrBaseUrl = '';
  let legacyData: Record<string, unknown> | null = null;

  if (!portalSnap.exists() || includeLegacy) {
    const legacySnap = await getDoc(
      doc(db, APP_SETTINGS_COLLECTION, PUBLIC_STATUS_SETTING_ID)
    ).catch(() => null);
    legacyData =
      legacySnap && legacySnap.exists()
        ? (legacySnap.data() as Record<string, unknown>)
        : null;
    publicQrBaseUrl =
      typeof legacyData?.publicQrBaseUrl === 'string'
        ? legacyData.publicQrBaseUrl.trim()
        : '';
  }

  if (portalSnap.exists()) {
    const data = portalSnap.data();
    const ts = parseTimestampMeta(data?.updatedAt);
    const savedEn = typeof data?.messageEn === 'string' ? data.messageEn.trim() : '';
    const savedKn = typeof data?.messageKn === 'string' ? data.messageKn.trim() : '';
    return {
      enabled: data?.enabled !== false,
      messageEn: (savedEn || DEFAULT_STATUS_PORTAL_MESSAGE_EN).slice(0, 300),
      messageKn: (savedKn || DEFAULT_STATUS_PORTAL_MESSAGE_KN).slice(0, 300),
      updatedBy: typeof data?.updatedBy === 'string' ? data.updatedBy : '',
      updatedAtIso: ts.iso,
      updatedAtMs: ts.ms,
      publicQrBaseUrl,
    };
  }

  // Fallback when publicSettings/statusPortal has not been created yet
  const legacyTs = parseTimestampMeta(
    legacyData?.updatedAt ?? legacyData?.updatedAtIso
  );
  return {
    enabled: legacyData ? legacyData.enabled !== false : true,
    messageEn: DEFAULT_STATUS_PORTAL_MESSAGE_EN,
    messageKn: DEFAULT_STATUS_PORTAL_MESSAGE_KN,
    updatedBy:
      typeof legacyData?.updatedByUsername === 'string'
        ? legacyData.updatedByUsername
        : '',
    updatedAtIso: legacyTs.iso,
    updatedAtMs: legacyTs.ms,
    publicQrBaseUrl,
  };
}

/** Reads the shared ON/OFF switch for public bill status checks (single Firestore read). */
export async function fetchPublicStatusEnabled(): Promise<boolean> {
  const settings = await fetchPublicStatusSettings({ includeLegacyQrUrl: false });
  return settings.enabled;
}

/**
 * Staff write updating the shared `publicSettings/statusPortal` document
 * (enabled, messageEn, messageKn, updatedBy, updatedAt: serverTimestamp()).
 * Also mirrors `enabled` to `appSettings/publicStatus` best-effort for legacy lookups.
 */
export async function saveStatusPortalSettings(
  input: { enabled: boolean; messageEn: string; messageKn: string },
  actor: { uid: string; username: string; email?: string }
): Promise<void> {
  if (!actor.uid) {
    throw new Error('Please sign in as staff to change this setting.');
  }
  const cleanMessageEn = (
    String(input.messageEn || '').trim() || DEFAULT_STATUS_PORTAL_MESSAGE_EN
  ).slice(0, 300);
  const cleanMessageKn = (
    String(input.messageKn || '').trim() || DEFAULT_STATUS_PORTAL_MESSAGE_KN
  ).slice(0, 300);
  const rawUpdatedBy =
    (actor.username || '').trim() ||
    (actor.email || '').trim() ||
    (auth.currentUser?.email || '').trim() ||
    'admin';
  const cleanUpdatedBy = rawUpdatedBy.slice(0, 160);

  await setDoc(doc(db, PUBLIC_SETTINGS_COLLECTION, STATUS_PORTAL_DOC_ID), {
    enabled: Boolean(input.enabled),
    messageEn: cleanMessageEn,
    messageKn: cleanMessageKn,
    updatedBy: cleanUpdatedBy,
    updatedAt: serverTimestamp(),
  });

  // Best-effort mirror to legacy appSettings/publicStatus (admin-only write; ignore if non-admin)
  try {
    const legacySnap = await getDoc(
      doc(db, APP_SETTINGS_COLLECTION, PUBLIC_STATUS_SETTING_ID)
    );
    const existingUrl =
      legacySnap.exists() && typeof legacySnap.data()?.publicQrBaseUrl === 'string'
        ? legacySnap.data().publicQrBaseUrl.trim().slice(0, 200)
        : '';
    const cleanUsername = String(actor.username || 'admin').trim().slice(0, 40);
    const legacyPayload: Record<string, unknown> = {
      enabled: Boolean(input.enabled),
      updatedByUid: actor.uid,
      updatedByUsername: cleanUsername.length >= 2 ? cleanUsername : 'admin',
      updatedAtIso: new Date().toISOString().slice(0, 30),
      updatedAt: serverTimestamp(),
    };
    if (existingUrl) {
      legacyPayload.publicQrBaseUrl = existingUrl;
    }
    await setDoc(
      doc(db, APP_SETTINGS_COLLECTION, PUBLIC_STATUS_SETTING_ID),
      legacyPayload
    );
  } catch {
    // Legacy mirror is optional; publicSettings/statusPortal is the source of truth.
  }
}

/** Toggles the shared Bill Status ON/OFF switch while preserving saved custom pause messages. */
export async function setPublicStatusEnabled(
  enabled: boolean,
  actor: { uid: string; username: string; email?: string }
): Promise<void> {
  const current = await fetchPublicStatusSettings().catch(() => ({
    enabled: true,
    messageEn: DEFAULT_STATUS_PORTAL_MESSAGE_EN,
    messageKn: DEFAULT_STATUS_PORTAL_MESSAGE_KN,
    updatedBy: '',
    updatedAtIso: '',
    updatedAtMs: 0,
    publicQrBaseUrl: '',
  }));
  await saveStatusPortalSettings(
    {
      enabled,
      messageEn: current.messageEn,
      messageKn: current.messageKn,
    },
    actor
  );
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
    messageEn: DEFAULT_STATUS_PORTAL_MESSAGE_EN,
    messageKn: DEFAULT_STATUS_PORTAL_MESSAGE_KN,
    updatedBy: '',
    updatedAtIso: '',
    updatedAtMs: 0,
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

/**
 * Keeps the separate Public Bill Status Portal (`publicStatus`) in sync for a claim.
 * Writes to the retired legacy `publicBillStatus` mirror have been stopped.
 * Never throws so staff actions stay resilient.
 */
export async function syncPublicBillStatusForClaim(
  claim: Pick<
    ReimbursementClaim,
    | 'id'
    | 'serialNumber'
    | 'receivedDate'
    | 'acceptedDate'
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
  > & Partial<Pick<ReimbursementClaim, 'pharmacistStatement'>>,
  actorUid: string,
  extra?: {
    dcBillNumber?: string;
    paymentDate?: string;
    bankLast4?: string;
    sanctionedAmount?: number | null;
  }
): Promise<void> {
  if (!claim.id || !claim.insuredNumber || !claim.serialNumber || !actorUid) {
    return;
  }
  try {
    // Sync privacy-safe publicStatus/{referenceNo|serialNumber} for the separate portal
    await syncPublicStatusForLinkedClaim(claim, {
      dcBillNumber: extra?.dcBillNumber,
      sanctionedAmount: extra?.sanctionedAmount,
    });
  } catch {
    // Non-blocking sync: never fail primary claim save/update
  }
}

/**
 * Retired no-op: writes/deletes to the old `publicBillStatus` mirror have been stopped
 * because bill status is now served exclusively by the separate portal via `publicStatus`.
 */
export async function deletePublicBillStatus(
  _insuredNumber: string,
  _serialNumber: string,
  _mobileNumber = ''
): Promise<void> {
  return;
}

/**
 * Retired no-op kept for backward compatibility: bulk syncing now runs through
 * `backfillAllPublicStatus()` in `publicStatusService.ts` (targeting `publicStatus` only).
 */
export async function syncAllClaimsToPublicStatus(
  _claims: ReimbursementClaim[],
  _actorUid: string,
  _extraByClaimId?: Record<
    string,
    { dcBillNumber?: string; paymentDate?: string; bankLast4?: string }
  >
): Promise<{ synced: number; skippedNoMobile: number }> {
  return { synced: 0, skippedNoMobile: 0 };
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
