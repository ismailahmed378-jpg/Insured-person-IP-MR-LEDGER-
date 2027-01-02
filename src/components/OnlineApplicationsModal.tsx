import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowRightCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileJson,
  Inbox,
  Landmark,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  UploadCloud,
  X,
  XCircle,
} from 'lucide-react';
import { useConfirm } from '../contexts/ConfirmContext';
import { useNudi } from '../contexts/NudiContext';
import { formatFriendlyError } from '../lib/firebase';
import {
  deletePreApplication,
  fetchPreApplicationsPage,
  isReturnedPreApplication,
  markPreApplicationRejected,
  markPreApplicationReturned,
  parsePreApplicationJsonFile,
  PreApplicationTab,
  reopenPreApplication,
} from '../services/preApplicationsService';
import {
  backfillAllPublicStatus,
  syncPublicStatusOnView,
} from '../services/publicStatusService';
import {
  hasAdminAccess,
  IpBankAccount,
  normalizeIpKey,
  ReimbursementClaim,
  StaffPublic,
} from '../types/claims';
import { PreApplicationRecord } from '../types/preApplications';
import { RequiredXeroxDocsCard } from './RequiredXeroxDocsCard';

interface OnlineApplicationsModalProps {
  actor: StaffPublic;
  bankMap?: Record<string, IpBankAccount>;
  existingClaims?: ReimbursementClaim[];
  onClose: () => void;
  onLoadIntoForm: (app: PreApplicationRecord) => void;
  onPrintForm: (app: PreApplicationRecord) => void;
  onOpenClaim?: (claimId: string) => void;
  onCountChanged: () => void;
}

type DateFilter = 'all' | 'today' | '7d' | 'month';

