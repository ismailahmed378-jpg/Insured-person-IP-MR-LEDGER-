import {
  BILL_TYPE_OPTIONS,
  isClaimSentForPayment,
  ReimbursementClaim,
} from '../types/claims';
import {
  fromPaise,
  NormalizedLedgerSnapshot,
  toPaise,
} from './ledgerStore';
import { parseMsSanction } from './msSanction';

export type PendingStageKey =
  | 'awaiting_utr'
  | 'verifier'
  | 'bill_receive'
  | 'objection';

export interface PendingBillRow {
  claimId: string;
  serialNumber: string;
  financialYear: string;
  receivedDate: string;
  receivedDateIso: string;
  ageDays: number;
  ipNumber: string;
  ipName: string;
  patientRelation: string;
  billType: string;
  isAbove10k: boolean;
  stage: PendingStageKey;
  stageLabel: string;
  stageLabelKn: string;
  claimedAmount: number;
  approvedAmount: number;
  budgetRequired: number;
  budgetPaise: number;
  isSanctionedBased: boolean;
  dcBillNumber: string;
  objectionReason: string;
  claim: ReimbursementClaim;
}

export interface PendingStageSummary {
  key: PendingStageKey;
  labelEn: string;
  labelKn: string;
  priorityNote: string;
  count: number;
  claimed: number;
  sanctioned: number;
  budgetRequired: number;
  budgetPaise: number;
  sharePct: number;
}

export interface PendingBucketRow {
  key: string;
  label: string;
  count: number;
  claimed: number;
  sanctioned: number;
  budgetRequired: number;
  budgetPaise: number;
  sharePct: number;
}

export interface PendingBudgetSummary {
  totalPendingCount: number;
  totalClaimed: number;
  totalSanctioned: number;
  totalBudgetRequired: number;
  activePendingCount: number;
  activeBudgetRequired: number;
  immediateUtrCount: number;
  immediateUtrBudget: number;
  objectionCount: number;
  objectionBudget: number;
  stages: PendingStageSummary[];
  slabs: PendingBucketRow[];
  billTypes: PendingBucketRow[];
  financialYears: PendingBucketRow[];
  agingBuckets: PendingBucketRow[];
  rows: PendingBillRow[];
}

export const PENDING_STAGE_META: Record<
  PendingStageKey,
  { labelEn: string; labelKn: string; priorityNote: string; order: number }
> = {
  awaiting_utr: {
    labelEn: 'Sent for Payment / Awaiting UTR',
    labelKn: 'ಪಾವತಿಗೆ ಕಳುಹಿಸಿದ / UTR ಬಾಕಿ',
    priorityNote: 'Immediate cash needed',
    order: 1,
  },
  verifier: {
    labelEn: 'Verifier / DC Bill / Statement',
    labelKn: 'ಪರಿಶೀಲಕರು / DC ಬಿಲ್ ಹಂತ',
    priorityNote: 'Expected near-term',
    order: 2,
  },
  bill_receive: {
    labelEn: 'Bill Receive / Hospital Approval',
    labelKn: 'ಬಿಲ್ ಸ್ವೀಕಾರ / ಆಸ್ಪತ್ರೆ ಅನುಮೋದನೆ',
    priorityNote: 'Estimated (claimed amt)',
    order: 3,
  },
  objection: {
    labelEn: 'Active Objections (On Hold)',
    labelKn: 'ಆಕ್ಷೇಪಣೆಗಳು (ತಾತ್ಕಾಲಿಕ ಬಾಕಿ)',
    priorityNote: 'Contingent / held',
    order: 4,
  },
};

function computeAgeDays(iso?: string): number {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return 0;
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const dt = Date.UTC(y, m - 1, d);
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.round((today - dt) / 86400000));
}

