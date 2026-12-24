import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileSpreadsheet, Printer, X } from 'lucide-react';
import { useConfirm } from '../contexts/ConfirmContext';
import {
  OrientationOption,
  PaperSizeOption,
} from '../services/reportExportService';
import {
  formatDdMmYyyy,
  formatRs,
  IpBankAccount,
  OFFICE_INFO,
  ReimbursementClaim,
  STATUS_LABELS,
} from '../types/claims';
import {
  buildPrintPageStyle,
  clearDynamicPrintPageStyle,
  DUPLEX_EDGE_OPTIONS,
  DuplexEdgeOption,
  getDuplexEdgeLabel,
  getPrintSheetScale,
  PRINT_CELL_WRAP,
  PRINT_NUM_WRAP,
} from '../utils/printLayout';

interface ReceivedPersonsPrintModalProps {
  claims: ReimbursementClaim[];
  bankMap?: Record<string, IpBankAccount>;
  title?: string;
  periodLabel?: string;
  initialPaperSize?: PaperSizeOption;
  initialOrientation?: OrientationOption;
  onClose: () => void;
}

export function getRoutingLabel(c: ReimbursementClaim): string {
  if (c.pharmacistUsername) return `@${c.pharmacistUsername}`;
  if (c.assignedCaseworkUsername)
    return `Sent to @${c.assignedCaseworkUsername}`;
  if (c.sentToCasework) return 'VERIFIER';
  return 'Case Worker';
}

const COL_WIDTHS_PORTRAIT = [
  '3%', // #
  '8%', // S.No
  '8.5%', // Date
  '13.5%', // IP Name / Mobile
  '10%', // IP Number
  '10%', // Bill Type / Rel
  '15.5%', // Bank Details
  '10.5%', // Claim (Rs.)
  '10.5%', // Routing
  '10.5%', // Status
];

const COL_WIDTHS_LANDSCAPE = [
  '2.8%', // #
  '7.2%', // S.No
  '7.2%', // Date
  '13.5%', // IP Name / Mobile
  '9.5%', // IP Number
  '9.8%', // Bill Type / Rel
  '18.5%', // Bank Details
  '9.5%', // Claim (Rs.)
  '11%', // Routing
  '11%', // Status
];

export const ReceivedPersonsPrintModal: React.FC<
  ReceivedPersonsPrintModalProps
