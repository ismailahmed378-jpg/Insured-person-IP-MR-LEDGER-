import {
  BILL_TYPE_OPTIONS,
  BillType,
  formatIsoTimestampDdMmYyyy,
  formatRs,
  getClaimDisplayStatus,
  IpBankAccount,
  OFFICE_INFO,
  parseGrievanceFormJson,
  ReimbursementClaim,
} from '../types/claims';
import {
  buildMsSanctionRegister,
  formatIsoDdMmYyyy,
} from '../utils/msSanction';
import { YearEndReconciliation } from '../utils/yearEndSummary';

export type PaperSizeOption = 'a4' | 'legal' | 'a5' | 'letter';
export type OrientationOption = 'landscape' | 'portrait';

export interface ReportPrintSections {
  includeSummaryStrip: boolean;
  includeRegister: boolean;
  includeBillTypeSummary: boolean;
  includeAmountSlabSummary: boolean;
  includeSignatures: boolean;
}

export const DEFAULT_REPORT_SECTIONS: ReportPrintSections = {
  includeSummaryStrip: true,
  includeRegister: true,
  includeBillTypeSummary: true,
  includeAmountSlabSummary: true,
  includeSignatures: true,
};

export interface ReportExportMeta {
  periodLabel: string;
  paperSize: PaperSizeOption;
  orientation: OrientationOption;
  duplexEdge?: 'none' | 'long_edge' | 'short_edge';
  sections?: ReportPrintSections;
  yearEndSummary?: YearEndReconciliation | null;
}

function safeExcelCell(value: string | number): string | number {
  if (typeof value !== 'string') return value;
  if (/^[=+\-@\t\r]/.test(value)) {
    return `'${value}`;
  }
  return value;
}

function resolveBank(
  claim: ReimbursementClaim,
  bankMap: Record<string, IpBankAccount>
) {
  const linked = bankMap[claim.ipKey];
  return {
    accountNumber: linked?.accountNumber || claim.accountNumber || '—',
    bankName: linked?.bankName || claim.bankName || '—',
    branchName: linked?.branchName || claim.branchName || '—',
    micrCode: linked?.micrCode || claim.micrCode || '—',
    ifscCode: linked?.ifscCode || claim.ifscCode || '—',
  };
}

