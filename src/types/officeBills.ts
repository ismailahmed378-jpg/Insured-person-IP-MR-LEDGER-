import { Timestamp } from 'firebase/firestore';

export type OfficeBillCategory =
  | 'doctor_salary'
  | 'rural_doctor_salary'
  | 'keb'
  | 'rent'
  | 'stationery'
  | 'tds';

export type OfficeBillStatus = 'draft' | 'sent' | 'paid';

export type AttendanceCode = 'P' | 'A' | 'CL' | 'PERM' | 'ML';

export interface AttendanceLegendItem {
  code: AttendanceCode;
  shortKn: string;
  shortEn: string;
  labelKn: string;
  labelEn: string;
  paid: boolean;
  badgeClass: string;
}

export const ATTENDANCE_CODES: AttendanceLegendItem[] = [
  {
    code: 'P',
    shortKn: 'ಹಾ',
    shortEn: 'P',
    labelKn: 'ಹಾಜರಾತಿ',
    labelEn: 'Present',
    paid: true,
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  {
    code: 'A',
    shortKn: 'ಗೈ.ಹಾ.',
    shortEn: 'A',
    labelKn: 'ಗೈರು ಹಾಜರಿ',
    labelEn: 'Absent (Deducts Pay)',
    paid: false,
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
  },
  {
    code: 'CL',
    shortKn: 'ಸಾ.ರ.',
    shortEn: 'CL',
    labelKn: 'ಸಾಂದರ್ಭಿಕ ರಜೆ',
    labelEn: 'Casual Leave',
    paid: true,
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  {
    code: 'PERM',
    shortKn: 'ಅನು',
    shortEn: 'PERM',
    labelKn: 'ಅನುಮತಿ ರಜೆ',
    labelEn: 'Permission Leave',
    paid: true,
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  {
    code: 'ML',
    shortKn: 'ML',
    shortEn: 'ML',
    labelKn: 'ಋತುಸ್ರಾವ ರಜೆ (Menstrual Leave)',
    labelEn: 'Menstrual Leave (ML)',
    paid: true,
    badgeClass: 'bg-purple-50 text-purple-800 border-purple-200',
  },
];

export const OFFICE_BILL_CATEGORIES: Array<{
  id: OfficeBillCategory;
  labelEn: string;
  labelKn: string;
  shortEn: string;
  shortKn: string;
}> = [
  {
    id: 'doctor_salary',
    labelEn: 'Contract Doctor Salary',
    labelKn: 'ಗುತ್ತಿಗೆ ವೈದ್ಯಾಧಿಕಾರಿ ವೇತನ',
    shortEn: 'Doctor Salary',
    shortKn: 'ವೈದ್ಯರ ವೇತನ',
  },
  {
    id: 'rural_doctor_salary',
    labelEn: 'Rural Doctor Salary',
    labelKn: 'ಗ್ರಾಮೀಣ ವೈದ್ಯಾಧಿಕಾರಿ ವೇತನ',
    shortEn: 'Rural Doctor Salary',
    shortKn: 'ಗ್ರಾಮೀಣ ವೈದ್ಯರ ವೇತನ',
  },
  {
    id: 'keb',
    labelEn: 'KEB / Electricity Bill',
    labelKn: 'ವಿದ್ಯುತ್ (KEB) ಬಿಲ್',
    shortEn: 'KEB Bill',
    shortKn: 'ವಿದ್ಯುತ್ ಬಿಲ್',
  },
  {
    id: 'rent',
    labelEn: 'Building Rent Bill',
    labelKn: 'ಕಟ್ಟಡ ಬಾಡಿಗೆ ಬಿಲ್',
    shortEn: 'Building Rent',
    shortKn: 'ಕಟ್ಟಡ ಬಾಡಿಗೆ',
  },
  {
    id: 'stationery',
    labelEn: 'Stationery Bill',
    labelKn: 'ಲೇಖನ ಸಾಮಗ್ರಿ ಬಿಲ್',
    shortEn: 'Stationery',
    shortKn: 'ಲೇಖನ ಸಾಮಗ್ರಿ',
  },
  {
    id: 'tds',
    labelEn: 'TDS e-Filing Bill',
    labelKn: 'ಇ-ಟಿಡಿಎಸ್ ಫೈಲಿಂಗ್ ಬಿಲ್',
    shortEn: 'TDS e-Filing',
    shortKn: 'ಇ-ಟಿಡಿಎಸ್ ಬಿಲ್',
  },
];

export function isDoctorSalaryCategory(cat: OfficeBillCategory): boolean {
  return cat === 'doctor_salary' || cat === 'rural_doctor_salary';
}

export function getCategoryMeta(cat: OfficeBillCategory) {
  return (
    OFFICE_BILL_CATEGORIES.find((c) => c.id === cat) || OFFICE_BILL_CATEGORIES[0]
  );
}

export interface OfficePayee {
  payeeId: string;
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
  createdByUid: string;
  createdByUsername: string;
  updatedByUid: string;
  updatedByUsername: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface DoctorSalaryMonthRow {
  monthKey: string; // YYYY-MM
  year: number;
  monthIndex: number; // 0..11
  daysInMonth: number;
  fixedSalary: number;
  daysMap: Record<string, AttendanceCode>; // "01".."31"
  presentCount: number;
  absentCount: number;
  clCount: number;
  permCount: number;
  mlCount: number;
  paidDays: number;
  grossRaw: number;
  grossAmount: number; // whole-rupee rounded
  ptThreshold: number;
  ptRate: number;
  ptAmount: number;
  netAmount: number;
}

export interface OfficeBillRecord {
  id: string;
  category: OfficeBillCategory;
  memoNumber: string;
  memoSeq: number;
  fyShort: string;
  billDate: string; // dd-mm-yyyy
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
  createdByUid: string;
  createdByUsername: string;
  updatedByUid: string;
  updatedByUsername: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type DefaultPayeeSeed = Omit<
  OfficePayee,
  'createdByUid' | 'createdByUsername' | 'updatedByUid' | 'updatedByUsername' | 'createdAt' | 'updatedAt'
>;

export const DEFAULT_OFFICE_PAYEES: DefaultPayeeSeed[] = [
  {
    payeeId: 'payee_doctor_sowmya',
    category: 'doctor_salary',
    nameEn: 'Dr. Sowmya B.P.',
    nameKn: 'ಡಾ. ಸೌಮ್ಯ ಬಿ.ಪಿ.',
    bankPayeeName: 'SOWMYA B P',
    bankName: 'STATE BANK OF INDIA VIJAY NAGAR EXTENSION',
    branchName: 'VIJAY NAGAR EXTENSION',
    accountNumber: '20081801188',
    ifscCode: 'SBIN0005190',
    fixedMonthlyAmount: 60000,
    referenceOrderKn: 'ಸರ್ಕಾರದ ಅಧಿಸೂಚನೆ ಸಂಖ್ಯೆ: ಕಾಇ 471 ಎಲ್‍ಎಸ್‍ಐ 79/2021, ದಿನಾಂಕ: 21-11-2024',
    referenceOrderEn: 'Govt. Notification No.: LD 471 LSI 79/2021, Date: 21-11-2024',
    rrNumber: '',
    vendorAddressKn: '',
    vendorAddressEn: '',
    leaseStartDate: '',
    leaseEndDate: '',
    ptThreshold: 15000,
    ptAmount: 200,
    active: true,
  },
  {
    payeeId: 'payee_keb_cesc',
    category: 'keb',
    nameEn: 'AEE, CESC, Hootagalli',
    nameKn: 'AEE, CESC, HOOTAGALLI',
    bankPayeeName: 'AEE CESC HOOTAGALLI',
    bankName: 'STATE BANK OF INDIA HOOTAGALLI',
    branchName: 'HOOTAGALLI',
    accountNumber: '64069555764',
    ifscCode: 'SBIN0040753',
    fixedMonthlyAmount: 0,
    referenceOrderKn: '',
    referenceOrderEn: '',
    rrNumber: 'HHCL901',
    vendorAddressKn: '',
    vendorAddressEn: '',
    leaseStartDate: '',
    leaseEndDate: '',
    ptThreshold: 0,
    ptAmount: 0,
    active: true,
  },
  {
    payeeId: 'payee_rent_puttamma',
    category: 'rent',
    nameEn: 'Puttamma (Building Owner)',
    nameKn: 'ಪುಟ್ಟಮ್ಮ (ಕಟ್ಟಡದ ಮಾಲೀಕರು)',
    bankPayeeName: 'PUTTAMMA',
    bankName: 'CANARA BANK HOOTAGALLI',
    branchName: 'HOOTAGALLI',
    accountNumber: '110135960580',
    ifscCode: 'CNRB0011729',
    fixedMonthlyAmount: 49000,
    referenceOrderKn: 'ನಿರ್ದೇಶಕರು, ಕಾ.ರಾ.ವಿ. ಯೋ(ವೈ.) ಸೇವೆಗಳು, ಬೆಂಗಳೂರು ಇವರ ಆದೇಶ ಸಂಖ್ಯೆ: ಕಟ್ಟಡ / 24 / 2022-23, ದಿನಾಂಕ: 02-11-2022',
    referenceOrderEn: 'Director ESI Scheme (Med) Services Bengaluru Order No.: Building / 24 / 2022-23, Date: 02-11-2022',
    rrNumber: '',
    vendorAddressKn: '',
    vendorAddressEn: '',
    leaseStartDate: '05-11-2022',
    leaseEndDate: '04-11-2027',
    ptThreshold: 0,
    ptAmount: 0,
    active: true,
  },
  {
    payeeId: 'payee_stationery_janata',
    category: 'stationery',
    nameEn: 'Janata Bazar, Mysuru',
    nameKn: 'ಮೆ|| ಜನತಾ ಬಜಾರ್, ಮೈಸೂರು',
    bankPayeeName: 'Mysore & Chamarajanagar Dist. Co-op Central Bank',
    bankName: 'Mysore & Chamarajanagar Dist. Co-op Central Bank',
    branchName: 'Mysuru',
    accountNumber: '612010006225',
    ifscCode: 'KSCB0007001',
    fixedMonthlyAmount: 0,
    referenceOrderKn: '',
    referenceOrderEn: '',
    rrNumber: '',
    vendorAddressKn: 'ಮೆ|| ಜನತಾ ಬಜಾರ್, ಮೈಸೂರು',
    vendorAddressEn: 'M/s Janata Bazar, Mysuru',
    leaseStartDate: '',
    leaseEndDate: '',
    ptThreshold: 0,
    ptAmount: 0,
    active: true,
  },
  {
    payeeId: 'payee_tds_sanmitha',
    category: 'tds',
    nameEn: 'M/s Sanmitha Associates',
    nameKn: 'ಮೆ. ಸನ್ಮಿತ ಅಸೋಸಿಯೇಟ್ಸ್',
    bankPayeeName: 'Sanmitha Associates',
    bankName: 'BANK OF BARODA GANDHI SQUARE MYSORE',
    branchName: 'GANDHI SQUARE MYSORE',
    accountNumber: '05220200000174',
    ifscCode: 'BARB0MYSORE',
    fixedMonthlyAmount: 0,
    referenceOrderKn: '',
    referenceOrderEn: '',
    rrNumber: '',
    vendorAddressKn: 'ಮೆ. ಸನ್ಮಿತ ಅಸೋಸಿಯೇಟ್ಸ್, 765, 1ನೇ ಮಹಡಿ, ಗಾಂಧಿ ವೃತ್ತ, ಮೈಸೂರು.',
    vendorAddressEn: 'M/s Sanmitha Associates, 765, 1st Floor, Gandhi Square, Mysuru.',
    leaseStartDate: '',
    leaseEndDate: '',
    ptThreshold: 0,
    ptAmount: 0,
    active: true,
  },
];

export const MONTH_NAMES_EN = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;

export const MONTH_NAMES_KN = [
  'ಜನವರಿ', 'ಫೆಬ್ರವರಿ', 'ಮಾರ್ಚ್', 'ಏಪ್ರಿಲ್', 'ಮೇ', 'ಜೂನ್',
  'ಜುಲೈ', 'ಆಗಸ್ಟ್', 'ಸೆಪ್ಟೆಂಬರ್', 'ಅಕ್ಟೋಬರ್', 'ನವೆಂಬರ್', 'ಡಿಸೆಂಬರ್',
] as const;

export function getDaysInCalendarMonth(year: number, monthIndex: number): number {
  // monthIndex: 0 = Jan .. 11 = Dec; Date(year, monthIndex + 1, 0) gives exact 28/29/30/31
  return new Date(year, monthIndex + 1, 0).getDate();
}

export function formatMonthKey(year: number, monthIndex: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
}

export function parseMonthKey(monthKey: string): { year: number; monthIndex: number } {
  const m = /^(\d{4})-(\d{2})$/.exec((monthKey || '').trim());
  if (!m) {
    const now = new Date();
    return { year: now.getFullYear(), monthIndex: now.getMonth() };
  }
  const year = Number(m[1]);
  const monthIndex = Math.max(0, Math.min(11, Number(m[2]) - 1));
  return { year, monthIndex };
}

export function getMonthLabelEn(monthKey: string): string {
  const { year, monthIndex } = parseMonthKey(monthKey);
  return `${MONTH_NAMES_EN[monthIndex]}-${year}`;
}

export function getMonthLabelKn(monthKey: string): string {
  const { year, monthIndex } = parseMonthKey(monthKey);
  return `${MONTH_NAMES_KN[monthIndex]}-${year}`;
}

export function buildMonthFilterOptions(bills: Array<{ monthKeysJson?: string; billDate?: string }>): string[] {
  const set = new Set<string>();
  const now = new Date();
  for (let offset = -18; offset <= 6; offset += 1) {
    const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    set.add(formatMonthKey(d.getFullYear(), d.getMonth()));
  }
  for (const b of bills) {
    for (const mk of parseMonthKeysJson(b.monthKeysJson)) {
      set.add(mk);
    }
    const dm = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec((b.billDate || '').trim());
    if (dm) set.add(`${dm[3]}-${dm[2]}`);
  }
  return Array.from(set).sort((a, b) => b.localeCompare(a));
}

/**
 * Exact standard half-up rounding to whole rupee:
 * 59000.49 -> 59000.00
 * 59000.50 -> 59001.00
 */
export function roundWholeRupee(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.floor(amount + 0.5);
}

export function createDefaultAttendanceMap(
  year: number,
  monthIndex: number,
  defaultCode: AttendanceCode = 'P'
): Record<string, AttendanceCode> {
  const days = getDaysInCalendarMonth(year, monthIndex);
  const map: Record<string, AttendanceCode> = {};
  for (let d = 1; d <= days; d += 1) {
    map[String(d).padStart(2, '0')] = defaultCode;
  }
  return map;
}

export function computeSalaryMonthRow(params: {
  monthKey: string;
  fixedSalary: number;
  daysMap: Record<string, AttendanceCode>;
  ptThreshold: number;
  ptRate: number;
}): DoctorSalaryMonthRow {
  const { year, monthIndex } = parseMonthKey(params.monthKey);
  const daysInMonth = getDaysInCalendarMonth(year, monthIndex);
  const fixedSalary = Math.max(0, Number(params.fixedSalary) || 0);
  const ptThreshold = Math.max(0, Number(params.ptThreshold) || 15000);
  const ptRate = Math.max(0, Number(params.ptRate) || 200);

  let presentCount = 0;
  let absentCount = 0;
  let clCount = 0;
  let permCount = 0;
  let mlCount = 0;

  const cleanMap: Record<string, AttendanceCode> = {};
  for (let d = 1; d <= daysInMonth; d += 1) {
    const key = String(d).padStart(2, '0');
    const code = params.daysMap[key] || 'P';
    cleanMap[key] = code;
    if (code === 'P') presentCount += 1;
    else if (code === 'A') absentCount += 1;
    else if (code === 'CL') clCount += 1;
    else if (code === 'PERM') permCount += 1;
    else if (code === 'ML') mlCount += 1;
  }

  // Only Absent ('A' / ಗೈ.ಹಾ.) deducts pay. P, CL, PERM, and ML are all paid days.
  const paidDays = presentCount + clCount + permCount + mlCount;
  const grossRaw =
    daysInMonth > 0 ? (fixedSalary / daysInMonth) * paidDays : 0;
  const grossAmount = roundWholeRupee(grossRaw);
  // PT applies ONLY when monthly Gross earned is strictly ABOVE threshold (e.g., > 15000.00)
  const ptAmount = grossAmount > ptThreshold ? ptRate : 0;
  const netAmount = Math.max(0, grossAmount - ptAmount);

  return {
    monthKey: params.monthKey,
    year,
    monthIndex,
    daysInMonth,
    fixedSalary,
    daysMap: cleanMap,
    presentCount,
    absentCount,
    clCount,
    permCount,
    mlCount,
    paidDays,
    grossRaw,
    grossAmount,
    ptThreshold,
    ptRate,
    ptAmount,
    netAmount,
  };
}

export function formatOfficeMemoDisplay(seq: number, fyShort: string): string {
  return `${String(Math.max(1, Math.floor(seq || 1))).padStart(2, '0')}/${fyShort}`;
}

export function deriveManualMemoSeq(memoNumber: string, fallback = 1): number {
  const match = (memoNumber || '').match(/\d+/);
  if (!match) return Math.min(99999, Math.max(1, Math.floor(fallback || 1)));
  const parsed = Number.parseInt(match[0], 10);
  if (!Number.isFinite(parsed) || parsed < 1) return 1;
  return Math.min(99999, parsed);
}

export function formatFullMemoRefKn(memoNumber: string): string {
  const clean = (memoNumber || '').trim();
  if (!clean) return 'ಸಂ: ಕಾರಾವಿಚಿ:ಬೆಳವಾಡಿ: 2026-27';
  const parts = clean.split('/');
  if (parts.length === 2 && parts[0] && parts[1]) {
    return `ಸಂ: ಕಾರಾವಿಚಿ:ಬೆಳವಾಡಿ: ${parts[0].trim()}:${parts[1].trim()}`;
  }
  return `ಸಂ: ಕಾರಾವಿಚಿ:ಬೆಳವಾಡಿ: ${clean}`;
}

export function formatFullMemoRefEn(memoNumber: string): string {
  const clean = (memoNumber || '').trim();
  if (!clean) return 'No.: ESID:Belawadi: 2026-27';
  const parts = clean.split('/');
  if (parts.length === 2 && parts[0] && parts[1]) {
    return `No.: ESID:Belawadi: ${parts[0].trim()}:${parts[1].trim()}`;
  }
  return `No.: ESID:Belawadi: ${clean}`;
}

export function parseMonthKeysJson(raw?: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string' && /^\d{4}-\d{2}$/.test(x))
      : [];
  } catch {
    return [];
  }
}

export function parseSalaryRowsJson(raw?: string | null): DoctorSalaryMonthRow[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DoctorSalaryMonthRow[]) : [];
  } catch {
    return [];
  }
}

export function formatPeriodSummary(monthKeys: string[]): { en: string; kn: string } {
  const sorted = [...monthKeys].sort();
  if (sorted.length === 0) return { en: '', kn: '' };
  if (sorted.length === 1) {
    return {
      en: getMonthLabelEn(sorted[0]),
      kn: getMonthLabelKn(sorted[0]),
    };
  }
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  return {
    en: `${getMonthLabelEn(first)} to ${getMonthLabelEn(last)}`,
    kn: `${getMonthLabelKn(first)} ರಿಂದ ${getMonthLabelKn(last)}`,
  };
}

/** Auto-formats pure 8-digit compact date input (e.g. 05112026 -> 05-11-2026) as typed. */
export function formatCompactDateLive(raw: string): string {
  if (/^\d{8}$/.test(raw)) {
    return `${raw.slice(0, 2)}-${raw.slice(2, 4)}-${raw.slice(4, 8)}`;
  }
  return raw;
}

function parseDdMmYyyyParts(raw?: string | null): Date | null {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec((raw || '').trim());
  if (!m) return null;
  const dd = Number(m[1]);
  const mm = Number(m[2]);
  const yyyy = Number(m[3]);
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31 || yyyy < 1980 || yyyy > 2100) return null;
  const dt = new Date(yyyy, mm - 1, dd);
  if (dt.getFullYear() !== yyyy || dt.getMonth() !== mm - 1 || dt.getDate() !== dd) return null;
  return dt;
}

/** Builds covered YYYY-MM keys from a dd-mm-yyyy date range (inclusive, max 24 months). */
export function getMonthKeysFromDateRange(fromDdMmYyyy: string, toDdMmYyyy: string): string[] {
  const start = parseDdMmYyyyParts(fromDdMmYyyy);
  const end = parseDdMmYyyyParts(toDdMmYyyy);
  if (start && end) {
    const a = start <= end ? start : end;
    const b = start <= end ? end : start;
    const keys: string[] = [];
    const cur = new Date(a.getFullYear(), a.getMonth(), 1);
    const endMonth = new Date(b.getFullYear(), b.getMonth(), 1);
    let safety = 0;
    while (cur <= endMonth && safety < 24) {
      keys.push(formatMonthKey(cur.getFullYear(), cur.getMonth()));
      cur.setMonth(cur.getMonth() + 1);
      safety += 1;
    }
    if (keys.length > 0) return keys;
  }
  const single = start || end;
  if (single) return [formatMonthKey(single.getFullYear(), single.getMonth())];
  return [];
}

/** Formats a KEB billing period as "05-11-2026 to 04-12-2026" / "05-11-2026 ರಿಂದ 04-12-2026". */
export function formatDateRangePeriod(fromDdMmYyyy: string, toDdMmYyyy: string): { en: string; kn: string } {
  const from = (fromDdMmYyyy || '').trim();
  const to = (toDdMmYyyy || '').trim();
  if (from && to) {
    return { en: `${from} to ${to}`, kn: `${from} ರಿಂದ ${to}` };
  }
  const only = from || to;
  return { en: only, kn: only };
}

/** Extracts { from, to } dd-mm-yyyy strings from a saved period label. */
export function parseDateRangeFromPeriod(label?: string | null): { from: string; to: string } {
  const txt = (label || '').trim();
  const m = /(\d{2}-\d{2}-\d{4})\s*(?:to|ರಿಂದ|-)\s*(\d{2}-\d{2}-\d{4})/i.exec(txt);
  if (m) return { from: m[1], to: m[2] };
  const single = /^(\d{2}-\d{2}-\d{4})$/.exec(txt);
  if (single) return { from: single[1], to: '' };
  return { from: '', to: '' };
}

export function isDateRangePeriodText(label?: string | null): boolean {
  return /\d{2}-\d{2}-\d{4}/.test((label || '').trim());
}

/**
 * Returns the single primary YYYY-MM reporting month for a KEB bill:
 * Period End month (e.g. "05-11-2026 to 04-12-2026" -> "2026-12"),
 * falling back to Period Start, last monthKey, or Invoice/Bill date.
 */
export function getPrimaryKebMonthKey(bill: {
  periodLabelEn?: string | null;
  periodLabelKn?: string | null;
  monthKeysJson?: string | null;
  invoiceDate?: string | null;
  billDate?: string | null;
}): string {
  const range = parseDateRangeFromPeriod(bill.periodLabelEn || bill.periodLabelKn);
  const toParsed = parseDdMmYyyyParts(range.to);
  if (toParsed) return formatMonthKey(toParsed.getFullYear(), toParsed.getMonth());
  const fromParsed = parseDdMmYyyyParts(range.from);
  if (fromParsed) return formatMonthKey(fromParsed.getFullYear(), fromParsed.getMonth());

  const keys = parseMonthKeysJson(bill.monthKeysJson);
  if (keys.length > 0) return keys[keys.length - 1];

  const invParsed = parseDdMmYyyyParts(bill.invoiceDate || bill.billDate || '');
  if (invParsed) return formatMonthKey(invParsed.getFullYear(), invParsed.getMonth());
  return '';
}

export function formatRsOffice(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(amount) || 0);
}

