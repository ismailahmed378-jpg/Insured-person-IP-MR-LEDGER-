import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarDays,
  CheckCircle2,
  Copy,
  Eye,
  FileText,
  History,
  Lock,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useConfirm } from '../contexts/ConfirmContext';
import { useNudi } from '../contexts/NudiContext';
import { getCatalogOverride } from '../utils/languageCatalog';
import { formatFriendlyError } from '../lib/firebase';
import {
  deleteOfficeBill,
  deleteOfficePayee,
  fetchOfficeBillAuditLogs,
  fetchOfficeBills,
  fetchOfficePayees,
  findDuplicateOfficeBill,
  findDuplicateOfficeUtr,
  OfficeBillAuditLogEntry,
  saveOfficeBill,
  saveOfficePayee,
  seedDefaultOfficePayees,
  updateOfficeBillTracking,
} from '../services/officeBillsService';
import {
  buildRecentFyShortOptions,
  getCurrentFyShort,
} from '../services/sequenceAndDuplicateService';
import {
  formatCompactDateToDash,
  formatDdMmYyyy,
  hasAdminAccess,
  hasVerifierAccess,
  StaffPublic,
} from '../types/claims';
import {
  amountToWordsEn,
  amountToWordsKn,
  ATTENDANCE_CODES,
  AttendanceCode,
  buildMonthFilterOptions,
  computeSalaryMonthRow,
  createDefaultAttendanceMap,
  daysUntilLeaseExpiry,
  DEFAULT_OFFICE_PAYEES,
  deriveManualMemoSeq,
  DoctorSalaryMonthRow,
  formatFullMemoRefEn,
  formatFullMemoRefKn,
  formatMonthKey,
  formatPeriodSummary,
  formatRsOffice,
  getCategoryMeta,
  getDaysInCalendarMonth,
  getMonthLabelEn,
  getMonthLabelKn,
  MONTH_NAMES_EN,
  MONTH_NAMES_KN,
  OFFICE_BILL_CATEGORIES,
  OfficeBillCategory,
  OfficeBillRecord,
  OfficeBillStatus,
  OfficePayee,
  parseMonthKey,
  parseMonthKeysJson,
  parseSalaryRowsJson,
} from '../types/officeBills';
import { UiLanguage } from '../utils/nudiKannada';
import { NudiInput } from './NudiInput';
import { OfficeBillPrintPack, OfficePrintMode } from './OfficeBillPrintPack';
import { OfficeBillsReportsSection } from './OfficeBillsReportsSection';
import { OfficeLetterhead } from './OfficeLetterhead';

interface OfficeBillsViewProps {
  actor: StaffPublic;
}

type MainTab = 'entry' | 'saved' | 'payees' | 'reports';

function currentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

