import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Printer, Scissors, X } from 'lucide-react';
import { useConfirm } from '../contexts/ConfirmContext';
import { CreatedClaimReceipt } from '../services/claimsService';
import { formatRs, OFFICE_INFO } from '../types/claims';
import { buildPrintPageStyle } from '../utils/printLayout';

interface AcknowledgementModalProps {
  receipts: CreatedClaimReceipt[];
  onClose: () => void;
}

type AckPrintFormat = 'single_strip' | 'double_copy' | 'full_sheet';

const ACK_FORMAT_STORAGE_KEY = 'ack_straight_format_v2';
const ACK_ROW_STORAGE_KEY = 'ack_straight_row_v2';

const ROWS_PER_A4 = 8;
const STRIP_WIDTH_MM = 190;
const STRIP_HEIGHT_MM = 32;
const STRIP_GAP_MM = 2;
const PAGE_MARGIN_X_MM = 10;
const PAGE_MARGIN_TOP_MM = 8;

const KN_OFFICE_TITLE = 'ಆಡಳಿತ ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿಗಳ ಕಚೇರಿ';
const KN_OFFICE_DISP = 'ಕಾ.ರಾ.ವಿ. ಚಿಕಿತ್ಸಾಲಯ, ಬೆಳವಾಡಿ, ಮೈಸೂರು';
const KN_LABEL_BILL_NO = 'ಸ್ವೀಕೃತಿ ಸಂ.';
const KN_LABEL_DATE = 'ದಿನಾಂಕ';
const KN_LABEL_IP_NAME = 'ವಿಮಾದಾರರ ಹೆಸರು';
const KN_LABEL_IP_NUMBER = 'ವಿಮಾ ಸಂಖ್ಯೆ';
const KN_LABEL_CLAIM_AMOUNT = 'ಕ್ಲೈಮ್ ಮೊತ್ತ';
const KN_LABEL_SIGN = 'ಸಹಿ';
const KN_COPY_IP = 'ವಿಮಾದಾರರ ಪ್ರತಿ';
const KN_COPY_OFFICE = 'ಕಚೇರಿ ಪ್ರತಿ';

const FORMAT_LABELS: Record<
  AckPrintFormat,
  { short: string; title: string; subtitle: string; printLabel: string }
> = {
  single_strip: {
    short: 'Straight Strip (1)',
    title: 'Straight-Cut A4 Strip (1 Slip)',
    subtitle: '190mm × 32mm · 1 straight cut across A4',
    printLabel: 'Print Strip',
  },
  double_copy: {
    short: 'IP + Office (2)',
    title: 'Double-Copy Strip (IP + Office)',
    subtitle: '190mm × 32mm · IP & Office copy in 1 cut',
    printLabel: 'Print 2-Copy Strip',
  },
  full_sheet: {
    short: 'Full Sheet (8)',
    title: 'Full A4 Sheet (8 Slips)',
    subtitle: '8 straight-cut strips filling one A4 sheet',
    printLabel: 'Print 8 Strips',
  },
};

function loadSavedFormat(): AckPrintFormat {
  try {
    const val = window.localStorage.getItem(ACK_FORMAT_STORAGE_KEY);
    if (val === 'single_strip' || val === 'double_copy' || val === 'full_sheet') {
      return val;
    }
  } catch {
    // Ignore storage errors
  }
  return 'single_strip';
}

function loadSavedRow(): number {
  try {
    const raw = Number(window.localStorage.getItem(ACK_ROW_STORAGE_KEY));
    if (Number.isInteger(raw) && raw >= 1 && raw <= ROWS_PER_A4) return raw;
  } catch {
    // Ignore storage errors
  }
  return 1;
}

function loadImageAsDataUrl(src: string): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 128;
        canvas.height = img.naturalHeight || 128;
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

function renderKannadaTextPng(
  text: string,
  opts: {
    fontPx?: number;
    weight?: '600' | '700' | '800';
    color?: string;
    maxWidthPx?: number;
  } = {}
): { dataUrl: string; aspect: number } {
  const fontPx = opts.fontPx ?? 28;
  const weight = opts.weight ?? '700';
  const color = opts.color ?? '#0f172a';
  const height = Math.ceil(fontPx * 1.6);
  const font = `${weight} ${fontPx}px 'Noto Sans Kannada', 'Public Sans', sans-serif`;

  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  let measuredW = 240;
  if (mctx) {
    mctx.font = font;
    measuredW = Math.ceil(mctx.measureText(text).width) + 12;
  }
  const width = Math.max(
    40,
    opts.maxWidthPx ? Math.min(measuredW, opts.maxWidthPx) : measuredW
  );

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { dataUrl: '', aspect: width / height };
  ctx.fillStyle = color;
  ctx.font = font;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 2, height / 2 + 1, width - 4);
  return { dataUrl: canvas.toDataURL('image/png'), aspect: width / height };
}

