import React, { useEffect, useMemo, useState } from 'react';
import { useNudi } from '../contexts/NudiContext';
import { createPortal } from 'react-dom';
import { OfficeLetterhead } from './OfficeLetterhead';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  Printer,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  formatRs,
  OFFICE_INFO,
  PATIENT_RELATION_OPTIONS,
  PatientRelation,
  ReimbursementClaim,
} from '../types/claims';
import {
  buildSpectaclesRegister,
  checkSpectaclesEligibility,
  ClaimExtraLookup,
  SpectaclesRegisterRowStatus,
} from '../utils/spectaclesEligibility';
import {
  attachSafePrintCleanup,
  buildPrintPageStyle,
  clearDynamicPrintPageStyle,
  PAPER_SIZE_OPTIONS,
  setTempPrintTitle,
} from '../utils/printLayout';
import type { PaperSizeOption } from '../services/reportExportService';

interface SpectaclesRegisterReportSectionProps {
  claims: ReimbursementClaim[];
  periodClaimIds?: Set<string>;
  periodLabel?: string;
  extraLookup?: Map<string, ClaimExtraLookup>;
  onSelectClaim?: (claimId: string) => void;
}

type FilterMode = 'all' | SpectaclesRegisterRowStatus;

const STATUS_BADGE_MAP: Record<
  SpectaclesRegisterRowStatus,
  { label: string; cls: string }
