import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  FileText,
  Landmark,
  Pencil,
  Printer,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useConfirm } from '../contexts/ConfirmContext';
import { formatFriendlyError } from '../lib/firebase';
import {
  deleteReimbursementClaim,
  fetchClaimDetail,
  savePharmacistStatement,
  updateClaimGrievanceForm,
} from '../services/claimsService';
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
} from '../utils/printLayout';
import {
  BILL_TYPE_OPTIONS,
  BillType,
  ClaimLineItem,
  ClaimStatus,
  createDefaultGrievanceFormData,
  formatRs,
  FormularyCompliance,
  getClaimDisplayStatus,
  GrievanceCellFormData,
  IpBankAccount,
  isReviewerRole,
  LineCoverageStatus,
  OFFICE_INFO,
  parseGrievanceFormJson,
  PharmacistRecommendation,
  ReimbursementClaim,
  serializeGrievanceFormPreservingExtras,
  StaffPublic,
  toSlashDate,
} from '../types/claims';
import {
  computeHospitalDays,
  formatIsoDdMmYyyy,
  isAbove10kClaim,
  parseMsSanction,
} from '../utils/msSanction';
import { AcknowledgementModal } from './AcknowledgementModal';
import { BankDetailsModal } from './BankDetailsModal';
import { GrievanceCellFormModal } from './GrievanceCellFormModal';
import { MsSanctionModal } from './MsSanctionModal';
import { PharmacistCaseWorkView } from './PharmacistCaseWorkView';

interface ClaimDetailWorkbenchProps {
  claimId: string;
  actor: StaffPublic;
  bankMap: Record<string, IpBankAccount>;
  onBack: () => void;
  onClaimMutated: () => void;
}

interface LineDraft {
  approvedLineTotal: string;
  coverageStatus: LineCoverageStatus;
  pharmacistNote: string;
}

function statusBadgeTone(status: ClaimStatus): string {
  switch (status) {
    case 'received':
      return 'text-amber-700';
    case 'under_review':
      return 'text-sky-700';
    case 'statement_ready':
      return 'text-teal-700';
    case 'settled':
      return 'text-emerald-700';
    case 'rejected':
      return 'text-red-700';
  }
}

