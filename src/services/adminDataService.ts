import {
  collection,
  getCountFromServer,
  getDocs,
  limit,
  query,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  isOfflineFirestoreError,
  OperationType,
} from '../lib/firebase';
import { isBootstrappedAdmin } from './claimsService';
import { invalidateDcBillsCache } from './dcBillService';
import { invalidateIpBillBookPrintsCache } from './ipBillBookPrintService';
import {
  invalidateOfficeBillsCache,
  invalidateOfficePayeesCache,
} from './officeBillsService';
import { invalidatePaymentPrintsCache } from './paymentPrintService';
import { StaffPublic } from '../types/claims';

export type ClearDataTarget =
  | 'claims'
  | 'dcBills'
  | 'paymentPrints'
  | 'ipBankAccounts'
  | 'officeBills'
  | 'officePayees'
  | 'localDrafts'
  | 'all';

export interface DataCollectionCounts {
  claims: number;
  dcBills: number;
  paymentPrints: number;
  ipBankAccounts: number;
  officeBills: number;
  officePayees: number;
  localDrafts: number;
}

export interface ClearDataResult {
  target: ClearDataTarget;
  deletedClaims: number;
  deletedLineItems: number;
  deletedDcBills: number;
  deletedPaymentPrints: number;
  deletedIpBankAccounts: number;
  deletedOfficeBills: number;
  deletedOfficePayees: number;
  clearedLocalKeys: number;
}

export interface AdminBackupResult {
  fileName: string;
  counts: {
    claims: number;
    lineItems: number;
    dcBills: number;
    paymentPrints: number;
    ipBankAccounts: number;
    officeBills: number;
    officePayees: number;
  };
}

const BATCH_LIMIT = 400;

const LOCAL_DRAFT_PREFIXES = [
  'esi_dc_bill_draft_v1',
  'esi_payment_annexure_meta_v1',
  'esi_payment_annexure_edits_v1',
  'esi_payment_annexure_manual_v1',
] as const;

function assertAdmin(actor: StaffPublic): void {
  const email = auth.currentUser?.email || '';
  if (actor.role !== 'admin' || !isBootstrappedAdmin(email)) {
    throw new Error('Only the Office Administrator can clear application data.');
  }
}

function getLocalDraftKeys(): string[] {
  const keys: string[] = [];
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (!k) continue;
      if (LOCAL_DRAFT_PREFIXES.some((prefix) => k.startsWith(prefix))) {
        keys.push(k);
      }
    }
  } catch {
    // Ignore storage access errors
  }
  return keys;
}

export function clearLocalDraftStorage(): number {
  const keys = getLocalDraftKeys();
  let cleared = 0;
  for (const key of keys) {
    try {
      window.localStorage.removeItem(key);
      cleared += 1;
    } catch {
      // Ignore individual key errors
    }
  }
  return cleared;
}

async function countCollectionSafe(path: string): Promise<number> {
  try {
    const snap = await getCountFromServer(collection(db, path));
    return snap.data().count;
  } catch (err) {
    if (isOfflineFirestoreError(err)) {
      const fallbackSnap = await getDocs(query(collection(db, path), limit(500)));
      return fallbackSnap.size;
    }
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchAdminDataCounts(
  actor: StaffPublic
): Promise<DataCollectionCounts> {
  assertAdmin(actor);
  const [
    claims,
    dcBills,
    paymentPrints,
    ipBankAccounts,
    officeBills,
    officePayees,
  ] = await Promise.all([
    countCollectionSafe('claims'),
    countCollectionSafe('dcBills'),
    countCollectionSafe('paymentPrints'),
    countCollectionSafe('ipBankAccounts'),
    countCollectionSafe('officeBills'),
    countCollectionSafe('officePayees'),
  ]);
  return {
    claims,
    dcBills,
    paymentPrints,
    ipBankAccounts,
    officeBills,
    officePayees,
    localDrafts: getLocalDraftKeys().length,
  };
}

async function deleteCollectionInBatches(
  collectionPath: string,
  onProgress?: (deletedSoFar: number) => void
): Promise<number> {
  let totalDeleted = 0;
  while (true) {
    let snap;
    try {
      snap = await getDocs(query(collection(db, collectionPath), limit(BATCH_LIMIT)));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, collectionPath);
    }
    if (snap.empty) break;

    const batch = writeBatch(db);
    for (const d of snap.docs) {
      batch.delete(d.ref);
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, collectionPath);
    }
    totalDeleted += snap.size;
    onProgress?.(totalDeleted);

    if (snap.size < BATCH_LIMIT) break;
  }
  return totalDeleted;
}

