import React, { useEffect, useMemo, useState } from 'react';
import { useNudi } from '../contexts/NudiContext';
import { createPortal } from 'react-dom';
import { OfficeLetterhead } from './OfficeLetterhead';
import {
  AlertTriangle,
  Clock,
  Download,
  IndianRupee,
  Printer,
  Search,
  Wallet,
  X,
} from 'lucide-react';
import {
  formatRs,
  OFFICE_INFO,
  ReimbursementClaim,
} from '../types/claims';
import { NormalizedLedgerSnapshot } from '../utils/ledgerStore';
import {
  buildPendingBudgetSummary,
  PendingStageKey,
} from '../utils/pendingBudgetSummary';
import {
  attachSafePrintCleanup,
  buildPrintPageStyle,
  clearDynamicPrintPageStyle,
  PAPER_SIZE_OPTIONS,
  setTempPrintTitle,
} from '../utils/printLayout';
import type { PaperSizeOption } from '../services/reportExportService';

interface PendingBudgetReportSectionProps {
  allClaims: ReimbursementClaim[];
  filteredClaims: ReimbursementClaim[];
  periodLabel: string;
  ledger: NormalizedLedgerSnapshot;
  sentInDcBillIds: Set<string>;
  onSelectClaim?: (claimId: string) => void;
}

const STAGE_BADGE_MAP: Record<
  PendingStageKey,
  { cls: string; dotCls: string; short: string }
> = {
  awaiting_utr: {
    cls: 'bg-indigo-100 text-indigo-900 border-indigo-300',
    dotCls: 'bg-indigo-600',
    short: 'Awaiting UTR',
  },
  verifier: {
    cls: 'bg-teal-100 text-teal-900 border-teal-300',
    dotCls: 'bg-teal-600',
    short: 'Verifier / DC',
  },
  bill_receive: {
    cls: 'bg-amber-100 text-amber-900 border-amber-300',
    dotCls: 'bg-amber-600',
    short: 'Bill Receive',
  },
  objection: {
    cls: 'bg-rose-100 text-rose-900 border-rose-300',
    dotCls: 'bg-rose-600',
    short: 'Objection',
  },
};

export const PendingBudgetReportSection: React.FC<
  PendingBudgetReportSectionProps
