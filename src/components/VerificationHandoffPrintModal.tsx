import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X } from 'lucide-react';
import { OfficeLetterhead } from './OfficeLetterhead';
import {
  OrientationOption,
  PaperSizeOption,
} from '../services/reportExportService';
import {
  formatDdMmYyyy,
  formatRs,
  OFFICE_INFO,
  ReimbursementClaim,
} from '../types/claims';
import {
  buildPrintPageStyle,
  clearDynamicPrintPageStyle,
  DUPLEX_EDGE_OPTIONS,
  DuplexEdgeOption,
  getPrintSheetScale,
  PRINT_CELL_WRAP,
  PRINT_NUM_WRAP,
} from '../utils/printLayout';

export interface VerificationHandoffItem {
  claim: Pick<
    ReimbursementClaim,
    | 'id'
    | 'serialNumber'
    | 'receivedDate'
    | 'insuredNumber'
    | 'insuredFullName'
    | 'mobileNumber'
    | 'patientRelation'
    | 'billType'
    | 'claimedAmount'
  >;
  wasObjected?: boolean;
}

interface VerificationHandoffPrintModalProps {
  items: VerificationHandoffItem[];
  sentByLabel: string;
  sentToLabel: string;
  sentAtDisplay: string;
  onClose: () => void;
}

export const VerificationHandoffPrintModal: React.FC<
  VerificationHandoffPrintModalProps
