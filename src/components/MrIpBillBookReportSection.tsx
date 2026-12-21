import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Eye,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Printer,
  RotateCcw,
  X,
} from 'lucide-react';
import { useConfirm } from '../contexts/ConfirmContext';
import { useLiveCalendar } from '../hooks/useLiveCalendar';
import {
  parseDcRows,
  parseIncludedClaimIds,
  parseSettlementDetails,
} from '../services/dcBillService';
import {
  deleteIpBillBookPrint,
  IpBillBookPrintRecord,
  IpBillBookSnapshotGroup,
  parseIpBillBookGroups,
  parseIpBillBookIdList,
  saveIpBillBookPrint,
} from '../services/ipBillBookPrintService';
import { fetchPaymentPrints } from '../services/paymentPrintService';
import {
  OrientationOption,
  PaperSizeOption,
} from '../services/reportExportService';
import {
  DcBillRecord,
  DcBillRowState,
  formatDdMmYyyy,
  formatFinancialYearShort,
  formatIsoTimestampDdMmYyyy,
  formatRs,
  getFinancialYearDateRange,
  getFinancialYearOptions,
  IpBankAccount,
  isoToDdMmYyyy,
  OFFICE_INFO,
  PaymentPrintRecord,
  ReimbursementClaim,
  StaffPublic,
} from '../types/claims';
import { KANNADA_OFFICE_INFO } from '../utils/nudiKannada';
import {
  buildPrintPageStyle,
  DUPLEX_EDGE_OPTIONS,
  DuplexEdgeOption,
  getDuplexEdgeLabel,
  getPrintSheetScale,
  PRINT_CELL_WRAP,
  PRINT_NUM_WRAP,
} from '../utils/printLayout';

interface MrIpBillBookReportSectionProps {
  savedDcBills: DcBillRecord[];
  filteredDcBills: DcBillRecord[];
  claims: ReimbursementClaim[];
  bankMap: Record<string, IpBankAccount>;
  dcBillsLoading: boolean;
  dcBillsError: string | null;
  showAllDcBills: boolean;
  onToggleShowAll: () => void;
  onRetryLoad: () => void;
  onOpenSavedDcBill: (bill: DcBillRecord) => void;
  onSelectClaim: (claimId: string) => void;
  paperSize: PaperSizeOption;
  orientation: OrientationOption;
  periodLabel: string;
  search: string;
  refreshTick?: number;
  actor?: StaffPublic;
  mode?: 'pending' | 'printed';
  printedRecords?: IpBillBookPrintRecord[];
  printedLoading?: boolean;
  onPrintedRecordsChanged?: () => void;
  onViewPrintedTab?: () => void;
}

type SlabFilter = 'all' | 'above_10000' | 'below_10000';

interface LedgerRow {
  rowKey: string;
  fyKey: string;
  sNo: string; // Continuous 01, 02, ... per financial year
  sNoNumeric: number;
  claimId: string;
  billId: string;
  dcBillNumber: string;
  dcBillDate: string; // DD-MM-YYYY
  billReceiveNo: string; // Serial number auto-fetched from Bill Receive
  billReceivedDate: string; // DD-MM-YYYY
  mobileNumber: string;
  insuredPersonName: string;
  insuranceNumber: string;
  relativeToIp: string;
  billType: string;
  claimedAmount: number;
  sanctionedAmount: number;
  sendForPaymentDate: string; // DD-MM-YYYY or '—'
  bankName: string;
  branchName: string;
  paymentUtrNo: string;
  paymentDate: string; // DD-MM-YYYY or '—'
  isAbove10k: boolean;
}

interface DcBillLedgerGroup {
  bill: DcBillRecord;
  fyKey: string;
  dcBillNumber: string;
  dcBillDate: string; // DD-MM-YYYY
  totalBillCount: number; // total bills in this DC Bill (matching user example e.g. 5 bills)
  rows: LedgerRow[];
  subtotalClaimed: number;
  subtotalSanctioned: number;
}

