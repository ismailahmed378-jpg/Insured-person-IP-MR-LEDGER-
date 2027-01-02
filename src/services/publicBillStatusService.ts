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
