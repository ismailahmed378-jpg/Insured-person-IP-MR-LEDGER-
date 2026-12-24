import {
  DcBillRecord,
  formatRs,
  normalizeIpKey,
  PatientRelation,
  ReimbursementClaim,
  STATUS_LABELS,
  VALIDATION_LIMITS,
  parsePatientRelations,
} from '../types/claims';
import {
  parseDcRows,
  parseSettlementDetails,
} from '../services/dcBillService';

export const SPECTACLES_COOLDOWN_YEARS = 5;

export interface SpectaclesNoteMeta {
  patientName: string;
  priorPaperDateIso: string; // yyyy-mm-dd
  overrideReason: string;
  extraNotes: string;
}

const PATIENT_PREFIX = 'Spectacles Patient:';
const PRIOR_DATE_PREFIX = 'Prior Spectacles Date:';
const OVERRIDE_PREFIX = 'Spectacles Override:';

export function isValidIsoDate(val?: string | null): boolean {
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

export function isoToDisplay(iso?: string | null): string {
  if (!isValidIsoDate(iso)) return '—';
  const [y, m, d] = String(iso).trim().split('-');
  return `${d}-${m}-${y}`;
}

export function addYearsIso(isoDate: string, years = SPECTACLES_COOLDOWN_YEARS): string {
  if (!isValidIsoDate(isoDate)) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  const targetYear = y + years;
  // Handle Feb 29 on non-leap year cleanly -> Feb 28
  const test = new Date(Date.UTC(targetYear, m - 1, d));
  if (test.getUTCMonth() !== m - 1) {
    const lastDay = new Date(Date.UTC(targetYear, m, 0));
    const yy = lastDay.getUTCFullYear();
    const mm = String(lastDay.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(lastDay.getUTCDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
  }
  return `${targetYear}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function diffDaysIso(fromIso: string, toIso: string): number {
  if (!isValidIsoDate(fromIso) || !isValidIsoDate(toIso)) return 0;
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  const fromMs = Date.UTC(fy, fm - 1, fd);
  const toMs = Date.UTC(ty, tm - 1, td);
  return Math.round((toMs - fromMs) / 86400000);
}

export function getTodayIsoLocal(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function normalizePersonKey(name?: string | null): string {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function parseSpectaclesNotes(raw?: string | null): SpectaclesNoteMeta {
  const lines = String(raw || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let patientName = '';
  let priorPaperDateIso = '';
  let overrideReason = '';
  const extra: string[] = [];

  for (const line of lines) {
    if (line.startsWith(PATIENT_PREFIX)) {
      patientName = line.slice(PATIENT_PREFIX.length).trim();
    } else if (line.startsWith(PRIOR_DATE_PREFIX)) {
      const candidate = line.slice(PRIOR_DATE_PREFIX.length).trim();
      if (isValidIsoDate(candidate)) {
        priorPaperDateIso = candidate;
      } else if (/^\d{2}-\d{2}-\d{4}$/.test(candidate)) {
        const [d, m, y] = candidate.split('-');
        const iso = `${y}-${m}-${d}`;
        if (isValidIsoDate(iso)) priorPaperDateIso = iso;
      }
    } else if (line.startsWith(OVERRIDE_PREFIX)) {
      overrideReason = line.slice(OVERRIDE_PREFIX.length).trim();
    } else {
      extra.push(line);
    }
  }

  return {
    patientName,
    priorPaperDateIso,
    overrideReason,
    extraNotes: extra.join(' | '),
  };
}

export function formatSpectaclesNotes(meta: {
  patientName?: string;
  priorPaperDateIso?: string;
  overrideReason?: string;
  extraNotes?: string;
}): string {
  const lines: string[] = [];
  const pName = String(meta.patientName || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  if (pName) lines.push(`${PATIENT_PREFIX} ${pName}`);
  if (meta.priorPaperDateIso && isValidIsoDate(meta.priorPaperDateIso)) {
    lines.push(`${PRIOR_DATE_PREFIX} ${meta.priorPaperDateIso}`);
  }
  const reason = String(meta.overrideReason || '').trim().replace(/\s+/g, ' ').slice(0, 240);
  if (reason) lines.push(`${OVERRIDE_PREFIX} ${reason}`);
  const extra = String(meta.extraNotes || '').trim();
  if (extra) lines.push(extra);
  return lines.join('\n').slice(0, 950);
}

export interface ClaimExtraLookup {
  utrNumber?: string;
  sanctionedDate?: string;
  billDateIso?: string;
  dcBillNumber?: string;
  dcBillDate?: string;
  billNumber?: string;
  patientName?: string;
  sanctionedAmount?: number;
}

function normalizeAnyDateToIso(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (isValidIsoDate(s)) return s;
  const mSlash = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (mSlash) {
    const iso = `${mSlash[3]}-${mSlash[2]}-${mSlash[1]}`;
    return isValidIsoDate(iso) ? iso : '';
  }
  const mDash = s.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (mDash) {
    const iso = `${mDash[3]}-${mDash[2]}-${mDash[1]}`;
    return isValidIsoDate(iso) ? iso : '';
  }
  return '';
}

export function buildDcBillExtraLookup(
  dcBills: DcBillRecord[]
): Map<string, ClaimExtraLookup> {
  const map = new Map<string, ClaimExtraLookup>();
  for (const bill of dcBills) {
    const rows = parseDcRows(bill.rowsJson);
    const settlements = parseSettlementDetails(bill.settlementDetailsJson);
    const dcBillDate = (bill.billDate || '').trim();
    const dcBillDateIso = normalizeAnyDateToIso(dcBillDate);

    for (const [claimId, row] of Object.entries(rows)) {
      const settlement = settlements[claimId];
      const rowBillDateIso = normalizeAnyDateToIso(row.billDate);
      const parsedSanction = parseFloat(
        String(row.sanctionAmount || '').replace(/,/g, '')
      );
      const existing = map.get(claimId);
      const next: ClaimExtraLookup = {
        dcBillNumber: bill.dcBillNumber || existing?.dcBillNumber || '',
        dcBillDate: dcBillDate || existing?.dcBillDate || '',
        billDateIso: rowBillDateIso || dcBillDateIso || existing?.billDateIso || '',
        billNumber: (row.billNumber || '').trim() || existing?.billNumber || '',
        patientName: (row.patientName || '').trim() || existing?.patientName || '',
        sanctionedAmount:
          Number.isFinite(parsedSanction) && parsedSanction > 0
            ? parsedSanction
            : existing?.sanctionedAmount,
        utrNumber:
          (settlement?.bankUtrNumber || '').trim() || existing?.utrNumber || '',
        sanctionedDate:
          (settlement?.amountSanctionedDate || '').trim() ||
          existing?.sanctionedDate ||
          '',
      };
      map.set(claimId, next);
    }
  }
  return map;
}

export function formatSpectaclesObjectionReason(
  conflict: SpectaclesConflict,
  extra?: ClaimExtraLookup
): string {
  const member = conflict.matchedPatientName
    ? `${conflict.matchedRelation} (${conflict.matchedPatientName})`
    : conflict.matchedRelation;

  if (conflict.reason === 'prior_paper_within_5_years' || !conflict.existingClaim) {
    const txt = `Spectacles 5-Yr Repeat: ${member} claimed on ${conflict.referenceDateDisplay} (Old Paper Register). Next Eligible: ${conflict.nextEligibleDisplay}${conflict.daysRemaining > 0 ? ` (${conflict.daysRemaining}d left)` : ''}.`;
    return txt.slice(0, VALIDATION_LIMITS.OBJECTION_REASON_MAX);
  }

  const prev = conflict.existingClaim;
  const parts: string[] = [
    `Spectacles 5-Yr Repeat (${member}):`,
    `Prev S.No ${prev.serialNumber} (Rcvd ${prev.receivedDate || conflict.referenceDateDisplay})`,
  ];

  if (extra?.dcBillNumber) {
    parts.push(
      `DC Bill ${extra.dcBillNumber}${extra.dcBillDate ? ` Dt ${extra.dcBillDate}` : ''}`
    );
  } else {
    parts.push(`Dt ${conflict.referenceDateDisplay}`);
  }

  const optBillNo = (extra?.billNumber || prev.billNumber || '').trim();
  if (optBillNo) {
    parts.push(`Bill No ${optBillNo}`);
  }

  const claimedAmt = Number(prev.claimedAmount) || 0;
  const sanctionedAmt =
    Number(extra?.sanctionedAmount ?? prev.approvedAmount) || 0;
  if (claimedAmt > 0) {
    parts.push(`Claim Rs.${formatRs(claimedAmt)}`);
  }
  if (sanctionedAmt > 0) {
    parts.push(`Sanct Rs.${formatRs(sanctionedAmt)}`);
  }

  parts.push(`Status: ${conflict.statusLabel}`);

  if (extra?.utrNumber) {
    parts.push(
      `UTR ${extra.utrNumber}${extra.sanctionedDate ? ` (${extra.sanctionedDate})` : ''}`
    );
  } else if (extra?.sanctionedDate) {
    parts.push(`Paid Dt ${extra.sanctionedDate}`);
  }

  if (conflict.nextEligibleDisplay && conflict.nextEligibleDisplay !== '—') {
    parts.push(
      `Next Eligible ${conflict.nextEligibleDisplay}${conflict.daysRemaining > 0 ? ` (${conflict.daysRemaining}d left)` : ''}`
    );
  }

  return parts.join(' | ').slice(0, VALIDATION_LIMITS.OBJECTION_REASON_MAX);
}

export function getAutoSpectaclesObjectionForClaims(
  targetClaims: ReimbursementClaim[],
  allClaims: ReimbursementClaim[],
  extraLookup?: Map<string, ClaimExtraLookup>
): { reason: string; conflicts: SpectaclesConflict[] } {
  const lines: string[] = [];
  const allConflicts: SpectaclesConflict[] = [];

  for (const target of targetClaims) {
    if ((target.billType || '') !== 'Spectacles') continue;
    const meta = parseSpectaclesNotes(target.diagnosisOrNotes);
    const check = checkSpectaclesEligibility({
      ipNumber: target.insuredNumber,
      relations: parsePatientRelations(target.patientRelation),
      patientName: meta.patientName || extraLookup?.get(target.id)?.patientName || '',
      priorPaperDateIso: meta.priorPaperDateIso,
      referenceDateIso: target.receivedDateIso,
      allClaims,
      excludeClaimId: target.id,
      extraLookup,
    });
    if (check.conflicts.length > 0) {
      const first = check.conflicts[0];
      const prevExtra = first.existingClaim
        ? extraLookup?.get(first.existingClaim.id)
        : undefined;
      allConflicts.push(...check.conflicts);
      lines.push(formatSpectaclesObjectionReason(first, prevExtra));
    }
  }

  return {
    reason: lines.join('\n').slice(0, VALIDATION_LIMITS.OBJECTION_REASON_MAX),
    conflicts: allConflicts,
  };
}

export type SpectaclesConflictReason =
  | 'active_pipeline'
  | 'settled_within_5_years'
  | 'prior_paper_within_5_years';

export interface SpectaclesConflict {
  relation: PatientRelation;
  matchedRelation: PatientRelation;
  matchedPatientName: string;
  reason: SpectaclesConflictReason;
  existingClaim: ReimbursementClaim | null;
  referenceDateIso: string;
  referenceDateDisplay: string;
  nextEligibleIso: string;
  nextEligibleDisplay: string;
  daysRemaining: number;
  amount: number;
  statusLabel: string;
  missingChildNameHint: boolean;
}

export interface SpectaclesEligibilityResult {
  eligible: boolean;
  conflicts: SpectaclesConflict[];
  history: ReimbursementClaim[];
  priorPaperConflict: boolean;
}

function getClaimBaseDateIso(
  claim: ReimbursementClaim,
  extra?: ClaimExtraLookup
): string {
  const meta = parseSpectaclesNotes(claim.diagnosisOrNotes);
  // If an explicit old paper date is stored on the claim, compare against whichever is more recent
  const claimDate =
    extra?.billDateIso && isValidIsoDate(extra.billDateIso)
      ? extra.billDateIso
      : isValidIsoDate(claim.receivedDateIso)
        ? claim.receivedDateIso
        : '';
  if (meta.priorPaperDateIso && claimDate) {
    return claimDate >= meta.priorPaperDateIso ? claimDate : meta.priorPaperDateIso;
  }
  return claimDate || meta.priorPaperDateIso || '';
}

function getEffectivePatientName(
  claim: ReimbursementClaim,
  extra?: ClaimExtraLookup
): string {
  const meta = parseSpectaclesNotes(claim.diagnosisOrNotes);
  if (meta.patientName) return meta.patientName;
  if (extra?.patientName && extra.patientName.trim()) return extra.patientName.trim();
  const rels = parsePatientRelations(claim.patientRelation);
  if (rels.length === 1 && rels[0] === 'Self') {
    return claim.insuredFullName || '';
  }
  return '';
}

function isSameSpectaclesSlot(
  newRel: PatientRelation,
  newPatientName: string,
  existingRel: PatientRelation,
  existingPatientName: string
): { matches: boolean; missingChildNameHint: boolean } {
  if (newRel !== existingRel) {
    return { matches: false, missingChildNameHint: false };
  }
  if (newRel === 'Son' || newRel === 'Daughter') {
    const a = normalizePersonKey(newPatientName);
    const b = normalizePersonKey(existingPatientName);
    if (a && b) {
      return { matches: a === b, missingChildNameHint: false };
    }
    return { matches: true, missingChildNameHint: true };
  }
  return { matches: true, missingChildNameHint: false };
}

export function checkSpectaclesEligibility(params: {
  ipNumber: string;
  relations: PatientRelation[];
  patientName?: string;
  priorPaperDateIso?: string;
  referenceDateIso?: string;
  allClaims: ReimbursementClaim[];
  excludeClaimId?: string;
  extraLookup?: Map<string, ClaimExtraLookup>;
}): SpectaclesEligibilityResult {
  const cleanIp = String(params.ipNumber || '').trim();
  const refIso = isValidIsoDate(params.referenceDateIso)
    ? String(params.referenceDateIso)
    : getTodayIsoLocal();

  if (!cleanIp) {
    return { eligible: true, conflicts: [], history: [], priorPaperConflict: false };
  }

  const targetIpKey = normalizeIpKey(cleanIp);
  const ipSpectaclesClaims = params.allClaims
    .filter((c) => {
      if (params.excludeClaimId && c.id === params.excludeClaimId) return false;
      if ((c.billType || '') !== 'Spectacles') return false;
      const cKey = c.ipKey || normalizeIpKey(c.insuredNumber || '');
      return cKey && cKey === targetIpKey;
    })
    .sort((a, b) => (b.receivedDateIso || '').localeCompare(a.receivedDateIso || ''));

  const conflicts: SpectaclesConflict[] = [];
  let priorPaperConflict = false;
  const rels = params.relations.length > 0 ? params.relations : (['Self'] as PatientRelation[]);

  // 1. Check optional manually entered "Old Paper Register Date"
  if (params.priorPaperDateIso && isValidIsoDate(params.priorPaperDateIso)) {
    const nextIso = addYearsIso(params.priorPaperDateIso, SPECTACLES_COOLDOWN_YEARS);
    if (nextIso && refIso < nextIso) {
      priorPaperConflict = true;
      conflicts.push({
        relation: rels[0],
        matchedRelation: rels[0],
        matchedPatientName: params.patientName?.trim() || (rels[0] === 'Self' ? 'IP Self' : rels[0]),
        reason: 'prior_paper_within_5_years',
        existingClaim: null,
        referenceDateIso: params.priorPaperDateIso,
        referenceDateDisplay: isoToDisplay(params.priorPaperDateIso),
        nextEligibleIso: nextIso,
        nextEligibleDisplay: isoToDisplay(nextIso),
        daysRemaining: Math.max(0, diffDaysIso(refIso, nextIso)),
        amount: 0,
        statusLabel: 'Old Paper Register Claim',
        missingChildNameHint: false,
      });
    }
  }

  // 2. Check all existing non-rejected Spectacles claims in the ledger
  const seenKey = new Set<string>();
  for (const existing of ipSpectaclesClaims) {
    if (existing.status === 'rejected') continue;
    const extra = params.extraLookup?.get(existing.id);
    const existingRels = parsePatientRelations(existing.patientRelation);
    const existingName = getEffectivePatientName(existing, extra);
    const baseDateIso = getClaimBaseDateIso(existing, extra);
    const nextIso = addYearsIso(baseDateIso, SPECTACLES_COOLDOWN_YEARS);

    for (const rel of rels) {
      for (const exRel of existingRels) {
        const slot = isSameSpectaclesSlot(
          rel,
          params.patientName || '',
          exRel,
          existingName
        );
        if (!slot.matches) continue;

        const key = `${existing.id}::${rel}::${exRel}`;
        if (seenKey.has(key)) continue;

        if (existing.status !== 'settled') {
          seenKey.add(key);
          conflicts.push({
            relation: rel,
            matchedRelation: exRel,
            matchedPatientName: existingName,
            reason: 'active_pipeline',
            existingClaim: existing,
            referenceDateIso: baseDateIso,
            referenceDateDisplay: isoToDisplay(baseDateIso),
            nextEligibleIso: nextIso,
            nextEligibleDisplay: isoToDisplay(nextIso),
            daysRemaining: nextIso ? Math.max(0, diffDaysIso(refIso, nextIso)) : 0,
            amount: Number(existing.claimedAmount) || 0,
            statusLabel: STATUS_LABELS[existing.status] || existing.status,
            missingChildNameHint: slot.missingChildNameHint,
          });
        } else if (nextIso && refIso < nextIso) {
          seenKey.add(key);
          conflicts.push({
            relation: rel,
            matchedRelation: exRel,
            matchedPatientName: existingName,
            reason: 'settled_within_5_years',
            existingClaim: existing,
            referenceDateIso: baseDateIso,
            referenceDateDisplay: isoToDisplay(baseDateIso),
            nextEligibleIso: nextIso,
            nextEligibleDisplay: isoToDisplay(nextIso),
            daysRemaining: Math.max(0, diffDaysIso(refIso, nextIso)),
            amount:
              Number(extra?.sanctionedAmount ?? existing.approvedAmount) ||
              Number(existing.claimedAmount) ||
              0,
            statusLabel: 'Settled',
            missingChildNameHint: slot.missingChildNameHint,
          });
        }
      }
    }
  }

  return {
    eligible: conflicts.length === 0,
    conflicts,
    history: ipSpectaclesClaims,
    priorPaperConflict,
  };
}

export type SpectaclesRegisterRowStatus =
  | 'repeat_flag'
  | 'active_pipeline'
  | 'locked_5y'
  | 'eligible_now'
  | 'rejected';

export interface SpectaclesRegisterRow {
  claimId: string;
  serialNumber: string;
  ipNumber: string;
  ipName: string;
  relationText: string;
  relations: PatientRelation[];
  patientName: string;
  receivedDate: string;
  claimDateIso: string;
  claimDateDisplay: string;
  nextEligibleIso: string;
  nextEligibleDisplay: string;
  daysRemaining: number;
  claimedAmount: number;
  sanctionedAmount: number;
  status: ReimbursementClaim['status'];
  statusLabel: string;
  utrNumber: string;
  overrideReason: string;
  priorPaperDateDisplay: string;
  eligibilityStatus: SpectaclesRegisterRowStatus;
  repeatWithSerials: string[];
  claim: ReimbursementClaim;
}

export interface SpectaclesRegisterSummary {
  rows: SpectaclesRegisterRow[];
  totalClaims: number;
  settledCount: number;
  activeCount: number;
  rejectedCount: number;
  lockedCount: number;
  eligibleAgainCount: number;
  repeatFlagCount: number;
  totalClaimed: number;
  totalSettled: number;
}

export function buildSpectaclesRegister(
  claims: ReimbursementClaim[],
  referenceDateIso?: string,
  extraLookup?: Map<string, ClaimExtraLookup>
): SpectaclesRegisterSummary {
  const refIso = isValidIsoDate(referenceDateIso)
    ? String(referenceDateIso)
    : getTodayIsoLocal();

  const specClaims = claims
    .filter((c) => (c.billType || '') === 'Spectacles')
    .sort((a, b) => (a.receivedDateIso || '').localeCompare(b.receivedDateIso || ''));

  // Detect any 5-year overlap chronologically per IP + relation/member
  const repeatMap = new Map<string, string[]>();
  const nonRejected = specClaims.filter((c) => c.status !== 'rejected');

  for (let i = 0; i < nonRejected.length; i += 1) {
    const later = nonRejected[i];
    const laterIp = later.ipKey || normalizeIpKey(later.insuredNumber || '');
    const laterExtra = extraLookup?.get(later.id);
    const laterDate = getClaimBaseDateIso(later, laterExtra);
    const laterRels = parsePatientRelations(later.patientRelation);
    const laterName = getEffectivePatientName(later, laterExtra);

    for (let j = 0; j < i; j += 1) {
      const earlier = nonRejected[j];
      const earlierIp = earlier.ipKey || normalizeIpKey(earlier.insuredNumber || '');
      if (!laterIp || laterIp !== earlierIp) continue;

      const earlierExtra = extraLookup?.get(earlier.id);
      const earlierDate = getClaimBaseDateIso(earlier, earlierExtra);
      const earlierNext = addYearsIso(earlierDate, SPECTACLES_COOLDOWN_YEARS);
      if (!earlierNext || !laterDate || laterDate >= earlierNext) continue;

      const earlierRels = parsePatientRelations(earlier.patientRelation);
      const earlierName = getEffectivePatientName(earlier, earlierExtra);

      let matched = false;
      for (const lr of laterRels) {
        for (const er of earlierRels) {
          if (isSameSpectaclesSlot(lr, laterName, er, earlierName).matches) {
            matched = true;
            break;
          }
        }
        if (matched) break;
      }

      if (matched) {
        const list = repeatMap.get(later.id) || [];
        if (!list.includes(earlier.serialNumber)) list.push(earlier.serialNumber);
        repeatMap.set(later.id, list);
      }
    }
  }

  let settledCount = 0;
  let activeCount = 0;
  let rejectedCount = 0;
  let lockedCount = 0;
  let eligibleAgainCount = 0;
  let repeatFlagCount = 0;
  let totalClaimedPaise = 0;
  let totalSettledPaise = 0;

  const rows: SpectaclesRegisterRow[] = specClaims
    .slice()
    .reverse()
    .map((c) => {
      const extra = extraLookup?.get(c.id);
      const meta = parseSpectaclesNotes(c.diagnosisOrNotes);
      const relations = parsePatientRelations(c.patientRelation);
      const claimDateIso = getClaimBaseDateIso(c, extra);
      const nextEligibleIso = addYearsIso(claimDateIso, SPECTACLES_COOLDOWN_YEARS);
      const daysRemaining =
        c.status !== 'rejected' && nextEligibleIso && refIso < nextEligibleIso
          ? Math.max(0, diffDaysIso(refIso, nextEligibleIso))
          : 0;
      const repeatWithSerials = repeatMap.get(c.id) || [];
      const claimedAmount = Number(c.claimedAmount) || 0;
      const sanctionedAmount =
        Number(extra?.sanctionedAmount ?? c.approvedAmount) || 0;

      let eligibilityStatus: SpectaclesRegisterRowStatus;
      if (c.status === 'rejected') {
        eligibilityStatus = 'rejected';
        rejectedCount += 1;
      } else if (repeatWithSerials.length > 0) {
        eligibilityStatus = 'repeat_flag';
        repeatFlagCount += 1;
        if (c.status === 'settled') settledCount += 1;
        else activeCount += 1;
      } else if (c.status !== 'settled') {
        eligibilityStatus = 'active_pipeline';
        activeCount += 1;
      } else if (daysRemaining > 0) {
        eligibilityStatus = 'locked_5y';
        lockedCount += 1;
        settledCount += 1;
      } else {
        eligibilityStatus = 'eligible_now';
        eligibleAgainCount += 1;
        settledCount += 1;
      }

      if (c.status !== 'rejected') {
        totalClaimedPaise += Math.round(claimedAmount * 100);
      }
      if (c.status === 'settled') {
        totalSettledPaise += Math.round((sanctionedAmount || claimedAmount) * 100);
      }

      return {
        claimId: c.id,
        serialNumber: c.serialNumber,
        ipNumber: c.insuredNumber,
        ipName: c.insuredFullName,
        relationText: c.patientRelation || 'Self',
        relations,
        patientName: getEffectivePatientName(c, extra),
        receivedDate: c.receivedDate,
        claimDateIso,
        claimDateDisplay: isoToDisplay(claimDateIso),
        nextEligibleIso,
        nextEligibleDisplay:
          c.status === 'rejected' ? 'Eligible Now' : isoToDisplay(nextEligibleIso),
        daysRemaining,
        claimedAmount,
        sanctionedAmount,
        status: c.status,
        statusLabel: STATUS_LABELS[c.status] || c.status,
        utrNumber: extra?.utrNumber || '',
        overrideReason: meta.overrideReason,
        priorPaperDateDisplay: meta.priorPaperDateIso
          ? isoToDisplay(meta.priorPaperDateIso)
          : '',
        eligibilityStatus,
        repeatWithSerials,
        claim: c,
      };
    });

  return {
    rows,
    totalClaims: rows.length,
    settledCount,
    activeCount,
    rejectedCount,
    lockedCount,
    eligibleAgainCount,
    repeatFlagCount,
    totalClaimed: Math.round(totalClaimedPaise) / 100,
    totalSettled: Math.round(totalSettledPaise) / 100,
  };
}
