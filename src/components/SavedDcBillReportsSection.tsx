import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  FileSpreadsheet,
  FolderOpen,
  Printer,
  RefreshCw,
  Save,
  X,
} from 'lucide-react';
import { useConfirm } from '../contexts/ConfirmContext';
import { useNudi } from '../contexts/NudiContext';
import { OfficeLetterhead } from './OfficeLetterhead';
import { formatFriendlyError } from '../lib/firebase';
import { syncClaimsSettlementFromDcBill } from '../services/claimsService';
import {
  parseDcRows,
  parseIncludedClaimIds,
  parseSettlementDetails,
  saveDcBillSettlementDetails,
} from '../services/dcBillService';
import { resyncPaidPublicStatus } from '../services/publicStatusService';
import { findDuplicateUtrsInDb } from '../services/sequenceAndDuplicateService';
import {
  OrientationOption,
  PaperSizeOption,
} from '../services/reportExportService';
import {
  buildPrintPageStyle,
  clearDynamicPrintPageStyle,
  DUPLEX_EDGE_OPTIONS,
  DuplexEdgeOption,
  getDuplexEdgeLabel,
  getPrintSheetScale,
  PRINT_CELL_WRAP,
  PRINT_NUM_WRAP,
} from '../utils/printLayout';
import {
  DcBillRecord,
  DcBillRowState,
  formatDdMmYyyy,
  formatRs,
  hasAdminAccess,
  hasVerifierAccess,
  IpBankAccount,
  isoToDdMmYyyy,
  OFFICE_INFO,
  ReimbursementClaim,
  StaffPublic,
} from '../types/claims';

interface SavedDcBillReportsSectionProps {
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
  onSettlementSaved: (billId: string, newJson: string) => void;
  actor?: StaffPublic;
  paperSize: PaperSizeOption;
  orientation: OrientationOption;
  periodLabel: string;
  search: string;
}

type SlabFilter = 'all' | 'above_10000' | 'below_10000';

interface SettlementDraft {
  amountSanctionedDate: string;
  bankUtrNumber: string;
}

interface DetailedRow {
  rowKey: string;
  bill: DcBillRecord;
  claimId: string;
  claim?: ReimbursementClaim;
  dcBillNumber: string;
  dcBillDate: string;
  serialNumber: string;
  ipNumber: string;
  ipName: string;
  billType: string;
  receivedDate: string;
  sentToCaseworkDate: string;
  sentToVerifyDate: string;
  sentToDcBillDate: string;
  sentToStatementDate: string;
  forwardedToPaymentDate: string;
  dcBillSaveDate: string;
  accountNumber: string;
  bankName: string;
  branchName: string;
  ifscCode: string;
  micrCode: string;
  claimedAmount: number;
  sanctionedAmount: number;
  savedSanctionedDate: string;
  savedUtrNumber: string;
  isAbove10k: boolean;
}

