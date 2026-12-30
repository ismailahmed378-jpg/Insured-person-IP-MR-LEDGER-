import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { OFFICE_INFO, StaffPublic, VALIDATION_LIMITS } from '../types/claims';
import {
  DEFAULT_OFFICE_PAYEES,
  formatOfficeMemoDisplay,
  formatRsOffice,
  getCategoryMeta,
  isDoctorSalaryCategory,
  OfficeBillCategory,
  OfficeBillRecord,
  OfficeBillStatus,
  OfficePayee,
  parseMonthKeysJson,
  parseSalaryRowsJson,
} from '../types/officeBills';
import {
  allocateNextSequence,
  getDefaultActiveFyShorts,
} from './sequenceAndDuplicateService';

const CACHE_TTL_MS = 60_000;
const payeesCache: { data: OfficePayee[] | null; at: number } = { data: null, at: 0 };
const billsByFyCache = new Map<string, { data: OfficeBillRecord[]; at: number }>();

export function invalidateOfficeBillsCache(fyShort?: string): void {
  if (fyShort) {
    billsByFyCache.delete(fyShort);
  } else {
    billsByFyCache.clear();
  }
}

export function invalidateOfficePayeesCache(): void {
  payeesCache.data = null;
  payeesCache.at = 0;
}

function cleanStr(val: unknown, max: number): string {
  return typeof val === 'string' ? val.trim().slice(0, max) : '';
}

