import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  formatDdMmYyyy,
  getDcFinancialYearShort,
  StaffPublic,
} from '../types/claims';

export interface IpBillBookSnapshotRow {
  rowKey: string;
  fyKey: string;
  sNo: string;
  sNoNumeric: number;
  claimId: string;
  billId: string;
  dcBillNumber: string;
  dcBillDate: string;
  billReceiveNo: string;
  billReceivedDate: string;
  mobileNumber: string;
  insuredPersonName: string;
  insuranceNumber: string;
  relativeToIp: string;
  billType: string;
  claimedAmount: number;
  sanctionedAmount: number;
  sendForPaymentDate: string;
  bankName: string;
  branchName: string;
  paymentUtrNo: string;
  paymentDate: string;
  isAbove10k: boolean;
}

export interface IpBillBookSnapshotGroup {
  billId: string;
  fyKey: string;
  dcBillNumber: string;
  dcBillDate: string;
  totalBillCount: number;
  rows: IpBillBookSnapshotRow[];
  subtotalClaimed: number;
  subtotalSanctioned: number;
}

export interface IpBillBookPrintRecord {
  id: string;
  printRef: string;
  printSeq: number;
  fyShort: string;
  printDate: string;
  paperSize: 'a4' | 'legal' | 'a5' | 'letter';
  orientation: 'portrait' | 'landscape';
  dcBillNumbersJson: string;
  includedDcBillIdsJson: string;
  includedClaimIdsJson: string;
  groupsJson: string;
  dcBillCount: number;
  rowCount: number;
  totalClaimedAmount: number;
  totalSanctionedAmount: number;
  printedAtIso: string;
  createdByUid: string;
  createdByUsername: string;
  updatedByUid: string;
  updatedByUsername: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

const CACHE_TTL_MS = 60_000;
const fyCache = new Map<
  string,
  { data: IpBillBookPrintRecord[]; fetchedAt: number }
>();
const fyInFlight = new Map<string, Promise<IpBillBookPrintRecord[]>>();
let cacheVersion = 0;

function getDefaultBookFyShorts(date = new Date()): string[] {
  const startY =
    date.getMonth() >= 3 ? date.getFullYear() : date.getFullYear() - 1;
  const curr = `${startY}-${String((startY + 1) % 100).padStart(2, '0')}`;
  const prevY = startY - 1;
  const prev = `${prevY}-${String((prevY + 1) % 100).padStart(2, '0')}`;
  return [curr, prev];
}

function normalizeBookFyShort(fy?: string): string | null {
  const raw = (fy || '').trim();
  if (/^\d{4}-\d{2}$/.test(raw)) return raw;
  const longMatch = /^(\d{4})-(\d{4})$/.exec(raw);
  if (longMatch) {
    return `${longMatch[1]}-${longMatch[2].slice(-2)}`;
  }
  return null;
}

function sortBookPrintsDesc(
  rows: IpBillBookPrintRecord[]
): IpBillBookPrintRecord[] {
  rows.sort((a, b) => {
    const ta =
      a.updatedAt && typeof a.updatedAt.toMillis === 'function'
        ? a.updatedAt.toMillis()
        : 0;
    const tb =
      b.updatedAt && typeof b.updatedAt.toMillis === 'function'
        ? b.updatedAt.toMillis()
        : 0;
    if (tb !== ta) return tb - ta;
    return (b.printedAtIso || '').localeCompare(a.printedAtIso || '');
  });
  return rows;
}

export function invalidateIpBillBookPrintsCache(): void {
  cacheVersion += 1;
  fyCache.clear();
  fyInFlight.clear();
}

function sanitizeStr(val: string, max: number): string {
  return (val ?? '').trim().slice(0, max);
}

function getSafeActor(actor: StaffPublic): { uid: string; username: string } {
  const uid = auth.currentUser?.uid || actor.uid;
  const rawUser = sanitizeStr(actor.username || '', 40);
  return {
    uid,
    username: rawUser.length >= 2 ? rawUser : 'staff',
  };
}

export function parseIpBillBookIdList(json?: string): string[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is string => typeof x === 'string' && x.length > 0);
  } catch {
    return [];
  }
}

export function parseIpBillBookGroups(json?: string): IpBillBookSnapshotGroup[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (g): g is IpBillBookSnapshotGroup =>
        Boolean(g) && typeof g === 'object' && Array.isArray(g.rows)
    );
  } catch {
    return [];
  }
}

async function fetchIpBillBookPrintsForFy(
  fyShort: string,
  forceRefresh: boolean
): Promise<IpBillBookPrintRecord[]> {
  if (!forceRefresh) {
    const hit = fyCache.get(fyShort);
    if (hit && Date.now() - hit.fetchedAt < CACHE_TTL_MS) {
      return hit.data;
    }
    const existing = fyInFlight.get(fyShort);
    if (existing) return existing;
  }

  const path = 'ipBillBookPrints';
  const reqVersion = cacheVersion;
  const req = (async (): Promise<IpBillBookPrintRecord[]> => {
    try {
      const snap = await getDocs(
        query(collection(db, path), where('fyShort', '==', fyShort), limit(1000))
      );
      const rows = sortBookPrintsDesc(
        snap.docs.map(
          (d) => ({ id: d.id, ...d.data() }) as IpBillBookPrintRecord
        )
      );
      if (reqVersion === cacheVersion) {
        fyCache.set(fyShort, { data: rows, fetchedAt: Date.now() });
      }
      return rows;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    } finally {
      if (reqVersion === cacheVersion) {
        fyInFlight.delete(fyShort);
      }
    }
  })();

  fyInFlight.set(fyShort, req);
  return req;
}

