import React, { useEffect, useMemo, useState } from 'react';
import { useNudi } from '../contexts/NudiContext';
import { createPortal } from 'react-dom';
import { OfficeLetterhead } from './OfficeLetterhead';
import {
  Building2,
  Download,
  Printer,
  Search,
  X,
} from 'lucide-react';
import {
  formatRs,
  OFFICE_INFO,
  ReimbursementClaim,
  StaffPublic,
} from '../types/claims';
import {
  buildMsSanctionRegister,
  formatIsoDdMmYyyy,
  MsRegisterFilter,
} from '../utils/msSanction';
import {
  attachSafePrintCleanup,
  buildPrintPageStyle,
  clearDynamicPrintPageStyle,
  PAPER_SIZE_OPTIONS,
  setTempPrintTitle,
} from '../utils/printLayout';
import type { PaperSizeOption } from '../services/reportExportService';
import { MsSanctionModal } from './MsSanctionModal';

interface MsSanctionReportSectionProps {
  claims: ReimbursementClaim[];
  periodClaims?: ReimbursementClaim[];
  periodLabel?: string;
  actor?: StaffPublic;
  onClaimUpdated?: () => void;
  onSelectClaim?: (claimId: string) => void;
}

const STATE_BADGE: Record<
  Exclude<MsRegisterFilter, 'all'>,
  { label: string; cls: string }
