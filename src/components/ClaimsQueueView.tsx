import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  BarChart3,
  BookOpen,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  FilePlus2,
  Landmark,
  Power,
  PowerOff,
  RefreshCw,
  RotateCcw,
  Send,
} from 'lucide-react';
import { useNudi } from '../contexts/NudiContext';
import { useLiveCalendar } from '../hooks/useLiveCalendar';
import { fetchDcBills } from '../services/dcBillService';
import {
  fetchIpBillBookPrints,
  IpBillBookPrintRecord,
  parseIpBillBookIdList,
} from '../services/ipBillBookPrintService';
import { fetchOfficeBills } from '../services/officeBillsService';
import { fetchPaymentPrints } from '../services/paymentPrintService';
import {
  fetchPublicStatusSettings,
  formatStatusPortalLastChanged,
  setPublicStatusEnabled,
} from '../services/publicBillStatusService';
import { OfficeBillRecord } from '../types/officeBills';
import {
  DcBillRecord,
  formatRs,
  getClaimDisplayStatus,
  hasAdminAccess,
  hasIntakeAccess,
  hasMisReportAccess,
  hasVerifierAccess,
  IpBankAccount,
  isGrievanceApprovedForVerifier,
  isStaffReviewer,
  parseGrievanceFormJson,
  PaymentPrintRecord,
  ReimbursementClaim,
  StaffPublic,
} from '../types/claims';
import {
  buildNormalizedLedger,
  fromPaise,
  PIPELINE_STAGE_LABELS,
  PipelineStage,
  toPaise,
} from '../utils/ledgerStore';
import { buildMsSanctionRegister } from '../utils/msSanction';
import { buildPendingBudgetSummary } from '../utils/pendingBudgetSummary';
import { buildSpectaclesRegister } from '../utils/spectaclesEligibility';
import { PUBLIC_TRACKING_PORTAL_URL } from '../utils/trackingUrl';
import { OfficeLetterhead } from './OfficeLetterhead';

export type DashboardNavTarget =
  | 'intake'
  | 'casework'
  | 'payment'
  | 'office'
  | 'billbook'
  | 'reports'
  | 'bank';

type DateRangeMode = 'all' | 'month' | 'today';

interface ClaimsQueueViewProps {
  claims: ReimbursementClaim[];
  bankMap: Record<string, IpBankAccount>;
  loading: boolean;
  actor: StaffPublic;
  refreshTick?: number;
  canCreateBill?: boolean;
  onSelectClaim: (claimId: string) => void;
  onNewBill: () => void;
  onNavigate?: (tab: DashboardNavTarget) => void;
  onOpenHandoffReport?: () => void;
  onBankUpdated: () => void;
}

const KN_STAGE_LABELS: Record<PipelineStage, string> = {
  received: 'ಸ್ವೀಕರಿಸಲಾಗಿದೆ',
  verified: 'ಪರಿಶೀಲಿಸಲಾಗಿದೆ',
  annexure_ready: 'ಅನುಬಂಧ ಸಿದ್ಧ',
  utr_settled: 'ಯುಟಿಆರ್ ಇತ್ಯರ್ಥ',
  rejected: 'ತಿರಸ್ಕರಿಸಲಾಗಿದೆ',
};

