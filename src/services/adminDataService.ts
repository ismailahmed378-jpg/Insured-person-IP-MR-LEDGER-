import {
  collection,
  doc,
  getCountFromServer,
  getDocs,
  getDocsFromServer,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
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
  | 'ipBillBookPrints'
  | 'ipBankAccounts'
  | 'officeBills'
  | 'officePayees'
  | 'localDrafts'
  | 'all';

export interface DataCollectionCounts {
  claims: number;
  dcBills: number;
  paymentPrints: number;
  ipBillBookPrints: number;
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
  deletedIpBillBookPrints: number;
  deletedIpBankAccounts: number;
  deletedOfficeBills: number;
  deletedOfficePayees: number;
  clearedLocalKeys: number;
}

export interface AdminBackupCounts {
  claims: number;
  lineItems: number;
  dcBills: number;
  paymentPrints: number;
  ipBillBookPrints: number;
  ipBankAccounts: number;
  officeBills: number;
  officePayees: number;
}

export interface AdminBackupResult {
  fileName: string;
  counts: AdminBackupCounts;
}

export interface AdminRestoreResult {
  restored: number;
  updated: number;
  skipped: number;
  failed: number;
  byCollection: Record<string, number>;
}

const DELETE_BATCH_LIMIT = 100;
const CLAIMS_DELETE_BATCH_LIMIT = 50;

function pauseBrief(ms = 60): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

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
    ipBillBookPrints,
    ipBankAccounts,
    officeBills,
    officePayees,
  ] = await Promise.all([
    countCollectionSafe('claims'),
    countCollectionSafe('dcBills'),
    countCollectionSafe('paymentPrints'),
    countCollectionSafe('ipBillBookPrints'),
    countCollectionSafe('ipBankAccounts'),
    countCollectionSafe('officeBills'),
    countCollectionSafe('officePayees'),
  ]);
  return {
    claims,
    dcBills,
    paymentPrints,
    ipBillBookPrints,
    ipBankAccounts,
    officeBills,
    officePayees,
    localDrafts: getLocalDraftKeys().length,
  };
}

async function fetchDocsForDelete(
  collectionPath: string,
  batchLimit: number
) {
  const q = query(collection(db, collectionPath), limit(batchLimit));
  try {
    return await getDocsFromServer(q);
  } catch (err) {
    if (isOfflineFirestoreError(err)) {
      return getDocs(q);
    }
    throw err;
  }
}

