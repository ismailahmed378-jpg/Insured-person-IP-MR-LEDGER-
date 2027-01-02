import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  Eye,
  FileText,
  Inbox,
  Landmark,
  Lock,
  Printer,
  Send,
  ShieldCheck,
  Trash2,
  Unlock,
} from 'lucide-react';
import { useConfirm } from '../contexts/ConfirmContext';
import { useNudi } from '../contexts/NudiContext';
import { useLiveCalendar } from '../hooks/useLiveCalendar';
import {
  computeNextSerial,
  createBatchReimbursementClaims,
  CreatedClaimReceipt,
  deleteReimbursementClaim,
  fetchStaffDirectory,
  sendClaimToCasework,
  updateClaimGrievanceForm,
} from '../services/claimsService';
import { fetchDcBills } from '../services/dcBillService';
import {
  assertPreApplicationStillPending,
  fetchPendingPreApplicationCount,
  fetchPreApplications,
  markPreApplicationReceived,
} from '../services/preApplicationsService';
import {
  parseRelationsList,
  PreApplicationRecord,
} from '../types/preApplications';
import { fetchClaimsByIpForChecks } from '../services/sequenceAndDuplicateService';
import {
  BILL_TYPE_OPTIONS,
  BillType,
  computeNextGrievanceRefNumber,
  createDefaultGrievanceFormData,
  formatCompactDateToSlash,
  formatIsoTimestampDdMmYyyy,
  formatRs,
  formatSerialWithShortFy,
  GRIEVANCE_HOSPITAL_LABELS,
  GrievanceCellFormData,
  hasAdminAccess,
  hasMisReportAccess,
  hasVerifierAccess,
  IpBankAccount,
  isGrievanceApprovedForVerifier,
  isReviewerRole,
  normalizeIpKey,
  parseGrievanceFormJson,
  PATIENT_RELATION_OPTIONS,
  PatientRelation,
  ReimbursementClaim,
  serializeGrievanceForm,
  serializeGrievanceFormPreservingExtras,
  STAFF_ROLE_LABELS,
  STATUS_LABELS,
  StaffPublic,
  toSlashDate,
  VALIDATION_LIMITS,
} from '../types/claims';
import {
  isValidIfsc,
  isValidMicr9,
  sanitizeEnglishBankText,
} from '../utils/ledgerStore';
import { UI_LABELS } from '../utils/nudiKannada';
import {
  buildDcBillExtraLookup,
  checkSpectaclesEligibility,
  ClaimExtraLookup,
  formatSpectaclesNotes,
  formatSpectaclesObjectionReason,
} from '../utils/spectaclesEligibility';
import { AcknowledgementModal } from './AcknowledgementModal';
import { GrievanceCellFormModal } from './GrievanceCellFormModal';
import { GrievanceHospitalApprovalModal } from './GrievanceHospitalApprovalModal';
import {
  createInitialManualFormData,
  ManualApplicationFormData,
  ManualApplicationFormModal,
  ManualFormVariant,
} from './ManualApplicationFormModal';
import { NudiInput } from './NudiInput';
import { OfficeLetterhead } from './OfficeLetterhead';
import { OnlineApplicationsModal } from './OnlineApplicationsModal';
import {
  extractChildAgeFromFamilyDetails,
  RequiredXeroxDocsCard,
} from './RequiredXeroxDocsCard';
import { ReceivedPersonsPrintModal } from './ReceivedPersonsPrintModal';
import {
  VerificationHandoffItem,
  VerificationHandoffPrintModal,
} from './VerificationHandoffPrintModal';

interface BillIntakeViewProps {
  actor: StaffPublic;
  existingClaims: ReimbursementClaim[];
  bankMap: Record<string, IpBankAccount>;
  onClaimCreated: (claimId: string) => void;
  onOpenClaim: (claimId: string) => void;
  onClaimDeleted: () => void;
  onOpenBankDirectory?: () => void;
  onCancel: () => void;
}

