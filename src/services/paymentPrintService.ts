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
  formatDdMmYyyy,
  getDcFinancialYearShort,
  PaymentPrintRecord,
  PaymentPrintRow,
  StaffPublic,
} from '../types/claims';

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

function buildSafeDocId(letterNumber: string, fyShort: string): string {
  const base = `${letterNumber}_${fyShort}`
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  return base || `PAY_${Date.now()}`;
}

export function parsePaymentPrintRows(json?: string): PaymentPrintRow[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === 'object')
      .map((r, idx) => ({
        slNo: typeof r.slNo === 'string' ? r.slNo : String(idx + 1).padStart(2, '0'),
        dcBillNumber: typeof r.dcBillNumber === 'string' ? r.dcBillNumber : '',
        ipNumber: typeof r.ipNumber === 'string' ? r.ipNumber : '—',
        accountHolderName:
          typeof r.accountHolderName === 'string' ? r.accountHolderName : '—',
        accountNumber: typeof r.accountNumber === 'string' ? r.accountNumber : '—',
        bankName: typeof r.bankName === 'string' ? r.bankName : '',
        branchName: typeof r.branchName === 'string' ? r.branchName : '',
        ifscCode: typeof r.ifscCode === 'string' ? r.ifscCode : '—',
        amount:
          typeof r.amount === 'number' && Number.isFinite(r.amount)
            ? r.amount
            : Number(r.amount) || 0,
      }))
      .slice(0, 500);
  } catch {
    return [];
  }
}

const PAYMENT_PRINTS_CACHE_TTL_MS = 60_000;
const paymentPrintsFyCache = new Map<
  string,
  { data: PaymentPrintRecord[]; fetchedAt: number }
>();
const paymentPrintsFyInFlight = new Map<string, Promise<PaymentPrintRecord[]>>();
let paymentPrintsCacheVersion = 0;

function getDefaultPayFyShorts(date = new Date()): string[] {
  const startY =
    date.getMonth() >= 3 ? date.getFullYear() : date.getFullYear() - 1;
  const curr = `${startY}-${String((startY + 1) % 100).padStart(2, '0')}`;
  const prevY = startY - 1;
  const prev = `${prevY}-${String((prevY + 1) % 100).padStart(2, '0')}`;
  return [curr, prev];
}

function normalizePayFyShort(fy?: string): string | null {
  const raw = (fy || '').trim();
  if (/^\d{4}-\d{2}$/.test(raw)) return raw;
  const longMatch = /^(\d{4})-(\d{4})$/.exec(raw);
  if (longMatch) {
    return `${longMatch[1]}-${longMatch[2].slice(-2)}`;
  }
  return null;
}

