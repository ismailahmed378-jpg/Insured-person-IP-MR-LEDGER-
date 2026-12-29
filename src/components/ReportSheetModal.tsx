import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileSpreadsheet, FileText, Printer, X } from 'lucide-react';
import { useConfirm } from '../contexts/ConfirmContext';
import {
  DEFAULT_REPORT_SECTIONS,
  exportBillReportToExcel,
  exportBillReportToPdf,
  OrientationOption,
  PaperSizeOption,
  ReportPrintSections,
} from '../services/reportExportService';
import {
  BILL_TYPE_OPTIONS,
  BillType,
  formatDdMmYyyy,
  formatIsoTimestampDdMmYyyy,
  formatRs,
  getClaimDisplayStatus,
  IpBankAccount,
  OFFICE_INFO,
  ReimbursementClaim,
} from '../types/claims';
import {
  attachSafePrintCleanup,
  buildPrintPageStyle,
  clearDynamicPrintPageStyle,
  DUPLEX_EDGE_OPTIONS,
  DuplexEdgeOption,
  getDuplexEdgeLabel,
  setTempPrintTitle,
} from '../utils/printLayout';
import { YearEndReconciliation } from '../utils/yearEndSummary';

interface ReportSheetModalProps {
  claims: ReimbursementClaim[];
  bankMap: Record<string, IpBankAccount>;
  periodLabel: string;
  selectionLabel: string;
  reportTitle?: string;
  initialPaperSize?: PaperSizeOption;
  initialOrientation?: OrientationOption;
  initialDuplexEdge?: DuplexEdgeOption;
  initialSections?: ReportPrintSections;
  sentInDcBillIds?: Set<string>;
  yearEndSummary?: YearEndReconciliation | null;
  autoPrint?: boolean;
  onClose: () => void;
}

const PAPER_DIMS_MM: Record<PaperSizeOption, { w: number; h: number }> = {
  a4: { w: 210, h: 297 },
  legal: { w: 216, h: 356 },
  a5: { w: 148, h: 210 },
  letter: { w: 216, h: 279 },
};

// Exact percentages totaling 100% for compressed narrow-fit table-fixed rendering
const COL_WIDTHS_LANDSCAPE = [
  '2.5%', // #
  '6.5%', // S.No
  '6.2%', // Date
  '10.5%', // IP Name
  '4.5%', // Rel
  '7.8%', // IP No.
  '6.8%', // Mobile
  '7.2%', // Bill Type
  '6.4%', // Claim
  '6.4%', // Appr.
  '9.2%', // A/C No.
  '11.5%', // Bank / Branch
  '8.8%', // IFSC / MICR
  '5.7%', // Status
];

const COL_WIDTHS_PORTRAIT = [
  '2.6%', // #
  '6.8%', // S.No
  '6.4%', // Date
  '10.6%', // IP Name
  '4.6%', // Rel
  '7.8%', // IP No.
  '6.6%', // Mobile
  '7.2%', // Bill Type
  '6.6%', // Claim
  '6.6%', // Appr.
  '9.2%', // A/C No.
  '11.2%', // Bank / Branch
  '8.2%', // IFSC / MICR
  '5.6%', // Status
];