// --- Automatic Amount-in-Words (Indian Numbering System — English & Kannada) ---

const EN_ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
];
const EN_TENS = [
  '', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety',
];

function twoDigitsEn(n: number): string {
  if (n < 20) return EN_ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o > 0 ? `${EN_TENS[t]}-${EN_ONES[o]}` : EN_TENS[t];
}

function threeDigitsEn(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  if (h > 0 && r > 0) return `${EN_ONES[h]} Hundred ${twoDigitsEn(r)}`;
  if (h > 0) return `${EN_ONES[h]} Hundred`;
  return twoDigitsEn(r);
}

export function amountToWordsEn(amount: number): string {
  const safe = Math.max(0, Number(amount) || 0);
  const rupees = Math.floor(safe);
  const paise = Math.round((safe - rupees) * 100);

  if (rupees === 0 && paise === 0) return 'Rupees Zero Only';

  const parts: string[] = [];
  let rem = rupees;
  const crore = Math.floor(rem / 10000000);
  rem %= 10000000;
  const lakh = Math.floor(rem / 100000);
  rem %= 100000;
  const thousand = Math.floor(rem / 1000);
  rem %= 1000;

  if (crore > 0) parts.push(`${twoDigitsEn(crore)} Crore`);
  if (lakh > 0) parts.push(`${twoDigitsEn(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigitsEn(thousand)} Thousand`);
  if (rem > 0) parts.push(threeDigitsEn(rem));

  let result = `Rupees ${parts.join(' ')}`;
  if (paise > 0) {
    result += ` and ${twoDigitsEn(paise)} Paise`;
  }
  return `${result} Only`;
}

