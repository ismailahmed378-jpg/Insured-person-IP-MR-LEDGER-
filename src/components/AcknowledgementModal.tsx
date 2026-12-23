import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Printer, Scissors, X } from 'lucide-react';
import { useConfirm } from '../contexts/ConfirmContext';
import { CreatedClaimReceipt } from '../services/claimsService';
import { formatRs } from '../types/claims';
import { buildPrintPageStyle } from '../utils/printLayout';

interface AcknowledgementModalProps {
  receipts: CreatedClaimReceipt[];
  onClose: () => void;
}

type AckPrintFormat = 'a4_strip' | 'a4_4up' | 'a7';

const ACK_FORMAT_STORAGE_KEY = 'ack_print_format_v1';

const FORMAT_LABELS: Record<
  AckPrintFormat,
  { short: string; title: string; subtitle: string; pdfLabel: string; printLabel: string }
> = {
  a4_strip: {
    short: 'A4 Corner (1)',
    title: 'A4 Compact Strip (1 Slip)',
    subtitle: '94mm × 48mm · Top-left corner of A4 with cut line',
    pdfLabel: 'Download PDF',
    printLabel: 'Print Corner Strip',
  },
  a4_4up: {
    short: 'A4 Sheet (4)',
    title: 'A4 Cut Sheet (4 Slips)',
    subtitle: '4 compact slips on top half of A4 with cut lines',
    pdfLabel: 'Download PDF',
    printLabel: 'Print 4 Slips',
  },
  a7: {
    short: 'A7 Slip',
    title: 'A7 Pocket Slip',
    subtitle: '74mm × 105mm · Single vertical slip',
    pdfLabel: 'Download A7 PDF',
    printLabel: 'Print A7 Slip',
  },
};

const SEAL_TOP_OUTER = 'ಆಡಳಿತ ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿಗಳು ಕಚೇರಿ';
const SEAL_TOP_INNER = 'ಕಾ.ರಾ.ವಿ. ಚಿಕಿತ್ಸಾಲಯ, ಬೆಳವಾಡಿ, ಮೈಸೂರು';
const SEAL_BOTTOM_INNER = 'ಹುಣಸೂರು ಮುಖ್ಯ ರಸ್ತೆ';
const SEAL_BOTTOM_OUTER = 'ಎಸ್.ಆರ್.ಎಸ್. ಹೂಟಗಳ್ಳಿ, ಮೈಸೂರು 570018';
const KN_LABEL_IP_NAME = 'ವಿಮಾದಾರರ ಹೆಸರು';
const KN_LABEL_IP_NUMBER = 'ವಿಮಾ ಸಂಖ್ಯೆ';
const KN_LABEL_CLAIM_AMOUNT = 'ಕ್ಲೈಮ್ ಮೊತ್ತ';

function loadSavedFormat(): AckPrintFormat {
  try {
    const val = window.localStorage.getItem(ACK_FORMAT_STORAGE_KEY);
    if (val === 'a4_strip' || val === 'a4_4up' || val === 'a7') return val;
  } catch {
    // Ignore storage errors
  }
  return 'a4_strip';
}

function segmentKannadaClusters(text: string): string[] {
  const IntlAny = Intl as unknown as {
    Segmenter?: new (
      locale: string,
      opts: { granularity: 'grapheme' }
    ) => { segment: (s: string) => Iterable<{ segment: string }> };
  };

  const raw: string[] = IntlAny.Segmenter
    ? Array.from(
        new IntlAny.Segmenter('kn', { granularity: 'grapheme' }).segment(text),
        (s) => s.segment
      )
    : Array.from(text);

  // Ensure virama/halant (\u0CCD) always stays attached to the following consonant cluster
  const merged: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const part = raw[i];
    if (merged.length > 0 && merged[merged.length - 1].endsWith('\u0ccd')) {
      merged[merged.length - 1] += part;
    } else if (
      merged.length > 0 &&
      /^[\u0c80-\u0c83\u0cbc-\u0ccd\u0cd5\u0cd6]+$/.test(part)
    ) {
      merged[merged.length - 1] += part;
    } else {
      merged.push(part);
    }
  }
  return merged;
}

