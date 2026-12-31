import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  FileSpreadsheet,
  FileText,
  History,
  LayoutGrid,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import { useConfirm } from '../contexts/ConfirmContext';
import { useLiveCalendar } from '../hooks/useLiveCalendar';
import { formatFriendlyError } from '../lib/firebase';
import { forwardClaimsToPayment } from '../services/claimsService';
import {
  fetchDcBills,
  parseDcRows,
  parseIncludedClaimIds,
  parseSettlementDetails,
} from '../services/dcBillService';
import { PaymentUtrEntryPanel } from './PaymentUtrEntryPanel';
import {
  deletePaymentPrint,
  fetchPaymentPrints,
  savePaymentPrint,
} from '../services/paymentPrintService';
import { buildRecentFyShortOptions } from '../services/sequenceAndDuplicateService';
import {
  DcBillRecord,
  DcBillRowState,
  formatDdMmYyyy,
  formatIsoTimestampDdMmYyyy,
  formatRs,
  getDcFinancialYearShort,
  IpBankAccount,
  isReviewerRole,
  OFFICE_INFO,
  PaymentPrintRecord,
  ReimbursementClaim,
  StaffPublic,
} from '../types/claims';
import { KANNADA_OFFICE_INFO } from '../utils/nudiKannada';
import {
  isTestOrZeroGrievance,
  sumRs,
  validateClaimForAnnexure,
} from '../utils/ledgerStore';
import {
  formatIsoDdMmYyyy,
  isAbove10kClaim,
  parseMsSanction,
} from '../utils/msSanction';
import {
  buildPrintPageStyle,
  DUPLEX_EDGE_OPTIONS,
  DuplexEdgeOption,
  getDuplexEdgeLabel,
} from '../utils/printLayout';

interface PaymentSectionViewProps {
  claims: ReimbursementClaim[];
  bankMap: Record<string, IpBankAccount>;
  loading: boolean;
  actor: StaffPublic;
  refreshTick: number;
  onSelectClaim: (claimId: string) => void;
  onNewBill: () => void;
  onPaymentMutated: () => void;
}

interface AnnexureRow {
  key: string;
  slNo: string;
  dcBillNumber: string;
  ipNumber: string;
  accountHolderName: string;
  accountNumber: string;
  bankName: string;
  branchName: string;
  ifscCode: string;
  amount: number;
  isAbove10k?: boolean;
  isDirectClaim?: boolean;
}

const LETTER_STATE_KEY = 'esi_payment_annexure_meta_v1';
const ROW_EDITS_KEY = 'esi_payment_annexure_edits_v1';
const MANUAL_ROWS_KEY = 'esi_payment_annexure_manual_v1';
const LETTER_PREFIX = 'ESID BELAWADI';

interface RowEditFields {
  dcBillNumber?: string;
  ipNumber?: string;
  accountHolderName?: string;
  accountNumber?: string;
  bankName?: string;
  branchName?: string;
  ifscCode?: string;
  amount?: string;
}

interface ManualAnnexureRow {
  key: string;
  dcBillNumber: string;
  ipNumber: string;
  accountHolderName: string;
  accountNumber: string;
  bankName: string;
  branchName: string;
  ifscCode: string;
  amount: number;
}

function isCleanText(val?: string): boolean {
  const trimmed = (val || '').trim();
  return trimmed.length > 0 && trimmed !== '—' && trimmed !== '-';
}

function loadStoredJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as T;
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

interface StoredLetterMeta {
  seq: number;
  fyShort: string;
  letterNumber: string;
  letterDate: string;
}

function parseNumeric(raw?: string): number {
  if (!raw) return 0;
  const cleaned = String(raw).replace(/,/g, '').trim();
  if (!cleaned) return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function formatLetterNumber(seq: number, fyShort: string): string {
  const safeSeq = Math.max(1, Math.floor(seq || 1));
  return `${LETTER_PREFIX}/${safeSeq}/${fyShort}`;
}

function extractSeqFromLetterNo(letterNo: string): number | null {
  const match = /\/(\d{1,6})\/\d{4}-\d{2}\s*$/.exec(letterNo.trim());
  if (!match) return null;
  const parsed = parseInt(match[1], 10);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : null;
}

function getQueuedAgeDays(dateStr: string | undefined): number {
  const raw = String(dateStr || '').trim();
  if (!raw) return 0;
  let parsed: Date | null = null;
  const dmy = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(raw);
  const ymd = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(raw);
  if (dmy) {
    parsed = new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
  } else if (ymd) {
    parsed = new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]));
  }
  if (!parsed || Number.isNaN(parsed.getTime())) return 0;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffMs = today.getTime() - parsed.getTime();
  return diffMs > 0 ? Math.floor(diffMs / 86400000) : 0;
}

function getRowSanctionAmount(
  row: DcBillRowState | undefined,
  claim: ReimbursementClaim | undefined
): number {
  let sum = 0;
  let hasExplicit = false;
  if (row) {
    if ((row.sanctionAmount ?? '').trim() !== '') {
      hasExplicit = true;
      sum += parseNumeric(row.sanctionAmount);
    }
    if (Array.isArray(row.extraLines)) {
      for (const ln of row.extraLines) {
        if ((ln.sanctionAmount ?? '').trim() !== '') {
          hasExplicit = true;
          sum += parseNumeric(ln.sanctionAmount);
        }
      }
    }
  }
  if (!hasExplicit && claim && claim.approvedAmount > 0) {
    sum = Number(claim.approvedAmount) || 0;
  }
  return Math.round(sum * 100) / 100;
}

function loadInitialLetterMeta(): StoredLetterMeta {
  const fyShort = getDcFinancialYearShort();
  const today = formatDdMmYyyy();
  try {
    const raw = localStorage.getItem(LETTER_STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredLetterMeta> | null;
      if (
        parsed &&
        typeof parsed === 'object' &&
        parsed.letterNumber &&
        typeof parsed.seq === 'number'
      ) {
        const storedFy = (parsed.fyShort || '').trim();
        // Reset sequence, letter number, and date automatically when a new Financial Year starts (01-04-YYYY)
        if (storedFy && storedFy !== fyShort) {
          return {
            seq: 1,
            fyShort,
            letterNumber: formatLetterNumber(1, fyShort),
            letterDate: today,
          };
        }
        return {
          seq: Math.max(1, Math.floor(parsed.seq)),
          fyShort: storedFy || fyShort,
          letterNumber: parsed.letterNumber,
          letterDate: parsed.letterDate || today,
        };
      }
    }
  } catch {
    // Ignore corrupt local metadata
  }
  return {
    seq: 1,
    fyShort,
    letterNumber: formatLetterNumber(1, fyShort),
    letterDate: today,
  };
}

type PaperSizeId = 'a4' | 'legal' | 'a5' | 'letter';

const PAPER_SPEC: Record<
  PaperSizeId,
  {
    label: string;
    cssName: string;
    portraitMm: [number, number];
    marginMm: number;
  }
> = {
  a4: { label: 'A4', cssName: 'A4', portraitMm: [210, 297], marginMm: 6 },
  legal: {
    label: 'Legal',
    cssName: 'legal',
    portraitMm: [215.9, 355.6],
    marginMm: 6,
  },
  a5: { label: 'A5', cssName: 'A5', portraitMm: [148, 210], marginMm: 5 },
  letter: {
    label: 'Letter',
    cssName: 'letter',
    portraitMm: [215.9, 279.4],
    marginMm: 6,
  },
};

interface ColumnPctWidths {
  checkbox?: number;
  slNo: number;
  dcBill: number;
  ipNo: number;
  holderName: number;
  accountNo: number;
  bankBranch: number;
  ifsc: number;
  amount: number;
}

function estimateWrappedLines(text: string, charsPerLine: number): number {
  if (!text) return 1;
  const safeCap = Math.max(4, charsPerLine);
  const parts = String(text).split(/\r?\n/);
  let lines = 0;
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) {
      lines += 1;
      continue;
    }
    const words = trimmed.split(/\s+/);
    let currentLen = 0;
    let partLines = 1;
    for (const w of words) {
      if (w.length > safeCap) {
        if (currentLen > 0) partLines += 1;
        partLines += Math.ceil(w.length / safeCap) - 1;
        currentLen = w.length % safeCap;
      } else if (currentLen === 0) {
        currentLen = w.length;
      } else if (currentLen + 1 + w.length <= safeCap) {
        currentLen += 1 + w.length;
      } else {
        partLines += 1;
        currentLen = w.length;
      }
    }
    lines += partLines;
  }
  return Math.max(1, lines);
}

function computeColumnWidths(
  rows: AnnexureRow[],
  totalAmt: number,
  includeCheckbox: boolean
): ColumnPctWidths {
  let maxSl = 5; // "SL No"
  let maxDc = 10; // "DC Bill No"
  let maxIp = 10; // "IP Number"
  let maxName = 16; // "Account Holder"
  let maxAcc = 14; // "Account Number"
  let maxBank = 18; // "Bank & Branch"
  let maxIfsc = 11; // "IFSC Code" / 11-char IFSC
  let maxAmt = Math.max(11, formatRs(totalAmt).length + 1);

  for (const r of rows) {
    if (r.slNo.length > maxSl) maxSl = r.slNo.length;
    if (r.dcBillNumber.length > maxDc) maxDc = r.dcBillNumber.length;
    if (r.ipNumber.length > maxIp) maxIp = r.ipNumber.length;
    if (r.accountHolderName.length > maxName) maxName = r.accountHolderName.length;
    if (r.accountNumber.length > maxAcc) maxAcc = r.accountNumber.length;
    const bankLineLen = Math.max(r.bankName.length, r.branchName.length);
    if (bankLineLen > maxBank) maxBank = bankLineLen;
    if (r.ifscCode.length > maxIfsc) maxIfsc = r.ifscCode.length;
    const amtLen = formatRs(r.amount).length + 1;
    if (amtLen > maxAmt) maxAmt = amtLen;
  }

  // Clamp weights so wrapping columns get extra room without crushing code/amount columns
  const wSl = Math.min(6.5, Math.max(4.5, maxSl + 1));
  const wDc = Math.min(18, Math.max(10, maxDc + 2));
  const wIp = Math.min(16, Math.max(11, maxIp + 1.5));
  const wName = Math.min(30, Math.max(14, maxName * 0.85 + 2));
  const wAcc = Math.min(20, Math.max(13, maxAcc + 1.5));
  const wBank = Math.min(32, Math.max(16, maxBank * 0.85 + 2));
  const wIfsc = Math.min(14, Math.max(11, maxIfsc + 1.5));
  const wAmt = Math.min(16, Math.max(11, maxAmt + 2));

  const sum = wSl + wDc + wIp + wName + wAcc + wBank + wIfsc + wAmt;
  const checkbox = includeCheckbox ? 3.5 : 0;
  const target = 100 - checkbox;

  return {
    ...(includeCheckbox ? { checkbox } : {}),
    slNo: (wSl / sum) * target,
    dcBill: (wDc / sum) * target,
    ipNo: (wIp / sum) * target,
    holderName: (wName / sum) * target,
    accountNo: (wAcc / sum) * target,
    bankBranch: (wBank / sum) * target,
    ifsc: (wIfsc / sum) * target,
    amount: (wAmt / sum) * target,
  };
}

