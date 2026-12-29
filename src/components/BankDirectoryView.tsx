import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  Landmark,
  Lock,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { useConfirm } from '../contexts/ConfirmContext';
import { useNudi } from '../contexts/NudiContext';
import {
  deleteIpBankAccount,
  syncBankAccountToOpenClaims,
  upsertIpBankAccount,
} from '../services/claimsService';
import {
  formatIsoTimestampDdMmYyyy,
  IpBankAccount,
  normalizeIpKey,
  ReimbursementClaim,
  StaffPublic,
  VALIDATION_LIMITS,
} from '../types/claims';
import {
  isValidIfsc,
  isValidMicr9,
  isValidMobile10,
  sanitizeEnglishBankText,
} from '../utils/ledgerStore';
import {
  OrientationOption,
  PaperSizeOption,
} from '../services/reportExportService';
import {
  buildPrintPageStyle,
  clearDynamicPrintPageStyle,
  DUPLEX_EDGE_OPTIONS,
  DuplexEdgeOption,
  PAPER_SIZE_OPTIONS,
  setTempPrintTitle,
} from '../utils/printLayout';
import { BankDetailsModal } from './BankDetailsModal';
import { BankSelectorFields } from './BankSelectorFields';
import { OfficeLetterhead } from './OfficeLetterhead';

interface BankDirectoryViewProps {
  bankAccounts: IpBankAccount[];
  claims?: ReimbursementClaim[];
  loading: boolean;
  actor: StaffPublic;
  onRefresh: () => void;
}

interface BankDraft {
  accountHolderName: string;
  accountNumber: string;
  bankName: string;
  branchName: string;
  micrCode: string;
  ifscCode: string;
}

type FilterKey =
  | 'all'
  | 'missing_holder'
  | 'incomplete'
  | 'duplicate_ac'
  | 'bill_mismatch';

type SortKey = 'newest' | 'name_asc' | 'ip_asc' | 'most_bills';

function toDraft(account: IpBankAccount): BankDraft {
  return {
    accountHolderName: account.accountHolderName || '',
    accountNumber: account.accountNumber || '',
    bankName: account.bankName || '',
    branchName: account.branchName || '',
    micrCode: account.micrCode || '',
    ifscCode: account.ifscCode || '',
  };
}

function isDraftDirty(account: IpBankAccount, draft?: BankDraft): boolean {
  if (!draft) return false;
  return (
    draft.accountHolderName !== (account.accountHolderName || '') ||
    draft.accountNumber !== (account.accountNumber || '') ||
    draft.bankName !== (account.bankName || '') ||
    draft.branchName !== (account.branchName || '') ||
    draft.micrCode !== (account.micrCode || '') ||
    draft.ifscCode !== (account.ifscCode || '')
  );
}

function timestampToMs(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'object' && ts !== null) {
    const obj = ts as { toMillis?: () => number; seconds?: number };
    if (typeof obj.toMillis === 'function') {
      try {
        const ms = obj.toMillis();
        return Number.isFinite(ms) ? ms : 0;
      } catch {
        // Fall through to seconds check
      }
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds)) {
      return obj.seconds * 1000;
    }
  }
  if (typeof ts === 'number' && Number.isFinite(ts)) return ts;
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

function formatUpdatedDate(ts: unknown): string {
  const ms = timestampToMs(ts);
  if (!ms) return '—';
  return formatIsoTimestampDdMmYyyy(new Date(ms).toISOString());
}

function escapeCsvCell(val: unknown): string {
  let str = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(str)) str = `'${str}`;
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function isIncompleteBank(b: IpBankAccount): boolean {
  if (!isValidMobile10(b.mobileNumber)) return true;
  if (!isValidIfsc(b.ifscCode)) return true;
  if (b.micrCode && !isValidMicr9(b.micrCode)) return true;
  if (!(b.micrCode || '').trim()) return true;
  if (!(b.accountHolderName || '').trim()) return true;
  return false;
}

