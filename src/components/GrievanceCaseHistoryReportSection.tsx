import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNudi } from '../contexts/NudiContext';
import { createPortal } from 'react-dom';
import { FileSpreadsheet, FileText, Printer, X } from 'lucide-react';
import { useConfirm } from '../contexts/ConfirmContext';
import {
  OrientationOption,
  PaperSizeOption,
} from '../services/reportExportService';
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
import {
  createDefaultGrievanceFormData,
  formatDdMmYyyy,
  formatRs,
  GrievanceCellFormData,
  OFFICE_INFO,
  parseGrievanceFormJson,
  ReimbursementClaim,
  StaffPublic,
  STATUS_LABELS,
  toSlashDate,
} from '../types/claims';
import { GrievanceCellFormModal } from './GrievanceCellFormModal';

interface GrievanceCaseHistoryReportSectionProps {
  claims: ReimbursementClaim[];
  actor?: StaffPublic;
  paperSize: PaperSizeOption;
  orientation: OrientationOption;
  periodLabel: string;
  onClaimUpdated?: () => void;
}

interface AutoFetchedRow {
  claim: ReimbursementClaim;
  ipNumber: string;
  ipName: string;
  relationship: string;
  roadAccidentInjury: string;
  privateHospitalName: string;
  dateOfAdmission: string;
  dateOfDischarge: string;
  diagnosis: string;
  approxAmountText: string;
  approxAmountValue: number;
}

function extractBaseForm(claim: ReimbursementClaim): GrievanceCellFormData {
  const parsed = parseGrievanceFormJson(claim.grievanceFormJson);
  if (parsed) return parsed;
  return createDefaultGrievanceFormData({
    ipName: claim.insuredFullName,
    ipCardNo: claim.insuredNumber,
    relationship: claim.patientRelation || 'Self',
    approxAmountClaimed:
      claim.claimedAmount > 0 ? claim.claimedAmount.toFixed(2) : '',
    dateOfRegistration: '',
    dated: toSlashDate(claim.receivedDate, claim.receivedDateIso),
  });
}

function extractAutoRow(claim: ReimbursementClaim): AutoFetchedRow {
  const parsed = parseGrievanceFormJson(claim.grievanceFormJson);
  const approxAmountText =
    parsed?.approxAmountClaimed ||
    (claim.claimedAmount > 0 ? claim.claimedAmount.toFixed(2) : '');
  const numeric = Number(String(approxAmountText).replace(/,/g, '').trim());
  const approxAmountValue = Number.isFinite(numeric) && numeric > 0 ? numeric : 0;

  return {
    claim,
    ipNumber: (parsed?.ipCardNo || claim.insuredNumber || '—').trim(),
    ipName: (parsed?.ipName || claim.insuredFullName || '—').trim(),
    relationship: (
      parsed?.relationship ||
      claim.patientRelation ||
      'Self'
    ).trim(),
    roadAccidentInjury: (parsed?.roadAccidentInjury || '').trim(),
    privateHospitalName: (
      parsed?.privateHospitalName ||
      claim.providerFacility ||
      ''
    ).trim(),
    dateOfAdmission: (parsed?.dateOfAdmission || '').trim(),
    dateOfDischarge: (parsed?.dateOfDischarge || '').trim(),
    diagnosis: (parsed?.diagnosis || claim.diagnosisOrNotes || '').trim(),
    approxAmountText,
    approxAmountValue,
  };
}

export const GrievanceCaseHistoryReportSection: React.FC<
  GrievanceCaseHistoryReportSectionProps
