import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FileSpreadsheet,
  Layers,
  ListChecks,
  Printer,
  Send,
  User,
} from 'lucide-react';
import { useNudi } from '../contexts/NudiContext';
import {
  formatDdMmYyyy,
  formatRs,
  isoToDdMmYyyy,
  ReimbursementClaim,
} from '../types/claims';
import {
  VerificationHandoffItem,
  VerificationHandoffPrintModal,
} from './VerificationHandoffPrintModal';

interface VerificationHandoffReportSectionProps {
  claims: ReimbursementClaim[];
  allClaims: ReimbursementClaim[];
  periodLabel: string;
  search: string;
  billTypeFilter: string;
  slabFilter: 'all' | 'above_10000' | 'below_10000';
  dateFrom: string;
  dateTo: string;
  selectedMonth: string;
  reportMode: 'date_wise' | 'month_wise' | 'quarter_wise' | 'year_wise';
  quarterRange: { start: string; end: string } | null;
  yearType: 'fy' | 'calendar';
  selectedFy: string;
  selectedCalendarYear: string;
  onSelectClaim: (claimId: string) => void;
}

interface HandoffBatchGroup {
  id: string;
  sentAtMs: number;
  sentAtIso: string;
  sentDateIso: string;
  sentAtDisplay: string;
  sentByLabel: string;
  sentToLabel: string;
  targetKey: string;
  claims: ReimbursementClaim[];
  totalAmount: number;
  belowCount: number;
  belowTotal: number;
  aboveCount: number;
  aboveTotal: number;
}

const BATCH_WINDOW_MS = 2 * 60 * 1000; // Group loop-dispatched batch sends within 2 minutes

function toShortFy(raw: string): string {
  return (raw || '').trim().replace(/^(\d{4})-\d{2}(\d{2})$/, '$1-$2');
}

function getSentIso(c: ReimbursementClaim): string {
  const raw = (c.sentToCaseworkAtIso || '').trim();
  if (raw) return raw;
  if (c.receivedDateIso) return `${c.receivedDateIso}T00:00:00.000Z`;
  return '';
}

function getSentDateIso(c: ReimbursementClaim): string {
  const raw = (c.sentToCaseworkAtIso || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }
    return raw.slice(0, 10);
  }
  return c.receivedDateIso || '';
}

function formatSentAtDisplay(c: ReimbursementClaim): string {
  const raw = (c.sentToCaseworkAtIso || '').trim();
  if (raw) {
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleString('en-GB', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });
    }
  }
  return c.receivedDate || '—';
}

function getTargetLabel(c: ReimbursementClaim): string {
  if (c.assignedCaseworkUsername) {
    return c.assignedCaseworkName
      ? `@${c.assignedCaseworkUsername} — ${c.assignedCaseworkName}`
      : `@${c.assignedCaseworkUsername}`;
  }
  if (c.pharmacistUsername) {
    return `@${c.pharmacistUsername}`;
  }
  return 'VERIFIER Queue';
}

function getSenderLabel(c: ReimbursementClaim): string {
  if (c.receivedByUsername) {
    return c.receivedByName
      ? `@${c.receivedByUsername} — ${c.receivedByName}`
      : `@${c.receivedByUsername}`;
  }
  return 'Bill Receive Staff';
}

function isWasObjectedResent(c: ReimbursementClaim): boolean {
  const resolved = (c.objectionResolvedAtIso || '').trim();
  const sent = (c.sentToCaseworkAtIso || '').trim();
  if (!resolved) return false;
  if (!sent) return true;
  const rMs = Date.parse(resolved);
  const sMs = Date.parse(sent);
  if (Number.isNaN(rMs) || Number.isNaN(sMs)) return true;
  return Math.abs(sMs - rMs) <= 10 * 60 * 1000;
}

export const VerificationHandoffReportSection: React.FC<
  VerificationHandoffReportSectionProps
