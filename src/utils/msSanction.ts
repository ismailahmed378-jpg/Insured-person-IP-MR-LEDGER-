import {
  formatRs,
  ReimbursementClaim,
  VALIDATION_LIMITS,
} from '../types/claims';
import { fromPaise, toPaise } from './ledgerStore';

export type MsSanctionStatus = '' | 'pending' | 'approved' | 'objection';

export interface MsSanctionData {
  sentDateIso: string; // yyyy-mm-dd
  dispatchRef: string;
  status: MsSanctionStatus;
  returnDateIso: string; // yyyy-mm-dd (approved or objection date)
  approvedAmount: number;
  remarks: string;
  updatedAtIso: string;
  updatedByUsername: string;
}

const MS_APPROVAL_THRESHOLD = 10000;

export function isAbove10kClaim(
  claim: Pick<ReimbursementClaim, 'claimedAmount' | 'approvedAmount'>
): boolean {
  return (
    (Number(claim.claimedAmount) || 0) > MS_APPROVAL_THRESHOLD ||
    (Number(claim.approvedAmount) || 0) > MS_APPROVAL_THRESHOLD
  );
}

export function isValidIso(val?: string | null): boolean {
  if (!val) return false;
  const s = val.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function formatIsoDdMmYyyy(iso?: string | null): string {
  if (!isValidIso(iso)) return '—';
  const [y, m, d] = String(iso).trim().split('-');
  return `${d}-${m}-${y}`;
}

export function computeHospitalDays(
  sentDateIso?: string | null,
  returnDateIso?: string | null
): number | null {
  if (!isValidIso(sentDateIso)) return null;
  const [sy, sm, sd] = String(sentDateIso).split('-').map(Number);
  const startMs = Date.UTC(sy, sm - 1, sd);
  let endMs: number;
  if (isValidIso(returnDateIso)) {
    const [ey, em, ed] = String(returnDateIso).split('-').map(Number);
    endMs = Date.UTC(ey, em - 1, ed);
  } else {
    const now = new Date();
    endMs = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  }
  return Math.max(0, Math.round((endMs - startMs) / 86400000));
}

export function parseMsSanction(
  claim?: Pick<ReimbursementClaim, 'grievanceFormJson'> | null
): MsSanctionData | null {
  const raw = claim?.grievanceFormJson;
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const ms = parsed?.msSanction as Record<string, unknown> | undefined;
    if (!ms || typeof ms !== 'object') return null;
    const statusRaw = String(ms.status || '');
    const status: MsSanctionStatus =
      statusRaw === 'pending' ||
      statusRaw === 'approved' ||
      statusRaw === 'objection'
        ? statusRaw
        : '';
    const sentDateIso = isValidIso(String(ms.sentDateIso || ''))
      ? String(ms.sentDateIso).trim()
      : '';
    const returnDateIso = isValidIso(String(ms.returnDateIso || ''))
      ? String(ms.returnDateIso).trim()
      : '';
    const approvedAmount = Number(ms.approvedAmount);
    if (!sentDateIso && !status && !returnDateIso) return null;
    return {
      sentDateIso,
      dispatchRef: String(ms.dispatchRef || '').slice(0, 80),
      status,
      returnDateIso,
      approvedAmount:
        Number.isFinite(approvedAmount) && approvedAmount >= 0
          ? approvedAmount
          : 0,
      remarks: String(ms.remarks || '').slice(0, 400),
      updatedAtIso: String(ms.updatedAtIso || '').slice(0, 40),
      updatedByUsername: String(ms.updatedByUsername || '').slice(0, 40),
    };
  } catch {
    return null;
  }
}

export function mergeMsSanctionIntoGrievanceJson(
  existingRaw: string | undefined | null,
  msSanction: MsSanctionData
): string {
  let base: Record<string, unknown> = {};
  if (existingRaw && typeof existingRaw === 'string') {
    try {
      const parsed = JSON.parse(existingRaw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        base = { ...(parsed as Record<string, unknown>) };
      }
    } catch {
      base = {};
    }
  }
  const clean: MsSanctionData = {
    sentDateIso: isValidIso(msSanction.sentDateIso)
      ? msSanction.sentDateIso.trim()
      : '',
    dispatchRef: String(msSanction.dispatchRef || '').trim().slice(0, 80),
    status: msSanction.status,
    returnDateIso: isValidIso(msSanction.returnDateIso)
      ? msSanction.returnDateIso.trim()
      : '',
    approvedAmount:
      Number.isFinite(msSanction.approvedAmount) && msSanction.approvedAmount >= 0
        ? Math.round(msSanction.approvedAmount * 100) / 100
        : 0,
    remarks: String(msSanction.remarks || '').trim().slice(0, 400),
    updatedAtIso: new Date().toISOString().slice(0, 40),
    updatedByUsername: String(msSanction.updatedByUsername || '').slice(0, 40),
  };
  base.msSanction = clean;
  return JSON.stringify(base);
}

