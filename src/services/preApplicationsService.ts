import {
  collection,
  deleteDoc,
  doc,
  DocumentData,
  getDoc,
  getDocs,
  limit,
  query,
  QueryDocumentSnapshot,
  runTransaction,
  serverTimestamp,
  startAfter,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatDdMmYyyySlash, StaffPublic } from '../types/claims';
import {
  PreApplicationRecord,
  PreApplicationStatus,
} from '../types/preApplications';
import { ManualFormVariant } from '../components/ManualApplicationFormModal';
import { syncPublicStatusFromPreApp } from './publicStatusService';

const COLLECTION_NAME = 'preApplications';

function toTimestampMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'object') {
    const obj = val as { toMillis?: () => number; seconds?: number };
    if (typeof obj.toMillis === 'function') {
      try {
        const ms = obj.toMillis();
        if (Number.isFinite(ms)) return ms;
      } catch {
        // Fallback below
      }
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds)) {
      return obj.seconds * 1000;
    }
  }
  return 0;
}

export type PreApplicationTab = PreApplicationStatus | 'returned' | 'all';

export function isReturnedPreApplication(
  app: Pick<PreApplicationRecord, 'status' | 'staffNote'>
): boolean {
  return (
    app.status === 'rejected' &&
    String(app.staffNote || '').trim().toLowerCase().startsWith('returned:')
  );
}

export async function fetchPreApplicationsPage(params: {
  statusFilter?: PreApplicationTab;
  pageSize?: number;
  cursor?: QueryDocumentSnapshot<DocumentData> | null;
}): Promise<{
  rows: PreApplicationRecord[];
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}> {
  const statusFilter = params.statusFilter ?? 'pending';
  const fetchSize = Math.min(Math.max(params.pageSize ?? 100, 10), 250);
  try {
    const base = collection(db, COLLECTION_NAME);
    const constraints =
      statusFilter === 'all'
        ? []
        : statusFilter === 'returned' || statusFilter === 'rejected'
          ? [where('status', '==', 'rejected')]
          : [where('status', '==', statusFilter)];

    const q = params.cursor
      ? query(base, ...constraints, startAfter(params.cursor), limit(fetchSize))
      : query(base, ...constraints, limit(fetchSize));

    const snap = await getDocs(q);
    let rows = snap.docs.map((d) => {
      const data = d.data() as Omit<PreApplicationRecord, 'id'>;
      return { id: d.id, ...data };
    });
    if (statusFilter === 'returned') {
      rows = rows.filter((r) => isReturnedPreApplication(r));
    } else if (statusFilter === 'rejected') {
      rows = rows.filter((r) => !isReturnedPreApplication(r));
    }
    rows.sort((a, b) => toTimestampMs(b.submittedAt) - toTimestampMs(a.submittedAt));
    const lastDoc = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
    return {
      rows,
      lastDoc,
      hasMore: snap.docs.length === fetchSize,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, COLLECTION_NAME);
  }
}

export async function fetchPreApplications(
  statusFilter: PreApplicationTab = 'pending'
): Promise<PreApplicationRecord[]> {
  const page = await fetchPreApplicationsPage({ statusFilter, pageSize: 100 });
  return page.rows;
}