export const BankDirectoryView: React.FC<BankDirectoryViewProps> = ({
  bankAccounts,
  claims = [],
  loading,
  actor,
  onRefresh,
}) => {
  const confirmAction = useConfirm();
  const { bi } = useNudi();
  const [search, setSearch] = useState('');
  const [filterKey, setFilterKey] = useState<FilterKey>('all');
  const [bankFilter, setBankFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortKey>('newest');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [editingAccount, setEditingAccount] = useState<IpBankAccount | null>(
    null
  );
  const [expandedMobileKey, setExpandedMobileKey] = useState<string | null>(
    null
  );
  const [showAddForm, setShowAddForm] = useState(false);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [printPaperSize, setPrintPaperSize] = useState<PaperSizeOption>('a4');
  const [printOrientation, setPrintOrientation] =
    useState<OrientationOption>('landscape');
  const [printDuplexEdge, setPrintDuplexEdge] =
    useState<DuplexEdgeOption>('none');

  useEffect(() => {
    const cleanup = () => {
      document.body.classList.remove('printing-a4-bank-directory');
      clearDynamicPrintPageStyle();
    };
    window.addEventListener('afterprint', cleanup);
    return () => {
      window.removeEventListener('afterprint', cleanup);
      cleanup();
    };
  }, []);

  // Vertical inline edits per IP row
  const [rowDrafts, setRowDrafts] = useState<Record<string, BankDraft>>({});
  const [savingIpKey, setSavingIpKey] = useState<string | null>(null);
  const [savedIpKey, setSavedIpKey] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [rowLangWarnings, setRowLangWarnings] = useState<
    Record<string, string>
  >({});
  const [syncingOpenIpKey, setSyncingOpenIpKey] = useState<string | null>(null);

  // Quick add/update form state
  const [insuredNumber, setInsuredNumber] = useState('');
  const [ipLocked, setIpLocked] = useState(false);
  const [insuredName, setInsuredName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [accountHolderName, setAccountHolderName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [bankName, setBankName] = useState('');
  const [branchName, setBranchName] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [micrCode, setMicrCode] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteIpKey, setConfirmDeleteIpKey] = useState<string | null>(
    null
  );
  const [deletingIpKey, setDeletingIpKey] = useState<string | null>(null);
  const [syncingMissing, setSyncingMissing] = useState(false);
  const [showBulkPreview, setShowBulkPreview] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const handleCopyText = (key: string, value: string) => {
    const clean = (value || '').trim();
    if (!clean) return;
    navigator.clipboard?.writeText(clean).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1500);
  };

  // Duplicate account numbers across distinct IPs
  const duplicateAccountCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const b of bankAccounts) {
      const norm = (b.accountNumber || '').replace(/\s+/g, '').trim();
      if (norm.length < VALIDATION_LIMITS.ACCOUNT_MIN) continue;
      counts.set(norm, (counts.get(norm) || 0) + 1);
    }
    return counts;
  }, [bankAccounts]);

  const isDuplicateAccount = (accNo: string) => {
    const norm = (accNo || '').replace(/\s+/g, '').trim();
    return (duplicateAccountCounts.get(norm) || 0) > 1;
  };

  const addFormDuplicateOwner = useMemo(() => {
    const norm = accountNumber.replace(/\s+/g, '').trim();
    if (norm.length < VALIDATION_LIMITS.ACCOUNT_MIN) return null;
    const myKey = insuredNumber.trim()
      ? normalizeIpKey(insuredNumber.trim())
      : '';
    return (
      bankAccounts.find(
        (b) =>
          b.ipKey !== myKey &&
          (b.accountNumber || '').replace(/\s+/g, '').trim() === norm
      ) || null
    );
  }, [accountNumber, bankAccounts, insuredNumber]);

  // Linked claims stats and mismatch detection per IP
  const claimStatsByIp = useMemo(() => {
    const map = new Map<
      string,
      {
        total: number;
        open: number;
        settled: number;
        latestClaim: ReimbursementClaim;
      }
    >();
    for (const c of claims) {
      const ipKey =
        c.ipKey ||
        (c.insuredNumber ? normalizeIpKey(c.insuredNumber.trim()) : '');
      if (!ipKey) continue;
      const existing = map.get(ipKey);
      const isOpen = c.status !== 'settled' && c.status !== 'rejected';
      const isSettled = c.status === 'settled';
      if (!existing) {
        map.set(ipKey, {
          total: 1,
          open: isOpen ? 1 : 0,
          settled: isSettled ? 1 : 0,
          latestClaim: c,
        });
      } else {
        existing.total += 1;
        if (isOpen) existing.open += 1;
        if (isSettled) existing.settled += 1;
        const currIso = c.receivedDateIso || '';
        const prevIso = existing.latestClaim.receivedDateIso || '';
        if (
          currIso > prevIso ||
          (currIso === prevIso &&
            (c.serialSeq || 0) > (existing.latestClaim.serialSeq || 0))
        ) {
          existing.latestClaim = c;
        }
      }
    }
    return map;
  }, [claims]);

  const hasBillMismatch = (b: IpBankAccount): boolean => {
    const stats = claimStatsByIp.get(b.ipKey);
    if (!stats) return false;
    const c = stats.latestClaim;
    return (
      (b.accountNumber || '').trim() !== (c.accountNumber || '').trim() ||
      (b.ifscCode || '').trim().toUpperCase() !==
        (c.ifscCode || '').trim().toUpperCase() ||
      (b.accountHolderName || '').trim().toUpperCase() !==
        (c.accountHolderName || '').trim().toUpperCase()
    );
  };

  const uniqueBanks = useMemo(() => {
    const set = new Set<string>();
    for (const b of bankAccounts) {
      const n = (b.bankName || '').trim().toUpperCase();
      if (n) set.add(n);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [bankAccounts]);

  const filterCounts = useMemo(() => {
    let missingHolder = 0;
    let incomplete = 0;
    let dup = 0;
    let mismatch = 0;
    for (const b of bankAccounts) {
      if (!(b.accountHolderName || '').trim()) missingHolder += 1;
      if (isIncompleteBank(b)) incomplete += 1;
      if (isDuplicateAccount(b.accountNumber)) dup += 1;
      if (hasBillMismatch(b)) mismatch += 1;
    }
    return {
      all: bankAccounts.length,
      missingHolder,
      incomplete,
      dup,
      mismatch,
    };
  }, [bankAccounts, duplicateAccountCounts, claimStatsByIp]);

  const dirtyCount = useMemo(
    () =>
      bankAccounts.reduce(
        (acc, b) => acc + (isDraftDirty(b, rowDrafts[b.ipKey]) ? 1 : 0),
        0
      ),
    [bankAccounts, rowDrafts]
  );

  const missingClaimBanks = useMemo(() => {
    const existingKeys = new Set(bankAccounts.map((b) => b.ipKey));
    const missingMap = new Map<
      string,
      {
        ipKey: string;
        insuredNumber: string;
        insuredName: string;
        mobileNumber: string;
        accountHolderName: string;
        accountNumber: string;
        bankName: string;
        branchName: string;
        ifscCode: string;
        micrCode: string;
      }
    >();

    for (const c of claims) {
      const cleanIp = (c.insuredNumber || '').trim();
      const ipKey = c.ipKey || (cleanIp ? normalizeIpKey(cleanIp) : '');
      if (!ipKey || existingKeys.has(ipKey) || missingMap.has(ipKey)) continue;

      const cleanName = (c.insuredFullName || '').trim();
      const cleanHolder = (c.accountHolderName || '')
        .replace(/[^A-Za-z0-9 .,&'()/-]/g, '')
        .trim()
        .toUpperCase();
      const cleanAccount = (c.accountNumber || '').trim();
      const cleanBankName = (c.bankName || '')
        .replace(/[^A-Za-z0-9 .,&'()/-]/g, '')
        .trim()
        .toUpperCase();
      const cleanBranchName = (c.branchName || '')
        .replace(/[^A-Za-z0-9 .,&'()/-]/g, '')
        .trim()
        .toUpperCase();
      const cleanIfsc = (c.ifscCode || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '');
      const cleanMicr = (c.micrCode || '').trim().replace(/\D/g, '');

      if (
        cleanIp.length >= VALIDATION_LIMITS.INSURED_NUMBER_MIN &&
        cleanName.length >= VALIDATION_LIMITS.INSURED_NAME_MIN &&
        cleanAccount.length >= VALIDATION_LIMITS.ACCOUNT_MIN &&
        cleanBankName.length >= VALIDATION_LIMITS.BANK_NAME_MIN &&
        cleanBranchName.length >= VALIDATION_LIMITS.BRANCH_NAME_MIN &&
        cleanIfsc.length >= VALIDATION_LIMITS.IFSC_MIN
      ) {
        missingMap.set(ipKey, {
          ipKey,
          insuredNumber: cleanIp,
          insuredName: cleanName,
          mobileNumber: (c.mobileNumber || '').trim(),
          accountHolderName: cleanHolder,
          accountNumber: cleanAccount,
          bankName: cleanBankName,
          branchName: cleanBranchName,
          ifscCode: cleanIfsc,
          micrCode: cleanMicr,
        });
      }
    }

    return Array.from(missingMap.values());
  }, [bankAccounts, claims]);

  const handleSyncMissingBanks = async () => {
    if (missingClaimBanks.length === 0) return;
    setError(null);
    setSyncNotice(null);
    setSyncingMissing(true);
    let synced = 0;
    let failed = 0;
    try {
      for (const item of missingClaimBanks) {
        try {
          await upsertIpBankAccount(
            {
              insuredNumber: item.insuredNumber,
              insuredName: item.insuredName,
              mobileNumber: item.mobileNumber,
              accountHolderName: item.accountHolderName,
              accountNumber: item.accountNumber,
              bankName: item.bankName,
              branchName: item.branchName,
              ifscCode: item.ifscCode,
              micrCode: item.micrCode,
            },
            actor
          );
          synced += 1;
        } catch {
          failed += 1;
        }
      }
      setShowBulkPreview(false);
      if (synced > 0) {
        setSyncNotice(
          `Synced ${synced} IP bank record${synced === 1 ? '' : 's'} from saved bills.${
            failed > 0 ? ` ${failed} could not be synced.` : ''
          }`
        );
        onRefresh();
      } else if (failed > 0) {
        setError(
          `Unable to sync ${failed} bank record${failed === 1 ? '' : 's'} from saved bills.`
        );
      }
    } finally {
      setSyncingMissing(false);
    }
  };

  const handleSyncRowToOpenBills = async (b: IpBankAccount) => {
    const stats = claimStatsByIp.get(b.ipKey);
    if (!stats || stats.open === 0) return;
    const ok = await confirmAction({
      tone: 'forward',
      title: 'Sync Bank Details to Open Bills?',
      message: `Update bank details on ${stats.open} open bill${stats.open === 1 ? '' : 's'} for IP ${b.insuredNumber} (${b.insuredName}) to match this directory record? Settled/rejected bills remain locked.`,
      details: [
        { label: 'Bank Account Name', value: b.accountHolderName || '—' },
        { label: 'Account No.', value: b.accountNumber },
        { label: 'IFSC', value: b.ifscCode },
      ],
      confirmLabel: 'Sync Open Bills',
    });
    if (!ok) return;
    setSyncingOpenIpKey(b.ipKey);
    setError(null);
    setSyncNotice(null);
    try {
      const res = await syncBankAccountToOpenClaims({
        bank: b,
        claims,
        actor,
      });
      setSyncNotice(
        `Synced IP ${b.insuredNumber} bank details to ${res.synced} open bill${res.synced === 1 ? '' : 's'}.${
          res.skipped > 0
            ? ` ${res.skipped} bill${res.skipped === 1 ? '' : 's'} could not be updated due to role permissions.`
            : ''
        }`
      );
      onRefresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to sync bank details to open bills.'
      );
    } finally {
      setSyncingOpenIpKey(null);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = bankAccounts.filter((b) => {
      if (filterKey === 'missing_holder' && (b.accountHolderName || '').trim())
        return false;
      if (filterKey === 'incomplete' && !isIncompleteBank(b)) return false;
      if (filterKey === 'duplicate_ac' && !isDuplicateAccount(b.accountNumber))
        return false;
      if (filterKey === 'bill_mismatch' && !hasBillMismatch(b)) return false;
      if (
        bankFilter !== 'all' &&
        (b.bankName || '').trim().toUpperCase() !== bankFilter
      ) {
        return false;
      }
      if (!q) return true;
      return [
        b.insuredNumber,
        b.insuredName,
        b.accountHolderName || '',
        b.mobileNumber,
        b.accountNumber,
        b.bankName,
        b.branchName,
        b.micrCode || '',
        b.ifscCode,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === 'name_asc') {
        return (a.insuredName || '').localeCompare(b.insuredName || '');
      }
      if (sortBy === 'ip_asc') {
        return (a.insuredNumber || '').localeCompare(b.insuredNumber || '');
      }
      if (sortBy === 'most_bills') {
        const ac = claimStatsByIp.get(a.ipKey)?.total || 0;
        const bc = claimStatsByIp.get(b.ipKey)?.total || 0;
        return bc - ac || (a.insuredName || '').localeCompare(b.insuredName || '');
      }
      return timestampToMs(b.updatedAt) - timestampToMs(a.updatedAt);
    });
    return sorted;
  }, [
    bankAccounts,
    search,
    filterKey,
    bankFilter,
    sortBy,
    duplicateAccountCounts,
    claimStatsByIp,
  ]);

  const updateRowDraft = (
    account: IpBankAccount,
    patch: Partial<BankDraft>
  ) => {
    setRowErrors((prev) => {
      if (!prev[account.ipKey]) return prev;
      const next = { ...prev };
      delete next[account.ipKey];
      return next;
    });
    setSavedIpKey((curr) => (curr === account.ipKey ? null : curr));
    setRowDrafts((prev) => {
      const base = prev[account.ipKey] ?? toDraft(account);
      return {
        ...prev,
        [account.ipKey]: { ...base, ...patch },
      };
    });
  };

  const handleRowEnglishChange = (
    account: IpBankAccount,
    field: 'accountHolderName' | 'bankName' | 'branchName',
    raw: string,
    maxLen: number
  ) => {
    const { value, strippedNonEnglish } = sanitizeEnglishBankText(raw, maxLen);
    setRowLangWarnings((prev) => {
      if (!strippedNonEnglish) {
        if (!prev[account.ipKey]) return prev;
        const next = { ...prev };
        delete next[account.ipKey];
        return next;
      }
      return {
        ...prev,
        [account.ipKey]:
          'English letters only — Kannada characters are not supported.',
      };
    });
    updateRowDraft(account, { [field]: value });
  };

  const handleRowMicrChange = (account: IpBankAccount, raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, VALIDATION_LIMITS.MICR_MAX);
    updateRowDraft(account, { micrCode: digits });
  };

  const handleRowIfscChange = (account: IpBankAccount, raw: string) => {
    const upper = raw
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, VALIDATION_LIMITS.IFSC_MAX);
    updateRowDraft(account, { ifscCode: upper });
  };

  const resetRowDraft = (ipKey: string) => {
    setRowDrafts((prev) => {
      const next = { ...prev };
      delete next[ipKey];
      return next;
    });
    setRowErrors((prev) => {
      const next = { ...prev };
      delete next[ipKey];
      return next;
    });
    setRowLangWarnings((prev) => {
      const next = { ...prev };
      delete next[ipKey];
      return next;
    });
  };

  const handleSaveRowDraft = async (account: IpBankAccount) => {
    const draft = rowDrafts[account.ipKey];
    if (!draft) return;
    const cleanHolder = draft.accountHolderName
      .replace(/[^A-Za-z0-9 .,&'()/-]/g, '')
      .trim()
      .toUpperCase();
    const cleanAcc = draft.accountNumber.trim();
    const cleanBank = draft.bankName
      .replace(/[^A-Za-z0-9 .,&'()/-]/g, '')
      .trim()
      .toUpperCase();
    const cleanBranch = draft.branchName
      .replace(/[^A-Za-z0-9 .,&'()/-]/g, '')
      .trim()
      .toUpperCase();
    const cleanIfsc = draft.ifscCode.trim().toUpperCase();
    const cleanMicr = draft.micrCode.replace(/\D/g, '').trim();

    if (cleanHolder.length < 2) {
      setRowErrors((prev) => ({
        ...prev,
        [account.ipKey]:
          'Enter Name as per Bank Account in English (min 2 chars).',
      }));
      return;
    }
    if (cleanAcc.length < VALIDATION_LIMITS.ACCOUNT_MIN) {
      setRowErrors((prev) => ({
        ...prev,
        [account.ipKey]: 'Account Number must be at least 4 characters.',
      }));
      return;
    }
    if (cleanBank.length < VALIDATION_LIMITS.BANK_NAME_MIN) {
      setRowErrors((prev) => ({
        ...prev,
        [account.ipKey]: 'Enter a valid Bank Name in English.',
      }));
      return;
    }
    if (cleanBranch.length < VALIDATION_LIMITS.BRANCH_NAME_MIN) {
      setRowErrors((prev) => ({
        ...prev,
        [account.ipKey]: 'Enter a valid Branch Name in English.',
      }));
      return;
    }
    if (cleanIfsc.length < VALIDATION_LIMITS.IFSC_MIN) {
      setRowErrors((prev) => ({
        ...prev,
        [account.ipKey]: 'IFSC Code must be at least 4 characters.',
      }));
      return;
    }

    const dupOwner = bankAccounts.find(
      (b) =>
        b.ipKey !== account.ipKey &&
        (b.accountNumber || '').replace(/\s+/g, '').trim() ===
          cleanAcc.replace(/\s+/g, '')
    );

    const ok = await confirmAction({
      tone: 'save',
      title: dupOwner
        ? 'Duplicate Account Number — Save Anyway?'
        : 'Save Bank Details?',
      message: dupOwner
        ? `Account No. ${cleanAcc} is already saved under IP ${dupOwner.insuredNumber} (${dupOwner.insuredName}). Confirm only if intentional.`
        : 'Confirm updating this Insured Person bank account record.',
      details: [
        { label: 'IP Number', value: account.insuredNumber },
        { label: 'IP Name', value: account.insuredName },
        { label: 'Bank Account Name', value: cleanHolder },
        { label: 'Account No.', value: cleanAcc },
        { label: 'IFSC', value: cleanIfsc },
      ],
      confirmLabel: dupOwner ? 'Save Anyway' : 'Save Changes',
    });
    if (!ok) return;
    setSavingIpKey(account.ipKey);
    setRowErrors((prev) => {
      const next = { ...prev };
      delete next[account.ipKey];
      return next;
    });
    try {
      await upsertIpBankAccount(
        {
          insuredNumber: account.insuredNumber,
          insuredName: account.insuredName,
          mobileNumber: account.mobileNumber,
          accountHolderName: cleanHolder,
          accountNumber: cleanAcc,
          bankName: cleanBank,
          branchName: cleanBranch,
          micrCode: cleanMicr,
          ifscCode: cleanIfsc,
        },
        actor
      );
      resetRowDraft(account.ipKey);
      setSavedIpKey(account.ipKey);
      onRefresh();
    } catch (err) {
      setRowErrors((prev) => ({
        ...prev,
        [account.ipKey]:
          err instanceof Error
            ? err.message
            : 'Unable to update bank details.',
      }));
    } finally {
      setSavingIpKey(null);
    }
  };

  const handleAddIpChange = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 10);
    setInsuredNumber(digits);
    setIpLocked(digits.length === 10);
  };

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanIp = insuredNumber.trim();
    const cleanMobile = mobileNumber.trim();
    const cleanHolder = accountHolderName
      .replace(/[^A-Za-z0-9 .,&'()/-]/g, '')
      .trim()
      .toUpperCase();
    const cleanBank = bankName
      .replace(/[^A-Za-z0-9 .,&'()/-]/g, '')
      .trim()
      .toUpperCase();
    const cleanBranch = branchName
      .replace(/[^A-Za-z0-9 .,&'()/-]/g, '')
      .trim()
      .toUpperCase();

    if (!/^\d{10}$/.test(cleanIp)) {
      setError('Please enter a mandatory 10-digit Insured Number (IP).');
      return;
    }
    if (!/^\d{10}$/.test(cleanMobile)) {
      setError('Please enter a mandatory 10-digit Mobile Number.');
      return;
    }
    if (cleanHolder.length < 2) {
      setError(
        'Please enter the Name as per Bank Account in English (Kannada not supported).'
      );
      return;
    }

    const ok = await confirmAction({
      tone: 'save',
      title: addFormDuplicateOwner
        ? 'Duplicate Account Number — Save Anyway?'
        : 'Save Bank Account Record?',
      message: addFormDuplicateOwner
        ? `Account No. ${accountNumber.trim()} is already saved under IP ${addFormDuplicateOwner.insuredNumber} (${addFormDuplicateOwner.insuredName}). Confirm only if intentional.`
        : 'Confirm saving this Insured Person bank account record to the directory.',
      details: [
        { label: 'IP Number', value: cleanIp },
        { label: 'IP Name', value: insuredName.trim().toUpperCase() || '—' },
        { label: 'Bank Account Name', value: cleanHolder },
        { label: 'Account No.', value: accountNumber.trim() || '—' },
        { label: 'IFSC', value: ifscCode.trim().toUpperCase() || '—' },
      ],
      confirmLabel: addFormDuplicateOwner ? 'Save Anyway' : 'Save Record',
    });
    if (!ok) return;
    setSaving(true);
    try {
      await upsertIpBankAccount(
        {
          insuredNumber: cleanIp,
          insuredName: insuredName.trim().toUpperCase(),
          mobileNumber: cleanMobile,
          accountHolderName: cleanHolder,
          accountNumber: accountNumber.trim(),
          bankName: cleanBank,
          branchName: cleanBranch,
          ifscCode: ifscCode.trim().toUpperCase(),
          micrCode: micrCode.replace(/\D/g, '').trim(),
        },
        actor
      );
      setInsuredNumber('');
      setIpLocked(false);
      setInsuredName('');
      setMobileNumber('');
      setAccountHolderName('');
      setAccountNumber('');
      setBankName('');
      setBranchName('');
      setIfscCode('');
      setMicrCode('');
      setShowAddForm(false);
      onRefresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save bank record.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBankRecord = async (b: IpBankAccount) => {
    setError(null);
    setDeletingIpKey(b.ipKey);
    try {
      await deleteIpBankAccount(b.ipKey);
      setConfirmDeleteIpKey(null);
      resetRowDraft(b.ipKey);
      onRefresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to delete IP bank details record.'
      );
    } finally {
      setDeletingIpKey(null);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'SL No',
      'IP Number',
      'IP Name',
      'Name as per Bank Account',
      'Mobile Number',
      'Account Number',
      'Bank Name',
      'Branch Name',
      'MICR Code',
      'IFSC Code',
      'Linked Bills',
      'Open Bills',
      'Last Updated By',
      'Last Updated Date',
    ];
    const rows = filtered.map((b, idx) => {
      const st = claimStatsByIp.get(b.ipKey);
      return [
        idx + 1,
        `'${b.insuredNumber}`,
        b.insuredName,
        b.accountHolderName || '',
        `'${b.mobileNumber || ''}`,
        `'${b.accountNumber || ''}`,
        b.bankName,
        b.branchName,
        b.micrCode ? `'${b.micrCode}` : '',
        b.ifscCode,
        st?.total || 0,
        st?.open || 0,
        b.updatedByUsername || '',
        formatUpdatedDate(b.updatedAt),
      ];
    });
    const csv = [
      headers.map(escapeCsvCell).join(','),
      ...rows.map((r) => r.map(escapeCsvCell).join(',')),
    ].join('\r\n');
    const blob = new Blob([`\uFEFF${csv}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `IP_Bank_Register_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportExcel = async () => {
    if (filtered.length === 0) return;
    const XLSX = await import('xlsx');
    const headers = [
      'SL No',
      'IP Number',
      'IP Name',
      'Name as per Bank Account',
      'Mobile Number',
      'Account Number',
      'Bank Name',
      'Branch Name',
      'MICR Code',
      'IFSC Code',
      'Linked Bills',
      'Open Bills',
      'Last Updated By',
      'Last Updated Date',
    ];
    const aoa: (string | number)[][] = [
      ['INSURED PERSON (IP) BANK DETAILS REGISTER'],
      [`Generated: ${new Date().toLocaleDateString('en-IN')} | Records: ${filtered.length}`],
      [],
      headers,
      ...filtered.map((b, idx) => {
        const st = claimStatsByIp.get(b.ipKey);
        return [
          idx + 1,
          b.insuredNumber,
          b.insuredName,
          b.accountHolderName || '',
          b.mobileNumber || '',
          b.accountNumber || '',
          b.bankName,
          b.branchName,
          b.micrCode || '',
          b.ifscCode,
          st?.total || 0,
          st?.open || 0,
          b.updatedByUsername || '',
          formatUpdatedDate(b.updatedAt),
        ];
      }),
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 6 },
      { wch: 15 },
      { wch: 24 },
      { wch: 24 },
      { wch: 14 },
      { wch: 20 },
      { wch: 22 },
      { wch: 20 },
      { wch: 12 },
      { wch: 14 },
      { wch: 11 },
      { wch: 10 },
      { wch: 16 },
      { wch: 15 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'IP Bank Register');
    XLSX.writeFile(wb, `IP_Bank_Register_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const hasActiveFilters =
    Boolean(search.trim()) ||
    filterKey !== 'all' ||
    bankFilter !== 'all' ||
    sortBy !== 'newest';

  return (
    <div className="max-w-7xl mx-auto space-y-3.5 sm:space-y-5">
      {/* Print-only official letterhead */}
      <div className="hidden print:block pb-3 border-b border-slate-300">
        <OfficeLetterhead />
        <h2 className="mt-2 text-center text-sm font-bold text-slate-900 uppercase">
          Insured Person (IP) Bank Details Register ({filtered.length} Records)
        </h2>
      </div>

      {/* Screen Header */}
      <div className="print:hidden flex flex-wrap items-center justify-between gap-2.5 sm:gap-4 pb-3 sm:pb-4 border-b border-slate-200">
        <div className="min-w-0">
          <h1 className="text-base sm:text-xl font-bold text-slate-900 leading-snug">
            {bi('INSURED PERSON (IP) BANK DETAILS', 'ವಿಮಾ ವ್ಯಕ್ತಿ (IP) ಬ್ಯಾಂಕ್ ವಿವರಗಳು')}
          </h1>
          <p className="mt-0.5 sm:mt-1 text-[11px] sm:text-xs text-slate-500">
            {bi(
              'English only (Kannada not supported). Name as per Bank Account auto-fetches into Payment Annexure.',
              'ಇಂಗ್ಲಿಷ್‌ನಲ್ಲಿ ಮಾತ್ರ ನಮೂದಿಸಿ. ಬ್ಯಾಂಕ್ ಖಾತೆಯ ಹೆಸರು ಪಾವತಿ ಅನುಬಂಧದಲ್ಲಿ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಬರುತ್ತದೆ.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={handleExportCsv}
            className="px-2.5 py-1.5 sm:px-3 sm:py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => void handleExportExcel()}
            className="px-2.5 py-1.5 sm:px-3 sm:py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => setShowPrintModal(true)}
            className="px-2.5 py-1.5 sm:px-3 sm:py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="px-3 py-1.5 sm:px-4 sm:py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add IP Bank Details</span>
          </button>
        </div>
      </div>

      {/* Add IP Bank Details Form (2-column desktop grid) */}
      {showAddForm && (
        <form
          onSubmit={handleQuickAdd}
          className="print:hidden bg-white border border-slate-200 rounded-xl p-3.5 sm:p-6 space-y-4 max-w-3xl"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Landmark className="w-4 h-4 text-teal-700" />
              <span>Register / Update Bank Account by Insured Number (IP)</span>
            </div>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              aria-label="Close form"
              className="p-1 text-slate-400 hover:text-slate-700 rounded"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-slate-700">
                  Insured Number (IP) *
                </label>
                {ipLocked && (
                  <button
                    type="button"
                    onClick={() => setIpLocked(false)}
                    className="inline-flex items-center gap-1 text-[11px] text-teal-700 hover:underline"
                  >
                    <Unlock className="w-3 h-3" />
                    <span>Unlock</span>
                  </button>
                )}
              </div>
              <div className="relative">
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  readOnly={ipLocked}
                  value={insuredNumber}
                  onChange={(e) => handleAddIpChange(e.target.value)}
                  placeholder="10-digit IP Number"
                  maxLength={10}
                  className={`w-full px-3 py-2 text-xs font-mono border rounded-lg ${
                    ipLocked
                      ? 'bg-slate-100 border-teal-600 pr-7'
                      : 'border-slate-200'
                  }`}
                />
                {ipLocked && (
                  <Lock className="w-3 h-3 text-teal-700 absolute right-2.5 top-2.5" />
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Insured Person Name (IP) *
              </label>
              <input
                type="text"
                required
                value={insuredName}
                onChange={(e) => setInsuredName(e.target.value.toUpperCase())}
                placeholder="FULL NAME"
                maxLength={VALIDATION_LIMITS.INSURED_NAME_MAX}
                className="w-full px-3 py-2 text-xs uppercase border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Mobile Number *
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                minLength={10}
                maxLength={10}
                value={mobileNumber}
                onChange={(e) =>
                  setMobileNumber(
                    e.target.value.replace(/\D/g, '').slice(0, 10)
                  )
                }
                placeholder="10-digit mobile"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <BankSelectorFields
            required
            accountHolderName={accountHolderName}
            accountNumber={accountNumber}
            bankName={bankName}
            branchName={branchName}
            ifscCode={ifscCode}
            micrCode={micrCode}
            onChange={(patch) => {
              if (patch.accountHolderName !== undefined)
                setAccountHolderName(patch.accountHolderName);
              if (patch.accountNumber !== undefined)
                setAccountNumber(patch.accountNumber);
              if (patch.bankName !== undefined)
                setBankName(patch.bankName.toUpperCase());
              if (patch.branchName !== undefined)
                setBranchName(patch.branchName.toUpperCase());
              if (patch.ifscCode !== undefined) setIfscCode(patch.ifscCode);
              if (patch.micrCode !== undefined) setMicrCode(patch.micrCode);
            }}
          />

          {addFormDuplicateOwner && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Duplicate Account Warning: This account number is already saved
                under IP{' '}
                <strong className="font-mono">
                  {addFormDuplicateOwner.insuredNumber}
                </strong>{' '}
                ({addFormDuplicateOwner.insuredName}).
              </span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-4 py-2 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Bank Record'}
            </button>
          </div>
        </form>
      )}

      {/* Missing Bank Records Sync Banner with Preview */}
      {missingClaimBanks.length > 0 && (
        <div className="print:hidden p-3.5 bg-amber-50 border border-amber-200 rounded-lg space-y-2.5 text-xs text-amber-900">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-start gap-2 min-w-0">
              <Landmark className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                Found{' '}
                <strong className="font-semibold">
                  {missingClaimBanks.length}
                </strong>{' '}
                Insured Person{missingClaimBanks.length === 1 ? '' : 's'} with
                bank details in BILL RECEIVE not yet listed in this directory.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowBulkPreview((v) => !v)}
                className="px-2.5 py-1.5 text-[11px] font-medium text-amber-900 bg-white border border-amber-300 rounded-lg hover:bg-amber-100/60 whitespace-nowrap"
              >
                {showBulkPreview ? 'Hide Preview' : 'Preview List'}
              </button>
              <button
                type="button"
                disabled={syncingMissing}
                onClick={() => {
                  if (!showBulkPreview) {
                    setShowBulkPreview(true);
                    return;
                  }
                  void handleSyncMissingBanks();
                }}
                className="px-3 py-1.5 text-[11px] font-semibold text-white bg-amber-700 rounded-lg hover:bg-amber-800 disabled:opacity-60 whitespace-nowrap"
              >
                {syncingMissing
                  ? 'Syncing...'
                  : showBulkPreview
                    ? `Confirm Sync (${missingClaimBanks.length})`
                    : 'Sync to IP Bank Details'}
              </button>
            </div>
          </div>

          {showBulkPreview && (
            <div className="bg-white border border-amber-200 rounded-lg overflow-hidden max-h-56 overflow-y-auto">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-amber-50/70 text-amber-900 border-b border-amber-200">
                  <tr>
                    <th className="py-1.5 px-3">IP Number</th>
                    <th className="py-1.5 px-2">IP Name</th>
                    <th className="py-1.5 px-2">Account No.</th>
                    <th className="py-1.5 px-2">Bank / IFSC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-amber-100">
                  {missingClaimBanks.map((m) => (
                    <tr key={m.ipKey}>
                      <td className="py-1.5 px-3 font-mono font-semibold">
                        {m.insuredNumber}
                      </td>
                      <td className="py-1.5 px-2">{m.insuredName}</td>
                      <td className="py-1.5 px-2 font-mono">
                        {m.accountNumber}
                      </td>
                      <td className="py-1.5 px-2">
                        {m.bankName} ·{' '}
                        <span className="font-mono">{m.ifscCode}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {syncNotice && (
        <div className="print:hidden p-3 bg-teal-50 border border-teal-200 rounded-lg text-xs text-teal-800 flex items-center justify-between gap-2">
          <span>{syncNotice}</span>
          <button
            type="button"
            onClick={() => setSyncNotice(null)}
            className="text-teal-700 hover:text-teal-900"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="print:hidden p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-red-600 hover:text-red-800"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Search, Filters & Sort */}
      <div className="print:hidden space-y-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px] sm:max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search IP, Name, Account Name, A/C, MICR, IFSC..."
              className="w-full pl-8 pr-8 py-2 text-xs bg-white border border-slate-200 rounded-lg"
            />
            {search && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <select
            aria-label="Filter by Bank"
            value={bankFilter}
            onChange={(e) => setBankFilter(e.target.value)}
            className="px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 max-w-[200px]"
          >
            <option value="all">All Banks ({uniqueBanks.length})</option>
            {uniqueBanks.map((bk) => (
              <option key={bk} value={bk}>
                {bk}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort records"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            className="px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
          >
            <option value="newest">Sort: Newest Updated</option>
            <option value="name_asc">Sort: Name A–Z</option>
            <option value="ip_asc">Sort: IP Number</option>
            <option value="most_bills">Sort: Most Linked Bills</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setFilterKey('all');
                setBankFilter('all');
                setSortBy('newest');
              }}
              className="px-2.5 py-2 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          )}

          <span className="ml-auto text-xs font-mono text-slate-500">
            {filtered.length} / {bankAccounts.length} records
          </span>
        </div>

        {/* One-tap Filter Chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: 'all', label: 'All', count: filterCounts.all },
              {
                key: 'missing_holder',
                label: 'Missing Account Name',
                count: filterCounts.missingHolder,
                warn: filterCounts.missingHolder > 0,
              },
              {
                key: 'incomplete',
                label: 'Incomplete / Format Issue',
                count: filterCounts.incomplete,
                warn: filterCounts.incomplete > 0,
              },
              {
                key: 'duplicate_ac',
                label: 'Duplicate A/C',
                count: filterCounts.dup,
                danger: filterCounts.dup > 0,
              },
              {
                key: 'bill_mismatch',
                label: 'Differs from Latest Bill',
                count: filterCounts.mismatch,
                warn: filterCounts.mismatch > 0,
              },
            ] as Array<{
              key: FilterKey;
              label: string;
              count: number;
              warn?: boolean;
              danger?: boolean;
            }>
          ).map((chip) => {
            const active = filterKey === chip.key;
            return (
              <button
                key={chip.key}
                type="button"
                onClick={() => setFilterKey(chip.key)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-full border transition-colors ${
                  active
                    ? 'bg-teal-700 text-white border-teal-700'
                    : chip.danger
                      ? 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                      : chip.warn
                        ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {chip.label} ({chip.count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Unsaved Draft Guard */}
      {dirtyCount > 0 && (
        <div className="print:hidden sticky top-2 z-20 p-2.5 px-3.5 bg-amber-50 border border-amber-300 rounded-lg shadow-sm flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
          <span className="font-medium">
            {dirtyCount} unsaved row edit{dirtyCount === 1 ? '' : 's'} — click{' '}
            <strong>Save Update</strong> on each edited row to store changes.
          </span>
          <button
            type="button"
            onClick={() => {
              setRowDrafts({});
              setRowErrors({});
              setRowLangWarnings({});
            }}
            className="px-2.5 py-1 text-[11px] font-medium text-amber-900 bg-white border border-amber-300 rounded hover:bg-amber-100"
          >
            Discard All
          </button>
        </div>
      )}

      {/* Directory List / Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 text-xs text-slate-500">
            Loading IP bank records...
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-semibold text-slate-900">
              {bankAccounts.length === 0
                ? 'No bank accounts saved yet'
                : 'No matching IP bank records'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {bankAccounts.length === 0
                ? 'Add an Insured Person’s bank details here to display and link them automatically whenever their IP Number is entered during bill receiving.'
                : 'Try clearing your search or switching filter chips.'}
            </p>
          </div>
        ) : (
          <>
            {/* Compact Collapsible Mobile Cards (< md only) */}
            <div className="md:hidden print:hidden divide-y divide-slate-200">
              {filtered.map((b) => {
                const isConfirming = confirmDeleteIpKey === b.ipKey;
                const isDeleting = deletingIpKey === b.ipKey;
                const draft = rowDrafts[b.ipKey] ?? toDraft(b);
                const dirty = isDraftDirty(b, rowDrafts[b.ipKey]);
                const isExpanded = expandedMobileKey === b.ipKey || dirty;
                const isSavingRow = savingIpKey === b.ipKey;
                const justSaved = savedIpKey === b.ipKey && !dirty;
                const rowError = rowErrors[b.ipKey];
                const langWarn = rowLangWarnings[b.ipKey];
                const isDup = isDuplicateAccount(b.accountNumber);
                const mismatch = hasBillMismatch(b);
                const stats = claimStatsByIp.get(b.ipKey);
                const missingHolder = !(b.accountHolderName || '').trim();

                return (
                  <div key={`m-${b.ipKey}`} className="p-3 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 truncate">
                          {b.insuredName}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="font-mono text-teal-800 font-semibold">
                            IP {b.insuredNumber}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyText(`mip-${b.ipKey}`, b.insuredNumber)
                            }
                            aria-label={`Copy IP ${b.insuredNumber}`}
                            className="p-0.5 text-slate-400 hover:text-teal-700"
                          >
                            {copiedKey === `mip-${b.ipKey}` ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                          {b.mobileNumber && (
                            <span className="font-mono text-slate-500">
                              · {b.mobileNumber}
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedMobileKey((prev) =>
                            prev === b.ipKey ? null : b.ipKey
                          )
                        }
                        className="px-2 py-1 text-[11px] font-medium text-slate-700 border border-slate-200 rounded-md inline-flex items-center gap-1 shrink-0"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>{isExpanded ? 'Hide' : 'Edit'}</span>
                      </button>
                    </div>

                    {/* Badges & Linked Bills */}
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-medium">
                      {stats && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                          {stats.total} bill{stats.total === 1 ? '' : 's'}
                          {stats.open > 0 ? ` · ${stats.open} open` : ''}
                        </span>
                      )}
                      {missingHolder && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900">
                          Missing Account Name
                        </span>
                      )}
                      {isDup && (
                        <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700">
                          Duplicate A/C
                        </span>
                      )}
                      {mismatch && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900">
                          Differs from Bill
                        </span>
                      )}
                    </div>

                    {!isExpanded ? (
                      /* Compact Read-Only Summary with Copy Buttons */
                      <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1 text-[11px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500">Account Name</span>
                          <span className="font-semibold text-slate-900 text-right truncate">
                            {b.accountHolderName || (
                              <span className="text-amber-700 font-normal">
                                Not entered
                              </span>
                            )}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500">A/C No.</span>
                          <span className="inline-flex items-center gap-1 font-mono font-semibold text-slate-900">
                            <span>{b.accountNumber}</span>
                            <button
                              type="button"
                              onClick={() =>
                                handleCopyText(
                                  `macc-${b.ipKey}`,
                                  b.accountNumber
                                )
                              }
                              aria-label="Copy Account Number"
                              className="p-0.5 text-slate-400 hover:text-teal-700"
                            >
                              {copiedKey === `macc-${b.ipKey}` ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500">Bank</span>
                          <span className="text-slate-800 text-right truncate">
                            {b.bankName} ({b.branchName})
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500">IFSC / MICR</span>
                          <span className="inline-flex items-center gap-1 font-mono text-slate-900">
                            <span>
                              {b.ifscCode}
                              {b.micrCode ? ` · ${b.micrCode}` : ''}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                handleCopyText(`mifsc-${b.ipKey}`, b.ifscCode)
                              }
                              aria-label="Copy IFSC Code"
                              className="p-0.5 text-slate-400 hover:text-teal-700"
                            >
                              {copiedKey === `mifsc-${b.ipKey}` ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                          </span>
                        </div>
                        <div className="pt-1 mt-1 border-t border-slate-200/70 flex items-center justify-between text-[10px] text-slate-500">
                          <span>
                            Updated by @{b.updatedByUsername || 'staff'} ·{' '}
                            {formatUpdatedDate(b.updatedAt)}
                          </span>
                          {mismatch && stats && stats.open > 0 && (
                            <button
                              type="button"
                              disabled={syncingOpenIpKey === b.ipKey}
                              onClick={() => void handleSyncRowToOpenBills(b)}
                              className="text-teal-700 font-semibold hover:underline"
                            >
                              {syncingOpenIpKey === b.ipKey
                                ? 'Syncing...'
                                : `Sync ${stats.open} Open`}
                            </button>
                          )}
                        </div>
                      </div>
                    ) : (
                      /* Editable Mobile Fields (English Only) */
                      <div className="space-y-1.5 pt-1">
                        <label className="block">
                          <span className="block text-[11px] font-medium text-slate-600 mb-0.5">
                            Name as per Bank Account (English)
                          </span>
                          <input
                            type="text"
                            lang="en"
                            value={draft.accountHolderName}
                            onChange={(e) =>
                              handleRowEnglishChange(
                                b,
                                'accountHolderName',
                                e.target.value,
                                VALIDATION_LIMITS.ACCOUNT_HOLDER_MAX
                              )
                            }
                            maxLength={VALIDATION_LIMITS.ACCOUNT_HOLDER_MAX}
                            placeholder="Exact Passbook Name"
                            className="w-full px-2 py-1.5 text-xs uppercase text-slate-900 bg-white border border-slate-200 rounded"
                          />
                        </label>
                        <label className="block">
                          <span className="block text-[11px] font-medium text-slate-600 mb-0.5">
                            Account Number
                          </span>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={draft.accountNumber}
                            onChange={(e) =>
                              updateRowDraft(b, {
                                accountNumber: e.target.value.replace(
                                  /[^A-Za-z0-9]/g,
                                  ''
                                ),
                              })
                            }
                            maxLength={VALIDATION_LIMITS.ACCOUNT_MAX}
                            placeholder="Account Number"
                            className="w-full px-2 py-1.5 text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded"
                          />
                        </label>
                        <label className="block">
                          <span className="block text-[11px] font-medium text-slate-600 mb-0.5">
                            Bank Name (English)
                          </span>
                          <input
                            type="text"
                            lang="en"
                            value={draft.bankName}
                            onChange={(e) =>
                              handleRowEnglishChange(
                                b,
                                'bankName',
                                e.target.value,
                                VALIDATION_LIMITS.BANK_NAME_MAX
                              )
                            }
                            maxLength={VALIDATION_LIMITS.BANK_NAME_MAX}
                            placeholder="Bank Name"
                            className="w-full px-2 py-1.5 text-xs uppercase text-slate-900 bg-white border border-slate-200 rounded"
                          />
                        </label>
                        <label className="block">
                          <span className="block text-[11px] font-medium text-slate-600 mb-0.5">
                            Branch Name (English)
                          </span>
                          <input
                            type="text"
                            lang="en"
                            value={draft.branchName}
                            onChange={(e) =>
                              handleRowEnglishChange(
                                b,
                                'branchName',
                                e.target.value,
                                VALIDATION_LIMITS.BRANCH_NAME_MAX
                              )
                            }
                            maxLength={VALIDATION_LIMITS.BRANCH_NAME_MAX}
                            placeholder="Branch Name"
                            className="w-full px-2 py-1.5 text-xs uppercase text-slate-900 bg-white border border-slate-200 rounded"
                          />
                        </label>
                        <div className="grid grid-cols-2 gap-1.5">
                          <label className="block">
                            <span className="block text-[11px] font-medium text-slate-600 mb-0.5">
                              MICR
                            </span>
                            <input
                              type="text"
                              inputMode="numeric"
                              value={draft.micrCode}
                              onChange={(e) =>
                                handleRowMicrChange(b, e.target.value)
                              }
                              maxLength={VALIDATION_LIMITS.MICR_MAX}
                              placeholder="9-digit MICR"
                              className={`w-full px-2 py-1.5 text-xs font-mono text-slate-900 bg-white border rounded ${
                                draft.micrCode && !isValidMicr9(draft.micrCode)
                                  ? 'border-amber-400'
                                  : 'border-slate-200'
                              }`}
                            />
                          </label>
                          <label className="block">
                            <span className="block text-[11px] font-medium text-slate-600 mb-0.5">
                              IFSC
                            </span>
                            <input
                              type="text"
                              lang="en"
                              value={draft.ifscCode}
                              onChange={(e) =>
                                handleRowIfscChange(b, e.target.value)
                              }
                              maxLength={VALIDATION_LIMITS.IFSC_MAX}
                              placeholder="IFSC"
                              className={`w-full px-2 py-1.5 text-xs font-mono uppercase text-slate-900 bg-white border rounded ${
                                draft.ifscCode && !isValidIfsc(draft.ifscCode)
                                  ? 'border-amber-400'
                                  : 'border-slate-200'
                              }`}
                            />
                          </label>
                        </div>

                        {langWarn && (
                          <p className="text-[11px] text-amber-800">
                            {langWarn}
                          </p>
                        )}
                        {rowError && (
                          <p className="text-[11px] text-red-600">{rowError}</p>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex items-center gap-1.5">
                            {dirty ? (
                              <>
                                <button
                                  type="button"
                                  disabled={isSavingRow}
                                  onClick={() => void handleSaveRowDraft(b)}
                                  className="px-2.5 py-1 text-[11px] font-medium text-white bg-teal-700 rounded inline-flex items-center gap-1"
                                >
                                  <Save className="w-3 h-3" />
                                  <span>
                                    {isSavingRow ? 'Saving...' : 'Save'}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isSavingRow}
                                  onClick={() => resetRowDraft(b.ipKey)}
                                  className="px-2 py-1 text-[11px] font-medium text-slate-600 border border-slate-200 rounded"
                                >
                                  Reset
                                </button>
                              </>
                            ) : justSaved ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700">
                                <Check className="w-3 h-3" />
                                <span>Saved</span>
                              </span>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => setEditingAccount(b)}
                              className="px-2 py-1 text-[11px] text-slate-600 border border-slate-200 rounded"
                            >
                              Full Edit
                            </button>
                          </div>

                          {actor.role === 'admin' &&
                            (isConfirming ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  onClick={() => void handleDeleteBankRecord(b)}
                                  className="px-2 py-1 text-[11px] font-medium text-white bg-red-600 rounded"
                                >
                                  {isDeleting ? '...' : 'Confirm'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  onClick={() => setConfirmDeleteIpKey(null)}
                                  className="px-2 py-1 text-[11px] text-slate-600 border border-slate-200 rounded"
                                >
                                  No
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteIpKey(b.ipKey)}
                                className="px-2 py-1 text-[11px] font-medium text-red-700 bg-red-50 border border-red-200 rounded inline-flex items-center gap-1"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Delete</span>
                              </button>
                            ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Desktop Table + Print-friendly view */}
            <div className="hidden md:block print:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                    <th className="py-2.5 px-3 align-top">IP Number</th>
                    <th className="py-2.5 px-3 align-top">
                      Insured Person &amp; Mobile
                    </th>
                    <th className="py-2.5 px-3 align-top min-w-[360px]">
                      Bank Details (English Only)
                    </th>
                    <th className="py-2.5 px-3 align-top">
                      Bills &amp; Updated
                    </th>
                    <th className="print:hidden py-2.5 px-3 text-right align-top">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((b) => {
                    const isConfirming = confirmDeleteIpKey === b.ipKey;
                    const isDeleting = deletingIpKey === b.ipKey;
                    const draft = rowDrafts[b.ipKey] ?? toDraft(b);
                    const dirty = isDraftDirty(b, rowDrafts[b.ipKey]);
                    const isSavingRow = savingIpKey === b.ipKey;
                    const justSaved = savedIpKey === b.ipKey && !dirty;
                    const rowError = rowErrors[b.ipKey];
                    const langWarn = rowLangWarnings[b.ipKey];
                    const isDup = isDuplicateAccount(b.accountNumber);
                    const mismatch = hasBillMismatch(b);
                    const stats = claimStatsByIp.get(b.ipKey);
                    const missingHolder = !(b.accountHolderName || '').trim();

                    return (
                      <tr key={b.ipKey} className="hover:bg-slate-50/70">
                        <td className="py-3 px-3 font-mono font-semibold text-teal-800 whitespace-nowrap align-top">
                          <span className="inline-flex items-center gap-1">
                            <span>{b.insuredNumber}</span>
                            <button
                              type="button"
                              onClick={() =>
                                handleCopyText(`ip-${b.ipKey}`, b.insuredNumber)
                              }
                              aria-label={`Copy IP Number ${b.insuredNumber}`}
                              title="Copy IP Number"
                              className="print:hidden p-0.5 text-slate-400 hover:text-teal-700 rounded transition-colors"
                            >
                              {copiedKey === `ip-${b.ipKey}` ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </span>
                          <div className="print:hidden mt-1.5 flex flex-col gap-1 items-start font-sans font-medium text-[10px]">
                            {isDup && (
                              <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700">
                                Duplicate A/C
                              </span>
                            )}
                            {missingHolder && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900">
                                Missing Account Name
                              </span>
                            )}
                            {mismatch && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900">
                                Differs from Bill
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3 align-top">
                          <p className="font-semibold text-slate-900">
                            {b.insuredName}
                          </p>
                          <p className="mt-0.5 font-mono text-[11px] text-slate-600">
                            {b.mobileNumber || '—'}
                          </p>
                          {!isValidMobile10(b.mobileNumber) && (
                            <p className="print:hidden mt-0.5 text-[10px] text-amber-700">
                              Mobile incomplete
                            </p>
                          )}
                        </td>
                        <td className="py-2.5 px-3 align-top">
                          {/* Print-only clean static text */}
                          <div className="hidden print:block text-[11px] space-y-0.5">
                            <div>
                              <strong>Account Name:</strong>{' '}
                              {b.accountHolderName || '—'}
                            </div>
                            <div>
                              <strong>A/C:</strong>{' '}
                              <span className="font-mono">
                                {b.accountNumber}
                              </span>
                            </div>
                            <div>
                              {b.bankName} ({b.branchName})
                            </div>
                            <div className="font-mono">
                              IFSC: {b.ifscCode}
                              {b.micrCode ? ` | MICR: ${b.micrCode}` : ''}
                            </div>
                          </div>

                          {/* Screen editable vertical bank fields */}
                          <div className="print:hidden space-y-1.5 max-w-md">
                            <label className="flex items-center gap-2">
                              <span className="w-24 shrink-0 text-[11px] font-medium text-slate-600">
                                Account Name
                              </span>
                              <input
                                type="text"
                                lang="en"
                                value={draft.accountHolderName}
                                onChange={(e) =>
                                  handleRowEnglishChange(
                                    b,
                                    'accountHolderName',
                                    e.target.value,
                                    VALIDATION_LIMITS.ACCOUNT_HOLDER_MAX
                                  )
                                }
                                maxLength={VALIDATION_LIMITS.ACCOUNT_HOLDER_MAX}
                                placeholder="Name as per Bank Account (EN)"
                                className={`flex-1 min-w-0 px-2 py-1 text-xs uppercase text-slate-900 bg-white border rounded focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600/20 ${
                                  !draft.accountHolderName.trim()
                                    ? 'border-amber-400'
                                    : 'border-slate-200'
                                }`}
                              />
                            </label>

                            <label className="flex items-center gap-2">
                              <span className="w-24 shrink-0 text-[11px] font-medium text-slate-500">
                                Account No.
                              </span>
                              <input
                                type="text"
                                inputMode="numeric"
                                value={draft.accountNumber}
                                onChange={(e) =>
                                  updateRowDraft(b, {
                                    accountNumber: e.target.value.replace(
                                      /[^A-Za-z0-9]/g,
                                      ''
                                    ),
                                  })
                                }
                                maxLength={VALIDATION_LIMITS.ACCOUNT_MAX}
                                placeholder="Account Number"
                                className="flex-1 min-w-0 px-2 py-1 text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600/20"
                              />
                              {draft.accountNumber.trim() && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleCopyText(
                                      `acc-${b.ipKey}`,
                                      draft.accountNumber
                                    )
                                  }
                                  aria-label={`Copy Account Number for IP ${b.insuredNumber}`}
                                  title="Copy Account Number"
                                  className="p-1 text-slate-400 hover:text-teal-700 rounded transition-colors shrink-0"
                                >
                                  {copiedKey === `acc-${b.ipKey}` ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}
                            </label>

                            <label className="flex items-center gap-2">
                              <span className="w-24 shrink-0 text-[11px] font-medium text-slate-500">
                                Bank Name
                              </span>
                              <input
                                type="text"
                                lang="en"
                                value={draft.bankName}
                                onChange={(e) =>
                                  handleRowEnglishChange(
                                    b,
                                    'bankName',
                                    e.target.value,
                                    VALIDATION_LIMITS.BANK_NAME_MAX
                                  )
                                }
                                maxLength={VALIDATION_LIMITS.BANK_NAME_MAX}
                                placeholder="Bank Name (English)"
                                className="flex-1 min-w-0 px-2 py-1 text-xs uppercase text-slate-900 bg-white border border-slate-200 rounded focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600/20"
                              />
                            </label>

                            <label className="flex items-center gap-2">
                              <span className="w-24 shrink-0 text-[11px] font-medium text-slate-500">
                                Branch
                              </span>
                              <input
                                type="text"
                                lang="en"
                                value={draft.branchName}
                                onChange={(e) =>
                                  handleRowEnglishChange(
                                    b,
                                    'branchName',
                                    e.target.value,
                                    VALIDATION_LIMITS.BRANCH_NAME_MAX
                                  )
                                }
                                maxLength={VALIDATION_LIMITS.BRANCH_NAME_MAX}
                                placeholder="Branch Name (English)"
                                className="flex-1 min-w-0 px-2 py-1 text-xs uppercase text-slate-900 bg-white border border-slate-200 rounded focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600/20"
                              />
                            </label>

                            <label className="flex items-center gap-2">
                              <span className="w-24 shrink-0 text-[11px] font-medium text-slate-500">
                                MICR Code
                              </span>
                              <input
                                type="text"
                                inputMode="numeric"
                                value={draft.micrCode}
                                onChange={(e) =>
                                  handleRowMicrChange(b, e.target.value)
                                }
                                maxLength={VALIDATION_LIMITS.MICR_MAX}
                                placeholder="9-digit MICR"
                                className={`flex-1 min-w-0 px-2 py-1 text-xs font-mono text-slate-900 bg-white border rounded focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600/20 ${
                                  draft.micrCode &&
                                  !isValidMicr9(draft.micrCode)
                                    ? 'border-amber-400'
                                    : 'border-slate-200'
                                }`}
                              />
                            </label>

                            <label className="flex items-center gap-2">
                              <span className="w-24 shrink-0 text-[11px] font-medium text-slate-500">
                                IFSC Code
                              </span>
                              <input
                                type="text"
                                lang="en"
                                value={draft.ifscCode}
                                onChange={(e) =>
                                  handleRowIfscChange(b, e.target.value)
                                }
                                maxLength={VALIDATION_LIMITS.IFSC_MAX}
                                placeholder="IFSC Code"
                                className={`flex-1 min-w-0 px-2 py-1 text-xs font-mono uppercase text-slate-900 bg-white border rounded focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600/20 ${
                                  draft.ifscCode && !isValidIfsc(draft.ifscCode)
                                    ? 'border-amber-400'
                                    : 'border-slate-200'
                                }`}
                              />
                              {draft.ifscCode.trim() && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleCopyText(
                                      `ifsc-${b.ipKey}`,
                                      draft.ifscCode.toUpperCase()
                                    )
                                  }
                                  aria-label={`Copy IFSC Code for IP ${b.insuredNumber}`}
                                  title="Copy IFSC Code"
                                  className="p-1 text-slate-400 hover:text-teal-700 rounded transition-colors shrink-0"
                                >
                                  {copiedKey === `ifsc-${b.ipKey}` ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}
                            </label>

                            {draft.ifscCode && !isValidIfsc(draft.ifscCode) && (
                              <p className="pl-[104px] text-[10px] text-amber-700">
                                Standard IFSC is 11 chars (e.g. SBIN0040559).
                              </p>
                            )}
                            {draft.micrCode && !isValidMicr9(draft.micrCode) && (
                              <p className="pl-[104px] text-[10px] text-amber-700">
                                Standard MICR is 9 digits.
                              </p>
                            )}
                            {langWarn && (
                              <p className="pl-[104px] text-[11px] text-amber-800">
                                {langWarn}
                              </p>
                            )}
                            {rowError && (
                              <p className="pl-[104px] text-[11px] text-red-600">
                                {rowError}
                              </p>
                            )}

                            {(dirty || justSaved) && (
                              <div className="pl-[104px] pt-1 flex items-center gap-2">
                                {dirty ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={isSavingRow}
                                      onClick={() => void handleSaveRowDraft(b)}
                                      className="px-2.5 py-1 text-[11px] font-medium text-white bg-teal-700 rounded hover:bg-teal-800 disabled:opacity-60 inline-flex items-center gap-1"
                                    >
                                      <Save className="w-3 h-3" />
                                      <span>
                                        {isSavingRow
                                          ? 'Saving...'
                                          : 'Save Update'}
                                      </span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isSavingRow}
                                      onClick={() => resetRowDraft(b.ipKey)}
                                      className="px-2 py-1 text-[11px] font-medium text-slate-600 border border-slate-200 rounded hover:bg-slate-50 inline-flex items-center gap-1"
                                    >
                                      <RotateCcw className="w-3 h-3" />
                                      <span>Reset</span>
                                    </button>
                                  </>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700">
                                    <Check className="w-3 h-3" />
                                    <span>Bank details updated</span>
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3 align-top text-[11px] text-slate-600 space-y-1 whitespace-nowrap">
                          <div>
                            {stats ? (
                              <>
                                <span className="font-semibold text-slate-900">
                                  {stats.total} bill
                                  {stats.total === 1 ? '' : 's'}
                                </span>
                                {stats.open > 0 && (
                                  <span className="text-amber-700">
                                    {' '}
                                    · {stats.open} open
                                  </span>
                                )}
                                {stats.settled > 0 && (
                                  <span className="text-emerald-700">
                                    {' '}
                                    · {stats.settled} settled
                                  </span>
                                )}
                              </>
                            ) : (
                              <span className="text-slate-400">No bills</span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            Updated by{' '}
                            <span className="font-mono text-slate-700">
                              @{b.updatedByUsername || 'staff'}
                            </span>
                          </div>
                          <div className="text-[10px] font-mono text-slate-500">
                            {formatUpdatedDate(b.updatedAt)}
                          </div>
                          {mismatch && stats && stats.open > 0 && (
                            <button
                              type="button"
                              disabled={syncingOpenIpKey === b.ipKey}
                              onClick={() => void handleSyncRowToOpenBills(b)}
                              className="print:hidden mt-1 px-2 py-1 text-[10px] font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded hover:bg-teal-100 inline-flex items-center gap-1"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>
                                {syncingOpenIpKey === b.ipKey
                                  ? 'Syncing...'
                                  : `Sync ${stats.open} Open`}
                              </span>
                            </button>
                          )}
                        </td>
                        <td className="print:hidden py-3 px-3 text-right whitespace-nowrap align-top">
                          <div className="inline-flex flex-col items-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingAccount(b)}
                              className="px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-white inline-flex items-center gap-1"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Full Edit</span>
                            </button>

                            {actor.role === 'admin' &&
                              (isConfirming ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={isDeleting}
                                    onClick={() =>
                                      void handleDeleteBankRecord(b)
                                    }
                                    className="px-2.5 py-1 text-xs font-medium text-white bg-red-600 rounded-md hover:bg-red-700 disabled:opacity-60"
                                  >
                                    {isDeleting ? 'Deleting...' : 'Confirm'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isDeleting}
                                    onClick={() => setConfirmDeleteIpKey(null)}
                                    className="px-2 py-1 text-xs font-medium text-slate-600 border border-slate-200 rounded-md hover:bg-slate-50"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteIpKey(b.ipKey)}
                                  className="px-2.5 py-1 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md hover:bg-red-100 inline-flex items-center gap-1"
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
          </>
        )}
      </div>

      {editingAccount && (
        <BankDetailsModal
          initialIpNumber={editingAccount.insuredNumber}
          initialInsuredName={editingAccount.insuredName}
          initialMobile={editingAccount.mobileNumber}
          existingBank={editingAccount}
          savedAccounts={bankAccounts}
          actor={actor}
          onClose={() => setEditingAccount(null)}
          onSaved={onRefresh}
        />
      )}
      {showPrintModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Print IP Bank Details Register"
        >
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Print IP Bank Details Register
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {filtered.length} record{filtered.length === 1 ? '' : 's'} ·
                  clean letterhead table with safe 5 mm margins
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPrintModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
                aria-label="Close print options"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Paper Size
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {PAPER_SIZE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setPrintPaperSize(opt.value)}
                      className={`px-2 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                        printPaperSize === opt.value
                          ? 'bg-teal-700 text-white border-teal-700'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {opt.shortLabel}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Orientation
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['landscape', 'portrait'] as OrientationOption[]).map(
                    (ori) => (
                      <button
                        key={ori}
                        type="button"
                        onClick={() => setPrintOrientation(ori)}
                        className={`px-2 py-1.5 text-xs font-semibold rounded-lg border capitalize transition-colors ${
                          printOrientation === ori
                            ? 'bg-teal-700 text-white border-teal-700'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {ori}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  2-Sided Binding
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {DUPLEX_EDGE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setPrintDuplexEdge(opt.value)}
                      className={`px-2 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors ${
                        printDuplexEdge === opt.value
                          ? 'bg-teal-700 text-white border-teal-700'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <p className="text-[11px] text-slate-500">
              Chrome tip: Enable <strong>Background graphics</strong> · Margins: <strong>Default</strong>.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setShowPrintModal(false)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const styleId = 'dynamic-print-page-size';
                  let styleEl = document.getElementById(
                    styleId
                  ) as HTMLStyleElement | null;
                  if (!styleEl) {
                    styleEl = document.createElement('style');
                    styleEl.id = styleId;
                    document.head.appendChild(styleEl);
                  }
                  styleEl.textContent = buildPrintPageStyle(
                    printPaperSize,
                    printOrientation,
                    '8mm 5mm 6mm 5mm',
                    7,
                    printDuplexEdge
                  );
                  document.body.classList.add('printing-a4-bank-directory');
                  setShowPrintModal(false);
                  const restoreTitle = setTempPrintTitle('IP-Bank-Directory-Register');
                  try {
                    window.print();
                  } catch {
                    restoreTitle();
                    document.body.classList.remove(
                      'printing-a4-bank-directory'
                    );
                    clearDynamicPrintPageStyle();
                  }
                }}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 inline-flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Register</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {createPortal(
        <div
          id="a4-bank-directory-print-portal"
          className="hidden bg-white text-slate-900"
        >
          <div className="pb-1.5 mb-2 border-b-2 border-slate-900">
            <OfficeLetterhead compact lang="both" printCompact />
            <h2 className="mt-1 text-center text-[10px] font-bold uppercase tracking-wide text-slate-900">
              Insured Person (IP) Bank Details Register ({filtered.length}{' '}
              Records)
            </h2>
          </div>
          <table className="w-full border-collapse text-[7px] text-slate-900">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-400 text-left w-[5%]">
                  Sl.
                </th>
                <th className="border border-slate-400 text-left w-[12%]">
                  IP No.
                </th>
                <th className="border border-slate-400 text-left w-[16%]">
                  IP Name / Mobile
                </th>
                <th className="border border-slate-400 text-left w-[17%]">
                  Name as per Bank A/C
                </th>
                <th className="border border-slate-400 text-left w-[16%]">
                  Account No.
                </th>
                <th className="border border-slate-400 text-left w-[17%]">
                  Bank &amp; Branch
                </th>
                <th className="border border-slate-400 text-left w-[17%]">
                  IFSC / MICR
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((b, idx) => (
                <tr key={`prt-${b.ipKey}`}>
                  <td className="border border-slate-300 font-mono align-top">
                    {idx + 1}
                  </td>
                  <td className="border border-slate-300 font-mono font-semibold align-top">
                    {b.insuredNumber}
                  </td>
                  <td className="border border-slate-300 align-top">
                    <div className="font-semibold">{b.insuredName || '—'}</div>
                    {b.mobileNumber && (
                      <div className="font-mono text-[6.4px] text-slate-600">
                        {b.mobileNumber}
                      </div>
                    )}
                  </td>
                  <td className="border border-slate-300 align-top">
                    {b.accountHolderName || '—'}
                  </td>
                  <td className="border border-slate-300 font-mono font-semibold align-top">
                    {b.accountNumber || '—'}
                  </td>
                  <td className="border border-slate-300 align-top">
                    <div className="font-semibold">{b.bankName || '—'}</div>
                    {b.branchName && (
                      <div className="text-[6.4px] text-slate-600">
                        {b.branchName}
                      </div>
                    )}
                  </td>
                  <td className="border border-slate-300 font-mono align-top">
                    <div>{b.ifscCode || '—'}</div>
                    {b.micrCode && (
                      <div className="text-[6.4px] text-slate-600">
                        MICR: {b.micrCode}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
        document.body
      )}
    </div>
  );
};