/** Single full-width straight-cut strip (190mm × 32mm) — NO round seal, crisp B&W-friendly */
const SingleStraightStrip: React.FC<{
  receipt: CreatedClaimReceipt;
  amount: number;
  batchCount: number;
  showTopCut?: boolean;
}> = ({ receipt, amount, batchCount, showTopCut = false }) => (
  <div
    className={`relative bg-white text-slate-900 border border-slate-900 px-3 py-2 flex flex-col justify-between box-border overflow-hidden ${
      showTopCut ? 'border-t border-t-dashed border-t-slate-500' : ''
    } border-b border-b-dashed border-b-slate-600`}
    style={{
      width: `${STRIP_WIDTH_MM}mm`,
      height: `${STRIP_HEIGHT_MM}mm`,
      fontFamily: "'Noto Sans Kannada', 'Public Sans', sans-serif",
    }}
  >
    {/* Top Office Header Bar */}
    <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-300">
      <div className="flex items-center gap-1.5 min-w-0">
        <img
          src={OFFICE_INFO.logoPath}
          alt="ESIS Logo"
          className="w-[6mm] h-[6mm] object-contain shrink-0"
        />
        <p className="text-[8.5px] font-bold text-slate-900 leading-none truncate">
          {KN_OFFICE_TITLE} · {KN_OFFICE_DISP}
        </p>
      </div>
      <div className="flex items-center gap-3 shrink-0 text-[8.5px] text-slate-900 leading-none">
        <span>
          <span className="font-semibold text-slate-600">{KN_LABEL_BILL_NO} </span>
          <strong className="font-mono">{receipt.serialNumber}</strong>
          {batchCount > 1 && (
            <span className="ml-1 font-semibold text-slate-700">
              (+{batchCount - 1})
            </span>
          )}
        </span>
        <span>
          <span className="font-semibold text-slate-600">{KN_LABEL_DATE}: </span>
          <strong className="font-mono">{receipt.receivedDate}</strong>
        </span>
        <Scissors aria-hidden="true" className="w-3 h-3 text-slate-400" />
      </div>
    </div>

    {/* Main Horizontal Data Row */}
    <div className="flex-1 grid grid-cols-[1.6fr_0.95fr_0.85fr_0.55fr] items-center gap-2.5 pt-1">
      <div className="min-w-0 pr-2 border-r border-slate-200">
        <p className="text-[7.5px] font-bold text-slate-600 leading-tight">
          {KN_LABEL_IP_NAME}
        </p>
        <p className="mt-0.5 text-[11px] font-bold text-slate-900 uppercase leading-tight truncate">
          {receipt.insuredFullName}
        </p>
      </div>
      <div className="min-w-0 pr-2 border-r border-slate-200">
        <p className="text-[7.5px] font-bold text-slate-600 leading-tight">
          {KN_LABEL_IP_NUMBER}
        </p>
        <p className="mt-0.5 text-[11px] font-mono font-bold text-slate-900 leading-tight truncate">
          {receipt.insuredNumber}
        </p>
      </div>
      <div className="min-w-0 pr-2 border-r border-slate-200">
        <p className="text-[7.5px] font-bold text-slate-600 leading-tight">
          {KN_LABEL_CLAIM_AMOUNT}
        </p>
        <p className="mt-0.5 text-[12px] font-mono font-bold text-slate-900 leading-tight whitespace-nowrap">
          ₹{formatRs(amount)}
        </p>
      </div>
      <div className="h-full flex flex-col justify-between items-center text-center">
        <p className="text-[7px] font-semibold text-slate-500 leading-tight">
          {KN_LABEL_SIGN}
        </p>
        <div className="w-full border-b border-dotted border-slate-400 mb-0.5" />
      </div>
    </div>
  </div>
);