> = ({ claims, paperSize, orientation, periodLabel }) => {
  const [showAllClaims, setShowAllClaims] = useState(false);
  const [activeModalClaim, setActiveModalClaim] =
    useState<ReimbursementClaim | null>(null);
  const [showPrintPreview, setShowPrintPreview] = useState(false);
  const confirmAction = useConfirm();
  const { bi } = useNudi();
  const [modalPaperSize, setModalPaperSize] =
    useState<PaperSizeOption>(paperSize);
  const [modalOrientation, setModalOrientation] =
    useState<OrientationOption>(orientation);
  const [modalDuplexEdge, setModalDuplexEdge] =
    useState<DuplexEdgeOption>('none');
  const pageStyleRef = useRef<HTMLStyleElement | null>(null);

  const visibleClaims = useMemo(() => {
    if (showAllClaims) return claims;
    return claims.filter(
      (c) =>
        c.billType === 'Grievance Cell Bill' ||
        Boolean((c.grievanceFormJson || '').trim())
    );
  }, [claims, showAllClaims]);

  const rows = useMemo(
    () => visibleClaims.map((claim) => extractAutoRow(claim)),
    [visibleClaims]
  );

  const totalApproxAmount = useMemo(
    () => rows.reduce((sum, r) => sum + r.approxAmountValue, 0),
    [rows]
  );

  const executePrint = async (
    targetPaper: PaperSizeOption,
    targetOrientation: OrientationOption
  ) => {
    const ok = await confirmAction({
      tone: 'print',
      title: 'Print Grievance History Report?',
      message: 'Confirm printing the Grievance Case History Report.',
      details: [
        { label: 'Records', value: String(rows.length) },
        {
          label: 'Paper / Layout',
          value: `${targetPaper.toUpperCase()} (${targetOrientation}) · ${getDuplexEdgeLabel(modalDuplexEdge)}`,
        },
        {
          label: 'Total Approx.',
          value: `Rs. ${formatRs(totalApproxAmount)}`,
        },
      ],
      confirmLabel: 'Print Report',
    });
    if (!ok) return;
    const previousTitle = document.title;
    const prevOverflow = document.body.style.overflow;
    document.title = `Grievance-Case-History-Report-${formatDdMmYyyy()}`;
    const styleId = 'dynamic-print-page-size';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = buildPrintPageStyle(
      targetPaper,
      targetOrientation,
      '8mm 5mm 6mm 5mm',
      7,
      modalDuplexEdge
    );
    document.body.classList.remove(
      'printing-a7-ack',
      'printing-a4-report',
      'printing-a4-dc-bill',
      'printing-a4-grievance',
      'printing-a4-payment',
      'printing-a4-dc-bill-report',
      'printing-a4-received-list',
      'printing-a4-ip-bill-book'
    );
    document.body.style.overflow = 'visible';
    document.body.classList.add('printing-a4-grievance-report');

    const portalEl = document.getElementById('a4-grievance-report-print-portal');
    if (portalEl) {
      void portalEl.offsetHeight;
    }

    const cleanup = () => {
      document.title = previousTitle;
      document.body.classList.remove('printing-a4-grievance-report');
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

  const handleOpenPrintPreview = () => {
    setModalPaperSize(paperSize);
    setModalOrientation(orientation);
    setShowPrintPreview(true);
  };

  useEffect(() => {
    if (!showPrintPreview) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowPrintPreview(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [showPrintPreview]);

  useEffect(() => {
    return () => {
      document.body.classList.remove('printing-a4-grievance-report');
      if (pageStyleRef.current) {
        pageStyleRef.current.remove();
        pageStyleRef.current = null;
      }
    };
  }, []);

  const handleExportExcel = async () => {
    const ok = await confirmAction({
      tone: 'export',
      title: 'Export Grievance History Excel?',
      message:
        'Confirm exporting the Grievance Case History Report as an Excel (.xlsx) file.',
      details: [
        { label: 'Records', value: String(rows.length) },
        {
          label: 'Total Approx.',
          value: `Rs. ${formatRs(totalApproxAmount)}`,
        },
      ],
      confirmLabel: 'Export Excel',
    });
    if (!ok) return;
    const XLSX = await import('xlsx');
    const headers = [
      'SL No',
      'S.No / FY',
      'Received Date',
      'IP Number',
      'IP Name',
      'Relationship',
      '1. Road Accident / Employment Injury',
      '2. Name of the Private Hospital',
      '3. Date of Admission',
      '4. Date of Discharge',
      '5. Diagnosis',
      '6. Approx. Amount Claimed (Rs.)',
      'Status',
    ];
    const dataRows = rows.map((r, idx) => [
      idx + 1,
      r.claim.serialNumber,
      r.claim.receivedDate,
      r.ipNumber,
      r.ipName,
      r.relationship,
      r.roadAccidentInjury || '—',
      r.privateHospitalName || '—',
      r.dateOfAdmission || '—',
      r.dateOfDischarge || '—',
      r.diagnosis || '—',
      Number(r.approxAmountValue.toFixed(2)),
      STATUS_LABELS[r.claim.status],
    ]);
    const aoa = [
      [OFFICE_INFO.government],
      [OFFICE_INFO.title],
      [`${OFFICE_INFO.dispensary} · ${OFFICE_INFO.address}`],
      [
        `Grievance Cell Committee Form — 03. Case History Report (${periodLabel})`,
      ],
      [],
      headers,
      ...dataRows,
      [],
      [
        'TOTAL',
        `${rows.length} Cases`,
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        Number(totalApproxAmount.toFixed(2)),
        '',
      ],
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 6 },
      { wch: 13 },
      { wch: 14 },
      { wch: 16 },
      { wch: 22 },
      { wch: 14 },
      { wch: 26 },
      { wch: 28 },
      { wch: 16 },
      { wch: 16 },
      { wch: 30 },
      { wch: 18 },
      { wch: 16 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Grievance Case History');
    XLSX.writeFile(wb, `grievance-case-history-${formatDdMmYyyy()}.xlsx`);
  };

  const renderPrintContent = (
    targetPaper: PaperSizeOption,
    targetOrientation: OrientationOption
  ) => {
    const scale = getPrintSheetScale(targetPaper, targetOrientation, 'ultra');
    const isPortrait = targetOrientation === 'portrait';
    const colWidths = isPortrait
      ? [
          '2.8%',
          '7.5%',
          '8%',
          '8.5%',
          '6.2%',
          '11%',
          '12.5%',
          '7.4%',
          '7.4%',
          '14.7%',
          '8%',
          '6%',
        ]
      : [
          '2.5%',
          '7%',
          '7.5%',
          '8.5%',
          '6%',
          '11.5%',
          '13.5%',
          '7.5%',
          '7.5%',
          '15.5%',
          '7.5%',
          '5.5%',
        ];

    return (
      <div className="bg-white text-black w-full box-border">
        <div
          className={`flex items-start justify-between gap-2 border-b-2 border-slate-900 ${scale.headerPad}`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <img
              src={OFFICE_INFO.logoPath}
              alt="ESIS Logo"
              className={`${scale.logoSize} object-contain shrink-0`}
            />
            <div className="min-w-0">
              <p
                className={`${scale.govText} font-semibold text-slate-700 leading-tight`}
              >
                {OFFICE_INFO.government}
              </p>
              <p
                className={`${scale.titleText} font-bold text-slate-900 uppercase leading-tight`}
              >
                {OFFICE_INFO.title}
              </p>
              <p
                className={`${scale.subTitleText} font-semibold text-slate-800 uppercase leading-tight`}
              >
                {OFFICE_INFO.dispensary}
              </p>
            </div>
          </div>
          <div className={`text-right shrink-0 leading-tight ${scale.metaText}`}>
            <p className={`font-bold text-slate-900 uppercase ${scale.subTitleText}`}>
              Grievance Cell Committee — 03. Case History Report
            </p>
            <p className="text-slate-700">{periodLabel}</p>
            <p className="text-slate-600">
              Cases: {rows.length} · {targetPaper.toUpperCase()} (
              {targetOrientation}) · Printed: {formatDdMmYyyy()}
            </p>
          </div>
        </div>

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
              <th
                className={`${scale.headPad} ${PRINT_CELL_WRAP} border border-slate-700 text-center`}
              >
                #
              </th>
              <th
                className={`${scale.headPad} ${PRINT_CELL_WRAP} border border-slate-700`}
              >
                S.No / Date
              </th>
              <th
                className={`${scale.headPad} ${PRINT_CELL_WRAP} border border-slate-700`}
              >
                IP Number
              </th>
              <th
                className={`${scale.headPad} ${PRINT_CELL_WRAP} border border-slate-700`}
              >
                IP Name
              </th>
              <th
                className={`${scale.headPad} ${PRINT_CELL_WRAP} border border-slate-700`}
              >
                Relationship
              </th>
              <th
                className={`${scale.headPad} ${PRINT_CELL_WRAP} border border-slate-700`}
              >
                1. Road Accident / Emp. Injury
              </th>
              <th
                className={`${scale.headPad} ${PRINT_CELL_WRAP} border border-slate-700`}
              >
                2. Private Hospital Name
              </th>
              <th
                className={`${scale.headPad} ${PRINT_CELL_WRAP} border border-slate-700`}
              >
                3. Date of Admission
              </th>
              <th
                className={`${scale.headPad} ${PRINT_CELL_WRAP} border border-slate-700`}
              >
                4. Date of Discharge
              </th>
              <th
                className={`${scale.headPad} ${PRINT_CELL_WRAP} border border-slate-700`}
              >
                5. Diagnosis
              </th>
              <th
                className={`${scale.headPad} ${PRINT_CELL_WRAP} border border-slate-700 text-right`}
              >
                6. Approx. Amt (Rs.)
              </th>
              <th
                className={`${scale.headPad} ${PRINT_CELL_WRAP} border border-slate-700`}
              >
                Status
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={12}
                  className={`${scale.cellPad} py-3 border border-slate-400 text-center text-slate-600`}
                >
                  No Grievance Cell Committee cases found in this filter.
                </td>
              </tr>
            ) : (
              rows.map((r, idx) => (
                <tr
                  key={`gpr-${r.claim.id}`}
                  className="align-top odd:bg-white even:bg-slate-50"
                >
                  <td
                    className={`${scale.cellPad} ${PRINT_NUM_WRAP} border border-slate-400 text-center`}
                  >
                    {idx + 1}
                  </td>
                  <td
                    className={`${scale.cellPad} ${PRINT_NUM_WRAP} border border-slate-400`}
                  >
                    <div className="font-bold">{r.claim.serialNumber}</div>
                    <div className="text-slate-600">{r.claim.receivedDate}</div>
                  </td>
                  <td
                    className={`${scale.cellPad} ${PRINT_NUM_WRAP} border border-slate-400 font-semibold`}
                  >
                    {r.ipNumber}
                  </td>
                  <td
                    className={`${scale.cellPad} ${PRINT_CELL_WRAP} border border-slate-400 font-semibold`}
                  >
                    {r.ipName}
                  </td>
                  <td
                    className={`${scale.cellPad} ${PRINT_CELL_WRAP} border border-slate-400`}
                  >
                    {r.relationship}
                  </td>
                  <td
                    className={`${scale.cellPad} ${PRINT_CELL_WRAP} border border-slate-400`}
                  >
                    {r.roadAccidentInjury || '—'}
                  </td>
                  <td
                    className={`${scale.cellPad} ${PRINT_CELL_WRAP} border border-slate-400`}
                  >
                    {r.privateHospitalName || '—'}
                  </td>
                  <td
                    className={`${scale.cellPad} ${PRINT_NUM_WRAP} border border-slate-400`}
                  >
                    {r.dateOfAdmission || '—'}
                  </td>
                  <td
                    className={`${scale.cellPad} ${PRINT_NUM_WRAP} border border-slate-400`}
                  >
                    {r.dateOfDischarge || '—'}
                  </td>
                  <td
                    className={`${scale.cellPad} ${PRINT_CELL_WRAP} border border-slate-400`}
                  >
                    {r.diagnosis || '—'}
                  </td>
                  <td
                    className={`${scale.cellPad} ${PRINT_NUM_WRAP} border border-slate-400 text-right font-semibold`}
                  >
                    {r.approxAmountValue > 0
                      ? formatRs(r.approxAmountValue)
                      : '—'}
                  </td>
                  <td
                    className={`${scale.cellPad} ${PRINT_CELL_WRAP} border border-slate-400`}
                  >
                    {STATUS_LABELS[r.claim.status]}
                  </td>
                </tr>
              ))
            )}
          </tbody>
          <tfoot>
            <tr className="bg-slate-100 font-bold">
              <td
                colSpan={10}
                className={`${scale.headPad} ${PRINT_CELL_WRAP} border border-slate-700 text-right`}
              >
                TOTAL ({rows.length} Cases)
              </td>
              <td
                className={`${scale.headPad} ${PRINT_NUM_WRAP} border border-slate-700 text-right`}
              >
                {formatRs(totalApproxAmount)}
              </td>
              <td
                className={`${scale.headPad} border border-slate-700`}
              />
            </tr>
          </tfoot>
        </table>
      </div>
    );
  };

  const previewScale = getPrintSheetScale(
    modalPaperSize,
    modalOrientation,
    'ultra'
  );

  return (
    <>
      <section className="no-print bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-3 py-2.5 sm:px-4 sm:py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0">
            <h2 className="text-xs sm:text-sm font-semibold text-slate-900">
              {bi(
                'Grievance Cell Committee Form — 03. Case History (Auto-Fetch)',
                'ಗ್ರೀವೆನ್ಸ್ ಸೆಲ್ ಸಮಿತಿ ನಮೂನೆ — 03. ಕೇಸ್ ಹಿಸ್ಟರಿ (ಸ್ವಯಂ ಸಂಗ್ರಹ)'
              )}
            </h2>
            <p className="text-[11px] text-slate-500">
              {bi(
                'Read-only auto-fetched summary with separate IP Number, IP Name, and Relationship columns plus all 6 Case History fields. Open the official A4 form to view or print an individual case.',
                'IP ಸಂಖ್ಯೆ, ಹೆಸರು, ಸಂಬಂಧ ಹಾಗೂ 6 ಕೇಸ್ ಹಿಸ್ಟರಿ ಕ್ಷೇತ್ರಗಳ ಸಾರಾಂಶ. ಪ್ರತ್ಯೇಕ ಪ್ರಕರಣ ವೀಕ್ಷಿಸಲು ಅಥವಾ ಪ್ರಿಂಟ್ ತೆಗೆಯಲು ಅಧಿಕೃತ A4 ನಮೂನೆಯನ್ನು ತೆರೆಯಿರಿ.'
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowAllClaims((v) => !v)}
              className="px-2.5 py-1 text-[11px] font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 whitespace-nowrap"
            >
              {showAllClaims
                ? 'Grievance Bills Only'
                : `Show All Bills (${claims.length})`}
            </button>

            <button
              type="button"
              onClick={() => void handleExportExcel()}
              disabled={rows.length === 0}
              className="px-2.5 py-1 text-[11px] font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3 h-3" />
              <span>Excel</span>
            </button>

            <button
              type="button"
              onClick={handleOpenPrintPreview}
              className="px-2.5 py-1 text-[11px] font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Printer className="w-3 h-3" />
              <span>Print ({paperSize.toUpperCase()})</span>
            </button>
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No Grievance Cell Committee bills found in this filter. Click{' '}
            <button
              type="button"
              onClick={() => setShowAllClaims(true)}
              className="font-semibold text-teal-700 underline"
            >
              Show All Bills ({claims.length})
            </button>{' '}
            to view all bills.
          </div>
        ) : (
          <>
            {/* Mobile Cards (<640px) */}
            <div className="sm:hidden print:hidden divide-y divide-slate-100">
              {rows.map((r, idx) => (
                <article key={r.claim.id} className="p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-mono font-bold text-teal-800">
                        #{idx + 1} · {r.claim.serialNumber}
                      </p>
                      <p className="text-xs font-semibold text-slate-900 mt-0.5 break-words">
                        {r.ipName}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500">
                        IP {r.ipNumber} · {r.claim.receivedDate}
                      </p>
                    </div>
                    <span className="text-xs font-mono font-bold text-slate-900 whitespace-nowrap shrink-0">
                      {r.approxAmountValue > 0 ? `₹${formatRs(r.approxAmountValue)}` : '—'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-700 space-y-0.5">
                    {r.privateHospitalName && (
                      <p><span className="text-slate-500">Hospital:</span> {r.privateHospitalName}</p>
                    )}
                    {r.diagnosis && (
                      <p><span className="text-slate-500">Diagnosis:</span> {r.diagnosis}</p>
                    )}
                    {(r.dateOfAdmission || r.dateOfDischarge) && (
                      <p className="font-mono">
                        <span className="font-sans text-slate-500">Adm/Dis:</span>{' '}
                        {r.dateOfAdmission || '—'} → {r.dateOfDischarge || '—'}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] font-medium text-slate-600 truncate">
                      {STATUS_LABELS[r.claim.status]}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveModalClaim(r.claim)}
                      className="px-2.5 py-1.5 text-[11px] font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <FileText className="w-3 h-3" />
                      <span>Open / Print</span>
                    </button>
                  </div>
                </article>
              ))}
              <div className="p-3 bg-slate-50 flex items-center justify-between text-xs font-bold text-slate-900">
                <span>Total ({rows.length} cases)</span>
                <span className="font-mono text-teal-800">Rs. {formatRs(totalApproxAmount)}</span>
              </div>
            </div>

            {/* Desktop & Print Table (>=640px) */}
            <div className="hidden sm:block print:block overflow-x-auto">
              <table className="w-full min-w-[1440px] text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2 px-2.5 text-center whitespace-nowrap">
                    #
                  </th>
                  <th className="py-2 px-2.5 whitespace-nowrap">S.No / Date</th>
                  <th className="py-2 px-2.5 whitespace-nowrap">IP Number</th>
                  <th className="py-2 px-2.5 min-w-[150px]">IP Name</th>
                  <th className="py-2 px-2.5 whitespace-nowrap">
                    Relationship
                  </th>
                  <th className="py-2 px-2.5 min-w-[160px]">
                    1. Road Accident / Emp. Injury
                  </th>
                  <th className="py-2 px-2.5 min-w-[180px]">
                    2. Name of Private Hospital
                  </th>
                  <th className="py-2 px-2.5 whitespace-nowrap">
                    3. Date of Admission
                  </th>
                  <th className="py-2 px-2.5 whitespace-nowrap">
                    4. Date of Discharge
                  </th>
                  <th className="py-2 px-2.5 min-w-[190px]">5. Diagnosis</th>
                  <th className="py-2 px-2.5 text-right whitespace-nowrap">
                    6. Approx. Amt Claimed (Rs.)
                  </th>
                  <th className="py-2 px-2.5 whitespace-nowrap">Status</th>
                  <th className="py-2 px-2.5 text-right whitespace-nowrap">
                    Form
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r, idx) => (
                  <tr
                    key={r.claim.id}
                    className="align-top hover:bg-slate-50/80"
                  >
                    <td className="py-2 px-2.5 text-center font-mono text-slate-500">
                      {idx + 1}
                    </td>
                    <td className="py-2 px-2.5 whitespace-nowrap">
                      <div className="font-mono font-bold text-teal-800">
                        {r.claim.serialNumber}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {r.claim.receivedDate}
                      </div>
                    </td>
                    <td className="py-2 px-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {r.ipNumber}
                    </td>
                    <td className="py-2 px-2.5 font-medium text-slate-900">
                      {r.ipName}
                    </td>
                    <td className="py-2 px-2.5 text-slate-700 whitespace-nowrap">
                      {r.relationship}
                    </td>
                    <td className="py-2 px-2.5 text-slate-800">
                      {r.roadAccidentInjury || '—'}
                    </td>
                    <td className="py-2 px-2.5 text-slate-800">
                      {r.privateHospitalName || '—'}
                    </td>
                    <td className="py-2 px-2.5 font-mono text-slate-700 whitespace-nowrap">
                      {r.dateOfAdmission || '—'}
                    </td>
                    <td className="py-2 px-2.5 font-mono text-slate-700 whitespace-nowrap">
                      {r.dateOfDischarge || '—'}
                    </td>
                    <td className="py-2 px-2.5 text-slate-800">
                      {r.diagnosis || '—'}
                    </td>
                    <td className="py-2 px-2.5 text-right font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {r.approxAmountValue > 0
                        ? formatRs(r.approxAmountValue)
                        : '—'}
                    </td>
                    <td className="py-2 px-2.5 text-slate-700 whitespace-nowrap">
                      {STATUS_LABELS[r.claim.status]}
                    </td>
                    <td className="py-2 px-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setActiveModalClaim(r.claim)}
                        title="Open & Print Official A4 Grievance Cell Form"
                        className="px-2 py-1 text-[11px] font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded hover:bg-teal-100 inline-flex items-center gap-1"
                      >
                        <FileText className="w-3 h-3" />
                        <span>Open / Print A4</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-900">
                  <td colSpan={10} className="py-2 px-2.5 text-right">
                    Total Approx. Amount ({rows.length} cases)
                  </td>
                  <td className="py-2 px-2.5 text-right font-mono text-teal-800 whitespace-nowrap">
                    Rs. {formatRs(totalApproxAmount)}
                  </td>
                  <td colSpan={2} className="py-2 px-2.5" />
                </tr>
              </tfoot>
              </table>
            </div>
          </>
        )}
      </section>

      {activeModalClaim && (
        <GrievanceCellFormModal
          initialData={extractBaseForm(activeModalClaim)}
          title={`Grievance Cell Form — ${activeModalClaim.serialNumber}`}
          subtitle={`${activeModalClaim.insuredFullName} · IP ${activeModalClaim.insuredNumber}`}
          saving={false}
          readOnly={true}
          onSave={async () => {}}
          onClose={() => setActiveModalClaim(null)}
        />
      )}

      {showPrintPreview &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Print Preview — Grievance Cell Case History"
            className="no-print fixed inset-0 z-50 bg-slate-900/70 flex flex-col p-3 sm:p-6"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowPrintPreview(false);
            }}
          >
            <div className="w-full max-w-6xl mx-auto bg-white rounded-xl shadow-2xl border border-slate-300 flex flex-col max-h-full overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Print Preview — Grievance Cell 03. Case History Report
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {rows.length} cases · Separate IP Number, IP Name &amp;
                    Relationship columns
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={modalPaperSize}
                    onChange={(e) =>
                      setModalPaperSize(e.target.value as PaperSizeOption)
                    }
                    aria-label="Preview paper size"
                    className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                  >
                    <option value="a4">A4 Paper</option>
                    <option value="legal">Legal Paper</option>
                    <option value="a5">A5 Paper</option>
                    <option value="letter">Letter Paper</option>
                  </select>
                  <select
                    value={modalOrientation}
                    onChange={(e) =>
                      setModalOrientation(e.target.value as OrientationOption)
                    }
                    aria-label="Preview orientation"
                    className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                  >
                    <option value="landscape">Landscape</option>
                    <option value="portrait">Portrait</option>
                  </select>
                  <select
                    value={modalDuplexEdge}
                    onChange={(e) =>
                      setModalDuplexEdge(e.target.value as DuplexEdgeOption)
                    }
                    aria-label="Preview duplex edge binding"
                    className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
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
                    disabled={rows.length === 0}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      executePrint(modalPaperSize, modalOrientation)
                    }
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 inline-flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print Now</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPrintPreview(false)}
                    aria-label="Close print preview"
                    className="p-1.5 text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-auto bg-slate-200/80 p-2 sm:p-4">
                <div
                  style={{ width: `${previewScale.sheetWidthMm}mm` }}
                  className="mx-auto bg-white shadow-lg border border-slate-300 p-[4mm] box-border"
                >
                  {renderPrintContent(modalPaperSize, modalOrientation)}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {createPortal(
        <div id="a4-grievance-report-print-portal" className="hidden print:block">
          {renderPrintContent(
            showPrintPreview ? modalPaperSize : paperSize,
            showPrintPreview ? modalOrientation : orientation
          )}
        </div>,
        document.body
      )}
    </>
  );
};