function sortPaymentPrintsDesc(rows: PaymentPrintRecord[]): PaymentPrintRecord[] {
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

export function invalidatePaymentPrintsCache(): void {
  paymentPrintsCacheVersion += 1;
  paymentPrintsFyCache.clear();
  paymentPrintsFyInFlight.clear();
}

async function fetchPaymentPrintsForFy(
  fyShort: string,
  forceRefresh: boolean
): Promise<PaymentPrintRecord[]> {
  if (!forceRefresh) {
    const hit = paymentPrintsFyCache.get(fyShort);
    if (hit && Date.now() - hit.fetchedAt < PAYMENT_PRINTS_CACHE_TTL_MS) {
      return hit.data;
    }
    const existing = paymentPrintsFyInFlight.get(fyShort);
    if (existing) return existing;
  }

  const path = 'paymentPrints';
  const requestVersion = paymentPrintsCacheVersion;
  const req = (async (): Promise<PaymentPrintRecord[]> => {
    try {
      const snap = await getDocs(
        query(collection(db, path), where('fyShort', '==', fyShort), limit(1000))
      );
      const rows = sortPaymentPrintsDesc(
        snap.docs.map((d) => ({ id: d.id, ...d.data() }) as PaymentPrintRecord)
      );
      if (requestVersion === paymentPrintsCacheVersion) {
        paymentPrintsFyCache.set(fyShort, { data: rows, fetchedAt: Date.now() });
      }
      return rows;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    } finally {
      if (requestVersion === paymentPrintsCacheVersion) {
        paymentPrintsFyInFlight.delete(fyShort);
      }
    }
  })();

  paymentPrintsFyInFlight.set(fyShort, req);
  return req;
}

export async function fetchPaymentPrints(options?: {
  forceRefresh?: boolean;
  fyShort?: string;
  fyShorts?: string[];
}): Promise<PaymentPrintRecord[]> {
  const forceRefresh = options?.forceRefresh === true;
  const requested = new Set<string>();
  if (options?.fyShort) {
    const norm = normalizePayFyShort(options.fyShort);
    if (norm) requested.add(norm);
  }
  if (Array.isArray(options?.fyShorts)) {
    for (const fy of options.fyShorts) {
      const norm = normalizePayFyShort(fy);
      if (norm) requested.add(norm);
    }
  }
  const targetFys =
    requested.size > 0
      ? Array.from(requested).slice(0, 12)
      : getDefaultPayFyShorts();

  const batches = await Promise.all(
    targetFys.map((fy) => fetchPaymentPrintsForFy(fy, forceRefresh))
  );
  const byId = new Map<string, PaymentPrintRecord>();
  for (const batch of batches) {
    for (const rec of batch) {
      byId.set(rec.id, rec);
    }
  }
  return sortPaymentPrintsDesc(Array.from(byId.values()));
}

export interface SavePaymentPrintInput {
  existingId?: string | null;
  letterNumber: string;
  letterSeq: number;
  fyShort: string;
  letterDate: string;
  paperSize: 'a4' | 'legal' | 'a5' | 'letter';
  orientation: 'portrait' | 'landscape';
  rows: PaymentPrintRow[];
  includedDcBillIds: string[];
  includedClaimIds: string[];
  totalAmount: number;
}

export async function savePaymentPrint(
  input: SavePaymentPrintInput,
  actor: StaffPublic
): Promise<string> {
  const safeActor = getSafeActor(actor);
  const rawFy = sanitizeStr(input.fyShort, 10);
  const safeFy = /^[0-9]{4}-[0-9]{2}$/.test(rawFy)
    ? rawFy
    : getDcFinancialYearShort();
  const safeSeq = Math.max(
    1,
    Math.min(99999, Math.floor(Number(input.letterSeq) || 1))
  );
  const rawLetterNo = sanitizeStr(input.letterNumber, 80);
  const safeLetterNo =
    rawLetterNo.length >= 3 ? rawLetterNo : `ESID BELAWADI/${safeSeq}/${safeFy}`;
  const rawDate = sanitizeStr(input.letterDate, 20);
  const safeDate = rawDate.length >= 8 ? rawDate : formatDdMmYyyy();
  const safePaper: SavePaymentPrintInput['paperSize'] = (
    ['a4', 'legal', 'a5', 'letter'] as const
  ).includes(input.paperSize)
    ? input.paperSize
    : 'a4';
  const safeOrientation: SavePaymentPrintInput['orientation'] =
    input.orientation === 'landscape' ? 'landscape' : 'portrait';

  const trimmedRows = input.rows.slice(0, 500).map((r, idx) => ({
    slNo: sanitizeStr(r.slNo || String(idx + 1).padStart(2, '0'), 10),
    dcBillNumber: sanitizeStr(r.dcBillNumber, 40),
    ipNumber: sanitizeStr(r.ipNumber, 60),
    accountHolderName: sanitizeStr(r.accountHolderName, 140),
    accountNumber: sanitizeStr(r.accountNumber, 40),
    bankName: sanitizeStr(r.bankName, 120),
    branchName: sanitizeStr(r.branchName, 120),
    ifscCode: sanitizeStr(r.ifscCode, 20).toUpperCase(),
    amount: Math.max(0, Math.min(100000000, Math.round((r.amount || 0) * 100) / 100)),
  }));

  const rowsJson = JSON.stringify(trimmedRows).slice(0, 200000);
  const includedDcBillIdsJson = JSON.stringify(
    Array.from(new Set(input.includedDcBillIds)).slice(0, 200)
  ).slice(0, 10000);
  const includedClaimIdsJson = JSON.stringify(
    Array.from(new Set(input.includedClaimIds)).slice(0, 400)
  ).slice(0, 10000);
  const totalAmount = Math.max(
    0,
    Math.min(100000000, Math.round((input.totalAmount || 0) * 100) / 100)
  );
  const printedAtIso = new Date().toISOString().slice(0, 40);

  if (input.existingId) {
    const safeId = input.existingId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
    if (safeId) {
      const ref = doc(db, 'paymentPrints', safeId);
      try {
        await updateDoc(ref, {
          letterNumber: safeLetterNo,
          letterSeq: safeSeq,
          fyShort: safeFy,
          letterDate: safeDate,
          paperSize: safePaper,
          orientation: safeOrientation,
          rowsJson,
          includedDcBillIdsJson,
          includedClaimIdsJson,
          rowCount: trimmedRows.length,
          totalAmount,
          printedAtIso,
          updatedByUid: safeActor.uid,
          updatedByUsername: safeActor.username,
          updatedAt: serverTimestamp(),
        });
        invalidatePaymentPrintsCache();
        return safeId;
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `paymentPrints/${safeId}`);
      }
    }
  }

  const docId = buildSafeDocId(safeLetterNo, safeFy);
  const ref = doc(db, 'paymentPrints', docId);
  try {
    await setDoc(ref, {
      letterNumber: safeLetterNo,
      letterSeq: safeSeq,
      fyShort: safeFy,
      letterDate: safeDate,
      paperSize: safePaper,
      orientation: safeOrientation,
      rowsJson,
      includedDcBillIdsJson,
      includedClaimIdsJson,
      rowCount: trimmedRows.length,
      totalAmount,
      printedAtIso,
      createdByUid: safeActor.uid,
      createdByUsername: safeActor.username,
      updatedByUid: safeActor.uid,
      updatedByUsername: safeActor.username,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    invalidatePaymentPrintsCache();
    return docId;
  } catch {
    // If doc already exists (same letterNumber printed again), update instead
    try {
      await updateDoc(ref, {
        letterNumber: safeLetterNo,
        letterSeq: safeSeq,
        fyShort: safeFy,
        letterDate: safeDate,
        paperSize: safePaper,
        orientation: safeOrientation,
        rowsJson,
        includedDcBillIdsJson,
        includedClaimIdsJson,
        rowCount: trimmedRows.length,
        totalAmount,
        printedAtIso,
        updatedByUid: safeActor.uid,
        updatedByUsername: safeActor.username,
        updatedAt: serverTimestamp(),
      });
      invalidatePaymentPrintsCache();
      return docId;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `paymentPrints/${docId}`);
    }
  }
}

export async function deletePaymentPrint(printId: string): Promise<void> {
  const path = `paymentPrints/${printId}`;
  try {
    await deleteDoc(doc(db, 'paymentPrints', printId));
    invalidatePaymentPrintsCache();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