const RoundOfficeSeal: React.FC<{
  billSerial: string;
  dateStr: string;
  sizeClass?: string;
}> = ({ billSerial, dateStr, sizeClass = 'w-40 h-40' }) => {
  const uid = React.useId().replace(/:/g, '');
  const topOuterId = `seal-top-outer-${uid}`;
  const topInnerId = `seal-top-inner-${uid}`;
  const botInnerId = `seal-bot-inner-${uid}`;
  const botOuterId = `seal-bot-outer-${uid}`;

  return (
    <svg
      viewBox="0 0 260 260"
      className={`${sizeClass} shrink-0 select-none`}
      style={{
        fontFamily: "'Noto Sans Kannada', 'Public Sans', sans-serif",
        textRendering: 'geometricPrecision',
      }}
      aria-label={`Official Round Seal Bill No ${billSerial} Date ${dateStr}`}
    >
      <defs>
        <path id={topOuterId} d="M 27.3,151.8 A 105,105 0 1,1 232.7,151.8" />
        <path id={topInnerId} d="M 52.7,146.4 A 79,79 0 1,1 207.3,146.4" />
        <path id={botInnerId} d="M 48.8,147.3 A 83,83 0 0,0 211.2,147.3" />
        <path id={botOuterId} d="M 21.3,137.6 A 109,109 0 0,0 238.7,137.6" />
      </defs>

      {/* Outer Double Circle */}
      <circle cx="130" cy="130" r="126" fill="none" stroke="#1e3a8a" strokeWidth="3" />
      <circle cx="130" cy="130" r="120" fill="none" stroke="#1e3a8a" strokeWidth="1.2" />

      {/* Inner Center Circle */}
      <circle cx="130" cy="130" r="56" fill="none" stroke="#1e3a8a" strokeWidth="1.3" />

      {/* Top Outer Bold Text */}
      <text fill="#1e3a8a" fontSize="12" fontWeight="800" letterSpacing="0.2px">
        <textPath href={`#${topOuterId}`} startOffset="50%" textAnchor="middle">
          {SEAL_TOP_OUTER}
        </textPath>
      </text>

      {/* Top Inner Bold Text */}
      <text fill="#1e3a8a" fontSize="10" fontWeight="800" letterSpacing="0.15px">
        <textPath href={`#${topInnerId}`} startOffset="50%" textAnchor="middle">
          {SEAL_TOP_INNER}
        </textPath>
      </text>

      {/* Bottom Inner Bold Text */}
      <text fill="#1e3a8a" fontSize="10.8" fontWeight="800" letterSpacing="0.2px">
        <textPath href={`#${botInnerId}`} startOffset="50%" textAnchor="middle">
          {SEAL_BOTTOM_INNER}
        </textPath>
      </text>

      {/* Bottom Outer Bold Text */}
      <text fill="#1e3a8a" fontSize="10.8" fontWeight="800" letterSpacing="0.15px">
        <textPath href={`#${botOuterId}`} startOffset="50%" textAnchor="middle">
          {SEAL_BOTTOM_OUTER}
        </textPath>
      </text>

      {/* Center Bill Receiving Number and Date */}
      <line x1="80" y1="110" x2="180" y2="110" stroke="#1e3a8a" strokeWidth="1.1" />
      <line x1="80" y1="154" x2="180" y2="154" stroke="#1e3a8a" strokeWidth="1.1" />

      <text x="130" y="102" textAnchor="middle" fill="#1e3a8a" fontSize="9.5" fontWeight="800">
        RECEIVED
      </text>
      <text
        x="130"
        y="128"
        textAnchor="middle"
        fill="#1e3a8a"
        fontSize="13.5"
        fontWeight="700"
        fontFamily="IBM Plex Mono, monospace"
      >
        {billSerial}
      </text>
      <text
        x="130"
        y="147"
        textAnchor="middle"
        fill="#1e3a8a"
        fontSize="12.5"
        fontWeight="700"
        fontFamily="IBM Plex Mono, monospace"
      >
        {dateStr}
      </text>
    </svg>
  );
};