const KN_0_TO_99: string[] = [
  'ಸೊನ್ನೆ', 'ಒಂದು', 'ಎರಡು', 'ಮೂರು', 'ನಾಲ್ಕು', 'ಐದು', 'ಆರು', 'ಏಳು', 'ಎಂಟು', 'ಒಂಬತ್ತು',
  'ಹತ್ತು', 'ಹನ್ನೊಂದು', 'ಹನ್ನೆರಡು', 'ಹದಿಮೂರು', 'ಹದಿನಾಲ್ಕು', 'ಹದಿನೈದು', 'ಹದಿನಾರು', 'ಹದಿನೇಳು', 'ಹದಿನೆಂಟು', 'ಹತ್ತೊಂಬತ್ತು',
  'ಇಪ್ಪತ್ತು', 'ಇಪ್ಪತ್ತೊಂದು', 'ಇಪ್ಪತ್ತೆರಡು', 'ಇಪ್ಪತ್ತಮೂರು', 'ಇಪ್ಪತ್ತನಾಲ್ಕು', 'ಇಪ್ಪತ್ತೈದು', 'ಇಪ್ಪತ್ತಾರು', 'ಇಪ್ಪತ್ತೇಳು', 'ಇಪ್ಪತ್ತೆಂಟು', 'ಇಪ್ಪತ್ತೊಂಬತ್ತು',
  'ಮೂವತ್ತು', 'ಮೂವತ್ತೊಂದು', 'ಮೂವತ್ತೆರಡು', 'ಮೂವತ್ತಮೂರು', 'ಮೂವತ್ತನಾಲ್ಕು', 'ಮೂವತ್ತೈದು', 'ಮೂವತ್ತಾರು', 'ಮೂವತ್ತೇಳು', 'ಮೂವತ್ತೆಂಟು', 'ಮೂವತ್ತೊಂಬತ್ತು',
  'ನಲವತ್ತು', 'ನಲವತ್ತೊಂದು', 'ನಲವತ್ತೆರಡು', 'ನಲವತ್ತಮೂರು', 'ನಲವತ್ತನಾಲ್ಕು', 'ನಲವತ್ತೈದು', 'ನಲವತ್ತಾರು', 'ನಲವತ್ತೇಳು', 'ನಲವತ್ತೆಂಟು', 'ನಲವತ್ತೊಂಬತ್ತು',
  'ಐವತ್ತು', 'ಐವತ್ತೊಂದು', 'ಐವತ್ತೆರಡು', 'ಐವತ್ತಮೂರು', 'ಐವತ್ತನಾಲ್ಕು', 'ಐವತ್ತೈದು', 'ಐವತ್ತಾರು', 'ಐವತ್ತೇಳು', 'ಐವತ್ತೆಂಟು', 'ಐವತ್ತೊಂಬತ್ತು',
  'ಅರವತ್ತು', 'ಅರವತ್ತೊಂದು', 'ಅರವತ್ತೆರಡು', 'ಅರವತ್ತಮೂರು', 'ಅರವತ್ತನಾಲ್ಕು', 'ಅರವತ್ತೈದು', 'ಅರವತ್ತಾರು', 'ಅರವತ್ತೇಳು', 'ಅರವತ್ತೆಂಟು', 'ಅರವತ್ತೊಂಬತ್ತು',
  'ಎಪ್ಪತ್ತು', 'ಎಪ್ಪತ್ತೊಂದು', 'ಎಪ್ಪತ್ತೆರಡು', 'ಎಪ್ಪತ್ತಮೂರು', 'ಎಪ್ಪತ್ತನಾಲ್ಕು', 'ಎಪ್ಪತ್ತೈದು', 'ಎಪ್ಪತ್ತಾರು', 'ಎಪ್ಪತ್ತೇಳು', 'ಎಪ್ಪತ್ತೆಂಟು', 'ಎಪ್ಪತ್ತೊಂಬತ್ತು',
  'ಎಂಬತ್ತು', 'ಎಂಬತ್ತೊಂದು', 'ಎಂಬತ್ತೆರಡು', 'ಎಂಬತ್ತಮೂರು', 'ಎಂಬತ್ತನಾಲ್ಕು', 'ಎಂಬತ್ತೈದು', 'ಎಂಬತ್ತಾರು', 'ಎಂಬತ್ತೇಳು', 'ಎಂಬತ್ತೆಂಟು', 'ಎಂಬತ್ತೊಂಬತ್ತು',
  'ತೊಂಬತ್ತು', 'ತೊಂಬತ್ತೊಂದು', 'ತೊಂಬತ್ತೆರಡು', 'ತೊಂಬತ್ತಮೂರು', 'ತೊಂಬತ್ತನಾಲ್ಕು', 'ತೊಂಬತ್ತೈದು', 'ತೊಂಬತ್ತಾರು', 'ತೊಂಬತ್ತೇಳು', 'ತೊಂಬತ್ತೆಂಟು', 'ತೊಂಬತ್ತೊಂಬತ್ತು',
];

