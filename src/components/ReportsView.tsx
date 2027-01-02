import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  LayoutGrid,
  Printer,
  RotateCcw,
  Table2,
} from 'lucide-react';
import { useConfirm } from '../contexts/ConfirmContext';
import { useNudi } from '../contexts/NudiContext';
import { useLiveCalendar } from '../hooks/useLiveCalendar';
import { formatFriendlyError } from '../lib/firebase';
import {
  fetchDcBills,
  parseIncludedClaimIds,
} from '../services/dcBillService';
import {
  fetchIpBillBookPrints,
  IpBillBookPrintRecord,
  parseIpBillBookIdList,
} from '../services/ipBillBookPrintService';
import {
  DEFAULT_REPORT_SECTIONS,
  exportBillReportToExcel,
  OrientationOption,
  PaperSizeOption,
  ReportPrintSections,
} from '../services/reportExportService';
import {
  BILL_TYPE_OPTIONS,
  BillType,
  ClaimStatus,
  DcBillRecord,
  FINANCIAL_YEAR_BASE_START,
  FINANCIAL_YEAR_SPAN_YEARS,
  formatFinancialYearShort,
  formatIsoTimestampDdMmYyyy,
  formatRs,
  getClaimDisplayStatus,
  getFinancialYearDateRange,
  getFinancialYearOptions,
  IpBankAccount,
  isClaimSentForPayment,
  isGrievanceApprovedForVerifier,
  isoToDdMmYyyy,
  OFFICE_INFO,
  parseGrievanceFormJson,
  ReimbursementClaim,
  StaffPublic,
  STATUS_LABELS,
} from '../types/claims';
import { buildNormalizedLedger, fromPaise, toPaise } from '../utils/ledgerStore';
import { DuplexEdgeOption } from '../utils/printLayout';
import { buildYearEndReconciliation } from '../utils/yearEndSummary';
import { GrievanceCaseHistoryReportSection } from './GrievanceCaseHistoryReportSection';
import { MrIpBillBookReportSection } from './MrIpBillBookReportSection';
import { OfficeLetterhead } from './OfficeLetterhead';
const LazyPharmacistCaseWorkView = React.lazy(() =>
  import('./PharmacistCaseWorkView').then((m) => ({
    default: m.PharmacistCaseWorkView,
  }))
);
import {
  getRoutingLabel,
  ReceivedPersonsPrintModal,
} from './ReceivedPersonsPrintModal';
import { ReportSheetModal } from './ReportSheetModal';
import { SavedDcBillReportsSection } from './SavedDcBillReportsSection';
import { PendingBudgetReportSection } from './PendingBudgetReportSection';
import { MsSanctionReportSection } from './MsSanctionReportSection';
import { SpectaclesRegisterReportSection } from './SpectaclesRegisterReportSection';
import {
  buildMsSanctionRegister,
  formatIsoDdMmYyyy,
  parseMsSanction,
} from '../utils/msSanction';
import { buildPendingBudgetSummary } from '../utils/pendingBudgetSummary';
import {
  buildSpectaclesRegister,
  ClaimExtraLookup,
} from '../utils/spectaclesEligibility';

interface ReportsViewProps {
  claims: ReimbursementClaim[];
  bankMap: Record<string, IpBankAccount>;
  onSelectClaim: (claimId: string) => void;
  actor?: StaffPublic;
  onNewBill?: () => void;
  onDcBillMutated?: () => void;
  canViewDcBills?: boolean;
  refreshTick?: number;
  onOpenDcBill?: (dcBillId: string) => void;
}

function slashDateToIso(raw?: string): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((raw || '').trim());
  if (!m) return '';
  return `${m[3]}-${m[2]}-${m[1]}`;
}

function toShortFy(fy?: string): string {
  const clean = (fy || '').trim();
  return clean.replace(/^(\d{4})-\d{2}(\d{2})$/, '$1-$2');
}

type ReportMode = 'date_wise' | 'month_wise' | 'quarter_wise' | 'year_wise';
type QuarterKey = 'Q1' | 'Q2' | 'Q3' | 'Q4';
type ExtendedStatusFilter =
  | 'all'
  | ClaimStatus
  | 'objected'
  | 'forwarded_to_payment'
  | 'hospital_approval_pending'
  | 'hospital_objection';

type ReportSectionTab =
  | 'bill_receive'
  | 'received_list'
  | 'ip_bill_book'
  | 'ip_bill_book_printed'
  | 'dc_bills'
  | 'grievance'
  | 'objection'
  | 'spectacles'
  | 'ms_sanction'
  | 'pending_budget'
  | 'all';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const MONTH_SHORT_KN = [
  'ಜನ',
  'ಫೆಬ್ರ',
  'ಮಾರ್ಚ್',
  'ಏಪ್ರಿ',
  'ಮೇ',
  'ಜೂನ್',
  'ಜುಲೈ',
  'ಆಗಸ್ಟ್',
  'ಸೆಪ್ಟೆಂ',
  'ಅಕ್ಟೋ',
  'ನವೆಂ',
  'ಡಿಸೆಂ',
];

function addDaysIso(baseIso: string, deltaDays: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(baseIso);
  if (!m) return baseIso;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  d.setUTCDate(d.getUTCDate() + deltaDays);
  const y = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
  const da = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${mo}-${da}`;
}

function getMonthBoundsIso(year: number, monthIndex0: number): { start: string; end: string } {
  const startD = new Date(Date.UTC(year, monthIndex0, 1));
  const endD = new Date(Date.UTC(year, monthIndex0 + 1, 0));
  const fmt = (d: Date) =>
    `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  return { start: fmt(startD), end: fmt(endD) };
}

function getCurrentQuarterFromMonth(monthStr: string): QuarterKey {
  const mo = Number((monthStr || '').split('-')[1] || 4);
  if (mo >= 4 && mo <= 6) return 'Q1';
  if (mo >= 7 && mo <= 9) return 'Q2';
  if (mo >= 10 && mo <= 12) return 'Q3';
  return 'Q4';
}