export const ClaimsQueueView: React.FC<ClaimsQueueViewProps> = ({
  claims,
  bankMap,
  loading,
  actor,
  refreshTick = 0,
  canCreateBill = true,
  onSelectClaim,
  onNewBill,
  onNavigate,
  onOpenHandoffReport,
}) => {
  const { uiLang } = useNudi();
  const { todayIso, currentMonthStr, currentFyShort } = useLiveCalendar();
  const isKn = uiLang === 'kn';
  const isBoth = uiLang === 'both';
  const bi = (en: string, kn: string) => (isKn ? kn : isBoth ? `${en} · ${kn}` : en);
  const biStack = (en: string, kn: string, knClass = 'text-[10.5px] opacity-80 font-medium leading-tight') =>
    isKn ? (
      kn
    ) : isBoth ? (
      <span className="inline-flex flex-col leading-tight">
        <span>{en}</span>
        <span className={knClass}>{kn}</span>
      </span>
    ) : (
      en
    );

  // Check ALL assigned roles (not just primary actor.role) so multi-role staff get full reconciliation
  const canViewDcBills = isStaffReviewer(actor);
  const canIntake = canCreateBill || hasIntakeAccess(actor);
  const canVerifier = hasVerifierAccess(actor);
  const canPayment = hasVerifierAccess(actor) || hasAdminAccess(actor);
  const canReports =
    hasMisReportAccess(actor) || hasVerifierAccess(actor) || hasAdminAccess(actor);
  const canBank = hasIntakeAccess(actor) || hasVerifierAccess(actor) || hasAdminAccess(actor);
  const canOffice =
    hasVerifierAccess(actor) || hasMisReportAccess(actor) || hasAdminAccess(actor);

  const [dateRange, setDateRange] = useState<DateRangeMode>('all');
  const [dcBills, setDcBills] = useState<DcBillRecord[]>([]);
  const [billBookPrints, setBillBookPrints] = useState<IpBillBookPrintRecord[]>([]);
  const [paymentPrints, setPaymentPrints] = useState<PaymentPrintRecord[]>([]);
  const [officeBills, setOfficeBills] = useState<OfficeBillRecord[]>([]);
  const [syncingStatus, setSyncingStatus] = useState(false);
  const [syncStatusMessage, setSyncStatusMessage] = useState<string | null>(null);
  const [syncStatusTone, setSyncStatusTone] = useState<'ok' | 'warn'>('ok');
  const [publicStatusEnabled, setPublicStatusEnabledState] = useState<boolean>(true);
  const [portalUpdatedBy, setPortalUpdatedBy] = useState<string>('');
  const [portalUpdatedAtMs, setPortalUpdatedAtMs] = useState<number>(0);
  const [togglingPublicStatus, setTogglingPublicStatus] = useState(false);
  const isAdmin = hasAdminAccess(actor);

  // Office Bills summary is fetched inside the deferred dashboard hydration effect below

  useEffect(() => {
    if (!canVerifier && !isAdmin) return;
    let active = true;
    void fetchPublicStatusSettings()
      .then((settings) => {
        if (!active) return;
        setPublicStatusEnabledState(settings.enabled);
        setPortalUpdatedBy(settings.updatedBy);
        setPortalUpdatedAtMs(settings.updatedAtMs);
      })
      .catch(() => {
        // Leave default true on transient read error
      });
    return () => {
      active = false;
    };
  }, [canVerifier, isAdmin]);

  const portalLastChangedText = formatStatusPortalLastChanged(
    portalUpdatedBy,
    portalUpdatedAtMs
  );

  const handleTogglePublicStatus = async () => {
    if (!isAdmin || togglingPublicStatus) return;
    const next = !publicStatusEnabled;
    setTogglingPublicStatus(true);
    setSyncStatusMessage(null);
    try {
      await setPublicStatusEnabled(next, {
        uid: actor.uid,
        username: actor.username,
      });
      const refreshed = await fetchPublicStatusSettings().catch(() => null);
      const effectiveEnabled = refreshed ? refreshed.enabled : next;
      const updatedBy = refreshed?.updatedBy || actor.username || 'admin';
      const updatedAtMs = refreshed?.updatedAtMs || Date.now();
      setPublicStatusEnabledState(effectiveEnabled);
      setPortalUpdatedBy(updatedBy);
      setPortalUpdatedAtMs(updatedAtMs);
      const auditText = formatStatusPortalLastChanged(updatedBy, updatedAtMs);
      setSyncStatusTone(effectiveEnabled ? 'ok' : 'warn');
      setSyncStatusMessage(
        effectiveEnabled
          ? `${bi(
              'Public Portal is now Live — QR codes and bill lookups are active.',
              'ಸಾರ್ವಜನಿಕ ಪೋರ್ಟಲ್ ಈಗ ಚಾಲನೆಯಲ್ಲಿದೆ — QR ಕೋಡ್ ಮತ್ತು ಬಿಲ್ ಪರಿಶೀಲನೆ ಸಕ್ರಿಯವಾಗಿದೆ.'
            )}${auditText ? ` (${auditText})` : ''}`
          : `${bi(
              'Public Portal is now Paused — visitors see a maintenance notice. No bill data was deleted.',
              'ಸಾರ್ವಜನಿಕ ಪೋರ್ಟಲ್‌ಗೆ ವಿರಾಮ ನೀಡಲಾಗಿದೆ — ಸಂದರ್ಶಕರಿಗೆ ನಿರ್ವಹಣಾ ಸೂಚನೆ ಕಾಣಿಸುತ್ತದೆ. ಯಾವುದೇ ಬಿಲ್ ಡೇಟಾ ಅಳಿಸಲಾಗಿಲ್ಲ.'
            )}${auditText ? ` (${auditText})` : ''}`
      );
    } catch {
      setSyncStatusTone('warn');
      setSyncStatusMessage(
        bi(
          'Unable to update Public Portal setting right now.',
          'ಸಾರ್ವಜನಿಕ ಪೋರ್ಟಲ್ ಸೆಟ್ಟಿಂಗ್ ಬದಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಆಡಳಿತಾಧಿಕಾರಿ ಅನುಮತಿ ಪರಿಶೀಲಿಸಿ.'
        )
      );
    } finally {
      setTogglingPublicStatus(false);
    }
  };

  const handleSyncStatusTracker = async () => {
    if (syncingStatus) return;
    setSyncingStatus(true);
    setSyncStatusMessage(null);
    setSyncStatusTone('ok');
    try {
      const { backfillAllPublicStatus } = await import('../services/publicStatusService');
      const { synced, updatedSanctioned, missingSanctioned, skipped, failed } =
        await backfillAllPublicStatus();
      setSyncStatusTone(failed > 0 ? 'warn' : 'ok');
      setSyncStatusMessage(
        bi(
          `Synced ${synced} record${synced === 1 ? '' : 's'} to the separate Public Bill Status Portal (${updatedSanctioned} with exact sanctioned amount${
            missingSanctioned > 0 ? `, ${missingSanctioned} missing sanction amount` : ''
          }${skipped > 0 ? `, ${skipped} skipped` : ''}${
            failed > 0 ? ` — ${failed} failed, please retry` : ''
          }).`,
          `ಪ್ರತ್ಯೇಕ ಸಾರ್ವಜನಿಕ ಬಿಲ್ ಸ್ಥಿತಿ ಪೋರ್ಟಲ್‌ಗೆ ${synced} ದಾಖಲೆಗಳನ್ನು ಸಿಂಕ್ ಮಾಡಲಾಗಿದೆ (${updatedSanctioned} ಮಂಜೂರಾದ ಮೊತ್ತ ಸಹಿತ${
            skipped > 0 ? `, ${skipped} ಬಿಡಲಾಗಿದೆ` : ''
          }${failed > 0 ? ` — ${failed} ವಿಫಲವಾಗಿದೆ` : ''}).`
        )
      );
    } catch {
      setSyncStatusTone('warn');
      setSyncStatusMessage(
        bi(
          'Unable to sync Public Bill Status Portal right now.',
          'ಸಾರ್ವಜನಿಕ ಬಿಲ್ ಸ್ಥಿತಿ ಪೋರ್ಟಲ್ ಸಿಂಕ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
        )
      );
    } finally {
      setSyncingStatus(false);
    }
  };

  useEffect(() => {
    if (!canViewDcBills && !canOffice) {
      setDcBills([]);
      setBillBookPrints([]);
      setPaymentPrints([]);
      setOfficeBills([]);
      return;
    }
    let cancelled = false;
    // Defer secondary reconciliation & Office Bills metadata hydration so the Home dashboard paints immediately
    const timer = window.setTimeout(() => {
      Promise.all([
        canViewDcBills ? fetchDcBills().catch(() => [] as DcBillRecord[]) : Promise.resolve([] as DcBillRecord[]),
        canViewDcBills ? fetchIpBillBookPrints().catch(() => [] as IpBillBookPrintRecord[]) : Promise.resolve([] as IpBillBookPrintRecord[]),
        canViewDcBills ? fetchPaymentPrints().catch(() => [] as PaymentPrintRecord[]) : Promise.resolve([] as PaymentPrintRecord[]),
        canOffice ? fetchOfficeBills({ forceRefresh: false }).catch(() => [] as OfficeBillRecord[]) : Promise.resolve([] as OfficeBillRecord[]),
      ]).then(([bills, bbPrints, prints, oBills]) => {
        if (cancelled) return;
        setDcBills(bills);
        setBillBookPrints(bbPrints);
        setPaymentPrints(prints);
        setOfficeBills(oBills);
      });
    }, refreshTick > 0 ? 0 : 600);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [canViewDcBills, canOffice, refreshTick]);

  // Filter claims by selected date window
  const scopedClaims = useMemo(() => {
    if (dateRange === 'today') {
      return claims.filter((c) => c.receivedDateIso === todayIso);
    }
    if (dateRange === 'month') {
      return claims.filter((c) =>
        (c.receivedDateIso || '').startsWith(currentMonthStr)
      );
    }
    return claims;
  }, [claims, dateRange, todayIso, currentMonthStr]);

  // Single Source of Truth for every KPI, pipeline count, slab total, and discrepancy
  const ledger = useMemo(
    () => buildNormalizedLedger(scopedClaims, bankMap, dcBills, paymentPrints),
    [scopedClaims, bankMap, dcBills, paymentPrints]
  );

  const { kpis, slabs, reconciliation, sentInDcBillIds } = ledger;
  const hasErrors = reconciliation.discrepancies.some(
    (d) => d.severity === 'error'
  );
  const hasDiscrepancies = reconciliation.discrepancies.length > 0;

  // Objection / returned bills count
  const objectedClaims = useMemo(
    () => scopedClaims.filter((c) => Boolean(c.isObjected)),
    [scopedClaims]
  );

  // Grievance Cell bills still held in Bill Receive for ESI Hospital, Mysore approval
  const grievanceHospitalInfo = useMemo(() => {
    const held: ReimbursementClaim[] = [];
    const objected: ReimbursementClaim[] = [];
    const pending: ReimbursementClaim[] = [];
    const heldIds = new Set<string>();
    const objectedIds = new Set<string>();

    for (const c of scopedClaims) {
      if (c.billType !== 'Grievance Cell Bill' || c.status !== 'received' || c.isObjected) {
        continue;
      }
      const gData = parseGrievanceFormJson(c.grievanceFormJson);
      if (isGrievanceApprovedForVerifier(gData)) continue;
      held.push(c);
      heldIds.add(c.id);
      if (gData?.hospitalApprovalStatus === 'objection') {
        objected.push(c);
        objectedIds.add(c.id);
      } else {
        pending.push(c);
      }
    }
    return { held, objected, pending, heldIds, objectedIds };
  }, [scopedClaims]);

  const readyForVerifierCount = Math.max(
    0,
    kpis.receivedCount - grievanceHospitalInfo.held.length
  );

  // Recent bills needing attention (verifier objections first, hospital objections, then pending/received, then newest)
  const recentActionClaims = useMemo(() => {
    return [...scopedClaims]
      .sort((a, b) => {
        const score = (c: ReimbursementClaim) => {
          if (c.isObjected) return 0;
          if (grievanceHospitalInfo.objectedIds.has(c.id)) return 1;
          if (grievanceHospitalInfo.heldIds.has(c.id)) return 2;
          if (c.status === 'received') return 3;
          if (c.status === 'under_review') return 4;
          if (c.status === 'statement_ready') return 5;
          return 6;
        };
        const diff = score(a) - score(b);
        if (diff !== 0) return diff;
        const dateDiff = (b.receivedDateIso || '').localeCompare(
          a.receivedDateIso || ''
        );
        if (dateDiff !== 0) return dateDiff;
        return (b.serialNumber || '').localeCompare(a.serialNumber || '');
      })
      .slice(0, 6);
  }, [scopedClaims, grievanceHospitalInfo]);

  // Bill Type breakdown
  const billTypeBreakdown = useMemo(() => {
    const map = new Map<string, { label: string; count: number; claimedPaise: number }>();
    for (const c of scopedClaims) {
      const label = (c.billType || 'Medicine').trim() || 'Medicine';
      const entry = map.get(label) || { label, count: 0, claimedPaise: 0 };
      entry.count += 1;
      entry.claimedPaise += toPaise(c.claimedAmount);
      map.set(label, entry);
    }
    const items = Array.from(map.values())
      .map((item) => ({
        ...item,
        claimed: fromPaise(item.claimedPaise),
      }))
      .sort((a, b) => b.count - a.count || b.claimed - a.claimed);
    const maxCount = Math.max(1, items[0]?.count || 1);
    return { items, maxCount };
  }, [scopedClaims]);

  // Exact integer-paise slab difference and grand totals
  const aboveDiff = fromPaise(
    Math.max(0, toPaise(slabs.above10k.claimed) - toPaise(slabs.above10k.approved))
  );
  const belowDiff = fromPaise(
    Math.max(0, toPaise(slabs.below10k.claimed) - toPaise(slabs.below10k.approved))
  );
  const slabTotalCount = slabs.above10k.count + slabs.below10k.count;
  const slabTotalClaimed = fromPaise(
    toPaise(slabs.above10k.claimed) + toPaise(slabs.below10k.claimed)
  );
  const slabTotalApproved = fromPaise(
    toPaise(slabs.above10k.approved) + toPaise(slabs.below10k.approved)
  );
  const slabTotalDiff = fromPaise(
    Math.max(0, toPaise(slabTotalClaimed) - toPaise(slabTotalApproved))
  );

  const stageLabel = (key: PipelineStage) =>
    bi(PIPELINE_STAGE_LABELS[key], KN_STAGE_LABELS[key]);

  const localizeStatus = (c: ReimbursementClaim) => {
    if (grievanceHospitalInfo.objectedIds.has(c.id)) {
      return bi(
        'Objection from ESI Hospital, Mysore',
        'ESI ಆಸ್ಪತ್ರೆ ಮೈಸೂರು ಆಕ್ಷೇಪಣೆ'
      );
    }
    if (grievanceHospitalInfo.heldIds.has(c.id)) {
      return bi(
        'Awaiting ESI Hospital, Mysore Approval',
        'ESI ಆಸ್ಪತ್ರೆ ಮೈಸೂರು ಅನುಮೋದನೆ ಬಾಕಿ'
      );
    }
    const raw = getClaimDisplayStatus(c, sentInDcBillIds);
    switch (raw) {
      case 'Objection — Returned to BILL RECEIVE':
        return bi('Objection — Returned to Bill Receive', 'ಆಕ್ಷೇಪಣೆ — ಬಿಲ್ ಸ್ವೀಕಾರಕ್ಕೆ ಹಿಂತಿರುಗಿದೆ');
      case 'Forwarded to Payment':
        return bi('Forwarded to Payment', 'ಪಾವತಿ ವಿಭಾಗಕ್ಕೆ ಕಳುಹಿಸಲಾಗಿದೆ');
      case 'Received':
        return bi('Received', 'ಸ್ವೀಕರಿಸಲಾಗಿದೆ');
      case 'Under Review':
        return bi('Under Review', 'ಪರಿಶೀಲನೆಯಲ್ಲಿದೆ');
      case 'Statement Ready':
        return bi('Verified / Ready', 'ಪರಿಶೀಲಿಸಲಾಗಿದೆ / ಸಿದ್ಧ');
      case 'Settled':
        return bi('UTR Settled', 'ಯುಟಿಆರ್ ಇತ್ಯರ್ಥ');
      case 'Rejected':
        return bi('Rejected', 'ತಿರಸ್ಕರಿಸಲಾಗಿದೆ');
      default:
        return raw;
    }
  };

  const localizeDiscrepancy = (d: { id: string; title: string; detail: string }) => {
    if (d.id === 'slab-mismatch') {
      return {
        title: bi('Slab totals do not match grand total', 'ಸ್ಲ್ಯಾಬ್ ಮೊತ್ತಗಳು ಒಟ್ಟು ಮೊತ್ತಕ್ಕೆ ಹೊಂದಿಕೆಯಾಗುತ್ತಿಲ್ಲ'),
        detail: bi('Please refresh the ledger to recompute totals.', 'ಮೊತ್ತಗಳನ್ನು ಮರುಗಣಿಸಲು ಪುಟವನ್ನು ರಿಫ್ರೆಶ್ ಮಾಡಿ.'),
      };
    }
    if (d.id === 'dc-mismatch') {
      return {
        title: bi(d.title, `${reconciliation.dcBillMismatchCount} DC ಬಿಲ್ ಮೊತ್ತ ವ್ಯತ್ಯಾಸ`),
        detail: d.detail,
      };
    }
    if (d.id === 'missing-bank') {
      return {
        title: bi(
          `${reconciliation.missingBankCount} active claim${reconciliation.missingBankCount === 1 ? '' : 's'} missing valid bank / IFSC`,
          `${reconciliation.missingBankCount} ಸಕ್ರಿಯ ಬಿಲ್‌ಗಳಲ್ಲಿ ಮಾನ್ಯ ಬ್ಯಾಂಕ್ / IFSC ವಿವರ ಇಲ್ಲ`
        ),
        detail: bi(
          'Update IP Bank Directory before generating Payment Annexures.',
          'ಪಾವತಿ ಅನುಬಂಧ ತಯಾರಿಸುವ ಮೊದಲು ಬ್ಯಾಂಕ್ ವಿವರ ನವೀಕರಿಸಿ.'
        ),
      };
    }
    if (d.id === 'missing-utr') {
      return {
        title: bi(
          `${reconciliation.missingUtrCount} forwarded claim${reconciliation.missingUtrCount === 1 ? '' : 's'} awaiting UTR`,
          `${reconciliation.missingUtrCount} ಕಳುಹಿಸಿದ ಬಿಲ್‌ಗಳಿಗೆ UTR ಬಾಕಿಯಿದೆ`
        ),
        detail: bi(
          'Record bank UTR numbers in Saved DC Bill Reports.',
          'ಉಳಿಸಿದ DC ಬಿಲ್ ವರದಿಗಳಲ್ಲಿ ಬ್ಯಾಂಕ್ UTR ಸಂಖ್ಯೆ ದಾಖಲಿಸಿ.'
        ),
      };
    }
    if (d.id === 'test-or-zero') {
      return {
        title: bi(
          `${reconciliation.testOrZeroCount} ₹0 or sample entr${reconciliation.testOrZeroCount === 1 ? 'y' : 'ies'}`,
          `${reconciliation.testOrZeroCount} ₹0 ಅಥವಾ ಮಾದರಿ ದಾಖಲೆಗಳು`
        ),
        detail: bi(
          'Hidden safely when using the Hide Test / ₹0 filter in reports.',
          'ವರದಿಗಳಲ್ಲಿ Hide Test / ₹0 ಫಿಲ್ಟರ್ ಬಳಸಿದಾಗ ಸುರಕ್ಷಿತವಾಗಿ ಮರೆಯಾಗುತ್ತದೆ.'
        ),
      };
    }
    return { title: d.title, detail: d.detail };
  };

  const handleGo = (tab: DashboardNavTarget) => {
    if (tab === 'intake' && !onNavigate) {
      onNewBill();
      return;
    }
    onNavigate?.(tab);
  };

  const basePipelineStages: Array<{
    key: PipelineStage;
    labelEn: string;
    labelKn: string;
    label: string;
    count: number;
    barClass: string;
    target?: DashboardNavTarget;
  }> = [
    {
      key: 'received',
      labelEn: PIPELINE_STAGE_LABELS.received,
      labelKn: KN_STAGE_LABELS.received,
      label: stageLabel('received'),
      count: kpis.receivedCount,
      barClass: 'bg-slate-400',
      target: canVerifier ? 'casework' : canIntake ? 'intake' : undefined,
    },
    {
      key: 'verified',
      labelEn: PIPELINE_STAGE_LABELS.verified,
      labelKn: KN_STAGE_LABELS.verified,
      label: stageLabel('verified'),
      count: kpis.verifiedCount,
      barClass: 'bg-sky-600',
      target: canVerifier ? 'casework' : canReports ? 'reports' : undefined,
    },
    {
      key: 'annexure_ready',
      labelEn: PIPELINE_STAGE_LABELS.annexure_ready,
      labelKn: KN_STAGE_LABELS.annexure_ready,
      label: stageLabel('annexure_ready'),
      count: kpis.annexureReadyCount,
      barClass: 'bg-teal-700',
      target: canPayment ? 'payment' : canReports ? 'reports' : undefined,
    },
    {
      key: 'utr_settled',
      labelEn: PIPELINE_STAGE_LABELS.utr_settled,
      labelKn: KN_STAGE_LABELS.utr_settled,
      label: stageLabel('utr_settled'),
      count: kpis.utrSettledCount,
      barClass: 'bg-emerald-600',
      target: canPayment ? 'payment' : canReports ? 'reports' : undefined,
    },
  ];

  const pipelineStages =
    kpis.rejectedCount > 0
      ? [
          ...basePipelineStages,
          {
            key: 'rejected' as PipelineStage,
            labelEn: PIPELINE_STAGE_LABELS.rejected,
            labelKn: KN_STAGE_LABELS.rejected,
            label: stageLabel('rejected'),
            count: kpis.rejectedCount,
            barClass: 'bg-rose-600',
            target: canReports ? ('reports' as DashboardNavTarget) : canVerifier ? ('casework' as DashboardNavTarget) : undefined,
          },
        ]
      : basePipelineStages;

  const pipelineTotal = Math.max(
    1,
    pipelineStages.reduce((acc, s) => acc + s.count, 0)
  );

  const quickActionItems: Array<{
    key: DashboardNavTarget;
    label: React.ReactNode;
    icon: React.FC<{ className?: string }>;
    primary?: boolean;
    visible: boolean;
  }> = [
    {
      key: 'intake',
      label: biStack('Receive Bill', 'ಹೊಸ ಬಿಲ್ ಸ್ವೀಕರಿಸಿ', 'text-[10px] opacity-85 font-medium leading-tight'),
      icon: FilePlus2,
      primary: true,
      visible: canIntake,
    },
    {
      key: 'casework',
      label: biStack('VERIFIER', 'ಪರಿಶೀಲನೆ', 'text-[10px] opacity-80 font-medium leading-tight'),
      icon: ClipboardCheck,
      visible: canVerifier,
    },
    {
      key: 'payment',
      label: biStack('PAYMENT SECTION', 'ಪಾವತಿ ವಿಭಾಗ', 'text-[10px] opacity-80 font-medium leading-tight'),
      icon: Banknote,
      visible: canPayment,
    },
    {
      key: 'bank',
      label: biStack('Bank Details', 'ಬ್ಯಾಂಕ್ ವಿವರಗಳು', 'text-[10px] opacity-80 font-medium leading-tight'),
      icon: Landmark,
      visible: canBank,
    },
    {
      key: 'billbook',
      label: biStack('IP Bill Book', 'ಬಿಲ್ ಪುಸ್ತಕ', 'text-[10px] opacity-80 font-medium leading-tight'),
      icon: BookOpen,
      visible: canOffice,
    },
    {
      key: 'reports',
      label: biStack('MIS REPORT', 'ಎಂಐಎಸ್ ವರದಿ', 'text-[10px] opacity-80 font-medium leading-tight'),
      icon: BarChart3,
      visible: canReports,
    },
    {
      key: 'office',
      label: biStack('Office Bills', 'ಕಚೇರಿ ಬಿಲ್‌ಗಳು', 'text-[10px] opacity-80 font-medium leading-tight'),
      icon: Building2,
      visible: canOffice,
    },
  ];
  const quickActions = quickActionItems.filter((a) => a.visible);
  const officeSummary = useMemo(() => {
    let draft = 0;
    let sent = 0;
    let paid = 0;
    for (const b of officeBills) {
      if (b.status === 'draft') draft += 1;
      else if (b.status === 'sent') sent += 1;
      else if (b.status === 'paid') paid += 1;
    }
    return { draft, sent, paid, total: officeBills.length };
  }, [officeBills]);

  const heldSummary = useMemo(() => {
    let count = 0;
    let aged3Plus = 0;
    let aged7Plus = 0;
    let oldestDays = 0;
    const todayMs = todayIso ? new Date(`${todayIso}T00:00:00`).getTime() : Date.now();
    for (const c of claims) {
      const isHeld =
        c.status === 'received' &&
        !c.isObjected &&
        !c.sentToCasework &&
        !c.assignedCaseworkUsername &&
        !c.pharmacistUsername;
      if (!isHeld) continue;
      count += 1;
      if (c.receivedDateIso) {
        const recMs = new Date(`${c.receivedDateIso}T00:00:00`).getTime();
        if (Number.isFinite(recMs) && Number.isFinite(todayMs)) {
          const days = Math.max(0, Math.floor((todayMs - recMs) / 86400000));
          if (days > oldestDays) oldestDays = days;
          if (days >= 7) aged7Plus += 1;
          else if (days >= 3) aged3Plus += 1;
        }
      }
    }
    return { count, aged3Plus, aged7Plus, oldestDays };
  }, [claims, todayIso]);

  const ipBillBookPendingCount = useMemo(() => {
    const printedIds = new Set<string>();
    for (const rec of billBookPrints) {
      for (const id of parseIpBillBookIdList(rec.includedDcBillIdsJson)) {
        printedIds.add(id);
      }
    }
    let pending = 0;
    for (const b of dcBills) {
      if (!printedIds.has(b.id)) pending += 1;
    }
    return pending;
  }, [dcBills, billBookPrints]);

  const dateFilterOptions: Array<{ id: DateRangeMode; label: React.ReactNode }> = [
    { id: 'today', label: biStack('Today', 'ಇಂದು', 'text-[10px] opacity-85 leading-tight') },
    { id: 'month', label: biStack('This Month', 'ಈ ತಿಂಗಳು', 'text-[10px] opacity-85 leading-tight') },
    {
      id: 'all',
      label: biStack('All Records', 'ಎಲ್ಲಾ ದಾಖಲೆಗಳು', 'text-[10px] opacity-85 leading-tight'),
    },
  ];

  const totalCardTarget: DashboardNavTarget | undefined = canReports
    ? 'reports'
    : canIntake
      ? 'intake'
      : undefined;
  const awaitingCardTarget: DashboardNavTarget | undefined = canVerifier
    ? 'casework'
    : canIntake
      ? 'intake'
      : undefined;
  const annexureCardTarget: DashboardNavTarget | undefined = canPayment
    ? 'payment'
    : canReports
      ? 'reports'
      : undefined;

  return (
    <div className="max-w-7xl mx-auto space-y-3.5 sm:space-y-5">
      <OfficeLetterhead />

      {/* Section Header + Date Range Switch */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2.5 sm:gap-4 pt-0.5">
        <div className="min-w-0">
          <h1 className="text-lg sm:text-xl font-bold text-teal-700 tracking-tight leading-snug">
            {bi('Dashboard', 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್')}
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            {bi(
              dateRange === 'all'
                ? `Live summary of all received bills, status progress, and ₹10,000 slab totals (Current FY ${currentFyShort}).`
                : `Live summary of received bills, status progress, and ₹10,000 slab totals.`,
              dateRange === 'all'
                ? `ಎಲ್ಲಾ ಸ್ವೀಕರಿಸಿದ ಬಿಲ್‌ಗಳು, ಹಂತವಾರು ಸ್ಥಿತಿ ಮತ್ತು ₹10,000 ಸ್ಲ್ಯಾಬ್ ಮೊತ್ತದ ಲೈವ್ ಸಾರಾಂಶ (ಪ್ರಸ್ತುತ FY ${currentFyShort}).`
                : `ಸ್ವೀಕರಿಸಿದ ಬಿಲ್‌ಗಳು, ಹಂತವಾರು ಸ್ಥಿತಿ ಮತ್ತು ₹10,000 ಸ್ಲ್ಯಾಬ್ ಮೊತ್ತದ ಲೈವ್ ಸಾರಾಂಶ.`
            )}
          </p>
        </div>

        <div
          role="tablist"
          aria-label={bi('Date range', 'ದಿನಾಂಕ ವ್ಯಾಪ್ತಿ')}
          className="inline-flex items-center self-start sm:self-auto rounded-lg border border-slate-200 bg-white p-0.5 shrink-0"
        >
          {dateFilterOptions.map((opt) => (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={dateRange === opt.id}
              onClick={() => setDateRange(opt.id)}
              className={`px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                dateRange === opt.id
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Compact Office Bills Reminder Strip */}
      {canOffice && (
        <button
          type="button"
          onClick={() => handleGo('office')}
          className="w-full text-left bg-white border border-slate-200 hover:border-teal-300 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 transition-colors"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Building2 className="w-4 h-4 text-teal-700 shrink-0" />
            <span className="text-xs font-semibold text-slate-900">
              {bi('Office Bills Status', 'ಕಚೇರಿ ಬಿಲ್‌ಗಳ ಸ್ಥಿತಿ')}
            </span>
            {officeSummary.total === 0 && (
              <span className="text-[11px] text-slate-500">
                · {bi('No bills yet', 'ಇನ್ನೂ ಬಿಲ್ ಇಲ್ಲ')}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums">
            <span className="text-amber-700 font-semibold">
              {bi('Draft', 'ಡ್ರಾಫ್ಟ್')}: {officeSummary.draft}
            </span>
            <span className="text-sky-700 font-semibold">
              {bi('Sent', 'ಕಳುಹಿಸಿದ')}: {officeSummary.sent}
            </span>
            <span className="text-emerald-700 font-semibold">
              {bi('Paid', 'ಪಾವತಿಯಾದ')}: {officeSummary.paid}
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
          </div>
        </button>
      )}

      {/* Counter Hold, IP Bill Book Pending & Handoff Report Reminder Strip */}
      {(canIntake || canOffice || canReports) && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {canIntake && (
            <button
              type="button"
              onClick={() => handleGo('intake')}
              className={`text-left rounded-xl px-3.5 py-2.5 border transition-colors flex items-center justify-between gap-2 ${
                heldSummary.aged7Plus > 0
                  ? 'bg-rose-50/70 border-rose-200 hover:border-rose-300'
                  : heldSummary.aged3Plus > 0
                    ? 'bg-amber-50/70 border-amber-200 hover:border-amber-300'
                    : 'bg-white border-slate-200 hover:border-teal-300'
              }`}
            >
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-slate-700 truncate">
                  {bi('Held in Bill Receive', 'ಬಿಲ್ ಸ್ವೀಕಾರದಲ್ಲಿ ಬಾಕಿ')}
                </p>
                <p className="text-[10.5px] text-slate-500 mt-0.5 truncate">
                  {heldSummary.count === 0
                    ? bi('No bills waiting', 'ಯಾವುದೇ ಬಿಲ್ ಬಾಕಿ ಇಲ್ಲ')
                    : heldSummary.aged7Plus > 0
                      ? bi(`${heldSummary.aged7Plus} waiting 7+ days`, `${heldSummary.aged7Plus} (7+ ದಿನ ಬಾಕಿ)`)
                      : heldSummary.aged3Plus > 0
                        ? bi(`${heldSummary.aged3Plus} waiting 3+ days`, `${heldSummary.aged3Plus} (3+ ದಿನ ಬಾಕಿ)`)
                        : bi('Ready to send to VERIFIER', 'VERIFIER ಗೆ ಕಳುಹಿಸಲು ಸಿದ್ಧ')}
                </p>
              </div>
              <span
                className={`font-mono text-sm font-bold shrink-0 ${
                  heldSummary.aged7Plus > 0
                    ? 'text-rose-700'
                    : heldSummary.aged3Plus > 0
                      ? 'text-amber-700'
                      : 'text-slate-900'
                }`}
              >
                {heldSummary.count}
              </span>
            </button>
          )}

          {canOffice && (
            <button
              type="button"
              onClick={() => handleGo('billbook')}
              className="text-left bg-white border border-slate-200 hover:border-teal-300 rounded-xl px-3.5 py-2.5 transition-colors flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-slate-700 truncate inline-flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                  <span>{bi('IP Bill Book Pending', 'IP ಬಿಲ್ ಪುಸ್ತಕ ಬಾಕಿ')}</span>
                </p>
                <p className="text-[10.5px] text-slate-500 mt-0.5 truncate">
                  {ipBillBookPendingCount > 0
                    ? bi('Pending Print Copy', 'ಮುದ್ರಣ ಪ್ರತಿ ಬಾಕಿ')
                    : bi('All DC Bills printed', 'ಎಲ್ಲಾ DC ಬಿಲ್ ಮುದ್ರಿತ')}
                </p>
              </div>
              <span className={`font-mono text-sm font-bold shrink-0 ${ipBillBookPendingCount > 0 ? 'text-teal-800' : 'text-slate-500'}`}>
                {ipBillBookPendingCount}
              </span>
            </button>
          )}

          {canReports && (
            <button
              type="button"
              onClick={() => {
                if (onOpenHandoffReport) onOpenHandoffReport();
                else handleGo('reports');
              }}
              className="text-left bg-white border border-slate-200 hover:border-indigo-300 rounded-xl px-3.5 py-2.5 transition-colors flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-slate-700 truncate inline-flex items-center gap-1.5">
                  <Send className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
                  <span>{bi('Handoff Report', 'ಹ್ಯಾಂಡ್‌ಆಫ್ ವರದಿ')}</span>
                </p>
                <p className="text-[10.5px] text-slate-500 mt-0.5 truncate">
                  {bi('Batch & single send history', 'ಬ್ಯಾಚ್ & ಏಕ ಕಳುಹಿಸುವಿಕೆ ಇತಿಹಾಸ')}
                </p>
              </div>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>
          )}
        </div>
      )}

      {/* Grouped Quick Actions & Portal Tools Bar */}
      {quickActions.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-3.5 space-y-3">
          {/* Daily Actions */}
          <div className="space-y-2">
            <p className="text-[11px] font-semibold text-slate-500 px-0.5">
              {bi('Daily Actions', 'ದೈನಂದಿನ ಕೆಲಸಗಳು')}
            </p>
            <div className="flex items-center gap-2 overflow-x-auto sm:flex-wrap sm:overflow-visible pb-0.5">
              {quickActions.map((action) => {
                const Icon = action.icon;
                return (
                  <button
                    key={action.key}
                    type="button"
                    onClick={() => handleGo(action.key)}
                    className={`shrink-0 min-h-[42px] px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap text-left ${
                      action.primary
                        ? 'text-white bg-teal-700 hover:bg-teal-800 shadow-xs'
                        : 'text-slate-800 bg-slate-50 border border-slate-200 hover:bg-slate-100 hover:border-slate-300'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{action.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Portal Tools */}
          <div className="pt-2.5 border-t border-slate-100 space-y-2">
            <p className="text-[11px] font-semibold text-slate-500 px-0.5">
              {bi('Public Portal Tools', 'ಸಾರ್ವಜನಿಕ ಪೋರ್ಟಲ್ ಪರಿಕರಗಳು')}
            </p>
            <div className="flex items-center gap-2 overflow-x-auto sm:flex-wrap sm:overflow-visible pb-0.5">
              <a
                href={`${PUBLIC_TRACKING_PORTAL_URL}/?view=track`}
                target="_blank"
                rel="noopener noreferrer"
                title="Open the separate Public Bill Status Portal in a new tab"
                className="shrink-0 min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap text-left text-slate-700 bg-white border border-slate-300 hover:bg-slate-50"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0 text-teal-700" />
                <span>{biStack('Bill Status', 'ಬಿಲ್ ಸ್ಥಿತಿ', 'text-[10px] opacity-80 leading-tight')}</span>
              </a>
              {(canVerifier || hasAdminAccess(actor)) && claims.length > 0 && (
                <button
                  type="button"
                  disabled={syncingStatus}
                  onClick={() => void handleSyncStatusTracker()}
                  title="Sync online applications and paper bills to the separate Public Bill Status Portal"
                  className="shrink-0 min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap text-left text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 disabled:opacity-60"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 shrink-0 ${syncingStatus ? 'animate-spin' : ''}`}
                  />
                  <span>
                    {syncingStatus
                      ? biStack('Syncing...', 'ಸಿಂಕ್ ಆಗುತ್ತಿದೆ...', 'text-[10px] opacity-80 leading-tight')
                      : biStack('Sync Status', 'ಸ್ಥಿತಿ ಸಿಂಕ್', 'text-[10px] opacity-80 leading-tight')}
                  </span>
                </button>
              )}
              {isAdmin && (
                <button
                  type="button"
                  disabled={togglingPublicStatus}
                  onClick={() => void handleTogglePublicStatus()}
                  title={
                    [
                      publicStatusEnabled
                        ? 'Pause the public QR / bill status lookup portal'
                        : 'Set the public QR / bill status lookup portal back to Live',
                      portalLastChangedText,
                    ]
                      .filter(Boolean)
                      .join(' — ')
                  }
                  className={`shrink-0 min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap text-left border disabled:opacity-60 ${
                    publicStatusEnabled
                      ? 'text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                      : 'text-rose-800 bg-rose-50 border-rose-200 hover:bg-rose-100'
                  }`}
                >
                  {publicStatusEnabled ? (
                    <Power className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <PowerOff className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    {togglingPublicStatus
                      ? biStack('Updating...', 'ಬದಲಿಸುತ್ತಿದೆ...', 'text-[10px] opacity-80 leading-tight')
                      : publicStatusEnabled
                        ? biStack('Public Portal: Live', 'ಸಾರ್ವಜನಿಕ ಪೋರ್ಟಲ್: ಚಾಲನೆ', 'text-[10px] opacity-80 leading-tight')
                        : biStack('Public Portal: Paused', 'ಸಾರ್ವಜನಿಕ ಪೋರ್ಟಲ್: ವಿರಾಮ', 'text-[10px] opacity-80 leading-tight')}
                  </span>
                </button>
              )}
              {!isAdmin && canVerifier && !publicStatusEnabled && (
                <span className="shrink-0 min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap text-left text-rose-800 bg-rose-50 border border-rose-200">
                  <PowerOff className="w-3.5 h-3.5 shrink-0" />
                  <span>{biStack('Public Portal: Paused', 'ಸಾರ್ವಜನಿಕ ಪೋರ್ಟಲ್: ವಿರಾಮ', 'text-[10px] opacity-80 leading-tight')}</span>
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {syncStatusMessage && (
        <div
          className={`px-3.5 py-2 border rounded-lg text-xs font-medium flex items-center justify-between gap-2 ${
            syncStatusTone === 'warn'
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span>{syncStatusMessage}</span>
          <button
            type="button"
            onClick={() => setSyncStatusMessage(null)}
            className={`font-bold text-xs ${
              syncStatusTone === 'warn'
                ? 'text-amber-800 hover:text-amber-950'
                : 'text-emerald-700 hover:text-emerald-900'
            }`}
          >
            ✕
          </button>
        </div>
      )}

      {/* Compact Action Required Strip */}
      {(() => {
        const msStats = buildMsSanctionRegister(claims);
        const msActionCount = msStats.notSentCount + msStats.pendingCount;
        const specStats = buildSpectaclesRegister(claims);
        const pendingAll = buildPendingBudgetSummary({
          claims,
          ledger,
          sentInDcBillIds,
        });
        const overdueCount = pendingAll.rows.filter((r) => r.ageDays > 30).length;
        return (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
            <button
              type="button"
              disabled={!canReports || !onNavigate}
              onClick={() => canReports && handleGo('reports')}
              className="text-left rounded-xl border border-emerald-200 bg-emerald-50/75 hover:bg-emerald-50 px-3.5 py-3 transition-colors disabled:cursor-default"
            >
              <div className="text-[11px] font-semibold text-emerald-900 leading-snug">
                {bi('Pending & Budget Req.', 'ಬಾಕಿ ಮತ್ತು ಬೇಕಾದ ಬಜೆಟ್')}
              </div>
              <div className="mt-1 text-base sm:text-lg font-bold font-mono tabular-nums text-emerald-950">
                ₹{formatRs(pendingAll.totalBudgetRequired)}
              </div>
              <div className="mt-0.5 text-[11px] text-emerald-900/80 tabular-nums">
                {pendingAll.totalPendingCount} open · ₹{formatRs(pendingAll.immediateUtrBudget)} UTR due
              </div>
            </button>

            <button
              type="button"
              disabled={!onNavigate}
              onClick={() => handleGo(canVerifier ? 'casework' : 'reports')}
              className={`text-left rounded-xl border px-3.5 py-3 transition-colors disabled:cursor-default ${
                msActionCount > 0
                  ? 'border-amber-300 bg-amber-50 hover:bg-amber-100/70'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="text-[11px] font-semibold text-amber-900 leading-snug">
                {bi('MS Sanction (> ₹10k)', 'MS ಅನುಮೋದನೆ (> ₹10k)')}
              </div>
              <div className="mt-1 text-base sm:text-lg font-bold font-mono tabular-nums text-slate-900">
                {msActionCount}{' '}
                <span className="text-[11px] font-sans font-medium text-amber-800">
                  {msActionCount === 0 ? 'all clear' : 'action needed'}
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-slate-600 tabular-nums">
                {msStats.notSentCount} not sent · {msStats.pendingCount} pending · {msStats.approvedCount} ok
              </div>
            </button>

            <button
              type="button"
              disabled={!canReports || !onNavigate}
              onClick={() => canReports && handleGo('reports')}
              className={`text-left rounded-xl border px-3.5 py-3 transition-colors disabled:cursor-default ${
                specStats.repeatFlagCount > 0
                  ? 'border-rose-300 bg-rose-50 hover:bg-rose-100/70'
                  : 'border-sky-200 bg-sky-50/75 hover:bg-sky-50'
              }`}
            >
              <div className={`text-[11px] font-semibold leading-snug ${specStats.repeatFlagCount > 0 ? 'text-rose-900' : 'text-sky-900'}`}>
                {bi('Spectacles 5-Yr Flags', 'ಕನ್ನಡಕ 5-ವರ್ಷದ ಎಚ್ಚರಿಕೆ')}
              </div>
              <div className="mt-1 text-base sm:text-lg font-bold font-mono tabular-nums text-slate-900">
                {specStats.repeatFlagCount}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-600 tabular-nums">
                {specStats.totalClaims} total spectacles claims
              </div>
            </button>

            <button
              type="button"
              disabled={!canReports || !onNavigate}
              onClick={() => canReports && handleGo('reports')}
              className={`text-left rounded-xl border px-3.5 py-3 transition-colors disabled:cursor-default ${
                overdueCount > 0
                  ? 'border-orange-300 bg-orange-50 hover:bg-orange-100/70'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="text-[11px] font-semibold text-orange-900 leading-snug">
                {bi('Overdue (> 30 Days)', 'ವಿಳಂಬ (> 30 ದಿನಗಳು)')}
              </div>
              <div className="mt-1 text-base sm:text-lg font-bold font-mono tabular-nums text-slate-900">
                {overdueCount}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-600">
                Open bills older than 30 days
              </div>
            </button>
          </div>
        );
      })()}

      {/* Objection / Returned Bills Alert Banner */}
      {objectedClaims.length > 0 && (
        <button
          type="button"
          onClick={() => handleGo(canIntake ? 'intake' : 'casework')}
          className="w-full text-left bg-rose-50 border border-rose-200 hover:bg-rose-100/70 transition-colors rounded-xl px-3.5 py-3 sm:px-4 flex items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <RotateCcw className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-semibold text-rose-900">
                {bi(
                  `${objectedClaims.length} objected bill${objectedClaims.length === 1 ? '' : 's'} returned to BILL RECEIVE`,
                  `${objectedClaims.length} ಆಕ್ಷೇಪಣೆ ಬಿಲ್‌ಗಳು BILL RECEIVE ಗೆ ಹಿಂತಿರುಗಿಸಲಾಗಿದೆ`
                )}
              </p>
              <p className="text-xs text-rose-700/90 mt-0.5">
                {bi(
                  'Tap to review, correct, and re-send to VERIFIER.',
                  'ಪರಿಶೀಲಿಸಲು ಮತ್ತು ಸರಿಪಡಿಸಲು ಇಲ್ಲಿ ಟ್ಯಾಪ್ ಮಾಡಿ.'
                )}
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-rose-700 shrink-0" />
        </button>
      )}

      {/* Grievance Cell — ESI Hospital, Mysore Approval Alert Banner */}
      {grievanceHospitalInfo.held.length > 0 && (
        <button
          type="button"
          onClick={() => handleGo(canIntake ? 'intake' : 'casework')}
          className={`w-full text-left border transition-colors rounded-xl px-3.5 py-3 sm:px-4 flex items-center justify-between gap-3 ${
            grievanceHospitalInfo.objected.length > 0
              ? 'bg-amber-50 border-amber-300 hover:bg-amber-100/70'
              : 'bg-sky-50 border-sky-200 hover:bg-sky-100/70'
          }`}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                grievanceHospitalInfo.objected.length > 0 ? 'text-amber-700' : 'text-sky-700'
              }`}
            />
            <div className="min-w-0">
              <p
                className={`text-xs sm:text-sm font-semibold ${
                  grievanceHospitalInfo.objected.length > 0 ? 'text-amber-950' : 'text-sky-950'
                }`}
              >
                {bi(
                  `${grievanceHospitalInfo.held.length} Grievance Cell bill${grievanceHospitalInfo.held.length === 1 ? '' : 's'} held for ESI Hospital, Mysore approval${
                    grievanceHospitalInfo.objected.length > 0
                      ? ` (${grievanceHospitalInfo.objected.length} objection)`
                      : ''
                  }`,
                  `${grievanceHospitalInfo.held.length} ಗ್ರೀವೆನ್ಸ್ ಸೆಲ್ ಬಿಲ್‌ಗಳು ESI ಆಸ್ಪತ್ರೆ, ಮೈಸೂರು ಅನುಮೋದನೆಗಾಗಿ ಬಾಕಿ ಇವೆ${
                    grievanceHospitalInfo.objected.length > 0
                      ? ` (${grievanceHospitalInfo.objected.length} ಆಕ್ಷೇಪಣೆ)`
                      : ''
                  }`
                )}
              </p>
              <p
                className={`text-xs mt-0.5 ${
                  grievanceHospitalInfo.objected.length > 0 ? 'text-amber-800' : 'text-sky-800'
                }`}
              >
                {bi(
                  'Tap to open Bill Receive and update sent/decision dates before sending to VERIFIER.',
                  'ಪರಿಶೀಲಕರಿಗೆ ಕಳುಹಿಸುವ ಮೊದಲು ದಿನಾಂಕ ಮತ್ತು ಸ್ಥಿತಿ ನವೀಕರಿಸಲು ಇಲ್ಲಿ ಟ್ಯಾಪ್ ಮಾಡಿ.'
                )}
              </p>
            </div>
          </div>
          <ArrowRight
            className={`w-4 h-4 shrink-0 ${
              grievanceHospitalInfo.objected.length > 0 ? 'text-amber-700' : 'text-sky-700'
            }`}
          />
        </button>
      )}

      {/* 2x2 Rounded KPI Strip (4-col on desktop) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <button
          type="button"
          disabled={!totalCardTarget || !onNavigate}
          onClick={() => totalCardTarget && handleGo(totalCardTarget)}
          className="text-left bg-white border border-slate-200 hover:border-teal-300 rounded-xl p-4 sm:p-5 flex flex-col justify-between transition-colors disabled:cursor-default"
        >
          <div className="w-full flex items-start justify-between gap-1.5">
            <p className="text-xs font-semibold text-slate-600 leading-snug">
              {bi('Total Bills Received', 'ಒಟ್ಟು ಸ್ವೀಕರಿಸಿದ ಬಿಲ್‌ಗಳು')}
            </p>
            {totalCardTarget && onNavigate && (
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
            )}
          </div>
          <div className="mt-2.5 sm:mt-3">
            <p className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums leading-none">
              {loading && claims.length === 0 ? '—' : kpis.totalCount}
            </p>
            <p className="mt-1.5 text-[11px] text-slate-600 tabular-nums">
              {kpis.utrSettledCount}{' '}
              {bi('UTR settled', 'ಯುಟಿಆರ್ ಇತ್ಯರ್ಥ')}
            </p>
          </div>
        </button>

        <button
          type="button"
          disabled={!awaitingCardTarget || !onNavigate}
          onClick={() => awaitingCardTarget && handleGo(awaitingCardTarget)}
          className={`text-left rounded-xl p-4 sm:p-5 flex flex-col justify-between border transition-colors disabled:cursor-default ${
            readyForVerifierCount >= 10
              ? 'bg-red-50/75 border-red-200 hover:border-red-300'
              : readyForVerifierCount > 0
                ? 'bg-amber-50/75 border-amber-200 hover:border-amber-300'
                : 'bg-white border-slate-200 hover:border-teal-300'
          }`}
        >
          <div className="w-full flex items-start justify-between gap-1.5">
            <p
              className={`text-xs font-semibold leading-snug ${
                readyForVerifierCount >= 10
                  ? 'text-red-800'
                  : readyForVerifierCount > 0
                    ? 'text-amber-900'
                    : 'text-slate-600'
              }`}
            >
              {bi('Awaiting Verification', 'ಪರಿಶೀಲನೆ ಬಾಕಿ')}
            </p>
            {awaitingCardTarget && onNavigate && (
              <ArrowRight
                className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                  readyForVerifierCount >= 10
                    ? 'text-red-400'
                    : readyForVerifierCount > 0
                      ? 'text-amber-400'
                      : 'text-slate-300'
                }`}
              />
            )}
          </div>
          <div className="mt-2 sm:mt-3">
            <p
              className={`text-2xl sm:text-3xl font-bold tabular-nums leading-none ${
                readyForVerifierCount >= 10
                  ? 'text-red-700'
                  : readyForVerifierCount > 0
                    ? 'text-amber-700'
                    : 'text-emerald-700'
              }`}
            >
              {loading && claims.length === 0 ? '—' : readyForVerifierCount}
            </p>
            <p
              className={`mt-1.5 text-[11px] font-medium leading-snug ${
                readyForVerifierCount >= 10
                  ? 'text-red-700'
                  : readyForVerifierCount > 0
                    ? 'text-amber-800'
                    : 'text-emerald-700'
              }`}
            >
              {grievanceHospitalInfo.held.length > 0
                ? bi(
                    `${grievanceHospitalInfo.held.length} at ESI Hospital, Mysore`,
                    `${grievanceHospitalInfo.held.length} ESI ಆಸ್ಪತ್ರೆ ಮೈಸೂರು ಬಾಕಿ`
                  )
                : readyForVerifierCount > 0
                  ? bi('Pending review', 'ಪರಿಶೀಲನೆ ಬೇಕಿದೆ')
                  : bi('Queue clear', 'ಎಲ್ಲಾ ಬಿಲ್‌ಗಳು ಪೂರ್ಣ')}
            </p>
          </div>
        </button>

        <button
          type="button"
          disabled={!annexureCardTarget || !onNavigate}
          onClick={() => annexureCardTarget && handleGo(annexureCardTarget)}
          className="text-left bg-white border border-slate-200 hover:border-teal-300 rounded-xl p-4 sm:p-5 flex flex-col justify-between transition-colors disabled:cursor-default"
        >
          <div className="w-full flex items-start justify-between gap-1.5">
            <p className="text-xs font-semibold text-slate-600 leading-snug">
              {bi('Annexure Ready', 'ಅನುಬಂಧ ಸಿದ್ಧ')}
            </p>
            {annexureCardTarget && onNavigate && (
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
            )}
          </div>
          <div className="mt-2.5 sm:mt-3">
            <p className="text-2xl sm:text-3xl font-bold text-teal-700 tabular-nums leading-none">
              {loading && claims.length === 0 ? '—' : kpis.annexureReadyCount}
            </p>
            <p className="mt-1.5 text-[11px] text-slate-600 tabular-nums leading-snug">
              {kpis.verifiedCount}{' '}
              {bi('verified awaiting annexure', 'ಪರಿಶೀಲನೆ ಮುಗಿದಿದೆ, ಅನುಬಂಧ ಬಾಕಿ')}
            </p>
          </div>
        </button>

        <article className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col justify-between min-w-0">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-semibold text-slate-600 leading-snug">
              {bi('Approved / Claimed', 'ಮಂಜೂರಾದ / ಕ್ಲೈಮ್')}
            </p>
            <span className="text-[11px] font-semibold text-teal-700 tabular-nums shrink-0">
              {kpis.approvalPct}%
            </span>
          </div>
          <div className="mt-2.5 sm:mt-3 min-w-0">
            <p className="text-base sm:text-xl font-bold text-slate-900 tabular-nums leading-tight break-words">
              ₹{formatRs(kpis.totalApproved)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-600 tabular-nums break-words">
              {bi(
                `of ₹${formatRs(kpis.totalClaimed)} claimed`,
                `ಒಟ್ಟು ₹${formatRs(kpis.totalClaimed)} ಕ್ಲೈಮ್`
              )}
            </p>
            <div
              className="mt-2 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden"
              role="progressbar"
              aria-valuenow={Math.round(kpis.approvalPct)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Approved versus claimed amount ratio"
            >
              <div
                className="h-full bg-teal-700 rounded-full transition-all duration-300"
                style={{ width: `${kpis.approvalPct}%` }}
              />
            </div>
          </div>
        </article>
      </div>

      {/* Pipeline Status Bar + Alerts */}
      <section className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              {bi('Bill Status Pipeline', 'ಬಿಲ್ ಹಂತಗಳು ಮತ್ತು ತಾಳೆ')}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {kpis.rejectedCount > 0
                ? bi(
                    'Received → Verified → Annexure Ready → UTR Settled · Rejected',
                    'ಸ್ವೀಕರಿಸಲಾಗಿದೆ → ಪರಿಶೀಲಿಸಲಾಗಿದೆ → ಅನುಬಂಧ ಸಿದ್ಧ → ಯುಟಿಆರ್ ಇತ್ಯರ್ಥ · ತಿರಸ್ಕರಿಸಲಾಗಿದೆ'
                  )
                : bi(
                    'Received → Verified → Annexure Ready → UTR Settled',
                    'ಸ್ವೀಕರಿಸಲಾಗಿದೆ → ಪರಿಶೀಲಿಸಲಾಗಿದೆ → ಅನುಬಂಧ ಸಿದ್ಧ → ಯುಟಿಆರ್ ಇತ್ಯರ್ಥ'
                  )}
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
              hasErrors
                ? 'text-red-700'
                : hasDiscrepancies
                  ? 'text-amber-800'
                  : 'text-emerald-700'
            }`}
          >
            {hasDiscrepancies ? (
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>
              {hasErrors
                ? bi(
                    `${reconciliation.discrepancies.length} check${reconciliation.discrepancies.length === 1 ? '' : 's'} flagged`,
                    `${reconciliation.discrepancies.length} ತಪ್ಪುಗಳಿವೆ — ಪರಿಶೀಲಿಸಿ`
                  )
                : hasDiscrepancies
                  ? bi(
                      `${reconciliation.discrepancies.length} reminder${reconciliation.discrepancies.length === 1 ? '' : 's'}`,
                      `${reconciliation.discrepancies.length} ಮಾಹಿತಿ ಸೂಚನೆಗಳಿವೆ`
                    )
                  : bi('All totals match · 0 issues', 'ಎಲ್ಲಾ ಮೊತ್ತಗಳು ಸರಿಯಾಗಿವೆ · 0 ಸಮಸ್ಯೆಗಳು')}
            </span>
          </span>
        </div>

        {/* Segmented Pipeline Bar */}
        <div
          className="flex h-2.5 w-full rounded-full overflow-hidden bg-slate-100"
          role="img"
          aria-label="Claim pipeline distribution"
        >
          {pipelineStages.map((s) =>
            s.count > 0 ? (
              <div
                key={s.key}
                className={`${s.barClass} transition-all duration-300`}
                style={{ width: `${(s.count / pipelineTotal) * 100}%` }}
                title={`${s.label}: ${s.count}`}
              />
            ) : null
          )}
        </div>

        <div
          className={`grid grid-cols-2 ${
            pipelineStages.length === 5
              ? 'sm:grid-cols-3 lg:grid-cols-5'
              : 'sm:grid-cols-4'
          } gap-2 sm:gap-3 pt-0.5`}
        >
          {pipelineStages.map((s) => (
            <button
              key={s.key}
              type="button"
              disabled={!s.target || !onNavigate}
              onClick={() => s.target && handleGo(s.target)}
              className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg bg-[#F6F7F9] border border-slate-200/70 hover:bg-slate-100 hover:border-slate-300 transition-colors disabled:cursor-default disabled:hover:bg-[#F6F7F9] text-left min-w-0"
            >
              <span className="flex items-center gap-1.5 min-w-0">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${s.barClass}`}
                />
                <span className="text-xs font-medium text-slate-700 leading-tight break-words min-w-0">
                  {biStack(s.labelEn, s.labelKn, 'text-[10.5px] text-slate-500 font-medium leading-tight')}
                </span>
              </span>
              <span className="text-xs font-bold text-slate-900 tabular-nums shrink-0">
                {s.count}
              </span>
            </button>
          ))}
        </div>

        {hasDiscrepancies && (
          <div
            className={`rounded-lg border px-3 py-2.5 space-y-1.5 text-xs ${
              hasErrors
                ? 'bg-red-50/70 border-red-200 text-red-900'
                : 'bg-amber-50/70 border-amber-200 text-amber-900'
            }`}
          >
            {reconciliation.discrepancies.map((d) => {
              const loc = localizeDiscrepancy(d);
              return (
                <p key={d.id} className="leading-snug">
                  <span className="font-semibold">{loc.title}.</span>{' '}
                  <span className="opacity-85">{loc.detail}</span>
                </p>
              );
            })}
          </div>
        )}
      </section>

      {/* ₹10,000 Slab Summary (with Difference & Grand Total) + Bill Type Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5 sm:gap-5">
        <section className="lg:col-span-2 space-y-2.5 sm:space-y-0 sm:bg-white sm:border sm:border-slate-200 sm:rounded-xl sm:overflow-hidden">
          <div className="px-0.5 sm:px-5 sm:py-3.5 sm:border-b sm:border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900">
                {bi('₹10,000 Slab Summary', '₹10,000 ಸ್ಲ್ಯಾಬ್ ಸಾರಾಂಶ')}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {bi(
                  'Bills grouped automatically above and below ₹10,000 with difference and grand total.',
                  'ಕ್ಲೈಮ್ ಮೊತ್ತದ ಆಧಾರದ ಮೇಲೆ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಎರಡು ಗುಂಪುಗಳಾಗಿ ವಿಂಗಡಿಸಲಾಗಿದೆ.'
                )}
              </p>
            </div>
            {loading && (
              <span className="text-xs text-slate-500">
                {bi('Loading...', 'ಲೋಡ್ ಆಗುತ್ತಿದೆ...')}
              </span>
            )}
          </div>

          {/* Mobile (<640px): Stacked Slab Cards + Total Card */}
          <div className="sm:hidden print:hidden grid grid-cols-1 gap-2.5">
            {(
              [
                {
                  index: '01',
                  title: bi('Above ₹10,000', '₹10,000 ಕ್ಕಿಂತ ಹೆಚ್ಚು'),
                  threshold: bi('Claimed > ₹10,000.00', 'ಕ್ಲೈಮ್ > ₹10,000.00'),
                  count: slabs.above10k.count,
                  claimed: slabs.above10k.claimed,
                  approved: slabs.above10k.approved,
                  diff: aboveDiff,
                  pct: slabs.above10k.pct,
                  barColor: 'bg-slate-800',
                },
                {
                  index: '02',
                  title: bi('₹10,000 & Below', '₹10,000 ಮತ್ತು ಕೆಳಗೆ'),
                  threshold: bi('Claimed ≤ ₹10,000.00', 'ಕ್ಲೈಮ್ ≤ ₹10,000.00'),
                  count: slabs.below10k.count,
                  claimed: slabs.below10k.claimed,
                  approved: slabs.below10k.approved,
                  diff: belowDiff,
                  pct: slabs.below10k.pct,
                  barColor: 'bg-teal-700',
                },
              ] as const
            ).map((slab) => (
              <article
                key={slab.index}
                className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 leading-snug">
                      {slab.index}. {slab.title}
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                      {slab.threshold}
                    </p>
                  </div>
                  <span className="px-2.5 py-1 text-[11px] font-semibold bg-slate-100 text-slate-800 rounded-md tabular-nums whitespace-nowrap shrink-0">
                    {slab.count}{' '}
                    {bi(slab.count === 1 ? 'bill' : 'bills', 'ಬಿಲ್')}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100">
                  <div>
                    <p className="text-[11px] text-slate-500 leading-tight">
                      {biStack('Claimed', 'ಕ್ಲೈಮ್', 'text-[10px] text-slate-400 leading-tight')}
                    </p>
                    <p className="mt-0.5 text-xs font-semibold text-slate-900 tabular-nums">
                      ₹{formatRs(slab.claimed)}
                    </p>
                  </div>
                  <div className="text-center">
                    <p className="text-[11px] text-slate-500 leading-tight">
                      {biStack('Approved', 'ಮಂಜೂರು', 'text-[10px] text-slate-400 leading-tight')}
                    </p>
                    <p className="mt-0.5 text-xs font-semibold text-emerald-700 tabular-nums">
                      ₹{formatRs(slab.approved)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] text-slate-500 leading-tight">
                      {biStack('Diff.', 'ವ್ಯತ್ಯಾಸ', 'text-[10px] text-slate-400 leading-tight')}
                    </p>
                    <p className="mt-0.5 text-xs font-semibold text-slate-700 tabular-nums">
                      ₹{formatRs(slab.diff)}
                    </p>
                  </div>
                </div>

                <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full ${slab.barColor} rounded-full transition-all duration-300`}
                    style={{ width: `${slab.pct}%` }}
                  />
                </div>
              </article>
            ))}

            {/* Mobile Grand Total Card */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 flex flex-col gap-1 text-xs">
              <span className="font-bold text-slate-900">
                {bi('Grand Total', 'ಒಟ್ಟು ಮೊತ್ತ')} ({slabTotalCount})
              </span>
              <div className="flex flex-wrap items-center justify-between gap-2 tabular-nums">
                <span className="text-slate-700">
                  {bi('Claimed:', 'ಕ್ಲೈಮ್:')}{' '}
                  <strong className="text-slate-900">
                    ₹{formatRs(slabTotalClaimed)}
                  </strong>
                </span>
                <span className="text-emerald-700">
                  {bi('Approved:', 'ಮಂಜೂರು:')}{' '}
                  <strong>₹{formatRs(slabTotalApproved)}</strong>
                </span>
              </div>
            </div>
          </div>

          {/* Desktop & Print (>=640px): Full Table with Difference & Grand Total */}
          <div className="hidden sm:block print:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2.5 px-4 align-bottom">
                    {biStack('Slab Group', 'ಸ್ಲ್ಯಾಬ್ ವಿಭಾಗ', 'text-[10px] text-slate-500 font-medium leading-tight')}
                  </th>
                  <th className="py-2.5 px-3 text-right align-bottom">
                    {biStack('Bills', 'ಬಿಲ್ ಸಂಖ್ಯೆ', 'text-[10px] text-slate-500 font-medium leading-tight')}
                  </th>
                  <th className="py-2.5 px-3 text-right align-bottom">
                    {biStack('Claimed (₹)', 'ಒಟ್ಟು ಕ್ಲೈಮ್ (₹)', 'text-[10px] text-slate-500 font-medium leading-tight')}
                  </th>
                  <th className="py-2.5 px-3 text-right align-bottom">
                    {biStack('Approved (₹)', 'ಒಟ್ಟು ಮಂಜೂರು (₹)', 'text-[10px] text-slate-500 font-medium leading-tight')}
                  </th>
                  <th className="py-2.5 px-4 text-right align-bottom">
                    {biStack('Difference (₹)', 'ವ್ಯತ್ಯಾಸ (₹)', 'text-[10px] text-slate-500 font-medium leading-tight')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr className="hover:bg-slate-50 transition-colors">
                  <td className="py-3 px-4">
                    <p className="font-semibold text-slate-900">
                      01. {bi('Above ₹10,000', '₹10,000 ಕ್ಕಿಂತ ಹೆಚ್ಚು')}
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {bi('Claimed > ₹10,000.00', 'ಕ್ಲೈಮ್ > ₹10,000.00')}
                    </p>
                  </td>
                  <td className="py-3 px-3 text-right font-semibold text-slate-900 tabular-nums">
                    {slabs.above10k.count}
                  </td>
                  <td className="py-3 px-3 text-right font-medium text-slate-900 tabular-nums">
                    ₹{formatRs(slabs.above10k.claimed)}
                  </td>
                  <td className="py-3 px-3 text-right font-medium text-emerald-700 tabular-nums">
                    ₹{formatRs(slabs.above10k.approved)}
                  </td>
                  <td className="py-3 px-4 text-right font-medium text-slate-600 tabular-nums">
                    ₹{formatRs(aboveDiff)}
                  </td>
                </tr>
                <tr className="hover:bg-slate-50 transition-colors">
                  <td className="py-3 px-4">
                    <p className="font-semibold text-slate-900">
                      02. {bi('₹10,000 & Below', '₹10,000 ಮತ್ತು ಕೆಳಗೆ')}
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {bi('Claimed ≤ ₹10,000.00', 'ಕ್ಲೈಮ್ ≤ ₹10,000.00')}
                    </p>
                  </td>
                  <td className="py-3 px-3 text-right font-semibold text-slate-900 tabular-nums">
                    {slabs.below10k.count}
                  </td>
                  <td className="py-3 px-3 text-right font-medium text-slate-900 tabular-nums">
                    ₹{formatRs(slabs.below10k.claimed)}
                  </td>
                  <td className="py-3 px-3 text-right font-medium text-emerald-700 tabular-nums">
                    ₹{formatRs(slabs.below10k.approved)}
                  </td>
                  <td className="py-3 px-4 text-right font-medium text-slate-600 tabular-nums">
                    ₹{formatRs(belowDiff)}
                  </td>
                </tr>
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-900">
                  <td className="py-2.5 px-4">
                    {bi('Grand Total (01 + 02)', 'ಒಟ್ಟು (01 + 02)')}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums">
                    {slabTotalCount}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums">
                    ₹{formatRs(slabTotalClaimed)}
                  </td>
                  <td className="py-2.5 px-3 text-right text-emerald-800 tabular-nums">
                    ₹{formatRs(slabTotalApproved)}
                  </td>
                  <td className="py-2.5 px-4 text-right text-slate-700 tabular-nums">
                    ₹{formatRs(slabTotalDiff)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        {/* Bill Type Quick Summary */}
        <section className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-5 flex flex-col">
          <div className="pb-2.5 border-b border-slate-100">
            <h2 className="text-sm font-semibold text-slate-900">
              {bi('Bills by Type', 'ಬಿಲ್ ಪ್ರಕಾರ ವಿಂಗಡಣೆ')}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {bi(
                'Count and claimed total by category.',
                'ಪ್ರತಿ ಪ್ರಕಾರದ ಒಟ್ಟು ಬಿಲ್‌ಗಳು ಮತ್ತು ಮೊತ್ತ.'
              )}
            </p>
          </div>

          {billTypeBreakdown.items.length === 0 ? (
            <div className="flex-1 flex items-center justify-center py-6 text-xs text-slate-500">
              {bi('No bills in this period.', 'ಈ ಅವಧಿಯಲ್ಲಿ ಬಿಲ್‌ಗಳಿಲ್ಲ.')}
            </div>
          ) : (
            <div className="mt-3 space-y-3">
              {billTypeBreakdown.items.map((item) => (
                <div key={item.label} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-800 truncate">
                      {item.label}
                    </span>
                    <span className="text-slate-600 tabular-nums whitespace-nowrap shrink-0">
                      <strong className="text-slate-900">{item.count}</strong> · ₹
                      {formatRs(item.claimed)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-teal-700 rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.max(
                          6,
                          (item.count / billTypeBreakdown.maxCount) * 100
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Recent Bills / Needs Attention List */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-3.5 py-3 sm:px-5 sm:py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900">
              {bi('Recent Bills & Action Needed', 'ಇತ್ತೀಚಿನ ಮತ್ತು ಗಮನ ಅಗತ್ಯವಿರುವ ಬಿಲ್‌ಗಳು')}
              {scopedClaims.length > recentActionClaims.length && (
                <span className="ml-2 text-[11px] font-medium text-slate-500 tabular-nums">
                  ({recentActionClaims.length} / {scopedClaims.length})
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {bi(
                'Objected and pending bills are listed first. Tap any row to open.',
                'ಆಕ್ಷೇಪಣೆ ಮತ್ತು ಬಾಕಿ ಬಿಲ್‌ಗಳನ್ನು ಮೊದಲು ತೋರಿಸಲಾಗಿದೆ. ತೆರೆಯಲು ಯಾವುದೇ ಬಿಲ್ ಮೇಲೆ ಟ್ಯಾಪ್ ಮಾಡಿ.'
              )}
            </p>
          </div>
          {canReports && onNavigate && (
            <button
              type="button"
              onClick={() => handleGo('reports')}
              className="text-xs font-semibold text-teal-700 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>{bi('View MIS REPORT', 'MIS ವರದಿ ನೋಡಿ')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {loading && claims.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            {bi('Loading bills...', 'ಬಿಲ್‌ಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ...')}
          </div>
        ) : recentActionClaims.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            {bi(
              'No bills found for the selected date range.',
              'ಈ ದಿನಾಂಕದ ವ್ಯಾಪ್ತಿಯಲ್ಲಿ ಯಾವುದೇ ಬಿಲ್‌ಗಳಿಲ್ಲ.'
            )}
          </div>
        ) : (
          <>
            {/* Mobile Compact Rows */}
            <div className="sm:hidden divide-y divide-slate-100">
              {recentActionClaims.map((c) => {
                const statusText = localizeStatus(c);
                const isHospObj = grievanceHospitalInfo.objectedIds.has(c.id);
                const isHospHeld = grievanceHospitalInfo.heldIds.has(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onSelectClaim(c.id)}
                    className="w-full text-left px-3.5 py-3 hover:bg-slate-50 transition-colors space-y-1"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 uppercase truncate">
                          {c.insuredFullName}
                        </p>
                        <p className="text-[11px] text-slate-500 font-mono">
                          {c.serialNumber} · {c.receivedDate}
                        </p>
                      </div>
                      <span className="text-xs font-bold text-slate-900 tabular-nums whitespace-nowrap shrink-0">
                        ₹{formatRs(c.claimedAmount)}
                      </span>
                    </div>
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`text-[11px] font-medium leading-snug break-words min-w-0 ${
                          c.isObjected
                            ? 'text-rose-700'
                            : isHospObj
                              ? 'text-amber-800'
                              : isHospHeld
                                ? 'text-sky-700'
                                : c.status === 'received'
                                  ? 'text-amber-700'
                                  : 'text-slate-600'
                        }`}
                      >
                        {statusText}
                      </span>
                      <span className="text-[11px] text-slate-400 shrink-0 text-right">
                        {c.billType || 'Medicine'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2.5 px-4 align-bottom">
                      {biStack('S.No', 'ಕ್ರ.ಸಂ', 'text-[10px] text-slate-500 font-medium leading-tight')}
                    </th>
                    <th className="py-2.5 px-3 align-bottom">
                      {biStack('Date', 'ದಿನಾಂಕ', 'text-[10px] text-slate-500 font-medium leading-tight')}
                    </th>
                    <th className="py-2.5 px-3 align-bottom">
                      {biStack('Insured Person', 'ವಿಮಾ ವ್ಯಕ್ತಿ', 'text-[10px] text-slate-500 font-medium leading-tight')}
                    </th>
                    <th className="py-2.5 px-3 align-bottom">
                      {biStack('Bill Type', 'ಪ್ರಕಾರ', 'text-[10px] text-slate-500 font-medium leading-tight')}
                    </th>
                    <th className="py-2.5 px-3 text-right align-bottom">
                      {biStack('Claimed (₹)', 'ಕ್ಲೈಮ್ (₹)', 'text-[10px] text-slate-500 font-medium leading-tight')}
                    </th>
                    <th className="py-2.5 px-4 align-bottom">
                      {biStack('Status', 'ಸ್ಥಿತಿ', 'text-[10px] text-slate-500 font-medium leading-tight')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentActionClaims.map((c) => {
                    const statusText = localizeStatus(c);
                    const isHospObj = grievanceHospitalInfo.objectedIds.has(c.id);
                    const isHospHeld = grievanceHospitalInfo.heldIds.has(c.id);
                    return (
                      <tr
                        key={c.id}
                        onClick={() => onSelectClaim(c.id)}
                        className="cursor-pointer hover:bg-slate-50 transition-colors"
                      >
                        <td className="py-2.5 px-4 font-mono font-semibold text-teal-700 whitespace-nowrap">
                          {c.serialNumber}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">
                          {c.receivedDate}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-900 uppercase">
                          {c.insuredFullName}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                          {c.billType || 'Medicine'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          ₹{formatRs(c.claimedAmount)}
                        </td>
                        <td
                          className={`py-2.5 px-4 font-medium leading-snug ${
                            c.isObjected
                              ? 'text-rose-700'
                              : isHospObj
                                ? 'text-amber-800'
                                : isHospHeld
                                  ? 'text-sky-700'
                                  : c.status === 'received'
                                    ? 'text-amber-700'
                                    : 'text-slate-600'
                          }`}
                        >
                          {statusText}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
};
