import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileCheck2,
  Search,
  Send,
  X,
  Zap,
} from 'lucide-react';
import { useConfirm } from '../contexts/ConfirmContext';
import { useNudi } from '../contexts/NudiContext';
import { formatFriendlyError } from '../lib/firebase';
import {
  raiseBillObjections,
  sendClaimsToDcBill,
  sendClaimsToStatement,
} from '../services/claimsService';
import {
  formatIsoTimestampDdMmYyyy,
  formatRs,
  getClaimDisplayStatus,
  isClaimSentForPayment,
  parseGrievanceFormJson,
  ReimbursementClaim,
  StaffPublic,
} from '../types/claims';
import {
  computeHospitalDays,
  formatIsoDdMmYyyy,
  parseMsSanction,
} from '../utils/msSanction';
import { BillObjectionModal } from './BillObjectionModal';
import { MsSanctionModal } from './MsSanctionModal';

export type DcSlabMode = 'below_10000' | 'above_10000';
type VerifyFilter = 'all' | 'below_10000' | 'above_10000';

interface PharmacyOfficerDashboardProps {
  claims: ReimbursementClaim[];
  loading: boolean;
  actor: StaffPublic;
  onSelectClaim: (claimId: string) => void;
  onCaseMutated: () => void;
  onForwardedToDcBill?: (
    slab: DcSlabMode | undefined,
    forwardedIds?: string[]
  ) => void;
  onSentToStatement?: (slab: DcSlabMode) => void;
  optimisticVerifyIds?: Set<string>;
  optimisticForwardedIds?: Set<string>;
  optimisticObjectedIds?: Set<string>;
  onObjectedClaims?: (ids: string[]) => void;
  savedDcBillClaimIds?: Set<string>;
}

function isAbove10kClaim(c: ReimbursementClaim): boolean {
  const claimed = Number(c.claimedAmount) || 0;
  const approved = Number(c.approvedAmount) || 0;
  return claimed > 10000 || approved > 10000;
}

function renderGrievanceHospBadge(
  c: ReimbursementClaim,
  compact = false
): React.ReactNode {
  if (c.billType !== 'Grievance Cell Bill') return null;
  const gf = parseGrievanceFormJson(c.grievanceFormJson);
  if (!gf || gf.hospitalApprovalStatus !== 'approved') return null;
  const dt = (gf.hospitalApprovalDate || '').trim();
  return (
    <span
      className={`inline-block font-semibold rounded bg-sky-50 text-sky-900 border border-sky-300 ${
        compact
          ? 'mt-0.5 px-1.5 py-0.5 text-[9.5px]'
          : 'px-1.5 py-0.5 text-[10px]'
      }`}
      title="Grievance Cell Bill approved by ESI Hospital, Mysore"
    >
      Gr. Hosp OK{dt ? ` · ${dt}` : ''}
    </span>
  );
}

export const PharmacyOfficerDashboard: React.FC<
  PharmacyOfficerDashboardProps