const KN_HUNDREDS = [
  '', 'ನೂರು', 'ಇನ್ನೂರು', 'ಮುನ್ನೂರು', 'ನಾನೂರು', 'ಐನೂರು', 'ಆರುನೂರು', 'ಏಳುನೂರು', 'ಎಂಟುನೂರು', 'ಒಂಬೈನೂರು',
];

const KN_HUNDREDS_PREFIX = [
  '', 'ನೂರ', 'ಇನ್ನೂರ', 'ಮುನ್ನೂರ', 'ನಾನೂರ', 'ಐನೂರ', 'ಆರುನೂರ', 'ಏಳುನೂರ', 'ಎಂಟುನೂರ', 'ಒಂಬೈನೂರ',
];

function threeDigitsKn(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  if (h === 0) return r > 0 ? KN_0_TO_99[r] : '';
  if (r === 0) return KN_HUNDREDS[h];
  return `${KN_HUNDREDS_PREFIX[h]} ${KN_0_TO_99[r]}`;
}

export function amountToWordsKn(amount: number): string {
  const safe = Math.max(0, Number(amount) || 0);
  const rupees = Math.floor(safe);
  const paise = Math.round((safe - rupees) * 100);

  if (rupees === 0 && paise === 0) return 'ರೂಪಾಯಿ ಸೊನ್ನೆ ಮಾತ್ರ';

  const parts: string[] = [];
  let rem = rupees;
  const crore = Math.floor(rem / 10000000);
  rem %= 10000000;
  const lakh = Math.floor(rem / 100000);
  rem %= 100000;
  const thousand = Math.floor(rem / 1000);
  rem %= 1000;

  if (crore > 0) parts.push(`${KN_0_TO_99[Math.min(99, crore)]} ಕೋಟಿ`);
  if (lakh > 0) parts.push(`${KN_0_TO_99[Math.min(99, lakh)]} ಲಕ್ಷ`);
  if (thousand > 0) {
    parts.push(thousand === 1 ? 'ಒಂದು ಸಾವಿರ' : `${KN_0_TO_99[Math.min(99, thousand)]} ಸಾವಿರ`);
  }
  if (rem > 0) parts.push(threeDigitsKn(rem));

  let result = `ರೂಪಾಯಿ ${parts.join(' ')}`;
  if (paise > 0) {
    result += ` ಮತ್ತು ${KN_0_TO_99[Math.min(99, paise)]} ಪೈಸೆ`;
  }
  return `${result} ಮಾತ್ರ`;
}

export function daysUntilLeaseExpiry(leaseEndDate?: string): number | null {
  if (!leaseEndDate) return null;
  const m = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(leaseEndDate.trim());
  if (!m) return null;
  const end = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  if (Number.isNaN(end.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((end.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function daysBetweenDdMmYyyyAndToday(ddMmYyyy?: string): number | null {
  if (!ddMmYyyy) return null;
  const m = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(ddMmYyyy.trim());
  if (!m) return null;
  const start = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  if (Number.isNaN(start.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.max(0, Math.floor((today.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)));
}