export const PaymentSectionView: React.FC<PaymentSectionViewProps> = ({
  claims,
  bankMap,
  loading,
  actor,
  refreshTick,
  onPaymentMutated,
}) => {
  const canViewDcBills = isReviewerRole(actor.role);
  const { todayDdMmYyyy: liveTodayDdMmYyyy, currentFyShort: liveFyShort } =
    useLiveCalendar();

  const [initialMeta] = useState<StoredLetterMeta>(() =>
    loadInitialLetterMeta()
  );
  const [letterSeq, setLetterSeq] = useState<number>(initialMeta.seq);
  const [letterNumber, setLetterNumber] = useState<string>(
    initialMeta.letterNumber
  );
  const [letterDate, setLetterDate] = useState<string>(initialMeta.letterDate);
  // Only explicitly added DC bills (via "Add into Annexure Entry", picker, or saved print) show in Annexure
  const [selectedDcBillIds, setSelectedDcBillIds] = useState<string[]>([]);
  const [excludedRowKeys, setExcludedRowKeys] = useState<Set<string>>(
    () => new Set()
  );
  const [showDcBillPicker, setShowDcBillPicker] = useState(false);
  const [fontSizeMode, setFontSizeMode] = useState<
    'auto' | 'small' | 'normal' | 'large'
  >('auto');
  const [printPaperSize, setPrintPaperSize] = useState<PaperSizeId>('a4');
  const [printOrientation, setPrintOrientation] = useState<
    'portrait' | 'landscape'
  >('portrait');
  const [printDuplexEdge, setPrintDuplexEdge] =
    useState<DuplexEdgeOption>('none');
  const [slabFilter, setSlabFilter] = useState<'all' | 'above_10000' | 'below_10000'>('all');
  const [hideTestOrZero, setHideTestOrZero] = useState(false);
  const [entryLayout, setEntryLayout] = useState<'cards' | 'table' | 'format'>('cards');
  const [paymentStep, setPaymentStep] = useState<1 | 2 | 3 | 4>(1);
  const [showPrintedInPicker, setShowPrintedInPicker] = useState(false);
  const [queueFilter, setQueueFilter] = useState<'pending' | 'all'>('pending');
  const [queueSearchQuery, setQueueSearchQuery] = useState('');
  const [savedPrintsSearchQuery, setSavedPrintsSearchQuery] = useState('');
  const [queueSelectedIds, setQueueSelectedIds] = useState<Set<string>>(
    () => new Set()
  );
  const [showQueuePanel, setShowQueuePanel] = useState(true);
  const [rowEdits, setRowEdits] = useState<Record<string, RowEditFields>>(() =>
    loadStoredJson<Record<string, RowEditFields>>(ROW_EDITS_KEY, {})
  );
  const [manualRows, setManualRows] = useState<ManualAnnexureRow[]>(() =>
    loadStoredJson<ManualAnnexureRow[]>(MANUAL_ROWS_KEY, [])
  );
  const [collapsedRowKeys, setCollapsedRowKeys] = useState<string[]>([]);
  const autoFormatSectionRef = useRef<HTMLDivElement | null>(null);
  const entrySectionRef = useRef<HTMLDivElement | null>(null);
  const lastMissingJumpRef = useRef<string | null>(null);
  const prevAllCompleteRef = useRef(false);
  const confirmAction = useConfirm();
  const [showPrintPreview, setShowPrintPreview] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [excelError, setExcelError] = useState<string | null>(null);
  const [savingPrint, setSavingPrint] = useState(false);
  const [savePrintNotice, setSavePrintNotice] = useState<string | null>(null);
  const [savePrintError, setSavePrintError] = useState<string | null>(null);
  const [savedPrints, setSavedPrints] = useState<PaymentPrintRecord[]>([]);
  const [savedPrintsLoading, setSavedPrintsLoading] = useState(false);
  const [showSavedPrints, setShowSavedPrints] = useState(false);
  const [activeSavedPrintId, setActiveSavedPrintId] = useState<string | null>(null);

  // Auto-rollover letter date and FY-based letter number when midnight crosses a day or FY end (when not viewing a saved print)
  const prevLiveDateRef = useRef(liveTodayDdMmYyyy);
  const prevLiveFyRef = useRef(liveFyShort);
  useEffect(() => {
    const oldDate = prevLiveDateRef.current;
    const oldFy = prevLiveFyRef.current;
    if (oldDate !== liveTodayDdMmYyyy) {
      prevLiveDateRef.current = liveTodayDdMmYyyy;
      setLetterDate((prev) =>
        !activeSavedPrintId && prev === oldDate ? liveTodayDdMmYyyy : prev
      );
    }
    if (oldFy !== liveFyShort) {
      prevLiveFyRef.current = liveFyShort;
      if (!activeSavedPrintId) {
        setLetterSeq(1);
        setLetterNumber(formatLetterNumber(1, liveFyShort));
        setLetterDate(liveTodayDdMmYyyy);
      }
    }
  }, [liveTodayDdMmYyyy, liveFyShort, activeSavedPrintId]);
  const [optimisticSavedDcBillIds, setOptimisticSavedDcBillIds] = useState<
    Set<string>
  >(() => new Set());
  const [optimisticSavedClaimIds, setOptimisticSavedClaimIds] = useState<
    Set<string>
  >(() => new Set());
  const lastSavedSignatureRef = useRef<string>('');

  const [savedDcBills, setSavedDcBills] = useState<DcBillRecord[]>([]);
  const [dcBillsLoading, setDcBillsLoading] = useState(false);
  const [dcBillsError, setDcBillsError] = useState<string | null>(null);
  const [selectedArchiveFy, setSelectedArchiveFy] = useState<string>('');
  const archiveFyOptions = useMemo(() => buildRecentFyShortOptions(10), []);
  const pageStyleRef = useRef<HTMLStyleElement | null>(null);

  // Allow Escape key to close the Print Preview popup
  useEffect(() => {
    if (!showPrintPreview) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowPrintPreview(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showPrintPreview]);

  // Persist current Letter Number / Date metadata locally
  useEffect(() => {
    try {
      const fyShort = getDcFinancialYearShort();
      const meta: StoredLetterMeta = {
        seq: letterSeq,
        fyShort,
        letterNumber,
        letterDate,
      };
      localStorage.setItem(LETTER_STATE_KEY, JSON.stringify(meta));
    } catch {
      // Ignore storage quota errors
    }
  }, [letterSeq, letterNumber, letterDate]);

  useEffect(() => {
    try {
      localStorage.setItem(ROW_EDITS_KEY, JSON.stringify(rowEdits));
    } catch {
      // Ignore storage quota errors
    }
  }, [rowEdits]);

  useEffect(() => {
    try {
      localStorage.setItem(MANUAL_ROWS_KEY, JSON.stringify(manualRows));
    } catch {
      // Ignore storage quota errors
    }
  }, [manualRows]);

  const loadDcBills = useCallback(async () => {
    if (!canViewDcBills) {
      setSavedDcBills([]);
      return;
    }
    setDcBillsLoading(true);
    setDcBillsError(null);
    try {
      const list = await fetchDcBills(
        selectedArchiveFy ? { fyShort: selectedArchiveFy } : undefined
      );
      setSavedDcBills(list);
    } catch (err) {
      setSavedDcBills([]);
      setDcBillsError(
        formatFriendlyError(err, 'Unable to load saved DC Bills.')
      );
    } finally {
      setDcBillsLoading(false);
    }
  }, [canViewDcBills, selectedArchiveFy]);

  const loadSavedPrints = useCallback(async () => {
    if (!canViewDcBills) {
      setSavedPrints([]);
      return;
    }
    setSavedPrintsLoading(true);
    try {
      const list = await fetchPaymentPrints(
        selectedArchiveFy ? { fyShort: selectedArchiveFy } : undefined
      );
      setSavedPrints(list);
    } catch {
      // Keep non-blocking; error shown only on manual save
    } finally {
      setSavedPrintsLoading(false);
    }
  }, [canViewDcBills, selectedArchiveFy]);

  useEffect(() => {
    void loadDcBills();
    void loadSavedPrints();
  }, [loadDcBills, loadSavedPrints, refreshTick]);

  const claimById = useMemo(() => {
    const map = new Map<string, ReimbursementClaim>();
    for (const c of claims) map.set(c.id, c);
    return map;
  }, [claims]);

  // Sort DC Bills ascending by sequence for clean annexure ordering
  const sortedDcBills = useMemo(() => {
    const copy = [...savedDcBills];
    copy.sort((a, b) => {
      const fyA = String(a?.financialYearShort || '');
      const fyB = String(b?.financialYearShort || '');
      if (fyA !== fyB) {
        return fyA.localeCompare(fyB);
      }
      return (a.dcBillSeq || 0) - (b.dcBillSeq || 0);
    });
    return copy;
  }, [savedDcBills]);

  const printedDcBillIds = useMemo(() => {
    const set = new Set<string>(optimisticSavedDcBillIds);
    for (const rec of savedPrints) {
      try {
        const ids = JSON.parse(rec.includedDcBillIdsJson);
        if (Array.isArray(ids)) {
          for (const id of ids) {
            if (typeof id === 'string' && id) set.add(id);
          }
        }
      } catch {
        // Ignore malformed saved print id lists
      }
    }
    return set;
  }, [savedPrints, optimisticSavedDcBillIds]);

  const printedClaimIds = useMemo(() => {
    const set = new Set<string>(optimisticSavedClaimIds);
    for (const rec of savedPrints) {
      try {
        const ids = JSON.parse(rec.includedClaimIdsJson);
        if (Array.isArray(ids)) {
          for (const id of ids) {
            if (typeof id === 'string' && id) set.add(id);
          }
        }
      } catch {
        // Ignore malformed saved print claim id lists
      }
    }
    return set;
  }, [savedPrints, optimisticSavedClaimIds]);

  const activeSavedPrintClaimIds = useMemo(() => {
    const set = new Set<string>();
    if (!activeSavedPrintId) return set;
    const rec = savedPrints.find((p) => p.id === activeSavedPrintId);
    if (!rec) return set;
    try {
      const ids = JSON.parse(rec.includedClaimIdsJson);
      if (Array.isArray(ids)) {
        for (const id of ids) {
          if (typeof id === 'string' && id) set.add(id);
        }
      }
    } catch {
      // Ignore malformed saved print claim id lists
    }
    return set;
  }, [activeSavedPrintId, savedPrints]);

  const effectiveSelectedIds = useMemo(() => {
    const validIds = new Set(sortedDcBills.map((b) => b.id));
    return new Set(selectedDcBillIds.filter((id) => validIds.has(id)));
  }, [selectedDcBillIds, sortedDcBills]);

  const toggleDcBillSelection = (billId: string) => {
    setSelectedDcBillIds((prev) => {
      const current = new Set(prev);
      if (current.has(billId)) {
        current.delete(billId);
      } else {
        current.add(billId);
      }
      return Array.from(current);
    });
  };

  const selectAllDcBills = () =>
    setSelectedDcBillIds(
      sortedDcBills
        .filter((b) => !printedDcBillIds.has(b.id))
        .map((b) => b.id)
    );
  const clearAllDcBills = () => setSelectedDcBillIds([]);

  const rawCombinedRows = useMemo<AnnexureRow[]>(() => {
    const billsToShow = sortedDcBills.filter((b) =>
      effectiveSelectedIds.has(b.id)
    );

    const out: AnnexureRow[] = [];
    const seenClaimIds = new Set<string>();
    let slCounter = 0;

    for (const bill of billsToShow) {
      const rowsMap = parseDcRows(bill.rowsJson);
      const parsedIds = parseIncludedClaimIds(bill.includedClaimIdsJson);
      const claimIds = Array.from(
        new Set(
          (parsedIds && parsedIds.length > 0
            ? parsedIds
            : Object.keys(rowsMap)
          ).filter(Boolean)
        )
      );

      // Sort rows inside a DC Bill by claim serial sequence
      const orderedIds = [...claimIds].sort((idA, idB) => {
        const ca = claimById.get(idA);
        const cb = claimById.get(idB);
        return (ca?.serialSeq || 0) - (cb?.serialSeq || 0);
      });

      const billAbove10k =
        (bill.grossSanctionTotal || 0) > 10000 ||
        (bill.totalClaimedAmount || 0) > 10000;

      for (const claimId of orderedIds) {
        if (seenClaimIds.has(claimId)) {
          continue;
        }
        if (
          !activeSavedPrintId &&
          printedClaimIds.has(claimId)
        ) {
          continue;
        }
        seenClaimIds.add(claimId);
        const claim = claimById.get(claimId);
        const row = rowsMap[claimId];
        const bank = claim ? bankMap[claim.ipKey] : undefined;
        const amount = getRowSanctionAmount(row, claim);
        const isAbove10k =
          billAbove10k ||
          amount > 10000 ||
          (claim?.claimedAmount || 0) > 10000 ||
          (claim?.approvedAmount || 0) > 10000;

        slCounter += 1;
        out.push({
          key: `${bill.id}__${claimId}`,
          slNo: String(slCounter).padStart(2, '0'),
          dcBillNumber: bill.dcBillNumber,
          ipNumber: claim?.insuredNumber || bank?.insuredNumber || '—',
          accountHolderName:
            (bank?.accountHolderName || '').trim() ||
            (claim?.accountHolderName || '').trim() ||
            (bank?.insuredName || '').trim() ||
            (row?.ipAltName || '').trim() ||
            (claim?.insuredFullName || '').trim() ||
            '—',
          accountNumber:
            (bank?.accountNumber || '').trim() ||
            (claim?.accountNumber || '').trim() ||
            '—',
          bankName:
            (bank?.bankName || '').trim() ||
            (claim?.bankName || '').trim() ||
            '',
          branchName:
            (bank?.branchName || '').trim() ||
            (claim?.branchName || '').trim() ||
            '',
          ifscCode:
            (bank?.ifscCode || '').trim() ||
            (claim?.ifscCode || '').trim() ||
            '—',
          amount,
          isAbove10k,
        });
      }
    }

    // Only restore direct >10k rows when reopening a previously saved Annexure that contained them.
    // New bills (both Above and Below Rs. 10,000) must be added from IP Payment Queue via "Add into Annexure Entry".
    const directAboveClaims = activeSavedPrintId
      ? claims
          .filter((c) => {
            if (seenClaimIds.has(c.id)) return false;
            if (c.status === 'rejected') return false;
            if (!activeSavedPrintClaimIds.has(c.id)) return false;
            return (
              (c.claimedAmount || 0) > 10000 || (c.approvedAmount || 0) > 10000
            );
          })
          .sort((a, b) => (a.serialSeq || 0) - (b.serialSeq || 0))
      : [];

    for (const claim of directAboveClaims) {
      const bank = bankMap[claim.ipKey];
      slCounter += 1;
      out.push({
        key: `direct__${claim.id}`,
        slNo: String(slCounter).padStart(2, '0'),
        dcBillNumber: `>10K / ${claim.serialNumber}`,
        ipNumber: claim.insuredNumber || bank?.insuredNumber || '—',
        accountHolderName:
          (bank?.accountHolderName || '').trim() ||
          (claim.accountHolderName || '').trim() ||
          (bank?.insuredName || '').trim() ||
          (claim.insuredFullName || '').trim() ||
          '—',
        accountNumber:
          (bank?.accountNumber || '').trim() ||
          (claim.accountNumber || '').trim() ||
          '—',
        bankName:
          (bank?.bankName || '').trim() ||
          (claim.bankName || '').trim() ||
          '',
        branchName:
          (bank?.branchName || '').trim() ||
          (claim.branchName || '').trim() ||
          '',
        ifscCode:
          (bank?.ifscCode || '').trim() ||
          (claim.ifscCode || '').trim() ||
          '—',
        amount:
          claim.approvedAmount > 0
            ? Number(claim.approvedAmount)
            : Number(claim.claimedAmount || 0),
        isAbove10k: true,
        isDirectClaim: true,
      });
    }

    for (const mr of manualRows) {
      slCounter += 1;
      out.push({
        key: mr.key,
        slNo: String(slCounter).padStart(2, '0'),
        dcBillNumber: mr.dcBillNumber,
        ipNumber: mr.ipNumber,
        accountHolderName: mr.accountHolderName,
        accountNumber: mr.accountNumber,
        bankName: mr.bankName,
        branchName: mr.branchName,
        ifscCode: mr.ifscCode,
        amount: mr.amount,
        isAbove10k: mr.amount > 10000,
      });
    }

    return out;
  }, [
    sortedDcBills,
    effectiveSelectedIds,
    claimById,
    bankMap,
    claims,
    manualRows,
    printedClaimIds,
    activeSavedPrintId,
    activeSavedPrintClaimIds,
  ]);

  const editedCombinedRows = useMemo<AnnexureRow[]>(() => {
    return rawCombinedRows.map((r) => {
      const edit = rowEdits[r.key];
      if (!edit) return r;
      const amt =
        edit.amount !== undefined
          ? parseNumeric(edit.amount)
          : r.amount;
      return {
        ...r,
        dcBillNumber:
          edit.dcBillNumber !== undefined ? edit.dcBillNumber : r.dcBillNumber,
        ipNumber: edit.ipNumber !== undefined ? edit.ipNumber : r.ipNumber,
        accountHolderName:
          edit.accountHolderName !== undefined
            ? edit.accountHolderName
            : r.accountHolderName,
        accountNumber:
          edit.accountNumber !== undefined
            ? edit.accountNumber
            : r.accountNumber,
        bankName: edit.bankName !== undefined ? edit.bankName : r.bankName,
        branchName:
          edit.branchName !== undefined ? edit.branchName : r.branchName,
        ifscCode:
          edit.ifscCode !== undefined
            ? edit.ifscCode.toUpperCase()
            : r.ifscCode,
        amount: amt,
        isAbove10k: r.isAbove10k || amt > 10000,
      };
    });
  }, [rawCombinedRows, rowEdits]);

  const slabCounts = useMemo(() => {
    let above = 0;
    let below = 0;
    for (const r of editedCombinedRows) {
      if (r.isAbove10k) above += 1;
      else below += 1;
    }
    return { all: editedCombinedRows.length, above, below };
  }, [editedCombinedRows]);

  const testOrZeroCount = useMemo(() => {
    let count = 0;
    for (const r of editedCombinedRows) {
      if (
        isTestOrZeroGrievance({
          claimedAmount: r.amount,
          insuredFullName: r.accountHolderName,
        })
      ) {
        count += 1;
      }
    }
    return count;
  }, [editedCombinedRows]);

  const allAvailableRows = useMemo<AnnexureRow[]>(() => {
    const filtered = editedCombinedRows.filter((r) => {
      if (slabFilter === 'above_10000' && !r.isAbove10k) return false;
      if (slabFilter === 'below_10000' && r.isAbove10k) return false;
      if (
        hideTestOrZero &&
        isTestOrZeroGrievance({
          claimedAmount: r.amount,
          insuredFullName: r.accountHolderName,
        })
      ) {
        return false;
      }
      return true;
    });
    return filtered.map((r, idx) => ({
      ...r,
      slNo: String(idx + 1).padStart(2, '0'),
    }));
  }, [editedCombinedRows, slabFilter, hideTestOrZero]);

  // Rows included in total and printed sheet (renumbered cleanly 01, 02, ...)
  const includedRows = useMemo<AnnexureRow[]>(() => {
    const filtered = allAvailableRows.filter(
      (r) => !excludedRowKeys.has(r.key)
    );
    return filtered.map((r, idx) => ({
      ...r,
      slNo: String(idx + 1).padStart(2, '0'),
    }));
  }, [allAvailableRows, excludedRowKeys]);

  const toggleRowSelection = (rowKey: string) => {
    setExcludedRowKeys((prev) => {
      const next = new Set(prev);
      if (next.has(rowKey)) {
        next.delete(rowKey);
      } else {
        next.add(rowKey);
      }
      return next;
    });
  };

  const allRowsChecked =
    allAvailableRows.length > 0 &&
    includedRows.length === allAvailableRows.length;

  const toggleAllRows = () => {
    if (allRowsChecked) {
      setExcludedRowKeys(new Set(allAvailableRows.map((r) => r.key)));
    } else {
      setExcludedRowKeys(new Set());
    }
  };

  const totalAmount = useMemo(
    () => sumRs(includedRows.map((r) => r.amount)),
    [includedRows]
  );

  // Strict Pre-Annexure validation check across included rows
  const annexureValidation = useMemo(() => {
    let invalidIp = 0;
    let invalidBank = 0;
    let invalidIfsc = 0;
    let zeroAmount = 0;
    let affectedRows = 0;
    for (const r of includedRows) {
      const issues = validateClaimForAnnexure({
        insuredNumber: r.ipNumber,
        // Mobile is validated at claim intake; check IP/Bank/IFSC/Amount here
        mobileNumber: '9999999999',
        accountNumber: r.accountNumber,
        ifscCode: r.ifscCode,
        claimedAmount: r.amount,
        insuredFullName: r.accountHolderName,
      }).filter((i) => i.severity === 'error');
      if (issues.length > 0) {
        affectedRows += 1;
        if (issues.some((i) => i.code === 'invalid_ip')) invalidIp += 1;
        if (issues.some((i) => i.code === 'missing_bank_account')) invalidBank += 1;
        if (issues.some((i) => i.code === 'invalid_ifsc')) invalidIfsc += 1;
        if (issues.some((i) => i.code === 'zero_amount')) zeroAmount += 1;
      }
    }
    return { affectedRows, invalidIp, invalidBank, invalidIfsc, zeroAmount };
  }, [includedRows]);

  const paymentQueueBills = useMemo(() => {
    const q = queueSearchQuery.trim().toLowerCase();
    const allItems = sortedDcBills.map((b) => {
      const claimIds = parseIncludedClaimIds(b.includedClaimIdsJson) || [];
      const isAbove =
        (b.grossSanctionTotal || 0) > 10000 ||
        (b.totalClaimedAmount || 0) > 10000;
      const allClaimsSaved =
        claimIds.length > 0 && claimIds.every((id) => printedClaimIds.has(id));
      const isPrinted = printedDcBillIds.has(b.id) || allClaimsSaved;
      const ageDays = !isPrinted ? getQueuedAgeDays(b.billDate) : 0;
      const searchTokens: string[] = [
        b.dcBillNumber,
        b.billDate,
        String(b.grossSanctionTotal || ''),
      ];
      if (q) {
        for (const cid of claimIds) {
          const cl = claimById.get(cid);
          if (cl) {
            searchTokens.push(
              cl.serialNumber,
              cl.insuredNumber,
              cl.insuredFullName,
              cl.mobileNumber || ''
            );
          }
        }
      }
      return {
        bill: b,
        claimCount: claimIds.length,
        isAbove,
        isPrinted,
        ageDays,
        matchesQuery: !q || searchTokens.join(' ').toLowerCase().includes(q),
      };
    });
    const inDraftItems = allItems.filter(
      (item) =>
        !item.isPrinted &&
        !activeSavedPrintId &&
        effectiveSelectedIds.has(item.bill.id)
    );
    const pendingItems = allItems.filter(
      (item) =>
        !item.isPrinted &&
        !(!activeSavedPrintId && effectiveSelectedIds.has(item.bill.id))
    );
    const baseVisible = queueFilter === 'pending' ? pendingItems : allItems;
    const visibleItems = q ? baseVisible.filter((i) => i.matchesQuery) : baseVisible;
    const overdue15Ids = visibleItems
      .filter((i) => !i.isPrinted && i.ageDays >= 15)
      .map((i) => i.bill.id);
    const pendingTotal = pendingItems.reduce(
      (acc, item) => acc + (Number(item.bill.grossSanctionTotal) || 0),
      0
    );
    const printedTotal = savedPrints.reduce(
      (acc, rec) => acc + (Number(rec.totalAmount) || 0),
      0
    );
    return {
      allItems,
      pendingItems,
      inDraftCount: inDraftItems.length,
      visibleItems,
      overdue15Ids,
      pendingTotal: Math.round(pendingTotal * 100) / 100,
      printedTotal: Math.round(printedTotal * 100) / 100,
    };
  }, [
    sortedDcBills,
    printedDcBillIds,
    printedClaimIds,
    savedPrints,
    queueFilter,
    queueSearchQuery,
    claimById,
    activeSavedPrintId,
    effectiveSelectedIds,
  ]);

  const awaitingUtrLetterCount = useMemo(() => {
    const dcMap = new Map<string, DcBillRecord>();
    for (const b of savedDcBills) dcMap.set(b.id, b);
    let awaiting = 0;
    for (const rec of savedPrints) {
      let dcIds: string[] = [];
      let filterClaims = new Set<string>();
      try {
        const parsedDc = JSON.parse(rec.includedDcBillIdsJson || '[]');
        if (Array.isArray(parsedDc)) {
          dcIds = parsedDc.filter((x): x is string => typeof x === 'string');
        }
        const parsedCl = JSON.parse(rec.includedClaimIdsJson || '[]');
        if (Array.isArray(parsedCl)) {
          filterClaims = new Set(
            parsedCl.filter((x): x is string => typeof x === 'string')
          );
        }
      } catch {
        // Ignore parse error
      }
      let totalRows = 0;
      let doneRows = 0;
      for (const dcId of dcIds) {
        const b = dcMap.get(dcId);
        if (!b) continue;
        const sm = parseSettlementDetails(b.settlementDetailsJson);
        const ids = parseIncludedClaimIds(b.includedClaimIdsJson) || [];
        for (const cid of ids) {
          if (filterClaims.size > 0 && !filterClaims.has(cid)) continue;
          totalRows += 1;
          const entry = sm[cid];
          if (
            entry &&
            (entry.amountSanctionedDate || '').trim() &&
            (entry.bankUtrNumber || '').trim().length >= 4
          ) {
            doneRows += 1;
          }
        }
      }
      if (totalRows === 0 || doneRows < totalRows) awaiting += 1;
    }
    return awaiting;
  }, [savedPrints, savedDcBills]);

  const filteredSavedPrints = useMemo(() => {
    const q = savedPrintsSearchQuery.trim().toLowerCase();
    if (!q) return savedPrints;
    return savedPrints.filter((rec) => {
      const savedDate = rec.printedAtIso
        ? formatIsoTimestampDdMmYyyy(rec.printedAtIso)
        : rec.letterDate;
      return [
        rec.letterNumber,
        rec.letterDate,
        savedDate,
        rec.paperSize,
        String(rec.totalAmount || ''),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [savedPrints, savedPrintsSearchQuery]);

  const visibleQueueSelected = useMemo(
    () =>
      paymentQueueBills.visibleItems.filter((item) =>
        queueSelectedIds.has(item.bill.id)
      ),
    [paymentQueueBills.visibleItems, queueSelectedIds]
  );

  const queueSelectedTotal = useMemo(
    () =>
      Math.round(
        visibleQueueSelected.reduce(
          (acc, item) => acc + (Number(item.bill.grossSanctionTotal) || 0),
          0
        ) * 100
      ) / 100,
    [visibleQueueSelected]
  );

  const toggleQueueBill = (billId: string) => {
    setQueueSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(billId)) next.delete(billId);
      else next.add(billId);
      return next;
    });
  };

  const toggleAllQueueBills = () => {
    const visibleIds = paymentQueueBills.visibleItems.map((i) => i.bill.id);
    const allChecked =
      visibleIds.length > 0 && visibleIds.every((id) => queueSelectedIds.has(id));
    if (allChecked) {
      setQueueSelectedIds(new Set());
    } else {
      setQueueSelectedIds(new Set(visibleIds));
    }
  };

  const handleSelectOverdue15QueueBills = () => {
    if (paymentQueueBills.overdue15Ids.length === 0) return;
    setQueueSelectedIds(new Set(paymentQueueBills.overdue15Ids));
  };

  const handleLoadQueueSelectionToEntry = () => {
    const ids = visibleQueueSelected.map((i) => i.bill.id);
    if (ids.length === 0) return;
    setActiveSavedPrintId(null);
    setSelectedDcBillIds((prev) => Array.from(new Set([...prev, ...ids])));
    setQueueSelectedIds(new Set());
    setExcludedRowKeys(new Set());
    setSlabFilter('all');
    setEntryLayout('cards');
    setPaymentStep(2);
    setSavePrintNotice(
      `Added ${ids.length} DC Bill${ids.length === 1 ? '' : 's'} into Step 2: Verify Bank & Letter Details.`
    );
  };

  const entryCompletion = useMemo(() => {
    const byKey: Record<string, { complete: boolean; missing: string[] }> = {};
    let completedCount = 0;

    for (const r of includedRows) {
      const missing: string[] = [];
      if (!isCleanText(r.dcBillNumber)) missing.push('DC Bill No.');
      if (!isCleanText(r.ipNumber)) missing.push('IP No.');
      if (!isCleanText(r.accountHolderName)) missing.push('Holder Name');
      if (!isCleanText(r.accountNumber)) missing.push('Account No.');
      if (!isCleanText(r.bankName) && !isCleanText(r.branchName)) {
        missing.push('Bank');
      }
      if (!isCleanText(r.ifscCode) || r.ifscCode.trim().length < 4) {
        missing.push('IFSC');
      }
      if (!(r.amount > 0)) missing.push('Amount');

      const complete = missing.length === 0;
      if (complete) completedCount += 1;
      byKey[r.key] = { complete, missing };
    }

    const total = includedRows.length;
    const metaReady = Boolean(letterNumber.trim()) && Boolean(letterDate.trim());
    const allComplete = total > 0 && completedCount === total && metaReady;
    const missingMeta = !metaReady;
    const percent = total > 0 ? Math.round((completedCount / total) * 100) : 0;

    return {
      byKey,
      completedCount,
      missingCount: Math.max(0, total - completedCount),
      total,
      allComplete,
      missingMeta,
      percent,
    };
  }, [includedRows, letterNumber, letterDate]);

  const handleJumpToNextMissingBank = useCallback(() => {
    const missingRows = includedRows.filter(
      (r) => !entryCompletion.byKey[r.key]?.complete
    );
    if (missingRows.length === 0) {
      setEntryLayout('cards');
      entrySectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    setEntryLayout('cards');
    const prevIdx = lastMissingJumpRef.current
      ? missingRows.findIndex((r) => r.key === lastMissingJumpRef.current)
      : -1;
    const target = missingRows[(prevIdx + 1) % missingRows.length];
    lastMissingJumpRef.current = target.key;
    setCollapsedRowKeys((prev) => prev.filter((k) => k !== target.key));
    window.requestAnimationFrame(() => {
      const el = document.getElementById(`pay-entry-card-${target.key}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }, [includedRows, entryCompletion.byKey]);

  useEffect(() => {
    const justCompleted =
      !prevAllCompleteRef.current && entryCompletion.allComplete;
    prevAllCompleteRef.current = entryCompletion.allComplete;
    if (justCompleted && entryLayout === 'cards') {
      setSavePrintNotice(
        `All ${entryCompletion.total} payment row${entryCompletion.total === 1 ? '' : 's'} complete — Official Annexure format is now shown below.`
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

  const updateRowField = useCallback(
    (rowKey: string, patch: Partial<RowEditFields>) => {
      if (rowKey.startsWith('manual__')) {
        setManualRows((prev) =>
          prev.map((mr) => {
            if (mr.key !== rowKey) return mr;
            return {
              ...mr,
              ...(patch.dcBillNumber !== undefined
                ? { dcBillNumber: patch.dcBillNumber }
                : {}),
              ...(patch.ipNumber !== undefined
                ? { ipNumber: patch.ipNumber }
                : {}),
              ...(patch.accountHolderName !== undefined
                ? { accountHolderName: patch.accountHolderName }
                : {}),
              ...(patch.accountNumber !== undefined
                ? { accountNumber: patch.accountNumber }
                : {}),
              ...(patch.bankName !== undefined
                ? { bankName: patch.bankName }
                : {}),
              ...(patch.branchName !== undefined
                ? { branchName: patch.branchName }
                : {}),
              ...(patch.ifscCode !== undefined
                ? { ifscCode: patch.ifscCode.toUpperCase() }
                : {}),
              ...(patch.amount !== undefined
                ? { amount: parseNumeric(patch.amount) }
                : {}),
            };
          })
        );
        return;
      }
      setRowEdits((prev) => ({
        ...prev,
        [rowKey]: {
          ...prev[rowKey],
          ...patch,
          ...(patch.ifscCode !== undefined
            ? { ifscCode: patch.ifscCode.toUpperCase() }
            : {}),
        },
      }));
    },
    []
  );

  const resetRowEdits = useCallback((rowKey: string) => {
    setRowEdits((prev) => {
      const next = { ...prev };
      delete next[rowKey];
      return next;
    });
  }, []);

  const handleAddManualRow = useCallback(() => {
    const key = `manual__${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setManualRows((prev) => [
      ...prev,
      {
        key,
        dcBillNumber: '',
        ipNumber: '',
        accountHolderName: '',
        accountNumber: '',
        bankName: '',
        branchName: '',
        ifscCode: '',
        amount: 0,
      },
    ]);
    setCollapsedRowKeys((prev) => prev.filter((k) => k !== key));
    window.requestAnimationFrame(() => {
      const el = document.getElementById(`pay-entry-card-${key}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }, []);

  const handleRemoveManualRow = useCallback((rowKey: string) => {
    setManualRows((prev) => prev.filter((mr) => mr.key !== rowKey));
    setRowEdits((prev) => {
      const next = { ...prev };
      delete next[rowKey];
      return next;
    });
    setExcludedRowKeys((prev) => {
      const next = new Set(prev);
      next.delete(rowKey);
      return next;
    });
  }, []);

  const toggleRowCollapsed = useCallback((rowKey: string) => {
    setCollapsedRowKeys((prev) =>
      prev.includes(rowKey)
        ? prev.filter((k) => k !== rowKey)
        : [...prev, rowKey]
    );
  }, []);

  const handleDoneAndNextRow = useCallback(
    (rowKey: string, currentIndex: number) => {
      const nextRow = allAvailableRows[currentIndex + 1];
      if (nextRow) {
        setCollapsedRowKeys((prev) => {
          const withCurr = prev.includes(rowKey) ? prev : [...prev, rowKey];
          return withCurr.filter((k) => k !== nextRow.key);
        });
        window.requestAnimationFrame(() => {
          const el = document.getElementById(`pay-entry-card-${nextRow.key}`);
          el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
      } else if (entryCompletion.allComplete) {
        scrollToAutoFormat();
      }
    },
    [allAvailableRows, entryCompletion.allComplete, scrollToAutoFormat]
  );

  const screenColumnWidths = useMemo(
    () => computeColumnWidths(allAvailableRows, totalAmount, true),
    [allAvailableRows, totalAmount]
  );

  const printColumnWidths = useMemo(
    () => computeColumnWidths(includedRows, totalAmount, false),
    [includedRows, totalAmount]
  );

  const paperSpec = PAPER_SPEC[printPaperSize];
  const isPortrait = printOrientation === 'portrait';
  const sheetWidthMm = isPortrait
    ? paperSpec.portraitMm[0]
    : paperSpec.portraitMm[1];
  const sheetHeightMm = isPortrait
    ? paperSpec.portraitMm[1]
    : paperSpec.portraitMm[0];

  const sheetChrome = useMemo(() => {
    const isA5 = printPaperSize === 'a5';
    const isLand = printOrientation === 'landscape';
    if (isA5 && !isLand) {
      return {
        logo: 'w-7 h-7',
        spacer: 'w-7',
        headerWrap: 'pb-1 mb-1 border-b-[1.5px] border-slate-900',
        govText: 'text-[6.5px]',
        knTitle: 'text-[7.5px]',
        enTitle: 'text-[6.8px]',
        dispText: 'text-[6.6px]',
        addrText: 'text-[6.5px]',
        annexWrap: 'mb-0.5',
        annexText: 'text-[8.5px]',
        metaText: 'text-[6.8px] mb-1',
        sigWrap: 'mt-5',
        sigText: 'text-[7px]',
        baseChars: 84,
      };
    }
    if (isA5 && isLand) {
      return {
        logo: 'w-8 h-8',
        spacer: 'w-8',
        headerWrap: 'pb-1 mb-1 border-b-[1.5px] border-slate-900',
        govText: 'text-[7px]',
        knTitle: 'text-[8px]',
        enTitle: 'text-[7.2px]',
        dispText: 'text-[7px]',
        addrText: 'text-[6.8px]',
        annexWrap: 'mb-0.5',
        annexText: 'text-[9px]',
        metaText: 'text-[7px] mb-1',
        sigWrap: 'mt-4',
        sigText: 'text-[7.2px]',
        baseChars: 124,
      };
    }
    if (isLand) {
      return {
        logo: 'w-10 h-10',
        spacer: 'w-10',
        headerWrap: 'pb-1.5 mb-1.5 border-b-[1.5px] border-slate-900',
        govText: 'text-[7.8px]',
        knTitle: 'text-[9.2px]',
        enTitle: 'text-[8.4px]',
        dispText: 'text-[7.8px]',
        addrText: 'text-[7px]',
        annexWrap: 'mb-1',
        annexText: 'text-[10px]',
        metaText: 'text-[7.8px] mb-1.5',
        sigWrap: 'mt-6',
        sigText: 'text-[8px]',
        baseChars: printPaperSize === 'legal' ? 196 : 170,
      };
    }
    return {
      logo: 'w-9 h-9',
      spacer: 'w-9',
      headerWrap: 'pb-1.5 mb-1.5 border-b-[1.5px] border-slate-900',
      govText: 'text-[7.2px]',
      knTitle: 'text-[8.6px]',
      enTitle: 'text-[7.8px]',
      dispText: 'text-[7.4px]',
      addrText: 'text-[7px]',
      annexWrap: 'mb-1',
      annexText: 'text-[9.5px]',
      metaText: 'text-[7.4px] mb-1.5',
      sigWrap: 'mt-7',
      sigText: 'text-[7.6px]',
      baseChars: 120,
    };
  }, [printPaperSize, printOrientation]);

  const tableSizing = useMemo(() => {
    const count = includedRows.length;
    const isLand = printOrientation === 'landscape';
    const isA5 = printPaperSize === 'a5';
    const baseChars = sheetChrome.baseChars;

    let totalEstimatedLines = 0;
    for (const r of includedRows) {
      const bankText = [r.bankName, r.branchName].filter(Boolean).join('\n');
      const rowLines = Math.max(
        estimateWrappedLines(r.dcBillNumber, (baseChars * printColumnWidths.dcBill) / 100),
        estimateWrappedLines(r.ipNumber, (baseChars * printColumnWidths.ipNo) / 100),
        estimateWrappedLines(
          r.accountHolderName,
          (baseChars * printColumnWidths.holderName) / 100
        ),
        estimateWrappedLines(
          r.accountNumber,
          (baseChars * printColumnWidths.accountNo) / 100
        ),
        estimateWrappedLines(bankText, (baseChars * printColumnWidths.bankBranch) / 100),
        estimateWrappedLines(r.ifscCode, (baseChars * printColumnWidths.ifsc) / 100),
        estimateWrappedLines(formatRs(r.amount), (baseChars * printColumnWidths.amount) / 100)
      );
      totalEstimatedLines += rowLines;
    }
    const effectiveDensity = Math.max(count, totalEstimatedLines * 0.62);

    if (fontSizeMode === 'small') {
      return {
        printFont: isLand ? 'text-[7.2px] leading-[1.15]' : 'text-[6.5px] leading-[1.15]',
        printSub: isLand ? 'text-[6.5px]' : 'text-[5.9px]',
        printPad: 'px-1 py-[1.5px]',
        printHeadPad: 'px-1 py-[2px]',
        screenFont: 'text-[10px] leading-tight',
        screenSub: 'text-[9px]',
        screenPad: 'px-1.5 py-1',
      };
    }
    if (fontSizeMode === 'normal') {
      return {
        printFont: isLand ? 'text-[8.6px] leading-[1.22]' : 'text-[7.8px] leading-[1.2]',
        printSub: isLand ? 'text-[7.6px]' : 'text-[6.9px]',
        printPad: 'px-1 py-[3px]',
        printHeadPad: 'px-1 py-[3.5px]',
        screenFont: 'text-[11px] leading-snug',
        screenSub: 'text-[10px]',
        screenPad: 'px-2 py-1.5',
      };
    }
    if (fontSizeMode === 'large') {
      return {
        printFont: isLand ? 'text-[9.8px] leading-[1.26]' : 'text-[8.8px] leading-[1.24]',
        printSub: isLand ? 'text-[8.6px]' : 'text-[7.8px]',
        printPad: 'px-1.5 py-[4px]',
        printHeadPad: 'px-1.5 py-[4.5px]',
        screenFont: 'text-xs leading-snug',
        screenSub: 'text-[11px]',
        screenPad: 'px-2 py-2',
      };
    }
    // Auto-fit by active rows and estimated wrapped lines for clean A4 fit
    if (effectiveDensity > 35) {
      return {
        printFont: isLand ? 'text-[6.8px] leading-[1.12]' : 'text-[6.1px] leading-[1.12]',
        printSub: isLand ? 'text-[6px]' : 'text-[5.5px]',
        printPad: 'px-[3px] py-[1.5px]',
        printHeadPad: 'px-[3px] py-[2px]',
        screenFont: 'text-[10px] leading-tight',
        screenSub: 'text-[9px]',
        screenPad: 'px-1.5 py-1',
      };
    }
    if (effectiveDensity > 22) {
      return {
        printFont: isLand ? 'text-[7.5px] leading-[1.16]' : 'text-[6.8px] leading-[1.16]',
        printSub: isLand ? 'text-[6.7px]' : 'text-[6.1px]',
        printPad: 'px-1 py-[2px]',
        printHeadPad: 'px-1 py-[2.5px]',
        screenFont: 'text-[10.5px] leading-tight',
        screenSub: 'text-[9.5px]',
        screenPad: 'px-1.5 py-1',
      };
    }
    if (effectiveDensity > 12) {
      return {
        printFont: isLand ? 'text-[8.4px] leading-[1.2]' : 'text-[7.6px] leading-[1.18]',
        printSub: isLand ? 'text-[7.4px]' : 'text-[6.7px]',
        printPad: 'px-1 py-[2.5px]',
        printHeadPad: 'px-1 py-[3px]',
        screenFont: 'text-[11px] leading-snug',
        screenSub: 'text-[10px]',
        screenPad: 'px-2 py-1.5',
      };
    }
    return {
      printFont: isA5
        ? isLand
          ? 'text-[7.2px] leading-[1.16]'
          : 'text-[6.2px] leading-[1.14]'
        : isLand
          ? 'text-[9.2px] leading-[1.24]'
          : 'text-[8.2px] leading-[1.22]',
      printSub: isA5
        ? isLand
          ? 'text-[6.4px]'
          : 'text-[5.5px]'
        : isLand
          ? 'text-[8.1px]'
          : 'text-[7.2px]',
      printPad: isA5 ? 'px-[3px] py-[2px]' : 'px-1.5 py-[3.5px]',
      printHeadPad: isA5 ? 'px-[3px] py-[2.5px]' : 'px-1.5 py-[4px]',
      screenFont: 'text-[11px] leading-snug',
      screenSub: 'text-[10px]',
      screenPad: 'px-2 py-1.5',
    };
  }, [
    includedRows,
    printColumnWidths,
    printPaperSize,
    printOrientation,
    fontSizeMode,
    sheetChrome.baseChars,
  ]);

  const handleGenerateNext = () => {
    const fyShort = getDcFinancialYearShort();
    const parsedFromCurrent = extractSeqFromLetterNo(letterNumber);
    const nextSeq = Math.max(letterSeq, parsedFromCurrent || 0) + 1;
    const nextNo = formatLetterNumber(nextSeq, fyShort);
    const today = formatDdMmYyyy();
    setLetterSeq(nextSeq);
    setLetterNumber(nextNo);
    setLetterDate(today);
    setActiveSavedPrintId(null);
    lastSavedSignatureRef.current = '';
    setSavePrintNotice(null);
    setSavePrintError(null);
  };

  const handleLetterNumberChange = (value: string) => {
    setLetterNumber(value);
    const parsed = extractSeqFromLetterNo(value);
    if (parsed !== null) {
      setLetterSeq(parsed);
    }
  };

  const triggerBrowserPrint = useCallback(() => {
    const previousTitle = document.title;
    const safeTitle = (letterNumber || 'Payment-Annexure')
      .trim()
      .replace(/[\\/:*?"<>|]/g, '-');
    document.title = safeTitle;

    const styleEl = document.createElement('style');
    const sideMargin = Math.max(5, Number(paperSpec.marginMm) || 5);
    const topMargin = Math.max(8, sideMargin);
    styleEl.textContent = buildPrintPageStyle(
      paperSpec.cssName,
      printOrientation,
      `${topMargin}mm ${sideMargin}mm ${Math.max(5, sideMargin)}mm ${sideMargin}mm`,
      7,
      printDuplexEdge
    );
    if (pageStyleRef.current) pageStyleRef.current.remove();
    document.head.appendChild(styleEl);
    pageStyleRef.current = styleEl;
    document.body.classList.add('printing-a4-payment');

    const cleanup = () => {
      document.title = previousTitle;
      document.body.classList.remove('printing-a4-payment');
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
  }, [letterNumber, paperSpec.cssName, paperSpec.marginMm, printOrientation, printDuplexEdge]);

  const persistCurrentPaymentPrint = useCallback(async (): Promise<string | null> => {
    if (!canViewDcBills || includedRows.length === 0) return null;
    const includedDcBillIds = Array.from(
      new Set(
        includedRows
          .filter((r) => !r.key.startsWith('manual__'))
          .map((r) => r.key.split('__')[0])
          .filter((id) => Boolean(id) && id !== 'direct' && id !== 'manual')
      )
    );
    const includedClaimIds = Array.from(
      new Set(
        includedRows
          .filter((r) => !r.key.startsWith('manual__'))
          .map((r) => r.key.split('__')[1])
          .filter(Boolean)
      )
    );
    const fyShort = getDcFinancialYearShort();
    const signature = JSON.stringify({
      letterNumber,
      letterDate,
      printPaperSize,
      printOrientation,
      totalAmount,
      keys: includedRows.map(
        (r) =>
          `${r.key}:${r.dcBillNumber}:${r.ipNumber}:${r.accountHolderName}:${r.accountNumber}:${r.bankName}:${r.branchName}:${r.ifscCode}:${r.amount}`
      ),
    });
    if (activeSavedPrintId && lastSavedSignatureRef.current === signature) {
      return activeSavedPrintId;
    }

    if (!activeSavedPrintId) {
      const normalizedLetter = letterNumber.trim().toUpperCase();
      const collision = savedPrints.find(
        (rec) => (rec.letterNumber || '').trim().toUpperCase() === normalizedLetter
      );
      if (collision) {
        const overwriteOk = await confirmAction({
          tone: 'danger',
          title: `Payment Letter ${letterNumber} Already Exists`,
          message: `A saved payment annexure with Letter No. "${collision.letterNumber}" (${collision.rowCount} rows, Rs. ${formatRs(collision.totalAmount)}) already exists. Overwriting replaces that previous record.`,
          confirmLabel: 'Overwrite Existing Letter',
        });
        if (!overwriteOk) return null;
      }
    }

    setSavingPrint(true);
    setSavePrintError(null);
    try {
      const savedId = await savePaymentPrint(
        {
          existingId: activeSavedPrintId,
          letterNumber,
          letterSeq,
          fyShort,
          letterDate,
          paperSize: printPaperSize,
          orientation: printOrientation,
          rows: includedRows.map((r) => ({
            slNo: r.slNo,
            dcBillNumber: r.dcBillNumber,
            ipNumber: r.ipNumber,
            accountHolderName: r.accountHolderName,
            accountNumber: r.accountNumber,
            bankName: r.bankName,
            branchName: r.branchName,
            ifscCode: r.ifscCode,
            amount: r.amount,
          })),
          includedDcBillIds,
          includedClaimIds,
          totalAmount,
        },
        actor
      );
      setActiveSavedPrintId(savedId);
      lastSavedSignatureRef.current = signature;
      setSavePrintNotice(`Saved automatically: ${letterNumber} (${includedRows.length} rows, Rs. ${formatRs(totalAmount)})`);
      void loadSavedPrints();
      onPaymentMutated();
      return savedId;
    } catch (err) {
      setSavePrintError(
        formatFriendlyError(err, 'Unable to auto-save Payment Annexure before printing.')
      );
      return null;
    } finally {
      setSavingPrint(false);
    }
  }, [
    canViewDcBills,
    includedRows,
    letterNumber,
    letterDate,
    letterSeq,
    printPaperSize,
    printOrientation,
    totalAmount,
    activeSavedPrintId,
    savedPrints,
    confirmAction,
    actor,
    loadSavedPrints,
    onPaymentMutated,
  ]);

  const handleSaveAnnexure = async () => {
    if (includedRows.length === 0 || savingPrint) return;
    const savedRowCount = includedRows.length;
    const savedTotal = totalAmount;
    const prevLetterNumber = letterNumber;
    const prevLetterDate = letterDate;
    const savedIso = new Date().toISOString();
    const savedDateLabel = formatIsoTimestampDdMmYyyy(savedIso);
    const savedDcIds = Array.from(
      new Set(
        includedRows
          .filter((r) => !r.key.startsWith('manual__'))
          .map((r) => r.key.split('__')[0])
          .filter((id) => Boolean(id) && id !== 'direct' && id !== 'manual')
      )
    );
    const savedClaimIds = Array.from(
      new Set(
        includedRows
          .filter((r) => !r.key.startsWith('manual__'))
          .map((r) => r.key.split('__')[1])
          .filter(Boolean)
      )
    );
    const savedManualKeys = new Set(
      includedRows.filter((r) => r.key.startsWith('manual__')).map((r) => r.key)
    );
    const savedRowKeys = new Set(includedRows.map((r) => r.key));
    const aboveCount = includedRows.filter((r) => r.isAbove10k).length;
    const belowCount = savedRowCount - aboveCount;

    const ok = await confirmAction({
      tone: 'save',
      title: 'Save Payment Annexure?',
      message:
        'Saved bills (both above and below Rs. 10,000) will disappear from the active Payment Queue and Annexure Entry, and the date will be recorded.',
      details: [
        { label: 'Letter No.', value: prevLetterNumber || '—' },
        { label: 'Letter Date', value: prevLetterDate || '—' },
        { label: 'Saved Date', value: savedDateLabel },
        {
          label: 'Rows',
          value: `${savedRowCount} (Above 10k: ${aboveCount}, Below 10k: ${belowCount})`,
        },
        { label: 'Total Amount', value: `Rs. ${formatRs(savedTotal)}` },
      ],
      confirmLabel: 'Save Annexure',
    });
    if (!ok) return;

    const savedId = await persistCurrentPaymentPrint();
    if (!savedId) return;

    // Stamp forwardedToPaymentAtIso on included claims for MIS Report date tracking (if not yet recorded)
    const claimsToStamp = savedClaimIds
      .map((id) => claimById.get(id))
      .filter(
        (c): c is ReimbursementClaim =>
          Boolean(c) &&
          c!.status !== 'rejected' &&
          c!.status !== 'settled' &&
          !c!.forwardedToPaymentAtIso
      );
    let paymentStampWarning: string | null = null;
    if (claimsToStamp.length > 0) {
      try {
        await forwardClaimsToPayment({
          claims: claimsToStamp,
          actor,
          dcBillNumber: prevLetterNumber,
        });
      } catch (err) {
        paymentStampWarning = formatFriendlyError(
          err,
          `Payment annexure ${prevLetterNumber} was saved, but recording the payment date on ${claimsToStamp.length} claim${claimsToStamp.length === 1 ? '' : 's'} failed. Please check MIS dates or retry.`
        );
      }
    }

    // Immediately remove saved bills (both >10k and <=10k) from active queue & entry
    if (savedDcIds.length > 0) {
      setOptimisticSavedDcBillIds((prev) => {
        const next = new Set(prev);
        for (const id of savedDcIds) next.add(id);
        return next;
      });
    }
    if (savedClaimIds.length > 0) {
      setOptimisticSavedClaimIds((prev) => {
        const next = new Set(prev);
        for (const id of savedClaimIds) next.add(id);
        return next;
      });
    }
    if (savedManualKeys.size > 0) {
      setManualRows((prev) => prev.filter((mr) => !savedManualKeys.has(mr.key)));
    }
    if (savedRowKeys.size > 0) {
      setRowEdits((prev) => {
        const next = { ...prev };
        for (const key of savedRowKeys) delete next[key];
        return next;
      });
    }

    setQueueSelectedIds(new Set());
    setExcludedRowKeys(new Set());
    setCollapsedRowKeys([]);
    setSelectedDcBillIds([]);
    setActiveSavedPrintId(null);
    lastSavedSignatureRef.current = '';
    setShowPrintPreview(false);

    // Advance letter number to the next sequential annexure for the next batch
    const fyShort = getDcFinancialYearShort();
    const parsedFromCurrent = extractSeqFromLetterNo(prevLetterNumber);
    const nextSeq = Math.max(letterSeq, parsedFromCurrent || 0) + 1;
    setLetterSeq(nextSeq);
    setLetterNumber(formatLetterNumber(nextSeq, fyShort));
    setLetterDate(formatDdMmYyyy());

    setSavePrintError(paymentStampWarning);
    setSavePrintNotice(
      `Saved ${prevLetterNumber} on ${savedDateLabel} (${savedRowCount} row${savedRowCount === 1 ? '' : 's'}, Rs. ${formatRs(savedTotal)}). Date recorded — cleared from active queue & entry.`
    );
    void loadSavedPrints();
    onPaymentMutated();
  };

  const handlePrint = async () => {
    const ok = await confirmAction({
      tone: 'print',
      title: 'Save & Print Payment Annexure?',
      message:
        'Confirm saving this payment annexure record and opening the print dialog.',
      details: [
        { label: 'Letter No.', value: letterNumber || '—' },
        { label: 'Date', value: letterDate || '—' },
        { label: 'Rows', value: String(includedRows.length) },
        {
          label: 'Paper / Layout',
          value: `${printPaperSize.toUpperCase()} (${printOrientation}${printDuplexEdge !== 'none' ? ` · ${getDuplexEdgeLabel(printDuplexEdge)}` : ''})`,
        },
        { label: 'Total Amount', value: `Rs. ${formatRs(totalAmount)}` },
      ],
      confirmLabel: 'Save & Print',
    });
    if (!ok) return;
    void persistCurrentPaymentPrint();
    triggerBrowserPrint();
  };

  const handleToolbarPrintPop = async () => {
    setShowPrintPreview(true);
    if (includedRows.length > 0) {
      const ok = await confirmAction({
        tone: 'print',
        title: 'Save & Print Payment Annexure?',
        message:
          'Confirm saving this payment annexure record and printing it now.',
        details: [
          { label: 'Letter No.', value: letterNumber || '—' },
          { label: 'Rows', value: String(includedRows.length) },
          {
            label: 'Paper / Layout',
            value: `${printPaperSize.toUpperCase()} (${printOrientation}${printDuplexEdge !== 'none' ? ` · ${getDuplexEdgeLabel(printDuplexEdge)}` : ''})`,
          },
          { label: 'Total Amount', value: `Rs. ${formatRs(totalAmount)}` },
        ],
        confirmLabel: 'Save & Print',
      });
      if (!ok) return;
      void persistCurrentPaymentPrint();
      window.setTimeout(() => {
        triggerBrowserPrint();
      }, 150);
    }
  };

  const handleLoadSavedPrint = (rec: PaymentPrintRecord) => {
    setLetterNumber(rec.letterNumber);
    setLetterSeq(rec.letterSeq || 1);
    setLetterDate(rec.letterDate);
    setPrintPaperSize(rec.paperSize || 'a4');
    setPrintOrientation(rec.orientation || 'portrait');
    setActiveSavedPrintId(rec.id);
    try {
      const dcIds = JSON.parse(rec.includedDcBillIdsJson);
      if (Array.isArray(dcIds)) {
        setSelectedDcBillIds(dcIds.filter((x): x is string => typeof x === 'string'));
      }
    } catch {
      // Ignore parse errors
    }
    setExcludedRowKeys(new Set());
    setSavePrintNotice(`Loaded saved print: ${rec.letterNumber}`);
    setShowSavedPrints(false);
    setEntryLayout('format');
    setPaymentStep(3);
    setShowPrintPreview(true);
  };

  const handleDeleteSavedPrint = async (printId: string, label: string) => {
    const ok = await confirmAction({
      tone: 'danger',
      title: 'Delete Saved Payment Print?',
      message:
        'This will permanently remove the saved payment annexure record from history.',
      details: [{ label: 'Letter No.', value: label }],
      confirmLabel: 'Delete Record',
    });
    if (!ok) return;
    try {
      await deletePaymentPrint(printId);
      setSavedPrints((prev) => prev.filter((p) => p.id !== printId));
      if (activeSavedPrintId === printId) {
        setActiveSavedPrintId(null);
        lastSavedSignatureRef.current = '';
      }
      setSavePrintNotice(`Removed saved print: ${label}`);
    } catch (err) {
      setSavePrintError(formatFriendlyError(err, 'Unable to delete saved print.'));
    }
  };

  const handleDownloadExcel = async () => {
    const ok = await confirmAction({
      tone: 'export',
      title: 'Export Payment Excel?',
      message:
        'Confirm exporting the Payment Annexure as a print-ready, auto-fitted Excel (.xlsx) file.',
      details: [
        { label: 'Letter No.', value: letterNumber || '—' },
        { label: 'Rows', value: String(includedRows.length) },
        { label: 'Total Amount', value: `Rs. ${formatRs(totalAmount)}` },
      ],
      confirmLabel: 'Export Excel',
    });
    if (!ok) return;
    setExcelError(null);
    setExportingExcel(true);
    try {
      const ExcelJSModule = await import('exceljs');
      const ExcelJS =
        (ExcelJSModule as unknown as { default?: typeof ExcelJSModule }).default ??
        ExcelJSModule;

      const headerRowValues = [
        'SL No',
        'DC Bill Number',
        'IP Number',
        'Account Holder Name / IP Name',
        'Account Number',
        'Bank Name and Branch Name',
        'IFSC Code',
        'Sanction Amount (Rs.)',
      ];

      const dataRows = includedRows.map((row) => [
        String(row.slNo ?? ''),
        String(row.dcBillNumber ?? ''),
        String(row.ipNumber ?? ''),
        String(row.accountHolderName ?? ''),
        String(row.accountNumber ?? ''),
        [row.bankName, row.branchName].filter(Boolean).join('\n') || '—',
        String(row.ifscCode ?? '').toUpperCase(),
        Number(row.amount || 0),
      ]);

      const firstDataExcelRow = 10; // 1-indexed Excel row
      const lastDataExcelRow = firstDataExcelRow + Math.max(0, dataRows.length - 1);
      const totalExcelRow = firstDataExcelRow + dataRows.length;
      const sigRow1 = totalExcelRow + 3;
      const sigRow2 = totalExcelRow + 4;

      const wb = new ExcelJS.Workbook();
      wb.creator = 'ESIS Dispensary Belawadi';
      wb.created = new Date();

      const ws = wb.addWorksheet('Payment Annexure', {
        properties: { defaultRowHeight: 20 },
        pageSetup: {
          paperSize: 9, // A4
          orientation: 'landscape',
          fitToPage: true,
          fitToWidth: 1,
          fitToHeight: 0,
          horizontalCentered: true,
          printTitlesRow: '9:9',
          printArea: `A1:H${sigRow2}`,
          margins: {
            left: 0.3,
            right: 0.3,
            top: 0.4,
            bottom: 0.4,
            header: 0.18,
            footer: 0.18,
          },
        },
        headerFooter: {
          oddFooter: '&CPage &P of &N',
          evenFooter: '&CPage &P of &N',
        },
        views: [{ state: 'frozen', ySplit: 9, showGridLines: true }],
      });

      // Dynamic whole-batch column width auto-fit across header + all data rows + total
      const minWch = [7, 16, 16, 24, 19, 26, 14, 20];
      const maxWch = [11, 30, 24, 42, 28, 46, 20, 28];
      const colWidths = headerRowValues.map((hdr, cIdx) => {
        let maxLen = hdr.length;
        for (const row of dataRows) {
          const rawVal =
            cIdx === 7 ? formatRs(Number(row[7] || 0)) : String(row[cIdx] ?? '');
          const longestLine = rawVal
            .split(/\r?\n/)
            .reduce((acc, part) => Math.max(acc, part.length), 0);
          if (longestLine > maxLen) maxLen = longestLine;
        }
        // Account for bold/uppercase padding and prevent ### on large batch totals
        if (cIdx === 7) {
          maxLen = Math.max(maxLen, formatRs(totalAmount).length);
          return Math.min(maxWch[cIdx], Math.max(minWch[cIdx], maxLen + 5));
        }
        if (cIdx === 6 || cIdx === 4 || cIdx === 2) {
          return Math.min(maxWch[cIdx], Math.max(minWch[cIdx], maxLen + 4));
        }
        return Math.min(maxWch[cIdx], Math.max(minWch[cIdx], maxLen + 3));
      });
      ws.columns = colWidths.map((width) => ({ width }));

      const thinBorder = {
        top: { style: 'thin' as const, color: { argb: 'FF334155' } },
        left: { style: 'thin' as const, color: { argb: 'FF334155' } },
        bottom: { style: 'thin' as const, color: { argb: 'FF334155' } },
        right: { style: 'thin' as const, color: { argb: 'FF334155' } },
      };

      const mergeAndStyleBanner = (
        rowNum: number,
        text: string,
        fontSize: number,
        bold: boolean,
        height: number
      ) => {
        ws.mergeCells(`A${rowNum}:H${rowNum}`);
        const cell = ws.getCell(`A${rowNum}`);
        cell.value = text;
        cell.font = { name: 'Calibri', size: fontSize, bold, color: { argb: 'FF0F172A' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        ws.getRow(rowNum).height = height;
      };

      // Letterhead rows 1–6
      mergeAndStyleBanner(
        1,
        `${KANNADA_OFFICE_INFO.government} / ${OFFICE_INFO.government}`,
        11,
        true,
        22
      );
      mergeAndStyleBanner(2, KANNADA_OFFICE_INFO.title, 11, true, 23);
      mergeAndStyleBanner(3, OFFICE_INFO.title, 11, true, 20);
      mergeAndStyleBanner(
        4,
        `${KANNADA_OFFICE_INFO.dispensary} | ${OFFICE_INFO.dispensary}`,
        10,
        true,
        20
      );
      mergeAndStyleBanner(
        5,
        `${KANNADA_OFFICE_INFO.address} | ${OFFICE_INFO.address}`,
        9.5,
        false,
        19
      );
      mergeAndStyleBanner(6, 'Annexure', 12, true, 24);
      // Subtle rule beneath letterhead row 5
      for (let c = 1; c <= 8; c += 1) {
        ws.getRow(5).getCell(c).border = {
          bottom: { style: 'medium', color: { argb: 'FF0F172A' } },
        };
      }

      // Row 7: Letter Number & Date
      ws.mergeCells('B7:F7');
      const lblLetter = ws.getCell('A7');
      lblLetter.value = 'Letter No. :';
      lblLetter.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
      lblLetter.alignment = { horizontal: 'left', vertical: 'middle' };

      const valLetter = ws.getCell('B7');
      valLetter.value = letterNumber || '';
      valLetter.numFmt = '@';
      valLetter.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
      valLetter.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };

      const lblDate = ws.getCell('G7');
      lblDate.value = 'Date :';
      lblDate.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
      lblDate.alignment = { horizontal: 'right', vertical: 'middle' };

      const valDate = ws.getCell('H7');
      valDate.value = letterDate || '';
      valDate.numFmt = '@';
      valDate.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
      valDate.alignment = { horizontal: 'right', vertical: 'middle' };
      ws.getRow(7).height = 20;

      // Row 8: Spacer
      ws.getRow(8).height = 8;

      // Row 9: Table Header
      const hdrRow = ws.getRow(9);
      headerRowValues.forEach((hdr, cIdx) => {
        const cell = hdrRow.getCell(cIdx + 1);
        cell.value = hdr;
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFE2E8F0' },
        };
        cell.alignment = {
          horizontal: 'center',
          vertical: 'middle',
          wrapText: true,
        };
        cell.border = thinBorder;
      });
      hdrRow.height = Math.max(
        30,
        ...headerRowValues.map(
          (hdr, cIdx) => estimateWrappedLines(hdr, Math.max(6, colWidths[cIdx] - 2)) * 14 + 8
        )
      );

      // Data rows (Row 10+)
      dataRows.forEach((rowVals, i) => {
        const excelRow = ws.getRow(firstDataExcelRow + i);
        const isStripe = i % 2 === 1;

        rowVals.forEach((val, cIdx) => {
          const cell = excelRow.getCell(cIdx + 1);
          if (cIdx === 7) {
            cell.value = Number(val || 0);
            cell.numFmt = '#,##0.00';
            cell.alignment = { horizontal: 'right', vertical: 'middle', wrapText: false };
          } else {
            cell.value = String(val ?? '');
            if (cIdx === 0 || cIdx === 1 || cIdx === 2 || cIdx === 4 || cIdx === 6) {
              cell.numFmt = '@';
            }
            const horizontal =
              cIdx === 0 || cIdx === 2 || cIdx === 4 || cIdx === 6 ? 'center' : 'left';
            cell.alignment = { horizontal, vertical: 'middle', wrapText: true };
          }
          cell.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF0F172A' } };
          if (isStripe) {
            cell.fill = {
              type: 'pattern',
              pattern: 'solid',
              fgColor: { argb: 'FFF8FAFC' },
            };
          }
          cell.border = thinBorder;
        });

        const wrappedLines = Math.max(
          ...rowVals.map((val, cIdx) => {
            const text = cIdx === 7 ? formatRs(Number(val || 0)) : String(val ?? '');
            return estimateWrappedLines(text, Math.max(6, colWidths[cIdx] - 2));
          })
        );
        excelRow.height = Math.max(20, wrappedLines * 14 + 6);
      });

      // Enable AutoFilter on header + data rows for easy sorting/checking of large batches
      if (dataRows.length > 0) {
        ws.autoFilter = {
          from: { row: 9, column: 1 },
          to: { row: lastDataExcelRow, column: 8 },
        };
      }

      // Total Row with live SUM formula
      ws.mergeCells(`A${totalExcelRow}:G${totalExcelRow}`);
      const totalRow = ws.getRow(totalExcelRow);
      const totalLbl = totalRow.getCell(1);
      totalLbl.value = `Total (${includedRows.length}) / ಒಟ್ಟು`;
      totalLbl.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF0F172A' } };
      totalLbl.alignment = { horizontal: 'right', vertical: 'middle', wrapText: true };

      for (let c = 1; c <= 8; c += 1) {
        const tc = totalRow.getCell(c);
        tc.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF1F5F9' },
        };
        tc.border = thinBorder;
      }

      const totalValCell = totalRow.getCell(8);
      if (dataRows.length > 0) {
        totalValCell.value = {
          formula: `SUM(H${firstDataExcelRow}:H${lastDataExcelRow})`,
          result: Number(totalAmount || 0),
        };
      } else {
        totalValCell.value = 0;
      }
      totalValCell.numFmt = '#,##0.00';
      totalValCell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF0F172A' } };
      totalValCell.alignment = { horizontal: 'right', vertical: 'middle' };
      totalRow.height = 24;

      // Spacer rows before signature
      ws.getRow(totalExcelRow + 1).height = 14;
      ws.getRow(totalExcelRow + 2).height = 18;

      // Kannada Signature Block
      ws.mergeCells(`F${sigRow1}:H${sigRow1}`);
      const sigCell1 = ws.getCell(`F${sigRow1}`);
      sigCell1.value = 'ಆಡಳಿತ ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿ';
      sigCell1.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF0F172A' } };
      sigCell1.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      ws.getRow(sigRow1).height = 21;

      ws.mergeCells(`F${sigRow2}:H${sigRow2}`);
      const sigCell2 = ws.getCell(`F${sigRow2}`);
      sigCell2.value = 'ಕಾ.ರಾ.ವಿ. ಚಿಕಿತ್ಸಾಲಯ, ಬೆಳವಾಡಿ, ಮೈಸೂರು.';
      sigCell2.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
      sigCell2.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      ws.getRow(sigRow2).height = 21;

      const buffer = await wb.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const safeTitle = (letterNumber || 'Payment-Annexure')
        .trim()
        .replace(/[\\/:*?"<>|]/g, '-');
      a.href = url;
      a.download = `${safeTitle}_Annexure.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      setExcelError(
        formatFriendlyError(err, 'Unable to download Excel sheet. Please try again.')
      );
    } finally {
      setExportingExcel(false);
    }
  };

  const renderAnnexureSheet = (isPrintView: boolean) => {
    const displayRows = isPrintView ? includedRows : allAvailableRows;
    const colWidths = isPrintView ? printColumnWidths : screenColumnWidths;
    const includedSlMap = new Map<string, string>();
    includedRows.forEach((r) => includedSlMap.set(r.key, r.slNo));

    return (
      <div
        className={`bg-white text-slate-900 ${
          isPrintView
            ? 'p-0'
            : 'border border-slate-300 rounded-lg shadow-sm p-2.5 sm:p-5'
        }`}
      >
        {/* Enhanced & Compressed Bilingual Letterhead (Hidden in compact Easy Entry; shown in Table View, Format & Print) */}
        {(isPrintView || entryLayout !== 'cards') && (
          <div
            className={
              isPrintView
                ? sheetChrome.headerWrap
                : 'border-b-[1.5px] border-slate-900 pb-1.5 mb-1.5'
            }
          >
            <div className="flex items-center justify-between gap-2">
              <img
                src={OFFICE_INFO.logoPath}
                alt="ESIS Logo"
                className={`${
                  isPrintView ? sheetChrome.logo : 'w-11 h-11'
                } object-contain shrink-0`}
              />
              <div className="flex-1 min-w-0 text-center leading-[1.15] px-1">
                <p
                  className={`font-semibold text-slate-800 break-words [overflow-wrap:anywhere] ${
                    isPrintView ? sheetChrome.govText : 'text-[10px]'
                  }`}
                >
                  {KANNADA_OFFICE_INFO.government} / {OFFICE_INFO.government}
                </p>
                <p
                  className={`font-bold text-slate-900 tracking-tight break-words [overflow-wrap:anywhere] ${
                    isPrintView ? sheetChrome.knTitle : 'text-[12px]'
                  }`}
                >
                  {KANNADA_OFFICE_INFO.title}
                </p>
                <p
                  className={`font-bold text-slate-900 uppercase tracking-tight break-words [overflow-wrap:anywhere] ${
                    isPrintView ? sheetChrome.enTitle : 'text-[10.5px]'
                  }`}
                >
                  {OFFICE_INFO.title}
                </p>
                <p
                  className={`font-semibold text-slate-900 break-words [overflow-wrap:anywhere] ${
                    isPrintView ? sheetChrome.dispText : 'text-[10px]'
                  }`}
                >
                  {KANNADA_OFFICE_INFO.dispensary} | {OFFICE_INFO.dispensary}
                </p>
                <p
                  className={`text-slate-700 break-words [overflow-wrap:anywhere] ${
                    isPrintView ? sheetChrome.addrText : 'text-[9px]'
                  }`}
                >
                  {KANNADA_OFFICE_INFO.address} | {OFFICE_INFO.address}
                </p>
              </div>
              <div
                className={`${isPrintView ? sheetChrome.spacer : 'w-11'} shrink-0`}
                aria-hidden="true"
              />
            </div>
          </div>
        )}

        {/* Compressed Centered Annexure Title + Screen Layout Switch */}
        {isPrintView ? (
          <div className={`text-center ${sheetChrome.annexWrap}`}>
            <h2
              className={`font-bold underline underline-offset-2 text-slate-900 tracking-wide leading-tight ${sheetChrome.annexText}`}
            >
              Annexure
            </h2>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 my-1">
            {entryLayout === 'cards' ? (
              <div className="min-w-0">
                <h2 className="text-xs sm:text-sm font-bold text-slate-900 leading-tight">
                  Payment Annexure Quick Entry
                </h2>
                <p className="text-[11px] text-slate-500">
                  Fill bank &amp; amount details — official Annexure format shows automatically when done.
                </p>
              </div>
            ) : (
              <h2 className="text-sm font-bold underline underline-offset-2 text-slate-900 tracking-wide leading-tight">
                Annexure
              </h2>
            )}
            <div className="no-print inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg shrink-0">
              <button
                type="button"
                onClick={() => {
                  setEntryLayout('cards');
                  setPaymentStep(2);
                }}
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
                onClick={() => {
                  setEntryLayout('table');
                  setPaymentStep(2);
                }}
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
                onClick={() => {
                  setEntryLayout('format');
                  setPaymentStep(3);
                }}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                  entryCompletion.allComplete
                    ? 'text-emerald-800 hover:bg-emerald-50'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Annexure Format</span>
                {entryCompletion.allComplete && (
                  <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
                )}
              </button>
            </div>
          </div>
        )}

        {/* Auto-Generated Letter Number & Date Row */}
        <div
          className={`flex font-semibold text-slate-900 leading-tight ${
            isPrintView
              ? `flex-nowrap items-center justify-between gap-2 ${sheetChrome.metaText}`
              : entryLayout === 'cards'
                ? 'grid grid-cols-1 sm:grid-cols-12 gap-2 mb-2.5 p-2.5 bg-slate-50/80 border border-slate-200 rounded-lg text-xs'
                : 'flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-4 mb-3 p-2.5 sm:p-3 bg-slate-50/80 border border-slate-200 rounded-lg text-xs'
          }`}
        >
          <div
            className={`min-w-0 ${
              isPrintView
                ? 'flex items-center gap-1'
                : entryLayout === 'cards'
                  ? 'sm:col-span-8 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2'
                  : 'flex items-center gap-2 justify-between sm:justify-start'
            }`}
          >
            <span className="whitespace-nowrap shrink-0 text-[11px] sm:text-xs">
              Letter Number : -
            </span>
            {isPrintView ? (
              <span className="font-mono font-bold whitespace-nowrap">
                {letterNumber}
              </span>
            ) : (
              <input
                type="text"
                aria-label="Letter Number"
                value={letterNumber}
                onChange={(e) => handleLetterNumberChange(e.target.value)}
                className="font-mono font-bold text-slate-900 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs sm:text-sm w-full sm:flex-1 min-w-0 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
            )}
          </div>
          <div
            className={`min-w-0 ${
              isPrintView
                ? 'flex items-center shrink-0 gap-1'
                : entryLayout === 'cards'
                  ? 'sm:col-span-4 flex flex-col sm:flex-row sm:items-center sm:justify-end gap-1 sm:gap-2'
                  : 'flex items-center shrink-0 gap-2 justify-between sm:justify-end'
            }`}
          >
            <span className="whitespace-nowrap shrink-0 text-[11px] sm:text-xs">
              Date :
            </span>
            {isPrintView ? (
              <span className="font-mono font-bold whitespace-nowrap">
                {letterDate}
              </span>
            ) : (
              <input
                type="text"
                aria-label="Letter Date"
                value={letterDate}
                onChange={(e) => setLetterDate(e.target.value)}
                placeholder="DD-MM-YYYY"
                className={`font-mono font-bold text-slate-900 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs sm:text-sm text-center focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 ${
                  entryLayout === 'cards' ? 'w-full sm:w-36' : 'w-36'
                }`}
              />
            )}
          </div>
        </div>

        {/* Fast Compact Editable Easy Entry Cards (Screen Default) */}
        {!isPrintView && entryLayout === 'cards' ? (
          <div className="space-y-2.5">
            {/* Entry Progress & Quick Actions Strip */}
            {!loading && !dcBillsLoading && (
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
                          ? `All ${entryCompletion.total} row${entryCompletion.total === 1 ? '' : 's'} ready — Official Annexure Format shown below`
                          : entryCompletion.total === 0
                            ? 'Add or select DC Bills from the queue above'
                            : `Entry Progress: ${entryCompletion.completedCount} / ${entryCompletion.total} Ready`}
                      </span>
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleAddManualRow}
                      className="px-2.5 py-1 text-[11px] font-semibold text-teal-800 bg-white border border-teal-300 rounded-lg hover:bg-teal-50 inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add Row</span>
                    </button>

                    {displayRows.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedRowKeys(
                            collapsedRowKeys.length >= displayRows.length
                              ? []
                              : displayRows.map((r) => r.key)
                          )
                        }
                        className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap"
                      >
                        {collapsedRowKeys.length >= displayRows.length
                          ? 'Expand All'
                          : 'Collapse All'}
                      </button>
                    )}

                    {entryCompletion.allComplete && (
                      <button
                        type="button"
                        onClick={scrollToAutoFormat}
                        className="px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <FileText className="w-3 h-3" />
                        <span>View Annexure</span>
                      </button>
                    )}

                    {includedRows.length > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleSaveAnnexure()}
                        disabled={savingPrint || includedRows.length === 0}
                        className="px-2.5 py-1 text-[11px] font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <Save className="w-3 h-3" />
                        <span>{savingPrint ? 'Saving...' : 'Save'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {entryCompletion.total > 0 && (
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
                )}
              </div>
            )}

            {loading || dcBillsLoading ? (
              <div className="border border-slate-200 rounded-xl bg-slate-50/60 p-8 text-center text-xs text-slate-500">
                Loading DC Bill payment entries...
              </div>
            ) : displayRows.length === 0 ? (
              <div className="border border-dashed border-slate-300 rounded-xl bg-slate-50/60 p-6 text-center text-xs text-slate-600 space-y-2">
                <p>
                  {effectiveSelectedIds.size === 0
                    ? 'No bills added to Annexure Entry yet. Select bills in the IP Payment Queue above and click "Add into Annexure Entry".'
                    : 'No rows found for the selected DC Bills. Add another bill from IP Payment Queue or click Add Row.'}
                </p>
                <button
                  type="button"
                  onClick={handleAddManualRow}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Payment Row</span>
                </button>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      aria-label="Select or deselect all rows"
                      checked={allRowsChecked}
                      onChange={toggleAllRows}
                      className="w-4 h-4 rounded border-slate-400 text-teal-700 focus:ring-teal-700"
                    />
                    <span>
                      Include All ({includedRows.length}/{displayRows.length})
                    </span>
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    {entryCompletion.missingCount > 0 && (
                      <button
                        type="button"
                        onClick={handleJumpToNextMissingBank}
                        className="px-2.5 py-1 text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100 inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <ArrowDown className="w-3 h-3" />
                        <span>Next Missing ({entryCompletion.missingCount})</span>
                      </button>
                    )}
                    <span className="text-xs font-mono font-semibold text-teal-800">
                      Total: Rs. {formatRs(totalAmount)}
                    </span>
                  </div>
                </div>

                {displayRows.map((row, idx) => {
                  const isIncluded = !excludedRowKeys.has(row.key);
                  const displaySl = isIncluded
                    ? includedSlMap.get(row.key) || row.slNo
                    : '—';
                  const isManual = row.key.startsWith('manual__');
                  const hasEdits = Boolean(rowEdits[row.key]);
                  const isCollapsed = collapsedRowKeys.includes(row.key);
                  const isLastRow = idx === displayRows.length - 1;
                  const status = entryCompletion.byKey[row.key] || {
                    complete: false,
                    missing: ['Account No.', 'Bank', 'IFSC'],
                  };
                  const amountInputVal =
                    rowEdits[row.key]?.amount !== undefined
                      ? rowEdits[row.key]?.amount || ''
                      : row.amount > 0
                        ? String(row.amount)
                        : '';

                  return (
                    <div
                      id={`pay-entry-card-${row.key}`}
                      key={`pay-card-${row.key}`}
                      className={`border rounded-xl overflow-hidden transition-colors ${
                        !isIncluded
                          ? 'bg-slate-50/80 border-slate-200 opacity-70'
                          : status.complete
                            ? 'bg-white border-emerald-300'
                            : 'bg-white border-slate-300'
                      }`}
                    >
                      {/* Card Header Summary Strip */}
                      <div
                        className={`px-3 py-2 flex items-start sm:items-center justify-between gap-2 ${
                          !isIncluded
                            ? 'bg-slate-100/70'
                            : status.complete
                              ? 'bg-emerald-50/70'
                              : 'bg-slate-50'
                        } ${isCollapsed ? '' : 'border-b border-slate-200'}`}
                      >
                        <div className="flex items-start sm:items-center gap-2 min-w-0 flex-1">
                          <input
                            type="checkbox"
                            aria-label={`Include ${row.dcBillNumber} IP ${row.ipNumber}`}
                            checked={isIncluded}
                            onChange={() => toggleRowSelection(row.key)}
                            className="w-4 h-4 mt-1 sm:mt-0 rounded border-slate-400 text-teal-700 focus:ring-teal-700 shrink-0"
                          />
                          <button
                            type="button"
                            onClick={() => toggleRowCollapsed(row.key)}
                            className="flex items-start sm:items-center gap-2 min-w-0 flex-1 text-left"
                          >
                            <span
                              className={`min-w-6 h-6 px-1 rounded-md text-[11px] font-mono font-bold flex items-center justify-center shrink-0 mt-0.5 sm:mt-0 ${
                                !isIncluded
                                  ? 'bg-slate-300 text-slate-700'
                                  : status.complete
                                    ? 'bg-emerald-700 text-white'
                                    : 'bg-teal-700 text-white'
                              }`}
                            >
                              {isIncluded && status.complete ? (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              ) : (
                                displaySl
                              )}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px]">
                                <span className="font-mono font-bold text-slate-900">
                                  {row.dcBillNumber || 'New Row'}
                                </span>
                                <span className="font-mono text-teal-800 font-semibold">
                                  · IP {row.ipNumber || '—'}
                                </span>
                                {isIncluded && (
                                  status.complete ? (
                                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-800">
                                      Ready
                                    </span>
                                  ) : (
                                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-800">
                                      Need: {status.missing.join(', ')}
                                    </span>
                                  )
                                )}
                                {(() => {
                                  if (!row.isAbove10k) return null;
                                  const cleanSerial = (row.dcBillNumber || '').trim();
                                  const cleanIp = (row.ipNumber || '').trim();
                                  const linked = claims.find(
                                    (c) =>
                                      isAbove10kClaim(c) &&
                                      ((cleanSerial &&
                                        c.serialNumber === cleanSerial) ||
                                        (cleanIp &&
                                          c.insuredNumber === cleanIp))
                                  );
                                  if (!linked) return null;
                                  const ms = parseMsSanction(linked);
                                  if (!ms) {
                                    return (
                                      <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-900 border border-amber-300">
                                        MS: Pending
                                      </span>
                                    );
                                  }
                                  if (ms.status === 'approved') {
                                    return (
                                      <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-900 border border-emerald-300">
                                        MS OK {formatIsoDdMmYyyy(ms.returnDateIso)}
                                        {ms.dispatchRef ? ` · Ref ${ms.dispatchRef}` : ''}
                                      </span>
                                    );
                                  }
                                  return (
                                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-50 text-rose-900 border border-rose-300">
                                      MS {ms.status || 'pending'}
                                    </span>
                                  );
                                })()}
                              </div>
                              <p
                                className={`text-xs font-semibold truncate leading-snug ${
                                  isIncluded
                                    ? 'text-slate-900'
                                    : 'text-slate-500 line-through'
                                }`}
                              >
                                {row.accountHolderName || 'Enter Account Holder Name'}
                              </p>
                              {isCollapsed && (
                                <p className="text-[11px] font-mono text-slate-600 truncate mt-0.5">
                                  A/C: {row.accountNumber || '—'} · {row.bankName || '—'} ·{' '}
                                  {row.ifscCode || '—'}
                                </p>
                              )}
                            </div>
                          </button>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <div className="text-right pr-1">
                            <span className="block text-[9.5px] font-medium text-slate-500 leading-none">
                              Amount
                            </span>
                            <span
                              className={`text-xs font-mono font-bold tabular-nums ${
                                isIncluded
                                  ? 'text-teal-900'
                                  : 'text-slate-500 line-through'
                              }`}
                            >
                              ₹{formatRs(row.amount)}
                            </span>
                          </div>
                          {hasEdits && !isManual && (
                            <button
                              type="button"
                              onClick={() => resetRowEdits(row.key)}
                              title="Reset to original bank/claim details"
                              aria-label={`Reset edits for ${row.dcBillNumber}`}
                              className="p-1.5 text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded-lg"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => toggleRowCollapsed(row.key)}
                            aria-label={
                              isCollapsed
                                ? `Expand ${row.dcBillNumber}`
                                : `Collapse ${row.dcBillNumber}`
                            }
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-white/80 rounded-lg"
                          >
                            {isCollapsed ? (
                              <ChevronDown className="w-4 h-4" />
                            ) : (
                              <ChevronUp className="w-4 h-4" />
                            )}
                          </button>
                          {isManual && (
                            <button
                              type="button"
                              onClick={() => handleRemoveManualRow(row.key)}
                              title="Remove manual row"
                              aria-label="Remove manual row"
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Compact Editable Entry Grid */}
                      {!isCollapsed && (
                        <div className="p-2.5 sm:p-3.5 space-y-2">
                          <div className="grid grid-cols-2 lg:grid-cols-12 gap-2">
                            <label className="col-span-2 lg:col-span-4 block min-w-0">
                              <span className="block text-[10.5px] font-semibold text-slate-700 mb-0.5">
                                Account Holder Name <span className="text-red-600">*</span>
                              </span>
                              <input
                                type="text"
                                aria-label={`Account holder name for ${row.slNo}`}
                                value={
                                  row.accountHolderName === '—'
                                    ? ''
                                    : row.accountHolderName
                                }
                                onChange={(e) =>
                                  updateRowField(row.key, {
                                    accountHolderName: e.target.value,
                                  })
                                }
                                placeholder="Account holder / IP name"
                                className="w-full px-2.5 py-1.5 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                              />
                            </label>

                            <label className="lg:col-span-4 block min-w-0">
                              <span className="block text-[10.5px] font-semibold text-slate-700 mb-0.5">
                                Account Number <span className="text-red-600">*</span>
                              </span>
                              <input
                                type="text"
                                inputMode="numeric"
                                aria-label={`Account number for ${row.slNo}`}
                                value={
                                  row.accountNumber === '—'
                                    ? ''
                                    : row.accountNumber
                                }
                                onChange={(e) =>
                                  updateRowField(row.key, {
                                    accountNumber: e.target.value,
                                  })
                                }
                                placeholder="Enter A/C number"
                                className="w-full px-2.5 py-1.5 text-xs sm:text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                              />
                            </label>

                            <label className="lg:col-span-4 block min-w-0">
                              <span className="block text-[10.5px] font-semibold text-slate-700 mb-0.5">
                                IFSC Code <span className="text-red-600">*</span>
                              </span>
                              <input
                                type="text"
                                aria-label={`IFSC code for ${row.slNo}`}
                                value={
                                  row.ifscCode === '—' ? '' : row.ifscCode
                                }
                                onChange={(e) =>
                                  updateRowField(row.key, {
                                    ifscCode: e.target.value.toUpperCase(),
                                  })
                                }
                                placeholder="e.g. SBIN0001234"
                                maxLength={15}
                                className="w-full px-2.5 py-1.5 text-xs sm:text-sm font-mono uppercase bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                              />
                            </label>

                            <label className="lg:col-span-3 block min-w-0">
                              <span className="block text-[10.5px] font-semibold text-slate-700 mb-0.5">
                                Bank Name <span className="text-red-600">*</span>
                              </span>
                              <input
                                type="text"
                                aria-label={`Bank name for ${row.slNo}`}
                                value={row.bankName}
                                onChange={(e) =>
                                  updateRowField(row.key, {
                                    bankName: e.target.value,
                                  })
                                }
                                placeholder="e.g. SBI / Canara"
                                className="w-full px-2.5 py-1.5 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                              />
                            </label>

                            <label className="lg:col-span-3 block min-w-0">
                              <span className="block text-[10.5px] font-semibold text-slate-700 mb-0.5">
                                Branch Name
                              </span>
                              <input
                                type="text"
                                aria-label={`Branch name for ${row.slNo}`}
                                value={row.branchName}
                                onChange={(e) =>
                                  updateRowField(row.key, {
                                    branchName: e.target.value,
                                  })
                                }
                                placeholder="Branch name"
                                className="w-full px-2.5 py-1.5 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                              />
                            </label>

                            <label className="lg:col-span-2 block min-w-0">
                              <span className="block text-[10.5px] font-semibold text-slate-700 mb-0.5">
                                DC Bill No. <span className="text-red-600">*</span>
                              </span>
                              <input
                                type="text"
                                aria-label={`DC Bill number for ${row.slNo}`}
                                value={
                                  row.dcBillNumber === '—'
                                    ? ''
                                    : row.dcBillNumber
                                }
                                onChange={(e) =>
                                  updateRowField(row.key, {
                                    dcBillNumber: e.target.value,
                                  })
                                }
                                placeholder="01/2026-27"
                                className="w-full px-2.5 py-1.5 text-xs sm:text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                              />
                            </label>

                            <label className="lg:col-span-2 block min-w-0">
                              <span className="block text-[10.5px] font-semibold text-slate-700 mb-0.5">
                                IP Number <span className="text-red-600">*</span>
                              </span>
                              <input
                                type="text"
                                aria-label={`IP number for ${row.slNo}`}
                                value={
                                  row.ipNumber === '—' ? '' : row.ipNumber
                                }
                                onChange={(e) =>
                                  updateRowField(row.key, {
                                    ipNumber: e.target.value,
                                  })
                                }
                                placeholder="IP No."
                                className="w-full px-2.5 py-1.5 text-xs sm:text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                              />
                            </label>

                            <label className="col-span-2 lg:col-span-2 block min-w-0">
                              <span className="block text-[10.5px] font-semibold text-teal-800 mb-0.5">
                                Amount (Rs.) <span className="text-red-600">*</span>
                              </span>
                              <input
                                type="text"
                                inputMode="decimal"
                                aria-label={`Sanction amount for ${row.slNo}`}
                                value={amountInputVal}
                                onChange={(e) =>
                                  updateRowField(row.key, {
                                    amount: e.target.value.replace(/[^0-9.]/g, ''),
                                  })
                                }
                                placeholder="0.00"
                                className="w-full px-2.5 py-1.5 text-right text-xs sm:text-sm font-mono tabular-nums font-bold text-teal-950 bg-teal-50/40 border border-teal-300 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-600/25 focus:border-teal-700"
                              />
                            </label>
                          </div>

                          <div className="flex items-center justify-end gap-2 pt-0.5">
                            {(!isLastRow || entryCompletion.allComplete) && (
                              <button
                                type="button"
                                onClick={() => handleDoneAndNextRow(row.key, idx)}
                                className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg inline-flex items-center gap-1 whitespace-nowrap ${
                                  !isLastRow
                                    ? 'bg-slate-900 text-white hover:bg-slate-800'
                                    : 'bg-emerald-700 text-white hover:bg-emerald-800'
                                }`}
                              >
                                <span>
                                  {!isLastRow
                                    ? 'Next Row'
                                    : 'View Annexure Format'}
                                </span>
                                <ArrowRight className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}

                <div className="bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 uppercase">
                    Total ({includedRows.length}) / ಒಟ್ಟು
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-teal-700 text-white text-xs sm:text-sm font-mono font-bold tabular-nums">
                    Rs. {formatRs(totalAmount)}
                  </span>
                </div>
              </>
            )}
          </div>
        ) : (
        /* Auto-Fit Payment Annexure Table (Print exact + Optional Screen Table View) */
        <div className={isPrintView ? '' : 'overflow-x-auto'}>
          <table
            className={`w-full table-fixed border-collapse border border-slate-900 ${
              isPrintView
                ? tableSizing.printFont
                : `min-w-[960px] ${tableSizing.screenFont}`
            }`}
          >
            <colgroup>
              {!isPrintView && (
                <col style={{ width: `${(colWidths.checkbox ?? 3.5).toFixed(2)}%` }} />
              )}
              <col style={{ width: `${colWidths.slNo.toFixed(2)}%` }} />
              <col style={{ width: `${colWidths.dcBill.toFixed(2)}%` }} />
              <col style={{ width: `${colWidths.ipNo.toFixed(2)}%` }} />
              <col style={{ width: `${colWidths.holderName.toFixed(2)}%` }} />
              <col style={{ width: `${colWidths.accountNo.toFixed(2)}%` }} />
              <col style={{ width: `${colWidths.bankBranch.toFixed(2)}%` }} />
              <col style={{ width: `${colWidths.ifsc.toFixed(2)}%` }} />
              <col style={{ width: `${colWidths.amount.toFixed(2)}%` }} />
            </colgroup>
            <thead>
              <tr className="bg-slate-100 text-slate-900 font-bold">
                {!isPrintView && (
                  <th className="no-print border border-slate-900 text-center align-middle px-1 py-1.5">
                    <input
                      type="checkbox"
                      aria-label="Select or deselect all rows"
                      checked={allRowsChecked}
                      onChange={toggleAllRows}
                      className="rounded border-slate-400 text-teal-700 focus:ring-teal-700"
                    />
                  </th>
                )}
                <th
                  className={`border border-slate-900 text-center align-middle whitespace-normal break-words [overflow-wrap:anywhere] ${
                    isPrintView ? tableSizing.printHeadPad : 'px-1 py-1.5'
                  }`}
                >
                  SL No
                </th>
                <th
                  className={`border border-slate-900 text-center align-middle whitespace-normal break-words [overflow-wrap:anywhere] ${
                    isPrintView ? tableSizing.printHeadPad : 'px-1.5 py-1.5'
                  }`}
                >
                  DC Bill Number
                </th>
                <th
                  className={`border border-slate-900 text-center align-middle whitespace-normal break-words [overflow-wrap:anywhere] ${
                    isPrintView ? tableSizing.printHeadPad : 'px-1.5 py-1.5'
                  }`}
                >
                  IP Number
                </th>
                <th
                  className={`border border-slate-900 text-left align-middle whitespace-normal break-words [overflow-wrap:anywhere] ${
                    isPrintView ? tableSizing.printHeadPad : 'px-2 py-1.5'
                  }`}
                >
                  Account Holder Name / IP Name
                </th>
                <th
                  className={`border border-slate-900 text-center align-middle whitespace-normal break-words [overflow-wrap:anywhere] ${
                    isPrintView ? tableSizing.printHeadPad : 'px-1.5 py-1.5'
                  }`}
                >
                  Account Number
                </th>
                <th
                  className={`border border-slate-900 text-left align-middle whitespace-normal break-words [overflow-wrap:anywhere] ${
                    isPrintView ? tableSizing.printHeadPad : 'px-2 py-1.5'
                  }`}
                >
                  Bank Name and Branch Name
                </th>
                <th
                  className={`border border-slate-900 text-center align-middle whitespace-normal break-words [overflow-wrap:anywhere] ${
                    isPrintView ? tableSizing.printHeadPad : 'px-1.5 py-1.5'
                  }`}
                >
                  IFSC Code
                </th>
                <th
                  className={`border border-slate-900 text-right align-middle whitespace-normal break-words [overflow-wrap:anywhere] ${
                    isPrintView ? tableSizing.printHeadPad : 'px-2 py-1.5'
                  }`}
                >
                  Sanction Amount (Rs.)
                </th>
              </tr>
            </thead>
            <tbody>
              {loading || dcBillsLoading ? (
                <tr>
                  <td
                    colSpan={isPrintView ? 8 : 9}
                    className="border border-slate-900 px-2 py-6 text-center text-slate-500"
                  >
                    Loading DC Bill payment entries...
                  </td>
                </tr>
              ) : displayRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={isPrintView ? 8 : 9}
                    className="border border-slate-900 px-2 py-6 text-center text-slate-500"
                  >
                    {effectiveSelectedIds.size === 0
                      ? 'No bills added to Annexure Entry yet. Select bills in the IP Payment Queue above and click "Add into Annexure Entry".'
                      : 'No rows found for the selected DC Bills.'}
                  </td>
                </tr>
              ) : (
                displayRows.map((row) => {
                  const isIncluded = !excludedRowKeys.has(row.key);
                  const displaySl = isPrintView
                    ? row.slNo
                    : isIncluded
                      ? includedSlMap.get(row.key) || row.slNo
                      : '—';
                  const cellPad = isPrintView
                    ? tableSizing.printPad
                    : tableSizing.screenPad;
                  return (
                    <tr
                      key={row.key}
                      className={
                        !isPrintView && !isIncluded
                          ? 'bg-slate-50 text-slate-400 line-through'
                          : ''
                      }
                    >
                      {!isPrintView && (
                        <td className="no-print border border-slate-900 text-center align-middle px-1 py-1">
                          <input
                            type="checkbox"
                            aria-label={`Include ${row.dcBillNumber} IP ${row.ipNumber}`}
                            checked={isIncluded}
                            onChange={() => toggleRowSelection(row.key)}
                            className="rounded border-slate-400 text-teal-700 focus:ring-teal-700"
                          />
                        </td>
                      )}
                      <td
                        className={`border border-slate-900 text-center font-mono font-semibold align-middle whitespace-normal break-words [overflow-wrap:anywhere] ${cellPad}`}
                      >
                        {displaySl}
                      </td>
                      <td
                        className={`border border-slate-900 text-center font-mono font-semibold align-middle whitespace-normal break-words [overflow-wrap:anywhere] ${cellPad}`}
                      >
                        {row.dcBillNumber}
                      </td>
                      <td
                        className={`border border-slate-900 text-center font-mono align-middle whitespace-normal break-words [overflow-wrap:anywhere] ${cellPad}`}
                      >
                        {row.ipNumber}
                      </td>
                      <td
                        className={`border border-slate-900 text-left font-medium align-middle whitespace-normal break-words [overflow-wrap:anywhere] ${cellPad}`}
                      >
                        {row.accountHolderName}
                      </td>
                      <td
                        className={`border border-slate-900 text-center font-mono tabular-nums align-middle whitespace-normal break-words [overflow-wrap:anywhere] ${cellPad}`}
                      >
                        {row.accountNumber}
                      </td>
                      <td
                        className={`border border-slate-900 text-left align-middle whitespace-normal break-words [overflow-wrap:anywhere] ${cellPad}`}
                      >
                        {row.bankName || row.branchName ? (
                          <>
                            {row.bankName && (
                              <div className="font-medium break-words [overflow-wrap:anywhere]">
                                {row.bankName}
                              </div>
                            )}
                            {row.branchName && (
                              <div
                                className={`break-words [overflow-wrap:anywhere] ${
                                  !isPrintView && !isIncluded
                                    ? 'text-slate-400'
                                    : 'text-slate-700'
                                } ${
                                  isPrintView
                                    ? tableSizing.printSub
                                    : tableSizing.screenSub
                                }`}
                              >
                                {row.branchName}
                              </div>
                            )}
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td
                        className={`border border-slate-900 text-center font-mono uppercase align-middle whitespace-normal break-words [overflow-wrap:anywhere] ${cellPad}`}
                      >
                        {row.ifscCode}
                      </td>
                      <td
                        className={`border border-slate-900 text-right font-mono tabular-nums font-semibold align-middle whitespace-normal break-words [overflow-wrap:anywhere] ${cellPad}`}
                      >
                        {formatRs(row.amount)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            <tfoot>
              <tr className="bg-slate-100 font-bold text-slate-900">
                <td
                  colSpan={isPrintView ? 7 : 8}
                  className={`border border-slate-900 text-right uppercase break-words [overflow-wrap:anywhere] ${
                    isPrintView ? tableSizing.printHeadPad : 'px-2 py-1.5'
                  }`}
                >
                  Total ({includedRows.length}) / ಒಟ್ಟು
                </td>
                <td
                  className={`border border-slate-900 text-right font-mono tabular-nums whitespace-normal break-words [overflow-wrap:anywhere] ${
                    isPrintView ? tableSizing.printHeadPad : 'px-2 py-1.5'
                  }`}
                >
                  {formatRs(totalAmount)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        )}

        {/* Kannada Signature Block (Hidden in compact Easy Entry; shown in Table View, Format & Print) */}
        {(isPrintView || entryLayout !== 'cards') && (
          <div
            className={`flex justify-end pr-0.5 ${
              isPrintView ? sheetChrome.sigWrap : 'mt-10'
            }`}
          >
            <div
              className={`text-center font-bold text-slate-900 leading-[1.22] whitespace-nowrap ${
                isPrintView ? sheetChrome.sigText : 'text-[11px]'
              }`}
            >
              <p>ಆಡಳಿತ ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿ</p>
              <p>ಕಾ.ರಾ.ವಿ. ಚಿಕಿತ್ಸಾಲಯ, ಬೆಳವಾಡಿ, ಮೈಸೂರು.</p>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="max-w-6xl mx-auto space-y-2.5 sm:space-y-3">
      {/* IP Payment Dashboard KPI Strip */}
      <div className="no-print grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-2.5">
        <button
          type="button"
          onClick={() => {
            setQueueFilter('pending');
            setShowQueuePanel(true);
            setPaymentStep(1);
          }}
          className="text-left bg-white border border-slate-200 hover:border-teal-400 rounded-xl px-3 py-2.5 transition-colors"
        >
          <span className="block text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">
            Payment Queue
          </span>
          <span className="block text-lg sm:text-xl font-mono font-bold text-slate-900 leading-tight mt-0.5">
            {paymentQueueBills.pendingItems.length}
          </span>
          <span className="block text-[11px] font-mono text-teal-800 truncate">
            Pending · ₹{formatRs(paymentQueueBills.pendingTotal)}
            {paymentQueueBills.inDraftCount > 0
              ? ` · ${paymentQueueBills.inDraftCount} in draft`
              : ''}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (entryCompletion.allComplete && includedRows.length > 0) {
              setEntryLayout('format');
              setPaymentStep(3);
            } else {
              setEntryLayout('cards');
              setPaymentStep(2);
            }
          }}
          className={`text-left border rounded-xl px-3 py-2.5 transition-colors ${
            entryCompletion.allComplete
              ? 'bg-emerald-50 border-emerald-300'
              : 'bg-white border-slate-200 hover:border-teal-400'
          }`}
        >
          <span className="block text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">
            Annexure Ready
          </span>
          <span
            className={`block text-lg sm:text-xl font-mono font-bold leading-tight mt-0.5 ${
              entryCompletion.allComplete
                ? 'text-emerald-800'
                : 'text-slate-900'
            }`}
          >
            {entryCompletion.completedCount}/{entryCompletion.total}
          </span>
          <span className="block text-[11px] font-mono text-slate-600 truncate">
            Total · ₹{formatRs(totalAmount)}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setPaymentStep(2);
            setEntryLayout('cards');
            window.requestAnimationFrame(() => handleJumpToNextMissingBank());
          }}
          className={`text-left border rounded-xl px-3 py-2.5 transition-colors ${
            entryCompletion.missingCount > 0
              ? 'bg-amber-50 border-amber-200'
              : 'bg-white border-slate-200'
          }`}
        >
          <span className="block text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">
            Missing Bank Details
          </span>
          <span
            className={`block text-lg sm:text-xl font-mono font-bold leading-tight mt-0.5 ${
              entryCompletion.missingCount > 0
                ? 'text-amber-800'
                : 'text-emerald-700'
            }`}
          >
            {entryCompletion.missingCount}
          </span>
          <span className="block text-[11px] text-slate-600 truncate">
            {entryCompletion.missingCount > 0
              ? 'Tap to complete entry'
              : 'All details filled'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setShowSavedPrints((prev) => !prev)}
          className="text-left bg-white border border-slate-200 hover:border-teal-400 rounded-xl px-3 py-2.5 transition-colors"
        >
          <span className="block text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">
            Saved Annexures
          </span>
          <span className="block text-lg sm:text-xl font-mono font-bold text-slate-900 leading-tight mt-0.5">
            {savedPrints.length}
          </span>
          <span className="block text-[11px] font-mono text-slate-600 truncate">
            ₹{formatRs(paymentQueueBills.printedTotal)} printed
          </span>
        </button>
      </div>

      {/* Payment Section 4-Step Workflow Bar */}
      <div
        aria-label="Payment 4-step workflow bar"
        className="no-print bg-white border border-slate-200 rounded-xl p-2 sm:p-2.5"
      >
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-1.5 sm:gap-2 text-xs">
          <button
            type="button"
            onClick={() => {
              setPaymentStep(1);
              setShowQueuePanel(true);
            }}
            className={`flex items-center gap-2 min-w-0 px-2.5 py-2 rounded-lg border text-left transition-colors ${
              paymentStep === 1
                ? 'bg-teal-50 border-teal-400 ring-1 ring-teal-200'
                : 'bg-white border-slate-200 hover:bg-slate-50'
            }`}
          >
            <span
              className={`w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums ${
                paymentStep === 1 || paymentQueueBills.pendingItems.length > 0
                  ? 'bg-teal-700 text-white'
                  : 'bg-slate-100 text-slate-500'
              }`}
            >
              1
            </span>
            <div className="min-w-0">
              <p className="font-semibold text-slate-900 truncate">
                Select DC Bills ({paymentQueueBills.pendingItems.length})
              </p>
              <p className="text-[10.5px] text-slate-500 truncate">
                Pending unpicked bills
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setPaymentStep(2);
              if (entryLayout === 'format') setEntryLayout('cards');
            }}
            className={`flex items-center gap-2 min-w-0 px-2.5 py-2 rounded-lg border text-left transition-colors ${
              paymentStep === 2
                ? 'bg-amber-50 border-amber-400 ring-1 ring-amber-200'
                : 'bg-white border-slate-200 hover:bg-slate-50'
            }`}
          >
            <span
              className={`w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums ${
                paymentStep === 2 || includedRows.length > 0
                  ? 'bg-amber-600 text-white'
                  : 'bg-slate-100 text-slate-500'
              }`}
            >
              2
            </span>
            <div className="min-w-0">
              <p className="font-semibold text-slate-900 truncate">
                Verify Bank ({entryCompletion.completedCount}/{entryCompletion.total})
              </p>
              <p className="text-[10.5px] text-slate-500 truncate">
                Letter No. &amp; English bank
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setPaymentStep(3);
              setEntryLayout('format');
            }}
            className={`flex items-center gap-2 min-w-0 px-2.5 py-2 rounded-lg border text-left transition-colors ${
              paymentStep === 3
                ? 'bg-emerald-50 border-emerald-400 ring-1 ring-emerald-200'
                : 'bg-white border-slate-200 hover:bg-slate-50'
            }`}
          >
            <span
              className={`w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums ${
                paymentStep === 3 || (entryCompletion.allComplete && includedRows.length > 0)
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-100 text-slate-500'
              }`}
            >
              3
            </span>
            <div className="min-w-0">
              <p className="font-semibold text-slate-900 truncate">
                Preview &amp; Print
              </p>
              <p className="text-[10.5px] text-slate-500 truncate">
                Official Annexure &amp; Save
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setPaymentStep(4);
            }}
            className={`flex items-center gap-2 min-w-0 px-2.5 py-2 rounded-lg border text-left transition-colors ${
              paymentStep === 4
                ? 'bg-blue-50 border-blue-400 ring-1 ring-blue-200'
                : 'bg-white border-slate-200 hover:bg-slate-50'
            }`}
          >
            <span
              className={`w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums ${
                paymentStep === 4 || awaitingUtrLetterCount > 0
                  ? 'bg-blue-700 text-white'
                  : 'bg-slate-100 text-slate-500'
              }`}
            >
              4
            </span>
            <div className="min-w-0">
              <p className="font-semibold text-slate-900 truncate">
                Awaiting UTR ({awaitingUtrLetterCount})
              </p>
              <p className="text-[10.5px] text-slate-500 truncate">
                Date, UTR &amp; Settled
              </p>
            </div>
          </button>
        </div>
        <p className="mt-1.5 px-1 text-[10.5px] text-slate-500">
          Showing Step {paymentStep} of 4 — bills added to the Annexure or already printed stay hidden from Pending; Step 4 syncs directly with MIS REPORT &amp; Public QR Tracker.
        </p>
      </div>

      {/* IP Payment Queue Panel (Step 1) */}
      {paymentStep === 1 && (
      <section
        aria-label="IP Payment Queue"
        className="no-print bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-3 py-2 sm:px-4 sm:py-2.5 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 border-b border-slate-200">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setShowQueuePanel((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900"
            >
              {showQueuePanel ? (
                <ChevronUp className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              )}
              <span>IP Payment Queue</span>
            </button>

            <div className="inline-flex items-center p-0.5 bg-white border border-slate-200 rounded-md text-[11px]">
              <button
                type="button"
                onClick={() => setQueueFilter('pending')}
                className={`px-2 py-0.5 font-semibold rounded transition-colors ${
                  queueFilter === 'pending'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Pending ({paymentQueueBills.pendingItems.length})
              </button>
              <button
                type="button"
                onClick={() => setQueueFilter('all')}
                className={`px-2 py-0.5 font-semibold rounded transition-colors ${
                  queueFilter === 'all'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All DC Bills ({paymentQueueBills.allItems.length})
              </button>
            </div>
          </div>

          {showQueuePanel && paymentQueueBills.visibleItems.length > 0 && (
            <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={
                  paymentQueueBills.visibleItems.length > 0 &&
                  paymentQueueBills.visibleItems.every((i) =>
                    queueSelectedIds.has(i.bill.id)
                  )
                }
                onChange={toggleAllQueueBills}
                className="rounded border-slate-400 text-teal-700 focus:ring-teal-700"
              />
              <span>Select All</span>
            </label>
          )}
        </div>

        {showQueuePanel && (
          <>
            {(paymentQueueBills.allItems.length > 0 || queueSearchQuery) && (
              <div className="px-3 py-2 sm:px-4 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={queueSearchQuery}
                    onChange={(e) => setQueueSearchQuery(e.target.value)}
                    placeholder="Search DC Bill No., IP No., Name..."
                    aria-label="Search IP Payment Queue"
                    className="w-full h-9 sm:h-8 pl-8 pr-7 text-base sm:text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-teal-600 focus:border-teal-600"
                  />
                  {queueSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setQueueSearchQuery('')}
                      aria-label="Clear queue search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {paymentQueueBills.overdue15Ids.length > 0 && (
                  <button
                    type="button"
                    onClick={handleSelectOverdue15QueueBills}
                    className="h-9 sm:h-8 px-2.5 text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>Select 15+d Waiting ({paymentQueueBills.overdue15Ids.length})</span>
                  </button>
                )}
              </div>
            )}
            {visibleQueueSelected.length > 0 && (
              <div className="px-3 py-2 sm:px-4 bg-teal-50 border-b border-teal-200 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-teal-950">
                  <strong className="font-mono">{visibleQueueSelected.length}</strong>{' '}
                  DC Bill{visibleQueueSelected.length === 1 ? '' : 's'} selected ·{' '}
                  <strong className="font-mono">Rs. {formatRs(queueSelectedTotal)}</strong>
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setQueueSelectedIds(new Set())}
                    className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={handleLoadQueueSelectionToEntry}
                    className="px-3 py-1 text-[11px] font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md inline-flex items-center gap-1"
                  >
                    <Send className="w-3 h-3" />
                    <span>Add into Annexure Entry</span>
                  </button>
                </div>
              </div>
            )}

            {dcBillsLoading ? (
              <p className="px-4 py-5 text-center text-xs text-slate-500">
                Loading DC Bills queue...
              </p>
            ) : paymentQueueBills.visibleItems.length === 0 ? (
              <p className="px-4 py-5 text-center text-xs text-slate-500">
                {queueSearchQuery.trim()
                  ? 'No queued DC Bills match your search.'
                  : queueFilter === 'pending'
                    ? 'All saved DC Bills have already been saved in an Annexure. Switch to "All DC Bills" to view or reprint.'
                    : 'No saved DC Bills found yet. Forward DC Bills from Pharmacy Officer to see them in the queue.'}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 p-2.5 sm:p-3 max-h-56 overflow-y-auto">
                {paymentQueueBills.visibleItems.map((item) => {
                  const b = item.bill;
                  const checked = queueSelectedIds.has(b.id);
                  const ageDays = !item.isPrinted ? getQueuedAgeDays(b.billDate) : 0;
                  const isAgedCritical = ageDays >= 30;
                  const isAgedWarn = ageDays >= 15 && ageDays < 30;
                  return (
                    <label
                      key={`q-${b.id}`}
                      className={`flex items-start gap-2 p-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'bg-teal-50/70 border-teal-400 text-slate-900'
                          : isAgedCritical
                            ? 'bg-rose-50/40 border-rose-300 hover:border-rose-400 text-slate-900'
                            : isAgedWarn
                              ? 'bg-amber-50/40 border-amber-300 hover:border-amber-400 text-slate-900'
                              : 'bg-white border-slate-200 hover:border-slate-300 text-slate-800'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleQueueBill(b.id)}
                        className="mt-0.5 rounded border-slate-400 text-teal-700 focus:ring-teal-700 shrink-0"
                      />
                      <div className="min-w-0 flex-1 leading-snug">
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span className="font-mono font-bold text-slate-900">
                            {b.dcBillNumber}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            {ageDays >= 15 && (
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9.5px] font-semibold font-mono ${
                                  isAgedCritical
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {ageDays}d waiting
                              </span>
                            )}
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9.5px] font-semibold ${
                                item.isPrinted
                                  ? 'bg-slate-100 text-slate-600'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {item.isPrinted ? 'Saved' : 'Queued'}
                            </span>
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-mono text-slate-600 mt-0.5">
                          <span>
                            {b.billDate} · {item.claimCount} bill
                            {item.claimCount === 1 ? '' : 's'}
                            {item.isAbove ? ' · >10k' : ''}
                          </span>
                          <strong className="text-teal-900">
                            ₹{formatRs(b.grossSanctionTotal || 0)}
                          </strong>
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </>
        )}
      </section>
      )}
      {paymentStep === 1 && (
        <div className="no-print flex justify-end px-1">
          <button
            type="button"
            onClick={() => {
              setPaymentStep(2);
              if (entryLayout === 'format') setEntryLayout('cards');
            }}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 inline-flex items-center gap-1.5"
          >
            <span>Next: Step 2 Verify Bank &amp; Letter ({effectiveSelectedIds.size} selected) →</span>
          </button>
        </div>
      )}

      {/* Compact Single-Row Control Bar (Steps 2 & 3) */}
      {(paymentStep === 2 || paymentStep === 3) && (
      <>
      <div className="no-print bg-white border border-slate-200 rounded-lg px-2 py-1.5 sm:px-3 sm:py-2 flex flex-nowrap items-center justify-between gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            aria-expanded={showDcBillPicker}
            onClick={() => setShowDcBillPicker((prev) => !prev)}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md border inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              showDcBillPicker
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <CheckSquare className="w-3.5 h-3.5" />
            <span>
              Select DC Bills ({effectiveSelectedIds.size}/{sortedDcBills.filter((b) => !printedDcBillIds.has(b.id) || effectiveSelectedIds.has(b.id)).length})
            </span>
          </button>

          <button
            type="button"
            onClick={handleGenerateNext}
            className="px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Generate New</span>
          </button>

          {excludedRowKeys.size > 0 && (
            <button
              type="button"
              onClick={() => setExcludedRowKeys(new Set())}
              className="px-2 py-1.5 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-md hover:bg-amber-100 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              <span>
                {includedRows.length}/{allAvailableRows.length} rows
              </span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">

          {canViewDcBills && (
            <button
              type="button"
              aria-expanded={showSavedPrints}
              onClick={() => setShowSavedPrints((prev) => !prev)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md border inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
                showSavedPrints
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Saved ({savedPrints.length})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleDownloadExcel()}
            disabled={exportingExcel || includedRows.length === 0}
            className="px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>{exportingExcel ? 'Exporting...' : 'Download Excel'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSaveAnnexure()}
            disabled={savingPrint || includedRows.length === 0}
            className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{savingPrint ? 'Saving...' : 'Save'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowPrintPreview(true)}
            disabled={includedRows.length === 0}
            className="px-2.5 py-1.5 text-xs font-semibold text-teal-700 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Preview</span>
          </button>

          <button
            type="button"
            onClick={handleToolbarPrintPop}
            disabled={savingPrint}
            className="px-3 py-1.5 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-60 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>
              {savingPrint ? 'Saving...' : `Print ${paperSpec.label}`}
            </span>
          </button>
        </div>
      </div>

      {/* Amount Slab Filter Strip (All / Above Rs. 10,000 / Below Rs. 10,000) */}
      <div className="no-print bg-white border border-slate-200 rounded-lg px-2.5 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['all', `All Bills (${slabCounts.all})`],
              ['above_10000', `Above Rs. 10,000 (${slabCounts.above})`],
              ['below_10000', `Rs. 10,000 & Below (${slabCounts.below})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSlabFilter(id)}
              className={`px-3 py-1 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap ${
                slabFilter === id
                  ? id === 'above_10000'
                    ? 'bg-amber-700 text-white border-amber-700'
                    : 'bg-slate-900 text-white border-slate-900'
                  : id === 'above_10000'
                    ? 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setHideTestOrZero((prev) => !prev)}
            className={`px-3 py-1 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap ${
              hideTestOrZero
                ? 'bg-teal-700 text-white border-teal-700'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {hideTestOrZero
              ? `Test / ₹0 Hidden (${testOrZeroCount})`
              : `Hide Test / ₹0 (${testOrZeroCount})`}
          </button>
        </div>
        {slabFilter === 'above_10000' && (
          <span className="text-[11px] font-medium text-amber-900">
            Showing Above Rs. 10,000 bills added into Annexure Entry — click Print {paperSpec.label} to auto-save &amp; print.
          </span>
        )}
      </div>
      </>
      )}

      {(paymentStep === 2 || paymentStep === 3) && annexureValidation.affectedRows > 0 && (
        <div
          role="alert"
          className="no-print bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex flex-wrap items-center gap-2 text-xs text-amber-900"
        >
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
          <p className="leading-snug">
            <span className="font-semibold">
              Pre-Annexure Check: {annexureValidation.affectedRows} row
              {annexureValidation.affectedRows === 1 ? '' : 's'} need attention
            </span>{' '}
            (
            {[
              annexureValidation.invalidIp > 0
                ? `${annexureValidation.invalidIp} invalid IP #`
                : null,
              annexureValidation.invalidBank > 0
                ? `${annexureValidation.invalidBank} missing bank A/C`
                : null,
              annexureValidation.invalidIfsc > 0
                ? `${annexureValidation.invalidIfsc} invalid IFSC`
                : null,
              annexureValidation.zeroAmount > 0
                ? `${annexureValidation.zeroAmount} ₹0 amount`
                : null,
            ]
              .filter(Boolean)
              .join(' · ')}
            ). Fix or exclude before final bank submission.
          </p>
        </div>
      )}

      {/* Auto-Saved Payment Prints Strip */}
      {showSavedPrints && canViewDcBills && (
        <div className="no-print bg-white border border-slate-200 rounded-lg p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <div>
              <p className="text-xs font-semibold text-slate-900">
                Auto-Saved Payment Prints ({savedPrints.length})
              </p>
              <p className="text-[11px] text-slate-500">
                Every time you print a Payment Annexure, it saves automatically here so you can reopen or reprint it anytime.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[180px] sm:w-52">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={savedPrintsSearchQuery}
                  onChange={(e) => setSavedPrintsSearchQuery(e.target.value)}
                  placeholder="Search Letter No., Date..."
                  aria-label="Search saved payment annexures"
                  className="w-full h-8 sm:h-7 pl-7 pr-6 text-base sm:text-[11px] bg-white border border-slate-300 rounded text-slate-800 focus:outline-none focus:border-teal-600"
                />
                {savedPrintsSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setSavedPrintsSearchQuery('')}
                    aria-label="Clear saved prints search"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
              <label className="flex items-center gap-1.5 text-[11px] text-slate-600">
                <span>Year:</span>
                <select
                  value={selectedArchiveFy}
                  onChange={(e) => setSelectedArchiveFy(e.target.value)}
                  aria-label="Filter saved payment prints and DC bills by financial year"
                  className="px-2 py-1 text-[11px] font-mono bg-white border border-slate-300 rounded text-slate-800 focus:outline-none focus:border-teal-600"
                >
                  <option value="">Recent 2 FYs</option>
                  {archiveFyOptions.map((fy) => (
                    <option key={fy} value={fy}>
                      FY {fy}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                onClick={() => setShowSavedPrints(false)}
                aria-label="Close saved payment prints"
                className="p-1 text-slate-500 hover:text-slate-800 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          {savedPrintsLoading ? (
            <p className="text-xs text-slate-500 py-2">Loading saved prints...</p>
          ) : filteredSavedPrints.length === 0 ? (
            <p className="text-xs text-slate-500 py-2">
              {savedPrintsSearchQuery.trim()
                ? 'No saved payment annexures match your search.'
                : `No payment annexures printed & saved yet. Click Print ${paperSpec.label} to auto-save and print.`}
            </p>
          ) : (
            <div className="overflow-x-auto max-h-60">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                    <th className="py-1.5 px-2.5">Letter Number</th>
                    <th className="py-1.5 px-2.5">Letter Date</th>
                    <th className="py-1.5 px-2.5">Saved Date</th>
                    <th className="py-1.5 px-2.5">Paper</th>
                    <th className="py-1.5 px-2.5 text-right">Rows</th>
                    <th className="py-1.5 px-2.5 text-right">Total (Rs.)</th>
                    <th className="py-1.5 px-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSavedPrints.map((rec) => (
                    <tr key={rec.id} className="hover:bg-slate-50">
                      <td className="py-1.5 px-2.5 font-mono font-semibold text-teal-800 whitespace-nowrap">
                        {rec.letterNumber}
                      </td>
                      <td className="py-1.5 px-2.5 font-mono text-slate-700 whitespace-nowrap">
                        {rec.letterDate}
                      </td>
                      <td className="py-1.5 px-2.5 font-mono text-emerald-800 font-medium whitespace-nowrap">
                        {rec.printedAtIso
                          ? formatIsoTimestampDdMmYyyy(rec.printedAtIso)
                          : rec.letterDate}
                      </td>
                      <td className="py-1.5 px-2.5 text-slate-600 uppercase whitespace-nowrap">
                        {rec.paperSize} · {rec.orientation}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-mono text-slate-700">
                        {rec.rowCount}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {formatRs(rec.totalAmount || 0)}
                      </td>
                      <td className="py-1.5 px-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleLoadSavedPrint(rec)}
                            className="px-2 py-1 text-[11px] font-medium text-white bg-teal-700 rounded hover:bg-teal-800"
                          >
                            Open / Print
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteSavedPrint(rec.id, rec.letterNumber)}
                            aria-label={`Delete saved print ${rec.letterNumber}`}
                            className="p-1 text-red-600 hover:bg-red-50 rounded border border-red-200"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Multi-Select DC Bills Panel */}
      {(paymentStep === 2 || paymentStep === 3) && showDcBillPicker && (() => {
        const unprintedPickerBills = sortedDcBills.filter(
          (b) => !printedDcBillIds.has(b.id) || effectiveSelectedIds.has(b.id)
        );
        const hiddenPrintedCount = sortedDcBills.length - unprintedPickerBills.length;
        const visiblePickerBills = showPrintedInPicker
          ? sortedDcBills
          : unprintedPickerBills;
        return (
        <div className="no-print bg-white border border-slate-200 rounded-lg p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <div>
              <p className="text-xs font-semibold text-slate-900">
                Select Multiple DC Bills ({effectiveSelectedIds.size} of{' '}
                {unprintedPickerBills.length} unprinted selected)
              </p>
              <p className="text-[11px] text-slate-500">
                Already-printed DC Bills are hidden automatically so they cannot be picked twice.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {hiddenPrintedCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowPrintedInPicker((prev) => !prev)}
                  className="px-2 py-1 text-[11px] font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded hover:bg-slate-100"
                >
                  {showPrintedInPicker
                    ? 'Hide Printed'
                    : `Show Printed (${hiddenPrintedCount})`}
                </button>
              )}
              <button
                type="button"
                onClick={selectAllDcBills}
                className="px-2.5 py-1 text-[11px] font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded hover:bg-teal-100"
              >
                Select All
              </button>
              <button
                type="button"
                onClick={clearAllDcBills}
                className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => setShowDcBillPicker(false)}
                aria-label="Close DC Bill selector"
                className="p-1 text-slate-500 hover:text-slate-800 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {visiblePickerBills.length === 0 ? (
            <p className="text-xs text-slate-500 py-2">
              {sortedDcBills.length === 0
                ? 'No saved DC Bills available yet.'
                : 'All saved DC Bills have already been printed in previous Payment Letters.'}
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-56 overflow-y-auto pr-1">
              {visiblePickerBills.map((b) => {
                const checked = effectiveSelectedIds.has(b.id);
                const isAlreadyPrinted = printedDcBillIds.has(b.id) && !checked;
                const ids = parseIncludedClaimIds(b.includedClaimIdsJson) || [];
                const isAbove =
                  (b.grossSanctionTotal || 0) > 10000 ||
                  (b.totalClaimedAmount || 0) > 10000;
                return (
                  <label
                    key={b.id}
                    className={`flex items-start gap-2 p-2 text-xs rounded-md border transition-colors ${
                      isAlreadyPrinted
                        ? 'bg-slate-50 border-slate-200 text-slate-400 cursor-not-allowed opacity-75'
                        : checked
                          ? 'bg-teal-50/60 border-teal-300 text-slate-900 cursor-pointer'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={isAlreadyPrinted}
                      onChange={() => {
                        if (!isAlreadyPrinted) toggleDcBillSelection(b.id);
                      }}
                      className="mt-0.5 rounded border-slate-300 text-teal-700 focus:ring-teal-700 disabled:opacity-50"
                    />
                    <span className="min-w-0 leading-snug">
                      <span className="font-mono font-bold text-slate-900">
                        {b.dcBillNumber}
                      </span>{' '}
                      <span className="text-[11px] font-mono text-slate-500">
                        · {b.billDate}
                      </span>
                      {isAlreadyPrinted && (
                        <span className="ml-1.5 text-[10px] font-sans font-semibold text-emerald-700">
                          Printed
                        </span>
                      )}
                      <span className="block text-[11px] font-mono">
                        {ids.length} bill{ids.length === 1 ? '' : 's'} · Rs.{' '}
                        {formatRs(b.grossSanctionTotal || 0)}{' '}
                        {isAbove && (
                          <span className="font-sans font-semibold text-amber-800">
                            (&gt;10k)
                          </span>
                        )}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>
        );
      })()}

      {(dcBillsError || excelError || savePrintError) && (
        <div className="no-print p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-center justify-between gap-2">
          <span>{dcBillsError || excelError || savePrintError}</span>
          {dcBillsError ? (
            <button
              type="button"
              onClick={() => void loadDcBills()}
              className="px-2.5 py-1 text-[11px] font-medium text-red-800 bg-white border border-red-200 rounded hover:bg-red-50"
            >
              Retry
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setExcelError(null);
                setSavePrintError(null);
              }}
              aria-label="Dismiss error"
              className="px-2 py-1 text-[11px] font-medium text-red-800 bg-white border border-red-200 rounded hover:bg-red-50"
            >
              Dismiss
            </button>
          )}
        </div>
      )}

      {savePrintNotice && !savePrintError && (
        <div className="no-print px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span className="truncate font-medium">{savePrintNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setSavePrintNotice(null)}
            aria-label="Dismiss saved notice"
            className="p-0.5 text-emerald-700 hover:bg-emerald-100 rounded"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Live On-Screen Entry / Official Annexure Format (Steps 2 & 3) */}
      {(paymentStep === 2 || paymentStep === 3) && (
      <div ref={entrySectionRef}>
        {paymentStep === 3 && (
          <div className="no-print mb-2.5 flex justify-end px-1">
            <button
              type="button"
              onClick={() => setPaymentStep(4)}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 inline-flex items-center gap-1.5"
            >
              <span>After Sending → Step 4: Enter UTR &amp; Date ({awaitingUtrLetterCount})</span>
            </button>
          </div>
        )}
        {paymentStep === 2 && (
          <div className="no-print mb-2.5 flex flex-wrap items-center justify-between gap-2 px-1">
            <button
              type="button"
              onClick={() => {
                setPaymentStep(1);
                setShowQueuePanel(true);
              }}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Step 1: Select Bills</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPaymentStep(3);
                setEntryLayout('format');
              }}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 inline-flex items-center gap-1.5"
            >
              <span>Next: Step 3 Preview &amp; Print →</span>
            </button>
          </div>
        )}
        {paymentStep === 3 || entryLayout === 'format' ? (
          <div className="no-print bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
            <div className="px-3.5 py-2.5 sm:px-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    setEntryLayout('cards');
                    setPaymentStep(2);
                  }}
                  className="px-2.5 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back: Edit Entry</span>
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
                  Official Annexure ({letterNumber})
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleDownloadExcel()}
                  disabled={exportingExcel || includedRows.length === 0}
                  className="px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-50 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>{exportingExcel ? 'Exporting...' : 'Excel'}</span>
                </button>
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
                  onClick={() => void handleSaveAnnexure()}
                  disabled={includedRows.length === 0 || savingPrint}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingPrint ? 'Saving...' : 'Save'}</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  disabled={includedRows.length === 0 || savingPrint}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{savingPrint ? 'Saving...' : `Print ${paperSpec.label}`}</span>
                </button>
              </div>
            </div>

            <div className="p-2.5 sm:p-5 bg-slate-100 overflow-x-auto">
              <div
                style={{
                  width: `${sheetWidthMm}mm`,
                  padding: `${paperSpec.marginMm}mm`,
                }}
                className="mx-auto min-w-[680px] max-w-full bg-white shadow-lg border border-slate-300 box-border"
              >
                {renderAnnexureSheet(true)}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {renderAnnexureSheet(false)}

            {/* Automatically Displayed Official Annexure Format when all required data is filled */}
            {entryLayout === 'cards' && entryCompletion.allComplete && (
              <div
                ref={autoFormatSectionRef}
                className="no-print bg-white border-2 border-emerald-400 rounded-xl overflow-hidden shadow-sm"
              >
                <div className="px-3.5 py-2.5 sm:px-4 bg-emerald-50 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-emerald-950">
                      <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                      <span>Official Annexure Format (All Data Added)</span>
                    </div>
                    <p className="text-[11px] text-emerald-800">
                      Review the exact Annexure sheet below. Ready to Download Excel or Save &amp; Print.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEntryLayout('format');
                        setPaymentStep(3);
                      }}
                      className="px-2.5 py-1.5 text-xs font-medium text-emerald-900 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-100/60 inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Open Full</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDownloadExcel()}
                      disabled={exportingExcel || includedRows.length === 0}
                      className="px-2.5 py-1.5 text-xs font-semibold text-emerald-900 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-100/60 disabled:opacity-50 inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>{exportingExcel ? 'Exporting...' : 'Excel'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSaveAnnexure()}
                      disabled={includedRows.length === 0 || savingPrint}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{savingPrint ? 'Saving...' : 'Save'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handlePrint}
                      disabled={includedRows.length === 0 || savingPrint}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50 inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>{savingPrint ? 'Saving...' : 'Save & Print'}</span>
                    </button>
                  </div>
                </div>

                <div className="p-2.5 sm:p-5 bg-slate-100 overflow-x-auto">
                  <div
                    style={{
                      width: `${sheetWidthMm}mm`,
                      padding: `${paperSpec.marginMm}mm`,
                    }}
                    className="mx-auto min-w-[680px] max-w-full bg-white shadow-lg border border-slate-300 box-border"
                  >
                    {renderAnnexureSheet(true)}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      )}

      {/* Step 4: Awaiting UTR & Sanctioned Date Entry (Synced with MIS REPORT) */}
      {paymentStep === 4 && (
        <div className="space-y-2.5">
          <div className="no-print flex flex-wrap items-center justify-between gap-2 px-1">
            <button
              type="button"
              onClick={() => {
                setPaymentStep(3);
                setEntryLayout('format');
              }}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Step 3: Preview &amp; Print</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPaymentStep(1);
                setShowQueuePanel(true);
              }}
              className="px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100"
            >
              Start New Payment Letter →
            </button>
          </div>
          <PaymentUtrEntryPanel
            savedPrints={savedPrints}
            dcBills={savedDcBills}
            claims={claims}
            actor={actor}
            onSettlementSaved={(billId, newSettlementJson) => {
              setSavedDcBills((prev) =>
                prev.map((b) =>
                  b.id === billId
                    ? { ...b, settlementDetailsJson: newSettlementJson }
                    : b
                )
              );
            }}
            onCaseMutated={onPaymentMutated}
          />
        </div>
      )}

      {/* A4 Print Preview & Options Popup */}
      {showPrintPreview &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Payment Annexure Print Preview"
            className="no-print fixed inset-0 z-50 flex flex-col bg-slate-900/70 backdrop-blur-[2px]"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setShowPrintPreview(false);
              }
            }}
          >
            <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 sm:gap-3 px-3 py-2 sm:px-6 sm:py-3 bg-white border-b border-slate-200 shadow-sm">
              <div className="min-w-0">
                <h2 className="text-xs sm:text-sm font-bold text-slate-900 leading-tight">
                  Payment Annexure Print Preview / ಮುದ್ರಣ ಪೂರ್ವವೀಕ್ಷಣೆ
                </h2>
                <p className="text-[11px] sm:text-xs text-slate-600 truncate mt-0.5">
                  <span className="font-mono font-semibold text-slate-800">
                    {letterNumber}
                  </span>{' '}
                  · {letterDate} · {includedRows.length} row
                  {includedRows.length === 1 ? '' : 's'} · Rs.{' '}
                  {formatRs(totalAmount)} · {paperSpec.label}{' '}
                  {isPortrait ? 'Portrait' : 'Landscape'} ({sheetWidthMm} ×{' '}
                  {sheetHeightMm} mm)
                </p>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto max-w-full pb-0.5 sm:pb-0 sm:flex-wrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <select
                  aria-label="Preview font size"
                  value={fontSizeMode}
                  onChange={(e) =>
                    setFontSizeMode(
                      e.target.value as 'auto' | 'small' | 'normal' | 'large'
                    )
                  }
                  className="px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-teal-700"
                >
                  <option value="auto">Font: Auto Fit</option>
                  <option value="small">Font: Small</option>
                  <option value="normal">Font: Normal</option>
                  <option value="large">Font: Large</option>
                </select>

                <select
                  aria-label="Preview paper size"
                  value={printPaperSize}
                  onChange={(e) =>
                    setPrintPaperSize(e.target.value as PaperSizeId)
                  }
                  className="px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-teal-700"
                >
                  <option value="a4">A4</option>
                  <option value="legal">Legal</option>
                  <option value="a5">A5</option>
                  <option value="letter">Letter</option>
                </select>

                <select
                  aria-label="Preview orientation"
                  value={printOrientation}
                  onChange={(e) =>
                    setPrintOrientation(
                      e.target.value as 'portrait' | 'landscape'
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

                <button
                  type="button"
                  onClick={() => void handleDownloadExcel()}
                  disabled={exportingExcel || includedRows.length === 0}
                  className="px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>{exportingExcel ? 'Exporting...' : 'Download Excel'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleSaveAnnexure()}
                  disabled={includedRows.length === 0 || savingPrint}
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingPrint ? 'Saving...' : 'Save'}</span>
                </button>

                <button
                  type="button"
                  onClick={handlePrint}
                  disabled={includedRows.length === 0 || savingPrint}
                  className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{savingPrint ? 'Saving...' : 'Save & Print Now'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowPrintPreview(false)}
                  aria-label="Close print preview"
                  className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Close</span>
                </button>
              </div>
            </div>

            <div
              className="flex-1 overflow-auto p-4 sm:p-6 bg-slate-200/70"
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  setShowPrintPreview(false);
                }
              }}
            >
              <div
                style={{
                  width: `${sheetWidthMm}mm`,
                  minHeight: `${sheetHeightMm}mm`,
                  padding: `${paperSpec.marginMm}mm`,
                }}
                className="mx-auto max-w-full bg-white shadow-2xl border border-slate-300 box-border transition-all duration-150"
              >
                {renderAnnexureSheet(true)}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Compressed A4 Print Portal */}
      {createPortal(
        <div id="a4-payment-print-portal" className="hidden">
          {renderAnnexureSheet(true)}
        </div>,
        document.body
      )}
    </div>
  );
};