> = ({
  claims,
  loading,
  actor,
  onSelectClaim,
  onCaseMutated,
  onForwardedToDcBill,
  onSentToStatement,
  optimisticVerifyIds,
  optimisticForwardedIds,
  optimisticObjectedIds,
  onObjectedClaims,
  savedDcBillClaimIds,
}) => {
  const confirmAction = useConfirm();
  const { bi } = useNudi();
  const [showPendingList, setShowPendingList] = useState(false);
  const [verifyFilter, setVerifyFilter] = useState<VerifyFilter>('all');
  const [verifySearchQuery, setVerifySearchQuery] = useState<string>('');
  const [selectedVerifyIds, setSelectedVerifyIds] = useState<Set<string>>(
    new Set()
  );
  const [justForwardedToDcIds, setJustForwardedToDcIds] = useState<Set<string>>(
    new Set()
  );
  const [forwarding, setForwarding] = useState(false);
  const [forwardNotice, setForwardNotice] = useState<string | null>(null);
  const [forwardError, setForwardError] = useState<string | null>(null);

  const [stmtFilter, setStmtFilter] = useState<VerifyFilter>('all');
  const [selectedStmtIds, setSelectedStmtIds] = useState<Set<string>>(
    new Set()
  );
  const [justSentToStmtIds, setJustSentToStmtIds] = useState<Set<string>>(
    new Set()
  );
  const [sendingToStmt, setSendingToStmt] = useState(false);
  const [stmtNotice, setStmtNotice] = useState<string | null>(null);
  const [stmtError, setStmtError] = useState<string | null>(null);
  const [objectionTargetClaims, setObjectionTargetClaims] = useState<
    ReimbursementClaim[]
  >([]);
  const [submittingObjection, setSubmittingObjection] = useState(false);
  const [objectionError, setObjectionError] = useState<string | null>(null);
  const [msSanctionClaim, setMsSanctionClaim] =
    useState<ReimbursementClaim | null>(null);

  const stats = useMemo(() => {
    const awaitingClaims: ReimbursementClaim[] = [];
    const verifyAll: ReimbursementClaim[] = [];
    const verifyBelow: ReimbursementClaim[] = [];
    const verifyAbove: ReimbursementClaim[] = [];
    const stmtAll: ReimbursementClaim[] = [];
    const stmtBelow: ReimbursementClaim[] = [];
    const stmtAbove: ReimbursementClaim[] = [];
    let certifiedCount = 0;
    let awaitingAbove10k = 0;
    let awaitingClaimedSum = 0;

    for (const c of claims) {
      if (c.isObjected || optimisticObjectedIds?.has(c.id)) {
        continue;
      }
      const isAlreadyForwardedToPayment =
        Boolean(c.forwardedToPayment) ||
        Boolean(optimisticForwardedIds?.has(c.id)) ||
        Boolean(savedDcBillClaimIds?.has(c.id));
      const isSent = isClaimSentForPayment(
        c,
        savedDcBillClaimIds,
        optimisticForwardedIds
      );
      const isAwaiting =
        !isSent && (c.status === 'received' || c.status === 'under_review');
      if (isAwaiting) {
        awaitingClaims.push(c);
        awaitingClaimedSum += c.claimedAmount || 0;
        if (isAbove10kClaim(c)) {
          awaitingAbove10k += 1;
        }
      } else if (isSent && c.status !== 'rejected') {
        certifiedCount += 1;
      }

      const inVerify =
        (Boolean(c.sentToVerify) || Boolean(optimisticVerifyIds?.has(c.id))) &&
        !c.sentToDcBill &&
        !justForwardedToDcIds.has(c.id) &&
        !isAlreadyForwardedToPayment &&
        c.status !== 'rejected' &&
        c.status !== 'settled';

      if (inVerify) {
        verifyAll.push(c);
        if (isAbove10kClaim(c)) {
          verifyAbove.push(c);
        } else {
          verifyBelow.push(c);
        }
      }

      const inStmtQueue =
        (Boolean(c.sentToDcBill) || justForwardedToDcIds.has(c.id)) &&
        !c.sentToStatement &&
        !justSentToStmtIds.has(c.id) &&
        !isAlreadyForwardedToPayment &&
        c.status !== 'rejected' &&
        c.status !== 'settled';

      if (inStmtQueue) {
        stmtAll.push(c);
        if (isAbove10kClaim(c)) {
          stmtAbove.push(c);
        } else {
          stmtBelow.push(c);
        }
      }
    }

    const sortBySerial = (list: ReimbursementClaim[]) =>
      list.sort((a, b) => {
        const fyA = String(a.financialYear || '');
        const fyB = String(b.financialYear || '');
        if (fyA !== fyB) return fyA.localeCompare(fyB);
        return (a.serialSeq || 0) - (b.serialSeq || 0);
      });

    sortBySerial(verifyAll);
    sortBySerial(verifyBelow);
    sortBySerial(verifyAbove);
    sortBySerial(stmtAll);
    sortBySerial(stmtBelow);
    sortBySerial(stmtAbove);

    return {
      awaitingClaims,
      awaitingCount: awaitingClaims.length,
      certifiedCount,
      awaitingAbove10k,
      awaitingClaimedSum,
      verifyAll,
      verifyBelow,
      verifyAbove,
      stmtAll,
      stmtBelow,
      stmtAbove,
    };
  }, [
    claims,
    justForwardedToDcIds,
    justSentToStmtIds,
    optimisticVerifyIds,
    optimisticForwardedIds,
    optimisticObjectedIds,
    savedDcBillClaimIds,
  ]);

  const activeVerifyList =
    verifyFilter === 'above_10000'
      ? stats.verifyAbove
      : verifyFilter === 'below_10000'
        ? stats.verifyBelow
        : stats.verifyAll;

  const filteredVerifyList = useMemo(() => {
    const q = verifySearchQuery.trim().toLowerCase();
    if (!q) return activeVerifyList;
    return activeVerifyList.filter((c) => {
      const haystack = [
        c.serialNumber,
        c.insuredNumber,
        c.insuredFullName,
        c.patientRelation,
        c.mobileNumber,
        c.billType,
        c.receivedDate,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [activeVerifyList, verifySearchQuery]);

  const visibleSelectedVerify = useMemo(
    () => filteredVerifyList.filter((c) => selectedVerifyIds.has(c.id)),
    [filteredVerifyList, selectedVerifyIds]
  );

  const selectedVerifyTotal = useMemo(
    () =>
      visibleSelectedVerify.reduce(
        (sum, c) => sum + (Number(c.claimedAmount) || 0),
        0
      ),
    [visibleSelectedVerify]
  );

  const allVerifySelected =
    filteredVerifyList.length > 0 &&
    visibleSelectedVerify.length === filteredVerifyList.length;

  const hasBelow10kInFilteredVerify = useMemo(
    () => filteredVerifyList.some((c) => !isAbove10kClaim(c)),
    [filteredVerifyList]
  );

  const handleSelectVerifyBatchUpTo10k = () => {
    const candidates = filteredVerifyList
      .filter((c) => !isAbove10kClaim(c))
      .slice()
      .sort((a, b) => {
        const fyA = String(a?.financialYear || '');
        const fyB = String(b?.financialYear || '');
        if (fyA !== fyB) return fyA.localeCompare(fyB);
        return (a.serialSeq || 0) - (b.serialSeq || 0);
      });
    const picked = new Set<string>();
    let total = 0;
    for (const c of candidates) {
      const amt = Number(c.claimedAmount) || 0;
      if (picked.size > 0 && total + amt > 10000) break;
      if (amt <= 10000) {
        picked.add(c.id);
        total += amt;
      }
    }
    if (picked.size > 0) {
      setSelectedVerifyIds(picked);
    }
  };

  const toggleVerifyRow = (id: string) => {
    setSelectedVerifyIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllVerify = () => {
    if (allVerifySelected) {
      setSelectedVerifyIds(new Set());
    } else {
      setSelectedVerifyIds(new Set(filteredVerifyList.map((c) => c.id)));
    }
  };

  const handleForwardToDcBill = async () => {
    if (visibleSelectedVerify.length === 0 || forwarding) return;
    const ok = await confirmAction({
      tone: 'forward',
      title: 'Forward Verified Bills to Scrutiny Statement?',
      message:
        'Confirm forwarding the selected verified bills to the Pharmacist Scrutiny Statement queue and recording the date in MIS REPORT.',
      details: [
        { label: 'Bills Count', value: String(visibleSelectedVerify.length) },
        {
          label: 'Total Claim',
          value: `₹${formatRs(selectedVerifyTotal)}`,
        },
      ],
      confirmLabel: 'Forward to Scrutiny Statement',
    });
    if (!ok) return;
    setForwardError(null);
    setForwardNotice(null);
    setForwarding(true);
    const toForward = [...visibleSelectedVerify];
    const hasAbove = toForward.some(isAbove10kClaim);
    const hasBelow = toForward.some((c) => !isAbove10kClaim(c));
    try {
      const { count, sentAtIso } = await sendClaimsToDcBill({
        claims: toForward,
        actor,
      });
      const dateLabel = formatIsoTimestampDdMmYyyy(sentAtIso);
      setJustForwardedToDcIds((prev) => {
        const next = new Set(prev);
        for (const c of toForward) next.add(c.id);
        return next;
      });
      setSelectedVerifyIds(new Set());
      setForwardNotice(
        `Forwarded ${count} verified bill${count === 1 ? '' : 's'} to Pharmacist Scrutiny Statement on ${dateLabel}. Recorded in MIS REPORT.`
      );
      onCaseMutated();
      const forwardedIds = toForward.map((c) => c.id);
      if (hasAbove && !hasBelow) {
        onForwardedToDcBill?.('above_10000', forwardedIds);
      } else if (hasBelow && !hasAbove) {
        onForwardedToDcBill?.('below_10000', forwardedIds);
      } else {
        onForwardedToDcBill?.(undefined, forwardedIds);
      }
    } catch (err) {
      setForwardError(
        formatFriendlyError(
          err,
          'Unable to forward selected bills to Pharmacist Scrutiny Statement.'
        )
      );
    } finally {
      setForwarding(false);
    }
  };

  const activeStmtList =
    stmtFilter === 'above_10000'
      ? stats.stmtAbove
      : stmtFilter === 'below_10000'
        ? stats.stmtBelow
        : stats.stmtAll;

  const visibleSelectedStmt = useMemo(
    () => activeStmtList.filter((c) => selectedStmtIds.has(c.id)),
    [activeStmtList, selectedStmtIds]
  );

  const selectedStmtTotal = useMemo(
    () =>
      visibleSelectedStmt.reduce(
        (sum, c) => sum + (Number(c.claimedAmount) || 0),
        0
      ),
    [visibleSelectedStmt]
  );

  const allStmtSelected =
    activeStmtList.length > 0 &&
    visibleSelectedStmt.length === activeStmtList.length;

  const toggleStmtRow = (id: string) => {
    setSelectedStmtIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllStmt = () => {
    if (allStmtSelected) {
      setSelectedStmtIds(new Set());
    } else {
      setSelectedStmtIds(new Set(activeStmtList.map((c) => c.id)));
    }
  };

  const handleSendToStatement = async () => {
    if (visibleSelectedStmt.length === 0 || sendingToStmt) return;
    const ok = await confirmAction({
      tone: 'forward',
      title: 'Send Bills to Pharmacist Scrutiny Statement?',
      message:
        'Confirm sending the selected bills to the Pharmacist Scrutiny Statement section and recording the date in MIS REPORT.',
      details: [
        { label: 'Bills Count', value: String(visibleSelectedStmt.length) },
        {
          label: 'Total Claim',
          value: `₹${formatRs(selectedStmtTotal)}`,
        },
      ],
      confirmLabel: 'Send to Scrutiny Statement',
    });
    if (!ok) return;
    setStmtError(null);
    setStmtNotice(null);
    setSendingToStmt(true);
    const toSend = [...visibleSelectedStmt];
    const hasAbove = toSend.some(isAbove10kClaim);
    const hasBelow = toSend.some((c) => !isAbove10kClaim(c));
    try {
      const { count, sentAtIso } = await sendClaimsToStatement({
        claims: toSend,
        actor,
      });
      const dateLabel = formatIsoTimestampDdMmYyyy(sentAtIso);
      setJustSentToStmtIds((prev) => {
        const next = new Set(prev);
        for (const c of toSend) next.add(c.id);
        return next;
      });
      setSelectedStmtIds(new Set());
      setStmtNotice(
        `Sent ${count} bill${count === 1 ? '' : 's'} to Pharmacist Scrutiny Statement section on ${dateLabel}. Recorded in MIS REPORT.`
      );
      onCaseMutated();
      if (hasAbove && !hasBelow) {
        onSentToStatement?.('above_10000');
      } else if (hasBelow && !hasAbove) {
        onSentToStatement?.('below_10000');
      }
    } catch (err) {
      setStmtError(
        formatFriendlyError(
          err,
          'Unable to send selected bills to Pharmacist Scrutiny Statement section.'
        )
      );
    } finally {
      setSendingToStmt(false);
    }
  };

  const handleConfirmObjection = async (reason: string) => {
    if (objectionTargetClaims.length === 0 || submittingObjection) return;
    setSubmittingObjection(true);
    setObjectionError(null);
    const targets = [...objectionTargetClaims];
    try {
      const { count, raisedAtIso } = await raiseBillObjections({
        claims: targets,
        reason,
        actor,
      });
      const targetIds = targets.map((c) => c.id);
      const dateLabel = formatIsoTimestampDdMmYyyy(raisedAtIso);
      onObjectedClaims?.(targetIds);
      setSelectedVerifyIds((prev) => {
        const next = new Set(prev);
        for (const id of targetIds) next.delete(id);
        return next;
      });
      setSelectedStmtIds((prev) => {
        const next = new Set(prev);
        for (const id of targetIds) next.delete(id);
        return next;
      });
      setObjectionTargetClaims([]);
      setForwardNotice(
        `Raised objection on ${count} bill${count === 1 ? '' : 's'} on ${dateLabel}. Returned to BILL RECEIVE → Objection Bills.`
      );
      onCaseMutated();
    } catch (err) {
      setObjectionError(
        formatFriendlyError(err, 'Unable to raise bill objection.')
      );
    } finally {
      setSubmittingObjection(false);
    }
  };

  return (
    <section
      aria-label="VERIFIER Dashboard"
      className="no-print bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      <div className="px-3.5 py-2.5 sm:px-5 sm:py-3 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-xs sm:text-sm font-semibold text-slate-900">
            {bi('VERIFIER Dashboard', 'ಪರಿಶೀಲಕ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್')}
          </h2>
          <p className="text-[11px] text-slate-500">
            {bi(
              'Verify bills in Verify Queue, forward to Pharmacist Scrutiny Statement, then prepare the DC Bill below.',
              'ಪರಿಶೀಲನಾ ಸಾಲಿನಲ್ಲಿ ಬಿಲ್ ಪರಿಶೀಲಿಸಿ, ಫಾರ್ಮಸಿಸ್ಟ್ ಪರಿಶೀಲನಾ ಪಟ್ಟಿಗೆ ಕಳುಹಿಸಿ, ನಂತರ ಕೆಳಗಿನ DC ಬಿಲ್ ಸಿದ್ಧಪಡಿಸಿ.'
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowPendingList((prev) => !prev)}
          className="px-2.5 py-1 text-[11px] font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 inline-flex items-center gap-1 whitespace-nowrap"
        >
          <FileCheck2 className="w-3.5 h-3.5" />
          <span>
            {showPendingList
              ? bi('Hide Pending List', 'ಬಾಕಿ ಪಟ್ಟಿ ಮರೆಮಾಡಿ')
              : `${bi('Pending Bills', 'ಬಾಕಿ ಬಿಲ್‌ಗಳು')} (${stats.awaitingCount})`}
          </span>
          {showPendingList ? (
            <ChevronUp className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" />
          )}
        </button>
      </div>

      {/* KPI Strip featuring Awaiting Pharmacist & Verify Queue count */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y divide-x lg:divide-y-0 lg:divide-x divide-slate-200">
        <button
          type="button"
          onClick={() => setShowPendingList((prev) => !prev)}
          className="p-3.5 sm:p-5 text-left hover:bg-amber-50/50 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-600"
        >
          <p className="text-[11px] sm:text-xs text-slate-500">
            {bi('Awaiting VERIFIER', 'ಪರಿಶೀಲನೆಗೆ ಬಾಕಿ')}
          </p>
          <p className="mt-1 sm:mt-1.5 text-2xl sm:text-3xl font-bold font-mono text-amber-700 leading-none">
            {loading ? '—' : stats.awaitingCount}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500">
            {bi('Pending scrutiny statement', 'ಪರಿಶೀಲನಾ ಪಟ್ಟಿ ಬಾಕಿ')}
          </p>
        </button>

        <div className="p-3.5 sm:p-5">
          <p className="text-[11px] sm:text-xs text-slate-500">
            {bi('In Verify Queue', 'ಪರಿಶೀಲನಾ ಸಾಲಿನಲ್ಲಿ')}
          </p>
          <p className="mt-1 sm:mt-1.5 text-2xl sm:text-3xl font-bold font-mono text-slate-900 leading-none">
            {loading ? '—' : stats.verifyAll.length}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500">
            {bi('Ready for scrutiny statement', 'ಪರಿಶೀಲನಾ ಪಟ್ಟಿಗೆ ಸಿದ್ಧ')}
          </p>
        </div>

        <div className="p-3.5 sm:p-5">
          <p className="text-[11px] sm:text-xs text-slate-500">
            {bi('Pharmacist Scrutiny Statement', 'ಫಾರ್ಮಸಿಸ್ಟ್ ಪರಿಶೀಲನಾ ಪಟ್ಟಿ')}
          </p>
          <p className="mt-1 sm:mt-1.5 text-2xl sm:text-3xl font-bold font-mono text-teal-700 leading-none">
            {loading ? '—' : stats.stmtAll.length}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500">
            {bi('Ready to send to scrutiny statement', 'ಪರಿಶೀಲನಾ ಪಟ್ಟಿಗೆ ಕಳುಹಿಸಲು ಸಿದ್ಧ')}
          </p>
        </div>

        <div className="p-3.5 sm:p-5">
          <p className="text-[11px] sm:text-xs text-slate-500">
            {bi('Pending Claim Total', 'ಬಾಕಿ ಕ್ಲೈಮ್ ಮೊತ್ತ')}
          </p>
          <p className="mt-1 sm:mt-1.5 text-base sm:text-lg font-bold font-mono text-slate-900 leading-tight">
            {loading ? '—' : `₹${formatRs(stats.awaitingClaimedSum)}`}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500">
            {stats.awaitingAbove10k} {bi('above ₹10,000', '₹10,000 ಮೇಲ್ಪಟ್ಟವು')}
          </p>
        </div>
      </div>

      {/* Expandable Pending Statement Bills List */}
      {showPendingList && (
        <div className="border-t border-slate-200">
          {loading ? (
            <div className="p-6 text-center text-xs text-slate-500">
              Loading pending bills...
            </div>
          ) : stats.awaitingClaims.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No bills are currently awaiting VERIFIER statement.
            </div>
          ) : (
            <div className="overflow-x-auto max-h-64 overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                  <tr>
                    <th className="py-2 px-3">S.No</th>
                    <th className="py-2 px-3">Date</th>
                    <th className="py-2 px-3">Insured Person (IP)</th>
                    <th className="py-2 px-3">IP Number</th>
                    <th className="py-2 px-3">Bill Type</th>
                    <th className="py-2 px-3 text-right">Claim (₹)</th>
                    <th className="py-2 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stats.awaitingClaims.map((c) => (
                    <tr
                      key={`po-dash-${c.id}`}
                      onClick={() => onSelectClaim(c.id)}
                      className="cursor-pointer hover:bg-amber-50/40 transition-colors"
                    >
                      <td className="py-2 px-3 font-mono font-bold text-teal-800 whitespace-nowrap">
                        {c.serialNumber}
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-700 whitespace-nowrap">
                        {c.receivedDate}
                      </td>
                      <td className="py-2 px-3 font-medium text-slate-900">
                        {c.insuredFullName}
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-800 whitespace-nowrap">
                        {c.insuredNumber}
                      </td>
                      <td className="py-2 px-3 text-slate-700 whitespace-nowrap">
                        {c.billType || 'Medicine'}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {formatRs(c.claimedAmount)}
                      </td>
                      <td className="py-2 px-3 text-amber-700 font-medium whitespace-nowrap">
                        <div>{getClaimDisplayStatus(c, savedDcBillClaimIds)}</div>
                        {renderGrievanceHospBadge(c, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Separate Verify Queue List with Selection & Forward to DC Bill */}
      <div id="verifier-verify-queue-section" className="border-t border-slate-200">
        <div className="px-3.5 py-2.5 sm:px-5 sm:py-3 bg-teal-50/50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-semibold text-slate-900">
              {bi('Verify Queue', 'ಪರಿಶೀಲನಾ ಸಾಲು')} ({stats.verifyAll.length})
            </h3>
            <p className="text-[11px] text-slate-600">
              {bi(
                'Select verified bills to show the Forward to Scrutiny Statement button. Forwarded bills move out of this queue and record their date in MIS REPORT.',
                'ಪರಿಶೀಲಿಸಿದ ಬಿಲ್‌ಗಳನ್ನು ಆಯ್ಕೆ ಮಾಡಿ ಫಾರ್ಮಸಿಸ್ಟ್ ಪರಿಶೀಲನಾ ಪಟ್ಟಿಗೆ ಕಳುಹಿಸಿ. ಕಳುಹಿಸಿದ ಬಿಲ್‌ಗಳ ದಿನಾಂಕ MIS ವರದಿಯಲ್ಲಿ ದಾಖಲಾಗುತ್ತದೆ.'
              )}
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Verify Queue slab filter"
            className="inline-flex items-center p-0.5 bg-white border border-slate-200 rounded-lg shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={verifyFilter === 'all'}
              onClick={() => {
                setVerifyFilter('all');
                setSelectedVerifyIds(new Set());
              }}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap transition-colors ${
                verifyFilter === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              {bi('All', 'ಎಲ್ಲಾ')} ({stats.verifyAll.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={verifyFilter === 'below_10000'}
              onClick={() => {
                setVerifyFilter('below_10000');
                setSelectedVerifyIds(new Set());
              }}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap transition-colors ${
                verifyFilter === 'below_10000'
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              ≤ ₹10,000 ({stats.verifyBelow.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={verifyFilter === 'above_10000'}
              onClick={() => {
                setVerifyFilter('above_10000');
                setSelectedVerifyIds(new Set());
              }}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap transition-colors ${
                verifyFilter === 'above_10000'
                  ? 'bg-amber-700 text-white'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              &gt; ₹10,000 ({stats.verifyAbove.length})
            </button>
          </div>
        </div>

        {/* Quick Search & ≤ ₹10,000 Batch Selection Bar */}
        {activeVerifyList.length > 0 && (
          <div className="px-3.5 py-2 sm:px-5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={verifySearchQuery}
                onChange={(e) => setVerifySearchQuery(e.target.value)}
                placeholder={bi(
                  'Search S.No., IP No., Name...',
                  'ಕ್ರ.ಸಂ., IP ಸಂ., ಹೆಸರು ಹುಡುಕಿ...'
                )}
                aria-label="Search Verify Queue"
                className="w-full h-9 sm:h-8 pl-8 pr-7 text-base sm:text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-teal-600 focus:border-teal-600"
              />
              {verifySearchQuery && (
                <button
                  type="button"
                  onClick={() => setVerifySearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {verifyFilter !== 'above_10000' && hasBelow10kInFilteredVerify && (
              <button
                type="button"
                onClick={handleSelectVerifyBatchUpTo10k}
                className="h-9 sm:h-8 px-2.5 text-[11px] font-semibold text-teal-800 bg-white border border-teal-300 rounded-lg hover:bg-teal-50 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Zap className="w-3.5 h-3.5 shrink-0" />
                <span>{bi('Select Batch ≤ ₹10,000', '₹10,000 ವರೆಗೆ ಆಯ್ಕೆ')}</span>
              </button>
            )}
          </div>
        )}

        {/* Selection Action Bar — shown after selecting 1 or more bills in Verify Queue */}
        {visibleSelectedVerify.length > 0 && (
          <div className="px-3.5 py-2.5 sm:px-5 bg-teal-50 border-b border-teal-200 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-medium text-teal-950">
              <span className="font-bold font-mono">
                {visibleSelectedVerify.length}
              </span>{' '}
              verified bill{visibleSelectedVerify.length === 1 ? '' : 's'}{' '}
              selected · Total:{' '}
              <span className="font-bold font-mono">
                ₹{formatRs(selectedVerifyTotal)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={forwarding}
                onClick={() => setSelectedVerifyIds(new Set())}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60"
              >
                Clear
              </button>
              <button
                type="button"
                disabled={forwarding}
                onClick={() => {
                  setObjectionError(null);
                  setObjectionTargetClaims([...visibleSelectedVerify]);
                }}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-rose-700 rounded-lg hover:bg-rose-800 inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Objection</span>
              </button>
              <button
                type="button"
                disabled={forwarding}
                onClick={() => void handleForwardToDcBill()}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {forwarding ? 'Forwarding...' : 'Forward to Scrutiny Statement'}
                </span>
              </button>
            </div>
          </div>
        )}

        {forwardNotice && (
          <div className="px-3.5 py-2 sm:px-5 bg-emerald-50 border-b border-emerald-200 text-xs text-emerald-900 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              {forwardNotice}
            </span>
            <button
              type="button"
              onClick={() => setForwardNotice(null)}
              className="text-[11px] font-medium text-emerald-800 underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {forwardError && (
          <div className="px-3.5 py-2 sm:px-5 bg-red-50 border-b border-red-200 text-xs text-red-800 font-medium">
            {forwardError}
          </div>
        )}

        {loading ? (
          <div className="p-6 text-center text-xs text-slate-500">
            Loading verify queue...
          </div>
        ) : filteredVerifyList.length === 0 ? (
          <div className="p-5 text-center text-xs text-slate-500">
            {verifySearchQuery.trim() ? (
              'No Verify Queue bills match your search.'
            ) : (
              <>
                No bills in Verify Queue. Select bills in the Incoming list below
                and click <strong>Send to Verify</strong>.
              </>
            )}
          </div>
        ) : (
          <>
          <div className="md:hidden divide-y divide-slate-200 max-h-96 overflow-y-auto">
            {filteredVerifyList.map((c) => {
              const isChecked = selectedVerifyIds.has(c.id);
              const above = isAbove10kClaim(c);
              const sentVerifyDate = c.sentToVerifyAtIso
                ? formatIsoTimestampDdMmYyyy(c.sentToVerifyAtIso)
                : 'Today';
              const ms = above ? parseMsSanction(c) : null;
              return (
                <div
                  key={`verify-mob-${c.id}`}
                  className={`p-3 space-y-2 transition-colors ${
                    isChecked ? 'bg-teal-50/70' : 'bg-white'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      aria-label={`Select verified bill ${c.serialNumber}`}
                      checked={isChecked}
                      onChange={() => toggleVerifyRow(c.id)}
                      className="mt-1 w-4 h-4 rounded border-slate-300 text-teal-700 focus:ring-teal-700 shrink-0"
                    />
                    <div
                      onClick={() => onSelectClaim(c.id)}
                      className="min-w-0 flex-1 cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-teal-800">
                          {c.serialNumber}
                        </span>
                        <span
                          className={`font-mono text-xs font-bold ${
                            above ? 'text-amber-800' : 'text-slate-900'
                          }`}
                        >
                          ₹{formatRs(c.claimedAmount)}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-slate-900 truncate mt-0.5">
                        {c.insuredFullName}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600 mt-0.5">
                        <span className="font-mono">IP {c.insuredNumber}</span>
                        <span>·</span>
                        <span>{c.billType || 'Medicine'}</span>
                        <span>·</span>
                        <span className="font-mono">{sentVerifyDate}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                        <span
                          className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border ${
                            above
                              ? 'bg-amber-50 text-amber-900 border-amber-200'
                              : 'bg-teal-50 text-teal-900 border-teal-200'
                          }`}
                        >
                          {above ? '> ₹10,000' : '≤ ₹10,000'}
                        </span>
                        <span className="text-[11px] text-slate-700">
                          {getClaimDisplayStatus(c, savedDcBillClaimIds)}
                        </span>
                        {renderGrievanceHospBadge(c)}
                        {above && !ms && (
                          <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-slate-100 text-slate-700 border border-slate-300">
                            MS: Not Sent
                          </span>
                        )}
                        {above && ms?.status === 'approved' && (
                          <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-emerald-100 text-emerald-900 border border-emerald-300">
                            MS OK ₹{formatRs(ms.approvedAmount)} · {formatIsoDdMmYyyy(ms.returnDateIso)}
                          </span>
                        )}
                        {above && ms?.status === 'objection' && (
                          <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-rose-100 text-rose-900 border border-rose-300">
                            MS Obj · {formatIsoDdMmYyyy(ms.returnDateIso)}
                          </span>
                        )}
                        {above && ms?.status === 'pending' && (() => {
                          const days = computeHospitalDays(ms.sentDateIso);
                          return (
                            <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-amber-100 text-amber-900 border border-amber-300">
                              MS Pending{days !== null ? ` (${days}d)` : ''}
                            </span>
                          );
                        })()}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2 pl-6">
                    {above && (
                      <button
                        type="button"
                        onClick={() => setMsSanctionClaim(c)}
                        className="px-3 py-1.5 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100 inline-flex items-center gap-1"
                      >
                        <Building2 className="w-3.5 h-3.5" />
                        <span>MS</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setObjectionError(null);
                        setObjectionTargetClaims([c]);
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 inline-flex items-center gap-1"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>Objection</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="hidden md:block overflow-x-auto max-h-72 overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 font-medium z-10">
                <tr>
                  <th className="py-2 px-3 w-9 text-center">
                    <input
                      type="checkbox"
                      aria-label="Select all bills in Verify Queue"
                      checked={allVerifySelected}
                      onChange={toggleSelectAllVerify}
                      className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                    />
                  </th>
                  <th className="py-2 px-3 whitespace-nowrap">S.No / Date</th>
                  <th className="py-2 px-3">Insured Person (IP)</th>
                  <th className="py-2 px-3 whitespace-nowrap">IP Number</th>
                  <th className="py-2 px-3 whitespace-nowrap">Slab</th>
                  <th className="py-2 px-3 whitespace-nowrap">
                    Sent to Verify
                  </th>
                  <th className="py-2 px-3 whitespace-nowrap">Bill Type</th>
                  <th className="py-2 px-3 text-right whitespace-nowrap">
                    Claim (₹)
                  </th>
                  <th className="py-2 px-3 whitespace-nowrap">Status</th>
                  <th className="py-2 px-3 text-right whitespace-nowrap">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredVerifyList.map((c) => {
                  const isChecked = selectedVerifyIds.has(c.id);
                  const above = isAbove10kClaim(c);
                  const sentVerifyDate = c.sentToVerifyAtIso
                    ? formatIsoTimestampDdMmYyyy(c.sentToVerifyAtIso)
                    : 'Today';
                  return (
                    <tr
                      key={`verify-q-${c.id}`}
                      className={`transition-colors ${
                        isChecked
                          ? 'bg-teal-50/70 hover:bg-teal-50'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2 px-3 text-center">
                        <input
                          type="checkbox"
                          aria-label={`Select verified bill ${c.serialNumber}`}
                          checked={isChecked}
                          onChange={() => toggleVerifyRow(c.id)}
                          className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                        />
                      </td>
                      <td
                        onClick={() => onSelectClaim(c.id)}
                        className="py-2 px-3 cursor-pointer whitespace-nowrap"
                      >
                        <div className="font-mono font-bold text-teal-800">
                          {c.serialNumber}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {c.receivedDate}
                        </div>
                      </td>
                      <td
                        onClick={() => onSelectClaim(c.id)}
                        className="py-2 px-3 cursor-pointer"
                      >
                        <div className="font-medium text-slate-900">
                          {c.insuredFullName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {c.patientRelation || 'Self'}
                        </div>
                      </td>
                      <td
                        onClick={() => onSelectClaim(c.id)}
                        className="py-2 px-3 cursor-pointer font-mono text-slate-900 whitespace-nowrap"
                      >
                        {c.insuredNumber}
                      </td>
                      <td
                        onClick={() => onSelectClaim(c.id)}
                        className={`py-2 px-3 cursor-pointer whitespace-nowrap font-semibold text-[11px] ${
                          above ? 'text-amber-800' : 'text-teal-800'
                        }`}
                      >
                        {above ? '> ₹10,000' : '≤ ₹10,000'}
                      </td>
                      <td
                        onClick={() => onSelectClaim(c.id)}
                        className="py-2 px-3 cursor-pointer font-mono text-slate-700 whitespace-nowrap"
                      >
                        {sentVerifyDate}
                      </td>
                      <td
                        onClick={() => onSelectClaim(c.id)}
                        className="py-2 px-3 cursor-pointer text-slate-700 whitespace-nowrap"
                      >
                        {c.billType || 'Medicine'}
                      </td>
                      <td
                        onClick={() => onSelectClaim(c.id)}
                        className={`py-2 px-3 cursor-pointer text-right font-mono font-semibold whitespace-nowrap ${
                          above ? 'text-amber-800' : 'text-slate-900'
                        }`}
                      >
                        {formatRs(c.claimedAmount)}
                      </td>
                      <td
                        onClick={() => onSelectClaim(c.id)}
                        className="py-2 px-3 cursor-pointer text-slate-700 whitespace-nowrap"
                      >
                        <div>{getClaimDisplayStatus(c, savedDcBillClaimIds)}</div>
                        {renderGrievanceHospBadge(c, true)}
                        {above && (() => {
                          const ms = parseMsSanction(c);
                          if (!ms) {
                            return (
                              <span className="mt-0.5 inline-block px-1.5 py-0.5 text-[9.5px] font-semibold rounded bg-slate-100 text-slate-700 border border-slate-300">
                                MS: Not Sent
                              </span>
                            );
                          }
                          if (ms.status === 'approved') {
                            return (
                              <span className="mt-0.5 inline-block px-1.5 py-0.5 text-[9.5px] font-semibold rounded bg-emerald-100 text-emerald-900 border border-emerald-300">
                                MS OK ₹{formatRs(ms.approvedAmount)} · {formatIsoDdMmYyyy(ms.returnDateIso)}
                              </span>
                            );
                          }
                          if (ms.status === 'objection') {
                            return (
                              <span className="mt-0.5 inline-block px-1.5 py-0.5 text-[9.5px] font-semibold rounded bg-rose-100 text-rose-900 border border-rose-300">
                                MS Obj · {formatIsoDdMmYyyy(ms.returnDateIso)}
                              </span>
                            );
                          }
                          const days = computeHospitalDays(ms.sentDateIso);
                          return (
                            <span className="mt-0.5 inline-block px-1.5 py-0.5 text-[9.5px] font-semibold rounded bg-amber-100 text-amber-900 border border-amber-300">
                              MS Pending{days !== null ? ` (${days}d)` : ''}
                            </span>
                          );
                        })()}
                      </td>
                      <td
                        className="py-2 px-3 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          {above && (
                            <button
                              type="button"
                              onClick={() => setMsSanctionClaim(c)}
                              title="Record MS, ESI Hospital, Mysore approval / return / objection date"
                              className="px-2 py-1 text-[11px] font-medium text-amber-900 bg-amber-50 border border-amber-300 rounded hover:bg-amber-100 inline-flex items-center gap-1"
                            >
                              <Building2 className="w-3 h-3" />
                              <span>MS</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setObjectionError(null);
                              setObjectionTargetClaims([c]);
                            }}
                            title="Raise bill objection and return to BILL RECEIVE"
                            className="px-2 py-1 text-[11px] font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded hover:bg-rose-100 inline-flex items-center gap-1"
                          >
                            <AlertTriangle className="w-3 h-3" />
                            <span>Objection</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>

      {/* Separate Pharmacist Scrutiny Statement Queue with Selection & Send to DC Bill Section */}
      <div className="border-t border-slate-200">
        <div className="px-3.5 py-2.5 sm:px-5 sm:py-3 bg-emerald-50/50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-semibold text-slate-900">
              {bi('Pharmacist Scrutiny Statement', 'ಫಾರ್ಮಸಿಸ್ಟ್ ಪರಿಶೀಲನಾ ಪಟ್ಟಿ')} ({stats.stmtAll.length})
            </h3>
            <p className="text-[11px] text-slate-600">
              {bi(
                'Select bills below to send them to the Pharmacist Scrutiny Statement section. Sent bills disappear from this queue and record their date in MIS REPORT.',
                'ಕೆಳಗಿನ ಬಿಲ್‌ಗಳನ್ನು ಆಯ್ಕೆ ಮಾಡಿ ಫಾರ್ಮಸಿಸ್ಟ್ ಪರಿಶೀಲನಾ ಪಟ್ಟಿಗೆ ಕಳುಹಿಸಿ. ದಿನಾಂಕ MIS ವರದಿಯಲ್ಲಿ ದಾಖಲಾಗುತ್ತದೆ.'
              )}
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Pharmacist Scrutiny Statement slab filter"
            className="inline-flex items-center p-0.5 bg-white border border-slate-200 rounded-lg shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={stmtFilter === 'all'}
              onClick={() => {
                setStmtFilter('all');
                setSelectedStmtIds(new Set());
              }}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap transition-colors ${
                stmtFilter === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              {bi('All', 'ಎಲ್ಲಾ')} ({stats.stmtAll.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={stmtFilter === 'below_10000'}
              onClick={() => {
                setStmtFilter('below_10000');
                setSelectedStmtIds(new Set());
              }}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap transition-colors ${
                stmtFilter === 'below_10000'
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              ≤ ₹10,000 ({stats.stmtBelow.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={stmtFilter === 'above_10000'}
              onClick={() => {
                setStmtFilter('above_10000');
                setSelectedStmtIds(new Set());
              }}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap transition-colors ${
                stmtFilter === 'above_10000'
                  ? 'bg-amber-700 text-white'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              &gt; ₹10,000 ({stats.stmtAbove.length})
            </button>
          </div>
        </div>

        {/* Selection Action Bar — shown after selecting 1 or more bills */}
        {visibleSelectedStmt.length > 0 && (
          <div className="px-3.5 py-2.5 sm:px-5 bg-emerald-50 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-medium text-emerald-950">
              <span className="font-bold font-mono">
                {visibleSelectedStmt.length}
              </span>{' '}
              bill{visibleSelectedStmt.length === 1 ? '' : 's'} selected ·
              Total:{' '}
              <span className="font-bold font-mono">
                ₹{formatRs(selectedStmtTotal)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={sendingToStmt}
                onClick={() => setSelectedStmtIds(new Set())}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60"
              >
                Clear
              </button>
              <button
                type="button"
                disabled={sendingToStmt}
                onClick={() => {
                  setObjectionError(null);
                  setObjectionTargetClaims([...visibleSelectedStmt]);
                }}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-rose-700 rounded-lg hover:bg-rose-800 inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Objection</span>
              </button>
              <button
                type="button"
                disabled={sendingToStmt}
                onClick={() => void handleSendToStatement()}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {sendingToStmt
                    ? 'Sending...'
                    : 'Send to Scrutiny Statement'}
                </span>
              </button>
            </div>
          </div>
        )}

        {stmtNotice && (
          <div className="px-3.5 py-2 sm:px-5 bg-emerald-50 border-b border-emerald-200 text-xs text-emerald-900 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              {stmtNotice}
            </span>
            <button
              type="button"
              onClick={() => setStmtNotice(null)}
              className="text-[11px] font-medium text-emerald-800 underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {stmtError && (
          <div className="px-3.5 py-2 sm:px-5 bg-red-50 border-b border-red-200 text-xs text-red-800 font-medium">
            {stmtError}
          </div>
        )}

        {loading ? (
          <div className="p-6 text-center text-xs text-slate-500">
            Loading Pharmacist Scrutiny Statement queue...
          </div>
        ) : activeStmtList.length === 0 ? (
          <div className="p-5 text-center text-xs text-slate-500">
            No bills in Pharmacist Scrutiny Statement queue. Forward verified bills from{' '}
            <strong>Verify Queue</strong> above.
          </div>
        ) : (
          <>
          <div className="md:hidden divide-y divide-slate-200 max-h-96 overflow-y-auto">
            {activeStmtList.map((c) => {
              const isChecked = selectedStmtIds.has(c.id);
              const above = isAbove10kClaim(c);
              const sentDcDate = c.sentToDcBillAtIso
                ? formatIsoTimestampDdMmYyyy(c.sentToDcBillAtIso)
                : 'Today';
              const ms = above ? parseMsSanction(c) : null;
              return (
                <div
                  key={`stmt-mob-${c.id}`}
                  className={`p-3 space-y-2 transition-colors ${
                    isChecked ? 'bg-emerald-50/70' : 'bg-white'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      aria-label={`Select statement bill ${c.serialNumber}`}
                      checked={isChecked}
                      onChange={() => toggleStmtRow(c.id)}
                      className="mt-1 w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700 shrink-0"
                    />
                    <div
                      onClick={() => onSelectClaim(c.id)}
                      className="min-w-0 flex-1 cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-teal-800">
                          {c.serialNumber}
                        </span>
                        <span
                          className={`font-mono text-xs font-bold ${
                            above ? 'text-amber-800' : 'text-slate-900'
                          }`}
                        >
                          ₹{formatRs(c.claimedAmount)}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-slate-900 truncate mt-0.5">
                        {c.insuredFullName}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600 mt-0.5">
                        <span className="font-mono">IP {c.insuredNumber}</span>
                        <span>·</span>
                        <span>{c.billType || 'Medicine'}</span>
                        <span>·</span>
                        <span className="font-mono text-emerald-700">{sentDcDate}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                        <span
                          className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border ${
                            above
                              ? 'bg-amber-50 text-amber-900 border-amber-200'
                              : 'bg-teal-50 text-teal-900 border-teal-200'
                          }`}
                        >
                          {above ? '> ₹10,000' : '≤ ₹10,000'}
                        </span>
                        <span className="text-[11px] text-slate-700">
                          {getClaimDisplayStatus(c, savedDcBillClaimIds)}
                        </span>
                        {renderGrievanceHospBadge(c)}
                        {above && !ms && (
                          <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-slate-100 text-slate-700 border border-slate-300">
                            MS: Not Sent
                          </span>
                        )}
                        {above && ms?.status === 'approved' && (
                          <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-emerald-100 text-emerald-900 border border-emerald-300">
                            MS OK ₹{formatRs(ms.approvedAmount)} · {formatIsoDdMmYyyy(ms.returnDateIso)}
                          </span>
                        )}
                        {above && ms?.status === 'objection' && (
                          <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-rose-100 text-rose-900 border border-rose-300">
                            MS Obj · {formatIsoDdMmYyyy(ms.returnDateIso)}
                          </span>
                        )}
                        {above && ms?.status === 'pending' && (() => {
                          const days = computeHospitalDays(ms.sentDateIso);
                          return (
                            <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-amber-100 text-amber-900 border border-amber-300">
                              MS Pending{days !== null ? ` (${days}d)` : ''}
                            </span>
                          );
                        })()}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2 pl-6">
                    {above && (
                      <button
                        type="button"
                        onClick={() => setMsSanctionClaim(c)}
                        className="px-3 py-1.5 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100 inline-flex items-center gap-1"
                      >
                        <Building2 className="w-3.5 h-3.5" />
                        <span>MS</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setObjectionError(null);
                        setObjectionTargetClaims([c]);
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 inline-flex items-center gap-1"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>Objection</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="hidden md:block overflow-x-auto max-h-72 overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 font-medium z-10">
                <tr>
                  <th className="py-2 px-3 w-9 text-center">
                    <input
                      type="checkbox"
                      aria-label="Select all bills in Pharmacist Scrutiny Statement"
                      checked={allStmtSelected}
                      onChange={toggleSelectAllStmt}
                      className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
                    />
                  </th>
                  <th className="py-2 px-3 whitespace-nowrap">S.No / Date</th>
                  <th className="py-2 px-3">Insured Person (IP)</th>
                  <th className="py-2 px-3 whitespace-nowrap">IP Number</th>
                  <th className="py-2 px-3 whitespace-nowrap">Slab</th>
                  <th className="py-2 px-3 whitespace-nowrap">
                    DC Bill Forwarded
                  </th>
                  <th className="py-2 px-3 whitespace-nowrap">Bill Type</th>
                  <th className="py-2 px-3 text-right whitespace-nowrap">
                    Claim (₹)
                  </th>
                  <th className="py-2 px-3 whitespace-nowrap">Status</th>
                  <th className="py-2 px-3 text-right whitespace-nowrap">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeStmtList.map((c) => {
                  const isChecked = selectedStmtIds.has(c.id);
                  const above = isAbove10kClaim(c);
                  const sentDcDate = c.sentToDcBillAtIso
                    ? formatIsoTimestampDdMmYyyy(c.sentToDcBillAtIso)
                    : 'Today';
                  return (
                    <tr
                      key={`stmt-q-${c.id}`}
                      className={`transition-colors ${
                        isChecked
                          ? 'bg-emerald-50/70 hover:bg-emerald-50'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2 px-3 text-center">
                        <input
                          type="checkbox"
                          aria-label={`Select statement bill ${c.serialNumber}`}
                          checked={isChecked}
                          onChange={() => toggleStmtRow(c.id)}
                          className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
                        />
                      </td>
                      <td
                        onClick={() => onSelectClaim(c.id)}
                        className="py-2 px-3 cursor-pointer whitespace-nowrap"
                      >
                        <div className="font-mono font-bold text-teal-800">
                          {c.serialNumber}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {c.receivedDate}
                        </div>
                      </td>
                      <td
                        onClick={() => onSelectClaim(c.id)}
                        className="py-2 px-3 cursor-pointer"
                      >
                        <div className="font-medium text-slate-900">
                          {c.insuredFullName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {c.patientRelation || 'Self'}
                        </div>
                      </td>
                      <td
                        onClick={() => onSelectClaim(c.id)}
                        className="py-2 px-3 cursor-pointer font-mono text-slate-900 whitespace-nowrap"
                      >
                        {c.insuredNumber}
                      </td>
                      <td
                        onClick={() => onSelectClaim(c.id)}
                        className={`py-2 px-3 cursor-pointer whitespace-nowrap font-semibold text-[11px] ${
                          above ? 'text-amber-800' : 'text-teal-800'
                        }`}
                      >
                        {above ? '> ₹10,000' : '≤ ₹10,000'}
                      </td>
                      <td
                        onClick={() => onSelectClaim(c.id)}
                        className="py-2 px-3 cursor-pointer font-mono text-emerald-700 whitespace-nowrap"
                      >
                        {sentDcDate}
                      </td>
                      <td
                        onClick={() => onSelectClaim(c.id)}
                        className="py-2 px-3 cursor-pointer text-slate-700 whitespace-nowrap"
                      >
                        {c.billType || 'Medicine'}
                      </td>
                      <td
                        onClick={() => onSelectClaim(c.id)}
                        className={`py-2 px-3 cursor-pointer text-right font-mono font-semibold whitespace-nowrap ${
                          above ? 'text-amber-800' : 'text-slate-900'
                        }`}
                      >
                        {formatRs(c.claimedAmount)}
                      </td>
                      <td
                        onClick={() => onSelectClaim(c.id)}
                        className="py-2 px-3 cursor-pointer text-slate-700 whitespace-nowrap"
                      >
                        <div>{getClaimDisplayStatus(c, savedDcBillClaimIds)}</div>
                        {renderGrievanceHospBadge(c, true)}
                        {above && (() => {
                          const ms = parseMsSanction(c);
                          if (!ms) {
                            return (
                              <span className="mt-0.5 inline-block px-1.5 py-0.5 text-[9.5px] font-semibold rounded bg-slate-100 text-slate-700 border border-slate-300">
                                MS: Not Sent
                              </span>
                            );
                          }
                          if (ms.status === 'approved') {
                            return (
                              <span className="mt-0.5 inline-block px-1.5 py-0.5 text-[9.5px] font-semibold rounded bg-emerald-100 text-emerald-900 border border-emerald-300">
                                MS OK ₹{formatRs(ms.approvedAmount)} · {formatIsoDdMmYyyy(ms.returnDateIso)}
                              </span>
                            );
                          }
                          if (ms.status === 'objection') {
                            return (
                              <span className="mt-0.5 inline-block px-1.5 py-0.5 text-[9.5px] font-semibold rounded bg-rose-100 text-rose-900 border border-rose-300">
                                MS Obj · {formatIsoDdMmYyyy(ms.returnDateIso)}
                              </span>
                            );
                          }
                          const days = computeHospitalDays(ms.sentDateIso);
                          return (
                            <span className="mt-0.5 inline-block px-1.5 py-0.5 text-[9.5px] font-semibold rounded bg-amber-100 text-amber-900 border border-amber-300">
                              MS Pending{days !== null ? ` (${days}d)` : ''}
                            </span>
                          );
                        })()}
                      </td>
                      <td
                        className="py-2 px-3 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          {above && (
                            <button
                              type="button"
                              onClick={() => setMsSanctionClaim(c)}
                              title="Record MS, ESI Hospital, Mysore approval / return / objection date"
                              className="px-2 py-1 text-[11px] font-medium text-amber-900 bg-amber-50 border border-amber-300 rounded hover:bg-amber-100 inline-flex items-center gap-1"
                            >
                              <Building2 className="w-3 h-3" />
                              <span>MS</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setObjectionError(null);
                              setObjectionTargetClaims([c]);
                            }}
                            title="Raise bill objection and return to BILL RECEIVE"
                            className="px-2 py-1 text-[11px] font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded hover:bg-rose-100 inline-flex items-center gap-1"
                          >
                            <AlertTriangle className="w-3 h-3" />
                            <span>Objection</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>

      {objectionTargetClaims.length > 0 && (
        <BillObjectionModal
          claims={objectionTargetClaims}
          submitting={submittingObjection}
          error={objectionError}
          onConfirm={(reason) => void handleConfirmObjection(reason)}
          onClose={() => {
            if (!submittingObjection) {
              setObjectionTargetClaims([]);
              setObjectionError(null);
            }
          }}
        />
      )}

      {msSanctionClaim && (
        <MsSanctionModal
          claim={msSanctionClaim}
          actor={actor}
          onSaved={(_json, ms, objected) => {
            setForwardNotice(
              objected
                ? `S.No ${msSanctionClaim.serialNumber}: MS Objection recorded & returned to Objection Bills.`
                : ms.status === 'approved'
                  ? `S.No ${msSanctionClaim.serialNumber}: MS Approved ₹${formatRs(ms.approvedAmount)} on ${formatIsoDdMmYyyy(ms.returnDateIso)}.`
                  : `S.No ${msSanctionClaim.serialNumber}: MS Sanction status updated (${ms.status || 'pending'}).`
            );
            setMsSanctionClaim(null);
            onCaseMutated();
          }}
          onClose={() => setMsSanctionClaim(null)}
        />
      )}
    </section>
  );
};
