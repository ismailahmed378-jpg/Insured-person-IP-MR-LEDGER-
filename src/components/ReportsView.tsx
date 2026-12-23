import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  LayoutGrid,
  Printer,
  Table2,
} from 'lucide-react';
import { useConfirm } from '../contexts/ConfirmContext';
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
  isoToDdMmYyyy,
  OFFICE_INFO,
  ReimbursementClaim,
  StaffPublic,
  STATUS_LABELS,
} from '../types/claims';
import { buildNormalizedLedger } from '../utils/ledgerStore';
import { DuplexEdgeOption } from '../utils/printLayout';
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

type ReportMode = 'date_wise' | 'month_wise' | 'year_wise';
type ReportSectionTab =
  | 'bill_receive'
  | 'received_list'
  | 'ip_bill_book'
  | 'ip_bill_book_printed'
  | 'dc_bills'
  | 'grievance'
  | 'objection'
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
  const {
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
  const [statusFilter, setStatusFilter] = useState<
    'all' | ClaimStatus | 'objected' | 'forwarded_to_payment'
  >('all');
  const [billTypeFilter, setBillTypeFilter] = useState<'all' | BillType>('all');
  const [slabFilter, setSlabFilter] = useState<'all' | 'above_10000' | 'below_10000'>('all');
  const [quickFilter, setQuickFilter] = useState<'all' | 'above_10k' | 'below_10k' | 'missing_utr' | 'test_zero'>('all');
  const [registerViewMode, setRegisterViewMode] = useState<'auto' | 'cards' | 'grid'>('auto');
  const [search, setSearch] = useState('');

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

  useEffect(() => {
    if (!canViewDcBills) {
      setSavedDcBills([]);
      setDcBillsError(null);
      return;
    }
    let cancelled = false;
    setDcBillsLoading(true);
    setDcBillsError(null);
    fetchDcBills()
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
  }, [canViewDcBills, refreshTick, dcLocalTick]);

  useEffect(() => {
    if (!canViewDcBills) {
      setIpBillBookPrints([]);
      return;
    }
    let cancelled = false;
    setIpBillBookPrintsLoading(true);
    fetchIpBillBookPrints({ forceRefresh: ipBillBookPrintTick > 0 })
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
  }, [canViewDcBills, refreshTick, dcLocalTick, ipBillBookPrintTick]);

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
    let claimed = 0;
    let approved = 0;
    let disallowed = 0;
    let certifiedCount = 0;
    for (const c of activeReportClaims) {
      claimed += c.claimedAmount || 0;
      approved += c.approvedAmount || 0;
      disallowed += c.disallowedAmount || 0;
      if (c.isCertified || isClaimSentForPayment(c, sentInDcBillIds)) {
        certifiedCount += 1;
      }
    }
    return { claimed, approved, disallowed, certifiedCount };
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
      <nav
        aria-label="Report Sections"
        className="no-print bg-white border border-slate-200 rounded-xl p-1 flex items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <button
          type="button"
          onClick={() => setActiveSection('bill_receive')}
          title="MIS REPORT"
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
          title="Received Persons & Bills"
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
                        : activeSection === 'all'
                          ? 'All Office Reports'
                          : 'MIS REPORT'}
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
                        : 'Filter Date-wise, Month-wise, or Year-wise and export with full IP bank columns.'}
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
                  Print / PDF (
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
                <span>Excel</span>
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
                ['date_wise', 'Date-wise'],
                ['month_wise', 'Month-wise'],
                ['year_wise', 'Year-wise'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setReportMode(mode)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  reportMode === mode
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <span className="text-[11px] font-medium text-teal-800">
            Active Period: {periodLabel}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 sm:gap-2.5 pt-2 border-t border-slate-100">
          {reportMode === 'date_wise' && (
            <>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                  From Date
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
                  To Date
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
                Select Month &amp; Year
              </label>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
              />
            </div>
          )}

          {reportMode === 'year_wise' && (
            <>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                  Year Grouping
                </label>
                <select
                  value={yearType}
                  onChange={(e) =>
                    setYearType(e.target.value as 'fy' | 'calendar')
                  }
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="fy">Financial Year (Apr–Mar)</option>
                  <option value="calendar">Calendar Year (Jan–Dec)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                  {yearType === 'fy' ? 'Financial Year' : 'Calendar Year'}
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
              Bill Type
            </label>
            <select
              value={billTypeFilter}
              onChange={(e) =>
                setBillTypeFilter(e.target.value as 'all' | BillType)
              }
              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">All Bill Types</option>
              {BILL_TYPE_OPTIONS.map((bt) => (
                <option key={bt} value={bt}>
                  {bt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
              Claim Status
            </label>
            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(
                  e.target.value as
                    | 'all'
                    | ClaimStatus
                    | 'objected'
                    | 'forwarded_to_payment'
                )
              }
              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">All Statuses</option>
              <option value="received">{STATUS_LABELS.received}</option>
              <option value="under_review">{STATUS_LABELS.under_review}</option>
              <option value="objected">Objection (Returned to BILL RECEIVE)</option>
              <option value="forwarded_to_payment">Forwarded to Payment</option>
              <option value="statement_ready">{STATUS_LABELS.statement_ready}</option>
              <option value="settled">{STATUS_LABELS.settled}</option>
              <option value="rejected">{STATUS_LABELS.rejected}</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
              Search S.No / IP / Bank
            </label>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="S.No, IP Number, Name..."
              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
            />
          </div>
        </div>

      </div>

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
              <span>Print Register ({activeReportClaims.length})</span>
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
                    ? 'bg-[#0F3D5E] text-white'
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
                    ? 'bg-[#0F3D5E] text-white'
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
                    ? 'bg-[#0F3D5E] text-white border-[#0F3D5E]'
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
                    className="bg-white border border-slate-200 rounded-xl p-3 space-y-1.5 cursor-pointer hover:border-[#0F3D5E]/40 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#0F3D5E] tabular-nums">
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
                        className="rounded border-slate-300 text-[#0F3D5E] focus:ring-[#0F3D5E]"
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
                            className="rounded border-slate-300 text-[#0F3D5E] focus:ring-[#0F3D5E]"
                          />
                        </td>
                        <td
                          className={`sticky left-0 z-10 ${stickyBg} py-2 px-2.5 shadow-[3px_0_6px_-2px_rgba(15,23,42,0.08)] whitespace-nowrap`}
                        >
                          <div className="font-semibold text-[#0F3D5E] tabular-nums leading-tight">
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
                          {c.sentToVerifyAtIso ||
                          c.sentToDcBillAtIso ||
                          c.sentToStatementAtIso ||
                          c.forwardedToPaymentAtIso ||
                          c.objectionRaisedAtIso ? (
                            <div className="space-y-0.5 text-[11px] leading-tight">
                              {c.sentToVerifyAtIso && (
                                <div className="text-sky-700">
                                  Verify:{' '}
                                  {formatIsoTimestampDdMmYyyy(c.sentToVerifyAtIso)}
                                </div>
                              )}
                              {c.sentToDcBillAtIso && (
                                <div className="text-[#0F3D5E]">
                                  DC:{' '}
                                  {formatIsoTimestampDdMmYyyy(c.sentToDcBillAtIso)}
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
                            </div>
                          ) : (
                            '—'
                          )}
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
                          {c.sentToVerifyAtIso ||
                          c.sentToDcBillAtIso ||
                          c.sentToStatementAtIso ||
                          c.forwardedToPaymentAtIso ||
                          c.objectionRaisedAtIso ? (
                            <div className="space-y-0.5">
                              {c.sentToVerifyAtIso && (
                                <div className="text-sky-700">
                                  Verify:{' '}
                                  {formatIsoTimestampDdMmYyyy(
                                    c.sentToVerifyAtIso
                                  )}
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
                            </div>
                          ) : (
                            '—'
                          )}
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
          autoPrint={printModalConfig.autoPrint}
          onClose={() => setPrintModalConfig(null)}
        />
      )}
    </div>
  );
};
