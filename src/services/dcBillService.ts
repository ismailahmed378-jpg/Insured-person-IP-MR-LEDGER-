import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  DcBillExtraLine,
  DcBillRecord,
  DcBillRowState,
  DcBillSettlementEntry,
  DcSplitColumn,
  formatSlashDate,
  getDcFinancialYearShort,
  StaffPublic,
} from '../types/claims';
import { allocateNextSequence } from './sequenceAndDuplicateService';
import { syncPublicStatusDcBillForClaims } from './publicStatusService';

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

export function computeNextDcBillNumber(
  existingBills: DcBillRecord[],
  date = new Date()
): { dcBillNumber: string; dcBillSeq: number; financialYearShort: string } {
  const fyShort = getDcFinancialYearShort(date);
  let maxSeq = 0;
  for (const b of existingBills) {
    if (
      b.financialYearShort === fyShort &&
      typeof b.dcBillSeq === 'number' &&
      Number.isFinite(b.dcBillSeq)
    ) {
      if (b.dcBillSeq > maxSeq) maxSeq = b.dcBillSeq;
    }
    const match = /^(\d{1,5})\/(\d{4}-\d{2})$/.exec(
      (b.dcBillNumber || '').trim()
    );
    if (match && match[2] === fyShort) {
      const parsedSeq = parseInt(match[1], 10);
      if (Number.isFinite(parsedSeq) && parsedSeq > maxSeq) {
        maxSeq = parsedSeq;
      }
    }
  }
  const nextSeq = Math.max(1, Math.min(99999, Math.floor(maxSeq) + 1));
  const padded = String(nextSeq).padStart(2, '0');
  return {
    dcBillNumber: `${padded}/${fyShort}`,
    dcBillSeq: nextSeq,
    financialYearShort: fyShort,
  };
}

export function parseDcSplitColumns(json?: string): DcSplitColumn[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (c): c is DcSplitColumn =>
          Boolean(c) &&
          typeof c.id === 'string' &&
          typeof c.label === 'string'
      )
      .map((c) => ({
        id: c.id,
        label: c.label,
        ...(c.kind === 'billType'
          ? { kind: 'billType' as const }
          : c.kind === 'sanction'
            ? { kind: 'sanction' as const }
            : {}),
      }))
      .slice(0, 12);
  } catch {
    return [];
  }
}

function sanitizeExtraLines(raw: unknown): DcBillExtraLine[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned = raw
    .filter((ln): ln is Record<string, unknown> => Boolean(ln) && typeof ln === 'object')
    .map((ln, idx) => ({
      id: typeof ln.id === 'string' && ln.id.trim() ? ln.id : `line_${idx}`,
      ...(typeof ln.billNumber === 'string'
        ? { billNumber: ln.billNumber.slice(0, 60) }
        : {}),
      ...(typeof ln.billDate === 'string'
        ? { billDate: ln.billDate.slice(0, 20) }
        : {}),
      billType: typeof ln.billType === 'string' ? ln.billType.slice(0, 80) : '',
      sanctionAmount:
        typeof ln.sanctionAmount === 'string' || typeof ln.sanctionAmount === 'number'
          ? String(ln.sanctionAmount).replace(/[^0-9.]/g, '').slice(0, 20)
          : '',
    }))
    .slice(0, 29);
  return cleaned.length > 0 ? cleaned : undefined;
}

