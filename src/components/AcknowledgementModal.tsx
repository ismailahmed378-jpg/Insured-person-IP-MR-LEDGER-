import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Printer, X } from 'lucide-react';
import { useConfirm } from '../contexts/ConfirmContext';
import { CreatedClaimReceipt } from '../services/claimsService';
import { formatRs } from '../types/claims';
import { buildPrintPageStyle } from '../utils/printLayout';

interface AcknowledgementModalProps {
  receipts: CreatedClaimReceipt[];
  onClose: () => void;
}

const SEAL_TOP_OUTER = 'ಆಡಳಿತ ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿಗಳು ಕಚೇರಿ';
const SEAL_TOP_INNER = 'ಕಾ.ರಾ.ವಿ. ಚಿಕಿತ್ಸಾಲಯ, ಬೆಳವಾಡಿ, ಮೈಸೂರು';
const SEAL_BOTTOM_INNER = 'ಹುಣಸೂರು ಮುಖ್ಯ ರಸ್ತೆ';
const SEAL_BOTTOM_OUTER = 'ಎಸ್.ಆರ್.ಎಸ್. ಹೂಟಗಳ್ಳಿ, ಮೈಸೂರು 570018';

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
}> = ({ billSerial, dateStr }) => {
  const uid = React.useId().replace(/:/g, '');
  const topOuterId = `seal-top-outer-${uid}`;
  const topInnerId = `seal-top-inner-${uid}`;
  const botInnerId = `seal-bot-inner-${uid}`;
  const botOuterId = `seal-bot-outer-${uid}`;

  return (
    <svg
      viewBox="0 0 260 260"
      className="w-44 h-44 mx-auto select-none"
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
      <circle
        cx="130"
        cy="130"
        r="126"
        fill="none"
        stroke="#1e3a8a"
        strokeWidth="3"
      />
      <circle
        cx="130"
        cy="130"
        r="120"
        fill="none"
        stroke="#1e3a8a"
        strokeWidth="1.2"
      />

      {/* Inner Center Circle */}
      <circle
        cx="130"
        cy="130"
        r="56"
        fill="none"
        stroke="#1e3a8a"
        strokeWidth="1.3"
      />

      {/* Top Outer Bold Text */}
      <text
        fill="#1e3a8a"
        fontSize="12"
        fontWeight="800"
        letterSpacing="0.2px"
      >
        <textPath href={`#${topOuterId}`} startOffset="50%" textAnchor="middle">
          {SEAL_TOP_OUTER}
        </textPath>
      </text>

      {/* Top Inner Bold Text */}
      <text
        fill="#1e3a8a"
        fontSize="10"
        fontWeight="800"
        letterSpacing="0.15px"
      >
        <textPath href={`#${topInnerId}`} startOffset="50%" textAnchor="middle">
          {SEAL_TOP_INNER}
        </textPath>
      </text>

      {/* Bottom Inner Bold Text */}
      <text
        fill="#1e3a8a"
        fontSize="10.8"
        fontWeight="800"
        letterSpacing="0.2px"
      >
        <textPath href={`#${botInnerId}`} startOffset="50%" textAnchor="middle">
          {SEAL_BOTTOM_INNER}
        </textPath>
      </text>

      {/* Bottom Outer Bold Text */}
      <text
        fill="#1e3a8a"
        fontSize="10.8"
        fontWeight="800"
        letterSpacing="0.15px"
      >
        <textPath href={`#${botOuterId}`} startOffset="50%" textAnchor="middle">
          {SEAL_BOTTOM_OUTER}
        </textPath>
      </text>

      {/* Center Bill Receiving Number and Date */}
      <line
        x1="80"
        y1="110"
        x2="180"
        y2="110"
        stroke="#1e3a8a"
        strokeWidth="1.1"
      />
      <line
        x1="80"
        y1="154"
        x2="180"
        y2="154"
        stroke="#1e3a8a"
        strokeWidth="1.1"
      />

      <text
        x="130"
        y="102"
        textAnchor="middle"
        fill="#1e3a8a"
        fontSize="9.5"
        fontWeight="800"
      >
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
  drawArcTextOnCanvas(
    ctx,
    SEAL_TOP_OUTER,
    cx,
    cy,
    104 * scale,
    true,
    `800 ${Math.round(11.6 * scale)}px ${knFont}`,
    ink
  );
  drawArcTextOnCanvas(
    ctx,
    SEAL_TOP_INNER,
    cx,
    cy,
    78 * scale,
    true,
    `800 ${Math.round(9.8 * scale)}px ${knFont}`,
    ink
  );
  drawArcTextOnCanvas(
    ctx,
    SEAL_BOTTOM_INNER,
    cx,
    cy,
    79 * scale,
    false,
    `800 ${Math.round(10.4 * scale)}px ${knFont}`,
    ink
  );
  drawArcTextOnCanvas(
    ctx,
    SEAL_BOTTOM_OUTER,
    cx,
    cy,
    104 * scale,
    false,
    `800 ${Math.round(10.4 * scale)}px ${knFont}`,
    ink
  );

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

const A7ReceiptSheet: React.FC<{
  receipts: CreatedClaimReceipt[];
}> = ({ receipts }) => {
  const first = receipts[0];
  const totalAmount = receipts.reduce((sum, r) => sum + r.claimedAmount, 0);

  return (
    <div
      className="bg-white text-slate-900 border border-slate-300 p-3.5 flex flex-col justify-between box-border"
      style={{
        width: '74mm',
        height: '105mm',
      }}
    >
      {/* Top: Round Seal with Bold Kannada Office Address & Bill Receiving Number/Date */}
      <div className="pt-0.5 flex justify-center">
        <RoundOfficeSeal
          billSerial={first.serialNumber}
          dateStr={first.receivedDate}
        />
      </div>

      {/* Bottom: IP Name, IP Number, Claim Amount ONLY */}
      <div className="space-y-2.5 pt-2.5 border-t border-slate-300">
        <div>
          <p className="text-[9px] font-semibold text-slate-500 uppercase tracking-wide">
            Insured Person Name (IP Name)
          </p>
          <p className="mt-0.5 text-sm font-bold text-slate-900 leading-snug break-words">
            {first.insuredFullName}
          </p>
        </div>

        <div>
          <p className="text-[9px] font-semibold text-slate-500 uppercase tracking-wide">
            Insurance Number (IP Number)
          </p>
          <p className="mt-0.5 text-sm font-mono font-bold text-slate-900">
            {first.insuredNumber}
          </p>
        </div>

        <div>
          <p className="text-[9px] font-semibold text-slate-500 uppercase tracking-wide">
            Claim Amount
          </p>
          <p className="mt-0.5 text-base font-mono font-bold text-slate-900">
            Rs. {formatRs(totalAmount)}
          </p>
        </div>
      </div>
    </div>
  );
};

export const AcknowledgementModal: React.FC<AcknowledgementModalProps> = ({
  receipts,
  onClose,
}) => {
  const confirmAction = useConfirm();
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

  const handlePrintA7 = async () => {
    const ok = await confirmAction({
      tone: 'print',
      title: 'Print A7 Acknowledgement Slip?',
      message: 'Confirm printing the acknowledgement slip on A7 paper size.',
      details: [
        { label: 'S.No', value: first.serialNumber },
        { label: 'IP Name', value: first.insuredFullName },
        { label: 'Amount', value: `Rs. ${formatRs(totalAmount)}` },
      ],
      confirmLabel: 'Print A7 Slip',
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
      '74mm 105mm',
      'portrait',
      '6.5mm 3mm 3mm 3mm',
      6
    );
    document.body.classList.add('printing-a7-ack');
    window.print();
    window.setTimeout(() => {
      document.body.classList.remove('printing-a7-ack');
    }, 1000);
  };

  const handleDownloadA7Pdf = async () => {
    const ok = await confirmAction({
      tone: 'export',
      title: 'Download A7 Slip PDF?',
      message: 'Confirm exporting the acknowledgement slip as a PDF file.',
      details: [
        { label: 'S.No', value: first.serialNumber },
        { label: 'IP Name', value: first.insuredFullName },
        { label: 'Amount', value: `Rs. ${formatRs(totalAmount)}` },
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
      const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: [74, 105], // ISO A7
      });

      // Top: Crisp high-DPI Kannada Bold Round Seal
      const sealPng = renderKannadaSealPng(
        first.serialNumber,
        first.receivedDate
      );
      if (sealPng) {
        doc.addImage(sealPng, 'PNG', 14.5, 4, 45, 45);
      }

      // Divider
      doc.setDrawColor(203, 213, 225);
      doc.line(6, 53, 68, 53);

      // IP Name, IP Number, Claim Amount ONLY
      doc.setTextColor(100, 116, 139);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.text('INSURED PERSON NAME (IP NAME)', 6, 60);

      const hasNonAsciiName = /[^\x20-\x7E]/.test(first.insuredFullName);
      if (hasNonAsciiName) {
        const namePng = renderKannadaNamePng(first.insuredFullName);
        if (namePng) {
          doc.addImage(namePng, 'PNG', 6, 61.5, 62, 8);
        }
      } else {
        doc.setTextColor(15, 23, 42);
        doc.setFontSize(10.5);
        doc.text(first.insuredFullName, 6, 65.5, { maxWidth: 62 });
      }

      doc.setTextColor(100, 116, 139);
      doc.setFontSize(6.5);
      doc.text('INSURANCE NUMBER (IP NUMBER)', 6, 75);
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(10.5);
      doc.text(first.insuredNumber, 6, 80.5);

      doc.setTextColor(100, 116, 139);
      doc.setFontSize(6.5);
      doc.text('CLAIM AMOUNT', 6, 90);
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(12);
      doc.text(`Rs. ${formatRs(totalAmount)}`, 6, 96);

      const slug = first.serialNumber.replace(/[^a-zA-Z0-9_-]+/g, '-');
      doc.save(`esi-acknowledgement-a7-${slug}.pdf`);
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <>
      <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
        <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full overflow-hidden shadow-xl">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Acknowledgement (A7 Size)
              </h2>
              <p className="text-xs text-slate-500">
                74mm × 105mm · Bill No {first.serialNumber} · Rs.{' '}
                {formatRs(totalAmount)}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close acknowledgement"
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 bg-slate-100 flex justify-center">
            <div className="shadow-sm">
              <A7ReceiptSheet receipts={receipts} />
            </div>
          </div>

          <div className="px-5 py-3.5 border-t border-slate-200 bg-white flex flex-wrap items-center justify-end gap-2.5">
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
              onClick={() => void handleDownloadA7Pdf()}
              className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{downloadingPdf ? 'Saving...' : 'Download A7 PDF'}</span>
            </button>
            <button
              type="button"
              onClick={handlePrintA7}
              className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 inline-flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print A7 Receipt</span>
            </button>
          </div>
        </div>
      </div>

      {/* Isolated A7 Print Portal */}
      {createPortal(
        <div id="a7-ack-print-portal" className="hidden">
          <A7ReceiptSheet receipts={receipts} />
        </div>,
        document.body
      )}
    </>
  );
};