function drawArcTextOnCanvas(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  radius: number,
  isTop: boolean,
  font: string,
  color: string
) {
  ctx.save();
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';

  const clusters = segmentKannadaClusters(text);
  const widths = clusters.map((ch) => ctx.measureText(ch).width);
  const totalWidth = widths.reduce((a, b) => a + b, 0);
  const totalAngle = totalWidth / radius;

  if (isTop) {
    let angle = -Math.PI / 2 - totalAngle / 2;
    for (let i = 0; i < clusters.length; i++) {
      const charAngle = widths[i] / radius;
      const mid = angle + charAngle / 2;
      ctx.save();
      ctx.translate(cx + radius * Math.cos(mid), cy + radius * Math.sin(mid));
      ctx.rotate(mid + Math.PI / 2);
      ctx.fillText(clusters[i], 0, 0);
      ctx.restore();
      angle += charAngle;
    }
  } else {
    let angle = Math.PI / 2 + totalAngle / 2;
    for (let i = 0; i < clusters.length; i++) {
      const charAngle = widths[i] / radius;
      const mid = angle - charAngle / 2;
      ctx.save();
      ctx.translate(cx + radius * Math.cos(mid), cy + radius * Math.sin(mid));
      ctx.rotate(mid - Math.PI / 2);
      ctx.fillText(clusters[i], 0, 0);
      ctx.restore();
      angle -= charAngle;
    }
  }
  ctx.restore();
}