export async function exportBillReportToExcel(
  claims: ReimbursementClaim[],
  bankMap: Record<string, IpBankAccount>,
  meta: ReportExportMeta
): Promise<void> {
  const XLSX = await import('xlsx');
  const headerRows = [
    [OFFICE_INFO.government],
    [OFFICE_INFO.title],
    [`${OFFICE_INFO.dispensary} · ${OFFICE_INFO.address}`],
    [`Bill Receive & Pharmacist Scrutiny Statement Report — ${meta.periodLabel}`],
    [],
    [
      'S.No / FY',
      'Date (dd-mm-yyyy)',
      'Insured Person Name (IP)',
      'Relation to IP',
      'Insured Number (IP)',
      'Mobile Number',
      'Bill Type',
      'Claim Amount (Rs.)',
      'Approved Amount (Rs.)',
      'Account Number',
      'Bank Name',
      'Branch Name',
      'MICR Code',
      'IFSC Code',
      'Status',
      'Sent to Verify Date',
      'Sent to DC Bill Date',
      'Sent to Pharmacist Scrutiny Statement Date',
      'Forwarded to Payment Date',
      'Objection Date',
      'Objection Reason',
      'Received By',
      'Pharmacist',
    ],
  ];

  let totalClaimed = 0;
  let totalApproved = 0;

  const dataRows = claims.map((c) => {
    const bank = resolveBank(c, bankMap);
    totalClaimed += c.claimedAmount;
    totalApproved += c.approvedAmount;
    return [
      safeExcelCell(c.serialNumber),
      safeExcelCell(c.receivedDate),
      safeExcelCell(c.insuredFullName),
      safeExcelCell(c.patientRelation || 'Self'),
      safeExcelCell(c.insuredNumber),
      safeExcelCell(c.mobileNumber || '—'),
      safeExcelCell(c.billType || 'Medicine'),
      Number(c.claimedAmount.toFixed(2)),
      Number(c.approvedAmount.toFixed(2)),
      safeExcelCell(bank.accountNumber),
      safeExcelCell(bank.bankName),
      safeExcelCell(bank.branchName),
      safeExcelCell(bank.micrCode),
      safeExcelCell(bank.ifscCode),
      safeExcelCell(getClaimDisplayStatus(c)),
      safeExcelCell(
        c.sentToVerifyAtIso
          ? formatIsoTimestampDdMmYyyy(c.sentToVerifyAtIso)
          : '—'
      ),
      safeExcelCell(
        c.sentToDcBillAtIso
          ? formatIsoTimestampDdMmYyyy(c.sentToDcBillAtIso)
          : '—'
      ),
      safeExcelCell(
        c.sentToStatementAtIso
          ? formatIsoTimestampDdMmYyyy(c.sentToStatementAtIso)
          : '—'
      ),
      safeExcelCell(
        c.forwardedToPaymentAtIso
          ? formatIsoTimestampDdMmYyyy(c.forwardedToPaymentAtIso)
          : '—'
      ),
      safeExcelCell(
        c.objectionRaisedAtIso
          ? formatIsoTimestampDdMmYyyy(c.objectionRaisedAtIso)
          : '—'
      ),
      safeExcelCell(c.objectionReason || '—'),
      safeExcelCell(`@${c.receivedByUsername}`),
      safeExcelCell(
        c.pharmacistUsername ? `@${c.pharmacistUsername}` : 'Pending'
      ),
    ];
  });

  const footerRow = [
    'TOTAL',
    `${claims.length} Bills`,
    '',
    '',
    '',
    '',
    '',
    Number(totalClaimed.toFixed(2)),
    Number(totalApproved.toFixed(2)),
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
  ];

  const sheetData = [...headerRows, ...dataRows, [], footerRow];
  const ws = XLSX.utils.aoa_to_sheet(sheetData);
  ws['!cols'] = [
    { wch: 15 },
    { wch: 14 },
    { wch: 24 },
    { wch: 14 },
    { wch: 18 },
    { wch: 15 },
    { wch: 22 },
    { wch: 16 },
    { wch: 16 },
    { wch: 20 },
    { wch: 20 },
    { wch: 18 },
    { wch: 13 },
    { wch: 14 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 24 },
    { wch: 22 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
  ];
  ws['!autofilter'] = { ref: `A6:W${6 + dataRows.length}` };
  ws['!margins'] = { left: 0.3, right: 0.3, top: 0.45, bottom: 0.45, header: 0.2, footer: 0.2 };

  const wb = XLSX.utils.book_new();
  if (meta.yearEndSummary) {
    const ye = meta.yearEndSummary;
    const yeRows: Array<Array<string | number>> = [
      [OFFICE_INFO.government],
      [OFFICE_INFO.title],
      [`Year-End Settlement Reconciliation — ${ye.yearLabel} (${meta.periodLabel})`],
      [],
      ['Section / Status', 'Bills', 'Claimed (Rs.)', 'Approved / Paid (Rs.)', 'Effective Remaining (Rs.)'],
      ['Opening Pending (Prior Years Carry-Forward)', ye.openingPendingCount, ye.openingPendingClaimed, ye.openingPendingApproved, ye.openingPendingEffective],
      ['Received During Year', ye.receivedCount, ye.receivedClaimed, ye.receivedApproved, ''],
      ['Settled (With Bank UTR)', ye.settledWithUtrCount, ye.settledWithUtrClaimed, ye.settledWithUtrApproved, ''],
      ['Settled (Missing Bank UTR — Check)', ye.settledNoUtrCount, ye.settledNoUtrClaimed, ye.settledNoUtrApproved, ''],
      ['Remaining to Settlement (This Year Active)', ye.remainingCount, ye.remainingClaimed, ye.remainingApproved, ye.remainingEffective],
      ['   • At Bill Receive / Hospital Approval', ye.atBillReceiveCount, '', '', ye.atBillReceiveAmount],
      ['   • At Verifier / Statement', ye.atVerifierCount, '', '', ye.atVerifierAmount],
      ['   • Sent for Payment (Awaiting UTR)', ye.awaitingUtrCount, '', '', ye.awaitingUtrAmount],
      ['   • Active Objections', ye.activeObjectionCount, '', '', ye.activeObjectionAmount],
      ['Rejected', ye.rejectedCount, ye.rejectedClaimed, 0, 0],
      ['Prior-Year Bills Settled During This Year', ye.priorSettledThisYearCount, '', ye.priorSettledThisYearAmount, ''],
      ['CLOSING PENDING (Total Carry-Forward to Next Year)', ye.closingPendingCount, ye.closingPendingClaimed, ye.closingPendingApproved, ye.closingPendingEffective],
      [],
      ['12-Month Breakdown', 'Bills', 'Claimed (Rs.)', 'Approved (Rs.)', 'Settled Count', 'Settled (Rs.)', 'Pending Count', 'Remaining (Rs.)', 'Rejected'],
      ...ye.months.map((m) => [
        m.labelEn,
        m.count,
        m.claimed,
        m.approved,
        m.settledCount,
        m.settledAmount,
        m.pendingCount,
        m.remainingAmount,
        m.rejectedCount,
      ]),
      [
        'TOTAL',
        ye.receivedCount,
        ye.receivedClaimed,
        ye.receivedApproved,
        ye.settledTotalCount,
        ye.settledTotalAmount,
        ye.remainingCount,
        ye.remainingEffective,
        ye.rejectedCount,
      ],
    ];
    const yeWs = XLSX.utils.aoa_to_sheet(yeRows);
    yeWs['!cols'] = [
      { wch: 46 },
      { wch: 10 },
      { wch: 16 },
      { wch: 18 },
      { wch: 20 },
      { wch: 16 },
      { wch: 14 },
      { wch: 16 },
      { wch: 10 },
    ];
    yeWs['!margins'] = { left: 0.35, right: 0.35, top: 0.45, bottom: 0.45, header: 0.2, footer: 0.2 };
    XLSX.utils.book_append_sheet(wb, yeWs, 'Year-End Summary');
  }
  XLSX.utils.book_append_sheet(wb, ws, 'Bill Receive Report');

  // Second sheet: Bill Type Reports Summary
  const typeTotals: Record<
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
    const bt: BillType = (BILL_TYPE_OPTIONS as readonly string[]).includes(
      c.billType || ''
    )
      ? (c.billType as BillType)
      : 'Medicine';
    typeTotals[bt].count += 1;
    typeTotals[bt].claimed += c.claimedAmount || 0;
    typeTotals[bt].approved += c.approvedAmount || 0;
  }

  const above10k = { count: 0, claimed: 0, approved: 0 };
  const below10k = { count: 0, claimed: 0, approved: 0 };
  for (const c of claims) {
    const bucket = (c.claimedAmount || 0) > 10000 ? above10k : below10k;
    bucket.count += 1;
    bucket.claimed += c.claimedAmount || 0;
    bucket.approved += c.approvedAmount || 0;
  }

  const summarySheetRows = [
    [OFFICE_INFO.government],
    [OFFICE_INFO.title],
    [`Bill Type & Amount Slab Summary — ${meta.periodLabel}`],
    [],
    ['Bill Type', 'Total Bills', 'Claimed Amount (Rs.)', 'Approved Amount (Rs.)'],
    ...BILL_TYPE_OPTIONS.map((bt) => [
      bt,
      typeTotals[bt].count,
      Number(typeTotals[bt].claimed.toFixed(2)),
      Number(typeTotals[bt].approved.toFixed(2)),
    ]),
    [
      'TOTAL',
      claims.length,
      Number(totalClaimed.toFixed(2)),
      Number(totalApproved.toFixed(2)),
    ],
    [],
    [
      'Amount Slab Rectification (2-Row Split)',
      'Total Bills',
      'Claimed Amount (Rs.)',
      'Approved Amount (Rs.)',
    ],
    [
      'Above Rs. 10,000 (> Rs. 10,000)',
      above10k.count,
      Number(above10k.claimed.toFixed(2)),
      Number(above10k.approved.toFixed(2)),
    ],
    [
      'Below Rs. 10,000 (Rs. 10,000 & Below)',
      below10k.count,
      Number(below10k.claimed.toFixed(2)),
      Number(below10k.approved.toFixed(2)),
    ],
  ];
  const summaryWs = XLSX.utils.aoa_to_sheet(summarySheetRows);
  summaryWs['!cols'] = [{ wch: 36 }, { wch: 14 }, { wch: 22 }, { wch: 22 }];
  XLSX.utils.book_append_sheet(wb, summaryWs, 'Bill Type & Slab Summary');

  // Third sheet: Grievance Cell Committee Form — 03. Case History
  const grievanceClaims = claims.filter(
    (c) =>
      c.billType === 'Grievance Cell Bill' ||
      Boolean((c.grievanceFormJson || '').trim())
  );
  if (grievanceClaims.length > 0) {
    const grRows = grievanceClaims.map((c, idx) => {
      const gf = parseGrievanceFormJson(c.grievanceFormJson);
      const approx =
        gf?.approxAmountClaimed ||
        (c.claimedAmount > 0 ? c.claimedAmount.toFixed(2) : '');
      return [
        idx + 1,
        safeExcelCell(c.serialNumber),
        safeExcelCell(c.receivedDate),
        safeExcelCell(gf?.ipCardNo || c.insuredNumber),
        safeExcelCell(gf?.ipName || c.insuredFullName),
        safeExcelCell(gf?.relationship || c.patientRelation || 'Self'),
        safeExcelCell(gf?.roadAccidentInjury || '—'),
        safeExcelCell(gf?.privateHospitalName || c.providerFacility || '—'),
        safeExcelCell(gf?.dateOfAdmission || '—'),
        safeExcelCell(gf?.dateOfDischarge || '—'),
        safeExcelCell(gf?.diagnosis || c.diagnosisOrNotes || '—'),
        Number(String(approx).replace(/,/g, '')) || 0,
        safeExcelCell(getClaimDisplayStatus(c)),
      ];
    });
    const grWs = XLSX.utils.aoa_to_sheet([
      [OFFICE_INFO.government],
      [OFFICE_INFO.title],
      [`Grievance Cell Committee Form — 03. Case History (${meta.periodLabel})`],
      [],
      [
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
      ],
      ...grRows,
    ]);
    grWs['!cols'] = [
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
    grWs['!autofilter'] = { ref: `A5:M${5 + grRows.length}` };
    grWs['!margins'] = { left: 0.3, right: 0.3, top: 0.45, bottom: 0.45, header: 0.2, footer: 0.2 };
    XLSX.utils.book_append_sheet(wb, grWs, 'Grievance Case History');
  }

  // Automatically include MS Sanction (>10k) tracking sheet when > ₹10,000 bills exist
  const msReg = buildMsSanctionRegister(claims);
  if (msReg.rows.length > 0) {
    const msSheetRows = [
      [`MS Sanction Register (> Rs. 10,000) — ESI Hospital, Mysore (${meta.periodLabel})`],
      [],
      [
        'S.No',
        'Bill S.No',
        'Received Date',
        'IP Number',
        'IP Name',
        'Claimed (Rs.)',
        'MS Status',
        'Sent to MS Date',
        'Dispatch / Letter Ref.',
        'Return / Obj Date',
        'Days at Hospital',
        'MS Approved (Rs.)',
        'Remarks / Objection Reason',
      ],
      ...msReg.rows.map((r, idx) => [
        idx + 1,
        r.claim.serialNumber,
        r.claim.receivedDate,
        r.claim.insuredNumber,
        r.claim.insuredFullName,
        Number((Number(r.claim.claimedAmount) || 0).toFixed(2)),
        r.state === 'approved'
          ? 'Approved'
          : r.state === 'objection'
            ? 'Objection'
            : r.state === 'pending'
              ? 'Pending with MS'
              : 'Not Sent',
        r.ms?.sentDateIso ? formatIsoDdMmYyyy(r.ms.sentDateIso) : '',
        r.ms?.dispatchRef || '',
        r.ms?.returnDateIso ? formatIsoDdMmYyyy(r.ms.returnDateIso) : '',
        r.daysAtHospital ?? '',
        r.ms?.status === 'approved' && r.ms.approvedAmount > 0
          ? Number(r.ms.approvedAmount.toFixed(2))
          : '',
        r.ms?.remarks || '',
      ]),
    ];
    const msWs = XLSX.utils.aoa_to_sheet(msSheetRows);
    msWs['!cols'] = [
      { wch: 6 },
      { wch: 13 },
      { wch: 13 },
      { wch: 15 },
      { wch: 24 },
      { wch: 14 },
      { wch: 15 },
      { wch: 15 },
      { wch: 18 },
      { wch: 15 },
      { wch: 12 },
      { wch: 15 },
      { wch: 30 },
    ];
    msWs['!autofilter'] = { ref: `A3:M${3 + msReg.rows.length}` };
    msWs['!margins'] = { left: 0.3, right: 0.3, top: 0.45, bottom: 0.45, header: 0.2, footer: 0.2 };
    XLSX.utils.book_append_sheet(wb, msWs, 'MS Sanction >10k');
  }

  const safeSlug = meta.periodLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  XLSX.writeFile(wb, `esi-belawadi-bill-report-${safeSlug || 'all'}.xlsx`);
}

export function loadImageAsDataUrl(src: string): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 100;
        canvas.height = img.naturalHeight || 100;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

// Column percentage widths summing to 1.0 (14 narrow aligned columns)
const PDF_COL_FRACTIONS_LANDSCAPE = [
  0.025, // #
  0.065, // S.No
  0.062, // Date
  0.105, // IP Name
  0.045, // Rel
  0.078, // IP No.
  0.068, // Mobile
  0.072, // Bill Type
  0.064, // Claim
  0.064, // Appr.
  0.092, // A/C No.
  0.115, // Bank / Branch
  0.088, // IFSC / MICR
  0.057, // Status
];

const PDF_COL_FRACTIONS_PORTRAIT = [
  0.026, // #
  0.068, // S.No
  0.064, // Date
  0.106, // IP Name
  0.046, // Rel
  0.078, // IP No.
  0.066, // Mobile
  0.072, // Bill Type
  0.066, // Claim
  0.066, // Appr.
  0.092, // A/C No.
  0.112, // Bank / Branch
  0.082, // IFSC / MICR
  0.056, // Status
];

export async function exportBillReportToPdf(
  claims: ReimbursementClaim[],
  bankMap: Record<string, IpBankAccount>,
  meta: ReportExportMeta
): Promise<void> {
  const sections: ReportPrintSections = {
    ...DEFAULT_REPORT_SECTIONS,
    ...(meta.sections || {}),
  };

  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const doc = new jsPDF({
    orientation: meta.orientation,
    unit: 'mm',
    format: meta.paperSize,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const isPortrait = meta.orientation === 'portrait';
  const duplexEdge = meta.duplexEdge || 'none';
  const bindGutter = duplexEdge === 'none' ? 0 : 4;
  const marginX = 4 + (duplexEdge === 'long_edge' || (duplexEdge === 'short_edge' && !isPortrait) ? Math.round(bindGutter * 0.5) : 0);
  const topBase = 7 + (duplexEdge === 'short_edge' && isPortrait ? 3 : 0);
  const usableWidth = pageWidth - marginX * 2;
  const logoDataUrl = await loadImageAsDataUrl(OFFICE_INFO.logoPath);

  if (logoDataUrl) {
    doc.addImage(logoDataUrl, 'PNG', marginX, 5, 13, 13);
  }

  const textStartX = logoDataUrl ? marginX + 16 : marginX;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isPortrait ? 7 : 8);
  doc.setTextColor(15, 118, 110);
  doc.text(OFFICE_INFO.government, textStartX, 7.8);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isPortrait ? 8.5 : 10);
  doc.setTextColor(15, 23, 42);
  doc.text(OFFICE_INFO.title, textStartX, 11.4);

  doc.setFontSize(isPortrait ? 7.5 : 8.5);
  doc.text(OFFICE_INFO.dispensary, textStartX, 14.7);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isPortrait ? 6.5 : 7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(OFFICE_INFO.address, textStartX, 17.7);

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.35);
  doc.line(marginX, 19.6, pageWidth - marginX, 19.6);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isPortrait ? 7.2 : 8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Bill Receive Report — ${meta.periodLabel}`,
    marginX,
    23.4,
    { maxWidth: usableWidth * 0.72 }
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isPortrait ? 6.2 : 7.2);
  doc.setTextColor(71, 85, 105);
  const duplexLabel =
    duplexEdge === 'long_edge'
      ? ' · Flip Long Edge'
      : duplexEdge === 'short_edge'
        ? ' · Flip Short Edge'
        : '';
  doc.text(
    `Bills: ${claims.length} | ${meta.paperSize.toUpperCase()} (${meta.orientation}${duplexLabel})`,
    pageWidth - marginX,
    23.4,
    { align: 'right' }
  );

  let totalClaimed = 0;
  let totalApproved = 0;
  let totalDisallowed = 0;
  for (const c of claims) {
    totalClaimed += c.claimedAmount || 0;
    totalApproved += c.approvedAmount || 0;
    totalDisallowed += c.disallowedAmount || 0;
  }

  let cursorY = 26;

  // Compact Summary Strip
  if (sections.includeSummaryStrip) {
    autoTable(doc, {
      startY: cursorY,
      tableWidth: usableWidth,
      margin: { left: marginX, right: marginX, top: 6, bottom: 8 },
      styles: {
        fontSize: isPortrait ? 6.2 : 7,
        cellPadding: isPortrait ? 1.2 : 1.5,
        lineColor: [203, 213, 225],
        lineWidth: 0.15,
        halign: 'center',
      },
      headStyles: {
        fillColor: [241, 245, 249],
        textColor: [71, 85, 105],
        fontStyle: 'bold',
      },
      bodyStyles: {
        textColor: [15, 23, 42],
        fontStyle: 'bold',
      },
      head: [
        [
          'Total Bills',
          'Total Claimed (Rs.)',
          'Total Approved (Rs.)',
          'Total Disallowed (Rs.)',
        ],
      ],
      body: [
        [
          String(claims.length),
          `Rs. ${formatRs(totalClaimed)}`,
          `Rs. ${formatRs(totalApproved)}`,
          `Rs. ${formatRs(totalDisallowed)}`,
        ],
      ],
    });
    cursorY =
      ((doc as unknown as { lastAutoTable?: { finalY?: number } })
        .lastAutoTable?.finalY || cursorY + 12) + 3.5;
  }

  // Year-End Settlement Reconciliation & 12-Month Breakdown
  if (meta.yearEndSummary) {
    const ye = meta.yearEndSummary;
    const yeFont = meta.paperSize === 'a5' ? 5.0 : isPortrait ? 5.8 : 6.4;
    autoTable(doc, {
      startY: cursorY,
      tableWidth: usableWidth,
      margin: { left: marginX, right: marginX, top: topBase, bottom: 8 },
      styles: {
        fontSize: yeFont,
        cellPadding: 1.0,
        lineColor: [203, 213, 225],
        lineWidth: 0.1,
      },
      headStyles: {
        fillColor: [15, 61, 94],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
      },
      head: [
        [
          `Year-End Settlement Reconciliation (${ye.yearLabel})`,
          'Bills',
          'Claimed (Rs.)',
          'Approved / Paid (Rs.)',
          'Remaining (Rs.)',
        ],
      ],
      body: [
        ['Opening Pending (Prior Years)', String(ye.openingPendingCount), formatRs(ye.openingPendingClaimed), formatRs(ye.openingPendingApproved), formatRs(ye.openingPendingEffective)],
        ['Received During Year', String(ye.receivedCount), formatRs(ye.receivedClaimed), formatRs(ye.receivedApproved), '—'],
        ['Settled (With Bank UTR)', String(ye.settledWithUtrCount), formatRs(ye.settledWithUtrClaimed), formatRs(ye.settledWithUtrApproved), '—'],
        ...(ye.settledNoUtrCount > 0
          ? [['Settled (Missing Bank UTR)', String(ye.settledNoUtrCount), formatRs(ye.settledNoUtrClaimed), formatRs(ye.settledNoUtrApproved), '—']]
          : []),
        ['Remaining to Settlement (This Year)', String(ye.remainingCount), formatRs(ye.remainingClaimed), formatRs(ye.remainingApproved), formatRs(ye.remainingEffective)],
        ['   At Bill Receive / Hospital Approval', String(ye.atBillReceiveCount), '—', '—', formatRs(ye.atBillReceiveAmount)],
        ['   At Verifier / Statement', String(ye.atVerifierCount), '—', '—', formatRs(ye.atVerifierAmount)],
        ['   Sent for Payment (Awaiting UTR)', String(ye.awaitingUtrCount), '—', '—', formatRs(ye.awaitingUtrAmount)],
        ['   Active Objections', String(ye.activeObjectionCount), '—', '—', formatRs(ye.activeObjectionAmount)],
        ['Rejected', String(ye.rejectedCount), formatRs(ye.rejectedClaimed), '0.00', '0.00'],
        ...(ye.priorSettledThisYearCount > 0
          ? [['Prior-Year Bills Settled This Year', String(ye.priorSettledThisYearCount), '—', formatRs(ye.priorSettledThisYearAmount), '—']]
          : []),
        ['CLOSING PENDING (Carry-Forward)', String(ye.closingPendingCount), formatRs(ye.closingPendingClaimed), formatRs(ye.closingPendingApproved), formatRs(ye.closingPendingEffective)],
      ],
    });
    cursorY =
      ((doc as unknown as { lastAutoTable?: { finalY?: number } })
        .lastAutoTable?.finalY || cursorY + 20) + 3.0;

    autoTable(doc, {
      startY: cursorY,
      tableWidth: usableWidth,
      margin: { left: marginX, right: marginX, top: topBase, bottom: 8 },
      styles: {
        fontSize: yeFont,
        cellPadding: 0.9,
        lineColor: [203, 213, 225],
        lineWidth: 0.1,
      },
      headStyles: {
        fillColor: [15, 118, 110],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right' },
        7: { halign: 'right' },
        8: { halign: 'right' },
      },
      head: [
        ['Month', 'Bills', 'Claimed (Rs.)', 'Approved (Rs.)', 'Settled', 'Settled (Rs.)', 'Pending', 'Remaining (Rs.)', 'Rej.'],
      ],
      body: ye.months.map((m) => [
        m.labelEn,
        String(m.count),
        formatRs(m.claimed),
        formatRs(m.approved),
        String(m.settledCount),
        formatRs(m.settledAmount),
        String(m.pendingCount),
        formatRs(m.remainingAmount),
        String(m.rejectedCount),
      ]),
      foot: [
        [
          'TOTAL',
          String(ye.receivedCount),
          formatRs(ye.receivedClaimed),
          formatRs(ye.receivedApproved),
          String(ye.settledTotalCount),
          formatRs(ye.settledTotalAmount),
          String(ye.remainingCount),
          formatRs(ye.remainingEffective),
          String(ye.rejectedCount),
        ],
      ],
      footStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
      },
    });
    cursorY =
      ((doc as unknown as { lastAutoTable?: { finalY?: number } })
        .lastAutoTable?.finalY || cursorY + 20) + 3.5;
  }

  // Compressed Narrow-Fit Main Register Table
  if (sections.includeRegister) {
    const fractions = isPortrait
      ? PDF_COL_FRACTIONS_PORTRAIT
      : PDF_COL_FRACTIONS_LANDSCAPE;
    const columnStyles: Record<
      number,
      { cellWidth: number; halign?: 'left' | 'right' | 'center' }
    > = {};
    fractions.forEach((f, idx) => {
      columnStyles[idx] = {
        cellWidth: Number((usableWidth * f).toFixed(2)),
        halign:
          idx === 0
            ? 'center'
            : idx === 8 || idx === 9
              ? 'right'
              : 'left',
      };
    });

    const compactFont =
      meta.paperSize === 'a5'
        ? isPortrait
          ? 4.2
          : 5
        : isPortrait
          ? 5.0
          : 6.2;

    const body = claims.map((c, idx) => {
      const bank = resolveBank(c, bankMap);
      const bankBranch =
        bank.branchName && bank.branchName !== '—'
          ? `${bank.bankName}\n${bank.branchName}`
          : bank.bankName;
      const ifscMicr =
        bank.micrCode && bank.micrCode !== '—'
          ? `${bank.ifscCode}\n${bank.micrCode}`
          : bank.ifscCode;

      return [
        String(idx + 1),
        c.serialNumber,
        [
          c.receivedDate,
          c.sentToVerifyAtIso
            ? `Ver: ${formatIsoTimestampDdMmYyyy(c.sentToVerifyAtIso)}`
            : '',
          c.sentToDcBillAtIso
            ? `DC: ${formatIsoTimestampDdMmYyyy(c.sentToDcBillAtIso)}`
            : '',
          c.sentToStatementAtIso
            ? `Stmt: ${formatIsoTimestampDdMmYyyy(c.sentToStatementAtIso)}`
            : '',
          c.forwardedToPaymentAtIso
            ? `Pay: ${formatIsoTimestampDdMmYyyy(c.forwardedToPaymentAtIso)}`
            : '',
          c.objectionRaisedAtIso
            ? `Obj: ${formatIsoTimestampDdMmYyyy(c.objectionRaisedAtIso)}`
            : '',
        ]
          .filter(Boolean)
          .join('\n'),
        c.insuredFullName,
        c.patientRelation || 'Self',
        c.insuredNumber,
        c.mobileNumber || '—',
        c.billType || 'Medicine',
        formatRs(c.claimedAmount),
        formatRs(c.approvedAmount),
        bank.accountNumber,
        bankBranch,
        ifscMicr,
        getClaimDisplayStatus(c),
      ];
    });

    autoTable(doc, {
      startY: cursorY,
      tableWidth: usableWidth,
      margin: { left: marginX, right: marginX, top: topBase, bottom: 6 },
      styles: {
        fontSize: compactFont,
        cellPadding: isPortrait ? 0.58 : 0.78,
        overflow: 'linebreak',
        lineColor: [203, 213, 225],
        lineWidth: 0.1,
        valign: 'middle',
      },
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        cellPadding: isPortrait ? 0.9 : 1.15,
      },
      columnStyles,
      head: [
        [
          '#',
          'S.No',
          'Date',
          'IP Name',
          'Rel',
          'IP Number',
          'Mobile',
          'Bill Type',
          'Claim (Rs.)',
          'Appr. (Rs.)',
          'Account No.',
          'Bank / Branch',
          'IFSC / MICR',
          'Status',
        ],
      ],
      body,
      foot: [
        [
          {
            content: `GRAND TOTAL (${claims.length} Bills)`,
            colSpan: 8,
            styles: { halign: 'right' },
          },
          {
            content: formatRs(totalClaimed),
            styles: { halign: 'right' },
          },
          {
            content: formatRs(totalApproved),
            styles: { halign: 'right' },
          },
          { content: '', colSpan: 4 },
        ],
      ],
      footStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
      },
    });

    cursorY =
      ((doc as unknown as { lastAutoTable?: { finalY?: number } })
        .lastAutoTable?.finalY || cursorY + 25) + 4;
  }

  // Summary tables (side-by-side when both enabled on landscape/portrait)
  const pdfTypeTotals: Record<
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
    const bt: BillType = (BILL_TYPE_OPTIONS as readonly string[]).includes(
      c.billType || ''
    )
      ? (c.billType as BillType)
      : 'Medicine';
    pdfTypeTotals[bt].count += 1;
    pdfTypeTotals[bt].claimed += c.claimedAmount || 0;
    pdfTypeTotals[bt].approved += c.approvedAmount || 0;
  }

  const pdfAbove = { count: 0, claimed: 0, approved: 0 };
  const pdfBelow = { count: 0, claimed: 0, approved: 0 };
  for (const c of claims) {
    const bucket = (c.claimedAmount || 0) > 10000 ? pdfAbove : pdfBelow;
    bucket.count += 1;
    bucket.claimed += c.claimedAmount || 0;
    bucket.approved += c.approvedAmount || 0;
  }

  const summaryFont = meta.paperSize === 'a5' ? 5.2 : isPortrait ? 5.8 : 6.5;

  if (sections.includeBillTypeSummary || sections.includeAmountSlabSummary) {
    const bothEnabled =
      sections.includeBillTypeSummary && sections.includeAmountSlabSummary;
    const gap = 4;
    const halfWidth = (usableWidth - gap) / 2;
    const startY = cursorY;
    let maxEndY = startY;

    if (sections.includeBillTypeSummary) {
      autoTable(doc, {
        startY,
        tableWidth: bothEnabled ? halfWidth : usableWidth,
        margin: {
          left: marginX,
          right: bothEnabled ? pageWidth - marginX - halfWidth : marginX,
          top: 6,
          bottom: 8,
        },
        styles: {
          fontSize: summaryFont,
          cellPadding: 1.2,
          lineColor: [203, 213, 225],
          lineWidth: 0.1,
        },
        headStyles: {
          fillColor: [15, 118, 110],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
        },
        columnStyles: {
          1: { halign: 'right' },
          2: { halign: 'right' },
          3: { halign: 'right' },
        },
        head: [['Bill Type Category', 'Bills', 'Claimed (Rs.)', 'Approved (Rs.)']],
        body: BILL_TYPE_OPTIONS.map((bt) => [
          bt,
          String(pdfTypeTotals[bt].count),
          formatRs(pdfTypeTotals[bt].claimed),
          formatRs(pdfTypeTotals[bt].approved),
        ]),
      });
      maxEndY = Math.max(
        maxEndY,
        (doc as unknown as { lastAutoTable?: { finalY?: number } })
          .lastAutoTable?.finalY || startY
      );
    }

    if (sections.includeAmountSlabSummary) {
      const rightStartX = bothEnabled ? marginX + halfWidth + gap : marginX;
      autoTable(doc, {
        startY: bothEnabled ? startY : maxEndY + 3,
        tableWidth: bothEnabled ? halfWidth : usableWidth,
        margin: {
          left: rightStartX,
          right: marginX,
          top: topBase,
          bottom: 6,
        },
        styles: {
          fontSize: summaryFont,
          cellPadding: 1.2,
          lineColor: [203, 213, 225],
          lineWidth: 0.1,
        },
        headStyles: {
          fillColor: [15, 23, 42],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
        },
        columnStyles: {
          1: { halign: 'right' },
          2: { halign: 'right' },
          3: { halign: 'right' },
        },
        head: [
          ['Amount Slab Rectification', 'Bills', 'Claimed (Rs.)', 'Approved (Rs.)'],
        ],
        body: [
          [
            'Above Rs. 10,000 (> 10,000)',
            String(pdfAbove.count),
            formatRs(pdfAbove.claimed),
            formatRs(pdfAbove.approved),
          ],
          [
            'Below Rs. 10,000 (<= 10,000)',
            String(pdfBelow.count),
            formatRs(pdfBelow.claimed),
            formatRs(pdfBelow.approved),
          ],
        ],
      });
      maxEndY = Math.max(
        maxEndY,
        (doc as unknown as { lastAutoTable?: { finalY?: number } })
          .lastAutoTable?.finalY || startY
      );
    }

    cursorY = maxEndY + 6;
  }

  // Signatures block
  if (sections.includeSignatures) {
    if (cursorY > pageHeight - 18) {
      doc.addPage();
      cursorY = 18;
    } else {
      cursorY = Math.max(cursorY + 6, pageHeight - 16);
    }
    const colW = (usableWidth - 16) / 3;
    const labels = [
      'Case Worker',
      'VERIFIER',
      'Administrative Insurance Medical Officer',
    ];
    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.2);
    labels.forEach((lbl, i) => {
      const x = marginX + i * (colW + 8);
      doc.line(x, cursorY, x + colW, cursorY);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(isPortrait ? 6.2 : 7);
      doc.setTextColor(15, 23, 42);
      doc.text(lbl, i === 2 ? x + colW : x, cursorY + 3.4, {
        align: i === 2 ? 'right' : 'left',
      });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(isPortrait ? 5.5 : 6.2);
      doc.setTextColor(100, 116, 139);
      doc.text(OFFICE_INFO.dispensary, i === 2 ? x + colW : x, cursorY + 6.4, {
        align: i === 2 ? 'right' : 'left',
      });
    });
  }

  // Stamp automated Page -01-, Page -02-, ... header on every PDF page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    const pageLabel = `Page -${String(p).padStart(2, '0')}-`;
    doc.setFont('courier', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text(pageLabel, pageWidth - marginX, 5.5, { align: 'right' });
  }

  const safeSlug = meta.periodLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  doc.save(`esi-belawadi-bill-report-${safeSlug || 'all'}.pdf`);
}