async function deleteAllClaimsWithLineItems(
  onStatus?: (message: string) => void
): Promise<{ deletedClaims: number; deletedLineItems: number }> {
  let deletedClaims = 0;
  let deletedLineItems = 0;

  while (true) {
    let snap;
    try {
      snap = await getDocs(query(collection(db, 'claims'), limit(BATCH_LIMIT)));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'claims');
    }
    if (snap.empty) break;

    // Delete lineItems subcollections FIRST so existsParentClaim(claimId) remains true in rules
    for (const claimDoc of snap.docs) {
      const lineItemsPath = `claims/${claimDoc.id}/lineItems`;
      const removedItems = await deleteCollectionInBatches(lineItemsPath);
      deletedLineItems += removedItems;
    }

    const batch = writeBatch(db);
    for (const claimDoc of snap.docs) {
      batch.delete(claimDoc.ref);
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, 'claims');
    }

    deletedClaims += snap.size;
    onStatus?.(`Deleted ${deletedClaims} reimbursement claim(s)...`);

    if (snap.size < BATCH_LIMIT) break;
  }

  return { deletedClaims, deletedLineItems };
}

export async function clearAdminData(
  actor: StaffPublic,
  target: ClearDataTarget,
  onStatus?: (message: string) => void
): Promise<ClearDataResult> {
  assertAdmin(actor);

  const result: ClearDataResult = {
    target,
    deletedClaims: 0,
    deletedLineItems: 0,
    deletedDcBills: 0,
    deletedPaymentPrints: 0,
    deletedIpBankAccounts: 0,
    deletedOfficeBills: 0,
    deletedOfficePayees: 0,
    clearedLocalKeys: 0,
  };

  if (target === 'claims' || target === 'all') {
    onStatus?.('Clearing reimbursement claims and line items...');
    const res = await deleteAllClaimsWithLineItems(onStatus);
    result.deletedClaims = res.deletedClaims;
    result.deletedLineItems = res.deletedLineItems;
  }

  if (target === 'dcBills' || target === 'all') {
    onStatus?.('Clearing saved DC Bills...');
    result.deletedDcBills = await deleteCollectionInBatches(
      'dcBills',
      (n) => onStatus?.(`Deleted ${n} DC Bill(s)...`)
    );
    invalidateDcBillsCache();
  }

  if (target === 'paymentPrints' || target === 'all') {
    onStatus?.('Clearing saved Payment Annexures...');
    result.deletedPaymentPrints = await deleteCollectionInBatches(
      'paymentPrints',
      (n) => onStatus?.(`Deleted ${n} Payment Annexure(s)...`)
    );
    invalidatePaymentPrintsCache();
  }

  if (target === 'all') {
    onStatus?.('Clearing printed MR IP Bill Book copies...');
    await deleteCollectionInBatches('ipBillBookPrints');
    invalidateIpBillBookPrintsCache();
  }

  if (target === 'ipBankAccounts' || target === 'all') {
    onStatus?.('Clearing IP Bank Directory...');
    result.deletedIpBankAccounts = await deleteCollectionInBatches(
      'ipBankAccounts',
      (n) => onStatus?.(`Deleted ${n} IP Bank account(s)...`)
    );
  }

  if (target === 'officeBills' || target === 'all') {
    onStatus?.('Clearing saved Office Bills...');
    result.deletedOfficeBills = await deleteCollectionInBatches(
      'officeBills',
      (n) => onStatus?.(`Deleted ${n} Office Bill(s)...`)
    );
    invalidateOfficeBillsCache();
  }

  if (target === 'officePayees' || target === 'all') {
    onStatus?.('Clearing Office Bill Payees...');
    result.deletedOfficePayees = await deleteCollectionInBatches(
      'officePayees',
      (n) => onStatus?.(`Deleted ${n} Office Bill payee(s)...`)
    );
    invalidateOfficePayeesCache();
  }

  if (target === 'localDrafts' || target === 'all') {
    onStatus?.('Clearing local drafts...');
    result.clearedLocalKeys = clearLocalDraftStorage();
  }

  return result;
}