export function parseDcRows(json?: string): Record<string, DcBillRowState> {
  if (!json) return {};
  try {
    const parsed = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object') return {};
    if (Array.isArray(parsed)) {
      const map: Record<string, DcBillRowState> = {};
      for (const item of parsed) {
        if (item && typeof item.claimId === 'string') {
          const extraLines = sanitizeExtraLines(item.extraLines);
          map[item.claimId] = {
            claimId: item.claimId,
            sanctionAmount: String(item.sanctionAmount ?? item.sanctionedAmount ?? ''),
            ipAltName:
              typeof item.ipAltName === 'string' ? item.ipAltName : undefined,
            patientName:
              typeof item.patientName === 'string'
                ? item.patientName.slice(0, 120)
                : undefined,
            billNumber:
              typeof item.billNumber === 'string'
                ? item.billNumber.slice(0, 60)
                : undefined,
            billDate:
              typeof item.billDate === 'string'
                ? item.billDate.slice(0, 20)
                : undefined,
            billTypeOverride:
              typeof item.billTypeOverride === 'string'
                ? item.billTypeOverride
                : undefined,
            ...(extraLines ? { extraLines } : {}),
            splits:
              item.splits && typeof item.splits === 'object' ? item.splits : {},
          };
        }
      }
      return map;
    }
    const objMap: Record<string, DcBillRowState> = {};
    for (const [k, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (!val || typeof val !== 'object') continue;
      const item = val as Record<string, unknown>;
      const extraLines = sanitizeExtraLines(item.extraLines);
      objMap[k] = {
        claimId: typeof item.claimId === 'string' ? item.claimId : k,
        sanctionAmount: String(item.sanctionAmount ?? item.sanctionedAmount ?? ''),
        ipAltName:
          typeof item.ipAltName === 'string' ? item.ipAltName : undefined,
        patientName:
          typeof item.patientName === 'string'
            ? item.patientName.slice(0, 120)
            : undefined,
        billNumber:
          typeof item.billNumber === 'string'
            ? item.billNumber.slice(0, 60)
            : undefined,
        billDate:
          typeof item.billDate === 'string'
            ? item.billDate.slice(0, 20)
            : undefined,
        billTypeOverride:
          typeof item.billTypeOverride === 'string'
            ? item.billTypeOverride
            : undefined,
        ...(extraLines ? { extraLines } : {}),
        splits:
          item.splits && typeof item.splits === 'object'
            ? (item.splits as Record<string, string>)
            : {},
      };
    }
    return objMap;
  } catch {
    return {};
  }
}

function parseDcAmountNum(raw: unknown): number {
  if (raw === undefined || raw === null) return 0;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  }
  const cleaned = String(raw)
    .replace(/₹|Rs\.?|INR/gi, '')
    .replace(/,/g, '')
    .replace(/\s+/g, '')
    .trim();
  if (!cleaned) return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Computes the total sanctioned amount for one claim inside a DC Bill row,
 * summing the main voucher row plus any split sub-bill (`extraLines`) rows.
 */
export function computeDcBillRowSanctionSum(
  row: DcBillRowState | undefined
): number {
  if (!row) return 0;
  let sum = parseDcAmountNum(row.sanctionAmount);
  if (Array.isArray(row.extraLines)) {
    for (const ln of row.extraLines) {
      sum += parseDcAmountNum(ln.sanctionAmount);
    }
  }
  return Math.max(0, Math.min(10000000, Math.round(sum * 100) / 100));
}

/** Extracts a map of claimId -> sanctioned total from saved `dcBills.rowsJson` (array or object format). */
export function extractDcBillSanctionMapFromRowsJson(
  rowsJson?: string
): Map<string, number> {
  const out = new Map<string, number>();
  const rowsMap = parseDcRows(rowsJson);
  for (const [claimId, row] of Object.entries(rowsMap)) {
    if (!claimId) continue;
    const total = computeDcBillRowSanctionSum(row);
    if (total > 0) {
      out.set(claimId, total);
    }
  }
  return out;
}

export function parseIncludedClaimIds(json?: string): string[] | null {
  if (!json) return null;
  try {
    const parsed = JSON.parse(json);
    if (!Array.isArray(parsed)) return null;
    return parsed.filter((id): id is string => typeof id === 'string');
  } catch {
    return null;
  }
}

const DC_BILLS_CACHE_TTL_MS = 60_000;
const dcBillsFyCache = new Map<
  string,
  { data: DcBillRecord[]; fetchedAt: number }
>();
const dcBillsFyInFlight = new Map<string, Promise<DcBillRecord[]>>();
let dcBillsCacheVersion = 0;

function getDefaultDcFyShorts(date = new Date()): string[] {
  const startY =
    date.getMonth() >= 3 ? date.getFullYear() : date.getFullYear() - 1;
  const curr = `${startY}-${String((startY + 1) % 100).padStart(2, '0')}`;
  const prevY = startY - 1;
  const prev = `${prevY}-${String((prevY + 1) % 100).padStart(2, '0')}`;
  return [curr, prev];
}

function normalizeFyShort(fy?: string): string | null {
  const raw = (fy || '').trim();
  if (/^\d{4}-\d{2}$/.test(raw)) return raw;
  const longMatch = /^(\d{4})-(\d{4})$/.exec(raw);
  if (longMatch) {
    return `${longMatch[1]}-${longMatch[2].slice(-2)}`;
  }
  return null;
}

function sortDcBillsDesc(rows: DcBillRecord[]): DcBillRecord[] {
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
    return (b.dcBillSeq || 0) - (a.dcBillSeq || 0);
  });
  return rows;
}

