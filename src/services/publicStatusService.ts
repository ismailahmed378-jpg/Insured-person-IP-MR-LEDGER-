import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { ReimbursementClaim } from '../types/claims';
import { PreApplicationRecord } from '../types/preApplications';
import { ManualFormVariant } from '../components/ManualApplicationFormModal';

export const PUBLIC_STATUS_BY_REF_COLLECTION = 'publicStatus';
const PRE_APPLICATIONS_COLLECTION = 'preApplications';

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
  pending: 'Application Submitted (Pending Intake)',
  received: 'Received at Dispensary',
  under_verification: 'Under Verification',
  forwarded: 'Forwarded for Payment',
  approved: 'Approved / DC Bill Ready',
  paid: 'Paid / Settled',
  returned: 'Returned for Correction / Query',
  rejected: 'Rejected',
};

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
  dcBillNumber?: string;
  publicRemark?: string;
  claimedAmount?: number;
  formVariant?: ManualFormVariant;
}

/** Upserts privacy-safe publicStatus/{referenceNo} from a preApplications record. */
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
  if (!refId) return false;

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

  const payload = {
    referenceNo: refId,
    maskedName: maskApplicantName(app.insuredFullName),
    insuredNumberMasked: maskInsuredNumber(app.insuredNumber),
    formVariant,
    claimedAmount: safeAmt,
    status: finalStatus,
    statusLabel: String(overrides?.statusLabel || PUBLIC_STATUS_LABELS[finalStatus]).slice(0, 80),
    serialNumber: String(overrides?.serialNumber ?? app.linkedSerialNumber ?? '')
      .trim()
      .slice(0, 40),
    dcBillNumber: String(overrides?.dcBillNumber ?? '').trim().slice(0, 40),
    publicRemark: sanitizePublicRemark(
      overrides?.publicRemark ??
        (finalStatus === 'received' && (overrides?.serialNumber || app.linkedSerialNumber)
          ? `Received at dispensary as S.No ${overrides?.serialNumber || app.linkedSerialNumber}`
          : finalStatus === 'pending'
            ? 'Submitted online. Awaiting dispensary verification.'
            : app.staffNote || '')
    ),
    submittedAt: resolveSubmittedAt(app.submittedAt),
    updatedAt: serverTimestamp(),
  };

  await setDoc(doc(db, PUBLIC_STATUS_BY_REF_COLLECTION, refId), payload);
  return true;
}

/**
 * Finds any preApplications linked to `claim.id` and syncs their `publicStatus/{referenceNo}` mirror.
 * Non-blocking: never breaks primary claim workflow updates.
 */
export async function syncPublicStatusForLinkedClaim(
  claim: Pick<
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
  >,
  extra?: { dcBillNumber?: string; publicRemark?: string }
): Promise<void> {
  if (!claim.id) return;
  try {
    const q = query(
      collection(db, PRE_APPLICATIONS_COLLECTION),
      where('linkedClaimId', '==', claim.id),
      limit(5)
    );
    const snap = await getDocs(q);
    if (snap.empty) return;

    const mapped = mapClaimToPublicPortalStatus(claim);
    const defaultRemark = claim.isObjected
      ? sanitizePublicRemark(claim.objectionReason || 'Returned for clarification / missing document')
      : mapped.status === 'paid'
        ? 'Bill payment settled.'
        : mapped.status === 'forwarded'
          ? 'Forwarded to payment section.'
          : mapped.status === 'approved'
            ? extra?.dcBillNumber
              ? `Approved under DC Bill ${extra.dcBillNumber}.`
              : 'Approved / DC Bill prepared.'
            : mapped.status === 'under_verification'
              ? 'Under verification at dispensary.'
              : mapped.status === 'rejected'
                ? 'Claim rejected.'
                : claim.serialNumber
                  ? `Received at dispensary as S.No ${claim.serialNumber}.`
                  : '';

    for (const d of snap.docs) {
      const app = { id: d.id, ...(d.data() as Omit<PreApplicationRecord, 'id'>) };
      let dcBillNumber = String(extra?.dcBillNumber || '').trim();
      if (!dcBillNumber) {
        const refId = normalizePublicRefId(app.referenceNo);
        if (refId) {
          try {
            const existingSnap = await getDoc(doc(db, PUBLIC_STATUS_BY_REF_COLLECTION, refId));
            if (existingSnap.exists()) {
              dcBillNumber = String(existingSnap.data().dcBillNumber || '').trim();
            }
          } catch {
            // Ignore read failure and continue syncing status
          }
        }
      }
      await syncPublicStatusFromPreApp(app, {
        status: mapped.status,
        statusLabel: mapped.statusLabel,
        serialNumber: claim.serialNumber || app.linkedSerialNumber || '',
        dcBillNumber,
        publicRemark: extra?.publicRemark ?? defaultRemark,
        claimedAmount: Number(claim.claimedAmount ?? app.claimedAmount ?? 0),
        formVariant: app.formVariant,
      });
    }
  } catch {
    // Non-blocking mirror sync
  }
}