const CompressedReportSheet: React.FC<{
  claims: ReimbursementClaim[];
  bankMap: Record<string, IpBankAccount>;
  periodLabel: string;
  selectionLabel: string;
  reportTitle: string;
  paperSize: PaperSizeOption;
  orientation: OrientationOption;
  sections: ReportPrintSections;
  sentInDcBillIds?: Set<string>;
  yearEndSummary?: YearEndReconciliation | null;
}> = ({
  claims,
  bankMap,
  periodLabel,
  selectionLabel,
  reportTitle,
  paperSize,
  orientation,
  sections,
  sentInDcBillIds,
  yearEndSummary,
}) => {
  const generatedDate = formatDdMmYyyy(new Date());
  const isPortrait = orientation === 'portrait';
  const isA5 = paperSize === 'a5';

  const totals = useMemo(() => {
    let claimed = 0;
    let approved = 0;
    let disallowed = 0;
    for (const c of claims) {
      claimed += c.claimedAmount || 0;
      approved += c.approvedAmount || 0;
      disallowed += c.disallowedAmount || 0;
    }
    return { claimed, approved, disallowed };
  }, [claims]);

  const billTypeSummary = useMemo(() => {
    const map: Record<
      BillType,
      { count: number; claimed: number; approved: number }
    > = {
      Medicine: { count: 0, claimed: 0, approved: 0 },
      Lab: { count: 0, claimed: 0, approved: 0 },
      Spectacles: { count: 0, claimed: 0, approved: 0 },
      'Super Speciality Bill': { count: 0, claimed: 0, approved: 0 },
      'Grievance Cell Bill': { count: 0, claimed: 0, approved: 0 },
    };
    for (const c of claims) {
      const bt: BillType = (
        BILL_TYPE_OPTIONS as readonly string[]
      ).includes(c.billType || '')
        ? (c.billType as BillType)
        : 'Medicine';
      map[bt].count += 1;
      map[bt].claimed += c.claimedAmount || 0;
      map[bt].approved += c.approvedAmount || 0;
    }
    return BILL_TYPE_OPTIONS.map((bt) => ({ billType: bt, ...map[bt] }));
  }, [claims]);

  const amountSlabSummary = useMemo(() => {
    const above = { count: 0, claimed: 0, approved: 0 };
    const below = { count: 0, claimed: 0, approved: 0 };
    for (const c of claims) {
      const bucket = (c.claimedAmount || 0) > 10000 ? above : below;
      bucket.count += 1;
      bucket.claimed += c.claimedAmount || 0;
      bucket.approved += c.approvedAmount || 0;
    }
    return [
      { label: 'Above Rs. 10,000 (> 10,000)', ...above },
      { label: 'Below Rs. 10,000 (<= 10,000)', ...below },
    ];
  }, [claims]);

  const dims = PAPER_DIMS_MM[paperSize];
  const sheetDimensionStyle =
    orientation === 'landscape'
      ? { width: `${dims.h - 10}mm`, minHeight: `${dims.w - 10}mm` }
      : { width: `${dims.w - 10}mm`, minHeight: `${dims.h - 10}mm` };

  const colWidths = isPortrait ? COL_WIDTHS_PORTRAIT : COL_WIDTHS_LANDSCAPE;

  const tableTextClass = isA5
    ? isPortrait
      ? 'text-[5.5px] leading-[1.14]'
      : 'text-[6px] leading-[1.15]'
    : isPortrait
      ? 'text-[6.5px] leading-[1.16]'
      : 'text-[7.2px] leading-[1.18]';

  const cellPadClass = isA5
    ? isPortrait
      ? 'py-[1.5px] px-[1.5px]'
      : 'py-[2px] px-[2px]'
    : isPortrait
      ? 'py-[2px] px-[2px]'
      : 'py-[2.5px] px-[2.5px]';

  const thWrap =
    'overflow-hidden whitespace-normal break-words [overflow-wrap:anywhere] align-top';
  const tdTextWrap =
    'overflow-hidden whitespace-normal break-words [overflow-wrap:anywhere] align-top';
  const tdNumWrap =
    'overflow-hidden whitespace-normal break-all [overflow-wrap:anywhere] font-mono align-top';

  const bothSummaries =
    sections.includeBillTypeSummary && sections.includeAmountSlabSummary;

  return (
    <div
      style={sheetDimensionStyle}
      className="bg-white text-slate-900 border border-slate-300 shadow-lg mx-auto p-[4mm] flex flex-col justify-between box-border overflow-hidden print:border-0 print:shadow-none print:p-0 print:w-full print:min-h-0"
    >
      <div className="space-y-2.5">
        {/* Compact Official Letterhead */}
        <div className="flex items-start justify-between gap-2 pb-1.5 border-b-2 border-slate-900">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src={OFFICE_INFO.logoPath}
              alt="ESIS Logo"
              referrerPolicy="no-referrer"
              className={`${
                isPortrait ? 'w-9 h-9' : 'w-10 h-10'
              } object-contain shrink-0`}
            />
            <div className="min-w-0">
              <p
                className={`${
                  isPortrait ? 'text-[8px]' : 'text-[9.5px]'
                } font-semibold text-slate-700 leading-tight`}
              >
                {OFFICE_INFO.government}
              </p>
              <p
                className={`${
                  isPortrait ? 'text-[9px]' : 'text-[10.5px]'
                } font-bold tracking-wide text-slate-900 uppercase leading-tight`}
              >
                {OFFICE_INFO.title}
              </p>
              <p
                className={`${
                  isPortrait ? 'text-[8px]' : 'text-[9.5px]'
                } font-bold text-slate-800 uppercase leading-tight`}
              >
                {OFFICE_INFO.dispensary}
              </p>
              <p
                className={`${
                  isPortrait ? 'text-[7px]' : 'text-[8px]'
                } text-slate-600 uppercase leading-tight`}
              >
                {OFFICE_INFO.address}
              </p>
            </div>
          </div>

          <div
            className={`text-right shrink-0 leading-tight ${
              isPortrait ? 'text-[7.5px]' : 'text-[9px]'
            }`}
          >
            <p
              className={`font-bold text-slate-900 uppercase ${
                isPortrait ? 'text-[8.5px]' : 'text-[10px]'
              }`}
            >
              {reportTitle}
            </p>
            <p className="text-slate-700 font-medium">{periodLabel}</p>
            <p className="text-slate-600">
              {selectionLabel} · {paperSize.toUpperCase()} ({orientation}) ·{' '}
              {generatedDate}
            </p>
          </div>
        </div>

        {/* Compact Summary Strip */}
        {sections.includeSummaryStrip && (
          <div
            className={`grid grid-cols-4 border border-slate-400 divide-x divide-slate-400 ${
              isA5
                ? isPortrait
                  ? 'text-[5.8px]'
                  : 'text-[6.8px]'
                : isPortrait
                  ? 'text-[6.8px]'
                  : 'text-[8px]'
            }`}
          >
            <div className="px-1.5 py-1 min-w-0 overflow-hidden">
              <span className="block text-slate-500 uppercase leading-none truncate">
                Total Bills
              </span>
              <span
                className={`font-bold font-mono text-slate-900 break-all ${
                  isA5
                    ? 'text-[8px]'
                    : isPortrait
                      ? 'text-[9.5px]'
                      : 'text-[11px]'
                }`}
              >
                {claims.length}
              </span>
            </div>
            <div className="px-1.5 py-1 min-w-0 overflow-hidden">
              <span className="block text-slate-500 uppercase leading-none truncate">
                Total Claimed (Rs.)
              </span>
              <span
                className={`font-bold font-mono text-slate-900 break-all ${
                  isA5
                    ? 'text-[7.5px]'
                    : isPortrait
                      ? 'text-[9px]'
                      : 'text-[10.5px]'
                }`}
              >
                Rs. {formatRs(totals.claimed)}
              </span>
            </div>
            <div className="px-1.5 py-1 min-w-0 overflow-hidden">
              <span className="block text-slate-500 uppercase leading-none truncate">
                Total Approved (Rs.)
              </span>
              <span
                className={`font-bold font-mono text-emerald-800 break-all ${
                  isA5
                    ? 'text-[7.5px]'
                    : isPortrait
                      ? 'text-[9px]'
                      : 'text-[10.5px]'
                }`}
              >
                Rs. {formatRs(totals.approved)}
              </span>
            </div>
            <div className="px-1.5 py-1 min-w-0 overflow-hidden">
              <span className="block text-slate-500 uppercase leading-none truncate">
                Total Disallowed (Rs.)
              </span>
              <span
                className={`font-bold font-mono text-slate-700 break-all ${
                  isA5
                    ? 'text-[7.5px]'
                    : isPortrait
                      ? 'text-[9px]'
                      : 'text-[10.5px]'
                }`}
              >
                Rs. {formatRs(totals.disallowed)}
              </span>
            </div>
          </div>
        )}

        {/* Compressed Narrow-Fit Bills Register Table */}
        {sections.includeRegister && (
          <table
            className={`w-full table-fixed text-left border-collapse border border-slate-400 ${tableTextClass}`}
          >
            <colgroup>
              {colWidths.map((w, i) => (
                <col key={i} style={{ width: w }} />
              ))}
            </colgroup>
            <thead>
              <tr className="bg-slate-900 text-white">
                <th
                  className={`${cellPadClass} ${thWrap} border border-slate-700 text-center`}
                >
                  #
                </th>
                <th
                  className={`${cellPadClass} ${thWrap} border border-slate-700`}
                >
                  S.No
                </th>
                <th
                  className={`${cellPadClass} ${thWrap} border border-slate-700`}
                >
                  Date
                </th>
                <th
                  className={`${cellPadClass} ${thWrap} border border-slate-700`}
                >
                  IP Name
                </th>
                <th
                  className={`${cellPadClass} ${thWrap} border border-slate-700`}
                >
                  Rel
                </th>
                <th
                  className={`${cellPadClass} ${thWrap} border border-slate-700`}
                >
                  IP No.
                </th>
                <th
                  className={`${cellPadClass} ${thWrap} border border-slate-700`}
                >
                  Mobile
                </th>
                <th
                  className={`${cellPadClass} ${thWrap} border border-slate-700`}
                >
                  Bill Type
                </th>
                <th
                  className={`${cellPadClass} ${thWrap} border border-slate-700 text-right`}
                >
                  Claim
                </th>
                <th
                  className={`${cellPadClass} ${thWrap} border border-slate-700 text-right`}
                >
                  Appr.
                </th>
                <th
                  className={`${cellPadClass} ${thWrap} border border-slate-700`}
                >
                  A/C No.
                </th>
                <th
                  className={`${cellPadClass} ${thWrap} border border-slate-700`}
                >
                  Bank / Branch
                </th>
                <th
                  className={`${cellPadClass} ${thWrap} border border-slate-700`}
                >
                  IFSC / MICR
                </th>
                <th
                  className={`${cellPadClass} ${thWrap} border border-slate-700`}
                >
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {claims.length === 0 ? (
                <tr>
                  <td
                    colSpan={14}
                    className={`${cellPadClass} py-4 border border-slate-300 text-center text-slate-500`}
                  >
                    No bills match the selected filter.
                  </td>
                </tr>
              ) : (
                claims.map((c, idx) => {
                  const linked = bankMap[c.ipKey];
                  const acct = linked?.accountNumber || c.accountNumber || '—';
                  const bank = linked?.bankName || c.bankName || '—';
                  const branch = linked?.branchName || c.branchName || '';
                  const ifsc = linked?.ifscCode || c.ifscCode || '—';
                  const micr = linked?.micrCode || c.micrCode || '';

                  return (
                    <tr
                      key={c.id}
                      className="odd:bg-white even:bg-slate-50/70 align-top"
                    >
                      <td
                        className={`${cellPadClass} ${tdNumWrap} border border-slate-300 text-slate-600 text-center`}
                      >
                        {idx + 1}
                      </td>
                      <td
                        className={`${cellPadClass} ${tdNumWrap} border border-slate-300 font-semibold text-slate-900`}
                      >
                        {c.serialNumber}
                      </td>
                      <td
                        className={`${cellPadClass} ${tdNumWrap} border border-slate-300`}
                      >
                        <div>{c.receivedDate}</div>
                        {c.sentToVerifyAtIso && (
                          <div className="text-sky-700 font-semibold">
                            Ver: {formatIsoTimestampDdMmYyyy(c.sentToVerifyAtIso)}
                          </div>
                        )}
                        {c.sentToDcBillAtIso && (
                          <div className="text-teal-700 font-semibold">
                            DC: {formatIsoTimestampDdMmYyyy(c.sentToDcBillAtIso)}
                          </div>
                        )}
                        {c.sentToStatementAtIso && (
                          <div className="text-indigo-700 font-semibold">
                            Stmt:{' '}
                            {formatIsoTimestampDdMmYyyy(c.sentToStatementAtIso)}
                          </div>
                        )}
                        {c.forwardedToPaymentAtIso && (
                          <div className="text-emerald-700 font-semibold">
                            Pay:{' '}
                            {formatIsoTimestampDdMmYyyy(
                              c.forwardedToPaymentAtIso
                            )}
                          </div>
                        )}
                      </td>
                      <td
                        className={`${cellPadClass} ${tdTextWrap} border border-slate-300 font-medium text-slate-900`}
                      >
                        {c.insuredFullName}
                      </td>
                      <td
                        className={`${cellPadClass} ${tdTextWrap} border border-slate-300`}
                      >
                        {c.patientRelation || 'Self'}
                      </td>
                      <td
                        className={`${cellPadClass} ${tdNumWrap} border border-slate-300`}
                      >
                        {c.insuredNumber}
                      </td>
                      <td
                        className={`${cellPadClass} ${tdNumWrap} border border-slate-300`}
                      >
                        {c.mobileNumber || '—'}
                      </td>
                      <td
                        className={`${cellPadClass} ${tdTextWrap} border border-slate-300`}
                      >
                        {c.billType || 'Medicine'}
                      </td>
                      <td
                        className={`${cellPadClass} ${tdNumWrap} border border-slate-300 text-right`}
                      >
                        {formatRs(c.claimedAmount)}
                      </td>
                      <td
                        className={`${cellPadClass} ${tdNumWrap} border border-slate-300 text-right`}
                      >
                        {formatRs(c.approvedAmount)}
                      </td>
                      <td
                        className={`${cellPadClass} ${tdNumWrap} border border-slate-300`}
                      >
                        {acct}
                      </td>
                      <td
                        className={`${cellPadClass} ${tdTextWrap} border border-slate-300`}
                      >
                        <span className="font-medium">{bank}</span>
                        {branch ? (
                          <span className="block text-slate-600">{branch}</span>
                        ) : null}
                      </td>
                      <td
                        className={`${cellPadClass} ${tdNumWrap} border border-slate-300`}
                      >
                        <span>{ifsc}</span>
                        {micr ? (
                          <span className="block text-slate-600">{micr}</span>
                        ) : null}
                      </td>
                      <td
                        className={`${cellPadClass} ${tdTextWrap} border border-slate-300`}
                      >
                        {getClaimDisplayStatus(c, sentInDcBillIds)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            <tfoot>
              <tr className="bg-slate-100 font-bold">
                <td
                  colSpan={8}
                  className={`${cellPadClass} ${tdTextWrap} border border-slate-400 text-right`}
                >
                  GRAND TOTAL ({claims.length} Bills)
                </td>
                <td
                  className={`${cellPadClass} ${tdNumWrap} border border-slate-400 text-right`}
                >
                  {formatRs(totals.claimed)}
                </td>
                <td
                  className={`${cellPadClass} ${tdNumWrap} border border-slate-400 text-right`}
                >
                  {formatRs(totals.approved)}
                </td>
                <td
                  colSpan={4}
                  className={`${cellPadClass} border border-slate-400`}
                />
              </tr>
            </tfoot>
          </table>
        )}

        {/* Bill Type & Amount Slab Summaries */}
        {(sections.includeBillTypeSummary ||
          sections.includeAmountSlabSummary) && (
          <div
            className={`print-break-avoid grid ${
              bothSummaries ? 'grid-cols-2 gap-2.5' : 'grid-cols-1'
            }`}
          >
            {sections.includeBillTypeSummary && (
              <div>
                <p
                  className={`font-bold text-slate-800 uppercase mb-0.5 ${
                    isPortrait ? 'text-[7.5px]' : 'text-[8.5px]'
                  }`}
                >
                  Bill Type Category Summary
                </p>
                <table
                  className={`w-full table-fixed text-left border-collapse border border-slate-400 ${
                    isA5
                      ? 'text-[5.8px]'
                      : isPortrait
                        ? 'text-[6.5px]'
                        : 'text-[7.5px]'
                  }`}
                >
                  <colgroup>
                    <col style={{ width: '40%' }} />
                    <col style={{ width: '12%' }} />
                    <col style={{ width: '24%' }} />
                    <col style={{ width: '24%' }} />
                  </colgroup>
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 font-semibold">
                      <th className={`py-1 px-1 ${thWrap} border border-slate-300`}>
                        Bill Type
                      </th>
                      <th className={`py-1 px-1 ${thWrap} border border-slate-300 text-right`}>
                        Bills
                      </th>
                      <th className={`py-1 px-1 ${thWrap} border border-slate-300 text-right`}>
                        Claimed (Rs.)
                      </th>
                      <th className={`py-1 px-1 ${thWrap} border border-slate-300 text-right`}>
                        Approved (Rs.)
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {billTypeSummary.map((row) => (
                      <tr key={row.billType}>
                        <td className={`py-0.5 px-1 ${tdTextWrap} border border-slate-300 font-medium`}>
                          {row.billType}
                        </td>
                        <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>
                          {row.count}
                        </td>
                        <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>
                          {formatRs(row.claimed)}
                        </td>
                        <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>
                          {formatRs(row.approved)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {sections.includeAmountSlabSummary && (
              <div>
                <p
                  className={`font-bold text-slate-800 uppercase mb-0.5 ${
                    isA5
                      ? 'text-[6.5px]'
                      : isPortrait
                        ? 'text-[7.2px]'
                        : 'text-[8.2px]'
                  }`}
                >
                  Amount Slab Rectification (2-Row Split)
                </p>
                <table
                  className={`w-full table-fixed text-left border-collapse border border-slate-400 ${
                    isA5
                      ? 'text-[5.8px]'
                      : isPortrait
                        ? 'text-[6.5px]'
                        : 'text-[7.5px]'
                  }`}
                >
                  <colgroup>
                    <col style={{ width: '40%' }} />
                    <col style={{ width: '12%' }} />
                    <col style={{ width: '24%' }} />
                    <col style={{ width: '24%' }} />
                  </colgroup>
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 font-semibold">
                      <th className={`py-1 px-1 ${thWrap} border border-slate-300`}>
                        Slab
                      </th>
                      <th className={`py-1 px-1 ${thWrap} border border-slate-300 text-right`}>
                        Bills
                      </th>
                      <th className={`py-1 px-1 ${thWrap} border border-slate-300 text-right`}>
                        Claimed (Rs.)
                      </th>
                      <th className={`py-1 px-1 ${thWrap} border border-slate-300 text-right`}>
                        Approved (Rs.)
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {amountSlabSummary.map((row) => (
                      <tr key={row.label}>
                        <td className={`py-0.5 px-1 ${tdTextWrap} border border-slate-300 font-medium`}>
                          {row.label}
                        </td>
                        <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>
                          {row.count}
                        </td>
                        <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>
                          {formatRs(row.claimed)}
                        </td>
                        <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>
                          {formatRs(row.approved)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Year-End Settlement Reconciliation & 12-Month Breakdown */}
      {yearEndSummary && (
        <div className="mt-2.5 space-y-2 print-break-avoid">
          <div>
            <p
              className={`font-bold text-slate-800 uppercase mb-0.5 ${
                isA5 ? 'text-[6.5px]' : isPortrait ? 'text-[7.2px]' : 'text-[8.2px]'
              }`}
            >
              Year-End Settlement Reconciliation ({yearEndSummary.yearLabel})
            </p>
            <table
              className={`w-full table-fixed text-left border-collapse border border-slate-400 ${
                isA5 ? 'text-[5.5px]' : isPortrait ? 'text-[6.3px]' : 'text-[7.2px]'
              }`}
            >
              <colgroup>
                <col style={{ width: '40%' }} />
                <col style={{ width: '9%' }} />
                <col style={{ width: '17%' }} />
                <col style={{ width: '17%' }} />
                <col style={{ width: '17%' }} />
              </colgroup>
              <thead>
                <tr className="bg-slate-800 text-white font-semibold">
                  <th className={`py-0.5 px-1 ${thWrap} border border-slate-600`}>Stage / Reconciliation</th>
                  <th className={`py-0.5 px-1 ${thWrap} border border-slate-600 text-right`}>Bills</th>
                  <th className={`py-0.5 px-1 ${thWrap} border border-slate-600 text-right`}>Claimed (Rs.)</th>
                  <th className={`py-0.5 px-1 ${thWrap} border border-slate-600 text-right`}>Appr. / Paid (Rs.)</th>
                  <th className={`py-0.5 px-1 ${thWrap} border border-slate-600 text-right`}>Remaining (Rs.)</th>
                </tr>
              </thead>
              <tbody>
                <tr className="bg-slate-50">
                  <td className={`py-0.5 px-1 ${tdTextWrap} border border-slate-300 font-semibold`}>Opening Pending (Prior Years)</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>{yearEndSummary.openingPendingCount}</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>{formatRs(yearEndSummary.openingPendingClaimed)}</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>{formatRs(yearEndSummary.openingPendingApproved)}</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right font-semibold`}>{formatRs(yearEndSummary.openingPendingEffective)}</td>
                </tr>
                <tr>
                  <td className={`py-0.5 px-1 ${tdTextWrap} border border-slate-300 font-semibold`}>Received During Year</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>{yearEndSummary.receivedCount}</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>{formatRs(yearEndSummary.receivedClaimed)}</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>{formatRs(yearEndSummary.receivedApproved)}</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>—</td>
                </tr>
                <tr>
                  <td className={`py-0.5 px-1 ${tdTextWrap} border border-slate-300 text-emerald-800 font-semibold`}>Settled (With Bank UTR)</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>{yearEndSummary.settledWithUtrCount}</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>{formatRs(yearEndSummary.settledWithUtrClaimed)}</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right font-semibold text-emerald-800`}>{formatRs(yearEndSummary.settledWithUtrApproved)}</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>—</td>
                </tr>
                {yearEndSummary.settledNoUtrCount > 0 && (
                  <tr className="bg-amber-50/70">
                    <td className={`py-0.5 px-1 ${tdTextWrap} border border-slate-300 text-amber-900 font-semibold`}>Settled (Missing Bank UTR)</td>
                    <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>{yearEndSummary.settledNoUtrCount}</td>
                    <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>{formatRs(yearEndSummary.settledNoUtrClaimed)}</td>
                    <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>{formatRs(yearEndSummary.settledNoUtrApproved)}</td>
                    <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>—</td>
                  </tr>
                )}
                <tr className="bg-sky-50/60">
                  <td className={`py-0.5 px-1 ${tdTextWrap} border border-slate-300 font-semibold text-sky-900`}>Remaining to Settlement (This Year)</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right font-semibold`}>{yearEndSummary.remainingCount}</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>{formatRs(yearEndSummary.remainingClaimed)}</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>{formatRs(yearEndSummary.remainingApproved)}</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right font-bold text-sky-900`}>{formatRs(yearEndSummary.remainingEffective)}</td>
                </tr>
                <tr>
                  <td className={`py-0.5 pl-3 pr-1 ${tdTextWrap} border border-slate-300`}>• At Bill Receive / Hospital Approval</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>{yearEndSummary.atBillReceiveCount}</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>—</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>—</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>{formatRs(yearEndSummary.atBillReceiveAmount)}</td>
                </tr>
                <tr>
                  <td className={`py-0.5 pl-3 pr-1 ${tdTextWrap} border border-slate-300`}>• At Verifier / Statement</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>{yearEndSummary.atVerifierCount}</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>—</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>—</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>{formatRs(yearEndSummary.atVerifierAmount)}</td>
                </tr>
                <tr>
                  <td className={`py-0.5 pl-3 pr-1 ${tdTextWrap} border border-slate-300`}>• Sent for Payment (Awaiting UTR)</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>{yearEndSummary.awaitingUtrCount}</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>—</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>—</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>{formatRs(yearEndSummary.awaitingUtrAmount)}</td>
                </tr>
                <tr>
                  <td className={`py-0.5 pl-3 pr-1 ${tdTextWrap} border border-slate-300`}>• Active Objections</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>{yearEndSummary.activeObjectionCount}</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>—</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>—</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>{formatRs(yearEndSummary.activeObjectionAmount)}</td>
                </tr>
                <tr>
                  <td className={`py-0.5 px-1 ${tdTextWrap} border border-slate-300`}>Rejected</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>{yearEndSummary.rejectedCount}</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>{formatRs(yearEndSummary.rejectedClaimed)}</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>0.00</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>0.00</td>
                </tr>
                {yearEndSummary.priorSettledThisYearCount > 0 && (
                  <tr>
                    <td className={`py-0.5 px-1 ${tdTextWrap} border border-slate-300`}>Prior-Year Bills Settled This Year</td>
                    <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>{yearEndSummary.priorSettledThisYearCount}</td>
                    <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>—</td>
                    <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>{formatRs(yearEndSummary.priorSettledThisYearAmount)}</td>
                    <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>—</td>
                  </tr>
                )}
                <tr className="bg-slate-200 font-bold">
                  <td className={`py-0.5 px-1 ${tdTextWrap} border border-slate-400`}>CLOSING PENDING (Carry-Forward)</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-400 text-right`}>{yearEndSummary.closingPendingCount}</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-400 text-right`}>{formatRs(yearEndSummary.closingPendingClaimed)}</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-400 text-right`}>{formatRs(yearEndSummary.closingPendingApproved)}</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-400 text-right`}>{formatRs(yearEndSummary.closingPendingEffective)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div>
            <p
              className={`font-bold text-slate-800 uppercase mb-0.5 ${
                isA5 ? 'text-[6.5px]' : isPortrait ? 'text-[7.2px]' : 'text-[8.2px]'
              }`}
            >
              12-Month Breakdown ({yearEndSummary.yearLabel})
            </p>
            <table
              className={`w-full table-fixed text-left border-collapse border border-slate-400 ${
                isA5 ? 'text-[5.4px]' : isPortrait ? 'text-[6.1px]' : 'text-[7px]'
              }`}
            >
              <thead>
                <tr className="bg-teal-800 text-white font-semibold">
                  <th className={`py-0.5 px-1 ${thWrap} border border-teal-700`}>Month</th>
                  <th className={`py-0.5 px-1 ${thWrap} border border-teal-700 text-right`}>Bills</th>
                  <th className={`py-0.5 px-1 ${thWrap} border border-teal-700 text-right`}>Claimed</th>
                  <th className={`py-0.5 px-1 ${thWrap} border border-teal-700 text-right`}>Approved</th>
                  <th className={`py-0.5 px-1 ${thWrap} border border-teal-700 text-right`}>Settled</th>
                  <th className={`py-0.5 px-1 ${thWrap} border border-teal-700 text-right`}>Settled (Rs.)</th>
                  <th className={`py-0.5 px-1 ${thWrap} border border-teal-700 text-right`}>Pend.</th>
                  <th className={`py-0.5 px-1 ${thWrap} border border-teal-700 text-right`}>Remaining (Rs.)</th>
                  <th className={`py-0.5 px-1 ${thWrap} border border-teal-700 text-right`}>Rej.</th>
                </tr>
              </thead>
              <tbody>
                {yearEndSummary.months.map((m) => (
                  <tr key={`prt-ye-${m.key}`}>
                    <td className={`py-0.5 px-1 ${tdTextWrap} border border-slate-300 font-medium`}>{m.labelEn}</td>
                    <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>{m.count}</td>
                    <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>{formatRs(m.claimed)}</td>
                    <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>{formatRs(m.approved)}</td>
                    <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>{m.settledCount}</td>
                    <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right text-emerald-800`}>{formatRs(m.settledAmount)}</td>
                    <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>{m.pendingCount}</td>
                    <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>{formatRs(m.remainingAmount)}</td>
                    <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-300 text-right`}>{m.rejectedCount}</td>
                  </tr>
                ))}
                <tr className="bg-slate-100 font-bold">
                  <td className={`py-0.5 px-1 ${tdTextWrap} border border-slate-400`}>TOTAL</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-400 text-right`}>{yearEndSummary.receivedCount}</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-400 text-right`}>{formatRs(yearEndSummary.receivedClaimed)}</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-400 text-right`}>{formatRs(yearEndSummary.receivedApproved)}</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-400 text-right`}>{yearEndSummary.settledTotalCount}</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-400 text-right text-emerald-800`}>{formatRs(yearEndSummary.settledTotalAmount)}</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-400 text-right`}>{yearEndSummary.remainingCount}</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-400 text-right`}>{formatRs(yearEndSummary.remainingEffective)}</td>
                  <td className={`py-0.5 px-1 ${tdNumWrap} border border-slate-400 text-right`}>{yearEndSummary.rejectedCount}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Signatures Footer */}
      {sections.includeSignatures && (
        <div
          className={`pt-5 mt-4 border-t border-slate-300 grid grid-cols-3 gap-4 text-slate-700 print-break-avoid ${
            isPortrait ? 'text-[7.5px]' : 'text-[8.5px]'
          }`}
        >
          <div>
            <p className="border-t border-slate-500 pt-1 font-semibold text-slate-900">
              Case Worker
            </p>
            <p className="text-[7px] text-slate-500">{OFFICE_INFO.dispensary}</p>
          </div>
          <div>
            <p className="border-t border-slate-500 pt-1 font-semibold text-slate-900">
              VERIFIER
            </p>
            <p className="text-[7px] text-slate-500">{OFFICE_INFO.dispensary}</p>
          </div>
          <div className="text-right">
            <p className="border-t border-slate-500 pt-1 font-semibold text-slate-900">
              Administrative Insurance Medical Officer
            </p>
            <p className="text-[7px] text-slate-500">{OFFICE_INFO.dispensary}</p>
          </div>
        </div>
      )}
    </div>
  );
};

export const ReportSheetModal: React.FC<ReportSheetModalProps> = ({
  claims,
  bankMap,
  periodLabel,
  selectionLabel,
  reportTitle = 'BILLS RECEIVED REPORT',
  initialPaperSize = 'a4',
  initialOrientation = 'landscape',
  initialDuplexEdge = 'none',
  initialSections = DEFAULT_REPORT_SECTIONS,
  sentInDcBillIds,
  yearEndSummary = null,
  autoPrint = false,
  onClose,
}) => {
  const confirmAction = useConfirm();
  const [paperSize, setPaperSize] =
    useState<PaperSizeOption>(initialPaperSize);
  const [orientation, setOrientation] =
    useState<OrientationOption>(initialOrientation);
  const [duplexEdge, setDuplexEdge] =
    useState<DuplexEdgeOption>(initialDuplexEdge);
  const [sections, setSections] =
    useState<ReportPrintSections>(initialSections);
  const [exportingPdf, setExportingPdf] = useState(false);
  const didAutoPrintRef = useRef(false);

  const toggleSection = (key: keyof ReportPrintSections) => {
    setSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const hasAnyContent =
    Boolean(yearEndSummary) ||
    sections.includeSummaryStrip ||
    sections.includeRegister ||
    sections.includeBillTypeSummary ||
    sections.includeAmountSlabSummary;

  const handlePrint = useCallback(async () => {
    const ok = await confirmAction({
      tone: 'print',
      title: 'Print Report?',
      message: `Confirm printing "${reportTitle}" with the selected paper layout.`,
      details: [
        { label: 'Records', value: String(claims.length) },
        { label: 'Period', value: periodLabel },
        {
          label: 'Paper / Layout',
          value: `${paperSize.toUpperCase()} (${orientation}) · ${getDuplexEdgeLabel(duplexEdge)}`,
        },
      ],
      confirmLabel: 'Print Report',
    });
    if (!ok) return;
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
    document.body.classList.add('printing-a4-report');
    const restoreTitle = setTempPrintTitle(
      `${reportTitle || 'MIS-Bill-Report'}-${periodLabel || 'All'}`
    );
    attachSafePrintCleanup(() => {
      restoreTitle();
      document.body.classList.remove('printing-a4-report');
      clearDynamicPrintPageStyle();
    });
    try {
      window.print();
    } catch {
      restoreTitle();
      document.body.classList.remove('printing-a4-report');
      clearDynamicPrintPageStyle();
    }
  }, [confirmAction, reportTitle, claims.length, periodLabel, paperSize, orientation, duplexEdge]);

  useEffect(() => {
    const handleAfterPrint = () => {
      document.body.classList.remove('printing-a4-report');
      clearDynamicPrintPageStyle();
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('afterprint', handleAfterPrint);
      document.body.classList.remove('printing-a4-report');
      clearDynamicPrintPageStyle();
    };
  }, []);

  useEffect(() => {
    if (autoPrint && !didAutoPrintRef.current) {
      didAutoPrintRef.current = true;
      const frame = window.requestAnimationFrame(() => {
        void handlePrint();
      });
      return () => window.cancelAnimationFrame(frame);
    }
  }, [autoPrint, handlePrint]);

  const handleDownloadPdf = async () => {
    const ok = await confirmAction({
      tone: 'export',
      title: 'Export PDF File?',
      message: `Confirm downloading "${reportTitle}" as a PDF document.`,
      details: [
        { label: 'Records', value: String(claims.length) },
        {
          label: 'Paper / Layout',
          value: `${paperSize.toUpperCase()} (${orientation}${duplexEdge !== 'none' ? ` · ${getDuplexEdgeLabel(duplexEdge)}` : ''})`,
        },
      ],
      confirmLabel: 'Export PDF',
    });
    if (!ok) return;
    setExportingPdf(true);
    try {
      await exportBillReportToPdf(claims, bankMap, {
        periodLabel: `${periodLabel} (${selectionLabel})`,
        paperSize,
        orientation,
        duplexEdge,
        sections,
        yearEndSummary,
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const handleDownloadExcel = async () => {
    const ok = await confirmAction({
      tone: 'export',
      title: 'Export Excel File?',
      message: `Confirm downloading "${reportTitle}" as an Excel (.xlsx) workbook.`,
      details: [
        { label: 'Records', value: String(claims.length) },
        { label: 'Period', value: periodLabel },
      ],
      confirmLabel: 'Export Excel',
    });
    if (!ok) return;
    await exportBillReportToExcel(claims, bankMap, {
      periodLabel: `${periodLabel} (${selectionLabel})`,
      paperSize,
      orientation,
      yearEndSummary,
    });
  };

  return (
    <>
      <div className="no-print fixed inset-0 z-50 bg-slate-900/60 flex flex-col">
        {/* Top Modal Controls */}
        <div className="bg-white border-b border-slate-200 px-4 py-2.5 space-y-2 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {reportTitle} — Narrow-Fit Print Sheet
              </h2>
              <p className="text-[11px] text-slate-500">
                {selectionLabel} · {claims.length} bill
                {claims.length === 1 ? '' : 's'} · {paperSize.toUpperCase()} (
                {orientation})
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={paperSize}
                onChange={(e) =>
                  setPaperSize(e.target.value as PaperSizeOption)
                }
                aria-label="Paper Size"
                className="px-2 py-1 text-xs border border-slate-200 rounded-md bg-white"
              >
                <option value="a4">A4</option>
                <option value="legal">Legal</option>
                <option value="a5">A5</option>
                <option value="letter">Letter</option>
              </select>

              <div className="flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200">
                <button
                  type="button"
                  onClick={() => setOrientation('landscape')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md ${
                    orientation === 'landscape'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Landscape
                </button>
                <button
                  type="button"
                  onClick={() => setOrientation('portrait')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md ${
                    orientation === 'portrait'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Portrait
                </button>
              </div>

              <select
                value={duplexEdge}
                onChange={(e) =>
                  setDuplexEdge(e.target.value as DuplexEdgeOption)
                }
                aria-label="Duplex edge binding"
                className="px-2 py-1 text-xs border border-slate-200 rounded-md bg-white"
              >
                {DUPLEX_EDGE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleDownloadExcel}
                className="px-2.5 py-1.5 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 inline-flex items-center gap-1"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Excel</span>
              </button>

              <button
                type="button"
                disabled={exportingPdf || !hasAnyContent}
                onClick={() => void handleDownloadPdf()}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>
                  {exportingPdf
                    ? 'Generating...'
                    : `PDF (${paperSize.toUpperCase()})`}
                </span>
              </button>

              <button
                type="button"
                disabled={!hasAnyContent}
                onClick={handlePrint}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print ({paperSize.toUpperCase()})</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close Report Print Sheet"
                className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg border border-slate-200 bg-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Generated Report Sections Toggle Bar */}
          <div className="flex flex-wrap items-center gap-3 pt-1.5 border-t border-slate-100 text-[11px] text-slate-700">
            <span className="font-semibold text-slate-500 uppercase tracking-wide">
              Include in Print:
            </span>
            {(
              [
                ['includeSummaryStrip', 'KPI Totals'],
                ['includeRegister', 'BILL RECEIVE Register'],
                ['includeBillTypeSummary', 'Bill Type Summary'],
                ['includeAmountSlabSummary', 'Amount Slab Summary'],
                ['includeSignatures', 'Signatures'],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className="inline-flex items-center gap-1.5 cursor-pointer select-none"
              >
                <input
                  type="checkbox"
                  checked={sections[key]}
                  onChange={() => toggleSection(key)}
                  className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </div>

        {/* Scrollable Sheet Stage */}
        <div className="flex-1 overflow-auto p-2 sm:p-6 bg-slate-200/90">
          {hasAnyContent ? (
            <CompressedReportSheet
              claims={claims}
              bankMap={bankMap}
              periodLabel={periodLabel}
              selectionLabel={selectionLabel}
              reportTitle={reportTitle}
              paperSize={paperSize}
              orientation={orientation}
              sections={sections}
              sentInDcBillIds={sentInDcBillIds}
              yearEndSummary={yearEndSummary}
            />
          ) : (
            <div className="max-w-md mx-auto mt-16 p-6 bg-white rounded-xl border border-slate-300 text-center text-xs text-slate-600">
              Select at least one section above to include in the printed
              report.
            </div>
          )}
        </div>
      </div>

      {/* Isolated Print Portal */}
      {createPortal(
        <div id="a4-report-print-portal" className="hidden">
          <CompressedReportSheet
            claims={claims}
            bankMap={bankMap}
            periodLabel={periodLabel}
            selectionLabel={selectionLabel}
            reportTitle={reportTitle}
            paperSize={paperSize}
            orientation={orientation}
            sections={sections}
            sentInDcBillIds={sentInDcBillIds}
            yearEndSummary={yearEndSummary}
          />
        </div>,
        document.body
      )}
    </>
  );
};