function serializeBackupValue(val: unknown): unknown {
  if (val === null || val === undefined) return val;
  if (Array.isArray(val)) return val.map(serializeBackupValue);
  if (typeof val === 'object') {
    const maybeTs = val as { toDate?: () => Date };
    if (typeof maybeTs.toDate === 'function') {
      try {
        return maybeTs.toDate().toISOString();
      } catch {
        return String(val);
      }
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      out[k] = serializeBackupValue(v);
    }
    return out;
  }
  return val;
}

async function fetchCollectionDocsForBackup(
  collectionPath: string
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  try {
    const snap = await getDocs(collection(db, collectionPath));
    return snap.docs.map((d) => ({
      id: d.id,
      data: serializeBackupValue(d.data()) as Record<string, unknown>,
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, collectionPath);
  }
}

export async function exportFullAdminBackupJson(
  actor: StaffPublic,
  onStatus?: (message: string) => void
): Promise<AdminBackupResult> {
  assertAdmin(actor);

  onStatus?.('Reading claims, DC Bills, Payment letters, Bank records & Office Bills...');
  const [
    claims,
    dcBills,
    paymentPrints,
    ipBankAccounts,
    officeBills,
    officePayees,
  ] = await Promise.all([
    fetchCollectionDocsForBackup('claims'),
    fetchCollectionDocsForBackup('dcBills'),
    fetchCollectionDocsForBackup('paymentPrints'),
    fetchCollectionDocsForBackup('ipBankAccounts'),
    fetchCollectionDocsForBackup('officeBills'),
    fetchCollectionDocsForBackup('officePayees'),
  ]);

  const lineItemsByClaimId: Record<
    string,
    Array<{ id: string; data: Record<string, unknown> }>
  > = {};
  let totalLineItems = 0;

  if (claims.length > 0) {
    const chunkSize = 15;
    for (let i = 0; i < claims.length; i += chunkSize) {
      const slice = claims.slice(i, i + chunkSize);
      onStatus?.(
        `Reading bill line items (${Math.min(i + chunkSize, claims.length)} / ${claims.length})...`
      );
      const chunkResults = await Promise.all(
        slice.map(async (c) => ({
          claimId: c.id,
          items: await fetchCollectionDocsForBackup(`claims/${c.id}/lineItems`),
        }))
      );
      for (const entry of chunkResults) {
        if (entry.items.length > 0) {
          lineItemsByClaimId[entry.claimId] = entry.items;
          totalLineItems += entry.items.length;
        }
      }
    }
  }

  const now = new Date();
  const dateStamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(now.getDate()).padStart(2, '0')}`;
  const fileName = `ESI_IP_MR_Ledger_Full_Backup_${dateStamp}.json`;

  const payload = {
    schemaVersion: 1,
    exportedAt: now.toISOString(),
    exportedBy: actor.displayName || actor.username,
    counts: {
      claims: claims.length,
      lineItems: totalLineItems,
      dcBills: dcBills.length,
      paymentPrints: paymentPrints.length,
      ipBankAccounts: ipBankAccounts.length,
      officeBills: officeBills.length,
      officePayees: officePayees.length,
    },
    collections: {
      claims,
      lineItemsByClaimId,
      dcBills,
      paymentPrints,
      ipBankAccounts,
      officeBills,
      officePayees,
    },
  };

  onStatus?.('Preparing backup file download...');
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);

  return {
    fileName,
    counts: payload.counts,
  };
}