/**
 * Sequential non-blocking sync invoked when staff create or update a DC Bill.
 * Updates dcBillNumber (and status to 'approved' if still in early stage) on linked publicStatus records.
 */
export async function syncPublicStatusDcBillForClaims(
  claimIds: string[],
  dcBillNumber: string
): Promise<void> {
  const cleanDcNo = String(dcBillNumber || '').trim().slice(0, 40);
  if (!cleanDcNo || claimIds.length === 0) return;
  try {
    const uniqueIds = Array.from(new Set(claimIds.filter(Boolean)));
    for (const claimId of uniqueIds) {
      const q = query(
        collection(db, PRE_APPLICATIONS_COLLECTION),
        where('linkedClaimId', '==', claimId),
        limit(5)
      );
      const snap = await getDocs(q);
      if (snap.empty) continue;

      const claimSnap = await getDoc(doc(db, 'claims', claimId));
      const claimData = claimSnap.exists()
        ? ({ id: claimSnap.id, ...(claimSnap.data() as Omit<ReimbursementClaim, 'id'>) })
        : null;

      for (const d of snap.docs) {
        const app = { id: d.id, ...(d.data() as Omit<PreApplicationRecord, 'id'>) };
        let status: PublicPortalStatus = 'approved';
        let statusLabel = PUBLIC_STATUS_LABELS.approved;
        let serialNumber = app.linkedSerialNumber || '';
        let claimedAmount = Number(app.claimedAmount || 0);
        let publicRemark = `Approved under DC Bill ${cleanDcNo}.`;

        if (claimData) {
          const mapped = mapClaimToPublicPortalStatus(claimData);
          if (mapped.status === 'paid' || mapped.status === 'forwarded' || mapped.status === 'rejected' || mapped.status === 'returned') {
            status = mapped.status;
            statusLabel = mapped.statusLabel;
            publicRemark = claimData.isObjected
              ? sanitizePublicRemark(claimData.objectionReason || 'Returned for clarification')
              : mapped.status === 'paid'
                ? `Bill payment settled (DC Bill ${cleanDcNo}).`
                : mapped.status === 'forwarded'
                  ? `Forwarded to payment section (DC Bill ${cleanDcNo}).`
                  : 'Claim rejected.';
          }
          serialNumber = claimData.serialNumber || serialNumber;
          claimedAmount = Number(claimData.claimedAmount ?? claimedAmount);
        }

        await syncPublicStatusFromPreApp(app, {
          status,
          statusLabel,
          serialNumber,
          dcBillNumber: cleanDcNo,
          publicRemark,
          claimedAmount,
        });
      }
    }
  } catch {
    // Non-blocking mirror sync
  }
}

/**
 * Ensures publicStatus/{referenceNo} exists when staff view a preApplication in the inbox,
 * without overwriting an already-advanced ledger status (e.g. approved/paid).
 */