> = {
  not_sent: {
    label: 'Not Sent to MS',
    cls: 'bg-slate-100 text-slate-800 border-slate-300',
  },
  pending: {
    label: 'Pending with MS',
    cls: 'bg-amber-100 text-amber-900 border-amber-300',
  },
  approved: {
    label: 'MS Approved',
    cls: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
  objection: {
    label: 'MS Objection',
    cls: 'bg-rose-100 text-rose-900 border-rose-300',
  },
};

export const MsSanctionReportSection: React.FC<MsSanctionReportSectionProps> = ({
  claims,
  periodClaims,
  periodLabel,
  actor,
  onClaimUpdated,
  onSelectClaim,
}) => {
  const { bi } = useNudi();
  const [scopeMode, setScopeMode] = useState<'all' | 'period'>('all');
  const [filterMode, setFilterMode] = useState<MsRegisterFilter>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [editingClaim, setEditingClaim] = useState<ReimbursementClaim | null>(null);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [paperSize, setPaperSize] = useState<PaperSizeOption>('a4');
  const [orientation, setOrientation] = useState<'landscape' | 'portrait'>('landscape');
  const [exportingExcel, setExportingExcel] = useState(false);

  const scopedClaims =
    scopeMode === 'period' && periodClaims ? periodClaims : claims;
  const summary = useMemo(() => buildMsSanctionRegister(scopedClaims), [scopedClaims]);

  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return summary.rows.filter((r) => {
      if (filterMode !== 'all' && r.state !== filterMode) return false;
      if (!q) return true;
      return (
        r.claim.serialNumber.toLowerCase().includes(q) ||
        r.claim.insuredNumber.toLowerCase().includes(q) ||
        r.claim.insuredFullName.toLowerCase().includes(q) ||
        (r.ms?.dispatchRef || '').toLowerCase().includes(q) ||
        (r.ms?.remarks || '').toLowerCase().includes(q)
      );
    });
  }, [summary.rows, filterMode, searchTerm]);

  useEffect(() => {
    const handleAfterPrint = () => {
      document.body.classList.remove('printing-ms-sanction');
      clearDynamicPrintPageStyle();
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('afterprint', handleAfterPrint);
      document.body.classList.remove('printing-ms-sanction');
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
    document.body.classList.add('printing-ms-sanction');
    const restoreTitle = setTempPrintTitle('MS-Sanction-Above-10k-Register');
    attachSafePrintCleanup(() => {
      restoreTitle();
      document.body.classList.remove('printing-ms-sanction');
      clearDynamicPrintPageStyle();
    });
    try {
      window.print();
    } catch {
      restoreTitle();
      document.body.classList.remove('printing-ms-sanction');
      clearDynamicPrintPageStyle();
    }
  };

  const handleExportExcel = async () => {
    setExportingExcel(true);
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();
      const header = [
        [`${OFFICE_INFO.dispensary} — MS SANCTION (> Rs. 10,000) REGISTER`],
        [`Medical Superintendent, ESI Hospital, Mysore | Total: ${summary.totalCount} | Pending: ${summary.pendingCount} | Not Sent: ${summary.notSentCount} | Approved: ${summary.approvedCount} (Rs. ${summary.totalApprovedAmount.toFixed(2)}) | Objection: ${summary.objectionCount}`],
        [],
        [
          'S.No',
          'Bill S.No',
          'Received Date',
          'IP Number',
          'IP Name',
          'Bill Type',
          'Claimed (Rs.)',
          'Sent to MS Date',
          'Dispatch Ref',
          'MS Decision',
          'Return / Obj Date',
          'Days at Hospital',
          'MS Approved (Rs.)',
          'Remarks / Objection Reason',
        ],
      ];
      const rows = filteredRows.map((r, i) => [
        i + 1,
        r.claim.serialNumber,
        r.claim.receivedDate,
        r.claim.insuredNumber,
        r.claim.insuredFullName,
        r.claim.billType || 'Medicine',
        Number((Number(r.claim.claimedAmount) || 0).toFixed(2)),
        r.ms?.sentDateIso ? formatIsoDdMmYyyy(r.ms.sentDateIso) : '',
        r.ms?.dispatchRef || '',
        STATE_BADGE[r.state].label,
        r.ms?.returnDateIso ? formatIsoDdMmYyyy(r.ms.returnDateIso) : '',
        r.daysAtHospital !== null ? r.daysAtHospital : '',
        r.state === 'approved' ? Number(r.effectiveApprovedAmount.toFixed(2)) : '',
        r.ms?.remarks || '',
      ]);
      const ws = XLSX.utils.aoa_to_sheet([...header, ...rows]);
      ws['!cols'] = [
        { wch: 6 },
        { wch: 14 },
        { wch: 12 },
        { wch: 14 },
        { wch: 24 },
        { wch: 18 },
        { wch: 13 },
        { wch: 14 },
        { wch: 16 },
        { wch: 16 },
        { wch: 14 },
        { wch: 12 },
        { wch: 14 },
        { wch: 36 },
      ];
      XLSX.utils.book_append_sheet(wb, ws, 'MS Sanction >10k');
      XLSX.writeFile(
        wb,
        `MS_Sanction_Above_10k_${new Date().toISOString().slice(0, 10)}.xlsx`
      );
    } finally {
      setExportingExcel(false);
    }
  };

  return (
    <section className="bg-white border border-amber-200 rounded-xl overflow-hidden">
      <div className="px-3.5 py-3 sm:px-5 sm:py-4 bg-amber-50/70 border-b border-amber-200 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xs sm:text-sm font-bold text-amber-950 flex items-center gap-1.5">
            <Building2 className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              {bi('MS Sanction Register — Above Rs. 10,000', 'MS ಮಂಜೂರಾತಿ ರಿಜಿಸ್ಟರ್ — ರೂ. 10,000 ಮೇಲ್ಪಟ್ಟವು')} ({summary.totalCount})
            </span>
          </h2>
          <p className="mt-0.5 text-[11px] sm:text-xs text-amber-900/80">
            {bi(
              'Track bills sent to Medical Superintendent, ESI Hospital, Mysore — Sent Date, Return/Approved Date, Approved ₹, or Objection Date.',
              'ವೈದ್ಯಕೀಯ ಅಧೀಕ್ಷಕರು, ESI ಆಸ್ಪತ್ರೆ, ಮೈಸೂರು ಅವರಿಗೆ ಕಳುಹಿಸಿದ ಬಿಲ್‌ಗಳ ಕಳುಹಿಸಿದ/ಅನುಮೋದನೆ/ಆಕ್ಷೇಪಣೆ ದಿನಾಂಕ ಮತ್ತು ಮೊತ್ತ.'
            )}
          </p>
        </div>
        <div className="no-print flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPrintModal(true)}
            className="px-2.5 py-1.5 text-[11px] font-semibold text-amber-950 bg-white border border-amber-300 rounded-lg hover:bg-amber-50 inline-flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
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
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-[10px] font-semibold text-slate-600 uppercase">Total &gt; ₹10k</div>
            <div className="text-base font-bold font-mono text-slate-900">{summary.totalCount}</div>
            <div className="text-[10px] font-mono text-slate-600">₹{formatRs(summary.totalClaimed)}</div>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-100/70 border border-slate-300">
            <div className="text-[10px] font-semibold text-slate-700 uppercase">Not Sent</div>
            <div className="text-base font-bold font-mono text-slate-900">{summary.notSentCount}</div>
          </div>
          <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200">
            <div className="text-[10px] font-semibold text-amber-800 uppercase">Pending with MS</div>
            <div className="text-base font-bold font-mono text-amber-950">{summary.pendingCount}</div>
            <div className="text-[10px] text-amber-800">
              {summary.avgDaysAtHospital !== null ? `Avg ${summary.avgDaysAtHospital}d at hosp.` : 'Awaiting return'}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
            <div className="text-[10px] font-semibold text-emerald-800 uppercase">MS Approved</div>
            <div className="text-base font-bold font-mono text-emerald-950">{summary.approvedCount}</div>
            <div className="text-[10px] font-mono text-emerald-800">₹{formatRs(summary.totalApprovedAmount)}</div>
          </div>
          <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200">
            <div className="text-[10px] font-semibold text-rose-800 uppercase">MS Objection</div>
            <div className="text-base font-bold font-mono text-rose-950">{summary.objectionCount}</div>
            <div className="text-[10px] font-mono text-rose-800">₹{formatRs(summary.totalObjectionAmount)}</div>
          </div>
        </div>

        <div className="no-print flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {periodClaims && (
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
                      ? 'bg-amber-700 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {periodLabel ? `Period` : 'Active Period'}
                </button>
              </div>
            )}
            {(
              [
                ['all', `All (${summary.totalCount})`],
                ['pending', `Pending MS (${summary.pendingCount})`],
                ['not_sent', `Not Sent (${summary.notSentCount})`],
                ['approved', `Approved (${summary.approvedCount})`],
                ['objection', `Objection (${summary.objectionCount})`],
              ] as Array<[MsRegisterFilter, string]>
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilterMode(k)}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border whitespace-nowrap ${
                  filterMode === k
                    ? 'bg-slate-900 text-white border-slate-900'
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
              placeholder="Search S.No, IP, Ref, Remarks..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/20 focus:border-amber-700"
            />
          </div>
        </div>

        {filteredRows.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
            No Above Rs. 10,000 bills match this filter.
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2 px-2.5 text-center w-9">#</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">Bill S.No</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">IP / Name</th>
                    <th className="py-2 px-2.5 text-right whitespace-nowrap">Claim (₹)</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">Sent Date</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">Return / Obj Date</th>
                    <th className="py-2 px-2.5 text-right whitespace-nowrap">Days</th>
                    <th className="py-2 px-2.5 text-right whitespace-nowrap">MS Appr. (₹)</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">Status</th>
                    <th className="py-2 px-2.5 text-right whitespace-nowrap no-print">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRows.map((r, i) => {
                    const badge = STATE_BADGE[r.state];
                    return (
                      <tr key={r.claim.id} className="hover:bg-slate-50">
                        <td className="py-2 px-2.5 text-center font-mono text-slate-500">{i + 1}</td>
                        <td
                          onClick={() => onSelectClaim?.(r.claim.id)}
                          className={`py-2 px-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap ${onSelectClaim ? 'cursor-pointer hover:underline' : ''}`}
                        >
                          {r.claim.serialNumber}
                          <div className="text-[10px] font-normal text-slate-500">{r.claim.receivedDate}</div>
                        </td>
                        <td className="py-2 px-2.5">
                          <div className="font-mono text-slate-800">{r.claim.insuredNumber}</div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[180px]">{r.claim.insuredFullName}</div>
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono text-slate-800 whitespace-nowrap">
                          {formatRs(r.claim.claimedAmount)}
                        </td>
                        <td className="py-2 px-2.5 font-mono text-slate-700 whitespace-nowrap">
                          {r.ms?.sentDateIso ? formatIsoDdMmYyyy(r.ms.sentDateIso) : '—'}
                          {r.ms?.dispatchRef && (
                            <div className="text-[10px] text-slate-500">{r.ms.dispatchRef}</div>
                          )}
                        </td>
                        <td className="py-2 px-2.5 font-mono text-slate-700 whitespace-nowrap">
                          {r.ms?.returnDateIso ? formatIsoDdMmYyyy(r.ms.returnDateIso) : '—'}
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono text-slate-700 whitespace-nowrap">
                          {r.daysAtHospital !== null ? `${r.daysAtHospital}d` : '—'}
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono font-bold text-emerald-900 whitespace-nowrap">
                          {r.state === 'approved' ? formatRs(r.effectiveApprovedAmount) : '—'}
                        </td>
                        <td className="py-2 px-2.5">
                          <span className={`inline-block px-2 py-0.5 text-[10px] font-semibold rounded border whitespace-nowrap ${badge.cls}`}>
                            {badge.label}
                          </span>
                          {r.ms?.remarks && (
                            <div className="text-[10px] text-slate-500 mt-0.5 max-w-[160px] truncate" title={r.ms.remarks}>
                              {r.ms.remarks}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-2.5 text-right no-print">
                          {actor && (actor.role === 'admin' || actor.role === 'casework' || actor.role === 'pharmacist' || actor.roles?.some((rl) => rl === 'admin' || rl === 'casework' || rl === 'pharmacist')) ? (
                            <button
                              type="button"
                              onClick={() => setEditingClaim(r.claim)}
                              className="px-2 py-1 text-[10.5px] font-semibold text-amber-900 bg-amber-50 border border-amber-300 rounded hover:bg-amber-100 whitespace-nowrap"
                            >
                              Update
                            </button>
                          ) : (
                            <span className="text-[10px] text-slate-400">View</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="md:hidden space-y-2">
              {filteredRows.map((r) => {
                const badge = STATE_BADGE[r.state];
                return (
                  <div key={r.claim.id} className="p-3 rounded-lg border border-slate-200 bg-white text-xs space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-mono font-bold text-slate-900">{r.claim.serialNumber}</span>
                      <span className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>
                    <div className="text-slate-800 font-medium">
                      {r.claim.insuredFullName} · IP <span className="font-mono">{r.claim.insuredNumber}</span>
                    </div>
                    <div className="flex flex-wrap justify-between gap-2 text-[11px] font-mono text-slate-600">
                      <span>Sent: {r.ms?.sentDateIso ? formatIsoDdMmYyyy(r.ms.sentDateIso) : '—'}</span>
                      <span>Return: {r.ms?.returnDateIso ? formatIsoDdMmYyyy(r.ms.returnDateIso) : '—'}</span>
                      <span>₹{formatRs(r.claim.claimedAmount)}</span>
                    </div>
                    {actor && (actor.role === 'admin' || actor.role === 'casework' || actor.role === 'pharmacist' || actor.roles?.some((rl) => rl === 'admin' || rl === 'casework' || rl === 'pharmacist')) && (
                      <button
                        type="button"
                        onClick={() => setEditingClaim(r.claim)}
                        className="w-full py-1.5 text-[11px] font-semibold text-amber-950 bg-amber-50 border border-amber-300 rounded-lg"
                      >
                        Update MS Sanction
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {editingClaim && actor && (
        <MsSanctionModal
          claim={editingClaim}
          actor={actor}
          onSaved={() => {
            setEditingClaim(null);
            onClaimUpdated?.();
          }}
          onClose={() => setEditingClaim(null)}
        />
      )}

      {showPrintModal && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Print MS Sanction Register (&gt; Rs. 10,000)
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
                Uses Chrome-safe 5 mm side margins. Prints {filteredRows.length} Above Rs. 10,000 record(s). Chrome tip: Enable <strong>Background graphics</strong> · Margins: <strong>Default</strong>.
              </p>
            </div>
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPrintModal(false)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                Close
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-amber-700 rounded-lg hover:bg-amber-800 inline-flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Now</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {showPrintModal &&
        createPortal(
          <div id="ms-sanction-print-portal" className="hidden print:block p-1 text-slate-900">
            <div className="flex items-start justify-between gap-2 border-b-2 border-slate-900 pb-1.5 mb-2">
              <div className="min-w-0 flex-1">
                <OfficeLetterhead compact lang="both" printCompact />
              </div>
              <div className="text-right shrink-0 max-w-[42%] leading-tight">
                <div className="text-[10px] font-bold uppercase text-slate-900">
                  MS Sanction Tracking Register (&gt; Rs. 10,000)
                </div>
                <div className="text-[8.5px] font-semibold text-slate-700">
                  ESI Hospital, Mysore
                </div>
                <div className="text-[8px] text-slate-600 mt-0.5">
                  Total: {filteredRows.length} · Pending: {summary.pendingCount} · Approved: {summary.approvedCount} (Rs. {formatRs(summary.totalApprovedAmount)}) · Objection: {summary.objectionCount}
                </div>
              </div>
            </div>
            <table className="w-full border-collapse text-[8.5px]">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-400 px-1 py-0.5">#</th>
                  <th className="border border-slate-400 px-1 py-0.5">Bill S.No</th>
                  <th className="border border-slate-400 px-1 py-0.5">IP / Name</th>
                  <th className="border border-slate-400 px-1 py-0.5 text-right">Claim (Rs.)</th>
                  <th className="border border-slate-400 px-1 py-0.5">Sent Date</th>
                  <th className="border border-slate-400 px-1 py-0.5">Return / Obj Date</th>
                  <th className="border border-slate-400 px-1 py-0.5 text-right">Days</th>
                  <th className="border border-slate-400 px-1 py-0.5 text-right">MS Appr. (Rs.)</th>
                  <th className="border border-slate-400 px-1 py-0.5">Status / Remarks</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((r, i) => (
                  <tr key={r.claim.id}>
                    <td className="border border-slate-300 px-1 py-0.5 text-center">{i + 1}</td>
                    <td className="border border-slate-300 px-1 py-0.5 font-mono">{r.claim.serialNumber}</td>
                    <td className="border border-slate-300 px-1 py-0.5">{r.claim.insuredNumber} · {r.claim.insuredFullName}</td>
                    <td className="border border-slate-300 px-1 py-0.5 text-right font-mono">{formatRs(r.claim.claimedAmount)}</td>
                    <td className="border border-slate-300 px-1 py-0.5 font-mono">{r.ms?.sentDateIso ? formatIsoDdMmYyyy(r.ms.sentDateIso) : '—'}</td>
                    <td className="border border-slate-300 px-1 py-0.5 font-mono">{r.ms?.returnDateIso ? formatIsoDdMmYyyy(r.ms.returnDateIso) : '—'}</td>
                    <td className="border border-slate-300 px-1 py-0.5 text-right font-mono">{r.daysAtHospital !== null ? `${r.daysAtHospital}d` : '—'}</td>
                    <td className="border border-slate-300 px-1 py-0.5 text-right font-mono font-bold">{r.state === 'approved' ? formatRs(r.effectiveApprovedAmount) : '—'}</td>
                    <td className="border border-slate-300 px-1 py-0.5">
                      {STATE_BADGE[r.state].label}
                      {r.ms?.remarks ? ` · ${r.ms.remarks}` : ''}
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
