import { ReimbursementClaim } from '../types/claims';
import {
  fromPaise,
  NormalizedLedgerSnapshot,
  toPaise,
} from './ledgerStore';

export interface YearEndMonthRow {
  key: string;
  labelEn: string;
  labelKn: string;
  count: number;
  claimed: number;
  approved: number;
  settledCount: number;
  settledAmount: number;
  pendingCount: number;
  remainingAmount: number;
  rejectedCount: number;
}

export interface YearEndReconciliation {
  yearLabel: string;
  periodStartIso: string;
  periodEndIso: string;
  // Carry-forward from prior years (receivedDateIso < periodStartIso)
  openingPendingCount: number;
  openingPendingClaimed: number;
  openingPendingApproved: number;
  openingPendingEffective: number;
  priorSettledThisYearCount: number;
  priorSettledThisYearAmount: number;
  // Bills received during this year (filtered set)
  receivedCount: number;
  receivedClaimed: number;
  receivedApproved: number;
  totalDisallowed: number;
  // Settled split (within this year's received bills)
  settledWithUtrCount: number;
  settledWithUtrClaimed: number;
  settledWithUtrApproved: number;
  settledNoUtrCount: number;
  settledNoUtrClaimed: number;
  settledNoUtrApproved: number;
  settledTotalCount: number;
  settledTotalAmount: number;
  // Remaining to settlement (within this year's received bills)
  remainingCount: number;
  remainingClaimed: number;
  remainingApproved: number;
  remainingEffective: number;
  // Mutually exclusive stage breakdown of remaining
  atBillReceiveCount: number;
  atBillReceiveAmount: number;
  atVerifierCount: number;
  atVerifierAmount: number;
  awaitingUtrCount: number;
  awaitingUtrAmount: number;
  activeObjectionCount: number;
  activeObjectionAmount: number;
  // Rejected (within this year's received bills)
  rejectedCount: number;
  rejectedClaimed: number;
  // Year-end carry-forward closing pending (ALL bills received <= periodEndIso still open)
  closingPendingCount: number;
  closingPendingClaimed: number;
  closingPendingApproved: number;
  closingPendingEffective: number;
  // 12-Month Breakdown
  months: YearEndMonthRow[];
}

