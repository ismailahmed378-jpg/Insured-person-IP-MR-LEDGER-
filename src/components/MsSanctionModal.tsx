import React, { useEffect, useState } from 'react';
import { useNudi } from '../contexts/NudiContext';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  X,
} from 'lucide-react';
import {
  formatRs,
  ReimbursementClaim,
  StaffPublic,
} from '../types/claims';
import {
  raiseBillObjections,
  updateClaimMsSanction,
} from '../services/claimsService';
import {
  computeHospitalDays,
  formatMsObjectionReason,
  mergeMsSanctionIntoGrievanceJson,
  MsSanctionData,
  MsSanctionStatus,
  parseMsSanction,
} from '../utils/msSanction';

interface MsSanctionModalProps {
  claim: ReimbursementClaim;
  actor: StaffPublic;
  onSaved: (updatedJson: string, ms: MsSanctionData, objected: boolean) => void;
  onClose: () => void;
}

export const MsSanctionModal: React.FC<MsSanctionModalProps> = ({
  claim,
  actor,
  onSaved,
  onClose,
}) => {
  const { bi } = useNudi();
  const existing = parseMsSanction(claim);
  const [sentDateIso, setSentDateIso] = useState(
    existing?.sentDateIso || new Date().toISOString().slice(0, 10)
  );
  const [dispatchRef, setDispatchRef] = useState(existing?.dispatchRef || '');
  const [status, setStatus] = useState<MsSanctionStatus>(
    existing?.status || 'pending'
  );
  const [returnDateIso, setReturnDateIso] = useState(
    existing?.returnDateIso || ''
  );
  const [approvedAmountStr, setApprovedAmountStr] = useState(
    existing?.approvedAmount && existing.approvedAmount > 0
      ? String(existing.approvedAmount)
      : claim.approvedAmount > 0
        ? String(claim.approvedAmount)
        : String(claim.claimedAmount || '')
  );
  const [remarks, setRemarks] = useState(existing?.remarks || '');
  const [moveToObjections, setMoveToObjections] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, saving]);

  const daysAtHospital = computeHospitalDays(
    sentDateIso,
    status === 'pending' ? '' : returnDateIso
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!sentDateIso) {
      setError('Please enter the date sent to MS, ESI Hospital, Mysore.');
      return;
    }

    let approvedAmount = 0;
    if (status === 'approved') {
      if (!returnDateIso) {
        setError('Please enter the Return / Approved Date from MS.');
        return;
      }
      if (returnDateIso < sentDateIso) {
        setError('Return / Approved Date cannot be earlier than Sent Date.');
        return;
      }
      approvedAmount = Number(approvedAmountStr.replace(/,/g, ''));
      if (!Number.isFinite(approvedAmount) || approvedAmount <= 0) {
        setError('Please enter a valid MS Approved Amount (> ₹0).');
        return;
      }
    } else if (status === 'objection') {
      if (!returnDateIso) {
        setError('Please enter the Objection Date from MS, ESI Hospital, Mysore.');
        return;
      }
      if (returnDateIso < sentDateIso) {
        setError('Objection Date cannot be earlier than Sent Date.');
        return;
      }
      if (remarks.trim().length < 3) {
        setError('Please enter the MS objection reason / remarks.');
        return;
      }
    }

    const msData: MsSanctionData = {
      sentDateIso,
      dispatchRef: dispatchRef.trim(),
      status,
      returnDateIso: status === 'pending' ? '' : returnDateIso,
      approvedAmount: status === 'approved' ? approvedAmount : 0,
      remarks: remarks.trim(),
      updatedAtIso: new Date().toISOString().slice(0, 40),
      updatedByUsername: actor.username,
    };

    const mergedJson = mergeMsSanctionIntoGrievanceJson(
      claim.grievanceFormJson,
      msData
    );

    const summaryText =
      status === 'approved'
        ? `MS Sanction Approved: Rs. ${formatRs(approvedAmount)} (Sent ${sentDateIso}, Approved ${returnDateIso})`
        : status === 'objection'
          ? `MS Sanction Objection on ${returnDateIso}: ${remarks.trim().slice(0, 120)}`
          : `Sent to MS, ESI Hospital Mysore on ${sentDateIso}${dispatchRef.trim() ? ` (Ref ${dispatchRef.trim()})` : ''}`;

    setSaving(true);
    try {
      await updateClaimMsSanction({
        claim,
        grievanceFormJson: mergedJson,
        summary: summaryText,
        actor,
      });

      let objected = false;
      if (status === 'objection' && moveToObjections) {
        await raiseBillObjections({
          claims: [{ ...claim, grievanceFormJson: mergedJson }],
          reason: formatMsObjectionReason(claim, msData),
          actor,
        });
        objected = true;
      }

      onSaved(mergedJson, msData, objected);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to save MS Sanction status.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="no-print fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="w-full max-w-lg max-h-[90dvh] flex flex-col my-auto bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden">
        <div className="shrink-0 px-5 py-3.5 bg-amber-50 border-b border-amber-200 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="p-2 rounded-lg bg-amber-100 text-amber-800 shrink-0">
              <Building2 className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                {bi('MS Sanction Tracking (> Rs. 10,000)', 'MS ಮಂಜೂರಾತಿ ಟ್ರ್ಯಾಕಿಂಗ್ (> ರೂ. 10,000)')}
              </h2>
              <p className="text-[11px] text-amber-900/80 mt-0.5">
                {bi(
                  'Medical Superintendent, ESI Hospital, Mysore — Approval & Objection Date log',
                  'ವೈದ್ಯಕೀಯ ಅಧೀಕ್ಷಕರು, ESI ಆಸ್ಪತ್ರೆ, ಮೈಸೂರು — ಅನುಮೋದನೆ ಮತ್ತು ಆಕ್ಷೇಪಣೆ ದಿನಾಂಕ'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close modal (Esc)"
            className="p-1 text-slate-500 hover:text-slate-800 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex flex-col flex-1 min-h-0 text-xs">
          <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-mono font-bold text-slate-900">
                {claim.serialNumber} · IP {claim.insuredNumber}
              </div>
              <div className="text-[11px] text-slate-600">
                {claim.insuredFullName} · {claim.billType || 'Medicine'}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] text-slate-500 uppercase font-semibold">
                {bi('Claimed Amount', 'ಕ್ಲೈಮ್ ಮೊತ್ತ')}
              </div>
              <div className="font-mono text-sm font-bold text-amber-900">
                Rs. {formatRs(claim.claimedAmount)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Sent to MS Approval Date *
              </label>
              <input
                type="date"
                required
                value={sentDateIso}
                onChange={(e) => setSentDateIso(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/20 focus:border-amber-700"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Dispatch / Letter Ref. (Optional)
              </label>
              <input
                type="text"
                value={dispatchRef}
                onChange={(e) => setDispatchRef(e.target.value)}
                placeholder="e.g. ESID/MYS/2026/104"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/20 focus:border-amber-700"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1.5">
              MS Decision Status *
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setStatus('pending')}
                className={`py-2 px-2 rounded-lg border font-semibold flex items-center justify-center gap-1 ${
                  status === 'pending'
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-amber-50'
                }`}
              >
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>Pending</span>
              </button>
              <button
                type="button"
                onClick={() => setStatus('approved')}
                className={`py-2 px-2 rounded-lg border font-semibold flex items-center justify-center gap-1 ${
                  status === 'approved'
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-emerald-50'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Approved</span>
              </button>
              <button
                type="button"
                onClick={() => setStatus('objection')}
                className={`py-2 px-2 rounded-lg border font-semibold flex items-center justify-center gap-1 ${
                  status === 'objection'
                    ? 'bg-rose-700 text-white border-rose-700'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-rose-50'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>Objection</span>
              </button>
            </div>
          </div>

          {status === 'approved' && (
            <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-lg grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-emerald-950 mb-1">
                  Return / Approved Date *
                </label>
                <input
                  type="date"
                  required
                  value={returnDateIso}
                  onChange={(e) => setReturnDateIso(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-emerald-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>
              <div>
                <label className="block font-semibold text-emerald-950 mb-1">
                  MS Approved Amount (₹) *
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  step="0.01"
                  value={approvedAmountStr}
                  onChange={(e) => setApprovedAmountStr(e.target.value)}
                  className="w-full px-3 py-2 font-mono font-bold bg-white border border-emerald-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>
            </div>
          )}

          {status === 'objection' && (
            <div className="p-3 bg-rose-50/70 border border-rose-200 rounded-lg space-y-2.5">
              <div>
                <label className="block font-semibold text-rose-950 mb-1">
                  MS Objection Date *
                </label>
                <input
                  type="date"
                  required
                  value={returnDateIso}
                  onChange={(e) => setReturnDateIso(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-rose-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-600/20"
                />
              </div>
              <label className="flex items-start gap-2 text-[11px] font-semibold text-rose-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={moveToObjections}
                  onChange={(e) => setMoveToObjections(e.target.checked)}
                  className="accent-rose-700 w-3.5 h-3.5 mt-0.5"
                />
                <span>
                  Also return bill to <strong>BILL RECEIVE → Objection Bills</strong> &amp; log in <strong>MIS REPORT</strong>
                </span>
              </label>
            </div>
          )}

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              {status === 'objection'
                ? 'MS Objection Reason / Remarks *'
                : 'Sanction Note / Remarks (Optional)'}
            </label>
            <textarea
              rows={2}
              required={status === 'objection'}
              maxLength={400}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder={
                status === 'objection'
                  ? 'Enter objection raised by MS, ESI Hospital, Mysore...'
                  : 'Order no., remarks, or note...'
              }
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/20"
            />
          </div>

          {daysAtHospital !== null && (
            <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
              Duration at ESI Hospital, Mysore:{' '}
              <strong className="font-mono text-slate-900">
                {daysAtHospital} day(s)
              </strong>
              {status === 'pending' ? ' (still pending approval)' : ''}
            </div>
          )}

          {error && (
            <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 font-medium">
              {error}
            </div>
          )}
          </div>

          <div className="shrink-0 px-4 sm:px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
            <span className="hidden sm:inline text-[11px] text-slate-500">
              Press <kbd className="px-1.5 py-0.5 font-mono text-[10px] bg-white border border-slate-300 rounded">Esc</kbd> to cancel
            </span>
            <div className="flex items-center justify-end gap-2 ml-auto">
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="px-3.5 py-2 font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 font-semibold text-white bg-amber-700 rounded-lg hover:bg-amber-800 disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save MS Sanction Status'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
