import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRightCircle,
  CheckCircle2,
  FileJson,
  Inbox,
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
  fetchPreApplications,
  markPreApplicationRejected,
  markPreApplicationReturned,
  parsePreApplicationJsonFile,
} from '../services/preApplicationsService';
import {
  backfillAllPublicStatus,
  syncPublicStatusOnView,
} from '../services/publicStatusService';
import { hasAdminAccess, StaffPublic } from '../types/claims';
import {
  PreApplicationRecord,
  PreApplicationStatus,
} from '../types/preApplications';

interface OnlineApplicationsModalProps {
  actor: StaffPublic;
  onClose: () => void;
  onLoadIntoForm: (app: PreApplicationRecord) => void;
  onPrintForm: (app: PreApplicationRecord) => void;
  onCountChanged: () => void;
}

export const OnlineApplicationsModal: React.FC<OnlineApplicationsModalProps> = ({
  actor,
  onClose,
  onLoadIntoForm,
  onPrintForm,
  onCountChanged,
}) => {
  const { bi } = useNudi();
  const confirmAction = useConfirm();
  const isAdmin = hasAdminAccess(actor);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [statusTab, setStatusTab] = useState<PreApplicationStatus | 'all'>('pending');
  const [rows, setRows] = useState<PreApplicationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [backfilling, setBackfilling] = useState(false);
  const [actionId, setActionId] = useState<string | null>(null);
  const [actionMode, setActionMode] = useState<'reject' | 'return'>('reject');
  const [actionReason, setActionReason] = useState('');
  const syncedOnViewRef = useRef<Set<string>>(new Set());
  const syncRunIdRef = useRef(0);

  const loadRows = useCallback(async () => {
    setLoading(true);
    setError(null);
    const runId = ++syncRunIdRef.current;
    try {
      const list = await fetchPreApplications(statusTab);
      if (syncRunIdRef.current !== runId) return;
      setRows(list);
      // Ensure viewed preApplications have a privacy-safe publicStatus/{referenceNo} record,
      // running sequentially so we never burst dozens of concurrent Firestore watch targets.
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
    } catch (err) {
      if (syncRunIdRef.current !== runId) return;
      setError(formatFriendlyError(err, 'Unable to load online applications.'));
    } finally {
      if (syncRunIdRef.current === runId) {
        setLoading(false);
      }
    }
  }, [statusTab]);

  useEffect(() => {
    void loadRows();
    return () => {
      syncRunIdRef.current += 1;
    };
  }, [loadRows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      [
        r.referenceNo,
        r.insuredNumber,
        r.insuredFullName,
        r.mobileNumber,
        r.linkedSerialNumber,
        r.formVariant === 'above_1000' ? 'above 1000' : 'below 1000',
      ]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [rows, searchQuery]);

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
        `Public status backfill complete: ${res.synced} synced, ${res.skipped} skipped, ${res.failed} failed.`
      );
    } catch (err) {
      setError(formatFriendlyError(err, 'Unable to backfill public status records.'));
    } finally {
      setBackfilling(false);
    }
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
        await markPreApplicationReturned(app.id, reason, actor, app);
        setNotice(
          `Returned ${app.insuredFullName} (${app.insuredNumber}) and updated public status.`
        );
      } else {
        await markPreApplicationRejected(app.id, reason, actor, app);
        setNotice(
          `Marked ${app.insuredFullName} (${app.insuredNumber}) as rejected.`
        );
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

  const formatDate = (ts: PreApplicationRecord['submittedAt'], fallback: string) => {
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
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Online IP Applications Inbox"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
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
                  'Review submitted IP applications or import a downloaded JSON file directly into BILL RECEIVE.',
                  'ಸಲ್ಲಿಸಿದ IP ಅರ್ಜಿಗಳನ್ನು ಪರಿಶೀಲಿಸಿ ಅಥವಾ JSON ಫೈಲ್ ಅನ್ನು ನೇರವಾಗಿ BILL RECEIVE ಗೆ ಲೋಡ್ ಮಾಡಿ.'
                )}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => void handleImportJson(e)}
            />
            <button
              type="button"
              onClick={() => void handleBackfillPublicStatus()}
              disabled={backfilling || loading}
              className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
              title="Backfill privacy-safe publicStatus records for all existing online applications and linked claims"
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
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search IP No., Name, Ref, Mobile..."
              className="w-full pl-8 pr-3 py-1.5 text-base sm:text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600"
            />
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
                {searchQuery.trim()
                  ? 'No applications match your search.'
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
                const isReturnedNote = String(app.staffNote || '')
                  .toLowerCase()
                  .startsWith('returned:');
                const isBusy = busyId === app.id;
                return (
                  <div
                    key={app.id}
                    className="border border-slate-200 rounded-lg p-3.5 bg-white hover:border-slate-300 transition-colors space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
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
                              ? 'Above ₹1,000 (23-item)'
                              : 'Up to ₹1,000'}
                          </span>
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
                        {(app.address || app.prescriptionCount || app.cashBillCount || app.moRemarks) && (
                          <div className="mt-1 text-[11px] text-slate-500 flex flex-wrap gap-x-3 gap-y-0.5">
                            {app.prescriptionCount && <span>Rx Slips: {app.prescriptionCount}</span>}
                            {app.cashBillCount && <span>Cash Bills: {app.cashBillCount}</span>}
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
                            <span>Load to Bill Receive</span>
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
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
