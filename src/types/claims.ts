import { Timestamp } from 'firebase/firestore';
import { DEFAULT_ESIC_BRANCH_OFFICE } from '../data/grievanceOptions';

export const OFFICE_INFO = {
  government: 'Government of Karnataka',
  title: 'Office of the Administrative Insurance Medical Officer',
  dispensary: 'ESI Dispensary Belawadi, Mysore - 570018',
  address: 'HUNSUR MAIN ROAD, SRS HOOTAGALLI, MYSURU-570018.',
  logoPath: '/assets/esis-logo.png?v=4',
} as const;

export type StaffRole =
  | 'intake'
  | 'pharmacist'
  | 'casework'
  | 'mis_report'
  | 'admin';

export const STAFF_ROLE_LABELS: Record<StaffRole, string> = {
  intake: 'Case Worker',
  pharmacist: 'VERIFIER',
  casework: 'VERIFIER',
  mis_report: 'MIS Report',
  admin: 'Office Administrator',
};

export const ASSIGNABLE_STAFF_ROLES: StaffRole[] = [
  'intake',
  'casework',
  'mis_report',
  'admin',
];

export const ROLE_DESIGNATION_OPTIONS: Partial<
  Record<StaffRole, readonly string[]>
> = {
  intake: [
    'SECOND DIVISION ASSISTANT (SDA)',
    'FIRST DIVISION ASSISTANT (FDA)',
  ],
  casework: ['PHARMACY OFFICER', 'SENIOR PHARMACY OFFICER'],
};

export function normalizeAssignableRole(role: StaffRole): StaffRole {
  return role === 'pharmacist' ? 'casework' : role;
}

export function getStaffRoles(
  staff?: Pick<StaffPublic, 'role' | 'roles'> | null
): StaffRole[] {
  if (!staff) return [];
  const raw =
    Array.isArray(staff.roles) && staff.roles.length > 0
      ? staff.roles
      : [staff.role];
  const unique: StaffRole[] = [];
  for (const r of raw) {
    if (
      r === 'intake' ||
      r === 'pharmacist' ||
      r === 'casework' ||
      r === 'mis_report' ||
      r === 'admin'
    ) {
      const normalized = normalizeAssignableRole(r);
      if (!unique.includes(normalized)) {
        unique.push(normalized);
      }
    }
  }
  return unique.length > 0 ? unique : [normalizeAssignableRole(staff.role)];
}

export function hasStaffRole(
  staff: Pick<StaffPublic, 'role' | 'roles'> | null | undefined,
  target: StaffRole
): boolean {
  if (!staff) return false;
  const roles = getStaffRoles(staff);
  const normTarget = normalizeAssignableRole(target);
  return roles.includes(normTarget);
}

export function hasAdminAccess(
  staff?: Pick<StaffPublic, 'role' | 'roles'> | null
): boolean {
  return hasStaffRole(staff, 'admin');
}

export function hasIntakeAccess(
  staff?: Pick<StaffPublic, 'role' | 'roles'> | null
): boolean {
  return hasStaffRole(staff, 'admin') || hasStaffRole(staff, 'intake');
}

export function hasVerifierAccess(
  staff?: Pick<StaffPublic, 'role' | 'roles'> | null
): boolean {
  return hasStaffRole(staff, 'admin') || hasStaffRole(staff, 'casework');
}

export function hasMisReportAccess(
  staff?: Pick<StaffPublic, 'role' | 'roles'> | null
): boolean {
  return hasStaffRole(staff, 'admin') || hasStaffRole(staff, 'mis_report');
}

export function getPrimaryStaffRole(roles: StaffRole[]): StaffRole {
  const unique = roles.map(normalizeAssignableRole);
  if (unique.includes('admin')) return 'admin';
  if (unique.includes('casework')) return 'casework';
  if (unique.includes('intake')) return 'intake';
  if (unique.includes('mis_report')) return 'mis_report';
  return 'intake';
}

export function formatStaffRoles(
  staff?: Pick<StaffPublic, 'role' | 'roles'> | null
): string {
  const roles = getStaffRoles(staff);
  return roles.map((r) => STAFF_ROLE_LABELS[r]).join(' · ');
}

export function getDesignationOptionsForRoles(roles: StaffRole[]): string[] {
  const opts: string[] = [];
  for (const r of roles) {
    const list = ROLE_DESIGNATION_OPTIONS[normalizeAssignableRole(r)];
    if (list) {
      for (const item of list) {
        if (!opts.includes(item)) opts.push(item);
      }
    }
  }
  return opts;
}