function parseNumeric(raw?: string): number {
  if (!raw) return 0;
  const cleaned = String(raw)
    .replace(/₹|Rs\.?|INR/gi, '')
    .replace(/,/g, '')
    .replace(/\s+/g, '')
    .trim();
  if (!cleaned) return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : 0;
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

function formatTimestampDdMmYyyy(ts?: { toDate?: () => Date } | null): string {
  try {
    if (ts && typeof ts.toDate === 'function') {
      return formatDdMmYyyy(ts.toDate());
    }
  } catch {
    // ignore
  }
  return '';
}

function toInputDateValue(raw?: string): string {
  const val = (raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) return val;
  const dm = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(val);
  if (dm) return `${dm[3]}-${dm[2]}-${dm[1]}`;
  return '';
}

function formatPrintDate(raw?: string): string {
  if (!raw) return '—';
  return formatAnyDateDdMmYyyy(raw);
}

function isBillAbove10k(b: DcBillRecord): boolean {
  return (
    (b.grossSanctionTotal || 0) > 10000 ||
    (b.totalClaimedAmount || 0) > 10000
  );
}

export const SavedDcBillReportsSection: React.FC<
  SavedDcBillReportsSectionProps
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
  onSettlementSaved,
  actor,
  paperSize,
  orientation,
  periodLabel,
  search,
}) => {
  const [viewMode, setViewMode] = useState<'detailed' | 'summary'>('detailed');
  const [slabFilter, setSlabFilter] = useState<SlabFilter>('all');
  const [drafts, setDrafts] = useState<Record<string, SettlementDraft>>({});
  const confirmAction = useConfirm();
  const { bi } = useNudi();
  const [savingKeys, setSavingKeys] = useState<Record<string, boolean>>({});
  const [savingAll, setSavingAll] = useState(false);
  const [resyncingPaid, setResyncingPaid] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showPrintPreview, setShowPrintPreview] = useState(false);
  const [modalPaperSize, setModalPaperSize] =
    useState<PaperSizeOption>(paperSize);
  const [modalOrientation, setModalOrientation] =
    useState<OrientationOption>(orientation);
  const [modalDuplexEdge, setModalDuplexEdge] =
    useState<DuplexEdgeOption>('none');
  const pageStyleRef = useRef<HTMLStyleElement | null>(null);

  const claimById = useMemo(() => {
    const map = new Map<string, ReimbursementClaim>();
    for (const c of claims) map.set(c.id, c);
    return map;
  }, [claims]);

  const allDetailedRows = useMemo<DetailedRow[]>(() => {
    const out: DetailedRow[] = [];
    const q = search.trim().toLowerCase();

    for (const bill of filteredDcBills) {
      const rowsMap = parseDcRows(bill.rowsJson);
      const settlementMap = parseSettlementDetails(bill.settlementDetailsJson);
      const parsedIds = parseIncludedClaimIds(bill.includedClaimIdsJson);
      const claimIds = Array.from(
        new Set(
          (parsedIds && parsedIds.length > 0
            ? parsedIds
            : Object.keys(rowsMap)
          ).filter(Boolean)
        )
      );
      const dcBillSaveDate =
        formatAnyDateDdMmYyyy(bill.billDate) !== '—'
          ? formatAnyDateDdMmYyyy(bill.billDate)
          : formatTimestampDdMmYyyy(bill.createdAt) || '—';

      for (const claimId of claimIds) {
        const claim = claimById.get(claimId);
        const row = rowsMap[claimId];
        const linked = claim ? bankMap[claim.ipKey] : undefined;
        const settlement = settlementMap[claimId];
        const claimedAmount = Number(claim?.claimedAmount || 0);
        const sanctionedAmount = getRowSanctionAmount(row, claim);
        const isAbove10k =
          isBillAbove10k(bill) ||
          claimedAmount > 10000 ||
          sanctionedAmount > 10000;

        const item: DetailedRow = {
          rowKey: `${bill.id}__${claimId}`,
          bill,
          claimId,
          claim,
          dcBillNumber: bill.dcBillNumber,
          dcBillDate: bill.billDate,
          serialNumber: claim?.serialNumber || '—',
          ipNumber: claim?.insuredNumber || linked?.insuredNumber || '—',
          ipName:
            (linked?.insuredName || '').trim() ||
            (row?.ipAltName || '').trim() ||
            (claim?.insuredFullName || '').trim() ||
            '—',
          billType: row?.billTypeOverride || claim?.billType || 'Medicine',
          receivedDate: claim?.receivedDate || '—',
          sentToCaseworkDate: claim?.sentToCaseworkAtIso
            ? formatAnyDateDdMmYyyy(claim.sentToCaseworkAtIso)
            : claim?.sentToCasework
              ? 'Sent'
              : '—',
          sentToVerifyDate: claim?.sentToVerifyAtIso
            ? formatAnyDateDdMmYyyy(claim.sentToVerifyAtIso)
            : claim?.sentToVerify
              ? 'Sent'
              : '—',
          sentToDcBillDate: claim?.sentToDcBillAtIso
            ? formatAnyDateDdMmYyyy(claim.sentToDcBillAtIso)
            : claim?.sentToDcBill
              ? 'Sent'
              : '—',
          sentToStatementDate: claim?.sentToStatementAtIso
            ? formatAnyDateDdMmYyyy(claim.sentToStatementAtIso)
            : claim?.sentToStatement
              ? 'Sent'
              : '—',
          forwardedToPaymentDate: claim?.forwardedToPaymentAtIso
            ? formatAnyDateDdMmYyyy(claim.forwardedToPaymentAtIso)
            : claim?.forwardedToPayment
              ? 'Forwarded'
              : '—',
          dcBillSaveDate,
          accountNumber:
            (linked?.accountNumber || '').trim() ||
            (claim?.accountNumber || '').trim() ||
            '—',
          bankName:
            (linked?.bankName || '').trim() ||
            (claim?.bankName || '').trim() ||
            '—',
          branchName:
            (linked?.branchName || '').trim() ||
            (claim?.branchName || '').trim() ||
            '',
          ifscCode:
            (linked?.ifscCode || '').trim() ||
            (claim?.ifscCode || '').trim() ||
            '—',
          micrCode:
            (linked?.micrCode || '').trim() ||
            (claim?.micrCode || '').trim() ||
            '',
          claimedAmount,
          sanctionedAmount,
          savedSanctionedDate: settlement?.amountSanctionedDate || '',
          savedUtrNumber: settlement?.bankUtrNumber || '',
          isAbove10k,
        };

        if (q && !showAllDcBills) {
          const hay = [
            item.dcBillNumber,
            item.serialNumber,
            item.ipNumber,
            item.ipName,
            item.bankName,
            item.branchName,
            item.accountNumber,
            item.ifscCode,
            item.savedUtrNumber,
            drafts[item.rowKey]?.bankUtrNumber || '',
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) continue;
        }

        out.push(item);
      }
    }

    return out;
  }, [filteredDcBills, claimById, bankMap, search, showAllDcBills, drafts]);

  const slabCounts = useMemo(() => {
    let above = 0;
    let below = 0;
    for (const r of allDetailedRows) {
      if (r.isAbove10k) above += 1;
      else below += 1;
    }
    return { all: allDetailedRows.length, above, below };
  }, [allDetailedRows]);

  const detailedRows = useMemo(() => {
    if (slabFilter === 'above_10000') {
      return allDetailedRows.filter((r) => r.isAbove10k);
    }
    if (slabFilter === 'below_10000') {
      return allDetailedRows.filter((r) => !r.isAbove10k);
    }
    return allDetailedRows;
  }, [allDetailedRows, slabFilter]);

  const displayedDcBills = useMemo(() => {
    if (slabFilter === 'all') return filteredDcBills;
    const matchedBillIds = new Set(detailedRows.map((r) => r.bill.id));
    return filteredDcBills.filter((b) => {
      if (matchedBillIds.has(b.id)) return true;
      const above = isBillAbove10k(b);
      return slabFilter === 'above_10000' ? above : !above;
    });
  }, [filteredDcBills, detailedRows, slabFilter]);

  const slabFilterLabel =
    slabFilter === 'above_10000'
      ? 'Above Rs. 10,000'
      : slabFilter === 'below_10000'
        ? 'Rs. 10,000 & Below'
        : 'All DC Bills';

  const getEffectiveDraft = (row: DetailedRow): SettlementDraft => {
    const existing = drafts[row.rowKey];
    if (existing) return existing;
    return {
      amountSanctionedDate: toInputDateValue(row.savedSanctionedDate),
      bankUtrNumber: row.savedUtrNumber,
    };
  };

  const dirtyRows = useMemo(() => {
    return allDetailedRows.filter((row) => {
      const d = drafts[row.rowKey];
      if (!d) return false;
      return (
        d.amountSanctionedDate.trim() !==
          toInputDateValue(row.savedSanctionedDate) ||
        d.bankUtrNumber.trim().toUpperCase() !==
          row.savedUtrNumber.trim().toUpperCase()
      );
    });
  }, [allDetailedRows, drafts]);

  const updateDraftField = (
    row: DetailedRow,
    field: keyof SettlementDraft,
    value: string
  ) => {
    setSaveNotice(null);
    setSaveError(null);
    setDrafts((prev) => {
      const base = prev[row.rowKey] || {
        amountSanctionedDate: toInputDateValue(row.savedSanctionedDate),
        bankUtrNumber: row.savedUtrNumber,
      };
      return {
        ...prev,
        [row.rowKey]: {
          ...base,
          [field]: field === 'bankUtrNumber' ? value.toUpperCase() : value,
        },
      };
    });
  };

  const handleSaveRow = async (row: DetailedRow) => {
    if (!actor) return;
    const d = getEffectiveDraft(row);
    const cleanUtr = (d.bankUtrNumber || '').trim().toUpperCase();
    const dupUtrs =
      cleanUtr.length >= 4
        ? await findDuplicateUtrsInDb([cleanUtr], new Set([row.claimId]))
        : [];
    const hasDup = dupUtrs.length > 0;
    const ok = await confirmAction({
      tone: hasDup ? 'danger' : 'save',
      title: hasDup ? 'Duplicate UTR Number — Save Anyway?' : 'Save Settlement Details?',
      message: hasDup
        ? `UTR "${cleanUtr}" is already recorded on ${dupUtrs
            .map((m) => `S.No ${m.serialNumber} (IP ${m.insuredNumber})`)
            .join(', ')}. Confirm only if one bank batch payment truly covers multiple bills.`
        : 'Confirm saving the sanction date and bank UTR number for this bill.',
      details: [
        { label: 'DC Bill No.', value: row.dcBillNumber },
        { label: 'IP Number', value: row.ipNumber },
        {
          label: 'Sanction Date',
          value: d.amountSanctionedDate || '—',
        },
        { label: 'UTR Number', value: d.bankUtrNumber || '—' },
      ],
      confirmLabel: hasDup ? 'Save Duplicate UTR' : 'Save Details',
    });
    if (!ok) return;
    setSavingKeys((prev) => ({ ...prev, [row.rowKey]: true }));
    setSaveError(null);
    setSaveNotice(null);
    try {
      const newJson = await saveDcBillSettlementDetails(
        row.bill,
        {
          [row.claimId]: {
            amountSanctionedDate: d.amountSanctionedDate,
            bankUtrNumber: d.bankUtrNumber,
          },
        },
        actor
      );
      onSettlementSaved(row.bill.id, newJson);
      let syncMsg = '';
      if (row.claim) {
        try {
          const { settledCount } = await syncClaimsSettlementFromDcBill({
            entries: [
              {
                claim: row.claim,
                amountSanctionedDate: d.amountSanctionedDate,
                bankUtrNumber: d.bankUtrNumber,
                dcBillNumber: row.dcBillNumber,
                ...(row.sanctionedAmount > 0
                  ? { sanctionedAmount: row.sanctionedAmount }
                  : {}),
              },
            ],
            actor,
          });
          if (settledCount > 0) {
            syncMsg = ' Claim marked Settled & Public Tracker updated.';
          } else if (d.bankUtrNumber.trim().length >= 4) {
            syncMsg = ' Claim & Public Tracker synced.';
          }
        } catch (syncErr) {
          setSaveError(
            formatFriendlyError(
              syncErr,
              'DC Bill saved, but syncing settlement status to the claim record failed. Please check permissions or retry.'
            )
          );
        }
      }
      setDrafts((prev) => {
        const copy = { ...prev };
        delete copy[row.rowKey];
        return copy;
      });
      setSaveNotice(
        `Saved sanction date & UTR for DC ${row.dcBillNumber} · IP ${row.ipNumber}.${syncMsg}`
      );
    } catch (err) {
      setSaveError(
        formatFriendlyError(err, 'Unable to save sanction date / UTR number.')
      );
    } finally {
      setSavingKeys((prev) => ({ ...prev, [row.rowKey]: false }));
    }
  };

  const handleSaveAllDirty = async () => {
    if (!actor || dirtyRows.length === 0) return;
    const dirtyClaimIds = new Set(dirtyRows.map((r) => r.claimId));
    const enteredUtrs = dirtyRows
      .map((r) => (getEffectiveDraft(r).bankUtrNumber || '').trim().toUpperCase())
      .filter((u) => u.length >= 4);
    const dupUtrs = await findDuplicateUtrsInDb(enteredUtrs, dirtyClaimIds);
    const hasDup = dupUtrs.length > 0;
    const ok = await confirmAction({
      tone: hasDup ? 'danger' : 'save',
      title: hasDup
        ? 'Duplicate UTR Number Found — Save Anyway?'
        : 'Save All Settlement Updates?',
      message: hasDup
        ? `These UTR numbers are already used on other claims: ${dupUtrs
            .slice(0, 4)
            .map((m) => `${m.utr} → S.No ${m.serialNumber}`)
            .join(', ')}${dupUtrs.length > 4 ? ` (+${dupUtrs.length - 4} more)` : ''}. Confirm only if intentional.`
        : 'Confirm saving all modified sanction dates and bank UTR numbers.',
      details: [
        { label: 'Modified Rows', value: String(dirtyRows.length) },
        ...(hasDup
          ? [{ label: 'Matching UTRs', value: String(dupUtrs.length) }]
          : []),
      ],
      confirmLabel: hasDup ? 'Save All Anyway' : 'Save All',
    });
    if (!ok) return;
    setSavingAll(true);
    setSaveError(null);
    setSaveNotice(null);
    try {
      const byBill = new Map<
        string,
        {
          bill: DcBillRecord;
          updates: Record<
            string,
            { amountSanctionedDate: string; bankUtrNumber: string }
          >;
          keys: string[];
        }
      >();
      for (const row of dirtyRows) {
        const d = getEffectiveDraft(row);
        const existing = byBill.get(row.bill.id) || {
          bill: row.bill,
          updates: {},
          keys: [],
        };
        existing.updates[row.claimId] = {
          amountSanctionedDate: d.amountSanctionedDate,
          bankUtrNumber: d.bankUtrNumber,
        };
        existing.keys.push(row.rowKey);
        byBill.set(row.bill.id, existing);
      }

      const clearedKeys: string[] = [];
      for (const [, group] of byBill.entries()) {
        const newJson = await saveDcBillSettlementDetails(
          group.bill,
          group.updates,
          actor
        );
        onSettlementSaved(group.bill.id, newJson);
        clearedKeys.push(...group.keys);
      }

      const claimSyncEntries = dirtyRows
        .filter((row): row is DetailedRow & { claim: ReimbursementClaim } =>
          Boolean(row.claim)
        )
        .map((row) => {
          const d = getEffectiveDraft(row);
          return {
            claim: row.claim,
            amountSanctionedDate: d.amountSanctionedDate,
            bankUtrNumber: d.bankUtrNumber,
            dcBillNumber: row.dcBillNumber,
            ...(row.sanctionedAmount > 0
              ? { sanctionedAmount: row.sanctionedAmount }
              : {}),
          };
        });
      let settledCount = 0;
      if (claimSyncEntries.length > 0) {
        try {
          const res = await syncClaimsSettlementFromDcBill({
            entries: claimSyncEntries,
            actor,
          });
          settledCount = res.settledCount;
        } catch (syncErr) {
          setSaveError(
            formatFriendlyError(
              syncErr,
              'DC Bills saved, but syncing settlement status to claim records failed. Please check permissions or retry.'
            )
          );
        }
      }

      setDrafts((prev) => {
        const copy = { ...prev };
        for (const k of clearedKeys) delete copy[k];
        return copy;
      });
      setSaveNotice(
        `Saved ${clearedKeys.length} row${clearedKeys.length === 1 ? '' : 's'} with Sanctioned Date & Bank UTR Number.${settledCount > 0 ? ` ${settledCount} claim${settledCount === 1 ? '' : 's'} marked Settled & Public Tracker updated.` : ''}`
      );
    } catch (err) {
      setSaveError(
        formatFriendlyError(err, 'Unable to save all DC Bill report updates.')
      );
    } finally {
      setSavingAll(false);
    }
  };

  const totals = useMemo(() => {
    let claimed = 0;
    let sanctioned = 0;
    for (const r of detailedRows) {
      claimed += r.claimedAmount || 0;
      sanctioned += r.sanctionedAmount || 0;
    }
    return { claimed, sanctioned };
  }, [detailedRows]);

  const executePrint = async (
    targetPaper: PaperSizeOption,
    targetOrientation: OrientationOption
  ) => {
    const ok = await confirmAction({
      tone: 'print',
      title: 'Print Saved DC Bill Reports?',
      message: 'Confirm printing the Saved DC Bill Reports sheet.',
      details: [
        { label: 'Rows', value: String(detailedRows.length) },
        {
          label: 'Paper / Layout',
          value: `${targetPaper.toUpperCase()} (${targetOrientation})`,
        },
        {
          label: 'Total Sanctioned',
          value: `Rs. ${formatRs(totals.sanctioned)}`,
        },
      ],
      confirmLabel: 'Print Report',
    });
    if (!ok) return;
    const previousTitle = document.title;
    const prevOverflow = document.body.style.overflow;
    document.title = `Saved-DC-Bill-Reports-${formatDdMmYyyy()}`;
    const styleId = 'dynamic-print-page-size';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = buildPrintPageStyle(
      targetPaper,
      targetOrientation,
      '8mm 5mm 6mm 5mm',
      7,
      modalDuplexEdge
    );
    document.body.classList.remove(
      'printing-a7-ack',
      'printing-a4-report',
      'printing-a4-dc-bill',
      'printing-a4-grievance',
      'printing-a4-payment',
      'printing-a4-grievance-report',
      'printing-a4-received-list',
      'printing-a4-ip-bill-book'
    );
    document.body.style.overflow = 'visible';
    document.body.classList.add('printing-a4-dc-bill-report');

    const portalEl = document.getElementById('a4-dc-bill-report-print-portal');
    if (portalEl) {
      void portalEl.offsetHeight;
    }

    const cleanup = () => {
      document.title = previousTitle;
      document.body.classList.remove('printing-a4-dc-bill-report');
      document.body.style.overflow = prevOverflow;
      clearDynamicPrintPageStyle();
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    try {
      window.print();
    } catch {
      cleanup();
    }
  };

  const handleOpenPrintPreview = () => {
    setModalPaperSize(paperSize);
    setModalOrientation(orientation);
    setShowPrintPreview(true);
  };

  useEffect(() => {
    if (!showPrintPreview) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowPrintPreview(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [showPrintPreview]);

  useEffect(() => {
    return () => {
      document.body.classList.remove('printing-a4-dc-bill-report');
      if (pageStyleRef.current) {
        pageStyleRef.current.remove();
        pageStyleRef.current = null;
      }
    };
  }, []);

  const handleExportExcel = async () => {
    const ok = await confirmAction({
      tone: 'export',
      title: 'Export DC Bill Reports Excel?',
      message:
        'Confirm exporting the Saved DC Bill Reports table as an Excel (.xlsx) file.',
      details: [
        { label: 'Rows', value: String(detailedRows.length) },
        {
          label: 'Total Sanctioned',
          value: `Rs. ${formatRs(totals.sanctioned)}`,
        },
      ],
      confirmLabel: 'Export Excel',
    });
    if (!ok) return;
    const XLSX = await import('xlsx');
    const headers = [
      'SL No',
      'DC Bill Number',
      'Slab Category',
      'S.No / FY',
      'IP Number',
      'IP Name',
      'Bill Type',
      'Bill Received Date',
      'Sent to Case Worker Date',
      'Sent to Verify Date',
      'Sent to DC Bill Date',
      'Sent to Pharmacist Scrutiny Statement Date',
      'Forwarded to Payment Date',
      'DC Bill Saved Date',
      'Account Number',
      'Bank Name',
      'Branch Name',
      'IFSC Code',
      'MICR Code',
      'Claim Amount (Rs.)',
      'Sanctioned Amount (Rs.)',
      'Amount Sanctioned Date',
      'Bank UTR Number',
    ];
    const rows = detailedRows.map((r, idx) => {
      const d = getEffectiveDraft(r);
      return [
        idx + 1,
        r.dcBillNumber,
        r.isAbove10k ? 'Above Rs. 10,000' : 'Rs. 10,000 & Below',
        r.serialNumber,
        r.ipNumber,
        r.ipName,
        r.billType,
        r.receivedDate,
        r.sentToCaseworkDate,
        r.sentToVerifyDate,
        r.sentToDcBillDate,
        r.sentToStatementDate,
        r.forwardedToPaymentDate,
        r.dcBillSaveDate,
        r.accountNumber,
        r.bankName,
        r.branchName || '—',
        r.ifscCode,
        r.micrCode || '—',
        Number(r.claimedAmount.toFixed(2)),
        Number(r.sanctionedAmount.toFixed(2)),
        formatPrintDate(d.amountSanctionedDate || r.savedSanctionedDate),
        d.bankUtrNumber || r.savedUtrNumber || '',
      ];
    });
    const aoa = [
      [OFFICE_INFO.government],
      [OFFICE_INFO.title],
      [`${OFFICE_INFO.dispensary} · ${OFFICE_INFO.address}`],
      [`Saved DC Bill Reports (${slabFilterLabel}) — ${periodLabel}`],
      [],
      headers,
      ...rows,
      [],
      [
        'TOTAL',
        `${displayedDcBills.length} DC Bills`,
        slabFilterLabel,
        `${detailedRows.length} Bills`,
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
        Number(totals.claimed.toFixed(2)),
        Number(totals.sanctioned.toFixed(2)),
        '',
        '',
      ],
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 6 },
      { wch: 14 },
      { wch: 18 },
      { wch: 13 },
      { wch: 15 },
      { wch: 22 },
      { wch: 16 },
      { wch: 14 },
      { wch: 16 },
      { wch: 14 },
      { wch: 18 },
      { wch: 20 },
      { wch: 16 },
      { wch: 14 },
      { wch: 12 },
      { wch: 15 },
      { wch: 16 },
      { wch: 16 },
      { wch: 22 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Saved DC Bill Reports');
    XLSX.writeFile(wb, `saved-dc-bill-reports-${formatDdMmYyyy()}.xlsx`);
  };

  const renderPrintContent = (
    targetPaper: PaperSizeOption,
    targetOrientation: OrientationOption
  ) => {
    const scale = getPrintSheetScale(targetPaper, targetOrientation, 'ultra');
    const isPortrait = targetOrientation === 'portrait';
    const colWidths = isPortrait
      ? [
          '2.8%',
          '7.5%',
          '7.8%',
          '9.8%',
          '6.4%',
          '6.4%',
          '6.4%',
          '15.8%',
          '6.8%',
          '6.8%',
          '7.2%',
          '16.3%',
        ]
      : [
          '2.5%',
          '7%',
          '7.5%',
          '9.5%',
          '6%',
          '6%',
          '6%',
          '16%',
          '6.5%',
          '6.5%',
          '7.5%',
          '19%',
        ];

    return (
      <div className="bg-white text-black w-full box-border">
        <div
          className={`flex items-start justify-between gap-2 border-b-2 border-slate-900 ${scale.headerPad}`}
        >
          <div className="min-w-0 flex-1">
            <OfficeLetterhead compact lang="both" printCompact />
          </div>
          <div className={`text-right shrink-0 leading-tight ${scale.metaText}`}>
            <p className={`font-bold text-slate-900 uppercase ${scale.subTitleText}`}>
              Saved DC Bill Reports Register
              {slabFilter !== 'all' ? ` — ${slabFilterLabel}` : ''}
            </p>
            <p className="text-slate-700">{periodLabel}</p>
            <p className="text-slate-600">
              DC Bills: {displayedDcBills.length} · Entries: {detailedRows.length}{' '}
              · {targetPaper.toUpperCase()} ({targetOrientation}) ·{' '}
              {formatDdMmYyyy()}
            </p>
          </div>
        </div>

        <table
          className={`w-full table-fixed border-collapse border border-slate-700 ${scale.tableText}`}
        >
          <colgroup>
            {colWidths.map((w, i) => (
              <col key={i} style={{ width: w }} />
            ))}
          </colgroup>
          <thead>
            <tr className="bg-slate-900 text-white">
              <th
                className={`${scale.headPad} ${PRINT_CELL_WRAP} border border-slate-700 text-center`}
              >
                #
              </th>
              <th
                className={`${scale.headPad} ${PRINT_CELL_WRAP} border border-slate-700`}
              >
                DC Bill No
              </th>
              <th
                className={`${scale.headPad} ${PRINT_CELL_WRAP} border border-slate-700`}
              >
                IP No. / S.No
              </th>
              <th
                className={`${scale.headPad} ${PRINT_CELL_WRAP} border border-slate-700`}
              >
                IP Name / Type
              </th>
              <th
                className={`${scale.headPad} ${PRINT_CELL_WRAP} border border-slate-700`}
              >
                Received Date
              </th>
              <th
                className={`${scale.headPad} ${PRINT_CELL_WRAP} border border-slate-700`}
              >
                Sent to CW Date
              </th>
              <th
                className={`${scale.headPad} ${PRINT_CELL_WRAP} border border-slate-700`}
              >
                DC Save Date
              </th>
              <th
                className={`${scale.headPad} ${PRINT_CELL_WRAP} border border-slate-700`}
              >
                Bank Details (A/C, Bank, IFSC)
              </th>
              <th
                className={`${scale.headPad} ${PRINT_CELL_WRAP} border border-slate-700 text-right`}
              >
                Claim (Rs.)
              </th>
              <th
                className={`${scale.headPad} ${PRINT_CELL_WRAP} border border-slate-700 text-right`}
              >
                Sanction (Rs.)
              </th>
              <th
                className={`${scale.headPad} ${PRINT_CELL_WRAP} border border-slate-700`}
              >
                Sanctioned Date
              </th>
              <th
                className={`${scale.headPad} ${PRINT_CELL_WRAP} border border-slate-700`}
              >
                Bank UTR Number
              </th>
            </tr>
          </thead>
          <tbody>
            {detailedRows.length === 0 ? (
              <tr>
                <td
                  colSpan={12}
                  className={`${scale.cellPad} py-3 border border-slate-400 text-center text-slate-600`}
                >
                  No saved DC Bill entries match the current filter.
                </td>
              </tr>
            ) : (
              detailedRows.map((r, idx) => {
                const d = getEffectiveDraft(r);
                return (
                  <tr
                    key={`prt-${r.rowKey}`}
                    className="align-top odd:bg-white even:bg-slate-50"
                  >
                    <td
                      className={`${scale.cellPad} ${PRINT_NUM_WRAP} border border-slate-400 text-center`}
                    >
                      {idx + 1}
                    </td>
                    <td
                      className={`${scale.cellPad} ${PRINT_NUM_WRAP} border border-slate-400`}
                    >
                      <div className="font-bold">{r.dcBillNumber}</div>
                      {r.isAbove10k && (
                        <div className="font-bold text-amber-800">
                          &gt; Rs.10k
                        </div>
                      )}
                    </td>
                    <td
                      className={`${scale.cellPad} ${PRINT_NUM_WRAP} border border-slate-400`}
                    >
                      <div>{r.ipNumber}</div>
                      <div className="text-slate-600">{r.serialNumber}</div>
                    </td>
                    <td
                      className={`${scale.cellPad} ${PRINT_CELL_WRAP} border border-slate-400`}
                    >
                      <div className="font-semibold">{r.ipName}</div>
                      <div className="text-slate-600">{r.billType}</div>
                    </td>
                    <td
                      className={`${scale.cellPad} ${PRINT_NUM_WRAP} border border-slate-400`}
                    >
                      {r.receivedDate}
                    </td>
                    <td
                      className={`${scale.cellPad} ${PRINT_NUM_WRAP} border border-slate-400`}
                    >
                      <div>{r.sentToCaseworkDate}</div>
                      {r.sentToVerifyDate !== '—' && (
                        <div className="text-sky-700 font-semibold">
                          Ver: {r.sentToVerifyDate}
                        </div>
                      )}
                      {r.sentToDcBillDate !== '—' && (
                        <div className="text-teal-700 font-semibold">
                          DC: {r.sentToDcBillDate}
                        </div>
                      )}
                      {r.sentToStatementDate !== '—' && (
                        <div className="text-indigo-700 font-semibold">
                          Stmt: {r.sentToStatementDate}
                        </div>
                      )}
                      {r.forwardedToPaymentDate !== '—' && (
                        <div className="text-emerald-700 font-semibold">
                          Pay: {r.forwardedToPaymentDate}
                        </div>
                      )}
                    </td>
                    <td
                      className={`${scale.cellPad} ${PRINT_NUM_WRAP} border border-slate-400`}
                    >
                      {r.dcBillSaveDate}
                    </td>
                    <td
                      className={`${scale.cellPad} ${PRINT_CELL_WRAP} border border-slate-400`}
                    >
                      <div className="font-mono font-semibold break-all">
                        {r.accountNumber}
                      </div>
                      <div>
                        {r.bankName}
                        {r.branchName ? `, ${r.branchName}` : ''}
                      </div>
                      <div className="font-mono text-slate-700 break-all">
                        {r.ifscCode}
                        {r.micrCode ? ` / ${r.micrCode}` : ''}
                      </div>
                    </td>
                    <td
                      className={`${scale.cellPad} ${PRINT_NUM_WRAP} border border-slate-400 text-right`}
                    >
                      {formatRs(r.claimedAmount)}
                    </td>
                    <td
                      className={`${scale.cellPad} ${PRINT_NUM_WRAP} border border-slate-400 text-right font-semibold`}
                    >
                      {formatRs(r.sanctionedAmount)}
                    </td>
                    <td
                      className={`${scale.cellPad} ${PRINT_NUM_WRAP} border border-slate-400`}
                    >
                      {formatPrintDate(
                        d.amountSanctionedDate || r.savedSanctionedDate
                      )}
                    </td>
                    <td
                      className={`${scale.cellPad} ${PRINT_NUM_WRAP} border border-slate-400 font-semibold`}
                    >
                      {d.bankUtrNumber || r.savedUtrNumber || '—'}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          <tfoot>
            <tr className="bg-slate-100 font-bold">
              <td
                colSpan={8}
                className={`${scale.headPad} ${PRINT_CELL_WRAP} border border-slate-700 text-right`}
              >
                GRAND TOTAL ({detailedRows.length} entries across{' '}
                {displayedDcBills.length} DC Bills)
              </td>
              <td
                className={`${scale.headPad} ${PRINT_NUM_WRAP} border border-slate-700 text-right`}
              >
                {formatRs(totals.claimed)}
              </td>
              <td
                className={`${scale.headPad} ${PRINT_NUM_WRAP} border border-slate-700 text-right`}
              >
                {formatRs(totals.sanctioned)}
              </td>
              <td
                colSpan={2}
                className={`${scale.headPad} border border-slate-700`}
              />
            </tr>
          </tfoot>
        </table>

        <div
          className={`${scale.sigMarginTop} pt-2 grid grid-cols-3 gap-4 ${scale.sigText} text-slate-800 print-break-avoid`}
        >
          <div>
            <p className="border-t border-slate-500 pt-1 font-semibold">
              VERIFIER
            </p>
          </div>
          <div>
            <p className="border-t border-slate-500 pt-1 font-semibold">
              Accounts / Payment Verification
            </p>
          </div>
          <div className="text-right">
            <p className="border-t border-slate-500 pt-1 font-semibold">
              Administrative Insurance Medical Officer
            </p>
          </div>
        </div>
      </div>
    );
  };

  const previewScale = getPrintSheetScale(
    modalPaperSize,
    modalOrientation,
    'ultra'
  );

  return (
    <>
      <section className="no-print bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-3 py-2.5 sm:px-4 sm:py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0">
            <h2 className="text-xs sm:text-sm font-semibold text-slate-900">
              {bi(
                'Saved DC Bill Reports (Full Tracking, Sanctioned Date & Bank UTR)',
                'ಉಳಿಸಿದ DC ಬಿಲ್ ವರದಿಗಳು (ಮಂಜೂರಾದ ದಿನಾಂಕ ಮತ್ತು ಬ್ಯಾಂಕ್ UTR)'
              )}
            </h2>
            <p className="text-[11px] text-slate-500">
              {bi(
                'Shows IP number, bill received date, sent to pharmacy case worker date, DC bill save date, bank details, claim/sanctioned amount, plus editable Amount Sanctioned Date & Bank UTR Number.',
                'IP ಸಂಖ್ಯೆ, ಬಿಲ್ ಸ್ವೀಕರಿಸಿದ/DC ಬಿಲ್ ದಿನಾಂಕ, ಬ್ಯಾಂಕ್ ವಿವರಗಳು, ಮೊತ್ತ ಹಾಗೂ ತಿದ್ದುಪಡಿ ಮಾಡಬಹುದಾದ ಮಂಜೂರಾದ ದಿನಾಂಕ ಮತ್ತು ಬ್ಯಾಂಕ್ UTR ಸಂಖ್ಯೆ.'
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setViewMode('detailed')}
                className={`px-2 py-1 rounded font-medium ${
                  viewMode === 'detailed'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {bi('Full Report', 'ಪೂರ್ಣ ವರದಿ')} ({detailedRows.length})
              </button>
              <button
                type="button"
                onClick={() => setViewMode('summary')}
                className={`px-2 py-1 rounded font-medium ${
                  viewMode === 'summary'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                DC Bills ({displayedDcBills.length})
              </button>
            </div>

            {savedDcBills.length > 0 && (
              <button
                type="button"
                onClick={onToggleShowAll}
                className="px-2.5 py-1 text-[11px] font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 whitespace-nowrap"
              >
                {showAllDcBills
                  ? 'Apply Period Filter'
                  : `Show All (${savedDcBills.length})`}
              </button>
            )}

            {actor &&
              savedDcBills.length > 0 &&
              (hasAdminAccess(actor) || hasVerifierAccess(actor)) && (
                <button
                  type="button"
                  disabled={resyncingPaid}
                  onClick={async () => {
                    if (resyncingPaid) return;
                    setResyncingPaid(true);
                    setSaveError(null);
                    setSaveNotice(null);
                    try {
                      const res = await resyncPaidPublicStatus();
                      const msg = `Re-synced ${res.synced} paid/approved bill${res.synced === 1 ? '' : 's'} to Public Status Portal (${res.updatedSanctioned} with exact numeric sanctioned amount${
                        res.missingSanctioned > 0
                          ? `, ${res.missingSanctioned} missing sanction amount`
                          : ''
                      }${res.failed > 0 ? `, ${res.failed} failed` : ''}).`;
                      if (res.failed > 0) setSaveError(msg);
                      else setSaveNotice(msg);
                    } catch (err) {
                      setSaveError(
                        formatFriendlyError(
                          err,
                          'Unable to re-sync paid bills to Public Status Portal.'
                        )
                      );
                    } finally {
                      setResyncingPaid(false);
                    }
                  }}
                  title="Update Public Status Portal with exact numeric sanctionedAmount for all already-paid and approved bills"
                  className="px-2.5 py-1 text-[11px] font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 disabled:opacity-60 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <RefreshCw
                    className={`w-3 h-3 ${resyncingPaid ? 'animate-spin' : ''}`}
                  />
                  <span>
                    {resyncingPaid ? 'Re-syncing...' : 'Re-sync Paid Status'}
                  </span>
                </button>
              )}

            {actor && dirtyRows.length > 0 && (
              <button
                type="button"
                onClick={() => void handleSaveAllDirty()}
                disabled={savingAll}
                className="px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-60 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Save className="w-3 h-3" />
                <span>
                  {savingAll ? 'Saving...' : `Save All (${dirtyRows.length})`}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleExportExcel()}
              disabled={detailedRows.length === 0}
              className="px-2.5 py-1 text-[11px] font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3 h-3" />
              <span>Excel</span>
            </button>

            <button
              type="button"
              onClick={handleOpenPrintPreview}
              className="px-2.5 py-1 text-[11px] font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Printer className="w-3 h-3" />
              <span>Print ({paperSize.toUpperCase()})</span>
            </button>
          </div>
        </div>

        {/* Amount Slab Filter Bar (All / Above Rs. 10,000 / Rs. 10,000 & Below) */}
        <div className="px-3 py-2 sm:px-4 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="font-semibold text-slate-500 uppercase tracking-wide mr-1">
              Amount Slab:
            </span>
            {(
              [
                ['all', `All (${slabCounts.all})`],
                ['above_10000', `Above Rs. 10,000 (${slabCounts.above})`],
                ['below_10000', `Rs. 10,000 & Below (${slabCounts.below})`],
              ] as const
            ).map(([key, label]) => {
              const active = slabFilter === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSlabFilter(key)}
                  className={`px-2.5 py-1 rounded-md font-medium border transition-colors whitespace-nowrap ${
                    active
                      ? key === 'above_10000'
                        ? 'bg-amber-700 text-white border-amber-700'
                        : 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <div className="text-[11px] font-mono text-slate-600">
            Claimed: <strong className="text-slate-900">Rs. {formatRs(totals.claimed)}</strong>
            {' · '}
            Sanctioned:{' '}
            <strong className="text-emerald-700">
              Rs. {formatRs(totals.sanctioned)}
            </strong>
          </div>
        </div>

        {saveError && (
          <div className="mx-3 mt-2.5 p-2 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
            {saveError}
          </div>
        )}
        {saveNotice && !saveError && (
          <div className="mx-3 mt-2.5 px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            <span>{saveNotice}</span>
          </div>
        )}

        {dcBillsLoading ? (
          <div className="p-6 text-center text-xs text-slate-500">
            Loading saved DC Bills...
          </div>
        ) : dcBillsError ? (
          <div className="p-6 text-center text-xs text-red-700 space-y-2">
            <p>{dcBillsError}</p>
            <button
              type="button"
              onClick={onRetryLoad}
              className="px-3 py-1.5 text-[11px] font-medium text-red-800 bg-red-50 border border-red-200 rounded hover:bg-red-100"
            >
              Retry
            </button>
          </div>
        ) : savedDcBills.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No DC Bills saved yet. Save a DC Bill from Pharmacy Officer
            (Verifier) to see all tracking details, sanction date, and UTR
            fields here.
          </div>
        ) : filteredDcBills.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No saved DC Bills match the active filter. Click{' '}
            <button
              type="button"
              onClick={onToggleShowAll}
              className="font-semibold text-teal-700 underline"
            >
              Show All ({savedDcBills.length})
            </button>{' '}
            to view all saved DC Bills.
          </div>
        ) : viewMode === 'summary' ? (
          displayedDcBills.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No saved DC Bills in the <span className="font-semibold">{slabFilterLabel}</span> filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50/70 border-b border-slate-200 text-slate-500 font-medium">
                    <th className="py-2 px-3">DC Bill Number</th>
                    <th className="py-2 px-3">Saved Date</th>
                    <th className="py-2 px-3">Category</th>
                    <th className="py-2 px-3 text-right">Bills</th>
                    <th className="py-2 px-3 text-right">Claimed (Rs.)</th>
                    <th className="py-2 px-3 text-right">Sanction (Rs.)</th>
                    <th className="py-2 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {displayedDcBills.map((b) => {
                    const includedIds =
                      parseIncludedClaimIds(b.includedClaimIdsJson) || [];
                    const isAboveTenThousand = isBillAbove10k(b);
                    return (
                      <tr
                        key={b.id}
                        onClick={() => onOpenSavedDcBill(b)}
                        className="cursor-pointer hover:bg-teal-50/50 transition-colors"
                      >
                        <td className="py-2.5 px-3 font-mono font-bold text-teal-800 whitespace-nowrap">
                          {b.dcBillNumber}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                          {b.billDate}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`text-[11px] font-semibold ${
                              isAboveTenThousand
                                ? 'text-amber-800'
                                : 'text-emerald-700'
                            }`}
                          >
                            {isAboveTenThousand
                              ? 'Above Rs. 10,000'
                              : '≤ Rs. 10,000'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                          {includedIds.length}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-800 whitespace-nowrap">
                          {formatRs(b.totalClaimedAmount || 0)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold text-emerald-700 whitespace-nowrap">
                          {formatRs(b.grossSanctionTotal || 0)}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenSavedDcBill(b);
                            }}
                            className="px-2.5 py-1 text-[11px] font-medium text-white bg-teal-700 rounded hover:bg-teal-800 inline-flex items-center gap-1"
                          >
                            <FolderOpen className="w-3 h-3" />
                            <span>Open / Print DC Bill</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : detailedRows.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No DC Bill entries match the <span className="font-semibold">{slabFilterLabel}</span> slab filter.
          </div>
        ) : (
          <>
            {/* Mobile Cards (<640px) */}
            <div className="sm:hidden print:hidden divide-y divide-slate-100">
              {detailedRows.map((r) => {
                const d = getEffectiveDraft(r);
                const isDirty =
                  d.amountSanctionedDate.trim() !==
                    toInputDateValue(r.savedSanctionedDate) ||
                  d.bankUtrNumber.trim().toUpperCase() !==
                    r.savedUtrNumber.trim().toUpperCase();
                const isRowSaving = Boolean(savingKeys[r.rowKey]);
                return (
                  <article
                    key={r.rowKey}
                    className={`p-3.5 space-y-2.5 ${isDirty ? 'bg-amber-50/50' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onOpenSavedDcBill(r.bill)}
                          className="text-xs font-mono font-bold text-teal-800 hover:underline"
                        >
                          {r.dcBillNumber}
                        </button>
                        <p className="text-[11px] font-mono text-slate-500">
                          S.No {r.serialNumber} · {r.receivedDate}
                        </p>
                        <p className="text-xs font-semibold text-slate-900 mt-0.5 break-words">
                          {r.ipName} <span className="font-mono font-normal text-slate-600">({r.ipNumber})</span>
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-xs font-mono font-bold text-emerald-700">
                          ₹{formatRs(r.sanctionedAmount)}
                        </p>
                        <p className="text-[10.5px] font-mono text-slate-500">
                          Clm ₹{formatRs(r.claimedAmount)}
                        </p>
                        {r.isAbove10k && (
                          <span className="text-[10.5px] font-semibold text-amber-800">&gt; ₹10,000</span>
                        )}
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-600 font-mono break-all">
                      {r.accountNumber} · {r.ifscCode}
                    </div>

                    <div className="grid grid-cols-1 gap-2 pt-1">
                      <div>
                        <label className="block text-[10.5px] font-medium text-slate-600 mb-0.5">
                          Amount Sanctioned Date
                        </label>
                        <input
                          type="date"
                          value={d.amountSanctionedDate}
                          onChange={(e) =>
                            updateDraftField(r, 'amountSanctionedDate', e.target.value)
                          }
                          className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                        />
                      </div>
                      <div>
                        <label className="block text-[10.5px] font-medium text-slate-600 mb-0.5">
                          Bank UTR Number
                        </label>
                        <input
                          type="text"
                          value={d.bankUtrNumber}
                          onChange={(e) =>
                            updateDraftField(r, 'bankUtrNumber', e.target.value.toUpperCase())
                          }
                          placeholder="Enter UTR No."
                          maxLength={80}
                          className="w-full px-2.5 py-1.5 text-xs font-mono uppercase bg-white border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1">
                      {actor && (
                        <button
                          type="button"
                          onClick={() => void handleSaveRow(r)}
                          disabled={isRowSaving}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1 ${
                            isDirty
                              ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                              : 'bg-slate-100 text-slate-700 border border-slate-300 hover:bg-slate-200'
                          }`}
                        >
                          <Save className="w-3 h-3" />
                          <span>{isRowSaving ? '...' : 'Save'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenSavedDcBill(r.bill)}
                        className="px-3 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 inline-flex items-center gap-1"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span>Open</span>
                      </button>
                    </div>
                  </article>
                );
              })}
              <div className="p-3 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-900">
                <span>Total ({detailedRows.length} entries)</span>
                <span className="font-mono text-emerald-800">
                  Sanc: ₹{formatRs(totals.sanctioned)} · Clm: ₹{formatRs(totals.claimed)}
                </span>
              </div>
            </div>

            {/* Desktop & Print Table (>=640px) */}
            <div className="hidden sm:block print:block overflow-x-auto">
              <table className="w-full min-w-[1400px] text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2 px-2.5 whitespace-nowrap">DC Bill No.</th>
                  <th className="py-2 px-2.5 whitespace-nowrap">
                    IP No. / Name
                  </th>
                  <th className="py-2 px-2.5 whitespace-nowrap">
                    Bill Received
                  </th>
                  <th className="py-2 px-2.5 whitespace-nowrap">Sent to CW</th>
                  <th className="py-2 px-2.5 whitespace-nowrap">
                    DC Save Date
                  </th>
                  <th className="py-2 px-2.5">
                    Bank Details (A/C · Bank · IFSC)
                  </th>
                  <th className="py-2 px-2.5 text-right whitespace-nowrap">
                    Claim (Rs.)
                  </th>
                  <th className="py-2 px-2.5 text-right whitespace-nowrap">
                    Sanctioned (Rs.)
                  </th>
                  <th className="py-2 px-2.5 whitespace-nowrap">
                    Amount Sanctioned Date
                  </th>
                  <th className="py-2 px-2.5 whitespace-nowrap">
                    Bank UTR Number
                  </th>
                  <th className="py-2 px-2.5 text-right whitespace-nowrap">
                    Save / Open
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {detailedRows.map((r) => {
                  const d = getEffectiveDraft(r);
                  const isDirty =
                    d.amountSanctionedDate.trim() !==
                      toInputDateValue(r.savedSanctionedDate) ||
                    d.bankUtrNumber.trim().toUpperCase() !==
                      r.savedUtrNumber.trim().toUpperCase();
                  const isRowSaving = Boolean(savingKeys[r.rowKey]);

                  return (
                    <tr
                      key={r.rowKey}
                      className={`align-top ${
                        isDirty ? 'bg-amber-50/50' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="py-2 px-2.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenSavedDcBill(r.bill)}
                          className="font-mono font-bold text-teal-800 hover:underline"
                        >
                          {r.dcBillNumber}
                        </button>
                        <div className="text-[11px] font-mono text-slate-500">
                          S.No {r.serialNumber}
                        </div>
                        {r.isAbove10k && (
                          <div className="mt-0.5 text-[11px] font-semibold text-amber-800">
                            &gt; ₹10,000
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-2.5">
                        <div className="font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {r.ipNumber}
                        </div>
                        <div className="text-[11px] text-slate-700">
                          {r.ipName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {r.billType}
                        </div>
                      </td>
                      <td className="py-2 px-2.5 font-mono text-slate-700 whitespace-nowrap">
                        {r.receivedDate}
                      </td>
                      <td className="py-2 px-2.5 font-mono text-slate-700 whitespace-nowrap">
                        <div>{r.sentToCaseworkDate}</div>
                        {r.sentToVerifyDate !== '—' && (
                          <div className="text-[11px] font-semibold text-sky-700">
                            Ver: {r.sentToVerifyDate}
                          </div>
                        )}
                        {r.sentToDcBillDate !== '—' && (
                          <div className="text-[11px] font-semibold text-teal-700">
                            DC: {r.sentToDcBillDate}
                          </div>
                        )}
                        {r.sentToStatementDate !== '—' && (
                          <div className="text-[11px] font-semibold text-indigo-700">
                            Stmt: {r.sentToStatementDate}
                          </div>
                        )}
                        {r.forwardedToPaymentDate !== '—' && (
                          <div className="text-[11px] font-semibold text-emerald-700">
                            Pay: {r.forwardedToPaymentDate}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-2.5 font-mono text-slate-700 whitespace-nowrap">
                        {r.dcBillSaveDate}
                      </td>
                      <td className="py-2 px-2.5 min-w-[210px]">
                        <div className="font-mono font-semibold text-slate-900">
                          {r.accountNumber}
                        </div>
                        <div className="text-[11px] text-slate-700">
                          {r.bankName}
                          {r.branchName ? `, ${r.branchName}` : ''}
                        </div>
                        <div className="text-[11px] font-mono text-slate-600">
                          {r.ifscCode}
                          {r.micrCode ? ` · MICR ${r.micrCode}` : ''}
                        </div>
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono text-slate-800 whitespace-nowrap">
                        {formatRs(r.claimedAmount)}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono font-semibold text-emerald-700 whitespace-nowrap">
                        {formatRs(r.sanctionedAmount)}
                      </td>
                      <td className="py-2 px-2.5 whitespace-nowrap">
                        <input
                          type="date"
                          aria-label={`Amount Sanctioned Date for ${r.dcBillNumber} IP ${r.ipNumber}`}
                          value={d.amountSanctionedDate}
                          onChange={(e) =>
                            updateDraftField(
                              r,
                              'amountSanctionedDate',
                              e.target.value
                            )
                          }
                          className="w-[140px] px-2 py-1 text-[11px] font-mono bg-white border border-slate-300 rounded focus:outline-none focus:border-teal-700"
                        />
                      </td>
                      <td className="py-2 px-2.5 whitespace-nowrap">
                        <input
                          type="text"
                          aria-label={`Bank UTR Number for ${r.dcBillNumber} IP ${r.ipNumber}`}
                          value={d.bankUtrNumber}
                          onChange={(e) =>
                            updateDraftField(
                              r,
                              'bankUtrNumber',
                              e.target.value.toUpperCase()
                            )
                          }
                          placeholder="Enter UTR No."
                          maxLength={80}
                          className="w-[175px] px-2 py-1 text-[11px] font-mono uppercase bg-white border border-slate-300 rounded focus:outline-none focus:border-teal-700"
                        />
                      </td>
                      <td className="py-2 px-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {actor && (
                            <button
                              type="button"
                              onClick={() => void handleSaveRow(r)}
                              disabled={isRowSaving}
                              className={`px-2 py-1 text-[11px] font-semibold rounded inline-flex items-center gap-1 ${
                                isDirty
                                  ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                                  : 'bg-slate-100 text-slate-700 border border-slate-300 hover:bg-slate-200'
                              }`}
                            >
                              <Save className="w-3 h-3" />
                              <span>{isRowSaving ? '...' : 'Save'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenSavedDcBill(r.bill)}
                            title="Open & Print DC Bill"
                            className="p-1 text-teal-800 bg-teal-50 border border-teal-200 rounded hover:bg-teal-100"
                          >
                            <FolderOpen className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-900">
                  <td colSpan={6} className="py-2 px-2.5 text-right">
                    Total ({detailedRows.length} entries across{' '}
                    {displayedDcBills.length} DC Bills)
                  </td>
                  <td className="py-2 px-2.5 text-right font-mono whitespace-nowrap">
                    {formatRs(totals.claimed)}
                  </td>
                  <td className="py-2 px-2.5 text-right font-mono text-emerald-800 whitespace-nowrap">
                    {formatRs(totals.sanctioned)}
                  </td>
                  <td colSpan={3} className="py-2 px-2.5" />
                </tr>
              </tfoot>
              </table>
            </div>
          </>
        )}
      </section>

      {showPrintPreview &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Print Preview — Saved DC Bill Reports"
            className="no-print fixed inset-0 z-50 bg-slate-900/70 flex flex-col p-3 sm:p-6"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowPrintPreview(false);
            }}
          >
            <div className="w-full max-w-6xl mx-auto bg-white rounded-xl shadow-2xl border border-slate-300 flex flex-col max-h-full overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Print Preview — Saved DC Bill Reports ({slabFilterLabel})
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {displayedDcBills.length} DC Bills · {detailedRows.length}{' '}
                    entries · Includes Sanctioned Date &amp; Bank UTR Number
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={modalPaperSize}
                    onChange={(e) =>
                      setModalPaperSize(e.target.value as PaperSizeOption)
                    }
                    aria-label="Preview paper size"
                    className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                  >
                    <option value="a4">A4 Paper</option>
                    <option value="legal">Legal Paper</option>
                    <option value="a5">A5 Paper</option>
                    <option value="letter">Letter Paper</option>
                  </select>
                  <select
                    value={modalOrientation}
                    onChange={(e) =>
                      setModalOrientation(e.target.value as OrientationOption)
                    }
                    aria-label="Preview orientation"
                    className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                  >
                    <option value="landscape">Landscape</option>
                    <option value="portrait">Portrait</option>
                  </select>
                  <select
                    value={modalDuplexEdge}
                    onChange={(e) =>
                      setModalDuplexEdge(e.target.value as DuplexEdgeOption)
                    }
                    aria-label="Preview duplex edge binding"
                    title={getDuplexEdgeLabel(modalDuplexEdge)}
                    className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                  >
                    {DUPLEX_EDGE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void handleExportExcel()}
                    disabled={detailedRows.length === 0}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      executePrint(modalPaperSize, modalOrientation)
                    }
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 inline-flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print Now</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPrintPreview(false)}
                    aria-label="Close print preview"
                    className="p-1.5 text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-auto bg-slate-200/80 p-2 sm:p-4">
                <div
                  style={{ width: `${previewScale.sheetWidthMm}mm` }}
                  className="mx-auto bg-white shadow-lg border border-slate-300 p-[4mm] box-border"
                >
                  {renderPrintContent(modalPaperSize, modalOrientation)}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {createPortal(
        <div id="a4-dc-bill-report-print-portal" className="hidden print:block">
          {renderPrintContent(
            showPrintPreview ? modalPaperSize : paperSize,
            showPrintPreview ? modalOrientation : orientation
          )}
        </div>,
        document.body
      )}
    </>
  );
};