export function invalidateDcBillsCache(): void {
  dcBillsCacheVersion += 1;
  dcBillsFyCache.clear();
  dcBillsFyInFlight.clear();
}

async function fetchDcBillsForSingleFy(
  fyShort: string,
  forceRefresh: boolean
): Promise<DcBillRecord[]> {
  if (!forceRefresh) {
    const hit = dcBillsFyCache.get(fyShort);
    if (hit && Date.now() - hit.fetchedAt < DC_BILLS_CACHE_TTL_MS) {
      return hit.data;
    }
    const existing = dcBillsFyInFlight.get(fyShort);
    if (existing) return existing;
  }

  const path = 'dcBills';
  const requestVersion = dcBillsCacheVersion;
  const req = (async (): Promise<DcBillRecord[]> => {
    try {
      const snap = await getDocs(
        query(
          collection(db, path),
          where('financialYearShort', '==', fyShort),
          limit(1500)
        )
      );
      const rows = sortDcBillsDesc(
        snap.docs.map((d) => ({ id: d.id, ...d.data() }) as DcBillRecord)
      );
      if (requestVersion === dcBillsCacheVersion) {
        dcBillsFyCache.set(fyShort, { data: rows, fetchedAt: Date.now() });
      }
      return rows;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    } finally {
      if (requestVersion === dcBillsCacheVersion) {
        dcBillsFyInFlight.delete(fyShort);
      }
    }
  })();

  dcBillsFyInFlight.set(fyShort, req);
  return req;
}

export async function fetchDcBills(options?: {
  forceRefresh?: boolean;
  fyShort?: string;
  fyShorts?: string[];
}): Promise<DcBillRecord[]> {
  const forceRefresh = options?.forceRefresh === true;
  const requested = new Set<string>();
  if (options?.fyShort) {
    const norm = normalizeFyShort(options.fyShort);
    if (norm) requested.add(norm);
  }
  if (Array.isArray(options?.fyShorts)) {
    for (const fy of options.fyShorts) {
      const norm = normalizeFyShort(fy);
      if (norm) requested.add(norm);
    }
  }
  const targetFys =
    requested.size > 0
      ? Array.from(requested).slice(0, 12)
      : getDefaultDcFyShorts();

  const batches = await Promise.all(
    targetFys.map((fy) => fetchDcBillsForSingleFy(fy, forceRefresh))
  );
  const byId = new Map<string, DcBillRecord>();
  for (const batch of batches) {
    for (const rec of batch) {
      byId.set(rec.id, rec);
    }
  }
  return sortDcBillsDesc(Array.from(byId.values()));
}

export interface SaveDcBillInput {
  existingId?: string | null;
  dcBillNumber: string;
  dcBillSeq: number;
  financialYearShort: string;
  billDate: string;
  splitColumns: DcSplitColumn[];
  rows: Record<string, DcBillRowState>;
  includedClaimIds: string[];
  grossSanctionTotal: number;
  totalClaimedAmount: number;
  certifications: string;
}