export function isReviewerRole(role?: StaffRole | null): boolean {
  return role === 'pharmacist' || role === 'casework' || role === 'admin';
}

export function isStaffReviewer(
  staff?: Pick<StaffPublic, 'role' | 'roles'> | null
): boolean {
  return hasVerifierAccess(staff);
}

export type ClaimStatus =
  | 'received'
  | 'under_review'
  | 'statement_ready'
  | 'settled'
  | 'rejected';

export type FormularyCompliance =
  | 'pending'
  | 'compliant'
  | 'partial_override'
  | 'non_compliant';

export type PharmacistRecommendation =
  | 'pending'
  | 'approve_full'
  | 'approve_partial'
  | 'reject'
  | 'request_documents';

export type LineCoverageStatus = 'pending' | 'covered' | 'partial' | 'excluded';

export type AuditAction =
  | 'bill_received'
  | 'bill_updated'
  | 'bank_updated'
  | 'sent_to_casework'
  | 'sent_to_verify'
  | 'sent_to_dc_bill'
  | 'sent_to_statement'
  | 'forwarded_to_payment'
  | 'statement_saved'
  | 'statement_certified'
  | 'claim_settled'
  | 'claim_rejected'
  | 'claim_reopened'
  | 'bill_objected';

export const ATTACHMENT_OPTIONS = [
  'Original Receipt',
  'Prescription Copy',
  'Medical Report',
  'Insured ID Copy',
  'Claim Form',
  'Bank Passbook Copy',
] as const;

export const PATIENT_RELATION_OPTIONS = [
  'Self',
  'Spouse',
  'Son',
  'Daughter',
  'Father',
  'Mother',
] as const;

export type PatientRelation = (typeof PATIENT_RELATION_OPTIONS)[number];