function cleanIfsc(val: unknown): string {
  return cleanStr(val, 20)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function cleanId(raw: string): string {
  const c = (raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 100);
  return c || `payee_${Date.now()}`;
}

export async function fetchOfficePayees(forceRefresh = false): Promise<OfficePayee[]> {
  if (!forceRefresh && payeesCache.data && Date.now() - payeesCache.at < CACHE_TTL_MS) {
    return payeesCache.data;
  }
  const snap = await getDocs(query(collection(db, 'officePayees'), limit(200)));
  const rows: OfficePayee[] = [];
  snap.forEach((d) => {
    rows.push({ ...(d.data() as OfficePayee), payeeId: d.id });
  });
  const catOrder: Record<OfficeBillCategory, number> = {
    doctor_salary: 0,
    rural_doctor_salary: 1,
    keb: 2,
    rent: 3,
    stationery: 4,
    tds: 5,
  };
  rows.sort((a, b) => {
    const cDiff = (catOrder[a.category] ?? 9) - (catOrder[b.category] ?? 9);
    if (cDiff !== 0) return cDiff;
    return a.nameEn.localeCompare(b.nameEn);
  });
  payeesCache.data = rows;
  payeesCache.at = Date.now();
  return rows;
}

export async function seedDefaultOfficePayees(actor: StaffPublic): Promise<number> {
  let written = 0;
  const existing = await fetchOfficePayees(true);
  const existingIds = new Set(existing.map((p) => p.payeeId));
  for (const seed of DEFAULT_OFFICE_PAYEES) {
    if (existingIds.has(seed.payeeId)) continue;
    await setDoc(doc(db, 'officePayees', seed.payeeId), {
      payeeId: seed.payeeId,
      category: seed.category,
      nameEn: seed.nameEn.slice(0, 140),
      nameKn: seed.nameKn.slice(0, 140),
      bankPayeeName: seed.bankPayeeName.slice(0, 140),
      bankName: seed.bankName.slice(0, 120),
      branchName: seed.branchName.slice(0, 120),
      accountNumber: seed.accountNumber.slice(0, 40),
      ifscCode: cleanIfsc(seed.ifscCode),
      fixedMonthlyAmount: Math.max(0, Number(seed.fixedMonthlyAmount) || 0),
      referenceOrderKn: seed.referenceOrderKn.slice(0, 400),
      referenceOrderEn: seed.referenceOrderEn.slice(0, 400),
      rrNumber: seed.rrNumber.slice(0, 60),
      vendorAddressKn: seed.vendorAddressKn.slice(0, 300),
      vendorAddressEn: seed.vendorAddressEn.slice(0, 300),
      leaseStartDate: seed.leaseStartDate.slice(0, 20),
      leaseEndDate: seed.leaseEndDate.slice(0, 20),
      ptThreshold: Math.max(0, Number(seed.ptThreshold) || 0),
      ptAmount: Math.max(0, Number(seed.ptAmount) || 0),
      active: true,
      createdByUid: actor.uid,
      createdByUsername: (actor.username || 'staff').slice(0, 40),
      updatedByUid: actor.uid,
      updatedByUsername: (actor.username || 'staff').slice(0, 40),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    written += 1;
  }
  invalidateOfficePayeesCache();
  return written;
}

export interface SaveOfficePayeeInput {
  payeeId?: string;
  category: OfficeBillCategory;
  nameEn: string;
  nameKn: string;
  bankPayeeName: string;
  bankName: string;
  branchName: string;
  accountNumber: string;
  ifscCode: string;
  fixedMonthlyAmount: number;
  referenceOrderKn: string;
  referenceOrderEn: string;
  rrNumber: string;
  vendorAddressKn: string;
  vendorAddressEn: string;
  leaseStartDate: string;
  leaseEndDate: string;
  ptThreshold: number;
  ptAmount: number;
  active: boolean;
}

export async function saveOfficePayee(
  input: SaveOfficePayeeInput,
  actor: StaffPublic,
  isExisting: boolean
): Promise<string> {
  const payeeId = input.payeeId
    ? cleanId(input.payeeId)
    : cleanId(`payee_${input.category}_${Date.now()}`);
  const ref = doc(db, 'officePayees', payeeId);
  const basePayload = {
    payeeId,
    category: input.category,
    nameEn: cleanStr(input.nameEn, 140),
    nameKn: cleanStr(input.nameKn, 140),
    bankPayeeName: cleanStr(input.bankPayeeName, 140),
    bankName: cleanStr(input.bankName, 120),
    branchName: cleanStr(input.branchName, 120),
    accountNumber: cleanStr(input.accountNumber, 40),
    ifscCode: cleanIfsc(input.ifscCode),
    fixedMonthlyAmount: Math.max(0, Math.min(10000000, Number(input.fixedMonthlyAmount) || 0)),
    referenceOrderKn: cleanStr(input.referenceOrderKn, 400),
    referenceOrderEn: cleanStr(input.referenceOrderEn, 400),
    rrNumber: cleanStr(input.rrNumber, 60),
    vendorAddressKn: cleanStr(input.vendorAddressKn, 300),
    vendorAddressEn: cleanStr(input.vendorAddressEn, 300),
    leaseStartDate: cleanStr(input.leaseStartDate, 20),
    leaseEndDate: cleanStr(input.leaseEndDate, 20),
    ptThreshold: Math.max(0, Math.min(1000000, Number(input.ptThreshold) || 0)),
    ptAmount: Math.max(0, Math.min(100000, Number(input.ptAmount) || 0)),
    active: Boolean(input.active),
    updatedByUid: actor.uid,
    updatedByUsername: (actor.username || 'staff').slice(0, 40),
    updatedAt: serverTimestamp(),
  };

  if (isExisting) {
    await updateDoc(ref, basePayload);
  } else {
    await setDoc(ref, {
      ...basePayload,
      createdByUid: actor.uid,
      createdByUsername: (actor.username || 'staff').slice(0, 40),
      createdAt: serverTimestamp(),
    });
  }
  invalidateOfficePayeesCache();
  return payeeId;
}

export async function deleteOfficePayee(payeeId: string): Promise<void> {
  if (!payeeId || !VALIDATION_LIMITS.ID_REGEX.test(payeeId)) return;
  await deleteDoc(doc(db, 'officePayees', payeeId));
  invalidateOfficePayeesCache();
}

export async function fetchOfficeBills(options?: {
  fyShorts?: string[];
  forceRefresh?: boolean;
}): Promise<OfficeBillRecord[]> {
  const targets =
    options?.fyShorts && options.fyShorts.length > 0
      ? Array.from(new Set(options.fyShorts.filter((fy) => /^\d{4}-\d{2}$/.test(fy))))
      : getDefaultActiveFyShorts();

  const merged = new Map<string, OfficeBillRecord>();
  await Promise.all(
    targets.map(async (fy) => {
      const cached = billsByFyCache.get(fy);
      if (!options?.forceRefresh && cached && Date.now() - cached.at < CACHE_TTL_MS) {
        for (const row of cached.data) merged.set(row.id, row);
        return;
      }
      const snap = await getDocs(
        query(
          collection(db, 'officeBills'),
          where('fyShort', '==', fy),
          limit(1000)
        )
      );
      const list: OfficeBillRecord[] = [];
      snap.forEach((d) => {
        list.push({ id: d.id, ...(d.data() as Omit<OfficeBillRecord, 'id'>) });
      });
      billsByFyCache.set(fy, { data: list, at: Date.now() });
      for (const row of list) merged.set(row.id, row);
    })
  );

  return Array.from(merged.values()).sort((a, b) => {
    const fyCmp = b.fyShort.localeCompare(a.fyShort);
    if (fyCmp !== 0) return fyCmp;
    return (b.memoSeq || 0) - (a.memoSeq || 0);
  });
}

export interface SaveOfficeBillInput {
  id?: string;
  category: OfficeBillCategory;
  memoNumber?: string;
  memoSeq?: number;
  fyShort: string;
  billDate: string;
  payeeId: string;
  payeeNameEn: string;
  payeeNameKn: string;
  bankPayeeName: string;
  bankName: string;
  branchName: string;
  accountNumber: string;
  ifscCode: string;
  referenceOrderKn: string;
  referenceOrderEn: string;
  vendorAddressKn: string;
  vendorAddressEn: string;
  rrNumber: string;
  invoiceNumber: string;
  invoiceDate: string;
  quarterFormRef: string;
  periodLabelEn: string;
  periodLabelKn: string;
  monthKeysJson: string;
  salaryRowsJson: string;
  leaseStartDate: string;
  leaseEndDate: string;
  grossAmount: number;
  ptDeduction: number;
  netAmount: number;
  invoiceCertified: boolean;
  invoiceRemarks: string;
  status: OfficeBillStatus;
  sentDate: string;
  paymentDate: string;
  bankUtrNumber: string;
  challanNumber: string;
}

export async function saveOfficeBill(
  input: SaveOfficeBillInput,
  actor: StaffPublic,
  existingBillsInFy: OfficeBillRecord[] = []
): Promise<{ id: string; memoNumber: string; memoSeq: number }> {
  let memoSeq = input.memoSeq && input.memoSeq >= 1 ? Math.min(99999, Math.floor(input.memoSeq)) : 0;
  let memoNumber = cleanStr(input.memoNumber, 40);

  if (!input.id && !memoNumber && !memoSeq) {
    const maxExistingSeq = existingBillsInFy
      .filter((b) => b.fyShort === input.fyShort)
      .reduce((acc, b) => Math.max(acc, b.memoSeq || 0), 0);
    const alloc = await allocateNextSequence({
      kind: 'office',
      fy: input.fyShort,
      count: 1,
      seedMinLastSeq: maxExistingSeq,
      uid: actor.uid,
    });
    memoSeq = alloc.firstSeq;
    memoNumber = formatOfficeMemoDisplay(memoSeq, input.fyShort);
  }
  if (!memoSeq) {
    const match = memoNumber.match(/\d+/);
    const parsed = match ? Number.parseInt(match[0], 10) : 1;
    memoSeq = Number.isFinite(parsed) && parsed >= 1 ? Math.min(99999, parsed) : 1;
  }
  if (!memoNumber) memoNumber = formatOfficeMemoDisplay(memoSeq, input.fyShort);

  const payload = {
    category: input.category,
    memoNumber,
    memoSeq,
    fyShort: input.fyShort,
    billDate: cleanStr(input.billDate, 20),
    payeeId: cleanId(input.payeeId),
    payeeNameEn: cleanStr(input.payeeNameEn, 140),
    payeeNameKn: cleanStr(input.payeeNameKn, 140),
    bankPayeeName: cleanStr(input.bankPayeeName, 140),
    bankName: cleanStr(input.bankName, 120),
    branchName: cleanStr(input.branchName, 120),
    accountNumber: cleanStr(input.accountNumber, 40),
    ifscCode: cleanIfsc(input.ifscCode),
    referenceOrderKn: cleanStr(input.referenceOrderKn, 400),
    referenceOrderEn: cleanStr(input.referenceOrderEn, 400),
    vendorAddressKn: cleanStr(input.vendorAddressKn, 300),
    vendorAddressEn: cleanStr(input.vendorAddressEn, 300),
    rrNumber: cleanStr(input.rrNumber, 60),
    invoiceNumber: cleanStr(input.invoiceNumber, 80),
    invoiceDate: cleanStr(input.invoiceDate, 20),
    quarterFormRef: cleanStr(input.quarterFormRef, 120),
    periodLabelEn: cleanStr(input.periodLabelEn, 120),
    periodLabelKn: cleanStr(input.periodLabelKn, 120),
    monthKeysJson: (input.monthKeysJson || '[]').slice(0, 2000),
    salaryRowsJson: (input.salaryRowsJson || '[]').slice(0, 80000),
    leaseStartDate: cleanStr(input.leaseStartDate, 20),
    leaseEndDate: cleanStr(input.leaseEndDate, 20),
    grossAmount: Math.max(0, Math.min(100000000, Number(input.grossAmount) || 0)),
    ptDeduction: Math.max(0, Math.min(10000000, Number(input.ptDeduction) || 0)),
    netAmount: Math.max(0, Math.min(100000000, Number(input.netAmount) || 0)),
    invoiceCertified: Boolean(input.invoiceCertified),
    invoiceRemarks: cleanStr(input.invoiceRemarks, 500),
    status: input.status,
    sentDate: cleanStr(input.sentDate, 20),
    paymentDate: cleanStr(input.paymentDate, 20),
    bankUtrNumber: cleanStr(input.bankUtrNumber, 80).toUpperCase(),
    challanNumber: cleanStr(input.challanNumber, 80).toUpperCase(),
    updatedByUid: actor.uid,
    updatedByUsername: (actor.username || 'staff').slice(0, 40),
    updatedAt: serverTimestamp(),
  };

  let id = input.id || '';
  if (id) {
    await updateDoc(doc(db, 'officeBills', id), payload);
  } else {
    const docRef = await addDoc(collection(db, 'officeBills'), {
      ...payload,
      createdByUid: actor.uid,
      createdByUsername: (actor.username || 'staff').slice(0, 40),
      createdAt: serverTimestamp(),
    });
    id = docRef.id;
  }

  await appendOfficeBillAuditLog({
    billId: id,
    action: input.id ? 'office_bill_updated' : 'office_bill_created',
    actor,
    summary: input.id
      ? `Updated Memo ${memoNumber} (${getCategoryMeta(input.category).shortEn}, ₹${formatRsOffice(input.netAmount)})`
      : `Created Memo ${memoNumber} (${getCategoryMeta(input.category).shortEn}, ₹${formatRsOffice(input.netAmount)})`,
  });

  invalidateOfficeBillsCache(input.fyShort);
  return { id, memoNumber, memoSeq };
}

export type OfficeBillAuditAction =
  | 'office_bill_created'
  | 'office_bill_updated'
  | 'office_status_updated'
  | 'office_sent'
  | 'office_paid'
  | 'office_utr_updated';

export interface OfficeBillAuditLogEntry {
  id: string;
  billId: string;
  action: OfficeBillAuditAction;
  actorUid: string;
  actorUsername: string;
  actorName: string;
  summary: string;
  createdAtIso: string;
}

async function appendOfficeBillAuditLog(params: {
  billId: string;
  action: OfficeBillAuditAction;
  actor: StaffPublic;
  summary: string;
}): Promise<void> {
  try {
    const actorUsername = cleanStr(params.actor.username || 'staff', 40);
    const actorName = cleanStr(params.actor.displayName || actorUsername, 100);
    await addDoc(collection(db, 'officeBills', params.billId, 'auditLogs'), {
      billId: params.billId,
      action: params.action,
      actorUid: params.actor.uid,
      actorUsername: actorUsername.length >= 2 ? actorUsername : 'staff',
      actorName: actorName.length >= 2 ? actorName : 'Staff',
      summary: cleanStr(params.summary, 300),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Could not write office bill audit log:', err);
  }
}

export async function fetchOfficeBillAuditLogs(
  billId: string
): Promise<OfficeBillAuditLogEntry[]> {
  const q = query(
    collection(db, 'officeBills', billId, 'auditLogs'),
    orderBy('createdAt', 'desc'),
    limit(50)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => {
    const data = d.data() as Record<string, unknown>;
    const rawTs = data.createdAt as { toDate?: () => Date } | undefined;
    const createdAtIso =
      rawTs && typeof rawTs.toDate === 'function' ? rawTs.toDate().toISOString() : '';
    return {
      id: d.id,
      billId: String(data.billId || billId),
      action: String(data.action || 'office_bill_updated') as OfficeBillAuditAction,
      actorUid: String(data.actorUid || ''),
      actorUsername: String(data.actorUsername || ''),
      actorName: String(data.actorName || ''),
      summary: String(data.summary || ''),
      createdAtIso,
    };
  });
}

export async function updateOfficeBillTracking(params: {
  bill: OfficeBillRecord;
  status: OfficeBillStatus;
  sentDate: string;
  paymentDate: string;
  bankUtrNumber: string;
  challanNumber: string;
  actor: StaffPublic;
}): Promise<void> {
  const cleanSent = cleanStr(params.sentDate, 20);
  const cleanPay = cleanStr(params.paymentDate, 20);
  const cleanUtr = cleanStr(params.bankUtrNumber, 80).toUpperCase();
  const cleanChallan = cleanStr(params.challanNumber, 80).toUpperCase();

  await updateDoc(doc(db, 'officeBills', params.bill.id), {
    status: params.status,
    sentDate: cleanSent,
    paymentDate: cleanPay,
    bankUtrNumber: cleanUtr,
    challanNumber: cleanChallan,
    updatedByUid: params.actor.uid,
    updatedByUsername: (params.actor.username || 'staff').slice(0, 40),
    updatedAt: serverTimestamp(),
  });

  const action: OfficeBillAuditAction =
    params.bill.status === 'paid' && params.status === 'paid'
      ? 'office_utr_updated'
      : params.status === 'paid'
        ? 'office_paid'
        : params.status === 'sent'
          ? 'office_sent'
          : 'office_status_updated';
  const parts: string[] = [`Memo ${params.bill.memoNumber}: ${params.status.toUpperCase()}`];
  if (cleanSent) parts.push(`Sent ${cleanSent}`);
  if (cleanPay) parts.push(`Paid ${cleanPay}`);
  if (cleanUtr) parts.push(`UTR ${cleanUtr}`);
  if (cleanChallan) parts.push(`Ch ${cleanChallan}`);

  await appendOfficeBillAuditLog({
    billId: params.bill.id,
    action,
    actor: params.actor,
    summary: parts.join(' · '),
  });

  invalidateOfficeBillsCache(params.bill.fyShort);
}

export async function deleteOfficeBill(bill: OfficeBillRecord): Promise<void> {
  await deleteDoc(doc(db, 'officeBills', bill.id));
  invalidateOfficeBillsCache(bill.fyShort);
}

export function findDuplicateOfficeBill(params: {
  allBills: OfficeBillRecord[];
  excludeId?: string;
  category: OfficeBillCategory;
  payeeId: string;
  monthKeys: string[];
  periodLabelEn?: string;
  invoiceNumber?: string;
  quarterFormRef?: string;
}): OfficeBillRecord | null {
  const monthSet = new Set(params.monthKeys);
  const periodClean = (params.periodLabelEn || '').trim().toUpperCase();
  const invClean = (params.invoiceNumber || '').trim().toUpperCase();
  const qClean = (params.quarterFormRef || '').trim().toUpperCase();

  for (const b of params.allBills) {
    if (params.excludeId && b.id === params.excludeId) continue;
    if (b.category !== params.category) continue;
    if (isDoctorSalaryCategory(params.category) || params.category === 'rent') {
      if (b.payeeId === params.payeeId && monthSet.size > 0) {
        const bMonths = parseMonthKeysJson(b.monthKeysJson);
        if (bMonths.some((m) => monthSet.has(m))) return b;
      }
    }
    if (params.category === 'keb' && b.payeeId === params.payeeId) {
      if (periodClean && (b.periodLabelEn || '').trim().toUpperCase() === periodClean) {
        return b;
      }
      if (invClean && (b.invoiceNumber || '').trim().toUpperCase() === invClean) {
        return b;
      }
    }
    if (params.category === 'stationery' && invClean) {
      if ((b.invoiceNumber || '').trim().toUpperCase() === invClean) return b;
    }
    if (params.category === 'tds' && qClean) {
      if ((b.quarterFormRef || '').trim().toUpperCase() === qClean) return b;
    }
  }
  return null;
}

export function findDuplicateOfficeUtr(
  allBills: OfficeBillRecord[],
  utr: string,
  excludeId?: string
): OfficeBillRecord | null {
  const clean = (utr || '').trim().toUpperCase();
  if (clean.length < 4) return null;
  for (const b of allBills) {
    if (excludeId && b.id === excludeId) continue;
    if ((b.bankUtrNumber || '').trim().toUpperCase() === clean) return b;
  }
  return null;
}

function safeCell(val: string | number): string | number {
  if (typeof val !== 'string') return val;
  return /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
}

export async function exportOfficeBillsToExcel(params: {
  bills: OfficeBillRecord[];
  title: string;
  fileName: string;
  reportMode: 'register' | 'summary' | 'doctor_pt' | 'keb' | 'pending' | 'tds';
}): Promise<void> {
  const XLSX = await import('xlsx');
  const rows: Array<Array<string | number>> = [
    [OFFICE_INFO.government],
    [OFFICE_INFO.title],
    [`${OFFICE_INFO.dispensary} · ${OFFICE_INFO.address}`],
    [params.title],
    [],
  ];

  if (params.reportMode === 'summary') {
    rows.push(['Category', 'Bills', 'Gross (Rs.)', 'PT Deducted (Rs.)', 'Net Sanctioned (Rs.)', 'Paid (Rs.)', 'Pending (Rs.)']);
    const cats: OfficeBillCategory[] = ['doctor_salary', 'rural_doctor_salary', 'keb', 'rent', 'stationery', 'tds'];
    let totCount = 0;
    let totGross = 0;
    let totPt = 0;
    let totNet = 0;
    let totPaid = 0;
    let totPend = 0;
    for (const c of cats) {
      const list = params.bills.filter((b) => b.category === c);
      const gross = list.reduce((s, b) => s + (b.grossAmount || 0), 0);
      const pt = list.reduce((s, b) => s + (b.ptDeduction || 0), 0);
      const net = list.reduce((s, b) => s + (b.netAmount || 0), 0);
      const paid = list.filter((b) => b.status === 'paid').reduce((s, b) => s + (b.netAmount || 0), 0);
      const pend = net - paid;
      totCount += list.length;
      totGross += gross;
      totPt += pt;
      totNet += net;
      totPaid += paid;
      totPend += pend;
      rows.push([
        getCategoryMeta(c).labelEn,
        list.length,
        Number(gross.toFixed(2)),
        Number(pt.toFixed(2)),
        Number(net.toFixed(2)),
        Number(paid.toFixed(2)),
        Number(pend.toFixed(2)),
      ]);
    }
    rows.push([
      'GRAND TOTAL',
      totCount,
      Number(totGross.toFixed(2)),
      Number(totPt.toFixed(2)),
      Number(totNet.toFixed(2)),
      Number(totPaid.toFixed(2)),
      Number(totPend.toFixed(2)),
    ]);
  } else if (params.reportMode === 'doctor_pt') {
    rows.push([
      'Sl. No.', 'Memo No.', 'Category', 'Doctor Name', 'Month', 'Days in Month',
      'Paid Days', 'Absent', 'ML', 'CL', 'Perm', 'Gross (Rs.)', 'PT (Rs.)',
      'Net (Rs.)', 'Payment Date', 'Bank UTR', 'Status',
    ]);
    let idx = 1;
    for (const b of params.bills.filter((x) => isDoctorSalaryCategory(x.category))) {
      const sRows = parseSalaryRowsJson(b.salaryRowsJson);
      for (const r of sRows) {
        rows.push([
          idx++,
          safeCell(b.memoNumber),
          safeCell(getCategoryMeta(b.category).shortEn),
          safeCell(b.payeeNameEn),
          safeCell(r.monthKey),
          r.daysInMonth,
          r.paidDays,
          r.absentCount,
          r.mlCount,
          r.clCount,
          r.permCount,
          Number(r.grossAmount.toFixed(2)),
          Number(r.ptAmount.toFixed(2)),
          Number(r.netAmount.toFixed(2)),
          safeCell(b.paymentDate || ''),
          safeCell(b.bankUtrNumber || ''),
          safeCell(b.status.toUpperCase()),
        ]);
      }
    }
  } else if (params.reportMode === 'tds') {
    rows.push([
      'Sl. No.', 'Memo No.', 'Date', 'Agency', 'Quarter / Form Ref',
      'Amount (Rs.)', 'Sent Date', 'Payment Date', 'Bank UTR', 'Challan No.', 'Status',
    ]);
    params.bills
      .filter((x) => x.category === 'tds')
      .forEach((b, i) => {
        rows.push([
          i + 1,
          safeCell(b.memoNumber),
          safeCell(b.billDate),
          safeCell(b.payeeNameEn),
          safeCell(b.quarterFormRef || b.periodLabelEn),
          Number((b.netAmount || 0).toFixed(2)),
          safeCell(b.sentDate || ''),
          safeCell(b.paymentDate || ''),
          safeCell(b.bankUtrNumber || ''),
          safeCell(b.challanNumber || ''),
          safeCell(b.status.toUpperCase()),
        ]);
      });
  } else if (params.reportMode === 'keb') {
    rows.push([
      'Sl. No.', 'Memo No.', 'Memo Date', 'Payee / Board', 'Billing Period',
      'RR No.', 'KEB Bill No.', 'KEB Bill Date', 'Amount (Rs.)',
      'Sent Date', 'Payment Date', 'Bank UTR', 'Status',
    ]);
    const kebList = params.bills.filter((x) => x.category === 'keb');
    kebList.forEach((b, i) => {
      rows.push([
        i + 1,
        safeCell(b.memoNumber),
        safeCell(b.billDate),
        safeCell(b.payeeNameEn),
        safeCell(b.periodLabelEn || ''),
        safeCell(b.rrNumber || ''),
        safeCell(b.invoiceNumber || ''),
        safeCell(b.invoiceDate || ''),
        Number((b.netAmount || 0).toFixed(2)),
        safeCell(b.sentDate || ''),
        safeCell(b.paymentDate || ''),
        safeCell(b.bankUtrNumber || ''),
        safeCell(b.status.toUpperCase()),
      ]);
    });
    const totKeb = kebList.reduce((s, b) => s + (b.netAmount || 0), 0);
    rows.push([
      '', '', '', '', '', '', '', 'TOTAL',
      Number(totKeb.toFixed(2)), '', '', '', '',
    ]);
  } else {
    rows.push([
      'Sl. No.', 'Memo No.', 'Bill Date', 'Category', 'Payee', 'Period / Details',
      'Bill / Invoice / RR No.', 'Gross (Rs.)', 'PT (Rs.)', 'Net (Rs.)',
      'Sent Date', 'Payment Date', 'Bank UTR', 'Challan No.', 'Status',
    ]);
    params.bills.forEach((b, i) => {
      const refParts: string[] = [];
      if (b.rrNumber) refParts.push(`RR: ${b.rrNumber}`);
      if (b.invoiceNumber) {
        refParts.push(
          b.invoiceDate ? `Bill: ${b.invoiceNumber} (${b.invoiceDate})` : `Bill: ${b.invoiceNumber}`
        );
      } else if (b.invoiceDate && b.category === 'keb') {
        refParts.push(`Date: ${b.invoiceDate}`);
      }
      if (refParts.length === 0 && b.quarterFormRef) {
        refParts.push(b.quarterFormRef);
      }
      rows.push([
        i + 1,
        safeCell(b.memoNumber),
        safeCell(b.billDate),
        safeCell(getCategoryMeta(b.category).shortEn),
        safeCell(b.payeeNameEn),
        safeCell(b.periodLabelEn || b.quarterFormRef || ''),
        safeCell(refParts.join(' · ')),
        Number((b.grossAmount || 0).toFixed(2)),
        Number((b.ptDeduction || 0).toFixed(2)),
        Number((b.netAmount || 0).toFixed(2)),
        safeCell(b.sentDate || ''),
        safeCell(b.paymentDate || ''),
        safeCell(b.bankUtrNumber || ''),
        safeCell(b.challanNumber || ''),
        safeCell(b.status.toUpperCase()),
      ]);
    });
    const totG = params.bills.reduce((s, b) => s + (b.grossAmount || 0), 0);
    const totP = params.bills.reduce((s, b) => s + (b.ptDeduction || 0), 0);
    const totN = params.bills.reduce((s, b) => s + (b.netAmount || 0), 0);
    rows.push([
      '', '', '', '', '', '', 'TOTAL',
      Number(totG.toFixed(2)), Number(totP.toFixed(2)), Number(totN.toFixed(2)),
      '', '', '', '', '',
    ]);
  }

  const ws = XLSX.utils.aoa_to_sheet(rows);
  const headerRowIdx = 5; // 0-based row 6
  const lastRowNum = Math.max(headerRowIdx + 1, rows.length);
  const lastColLetter =
    params.reportMode === 'summary'
      ? 'G'
      : params.reportMode === 'doctor_pt'
        ? 'Q'
        : params.reportMode === 'keb'
          ? 'M'
          : params.reportMode === 'tds'
            ? 'K'
            : 'O';

  ws['!cols'] =
    params.reportMode === 'summary'
      ? [
          { wch: 28 },
          { wch: 10 },
          { wch: 16 },
          { wch: 16 },
          { wch: 18 },
          { wch: 16 },
          { wch: 16 },
        ]
      : params.reportMode === 'doctor_pt'
        ? [
            { wch: 8 }, { wch: 14 }, { wch: 16 }, { wch: 24 }, { wch: 12 },
            { wch: 13 }, { wch: 10 }, { wch: 9 }, { wch: 7 }, { wch: 7 },
            { wch: 7 }, { wch: 14 }, { wch: 11 }, { wch: 14 }, { wch: 13 },
            { wch: 20 }, { wch: 12 },
          ]
        : params.reportMode === 'keb'
          ? [
              { wch: 8 }, { wch: 14 }, { wch: 13 }, { wch: 24 }, { wch: 26 },
              { wch: 14 }, { wch: 16 }, { wch: 13 }, { wch: 15 }, { wch: 13 },
              { wch: 13 }, { wch: 22 }, { wch: 12 },
            ]
          : params.reportMode === 'tds'
            ? [
                { wch: 8 }, { wch: 14 }, { wch: 13 }, { wch: 24 }, { wch: 20 },
                { wch: 15 }, { wch: 13 }, { wch: 13 }, { wch: 22 }, { wch: 16 },
                { wch: 12 },
              ]
            : [
                { wch: 8 }, { wch: 14 }, { wch: 13 }, { wch: 16 }, { wch: 24 },
                { wch: 26 }, { wch: 30 }, { wch: 14 }, { wch: 11 }, { wch: 14 },
                { wch: 13 }, { wch: 13 }, { wch: 22 }, { wch: 16 }, { wch: 12 },
              ];

  const amountColIndices =
    params.reportMode === 'summary'
      ? [2, 3, 4, 5, 6]
      : params.reportMode === 'doctor_pt'
        ? [11, 12, 13]
        : params.reportMode === 'keb'
          ? [8]
          : params.reportMode === 'tds'
            ? [5]
            : [7, 8, 9];

  for (let r = headerRowIdx + 1; r < rows.length; r++) {
    for (const c of amountColIndices) {
      const addr = XLSX.utils.encode_cell({ r, c });
      if (ws[addr] && typeof ws[addr].v === 'number') {
        ws[addr].z = '#,##0.00';
      }
    }
  }

  ws['!autofilter'] = { ref: `A${headerRowIdx + 1}:${lastColLetter}${lastRowNum}` };
  ws['!margins'] = { left: 0.35, right: 0.35, top: 0.5, bottom: 0.5, header: 0.25, footer: 0.25 };

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Office Bills');
  XLSX.writeFile(wb, `${params.fileName.replace(/[^a-zA-Z0-9_-]/g, '_')}.xlsx`);
  void formatRsOffice;
}
