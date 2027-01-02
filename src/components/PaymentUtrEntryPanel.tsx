import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Loader2,
  RefreshCw,
  Save,
  Search,
  X,
} from 'lucide-react';
import { useConfirm } from '../contexts/ConfirmContext';
import { formatFriendlyError } from '../lib/firebase';
import { syncClaimsSettlementFromDcBill } from '../services/claimsService';
import {
  computeDcBillRowSanctionSum,
  parseDcRows,
  parseSettlementDetails,
  saveDcBillSettlementDetails,
} from '../services/dcBillService';
import { resyncPaidPublicStatus } from '../services/publicStatusService';
import { findDuplicateUtrsInDb } from '../services/sequenceAndDuplicateService';
import {
  DcBillRecord,
  formatRs,
  PaymentPrintRecord,
  ReimbursementClaim,
  StaffPublic,
} from '../types/claims';

interface PaymentUtrEntryPanelProps {
  savedPrints: PaymentPrintRecord[];
  dcBills: DcBillRecord[];
  claims: ReimbursementClaim[];
  actor: StaffPublic;
  onSettlementSaved: (billId: string, newSettlementJson: string) => void;
  onCaseMutated?: () => void;
}

interface UtrBillRow {
  rowKey: string;
  letterId: string;
  dcBill: DcBillRecord;
  claimId: string;
  claim: ReimbursementClaim | undefined;
  serialNumber: string;
  ipNumber: string;
  name: string;
  amount: number;
  sanctionedAmount: number;
  savedDate: string;
  savedUtr: string;
  isComplete: boolean;
}

interface LetterGroup {
  print: PaymentPrintRecord;
  rows: UtrBillRow[];
  totalCount: number;
  doneCount: number;
  pendingCount: number;
  totalAmount: number;
  allComplete: boolean;
}

function parseJsonIdArray(raw: string | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string' && x.length > 0)
      : [];
  } catch {
    return [];
  }
}

// Removed broken object-only parseDcRowsMeta; uses parseDcRows + computeDcBillRowSanctionSum from dcBillService.

/** Normalizes compact typing like "31122026" or "2026-12-31" into "YYYY-MM-DD" for HTML date input or returns raw string cleanly. */
function toDateInputValue(raw: string): string {
  const s = (raw || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const slashMatch = s.match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/);
  if (slashMatch) return `${slashMatch[3]}-${slashMatch[2]}-${slashMatch[1]}`;
  return '';
}

function formatDateDisplay(raw: string): string {
  const s = (raw || '').trim();
  if (!s) return '';
  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
  return s;
}

function normalizeCompactDate(raw: string): string {
  const clean = (raw || '').trim();
  if (/^\d{8}$/.test(clean)) {
    return `${clean.slice(0, 2)}/${clean.slice(2, 4)}/${clean.slice(4, 8)}`;
  }
  const iso = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) {
    return `${iso[3]}/${iso[2]}/${iso[1]}`;
  }
  return clean;
}