export const ClaimDetailWorkbench: React.FC<ClaimDetailWorkbenchProps> = ({
  claimId,
  actor,
  bankMap,
  onBack,
  onClaimMutated,
}) => {
  const confirmAction = useConfirm();
  const [loading, setLoading] = useState(true);
  const [claim, setClaim] = useState<ReimbursementClaim | null>(null);
  const [lineItems, setLineItems] = useState<ClaimLineItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [statementText, setStatementText] = useState('');
  const [formulary, setFormulary] = useState<FormularyCompliance>('pending');
  const [recommendation, setRecommendation] =
    useState<PharmacistRecommendation>('pending');
  const [approvedAmountStr, setApprovedAmountStr] = useState('0.00');
  const [lineDrafts, setLineDrafts] = useState<Record<string, LineDraft>>({});

  const [saveState, setSaveState] = useState<
    'idle' | 'pending' | 'saving' | 'saved' | 'error'
  >('idle');
  const [lastSavedText, setLastSavedText] = useState<string | null>(null);
  const hasUserEditedRef = useRef(false);
  const autoSaveTimerRef = useRef<number | null>(null);

  const [showBankModal, setShowBankModal] = useState(false);
  const [showAckModal, setShowAckModal] = useState(false);
  const [showGrievanceModal, setShowGrievanceModal] = useState(false);
  const [showMsSanctionModal, setShowMsSanctionModal] = useState(false);
  const [showDcBillModal, setShowDcBillModal] = useState(false);
  const [savingGrievance, setSavingGrievance] = useState(false);
  const [printPaper, setPrintPaper] = useState<PaperSizeOption>('a4');
  const [printOrientation, setPrintOrientation] =
    useState<OrientationOption>('portrait');
  const [printDuplexEdge, setPrintDuplexEdge] =
    useState<DuplexEdgeOption>('none');
  const [confirmDeleteClaim, setConfirmDeleteClaim] = useState(false);
  const [deletingClaim, setDeletingClaim] = useState(false);

  const isReviewer = isReviewerRole(actor.role);
  const isTerminal =
    claim?.status === 'settled' || claim?.status === 'rejected';
  const canPharmacistEdit =
    Boolean(claim) && isReviewer && (!isTerminal || actor.role === 'admin');
  const canEditLines =
    Boolean(claim) &&
    (actor.role === 'admin' ||
      (!isTerminal &&
        (isReviewer ||
          (claim?.receivedByUid === actor.uid &&
            claim?.status === 'received'))));
  const canDeleteClaim =
    Boolean(claim) &&
    (actor.role === 'admin' ||
      (claim?.status === 'received' &&
        (claim?.receivedByUid === actor.uid || isReviewer)));

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const detail = await fetchClaimDetail(claimId);
      setClaim(detail.claim);
      setLineItems(detail.lineItems);

      if (detail.claim) {
        setStatementText(detail.claim.pharmacistStatement || '');
        setFormulary(detail.claim.formularyCompliance || 'pending');
        setRecommendation(detail.claim.recommendation || 'pending');
        setApprovedAmountStr(detail.claim.approvedAmount.toFixed(2));
        const drafts: Record<string, LineDraft> = {};
        for (const item of detail.lineItems) {
          drafts[item.id] = {
            approvedLineTotal: item.approvedLineTotal.toFixed(2),
            coverageStatus: item.coverageStatus,
            pharmacistNote: item.pharmacistNote,
          };
        }
        setLineDrafts(drafts);
        hasUserEditedRef.current = false;
        setSaveState('idle');
      }
    } catch (err) {
      setError(formatFriendlyError(err, 'Unable to load claim record.'));
    } finally {
      setLoading(false);
    }
  }, [claimId]);

  useEffect(() => {
    void loadData();
    return () => {
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, [loadData]);

  const persistStatement = useCallback(
    async (options?: {
      targetStatus?: ClaimStatus;
      certify?: boolean;
      auditAction?:
        | 'statement_saved'
        | 'statement_certified'
        | 'claim_settled'
        | 'claim_rejected'
        | 'claim_reopened';
      auditSummary?: string;
    }) => {
      if (!claim || !canPharmacistEdit) return;
      setSaveState('saving');
      setError(null);

      const nextStatus: ClaimStatus =
        options?.targetStatus ||
        (claim.status === 'received' ? 'under_review' : claim.status);

      const lineUpdates = lineItems.map((item) => {
        const d = lineDrafts[item.id];
        return {
          id: item.id,
          approvedLineTotal: d
            ? Math.max(0, parseFloat(d.approvedLineTotal) || 0)
            : item.approvedLineTotal,
          coverageStatus: d ? d.coverageStatus : item.coverageStatus,
          pharmacistNote: d ? d.pharmacistNote : item.pharmacistNote,
        };
      });

      const numericApproved = Math.min(
        claim.claimedAmount,
        Math.max(0, parseFloat(approvedAmountStr) || 0)
      );

      try {
        await savePharmacistStatement({
          claim,
          actor,
          pharmacistStatement: statementText,
          formularyCompliance: formulary,
          recommendation,
          approvedAmount: numericApproved,
          status: nextStatus,
          isCertified:
            options?.certify !== undefined
              ? options.certify
              : claim.isCertified,
          lineItemUpdates: lineUpdates,
          auditAction: options?.auditAction || 'statement_saved',
          auditSummary:
            options?.auditSummary ||
            `Auto-saved pharmacist statement draft (Rs. ${formatRs(numericApproved)} approved)`,
        });

        hasUserEditedRef.current = false;
        setSaveState('saved');
        setLastSavedText(
          new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })
        );
        onClaimMutated();
        if (options?.targetStatus || options?.certify !== undefined) {
          await loadData();
        }
      } catch (err) {
        setSaveState('error');
        setError(
          formatFriendlyError(err, 'Failed to save pharmacist statement.')
        );
      }
    },
    [
      actor,
      approvedAmountStr,
      canPharmacistEdit,
      claim,
      formulary,
      lineDrafts,
      lineItems,
      loadData,
      onClaimMutated,
      recommendation,
      statementText,
    ]
  );

  useEffect(() => {
    if (!hasUserEditedRef.current || !canPharmacistEdit) return;
    setSaveState('pending');
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
    }
    autoSaveTimerRef.current = window.setTimeout(() => {
      void persistStatement();
    }, 1500);

    return () => {
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, [
    statementText,
    formulary,
    recommendation,
    approvedAmountStr,
    lineDrafts,
    canPharmacistEdit,
    persistStatement,
  ]);

  const handleDeleteClaim = async () => {
    if (!claim) return;
    setDeletingClaim(true);
    setError(null);
    try {
      await deleteReimbursementClaim(claim.id);
      onClaimMutated();
      onBack();
    } catch (err) {
      setError(formatFriendlyError(err, 'Unable to delete wrong bill.'));
      setDeletingClaim(false);
    }
  };

  const handlePrintWithSize = async () => {
    const ok = await confirmAction({
      tone: 'print',
      title: 'Print Pharmacist Scrutiny Statement?',
      message: 'Confirm printing this claim and pharmacist scrutiny statement.',
      details: [
        { label: 'S.No', value: claim?.serialNumber || '—' },
        {
          label: 'Paper / Layout',
          value: `${printPaper.toUpperCase()} (${printOrientation}${printDuplexEdge !== 'none' ? ` · ${getDuplexEdgeLabel(printDuplexEdge)}` : ''})`,
        },
      ],
      confirmLabel: 'Print Statement',
    });
    if (!ok) return;
    const styleId = 'dynamic-print-page-size';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = buildPrintPageStyle(
      printPaper,
      printOrientation,
      '8mm 5mm 6mm 5mm',
      7,
      printDuplexEdge
    );
    const cleanup = () => {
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

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
        Loading bill details...
      </div>
    );
  }

  if (!claim) {
    return (
      <div className="max-w-3xl mx-auto bg-white border border-slate-200 rounded-xl p-8">
        <h2 className="text-lg font-semibold text-slate-900">
          Bill record not found
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          {error || 'This reimbursement bill may have been removed or is restricted.'}
        </p>
        <button
          type="button"
          onClick={onBack}
          className="mt-5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg"
        >
          Return to Register
        </button>
      </div>
    );
  }

  const linkedBank = bankMap[claim.ipKey];
  const displayAccountHolder =
    linkedBank?.accountHolderName || claim.accountHolderName || '';
  const displayAccount = linkedBank?.accountNumber || claim.accountNumber;
  const displayBankName = linkedBank?.bankName || claim.bankName;
  const displayBranch = linkedBank?.branchName || claim.branchName;
  const displayIfsc = linkedBank?.ifscCode || claim.ifscCode;
  const displayMicr = linkedBank?.micrCode || claim.micrCode || '';

  const numericApproved = Math.min(
    claim.claimedAmount,
    Math.max(0, parseFloat(approvedAmountStr) || 0)
  );

  return (
    <div className="max-w-6xl mx-auto">
      {/* Screen-only Header & Print Size Control */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2.5 sm:gap-4 pb-3 sm:pb-5 border-b border-slate-200">
        <div className="flex items-center gap-2.5 sm:gap-4 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="p-1.5 sm:p-2 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 shrink-0"
            title="Back to Dashboard"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 sm:gap-3 text-[11px] sm:text-xs text-slate-500">
              <span className="font-mono font-semibold text-slate-900">
                S.No {claim.serialNumber}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{claim.receivedDate}</span>
              <span aria-hidden="true">·</span>
              <span className={`font-medium ${statusBadgeTone(claim.status)}`}>
                {getClaimDisplayStatus(claim)}
              </span>
              {claim.isCertified && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-teal-700 font-medium">
                    Pharmacist Certified
                  </span>
                </>
              )}
            </div>
            <h1 className="mt-0.5 sm:mt-1 text-base sm:text-xl font-bold text-slate-900 truncate">
              {claim.insuredFullName} · IP {claim.insuredNumber}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2.5 overflow-x-auto max-w-full pb-0.5 sm:pb-0 sm:flex-wrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {canPharmacistEdit && (
            <span className="text-xs text-slate-500 whitespace-nowrap mr-2">
              {saveState === 'saving' && 'Auto-saving draft...'}
              {saveState === 'pending' && 'Pending auto-save...'}
              {saveState === 'saved' &&
                `All changes saved${lastSavedText ? ` (${lastSavedText})` : ''}`}
              {saveState === 'error' && 'Auto-save failed'}
            </span>
          )}
          <select
            value={printPaper}
            onChange={(e) => setPrintPaper(e.target.value as PaperSizeOption)}
            aria-label="Print Paper Size"
            className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="a4">A4</option>
            <option value="legal">Legal</option>
            <option value="a5">A5</option>
            <option value="letter">Letter</option>
          </select>
          <select
            value={printOrientation}
            onChange={(e) =>
              setPrintOrientation(e.target.value as OrientationOption)
            }
            aria-label="Print Orientation"
            className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="portrait">Portrait</option>
            <option value="landscape">Landscape</option>
          </select>
          <select
            value={printDuplexEdge}
            onChange={(e) =>
              setPrintDuplexEdge(e.target.value as DuplexEdgeOption)
            }
            aria-label="Duplex Binding Edge"
            className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
          >
            {DUPLEX_EDGE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          {claim.billType === 'Grievance Cell Bill' && (
            <button
              type="button"
              onClick={() => setShowGrievanceModal(true)}
              className="px-3.5 py-2 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Grievance Form</span>
            </button>
          )}
          {(Number(claim.claimedAmount) > 10000 ||
            Number(claim.approvedAmount) > 10000) && (
            <button
              type="button"
              onClick={() => setShowDcBillModal(true)}
              className="px-3.5 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>DC Bill Format</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAckModal(true)}
            className="px-3.5 py-2 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Ack Slip</span>
          </button>
          <button
            type="button"
            onClick={handlePrintWithSize}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Statement</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="no-print mt-4 p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Printable Official ESI Dispensary Letterhead */}
      <div className="hidden print:flex items-center justify-between gap-4 pb-4 mb-6 border-b-2 border-slate-900">
        <div className="flex items-center gap-3">
          <img
            src={OFFICE_INFO.logoPath}
            alt="ESIS Medical Services Karnataka Logo"
            className="w-14 h-14 object-contain"
          />
          <div>
            <p className="text-xs font-semibold text-slate-700">
              {OFFICE_INFO.government}
            </p>
            <p className="text-sm font-bold text-slate-900 uppercase">
              {OFFICE_INFO.title}
            </p>
            <p className="text-xs font-semibold text-slate-800 uppercase">
              {OFFICE_INFO.dispensary}
            </p>
            <p className="text-[11px] text-slate-600 uppercase">
              {OFFICE_INFO.address}
            </p>
          </div>
        </div>
        <div className="text-right text-xs font-mono">
          <p className="font-bold">S.No: {claim.serialNumber}</p>
          <p>Date: {claim.receivedDate}</p>
          <p>IP No: {claim.insuredNumber}</p>
        </div>
      </div>

      {/* Section 1: Received Bill & Linked Bank Details */}
      <section className="mt-3.5 sm:mt-6 bg-white border border-slate-200 rounded-xl p-3.5 sm:p-6 print-break-avoid">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">
            01. Received Reimbursement Bill &amp; IP Bank Details
          </h2>
          <span className="text-xs text-slate-500">
            Received by{' '}
            <span className="font-mono text-slate-700">
              @{claim.receivedByUsername}
            </span>{' '}
            ({claim.receivedByName}) · {claim.receivedDate}
          </span>
        </div>

        <dl className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-4 text-xs">
          <div>
            <dt className="text-slate-500">S.No / Financial Year</dt>
            <dd className="mt-0.5 font-mono font-semibold text-slate-900">
              {claim.serialNumber}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Date (dd-mm-yyyy)</dt>
            <dd className="mt-0.5 font-mono font-semibold text-slate-900">
              {claim.receivedDate}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Insured Person Name (IP)</dt>
            <dd className="mt-0.5 font-medium text-slate-900">
              {claim.insuredFullName}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Insured Number (IP)</dt>
            <dd className="mt-0.5 font-mono font-semibold text-slate-900">
              {claim.insuredNumber}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Mobile Number</dt>
            <dd className="mt-0.5 font-mono text-slate-900">
              {claim.mobileNumber || '—'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Relation to IP</dt>
            <dd className="mt-0.5 font-medium text-slate-900">
              {claim.patientRelation || 'Self'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Bill Type</dt>
            <dd className="mt-0.5 font-medium text-slate-900">
              {claim.billType || 'Medicine'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Claim Amount (Rs.)</dt>
            <dd className="mt-0.5 font-mono font-semibold text-slate-900">
              Rs. {formatRs(claim.claimedAmount)}
            </dd>
          </div>
        </dl>

        {isAbove10kClaim(claim) && (() => {
          const ms = parseMsSanction(claim);
          const days = ms
            ? computeHospitalDays(ms.sentDateIso, ms.returnDateIso)
            : null;
          const badgeCls =
            ms?.status === 'approved'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : ms?.status === 'objection'
                ? 'bg-rose-50 border-rose-200 text-rose-950'
                : 'bg-amber-50 border-amber-200 text-amber-950';
          return (
            <div className={`mt-4 rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-3 ${badgeCls}`}>
              <div className="min-w-0 space-y-1 text-xs">
                <div className="font-bold flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 shrink-0" />
                  <span>MS Sanction (&gt; ₹10,000) — ESI Hospital, Mysore</span>
                </div>
                {!ms ? (
                  <p className="text-[11px] opacity-90">
                    Not yet sent to Medical Superintendent for approval. Payment forwarding is locked until approved.
                  </p>
                ) : (
                  <p className="text-[11px] font-mono flex flex-wrap gap-x-3 gap-y-0.5">
                    <span>Status: <strong className="uppercase">{ms.status || 'pending'}</strong></span>
                    <span>Sent: <strong>{formatIsoDdMmYyyy(ms.sentDateIso)}</strong></span>
                    {ms.dispatchRef && <span>Ref: <strong>{ms.dispatchRef}</strong></span>}
                    {ms.returnDateIso && (
                      <span>
                        {ms.status === 'objection' ? 'Objection Dt' : 'Return/Appr Dt'}:{' '}
                        <strong>{formatIsoDdMmYyyy(ms.returnDateIso)}</strong>
                      </span>
                    )}
                    {days !== null && <span>Days: <strong>{days}d</strong></span>}
                    {ms.status === 'approved' && ms.approvedAmount > 0 && (
                      <span>MS Approved: <strong>₹{formatRs(ms.approvedAmount)}</strong></span>
                    )}
                  </p>
                )}
              </div>
              {isReviewer && (
                <button
                  type="button"
                  onClick={() => setShowMsSanctionModal(true)}
                  className="no-print px-3 py-1.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
                >
                  <Building2 className="w-3.5 h-3.5" />
                  <span>{ms ? 'Update MS Sanction' : 'Record MS Sanction'}</span>
                </button>
              )}
            </div>
          );
        })()}

        {/* Bank Details Strip */}
        <div className="mt-5 pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 text-xs flex-1">
            <div>
              <span className="block text-slate-500">
                Name as per Bank Account
              </span>
              <span className="font-medium text-slate-900">
                {displayAccountHolder || 'Not entered'}
              </span>
            </div>
            <div>
              <span className="block text-slate-500">Account Number</span>
              <span className="font-mono font-medium text-slate-900">
                {displayAccount || 'Not added'}
              </span>
            </div>
            <div>
              <span className="block text-slate-500">Bank Name</span>
              <span className="font-medium text-slate-900">
                {displayBankName || '—'}
              </span>
            </div>
            <div>
              <span className="block text-slate-500">Branch Name</span>
              <span className="text-slate-900">{displayBranch || '—'}</span>
            </div>
            <div>
              <span className="block text-slate-500">MICR Code</span>
              <span className="font-mono text-slate-900">
                {displayMicr || '—'}
              </span>
            </div>
            <div>
              <span className="block text-slate-500">IFSC Code</span>
              <span className="font-mono font-medium text-slate-900">
                {displayIfsc || '—'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowBankModal(true)}
            className="no-print px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            {displayAccount ? (
              <>
                <Pencil className="w-3.5 h-3.5" />
                <span>Edit Bank Details</span>
              </>
            ) : (
              <>
                <Landmark className="w-3.5 h-3.5" />
                <span>Add Bank Details</span>
              </>
            )}
          </button>
        </div>

        {claim.diagnosisOrNotes && (
          <div className="mt-4 pt-3 border-t border-slate-100 text-xs">
            <span className="text-slate-500 font-medium">Remarks: </span>
            <span className="text-slate-700">{claim.diagnosisOrNotes}</span>
          </div>
        )}
      </section>

      {/* Section 2: Activity Audit Trail & Claim Status Actions */}

      {/* Compact Claim Status Actions (reviewers only) */}
      {isReviewer && (
        <div className="no-print mt-4 flex flex-wrap items-center justify-end gap-2.5">
          {!isTerminal && (
            <>
              <button
                type="button"
                onClick={async () => {
                  const ok = await confirmAction({
                    tone: 'forward',
                    title: 'Mark Claim as Settled?',
                    message:
                      'Confirm finalizing and locking this claim as settled.',
                    details: [
                      { label: 'S.No', value: claim.serialNumber },
                      {
                        label: 'Approved',
                        value: `Rs. ${formatRs(numericApproved)}`,
                      },
                    ],
                    confirmLabel: 'Mark Settled',
                  });
                  if (!ok) return;
                  void persistStatement({
                    targetStatus: 'settled',
                    certify: true,
                    auditAction: 'claim_settled',
                    auditSummary: `Settled claim for Rs. ${formatRs(numericApproved)}`,
                  });
                }}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Mark Settled</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  const ok = await confirmAction({
                    tone: 'danger',
                    title: 'Reject Claim?',
                    message:
                      'Confirm rejecting this claim. It will be locked until reopened by an administrator.',
                    details: [{ label: 'S.No', value: claim.serialNumber }],
                    confirmLabel: 'Reject Claim',
                  });
                  if (!ok) return;
                  void persistStatement({
                    targetStatus: 'rejected',
                    certify: true,
                    auditAction: 'claim_rejected',
                    auditSummary: 'Rejected claim after review',
                  });
                }}
                className="px-4 py-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 whitespace-nowrap"
              >
                Reject Claim
              </button>
            </>
          )}

          {isTerminal && actor.role === 'admin' && (
            <button
              type="button"
              onClick={async () => {
                const ok = await confirmAction({
                  tone: 'save',
                  title: 'Reopen Claim?',
                  message:
                    'Confirm reopening this finalized claim for review.',
                  details: [{ label: 'S.No', value: claim.serialNumber }],
                  confirmLabel: 'Reopen Claim',
                });
                if (!ok) return;
                void persistStatement({
                  targetStatus: 'under_review',
                  certify: false,
                  auditAction: 'claim_reopened',
                  auditSummary: `Administrator @${actor.username} reopened claim`,
                });
              }}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reopen Claim</span>
            </button>
          )}
        </div>
      )}

      {/* Print Signature Block */}
      <div className="hidden print:grid grid-cols-2 gap-12 mt-10 pt-6 border-t border-slate-300 text-xs">
        <div>
          <p className="font-semibold text-slate-900">
            Receiving Desk Verification
          </p>
          <p className="mt-1 text-slate-600">
            {claim.receivedByName} (@{claim.receivedByUsername})
          </p>
          <div className="mt-8 border-t border-slate-400 pt-1 text-slate-500">
            Date Received: {claim.receivedDate}
          </div>
        </div>
        <div>
          <p className="font-semibold text-slate-900">
            Pharmacist / Administrative IMO Signature
          </p>
          <p className="mt-1 text-slate-600">
            {claim.pharmacistName || actor.displayName} (
            @{claim.pharmacistUsername || actor.username})
          </p>
          <div className="mt-8 border-t border-slate-400 pt-1 text-slate-500">
            Certified:{' '}
            {claim.certifiedAtIso
              ? new Date(claim.certifiedAtIso).toLocaleString()
              : 'Draft Statement'}
          </div>
        </div>
      </div>

      {canDeleteClaim && (
        <section className="no-print mt-6 mb-10 bg-white border border-red-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Delete Wrongly Received Bill
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Remove S.No {claim.serialNumber} permanently if this bill was
              entered by mistake.
            </p>
          </div>
          {confirmDeleteClaim ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={deletingClaim}
                onClick={() => void handleDeleteClaim()}
                className="px-4 py-2 text-xs font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-60 whitespace-nowrap"
              >
                {deletingClaim ? 'Deleting...' : 'Confirm Delete Bill'}
              </button>
              <button
                type="button"
                disabled={deletingClaim}
                onClick={() => setConfirmDeleteClaim(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDeleteClaim(true)}
              className="px-4 py-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Wrong Bill</span>
            </button>
          )}
        </section>
      )}

      {showBankModal && (
        <BankDetailsModal
          initialIpNumber={claim.insuredNumber}
          initialInsuredName={claim.insuredFullName}
          initialMobile={claim.mobileNumber}
          existingBank={linkedBank || null}
          claimToSync={claim}
          savedAccounts={bankMap}
          actor={actor}
          onClose={() => setShowBankModal(false)}
          onSaved={() => {
            void loadData();
            onClaimMutated();
          }}
        />
      )}

      {showAckModal && (
        <AcknowledgementModal
          receipts={[
            {
              id: claim.id,
              serialNumber: claim.serialNumber,
              receivedDate: claim.receivedDate,
              insuredFullName: claim.insuredFullName,
              insuredNumber: claim.insuredNumber,
              mobileNumber: claim.mobileNumber,
              patientRelation: (claim.patientRelation || '').trim() || 'Self',
              billType: (BILL_TYPE_OPTIONS as readonly string[]).includes(
                claim.billType || ''
              )
                ? (claim.billType as BillType)
                : 'Medicine',
              claimedAmount: claim.claimedAmount,
              receivedByUsername: claim.receivedByUsername,
              receivedByName: claim.receivedByName,
            },
          ]}
          onClose={() => setShowAckModal(false)}
        />
      )}
      {showGrievanceModal && (
        <GrievanceCellFormModal
          initialData={
            parseGrievanceFormJson(claim.grievanceFormJson) ||
            createDefaultGrievanceFormData({
              ipName: claim.insuredFullName,
              ipCardNo: claim.insuredNumber,
              relationship: claim.patientRelation || 'Self',
              approxAmountClaimed: String(claim.claimedAmount || ''),
              dateOfRegistration: '',
              dated: toSlashDate(claim.receivedDate, claim.receivedDateIso),
            })
          }
          title={`Grievance Cell Form · S.No ${claim.serialNumber}`}
          subtitle={`${claim.insuredFullName} · IP ${claim.insuredNumber}`}
          saving={savingGrievance}
          saveLabel="Save & Open Form"
          readOnly={!canEditLines}
          onSave={async (draft: GrievanceCellFormData) => {
            setSavingGrievance(true);
            try {
              const serialized = serializeGrievanceFormPreservingExtras(
                draft,
                claim.grievanceFormJson
              );
              await updateClaimGrievanceForm({
                claim,
                grievanceFormJson: serialized,
                actor,
              });
              setClaim((prev) =>
                prev ? { ...prev, grievanceFormJson: serialized } : prev
              );
              onClaimMutated();
            } finally {
              setSavingGrievance(false);
            }
          }}
          onClose={() => setShowGrievanceModal(false)}
        />
      )}
      {showMsSanctionModal && claim && (
        <MsSanctionModal
          claim={claim}
          actor={actor}
          onSaved={(updatedJson) => {
            setClaim((prev) =>
              prev ? { ...prev, grievanceFormJson: updatedJson } : prev
            );
            setShowMsSanctionModal(false);
            onClaimMutated();
          }}
          onClose={() => setShowMsSanctionModal(false)}
        />
      )}
      {showDcBillModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`DC Bill Format for ${claim.serialNumber}`}
          className="no-print fixed inset-0 z-50 bg-slate-900/60 overflow-y-auto p-3 sm:p-6"
        >
          <div className="max-w-[1280px] mx-auto bg-slate-50 rounded-xl shadow-2xl border border-slate-300 p-4 sm:p-5">
            <PharmacistCaseWorkView
              claims={[claim]}
              bankMap={bankMap}
              loading={false}
              actor={actor}
              onSelectClaim={() => {}}
              onNewBill={() => {}}
              onCaseMutated={onClaimMutated}
              focusClaim={claim}
              onCloseFocus={() => setShowDcBillModal(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
};
