import React, { useState } from 'react';
import { useNudi } from '../contexts/NudiContext';
import { Calendar, CheckCircle2, Send, X, XCircle } from 'lucide-react';
import {
  formatCompactDateToSlash,
  formatRs,
  GRIEVANCE_HOSPITAL_LABELS,
  GrievanceCellFormData,
  isGrievanceApprovedForVerifier,
  ReimbursementClaim,
} from '../types/claims';

interface GrievanceHospitalApprovalModalProps {
  claim: ReimbursementClaim;
  initialData: GrievanceCellFormData;
  notice?: string | null;
  canSendToVerifier: boolean;
  targetLabel?: string;
  saving?: boolean;
  onSave: (
    updated: GrievanceCellFormData,
    alsoSendToVerifier: boolean
  ) => Promise<void>;
  onClose: () => void;
}

export const GrievanceHospitalApprovalModal: React.FC<
  GrievanceHospitalApprovalModalProps
> = ({
  claim,
  initialData,
  notice,
  canSendToVerifier,
  targetLabel = 'VERIFIER',
  saving = false,
  onSave,
  onClose,
}) => {
  const { bi } = useNudi();
  const [sentToApprovalDate, setSentToApprovalDate] = useState(
    initialData.sentToApprovalDate || ''
  );
  const [hospitalApprovalStatus, setHospitalApprovalStatus] = useState<
    '' | 'approved' | 'objection'
  >(initialData.hospitalApprovalStatus || '');
  const [hospitalApprovalDate, setHospitalApprovalDate] = useState(
    initialData.hospitalApprovalDate || ''
  );
  const [hospitalApprovalRemarks, setHospitalApprovalRemarks] = useState(
    initialData.hospitalApprovalRemarks || ''
  );
  const [localError, setLocalError] = useState<string | null>(null);

  const buildUpdated = (): GrievanceCellFormData => ({
    ...initialData,
    sentToApprovalDate: formatCompactDateToSlash(sentToApprovalDate.trim()),
    hospitalApprovalStatus,
    hospitalApprovalDate:
      hospitalApprovalStatus === ''
        ? ''
        : formatCompactDateToSlash(hospitalApprovalDate.trim()),
    hospitalApprovalRemarks: hospitalApprovalRemarks.trim(),
  });

  const updatedPreview = buildUpdated();
  const readyForVerifier = isGrievanceApprovedForVerifier(updatedPreview);

  const handleSave = async (alsoSendToVerifier: boolean) => {
    setLocalError(null);
    const nextData = buildUpdated();
    if (
      nextData.hospitalApprovalStatus !== '' &&
      !nextData.hospitalApprovalDate?.trim()
    ) {
      setLocalError(
        nextData.hospitalApprovalStatus === 'approved'
          ? 'Please enter the manual date for "Approved by ESI Hospital, Mysore".'
          : 'Please enter the manual date for "Objection from ESI Hospital, Mysore".'
      );
      return;
    }
    if (alsoSendToVerifier && !isGrievanceApprovedForVerifier(nextData)) {
      setLocalError(
        'Enter the Sent to Approval date, select "Approved by ESI Hospital, Mysore", and enter the Approved date before sending to VERIFIER.'
      );
      return;
    }
    try {
      await onSave(nextData, alsoSendToVerifier);
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : 'Unable to save ESI Hospital, Mysore approval details.'
      );
    }
  };

  const decisionDateLabel =
    hospitalApprovalStatus === 'approved'
      ? GRIEVANCE_HOSPITAL_LABELS.approvedDateLabel
      : hospitalApprovalStatus === 'objection'
        ? GRIEVANCE_HOSPITAL_LABELS.objectionDateLabel
        : GRIEVANCE_HOSPITAL_LABELS.defaultDateLabel;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={GRIEVANCE_HOSPITAL_LABELS.sectionTitle}
    >
      <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-xl my-auto max-h-[92vh] overflow-y-auto">
        <div className="sticky top-0 z-10 bg-white px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900">
              {bi(
                GRIEVANCE_HOSPITAL_LABELS.sectionTitle,
                'ESI ಆಸ್ಪತ್ರೆ, ಮೈಸೂರು ಅನುಮೋದನೆ ವಿವರಗಳು'
              )}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              S.No {claim.serialNumber} · {claim.insuredFullName} · IP{' '}
              {claim.insuredNumber} · ₹{formatRs(claim.claimedAmount)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          {notice && (
            <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              {notice}
            </div>
          )}

          {localError && (
            <div className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {localError}
            </div>
          )}

          <div>
            <label
              htmlFor="modal-sent-approval-date"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              {GRIEVANCE_HOSPITAL_LABELS.sentDateLabel}
            </label>
            <div className="relative">
              <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="modal-sent-approval-date"
                type="text"
                inputMode="numeric"
                value={sentToApprovalDate}
                onChange={(e) => setSentToApprovalDate(e.target.value)}
                onBlur={() =>
                  setSentToApprovalDate((prev) =>
                    formatCompactDateToSlash(prev.trim())
                  )
                }
                placeholder="Enter date manually (DD/MM/YYYY)"
                maxLength={20}
                className="w-full pl-9 pr-3 py-2 text-base sm:text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Type manually, e.g. 24/12/2026 or 24122026. Leave blank if not sent yet.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="modal-hospital-status"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                {GRIEVANCE_HOSPITAL_LABELS.statusLabel}
              </label>
              <select
                id="modal-hospital-status"
                value={hospitalApprovalStatus}
                onChange={(e) => {
                  const val = e.target.value as '' | 'approved' | 'objection';
                  setHospitalApprovalStatus(val);
                  if (val === '') setHospitalApprovalDate('');
                }}
                className="w-full px-3 py-2 text-base sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              >
                <option value="">
                  {GRIEVANCE_HOSPITAL_LABELS.pendingOption}
                </option>
                <option value="approved">
                  {GRIEVANCE_HOSPITAL_LABELS.approvedOption}
                </option>
                <option value="objection">
                  {GRIEVANCE_HOSPITAL_LABELS.objectionOption}
                </option>
              </select>
            </div>

            <div>
              <label
                htmlFor="modal-hospital-date"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                {decisionDateLabel}
                {hospitalApprovalStatus !== '' ? ' *' : ''}
              </label>
              <input
                id="modal-hospital-date"
                type="text"
                inputMode="numeric"
                disabled={hospitalApprovalStatus === ''}
                value={hospitalApprovalDate}
                onChange={(e) => setHospitalApprovalDate(e.target.value)}
                onBlur={() =>
                  setHospitalApprovalDate((prev) =>
                    formatCompactDateToSlash(prev.trim())
                  )
                }
                placeholder={
                  hospitalApprovalStatus === ''
                    ? 'Select status first'
                    : 'Enter date manually (DD/MM/YYYY)'
                }
                maxLength={20}
                className="w-full px-3 py-2 text-base sm:text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 disabled:bg-slate-50 disabled:text-slate-400"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="modal-hospital-remarks"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              {hospitalApprovalStatus === 'objection'
                ? GRIEVANCE_HOSPITAL_LABELS.objectionRemarksLabel
                : GRIEVANCE_HOSPITAL_LABELS.remarksLabel}
            </label>
            <textarea
              id="modal-hospital-remarks"
              rows={2}
              value={hospitalApprovalRemarks}
              onChange={(e) => setHospitalApprovalRemarks(e.target.value)}
              placeholder={
                hospitalApprovalStatus === 'objection'
                  ? 'Enter objection reason from ESI Hospital, Mysore (optional)'
                  : 'Any reference number or note (optional)'
              }
              maxLength={600}
              className="w-full px-3 py-2 text-base sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 resize-y"
            />
          </div>

          {hospitalApprovalStatus === 'approved' && readyForVerifier && (
            <div className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                Ready to send to <strong>{targetLabel}</strong> after saving.
              </span>
            </div>
          )}

          {hospitalApprovalStatus === 'objection' && (
            <div className="flex items-center gap-2 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              <XCircle className="w-4 h-4 shrink-0" />
              <span>
                This bill will remain in <strong>Bill Receive</strong> until
                updated to <strong>Approved by ESI Hospital, Mysore</strong>.
              </span>
            </div>
          )}
        </div>

        <div className="px-4 sm:px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave(false)}
            className="px-3.5 py-2 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-300 rounded-lg hover:bg-teal-100 disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Details'}
          </button>
          {canSendToVerifier && (
            <button
              type="button"
              disabled={saving || !readyForVerifier}
              onClick={() => void handleSave(true)}
              title={
                readyForVerifier
                  ? `Save and send bill to ${targetLabel}`
                  : 'Enter Sent date, select Approved by ESI Hospital, Mysore, and enter Approved date first'
              }
              className="px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {saving ? 'Sending...' : 'Save & Send to VERIFIER'}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
