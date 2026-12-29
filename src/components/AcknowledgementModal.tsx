import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Check,
  Download,
  Layers,
  Printer,
  Scissors,
  SplitSquareVertical,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import { useConfirm } from '../contexts/ConfirmContext';
import { CreatedClaimReceipt } from '../services/claimsService';
import {
  encodeSerialsForQr,
  fetchPublicStatusSettings,
  setPublicQrBaseUrl,
} from '../services/publicBillStatusService';
import {
  formatRs,
  hasAdminAccess,
  OFFICE_INFO,
  StaffPublic,
} from '../types/claims';
import {
  buildPrintPageStyle,
  clearDynamicPrintPageStyle,
  setTempPrintTitle,
} from '../utils/printLayout';

interface AcknowledgementModalProps {
  receipts: CreatedClaimReceipt[];
  onClose: () => void;
  onSlipsOutput?: (claimIds: string[]) => void;
}

type AckPrintFormat = 'single_strip' | 'double_copy' | 'full_sheet';
type AckBatchMode = 'separate' | 'combine_same_ip';

interface AckSlipEntry {
  key: string;
  primarySerial: string;
  serialNumbers: string[];
  serialLabel: string;
  billCount: number;
  receivedDate: string;
  insuredFullName: string;
  insuredNumber: string;
  metaLine: string;
  amount: number;
}

export const SHARED_PUBLIC_APP_URL =
  'https://ais-pre-5wnhjxve5v6fg4vz7vwkri-815168811203.asia-northeast1.run.app';
export const ACK_PUBLIC_URL_STORAGE_KEY = 'ack_public_base_url_v1';

export function normalizeBaseUrl(raw: string): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  try {
    const candidate = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    // Never allow private dev preview URLs to be saved as the public QR link
    const cleanHost = parsed.hostname.startsWith('ais-dev-')
      ? parsed.hostname.replace(/^ais-dev-/, 'ais-pre-')
      : parsed.hostname;
    const hostPort = parsed.port ? `${cleanHost}:${parsed.port}` : cleanHost;
    return `${parsed.protocol}//${hostPort}`;
  } catch {
    return null;
  }
}

export function getDefaultPublicBaseUrl(): string {
  if (typeof window === 'undefined' || !window.location?.origin) {
    return SHARED_PUBLIC_APP_URL;
  }
  const host = (window.location.hostname || '').toLowerCase();
  if (!host || host === 'localhost' || host === '127.0.0.1') {
    return SHARED_PUBLIC_APP_URL;
  }
  if (host.startsWith('ais-dev-')) {
    return normalizeBaseUrl(window.location.origin) || SHARED_PUBLIC_APP_URL;
  }
  return normalizeBaseUrl(window.location.origin) || SHARED_PUBLIC_APP_URL;
}

export function loadSavedPublicBaseUrl(): string {
  try {
    const saved = window.localStorage.getItem(ACK_PUBLIC_URL_STORAGE_KEY);
    const normalized = saved ? normalizeBaseUrl(saved) : null;
    if (normalized) return normalized;
  } catch {
    // Ignore storage errors
  }
  return getDefaultPublicBaseUrl();
}

function buildStatusQrUrl(
  insuredNumber: string,
  serialNumbers: string[],
  baseUrl?: string
): string {
  const origin =
    normalizeBaseUrl(baseUrl || '') || getDefaultPublicBaseUrl();
  const encodedSerials = encodeSerialsForQr(serialNumbers);
  const params = new URLSearchParams({
    s: '1',
    i: (insuredNumber || '').trim(),
    n: encodedSerials,
  });
  return `${origin}/?${params.toString()}`;
}

function isUnpublishedPreviewHost(urlStr: string): boolean {
  try {
    const host = new URL(urlStr).hostname.toLowerCase();
    return host.startsWith('ais-pre-') || host.startsWith('ais-dev-');
  } catch {
    return false;
  }
}

async function generateQrDataUrl(
  insuredNumber: string,
  serialNumbers: string[],
  baseUrl?: string
): Promise<string | null> {
  const encodedSerials = encodeSerialsForQr(serialNumbers);
  if (!insuredNumber.trim() || !encodedSerials) return null;
  try {
    const url = buildStatusQrUrl(insuredNumber, serialNumbers, baseUrl);
    return await QRCode.toDataURL(url, {
      width: 480,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#000000', light: '#ffffff' },
    });
  } catch {
    return null;
  }
}

const ACK_FORMAT_STORAGE_KEY = 'ack_straight_format_v2';
const ACK_ROW_STORAGE_KEY = 'ack_straight_row_v2';