export const PaymentUtrEntryPanel: React.FC<PaymentUtrEntryPanelProps> = ({
  savedPrints,
  dcBills,
  claims,
  actor,
  onSettlementSaved,
  onCaseMutated,
}) => {
  const confirmAction = useConfirm();
  const [filterTab, setFilterTab] = useState<'awaiting' | 'completed'>('awaiting');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedLetterId, setExpandedLetterId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<
    Record<string, { amountSanctionedDate: string; bankUtrNumber: string }>
  >({});
  const [batchDateByLetter, setBatchDateByLetter] = useState<Record<string, string>>({});
  const [batchUtrByLetter, setBatchUtrByLetter] = useState<Record<string, string>>({});
  const [savingLetterId, setSavingLetterId] = useState<string | null>(null);
  const [savingRowKey, setSavingRowKey] = useState<string | null>(null);
  const [resyncingPaid, setResyncingPaid] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const dcBillById = useMemo(() => {
    const map = new Map<string, DcBillRecord>();
    for (const b of dcBills) map.set(b.id, b);
    return map;
  }, [dcBills]);

  const claimById = useMemo(() => {
    const map = new Map<string, ReimbursementClaim>();
    for (const c of claims) map.set(c.id, c);
    return map;
  }, [claims]);

  const letterGroups = useMemo<LetterGroup[]>(() => {
    const out: LetterGroup[] = [];
    for (const rec of savedPrints) {
      const dcIds = parseJsonIdArray(rec.includedDcBillIdsJson);
      const claimFilterIds = new Set(parseJsonIdArray(rec.includedClaimIdsJson));
      const rows: UtrBillRow[] = [];
      const seenKeys = new Set<string>();

      for (const dcId of dcIds) {
        const dcBill = dcBillById.get(dcId);
        if (!dcBill) continue;
        const settlementMap = parseSettlementDetails(dcBill.settlementDetailsJson);
        const rowsMap = parseDcRows(dcBill.rowsJson);
        const billClaimIds = parseJsonIdArray(dcBill.includedClaimIdsJson);
        const idsToUse =
          billClaimIds.length > 0 ? billClaimIds : Object.keys(rowsMap);

        for (const claimId of idsToUse) {
          if (claimFilterIds.size > 0 && !claimFilterIds.has(claimId)) continue;
          const rowKey = `${rec.id}::${dcBill.id}::${claimId}`;
          if (seenKeys.has(rowKey)) continue;
          seenKeys.add(rowKey);

          const claim = claimById.get(claimId);
          const settlement = settlementMap[claimId];
          const dcRow = rowsMap[claimId];
          const dcSanction = computeDcBillRowSanctionSum(dcRow);
          const claimApproved = Number(claim?.approvedAmount || 0);
          const sanctionedAmount =
            dcSanction > 0
              ? dcSanction
              : claimApproved > 0
                ? claimApproved
                : 0;
          const amount =
            sanctionedAmount > 0
              ? sanctionedAmount
              : Number(claim?.claimedAmount || 0);
          const savedDate = (settlement?.amountSanctionedDate || '').trim();
          const savedUtr = (settlement?.bankUtrNumber || '').trim().toUpperCase();
          const isComplete = savedDate.length > 0 && savedUtr.length >= 4;

          rows.push({
            rowKey,
            letterId: rec.id,
            dcBill,
            claimId,
            claim,
            serialNumber: claim?.serialNumber || '—',
            ipNumber: claim?.insuredNumber || '—',
            name:
              claim?.accountHolderName ||
              claim?.insuredFullName ||
              dcRow?.patientName ||
              '—',
            amount,
            sanctionedAmount,
            savedDate,
            savedUtr,
            isComplete,
          });
        }
      }

      const doneCount = rows.filter((r) => r.isComplete).length;
      const pendingCount = rows.length - doneCount;
      const totalAmount =
        rows.reduce((sum, r) => sum + (Number.isFinite(r.amount) ? r.amount : 0), 0) ||
        Number(rec.totalAmount || 0);

      out.push({
        print: rec,
        rows,
        totalCount: rows.length,
        doneCount,
        pendingCount,
        totalAmount: Math.round(totalAmount * 100) / 100,
        allComplete: rows.length > 0 && pendingCount === 0,
      });
    }
    return out;
  }, [savedPrints, dcBillById, claimById]);

  const awaitingGroups = useMemo(
    () => letterGroups.filter((g) => !g.allComplete),
    [letterGroups]
  );
  const completedGroups = useMemo(
    () => letterGroups.filter((g) => g.allComplete),
    [letterGroups]
  );

  const visibleGroups = useMemo(() => {
    const base = filterTab === 'awaiting' ? awaitingGroups : completedGroups;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter((g) => {
      const hay = [
        g.print.letterNumber,
        g.print.letterDate,
        ...g.rows.flatMap((r) => [
          r.dcBill.dcBillNumber,
          r.serialNumber,
          r.ipNumber,
          r.name,
          r.savedUtr,
        ]),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [filterTab, awaitingGroups, completedGroups, searchQuery]);

  const activeExpandedId = useMemo(() => {
    if (
      expandedLetterId &&
      visibleGroups.some((g) => g.print.id === expandedLetterId)
    ) {
      return expandedLetterId;
    }
    return visibleGroups.length > 0 ? visibleGroups[0].print.id : null;
  }, [expandedLetterId, visibleGroups]);

  const getDraft = (row: UtrBillRow) => {
    const existing = drafts[row.rowKey];
    if (existing) return existing;
    return {
      amountSanctionedDate: formatDateDisplay(row.savedDate),
      bankUtrNumber: row.savedUtr,
    };
  };

  const isRowDirty = (row: UtrBillRow): boolean => {
    const existing = drafts[row.rowKey];
    if (!existing) return false;
    const normDate = normalizeCompactDate(existing.amountSanctionedDate);
    const normUtr = (existing.bankUtrNumber || '').trim().toUpperCase();
    return (
      normDate !== formatDateDisplay(row.savedDate) ||
      normUtr !== row.savedUtr
    );
  };

  const updateDraft = (
    row: UtrBillRow,
    field: 'amountSanctionedDate' | 'bankUtrNumber',
    value: string
  ) => {
    setDrafts((prev) => {
      const base = prev[row.rowKey] || {
        amountSanctionedDate: formatDateDisplay(row.savedDate),
        bankUtrNumber: row.savedUtr,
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

  const handleApplyBatchDate = (group: LetterGroup) => {
    const raw = normalizeCompactDate(batchDateByLetter[group.print.id] || '');
    if (!raw) return;
    setDrafts((prev) => {
      const next = { ...prev };
      for (const r of group.rows) {
        const base = next[r.rowKey] || {
          amountSanctionedDate: formatDateDisplay(r.savedDate),
          bankUtrNumber: r.savedUtr,
        };
        next[r.rowKey] = { ...base, amountSanctionedDate: raw };
      }
      return next;
    });
  };

  const handleApplyBatchUtr = (group: LetterGroup) => {
    const raw = (batchUtrByLetter[group.print.id] || '').trim().toUpperCase();
    if (!raw) return;
    setDrafts((prev) => {
      const next = { ...prev };
      for (const r of group.rows) {
        const base = next[r.rowKey] || {
          amountSanctionedDate: formatDateDisplay(r.savedDate),
          bankUtrNumber: r.savedUtr,
        };
        next[r.rowKey] = { ...base, bankUtrNumber: raw };
      }
      return next;
    });
  };

  const persistRows = async (
    rowsToSave: UtrBillRow[],
    label: string,
    mode: 'row' | 'letter'
  ) => {
    if (rowsToSave.length === 0) return;
    const prepared = rowsToSave.map((r) => {
      const d = getDraft(r);
      return {
        row: r,
        date: normalizeCompactDate(d.amountSanctionedDate),
        utr: (d.bankUtrNumber || '').trim().toUpperCase(),
      };
    });

    const uniqueUtrs = Array.from(
      new Set(prepared.map((p) => p.utr).filter((u) => u.length >= 4))
    );
    const excludeIds = new Set(prepared.map((p) => p.row.claimId));
    const dupUtrs =
      uniqueUtrs.length > 0
        ? await findDuplicateUtrsInDb(uniqueUtrs, excludeIds)
        : [];
    const hasDup = dupUtrs.length > 0;

    const ok = await confirmAction({
      tone: hasDup ? 'danger' : 'save',
      title: hasDup
        ? 'Duplicate UTR Number Found — Save Anyway?'
        : `Save UTR & Mark Settled (${prepared.length} bill${prepared.length === 1 ? '' : 's'})?`,
      message: hasDup
        ? `These UTR numbers already exist on other claims: ${dupUtrs
            .map((m) => `${m.utr} → S.No ${m.serialNumber}`)
            .join(', ')}. Confirm only if one bank batch payment covers multiple bills.`
        : 'Saves Sanctioned Date & Bank UTR directly to the same records used by MIS REPORT → Saved DC Bill Reports, marks claims Settled, and updates the Public QR Status Tracker.',
      details: [{ label: 'Payment Letter', value: label }],
      confirmLabel: hasDup ? 'Save Duplicate UTR' : 'Save & Mark Settled',
    });
    if (!ok) return;

    setError(null);
    setNotice(null);
    if (mode === 'row') setSavingRowKey(rowsToSave[0].rowKey);
    else setSavingLetterId(rowsToSave[0].letterId);

    try {
      // Group updates by DC Bill ID so each DC Bill doc receives one clean updateDoc write
      const byDcBill = new Map<
        string,
        {
          bill: DcBillRecord;
          updates: Record<string, { amountSanctionedDate: string; bankUtrNumber: string }>;
        }
      >();
      for (const p of prepared) {
        const existing = byDcBill.get(p.row.dcBill.id);
        if (existing) {
          existing.updates[p.row.claimId] = {
            amountSanctionedDate: p.date,
            bankUtrNumber: p.utr,
          };
        } else {
          byDcBill.set(p.row.dcBill.id, {
            bill: p.row.dcBill,
            updates: {
              [p.row.claimId]: {
                amountSanctionedDate: p.date,
                bankUtrNumber: p.utr,
              },
            },
          });
        }
      }

      for (const { bill, updates } of byDcBill.values()) {
        const newJson = await saveDcBillSettlementDetails(bill, updates, actor);
        onSettlementSaved(bill.id, newJson);
      }

      const syncEntries = prepared
        .filter((p) => Boolean(p.row.claim))
        .map((p) => ({
          claim: p.row.claim!,
          amountSanctionedDate: p.date,
          bankUtrNumber: p.utr,
          dcBillNumber: p.row.dcBill.dcBillNumber,
          ...(p.row.sanctionedAmount > 0
            ? { sanctionedAmount: p.row.sanctionedAmount }
            : {}),
        }));

      let settledCount = 0;
      if (syncEntries.length > 0) {
        const res = await syncClaimsSettlementFromDcBill({
          entries: syncEntries,
          actor,
        });
        settledCount = res.settledCount;
      }

      setDrafts((prev) => {
        const next = { ...prev };
        for (const p of prepared) delete next[p.row.rowKey];
        return next;
      });
      setNotice(
        `Saved Date & UTR for ${prepared.length} bill${prepared.length === 1 ? '' : 's'} in ${label}.${
          settledCount > 0
            ? ` ${settledCount} marked Settled & synced to MIS REPORT + Public QR Tracker.`
            : ' Synced to MIS REPORT + Public QR Tracker.'
        }`
      );
      onCaseMutated?.();
    } catch (err) {
      setError(
        formatFriendlyError(err, 'Unable to save Sanctioned Date / Bank UTR.')
      );
    } finally {
      setSavingRowKey(null);
      setSavingLetterId(null);
    }
  };

  return (
    <section
      aria-label="Step 4: Awaiting UTR and Settlement Entry"
      className="no-print bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      <div className="px-3.5 py-3 sm:px-4 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-slate-900">
            Enter Bank UTR &amp; Sanctioned Date
          </h2>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Synced directly with <strong>MIS REPORT → Saved DC Bill Reports</strong> and the <strong>Public QR Status Tracker</strong> — no double entry needed.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={resyncingPaid}
            onClick={async () => {
              if (resyncingPaid) return;
              setResyncingPaid(true);
              setError(null);
              setNotice(null);
              try {
                const res = await resyncPaidPublicStatus();
                const parts = [
                  `Re-synced ${res.synced} paid/approved bill${res.synced === 1 ? '' : 's'} to Public Status Portal`,
                  `(${res.updatedSanctioned} with exact numeric sanctioned amount`,
                  res.missingSanctioned > 0
                    ? `, ${res.missingSanctioned} missing sanction amount in DC Bill`
                    : '',
                  res.failed > 0 ? `, ${res.failed} failed` : '',
                  ').',
                ];
                if (res.failed > 0) setError(parts.join(''));
                else setNotice(parts.join(''));
              } catch (err) {
                setError(
                  formatFriendlyError(
                    err,
                    'Unable to re-sync paid bills to the Public Status Portal.'
                  )
                );
              } finally {
                setResyncingPaid(false);
              }
            }}
            title="Re-sync all already-paid and approved bills (with exact numeric sanctionedAmount) to both serial number and token Public Status docs"
            className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100 disabled:opacity-60 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${resyncingPaid ? 'animate-spin' : ''}`}
            />
            <span>{resyncingPaid ? 'Re-syncing...' : 'Re-sync Paid Status'}</span>
          </button>

          <div className="inline-flex items-center p-0.5 bg-white border border-slate-200 rounded-lg text-xs">
            <button
              type="button"
              onClick={() => setFilterTab('awaiting')}
              className={`px-2.5 py-1 font-semibold rounded-md inline-flex items-center gap-1 transition-colors ${
                filterTab === 'awaiting'
                  ? 'bg-amber-600 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Awaiting UTR ({awaitingGroups.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('completed')}
              className={`px-2.5 py-1 font-semibold rounded-md inline-flex items-center gap-1 transition-colors ${
                filterTab === 'completed'
                  ? 'bg-emerald-700 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Settled ({completedGroups.length})</span>
            </button>
          </div>
        </div>
      </div>

      <div className="px-3.5 py-2.5 border-b border-slate-200 bg-white">
        <div className="relative max-w-sm">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Letter No., DC Bill, IP No., Name, UTR..."
            aria-label="Search Payment Letters for UTR entry"
            className="w-full h-9 sm:h-8 pl-8 pr-7 text-base sm:text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-teal-600 focus:border-teal-600"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="mx-3.5 mt-3 px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            {notice}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-[11px] underline text-emerald-800 shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="mx-3.5 mt-3 px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 font-medium">
          {error}
        </div>
      )}

      <div className="p-3.5 space-y-3">
        {visibleGroups.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">
            {filterTab === 'awaiting'
              ? savedPrints.length === 0
                ? 'No Payment Letters printed yet. Print an Annexure in Step 3 to track its UTR here.'
                : 'All printed Payment Letters already have Bank UTR & Sanctioned Date saved.'
              : 'No fully settled Payment Letters match your filter yet.'}
          </div>
        ) : (
          visibleGroups.map((group) => {
            const isOpen = activeExpandedId === group.print.id;
            const dirtyRows = group.rows.filter(isRowDirty);
            const busyLetter = savingLetterId === group.print.id;

            return (
              <div
                key={group.print.id}
                className={`border rounded-xl overflow-hidden ${
                  group.allComplete
                    ? 'border-emerald-200 bg-emerald-50/20'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <button
                  type="button"
                  onClick={() =>
                    setExpandedLetterId(isOpen ? null : group.print.id)
                  }
                  className="w-full px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-left bg-slate-50/70 hover:bg-slate-100/70 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs sm:text-sm font-mono font-bold text-slate-900">
                        {group.print.letterNumber}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">
                        {group.print.letterDate}
                      </span>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                          group.allComplete
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {group.doneCount}/{group.totalCount} Settled
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 font-mono mt-0.5">
                      Total: ₹{formatRs(group.totalAmount)} · {group.totalCount} bill
                      {group.totalCount === 1 ? '' : 's'}
                    </p>
                  </div>
                  {isOpen ? (
                    <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                  )}
                </button>

                {isOpen && (
                  <div className="p-3 sm:p-3.5 space-y-3 border-t border-slate-200">
                    {/* Quick Batch Fill Bar */}
                    {group.rows.length > 0 && (
                      <div className="p-2.5 bg-teal-50/60 border border-teal-200 rounded-lg flex flex-wrap items-end gap-2">
                        <div className="min-w-[140px]">
                          <label className="block text-[10.5px] font-semibold text-teal-950 mb-0.5">
                            Batch Date (e.g. 31122026)
                          </label>
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              value={batchDateByLetter[group.print.id] || ''}
                              onChange={(e) =>
                                setBatchDateByLetter((prev) => ({
                                  ...prev,
                                  [group.print.id]: e.target.value,
                                }))
                              }
                              onBlur={() => {
                                const cur = batchDateByLetter[group.print.id] || '';
                                const norm = normalizeCompactDate(cur);
                                if (norm !== cur) {
                                  setBatchDateByLetter((prev) => ({
                                    ...prev,
                                    [group.print.id]: norm,
                                  }));
                                }
                              }}
                              placeholder="DD/MM/YYYY"
                              className="w-28 h-8 px-2 text-xs font-mono bg-white border border-teal-300 rounded focus:outline-none focus:ring-1 focus:ring-teal-600"
                            />
                            <button
                              type="button"
                              onClick={() => handleApplyBatchDate(group)}
                              className="h-8 px-2 text-[11px] font-semibold text-teal-900 bg-white border border-teal-300 rounded hover:bg-teal-100 whitespace-nowrap"
                            >
                              Apply Date to All
                            </button>
                          </div>
                        </div>

                        <div className="min-w-[170px]">
                          <label className="block text-[10.5px] font-semibold text-teal-950 mb-0.5">
                            Batch Bank UTR (optional)
                          </label>
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              value={batchUtrByLetter[group.print.id] || ''}
                              onChange={(e) =>
                                setBatchUtrByLetter((prev) => ({
                                  ...prev,
                                  [group.print.id]: e.target.value.toUpperCase(),
                                }))
                              }
                              placeholder="Same UTR if 1 batch"
                              className="w-36 h-8 px-2 text-xs font-mono bg-white border border-teal-300 rounded focus:outline-none focus:ring-1 focus:ring-teal-600"
                            />
                            <button
                              type="button"
                              onClick={() => handleApplyBatchUtr(group)}
                              className="h-8 px-2 text-[11px] font-semibold text-teal-900 bg-white border border-teal-300 rounded hover:bg-teal-100 whitespace-nowrap"
                            >
                              Apply UTR to All
                            </button>
                          </div>
                        </div>

                        {dirtyRows.length > 0 && (
                          <button
                            type="button"
                            disabled={busyLetter}
                            onClick={() =>
                              void persistRows(
                                dirtyRows,
                                group.print.letterNumber,
                                'letter'
                              )
                            }
                            className="ml-auto h-8 px-3 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-60 whitespace-nowrap"
                          >
                            {busyLetter ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Save className="w-3.5 h-3.5" />
                            )}
                            <span>
                              Save All Modified ({dirtyRows.length}) &amp; Mark Settled
                            </span>
                          </button>
                        )}
                      </div>
                    )}

                    {/* Rows Table */}
                    {group.rows.length === 0 ? (
                      <p className="text-xs text-slate-500 py-2">
                        Could not find linked DC Bill rows for this letter. Use MIS REPORT → Saved DC Bill Reports if this was an older archive letter.
                      </p>
                    ) : (
                      <div className="overflow-x-auto border border-slate-200 rounded-lg">
                        <table className="w-full text-xs text-left">
                          <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                            <tr>
                              <th className="py-2 px-2.5 font-semibold whitespace-nowrap">S.No / DC</th>
                              <th className="py-2 px-2.5 font-semibold whitespace-nowrap">IP / Account Name</th>
                              <th className="py-2 px-2.5 font-semibold text-right whitespace-nowrap">Amount ₹</th>
                              <th className="py-2 px-2.5 font-semibold whitespace-nowrap">Sanctioned Date</th>
                              <th className="py-2 px-2.5 font-semibold whitespace-nowrap">Bank UTR Number</th>
                              <th className="py-2 px-2.5 font-semibold text-right whitespace-nowrap">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {group.rows.map((r) => {
                              const d = getDraft(r);
                              const dirty = isRowDirty(r);
                              const rowBusy = savingRowKey === r.rowKey || busyLetter;
                              const datePickerVal = toDateInputValue(d.amountSanctionedDate);
                              return (
                                <tr
                                  key={r.rowKey}
                                  className={
                                    r.isComplete && !dirty
                                      ? 'bg-emerald-50/30'
                                      : 'bg-white'
                                  }
                                >
                                  <td className="py-2 px-2.5 font-mono whitespace-nowrap">
                                    <div className="font-bold text-slate-900">
                                      {r.serialNumber}
                                    </div>
                                    <div className="text-[10.5px] text-slate-500">
                                      DC {r.dcBill.dcBillNumber}
                                    </div>
                                  </td>
                                  <td className="py-2 px-2.5 min-w-[150px]">
                                    <div className="font-mono font-semibold text-slate-900">
                                      {r.ipNumber}
                                    </div>
                                    <div className="text-[11px] text-slate-600 truncate max-w-[200px]">
                                      {r.name}
                                    </div>
                                  </td>
                                  <td className="py-2 px-2.5 font-mono font-semibold text-right whitespace-nowrap text-slate-900">
                                    ₹{formatRs(r.amount)}
                                  </td>
                                  <td className="py-2 px-2.5 whitespace-nowrap">
                                    <div className="flex items-center gap-1">
                                      <input
                                        type="text"
                                        value={d.amountSanctionedDate}
                                        onChange={(e) =>
                                          updateDraft(
                                            r,
                                            'amountSanctionedDate',
                                            e.target.value
                                          )
                                        }
                                        onBlur={() => {
                                          const norm = normalizeCompactDate(
                                            d.amountSanctionedDate
                                          );
                                          if (norm !== d.amountSanctionedDate) {
                                            updateDraft(
                                              r,
                                              'amountSanctionedDate',
                                              norm
                                            );
                                          }
                                        }}
                                        placeholder="DD/MM/YYYY"
                                        className="w-28 h-8 px-2 text-xs font-mono bg-white border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-teal-600"
                                      />
                                      <input
                                        type="date"
                                        value={datePickerVal}
                                        aria-label={`Pick date for ${r.serialNumber}`}
                                        onChange={(e) =>
                                          updateDraft(
                                            r,
                                            'amountSanctionedDate',
                                            normalizeCompactDate(e.target.value)
                                          )
                                        }
                                        className="w-7 h-8 border border-slate-300 rounded bg-white text-transparent cursor-pointer"
                                      />
                                    </div>
                                  </td>
                                  <td className="py-2 px-2.5 whitespace-nowrap">
                                    <input
                                      type="text"
                                      value={d.bankUtrNumber}
                                      onChange={(e) =>
                                        updateDraft(
                                          r,
                                          'bankUtrNumber',
                                          e.target.value
                                        )
                                      }
                                      placeholder="Enter UTR No."
                                      className="w-40 h-8 px-2 text-xs font-mono bg-white border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-teal-600"
                                    />
                                  </td>
                                  <td className="py-2 px-2.5 text-right whitespace-nowrap">
                                    <button
                                      type="button"
                                      disabled={rowBusy || (!dirty && r.isComplete)}
                                      onClick={() =>
                                        void persistRows(
                                          [r],
                                          group.print.letterNumber,
                                          'row'
                                        )
                                      }
                                      className={`h-8 px-2.5 text-[11px] font-semibold rounded-md inline-flex items-center gap-1 disabled:opacity-50 ${
                                        dirty
                                          ? 'bg-teal-700 text-white hover:bg-teal-800'
                                          : r.isComplete
                                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                            : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50'
                                      }`}
                                    >
                                      {rowBusy ? (
                                        <Loader2 className="w-3 h-3 animate-spin" />
                                      ) : r.isComplete && !dirty ? (
                                        <CheckCircle2 className="w-3 h-3" />
                                      ) : (
                                        <Save className="w-3 h-3" />
                                      )}
                                      <span>
                                        {dirty
                                          ? 'Save'
                                          : r.isComplete
                                            ? 'Settled'
                                            : 'Save'}
                                      </span>
                                    </button>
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
              </div>
            );
          })
        )}
      </div>
    </section>
  );
};