const MonthYearPicker: React.FC<{
  value: string;
  onChange: (monthKey: string) => void;
  isKn: boolean;
  selectClassName?: string;
  ariaLabel?: string;
}> = ({
  value,
  onChange,
  isKn,
  selectClassName = 'h-10 sm:h-9 px-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-200',
  ariaLabel = 'Select month and year',
}) => {
  const { year, monthIndex } = parseMonthKey(value);
  const curYear = new Date().getFullYear();
  const minYear = Math.min(2020, year);
  const maxYear = Math.max(curYear + 2, year);
  const years = Array.from({ length: maxYear - minYear + 1 }, (_, i) => minYear + i);
  const names = isKn ? MONTH_NAMES_KN : MONTH_NAMES_EN;
  return (
    <div className="inline-flex items-center gap-1.5" aria-label={ariaLabel}>
      <select
        value={monthIndex}
        aria-label="Month"
        onChange={(e) => onChange(formatMonthKey(year, Number(e.target.value)))}
        className={selectClassName}
      >
        {names.map((label, idx) => (
          <option key={label} value={idx}>
            {label}
          </option>
        ))}
      </select>
      <select
        value={year}
        aria-label="Year"
        onChange={(e) => onChange(formatMonthKey(Number(e.target.value), monthIndex))}
        className={`${selectClassName} font-mono`}
      >
        {years.map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>
    </div>
  );
};

export const OfficeBillsView: React.FC<OfficeBillsViewProps> = ({ actor }) => {
  const { uiLang, bi, langOverrides, wordRules } = useNudi();
  const isKn = uiLang === 'kn';
  const officePageTitleEn = getCatalogOverride(
    langOverrides,
    'officeBills.pageTitle',
    'en',
    'Office Bills',
    wordRules
  );
  const officePageTitleKn = getCatalogOverride(
    langOverrides,
    'officeBills.pageTitle',
    'kn',
    'ಕಚೇರಿ ಬಿಲ್‌ಗಳು',
    wordRules
  );
  const confirmAction = useConfirm();
  const canEdit = hasAdminAccess(actor) || hasVerifierAccess(actor);
  const isAdmin = hasAdminAccess(actor);

  const [mainTab, setMainTab] = useState<MainTab>('entry');
  const [payees, setPayees] = useState<OfficePayee[]>([]);
  const [bills, setBills] = useState<OfficeBillRecord[]>([]);
  const [selectedArchiveFy, setSelectedArchiveFy] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err' | 'warn'; text: string } | null>(null);

  const fyOptions = useMemo(() => buildRecentFyShortOptions(10), []);

  // Print state — default to Both (English + Kannada) & 2 Copies (Payment + Office)
  const [printLang, setPrintLang] = useState<UiLanguage>('both');
  const [printCopyMode, setPrintCopyMode] = useState<
    'two_copies' | 'copy_payment' | 'copy_office' | 'full_packet'
  >('two_copies');
  const [includeLetterhead, setIncludeLetterhead] = useState<boolean>(true);
  const [printJob, setPrintJob] = useState<{ bill: OfficeBillRecord; mode: OfficePrintMode } | null>(null);
  const [previewBill, setPreviewBill] = useState<OfficeBillRecord | null>(null);

  // --- Bill Entry Form State ---
  const [editingBillId, setEditingBillId] = useState<string>('');
  const [editingMemoNumber, setEditingMemoNumber] = useState<string>('');
  const [editingMemoSeq, setEditingMemoSeq] = useState<number>(0);
  const [category, setCategory] = useState<OfficeBillCategory>('doctor_salary');
  const [fyShort, setFyShort] = useState<string>(getCurrentFyShort());
  const [billDate, setBillDate] = useState<string>(formatDdMmYyyy(new Date()));
  const [selectedPayeeId, setSelectedPayeeId] = useState<string>('');
  const [invoiceNumber, setInvoiceNumber] = useState<string>('');
  const [invoiceDate, setInvoiceDate] = useState<string>(formatDdMmYyyy(new Date()));
  const [rrNumber, setRrNumber] = useState<string>('');
  const [quarterFormRef, setQuarterFormRef] = useState<string>(`${getCurrentFyShort()} - Q2 (138Q1)`);
  const [singleMonthKey, setSingleMonthKey] = useState<string>(currentMonthKey());
  const [billAmountStr, setBillAmountStr] = useState<string>('');
  const [invoiceCertified, setInvoiceCertified] = useState<boolean>(true);
  const [invoiceRemarks, setInvoiceRemarks] = useState<string>('');
  const [status, setStatus] = useState<OfficeBillStatus>('draft');
  const [sentDate, setSentDate] = useState<string>('');
  const [paymentDate, setPaymentDate] = useState<string>('');
  const [bankUtrNumber, setBankUtrNumber] = useState<string>('');
  const [challanNumber, setChallanNumber] = useState<string>('');

  // Doctor multi-month attendance state
  const [addMonthPicker, setAddMonthPicker] = useState<string>(currentMonthKey());
  const [salaryMonths, setSalaryMonths] = useState<
    Array<{ monthKey: string; fixedSalary: number; daysMap: Record<string, AttendanceCode> }>
  >(() => {
    const mk = currentMonthKey();
    const { year, monthIndex } = parseMonthKey(mk);
    return [{ monthKey: mk, fixedSalary: 60000, daysMap: createDefaultAttendanceMap(year, monthIndex, 'P') }];
  });
  const [activeAttendancePaint, setActiveAttendancePaint] = useState<AttendanceCode>('A');

  // Saved bills filter
  const [savedCatFilter, setSavedCatFilter] = useState<'all' | OfficeBillCategory>('all');
  const [savedStatusFilter, setSavedStatusFilter] = useState<'all' | OfficeBillStatus>('all');
  const [savedMonthFilter, setSavedMonthFilter] = useState<string>('');

  // Tracking modal state
  const [trackingBill, setTrackingBill] = useState<OfficeBillRecord | null>(null);
  const [trackStatus, setTrackStatus] = useState<OfficeBillStatus>('sent');
  const [trackSentDate, setTrackSentDate] = useState<string>('');
  const [trackPayDate, setTrackPayDate] = useState<string>('');
  const [trackUtr, setTrackUtr] = useState<string>('');
  const [trackChallan, setTrackChallan] = useState<string>('');

  // Append-only audit history modal state
  const [auditBill, setAuditBill] = useState<OfficeBillRecord | null>(null);
  const [auditLogs, setAuditLogs] = useState<OfficeBillAuditLogEntry[]>([]);
  const [auditLoading, setAuditLoading] = useState<boolean>(false);
  const [auditError, setAuditError] = useState<string>('');

  const handleOpenAuditHistory = async (b: OfficeBillRecord) => {
    setAuditBill(b);
    setAuditLogs([]);
    setAuditError('');
    setAuditLoading(true);
    try {
      const entries = await fetchOfficeBillAuditLogs(b.id);
      setAuditLogs(entries);
    } catch (err) {
      setAuditError(formatFriendlyError(err, 'Unable to load history for this office bill.'));
    } finally {
      setAuditLoading(false);
    }
  };

  // Payee form modal state
  const [editingPayee, setEditingPayee] = useState<OfficePayee | null>(null);
  const [showPayeeForm, setShowPayeeForm] = useState<boolean>(false);
  const [pfIsNew, setPfIsNew] = useState<boolean>(true);
  const [pfCategory, setPfCategory] = useState<OfficeBillCategory>('doctor_salary');
  const [pfNameEn, setPfNameEn] = useState('');
  const [pfNameKn, setPfNameKn] = useState('');
  const [pfBankPayee, setPfBankPayee] = useState('');
  const [pfBankName, setPfBankName] = useState('');
  const [pfBranch, setPfBranch] = useState('');
  const [pfAccount, setPfAccount] = useState('');
  const [pfIfsc, setPfIfsc] = useState('');
  const [pfFixedAmt, setPfFixedAmt] = useState('0');
  const [pfOrderKn, setPfOrderKn] = useState('');
  const [pfOrderEn, setPfOrderEn] = useState('');
  const [pfRr, setPfRr] = useState('');
  const [pfAddrKn, setPfAddrKn] = useState('');
  const [pfAddrEn, setPfAddrEn] = useState('');
  const [pfLeaseStart, setPfLeaseStart] = useState('');
  const [pfLeaseEnd, setPfLeaseEnd] = useState('');
  const [pfPtThreshold, setPfPtThreshold] = useState('15000');
  const [pfPtAmount, setPfPtAmount] = useState('200');

  const loadData = useCallback(
    async (force = false, archiveFy = selectedArchiveFy) => {
      setLoading(true);
      try {
        const [pList, bList] = await Promise.all([
          fetchOfficePayees(force),
          fetchOfficeBills({
            fyShorts: archiveFy ? [archiveFy] : undefined,
            forceRefresh: force,
          }),
        ]);
        setPayees(pList);
        setBills(bList);
      } catch (err) {
        setNotice({ type: 'err', text: formatFriendlyError(err, 'Failed to load office bills and payees.') });
      } finally {
        setLoading(false);
      }
    },
    [selectedArchiveFy]
  );

  useEffect(() => {
    void loadData(false, selectedArchiveFy);
  }, [loadData, selectedArchiveFy]);

  const payeesForCategory = useMemo(
    () => payees.filter((p) => p.category === category && p.active),
    [payees, category]
  );

  const activePayee = useMemo(() => {
    const exact = payees.find((p) => p.payeeId === selectedPayeeId);
    if (exact && exact.category === category) return exact;
    return payeesForCategory[0] || null;
  }, [payees, selectedPayeeId, category, payeesForCategory]);

  // Auto-select first payee when switching category (unless editing an existing bill)
  useEffect(() => {
    if (editingBillId) return;
    if (payeesForCategory.length === 0) return;
    const match = payeesForCategory[0];
    setSelectedPayeeId(match.payeeId);
    if (category === 'keb' && match.rrNumber) setRrNumber(match.rrNumber);
    if (category === 'rent' && match.fixedMonthlyAmount > 0) {
      setBillAmountStr(String(match.fixedMonthlyAmount));
    }
    if (category === 'doctor_salary' && match.fixedMonthlyAmount > 0) {
      setSalaryMonths((prev) =>
        prev.map((m) => ({ ...m, fixedSalary: match.fixedMonthlyAmount }))
      );
    }
  }, [category, payeesForCategory, editingBillId]);

  const computedSalaryRows: DoctorSalaryMonthRow[] = useMemo(() => {
    const ptThreshold = activePayee?.ptThreshold ?? 15000;
    const ptRate = activePayee?.ptAmount ?? 200;
    return salaryMonths
      .slice()
      .sort((a, b) => a.monthKey.localeCompare(b.monthKey))
      .map((m) =>
        computeSalaryMonthRow({
          monthKey: m.monthKey,
          fixedSalary: m.fixedSalary,
          daysMap: m.daysMap,
          ptThreshold,
          ptRate,
        })
      );
  }, [salaryMonths, activePayee]);

  const liveTotals = useMemo(() => {
    if (category === 'doctor_salary') {
      const gross = computedSalaryRows.reduce((s, r) => s + r.grossAmount, 0);
      const pt = computedSalaryRows.reduce((s, r) => s + r.ptAmount, 0);
      const net = computedSalaryRows.reduce((s, r) => s + r.netAmount, 0);
      return { gross, pt, net };
    }
    const amt = Math.max(0, Number(billAmountStr.replace(/,/g, '')) || 0);
    return { gross: amt, pt: 0, net: amt };
  }, [category, computedSalaryRows, billAmountStr]);

  const leaseDaysLeft = useMemo(() => {
    if (category !== 'rent' || !activePayee?.leaseEndDate) return null;
    return daysUntilLeaseExpiry(activePayee.leaseEndDate);
  }, [category, activePayee]);

  const duplicateWarning = useMemo(() => {
    if (!activePayee) return null;
    const monthKeys =
      category === 'doctor_salary'
        ? salaryMonths.map((m) => m.monthKey)
        : category === 'keb' || category === 'rent'
          ? [singleMonthKey]
          : [];
    return findDuplicateOfficeBill({
      allBills: bills,
      excludeId: editingBillId || undefined,
      category,
      payeeId: activePayee.payeeId,
      monthKeys,
      invoiceNumber,
      quarterFormRef,
    });
  }, [activePayee, category, salaryMonths, singleMonthKey, bills, editingBillId, invoiceNumber, quarterFormRef]);

  const duplicateMemoWarning = useMemo(() => {
    const clean = editingMemoNumber.trim().toLowerCase();
    if (!clean) return null;
    return (
      bills.find(
        (b) =>
          b.id !== editingBillId &&
          b.fyShort === fyShort &&
          (b.memoNumber || '').trim().toLowerCase() === clean
      ) || null
    );
  }, [bills, editingBillId, editingMemoNumber, fyShort]);

  const resetForm = (nextCat?: OfficeBillCategory) => {
    const targetCat = nextCat || category;
    setEditingBillId('');
    setEditingMemoNumber('');
    setEditingMemoSeq(0);
    setCategory(targetCat);
    setBillDate(formatDdMmYyyy(new Date()));
    setInvoiceNumber('');
    setInvoiceDate(formatDdMmYyyy(new Date()));
    setInvoiceRemarks('');
    setInvoiceCertified(true);
    setStatus('draft');
    setSentDate('');
    setPaymentDate('');
    setBankUtrNumber('');
    setChallanNumber('');
    const mk = currentMonthKey();
    setSingleMonthKey(mk);
    setAddMonthPicker(mk);
    const { year, monthIndex } = parseMonthKey(mk);
    const defPayee = payees.find((p) => p.category === targetCat && p.active);
    setSelectedPayeeId(defPayee?.payeeId || '');
    setRrNumber(defPayee?.rrNumber || '');
    setBillAmountStr(targetCat === 'rent' && defPayee?.fixedMonthlyAmount ? String(defPayee.fixedMonthlyAmount) : '');
    setSalaryMonths([
      {
        monthKey: mk,
        fixedSalary: defPayee?.fixedMonthlyAmount || 60000,
        daysMap: createDefaultAttendanceMap(year, monthIndex, 'P'),
      },
    ]);
  };

  const handleLoadDefaultPayees = async () => {
    setSeeding(true);
    setNotice(null);
    try {
      const added = await seedDefaultOfficePayees(actor);
      await loadData(true);
      setNotice({
        type: 'ok',
        text:
          added > 0
            ? `${added} official payees loaded (Dr. Sowmya B.P., CESC, Puttamma, Janata Bazar, Sanmitha Associates).`
            : 'All 5 official payees are already present.',
      });
    } catch (err) {
      setNotice({ type: 'err', text: formatFriendlyError(err, 'Failed to load default office payees.') });
    } finally {
      setSeeding(false);
    }
  };

  const handleAddSalaryMonth = () => {
    let targetMk = addMonthPicker || currentMonthKey();
    if (salaryMonths.some((m) => m.monthKey === targetMk)) {
      const latestMk = salaryMonths
        .map((m) => m.monthKey)
        .sort()
        .pop() || currentMonthKey();
      let candidate = getNextMonthKey(latestMk);
      let guard = 0;
      while (salaryMonths.some((m) => m.monthKey === candidate) && guard < 24) {
        candidate = getNextMonthKey(candidate);
        guard += 1;
      }
      targetMk = candidate;
    }
    const { year, monthIndex } = parseMonthKey(targetMk);
    setAddMonthPicker(targetMk);
    setSalaryMonths((prev) => [
      ...prev,
      {
        monthKey: targetMk,
        fixedSalary: activePayee?.fixedMonthlyAmount || 60000,
        daysMap: createDefaultAttendanceMap(year, monthIndex, 'P'),
      },
    ]);
  };

  const handleRemoveSalaryMonth = (monthKey: string) => {
    if (salaryMonths.length <= 1) return;
    setSalaryMonths((prev) => prev.filter((m) => m.monthKey !== monthKey));
  };

  const handleChangeSalaryMonth = (oldMonthKey: string, newMonthKey: string) => {
    if (!newMonthKey || oldMonthKey === newMonthKey) return;
    if (salaryMonths.some((m) => m.monthKey === newMonthKey)) {
      setNotice({ type: 'warn', text: `${getMonthLabelEn(newMonthKey)} is already added in this memo.` });
      return;
    }
    const { year, monthIndex } = parseMonthKey(newMonthKey);
    const newDays = getDaysInCalendarMonth(year, monthIndex);
    setAddMonthPicker(newMonthKey);
    setSalaryMonths((prev) =>
      prev.map((m) => {
        if (m.monthKey !== oldMonthKey) return m;
        const nextMap: Record<string, AttendanceCode> = {};
        for (let d = 1; d <= newDays; d += 1) {
          const key = String(d).padStart(2, '0');
          nextMap[key] = m.daysMap[key] || 'P';
        }
        return { ...m, monthKey: newMonthKey, daysMap: nextMap };
      })
    );
  };

  const handleToggleDay = (monthKey: string, dayKey: string) => {
    setSalaryMonths((prev) =>
      prev.map((m) => {
        if (m.monthKey !== monthKey) return m;
        const current = m.daysMap[dayKey] || 'P';
        const next: AttendanceCode = current === activeAttendancePaint ? 'P' : activeAttendancePaint;
        return { ...m, daysMap: { ...m.daysMap, [dayKey]: next } };
      })
    );
  };

  const handleMarkAllPresent = (monthKey: string) => {
    const { year, monthIndex } = parseMonthKey(monthKey);
    setSalaryMonths((prev) =>
      prev.map((m) =>
        m.monthKey === monthKey
          ? { ...m, daysMap: createDefaultAttendanceMap(year, monthIndex, 'P') }
          : m
      )
    );
  };

  const buildCurrentBillDraftObject = (memoNumber = editingMemoNumber.trim() || 'PENDING', memoSeq = editingMemoSeq || 1): OfficeBillRecord | null => {
    if (!activePayee) return null;
    const monthKeys =
      category === 'doctor_salary'
        ? computedSalaryRows.map((r) => r.monthKey)
        : [singleMonthKey];
    const periodSummary =
      category === 'tds'
        ? {
            en: quarterFormRef.trim() || getMonthLabelEn(singleMonthKey),
            kn: quarterFormRef.trim() || getMonthLabelKn(singleMonthKey),
          }
        : formatPeriodSummary(monthKeys);
    return {
      id: editingBillId || 'draft',
      category,
      memoNumber,
      memoSeq,
      fyShort,
      billDate: formatCompactDateToDash(billDate) || formatDdMmYyyy(new Date()),
      payeeId: activePayee.payeeId,
      payeeNameEn: activePayee.nameEn,
      payeeNameKn: activePayee.nameKn,
      bankPayeeName: activePayee.bankPayeeName,
      bankName: activePayee.bankName,
      branchName: activePayee.branchName,
      accountNumber: activePayee.accountNumber,
      ifscCode: activePayee.ifscCode,
      referenceOrderKn: activePayee.referenceOrderKn,
      referenceOrderEn: activePayee.referenceOrderEn,
      vendorAddressKn: activePayee.vendorAddressKn,
      vendorAddressEn: activePayee.vendorAddressEn,
      rrNumber: rrNumber || activePayee.rrNumber,
      invoiceNumber,
      invoiceDate: formatCompactDateToDash(invoiceDate),
      quarterFormRef,
      periodLabelEn: periodSummary.en,
      periodLabelKn: periodSummary.kn,
      monthKeysJson: JSON.stringify(monthKeys),
      salaryRowsJson: category === 'doctor_salary' ? JSON.stringify(computedSalaryRows) : '[]',
      leaseStartDate: activePayee.leaseStartDate,
      leaseEndDate: activePayee.leaseEndDate,
      grossAmount: liveTotals.gross,
      ptDeduction: liveTotals.pt,
      netAmount: liveTotals.net,
      invoiceCertified,
      invoiceRemarks,
      status,
      sentDate: formatCompactDateToDash(sentDate),
      paymentDate: formatCompactDateToDash(paymentDate),
      bankUtrNumber,
      challanNumber,
      createdByUid: actor.uid,
      createdByUsername: actor.username,
      updatedByUid: actor.uid,
      updatedByUsername: actor.username,
    };
  };

  const handleSaveBill = async (andPrint = false) => {
    if (!canEdit) return;
    setNotice(null);
    const cleanMemo = editingMemoNumber.trim();
    if (!cleanMemo) {
      setNotice({
        type: 'err',
        text: isKn
          ? 'ಉಳಿಸುವ ಮೊದಲು ಜ್ಞಾಪನ ಸಂಖ್ಯೆ (Memo Number) ಕೈಯಿಂದ ನಮೂದಿಸಿ.'
          : 'Enter Memo Number manually before saving.',
      });
      return;
    }
    if (duplicateMemoWarning) {
      setNotice({
        type: 'err',
        text: isKn
          ? `ಜ್ಞಾಪನ ಸಂಖ್ಯೆ "${cleanMemo}" ಈಗಾಗಲೇ ${fyShort} ರಲ್ಲಿ ಬಳಕೆಯಲ್ಲಿದೆ (${duplicateMemoWarning.payeeNameEn}). ದಯವಿಟ್ಟು ಬೇರೆ ಸಂಖ್ಯೆ ನಮೂದಿಸಿ.`
          : `Memo Number "${cleanMemo}" already exists in ${fyShort} (${duplicateMemoWarning.payeeNameEn}, ₹${formatRsOffice(duplicateMemoWarning.netAmount)}). Enter a unique Memo Number.`,
      });
      return;
    }
    if (!activePayee) {
      setNotice({ type: 'err', text: 'Load or add a Payee for this category first.' });
      return;
    }
    if (liveTotals.net <= 0) {
      setNotice({ type: 'err', text: 'Enter a valid bill amount greater than 0.' });
      return;
    }
    if (category !== 'doctor_salary' && !invoiceCertified) {
      setNotice({
        type: 'err',
        text: 'Invoice certification is missing — tick the Invoice Verification Certification checkbox before saving/printing.',
      });
      return;
    }
    if (bankUtrNumber.trim().length >= 4) {
      const dupUtr = findDuplicateOfficeUtr(bills, bankUtrNumber, editingBillId || undefined);
      if (dupUtr) {
        setNotice({
          type: 'err',
          text: `Duplicate Bank UTR detected! Already recorded on Memo ${dupUtr.memoNumber} (${dupUtr.payeeNameEn}).`,
        });
        return;
      }
    }
    if (duplicateWarning) {
      const ok = await confirmAction({
        tone: 'danger',
        title: 'Possible Duplicate Office Bill',
        message: `A ${getCategoryMeta(category).shortEn} bill already exists (Memo ${duplicateWarning.memoNumber}, ${duplicateWarning.periodLabelEn || duplicateWarning.invoiceNumber || duplicateWarning.quarterFormRef}). Save anyway?`,
        confirmLabel: 'Save Anyway',
      });
      if (!ok) return;
    }

    const derivedMemoSeq = deriveManualMemoSeq(cleanMemo, editingMemoSeq || 1);
    const draft = buildCurrentBillDraftObject(cleanMemo, derivedMemoSeq);
    if (!draft) return;

    setSaving(true);
    try {
      const saved = await saveOfficeBill(
        {
          id: editingBillId || undefined,
          category: draft.category,
          memoNumber: cleanMemo,
          memoSeq: derivedMemoSeq,
          fyShort: draft.fyShort,
          billDate: draft.billDate,
          payeeId: draft.payeeId,
          payeeNameEn: draft.payeeNameEn,
          payeeNameKn: draft.payeeNameKn,
          bankPayeeName: draft.bankPayeeName,
          bankName: draft.bankName,
          branchName: draft.branchName,
          accountNumber: draft.accountNumber,
          ifscCode: draft.ifscCode,
          referenceOrderKn: draft.referenceOrderKn,
          referenceOrderEn: draft.referenceOrderEn,
          vendorAddressKn: draft.vendorAddressKn,
          vendorAddressEn: draft.vendorAddressEn,
          rrNumber: draft.rrNumber,
          invoiceNumber: draft.invoiceNumber,
          invoiceDate: draft.invoiceDate,
          quarterFormRef: draft.quarterFormRef,
          periodLabelEn: draft.periodLabelEn,
          periodLabelKn: draft.periodLabelKn,
          monthKeysJson: draft.monthKeysJson,
          salaryRowsJson: draft.salaryRowsJson,
          leaseStartDate: draft.leaseStartDate,
          leaseEndDate: draft.leaseEndDate,
          grossAmount: draft.grossAmount,
          ptDeduction: draft.ptDeduction,
          netAmount: draft.netAmount,
          invoiceCertified: draft.invoiceCertified,
          invoiceRemarks: draft.invoiceRemarks,
          status: draft.status,
          sentDate: draft.sentDate,
          paymentDate: draft.paymentDate,
          bankUtrNumber: draft.bankUtrNumber,
          challanNumber: draft.challanNumber,
        },
        actor,
        bills
      );
      setEditingBillId(saved.id);
      setEditingMemoNumber(saved.memoNumber);
      setEditingMemoSeq(saved.memoSeq);
      await loadData(true);
      const savedBillObj: OfficeBillRecord = {
        ...draft,
        id: saved.id,
        memoNumber: saved.memoNumber,
        memoSeq: saved.memoSeq,
      };
      setNotice({
        type: 'ok',
        text: `Saved Memo ${saved.memoNumber} (${formatRsOffice(savedBillObj.netAmount)}).`,
      });
      if (andPrint) {
        setPrintJob({ bill: savedBillObj, mode: printCopyMode });
      }
    } catch (err) {
      setNotice({ type: 'err', text: formatFriendlyError(err, 'Failed to save office bill.') });
    } finally {
      setSaving(false);
    }
  };

  const handleEditExistingBill = (b: OfficeBillRecord) => {
    setEditingBillId(b.id);
    setEditingMemoNumber(b.memoNumber);
    setEditingMemoSeq(b.memoSeq);
    setCategory(b.category);
    setFyShort(b.fyShort);
    setBillDate(b.billDate);
    setSelectedPayeeId(b.payeeId);
    setInvoiceNumber(b.invoiceNumber || '');
    setInvoiceDate(b.invoiceDate || '');
    setRrNumber(b.rrNumber || '');
    setQuarterFormRef(b.quarterFormRef || '');
    setInvoiceCertified(Boolean(b.invoiceCertified));
    setInvoiceRemarks(b.invoiceRemarks || '');
    setStatus(b.status);
    setSentDate(b.sentDate || '');
    setPaymentDate(b.paymentDate || '');
    setBankUtrNumber(b.bankUtrNumber || '');
    setChallanNumber(b.challanNumber || '');
    const mKeys = parseMonthKeysJson(b.monthKeysJson);
    if (b.category === 'doctor_salary') {
      const sRows = parseSalaryRowsJson(b.salaryRowsJson);
      if (sRows.length > 0) {
        const latestMk = sRows[sRows.length - 1].monthKey;
        setAddMonthPicker(latestMk);
        setSalaryMonths(
          sRows.map((r) => ({
            monthKey: r.monthKey,
            fixedSalary: r.fixedSalary,
            daysMap: r.daysMap || {},
          }))
        );
      }
    } else {
      if (mKeys[0]) setSingleMonthKey(mKeys[0]);
      setBillAmountStr(String(b.netAmount || ''));
    }
    setMainTab('entry');
  };

  const getNextMonthKey = (mk: string): string => {
    const { year, monthIndex } = parseMonthKey(mk);
    const next = new Date(year, monthIndex + 1, 1);
    return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`;
  };

  const handleCopyForNextMonth = (b: OfficeBillRecord) => {
    setEditingBillId('');
    setEditingMemoNumber('');
    setEditingMemoSeq(0);
    setCategory(b.category);
    setFyShort(getCurrentFyShort());
    setBillDate(formatDdMmYyyy(new Date()));
    setSelectedPayeeId(b.payeeId);
    setInvoiceNumber('');
    setInvoiceDate(formatDdMmYyyy(new Date()));
    setRrNumber(b.rrNumber || '');
    setQuarterFormRef(b.quarterFormRef || '');
    setInvoiceCertified(true);
    setInvoiceRemarks(b.invoiceRemarks || '');
    setStatus('draft');
    setSentDate('');
    setPaymentDate('');
    setBankUtrNumber('');
    setChallanNumber('');

    const mKeys = parseMonthKeysJson(b.monthKeysJson);
    if (b.category === 'doctor_salary') {
      const sRows = parseSalaryRowsJson(b.salaryRowsJson);
      const latestMk = mKeys.length > 0 ? mKeys.slice().sort().pop()! : currentMonthKey();
      const nextMk = getNextMonthKey(latestMk);
      const { year, monthIndex } = parseMonthKey(nextMk);
      const baseSalary = sRows[0]?.fixedSalary || 60000;
      setAddMonthPicker(nextMk);
      setSalaryMonths([
        {
          monthKey: nextMk,
          fixedSalary: baseSalary,
          daysMap: createDefaultAttendanceMap(year, monthIndex, 'P'),
        },
      ]);
      setNotice({
        type: 'ok',
        text: `Copied ${b.payeeNameEn} for ${getMonthLabelEn(nextMk)} (fresh all-present attendance). Enter the new Memo Number & save.`,
      });
    } else if (b.category === 'keb' || b.category === 'rent') {
      const nextMk = mKeys[0] ? getNextMonthKey(mKeys[0]) : currentMonthKey();
      setSingleMonthKey(nextMk);
      setBillAmountStr(b.category === 'rent' ? String(b.netAmount || '') : '');
      setNotice({
        type: 'ok',
        text: `Copied ${getCategoryMeta(b.category).shortEn} (${b.payeeNameEn}) for ${getMonthLabelEn(nextMk)}. Enter the new Memo Number, bill details & save.`,
      });
    } else {
      setBillAmountStr(String(b.netAmount || ''));
      setNotice({
        type: 'ok',
        text: `Copied ${getCategoryMeta(b.category).shortEn} (${b.payeeNameEn}) as a new draft. Enter the new Memo Number, update bill/quarter ref & save.`,
      });
    }
    setMainTab('entry');
  };

  const handleSaveTracking = async () => {
    if (!trackingBill) return;
    if (trackUtr.trim().length >= 4) {
      const dup = findDuplicateOfficeUtr(bills, trackUtr, trackingBill.id);
      if (dup) {
        setNotice({
          type: 'err',
          text: `Duplicate Bank UTR! Already used on Memo ${dup.memoNumber} (${dup.payeeNameEn}).`,
        });
        return;
      }
    }
    try {
      await updateOfficeBillTracking({
        bill: trackingBill,
        status: trackStatus,
        sentDate: formatCompactDateToDash(trackSentDate),
        paymentDate: formatCompactDateToDash(trackPayDate),
        bankUtrNumber: trackUtr,
        challanNumber: trackChallan,
        actor,
      });
      setTrackingBill(null);
      await loadData(true);
      setNotice({ type: 'ok', text: `Updated payment/UTR status for Memo ${trackingBill.memoNumber}.` });
    } catch (err) {
      setNotice({ type: 'err', text: formatFriendlyError(err, 'Failed to update payment/UTR status.') });
    }
  };

  const handleDeleteBill = async (b: OfficeBillRecord) => {
    const ok = await confirmAction({
      tone: 'danger',
      title: `Delete Memo ${b.memoNumber}?`,
      message: `Remove ${getCategoryMeta(b.category).shortEn} — ${b.payeeNameEn} (₹${formatRsOffice(b.netAmount)}) permanently?`,
      confirmLabel: 'Delete Bill',
    });
    if (!ok) return;
    try {
      await deleteOfficeBill(b);
      if (editingBillId === b.id) resetForm();
      await loadData(true);
      setNotice({ type: 'ok', text: `Deleted Memo ${b.memoNumber}.` });
    } catch (err) {
      setNotice({ type: 'err', text: formatFriendlyError(err, 'Failed to delete office bill.') });
    }
  };

  const openNewPayeeForm = (cat: OfficeBillCategory = 'doctor_salary') => {
    setEditingPayee(null);
    setPfIsNew(true);
    setPfCategory(cat);
    setPfNameEn('');
    setPfNameKn('');
    setPfBankPayee('');
    setPfBankName('');
    setPfBranch('');
    setPfAccount('');
    setPfIfsc('');
    setPfFixedAmt(cat === 'doctor_salary' ? '60000' : cat === 'rent' ? '49000' : '0');
    setPfOrderKn('');
    setPfOrderEn('');
    setPfRr('');
    setPfAddrKn('');
    setPfAddrEn('');
    setPfLeaseStart('');
    setPfLeaseEnd('');
    setPfPtThreshold('15000');
    setPfPtAmount('200');
    setShowPayeeForm(true);
  };

  const openEditPayeeForm = (p: OfficePayee) => {
    setEditingPayee(p);
    setPfIsNew(false);
    setPfCategory(p.category);
    setPfNameEn(p.nameEn);
    setPfNameKn(p.nameKn);
    setPfBankPayee(p.bankPayeeName);
    setPfBankName(p.bankName);
    setPfBranch(p.branchName);
    setPfAccount(p.accountNumber);
    setPfIfsc(p.ifscCode);
    setPfFixedAmt(String(p.fixedMonthlyAmount || 0));
    setPfOrderKn(p.referenceOrderKn || '');
    setPfOrderEn(p.referenceOrderEn || '');
    setPfRr(p.rrNumber || '');
    setPfAddrKn(p.vendorAddressKn || '');
    setPfAddrEn(p.vendorAddressEn || '');
    setPfLeaseStart(p.leaseStartDate || '');
    setPfLeaseEnd(p.leaseEndDate || '');
    setPfPtThreshold(String(p.ptThreshold ?? 15000));
    setPfPtAmount(String(p.ptAmount ?? 200));
    setShowPayeeForm(true);
  };

  const handleSavePayeeForm = async () => {
    if (!pfNameEn.trim() || !pfBankPayee.trim() || !pfBankName.trim() || !pfAccount.trim() || !pfIfsc.trim()) {
      setNotice({ type: 'err', text: 'Fill Payee Name, Bank Payee Name, Bank Name, Account No., and IFSC.' });
      return;
    }
    try {
      await saveOfficePayee(
        {
          payeeId: editingPayee?.payeeId,
          category: pfCategory,
          nameEn: pfNameEn,
          nameKn: pfNameKn,
          bankPayeeName: pfBankPayee,
          bankName: pfBankName,
          branchName: pfBranch,
          accountNumber: pfAccount,
          ifscCode: pfIfsc,
          fixedMonthlyAmount: Number(pfFixedAmt) || 0,
          referenceOrderKn: pfOrderKn,
          referenceOrderEn: pfOrderEn,
          rrNumber: pfRr,
          vendorAddressKn: pfAddrKn,
          vendorAddressEn: pfAddrEn,
          leaseStartDate: pfLeaseStart,
          leaseEndDate: pfLeaseEnd,
          ptThreshold: Number(pfPtThreshold) || 0,
          ptAmount: Number(pfPtAmount) || 0,
          active: true,
        },
        actor,
        !pfIsNew
      );
      setShowPayeeForm(false);
      await loadData(true);
      setNotice({ type: 'ok', text: `Saved payee ${pfNameEn}.` });
    } catch (err) {
      setNotice({ type: 'err', text: formatFriendlyError(err, 'Failed to save office payee.') });
    }
  };

  const savedMonthOptions = useMemo(() => buildMonthFilterOptions(bills), [bills]);

  const filteredSavedBills = useMemo(() => {
    return bills.filter((b) => {
      if (savedCatFilter !== 'all' && b.category !== savedCatFilter) return false;
      if (savedStatusFilter !== 'all' && b.status !== savedStatusFilter) return false;
      if (savedMonthFilter) {
        const months = parseMonthKeysJson(b.monthKeysJson);
        const mmYyyy = `${savedMonthFilter.slice(5, 7)}-${savedMonthFilter.slice(0, 4)}`;
        if (!months.includes(savedMonthFilter) && !(b.billDate || '').includes(mmYyyy)) {
          return false;
        }
      }
      return true;
    });
  }, [bills, savedCatFilter, savedStatusFilter, savedMonthFilter]);

  const officeOverview = useMemo(() => {
    let draft = 0;
    let sent = 0;
    let paid = 0;
    let paidAmount = 0;
    let pendingAmount = 0;
    for (const b of bills) {
      const amt = Number(b.netAmount) || 0;
      if (b.status === 'paid') {
        paid += 1;
        paidAmount += amt;
      } else if (b.status === 'sent') {
        sent += 1;
        pendingAmount += amt;
      } else {
        draft += 1;
        pendingAmount += amt;
      }
    }
    return {
      total: bills.length,
      draft,
      sent,
      paid,
      paidAmount,
      pendingAmount,
    };
  }, [bills]);

  const openSavedFiltered = (nextStatus: 'all' | OfficeBillStatus) => {
    setSavedCatFilter('all');
    setSavedStatusFilter(nextStatus);
    setMainTab('saved');
  };

  const draftPreview = buildCurrentBillDraftObject();

  return (
    <div className="space-y-4">
      <OfficeLetterhead />

      {/* Header Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base sm:text-xl font-bold text-slate-900 leading-snug flex items-center gap-2">
            <Building2 className="w-5 h-5 text-teal-700" />
            <span>{bi(`${officePageTitleEn} (MS, ESI Hospital, Mysuru)`, `${officePageTitleKn} (ಕಾ.ರಾ.ವಿ. ಆಸ್ಪತ್ರೆ, ಮೈಸೂರು)`)}</span>
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            {bi(
              'Contract Doctor Salary · KEB · Building Rent · Stationery · TDS e-Filing — 2 Copies (Payment + Office) · Optional 3+2',
              'ಗುತ್ತಿಗೆ ವೈದ್ಯರ ವೇತನ · ವಿದ್ಯುತ್ · ಕಟ್ಟಡ ಬಾಡಿಗೆ · ಲೇಖನ ಸಾಮಗ್ರಿ · ಇ-ಟಿಡಿಎಸ್ — 2 ಪ್ರತಿಗಳು (ಪಾವತಿ + ಕಚೇರಿ) · ಐಚ್ಛಿಕ 3+2'
            )}
          </p>
        </div>

        {/* Print controls strip */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={printCopyMode}
            onChange={(e) =>
              setPrintCopyMode(
                e.target.value as 'two_copies' | 'copy_payment' | 'copy_office' | 'full_packet'
              )
            }
            aria-label="Print Copy Set"
            className="h-10 sm:h-8 px-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-medium text-slate-800"
          >
            <option value="two_copies">
              {bi('Copies: 2 (Payment + Office)', 'ಪ್ರತಿಗಳು: 2 (ಪಾವತಿ + ಕಚೇರಿ)')}
            </option>
            <option value="copy_payment">
              {bi('Copy 1/2: Payment Only', 'ಪ್ರತಿ 1/2: ಪಾವತಿ ಮಾತ್ರ')}
            </option>
            <option value="copy_office">
              {bi('Copy 2/2: Office Only', 'ಪ್ರತಿ 2/2: ಕಚೇರಿ ಮಾತ್ರ')}
            </option>
            <option value="full_packet">
              {bi('3 Full Sets + 2 Extra Memos', '3 ಪೂರ್ಣ ಸೆಟ್ + 2 ಹೆಚ್ಚುವರಿ ಜ್ಞಾಪನ')}
            </option>
          </select>
          <select
            value={printLang}
            onChange={(e) => setPrintLang(e.target.value as UiLanguage)}
            aria-label="Print Language"
            className="h-10 sm:h-8 px-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-medium text-slate-800"
          >
            <option value="kn">Print: ಕನ್ನಡ (Official)</option>
            <option value="en">Print: English</option>
            <option value="both">Print: Both (EN + ಕನ್ನಡ)</option>
          </select>
          <button
            type="button"
            onClick={() => setIncludeLetterhead((v) => !v)}
            className={`h-10 sm:h-8 px-2.5 text-xs font-medium rounded-lg border transition-colors ${
              includeLetterhead
                ? 'bg-teal-50 border-teal-300 text-teal-800'
                : 'bg-slate-50 border-slate-300 text-slate-700'
            }`}
          >
            {includeLetterhead
              ? bi('With Letterhead', 'ಲೆಟರ್‌ಹೆಡ್ ಸಹಿತ')
              : bi('Pre-Printed Paper', 'ಪ್ರಿಂಟ್ ಲೆಟರ್‌ಹೆಡ್')}
          </button>
          <button
            type="button"
            onClick={() => void loadData(true)}
            className="h-10 sm:h-8 px-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{bi('Refresh', 'ರಿಫ್ರೆಶ್')}</span>
          </button>
        </div>
      </div>

      {/* Compact Office Bills Summary KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <button
          type="button"
          onClick={() => openSavedFiltered('all')}
          className="text-left bg-white border border-slate-200 hover:border-teal-300 rounded-xl px-3 py-2.5 transition-colors"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {bi('Total Bills', 'ಒಟ್ಟು ಬಿಲ್‌ಗಳು')}
          </p>
          <p className="mt-0.5 text-lg font-bold font-mono tabular-nums text-slate-900">
            {officeOverview.total}
          </p>
        </button>
        <button
          type="button"
          onClick={() => openSavedFiltered('draft')}
          className="text-left bg-white border border-slate-200 hover:border-amber-300 rounded-xl px-3 py-2.5 transition-colors"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-700">
            {bi('Draft', 'ಕರಡು')}
          </p>
          <p className="mt-0.5 text-lg font-bold font-mono tabular-nums text-amber-800">
            {officeOverview.draft}
          </p>
        </button>
        <button
          type="button"
          onClick={() => openSavedFiltered('sent')}
          className="text-left bg-white border border-slate-200 hover:border-sky-300 rounded-xl px-3 py-2.5 transition-colors"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-sky-700">
            {bi('Sent to MS', 'MS ಗೆ ಕಳುಹಿಸಿದೆ')}
          </p>
          <p className="mt-0.5 text-lg font-bold font-mono tabular-nums text-sky-800">
            {officeOverview.sent}
          </p>
        </button>
        <button
          type="button"
          onClick={() => openSavedFiltered('paid')}
          className="text-left bg-white border border-slate-200 hover:border-emerald-300 rounded-xl px-3 py-2.5 transition-colors"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
            {bi('Paid', 'ಪಾವತಿಯಾದ')}
          </p>
          <p className="mt-0.5 text-lg font-bold font-mono tabular-nums text-emerald-800">
            {officeOverview.paid}
          </p>
        </button>
        <button
          type="button"
          onClick={() => openSavedFiltered('paid')}
          className="text-left bg-emerald-50/70 border border-emerald-200 hover:border-emerald-400 rounded-xl px-3 py-2.5 transition-colors"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800">
            {bi('Paid Total', 'ಪಾವತಿ ಮೊತ್ತ')}
          </p>
          <p className="mt-0.5 text-base sm:text-lg font-bold font-mono tabular-nums text-emerald-900 truncate">
            ₹{formatRsOffice(officeOverview.paidAmount)}
          </p>
        </button>
        <button
          type="button"
          onClick={() => openSavedFiltered('sent')}
          className="text-left bg-amber-50/70 border border-amber-200 hover:border-amber-400 rounded-xl px-3 py-2.5 transition-colors"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-800">
            {bi('Pending Total', 'ಬಾಕಿ ಮೊತ್ತ')}
          </p>
          <p className="mt-0.5 text-base sm:text-lg font-bold font-mono tabular-nums text-amber-900 truncate">
            ₹{formatRsOffice(officeOverview.pendingAmount)}
          </p>
        </button>
      </div>

      {/* Main Navigation Sub-tabs */}
      <div className="flex flex-wrap items-center gap-1.5 bg-white border border-slate-200 rounded-xl p-1.5">
        {[
          { id: 'entry' as MainTab, icon: <FileText className="w-3.5 h-3.5" />, label: editingBillId ? bi('Edit Bill', 'ಬಿಲ್ ತಿದ್ದುಪಡಿ') : bi('New Bill Entry', 'ಹೊಸ ಬಿಲ್ ನಮೂದು') },
          { id: 'saved' as MainTab, icon: <CalendarDays className="w-3.5 h-3.5" />, label: `${bi('Saved Bills & UTR', 'ಉಳಿಸಿದ ಬಿಲ್‌ಗಳು')} (${bills.length})` },
          { id: 'payees' as MainTab, icon: <Users className="w-3.5 h-3.5" />, label: `${bi('Payee Directory', 'ಪಾವತಿದಾರರ ಪಟ್ಟಿ')} (${payees.length})` },
          { id: 'reports' as MainTab, icon: <Printer className="w-3.5 h-3.5" />, label: bi('Office Reports', 'ಕಚೇರಿ ವರದಿಗಳು') },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setMainTab(t.id)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              mainTab === t.id
                ? 'bg-teal-700 text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* Notice Banner */}
      {notice && (
        <div
          className={`px-3.5 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : notice.type === 'warn'
                ? 'bg-amber-50 border-amber-200 text-amber-800'
                : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* One-time 5 Default Payees loader prompt if empty */}
      {!loading && payees.length < DEFAULT_OFFICE_PAYEES.length && canEdit && (
        <div className="px-4 py-3 bg-amber-50 border border-amber-200 rounded-xl flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-amber-900">
            <p className="font-semibold">
              {bi(
                'Load the 5 Official Pre-Configured Payees (One Click)',
                '5 ಅಧಿಕೃತ ಪಾವತಿದಾರರ ವಿವರಗಳನ್ನು ಲೋಡ್ ಮಾಡಿ (ಒಂದೇ ಕ್ಲಿಕ್)'
              )}
            </p>
            <p className="mt-0.5 text-xs text-amber-800">
              Dr. Sowmya B.P. · AEE CESC Hootagalli · Puttamma (Rent) · Janata Bazar (Stationery) · Sanmitha Associates (TDS)
            </p>
          </div>
          <button
            type="button"
            disabled={seeding}
            onClick={() => void handleLoadDefaultPayees()}
            className="h-9 px-3.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg shrink-0 disabled:opacity-60"
          >
            {seeding ? 'Loading...' : bi('Load 5 Official Payees', '5 ಪಾವತಿದಾರರನ್ನು ಲೋಡ್ ಮಾಡಿ')}
          </button>
        </div>
      )}

      {/* --- TAB 1: NEW / EDIT BILL ENTRY --- */}
      {mainTab === 'entry' && (
        <div className="space-y-4">
          {/* Category Picker */}
          <div className="bg-white border border-slate-200 rounded-xl p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <span className="text-xs font-semibold text-slate-700">
                {bi('1. Select Office Bill Category', '1. ಕಚೇರಿ ಬಿಲ್ ವರ್ಗ ಆಯ್ಕೆ ಮಾಡಿ')}
              </span>
              {editingBillId && (
                <button
                  type="button"
                  onClick={() => resetForm()}
                  className="text-xs font-medium text-teal-700 hover:underline inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{bi('Switch to New Bill', 'ಹೊಸ ಬಿಲ್')}</span>
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {OFFICE_BILL_CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    if (!editingBillId) setCategory(c.id);
                  }}
                  disabled={Boolean(editingBillId) && category !== c.id}
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold text-center transition-colors disabled:opacity-40 last:col-span-2 sm:last:col-span-1 ${
                    category === c.id
                      ? 'bg-teal-700 border-teal-700 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {isKn ? c.shortKn : c.shortEn}
                </button>
              ))}
            </div>
          </div>

          {/* Alerts */}
          {duplicateMemoWarning && (
            <div className="px-3.5 py-2.5 bg-red-50 border border-red-300 rounded-xl text-xs text-red-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
              <span>
                <strong>{bi('Duplicate Memo Number:', 'ನಕಲಿ ಜ್ಞಾಪನ ಸಂಖ್ಯೆ:')}</strong>{' '}
                <strong>{editingMemoNumber.trim()}</strong> already exists in {fyShort} ({duplicateMemoWarning.payeeNameEn}, ₹{formatRsOffice(duplicateMemoWarning.netAmount)}). Please enter a unique Memo Number.
              </span>
            </div>
          )}
          {duplicateWarning && (
            <div className="px-3.5 py-2.5 bg-amber-50 border border-amber-300 rounded-xl text-xs text-amber-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                <strong>{bi('Duplicate Alert:', 'ನಕಲಿ ಬಿಲ್ ಎಚ್ಚರಿಕೆ:')}</strong>{' '}
                Memo <strong>{duplicateWarning.memoNumber}</strong> already exists for this period/bill ({duplicateWarning.payeeNameEn}, ₹{formatRsOffice(duplicateWarning.netAmount)}).
              </span>
            </div>
          )}
          {leaseDaysLeft !== null && leaseDaysLeft <= 120 && (
            <div className="px-3.5 py-2.5 bg-amber-50 border border-amber-300 rounded-xl text-xs text-amber-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                <strong>{bi('Lease Agreement Notice:', 'ಬಾಡಿಗೆ ಕರಾರು ಸೂಚನೆ:')}</strong>{' '}
                {leaseDaysLeft <= 0
                  ? `Lease ended on ${activePayee?.leaseEndDate}. Renew agreement before sending next rent bill.`
                  : `Lease expires on ${activePayee?.leaseEndDate} (${leaseDaysLeft} days remaining).`}
              </span>
            </div>
          )}

          {/* Meta & Payee Details */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {bi('Payee / Doctor / Agency', 'ಪಾವತಿದಾರರು / ವೈದ್ಯರು / ಸಂಸ್ಥೆ')}
              </label>
              <select
                value={activePayee?.payeeId || ''}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedPayeeId(id);
                  const found = payees.find((p) => p.payeeId === id);
                  if (found) {
                    if (category === 'keb') setRrNumber(found.rrNumber || '');
                    if (category === 'rent' && found.fixedMonthlyAmount) {
                      setBillAmountStr(String(found.fixedMonthlyAmount));
                    }
                    if (category === 'doctor_salary' && found.fixedMonthlyAmount) {
                      setSalaryMonths((prev) =>
                        prev.map((m) => ({ ...m, fixedSalary: found.fixedMonthlyAmount }))
                      );
                    }
                  }
                }}
                className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
              >
                {payeesForCategory.length === 0 ? (
                  <option value="">No payee loaded</option>
                ) : (
                  payeesForCategory.map((p) => (
                    <option key={p.payeeId} value={p.payeeId}>
                      {isKn ? p.nameKn || p.nameEn : p.nameEn}
                    </option>
                  ))
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {bi('Financial Year', 'ಆರ್ಥಿಕ ವರ್ಷ')}
              </label>
              <select
                value={fyShort}
                disabled={Boolean(editingBillId)}
                onChange={(e) => {
                  const nextFy = e.target.value;
                  setFyShort(nextFy);
                  setQuarterFormRef((prev) =>
                    /^\d{4}-\d{2}/.test(prev.trim())
                      ? prev.trim().replace(/^\d{4}-\d{2}/, nextFy)
                      : prev
                  );
                }}
                className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg disabled:bg-slate-50"
              >
                {fyOptions.map((fy) => (
                  <option key={fy} value={fy}>
                    {fy}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {bi('Memo Date (dd-mm-yyyy)', 'ಜ್ಞಾಪನ ದಿನಾಂಕ')}
              </label>
              <input
                type="text"
                value={billDate}
                onChange={(e) => setBillDate(e.target.value)}
                onBlur={() => setBillDate(formatCompactDateToDash(billDate))}
                placeholder="dd-mm-yyyy"
                className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {bi('Memo Number', 'ಜ್ಞಾಪನ ಸಂಖ್ಯೆ')} <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={40}
                value={editingMemoNumber}
                onChange={(e) => setEditingMemoNumber(e.target.value)}
                placeholder={`e.g. 145/${fyShort}`}
                disabled={!canEdit}
                className={`w-full h-10 sm:h-9 px-2.5 text-base sm:text-xs font-mono bg-white border rounded-lg disabled:bg-slate-50 ${
                  duplicateMemoWarning
                    ? 'border-red-500 text-red-900 focus:outline-none focus:ring-2 focus:ring-red-200'
                    : !editingMemoNumber.trim()
                      ? 'border-amber-400 focus:outline-none focus:ring-2 focus:ring-teal-200'
                      : 'border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-200'
                }`}
              />
              <p className="mt-1 text-xs font-mono text-slate-500 truncate" title={editingMemoNumber.trim() ? (isKn ? formatFullMemoRefKn(editingMemoNumber) : formatFullMemoRefEn(editingMemoNumber)) : ''}>
                {editingMemoNumber.trim()
                  ? isKn
                    ? formatFullMemoRefKn(editingMemoNumber)
                    : formatFullMemoRefEn(editingMemoNumber)
                  : bi('Required — enter manually before saving', 'ಕಡ್ಡಾಯ — ಉಳಿಸುವ ಮೊದಲು ನಮೂದಿಸಿ')}
              </p>
            </div>

            {activePayee && (
              <div className="sm:col-span-2 lg:col-span-4 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 flex flex-wrap gap-x-5 gap-y-1">
                <span><strong>Bank Payee:</strong> {activePayee.bankPayeeName}</span>
                <span><strong>Bank:</strong> {activePayee.bankName}</span>
                <span><strong>A/C:</strong> <span className="font-mono">{activePayee.accountNumber}</span></span>
                <span><strong>IFSC:</strong> <span className="font-mono">{activePayee.ifscCode}</span></span>
              </div>
            )}
          </div>

          {/* --- CONTRACT DOCTOR SALARY: MULTI-MONTH ATTENDANCE & PT CALCULATOR --- */}
          {category === 'doctor_salary' ? (
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    {bi('2. Attendance & Salary Calculation', '2. ಹಾಜರಾತಿ ಮತ್ತು ವೇತನ ಲೆಕ್ಕಾಚಾರ')}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {bi(
                      `Auto 28/29/30/31 days · Whole-rupee round (.49 down, .50 up) · PT ₹${activePayee?.ptAmount ?? 200} above ₹${activePayee?.ptThreshold ?? 15000} · Only ಗೈ.ಹಾ. deducts pay`,
                      `ಸ್ವಯಂ 28/29/30/31 ದಿನಗಳು · ಪೂರ್ಣ ರೂ. ರೌಂಡ್ (.49 ಕೆಳಗೆ, .50 ಮೇಲೆ) · ₹${activePayee?.ptThreshold ?? 15000} ಮೇಲ್ಪಟ್ಟರೆ PT ₹${activePayee?.ptAmount ?? 200} · ಗೈ.ಹಾ. ಮಾತ್ರ ಕಡಿತ`
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <MonthYearPicker
                    value={salaryMonths.length === 1 ? salaryMonths[0].monthKey : addMonthPicker}
                    onChange={(mk) => {
                      if (salaryMonths.length === 1) {
                        handleChangeSalaryMonth(salaryMonths[0].monthKey, mk);
                      } else {
                        setAddMonthPicker(mk);
                      }
                    }}
                    isKn={isKn}
                    selectClassName="h-10 sm:h-8 px-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900"
                    ariaLabel="Select salary month and year"
                  />
                  <button
                    type="button"
                    onClick={handleAddSalaryMonth}
                    className="h-10 sm:h-8 px-3 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{bi('Add Month', 'ತಿಂಗಳು ಸೇರಿಸಿ')}</span>
                  </button>
                </div>
              </div>

              {/* Paint brush legend selector */}
              <div className="flex flex-wrap items-center gap-1.5 p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                <span className="text-xs font-semibold text-slate-600 mr-1">
                  {bi('Tap day to mark as:', 'ದಿನದ ಮೇಲೆ ಕ್ಲಿಕ್ ಮಾಡಿ:')}
                </span>
                {ATTENDANCE_CODES.map((c) => (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => setActiveAttendancePaint(c.code)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-all ${c.badgeClass} ${
                      activeAttendancePaint === c.code ? 'ring-2 ring-teal-700' : 'opacity-75 hover:opacity-100'
                    }`}
                  >
                    {c.shortKn} = {isKn ? c.labelKn : c.labelEn}
                  </button>
                ))}
              </div>

              {/* Each selected month attendance grid */}
              {computedSalaryRows.map((row) => {
                const days = Array.from({ length: row.daysInMonth }, (_, i) => i + 1);
                return (
                  <div key={row.monthKey} className="border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-900">
                        <MonthYearPicker
                          value={row.monthKey}
                          onChange={(mk) => handleChangeSalaryMonth(row.monthKey, mk)}
                          isKn={isKn}
                          selectClassName="h-8 px-1.5 text-xs font-semibold bg-white border border-slate-300 rounded text-slate-900"
                          ariaLabel={`Change month for ${getMonthLabelEn(row.monthKey)}`}
                        />
                        <span className="font-normal text-slate-500">
                          {isKn ? getMonthLabelEn(row.monthKey) : getMonthLabelKn(row.monthKey)} ({row.daysInMonth} days)
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="text-[11px] text-slate-600 inline-flex items-center gap-1">
                          <span>{bi('Fixed Pay ₹', 'ಸ್ಥಿರ ವೇತನ ₹')}</span>
                          <input
                            type="number"
                            value={row.fixedSalary}
                            onChange={(e) => {
                              const val = Math.max(0, Number(e.target.value) || 0);
                              setSalaryMonths((prev) =>
                                prev.map((m) =>
                                  m.monthKey === row.monthKey ? { ...m, fixedSalary: val } : m
                                )
                              );
                            }}
                            className="w-28 sm:w-24 h-9 sm:h-7 px-2 text-xs font-mono bg-white border border-slate-300 rounded"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => handleMarkAllPresent(row.monthKey)}
                          className="h-9 sm:h-7 px-2.5 text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100"
                        >
                          {bi('Mark All Present (ಹಾ)', 'ಎಲ್ಲಾ ಹಾಜರಿ (ಹಾ)')}
                        </button>
                        {salaryMonths.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveSalaryMonth(row.monthKey)}
                            className="h-9 sm:h-7 px-2 text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded hover:bg-rose-100"
                          >
                            {bi('Remove', 'ತೆಗೆಯಿರಿ')}
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="p-3 overflow-x-auto">
                      <div className="grid grid-cols-7 sm:grid-cols-11 lg:grid-cols-16 gap-1 min-w-[300px]">
                        {days.map((d) => {
                          const key = String(d).padStart(2, '0');
                          const code = row.daysMap[key] || 'P';
                          const meta = ATTENDANCE_CODES.find((x) => x.code === code) || ATTENDANCE_CODES[0];
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() => handleToggleDay(row.monthKey, key)}
                              className={`min-h-[44px] sm:min-h-[40px] p-1 rounded border flex flex-col items-center justify-center text-center transition-colors ${meta.badgeClass}`}
                              title={`${key}: ${meta.labelEn}`}
                            >
                              <div className="text-[11px] font-mono opacity-75">{key}</div>
                              <div className="text-[11px] font-bold leading-tight whitespace-nowrap">
                                {isKn ? meta.shortKn : meta.code === 'ML' ? 'ML' : meta.shortKn}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                      <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="text-slate-600 flex flex-wrap gap-3">
                          <span>ಹಾ: <strong>{row.presentCount}</strong></span>
                          <span className="text-rose-700">ಗೈ.ಹಾ.: <strong>{row.absentCount}</strong></span>
                          <span>ಸಾ.ರ.: <strong>{row.clCount}</strong></span>
                          <span>ಅನು: <strong>{row.permCount}</strong></span>
                          <span className="text-purple-700">ML: <strong>{row.mlCount}</strong></span>
                          <span className="text-teal-800 font-semibold">
                            Paid Days: {row.paidDays}/{row.daysInMonth}
                          </span>
                        </div>
                        <div className="font-mono text-xs flex flex-wrap gap-3">
                          <span>Gross: <strong>₹{formatRsOffice(row.grossAmount)}</strong></span>
                          <span className="text-indigo-700">PT: <strong>₹{formatRsOffice(row.ptAmount)}</strong></span>
                          <span className="text-teal-800 font-bold">Net: ₹{formatRsOffice(row.netAmount)}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* --- NON-SALARY BILLS (KEB / RENT / STATIONERY / TDS) --- */
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <h2 className="text-sm font-bold text-slate-900">
                {bi('2. Bill / Invoice Details (No TDS Deducted)', '2. ಬಿಲ್ / ಇನ್‌ವಾಯ್ಸ್ ವಿವರಗಳು')}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {bi('Billing Month', 'ತಿಂಗಳು')}
                  </label>
                  <MonthYearPicker
                    value={singleMonthKey}
                    onChange={setSingleMonthKey}
                    isKn={isKn}
                    ariaLabel="Billing month and year"
                  />
                </div>
                {category === 'keb' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      RR No.
                    </label>
                    <input
                      type="text"
                      value={rrNumber}
                      onChange={(e) => setRrNumber(e.target.value)}
                      placeholder="HHCL901"
                      className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                )}
                {category === 'tds' && (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {bi('Quarter & Form Ref (e.g. 2026-27 - Q2 (138Q1))', 'ತ್ರೈಮಾಸಿಕ / ಫಾರ್ಮ್ ವಿವರ')}
                    </label>
                    <NudiInput
                      value={quarterFormRef}
                      onValueChange={setQuarterFormRef}
                      placeholder="2026-27 - Q2 (138Q1)"
                      className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {category === 'tds'
                      ? bi('Agency Bill No. (Optional)', 'ಬಿಲ್ ಸಂ. (ಐಚ್ಛಿಕ)')
                      : bi('Bill / Invoice No.', 'ಬಿಲ್ / ಇನ್‌ವಾಯ್ಸ್ ಸಂ.')}
                  </label>
                  <input
                    type="text"
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    placeholder={category === 'stationery' ? 'JBW/0925/2026-27' : 'Bill No.'}
                    className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {bi('Bill / Invoice Date', 'ಬಿಲ್ ದಿನಾಂಕ')}
                  </label>
                  <input
                    type="text"
                    value={invoiceDate}
                    onChange={(e) => setInvoiceDate(e.target.value)}
                    onBlur={() => setInvoiceDate(formatCompactDateToDash(invoiceDate))}
                    placeholder="dd-mm-yyyy"
                    className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {bi('Bill Amount (Rs.)', 'ಬಿಲ್ ಮೊತ್ತ (ರೂ.)')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={billAmountStr}
                    onChange={(e) => setBillAmountStr(e.target.value)}
                    placeholder="0.00"
                    className="w-full h-9 px-2.5 text-sm font-mono font-semibold bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                {category === 'stationery' && (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {bi('Item / Remarks (Optional)', 'ವಿವರ / ಟಿಪ್ಪಣಿ (ಐಚ್ಛಿಕ)')}
                    </label>
                    <NudiInput
                      value={invoiceRemarks}
                      onValueChange={setInvoiceRemarks}
                      placeholder="Stationery & office supplies"
                      className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                )}
              </div>

              {/* Invoice Verification Certification */}
              <label
                className={`mt-2 flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer text-xs ${
                  invoiceCertified
                    ? 'bg-emerald-50/60 border-emerald-200 text-emerald-900'
                    : 'bg-amber-50 border-amber-400 text-amber-900'
                }`}
              >
                <input
                  type="checkbox"
                  checked={invoiceCertified}
                  onChange={(e) => setInvoiceCertified(e.target.checked)}
                  className="mt-0.5 accent-teal-700"
                />
                <span>
                  <strong>
                    {bi('Invoice Verification Certification:', 'ಇನ್‌ವಾಯ್ಸ್ ದೃಢೀಕರಣ:')}
                  </strong>{' '}
                  {bi(
                    'Certified that the bill/goods/services are received, verified, rates are correct, and this amount has not been claimed earlier.',
                    'ಈ ಬಿಲ್ಲಿನ ಸಾಮಗ್ರಿ/ಸೇವೆಗಳನ್ನು ಪರಿಶೀಲಿಸಿ ಸರಿ ಇದೆ ಹಾಗೂ ಹಿಂದಿನ ಯಾವ ಬಿಲ್ಲಿನಲ್ಲೂ ಡ್ರಾ ಮಾಡಿರುವುದಿಲ್ಲ ಎಂದು ದೃಢೀಕರಿಸಲಾಗಿದೆ.'
                  )}
                </span>
              </label>
            </div>
          )}

          {/* Live Totals + Auto Amount-in-Words + Action Bar */}
          <div className="bg-teal-50/70 border border-teal-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-5 font-mono text-sm">
                <div>
                  <span className="text-xs font-sans text-slate-600 block">{bi('Gross Amount', 'ಒಟ್ಟು (Gross)')}</span>
                  <strong className="text-slate-900">₹{formatRsOffice(liveTotals.gross)}</strong>
                </div>
                {category === 'doctor_salary' && (
                  <div>
                    <span className="text-xs font-sans text-slate-600 block">{bi('PT Deducted', 'ವೃತ್ತಿ ತೆರಿಗೆ (PT)')}</span>
                    <strong className="text-indigo-700">₹{formatRsOffice(liveTotals.pt)}</strong>
                  </div>
                )}
                <div>
                  <span className="text-xs font-sans text-slate-600 block">{bi('Net Payable', 'ನಿವ್ವಳ ಪಾವತಿ (Net)')}</span>
                  <strong className="text-teal-800 text-base">₹{formatRsOffice(liveTotals.net)}</strong>
                </div>
              </div>
              <div className="text-xs text-slate-700 max-w-md">
                <p><strong>EN:</strong> {amountToWordsEn(liveTotals.net)}</p>
                <p><strong>KN:</strong> {amountToWordsKn(liveTotals.net)}</p>
              </div>
            </div>

            {canEdit && (
              <div className="pt-2.5 border-t border-teal-200 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveBill(false)}
                  className="h-9 px-4 text-xs font-semibold text-teal-900 bg-white border border-teal-300 rounded-lg hover:bg-teal-50 inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? 'Saving...' : editingBillId ? bi('Update Bill', 'ನವೀಕರಿಸಿ') : bi('Save Bill', 'ಬಿಲ್ ಉಳಿಸಿ')}</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveBill(true)}
                  className="h-9 px-4 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <Printer className="w-4 h-4" />
                  <span>
                    {printCopyMode === 'two_copies'
                      ? bi('Save & Print (2 Copies: Payment + Office)', 'ಉಳಿಸಿ & ಮುದ್ರಿಸಿ (2 ಪ್ರತಿ: ಪಾವತಿ + ಕಚೇರಿ)')
                      : printCopyMode === 'copy_payment'
                        ? bi('Save & Print (Payment Copy)', 'ಉಳಿಸಿ & ಮುದ್ರಿಸಿ (ಪಾವತಿ ಪ್ರತಿ)')
                        : printCopyMode === 'copy_office'
                          ? bi('Save & Print (Office Copy)', 'ಉಳಿಸಿ & ಮುದ್ರಿಸಿ (ಕಚೇರಿ ಪ್ರತಿ)')
                          : bi(
                              'Save & Print (3 Full Sets + 2 Extra Memos)',
                              'ಉಳಿಸಿ & ಮುದ್ರಿಸಿ (3 ಸೆಟ್ + 2 ಹೆಚ್ಚುವರಿ ಜ್ಞಾಪನ)'
                            )}
                  </span>
                </button>
                {draftPreview && (
                  <button
                    type="button"
                    onClick={() => setPreviewBill(draftPreview)}
                    className="h-9 px-3.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5"
                  >
                    <Eye className="w-4 h-4" />
                    <span>{bi('Preview Documents', 'ಪೂರ್ವವೀಕ್ಷಣೆ')}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* --- TAB 2: SAVED BILLS & UTR TRACKING --- */}
      {mainTab === 'saved' && (
        <div className="space-y-3">
          <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedArchiveFy}
                onChange={(e) => setSelectedArchiveFy(e.target.value)}
                className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="">{bi('Recent 2 FYs', 'ಕಳೆದ 2 ವರ್ಷ')}</option>
                {fyOptions.map((fy) => (
                  <option key={fy} value={fy}>
                    FY {fy}
                  </option>
                ))}
              </select>
              <select
                value={savedCatFilter}
                onChange={(e) => setSavedCatFilter(e.target.value as 'all' | OfficeBillCategory)}
                className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="all">{bi('All 5 Categories', 'ಎಲ್ಲಾ 5 ವರ್ಗಗಳು')}</option>
                {OFFICE_BILL_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {isKn ? c.labelKn : c.labelEn}
                  </option>
                ))}
              </select>
              <select
                value={savedStatusFilter}
                onChange={(e) => setSavedStatusFilter(e.target.value as 'all' | OfficeBillStatus)}
                className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="all">{bi('All Status', 'ಎಲ್ಲಾ ಸ್ಥಿತಿ')}</option>
                <option value="draft">{bi('Draft', 'ಕರಡು')}</option>
                <option value="sent">{bi('Sent (Pending UTR)', 'ಕಳುಹಿಸಿದೆ (UTR ಬಾಕಿ)')}</option>
                <option value="paid">{bi('Paid', 'ಪಾವತಿ')}</option>
              </select>
              <select
                value={savedMonthFilter}
                onChange={(e) => setSavedMonthFilter(e.target.value)}
                className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="">{bi('All Months', 'ಎಲ್ಲಾ ತಿಂಗಳುಗಳು')}</option>
                {savedMonthOptions.map((mk) => (
                  <option key={mk} value={mk}>
                    {isKn ? getMonthLabelKn(mk) : getMonthLabelEn(mk)}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => {
                resetForm();
                setMainTab('entry');
              }}
              className="h-9 px-3 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-1"
            >
              <Plus className="w-4 h-4" />
              <span>{bi('New Office Bill', 'ಹೊಸ ಬಿಲ್')}</span>
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="px-3 py-2.5 text-left font-semibold">{bi('Memo No.', 'ಜ್ಞಾಪನ ಸಂ.')}</th>
                    <th className="px-3 py-2.5 text-left font-semibold">{bi('Category', 'ವರ್ಗ')}</th>
                    <th className="px-3 py-2.5 text-left font-semibold">{bi('Payee & Period', 'ಪಾವತಿದಾರರು & ಅವಧಿ')}</th>
                    <th className="px-3 py-2.5 text-right font-semibold">{bi('Gross / PT / Net', 'ಒಟ್ಟು / PT / ನಿವ್ವಳ')}</th>
                    <th className="px-3 py-2.5 text-center font-semibold">{bi('Status / UTR', 'ಸ್ಥಿತಿ / UTR')}</th>
                    <th className="px-3 py-2.5 text-right font-semibold">{bi('Actions', 'ಕ್ರಿಯೆಗಳು')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredSavedBills.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        {bi('No saved office bills yet. Create your first bill in New Bill Entry.', 'ಯಾವುದೇ ಕಚೇರಿ ಬಿಲ್ ಉಳಿಸಲಾಗಿಲ್ಲ.')}
                      </td>
                    </tr>
                  ) : (
                    filteredSavedBills.map((b) => {
                      const cat = getCategoryMeta(b.category);
                      return (
                        <tr key={b.id} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                            <div>{b.memoNumber}</div>
                            <div className="text-[11px] font-normal text-slate-500">{b.billDate}</div>
                          </td>
                          <td className="px-3 py-2.5 font-medium text-slate-800 whitespace-nowrap">
                            {isKn ? cat.shortKn : cat.shortEn}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-semibold text-slate-900">
                              {isKn ? b.payeeNameKn || b.payeeNameEn : b.payeeNameEn}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {isKn ? b.periodLabelKn || b.periodLabelEn : b.periodLabelEn || b.quarterFormRef}
                              {b.invoiceNumber ? ` · Bill: ${b.invoiceNumber}` : ''}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono whitespace-nowrap">
                            <div className="font-bold text-teal-800">₹{formatRsOffice(b.netAmount)}</div>
                            {b.ptDeduction > 0 && (
                              <div className="text-[11px] text-slate-500">
                                Gross ₹{formatRsOffice(b.grossAmount)} · PT ₹{formatRsOffice(b.ptDeduction)}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-center whitespace-nowrap">
                            <span
                              className={`inline-block px-2 py-0.5 text-[11px] font-semibold rounded border ${
                                b.status === 'paid'
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : b.status === 'sent'
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                            >
                              {b.status === 'paid' ? bi('Paid', 'ಪಾವತಿ') : b.status === 'sent' ? bi('Sent', 'ಕಳುಹಿಸಿದೆ') : bi('Draft', 'ಕರಡು')}
                            </span>
                            {b.bankUtrNumber && (
                              <div className="mt-0.5 text-[11px] font-mono text-slate-600">{b.bankUtrNumber}</div>
                            )}
                            {b.challanNumber && (
                              <div className="text-[11px] font-mono text-slate-500">Ch: {b.challanNumber}</div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setPrintJob({ bill: b, mode: printCopyMode })}
                                className="px-2 py-1 text-[11px] font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded inline-flex items-center gap-1"
                                title={
                                  printCopyMode === 'two_copies'
                                    ? 'Print 2 Copies (Payment + Office)'
                                    : printCopyMode === 'copy_payment'
                                      ? 'Print Copy 1/2 (Payment Copy)'
                                      : printCopyMode === 'copy_office'
                                        ? 'Print Copy 2/2 (Office Copy)'
                                        : 'Print 3 Full Sets + 2 Extra Memos'
                                }
                              >
                                <Printer className="w-3 h-3" />
                                <span>
                                  {printCopyMode === 'two_copies'
                                    ? '2'
                                    : printCopyMode === 'copy_payment'
                                      ? 'Pay'
                                      : printCopyMode === 'copy_office'
                                        ? 'Off'
                                        : '3+2'}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setPreviewBill(b)}
                                className="p-1.5 text-slate-600 hover:bg-slate-100 rounded border border-slate-200"
                                title="Preview"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleOpenAuditHistory(b)}
                                className="p-1.5 text-slate-600 hover:bg-slate-100 rounded border border-slate-200"
                                title="View Audit History"
                              >
                                <History className="w-3.5 h-3.5" />
                              </button>
                              {canEdit && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setTrackingBill(b);
                                      setTrackStatus(b.status === 'draft' ? 'sent' : b.status);
                                      setTrackSentDate(b.sentDate || formatDdMmYyyy(new Date()));
                                      setTrackPayDate(b.paymentDate || '');
                                      setTrackUtr(b.bankUtrNumber || '');
                                      setTrackChallan(b.challanNumber || '');
                                    }}
                                    className="px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100 inline-flex items-center gap-1 whitespace-nowrap"
                                    title="Update Sent Date / Payment Date / Bank UTR"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                    <span>
                                      {b.status === 'paid'
                                        ? bi('UTR', 'UTR')
                                        : b.status === 'sent'
                                          ? bi('Add UTR', 'UTR')
                                          : bi('Send / UTR', 'ಕಳುಹಿಸಿ')}
                                    </span>
                                  </button>
                                  {b.status === 'paid' && !isAdmin ? (
                                    <span
                                      className="p-1.5 text-slate-400 rounded border border-slate-200 bg-slate-50 inline-flex items-center"
                                      title="Paid bills are locked — only Admin can edit amounts or memo number"
                                    >
                                      <Lock className="w-3.5 h-3.5" />
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => handleEditExistingBill(b)}
                                      className="p-1.5 text-slate-600 hover:bg-slate-100 rounded border border-slate-200"
                                      title="Edit"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleCopyForNextMonth(b)}
                                    className="p-1.5 text-teal-700 hover:bg-teal-50 rounded border border-teal-200"
                                    title="Copy for Next Month (New Draft)"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                              {(isAdmin || (b.createdByUid === actor.uid && b.status !== 'paid')) && (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteBill(b)}
                                  className="p-1.5 text-rose-600 hover:bg-rose-50 rounded border border-rose-200"
                                  title="Delete"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* --- TAB 3: PAYEE DIRECTORY --- */}
      {mainTab === 'payees' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-600">
              {bi(
                'Save bank details, fixed salary, PT rules, RR No., Govt. order ref, and lease dates once — they auto-fill every month.',
                'ಬ್ಯಾಂಕ್ ವಿವರ, ಸ್ಥಿರ ವೇತನ, PT, RR ಸಂ., ಆದೇಶ ಸಂ. ಒಮ್ಮೆ ಉಳಿಸಿ — ಪ್ರತಿ ತಿಂಗಳು ಸ್ವಯಂ ತುಂಬುತ್ತದೆ.'
              )}
            </p>
            {canEdit && (
              <button
                type="button"
                onClick={() => openNewPayeeForm('doctor_salary')}
                className="h-9 px-3 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-1"
              >
                <Plus className="w-4 h-4" />
                <span>{bi('Add Payee / Doctor', 'ಹೊಸ ಪಾವತಿದಾರರು')}</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {payees.map((p) => {
              const cat = getCategoryMeta(p.category);
              return (
                <div key={p.payeeId} className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="inline-block px-2 py-0.5 text-[11px] font-semibold bg-teal-50 text-teal-800 border border-teal-200 rounded">
                        {isKn ? cat.shortKn : cat.shortEn}
                      </span>
                      <h3 className="mt-1 text-sm font-bold text-slate-900">{p.nameEn}</h3>
                      {p.nameKn && <p className="text-xs text-slate-600">{p.nameKn}</p>}
                    </div>
                    {canEdit && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditPayeeForm(p)}
                          className="p-1.5 text-slate-600 hover:bg-slate-100 rounded border border-slate-200"
                          title="Edit payee"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await confirmAction({
                                tone: 'danger',
                                title: `Remove ${p.nameEn}?`,
                                message: 'Existing saved bills keep their snapshot safely.',
                                confirmLabel: 'Remove',
                              });
                              if (!ok) return;
                              await deleteOfficePayee(p.payeeId);
                              await loadData(true);
                            }}
                            className="p-1.5 text-rose-600 hover:bg-rose-50 rounded border border-rose-200"
                            title="Delete payee"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="text-xs text-slate-700 space-y-0.5 border-t border-slate-100 pt-2">
                    <p><strong>Bank Payee:</strong> {p.bankPayeeName}</p>
                    <p><strong>Bank:</strong> {p.bankName}</p>
                    <p className="font-mono break-words flex flex-wrap gap-x-2">
                      <span><strong>A/C:</strong> {p.accountNumber}</span>
                      <span><strong>IFSC:</strong> {p.ifscCode}</span>
                    </p>
                    {p.fixedMonthlyAmount > 0 && (
                      <p><strong>Fixed Monthly:</strong> ₹{formatRsOffice(p.fixedMonthlyAmount)}</p>
                    )}
                    {p.category === 'doctor_salary' && (
                      <p><strong>PT Rule:</strong> ₹{p.ptAmount} if Gross &gt; ₹{p.ptThreshold}</p>
                    )}
                    {p.rrNumber && <p><strong>RR No.:</strong> {p.rrNumber}</p>}
                    {p.leaseEndDate && <p><strong>Lease:</strong> {p.leaseStartDate} → {p.leaseEndDate}</p>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* --- TAB 4: REPORTS --- */}
      {mainTab === 'reports' && (
        <OfficeBillsReportsSection
          bills={bills}
          selectedFyFilter={selectedArchiveFy}
          onChangeFyFilter={setSelectedArchiveFy}
        />
      )}

      {/* --- UTR / SENT DATE TRACKING MODAL --- */}
      {trackingBill && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-5 space-y-3 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {bi('Update Payment & UTR', 'ಪಾವತಿ & UTR ನವೀಕರಣ')} — {trackingBill.memoNumber}
              </h3>
              <button
                type="button"
                aria-label="Close payment update dialog"
                onClick={() => setTrackingBill(null)}
                className="p-1 rounded hover:bg-slate-100"
              >
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div className="space-y-2.5 text-xs">
              <div>
                <label className="block font-medium text-slate-600 mb-1">Status</label>
                <select
                  value={trackStatus}
                  onChange={(e) => setTrackStatus(e.target.value as OfficeBillStatus)}
                  className="w-full h-9 px-2.5 border border-slate-300 rounded-lg"
                >
                  <option value="draft">Draft</option>
                  <option value="sent">Sent to MS, ESI Hospital, Mysuru</option>
                  <option value="paid">Paid (UTR Recorded)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Sent Date (dd-mm-yyyy)</label>
                <input
                  type="text"
                  value={trackSentDate}
                  onChange={(e) => setTrackSentDate(e.target.value)}
                  onBlur={() => setTrackSentDate(formatCompactDateToDash(trackSentDate))}
                  className="w-full h-9 px-2.5 font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Payment Date (dd-mm-yyyy)</label>
                <input
                  type="text"
                  value={trackPayDate}
                  onChange={(e) => setTrackPayDate(e.target.value)}
                  onBlur={() => setTrackPayDate(formatCompactDateToDash(trackPayDate))}
                  className="w-full h-9 px-2.5 font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Bank UTR Number</label>
                <input
                  type="text"
                  value={trackUtr}
                  onChange={(e) => {
                    const nextUtr = e.target.value;
                    setTrackUtr(nextUtr);
                    if (nextUtr.trim().length >= 4 && trackStatus !== 'paid') {
                      setTrackStatus('paid');
                    }
                  }}
                  placeholder="Enter Bank UTR"
                  className="w-full h-9 px-2.5 font-mono border border-slate-300 rounded-lg uppercase"
                />
              </div>
              {trackingBill.category === 'tds' && (
                <div>
                  <label className="block font-medium text-slate-600 mb-1">TDS Challan Number</label>
                  <input
                    type="text"
                    value={trackChallan}
                    onChange={(e) => setTrackChallan(e.target.value)}
                    placeholder="Challan No."
                    className="w-full h-9 px-2.5 font-mono border border-slate-300 rounded-lg uppercase"
                  />
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setTrackingBill(null)}
                className="h-9 px-3 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleSaveTracking()}
                className="h-9 px-4 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                Save Update
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- PAYEE ADD/EDIT MODAL --- */}
      {showPayeeForm && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-xl p-5 space-y-3 shadow-xl my-6">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {pfIsNew ? 'Add Office Bill Payee' : 'Edit Office Bill Payee'}
              </h3>
              <button
                type="button"
                aria-label="Close payee dialog"
                onClick={() => setShowPayeeForm(false)}
                className="p-1 rounded hover:bg-slate-100"
              >
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div>
                <label className="block font-medium text-slate-600 mb-1">Category</label>
                <select
                  value={pfCategory}
                  onChange={(e) => setPfCategory(e.target.value as OfficeBillCategory)}
                  className="w-full h-9 px-2.5 border border-slate-300 rounded-lg"
                >
                  {OFFICE_BILL_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.labelEn}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Fixed Monthly Amount (₹)</label>
                <input
                  type="number"
                  value={pfFixedAmt}
                  onChange={(e) => setPfFixedAmt(e.target.value)}
                  className="w-full h-9 px-2.5 font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Name (English)</label>
                <input value={pfNameEn} onChange={(e) => setPfNameEn(e.target.value)} className="w-full h-9 px-2.5 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Name (ಕನ್ನಡ / Nudi)</label>
                <NudiInput value={pfNameKn} onValueChange={setPfNameKn} className="w-full h-9 px-2.5 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Bank Payee Name (Annexure-1)</label>
                <input value={pfBankPayee} onChange={(e) => setPfBankPayee(e.target.value)} className="w-full h-9 px-2.5 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Bank Name</label>
                <input value={pfBankName} onChange={(e) => setPfBankName(e.target.value)} className="w-full h-9 px-2.5 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Branch Name</label>
                <input value={pfBranch} onChange={(e) => setPfBranch(e.target.value)} className="w-full h-9 px-2.5 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Account Number</label>
                <input value={pfAccount} onChange={(e) => setPfAccount(e.target.value)} className="w-full h-9 px-2.5 font-mono border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">IFSC Code</label>
                <input value={pfIfsc} onChange={(e) => setPfIfsc(e.target.value.toUpperCase())} className="w-full h-9 px-2.5 font-mono border border-slate-300 rounded-lg uppercase" />
              </div>
              {pfCategory === 'keb' && (
                <div>
                  <label className="block font-medium text-slate-600 mb-1">RR No.</label>
                  <input value={pfRr} onChange={(e) => setPfRr(e.target.value)} className="w-full h-9 px-2.5 font-mono border border-slate-300 rounded-lg" />
                </div>
              )}
              {pfCategory === 'doctor_salary' && (
                <>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">PT Threshold (Above ₹)</label>
                    <input type="number" value={pfPtThreshold} onChange={(e) => setPfPtThreshold(e.target.value)} className="w-full h-9 px-2.5 font-mono border border-slate-300 rounded-lg" />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">PT Deduction (₹)</label>
                    <input type="number" value={pfPtAmount} onChange={(e) => setPfPtAmount(e.target.value)} className="w-full h-9 px-2.5 font-mono border border-slate-300 rounded-lg" />
                  </div>
                </>
              )}
              {pfCategory === 'rent' && (
                <>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Lease Start (dd-mm-yyyy)</label>
                    <input value={pfLeaseStart} onChange={(e) => setPfLeaseStart(e.target.value)} className="w-full h-9 px-2.5 font-mono border border-slate-300 rounded-lg" />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Lease End (dd-mm-yyyy)</label>
                    <input value={pfLeaseEnd} onChange={(e) => setPfLeaseEnd(e.target.value)} className="w-full h-9 px-2.5 font-mono border border-slate-300 rounded-lg" />
                  </div>
                </>
              )}
              {(pfCategory === 'doctor_salary' || pfCategory === 'rent') && (
                <>
                  <div className="sm:col-span-2">
                    <label className="block font-medium text-slate-600 mb-1">Govt. Order / Notification (Kannada)</label>
                    <NudiInput value={pfOrderKn} onValueChange={setPfOrderKn} className="w-full h-9 px-2.5 border border-slate-300 rounded-lg" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-medium text-slate-600 mb-1">Govt. Order / Notification (English)</label>
                    <input value={pfOrderEn} onChange={(e) => setPfOrderEn(e.target.value)} className="w-full h-9 px-2.5 border border-slate-300 rounded-lg" />
                  </div>
                </>
              )}
              {(pfCategory === 'stationery' || pfCategory === 'tds') && (
                <>
                  <div className="sm:col-span-2">
                    <label className="block font-medium text-slate-600 mb-1">Address / Vendor Line (Kannada)</label>
                    <NudiInput value={pfAddrKn} onValueChange={setPfAddrKn} className="w-full h-9 px-2.5 border border-slate-300 rounded-lg" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-medium text-slate-600 mb-1">Address / Vendor Line (English)</label>
                    <input value={pfAddrEn} onChange={(e) => setPfAddrEn(e.target.value)} className="w-full h-9 px-2.5 border border-slate-300 rounded-lg" />
                  </div>
                </>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowPayeeForm(false)} className="h-9 px-3 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg">
                Cancel
              </button>
              <button type="button" onClick={() => void handleSavePayeeForm()} className="h-9 px-4 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg">
                Save Payee
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- PREVIEW MODAL (with single-doc & 3+2 print buttons) --- */}
      {previewBill && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex flex-col p-3 sm:p-6">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-5xl w-full mx-auto flex flex-col max-h-full overflow-hidden shadow-2xl">
            <div className="px-3 sm:px-4 py-3 bg-slate-50 border-b border-slate-200 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 leading-snug">
                  Preview — {previewBill.memoNumber} ({getCategoryMeta(previewBill.category).shortEn})
                </h3>
                <button
                  type="button"
                  aria-label="Close preview"
                  onClick={() => setPreviewBill(null)}
                  className="h-8 w-8 shrink-0 flex items-center justify-center text-slate-600 hover:bg-slate-200 rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {previewBill.category === 'doctor_salary' && (
                  <button
                    type="button"
                    onClick={() => setPrintJob({ bill: previewBill, mode: 'single_attendance' })}
                    className="h-8 px-2.5 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
                  >
                    Print Attendance
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPrintJob({ bill: previewBill, mode: 'single_memo' })}
                  className="h-8 px-2.5 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
                >
                  Print Memo
                </button>
                <button
                  type="button"
                  onClick={() => setPrintJob({ bill: previewBill, mode: 'single_annexure' })}
                  className="h-8 px-2.5 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
                >
                  {previewBill.category === 'doctor_salary' ? 'Print Receipt+Ann' : 'Print Annexure-1'}
                </button>
                <button
                  type="button"
                  onClick={() => setPrintJob({ bill: previewBill, mode: 'copy_payment' })}
                  className="h-8 px-2.5 text-xs font-medium bg-white border border-teal-300 text-teal-900 rounded-lg hover:bg-teal-50"
                >
                  {bi('Payment Copy', 'ಪಾವತಿ ಪ್ರತಿ')}
                </button>
                <button
                  type="button"
                  onClick={() => setPrintJob({ bill: previewBill, mode: 'copy_office' })}
                  className="h-8 px-2.5 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-100"
                >
                  {bi('Office Copy', 'ಕಚೇರಿ ಪ್ರತಿ')}
                </button>
                <button
                  type="button"
                  onClick={() => setPrintJob({ bill: previewBill, mode: 'full_packet' })}
                  className="h-8 px-2.5 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-100"
                >
                  3+2 Sets
                </button>
                <button
                  type="button"
                  onClick={() => setPrintJob({ bill: previewBill, mode: 'two_copies' })}
                  className="h-8 px-3 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{bi('Print 2 Copies', '2 ಪ್ರತಿ ಮುದ್ರಿಸಿ')}</span>
                </button>
              </div>
            </div>
            <div className="p-2.5 sm:p-4 overflow-y-auto bg-slate-100 flex-1">
              <OfficeBillPrintPack
                bill={previewBill}
                lang={printLang}
                mode="single_memo"
                includeLetterhead={includeLetterhead}
                previewOnly
              />
              <div className="mt-4">
                <OfficeBillPrintPack
                  bill={previewBill}
                  lang={printLang}
                  mode="single_annexure"
                  includeLetterhead={includeLetterhead}
                  previewOnly
                />
              </div>
              {previewBill.category === 'doctor_salary' && (
                <div className="mt-4">
                  <OfficeBillPrintPack
                    bill={previewBill}
                    lang={printLang}
                    mode="single_attendance"
                    includeLetterhead={includeLetterhead}
                    previewOnly
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Append-Only Audit History Modal */}
      {auditBill && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-lg max-h-[85dvh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 inline-flex items-center gap-1.5">
                  <History className="w-4 h-4 text-teal-700" />
                  <span>{bi('Office Bill Audit History', 'ಕಚೇರಿ ಬಿಲ್ ಇತಿಹಾಸ')}</span>
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  Memo {auditBill.memoNumber} · {auditBill.payeeNameEn}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAuditBill(null)}
                className="p-1 text-slate-500 hover:text-slate-900"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto flex-1 space-y-2.5">
              {auditLoading ? (
                <p className="text-xs text-slate-500 text-center py-6">Loading history...</p>
              ) : auditError ? (
                <div className="px-3 py-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
                  {auditError}
                </div>
              ) : auditLogs.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6">
                  {bi(
                    'No history entries recorded yet for this bill.',
                    'ಈ ಬಿಲ್‌ಗೆ ಇನ್ನೂ ಯಾವುದೇ ಇತಿಹಾಸ ದಾಖಲಾಗಿಲ್ಲ.'
                  )}
                </p>
              ) : (
                auditLogs.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-slate-900">
                        {entry.actorName || entry.actorUsername}
                        <span className="ml-1.5 font-mono text-[11px] font-normal text-slate-500">
                          ({entry.actorUsername})
                        </span>
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {entry.createdAtIso
                          ? new Date(entry.createdAtIso).toLocaleString('en-IN')
                          : ''}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700">{entry.summary}</p>
                  </div>
                ))
              )}
            </div>
            <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-500">
              <span>{bi('Append-only — entries cannot be edited or deleted', 'ತಿದ್ದುಪಡಿ ಅಥವಾ ಅಳಿಸಲು ಸಾಧ್ಯವಿಲ್ಲ')}</span>
              <button
                type="button"
                onClick={() => setAuditBill(null)}
                className="h-8 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Active Print Portal */}
      {printJob && (
        <OfficeBillPrintPack
          bill={printJob.bill}
          lang={printLang}
          mode={printJob.mode}
          includeLetterhead={includeLetterhead}
          onClose={() => setPrintJob(null)}
        />
      )}
    </div>
  );
};
