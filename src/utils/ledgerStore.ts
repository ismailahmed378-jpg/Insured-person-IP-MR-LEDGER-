import { parseDcRows, parseIncludedClaimIds } from '../services/dcBillService';
import {
  DcBillRecord,
  DcBillRowState,
  IpBankAccount,
  isClaimSentForPayment,
  PaymentPrintRecord,
  ReimbursementClaim,
} from '../types/claims';

// Explicit integer-paise math eliminates floating-point mismatches (e.g., 85498.08 vs 85498.88)
export function toPaise(amount: number | string | null | undefined): number {
  const n = typeof amount === 'string' ? Number(amount.replace(/,/g, '').trim()) : Number(amount ?? 0);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

export function fromPaise(paise: number): number {
  return Math.round(paise) / 100;
}

export function roundRs(amount: number | string | null | undefined): number {
  return fromPaise(toPaise(amount));
}

export function sumRs(values: Array<number | string | null | undefined>): number {
  let totalPaise = 0;
  for (const v of values) {
    totalPaise += toPaise(v);
  }
  return fromPaise(totalPaise);
}

export type PipelineStage =
  | 'received'
  | 'verified'
  | 'annexure_ready'
  | 'utr_settled'
  | 'rejected';

export const PIPELINE_STAGE_LABELS: Record<PipelineStage, string> = {
  received: 'Received',
  verified: 'Verified',
  annexure_ready: 'Annexure Ready',
  utr_settled: 'UTR Settled',
  rejected: 'Rejected',
};

export interface ValidationIssue {
  code:
    | 'invalid_mobile'
    | 'invalid_ip'
    | 'invalid_ifsc'
    | 'missing_bank_account'
    | 'zero_amount'
    | 'test_record';
  label: string;
  severity: 'error' | 'warning';
}

export function isValidMobile10(raw?: string | null): boolean {
  const digits = (raw || '').replace(/\D/g, '');
  return digits.length === 10 && /^[6-9]/.test(digits);
}

export function isValidIpNumber10(raw?: string | null): boolean {
  const digits = (raw || '').replace(/\D/g, '');
  return digits.length === 10;
}

export function isValidIfsc(raw?: string | null): boolean {
  const clean = (raw || '').trim().toUpperCase();
  return /^[A-Z]{4}0[A-Z0-9]{6}$/.test(clean);
}

export function isValidAccountNumber(raw?: string | null): boolean {
  const digits = (raw || '').replace(/[^A-Za-z0-9]/g, '');
  return digits.length >= 6 && digits.length <= 30;
}

export function isValidMicr9(raw?: string | null): boolean {
  const digits = (raw || '').replace(/\D/g, '');
  return digits.length === 9;
}

export function sanitizeEnglishBankText(
  raw: string,
  maxLen: number
): { value: string; strippedNonEnglish: boolean } {
  const cleaned = raw.replace(/[^A-Za-z0-9 .,&'()/-]/g, '');
  return {
    value: cleaned.toUpperCase().slice(0, maxLen),
    strippedNonEnglish: cleaned !== raw,
  };
}

export function isTestOrZeroGrievance(claim: {
  claimedAmount?: number;
  approvedAmount?: number;
  insuredFullName?: string;
  diagnosisOrNotes?: string;
  billType?: string;
}): boolean {
  const claimedPaise = toPaise(claim.claimedAmount);
  if (claimedPaise <= 0) return true;
  const hay = `${claim.insuredFullName || ''} ${claim.diagnosisOrNotes || ''}`;
  if (/\b(test|dummy|sample|demo)\b/i.test(hay)) return true;
  return false;
}

export function validateClaimForAnnexure(input: {
  insuredNumber?: string | null;
  mobileNumber?: string | null;
  ifscCode?: string | null;
  accountNumber?: string | null;
  claimedAmount?: number | null;
  insuredFullName?: string | null;
  diagnosisOrNotes?: string | null;
}): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!isValidIpNumber10(input.insuredNumber)) {
    issues.push({
      code: 'invalid_ip',
      label: 'IP number must be 10 digits',
      severity: 'error',
    });
  }
  if (!isValidMobile10(input.mobileNumber)) {
    issues.push({
      code: 'invalid_mobile',
      label: 'Mobile must be a valid 10-digit number',
      severity: 'error',
    });
  }
  if (!isValidAccountNumber(input.accountNumber)) {
    issues.push({
      code: 'missing_bank_account',
      label: 'Missing or invalid bank account number',
      severity: 'error',
    });
  }
  if (!isValidIfsc(input.ifscCode)) {
    issues.push({
      code: 'invalid_ifsc',
      label: 'Invalid IFSC code format',
      severity: 'error',
    });
  }
  if (toPaise(input.claimedAmount) <= 0) {
    issues.push({
      code: 'zero_amount',
      label: 'Claim amount must be greater than ₹0',
      severity: 'error',
    });
  } else if (
    isTestOrZeroGrievance({
      claimedAmount: input.claimedAmount ?? 0,
      insuredFullName: input.insuredFullName ?? '',
      diagnosisOrNotes: input.diagnosisOrNotes ?? '',
    })
  ) {
    issues.push({
      code: 'test_record',
      label: 'Flagged as potential test/sample entry',
      severity: 'warning',
    });
  }
  return issues;
}

interface ParsedSettlementEntry {
  bankUtrNumber?: string;
  amountSanctionedDate?: string;
  paymentDate?: string;
  sanctionedDate?: string;
}

function parseSettlementMap(raw?: string): Record<string, ParsedSettlementEntry> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export interface NormalizedLedgerEntry {
  claim: ReimbursementClaim;
  pipelineStage: PipelineStage;
  claimedAmount: number;
  approvedAmount: number;
  disallowedAmount: number;
  claimedPaise: number;
  approvedPaise: number;
  isAbove10k: boolean;
  dcBillNumber: string;
  dcBillDate: string;
  utrNumber: string;
  paymentDate: string;
  bankAccountNumber: string;
  bankName: string;
  branchName: string;
  ifscCode: string;
  micrCode: string;
  hasMissingBank: boolean;
  hasMissingUtr: boolean;
  isTestOrZero: boolean;
  validationIssues: ValidationIssue[];
  hasBlockingValidationError: boolean;
}

export interface LedgerDiscrepancy {
  id: string;
  title: string;
  detail: string;
  severity: 'error' | 'warning';
}

export interface NormalizedLedgerSnapshot {
  entries: NormalizedLedgerEntry[];
  entryByClaimId: Map<string, NormalizedLedgerEntry>;
  kpis: {
    totalCount: number;
    receivedCount: number;
    verifiedCount: number;
    annexureReadyCount: number;
    utrSettledCount: number;
    rejectedCount: number;
    awaitingActionCount: number;
    totalClaimed: number;
    totalApproved: number;
    totalDisallowed: number;
    approvalPct: number;
  };
  slabs: {
    above10k: { count: number; claimed: number; approved: number; pct: number };
    below10k: { count: number; claimed: number; approved: number; pct: number };
  };
  reconciliation: {
    slabMatchesTotal: boolean;
    dcBillMismatchCount: number;
    missingBankCount: number;
    missingUtrCount: number;
    validationErrorCount: number;
    testOrZeroCount: number;
    discrepancies: LedgerDiscrepancy[];
  };
  needsAttention: NormalizedLedgerEntry[];
  sentInDcBillIds: Set<string>;
}

const SLAB_THRESHOLD_PAISE = 10000 * 100;

export function buildNormalizedLedger(
  claims: ReimbursementClaim[],
  bankMap: Record<string, IpBankAccount>,
  dcBills: DcBillRecord[] = [],
  paymentPrints: PaymentPrintRecord[] = []
): NormalizedLedgerSnapshot {
  // Index DC Bill membership, row sanctions, and UTR settlements by claimId
  const dcByClaimId = new Map<
    string,
    {
      bill: DcBillRecord;
      row?: DcBillRowState;
      settlement?: ParsedSettlementEntry;
    }
  >();
  const sentInDcBillIds = new Set<string>();
  const claimIdsInPaymentPrint = new Set<string>();

  for (const pp of paymentPrints) {
    const ids = parseIncludedClaimIds(pp.includedClaimIdsJson);
    if (!ids) continue;
    for (const id of ids) claimIdsInPaymentPrint.add(id);
  }

  // Deduplicate DC bill math checks
  let dcBillMismatchCount = 0;
  const mismatchDetails: string[] = [];

  for (const bill of dcBills) {
    const rowsMap = parseDcRows(bill.rowsJson);
    const settlementMap = parseSettlementMap(bill.settlementDetailsJson);
    const parsedIds = parseIncludedClaimIds(bill.includedClaimIdsJson);
    const uniqueIds = Array.from(
      new Set((parsedIds && parsedIds.length > 0 ? parsedIds : Object.keys(rowsMap)).filter(Boolean))
    );

    let computedSanctionPaise = 0;

    for (const cid of uniqueIds) {
      sentInDcBillIds.add(cid);
      const row = rowsMap[cid];
      const settlement = settlementMap[cid];
      if (!dcByClaimId.has(cid)) {
        dcByClaimId.set(cid, { bill, row, settlement });
      }
      if (row) {
        let rowSanctionPaise = toPaise(row.sanctionAmount);
        for (const ex of row.extraLines || []) {
          rowSanctionPaise += toPaise(ex.sanctionAmount);
        }
        computedSanctionPaise += rowSanctionPaise;
      }
    }

    const savedSanctionPaise = toPaise(bill.grossSanctionTotal);
    if (
      savedSanctionPaise > 0 &&
      computedSanctionPaise > 0 &&
      Math.abs(savedSanctionPaise - computedSanctionPaise) >= 1
    ) {
      dcBillMismatchCount += 1;
      mismatchDetails.push(
        `DC Bill ${bill.dcBillNumber}: saved ₹${fromPaise(savedSanctionPaise).toFixed(2)} vs rows ₹${fromPaise(computedSanctionPaise).toFixed(2)}`
      );
    }
  }

  // Deduplicate claims by id just in case
  const seenClaims = new Set<string>();
  const entries: NormalizedLedgerEntry[] = [];
  const entryByClaimId = new Map<string, NormalizedLedgerEntry>();

  let totalClaimedPaise = 0;
  let totalApprovedPaise = 0;
  let totalDisallowedPaise = 0;

  let receivedCount = 0;
  let verifiedCount = 0;
  let annexureReadyCount = 0;
  let utrSettledCount = 0;
  let rejectedCount = 0;

  let aboveCount = 0;
  let aboveClaimedPaise = 0;
  let aboveApprovedPaise = 0;

  let belowCount = 0;
  let belowClaimedPaise = 0;
  let belowApprovedPaise = 0;

  let missingBankCount = 0;
  let missingUtrCount = 0;
  let validationErrorCount = 0;
  let testOrZeroCount = 0;

  for (const claim of claims) {
    if (!claim?.id || seenClaims.has(claim.id)) continue;
    seenClaims.add(claim.id);

    const linkedBank = bankMap[claim.ipKey];
    const bankAccountNumber = (
      linkedBank?.accountNumber || claim.accountNumber || ''
    ).trim();
    const bankName = (linkedBank?.bankName || claim.bankName || '').trim();
    const branchName = (linkedBank?.branchName || claim.branchName || '').trim();
    const ifscCode = (linkedBank?.ifscCode || claim.ifscCode || '')
      .trim()
      .toUpperCase();
    const micrCode = (linkedBank?.micrCode || claim.micrCode || '').trim();

    const dcInfo = dcByClaimId.get(claim.id);
    const utrNumber = (dcInfo?.settlement?.bankUtrNumber || '').trim();
    const paymentDate = (
      dcInfo?.settlement?.amountSanctionedDate ||
      dcInfo?.settlement?.paymentDate ||
      ''
    ).trim();
    const dcBillNumber = dcInfo?.bill?.dcBillNumber || '';
    const dcBillDate = dcInfo?.bill?.billDate || '';

    const claimedPaise = toPaise(claim.claimedAmount);
    const approvedPaise = toPaise(claim.approvedAmount);
    const disallowedPaise = Math.max(0, claimedPaise - approvedPaise);

    totalClaimedPaise += claimedPaise;
    totalApprovedPaise += approvedPaise;
    totalDisallowedPaise += disallowedPaise;

    const isAbove10k = claimedPaise > SLAB_THRESHOLD_PAISE;
    if (isAbove10k) {
      aboveCount += 1;
      aboveClaimedPaise += claimedPaise;
      aboveApprovedPaise += approvedPaise;
    } else {
      belowCount += 1;
      belowClaimedPaise += claimedPaise;
      belowApprovedPaise += approvedPaise;
    }

    // Determine canonical 4-stage pipeline state
    const isSent =
      isClaimSentForPayment(claim, sentInDcBillIds) ||
      claimIdsInPaymentPrint.has(claim.id);
    let pipelineStage: PipelineStage;
    if (claim.status === 'rejected') {
      pipelineStage = 'rejected';
      rejectedCount += 1;
    } else if (claim.status === 'settled' || utrNumber.length >= 4) {
      pipelineStage = 'utr_settled';
      utrSettledCount += 1;
    } else if (isSent || claim.forwardedToPayment || dcInfo) {
      pipelineStage = 'annexure_ready';
      annexureReadyCount += 1;
    } else if (
      claim.isCertified ||
      claim.sentToStatement ||
      claim.sentToDcBill ||
      claim.status === 'statement_ready'
    ) {
      pipelineStage = 'verified';
      verifiedCount += 1;
    } else {
      pipelineStage = 'received';
      receivedCount += 1;
    }

    const validationIssues = validateClaimForAnnexure({
      insuredNumber: claim.insuredNumber,
      mobileNumber: claim.mobileNumber,
      ifscCode,
      accountNumber: bankAccountNumber,
      claimedAmount: fromPaise(claimedPaise),
      insuredFullName: claim.insuredFullName,
      diagnosisOrNotes: claim.diagnosisOrNotes,
    });

    const hasBlockingValidationError = validationIssues.some(
      (i) => i.severity === 'error'
    );
    const hasMissingBank =
      !isValidAccountNumber(bankAccountNumber) || !isValidIfsc(ifscCode);
    const hasMissingUtr =
      pipelineStage === 'annexure_ready' && utrNumber.length < 4;
    const isTestOrZero = isTestOrZeroGrievance({
      claimedAmount: fromPaise(claimedPaise),
      approvedAmount: fromPaise(approvedPaise),
      insuredFullName: claim.insuredFullName,
      diagnosisOrNotes: claim.diagnosisOrNotes,
      billType: claim.billType,
    });

    if (hasMissingBank && pipelineStage !== 'rejected') missingBankCount += 1;
    if (hasMissingUtr) missingUtrCount += 1;
    if (hasBlockingValidationError && pipelineStage !== 'rejected') {
      validationErrorCount += 1;
    }
    if (isTestOrZero) testOrZeroCount += 1;

    const entry: NormalizedLedgerEntry = {
      claim,
      pipelineStage,
      claimedAmount: fromPaise(claimedPaise),
      approvedAmount: fromPaise(approvedPaise),
      disallowedAmount: fromPaise(disallowedPaise),
      claimedPaise,
      approvedPaise,
      isAbove10k,
      dcBillNumber,
      dcBillDate,
      utrNumber,
      paymentDate,
      bankAccountNumber,
      bankName,
      branchName,
      ifscCode,
      micrCode,
      hasMissingBank,
      hasMissingUtr,
      isTestOrZero,
      validationIssues,
      hasBlockingValidationError,
    };

    entries.push(entry);
    entryByClaimId.set(claim.id, entry);
  }

  const slabMatchesTotal =
    aboveClaimedPaise + belowClaimedPaise === totalClaimedPaise &&
    aboveApprovedPaise + belowApprovedPaise === totalApprovedPaise;

  const discrepancies: LedgerDiscrepancy[] = [];
  if (!slabMatchesTotal) {
    discrepancies.push({
      id: 'slab-mismatch',
      title: 'Slab totals do not match grand total',
      detail: 'Please refresh the ledger to recompute totals.',
      severity: 'error',
    });
  }
  if (dcBillMismatchCount > 0) {
    discrepancies.push({
      id: 'dc-mismatch',
      title: `${dcBillMismatchCount} DC Bill rounding mismatch${dcBillMismatchCount === 1 ? '' : 'es'}`,
      detail: mismatchDetails.slice(0, 2).join(' · '),
      severity: 'error',
    });
  }
  if (missingBankCount > 0) {
    discrepancies.push({
      id: 'missing-bank',
      title: `${missingBankCount} active claim${missingBankCount === 1 ? '' : 's'} missing valid bank / IFSC`,
      detail: 'Update IP Bank Directory before generating Payment Annexures.',
      severity: 'warning',
    });
  }
  if (missingUtrCount > 0) {
    discrepancies.push({
      id: 'missing-utr',
      title: `${missingUtrCount} forwarded claim${missingUtrCount === 1 ? '' : 's'} awaiting UTR`,
      detail: 'Record bank UTR numbers in Saved DC Bill Reports.',
      severity: 'warning',
    });
  }
  if (testOrZeroCount > 0) {
    discrepancies.push({
      id: 'test-or-zero',
      title: `${testOrZeroCount} ₹0 or potential test entr${testOrZeroCount === 1 ? 'y' : 'ies'}`,
      detail: 'Excluded safely when using the Hide Test / ₹0 filter.',
      severity: 'warning',
    });
  }

  // Needs Attention Queue: prioritize missing bank / validation errors / awaiting verification
  const needsAttention = entries
    .filter(
      (e) =>
        e.pipelineStage !== 'utr_settled' &&
        e.pipelineStage !== 'rejected' &&
        (e.hasMissingBank ||
          e.hasBlockingValidationError ||
          e.pipelineStage === 'received')
    )
    .sort((a, b) => {
      const score = (x: NormalizedLedgerEntry) =>
        (x.hasMissingBank ? 4 : 0) +
        (x.hasBlockingValidationError ? 2 : 0) +
        (x.pipelineStage === 'received' ? 1 : 0);
      return score(b) - score(a);
    });

  const approvalPct =
    totalClaimedPaise > 0
      ? Math.min(100, Math.round((totalApprovedPaise / totalClaimedPaise) * 1000) / 10)
      : 0;

  return {
    entries,
    entryByClaimId,
    kpis: {
      totalCount: entries.length,
      receivedCount,
      verifiedCount,
      annexureReadyCount,
      utrSettledCount,
      rejectedCount,
      awaitingActionCount: receivedCount + verifiedCount,
      totalClaimed: fromPaise(totalClaimedPaise),
      totalApproved: fromPaise(totalApprovedPaise),
      totalDisallowed: fromPaise(totalDisallowedPaise),
      approvalPct,
    },
    slabs: {
      above10k: {
        count: aboveCount,
        claimed: fromPaise(aboveClaimedPaise),
        approved: fromPaise(aboveApprovedPaise),
        pct:
          aboveClaimedPaise > 0
            ? Math.min(100, Math.round((aboveApprovedPaise / aboveClaimedPaise) * 100))
            : 0,
      },
      below10k: {
        count: belowCount,
        claimed: fromPaise(belowClaimedPaise),
        approved: fromPaise(belowApprovedPaise),
        pct:
          belowClaimedPaise > 0
            ? Math.min(100, Math.round((belowApprovedPaise / belowClaimedPaise) * 100))
            : 0,
      },
    },
    reconciliation: {
      slabMatchesTotal,
      dcBillMismatchCount,
      missingBankCount,
      missingUtrCount,
      validationErrorCount,
      testOrZeroCount,
      discrepancies,
    },
    needsAttention,
    sentInDcBillIds,
  };
}
