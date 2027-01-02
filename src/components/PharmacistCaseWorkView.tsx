import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Eye,
  FilePlus2,
  FileText,
  Keyboard,
  LayoutGrid,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Send,
  Table2,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { useConfirm } from '../contexts/ConfirmContext';
import { useNudi } from '../contexts/NudiContext';
import { getCatalogOverride } from '../utils/languageCatalog';
import { useLiveCalendar } from '../hooks/useLiveCalendar';
import { formatFriendlyError } from '../lib/firebase';
import {
  forwardClaimsToPayment,
  raiseBillObjections,
  sendClaimsToVerify,
} from '../services/claimsService';
import {
  computeNextDcBillNumber,
  deleteDcBill,
  fetchDcBills,
  parseDcRows,
  parseIncludedClaimIds,
  saveDcBill,
} from '../services/dcBillService';
import {
  BILL_TYPE_OPTIONS,
  DcBillExtraLine,
  DcBillRecord,
  DcBillRowState,
  formatIsoTimestampDdMmYyyy,
  formatRs,
  formatSlashDate,
  getDcFinancialYearShort,
  IpBankAccount,
  isReviewerRole,
  OFFICE_INFO,
  ReimbursementClaim,
  StaffPublic,
  STATUS_LABELS,
  toSlashDate,
} from '../types/claims';
import { KANNADA_OFFICE_INFO } from '../utils/nudiKannada';
import {
  buildDcBillExtraLookup,
  buildSpectaclesRegister,
  getAutoSpectaclesObjectionForClaims,
  SpectaclesRegisterRow,
} from '../utils/spectaclesEligibility';
import {
  computeHospitalDays,
  formatIsoDdMmYyyy,
  isAbove10kClaim,
  isMsSanctionApprovedForPayment,
  parseMsSanction,
} from '../utils/msSanction';
import { BillObjectionModal } from './BillObjectionModal';
import { MsSanctionModal } from './MsSanctionModal';
import { PaperSizeOption } from '../services/reportExportService';
import {
  buildPrintPageStyle,
  DUPLEX_EDGE_OPTIONS,
  DuplexEdgeOption,
  getDuplexEdgeLabel,
  PAPER_SIZE_OPTIONS,
} from '../utils/printLayout';
import { NudiInput, NudiTextarea } from './NudiInput';
import {
  isValidAccountNumber,
  isValidIfsc,
} from '../utils/ledgerStore';
import {
  DcSlabMode,
  PharmacyOfficerDashboard,
} from './PharmacyOfficerDashboard';

interface PharmacistCaseWorkViewProps {
  claims: ReimbursementClaim[];
  bankMap: Record<string, IpBankAccount>;
  loading: boolean;
  actor: StaffPublic;
  onSelectClaim: (claimId: string) => void;
  onNewBill: () => void;
  onCaseMutated: () => void;
  focusClaim?: ReimbursementClaim;
  onCloseFocus?: () => void;
  initialSavedBills?: DcBillRecord[];
  reservedBillNumbers?: string[];
  initialDcBill?: DcBillRecord | null;
  initialDcBillId?: string | null;
  onInitialDcBillLoaded?: () => void;
}

const DRAFT_STORAGE_KEY = 'esi_dc_bill_draft_v1';

interface LocalDraft {
  activeDcBillId: string | null;
  dcBillNumber: string;
  dcBillSeq: number;
  financialYearShort: string;
  billDate: string;
  rows: Record<string, DcBillRowState>;
  excludedClaimIds: string[];
  queuedNextDcClaimIds?: string[];
  certifications: string;
}

const RELATION_KN_MAP: Record<string, string> = {
  Self: 'ಸ್ವತಃ',
  Spouse: 'ಪತಿ / ಪತ್ನಿ',
  Son: 'ಮಗ',
  Daughter: 'ಮಗಳು',
  Father: 'ತಂದೆ',
  Mother: 'ತಾಯಿ',
  Family: 'ಕುಟುಂಬ',
};

const BILL_TYPE_KN_MAP: Record<string, string> = {
  Medicine: 'ಔಷಧಿ',
  Lab: 'ಪ್ರಯೋಗಾಲಯ',
  Spectacles: 'ಕನ್ನಡಕ',
  'Super Speciality Bill': 'ಸೂಪರ್ ಸ್ಪೆಷಾಲಿಟಿ ಬಿಲ್',
  'Grievance Cell Bill': 'ಕುಂದುಕೊರತೆ ಘಟಕ ಬಿಲ್',
};

function parseNumeric(raw?: string): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/,/g, '').trim();
  if (!cleaned) return null;
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function hasKannadaChars(text?: string): boolean {
  return Boolean(text && /[\u0C80-\u0CFF]/.test(text));
}

const DC_DEFAULT_CERTIFICATIONS = [
  '1. ಈ ವಿವರಣಾ ಪಟ್ಟಿಯಲ್ಲಿರುವ ವಿಮಾದಾರರು ಚಾಲ್ತಿಯಲ್ಲಿರುವ ವಿಮಾದಾರರಾಗಿರುತ್ತಾರೆಂದು ದೃಢೀಕರಿಸಿದೆ.',
  '2. ವಿಮಾದಾರರು ಹಾಗೂ ಕುಟುಂಬ ವರ್ಗದವರು ತಜ್ಞ ವೈದ್ಯರಿಂದ ಹೆಚ್ಚಿನ ಚಿಕಿತ್ಸೆ ಪಡೆಯಲು ಸಂಬಂಧಪಟ್ಟ ಚಿಕಿತ್ಸಾಲಯದ ವೈದ್ಯರಿಂದ ಉಲ್ಲೇಖ ಪತ್ರವನ್ನು ಪಡೆದಿರುತ್ತಾರೆಂದು ದೃಢೀಕರಿಸಿದೆ.',
  '3. ಈ ಬಿಲ್ಲಿನ ಹಣವನ್ನು ಹಿಂದಿನ ಯಾವ ಬಿಲ್ಲಿನಲ್ಲೂ ಡ್ರಾ ಮಾಡಿರುವುದಿಲ್ಲ ಎಂದು ದೃಢೀಕರಿಸಿದೆ.',
] as const;

function numberToIndianWords(num: number): string {
  const n = Math.floor(Math.max(0, num));
  if (n === 0) return 'Zero';
  const ones = [
    '',
    'One',
    'Two',
    'Three',
    'Four',
    'Five',
    'Six',
    'Seven',
    'Eight',
    'Nine',
    'Ten',
    'Eleven',
    'Twelve',
    'Thirteen',
    'Fourteen',
    'Fifteen',
    'Sixteen',
    'Seventeen',
    'Eighteen',
    'Nineteen',
  ];
  const tens = [
    '',
    '',
    'Twenty',
    'Thirty',
    'Forty',
    'Fifty',
    'Sixty',
    'Seventy',
    'Eighty',
    'Ninety',
  ];
  const underHundred = (val: number): string => {
    if (val < 20) return ones[val];
    return `${tens[Math.floor(val / 10)]}${val % 10 ? ' ' + ones[val % 10] : ''}`;
  };
  const underThousand = (val: number): string => {
    const h = Math.floor(val / 100);
    const r = val % 100;
    return `${h ? ones[h] + ' Hundred' : ''}${h && r ? ' ' : ''}${r ? underHundred(r) : ''}`;
  };

  const parts: string[] = [];
  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const rest = n % 1000;

  if (crore) parts.push(`${underThousand(crore)} Crore`);
  if (lakh) parts.push(`${underHundred(lakh)} Lakh`);
  if (thousand) parts.push(`${underHundred(thousand)} Thousand`);
  if (rest) parts.push(underThousand(rest));
  return parts.join(' ').trim();
}

function formatRupeesInWords(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '';
  const rounded = Math.round(amount * 100) / 100;
  const rupees = Math.floor(rounded);
  const paise = Math.round((rounded - rupees) * 100);
  const rupeePart = `${numberToIndianWords(rupees)} Rupees`;
  if (paise > 0) {
    return `${rupeePart} and ${numberToIndianWords(paise)} Paise Only`;
  }
  return `${rupeePart} Only`;
}

function numberToKannadaWords(num: number): string {
  const n = Math.floor(Math.max(0, num));
  if (n === 0) return 'ಸೊನ್ನೆ';

  const ones = [
    '',
    'ಒಂದು',
    'ಎರಡು',
    'ಮೂರು',
    'ನಾಲ್ಕು',
    'ಐದು',
    'ಆರು',
    'ಏಳು',
    'ಎಂಟು',
    'ಒಂಬತ್ತು',
    'ಹತ್ತು',
    'ಹನ್ನೊಂದು',
    'ಹನ್ನೆರಡು',
    'ಹದಿಮೂರು',
    'ಹದಿನಾಲ್ಕು',
    'ಹದಿನೈದು',
    'ಹದಿನಾರು',
    'ಹದಿನೇಳು',
    'ಹದಿನೆಂಟು',
    'ಹತ್ತೊಂಬತ್ತು',
  ];
  const tensExact = [
    '',
    '',
    'ಇಪ್ಪತ್ತು',
    'ಮೂವತ್ತು',
    'ನಲವತ್ತು',
    'ಐವತ್ತು',
    'ಅರವತ್ತು',
    'ಎಪ್ಪತ್ತು',
    'ಎಂಬತ್ತು',
    'ತೊಂಬತ್ತು',
  ];
  const tensStem = [
    '',
    '',
    'ಇಪ್ಪತ್ತ',
    'ಮೂವತ್ತ',
    'ನಲವತ್ತ',
    'ಐವತ್ತ',
    'ಅರವತ್ತ',
    'ಎಪ್ಪತ್ತ',
    'ಎಂಬತ್ತ',
    'ತೊಂಬತ್ತ',
  ];
  // Vowel-merged endings for 1..9 after tensStem (standard Kannada orthography)
  const unitJoin = [
    '',
    'ಒಂದು',
    'ೆರಡು',
    '್ಮೂರು',
    '್ನಾಲ್ಕು',
    'ೈದು',
    'ಾರು',
    'ೇಳು',
    'ೆಂಟು',
    'ೊಂಬತ್ತು',
  ];
  const hundredsExact = [
    '',
    'ನೂರು',
    'ಇನ್ನೂರು',
    'ಮುನ್ನೂರು',
    'ನಾನೂರು',
    'ಐನೂರು',
    'ಆರುನೂರು',
    'ಏಳುನೂರು',
    'ಎಂಟುನೂರು',
    'ಒಂಬೈನೂರು',
  ];
  const hundredsPrefix = [
    '',
    'ನೂರ',
    'ಇನ್ನೂರ',
    'ಮುನ್ನೂರ',
    'ನಾನೂರ',
    'ಐನೂರ',
    'ಆರುನೂರ',
    'ಏಳುನೂರ',
    'ಎಂಟುನೂರ',
    'ಒಂಬೈನೂರ',
  ];

  const underHundred = (val: number): string => {
    if (val < 20) return ones[val];
    const t = Math.floor(val / 10);
    const u = val % 10;
    if (u === 0) return tensExact[t];
    if (u === 1) return `${tensStem[t]}ೊಂದು`;
    if (u === 3) return `${tensExact[t]} ಮೂರು`;
    if (u === 4) return `${tensExact[t]} ನಾಲ್ಕು`;
    return `${tensStem[t]}${unitJoin[u]}`;
  };

  const underThousand = (val: number): string => {
    const h = Math.floor(val / 100);
    const r = val % 100;
    if (h === 0) return underHundred(r);
    if (r === 0) return hundredsExact[h];
    return `${hundredsPrefix[h]} ${underHundred(r)}`;
  };

  const parts: string[] = [];
  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const rest = n % 1000;

  if (crore) {
    parts.push(`${underThousand(crore)} ${lakh || thousand || rest ? 'ಕೋಟಿಯ' : 'ಕೋಟಿ'}`);
  }
  if (lakh) {
    parts.push(`${underHundred(lakh)} ${thousand || rest ? 'ಲಕ್ಷದ' : 'ಲಕ್ಷ'}`);
  }
  if (thousand) {
    parts.push(`${underHundred(thousand)} ${rest ? 'ಸಾವಿರದ' : 'ಸಾವಿರ'}`);
  }
  if (rest) {
    parts.push(underThousand(rest));
  }
  return parts.join(' ').trim();
}

function formatRupeesInKannadaWords(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '';
  const rounded = Math.round(amount * 100) / 100;
  const rupees = Math.floor(rounded);
  const paise = Math.round((rounded - rupees) * 100);
  if (paise > 0) {
    return `${numberToKannadaWords(rupees)} ರೂಪಾಯಿ ಮತ್ತು ${numberToKannadaWords(paise)} ಪೈಸೆ ಮಾತ್ರ`;
  }
  return `${numberToKannadaWords(rupees)} ರೂಪಾಯಿಗಳು ಮಾತ್ರ`;
}

function autoFormatSlashDateInput(raw: string, prev: string): string {
  // Allow backspace / deletion naturally without fighting slash separators
  if (raw.length < prev.length) return raw;
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length === 0) return '';
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