export async function fetchPendingPreApplicationCount(): Promise<number> {
  try {
    const q = query(
      collection(db, COLLECTION_NAME),
      where('status', '==', 'pending'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.size;
  } catch {
    return 0;
  }
}

export async function assertPreApplicationStillPending(
  appId: string
): Promise<void> {
  const path = `${COLLECTION_NAME}/${appId}`;
  try {
    const snap = await getDoc(doc(db, COLLECTION_NAME, appId));
    if (!snap.exists()) {
      throw new Error(
        'This online application no longer exists. Please refresh the Online Queue.'
      );
    }
    const data = snap.data() as Partial<PreApplicationRecord>;
    if (data.status && data.status !== 'pending') {
      const refHint = data.linkedSerialNumber
        ? ` as S.No ${data.linkedSerialNumber}`
        : '';
      const statusLabel =
        data.status === 'received'
          ? `already accepted${refHint}`
          : `already marked as ${data.status}`;
      throw new Error(
        `This online application is ${statusLabel}. Refresh the Online Queue to avoid creating a duplicate bill.`
      );
    }
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('already accepted') ||
        err.message.includes('already marked as') ||
        err.message.includes('no longer exists'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function markPreApplicationReceived(
  appId: string,
  claimId: string,
  serialNumber: string,
  actor: StaffPublic,
  appRecord?: PreApplicationRecord
): Promise<void> {
  const path = `${COLLECTION_NAME}/${appId}`;
  const cleanSerial = String(serialNumber || '').slice(0, 40);
  const note = `Received as S.No ${cleanSerial}`.slice(0, 300);
  try {
    const docRef = doc(db, COLLECTION_NAME, appId);
    const existingData = await runTransaction(db, async (tx) => {
      const snap = await tx.get(docRef);
      if (!snap.exists()) {
        throw new Error(
          'This online application no longer exists. Please refresh the Online Queue.'
        );
      }
      const data = snap.data() as Partial<PreApplicationRecord>;
      if (data.status && data.status !== 'pending') {
        const refHint = data.linkedSerialNumber
          ? ` as S.No ${data.linkedSerialNumber}`
          : '';
        throw new Error(
          data.status === 'received'
            ? `Application already accepted${refHint} by another user.`
            : `Application already processed as ${data.status}.`
        );
      }
      tx.update(docRef, {
        status: 'received',
        linkedClaimId: String(claimId || '').slice(0, 128),
        linkedSerialNumber: cleanSerial,
        staffNote: note,
        processedByUid: actor.uid,
        processedByUsername: actor.username.slice(0, 40),
        updatedAt: serverTimestamp(),
      });
      return data as PreApplicationRecord;
    });
    try {
      const resolved = appRecord ?? existingData;
      if (resolved) {
        const now = new Date();
        const todayStr = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
        await syncPublicStatusFromPreApp(resolved, {
          status: 'received',
          serialNumber: cleanSerial,
          acceptedDate: formatDdMmYyyySlash(todayStr),
          publicRemark: note,
          sanctionedAmount: null,
        });
      }
    } catch {
      // Non-blocking mirror sync
    }
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('already accepted') ||
        err.message.includes('already processed') ||
        err.message.includes('no longer exists'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export interface PreAppStatusSyncResult {
  publicStatusSynced: boolean;
  publicStatusError?: string;
}

export async function markPreApplicationRejected(
  appId: string,
  reason: string,
  actor: StaffPublic,
  appRecord?: PreApplicationRecord
): Promise<PreAppStatusSyncResult> {
  const path = `${COLLECTION_NAME}/${appId}`;
  // Strip any accidental leading 'Returned:' prefix so a Reject is never misclassified as Returned.
  const cleanReason = String(reason || 'Rejected by staff')
    .trim()
    .replace(/^returned:\s*/i, '')
    .trim()
    .slice(0, 300) || 'Rejected by staff';
  try {
    await updateDoc(doc(db, COLLECTION_NAME, appId), {
      status: 'rejected',
      staffNote: cleanReason,
      processedByUid: actor.uid,
      processedByUsername: actor.username.slice(0, 40),
      updatedAt: serverTimestamp(),
    });
    try {
      const resolved =
        appRecord ??
        ((await getDoc(doc(db, COLLECTION_NAME, appId))).data() as
          | PreApplicationRecord
          | undefined);
      if (resolved) {
        const synced = await syncPublicStatusFromPreApp(
          { ...resolved, status: 'rejected', staffNote: cleanReason },
          {
            status: 'rejected',
            publicRemark: cleanReason,
            sanctionedAmount: 0,
          }
        );
        return synced
          ? { publicStatusSynced: true }
          : {
              publicStatusSynced: false,
              publicStatusError: 'Missing valid Reference No. / Serial No. for public status.',
            };
      }
      return { publicStatusSynced: false, publicStatusError: 'Application record not found for sync.' };
    } catch (syncErr) {
      return {
        publicStatusSynced: false,
        publicStatusError:
          syncErr instanceof Error ? syncErr.message : 'Unable to update publicStatus mirror.',
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function markPreApplicationReturned(
  appId: string,
  reason: string,
  actor: StaffPublic,
  appRecord?: PreApplicationRecord
): Promise<PreAppStatusSyncResult> {
  const path = `${COLLECTION_NAME}/${appId}`;
  const cleanReason = String(reason || 'Returned for correction').trim().slice(0, 290);
  const note = `Returned: ${cleanReason}`.slice(0, 300);
  try {
    // Keep preApplications status rule unchanged ('rejected') and tag staffNote with 'Returned:'.
    await updateDoc(doc(db, COLLECTION_NAME, appId), {
      status: 'rejected',
      staffNote: note,
      processedByUid: actor.uid,
      processedByUsername: actor.username.slice(0, 40),
      updatedAt: serverTimestamp(),
    });
    try {
      const resolved =
        appRecord ??
        ((await getDoc(doc(db, COLLECTION_NAME, appId))).data() as
          | PreApplicationRecord
          | undefined);
      if (resolved) {
        const synced = await syncPublicStatusFromPreApp(
          { ...resolved, status: 'rejected', staffNote: note },
          {
            status: 'returned',
            publicRemark: cleanReason,
            sanctionedAmount: null,
          }
        );
        return synced
          ? { publicStatusSynced: true }
          : {
              publicStatusSynced: false,
              publicStatusError: 'Missing valid Reference No. / Serial No. for public status.',
            };
      }
      return { publicStatusSynced: false, publicStatusError: 'Application record not found for sync.' };
    } catch (syncErr) {
      return {
        publicStatusSynced: false,
        publicStatusError:
          syncErr instanceof Error ? syncErr.message : 'Unable to update publicStatus mirror.',
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function reopenPreApplication(
  appId: string,
  actor: StaffPublic,
  appRecord?: PreApplicationRecord
): Promise<PreAppStatusSyncResult> {
  const path = `${COLLECTION_NAME}/${appId}`;
  try {
    await updateDoc(doc(db, COLLECTION_NAME, appId), {
      status: 'pending',
      staffNote: '',
      processedByUid: actor.uid,
      processedByUsername: actor.username.slice(0, 40),
      updatedAt: serverTimestamp(),
    });
    try {
      const resolved =
        appRecord ??
        ((await getDoc(doc(db, COLLECTION_NAME, appId))).data() as
          | PreApplicationRecord
          | undefined);
      if (resolved) {
        const synced = await syncPublicStatusFromPreApp(
          { ...resolved, status: 'pending', staffNote: '' },
          {
            status: 'pending',
            publicRemark: 'Re-opened by dispensary staff. Pending intake verification.',
            sanctionedAmount: null,
          }
        );
        return synced
          ? { publicStatusSynced: true }
          : { publicStatusSynced: false };
      }
      return { publicStatusSynced: false };
    } catch (syncErr) {
      return {
        publicStatusSynced: false,
        publicStatusError:
          syncErr instanceof Error ? syncErr.message : 'Unable to update publicStatus mirror.',
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deletePreApplication(appId: string): Promise<void> {
  const path = `${COLLECTION_NAME}/${appId}`;
  try {
    await deleteDoc(doc(db, COLLECTION_NAME, appId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

function asStr(val: unknown, maxLen: number): string {
  if (val === null || val === undefined) return '';
  return String(val).trim().slice(0, maxLen);
}

export async function parsePreApplicationJsonFile(
  file: File
): Promise<PreApplicationRecord> {
  const text = await file.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Selected file is not a valid JSON file.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid application JSON format.');
  }
  const obj = parsed as Record<string, unknown>;
  const data =
    obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)
      ? (obj.data as Record<string, unknown>)
      : obj.application &&
          typeof obj.application === 'object' &&
          !Array.isArray(obj.application)
        ? (obj.application as Record<string, unknown>)
        : obj;

  const insuredFullName = asStr(
    data.insuredFullName ?? data.ipName ?? data.fullName ?? data.name,
    120
  );
  const insuredNumber = asStr(
    data.insuredNumber ?? data.ipNumber ?? data.ipNo ?? data.insuranceNumber,
    60
  );
  if (!insuredFullName && !insuredNumber) {
    throw new Error(
      'This JSON does not contain Insured Person Name or IP Number.'
    );
  }

  const rawAmt = String(data.claimedAmount ?? data.amount ?? '0').replace(/,/g, '');
  const parsedAmt = Number(rawAmt);
  const claimedAmount = Number.isFinite(parsedAmt) && parsedAmt >= 0 ? parsedAmt : 0;

  const rawVariant = String(data.formVariant ?? data.variant ?? data.slab ?? '').toLowerCase();
  const formVariant: ManualFormVariant =
    rawVariant.includes('above') || (!rawVariant.includes('below') && claimedAmount > 1000)
      ? 'above_1000'
      : 'below_1000';

  const relRaw = data.patientRelations ?? data.patientRelation ?? data.relation;
  const patientRelations = Array.isArray(relRaw)
    ? relRaw.map((x) => String(x || '').trim()).filter(Boolean).join(', ') || 'Self'
    : asStr(relRaw, 120) || 'Self';

  let checklistJson = '';
  if (typeof data.checklistJson === 'string') {
    checklistJson = data.checklistJson.slice(0, 12000);
  } else if (data.checklist && typeof data.checklist === 'object') {
    try {
      checklistJson = JSON.stringify(data.checklist).slice(0, 12000);
    } catch {
      checklistJson = '';
    }
  }

  return {
    id: `json-${Date.now()}`,
    referenceNo: asStr(data.referenceNo ?? data.refNo ?? data.reference, 40) || 'JSON Import',
    formVariant,
    insuredFullName: insuredFullName || 'Insured Person',
    insuredNumber,
    mobileNumber: asStr(data.mobileNumber ?? data.mobile ?? data.phone, 20),
    claimedAmount,
    patientRelations,
    familyDetails: asStr(data.familyDetails, 200),
    prescriptionCount: asStr(data.prescriptionCount ?? data.prescriptions, 20),
    cashBillCount: asStr(data.cashBillCount ?? data.billCount ?? data.cashBills, 20),
    address: asStr(data.address, 400),
    place: asStr(data.place, 80),
    applicationDate: asStr(data.applicationDate ?? data.date, 20),
    moRemarks: asStr(data.moRemarks ?? data.remarks, 500),
    referredDetails: asStr(data.referredDetails, 300),
    checklistJson,
    sourceApp: asStr(data.sourceApp, 60) || 'json_import',
    status: 'pending',
    linkedClaimId: '',
    linkedSerialNumber: '',
    staffNote: '',
    processedByUid: '',
    processedByUsername: '',
    submittedAt: null,
    updatedAt: null,
    fromJsonImport: true,
  };
}