export async function fetchIpBillBookPrints(options?: {
  forceRefresh?: boolean;
  fyShort?: string;
  fyShorts?: string[];
}): Promise<IpBillBookPrintRecord[]> {
  const forceRefresh = options?.forceRefresh === true;
  const requested = new Set<string>();
  if (options?.fyShort) {
    const norm = normalizeBookFyShort(options.fyShort);
    if (norm) requested.add(norm);
  }
  if (Array.isArray(options?.fyShorts)) {
    for (const fy of options.fyShorts) {
      const norm = normalizeBookFyShort(fy);
      if (norm) requested.add(norm);
    }
  }
  const targetFys =
    requested.size > 0
      ? Array.from(requested).slice(0, 12)
      : getDefaultBookFyShorts();

  const batches = await Promise.all(
    targetFys.map((fy) => fetchIpBillBookPrintsForFy(fy, forceRefresh))
  );
  const byId = new Map<string, IpBillBookPrintRecord>();
  for (const batch of batches) {
    for (const rec of batch) {
      byId.set(rec.id, rec);
    }
  }
  return sortBookPrintsDesc(Array.from(byId.values()));
}

export async function saveIpBillBookPrint(
  input: {
    fyShort: string;
    paperSize: 'a4' | 'legal' | 'a5' | 'letter';
    orientation: 'portrait' | 'landscape';
    groups: IpBillBookSnapshotGroup[];
    totalClaimedAmount: number;
    totalSanctionedAmount: number;
    existingPrints: IpBillBookPrintRecord[];
  },
  actor: StaffPublic
): Promise<IpBillBookPrintRecord> {
  const safeActor = getSafeActor(actor);
  const rawFy = sanitizeStr(input.fyShort, 10);
  const safeFy = /^[0-9]{4}-[0-9]{2}$/.test(rawFy)
    ? rawFy
    : getDcFinancialYearShort();

  const maxSeqForFy = input.existingPrints
    .filter((p) => p.fyShort === safeFy)
    .reduce((max, p) => Math.max(max, Number(p.printSeq) || 0), 0);
  const nextSeq = Math.max(1, Math.min(99999, maxSeqForFy + 1));
  const seqStr = String(nextSeq).padStart(2, '0');
  const printRef = `IPBB/${seqStr}/${safeFy}`;
  const printDate = formatDdMmYyyy();
  const printedAtIso = new Date().toISOString().slice(0, 40);

  const dcBillNumbers = Array.from(
    new Set(input.groups.map((g) => g.dcBillNumber).filter(Boolean))
  );
  const includedDcBillIds = Array.from(
    new Set(input.groups.map((g) => g.billId).filter(Boolean))
  );
  const includedClaimIds = Array.from(
    new Set(input.groups.flatMap((g) => g.rows.map((r) => r.claimId)).filter(Boolean))
  );
  const rowCount = input.groups.reduce((acc, g) => acc + g.rows.length, 0);

  const safePaper = (['a4', 'legal', 'a5', 'letter'] as const).includes(
    input.paperSize
  )
    ? input.paperSize
    : 'a4';
  const safeOrientation: 'portrait' | 'landscape' =
    input.orientation === 'landscape' ? 'landscape' : 'portrait';

  const safeGroupsJson = JSON.stringify(input.groups).slice(0, 200000);
  const docId = `IPBB_${safeFy.replace(/[^A-Z0-9-]/g, '')}_${seqStr}_${Date.now()
    .toString(36)
    .toUpperCase()}`.slice(0, 100);

  const payload = {
    printRef,
    printSeq: nextSeq,
    fyShort: safeFy,
    printDate,
    paperSize: safePaper,
    orientation: safeOrientation,
    dcBillNumbersJson: JSON.stringify(dcBillNumbers).slice(0, 10000),
    includedDcBillIdsJson: JSON.stringify(includedDcBillIds).slice(0, 10000),
    includedClaimIdsJson: JSON.stringify(includedClaimIds).slice(0, 10000),
    groupsJson: safeGroupsJson,
    dcBillCount: Math.min(500, includedDcBillIds.length),
    rowCount: Math.min(2000, rowCount),
    totalClaimedAmount: Math.max(
      0,
      Math.min(100000000, Math.round((input.totalClaimedAmount || 0) * 100) / 100)
    ),
    totalSanctionedAmount: Math.max(
      0,
      Math.min(100000000, Math.round((input.totalSanctionedAmount || 0) * 100) / 100)
    ),
    printedAtIso,
    createdByUid: safeActor.uid,
    createdByUsername: safeActor.username,
    updatedByUid: safeActor.uid,
    updatedByUsername: safeActor.username,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const ref = doc(db, 'ipBillBookPrints', docId);
  try {
    await setDoc(ref, payload);
    invalidateIpBillBookPrintsCache();
    return {
      id: docId,
      ...payload,
      createdAt: undefined,
      updatedAt: undefined,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `ipBillBookPrints/${docId}`);
  }
}

export async function deleteIpBillBookPrint(printId: string): Promise<void> {
  const path = `ipBillBookPrints/${printId}`;
  try {
    await deleteDoc(doc(db, 'ipBillBookPrints', printId));
    invalidateIpBillBookPrintsCache();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