async function deleteCollectionInBatches(
  collectionPath: string,
  onProgress?: (deletedSoFar: number) => void,
  batchLimit = DELETE_BATCH_LIMIT
): Promise<number> {
  let totalDeleted = 0;
  while (true) {
    let snap;
    try {
      snap = await fetchDocsForDelete(collectionPath, batchLimit);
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

    if (snap.size < batchLimit) break;
    await pauseBrief(60);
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
      snap = await fetchDocsForDelete('claims', CLAIMS_DELETE_BATCH_LIMIT);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'claims');
    }
    if (snap.empty) break;

    // Delete lineItems subcollections FIRST so existsParentClaim(claimId) remains true in rules
    for (const claimDoc of snap.docs) {
      const lineItemsPath = `claims/${claimDoc.id}/lineItems`;
      const removedItems = await deleteCollectionInBatches(
        lineItemsPath,
        undefined,
        DELETE_BATCH_LIMIT
      );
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

    if (snap.size < CLAIMS_DELETE_BATCH_LIMIT) break;
    await pauseBrief(80);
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
    deletedIpBillBookPrints: 0,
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

  if (target === 'ipBillBookPrints' || target === 'all') {
    onStatus?.('Clearing printed MR IP Bill Book copies...');
    result.deletedIpBillBookPrints = await deleteCollectionInBatches(
      'ipBillBookPrints',
      (n) => onStatus?.(`Deleted ${n} IP Bill Book print(s)...`)
    );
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

  onStatus?.('Reading claims, DC Bills, Payment letters, Bill Book prints, Bank records & Office Bills...');
  const [
    claims,
    dcBills,
    paymentPrints,
    ipBillBookPrints,
    ipBankAccounts,
    officeBills,
    officePayees,
  ] = await Promise.all([
    fetchCollectionDocsForBackup('claims'),
    fetchCollectionDocsForBackup('dcBills'),
    fetchCollectionDocsForBackup('paymentPrints'),
    fetchCollectionDocsForBackup('ipBillBookPrints'),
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
    schemaVersion: 2,
    exportedAt: now.toISOString(),
    exportedBy: actor.displayName || actor.username,
    counts: {
      claims: claims.length,
      lineItems: totalLineItems,
      dcBills: dcBills.length,
      paymentPrints: paymentPrints.length,
      ipBillBookPrints: ipBillBookPrints.length,
      ipBankAccounts: ipBankAccounts.length,
      officeBills: officeBills.length,
      officePayees: officePayees.length,
    },
    collections: {
      claims,
      lineItemsByClaimId,
      dcBills,
      paymentPrints,
      ipBillBookPrints,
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

interface RawBackupDoc {
  id: string;
  data: Record<string, unknown>;
}

function asBackupDocList(raw: unknown): RawBackupDoc[] {
  if (!Array.isArray(raw)) return [];
  const out: RawBackupDoc[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as { id?: unknown; data?: unknown };
    if (
      typeof obj.id === 'string' &&
      /^[a-zA-Z0-9_-]{1,128}$/.test(obj.id) &&
      obj.data &&
      typeof obj.data === 'object' &&
      !Array.isArray(obj.data)
    ) {
      out.push({ id: obj.id, data: obj.data as Record<string, unknown> });
    }
  }
  return out;
}

export async function parseAdminBackupPreview(
  file: File
): Promise<{ exportedAt: string; exportedBy: string; counts: AdminBackupCounts }> {
  const text = await file.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Selected file is not a valid JSON backup.');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid backup structure.');
  }
  const obj = parsed as {
    exportedAt?: unknown;
    exportedBy?: unknown;
    collections?: Record<string, unknown>;
  };
  if (!obj.collections || typeof obj.collections !== 'object') {
    throw new Error('This file does not contain ESI IP MR Ledger backup collections.');
  }
  const col = obj.collections;
  const lineItemsMap =
    col.lineItemsByClaimId && typeof col.lineItemsByClaimId === 'object'
      ? (col.lineItemsByClaimId as Record<string, unknown>)
      : {};
  let lineItems = 0;
  for (const arr of Object.values(lineItemsMap)) {
    lineItems += asBackupDocList(arr).length;
  }
  return {
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : '',
    exportedBy: typeof obj.exportedBy === 'string' ? obj.exportedBy : '',
    counts: {
      claims: asBackupDocList(col.claims).length,
      lineItems,
      dcBills: asBackupDocList(col.dcBills).length,
      paymentPrints: asBackupDocList(col.paymentPrints).length,
      ipBillBookPrints: asBackupDocList(col.ipBillBookPrints).length,
      ipBankAccounts: asBackupDocList(col.ipBankAccounts).length,
      officeBills: asBackupDocList(col.officeBills).length,
      officePayees: asBackupDocList(col.officePayees).length,
    },
  };
}

export async function restoreAdminBackupJson(
  actor: StaffPublic,
  file: File,
  options: { overwriteExisting?: boolean } = {},
  onStatus?: (message: string) => void
): Promise<AdminRestoreResult> {
  assertAdmin(actor);
  const overwriteExisting = Boolean(options.overwriteExisting);
  const uid = auth.currentUser?.uid || actor.uid;
  const username = actor.username || 'admin';

  const text = await file.text();
  let parsed: { collections?: Record<string, unknown> };
  try {
    parsed = JSON.parse(text) as { collections?: Record<string, unknown> };
  } catch {
    throw new Error('Selected file is not a valid JSON backup.');
  }
  if (!parsed?.collections || typeof parsed.collections !== 'object') {
    throw new Error('This file does not contain valid backup collections.');
  }

  const result: AdminRestoreResult = {
    restored: 0,
    updated: 0,
    skipped: 0,
    failed: 0,
    byCollection: {},
  };

  const restoreSimpleCollection = async (
    name: string,
    docs: RawBackupDoc[],
    mode: 'owner_created' | 'claim'
  ) => {
    if (docs.length === 0) return;
    onStatus?.(`Checking existing ${name} (${docs.length} in backup)...`);
    const existingSnap = await getDocs(collection(db, name));
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));
    let countOk = 0;

    for (let i = 0; i < docs.length; i += 1) {
      const entry = docs[i];
      const isExisting = existingIds.has(entry.id);
      if (isExisting && !overwriteExisting) {
        result.skipped += 1;
        continue;
      }
      if ((i + 1) % 10 === 0 || i === docs.length - 1) {
        onStatus?.(`Restoring ${name} (${i + 1} / ${docs.length})...`);
      }
      try {
        const ref = doc(db, name, entry.id);
        const clean = { ...entry.data };
        if (isExisting) {
          delete clean.createdAt;
          delete clean.createdByUid;
          delete clean.createdByUsername;
          if (mode === 'claim') {
            delete clean.receivedByUid;
            delete clean.serialNumber;
            delete clean.serialSeq;
            delete clean.financialYear;
          }
          if (name === 'ipBankAccounts') {
            delete clean.ipKey;
            delete clean.insuredNumber;
          }
          if (name === 'officePayees') {
            delete clean.payeeId;
          }
          await updateDoc(ref, {
            ...clean,
            ...(mode === 'owner_created'
              ? { updatedByUid: uid, updatedByUsername: username }
              : {}),
            updatedAt: serverTimestamp(),
          });
          result.updated += 1;
        } else {
          const payload: Record<string, unknown> = {
            ...clean,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (mode === 'claim') {
            payload.receivedByUid = uid;
          } else {
            payload.createdByUid = uid;
            payload.updatedByUid = uid;
            if ('createdByUsername' in payload || name !== 'ipBankAccounts') {
              payload.createdByUsername = username;
              payload.updatedByUsername = username;
            }
            if (name === 'ipBankAccounts') {
              payload.createdByUsername = username;
              payload.updatedByUsername = username;
              payload.ipKey = entry.id;
            }
            if (name === 'officePayees') {
              payload.payeeId = entry.id;
            }
          }
          await setDoc(ref, payload);
          result.restored += 1;
        }
        countOk += 1;
      } catch {
        result.failed += 1;
      }
    }
    if (countOk > 0) {
      result.byCollection[name] = countOk;
    }
  };

  const col = parsed.collections;
  await restoreSimpleCollection('ipBankAccounts', asBackupDocList(col.ipBankAccounts), 'owner_created');
  await restoreSimpleCollection('officePayees', asBackupDocList(col.officePayees), 'owner_created');
  await restoreSimpleCollection('claims', asBackupDocList(col.claims), 'claim');

  // Restore claim lineItems after parent claims exist
  const lineItemsMap =
    col.lineItemsByClaimId && typeof col.lineItemsByClaimId === 'object'
      ? (col.lineItemsByClaimId as Record<string, unknown>)
      : {};
  const claimIds = Object.keys(lineItemsMap).filter((id) =>
    /^[a-zA-Z0-9_-]{1,128}$/.test(id)
  );
  if (claimIds.length > 0) {
    let restoredItems = 0;
    for (let i = 0; i < claimIds.length; i += 1) {
      const claimId = claimIds[i];
      const items = asBackupDocList(lineItemsMap[claimId]);
      if (items.length === 0) continue;
      if ((i + 1) % 10 === 0 || i === claimIds.length - 1) {
        onStatus?.(`Restoring bill line items (${i + 1} / ${claimIds.length} claims)...`);
      }
      const existingSnap = await getDocs(collection(db, `claims/${claimId}/lineItems`));
      const existingIds = new Set(existingSnap.docs.map((d) => d.id));
      for (const item of items) {
        const exists = existingIds.has(item.id);
        if (exists && !overwriteExisting) {
          result.skipped += 1;
          continue;
        }
        try {
          const ref = doc(db, `claims/${claimId}/lineItems`, item.id);
          const clean: Record<string, unknown> = { ...item.data, claimId };
          if (exists) {
            delete clean.createdAt;
            delete clean.createdByUid;
            await updateDoc(ref, { ...clean, updatedAt: serverTimestamp() });
            result.updated += 1;
          } else {
            await setDoc(ref, {
              ...clean,
              createdByUid: uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            result.restored += 1;
          }
          restoredItems += 1;
        } catch {
          result.failed += 1;
        }
      }
    }
    if (restoredItems > 0) {
      result.byCollection.lineItems = restoredItems;
    }
  }

  await restoreSimpleCollection('dcBills', asBackupDocList(col.dcBills), 'owner_created');
  await restoreSimpleCollection('paymentPrints', asBackupDocList(col.paymentPrints), 'owner_created');
  await restoreSimpleCollection('ipBillBookPrints', asBackupDocList(col.ipBillBookPrints), 'owner_created');
  await restoreSimpleCollection('officeBills', asBackupDocList(col.officeBills), 'owner_created');

  invalidateDcBillsCache();
  invalidatePaymentPrintsCache();
  invalidateIpBillBookPrintsCache();
  invalidateOfficeBillsCache();
  invalidateOfficePayeesCache();

  return result;
}
