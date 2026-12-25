import React, { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { useNudi } from '../contexts/NudiContext';
import {
  formatRs,
  ReimbursementClaim,
  VALIDATION_LIMITS,
} from '../types/claims';

interface BillObjectionModalProps {
  claims: ReimbursementClaim[];
  submitting: boolean;
  error?: string | null;
  initialReason?: string;
  autoFilledHint?: string;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}

const QUICK_OBJECTION_REASONS = [
  'Prescription copy missing or unclear',
  'Original pharmacy receipt / bill missing',
  'Bill amount mismatch with receipt',
  'Bank passbook / IFSC details mismatch',
  'Patient / IP details mismatch',
  'Claim submitted beyond allowed time limit',
  'Duplicate bill submitted',
  'Doctor signature / seal missing on prescription',
];

export const BillObjectionModal: React.FC<BillObjectionModalProps> = ({
  claims,
  submitting,
  error,
  initialReason = '',
  autoFilledHint,
  onConfirm,
  onClose,
}) => {
  const { bi } = useNudi();
  const [reason, setReason] = useState(initialReason);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    setReason(initialReason);
  }, [initialReason]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, submitting]);

  const totalAmount = claims.reduce(
    (sum, c) => sum + (Number(c.claimedAmount) || 0),
    0
  );
  const aboveCount = claims.filter(
    (c) => (Number(c.claimedAmount) || 0) > 10000 || (Number(c.approvedAmount) || 0) > 10000
  ).length;
  const belowCount = claims.length - aboveCount;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = reason.trim();
    if (trimmed.length < 2) {
      setLocalError('Please enter an objection reason (minimum 2 characters).');
      return;
    }
    setLocalError(null);
    onConfirm(trimmed.slice(0, VALIDATION_LIMITS.OBJECTION_REASON_MAX));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bill-objection-modal-title"
      className="no-print fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto my-auto bg-white border border-slate-200 rounded-2xl shadow-2xl">
        <div className="px-5 py-4 bg-rose-50 border-b border-rose-200 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="p-2 rounded-lg bg-rose-100 text-rose-700 shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="bill-objection-modal-title"
                className="text-sm sm:text-base font-bold text-slate-900"
              >
                {bi('Raise Bill Objection', 'ಬಿಲ್ ಆಕ್ಷೇಪಣೆ ದಾಖಲಿಸಿ')}
              </h2>
              <p className="mt-0.5 text-[11px] sm:text-xs text-rose-900/80">
                {bi(
                  'Selected bill(s) will return to BILL RECEIVE → Objection Bills and record the objection in MIS REPORT.',
                  'ಆಯ್ಕೆ ಮಾಡಿದ ಬಿಲ್‌ಗಳು ಬಿಲ್ ಸ್ವೀಕಾರ → ಆಕ್ಷೇಪಣೆಯ ಬಿಲ್‌ಗಳಿಗೆ ಹಿಂತಿರುಗಿ MIS ವರದಿಯಲ್ಲಿ ದಾಖಲಾಗುತ್ತವೆ.'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close objection dialog"
            className="p-1 text-slate-500 hover:text-slate-800 rounded disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="rounded-lg bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-800">
                {claims.length === 1
                  ? `S.No ${claims[0].serialNumber} — ${claims[0].insuredFullName}`
                  : `${claims.length} Bills Selected`}
              </span>
              <span className="font-mono font-semibold text-slate-900">
                Rs. {formatRs(totalAmount)}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-600">
              {claims.length === 1 && (
                <span className="font-mono">IP: {claims[0].insuredNumber}</span>
              )}
              {belowCount > 0 && (
                <span className="text-teal-800 font-medium">
                  ≤ Rs. 10,000: {belowCount}
                </span>
              )}
              {aboveCount > 0 && (
                <span className="text-amber-800 font-medium">
                  &gt; Rs. 10,000: {aboveCount}
                </span>
              )}
            </div>
          </div>

          <div>
            <p className="text-[11px] font-medium text-slate-600 mb-1.5">
              Quick Objection Reasons
            </p>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_OBJECTION_REASONS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setReason(preset);
                    setLocalError(null);
                  }}
                  className={`px-2 py-1 text-[11px] rounded-md border transition-colors text-left ${
                    reason === preset
                      ? 'bg-rose-700 text-white border-rose-700'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-rose-50 hover:border-rose-200'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div>
            {autoFilledHint && (
              <div className="mb-2 px-2.5 py-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] font-medium text-amber-950">
                {autoFilledHint}
              </div>
            )}
            <label
              htmlFor="objection-reason-input"
              className="block text-xs font-semibold text-slate-800 mb-1"
            >
              Objection Reason <span className="text-rose-600">*</span>
            </label>
            <textarea
              id="objection-reason-input"
              rows={4}
              required
              autoFocus
              maxLength={VALIDATION_LIMITS.OBJECTION_REASON_MAX}
              disabled={submitting}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (localError) setLocalError(null);
              }}
              placeholder="Enter clear reason for returning this bill to BILL RECEIVE..."
              className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-600/20 focus:border-rose-600 disabled:opacity-60"
            />
            <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
              <span>Visible in BILL RECEIVE and MIS REPORT.</span>
              <span className="font-mono">
                {reason.length}/{VALIDATION_LIMITS.OBJECTION_REASON_MAX}
              </span>
            </div>
          </div>

          {(localError || error) && (
            <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 font-medium">
              {localError || error}
            </div>
          )}

          <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold text-white bg-rose-700 rounded-lg hover:bg-rose-800 inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>
                {submitting
                  ? 'Returning...'
                  : 'Raise Objection & Return to BILL RECEIVE'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