export async function saveDcBill(
  input: SaveDcBillInput,
  actor: StaffPublic
): Promise<string> {
  const safeActor = getSafeActor(actor);
  const inputNumMatch = /^(\d{1,5})\/(\d{4}-\d{2})$/.exec(
    input.dcBillNumber.trim()
  );
  const safeFy = inputNumMatch
    ? inputNumMatch[2]
    : /^[0-9]{4}-[0-9]{2}$/.test(input.financialYearShort)
      ? input.financialYearShort
      : getDcFinancialYearShort();
  let resolvedSeq = Math.max(
    1,
    Math.min(
      99999,
      inputNumMatch
        ? parseInt(inputNumMatch[1], 10)
        : Math.floor(input.dcBillSeq || 1)
    )
  );
  let safeNumber = `${String(resolvedSeq).padStart(2, '0')}/${safeFy}`;
  const safeDate = /^[0-9]{2}\/[0-9]{2}\/[0-9]{4}$/.test(input.billDate.trim())
    ? input.billDate.trim()
    : formatSlashDate();

  // Check fresh DC Bill numbers in the same financial year to prevent concurrent duplicates
  try {
    const existingSnap = await getDocs(
      query(collection(db, 'dcBills'), where('financialYearShort', '==', safeFy))
    );
    let maxExistingSeq = 0;
    let collidesWithOther = false;
    existingSnap.forEach((d) => {
      const data = d.data();
      if (
        typeof data.dcBillSeq === 'number' &&
        Number.isFinite(data.dcBillSeq) &&
        data.dcBillSeq > maxExistingSeq
      ) {
        maxExistingSeq = data.dcBillSeq;
      }
      if (
        d.id !== input.existingId &&
        typeof data.dcBillNumber === 'string' &&
        data.dcBillNumber.trim() === safeNumber
      ) {
        collidesWithOther = true;
      }
    });
    if (collidesWithOther) {
      if (input.existingId) {
        throw new Error(
          `DC Bill number ${safeNumber} is already used by another saved DC Bill.`
        );
      }
      resolvedSeq = Math.max(1, Math.min(99999, Math.floor(maxExistingSeq) + 1));
      safeNumber = `${String(resolvedSeq).padStart(2, '0')}/${safeFy}`;
    }

    // Use atomic counter transaction for brand-new DC Bills so concurrent staff never collide
    if (!input.existingId) {
      try {
        const allocated = await allocateNextSequence({
          kind: 'dc',
          fy: safeFy,
          count: 1,
          seedMinLastSeq: Math.max(maxExistingSeq, collidesWithOther ? 0 : resolvedSeq - 1),
          uid: safeActor.uid,
        });
        if (collidesWithOther || allocated.firstSeq > resolvedSeq) {
          resolvedSeq = allocated.firstSeq;
          safeNumber = `${String(resolvedSeq).padStart(2, '0')}/${safeFy}`;
        }
      } catch {
        // Offline / transient fallback: keep resolvedSeq from existingSnap
      }
    }
  } catch (err) {
    if (
      err instanceof Error &&
      err.message.includes('already used by another saved DC Bill')
    ) {
      throw err;
    }
    // Otherwise ignore transient offline check failure and proceed with provided number
  }
  const safeSeq = resolvedSeq;

  const uniqueClaimIds = Array.from(
    new Set(input.includedClaimIds.filter(Boolean))
  ).slice(0, 200);
  const splitColumnsJson = JSON.stringify(input.splitColumns.slice(0, 12)).slice(
    0,
    4000
  );
  const rowsList = uniqueClaimIds.map(
    (id) => input.rows[id] || { claimId: id, sanctionAmount: '', splits: {} }
  );
  const rowsJson = JSON.stringify(rowsList).slice(0, 200000);
  const includedClaimIdsJson = JSON.stringify(uniqueClaimIds).slice(0, 10000);
  const grossSanctionTotal = Math.max(
    0,
    Math.min(100000000, Math.round((input.grossSanctionTotal || 0) * 100) / 100)
  );
  const totalClaimedAmount = Math.max(
    0,
    Math.min(100000000, Math.round((input.totalClaimedAmount || 0) * 100) / 100)
  );
  const certifications = sanitizeStr(input.certifications, 5000);

  const sanctionByClaimId = extractDcBillSanctionMapFromRowsJson(rowsJson);

  if (input.existingId) {
    const ref = doc(db, 'dcBills', input.existingId);
    try {
      await updateDoc(ref, {
        dcBillNumber: safeNumber,
        dcBillSeq: safeSeq,
        financialYearShort: safeFy,
        billDate: safeDate,
        splitColumnsJson,
        rowsJson,
        includedClaimIdsJson,
        grossSanctionTotal,
        totalClaimedAmount,
        certifications,
        updatedByUid: safeActor.uid,
        updatedByUsername: safeActor.username,
        updatedAt: serverTimestamp(),
      });
      invalidateDcBillsCache();
      try {
        await syncPublicStatusDcBillForClaims(uniqueClaimIds, safeNumber, sanctionByClaimId);
      } catch {
        // Non-blocking mirror sync
      }
      return input.existingId;
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.UPDATE,
        `dcBills/${input.existingId}`
      );
    }
  } else {
    const ref = doc(collection(db, 'dcBills'));
    try {
      await setDoc(ref, {
        dcBillNumber: safeNumber,
        dcBillSeq: safeSeq,
        financialYearShort: safeFy,
        billDate: safeDate,
        splitColumnsJson,
        rowsJson,
        includedClaimIdsJson,
        grossSanctionTotal,
        totalClaimedAmount,
        certifications,
        createdByUid: safeActor.uid,
        createdByUsername: safeActor.username,
        updatedByUid: safeActor.uid,
        updatedByUsername: safeActor.username,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      invalidateDcBillsCache();
      try {
        await syncPublicStatusDcBillForClaims(uniqueClaimIds, safeNumber, sanctionByClaimId);
      } catch {
        // Non-blocking mirror sync
      }
      return ref.id;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `dcBills/${ref.id}`);
    }
  }
}