export async function syncPublicStatusOnView(
  app: PreApplicationRecord
): Promise<boolean> {
  if (app.fromJsonImport) return false;
  const refId = normalizePublicRefId(app.referenceNo);
  if (!refId) return false;
  try {
    const existingSnap = await getDoc(doc(db, PUBLIC_STATUS_BY_REF_COLLECTION, refId));
    if (existingSnap.exists()) {
      return false;
    }
    if (app.linkedClaimId) {
      const claimSnap = await getDoc(doc(db, 'claims', app.linkedClaimId));
      if (claimSnap.exists()) {
        const claim = {
          id: claimSnap.id,
          ...(claimSnap.data() as Omit<ReimbursementClaim, 'id'>),
        };
        const mapped = mapClaimToPublicPortalStatus(claim);
        const publicRemark = claim.isObjected
          ? sanitizePublicRemark(claim.objectionReason || 'Returned for clarification')
          : mapped.status === 'paid'
            ? 'Bill payment settled.'
            : mapped.status === 'forwarded'
              ? 'Forwarded to payment section.'
              : mapped.status === 'approved'
                ? 'Approved / DC Bill prepared.'
                : mapped.status === 'under_verification'
                  ? 'Under verification at dispensary.'
                  : mapped.status === 'rejected'
                    ? 'Claim rejected.'
                    : `Received at dispensary as S.No ${claim.serialNumber}.`;
        return await syncPublicStatusFromPreApp(app, {
          status: mapped.status,
          statusLabel: mapped.statusLabel,
          serialNumber: claim.serialNumber || app.linkedSerialNumber || '',
          publicRemark,
          claimedAmount: Number(claim.claimedAmount ?? app.claimedAmount ?? 0),
        });
      }
    }
    return await syncPublicStatusFromPreApp(app);
  } catch {
    return false;
  }
}

/**
 * One-time staff backfill: scans preApplications (and any linked claims / DC bill numbers)
 * and creates/refreshes privacy-safe `publicStatus/{referenceNo}` records.
 */
export async function backfillAllPublicStatus(): Promise<{
  synced: number;
  skipped: number;
  failed: number;
}> {
  const snap = await getDocs(query(collection(db, PRE_APPLICATIONS_COLLECTION), limit(500)));
  if (snap.empty) {
    return { synced: 0, skipped: 0, failed: 0 };
  }

  // Optional DC Bill lookup map (claimId -> dcBillNumber)
  const dcByClaimId = new Map<string, string>();
  try {
    const dcSnap = await getDocs(query(collection(db, 'dcBills'), limit(500)));
    for (const d of dcSnap.docs) {
      const dcData = d.data() as {
        dcBillNumber?: string;
        includedClaimIdsJson?: string;
      };
      const dcNo = String(dcData.dcBillNumber || '').trim();
      if (!dcNo || !dcData.includedClaimIdsJson) continue;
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
  } catch {
    // Staff without dcBills read access still backfill preApplications safely
  }

  let synced = 0;
  let skipped = 0;
  let failed = 0;

  for (const d of snap.docs) {
    const app = { id: d.id, ...(d.data() as Omit<PreApplicationRecord, 'id'>) };
    if (!normalizePublicRefId(app.referenceNo)) {
      skipped += 1;
      continue;
    }

    try {
      if (app.linkedClaimId) {
        const claimSnap = await getDoc(doc(db, 'claims', app.linkedClaimId));
        if (claimSnap.exists()) {
          const claim = {
            id: claimSnap.id,
            ...(claimSnap.data() as Omit<ReimbursementClaim, 'id'>),
          };
          const mapped = mapClaimToPublicPortalStatus(claim);
          const dcBillNumber = dcByClaimId.get(claim.id) || '';
          const publicRemark = claim.isObjected
            ? sanitizePublicRemark(claim.objectionReason || 'Returned for clarification')
            : mapped.status === 'paid'
              ? 'Bill payment settled.'
              : mapped.status === 'forwarded'
                ? 'Forwarded to payment section.'
                : mapped.status === 'approved'
                  ? dcBillNumber
                    ? `Approved under DC Bill ${dcBillNumber}.`
                    : 'Approved / DC Bill prepared.'
                  : mapped.status === 'under_verification'
                    ? 'Under verification at dispensary.'
                    : mapped.status === 'rejected'
                      ? 'Claim rejected.'
                      : `Received at dispensary as S.No ${claim.serialNumber}.`;
          const ok = await syncPublicStatusFromPreApp(app, {
            status: mapped.status,
            statusLabel: mapped.statusLabel,
            serialNumber: claim.serialNumber || app.linkedSerialNumber || '',
            dcBillNumber,
            publicRemark,
            claimedAmount: Number(claim.claimedAmount ?? app.claimedAmount ?? 0),
          });
          if (ok) synced += 1;
          else skipped += 1;
          continue;
        }
      }

      const ok = await syncPublicStatusFromPreApp(app);
      if (ok) synced += 1;
      else skipped += 1;
    } catch {
      failed += 1;
    }
  }

  return { synced, skipped, failed };
}