function toRecordMs(app: PreApplicationRecord): number {
  const ts = app.submittedAt;
  if (ts && typeof ts === 'object') {
    try {
      if (typeof ts.toMillis === 'function') {
        const ms = ts.toMillis();
        if (Number.isFinite(ms) && ms > 0) return ms;
      }
      if (typeof (ts as { seconds?: number }).seconds === 'number') {
        return (ts as { seconds: number }).seconds * 1000;
      }
    } catch {
      // Fallback below
    }
  }
  if (app.applicationDate) {
    const ddmmyyyy = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(app.applicationDate.trim());
    if (ddmmyyyy) {
      const dt = new Date(Number(ddmmyyyy[3]), Number(ddmmyyyy[2]) - 1, Number(ddmmyyyy[1]));
      if (!Number.isNaN(dt.getTime())) return dt.getTime();
    }
    const parsed = Date.parse(app.applicationDate);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function summarizeChecklist(rawJson: string): string | null {
  if (!rawJson) return null;
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    let total = 0;
    let checked = 0;
    for (const value of Object.values(parsed)) {
      if (typeof value === 'boolean') {
        total += 1;
        if (value) checked += 1;
      } else if (value && typeof value === 'object' && 'checked' in value) {
        total += 1;
        if (Boolean((value as { checked?: unknown }).checked)) checked += 1;
      }
    }
    if (total === 0) return null;
    return `${checked}/${total} items checked`;
  } catch {
    return null;
  }
}

export const OnlineApplicationsModal: React.FC<OnlineApplicationsModalProps> = ({
  actor,
  bankMap,
  existingClaims,
  onClose,
  onLoadIntoForm,
  onPrintForm,
  onOpenClaim,
  onCountChanged,
}) => {
  const { bi } = useNudi();
  const confirmAction = useConfirm();
  const isAdmin = hasAdminAccess(actor);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [statusTab, setStatusTab] = useState<PreApplicationTab>('pending');
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');
  const [rows, setRows] = useState<PreApplicationRecord[]>([]);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [backfilling, setBackfilling] = useState(false);
  const [actionId, setActionId] = useState<string | null>(null);
  const [actionMode, setActionMode] = useState<'reject' | 'return'>('reject');
  const [actionReason, setActionReason] = useState('');
  const [xeroxCheckedByApp, setXeroxCheckedByApp] = useState<
    Record<string, Record<string, boolean>>
  >({});
  const [xeroxAgeByApp, setXeroxAgeByApp] = useState<Record<string, string>>({});
  const syncedOnViewRef = useRef<Set<string>>(new Set());
  const syncRunIdRef = useRef(0);

  const runSequentialViewSync = useCallback((list: PreApplicationRecord[], runId: number) => {
    void (async () => {
      for (const item of list) {
        if (syncRunIdRef.current !== runId) break;
        if (item.fromJsonImport || !item.referenceNo) continue;
        const key = `${item.id}:${item.status}:${item.linkedSerialNumber || ''}:${item.staffNote || ''}`;
        if (syncedOnViewRef.current.has(key)) continue;
        syncedOnViewRef.current.add(key);
        await syncPublicStatusOnView(item);
      }
    })();
  }, []);

  const loadRows = useCallback(async () => {
    setLoading(true);
    setError(null);
    setCursor(null);
    setHasMore(false);
    const runId = ++syncRunIdRef.current;
    try {
      const page = await fetchPreApplicationsPage({
        statusFilter: statusTab,
        pageSize: statusTab === 'returned' || statusTab === 'rejected' ? 200 : 100,
      });
      if (syncRunIdRef.current !== runId) return;
      setRows(page.rows);
      setCursor(page.lastDoc);
      setHasMore(page.hasMore);
      runSequentialViewSync(page.rows, runId);
    } catch (err) {
      if (syncRunIdRef.current !== runId) return;
      setError(formatFriendlyError(err, 'Unable to load online applications.'));
    } finally {
      if (syncRunIdRef.current === runId) {
        setLoading(false);
      }
    }
  }, [statusTab, runSequentialViewSync]);

  const handleLoadMore = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setError(null);
    const runId = syncRunIdRef.current;
    try {
      const page = await fetchPreApplicationsPage({
        statusFilter: statusTab,
        pageSize: statusTab === 'returned' || statusTab === 'rejected' ? 200 : 100,
        cursor,
      });
      if (syncRunIdRef.current !== runId) return;
      setRows((prev) => {
        const seen = new Set(prev.map((r) => r.id));
        return [...prev, ...page.rows.filter((r) => !seen.has(r.id))];
      });
      setCursor(page.lastDoc);
      setHasMore(page.hasMore);
      runSequentialViewSync(page.rows, runId);
    } catch (err) {
      setError(formatFriendlyError(err, 'Unable to load more applications.'));
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    void loadRows();
    return () => {
      syncRunIdRef.current += 1;
    };
  }, [loadRows]);

  // Index existing ledger claims by normalized IP + rounded claimed amount for quick duplicate checks
  const ledgerDuplicateIndex = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of existingClaims || []) {
      const key = `${normalizeIpKey(c.insuredNumber)}|${Math.round(Number(c.claimedAmount || 0))}`;
      if (c.insuredNumber && !map.has(key)) {
        map.set(key, c.serialNumber);
      }
    }
    return map;
  }, [existingClaims]);

  const formatDate = useCallback(
    (ts: PreApplicationRecord['submittedAt'], fallback: string) => {
      if (ts && typeof ts === 'object') {
        try {
          const ms =
            typeof ts.toMillis === 'function'
              ? ts.toMillis()
              : typeof (ts as { seconds?: number }).seconds === 'number'
                ? (ts as { seconds: number }).seconds * 1000
                : 0;
          if (ms > 0) return new Date(ms).toLocaleDateString('en-GB');
        } catch {
          // Fallback below
        }
      }
      return fallback || '—';
    },
    []
  );

  // Flag Online Queue entries sharing the same IP Number + Claimed Amount + Application Date (non-blocking)
  const queueDuplicateMap = useMemo(() => {
    const normalizeAppDateKey = (app: PreApplicationRecord): string => {
      const raw = String(app.applicationDate || '').trim();
      const dmy = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(raw);
      if (dmy) {
        return `${dmy[1].padStart(2, '0')}/${dmy[2].padStart(2, '0')}/${dmy[3]}`;
      }
      const ymd = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(raw);
      if (ymd) {
        return `${ymd[3].padStart(2, '0')}/${ymd[2].padStart(2, '0')}/${ymd[1]}`;
      }
      if (raw) return raw.toLowerCase();
      return formatDate(app.submittedAt, '');
    };

    const groups = new Map<string, Array<{ id: string; token: string }>>();
    for (const r of rows) {
      const ipKey = normalizeIpKey(r.insuredNumber);
      if (!ipKey) continue;
      const amtKey = Math.round((Number(r.claimedAmount) || 0) * 100);
      const dateKey = normalizeAppDateKey(r);
      if (!dateKey || dateKey === '—') continue;
      const key = `${ipKey}|${amtKey}|${dateKey}`;
      const token =
        (r.referenceNo && r.referenceNo.trim()) ||
        (r.linkedSerialNumber && r.linkedSerialNumber.trim()) ||
        r.id.slice(0, 8);
      const list = groups.get(key) || [];
      list.push({ id: r.id, token });
      groups.set(key, list);
    }

    const matchesById = new Map<string, string[]>();
    for (const list of groups.values()) {
      if (list.length < 2) continue;
      for (const item of list) {
        const otherTokens = Array.from(
          new Set(list.filter((o) => o.id !== item.id).map((o) => o.token))
        );
        if (otherTokens.length > 0) {
          matchesById.set(item.id, otherTokens);
        }
      }
    }
    return matchesById;
  }, [rows, formatDate]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOf7d = startOfToday - 6 * 24 * 60 * 60 * 1000;
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

    return rows.filter((r) => {
      if (dateFilter !== 'all') {
        const ms = toRecordMs(r);
        if (dateFilter === 'today' && ms < startOfToday) return false;
        if (dateFilter === '7d' && ms < startOf7d) return false;
        if (dateFilter === 'month' && ms < startOfMonth) return false;
      }
      if (!q) return true;
      return [
        r.referenceNo,
        r.insuredNumber,
        r.insuredFullName,
        r.mobileNumber,
        r.linkedSerialNumber,
        r.staffNote,
        r.formVariant === 'above_1000' ? 'above 1000' : 'below 1000',
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [rows, searchQuery, dateFilter]);



  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setNotice(null);
    try {
      const parsed = await parsePreApplicationJsonFile(file);
      onLoadIntoForm(parsed);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read JSON file.');
    }
  };

  const handleBackfillPublicStatus = async () => {
    setBackfilling(true);
    setError(null);
    setNotice(null);
    try {
      const res = await backfillAllPublicStatus();
      setNotice(
        `Public status sync complete: ${res.synced} synced (${res.updatedSanctioned} with exact sanctioned amount${
          res.missingSanctioned > 0 ? `, ${res.missingSanctioned} missing sanction amount` : ''
        }), ${res.skipped} skipped, ${res.failed} failed.`
      );
    } catch (err) {
      setError(formatFriendlyError(err, 'Unable to sync public status records.'));
    } finally {
      setBackfilling(false);
    }
  };

  const handleExportExcel = async () => {
    if (filteredRows.length === 0) {
      setError('No applications to export.');
      return;
    }
    const exportData = filteredRows.map((app, i) => {
      const returned = isReturnedPreApplication(app);
      const displayStatus =
        app.status === 'received'
          ? 'Received'
          : returned
            ? 'Returned'
            : app.status === 'rejected'
              ? 'Rejected'
              : 'Pending';
      return {
        'S.No': i + 1,
        'Reference No.': app.referenceNo || '',
        'Submitted Date': formatDate(app.submittedAt, app.applicationDate),
        Status: displayStatus,
        'IP Number': app.insuredNumber,
        'IP Name': app.insuredFullName,
        Mobile: app.mobileNumber || '',
        Relation: app.patientRelations || 'Self',
        'Claimed Amount': Number(app.claimedAmount || 0),
        'Form Type': app.formVariant === 'above_1000' ? 'Above ₹1,000' : 'Up to ₹1,000',
        'Rx Slips': app.prescriptionCount || '',
        'Cash Bills': app.cashBillCount || '',
        'Ledger Serial No.': app.linkedSerialNumber || '',
        'Staff Note': app.staffNote || '',
      };
    });
    const XLSX = await import('xlsx');
    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Online Applications');
    const stamp = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `ESIS_Online_Applications_${statusTab}_${stamp}.xlsx`);
  };

  const handleRejectOrReturn = async (app: PreApplicationRecord) => {
    const reason = actionReason.trim();
    if (!reason) {
      setError(
        actionMode === 'return'
          ? 'Please enter a short reason before returning.'
          : 'Please enter a short reason before rejecting.'
      );
      return;
    }
    setBusyId(app.id);
    setError(null);
    setNotice(null);
    try {
      if (actionMode === 'return') {
        const res = await markPreApplicationReturned(app.id, reason, actor, app);
        if (res.publicStatusSynced) {
          setNotice(
            `Returned ${app.insuredFullName} (${app.insuredNumber}) and updated public status.`
          );
        } else {
          setError(
            `Returned ${app.insuredFullName} (${app.insuredNumber}), but public status did not sync (${res.publicStatusError || 'unknown error'}). Click "Sync Status" to retry.`
          );
        }
      } else {
        const res = await markPreApplicationRejected(app.id, reason, actor, app);
        if (res.publicStatusSynced) {
          setNotice(
            `Marked ${app.insuredFullName} (${app.insuredNumber}) as rejected and updated public status.`
          );
        } else {
          setError(
            `Marked ${app.insuredFullName} (${app.insuredNumber}) as rejected, but public status did not sync (${res.publicStatusError || 'unknown error'}). Click "Sync Status" to retry.`
          );
        }
      }
      setActionId(null);
      setActionReason('');
      await loadRows();
      onCountChanged();
    } catch (err) {
      setError(
        formatFriendlyError(
          err,
          actionMode === 'return'
            ? 'Unable to return application.'
            : 'Unable to reject application.'
        )
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleReopen = async (app: PreApplicationRecord) => {
    if (!isAdmin) return;
    const ok = await confirmAction({
      tone: 'forward',
      title: 'Re-open Application?',
      message: `Move ${app.insuredFullName} (${app.insuredNumber}) back to Pending and reset public status to pending?`,
      confirmLabel: 'Re-open to Pending',
    });
    if (!ok) return;
    setBusyId(app.id);
    setError(null);
    setNotice(null);
    try {
      const res = await reopenPreApplication(app.id, actor, app);
      if (res.publicStatusSynced) {
        setNotice(`Re-opened ${app.insuredFullName} (${app.insuredNumber}) to Pending.`);
      } else {
        setError(
          `Re-opened ${app.insuredFullName} (${app.insuredNumber}) to Pending, but public status did not sync. Click "Sync Status" to retry.`
        );
      }
      await loadRows();
      onCountChanged();
    } catch (err) {
      setError(formatFriendlyError(err, 'Unable to re-open application.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (app: PreApplicationRecord) => {
    if (!isAdmin) return;
    const ok = await confirmAction({
      tone: 'danger',
      title: 'Delete Online Application?',
      message: `Permanently delete the pre-application for ${app.insuredFullName} (${app.insuredNumber})?`,
      confirmLabel: 'Delete',
    });
    if (!ok) return;
    setBusyId(app.id);
    setError(null);
    setNotice(null);
    try {
      await deletePreApplication(app.id);
      setNotice(`Deleted pre-application for ${app.insuredNumber}.`);
      await loadRows();
      onCountChanged();
    } catch (err) {
      setError(formatFriendlyError(err, 'Unable to delete application.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Online IP Applications Inbox"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
          <div className="flex items-center gap-2 min-w-0">
            <Inbox className="w-4 h-4 text-teal-700 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 truncate">
                {bi('Online Applications & JSON Import', 'ಆನ್‌ಲೈನ್ ಅರ್ಜಿಗಳು ಮತ್ತು JSON ಆಮದು')}
              </h2>
              <p className="text-[11px] text-slate-500">
                {bi(
                  'Click "Accept & Load to Bill Receive" to create a Serial No. and move the application to Received.',
                  'ಸೀರಿಯಲ್ ಸಂಖ್ಯೆ ರಚಿಸಲು ಮತ್ತು ಅರ್ಜಿಯನ್ನು ಸ್ವೀಕರಿಸಿದಕ್ಕೆ ಸರಿಸಲು "Accept & Load to Bill Receive" ಕ್ಲಿಕ್ ಮಾಡಿ.'
                )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => void handleImportJson(e)}
            />
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={filteredRows.length === 0}
              className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
              title="Export filtered online applications to Excel"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{bi('Export', 'ಎಕ್ಸ್‌ಪೋರ್ಟ್')}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleBackfillPublicStatus()}
              disabled={backfilling || loading}
              className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
              title="Sync all online applications and linked bills to the Public Bill Status Portal"
            >
              <UploadCloud className={`w-3.5 h-3.5 ${backfilling ? 'animate-pulse' : ''}`} />
              <span>{backfilling ? 'Syncing...' : bi('Sync Status', 'ಸ್ಥಿತಿ ಸಿಂಕ್')}</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileJson className="w-3.5 h-3.5" />
              <span>{bi('Import JSON', 'JSON ಆಮದು')}</span>
            </button>
            <button
              type="button"
              onClick={() => void loadRows()}
              disabled={loading}
              className="p-1.5 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50"
              aria-label="Refresh online applications"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-100"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="px-4 sm:px-5 py-2.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 overflow-x-auto">
            {(
              [
                { id: 'pending', label: bi('Pending', 'ಬಾಕಿ') },
                { id: 'received', label: bi('Received', 'ಸ್ವೀಕರಿಸಿದ') },
                { id: 'returned', label: bi('Returned', 'ಹಿಂತಿರುಗಿಸಿದ') },
                { id: 'rejected', label: bi('Rejected', 'ತಿರಸ್ಕರಿಸಿದ') },
                { id: 'all', label: bi('All', 'ಎಲ್ಲಾ') },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusTab(tab.id)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md whitespace-nowrap transition-colors ${
                  statusTab === tab.id
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value as DateFilter)}
              aria-label="Filter by date"
              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600"
            >
              <option value="all">All Dates</option>
              <option value="today">Today</option>
              <option value="7d">Last 7 Days</option>
              <option value="month">This Month</option>
            </select>
            <div className="relative flex-1 sm:flex-none sm:w-60">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search IP No., Name, Ref..."
                className="w-full pl-8 pr-3 py-1.5 text-base sm:text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600"
              />
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-3">
          {error && (
            <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
              {error}
            </div>
          )}
          {notice && (
            <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
              {notice}
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-xs text-slate-500">
              Loading submitted applications...
            </div>
          ) : filteredRows.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Inbox className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-medium text-slate-700">
                {searchQuery.trim() || dateFilter !== 'all'
                  ? 'No applications match your current filter.'
                  : `No ${statusTab === 'all' ? '' : statusTab} online applications yet.`}
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Submitted forms from your companion IP Application app appear here automatically, or click <strong>Import JSON</strong> above to load a downloaded application file.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredRows.map((app) => {
                const isActionOpen = actionId === app.id;
                const isReturnedNote = isReturnedPreApplication(app);
                const isBusy = busyId === app.id;
                const ipKey = normalizeIpKey(app.insuredNumber);
                const hasBankOnFile = Boolean(bankMap && ipKey && bankMap[ipKey]);
                const dupSerial =
                  app.status === 'pending' && ipKey
                    ? ledgerDuplicateIndex.get(
                        `${ipKey}|${Math.round(Number(app.claimedAmount || 0))}`
                      )
                    : undefined;
                const queueDupTokens = queueDuplicateMap.get(app.id) || [];
                const checklistSummary = summarizeChecklist(app.checklistJson);

                return (
                  <div
                    key={app.id}
                    className="border border-slate-200 rounded-lg p-3.5 bg-white hover:border-slate-300 transition-colors space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-bold text-slate-900">
                            {app.insuredFullName}
                          </span>
                          <span className="font-mono text-xs font-semibold text-teal-800 bg-teal-50 px-1.5 py-0.5 rounded border border-teal-200">
                            IP: {app.insuredNumber}
                          </span>
                          <span
                            className={`text-[11px] font-semibold px-1.5 py-0.5 rounded border ${
                              app.formVariant === 'above_1000'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-slate-100 text-slate-700 border-slate-200'
                            }`}
                          >
                            {app.formVariant === 'above_1000'
                              ? 'Above ₹1,000 (23-item Form)'
                              : 'Up to ₹1,000'}
                          </span>
                          {bankMap && (
                            <span
                              className={`inline-flex items-center gap-1 text-[11px] font-medium px-1.5 py-0.5 rounded border ${
                                hasBankOnFile
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-slate-50 text-slate-500 border-slate-200'
                              }`}
                            >
                              <Landmark className="w-3 h-3" />
                              {hasBankOnFile ? 'Bank Saved' : 'No Bank'}
                            </span>
                          )}
                          {queueDupTokens.length > 0 && (
                            <span
                              title="Same IP Number, Claimed Amount, and Application Date found in Online Queue. Inspect physical original bills before accepting or rejecting."
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-900 bg-yellow-100 px-1.5 py-0.5 rounded border border-yellow-400"
                            >
                              <AlertTriangle className="w-3 h-3 text-amber-700 shrink-0" />
                              <span>
                                Possible Duplicate ({queueDupTokens.join(', ')})
                              </span>
                            </span>
                          )}
                          {dupSerial && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-300">
                              <AlertTriangle className="w-3 h-3" />
                              Matches Ledger ({dupSerial})
                            </span>
                          )}
                          {app.status === 'received' && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                              <CheckCircle2 className="w-3 h-3" />
                              Received {app.linkedSerialNumber ? `(${app.linkedSerialNumber})` : ''}
                            </span>
                          )}
                          {app.status === 'rejected' && (
                            <span
                              className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                                isReturnedNote ? 'text-amber-700' : 'text-red-700'
                              }`}
                            >
                              {isReturnedNote ? (
                                <>
                                  <RotateCcw className="w-3 h-3" />
                                  Returned
                                </>
                              ) : (
                                <>
                                  <XCircle className="w-3 h-3" />
                                  Rejected
                                </>
                              )}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                          <span>
                            Amount:{' '}
                            <strong className="font-mono text-slate-900">
                              ₹{Number(app.claimedAmount || 0).toFixed(2)}
                            </strong>
                          </span>
                          <span>Relation: {app.patientRelations || 'Self'}</span>
                          {app.mobileNumber && <span>Mobile: {app.mobileNumber}</span>}
                          <span>Date: {formatDate(app.submittedAt, app.applicationDate)}</span>
                          {app.referenceNo && (
                            <span className="font-mono text-slate-500">
                              Ref: {app.referenceNo}
                            </span>
                          )}
                        </div>
                        {(app.address ||
                          app.prescriptionCount ||
                          app.cashBillCount ||
                          app.familyDetails ||
                          app.referredDetails ||
                          app.moRemarks ||
                          checklistSummary) && (
                          <div className="mt-1 text-[11px] text-slate-500 flex flex-wrap gap-x-3 gap-y-0.5">
                            {checklistSummary && (
                              <span className="font-semibold text-teal-800">
                                Checklist: {checklistSummary}
                              </span>
                            )}
                            {app.prescriptionCount && <span>Rx Slips: {app.prescriptionCount}</span>}
                            {app.cashBillCount && <span>Cash Bills: {app.cashBillCount}</span>}
                            {app.familyDetails && <span>Family: {app.familyDetails}</span>}
                            {app.referredDetails && <span>Referral: {app.referredDetails}</span>}
                            {app.address && <span>Address: {app.address}</span>}
                            {app.moRemarks && <span>MO Remarks: {app.moRemarks}</span>}
                          </div>
                        )}
                        {app.staffNote && (
                          <div className="mt-1 text-[11px] font-medium text-slate-600">
                            Note: {app.staffNote}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {app.status === 'pending' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              onLoadIntoForm(app);
                              onClose();
                            }}
                            className="px-2.5 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 inline-flex items-center gap-1 disabled:opacity-50 whitespace-nowrap"
                          >
                            <ArrowRightCircle className="w-3.5 h-3.5" />
                            <span>Accept &amp; Load to Bill Receive</span>
                          </button>
                        )}
                        {app.status === 'received' && app.linkedClaimId && onOpenClaim && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => onOpenClaim(app.linkedClaimId)}
                            className="px-2.5 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 inline-flex items-center gap-1 disabled:opacity-50 whitespace-nowrap"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>Open Bill</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onPrintForm(app)}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1 disabled:opacity-50 whitespace-nowrap"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Print Form</span>
                        </button>
                        {app.status === 'pending' && (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                if (isActionOpen && actionMode === 'return') {
                                  setActionId(null);
                                } else {
                                  setActionId(app.id);
                                  setActionMode('return');
                                  setActionReason('');
                                }
                              }}
                              className="px-2.5 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 inline-flex items-center gap-1 disabled:opacity-50 whitespace-nowrap"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Return</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                if (isActionOpen && actionMode === 'reject') {
                                  setActionId(null);
                                } else {
                                  setActionId(app.id);
                                  setActionMode('reject');
                                  setActionReason('');
                                }
                              }}
                              className="px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50 whitespace-nowrap"
                            >
                              Reject
                            </button>
                          </>
                        )}
                        {app.status === 'rejected' && isAdmin && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleReopen(app)}
                            className="px-2.5 py-1.5 text-xs font-medium text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 inline-flex items-center gap-1 disabled:opacity-50 whitespace-nowrap"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Re-open</span>
                          </button>
                        )}
                        {isAdmin && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDelete(app)}
                            aria-label={`Delete application ${app.insuredNumber}`}
                            className="p-1.5 text-red-600 bg-white border border-red-200 rounded-lg hover:bg-red-50 disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {app.status === 'pending' && (
                      <RequiredXeroxDocsCard
                        claimedAmount={Number(app.claimedAmount || 0)}
                        formVariantHint={app.formVariant}
                        relations={app.patientRelations || 'Self'}
                        familyDetailsHint={app.familyDetails}
                        checkedMap={xeroxCheckedByApp[app.id] || {}}
                        onCheckedMapChange={(next) =>
                          setXeroxCheckedByApp((prev) => ({
                            ...prev,
                            [app.id]: next,
                          }))
                        }
                        childAgeInput={xeroxAgeByApp[app.id]}
                        onChildAgeInputChange={(next) =>
                          setXeroxAgeByApp((prev) => ({
                            ...prev,
                            [app.id]: next,
                          }))
                        }
                        collapsible
                        defaultExpanded={false}
                        compact
                      />
                    )}

                    {isActionOpen && (
                      <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={actionReason}
                          onChange={(e) => setActionReason(e.target.value)}
                          placeholder={
                            actionMode === 'return'
                              ? 'Short non-sensitive reason for returning (no phone/address/medical info)'
                              : 'Short non-sensitive reason for rejecting (e.g., Missing e-Pehchan card)'
                          }
                          className="flex-1 min-w-[200px] px-2.5 py-1.5 text-base sm:text-xs border border-slate-200 rounded-lg"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleRejectOrReturn(app)}
                          className={`px-3 py-1.5 text-xs font-semibold text-white rounded-lg disabled:opacity-50 ${
                            actionMode === 'return'
                              ? 'bg-amber-600 hover:bg-amber-700'
                              : 'bg-red-600 hover:bg-red-700'
                          }`}
                        >
                          {actionMode === 'return' ? 'Confirm Return' : 'Confirm Reject'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setActionId(null)}
                          className="px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}

              {hasMore && (
                <div className="pt-2 flex justify-center">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => void handleLoadMore()}
                    className="px-4 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50"
                  >
                    {loadingMore ? 'Loading more...' : 'Load More Applications'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