> = ({ items, sentByLabel, sentToLabel, sentAtDisplay, onClose }) => {
  const [paperSize, setPaperSize] = useState<PaperSizeOption>('a4');
  const [orientation, setOrientation] =
    useState<OrientationOption>('portrait');
  const [duplexEdge, setDuplexEdge] = useState<DuplexEdgeOption>('none');

  const scale = useMemo(
    () => getPrintSheetScale(paperSize, orientation, 'compact'),
    [paperSize, orientation]
  );

  const summary = useMemo(() => {
    let total = 0;
    let belowCount = 0;
    let belowTotal = 0;
    let aboveCount = 0;
    let aboveTotal = 0;
    for (const { claim } of items) {
      const amt = Number(claim.claimedAmount) || 0;
      total += amt;
      if (amt > 10000) {
        aboveCount += 1;
        aboveTotal += amt;
      } else {
        belowCount += 1;
        belowTotal += amt;
      }
    }
    return { total, belowCount, belowTotal, aboveCount, aboveTotal };
  }, [items]);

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
      document.body.classList.remove('printing-a4-handoff');
      clearDynamicPrintPageStyle();
    };
  }, [onClose]);

  const handlePrintNow = () => {
    const previousTitle = document.title;
    const prevOverflow = document.body.style.overflow;
    const firstSerial = items[0]?.claim.serialNumber || formatDdMmYyyy();
    document.title =
      items.length === 1
        ? `Verification-Handoff-${firstSerial}`
        : `Verification-Handoff-Batch-${items.length}-Bills-${formatDdMmYyyy()}`;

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
      '8mm 6mm 8mm 6mm',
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
      'printing-a4-received-list',
      'printing-a4-ip-bill-book'
    );
    document.body.style.overflow = 'visible';
    document.body.classList.add('printing-a4-handoff');

    const portalEl = document.getElementById('a4-handoff-print-portal');
    if (portalEl) {
      void portalEl.offsetHeight;
    }

    const cleanup = () => {
      document.title = previousTitle;
      document.body.classList.remove('printing-a4-handoff');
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

  const colWidths =
    orientation === 'portrait'
      ? ['5%', '12%', '11%', '13%', '21%', '10%', '12%', '10%', '6%']
      : ['4%', '11%', '10%', '12%', '23%', '10%', '13%', '11%', '6%'];

  const renderPrintContent = () => (
    <div className="bg-white text-slate-900 font-sans">
      <div className="border-b-2 border-teal-700 pb-1.5 mb-2">
        <OfficeLetterhead printCompact />
      </div>

      <div className="text-center mb-2">
        <h2 className="text-[12.5px] font-bold uppercase tracking-wide text-slate-900">
          Verification Handoff / Forwarding Sheet
        </h2>
        <p className="text-[9.5px] font-semibold text-teal-800">
          ಪರಿಶೀಲನೆಗೆ ಕಳುಹಿಸಿದ ಬಿಲ್‌ಗಳ ಹಸ್ತಾಂತರ ಪಟ್ಟಿ (Bill Receive → VERIFICATION)
        </p>
      </div>

      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[9.5px] border border-slate-300 bg-slate-50/70 rounded px-2.5 py-1.5 mb-2">
        <div>
          <span className="text-slate-500">Sent Date &amp; Time:</span>{' '}
          <strong className="font-mono">{sentAtDisplay}</strong>
        </div>
        <div>
          <span className="text-slate-500">Total Bills:</span>{' '}
          <strong className="font-mono">
            {items.length} bill{items.length === 1 ? '' : 's'}
          </strong>
        </div>
        <div>
          <span className="text-slate-500">Handed Over By:</span>{' '}
          <strong>{sentByLabel}</strong>
        </div>
        <div>
          <span className="text-slate-500">Forwarded To:</span>{' '}
          <strong>{sentToLabel}</strong>
        </div>
        <div>
          <span className="text-slate-500">≤ ₹10,000 Slab:</span>{' '}
          <strong className="font-mono">
            {summary.belowCount} (Rs. {formatRs(summary.belowTotal)})
          </strong>
        </div>
        <div>
          <span className="text-slate-500">&gt; ₹10,000 Slab:</span>{' '}
          <strong className="font-mono">
            {summary.aboveCount} (Rs. {formatRs(summary.aboveTotal)})
          </strong>
        </div>
      </div>

      <table className="w-full border-collapse table-fixed text-[9px]">
        <colgroup>
          {colWidths.map((w, i) => (
            <col key={i} style={{ width: w }} />
          ))}
        </colgroup>
        <thead>
          <tr className="bg-slate-100 text-slate-900">
            <th className="border border-slate-400 px-1 py-1 text-center font-bold">
              SL
            </th>
            <th className="border border-slate-400 px-1 py-1 text-left font-bold">
              S.No / FY
            </th>
            <th className="border border-slate-400 px-1 py-1 text-center font-bold">
              Received Date
            </th>
            <th className="border border-slate-400 px-1 py-1 text-left font-bold">
              IP Number
            </th>
            <th className="border border-slate-400 px-1.5 py-1 text-left font-bold">
              Insured Person Name
            </th>
            <th className="border border-slate-400 px-1 py-1 text-left font-bold">
              Relation
            </th>
            <th className="border border-slate-400 px-1 py-1 text-left font-bold">
              Bill Type
            </th>
            <th className="border border-slate-400 px-1 py-1 text-right font-bold">
              Claim (Rs.)
            </th>
            <th className="border border-slate-400 px-1 py-1 text-center font-bold">
              Tick
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map(({ claim, wasObjected }, idx) => (
            <tr key={claim.id} className={idx % 2 === 1 ? 'bg-slate-50/50' : ''}>
              <td
                className={`border border-slate-300 px-1 py-1 text-center font-mono ${PRINT_NUM_WRAP}`}
              >
                {idx + 1}
              </td>
              <td
                className={`border border-slate-300 px-1 py-1 font-mono font-semibold ${PRINT_NUM_WRAP}`}
              >
                {claim.serialNumber}
              </td>
              <td
                className={`border border-slate-300 px-1 py-1 text-center font-mono ${PRINT_NUM_WRAP}`}
              >
                {claim.receivedDate}
              </td>
              <td
                className={`border border-slate-300 px-1 py-1 font-mono ${PRINT_NUM_WRAP}`}
              >
                {claim.insuredNumber}
              </td>
              <td
                className={`border border-slate-300 px-1.5 py-1 ${PRINT_CELL_WRAP}`}
              >
                <div className="font-semibold text-slate-900">
                  {claim.insuredFullName}
                </div>
                {claim.mobileNumber && (
                  <div className="text-[8px] font-mono text-slate-500">
                    Mob: {claim.mobileNumber}
                  </div>
                )}
              </td>
              <td
                className={`border border-slate-300 px-1 py-1 ${PRINT_CELL_WRAP}`}
              >
                {claim.patientRelation || 'Self'}
              </td>
              <td
                className={`border border-slate-300 px-1 py-1 ${PRINT_CELL_WRAP}`}
              >
                <div>{claim.billType || 'Medicine'}</div>
                {wasObjected && (
                  <div className="text-[7.5px] font-semibold text-amber-800">
                    Re-sent (Cleared)
                  </div>
                )}
              </td>
              <td
                className={`border border-slate-300 px-1 py-1 text-right font-mono font-semibold ${PRINT_NUM_WRAP}`}
              >
                {formatRs(claim.claimedAmount)}
              </td>
              <td className="border border-slate-300 px-1 py-1 text-center">
                <span className="inline-block w-3 h-3 border border-slate-500 align-middle" />
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="bg-slate-100 font-bold text-slate-900">
            <td
              colSpan={7}
              className="border border-slate-400 px-1.5 py-1.5 text-right uppercase text-[9px]"
            >
              Total ({items.length} Bill{items.length === 1 ? '' : 's'})
            </td>
            <td
              className={`border border-slate-400 px-1 py-1.5 text-right font-mono text-[9.5px] ${PRINT_NUM_WRAP}`}
            >
              {formatRs(summary.total)}
            </td>
            <td className="border border-slate-400" />
          </tr>
        </tfoot>
      </table>

      {/* Manual handover signature block */}
      <div className="mt-8 grid grid-cols-2 gap-8 text-[9.5px] break-inside-avoid">
        <div className="border-t border-slate-500 pt-1.5">
          <p className="font-bold text-slate-900">
            Handed Over By (Bill Receive / Case Worker)
          </p>
          <p className="text-[8.5px] text-slate-600 mt-0.5">
            {sentByLabel} · Signature &amp; Date
          </p>
        </div>
        <div className="border-t border-slate-500 pt-1.5 text-right">
          <p className="font-bold text-slate-900">
            Received By (VERIFICATION / Pharmacy Officer)
          </p>
          <p className="text-[8.5px] text-slate-600 mt-0.5">
            {sentToLabel} · Signature &amp; Date
          </p>
        </div>
      </div>

      <p className="mt-3 text-center text-[8px] text-slate-500">
        {OFFICE_INFO.dispensary} · {OFFICE_INFO.address}
      </p>
    </div>
  );

  return (
    <>
      {createPortal(
        <div
          className="no-print fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Verification Handoff Sheet Print Preview"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-3.5 sm:px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 truncate">
                  Verification Handoff Sheet ({items.length} Bill
                  {items.length === 1 ? '' : 's'})
                </h3>
                <p className="text-[11px] text-slate-600">
                  Bill(s) sent to VERIFICATION. Print and clip to the physical
                  file bundle for manual handover.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  value={paperSize}
                  onChange={(e) =>
                    setPaperSize(e.target.value as PaperSizeOption)
                  }
                  aria-label="Paper size"
                  className="px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                >
                  <option value="a4">A4</option>
                  <option value="legal">Legal</option>
                  <option value="a5">A5</option>
                  <option value="letter">Letter</option>
                </select>
                <select
                  value={orientation}
                  onChange={(e) =>
                    setOrientation(e.target.value as OrientationOption)
                  }
                  aria-label="Orientation"
                  className="px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                >
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
                <select
                  value={duplexEdge}
                  onChange={(e) =>
                    setDuplexEdge(e.target.value as DuplexEdgeOption)
                  }
                  aria-label="Duplex binding edge"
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
                className="mx-auto bg-white shadow-lg border border-slate-300 p-[5mm] box-border"
              >
                {renderPrintContent()}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {createPortal(
        <div id="a4-handoff-print-portal" className="hidden print:block">
          {renderPrintContent()}
        </div>,
        document.body
      )}
    </>
  );
};