export const BillIntakeView: React.FC<BillIntakeViewProps> = ({
  actor,
  existingClaims,
  bankMap,
  onClaimCreated,
  onOpenClaim,
  onClaimDeleted,
  onOpenBankDirectory,
  onCancel,
}) => {
  const confirmAction = useConfirm();
  const { uiLang, nudiEnabled, bi } = useNudi();
  const labels = UI_LABELS[uiLang];

  const { todayDdMmYyyy: autoDate, currentFyLong: autoFy, currentFyShort: autoFyShort } =
    useLiveCalendar();
  const firstSerialInfo = useMemo(
    () => computeNextSerial(existingClaims, autoFy),
    [existingClaims, autoFy]
  );
  const displayFirstSerial = useMemo(
    () => formatSerialWithShortFy(firstSerialInfo.serialNumber),
    [firstSerialInfo.serialNumber]
  );

  const [insuredNumber, setInsuredNumber] = useState('');
  const [ipLocked, setIpLocked] = useState(false);
  const [insuredFullName, setInsuredFullName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [patientRelations, setPatientRelations] = useState<PatientRelation[]>([
    'Self',
  ]);
  const patientRelation =
    patientRelations.length > 0 ? patientRelations.join(', ') : 'Self';
  const togglePatientRelation = (rel: PatientRelation) => {
    setPatientRelations((prev) => {
      if (prev.includes(rel)) {
        if (prev.length === 1) return prev; // keep at least one selected
        return prev.filter((item) => item !== rel);
      }
      return [...prev, rel];
    });
  };
  const [billType, setBillType] = useState<BillType>('Medicine');
  const [claimedAmountStr, setClaimedAmountStr] = useState('');
  const [spectaclesPatientName, setSpectaclesPatientName] = useState('');
  const [spectaclesPriorDate, setSpectaclesPriorDate] = useState('');
  const [spectaclesAdminOverride, setSpectaclesAdminOverride] = useState(false);
  const [spectaclesOverrideReason, setSpectaclesOverrideReason] = useState('');
  const [spectaclesSaveAsObjection, setSpectaclesSaveAsObjection] = useState(true);
  const [spectaclesObjectionDraft, setSpectaclesObjectionDraft] = useState('');
  const [spectaclesDcLookup, setSpectaclesDcLookup] = useState<
    Map<string, ClaimExtraLookup>
  >(() => new Map());
  const [spectaclesDcLoading, setSpectaclesDcLoading] = useState(false);
  const isAdminActor = hasAdminAccess(actor);
  const canReadDcBills = hasVerifierAccess(actor) || hasMisReportAccess(actor);

  useEffect(() => {
    if (billType !== 'Spectacles' || !canReadDcBills) return;
    let active = true;
    setSpectaclesDcLoading(true);
    fetchDcBills()
      .then((bills) => {
        if (active) {
          setSpectaclesDcLookup(buildDcBillExtraLookup(bills));
        }
      })
      .catch(() => {
        // Fallback to claim-level details silently if DC Bills are unavailable
      })
      .finally(() => {
        if (active) setSpectaclesDcLoading(false);
      });
    return () => {
      active = false;
    };
  }, [billType, canReadDcBills]);

  const spectaclesCheck = useMemo(() => {
    if (billType !== 'Spectacles') return null;
    return checkSpectaclesEligibility({
      ipNumber: insuredNumber.trim(),
      relations: patientRelations,
      patientName: spectaclesPatientName.trim(),
      priorPaperDateIso: spectaclesPriorDate.trim(),
      allClaims: existingClaims,
      extraLookup: spectaclesDcLookup,
    });
  }, [
    billType,
    insuredNumber,
    patientRelations,
    spectaclesPatientName,
    spectaclesPriorDate,
    existingClaims,
    spectaclesDcLookup,
  ]);

  const autoSpectaclesObjectionText = useMemo(() => {
    if (!spectaclesCheck || spectaclesCheck.eligible || !spectaclesCheck.conflicts[0]) {
      return '';
    }
    const first = spectaclesCheck.conflicts[0];
    const prevExtra = first.existingClaim
      ? spectaclesDcLookup.get(first.existingClaim.id)
      : undefined;
    return formatSpectaclesObjectionReason(first, prevExtra);
  }, [spectaclesCheck, spectaclesDcLookup]);

  useEffect(() => {
    setSpectaclesObjectionDraft(autoSpectaclesObjectionText);
  }, [autoSpectaclesObjectionText]);

  const hasChildRelationSelected =
    patientRelations.includes('Son') || patientRelations.includes('Daughter');

  // Mandatory Bank Details (auto-linked if IP exists, otherwise required inline entry)
  const [accountHolderName, setAccountHolderName] = useState('');
  const [bankLangWarning, setBankLangWarning] = useState<string | null>(null);
  const [accountNumber, setAccountNumber] = useState('');
  const [bankName, setBankName] = useState('');
  const [branchName, setBranchName] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [micrCode, setMicrCode] = useState('');
  const [editingBank, setEditingBank] = useState(false);
  const [autoFilledIpKey, setAutoFilledIpKey] = useState<string | null>(null);
  const [savedBankNotice, setSavedBankNotice] = useState<{
    ipNumber: string;
    ipName: string;
    accountHolderName: string;
    accountNumber: string;
    bankName: string;
    ifscCode: string;
    updated: boolean;
  } | null>(null);

  // Pharmacist Case Work routing
  const [staffDirectory, setStaffDirectory] = useState<StaffPublic[]>([]);
  const [caseworkRoute, setCaseworkRoute] = useState<string>('none');
  const [sendingCaseworkId, setSendingCaseworkId] = useState<string | null>(
    null
  );
  const [bulkSendingCasework, setBulkSendingCasework] = useState(false);
  const [listCaseworkTarget, setListCaseworkTarget] = useState<string>('queue');
  const [routeNotice, setRouteNotice] = useState<string | null>(null);
  const [showReceivedPrintModal, setShowReceivedPrintModal] = useState(false);
  const [handoffPrintState, setHandoffPrintState] = useState<{
    items: VerificationHandoffItem[];
    sentByLabel: string;
    sentToLabel: string;
    sentAtDisplay: string;
    open: boolean;
  } | null>(null);
  const [manualFormState, setManualFormState] = useState<{
    variant: ManualFormVariant;
    data: ManualApplicationFormData;
    allowSendBack: boolean;
  } | null>(null);
  const [showOnlineAppsModal, setShowOnlineAppsModal] = useState(false);
  const [pendingOnlineAppsCount, setPendingOnlineAppsCount] = useState(0);
  const [activePreApp, setActivePreApp] = useState<PreApplicationRecord | null>(
    null
  );
  const [xeroxCheckedMap, setXeroxCheckedMap] = useState<Record<string, boolean>>({});
  const [xeroxChildAgeInput, setXeroxChildAgeInput] = useState('');
  const [onlineRefByClaimId, setOnlineRefByClaimId] = useState<Record<string, string>>({});
  const [lastOnlineSavedAck, setLastOnlineSavedAck] = useState<{
    serialNumber: string;
    referenceNo: string;
    receipts: CreatedClaimReceipt[];
  } | null>(null);

  const refreshOnlineAppsCount = () => {
    void fetchPendingPreApplicationCount().then((n) => {
      setPendingOnlineAppsCount(n);
    });
  };

  useEffect(() => {
    refreshOnlineAppsCount();
    let active = true;
    void fetchPreApplications('received')
      .then((rows) => {
        if (!active) return;
        const map: Record<string, string> = {};
        for (const row of rows) {
          if (
            row.linkedClaimId &&
            row.referenceNo &&
            row.referenceNo !== 'JSON Import'
          ) {
            map[row.linkedClaimId] = row.referenceNo.trim();
          }
        }
        setOnlineRefByClaimId((prev) => ({ ...map, ...prev }));
      })
      .catch(() => {
        // Non-critical lookup for Online Ref on Ack Slip reprints
      });
    const onFocus = () => refreshOnlineAppsCount();
    window.addEventListener('focus', onFocus);
    return () => {
      active = false;
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  const applyPreApplicationToForm = (app: PreApplicationRecord) => {
    if (app.insuredNumber) setInsuredNumber(app.insuredNumber);
    if (app.insuredFullName) setInsuredFullName(app.insuredFullName);
    if (app.mobileNumber) setMobileNumber(app.mobileNumber);
    if (app.claimedAmount > 0) {
      setClaimedAmountStr(String(app.claimedAmount));
    }
    const rels = parseRelationsList(app.patientRelations);
    if (rels.length > 0) setPatientRelations(rels);
    setActivePreApp(app);
    setXeroxCheckedMap({});
    const detectedChildAge = extractChildAgeFromFamilyDetails(
      app.familyDetails,
      app.patientRelations
    );
    setXeroxChildAgeInput(detectedChildAge !== null ? String(detectedChildAge) : '');
    setIpLocked(false);
    setError(null);
    setRouteNotice(
      `Loaded ${app.fromJsonImport ? 'JSON application' : 'online application'} for ${app.insuredFullName} (${app.insuredNumber}). Verify Bill Type & Bank Details before saving.`
    );
  };

  const buildManualFormFromPreApp = (
    app: PreApplicationRecord
  ): { variant: ManualFormVariant; data: ManualApplicationFormData } => {
    const rels = parseRelationsList(app.patientRelations);
    const isFam = rels.some((r) => r !== 'Self');
    let parsedChecklist: ManualApplicationFormData['checklist'] | undefined;
    if (app.checklistJson) {
      try {
        const raw = JSON.parse(app.checklistJson) as ManualApplicationFormData['checklist'];
        if (raw && typeof raw === 'object') parsedChecklist = raw;
      } catch {
        parsedChecklist = undefined;
      }
    }
    const rawExtras = app as PreApplicationRecord & {
      otherRelationText?: unknown;
      familyMemberAge?: unknown;
    };
    const otherRelationText =
      typeof rawExtras.otherRelationText === 'string'
        ? rawExtras.otherRelationText.trim()
        : '';
    const familyMemberAge =
      typeof rawExtras.familyMemberAge === 'string'
        ? rawExtras.familyMemberAge.trim()
        : typeof rawExtras.familyMemberAge === 'number'
          ? String(rawExtras.familyMemberAge)
          : '';
    const base = createInitialManualFormData({
      insuredFullName: app.insuredFullName,
      insuredNumber: app.insuredNumber,
      mobileNumber: app.mobileNumber,
      claimedAmount: app.claimedAmount > 0 ? String(app.claimedAmount) : '',
      patientRelations: rels,
      isFamilyMember:
        isFam ||
        Boolean(otherRelationText) ||
        Boolean(familyMemberAge) ||
        Boolean(app.familyDetails?.trim()),
      familyDetails: app.familyDetails,
      otherRelationText,
      familyMemberAge,
      prescriptionCount: app.prescriptionCount,
      cashBillCount: app.cashBillCount,
      address: app.address,
      place: app.place || undefined,
      date: app.applicationDate || autoDate,
      moRemarks: app.moRemarks,
      referredDetails: app.referredDetails,
      serialNumber: app.linkedSerialNumber || '',
      referenceNo: app.referenceNo && app.referenceNo !== 'JSON Import' ? app.referenceNo : '',
    });
    return {
      variant: app.formVariant,
      data: parsedChecklist ? { ...base, checklist: { ...base.checklist, ...parsedChecklist } } : base,
    };
  };
  const [justSentIds, setJustSentIds] = useState<Set<string>>(() => new Set());
  const [objectionSlabFilter, setObjectionSlabFilter] = useState<
    'all' | 'below_10000' | 'above_10000'
  >('all');

  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [ackReceipts, setAckReceipts] = useState<CreatedClaimReceipt[] | null>(
    null
  );
  const [selectedAckIds, setSelectedAckIds] = useState<Set<string>>(
    () => new Set()
  );
  const [printedAckIds, setPrintedAckIds] = useState<Set<string>>(() => {
    try {
      const raw = window.localStorage.getItem('ack_printed_ids_v1');
      if (!raw) return new Set();
      const arr = JSON.parse(raw);
      return Array.isArray(arr)
        ? new Set(arr.filter((v): v is string => typeof v === 'string'))
        : new Set();
    } catch {
      return new Set();
    }
  });
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Grievance Cell Committee application form pop-up state
  const [grievanceFormData, setGrievanceFormData] =
    useState<GrievanceCellFormData | null>(null);
  const [showGrievanceModal, setShowGrievanceModal] = useState(false);
  const [grievanceModalMode, setGrievanceModalMode] = useState<
    'edit' | 'preview'
  >('edit');
  const [activeRowGrievanceClaim, setActiveRowGrievanceClaim] =
    useState<ReimbursementClaim | null>(null);
  const [savingRowGrievance, setSavingRowGrievance] = useState(false);
  const [activeRowApprovalClaim, setActiveRowApprovalClaim] =
    useState<ReimbursementClaim | null>(null);
  const [activeRowApprovalNotice, setActiveRowApprovalNotice] = useState<
    string | null
  >(null);
  const [savingRowApproval, setSavingRowApproval] = useState(false);

  const nextGrievanceRefNo = useMemo(
    () => computeNextGrievanceRefNumber(existingClaims, autoFyShort),
    [existingClaims, autoFyShort]
  );

  useEffect(() => {
    let active = true;
    fetchStaffDirectory(actor.role === 'admin')
      .then((list) => {
        if (!active) return;
        setStaffDirectory(list.filter((s) => s.active));
      })
      .catch(() => {
        // Non-blocking: general Case Work queue routing remains available
      });
    return () => {
      active = false;
    };
  }, [actor.role]);

  const caseworkLogins = useMemo(() => {
    const caseworkers = staffDirectory.filter((s) => s.role === 'casework');
    const pharmacists = staffDirectory.filter((s) => s.role === 'pharmacist');
    return [...caseworkers, ...pharmacists];
  }, [staffDirectory]);

  // Once a bill is sent to VERIFIER or returned as Objection, hide it from the fresh pending list in Bill Receive
  // (objected bills appear in the dedicated Objection Bills section below).
  const pendingIntakeClaims = useMemo(
    () =>
      existingClaims.filter(
        (c) =>
          !justSentIds.has(c.id) &&
          !c.isObjected &&
          !c.sentToCasework &&
          !c.assignedCaseworkUsername &&
          !c.pharmacistUsername &&
          c.status === 'received'
      ),
    [existingClaims, justSentIds]
  );

  const objectedIntakeClaims = useMemo(
    () =>
      existingClaims.filter(
        (c) =>
          !justSentIds.has(c.id) &&
          Boolean(c.isObjected) &&
          c.status === 'received'
      ),
    [existingClaims, justSentIds]
  );

  const objectedBelowCount = useMemo(
    () =>
      objectedIntakeClaims.filter(
        (c) =>
          (Number(c.claimedAmount) || 0) <= 10000 &&
          (Number(c.approvedAmount) || 0) <= 10000
      ).length,
    [objectedIntakeClaims]
  );

  const objectedAboveCount = objectedIntakeClaims.length - objectedBelowCount;

  const filteredObjectedClaims = useMemo(() => {
    if (objectionSlabFilter === 'all') return objectedIntakeClaims;
    return objectedIntakeClaims.filter((c) => {
      const above =
        (Number(c.claimedAmount) || 0) > 10000 ||
        (Number(c.approvedAmount) || 0) > 10000;
      return objectionSlabFilter === 'above_10000' ? above : !above;
    });
  }, [objectedIntakeClaims, objectionSlabFilter]);

  const matchedBank = useMemo(() => {
    const trimmed = insuredNumber.trim();
    if (!trimmed) return null;
    return bankMap[normalizeIpKey(trimmed)] || null;
  }, [insuredNumber, bankMap]);

  const handleInsuredNumberChange = (val: string) => {
    const digits = val.replace(/\D/g, '').slice(0, 10);
    setInsuredNumber(digits);
    setIpLocked(digits.length === 10);

    const key = digits.length > 0 ? normalizeIpKey(digits) : '';
    const found = key ? bankMap[key] : undefined;
    if (found) {
      if (!insuredFullName.trim()) {
        setInsuredFullName((found.insuredName || '').toUpperCase());
      }
      if (!mobileNumber.trim() && found.mobileNumber) {
        setMobileNumber(found.mobileNumber.replace(/\D/g, '').slice(0, 10));
      }
      setEditingBank(false);
      setAccountHolderName((found.accountHolderName || '').toUpperCase());
      setAccountNumber(found.accountNumber || '');
      setBankName((found.bankName || '').toUpperCase());
      setBranchName((found.branchName || '').toUpperCase());
      setIfscCode(found.ifscCode || '');
      setMicrCode(found.micrCode || '');
      setAutoFilledIpKey(key);
    } else if (autoFilledIpKey && autoFilledIpKey !== key) {
      setEditingBank(false);
      setAccountHolderName('');
      setAccountNumber('');
      setBankName('');
      setBranchName('');
      setIfscCode('');
      setMicrCode('');
      setAutoFilledIpKey(null);
    }
  };

  const handleBankEnglishChange = (
    setter: React.Dispatch<React.SetStateAction<string>>,
    raw: string,
    maxLen: number
  ) => {
    const { value, strippedNonEnglish } = sanitizeEnglishBankText(raw, maxLen);
    if (strippedNonEnglish) {
      setBankLangWarning(
        'English letters only — Kannada characters are not supported in bank details.'
      );
    } else if (bankLangWarning) {
      setBankLangWarning(null);
    }
    setter(value);
  };

  const duplicateAccountOwner = useMemo(() => {
    const cleanAcc = accountNumber.replace(/\s+/g, '').trim();
    if (cleanAcc.length < VALIDATION_LIMITS.ACCOUNT_MIN) return null;
    const myKey = insuredNumber.trim() ? normalizeIpKey(insuredNumber.trim()) : '';
    return (
      Object.values(bankMap).find(
        (b) =>
          b.ipKey !== myKey &&
          (b.accountNumber || '').replace(/\s+/g, '').trim() === cleanAcc
      ) || null
    );
  }, [accountNumber, bankMap, insuredNumber]);

  const handleMobileChange = (val: string) => {
    const digits = val.replace(/\D/g, '').slice(0, 10);
    setMobileNumber(digits);
  };

  const parsedClaimAmount = useMemo(
    () => Math.max(0, parseFloat(claimedAmountStr) || 0),
    [claimedAmountStr]
  );

  const buildPrefilledGrievanceForm = (
    existing?: GrievanceCellFormData | null,
    overrideRelation?: PatientRelation
  ): GrievanceCellFormData => {
    const rel = overrideRelation || patientRelation;
    const intakeIpName = insuredFullName.trim();
    const intakeIpNo = insuredNumber.trim();
    const intakeAmount = claimedAmountStr.trim();
    const base = createDefaultGrievanceFormData({
      ipName: intakeIpName,
      ipCardNo: intakeIpNo,
      relationship: rel,
      approxAmountClaimed: intakeAmount,
      dateOfRegistration: '',
      dated: toSlashDate(autoDate),
    });
    if (!existing) {
      return {
        ...base,
        refNumber: nextGrievanceRefNo,
      };
    }
    return {
      ...base,
      ...existing,
      refNumber: existing.refNumber || nextGrievanceRefNo,
      ipName: intakeIpName || existing.ipName,
      ipCardNo: intakeIpNo || existing.ipCardNo,
      patientName:
        rel === 'Self'
          ? intakeIpName || existing.patientName
          : existing.patientName || '',
      relationship: rel || existing.relationship,
      esicBranchOffice: existing.esicBranchOffice || base.esicBranchOffice,
      approxAmountClaimed: intakeAmount || existing.approxAmountClaimed,
      dateOfRegistration: existing.dateOfRegistration || '',
      dated: existing.dated || base.dated,
    };
  };

  const handleBillTypeChange = (nextType: BillType) => {
    setBillType(nextType);
    if (nextType === 'Grievance Cell Bill') {
      const nextDraft = buildPrefilledGrievanceForm(grievanceFormData);
      setGrievanceFormData(nextDraft);
      setCaseworkRoute('none');
      setGrievanceModalMode('edit');
      setShowGrievanceModal(true);
    }
  };

  const updateInlineGrievanceApproval = (
    patch: Partial<
      Pick<
        GrievanceCellFormData,
        | 'sentToApprovalDate'
        | 'hospitalApprovalStatus'
        | 'hospitalApprovalDate'
        | 'hospitalApprovalRemarks'
      >
    >
  ) => {
    setGrievanceFormData((prev) => ({
      ...buildPrefilledGrievanceForm(prev),
      ...patch,
    }));
  };

  const buildRowGrievanceBase = (
    c: ReimbursementClaim
  ): GrievanceCellFormData =>
    parseGrievanceFormJson(c.grievanceFormJson) ||
    createDefaultGrievanceFormData({
      ipName: c.insuredFullName,
      ipCardNo: c.insuredNumber,
      relationship: c.patientRelation || 'Self',
      approxAmountClaimed: String(c.claimedAmount || ''),
      dateOfRegistration: '',
      dated: toSlashDate(c.receivedDate, c.receivedDateIso),
    });

  const handleSaveRowGrievanceForm = async (data: GrievanceCellFormData) => {
    if (!activeRowGrievanceClaim) return;
    setSavingRowGrievance(true);
    try {
      const existingParsed = parseGrievanceFormJson(
        activeRowGrievanceClaim.grievanceFormJson
      );
      const merged: GrievanceCellFormData = {
        ...data,
        sentToApprovalDate:
          data.sentToApprovalDate ?? existingParsed?.sentToApprovalDate ?? '',
        hospitalApprovalStatus:
          data.hospitalApprovalStatus ??
          existingParsed?.hospitalApprovalStatus ??
          '',
        hospitalApprovalDate:
          data.hospitalApprovalDate ??
          existingParsed?.hospitalApprovalDate ??
          '',
        hospitalApprovalRemarks:
          data.hospitalApprovalRemarks ??
          existingParsed?.hospitalApprovalRemarks ??
          '',
      };
      const serialized = serializeGrievanceFormPreservingExtras(
        merged,
        activeRowGrievanceClaim.grievanceFormJson
      );
      await updateClaimGrievanceForm({
        claim: activeRowGrievanceClaim,
        grievanceFormJson: serialized,
        actor,
      });
      setRouteNotice(
        `Grievance Cell application form saved for bill ${activeRowGrievanceClaim.serialNumber}.`
      );
      setActiveRowGrievanceClaim((prev) =>
        prev ? { ...prev, grievanceFormJson: serialized } : prev
      );
      onClaimDeleted();
    } finally {
      setSavingRowGrievance(false);
    }
  };

  const handleSaveRowHospitalApproval = async (
    updated: GrievanceCellFormData,
    alsoSendToVerifier: boolean
  ) => {
    if (!activeRowApprovalClaim) return;
    const claim = activeRowApprovalClaim;
    setSavingRowApproval(true);
    try {
      const serialized = serializeGrievanceFormPreservingExtras(
        updated,
        claim.grievanceFormJson
      );
      await updateClaimGrievanceForm({
        claim,
        grievanceFormJson: serialized,
        actor,
      });

      if (alsoSendToVerifier) {
        const targetStaff =
          listCaseworkTarget !== 'queue'
            ? caseworkLogins.find((s) => s.uid === listCaseworkTarget) || null
            : null;
        await sendClaimToCasework({
          claim: { ...claim, grievanceFormJson: serialized },
          actor,
          targetCasework: targetStaff
            ? {
                uid: targetStaff.uid,
                username: targetStaff.username,
                displayName: targetStaff.displayName,
              }
            : null,
        });
        setJustSentIds((prev) => {
          const next = new Set(prev);
          next.add(claim.id);
          return next;
        });
        setRouteNotice(
          targetStaff
            ? `Approved by ESI Hospital, Mysore. Bill ${claim.serialNumber} sent to VERIFIER login @${targetStaff.username}.`
            : `Approved by ESI Hospital, Mysore. Bill ${claim.serialNumber} sent to VERIFIER.`
        );
      } else {
        const statusSummary =
          updated.hospitalApprovalStatus === 'approved'
            ? `Approved by ESI Hospital, Mysore (${updated.hospitalApprovalDate})`
            : updated.hospitalApprovalStatus === 'objection'
              ? `Objection from ESI Hospital, Mysore (${updated.hospitalApprovalDate})`
              : updated.sentToApprovalDate
                ? `Sent to ESI Hospital, Mysore for Approval (${updated.sentToApprovalDate})`
                : 'Updated';
        setRouteNotice(
          `Bill ${claim.serialNumber}: ${statusSummary}.`
        );
      }

      setActiveRowApprovalClaim(null);
      setActiveRowApprovalNotice(null);
      onClaimDeleted();
    } finally {
      setSavingRowApproval(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || submittingRef.current) return;
    setError(null);
    setRouteNotice(null);
    setSavedBankNotice(null);

    const cleanIp = insuredNumber.trim();
    const cleanMobile = mobileNumber.trim();

    if (!/^\d{10}$/.test(cleanIp)) {
      setError('Please enter a mandatory 10-digit Insured Number (IP).');
      return;
    }
    if (!/^\d{10}$/.test(cleanMobile)) {
      setError('Please enter a mandatory 10-digit Mobile Number.');
      return;
    }
    if (insuredFullName.trim().length < VALIDATION_LIMITS.INSURED_NAME_MIN) {
      setError('Please enter the Insured Person Name (IP).');
      return;
    }
    if (parsedClaimAmount <= 0) {
      setError('Please enter a valid Claim Amount (Rs.) greater than 0.');
      return;
    }

    const useMatched = Boolean(matchedBank) && !editingBank;
    const effectiveAccountHolder = (
      useMatched
        ? matchedBank!.accountHolderName || ''
        : accountHolderName
    )
      .replace(/[^A-Za-z0-9 .,&'()/-]/g, '')
      .trim()
      .toUpperCase();
    const effectiveAccount = (
      useMatched ? matchedBank!.accountNumber : accountNumber
    ).trim();
    const effectiveBankName = (
      useMatched ? matchedBank!.bankName : bankName
    )
      .replace(/[^A-Za-z0-9 .,&'()/-]/g, '')
      .trim()
      .toUpperCase();
    const effectiveBranchName = (
      useMatched ? matchedBank!.branchName : branchName
    )
      .replace(/[^A-Za-z0-9 .,&'()/-]/g, '')
      .trim()
      .toUpperCase();
    const effectiveIfsc = (useMatched ? matchedBank!.ifscCode : ifscCode)
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    const effectiveMicr = (useMatched ? matchedBank!.micrCode || '' : micrCode)
      .trim()
      .replace(/\D/g, '');

    if (effectiveAccountHolder.length < 2) {
      setError(
        useMatched
          ? 'Please click "Edit Bank Details" and enter the "Name as per Bank Account" in English (Kannada not supported) before saving.'
          : 'Please enter the "Name as per Bank Account" in English (Kannada not supported) before saving.'
      );
      return;
    }
    if (effectiveAccount.length < VALIDATION_LIMITS.ACCOUNT_MIN) {
      setError(
        'Bank details are mandatory: please enter a valid Account Number before saving.'
      );
      return;
    }
    if (effectiveBankName.length < VALIDATION_LIMITS.BANK_NAME_MIN) {
      setError(
        'Bank details are mandatory: please enter the Bank Name in English before saving.'
      );
      return;
    }
    if (effectiveBranchName.length < VALIDATION_LIMITS.BRANCH_NAME_MIN) {
      setError(
        'Bank details are mandatory: please enter the Branch Name in English before saving.'
      );
      return;
    }
    if (effectiveIfsc.length < VALIDATION_LIMITS.IFSC_MIN) {
      setError(
        'Bank details are mandatory: please enter a valid IFSC Code before saving.'
      );
      return;
    }

    const selectedStaff =
      caseworkRoute !== 'none' && caseworkRoute !== 'queue'
        ? caseworkLogins.find((s) => s.uid === caseworkRoute) || null
        : null;
    const sentToCasework = caseworkRoute !== 'none';

    const preparedGrievanceData: GrievanceCellFormData | null =
      billType === 'Grievance Cell Bill'
        ? (() => {
            const base = buildPrefilledGrievanceForm(grievanceFormData);
            const sentDate = formatCompactDateToSlash(
              (base.sentToApprovalDate || '').trim()
            );
            const status: '' | 'approved' | 'objection' =
              base.hospitalApprovalStatus === 'approved' ||
              base.hospitalApprovalStatus === 'objection'
                ? base.hospitalApprovalStatus
                : '';
            const decisionDate =
              status === ''
                ? ''
                : formatCompactDateToSlash(
                    (base.hospitalApprovalDate || '').trim()
                  );
            return {
              ...base,
              sentToApprovalDate: sentDate,
              hospitalApprovalStatus: status,
              hospitalApprovalDate: decisionDate,
              hospitalApprovalRemarks: (
                base.hospitalApprovalRemarks || ''
              ).trim(),
            };
          })()
        : null;

    if (preparedGrievanceData) {
      if (
        preparedGrievanceData.hospitalApprovalStatus !== '' &&
        !preparedGrievanceData.hospitalApprovalDate
      ) {
        setError(
          preparedGrievanceData.hospitalApprovalStatus === 'approved'
            ? 'Please enter the manual date for "Approved by ESI Hospital, Mysore".'
            : 'Please enter the manual date for "Objection from ESI Hospital, Mysore".'
        );
        return;
      }
      if (
        sentToCasework &&
        !isGrievanceApprovedForVerifier(preparedGrievanceData)
      ) {
        setError(
          'Grievance Cell bills can only be sent to VERIFIER after entering the Sent to Approval date, selecting "Approved by ESI Hospital, Mysore", and entering the Approved date. Choose "Hold in Bill Receive" to save first.'
        );
        return;
      }
    }

    const effectiveSpectaclesAutoObjection =
      billType === 'Spectacles' &&
      spectaclesCheck &&
      !spectaclesCheck.eligible &&
      !(isAdminActor && spectaclesAdminOverride) &&
      spectaclesSaveAsObjection
        ? (spectaclesObjectionDraft.trim() || autoSpectaclesObjectionText).slice(
            0,
            VALIDATION_LIMITS.OBJECTION_REASON_MAX
          )
        : '';

    if (billType === 'Spectacles' && spectaclesCheck && !spectaclesCheck.eligible) {
      if (isAdminActor && spectaclesAdminOverride) {
        if (spectaclesOverrideReason.trim().length < 5) {
          setError(
            'To proceed with Admin Override, enter a written reason (min. 5 characters).'
          );
          return;
        }
      } else if (!spectaclesSaveAsObjection || effectiveSpectaclesAutoObjection.length < 2) {
        const first = spectaclesCheck.conflicts[0];
        setError(
          `Blocked — Spectacles 5-Year Rule: ${first.matchedRelation}${first.matchedPatientName ? ` (${first.matchedPatientName})` : ''} already claimed${first.existingClaim ? ` (S.No ${first.existingClaim.serialNumber})` : ''} on ${first.referenceDateDisplay}. Next eligible: ${first.nextEligibleDisplay}. Enable "Record in Objection Column" to log it with full DC Bill details.`
        );
        return;
      }
    }

    // Database-wide duplicate check across ALL years and ALL staff (even Intake-only users)
    let allChecksForIp: Array<{
      serialNumber: string;
      receivedDate: string;
      receivedDateIso: string;
      billType: string;
      claimedAmount: number;
      status: string;
    }> = existingClaims
      .filter((c) => (c.insuredNumber || '').trim() === cleanIp)
      .map((c) => ({
        serialNumber: c.serialNumber,
        receivedDate: c.receivedDate,
        receivedDateIso: c.receivedDateIso,
        billType: c.billType || 'Medicine',
        claimedAmount: Number(c.claimedAmount) || 0,
        status: c.status,
      }));
    try {
      const canReadAllForIp =
        isAdminActor || hasVerifierAccess(actor) || hasMisReportAccess(actor);
      const dbResult = await fetchClaimsByIpForChecks({
        ipNumber: cleanIp,
        canReadAllClaims: canReadAllForIp,
        localClaims: existingClaims,
      });
      if (dbResult.checks.length > 0) {
        allChecksForIp = dbResult.checks.map((c) => ({
          serialNumber: c.serialNumber,
          receivedDate: c.receivedDate,
          receivedDateIso: c.receivedDateIso,
          billType: c.billType || 'Medicine',
          claimedAmount: Number(c.claimedAmount) || 0,
          status: c.status,
        }));
      }
    } catch {
      // Fall back to loaded claims if offline
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    const exactAmountDup = allChecksForIp.find(
      (c) =>
        c.status !== 'rejected' &&
        Math.abs(c.claimedAmount - parsedClaimAmount) < 0.01
    );
    const sameDayTypeDup = !exactAmountDup
      ? allChecksForIp.find(
          (c) =>
            c.status !== 'rejected' &&
            c.receivedDateIso === todayIso &&
            c.billType === billType
        )
      : undefined;
    const duplicateMatch = exactAmountDup || sameDayTypeDup;

    const ok = await confirmAction({
      tone: 'save',
      title: effectiveSpectaclesAutoObjection
        ? 'Save as Objected Bill (5-Yr Spectacles Repeat)?'
        : duplicateMatch
          ? 'Possible Duplicate Bill — Save Anyway?'
          : 'Save Received Bill?',
      message: effectiveSpectaclesAutoObjection
        ? 'This repeat Spectacles claim will be saved directly under BILL RECEIVE → Objection Bills and MIS REPORT → Objections with the last 5 years DC Bill details entered automatically.'
        : exactAmountDup
          ? `A bill with IP ${cleanIp} and Rs. ${formatRs(parsedClaimAmount)} already exists (S.No ${exactAmountDup.serialNumber}, received ${exactAmountDup.receivedDate}). Confirm only if this is a new separate bill.`
          : sameDayTypeDup
            ? `A ${billType} bill for IP ${cleanIp} was already received today (S.No ${sameDayTypeDup.serialNumber}, Rs. ${formatRs(sameDayTypeDup.claimedAmount)}). Confirm only if this is a separate bill.`
            : 'Please verify the bill and bank details below before saving to the ledger.',
      details: [
        ...(effectiveSpectaclesAutoObjection
          ? [
              {
                label: 'Objection Column',
                value: effectiveSpectaclesAutoObjection,
              },
            ]
          : []),
        ...(duplicateMatch && !effectiveSpectaclesAutoObjection
          ? [
              {
                label: 'Existing Bill',
                value: `${duplicateMatch.serialNumber} (${duplicateMatch.receivedDate})`,
              },
            ]
          : []),
        { label: 'IP Number', value: cleanIp },
        { label: 'IP Name', value: insuredFullName.trim() },
        { label: 'Claim Amount', value: `Rs. ${formatRs(parsedClaimAmount)}` },
        { label: 'Bank Account Name', value: effectiveAccountHolder },
        { label: 'Account No.', value: effectiveAccount },
        { label: 'IFSC', value: effectiveIfsc },
        ...(effectiveSpectaclesAutoObjection
          ? [
              {
                label: 'Saved To',
                value: 'Objection Bills & MIS Report (Held)',
              },
            ]
          : [
              {
                label: 'Send To',
                value: sentToCasework
                  ? selectedStaff
                    ? `@${selectedStaff.username}`
                    : 'VERIFIER'
                  : 'Hold in Bill Receive',
              },
            ]),
      ],
      confirmLabel: effectiveSpectaclesAutoObjection
        ? 'Save to Objection Bills'
        : duplicateMatch
          ? 'Save Separate Bill'
          : 'Confirm & Save Bill',
    });
    if (!ok) return;
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      if (activePreApp && !activePreApp.fromJsonImport) {
        await assertPreApplicationStillPending(activePreApp.id);
      }
      const wasExistingBank = Boolean(matchedBank);
      const cleanName = insuredFullName.trim().toUpperCase();
      const receipts = await createBatchReimbursementClaims(
        {
          insuredFullName: cleanName,
          insuredNumber: cleanIp,
          mobileNumber: cleanMobile,
          accountHolderName: effectiveAccountHolder,
          accountNumber: effectiveAccount,
          bankName: effectiveBankName,
          branchName: effectiveBranchName,
          ifscCode: effectiveIfsc,
          micrCode: effectiveMicr,
          sentToCasework,
          assignedCasework: selectedStaff
            ? {
                uid: selectedStaff.uid,
                username: selectedStaff.username,
                displayName: selectedStaff.displayName,
              }
            : null,
          bills: [
            {
              patientRelation,
              billType,
              claimedAmount: parsedClaimAmount,
              grievanceFormJson: preparedGrievanceData
                ? serializeGrievanceForm(preparedGrievanceData)
                : undefined,
              diagnosisOrNotes:
                billType === 'Spectacles'
                  ? formatSpectaclesNotes({
                      patientName: spectaclesPatientName,
                      priorPaperDateIso: spectaclesPriorDate,
                      overrideReason:
                        spectaclesCheck &&
                        !spectaclesCheck.eligible &&
                        isAdminActor &&
                        spectaclesAdminOverride
                          ? `${spectaclesOverrideReason.trim()} (by @${actor.username})`
                          : '',
                    })
                  : undefined,
              autoObjectionReason: effectiveSpectaclesAutoObjection || undefined,
            },
          ],
        },
        actor,
        existingClaims
      );

      const onlineRef =
        activePreApp &&
        !activePreApp.fromJsonImport &&
        activePreApp.referenceNo &&
        activePreApp.referenceNo !== 'JSON Import'
          ? activePreApp.referenceNo.trim()
          : '';
      const enrichedReceipts: CreatedClaimReceipt[] = onlineRef
        ? receipts.map((r) => ({ ...r, referenceNo: onlineRef }))
        : receipts;

      if (onlineRef && enrichedReceipts[0]) {
        // Remember online ref immediately for reprints & skip auto-opening popup for paperless online apps
        setOnlineRefByClaimId((prev) => ({
          ...prev,
          [enrichedReceipts[0].id]: onlineRef,
        }));
        setLastOnlineSavedAck({
          serialNumber: enrichedReceipts[0].serialNumber,
          referenceNo: onlineRef,
          receipts: enrichedReceipts,
        });
      } else {
        setLastOnlineSavedAck(null);
        setAckReceipts(enrichedReceipts);
      }
      setSavedBankNotice({
        ipNumber: cleanIp,
        ipName: cleanName,
        accountHolderName: effectiveAccountHolder,
        accountNumber: effectiveAccount,
        bankName: effectiveBankName,
        ifscCode: effectiveIfsc,
        updated: wasExistingBank,
      });
      setInsuredNumber('');
      setIpLocked(false);
      setInsuredFullName('');
      setMobileNumber('');
      setPatientRelations(['Self']);
      setBillType('Medicine');
      setClaimedAmountStr('');
      setSpectaclesPatientName('');
      setSpectaclesPriorDate('');
      setSpectaclesAdminOverride(false);
      setSpectaclesOverrideReason('');
      setSpectaclesSaveAsObjection(true);
      setSpectaclesObjectionDraft('');
      setAccountHolderName('');
      setBankLangWarning(null);
      setAccountNumber('');
      setBankName('');
      setBranchName('');
      setIfscCode('');
      setMicrCode('');
      setEditingBank(false);
      setAutoFilledIpKey(null);
      setGrievanceFormData(null);
      setShowGrievanceModal(false);
      setCaseworkRoute('none');
      if (receipts[0]) {
        if (sentToCasework) {
          setRouteNotice(
            selectedStaff
              ? `Bill ${receipts[0].serialNumber} saved and sent to VERIFIER login @${selectedStaff.username}.`
              : `Bill ${receipts[0].serialNumber} saved and sent to VERIFIER.`
          );
          setHandoffPrintState({
            items: [{ claim: receipts[0], wasObjected: false }],
            sentByLabel: `@${actor.username} — ${actor.displayName}`,
            sentToLabel: selectedStaff
              ? `@${selectedStaff.username} — ${selectedStaff.displayName}`
              : 'VERIFIER Queue',
            sentAtDisplay: new Date().toLocaleString('en-GB', {
              day: '2-digit',
              month: '2-digit',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
              hour12: true,
            }),
            open: false,
          });
        }
        if (activePreApp && !activePreApp.fromJsonImport) {
          void markPreApplicationReceived(
            activePreApp.id,
            receipts[0].id,
            receipts[0].serialNumber,
            actor,
            activePreApp
          )
            .then(() => refreshOnlineAppsCount())
            .catch((syncErr) => {
              const msg =
                syncErr instanceof Error ? syncErr.message : '';
              if (
                msg.includes('already accepted') ||
                msg.includes('already processed')
              ) {
                setError(
                  `Bill ${receipts[0].serialNumber} was saved, but the linked online application could not be updated: ${msg}`
                );
              }
            });
        }
        setActivePreApp(null);
        setXeroxCheckedMap({});
        setXeroxChildAgeInput('');
        onClaimCreated(receipts[0].id);
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      let displayMsg = raw || 'Unable to save reimbursement bills.';
      try {
        const parsed = JSON.parse(raw) as { error?: string; path?: string };
        if (parsed.error) {
          displayMsg = parsed.path
            ? `${parsed.error} (${parsed.path})`
            : parsed.error;
        }
      } catch {
        // Use raw message
      }
      setError(displayMsg);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleSendRowToCasework = async (c: ReimbursementClaim) => {
    if (sendingCaseworkId) return;
    const isAlreadyProgressed =
      !c.isObjected &&
      (Boolean(c.sentToVerify) ||
        Boolean(c.sentToDcBill) ||
        Boolean(c.sentToStatement) ||
        Boolean(c.forwardedToPayment) ||
        c.status === 'statement_ready' ||
        c.status === 'settled' ||
        c.status === 'rejected');
    if (isAlreadyProgressed) return;

    if (c.billType === 'Grievance Cell Bill') {
      const gData = buildRowGrievanceBase(c);
      if (!isGrievanceApprovedForVerifier(gData)) {
        setActiveRowApprovalNotice(
          gData.hospitalApprovalStatus === 'objection'
            ? 'This bill currently has an "Objection from ESI Hospital, Mysore". Update it to "Approved by ESI Hospital, Mysore" with the manual date before sending to VERIFIER.'
            : 'Enter the manual date for "Sent to ESI Hospital, Mysore for Approval", select "Approved by ESI Hospital, Mysore", and enter the Approved date before sending to VERIFIER.'
        );
        setActiveRowApprovalClaim(c);
        return;
      }
    }

    const targetStaff =
      listCaseworkTarget !== 'queue'
        ? caseworkLogins.find((s) => s.uid === listCaseworkTarget) || null
        : null;
    const ok = await confirmAction({
      tone: 'forward',
      title: c.isObjected
        ? 'Re-send Bill to VERIFIER?'
        : 'Send Bill to VERIFIER?',
      message: targetStaff
        ? `Confirm sending this bill to @${targetStaff.username}.`
        : 'Confirm sending this bill to the VERIFIER queue.',
      details: [
        { label: 'S.No', value: c.serialNumber },
        { label: 'IP Name', value: c.insuredFullName },
        { label: 'Claim Amount', value: `Rs. ${formatRs(c.claimedAmount)}` },
      ],
      confirmLabel: 'Send Bill',
    });
    if (!ok) return;
    setError(null);
    setRouteNotice(null);
    setSendingCaseworkId(c.id);

    try {
      await sendClaimToCasework({
        claim: c,
        actor,
        targetCasework: targetStaff
          ? {
              uid: targetStaff.uid,
              username: targetStaff.username,
              displayName: targetStaff.displayName,
            }
          : null,
      });
      setJustSentIds((prev) => {
        const next = new Set(prev);
        next.add(c.id);
        return next;
      });
      setRouteNotice(
        targetStaff
          ? `Bill ${c.serialNumber} sent to VERIFIER login @${targetStaff.username}.`
          : `Bill ${c.serialNumber} sent to VERIFIER.`
      );
      setShowReceivedPrintModal(false);
      setHandoffPrintState({
        items: [{ claim: c, wasObjected: Boolean(c.isObjected) }],
        sentByLabel: `@${actor.username} — ${actor.displayName}`,
        sentToLabel: targetStaff
          ? `@${targetStaff.username} — ${targetStaff.displayName}`
          : 'VERIFIER Queue',
        sentAtDisplay: new Date().toLocaleString('en-GB', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        }),
        open: true,
      });
      onClaimDeleted();
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      let displayMsg = raw || 'Unable to send bill to VERIFIER.';
      try {
        const parsed = JSON.parse(raw) as { error?: string };
        if (parsed.error) displayMsg = parsed.error;
      } catch {
        // Use raw message
      }
      setError(displayMsg);
    } finally {
      setSendingCaseworkId(null);
    }
  };

  const canDeleteClaim = (c: ReimbursementClaim): boolean => {
    if (actor.role === 'admin') return true;
    if (c.status !== 'received') return false;
    return c.receivedByUid === actor.uid || isReviewerRole(actor.role);
  };

  const toClaimReceipt = (c: ReimbursementClaim): CreatedClaimReceipt => ({
    id: c.id,
    serialNumber: c.serialNumber,
    receivedDate: c.receivedDate,
    insuredFullName: c.insuredFullName,
    insuredNumber: c.insuredNumber,
    mobileNumber: c.mobileNumber,
    patientRelation: (c.patientRelation as PatientRelation) || 'Self',
    billType: (c.billType as BillType) || 'Medicine',
    claimedAmount: c.claimedAmount,
    receivedByUsername: c.receivedByUsername,
    receivedByName: c.receivedByName,
    referenceNo: onlineRefByClaimId[c.id] || undefined,
  });

  const handleDeleteWrongBill = async (c: ReimbursementClaim) => {
    setError(null);
    setDeletingId(c.id);
    try {
      await deleteReimbursementClaim(c.id);
      setConfirmDeleteId(null);
      setSelectedAckIds((prev) => {
        if (!prev.has(c.id)) return prev;
        const next = new Set(prev);
        next.delete(c.id);
        return next;
      });
      onClaimDeleted();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to delete received bill.'
      );
    } finally {
      setDeletingId(null);
    }
  };

  const openReceiptForClaim = (c: ReimbursementClaim) => {
    setAckReceipts([toClaimReceipt(c)]);
  };

  const toggleAckSelection = (claimId: string) => {
    setSelectedAckIds((prev) => {
      const next = new Set(prev);
      if (next.has(claimId)) {
        next.delete(claimId);
      } else {
        next.add(claimId);
      }
      return next;
    });
  };

  const toggleSelectAllIds = (ids: string[]) => {
    if (ids.length === 0) return;
    setSelectedAckIds((prev) => {
      const allSelected = ids.every((id) => prev.has(id));
      const next = new Set(prev);
      if (allSelected) {
        ids.forEach((id) => next.delete(id));
      } else {
        ids.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const selectedAckClaims = useMemo(() => {
    if (selectedAckIds.size === 0) return [];
    const seen = new Set<string>();
    const list: ReimbursementClaim[] = [];
    for (const c of [...pendingIntakeClaims, ...filteredObjectedClaims]) {
      if (selectedAckIds.has(c.id) && !seen.has(c.id)) {
        seen.add(c.id);
        list.push(c);
      }
    }
    return list;
  }, [selectedAckIds, pendingIntakeClaims, filteredObjectedClaims]);

  const selectedAckTotal = useMemo(
    () => selectedAckClaims.reduce((sum, c) => sum + (Number(c.claimedAmount) || 0), 0),
    [selectedAckClaims]
  );

  const selectedAckHasSameIp = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of selectedAckClaims) {
      const k = (c.insuredNumber || '').trim().toUpperCase().replace(/\s+/g, '');
      if (k) counts.set(k, (counts.get(k) || 0) + 1);
    }
    return Array.from(counts.values()).some((n) => n > 1);
  }, [selectedAckClaims]);

  const openSelectedAcknowledgements = () => {
    if (selectedAckClaims.length === 0) return;
    setAckReceipts(selectedAckClaims.map(toClaimReceipt));
  };

  const selectedSendableClaims = useMemo(
    () =>
      selectedAckClaims.filter(
        (c) =>
          c.status === 'received' &&
          !c.sentToCasework &&
          (c.receivedByUid === actor.uid || isReviewerRole(actor.role))
      ),
    [selectedAckClaims, actor.uid, actor.role]
  );

  const handleBulkSendSelectedToCasework = async () => {
    if (bulkSendingCasework || selectedSendableClaims.length === 0) return;
    const readyToSend: ReimbursementClaim[] = [];
    const skippedGrievance: ReimbursementClaim[] = [];
    for (const c of selectedSendableClaims) {
      if (
        c.billType === 'Grievance Cell Bill' &&
        !isGrievanceApprovedForVerifier(buildRowGrievanceBase(c))
      ) {
        skippedGrievance.push(c);
      } else {
        readyToSend.push(c);
      }
    }
    if (readyToSend.length === 0) {
      setError(
        'Selected Grievance Cell bill(s) are still awaiting ESI Hospital, Mysore approval. Enter approval dates before sending to VERIFIER.'
      );
      return;
    }

    const targetStaff =
      listCaseworkTarget !== 'queue'
        ? caseworkLogins.find((s) => s.uid === listCaseworkTarget) || null
        : null;
    const readyTotal = readyToSend.reduce(
      (sum, c) => sum + (Number(c.claimedAmount) || 0),
      0
    );
    const ok = await confirmAction({
      tone: 'forward',
      title: `Send ${readyToSend.length} Bill${readyToSend.length === 1 ? '' : 's'} to VERIFIER?`,
      message: targetStaff
        ? `Confirm sending ${readyToSend.length} selected bill(s) to @${targetStaff.username}.`
        : `Confirm sending ${readyToSend.length} selected bill(s) to the VERIFIER queue.`,
      details: [
        { label: 'Bills Ready', value: String(readyToSend.length) },
        { label: 'Total Amount', value: `Rs. ${formatRs(readyTotal)}` },
        ...(skippedGrievance.length > 0
          ? [
              {
                label: 'Skipped (Unapproved Grievance)',
                value: String(skippedGrievance.length),
              },
            ]
          : []),
      ],
      confirmLabel: `Send ${readyToSend.length} to VERIFIER`,
    });
    if (!ok) return;

    setError(null);
    setRouteNotice(null);
    setBulkSendingCasework(true);
    let sentCount = 0;
    const sentIds: string[] = [];
    const sentItems: VerificationHandoffItem[] = [];
    const failedSerials: string[] = [];
    try {
      for (const c of readyToSend) {
        try {
          await sendClaimToCasework({
            claim: c,
            actor,
            targetCasework: targetStaff
              ? {
                  uid: targetStaff.uid,
                  username: targetStaff.username,
                  displayName: targetStaff.displayName,
                }
              : null,
          });
          sentCount += 1;
          sentIds.push(c.id);
          sentItems.push({ claim: c, wasObjected: Boolean(c.isObjected) });
        } catch {
          failedSerials.push(c.serialNumber);
        }
      }
      if (sentIds.length > 0) {
        setJustSentIds((prev) => {
          const next = new Set(prev);
          sentIds.forEach((id) => next.add(id));
          return next;
        });
        setSelectedAckIds((prev) => {
          const next = new Set(prev);
          sentIds.forEach((id) => next.delete(id));
          return next;
        });
        setShowReceivedPrintModal(false);
        setHandoffPrintState({
          items: sentItems,
          sentByLabel: `@${actor.username} — ${actor.displayName}`,
          sentToLabel: targetStaff
            ? `@${targetStaff.username} — ${targetStaff.displayName}`
            : 'VERIFIER Queue',
          sentAtDisplay: new Date().toLocaleString('en-GB', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: true,
          }),
          open: true,
        });
        onClaimDeleted();
      }
      const parts: string[] = [];
      if (sentCount > 0) {
        parts.push(
          targetStaff
            ? `Sent ${sentCount} bill${sentCount === 1 ? '' : 's'} to @${targetStaff.username}.`
            : `Sent ${sentCount} bill${sentCount === 1 ? '' : 's'} to VERIFIER.`
        );
      }
      if (skippedGrievance.length > 0) {
        parts.push(
          `Skipped ${skippedGrievance.length} unapproved Grievance Cell bill${skippedGrievance.length === 1 ? '' : 's'}.`
        );
      }
      if (parts.length > 0) setRouteNotice(parts.join(' '));
      if (failedSerials.length > 0) {
        setError(`Could not send: ${failedSerials.join(', ')}. Please try again.`);
      }
    } finally {
      setBulkSendingCasework(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-3.5 sm:space-y-6">
      <OfficeLetterhead />

      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-4 pb-3 sm:pb-4 border-b border-slate-200">
        <div className="min-w-0">
          <h1 className="text-base sm:text-xl font-bold text-slate-900 leading-snug">
            {labels.receivePageTitle}
          </h1>
          <p className="mt-0.5 sm:mt-1 text-[11px] sm:text-xs text-slate-500">
            Next Auto S.No{' '}
            <span className="font-mono font-semibold text-slate-900">
              {displayFirstSerial}
            </span>{' '}
            · Auto Date{' '}
            <span className="font-mono font-semibold text-slate-900">
              {autoDate}
            </span>{' '}
            · Receiving Staff{' '}
            <span className="font-mono text-slate-700">@{actor.username}</span>
            {nudiEnabled && (
              <>
                {' · '}
                <span className="text-teal-700 font-medium">
                  Nudi 6 ಕನ್ನಡ Typing Active
                </span>
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              const amtNum = Number((claimedAmountStr || '').replace(/,/g, '')) || 0;
              const autoVariant: ManualFormVariant =
                amtNum > 1000 ? 'above_1000' : 'below_1000';
              const isFam = patientRelations.some((r) => r !== 'Self');
              setManualFormState({
                variant: autoVariant,
                allowSendBack: true,
                data: createInitialManualFormData({
                  insuredFullName: insuredFullName.trim(),
                  insuredNumber: insuredNumber.trim(),
                  mobileNumber: mobileNumber.trim(),
                  claimedAmount: claimedAmountStr.trim(),
                  patientRelations: [...patientRelations],
                  isFamilyMember: isFam,
                  familyDetails: isFam
                    ? [
                        spectaclesPatientName.trim(),
                        patientRelations.filter((r) => r !== 'Self').join(', '),
                      ]
                        .filter(Boolean)
                        .join(', ')
                    : '',
                  date: autoDate,
                }),
              });
            }}
            className="px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>{bi('Application Forms', 'ಅರ್ಜಿ ನಮೂನೆಗಳು')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              refreshOnlineAppsCount();
              setShowOnlineAppsModal(true);
            }}
            className="px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Inbox className="w-3.5 h-3.5" />
            <span>
              {bi('Online Applications', 'ಆನ್‌ಲೈನ್ ಅರ್ಜಿಗಳು')}
              {pendingOnlineAppsCount > 0 ? ` (${pendingOnlineAppsCount})` : ''}
            </span>
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 sm:px-4 sm:py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            {bi('Back to Dashboard', 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ಗೆ ಹಿಂತಿರುಗಿ')}
          </button>
        </div>
      </div>

      {activePreApp && (
        <div className="bg-indigo-50 border border-indigo-200 rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-indigo-900">
          <span>
            Loaded from{' '}
            <strong>
              {activePreApp.fromJsonImport ? 'JSON Import' : 'Online Application'}
            </strong>
            : <strong>{activePreApp.insuredFullName}</strong> ({activePreApp.insuredNumber})
            {activePreApp.referenceNo ? ` · Ref: ${activePreApp.referenceNo}` : ''}
            . Save this bill to auto-link and generate S.No.
          </span>
          <button
            type="button"
            onClick={() => {
              setActivePreApp(null);
              setXeroxCheckedMap({});
              setXeroxChildAgeInput('');
            }}
            className="px-2 py-1 text-[11px] font-semibold text-indigo-800 bg-white border border-indigo-200 rounded hover:bg-indigo-100 whitespace-nowrap"
          >
            Unlink
          </button>
        </div>
      )}

      {lastOnlineSavedAck && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-950">
          <span>
            <strong>Saved S.No {lastOnlineSavedAck.serialNumber}</strong> (Online Ref:{' '}
            <span className="font-mono font-semibold">{lastOnlineSavedAck.referenceNo}</span>) — Ack Slip popup skipped since IP already tracks online.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setAckReceipts(lastOnlineSavedAck.receipts)}
              className="px-2.5 py-1 text-[11px] font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Ack Slip</span>
            </button>
            <button
              type="button"
              onClick={() => setLastOnlineSavedAck(null)}
              className="px-2 py-1 text-[11px] font-medium text-emerald-900 bg-white border border-emerald-300 rounded-md hover:bg-emerald-100 whitespace-nowrap"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5 sm:space-y-6">
        {/* Section 1: Automated Date, IP Details & Live Linked Bank Display */}
        <section className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-6">
          <h2 className="text-xs sm:text-sm font-semibold text-slate-900">
            {bi(
              '01. Insured Person (IP) Details & Auto Date',
              '01. ವಿಮಾ ವ್ಯಕ್ತಿ (IP) ವಿವರಗಳು ಮತ್ತು ಸ್ವಯಂ ದಿನಾಂಕ'
            )}
          </h2>

          <div className="mt-3 sm:mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                S.No / Financial Year (Auto)
              </label>
              <input
                type="text"
                readOnly
                value={displayFirstSerial}
                className="w-full px-3 py-2 text-sm font-mono font-semibold bg-slate-50 text-slate-900 border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Date (dd-mm-yyyy) (Auto)
              </label>
              <input
                type="text"
                readOnly
                value={autoDate}
                className="w-full px-3 py-2 text-sm font-mono font-semibold bg-slate-50 text-slate-900 border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-slate-700">
                  {labels.insuredNumber} *
                </label>
                {ipLocked ? (
                  <button
                    type="button"
                    onClick={() => setIpLocked(false)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 hover:underline"
                  >
                    <Unlock className="w-3 h-3" />
                    <span>Unlock</span>
                  </button>
                ) : (
                  <span className="text-[11px] font-mono text-slate-400">
                    {insuredNumber.length}/10
                  </span>
                )}
              </div>
              <div className="relative">
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  readOnly={ipLocked}
                  minLength={10}
                  maxLength={10}
                  value={insuredNumber}
                  onChange={(e) => handleInsuredNumberChange(e.target.value)}
                  placeholder="10-digit IP Number"
                  className={`w-full px-3 py-2 text-sm font-mono border rounded-lg focus:outline-none ${
                    ipLocked
                      ? 'bg-slate-100 border-teal-600 text-slate-900 font-semibold pr-8'
                      : 'bg-white border-slate-200 focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700'
                  }`}
                />
                {ipLocked && (
                  <Lock
                    className="w-3.5 h-3.5 text-teal-700 absolute right-2.5 top-3"
                    aria-label="10-digit IP Locked"
                  />
                )}
              </div>
              {ipLocked && (
                <p className="mt-1 text-[11px] text-teal-700">
                  Locked after 10 digits. Click Unlock to edit.
                </p>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-slate-700">
                  {labels.mobileNumber} *
                </label>
                <span className="text-[11px] font-mono text-slate-400">
                  {mobileNumber.length}/10
                </span>
              </div>
              <input
                type="text"
                inputMode="numeric"
                required
                minLength={10}
                maxLength={10}
                value={mobileNumber}
                onChange={(e) => handleMobileChange(e.target.value)}
                placeholder="10-digit mobile"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-4">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {labels.insuredName} *{' '}
                {nudiEnabled && (
                  <span className="text-[11px] text-teal-700 font-normal">
                    (Nudi 6 ಕನ್ನಡ typing enabled)
                  </span>
                )}
              </label>
              <NudiInput
                type="text"
                required
                value={insuredFullName}
                onValueChange={(val) => setInsuredFullName(val.toUpperCase())}
                placeholder="FULL NAME OF INSURED PERSON (ENGLISH OR KANNADA)"
                maxLength={VALIDATION_LIMITS.INSURED_NAME_MAX}
                className="w-full px-3 py-2 text-sm uppercase border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4">
              <div className="sm:col-span-2 lg:col-span-6">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  {labels.relationToIp} * (Select 1 or more)
                </span>
                <div
                  role="group"
                  aria-label={labels.relationToIp}
                  className="grid grid-cols-2 sm:grid-cols-3 gap-1.5"
                >
                  {PATIENT_RELATION_OPTIONS.map((rel) => {
                    const checked = patientRelations.includes(rel);
                    return (
                      <label
                        key={rel}
                        className={`flex items-center gap-1.5 px-2.5 py-2 text-xs rounded-lg border cursor-pointer select-none transition-colors ${
                          checked
                            ? 'bg-teal-50 border-teal-700 text-teal-900 font-semibold'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePatientRelation(rel)}
                          className="accent-teal-700 w-3.5 h-3.5 rounded shrink-0"
                        />
                        <span className="truncate">{rel}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-3">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {labels.billType} *
                </label>
                <select
                  aria-label={labels.billType}
                  value={billType}
                  onChange={(e) =>
                    handleBillTypeChange(e.target.value as BillType)
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                >
                  {BILL_TYPE_OPTIONS.map((bt) => (
                    <option key={bt} value={bt}>
                      {bt}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-3">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {labels.claimAmount} *
                </label>
                <input
                  type="number"
                  required
                  min="0.01"
                  step="0.01"
                  aria-label={labels.claimAmount}
                  value={claimedAmountStr}
                  onChange={(e) => setClaimedAmountStr(e.target.value)}
                  placeholder="10000.00"
                  className="w-full px-3 py-2 text-sm font-mono font-semibold border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>
            </div>

            {billType === 'Grievance Cell Bill' && (
              <div className="sm:col-span-2 lg:col-span-4 px-4 py-3.5 bg-amber-50/70 border border-amber-200 rounded-lg space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <FileText className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <div className="text-xs">
                      <p className="font-semibold text-amber-950">
                        Grievance Cell Committee Application Form
                      </p>
                      <p className="text-amber-800/90 mt-0.5">
                        {grievanceFormData?.ercFileNo ||
                        grievanceFormData?.privateHospitalName ||
                        grievanceFormData?.diagnosis
                          ? 'Extra application form details attached and ready to save & print on A4.'
                          : 'Exact ESI Hospital Mysore format ready. Fill out the extra form or print it directly.'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setGrievanceFormData((prev) =>
                          buildPrefilledGrievanceForm(prev)
                        );
                        setGrievanceModalMode('preview');
                        setShowGrievanceModal(true);
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-amber-900 bg-white border border-amber-300 rounded-lg hover:bg-amber-50 inline-flex items-center gap-1.5"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Print Preview</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setGrievanceFormData((prev) =>
                          buildPrefilledGrievanceForm(prev)
                        );
                        setGrievanceModalMode('edit');
                        setShowGrievanceModal(true);
                      }}
                      className="px-3.5 py-1.5 text-xs font-medium text-white bg-amber-700 rounded-lg hover:bg-amber-800 inline-flex items-center gap-1.5"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Open / Edit Form</span>
                    </button>
                  </div>
                </div>

                {/* ESI Hospital, Mysore — Manual Approval Tracking */}
                <div className="pt-3 border-t border-amber-200/80">
                  <p className="text-xs font-semibold text-amber-950 mb-2.5 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-amber-700" />
                    <span>{GRIEVANCE_HOSPITAL_LABELS.sectionTitle}</span>
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        {GRIEVANCE_HOSPITAL_LABELS.sentDateLabel}
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label={GRIEVANCE_HOSPITAL_LABELS.sentDateLabel}
                        value={grievanceFormData?.sentToApprovalDate || ''}
                        onChange={(e) =>
                          updateInlineGrievanceApproval({
                            sentToApprovalDate: e.target.value,
                          })
                        }
                        onBlur={(e) =>
                          updateInlineGrievanceApproval({
                            sentToApprovalDate: formatCompactDateToSlash(
                              e.target.value.trim()
                            ),
                          })
                        }
                        placeholder="DD/MM/YYYY (manual)"
                        maxLength={20}
                        className="w-full px-3 py-2 text-base sm:text-sm font-mono bg-white border border-amber-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/20 focus:border-amber-700"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        {GRIEVANCE_HOSPITAL_LABELS.statusLabel}
                      </label>
                      <select
                        aria-label={GRIEVANCE_HOSPITAL_LABELS.statusLabel}
                        value={grievanceFormData?.hospitalApprovalStatus || ''}
                        onChange={(e) => {
                          const val = e.target.value as
                            | ''
                            | 'approved'
                            | 'objection';
                          updateInlineGrievanceApproval({
                            hospitalApprovalStatus: val,
                            ...(val === '' ? { hospitalApprovalDate: '' } : {}),
                          });
                        }}
                        className="w-full px-3 py-2 text-base sm:text-sm bg-white border border-amber-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/20 focus:border-amber-700"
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
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        {grievanceFormData?.hospitalApprovalStatus === 'approved'
                          ? GRIEVANCE_HOSPITAL_LABELS.approvedDateLabel
                          : grievanceFormData?.hospitalApprovalStatus ===
                              'objection'
                            ? GRIEVANCE_HOSPITAL_LABELS.objectionDateLabel
                            : GRIEVANCE_HOSPITAL_LABELS.defaultDateLabel}
                        {grievanceFormData?.hospitalApprovalStatus ? ' *' : ''}
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        disabled={!grievanceFormData?.hospitalApprovalStatus}
                        aria-label="Approval or Objection Date"
                        value={grievanceFormData?.hospitalApprovalDate || ''}
                        onChange={(e) =>
                          updateInlineGrievanceApproval({
                            hospitalApprovalDate: e.target.value,
                          })
                        }
                        onBlur={(e) =>
                          updateInlineGrievanceApproval({
                            hospitalApprovalDate: formatCompactDateToSlash(
                              e.target.value.trim()
                            ),
                          })
                        }
                        placeholder={
                          grievanceFormData?.hospitalApprovalStatus
                            ? 'DD/MM/YYYY (manual)'
                            : 'Select status first'
                        }
                        maxLength={20}
                        className="w-full px-3 py-2 text-base sm:text-sm font-mono bg-white border border-amber-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/20 focus:border-amber-700 disabled:bg-amber-50/40 disabled:text-slate-400"
                      />
                    </div>
                  </div>

                  {grievanceFormData?.hospitalApprovalStatus && (
                    <div className="mt-2.5">
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        {grievanceFormData.hospitalApprovalStatus === 'objection'
                          ? GRIEVANCE_HOSPITAL_LABELS.objectionRemarksLabel
                          : GRIEVANCE_HOSPITAL_LABELS.remarksLabel}
                      </label>
                      <input
                        type="text"
                        value={grievanceFormData.hospitalApprovalRemarks || ''}
                        onChange={(e) =>
                          updateInlineGrievanceApproval({
                            hospitalApprovalRemarks: e.target.value,
                          })
                        }
                        placeholder={
                          grievanceFormData.hospitalApprovalStatus === 'objection'
                            ? 'Reason for objection from ESI Hospital, Mysore (optional)'
                            : 'Reference number or remark (optional)'
                        }
                        maxLength={600}
                        className="w-full px-3 py-2 text-base sm:text-sm bg-white border border-amber-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/20 focus:border-amber-700"
                      />
                    </div>
                  )}

                  <p className="text-[11px] text-amber-900/90 mt-2">
                    Enter dates manually (e.g. 24/12/2026). Bills remain in Bill Receive until marked{' '}
                    <strong>Approved by ESI Hospital, Mysore</strong> with both dates, after which you can send to VERIFIER.
                  </p>
                </div>
              </div>
            )}

            {billType === 'Spectacles' && (
              <div
                className={`sm:col-span-2 lg:col-span-4 px-4 py-3.5 rounded-lg border space-y-3 ${
                  spectaclesCheck && !spectaclesCheck.eligible
                    ? 'bg-rose-50/80 border-rose-300'
                    : 'bg-sky-50/60 border-sky-200'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <Eye
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        spectaclesCheck && !spectaclesCheck.eligible
                          ? 'text-rose-700'
                          : 'text-sky-700'
                      }`}
                    />
                    <div className="text-xs">
                      <p
                        className={`font-semibold ${
                          spectaclesCheck && !spectaclesCheck.eligible
                            ? 'text-rose-950'
                            : 'text-sky-950'
                        }`}
                      >
                        Spectacles 5-Year Eligibility Tracker (Once in 5 Years per Member)
                      </p>
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        Automatically checks IP No. + each selected family member. Rejected claims do not block re-submission.
                      </p>
                    </div>
                  </div>
                  {insuredNumber.trim() && spectaclesCheck && (
                    <span
                      className={`px-2 py-0.5 text-[11px] font-semibold rounded border ${
                        spectaclesCheck.eligible
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-rose-100 text-rose-900 border-rose-300'
                      }`}
                    >
                      {spectaclesCheck.eligible ? 'Eligible Now' : `Blocked (${spectaclesCheck.conflicts.length})`}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Patient / Family Member Name{' '}
                      {hasChildRelationSelected ? '(Recommended for Son/Daughter)' : '(Optional)'}
                    </label>
                    <input
                      type="text"
                      value={spectaclesPatientName}
                      onChange={(e) => setSpectaclesPatientName(e.target.value)}
                      placeholder={
                        hasChildRelationSelected
                          ? 'Enter exact child name to separate siblings'
                          : 'Optional exact member name'
                      }
                      className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600/20 focus:border-sky-700"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Old Paper Register Last Claim Date (Optional)
                    </label>
                    <input
                      type="date"
                      value={spectaclesPriorDate}
                      onChange={(e) => setSpectaclesPriorDate(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600/20 focus:border-sky-700"
                    />
                  </div>
                </div>

                {insuredNumber.trim() && spectaclesCheck && !spectaclesCheck.eligible && (
                  <div className="space-y-2 pt-2 border-t border-rose-200">
                    {spectaclesDcLoading && (
                      <p className="text-[11px] text-rose-800">
                        Fetching saved DC Bill details from last 5 years...
                      </p>
                    )}
                    {spectaclesCheck.conflicts.map((cf, idx) => {
                      const prevExtra = cf.existingClaim
                        ? spectaclesDcLookup.get(cf.existingClaim.id)
                        : undefined;
                      return (
                        <div
                          key={`${cf.existingClaim?.id || 'paper'}-${cf.relation}-${idx}`}
                          className="p-2.5 bg-white border border-rose-200 rounded-md text-xs text-rose-950 space-y-1"
                        >
                          <div className="font-semibold flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-700 shrink-0" />
                            <span>
                              {cf.matchedRelation}
                              {cf.matchedPatientName ? ` (${cf.matchedPatientName})` : ''} —{' '}
                              {cf.reason === 'active_pipeline'
                                ? 'Active claim in progress'
                                : cf.reason === 'prior_paper_within_5_years'
                                  ? 'Old paper register claim within 5 years'
                                  : 'Already settled within 5 years'}
                            </span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-3 gap-y-1 text-[11px] text-rose-900">
                            {cf.existingClaim && (
                              <div>
                                <span className="text-slate-500">Prev S.No:</span>{' '}
                                <span className="font-mono font-semibold">{cf.existingClaim.serialNumber}</span>
                              </div>
                            )}
                            <div>
                              <span className="text-slate-500">Claim Date:</span>{' '}
                              <span className="font-mono">{cf.referenceDateDisplay}</span>
                            </div>
                            {prevExtra?.dcBillNumber && (
                              <div>
                                <span className="text-slate-500">DC Bill:</span>{' '}
                                <span className="font-mono font-semibold">
                                  {prevExtra.dcBillNumber}
                                  {prevExtra.dcBillDate ? ` (${prevExtra.dcBillDate})` : ''}
                                </span>
                              </div>
                            )}
                            {prevExtra?.billNumber && (
                              <div>
                                <span className="text-slate-500">Bill No:</span>{' '}
                                <span className="font-mono">{prevExtra.billNumber}</span>
                              </div>
                            )}
                            {cf.existingClaim && (
                              <div>
                                <span className="text-slate-500">Claim / Sanct:</span>{' '}
                                <span className="font-mono">
                                  Rs. {formatRs(cf.existingClaim.claimedAmount)}
                                  {prevExtra?.sanctionedAmount
                                    ? ` / Rs. ${formatRs(prevExtra.sanctionedAmount)}`
                                    : cf.existingClaim.approvedAmount > 0
                                      ? ` / Rs. ${formatRs(cf.existingClaim.approvedAmount)}`
                                      : ''}
                                </span>
                              </div>
                            )}
                            <div>
                              <span className="text-slate-500">Status:</span>{' '}
                              <strong>{cf.statusLabel}</strong>
                            </div>
                            {prevExtra?.utrNumber && (
                              <div className="sm:col-span-2">
                                <span className="text-slate-500">Bank UTR:</span>{' '}
                                <span className="font-mono font-semibold">
                                  {prevExtra.utrNumber}
                                  {prevExtra.sanctionedDate ? ` (${prevExtra.sanctionedDate})` : ''}
                                </span>
                              </div>
                            )}
                            <div className="sm:col-span-2">
                              <span className="text-slate-500">Next Eligible:</span>{' '}
                              <strong className="font-mono">{cf.nextEligibleDisplay}</strong>
                              {cf.daysRemaining > 0 ? ` (${cf.daysRemaining} days left)` : ''}
                            </div>
                          </div>
                          {cf.missingChildNameHint && (
                            <p className="text-[11px] text-amber-800">
                              Tip: If this is for a different Son/Daughter, enter the exact child name above to separate siblings.
                            </p>
                          )}
                        </div>
                      );
                    })}

                    <div className="p-2.5 bg-white border border-rose-300 rounded-md space-y-2">
                      <label className="flex items-start gap-2 text-xs font-semibold text-rose-950 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={spectaclesSaveAsObjection && !(isAdminActor && spectaclesAdminOverride)}
                          disabled={isAdminActor && spectaclesAdminOverride}
                          onChange={(e) => setSpectaclesSaveAsObjection(e.target.checked)}
                          className="accent-rose-700 w-3.5 h-3.5 mt-0.5"
                        />
                        <span>
                          Auto-enter in Objection Column (Save directly to Objection Bills &amp; MIS Report with last 5-year DC Bill details)
                        </span>
                      </label>
                      {spectaclesSaveAsObjection && !(isAdminActor && spectaclesAdminOverride) && (
                        <div>
                          <textarea
                            rows={3}
                            maxLength={VALIDATION_LIMITS.OBJECTION_REASON_MAX}
                            value={spectaclesObjectionDraft}
                            onChange={(e) => setSpectaclesObjectionDraft(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-[11px] font-mono bg-rose-50/40 border border-rose-200 rounded text-rose-950 focus:outline-none focus:ring-2 focus:ring-rose-600/20"
                          />
                          <div className="mt-0.5 flex items-center justify-between text-[10px] text-slate-500">
                            <span>
                              {canReadDcBills
                                ? 'Auto-fetched from previous claim & saved DC Bill register.'
                                : 'Auto-fetched from previous claim record (Verifier adds DC Bill No. if needed).'}
                            </span>
                            <span className="font-mono">
                              {spectaclesObjectionDraft.length}/{VALIDATION_LIMITS.OBJECTION_REASON_MAX}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    {isAdminActor ? (
                      <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-md space-y-2">
                        <label className="flex items-center gap-2 text-xs font-semibold text-amber-950 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={spectaclesAdminOverride}
                            onChange={(e) => setSpectaclesAdminOverride(e.target.checked)}
                            className="accent-amber-700 w-3.5 h-3.5"
                          />
                          <span>Admin Override — Allow exceptional repeat Spectacles claim without Objection</span>
                        </label>
                        {spectaclesAdminOverride && (
                          <input
                            type="text"
                            value={spectaclesOverrideReason}
                            onChange={(e) => setSpectaclesOverrideReason(e.target.value)}
                            placeholder="Mandatory written justification (e.g., broken frame re-sanctioned by AIMO order)"
                            className="w-full px-3 py-1.5 text-xs bg-white border border-amber-300 rounded focus:outline-none focus:ring-2 focus:ring-amber-600/20"
                          />
                        )}
                      </div>
                    ) : !spectaclesSaveAsObjection ? (
                      <p className="text-[11px] font-semibold text-rose-800">
                        Saving without recording in Objection is blocked for non-Admin staff. Tick &quot;Auto-enter in Objection Column&quot; above to log this repeat claim cleanly.
                      </p>
                    ) : null}
                  </div>
                )}

                {insuredNumber.trim() && spectaclesCheck && spectaclesCheck.eligible && (
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      No active or settled Spectacles claim found in the last 5 years for{' '}
                      {patientRelations.join(', ')}
                      {spectaclesPatientName.trim() ? ` (${spectaclesPatientName.trim()})` : ''}.
                      {spectaclesCheck.history.some((h) => h.status === 'rejected')
                        ? ' (Previous rejected claim ignored — eligible to re-submit.)'
                        : ''}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Non-blocking Required Xerox Documents Verification Reminder */}
            <div className="sm:col-span-2 lg:col-span-4">
              <RequiredXeroxDocsCard
                key={activePreApp?.id || 'manual'}
                claimedAmount={parseFloat(claimedAmountStr) || 0}
                formVariantHint={activePreApp?.formVariant}
                relations={patientRelations}
                familyDetailsHint={activePreApp?.familyDetails}
                checkedMap={xeroxCheckedMap}
                onCheckedMapChange={setXeroxCheckedMap}
                childAgeInput={xeroxChildAgeInput}
                onChildAgeInputChange={setXeroxChildAgeInput}
                collapsible
                defaultExpanded={Boolean(activePreApp)}
                compact
              />
            </div>

            {/* Option to Send to VERIFIER */}
            <div className="sm:col-span-2 lg:col-span-4 pt-2 border-t border-slate-100">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Send to VERIFIER
              </label>
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <select
                  aria-label="Send to VERIFIER"
                  value={caseworkRoute}
                  onChange={(e) => setCaseworkRoute(e.target.value)}
                  className="w-full sm:w-96 px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                >
                  <option value="queue">VERIFIER</option>
                  {caseworkLogins.map((staff) => (
                    <option key={staff.uid} value={staff.uid}>
                      Send to @{staff.username} — {staff.displayName} (
                      {STAFF_ROLE_LABELS[staff.role]})
                    </option>
                  ))}
                  <option value="none">
                    {billType === 'Grievance Cell Bill'
                      ? 'Hold in Bill Receive (Pending ESI Hospital, Mysore)'
                      : 'Hold in Bill Receive'}
                  </option>
                </select>
                <span className="text-[11px] text-slate-500">
                  {billType === 'Grievance Cell Bill'
                    ? 'Held in Bill Receive until Approved by ESI Hospital, Mysore.'
                    : caseworkRoute === 'none'
                      ? 'Held in Bill Receive until you click Send to VERIFIER.'
                      : 'Sent bills appear immediately in VERIFIER.'}
                </span>
              </div>
            </div>
          </div>

          {/* Mandatory Bank Details Section */}
          <div className="mt-4 pt-4 border-t border-slate-100">
            {matchedBank && !editingBank ? (
              <div className="p-4 bg-teal-50/70 border border-teal-200 rounded-lg space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-teal-900">
                    <Landmark className="w-4 h-4 text-teal-700" />
                    <span>
                      INSURED PERSON (IP) BANK DETAILS — Linked Automatically
                      (IP: {matchedBank.insuredNumber})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAccountHolderName(
                        (matchedBank.accountHolderName || '').toUpperCase()
                      );
                      setAccountNumber(matchedBank.accountNumber || '');
                      setBankName(matchedBank.bankName || '');
                      setBranchName(matchedBank.branchName || '');
                      setIfscCode(matchedBank.ifscCode || '');
                      setMicrCode(matchedBank.micrCode || '');
                      setBankLangWarning(null);
                      setEditingBank(true);
                    }}
                    className="px-2.5 py-1 text-[11px] font-medium text-teal-800 bg-white border border-teal-300 rounded hover:bg-teal-50"
                  >
                    Edit Bank Details
                  </button>
                </div>
                {!(matchedBank.accountHolderName || '').trim() && (
                  <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-md flex items-center gap-2 text-[11px] text-amber-900">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    <span>
                      <strong>Name as per Bank Account</strong> is missing for
                      this saved IP record. Click{' '}
                      <strong>Edit Bank Details</strong> to enter it in English
                      before saving.
                    </span>
                  </div>
                )}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
                  <div>
                    <span className="block text-[11px] text-slate-500">
                      Name as per Bank Account
                    </span>
                    <span
                      className={`font-semibold ${
                        (matchedBank.accountHolderName || '').trim()
                          ? 'text-slate-900'
                          : 'text-amber-700'
                      }`}
                    >
                      {(matchedBank.accountHolderName || '').trim() ||
                        'Not entered'}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-slate-500">
                      Account Number
                    </span>
                    <span className="font-mono font-semibold text-slate-900">
                      {matchedBank.accountNumber}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-slate-500">
                      Bank Name
                    </span>
                    <span className="font-medium text-slate-900">
                      {matchedBank.bankName}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-slate-500">
                      Branch Name
                    </span>
                    <span className="text-slate-900">
                      {matchedBank.branchName}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-slate-500">
                      MICR Code
                    </span>
                    <span className="font-mono text-slate-900">
                      {matchedBank.micrCode || '—'}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-slate-500">
                      IFSC Code
                    </span>
                    <span className="font-mono font-semibold text-slate-900">
                      {matchedBank.ifscCode}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-4 bg-amber-50/50 border border-amber-200 rounded-lg space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                      <Landmark className="w-4 h-4 text-teal-700" />
                      <span>
                        02. Mandatory Bank Details (Required to Save Bill) *
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 pl-6">
                      English only (Kannada not supported). Saved automatically
                      to INSURED PERSON (IP) BANK DETAILS and auto-fetched into
                      Payment Annexure.
                    </p>
                  </div>
                  {matchedBank && editingBank && (
                    <button
                      type="button"
                      onClick={() => setEditingBank(false)}
                      className="text-[11px] font-medium text-slate-600 hover:underline"
                    >
                      Use Saved Bank Details
                    </button>
                  )}
                </div>

                {/* Extra column: Name as per Bank Account (never auto-filled from IP name, English only) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                  <div className="sm:col-span-2 lg:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Name as per Bank Account *
                    </label>
                    <input
                      type="text"
                      lang="en"
                      required
                      value={accountHolderName}
                      onChange={(e) =>
                        handleBankEnglishChange(
                          setAccountHolderName,
                          e.target.value,
                          VALIDATION_LIMITS.ACCOUNT_HOLDER_MAX
                        )
                      }
                      placeholder="EXACT PASSBOOK NAME (ENGLISH)"
                      maxLength={VALIDATION_LIMITS.ACCOUNT_HOLDER_MAX}
                      className="w-full px-3 py-2 text-xs uppercase bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Account Number *
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      value={accountNumber}
                      onChange={(e) =>
                        setAccountNumber(
                          e.target.value.replace(/[^A-Za-z0-9]/g, '')
                        )
                      }
                      placeholder="Enter A/C number"
                      maxLength={VALIDATION_LIMITS.ACCOUNT_MAX}
                      className={`w-full px-3 py-2 text-xs font-mono bg-white border rounded-lg focus:outline-none focus:border-teal-700 ${
                        duplicateAccountOwner
                          ? 'border-amber-500'
                          : 'border-slate-300'
                      }`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Bank Name *
                    </label>
                    <input
                      type="text"
                      lang="en"
                      required
                      value={bankName}
                      onChange={(e) =>
                        handleBankEnglishChange(
                          setBankName,
                          e.target.value,
                          VALIDATION_LIMITS.BANK_NAME_MAX
                        )
                      }
                      placeholder="ENTER BANK NAME"
                      maxLength={VALIDATION_LIMITS.BANK_NAME_MAX}
                      className="w-full px-3 py-2 text-xs uppercase bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Branch Name *
                    </label>
                    <input
                      type="text"
                      lang="en"
                      required
                      value={branchName}
                      onChange={(e) =>
                        handleBankEnglishChange(
                          setBranchName,
                          e.target.value,
                          VALIDATION_LIMITS.BRANCH_NAME_MAX
                        )
                      }
                      placeholder="ENTER BRANCH NAME"
                      maxLength={VALIDATION_LIMITS.BRANCH_NAME_MAX}
                      className="w-full px-3 py-2 text-xs uppercase bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      IFSC Code *
                    </label>
                    <input
                      type="text"
                      lang="en"
                      required
                      value={ifscCode}
                      onChange={(e) =>
                        setIfscCode(
                          e.target.value
                            .toUpperCase()
                            .replace(/[^A-Z0-9]/g, '')
                            .slice(0, VALIDATION_LIMITS.IFSC_MAX)
                        )
                      }
                      placeholder="e.g. SBIN0001234"
                      maxLength={VALIDATION_LIMITS.IFSC_MAX}
                      className={`w-full px-3 py-2 text-xs font-mono uppercase bg-white border rounded-lg focus:outline-none focus:border-teal-700 ${
                        ifscCode.trim() && !isValidIfsc(ifscCode)
                          ? 'border-amber-500'
                          : 'border-slate-300'
                      }`}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-start">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      MICR Code
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={micrCode}
                      onChange={(e) =>
                        setMicrCode(
                          e.target.value
                            .replace(/\D/g, '')
                            .slice(0, VALIDATION_LIMITS.MICR_MAX)
                        )
                      }
                      placeholder="9-digit MICR"
                      maxLength={VALIDATION_LIMITS.MICR_MAX}
                      className={`w-full px-3 py-2 text-xs font-mono bg-white border rounded-lg focus:outline-none focus:border-teal-700 ${
                        micrCode.trim() && !isValidMicr9(micrCode)
                          ? 'border-amber-500'
                          : 'border-slate-300'
                      }`}
                    />
                  </div>
                  <div className="sm:col-span-1 lg:col-span-5 flex flex-col gap-1.5 pt-1 sm:pt-5">
                    {bankLangWarning && (
                      <p className="text-[11px] text-amber-900 bg-amber-100/70 border border-amber-300 rounded px-2.5 py-1">
                        {bankLangWarning}
                      </p>
                    )}
                    {duplicateAccountOwner && (
                      <p className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded px-2.5 py-1 flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Warning: This Account Number is already saved under IP{' '}
                          <strong className="font-mono">
                            {duplicateAccountOwner.insuredNumber}
                          </strong>{' '}
                          ({duplicateAccountOwner.insuredName}). Verify before
                          saving.
                        </span>
                      </p>
                    )}
                    {ifscCode.trim() && !isValidIfsc(ifscCode) && (
                      <p className="text-[11px] text-amber-800">
                        Tip: Standard IFSC format is 11 characters (e.g.
                        SBIN0040559).
                      </p>
                    )}
                    {micrCode.trim() && !isValidMicr9(micrCode) && (
                      <p className="text-[11px] text-amber-800">
                        Tip: Standard MICR code is 9 digits.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {error && (
          <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
            {error}
          </div>
        )}

        {savedBankNotice && (
          <div className="p-3.5 bg-teal-50 border border-teal-200 rounded-lg flex flex-wrap items-center justify-between gap-2.5 text-xs text-teal-900">
            <div className="flex items-start gap-2 min-w-0">
              <Landmark className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
              <span>
                Bank details for{' '}
                <strong className="font-semibold">
                  {savedBankNotice.ipName}
                </strong>{' '}
                (<span className="font-mono">{savedBankNotice.ipNumber}</span>
                {' · '}
                {savedBankNotice.bankName}
                {' · '}
                <span className="font-mono">
                  A/C {savedBankNotice.accountNumber}
                </span>
                {' · '}
                <span className="font-mono">{savedBankNotice.ifscCode}</span>){' '}
                {savedBankNotice.updated ? 'updated in' : 'saved to'}{' '}
                <strong className="font-semibold">
                  INSURED PERSON (IP) BANK DETAILS
                </strong>
                .
              </span>
            </div>
            {onOpenBankDirectory && (
              <button
                type="button"
                onClick={onOpenBankDirectory}
                className="px-3 py-1.5 text-[11px] font-semibold text-teal-800 bg-white border border-teal-300 rounded-lg hover:bg-teal-100/60 whitespace-nowrap shrink-0"
              >
                View in IP Bank Details
              </button>
            )}
          </div>
        )}

        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 sm:gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="w-full sm:w-auto px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            Back to Dashboard
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="w-full sm:w-auto px-5 sm:px-6 py-2.5 text-xs sm:text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60"
          >
            {submitting ? 'Saving...' : labels.recordBills}
          </button>
        </div>
      </form>

      {/* Bottom List: Received Bills with Forward to Case Work, Receipt Slip Reprint & Delete */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden mb-4 sm:mb-10">
        <div className="px-3.5 py-2.5 sm:px-5 sm:py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
          <div>
            <h2 className="text-xs sm:text-sm font-semibold text-slate-900">
              {bi('Received Persons & Bills List', 'ಸ್ವೀಕರಿಸಿದ ವ್ಯಕ್ತಿಗಳು ಮತ್ತು ಬಿಲ್ ಪಟ್ಟಿ')}
            </h2>
            <p className="mt-0.5 text-[11px] sm:text-xs text-slate-500">
              {bi(
                'Pending received bills only. Once sent to VERIFIER, bills move out of this list and stay in Dashboard & MIS REPORT.',
                'ಬಾಕಿ ಸ್ವೀಕರಿಸಿದ ಬಿಲ್‌ಗಳು ಮಾತ್ರ. ಪರಿಶೀಲಕರಿಗೆ ಕಳುಹಿಸಿದ ನಂತರ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ಮತ್ತು MIS ವರದಿಯಲ್ಲಿ ಇರುತ್ತವೆ.'
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Target VERIFIER Login for Quick Forward"
              value={listCaseworkTarget}
              onChange={(e) => setListCaseworkTarget(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg max-w-full min-w-0"
            >
              <option value="queue">Target: VERIFIER</option>
              {caseworkLogins.map((staff) => (
                <option key={staff.uid} value={staff.uid}>
                  Target: @{staff.username} ({staff.displayName})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setShowReceivedPrintModal(true)}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
            <span className="text-xs font-mono text-slate-500">
              {pendingIntakeClaims.length} bill
              {pendingIntakeClaims.length === 1 ? '' : 's'}
            </span>
          </div>
        </div>

        {routeNotice && (
          <div className="mx-5 mt-3 p-2.5 bg-teal-50 border border-teal-200 rounded-lg text-xs text-teal-800 flex flex-wrap items-center justify-between gap-2">
            <span>{routeNotice}</span>
            {handoffPrintState && handoffPrintState.items.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setHandoffPrintState((prev) =>
                    prev ? { ...prev, open: true } : prev
                  )
                }
                className="px-2.5 py-1 text-[11px] font-semibold text-teal-900 bg-white border border-teal-300 rounded-md hover:bg-teal-100 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>
                  Print Handoff Sheet ({handoffPrintState.items.length})
                </span>
              </button>
            )}
          </div>
        )}

        {selectedAckClaims.length > 0 && (
          <div className="mx-3.5 sm:mx-5 mt-3 px-3 py-2 bg-teal-50 border border-teal-200 rounded-lg flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-teal-950 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <strong className="font-bold">
                {selectedAckClaims.length} Selected
              </strong>
              <span className="font-mono font-semibold text-teal-800">
                ₹{formatRs(selectedAckTotal)}
              </span>
              {selectedAckHasSameIp && (
                <span className="text-[11px] text-teal-700 font-medium">
                  · Matching IP found (can combine into 1 slip)
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={bulkSendingCasework}
                onClick={() => setSelectedAckIds(new Set())}
                className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-60"
              >
                Clear
              </button>
              <button
                type="button"
                disabled={bulkSendingCasework}
                onClick={openSelectedAcknowledgements}
                className="px-3 py-1 text-[11px] font-semibold text-teal-800 bg-white border border-teal-300 rounded-md hover:bg-teal-50 inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Acknowledgements ({selectedAckClaims.length})</span>
              </button>
              {selectedSendableClaims.length > 0 && (
                <button
                  type="button"
                  disabled={bulkSendingCasework}
                  onClick={() => void handleBulkSendSelectedToCasework()}
                  className="px-3 py-1 text-[11px] font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {bulkSendingCasework
                      ? 'Sending...'
                      : `Send to VERIFIER (${selectedSendableClaims.length})`}
                  </span>
                </button>
              )}
            </div>
          </div>
        )}

        {pendingIntakeClaims.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            {existingClaims.length === 0
              ? 'No bills received yet. Submit the form above to record the first insured person bill.'
              : 'All received bills have been sent to VERIFIER. To print an Ack Slip for an older bill, open it from Dashboard or MIS REPORT and click Ack Slip.'}
          </div>
        ) : (
          <>
            {/* Mobile Cards (<768px) */}
            <div className="md:hidden divide-y divide-slate-100">
              {pendingIntakeClaims.slice(0, 50).map((c) => {
                const allowDelete = canDeleteClaim(c);
                const isConfirming = confirmDeleteId === c.id;
                const isDeleting = deletingId === c.id;
                const isSelected = selectedAckIds.has(c.id);
                const canSendCasework =
                  c.status === 'received' &&
                  (c.receivedByUid === actor.uid || isReviewerRole(actor.role));

                return (
                  <div
                    key={c.id}
                    onClick={() => onOpenClaim(c.id)}
                    className={`p-3.5 space-y-2.5 cursor-pointer transition-colors ${
                      isSelected ? 'bg-teal-50/50' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          aria-label={`Select bill ${c.serialNumber}`}
                          checked={isSelected}
                          onClick={(e) => e.stopPropagation()}
                          onChange={() => toggleAckSelection(c.id)}
                          className="mt-0.5 w-4 h-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600 cursor-pointer shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-mono font-bold text-teal-800">
                            {c.serialNumber} ·{' '}
                            <span className="font-normal text-slate-500">
                              {c.receivedDate}
                            </span>
                          </p>
                          <p className="mt-0.5 text-sm font-semibold text-slate-900 uppercase truncate">
                            {c.insuredFullName}
                          </p>
                          <p className="text-[11px] font-mono text-slate-500">
                            IP: {c.insuredNumber}
                            {c.mobileNumber ? ` · ${c.mobileNumber}` : ''}
                          </p>
                        </div>
                      </div>
                      <span className="text-xs font-mono font-bold text-slate-900 whitespace-nowrap shrink-0">
                        ₹{formatRs(c.claimedAmount)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-600 pl-6">
                      <span>{c.billType || 'Medicine'}</span>
                      <span>·</span>
                      <span>{STATUS_LABELS[c.status]}</span>
                      <span>·</span>
                      <span className="text-teal-700 font-medium">
                        {c.pharmacistUsername
                          ? `@${c.pharmacistUsername}`
                          : c.assignedCaseworkUsername
                            ? `Forwarded @${c.assignedCaseworkUsername}`
                            : c.sentToCasework
                              ? 'VERIFIER'
                              : 'Held in Bill Receive'}
                      </span>
                    </div>

                    {(Number(c.claimedAmount) || 0) > 10000 && (
                      <div className="pl-6">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-900 border border-amber-300">
                          &gt; ₹10,000 · MS, ESI Hospital Mysore Sanction Req.
                        </span>
                      </div>
                    )}

                    {c.billType === 'Grievance Cell Bill' && (() => {
                      const g = parseGrievanceFormJson(c.grievanceFormJson);
                      if (g?.hospitalApprovalStatus === 'approved') {
                        return (
                          <div className="pl-6">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                              Approved by ESI Hospital, Mysore · {g.hospitalApprovalDate}
                            </span>
                          </div>
                        );
                      }
                      if (g?.hospitalApprovalStatus === 'objection') {
                        return (
                          <div className="pl-6">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-800 border border-rose-200">
                              Objection from ESI Hospital, Mysore · {g.hospitalApprovalDate}
                            </span>
                          </div>
                        );
                      }
                      if (g?.sentToApprovalDate) {
                        return (
                          <div className="pl-6">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-800 border border-sky-200">
                              Sent for Approval · {g.sentToApprovalDate}
                            </span>
                          </div>
                        );
                      }
                      return (
                        <div className="pl-6">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                            Pending ESI Hospital, Mysore Approval
                          </span>
                        </div>
                      );
                    })()}

                    <div
                      className="flex flex-wrap items-center gap-1.5 pl-6"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {canSendCasework &&
                        (c.isObjected ||
                          (!c.sentToVerify &&
                            !c.sentToDcBill &&
                            !c.sentToStatement &&
                            !c.forwardedToPayment &&
                            c.status !== 'statement_ready' &&
                            c.status !== 'settled' &&
                            c.status !== 'rejected')) && (
                          <button
                            type="button"
                            disabled={sendingCaseworkId === c.id}
                            onClick={() => void handleSendRowToCasework(c)}
                            className="px-2.5 py-1.5 text-[11px] font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 inline-flex items-center gap-1 disabled:opacity-60"
                          >
                            <Send className="w-3 h-3" />
                            <span>
                              {sendingCaseworkId === c.id
                                ? 'Sending...'
                                : c.isObjected
                                  ? 'Re-send VERIFIER'
                                  : c.sentToCasework
                                    ? 'Sent (Update)'
                                    : 'Send to VERIFIER'}
                            </span>
                          </button>
                        )}

                      {c.billType === 'Grievance Cell Bill' && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveRowApprovalNotice(null);
                              setActiveRowApprovalClaim(c);
                            }}
                            className="px-2.5 py-1.5 text-[11px] font-medium text-sky-800 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 inline-flex items-center gap-1"
                          >
                            <Calendar className="w-3 h-3" />
                            <span>Approval</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveRowGrievanceClaim(c)}
                            className="px-2.5 py-1.5 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 inline-flex items-center gap-1"
                          >
                            <FileText className="w-3 h-3" />
                            <span>Form</span>
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => openReceiptForClaim(c)}
                        className={`px-2.5 py-1.5 text-[11px] font-medium rounded-lg border inline-flex items-center gap-1 ${
                          printedAckIds.has(c.id)
                            ? 'text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                            : 'text-slate-700 bg-white border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {printedAckIds.has(c.id) ? (
                          <Check className="w-3 h-3" />
                        ) : (
                          <Printer className="w-3 h-3" />
                        )}
                        <span>{printedAckIds.has(c.id) ? 'Ack Printed' : 'Ack Slip'}</span>
                      </button>

                      {allowDelete ? (
                        isConfirming ? (
                          <>
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => void handleDeleteWrongBill(c)}
                              className="px-2.5 py-1.5 text-[11px] font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-60"
                            >
                              {isDeleting ? 'Deleting...' : 'Confirm Delete'}
                            </button>
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1.5 text-[11px] font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(c.id)}
                            className="px-2.5 py-1.5 text-[11px] font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Delete</span>
                          </button>
                        )
                      ) : (
                        <span className="text-[11px] text-slate-400 px-1">
                          Locked
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table (>=768px) */}
            <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                  <th className="py-2.5 pl-3 pr-1 w-9">
                    <input
                      type="checkbox"
                      aria-label="Select all visible received bills for acknowledgement"
                      checked={
                        pendingIntakeClaims.slice(0, 50).length > 0 &&
                        pendingIntakeClaims
                          .slice(0, 50)
                          .every((item) => selectedAckIds.has(item.id))
                      }
                      onChange={() =>
                        toggleSelectAllIds(
                          pendingIntakeClaims.slice(0, 50).map((item) => item.id)
                        )
                      }
                      className="w-3.5 h-3.5 rounded border-slate-300 text-teal-700 focus:ring-teal-600 cursor-pointer align-middle"
                    />
                  </th>
                  <th className="py-2.5 px-3">S.No</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Insured Person (IP)</th>
                  <th className="py-2.5 px-3">IP Number</th>
                  <th className="py-2.5 px-3">Bill Type</th>
                  <th className="py-2.5 px-3 text-right">Claim (Rs.)</th>
                  <th className="py-2.5 px-3">Case Work Routing</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pendingIntakeClaims.slice(0, 50).map((c) => {
                  const allowDelete = canDeleteClaim(c);
                  const isConfirming = confirmDeleteId === c.id;
                  const isDeleting = deletingId === c.id;
                  const isSelected = selectedAckIds.has(c.id);
                  const canSendCasework =
                    c.status === 'received' &&
                    (c.receivedByUid === actor.uid ||
                      isReviewerRole(actor.role));

                  return (
                    <tr
                      key={c.id}
                      onClick={() => onOpenClaim(c.id)}
                      className={`hover:bg-slate-50 cursor-pointer transition-colors ${
                        isSelected ? 'bg-teal-50/50' : ''
                      }`}
                    >
                      <td
                        className="py-2.5 pl-3 pr-1 w-9"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          aria-label={`Select bill ${c.serialNumber}`}
                          checked={isSelected}
                          onChange={() => toggleAckSelection(c.id)}
                          className="w-3.5 h-3.5 rounded border-slate-300 text-teal-700 focus:ring-teal-600 cursor-pointer align-middle"
                        />
                      </td>
                      <td className="py-2.5 px-3 font-mono font-semibold text-teal-800 whitespace-nowrap">
                        {c.serialNumber}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                        {c.receivedDate}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900">
                          {c.insuredFullName}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {c.mobileNumber || '—'}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-900 whitespace-nowrap">
                        {c.insuredNumber}
                      </td>
                      <td className="py-2.5 px-3 text-slate-800 whitespace-nowrap">
                        <div>{c.billType || 'Medicine'}</div>
                        {(Number(c.claimedAmount) || 0) > 10000 && (
                          <span className="mt-0.5 inline-flex items-center px-1.5 py-0.5 rounded text-[10.5px] font-semibold bg-amber-50 text-amber-900 border border-amber-300">
                            &gt; ₹10k · MS Sanction Req.
                          </span>
                        )}
                        {c.billType === 'Grievance Cell Bill' && (() => {
                          const g = parseGrievanceFormJson(c.grievanceFormJson);
                          if (g?.hospitalApprovalStatus === 'approved') {
                            return (
                              <span className="mt-0.5 inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                Approved · {g.hospitalApprovalDate}
                              </span>
                            );
                          }
                          if (g?.hospitalApprovalStatus === 'objection') {
                            return (
                              <span className="mt-0.5 inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-semibold bg-rose-50 text-rose-800 border border-rose-200">
                                Objection · {g.hospitalApprovalDate}
                              </span>
                            );
                          }
                          if (g?.sentToApprovalDate) {
                            return (
                              <span className="mt-0.5 inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-semibold bg-sky-50 text-sky-800 border border-sky-200">
                                Sent · {g.sentToApprovalDate}
                              </span>
                            );
                          }
                          return (
                            <span className="mt-0.5 inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                              Pending Approval
                            </span>
                          );
                        })()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-medium text-slate-900 whitespace-nowrap">
                        {formatRs(c.claimedAmount)}
                      </td>
                      <td className="py-2.5 px-3 min-w-[110px] leading-snug">
                        {c.pharmacistUsername ? (
                          <span className="text-[11px] font-mono text-sky-700">
                            @{c.pharmacistUsername}
                          </span>
                        ) : c.assignedCaseworkUsername ? (
                          <span className="text-[11px] font-mono text-teal-700 font-medium">
                            Forwarded to @{c.assignedCaseworkUsername}
                          </span>
                        ) : c.sentToCasework ? (
                          <span className="text-[11px] text-teal-700 font-medium">
                            VERIFIER
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-500">
                            Held in Bill Receive
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                        {STATUS_LABELS[c.status]}
                      </td>
                      <td
                        className="py-2.5 px-3 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          {canSendCasework &&
                            (c.isObjected ||
                              (!c.sentToVerify &&
                                !c.sentToDcBill &&
                                !c.sentToStatement &&
                                !c.forwardedToPayment &&
                                c.status !== 'statement_ready' &&
                                c.status !== 'settled' &&
                                c.status !== 'rejected')) && (
                              <button
                                type="button"
                                disabled={sendingCaseworkId === c.id}
                                onClick={() => void handleSendRowToCasework(c)}
                                title={
                                  c.isObjected
                                    ? 'Clear objection and re-send bill to VERIFIER'
                                    : c.sentToCasework
                                      ? 'Change routing or re-send before verification starts'
                                      : 'Send received bill to VERIFIER'
                                }
                                className="px-2 py-1 text-[11px] font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded hover:bg-teal-100 inline-flex items-center gap-1 disabled:opacity-60"
                              >
                                <Send className="w-3 h-3" />
                                <span>
                                  {sendingCaseworkId === c.id
                                    ? 'Sending...'
                                    : c.isObjected
                                      ? 'Re-send VERIFIER'
                                      : c.sentToCasework
                                        ? 'Sent (Update)'
                                        : 'Send to VERIFIER'}
                                </span>
                              </button>
                            )}

                          {c.billType === 'Grievance Cell Bill' && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveRowApprovalNotice(null);
                                  setActiveRowApprovalClaim(c);
                                }}
                                title="Update ESI Hospital, Mysore approval status and manual dates"
                                className="px-2 py-1 text-[11px] font-medium text-sky-800 bg-sky-50 border border-sky-200 rounded hover:bg-sky-100 inline-flex items-center gap-1"
                              >
                                <Calendar className="w-3 h-3" />
                                <span>Approval</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setActiveRowGrievanceClaim(c)}
                                title="Open / Print Grievance Cell Application Form"
                                className="px-2 py-1 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded hover:bg-amber-100 inline-flex items-center gap-1"
                              >
                                <FileText className="w-3 h-3" />
                                <span>Form</span>
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              const amtNum = Number(c.claimedAmount) || 0;
                              const relParts = (c.patientRelation || 'Self')
                                .split(',')
                                .map((s) => s.trim())
                                .filter(Boolean) as PatientRelation[];
                              const safeRels: PatientRelation[] =
                                relParts.length > 0 ? relParts : ['Self'];
                              const isFam = safeRels.some((r) => r !== 'Self');
                              setManualFormState({
                                variant: amtNum > 1000 ? 'above_1000' : 'below_1000',
                                allowSendBack: false,
                                data: createInitialManualFormData({
                                  insuredFullName: c.insuredFullName || '',
                                  insuredNumber: c.insuredNumber || '',
                                  mobileNumber: c.mobileNumber || '',
                                  claimedAmount: amtNum > 0 ? String(amtNum) : '',
                                  patientRelations: safeRels,
                                  isFamilyMember: isFam,
                                  familyDetails: isFam ? safeRels.filter((r) => r !== 'Self').join(', ') : '',
                                  date: c.receivedDate || autoDate,
                                  dcBillNumber: '',
                                  dcBillDate: '',
                                  serialNumber: c.serialNumber || '',
                                }),
                              });
                            }}
                            title="Open / Print Filled Application Form (Below / Above Rs. 1,000)"
                            className="px-2 py-1 text-[11px] font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded hover:bg-teal-100 inline-flex items-center gap-1"
                          >
                            <FileText className="w-3 h-3" />
                            <span>App Form</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => openReceiptForClaim(c)}
                            title={
                              printedAckIds.has(c.id)
                                ? 'Acknowledgement already printed — click to reprint'
                                : 'Print Acknowledgement Receipt'
                            }
                            className={`px-2 py-1 text-[11px] font-medium rounded border inline-flex items-center gap-1 ${
                              printedAckIds.has(c.id)
                                ? 'text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                                : 'text-slate-700 bg-white border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {printedAckIds.has(c.id) ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <Printer className="w-3 h-3" />
                            )}
                            <span>{printedAckIds.has(c.id) ? 'Ack Printed' : 'Ack Slip'}</span>
                          </button>

                          {allowDelete ? (
                            isConfirming ? (
                              <>
                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  onClick={() => void handleDeleteWrongBill(c)}
                                  className="px-2.5 py-1 text-[11px] font-medium text-white bg-red-600 rounded hover:bg-red-700 disabled:opacity-60"
                                >
                                  {isDeleting
                                    ? 'Deleting...'
                                    : 'Confirm Delete'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1 text-[11px] font-medium text-slate-600 bg-white border border-slate-200 rounded hover:bg-slate-50"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(c.id)}
                                className="px-2.5 py-1 text-[11px] font-medium text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100 inline-flex items-center gap-1"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Delete</span>
                              </button>
                            )
                          ) : (
                            <span className="text-[11px] text-slate-400">
                              Locked
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
          </>
        )}
      </section>

      {/* Separate Objection Bills Section — Returned from VERIFIER */}
      <section
        aria-label="Objection Bills"
        className="bg-white border border-rose-200 rounded-xl overflow-hidden mb-4 sm:mb-10"
      >
        <div className="px-3.5 py-2.5 sm:px-5 sm:py-3.5 bg-rose-50/70 border-b border-rose-200 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
          <div className="min-w-0">
            <h2 className="text-xs sm:text-sm font-semibold text-rose-950 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
              <span>
                {bi('Objection Bills', 'ಆಕ್ಷೇಪಣೆಯ ಬಿಲ್‌ಗಳು')} ({objectedIntakeClaims.length})
              </span>
            </h2>
            <p className="mt-0.5 text-[11px] sm:text-xs text-rose-900/80">
              {bi(
                'Bills returned by VERIFIER with an objection reason (≤ Rs. 10,000 and > Rs. 10,000). Open to correct details, then re-send to VERIFIER.',
                'ಪರಿಶೀಲಕರು ಆಕ್ಷೇಪಣೆಯೊಂದಿಗೆ ಹಿಂತಿರುಗಿಸಿದ ಬಿಲ್‌ಗಳು. ವಿವರಗಳನ್ನು ಸರಿಪಡಿಸಿ ಮತ್ತೆ ಪರಿಶೀಲಕರಿಗೆ ಕಳುಹಿಸಿ.'
              )}
            </p>
          </div>
          <div className="inline-flex items-center p-0.5 bg-white border border-rose-200 rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => setObjectionSlabFilter('all')}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap transition-colors ${
                objectionSlabFilter === 'all'
                  ? 'bg-rose-700 text-white'
                  : 'text-slate-600 hover:bg-rose-50'
              }`}
            >
              All ({objectedIntakeClaims.length})
            </button>
            <button
              type="button"
              onClick={() => setObjectionSlabFilter('below_10000')}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap transition-colors ${
                objectionSlabFilter === 'below_10000'
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:bg-rose-50'
              }`}
            >
              ≤ Rs. 10,000 ({objectedBelowCount})
            </button>
            <button
              type="button"
              onClick={() => setObjectionSlabFilter('above_10000')}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap transition-colors ${
                objectionSlabFilter === 'above_10000'
                  ? 'bg-amber-700 text-white'
                  : 'text-slate-600 hover:bg-rose-50'
              }`}
            >
              &gt; Rs. 10,000 ({objectedAboveCount})
            </button>
          </div>
        </div>

        {filteredObjectedClaims.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            {objectedIntakeClaims.length === 0
              ? 'No objection bills returned from VERIFIER.'
              : 'No objection bills in the selected amount slab.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                  <th className="py-2.5 pl-3 pr-1 w-9">
                    <input
                      type="checkbox"
                      aria-label="Select all objection bills for acknowledgement"
                      checked={
                        filteredObjectedClaims.length > 0 &&
                        filteredObjectedClaims.every((item) =>
                          selectedAckIds.has(item.id)
                        )
                      }
                      onChange={() =>
                        toggleSelectAllIds(
                          filteredObjectedClaims.map((item) => item.id)
                        )
                      }
                      className="w-3.5 h-3.5 rounded border-slate-300 text-teal-700 focus:ring-teal-600 cursor-pointer align-middle"
                    />
                  </th>
                  <th className="py-2.5 px-3 whitespace-nowrap">S.No / Date</th>
                  <th className="py-2.5 px-3">Insured Person (IP)</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">IP Number</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Slab</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">
                    Claim (Rs.)
                  </th>
                  <th className="py-2.5 px-3 min-w-[200px]">
                    Objection Reason
                  </th>
                  <th className="py-2.5 px-3 whitespace-nowrap">
                    Objected By / Date
                  </th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rose-100">
                {filteredObjectedClaims.map((c) => {
                  const above =
                    (Number(c.claimedAmount) || 0) > 10000 ||
                    (Number(c.approvedAmount) || 0) > 10000;
                  const canResend =
                    c.receivedByUid === actor.uid ||
                    isReviewerRole(actor.role);
                  const allowDelete = canDeleteClaim(c);
                  const isConfirming = confirmDeleteId === c.id;
                  const isDeleting = deletingId === c.id;
                  const isSelected = selectedAckIds.has(c.id);

                  return (
                    <tr
                      key={`obj-${c.id}`}
                      onClick={() => onOpenClaim(c.id)}
                      className={`hover:bg-rose-50/40 cursor-pointer transition-colors ${
                        isSelected ? 'bg-teal-50/50' : ''
                      }`}
                    >
                      <td
                        className="py-2.5 pl-3 pr-1 w-9"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          aria-label={`Select objection bill ${c.serialNumber}`}
                          checked={isSelected}
                          onChange={() => toggleAckSelection(c.id)}
                          className="w-3.5 h-3.5 rounded border-slate-300 text-teal-700 focus:ring-teal-600 cursor-pointer align-middle"
                        />
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-mono font-semibold text-rose-800">
                          {c.serialNumber}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {c.receivedDate}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900">
                          {c.insuredFullName}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {c.mobileNumber || '—'}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-900 whitespace-nowrap">
                        {c.insuredNumber}
                      </td>
                      <td
                        className={`py-2.5 px-3 whitespace-nowrap font-semibold text-[11px] ${
                          above ? 'text-amber-800' : 'text-teal-800'
                        }`}
                      >
                        {above ? '> Rs. 10,000' : '≤ Rs. 10,000'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {formatRs(c.claimedAmount)}
                      </td>
                      <td className="py-2.5 px-3">
                        <p className="text-rose-900 font-medium leading-snug max-w-[300px] whitespace-normal">
                          {c.objectionReason || '—'}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="text-[11px] font-mono text-slate-700">
                          {c.objectionRaisedAtIso
                            ? formatIsoTimestampDdMmYyyy(c.objectionRaisedAtIso)
                            : '—'}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {c.objectionRaisedByUsername
                            ? `@${c.objectionRaisedByUsername}`
                            : '—'}
                        </div>
                      </td>
                      <td
                        className="py-2.5 px-3 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          {canResend && (
                            <button
                              type="button"
                              disabled={sendingCaseworkId === c.id}
                              onClick={() => void handleSendRowToCasework(c)}
                              title="Clear objection and re-send bill to VERIFIER"
                              className="px-2 py-1 text-[11px] font-semibold text-white bg-teal-700 rounded hover:bg-teal-800 inline-flex items-center gap-1 disabled:opacity-60"
                            >
                              <Send className="w-3 h-3" />
                              <span>
                                {sendingCaseworkId === c.id
                                  ? 'Sending...'
                                  : 'Re-send to VERIFIER'}
                              </span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openReceiptForClaim(c)}
                            title={
                              printedAckIds.has(c.id)
                                ? 'Acknowledgement already printed — click to reprint'
                                : 'Print Acknowledgement Receipt'
                            }
                            className={`px-2 py-1 text-[11px] font-medium rounded border inline-flex items-center gap-1 ${
                              printedAckIds.has(c.id)
                                ? 'text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                                : 'text-slate-700 bg-white border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {printedAckIds.has(c.id) ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <Printer className="w-3 h-3" />
                            )}
                            <span>{printedAckIds.has(c.id) ? 'Ack Printed' : 'Ack Slip'}</span>
                          </button>
                          {allowDelete &&
                            (isConfirming ? (
                              <>
                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  onClick={() => void handleDeleteWrongBill(c)}
                                  className="px-2.5 py-1 text-[11px] font-medium text-white bg-red-600 rounded hover:bg-red-700 disabled:opacity-60"
                                >
                                  {isDeleting
                                    ? 'Deleting...'
                                    : 'Confirm Delete'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1 text-[11px] font-medium text-slate-600 bg-white border border-slate-200 rounded hover:bg-slate-50"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(c.id)}
                                className="px-2 py-1 text-[11px] font-medium text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100 inline-flex items-center gap-1"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Delete</span>
                              </button>
                            ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {ackReceipts && (
        <AcknowledgementModal
          receipts={ackReceipts}
          onClose={() => setAckReceipts(null)}
          onSlipsOutput={(ids) => {
            if (ids.length === 0) return;
            setPrintedAckIds((prev) => {
              const next = new Set(prev);
              ids.forEach((id) => next.add(id));
              try {
                window.localStorage.setItem(
                  'ack_printed_ids_v1',
                  JSON.stringify(Array.from(next).slice(-1000))
                );
              } catch {
                // Ignore storage errors
              }
              return next;
            });
          }}
        />
      )}

      {showGrievanceModal && (
        <GrievanceCellFormModal
          initialData={buildPrefilledGrievanceForm(grievanceFormData)}
          autoRefNumber={nextGrievanceRefNo}
          initialMode={grievanceModalMode}
          saveLabel="Apply & Open Form"
          onSave={(draft) => {
            setGrievanceFormData(draft);
          }}
          onClose={() => setShowGrievanceModal(false)}
        />
      )}

      {activeRowGrievanceClaim && (
        <GrievanceCellFormModal
          initialData={
            parseGrievanceFormJson(activeRowGrievanceClaim.grievanceFormJson) ||
            createDefaultGrievanceFormData({
              ipName: activeRowGrievanceClaim.insuredFullName,
              ipCardNo: activeRowGrievanceClaim.insuredNumber,
              relationship: activeRowGrievanceClaim.patientRelation || 'Self',
              approxAmountClaimed: String(
                activeRowGrievanceClaim.claimedAmount || ''
              ),
              dateOfRegistration: '',
              dated: toSlashDate(
                activeRowGrievanceClaim.receivedDate,
                activeRowGrievanceClaim.receivedDateIso
              ),
            })
          }
          autoRefNumber={nextGrievanceRefNo}
          title={`Grievance Cell Form · S.No ${activeRowGrievanceClaim.serialNumber}`}
          subtitle={`${activeRowGrievanceClaim.insuredFullName} · IP ${activeRowGrievanceClaim.insuredNumber}`}
          saving={savingRowGrievance}
          saveLabel="Save & Open Form"
          readOnly={
            (activeRowGrievanceClaim.status === 'settled' ||
              activeRowGrievanceClaim.status === 'rejected') &&
            actor.role !== 'admin'
          }
          onSave={handleSaveRowGrievanceForm}
          onClose={() => setActiveRowGrievanceClaim(null)}
        />
      )}

      {activeRowApprovalClaim && (
        <GrievanceHospitalApprovalModal
          claim={activeRowApprovalClaim}
          initialData={buildRowGrievanceBase(activeRowApprovalClaim)}
          notice={activeRowApprovalNotice}
          canSendToVerifier={
            activeRowApprovalClaim.status === 'received' &&
            (activeRowApprovalClaim.receivedByUid === actor.uid ||
              isReviewerRole(actor.role))
          }
          targetLabel={
            listCaseworkTarget !== 'queue'
              ? (() => {
                  const s = caseworkLogins.find(
                    (item) => item.uid === listCaseworkTarget
                  );
                  return s ? `@${s.username}` : 'VERIFIER';
                })()
              : 'VERIFIER'
          }
          saving={savingRowApproval}
          onSave={handleSaveRowHospitalApproval}
          onClose={() => {
            setActiveRowApprovalClaim(null);
            setActiveRowApprovalNotice(null);
          }}
        />
      )}

      {showReceivedPrintModal && (
        <ReceivedPersonsPrintModal
          claims={pendingIntakeClaims}
          bankMap={bankMap}
          title="Received Persons & Bills List"
          onClose={() => setShowReceivedPrintModal(false)}
        />
      )}

      {handoffPrintState && handoffPrintState.open && (
        <VerificationHandoffPrintModal
          items={handoffPrintState.items}
          sentByLabel={handoffPrintState.sentByLabel}
          sentToLabel={handoffPrintState.sentToLabel}
          sentAtDisplay={handoffPrintState.sentAtDisplay}
          onClose={() =>
            setHandoffPrintState((prev) =>
              prev ? { ...prev, open: false } : prev
            )
          }
        />
      )}

      {showOnlineAppsModal && (
        <OnlineApplicationsModal
          actor={actor}
          bankMap={bankMap}
          existingClaims={existingClaims}
          onClose={() => {
            setShowOnlineAppsModal(false);
            refreshOnlineAppsCount();
          }}
          onLoadIntoForm={applyPreApplicationToForm}
          onOpenClaim={(claimId) => {
            setShowOnlineAppsModal(false);
            onOpenClaim(claimId);
          }}
          onPrintForm={(app) => {
            const built = buildManualFormFromPreApp(app);
            setManualFormState({
              variant: built.variant,
              data: built.data,
              allowSendBack: false,
            });
          }}
          onCountChanged={refreshOnlineAppsCount}
        />
      )}

      {manualFormState && (
        <ManualApplicationFormModal
          initialVariant={manualFormState.variant}
          initialData={manualFormState.data}
          onApplyToBillReceive={
            manualFormState.allowSendBack
              ? (filled) => {
                  if (filled.insuredNumber) setInsuredNumber(filled.insuredNumber);
                  if (filled.insuredFullName) setInsuredFullName(filled.insuredFullName);
                  if (filled.mobileNumber) setMobileNumber(filled.mobileNumber);
                  if (filled.claimedAmount) setClaimedAmountStr(filled.claimedAmount);
                  if (filled.patientRelations.length > 0) {
                    setPatientRelations(filled.patientRelations);
                  }
                  setRouteNotice(
                    'Application form details copied into Bill Receive. Verify Bill Type and Bank Details before saving.'
                  );
                }
              : undefined
          }
          onClose={() => setManualFormState(null)}
        />
      )}
    </div>
  );
};