export function isMsSanctionApprovedForPayment(
  claim: ReimbursementClaim
): boolean {
  if (!isAbove10kClaim(claim)) return true;
  const ms = parseMsSanction(claim);
  return Boolean(
    ms &&
      ms.status === 'approved' &&
      isValidIso(ms.returnDateIso) &&
      ms.approvedAmount > 0
  );
}

export function formatMsObjectionReason(
  claim: ReimbursementClaim,
  ms: MsSanctionData
): string {
  const parts = [
    `MS Sanction Objection (>Rs.10k) — ESI Hospital, Mysore:`,
    ms.sentDateIso ? `Sent ${formatIsoDdMmYyyy(ms.sentDateIso)}` : '',
    ms.dispatchRef ? `Ref ${ms.dispatchRef}` : '',
    ms.returnDateIso ? `Obj Dt ${formatIsoDdMmYyyy(ms.returnDateIso)}` : '',
    `Claim Rs.${formatRs(claim.claimedAmount)}`,
    ms.remarks ? `Reason: ${ms.remarks}` : '',
  ].filter(Boolean);
  return parts.join(' | ').slice(0, VALIDATION_LIMITS.OBJECTION_REASON_MAX);
}

export type MsRegisterFilter =
  | 'all'
  | 'not_sent'
  | 'pending'
  | 'approved'
  | 'objection';

export interface MsSanctionRow {
  claim: ReimbursementClaim;
  ms: MsSanctionData | null;
  state: Exclude<MsRegisterFilter, 'all'>;
  daysAtHospital: number | null;
  effectiveApprovedAmount: number;
}

export interface MsSanctionRegisterSummary {
  rows: MsSanctionRow[];
  totalCount: number;
  notSentCount: number;
  pendingCount: number;
  approvedCount: number;
  objectionCount: number;
  totalClaimed: number;
  totalPendingAmount: number;
  totalApprovedAmount: number;
  totalObjectionAmount: number;
  avgDaysAtHospital: number | null;
}

export function buildMsSanctionRegister(
  claims: ReimbursementClaim[]
): MsSanctionRegisterSummary {
  let notSentCount = 0;
  let pendingCount = 0;
  let approvedCount = 0;
  let objectionCount = 0;
  let totalClaimedP = 0;
  let totalPendingP = 0;
  let totalApprovedP = 0;
  let totalObjectionP = 0;
  let daysSum = 0;
  let daysCount = 0;

  const rows: MsSanctionRow[] = [];

  for (const c of claims) {
    if (!isAbove10kClaim(c)) continue;
    const ms = parseMsSanction(c);
    const state: Exclude<MsRegisterFilter, 'all'> =
      ms?.status === 'approved'
        ? 'approved'
        : ms?.status === 'objection'
          ? 'objection'
          : ms?.status === 'pending' || ms?.sentDateIso
            ? 'pending'
            : 'not_sent';

    const claimedP = toPaise(c.claimedAmount);
    const approvedP =
      ms?.status === 'approved' && ms.approvedAmount > 0
        ? toPaise(ms.approvedAmount)
        : toPaise(c.approvedAmount);
    const daysAtHospital = ms?.sentDateIso
      ? computeHospitalDays(ms.sentDateIso, ms.returnDateIso)
      : null;

    totalClaimedP += claimedP;
    if (state === 'not_sent') {
      notSentCount += 1;
      totalPendingP += claimedP;
    } else if (state === 'pending') {
      pendingCount += 1;
      totalPendingP += claimedP;
    } else if (state === 'approved') {
      approvedCount += 1;
      totalApprovedP += approvedP > 0 ? approvedP : claimedP;
    } else {
      objectionCount += 1;
      totalObjectionP += claimedP;
    }

    if (daysAtHospital !== null) {
      daysSum += daysAtHospital;
      daysCount += 1;
    }

    rows.push({
      claim: c,
      ms,
      state,
      daysAtHospital,
      effectiveApprovedAmount: fromPaise(approvedP > 0 ? approvedP : claimedP),
    });
  }

  const order: Record<Exclude<MsRegisterFilter, 'all'>, number> = {
    pending: 1,
    objection: 2,
    not_sent: 3,
    approved: 4,
  };
  rows.sort((a, b) => {
    const od = order[a.state] - order[b.state];
    if (od !== 0) return od;
    return (b.claim.receivedDateIso || '').localeCompare(
      a.claim.receivedDateIso || ''
    );
  });

  return {
    rows,
    totalCount: rows.length,
    notSentCount,
    pendingCount,
    approvedCount,
    objectionCount,
    totalClaimed: fromPaise(totalClaimedP),
    totalPendingAmount: fromPaise(totalPendingP),
    totalApprovedAmount: fromPaise(totalApprovedP),
    totalObjectionAmount: fromPaise(totalObjectionP),
    avgDaysAtHospital: daysCount > 0 ? Math.round(daysSum / daysCount) : null,
  };
}