function normalizeDateToIso(raw?: string): string {
  const s = (raw || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const slash = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  if (slash) return `${slash[3]}-${slash[2]}-${slash[1]}`;
  const dash = /^(\d{2})-(\d{2})-(\d{4})$/.exec(s);
  if (dash) return `${dash[3]}-${dash[2]}-${dash[1]}`;
  return '';
}

function effectiveAmountPaise(c: ReimbursementClaim): number {
  const app = toPaise(c.approvedAmount);
  return app > 0 ? app : toPaise(c.claimedAmount);
}

function settledAmountPaise(c: ReimbursementClaim): number {
  const app = toPaise(c.approvedAmount);
  return app > 0 ? app : toPaise(c.claimedAmount);
}

export function buildYearEndReconciliation(params: {
  allClaims: ReimbursementClaim[];
  yearClaims: ReimbursementClaim[];
  ledger: NormalizedLedgerSnapshot;
  sentInDcBillIds: Set<string>;
  yearLabel: string;
  periodStartIso: string;
  periodEndIso: string;
  monthKeys: Array<{ key: string; labelEn: string; labelKn: string }>;
}): YearEndReconciliation {
  const {
    allClaims,
    yearClaims,
    ledger,
    sentInDcBillIds,
    yearLabel,
    periodStartIso,
    periodEndIso,
    monthKeys,
  } = params;

  const isSettledRecord = (c: ReimbursementClaim): { settled: boolean; hasUtr: boolean; paymentIso: string } => {
    const entry = ledger.entryByClaimId.get(c.id);
    const utr = (entry?.utrNumber || '').trim();
    const hasUtr = utr.length >= 4;
    const paymentIso = normalizeDateToIso(entry?.paymentDate || c.forwardedToPaymentAtIso);
    const settled = c.status === 'settled' || hasUtr;
    return { settled, hasUtr, paymentIso };
  };

  // 1. Opening Pending & Prior-Year Bills Settled During This Year
  let openingPendingCount = 0;
  let openingPendingClaimedP = 0;
  let openingPendingApprovedP = 0;
  let openingPendingEffectiveP = 0;
  let priorSettledThisYearCount = 0;
  let priorSettledThisYearAmountP = 0;
  let priorStillOpenCount = 0;
  let priorStillOpenClaimedP = 0;
  let priorStillOpenApprovedP = 0;
  let priorStillOpenEffectiveP = 0;

  for (const c of allClaims) {
    const recIso = normalizeDateToIso(c.receivedDateIso || c.receivedDate);
    if (!recIso || recIso >= periodStartIso) continue;
    if (c.status === 'rejected') continue;
    const { settled, paymentIso } = isSettledRecord(c);
    const clmP = toPaise(c.claimedAmount);
    const appP = toPaise(c.approvedAmount);
    const effP = effectiveAmountPaise(c);

    if (!settled) {
      openingPendingCount += 1;
      openingPendingClaimedP += clmP;
      openingPendingApprovedP += appP;
      openingPendingEffectiveP += effP;
      priorStillOpenCount += 1;
      priorStillOpenClaimedP += clmP;
      priorStillOpenApprovedP += appP;
      priorStillOpenEffectiveP += effP;
    } else if (paymentIso && paymentIso >= periodStartIso) {
      // Was still pending when this year began, settled during/after this year start
      openingPendingCount += 1;
      openingPendingClaimedP += clmP;
      openingPendingApprovedP += appP;
      openingPendingEffectiveP += effP;
      if (paymentIso <= periodEndIso) {
        priorSettledThisYearCount += 1;
        priorSettledThisYearAmountP += settledAmountPaise(c);
      } else {
        priorStillOpenCount += 1;
        priorStillOpenClaimedP += clmP;
        priorStillOpenApprovedP += appP;
        priorStillOpenEffectiveP += effP;
      }
    }
  }

  // 2. Month buckets & This Year's Mutually Exclusive Breakdown
  const buckets = new Map<
    string,
    {
      count: number;
      claimedP: number;
      approvedP: number;
      settledCount: number;
      settledP: number;
      pendingCount: number;
      remainingP: number;
      rejectedCount: number;
    }
  >();
  for (const mk of monthKeys) {
    buckets.set(mk.key, {
      count: 0,
      claimedP: 0,
      approvedP: 0,
      settledCount: 0,
      settledP: 0,
      pendingCount: 0,
      remainingP: 0,
      rejectedCount: 0,
    });
  }

  let receivedClaimedP = 0;
  let receivedApprovedP = 0;
  let totalDisallowedP = 0;

  let settledWithUtrCount = 0;
  let settledWithUtrClaimedP = 0;
  let settledWithUtrApprovedP = 0;
  let settledNoUtrCount = 0;
  let settledNoUtrClaimedP = 0;
  let settledNoUtrApprovedP = 0;

  let remainingCount = 0;
  let remainingClaimedP = 0;
  let remainingApprovedP = 0;
  let remainingEffectiveP = 0;

  let atBillReceiveCount = 0;
  let atBillReceiveAmountP = 0;
  let atVerifierCount = 0;
  let atVerifierAmountP = 0;
  let awaitingUtrCount = 0;
  let awaitingUtrAmountP = 0;
  let activeObjectionCount = 0;
  let activeObjectionAmountP = 0;

  let rejectedCount = 0;
  let rejectedClaimedP = 0;

  for (const c of yearClaims) {
    const clmP = toPaise(c.claimedAmount);
    const appP = toPaise(c.approvedAmount);
    const disP = toPaise(c.disallowedAmount);
    const effP = effectiveAmountPaise(c);
    const setP = settledAmountPaise(c);

    receivedClaimedP += clmP;
    receivedApprovedP += appP;
    totalDisallowedP += disP;

    const mk = normalizeDateToIso(c.receivedDateIso || c.receivedDate).slice(0, 7);
    const b = buckets.get(mk);
    if (b) {
      b.count += 1;
      b.claimedP += clmP;
      b.approvedP += appP;
    }

    if (c.status === 'rejected') {
      rejectedCount += 1;
      rejectedClaimedP += clmP;
      if (b) b.rejectedCount += 1;
      continue;
    }

    const entry = ledger.entryByClaimId.get(c.id);
    const { settled, hasUtr } = isSettledRecord(c);

    if (settled) {
      if (hasUtr) {
        settledWithUtrCount += 1;
        settledWithUtrClaimedP += clmP;
        settledWithUtrApprovedP += setP;
      } else {
        settledNoUtrCount += 1;
        settledNoUtrClaimedP += clmP;
        settledNoUtrApprovedP += setP;
      }
      if (b) {
        b.settledCount += 1;
        b.settledP += setP;
      }
      continue;
    }

    // Active / Remaining to Settlement
    remainingCount += 1;
    remainingClaimedP += clmP;
    remainingApprovedP += appP;
    remainingEffectiveP += effP;
    if (b) {
      b.pendingCount += 1;
      b.remainingP += effP;
    }

    if (c.isObjected) {
      activeObjectionCount += 1;
      activeObjectionAmountP += effP;
    } else if (
      entry?.pipelineStage === 'annexure_ready' ||
      Boolean(c.forwardedToPayment) ||
      sentInDcBillIds.has(c.id)
    ) {
      awaitingUtrCount += 1;
      awaitingUtrAmountP += effP;
    } else if (
      entry?.pipelineStage === 'verified' ||
      c.status === 'statement_ready' ||
      c.status === 'under_review' ||
      c.isCertified ||
      c.sentToDcBill ||
      c.sentToStatement
    ) {
      atVerifierCount += 1;
      atVerifierAmountP += effP;
    } else {
      atBillReceiveCount += 1;
      atBillReceiveAmountP += effP;
    }
  }

  const months: YearEndMonthRow[] = monthKeys.map((mk) => {
    const b = buckets.get(mk.key)!;
    return {
      key: mk.key,
      labelEn: mk.labelEn,
      labelKn: mk.labelKn,
      count: b.count,
      claimed: fromPaise(b.claimedP),
      approved: fromPaise(b.approvedP),
      settledCount: b.settledCount,
      settledAmount: fromPaise(b.settledP),
      pendingCount: b.pendingCount,
      remainingAmount: fromPaise(b.remainingP),
      rejectedCount: b.rejectedCount,
    };
  });

  const closingPendingCount = priorStillOpenCount + remainingCount;
  const closingPendingClaimedP = priorStillOpenClaimedP + remainingClaimedP;
  const closingPendingApprovedP = priorStillOpenApprovedP + remainingApprovedP;
  const closingPendingEffectiveP = priorStillOpenEffectiveP + remainingEffectiveP;

  return {
    yearLabel,
    periodStartIso,
    periodEndIso,
    openingPendingCount,
    openingPendingClaimed: fromPaise(openingPendingClaimedP),
    openingPendingApproved: fromPaise(openingPendingApprovedP),
    openingPendingEffective: fromPaise(openingPendingEffectiveP),
    priorSettledThisYearCount,
    priorSettledThisYearAmount: fromPaise(priorSettledThisYearAmountP),
    receivedCount: yearClaims.length,
    receivedClaimed: fromPaise(receivedClaimedP),
    receivedApproved: fromPaise(receivedApprovedP),
    totalDisallowed: fromPaise(totalDisallowedP),
    settledWithUtrCount,
    settledWithUtrClaimed: fromPaise(settledWithUtrClaimedP),
    settledWithUtrApproved: fromPaise(settledWithUtrApprovedP),
    settledNoUtrCount,
    settledNoUtrClaimed: fromPaise(settledNoUtrClaimedP),
    settledNoUtrApproved: fromPaise(settledNoUtrApprovedP),
    settledTotalCount: settledWithUtrCount + settledNoUtrCount,
    settledTotalAmount: fromPaise(settledWithUtrApprovedP + settledNoUtrApprovedP),
    remainingCount,
    remainingClaimed: fromPaise(remainingClaimedP),
    remainingApproved: fromPaise(remainingApprovedP),
    remainingEffective: fromPaise(remainingEffectiveP),
    atBillReceiveCount,
    atBillReceiveAmount: fromPaise(atBillReceiveAmountP),
    atVerifierCount,
    atVerifierAmount: fromPaise(atVerifierAmountP),
    awaitingUtrCount,
    awaitingUtrAmount: fromPaise(awaitingUtrAmountP),
    activeObjectionCount,
    activeObjectionAmount: fromPaise(activeObjectionAmountP),
    rejectedCount,
    rejectedClaimed: fromPaise(rejectedClaimedP),
    closingPendingCount,
    closingPendingClaimed: fromPaise(closingPendingClaimedP),
    closingPendingApproved: fromPaise(closingPendingApprovedP),
    closingPendingEffective: fromPaise(closingPendingEffectiveP),
    months,
  };
}
