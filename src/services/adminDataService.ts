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
import { invalidatePaymentPrintsCache } from './paymentPrintService';
import { StaffPublic } from '../types/claims';

export type ClearDataTarget =
  | 'claims'
  | 'dcBills'
  | 'paymentPrints'
  | 'ipBankAccounts'
  | 'localDrafts'
  | 'all';

export interface DataCollectionCounts {
  claims: number;
  dcBills: number;
  paymentPrints: number;
  ipBankAccounts: number;
  localDrafts: number;
}

export interface ClearDataResult {
  target: ClearDataTarget;
  deletedClaims: number;
  deletedLineItems: number;
  deletedDcBills: number;
  deletedPaymentPrints: number;
  deletedIpBankAccounts: number;
  clearedLocalKeys: number;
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
  const [claims, dcBills, paymentPrints, ipBankAccounts] = await Promise.all([
    countCollectionSafe('claims'),
    countCollectionSafe('dcBills'),
    countCollectionSafe('paymentPrints'),
    countCollectionSafe('ipBankAccounts'),
  ]);
  return {
    claims,
    dcBills,
    paymentPrints,
    ipBankAccounts,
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

  if (target === 'localDrafts' || target === 'all') {
    onStatus?.('Clearing local drafts...');
    result.clearedLocalKeys = clearLocalDraftStorage();
  }

  return result;
}