> = {
  repeat_flag: {
    label: 'Repeat <5 Yrs',
    cls: 'bg-rose-100 text-rose-900 border-rose-300',
  },
  active_pipeline: {
    label: 'Active Pipeline',
    cls: 'bg-amber-100 text-amber-900 border-amber-300',
  },
  locked_5y: {
    label: 'Locked (5-Yr)',
    cls: 'bg-sky-100 text-sky-900 border-sky-300',
  },
  eligible_now: {
    label: 'Eligible Again',
    cls: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
  rejected: {
    label: 'Rejected (Free)',
    cls: 'bg-slate-100 text-slate-700 border-slate-300',
  },
};

export const SpectaclesRegisterReportSection: React.FC<
  SpectaclesRegisterReportSectionProps
> = ({ claims, periodClaimIds, periodLabel, extraLookup, onSelectClaim }) => {
  const { bi } = useNudi();
  const [scopeMode, setScopeMode] = useState<'all' | 'period'>('all');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [checkIp, setCheckIp] = useState('');
  const [checkChildName, setCheckChildName] = useState('');
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [paperSize, setPaperSize] = useState<PaperSizeOption>('a4');
  const [orientation, setOrientation] = useState<'landscape' | 'portrait'>(
    'landscape'
  );
  const [exportingExcel, setExportingExcel] = useState(false);

  // Always compute 5-year eligibility against ALL historical claims
  const register = useMemo(
    () => buildSpectaclesRegister(claims, undefined, extraLookup),
    [claims, extraLookup]
  );

  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return register.rows.filter((row) => {
      if (
        scopeMode === 'period' &&
        periodClaimIds &&
        !periodClaimIds.has(row.claimId)
      ) {
        return false;
      }
      if (filterMode !== 'all' && row.eligibilityStatus !== filterMode) {
        return false;
      }
      if (!q) return true;
      return (
        row.ipNumber.toLowerCase().includes(q) ||
        row.ipName.toLowerCase().includes(q) ||
        row.serialNumber.toLowerCase().includes(q) ||
        row.relationText.toLowerCase().includes(q) ||
        row.patientName.toLowerCase().includes(q) ||
        row.utrNumber.toLowerCase().includes(q)
      );
    });
  }, [register.rows, scopeMode, periodClaimIds, filterMode, searchTerm]);

  const memberEligibilityCards = useMemo(() => {
    const cleanIp = checkIp.trim();
    if (!cleanIp) return null;
    return PATIENT_RELATION_OPTIONS.map((rel: PatientRelation) => {
      const res = checkSpectaclesEligibility({
        ipNumber: cleanIp,
        relations: [rel],
        patientName: rel === 'Son' || rel === 'Daughter' ? checkChildName.trim() : '',
        allClaims: claims,
        extraLookup,
      });
      return {
        relation: rel,
        eligible: res.eligible,
        conflict: res.conflicts[0] || null,
      };
    });
  }, [checkIp, checkChildName, claims, extraLookup]);

  useEffect(() => {
    const handleAfterPrint = () => {
      document.body.classList.remove('printing-spectacles-register');
      clearDynamicPrintPageStyle();
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('afterprint', handleAfterPrint);
      document.body.classList.remove('printing-spectacles-register');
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
    document.body.classList.add('printing-spectacles-register');
    const restoreTitle = setTempPrintTitle('Spectacles-5-Yr-Register');
    attachSafePrintCleanup(() => {
      restoreTitle();
      document.body.classList.remove('printing-spectacles-register');
      clearDynamicPrintPageStyle();
    });
    try {
      window.print();
    } catch {
      restoreTitle();
      document.body.classList.remove('printing-spectacles-register');
      clearDynamicPrintPageStyle();
    }
  };

  const handleExportExcel = async () => {
    setExportingExcel(true);
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();
      const headerRows = [
        [`${OFFICE_INFO.dispensary} — SPECTACLES 5-YEAR ELIGIBILITY REGISTER`],
        [`Total Claims: ${register.totalClaims} | Settled: ${register.settledCount} | Active: ${register.activeCount} | Repeat Flags: ${register.repeatFlagCount} | Locked (<5 Yrs): ${register.lockedCount} | Rejected: ${register.rejectedCount}`],
        [`Total Claimed (excl. Rejected): Rs. ${register.totalClaimed.toFixed(2)} | Total Settled: Rs. ${register.totalSettled.toFixed(2)}`],
        [],
        [
          'S.No',
          'Bill S.No',
          'IP Number',
          'IP Name',
          'Relation',
          'Patient / Child Name',
          'Claim Date',
          'Next Eligible Date',
          'Days Left',
          'Claimed (Rs.)',
          'Sanctioned (Rs.)',
          'Status',
          'Bank UTR',
          '5-Yr Check Status',
          'Repeat With S.No',
          'Old Paper Date',
          'Admin Override Reason',
        ],
      ];
      const dataRows = filteredRows.map((r, idx) => [
        idx + 1,
        r.serialNumber,
        r.ipNumber,
        r.ipName,
        r.relationText,
        r.patientName,
        r.claimDateDisplay,
        r.nextEligibleDisplay,
        r.daysRemaining,
        Number(r.claimedAmount.toFixed(2)),
        Number(r.sanctionedAmount.toFixed(2)),
        r.statusLabel,
        r.utrNumber,
        STATUS_BADGE_MAP[r.eligibilityStatus].label,
        r.repeatWithSerials.join(', '),
        r.priorPaperDateDisplay,
        r.overrideReason,
      ]);
      const ws = XLSX.utils.aoa_to_sheet([...headerRows, ...dataRows]);
      ws['!cols'] = [
        { wch: 6 },
        { wch: 15 },
        { wch: 14 },
        { wch: 24 },
        { wch: 14 },
        { wch: 20 },
        { wch: 12 },
        { wch: 14 },
        { wch: 10 },
        { wch: 13 },
        { wch: 13 },
        { wch: 16 },
        { wch: 18 },
        { wch: 16 },
        { wch: 18 },
        { wch: 14 },
        { wch: 28 },
      ];
      XLSX.utils.book_append_sheet(wb, ws, 'Spectacles 5-Yr Register');
      XLSX.writeFile(wb, `Spectacles_5Yr_Register_${new Date().toISOString().slice(0, 10)}.xlsx`);
    } finally {
      setExportingExcel(false);
    }
  };

  return (
    <section className="bg-white border border-sky-200 rounded-xl overflow-hidden">
      <div className="px-3.5 py-3 sm:px-5 sm:py-4 bg-sky-50/70 border-b border-sky-200 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xs sm:text-sm font-semibold text-sky-950 flex items-center gap-1.5">
            <Eye className="w-4 h-4 text-sky-700 shrink-0" />
            <span>
              {bi('Spectacles 5-Year Eligibility Register', 'ಕನ್ನಡಕ 5-ವರ್ಷ ಅರ್ಹತಾ ರಿಜಿಸ್ಟರ್')} ({register.totalClaims})
            </span>
          </h2>
          <p className="mt-0.5 text-[11px] sm:text-xs text-sky-900/80">
            {bi(
              'Rule: Once every 5 years per IP & each eligible family member (Self, Spouse, Son, Daughter, Father, Mother). Rejected claims do not block re-submission.',
              'ನಿಯಮ: ಪ್ರತಿ IP ಮತ್ತು ಅರ್ಹ ಕುಟುಂಬ ಸದಸ್ಯರಿಗೆ 5 ವರ್ಷಗಳಿಗೊಮ್ಮೆ ಮಾತ್ರ. ತಿರಸ್ಕೃತ ಬಿಲ್‌ಗಳು ಮರು ಸಲ್ಲಿಕೆಗೆ ಅಡ್ಡಿಯಾಗುವುದಿಲ್ಲ.'
            )}
          </p>
        </div>
        <div className="no-print flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPrintModal(true)}
            className="px-2.5 py-1.5 text-[11px] font-semibold text-sky-900 bg-white border border-sky-300 rounded-lg hover:bg-sky-50 inline-flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{bi('Print', 'ಪ್ರಿಂಟ್')}</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={exportingExcel || filteredRows.length === 0}
            className="px-2.5 py-1.5 text-[11px] font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exportingExcel ? 'Exporting...' : 'Excel'}</span>
          </button>
        </div>
      </div>

      <div className="p-3.5 sm:p-5 space-y-4">
        {/* KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-[10px] font-medium text-slate-600 uppercase">Total Claims</div>
            <div className="text-base font-bold font-mono text-slate-900">{register.totalClaims}</div>
          </div>
          <div className="p-2.5 rounded-lg bg-emerald-50/70 border border-emerald-200">
            <div className="text-[10px] font-medium text-emerald-800 uppercase">Settled</div>
            <div className="text-base font-bold font-mono text-emerald-950">{register.settledCount}</div>
            <div className="text-[10px] font-mono text-emerald-800">Rs. {formatRs(register.totalSettled)}</div>
          </div>
          <div className="p-2.5 rounded-lg bg-amber-50/70 border border-amber-200">
            <div className="text-[10px] font-medium text-amber-800 uppercase">Active Pipeline</div>
            <div className="text-base font-bold font-mono text-amber-950">{register.activeCount}</div>
          </div>
          <div className="p-2.5 rounded-lg bg-sky-50/70 border border-sky-200">
            <div className="text-[10px] font-medium text-sky-800 uppercase">Locked (&lt;5 Yrs)</div>
            <div className="text-base font-bold font-mono text-sky-950">{register.lockedCount}</div>
          </div>
          <div className="p-2.5 rounded-lg bg-rose-50/80 border border-rose-200">
            <div className="text-[10px] font-medium text-rose-800 uppercase flex items-center gap-1">
              <ShieldAlert className="w-3 h-3" /> Repeat Flags
            </div>
            <div className="text-base font-bold font-mono text-rose-900">{register.repeatFlagCount}</div>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-[10px] font-medium text-slate-600 uppercase">Rejected (Free)</div>
            <div className="text-base font-bold font-mono text-slate-800">{register.rejectedCount}</div>
          </div>
        </div>

        {/* Instant IP Family Eligibility Checker */}
        <div className="no-print p-3 bg-slate-50/80 border border-slate-200 rounded-lg space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800">
              Quick IP Family Eligibility Check (Before Accepting Paper Bill)
            </span>
            {checkIp && (
              <button
                type="button"
                onClick={() => {
                  setCheckIp('');
                  setCheckChildName('');
                }}
                className="text-[11px] font-semibold text-slate-600 hover:text-slate-900"
              >
                Clear
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              value={checkIp}
              onChange={(e) => setCheckIp(e.target.value)}
              placeholder="Enter IP Number to check all 6 family slots..."
              className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600/20 focus:border-sky-700"
            />
            <input
              type="text"
              value={checkChildName}
              onChange={(e) => setCheckChildName(e.target.value)}
              placeholder="Optional Son/Daughter exact name"
              className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600/20 focus:border-sky-700"
            />
          </div>
          {memberEligibilityCards && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-1">
              {memberEligibilityCards.map((mc) => (
                <div
                  key={mc.relation}
                  className={`p-2 rounded-lg border text-[11px] ${
                    mc.eligible
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-rose-50 border-rose-200 text-rose-900'
                  }`}
                >
                  <div className="font-semibold flex items-center gap-1">
                    {mc.eligible ? (
                      <CheckCircle2 className="w-3 h-3 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                    )}
                    <span>{mc.relation}</span>
                  </div>
                  {mc.eligible ? (
                    <div className="mt-0.5 text-[10px] text-emerald-800">Eligible Now</div>
                  ) : (
                    <div className="mt-0.5 text-[10px] text-rose-800 leading-tight">
                      Next: <span className="font-mono font-semibold">{mc.conflict?.nextEligibleDisplay}</span>
                      {mc.conflict?.existingClaim ? (
                        <div>{mc.conflict.existingClaim.serialNumber}</div>
                      ) : null}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Filters & Search */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {periodClaimIds && (
              <div className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-md mr-1">
                <button
                  type="button"
                  onClick={() => setScopeMode('all')}
                  className={`px-2 py-0.5 text-[10.5px] font-semibold rounded ${
                    scopeMode === 'all'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All Time
                </button>
                <button
                  type="button"
                  onClick={() => setScopeMode('period')}
                  title={periodLabel || 'Current selected period'}
                  className={`px-2 py-0.5 text-[10.5px] font-semibold rounded ${
                    scopeMode === 'period'
                      ? 'bg-sky-700 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Period
                </button>
              </div>
            )}
            {(
              [
                ['all', `All (${register.rows.length})`],
                ['repeat_flag', `Repeat Flags (${register.repeatFlagCount})`],
                ['locked_5y', `Locked <5 Yrs (${register.lockedCount})`],
                ['active_pipeline', `Active (${register.activeCount})`],
                ['eligible_now', `Eligible Again (${register.eligibleAgainCount})`],
                ['rejected', `Rejected (${register.rejectedCount})`],
              ] as Array<[FilterMode, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilterMode(key)}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border whitespace-nowrap ${
                  filterMode === key
                    ? key === 'repeat_flag'
                      ? 'bg-rose-700 text-white border-rose-700'
                      : 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search IP, Name, S.No, UTR..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600/20 focus:border-sky-700"
            />
          </div>
        </div>

        {/* Register Table */}
        {filteredRows.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
            No Spectacles claims match this filter yet.
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2 px-2.5 text-center w-9">#</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">S.No</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">IP / Name</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">Member</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">Claim Date</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">Next Eligible</th>
                    <th className="py-2 px-2.5 text-right whitespace-nowrap">Amount (Rs.)</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">Status / UTR</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">5-Yr Rule</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRows.map((r, i) => {
                    const badge = STATUS_BADGE_MAP[r.eligibilityStatus];
                    return (
                      <tr
                        key={r.claimId}
                        onClick={() => onSelectClaim?.(r.claimId)}
                        className={`hover:bg-slate-50/80 ${onSelectClaim ? 'cursor-pointer' : ''} ${
                          r.eligibilityStatus === 'repeat_flag' ? 'bg-rose-50/40' : ''
                        }`}
                      >
                        <td className="py-2 px-2.5 text-center text-slate-500 font-mono">{i + 1}</td>
                        <td className="py-2 px-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {r.serialNumber}
                        </td>
                        <td className="py-2 px-2.5">
                          <div className="font-mono text-slate-800">{r.ipNumber}</div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[180px]">{r.ipName}</div>
                        </td>
                        <td className="py-2 px-2.5">
                          <div className="font-medium text-slate-800">{r.relationText}</div>
                          {r.patientName && (
                            <div className="text-[11px] text-slate-500">{r.patientName}</div>
                          )}
                        </td>
                        <td className="py-2 px-2.5 font-mono text-slate-700 whitespace-nowrap">
                          {r.claimDateDisplay}
                          {r.priorPaperDateDisplay && (
                            <div className="text-[10px] text-amber-700">Old: {r.priorPaperDateDisplay}</div>
                          )}
                        </td>
                        <td className="py-2 px-2.5 font-mono whitespace-nowrap">
                          <div className="font-semibold text-slate-900">{r.nextEligibleDisplay}</div>
                          {r.daysRemaining > 0 && (
                            <div className="text-[10px] text-slate-500">{r.daysRemaining}d left</div>
                          )}
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono whitespace-nowrap">
                          <div className="font-semibold text-slate-900">{formatRs(r.claimedAmount)}</div>
                          {r.status === 'settled' && r.sanctionedAmount > 0 && (
                            <div className="text-[10px] text-emerald-700">Paid: {formatRs(r.sanctionedAmount)}</div>
                          )}
                        </td>
                        <td className="py-2 px-2.5 whitespace-nowrap">
                          <div className="text-slate-800">{r.statusLabel}</div>
                          {r.utrNumber && (
                            <div className="text-[10px] font-mono text-slate-500">{r.utrNumber}</div>
                          )}
                        </td>
                        <td className="py-2 px-2.5">
                          <span className={`inline-block px-2 py-0.5 text-[10px] font-semibold rounded border whitespace-nowrap ${badge.cls}`}>
                            {badge.label}
                          </span>
                          {r.repeatWithSerials.length > 0 && (
                            <div className="text-[10px] font-mono text-rose-800 mt-0.5">
                              With: {r.repeatWithSerials.join(', ')}
                            </div>
                          )}
                          {r.overrideReason && (
                            <div className="text-[10px] text-amber-800 mt-0.5 max-w-[180px] truncate" title={r.overrideReason}>
                              Override: {r.overrideReason}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden space-y-2">
              {filteredRows.map((r) => {
                const badge = STATUS_BADGE_MAP[r.eligibilityStatus];
                return (
                  <div
                    key={r.claimId}
                    onClick={() => onSelectClaim?.(r.claimId)}
                    className={`p-3 rounded-lg border text-xs space-y-1.5 ${
                      r.eligibilityStatus === 'repeat_flag'
                        ? 'bg-rose-50/50 border-rose-300'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-mono font-bold text-slate-900">{r.serialNumber}</span>
                        <span className="mx-1.5 text-slate-400">·</span>
                        <span className="font-mono text-slate-700">IP {r.ipNumber}</span>
                      </div>
                      <span className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border whitespace-nowrap ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>
                    <div className="text-slate-800 font-medium">
                      {r.ipName} — {r.relationText}
                      {r.patientName ? ` (${r.patientName})` : ''}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 font-mono">
                      <span>Claim: {r.claimDateDisplay}</span>
                      <span className="font-semibold text-slate-900">Next: {r.nextEligibleDisplay}</span>
                      <span>Rs. {formatRs(r.claimedAmount)}</span>
                    </div>
                    {r.repeatWithSerials.length > 0 && (
                      <div className="text-[11px] font-semibold text-rose-800">
                        Repeat within 5 yrs of: {r.repeatWithSerials.join(', ')}
                      </div>
                    )}
                    {r.overrideReason && (
                      <div className="text-[11px] text-amber-800">Override: {r.overrideReason}</div>
                    )}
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
                Print Spectacles 5-Year Register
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
                <label className="block font-medium text-slate-700 mb-1">Paper Size</label>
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
                <label className="block font-medium text-slate-700 mb-1">Orientation</label>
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
                Uses Chrome-safe 5 mm side margins and prints the currently filtered {filteredRows.length} Spectacles record(s). Chrome tip: Enable <strong>Background graphics</strong> · Margins: <strong>Default</strong>.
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
                className="px-4 py-1.5 text-xs font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 inline-flex items-center gap-1.5"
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
          <div id="spectacles-register-print-portal" className="hidden print:block p-1 text-slate-900">
            <div className="flex items-start justify-between gap-2 border-b-2 border-slate-900 pb-1.5 mb-2">
              <div className="min-w-0 flex-1">
                <OfficeLetterhead compact lang="both" printCompact />
              </div>
              <div className="text-right shrink-0 max-w-[42%] leading-tight">
                <div className="text-[10px] font-bold uppercase text-slate-900">
                  Spectacles 5-Year Eligibility Register
                </div>
                <div className="text-[8px] text-slate-600 mt-0.5">
                  Rule: Once every 5 years per IP &amp; family member
                </div>
                <div className="text-[8px] text-slate-700 mt-0.5">
                  Total: {filteredRows.length} · Repeat Flags: {register.repeatFlagCount} · Settled: Rs. {formatRs(register.totalSettled)}
                </div>
              </div>
            </div>
            <table className="w-full border-collapse text-[9px]">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-400 px-1 py-1">#</th>
                  <th className="border border-slate-400 px-1 py-1">Bill S.No</th>
                  <th className="border border-slate-400 px-1 py-1">IP Number</th>
                  <th className="border border-slate-400 px-1 py-1">IP Name</th>
                  <th className="border border-slate-400 px-1 py-1">Member</th>
                  <th className="border border-slate-400 px-1 py-1">Claim Date</th>
                  <th className="border border-slate-400 px-1 py-1">Next Eligible</th>
                  <th className="border border-slate-400 px-1 py-1 text-right">Claim (Rs.)</th>
                  <th className="border border-slate-400 px-1 py-1">Status / UTR</th>
                  <th className="border border-slate-400 px-1 py-1">5-Yr Check</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((r, idx) => (
                  <tr key={r.claimId}>
                    <td className="border border-slate-300 px-1 py-0.5 text-center">{idx + 1}</td>
                    <td className="border border-slate-300 px-1 py-0.5 font-mono">{r.serialNumber}</td>
                    <td className="border border-slate-300 px-1 py-0.5 font-mono">{r.ipNumber}</td>
                    <td className="border border-slate-300 px-1 py-0.5">{r.ipName}</td>
                    <td className="border border-slate-300 px-1 py-0.5">
                      {r.relationText}
                      {r.patientName ? ` (${r.patientName})` : ''}
                    </td>
                    <td className="border border-slate-300 px-1 py-0.5 font-mono">{r.claimDateDisplay}</td>
                    <td className="border border-slate-300 px-1 py-0.5 font-mono font-semibold">{r.nextEligibleDisplay}</td>
                    <td className="border border-slate-300 px-1 py-0.5 font-mono text-right">{formatRs(r.claimedAmount)}</td>
                    <td className="border border-slate-300 px-1 py-0.5">
                      {r.statusLabel}
                      {r.utrNumber ? ` · ${r.utrNumber}` : ''}
                    </td>
                    <td className="border border-slate-300 px-1 py-0.5">
                      {STATUS_BADGE_MAP[r.eligibilityStatus].label}
                      {r.repeatWithSerials.length > 0 ? ` (${r.repeatWithSerials.join(',')})` : ''}
                    </td>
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