export function parseSettlementDetails(
  json?: string
): Record<string, DcBillSettlementEntry> {
  if (!json) return {};
  try {
    const parsed = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, DcBillSettlementEntry> = {};
    for (const [claimId, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (!val || typeof val !== 'object') continue;
      const entry = val as Record<string, unknown>;
      out[claimId] = {
        amountSanctionedDate:
          typeof entry.amountSanctionedDate === 'string'
            ? entry.amountSanctionedDate.slice(0, 20)
            : '',
        bankUtrNumber:
          typeof entry.bankUtrNumber === 'string'
            ? entry.bankUtrNumber.slice(0, 80)
            : '',
        updatedAtIso:
          typeof entry.updatedAtIso === 'string'
            ? entry.updatedAtIso.slice(0, 40)
            : undefined,
        updatedByUsername:
          typeof entry.updatedByUsername === 'string'
            ? entry.updatedByUsername.slice(0, 40)
            : undefined,
      };
    }
    return out;
  } catch {
    return {};
  }
}

export async function saveDcBillSettlementDetails(
  bill: DcBillRecord,
  updates: Record<string, { amountSanctionedDate: string; bankUtrNumber: string }>,
  actor: StaffPublic
): Promise<string> {
  const safeActor = getSafeActor(actor);
  const current = parseSettlementDetails(bill.settlementDetailsJson);
  const nowIso = new Date().toISOString().slice(0, 40);
  const merged: Record<string, DcBillSettlementEntry> = { ...current };

  for (const [claimId, entry] of Object.entries(updates)) {
    merged[claimId] = {
      amountSanctionedDate: sanitizeStr(entry.amountSanctionedDate, 20),
      bankUtrNumber: sanitizeStr(entry.bankUtrNumber, 80).toUpperCase(),
      updatedAtIso: nowIso,
      updatedByUsername: safeActor.username,
    };
  }

  const settlementDetailsJson = JSON.stringify(merged).slice(0, 50000);
  const ref = doc(db, 'dcBills', bill.id);
  try {
    await updateDoc(ref, {
      settlementDetailsJson,
      updatedByUid: safeActor.uid,
      updatedByUsername: safeActor.username,
      updatedAt: serverTimestamp(),
    });
    invalidateDcBillsCache();
    return settlementDetailsJson;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `dcBills/${bill.id}`);
  }
}

export async function deleteDcBill(billId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'dcBills', billId));
    invalidateDcBillsCache();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `dcBills/${billId}`);
  }
}