function getQuarterDateRange(fyShort: string, quarter: QuarterKey): { start: string; end: string; labelEn: string; labelKn: string } | null {
  const m = /^(\d{4})-(\d{2,4})$/.exec((fyShort || '').trim());
  if (!m) return null;
  const startYear = Number(m[1]);
  const endYear = startYear + 1;
  switch (quarter) {
    case 'Q1':
      return {
        start: `${startYear}-04-01`,
        end: `${startYear}-06-30`,
        labelEn: `Q1 (Apr–Jun ${startYear})`,
        labelKn: `ತ್ರೈಮಾಸಿಕ 1 (ಏಪ್ರಿ–ಜೂನ್ ${startYear})`,
      };
    case 'Q2':
      return {
        start: `${startYear}-07-01`,
        end: `${startYear}-09-30`,
        labelEn: `Q2 (Jul–Sep ${startYear})`,
        labelKn: `ತ್ರೈಮಾಸಿಕ 2 (ಜುಲೈ–ಸೆಪ್ಟೆಂ ${startYear})`,
      };
    case 'Q3':
      return {
        start: `${startYear}-10-01`,
        end: `${startYear}-12-31`,
        labelEn: `Q3 (Oct–Dec ${startYear})`,
        labelKn: `ತ್ರೈಮಾಸಿಕ 3 (ಅಕ್ಟೋ–ಡಿಸೆಂ ${startYear})`,
      };
    case 'Q4':
      return {
        start: `${endYear}-01-01`,
        end: `${endYear}-03-31`,
        labelEn: `Q4 (Jan–Mar ${endYear})`,
        labelKn: `ತ್ರೈಮಾಸಿಕ 4 (ಜನ–ಮಾರ್ಚ್ ${endYear})`,
      };
  }
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  claims,
  bankMap,
  onSelectClaim,
  actor,
  onNewBill,
  onDcBillMutated,
  canViewDcBills = false,
  refreshTick = 0,
  onOpenDcBill,
}) => {
  const confirmAction = useConfirm();
  const { uiLang } = useNudi();
  const isKn = uiLang === 'kn';
  const isBoth = uiLang === 'both';
  const bi = (en: string, kn: string) => (isKn ? kn : isBoth ? `${en} · ${kn}` : en);
  const biStack = (en: string, kn: string, knClass = 'text-[10px] opacity-80 font-medium leading-tight') =>
    isKn ? (
      kn
    ) : isBoth ? (
      <span className="inline-flex flex-col leading-tight">
        <span>{en}</span>
        <span className={knClass}>{kn}</span>
      </span>
    ) : (
      en
    );

  const {
    todayIso,
    currentMonthStr,
    currentCalendarYear,
    currentFyShort: currentFy,
  } = useLiveCalendar();

  const [activeSection, setActiveSection] =
    useState<ReportSectionTab>('bill_receive');
  const [objectionViewMode, setObjectionViewMode] = useState<
    'active' | 'history'
  >('active');
  const [objectionSlabFilter, setObjectionSlabFilter] = useState<
    'all' | 'below_10000' | 'above_10000'
  >('all');
  const [reportMode, setReportMode] = useState<ReportMode>('date_wise');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedMonth, setSelectedMonth] = useState(currentMonthStr);
  const [selectedQuarter, setSelectedQuarter] = useState<QuarterKey>(() =>
    getCurrentQuarterFromMonth(currentMonthStr)
  );
  const [yearType, setYearType] = useState<'fy' | 'calendar'>('fy');
  const [selectedFy, setSelectedFy] = useState(currentFy);
  const [selectedCalendarYear, setSelectedCalendarYear] = useState(
    currentCalendarYear
  );

  // Auto-rollover selected defaults when the real month, financial year (31-03 -> 01-04), or calendar year ends
  const prevMonthRef = React.useRef(currentMonthStr);
  const prevFyRef = React.useRef(currentFy);
  const prevCalYearRef = React.useRef(currentCalendarYear);

  useEffect(() => {
    if (prevMonthRef.current !== currentMonthStr) {
      const oldMonth = prevMonthRef.current;
      prevMonthRef.current = currentMonthStr;
      setSelectedMonth((prev) => (prev === oldMonth ? currentMonthStr : prev));
    }
  }, [currentMonthStr]);

  useEffect(() => {
    if (prevFyRef.current !== currentFy) {
      const oldFy = prevFyRef.current;
      prevFyRef.current = currentFy;
      setSelectedFy((prev) => (prev === oldFy ? currentFy : prev));
    }
  }, [currentFy]);

  useEffect(() => {
    if (prevCalYearRef.current !== currentCalendarYear) {
      const oldYr = prevCalYearRef.current;
      prevCalYearRef.current = currentCalendarYear;
      setSelectedCalendarYear((prev) =>
        prev === oldYr ? currentCalendarYear : prev
      );
    }
  }, [currentCalendarYear]);
  const [statusFilter, setStatusFilter] = useState<ExtendedStatusFilter>('all');
  const [billTypeFilter, setBillTypeFilter] = useState<'all' | BillType>('all');
  const [slabFilter, setSlabFilter] = useState<'all' | 'above_10000' | 'below_10000'>('all');
  const [quickFilter, setQuickFilter] = useState<'all' | 'above_10k' | 'below_10k' | 'missing_utr' | 'test_zero'>('all');
  const [registerViewMode, setRegisterViewMode] = useState<'auto' | 'cards' | 'grid'>('auto');
  const [search, setSearch] = useState('');

  // Quick date presets for Date-wise mode
  const datePresets = useMemo(() => {
    const today = todayIso;
    const yesterday = addDaysIso(today, -1);
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today);
    const yr = Number(m?.[1] || currentCalendarYear);
    const mo0 = Number(m?.[2] || 1) - 1;
    const dObj = new Date(Date.UTC(yr, mo0, Number(m?.[3] || 1)));
    const dow = dObj.getUTCDay(); // 0 = Sun, 1 = Mon
    const daysSinceMon = dow === 0 ? 6 : dow - 1;
    const weekStart = addDaysIso(today, -daysSinceMon);
    const thisMonth = getMonthBoundsIso(yr, mo0);
    const lastMonth = getMonthBoundsIso(yr, mo0 - 1);
    return [
      { id: 'today', en: 'Today', kn: 'ಇಂದು', from: today, to: today },
      { id: 'yesterday', en: 'Yesterday', kn: 'ನಿನ್ನೆ', from: yesterday, to: yesterday },
      { id: 'this_week', en: 'This Week', kn: 'ಈ ವಾರ', from: weekStart, to: today },
      { id: 'this_month', en: 'This Month', kn: 'ಈ ತಿಂಗಳು', from: thisMonth.start, to: thisMonth.end },
      { id: 'last_month', en: 'Last Month', kn: 'ಕಳೆದ ತಿಂಗಳು', from: lastMonth.start, to: lastMonth.end },
    ];
  }, [todayIso, currentCalendarYear]);

  const hasActiveFilters = Boolean(
    dateFrom ||
      dateTo ||
      billTypeFilter !== 'all' ||
      statusFilter !== 'all' ||
      slabFilter !== 'all' ||
      quickFilter !== 'all' ||
      search.trim() ||
      reportMode !== 'date_wise' ||
      selectedMonth !== currentMonthStr ||
      selectedFy !== currentFy ||
      selectedCalendarYear !== currentCalendarYear
  );

  const handleResetFilters = () => {
    setReportMode('date_wise');
    setDateFrom('');
    setDateTo('');
    setSelectedMonth(currentMonthStr);
    setSelectedQuarter(getCurrentQuarterFromMonth(currentMonthStr));
    setYearType('fy');
    setSelectedFy(currentFy);
    setSelectedCalendarYear(currentCalendarYear);
    setBillTypeFilter('all');
    setStatusFilter('all');
    setSlabFilter('all');
    setQuickFilter('all');
    setSearch('');
  };

  // Default print / PDF layout (customised inside the Print Preview popup)
  const paperSize: PaperSizeOption = 'a4';
  const orientation: OrientationOption = 'landscape';
  const duplexEdge: DuplexEdgeOption = 'none';

  // Row selection & Print Sheet config
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const printSections: ReportPrintSections = DEFAULT_REPORT_SECTIONS;
  const [printModalConfig, setPrintModalConfig] = useState<{
    title: string;
    sections: ReportPrintSections;
    autoPrint: boolean;
  } | null>(null);

  const openPrintModal = (opts?: {
    title?: string;
    sections?: ReportPrintSections;
    autoPrint?: boolean;
  }) => {
    setPrintModalConfig({
      title: opts?.title || 'BILLS RECEIVED REPORT',
      sections: opts?.sections || printSections,
      autoPrint: Boolean(opts?.autoPrint),
    });
  };

  const [savedDcBills, setSavedDcBills] = useState<DcBillRecord[]>([]);
  const [dcBillsLoading, setDcBillsLoading] = useState(false);
  const [dcBillsError, setDcBillsError] = useState<string | null>(null);
  const [dcLocalTick, setDcLocalTick] = useState(0);
  const [ipBillBookPrints, setIpBillBookPrints] = useState<IpBillBookPrintRecord[]>([]);
  const [ipBillBookPrintsLoading, setIpBillBookPrintsLoading] = useState(false);
  const [ipBillBookPrintTick, setIpBillBookPrintTick] = useState(0);
  const [showAllDcBills, setShowAllDcBills] = useState(false);
  const [openedDcBill, setOpenedDcBill] = useState<DcBillRecord | null>(null);
  const [showReceivedListPrint, setShowReceivedListPrint] = useState(false);

  const requiredFyShorts = useMemo(() => {
    const set = new Set<string>();
    const addFyFromIso = (iso?: string) => {
      if (!iso || !/^\d{4}-\d{2}/.test(iso)) return;
      const y = parseInt(iso.slice(0, 4), 10);
      const m = parseInt(iso.slice(5, 7), 10);
      if (!Number.isFinite(y) || !Number.isFinite(m)) return;
      const startY = m >= 4 ? y : y - 1;
      set.add(`${startY}-${String((startY + 1) % 100).padStart(2, '0')}`);
    };

    const currShort = toShortFy(currentFy);
    if (currShort) set.add(currShort);

    if (reportMode === 'quarter_wise' || (reportMode === 'year_wise' && yearType === 'fy')) {
      const sel = toShortFy(selectedFy);
      if (sel) set.add(sel);
    } else if (reportMode === 'month_wise' && selectedMonth) {
      addFyFromIso(`${selectedMonth}-01`);
    } else if (reportMode === 'year_wise' && yearType === 'calendar' && selectedCalendarYear) {
      const y = parseInt(selectedCalendarYear, 10);
      if (Number.isFinite(y)) {
        set.add(`${y - 1}-${String(y % 100).padStart(2, '0')}`);
        set.add(`${y}-${String((y + 1) % 100).padStart(2, '0')}`);
      }
    } else if (reportMode === 'date_wise') {
      addFyFromIso(dateFrom);
      addFyFromIso(dateTo);
      if (dateFrom && dateTo && dateFrom <= dateTo) {
        const y1 = parseInt(dateFrom.slice(0, 4), 10);
        const y2 = parseInt(dateTo.slice(0, 4), 10);
        if (Number.isFinite(y1) && Number.isFinite(y2) && y2 - y1 <= 10) {
          for (let y = y1 - 1; y <= y2; y += 1) {
            set.add(`${y}-${String((y + 1) % 100).padStart(2, '0')}`);
          }
        }
      }
    }
    return Array.from(set).sort();
  }, [
    currentFy,
    reportMode,
    yearType,
    selectedFy,
    selectedMonth,
    selectedCalendarYear,
    dateFrom,
    dateTo,
  ]);

  const requiredFyShortsKey = requiredFyShorts.join(',');

  useEffect(() => {
    if (!canViewDcBills) {
      setSavedDcBills([]);
      setDcBillsError(null);
      return;
    }
    let cancelled = false;
    setDcBillsLoading(true);
    setDcBillsError(null);
    const fyShorts = requiredFyShortsKey ? requiredFyShortsKey.split(',') : undefined;
    fetchDcBills({
      fyShorts,
      forceRefresh: dcLocalTick > 0 || refreshTick > 0,
    })
      .then((list) => {
        if (!cancelled) setSavedDcBills(list);
      })
      .catch((err) => {
        if (!cancelled) {
          setSavedDcBills([]);
          setDcBillsError(
            formatFriendlyError(err, 'Unable to load saved DC Bills.')
          );
        }
      })
      .finally(() => {
        if (!cancelled) setDcBillsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [canViewDcBills, refreshTick, dcLocalTick, requiredFyShortsKey]);

  useEffect(() => {
    if (!canViewDcBills) {
      setIpBillBookPrints([]);
      return;
    }
    let cancelled = false;
    setIpBillBookPrintsLoading(true);
    const fyShorts = requiredFyShortsKey ? requiredFyShortsKey.split(',') : undefined;
    fetchIpBillBookPrints({
      fyShorts,
      forceRefresh: ipBillBookPrintTick > 0,
    })
      .then((list) => {
        if (!cancelled) setIpBillBookPrints(list);
      })
      .catch(() => {
        if (!cancelled) setIpBillBookPrints([]);
      })
      .finally(() => {
        if (!cancelled) setIpBillBookPrintsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [canViewDcBills, refreshTick, dcLocalTick, ipBillBookPrintTick, requiredFyShortsKey]);

  useEffect(() => {
    if (!openedDcBill) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenedDcBill(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [openedDcBill]);

  const handleOpenSavedDcBill = (bill: DcBillRecord) => {
    if (actor) {
      setOpenedDcBill(bill);
    } else if (onOpenDcBill) {
      onOpenDcBill(bill.id);
    }
  };

  const handleSettlementSaved = (billId: string, newJson: string) => {
    setSavedDcBills((prev) =>
      prev.map((b) =>
        b.id === billId ? { ...b, settlementDetailsJson: newJson } : b
      )
    );
    onDcBillMutated?.();
  };

  const claimById = useMemo(() => {
    const map = new Map<string, ReimbursementClaim>();
    for (const c of claims) map.set(c.id, c);
    return map;
  }, [claims]);

  const sentInDcBillIds = useMemo(() => {
    const ids = new Set<string>();
    for (const bill of savedDcBills) {
      const parsed = parseIncludedClaimIds(bill.includedClaimIdsJson);
      if (!parsed) continue;
      for (const id of parsed) ids.add(id);
    }
    return ids;
  }, [savedDcBills]);

  const filteredDcBills = useMemo(() => {
    if (showAllDcBills) return savedDcBills;
    const q = search.trim().toLowerCase();
    return savedDcBills.filter((b) => {
      const isoDate = slashDateToIso(b.billDate);
      if (reportMode === 'date_wise') {
        if (dateFrom && (!isoDate || isoDate < dateFrom)) return false;
        if (dateTo && (!isoDate || isoDate > dateTo)) return false;
      } else if (reportMode === 'month_wise') {
        if (selectedMonth && (!isoDate || !isoDate.startsWith(selectedMonth))) {
          return false;
        }
      } else if (reportMode === 'quarter_wise') {
        const qRange = getQuarterDateRange(selectedFy, selectedQuarter);
        if (qRange && (!isoDate || isoDate < qRange.start || isoDate > qRange.end)) {
          return false;
        }
      } else if (reportMode === 'year_wise') {
        if (yearType === 'fy') {
          if (selectedFy) {
            const targetShort = toShortFy(selectedFy);
            if (toShortFy(b.financialYearShort) !== targetShort) return false;
          }
        } else if (
          selectedCalendarYear &&
          (!isoDate || !isoDate.startsWith(selectedCalendarYear))
        ) {
          return false;
        }
      }

      if (q) {
        const includedIds = parseIncludedClaimIds(b.includedClaimIdsJson) || [];
        const claimHay = includedIds
          .map((id) => {
            const c = claimById.get(id);
            return c
              ? `${c.serialNumber} ${c.insuredFullName} ${c.insuredNumber}`
              : '';
          })
          .join(' ');
        const hay = [
          b.dcBillNumber,
          b.billDate,
          b.financialYearShort,
          claimHay,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    savedDcBills,
    showAllDcBills,
    reportMode,
    dateFrom,
    dateTo,
    selectedMonth,
    selectedQuarter,
    yearType,
    selectedFy,
    selectedCalendarYear,
    search,
    claimById,
  ]);

  const availableFys = useMemo(() => {
    return getFinancialYearOptions([
      currentFy,
      ...claims.map((c) => c.financialYear),
      ...savedDcBills.map((b) => b.financialYearShort),
    ]);
  }, [claims, savedDcBills, currentFy]);

  const availableYears = useMemo(() => {
    const set = new Set<string>([currentCalendarYear]);
    for (let i = 0; i < FINANCIAL_YEAR_SPAN_YEARS; i += 1) {
      set.add(String(FINANCIAL_YEAR_BASE_START + i));
    }
    claims.forEach((c) => {
      if (c.receivedDateIso && c.receivedDateIso.length >= 4) {
        set.add(c.receivedDateIso.slice(0, 4));
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [claims, currentCalendarYear]);

  const periodMatchedClaims = useMemo(() => {
    const q = search.trim().toLowerCase();
    return claims.filter((c) => {
      if (statusFilter === 'objected') {
        if (!c.isObjected) return false;
      } else if (statusFilter === 'hospital_approval_pending') {
        if (c.billType !== 'Grievance Cell Bill' || c.status !== 'received' || c.isObjected) {
          return false;
        }
        const gData = parseGrievanceFormJson(c.grievanceFormJson);
        if (isGrievanceApprovedForVerifier(gData) || gData?.hospitalApprovalStatus === 'objection') {
          return false;
        }
      } else if (statusFilter === 'hospital_objection') {
        if (c.billType !== 'Grievance Cell Bill' || c.status !== 'received' || c.isObjected) {
          return false;
        }
        const gData = parseGrievanceFormJson(c.grievanceFormJson);
        if (gData?.hospitalApprovalStatus !== 'objection') return false;
      } else if (statusFilter === 'forwarded_to_payment') {
        if (
          c.isObjected ||
          c.status === 'settled' ||
          c.status === 'rejected' ||
          !(Boolean(c.forwardedToPayment) || sentInDcBillIds.has(c.id))
        ) {
          return false;
        }
      } else if (statusFilter !== 'all' && c.status !== statusFilter) {
        return false;
      }

      if (reportMode === 'date_wise') {
        if (dateFrom && c.receivedDateIso < dateFrom) return false;
        if (dateTo && c.receivedDateIso > dateTo) return false;
      } else if (reportMode === 'month_wise') {
        if (selectedMonth && !c.receivedDateIso.startsWith(selectedMonth)) {
          return false;
        }
      } else if (reportMode === 'quarter_wise') {
        const qRange = getQuarterDateRange(selectedFy, selectedQuarter);
        if (qRange && (!c.receivedDateIso || c.receivedDateIso < qRange.start || c.receivedDateIso > qRange.end)) {
          return false;
        }
      } else if (reportMode === 'year_wise') {
        if (yearType === 'fy') {
          if (
            selectedFy &&
            formatFinancialYearShort(c.financialYear) !==
              formatFinancialYearShort(selectedFy)
          ) {
            return false;
          }
        } else {
          if (
            selectedCalendarYear &&
            !c.receivedDateIso.startsWith(selectedCalendarYear)
          ) {
            return false;
          }
        }
      }

      if (q) {
        const linked = bankMap[c.ipKey];
        const hay = [
          c.serialNumber,
          c.receivedDate,
          c.insuredFullName,
          c.patientRelation || 'Self',
          c.insuredNumber,
          c.mobileNumber,
          c.billType || 'Medicine',
          linked?.accountNumber || c.accountNumber,
          linked?.bankName || c.bankName,
          linked?.branchName || c.branchName,
          linked?.micrCode || c.micrCode || '',
          linked?.ifscCode || c.ifscCode,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    claims,
    bankMap,
    statusFilter,
    reportMode,
    dateFrom,
    dateTo,
    selectedMonth,
    selectedQuarter,
    yearType,
    selectedFy,
    selectedCalendarYear,
    search,
    sentInDcBillIds,
  ]);

  const ledger = useMemo(
    () => buildNormalizedLedger(claims, bankMap, savedDcBills, []),
    [claims, bankMap, savedDcBills]
  );

  const quickFilterCounts = useMemo(() => {
    let above10k = 0;
    let below10k = 0;
    let missingUtr = 0;
    let testZero = 0;
    for (const c of periodMatchedClaims) {
      const entry = ledger.entryByClaimId.get(c.id);
      if ((c.claimedAmount || 0) > 10000) above10k += 1;
      else below10k += 1;
      if (entry?.hasMissingUtr) missingUtr += 1;
      if (entry?.isTestOrZero) testZero += 1;
    }
    return {
      all: periodMatchedClaims.length,
      above10k,
      below10k,
      missingUtr,
      testZero,
    };
  }, [periodMatchedClaims, ledger]);

  const filtered = useMemo(() => {
    return periodMatchedClaims.filter((c) => {
      if (
        billTypeFilter !== 'all' &&
        (c.billType || 'Medicine') !== billTypeFilter
      ) {
        return false;
      }
      if (slabFilter === 'above_10000' && (c.claimedAmount || 0) <= 10000) {
        return false;
      }
      if (slabFilter === 'below_10000' && (c.claimedAmount || 0) > 10000) {
        return false;
      }
      if (quickFilter === 'above_10k' && (c.claimedAmount || 0) <= 10000) {
        return false;
      }
      if (quickFilter === 'below_10k' && (c.claimedAmount || 0) > 10000) {
        return false;
      }
      const entry = ledger.entryByClaimId.get(c.id);
      if (quickFilter === 'missing_utr' && !entry?.hasMissingUtr) {
        return false;
      }
      if (quickFilter === 'test_zero' && !entry?.isTestOrZero) {
        return false;
      }
      return true;
    });
  }, [periodMatchedClaims, billTypeFilter, slabFilter, quickFilter, ledger]);

  const amountSlabSummary = useMemo(() => {
    const above = { count: 0, claimed: 0, approved: 0, disallowed: 0 };
    const below = { count: 0, claimed: 0, approved: 0, disallowed: 0 };

    for (const c of periodMatchedClaims) {
      if (
        billTypeFilter !== 'all' &&
        (c.billType || 'Medicine') !== billTypeFilter
      ) {
        continue;
      }
      const target = (c.claimedAmount || 0) > 10000 ? above : below;
      target.count += 1;
      target.claimed += c.claimedAmount || 0;
      target.approved += c.approvedAmount || 0;
      target.disallowed += c.disallowedAmount || 0;
    }

    return [
      {
        id: 'above_10000' as const,
        label: 'Above Rs. 10,000 (> Rs. 10,000.00)',
        ...above,
      },
      {
        id: 'below_10000' as const,
        label: 'Below Rs. 10,000 (Rs. 10,000.00 & Below)',
        ...below,
      },
    ];
  }, [periodMatchedClaims, billTypeFilter]);

  const billTypeSummary = useMemo(() => {
    const map: Record<
      BillType,
      { count: number; claimed: number; approved: number; disallowed: number }
    > = {
      Medicine: { count: 0, claimed: 0, approved: 0, disallowed: 0 },
      Lab: { count: 0, claimed: 0, approved: 0, disallowed: 0 },
      Spectacles: { count: 0, claimed: 0, approved: 0, disallowed: 0 },
      'Super Speciality Bill': {
        count: 0,
        claimed: 0,
        approved: 0,
        disallowed: 0,
      },
      'Grievance Cell Bill': {
        count: 0,
        claimed: 0,
        approved: 0,
        disallowed: 0,
      },
    };
    for (const c of periodMatchedClaims) {
      const bt: BillType = (
        BILL_TYPE_OPTIONS as readonly string[]
      ).includes(c.billType || '')
        ? (c.billType as BillType)
        : 'Medicine';
      map[bt].count += 1;
      map[bt].claimed += c.claimedAmount || 0;
      map[bt].approved += c.approvedAmount || 0;
      map[bt].disallowed += c.disallowedAmount || 0;
    }
    return BILL_TYPE_OPTIONS.map((bt) => ({
      billType: bt,
      ...map[bt],
    }));
  }, [periodMatchedClaims]);

  // Year-End Settlement Reconciliation & 12-Month Breakdown (exact integer-paise math)
  const yearEndSummary = useMemo(() => {
    if (reportMode !== 'year_wise') return null;
    const monthKeys: Array<{ key: string; labelEn: string; labelKn: string }> = [];
    let periodStartIso = '';
    let periodEndIso = '';
    let yearLabel = '';

    if (yearType === 'fy') {
      const m = /^(\d{4})-(\d{2,4})$/.exec((selectedFy || '').trim());
      const startYear = Number(m?.[1] || currentCalendarYear);
      const endYear = startYear + 1;
      periodStartIso = `${startYear}-04-01`;
      periodEndIso = `${endYear}-03-31`;
      yearLabel = `FY ${selectedFy || `${startYear}-${String(endYear).slice(-2)}`}`;
      for (let i = 3; i < 12; i += 1) {
        monthKeys.push({
          key: `${startYear}-${String(i + 1).padStart(2, '0')}`,
          labelEn: `${MONTH_NAMES[i].slice(0, 3)} ${startYear}`,
          labelKn: `${MONTH_SHORT_KN[i]} ${startYear}`,
        });
      }
      for (let i = 0; i < 3; i += 1) {
        monthKeys.push({
          key: `${endYear}-${String(i + 1).padStart(2, '0')}`,
          labelEn: `${MONTH_NAMES[i].slice(0, 3)} ${endYear}`,
          labelKn: `${MONTH_SHORT_KN[i]} ${endYear}`,
        });
      }
    } else {
      const yr = selectedCalendarYear || currentCalendarYear;
      periodStartIso = `${yr}-01-01`;
      periodEndIso = `${yr}-12-31`;
      yearLabel = `Calendar Year ${yr}`;
      for (let i = 0; i < 12; i += 1) {
        monthKeys.push({
          key: `${yr}-${String(i + 1).padStart(2, '0')}`,
          labelEn: `${MONTH_NAMES[i].slice(0, 3)} ${yr}`,
          labelKn: `${MONTH_SHORT_KN[i]} ${yr}`,
        });
      }
    }

    return buildYearEndReconciliation({
      allClaims: claims,
      yearClaims: filtered,
      ledger,
      sentInDcBillIds,
      yearLabel,
      periodStartIso,
      periodEndIso,
      monthKeys,
    });
  }, [
    reportMode,
    yearType,
    selectedFy,
    selectedCalendarYear,
    currentCalendarYear,
    claims,
    filtered,
    ledger,
    sentInDcBillIds,
  ]);

  const periodLabel = useMemo(() => {
    let base = '';
    if (reportMode === 'date_wise') {
      if (dateFrom && dateTo) {
        base = `Date-wise (${isoToDdMmYyyy(dateFrom)} to ${isoToDdMmYyyy(dateTo)})`;
      } else if (dateFrom) {
        base = `Date-wise (From ${isoToDdMmYyyy(dateFrom)})`;
      } else if (dateTo) {
        base = `Date-wise (Up to ${isoToDdMmYyyy(dateTo)})`;
      } else {
        base = 'Date-wise (All Dates)';
      }
    } else if (reportMode === 'month_wise') {
      const [y, m] = selectedMonth.split('-');
      const mIdx = parseInt(m || '1', 10) - 1;
      base = `Month-wise (${MONTH_NAMES[mIdx] || m} ${y})`;
    } else if (reportMode === 'quarter_wise') {
      const qr = getQuarterDateRange(selectedFy, selectedQuarter);
      base = `Quarter-wise (${qr ? qr.labelEn : selectedQuarter} · FY ${selectedFy})`;
    } else if (yearType === 'fy') {
      base = `Year-wise (Financial Year ${selectedFy})`;
    } else {
      base = `Year-wise (Calendar Year ${selectedCalendarYear})`;
    }
    const slabSuffix =
      slabFilter === 'above_10000'
        ? ' · Above Rs. 10,000'
        : slabFilter === 'below_10000'
          ? ' · Below Rs. 10,000'
          : '';
    const withType = billTypeFilter === 'all' ? base : `${base} · ${billTypeFilter}`;
    return `${withType}${slabSuffix}`;
  }, [
    reportMode,
    dateFrom,
    dateTo,
    selectedMonth,
    selectedQuarter,
    yearType,
    selectedFy,
    selectedCalendarYear,
    billTypeFilter,
    slabFilter,
  ]);

  const selectedFilteredClaims = useMemo(() => {
    if (selectedIds.size === 0) return [];
    return filtered.filter((c) => selectedIds.has(c.id));
  }, [filtered, selectedIds]);

  const activeReportClaims = useMemo(
    () => (selectedFilteredClaims.length > 0 ? selectedFilteredClaims : filtered),
    [selectedFilteredClaims, filtered]
  );

  const selectionLabel =
    selectedFilteredClaims.length > 0
      ? `${selectedFilteredClaims.length} Selected Bill${
          selectedFilteredClaims.length === 1 ? '' : 's'
        }`
      : `All ${filtered.length} Filtered Bill${filtered.length === 1 ? '' : 's'}`;

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((c) => selectedIds.has(c.id));

  const toggleRowSelection = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleSelectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        filtered.forEach((c) => next.delete(c.id));
      } else {
        filtered.forEach((c) => next.add(c.id));
      }
      return next;
    });
  };

  const clearSelection = () => setSelectedIds(new Set());

  const totals = useMemo(() => {
    let claimedPaise = 0;
    let approvedPaise = 0;
    let disallowedPaise = 0;
    let certifiedCount = 0;
    for (const c of activeReportClaims) {
      claimedPaise += toPaise(c.claimedAmount);
      approvedPaise += toPaise(c.approvedAmount);
      disallowedPaise += toPaise(c.disallowedAmount);
      if (c.isCertified || isClaimSentForPayment(c, sentInDcBillIds)) {
        certifiedCount += 1;
      }
    }
    return {
      claimed: fromPaise(claimedPaise),
      approved: fromPaise(approvedPaise),
      disallowed: fromPaise(disallowedPaise),
      certifiedCount,
    };
  }, [activeReportClaims, sentInDcBillIds]);

  const handleDownloadExcel = async () => {
    const ok = await confirmAction({
      tone: 'export',
      title: 'Export Excel Report?',
      message:
        'Please confirm exporting the selected MIS REPORT records as an Excel (.xlsx) file.',
      details: [
        { label: 'Records', value: String(activeReportClaims.length) },
        { label: 'Period', value: periodLabel },
        {
          label: 'Total Claimed',
          value: `Rs. ${formatRs(totals.claimed)}`,
        },
      ],
      confirmLabel: 'Export Excel',
    });
    if (!ok) return;
    await exportBillReportToExcel(activeReportClaims, bankMap, {
      periodLabel: `${periodLabel} (${selectionLabel})`,
      paperSize,
      orientation,
      yearEndSummary,
    });
  };

  const grievanceCount = useMemo(
    () =>
      periodMatchedClaims.filter(
        (c) =>
          c.billType === 'Grievance Cell Bill' ||
          Boolean((c.grievanceFormJson || '').trim())
      ).length,
    [periodMatchedClaims]
  );

  const printedIpBillBookDcIds = useMemo(() => {
    const ids = new Set<string>();
    for (const rec of ipBillBookPrints) {
      for (const id of parseIpBillBookIdList(rec.includedDcBillIdsJson)) {
        ids.add(id);
      }
    }
    return ids;
  }, [ipBillBookPrints]);

  const pendingIpBillBookCount = useMemo(() => {
    const source = showAllDcBills ? savedDcBills : filteredDcBills;
    return source.filter((b) => !printedIpBillBookDcIds.has(b.id)).length;
  }, [showAllDcBills, savedDcBills, filteredDcBills, printedIpBillBookDcIds]);

  const showBillReceive =
    activeSection === 'bill_receive' || activeSection === 'all';
  const showReceivedList =
    activeSection === 'received_list' || activeSection === 'all';
  const showIpBillBook =
    canViewDcBills &&
    (activeSection === 'ip_bill_book' || activeSection === 'all');
  const showIpBillBookPrinted =
    canViewDcBills &&
    (activeSection === 'ip_bill_book_printed' || activeSection === 'all');
  const showDcBills =
    canViewDcBills &&
    (activeSection === 'dc_bills' || activeSection === 'all');
  const activeObjectionClaims = useMemo(
    () => periodMatchedClaims.filter((c) => Boolean(c.isObjected)),
    [periodMatchedClaims]
  );

  const historyObjectionClaims = useMemo(
    () =>
      periodMatchedClaims.filter(
        (c) => Boolean(c.isObjected) || Boolean(c.objectionRaisedAtIso)
      ),
    [periodMatchedClaims]
  );

  const visibleObjectionClaims = useMemo(() => {
    const base =
      objectionViewMode === 'history'
        ? historyObjectionClaims
        : activeObjectionClaims;
    if (objectionSlabFilter === 'all') return base;
    return base.filter((c) => {
      const above =
        (Number(c.claimedAmount) || 0) > 10000 ||
        (Number(c.approvedAmount) || 0) > 10000;
      return objectionSlabFilter === 'above_10000' ? above : !above;
    });
  }, [
    objectionViewMode,
    historyObjectionClaims,
    activeObjectionClaims,
    objectionSlabFilter,
  ]);

  const showGrievance =
    activeSection === 'grievance' || activeSection === 'all';
  const showObjection =
    activeSection === 'objection' || activeSection === 'all';
  const showSpectacles =
    activeSection === 'spectacles' || activeSection === 'all';
  const showMsSanction =
    activeSection === 'ms_sanction' || activeSection === 'all';
  const showPendingBudget =
    activeSection === 'pending_budget' || activeSection === 'all';

  const msSanctionSummary = useMemo(
    () => buildMsSanctionRegister(claims),
    [claims]
  );

  const pendingBudgetAll = useMemo(
    () =>
      buildPendingBudgetSummary({
        claims,
        ledger,
        sentInDcBillIds,
      }),
    [claims, ledger, sentInDcBillIds]
  );

  const spectaclesExtraLookup = useMemo(() => {
    const map = new Map<string, ClaimExtraLookup>();
    ledger.entryByClaimId.forEach((entry, claimId) => {
      const rawDate = (entry.dcBillDate || '').trim();
      let billDateIso = '';
      if (/^\d{2}\/\d{2}\/\d{4}$/.test(rawDate)) {
        const [d, m, y] = rawDate.split('/');
        billDateIso = `${y}-${m}-${d}`;
      } else if (/^\d{2}-\d{2}-\d{4}$/.test(rawDate)) {
        const [d, m, y] = rawDate.split('-');
        billDateIso = `${y}-${m}-${d}`;
      } else if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
        billDateIso = rawDate;
      }
      map.set(claimId, {
        utrNumber: entry.utrNumber,
        billDateIso,
        sanctionedAmount: entry.approvedAmount,
      });
    });
    return map;
  }, [ledger.entryByClaimId]);

  const spectaclesSummary = useMemo(
    () => buildSpectaclesRegister(claims, undefined, spectaclesExtraLookup),
    [claims, spectaclesExtraLookup]
  );

  return (
    <div className="max-w-7xl mx-auto space-y-3.5 sm:space-y-4">
      <div className="no-print">
        <OfficeLetterhead />
      </div>

      {/* Print-only Header (for Bill Receive / Received List tabs only) */}
      {(activeSection === 'bill_receive' || activeSection === 'received_list') && (
      <div className="hidden print:flex items-center justify-between pb-4 mb-4 border-b-2 border-slate-900">
        <div className="flex items-center gap-3">
          <img
            src={OFFICE_INFO.logoPath}
            alt="ESIS Logo"
            className="w-12 h-12 object-contain"
          />
          <div>
            <p className="text-xs font-semibold text-slate-700">
              {OFFICE_INFO.government}
            </p>
            <p className="text-sm font-bold text-slate-900 uppercase">
              {OFFICE_INFO.title}
            </p>
            <p className="text-xs font-semibold text-slate-800 uppercase">
              {OFFICE_INFO.dispensary}
            </p>
            <p className="text-[11px] text-slate-600 uppercase">
              {OFFICE_INFO.address}
            </p>
          </div>
        </div>
        <div className="text-right text-xs">
          <p className="font-bold text-slate-900">BILL RECEIVE Report</p>
          <p className="text-slate-600">{periodLabel}</p>
        </div>
      </div>
      )}

      {/* Separate Report Section Tabs */}
      <div className="no-print space-y-1">
        <nav
          aria-label="Report Sections"
          className="bg-white border border-slate-200 rounded-xl p-1 flex items-center gap-1 overflow-x-auto scroll-smooth lg:flex-wrap"
        >
          <button
            type="button"
            onClick={() => setActiveSection('bill_receive')}
            title="Summary, Year-End Report, Charts & Full Register"
            className={`px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              activeSection === 'bill_receive'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <span>MIS REPORT</span>
            <span
              className={`px-1.5 py-0.5 text-[11px] font-mono rounded ${
                activeSection === 'bill_receive'
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-200 text-slate-700'
              }`}
            >
              {filtered.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('received_list')}
            title="Person-wise Received List, Routing & Bank Print Preview"
            className={`px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              activeSection === 'received_list'
                ? 'bg-teal-700 text-white shadow-sm'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <span>Received List</span>
            <span
              className={`px-1.5 py-0.5 text-[11px] font-mono rounded ${
                activeSection === 'received_list'
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-200 text-slate-700'
              }`}
            >
              {filtered.length}
            </span>
          </button>

        {canViewDcBills && (
          <button
            type="button"
            onClick={() => setActiveSection('ip_bill_book')}
            title="MR Insured person (IP) bill book"
            className={`px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              activeSection === 'ip_bill_book'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <span>IP Bill Book</span>
            <span
              className={`px-1.5 py-0.5 text-[11px] font-mono rounded ${
                activeSection === 'ip_bill_book'
                  ? 'bg-white/20 text-white'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {pendingIpBillBookCount}
            </span>
          </button>
        )}

        {canViewDcBills && (
          <button
            type="button"
            onClick={() => setActiveSection('ip_bill_book_printed')}
            title="MR Insured person (IP) bill book printed"
            className={`px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              activeSection === 'ip_bill_book_printed'
                ? 'bg-teal-700 text-white shadow-sm'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <span>Printed Book</span>
            <span
              className={`px-1.5 py-0.5 text-[11px] font-mono rounded ${
                activeSection === 'ip_bill_book_printed'
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-200 text-slate-700'
              }`}
            >
              {ipBillBookPrints.length}
            </span>
          </button>
        )}

        {canViewDcBills && (
          <button
            type="button"
            onClick={() => setActiveSection('dc_bills')}
            title="Saved DC Bill Reports"
            className={`px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              activeSection === 'dc_bills'
                ? 'bg-teal-700 text-white shadow-sm'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <span>DC Bills</span>
            <span
              className={`px-1.5 py-0.5 text-[11px] font-mono rounded ${
                activeSection === 'dc_bills'
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-200 text-slate-700'
              }`}
            >
              {filteredDcBills.length}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setActiveSection('grievance')}
          title="Grievance Case History"
          className={`px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5 ${
            activeSection === 'grievance'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <span>Grievance</span>
          <span
            className={`px-1.5 py-0.5 text-[11px] font-mono rounded ${
              activeSection === 'grievance'
                ? 'bg-white/20 text-white'
                : 'bg-slate-200 text-slate-700'
            }`}
          >
            {grievanceCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('objection')}
          title="Objection Bills"
          className={`px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5 ${
            activeSection === 'objection'
              ? 'bg-rose-700 text-white shadow-sm'
              : 'text-rose-800 hover:bg-rose-50'
          }`}
        >
          <span>Objections</span>
          <span
            className={`px-1.5 py-0.5 text-[11px] font-mono rounded ${
              activeSection === 'objection'
                ? 'bg-white/20 text-white'
                : 'bg-rose-100 text-rose-800'
            }`}
          >
            {activeObjectionClaims.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('spectacles')}
          title="Spectacles 5-Year Register & Eligibility Checker"
          className={`px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5 ${
            activeSection === 'spectacles'
              ? 'bg-sky-700 text-white shadow-sm'
              : 'text-sky-900 hover:bg-sky-50'
          }`}
        >
          <span>Spectacles (5-Yr)</span>
          <span
            className={`px-1.5 py-0.5 text-[11px] font-mono rounded ${
              activeSection === 'spectacles'
                ? 'bg-white/20 text-white'
                : spectaclesSummary.repeatFlagCount > 0
                  ? 'bg-rose-100 text-rose-800'
                  : 'bg-sky-100 text-sky-900'
            }`}
          >
            {spectaclesSummary.totalClaims}
            {spectaclesSummary.repeatFlagCount > 0
              ? ` · ${spectaclesSummary.repeatFlagCount}!`
              : ''}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('ms_sanction')}
          title="Above Rs. 10,000 — MS, ESI Hospital, Mysore Sanction Tracker"
          className={`px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5 ${
            activeSection === 'ms_sanction'
              ? 'bg-amber-700 text-white shadow-sm'
              : 'text-amber-900 hover:bg-amber-50'
          }`}
        >
          <span>MS Sanction (&gt;10k)</span>
          <span
            className={`px-1.5 py-0.5 text-[11px] font-mono rounded ${
              activeSection === 'ms_sanction'
                ? 'bg-white/20 text-white'
                : msSanctionSummary.notSentCount + msSanctionSummary.pendingCount > 0
                  ? 'bg-amber-100 text-amber-900'
                  : 'bg-emerald-100 text-emerald-900'
            }`}
          >
            {msSanctionSummary.notSentCount + msSanctionSummary.pendingCount > 0
              ? msSanctionSummary.notSentCount + msSanctionSummary.pendingCount
              : msSanctionSummary.totalCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('pending_budget')}
          title="Pending Bills & Budget Required"
          className={`px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5 ${
            activeSection === 'pending_budget'
              ? 'bg-emerald-700 text-white shadow-sm'
              : 'text-emerald-900 hover:bg-emerald-50'
          }`}
        >
          <span>Pending &amp; Budget</span>
          <span
            className={`px-1.5 py-0.5 text-[11px] font-mono rounded ${
              activeSection === 'pending_budget'
                ? 'bg-white/20 text-white'
                : 'bg-emerald-100 text-emerald-900'
            }`}
          >
            {pendingBudgetAll.totalPendingCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('all')}
          title="All Sections"
          className={`px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            activeSection === 'all'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          All
        </button>
        </nav>
        <p className="lg:hidden text-[10.5px] text-slate-500 px-1">
          Swipe tabs sideways to view all 11 report sections →
        </p>
      </div>

      {/* Report Actions Header */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
        <div className="min-w-0">
          <h1 className="text-base sm:text-lg font-bold text-slate-900 leading-snug">
            {activeSection === 'received_list'
              ? 'Received Persons & Bills List'
              : activeSection === 'ip_bill_book'
                ? 'MR Insured person (IP) bill book (Pending Print Copy)'
                : activeSection === 'ip_bill_book_printed'
                  ? 'MR Insured person (IP) bill book printed'
                  : activeSection === 'dc_bills'
                    ? 'Saved DC Bill Reports (Full Tracking, Sanctioned Date & Bank UTR)'
                    : activeSection === 'grievance'
                      ? 'Grievance Cell Committee Form — 03. Case History'
                      : activeSection === 'objection'
                        ? 'Objection Bills Report (Returned to BILL RECEIVE)'
                        : activeSection === 'spectacles'
                          ? 'Spectacles 5-Year Eligibility Register'
                          : activeSection === 'ms_sanction'
                            ? 'MS Sanction Register (> Rs. 10,000) — ESI Hospital, Mysore'
                            : activeSection === 'pending_budget'
                              ? 'Pending Bills & Budget Required'
                              : activeSection === 'all'
                                ? bi('All Office Reports', 'ಎಲ್ಲಾ ಕಚೇರಿ ವರದಿಗಳು')
                                : bi('MIS REPORT', 'MIS ವರದಿ')}
          </h1>
          <p className="text-[11px] text-slate-500">
            {activeSection === 'received_list'
              ? 'Received persons and bills with routing, bank details, and Print preview.'
              : activeSection === 'ip_bill_book'
                ? 'Kannada-header financial-year register of pending (unprinted) DC Bills.'
                : activeSection === 'ip_bill_book_printed'
                  ? 'Archive of printed MR Insured person (IP) bill book copies.'
                  : activeSection === 'dc_bills'
                    ? 'Track DC Bills, Above Rs. 10,000 claims, Sanctioned Date & Bank UTR.'
                    : activeSection === 'grievance'
                      ? 'Auto-fetched read-only 03. Case History report.'
                      : activeSection === 'objection'
                        ? 'Bills returned by VERIFIER with objection reasons.'
                        : activeSection === 'spectacles'
                          ? 'Once every 5 years per IP & family member — check eligibility, repeat flags, Print & Excel.'
                          : activeSection === 'ms_sanction'
                            ? 'Sent to MS Date, Return / Approved Date, MS Objection Date, Approved ₹ & Payment Gate for bills > Rs. 10,000.'
                            : activeSection === 'pending_budget'
                              ? 'Exact live count of pending bills and rupee budget required by stage, slab, bill type & financial year.'
                              : bi(
                                  'Filter Date-wise, Month-wise, Quarter-wise, or Year-wise and export with full IP bank columns.',
                                  'ದಿನಾಂಕ, ತಿಂಗಳು, ತ್ರೈಮಾಸಿಕ ಅಥವಾ ವರ್ಷದ ಪ್ರಕಾರ ಫಿಲ್ಟರ್ ಮಾಡಿ PDF / Excel ಪಡೆಯಿರಿ.'
                                )}
          </p>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pb-0.5 sm:pb-0 sm:flex-wrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {showBillReceive && (
            <>
              <button
                type="button"
                onClick={() =>
                  openPrintModal({
                    title: 'BILLS RECEIVED REPORT',
                    sections: printSections,
                    autoPrint: false,
                  })
                }
                className="px-3 py-1.5 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 flex items-center gap-1.5 whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>
                  Full Report PDF (
                  {selectedFilteredClaims.length > 0
                    ? `${selectedFilteredClaims.length} Sel.`
                    : `All ${filtered.length}`}
                  )
                </span>
              </button>

              <button
                type="button"
                onClick={handleDownloadExcel}
                className="px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Export Excel</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Mode Tabs & Filter Controls */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-2.5 sm:p-3.5 space-y-2.5 sm:space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="w-full sm:w-auto overflow-x-auto flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {(
              [
                ['date_wise', 'Date-wise', 'ದಿನಾಂಕವಾರು'],
                ['month_wise', 'Month-wise', 'ತಿಂಗಳವಾರು'],
                ['quarter_wise', 'Quarter-wise', 'ತ್ರೈಮಾಸಿಕ'],
                ['year_wise', 'Year-wise', 'ವರ್ಷವಾರು'],
              ] as const
            ).map(([mode, en, kn]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setReportMode(mode)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 text-left ${
                  reportMode === mode
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {biStack(en, kn, 'text-[9.5px] opacity-75 font-medium leading-tight')}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 ml-auto">
            <span className="text-[11px] font-medium text-teal-800">
              {bi('Active Period:', 'ಆಯ್ದ ಅವಧಿ:')} {periodLabel}
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-md inline-flex items-center gap-1 whitespace-nowrap transition-colors"
              >
                <RotateCcw className="w-3 h-3 shrink-0" />
                <span>{bi('Reset', 'ಮರುಹೊಂದಿಸಿ')}</span>
              </button>
            )}
          </div>
        </div>

        {/* One-tap quick date presets when Date-wise is active */}
        {reportMode === 'date_wise' && (
          <div className="flex items-center gap-1.5 overflow-x-auto sm:flex-wrap pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {datePresets.map((p) => {
              const active = dateFrom === p.from && dateTo === p.to;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setDateFrom(p.from);
                    setDateTo(p.to);
                  }}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-teal-700 text-white border-teal-700'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {bi(p.en, p.kn)}
                </button>
              );
            })}
            {(() => {
              const threeMoFrom = addDaysIso(todayIso, -90);
              const sixMoFrom = addDaysIso(todayIso, -180);
              const is3mActive =
                dateFrom === threeMoFrom &&
                dateTo === todayIso &&
                slabFilter === 'below_10000';
              const is6mActive =
                dateFrom === sixMoFrom &&
                dateTo === todayIso &&
                slabFilter === 'above_10000';
              return (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setDateFrom(threeMoFrom);
                      setDateTo(todayIso);
                      setSlabFilter('below_10000');
                    }}
                    title="Filter bills ≤ Rs. 10,000 over the last 3 months"
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                      is3mActive
                        ? 'bg-teal-700 text-white border-teal-700'
                        : 'bg-teal-50 text-teal-900 border-teal-200 hover:bg-teal-100'
                    }`}
                  >
                    {bi('≤ ₹10,000 · 3 Months', '≤ ₹10,000 · 3 ತಿಂಗಳು')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDateFrom(sixMoFrom);
                      setDateTo(todayIso);
                      setSlabFilter('above_10000');
                    }}
                    title="Filter bills > Rs. 10,000 over the last 6 months"
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                      is6mActive
                        ? 'bg-amber-700 text-white border-amber-700'
                        : 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                    }`}
                  >
                    {bi('> ₹10,000 · 6 Months', '> ₹10,000 · 6 ತಿಂಗಳು')}
                  </button>
                </>
              );
            })()}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 sm:gap-2.5 pt-2 border-t border-slate-100">
          {reportMode === 'date_wise' && (
            <>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                  {bi('From Date', 'ಆರಂಭ ದಿನಾಂಕ')}
                </label>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                  {bi('To Date', 'ಅಂತಿಮ ದಿನಾಂಕ')}
                </label>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
                />
              </div>
            </>
          )}

          {reportMode === 'month_wise' && (
            <div className="lg:col-span-2">
              <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                {bi('Select Month & Year', 'ತಿಂಗಳು ಮತ್ತು ವರ್ಷ ಆಯ್ಕೆ')}
              </label>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
              />
            </div>
          )}

          {reportMode === 'quarter_wise' && (
            <>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                  {bi('Financial Year', 'ಆರ್ಥಿಕ ವರ್ಷ')}
                </label>
                <select
                  value={selectedFy}
                  onChange={(e) => setSelectedFy(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg bg-white"
                >
                  {availableFys.map((fy) => (
                    <option key={fy} value={fy}>
                      {fy}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                  {bi('Quarter (Apr–Mar)', 'ತ್ರೈಮಾಸಿಕ (ಏಪ್ರಿ–ಮಾರ್ಚ್)')}
                </label>
                <select
                  value={selectedQuarter}
                  onChange={(e) => setSelectedQuarter(e.target.value as QuarterKey)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Q1">{bi('Q1 — Apr to Jun', 'ತ್ರೈ. 1 — ಏಪ್ರಿ – ಜೂನ್')}</option>
                  <option value="Q2">{bi('Q2 — Jul to Sep', 'ತ್ರೈ. 2 — ಜುಲೈ – ಸೆಪ್ಟೆಂ')}</option>
                  <option value="Q3">{bi('Q3 — Oct to Dec', 'ತ್ರೈ. 3 — ಅಕ್ಟೋ – ಡಿಸೆಂ')}</option>
                  <option value="Q4">{bi('Q4 — Jan to Mar', 'ತ್ರೈ. 4 — ಜನ – ಮಾರ್ಚ್')}</option>
                </select>
              </div>
            </>
          )}

          {reportMode === 'year_wise' && (
            <>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                  {bi('Year Grouping', 'ವರ್ಷ ವಿಂಗಡಣೆ')}
                </label>
                <select
                  value={yearType}
                  onChange={(e) =>
                    setYearType(e.target.value as 'fy' | 'calendar')
                  }
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="fy">{bi('Financial Year (Apr–Mar)', 'ಆರ್ಥಿಕ ವರ್ಷ (ಏಪ್ರಿ–ಮಾರ್ಚ್)')}</option>
                  <option value="calendar">{bi('Calendar Year (Jan–Dec)', 'ಕ್ಯಾಲೆಂಡರ್ ವರ್ಷ (ಜನ–ಡಿಸೆಂ)')}</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                  {yearType === 'fy'
                    ? bi('Financial Year', 'ಆರ್ಥಿಕ ವರ್ಷ')
                    : bi('Calendar Year', 'ಕ್ಯಾಲೆಂಡರ್ ವರ್ಷ')}
                </label>
                {yearType === 'fy' ? (
                  <select
                    value={selectedFy}
                    onChange={(e) => setSelectedFy(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg bg-white"
                  >
                    {availableFys.map((fy) => {
                      const range = getFinancialYearDateRange(fy);
                      return (
                        <option
                          key={fy}
                          value={fy}
                          title={
                            range
                              ? `${range.startDate} to ${range.endDate}`
                              : fy
                          }
                        >
                          {fy}
                        </option>
                      );
                    })}
                  </select>
                ) : (
                  <select
                    value={selectedCalendarYear}
                    onChange={(e) => setSelectedCalendarYear(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg bg-white"
                  >
                    {availableYears.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </>
          )}

          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
              {bi('Bill Type', 'ಬಿಲ್ ವಿಧ')}
            </label>
            <select
              value={billTypeFilter}
              onChange={(e) =>
                setBillTypeFilter(e.target.value as 'all' | BillType)
              }
              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">{bi('All Bill Types', 'ಎಲ್ಲಾ ಬಿಲ್ ವಿಧಗಳು')}</option>
              {BILL_TYPE_OPTIONS.map((bt) => (
                <option key={bt} value={bt}>
                  {bt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
              {bi('Claim Status', 'ಬಿಲ್ ಸ್ಥಿತಿ')}
            </label>
            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as ExtendedStatusFilter)
              }
              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">{bi('All Statuses', 'ಎಲ್ಲಾ ಸ್ಥಿತಿಗಳು')}</option>
              <option value="received">{STATUS_LABELS.received}</option>
              <option value="under_review">{STATUS_LABELS.under_review}</option>
              <option value="hospital_approval_pending">
                {bi('Awaiting ESI Hospital, Mysore Approval', 'ESI ಆಸ್ಪತ್ರೆ, ಮೈಸೂರು ಅನುಮೋದನೆ ಬಾಕಿ')}
              </option>
              <option value="hospital_objection">
                {bi('Objection from ESI Hospital, Mysore', 'ESI ಆಸ್ಪತ್ರೆ, ಮೈಸೂರು ಆಕ್ಷೇಪಣೆ')}
              </option>
              <option value="objected">
                {bi('Objection (Returned to BILL RECEIVE)', 'ಆಕ್ಷೇಪಣೆ (BILL RECEIVE ಗೆ ಹಿಂತಿರುಗಿದೆ)')}
              </option>
              <option value="forwarded_to_payment">
                {bi('Forwarded to Payment', 'ಪಾವತಿ ವಿಭಾಗಕ್ಕೆ ಕಳುಹಿಸಲಾಗಿದೆ')}
              </option>
              <option value="statement_ready">{STATUS_LABELS.statement_ready}</option>
              <option value="settled">{STATUS_LABELS.settled}</option>
              <option value="rejected">{STATUS_LABELS.rejected}</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
              {bi('Search S.No / IP / Bank', 'ಹುಡುಕಿ (ಕ್ರ.ಸಂ / IP / ಬ್ಯಾಂಕ್)')}
            </label>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={bi('S.No, IP Number, Name...', 'ಕ್ರ.ಸಂ, IP ಸಂಖ್ಯೆ, ಹೆಸರು...')}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
            />
          </div>
        </div>
      </div>

      {/* Live Pending Bills & Budget Required Strip (main MIS REPORT tab only) */}
      {activeSection === 'bill_receive' && (
        <section className="no-print bg-emerald-50/70 border border-emerald-200 rounded-xl px-3.5 py-2.5 sm:px-5 sm:py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-800">
                {bi('Pending Bills (All Open)', 'ಬಾಕಿ ಬಿಲ್‌ಗಳು (ಎಲ್ಲಾ)')}
              </div>
              <div className="text-sm sm:text-base font-bold font-mono text-slate-900">
                {pendingBudgetAll.totalPendingCount}{' '}
                <span className="text-[11px] font-sans font-normal text-slate-600">
                  ({pendingBudgetAll.activePendingCount} active · {pendingBudgetAll.objectionCount} obj.)
                </span>
              </div>
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-800">
                {bi('Full Budget Required', 'ಒಟ್ಟು ಬೇಕಾದ ಬಜೆಟ್')}
              </div>
              <div className="text-sm sm:text-base font-bold font-mono text-emerald-950">
                ₹{formatRs(pendingBudgetAll.totalBudgetRequired)}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wide text-indigo-800">
                {bi('Immediate (Awaiting UTR)', 'ತಕ್ಷಣದ ಪಾವತಿ (UTR ಬಾಕಿ)')}
              </div>
              <div className="text-sm sm:text-base font-bold font-mono text-indigo-950">
                ₹{formatRs(pendingBudgetAll.immediateUtrBudget)}{' '}
                <span className="text-[11px] font-sans font-normal text-indigo-700">
                  ({pendingBudgetAll.immediateUtrCount})
                </span>
              </div>
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wide text-teal-800">
                {bi('Active Excl. Objections', 'ಆಕ್ಷೇಪಣೆ ಹೊರತುಪಡಿಸಿ')}
              </div>
              <div className="text-sm sm:text-base font-bold font-mono text-teal-950">
                ₹{formatRs(pendingBudgetAll.activeBudgetRequired)}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveSection('pending_budget')}
            className="px-3 py-1.5 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap shrink-0"
          >
            {bi('Open Budget Breakdown →', 'ಬಜೆಟ್ ವಿವರ ತೆರೆಯಿರಿ →')}
          </button>
        </section>
      )}

      {/* Year-End Settlement Summary & 12-Month Breakdown (shown on MIS REPORT / All in Year-wise mode) */}
      {showBillReceive && reportMode === 'year_wise' && yearEndSummary && (
        <section className="no-print bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-3.5 py-2.5 sm:px-5 sm:py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
            <div>
              <h2 className="text-xs sm:text-sm font-bold text-slate-900">
                {bi(
                  `Year-End Settlement Summary (${yearEndSummary.yearLabel})`,
                  `ವರ್ಷಾಂತ್ಯ ಇತ್ಯರ್ಥ ಸಾರಾಂಶ (${yearEndSummary.yearLabel})`
                )}
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {bi(
                  'Opening carry-forward, settled vs remaining to settlement (exact ₹ paise math), and 12-month split.',
                  'ಹಿಂದಿನ ವರ್ಷದ ಬಾಕಿ, ಇತ್ಯರ್ಥ ಹಾಗೂ ಬಾಕಿ ಇರುವ ಮೊತ್ತ ಮತ್ತು 12 ತಿಂಗಳ ವಿವರ.'
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  openPrintModal({
                    title: `YEAR-END SETTLEMENT REPORT (${yearEndSummary.yearLabel})`,
                    sections: {
                      includeSummaryStrip: true,
                      includeRegister: false,
                      includeBillTypeSummary: true,
                      includeAmountSlabSummary: true,
                      includeSignatures: true,
                    },
                    autoPrint: true,
                  })
                }
                className="px-2.5 py-1.5 text-[11px] font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{bi('Print Year-End', 'ವರ್ಷಾಂತ್ಯ ಪ್ರಿಂಟ್')}</span>
              </button>
            </div>
          </div>

          {/* Key Reconciliation Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 border-b border-slate-200">
            <div className="p-3 sm:p-3.5">
              <p className="text-[11px] text-slate-500">
                {bi('Opening Pending', 'ಪ್ರಾರಂಭಿಕ ಬಾಕಿ')}
              </p>
              <p className="mt-0.5 text-sm sm:text-base font-bold font-mono text-slate-800 tabular-nums">
                ₹{formatRs(yearEndSummary.openingPendingEffective)}
              </p>
              <p className="text-[10.5px] text-slate-500 tabular-nums">
                {yearEndSummary.openingPendingCount} {bi('prior bills', 'ಹಿಂದಿನ ಬಿಲ್')}
              </p>
            </div>
            <div className="p-3 sm:p-3.5">
              <p className="text-[11px] text-slate-500">
                {bi('Received This Year', 'ಈ ವರ್ಷ ಸ್ವೀಕೃತ')}
              </p>
              <p className="mt-0.5 text-sm sm:text-base font-bold font-mono text-slate-900 tabular-nums">
                ₹{formatRs(yearEndSummary.receivedClaimed)}
              </p>
              <p className="text-[10.5px] text-slate-500 tabular-nums">
                {yearEndSummary.receivedCount} {bi('bills', 'ಬಿಲ್')} · {bi('Appr.', 'ಮಂಜೂರು')} ₹{formatRs(yearEndSummary.receivedApproved)}
              </p>
            </div>
            <div className="p-3 sm:p-3.5 bg-emerald-50/40">
              <p className="text-[11px] font-medium text-emerald-800">
                {bi('Settled (With UTR)', 'ಇತ್ಯರ್ಥ (UTR ಸಹಿತ)')}
              </p>
              <p className="mt-0.5 text-sm sm:text-base font-bold font-mono text-emerald-700 tabular-nums">
                ₹{formatRs(yearEndSummary.settledWithUtrApproved)}
              </p>
              <p className="text-[10.5px] text-emerald-800/80 tabular-nums">
                {yearEndSummary.settledWithUtrCount} {bi('bills paid', 'ಬಿಲ್ ಪಾವತಿ')}
                {yearEndSummary.settledNoUtrCount > 0
                  ? ` · ${yearEndSummary.settledNoUtrCount} no UTR`
                  : ''}
              </p>
            </div>
            <div className="p-3 sm:p-3.5 bg-sky-50/40">
              <p className="text-[11px] font-medium text-sky-900">
                {bi('Remaining (This Year)', 'ಬಾಕಿ (ಈ ವರ್ಷ)')}
              </p>
              <p className="mt-0.5 text-sm sm:text-base font-bold font-mono text-sky-800 tabular-nums">
                ₹{formatRs(yearEndSummary.remainingEffective)}
              </p>
              <p className="text-[10.5px] text-sky-800/80 tabular-nums">
                {yearEndSummary.remainingCount} {bi('bills pending', 'ಬಿಲ್ ಬಾಕಿ')}
                {yearEndSummary.rejectedCount > 0
                  ? ` · ${yearEndSummary.rejectedCount} ${bi('rej.', 'ತಿರಸ್ಕೃತ')}`
                  : ''}
              </p>
            </div>
            <div className="col-span-2 lg:col-span-1 p-3 sm:p-3.5 bg-slate-900 text-white">
              <p className="text-[11px] text-slate-300">
                {bi('Closing Pending (Total)', 'ಅಂತಿಮ ಒಟ್ಟು ಬಾಕಿ')}
              </p>
              <p className="mt-0.5 text-sm sm:text-base font-bold font-mono text-white tabular-nums">
                ₹{formatRs(yearEndSummary.closingPendingEffective)}
              </p>
              <p className="text-[10.5px] text-slate-300 tabular-nums">
                {yearEndSummary.closingPendingCount} {bi('carried forward', 'ಮುಂದಿನ ವರ್ಷಕ್ಕೆ')}
              </p>
            </div>
          </div>

          {/* Stage-wise Split of Remaining Bills (mutually exclusive) */}
          <div className="px-3.5 py-2.5 sm:px-5 border-b border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <p className="text-[11px] font-semibold text-slate-700">
                {bi(
                  'Remaining to Settlement Breakdown (Click stage to filter register):',
                  'ಬಾಕಿ ಇರುವ ಬಿಲ್‌ಗಳ ಹಂತವಾರು ವಿವರ:'
                )}
              </p>
              {yearEndSummary.priorSettledThisYearCount > 0 && (
                <span className="text-[11px] font-medium text-emerald-700 tabular-nums">
                  {bi('Prior-year bills settled this year:', 'ಈ ವರ್ಷ ಇತ್ಯರ್ಥವಾದ ಹಿಂದಿನ ಬಿಲ್:')}{' '}
                  {yearEndSummary.priorSettledThisYearCount} (₹{formatRs(yearEndSummary.priorSettledThisYearAmount)})
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => setStatusFilter('received')}
                className="text-left rounded-lg border border-slate-200 bg-slate-50/70 hover:bg-slate-100 px-2.5 py-2 transition-colors"
              >
                <p className="font-semibold text-slate-700">
                  {bi('Bill Receive / Hosp. Appr.', 'ಬಿಲ್ ಸ್ವೀಕೃತಿ / ಆಸ್ಪತ್ರೆ')}
                </p>
                <p className="mt-0.5 font-mono font-bold text-slate-900 tabular-nums">
                  {yearEndSummary.atBillReceiveCount} · ₹{formatRs(yearEndSummary.atBillReceiveAmount)}
                </p>
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('statement_ready')}
                className="text-left rounded-lg border border-slate-200 bg-slate-50/70 hover:bg-slate-100 px-2.5 py-2 transition-colors"
              >
                <p className="font-semibold text-slate-700">
                  {bi('At Verifier / Statement', 'ಪರಿಶೀಲಕರು / ಸ್ಟೇಟ್‌ಮೆಂಟ್')}
                </p>
                <p className="mt-0.5 font-mono font-bold text-slate-900 tabular-nums">
                  {yearEndSummary.atVerifierCount} · ₹{formatRs(yearEndSummary.atVerifierAmount)}
                </p>
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('forwarded_to_payment')}
                className="text-left rounded-lg border border-sky-200 bg-sky-50/60 hover:bg-sky-100/70 px-2.5 py-2 transition-colors"
              >
                <p className="font-semibold text-sky-900">
                  {bi('Sent for Payment (No UTR)', 'ಪಾವತಿಗೆ (UTR ಬಾಕಿ)')}
                </p>
                <p className="mt-0.5 font-mono font-bold text-sky-900 tabular-nums">
                  {yearEndSummary.awaitingUtrCount} · ₹{formatRs(yearEndSummary.awaitingUtrAmount)}
                </p>
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('objected')}
                className="text-left rounded-lg border border-rose-200 bg-rose-50/60 hover:bg-rose-100/70 px-2.5 py-2 transition-colors"
              >
                <p className="font-semibold text-rose-800">
                  {bi('Active Objections', 'ಆಕ್ಷೇಪಣೆಯಲ್ಲಿ')}
                </p>
                <p className="mt-0.5 font-mono font-bold text-rose-900 tabular-nums">
                  {yearEndSummary.activeObjectionCount} · ₹{formatRs(yearEndSummary.activeObjectionAmount)}
                </p>
              </button>
            </div>
            {yearEndSummary.settledNoUtrCount > 0 && (
              <div className="mt-2 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-[11px] text-amber-950 flex flex-wrap items-center justify-between gap-2">
                <span>
                  {yearEndSummary.settledNoUtrCount}{' '}
                  {bi(
                    'settled bill(s) are missing a Bank UTR number',
                    'ಇತ್ಯರ್ಥವಾದ ಬಿಲ್‌ಗಳಲ್ಲಿ Bank UTR ಸಂಖ್ಯೆ ಇಲ್ಲ'
                  )}{' '}
                  (₹{formatRs(yearEndSummary.settledNoUtrApproved)}).
                </span>
                <button
                  type="button"
                  onClick={() => setQuickFilter('missing_utr')}
                  className="font-semibold underline text-amber-900 hover:text-amber-700"
                >
                  {bi('View Missing UTR', 'Missing UTR ನೋಡಿ')}
                </button>
              </div>
            )}
          </div>

          <div className="px-3.5 py-2 sm:px-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-slate-500">
              {bi(
                '12-Month Breakdown — tap any month with bills to drill down.',
                '12 ತಿಂಗಳ ವಿವರ — ಆ ತಿಂಗಳ ಬಿಲ್‌ಗಳನ್ನು ತೆರೆಯಲು ಯಾವುದೇ ತಿಂಗಳ ಮೇಲೆ ಟ್ಯಾಪ್ ಮಾಡಿ.'
              )}
            </p>
            <span className="text-[11px] font-semibold text-teal-700 tabular-nums">
              {yearEndSummary.receivedCount} {bi('bills', 'ಬಿಲ್')} · ₹{formatRs(yearEndSummary.receivedClaimed)}
            </span>
          </div>

          {/* Mobile Cards */}
          <div className="sm:hidden grid grid-cols-2 gap-2 p-3">
            {yearEndSummary.months.map((row) => (
              <button
                key={row.key}
                type="button"
                disabled={row.count === 0}
                onClick={() => {
                  setSelectedMonth(row.key);
                  setReportMode('month_wise');
                }}
                className={`text-left rounded-lg border p-2.5 transition-colors ${
                  row.count > 0
                    ? 'border-slate-200 bg-white hover:bg-teal-50/50 hover:border-teal-300'
                    : 'border-slate-100 bg-slate-50/60 opacity-60 cursor-default'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold text-slate-900">
                    {bi(row.labelEn, row.labelKn)}
                  </span>
                  <span className="text-[11px] font-bold text-teal-700 tabular-nums">
                    {row.count}
                  </span>
                </div>
                <p className="mt-1 text-[11px] font-medium text-slate-700 tabular-nums">
                  ₹{formatRs(row.claimed)}
                </p>
                <p className="text-[10.5px] text-emerald-700 tabular-nums">
                  {row.settledCount} {bi('set.', 'ಇತ್ಯರ್ಥ')} · ₹{formatRs(row.settledAmount)}
                </p>
                <p className="text-[10.5px] text-sky-800 tabular-nums">
                  {row.pendingCount} {bi('pend.', 'ಬಾಕಿ')} · ₹{formatRs(row.remainingAmount)}
                </p>
              </button>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2 px-4">{biStack('Month', 'ತಿಂಗಳು')}</th>
                  <th className="py-2 px-2.5 text-right">{biStack('Bills', 'ಬಿಲ್')}</th>
                  <th className="py-2 px-2.5 text-right">{biStack('Claimed (₹)', 'ಕ್ಲೈಮ್ (₹)')}</th>
                  <th className="py-2 px-2.5 text-right">{biStack('Approved (₹)', 'ಮಂಜೂರು (₹)')}</th>
                  <th className="py-2 px-2.5 text-right">{biStack('Settled', 'ಇತ್ಯರ್ಥ')}</th>
                  <th className="py-2 px-2.5 text-right">{biStack('Settled (₹)', 'ಇತ್ಯರ್ಥ (₹)')}</th>
                  <th className="py-2 px-2.5 text-right">{biStack('Pending', 'ಬಾಕಿ')}</th>
                  <th className="py-2 px-2.5 text-right">{biStack('Remaining (₹)', 'ಬಾಕಿ (₹)')}</th>
                  <th className="py-2 px-3 text-right">{biStack('Rej.', 'ತಿರಸ್.')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {yearEndSummary.months.map((row) => (
                  <tr
                    key={row.key}
                    onClick={() => {
                      if (row.count === 0) return;
                      setSelectedMonth(row.key);
                      setReportMode('month_wise');
                    }}
                    className={
                      row.count > 0
                        ? 'cursor-pointer hover:bg-teal-50/50 transition-colors'
                        : 'text-slate-400'
                    }
                  >
                    <td className="py-2 px-4 font-medium whitespace-nowrap">
                      {bi(row.labelEn, row.labelKn)}
                    </td>
                    <td className="py-2 px-2.5 text-right font-semibold tabular-nums">
                      {row.count}
                    </td>
                    <td className="py-2 px-2.5 text-right tabular-nums whitespace-nowrap">
                      ₹{formatRs(row.claimed)}
                    </td>
                    <td className="py-2 px-2.5 text-right tabular-nums text-slate-700 whitespace-nowrap">
                      ₹{formatRs(row.approved)}
                    </td>
                    <td className="py-2 px-2.5 text-right tabular-nums text-emerald-700">
                      {row.settledCount}
                    </td>
                    <td className="py-2 px-2.5 text-right tabular-nums text-emerald-700 whitespace-nowrap">
                      ₹{formatRs(row.settledAmount)}
                    </td>
                    <td className="py-2 px-2.5 text-right tabular-nums text-sky-800">
                      {row.pendingCount}
                    </td>
                    <td className="py-2 px-2.5 text-right tabular-nums font-medium text-sky-800 whitespace-nowrap">
                      ₹{formatRs(row.remainingAmount)}
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums text-slate-500">
                      {row.rejectedCount}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-900">
                  <td className="py-2 px-4">{bi('Total', 'ಒಟ್ಟು')}</td>
                  <td className="py-2 px-2.5 text-right tabular-nums">{yearEndSummary.receivedCount}</td>
                  <td className="py-2 px-2.5 text-right tabular-nums whitespace-nowrap">₹{formatRs(yearEndSummary.receivedClaimed)}</td>
                  <td className="py-2 px-2.5 text-right tabular-nums whitespace-nowrap">₹{formatRs(yearEndSummary.receivedApproved)}</td>
                  <td className="py-2 px-2.5 text-right tabular-nums text-emerald-800">{yearEndSummary.settledTotalCount}</td>
                  <td className="py-2 px-2.5 text-right tabular-nums text-emerald-800 whitespace-nowrap">₹{formatRs(yearEndSummary.settledTotalAmount)}</td>
                  <td className="py-2 px-2.5 text-right tabular-nums text-sky-900">{yearEndSummary.remainingCount}</td>
                  <td className="py-2 px-2.5 text-right tabular-nums text-sky-900 whitespace-nowrap">₹{formatRs(yearEndSummary.remainingEffective)}</td>
                  <td className="py-2 px-3 text-right tabular-nums text-slate-600">{yearEndSummary.rejectedCount}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}

      {/* MR Insured person (IP) bill book — Pending Print Copy */}
      {showIpBillBook && (
        <MrIpBillBookReportSection
          savedDcBills={savedDcBills}
          filteredDcBills={filteredDcBills}
          claims={claims}
          bankMap={bankMap}
          dcBillsLoading={dcBillsLoading}
          dcBillsError={dcBillsError}
          showAllDcBills={showAllDcBills}
          onToggleShowAll={() => setShowAllDcBills((v) => !v)}
          onRetryLoad={() => setDcLocalTick((t) => t + 1)}
          onOpenSavedDcBill={handleOpenSavedDcBill}
          onSelectClaim={onSelectClaim}
          paperSize={paperSize}
          orientation={orientation}
          periodLabel={periodLabel}
          search={search}
          refreshTick={refreshTick + dcLocalTick}
          actor={actor}
          mode="pending"
          printedRecords={ipBillBookPrints}
          printedLoading={ipBillBookPrintsLoading}
          onPrintedRecordsChanged={() => setIpBillBookPrintTick((t) => t + 1)}
          onViewPrintedTab={() => setActiveSection('ip_bill_book_printed')}
        />
      )}

      {/* MR Insured person (IP) bill book printed — Saved Printed Copies */}
      {showIpBillBookPrinted && (
        <MrIpBillBookReportSection
          savedDcBills={savedDcBills}
          filteredDcBills={filteredDcBills}
          claims={claims}
          bankMap={bankMap}
          dcBillsLoading={dcBillsLoading}
          dcBillsError={dcBillsError}
          showAllDcBills={showAllDcBills}
          onToggleShowAll={() => setShowAllDcBills((v) => !v)}
          onRetryLoad={() => setDcLocalTick((t) => t + 1)}
          onOpenSavedDcBill={handleOpenSavedDcBill}
          onSelectClaim={onSelectClaim}
          paperSize={paperSize}
          orientation={orientation}
          periodLabel={periodLabel}
          search={search}
          refreshTick={refreshTick + dcLocalTick}
          actor={actor}
          mode="printed"
          printedRecords={ipBillBookPrints}
          printedLoading={ipBillBookPrintsLoading}
          onPrintedRecordsChanged={() => setIpBillBookPrintTick((t) => t + 1)}
        />
      )}

      {/* Saved DC Bills (Full Tracking, Sanctioned Date, Bank UTR, Save & Print) */}
      {showDcBills && (
        <SavedDcBillReportsSection
          savedDcBills={savedDcBills}
          filteredDcBills={filteredDcBills}
          claims={claims}
          bankMap={bankMap}
          dcBillsLoading={dcBillsLoading}
          dcBillsError={dcBillsError}
          showAllDcBills={showAllDcBills}
          onToggleShowAll={() => setShowAllDcBills((v) => !v)}
          onRetryLoad={() => setDcLocalTick((t) => t + 1)}
          onOpenSavedDcBill={handleOpenSavedDcBill}
          onSettlementSaved={handleSettlementSaved}
          actor={actor}
          paperSize={paperSize}
          orientation={orientation}
          periodLabel={periodLabel}
          search={search}
        />
      )}

      {/* Grievance Cell Committee Form — 03. Case History (Auto-Fetch Read-Only) */}
      {showGrievance && (
        <GrievanceCaseHistoryReportSection
          claims={periodMatchedClaims}
          actor={actor}
          paperSize={paperSize}
          orientation={orientation}
          periodLabel={periodLabel}
          onClaimUpdated={() => onDcBillMutated?.()}
        />
      )}

      {/* Pending Bills & Budget Required Report */}
      {showPendingBudget && (
        <PendingBudgetReportSection
          allClaims={claims}
          filteredClaims={periodMatchedClaims}
          periodLabel={periodLabel}
          ledger={ledger}
          sentInDcBillIds={sentInDcBillIds}
          onSelectClaim={onSelectClaim}
        />
      )}

      {/* Spectacles 5-Year Eligibility Register */}
      {showSpectacles && (
        <SpectaclesRegisterReportSection
          claims={claims}
          periodClaimIds={new Set(periodMatchedClaims.map((c) => c.id))}
          periodLabel={periodLabel}
          extraLookup={spectaclesExtraLookup}
          onSelectClaim={onSelectClaim}
        />
      )}

      {/* MS Sanction (> Rs. 10,000) Register — ESI Hospital, Mysore */}
      {showMsSanction && (
        <MsSanctionReportSection
          claims={claims}
          periodClaims={periodMatchedClaims}
          periodLabel={periodLabel}
          actor={actor}
          onClaimUpdated={() => onDcBillMutated?.()}
          onSelectClaim={onSelectClaim}
        />
      )}

      {/* Separate Objection Bills Section in MIS Report */}
      {showObjection && (
        <section
          aria-label="Objection Bills Report"
          className="bg-white border border-rose-200 rounded-xl overflow-hidden"
        >
          <div className="px-3.5 py-2.5 sm:px-5 sm:py-3.5 bg-rose-50/70 border-b border-rose-200 flex flex-wrap items-center justify-between gap-2.5">
            <div className="min-w-0">
              <h2 className="text-xs sm:text-sm font-semibold text-rose-950 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
                <span>
                  Objection Bills ({visibleObjectionClaims.length})
                </span>
              </h2>
              <p className="mt-0.5 text-[11px] sm:text-xs text-rose-900/80">
                Bills objected in VERIFIER (≤ Rs. 10,000 and &gt; Rs. 10,000)
                and returned to BILL RECEIVE.
              </p>
            </div>

            <div className="no-print flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center p-0.5 bg-white border border-rose-200 rounded-lg">
                <button
                  type="button"
                  onClick={() => setObjectionViewMode('active')}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap ${
                    objectionViewMode === 'active'
                      ? 'bg-rose-700 text-white'
                      : 'text-slate-600 hover:bg-rose-50'
                  }`}
                >
                  Active ({activeObjectionClaims.length})
                </button>
                <button
                  type="button"
                  onClick={() => setObjectionViewMode('history')}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap ${
                    objectionViewMode === 'history'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-rose-50'
                  }`}
                >
                  All History ({historyObjectionClaims.length})
                </button>
              </div>
              <div className="inline-flex items-center p-0.5 bg-white border border-slate-200 rounded-lg">
                <button
                  type="button"
                  onClick={() => setObjectionSlabFilter('all')}
                  className={`px-2 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap ${
                    objectionSlabFilter === 'all'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => setObjectionSlabFilter('below_10000')}
                  className={`px-2 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap ${
                    objectionSlabFilter === 'below_10000'
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  ≤ 10,000
                </button>
                <button
                  type="button"
                  onClick={() => setObjectionSlabFilter('above_10000')}
                  className={`px-2 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap ${
                    objectionSlabFilter === 'above_10000'
                      ? 'bg-amber-700 text-white'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  &gt; 10,000
                </button>
              </div>
            </div>
          </div>

          {visibleObjectionClaims.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No objection bills found for the selected period and slab.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                    <th className="py-2.5 px-3 text-center w-10">S.No</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">
                      Bill S.No / Date
                    </th>
                    <th className="py-2.5 px-3">Insured Person (IP)</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">IP Number</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Slab</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Bill Type</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">
                      Claim (Rs.)
                    </th>
                    <th className="py-2.5 px-3 min-w-[200px]">
                      Objection Reason
                    </th>
                    <th className="py-2.5 px-3 whitespace-nowrap">
                      Objected By / Date
                    </th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rose-100">
                  {visibleObjectionClaims.map((c, idx) => {
                    const above =
                      (Number(c.claimedAmount) || 0) > 10000 ||
                      (Number(c.approvedAmount) || 0) > 10000;
                    return (
                      <tr
                        key={`mis-obj-${c.id}`}
                        onClick={() => onSelectClaim(c.id)}
                        className="hover:bg-rose-50/40 cursor-pointer transition-colors"
                      >
                        <td className="py-2.5 px-3 text-center font-mono text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="font-mono font-semibold text-rose-800">
                            {c.serialNumber}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {c.receivedDate}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-900">
                            {c.insuredFullName}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {c.mobileNumber || '—'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-900 whitespace-nowrap">
                          {c.insuredNumber}
                        </td>
                        <td
                          className={`py-2.5 px-3 whitespace-nowrap font-semibold text-[11px] ${
                            above ? 'text-amber-800' : 'text-teal-800'
                          }`}
                        >
                          {above ? '> Rs. 10,000' : '≤ Rs. 10,000'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-800 whitespace-nowrap">
                          {c.billType || 'Medicine'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {formatRs(c.claimedAmount)}
                        </td>
                        <td className="py-2.5 px-3">
                          <p className="text-rose-900 font-medium leading-snug max-w-[300px] whitespace-normal">
                            {c.objectionReason || '—'}
                          </p>
                          {!c.isObjected && c.objectionResolvedAtIso && (
                            <p className="mt-0.5 text-[11px] text-emerald-700 font-medium">
                              Re-sent on{' '}
                              {formatIsoTimestampDdMmYyyy(
                                c.objectionResolvedAtIso
                              )}
                            </p>
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="text-[11px] font-mono text-slate-700">
                            {c.objectionRaisedAtIso
                              ? formatIsoTimestampDdMmYyyy(
                                  c.objectionRaisedAtIso
                                )
                              : '—'}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {c.objectionRaisedByUsername
                              ? `@${c.objectionRaisedByUsername}`
                              : '—'}
                          </div>
                        </td>
                        <td
                          className={`py-2.5 px-3 whitespace-nowrap font-medium ${
                            c.isObjected ? 'text-rose-700' : 'text-slate-700'
                          }`}
                        >
                          {getClaimDisplayStatus(c, sentInDcBillIds)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {showBillReceive && (
        <>

      {/* Compact 4-column KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="px-3.5 py-2.5 sm:px-4 sm:py-3">
          <p className="text-[11px] text-slate-500">
            {selectedFilteredClaims.length > 0
              ? 'Selected Bills'
              : 'Bills in Report'}
          </p>
          <p className="mt-0.5 text-lg sm:text-xl font-bold font-mono text-slate-900 leading-tight">
            {activeReportClaims.length}
            <span className="ml-2 text-[11px] font-normal font-sans text-slate-500">
              ({totals.certifiedCount} certified)
            </span>
          </p>
        </div>
        <div className="px-3.5 py-2.5 sm:px-4 sm:py-3">
          <p className="text-[11px] text-slate-500">Total Claim Amount</p>
          <p className="mt-0.5 text-base sm:text-lg font-bold font-mono text-slate-900 leading-tight">
            Rs. {formatRs(totals.claimed)}
          </p>
        </div>
        <div className="px-3.5 py-2.5 sm:px-4 sm:py-3">
          <p className="text-[11px] text-slate-500">Total Approved</p>
          <p className="mt-0.5 text-base sm:text-lg font-bold font-mono text-emerald-700 leading-tight">
            Rs. {formatRs(totals.approved)}
          </p>
        </div>
        <div className="px-3.5 py-2.5 sm:px-4 sm:py-3">
          <p className="text-[11px] text-slate-500">Total Disallowed</p>
          <p className="mt-0.5 text-base sm:text-lg font-bold font-mono text-slate-700 leading-tight">
            Rs. {formatRs(totals.disallowed)}
          </p>
        </div>
      </div>

      {/* Side-by-Side Compact Summaries: Bill Type & Amount Slab */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        {/* Bill Type Reports Breakdown List */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-3 py-2 sm:px-3.5 sm:py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-xs sm:text-sm font-semibold text-slate-900">
                Bill Type Summary
              </h2>
              <p className="text-[11px] text-slate-500">
                Click a row to filter the register.
              </p>
            </div>
            <div className="no-print flex items-center gap-1.5">
              {billTypeFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setBillTypeFilter('all')}
                  className="px-2 py-1 text-[11px] font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 whitespace-nowrap"
                >
                  Show All
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  openPrintModal({
                    title: 'BILL TYPE SUMMARY REPORT',
                    sections: {
                      includeSummaryStrip: true,
                      includeRegister: false,
                      includeBillTypeSummary: true,
                      includeAmountSlabSummary: false,
                      includeSignatures: true,
                    },
                    autoPrint: true,
                  })
                }
                className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Printer className="w-3 h-3" />
                <span>Print</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                  <th className="py-1.5 px-2.5 sm:px-3">Category</th>
                  <th className="py-1.5 px-2 text-right">Bills</th>
                  <th className="py-1.5 px-2 text-right">Claimed</th>
                  <th className="py-1.5 px-2 text-right">Approved</th>
                  <th className="py-1.5 px-2.5 sm:px-3 text-right">Disallowed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {billTypeSummary.map((row) => {
                  const isActive = billTypeFilter === row.billType;
                  return (
                    <tr
                      key={row.billType}
                      onClick={() =>
                        setBillTypeFilter(isActive ? 'all' : row.billType)
                      }
                      className={`cursor-pointer transition-colors ${
                        isActive ? 'bg-teal-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-1.5 px-2.5 sm:px-3 font-medium text-slate-900">
                        {row.billType}
                        {isActive && (
                          <span className="ml-1.5 text-[11px] font-normal text-teal-700">
                            (Selected)
                          </span>
                        )}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono font-semibold text-slate-900 tabular-nums">
                        {row.count}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono text-slate-900 whitespace-nowrap tabular-nums">
                        ₹{formatRs(row.claimed)}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono text-emerald-700 whitespace-nowrap tabular-nums">
                        ₹{formatRs(row.approved)}
                      </td>
                      <td className="py-1.5 px-2.5 sm:px-3 text-right font-mono text-slate-600 whitespace-nowrap tabular-nums">
                        ₹{formatRs(row.disallowed)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Two-Row Amount Slab Rectification Breakdown */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-3 py-2 sm:px-3.5 sm:py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-xs sm:text-sm font-semibold text-slate-900">
                Amount Slab Summary
              </h2>
              <p className="text-[11px] text-slate-500">
                &gt; ₹10,000 vs ≤ ₹10,000. Click a row to filter.
              </p>
            </div>
            <div className="no-print flex items-center gap-1.5">
              {slabFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSlabFilter('all')}
                  className="px-2 py-1 text-[11px] font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 whitespace-nowrap"
                >
                  Both
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  openPrintModal({
                    title: 'AMOUNT SLAB RECTIFICATION REPORT',
                    sections: {
                      includeSummaryStrip: true,
                      includeRegister: false,
                      includeBillTypeSummary: false,
                      includeAmountSlabSummary: true,
                      includeSignatures: true,
                    },
                    autoPrint: true,
                  })
                }
                className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Printer className="w-3 h-3" />
                <span>Print</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto flex-1">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                  <th className="py-1.5 px-2.5 sm:px-3">Slab</th>
                  <th className="py-1.5 px-2 text-right">Bills</th>
                  <th className="py-1.5 px-2 text-right">Claimed</th>
                  <th className="py-1.5 px-2.5 sm:px-3 text-right">Approved</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {amountSlabSummary.map((row) => {
                  const isActive = slabFilter === row.id;
                  return (
                    <tr
                      key={row.id}
                      onClick={() => setSlabFilter(isActive ? 'all' : row.id)}
                      className={`cursor-pointer transition-colors ${
                        isActive ? 'bg-teal-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2 px-2.5 sm:px-3 font-medium text-slate-900">
                        <div>
                          {row.id === 'above_10000' ? 'Above ₹10,000' : '₹10,000 & Below'}
                        </div>
                        <div className="text-[11px] font-normal text-slate-500 tabular-nums">
                          Disallowed: ₹{formatRs(row.disallowed)}
                        </div>
                        {isActive && (
                          <span className="text-[11px] font-normal text-teal-700">
                            (Selected)
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-2 text-right font-mono font-semibold text-slate-900 tabular-nums">
                        {row.count}
                      </td>
                      <td className="py-2 px-2 text-right font-mono text-slate-900 whitespace-nowrap tabular-nums">
                        ₹{formatRs(row.claimed)}
                      </td>
                      <td className="py-2 px-2.5 sm:px-3 text-right font-mono text-emerald-700 whitespace-nowrap tabular-nums">
                        ₹{formatRs(row.approved)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Full Report Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-3.5 py-2.5 sm:px-4 sm:py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xs sm:text-sm font-semibold text-slate-900">
              BILL RECEIVE Report Register
            </h2>
            <p className="no-print text-[11px] text-slate-500">
              Tick checkboxes to print specific bills, or leave unchecked for all filtered rows.
            </p>
          </div>
          <div className="no-print flex flex-wrap items-center gap-2">
            {selectedFilteredClaims.length > 0 && (
              <>
                <span className="text-xs font-medium text-teal-800">
                  {selectedFilteredClaims.length} selected
                </span>
                <button
                  type="button"
                  onClick={clearSelection}
                  className="px-2 py-1 text-[11px] font-medium text-slate-600 bg-white border border-slate-200 rounded hover:bg-slate-50"
                >
                  Clear
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() =>
                openPrintModal({
                  title: 'BILLS RECEIVED REGISTER',
                  sections: {
                    includeSummaryStrip: true,
                    includeRegister: true,
                    includeBillTypeSummary: false,
                    includeAmountSlabSummary: false,
                    includeSignatures: true,
                  },
                  autoPrint: true,
                })
              }
              className="px-2.5 py-1 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 inline-flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Register Only ({activeReportClaims.length})</span>
            </button>
            <div
              role="group"
              aria-label="Register view layout"
              className="no-print inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg"
            >
              <button
                type="button"
                onClick={() => setRegisterViewMode('cards')}
                className={`px-2 py-1 text-[11px] font-medium rounded-md inline-flex items-center gap-1 ${
                  registerViewMode === 'cards'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LayoutGrid className="w-3 h-3" />
                <span>Cards</span>
              </button>
              <button
                type="button"
                onClick={() => setRegisterViewMode('grid')}
                className={`px-2 py-1 text-[11px] font-medium rounded-md inline-flex items-center gap-1 ${
                  registerViewMode === 'grid' || registerViewMode === 'auto'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Table2 className="w-3 h-3" />
                <span>Grid</span>
              </button>
            </div>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {filtered.length} record{filtered.length === 1 ? '' : 's'}
            </span>
          </div>
        </div>

        {/* Reconciliation Strip & Quick Filter Chips */}
        <div className="no-print px-4 py-2.5 bg-[#F6F7F9] border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', `All (${quickFilterCounts.all})`],
                ['above_10k', `> ₹10k (${quickFilterCounts.above10k})`],
                ['below_10k', `≤ ₹10k (${quickFilterCounts.below10k})`],
                ['missing_utr', `Missing UTR (${quickFilterCounts.missingUtr})`],
                ['test_zero', `Test / ₹0 (${quickFilterCounts.testZero})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setQuickFilter(id)}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors whitespace-nowrap tabular-nums ${
                  quickFilter === id
                    ? 'bg-teal-700 text-white border-teal-700'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <span
            className={`inline-flex items-center gap-1.5 text-[11px] font-semibold tabular-nums ${
              ledger.reconciliation.slabMatchesTotal &&
              ledger.reconciliation.dcBillMismatchCount === 0
                ? 'text-emerald-700'
                : 'text-amber-800'
            }`}
          >
            {ledger.reconciliation.slabMatchesTotal &&
            ledger.reconciliation.dcBillMismatchCount === 0 ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>
              Ledger Total: ₹{formatRs(ledger.kpis.totalClaimed)} claimed · ₹
              {formatRs(ledger.kpis.totalApproved)} approved
            </span>
          </span>
        </div>

        {filtered.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No bills match the selected {periodLabel.toLowerCase()} filter.
          </div>
        ) : (
          <>
            {/* Compact Mobile Cards View */}
            <div
              className={`no-print p-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5 ${
                registerViewMode === 'cards'
                  ? 'grid'
                  : registerViewMode === 'grid'
                    ? 'hidden'
                    : 'sm:hidden'
              }`}
            >
              {filtered.map((c) => {
                const entry = ledger.entryByClaimId.get(c.id);
                const linked = bankMap[c.ipKey];
                return (
                  <article
                    key={c.id}
                    onClick={() => onSelectClaim(c.id)}
                    className="bg-white border border-slate-200 rounded-xl p-3 space-y-1.5 cursor-pointer hover:border-teal-400 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-teal-700 tabular-nums">
                          {c.serialNumber} · IP {c.insuredNumber || '—'}
                        </p>
                        <p className="text-xs font-semibold text-slate-900 truncate mt-0.5">
                          {c.insuredFullName}
                        </p>
                      </div>
                      <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap shrink-0 tabular-nums">
                        {c.receivedDate}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-slate-100 text-[11px] tabular-nums">
                      <div>
                        <span className="text-slate-500">Claimed: </span>
                        <span className="font-semibold text-slate-900">
                          ₹{formatRs(c.claimedAmount)}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-slate-500">Approved: </span>
                        <span className="font-semibold text-emerald-700">
                          ₹{formatRs(c.approvedAmount)}
                        </span>
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-500 truncate tabular-nums">
                      {linked?.ifscCode || c.ifscCode || 'No IFSC'} ·{' '}
                      {entry?.utrNumber
                        ? `UTR ${entry.utrNumber}`
                        : entry?.hasMissingUtr
                          ? 'Missing UTR'
                          : getClaimDisplayStatus(c, sentInDcBillIds)}
                    </p>
                  </article>
                );
              })}
            </div>

            {/* Full Desktop Grid Table with Sticky First Column & Scroll Shadow Cue */}
            <div
              className={`overflow-x-auto relative ${
                registerViewMode === 'cards'
                  ? 'hidden print:block'
                  : registerViewMode === 'grid'
                    ? 'block'
                    : 'hidden sm:block print:block'
              }`}
            >
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                    <th className="no-print py-2 px-2.5 w-8">
                      <input
                        type="checkbox"
                        aria-label="Select all filtered bills"
                        checked={allFilteredSelected}
                        onChange={toggleSelectAllFiltered}
                        className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                      />
                    </th>
                    <th className="sticky left-0 z-10 bg-slate-50 py-2 px-2.5 shadow-[3px_0_6px_-2px_rgba(15,23,42,0.08)] whitespace-nowrap">
                      IP / Bill No.
                    </th>
                    <th className="py-2 px-2.5 whitespace-nowrap">Date</th>
                    <th className="py-2 px-2.5 min-w-[160px]">
                      Insured Person
                    </th>
                    <th className="py-2 px-2.5 whitespace-nowrap">Bill Type</th>
                    <th className="py-2 px-2.5 text-right whitespace-nowrap">
                      Claim (Rs.)
                    </th>
                    <th className="py-2 px-2.5 text-right whitespace-nowrap">
                      Approved (Rs.)
                    </th>
                    <th className="py-2 px-2.5 min-w-[180px]">Bank Details</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">
                      Workflow Dates
                    </th>
                    <th className="py-2 px-2.5 whitespace-nowrap">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((c) => {
                    const linked = bankMap[c.ipKey];
                    const isChecked = selectedIds.has(c.id);
                    const stickyBg = isChecked ? 'bg-slate-100' : 'bg-white';
                    const accNo =
                      linked?.accountNumber || c.accountNumber || '—';
                    const bName = linked?.bankName || c.bankName || '—';
                    const brName = linked?.branchName || c.branchName || '';
                    const ifsc = linked?.ifscCode || c.ifscCode || '—';
                    const micr = linked?.micrCode || c.micrCode || '';
                    return (
                      <tr
                        key={c.id}
                        onClick={() => onSelectClaim(c.id)}
                        className={`cursor-pointer align-top ${
                          isChecked
                            ? 'bg-slate-100/80 hover:bg-slate-100'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <td
                          className="no-print py-2 px-2.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            aria-label={`Select bill ${c.serialNumber}`}
                            checked={isChecked}
                            onChange={() => toggleRowSelection(c.id)}
                            className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                          />
                        </td>
                        <td
                          className={`sticky left-0 z-10 ${stickyBg} py-2 px-2.5 shadow-[3px_0_6px_-2px_rgba(15,23,42,0.08)] whitespace-nowrap`}
                        >
                          <div className="font-semibold text-teal-700 tabular-nums leading-tight">
                            {c.serialNumber}
                          </div>
                          <div className="text-[11px] text-slate-500 tabular-nums leading-tight">
                            {c.insuredNumber || '—'}
                          </div>
                        </td>
                        <td className="py-2 px-2.5 text-slate-700 whitespace-nowrap tabular-nums">
                          {c.receivedDate}
                        </td>
                        <td className="py-2 px-2.5">
                          <div className="font-medium text-slate-900 leading-tight">
                            {c.insuredFullName}
                          </div>
                          <div className="text-[11px] text-slate-500 leading-tight mt-0.5 tabular-nums">
                            {c.patientRelation || 'Self'} ·{' '}
                            {c.mobileNumber || '—'}
                          </div>
                        </td>
                        <td className="py-2 px-2.5 text-slate-800 whitespace-nowrap">
                          {c.billType || 'Medicine'}
                        </td>
                        <td className="py-2 px-2.5 text-right text-slate-900 font-mono whitespace-nowrap tabular-nums">
                          {formatRs(c.claimedAmount)}
                        </td>
                        <td className="py-2 px-2.5 text-right text-emerald-700 font-mono whitespace-nowrap tabular-nums">
                          {formatRs(c.approvedAmount)}
                        </td>
                        <td className="py-2 px-2.5">
                          <div className="font-mono font-medium text-slate-900 leading-tight tabular-nums">
                            {accNo}
                          </div>
                          <div className="text-[11px] text-slate-600 leading-tight mt-0.5">
                            {bName}
                            {brName ? ` · ${brName}` : ''}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 leading-tight tabular-nums">
                            IFSC: {ifsc}
                            {micr ? ` · MICR: ${micr}` : ''}
                          </div>
                        </td>
                        <td className="py-2 px-2.5 whitespace-nowrap tabular-nums">
                          {(() => {
                            const ms = parseMsSanction(c);
                            const hasAny =
                              c.sentToCaseworkAtIso ||
                              c.sentToVerifyAtIso ||
                              c.sentToDcBillAtIso ||
                              c.sentToStatementAtIso ||
                              c.forwardedToPaymentAtIso ||
                              c.objectionRaisedAtIso ||
                              c.objectionResolvedAtIso ||
                              ms?.sentDateIso ||
                              ms?.returnDateIso ||
                              c.settledAtIso ||
                              c.amountSanctionedDate ||
                              c.rejectedAtIso;
                            if (!hasAny) return '—';
                            return (
                              <div className="space-y-0.5 text-[11px] leading-tight">
                                {c.sentToCaseworkAtIso && (
                                  <div className="text-slate-600">
                                    Sent:{' '}
                                    {formatIsoTimestampDdMmYyyy(
                                      c.sentToCaseworkAtIso
                                    )}
                                  </div>
                                )}
                                {c.sentToVerifyAtIso && (
                                  <div className="text-sky-700">
                                    Verify:{' '}
                                    {formatIsoTimestampDdMmYyyy(
                                      c.sentToVerifyAtIso
                                    )}
                                  </div>
                                )}
                                {ms?.sentDateIso && (
                                  <div className="text-violet-700">
                                    MS Sent:{' '}
                                    {formatIsoDdMmYyyy(ms.sentDateIso)}
                                  </div>
                                )}
                                {ms?.returnDateIso && (
                                  <div
                                    className={
                                      ms.status === 'objection'
                                        ? 'text-rose-700 font-semibold'
                                        : 'text-violet-800 font-semibold'
                                    }
                                  >
                                    {ms.status === 'objection'
                                      ? 'MS Obj'
                                      : 'MS Appr'}
                                    : {formatIsoDdMmYyyy(ms.returnDateIso)}
                                  </div>
                                )}
                                {c.sentToDcBillAtIso && (
                                  <div className="text-teal-700">
                                    DC:{' '}
                                    {formatIsoTimestampDdMmYyyy(
                                      c.sentToDcBillAtIso
                                    )}
                                  </div>
                                )}
                                {c.sentToStatementAtIso && (
                                  <div className="text-indigo-700">
                                    Stmt:{' '}
                                    {formatIsoTimestampDdMmYyyy(
                                      c.sentToStatementAtIso
                                    )}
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
                                {(c.settledAtIso || c.amountSanctionedDate) && (
                                  <div className="text-emerald-800 font-semibold">
                                    Settled:{' '}
                                    {c.amountSanctionedDate
                                      ? /^\d{4}-\d{2}-\d{2}$/.test(
                                          c.amountSanctionedDate
                                        )
                                        ? isoToDdMmYyyy(c.amountSanctionedDate)
                                        : c.amountSanctionedDate
                                      : formatIsoTimestampDdMmYyyy(
                                          c.settledAtIso
                                        )}
                                  </div>
                                )}
                                {c.objectionRaisedAtIso && (
                                  <div
                                    className="text-rose-700 font-semibold"
                                    title={c.objectionReason || 'Objection raised'}
                                  >
                                    Obj:{' '}
                                    {formatIsoTimestampDdMmYyyy(
                                      c.objectionRaisedAtIso
                                    )}
                                  </div>
                                )}
                                {c.objectionResolvedAtIso && (
                                  <div className="text-amber-700">
                                    Obj Clr:{' '}
                                    {formatIsoTimestampDdMmYyyy(
                                      c.objectionResolvedAtIso
                                    )}
                                  </div>
                                )}
                                {c.rejectedAtIso && (
                                  <div className="text-rose-800 font-semibold">
                                    Rej:{' '}
                                    {formatIsoTimestampDdMmYyyy(
                                      c.rejectedAtIso
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </td>
                        <td
                          className={`py-2 px-2.5 whitespace-nowrap ${
                            c.isObjected
                              ? 'text-rose-700 font-semibold'
                              : 'text-slate-700'
                          }`}
                        >
                          {getClaimDisplayStatus(c, sentInDcBillIds)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
        </>
      )}

      {showReceivedList && (
        <section className="no-print bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
            <div className="min-w-0">
              <h2 className="text-xs sm:text-sm font-semibold text-slate-900">
                Received Persons &amp; Bills List
              </h2>
              <p className="text-[11px] text-slate-500">
                All received insured persons &amp; bills matching the current
                filter with routing (Case Worker / Pharmacy Officer), bank
                details, and Print option.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono text-slate-500">
                {filtered.length} bill{filtered.length === 1 ? '' : 's'}
              </span>
              <button
                type="button"
                onClick={() => setShowReceivedListPrint(true)}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print ({paperSize.toUpperCase()})</span>
              </button>
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No received bills match the active filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50/70 border-b border-slate-200 text-slate-600 font-medium">
                    <th className="py-2 px-3 text-center">#</th>
                    <th className="py-2 px-3">S.No</th>
                    <th className="py-2 px-3">Date</th>
                    <th className="py-2 px-3">Insured Person (IP)</th>
                    <th className="py-2 px-3">IP Number</th>
                    <th className="py-2 px-3">Bill Type / Rel.</th>
                    <th className="py-2 px-3">Bank Details</th>
                    <th className="py-2 px-3 text-right">Claim (Rs.)</th>
                    <th className="py-2 px-3">Routing</th>
                    <th className="py-2 px-3 whitespace-nowrap">
                      Workflow Dates
                    </th>
                    <th className="py-2 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((c, idx) => {
                    const linked = bankMap[c.ipKey];
                    const accNo =
                      linked?.accountNumber || c.accountNumber || '—';
                    const bName = linked?.bankName || c.bankName || '—';
                    const ifsc = linked?.ifscCode || c.ifscCode || '—';
                    return (
                      <tr
                        key={`rep-rp-${c.id}`}
                        onClick={() => onSelectClaim(c.id)}
                        className="hover:bg-slate-50 cursor-pointer"
                      >
                        <td className="py-2 px-3 text-center font-mono text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-3 font-mono font-semibold text-teal-800 whitespace-nowrap">
                          {c.serialNumber}
                        </td>
                        <td className="py-2 px-3 font-mono text-slate-700 whitespace-nowrap">
                          {c.receivedDate}
                        </td>
                        <td className="py-2 px-3">
                          <div className="font-medium text-slate-900">
                            {c.insuredFullName}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {c.mobileNumber || '—'}
                          </div>
                        </td>
                        <td className="py-2 px-3 font-mono text-slate-900 whitespace-nowrap">
                          {c.insuredNumber}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          <div className="text-slate-800">
                            {c.billType || 'Medicine'}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {c.patientRelation || 'Self'}
                          </div>
                        </td>
                        <td className="py-2 px-3 text-[11px]">
                          <div className="font-mono font-semibold text-slate-900">
                            {accNo}
                          </div>
                          <div className="text-slate-600">
                            {bName} · <span className="font-mono">{ifsc}</span>
                          </div>
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-medium text-slate-900 whitespace-nowrap">
                          {formatRs(c.claimedAmount)}
                        </td>
                        <td className="py-2 px-3 text-[11px] text-slate-700 whitespace-nowrap">
                          {getRoutingLabel(c)}
                        </td>
                        <td className="py-2 px-3 font-mono text-[11px] whitespace-nowrap">
                          {(() => {
                            const ms = parseMsSanction(c);
                            const hasAny =
                              c.sentToCaseworkAtIso ||
                              c.sentToVerifyAtIso ||
                              c.sentToDcBillAtIso ||
                              c.sentToStatementAtIso ||
                              c.forwardedToPaymentAtIso ||
                              c.objectionRaisedAtIso ||
                              c.objectionResolvedAtIso ||
                              ms?.sentDateIso ||
                              ms?.returnDateIso ||
                              c.settledAtIso ||
                              c.amountSanctionedDate ||
                              c.rejectedAtIso;
                            if (!hasAny) return '—';
                            return (
                              <div className="space-y-0.5">
                                {c.sentToCaseworkAtIso && (
                                  <div className="text-slate-600">
                                    Sent:{' '}
                                    {formatIsoTimestampDdMmYyyy(
                                      c.sentToCaseworkAtIso
                                    )}
                                  </div>
                                )}
                                {c.sentToVerifyAtIso && (
                                  <div className="text-sky-700">
                                    Verify:{' '}
                                    {formatIsoTimestampDdMmYyyy(
                                      c.sentToVerifyAtIso
                                    )}
                                  </div>
                                )}
                                {ms?.sentDateIso && (
                                  <div className="text-violet-700">
                                    MS Sent:{' '}
                                    {formatIsoDdMmYyyy(ms.sentDateIso)}
                                  </div>
                                )}
                                {ms?.returnDateIso && (
                                  <div
                                    className={
                                      ms.status === 'objection'
                                        ? 'text-rose-700 font-semibold'
                                        : 'text-violet-800 font-semibold'
                                    }
                                  >
                                    {ms.status === 'objection'
                                      ? 'MS Obj'
                                      : 'MS Appr'}
                                    : {formatIsoDdMmYyyy(ms.returnDateIso)}
                                  </div>
                                )}
                                {c.sentToDcBillAtIso && (
                                  <div className="text-teal-700">
                                    DC:{' '}
                                    {formatIsoTimestampDdMmYyyy(
                                      c.sentToDcBillAtIso
                                    )}
                                  </div>
                                )}
                                {c.sentToStatementAtIso && (
                                  <div className="text-indigo-700">
                                    Stmt:{' '}
                                    {formatIsoTimestampDdMmYyyy(
                                      c.sentToStatementAtIso
                                    )}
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
                                {(c.settledAtIso || c.amountSanctionedDate) && (
                                  <div className="text-emerald-800 font-semibold">
                                    Settled:{' '}
                                    {c.amountSanctionedDate
                                      ? /^\d{4}-\d{2}-\d{2}$/.test(
                                          c.amountSanctionedDate
                                        )
                                        ? isoToDdMmYyyy(c.amountSanctionedDate)
                                        : c.amountSanctionedDate
                                      : formatIsoTimestampDdMmYyyy(
                                          c.settledAtIso
                                        )}
                                  </div>
                                )}
                                {c.objectionRaisedAtIso && (
                                  <div
                                    className="text-rose-700 font-semibold"
                                    title={c.objectionReason || 'Objection raised'}
                                  >
                                    Obj:{' '}
                                    {formatIsoTimestampDdMmYyyy(
                                      c.objectionRaisedAtIso
                                    )}
                                  </div>
                                )}
                                {c.objectionResolvedAtIso && (
                                  <div className="text-amber-700">
                                    Obj Clr:{' '}
                                    {formatIsoTimestampDdMmYyyy(
                                      c.objectionResolvedAtIso
                                    )}
                                  </div>
                                )}
                                {c.rejectedAtIso && (
                                  <div className="text-rose-800 font-semibold">
                                    Rej:{' '}
                                    {formatIsoTimestampDdMmYyyy(
                                      c.rejectedAtIso
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </td>
                        <td
                          className={`py-2 px-3 whitespace-nowrap ${
                            c.isObjected
                              ? 'text-rose-700 font-semibold'
                              : 'text-slate-700'
                          }`}
                        >
                          {getClaimDisplayStatus(c, sentInDcBillIds)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {showReceivedListPrint && (
        <ReceivedPersonsPrintModal
          claims={filtered}
          bankMap={bankMap}
          title="Received Persons & Bills List"
          periodLabel={periodLabel}
          initialPaperSize={paperSize}
          initialOrientation={orientation}
          onClose={() => setShowReceivedListPrint(false)}
        />
      )}

      {openedDcBill && actor && (() => {
        const includedIds =
          parseIncludedClaimIds(openedDcBill.includedClaimIdsJson) || [];
        const overLimitClaim = includedIds
          .map((id) => claimById.get(id))
          .find(
            (c): c is ReimbursementClaim =>
              Boolean(c) &&
              ((c!.claimedAmount || 0) > 10000 ||
                (c!.approvedAmount || 0) > 10000)
          );
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Saved DC Bill ${openedDcBill.dcBillNumber}`}
            className="no-print fixed inset-0 z-50 bg-slate-900/60 overflow-y-auto p-3 sm:p-6"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setOpenedDcBill(null);
              }
            }}
          >
            <div className="max-w-[1280px] mx-auto bg-slate-50 rounded-xl shadow-2xl border border-slate-300 p-4 sm:p-5">
              <React.Suspense
                fallback={
                  <div className="py-12 text-center text-xs text-slate-500">
                    Loading DC Bill...
                  </div>
                }
              >
                <LazyPharmacistCaseWorkView
                  key={openedDcBill.id}
                  claims={claims}
                  bankMap={bankMap}
                  loading={false}
                  actor={actor}
                  onSelectClaim={onSelectClaim}
                  onNewBill={onNewBill || (() => {})}
                  onCaseMutated={() => {
                    setDcLocalTick((t) => t + 1);
                    onDcBillMutated?.();
                  }}
                  focusClaim={overLimitClaim}
                  initialDcBill={openedDcBill}
                  initialSavedBills={savedDcBills}
                  onCloseFocus={() => {
                    setOpenedDcBill(null);
                    setDcLocalTick((t) => t + 1);
                  }}
                />
              </React.Suspense>
            </div>
          </div>
        );
      })()}

      {printModalConfig && (
        <ReportSheetModal
          claims={activeReportClaims}
          bankMap={bankMap}
          periodLabel={periodLabel}
          selectionLabel={selectionLabel}
          reportTitle={printModalConfig.title}
          initialPaperSize={paperSize}
          initialOrientation={orientation}
          initialDuplexEdge={duplexEdge}
          initialSections={printModalConfig.sections}
          sentInDcBillIds={sentInDcBillIds}
          yearEndSummary={yearEndSummary}
          autoPrint={printModalConfig.autoPrint}
          onClose={() => setPrintModalConfig(null)}
        />
      )}
    </div>
  );
};