export function parsePatientRelations(raw?: string | null): PatientRelation[] {
  const parts = String(raw || '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  const selected: PatientRelation[] = [];
  for (const part of parts) {
    if (
      (PATIENT_RELATION_OPTIONS as readonly string[]).includes(part) &&
      !selected.includes(part as PatientRelation)
    ) {
      selected.push(part as PatientRelation);
    }
  }
  return selected.length > 0 ? selected : ['Self'];
}

export function sanitizePatientRelations(raw?: string | null): string {
  return parsePatientRelations(raw).join(', ');
}

export const BILL_TYPE_OPTIONS = [
  'Medicine',
  'Lab',
  'Spectacles',
  'Super Speciality Bill',
  'Grievance Cell Bill',
] as const;

export type BillType = (typeof BILL_TYPE_OPTIONS)[number];

export const VALIDATION_LIMITS = {
  ID_REGEX: /^[a-zA-Z0-9_-]+$/,
  USERNAME_REGEX: /^[a-z0-9._-]+$/,
  USERNAME_MIN: 3,
  USERNAME_MAX: 40,
  DISPLAY_NAME_MIN: 2,
  DISPLAY_NAME_MAX: 100,
  DEPARTMENT_MAX: 80,
  LICENSE_MAX: 60,
  EMAIL_MAX: 160,
  PHONE_MAX: 40,
  INSURED_NAME_MIN: 2,
  INSURED_NAME_MAX: 120,
  INSURED_NUMBER_MIN: 1,
  INSURED_NUMBER_MAX: 60,
  MOBILE_MAX: 20,
  BILL_NUMBER_MAX: 60,
  FACILITY_MAX: 120,
  NOTES_MAX: 1000,
  ACCOUNT_MIN: 4,
  ACCOUNT_MAX: 40,
  BANK_NAME_MIN: 2,
  BANK_NAME_MAX: 100,
  BRANCH_NAME_MIN: 1,
  BRANCH_NAME_MAX: 100,
  IFSC_REGEX: /^[A-Z0-9]+$/,
  IFSC_MIN: 4,
  IFSC_MAX: 20,
  MICR_REGEX: /^[0-9]*$/,
  MICR_MAX: 15,
  ACCOUNT_HOLDER_MAX: 120,
  ENGLISH_BANK_TEXT_REGEX: /^[A-Za-z0-9 .,&'()/-]*$/,
  STATEMENT_MAX: 4000,
  MEDICATION_MIN: 1,
  MEDICATION_MAX: 140,
  DOSAGE_MAX: 80,
  PHARMACIST_NOTE_MAX: 300,
  OBJECTION_REASON_MAX: 500,
  SUMMARY_MAX: 300,
} as const;

export interface StaffPublic {
  uid: string;
  username: string;
  displayName: string;
  role: StaffRole;
  roles?: StaffRole[];
  department: string;
  licenseNumber: string;
  active: boolean;
  mustChangeCredentials?: boolean;
  requestedUsername?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface IpBankAccount {
  ipKey: string;
  insuredNumber: string;
  insuredName: string;
  mobileNumber: string;
  accountNumber: string;
  bankName: string;
  branchName: string;
  ifscCode: string;
  micrCode?: string;
  accountHolderName?: string;
  createdByUid: string;
  updatedByUid: string;
  createdByUsername: string;
  updatedByUsername: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ReimbursementClaim {
  id: string;
  serialNumber: string;
  serialSeq: number;
  financialYear: string;
  receivedDate: string; // dd-mm-yyyy
  receivedDateIso: string; // yyyy-mm-dd
  acceptedDate?: string; // DD/MM/YYYY
  insuredFullName: string;
  insuredNumber: string;
  ipKey: string;
  mobileNumber: string;
  billNumber: string;
  patientRelation?: PatientRelation | string;
  billType?: BillType | string;
  grievanceFormJson?: string;
  providerFacility: string;
  diagnosisOrNotes: string;
  attachmentsChecklist: string[];
  accountNumber: string;
  bankName: string;
  branchName: string;
  ifscCode: string;
  micrCode?: string;
  accountHolderName?: string;
  claimedAmount: number;
  approvedAmount: number;
  disallowedAmount: number;
  currency: string;
  lineItemCount: number;
  status: ClaimStatus;
  receivedByUid: string;
  receivedByUsername: string;
  receivedByName: string;
  sentToCasework?: boolean;
  assignedCaseworkUid?: string;
  assignedCaseworkUsername?: string;
  assignedCaseworkName?: string;
  sentToCaseworkAtIso?: string;
  sentToVerify?: boolean;
  sentToVerifyAtIso?: string;
  sentToVerifyByUid?: string;
  sentToVerifyByUsername?: string;
  sentToDcBill?: boolean;
  sentToDcBillAtIso?: string;
  sentToDcBillByUid?: string;
  sentToDcBillByUsername?: string;
  sentToStatement?: boolean;
  sentToStatementAtIso?: string;
  sentToStatementByUid?: string;
  sentToStatementByUsername?: string;
  forwardedToPayment?: boolean;
  forwardedToPaymentAtIso?: string;
  forwardedToPaymentByUid?: string;
  forwardedToPaymentByUsername?: string;
  isObjected?: boolean;
  objectionReason?: string;
  objectionRaisedAtIso?: string;
  objectionRaisedByUid?: string;
  objectionRaisedByUsername?: string;
  objectionRaisedByName?: string;
  objectionResolvedAtIso?: string;
  pharmacistUid: string;
  pharmacistUsername: string;
  pharmacistName: string;
  pharmacistLicense: string;
  pharmacistStatement: string;
  formularyCompliance: FormularyCompliance;
  recommendation: PharmacistRecommendation;
  isCertified: boolean;
  certifiedAtIso: string;
  hospitalApprovalUpdatedAtIso?: string;
  amountSanctionedDate?: string; // yyyy-mm-dd or dd-mm-yyyy
  bankUtrNumber?: string;
  settledAtIso?: string;
  rejectedAtIso?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ClaimLineItem {
  id: string;
  claimId: string;
  medicationName: string;
  dosageForm: string;
  quantity: number;
  unitPrice: number;
  claimedLineTotal: number;
  approvedLineTotal: number;
  coverageStatus: LineCoverageStatus;
  pharmacistNote: string;
  createdByUid: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ClaimAuditLog {
  id: string;
  claimId: string;
  action: AuditAction;
  actorUid: string;
  actorUsername: string;
  actorName: string;
  summary: string;
  createdAt: Timestamp;
}

export const STATUS_LABELS: Record<ClaimStatus, string> = {
  received: 'Bill Received',
  under_review: 'Under Verifier Review',
  statement_ready: 'Statement Certified',
  settled: 'Settled',
  rejected: 'Rejected',
};

export function isClaimSentForPayment(
  claim: Pick<ReimbursementClaim, 'id' | 'status' | 'forwardedToPayment'>,
  sentInDcBillIds?: Set<string>,
  optimisticForwardedIds?: Set<string>
): boolean {
  return (
    claim.status === 'statement_ready' ||
    claim.status === 'settled' ||
    Boolean(claim.forwardedToPayment) ||
    Boolean(optimisticForwardedIds?.has(claim.id)) ||
    Boolean(sentInDcBillIds?.has(claim.id))
  );
}

export function getClaimDisplayStatus(
  claim: Pick<
    ReimbursementClaim,
    'id' | 'status' | 'forwardedToPayment' | 'isObjected'
  >,
  sentInDcBillIds?: Set<string>
): string {
  if (claim.status === 'settled' || claim.status === 'rejected') {
    return STATUS_LABELS[claim.status];
  }
  if (claim.isObjected) {
    return 'Objection — Returned to BILL RECEIVE';
  }
  if (
    Boolean(claim.forwardedToPayment) ||
    Boolean(sentInDcBillIds?.has(claim.id))
  ) {
    return 'Forwarded to Payment';
  }
  return STATUS_LABELS[claim.status] || claim.status;
}

export const FORMULARY_LABELS: Record<FormularyCompliance, string> = {
  pending: 'Pending Evaluation',
  compliant: 'ESI Formulary Compliant',
  partial_override: 'Partial / Medical Justification',
  non_compliant: 'Non-Formulary / Excluded',
};

export const RECOMMENDATION_LABELS: Record<PharmacistRecommendation, string> = {
  pending: 'Pending Statement',
  approve_full: 'Approve Full Reimbursement',
  approve_partial: 'Approve Partial Reimbursement',
  reject: 'Reject Claim',
  request_documents: 'Hold — Missing Documents',
};

export function getFinancialYear(date = new Date()): string {
  const month = date.getMonth(); // 0=Jan .. 3=Apr .. 11=Dec
  const year = date.getFullYear();
  if (month >= 3) {
    return `${year}-${year + 1}`;
  }
  return `${year - 1}-${year}`;
}

export const FINANCIAL_YEAR_BASE_START = 2026;
export const FINANCIAL_YEAR_SPAN_YEARS = 20;

/**
 * Normalize any FY representation ("2026-2027", "2026–27", "2026/27", "2026-27")
 * to the canonical display format "2026-27".
 */
export function formatFinancialYearShort(fy?: string | null): string {
  const clean = (fy || '').trim().replace(/[–—]/g, '-');
  if (!clean) return '';
  const longMatch = /^(\d{4})[-/]\d{2}(\d{2})$/.exec(clean);
  if (longMatch) {
    return `${longMatch[1]}-${longMatch[2]}`;
  }
  const shortMatch = /^(\d{4})[-/](\d{2})$/.exec(clean);
  if (shortMatch) {
    return `${shortMatch[1]}-${shortMatch[2]}`;
  }
  return clean;
}

/**
 * Display a claim serial number cleanly:
 * - Official FY format (e.g. "01202627", "100202627") passes through unchanged.
 * - Legacy slash format (e.g. "01/2026-2027") displays as "01/2026-27".
 */
export function formatSerialWithShortFy(serial?: string | null): string {
  const clean = (serial || '').trim();
  if (!clean) return '';
  return clean.replace(/^(\d+)\/(\d{4})[-–—/]\d{2}(\d{2})$/, '$1/$2-$3');
}

/**
 * Formats an Indian Financial Year bill serial number as <2-digit-padded-SNo><FYstartYYYY><FYendYY> (no slash).
 * Example: seq=1, fy="2026-2027" -> "01202627"; seq=100, fy="2026-2027" -> "100202627"; seq=1, fy="2027-2028" -> "01202728".
 */
export function formatOfficialSerialNumber(
  seq: number,
  financialYear: string = getFinancialYear()
): string {
  const clamped = Math.max(1, Math.min(99999, Math.floor(Number(seq) || 1)));
  const padded = String(clamped).padStart(2, '0');
  const match = /^(\d{4})-(\d{2}|\d{4})$/.exec(String(financialYear || '').trim());
  const startYear = match ? match[1] : String(getFinancialYear().slice(0, 4));
  const endYY = match
    ? match[2].length === 4
      ? match[2].slice(-2)
      : match[2]
    : String((Number(startYear) + 1) % 100).padStart(2, '0');
  return `${padded}${startYear}${endYY}`;
}

/** Converts DD-MM-YYYY, YYYY-MM-DD, or DD/MM/YYYY to official DD/MM/YYYY format. */
export function formatDdMmYyyySlash(raw?: string | null): string {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  const dmy = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(clean);
  if (dmy) return `${dmy[1]}/${dmy[2]}/${dmy[3]}`;
  return clean.slice(0, 20);
}

export interface FinancialYearDateRange {
  fyShort: string;
  startYear: number;
  endYear: number;
  startDate: string; // DD-MM-YYYY (01-04-YYYY)
  endDate: string; // DD-MM-YYYY (31-03-(YYYY+1))
  startIso: string; // YYYY-04-01
  endIso: string; // (YYYY+1)-03-31
}

export function getFinancialYearDateRange(
  fy?: string | null
): FinancialYearDateRange | null {
  const fyShort = formatFinancialYearShort(fy);
  const m = /^(\d{4})-(\d{2})$/.exec(fyShort);
  if (!m) return null;
  const startYear = Number(m[1]);
  if (!Number.isFinite(startYear) || startYear < 1900) return null;
  const endYear = startYear + 1;
  return {
    fyShort,
    startYear,
    endYear,
    startDate: `01-04-${startYear}`,
    endDate: `31-03-${endYear}`,
    startIso: `${startYear}-04-01`,
    endIso: `${endYear}-03-31`,
  };
}

/**
 * Returns 20 consecutive financial years starting from 2026-27 (01-04-2026 to 31-03-2027)
 * through 2045-46, plus the current FY and any extra FYs from saved records,
 * all formatted strictly as "YYYY-YY" (e.g. "2026-27").
 */
export function getFinancialYearOptions(
  extraFys?: Iterable<string | null | undefined>,
  startYear = FINANCIAL_YEAR_BASE_START,
  count = FINANCIAL_YEAR_SPAN_YEARS
): string[] {
  const set = new Set<string>();
  for (let i = 0; i < count; i += 1) {
    const sy = startYear + i;
    const endShort = String((sy + 1) % 100).padStart(2, '0');
    set.add(`${sy}-${endShort}`);
  }
  const currentShort = getDcFinancialYearShort();
  if (/^\d{4}-\d{2}$/.test(currentShort)) {
    set.add(currentShort);
  }
  if (extraFys) {
    for (const raw of extraFys) {
      const normalized = formatFinancialYearShort(raw);
      if (normalized && /^\d{4}-\d{2}$/.test(normalized)) {
        set.add(normalized);
      }
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

export function formatDdMmYyyy(date = new Date()): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

export function formatIsoDate(date = new Date()): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${yyyy}-${mm}-${dd}`;
}

export function isoToDdMmYyyy(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [y, m, d] = iso.split('-');
  return `${d}-${m}-${y}`;
}

export function formatIsoTimestampDdMmYyyy(iso?: string | null): string {
  if (!iso || typeof iso !== 'string') return '—';
  const trimmed = iso.trim();
  const datePart = trimmed.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
    return isoToDdMmYyyy(datePart);
  }
  if (/^\d{2}-\d{2}-\d{4}$/.test(trimmed)) return trimmed;
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(trimmed)) return trimmed.replace(/\//g, '-');
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return formatDdMmYyyy(parsed);
  }
  return '—';
}

export function normalizeIpKey(insuredNumber: string): string {
  const cleaned = insuredNumber
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  return cleaned || 'IP_UNKNOWN';
}

export function formatRs(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount || 0);
}

export interface DcSplitColumn {
  id: string;
  label: string;
  kind?: 'text' | 'billType' | 'sanction';
}

export interface DcBillExtraLine {
  id: string;
  billNumber?: string;
  billDate?: string;
  billType: string;
  sanctionAmount: string;
}

export interface DcBillRowState {
  claimId: string;
  sanctionAmount: string;
  ipAltName?: string;
  patientName?: string;
  billNumber?: string;
  billDate?: string;
  billTypeOverride?: string;
  extraLines?: DcBillExtraLine[];
  splits: Record<string, string>;
}

export interface DcBillSettlementEntry {
  amountSanctionedDate: string; // dd-mm-yyyy or yyyy-mm-dd
  bankUtrNumber: string;
  updatedAtIso?: string;
  updatedByUsername?: string;
}

export interface DcBillRecord {
  id: string;
  dcBillNumber: string;
  dcBillSeq: number;
  financialYearShort: string;
  billDate: string; // dd/mm/yyyy
  splitColumnsJson: string;
  rowsJson: string;
  includedClaimIdsJson: string;
  grossSanctionTotal: number;
  totalClaimedAmount: number;
  certifications: string;
  settlementDetailsJson?: string;
  createdByUid: string;
  createdByUsername: string;
  updatedByUid: string;
  updatedByUsername: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PaymentPrintRow {
  slNo: string;
  dcBillNumber: string;
  ipNumber: string;
  accountHolderName: string;
  accountNumber: string;
  bankName: string;
  branchName: string;
  ifscCode: string;
  amount: number;
}

export interface PaymentPrintRecord {
  id: string;
  letterNumber: string;
  letterSeq: number;
  fyShort: string;
  letterDate: string;
  paperSize: 'a4' | 'legal' | 'a5' | 'letter';
  orientation: 'portrait' | 'landscape';
  rowsJson: string;
  includedDcBillIdsJson: string;
  includedClaimIdsJson: string;
  rowCount: number;
  totalAmount: number;
  printedAtIso: string;
  createdByUid: string;
  createdByUsername: string;
  updatedByUid: string;
  updatedByUsername: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export function getDcFinancialYearShort(date = new Date()): string {
  const month = date.getMonth(); // 0=Jan .. 3=Apr .. 11=Dec
  const year = date.getFullYear();
  const startYear = month >= 3 ? year : year - 1;
  const endShort = String((startYear + 1) % 100).padStart(2, '0');
  return `${startYear}-${endShort}`;
}

export function formatSlashDate(date = new Date()): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function toSlashDate(dateStr?: string, isoStr?: string): string {
  if (isoStr && /^\d{4}-\d{2}-\d{2}$/.test(isoStr)) {
    const [y, m, d] = isoStr.split('-');
    return `${d}/${m}/${y}`;
  }
  if (dateStr && /^\d{2}-\d{2}-\d{4}$/.test(dateStr)) {
    return dateStr.replace(/-/g, '/');
  }
  if (dateStr && /^\d{2}\/\d{2}\/\d{4}$/.test(dateStr)) {
    return dateStr;
  }
  return dateStr || '';
}

export function formatCompactDateToSlash(raw: string): string {
  const trimmed = raw.trim();
  // Pure 8-digit compact date: 01012026 -> 01/01/2026
  if (/^\d{8}$/.test(trimmed)) {
    return `${trimmed.slice(0, 2)}/${trimmed.slice(2, 4)}/${trimmed.slice(4, 8)}`;
  }
  // Separated with -, ., or space: 01-01-2026 / 01.01.2026 / 01 01 2026 -> 01/01/2026
  const sepMatch = /^(\d{2})[-.\s]+(\d{2})[-.\s]+(\d{4})$/.exec(trimmed);
  if (sepMatch) {
    return `${sepMatch[1]}/${sepMatch[2]}/${sepMatch[3]}`;
  }
  // Compact 8 digits wrapped with extra spaces (e.g., pasted "01012026 ")
  const digitsOnly = trimmed.replace(/\s+/g, '');
  if (/^\d{8}$/.test(digitsOnly)) {
    return `${digitsOnly.slice(0, 2)}/${digitsOnly.slice(2, 4)}/${digitsOnly.slice(4, 8)}`;
  }
  return raw;
}

export function formatCompactDateToDash(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const expandYear = (yy: string) => (Number(yy) >= 80 ? `19${yy}` : `20${yy}`);
  const compact = trimmed.replace(/\s+/g, '');
  // Pure 6-digit compact date: ddmmyy (e.g. 251226 -> 25-12-2026)
  if (/^\d{6}$/.test(compact)) {
    return `${compact.slice(0, 2)}-${compact.slice(2, 4)}-${expandYear(compact.slice(4, 6))}`;
  }
  // Pure 8-digit compact date: ddmmyyyy (e.g. 25122026 -> 25-12-2026)
  if (/^\d{8}$/.test(compact)) {
    return `${compact.slice(0, 2)}-${compact.slice(2, 4)}-${compact.slice(4, 8)}`;
  }
  // Separated dd/mm/yy, dd-mm-yy, dd.mm.yy -> dd-mm-yyyy
  const sep6 = /^(\d{2})[/.\-\s]+(\d{2})[/.\-\s]+(\d{2})$/.exec(trimmed);
  if (sep6) {
    return `${sep6[1]}-${sep6[2]}-${expandYear(sep6[3])}`;
  }
  // Separated dd/mm/yyyy, dd-mm-yyyy, dd.mm.yyyy -> dd-mm-yyyy
  const sep8 = /^(\d{2})[/.\-\s]+(\d{2})[/.\-\s]+(\d{4})$/.exec(trimmed);
  if (sep8) {
    return `${sep8[1]}-${sep8[2]}-${sep8[3]}`;
  }
  return raw;
}

export function computeNextGrievanceRefNumber(
  claims: Array<{ grievanceFormJson?: string | null }>,
  fyShort = getDcFinancialYearShort()
): string {
  let maxSeq = 0;
  const escapedFy = fyShort.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`^(\\d+)\\s*\\/\\s*${escapedFy}$`, 'i');

  for (const c of claims) {
    if (!c.grievanceFormJson) continue;
    const parsed = parseGrievanceFormJson(c.grievanceFormJson);
    const ref = (parsed?.refNumber || '').trim();
    if (!ref) continue;
    const match = pattern.exec(ref);
    if (match) {
      const seq = parseInt(match[1], 10);
      if (Number.isFinite(seq) && seq > maxSeq) {
        maxSeq = seq;
      }
    }
  }

  return `${String(maxSeq + 1).padStart(2, '0')}/${fyShort}`;
}

export const GRIEVANCE_FORM_JSON_MAX = 8000;

export interface GrievanceCellFormData {
  refNumber: string;
  dated: string;
  meetingDate: string;
  ercFileNo: string;
  tokenNo: string;
  ipName: string;
  ipCardNo: string;
  patientName: string;
  relationship: string;
  esiDispensary: string;
  esicBranchOffice: string;
  dateOfRegistration: string;
  mlc: '' | 'YES' | 'NO';
  roadAccidentInjury: string;
  privateHospitalName: string;
  dateOfAdmission: string;
  dateOfDischarge: string;
  diagnosis: string;
  approxAmountClaimed: string;
  decision: '' | 'allow' | 'reject';
  decisionReason: string;
  // ESI Hospital, Mysore approval tracking (stored inside grievanceFormJson)
  sentToApprovalDate?: string;
  hospitalApprovalStatus?: '' | 'approved' | 'objection';
  hospitalApprovalDate?: string;
  hospitalApprovalRemarks?: string;
}

export const GRIEVANCE_HOSPITAL_LABELS = {
  sectionTitle: 'ESI Hospital, Mysore — Approval Tracking',
  sentDateLabel: 'Sent to ESI Hospital, Mysore for Approval (Date)',
  statusLabel: 'ESI Hospital, Mysore Status',
  pendingOption: 'Pending — Awaiting Decision',
  approvedOption: 'Approved by ESI Hospital, Mysore',
  objectionOption: 'Objection from ESI Hospital, Mysore',
  approvedDateLabel: 'Approved by ESI Hospital, Mysore (Date)',
  objectionDateLabel: 'Objection from ESI Hospital, Mysore (Date)',
  defaultDateLabel: 'Approval / Objection Date (Manual)',
  remarksLabel: 'Remarks (Optional)',
  objectionRemarksLabel: 'Objection Reason / Remarks (Optional)',
} as const;

export function isGrievanceApprovedForVerifier(
  data?: GrievanceCellFormData | null
): boolean {
  if (!data) return false;
  return (
    Boolean((data.sentToApprovalDate || '').trim()) &&
    data.hospitalApprovalStatus === 'approved' &&
    Boolean((data.hospitalApprovalDate || '').trim())
  );
}

export function createDefaultGrievanceFormData(prefill?: {
  ipName?: string;
  ipCardNo?: string;
  relationship?: string;
  approxAmountClaimed?: string;
  dateOfRegistration?: string;
  dated?: string;
}): GrievanceCellFormData {
  const todaySlash = formatSlashDate(new Date());
  const relationship = prefill?.relationship || 'Self';
  const ipName = prefill?.ipName || '';
  return {
    refNumber: '',
    dated: prefill?.dated || todaySlash,
    meetingDate: '',
    ercFileNo: '',
    tokenNo: '',
    ipName,
    ipCardNo: prefill?.ipCardNo || '',
    patientName: relationship === 'Self' ? ipName : '',
    relationship,
    esiDispensary: 'ESI Dispensary Belawadi, Mysuru',
    esicBranchOffice: DEFAULT_ESIC_BRANCH_OFFICE,
    dateOfRegistration: prefill?.dateOfRegistration ?? '',
    mlc: '',
    roadAccidentInjury: '',
    privateHospitalName: '',
    dateOfAdmission: '',
    dateOfDischarge: '',
    diagnosis: '',
    approxAmountClaimed: prefill?.approxAmountClaimed || '',
    decision: '',
    decisionReason: '',
    sentToApprovalDate: '',
    hospitalApprovalStatus: '',
    hospitalApprovalDate: '',
    hospitalApprovalRemarks: '',
  };
}

export function parseGrievanceFormJson(
  raw?: string | null
): GrievanceCellFormData | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw) as Partial<GrievanceCellFormData>;
    if (!parsed || typeof parsed !== 'object') return null;
    const base = createDefaultGrievanceFormData({ dated: '', dateOfRegistration: '' });
    const str = (v: unknown, max = 400) =>
      typeof v === 'string' ? v.slice(0, max) : '';
    return {
      refNumber: str(parsed.refNumber, 120),
      dated: str(parsed.dated, 40),
      meetingDate: str(parsed.meetingDate, 60),
      ercFileNo: str(parsed.ercFileNo, 120),
      tokenNo: str(parsed.tokenNo, 60),
      ipName: str(parsed.ipName, 160),
      ipCardNo: str(parsed.ipCardNo, 80),
      patientName: str(parsed.patientName, 160),
      relationship: str(parsed.relationship, 80),
      esiDispensary: str(parsed.esiDispensary, 160) || base.esiDispensary,
      esicBranchOffice:
        str(parsed.esicBranchOffice, 160) || DEFAULT_ESIC_BRANCH_OFFICE,
      dateOfRegistration: str(parsed.dateOfRegistration, 60),
      mlc:
        parsed.mlc === 'YES' || parsed.mlc === 'NO' ? parsed.mlc : '',
      roadAccidentInjury: str(parsed.roadAccidentInjury, 240),
      privateHospitalName: str(parsed.privateHospitalName, 240),
      dateOfAdmission: str(parsed.dateOfAdmission, 60),
      dateOfDischarge: str(parsed.dateOfDischarge, 60),
      diagnosis: str(parsed.diagnosis, 600),
      approxAmountClaimed: str(parsed.approxAmountClaimed, 40),
      decision:
        parsed.decision === 'allow' || parsed.decision === 'reject'
          ? parsed.decision
          : '',
      decisionReason: str(parsed.decisionReason, 1500),
      sentToApprovalDate: str(parsed.sentToApprovalDate, 40),
      hospitalApprovalStatus:
        parsed.hospitalApprovalStatus === 'approved' ||
        parsed.hospitalApprovalStatus === 'objection'
          ? parsed.hospitalApprovalStatus
          : '',
      hospitalApprovalDate: str(parsed.hospitalApprovalDate, 40),
      hospitalApprovalRemarks: str(parsed.hospitalApprovalRemarks, 600),
    };
  } catch {
    return null;
  }
}

export function serializeGrievanceForm(
  data?: GrievanceCellFormData | null
): string {
  if (!data) return '';
  try {
    const json = JSON.stringify(data);
    return json.length <= GRIEVANCE_FORM_JSON_MAX ? json : '';
  } catch {
    return '';
  }
}

/**
 * Serializes GrievanceCellFormData while preserving sibling keys stored in
 * the same claim.grievanceFormJson field (such as `msSanction` for > ₹10,000
 * ESI Hospital, Mysore approval tracking).
 */
export function serializeGrievanceFormPreservingExtras(
  data?: GrievanceCellFormData | null,
  existingRaw?: string | null
): string {
  if (!data) return '';
  let extras: Record<string, unknown> = {};
  if (existingRaw && typeof existingRaw === 'string') {
    try {
      const parsed = JSON.parse(existingRaw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const rec = parsed as Record<string, unknown>;
        if (rec.msSanction && typeof rec.msSanction === 'object') {
          extras = { msSanction: rec.msSanction };
        }
      }
    } catch {
      extras = {};
    }
  }
  try {
    const json = JSON.stringify({ ...extras, ...data });
    return json.length <= GRIEVANCE_FORM_JSON_MAX ? json : '';
  } catch {
    return '';
  }
}