> = ({
  claims,
  bankMap = {},
  title = 'Received Persons & Bills List',
  periodLabel,
  initialPaperSize = 'a4',
  initialOrientation = 'landscape',
  onClose,
}) => {
  const confirmAction = useConfirm();
  const [paperSize, setPaperSize] =
    useState<PaperSizeOption>(initialPaperSize);
  const [orientation, setOrientation] =
    useState<OrientationOption>(initialOrientation);
  const [duplexEdge, setDuplexEdge] = useState<DuplexEdgeOption>('none');
  const pageStyleRef = useRef<HTMLStyleElement | null>(null);

  const scale = useMemo(
    () => getPrintSheetScale(paperSize, orientation, 'compact'),
    [paperSize, orientation]
  );
  const colWidths =
    orientation === 'portrait' ? COL_WIDTHS_PORTRAIT : COL_WIDTHS_LANDSCAPE;

  const totalClaimed = useMemo(
    () => claims.reduce((sum, c) => sum + (c.claimedAmount || 0), 0),
    [claims]
  );

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
      document.body.classList.remove('printing-a4-received-list');
      if (pageStyleRef.current) {
        pageStyleRef.current.remove();
        pageStyleRef.current = null;
      }
    };
  }, [onClose]);

  const handlePrintNow = async () => {
    const ok = await confirmAction({
      tone: 'print',
      title: 'Print Received Persons List?',
      message: 'Confirm printing the received bills register.',
      details: [
        { label: 'Records', value: String(claims.length) },
        {
          label: 'Paper / Layout',
          value: `${paperSize.toUpperCase()} (${orientation}) · ${getDuplexEdgeLabel(duplexEdge)}`,
        },
      ],
      confirmLabel: 'Print Now',
    });
    if (!ok) return;
    const previousTitle = document.title;
    const prevOverflow = document.body.style.overflow;
    document.title = `Received-Persons-Bills-List-${formatDdMmYyyy()}`;

    const styleId = 'dynamic-print-page-size';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = buildPrintPageStyle(
      paperSize,
      orientation,
      '8mm 5mm 6mm 5mm',
      7,
      duplexEdge
    );

    document.body.classList.remove(
      'printing-a7-ack',
      'printing-a4-report',
      'printing-a4-dc-bill',
      'printing-a4-grievance',
      'printing-a4-payment',
      'printing-a4-dc-bill-report',
      'printing-a4-grievance-report',
      'printing-a4-ip-bill-book'
    );
    document.body.style.overflow = 'visible';
    document.body.classList.add('printing-a4-received-list');

    const portalEl = document.getElementById('a4-received-list-print-portal');
    if (portalEl) {
      void portalEl.offsetHeight;
    }

    const cleanup = () => {
      document.title = previousTitle;
      document.body.classList.remove('printing-a4-received-list');
      document.body.style.overflow = prevOverflow;
      clearDynamicPrintPageStyle();
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);

    try {
      window.print();
    } catch {
      cleanup();
    }
  };

  const handleExportExcel = async () => {
    const ok = await confirmAction({
      tone: 'export',
      title: 'Export Received Persons Excel?',
      message:
        'Confirm exporting the received bills register as an Excel (.xlsx) file.',
      details: [{ label: 'Records', value: String(claims.length) }],
      confirmLabel: 'Export Excel',
    });
    if (!ok) return;
    const XLSX = await import('xlsx');
    const headers = [
      'SL No',
      'S.No / FY',
      'Date',
      'Insured Person (IP)',
      'Mobile',
      'IP Number',
      'Relation',
      'Bill Type',
      'Account Number',
      'Bank Name',
      'IFSC Code',
      'Claim Amount (Rs.)',
      'Case Work Routing',
      'Status',
    ];
    const rows = claims.map((c, idx) => {
      const linked = bankMap[c.ipKey];
      return [
        idx + 1,
        c.serialNumber,
        c.receivedDate,
        c.insuredFullName,
        c.mobileNumber || '—',
        c.insuredNumber,
        c.patientRelation || 'Self',
        c.billType || 'Medicine',
        linked?.accountNumber || c.accountNumber || '—',
        linked?.bankName || c.bankName || '—',
        linked?.ifscCode || c.ifscCode || '—',
        Number((c.claimedAmount || 0).toFixed(2)),
        getRoutingLabel(c),
        STATUS_LABELS[c.status],
      ];
    });
    const aoa = [
      [OFFICE_INFO.government],
      [OFFICE_INFO.title],
      [`${OFFICE_INFO.dispensary} · ${OFFICE_INFO.address}`],
      [periodLabel ? `${title} — ${periodLabel}` : title],
      [],
      headers,
      ...rows,
      [],
      [
        'TOTAL',
        `${claims.length} Bills`,
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        Number(totalClaimed.toFixed(2)),
        '',
        '',
      ],
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 6 },
      { wch: 13 },
      { wch: 12 },
      { wch: 22 },
      { wch: 13 },
      { wch: 14 },
      { wch: 11 },
      { wch: 18 },
      { wch: 18 },
      { wch: 18 },
      { wch: 13 },
      { wch: 14 },
      { wch: 18 },
      { wch: 15 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Received Persons & Bills');
    XLSX.writeFile(wb, `received-persons-bills-${formatDdMmYyyy()}.xlsx`);
  };

  const renderPrintContent = () => (
    <div className="bg-white text-black w-full box-border">
      {/* Compact Official Header */}
      <div
        className={`flex items-start justify-between gap-2 border-b-2 border-slate-900 ${scale.headerPad}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <img
            src={OFFICE_INFO.logoPath}
            alt="ESIS Logo"
            referrerPolicy="no-referrer"
            className={`${scale.logoSize} object-contain shrink-0`}
          />
          <div className="min-w-0">
            <p className={`${scale.govText} font-semibold text-slate-700 leading-tight`}>
              {OFFICE_INFO.government}
            </p>
            <p className={`${scale.titleText} font-bold text-slate-900 uppercase leading-tight`}>
              {OFFICE_INFO.title}
            </p>
            <p className={`${scale.subTitleText} font-semibold text-slate-800 uppercase leading-tight`}>
              {OFFICE_INFO.dispensary}
            </p>
            <p className={`${scale.metaText} text-slate-600 uppercase leading-tight`}>
              {OFFICE_INFO.address}
            </p>
          </div>
        </div>
        <div className={`text-right shrink-0 max-w-[38%] leading-tight ${scale.metaText}`}>
          <p className={`${scale.subTitleText} font-bold text-slate-900 uppercase`}>
            {title}
          </p>
          {periodLabel && <p className="text-slate-700">{periodLabel}</p>}
          <p className="text-slate-600">
            Bills: {claims.length} · {paperSize.toUpperCase()} ({orientation})
          </p>
          <p className="text-slate-600">Printed: {formatDdMmYyyy()}</p>
        </div>
      </div>

      {/* Compressed Full-Wrap Table */}
      <table
        className={`w-full table-fixed border-collapse border border-slate-700 ${scale.tableText}`}
      >
        <colgroup>
          {colWidths.map((w, i) => (
            <col key={i} style={{ width: w }} />
          ))}
        </colgroup>
        <thead>
          <tr className="bg-slate-900 text-white">
            <th className={`${scale.headPad} border border-slate-700 text-center ${PRINT_CELL_WRAP}`}>
              #
            </th>
            <th className={`${scale.headPad} border border-slate-700 text-left ${PRINT_CELL_WRAP}`}>
              S.No
            </th>
            <th className={`${scale.headPad} border border-slate-700 text-left ${PRINT_CELL_WRAP}`}>
              Date
            </th>
            <th className={`${scale.headPad} border border-slate-700 text-left ${PRINT_CELL_WRAP}`}>
              Insured Person / Mobile
            </th>
            <th className={`${scale.headPad} border border-slate-700 text-left ${PRINT_CELL_WRAP}`}>
              IP No.
            </th>
            <th className={`${scale.headPad} border border-slate-700 text-left ${PRINT_CELL_WRAP}`}>
              Bill Type / Rel.
            </th>
            <th className={`${scale.headPad} border border-slate-700 text-left ${PRINT_CELL_WRAP}`}>
              Bank Details
            </th>
            <th className={`${scale.headPad} border border-slate-700 text-right ${PRINT_CELL_WRAP}`}>
              Claim (Rs.)
            </th>
            <th className={`${scale.headPad} border border-slate-700 text-left ${PRINT_CELL_WRAP}`}>
              Routing
            </th>
            <th className={`${scale.headPad} border border-slate-700 text-left ${PRINT_CELL_WRAP}`}>
              Status
            </th>
          </tr>
        </thead>
        <tbody>
          {claims.length === 0 ? (
            <tr>
              <td
                colSpan={10}
                className="p-4 border border-slate-400 text-center text-slate-600"
              >
                No received bills to print.
              </td>
            </tr>
          ) : (
            claims.map((c, idx) => {
              const linked = bankMap[c.ipKey];
              const accNo = linked?.accountNumber || c.accountNumber || '—';
              const bankName = linked?.bankName || c.bankName || '—';
              const ifsc = linked?.ifscCode || c.ifscCode || '—';
              return (
                <tr
                  key={`rp-prt-${c.id}`}
                  className="odd:bg-white even:bg-slate-50"
                >
                  <td className={`${scale.cellPad} border border-slate-400 text-center ${PRINT_NUM_WRAP}`}>
                    {idx + 1}
                  </td>
                  <td className={`${scale.cellPad} border border-slate-400 font-semibold ${PRINT_NUM_WRAP}`}>
                    {c.serialNumber}
                  </td>
                  <td className={`${scale.cellPad} border border-slate-400 ${PRINT_NUM_WRAP}`}>
                    {c.receivedDate}
                  </td>
                  <td className={`${scale.cellPad} border border-slate-400 ${PRINT_CELL_WRAP}`}>
                    <div className="font-semibold break-words [overflow-wrap:anywhere]">
                      {c.insuredFullName}
                    </div>
                    <div className="font-mono text-slate-600 break-all">
                      {c.mobileNumber || '—'}
                    </div>
                  </td>
                  <td className={`${scale.cellPad} border border-slate-400 font-semibold ${PRINT_NUM_WRAP}`}>
                    {c.insuredNumber}
                  </td>
                  <td className={`${scale.cellPad} border border-slate-400 ${PRINT_CELL_WRAP}`}>
                    <div className="break-words [overflow-wrap:anywhere]">
                      {c.billType || 'Medicine'}
                    </div>
                    <div className="text-slate-600 break-words [overflow-wrap:anywhere]">
                      {c.patientRelation || 'Self'}
                    </div>
                  </td>
                  <td className={`${scale.cellPad} border border-slate-400 ${PRINT_CELL_WRAP}`}>
                    <div className="font-mono font-semibold break-all">
                      {accNo}
                    </div>
                    <div className="break-words [overflow-wrap:anywhere]">
                      {bankName}
                    </div>
                    <div className="font-mono text-slate-700 break-all">
                      {ifsc}
                    </div>
                  </td>
                  <td className={`${scale.cellPad} border border-slate-400 text-right font-semibold ${PRINT_NUM_WRAP}`}>
                    {formatRs(c.claimedAmount)}
                  </td>
                  <td className={`${scale.cellPad} border border-slate-400 ${PRINT_CELL_WRAP}`}>
                    {getRoutingLabel(c)}
                  </td>
                  <td className={`${scale.cellPad} border border-slate-400 ${PRINT_CELL_WRAP}`}>
                    {STATUS_LABELS[c.status]}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
        <tfoot>
          <tr className="bg-slate-100 font-bold">
            <td
              colSpan={7}
              className={`${scale.headPad} border border-slate-700 text-right ${PRINT_CELL_WRAP}`}
            >
              GRAND TOTAL ({claims.length} Bills)
            </td>
            <td
              className={`${scale.headPad} border border-slate-700 text-right ${PRINT_NUM_WRAP}`}
            >
              {formatRs(totalClaimed)}
            </td>
            <td colSpan={2} className={`${scale.headPad} border border-slate-700`} />
          </tr>
        </tfoot>
      </table>

      <div
        className={`${scale.sigMarginTop} pt-2 grid grid-cols-3 gap-4 text-slate-800 print-break-avoid ${scale.sigText}`}
      >
        <div>
          <p className="border-t border-slate-500 pt-1 font-semibold">
            Case Worker
          </p>
        </div>
        <div>
          <p className="border-t border-slate-500 pt-1 font-semibold">
            VERIFIER
          </p>
        </div>
        <div className="text-right">
          <p className="border-t border-slate-500 pt-1 font-semibold">
            Administrative Insurance Medical Officer
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Print Preview — ${title}`}
          className="no-print fixed inset-0 z-50 bg-slate-900/70 flex flex-col p-2 sm:p-5"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <div className="w-full max-w-6xl mx-auto bg-white rounded-xl shadow-2xl border border-slate-300 flex flex-col max-h-full overflow-hidden">
            <div className="px-3 py-2.5 sm:px-4 sm:py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                  Print Preview — {title}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {claims.length} bill{claims.length === 1 ? '' : 's'} · Rs.{' '}
                  {formatRs(totalClaimed)} · {paperSize.toUpperCase()} (
                  {orientation})
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <select
                  value={paperSize}
                  onChange={(e) =>
                    setPaperSize(e.target.value as PaperSizeOption)
                  }
                  aria-label="Preview paper size"
                  className="px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                >
                  <option value="a4">A4 Paper</option>
                  <option value="legal">Legal Paper</option>
                  <option value="a5">A5 Paper</option>
                  <option value="letter">Letter Paper</option>
                </select>
                <select
                  value={orientation}
                  onChange={(e) =>
                    setOrientation(e.target.value as OrientationOption)
                  }
                  aria-label="Preview orientation"
                  className="px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                >
                  <option value="landscape">Landscape</option>
                  <option value="portrait">Portrait</option>
                </select>
                <select
                  value={duplexEdge}
                  onChange={(e) =>
                    setDuplexEdge(e.target.value as DuplexEdgeOption)
                  }
                  aria-label="Preview duplex edge binding"
                  className="px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                >
                  {DUPLEX_EDGE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => void handleExportExcel()}
                  disabled={claims.length === 0}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Excel</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrintNow}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 inline-flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Now</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close print preview"
                  className="p-1.5 text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto bg-slate-200/80 p-2 sm:p-4">
              <div
                style={{ width: `${scale.sheetWidthMm}mm` }}
                className="mx-auto bg-white shadow-lg border border-slate-300 p-[4mm] box-border"
              >
                {renderPrintContent()}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {createPortal(
        <div id="a4-received-list-print-portal" className="hidden print:block">
          {renderPrintContent()}
        </div>,
        document.body
      )}
    </>
  );
};