// A4 height is 297mm: 10mm top + 10mm bottom + 8*32mm + 7*1.5mm = 286.5mm (10.5mm safe margin)
const ROWS_PER_A4 = 8;
const STRIP_WIDTH_MM = 190;
const STRIP_HEIGHT_MM = 32;
const STRIP_GAP_MM = 1.5;
const PAGE_MARGIN_X_MM = 10;
const PAGE_MARGIN_TOP_MM = 10;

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
    title: 'Straight-Cut A4 Strip (1 per row)',
    subtitle: '190mm × 32mm · 1 straight horizontal cut per slip',
    printLabel: 'Print',
  },
  double_copy: {
    short: 'IP + Office (2)',
    title: 'Double-Copy Strip (IP + Office)',
    subtitle: '190mm × 32mm · IP & Office copy side-by-side',
    printLabel: 'Print 2-Copy',
  },
  full_sheet: {
    short: 'Full Sheet (8)',
    title: 'Full A4 Sheet',
    subtitle: 'Up to 8 straight-cut strips per A4 sheet',
    printLabel: 'Print Sheet',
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

function normalizeIpKey(ip: string): string {
  return (ip || '').trim().toUpperCase().replace(/\s+/g, '');
}

/** Compact serial list: keeps shared prefix once when combining (e.g. "26-27/012, 013, 014") */
function formatCombinedSerials(serials: string[]): string {
  if (serials.length === 0) return '';
  if (serials.length === 1) return serials[0];

  const firstSlash = serials[0].lastIndexOf('/');
  const prefix = firstSlash > 0 ? serials[0].slice(0, firstSlash + 1) : '';
  const allSharePrefix =
    Boolean(prefix) && serials.every((s) => s.startsWith(prefix));

  const parts = allSharePrefix
    ? serials.map((s) => s.slice(prefix.length))
    : serials;

  if (parts.length <= 4) {
    return allSharePrefix ? `${prefix}${parts.join(', ')}` : parts.join(', ');
  }
  const head = allSharePrefix
    ? `${prefix}${parts.slice(0, 3).join(', ')}`
    : parts.slice(0, 3).join(', ');
  return `${head} +${parts.length - 3}`;
}

function buildSlipMetaLine(items: CreatedClaimReceipt[]): string {
  const billTypes = Array.from(
    new Set(items.map((i) => (i.billType || '').trim()).filter(Boolean))
  );
  const relations = Array.from(
    new Set(items.map((i) => (i.patientRelation || '').trim()).filter(Boolean))
  );
  const typeText =
    billTypes.length === 1
      ? billTypes[0]
      : billTypes.length > 1
        ? `${billTypes.length} Bill Types`
        : '';
  const relText =
    relations.length === 1 && relations[0].toLowerCase() !== 'self'
      ? relations[0]
      : relations.length > 1
        ? relations.join('/')
        : '';
  return [typeText, relText].filter(Boolean).join(' · ');
}

function buildSlipsFromReceipts(
  receipts: CreatedClaimReceipt[],
  batchMode: AckBatchMode
): AckSlipEntry[] {
  if (receipts.length === 0) return [];

  if (batchMode === 'separate' || receipts.length === 1) {
    return receipts.map((r, idx) => ({
      key: `sep-${r.id || r.serialNumber}-${idx}`,
      primarySerial: r.serialNumber,
      serialNumbers: [r.serialNumber],
      serialLabel: r.serialNumber,
      billCount: 1,
      receivedDate: r.receivedDate,
      insuredFullName: r.insuredFullName,
      insuredNumber: r.insuredNumber,
      metaLine: buildSlipMetaLine([r]),
      amount: r.claimedAmount,
    }));
  }

  // Combine bills that share the same IP number into 1 slip; keep different IPs separate
  const groupOrder: string[] = [];
  const groups = new Map<string, CreatedClaimReceipt[]>();

  receipts.forEach((r, idx) => {
    const key = normalizeIpKey(r.insuredNumber) || `__noip_${idx}`;
    const existing = groups.get(key);
    if (existing) {
      existing.push(r);
    } else {
      groupOrder.push(key);
      groups.set(key, [r]);
    }
  });

  return groupOrder.map((key) => {
    const items = groups.get(key)!;
    const first = items[0];
    const total = items.reduce((sum, r) => sum + r.claimedAmount, 0);
    const uniqueDates = Array.from(
      new Set(items.map((i) => i.receivedDate).filter(Boolean))
    );
    const dateLabel =
      uniqueDates.length === 1
        ? uniqueDates[0]
        : uniqueDates.length > 1
          ? `${uniqueDates[0]}*`
          : first.receivedDate;

    return {
      key: `grp-${key}-${items.map((i) => i.serialNumber).join('-')}`,
      primarySerial: first.serialNumber,
      serialNumbers: items.map((i) => i.serialNumber),
      serialLabel: formatCombinedSerials(items.map((i) => i.serialNumber)),
      billCount: items.length,
      receivedDate: dateLabel,
      insuredFullName: first.insuredFullName,
      insuredNumber: first.insuredNumber,
      metaLine: buildSlipMetaLine(items),
      amount: total,
    };
  });
}

function paginateSlips(
  slips: AckSlipEntry[],
  startRow: number
): Array<{ pageIndex: number; offsetRow: number; items: AckSlipEntry[] }> {
  if (slips.length === 0) return [];
  const pages: Array<{ pageIndex: number; offsetRow: number; items: AckSlipEntry[] }> = [];
  let cursor = 0;
  let currentStart = Math.max(1, Math.min(ROWS_PER_A4, startRow));
  let pageIndex = 0;

  while (cursor < slips.length) {
    const capacity = ROWS_PER_A4 - (currentStart - 1);
    const slice = slips.slice(cursor, cursor + capacity);
    pages.push({
      pageIndex,
      offsetRow: currentStart,
      items: slice,
    });
    cursor += slice.length;
    currentStart = 1;
    pageIndex += 1;
  }

  return pages;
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
  const height = Math.ceil(fontPx * 1.75);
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
  ctx.fillText(text, 2, height / 2, width - 4);
  return { dataUrl: canvas.toDataURL('image/png'), aspect: width / height };
}

/** Single full-width straight-cut strip (190mm × 32mm) — NO round seal, crisp B&W-friendly + Status QR */
const SingleStraightStrip: React.FC<{
  slip: AckSlipEntry;
  qrUrl?: string | null;
  showTopCut?: boolean;
}> = ({ slip, qrUrl, showTopCut = false }) => (
  <div
    className={`relative bg-white text-slate-900 border border-slate-900 px-3 py-1 flex flex-col justify-between box-border overflow-hidden ${
      showTopCut ? 'border-t border-t-dashed border-t-slate-500' : ''
    } border-b border-b-dashed border-b-slate-600`}
    style={{
      width: `${STRIP_WIDTH_MM}mm`,
      height: `${STRIP_HEIGHT_MM}mm`,
      fontFamily: "'Noto Sans Kannada', 'Public Sans', sans-serif",
    }}
  >
    {/* Top Office Header Bar */}
    <div className="flex items-center justify-between gap-2 pb-0.5 border-b border-slate-300 shrink-0">
      <div className="flex items-center gap-1.5 min-w-0">
        <img
          src={OFFICE_INFO.logoPath}
          alt="ESIS Logo"
          className="w-[5mm] h-[5mm] object-contain shrink-0"
        />
        <p className="text-[8px] font-bold text-slate-900 leading-[1.35] truncate">
          {KN_OFFICE_TITLE} · {KN_OFFICE_DISP}
        </p>
      </div>
      <div className="flex items-center gap-2.5 shrink-0 text-[8px] text-slate-900 leading-[1.35]">
        <span className="whitespace-nowrap">
          <span className="font-semibold text-slate-600">{KN_LABEL_BILL_NO} </span>
          <strong className="font-mono">{slip.serialLabel}</strong>
          {slip.billCount > 1 && (
            <span className="ml-1 font-semibold text-teal-800">
              ({slip.billCount} bills)
            </span>
          )}
        </span>
        <span className="whitespace-nowrap">
          <span className="font-semibold text-slate-600">{KN_LABEL_DATE}: </span>
          <strong className="font-mono">{slip.receivedDate}</strong>
        </span>
        <Scissors aria-hidden="true" className="w-3 h-3 text-slate-400" />
      </div>
    </div>

    {/* Main Horizontal Data Row + Scannable Status QR */}
    <div className="flex-1 min-h-0 flex items-stretch gap-2 pt-0.5">
      <div className="flex-1 min-w-0 flex flex-col justify-between">
        <div className="flex-1 min-h-0 grid grid-cols-[1.4fr_0.82fr_0.72fr_0.52fr] items-center gap-2">
          <div className="min-w-0 pr-2 border-r border-slate-200">
            <p className="text-[7px] font-bold text-slate-600 leading-[1.35]">
              {KN_LABEL_IP_NAME}
            </p>
            <p className="text-[9.5px] font-bold text-slate-900 uppercase leading-[1.25] truncate">
              {slip.insuredFullName}
            </p>
            {slip.metaLine && (
              <p className="text-[6.2px] text-slate-500 leading-[1.25] truncate">
                {slip.metaLine}
              </p>
            )}
          </div>
          <div className="min-w-0 pr-2 border-r border-slate-200">
            <p className="text-[7px] font-bold text-slate-600 leading-[1.35]">
              {KN_LABEL_IP_NUMBER}
            </p>
            <p className="text-[9.5px] font-mono font-bold text-slate-900 leading-[1.25] truncate">
              {slip.insuredNumber}
            </p>
          </div>
          <div className="min-w-0 pr-2 border-r border-slate-200">
            <p className="text-[7px] font-bold text-slate-600 leading-[1.35]">
              {KN_LABEL_CLAIM_AMOUNT}
            </p>
            <p className="text-[10.5px] font-mono font-bold text-slate-900 leading-[1.25] whitespace-nowrap">
              ₹{formatRs(slip.amount)}
            </p>
          </div>
          <div className="h-full flex flex-col justify-between items-center text-center pr-1.5 border-r border-slate-200">
            <p className="text-[6.5px] font-semibold text-slate-500 leading-[1.35]">
              {KN_LABEL_SIGN}
            </p>
            <div className="w-full border-b border-dotted border-slate-400 mb-0.5" />
          </div>
        </div>
        <p className="pt-[0.4mm] border-t border-slate-200 text-[5.8px] font-medium text-slate-600 leading-[1.35] truncate">
          QR ಸ್ಥಿತಿ: ಕ್ಯಾಮೆರಾ / Google Lens ನಿಂದ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ → ಮೊಬೈಲ್ ಕೊನೆಯ 4 ಅಂಕಿ ನಮೂದಿಸಿ · Scan QR → Enter last 4 mobile digits
        </p>
      </div>

      <div className="w-[19mm] shrink-0 flex flex-col items-center justify-center leading-tight">
        {qrUrl ? (
          <img
            src={qrUrl}
            alt={`QR status for ${slip.primarySerial}`}
            className="w-[15.5mm] h-[15.5mm] object-contain bg-white"
            style={{ imageRendering: 'pixelated' }}
          />
        ) : (
          <div className="w-[15mm] h-[15mm] border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center text-[6px] text-slate-400">
            QR
          </div>
        )}
        <span className="mt-[0.4mm] text-[5.4px] font-bold text-slate-700 tracking-tight whitespace-nowrap leading-tight">
          {slip.billCount > 1
            ? `Scan All (${slip.billCount})`
            : 'Scan QR · Last 4'}
        </span>
      </div>
    </div>
  </div>
);

/** Double-Copy Strip (190mm × 32mm): IP Copy (left) + Office Copy (right) in 1 straight horizontal cut + Status QR */
const DoubleCopyStrip: React.FC<{
  slip: AckSlipEntry;
  qrUrl?: string | null;
  showTopCut?: boolean;
}> = ({ slip, qrUrl, showTopCut = false }) => {
  const renderHalf = (copyLabel: string, isLeft: boolean) => (
    <div
      className={`flex-1 min-w-0 px-2 py-1 flex flex-col justify-between ${
        isLeft ? 'border-r border-dashed border-slate-500' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-1 pb-0.5 border-b border-slate-300 shrink-0">
        <div className="flex items-center gap-1 min-w-0">
          <img
            src={OFFICE_INFO.logoPath}
            alt="ESIS Logo"
            className="w-[4.2mm] h-[4.2mm] object-contain shrink-0"
          />
          <p className="text-[6.5px] font-bold text-slate-900 leading-[1.35] truncate">
            {KN_OFFICE_DISP}
          </p>
        </div>
        <span className="text-[6.5px] font-bold text-slate-700 leading-[1.35] whitespace-nowrap shrink-0">
          {copyLabel}
        </span>
      </div>

      <div className="flex items-center justify-between gap-1.5 text-[6.6px] text-slate-700 leading-[1.35] pt-[0.3mm] shrink-0">
        <span className="truncate">
          {KN_LABEL_BILL_NO}{' '}
          <strong className="font-mono text-slate-900">{slip.serialLabel}</strong>
          {slip.billCount > 1 && (
            <span className="ml-0.5 text-teal-800">({slip.billCount})</span>
          )}
        </span>
        <span className="font-mono font-semibold text-slate-800 shrink-0">
          {slip.receivedDate}
        </span>
      </div>

      <div className="flex items-center gap-1.5 pt-[0.3mm] flex-1 min-h-0">
        <div className="flex-1 min-w-0 flex flex-col justify-between h-full">
          <div className="grid grid-cols-[1.25fr_0.9fr_0.8fr] items-end gap-1">
            <div className="min-w-0">
              <p className="text-[6px] font-bold text-slate-500 leading-[1.35]">
                {KN_LABEL_IP_NAME}
              </p>
              <p className="text-[7.6px] font-bold text-slate-900 uppercase leading-[1.25] truncate">
                {slip.insuredFullName}
              </p>
            </div>
            <div className="min-w-0">
              <p className="text-[6px] font-bold text-slate-500 leading-[1.35]">
                {KN_LABEL_IP_NUMBER}
              </p>
              <p className="text-[7.4px] font-mono font-bold text-slate-900 leading-[1.25] truncate">
                {slip.insuredNumber}
              </p>
            </div>
            <div className="min-w-0 text-right">
              <p className="text-[6px] font-bold text-slate-500 leading-[1.35]">
                {KN_LABEL_CLAIM_AMOUNT}
              </p>
              <p className="text-[8.2px] font-mono font-bold text-slate-900 leading-[1.25] whitespace-nowrap">
                ₹{formatRs(slip.amount)}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-1.5 pt-[0.3mm]">
            <span className="text-[5.8px] text-slate-500 leading-[1.25] truncate">
              {slip.metaLine || ' '}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <span className="text-[5.8px] text-slate-500 leading-[1.35]">{KN_LABEL_SIGN}:</span>
              <span className="inline-block w-10 border-b border-dotted border-slate-400" />
            </div>
          </div>
          {isLeft && (
            <p className="pt-[0.3mm] border-t border-slate-200 text-[5px] font-medium text-slate-600 leading-[1.35] truncate">
              ಸ್ಕ್ಯಾನ್ → ಮೊಬೈಲ್ ಕೊನೆಯ 4 ಅಂಕಿ | Scan QR → Last 4 digits
            </p>
          )}
        </div>

        <div className="w-[15mm] shrink-0 flex flex-col items-center justify-center leading-tight">
          {qrUrl ? (
            <img
              src={qrUrl}
              alt={`QR status for ${slip.primarySerial}`}
              className="w-[13.2mm] h-[13.2mm] object-contain bg-white"
              style={{ imageRendering: 'pixelated' }}
            />
          ) : (
            <div className="w-[13mm] h-[13mm] border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center text-[5.6px] text-slate-400">
              QR
            </div>
          )}
          <span className="mt-[0.35mm] text-[4.8px] font-bold text-slate-700 whitespace-nowrap leading-tight">
            {slip.billCount > 1 ? `All (${slip.billCount})` : 'Scan · Last 4'}
          </span>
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

export const AcknowledgementModal: React.FC<AcknowledgementModalProps> = ({
  receipts,
  onClose,
  onSlipsOutput,
}) => {
  const confirmAction = useConfirm();
  const [format, setFormat] = useState<AckPrintFormat>(loadSavedFormat);
  const [rowSlot, setRowSlot] = useState<number>(loadSavedRow);
  const [excludedKeys, setExcludedKeys] = useState<Set<string>>(() => new Set());
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [printNotice, setPrintNotice] = useState(false);
  const [lastAdvancedFrom, setLastAdvancedFrom] = useState<number | null>(null);
  const [publicBaseUrl, setPublicBaseUrl] = useState<string>(loadSavedPublicBaseUrl);
  const [editingQrUrl, setEditingQrUrl] = useState(false);
  const [qrUrlDraft, setQrUrlDraft] = useState(loadSavedPublicBaseUrl);
  const [qrUrlError, setQrUrlError] = useState<string | null>(null);

  // Sync office-wide separate QR web URL from Firestore when available
  useEffect(() => {
    let active = true;
    void fetchPublicStatusSettings()
      .then((settings) => {
        if (!active || !settings.publicQrBaseUrl) return;
        const normalized = normalizeBaseUrl(settings.publicQrBaseUrl);
        if (!normalized) return;
        setPublicBaseUrl(normalized);
        setQrUrlDraft(normalized);
        try {
          window.localStorage.setItem(ACK_PUBLIC_URL_STORAGE_KEY, normalized);
        } catch {
          // Ignore storage errors
        }
      })
      .catch(() => {
        // Keep local/default URL on transient read failure
      });
    return () => {
      active = false;
    };
  }, []);

  // Detect whether selected receipts share any duplicate IP number
  const ipStats = useMemo(() => {
    const counts = new Map<string, number>();
    receipts.forEach((r) => {
      const k = normalizeIpKey(r.insuredNumber);
      if (k) counts.set(k, (counts.get(k) || 0) + 1);
    });
    const duplicateGroups = Array.from(counts.values()).filter((n) => n > 1).length;
    const uniqueIps = counts.size;
    return { duplicateGroups, uniqueIps, hasSameIp: duplicateGroups > 0 };
  }, [receipts]);

  // Default smart mode: separate slip per bill (users can toggle Combine Same IP when available)
  const [batchMode, setBatchMode] = useState<AckBatchMode>('separate');

  useEffect(() => {
    setExcludedKeys(new Set());
    setPrintNotice(false);
    setLastAdvancedFrom(null);
    setBatchMode('separate');
  }, [receipts]);

  useEffect(() => {
    const handleAfterPrint = () => {
      document.body.classList.remove('printing-a7-ack');
      clearDynamicPrintPageStyle();
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('afterprint', handleAfterPrint);
      document.body.classList.remove('printing-a7-ack');
      clearDynamicPrintPageStyle();
    };
  }, []);

  const activeReceipts = useMemo(
    () =>
      receipts.filter((r, idx) => !excludedKeys.has(r.id || `${r.serialNumber}-${idx}`)),
    [receipts, excludedKeys]
  );

  const builtSlips = useMemo(
    () => buildSlipsFromReceipts(activeReceipts, batchMode),
    [activeReceipts, batchMode]
  );

  const [qrMap, setQrMap] = useState<Record<string, string>>({});

  const getQrKey = (ip: string, serialNumbers: string[]) =>
    `${publicBaseUrl}||${ip}||${encodeSerialsForQr(serialNumbers)}`;

  useEffect(() => {
    let cancelled = false;
    const uniqueTargets = Array.from(
      new Map(
        builtSlips.map((s) => {
          const k = `${publicBaseUrl}||${s.insuredNumber}||${encodeSerialsForQr(
            s.serialNumbers
          )}`;
          return [k, { ip: s.insuredNumber, serials: s.serialNumbers }];
        })
      ).entries()
    );
    if (uniqueTargets.length === 0) return;

    void Promise.all(
      uniqueTargets.map(async ([k, t]) => ({
        key: k,
        dataUrl: await generateQrDataUrl(t.ip, t.serials, publicBaseUrl),
      }))
    ).then((results) => {
      if (cancelled) return;
      setQrMap((prev) => {
        const next = { ...prev };
        for (const r of results) {
          if (r.dataUrl) next[r.key] = r.dataUrl;
        }
        return next;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [builtSlips, publicBaseUrl]);

  const getSlipQr = (slip: AckSlipEntry): string | null =>
    qrMap[getQrKey(slip.insuredNumber, slip.serialNumbers)] || null;

  const handleSavePublicQrUrl = () => {
    const normalized = normalizeBaseUrl(qrUrlDraft);
    if (!normalized) {
      setQrUrlError('Enter a valid web address (e.g. https://your-app.run.app).');
      return;
    }
    setQrUrlError(null);
    setPublicBaseUrl(normalized);
    setQrUrlDraft(normalized);
    setEditingQrUrl(false);
    try {
      window.localStorage.setItem(ACK_PUBLIC_URL_STORAGE_KEY, normalized);
    } catch {
      // Ignore storage errors
    }
  };

  const handleResetPublicQrUrl = () => {
    const def = getDefaultPublicBaseUrl();
    setQrUrlError(null);
    setPublicBaseUrl(def);
    setQrUrlDraft(def);
    setEditingQrUrl(false);
    try {
      window.localStorage.removeItem(ACK_PUBLIC_URL_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  };

  // Full Sheet mode repeats only if a single slip is passed; otherwise prints only the actual slips (no accidental duplicates!)
  const printableSlips = useMemo(() => {
    if (format === 'full_sheet' && builtSlips.length === 1) {
      return Array.from({ length: ROWS_PER_A4 }, (_, idx) => ({
        ...builtSlips[0],
        key: `${builtSlips[0].key}-rep-${idx}`,
      }));
    }
    return builtSlips;
  }, [builtSlips, format]);

  const effectiveStartRow = format === 'full_sheet' ? 1 : rowSlot;
  const pages = useMemo(
    () => paginateSlips(printableSlips, effectiveStartRow),
    [printableSlips, effectiveStartRow]
  );

  if (receipts.length === 0) return null;

  const totalAmount = activeReceipts.reduce((sum, r) => sum + r.claimedAmount, 0);
  const meta = FORMAT_LABELS[format];
  const lastPage = pages[pages.length - 1];
  const nextFreeRowAfterCurrent = lastPage
    ? lastPage.offsetRow + lastPage.items.length <= ROWS_PER_A4
      ? lastPage.offsetRow + lastPage.items.length
      : 1
    : rowSlot;

  const firstPageUsedRows = new Set<number>();
  if (pages[0]) {
    pages[0].items.forEach((_, idx) => {
      firstPageUsedRows.add(pages[0].offsetRow + idx);
    });
  }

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

  const advanceToNextFreeRow = () => {
    if (format === 'full_sheet') return;
    setLastAdvancedFrom(rowSlot);
    selectRowSlot(nextFreeRowAfterCurrent);
  };

  const toggleReceiptIncluded = (key: string) => {
    setExcludedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        // Keep at least 1 receipt included
        if (receipts.length - next.size <= 1) return prev;
        next.add(key);
      }
      return next;
    });
  };

  const handlePrint = async () => {
    if (printableSlips.length === 0) return;

    const ok = await confirmAction({
      tone: 'print',
      title: `Print ${printableSlips.length} Acknowledgement Slip${
        printableSlips.length === 1 ? '' : 's'
      }?`,
      message:
        pages.length > 1
          ? `Prints across ${pages.length} A4 pages starting on Row ${effectiveStartRow} with straight horizontal cut lines.`
          : format === 'full_sheet' && builtSlips.length === 1
            ? 'Prints 8 copies filling one A4 sheet with straight horizontal cut lines.'
            : `Prints on A4 Row${printableSlips.length > 1 ? 's' : ''} ${effectiveStartRow}${
                printableSlips.length > 1
                  ? `–${effectiveStartRow + printableSlips.length - 1}`
                  : ''
              } of ${ROWS_PER_A4}. Unused rows stay blank to reuse.`,
      details: [
        { label: 'Layout', value: meta.short },
        ...(receipts.length > 1
          ? [
              {
                label: 'Mode',
                value:
                  batchMode === 'combine_same_ip'
                    ? 'Combine Same IP'
                    : 'Separate Slip per Bill',
              },
            ]
          : []),
        { label: 'Bills', value: `${activeReceipts.length} selected` },
        { label: 'Total Slips', value: `${printableSlips.length}` },
        { label: 'Total Amount', value: `₹${formatRs(totalAmount)}` },
      ],
      confirmLabel: `${meta.printLabel} (${printableSlips.length})`,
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
      'a4',
      'portrait',
      `${PAGE_MARGIN_TOP_MM}mm ${PAGE_MARGIN_X_MM}mm ${PAGE_MARGIN_TOP_MM}mm ${PAGE_MARGIN_X_MM}mm`,
      7,
      'none',
      false
    );

    setPrintNotice(true);
    document.body.classList.add('printing-a7-ack');
    const firstReceipt = receipts[0];
    const ackLabel =
      receipts.length > 1
        ? `Acknowledgement-Slips-${receipts.length}-Bills`
        : `Acknowledgement-${firstReceipt?.serialNumber || 'Slip'}-${firstReceipt?.insuredNumber || ''}`;
    const restoreTitle = setTempPrintTitle(ackLabel);
    try {
      window.print();
    } catch {
      restoreTitle();
      document.body.classList.remove('printing-a7-ack');
      clearDynamicPrintPageStyle();
    }
  };

  const drawStraightSingleOnPdf = (
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    doc: any,
    y: number,
    slip: AckSlipEntry,
    logoDataUrl: string | null,
    pngCache: Map<string, { dataUrl: string; aspect: number }>,
    qrDataUrl: string | null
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

    // Crisp outer box
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.3);
    doc.rect(x, y, w, h);

    // Light dashed horizontal cut guides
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

    // Logo + Kannada office title (capped width so Serial/Date always have generous space)
    if (logoDataUrl) {
      doc.addImage(logoDataUrl, 'PNG', x + 3, y + 1.8, 6.0, 6.0);
    }
    const headerTxt = getLabel(`${KN_OFFICE_TITLE} · ${KN_OFFICE_DISP}`, 24, '#0f172a');
    if (headerTxt.dataUrl) {
      const th = 3.5;
      doc.addImage(
        headerTxt.dataUrl,
        'PNG',
        x + (logoDataUrl ? 10.2 : 3),
        y + 3.0,
        Math.min(86, th * headerTxt.aspect),
        th
      );
    }

    // Top-right Bill No & Date (plenty of room so long serial lists never touch date)
    const snoLabel = getLabel(KN_LABEL_BILL_NO, 21, '#475569');
    const dateLabel = getLabel(KN_LABEL_DATE, 21, '#475569');
    const snoX = x + 99;
    if (snoLabel.dataUrl) {
      doc.addImage(snoLabel.dataUrl, 'PNG', snoX, y + 3.1, Math.min(18, 3.0 * snoLabel.aspect), 3.0);
    }
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    const serialText =
      slip.billCount > 1
        ? `${slip.serialLabel} (${slip.billCount})`
        : slip.serialLabel;
    doc.text(serialText, snoX + 14.5, y + 5.7, { maxWidth: 42 });

    const dateLabelX = x + 159;
    if (dateLabel.dataUrl) {
      doc.addImage(dateLabel.dataUrl, 'PNG', dateLabelX, y + 3.1, Math.min(12, 3.0 * dateLabel.aspect), 3.0);
    }
    doc.setFontSize(7.0);
    doc.text(slip.receivedDate, x + w - 3, y + 5.7, { align: 'right' });

    // Main horizontal columns + scannable Status QR box
    const colNameX = x + 3;
    const colIpX = x + 63;
    const colAmtX = x + 103;
    const colSignX = x + 137;
    const colQrX = x + 168.5;

    doc.setDrawColor(226, 232, 240);
    doc.line(colIpX - 2.5, y + 10.6, colIpX - 2.5, y + 25.8);
    doc.line(colAmtX - 2.5, y + 10.6, colAmtX - 2.5, y + 25.8);
    doc.line(colSignX - 2.5, y + 10.6, colSignX - 2.5, y + 25.8);
    doc.line(colQrX - 2.0, y + 10.6, colQrX - 2.0, y + h - 2.0);

    const lblName = getLabel(KN_LABEL_IP_NAME, 22, '#475569');
    const lblIp = getLabel(KN_LABEL_IP_NUMBER, 22, '#475569');
    const lblAmt = getLabel(KN_LABEL_CLAIM_AMOUNT, 22, '#475569');
    const lblSign = getLabel(KN_LABEL_SIGN, 20, '#64748b');

    if (lblName.dataUrl) {
      doc.addImage(lblName.dataUrl, 'PNG', colNameX, y + 10.8, Math.min(54, 3.0 * lblName.aspect), 3.0);
    }
    const hasNonAsciiName = /[^\x20-\x7E]/.test(slip.insuredFullName);
    if (hasNonAsciiName) {
      const nameImg = renderKannadaTextPng(slip.insuredFullName, {
        fontPx: 29,
        weight: '700',
        color: '#0f172a',
        maxWidthPx: 560,
      });
      if (nameImg.dataUrl) {
        doc.addImage(nameImg.dataUrl, 'PNG', colNameX, y + 15.0, Math.min(56, 4.9 * nameImg.aspect), 4.9);
      }
    } else {
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.6);
      doc.text(slip.insuredFullName.toUpperCase(), colNameX, y + 19.2, { maxWidth: 56 });
    }
    if (slip.metaLine) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.8);
      doc.setTextColor(100, 116, 139);
      doc.text(slip.metaLine, colNameX, y + 24.4, { maxWidth: 56 });
      doc.setTextColor(15, 23, 42);
    }

    if (lblIp.dataUrl) {
      doc.addImage(lblIp.dataUrl, 'PNG', colIpX, y + 10.8, Math.min(34, 3.0 * lblIp.aspect), 3.0);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.6);
    doc.text(slip.insuredNumber, colIpX, y + 19.4, { maxWidth: 35 });

    if (lblAmt.dataUrl) {
      doc.addImage(lblAmt.dataUrl, 'PNG', colAmtX, y + 10.8, Math.min(30, 3.0 * lblAmt.aspect), 3.0);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(`Rs. ${formatRs(slip.amount)}`, colAmtX, y + 19.4);

    if (lblSign.dataUrl) {
      doc.addImage(lblSign.dataUrl, 'PNG', colSignX + 7, y + 10.8, Math.min(12, 2.8 * lblSign.aspect), 2.8);
    }
    doc.setDrawColor(148, 163, 184);
    if (typeof doc.setLineDashPattern === 'function') {
      doc.setLineDashPattern([0.8, 0.8], 0);
    }
    doc.line(colSignX, y + 24.4, colQrX - 3.5, y + 24.4);
    if (typeof doc.setLineDashPattern === 'function') {
      doc.setLineDashPattern([], 0);
    }

    // Compact bilingual QR scan instruction footer inside left 163mm
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.18);
    doc.line(colNameX, y + 26.4, colQrX - 3.0, y + 26.4);
    const qrHintImg = getLabel(
      'QR ಸ್ಥಿತಿ: ಕ್ಯಾಮೆರಾ / Google Lens ನಿಂದ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ → ಮೊಬೈಲ್ ಕೊನೆಯ 4 ಅಂಕಿ ನಮೂದಿಸಿ  |  Scan QR → Enter last 4 mobile digits',
      17,
      '#475569'
    );
    if (qrHintImg.dataUrl) {
      const hh = 2.9;
      doc.addImage(
        qrHintImg.dataUrl,
        'PNG',
        colNameX,
        y + 27.3,
        Math.min(colQrX - colNameX - 3.5, hh * qrHintImg.aspect),
        hh
      );
    }

    const pdfQr = qrDataUrl;
    if (pdfQr) {
      doc.addImage(pdfQr, 'PNG', colQrX + 0.5, y + 10.4, 17.5, 17.5);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(4.7);
    doc.setTextColor(51, 65, 85);
    doc.text(
      slip.billCount > 1 ? `Scan All (${slip.billCount})` : 'Scan QR · Last 4',
      colQrX + 9.25,
      y + 30.2,
      { align: 'center' }
    );
    doc.setTextColor(15, 23, 42);
  };

  const drawDoubleCopyOnPdf = (
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    doc: any,
    y: number,
    slip: AckSlipEntry,
    logoDataUrl: string | null,
    pngCache: Map<string, { dataUrl: string; aspect: number }>,
    qrDataUrl: string | null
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
    doc.line(
      x + halfW,
      y > PAGE_MARGIN_TOP_MM + 1 ? y - 1.0 : y,
      x + halfW,
      y + h + 1.0
    );
    if (typeof doc.setLineDashPattern === 'function') {
      doc.setLineDashPattern([], 0);
    }

    const drawHalf = (hx: number, copyText: string, isIpCopy: boolean) => {
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.2);
      doc.line(hx + 2.5, y + 7.5, hx + halfW - 2.5, y + 7.5);

      if (logoDataUrl) {
        doc.addImage(logoDataUrl, 'PNG', hx + 2.5, y + 1.4, 4.8, 4.8);
      }
      const dispImg = getLabel(KN_OFFICE_DISP, 22, '#0f172a');
      if (dispImg.dataUrl) {
        doc.addImage(
          dispImg.dataUrl,
          'PNG',
          hx + (logoDataUrl ? 8.2 : 2.5),
          y + 2.2,
          Math.min(54, 2.9 * dispImg.aspect),
          2.9
        );
      }
      const copyImg = getLabel(copyText, 20, '#334155');
      if (copyImg.dataUrl) {
        const cw = Math.min(24, 2.8 * copyImg.aspect);
        doc.addImage(copyImg.dataUrl, 'PNG', hx + halfW - cw - 2.5, y + 2.3, cw, 2.8);
      }

      // Kannada Receipt No label (matches screen!) + date
      const snoLbl = getLabel(KN_LABEL_BILL_NO, 19, '#475569');
      if (snoLbl.dataUrl) {
        doc.addImage(snoLbl.dataUrl, 'PNG', hx + 2.5, y + 8.8, Math.min(16, 2.5 * snoLbl.aspect), 2.5);
      }
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.1);
      const snoStr =
        slip.billCount > 1
          ? `${slip.serialLabel} (${slip.billCount})`
          : slip.serialLabel;
      doc.text(snoStr, hx + 16.5, y + 10.9, { maxWidth: 50 });
      doc.text(slip.receivedDate, hx + halfW - 2.5, y + 10.9, { align: 'right' });

      const lblName = getLabel(KN_LABEL_IP_NAME, 19, '#64748b');
      const lblIp = getLabel(KN_LABEL_IP_NUMBER, 19, '#64748b');
      const lblAmt = getLabel(KN_LABEL_CLAIM_AMOUNT, 19, '#64748b');

      // Fixed non-overlapping columns inside 74mm data area + 15mm QR box on right
      if (lblName.dataUrl) {
        doc.addImage(lblName.dataUrl, 'PNG', hx + 2.5, y + 13.0, Math.min(28, 2.4 * lblName.aspect), 2.4);
      }
      const hasNonAsciiName = /[^\x20-\x7E]/.test(slip.insuredFullName);
      if (hasNonAsciiName) {
        const nameImg = renderKannadaTextPng(slip.insuredFullName, {
          fontPx: 24,
          weight: '700',
          color: '#0f172a',
          maxWidthPx: 290,
        });
        if (nameImg.dataUrl) {
          doc.addImage(nameImg.dataUrl, 'PNG', hx + 2.5, y + 16.0, Math.min(28, 3.8 * nameImg.aspect), 3.8);
        }
      } else {
        doc.setFontSize(6.5);
        doc.text(slip.insuredFullName.toUpperCase(), hx + 2.5, y + 19.3, { maxWidth: 28 });
      }

      if (lblIp.dataUrl) {
        doc.addImage(lblIp.dataUrl, 'PNG', hx + 33, y + 13.0, Math.min(21, 2.4 * lblIp.aspect), 2.4);
      }
      doc.setFontSize(6.5);
      doc.text(slip.insuredNumber, hx + 33, y + 19.3, { maxWidth: 22 });

      if (lblAmt.dataUrl) {
        doc.addImage(lblAmt.dataUrl, 'PNG', hx + 57, y + 13.0, Math.min(16, 2.4 * lblAmt.aspect), 2.4);
      }
      doc.setFontSize(7.2);
      doc.text(`Rs. ${formatRs(slip.amount)}`, hx + 74, y + 19.3, { align: 'right' });

      // Meta line + signature line inside left 74mm data area
      const metaY = isIpCopy ? y + 24.4 : y + 28.0;
      const signY = isIpCopy ? y + 24.8 : y + 28.4;
      if (slip.metaLine) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(5.2);
        doc.setTextColor(100, 116, 139);
        doc.text(slip.metaLine, hx + 2.5, metaY, { maxWidth: 38 });
        doc.setTextColor(15, 23, 42);
      }
      const signImg = getLabel(KN_LABEL_SIGN, 18, '#64748b');
      if (signImg.dataUrl) {
        doc.addImage(signImg.dataUrl, 'PNG', hx + 44, signY - 2.3, Math.min(9, 2.2 * signImg.aspect), 2.2);
      }
      doc.setDrawColor(148, 163, 184);
      doc.line(hx + 52, signY, hx + 74, signY);

      // Compact QR instruction footer on IP Copy half only
      if (isIpCopy) {
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.16);
        doc.line(hx + 2.5, y + 26.5, hx + 74, y + 26.5);
        const halfHintImg = getLabel(
          'ಸ್ಕ್ಯಾನ್ → ಮೊಬೈಲ್ ಕೊನೆಯ 4 ಅಂಕಿ | Scan QR → Last 4 digits',
          15,
          '#475569'
        );
        if (halfHintImg.dataUrl) {
          const hh = 2.6;
          doc.addImage(
            halfHintImg.dataUrl,
            'PNG',
            hx + 2.5,
            y + 27.5,
            Math.min(71.5, hh * halfHintImg.aspect),
            hh
          );
        }
      }

      // Scannable Status QR box on far right of each half
      if (qrDataUrl) {
        doc.addImage(qrDataUrl, 'PNG', hx + 76.5, y + 13.0, 15.0, 15.0);
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(4.2);
      doc.setTextColor(51, 65, 85);
      doc.text(
        slip.billCount > 1 ? `All (${slip.billCount})` : 'Scan · Last 4',
        hx + 84.0,
        y + 30.1,
        { align: 'center' }
      );
      doc.setTextColor(15, 23, 42);
    };

    drawHalf(x, KN_COPY_IP, true);
    drawHalf(x + halfW, KN_COPY_OFFICE, false);
  };

  const handleDownloadPdf = async () => {
    if (printableSlips.length === 0) return;

    const ok = await confirmAction({
      tone: 'export',
      title: `Download PDF (${printableSlips.length} Slip${
        printableSlips.length === 1 ? '' : 's'
      })?`,
      message:
        pages.length > 1
          ? `Exports ${pages.length} A4 pages starting on Row ${effectiveStartRow}.`
          : `Exports onto A4 Row${printableSlips.length > 1 ? 's' : ''} ${effectiveStartRow}${
              printableSlips.length > 1
                ? `–${effectiveStartRow + printableSlips.length - 1}`
                : ''
            } of ${ROWS_PER_A4}.`,
      details: [
        { label: 'Layout', value: meta.short },
        { label: 'Total Slips', value: `${printableSlips.length}` },
        { label: 'Total Amount', value: `₹${formatRs(totalAmount)}` },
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
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

      const pdfQrCache = new Map<string, string | null>();
      for (const slip of printableSlips) {
        const k = getQrKey(slip.insuredNumber, slip.serialNumbers);
        if (!pdfQrCache.has(k)) {
          pdfQrCache.set(
            k,
            qrMap[k] ||
              (await generateQrDataUrl(
                slip.insuredNumber,
                slip.serialNumbers,
                publicBaseUrl
              ))
          );
        }
      }

      pages.forEach((page, pIdx) => {
        if (pIdx > 0) doc.addPage('a4', 'portrait');
        page.items.forEach((slip, itemIdx) => {
          const rowIndex = page.offsetRow - 1 + itemIdx;
          const y = PAGE_MARGIN_TOP_MM + rowIndex * (STRIP_HEIGHT_MM + STRIP_GAP_MM);
          const qrDataUrl =
            pdfQrCache.get(getQrKey(slip.insuredNumber, slip.serialNumbers)) || null;
          if (format === 'double_copy') {
            drawDoubleCopyOnPdf(doc, y, slip, logoDataUrl, pngCache, qrDataUrl);
          } else {
            drawStraightSingleOnPdf(doc, y, slip, logoDataUrl, pngCache, qrDataUrl);
          }
        });
      });

      const firstSlug = (printableSlips[0]?.serialLabel || 'receipt')
        .replace(/[^a-zA-Z0-9_-]+/g, '-')
        .slice(0, 28);
      const fileLabel =
        printableSlips.length > 1
          ? `esi-ack-${printableSlips.length}slips-${firstSlug}.pdf`
          : `esi-ack-row${effectiveStartRow}-${firstSlug}.pdf`;
      doc.save(fileLabel);

      // Mark bills as printed and advance reuse row only on guaranteed PDF save
      if (onSlipsOutput) {
        onSlipsOutput(
          activeReceipts.map((r) => r.id).filter((id): id is string => Boolean(id))
        );
      }
      if (format !== 'full_sheet') {
        advanceToNextFreeRow();
      }
    } finally {
      setDownloadingPdf(false);
    }
  };

  // Multi-page isolated print portal
  const printContent = (
    <div>
      {pages.map((page, pIdx) => {
        const topOffsetMm = (page.offsetRow - 1) * (STRIP_HEIGHT_MM + STRIP_GAP_MM);
        return (
          <div
            key={`ack-page-${page.pageIndex}`}
            style={{
              paddingTop: `${topOffsetMm}mm`,
              pageBreakAfter: pIdx < pages.length - 1 ? 'always' : 'auto',
              breakAfter: pIdx < pages.length - 1 ? 'page' : 'auto',
            }}
          >
            <div className="flex flex-col" style={{ gap: `${STRIP_GAP_MM}mm` }}>
              {page.items.map((slip, idx) =>
                format === 'double_copy' ? (
                  <DoubleCopyStrip
                    key={slip.key}
                    slip={slip}
                    qrUrl={getSlipQr(slip)}
                    showTopCut={page.offsetRow > 1 || idx > 0}
                  />
                ) : (
                  <SingleStraightStrip
                    key={slip.key}
                    slip={slip}
                    qrUrl={getSlipQr(slip)}
                    showTopCut={page.offsetRow > 1 || idx > 0}
                  />
                )
              )}
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <>
      <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
        <div className="bg-white border border-slate-200 rounded-xl max-w-3xl w-full overflow-hidden shadow-xl my-auto">
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900">
                Acknowledgement Slip{printableSlips.length > 1 ? 's' : ''} (Straight-Cut A4)
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {activeReceipts.length} bill{activeReceipts.length === 1 ? '' : 's'} →{' '}
                <strong className="text-slate-700">
                  {printableSlips.length} slip{printableSlips.length === 1 ? '' : 's'}
                </strong>
                {pages.length > 1 ? ` across ${pages.length} A4 pages` : ''} · ₹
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

          {/* Layout + Smart Mode Controls */}
          <div className="px-4 sm:px-5 py-3 bg-slate-50 border-b border-slate-200 space-y-2.5">
            {/* Layout Switcher */}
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

            {/* 2 Smart Modes when Multiple Bills Are Selected */}
            {receipts.length > 1 && (
              <div className="p-2 bg-white border border-slate-200 rounded-lg space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setBatchMode('separate')}
                    className={`px-2.5 py-2 rounded-md border text-left transition-colors flex items-start gap-2 ${
                      batchMode === 'separate'
                        ? 'bg-teal-50 border-teal-600 text-teal-950'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <SplitSquareVertical className="w-4 h-4 shrink-0 mt-0.5 text-teal-700" />
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold leading-tight">
                        Separate Slip per Bill
                      </p>
                      <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                        Each ticked bill gets its own row with IP name, No., date &amp; amount.
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={!ipStats.hasSameIp}
                    onClick={() => setBatchMode('combine_same_ip')}
                    className={`px-2.5 py-2 rounded-md border text-left transition-colors flex items-start gap-2 disabled:opacity-50 disabled:cursor-not-allowed ${
                      batchMode === 'combine_same_ip'
                        ? 'bg-teal-50 border-teal-600 text-teal-950'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Layers className="w-4 h-4 shrink-0 mt-0.5 text-teal-700" />
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold leading-tight">
                        Combine Same IP into 1 Slip
                      </p>
                      <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                        {ipStats.hasSameIp
                          ? `Merges matching IP bills (${ipStats.duplicateGroups} group${
                              ipStats.duplicateGroups === 1 ? '' : 's'
                            }) with total & bill numbers.`
                          : 'Select 2+ bills from the same IP number to combine.'}
                      </p>
                    </div>
                  </button>
                </div>

                {/* Quick toggle chips to include/exclude individual bills */}
                <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-slate-100">
                  <span className="text-[11px] font-semibold text-slate-500 mr-1">
                    Included:
                  </span>
                  {receipts.map((r, idx) => {
                    const rKey = r.id || `${r.serialNumber}-${idx}`;
                    const included = !excludedKeys.has(rKey);
                    return (
                      <button
                        key={rKey}
                        type="button"
                        onClick={() => toggleReceiptIncluded(rKey)}
                        className={`px-2 py-0.5 text-[11px] font-mono rounded-full border inline-flex items-center gap-1 transition-colors ${
                          included
                            ? 'bg-teal-50 border-teal-300 text-teal-900'
                            : 'bg-slate-100 border-slate-200 text-slate-400 line-through'
                        }`}
                      >
                        {included && <Check className="w-2.5 h-2.5" />}
                        <span>
                          {r.serialNumber} · ₹{formatRs(r.claimedAmount)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* A4 Sheet Reuse Starting Row Selector (1–8) */}
            {format !== 'full_sheet' && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-600">
                  {printableSlips.length > 1
                    ? 'Starting A4 Row (auto-fills downward):'
                    : 'A4 Reuse Row (feed same sheet 8 times):'}
                </span>
                <div className="flex items-center gap-1 flex-wrap">
                  {Array.from({ length: ROWS_PER_A4 }, (_, i) => i + 1).map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => selectRowSlot(num)}
                      aria-label={`Start on row ${num}`}
                      className={`w-7 h-7 text-xs font-mono font-semibold rounded-md border transition-colors ${
                        rowSlot === num
                          ? 'bg-teal-700 text-white border-teal-700'
                          : firstPageUsedRows.has(num)
                            ? 'bg-teal-50 text-teal-800 border-teal-300'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {num}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Public QR Status Link (uses Shared/Published URL, never private ais-dev URL) */}
            <div className="px-2.5 py-2 bg-teal-50/70 border border-teal-200 rounded-lg space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="text-teal-950 font-medium min-w-0 truncate">
                  QR Link:{' '}
                  <span className="font-mono font-semibold text-teal-900">
                    {publicBaseUrl}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setQrUrlDraft(publicBaseUrl);
                    setQrUrlError(null);
                    setEditingQrUrl((prev) => !prev);
                  }}
                  className="px-2 py-0.5 text-[11px] font-semibold text-teal-800 bg-white border border-teal-300 rounded hover:bg-teal-100 shrink-0"
                >
                  {editingQrUrl ? 'Cancel' : 'Change URL'}
                </button>
              </div>
              {editingQrUrl && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    type="url"
                    value={qrUrlDraft}
                    onChange={(e) => setQrUrlDraft(e.target.value)}
                    placeholder="https://your-published-app.run.app"
                    className="flex-1 min-w-[200px] px-2 py-1 text-[11px] font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                  />
                  <button
                    type="button"
                    onClick={handleSavePublicQrUrl}
                    className="px-2.5 py-1 text-[11px] font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={handleResetPublicQrUrl}
                    className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                  >
                    Reset
                  </button>
                </div>
              )}
              {qrUrlError && (
                <p className="text-[11px] text-red-700">{qrUrlError}</p>
              )}
              {isUnpublishedPreviewHost(publicBaseUrl) && (
                <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded px-2 py-1 leading-snug">
                  This preview address is <strong>not public yet</strong> (shows &ldquo;no access&rdquo; or 404 on phones). Click <strong>Publish</strong> in AI Studio, then paste your live <span className="font-mono">https://...</span> URL using <strong>Change URL</strong> above.
                </p>
              )}
            </div>

            {lastAdvancedFrom !== null && format !== 'full_sheet' && (
              <p className="text-[11px] text-emerald-700 font-medium">
                PDF saved from Row {lastAdvancedFrom}. Next free slot is set to Row{' '}
                {rowSlot}.
              </p>
            )}

            {printNotice && (
              <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-900">
                <div className="flex items-start gap-1.5 min-w-0 flex-1">
                  <AlertCircle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    If the print window didn&apos;t open inside this preview or mobile
                    browser, click <strong>Download PDF</strong>. When finished printing,
                    you can advance the saved row slot.
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (onSlipsOutput) {
                        onSlipsOutput(
                          activeReceipts
                            .map((r) => r.id)
                            .filter((id): id is string => Boolean(id))
                        );
                      }
                      if (format !== 'full_sheet') {
                        advanceToNextFreeRow();
                      }
                      setPrintNotice(false);
                    }}
                    className="px-2 py-1 text-[11px] font-semibold text-amber-950 bg-white border border-amber-300 rounded hover:bg-amber-100"
                  >
                    {format !== 'full_sheet'
                      ? `Mark Printed & Move to Row ${nextFreeRowAfterCurrent}`
                      : 'Mark Printed'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadPdf()}
                    className="px-2 py-1 text-[11px] font-semibold text-white bg-amber-700 rounded hover:bg-amber-800"
                  >
                    Download PDF
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Crisp Live Preview */}
          <div className="p-4 bg-slate-100 flex flex-col items-center gap-3 overflow-x-auto max-h-[50vh]">
            <div className="space-y-1.5">
              {printableSlips.slice(0, 4).map((slip, idx) => (
                <div key={`prev-${slip.key}`} className="shadow-sm bg-white p-1 rounded">
                  {format === 'double_copy' ? (
                    <DoubleCopyStrip
                      slip={slip}
                      qrUrl={getSlipQr(slip)}
                      showTopCut={effectiveStartRow > 1 || idx > 0}
                    />
                  ) : (
                    <SingleStraightStrip
                      slip={slip}
                      qrUrl={getSlipQr(slip)}
                      showTopCut={effectiveStartRow > 1 || idx > 0}
                    />
                  )}
                </div>
              ))}
              {printableSlips.length > 4 && (
                <p className="text-[11px] font-medium text-slate-600 text-center pt-1">
                  + {printableSlips.length - 4} more slip
                  {printableSlips.length - 4 === 1 ? '' : 's'} included in print &amp; PDF
                </p>
              )}
            </div>

            {/* Mini A4 Page Position Map */}
            <div className="w-full max-w-[175px] bg-white border border-slate-300 rounded-sm p-1.5 shadow-2xs space-y-[3px]">
              {Array.from({ length: ROWS_PER_A4 }, (_, idx) => {
                const num = idx + 1;
                const isTarget = firstPageUsedRows.has(num);
                const page1Slip =
                  isTarget && pages[0]
                    ? pages[0].items[num - pages[0].offsetRow]
                    : null;
                return (
                  <button
                    key={num}
                    type="button"
                    disabled={format === 'full_sheet'}
                    onClick={() => selectRowSlot(num)}
                    className={`w-full h-3.5 rounded-[2px] border border-dashed text-[7.5px] font-mono leading-none flex items-center justify-center px-1 truncate transition-colors ${
                      isTarget
                        ? 'bg-teal-100 border-teal-600 text-teal-900 font-bold'
                        : 'bg-slate-50 border-slate-200 text-slate-400 hover:bg-slate-100'
                    }`}
                  >
                    {page1Slip
                      ? `R${num}: ${page1Slip.serialLabel}`
                      : `R${num} (blank)`}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-500 text-center">
              {pages.length > 1
                ? `Page 1 shown above — continues cleanly onto ${pages.length} A4 pages.`
                : format === 'full_sheet' && builtSlips.length > 1
                  ? `Prints only your ${builtSlips.length} selected slip${
                      builtSlips.length === 1 ? '' : 's'
                    } — unused rows stay blank to reuse.`
                  : format === 'full_sheet'
                    ? 'Prints 8 copies filling one A4 sheet with straight dashed cut lines.'
                    : `Straight horizontal cut line${
                        printableSlips.length > 1 ? 's' : ''
                      } — remaining A4 sheet stays clean to reuse.`}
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
              disabled={downloadingPdf || printableSlips.length === 0}
              onClick={() => void handleDownloadPdf()}
              className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {downloadingPdf
                  ? 'Saving...'
                  : `Download PDF (${printableSlips.length})`}
              </span>
            </button>
            <button
              type="button"
              disabled={printableSlips.length === 0}
              onClick={() => void handlePrint()}
              className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>
                {meta.printLabel} ({printableSlips.length})
              </span>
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

interface QrLinkSettingsModalProps {
  actor?: StaffPublic;
  onClose: () => void;
}

export const QrLinkSettingsModal: React.FC<QrLinkSettingsModalProps> = ({
  actor,
  onClose,
}) => {
  const isAdmin = Boolean(actor && hasAdminAccess(actor));
  const [currentUrl, setCurrentUrl] = useState<string>(loadSavedPublicBaseUrl);
  const [draft, setDraft] = useState<string>(loadSavedPublicBaseUrl);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedScope, setSavedScope] = useState<'office' | 'browser' | null>(null);

  useEffect(() => {
    let active = true;
    void fetchPublicStatusSettings()
      .then((settings) => {
        if (!active || !settings.publicQrBaseUrl) return;
        const normalized = normalizeBaseUrl(settings.publicQrBaseUrl);
        if (!normalized) return;
        setCurrentUrl(normalized);
        setDraft(normalized);
        try {
          window.localStorage.setItem(ACK_PUBLIC_URL_STORAGE_KEY, normalized);
        } catch {
          // Ignore storage errors
        }
      })
      .catch(() => {
        // Keep local value
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeBaseUrl(draft);
    if (!normalized) {
      setError('Enter a valid web address (e.g. https://status.your-office.in).');
      setSavedScope(null);
      return;
    }
    setError(null);
    setSaving(true);
    try {
      try {
        window.localStorage.setItem(ACK_PUBLIC_URL_STORAGE_KEY, normalized);
      } catch {
        // Ignore storage errors
      }
      if (isAdmin && actor) {
        await setPublicQrBaseUrl(normalized, {
          uid: actor.uid,
          username: actor.username,
        });
        setSavedScope('office');
      } else {
        setSavedScope('browser');
      }
      setCurrentUrl(normalized);
      setDraft(normalized);
    } catch {
      setError('Unable to save QR link centrally. Please try again.');
      setSavedScope(null);
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    const def = getDefaultPublicBaseUrl();
    setError(null);
    setSaving(true);
    try {
      try {
        window.localStorage.removeItem(ACK_PUBLIC_URL_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
      if (isAdmin && actor) {
        await setPublicQrBaseUrl('', {
          uid: actor.uid,
          username: actor.username,
        });
        setSavedScope('office');
      } else {
        setSavedScope('browser');
      }
      setCurrentUrl(def);
      setDraft(def);
    } catch {
      setError('Unable to reset the office QR link right now.');
      setSavedScope(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full max-h-[92vh] overflow-y-auto my-auto shadow-xl">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Public QR Link Settings
            </h2>
            <p className="text-xs text-slate-500">
              {isAdmin
                ? 'Set a separate public web URL once — applies automatically to all office computers.'
                : 'View or override the public web address used inside Acknowledgement QR codes.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close QR link settings"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSave(e)} className="p-5 space-y-3.5">
          <div>
            <label
              htmlFor="qr-public-base-url"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Separate Public Status Web Address (URL)
            </label>
            <input
              id="qr-public-base-url"
              type="url"
              required
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                setSavedScope(null);
              }}
              placeholder="https://status.your-office.in"
              className="w-full h-10 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
            <p className="mt-1.5 text-[11px] text-slate-500 leading-relaxed">
              Current active QR link:{' '}
              <strong className="font-mono text-slate-800 break-all">
                {currentUrl}
              </strong>
            </p>
            {isUnpublishedPreviewHost(currentUrl) && (
              <div className="mt-2 p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900 leading-relaxed">
                <strong>Important:</strong> The preview address above (
                <span className="font-mono">ais-pre-...</span> /{' '}
                <span className="font-mono">ais-dev-...</span>) is not publicly
                reachable on phones yet and will show <strong>404</strong> or{' '}
                <strong>no access</strong>. Publish your app (or host a separate
                status page), paste its live <span className="font-mono">https://...</span>{' '}
                URL above, and click <strong>Save QR Link</strong>.
              </div>
            )}
          </div>

          <div className="p-3 bg-teal-50/70 border border-teal-200 rounded-lg text-[11px] text-teal-950 space-y-2">
            <p className="font-bold">
              Standalone Public-Only Status Site (Zero Staff Code)
            </p>
            <p className="text-teal-900 leading-relaxed">
              Download these 2 files and upload them to free hosting (Firebase
              Hosting, Netlify Drop, or Cloudflare Pages). Paste that new{' '}
              <span className="font-mono">https://...</span> URL above and click{' '}
              <strong>Save for All Computers</strong>.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href="/status-portal/index.html"
                download="index.html"
                className="px-2.5 py-1.5 rounded-md bg-teal-700 text-white font-semibold hover:bg-teal-800 inline-flex items-center gap-1"
              >
                <Download className="w-3 h-3" />
                <span>Download index.html</span>
              </a>
              <a
                href="/status-portal/esis-logo.png"
                download="esis-logo.png"
                className="px-2.5 py-1.5 rounded-md bg-white border border-teal-300 text-teal-900 font-semibold hover:bg-teal-50 inline-flex items-center gap-1"
              >
                <Download className="w-3 h-3" />
                <span>Download esis-logo.png</span>
              </a>
              <a
                href="/status-portal/index.html"
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1.5 rounded-md bg-white border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50"
              >
                Preview Page
              </a>
            </div>
          </div>

          {error && (
            <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
              {error}
            </div>
          )}

          {savedScope && (
            <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs font-medium text-emerald-800 flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>
                {savedScope === 'office'
                  ? 'Saved centrally! Every staff computer in the office will now print this QR link.'
                  : 'Saved on this browser! Only an Administrator can change the shared link for all office computers.'}
              </span>
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleReset()}
              className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60"
            >
              Reset to Default
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60"
              >
                {saving
                  ? 'Saving...'
                  : isAdmin
                    ? 'Save for All Computers'
                    : 'Save QR Link'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