function finalizeSlashDateOnBlur(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 6) {
    return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/20${digits.slice(4)}`;
  }
  if (digits.length === 8) {
    return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
  }
  return trimmed;
}

const DC_BILL_COL_MIN_PCT: [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
] = [3.2, 9.5, 12.5, 10, 9.5, 9.5, 8.3, 9.5, 9.5];

const DC_BILL_COL_MAX_PCT: [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
] = [5, 12.5, 22, 16, 13.5, 14, 13.5, 13.5, 13.5];

function estimateTextLen(val: string | number | undefined | null): number {
  if (val === undefined || val === null) return 0;
  return String(val).trim().length;
}

function computeDcBillColumnWidths(
  claims: ReimbursementClaim[],
  rowMap: Record<string, DcBillRowState>,
  totals: { claimTotal: number; sanctionTotal: number },
  getSanctionValue: (c: ReimbursementClaim) => string,
  getRowBillType: (c: ReimbursementClaim) => string,
  includeActions: boolean
): { colWidths: number[]; actionWidth: number; estimatedLines: number } {
  // Base header lengths (bilingual headers wrap naturally)
  // 0: Sl.No, 1: Rec Sn/Date, 2: IP, 3: Patient/Rel, 4: Claim Amt, 5: Bill No/Date, 6: Bill Type, 7: Sanction Amt, 8: Net Amount
  const maxLens: number[] = [6, 11, 16, 14, 10, 12, 10, 11, 11];

  for (let i = 0; i < claims.length; i++) {
    const c = claims[i];
    const row = rowMap[c.id];
    const extraLines = row?.extraLines || [];
    const relEn = c.patientRelation || 'Self';
    const relKn = RELATION_KN_MAP[relEn] || relEn;
    const btEn = getRowBillType(c);
    const btKn = BILL_TYPE_KN_MAP[btEn] || btEn;
    const patientNameVal =
      row?.patientName !== undefined
        ? row.patientName || ''
        : relEn === 'Self'
          ? c.insuredFullName
          : '';
    const billNumberVal =
      row?.billNumber !== undefined ? row.billNumber || '' : c.billNumber || '';
    const billDateVal = row?.billDate || '';
    const sancVal = getSanctionValue(c);
    const sancNum = parseNumeric(sancVal);

    maxLens[0] = Math.max(maxLens[0], estimateTextLen(i + 1) + 2);
    maxLens[1] = Math.max(
      maxLens[1],
      estimateTextLen(c.serialNumber),
      estimateTextLen(toSlashDate(c.receivedDate, c.receivedDateIso))
    );
    maxLens[2] = Math.max(
      maxLens[2],
      estimateTextLen(c.insuredNumber),
      Math.min(34, estimateTextLen(c.insuredFullName)),
      Math.min(30, estimateTextLen(row?.ipAltName))
    );
    maxLens[3] = Math.max(
      maxLens[3],
      Math.min(28, estimateTextLen(patientNameVal)),
      estimateTextLen(relKn),
      estimateTextLen(relEn)
    );
    maxLens[4] = Math.max(maxLens[4], estimateTextLen(formatRs(c.claimedAmount)));
    maxLens[5] = Math.max(
      maxLens[5],
      Math.min(22, estimateTextLen(billNumberVal)),
      estimateTextLen(billDateVal)
    );
    maxLens[6] = Math.max(
      maxLens[6],
      estimateTextLen(btEn),
      estimateTextLen(btKn)
    );
    maxLens[7] = Math.max(
      maxLens[7],
      estimateTextLen(sancNum !== null ? formatRs(sancNum) : sancVal)
    );

    let groupSanctionSum = sancNum !== null && sancNum >= 0 ? sancNum : 0;
    for (const ln of extraLines) {
      const lnBtEn = ln.billType || '';
      const lnBtKn = lnBtEn ? BILL_TYPE_KN_MAP[lnBtEn] || '' : '';
      const lnAmtNum = parseNumeric(ln.sanctionAmount);
      if (lnAmtNum !== null && lnAmtNum >= 0) groupSanctionSum += lnAmtNum;
      maxLens[5] = Math.max(
        maxLens[5],
        Math.min(22, estimateTextLen(ln.billNumber)),
        estimateTextLen(ln.billDate)
      );
      maxLens[6] = Math.max(
        maxLens[6],
        estimateTextLen(lnBtEn),
        estimateTextLen(lnBtKn)
      );
      maxLens[7] = Math.max(
        maxLens[7],
        estimateTextLen(lnAmtNum !== null ? formatRs(lnAmtNum) : ln.sanctionAmount)
      );
    }
    maxLens[8] = Math.max(maxLens[8], estimateTextLen(formatRs(groupSanctionSum)));
  }

  const claimTotalLen = estimateTextLen(formatRs(totals.claimTotal));
  const sanctionTotalLen = estimateTextLen(formatRs(totals.sanctionTotal));

  maxLens[4] = Math.max(maxLens[4], claimTotalLen);
  maxLens[7] = Math.max(maxLens[7], sanctionTotalLen);
  maxLens[8] = Math.max(maxLens[8], sanctionTotalLen);

  // Give slightly higher weight to monospace numeric columns (+ bold totals)
  // so digits never touch borders or bleed into adjacent columns on A4 Portrait.
  const amtWeight = (len: number) => Math.max(9.5, len * 1.24 + 1.2);

  const weights = [
    Math.max(3.2, maxLens[0] * 0.72),
    Math.max(9.2, maxLens[1] * 0.94),
    Math.max(12.5, maxLens[2] * 1.06),
    Math.max(10, maxLens[3] * 0.98),
    amtWeight(maxLens[4]),
    Math.max(9.2, maxLens[5] * 0.96),
    Math.max(8.3, maxLens[6] * 0.96),
    amtWeight(maxLens[7]),
    amtWeight(maxLens[8]),
  ];

  const actionWidth = includeActions ? 4.5 : 0;
  const availablePct = 100 - actionWidth;
  const scaleFactor = availablePct / 100;

  // Dynamic hard floors for amount columns (Col 5, 8, 9) so large numbers
  // like 1,25,000.00 or bold totals always stay on one crisp line inside their cell.
  const amtMinPct = (len: number) =>
    Math.min(13.5, Math.max(9.5, len * 0.92 + 1.4)) * scaleFactor;

  const minBounds = weights.map((_, idx) => {
    if (idx === 4) return amtMinPct(maxLens[4]);
    if (idx === 7) return amtMinPct(maxLens[7]);
    if (idx === 8) return amtMinPct(maxLens[8]);
    return DC_BILL_COL_MIN_PCT[idx] * scaleFactor;
  });
  const maxBounds = weights.map(
    (_, idx) => DC_BILL_COL_MAX_PCT[idx] * scaleFactor
  );

  // Iterative water-filling distribution so locked min/max floors are strictly preserved
  // even after normalization (never shrinking an amount column below its minimum width).
  const colWidths = new Array<number>(weights.length).fill(0);
  const locked = new Array<boolean>(weights.length).fill(false);
  let remainingPct = availablePct;

  for (let pass = 0; pass < weights.length; pass++) {
    let unlockedWeightSum = 0;
    for (let i = 0; i < weights.length; i++) {
      if (!locked[i]) unlockedWeightSum += weights[i];
    }
    if (unlockedWeightSum <= 0) break;

    let anyLockedThisPass = false;
    for (let i = 0; i < weights.length; i++) {
      if (locked[i]) continue;
      const proposed = (weights[i] / unlockedWeightSum) * remainingPct;
      if (proposed < minBounds[i]) {
        colWidths[i] = minBounds[i];
        locked[i] = true;
        remainingPct -= minBounds[i];
        anyLockedThisPass = true;
      } else if (proposed > maxBounds[i]) {
        colWidths[i] = maxBounds[i];
        locked[i] = true;
        remainingPct -= maxBounds[i];
        anyLockedThisPass = true;
      }
    }
    if (!anyLockedThisPass) {
      for (let i = 0; i < weights.length; i++) {
        if (!locked[i]) {
          colWidths[i] = (weights[i] / unlockedWeightSum) * remainingPct;
        }
      }
      break;
    }
  }

  // Estimate wrapped row density so print padding & fonts auto-compress
  let estimatedLines = 0;
  for (const c of claims) {
    const row = rowMap[c.id];
    const extraCount = row?.extraLines?.length || 0;
    const nameLen =
      estimateTextLen(c.insuredFullName) + estimateTextLen(row?.ipAltName);
    const patLen = estimateTextLen(row?.patientName || c.insuredFullName);
    const approxLines = Math.max(
      2,
      Math.ceil(nameLen / 20),
      Math.ceil(patLen / 16)
    );
    estimatedLines += approxLines + extraCount * 1.5;
  }

  return { colWidths, actionWidth, estimatedLines };
}

function getPrintDensity(
  isPortrait: boolean,
  rowCount: number,
  estimatedLines: number
) {
  const crowded = rowCount >= 12 || estimatedLines >= 34;
  const veryCrowded = rowCount >= 18 || estimatedLines >= 52;
  if (isPortrait) {
    if (veryCrowded) {
      return {
        headerKn: 'text-[7px] leading-[1.1] font-bold',
        headerEn: 'text-[6.8px] leading-[1.08] font-semibold tracking-tight',
        colNumText: 'text-[6.8px] leading-[1.05] font-bold',
        bodyText: 'text-[7px] leading-[1.12]',
        subText: 'text-[6.8px] leading-[1.08]',
      amtText: 'text-[6.8px] leading-[1.12]',
      totalAmtText: 'text-[7.2px] leading-[1.14]',
      cellPad: 'px-[2px] py-[2px]',
      headPad: 'px-[2px] py-[2.5px]',
      colNumPad: 'px-[1.5px] py-[1.5px]',
      totalPad: 'px-[2.5px] py-[3px]',
    };
    }
    if (crowded) {
      return {
        headerKn: 'text-[7.2px] leading-[1.12] font-bold',
        headerEn: 'text-[6.8px] leading-[1.1] font-semibold tracking-tight',
        colNumText: 'text-[6.8px] leading-[1.08] font-bold',
        bodyText: 'text-[7.3px] leading-[1.14]',
        subText: 'text-[6.8px] leading-[1.1]',
        amtText: 'text-[7px] leading-[1.14]',
        totalAmtText: 'text-[7.5px] leading-[1.16]',
        cellPad: 'px-[2px] py-[2.5px]',
        headPad: 'px-[2px] py-[3px]',
        colNumPad: 'px-[2px] py-[1.5px]',
        totalPad: 'px-[2.5px] py-[3.5px]',
      };
    }
    return {
      headerKn: 'text-[7.5px] leading-[1.15] font-bold',
      headerEn: 'text-[6.8px] leading-[1.12] font-semibold tracking-tight',
      colNumText: 'text-[7px] leading-[1.1] font-bold',
      bodyText: 'text-[7.8px] leading-[1.18]',
      subText: 'text-[6.8px] leading-[1.14]',
      amtText: 'text-[7.4px] leading-[1.16]',
      totalAmtText: 'text-[7.8px] leading-[1.18]',
      cellPad: 'px-[2.5px] py-[3.5px]',
      headPad: 'px-[2.5px] py-[3.5px]',
      colNumPad: 'px-[2px] py-[2px]',
      totalPad: 'px-[3px] py-[4px]',
    };
  }
  if (veryCrowded) {
    return {
      headerKn: 'text-[7.6px] leading-[1.12] font-bold',
      headerEn: 'text-[6.8px] leading-[1.1] font-semibold tracking-tight',
      colNumText: 'text-[7px] leading-[1.08] font-bold',
      bodyText: 'text-[7.8px] leading-[1.14]',
      subText: 'text-[6.8px] leading-[1.1]',
      amtText: 'text-[7.8px] leading-[1.14]',
      totalAmtText: 'text-[8.5px] leading-[1.16]',
      cellPad: 'px-[3px] py-[2.5px]',
      headPad: 'px-[2.5px] py-[3px]',
      colNumPad: 'px-[2px] py-[1.5px]',
      totalPad: 'px-[4px] py-[3.5px]',
    };
  }
  return {
    headerKn: 'text-[8.5px] leading-[1.15] font-bold',
    headerEn: 'text-[7.5px] leading-[1.15] font-semibold tracking-tight',
    colNumText: 'text-[8px] leading-[1.1] font-bold',
    bodyText: 'text-[8.8px] leading-[1.2]',
    subText: 'text-[7.6px] leading-[1.15]',
    amtText: 'text-[8.8px] leading-[1.2]',
    totalAmtText: 'text-[9.5px] leading-[1.2]',
    cellPad: 'px-1.5 py-1',
    headPad: 'px-1 py-1',
    colNumPad: 'px-1 py-0.5',
    totalPad: 'px-1.5 py-1.5',
  };
}

export const PharmacistCaseWorkView: React.FC<PharmacistCaseWorkViewProps> = ({
  claims,
  bankMap,
  loading,
  actor,
  onSelectClaim,
  onNewBill,
  onCaseMutated,
  focusClaim,
  onCloseFocus,
  initialSavedBills,
  reservedBillNumbers,
  initialDcBill,
  initialDcBillId,
  onInitialDcBillLoaded,
}) => {
  const confirmAction = useConfirm();
  const isSingleFocus = Boolean(focusClaim);
  const isLockedToSavedBill = Boolean(initialDcBill);
  const draftStorageKey = focusClaim
    ? `${DRAFT_STORAGE_KEY}_single_${focusClaim.id}`
    : initialDcBill
      ? `${DRAFT_STORAGE_KEY}_saved_${initialDcBill.id}`
      : DRAFT_STORAGE_KEY;
  const reservedBillNumbersKey = (reservedBillNumbers || [])
    .map((n) => n.trim())
    .filter(Boolean)
    .join('|');
  const {
    nudiEnabled,
    setNudiEnabled,
    nudiMode,
    setNudiMode,
    showKeypad,
    setShowKeypad,
    langOverrides,
    wordRules,
  } = useNudi();
  const dcLabels = useMemo(
    () => ({
      grandTotal: getCatalogOverride(
        langOverrides,
        'dcbill.grandTotal',
        'kn',
        'ಒಟ್ಟು ಮೊತ್ತ (ರೂ.)',
        wordRules
      ),
      verified: getCatalogOverride(
        langOverrides,
        'dcbill.verified',
        'kn',
        'ಪರಿಶೀಲಿಸಿದೆ.',
        wordRules
      ),
      pharmacyOfficer: getCatalogOverride(
        langOverrides,
        'dcbill.pharmacyOfficer',
        'kn',
        'ಫಾರ್ಮಸಿ ಅಧಿಕಾರಿ',
        wordRules
      ),
      amoOfficer: getCatalogOverride(
        langOverrides,
        'dcbill.amoOfficer',
        'kn',
        'ಆಡಳಿತ ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿ',
        wordRules
      ),
      clinicLine: getCatalogOverride(
        langOverrides,
        'dcbill.clinicLine',
        'kn',
        'ಕಾ.ರಾ.ವಿ. ಚಿಕಿತ್ಸಾಲಯ, ಬೆಳವಾಡಿ, ಮೈಸೂರು.',
        wordRules
      ),
    }),
    [langOverrides, wordRules]
  );
  const canSaveToCloud = isReviewerRole(actor.role);

  const [entryLayout, setEntryLayout] = useState<'cards' | 'table' | 'format'>('cards');
  const [collapsedClaimIds, setCollapsedClaimIds] = useState<string[]>([]);
  const [showOptionalRemarks, setShowOptionalRemarks] = useState(false);
  const autoFormatSectionRef = useRef<HTMLDivElement | null>(null);
  const prevAllCompleteRef = useRef(false);
  const [savedBills, setSavedBills] = useState<DcBillRecord[]>(
    () => initialSavedBills || (initialDcBill ? [initialDcBill] : [])
  );
  const [activeDcBillId, setActiveDcBillId] = useState<string | null>(
    () => initialDcBill?.id ?? null
  );
  const [initialNextBill] = useState(() => {
    if (initialDcBill) {
      return {
        dcBillNumber: initialDcBill.dcBillNumber,
        dcBillSeq: initialDcBill.dcBillSeq,
        financialYearShort: initialDcBill.financialYearShort,
      };
    }
    const fyShort = getDcFinancialYearShort();
    const reserved = reservedBillNumbersKey
      ? reservedBillNumbersKey.split('|')
      : [];
    if (focusClaim && ((initialSavedBills && initialSavedBills.length > 0) || reserved.length > 0)) {
      const synthetic: DcBillRecord[] = [
        ...(initialSavedBills || []),
        ...reserved.map(
          (num) =>
            ({
              id: `reserved_${num}`,
              dcBillNumber: num,
              dcBillSeq: 0,
              financialYearShort: fyShort,
            }) as DcBillRecord
        ),
      ];
      return computeNextDcBillNumber(synthetic);
    }
    return {
      dcBillNumber: `01/${fyShort}`,
      dcBillSeq: 1,
      financialYearShort: fyShort,
    };
  });
  const [dcBillNumber, setDcBillNumber] = useState<string>(
    () => initialNextBill.dcBillNumber
  );
  const [dcBillSeq, setDcBillSeq] = useState<number>(
    () => initialNextBill.dcBillSeq
  );
  const [financialYearShort, setFinancialYearShort] = useState<string>(
    () => initialNextBill.financialYearShort
  );
  const [billDate, setBillDate] = useState<string>(
    () => initialDcBill?.billDate || formatSlashDate()
  );
  const { todaySlash: liveTodaySlash, currentFyShort: liveFyShort } =
    useLiveCalendar();
  const prevLiveSlashRef = useRef(liveTodaySlash);
  const prevLiveFyRef = useRef(liveFyShort);
  useEffect(() => {
    const oldDate = prevLiveSlashRef.current;
    const oldFy = prevLiveFyRef.current;
    if (oldDate !== liveTodaySlash) {
      prevLiveSlashRef.current = liveTodaySlash;
      if (!activeDcBillId) {
        setBillDate((prev) => (prev === oldDate ? liveTodaySlash : prev));
      }
    }
    if (oldFy !== liveFyShort) {
      prevLiveFyRef.current = liveFyShort;
      if (!activeDcBillId) {
        setFinancialYearShort(liveFyShort);
        setDcBillSeq(1);
        setDcBillNumber(`01/${liveFyShort}`);
        setBillDate(liveTodaySlash);
      }
    }
  }, [liveTodaySlash, liveFyShort, activeDcBillId]);
  const [rows, setRows] = useState<Record<string, DcBillRowState>>(() =>
    initialDcBill ? parseDcRows(initialDcBill.rowsJson) : {}
  );
  const [excludedClaimIds, setExcludedClaimIds] = useState<string[]>(() => {
    if (!initialDcBill || focusClaim) return [];
    const savedIds = parseIncludedClaimIds(initialDcBill.includedClaimIdsJson);
    if (!savedIds) return [];
    const savedSet = new Set(savedIds);
    return claims.filter((c) => !savedSet.has(c.id)).map((c) => c.id);
  });
  const [certifications, setCertifications] = useState<string>(
    () => initialDcBill?.certifications || ''
  );

  const [showBillPicker, setShowBillPicker] = useState(false);
  const [showHiddenBills, setShowHiddenBills] = useState(false);
  const [dcSlabMode, setDcSlabMode] = useState<DcSlabMode>('below_10000');
  const [dcBillSourceFilter, setDcBillSourceFilter] = useState<
    'all' | 'incoming'
  >(focusClaim || initialDcBill ? 'all' : 'incoming');
  const [activeStep, setActiveStep] = useState<1 | 2 | 3>(
    focusClaim || initialDcBill ? 3 : 1
  );
  const [incomingSelectedIds, setIncomingSelectedIds] = useState<Set<string>>(
    new Set()
  );
  const [incomingBillTypeFilter, setIncomingBillTypeFilter] =
    useState<string>('all');
  const [incomingSearchQuery, setIncomingSearchQuery] = useState<string>('');
  const lastIncompleteJumpRef = useRef<string | null>(null);
  const [justSentToVerifyIds, setJustSentToVerifyIds] = useState<Set<string>>(
    new Set()
  );
  const [justForwardedToDcIds, setJustForwardedToDcIds] = useState<Set<string>>(
    new Set()
  );
  const [justForwardedToPaymentIds, setJustForwardedToPaymentIds] = useState<
    Set<string>
  >(new Set());
  const clearAfterForwardPreviewRef = useRef(false);
  const [sendingToVerify, setSendingToVerify] = useState(false);
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [justObjectedIds, setJustObjectedIds] = useState<Set<string>>(
    new Set()
  );
  const [objectionTargetClaims, setObjectionTargetClaims] = useState<
    ReimbursementClaim[]
  >([]);
  const [submittingObjection, setSubmittingObjection] = useState(false);
  const [objectionError, setObjectionError] = useState<string | null>(null);
  const [focusedAboveBill, setFocusedAboveBill] = useState<{
    claim: ReimbursementClaim;
    dcBill?: DcBillRecord;
  } | null>(null);
  const [msSanctionClaim, setMsSanctionClaim] =
    useState<ReimbursementClaim | null>(null);
  const [showPrintPreview, setShowPrintPreview] = useState(false);
  const [printPaperSize, setPrintPaperSize] = useState<PaperSizeOption>('a4');
  const [printOrientation, setPrintOrientation] = useState<
    'landscape' | 'portrait'
  >('portrait');
  const [printDuplexEdge, setPrintDuplexEdge] =
    useState<DuplexEdgeOption>('none');
  const [printCopyMode, setPrintCopyMode] = useState<
    'all' | 'sanction' | 'payment' | 'office'
  >('all');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draftRestored, setDraftRestored] = useState(false);
  const [queuedNextDcClaimIds, setQueuedNextDcClaimIds] = useState<string[]>(
    []
  );
  const isEditingSanctionRef = useRef(false);
  const pageStyleRef = useRef<HTMLStyleElement | null>(null);
  const activeDcBillIdRef = useRef<string | null>(activeDcBillId);
  activeDcBillIdRef.current = activeDcBillId;
  const dcBillNumberRef = useRef<string>(dcBillNumber);
  dcBillNumberRef.current = dcBillNumber;
  const claimsRef = useRef<ReimbursementClaim[]>(claims);
  claimsRef.current = claims;
  const onInitialDcBillLoadedRef = useRef(onInitialDcBillLoaded);
  onInitialDcBillLoadedRef.current = onInitialDcBillLoaded;
  const childReservedBillNumbers = useMemo(
    () => (dcBillNumber.trim() ? [dcBillNumber.trim()] : []),
    [dcBillNumber]
  );

  const closePrintPreview = useCallback(() => {
    setShowPrintPreview(false);
    if (clearAfterForwardPreviewRef.current) {
      clearAfterForwardPreviewRef.current = false;
      setActiveDcBillId(null);
      setExcludedClaimIds([]);
      setQueuedNextDcClaimIds([]);
      setIncomingSelectedIds(new Set());
    }
  }, []);

  useEffect(() => {
    if (!showPrintPreview) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closePrintPreview();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showPrintPreview, closePrintPreview]);

  useEffect(() => {
    if (isLockedToSavedBill) {
      setDraftRestored(true);
      return;
    }
    try {
      const raw = localStorage.getItem(draftStorageKey);
      if (raw) {
        const draft = JSON.parse(raw) as Partial<LocalDraft>;
        const isExistingSavedDraft = Boolean(draft.activeDcBillId);
        if (draft.activeDcBillId !== undefined) {
          setActiveDcBillId(draft.activeDcBillId);
        }
        const fyShort = getDcFinancialYearShort();
        const reserved = reservedBillNumbersKey
          ? reservedBillNumbersKey.split('|')
          : [];
        const knownTaken = new Set([
          ...((initialSavedBills || []).map((b) =>
            (b.dcBillNumber || '').trim()
          )),
          ...reserved,
        ]);
        const draftNum = (draft.dcBillNumber || '').trim();
        const draftFy = (draft.financialYearShort || '').trim();
        const isOldFyDraft =
          !isExistingSavedDraft && Boolean(draftFy) && draftFy !== fyShort;
        const draftCollides =
          !isExistingSavedDraft &&
          (isOldFyDraft ||
            (knownTaken.size > 0 &&
              (!draftNum ||
                draftNum === `01/${fyShort}` ||
                knownTaken.has(draftNum))));

        if (!draftCollides) {
          if (draft.dcBillNumber) setDcBillNumber(draft.dcBillNumber);
          if (typeof draft.dcBillSeq === 'number' && draft.dcBillSeq >= 1) {
            setDcBillSeq(draft.dcBillSeq);
          }
          if (draft.financialYearShort) {
            setFinancialYearShort(draft.financialYearShort);
          }
        } else if (isOldFyDraft) {
          setDcBillNumber(`01/${fyShort}`);
          setDcBillSeq(1);
          setFinancialYearShort(fyShort);
        }
        if (draft.billDate && !isOldFyDraft) setBillDate(draft.billDate);
        if (draft.rows && typeof draft.rows === 'object') {
          setRows(draft.rows);
        }
        if (Array.isArray(draft.excludedClaimIds)) {
          setExcludedClaimIds(draft.excludedClaimIds);
        }
        if (Array.isArray(draft.queuedNextDcClaimIds)) {
          setQueuedNextDcClaimIds(draft.queuedNextDcClaimIds);
        }
        if (typeof draft.certifications === 'string') {
          setCertifications(draft.certifications);
        }
      }
    } catch {
      // Ignore corrupt draft
    } finally {
      setDraftRestored(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftStorageKey]);

  useEffect(() => {
    if (!draftRestored || isLockedToSavedBill) return;
    try {
      const draft: LocalDraft = {
        activeDcBillId,
        dcBillNumber,
        dcBillSeq,
        financialYearShort,
        billDate,
        rows,
        excludedClaimIds,
        queuedNextDcClaimIds,
        certifications,
      };
      localStorage.setItem(draftStorageKey, JSON.stringify(draft));
    } catch {
      // Ignore storage quota errors
    }
  }, [
    draftStorageKey,
    draftRestored,
    isLockedToSavedBill,
    activeDcBillId,
    dcBillNumber,
    dcBillSeq,
    financialYearShort,
    billDate,
    rows,
    excludedClaimIds,
    queuedNextDcClaimIds,
    certifications,
  ]);

  const loadSavedBills = useCallback(async () => {
    if (!canSaveToCloud) return;
    try {
      const list = await fetchDcBills();
      setSavedBills(list);
      if (initialDcBillId) {
        const target = list.find((b) => b.id === initialDcBillId);
        if (target) {
          const savedIds = parseIncludedClaimIds(target.includedClaimIdsJson);
          const allClaims = claimsRef.current;
          const overLimitClaim = !focusClaim && savedIds
            ? allClaims.find((c) => {
                if (!savedIds.includes(c.id)) return false;
                const claimed =
                  typeof c.claimedAmount === 'number'
                    ? c.claimedAmount
                    : parseNumeric(String(c.claimedAmount ?? '')) ?? 0;
                const approved =
                  typeof c.approvedAmount === 'number'
                    ? c.approvedAmount
                    : parseNumeric(String(c.approvedAmount ?? '')) ?? 0;
                return claimed > 10000 || approved > 10000;
              })
            : undefined;
          if (overLimitClaim) {
            setFocusedAboveBill({ claim: overLimitClaim, dcBill: target });
          } else {
            setActiveDcBillId(target.id);
            setDcBillNumber(target.dcBillNumber);
            setDcBillSeq(target.dcBillSeq);
            setFinancialYearShort(target.financialYearShort);
            setBillDate(target.billDate);
            setRows(parseDcRows(target.rowsJson));
            if (!focusClaim) {
              if (savedIds) {
                const savedSet = new Set(savedIds);
                setExcludedClaimIds(
                  allClaims.filter((c) => !savedSet.has(c.id)).map((c) => c.id)
                );
              } else {
                setExcludedClaimIds([]);
              }
            }
            setCertifications(target.certifications || '');
            setNotice(`Opened saved DC Bill ${target.dcBillNumber}.`);
          }
        }
        onInitialDcBillLoadedRef.current?.();
        return;
      }
      const currentId = activeDcBillIdRef.current;
      if (!currentId && focusClaim) {
        const matching = list.find((b) => {
          const ids = parseIncludedClaimIds(b.includedClaimIdsJson);
          return ids ? ids.includes(focusClaim.id) : false;
        });
        if (matching) {
          setActiveDcBillId(matching.id);
          setDcBillNumber(matching.dcBillNumber);
          setDcBillSeq(matching.dcBillSeq);
          setFinancialYearShort(matching.financialYearShort);
          setBillDate(matching.billDate);
          setRows(parseDcRows(matching.rowsJson));
          setCertifications(matching.certifications || '');
          return;
        }
      }
      if (!currentId) {
        const fyShort = getDcFinancialYearShort();
        const reserved = reservedBillNumbersKey
          ? reservedBillNumbersKey.split('|')
          : [];
        const combinedForSeq: DcBillRecord[] = [
          ...list,
          ...reserved.map(
            (num) =>
              ({
                id: `reserved_${num}`,
                dcBillNumber: num,
                dcBillSeq: 0,
                financialYearShort: fyShort,
              }) as DcBillRecord
          ),
        ];
        if (combinedForSeq.length > 0) {
          const next = computeNextDcBillNumber(combinedForSeq);
          const takenNumbers = new Set([
            ...list.map((b) => (b.dcBillNumber || '').trim()),
            ...reserved,
          ]);
          const currentNum = dcBillNumberRef.current.trim();
          const defaultFirst = `01/${fyShort}`;
          if (
            !currentNum ||
            currentNum === defaultFirst ||
            takenNumbers.has(currentNum)
          ) {
            setDcBillNumber(next.dcBillNumber);
            setDcBillSeq(next.dcBillSeq);
            setFinancialYearShort(next.financialYearShort);
          }
        }
      }
    } catch {
      // Non-blocking: DC Bill desk still operates with fetched claims and local draft
    }
  }, [
    canSaveToCloud,
    focusClaim,
    reservedBillNumbersKey,
    initialDcBillId,
  ]);

  useEffect(() => {
    void loadSavedBills();
  }, [loadSavedBills]);

  const DC_BILL_MAX_AMOUNT = 10000;
  const DC_BILL_COMBINED_CAP = 9999;

  const isEligibleForDcBill = useCallback((c: ReimbursementClaim): boolean => {
    const claimed =
      typeof c.claimedAmount === 'number'
        ? c.claimedAmount
        : parseNumeric(String(c.claimedAmount ?? '')) ?? 0;
    const approved =
      typeof c.approvedAmount === 'number'
        ? c.approvedAmount
        : parseNumeric(String(c.approvedAmount ?? '')) ?? 0;
    const safeClaimed = Number.isFinite(claimed) ? claimed : 0;
    const safeApproved = Number.isFinite(approved) ? approved : 0;
    return safeClaimed <= DC_BILL_MAX_AMOUNT && safeApproved <= DC_BILL_MAX_AMOUNT;
  }, []);

  const savedDcBillClaimIds = useMemo(() => {
    const ids = new Set<string>();
    for (const bill of savedBills) {
      const parsed = parseIncludedClaimIds(bill.includedClaimIdsJson);
      if (!parsed) continue;
      for (const id of parsed) ids.add(id);
    }
    return ids;
  }, [savedBills]);

  const activeDcBillClaimIds = useMemo(() => {
    const ids = new Set<string>();
    if (!activeDcBillId) return ids;
    const current = savedBills.find((b) => b.id === activeDcBillId);
    if (!current) return ids;
    const parsed = parseIncludedClaimIds(current.includedClaimIdsJson);
    if (parsed) {
      for (const id of parsed) ids.add(id);
    }
    return ids;
  }, [activeDcBillId, savedBills]);

  const otherSavedDcBillClaimIds = useMemo(() => {
    const ids = new Set<string>();
    for (const bill of savedBills) {
      if (activeDcBillId && bill.id === activeDcBillId) continue;
      const parsed = parseIncludedClaimIds(bill.includedClaimIdsJson);
      if (!parsed) continue;
      for (const id of parsed) ids.add(id);
    }
    return ids;
  }, [activeDcBillId, savedBills]);

  const dcBillExtraLookup = useMemo(
    () => buildDcBillExtraLookup(savedBills),
    [savedBills]
  );

  const spectaclesRowMap = useMemo(() => {
    const reg = buildSpectaclesRegister(claims, undefined, dcBillExtraLookup);
    const map = new Map<string, SpectaclesRegisterRow>();
    reg.rows.forEach((r) => map.set(r.claimId, r));
    return map;
  }, [claims, dcBillExtraLookup]);

  const isHiddenAsForwarded = useCallback(
    (c: ReimbursementClaim): boolean => {
      if (activeDcBillId && activeDcBillClaimIds.has(c.id)) return false;
      const usedInOtherBill = activeDcBillId
        ? otherSavedDcBillClaimIds.has(c.id)
        : savedDcBillClaimIds.has(c.id);
      return (
        c.status === 'settled' ||
        c.status === 'rejected' ||
        Boolean(c.isObjected) ||
        justObjectedIds.has(c.id) ||
        Boolean(c.forwardedToPayment) ||
        justForwardedToPaymentIds.has(c.id) ||
        usedInOtherBill
      );
    },
    [
      activeDcBillId,
      activeDcBillClaimIds,
      justForwardedToPaymentIds,
      justObjectedIds,
      otherSavedDcBillClaimIds,
      savedDcBillClaimIds,
    ]
  );

  const belowLimitClaims = useMemo(() => {
    if (focusClaim) return isEligibleForDcBill(focusClaim) ? [focusClaim] : [];
    const copy = claims.filter(
      (c) => isEligibleForDcBill(c) && !isHiddenAsForwarded(c)
    );
    copy.sort((a, b) => {
      const fyA = String(a?.financialYear || '');
      const fyB = String(b?.financialYear || '');
      if (fyA !== fyB) {
        return fyA.localeCompare(fyB);
      }
      return (a.serialSeq || 0) - (b.serialSeq || 0);
    });
    return copy;
  }, [claims, focusClaim, isEligibleForDcBill, isHiddenAsForwarded]);

  const aboveLimitClaims = useMemo(() => {
    if (focusClaim) return [];
    const copy = claims.filter(
      (c) => !isEligibleForDcBill(c) && !isHiddenAsForwarded(c)
    );
    copy.sort((a, b) => {
      const fyA = String(a?.financialYear || '');
      const fyB = String(b?.financialYear || '');
      if (fyA !== fyB) {
        return fyA.localeCompare(fyB);
      }
      return (a.serialSeq || 0) - (b.serialSeq || 0);
    });
    return copy;
  }, [claims, focusClaim, isEligibleForDcBill, isHiddenAsForwarded]);

  const isForwardedToDcBill = useCallback(
    (c: ReimbursementClaim): boolean => {
      if (activeDcBillId && activeDcBillClaimIds.has(c.id)) return true;
      return Boolean(c.sentToDcBill) || justForwardedToDcIds.has(c.id);
    },
    [activeDcBillId, activeDcBillClaimIds, justForwardedToDcIds]
  );

  const belowLimitDcBillClaims = useMemo(
    () => belowLimitClaims.filter(isForwardedToDcBill),
    [belowLimitClaims, isForwardedToDcBill]
  );

  const aboveLimitDcBillClaims = useMemo(
    () => aboveLimitClaims.filter(isForwardedToDcBill),
    [aboveLimitClaims, isForwardedToDcBill]
  );

  const belowLimitCount = belowLimitDcBillClaims.length;
  const aboveLimitCount = aboveLimitDcBillClaims.length;
  const isAboveSlabMode = !focusClaim && dcSlabMode === 'above_10000';
  const currentSlabClaims = isAboveSlabMode ? aboveLimitClaims : belowLimitClaims;
  const currentSlabDcBillClaims = isAboveSlabMode
    ? aboveLimitDcBillClaims
    : belowLimitDcBillClaims;

  const currentSlabIncoming = useMemo(() => {
    const list = currentSlabClaims.filter(
      (c) =>
        c.status !== 'rejected' &&
        !c.sentToVerify &&
        !c.sentToDcBill &&
        !justSentToVerifyIds.has(c.id) &&
        (Boolean(c.sentToCasework) ||
          Boolean(c.assignedCaseworkUsername) ||
          Boolean(c.pharmacistUsername) ||
          c.status !== 'received')
    );
    return [...list].sort((a, b) => {
      const aCw = a.sentToCasework ? 0 : 1;
      const bCw = b.sentToCasework ? 0 : 1;
      if (aCw !== bCw) return aCw - bCw;
      const fyA = String(a.financialYear || '');
      const fyB = String(b.financialYear || '');
      if (fyA !== fyB) return fyA.localeCompare(fyB);
      return (a.serialSeq || 0) - (b.serialSeq || 0);
    });
  }, [currentSlabClaims, justSentToVerifyIds]);

  const incomingBillTypeCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of currentSlabIncoming) {
      const bt = c.billType || 'Medicine';
      map.set(bt, (map.get(bt) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [currentSlabIncoming]);

  const filteredSlabIncoming = useMemo(() => {
    const q = incomingSearchQuery.trim().toLowerCase();
    return currentSlabIncoming.filter((c) => {
      if (
        incomingBillTypeFilter !== 'all' &&
        (c.billType || 'Medicine') !== incomingBillTypeFilter
      ) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        c.serialNumber,
        c.insuredNumber,
        c.insuredFullName,
        c.patientRelation,
        c.mobileNumber,
        c.billType,
        c.receivedDate,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [currentSlabIncoming, incomingBillTypeFilter, incomingSearchQuery]);

  const handleSelectIncomingBatchUpTo10k = () => {
    const candidates = filteredSlabIncoming
      .filter((c) => isEligibleForDcBill(c))
      .slice()
      .sort((a, b) => {
        const fyA = String(a?.financialYear || '');
        const fyB = String(b?.financialYear || '');
        if (fyA !== fyB) return fyA.localeCompare(fyB);
        return (a.serialSeq || 0) - (b.serialSeq || 0);
      });
    const picked = new Set<string>();
    let total = 0;
    for (const c of candidates) {
      const amt = Number(c.claimedAmount) || 0;
      if (picked.size > 0 && total + amt > 10000) break;
      if (amt <= 10000) {
        picked.add(c.id);
        total += amt;
      }
    }
    if (picked.size > 0) {
      setIncomingSelectedIds(picked);
    }
  };

  const verifyQueueLiveCount = useMemo(() => {
    return claims.filter((c) => {
      const isForwardedToPayment =
        c.status === 'settled' ||
        c.status === 'rejected' ||
        Boolean(c.forwardedToPayment) ||
        justForwardedToPaymentIds.has(c.id) ||
        savedDcBillClaimIds.has(c.id);
      if (isForwardedToPayment || Boolean(c.isObjected) || justObjectedIds.has(c.id)) {
        return false;
      }
      return (
        (Boolean(c.sentToVerify) || justSentToVerifyIds.has(c.id)) &&
        !Boolean(c.sentToDcBill) &&
        !justForwardedToDcIds.has(c.id)
      );
    }).length;
  }, [
    claims,
    justForwardedToPaymentIds,
    savedDcBillClaimIds,
    justObjectedIds,
    justSentToVerifyIds,
    justForwardedToDcIds,
  ]);

  const visibleIncomingSelected = useMemo(
    () => filteredSlabIncoming.filter((c) => incomingSelectedIds.has(c.id)),
    [filteredSlabIncoming, incomingSelectedIds]
  );

  const incomingSelectedTotal = useMemo(
    () =>
      visibleIncomingSelected.reduce(
        (sum, c) => sum + (Number(c.claimedAmount) || 0),
        0
      ),
    [visibleIncomingSelected]
  );

  const allIncomingSelected =
    filteredSlabIncoming.length > 0 &&
    visibleIncomingSelected.length === filteredSlabIncoming.length;

  const toggleIncomingRow = (id: string) => {
    setIncomingSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllIncoming = () => {
    if (allIncomingSelected) {
      setIncomingSelectedIds(new Set());
    } else {
      setIncomingSelectedIds(new Set(filteredSlabIncoming.map((c) => c.id)));
    }
  };

  const handleSendSelectedToVerify = async () => {
    if (visibleIncomingSelected.length === 0 || sendingToVerify) return;
    const targetSlabLabel =
      dcSlabMode === 'above_10000'
        ? 'Above Rs. 10,000'
        : 'Rs. 10,000 & Below';
    const selectedTotal = visibleIncomingSelected.reduce(
      (sum, c) => sum + (Number(c.claimedAmount) || 0),
      0
    );
    const ok = await confirmAction({
      tone: 'forward',
      title: 'Send Selected Bills to Verify Queue?',
      message:
        'Confirm sending the selected bills to the Verify Queue and recording the date in MIS REPORT.',
      details: [
        { label: 'Bills Count', value: String(visibleIncomingSelected.length) },
        { label: 'Slab', value: targetSlabLabel },
        { label: 'Total Claim', value: `Rs. ${formatRs(selectedTotal)}` },
      ],
      confirmLabel: 'Send to Verify',
    });
    if (!ok) return;
    setVerifyError(null);
    setVerifyNotice(null);
    setSendingToVerify(true);
    const toSend = [...visibleIncomingSelected];
    const targetSlab = dcSlabMode;
    try {
      const { count, sentAtIso } = await sendClaimsToVerify({
        claims: toSend,
        actor,
      });
      const dateLabel = formatIsoTimestampDdMmYyyy(sentAtIso);
      setJustSentToVerifyIds((prev) => {
        const next = new Set(prev);
        for (const c of toSend) next.add(c.id);
        return next;
      });
      setIncomingSelectedIds(new Set());
      setVerifyNotice(
        `Sent ${count} bill${count === 1 ? '' : 's'} (${
          targetSlab === 'above_10000'
            ? 'Above Rs. 10,000'
            : 'Rs. 10,000 & Below'
        }) to Verify Queue on ${dateLabel}.`
      );
      onCaseMutated();
    } catch (err) {
      setVerifyError(
        formatFriendlyError(err, 'Unable to send selected bills to Verify Queue.')
      );
    } finally {
      setSendingToVerify(false);
    }
  };

  const handleConfirmIncomingObjection = async (reason: string) => {
    if (objectionTargetClaims.length === 0 || submittingObjection) return;
    setSubmittingObjection(true);
    setObjectionError(null);
    const targets = [...objectionTargetClaims];
    try {
      const { count, raisedAtIso } = await raiseBillObjections({
        claims: targets,
        reason,
        actor,
      });
      const ids = targets.map((c) => c.id);
      const dateLabel = formatIsoTimestampDdMmYyyy(raisedAtIso);
      setJustObjectedIds((prev) => {
        const next = new Set(prev);
        for (const id of ids) next.add(id);
        return next;
      });
      setIncomingSelectedIds((prev) => {
        const next = new Set(prev);
        for (const id of ids) next.delete(id);
        return next;
      });
      setObjectionTargetClaims([]);
      setVerifyNotice(
        `Raised objection on ${count} bill${count === 1 ? '' : 's'} on ${dateLabel}. Returned to Bill Receive → Objection Bills.`
      );
      onCaseMutated();
    } catch (err) {
      setObjectionError(
        formatFriendlyError(err, 'Unable to raise bill objection.')
      );
    } finally {
      setSubmittingObjection(false);
    }
  };

  const sortedClaims = useMemo(() => {
    if (focusClaim) return [focusClaim];
    return currentSlabDcBillClaims;
  }, [focusClaim, currentSlabDcBillClaims]);

  const handleSwitchDcSlabMode = useCallback((nextSlab: DcSlabMode) => {
    setDcSlabMode(nextSlab);
    setExcludedClaimIds([]);
    setQueuedNextDcClaimIds([]);
    setActiveDcBillId(null);
    setShowHiddenBills(false);
    setIncomingSelectedIds(new Set());
    setVerifyError(null);
    setError(null);
    setNotice(
      nextSlab === 'above_10000'
        ? 'Switched to Above Rs. 10,000 DC Bill (showing bills > Rs. 10,000 forwarded from Verify Queue).'
        : 'Switched to Rs. 10,000 & Below DC Bill (showing bills ≤ Rs. 10,000 forwarded from Verify Queue).'
    );
  }, []);

  const activeClaims = useMemo(() => {
    if (focusClaim) return [focusClaim];
    const excluded = new Set(excludedClaimIds);
    return sortedClaims.filter((c) => !excluded.has(c.id));
  }, [focusClaim, sortedClaims, excludedClaimIds]);

  const getSanctionValue = useCallback(
    (claim: ReimbursementClaim): string => {
      const entry = rows[claim.id];
      if (entry !== undefined) return entry.sanctionAmount;
      if (claim.approvedAmount > 0) return String(claim.approvedAmount);
      return '';
    },
    [rows]
  );

  const getRowBillType = useCallback(
    (claim: ReimbursementClaim): string => {
      const override = rows[claim.id]?.billTypeOverride;
      if (override && override.trim()) return override;
      return claim.billType || 'Medicine';
    },
    [rows]
  );

  const patchRowState = (claimId: string, patch: Partial<DcBillRowState>) => {
    setRows((prev) => {
      const current = prev[claimId];
      return {
        ...prev,
        [claimId]: {
          claimId,
          sanctionAmount: current?.sanctionAmount ?? '',
          ipAltName: current?.ipAltName,
          patientName: current?.patientName,
          billNumber: current?.billNumber,
          billDate: current?.billDate,
          billTypeOverride: current?.billTypeOverride,
          extraLines: current?.extraLines,
          splits: current?.splits || {},
          ...patch,
        },
      };
    });
  };

  const updateSanctionAmount = (claimId: string, value: string) => {
    const sanitized = value.replace(/[^0-9.]/g, '');
    patchRowState(claimId, { sanctionAmount: sanitized });
  };

  const updateIpAltName = (claimId: string, value: string) => {
    patchRowState(claimId, { ipAltName: value });
  };

  const updatePatientName = (claimId: string, value: string) => {
    patchRowState(claimId, { patientName: value });
  };

  const updateBillNumber = (claimId: string, value: string) => {
    patchRowState(claimId, { billNumber: value });
  };

  const updateBillDate = (claimId: string, value: string) => {
    setRows((prev) => {
      const current = prev[claimId];
      const prevDate = current?.billDate ?? '';
      return {
        ...prev,
        [claimId]: {
          claimId,
          sanctionAmount: current?.sanctionAmount ?? '',
          ipAltName: current?.ipAltName,
          patientName: current?.patientName,
          billNumber: current?.billNumber,
          billDate: autoFormatSlashDateInput(value, prevDate).slice(0, 10),
          billTypeOverride: current?.billTypeOverride,
          extraLines: current?.extraLines,
          splits: current?.splits || {},
        },
      };
    });
  };

  const finalizeRowBillDate = (claimId: string) => {
    setRows((prev) => {
      const current = prev[claimId];
      if (!current?.billDate) return prev;
      const formatted = finalizeSlashDateOnBlur(current.billDate);
      if (formatted === current.billDate) return prev;
      return {
        ...prev,
        [claimId]: {
          ...current,
          billDate: formatted.slice(0, 10),
        },
      };
    });
  };

  const updateBillTypeOverride = (claimId: string, value: string) => {
    patchRowState(claimId, { billTypeOverride: value });
  };

  const addExtraLineBelow = (claimId: string, seedBillType = '') => {
    setRows((prev) => {
      const current = prev[claimId];
      const existing = current?.extraLines || [];
      if (existing.length >= 29) return prev;
      const newLine: DcBillExtraLine = {
        id: `ln_${Date.now()}_${existing.length + 1}`,
        billNumber: '',
        billDate: '',
        billType: seedBillType,
        sanctionAmount: '',
      };
      return {
        ...prev,
        [claimId]: {
          claimId,
          sanctionAmount: current?.sanctionAmount ?? '',
          ipAltName: current?.ipAltName,
          patientName: current?.patientName,
          billNumber: current?.billNumber,
          billDate: current?.billDate,
          billTypeOverride: current?.billTypeOverride,
          extraLines: [...existing, newLine],
          splits: current?.splits || {},
        },
      };
    });
  };

  const updateExtraLine = (
    claimId: string,
    lineId: string,
    patch: Partial<DcBillExtraLine>
  ) => {
    setRows((prev) => {
      const current = prev[claimId];
      if (!current?.extraLines) return prev;
      const nextLines = current.extraLines.map((ln) => {
        if (ln.id !== lineId) return ln;
        return {
          ...ln,
          ...(patch.billNumber !== undefined
            ? { billNumber: patch.billNumber.slice(0, 60) }
            : {}),
          ...(patch.billDate !== undefined
            ? {
                billDate: autoFormatSlashDateInput(
                  patch.billDate,
                  ln.billDate || ''
                ).slice(0, 10),
              }
            : {}),
          ...(patch.billType !== undefined ? { billType: patch.billType } : {}),
          ...(patch.sanctionAmount !== undefined
            ? { sanctionAmount: patch.sanctionAmount.replace(/[^0-9.]/g, '') }
            : {}),
        };
      });
      return {
        ...prev,
        [claimId]: {
          ...current,
          extraLines: nextLines,
        },
      };
    });
  };

  const finalizeExtraLineDate = (claimId: string, lineId: string) => {
    setRows((prev) => {
      const current = prev[claimId];
      if (!current?.extraLines) return prev;
      let changed = false;
      const nextLines = current.extraLines.map((ln) => {
        if (ln.id !== lineId || !ln.billDate) return ln;
        const formatted = finalizeSlashDateOnBlur(ln.billDate);
        if (formatted === ln.billDate) return ln;
        changed = true;
        return { ...ln, billDate: formatted.slice(0, 10) };
      });
      if (!changed) return prev;
      return {
        ...prev,
        [claimId]: {
          ...current,
          extraLines: nextLines,
        },
      };
    });
  };

  const removeExtraLine = (claimId: string, lineId: string) => {
    setRows((prev) => {
      const current = prev[claimId];
      if (!current?.extraLines) return prev;
      const nextLines = current.extraLines.filter((ln) => ln.id !== lineId);
      return {
        ...prev,
        [claimId]: {
          ...current,
          extraLines: nextLines.length > 0 ? nextLines : undefined,
        },
      };
    });
  };

  const toggleClaimIncluded = (claimId: string) => {
    setExcludedClaimIds((prev) =>
      prev.includes(claimId)
        ? prev.filter((id) => id !== claimId)
        : [...prev, claimId]
    );
  };

  const totals = useMemo(() => {
    let claimTotal = 0;
    let sanctionTotal = 0;

    for (const c of activeClaims) {
      claimTotal += Number(c.claimedAmount) || 0;
      const sancNum = parseNumeric(getSanctionValue(c));
      if (sancNum !== null && sancNum >= 0) {
        sanctionTotal += sancNum;
      }
      const extraLines = rows[c.id]?.extraLines || [];
      for (const ln of extraLines) {
        const extraNum = parseNumeric(ln.sanctionAmount);
        if (extraNum !== null && extraNum >= 0) {
          sanctionTotal += extraNum;
        }
      }
    }

    return {
      claimTotal: Math.round(claimTotal * 100) / 100,
      sanctionTotal: Math.round(sanctionTotal * 100) / 100,
    };
  }, [activeClaims, rows, getSanctionValue]);

  const entryCompletion = useMemo(() => {
    const byId: Record<string, { complete: boolean; missing: string[] }> = {};
    let completedCount = 0;
    let emptySanctionCount = 0;

    for (const c of activeClaims) {
      const missing: string[] = [];
      const billNoVal =
        rows[c.id]?.billNumber !== undefined
          ? (rows[c.id]?.billNumber || '').trim()
          : (c.billNumber || '').trim();
      const billDateVal = (rows[c.id]?.billDate || '').trim();
      const sancRaw = getSanctionValue(c);
      const sancNum = parseNumeric(sancRaw);

      if (!billNoVal) missing.push('Bill No.');
      if (billDateVal.length < 6) missing.push('Date');
      if (sancNum === null || sancNum <= 0) {
        missing.push('Sanction');
        if ((Number(c.claimedAmount) || 0) > 0) {
          emptySanctionCount += 1;
        }
      }

      const extras = rows[c.id]?.extraLines || [];
      let extraIncomplete = false;
      for (const ln of extras) {
        const lnSanc = parseNumeric(ln.sanctionAmount);
        if (
          !(ln.billNumber || '').trim() ||
          (ln.billDate || '').trim().length < 6 ||
          lnSanc === null ||
          lnSanc <= 0
        ) {
          extraIncomplete = true;
          break;
        }
      }
      if (extraIncomplete) missing.push('Sub-Bill');

      const complete = missing.length === 0;
      if (complete) completedCount += 1;
      byId[c.id] = { complete, missing };
    }

    const total = activeClaims.length;
    const allComplete = total > 0 && completedCount === total;
    const percent = total > 0 ? Math.round((completedCount / total) * 100) : 0;

    let totalVoucherCount = 0;
    let incompleteVoucherCount = 0;
    for (const c of activeClaims) {
      totalVoucherCount += 1;
      const bNo =
        rows[c.id]?.billNumber !== undefined
          ? (rows[c.id]?.billNumber || '').trim()
          : (c.billNumber || '').trim();
      const bDt = (rows[c.id]?.billDate || '').trim();
      const sNum = parseNumeric(getSanctionValue(c));
      if (!bNo || bDt.length < 6 || sNum === null || sNum <= 0) {
        incompleteVoucherCount += 1;
      }
      const extras = rows[c.id]?.extraLines || [];
      for (const ln of extras) {
        totalVoucherCount += 1;
        const lnSanc = parseNumeric(ln.sanctionAmount);
        if (
          !(ln.billNumber || '').trim() ||
          (ln.billDate || '').trim().length < 6 ||
          lnSanc === null ||
          lnSanc <= 0
        ) {
          incompleteVoucherCount += 1;
        }
      }
    }

    return {
      byId,
      completedCount,
      total,
      allComplete,
      percent,
      emptySanctionCount,
      totalVoucherCount,
      incompleteVoucherCount,
    };
  }, [activeClaims, rows, getSanctionValue]);

  useEffect(() => {
    const justCompleted =
      !prevAllCompleteRef.current && entryCompletion.allComplete;
    prevAllCompleteRef.current = entryCompletion.allComplete;
    if (justCompleted && entryLayout === 'cards') {
      // Reveal notice politely without stealing input focus mid-typing
      setNotice(
        `All ${entryCompletion.total} bill${entryCompletion.total === 1 ? '' : 's'} completed — Official DC Bill format is now shown below.`
      );
    }
  }, [entryCompletion.allComplete, entryCompletion.total, entryLayout]);

  const scrollToAutoFormat = useCallback(() => {
    if (autoFormatSectionRef.current) {
      autoFormatSectionRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    } else {
      setEntryLayout('format');
    }
  }, []);

  const toggleCardCollapsed = useCallback((claimId: string) => {
    setCollapsedClaimIds((prev) =>
      prev.includes(claimId)
        ? prev.filter((id) => id !== claimId)
        : [...prev, claimId]
    );
  }, []);

  const handleCollapseAllCards = useCallback(() => {
    setCollapsedClaimIds(activeClaims.map((c) => c.id));
  }, [activeClaims]);

  const handleExpandAllCards = useCallback(() => {
    setCollapsedClaimIds([]);
  }, []);

  const handleFillSingleFullClaim = useCallback(
    (claim: ReimbursementClaim) => {
      const amt = Number(claim.claimedAmount) || 0;
      if (amt <= 0) return;
      const valStr = Number.isInteger(amt) ? String(amt) : amt.toFixed(2);
      patchRowState(claim.id, { sanctionAmount: valStr });
    },
    []
  );

  const handleFillAllEmptyFullClaims = useCallback(() => {
    let filled = 0;
    let skippedCap = 0;
    let runningTotal = totals.sanctionTotal;

    const patches: Record<string, string> = {};
    for (const c of activeClaims) {
      const currentNum = parseNumeric(getSanctionValue(c));
      if (currentNum !== null && currentNum > 0) continue;
      const claimAmt = Number(c.claimedAmount) || 0;
      if (claimAmt <= 0) continue;

      if (!isAboveSlabMode && !isSingleFocus && activeClaims.length > 1) {
        if (runningTotal + claimAmt > DC_BILL_COMBINED_CAP) {
          skippedCap += 1;
          continue;
        }
      }
      runningTotal += claimAmt;
      patches[c.id] = Number.isInteger(claimAmt)
        ? String(claimAmt)
        : claimAmt.toFixed(2);
      filled += 1;
    }

    if (filled > 0) {
      setRows((prev) => {
        const next = { ...prev };
        for (const [claimId, valStr] of Object.entries(patches)) {
          const current = next[claimId];
          next[claimId] = {
            claimId,
            sanctionAmount: valStr,
            ipAltName: current?.ipAltName,
            patientName: current?.patientName,
            billNumber: current?.billNumber,
            billDate: current?.billDate,
            billTypeOverride: current?.billTypeOverride,
            extraLines: current?.extraLines,
            splits: current?.splits || {},
          };
        }
        return next;
      });
      setNotice(
        skippedCap > 0
          ? `Filled full claim amount for ${filled} bill${filled === 1 ? '' : 's'} (${skippedCap} skipped to keep total ≤ Rs. 9,999).`
          : `Filled full claim amount for ${filled} bill${filled === 1 ? '' : 's'}.`
      );
    } else if (skippedCap > 0) {
      setNotice(
        'Cannot auto-fill remaining bills without exceeding the Rs. 9,999 DC Bill cap. Enter sanction amounts manually if needed.'
      );
    }
  }, [
    activeClaims,
    getSanctionValue,
    totals.sanctionTotal,
    isAboveSlabMode,
    isSingleFocus,
    DC_BILL_COMBINED_CAP,
  ]);

  const handleDoneAndNextCard = useCallback(
    (claimId: string, currentIndex: number) => {
      const nextClaim = activeClaims[currentIndex + 1];
      if (nextClaim) {
        setCollapsedClaimIds((prev) => {
          const withCurrent = prev.includes(claimId) ? prev : [...prev, claimId];
          return withCurrent.filter((id) => id !== nextClaim.id);
        });
        window.requestAnimationFrame(() => {
          const el = document.getElementById(`dc-entry-card-${nextClaim.id}`);
          el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
      } else if (entryCompletion.allComplete) {
        scrollToAutoFormat();
      }
    },
    [activeClaims, entryCompletion.allComplete, scrollToAutoFormat]
  );

  const handleJumpToNextIncomplete = useCallback(() => {
    const incomplete = activeClaims.filter(
      (c) => !entryCompletion.byId[c.id]?.complete
    );
    if (incomplete.length === 0) return;
    const prevIdx = lastIncompleteJumpRef.current
      ? incomplete.findIndex((c) => c.id === lastIncompleteJumpRef.current)
      : -1;
    const target = incomplete[(prevIdx + 1) % incomplete.length];
    lastIncompleteJumpRef.current = target.id;
    setCollapsedClaimIds((prev) => prev.filter((id) => id !== target.id));
    window.requestAnimationFrame(() => {
      const el = document.getElementById(`dc-entry-card-${target.id}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }, [activeClaims, entryCompletion.byId]);

  const getClaimSanctionSum = useCallback(
    (c: ReimbursementClaim, rowMap: Record<string, DcBillRowState>): number => {
      const entry = rowMap[c.id];
      const baseRaw =
        entry !== undefined
          ? entry.sanctionAmount
          : c.approvedAmount > 0
            ? String(c.approvedAmount)
            : '';
      let sum = 0;
      const baseNum = parseNumeric(baseRaw);
      if (baseNum !== null && baseNum >= 0) sum += baseNum;
      const extraLines = entry?.extraLines || [];
      for (const ln of extraLines) {
        const extraNum = parseNumeric(ln.sanctionAmount);
        if (extraNum !== null && extraNum >= 0) sum += extraNum;
      }
      return Math.round(sum * 100) / 100;
    },
    []
  );

  const enforceCombinedCap = useCallback(
    (
      triggerClaimId?: string,
      rowMapOverride?: Record<string, DcBillRowState>,
      excludedOverride?: string[],
      allowWhenSavedBill = false
    ): {
      keptClaims: ReimbursementClaim[];
      removedIds: string[];
      exceedsLimit: boolean;
      singleBillOver: boolean;
      totalAmount: number;
    } => {
      const rowMap = rowMapOverride ?? rows;
      const excludedArr = excludedOverride ?? excludedClaimIds;
      const excludedSet = new Set(excludedArr);
      const currentActive = sortedClaims.filter((c) => !excludedSet.has(c.id));

      const total = Math.round(
        currentActive.reduce(
          (acc, c) => acc + getClaimSanctionSum(c, rowMap),
          0
        ) * 100
      ) / 100;

      if (
        isSingleFocus ||
        isAboveSlabMode ||
        isLockedToSavedBill ||
        (activeDcBillId && !allowWhenSavedBill)
      ) {
        return {
          keptClaims: currentActive,
          removedIds: [],
          exceedsLimit: false,
          singleBillOver: false,
          totalAmount: total,
        };
      }

      if (total <= DC_BILL_COMBINED_CAP) {
        return {
          keptClaims: currentActive,
          removedIds: [],
          exceedsLimit: false,
          singleBillOver: false,
          totalAmount: total,
        };
      }

      // Single bill alone crosses Rs. 9,999 limit
      if (currentActive.length <= 1) {
        return {
          keptClaims: currentActive,
          removedIds: [],
          exceedsLimit: true,
          singleBillOver: true,
          totalAmount: total,
        };
      }

      // If a specific bill edit pushed the DC Bill over Rs. 9,999, peel that bill first
      const removedIds: string[] = [];
      let working = [...currentActive];

      if (triggerClaimId) {
        const trigIdx = working.findIndex((c) => c.id === triggerClaimId);
        if (trigIdx !== -1 && working.length > 1) {
          removedIds.push(triggerClaimId);
          working = working.filter((c) => c.id !== triggerClaimId);
        }
      }

      // Also ensure remaining cumulative total never exceeds Rs. 9,999 (always keep at least 1 bill)
      let running = 0;
      const finalKept: ReimbursementClaim[] = [];
      for (const c of working) {
        const amt = getClaimSanctionSum(c, rowMap);
        if (
          finalKept.length === 0 ||
          Math.round((running + amt) * 100) / 100 <= DC_BILL_COMBINED_CAP
        ) {
          finalKept.push(c);
          running = Math.round((running + amt) * 100) / 100;
        } else {
          removedIds.push(c.id);
        }
      }

      if (removedIds.length > 0) {
        const removedSerials = removedIds
          .map(
            (id) => sortedClaims.find((c) => c.id === id)?.serialNumber || id
          )
          .join(', ');
        setExcludedClaimIds((prev) => {
          const next = new Set(prev);
          removedIds.forEach((id) => next.add(id));
          return Array.from(next);
        });
        setQueuedNextDcClaimIds((prev) => {
          const next = new Set(prev);
          removedIds.forEach((id) => next.add(id));
          return Array.from(next);
        });
        setNotice(
          `Bill S.No ${removedSerials} removed because total crossed Rs. 9,999 limit and added to Next New DC Bill.`
        );
      }

      const finalSingleOver =
        finalKept.length === 1 &&
        getClaimSanctionSum(finalKept[0], rowMap) > DC_BILL_COMBINED_CAP;

      return {
        keptClaims: finalKept,
        removedIds,
        exceedsLimit: true,
        singleBillOver: finalSingleOver,
        totalAmount: total,
      };
    },
    [
      rows,
      excludedClaimIds,
      sortedClaims,
      isSingleFocus,
      isAboveSlabMode,
      isLockedToSavedBill,
      activeDcBillId,
      getClaimSanctionSum,
      DC_BILL_COMBINED_CAP,
    ]
  );

  useEffect(() => {
    if (
      !draftRestored ||
      isSingleFocus ||
      isAboveSlabMode ||
      isLockedToSavedBill ||
      activeDcBillId ||
      isEditingSanctionRef.current
    ) {
      return;
    }
    if (activeClaims.length <= 1) return;
    if (totals.sanctionTotal > DC_BILL_COMBINED_CAP) {
      enforceCombinedCap();
    }
  }, [
    draftRestored,
    isSingleFocus,
    isAboveSlabMode,
    isLockedToSavedBill,
    activeDcBillId,
    activeClaims.length,
    totals.sanctionTotal,
    DC_BILL_COMBINED_CAP,
    enforceCombinedCap,
  ]);

  const activeQueuedClaims = useMemo(() => {
    if (queuedNextDcClaimIds.length === 0) return [];
    const excludedSet = new Set(excludedClaimIds);
    const queuedSet = new Set(queuedNextDcClaimIds);
    return sortedClaims.filter((c) => queuedSet.has(c.id) && excludedSet.has(c.id));
  }, [queuedNextDcClaimIds, excludedClaimIds, sortedClaims]);

  const handleOpenNextDcBillWithQueued = () => {
    if (activeQueuedClaims.length === 0) return;
    const fyShort = getDcFinancialYearShort();
    const reserved = reservedBillNumbersKey
      ? reservedBillNumbersKey.split('|')
      : [];
    const combined: DcBillRecord[] = [
      ...savedBills,
      ...reserved.map(
        (num) =>
          ({
            id: `reserved_${num}`,
            dcBillNumber: num,
            dcBillSeq: 0,
            financialYearShort: fyShort,
          }) as DcBillRecord
      ),
    ];
    const next = computeNextDcBillNumber(combined);
    const keepIds = new Set(activeQueuedClaims.map((c) => c.id));
    const serialList = activeQueuedClaims
      .map((c) => c.serialNumber)
      .join(', ');

    setActiveDcBillId(null);
    setDcBillNumber(next.dcBillNumber);
    setDcBillSeq(next.dcBillSeq);
    setFinancialYearShort(next.financialYearShort);
    setBillDate(formatSlashDate());
    setExcludedClaimIds(
      sortedClaims.filter((c) => !keepIds.has(c.id)).map((c) => c.id)
    );
    setQueuedNextDcClaimIds([]);
    setCertifications('');
    setError(null);
    setNotice(
      `Opened Next New DC Bill ${next.dcBillNumber} with S.No ${serialList}.`
    );
  };

  const handleNewDcBill = () => {
    // Automatically carry any bill removed for exceeding Rs. 9,999 into the Next New DC Bill
    if (activeQueuedClaims.length > 0) {
      handleOpenNextDcBillWithQueued();
      return;
    }
    const fyShort = getDcFinancialYearShort();
    const reserved = reservedBillNumbersKey
      ? reservedBillNumbersKey.split('|')
      : [];
    const combined: DcBillRecord[] = [
      ...savedBills,
      ...reserved.map(
        (num) =>
          ({
            id: `reserved_${num}`,
            dcBillNumber: num,
            dcBillSeq: 0,
            financialYearShort: fyShort,
          }) as DcBillRecord
      ),
    ];
    const next = computeNextDcBillNumber(combined);
    setActiveDcBillId(null);
    setDcBillNumber(next.dcBillNumber);
    setDcBillSeq(next.dcBillSeq);
    setFinancialYearShort(next.financialYearShort);
    setBillDate(formatSlashDate());
    setRows({});
    setExcludedClaimIds([]);
    setQueuedNextDcClaimIds([]);
    setCertifications('');
    setError(null);
    setNotice(
      `Started new DC Bill ${next.dcBillNumber} / ಹೊಸ ಡಿ.ಸಿ. ಬಿಲ್ ಪ್ರಾರಂಭಿಸಲಾಗಿದೆ.`
    );
  };

  const handleSelectSavedBill = (billId: string) => {
    setError(null);
    setNotice(null);
    if (!billId) {
      handleNewDcBill();
      return;
    }
    const found = savedBills.find((b) => b.id === billId);
    if (!found) return;
    setActiveDcBillId(found.id);
    setDcBillNumber(found.dcBillNumber);
    setDcBillSeq(found.dcBillSeq);
    setFinancialYearShort(found.financialYearShort);
    setBillDate(found.billDate);
    setRows(parseDcRows(found.rowsJson));
    const savedIds = parseIncludedClaimIds(found.includedClaimIdsJson);
    if (savedIds) {
      const savedSet = new Set(savedIds);
      setExcludedClaimIds(
        sortedClaims.filter((c) => !savedSet.has(c.id)).map((c) => c.id)
      );
    } else {
      setExcludedClaimIds([]);
    }
    setCertifications(found.certifications || '');
    setNotice(`Loaded saved DC Bill ${found.dcBillNumber}.`);
  };

  const savingRef = React.useRef(false);

  const handleSave = async () => {
    if (saving || savingRef.current) return;
    setError(null);
    setNotice(null);
    if (!canSaveToCloud) {
      setError(
        'Your draft is kept on this device. Ask an administrator to grant VERIFIER or Admin role to save DC Bills to the cloud.'
      );
      return;
    }

    // Strictly block saving when below-Rs. 10,000 DC Bill crosses the Rs. 9,999 limit
    if (!isSingleFocus && !isAboveSlabMode && !isLockedToSavedBill) {
      const capCheck = enforceCombinedCap(undefined, rows, excludedClaimIds, true);
      if (capCheck.exceedsLimit || capCheck.totalAmount > DC_BILL_COMBINED_CAP) {
        if (capCheck.removedIds.length > 0) {
          const removedSerials = capCheck.removedIds
            .map(
              (id) => sortedClaims.find((c) => c.id === id)?.serialNumber || id
            )
            .join(', ');
          setError(
            `Cannot save DC Bill: Total (Rs. ${formatRs(capCheck.totalAmount)}) crossed the Rs. 9,999 limit. Removed S.No ${removedSerials} and added to Next New DC Bill. Review and save again.`
          );
        } else {
          setError(
            `Cannot save DC Bill: Total (Rs. ${formatRs(capCheck.totalAmount)}) exceeds the Rs. 9,999 limit for below-Rs. 10,000 DC Bills.`
          );
        }
        return;
      }
    }

    const includedForForward = sortedClaims.filter(
      (c) => !excludedClaimIds.includes(c.id)
    );
    const unapprovedAbove10k = includedForForward.filter(
      (c) => isAbove10kClaim(c) && !isMsSanctionApprovedForPayment(c)
    );
    if (unapprovedAbove10k.length > 0) {
      const pendingSerials = unapprovedAbove10k
        .map((c) => `S.No ${c.serialNumber}`)
        .join(', ');
      setError(
        `Cannot forward to Payment: ${pendingSerials} (> Rs. 10,000) require MS, ESI Hospital, Mysore approval with Return/Approved Date and Approved Amount (₹). Click "MS Sanction" to update.`
      );
      return;
    }

    const previewCount = includedForForward.length;
    const previewClaimTotal = sortedClaims
      .filter((c) => !excludedClaimIds.includes(c.id))
      .reduce((sum, c) => sum + (Number(c.claimedAmount) || 0), 0);
    const previewSanctionTotal = sortedClaims
      .filter((c) => !excludedClaimIds.includes(c.id))
      .reduce((sum, c) => sum + getClaimSanctionSum(c, rows), 0);

    // Check for duplicate Bill No. + Date entered twice inside this DC Bill statement
    const seenBillRefs = new Map<string, string>();
    const dupBillLabels: string[] = [];
    for (const c of includedForForward) {
      const rState = rows[c.id];
      const candidates = [
        { num: (rState?.billNumber ?? c.billNumber ?? '').trim(), dt: (rState?.billDate ?? '').trim() },
        ...((rState?.extraLines || []).map((ln) => ({
          num: (ln.billNumber || '').trim(),
          dt: (ln.billDate || '').trim(),
        }))),
      ];
      for (const item of candidates) {
        if (!item.num) continue;
        const refKey = `${item.num.toUpperCase()}|${item.dt}`;
        const prevSerial = seenBillRefs.get(refKey);
        if (prevSerial) {
          dupBillLabels.push(`${item.num}${item.dt ? ` (${item.dt})` : ''} on S.No ${prevSerial} & ${c.serialNumber}`);
        } else {
          seenBillRefs.set(refKey, c.serialNumber);
        }
      }
    }

    const confirmedForward = await confirmAction({
      tone: dupBillLabels.length > 0 ? 'danger' : 'forward',
      title:
        dupBillLabels.length > 0
          ? 'Duplicate Bill Number Found — Forward Anyway?'
          : 'Forward DC Bill to Payment?',
      message:
        dupBillLabels.length > 0
          ? `The same Bill Number appears more than once: ${dupBillLabels.slice(0, 3).join('; ')}. Please check before forwarding to avoid double payment.`
          : 'Confirm saving this DC Bill statement and forwarding these bills to Payment. The forwarded date will be recorded in MIS REPORT.',
      details: [
        { label: 'DC Bill No.', value: dcBillNumber || 'Auto' },
        { label: 'Date', value: billDate || '—' },
        { label: 'Bills Count', value: String(previewCount) },
        { label: 'Total Claim', value: `Rs. ${formatRs(previewClaimTotal)}` },
        {
          label: 'Total Sanction',
          value: `Rs. ${formatRs(previewSanctionTotal)}`,
        },
        ...(dupBillLabels.length > 0
          ? [{ label: 'Duplicate Refs', value: String(dupBillLabels.length) }]
          : []),
      ],
      confirmLabel:
        dupBillLabels.length > 0 ? 'Forward Anyway' : 'Forward to Payment',
    });
    if (!confirmedForward) return;

    const normalizedBillDate = finalizeSlashDateOnBlur(billDate);
    if (!/^\d{2}\/\d{2}\/\d{4}$/.test(normalizedBillDate)) {
      setError(
        'Please enter a valid DC Bill Date in DD/MM/YYYY format (e.g. 02/01/2027) before saving.'
      );
      return;
    }

    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      let saveNumber = dcBillNumber.trim();
      let saveSeq = dcBillSeq;
      let saveFy = financialYearShort;

      if (!activeDcBillId) {
        const latestBills = await fetchDcBills();
        const fyShort = getDcFinancialYearShort();
        const reserved = reservedBillNumbersKey
          ? reservedBillNumbersKey.split('|')
          : [];
        const existingNumbers = new Set([
          ...latestBills.map((b) => (b.dcBillNumber || '').trim()),
          ...reserved,
        ]);
        if (!saveNumber || existingNumbers.has(saveNumber)) {
          const combinedForSeq: DcBillRecord[] = [
            ...latestBills,
            ...reserved.map(
              (num) =>
                ({
                  id: `reserved_${num}`,
                  dcBillNumber: num,
                  dcBillSeq: 0,
                  financialYearShort: fyShort,
                }) as DcBillRecord
            ),
          ];
          const next = computeNextDcBillNumber(combinedForSeq);
          saveNumber = next.dcBillNumber;
          saveSeq = next.dcBillSeq;
          saveFy = next.financialYearShort;
          setDcBillNumber(saveNumber);
          setDcBillSeq(saveSeq);
          setFinancialYearShort(saveFy);
        }
      }

      const claimsToSave = activeClaims;
      const saveClaimTotal = Math.round(
        claimsToSave.reduce((acc, c) => acc + (Number(c.claimedAmount) || 0), 0) *
          100
      ) / 100;
      const saveSanctionTotal = Math.round(
        claimsToSave.reduce((acc, c) => acc + getClaimSanctionSum(c, rows), 0) *
          100
      ) / 100;
      const sanctionByClaimId: Record<string, number> = {};
      for (const c of claimsToSave) {
        const sum = getClaimSanctionSum(c, rows);
        if (sum > 0) {
          sanctionByClaimId[c.id] = sum;
        }
      }

      const savedId = await saveDcBill(
        {
          existingId: activeDcBillId,
          dcBillNumber: saveNumber,
          dcBillSeq: saveSeq,
          financialYearShort: saveFy,
          billDate: normalizedBillDate,
          splitColumns: [],
          rows: Object.fromEntries(
            claimsToSave.map((c) => {
              const extraLines = rows[c.id]?.extraLines;
              return [
                c.id,
                {
                  claimId: c.id,
                  sanctionAmount: getSanctionValue(c),
                  ipAltName: rows[c.id]?.ipAltName || '',
                  patientName: rows[c.id]?.patientName || '',
                  billNumber: rows[c.id]?.billNumber || '',
                  billDate: finalizeSlashDateOnBlur(rows[c.id]?.billDate || ''),
                  billTypeOverride: rows[c.id]?.billTypeOverride || '',
                  ...(extraLines && extraLines.length > 0
                    ? {
                        extraLines: extraLines.map((ln) => ({
                          ...ln,
                          billDate: finalizeSlashDateOnBlur(ln.billDate || ''),
                        })),
                      }
                    : {}),
                  splits: {},
                },
              ];
            })
          ),
          includedClaimIds: claimsToSave.map((c) => c.id),
          grossSanctionTotal: saveSanctionTotal,
          totalClaimedAmount: saveClaimTotal,
          certifications,
        },
        actor
      );
      setActiveDcBillId(savedId);
      const { count: fwdCount, forwardedAtIso } = await forwardClaimsToPayment({
        claims: claimsToSave,
        actor,
        dcBillNumber: saveNumber,
        sanctionByClaimId,
      });
      setJustForwardedToPaymentIds((prev) => {
        const next = new Set(prev);
        for (const c of claimsToSave) next.add(c.id);
        return next;
      });
      clearAfterForwardPreviewRef.current = true;
      await loadSavedBills();
      onCaseMutated();
      const fwdDateLabel = formatIsoTimestampDdMmYyyy(forwardedAtIso);
      setNotice(
        `DC Bill ${saveNumber} forwarded to Payment on ${fwdDateLabel}${fwdCount > 0 ? ` (${fwdCount} bill${fwdCount === 1 ? '' : 's'})` : ''}. Recorded in MIS REPORT — bills will clear from the active statement when you close preview.`
      );
      setShowPrintPreview(true);
    } catch (err) {
      setError(formatFriendlyError(err, 'Unable to save DC Bill.'));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const activeBillRecord = activeDcBillId
    ? savedBills.find((b) => b.id === activeDcBillId) || null
    : null;
  const canDeleteCurrent = Boolean(
    activeDcBillId &&
      canSaveToCloud &&
      (actor.role === 'admin' ||
        activeBillRecord?.createdByUid === actor.uid)
  );

  const handleDeleteCurrent = async () => {
    if (!canDeleteCurrent || !activeDcBillId) return;
    const ok = await confirmAction({
      tone: 'danger',
      title: 'Delete Saved DC Bill?',
      message:
        'This will permanently delete this saved DC Bill statement. Are you sure?',
      details: [
        { label: 'DC Bill No.', value: dcBillNumber || '—' },
        { label: 'Date', value: billDate || '—' },
      ],
      confirmLabel: 'Delete DC Bill',
    });
    if (!ok) return;
    setError(null);
    setNotice(null);
    setDeleting(true);
    try {
      const deletedNo = dcBillNumber;
      await deleteDcBill(activeDcBillId);
      const updatedList = savedBills.filter((b) => b.id !== activeDcBillId);
      setSavedBills(updatedList);
      const next = computeNextDcBillNumber(updatedList);
      setActiveDcBillId(null);
      setDcBillNumber(next.dcBillNumber);
      setDcBillSeq(next.dcBillSeq);
      setFinancialYearShort(next.financialYearShort);
      setBillDate(formatSlashDate());
      setRows({});
      setExcludedClaimIds([]);
      setCertifications('');
      onCaseMutated();
      setNotice(`Deleted DC Bill ${deletedNo}.`);
    } catch (err) {
      setError(formatFriendlyError(err, 'Unable to delete DC Bill.'));
    } finally {
      setDeleting(false);
    }
  };

  const isAbove10kPrintSet =
    isAboveSlabMode ||
    (focusClaim ? isAbove10kClaim(focusClaim) : false) ||
    activeClaims.some((c) => isAbove10kClaim(c));

  const availablePrintCopies = useMemo(() => {
    const copies: Array<{
      id: 'sanction' | 'payment' | 'office';
      shortLabel: string;
      badgeText: string;
    }> = [];
    if (isAbove10kPrintSet) {
      copies.push({
        id: 'sanction',
        shortLabel: 'Sanction (ESI Hospital Mysore)',
        badgeText:
          'COPY 1/3 · SANCTION COPY — MS, ESI HOSPITAL, MYSORE / ಮಂಜೂರಾತಿ ಪ್ರತಿ',
      });
      copies.push({
        id: 'payment',
        shortLabel: 'Payment Copy',
        badgeText: 'COPY 2/3 · PAYMENT COPY / ಪಾವತಿ ಪ್ರತಿ',
      });
      copies.push({
        id: 'office',
        shortLabel: 'Office Copy',
        badgeText: 'COPY 3/3 · OFFICE COPY / ಕಚೇರಿ ಪ್ರತಿ',
      });
    } else {
      copies.push({
        id: 'payment',
        shortLabel: 'Payment Copy',
        badgeText: 'COPY 1/2 · PAYMENT COPY / ಪಾವತಿ ಪ್ರತಿ',
      });
      copies.push({
        id: 'office',
        shortLabel: 'Office Copy',
        badgeText: 'COPY 2/2 · OFFICE COPY / ಕಚೇರಿ ಪ್ರತಿ',
      });
    }
    return copies;
  }, [isAbove10kPrintSet]);

  const effectiveCopyMode =
    printCopyMode === 'sanction' && !isAbove10kPrintSet ? 'all' : printCopyMode;

  const selectedPrintCopies = useMemo(
    () =>
      effectiveCopyMode === 'all'
        ? availablePrintCopies
        : availablePrintCopies.filter((cp) => cp.id === effectiveCopyMode),
    [availablePrintCopies, effectiveCopyMode]
  );

  const handlePrint = async () => {
    const paperLabel = printPaperSize.toUpperCase();
    const copySummary =
      effectiveCopyMode === 'all'
        ? isAbove10kPrintSet
          ? '3 Copies (Sanction · Payment · Office)'
          : '2 Copies (Payment · Office)'
        : selectedPrintCopies[0]?.shortLabel || '1 Copy';
    const ok = await confirmAction({
      tone: 'print',
      title: 'Print DC Bill Statement?',
      message: 'Confirm printing this DC Bill statement.',
      details: [
        { label: 'DC Bill No.', value: dcBillNumber || '—' },
        { label: 'Copies', value: copySummary },
        {
          label: 'Layout',
          value: `${paperLabel} (${printOrientation}${printDuplexEdge !== 'none' ? ` · ${getDuplexEdgeLabel(printDuplexEdge)}` : ''})`,
        },
      ],
      confirmLabel: 'Print DC Bill',
    });
    if (!ok) return;
    const previousTitle = document.title;
    const safeBillNo = (dcBillNumber || 'DC-Bill')
      .trim()
      .replace(/[\\/:*?"<>|]/g, '-');
    document.title = `DC Bill ${safeBillNo}`;

    const styleEl = document.createElement('style');
    styleEl.textContent = buildPrintPageStyle(
      printPaperSize,
      printOrientation,
      '8mm 5mm 6mm 5mm',
      7,
      printDuplexEdge
    );
    if (pageStyleRef.current) {
      pageStyleRef.current.remove();
    }
    document.head.appendChild(styleEl);
    pageStyleRef.current = styleEl;
    document.body.classList.add('printing-a4-dc-bill');

    const cleanup = () => {
      document.title = previousTitle;
      document.body.classList.remove('printing-a4-dc-bill');
      if (pageStyleRef.current) {
        pageStyleRef.current.remove();
        pageStyleRef.current = null;
      }
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.requestAnimationFrame(() => {
      window.print();
    });
  };

  const inputModeSelectValue = !nudiEnabled
    ? 'en'
    : nudiMode === 'kagapa'
      ? 'kagapa'
      : 'phonetic';

  const handleInputModeChange = (mode: string) => {
    if (mode === 'en') {
      setNudiEnabled(false);
    } else if (mode === 'kagapa') {
      setNudiEnabled(true);
      setNudiMode('kagapa');
    } else {
      setNudiEnabled(true);
      setNudiMode('phonetic');
    }
  };

  const isPortraitPrint = printOrientation === 'portrait';
  const printLayout = useMemo(
    () =>
      computeDcBillColumnWidths(
        activeClaims,
        rows,
        totals,
        getSanctionValue,
        getRowBillType,
        false
      ),
    [activeClaims, rows, totals, getSanctionValue, getRowBillType]
  );
  const screenLayout = useMemo(
    () =>
      computeDcBillColumnWidths(
        activeClaims,
        rows,
        totals,
        getSanctionValue,
        getRowBillType,
        true
      ),
    [activeClaims, rows, totals, getSanctionValue, getRowBillType]
  );
  const density = getPrintDensity(
    isPortraitPrint,
    activeClaims.length,
    printLayout.estimatedLines
  );

  const renderHeaderPair = (kn: string, en: string, isPrintView: boolean) => (
    <div className={isPrintView ? 'text-center leading-[1.12]' : 'leading-tight'}>
      <div
        className={
          isPrintView ? density.headerKn : 'text-[11px] font-semibold text-slate-900'
        }
      >
        {kn}
      </div>
      <div
        className={
          isPrintView ? density.headerEn : 'text-[10px] font-medium text-slate-600'
        }
      >
        {en}
      </div>
    </div>
  );

  const renderSheetContent = (isPrintView: boolean, copyBadgeText?: string) => (
    <div
      className={
        isPrintView
          ? `bg-white text-black font-sans w-full max-w-full tracking-[-0.01em] ${
              isPortraitPrint ? 'text-[7.8px] leading-[1.16]' : 'text-[8.8px] leading-[1.2]'
            }`
          : 'bg-white border border-slate-200 rounded-xl p-2.5 sm:p-6 text-slate-900 space-y-3 sm:space-y-5'
      }
    >
      {isPrintView && copyBadgeText && (
        <div className="flex justify-end mb-1">
          <span className="inline-block border border-black px-1.5 py-[1px] text-[7.5px] font-bold uppercase tracking-wide text-black bg-slate-100">
            {copyBadgeText}
          </span>
        </div>
      )}
      {/* Official Bilingual Office Address Header (Hidden in compact Easy Entry; shown in Table View, Format & Print) */}
      {(isPrintView || entryLayout !== 'cards') && (
        <div
          className={`flex items-center justify-center text-center ${
            isPrintView
              ? 'gap-2 pb-1 mb-1 border-b border-black'
              : 'gap-2 sm:gap-3 pb-2 sm:pb-3 border-b border-slate-300'
          }`}
        >
          <img
            src={OFFICE_INFO.logoPath}
            alt="ESIS Logo"
            referrerPolicy="no-referrer"
            className={`${
              isPrintView
                ? isPortraitPrint
                  ? 'w-7 h-7'
                  : 'w-8 h-8'
                : 'w-10 h-10 sm:w-14 sm:h-14'
            } object-contain shrink-0`}
          />
          <div
            className={
              isPrintView ? 'space-y-0 leading-[1.06] min-w-0' : 'space-y-0.5'
            }
          >
            <p
              className={`${
                isPrintView
                  ? isPortraitPrint
                    ? 'text-[7.5px] leading-[1.08]'
                    : 'text-[8.5px] leading-[1.1]'
                  : 'text-xs leading-tight'
              } font-bold ${isPrintView ? 'text-black' : 'text-teal-800'}`}
            >
              {KANNADA_OFFICE_INFO.government}
            </p>
            <p
              className={`${
                isPrintView
                  ? isPortraitPrint
                    ? 'text-[8.2px] leading-[1.08]'
                    : 'text-[9.2px] leading-[1.12]'
                  : 'text-sm leading-tight'
              } font-bold`}
            >
              {KANNADA_OFFICE_INFO.title} · {KANNADA_OFFICE_INFO.dispensary}
            </p>
            <p
              className={`${
                isPrintView
                  ? isPortraitPrint
                    ? 'text-[6.8px] leading-[1.08]'
                    : 'text-[7.5px] leading-[1.1]'
                  : 'text-xs leading-tight'
              } ${isPrintView ? 'text-black' : 'text-slate-600'}`}
            >
              {KANNADA_OFFICE_INFO.address}
            </p>
            <p
              className={`${
                isPrintView
                  ? isPortraitPrint
                    ? 'text-[7px] leading-[1.08] pt-[1px]'
                    : 'text-[8px] leading-[1.1] pt-[1px]'
                  : 'text-xs leading-tight pt-1'
              } font-semibold ${isPrintView ? 'text-black' : 'text-teal-800'}`}
            >
              {OFFICE_INFO.government}
            </p>
            <p
              className={`${
                isPrintView
                  ? isPortraitPrint
                    ? 'text-[7.5px] leading-[1.08]'
                    : 'text-[8.5px] leading-[1.1]'
                  : 'text-xs leading-tight'
              } font-bold tracking-tight uppercase`}
            >
              {OFFICE_INFO.title} {OFFICE_INFO.dispensary}
            </p>
            <p
              className={`${
                isPrintView
                  ? isPortraitPrint
                    ? 'text-[6.4px] leading-[1.06]'
                    : 'text-[7.2px] leading-[1.08]'
                  : 'text-[11px] leading-tight'
              } uppercase ${isPrintView ? 'text-black' : 'text-slate-500'}`}
            >
              {OFFICE_INFO.address}
            </p>
          </div>
        </div>
      )}

      {/* DC Bill Number & Automated Date Row */}
      <div
        className={
          isPrintView
            ? 'flex items-center justify-between gap-2 mb-1.5 pb-1 border-b border-black'
            : entryLayout === 'cards'
              ? 'grid grid-cols-2 sm:flex sm:items-center sm:justify-between gap-2.5 sm:gap-4 pb-2.5 border-b border-slate-200'
              : 'flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-4 pb-3 border-b border-slate-200'
        }
      >
        <div
          className={`min-w-0 ${
            isPrintView
              ? 'flex items-center justify-self-start gap-1'
              : entryLayout === 'cards'
                ? 'flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2'
                : 'flex items-center justify-self-start gap-2 justify-between sm:justify-start'
          }`}
        >
          <div className={isPrintView ? 'leading-[1.06]' : 'leading-tight shrink-0'}>
            <span
              className={`block font-bold ${
                isPrintView
                  ? isPortraitPrint
                    ? 'text-[6.5px]'
                    : 'text-[7.5px]'
                  : 'text-[11px] text-slate-800'
              }`}
            >
              ಡಿ.ಸಿ. ಬಿಲ್ ಸಂಖ್ಯೆ
            </span>
            <span
              className={`block font-bold uppercase tracking-wide ${
                isPrintView
                  ? isPortraitPrint
                    ? 'text-[6px]'
                    : 'text-[7px]'
                  : 'text-[10px] text-slate-500'
              }`}
            >
              DC BILL NUMBER
            </span>
          </div>
          {isPrintView ? (
            <span
              className={`font-mono tabular-nums font-bold whitespace-nowrap ${
                isPortraitPrint ? 'text-[8px]' : 'text-[9px]'
              }`}
            >
              : {dcBillNumber}
            </span>
          ) : (
            <input
              type="text"
              aria-label="DC Bill Number"
              value={dcBillNumber}
              onChange={(e) => setDcBillNumber(e.target.value)}
              className={`${
                entryLayout === 'cards' ? 'w-full sm:w-40' : 'w-36 sm:w-40'
              } px-2.5 py-1.5 text-sm font-mono font-bold bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:border-teal-700`}
            />
          )}
        </div>

        <div
          className={`min-w-0 ${
            isPrintView
              ? 'flex items-center justify-self-end gap-1'
              : entryLayout === 'cards'
                ? 'flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2'
                : 'flex items-center justify-self-end gap-2 justify-between sm:justify-end'
          }`}
        >
          <div className={`${isPrintView ? 'leading-[1.06] text-right' : 'leading-tight shrink-0 text-left sm:text-right'}`}>
            <span
              className={`block font-bold ${
                isPrintView
                  ? isPortraitPrint
                    ? 'text-[6.5px]'
                    : 'text-[7.5px]'
                  : 'text-[11px] text-slate-800'
              }`}
            >
              ದಿನಾಂಕ
            </span>
            <span
              className={`block font-bold uppercase tracking-wide ${
                isPrintView
                  ? isPortraitPrint
                    ? 'text-[6px]'
                    : 'text-[7px]'
                  : 'text-[10px] text-slate-500'
              }`}
            >
              DATE
            </span>
          </div>
          {isPrintView ? (
            <span
              className={`font-mono tabular-nums font-bold whitespace-nowrap ${
                isPortraitPrint ? 'text-[8px]' : 'text-[9px]'
              }`}
            >
              : {billDate}
            </span>
          ) : (
            <input
              type="text"
              inputMode="numeric"
              aria-label="DC Bill Date (dd/mm/yyyy)"
              value={billDate}
              onChange={(e) =>
                setBillDate((prev) =>
                  autoFormatSlashDateInput(e.target.value, prev).slice(0, 10)
                )
              }
              onBlur={() =>
                setBillDate((prev) => finalizeSlashDateOnBlur(prev).slice(0, 10))
              }
              placeholder="dd/mm/yyyy"
              maxLength={20}
              className={`${
                entryLayout === 'cards' ? 'w-full sm:w-40' : 'w-36 sm:w-40'
              } px-2.5 py-1.5 text-sm font-mono font-bold bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:border-teal-700`}
            />
          )}
        </div>
      </div>

      {isPrintView ? (
        <p
          className={`text-center font-bold ${
            isPortraitPrint
              ? 'text-[8.2px] leading-tight py-[2px] border-x border-t border-black bg-white text-black'
              : 'text-[9.2px] leading-tight py-[3px] border-x border-t border-black bg-white text-black'
          }`}
        >
          ವಿಮಾದಾರರಿಂದ ಪಡೆದಿರುವ ವೈದ್ಯಕೀಯ ವೆಚ್ಚ ಮರುಪಾವತಿ ಮಾಡಬೇಕಾದ ವಿವರಣೆ ಪಟ್ಟಿ.
        </p>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 py-0.5">
          {entryLayout === 'cards' ? (
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold text-slate-900 leading-tight">
                DC Bill Quick Entry
              </p>
              <p className="text-[11px] text-slate-500">
                Fill Bill No., Date &amp; Sanction Rs. — DC Bill format shows automatically when done.
              </p>
            </div>
          ) : (
            <p className="text-xs sm:text-sm font-bold text-slate-900">
              ವಿಮಾದಾರರಿಂದ ಪಡೆದಿರುವ ವೈದ್ಯಕೀಯ ವೆಚ್ಚ ಮರುಪಾವತಿ ಮಾಡಬೇಕಾದ ವಿವರಣೆ ಪಟ್ಟಿ.
            </p>
          )}
          <div className="no-print inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => setEntryLayout('cards')}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                entryLayout === 'cards'
                  ? 'bg-white text-teal-800 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Easy Entry</span>
            </button>
            <button
              type="button"
              onClick={() => setEntryLayout('table')}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                entryLayout === 'table'
                  ? 'bg-white text-teal-800 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>Table View</span>
            </button>
            <button
              type="button"
              onClick={() => setEntryLayout('format')}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                entryCompletion.allComplete
                  ? 'text-emerald-800 hover:bg-emerald-50'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>DC Bill Format</span>
              {entryCompletion.allComplete && (
                <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
              )}
            </button>
          </div>
        </div>
      )}

      {/* Fast Compact Card-Based Entry Mode (Screen Default) */}
      {!isPrintView && entryLayout === 'cards' ? (
        <div className="space-y-2.5 sm:space-y-3">
          {/* Progress & Quick Actions Strip */}
          {!loading && activeClaims.length > 0 && (
            <div
              className={`rounded-xl border p-2.5 sm:p-3 space-y-2 ${
                entryCompletion.allComplete
                  ? 'bg-emerald-50 border-emerald-300'
                  : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-bold ${
                      entryCompletion.allComplete
                        ? 'text-emerald-900'
                        : 'text-slate-900'
                    }`}
                  >
                    {entryCompletion.allComplete && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    )}
                    <span>
                      {entryCompletion.allComplete
                        ? `All ${entryCompletion.total} bill${entryCompletion.total === 1 ? '' : 's'} ready — Official DC Bill Format shown below`
                        : `Entry Progress: ${entryCompletion.completedCount} / ${entryCompletion.total} Ready`}
                    </span>
                  </span>
                  {entryCompletion.totalVoucherCount > entryCompletion.total && (
                    <span className="px-2 py-0.5 text-[10.5px] font-mono font-semibold rounded-full bg-teal-50 border border-teal-200 text-teal-800 whitespace-nowrap">
                      {entryCompletion.totalVoucherCount} vouchers
                    </span>
                  )}
                  {entryCompletion.incompleteVoucherCount > 0 && (
                    <span className="px-2 py-0.5 text-[10.5px] font-semibold rounded-full bg-amber-50 border border-amber-300 text-amber-900 whitespace-nowrap inline-flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                      {entryCompletion.incompleteVoucherCount} incomplete voucher
                      {entryCompletion.incompleteVoucherCount === 1 ? '' : 's'}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {entryCompletion.emptySanctionCount > 0 && (
                    <button
                      type="button"
                      onClick={handleFillAllEmptyFullClaims}
                      className="px-2.5 py-1 text-[11px] font-semibold text-teal-800 bg-white border border-teal-300 rounded-lg hover:bg-teal-50 inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <Zap className="w-3 h-3" />
                      <span>
                        Fill Full Claim ({entryCompletion.emptySanctionCount})
                      </span>
                    </button>
                  )}

                  {activeClaims.length > 1 && (
                    <button
                      type="button"
                      onClick={
                        collapsedClaimIds.length >= activeClaims.length
                          ? handleExpandAllCards
                          : handleCollapseAllCards
                      }
                      className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap"
                    >
                      {collapsedClaimIds.length >= activeClaims.length
                        ? 'Expand All'
                        : 'Collapse All'}
                    </button>
                  )}

                  {!entryCompletion.allComplete &&
                    entryCompletion.completedCount < entryCompletion.total && (
                      <button
                        type="button"
                        onClick={handleJumpToNextIncomplete}
                        className="px-2.5 py-1 text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100 inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <ArrowDown className="w-3 h-3" />
                        <span>Next Incomplete</span>
                      </button>
                    )}

                  {entryCompletion.allComplete && (
                    <button
                      type="button"
                      onClick={scrollToAutoFormat}
                      className="px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <FileText className="w-3 h-3" />
                      <span>View DC Bill Format</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="w-full h-1.5 bg-white/80 border border-slate-200/70 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    entryCompletion.allComplete
                      ? 'bg-emerald-600'
                      : 'bg-teal-600'
                  }`}
                  style={{ width: `${entryCompletion.percent}%` }}
                />
              </div>
            </div>
          )}

          {loading ? (
            <div className="border border-slate-200 rounded-xl bg-slate-50/60 p-8 text-center text-xs text-slate-500">
              Loading received bills / ಸ್ವೀಕೃತ ಬಿಲ್‌ಗಳು ಲೋಡ್ ಆಗುತ್ತಿವೆ...
            </div>
          ) : activeClaims.length === 0 ? (
            <div className="border border-dashed border-slate-300 rounded-xl bg-slate-50/60 p-8 text-center text-xs text-slate-600 space-y-1">
              <p className="font-semibold text-slate-800">
                {isAboveSlabMode
                  ? 'No bills above Rs. 10,000 forwarded to DC Bill yet.'
                  : 'No eligible bills (Rs. 10,000 & below) forwarded to DC Bill yet.'}
              </p>
              <p className="text-[11px] text-slate-500">
                Forward verified bills from the Verify Queue to show them in DC Bill format.
              </p>
              {!isAboveSlabMode && aboveLimitCount > 0 && (
                <p className="text-[11px] text-amber-800">
                  ({aboveLimitCount} bill{aboveLimitCount === 1 ? '' : 's'} above Rs. 10,000 available in Above Rs. 10,000 tab)
                </p>
              )}
              {isAboveSlabMode && belowLimitCount > 0 && (
                <p className="text-[11px] text-teal-800">
                  ({belowLimitCount} bill{belowLimitCount === 1 ? '' : 's'} ≤ Rs. 10,000 available in Rs. 10,000 &amp; Below tab)
                </p>
              )}
            </div>
          ) : (
            activeClaims.map((c, idx) => {
              const sancVal = getSanctionValue(c);
              const sancNum = parseNumeric(sancVal);
              const relEn = c.patientRelation || 'Self';
              const relKn = RELATION_KN_MAP[relEn] || relEn;
              const btEn = getRowBillType(c);
              const ipAltName = rows[c.id]?.ipAltName || '';
              const patientNameVal =
                rows[c.id]?.patientName !== undefined
                  ? rows[c.id].patientName || ''
                  : relEn === 'Self'
                    ? c.insuredFullName
                    : '';
              const billNumberVal =
                rows[c.id]?.billNumber !== undefined
                  ? rows[c.id].billNumber || ''
                  : c.billNumber || '';
              const billDateVal = rows[c.id]?.billDate || '';
              const extraLines = rows[c.id]?.extraLines || [];
              const groupSanctionSum =
                (sancNum !== null && sancNum >= 0 ? sancNum : 0) +
                extraLines.reduce((acc, ln) => {
                  const n = parseNumeric(ln.sanctionAmount);
                  return acc + (n !== null && n >= 0 ? n : 0);
                }, 0);
              const status = entryCompletion.byId[c.id] || {
                complete: false,
                missing: ['Bill No.', 'Date', 'Sanction'],
              };
              const isCollapsed = collapsedClaimIds.includes(c.id);
              const isLastCard = idx === activeClaims.length - 1;

              return (
                <div
                  id={`dc-entry-card-${c.id}`}
                  key={`card-${c.id}`}
                  className={`bg-white border rounded-xl overflow-hidden shadow-xs transition-colors ${
                    status.complete
                      ? 'border-emerald-300'
                      : 'border-slate-300'
                  }`}
                >
                  {/* Card Header Summary Strip (tap to collapse/expand) */}
                  <div
                    className={`px-3 py-2 flex items-start sm:items-center justify-between gap-2 ${
                      status.complete ? 'bg-emerald-50/70' : 'bg-slate-50'
                    } ${isCollapsed ? '' : 'border-b border-slate-200'}`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleCardCollapsed(c.id)}
                      className="flex items-start sm:items-center gap-2 min-w-0 flex-1 text-left"
                    >
                      <span
                        className={`w-6 h-6 rounded-md text-white text-[11px] font-mono font-bold flex items-center justify-center shrink-0 mt-0.5 sm:mt-0 ${
                          status.complete ? 'bg-emerald-700' : 'bg-teal-700'
                        }`}
                      >
                        {status.complete ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          idx + 1
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px]">
                          <span className="font-mono font-bold text-slate-900">
                            {c.serialNumber}
                          </span>
                          <span className="font-mono text-slate-500">
                            · IP {c.insuredNumber}
                          </span>
                          {status.complete ? (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-800">
                              Ready
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-800">
                              Need: {status.missing.join(', ')}
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-semibold text-slate-900 truncate leading-snug">
                          {c.insuredFullName}
                          <span className="ml-1.5 text-[10.5px] font-normal text-slate-500">
                            ({relEn})
                          </span>
                        </p>
                        {isCollapsed && (
                          <p className="text-[11px] font-mono text-slate-600 truncate mt-0.5">
                            {billNumberVal || '—'} · {billDateVal || '—'} · {btEn} ·{' '}
                            <strong className="text-teal-900">
                              Sanction Rs. {formatRs(groupSanctionSum)}
                            </strong>
                          </p>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <div className="text-right pr-1">
                        <span className="block text-[9.5px] font-medium text-slate-500 leading-none">
                          Claim
                        </span>
                        <span className="text-xs font-mono font-bold text-slate-900 tabular-nums">
                          ₹{formatRs(c.claimedAmount)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleCardCollapsed(c.id)}
                        aria-label={
                          isCollapsed
                            ? `Expand ${c.serialNumber}`
                            : `Collapse ${c.serialNumber}`
                        }
                        className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-white/80 rounded-lg"
                      >
                        {isCollapsed ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronUp className="w-4 h-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleClaimIncluded(c.id)}
                        title="Exclude row from this DC Bill"
                        aria-label={`Exclude ${c.serialNumber}`}
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Card Body — Compact 2-Column Mobile & Desktop Entry Fields */}
                  {!isCollapsed && (
                    <div className="p-2.5 sm:p-3.5 space-y-2.5">
                      {/* Names Row */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <label className="block min-w-0">
                          <span className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">
                            {hasKannadaChars(c.insuredFullName)
                              ? 'IP Name (English)'
                              : 'ಕನ್ನಡ ಹೆಸರು (Bilingual IP Name)'}
                          </span>
                          <NudiInput
                            type="text"
                            aria-label={`Bilingual IP Name for ${c.serialNumber}`}
                            value={ipAltName}
                            onValueChange={(val) => updateIpAltName(c.id, val)}
                            placeholder={
                              hasKannadaChars(c.insuredFullName)
                                ? 'Enter English name'
                                : 'ಕನ್ನಡ ಹೆಸರು (Nudi 6)'
                            }
                            className="w-full px-2.5 py-1.5 text-xs sm:text-sm bg-slate-50/70 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                          />
                        </label>

                        <label className="block min-w-0">
                          <span className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">
                            Patient&apos;s Name ·{' '}
                            <span className="font-normal text-slate-500">
                              {relKn} / {relEn}
                            </span>
                          </span>
                          <NudiInput
                            type="text"
                            aria-label={`Patient name for ${c.serialNumber}`}
                            value={patientNameVal}
                            onValueChange={(val) => updatePatientName(c.id, val)}
                            placeholder="Enter patient name"
                            className="w-full px-2.5 py-1.5 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                          />
                        </label>
                      </div>

                      {/* Core Entry Fields — 2 columns even on mobile for fast scrolling */}
                      <div className="grid grid-cols-2 lg:grid-cols-12 gap-2 pt-1.5 border-t border-slate-100">
                        <label className="block lg:col-span-3 min-w-0">
                          <span className="block text-[10.5px] font-semibold text-slate-700 mb-0.5">
                            Bill No. <span className="text-red-600">*</span>
                          </span>
                          <input
                            type="text"
                            aria-label={`Bill Number for ${c.serialNumber}`}
                            value={billNumberVal}
                            onChange={(e) =>
                              updateBillNumber(c.id, e.target.value)
                            }
                            placeholder="e.g. INV-123"
                            maxLength={60}
                            className="w-full px-2.5 py-1.5 text-xs sm:text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                          />
                        </label>

                        <label className="block lg:col-span-3 min-w-0">
                          <span className="block text-[10.5px] font-semibold text-slate-700 mb-0.5">
                            Bill Date <span className="text-red-600">*</span>
                          </span>
                          <input
                            type="text"
                            inputMode="numeric"
                            aria-label={`Bill Date for ${c.serialNumber}`}
                            value={billDateVal}
                            onChange={(e) =>
                              updateBillDate(c.id, e.target.value)
                            }
                            onBlur={() => finalizeRowBillDate(c.id)}
                            placeholder="dd/mm/yyyy"
                            maxLength={20}
                            className="w-full px-2.5 py-1.5 text-xs sm:text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                          />
                        </label>

                        <label className="block lg:col-span-3 min-w-0">
                          <span className="block text-[10.5px] font-semibold text-slate-700 mb-0.5">
                            Bill Type
                          </span>
                          <select
                            aria-label={`Bill Type for ${c.serialNumber}`}
                            value={btEn}
                            onChange={(e) =>
                              updateBillTypeOverride(c.id, e.target.value)
                            }
                            className="w-full px-2 py-1.5 text-xs sm:text-sm font-medium bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                          >
                            {!BILL_TYPE_OPTIONS.includes(
                              btEn as (typeof BILL_TYPE_OPTIONS)[number]
                            ) && <option value={btEn}>{btEn}</option>}
                            {BILL_TYPE_OPTIONS.map((bt) => (
                              <option key={bt} value={bt}>
                                {BILL_TYPE_KN_MAP[bt]} / {bt}
                              </option>
                            ))}
                          </select>
                        </label>

                        <div className="lg:col-span-3 min-w-0">
                          <div className="flex items-center justify-between gap-1 mb-0.5">
                            <span className="text-[10.5px] font-semibold text-teal-800 truncate">
                              Sanction Rs. <span className="text-red-600">*</span>
                            </span>
                            {(Number(c.claimedAmount) || 0) > 0 && (
                              <button
                                type="button"
                                onClick={() => handleFillSingleFullClaim(c)}
                                title={`Copy full claim Rs. ${formatRs(c.claimedAmount)}`}
                                className="px-1.5 py-0 text-[10px] font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded shrink-0"
                              >
                                = Claim
                              </button>
                            )}
                            {(() => {
                              const ms = isAbove10kClaim(c) ? parseMsSanction(c) : null;
                              if (!ms || ms.status !== 'approved' || !(ms.approvedAmount > 0)) {
                                return null;
                              }
                              return (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateSanctionAmount(c.id, ms.approvedAmount.toFixed(2))
                                  }
                                  title={`Use MS, ESI Hospital Mysore approved amount Rs. ${formatRs(ms.approvedAmount)}`}
                                  className="px-1.5 py-0 text-[10px] font-semibold text-emerald-900 bg-emerald-100 hover:bg-emerald-200 border border-emerald-300 rounded shrink-0"
                                >
                                  = MS ₹
                                </button>
                              );
                            })()}
                          </div>
                          <input
                            type="text"
                            inputMode="decimal"
                            aria-label={`Sanction Amount for ${c.serialNumber}`}
                            value={sancVal}
                            onFocus={() => {
                              isEditingSanctionRef.current = true;
                            }}
                            onChange={(e) =>
                              updateSanctionAmount(c.id, e.target.value)
                            }
                            onBlur={() => {
                              isEditingSanctionRef.current = false;
                              enforceCombinedCap(c.id);
                            }}
                            placeholder="0.00"
                            className="w-full px-2.5 py-1.5 text-right text-xs sm:text-sm font-mono tabular-nums font-bold text-teal-950 bg-teal-50/40 border border-teal-300 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-600/25 focus:border-teal-700"
                          />
                          {(() => {
                            const ms = isAbove10kClaim(c) ? parseMsSanction(c) : null;
                            if (!ms || ms.status !== 'approved' || !(ms.approvedAmount > 0)) {
                              return null;
                            }
                            const cur = parseFloat(String(sancVal || '').replace(/[^0-9.]/g, ''));
                            if (!Number.isFinite(cur) || Math.abs(cur - ms.approvedAmount) < 0.01) {
                              return (
                                <div className="mt-0.5 text-[10px] font-medium text-emerald-800 text-right">
                                  Matches MS ₹{formatRs(ms.approvedAmount)} ({formatIsoDdMmYyyy(ms.returnDateIso)})
                                </div>
                              );
                            }
                            return (
                              <div className="mt-0.5 text-[10px] font-semibold text-amber-900 bg-amber-50 border border-amber-300 rounded px-1.5 py-0.5 text-right">
                                Differs from MS Approved ₹{formatRs(ms.approvedAmount)} ({formatIsoDdMmYyyy(ms.returnDateIso)})
                              </div>
                            );
                          })()}
                        </div>
                      </div>

                      {/* Additional Sub-Bills Below */}
                      {extraLines.length > 0 && (
                        <div className="space-y-2 pt-1.5 border-t border-dashed border-slate-300">
                          {extraLines.map((ln, lnIdx) => {
                            const lnNoMissing = !(ln.billNumber || '').trim();
                            const lnDateMissing = (ln.billDate || '').trim().length < 6;
                            const lnSancVal = parseNumeric(ln.sanctionAmount);
                            const lnSancMissing = lnSancVal === null || lnSancVal <= 0;
                            const lnMissingParts: string[] = [];
                            if (lnNoMissing) lnMissingParts.push('Bill No.');
                            if (lnDateMissing) lnMissingParts.push('Date');
                            if (lnSancMissing) lnMissingParts.push('Sanction');
                            const lnIncomplete = lnMissingParts.length > 0;
                            return (
                            <div
                              key={`card-extra-${c.id}-${ln.id}`}
                              className={`p-2.5 rounded-lg space-y-1.5 border ${
                                lnIncomplete
                                  ? 'bg-amber-50/40 border-amber-300'
                                  : 'bg-slate-50/90 border-slate-200'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-[10.5px] font-semibold text-slate-700">
                                    Sub-Bill #{lnIdx + 2}
                                  </span>
                                  {lnIncomplete && (
                                    <span className="text-[10px] font-semibold text-amber-800">
                                      · Missing: {lnMissingParts.join(', ')}
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => removeExtraLine(c.id, ln.id)}
                                  title="Remove this extra row"
                                  aria-label={`Remove extra row ${lnIdx + 1} for ${c.serialNumber}`}
                                  className="px-1.5 py-0.5 text-[10.5px] font-medium text-red-600 hover:bg-red-50 rounded inline-flex items-center gap-0.5"
                                >
                                  <X className="w-3 h-3" />
                                  <span>Remove</span>
                                </button>
                              </div>
                              <div className="grid grid-cols-2 lg:grid-cols-12 gap-2">
                                <label className="block lg:col-span-3 min-w-0">
                                  <span className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                    Bill No.
                                  </span>
                                  <input
                                    type="text"
                                    aria-label={`Additional Bill Number ${lnIdx + 1} for ${c.serialNumber}`}
                                    value={ln.billNumber || ''}
                                    onChange={(e) =>
                                      updateExtraLine(c.id, ln.id, {
                                        billNumber: e.target.value,
                                      })
                                    }
                                    placeholder="Bill No."
                                    maxLength={60}
                                    className={`w-full px-2 py-1.5 text-xs sm:text-sm font-mono bg-white border rounded-lg focus:outline-none focus:border-teal-700 ${
                                      lnNoMissing ? 'border-amber-400' : 'border-slate-300'
                                    }`}
                                  />
                                </label>
                                <label className="block lg:col-span-3 min-w-0">
                                  <span className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                    Bill Date
                                  </span>
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    aria-label={`Additional Bill Date ${lnIdx + 1} for ${c.serialNumber}`}
                                    value={ln.billDate || ''}
                                    onChange={(e) =>
                                      updateExtraLine(c.id, ln.id, {
                                        billDate: e.target.value,
                                      })
                                    }
                                    onBlur={() =>
                                      finalizeExtraLineDate(c.id, ln.id)
                                    }
                                    placeholder="dd/mm/yyyy"
                                    maxLength={20}
                                    className={`w-full px-2 py-1.5 text-xs sm:text-sm font-mono bg-white border rounded-lg focus:outline-none focus:border-teal-700 ${
                                      lnDateMissing ? 'border-amber-400' : 'border-slate-300'
                                    }`}
                                  />
                                </label>
                                <label className="block lg:col-span-3 min-w-0">
                                  <span className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                    Bill Type
                                  </span>
                                  <select
                                    aria-label={`Additional Bill Type ${lnIdx + 1} for ${c.serialNumber}`}
                                    value={ln.billType}
                                    onChange={(e) =>
                                      updateExtraLine(c.id, ln.id, {
                                        billType: e.target.value,
                                      })
                                    }
                                    className="w-full px-2 py-1.5 text-xs sm:text-sm font-medium bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-teal-700"
                                  >
                                    <option value="">— Select —</option>
                                    {BILL_TYPE_OPTIONS.map((bt) => (
                                      <option key={bt} value={bt}>
                                        {BILL_TYPE_KN_MAP[bt]} / {bt}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                                <label className="block lg:col-span-3 min-w-0">
                                  <span className="block text-[10px] font-semibold text-teal-800 mb-0.5">
                                    Sanction Rs.
                                  </span>
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    aria-label={`Additional Sanction Amount ${lnIdx + 1} for ${c.serialNumber}`}
                                    value={ln.sanctionAmount}
                                    onFocus={() => {
                                      isEditingSanctionRef.current = true;
                                    }}
                                    onChange={(e) =>
                                      updateExtraLine(c.id, ln.id, {
                                        sanctionAmount: e.target.value,
                                      })
                                    }
                                    onBlur={() => {
                                      isEditingSanctionRef.current = false;
                                      enforceCombinedCap(c.id);
                                    }}
                                    placeholder="0.00"
                                    className={`w-full px-2 py-1.5 text-right text-xs sm:text-sm font-mono tabular-nums font-bold text-teal-950 bg-white border rounded-lg focus:outline-none focus:border-teal-700 ${
                                      lnSancMissing ? 'border-amber-400' : 'border-teal-300'
                                    }`}
                                  />
                                </label>
                              </div>
                            </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Card Footer Actions */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => addExtraLineBelow(c.id)}
                            disabled={extraLines.length >= 29}
                            className="text-[11px] font-semibold text-teal-700 hover:text-teal-900 inline-flex items-center gap-1 disabled:opacity-40"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Add Sub-Bill</span>
                          </button>
                          {(extraLines.length > 0 || isAboveSlabMode) && (
                            <span className="text-[10.5px] font-mono font-semibold text-slate-600 bg-slate-100 border border-slate-200 rounded px-1.5 py-0.5">
                              {1 + extraLines.length} / 30 vouchers
                            </span>
                          )}
                          {extraLines.length > 0 && (
                            <span className="text-[11px] font-mono font-bold text-teal-900 bg-teal-50 border border-teal-200 rounded px-2 py-0.5">
                              Total: ₹{formatRs(groupSanctionSum)}
                            </span>
                          )}
                        </div>

                        {(!isLastCard || entryCompletion.allComplete) && (
                          <button
                            type="button"
                            onClick={() => handleDoneAndNextCard(c.id, idx)}
                            className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg inline-flex items-center gap-1 whitespace-nowrap ${
                              !isLastCard
                                ? 'bg-slate-900 text-white hover:bg-slate-800'
                                : 'bg-emerald-700 text-white hover:bg-emerald-800'
                            }`}
                          >
                            <span>
                              {!isLastCard
                                ? 'Next Bill'
                                : 'View DC Bill Format'}
                            </span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}

          {/* Compact Grand Totals Bar */}
          <div className="bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-900">
              Grand Total · {activeClaims.length} bill
              {activeClaims.length === 1 ? '' : 's'}
              {entryCompletion.totalVoucherCount > activeClaims.length
                ? ` (${entryCompletion.totalVoucherCount} vouchers)`
                : ''}
            </span>
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
              <span className="text-slate-600">
                Claim:{' '}
                <strong className="text-slate-900">
                  Rs. {formatRs(totals.claimTotal)}
                </strong>
              </span>
              {totals.claimTotal > totals.sanctionTotal &&
                totals.sanctionTotal > 0 && (
                  <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-300 text-amber-900 font-semibold">
                    Diff: Rs.{' '}
                    {formatRs(
                      Math.round((totals.claimTotal - totals.sanctionTotal) * 100) /
                        100
                    )}
                  </span>
                )}
              <span className="px-2.5 py-1 rounded-lg bg-teal-700 text-white font-bold">
                Sanction: Rs. {formatRs(totals.sanctionTotal)}
              </span>
            </div>
          </div>

          {/* Collapsible Optional Remarks (keeps official footer tucked away while typing) */}
          <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => setShowOptionalRemarks((prev) => !prev)}
              className="w-full px-3.5 py-2 flex items-center justify-between gap-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <span>
                Additional Remarks / Certifications (Optional)
                {certifications.trim() ? ' · Added' : ''}
              </span>
              {showOptionalRemarks ? (
                <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
              )}
            </button>
            {showOptionalRemarks && (
              <div className="px-3.5 pb-3 pt-1 border-t border-slate-100 space-y-1.5">
                <div className="flex justify-end">
                  <span className="text-[11px] font-medium text-teal-700">
                    {nudiEnabled
                      ? `Nudi 6.0 (${nudiMode === 'kagapa' ? 'KaGaPa' : 'Phonetic'}) Active`
                      : 'English Entry Mode'}
                  </span>
                </div>
                <NudiTextarea
                  rows={2}
                  aria-label="Additional Certifications"
                  value={certifications}
                  onValueChange={setCertifications}
                  placeholder="Optional extra note printed below point 3…"
                  className="w-full px-3 py-2 text-xs bg-slate-50/60 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 leading-relaxed"
                />
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Auto-Fit & Auto-Wrap Bilingual DC Bill Table (Print exact + Optional Screen Table View) */
        <div className="w-full max-w-full overflow-x-auto">
          <table
            className={`w-full table-fixed border-collapse ${
              isPrintView ? density.bodyText : 'min-w-[1140px] text-left text-xs'
            }`}
          >
          <colgroup>
            {(isPrintView ? printLayout.colWidths : screenLayout.colWidths).map(
              (pct, idx) => (
                <col key={`core-${idx}`} style={{ width: `${pct.toFixed(2)}%` }} />
              )
            )}
            {!isPrintView && (
              <col style={{ width: `${screenLayout.actionWidth.toFixed(2)}%` }} />
            )}
          </colgroup>
          <thead>
            <tr
              className={
                isPrintView
                  ? 'bg-neutral-100 text-black'
                  : 'bg-slate-50 text-slate-800'
              }
            >
              <th
                className={`border whitespace-normal break-words [overflow-wrap:anywhere] ${
                  isPrintView
                    ? `border-black ${density.headPad} text-center align-middle`
                    : 'border-slate-300 px-1.5 py-2 text-center align-middle'
                }`}
              >
                {renderHeaderPair('ಕ್ರ.ಸಂ.', 'Sl. No.', isPrintView)}
              </th>
              <th
                className={`border whitespace-normal break-words [overflow-wrap:anywhere] ${
                  isPrintView
                    ? `border-black ${density.headPad} text-center align-middle`
                    : 'border-slate-300 px-1.5 py-2 text-center align-middle'
                }`}
              >
                {renderHeaderPair(
                  'ಸ್ವೀಕೃತಿ ಕ್ರ.ಸಂ. & ದಿನಾಂಕ',
                  'Bill Rec. Sl. No. & Date',
                  isPrintView
                )}
              </th>
              <th
                className={`border whitespace-normal break-words [overflow-wrap:anywhere] ${
                  isPrintView
                    ? `border-black ${density.headPad} text-center align-middle`
                    : 'border-slate-300 px-1.5 py-2 text-center align-middle'
                }`}
              >
                {renderHeaderPair(
                  'ವಿಮಾ ಸಂಖ್ಯೆ (IP) & ಹೆಸರು',
                  'IP Number & IP Name',
                  isPrintView
                )}
              </th>
              <th
                className={`border whitespace-normal break-words [overflow-wrap:anywhere] ${
                  isPrintView
                    ? `border-black ${density.headPad} text-center align-middle`
                    : 'border-slate-300 px-1.5 py-2 text-center align-middle'
                }`}
              >
                {renderHeaderPair(
                  'ರೋಗಿಯ ಹೆಸರು ಮತ್ತು ಸಂಬಂಧ',
                  "Patient's Name and Relationship",
                  isPrintView
                )}
              </th>
              <th
                className={`border whitespace-normal break-words [overflow-wrap:anywhere] ${
                  isPrintView
                    ? `border-black ${density.headPad} text-center align-middle`
                    : 'border-slate-300 px-1.5 py-2 text-right align-middle'
                }`}
              >
                {renderHeaderPair(
                  'ಕ್ಲೈಮ್ ಮೊತ್ತ (ರೂ.)',
                  'Claim Amt. (Rs.)',
                  isPrintView
                )}
              </th>
              <th
                className={`border whitespace-normal break-words [overflow-wrap:anywhere] ${
                  isPrintView
                    ? `border-black ${density.headPad} text-center align-middle`
                    : 'border-slate-300 px-1.5 py-2 text-center align-middle'
                }`}
              >
                {renderHeaderPair(
                  'ಬಿಲ್ ಸಂಖ್ಯೆ ಮತ್ತು ದಿನಾಂಕ',
                  'Bill Number and Date',
                  isPrintView
                )}
              </th>
              <th
                className={`border whitespace-normal break-words [overflow-wrap:anywhere] ${
                  isPrintView
                    ? `border-black ${density.headPad} text-center align-middle`
                    : 'border-slate-300 px-1.5 py-1.5 text-center align-middle'
                }`}
              >
                {renderHeaderPair('ಬಿಲ್ ವಿಧ', 'Bill Type', isPrintView)}
              </th>
              <th
                className={`border whitespace-normal break-words [overflow-wrap:anywhere] ${
                  isPrintView
                    ? `border-black ${density.headPad} text-center align-middle`
                    : 'border-slate-300 px-1.5 py-1.5 text-right align-middle'
                }`}
              >
                {renderHeaderPair(
                  'ಮಂಜೂರಾತಿ ಮೊತ್ತ (ರೂ.)',
                  'Sanction Amt. (Rs.)',
                  isPrintView
                )}
              </th>
              <th
                className={`border whitespace-normal break-words [overflow-wrap:anywhere] ${
                  isPrintView
                    ? `border-black ${density.headPad} text-center align-middle`
                    : 'border-slate-300 px-1.5 py-1.5 text-right align-middle'
                }`}
              >
                {renderHeaderPair(
                  'ನಿವ್ವಳ ಮೊತ್ತ (ರೂ.)',
                  'NET AMOUNT (Rs.)',
                  isPrintView
                )}
              </th>
              {!isPrintView && (
                <th className="border border-slate-300 px-1 py-2 text-center align-middle">
                  <span className="sr-only">Actions</span>
                </th>
              )}
            </tr>
            <tr
              className={
                isPrintView
                  ? 'bg-neutral-50 text-black'
                  : 'bg-slate-100/80 text-slate-700'
              }
            >
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => (
                <th
                  key={`col-num-${num}`}
                  scope="col"
                  className={`border font-mono tabular-nums text-center align-middle ${
                    isPrintView
                      ? `border-black ${density.colNumPad} ${density.colNumText}`
                      : 'border-slate-300 px-1.5 py-1 text-[11px] font-bold'
                  }`}
                >
                  {num}
                </th>
              ))}
              {!isPrintView && (
                <th className="border border-slate-300 px-1.5 py-1" />
              )}
            </tr>
          </thead>

          <tbody>
            {!isPrintView && loading ? (
              <tr>
                <td
                  colSpan={10}
                  className="border border-slate-300 p-6 text-center text-slate-500"
                >
                  Loading received bills / ಸ್ವೀಕೃತ ಬಿಲ್‌ಗಳು ಲೋಡ್ ಆಗುತ್ತಿವೆ...
                </td>
              </tr>
            ) : activeClaims.length === 0 ? (
              <tr>
                <td
                  colSpan={isPrintView ? 9 : 10}
                  className={`border ${
                    isPrintView
                      ? 'border-black p-4'
                      : 'border-slate-300 p-6 text-slate-500'
                  } text-center`}
                >
                  {isAboveSlabMode
                    ? 'No bills above Rs. 10,000 forwarded to DC Bill yet.'
                    : 'No eligible bills (Rs. 10,000 & below) forwarded to DC Bill yet.'}
                  <br />
                  <span className="text-[11px]">
                    Forward verified bills from the Verify Queue to show them in DC Bill format.
                  </span>
                  {!isAboveSlabMode && aboveLimitCount > 0 && (
                    <>
                      <br />
                      <span className="text-[11px]">
                        ({aboveLimitCount} bill{aboveLimitCount === 1 ? '' : 's'} above Rs. 10,000 available in Above Rs. 10,000 DC Bill option)
                      </span>
                    </>
                  )}
                  {isAboveSlabMode && belowLimitCount > 0 && (
                    <>
                      <br />
                      <span className="text-[11px]">
                        ({belowLimitCount} bill{belowLimitCount === 1 ? '' : 's'} ≤ Rs. 10,000 available in Rs. 10,000 &amp; Below DC Bill option)
                      </span>
                    </>
                  )}
                </td>
              </tr>
            ) : (
              activeClaims.map((c, idx) => {
                const sancVal = getSanctionValue(c);
                const sancNum = parseNumeric(sancVal);
                const relEn = c.patientRelation || 'Self';
                const relKn = RELATION_KN_MAP[relEn] || relEn;
                const btEn = getRowBillType(c);
                const btKn = BILL_TYPE_KN_MAP[btEn] || btEn;
                const ipAltName = rows[c.id]?.ipAltName || '';
                const patientNameVal =
                  rows[c.id]?.patientName !== undefined
                    ? rows[c.id].patientName || ''
                    : relEn === 'Self'
                      ? c.insuredFullName
                      : '';
                const billNumberVal =
                  rows[c.id]?.billNumber !== undefined
                    ? rows[c.id].billNumber || ''
                    : c.billNumber || '';
                const billDateVal = rows[c.id]?.billDate || '';
                const extraLines = rows[c.id]?.extraLines || [];
                const rowSpan = 1 + extraLines.length;
                const splitLongPrint = isPrintView && extraLines.length >= 8;
                const effectiveRowSpan = splitLongPrint ? 1 : rowSpan;
                const groupSanctionSum =
                  (sancNum !== null && sancNum >= 0 ? sancNum : 0) +
                  extraLines.reduce((acc, ln) => {
                    const n = parseNumeric(ln.sanctionAmount);
                    return acc + (n !== null && n >= 0 ? n : 0);
                  }, 0);
                const hasAnySanction =
                  sancNum !== null ||
                  extraLines.some((ln) => parseNumeric(ln.sanctionAmount) !== null);

                return (
                  <React.Fragment key={c.id}>
                    <tr
                      className={`print-break-avoid ${
                        isPrintView ? '' : 'hover:bg-slate-50/70'
                      }`}
                    >
                      {/* 1. Sl. No. */}
                      <td
                        rowSpan={effectiveRowSpan}
                        className={`border whitespace-normal break-words [overflow-wrap:anywhere] ${
                          isPrintView
                            ? `border-black ${density.cellPad} text-center align-middle font-mono tabular-nums font-semibold`
                            : 'border-slate-300 px-1 py-1.5 text-center align-middle font-mono tabular-nums font-semibold'
                        }`}
                      >
                        {idx + 1}
                      </td>

                      {/* 2. Bill Receiving Sl. No. & Date */}
                      <td
                        rowSpan={effectiveRowSpan}
                        className={`border whitespace-nowrap ${
                          isPrintView
                            ? `border-black ${density.cellPad} text-center align-middle font-mono tabular-nums`
                            : 'border-slate-300 px-1 py-1.5 text-center align-middle font-mono tabular-nums'
                        }`}
                      >
                        <div className="font-semibold whitespace-nowrap">
                          {c.serialNumber}
                        </div>
                        <div
                          className={
                            isPrintView
                              ? `${density.subText} whitespace-nowrap`
                              : 'text-[10.5px] text-slate-500 whitespace-nowrap'
                          }
                        >
                          {toSlashDate(c.receivedDate, c.receivedDateIso)}
                        </div>
                        {!isPrintView && c.sentToDcBillAtIso && (
                          <div className="text-[9.5px] font-semibold text-emerald-700 whitespace-nowrap mt-0.5">
                            DC: {formatIsoTimestampDdMmYyyy(c.sentToDcBillAtIso)}
                          </div>
                        )}
                      </td>

                      {/* 3. IP Number & IP Name (Both Languages) */}
                      <td
                        rowSpan={effectiveRowSpan}
                        className={`border whitespace-normal break-words [overflow-wrap:anywhere] ${
                          isPrintView
                            ? `border-black ${density.cellPad} text-left align-middle`
                            : 'border-slate-300 px-1.5 py-1.5 text-left align-middle'
                        }`}
                      >
                        <div className="font-mono tabular-nums font-semibold break-words [overflow-wrap:anywhere]">
                          {c.insuredNumber}
                        </div>
                        <div
                          className={
                            isPrintView
                              ? `${density.bodyText} font-medium break-words [overflow-wrap:anywhere]`
                              : 'text-xs font-medium text-slate-900 break-words [overflow-wrap:anywhere]'
                          }
                        >
                          {c.insuredFullName}
                        </div>
                        {isPrintView ? (
                          ipAltName.trim() ? (
                            <div className={`${density.subText} break-words [overflow-wrap:anywhere]`}>
                              {ipAltName}
                            </div>
                          ) : null
                        ) : (
                          <NudiInput
                            type="text"
                            aria-label={`Bilingual IP Name for ${c.serialNumber}`}
                            value={ipAltName}
                            onValueChange={(val) => updateIpAltName(c.id, val)}
                            placeholder={
                              hasKannadaChars(c.insuredFullName)
                                ? 'English name'
                                : 'ಕನ್ನಡ ಹೆಸರು (Nudi 6)'
                            }
                            className="mt-1 w-full min-w-0 px-1.5 py-0.5 text-[11px] bg-slate-50/70 border border-slate-200 rounded focus:outline-none focus:bg-white focus:border-teal-700"
                          />
                        )}
                      </td>

                      {/* 4. Patient's Name and Relationship */}
                      <td
                        rowSpan={effectiveRowSpan}
                        className={`border whitespace-normal break-words [overflow-wrap:anywhere] ${
                          isPrintView
                            ? `border-black ${density.cellPad} text-center align-middle`
                            : 'border-slate-300 px-1.5 py-1.5 text-center align-middle'
                        }`}
                      >
                        <div
                          className={isPrintView ? 'leading-[1.12]' : 'space-y-1'}
                        >
                          {isPrintView ? (
                            patientNameVal.trim() ? (
                              <div className="font-semibold break-words [overflow-wrap:anywhere]">
                                {patientNameVal}
                              </div>
                            ) : null
                          ) : (
                            <NudiInput
                              type="text"
                              aria-label={`Patient name for ${c.serialNumber}`}
                              value={patientNameVal}
                              onValueChange={(val) =>
                                updatePatientName(c.id, val)
                              }
                              placeholder="Patient's name"
                              className="w-full min-w-0 px-1.5 py-0.5 text-[11px] font-medium bg-white border border-slate-300 rounded focus:outline-none focus:border-teal-700"
                            />
                          )}
                          <div
                            className={
                              isPrintView ? 'leading-[1.1]' : 'leading-tight'
                            }
                          >
                            <div
                              className={
                                isPrintView
                                  ? 'font-medium break-words'
                                  : 'text-[11px] font-medium text-slate-800 break-words'
                              }
                            >
                              {relKn}
                            </div>
                            <div
                              className={
                                isPrintView
                                  ? `${density.subText} break-words`
                                  : 'text-[10px] text-slate-500 break-words'
                              }
                            >
                              {relEn}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* 5. Claim Amount (next to Patient's Name & Relationship) */}
                      <td
                        rowSpan={effectiveRowSpan}
                        className={`border ${
                          isPrintView
                            ? `border-black ${density.cellPad} ${density.amtText} text-right align-middle font-mono tabular-nums font-medium break-words [overflow-wrap:anywhere] overflow-hidden`
                            : 'border-slate-300 px-1.5 py-1.5 text-right align-middle font-mono tabular-nums font-medium whitespace-nowrap'
                        }`}
                      >
                        {formatRs(c.claimedAmount)}
                      </td>

                      {/* 6. Bill Number and Date (+ Add row below) */}
                      <td
                        className={`border whitespace-normal break-words [overflow-wrap:anywhere] ${
                          isPrintView
                            ? `border-black ${density.cellPad} text-center align-middle`
                            : 'border-slate-300 px-1.5 py-1.5 text-left align-middle'
                        }`}
                      >
                        {isPrintView ? (
                          <div className="leading-[1.15] font-mono tabular-nums">
                            {billNumberVal.trim() && (
                              <div className="font-semibold break-words [overflow-wrap:anywhere]">
                                {billNumberVal}
                              </div>
                            )}
                            {billDateVal.trim() && (
                              <div className={`${density.subText} whitespace-nowrap`}>
                                {billDateVal}
                              </div>
                            )}
                            {!billNumberVal.trim() && !billDateVal.trim() && (
                              <span>—</span>
                            )}
                          </div>
                        ) : (
                          <div className="space-y-1">
                            <input
                              type="text"
                              aria-label={`Bill Number for ${c.serialNumber}`}
                              value={billNumberVal}
                              onChange={(e) =>
                                updateBillNumber(c.id, e.target.value)
                              }
                              placeholder="Bill No."
                              maxLength={60}
                              className="w-full min-w-0 px-1.5 py-0.5 text-[11px] font-mono bg-white border border-slate-300 rounded focus:outline-none focus:border-teal-700"
                            />
                            <input
                              type="text"
                              inputMode="numeric"
                              aria-label={`Bill Date for ${c.serialNumber}`}
                              value={billDateVal}
                              onChange={(e) =>
                                updateBillDate(c.id, e.target.value)
                              }
                              onBlur={() => finalizeRowBillDate(c.id)}
                              placeholder="dd/mm/yyyy"
                              maxLength={20}
                              className="w-full min-w-0 px-1.5 py-0.5 text-[11px] font-mono bg-white border border-slate-300 rounded focus:outline-none focus:border-teal-700"
                            />
                            {extraLines.length === 0 && (
                              <button
                                type="button"
                                onClick={() => addExtraLineBelow(c.id)}
                                title="Add another Bill No., Date, Bill Type & Sanction row below"
                                className="text-[10px] font-semibold text-teal-700 hover:text-teal-900 inline-flex items-center gap-0.5 leading-tight text-left"
                              >
                                <Plus className="w-2.5 h-2.5 shrink-0" />
                                <span>Add below</span>
                              </button>
                            )}
                          </div>
                        )}
                      </td>

                      {/* 7. Bill Type (Shifted before Sanction Amt. — Editable Dropdown + Add Below Option) */}
                      <td
                        className={`border whitespace-normal break-words [overflow-wrap:anywhere] ${
                          isPrintView
                            ? `border-black ${density.cellPad} text-center align-middle`
                            : 'border-slate-300 px-1.5 py-1.5 text-center align-middle'
                        }`}
                      >
                        {isPrintView ? (
                          <div className="leading-[1.12]">
                            <div className="font-medium break-words">{btKn}</div>
                            <div className={`${density.subText} break-words`}>{btEn}</div>
                          </div>
                        ) : (
                          <div className="space-y-0.5 text-left">
                            <select
                              aria-label={`Bill Type for ${c.serialNumber}`}
                              value={btEn}
                              onChange={(e) =>
                                updateBillTypeOverride(c.id, e.target.value)
                              }
                              className="w-full min-w-0 px-1 py-1 text-[11px] font-medium bg-white border border-slate-300 rounded text-slate-900 focus:outline-none focus:border-teal-700"
                            >
                              {!BILL_TYPE_OPTIONS.includes(
                                btEn as (typeof BILL_TYPE_OPTIONS)[number]
                              ) && <option value={btEn}>{btEn}</option>}
                              {BILL_TYPE_OPTIONS.map((bt) => (
                                <option key={bt} value={bt}>
                                  {BILL_TYPE_KN_MAP[bt]} / {bt}
                                </option>
                              ))}
                            </select>
                            <div className="flex flex-wrap items-center justify-between gap-x-1 gap-y-0.5 px-0.5">
                              <span className="text-[10px] text-slate-500 leading-tight break-words">
                                {btKn} · {btEn}
                              </span>
                              {extraLines.length === 0 && (
                                <button
                                  type="button"
                                  onClick={() => addExtraLineBelow(c.id)}
                                  title="Add another Bill Type & Sanction row below"
                                  className="text-[10px] font-semibold text-teal-700 hover:text-teal-900 shrink-0 inline-flex items-center gap-0.5"
                                >
                                  <Plus className="w-2.5 h-2.5 shrink-0" />
                                  <span>Add below</span>
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </td>

                      {/* 8. Sanction Amount (Editable + Add Row Below Option) */}
                      <td
                        className={`border ${
                          isPrintView
                            ? `border-black ${density.cellPad} ${density.amtText} text-right align-middle font-mono tabular-nums break-words [overflow-wrap:anywhere] overflow-hidden`
                            : 'border-slate-300 px-1.5 py-1.5 text-right align-middle font-mono tabular-nums whitespace-nowrap'
                        }`}
                      >
                        {isPrintView ? (
                          <span className="font-bold">
                            {sancNum !== null ? formatRs(sancNum) : ''}
                          </span>
                        ) : (
                          <div className="flex flex-col items-end gap-0.5">
                            <input
                              type="text"
                              inputMode="decimal"
                              aria-label={`Sanction Amount for ${c.serialNumber}`}
                              value={sancVal}
                              onFocus={() => {
                                isEditingSanctionRef.current = true;
                              }}
                              onChange={(e) =>
                                updateSanctionAmount(c.id, e.target.value)
                              }
                              onBlur={() => {
                                isEditingSanctionRef.current = false;
                                enforceCombinedCap(c.id);
                              }}
                              placeholder="0.00"
                              className="w-full min-w-0 px-1.5 py-1 text-right text-xs font-mono tabular-nums font-semibold bg-white border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                            />
                            {extraLines.length === 0 && (
                              <button
                                type="button"
                                onClick={() => addExtraLineBelow(c.id)}
                                title="Add another Sanction Amount row below"
                                className="text-[10px] font-sans font-semibold text-teal-700 hover:text-teal-900 inline-flex items-center gap-0.5"
                              >
                                <Plus className="w-2.5 h-2.5 shrink-0" />
                                <span>Add below</span>
                              </button>
                            )}
                          </div>
                        )}
                      </td>

                      {/* 9. Net Amount (Synced total from Sanction Amt. for this bill) */}
                      <td
                        rowSpan={effectiveRowSpan}
                        className={`border ${
                          isPrintView
                            ? `border-black ${density.cellPad} ${density.amtText} text-right align-middle font-mono tabular-nums font-bold break-words [overflow-wrap:anywhere] overflow-hidden`
                            : 'border-slate-300 px-1.5 py-1.5 text-right align-middle font-mono tabular-nums font-bold text-teal-900 bg-teal-50/40 whitespace-nowrap'
                        }`}
                      >
                        {isPrintView
                          ? hasAnySanction
                            ? formatRs(groupSanctionSum)
                            : ''
                          : formatRs(groupSanctionSum)}
                      </td>

                      {!isPrintView && (
                        <td className="border border-slate-300 px-1 py-1.5 text-center align-middle">
                          <div className="flex items-center justify-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => addExtraLineBelow(c.id)}
                              disabled={extraLines.length >= 29}
                              title="Add row below (Bill Type & Sanction Amount)"
                              aria-label={`Add row below ${c.serialNumber}`}
                              className="p-1 text-teal-700 hover:text-teal-900 hover:bg-teal-50 rounded disabled:opacity-40"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleClaimIncluded(c.id)}
                              title="Exclude row from this DC Bill"
                              aria-label={`Exclude ${c.serialNumber}`}
                              className="p-1 text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>

                    {/* Additional Stacked Rows Below (Bill Type + Sanction Amount) */}
                    {extraLines.map((ln, lnIdx) => {
                      const isLastLine = lnIdx === extraLines.length - 1;
                      const lnBtEn = ln.billType;
                      const lnBtKn = lnBtEn
                        ? BILL_TYPE_KN_MAP[lnBtEn] || ''
                        : '';
                      const lnAmtNum = parseNumeric(ln.sanctionAmount);
                      const tblNoMissing = !isPrintView && !(ln.billNumber || '').trim();
                      const tblDateMissing = !isPrintView && (ln.billDate || '').trim().length < 6;
                      const tblSancMissing =
                        !isPrintView && (lnAmtNum === null || lnAmtNum <= 0);

                      return (
                        <tr
                          key={`${c.id}-${ln.id}`}
                          className={`print-break-avoid ${
                            isPrintView
                              ? ''
                              : tblNoMissing || tblDateMissing || tblSancMissing
                                ? 'bg-amber-50/40 hover:bg-amber-50/70'
                                : 'bg-slate-50/40 hover:bg-slate-50'
                          }`}
                        >
                          {splitLongPrint && (
                            <>
                              <td className={`border border-black ${density.cellPad} text-center align-middle font-mono tabular-nums ${density.subText}`}>
                                {idx + 1}.{lnIdx + 2}
                              </td>
                              <td className={`border border-black ${density.cellPad} text-center align-middle font-mono tabular-nums ${density.subText}`}>
                                {c.serialNumber}
                              </td>
                              <td className={`border border-black ${density.cellPad} text-left align-middle ${density.subText}`}>
                                {c.insuredNumber}
                              </td>
                              <td className={`border border-black ${density.cellPad} text-center align-middle ${density.subText}`}>
                                &quot;
                              </td>
                              <td className={`border border-black ${density.cellPad} text-center align-middle ${density.subText}`}>
                                &quot;
                              </td>
                            </>
                          )}
                          {/* 6. Extra Bill Number & Date below */}
                          <td
                            className={`border whitespace-normal break-words [overflow-wrap:anywhere] ${
                              isPrintView
                                ? `border-black ${density.cellPad} text-center align-middle`
                                : 'border-slate-300 px-1.5 py-1.5 text-left align-middle'
                            }`}
                          >
                            {isPrintView ? (
                              <div className="leading-[1.15] font-mono tabular-nums">
                                {ln.billNumber?.trim() && (
                                  <div className="font-semibold break-words [overflow-wrap:anywhere]">
                                    {ln.billNumber}
                                  </div>
                                )}
                                {ln.billDate?.trim() && (
                                  <div className={`${density.subText} whitespace-nowrap`}>
                                    {ln.billDate}
                                  </div>
                                )}
                                {!ln.billNumber?.trim() &&
                                  !ln.billDate?.trim() && <span>—</span>}
                              </div>
                            ) : (
                              <div className="space-y-1">
                                <input
                                  type="text"
                                  aria-label={`Additional Bill Number ${lnIdx + 1} for ${c.serialNumber}`}
                                  value={ln.billNumber || ''}
                                  onChange={(e) =>
                                    updateExtraLine(c.id, ln.id, {
                                      billNumber: e.target.value,
                                    })
                                  }
                                  placeholder="Bill No."
                                  maxLength={60}
                                  className={`w-full min-w-0 px-1.5 py-0.5 text-[11px] font-mono bg-white border rounded focus:outline-none focus:border-teal-700 ${
                                    tblNoMissing ? 'border-amber-400' : 'border-slate-300'
                                  }`}
                                />
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  aria-label={`Additional Bill Date ${lnIdx + 1} for ${c.serialNumber}`}
                                  value={ln.billDate || ''}
                                  onChange={(e) =>
                                    updateExtraLine(c.id, ln.id, {
                                      billDate: e.target.value,
                                    })
                                  }
                                  onBlur={() => finalizeExtraLineDate(c.id, ln.id)}
                                  placeholder="dd/mm/yyyy"
                                  maxLength={20}
                                  className={`w-full min-w-0 px-1.5 py-0.5 text-[11px] font-mono bg-white border rounded focus:outline-none focus:border-teal-700 ${
                                    tblDateMissing ? 'border-amber-400' : 'border-slate-300'
                                  }`}
                                />
                                {isLastLine && extraLines.length < 29 && (
                                  <button
                                    type="button"
                                    onClick={() => addExtraLineBelow(c.id)}
                                    title="Add another Bill No., Date, Bill Type & Sanction row below"
                                    className="text-[10px] font-semibold text-teal-700 hover:text-teal-900 inline-flex items-center gap-0.5"
                                  >
                                    <Plus className="w-2.5 h-2.5 shrink-0" />
                                    <span>Add below</span>
                                  </button>
                                )}
                              </div>
                            )}
                          </td>

                          {/* 7. Extra Bill Type below */}
                          <td
                            className={`border whitespace-normal break-words [overflow-wrap:anywhere] ${
                              isPrintView
                                ? `border-black ${density.cellPad} text-center align-middle`
                                : 'border-slate-300 px-1.5 py-1.5 text-center align-middle'
                            }`}
                          >
                            {isPrintView ? (
                              lnBtEn ? (
                                <div className="leading-[1.12]">
                                  {lnBtKn && (
                                    <div className="font-medium break-words">{lnBtKn}</div>
                                  )}
                                  <div
                                    className={
                                      lnBtKn
                                        ? `${density.subText} break-words`
                                        : 'font-medium break-words'
                                    }
                                  >
                                    {lnBtEn}
                                  </div>
                                </div>
                              ) : (
                                <span>—</span>
                              )
                            ) : (
                              <div className="space-y-0.5 text-left">
                                <select
                                  aria-label={`Additional Bill Type ${lnIdx + 1} for ${c.serialNumber}`}
                                  value={lnBtEn}
                                  onChange={(e) =>
                                    updateExtraLine(c.id, ln.id, {
                                      billType: e.target.value,
                                    })
                                  }
                                  className="w-full min-w-0 px-1 py-1 text-[11px] font-medium bg-white border border-slate-300 rounded text-slate-900 focus:outline-none focus:border-teal-700"
                                >
                                  <option value="">
                                    — Select Bill Type —
                                  </option>
                                  {BILL_TYPE_OPTIONS.map((bt) => (
                                    <option key={bt} value={bt}>
                                      {BILL_TYPE_KN_MAP[bt]} / {bt}
                                    </option>
                                  ))}
                                </select>
                                <div className="flex flex-wrap items-center justify-between gap-x-1 gap-y-0.5 px-0.5">
                                  <span className="text-[10px] text-slate-500 leading-tight break-words">
                                    {lnBtEn
                                      ? `${lnBtKn} · ${lnBtEn}`
                                      : 'Choose any bill type'}
                                  </span>
                                  {isLastLine && extraLines.length < 29 && (
                                    <button
                                      type="button"
                                      onClick={() => addExtraLineBelow(c.id)}
                                      title="Add another Bill Type & Sanction row below"
                                      className="text-[10px] font-semibold text-teal-700 hover:text-teal-900 shrink-0 inline-flex items-center gap-0.5"
                                    >
                                      <Plus className="w-2.5 h-2.5 shrink-0" />
                                      <span>Add below</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}
                          </td>

                          {/* 7. Extra Sanction Amount below */}
                          <td
                            className={`border ${
                              isPrintView
                                ? `border-black ${density.cellPad} ${density.amtText} text-right align-middle font-mono tabular-nums break-words [overflow-wrap:anywhere] overflow-hidden`
                                : 'border-slate-300 px-1.5 py-1.5 text-right align-middle font-mono tabular-nums whitespace-nowrap'
                            }`}
                          >
                            {isPrintView ? (
                              <span className="font-bold">
                                {lnAmtNum !== null ? formatRs(lnAmtNum) : ''}
                              </span>
                            ) : (
                              <div className="flex flex-col items-end gap-0.5">
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  aria-label={`Additional Sanction Amount ${lnIdx + 1} for ${c.serialNumber}`}
                                  value={ln.sanctionAmount}
                                  onFocus={() => {
                                    isEditingSanctionRef.current = true;
                                  }}
                                  onChange={(e) =>
                                    updateExtraLine(c.id, ln.id, {
                                      sanctionAmount: e.target.value,
                                    })
                                  }
                                  onBlur={() => {
                                    isEditingSanctionRef.current = false;
                                    enforceCombinedCap(c.id);
                                  }}
                                  placeholder="0.00"
                                  className={`w-full min-w-0 px-1.5 py-1 text-right text-xs font-mono tabular-nums font-semibold bg-white border rounded focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 ${
                                    tblSancMissing ? 'border-amber-400' : 'border-slate-300'
                                  }`}
                                />
                                {isLastLine && (
                                  <div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-0.5">
                                    <span className="text-[10px] text-slate-600 font-semibold">
                                      Σ {formatRs(groupSanctionSum)}
                                    </span>
                                    {extraLines.length < 29 && (
                                      <button
                                        type="button"
                                        onClick={() => addExtraLineBelow(c.id)}
                                        title="Add another Sanction Amount row below"
                                        className="text-[10px] font-sans font-semibold text-teal-700 hover:text-teal-900 inline-flex items-center gap-0.5"
                                      >
                                        <Plus className="w-2.5 h-2.5 shrink-0" />
                                        <span>Add below</span>
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}
                          </td>

                          {splitLongPrint && (
                            <td className={`border border-black ${density.cellPad} ${density.amtText} text-right align-middle font-mono tabular-nums ${density.subText}`}>
                              {isLastLine && hasAnySanction
                                ? `Σ ${formatRs(groupSanctionSum)}`
                                : '"'}
                            </td>
                          )}

                          {!isPrintView && (
                            <td className="border border-slate-300 px-1 py-1.5 text-center align-middle">
                              <button
                                type="button"
                                onClick={() => removeExtraLine(c.id, ln.id)}
                                title="Remove this extra row"
                                aria-label={`Remove extra row ${lnIdx + 1} for ${c.serialNumber}`}
                                className="p-1 text-slate-400 hover:text-red-600"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </React.Fragment>
                );
              })
            )}
          </tbody>

          <tfoot>
            <tr
              className={
                isPrintView
                  ? 'bg-white font-bold text-black'
                  : 'bg-slate-50 font-bold text-slate-900'
              }
            >
              {isPrintView ? (
                <>
                  <td
                    colSpan={4}
                    className={`border border-black ${density.totalPad} text-right align-middle`}
                  >
                    <span
                      className={`${
                        isPortraitPrint ? 'text-[8.5px]' : 'text-[9.5px]'
                      } font-bold tracking-wide`}
                    >
                      {dcLabels.grandTotal}
                      {entryCompletion.totalVoucherCount > activeClaims.length
                        ? ` (${entryCompletion.totalVoucherCount} Vouchers)`
                        : ''}
                    </span>
                  </td>
                  <td
                    className={`border border-black ${density.totalPad} ${density.totalAmtText} text-right align-middle font-mono tabular-nums font-bold break-words [overflow-wrap:anywhere] overflow-hidden`}
                  >
                    {totals.claimTotal > 0 ? formatRs(totals.claimTotal) : ''}
                  </td>
                  <td
                    colSpan={2}
                    className={`border border-black ${density.totalPad}`}
                  />
                  <td
                    className={`border border-black ${density.totalPad} ${density.totalAmtText} text-right align-middle font-mono tabular-nums font-bold break-words [overflow-wrap:anywhere] overflow-hidden`}
                  >
                    {totals.sanctionTotal > 0
                      ? formatRs(totals.sanctionTotal)
                      : ''}
                  </td>
                  <td
                    className={`border border-black ${density.totalPad} ${density.totalAmtText} text-right align-middle font-mono tabular-nums font-bold break-words [overflow-wrap:anywhere] overflow-hidden`}
                  >
                    {totals.sanctionTotal > 0
                      ? formatRs(totals.sanctionTotal)
                      : ''}
                  </td>
                </>
              ) : (
                <>
                  <td
                    colSpan={4}
                    className="border border-slate-300 px-3 py-2.5 text-right align-middle"
                  >
                    <span className="text-xs font-bold">
                      {dcLabels.grandTotal}
                      {entryCompletion.totalVoucherCount > activeClaims.length
                        ? ` (${entryCompletion.totalVoucherCount} vouchers)`
                        : ''}
                    </span>
                  </td>
                  <td className="border border-slate-300 px-2 py-2.5 text-right align-middle font-mono tabular-nums text-xs text-slate-600">
                    {formatRs(totals.claimTotal)}
                  </td>
                  <td colSpan={2} className="border border-slate-300 px-1 py-2" />
                  <td className="border border-slate-300 px-2 py-2.5 text-right align-middle font-mono tabular-nums text-sm text-teal-900 bg-teal-50/70">
                    {formatRs(totals.sanctionTotal)}
                  </td>
                  <td className="border border-slate-300 px-2 py-2.5 text-right align-middle font-mono tabular-nums text-sm text-teal-900 bg-teal-50/70">
                    {formatRs(totals.sanctionTotal)}
                  </td>
                  <td className="border border-slate-300 px-1 py-2" />
                </>
              )}
            </tr>
          </tfoot>
        </table>
      </div>
      )}

      {/* Exact Bordered Footer Box matching attached official DC Bill photo (hidden during compact Easy Entry) */}
      {(isPrintView || entryLayout !== 'cards') && (
      <div
        className={`print-break-avoid ${
          isPrintView
            ? 'border-x border-b border-black bg-white text-black px-2.5 pt-2 pb-2.5'
            : 'border border-slate-300 rounded-lg bg-white text-slate-900 p-4 mt-4'
        }`}
      >
        {/* Top Verification & Amount in Figures / Words Line */}
        <div
          className={
            isPrintView
              ? isPortraitPrint
                ? 'text-[8px] leading-[1.35]'
                : 'text-[9px] leading-[1.4]'
              : 'text-xs leading-relaxed'
          }
        >
          <p className="font-semibold pl-12 sm:pl-20">{dcLabels.verified}</p>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1.5">
            <div className="flex items-baseline gap-1 min-w-[160px] flex-[0.38]">
              <span className="font-semibold whitespace-nowrap">ರೂ:</span>
              <span className="flex-1 border-b border-dashed border-black px-1.5 font-mono font-bold tabular-nums text-center min-w-[100px]">
                {totals.sanctionTotal > 0
                  ? formatRs(totals.sanctionTotal)
                  : '\u00A0'}
              </span>
            </div>
            <div className="flex items-baseline gap-1 min-w-[240px] flex-1">
              <span>(</span>
              <span className="flex-1 border-b border-dashed border-black px-1.5 font-medium break-words">
                {totals.sanctionTotal > 0 ? (
                  <>
                    <span>{formatRupeesInWords(totals.sanctionTotal)}</span>
                    <span className="mx-1.5 text-slate-400">/</span>
                    <span>{formatRupeesInKannadaWords(totals.sanctionTotal)}</span>
                  </>
                ) : (
                  '\u00A0'
                )}
              </span>
              <span>)</span>
            </div>
          </div>
        </div>

        {/* Two Staggered Kannada Signature Blocks (exact photo alignment & wording) */}
        <div
          className={`grid grid-cols-2 items-start ${
            isPrintView
              ? isPortraitPrint
                ? 'mt-5 gap-4'
                : 'mt-6 gap-6'
              : 'mt-8 gap-6'
          }`}
        >
          <div className="text-left pl-1">
            <div
              className={
                isPrintView
                  ? isPortraitPrint
                    ? 'h-8'
                    : 'h-10'
                  : 'h-12'
              }
              aria-hidden="true"
            />
            <p
              className={`${
                isPrintView
                  ? isPortraitPrint
                    ? 'text-[8px] leading-[1.3]'
                    : 'text-[9px] leading-[1.35]'
                  : 'text-xs leading-snug'
              } font-bold pl-6 sm:pl-10`}
            >
              {dcLabels.pharmacyOfficer}
            </p>
            <p
              className={`${
                isPrintView
                  ? isPortraitPrint
                    ? 'text-[7.6px] leading-[1.3]'
                    : 'text-[8.6px] leading-[1.35]'
                  : 'text-xs leading-snug'
              } font-semibold mt-0.5`}
            >
              {dcLabels.clinicLine}
            </p>
          </div>

          <div className="text-right pr-2">
            <div
              className={
                isPrintView
                  ? isPortraitPrint
                    ? 'h-11'
                    : 'h-14'
                  : 'h-16'
              }
              aria-hidden="true"
            />
            <div className="inline-block text-center">
              <p
                className={`${
                  isPrintView
                    ? isPortraitPrint
                      ? 'text-[8px] leading-[1.3]'
                      : 'text-[9px] leading-[1.35]'
                    : 'text-xs leading-snug'
                } font-bold`}
              >
                {dcLabels.amoOfficer}
              </p>
              <p
                className={`${
                  isPrintView
                    ? isPortraitPrint
                      ? 'text-[7.6px] leading-[1.3]'
                      : 'text-[8.6px] leading-[1.35]'
                    : 'text-xs leading-snug'
                } font-semibold mt-0.5`}
              >
                {dcLabels.clinicLine}
              </p>
            </div>
          </div>
        </div>

        {/* Official Sanction Stamp Seal (strictly for bills ≤ Rs. 10,000 only) */}
        {activeClaims.every(isEligibleForDcBill) &&
          totals.sanctionTotal <= DC_BILL_MAX_AMOUNT && (
            <div
              className={`flex justify-end ${
                isPrintView
                  ? isPortraitPrint
                    ? 'mt-3'
                    : 'mt-3.5'
                  : 'mt-5'
              }`}
            >
              <div
                className={`inline-block w-fit max-w-full border-2 border-double border-red-700 print:border-red-700 rounded-sm text-red-700 print:text-red-700 bg-red-50/15 print:bg-transparent font-bold text-center ${
                  isPrintView
                    ? isPortraitPrint
                      ? 'px-2 py-0.5 text-[6.4px] leading-[1.2]'
                      : 'px-2.5 py-0.5 text-[7px] leading-[1.22]'
                    : 'px-2.5 py-1 text-[9.5px] leading-[1.25]'
                }`}
              >
                <div className="space-y-0.5">
                  <p className="font-bold tracking-wide">
                    ಮಂಜೂರಾತಿಗೆ ನೀಡಿದೆ{' '}
                    <span className="font-bold underline underline-offset-2 font-mono tabular-nums">
                      ರೂ.{' '}
                      {totals.sanctionTotal > 0
                        ? formatRs(totals.sanctionTotal)
                        : '0.00'}
                      /-
                    </span>{' '}
                    {totals.sanctionTotal > 0 ? (
                      <span className="font-bold underline underline-offset-2">
                        {formatRupeesInKannadaWords(totals.sanctionTotal)}
                      </span>
                    ) : (
                      <span className="font-bold opacity-80">
                        (ಮಂಜೂರಾತಿ ಮೊತ್ತ ನಮೂದಿಸಿ)
                      </span>
                    )}{' '}
                    .
                  </p>
                  {totals.sanctionTotal > 0 && (
                    <p
                      className={`font-bold ${
                        isPrintView
                          ? isPortraitPrint
                            ? 'text-[5.8px]'
                            : 'text-[6.4px]'
                          : 'text-[8.5px]'
                      }`}
                    >
                      ({formatRupeesInWords(totals.sanctionTotal)})
                    </p>
                  )}
                  <div
                    className={`leading-tight font-bold ${
                      isPrintView
                        ? isPortraitPrint
                          ? 'pt-1'
                          : 'pt-1.5'
                        : 'pt-1.5'
                    }`}
                  >
                    <p className="font-bold">ಆಡಳಿತ ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿ</p>
                    <p className="font-bold">
                      ಕಾ.ರಾ.ವಿ. ಚಿಕಿತ್ಸಾಲಯ, ಬೆಳವಾಡಿ, ಮೈಸೂರು.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

        {/* Certifications (ದೃಢೀಕರಣ) exact 3 numbered Kannada lines from photo */}
        <div
          className={
            isPrintView
              ? isPortraitPrint
                ? 'mt-3.5 text-[7.6px] leading-[1.45]'
                : 'mt-4 text-[8.6px] leading-[1.5]'
              : 'mt-5 pt-4 border-t border-slate-200 text-xs leading-relaxed'
          }
        >
          <p className="font-bold underline underline-offset-2 mb-1">ದೃಢೀಕರಣ</p>
          <div className="space-y-1 font-medium">
            {DC_DEFAULT_CERTIFICATIONS.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>

          {isPrintView ? (
            certifications.trim() ? (
              <div className="mt-1.5 whitespace-pre-wrap break-words">
                {certifications}
              </div>
            ) : null
          ) : (
            <div className="mt-4 pt-3 border-t border-slate-100">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label className="text-[11px] font-semibold text-slate-700">
                  Additional Remarks / Certifications (Optional)
                </label>
                <span className="text-[11px] font-medium text-teal-700">
                  {nudiEnabled
                    ? `Nudi 6.0 (${nudiMode === 'kagapa' ? 'KaGaPa' : 'Phonetic'}) Active`
                    : 'English Entry Mode'}
                </span>
              </div>
              <NudiTextarea
                rows={2}
                aria-label="Additional Certifications"
                value={certifications}
                onValueChange={setCertifications}
                placeholder="Optional extra note printed below point 3…"
                className="w-full px-3 py-2 text-xs bg-slate-50/60 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 leading-relaxed"
              />
            </div>
          )}
        </div>
      </div>
      )}
    </div>
  );

  const canVerifyOrForward = isReviewerRole(actor.role);
  const bankCheckStats = useMemo(() => {
    let validCount = 0;
    let missingCount = 0;
    for (const c of claims) {
      const linked = bankMap[c.ipKey];
      const acc = linked?.accountNumber || c.accountNumber || '';
      const ifsc = linked?.ifscCode || c.ifscCode || '';
      if (isValidAccountNumber(acc) && isValidIfsc(ifsc)) validCount += 1;
      else missingCount += 1;
    }
    return { validCount, missingCount };
  }, [claims, bankMap]);

  return (
    <div className="w-full max-w-full mx-auto space-y-2.5 sm:space-y-4">
      {!isSingleFocus && (
        <div
          aria-label="Verifier 3-step workflow bar"
          className="no-print bg-white border border-slate-200 rounded-xl p-2 sm:p-2.5"
        >
          <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5 text-xs">
            <button
              type="button"
              onClick={() => {
                setActiveStep(1);
                setDcBillSourceFilter('incoming');
              }}
              className={`flex items-center gap-2 min-w-0 px-2.5 py-2 rounded-lg border text-left transition-colors ${
                activeStep === 1
                  ? 'bg-teal-50 border-teal-400 ring-1 ring-teal-200'
                  : 'bg-white border-slate-200 hover:bg-slate-50'
              }`}
            >
              <span
                className={`w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums ${
                  activeStep === 1 || currentSlabIncoming.length > 0
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                1
              </span>
              <div className="min-w-0">
                <p className="font-semibold text-slate-900 truncate">
                  <span className="sm:hidden">Incoming ({currentSlabIncoming.length})</span>
                  <span className="hidden sm:inline">Incoming ({currentSlabIncoming.length})</span>
                </p>
                <p className="hidden sm:block text-[10.5px] text-slate-500 truncate">
                  Select &amp; Send to Verify
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveStep(2);
              }}
              className={`flex items-center gap-1.5 sm:gap-2 min-w-0 px-2 sm:px-2.5 py-2 rounded-lg border text-left transition-colors ${
                activeStep === 2
                  ? 'bg-amber-50 border-amber-400 ring-1 ring-amber-200'
                  : 'bg-white border-slate-200 hover:bg-slate-50'
              }`}
            >
              <span
                className={`w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums ${
                  activeStep === 2 || verifyQueueLiveCount > 0
                    ? 'bg-amber-600 text-white'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                2
              </span>
              <div className="min-w-0">
                <p className="font-semibold text-slate-900 truncate">
                  <span className="sm:hidden">Verify ({verifyQueueLiveCount})</span>
                  <span className="hidden sm:inline">Verify Queue ({verifyQueueLiveCount})</span>
                </p>
                <p className="hidden sm:block text-[10.5px] text-slate-500 truncate">
                  Verify &amp; Forward
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveStep(3);
                setDcBillSourceFilter('all');
                setIncomingSelectedIds(new Set());
              }}
              className={`flex items-center gap-1.5 sm:gap-2 min-w-0 px-2 sm:px-2.5 py-2 rounded-lg border text-left transition-colors ${
                activeStep === 3
                  ? 'bg-emerald-50 border-emerald-400 ring-1 ring-emerald-200'
                  : 'bg-white border-slate-200 hover:bg-slate-50'
              }`}
            >
              <span
                className={`w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums ${
                  activeStep === 3 || currentSlabDcBillClaims.length > 0
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                3
              </span>
              <div className="min-w-0">
                <p className="font-semibold text-slate-900 truncate">
                  <span className="sm:hidden">DC Bill ({currentSlabDcBillClaims.length})</span>
                  <span className="hidden sm:inline">DC Bill / Scrutiny ({currentSlabDcBillClaims.length})</span>
                </p>
                <p
                  className={`hidden sm:block text-[10.5px] truncate ${
                    bankCheckStats.missingCount > 0
                      ? 'text-amber-800 font-medium'
                      : 'text-slate-500'
                  }`}
                >
                  {bankCheckStats.missingCount > 0
                    ? `${bankCheckStats.missingCount} missing IFSC/Acc`
                    : activeDcBillId
                      ? 'Saved DC Bill'
                      : 'Entry & Print'}
                </p>
              </div>
            </button>
          </div>
          <p className="mt-1.5 px-1 text-[10.5px] text-slate-500">
            Showing Step {activeStep} of 3 — selected bills move forward automatically and do not repeat in earlier steps.
          </p>
        </div>
      )}
      {!isSingleFocus && activeStep === 2 && (
        <div className="space-y-2.5">
          <div className="no-print flex flex-wrap items-center justify-between gap-2 px-1">
            <button
              type="button"
              onClick={() => {
                setActiveStep(1);
                setDcBillSourceFilter('incoming');
              }}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Step 1: Incoming</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveStep(3);
                setDcBillSourceFilter('all');
                setIncomingSelectedIds(new Set());
              }}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 inline-flex items-center gap-1.5"
            >
              <span>Next: Step 3 DC Bill / Scrutiny ({currentSlabDcBillClaims.length}) →</span>
            </button>
          </div>
        <PharmacyOfficerDashboard
          claims={claims}
          loading={loading}
          actor={actor}
          onSelectClaim={onSelectClaim}
          onCaseMutated={onCaseMutated}
          optimisticVerifyIds={justSentToVerifyIds}
          optimisticForwardedIds={justForwardedToPaymentIds}
          optimisticObjectedIds={justObjectedIds}
          onObjectedClaims={(ids) => {
            setJustObjectedIds((prev) => {
              const next = new Set(prev);
              for (const id of ids) next.add(id);
              return next;
            });
            setIncomingSelectedIds((prev) => {
              const next = new Set(prev);
              for (const id of ids) next.delete(id);
              return next;
            });
          }}
          savedDcBillClaimIds={savedDcBillClaimIds}
          onForwardedToDcBill={(slab, forwardedIds) => {
            if (forwardedIds && forwardedIds.length > 0) {
              setJustForwardedToDcIds((prev) => {
                const next = new Set(prev);
                for (const id of forwardedIds) next.add(id);
                return next;
              });
            }
            if (slab) {
              setDcSlabMode(slab);
            }
            setDcBillSourceFilter('all');
            setActiveStep(3);
            setExcludedClaimIds([]);
            setQueuedNextDcClaimIds([]);
            setActiveDcBillId(null);
          }}
          onSentToStatement={(slab) => {
            setDcSlabMode(slab);
            setDcBillSourceFilter('all');
            setActiveStep(3);
            setExcludedClaimIds([]);
            setQueuedNextDcClaimIds([]);
            setActiveDcBillId(null);
          }}
        />
        </div>
      )}

      {/* Unified DC Bill Section: Rs. 10,000 & Below / Above Rs. 10,000 + Incoming Selection & Send to DC Bill */}
      {!isSingleFocus && activeStep === 1 && (
        <section
          id="verifier-dc-bill-section"
          aria-label="DC Bill Section"
          className="no-print bg-white border border-slate-200 rounded-xl overflow-hidden"
        >
          <div className="px-3.5 py-2.5 sm:px-4 sm:py-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="text-xs font-semibold text-slate-900 whitespace-nowrap">
                DC Bill Section:
              </span>
              <div
                role="tablist"
                aria-label="DC Bill amount slab option"
                className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={dcSlabMode === 'below_10000'}
                  onClick={() => handleSwitchDcSlabMode('below_10000')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition-colors ${
                    dcSlabMode === 'below_10000'
                      ? 'bg-teal-700 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  Rs. 10,000 &amp; Below DC Bill ({belowLimitCount})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={dcSlabMode === 'above_10000'}
                  onClick={() => handleSwitchDcSlabMode('above_10000')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition-colors ${
                    dcSlabMode === 'above_10000'
                      ? 'bg-amber-700 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  Above Rs. 10,000 DC Bill ({aboveLimitCount})
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-[11px] text-slate-500">Show:</span>
              <button
                type="button"
                onClick={() => setDcBillSourceFilter('incoming')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md border whitespace-nowrap ${
                  dcBillSourceFilter === 'incoming'
                    ? 'bg-teal-700 text-white border-teal-700'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                Incoming ({currentSlabIncoming.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setDcBillSourceFilter('all');
                  setIncomingSelectedIds(new Set());
                }}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md border whitespace-nowrap ${
                  dcBillSourceFilter === 'all'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                DC Bill ({currentSlabDcBillClaims.length})
              </button>
            </div>
          </div>

          {verifyNotice && (
            <div className="px-3.5 py-2 sm:px-4 bg-emerald-50 border-t border-emerald-200 text-xs text-emerald-900 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                {verifyNotice}
              </span>
              <button
                type="button"
                onClick={() => setVerifyNotice(null)}
                className="text-[11px] font-medium text-emerald-800 underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {verifyError && (
            <div className="px-3.5 py-2 sm:px-4 bg-red-50 border-t border-red-200 text-xs text-red-800 font-medium">
              {verifyError}
            </div>
          )}

          {/* Merged Incoming Bills Selection Queue inside DC Bill Section */}
          {dcBillSourceFilter === 'incoming' && (
            <div className="border-t border-slate-200">
              {visibleIncomingSelected.length > 0 && (
                <div className="px-3.5 py-2.5 sm:px-4 bg-teal-50 border-b border-teal-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-medium text-teal-950">
                    <span className="font-bold font-mono">
                      {visibleIncomingSelected.length}
                    </span>{' '}
                    bill{visibleIncomingSelected.length === 1 ? '' : 's'} selected
                    {' · '}Total:{' '}
                    <span className="font-bold font-mono">
                      Rs. {formatRs(incomingSelectedTotal)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={sendingToVerify}
                      onClick={() => setIncomingSelectedIds(new Set())}
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60"
                    >
                      Clear
                    </button>
                    <button
                      type="button"
                      disabled={sendingToVerify}
                      onClick={() => {
                        setObjectionError(null);
                        setObjectionTargetClaims([...visibleIncomingSelected]);
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-rose-700 rounded-lg hover:bg-rose-800 inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>Objection</span>
                    </button>
                    <button
                      type="button"
                      disabled={sendingToVerify}
                      onClick={() => void handleSendSelectedToVerify()}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>
                        {sendingToVerify ? 'Sending...' : 'Send to Verify'}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              <div className="px-3.5 py-2 sm:px-4 bg-slate-50/70 border-b border-slate-200 space-y-2 text-[11px] text-slate-600">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="relative flex-1 min-w-[200px] max-w-sm">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={incomingSearchQuery}
                      onChange={(e) => setIncomingSearchQuery(e.target.value)}
                      placeholder="Search S.No., IP No., Name..."
                      aria-label="Search Incoming Queue"
                      className="w-full h-9 sm:h-8 pl-8 pr-7 text-base sm:text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-teal-600 focus:border-teal-600"
                    />
                    {incomingSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setIncomingSearchQuery('')}
                        aria-label="Clear search"
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {dcSlabMode === 'below_10000' && filteredSlabIncoming.length > 0 && (
                    <button
                      type="button"
                      onClick={handleSelectIncomingBatchUpTo10k}
                      className="h-9 sm:h-8 px-2.5 text-[11px] font-semibold text-teal-800 bg-white border border-teal-300 rounded-lg hover:bg-teal-50 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <Zap className="w-3.5 h-3.5 shrink-0" />
                      <span>Select Batch ≤ ₹10,000</span>
                    </button>
                  )}
                </div>

                {(incomingBillTypeCounts.length > 1 ||
                  incomingBillTypeFilter !== 'all') && (
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setIncomingBillTypeFilter('all')}
                      className={`px-2 py-0.5 rounded-md border text-[11px] font-medium whitespace-nowrap ${
                        incomingBillTypeFilter === 'all'
                          ? 'bg-teal-700 text-white border-teal-700'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      All ({currentSlabIncoming.length})
                    </button>
                    {incomingBillTypeCounts.map(([bt, count]) => (
                      <button
                        key={bt}
                        type="button"
                        onClick={() => setIncomingBillTypeFilter(bt)}
                        className={`px-2 py-0.5 rounded-md border text-[11px] font-medium whitespace-nowrap ${
                          incomingBillTypeFilter === bt
                            ? 'bg-teal-700 text-white border-teal-700'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {bt === 'Grievance Cell Bill' ? 'Grievance' : bt} ({count})
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {loading ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  Loading incoming bills...
                </div>
              ) : filteredSlabIncoming.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 space-y-2.5">
                  <p>
                    {incomingSearchQuery.trim()
                      ? 'No incoming bills match your search.'
                      : incomingBillTypeFilter !== 'all'
                        ? `No ${incomingBillTypeFilter} bills waiting in this incoming queue.`
                        : `No sent ${isAboveSlabMode ? 'Above Rs. 10,000' : 'Rs. 10,000 & Below'} bills from Bill Receive waiting to be sent to Verify Queue.`}
                  </p>
                  {(incomingBillTypeFilter !== 'all' || incomingSearchQuery.trim()) && (
                    <button
                      type="button"
                      onClick={() => {
                        setIncomingBillTypeFilter('all');
                        setIncomingSearchQuery('');
                      }}
                      className="px-2.5 py-1 text-[11px] font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100"
                    >
                      Show All Bill Types
                    </button>
                  )}
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDcBillSourceFilter('all')}
                      className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                    >
                      View DC Bill ({currentSlabDcBillClaims.length})
                    </button>
                  </div>
                </div>
              ) : (
                <div className="overflow-x-auto max-h-72 overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 font-medium z-10">
                      <tr>
                        <th className="py-2 px-3 w-9 text-center">
                          <input
                            type="checkbox"
                            aria-label={`Select all incoming ${
                              isAboveSlabMode
                                ? 'above Rs. 10,000'
                                : 'Rs. 10,000 and below'
                            } bills`}
                            checked={allIncomingSelected}
                            onChange={toggleSelectAllIncoming}
                            className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                          />
                        </th>
                        <th className="py-2 px-3 whitespace-nowrap">
                          S.No / Date
                        </th>
                        <th className="py-2 px-3">Insured Person (IP)</th>
                        <th className="py-2 px-3 whitespace-nowrap">
                          IP Number
                        </th>
                        <th className="py-2 px-3 whitespace-nowrap">Source</th>
                        <th className="py-2 px-3 whitespace-nowrap">
                          Bill Type
                        </th>
                        <th className="py-2 px-3 text-right whitespace-nowrap">
                          Claim (Rs.)
                        </th>
                        <th className="py-2 px-3 whitespace-nowrap">Status</th>
                        <th className="py-2 px-3 text-right whitespace-nowrap">
                          Action
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredSlabIncoming.map((c) => {
                        const isChecked = incomingSelectedIds.has(c.id);
                        const sentCwDate = c.sentToCaseworkAtIso
                          ? formatIsoTimestampDdMmYyyy(c.sentToCaseworkAtIso)
                          : '—';
                        return (
                          <tr
                            key={`merged-inc-${c.id}`}
                            className={`transition-colors ${
                              isChecked
                                ? 'bg-teal-50/70 hover:bg-teal-50'
                                : 'hover:bg-slate-50'
                            }`}
                          >
                            <td className="py-2 px-3 text-center">
                              <input
                                type="checkbox"
                                aria-label={`Select bill ${c.serialNumber}`}
                                checked={isChecked}
                                onChange={() => toggleIncomingRow(c.id)}
                                className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                              />
                            </td>
                            <td
                              onClick={() => onSelectClaim(c.id)}
                              className="py-2 px-3 cursor-pointer whitespace-nowrap"
                            >
                              <div className="font-mono font-bold text-teal-800">
                                {c.serialNumber}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500">
                                {c.receivedDate}
                              </div>
                            </td>
                            <td
                              onClick={() => onSelectClaim(c.id)}
                              className="py-2 px-3 cursor-pointer"
                            >
                              <div className="font-medium text-slate-900">
                                {c.insuredFullName}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {c.patientRelation || 'Self'}
                              </div>
                            </td>
                            <td
                              onClick={() => onSelectClaim(c.id)}
                              className="py-2 px-3 cursor-pointer font-mono text-slate-900 whitespace-nowrap"
                            >
                              {c.insuredNumber}
                            </td>
                            <td
                              onClick={() => onSelectClaim(c.id)}
                              className="py-2 px-3 cursor-pointer whitespace-nowrap"
                            >
                              {c.sentToCasework ? (
                                <div>
                                  <div className="text-[11px] font-semibold text-teal-800">
                                    From Case Worker
                                  </div>
                                  <div className="text-[10px] font-mono text-slate-500">
                                    {sentCwDate}
                                  </div>
                                </div>
                              ) : (
                                <span className="text-[11px] text-slate-500">
                                  In Progress
                                </span>
                              )}
                            </td>
                            <td
                              onClick={() => onSelectClaim(c.id)}
                              className="py-2 px-3 cursor-pointer text-slate-700 whitespace-nowrap"
                            >
                              <div>{c.billType || 'Medicine'}</div>
                              {c.billType === 'Spectacles' && (() => {
                                const sr = spectaclesRowMap.get(c.id);
                                if (!sr) return null;
                                if (sr.eligibilityStatus === 'repeat_flag') {
                                  const autoObj = getAutoSpectaclesObjectionForClaims(
                                    [c],
                                    claims,
                                    dcBillExtraLookup
                                  );
                                  const prevExtra = autoObj.conflicts[0]?.existingClaim
                                    ? dcBillExtraLookup.get(autoObj.conflicts[0].existingClaim.id)
                                    : undefined;
                                  return (
                                    <div className="mt-0.5 space-y-0.5">
                                      <div
                                        title={autoObj.reason || `Repeat within 5 yrs of ${sr.repeatWithSerials.join(', ')}`}
                                        className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[9.5px] font-bold rounded bg-rose-100 text-rose-900 border border-rose-300"
                                      >
                                        <AlertTriangle className="w-2.5 h-2.5" />
                                        <span>
                                          Repeat 5-Yr ({sr.repeatWithSerials[0]})
                                          {prevExtra?.dcBillNumber
                                            ? ` · DC ${prevExtra.dcBillNumber}`
                                            : ''}
                                        </span>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setObjectionError(null);
                                          setObjectionTargetClaims([c]);
                                        }}
                                        className="block px-1.5 py-0.5 text-[9.5px] font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded"
                                      >
                                        Object (Auto DC Details)
                                      </button>
                                    </div>
                                  );
                                }
                                return (
                                  <div className="mt-0.5 text-[9.5px] font-semibold text-emerald-700">
                                    5-Yr OK{sr.patientName ? ` · ${sr.patientName}` : ''}
                                  </div>
                                );
                              })()}
                            </td>
                            <td
                              onClick={() => onSelectClaim(c.id)}
                              className={`py-2 px-3 cursor-pointer text-right font-mono font-semibold whitespace-nowrap ${
                                isAboveSlabMode
                                  ? 'text-amber-800'
                                  : 'text-slate-900'
                              }`}
                            >
                              {formatRs(c.claimedAmount)}
                            </td>
                            <td
                              onClick={() => onSelectClaim(c.id)}
                              className="py-2 px-3 cursor-pointer text-slate-700 whitespace-nowrap"
                            >
                              <div>{STATUS_LABELS[c.status] || c.status}</div>
                              {(isAboveSlabMode || isAbove10kClaim(c)) && (() => {
                                const ms = parseMsSanction(c);
                                if (!ms) {
                                  return (
                                    <span className="mt-0.5 inline-block px-1.5 py-0.5 text-[9.5px] font-semibold rounded bg-slate-100 text-slate-700 border border-slate-300">
                                      MS: Not Sent
                                    </span>
                                  );
                                }
                                if (ms.status === 'approved') {
                                  return (
                                    <span className="mt-0.5 inline-block px-1.5 py-0.5 text-[9.5px] font-semibold rounded bg-emerald-100 text-emerald-900 border border-emerald-300">
                                      MS OK ₹{formatRs(ms.approvedAmount)} · {formatIsoDdMmYyyy(ms.returnDateIso)}
                                    </span>
                                  );
                                }
                                if (ms.status === 'objection') {
                                  return (
                                    <span className="mt-0.5 inline-block px-1.5 py-0.5 text-[9.5px] font-semibold rounded bg-rose-100 text-rose-900 border border-rose-300">
                                      MS Obj · {formatIsoDdMmYyyy(ms.returnDateIso)}
                                    </span>
                                  );
                                }
                                const days = computeHospitalDays(ms.sentDateIso);
                                return (
                                  <span className="mt-0.5 inline-block px-1.5 py-0.5 text-[9.5px] font-semibold rounded bg-amber-100 text-amber-900 border border-amber-300">
                                    MS Pending{days !== null ? ` (${days}d)` : ''}
                                  </span>
                                );
                              })()}
                            </td>
                            <td
                              className="py-2 px-3 text-right whitespace-nowrap"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="inline-flex items-center gap-1">
                                {(isAboveSlabMode || isAbove10kClaim(c)) && (
                                  <button
                                    type="button"
                                    onClick={() => setMsSanctionClaim(c)}
                                    title="Record MS, ESI Hospital, Mysore approval / return / objection date"
                                    className="px-2 py-1 text-[11px] font-medium text-amber-900 bg-amber-50 border border-amber-300 rounded hover:bg-amber-100 inline-flex items-center gap-1"
                                  >
                                    <Building2 className="w-3 h-3" />
                                    <span>MS Sanction</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setObjectionError(null);
                                    setObjectionTargetClaims([c]);
                                  }}
                                  title="Raise bill objection and return to BILL RECEIVE"
                                  className="px-2 py-1 text-[11px] font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded hover:bg-rose-100 inline-flex items-center gap-1"
                                >
                                  <AlertTriangle className="w-3 h-3" />
                                  <span>Objection</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>
      )}
      {!isSingleFocus && activeStep === 1 && (
        <div className="no-print flex justify-end px-1">
          <button
            type="button"
            onClick={() => setActiveStep(2)}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 inline-flex items-center gap-1.5"
          >
            <span>Next: Step 2 Verify Queue ({verifyQueueLiveCount}) →</span>
          </button>
        </div>
      )}

      {objectionTargetClaims.length > 0 && (() => {
        const autoSpecObj = getAutoSpectaclesObjectionForClaims(
          objectionTargetClaims,
          claims,
          dcBillExtraLookup
        );
        return (
          <BillObjectionModal
            claims={objectionTargetClaims}
            submitting={submittingObjection}
            error={objectionError}
            initialReason={autoSpecObj.reason}
            autoFilledHint={
              autoSpecObj.reason
                ? 'Auto-fetched from last 5 years Spectacles claim & saved DC Bill details. Review or edit before submitting.'
                : undefined
            }
            onConfirm={(reason) => void handleConfirmIncomingObjection(reason)}
            onClose={() => {
              if (!submittingObjection) {
                setObjectionTargetClaims([]);
                setObjectionError(null);
              }
            }}
          />
        );
      })()}

      {msSanctionClaim && (
        <MsSanctionModal
          claim={msSanctionClaim}
          actor={actor}
          onSaved={(_json, ms, objected) => {
            setError(null);
            setNotice(
              objected
                ? `S.No ${msSanctionClaim.serialNumber}: MS Objection recorded & returned to Objection Bills.`
                : ms.status === 'approved'
                  ? `S.No ${msSanctionClaim.serialNumber}: MS Approved ₹${formatRs(ms.approvedAmount)} on ${formatIsoDdMmYyyy(ms.returnDateIso)} — ready to forward to Payment.`
                  : `S.No ${msSanctionClaim.serialNumber}: MS Sanction updated (${ms.status || 'pending'}).`
            );
            setMsSanctionClaim(null);
            onCaseMutated();
          }}
          onClose={() => setMsSanctionClaim(null)}
        />
      )}

      {(isSingleFocus || activeStep === 3) && (
      <>
      {!isSingleFocus && (
        <div className="no-print flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setActiveStep(2)}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Step 2</span>
            </button>
            <div
              role="tablist"
              aria-label="DC Bill amount slab option"
              className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg"
            >
              <button
                type="button"
                role="tab"
                aria-selected={dcSlabMode === 'below_10000'}
                onClick={() => handleSwitchDcSlabMode('below_10000')}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap transition-colors ${
                  dcSlabMode === 'below_10000'
                    ? 'bg-teal-700 text-white shadow-xs'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                ≤ ₹10,000 ({belowLimitCount})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={dcSlabMode === 'above_10000'}
                onClick={() => handleSwitchDcSlabMode('above_10000')}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap transition-colors ${
                  dcSlabMode === 'above_10000'
                    ? 'bg-amber-700 text-white shadow-xs'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                &gt; ₹10,000 ({aboveLimitCount})
              </button>
            </div>
          </div>
          <span className="text-[11px] text-slate-500">
            Step 3: Pharmacist Scrutiny Statement &amp; DC Bill — Entry, Save &amp; Print (bills saved in other DC Bills are hidden)
          </span>
        </div>
      )}
      {/* Compact Action & Nudi 6.0 Kannada Version Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 sm:gap-2.5">
        <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto max-w-full pb-0.5 sm:pb-0 sm:flex-wrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {/* Inline Nudi 6.0 Version Selector */}
          <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2 py-1">
            <Keyboard className="w-3.5 h-3.5 text-teal-700 shrink-0" />
            <select
              aria-label="DC Bill Typing Language / Nudi Version"
              value={inputModeSelectValue}
              onChange={(e) => handleInputModeChange(e.target.value)}
              className="text-xs font-medium bg-transparent text-slate-800 focus:outline-none pr-1"
            >
              <option value="phonetic">Nudi 6.0 Phonetic (ಕನ್ನಡ + Eng)</option>
              <option value="kagapa">Nudi 6.0 KaGaPa (ಕನ್ನಡ)</option>
              <option value="en">English Only</option>
            </select>
            {nudiEnabled && (
              <button
                type="button"
                onClick={() => setShowKeypad(!showKeypad)}
                className="px-2 py-0.5 text-[11px] font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded hover:bg-teal-100 whitespace-nowrap"
              >
                {showKeypad ? 'Hide Keys' : 'ಕನ್ನಡ Keys'}
              </button>
            )}
          </div>

          {onCloseFocus && (
            <button
              type="button"
              onClick={onCloseFocus}
              className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              <span>Close</span>
            </button>
          )}

          {isSingleFocus ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5 whitespace-nowrap">
                Above Rs. 10,000 Bill · S.No {focusClaim?.serialNumber} (Same DC Bill Format)
              </span>
              {focusClaim && isAbove10kClaim(focusClaim) && (() => {
                const ms = parseMsSanction(focusClaim);
                const approved = isMsSanctionApprovedForPayment(focusClaim);
                return (
                  <button
                    type="button"
                    onClick={() => setMsSanctionClaim(focusClaim)}
                    className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-md border inline-flex items-center gap-1 whitespace-nowrap ${
                      approved
                        ? 'bg-emerald-50 text-emerald-900 border-emerald-300 hover:bg-emerald-100'
                        : ms?.status === 'objection'
                          ? 'bg-rose-50 text-rose-900 border-rose-300 hover:bg-rose-100'
                          : 'bg-amber-100 text-amber-950 border-amber-400 hover:bg-amber-200'
                    }`}
                  >
                    <Building2 className="w-3.5 h-3.5" />
                    <span>
                      {approved && ms
                        ? `MS Approved ₹${formatRs(ms.approvedAmount)} (${formatIsoDdMmYyyy(ms.returnDateIso)})`
                        : ms?.status === 'objection'
                          ? 'MS Objection — Update'
                          : ms?.status === 'pending'
                            ? `MS Pending (${computeHospitalDays(ms.sentDateIso) ?? 0}d) — Update`
                            : 'MS Sanction: Not Sent'}
                    </span>
                  </button>
                );
              })()}
            </div>
          ) : (
            <>
              {savedBills.length > 0 && (
                <select
                  aria-label="Saved DC Bills"
                  value={activeDcBillId || ''}
                  onChange={(e) => handleSelectSavedBill(e.target.value)}
                  className="px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-teal-700"
                >
                  <option value="">New / Current ({dcBillNumber})</option>
                  {savedBills.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.dcBillNumber} · {b.billDate} · Rs.{' '}
                      {formatRs(b.grossSanctionTotal)}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                onClick={handleNewDcBill}
                className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>New DC Bill</span>
              </button>

              <button
                type="button"
                onClick={() => setShowBillPicker((prev) => !prev)}
                className={`px-3 py-2 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 whitespace-nowrap ${
                  showBillPicker
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <CheckSquare className="w-3.5 h-3.5" />
                <span>
                  Select Bills ({activeClaims.length}/{sortedClaims.length})
                </span>
              </button>

              {isAboveSlabMode && (
                <span className="text-[11px] font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5 whitespace-nowrap">
                  Above Rs. 10,000 DC Bill Active
                </span>
              )}
            </>
          )}
        </div>

        <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto max-w-full">
          {canDeleteCurrent && (
            <button
              type="button"
              disabled={deleting}
              onClick={() => void handleDeleteCurrent()}
              className="px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 inline-flex items-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{deleting ? 'Deleting...' : 'Delete'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 border border-emerald-700 rounded-lg hover:bg-emerald-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{saving ? 'Forwarding...' : 'Forward to Payment'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowPrintPreview(true)}
            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Preview</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="px-3 py-1.5 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print {printPaperSize.toUpperCase()}</span>
          </button>
        </div>
      </div>

      {/* Hidden Bills Above Rs. 10,000 Drawer (strictly excluded from DC Bill) */}
      {showHiddenBills && aboveLimitCount > 0 && (
        <div className="no-print bg-amber-50/60 border border-amber-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-amber-200/70">
            <div className="min-w-0">
              <span className="text-xs font-semibold text-amber-950">
                Hidden Bills Above Rs. 10,000 ({aboveLimitCount})
              </span>
              <p className="text-[11px] text-amber-900/80">
                These bills exceed Rs. 10,000 and are strictly excluded from DC
                Bill totals, saving, and A4 printouts. Click DC Bill Format to
                view, edit, or print.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowHiddenBills(false)}
              aria-label="Close hidden bills panel"
              className="p-1 text-amber-700 hover:text-amber-950 rounded"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {aboveLimitDcBillClaims.map((c) => (
              <div
                key={c.id}
                className="flex items-start justify-between gap-2 p-2.5 text-xs rounded-lg bg-white border border-amber-200"
              >
                <div className="min-w-0 leading-snug">
                  <p className="font-mono font-semibold text-slate-900">
                    {c.serialNumber} ·{' '}
                    <span className="font-sans font-medium">
                      {c.insuredFullName}
                    </span>
                  </p>
                  <p className="text-[11px] font-mono text-slate-600">
                    IP {c.insuredNumber} · {c.receivedDate}
                  </p>
                  <p className="text-[11px] font-medium text-amber-900">
                    {c.billType || 'Medicine'} · Claim: Rs.{' '}
                    {formatRs(c.claimedAmount)}
                    {c.billType === 'Spectacles' && (() => {
                      const sr = spectaclesRowMap.get(c.id);
                      if (!sr) return null;
                      return sr.eligibilityStatus === 'repeat_flag' ? (
                        <span className="ml-1.5 px-1.5 py-0.5 text-[9.5px] font-bold rounded bg-rose-100 text-rose-900 border border-rose-300">
                          Repeat 5-Yr ({sr.repeatWithSerials[0]})
                        </span>
                      ) : (
                        <span className="ml-1.5 text-[10px] font-semibold text-emerald-700">
                          5-Yr OK
                        </span>
                      );
                    })()}
                  </p>
                  {(() => {
                    const ms = parseMsSanction(c);
                    if (!ms) {
                      return (
                        <p className="mt-0.5 text-[10px] font-semibold text-slate-600">
                          MS Mysore: Not Sent (Payment locked)
                        </p>
                      );
                    }
                    if (ms.status === 'approved') {
                      return (
                        <p className="mt-0.5 text-[10px] font-semibold text-emerald-800">
                          MS Approved ₹{formatRs(ms.approvedAmount)} · Ret {formatIsoDdMmYyyy(ms.returnDateIso)}
                        </p>
                      );
                    }
                    if (ms.status === 'objection') {
                      return (
                        <p className="mt-0.5 text-[10px] font-semibold text-rose-800">
                          MS Objection · {formatIsoDdMmYyyy(ms.returnDateIso)}
                        </p>
                      );
                    }
                    return (
                      <p className="mt-0.5 text-[10px] font-semibold text-amber-800">
                        MS Pending · Sent {formatIsoDdMmYyyy(ms.sentDateIso)} ({computeHospitalDays(ms.sentDateIso) ?? 0}d)
                      </p>
                    );
                  })()}
                </div>
                <div className="flex flex-col gap-1 shrink-0 self-center">
                  <button
                    type="button"
                    onClick={() => setMsSanctionClaim(c)}
                    className="px-2 py-1 text-[10.5px] font-semibold text-amber-950 bg-amber-100 border border-amber-300 rounded hover:bg-amber-200 whitespace-nowrap inline-flex items-center justify-center gap-1"
                  >
                    <Building2 className="w-3 h-3" />
                    <span>MS Sanction</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFocusedAboveBill({ claim: c })}
                    className="px-2.5 py-1.5 text-[11px] font-medium text-white bg-teal-700 rounded hover:bg-teal-800 whitespace-nowrap"
                  >
                    DC Bill Format
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Focused Single-Bill DC Bill Format Modal (for Above Rs. 10,000 bills) */}
      {!isSingleFocus && focusedAboveBill && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`DC Bill Format for ${focusedAboveBill.claim.serialNumber}`}
          className="no-print fixed inset-0 z-50 bg-slate-900/60 overflow-y-auto p-3 sm:p-6"
        >
          <div className="max-w-[1280px] mx-auto bg-slate-50 rounded-xl shadow-2xl border border-slate-300 p-4 sm:p-5">
            <PharmacistCaseWorkView
              claims={claims}
              bankMap={bankMap}
              loading={false}
              actor={actor}
              onSelectClaim={onSelectClaim}
              onNewBill={onNewBill}
              onCaseMutated={() => {
                void loadSavedBills();
                onCaseMutated();
              }}
              focusClaim={focusedAboveBill.claim}
              initialDcBill={focusedAboveBill.dcBill ?? null}
              initialSavedBills={savedBills}
              reservedBillNumbers={childReservedBillNumbers}
              onCloseFocus={() => {
                setFocusedAboveBill(null);
                void loadSavedBills();
              }}
            />
          </div>
        </div>
      )}

      {/* Optional Bill Selector Drawer */}
      {showBillPicker && (
        <div className="no-print bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <div className="min-w-0">
              <span className="text-xs font-semibold text-slate-900">
                {isAboveSlabMode
                  ? `Select bills > Rs. 10,000 / ರೂ. 10,000 ಮೇಲ್ಪಟ್ಟ ಬಿಲ್‌ಗಳು (${dcBillNumber})`
                  : `Select received bills ≤ Rs. 10,000 / ಸ್ವೀಕೃತ ಬಿಲ್‌ಗಳನ್ನು ಆಯ್ಕೆಮಾಡಿ (${dcBillNumber})`}
              </span>
              <p className="text-[11px] text-slate-500">
                {isAboveSlabMode
                  ? 'Showing bills above Rs. 10,000 forwarded from Verify Queue. Bills already saved in another DC Bill are hidden automatically.'
                  : 'Showing bills of Rs. 10,000 & below forwarded from Verify Queue. Bills already saved in another DC Bill are hidden automatically.'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setExcludedClaimIds([])}
                className="px-2.5 py-1 text-[11px] font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded hover:bg-teal-100 inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Include All</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setExcludedClaimIds(sortedClaims.map((c) => c.id))
                }
                className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50"
              >
                Clear All
              </button>
              <button
                type="button"
                onClick={() => setShowBillPicker(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {sortedClaims.length === 0 ? (
            <p className="text-xs text-slate-500">
              {isAboveSlabMode
                ? 'No bills above Rs. 10,000 forwarded to DC Bill yet.'
                : 'No eligible bills (Rs. 10,000 & below) forwarded to DC Bill yet.'}
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-60 overflow-y-auto pr-1">
              {sortedClaims.map((c) => {
                const checked = !excludedClaimIds.includes(c.id);
                return (
                  <label
                    key={c.id}
                    className={`flex items-start gap-2 p-2 text-xs rounded-lg border cursor-pointer ${
                      checked
                        ? 'bg-teal-50/50 border-teal-200 text-slate-900'
                        : 'bg-white border-slate-200 text-slate-500'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleClaimIncluded(c.id)}
                      className="mt-0.5 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                    />
                    <span className="min-w-0 leading-snug">
                      <span className="font-mono font-semibold text-slate-900">
                        {c.serialNumber}
                      </span>{' '}
                      · <span className="truncate">{c.insuredFullName}</span>
                      <span className="block text-[11px] font-mono text-slate-500">
                        IP {c.insuredNumber} · Rs. {formatRs(c.claimedAmount)}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeQueuedClaims.length > 0 && !isSingleFocus && !isAboveSlabMode && !isLockedToSavedBill && (
        <div className="no-print flex flex-wrap items-center justify-between gap-2.5 p-3 bg-amber-50 border border-amber-300 rounded-lg text-xs text-amber-950">
          <div className="min-w-0 leading-snug">
            <span className="font-semibold">
              Rs. 9,999 limit reached — moved to Next DC Bill:
            </span>{' '}
            <span className="font-mono font-bold">
              {activeQueuedClaims.map((c) => `S.No ${c.serialNumber}`).join(', ')}
            </span>{' '}
            <span className="text-amber-800">
              (Current DC Bill stays ≤ Rs. 9,999)
            </span>
          </div>
          <button
            type="button"
            onClick={handleOpenNextDcBillWithQueued}
            className="px-3 py-1.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-md whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span>Open Next New DC Bill</span>
          </button>
        </div>
      )}

      {notice && (
        <div className="no-print p-3 bg-teal-50 border border-teal-200 rounded-lg text-xs text-teal-800">
          {notice}
        </div>
      )}
      {error && (
        <div className="no-print p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
          {error}
        </div>
      )}

      {entryLayout === 'format' ? (
        <div className="no-print bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
          <div className="px-3.5 py-2.5 sm:px-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setEntryLayout('cards')}
                className="px-2.5 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Edit Entry</span>
              </button>
              <button
                type="button"
                onClick={() => setEntryLayout('table')}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Table2 className="w-3.5 h-3.5" />
                <span>Table View</span>
              </button>
              <span className="text-xs font-bold text-slate-900 truncate">
                Official DC Bill Format ({dcBillNumber})
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowPrintPreview(true)}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Full Preview</span>
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print A4</span>
              </button>
            </div>
          </div>

          <div className="p-2.5 sm:p-5 bg-slate-100 overflow-x-auto">
            <div
              className={`mx-auto bg-white shadow-lg border border-slate-300 box-border ${
                printOrientation === 'portrait'
                  ? 'min-w-[680px] w-[210mm] max-w-full p-[6mm]'
                  : 'min-w-[820px] w-[297mm] max-w-full p-[7mm]'
              }`}
            >
              {renderSheetContent(true)}
            </div>
          </div>
        </div>
      ) : (
        <>
          {renderSheetContent(false)}

          {/* Automatically Displayed Official DC Bill Format once all entry data is added */}
          {entryLayout === 'cards' && entryCompletion.allComplete && (
            <div
              ref={autoFormatSectionRef}
              className="no-print bg-white border-2 border-emerald-400 rounded-xl overflow-hidden shadow-sm"
            >
              <div className="px-3.5 py-2.5 sm:px-4 bg-emerald-50 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-emerald-950">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>Official DC Bill Format (All Data Added)</span>
                  </div>
                  <p className="text-[11px] text-emerald-800">
                    Review the exact DC Bill format below. Ready to Print A4 or Forward to Payment.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setEntryLayout('format')}
                    className="px-2.5 py-1.5 text-xs font-medium text-emerald-900 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-100/60 inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Open Full</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePrint}
                    className="px-2.5 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print A4</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSave()}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-60"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{saving ? 'Forwarding...' : 'Forward to Payment'}</span>
                  </button>
                </div>
              </div>

              <div className="p-2.5 sm:p-5 bg-slate-100 overflow-x-auto">
                <div
                  className={`mx-auto bg-white shadow-lg border border-slate-300 box-border ${
                    printOrientation === 'portrait'
                      ? 'min-w-[680px] w-[210mm] max-w-full p-[6mm]'
                      : 'min-w-[820px] w-[297mm] max-w-full p-[7mm]'
                  }`}
                >
                  {renderSheetContent(true)}
                </div>
              </div>
            </div>
          )}
        </>
      )}
      </>
      )}

      {/* A4 Print Preview Modal */}
      {showPrintPreview &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="DC Bill Print Preview"
            className="no-print fixed inset-0 z-50 flex flex-col bg-slate-900/70 backdrop-blur-[2px]"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                closePrintPreview();
              }
            }}
          >
            <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3 bg-white border-b border-slate-200 shadow-sm">
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900 leading-tight">
                  DC Bill Print Preview / ಮುದ್ರಣ ಪೂರ್ವವೀಕ್ಷಣೆ
                </h2>
                <p className="text-xs text-slate-600 truncate mt-0.5">
                  <span className="font-mono font-semibold text-slate-800">
                    {dcBillNumber}
                  </span>{' '}
                  · {billDate} · {printPaperSize.toUpperCase()}{' '}
                  {printOrientation === 'portrait' ? 'Portrait' : 'Landscape'}
                  {printDuplexEdge !== 'none'
                    ? ` · ${getDuplexEdgeLabel(printDuplexEdge)}`
                    : ''}
                  {notice ? ` · ${notice}` : ''}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Preview paper size"
                  value={printPaperSize}
                  onChange={(e) =>
                    setPrintPaperSize(e.target.value as PaperSizeOption)
                  }
                  className="px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-teal-700"
                >
                  {PAPER_SIZE_OPTIONS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Preview orientation"
                  value={printOrientation}
                  onChange={(e) =>
                    setPrintOrientation(
                      e.target.value as 'landscape' | 'portrait'
                    )
                  }
                  className="px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-teal-700"
                >
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>

                <select
                  aria-label="Preview duplex binding edge"
                  value={printDuplexEdge}
                  onChange={(e) =>
                    setPrintDuplexEdge(e.target.value as DuplexEdgeOption)
                  }
                  className="px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-teal-700"
                >
                  {DUPLEX_EDGE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Preview copy set"
                  value={effectiveCopyMode}
                  onChange={(e) =>
                    setPrintCopyMode(
                      e.target.value as 'all' | 'sanction' | 'payment' | 'office'
                    )
                  }
                  className="px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-teal-700"
                >
                  <option value="all">
                    {isAbove10kPrintSet
                      ? 'All 3 Copies (Sanction · Payment · Office)'
                      : 'All 2 Copies (Payment · Office)'}
                  </option>
                  {availablePrintCopies.map((cp) => (
                    <option key={cp.id} value={cp.id}>
                      Only {cp.shortLabel}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={handlePrint}
                  className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>
                    Print {printPaperSize.toUpperCase()} ({selectedPrintCopies.length}{' '}
                    {selectedPrintCopies.length === 1 ? 'Copy' : 'Copies'})
                  </span>
                </button>

                <button
                  type="button"
                  onClick={closePrintPreview}
                  aria-label="Close print preview"
                  className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Close</span>
                </button>
              </div>
            </div>

            <div
              className="flex-1 overflow-auto p-4 sm:p-6 bg-slate-200/70 space-y-6"
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  closePrintPreview();
                }
              }}
            >
              {selectedPrintCopies.map((cp) => (
                <div
                  key={cp.id}
                  className={`mx-auto bg-white shadow-2xl border border-slate-300 box-border transition-all duration-150 ${
                    printOrientation === 'portrait'
                      ? 'w-[210mm] max-w-full min-h-[297mm] p-[6mm]'
                      : 'w-[297mm] max-w-full min-h-[210mm] p-[7mm]'
                  }`}
                >
                  {renderSheetContent(true, cp.badgeText)}
                </div>
              ))}
            </div>
          </div>,
          document.body
        )}

      {/* A4 Print Portal (only active sheet mounts it so nested single-bill modal prints cleanly) */}
      {!focusedAboveBill &&
        createPortal(
          <div id="a4-dc-bill-print-portal" className="hidden">
            {selectedPrintCopies.map((cp) => (
              <div key={cp.id} className="dc-bill-print-copy">
                {renderSheetContent(true, cp.badgeText)}
              </div>
            ))}
          </div>,
          document.body
        )}
    </div>
  );
};
