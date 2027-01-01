import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  Download,
  History,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { db, formatFriendlyError } from '../lib/firebase';
import { ReimbursementClaim } from '../types/claims';

interface AuditRow {
  id: string;
  claimId: string;
  serialNumber: string;
  insuredNumber: string;
  insuredFullName: string;
  action: string;
  actorUsername: string;
  actorName: string;
  summary: string;
  createdAtMs: number;
  createdAtText: string;
}

const ACTION_LABELS: Record<string, { label: string; color: string }> = {
  bill_received: { label: 'Bill Received', color: 'bg-teal-50 text-teal-800 border-teal-200' },
  bill_updated: { label: 'Bill Updated', color: 'bg-slate-100 text-slate-700 border-slate-200' },
  bank_updated: { label: 'Bank Updated', color: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  sent_to_casework: { label: 'Sent to Casework', color: 'bg-sky-50 text-sky-800 border-sky-200' },
  sent_to_verify: { label: 'Sent to Verify', color: 'bg-sky-50 text-sky-800 border-sky-200' },
  sent_to_dc_bill: { label: 'Sent to DC Bill', color: 'bg-blue-50 text-blue-800 border-blue-200' },
  sent_to_statement: { label: 'Sent to Scrutiny Statement', color: 'bg-blue-50 text-blue-800 border-blue-200' },
  forwarded_to_payment: { label: 'Sent to Payment', color: 'bg-violet-50 text-violet-800 border-violet-200' },
  statement_saved: { label: 'Statement Saved', color: 'bg-slate-100 text-slate-700 border-slate-200' },
  statement_certified: { label: 'Statement Certified', color: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  claim_settled: { label: 'Claim Settled', color: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  claim_rejected: { label: 'Claim Rejected', color: 'bg-rose-50 text-rose-800 border-rose-200' },
  claim_reopened: { label: 'Claim Reopened', color: 'bg-amber-50 text-amber-800 border-amber-200' },
  bill_objected: { label: 'Bill Objected', color: 'bg-amber-50 text-amber-800 border-amber-200' },
};

const PAGE_SIZE = 25;

function toTimestampMs(raw: unknown): number {
  if (!raw) return 0;
  if (typeof raw === 'object' && raw !== null) {
    const obj = raw as { toDate?: () => Date; seconds?: number };
    if (typeof obj.toDate === 'function') {
      try {
        const ms = obj.toDate().getTime();
        return Number.isFinite(ms) ? ms : 0;
      } catch {
        // Fall through to seconds check
      }
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds)) {
      return obj.seconds * 1000;
    }
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const d = Date.parse(raw);
    return Number.isNaN(d) ? 0 : d;
  }
  return 0;
}

function formatDateTime(ms: number): string {
  if (!ms) return '—';
  return new Date(ms).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function csvCell(val: unknown): string {
  const s = String(val ?? '').replace(/\r?\n/g, ' ');
  return `"${s.replace(/"/g, '""')}"`;
}

interface AdminAuditLogPanelProps {
  onOpenClaim?: (claimId: string) => void;
}

export const AdminAuditLogPanel: React.FC<AdminAuditLogPanelProps> = ({
  onOpenClaim,
}) => {
  const [recentClaims, setRecentClaims] = useState<ReimbursementClaim[]>([]);
  const [loadedCount, setLoadedCount] = useState(0);
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState<string>('all');

  const loadClaimsAndLogs = useCallback(
    async (nextLimit: number) => {
      setLoading(true);
      setError(null);
      try {
        const claimsSnap = await getDocs(
          query(
            collection(db, 'claims'),
            orderBy('updatedAt', 'desc'),
            limit(nextLimit)
          )
        );
        const claimList: ReimbursementClaim[] = claimsSnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ReimbursementClaim, 'id'>),
        }));
        setRecentClaims(claimList);
        setLoadedCount(claimList.length);

        const allRows: AuditRow[] = [];
        const chunkSize = 10;
        for (let i = 0; i < claimList.length; i += chunkSize) {
          const slice = claimList.slice(i, i + chunkSize);
          const batchResults = await Promise.all(
            slice.map(async (claim) => {
              const logSnap = await getDocs(
                query(
                  collection(db, 'claims', claim.id, 'auditLogs'),
                  orderBy('createdAt', 'desc'),
                  limit(15)
                )
              );
              return logSnap.docs.map((docSnap) => {
                const data = docSnap.data() as Record<string, unknown>;
                const ms = toTimestampMs(data.createdAt);
                return {
                  id: `${claim.id}_${docSnap.id}`,
                  claimId: claim.id,
                  serialNumber: String(claim.serialNumber || ''),
                  insuredNumber: String(claim.insuredNumber || ''),
                  insuredFullName: String(claim.insuredFullName || ''),
                  action: String(data.action || ''),
                  actorUsername: String(data.actorUsername || ''),
                  actorName: String(data.actorName || ''),
                  summary: String(data.summary || ''),
                  createdAtMs: ms,
                  createdAtText: formatDateTime(ms),
                };
              });
            })
          );
          for (const entryList of batchResults) {
            allRows.push(...entryList);
          }
        }

        allRows.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setRows(allRows);
      } catch (err) {
        setError(formatFriendlyError(err, 'Unable to load office audit log.'));
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadClaimsAndLogs(PAGE_SIZE);
  }, [loadClaimsAndLogs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (actionFilter !== 'all' && r.action !== actionFilter) return false;
      if (!q) return true;
      return (
        r.serialNumber.toLowerCase().includes(q) ||
        r.insuredNumber.toLowerCase().includes(q) ||
        r.insuredFullName.toLowerCase().includes(q) ||
        r.actorUsername.toLowerCase().includes(q) ||
        r.actorName.toLowerCase().includes(q) ||
        r.summary.toLowerCase().includes(q)
      );
    });
  }, [rows, search, actionFilter]);

  const handleExportCsv = () => {
    if (filtered.length === 0) return;
    const headers = [
      'Date & Time',
      'Action',
      'S.No',
      'IP Number',
      'IP Name',
      'Staff Name',
      'Staff ID',
      'Summary',
    ];
    const lines = [
      headers.map(csvCell).join(','),
      ...filtered.map((r) =>
        [
          r.createdAtText,
          ACTION_LABELS[r.action]?.label || r.action,
          r.serialNumber,
          r.insuredNumber,
          r.insuredFullName,
          r.actorName,
          r.actorUsername,
          r.summary,
        ]
          .map(csvCell)
          .join(',')
      ),
    ];
    const blob = new Blob([`\uFEFF${lines.join('\n')}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ESI_Audit_Log_${new Date().toISOString().slice(0, 10)}.csv`;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-4 sm:px-6 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <History className="w-4 h-4 text-teal-700 mt-0.5 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900">
              Office-Wide Audit Log
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span>
                Append-only history — entries cannot be edited or deleted. Showing activity across the latest{' '}
                <strong className="font-mono">{loadedCount}</strong> claim(s).
              </span>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={handleExportCsv}
            className="px-2.5 py-1.5 text-xs font-medium text-teal-900 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadClaimsAndLogs(Math.max(PAGE_SIZE, recentClaims.length))}
            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Loading...' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      <div className="p-3.5 sm:p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search S.No, IP No., staff name/ID, or action note..."
              className="w-full h-10 sm:h-9 pl-8 pr-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
            />
          </div>
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="h-10 sm:h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
          >
            <option value="all">All Actions ({rows.length})</option>
            {Object.entries(ACTION_LABELS).map(([key, meta]) => (
              <option key={key} value={key}>
                {meta.label}
              </option>
            ))}
          </select>
        </div>

        {error && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
            {error}
          </div>
        )}

        {loading && rows.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500">
            Loading recent office activity...
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500">
            No matching audit entries found.
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse min-w-[680px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600 uppercase tracking-wide">
                <tr>
                  <th className="px-3 py-2.5 whitespace-nowrap">Date & Time</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Action</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">S.No / IP</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Staff</th>
                  <th className="px-3 py-2.5">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.slice(0, 200).map((r) => {
                  const meta = ACTION_LABELS[r.action] || {
                    label: r.action,
                    color: 'bg-slate-100 text-slate-700 border-slate-200',
                  };
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2 whitespace-nowrap font-mono text-[11px] text-slate-600">
                        {r.createdAtText}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 text-[10.5px] font-semibold border rounded ${meta.color}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {onOpenClaim ? (
                          <button
                            type="button"
                            onClick={() => onOpenClaim(r.claimId)}
                            className="font-mono font-semibold text-teal-700 hover:underline text-left"
                          >
                            {r.serialNumber}
                          </button>
                        ) : (
                          <span className="font-mono font-semibold text-slate-900">
                            {r.serialNumber}
                          </span>
                        )}
                        <div className="text-[10.5px] text-slate-500 font-mono">
                          {r.insuredNumber}
                        </div>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <div className="font-medium text-slate-900">
                          {r.actorName || r.actorUsername}
                        </div>
                        <div className="text-[10.5px] text-slate-500 font-mono">
                          @{r.actorUsername}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-slate-700 max-w-xs break-words">
                        {r.summary}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            Showing {Math.min(filtered.length, 200)} of {filtered.length} matching log entries
          </span>
          {recentClaims.length >= PAGE_SIZE && (
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadClaimsAndLogs(recentClaims.length + PAGE_SIZE)}
              className="px-3 py-1.5 font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 disabled:opacity-50"
            >
              {loading ? 'Loading...' : `Load ${PAGE_SIZE} Older Claims`}
            </button>
          )}
        </div>
      </div>
    </section>
  );
};