function renderKannadaSealPng(billSerial: string, dateStr: string): string {
  const size = 720;
  const cx = size / 2;
  const cy = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const ink = '#1e3a8a';
  const scale = size / 260;

  ctx.strokeStyle = ink;
  ctx.lineWidth = 3 * scale;
  ctx.beginPath();
  ctx.arc(cx, cy, 126 * scale, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 1.2 * scale;
  ctx.beginPath();
  ctx.arc(cx, cy, 120 * scale, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 1.3 * scale;
  ctx.beginPath();
  ctx.arc(cx, cy, 56 * scale, 0, Math.PI * 2);
  ctx.stroke();

  const knFont = "'Noto Sans Kannada', 'Public Sans', sans-serif";
  drawArcTextOnCanvas(ctx, SEAL_TOP_OUTER, cx, cy, 104 * scale, true, `800 ${Math.round(11.6 * scale)}px ${knFont}`, ink);
  drawArcTextOnCanvas(ctx, SEAL_TOP_INNER, cx, cy, 78 * scale, true, `800 ${Math.round(9.8 * scale)}px ${knFont}`, ink);
  drawArcTextOnCanvas(ctx, SEAL_BOTTOM_INNER, cx, cy, 79 * scale, false, `800 ${Math.round(10.4 * scale)}px ${knFont}`, ink);
  drawArcTextOnCanvas(ctx, SEAL_BOTTOM_OUTER, cx, cy, 104 * scale, false, `800 ${Math.round(10.4 * scale)}px ${knFont}`, ink);

  // Center dividers
  ctx.lineWidth = 1.1 * scale;
  ctx.beginPath();
  ctx.moveTo(80 * scale, 110 * scale);
  ctx.lineTo(180 * scale, 110 * scale);
  ctx.moveTo(80 * scale, 154 * scale);
  ctx.lineTo(180 * scale, 154 * scale);
  ctx.stroke();

  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `800 ${Math.round(9.5 * scale)}px 'Public Sans', sans-serif`;
  ctx.fillText('RECEIVED', cx, 102 * scale);
  ctx.font = `700 ${Math.round(13.5 * scale)}px 'IBM Plex Mono', monospace`;
  ctx.fillText(billSerial, cx, 128 * scale);
  ctx.font = `700 ${Math.round(12.5 * scale)}px 'IBM Plex Mono', monospace`;
  ctx.fillText(dateStr, cx, 147 * scale);

  return canvas.toDataURL('image/png');
}

function renderKannadaNamePng(text: string): string {
  const canvas = document.createElement('canvas');
  canvas.width = 740;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.fillStyle = '#0f172a';
  ctx.font = "700 32px 'Noto Sans Kannada', 'Inter', sans-serif";
  ctx.textBaseline = 'top';
  ctx.fillText(text, 0, 8, 730);
  return canvas.toDataURL('image/png');
}

function renderKannadaLabelPng(
  text: string,
  color = '#475569'
): { dataUrl: string; aspect: number } {
  const fontPx = 28;
  const height = 44;
  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  const font = `700 ${fontPx}px 'Noto Sans Kannada', 'Public Sans', sans-serif`;
  let textW = 220;
  if (mctx) {
    mctx.font = font;
    textW = Math.ceil(mctx.measureText(text).width) + 12;
  }
  const width = Math.max(80, textW);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { dataUrl: '', aspect: width / height };
  ctx.fillStyle = color;
  ctx.font = font;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 2, height / 2 + 1);
  return { dataUrl: canvas.toDataURL('image/png'), aspect: width / height };
}

/** Compact Horizontal Strip (94mm × 48mm) with dashed cut line for A4 office printers */
const CompactStripReceipt: React.FC<{
  receipt: CreatedClaimReceipt;
  amount: number;
}> = ({ receipt, amount }) => (
  <div
    className="relative bg-white text-slate-900 border border-dashed border-slate-500 p-2.5 flex items-center gap-2.5 box-border overflow-hidden"
    style={{
      width: '94mm',
      height: '48mm',
      fontFamily: "'Noto Sans Kannada', 'Public Sans', sans-serif",
    }}
  >
    {/* Tiny cut indicator on corner */}
    <Scissors
      aria-hidden="true"
      className="absolute top-1 right-1 w-3 h-3 text-slate-400"
    />

    {/* Left: Compact Round Seal */}
    <div className="shrink-0 flex items-center justify-center">
      <RoundOfficeSeal
        billSerial={receipt.serialNumber}
        dateStr={receipt.receivedDate}
        sizeClass="w-[38mm] h-[38mm]"
      />
    </div>

    {/* Right: Tight Stacked IP Name, IP Number & Amount */}
    <div className="flex-1 min-w-0 pl-2 border-l border-slate-300 flex flex-col justify-center gap-1.5">
      <div>
        <p className="text-[8.5px] font-bold text-slate-600 leading-tight">
          {KN_LABEL_IP_NAME}
        </p>
        <p className="text-[11px] font-bold text-slate-900 leading-tight uppercase break-words line-clamp-2">
          {receipt.insuredFullName}
        </p>
      </div>
      <div>
        <p className="text-[8.5px] font-bold text-slate-600 leading-tight">
          {KN_LABEL_IP_NUMBER}
        </p>
        <p className="text-[11px] font-mono font-bold text-slate-900 leading-tight">
          {receipt.insuredNumber}
        </p>
      </div>
      <div>
        <p className="text-[8.5px] font-bold text-slate-600 leading-tight">
          {KN_LABEL_CLAIM_AMOUNT}
        </p>
        <p className="text-[13px] font-mono font-bold text-slate-900 leading-tight">
          ₹{formatRs(amount)}
        </p>
      </div>
    </div>
  </div>
);

/** Vertical A7 Pocket Slip (sized cleanly to 68mm × 96mm inside 74×105mm margins so borders never clip) */
const A7ReceiptSheet: React.FC<{
  receipts: CreatedClaimReceipt[];
}> = ({ receipts }) => {
  const first = receipts[0];
  const totalAmount = receipts.reduce((sum, r) => sum + r.claimedAmount, 0);

  return (
    <div
      className="bg-white text-slate-900 border border-slate-400 p-3 flex flex-col justify-between box-border mx-auto"
      style={{
        width: '68mm',
        height: '95mm',
        fontFamily: "'Noto Sans Kannada', 'Public Sans', sans-serif",
      }}
    >
      <div className="pt-0.5 flex justify-center">
        <RoundOfficeSeal
          billSerial={first.serialNumber}
          dateStr={first.receivedDate}
          sizeClass="w-40 h-40"
        />
      </div>

      <div className="space-y-2 pt-2 border-t border-slate-300">
        <div>
          <p className="text-[10px] font-bold text-slate-600 leading-snug">
            {KN_LABEL_IP_NAME}
          </p>
          <p className="mt-0.5 text-sm font-bold text-slate-900 leading-snug uppercase break-words">
            {first.insuredFullName}
          </p>
        </div>

        <div>
          <p className="text-[10px] font-bold text-slate-600 leading-snug">
            {KN_LABEL_IP_NUMBER}
          </p>
          <p className="mt-0.5 text-sm font-mono font-bold text-slate-900">
            {first.insuredNumber}
          </p>
        </div>

        <div>
          <p className="text-[10px] font-bold text-slate-600 leading-snug">
            {KN_LABEL_CLAIM_AMOUNT}
          </p>
          <p className="mt-0.5 text-base font-mono font-bold text-slate-900">
            ₹{formatRs(totalAmount)}
          </p>
        </div>
      </div>
    </div>
  );
};

function buildFourUpItems(receipts: CreatedClaimReceipt[]): Array<{
  receipt: CreatedClaimReceipt;
  amount: number;
  key: string;
}> {
  const first = receipts[0];
  const combinedTotal = receipts.reduce((sum, r) => sum + r.claimedAmount, 0);
  if (receipts.length >= 2) {
    return Array.from({ length: 4 }, (_, idx) => {
      const r = receipts[idx % receipts.length];
      return { receipt: r, amount: r.claimedAmount, key: `slot-${idx}-${r.serialNumber}` };
    });
  }
  return Array.from({ length: 4 }, (_, idx) => ({
    receipt: first,
    amount: combinedTotal,
    key: `slot-${idx}-${first.serialNumber}`,
  }));
}

export const AcknowledgementModal: React.FC<AcknowledgementModalProps> = ({
  receipts,
  onClose,
}) => {
  const confirmAction = useConfirm();
  const [format, setFormat] = useState<AckPrintFormat>(loadSavedFormat);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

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
  const meta = FORMAT_LABELS[format];
  const fourUpItems = buildFourUpItems(receipts);

  const selectFormat = (next: AckPrintFormat) => {
    setFormat(next);
    try {
      window.localStorage.setItem(ACK_FORMAT_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  };

  const handlePrint = async () => {
    const ok = await confirmAction({
      tone: 'print',
      title: `Print ${meta.title}?`,
      message:
        format === 'a4_strip'
          ? 'Prints 1 compact slip in the top-left corner of regular A4 paper so the rest of the sheet stays blank.'
          : format === 'a4_4up'
            ? 'Prints 4 compact slips with cut lines across the top half of one A4 sheet.'
            : 'Confirm printing the acknowledgement slip on A7 paper size.',
      details: [
        { label: 'Format', value: meta.short },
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

    if (format === 'a7') {
      styleEl.textContent = buildPrintPageStyle(
        '74mm 105mm',
        'portrait',
        '5mm 3mm 5mm 3mm',
        6
      );
    } else {
      // Regular A4 portrait with clean corner margins
      styleEl.textContent = buildPrintPageStyle(
        '210mm 297mm',
        'portrait',
        '8mm 8mm 8mm 8mm',
        7
      );
    }

    document.body.classList.add('printing-a7-ack');
    window.print();
    window.setTimeout(() => {
      document.body.classList.remove('printing-a7-ack');
    }, 1000);
  };

  const drawStripOnPdf = (
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    doc: any,
    x: number,
    y: number,
    receipt: CreatedClaimReceipt,
    amount: number,
    sealCache: Map<string, string>
  ) => {
    const w = 94;
    const h = 48;

    // Dashed outer cut border
    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.3);
    if (typeof doc.setLineDashPattern === 'function') {
      doc.setLineDashPattern([1.6, 1.2], 0);
    }
    doc.rect(x, y, w, h);
    if (typeof doc.setLineDashPattern === 'function') {
      doc.setLineDashPattern([], 0);
    }

    // Left: Round office seal (38 × 38 mm)
    const sealKey = `${receipt.serialNumber}|${receipt.receivedDate}`;
    let sealPng = sealCache.get(sealKey);
    if (sealPng === undefined) {
      sealPng = renderKannadaSealPng(receipt.serialNumber, receipt.receivedDate);
      sealCache.set(sealKey, sealPng);
    }
    if (sealPng) {
      doc.addImage(sealPng, 'PNG', x + 3, y + 5, 38, 38);
    }

    // Vertical divider
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.line(x + 43.5, y + 5, x + 43.5, y + h - 5);

    // Right: Compact text fields with Kannada labels
    const tx = x + 46;
    const maxW = 45;
    const labelH = 3.4;

    const ipNameLabel = renderKannadaLabelPng(KN_LABEL_IP_NAME);
    const ipNumLabel = renderKannadaLabelPng(KN_LABEL_IP_NUMBER);
    const amtLabel = renderKannadaLabelPng(KN_LABEL_CLAIM_AMOUNT);

    if (ipNameLabel.dataUrl) {
      doc.addImage(
        ipNameLabel.dataUrl,
        'PNG',
        tx,
        y + 7.5,
        Math.min(maxW, labelH * ipNameLabel.aspect),
        labelH
      );
    }

    const hasNonAsciiName = /[^\x20-\x7E]/.test(receipt.insuredFullName);
    if (hasNonAsciiName) {
      const namePng = renderKannadaNamePng(receipt.insuredFullName);
      if (namePng) {
        doc.addImage(namePng, 'PNG', tx, y + 11.2, maxW, 6.2);
      }
    } else {
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.text(receipt.insuredFullName.toUpperCase(), tx, y + 14.8, { maxWidth: maxW });
    }

    if (ipNumLabel.dataUrl) {
      doc.addImage(
        ipNumLabel.dataUrl,
        'PNG',
        tx,
        y + 21.8,
        Math.min(maxW, labelH * ipNumLabel.aspect),
        labelH
      );
    }
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(receipt.insuredNumber, tx, y + 29);

    if (amtLabel.dataUrl) {
      doc.addImage(
        amtLabel.dataUrl,
        'PNG',
        tx,
        y + 33.2,
        Math.min(maxW, labelH * amtLabel.aspect),
        labelH
      );
    }
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(`Rs. ${formatRs(amount)}`, tx, y + 40.8);
  };

  const handleDownloadPdf = async () => {
    const ok = await confirmAction({
      tone: 'export',
      title: `Download ${meta.title} PDF?`,
      message: `Confirm exporting the acknowledgement slip (${meta.short}) as a PDF file.`,
      details: [
        { label: 'Format', value: meta.short },
        { label: 'S.No', value: first.serialNumber },
        { label: 'IP Name', value: first.insuredFullName },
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

      const { default: jsPDF } = await import('jspdf');
      const sealCache = new Map<string, string>();
      const slug = first.serialNumber.replace(/[^a-zA-Z0-9_-]+/g, '-');

      if (format === 'a7') {
        const doc = new jsPDF({
          orientation: 'portrait',
          unit: 'mm',
          format: [74, 105],
        });

        const sealPng = renderKannadaSealPng(first.serialNumber, first.receivedDate);
        if (sealPng) {
          doc.addImage(sealPng, 'PNG', 14.5, 4, 45, 45);
        }

        doc.setDrawColor(203, 213, 225);
        doc.line(6, 53, 68, 53);

        const labelH = 4.2;
        const maxW = 62;
        const ipNameLabel = renderKannadaLabelPng(KN_LABEL_IP_NAME);
        const ipNumLabel = renderKannadaLabelPng(KN_LABEL_IP_NUMBER);
        const amtLabel = renderKannadaLabelPng(KN_LABEL_CLAIM_AMOUNT);

        if (ipNameLabel.dataUrl) {
          doc.addImage(
            ipNameLabel.dataUrl,
            'PNG',
            6,
            56,
            Math.min(maxW, labelH * ipNameLabel.aspect),
            labelH
          );
        }

        const hasNonAsciiName = /[^\x20-\x7E]/.test(first.insuredFullName);
        if (hasNonAsciiName) {
          const namePng = renderKannadaNamePng(first.insuredFullName);
          if (namePng) {
            doc.addImage(namePng, 'PNG', 6, 61, 62, 8);
          }
        } else {
          doc.setTextColor(15, 23, 42);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(10.5);
          doc.text(first.insuredFullName.toUpperCase(), 6, 65, { maxWidth: 62 });
        }

        if (ipNumLabel.dataUrl) {
          doc.addImage(
            ipNumLabel.dataUrl,
            'PNG',
            6,
            71.2,
            Math.min(maxW, labelH * ipNumLabel.aspect),
            labelH
          );
        }
        doc.setTextColor(15, 23, 42);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10.5);
        doc.text(first.insuredNumber, 6, 80.5);

        if (amtLabel.dataUrl) {
          doc.addImage(
            amtLabel.dataUrl,
            'PNG',
            6,
            86.2,
            Math.min(maxW, labelH * amtLabel.aspect),
            labelH
          );
        }
        doc.setTextColor(15, 23, 42);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(12);
        doc.text(`Rs. ${formatRs(totalAmount)}`, 6, 96);

        doc.save(`esi-acknowledgement-a7-${slug}.pdf`);
      } else if (format === 'a4_strip') {
        const doc = new jsPDF({
          orientation: 'portrait',
          unit: 'mm',
          format: 'a4',
        });
        drawStripOnPdf(doc, 8, 8, first, totalAmount, sealCache);
        doc.save(`esi-acknowledgement-a4-corner-${slug}.pdf`);
      } else {
        const doc = new jsPDF({
          orientation: 'portrait',
          unit: 'mm',
          format: 'a4',
        });
        const coords = [
          [8, 8],
          [108, 8],
          [8, 62],
          [108, 62],
        ];
        fourUpItems.forEach((item, idx) => {
          const [cx, cy] = coords[idx];
          drawStripOnPdf(doc, cx, cy, item.receipt, item.amount, sealCache);
        });
        doc.save(`esi-acknowledgement-a4-4up-${slug}.pdf`);
      }
    } finally {
      setDownloadingPdf(false);
    }
  };

  const printContent =
    format === 'a7' ? (
      <div className="flex justify-center">
        <A7ReceiptSheet receipts={receipts} />
      </div>
    ) : format === 'a4_strip' ? (
      <div className="flex justify-start items-start">
        <CompactStripReceipt receipt={first} amount={totalAmount} />
      </div>
    ) : (
      <div
        className="grid grid-cols-2 gap-x-[6mm] gap-y-[6mm] items-start justify-items-start"
        style={{ width: '194mm' }}
      >
        {fourUpItems.map((item) => (
          <CompactStripReceipt
            key={item.key}
            receipt={item.receipt}
            amount={item.amount}
          />
        ))}
      </div>
    );

  return (
    <>
      <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
        <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full overflow-hidden shadow-xl my-auto">
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900">
                Acknowledgement Slip
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {meta.subtitle} · Bill {first.serialNumber} · ₹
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

          {/* Print Size Switcher */}
          <div className="px-4 sm:px-5 py-2.5 bg-slate-50 border-b border-slate-200">
            <div
              role="tablist"
              aria-label="Acknowledgement print format"
              className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-slate-200/70"
            >
              {(['a4_strip', 'a4_4up', 'a7'] as AckPrintFormat[]).map((key) => {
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
              })}
            </div>
          </div>

          {/* Live Preview */}
          <div className="p-4 sm:p-5 bg-slate-100 flex flex-col items-center justify-center gap-2 overflow-x-auto">
            {format === 'a4_strip' && (
              <>
                <div className="shadow-sm">
                  <CompactStripReceipt receipt={first} amount={totalAmount} />
                </div>
                <p className="text-[11px] text-slate-500 text-center">
                  Prints in the top-left corner of regular A4 paper with dashed cut line.
                </p>
              </>
            )}

            {format === 'a4_4up' && (
              <>
                <div className="bg-white border border-slate-300 shadow-sm p-2.5 rounded w-full max-w-[340px]">
                  <div className="grid grid-cols-2 gap-1.5">
                    {fourUpItems.map((item, i) => (
                      <div
                        key={`prev-${i}`}
                        className="border border-dashed border-slate-400 rounded-xs px-2 py-1.5 bg-white flex items-center gap-1.5"
                      >
                        <div className="w-7 h-7 rounded-full border-2 border-blue-900 shrink-0 flex items-center justify-center text-[7px] font-bold text-blue-900">
                          SEAL
                        </div>
                        <div className="min-w-0 leading-tight">
                          <p className="text-[8px] font-bold text-slate-900 uppercase truncate">
                            {item.receipt.insuredFullName}
                          </p>
                          <p className="text-[7px] font-mono text-slate-600 truncate">
                            {item.receipt.insuredNumber}
                          </p>
                          <p className="text-[8px] font-mono font-bold text-slate-900">
                            ₹{formatRs(item.amount)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="mt-2 pt-2 border-t border-dotted border-slate-200 text-center text-[9px] text-slate-400">
                    Bottom half of A4 stays blank
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 text-center">
                  Prints 4 full-detail slips (94 × 48 mm each) with cut lines on one A4 sheet.
                </p>
              </>
            )}

            {format === 'a7' && (
              <div className="shadow-sm">
                <A7ReceiptSheet receipts={receipts} />
              </div>
            )}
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
              <span>{downloadingPdf ? 'Saving...' : meta.pdfLabel}</span>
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