export function buildPendingBudgetSummary(params: {
  claims: ReimbursementClaim[];
  ledger: NormalizedLedgerSnapshot;
  sentInDcBillIds: Set<string>;
}): PendingBudgetSummary {
  const { claims, ledger, sentInDcBillIds } = params;

  const stageAcc: Record<
    PendingStageKey,
    { count: number; claimedP: number; sanctionedP: number; budgetP: number }
  > = {
    awaiting_utr: { count: 0, claimedP: 0, sanctionedP: 0, budgetP: 0 },
    verifier: { count: 0, claimedP: 0, sanctionedP: 0, budgetP: 0 },
    bill_receive: { count: 0, claimedP: 0, sanctionedP: 0, budgetP: 0 },
    objection: { count: 0, claimedP: 0, sanctionedP: 0, budgetP: 0 },
  };

  const slabAcc = {
    below: { count: 0, claimedP: 0, sanctionedP: 0, budgetP: 0 },
    above: { count: 0, claimedP: 0, sanctionedP: 0, budgetP: 0 },
  };

  const typeAcc = new Map<
    string,
    { count: number; claimedP: number; sanctionedP: number; budgetP: number }
  >();
  for (const bt of BILL_TYPE_OPTIONS) {
    typeAcc.set(bt, { count: 0, claimedP: 0, sanctionedP: 0, budgetP: 0 });
  }

  const fyAcc = new Map<
    string,
    { count: number; claimedP: number; sanctionedP: number; budgetP: number }
  >();

  const agingAcc: Record<
    '0_15' | '16_30' | '31_60' | '61_plus',
    { count: number; claimedP: number; sanctionedP: number; budgetP: number }
  > = {
    '0_15': { count: 0, claimedP: 0, sanctionedP: 0, budgetP: 0 },
    '16_30': { count: 0, claimedP: 0, sanctionedP: 0, budgetP: 0 },
    '31_60': { count: 0, claimedP: 0, sanctionedP: 0, budgetP: 0 },
    '61_plus': { count: 0, claimedP: 0, sanctionedP: 0, budgetP: 0 },
  };

  let totalClaimedP = 0;
  let totalSanctionedP = 0;
  let totalBudgetP = 0;
  const rows: PendingBillRow[] = [];

  for (const c of claims) {
    const entry = ledger.entryByClaimId.get(c.id);
    const utr = (entry?.utrNumber || '').trim();
    const isSettled = c.status === 'settled' || utr.length >= 4;
    if (isSettled || c.status === 'rejected') continue;

    let stage: PendingStageKey;
    if (c.isObjected && c.status === 'received') {
      stage = 'objection';
    } else if (isClaimSentForPayment(c, sentInDcBillIds) || c.status === 'statement_ready') {
      stage = 'awaiting_utr';
    } else if (c.status === 'under_review' || c.sentToCasework || c.sentToDcBill || c.sentToVerify) {
      stage = 'verifier';
    } else {
      stage = 'bill_receive';
    }

    const claimedP = toPaise(c.claimedAmount);
    const ms = parseMsSanction(c);
    const sanctionedP =
      ms?.status === 'approved' && ms.approvedAmount > 0
        ? toPaise(ms.approvedAmount)
        : toPaise(entry?.approvedAmount ?? c.approvedAmount);
    // Use sanctioned amount where available for awaiting_utr / verifier; otherwise claimed amount
    const isSanctionedBased =
      (stage === 'awaiting_utr' || stage === 'verifier') && sanctionedP > 0;
    const budgetP = isSanctionedBased ? sanctionedP : claimedP;
    const isAbove10k =
      (Number(c.claimedAmount) || 0) > 10000 ||
      fromPaise(sanctionedP) > 10000;
    const bt = (c.billType || 'Medicine').trim() || 'Medicine';
    const fy = (c.financialYear || 'Unknown FY').trim();

    totalClaimedP += claimedP;
    totalSanctionedP += sanctionedP;
    totalBudgetP += budgetP;

    stageAcc[stage].count += 1;
    stageAcc[stage].claimedP += claimedP;
    stageAcc[stage].sanctionedP += sanctionedP;
    stageAcc[stage].budgetP += budgetP;

    const slabKey = isAbove10k ? 'above' : 'below';
    slabAcc[slabKey].count += 1;
    slabAcc[slabKey].claimedP += claimedP;
    slabAcc[slabKey].sanctionedP += sanctionedP;
    slabAcc[slabKey].budgetP += budgetP;

    const tBucket = typeAcc.get(bt) || {
      count: 0,
      claimedP: 0,
      sanctionedP: 0,
      budgetP: 0,
    };
    tBucket.count += 1;
    tBucket.claimedP += claimedP;
    tBucket.sanctionedP += sanctionedP;
    tBucket.budgetP += budgetP;
    typeAcc.set(bt, tBucket);

    const fyBucket = fyAcc.get(fy) || {
      count: 0,
      claimedP: 0,
      sanctionedP: 0,
      budgetP: 0,
    };
    fyBucket.count += 1;
    fyBucket.claimedP += claimedP;
    fyBucket.sanctionedP += sanctionedP;
    fyBucket.budgetP += budgetP;
    fyAcc.set(fy, fyBucket);

    const ageDays = computeAgeDays(c.receivedDateIso);
    const ageKey =
      ageDays <= 15
        ? '0_15'
        : ageDays <= 30
          ? '16_30'
          : ageDays <= 60
            ? '31_60'
            : '61_plus';
    agingAcc[ageKey].count += 1;
    agingAcc[ageKey].claimedP += claimedP;
    agingAcc[ageKey].sanctionedP += sanctionedP;
    agingAcc[ageKey].budgetP += budgetP;

    const meta = PENDING_STAGE_META[stage];
    rows.push({
      claimId: c.id,
      serialNumber: c.serialNumber,
      financialYear: fy,
      receivedDate: c.receivedDate,
      receivedDateIso: c.receivedDateIso || '',
      ageDays,
      ipNumber: c.insuredNumber,
      ipName: c.insuredFullName,
      patientRelation: c.patientRelation || 'Self',
      billType: bt,
      isAbove10k,
      stage,
      stageLabel: meta.labelEn,
      stageLabelKn: meta.labelKn,
      claimedAmount: fromPaise(claimedP),
      approvedAmount: fromPaise(sanctionedP),
      budgetRequired: fromPaise(budgetP),
      budgetPaise: budgetP,
      isSanctionedBased,
      dcBillNumber: entry?.dcBillNumber || '',
      objectionReason: (c.objectionReason || '').trim(),
      claim: c,
    });
  }

  rows.sort((a, b) => {
    const orderDiff =
      PENDING_STAGE_META[a.stage].order - PENDING_STAGE_META[b.stage].order;
    if (orderDiff !== 0) return orderDiff;
    return (a.receivedDateIso || '').localeCompare(b.receivedDateIso || '');
  });

  const share = (part: number): number =>
    totalBudgetP > 0 ? Math.round((part / totalBudgetP) * 1000) / 10 : 0;

  const stages: PendingStageSummary[] = (
    ['awaiting_utr', 'verifier', 'bill_receive', 'objection'] as PendingStageKey[]
  ).map((key) => ({
    key,
    labelEn: PENDING_STAGE_META[key].labelEn,
    labelKn: PENDING_STAGE_META[key].labelKn,
    priorityNote: PENDING_STAGE_META[key].priorityNote,
    count: stageAcc[key].count,
    claimed: fromPaise(stageAcc[key].claimedP),
    sanctioned: fromPaise(stageAcc[key].sanctionedP),
    budgetRequired: fromPaise(stageAcc[key].budgetP),
    budgetPaise: stageAcc[key].budgetP,
    sharePct: share(stageAcc[key].budgetP),
  }));

  const slabs: PendingBucketRow[] = [
    {
      key: 'below_10000',
      label: '≤ Rs. 10,000',
      count: slabAcc.below.count,
      claimed: fromPaise(slabAcc.below.claimedP),
      sanctioned: fromPaise(slabAcc.below.sanctionedP),
      budgetRequired: fromPaise(slabAcc.below.budgetP),
      budgetPaise: slabAcc.below.budgetP,
      sharePct: share(slabAcc.below.budgetP),
    },
    {
      key: 'above_10000',
      label: '> Rs. 10,000',
      count: slabAcc.above.count,
      claimed: fromPaise(slabAcc.above.claimedP),
      sanctioned: fromPaise(slabAcc.above.sanctionedP),
      budgetRequired: fromPaise(slabAcc.above.budgetP),
      budgetPaise: slabAcc.above.budgetP,
      sharePct: share(slabAcc.above.budgetP),
    },
  ];

  const billTypes: PendingBucketRow[] = Array.from(typeAcc.entries())
    .filter(([, v]) => v.count > 0)
    .map(([key, v]) => ({
      key,
      label: key,
      count: v.count,
      claimed: fromPaise(v.claimedP),
      sanctioned: fromPaise(v.sanctionedP),
      budgetRequired: fromPaise(v.budgetP),
      budgetPaise: v.budgetP,
      sharePct: share(v.budgetP),
    }))
    .sort((a, b) => b.budgetPaise - a.budgetPaise || b.count - a.count);

  const financialYears: PendingBucketRow[] = Array.from(fyAcc.entries())
    .map(([key, v]) => ({
      key,
      label: key,
      count: v.count,
      claimed: fromPaise(v.claimedP),
      sanctioned: fromPaise(v.sanctionedP),
      budgetRequired: fromPaise(v.budgetP),
      budgetPaise: v.budgetP,
      sharePct: share(v.budgetP),
    }))
    .sort((a, b) => a.key.localeCompare(b.key));

  const activeBudgetP = totalBudgetP - stageAcc.objection.budgetP;
  const activeCount = rows.length - stageAcc.objection.count;

  const agingBuckets: PendingBucketRow[] = (
    [
      ['0_15', '0–15 Days (Fresh)'],
      ['16_30', '16–30 Days (Due)'],
      ['31_60', '31–60 Days (Overdue)'],
      ['61_plus', '60+ Days (Critical)'],
    ] as const
  ).map(([key, label]) => ({
    key,
    label,
    count: agingAcc[key].count,
    claimed: fromPaise(agingAcc[key].claimedP),
    sanctioned: fromPaise(agingAcc[key].sanctionedP),
    budgetRequired: fromPaise(agingAcc[key].budgetP),
    budgetPaise: agingAcc[key].budgetP,
    sharePct: share(agingAcc[key].budgetP),
  }));

  return {
    totalPendingCount: rows.length,
    totalClaimed: fromPaise(totalClaimedP),
    totalSanctioned: fromPaise(totalSanctionedP),
    totalBudgetRequired: fromPaise(totalBudgetP),
    activePendingCount: activeCount,
    activeBudgetRequired: fromPaise(activeBudgetP),
    immediateUtrCount: stageAcc.awaiting_utr.count,
    immediateUtrBudget: fromPaise(stageAcc.awaiting_utr.budgetP),
    objectionCount: stageAcc.objection.count,
    objectionBudget: fromPaise(stageAcc.objection.budgetP),
    stages,
    slabs,
    billTypes,
    financialYears,
    agingBuckets,
    rows,
  };
}