/** Double-Copy Strip (190mm × 32mm): IP Copy (left) + Office Copy (right) in 1 straight horizontal cut */
const DoubleCopyStrip: React.FC<{
  receipt: CreatedClaimReceipt;
  amount: number;
  batchCount: number;
  showTopCut?: boolean;
}> = ({ receipt, amount, batchCount, showTopCut = false }) => {
  const renderHalf = (copyLabel: string, isLeft: boolean) => (
    <div
      className={`flex-1 min-w-0 px-2.5 py-1.5 flex flex-col justify-between ${
        isLeft ? 'border-r border-dashed border-slate-500' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-1 pb-0.5 border-b border-slate-300">
        <div className="flex items-center gap-1 min-w-0">
          <img
            src={OFFICE_INFO.logoPath}
            alt="ESIS Logo"
            className="w-[4.5mm] h-[4.5mm] object-contain shrink-0"
          />
          <p className="text-[6.8px] font-bold text-slate-900 leading-none truncate">
            {KN_OFFICE_DISP}
          </p>
        </div>
        <span className="text-[6.8px] font-bold text-slate-700 whitespace-nowrap shrink-0">
          {copyLabel}
        </span>
      </div>

      <div className="flex items-center justify-between gap-2 text-[7.2px] text-slate-700 leading-none pt-0.5">
        <span>
          {KN_LABEL_BILL_NO}{' '}
          <strong className="font-mono text-slate-900">{receipt.serialNumber}</strong>
          {batchCount > 1 && <span className="ml-0.5">(+{batchCount - 1})</span>}
        </span>
        <span className="font-mono font-semibold text-slate-800">
          {receipt.receivedDate}
        </span>
      </div>

      <div className="grid grid-cols-[1.35fr_0.9fr_0.75fr] items-end gap-1.5 pt-0.5">
        <div className="min-w-0">
          <p className="text-[6.5px] font-bold text-slate-500 leading-none">
            {KN_LABEL_IP_NAME}
          </p>
          <p className="mt-0.5 text-[8.8px] font-bold text-slate-900 uppercase leading-tight truncate">
            {receipt.insuredFullName}
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-[6.5px] font-bold text-slate-500 leading-none">
            {KN_LABEL_IP_NUMBER}
          </p>
          <p className="mt-0.5 text-[8.5px] font-mono font-bold text-slate-900 leading-tight truncate">
            {receipt.insuredNumber}
          </p>
        </div>
        <div className="min-w-0 text-right">
          <p className="text-[6.5px] font-bold text-slate-500 leading-none">
            {KN_LABEL_CLAIM_AMOUNT}
          </p>
          <p className="mt-0.5 text-[9.5px] font-mono font-bold text-slate-900 leading-tight whitespace-nowrap">
            ₹{formatRs(amount)}
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <div
      className={`relative bg-white text-slate-900 border border-slate-900 flex box-border overflow-hidden ${
        showTopCut ? 'border-t border-t-dashed border-t-slate-500' : ''
      } border-b border-b-dashed border-b-slate-600`}
      style={{
        width: `${STRIP_WIDTH_MM}mm`,
        height: `${STRIP_HEIGHT_MM}mm`,
        fontFamily: "'Noto Sans Kannada', 'Public Sans', sans-serif",
      }}
    >
      {renderHalf(KN_COPY_IP, true)}
      {renderHalf(KN_COPY_OFFICE, false)}
    </div>
  );
};

function buildFullSheetRows(receipts: CreatedClaimReceipt[]): Array<{
  receipt: CreatedClaimReceipt;
  amount: number;
  batchCount: number;
  key: string;
}> {
  const first = receipts[0];
  const combinedTotal = receipts.reduce((sum, r) => sum + r.claimedAmount, 0);
  if (receipts.length >= 2) {
    return Array.from({ length: ROWS_PER_A4 }, (_, idx) => {
      const r = receipts[idx % receipts.length];
      return {
        receipt: r,
        amount: r.claimedAmount,
        batchCount: 1,
        key: `row-${idx}-${r.serialNumber}`,
      };
    });
  }
  return Array.from({ length: ROWS_PER_A4 }, (_, idx) => ({
    receipt: first,
    amount: combinedTotal,
    batchCount: 1,
    key: `row-${idx}-${first.serialNumber}`,
  }));
}

export const AcknowledgementModal: React.FC<AcknowledgementModalProps> = ({
  receipts,
  onClose,
}) => {
  const confirmAction = useConfirm();
  const [format, setFormat] = useState<AckPrintFormat>(loadSavedFormat);
  const [rowSlot, setRowSlot] = useState<number>(loadSavedRow);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [lastPrintedRow, setLastPrintedRow] = useState<number | null>(null);

  useEffect(() => {
    const handleAfterPrint = () => {
      document.body.classList.remove('printing-a7-ack');
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('afterprint', handleAfterPrint);
      document.body.classList.remove('printing-a7-ack');
    };
  }, []);

  if (receipts.length === 0) return null;

  const first = receipts[0];
  const totalAmount = receipts.reduce((sum, r) => sum + r.claimedAmount, 0);
  const batchCount = receipts.length;
  const meta = FORMAT_LABELS[format];
  const fullSheetRows = buildFullSheetRows(receipts);

  const selectFormat = (next: AckPrintFormat) => {
    setFormat(next);
    try {
      window.localStorage.setItem(ACK_FORMAT_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  };

  const selectRowSlot = (nextRow: number) => {
    const clamped = Math.max(1, Math.min(ROWS_PER_A4, nextRow));
    setRowSlot(clamped);
    try {
      window.localStorage.setItem(ACK_ROW_STORAGE_KEY, String(clamped));
    } catch {
      // Ignore storage errors
    }
  };

  const advanceRowAfterOutput = () => {
    if (format === 'full_sheet') return;
    setLastPrintedRow(rowSlot);
    const nextRow = rowSlot < ROWS_PER_A4 ? rowSlot + 1 : 1;
    selectRowSlot(nextRow);
  };

  const handlePrint = async () => {
    const ok = await confirmAction({
      tone: 'print',
      title: `Print ${meta.title}?`,
      message:
        format === 'full_sheet'
          ? 'Prints 8 full-width straight-cut strips across one A4 sheet.'
          : `Prints on A4 Row ${rowSlot} of ${ROWS_PER_A4} with a single straight horizontal cut line so you can reuse the rest of the sheet.`,
      details: [
        { label: 'Layout', value: meta.short },
        ...(format !== 'full_sheet'
          ? [{ label: 'A4 Position', value: `Row ${rowSlot} of ${ROWS_PER_A4}` }]
          : []),
        { label: 'S.No', value: first.serialNumber },
        { label: 'IP Name', value: first.insuredFullName },
        { label: 'Amount', value: `₹${formatRs(totalAmount)}` },
      ],
      confirmLabel: meta.printLabel,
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
      '210mm 297mm',
      'portrait',
      `${PAGE_MARGIN_TOP_MM}mm ${PAGE_MARGIN_X_MM}mm ${PAGE_MARGIN_TOP_MM}mm ${PAGE_MARGIN_X_MM}mm`,
      7
    );

    document.body.classList.add('printing-a7-ack');
    window.print();
    window.setTimeout(() => {
      document.body.classList.remove('printing-a7-ack');
    }, 1000);
    advanceRowAfterOutput();
  };

  const drawStraightSingleOnPdf = (
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    doc: any,
    y: number,
    receipt: CreatedClaimReceipt,
    amount: number,
    count: number,
    logoDataUrl: string | null,
    pngCache: Map<string, { dataUrl: string; aspect: number }>
  ) => {
    const x = PAGE_MARGIN_X_MM;
    const w = STRIP_WIDTH_MM;
    const h = STRIP_HEIGHT_MM;

    const getLabel = (text: string, fontPx: number, color: string) => {
      const key = `${text}|${fontPx}|${color}`;
      let entry = pngCache.get(key);
      if (!entry) {
        entry = renderKannadaTextPng(text, { fontPx, color });
        pngCache.set(key, entry);
      }
      return entry;
    };

    // Crisp outer box + dashed horizontal cut line at bottom
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.3);
    doc.rect(x, y, w, h);

    // Light dashed cut guide right below bottom edge
    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.25);
    if (typeof doc.setLineDashPattern === 'function') {
      doc.setLineDashPattern([2, 1.5], 0);
    }
    doc.line(x - 4, y + h, x + w + 4, y + h);
    if (y > PAGE_MARGIN_TOP_MM + 1) {
      doc.line(x - 4, y, x + w + 4, y);
    }
    if (typeof doc.setLineDashPattern === 'function') {
      doc.setLineDashPattern([], 0);
    }

    // Header row divider
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.line(x + 3, y + 9.2, x + w - 3, y + 9.2);

    // Tiny logo + Kannada office title
    if (logoDataUrl) {
      doc.addImage(logoDataUrl, 'PNG', x + 3, y + 1.8, 6.2, 6.2);
    }
    const headerTxt = getLabel(`${KN_OFFICE_TITLE} · ${KN_OFFICE_DISP}`, 26, '#0f172a');
    if (headerTxt.dataUrl) {
      const th = 3.8;
      doc.addImage(
        headerTxt.dataUrl,
        'PNG',
        x + (logoDataUrl ? 10.5 : 3),
        y + 3.0,
        Math.min(108, th * headerTxt.aspect),
        th
      );
    }

    // Top-right Bill No & Date
    const snoLabel = getLabel(KN_LABEL_BILL_NO, 22, '#475569');
    const dateLabel = getLabel(KN_LABEL_DATE, 22, '#475569');
    const rightStartX = x + 124;
    if (snoLabel.dataUrl) {
      doc.addImage(snoLabel.dataUrl, 'PNG', rightStartX, y + 3.2, Math.min(20, 3.2 * snoLabel.aspect), 3.2);
    }
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    const serialText = count > 1 ? `${receipt.serialNumber} (+${count - 1})` : receipt.serialNumber;
    doc.text(serialText, rightStartX + 16, y + 5.9);

    if (dateLabel.dataUrl) {
      doc.addImage(dateLabel.dataUrl, 'PNG', x + 160, y + 3.2, Math.min(14, 3.2 * dateLabel.aspect), 3.2);
    }
    doc.text(receipt.receivedDate, x + 170.5, y + 5.9);

    // Main horizontal columns
    const colNameX = x + 3;
    const colIpX = x + 76;
    const colAmtX = x + 122;
    const colSignX = x + 162;

    doc.setDrawColor(226, 232, 240);
    doc.line(colIpX - 3, y + 11.5, colIpX - 3, y + h - 3);
    doc.line(colAmtX - 3, y + 11.5, colAmtX - 3, y + h - 3);
    doc.line(colSignX - 3, y + 11.5, colSignX - 3, y + h - 3);

    const lblName = getLabel(KN_LABEL_IP_NAME, 22, '#475569');
    const lblIp = getLabel(KN_LABEL_IP_NUMBER, 22, '#475569');
    const lblAmt = getLabel(KN_LABEL_CLAIM_AMOUNT, 22, '#475569');
    const lblSign = getLabel(KN_LABEL_SIGN, 20, '#64748b');

    if (lblName.dataUrl) {
      doc.addImage(lblName.dataUrl, 'PNG', colNameX, y + 12, Math.min(60, 3.3 * lblName.aspect), 3.3);
    }
    const hasNonAsciiName = /[^\x20-\x7E]/.test(receipt.insuredFullName);
    if (hasNonAsciiName) {
      const nameImg = renderKannadaTextPng(receipt.insuredFullName, {
        fontPx: 30,
        weight: '700',
        color: '#0f172a',
        maxWidthPx: 680,
      });
      if (nameImg.dataUrl) {
        doc.addImage(nameImg.dataUrl, 'PNG', colNameX, y + 17.5, Math.min(68, 5.8 * nameImg.aspect), 5.8);
      }
    } else {
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.text(receipt.insuredFullName.toUpperCase(), colNameX, y + 21.5, { maxWidth: 68 });
    }

    if (lblIp.dataUrl) {
      doc.addImage(lblIp.dataUrl, 'PNG', colIpX, y + 12, Math.min(38, 3.3 * lblIp.aspect), 3.3);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(receipt.insuredNumber, colIpX, y + 21.5);

    if (lblAmt.dataUrl) {
      doc.addImage(lblAmt.dataUrl, 'PNG', colAmtX, y + 12, Math.min(34, 3.3 * lblAmt.aspect), 3.3);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text(`Rs. ${formatRs(amount)}`, colAmtX, y + 21.5);

    if (lblSign.dataUrl) {
      doc.addImage(lblSign.dataUrl, 'PNG', colSignX + 8, y + 12, Math.min(12, 3.0 * lblSign.aspect), 3.0);
    }
    doc.setDrawColor(148, 163, 184);
    if (typeof doc.setLineDashPattern === 'function') {
      doc.setLineDashPattern([0.8, 0.8], 0);
    }
    doc.line(colSignX, y + 27.5, x + w - 3, y + 27.5);
    if (typeof doc.setLineDashPattern === 'function') {
      doc.setLineDashPattern([], 0);
    }
  };

  const drawDoubleCopyOnPdf = (
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    doc: any,
    y: number,
    receipt: CreatedClaimReceipt,
    amount: number,
    count: number,
    logoDataUrl: string | null,
    pngCache: Map<string, { dataUrl: string; aspect: number }>
  ) => {
    const x = PAGE_MARGIN_X_MM;
    const w = STRIP_WIDTH_MM;
    const h = STRIP_HEIGHT_MM;
    const halfW = w / 2;

    const getLabel = (text: string, fontPx: number, color: string) => {
      const key = `${text}|${fontPx}|${color}`;
      let entry = pngCache.get(key);
      if (!entry) {
        entry = renderKannadaTextPng(text, { fontPx, color });
        pngCache.set(key, entry);
      }
      return entry;
    };

    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.3);
    doc.rect(x, y, w, h);

    // Horizontal & vertical dashed cut lines
    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.25);
    if (typeof doc.setLineDashPattern === 'function') {
      doc.setLineDashPattern([2, 1.5], 0);
    }
    doc.line(x - 4, y + h, x + w + 4, y + h);
    if (y > PAGE_MARGIN_TOP_MM + 1) doc.line(x - 4, y, x + w + 4, y);
    doc.line(x + halfW, y, x + halfW, y + h);
    if (typeof doc.setLineDashPattern === 'function') {
      doc.setLineDashPattern([], 0);
    }

    const drawHalf = (hx: number, copyText: string) => {
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.2);
      doc.line(hx + 2.5, y + 7.5, hx + halfW - 2.5, y + 7.5);

      if (logoDataUrl) {
        doc.addImage(logoDataUrl, 'PNG', hx + 2.5, y + 1.5, 4.8, 4.8);
      }
      const dispImg = getLabel(KN_OFFICE_DISP, 22, '#0f172a');
      if (dispImg.dataUrl) {
        doc.addImage(
          dispImg.dataUrl,
          'PNG',
          hx + (logoDataUrl ? 8.2 : 2.5),
          y + 2.2,
          Math.min(54, 3.0 * dispImg.aspect),
          3.0
        );
      }
      const copyImg = getLabel(copyText, 20, '#334155');
      if (copyImg.dataUrl) {
        const cw = Math.min(24, 2.9 * copyImg.aspect);
        doc.addImage(copyImg.dataUrl, 'PNG', hx + halfW - cw - 2.5, y + 2.3, cw, 2.9);
      }

      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      const snoStr = count > 1 ? `${receipt.serialNumber} (+${count - 1})` : receipt.serialNumber;
      doc.text(`S.No: ${snoStr}`, hx + 2.5, y + 11.4);
      doc.text(receipt.receivedDate, hx + halfW - 2.5, y + 11.4, { align: 'right' });

      const lblName = getLabel(KN_LABEL_IP_NAME, 19, '#64748b');
      const lblIp = getLabel(KN_LABEL_IP_NUMBER, 19, '#64748b');
      const lblAmt = getLabel(KN_LABEL_CLAIM_AMOUNT, 19, '#64748b');

      if (lblName.dataUrl) {
        doc.addImage(lblName.dataUrl, 'PNG', hx + 2.5, y + 14.2, Math.min(34, 2.7 * lblName.aspect), 2.7);
      }
      const hasNonAsciiName = /[^\x20-\x7E]/.test(receipt.insuredFullName);
      if (hasNonAsciiName) {
        const nameImg = renderKannadaTextPng(receipt.insuredFullName, {
          fontPx: 26,
          weight: '700',
          color: '#0f172a',
          maxWidthPx: 420,
        });
        if (nameImg.dataUrl) {
          doc.addImage(nameImg.dataUrl, 'PNG', hx + 2.5, y + 17.5, Math.min(38, 4.4 * nameImg.aspect), 4.4);
        }
      } else {
        doc.setFontSize(7.5);
        doc.text(receipt.insuredFullName.toUpperCase(), hx + 2.5, y + 21, { maxWidth: 42 });
      }

      if (lblIp.dataUrl) {
        doc.addImage(lblIp.dataUrl, 'PNG', hx + 43, y + 14.2, Math.min(26, 2.7 * lblIp.aspect), 2.7);
      }
      doc.setFontSize(7.5);
      doc.text(receipt.insuredNumber, hx + 43, y + 21);

      if (lblAmt.dataUrl) {
        doc.addImage(lblAmt.dataUrl, 'PNG', hx + halfW - 22, y + 14.2, Math.min(20, 2.7 * lblAmt.aspect), 2.7);
      }
      doc.setFontSize(8.2);
      doc.text(`Rs. ${formatRs(amount)}`, hx + halfW - 2.5, y + 21, { align: 'right' });

      // Bottom signature line inside copy
      const signImg = getLabel(KN_LABEL_SIGN, 18, '#64748b');
      if (signImg.dataUrl) {
        doc.addImage(signImg.dataUrl, 'PNG', hx + 2.5, y + 26.2, Math.min(10, 2.5 * signImg.aspect), 2.5);
      }
      doc.setDrawColor(148, 163, 184);
      doc.line(hx + 11, y + 28.5, hx + 36, y + 28.5);
    };

    drawHalf(x, KN_COPY_IP);
    drawHalf(x + halfW, KN_COPY_OFFICE);
  };

  const handleDownloadPdf = async () => {
    const ok = await confirmAction({
      tone: 'export',
      title: `Download ${meta.title} PDF?`,
      message:
        format === 'full_sheet'
          ? 'Exports all 8 straight-cut strips onto one A4 PDF sheet.'
          : `Exports the straight-cut strip onto A4 Row ${rowSlot} of ${ROWS_PER_A4}.`,
      details: [
        { label: 'Layout', value: meta.short },
        ...(format !== 'full_sheet'
          ? [{ label: 'A4 Position', value: `Row ${rowSlot} of ${ROWS_PER_A4}` }]
          : []),
        { label: 'S.No', value: first.serialNumber },
        { label: 'Amount', value: `₹${formatRs(totalAmount)}` },
      ],
      confirmLabel: 'Download PDF',
    });
    if (!ok) return;

    setDownloadingPdf(true);
    try {
      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }

      const [{ default: jsPDF }, logoDataUrl] = await Promise.all([
        import('jspdf'),
        loadImageAsDataUrl(OFFICE_INFO.logoPath),
      ]);
      const pngCache = new Map<string, { dataUrl: string; aspect: number }>();
      const slug = first.serialNumber.replace(/[^a-zA-Z0-9_-]+/g, '-');
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

      if (format === 'full_sheet') {
        fullSheetRows.forEach((item, idx) => {
          const y = PAGE_MARGIN_TOP_MM + idx * (STRIP_HEIGHT_MM + STRIP_GAP_MM);
          drawStraightSingleOnPdf(
            doc,
            y,
            item.receipt,
            item.amount,
            item.batchCount,
            logoDataUrl,
            pngCache
          );
        });
        doc.save(`esi-acknowledgement-a4-8strips-${slug}.pdf`);
      } else {
        const y =
          PAGE_MARGIN_TOP_MM + (rowSlot - 1) * (STRIP_HEIGHT_MM + STRIP_GAP_MM);
        if (format === 'double_copy') {
          drawDoubleCopyOnPdf(doc, y, first, totalAmount, batchCount, logoDataUrl, pngCache);
          doc.save(`esi-acknowledgement-a4-row${rowSlot}-2copy-${slug}.pdf`);
        } else {
          drawStraightSingleOnPdf(doc, y, first, totalAmount, batchCount, logoDataUrl, pngCache);
          doc.save(`esi-acknowledgement-a4-row${rowSlot}-${slug}.pdf`);
        }
        advanceRowAfterOutput();
      }
    } finally {
      setDownloadingPdf(false);
    }
  };

  // Exact vertical offset for printing at selected A4 row (1..8)
  const topOffsetMm =
    format === 'full_sheet' ? 0 : (rowSlot - 1) * (STRIP_HEIGHT_MM + STRIP_GAP_MM);

  const printContent =
    format === 'full_sheet' ? (
      <div className="flex flex-col" style={{ gap: `${STRIP_GAP_MM}mm` }}>
        {fullSheetRows.map((item, idx) => (
          <SingleStraightStrip
            key={item.key}
            receipt={item.receipt}
            amount={item.amount}
            batchCount={item.batchCount}
            showTopCut={idx > 0}
          />
        ))}
      </div>
    ) : (
      <div style={{ paddingTop: `${topOffsetMm}mm` }}>
        {format === 'double_copy' ? (
          <DoubleCopyStrip
            receipt={first}
            amount={totalAmount}
            batchCount={batchCount}
            showTopCut={rowSlot > 1}
          />
        ) : (
          <SingleStraightStrip
            receipt={first}
            amount={totalAmount}
            batchCount={batchCount}
            showTopCut={rowSlot > 1}
          />
        )}
      </div>
    );

  return (
    <>
      <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
        <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full overflow-hidden shadow-xl my-auto">
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900">
                Acknowledgement Slip (Straight-Cut A4)
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {meta.subtitle} · Bill {first.serialNumber}
                {batchCount > 1 ? ` (+${batchCount - 1})` : ''} · ₹
                {formatRs(totalAmount)}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close acknowledgement"
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Layout Switcher */}
          <div className="px-4 sm:px-5 py-2.5 bg-slate-50 border-b border-slate-200 space-y-2.5">
            <div
              role="tablist"
              aria-label="Acknowledgement print layout"
              className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-slate-200/70"
            >
              {(['single_strip', 'double_copy', 'full_sheet'] as AckPrintFormat[]).map(
                (key) => {
                  const active = format === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => selectFormat(key)}
                      className={`px-2 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-white text-teal-800 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {FORMAT_LABELS[key].short}
                    </button>
                  );
                }
              )}
            </div>

            {/* A4 Sheet Reuse Row Selector (1–8) */}
            {format !== 'full_sheet' && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-600">
                  A4 Reuse Row (feed same sheet 8 times):
                </span>
                <div className="flex items-center gap-1 flex-wrap">
                  {Array.from({ length: ROWS_PER_A4 }, (_, i) => i + 1).map(
                    (num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => selectRowSlot(num)}
                        aria-label={`Print on row ${num}`}
                        className={`w-7 h-7 text-xs font-mono font-semibold rounded-md border transition-colors ${
                          rowSlot === num
                            ? 'bg-teal-700 text-white border-teal-700'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {num}
                      </button>
                    )
                  )}
                </div>
              </div>
            )}

            {lastPrintedRow !== null && format !== 'full_sheet' && (
              <p className="text-[11px] text-emerald-700 font-medium">
                Sent Row {lastPrintedRow}. Next slot is ready on Row {rowSlot} (tap
                Row 1 if cutting from the top or using a fresh sheet).
              </p>
            )}
          </div>

          {/* Crisp Live Preview */}
          <div className="p-4 bg-slate-100 flex flex-col items-center gap-3 overflow-x-auto">
            {format === 'single_strip' && (
              <div className="shadow-sm bg-white p-1 rounded">
                <SingleStraightStrip
                  receipt={first}
                  amount={totalAmount}
                  batchCount={batchCount}
                  showTopCut={rowSlot > 1}
                />
              </div>
            )}

            {format === 'double_copy' && (
              <div className="shadow-sm bg-white p-1 rounded">
                <DoubleCopyStrip
                  receipt={first}
                  amount={totalAmount}
                  batchCount={batchCount}
                  showTopCut={rowSlot > 1}
                />
              </div>
            )}

            {/* Mini A4 Page Position Map */}
            <div className="w-full max-w-[160px] bg-white border border-slate-300 rounded-sm p-1.5 shadow-2xs space-y-[3px]">
              {Array.from({ length: ROWS_PER_A4 }, (_, idx) => {
                const num = idx + 1;
                const isTarget = format === 'full_sheet' || num === rowSlot;
                return (
                  <button
                    key={num}
                    type="button"
                    disabled={format === 'full_sheet'}
                    onClick={() => selectRowSlot(num)}
                    className={`w-full h-3 rounded-[2px] border border-dashed text-[8px] font-mono leading-none flex items-center justify-center transition-colors ${
                      isTarget
                        ? 'bg-teal-100 border-teal-600 text-teal-900 font-bold'
                        : 'bg-slate-50 border-slate-200 text-slate-400 hover:bg-slate-100'
                    }`}
                  >
                    {format === 'full_sheet'
                      ? num
                      : isTarget
                        ? `Row ${num} ✂`
                        : ''}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-500 text-center">
              {format === 'full_sheet'
                ? 'All 8 rows print with straight dashed cut lines across one A4 sheet.'
                : `One straight horizontal cut on Row ${rowSlot} — remaining A4 sheet stays a clean rectangle to reuse.`}
            </p>
          </div>

          <div className="px-4 sm:px-5 py-3.5 border-t border-slate-200 bg-white flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              Close
            </button>
            <button
              type="button"
              disabled={downloadingPdf}
              onClick={() => void handleDownloadPdf()}
              className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{downloadingPdf ? 'Saving...' : 'Download PDF'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handlePrint()}
              className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 inline-flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{meta.printLabel}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Isolated Print Portal */}
      {createPortal(
        <div id="a7-ack-print-portal" className="hidden">
          {printContent}
        </div>,
        document.body
      )}
    </>
  );
};