function parseNumeric(raw?: string): number {
  if (!raw) return 0;
  const cleaned = String(raw).replace(/,/g, '').trim();
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function formatAnyDateDdMmYyyy(raw?: string): string {
  const val = (raw || '').trim();
  if (!val) return '—';
  if (/^\d{4}-\d{2}-\d{2}/.test(val)) {
    return isoToDdMmYyyy(val.slice(0, 10));
  }
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(val)) {
    return val.replace(/\//g, '-');
  }
  return val;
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

function getRowBillTypes(
  row: DcBillRowState | undefined,
  claim: ReimbursementClaim | undefined
): string {
  const types: string[] = [];
  const mainType = (row?.billTypeOverride || claim?.billType || 'Medicine').trim();
  if (mainType) types.push(mainType);
  if (row && Array.isArray(row.extraLines)) {
    for (const ln of row.extraLines) {
      const t = (ln.billType || '').trim();
      if (t && !types.includes(t)) {
        types.push(t);
      }
    }
  }
  return types.length > 0 ? types.join(', ') : 'Medicine';
}

function getFySortKey(bill: DcBillRecord): string {
  const raw = (bill.financialYearShort || '').trim();
  if (raw) return raw;
  const dm = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec((bill.billDate || '').trim());
  if (dm) {
    const month = Number(dm[2]);
    const year = Number(dm[3]);
    const startYear = month >= 4 ? year : year - 1;
    const endShort = String((startYear + 1) % 100).padStart(2, '0');
    return `${startYear}-${endShort}`;
  }
  return 'Unknown';
}

function sortDcBillsChronologically(list: DcBillRecord[]): DcBillRecord[] {
  return [...list].sort((a, b) => {
    const fyA = getFySortKey(a);
    const fyB = getFySortKey(b);
    if (fyA !== fyB) return fyA.localeCompare(fyB);
    const seqDiff = (a.dcBillSeq || 0) - (b.dcBillSeq || 0);
    if (seqDiff !== 0) return seqDiff;
    return (a.dcBillNumber || '').localeCompare(b.dcBillNumber || '', undefined, {
      numeric: true,
    });
  });
}

function isBillAbove10k(b: DcBillRecord): boolean {
  return (
    (b.grossSanctionTotal || 0) > 10000 ||
    (b.totalClaimedAmount || 0) > 10000
  );
}

function formatBillCountLabel(count: number): string {
  return `${count} ${count === 1 ? 'Bill' : 'Bills'}`;
}

function getFyStartYear(fyKey: string): string {
  const m = /^(\d{4})/.exec((fyKey || '').trim());
  return m ? m[1] : '';
}

function formatFyStartLabelKn(fyKey: string, fallbackFy: string): string {
  const clean = formatFinancialYearShort(fyKey);
  const range = getFinancialYearDateRange(clean);
  if (!range) {
    return `ಆರ್ಥಿಕ ವರ್ಷ / Financial Year: ${clean || fallbackFy}`;
  }
  return `ಆರ್ಥಿಕ ವರ್ಷ / Financial Year: ${range.fyShort} (${range.startDate} to ${range.endDate})`;
}

function formatFyStartLabelEn(fyKey: string, fallbackFy: string): string {
  const clean = formatFinancialYearShort(fyKey);
  const range = getFinancialYearDateRange(clean);
  if (!range) {
    return `Financial Year: ${clean || fallbackFy}`;
  }
  return `Financial Year: ${range.fyShort} (${range.startDate} to ${range.endDate})`;
}

function toSnapshotGroup(grp: DcBillLedgerGroup): IpBillBookSnapshotGroup {
  return {
    billId: grp.bill.id,
    fyKey: grp.fyKey,
    dcBillNumber: grp.dcBillNumber,
    dcBillDate: grp.dcBillDate,
    totalBillCount: grp.totalBillCount,
    rows: grp.rows,
    subtotalClaimed: grp.subtotalClaimed,
    subtotalSanctioned: grp.subtotalSanctioned,
  };
}

function fromSnapshotGroup(
  snap: IpBillBookSnapshotGroup,
  billById: Map<string, DcBillRecord>
): DcBillLedgerGroup {
  const fallbackBill =
    billById.get(snap.billId) ||
    ({
      id: snap.billId,
      dcBillNumber: snap.dcBillNumber,
      billDate: snap.dcBillDate,
      financialYearShort: snap.fyKey,
    } as DcBillRecord);
  return {
    bill: fallbackBill,
    fyKey: snap.fyKey,
    dcBillNumber: snap.dcBillNumber,
    dcBillDate: snap.dcBillDate,
    totalBillCount: snap.totalBillCount || snap.rows.length,
    rows: snap.rows,
    subtotalClaimed: snap.subtotalClaimed,
    subtotalSanctioned: snap.subtotalSanctioned,
  };
}

export const MrIpBillBookReportSection: React.FC<
  MrIpBillBookReportSectionProps
> = ({
  savedDcBills,
  filteredDcBills,
  claims,
  bankMap,
  dcBillsLoading,
  dcBillsError,
  showAllDcBills,
  onToggleShowAll,
  onRetryLoad,
  onOpenSavedDcBill,
  onSelectClaim,
  paperSize,
  orientation,
  periodLabel,
  search,
  refreshTick = 0,
  actor,
  mode = 'pending',
  printedRecords = [],
  printedLoading = false,
  onPrintedRecordsChanged,
  onViewPrintedTab,
}) => {
  const isPrintedMode = mode === 'printed';
  const confirmAction = useConfirm();
  const { currentFyShort } = useLiveCalendar();
  const [slabFilter, setSlabFilter] = useState<SlabFilter>('all');
  const [fyFilter, setFyFilter] = useState<string>('all');
  const [paymentPrints, setPaymentPrints] = useState<PaymentPrintRecord[]>([]);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [savingPrint, setSavingPrint] = useState(false);
  const [deletingPrintId, setDeletingPrintId] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [printSuccessNotice, setPrintSuccessNotice] = useState<string | null>(null);
  const [showPrintPreview, setShowPrintPreview] = useState(false);
  const [selectedPrintedRecord, setSelectedPrintedRecord] =
    useState<IpBillBookPrintRecord | null>(null);
  const [activeSnapshotGroups, setActiveSnapshotGroups] =
    useState<DcBillLedgerGroup[] | null>(null);
  const [printPaperSize, setPrintPaperSize] =
    useState<PaperSizeOption>(paperSize);
  const [printOrientation, setPrintOrientation] =
    useState<OrientationOption>(orientation);
  const [duplexEdge, setDuplexEdge] = useState<DuplexEdgeOption>('none');
  const pageStyleRef = useRef<HTMLStyleElement | null>(null);

  useEffect(() => {
    setPrintPaperSize(paperSize);
  }, [paperSize]);

  useEffect(() => {
    setPrintOrientation(orientation);
  }, [orientation]);

  // Load saved payment prints once (non-blocking) to auto-fetch Send for Payment dates
  useEffect(() => {
    let cancelled = false;
    fetchPaymentPrints()
      .then((list) => {
        if (!cancelled) setPaymentPrints(list);
      })
      .catch(() => {
        // Non-blocking: claim.forwardedToPaymentAtIso still populates send-for-payment dates
      });
    return () => {
      cancelled = true;
    };
  }, [refreshTick]);

  // Allow Escape to close Print Preview modal
  useEffect(() => {
    if (!showPrintPreview) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveSnapshotGroups(null);
        setShowPrintPreview(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [showPrintPreview]);

  const claimById = useMemo(() => {
    const map = new Map<string, ReimbursementClaim>();
    for (const c of claims) map.set(c.id, c);
    return map;
  }, [claims]);

  const billById = useMemo(() => {
    const map = new Map<string, DcBillRecord>();
    for (const b of savedDcBills) map.set(b.id, b);
    return map;
  }, [savedDcBills]);

  const printedDcBillIds = useMemo(() => {
    const ids = new Set<string>();
    for (const rec of printedRecords) {
      for (const id of parseIpBillBookIdList(rec.includedDcBillIdsJson)) {
        ids.add(id);
      }
    }
    return ids;
  }, [printedRecords]);

  // Lookup maps from Payment Annexures for Send for Payment date auto-fetch
  const paymentDateLookups = useMemo(() => {
    const byClaimId = new Map<string, string>();
    const byDcBillId = new Map<string, string>();
    // Sort oldest -> newest so latest recorded date stays current
    const ordered = [...paymentPrints].sort((a, b) =>
      String(a.printedAtIso || '').localeCompare(String(b.printedAtIso || ''))
    );
    for (const p of ordered) {
      const dateStr = formatIsoTimestampDdMmYyyy(p.printedAtIso || p.letterDate);
      if (!dateStr || dateStr === '—') continue;
      try {
        const dcIds = JSON.parse(p.includedDcBillIdsJson);
        if (Array.isArray(dcIds)) {
          for (const id of dcIds) {
            if (typeof id === 'string' && id) byDcBillId.set(id, dateStr);
          }
        }
      } catch {
        // ignore malformed json
      }
      try {
        const cIds = JSON.parse(p.includedClaimIdsJson);
        if (Array.isArray(cIds)) {
          for (const id of cIds) {
            if (typeof id === 'string' && id) byClaimId.set(id, dateStr);
          }
        }
      } catch {
        // ignore malformed json
      }
    }
    return { byClaimId, byDcBillId };
  }, [paymentPrints]);

  // 20-year Financial Year options (2026-27 to 2045-46) plus any FY from saved DC bills
  const availableFys = useMemo(() => {
    return getFinancialYearOptions([
      currentFyShort,
      ...savedDcBills.map((b) => getFySortKey(b)),
    ]);
  }, [savedDcBills, currentFyShort]);

  /**
   * Build canonical FY-continuous ledger numbering across ALL saved DC Bills:
   * 01/2026-27 (5 bills) => S.No 01..05
   * 02/2026-27 (4 bills) => S.No 06..09
   * Resets to 01 at the start of each new Financial Year!
   */
  const canonicalGroups = useMemo<DcBillLedgerGroup[]>(() => {
    const sorted = sortDcBillsChronologically(savedDcBills);
    const fyCounters = new Map<string, number>();
    const groups: DcBillLedgerGroup[] = [];

    for (const bill of sorted) {
      const fyKey = getFySortKey(bill);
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
      const settlementMap = parseSettlementDetails(bill.settlementDetailsJson);

      const orderedIds = [...claimIds].sort((idA, idB) => {
        const ca = claimById.get(idA);
        const cb = claimById.get(idB);
        return (ca?.serialSeq || 0) - (cb?.serialSeq || 0);
      });

      const billIsAbove = isBillAbove10k(bill);
      const rows: LedgerRow[] = [];
      let subtotalClaimed = 0;
      let subtotalSanctioned = 0;

      for (const claimId of orderedIds) {
        const nextSeq = (fyCounters.get(fyKey) || 0) + 1;
        fyCounters.set(fyKey, nextSeq);

        const claim = claimById.get(claimId);
        const row = rowsMap[claimId];
        const bank = claim ? bankMap[claim.ipKey] : undefined;
        const settlement = settlementMap[claimId];

        const claimedAmt = Math.round((Number(claim?.claimedAmount) || 0) * 100) / 100;
        const sanctionedAmt = getRowSanctionAmount(row, claim);
        const rowIsAbove =
          billIsAbove ||
          claimedAmt > 10000 ||
          sanctionedAmt > 10000 ||
          (Number(claim?.approvedAmount) || 0) > 10000;

        const sendForPayRaw =
          claim?.forwardedToPaymentAtIso ||
          paymentDateLookups.byClaimId.get(claimId) ||
          paymentDateLookups.byDcBillId.get(bill.id) ||
          '';
        const sendForPaymentDate = sendForPayRaw
          ? formatIsoTimestampDdMmYyyy(sendForPayRaw)
          : '—';

        const paymentDate = settlement?.amountSanctionedDate
          ? formatAnyDateDdMmYyyy(settlement.amountSanctionedDate)
          : '—';

        const billReceiveNo = (claim?.serialNumber || '').trim() || '—';
        const billReceivedDate = claim?.receivedDate
          ? formatAnyDateDdMmYyyy(claim.receivedDate)
          : claim?.receivedDateIso
            ? isoToDdMmYyyy(claim.receivedDateIso)
            : '—';

        rows.push({
          rowKey: `${bill.id}__${claimId}`,
          fyKey,
          sNo: String(nextSeq).padStart(2, '0'),
          sNoNumeric: nextSeq,
          claimId,
          billId: bill.id,
          dcBillNumber: bill.dcBillNumber,
          dcBillDate: formatAnyDateDdMmYyyy(bill.billDate),
          billReceiveNo,
          billReceivedDate,
          mobileNumber:
            (claim?.mobileNumber || '').trim() ||
            (bank?.mobileNumber || '').trim() ||
            '—',
          insuredPersonName:
            (claim?.insuredFullName || '').trim() ||
            (bank?.insuredName || '').trim() ||
            (row?.ipAltName || '').trim() ||
            '—',
          insuranceNumber:
            (claim?.insuredNumber || '').trim() ||
            (bank?.insuredNumber || '').trim() ||
            '—',
          relativeToIp: (claim?.patientRelation || 'Self').trim() || 'Self',
          billType: getRowBillTypes(row, claim),
          claimedAmount: claimedAmt,
          sanctionedAmount: sanctionedAmt,
          sendForPaymentDate,
          bankName:
            (bank?.bankName || '').trim() ||
            (claim?.bankName || '').trim() ||
            '—',
          branchName:
            (bank?.branchName || '').trim() ||
            (claim?.branchName || '').trim() ||
            '',
          paymentUtrNo: (settlement?.bankUtrNumber || '').trim() || '—',
          paymentDate,
          isAbove10k: rowIsAbove,
        });

        subtotalClaimed += claimedAmt;
        subtotalSanctioned += sanctionedAmt;
      }

      groups.push({
        bill,
        fyKey,
        dcBillNumber: bill.dcBillNumber,
        dcBillDate: formatAnyDateDdMmYyyy(bill.billDate),
        totalBillCount: rows.length,
        rows,
        subtotalClaimed: Math.round(subtotalClaimed * 100) / 100,
        subtotalSanctioned: Math.round(subtotalSanctioned * 100) / 100,
      });
    }

    return groups;
  }, [savedDcBills, claimById, bankMap, paymentDateLookups]);

  // Apply period, FY, slab, and search filters while preserving true FY S.No!
  const visibleGroups = useMemo<DcBillLedgerGroup[]>(() => {
    const allowedIds = new Set(
      (showAllDcBills ? savedDcBills : filteredDcBills).map((b) => b.id)
    );
    const q = search.trim().toLowerCase();

    const out: DcBillLedgerGroup[] = [];
    for (const grp of canonicalGroups) {
      if (!allowedIds.has(grp.bill.id)) continue;
      if (!isPrintedMode && printedDcBillIds.has(grp.bill.id)) continue;
      if (fyFilter !== 'all' && grp.fyKey !== fyFilter) continue;

      let rows = grp.rows;
      if (slabFilter === 'above_10000') {
        rows = rows.filter((r) => r.isAbove10k);
      } else if (slabFilter === 'below_10000') {
        rows = rows.filter((r) => !r.isAbove10k);
      }

      if (q) {
        const headerMatch =
          grp.dcBillNumber.toLowerCase().includes(q) ||
          grp.dcBillDate.toLowerCase().includes(q);
        if (!headerMatch) {
          rows = rows.filter(
            (r) =>
              r.sNo.toLowerCase().includes(q) ||
              r.billReceiveNo.toLowerCase().includes(q) ||
              r.insuredPersonName.toLowerCase().includes(q) ||
              r.insuranceNumber.toLowerCase().includes(q) ||
              r.mobileNumber.toLowerCase().includes(q) ||
              r.billType.toLowerCase().includes(q) ||
              r.bankName.toLowerCase().includes(q) ||
              r.paymentUtrNo.toLowerCase().includes(q) ||
              r.relativeToIp.toLowerCase().includes(q)
          );
        }
      }

      if (rows.length === 0) continue;
      const subtotalClaimed =
        Math.round(rows.reduce((acc, r) => acc + r.claimedAmount, 0) * 100) / 100;
      const subtotalSanctioned =
        Math.round(rows.reduce((acc, r) => acc + r.sanctionedAmount, 0) * 100) /
        100;

      out.push({
        ...grp,
        rows,
        subtotalClaimed,
        subtotalSanctioned,
      });
    }
    return out;
  }, [
    canonicalGroups,
    savedDcBills,
    filteredDcBills,
    showAllDcBills,
    isPrintedMode,
    printedDcBillIds,
    fyFilter,
    slabFilter,
    search,
  ]);

  const previewGroups = useMemo<DcBillLedgerGroup[]>(() => {
    if (activeSnapshotGroups) return activeSnapshotGroups;
    if (selectedPrintedRecord) {
      return parseIpBillBookGroups(selectedPrintedRecord.groupsJson).map((g) =>
        fromSnapshotGroup(g, billById)
      );
    }
    return visibleGroups;
  }, [activeSnapshotGroups, selectedPrintedRecord, billById, visibleGroups]);

  const computeTotals = (groups: DcBillLedgerGroup[]) => {
    let billCount = 0;
    let claimed = 0;
    let sanctioned = 0;
    let paidCount = 0;
    for (const grp of groups) {
      billCount += grp.rows.length;
      claimed += grp.subtotalClaimed;
      sanctioned += grp.subtotalSanctioned;
      for (const r of grp.rows) {
        if (r.paymentUtrNo !== '—' || r.paymentDate !== '—') paidCount += 1;
      }
    }
    return {
      dcBillCount: groups.length,
      billCount,
      claimed: Math.round(claimed * 100) / 100,
      sanctioned: Math.round(sanctioned * 100) / 100,
      paidCount,
    };
  };

  const totals = useMemo(() => computeTotals(visibleGroups), [visibleGroups]);
  const previewTotals = useMemo(
    () => computeTotals(previewGroups),
    [previewGroups]
  );

  const getHeaderFyLabel = (
    groups: DcBillLedgerGroup[],
    kannada: boolean
  ): string => {
    const formatter = kannada ? formatFyStartLabelKn : formatFyStartLabelEn;
    if (selectedPrintedRecord && selectedPrintedRecord.fyShort) {
      return formatter(selectedPrintedRecord.fyShort, currentFyShort);
    }
    if (fyFilter !== 'all') {
      return formatter(fyFilter, currentFyShort);
    }
    const uniqueFys = Array.from(
      new Set(
        groups
          .map((g) => formatFinancialYearShort(g.fyKey))
          .filter((fy) => fy && fy !== 'Unknown')
      )
    ).sort((a, b) => a.localeCompare(b));
    if (uniqueFys.length === 1) {
      return formatter(uniqueFys[0], currentFyShort);
    }
    if (uniqueFys.length > 1) {
      const firstRange = getFinancialYearDateRange(uniqueFys[0]);
      const lastRange = getFinancialYearDateRange(uniqueFys[uniqueFys.length - 1]);
      const prefix = kannada
        ? 'ಆರ್ಥಿಕ ವರ್ಷಗಳು / Financial Years'
        : 'Financial Years';
      return `${prefix}: ${uniqueFys[0]} – ${uniqueFys[uniqueFys.length - 1]}${
        firstRange && lastRange
          ? ` (${firstRange.startDate} to ${lastRange.endDate})`
          : ''
      }`;
    }
    return formatter(currentFyShort, currentFyShort);
  };

  const filteredPrintedRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return printedRecords.filter((rec) => {
      if (
        fyFilter !== 'all' &&
        formatFinancialYearShort(rec.fyShort) !==
          formatFinancialYearShort(fyFilter)
      ) {
        return false;
      }
      if (!q) return true;
      const dcNums = parseIpBillBookIdList(rec.dcBillNumbersJson).join(' ');
      return (
        rec.printRef.toLowerCase().includes(q) ||
        rec.printDate.toLowerCase().includes(q) ||
        rec.fyShort.toLowerCase().includes(q) ||
        dcNums.toLowerCase().includes(q) ||
        rec.createdByUsername.toLowerCase().includes(q)
      );
    });
  }, [printedRecords, fyFilter, search]);

  const printedTotals = useMemo(() => {
    let dcBills = 0;
    let rows = 0;
    let claimed = 0;
    let sanctioned = 0;
    for (const r of filteredPrintedRecords) {
      dcBills += Number(r.dcBillCount) || 0;
      rows += Number(r.rowCount) || 0;
      claimed += Number(r.totalClaimedAmount) || 0;
      sanctioned += Number(r.totalSanctionedAmount) || 0;
    }
    return {
      copyCount: filteredPrintedRecords.length,
      dcBills,
      rows,
      claimed: Math.round(claimed * 100) / 100,
      sanctioned: Math.round(sanctioned * 100) / 100,
    };
  }, [filteredPrintedRecords]);

  const printedAvailableFys = useMemo(() => {
    return getFinancialYearOptions([
      currentFyShort,
      ...printedRecords.map((r) => r.fyShort),
    ]);
  }, [printedRecords, currentFyShort]);

  const handleExportExcel = async (targetGroups: DcBillLedgerGroup[] = visibleGroups) => {
    if (targetGroups.length === 0 || exportingExcel) return;
    const targetTotals = computeTotals(targetGroups);
    const ok = await confirmAction({
      tone: 'export',
      title: 'Export MR Insured Person (IP) Bill Book?',
      message:
        'Confirm exporting the MR Insured person (IP) bill book ledger as an Excel (.xlsx) file.',
      details: [
        { label: 'DC Bills', value: String(targetTotals.dcBillCount) },
        { label: 'Total Bills', value: String(targetTotals.billCount) },
        { label: 'Claimed Total', value: `Rs. ${formatRs(targetTotals.claimed)}` },
        { label: 'Sanctioned Total', value: `Rs. ${formatRs(targetTotals.sanctioned)}` },
      ],
      confirmLabel: 'Export Excel',
    });
    if (!ok) return;

    setExportingExcel(true);
    setExportError(null);
    try {
      const XLSX = await import('xlsx');
      const aoa: (string | number)[][] = [
        [KANNADA_OFFICE_INFO.government],
        [KANNADA_OFFICE_INFO.title],
        [`${KANNADA_OFFICE_INFO.dispensary} ${KANNADA_OFFICE_INFO.address}`],
        ['MR Insured Person (IP) Bill Book'],
        [getHeaderFyLabel(targetGroups, true)],
        [],
        [
          'S.No',
          'Bill s.no & Received Date',
          'Mobile Number',
          'Insured Person Name',
          'Insurance Number (IP)',
          'Relative to Insured Person (IP)',
          'Bill Type',
          'Claim Amount (Rs.)',
          'Sanctioned Amount (Rs.)',
          'Send for Payment Date',
          'Bank Name',
          'Payment UTR No.',
          'Date Payment',
        ],
      ];

      const merges: Array<{ s: { r: number; c: number }; e: { r: number; c: number } }> = [
        { s: { r: 0, c: 0 }, e: { r: 0, c: 12 } },
        { s: { r: 1, c: 0 }, e: { r: 1, c: 12 } },
        { s: { r: 2, c: 0 }, e: { r: 2, c: 12 } },
        { s: { r: 3, c: 0 }, e: { r: 3, c: 12 } },
        { s: { r: 4, c: 0 }, e: { r: 4, c: 12 } },
      ];

      for (const grp of targetGroups) {
        const headerRowIdx = aoa.length;
        aoa.push([
          `DC BILL NO: ${grp.dcBillNumber}   |   DATE: ${grp.dcBillDate}   |   ${formatBillCountLabel(grp.rows.length)}`,
        ]);
        merges.push({
          s: { r: headerRowIdx, c: 0 },
          e: { r: headerRowIdx, c: 12 },
        });

        for (const r of grp.rows) {
          aoa.push([
            r.sNo,
            r.billReceiveNo !== '—'
              ? `${r.billReceiveNo}\n${r.billReceivedDate}`
              : r.billReceivedDate,
            r.mobileNumber,
            r.insuredPersonName,
            r.insuranceNumber,
            r.relativeToIp,
            r.billType,
            r.claimedAmount,
            r.sanctionedAmount,
            r.sendForPaymentDate,
            r.branchName ? `${r.bankName} (${r.branchName})` : r.bankName,
            r.paymentUtrNo,
            r.paymentDate,
          ]);
        }

        const subIdx = aoa.length;
        aoa.push([
          `Sub-Total — ${grp.dcBillNumber} (${formatBillCountLabel(grp.rows.length)})`,
          '',
          '',
          '',
          '',
          '',
          '',
          grp.subtotalClaimed,
          grp.subtotalSanctioned,
          '',
          '',
          '',
          '',
        ]);
        merges.push({ s: { r: subIdx, c: 0 }, e: { r: subIdx, c: 6 } });

        // Blank spacer + Kannada AIMO signature block at end of every DC Bill
        aoa.push([]);
        const sigRow1 = aoa.length;
        aoa.push(['', '', '', '', '', '', '', '', '', 'ಆಡಳಿತ ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿ', '', '', '']);
        merges.push({ s: { r: sigRow1, c: 9 }, e: { r: sigRow1, c: 12 } });
        const sigRow2 = aoa.length;
        aoa.push(['', '', '', '', '', '', '', '', '', 'ಕಾರಾವಿ ಚಿಕಿತ್ಸಾಲಯ ಬೆಳವಾಡಿ,ಮೈಸೂರು.', '', '', '']);
        merges.push({ s: { r: sigRow2, c: 9 }, e: { r: sigRow2, c: 12 } });
        aoa.push([]);
      }

      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws['!merges'] = merges;
      ws['!cols'] = [
        { wch: 7 },
        { wch: 19 },
        { wch: 14 },
        { wch: 24 },
        { wch: 18 },
        { wch: 18 },
        { wch: 18 },
        { wch: 15 },
        { wch: 16 },
        { wch: 16 },
        { wch: 24 },
        { wch: 22 },
        { wch: 14 },
      ];

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'MR IP Bill Book');
      XLSX.writeFile(wb, `mr-ip-bill-book-${formatDdMmYyyy()}.xlsx`);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Unable to export Excel file.'
      );
    } finally {
      setExportingExcel(false);
    }
  };

  const handleExportPdf = async (targetGroups: DcBillLedgerGroup[] = visibleGroups) => {
    if (targetGroups.length === 0 || exportingPdf) return;
    const targetTotals = computeTotals(targetGroups);
    const ok = await confirmAction({
      tone: 'export',
      title: 'Export MR Insured Person (IP) Bill Book PDF?',
      message:
        'Confirm exporting the MR Insured person (IP) bill book ledger as a formatted PDF file.',
      details: [
        { label: 'Paper / Layout', value: `${paperSize.toUpperCase()} (${orientation})` },
        { label: 'DC Bills', value: String(targetTotals.dcBillCount) },
        { label: 'Total Bills', value: String(targetTotals.billCount) },
        { label: 'Sanctioned Total', value: `Rs. ${formatRs(targetTotals.sanctioned)}` },
      ],
      confirmLabel: 'Export PDF',
    });
    if (!ok) return;

    setExportingPdf(true);
    setExportError(null);
    try {
      const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
        import('jspdf'),
        import('jspdf-autotable'),
      ]);

      const doc = new jsPDF({
        orientation,
        unit: 'mm',
        format: paperSize,
      });

      const pageW = doc.internal.pageSize.getWidth();
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.text(OFFICE_INFO.government, pageW / 2, 9, { align: 'center' });
      doc.setFontSize(10);
      doc.text(OFFICE_INFO.title, pageW / 2, 13.5, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.text(`${OFFICE_INFO.dispensary} ${OFFICE_INFO.address}`, pageW / 2, 17.5, {
        align: 'center',
      });
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text('MR Insured person (IP) bill book', pageW / 2, 22.5, {
        align: 'center',
      });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.text(
        `${getHeaderFyLabel(targetGroups, false)} | DC Bills: ${targetTotals.dcBillCount} | Bills: ${targetTotals.billCount}`,
        pageW / 2,
        26.5,
        { align: 'center' }
      );

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const bodyRows: any[] = [];
      for (const grp of targetGroups) {
        bodyRows.push([
          {
            content: `${grp.dcBillNumber}   Date: ${grp.dcBillDate}   (${formatBillCountLabel(grp.rows.length)})`,
            colSpan: 13,
            styles: {
              halign: 'center',
              fontStyle: 'bold',
              fillColor: [226, 232, 240],
              textColor: [15, 23, 42],
              fontSize: 7.5,
              cellPadding: 1.8,
            },
          },
        ]);

        for (const r of grp.rows) {
          bodyRows.push([
            r.sNo,
            r.billReceiveNo !== '—'
              ? `${r.billReceiveNo}\n${r.billReceivedDate}`
              : r.billReceivedDate,
            r.mobileNumber,
            r.insuredPersonName,
            r.insuranceNumber,
            r.relativeToIp,
            r.billType,
            formatRs(r.claimedAmount),
            formatRs(r.sanctionedAmount),
            r.sendForPaymentDate,
            r.branchName ? `${r.bankName}\n${r.branchName}` : r.bankName,
            r.paymentUtrNo,
            r.paymentDate,
          ]);
        }

        bodyRows.push([
          {
            content: `Sub-Total (${grp.dcBillNumber} · ${formatBillCountLabel(grp.rows.length)})`,
            colSpan: 7,
            styles: {
              halign: 'right',
              fontStyle: 'bold',
              fillColor: [248, 250, 252],
              textColor: [15, 23, 42],
            },
          },
          {
            content: formatRs(grp.subtotalClaimed),
            styles: {
              halign: 'right',
              fontStyle: 'bold',
              fillColor: [248, 250, 252],
            },
          },
          {
            content: formatRs(grp.subtotalSanctioned),
            styles: {
              halign: 'right',
              fontStyle: 'bold',
              fillColor: [248, 250, 252],
            },
          },
          {
            content: '',
            colSpan: 4,
            styles: { fillColor: [248, 250, 252] },
          },
        ]);
      }

      autoTable(doc, {
        startY: 29,
        margin: { top: 14, left: 5, right: 5, bottom: 8 },
        theme: 'grid',
        styles: {
          fontSize: orientation === 'landscape' ? 6 : 5,
          cellPadding: 1.1,
          lineColor: [30, 41, 59],
          lineWidth: 0.15,
          textColor: [15, 23, 42],
          overflow: 'linebreak',
          valign: 'middle',
        },
        headStyles: {
          fillColor: [15, 23, 42],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          halign: 'center',
          fontSize: orientation === 'landscape' ? 6 : 4.8,
        },
        columnStyles: {
          0: { halign: 'center' },
          1: { halign: 'center' },
          2: { halign: 'center' },
          7: { halign: 'right' },
          8: { halign: 'right' },
          9: { halign: 'center' },
          12: { halign: 'center' },
        },
        head: [
          [
            'S.No',
            'Bill s.no & Received Date',
            'Mobile No.',
            'Insured Person Name',
            'Insurance No. (IP)',
            'Relative to IP',
            'Bill Type',
            'Claim Amt (Rs.)',
            'Sanctioned Amt (Rs.)',
            'Send for Pay Date',
            'Bank Name',
            'Payment UTR No.',
            'Date Payment',
          ],
        ],
        body: bodyRows,
        didDrawPage: (data) => {
          const pNo = String(data.pageNumber).padStart(2, '0');
          doc.setFont('courier', 'bold');
          doc.setFontSize(7.5);
          doc.setTextColor(15, 23, 42);
          doc.text(`Page -${pNo}-`, pageW - 6, 6, { align: 'right' });
        },
      });

      doc.save(`mr-ip-bill-book-${formatDdMmYyyy()}.pdf`);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Unable to export PDF file.'
      );
    } finally {
      setExportingPdf(false);
    }
  };

  const triggerPrint = async () => {
    const groupsToPrint = previewGroups;
    if (groupsToPrint.length === 0 || savingPrint) return;
    const isReprint = Boolean(selectedPrintedRecord);
    const pt = computeTotals(groupsToPrint);
    const ok = await confirmAction({
      tone: 'print',
      title: isReprint
        ? `Reprint ${selectedPrintedRecord?.printRef}?`
        : 'Print MR Insured Person (IP) Bill Book?',
      message: isReprint
        ? 'Confirm opening the print dialog for this saved printed copy.'
        : 'Confirm printing this pending copy. It will be saved to MR Insured person (IP) bill book printed and removed from Pending.',
      details: [
        {
          label: 'Paper / Layout',
          value: `${printPaperSize.toUpperCase()} (${printOrientation}) · ${getDuplexEdgeLabel(duplexEdge)}`,
        },
        { label: 'DC Bills', value: String(pt.dcBillCount) },
        { label: 'Total Bills', value: String(pt.billCount) },
        { label: 'Sanctioned Total', value: `Rs. ${formatRs(pt.sanctioned)}` },
      ],
      confirmLabel: isReprint ? 'Reprint Now' : 'Print & Save Copy',
    });
    if (!ok) return;

    // Save pending print copy snapshot to Firestore BEFORE opening print dialog
    let savedRefLabel: string | null = null;
    if (!isReprint && !isPrintedMode) {
      if (actor) {
        setSavingPrint(true);
        setExportError(null);
        setActiveSnapshotGroups(groupsToPrint);
        try {
          const primaryFy =
            fyFilter !== 'all'
              ? fyFilter
              : groupsToPrint.find((g) => g.fyKey && g.fyKey !== 'Unknown')
                  ?.fyKey || currentFyShort;
          const saved = await saveIpBillBookPrint(
            {
              fyShort: primaryFy,
              paperSize: printPaperSize,
              orientation: printOrientation,
              groups: groupsToPrint.map(toSnapshotGroup),
              totalClaimedAmount: pt.claimed,
              totalSanctionedAmount: pt.sanctioned,
              existingPrints: printedRecords,
            },
            actor
          );
          savedRefLabel = saved.printRef;
          setPrintSuccessNotice(
            `Saved printed copy ${saved.printRef} (${pt.dcBillCount} DC Bills, ${formatBillCountLabel(pt.billCount)}) to MR Insured person (IP) bill book printed.`
          );
          onPrintedRecordsChanged?.();
        } catch (err) {
          setActiveSnapshotGroups(null);
          setExportError(
            err instanceof Error
              ? err.message
              : 'Unable to save printed bill book copy.'
          );
          setSavingPrint(false);
          return;
        } finally {
          setSavingPrint(false);
        }
      }
    }

    const prevTitle = document.title;
    const prevOverflow = document.body.style.overflow;
    document.title = `MR-IP-Bill-Book-${savedRefLabel ? savedRefLabel.replace(/\//g, '-') : formatDdMmYyyy()}`;

    if (pageStyleRef.current) {
      pageStyleRef.current.remove();
    }
    const styleEl = document.createElement('style');
    styleEl.setAttribute('data-mr-ip-bill-book-print', 'true');
    styleEl.textContent = buildPrintPageStyle(
      printPaperSize === 'legal' ? 'legal' : printPaperSize,
      printOrientation,
      printPaperSize === 'a5' ? '7mm 3.5mm 4.5mm 3.5mm' : '8mm 4mm 5mm 4mm',
      7,
      duplexEdge
    );
    document.head.appendChild(styleEl);
    pageStyleRef.current = styleEl;

    document.body.classList.remove(
      'printing-a7-ack',
      'printing-a4-report',
      'printing-a4-dc-bill',
      'printing-a4-grievance',
      'printing-a4-payment',
      'printing-a4-dc-bill-report',
      'printing-a4-grievance-report',
      'printing-a4-received-list'
    );
    document.body.style.overflow = 'visible';
    document.body.classList.add('printing-a4-ip-bill-book');

    const cleanup = () => {
      document.title = prevTitle;
      document.body.classList.remove('printing-a4-ip-bill-book');
      document.body.style.overflow = prevOverflow;
      if (pageStyleRef.current) {
        pageStyleRef.current.remove();
        pageStyleRef.current = null;
      }
      if (!isReprint) {
        setActiveSnapshotGroups(null);
        setShowPrintPreview(false);
      }
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.requestAnimationFrame(() => window.print());
  };

  const handleDeletePrintedCopy = async (rec: IpBillBookPrintRecord) => {
    if (deletingPrintId) return;
    const ok = await confirmAction({
      tone: 'danger',
      title: `Return ${rec.printRef} to Pending?`,
      message:
        'Deleting this printed copy record will move its DC Bills back to MR Insured person (IP) bill book as Pending Print Copy.',
      details: [
        { label: 'Print Ref', value: rec.printRef },
        { label: 'Printed Date', value: rec.printDate },
        { label: 'DC Bills', value: String(rec.dcBillCount) },
        { label: 'Total Bills', value: String(rec.rowCount) },
      ],
      confirmLabel: 'Return to Pending',
    });
    if (!ok) return;

    setDeletingPrintId(rec.id);
    setExportError(null);
    try {
      await deleteIpBillBookPrint(rec.id);
      if (selectedPrintedRecord?.id === rec.id) {
        setSelectedPrintedRecord(null);
        setShowPrintPreview(false);
      }
      onPrintedRecordsChanged?.();
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Unable to delete printed copy.'
      );
    } finally {
      setDeletingPrintId(null);
    }
  };

  const scale = getPrintSheetScale(printPaperSize, printOrientation, 'ultra');

  // Group-level FY start & summary rows inside screen/print ledger so users see FY resets clearly
  const renderLedgerRows = (
    isPrint: boolean,
    groups: DcBillLedgerGroup[] = visibleGroups
  ) => {
    const out: React.ReactNode[] = [];
    let prevFy = '';
    let fyClaimed = 0;
    let fySanctioned = 0;
    let fyBillCount = 0;

    const distinctFyCount = new Set(groups.map((g) => g.fyKey)).size;
    const flushFyTotal = (fy: string) => {
      if (!fy || distinctFyCount <= 1) return;
      out.push(
        <tr
          key={`${isPrint ? 'p' : 's'}-fy-total-${fy}`}
          className={
            isPrint
              ? 'bg-slate-200 border-y-2 border-slate-900 font-bold'
              : 'bg-indigo-50/80 border-y-2 border-indigo-300 font-bold text-indigo-950'
          }
        >
          <td
            colSpan={7}
            className={
              isPrint
                ? `${scale.cellPad} text-right uppercase`
                : 'py-2 px-2.5 text-right uppercase text-[11px]'
            }
          >
            Financial Year {fy} Total ({formatBillCountLabel(fyBillCount)})
          </td>
          <td
            className={
              isPrint
                ? `${scale.cellPad} ${PRINT_NUM_WRAP} text-right`
                : 'py-2 px-2.5 text-right font-mono whitespace-nowrap'
            }
          >
            {formatRs(fyClaimed)}
          </td>
          <td
            className={
              isPrint
                ? `${scale.cellPad} ${PRINT_NUM_WRAP} text-right`
                : 'py-2 px-2.5 text-right font-mono whitespace-nowrap'
            }
          >
            {formatRs(fySanctioned)}
          </td>
          <td colSpan={4} className={isPrint ? scale.cellPad : 'py-2 px-2.5'} />
        </tr>
      );
    };

    for (const grp of groups) {
      if (grp.fyKey !== prevFy) {
        if (prevFy) {
          flushFyTotal(prevFy);
          fyClaimed = 0;
          fySanctioned = 0;
          fyBillCount = 0;
        }
        // Financial Year starting header row
        out.push(
          <tr
            key={`${isPrint ? 'p' : 's'}-fy-start-${grp.fyKey}`}
            className={
              isPrint
                ? 'bg-slate-900 text-white border-y-2 border-slate-950 break-after-avoid'
                : 'bg-teal-900 text-white border-y-2 border-teal-950'
            }
          >
            <td
              colSpan={13}
              className={
                isPrint
                  ? `${scale.headPad} text-center font-bold tracking-wide`
                  : 'py-2 px-3 text-center text-xs font-bold tracking-wide'
              }
            >
              {formatFyStartLabelKn(grp.fyKey, currentFyShort)}
            </td>
          </tr>
        );
      }
      prevFy = grp.fyKey;
      fyClaimed += grp.subtotalClaimed;
      fySanctioned += grp.subtotalSanctioned;
      fyBillCount += grp.rows.length;

      // Centered Bold DC Bill Number Header Row
      out.push(
        <tr
          key={`${isPrint ? 'p' : 's'}-hdr-${grp.bill.id}`}
          className={
            isPrint
              ? 'bg-slate-200 border-y-[1.5px] border-slate-900 break-after-avoid'
              : 'bg-slate-100 border-y-2 border-slate-800 hover:bg-slate-200/70 transition-colors'
          }
        >
          <td
            colSpan={13}
            className={
              isPrint
                ? `${scale.headPad} text-center font-bold text-slate-950 tracking-wide`
                : 'py-2.5 px-3 text-center'
            }
          >
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
              <span
                className={
                  isPrint
                    ? 'font-mono font-extrabold text-slate-950'
                    : 'font-mono font-extrabold text-sm text-slate-950 tracking-wide'
                }
              >
                DC BILL NO: {grp.dcBillNumber}
              </span>
              <span className={isPrint ? 'font-bold text-slate-700' : 'text-slate-400 font-bold'}>
                |
              </span>
              <span
                className={
                  isPrint
                    ? 'font-mono font-bold text-slate-950'
                    : 'font-mono font-bold text-xs sm:text-sm text-slate-900'
                }
              >
                Date: {grp.dcBillDate}
              </span>
              <span className={isPrint ? 'font-bold text-slate-700' : 'text-slate-400 font-bold'}>
                |
              </span>
              <span
                className={
                  isPrint
                    ? 'font-bold text-slate-950'
                    : 'font-bold text-xs sm:text-sm text-teal-900'
                }
              >
                {formatBillCountLabel(grp.rows.length)}
                {grp.rows.length !== grp.totalBillCount
                  ? ` (of ${grp.totalBillCount})`
                  : ''}
              </span>
              {!isPrint && (
                <button
                  type="button"
                  onClick={() => onOpenSavedDcBill(grp.bill)}
                  className="no-print ml-1 px-2 py-0.5 text-[10.5px] font-semibold text-teal-800 bg-white border border-teal-300 rounded hover:bg-teal-50 inline-flex items-center gap-1"
                >
                  <FolderOpen className="w-3 h-3" />
                  <span>Open</span>
                </button>
              )}
            </div>
          </td>
        </tr>
      );

      // Ledger entry rows inside this DC Bill
      grp.rows.forEach((r, idx) => {
        out.push(
          <tr
            key={`${isPrint ? 'p' : 's'}-${r.rowKey}`}
            onClick={isPrint ? undefined : () => onSelectClaim(r.claimId)}
            className={
              isPrint
                ? `border-b border-slate-500 ${idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}`
                : `border-b border-slate-300 cursor-pointer transition-colors ${
                    idx % 2 === 1 ? 'bg-slate-50/50' : 'bg-white'
                  } hover:bg-teal-50/60`
            }
          >
            <td
              className={
                isPrint
                  ? `${scale.cellPad} border-r border-slate-500 text-center font-mono font-bold`
                  : 'py-2 px-2 border-r border-slate-300 text-center font-mono font-bold text-slate-900 whitespace-nowrap'
              }
            >
              {r.sNo}
            </td>
            <td
              className={
                isPrint
                  ? `${scale.cellPad} border-r border-slate-500 text-center font-mono ${PRINT_NUM_WRAP}`
                  : 'py-2 px-2 border-r border-slate-300 text-center font-mono text-slate-800 whitespace-nowrap'
              }
            >
              <div
                className={
                  isPrint
                    ? 'font-bold text-slate-950 leading-tight'
                    : 'font-semibold text-slate-900 text-[11px] leading-tight'
                }
              >
                {r.billReceiveNo}
              </div>
              <div
                className={
                  isPrint
                    ? 'text-slate-700 leading-tight'
                    : 'text-[10.5px] text-slate-600 leading-tight mt-0.5'
                }
              >
                {r.billReceivedDate}
              </div>
            </td>
            <td
              className={
                isPrint
                  ? `${scale.cellPad} border-r border-slate-500 text-center font-mono ${PRINT_NUM_WRAP}`
                  : 'py-2 px-2 border-r border-slate-300 text-center font-mono text-slate-800 whitespace-nowrap'
              }
            >
              {r.mobileNumber}
            </td>
            <td
              className={
                isPrint
                  ? `${scale.cellPad} border-r border-slate-500 font-semibold ${PRINT_CELL_WRAP}`
                  : 'py-2 px-2.5 border-r border-slate-300 font-semibold text-slate-900'
              }
            >
              {r.insuredPersonName}
            </td>
            <td
              className={
                isPrint
                  ? `${scale.cellPad} border-r border-slate-500 font-mono ${PRINT_NUM_WRAP}`
                  : 'py-2 px-2 border-r border-slate-300 font-mono text-slate-900 whitespace-nowrap'
              }
            >
              {r.insuranceNumber}
            </td>
            <td
              className={
                isPrint
                  ? `${scale.cellPad} border-r border-slate-500 ${PRINT_CELL_WRAP}`
                  : 'py-2 px-2 border-r border-slate-300 text-slate-800 whitespace-nowrap'
              }
            >
              {r.relativeToIp}
            </td>
            <td
              className={
                isPrint
                  ? `${scale.cellPad} border-r border-slate-500 ${PRINT_CELL_WRAP}`
                  : 'py-2 px-2 border-r border-slate-300 text-slate-800 whitespace-nowrap'
              }
            >
              {r.billType}
            </td>
            <td
              className={
                isPrint
                  ? `${scale.cellPad} border-r border-slate-500 text-right font-mono ${PRINT_NUM_WRAP}`
                  : 'py-2 px-2 border-r border-slate-300 text-right font-mono text-slate-900 whitespace-nowrap'
              }
            >
              {formatRs(r.claimedAmount)}
            </td>
            <td
              className={
                isPrint
                  ? `${scale.cellPad} border-r border-slate-500 text-right font-mono font-bold ${PRINT_NUM_WRAP}`
                  : 'py-2 px-2 border-r border-slate-300 text-right font-mono font-semibold text-emerald-800 whitespace-nowrap'
              }
            >
              {formatRs(r.sanctionedAmount)}
            </td>
            <td
              className={
                isPrint
                  ? `${scale.cellPad} border-r border-slate-500 text-center font-mono ${PRINT_NUM_WRAP}`
                  : 'py-2 px-2 border-r border-slate-300 text-center font-mono text-teal-800 font-medium whitespace-nowrap'
              }
            >
              {r.sendForPaymentDate}
            </td>
            <td
              className={
                isPrint
                  ? `${scale.cellPad} border-r border-slate-500 ${PRINT_CELL_WRAP}`
                  : 'py-2 px-2.5 border-r border-slate-300 text-slate-800'
              }
            >
              <div>{r.bankName}</div>
              {r.branchName && (
                <div
                  className={
                    isPrint
                      ? 'text-[4.5px] text-slate-600'
                      : 'text-[10.5px] text-slate-500'
                  }
                >
                  {r.branchName}
                </div>
              )}
            </td>
            <td
              className={
                isPrint
                  ? `${scale.cellPad} border-r border-slate-500 font-mono ${PRINT_NUM_WRAP}`
                  : 'py-2 px-2 border-r border-slate-300 font-mono text-slate-900 whitespace-nowrap'
              }
            >
              {r.paymentUtrNo}
            </td>
            <td
              className={
                isPrint
                  ? `${scale.cellPad} text-center font-mono ${PRINT_NUM_WRAP}`
                  : 'py-2 px-2 text-center font-mono text-emerald-800 font-semibold whitespace-nowrap'
              }
            >
              {r.paymentDate}
            </td>
          </tr>
        );
      });

      // Sub-total row per DC Bill
      out.push(
        <tr
          key={`${isPrint ? 'p' : 's'}-sub-${grp.bill.id}`}
          className={
            isPrint
              ? 'bg-slate-100 border-b border-slate-700 font-bold break-after-avoid'
              : 'bg-slate-50 border-b border-slate-300 font-semibold text-slate-900'
          }
        >
          <td
            colSpan={7}
            className={
              isPrint
                ? `${scale.cellPad} border-r border-slate-500 text-right`
                : 'py-1.5 px-2.5 border-r border-slate-300 text-right text-[11px] text-slate-700'
            }
          >
            Sub-Total — {grp.dcBillNumber} ({formatBillCountLabel(grp.rows.length)})
          </td>
          <td
            className={
              isPrint
                ? `${scale.cellPad} border-r border-slate-500 text-right font-mono ${PRINT_NUM_WRAP}`
                : 'py-1.5 px-2 border-r border-slate-300 text-right font-mono text-[11px] text-slate-900 whitespace-nowrap'
            }
          >
            {formatRs(grp.subtotalClaimed)}
          </td>
          <td
            className={
              isPrint
                ? `${scale.cellPad} border-r border-slate-500 text-right font-mono ${PRINT_NUM_WRAP}`
                : 'py-1.5 px-2 border-r border-slate-300 text-right font-mono text-[11px] text-emerald-800 whitespace-nowrap'
            }
          >
            {formatRs(grp.subtotalSanctioned)}
          </td>
          <td colSpan={4} className={isPrint ? scale.cellPad : 'py-1.5 px-2'} />
        </tr>
      );

      // End-of-DC-Bill Kannada AIMO signature block (every DC Bill ends with this before the next continues)
      out.push(
        <tr
          key={`${isPrint ? 'p' : 's'}-sig-${grp.bill.id}`}
          className={
            isPrint
              ? 'bg-white border-b-2 border-slate-900 break-inside-avoid'
              : 'bg-white border-b-2 border-slate-400'
          }
        >
          <td
            colSpan={13}
            className={isPrint ? 'px-4 pt-6 pb-2' : 'px-5 pt-8 pb-3'}
          >
            <div className="flex justify-end">
              <div
                className={`text-center font-bold text-slate-900 leading-snug whitespace-nowrap ${
                  isPrint ? scale.sigText : 'text-[11px]'
                }`}
              >
                <div
                  className={`border-t border-slate-800 pt-1 mx-auto ${
                    isPrint ? 'w-44' : 'w-52'
                  }`}
                >
                  <p>ಆಡಳಿತ ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿ</p>
                  <p>ಕಾರಾವಿ ಚಿಕಿತ್ಸಾಲಯ ಬೆಳವಾಡಿ,ಮೈಸೂರು.</p>
                </div>
              </div>
            </div>
          </td>
        </tr>
      );
    }

    if (prevFy) {
      flushFyTotal(prevFy);
    }

    return out;
  };

  return (
    <section className="space-y-4">
      {isPrintedMode ? (
        <>
          {/* Printed Copies Header */}
          <div className="no-print bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Printer className="w-4 h-4 text-teal-700 shrink-0" />
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                    MR Insured person (IP) bill book printed
                  </h2>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  Saved printed copies moved out of Pending Print Copy. View, reprint, export Excel/PDF, or return a copy back to Pending.
                </p>
              </div>
              {printedAvailableFys.length > 0 && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <label
                    htmlFor="mr-ip-bill-book-printed-fy"
                    className="text-xs font-medium text-slate-600 whitespace-nowrap"
                  >
                    Financial Year:
                  </label>
                  <select
                    id="mr-ip-bill-book-printed-fy"
                    value={fyFilter}
                    onChange={(e) => setFyFilter(e.target.value)}
                    className="px-2.5 py-1 text-xs font-mono border border-slate-300 rounded-md bg-white text-slate-800"
                  >
                    <option value="all">All FY</option>
                    {printedAvailableFys.map((fy) => {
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
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                <p className="text-[11px] font-medium text-slate-500">Printed Copies</p>
                <p className="mt-0.5 text-base font-bold font-mono text-slate-900">
                  {printedTotals.copyCount}
                </p>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                <p className="text-[11px] font-medium text-slate-500">DC Bills Printed</p>
                <p className="mt-0.5 text-base font-bold font-mono text-slate-900">
                  {printedTotals.dcBills}
                </p>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                <p className="text-[11px] font-medium text-slate-500">Total Bills</p>
                <p className="mt-0.5 text-base font-bold font-mono text-slate-900">
                  {printedTotals.rows}
                </p>
              </div>
              <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2.5">
                <p className="text-[11px] font-medium text-emerald-800">Sanctioned Total</p>
                <p className="mt-0.5 text-sm sm:text-base font-bold font-mono text-emerald-900">
                  ₹{formatRs(printedTotals.sanctioned)}
                </p>
              </div>
            </div>
          </div>

          {exportError && (
            <div className="no-print p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-center justify-between gap-2">
              <span>{exportError}</span>
              <button
                type="button"
                onClick={() => setExportError(null)}
                className="px-2 py-1 text-[11px] font-medium text-red-800 bg-white border border-red-200 rounded hover:bg-red-50"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Printed Copies List Table */}
          <div className="bg-white border-2 border-slate-800 rounded-xl overflow-hidden shadow-xs">
            <div className="px-4 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={OFFICE_INFO.logoPath}
                  alt="ESIS Logo"
                  className="w-9 h-9 object-contain bg-white rounded p-0.5 shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-bold leading-snug">
                    {KANNADA_OFFICE_INFO.government} — {KANNADA_OFFICE_INFO.title}
                  </p>
                  <p className="text-[11px] text-slate-300 truncate">
                    {KANNADA_OFFICE_INFO.dispensary} · {KANNADA_OFFICE_INFO.address}
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <p className="text-xs font-bold uppercase tracking-wide text-teal-200">
                  MR Insured person (IP) bill book printed
                </p>
                <p className="text-[11px] font-mono text-slate-300">
                  {printedTotals.copyCount} Printed Copies
                </p>
              </div>
            </div>

            {printedLoading ? (
              <div className="py-10 text-center text-xs text-slate-500">
                Loading MR Insured person (IP) bill book printed...
              </div>
            ) : filteredPrintedRecords.length === 0 ? (
              <div className="py-10 px-4 text-center space-y-1">
                <p className="text-xs font-semibold text-slate-700">
                  No printed copies yet.
                </p>
                <p className="text-xs text-slate-500">
                  When you print from MR Insured person (IP) bill book, the printed copy is saved and listed here.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-800 text-white border-b-2 border-slate-900 text-[11px] font-semibold">
                      <th className="py-2.5 px-3 border-r border-slate-600 whitespace-nowrap">
                        Print Ref
                      </th>
                      <th className="py-2.5 px-2.5 border-r border-slate-600 text-center whitespace-nowrap">
                        Printed Date
                      </th>
                      <th className="py-2.5 px-2.5 border-r border-slate-600 text-center whitespace-nowrap">
                        Financial Year
                      </th>
                      <th className="py-2.5 px-3 border-r border-slate-600 whitespace-nowrap">
                        DC Bill Numbers
                      </th>
                      <th className="py-2.5 px-2.5 border-r border-slate-600 text-center whitespace-nowrap">
                        Bills
                      </th>
                      <th className="py-2.5 px-2.5 border-r border-slate-600 text-right whitespace-nowrap">
                        Claim Amt (Rs.)
                      </th>
                      <th className="py-2.5 px-2.5 border-r border-slate-600 text-right whitespace-nowrap">
                        Sanctioned Amt (Rs.)
                      </th>
                      <th className="py-2.5 px-2.5 border-r border-slate-600 whitespace-nowrap">
                        Printed By
                      </th>
                      <th className="py-2.5 px-3 text-center whitespace-nowrap">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPrintedRecords.map((rec, idx) => {
                      const dcNums = parseIpBillBookIdList(rec.dcBillNumbersJson);
                      const startYr = getFyStartYear(rec.fyShort);
                      return (
                        <tr
                          key={rec.id}
                          className={`border-b border-slate-200 ${
                            idx % 2 === 1 ? 'bg-slate-50/60' : 'bg-white'
                          } hover:bg-teal-50/50`}
                        >
                          <td className="py-2.5 px-3 border-r border-slate-200 font-mono font-bold text-slate-900 whitespace-nowrap">
                            {rec.printRef}
                          </td>
                          <td className="py-2.5 px-2.5 border-r border-slate-200 text-center font-mono text-slate-700 whitespace-nowrap">
                            {rec.printDate}
                          </td>
                          <td className="py-2.5 px-2.5 border-r border-slate-200 text-center whitespace-nowrap">
                            <div className="font-mono font-semibold text-slate-900">
                              {rec.fyShort}
                            </div>
                            {startYr && (
                              <div className="text-[10px] text-slate-500">
                                Starting 01-04-{startYr}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 border-r border-slate-200 font-mono text-[11px] text-slate-800 max-w-xs">
                            {dcNums.length > 0 ? dcNums.join(', ') : '—'}
                          </td>
                          <td className="py-2.5 px-2.5 border-r border-slate-200 text-center whitespace-nowrap">
                            <span className="font-semibold text-slate-900">
                              {rec.dcBillCount} DC
                            </span>
                            <span className="text-slate-500">
                              {' '}· {formatBillCountLabel(rec.rowCount)}
                            </span>
                          </td>
                          <td className="py-2.5 px-2.5 border-r border-slate-200 text-right font-mono text-slate-900 whitespace-nowrap">
                            {formatRs(rec.totalClaimedAmount)}
                          </td>
                          <td className="py-2.5 px-2.5 border-r border-slate-200 text-right font-mono font-semibold text-emerald-800 whitespace-nowrap">
                            {formatRs(rec.totalSanctionedAmount)}
                          </td>
                          <td className="py-2.5 px-2.5 border-r border-slate-200 text-slate-700 whitespace-nowrap">
                            {rec.createdByUsername}
                          </td>
                          <td className="py-2.5 px-3 text-center whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveSnapshotGroups(null);
                                  setSelectedPrintedRecord(rec);
                                  setPrintPaperSize(rec.paperSize || paperSize);
                                  setPrintOrientation(rec.orientation || orientation);
                                  setShowPrintPreview(true);
                                }}
                                className="px-2.5 py-1 text-[11px] font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 inline-flex items-center gap-1"
                              >
                                <Eye className="w-3 h-3" />
                                <span>View / Reprint</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeletePrintedCopy(rec)}
                                disabled={deletingPrintId === rec.id}
                                className="px-2 py-1 text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100 disabled:opacity-50 inline-flex items-center gap-1"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>
                                  {deletingPrintId === rec.id
                                    ? 'Returning...'
                                    : 'Return to Pending'}
                                </span>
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
        </>
      ) : (
        <>
          {/* Pending Ledger Header & Actions */}
          <div className="no-print bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <BookOpen className="w-4 h-4 text-teal-700 shrink-0" />
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                    MR Insured person (IP) bill book
                  </h2>
                  <span className="px-2 py-0.5 text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-md whitespace-nowrap">
                    Pending Print Copy
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  Shows unprinted DC Bills starting with the Financial Year header. Printing saves a copy to <strong className="text-slate-700">MR Insured person (IP) bill book printed</strong> and removes it from Pending.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onToggleShowAll}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                    showAllDcBills
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {showAllDcBills ? 'Showing All DC Bills' : 'Show All DC Bills'}
                </button>

                <button
                  type="button"
                  onClick={() => void handleExportExcel()}
                  disabled={exportingExcel || visibleGroups.length === 0}
                  className="px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>{exportingExcel ? 'Exporting...' : 'Excel (.xlsx)'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleExportPdf()}
                  disabled={exportingPdf || visibleGroups.length === 0}
                  className="px-2.5 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>{exportingPdf ? 'Exporting...' : 'PDF Report'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedPrintedRecord(null);
                    setActiveSnapshotGroups(null);
                    setShowPrintPreview(true);
                  }}
                  disabled={visibleGroups.length === 0}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Ledger</span>
                </button>
              </div>
            </div>

            {/* Summary KPI Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                <p className="text-[11px] font-medium text-slate-500">Pending DC Bills</p>
                <p className="mt-0.5 text-base font-bold font-mono text-slate-900">
                  {totals.dcBillCount}
                </p>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                <p className="text-[11px] font-medium text-slate-500">Ledger Bills</p>
                <p className="mt-0.5 text-base font-bold font-mono text-slate-900">
                  {totals.billCount}
                </p>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                <p className="text-[11px] font-medium text-slate-500">Claim Amount</p>
                <p className="mt-0.5 text-sm sm:text-base font-bold font-mono text-slate-900">
                  ₹{formatRs(totals.claimed)}
                </p>
              </div>
              <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2.5">
                <p className="text-[11px] font-medium text-emerald-800">
                  Sanctioned · {totals.paidCount} UTR recorded
                </p>
                <p className="mt-0.5 text-sm sm:text-base font-bold font-mono text-emerald-900">
                  ₹{formatRs(totals.sanctioned)}
                </p>
              </div>
            </div>

            {/* Filter Chips */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['all', 'All Bills'],
                    ['above_10000', 'Above Rs. 10,000'],
                    ['below_10000', 'Rs. 10,000 & Below'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSlabFilter(id)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap ${
                      slabFilter === id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {availableFys.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor="mr-ip-bill-book-fy"
                    className="text-xs font-medium text-slate-600 whitespace-nowrap"
                  >
                    Financial Year:
                  </label>
                  <select
                    id="mr-ip-bill-book-fy"
                    value={fyFilter}
                    onChange={(e) => setFyFilter(e.target.value)}
                    className="px-2.5 py-1 text-xs font-mono border border-slate-300 rounded-md bg-white text-slate-800"
                  >
                    <option value="all">All FY</option>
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
                </div>
              )}
            </div>
          </div>

          {printSuccessNotice && (
            <div className="no-print p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>{printSuccessNotice}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {onViewPrintedTab && (
                  <button
                    type="button"
                    onClick={onViewPrintedTab}
                    className="px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 rounded hover:bg-emerald-800 inline-flex items-center gap-1"
                  >
                    <span>Open Printed Copy</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPrintSuccessNotice(null)}
                  className="px-2 py-1 text-[11px] font-medium text-emerald-800 bg-white border border-emerald-200 rounded hover:bg-emerald-50"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {(dcBillsError || exportError) && (
            <div className="no-print p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-center justify-between gap-2">
              <span>{dcBillsError || exportError}</span>
              {dcBillsError ? (
                <button
                  type="button"
                  onClick={onRetryLoad}
                  className="px-2.5 py-1 text-[11px] font-medium text-red-800 bg-white border border-red-200 rounded hover:bg-red-50"
                >
                  Retry
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setExportError(null)}
                  className="px-2 py-1 text-[11px] font-medium text-red-800 bg-white border border-red-200 rounded hover:bg-red-50"
                >
                  Dismiss
                </button>
              )}
            </div>
          )}

          {/* Main Ledger Book Register with Kannada Header & FY Start */}
          <div className="bg-white border-2 border-slate-800 rounded-xl overflow-hidden shadow-xs">
            <div className="px-4 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={OFFICE_INFO.logoPath}
                  alt="ESIS Logo"
                  className="w-10 h-10 object-contain bg-white rounded p-0.5 shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-teal-200">
                    {KANNADA_OFFICE_INFO.government}
                  </p>
                  <p className="text-xs sm:text-sm font-bold leading-snug">
                    {KANNADA_OFFICE_INFO.title}
                  </p>
                  <p className="text-[11px] text-slate-300 leading-snug">
                    {KANNADA_OFFICE_INFO.dispensary} · {KANNADA_OFFICE_INFO.address}
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0 space-y-0.5">
                <p className="text-xs sm:text-sm font-bold uppercase tracking-wide">
                  MR Insured person (IP) bill book
                </p>
                <p className="text-[11px] font-semibold text-amber-300">
                  Pending Print Copy · {totals.dcBillCount} DC Bills · {formatBillCountLabel(totals.billCount)}
                </p>
                <p className="text-[11px] font-mono font-semibold text-teal-200">
                  {getHeaderFyLabel(visibleGroups, true)}
                </p>
              </div>
            </div>

            {dcBillsLoading || printedLoading ? (
              <div className="py-10 text-center text-xs text-slate-500">
                Loading MR Insured person (IP) bill book...
              </div>
            ) : visibleGroups.length === 0 ? (
              <div className="py-10 px-4 text-center space-y-2.5">
                <p className="text-xs font-semibold text-slate-700">
                  {printedDcBillIds.size > 0 && savedDcBills.every((b) => printedDcBillIds.has(b.id))
                    ? 'All saved DC Bills have been printed.'
                    : 'No pending DC Bills match the current filter.'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {onViewPrintedTab && printedRecords.length > 0 && (
                    <button
                      type="button"
                      onClick={onViewPrintedTab}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 inline-flex items-center gap-1.5"
                    >
                      <span>View MR Insured person (IP) bill book printed</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {!showAllDcBills && savedDcBills.length > 0 && (
                    <button
                      type="button"
                      onClick={onToggleShowAll}
                      className="px-3 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100"
                    >
                      Show All {savedDcBills.length} Saved DC Bills
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-800 text-white border-b-2 border-slate-900 text-[11px] font-semibold">
                      <th className="py-2.5 px-2 border-r border-slate-600 text-center whitespace-nowrap">
                        S.No
                      </th>
                      <th className="py-2.5 px-2 border-r border-slate-600 text-center whitespace-nowrap">
                        Bill s.no &amp; Received Date
                      </th>
                      <th className="py-2.5 px-2 border-r border-slate-600 text-center whitespace-nowrap">
                        Mobile Number
                      </th>
                      <th className="py-2.5 px-2.5 border-r border-slate-600 whitespace-nowrap">
                        Insured Person Name
                      </th>
                      <th className="py-2.5 px-2 border-r border-slate-600 whitespace-nowrap">
                        Insurance Number (IP)
                      </th>
                      <th className="py-2.5 px-2 border-r border-slate-600 whitespace-nowrap">
                        Relative to Insured Person (IP)
                      </th>
                      <th className="py-2.5 px-2 border-r border-slate-600 whitespace-nowrap">
                        Bill Type
                      </th>
                      <th className="py-2.5 px-2 border-r border-slate-600 text-right whitespace-nowrap">
                        Claim Amount (Rs.)
                      </th>
                      <th className="py-2.5 px-2 border-r border-slate-600 text-right whitespace-nowrap">
                        Sanctioned Amount (Rs.)
                      </th>
                      <th className="py-2.5 px-2 border-r border-slate-600 text-center whitespace-nowrap">
                        Send for Payment Date
                      </th>
                      <th className="py-2.5 px-2.5 border-r border-slate-600 whitespace-nowrap">
                        Bank Name
                      </th>
                      <th className="py-2.5 px-2 border-r border-slate-600 whitespace-nowrap">
                        Payment UTR No.
                      </th>
                      <th className="py-2.5 px-2 text-center whitespace-nowrap">
                        Date Payment
                      </th>
                    </tr>
                  </thead>
                  <tbody>{renderLedgerRows(false, visibleGroups)}</tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* Print Preview Modal (shared by Pending Print & Printed Copy Reprint) */}
      {showPrintPreview &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="MR Insured Person (IP) Bill Book Print Preview"
            className="no-print fixed inset-0 z-50 flex flex-col bg-slate-900/75 backdrop-blur-[2px]"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setActiveSnapshotGroups(null);
                setShowPrintPreview(false);
              }
            }}
          >
            <div className="bg-white border-b border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2 shadow-sm">
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900">
                  {selectedPrintedRecord
                    ? `Printed Copy — ${selectedPrintedRecord.printRef} (${selectedPrintedRecord.printDate})`
                    : 'Print Preview — MR Insured person (IP) bill book (Pending Print Copy)'}
                </p>
                <p className="text-xs text-slate-500">
                  {previewTotals.dcBillCount} DC Bills · {formatBillCountLabel(previewTotals.billCount)} · Auto-numbered headers (Page -01-, Page -02-, ...)
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Preview paper size"
                  value={printPaperSize}
                  onChange={(e) => setPrintPaperSize(e.target.value as PaperSizeOption)}
                  className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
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
                    setPrintOrientation(e.target.value as OrientationOption)
                  }
                  className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  <option value="landscape">Landscape</option>
                  <option value="portrait">Portrait</option>
                </select>
                <select
                  aria-label="Preview duplex edge binding"
                  value={duplexEdge}
                  onChange={(e) =>
                    setDuplexEdge(e.target.value as DuplexEdgeOption)
                  }
                  className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  {DUPLEX_EDGE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => void handleExportExcel(previewGroups)}
                  disabled={exportingExcel}
                  className="px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 inline-flex items-center gap-1"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportPdf(previewGroups)}
                  disabled={exportingPdf}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 inline-flex items-center gap-1"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => void triggerPrint()}
                  disabled={savingPrint || previewGroups.length === 0}
                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>
                    {savingPrint
                      ? 'Saving...'
                      : selectedPrintedRecord
                        ? 'Reprint Now'
                        : 'Print Now'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveSnapshotGroups(null);
                    setShowPrintPreview(false);
                  }}
                  aria-label="Close print preview"
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Close</span>
                </button>
              </div>
            </div>

            <div
              className="flex-1 overflow-auto p-4 sm:p-6 bg-slate-200/80"
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  setActiveSnapshotGroups(null);
                  setShowPrintPreview(false);
                }
              }}
            >
              <div
                style={{
                  width: `${scale.sheetWidthMm}mm`,
                  minHeight: `${scale.sheetMinHeightMm}mm`,
                }}
                className="mx-auto bg-white shadow-xl border border-slate-300 p-3 box-border"
              >
                {/* Printable Official Kannada Letterhead */}
                <div
                  className={`flex items-center justify-between border-b-2 border-slate-900 ${scale.headerPad}`}
                >
                  <div className="flex items-center gap-2.5">
                    <img
                      src={OFFICE_INFO.logoPath}
                      alt="ESIS Logo"
                      className={`${scale.logoSize} object-contain shrink-0`}
                    />
                    <div>
                      <p className={`${scale.govText} font-semibold text-slate-800`}>
                        {KANNADA_OFFICE_INFO.government}
                      </p>
                      <p className={`${scale.titleText} font-bold text-slate-950`}>
                        {KANNADA_OFFICE_INFO.title}
                      </p>
                      <p className={`${scale.subTitleText} font-semibold text-slate-900`}>
                        {KANNADA_OFFICE_INFO.dispensary} {KANNADA_OFFICE_INFO.address}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className={`${scale.titleText} font-bold text-slate-950 uppercase`}>
                      MR Insured person (IP) bill book
                    </p>
                    <p className={`${scale.metaText} font-semibold text-slate-900`}>
                      {getHeaderFyLabel(previewGroups, true)}
                    </p>
                    <p className={`${scale.metaText} font-mono font-semibold text-slate-700`}>
                      {selectedPrintedRecord
                        ? `Ref: ${selectedPrintedRecord.printRef} · Printed: ${selectedPrintedRecord.printDate} · `
                        : ''}
                      DC Bills: {previewTotals.dcBillCount} | Bills: {previewTotals.billCount}
                    </p>
                  </div>
                </div>

                {/* Printable Ledger Table */}
                <table
                  className={`w-full border-collapse border border-slate-900 table-fixed ${scale.tableText}`}
                >
                  <colgroup>
                    <col style={{ width: '4%' }} />
                    <col style={{ width: '8.5%' }} />
                    <col style={{ width: '7.5%' }} />
                    <col style={{ width: '10.5%' }} />
                    <col style={{ width: '8.5%' }} />
                    <col style={{ width: '6.5%' }} />
                    <col style={{ width: '7%' }} />
                    <col style={{ width: '7.5%' }} />
                    <col style={{ width: '7.5%' }} />
                    <col style={{ width: '7%' }} />
                    <col style={{ width: '10%' }} />
                    <col style={{ width: '9%' }} />
                    <col style={{ width: '6.5%' }} />
                  </colgroup>
                  <thead className="bg-slate-200 border-b border-slate-900">
                    <tr>
                      <th className={`${scale.headPad} border-r border-slate-700 text-center`}>
                        S.No
                      </th>
                      <th className={`${scale.headPad} border-r border-slate-700 text-center`}>
                        Bill s.no &amp; Received Date
                      </th>
                      <th className={`${scale.headPad} border-r border-slate-700 text-center`}>
                        Mobile No.
                      </th>
                      <th className={`${scale.headPad} border-r border-slate-700 text-left`}>
                        Insured Person Name
                      </th>
                      <th className={`${scale.headPad} border-r border-slate-700 text-left`}>
                        Insurance No. (IP)
                      </th>
                      <th className={`${scale.headPad} border-r border-slate-700 text-left`}>
                        Relative to IP
                      </th>
                      <th className={`${scale.headPad} border-r border-slate-700 text-left`}>
                        Bill Type
                      </th>
                      <th className={`${scale.headPad} border-r border-slate-700 text-right`}>
                        Claim Amt (Rs.)
                      </th>
                      <th className={`${scale.headPad} border-r border-slate-700 text-right`}>
                        Sanctioned Amt (Rs.)
                      </th>
                      <th className={`${scale.headPad} border-r border-slate-700 text-center`}>
                        Send for Pay Date
                      </th>
                      <th className={`${scale.headPad} border-r border-slate-700 text-left`}>
                        Bank Name
                      </th>
                      <th className={`${scale.headPad} border-r border-slate-700 text-left`}>
                        Payment UTR No.
                      </th>
                      <th className={`${scale.headPad} text-center`}>
                        Date Payment
                      </th>
                    </tr>
                  </thead>
                  <tbody>{renderLedgerRows(true, previewGroups)}</tbody>
                </table>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Isolated Print Portal to prevent double printing with on-screen ledger */}
      {showPrintPreview &&
        createPortal(
          <div id="a4-ip-bill-book-print-portal" className="hidden print:block bg-white text-slate-950">
            <div
              className={`flex items-center justify-between border-b-2 border-slate-900 ${scale.headerPad}`}
            >
              <div className="flex items-center gap-2.5">
                <img
                  src={OFFICE_INFO.logoPath}
                  alt="ESIS Logo"
                  className={`${scale.logoSize} object-contain shrink-0`}
                />
                <div>
                  <p className={`${scale.govText} font-semibold text-slate-800`}>
                    {KANNADA_OFFICE_INFO.government}
                  </p>
                  <p className={`${scale.titleText} font-bold text-slate-950`}>
                    {KANNADA_OFFICE_INFO.title}
                  </p>
                  <p className={`${scale.subTitleText} font-semibold text-slate-900`}>
                    {KANNADA_OFFICE_INFO.dispensary} {KANNADA_OFFICE_INFO.address}
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <p className={`${scale.titleText} font-bold text-slate-950 uppercase`}>
                  MR Insured person (IP) bill book
                </p>
                <p className={`${scale.metaText} font-semibold text-slate-900`}>
                  {getHeaderFyLabel(previewGroups, true)}
                </p>
                <p className={`${scale.metaText} font-mono font-semibold text-slate-700`}>
                  {selectedPrintedRecord
                    ? `Ref: ${selectedPrintedRecord.printRef} · Printed: ${selectedPrintedRecord.printDate} · `
                    : ''}
                  DC Bills: {previewTotals.dcBillCount} | Bills: {previewTotals.billCount}
                </p>
              </div>
            </div>

            <table
              className={`w-full border-collapse border border-slate-900 table-fixed ${scale.tableText}`}
            >
              <colgroup>
                <col style={{ width: '4%' }} />
                <col style={{ width: '8.5%' }} />
                <col style={{ width: '7.5%' }} />
                <col style={{ width: '10.5%' }} />
                <col style={{ width: '8.5%' }} />
                <col style={{ width: '6.5%' }} />
                <col style={{ width: '7%' }} />
                <col style={{ width: '7.5%' }} />
                <col style={{ width: '7.5%' }} />
                <col style={{ width: '7%' }} />
                <col style={{ width: '10%' }} />
                <col style={{ width: '9%' }} />
                <col style={{ width: '6.5%' }} />
              </colgroup>
              <thead className="bg-slate-200 border-b border-slate-900">
                <tr>
                  <th className={`${scale.headPad} border-r border-slate-700 text-center`}>
                    S.No
                  </th>
                  <th className={`${scale.headPad} border-r border-slate-700 text-center`}>
                    Bill s.no &amp; Received Date
                  </th>
                  <th className={`${scale.headPad} border-r border-slate-700 text-center`}>
                    Mobile No.
                  </th>
                  <th className={`${scale.headPad} border-r border-slate-700 text-left`}>
                    Insured Person Name
                  </th>
                  <th className={`${scale.headPad} border-r border-slate-700 text-left`}>
                    Insurance No. (IP)
                  </th>
                  <th className={`${scale.headPad} border-r border-slate-700 text-left`}>
                    Relative to IP
                  </th>
                  <th className={`${scale.headPad} border-r border-slate-700 text-left`}>
                    Bill Type
                  </th>
                  <th className={`${scale.headPad} border-r border-slate-700 text-right`}>
                    Claim Amt (Rs.)
                  </th>
                  <th className={`${scale.headPad} border-r border-slate-700 text-right`}>
                    Sanctioned Amt (Rs.)
                  </th>
                  <th className={`${scale.headPad} border-r border-slate-700 text-center`}>
                    Send for Pay Date
                  </th>
                  <th className={`${scale.headPad} border-r border-slate-700 text-left`}>
                    Bank Name
                  </th>
                  <th className={`${scale.headPad} border-r border-slate-700 text-left`}>
                    Payment UTR No.
                  </th>
                  <th className={`${scale.headPad} text-center`}>
                    Date Payment
                  </th>
                </tr>
              </thead>
              <tbody>{renderLedgerRows(true, previewGroups)}</tbody>
            </table>
          </div>,
          document.body
        )}
    </section>
  );
};