> = ({
  allClaims,
  filteredClaims,
  periodLabel,
  ledger,
  sentInDcBillIds,
  onSelectClaim,
}) => {
  const { bi } = useNudi();
  const [scope, setScope] = useState<'all_ledger' | 'filtered'>('all_ledger');
  const [stageFilter, setStageFilter] = useState<'all' | PendingStageKey>('all');
  const [slabFilter, setSlabFilter] = useState<'all' | 'below_10000' | 'above_10000'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [paperSize, setPaperSize] = useState<PaperSizeOption>('a4');
  const [orientation, setOrientation] = useState<'landscape' | 'portrait'>('landscape');
  const [exportingExcel, setExportingExcel] = useState(false);

  const summary = useMemo(
    () =>
      buildPendingBudgetSummary({
        claims: scope === 'all_ledger' ? allClaims : filteredClaims,
        ledger,
        sentInDcBillIds,
      }),
    [scope, allClaims, filteredClaims, ledger, sentInDcBillIds]
  );

  const visibleRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return summary.rows.filter((r) => {
      if (stageFilter !== 'all' && r.stage !== stageFilter) return false;
      if (slabFilter === 'below_10000' && r.isAbove10k) return false;
      if (slabFilter === 'above_10000' && !r.isAbove10k) return false;
      if (!q) return true;
      return (
        r.serialNumber.toLowerCase().includes(q) ||
        r.ipNumber.toLowerCase().includes(q) ||
        r.ipName.toLowerCase().includes(q) ||
        r.billType.toLowerCase().includes(q) ||
        r.dcBillNumber.toLowerCase().includes(q) ||
        r.financialYear.toLowerCase().includes(q)
      );
    });
  }, [summary.rows, stageFilter, slabFilter, searchTerm]);

  const visibleBudgetTotal = useMemo(
    () => visibleRows.reduce((acc, r) => acc + r.budgetPaise, 0) / 100,
    [visibleRows]
  );

  useEffect(() => {
    const handleAfterPrint = () => {
      document.body.classList.remove('printing-pending-budget');
      clearDynamicPrintPageStyle();
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('afterprint', handleAfterPrint);
      document.body.classList.remove('printing-pending-budget');
      clearDynamicPrintPageStyle();
    };
  }, []);

  const handlePrint = () => {
    let styleEl = document.getElementById(
      'dynamic-print-page-size'
    ) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'dynamic-print-page-size';
      document.head.appendChild(styleEl);
    }
    const sizeCssMap: Record<PaperSizeOption, string> = {
      a4: 'A4',
      legal: 'legal',
      a5: 'A5',
      letter: 'letter',
    };
    styleEl.textContent = buildPrintPageStyle(
      sizeCssMap[paperSize] || 'A4',
      orientation,
      '8mm 5mm 6mm 5mm',
      7,
      'none',
      true
    );
    document.body.classList.add('printing-pending-budget');
    const restoreTitle = setTempPrintTitle(`Pending-Budget-Report-${periodLabel || 'All'}`);
    attachSafePrintCleanup(() => {
      restoreTitle();
      document.body.classList.remove('printing-pending-budget');
      clearDynamicPrintPageStyle();
    });
    try {
      window.print();
    } catch {
      restoreTitle();
      document.body.classList.remove('printing-pending-budget');
      clearDynamicPrintPageStyle();
    }
  };

  const handleExportExcel = async () => {
    setExportingExcel(true);
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();
      const scopeLabel =
        scope === 'all_ledger'
          ? 'All Open Pending Bills (Entire Ledger)'
          : `Filtered Period: ${periodLabel}`;

      const summaryRows: Array<Array<string | number>> = [
        [`${OFFICE_INFO.dispensary} — PENDING BILLS & BUDGET REQUIRED`],
        [`Scope: ${scopeLabel} | Generated: ${new Date().toLocaleDateString('en-GB')}`],
        [],
        ['HEADLINE METRIC', 'BILLS COUNT', 'AMOUNT (Rs.)'],
        ['Total Pending Bills (Full Budget Required)', summary.totalPendingCount, Number(summary.totalBudgetRequired.toFixed(2))],
        ['Active Pending (Excl. Objections)', summary.activePendingCount, Number(summary.activeBudgetRequired.toFixed(2))],
        ['Immediate Cash Needed (Awaiting Bank UTR)', summary.immediateUtrCount, Number(summary.immediateUtrBudget.toFixed(2))],
        ['Active Objections (On Hold / Contingent)', summary.objectionCount, Number(summary.objectionBudget.toFixed(2))],
        ['Total Claimed (All Pending)', summary.totalPendingCount, Number(summary.totalClaimed.toFixed(2))],
        ['Total Sanctioned (Where Certified)', summary.totalPendingCount, Number(summary.totalSanctioned.toFixed(2))],
        [],
        ['STAGE BREAKDOWN', 'BILLS', 'CLAIMED (Rs.)', 'SANCTIONED (Rs.)', 'BUDGET REQ. (Rs.)', 'SHARE %'],
        ...summary.stages.map((s) => [
          s.labelEn,
          s.count,
          Number(s.claimed.toFixed(2)),
          Number(s.sanctioned.toFixed(2)),
          Number(s.budgetRequired.toFixed(2)),
          `${s.sharePct}%`,
        ]),
        [],
        ['AUTHORITY SLAB', 'BILLS', 'CLAIMED (Rs.)', 'SANCTIONED (Rs.)', 'BUDGET REQ. (Rs.)', 'SHARE %'],
        ...summary.slabs.map((s) => [
          s.label,
          s.count,
          Number(s.claimed.toFixed(2)),
          Number(s.sanctioned.toFixed(2)),
          Number(s.budgetRequired.toFixed(2)),
          `${s.sharePct}%`,
        ]),
        [],
        ['BILL TYPE BREAKDOWN', 'BILLS', 'CLAIMED (Rs.)', 'SANCTIONED (Rs.)', 'BUDGET REQ. (Rs.)', 'SHARE %'],
        ...summary.billTypes.map((b) => [
          b.label,
          b.count,
          Number(b.claimed.toFixed(2)),
          Number(b.sanctioned.toFixed(2)),
          Number(b.budgetRequired.toFixed(2)),
          `${b.sharePct}%`,
        ]),
        [],
        ['FINANCIAL YEAR BREAKDOWN', 'BILLS', 'CLAIMED (Rs.)', 'SANCTIONED (Rs.)', 'BUDGET REQ. (Rs.)', 'SHARE %'],
        ...summary.financialYears.map((fy) => [
          fy.label,
          fy.count,
          Number(fy.claimed.toFixed(2)),
          Number(fy.sanctioned.toFixed(2)),
          Number(fy.budgetRequired.toFixed(2)),
          `${fy.sharePct}%`,
        ]),
        [],
        ['AGING BUCKETS (DAYS PENDING)', 'BILLS', 'CLAIMED (Rs.)', 'SANCTIONED (Rs.)', 'BUDGET REQ. (Rs.)', 'SHARE %'],
        ...summary.agingBuckets.map((ag) => [
          ag.label,
          ag.count,
          Number(ag.claimed.toFixed(2)),
          Number(ag.sanctioned.toFixed(2)),
          Number(ag.budgetRequired.toFixed(2)),
          `${ag.sharePct}%`,
        ]),
      ];

      const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
      wsSummary['!cols'] = [
        { wch: 40 },
        { wch: 12 },
        { wch: 16 },
        { wch: 16 },
        { wch: 18 },
        { wch: 10 },
      ];
      XLSX.utils.book_append_sheet(wb, wsSummary, 'Budget Summary');

      const listHeader = [
        'S.No',
        'Bill S.No',
        'FY',
        'Received Date',
        'Age (Days)',
        'IP Number',
        'IP Name',
        'Relation',
        'Bill Type',
        'Slab',
        'Stage',
        'DC Bill No.',
        'Claimed (Rs.)',
        'Sanctioned (Rs.)',
        'Budget Req. (Rs.)',
        'Basis',
        'Objection Reason',
      ];
      const listData = visibleRows.map((r, i) => [
        i + 1,
        r.serialNumber,
        r.financialYear,
        r.receivedDate,
        r.ageDays,
        r.ipNumber,
        r.ipName,
        r.patientRelation,
        r.billType,
        r.isAbove10k ? '> 10,000' : '≤ 10,000',
        r.stageLabel,
        r.dcBillNumber,
        Number(r.claimedAmount.toFixed(2)),
        Number(r.approvedAmount.toFixed(2)),
        Number(r.budgetRequired.toFixed(2)),
        r.isSanctionedBased ? 'Sanctioned' : 'Claimed',
        r.objectionReason,
      ]);
      const wsList = XLSX.utils.aoa_to_sheet([listHeader, ...listData]);
      wsList['!cols'] = [
        { wch: 6 },
        { wch: 14 },
        { wch: 11 },
        { wch: 12 },
        { wch: 10 },
        { wch: 14 },
        { wch: 24 },
        { wch: 12 },
        { wch: 18 },
        { wch: 10 },
        { wch: 28 },
        { wch: 12 },
        { wch: 13 },
        { wch: 13 },
        { wch: 14 },
        { wch: 11 },
        { wch: 36 },
      ];
      XLSX.utils.book_append_sheet(wb, wsList, 'Pending Bills List');

      XLSX.writeFile(
        wb,
        `Pending_Bills_Budget_Required_${new Date().toISOString().slice(0, 10)}.xlsx`
      );
    } finally {
      setExportingExcel(false);
    }
  };

  const scopeLabel =
    scope === 'all_ledger'
      ? 'All Open Pending Bills (Entire Ledger)'
      : `Filtered Period: ${periodLabel}`;

  return (
    <section className="bg-white border border-emerald-200 rounded-xl overflow-hidden">
      <div className="px-3.5 py-3 sm:px-5 sm:py-4 bg-emerald-50/70 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xs sm:text-sm font-bold text-emerald-950 flex items-center gap-1.5">
            <Wallet className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              {bi('Pending Bills & Budget Required', 'ಬಾಕಿ ಬಿಲ್‌ಗಳು ಮತ್ತು ಅಗತ್ಯ ಬಜೆಟ್')} ({summary.totalPendingCount} {bi('Bills', 'ಬಿಲ್')} · ₹{formatRs(summary.totalBudgetRequired)})
            </span>
          </h2>
          <p className="mt-0.5 text-[11px] sm:text-xs text-emerald-900/80">
            {bi(
              'Exact paise estimate using Sanctioned ₹ where certified (DC Bill / Payment stage) and Claimed ₹ elsewhere. Excludes Settled & Rejected bills.',
              'DC ಬಿಲ್ / ಪಾವತಿ ಹಂತದಲ್ಲಿ ಮಂಜೂರಾದ ಮೊತ್ತ ಹಾಗೂ ಉಳಿದ ಹಂತಗಳಲ್ಲಿ ಕ್ಲೈಮ್ ಮೊತ್ತದ ಆಧಾರದ ಮೇಲೆ ಅಂದಾಜು. ಪಾವತಿಯಾದ ಮತ್ತು ತಿರಸ್ಕೃತ ಬಿಲ್‌ಗಳನ್ನು ಹೊರತುಪಡಿಸಲಾಗಿದೆ.'
            )}
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-0.5 bg-white border border-emerald-200 rounded-lg">
            <button
              type="button"
              onClick={() => setScope('all_ledger')}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap ${
                scope === 'all_ledger'
                  ? 'bg-emerald-700 text-white'
                  : 'text-slate-700 hover:bg-emerald-50'
              }`}
            >
              All Pending
            </button>
            <button
              type="button"
              onClick={() => setScope('filtered')}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap ${
                scope === 'filtered'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:bg-emerald-50'
              }`}
            >
              Current Filter
            </button>
          </div>
          <button
            type="button"
            onClick={() => setShowPrintModal(true)}
            className="px-2.5 py-1.5 text-[11px] font-semibold text-emerald-900 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-50 inline-flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={exportingExcel || summary.totalPendingCount === 0}
            className="px-2.5 py-1.5 text-[11px] font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exportingExcel ? 'Exporting...' : 'Excel'}</span>
          </button>
        </div>
      </div>

      <div className="p-3.5 sm:p-5 space-y-4">
        {/* Hero KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-xl bg-slate-900 text-white space-y-1">
            <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-300 flex items-center gap-1">
              <IndianRupee className="w-3.5 h-3.5" /> Total Budget Required
            </div>
            <div className="text-xl font-bold font-mono">
              ₹{formatRs(summary.totalBudgetRequired)}
            </div>
            <div className="text-[11px] text-slate-300">
              {summary.totalPendingCount} open pending bills (All stages)
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-indigo-50/80 border border-indigo-200 space-y-1">
            <div className="text-[10.5px] font-semibold uppercase tracking-wide text-indigo-800">
              Immediate Cash (Awaiting UTR)
            </div>
            <div className="text-xl font-bold font-mono text-indigo-950">
              ₹{formatRs(summary.immediateUtrBudget)}
            </div>
            <div className="text-[11px] text-indigo-800">
              {summary.immediateUtrCount} bills sent for payment
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-emerald-50/80 border border-emerald-200 space-y-1">
            <div className="text-[10.5px] font-semibold uppercase tracking-wide text-emerald-800">
              Active Budget (Excl. Objections)
            </div>
            <div className="text-xl font-bold font-mono text-emerald-950">
              ₹{formatRs(summary.activeBudgetRequired)}
            </div>
            <div className="text-[11px] text-emerald-800">
              {summary.activePendingCount} active bills moving forward
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-rose-50/80 border border-rose-200 space-y-1">
            <div className="text-[10.5px] font-semibold uppercase tracking-wide text-rose-800 flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" /> Objections (On Hold)
            </div>
            <div className="text-xl font-bold font-mono text-rose-950">
              ₹{formatRs(summary.objectionBudget)}
            </div>
            <div className="text-[11px] text-rose-800">
              {summary.objectionCount} bills held pending correction
            </div>
          </div>
        </div>

        {/* 3 Breakdown Panels: Stage, Slab, Bill Type */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {/* By Stage */}
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800">
              By Processing Stage
            </div>
            <div className="divide-y divide-slate-100">
              {summary.stages.map((s) => {
                const badge = STAGE_BADGE_MAP[s.key];
                return (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() =>
                      setStageFilter((prev) => (prev === s.key ? 'all' : s.key))
                    }
                    className={`w-full px-3 py-2 text-left text-xs hover:bg-slate-50 transition-colors ${
                      stageFilter === s.key ? 'bg-slate-100' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800 flex items-center gap-1.5 min-w-0">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${badge.dotCls}`} />
                        <span className="truncate">{s.labelEn}</span>
                      </span>
                      <span className="font-mono font-bold text-slate-900 whitespace-nowrap">
                        ₹{formatRs(s.budgetRequired)}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between text-[10.5px] text-slate-500">
                      <span>{s.count} bills · {s.priorityNote}</span>
                      <span className="font-mono">{s.sharePct}%</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* By Slab & FY */}
          <div className="space-y-3">
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800">
                By Authority Slab
              </div>
              <div className="divide-y divide-slate-100">
                {summary.slabs.map((sl) => (
                  <button
                    key={sl.key}
                    type="button"
                    onClick={() =>
                      setSlabFilter((prev) =>
                        prev === sl.key
                          ? 'all'
                          : (sl.key as 'below_10000' | 'above_10000')
                      )
                    }
                    className={`w-full px-3 py-2 text-left text-xs hover:bg-slate-50 ${
                      slabFilter === sl.key ? 'bg-slate-100' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-800">{sl.label}</span>
                      <span className="font-mono font-bold text-slate-900">
                        ₹{formatRs(sl.budgetRequired)}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between text-[10.5px] text-slate-500">
                      <span>{sl.count} bills</span>
                      <span className="font-mono">{sl.sharePct}%</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {summary.financialYears.length > 0 && (
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800">
                  By Financial Year
                </div>
                <div className="divide-y divide-slate-100">
                  {summary.financialYears.map((fy) => (
                    <div
                      key={fy.key}
                      className="px-3 py-1.5 flex items-center justify-between text-xs"
                    >
                      <span className="font-mono font-semibold text-slate-700">
                        {fy.label}{' '}
                        <span className="font-sans font-normal text-slate-500">
                          ({fy.count})
                        </span>
                      </span>
                      <span className="font-mono font-bold text-slate-900">
                        ₹{formatRs(fy.budgetRequired)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* By Bill Type */}
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800">
              By Bill Type
            </div>
            <div className="divide-y divide-slate-100">
              {summary.billTypes.length === 0 ? (
                <div className="p-4 text-xs text-slate-500 text-center">No pending bills.</div>
              ) : (
                summary.billTypes.map((bt) => (
                  <div key={bt.key} className="px-3 py-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800 truncate">{bt.label}</span>
                      <span className="font-mono font-bold text-slate-900 whitespace-nowrap">
                        ₹{formatRs(bt.budgetRequired)}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between text-[10.5px] text-slate-500">
                      <span>{bt.count} bills</span>
                      <span className="font-mono">{bt.sharePct}%</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Aging Buckets (0–15d / 16–30d / 31–60d / 60+d) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          {summary.agingBuckets.map((ag) => {
            const tone =
              ag.key === '61_plus'
                ? 'border-rose-300 bg-rose-50/70 text-rose-950'
                : ag.key === '31_60'
                  ? 'border-orange-300 bg-orange-50/70 text-orange-950'
                  : ag.key === '16_30'
                    ? 'border-amber-200 bg-amber-50/70 text-amber-950'
                    : 'border-emerald-200 bg-emerald-50/60 text-emerald-950';
            return (
              <div
                key={ag.key}
                className={`rounded-lg border px-3 py-2 text-xs ${tone}`}
              >
                <div className="text-[10.5px] font-semibold uppercase tracking-wide opacity-85">
                  {ag.label}
                </div>
                <div className="mt-0.5 flex items-baseline justify-between gap-2">
                  <span className="font-mono font-bold text-sm">
                    ₹{formatRs(ag.budgetRequired)}
                  </span>
                  <span className="font-mono text-[10.5px] opacity-80">
                    {ag.count} bill{ag.count === 1 ? '' : 's'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Filters & Search */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {(stageFilter !== 'all' || slabFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setStageFilter('all');
                  setSlabFilter('all');
                }}
                className="px-2 py-1 font-semibold rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
              >
                Clear Filters
              </button>
            )}
            <span className="text-slate-600 font-medium">
              Showing <strong>{visibleRows.length}</strong> pending bill(s) · Total:{' '}
              <strong className="font-mono text-emerald-900">
                ₹{formatRs(visibleBudgetTotal)}
              </strong>
            </span>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search S.No, IP, Name, DC Bill..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            />
          </div>
        </div>

        {/* Itemized Pending Bills Table */}
        {visibleRows.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
            No pending bills found for this selection.
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2 px-2.5 text-center w-9">#</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">S.No / Date</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">IP / Name</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">Type / Slab</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">Stage</th>
                    <th className="py-2 px-2.5 text-right whitespace-nowrap">Age</th>
                    <th className="py-2 px-2.5 text-right whitespace-nowrap">Claimed (₹)</th>
                    <th className="py-2 px-2.5 text-right whitespace-nowrap">Budget Req. (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleRows.map((r, i) => {
                    const badge = STAGE_BADGE_MAP[r.stage];
                    return (
                      <tr
                        key={r.claimId}
                        onClick={() => onSelectClaim?.(r.claimId)}
                        className={`hover:bg-slate-50 ${onSelectClaim ? 'cursor-pointer' : ''}`}
                      >
                        <td className="py-2 px-2.5 text-center font-mono text-slate-500">
                          {i + 1}
                        </td>
                        <td className="py-2 px-2.5 whitespace-nowrap">
                          <div className="font-mono font-semibold text-slate-900">
                            {r.serialNumber}
                          </div>
                          <div className="text-[10.5px] font-mono text-slate-500">
                            {r.receivedDate}
                            {r.dcBillNumber ? ` · DC ${r.dcBillNumber}` : ''}
                          </div>
                        </td>
                        <td className="py-2 px-2.5">
                          <div className="font-mono text-slate-800">{r.ipNumber}</div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[190px]">
                            {r.ipName} ({r.patientRelation})
                          </div>
                        </td>
                        <td className="py-2 px-2.5 whitespace-nowrap">
                          <div className="text-slate-800">{r.billType}</div>
                          <div
                            className={`text-[10px] font-semibold ${
                              r.isAbove10k ? 'text-amber-800' : 'text-teal-800'
                            }`}
                          >
                            {r.isAbove10k ? '> Rs. 10,000' : '≤ Rs. 10,000'}
                          </div>
                        </td>
                        <td className="py-2 px-2.5 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 text-[10px] font-semibold rounded border ${badge.cls}`}
                          >
                            {badge.short}
                          </span>
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono text-slate-700 whitespace-nowrap">
                          {r.ageDays}d
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono text-slate-600 whitespace-nowrap">
                          {formatRs(r.claimedAmount)}
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono whitespace-nowrap">
                          <div className="font-bold text-emerald-950">
                            {formatRs(r.budgetRequired)}
                          </div>
                          <div className="text-[9.5px] text-slate-500">
                            {r.isSanctionedBased ? 'Sanctioned' : 'Claimed'}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="md:hidden space-y-2">
              {visibleRows.map((r) => {
                const badge = STAGE_BADGE_MAP[r.stage];
                return (
                  <div
                    key={r.claimId}
                    onClick={() => onSelectClaim?.(r.claimId)}
                    className="p-3 rounded-lg border border-slate-200 bg-white text-xs space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-mono font-bold text-slate-900">
                          {r.serialNumber}
                        </span>
                        <span className="mx-1 text-slate-400">·</span>
                        <span className="font-mono text-slate-600">{r.receivedDate}</span>
                      </div>
                      <span
                        className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border whitespace-nowrap ${badge.cls}`}
                      >
                        {badge.short}
                      </span>
                    </div>
                    <div className="text-slate-800 font-medium">
                      {r.ipName} · IP <span className="font-mono">{r.ipNumber}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-600">
                        {r.billType} ·{' '}
                        <span className="inline-flex items-center gap-0.5 font-mono">
                          <Clock className="w-3 h-3" /> {r.ageDays}d
                        </span>
                      </span>
                      <span className="font-mono font-bold text-emerald-950">
                        Budget: ₹{formatRs(r.budgetRequired)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Print Modal */}
      {showPrintModal && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Print Pending Bills &amp; Budget Required
              </h3>
              <button
                type="button"
                onClick={() => setShowPrintModal(false)}
                className="p-1 text-slate-500 hover:text-slate-800 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Paper Size
                </label>
                <select
                  value={paperSize}
                  onChange={(e) => setPaperSize(e.target.value as PaperSizeOption)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {PAPER_SIZE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Orientation
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(['landscape', 'portrait'] as const).map((ori) => (
                    <button
                      key={ori}
                      type="button"
                      onClick={() => setOrientation(ori)}
                      className={`py-2 px-3 rounded-lg border font-semibold capitalize ${
                        orientation === ori
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      {ori}
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-[11px] text-slate-500">
                Uses Chrome-safe 5 mm side margins. Prints summary + {visibleRows.length} pending bill(s) totaling ₹{formatRs(visibleBudgetTotal)}. Chrome tip: Enable <strong>Background graphics</strong> · Margins: <strong>Default</strong>.
              </p>
            </div>
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPrintModal(false)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
              >
                Close
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 inline-flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Now</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Isolated Print Portal */}
      {showPrintModal &&
        createPortal(
          <div id="pending-budget-print-portal" className="hidden print:block p-1 text-slate-900">
            <div className="flex items-start justify-between gap-2 border-b-2 border-slate-900 pb-1.5 mb-2">
              <div className="min-w-0 flex-1">
                <OfficeLetterhead compact lang="both" printCompact />
              </div>
              <div className="text-right shrink-0 max-w-[44%] leading-tight">
                <div className="text-[10px] font-bold uppercase text-slate-900">
                  Pending Bills &amp; Budget Required Statement
                </div>
                <div className="text-[8px] text-slate-700 mt-0.5">
                  {scopeLabel} · Total Pending: {summary.totalPendingCount}
                </div>
                <div className="text-[8px] text-slate-600 mt-0.5">
                  Full Budget: Rs. {formatRs(summary.totalBudgetRequired)} · Immediate (UTR): Rs. {formatRs(summary.immediateUtrBudget)} · Obj: Rs. {formatRs(summary.objectionBudget)}
                </div>
              </div>
            </div>

            <table className="w-full border-collapse text-[9px] mb-2">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-400 px-1 py-1 text-left">Stage Breakdown</th>
                  <th className="border border-slate-400 px-1 py-1 text-center">Bills</th>
                  <th className="border border-slate-400 px-1 py-1 text-right">Claimed (Rs.)</th>
                  <th className="border border-slate-400 px-1 py-1 text-right">Sanctioned (Rs.)</th>
                  <th className="border border-slate-400 px-1 py-1 text-right">Budget Req. (Rs.)</th>
                  <th className="border border-slate-400 px-1 py-1 text-right">Share</th>
                </tr>
              </thead>
              <tbody>
                {summary.stages.map((s) => (
                  <tr key={s.key}>
                    <td className="border border-slate-300 px-1 py-0.5 font-semibold">{s.labelEn}</td>
                    <td className="border border-slate-300 px-1 py-0.5 text-center font-mono">{s.count}</td>
                    <td className="border border-slate-300 px-1 py-0.5 text-right font-mono">{formatRs(s.claimed)}</td>
                    <td className="border border-slate-300 px-1 py-0.5 text-right font-mono">{formatRs(s.sanctioned)}</td>
                    <td className="border border-slate-300 px-1 py-0.5 text-right font-mono font-bold">{formatRs(s.budgetRequired)}</td>
                    <td className="border border-slate-300 px-1 py-0.5 text-right font-mono">{s.sharePct}%</td>
                  </tr>
                ))}
                <tr className="bg-slate-100 font-bold">
                  <td className="border border-slate-400 px-1 py-0.5">TOTAL BUDGET REQUIRED</td>
                  <td className="border border-slate-400 px-1 py-0.5 text-center font-mono">{summary.totalPendingCount}</td>
                  <td className="border border-slate-400 px-1 py-0.5 text-right font-mono">{formatRs(summary.totalClaimed)}</td>
                  <td className="border border-slate-400 px-1 py-0.5 text-right font-mono">{formatRs(summary.totalSanctioned)}</td>
                  <td className="border border-slate-400 px-1 py-0.5 text-right font-mono">{formatRs(summary.totalBudgetRequired)}</td>
                  <td className="border border-slate-400 px-1 py-0.5 text-right font-mono">100%</td>
                </tr>
              </tbody>
            </table>

            <table className="w-full border-collapse text-[8.5px]">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-400 px-1 py-0.5">#</th>
                  <th className="border border-slate-400 px-1 py-0.5">Bill S.No</th>
                  <th className="border border-slate-400 px-1 py-0.5">Date</th>
                  <th className="border border-slate-400 px-1 py-0.5">IP / Name</th>
                  <th className="border border-slate-400 px-1 py-0.5">Type / Slab</th>
                  <th className="border border-slate-400 px-1 py-0.5">Stage</th>
                  <th className="border border-slate-400 px-1 py-0.5 text-right">Age</th>
                  <th className="border border-slate-400 px-1 py-0.5 text-right">Claim (Rs.)</th>
                  <th className="border border-slate-400 px-1 py-0.5 text-right">Budget Req. (Rs.)</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((r, i) => (
                  <tr key={r.claimId}>
                    <td className="border border-slate-300 px-1 py-0.5 text-center">{i + 1}</td>
                    <td className="border border-slate-300 px-1 py-0.5 font-mono">{r.serialNumber}</td>
                    <td className="border border-slate-300 px-1 py-0.5 font-mono">{r.receivedDate}</td>
                    <td className="border border-slate-300 px-1 py-0.5">
                      {r.ipNumber} · {r.ipName}
                    </td>
                    <td className="border border-slate-300 px-1 py-0.5">
                      {r.billType} ({r.isAbove10k ? '>10k' : '≤10k'})
                    </td>
                    <td className="border border-slate-300 px-1 py-0.5">{STAGE_BADGE_MAP[r.stage].short}</td>
                    <td className="border border-slate-300 px-1 py-0.5 text-right font-mono">{r.ageDays}d</td>
                    <td className="border border-slate-300 px-1 py-0.5 text-right font-mono">{formatRs(r.claimedAmount)}</td>
                    <td className="border border-slate-300 px-1 py-0.5 text-right font-mono font-bold">{formatRs(r.budgetRequired)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>,
          document.body
        )}
    </section>
  );
};
