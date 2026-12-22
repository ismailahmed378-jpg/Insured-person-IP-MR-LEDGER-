import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FilePlus2,
} from 'lucide-react';
import { useNudi } from '../contexts/NudiContext';
import { useLiveCalendar } from '../hooks/useLiveCalendar';
import { fetchDcBills } from '../services/dcBillService';
import { fetchPaymentPrints } from '../services/paymentPrintService';
import {
  DcBillRecord,
  formatRs,
  IpBankAccount,
  isReviewerRole,
  PaymentPrintRecord,
  ReimbursementClaim,
  StaffPublic,
} from '../types/claims';
import {
  buildNormalizedLedger,
  PIPELINE_STAGE_LABELS,
} from '../utils/ledgerStore';
import { OfficeLetterhead } from './OfficeLetterhead';

interface ClaimsQueueViewProps {
  claims: ReimbursementClaim[];
  bankMap: Record<string, IpBankAccount>;
  loading: boolean;
  actor: StaffPublic;
  refreshTick?: number;
  canCreateBill?: boolean;
  onSelectClaim: (claimId: string) => void;
  onNewBill: () => void;
  onBankUpdated: () => void;
}

export const ClaimsQueueView: React.FC<ClaimsQueueViewProps> = ({
  claims,
  bankMap,
  loading,
  actor,
  refreshTick = 0,
  canCreateBill = true,
  onNewBill,
}) => {
  const { uiLang } = useNudi();
  const { currentFyShort } = useLiveCalendar();
  const isKn = uiLang === 'kn';
  const canViewDcBills = isReviewerRole(actor.role);
  const [dcBills, setDcBills] = useState<DcBillRecord[]>([]);
  const [paymentPrints, setPaymentPrints] = useState<PaymentPrintRecord[]>([]);

  useEffect(() => {
    if (!canViewDcBills) {
      setDcBills([]);
      setPaymentPrints([]);
      return;
    }
    let cancelled = false;
    // Defer reconciliation metadata hydration so the Home dashboard paints immediately from live/cached claims
    const timer = window.setTimeout(() => {
      Promise.all([
        fetchDcBills().catch(() => [] as DcBillRecord[]),
        fetchPaymentPrints().catch(() => [] as PaymentPrintRecord[]),
      ]).then(([bills, prints]) => {
        if (cancelled) return;
        setDcBills(bills);
        setPaymentPrints(prints);
      });
    }, refreshTick > 0 ? 0 : 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [canViewDcBills, refreshTick]);

  // Single Source of Truth for every KPI, pipeline count, slab total, and discrepancy
  const ledger = useMemo(
    () => buildNormalizedLedger(claims, bankMap, dcBills, paymentPrints),
    [claims, bankMap, dcBills, paymentPrints]
  );

  const { kpis, slabs, reconciliation } = ledger;
  const hasPending = kpis.receivedCount > 0;
  const isUrgentPending = kpis.receivedCount >= 10;
  const hasErrors = reconciliation.discrepancies.some(
    (d) => d.severity === 'error'
  );
  const hasDiscrepancies = reconciliation.discrepancies.length > 0;

  const pipelineStages = [
    {
      key: 'received' as const,
      label: PIPELINE_STAGE_LABELS.received,
      count: kpis.receivedCount,
      barClass: 'bg-slate-400',
    },
    {
      key: 'verified' as const,
      label: PIPELINE_STAGE_LABELS.verified,
      count: kpis.verifiedCount,
      barClass: 'bg-sky-600',
    },
    {
      key: 'annexure_ready' as const,
      label: PIPELINE_STAGE_LABELS.annexure_ready,
      count: kpis.annexureReadyCount,
      barClass: 'bg-[#0F3D5E]',
    },
    {
      key: 'utr_settled' as const,
      label: PIPELINE_STAGE_LABELS.utr_settled,
      count: kpis.utrSettledCount,
      barClass: 'bg-emerald-600',
    },
  ];
  const pipelineTotal = Math.max(
    1,
    pipelineStages.reduce((acc, s) => acc + s.count, 0)
  );

  return (
    <div className="max-w-7xl mx-auto space-y-3.5 sm:space-y-5">
      <OfficeLetterhead />

      {/* Section Header */}
      <div className="flex flex-wrap items-end justify-between gap-2.5 sm:gap-4 pt-0.5">
        <div className="min-w-0">
          <h1 className="text-lg sm:text-xl font-bold text-[#0F3D5E] tracking-tight leading-snug">
            {isKn ? 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್' : 'Dashboard'}
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            {isKn
              ? 'ಸ್ವೀಕರಿಸಿದ ಬಿಲ್‌ಗಳು, ಪೈಪ್‌ಲೈನ್ ಸ್ಥಿತಿ ಮತ್ತು ಸ್ವಯಂಚಾಲಿತ ₹10,000 ಸ್ಲ್ಯಾಬ್ ಮೊತ್ತ.'
              : `Single-source ledger summary for FY ${currentFyShort} with exact paise rounding and live pipeline reconciliation.`}
          </p>
        </div>

        {canCreateBill && (
          <button
            type="button"
            onClick={onNewBill}
            className="hidden sm:inline-flex px-4 py-2 text-xs font-semibold text-white bg-[#0F3D5E] rounded-lg hover:bg-[#0B2E47] transition-colors items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span>{isKn ? 'ಹೊಸ ಬಿಲ್ ಸ್ವೀಕರಿಸಿ' : 'Receive New Bill'}</span>
          </button>
        )}
      </div>

      {/* 2x2 Rounded KPI Strip (4-col on desktop) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <article className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-5 flex flex-col justify-between">
          <p className="text-[11px] sm:text-xs font-medium text-slate-500 leading-snug">
            {isKn ? 'ಒಟ್ಟು ಸ್ವೀಕರಿಸಿದ ಬಿಲ್‌ಗಳು' : 'Total Bills Received'}
          </p>
          <div className="mt-2 sm:mt-3">
            <p className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums leading-none">
              {loading && claims.length === 0 ? '—' : kpis.totalCount}
            </p>
            <p className="mt-1.5 text-[11px] text-slate-500 tabular-nums">
              {kpis.utrSettledCount}{' '}
              {isKn ? 'ಯುಟಿಆರ್ ಇತ್ಯರ್ಥ' : 'UTR settled'}
            </p>
          </div>
        </article>

        <article
          className={`rounded-xl p-3.5 sm:p-5 flex flex-col justify-between border transition-colors ${
            isUrgentPending
              ? 'bg-red-50/70 border-red-200'
              : hasPending
                ? 'bg-amber-50/70 border-amber-200'
                : 'bg-white border-slate-200'
          }`}
        >
          <p
            className={`text-[11px] sm:text-xs font-medium leading-snug ${
              isUrgentPending
                ? 'text-red-800'
                : hasPending
                  ? 'text-amber-800'
                  : 'text-slate-500'
            }`}
          >
            {isKn ? 'ಪರಿಶೀಲನೆ ಬಾಕಿ' : 'Awaiting Verification'}
          </p>
          <div className="mt-2 sm:mt-3">
            <p
              className={`text-2xl sm:text-3xl font-bold tabular-nums leading-none ${
                isUrgentPending
                  ? 'text-red-700'
                  : hasPending
                    ? 'text-amber-700'
                    : 'text-emerald-700'
              }`}
            >
              {loading && claims.length === 0 ? '—' : kpis.receivedCount}
            </p>
            <p
              className={`mt-1.5 text-[11px] font-medium ${
                isUrgentPending
                  ? 'text-red-700'
                  : hasPending
                    ? 'text-amber-800'
                    : 'text-emerald-700'
              }`}
            >
              {hasPending
                ? isKn
                  ? 'ಪರಿಶೀಲನೆ ಬೇಕಿದೆ'
                  : 'Pending review'
                : isKn
                  ? 'ಎಲ್ಲಾ ಬಿಲ್‌ಗಳು ಪೂರ್ಣ'
                  : 'Queue clear'}
            </p>
          </div>
        </article>

        <article className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-5 flex flex-col justify-between">
          <p className="text-[11px] sm:text-xs font-medium text-slate-500 leading-snug">
            {isKn ? 'ಅನುಬಂಧ ಸಿದ್ಧ' : 'Annexure Ready'}
          </p>
          <div className="mt-2 sm:mt-3">
            <p className="text-2xl sm:text-3xl font-bold text-[#0F3D5E] tabular-nums leading-none">
              {loading && claims.length === 0 ? '—' : kpis.annexureReadyCount}
            </p>
            <p className="mt-1.5 text-[11px] text-slate-500 tabular-nums">
              {kpis.verifiedCount} {isKn ? 'ಪರಿಶೀಲಿಸಲಾಗಿದೆ' : 'verified next'}
            </p>
          </div>
        </article>

        <article className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-5 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[11px] sm:text-xs font-medium text-slate-500 leading-snug">
              {isKn ? 'ಮಂಜೂರಾದ / ಕ್ಲೈಮ್' : 'Approved / Claimed'}
            </p>
            <span className="text-[11px] font-semibold text-[#0F3D5E] tabular-nums shrink-0">
              {kpis.approvalPct}%
            </span>
          </div>
          <div className="mt-2 sm:mt-2.5">
            <p className="text-base sm:text-xl font-bold text-slate-900 tabular-nums leading-tight break-words">
              ₹{formatRs(kpis.totalApproved)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
              {isKn ? 'ಒಟ್ಟು' : 'of'} ₹{formatRs(kpis.totalClaimed)}{' '}
              {isKn ? 'ಕ್ಲೈಮ್' : 'claimed'}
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
                className="h-full bg-[#0F3D5E] rounded-full transition-all duration-300"
                style={{ width: `${kpis.approvalPct}%` }}
              />
            </div>
          </div>
        </article>
      </div>

      {/* Pipeline Reconciliation Bar + Banner */}
      <section className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              {isKn ? 'ಕ್ಲೈಮ್ ಪೈಪ್‌ಲೈನ್ ಮತ್ತು ಹೊಂದಾಣಿಕೆ' : 'Pipeline & Reconciliation'}
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Received → Verified → Annexure Ready → UTR Settled
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${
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
                ? `${reconciliation.discrepancies.length} check${reconciliation.discrepancies.length === 1 ? '' : 's'} flagged`
                : hasDiscrepancies
                  ? `${reconciliation.discrepancies.length} data reminder${reconciliation.discrepancies.length === 1 ? '' : 's'}`
                  : 'All totals reconciled · 0 discrepancies'}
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

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3 pt-0.5">
          {pipelineStages.map((s) => (
            <div
              key={s.key}
              className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#F6F7F9] border border-slate-200/70"
            >
              <span className="flex items-center gap-1.5 min-w-0">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${s.barClass}`}
                />
                <span className="text-[11px] font-medium text-slate-600 truncate">
                  {s.label}
                </span>
              </span>
              <span className="text-xs font-bold text-slate-900 tabular-nums shrink-0">
                {s.count}
              </span>
            </div>
          ))}
        </div>

        {hasDiscrepancies && (
          <div
            className={`rounded-lg border px-3 py-2.5 space-y-1 text-xs ${
              hasErrors
                ? 'bg-red-50/70 border-red-200 text-red-900'
                : 'bg-amber-50/70 border-amber-200 text-amber-900'
            }`}
          >
            {reconciliation.discrepancies.map((d) => (
              <p key={d.id} className="leading-snug">
                <span className="font-semibold">{d.title}.</span>{' '}
                <span className="opacity-85">{d.detail}</span>
              </p>
            ))}
          </div>
        )}
      </section>

      {/* Automatic ₹10,000 Slab Rectification */}
      <section className="space-y-2.5 sm:space-y-0 sm:bg-white sm:border sm:border-slate-200 sm:rounded-xl sm:overflow-hidden">
        <div className="px-0.5 sm:px-5 sm:py-3.5 sm:border-b sm:border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900">
              {isKn
                ? 'ಸ್ವಯಂಚಾಲಿತ ಬಿಲ್ ಸ್ಲ್ಯಾಬ್ ವರ್ಗೀಕರಣ (₹10,000)'
                : 'Automatic Bill Slab Rectification'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {isKn
                ? '₹10,000 ಮಿತಿಯ ಆಧಾರದ ಮೇಲೆ ಬಿಲ್‌ಗಳನ್ನು ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಎರಡು ವಿಭಾಗಗಳಾಗಿ ವಿಂಗಡಿಸಲಾಗಿದೆ.'
                : 'Derived directly from the normalized ledger with exact integer-paise sums.'}
            </p>
          </div>
          {loading && (
            <span className="text-[11px] text-slate-500">Loading...</span>
          )}
        </div>

        {/* Mobile (<640px): Two Clean Stacked Slab Cards */}
        <div className="sm:hidden print:hidden grid grid-cols-1 gap-2.5">
          {(
            [
              {
                index: '01',
                title: isKn ? '₹10,000 ಕ್ಕಿಂತ ಹೆಚ್ಚು' : 'Above ₹10,000',
                threshold: isKn ? 'ಕ್ಲೈಮ್ > ₹10,000.00' : 'Claimed > ₹10,000.00',
                count: slabs.above10k.count,
                claimed: slabs.above10k.claimed,
                approved: slabs.above10k.approved,
                pct: slabs.above10k.pct,
                barColor: 'bg-slate-800',
              },
              {
                index: '02',
                title: isKn ? '₹10,000 ಮತ್ತು ಕೆಳಗೆ' : 'Below ₹10,000',
                threshold: isKn ? 'ಕ್ಲೈಮ್ ≤ ₹10,000.00' : 'Claimed ≤ ₹10,000.00',
                count: slabs.below10k.count,
                claimed: slabs.below10k.claimed,
                approved: slabs.below10k.approved,
                pct: slabs.below10k.pct,
                barColor: 'bg-[#0F3D5E]',
              },
            ] as const
          ).map((slab) => (
            <article
              key={slab.index}
              className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">
                    {slab.index}. {slab.title}
                  </p>
                  <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                    {slab.threshold}
                  </p>
                </div>
                <span className="px-2.5 py-1 text-[11px] font-semibold bg-slate-100 text-slate-800 rounded-md tabular-nums whitespace-nowrap shrink-0">
                  {slab.count} {slab.count === 1 ? 'bill' : 'bills'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <p className="text-[11px] text-slate-500">
                    {isKn ? 'ಒಟ್ಟು ಕ್ಲೈಮ್' : 'Total Claim'}
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-900 tabular-nums">
                    ₹{formatRs(slab.claimed)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-slate-500">
                    {isKn ? 'ಒಟ್ಟು ಮಂಜೂರು' : 'Total Approved'}
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-emerald-700 tabular-nums">
                    ₹{formatRs(slab.approved)}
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
        </div>

        {/* Desktop & Print (>=640px): Full 5-Column Rectification Table */}
        <div className="hidden sm:block print:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-2.5 px-4">Rectified Slab Row</th>
                <th className="py-2.5 px-4">Claim Threshold</th>
                <th className="py-2.5 px-4 text-right">Bills Count</th>
                <th className="py-2.5 px-4 text-right">Total Claim (₹)</th>
                <th className="py-2.5 px-4 text-right">Total Approved (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr className="hover:bg-slate-50 transition-colors">
                <td className="py-3 px-4 font-semibold text-slate-900">
                  01. Above ₹10,000
                </td>
                <td className="py-3 px-4 text-slate-600 tabular-nums">
                  Claimed &gt; ₹10,000.00
                </td>
                <td className="py-3 px-4 text-right font-semibold text-slate-900 tabular-nums">
                  {slabs.above10k.count}
                </td>
                <td className="py-3 px-4 text-right font-medium text-slate-900 tabular-nums">
                  ₹{formatRs(slabs.above10k.claimed)}
                </td>
                <td className="py-3 px-4 text-right font-medium text-emerald-700 tabular-nums">
                  ₹{formatRs(slabs.above10k.approved)}
                </td>
              </tr>
              <tr className="hover:bg-slate-50 transition-colors">
                <td className="py-3 px-4 font-semibold text-slate-900">
                  02. Below ₹10,000 (₹10,000 &amp; Below)
                </td>
                <td className="py-3 px-4 text-slate-600 tabular-nums">
                  Claimed ≤ ₹10,000.00
                </td>
                <td className="py-3 px-4 text-right font-semibold text-slate-900 tabular-nums">
                  {slabs.below10k.count}
                </td>
                <td className="py-3 px-4 text-right font-medium text-slate-900 tabular-nums">
                  ₹{formatRs(slabs.below10k.claimed)}
                </td>
                <td className="py-3 px-4 text-right font-medium text-emerald-700 tabular-nums">
                  ₹{formatRs(slabs.below10k.approved)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