> = ({
  allClaims,
  periodLabel,
  search,
  billTypeFilter,
  slabFilter,
  dateFrom,
  dateTo,
  selectedMonth,
  reportMode,
  quarterRange,
  yearType,
  selectedFy,
  selectedCalendarYear,
  onSelectClaim,
}) => {
  const { uiLang } = useNudi();
  const isKn = uiLang === 'kn';
  const isBoth = uiLang === 'both';
  const bi = (en: string, kn: string) =>
    isKn ? kn : isBoth ? `${en} · ${kn}` : en;

  const [viewMode, setViewMode] = useState<'batches' | 'bills'>('batches');
  const [sendTypeFilter, setSendTypeFilter] = useState<
    'all' | 'batch' | 'single'
  >('all');
  const [targetFilter, setTargetFilter] = useState<string>('all');
  const [expandedBatchIds, setExpandedBatchIds] = useState<Set<string>>(
    new Set()
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [exportingExcel, setExportingExcel] = useState(false);

  const [previewModal, setPreviewModal] = useState<{
    items: VerificationHandoffItem[];
    sentByLabel: string;
    sentToLabel: string;
    sentAtDisplay: string;
  } | null>(null);

  // All claims that have been forwarded to VERIFICATION
  const sentClaimsInPeriod = useMemo(() => {
    const q = search.trim().toLowerCase();
    const targetShortFy = toShortFy(selectedFy);
    return allClaims
      .filter((c) => {
        const wasSent = Boolean(
          c.sentToCasework ||
            c.assignedCaseworkUsername ||
            c.pharmacistUsername ||
            c.sentToVerify
        );
        if (!wasSent) return false;

        const sentDate = getSentDateIso(c);
        if (reportMode === 'date_wise') {
          if (dateFrom && (!sentDate || sentDate < dateFrom)) return false;
          if (dateTo && (!sentDate || sentDate > dateTo)) return false;
        } else if (reportMode === 'month_wise') {
          if (
            selectedMonth &&
            (!sentDate || !sentDate.startsWith(selectedMonth))
          ) {
            return false;
          }
        } else if (reportMode === 'quarter_wise') {
          if (
            quarterRange &&
            (!sentDate ||
              sentDate < quarterRange.start ||
              sentDate > quarterRange.end)
          ) {
            return false;
          }
        } else if (reportMode === 'year_wise') {
          if (yearType === 'fy') {
            if (targetShortFy && sentDate) {
              const y = parseInt(sentDate.slice(0, 4), 10);
              const m = parseInt(sentDate.slice(5, 7), 10);
              if (Number.isFinite(y) && Number.isFinite(m)) {
                const startY = m >= 4 ? y : y - 1;
                const sentFyShort = `${startY}-${String((startY + 1) % 100).padStart(2, '0')}`;
                if (sentFyShort !== targetShortFy) return false;
              }
            }
          } else if (
            selectedCalendarYear &&
            (!sentDate || !sentDate.startsWith(selectedCalendarYear))
          ) {
            return false;
          }
        }

        if (
          billTypeFilter !== 'all' &&
          (c.billType || 'Medicine') !== billTypeFilter
        ) {
          return false;
        }

        const amt = Number(c.claimedAmount) || 0;
        if (slabFilter === 'above_10000' && amt <= 10000) return false;
        if (slabFilter === 'below_10000' && amt > 10000) return false;

        if (q) {
          const hay = [
            c.serialNumber,
            c.insuredNumber,
            c.insuredFullName,
            c.mobileNumber,
            c.billType,
            c.patientRelation,
            c.assignedCaseworkUsername,
            c.assignedCaseworkName,
            c.receivedByUsername,
            c.receivedDate,
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }

        return true;
      })
      .sort((a, b) => {
        const aMs = Date.parse(getSentIso(a)) || 0;
        const bMs = Date.parse(getSentIso(b)) || 0;
        if (bMs !== aMs) return bMs - aMs;
        return (b.serialNumber || '').localeCompare(a.serialNumber || '');
      });
  }, [
    allClaims,
    search,
    billTypeFilter,
    slabFilter,
    dateFrom,
    dateTo,
    selectedMonth,
    reportMode,
    quarterRange,
    yearType,
    selectedFy,
    selectedCalendarYear,
  ]);

  const targetOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of sentClaimsInPeriod) {
      const key = c.assignedCaseworkUsername || c.pharmacistUsername || 'queue';
      if (!map.has(key)) map.set(key, getTargetLabel(c));
    }
    return Array.from(map.entries()).map(([key, label]) => ({ key, label }));
  }, [sentClaimsInPeriod]);

  // Group into Batch vs Single sends (same target + sent within 2 minutes)
  const allBatchGroups = useMemo<HandoffBatchGroup[]>(() => {
    const filteredByTarget =
      targetFilter === 'all'
        ? sentClaimsInPeriod
        : sentClaimsInPeriod.filter(
            (c) =>
              (c.assignedCaseworkUsername || c.pharmacistUsername || 'queue') ===
              targetFilter
          );

    const groups: HandoffBatchGroup[] = [];
    for (const c of filteredByTarget) {
      const sentIso = getSentIso(c);
      const sentMs = Date.parse(sentIso) || 0;
      const sentDateIso = getSentDateIso(c);
      const targetKey =
        c.assignedCaseworkUsername || c.pharmacistUsername || 'queue';

      const lastGroup = groups.find(
        (g) =>
          g.targetKey === targetKey &&
          g.sentDateIso === sentDateIso &&
          sentMs > 0 &&
          g.sentAtMs > 0 &&
          Math.abs(g.sentAtMs - sentMs) <= BATCH_WINDOW_MS
      );

      const amt = Number(c.claimedAmount) || 0;
      if (lastGroup) {
        lastGroup.claims.push(c);
        lastGroup.totalAmount += amt;
        if (amt > 10000) {
          lastGroup.aboveCount += 1;
          lastGroup.aboveTotal += amt;
        } else {
          lastGroup.belowCount += 1;
          lastGroup.belowTotal += amt;
        }
      } else {
        groups.push({
          id: `${sentDateIso}_${targetKey}_${c.id}`,
          sentAtMs: sentMs,
          sentAtIso: sentIso,
          sentDateIso,
          sentAtDisplay: formatSentAtDisplay(c),
          sentByLabel: getSenderLabel(c),
          sentToLabel: getTargetLabel(c),
          targetKey,
          claims: [c],
          totalAmount: amt,
          belowCount: amt > 10000 ? 0 : 1,
          belowTotal: amt > 10000 ? 0 : amt,
          aboveCount: amt > 10000 ? 1 : 0,
          aboveTotal: amt > 10000 ? amt : 0,
        });
      }
    }

    // Keep serial order inside each batch
    for (const g of groups) {
      g.claims.sort((a, b) => (a.serialNumber || '').localeCompare(b.serialNumber || ''));
    }

    return groups;
  }, [sentClaimsInPeriod, targetFilter]);

  const visibleGroups = useMemo(() => {
    if (sendTypeFilter === 'batch') {
      return allBatchGroups.filter((g) => g.claims.length > 1);
    }
    if (sendTypeFilter === 'single') {
      return allBatchGroups.filter((g) => g.claims.length === 1);
    }
    return allBatchGroups;
  }, [allBatchGroups, sendTypeFilter]);

  const visibleBills = useMemo(
    () => visibleGroups.flatMap((g) => g.claims),
    [visibleGroups]
  );

  const summary = useMemo(() => {
    let totalAmount = 0;
    let belowCount = 0;
    let belowTotal = 0;
    let aboveCount = 0;
    let aboveTotal = 0;
    let batchCount = 0;
    let singleCount = 0;
    for (const g of visibleGroups) {
      if (g.claims.length > 1) batchCount += 1;
      else singleCount += 1;
      totalAmount += g.totalAmount;
      belowCount += g.belowCount;
      belowTotal += g.belowTotal;
      aboveCount += g.aboveCount;
      aboveTotal += g.aboveTotal;
    }
    return {
      totalBills: visibleBills.length,
      totalGroups: visibleGroups.length,
      batchCount,
      singleCount,
      totalAmount,
      belowCount,
      belowTotal,
      aboveCount,
      aboveTotal,
    };
  }, [visibleGroups, visibleBills]);

  const toggleExpand = (id: string) => {
    setExpandedBatchIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedBills = useMemo(
    () => visibleBills.filter((c) => selectedIds.has(c.id)),
    [visibleBills, selectedIds]
  );

  const allSelected =
    visibleBills.length > 0 && visibleBills.every((c) => selectedIds.has(c.id));

  const openBatchPrint = (group: HandoffBatchGroup) => {
    setPreviewModal({
      items: group.claims.map((c) => ({
        claim: c,
        wasObjected: isWasObjectedResent(c),
      })),
      sentByLabel: group.sentByLabel,
      sentToLabel: group.sentToLabel,
      sentAtDisplay: group.sentAtDisplay,
    });
  };

  const openCustomPrint = (list: ReimbursementClaim[], label: string) => {
    if (list.length === 0) return;
    const uniqueTargets = Array.from(new Set(list.map(getTargetLabel)));
    const uniqueSenders = Array.from(new Set(list.map(getSenderLabel)));
    setPreviewModal({
      items: list.map((c) => ({
        claim: c,
        wasObjected: isWasObjectedResent(c),
      })),
      sentByLabel:
        uniqueSenders.length === 1 ? uniqueSenders[0] : 'Bill Receive Staff',
      sentToLabel:
        uniqueTargets.length === 1 ? uniqueTargets[0] : 'VERIFIER Queue',
      sentAtDisplay:
        list.length === 1 ? formatSentAtDisplay(list[0]) : label,
    });
  };

  const handleExportExcel = async () => {
    if (visibleBills.length === 0 || exportingExcel) return;
    setExportingExcel(true);
    try {
      const XLSX = await import('xlsx');
      const rows = visibleGroups.flatMap((g) =>
        g.claims.map((c, idx) => ({
          'Batch / Type':
            g.claims.length > 1
              ? `Batch (${g.claims.length} Bills)`
              : 'Individual (1 Bill)',
          'Sent Date & Time': g.sentAtDisplay,
          'Handed Over By': g.sentByLabel,
          'Forwarded To': g.sentToLabel,
          'Batch SL': idx + 1,
          'S.No / FY': c.serialNumber,
          'Received Date': c.receivedDate,
          'IP Number': c.insuredNumber,
          'Insured Person Name': c.insuredFullName,
          Mobile: c.mobileNumber || '',
          Relation: c.patientRelation || 'Self',
          'Bill Type': c.billType || 'Medicine',
          'Re-sent (Cleared)': isWasObjectedResent(c) ? 'Yes' : 'No',
          Slab: (Number(c.claimedAmount) || 0) > 10000 ? '> Rs. 10,000' : '<= Rs. 10,000',
          'Claim Amount (Rs.)': Number(c.claimedAmount) || 0,
        }))
      );
      const summaryRows = [
        { Metric: 'Period', Value: periodLabel },
        { Metric: 'Total Sent Bills', Value: summary.totalBills },
        { Metric: 'Batch Sends (>1 Bill)', Value: summary.batchCount },
        { Metric: 'Individual Sends (1 Bill)', Value: summary.singleCount },
        { Metric: '<= Rs. 10,000 Count', Value: summary.belowCount },
        { Metric: '<= Rs. 10,000 Total (Rs.)', Value: summary.belowTotal },
        { Metric: '> Rs. 10,000 Count', Value: summary.aboveCount },
        { Metric: '> Rs. 10,000 Total (Rs.)', Value: summary.aboveTotal },
        { Metric: 'Grand Total (Rs.)', Value: summary.totalAmount },
      ];
      const wb = XLSX.utils.book_new();
      const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
      wsSummary['!cols'] = [{ wch: 28 }, { wch: 36 }];
      XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');

      const wsList = XLSX.utils.json_to_sheet(rows);
      wsList['!cols'] = [
        { wch: 18 },
        { wch: 20 },
        { wch: 24 },
        { wch: 24 },
        { wch: 9 },
        { wch: 14 },
        { wch: 14 },
        { wch: 14 },
        { wch: 28 },
        { wch: 14 },
        { wch: 14 },
        { wch: 20 },
        { wch: 16 },
        { wch: 14 },
        { wch: 16 },
      ];
      XLSX.utils.book_append_sheet(wb, wsList, 'Verification Handoff');
      XLSX.writeFile(
        wb,
        `Verification-Handoff-Report-${formatDdMmYyyy()}.xlsx`
      );
    } finally {
      setExportingExcel(false);
    }
  };

  return (
    <section className="space-y-3 sm:space-y-4">
      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3">
          <p className="text-[11px] font-medium text-slate-500">
            {bi('Total Sent Bills', 'ಒಟ್ಟು ಕಳುಹಿಸಿದ ಬಿಲ್‌ಗಳು')}
          </p>
          <p className="mt-1 text-lg font-bold font-mono text-slate-900">
            {summary.totalBills}
          </p>
          <p className="text-[10.5px] text-slate-500 mt-0.5">
            {summary.batchCount} batch · {summary.singleCount} single
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3">
          <p className="text-[11px] font-medium text-slate-500">
            {bi('Total Amount Sent', 'ಒಟ್ಟು ಮೊತ್ತ')}
          </p>
          <p className="mt-1 text-lg font-bold font-mono text-teal-800">
            ₹{formatRs(summary.totalAmount)}
          </p>
          <p className="text-[10.5px] text-slate-500 mt-0.5">
            {summary.totalGroups} handoff record{summary.totalGroups === 1 ? '' : 's'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3">
          <p className="text-[11px] font-medium text-slate-500">
            ≤ ₹10,000 Slab
          </p>
          <p className="mt-1 text-lg font-bold font-mono text-slate-900">
            {summary.belowCount}
          </p>
          <p className="text-[10.5px] font-mono text-slate-500 mt-0.5">
            ₹{formatRs(summary.belowTotal)}
          </p>
        </div>

        <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3">
          <p className="text-[11px] font-medium text-amber-900">
            &gt; ₹10,000 Slab
          </p>
          <p className="mt-1 text-lg font-bold font-mono text-amber-900">
            {summary.aboveCount}
          </p>
          <p className="text-[10.5px] font-mono text-amber-800 mt-0.5">
            ₹{formatRs(summary.aboveTotal)}
          </p>
        </div>
      </div>

      {/* Toolbar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-slate-100 rounded-lg p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('batches')}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1 ${
                viewMode === 'batches'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{bi('By Batch / Send', 'ಬ್ಯಾಚ್ / ಕಳುಹಿಸುವಿಕೆ')}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('bills')}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1 ${
                viewMode === 'bills'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ListChecks className="w-3.5 h-3.5" />
              <span>{bi('All Bills', 'ಎಲ್ಲಾ ಬಿಲ್‌ಗಳು')}</span>
            </button>
          </div>

          <select
            aria-label="Filter Batch or Single"
            value={sendTypeFilter}
            onChange={(e) =>
              setSendTypeFilter(e.target.value as 'all' | 'batch' | 'single')
            }
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
          >
            <option value="all">All (Batch &amp; Single)</option>
            <option value="batch">Batches Only (&gt;1 Bill)</option>
            <option value="single">Individual Only (1 Bill)</option>
          </select>

          {targetOptions.length > 1 && (
            <select
              aria-label="Filter Target VERIFIER"
              value={targetFilter}
              onChange={(e) => setTargetFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg max-w-[220px]"
            >
              <option value="all">All VERIFIER Targets</option>
              {targetOptions.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {selectedBills.length > 0 && (
            <button
              type="button"
              onClick={() =>
                openCustomPrint(
                  selectedBills,
                  `Selected (${periodLabel})`
                )
              }
              className="px-3 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-300 rounded-lg hover:bg-teal-100 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Selected ({selectedBills.length})</span>
            </button>
          )}

          <button
            type="button"
            disabled={visibleBills.length === 0}
            onClick={() => openCustomPrint(visibleBills, periodLabel)}
            className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{bi('Print Full Sheet', 'ಪೂರ್ಣ ಪಟ್ಟಿ ಮುದ್ರಿಸಿ')}</span>
          </button>

          <button
            type="button"
            disabled={visibleBills.length === 0 || exportingExcel}
            onClick={() => void handleExportExcel()}
            className="px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>{exportingExcel ? 'Exporting...' : 'Export Excel'}</span>
          </button>
        </div>
      </div>

      {/* Empty State */}
      {visibleGroups.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
          <Send className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-700">
            No bills sent to VERIFICATION in this period
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Whenever bills are sent individually or in a batch from Bill Receive, they appear here automatically for reprinting and Excel export.
          </p>
        </div>
      ) : viewMode === 'batches' ? (
        /* Batch / Individual Send Cards */
        <div className="space-y-2.5">
          {visibleGroups.map((g) => {
            const expanded = expandedBatchIds.has(g.id);
            const isBatch = g.claims.length > 1;
            return (
              <div
                key={g.id}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden"
              >
                <div className="px-3.5 py-3 sm:px-4 flex flex-wrap items-center justify-between gap-2.5 bg-slate-50/70">
                  <button
                    type="button"
                    onClick={() => toggleExpand(g.id)}
                    className="flex items-start gap-2.5 text-left min-w-0 flex-1"
                  >
                    <span className="mt-0.5 text-slate-500 shrink-0">
                      {expanded ? (
                        <ChevronDown className="w-4 h-4" />
                      ) : (
                        <ChevronRight className="w-4 h-4" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                            isBatch
                              ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                              : 'bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          {isBatch ? (
                            <Layers className="w-3 h-3" />
                          ) : (
                            <User className="w-3 h-3" />
                          )}
                          <span>
                            {isBatch
                              ? `Batch (${g.claims.length} Bills)`
                              : 'Individual (1 Bill)'}
                          </span>
                        </span>
                        <span className="text-xs font-mono font-semibold text-slate-800">
                          {g.sentAtDisplay}
                        </span>
                      </div>
                      <p className="mt-1 text-[11.5px] text-slate-600">
                        <strong>From:</strong> {g.sentByLabel} ·{' '}
                        <strong>To:</strong> {g.sentToLabel}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5 font-mono">
                        ≤ ₹10k: {g.belowCount} (₹{formatRs(g.belowTotal)}) · &gt;
                        ₹10k: {g.aboveCount} (₹{formatRs(g.aboveTotal)})
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-2.5 shrink-0 pl-6 sm:pl-0">
                    <span className="text-sm font-bold font-mono text-slate-900 whitespace-nowrap">
                      ₹{formatRs(g.totalAmount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => openBatchPrint(g)}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Reprint Sheet</span>
                    </button>
                  </div>
                </div>

                {expanded && (
                  <div className="border-t border-slate-200 overflow-x-auto">
                    <table className="w-full text-xs border-collapse min-w-[680px]">
                      <thead>
                        <tr className="bg-white border-b border-slate-200 text-slate-600 text-[11px]">
                          <th className="px-3 py-2 text-center font-semibold w-10">
                            SL
                          </th>
                          <th className="px-3 py-2 text-left font-semibold">
                            S.No / FY
                          </th>
                          <th className="px-3 py-2 text-center font-semibold">
                            Received
                          </th>
                          <th className="px-3 py-2 text-left font-semibold">
                            IP Number
                          </th>
                          <th className="px-3 py-2 text-left font-semibold">
                            Insured Person Name
                          </th>
                          <th className="px-3 py-2 text-left font-semibold">
                            Bill Type
                          </th>
                          <th className="px-3 py-2 text-right font-semibold">
                            Claim (₹)
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {g.claims.map((c, idx) => (
                          <tr
                            key={c.id}
                            onClick={() => onSelectClaim(c.id)}
                            className="hover:bg-slate-50 cursor-pointer"
                          >
                            <td className="px-3 py-2 text-center font-mono text-slate-500">
                              {idx + 1}
                            </td>
                            <td className="px-3 py-2 font-mono font-semibold text-teal-800">
                              {c.serialNumber}
                            </td>
                            <td className="px-3 py-2 text-center font-mono text-slate-600">
                              {c.receivedDate}
                            </td>
                            <td className="px-3 py-2 font-mono text-slate-700">
                              {c.insuredNumber}
                            </td>
                            <td className="px-3 py-2">
                              <span className="font-semibold text-slate-900 uppercase">
                                {c.insuredFullName}
                              </span>
                              {c.mobileNumber && (
                                <span className="ml-1.5 text-[10.5px] font-mono text-slate-500">
                                  ({c.mobileNumber})
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-slate-700">
                              {c.billType || 'Medicine'}
                              {isWasObjectedResent(c) && (
                                <span className="ml-1.5 px-1.5 py-0.5 text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 rounded">
                                  Re-sent
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-semibold text-slate-900">
                              ₹{formatRs(c.claimedAmount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        /* Flat All-Bills Table with Custom Selection */
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse min-w-[820px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 text-[11px]">
                  <th className="px-3 py-2.5 text-center w-9">
                    <input
                      type="checkbox"
                      aria-label="Select all sent bills"
                      checked={allSelected}
                      onChange={() => {
                        if (allSelected) setSelectedIds(new Set());
                        else
                          setSelectedIds(new Set(visibleBills.map((c) => c.id)));
                      }}
                      className="w-3.5 h-3.5 accent-teal-700 cursor-pointer"
                    />
                  </th>
                  <th className="px-3 py-2.5 text-left font-semibold">
                    Sent Date &amp; Time
                  </th>
                  <th className="px-3 py-2.5 text-left font-semibold">
                    S.No / FY
                  </th>
                  <th className="px-3 py-2.5 text-left font-semibold">
                    Received Date
                  </th>
                  <th className="px-3 py-2.5 text-left font-semibold">
                    IP No. / Name
                  </th>
                  <th className="px-3 py-2.5 text-left font-semibold">
                    Bill Type
                  </th>
                  <th className="px-3 py-2.5 text-left font-semibold">
                    Forwarded To
                  </th>
                  <th className="px-3 py-2.5 text-right font-semibold">
                    Claim (₹)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleBills.map((c) => (
                  <tr
                    key={c.id}
                    onClick={() => onSelectClaim(c.id)}
                    className={`hover:bg-slate-50 cursor-pointer ${
                      selectedIds.has(c.id) ? 'bg-teal-50/40' : ''
                    }`}
                  >
                    <td
                      className="px-3 py-2 text-center"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        aria-label={`Select ${c.serialNumber}`}
                        checked={selectedIds.has(c.id)}
                        onChange={() => toggleSelect(c.id)}
                        className="w-3.5 h-3.5 accent-teal-700 cursor-pointer"
                      />
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                      {formatSentAtDisplay(c)}
                    </td>
                    <td className="px-3 py-2 font-mono font-semibold text-teal-800 whitespace-nowrap">
                      {c.serialNumber}
                    </td>
                    <td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap">
                      {c.receivedDate || isoToDdMmYyyy(c.receivedDateIso)}
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-semibold text-slate-900 uppercase">
                        {c.insuredFullName}
                      </div>
                      <div className="text-[10.5px] font-mono text-slate-500">
                        {c.insuredNumber}
                        {c.mobileNumber ? ` · ${c.mobileNumber}` : ''}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-slate-700 whitespace-nowrap">
                      {c.billType || 'Medicine'}
                      {isWasObjectedResent(c) && (
                        <span className="ml-1 px-1.5 py-0.5 text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 rounded">
                          Re-sent
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-slate-700">
                      {getTargetLabel(c)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold text-slate-900 whitespace-nowrap">
                      ₹{formatRs(c.claimedAmount)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 border-t border-slate-200 font-bold text-slate-900">
                  <td colSpan={7} className="px-3 py-2 text-right">
                    Total ({visibleBills.length} Bill
                    {visibleBills.length === 1 ? '' : 's'})
                  </td>
                  <td className="px-3 py-2 text-right font-mono">
                    ₹{formatRs(summary.totalAmount)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {previewModal && (
        <VerificationHandoffPrintModal
          items={previewModal.items}
          sentByLabel={previewModal.sentByLabel}
          sentToLabel={previewModal.sentToLabel}
          sentAtDisplay={previewModal.sentAtDisplay}
          onClose={() => setPreviewModal(null)}
        />
      )}
    </section>
  );
};
