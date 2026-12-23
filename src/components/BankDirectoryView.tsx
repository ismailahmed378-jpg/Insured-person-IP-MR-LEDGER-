import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Landmark,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import { useConfirm } from '../contexts/ConfirmContext';
import {
  deleteIpBankAccount,
  upsertIpBankAccount,
} from '../services/claimsService';
import {
  IpBankAccount,
  normalizeIpKey,
  ReimbursementClaim,
  StaffPublic,
  VALIDATION_LIMITS,
} from '../types/claims';
import { BankDetailsModal } from './BankDetailsModal';
import { BankSelectorFields } from './BankSelectorFields';
import { NudiInput } from './NudiInput';

interface BankDirectoryViewProps {
  bankAccounts: IpBankAccount[];
  claims?: ReimbursementClaim[];
  loading: boolean;
  actor: StaffPublic;
  onRefresh: () => void;
}

interface BankDraft {
  accountNumber: string;
  bankName: string;
  branchName: string;
  micrCode: string;
  ifscCode: string;
}

function toDraft(account: IpBankAccount): BankDraft {
  return {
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
    draft.accountNumber !== (account.accountNumber || '') ||
    draft.bankName !== (account.bankName || '') ||
    draft.branchName !== (account.branchName || '') ||
    draft.micrCode !== (account.micrCode || '') ||
    draft.ifscCode !== (account.ifscCode || '')
  );
}

export const BankDirectoryView: React.FC<BankDirectoryViewProps> = ({
  bankAccounts,
  claims = [],
  loading,
  actor,
  onRefresh,
}) => {
  const confirmAction = useConfirm();
  const [search, setSearch] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const handleCopyText = (key: string, value: string) => {
    const clean = (value || '').trim();
    if (!clean) return;
    navigator.clipboard?.writeText(clean).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1500);
  };
  const [editingAccount, setEditingAccount] = useState<IpBankAccount | null>(
    null
  );
  const [showAddForm, setShowAddForm] = useState(false);

  // Vertical inline edits per IP row
  const [rowDrafts, setRowDrafts] = useState<Record<string, BankDraft>>({});
  const [savingIpKey, setSavingIpKey] = useState<string | null>(null);
  const [savedIpKey, setSavedIpKey] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});

  // Quick vertical add/update form state
  const [insuredNumber, setInsuredNumber] = useState('');
  const [insuredName, setInsuredName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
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
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const missingClaimBanks = useMemo(() => {
    const existingKeys = new Set(bankAccounts.map((b) => b.ipKey));
    const missingMap = new Map<
      string,
      {
        ipKey: string;
        insuredNumber: string;
        insuredName: string;
        mobileNumber: string;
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
      const cleanAccount = (c.accountNumber || '').trim();
      const cleanBankName = (c.bankName || '').trim();
      const cleanBranchName = (c.branchName || '').trim();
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

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return bankAccounts;
    return bankAccounts.filter((b) =>
      [
        b.insuredNumber,
        b.insuredName,
        b.mobileNumber,
        b.accountNumber,
        b.bankName,
        b.branchName,
        b.micrCode || '',
        b.ifscCode,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [bankAccounts, search]);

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
  };

  const handleSaveRowDraft = async (account: IpBankAccount) => {
    const draft = rowDrafts[account.ipKey];
    if (!draft) return;
    const ok = await confirmAction({
      tone: 'save',
      title: 'Save Bank Details?',
      message: 'Confirm updating this Insured Person bank account record.',
      details: [
        { label: 'IP Number', value: account.insuredNumber },
        { label: 'IP Name', value: account.insuredName },
        { label: 'Account No.', value: draft.accountNumber.trim() },
        { label: 'IFSC', value: draft.ifscCode.trim().toUpperCase() },
      ],
      confirmLabel: 'Save Changes',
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
          accountNumber: draft.accountNumber.trim(),
          bankName: draft.bankName.trim(),
          branchName: draft.branchName.trim(),
          micrCode: draft.micrCode.replace(/\D/g, '').trim(),
          ifscCode: draft.ifscCode.trim().toUpperCase(),
        },
        actor
      );
      setRowDrafts((prev) => {
        const next = { ...prev };
        delete next[account.ipKey];
        return next;
      });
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

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await confirmAction({
      tone: 'save',
      title: 'Save Bank Account Record?',
      message:
        'Confirm saving this Insured Person bank account record to the directory.',
      details: [
        { label: 'IP Number', value: insuredNumber.trim() || '—' },
        { label: 'IP Name', value: insuredName.trim() || '—' },
        { label: 'Account No.', value: accountNumber.trim() || '—' },
        { label: 'IFSC', value: ifscCode.trim().toUpperCase() || '—' },
      ],
      confirmLabel: 'Save Record',
    });
    if (!ok) return;
    setError(null);
    setSaving(true);
    try {
      await upsertIpBankAccount(
        {
          insuredNumber,
          insuredName,
          mobileNumber,
          accountNumber,
          bankName,
          branchName,
          ifscCode,
          micrCode,
        },
        actor
      );
      setInsuredNumber('');
      setInsuredName('');
      setMobileNumber('');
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

  return (
    <div className="max-w-6xl mx-auto space-y-3.5 sm:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-4 pb-3 sm:pb-5 border-b border-slate-200">
        <div className="min-w-0">
          <h1 className="text-base sm:text-xl font-bold text-slate-900 leading-snug">
            INSURED PERSON (IP) BANK DETAILS
          </h1>
          <p className="mt-0.5 sm:mt-1 text-[11px] sm:text-xs text-slate-500">
            Unique bank records identified by Insured Number (IP). Edit bank
            details directly in the vertical Bank Details column (top to bottom)
            or add a new IP bank record.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddForm((v) => !v)}
          className="px-3 py-1.5 sm:px-4 sm:py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add IP Bank Details</span>
        </button>
      </div>

      {showAddForm && (
        <form
          onSubmit={handleQuickAdd}
          className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-6 space-y-3 sm:space-y-4 max-w-xl"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Landmark className="w-4 h-4 text-teal-700" />
            <span>Register / Update Bank Account by Insured Number (IP)</span>
          </div>

          <div className="grid grid-cols-1 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Insured Number (IP) *
              </label>
              <input
                type="text"
                required
                value={insuredNumber}
                onChange={(e) => setInsuredNumber(e.target.value)}
                placeholder="Unique IP Number"
                maxLength={VALIDATION_LIMITS.INSURED_NUMBER_MAX}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
              />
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
                Mobile Number
              </label>
              <input
                type="text"
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                placeholder="e.g. 9845012345"
                maxLength={VALIDATION_LIMITS.MOBILE_MAX}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <BankSelectorFields
            required
            vertical
            accountNumber={accountNumber}
            bankName={bankName}
            branchName={branchName}
            ifscCode={ifscCode}
            micrCode={micrCode}
            onChange={(patch) => {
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

          <div className="flex items-center justify-end gap-2 pt-2">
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

      {missingClaimBanks.length > 0 && (
        <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg flex flex-wrap items-center justify-between gap-2.5 text-xs text-amber-900">
          <div className="flex items-start gap-2 min-w-0">
            <Landmark className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              Found{' '}
              <strong className="font-semibold">
                {missingClaimBanks.length}
              </strong>{' '}
              Insured Person{missingClaimBanks.length === 1 ? '' : 's'} with bank
              details entered in BILL RECEIVE that{' '}
              {missingClaimBanks.length === 1 ? 'is' : 'are'} not yet listed
              below.
            </span>
          </div>
          <button
            type="button"
            disabled={syncingMissing}
            onClick={() => void handleSyncMissingBanks()}
            className="px-3 py-1.5 text-[11px] font-semibold text-white bg-amber-700 rounded-lg hover:bg-amber-800 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {syncingMissing ? 'Syncing...' : 'Sync to IP Bank Details'}
          </button>
        </div>
      )}

      {syncNotice && (
        <div className="p-3 bg-teal-50 border border-teal-200 rounded-lg text-xs text-teal-800">
          {syncNotice}
        </div>
      )}

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by IP Number, Name, Account, MICR, IFSC..."
            className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
          />
        </div>
        <span className="text-xs font-mono text-slate-500">
          {filtered.length} IP bank record{filtered.length === 1 ? '' : 's'}
        </span>
      </div>

      {/* Bank Directory Table with Vertical Editable Bank Details Column */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 text-xs text-slate-500">
            Loading IP bank records...
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-semibold text-slate-900">
              No bank accounts saved yet
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Add an Insured Person’s bank details here to display and link them
              automatically whenever their IP Number is entered during bill
              receiving.
            </p>
          </div>
        ) : (
          <>
            {/* Compact Mobile Cards (< md only) */}
            <div className="md:hidden divide-y divide-slate-200">
              {filtered.map((b) => {
                const isConfirming = confirmDeleteIpKey === b.ipKey;
                const isDeleting = deletingIpKey === b.ipKey;
                const draft = rowDrafts[b.ipKey] ?? toDraft(b);
                const dirty = isDraftDirty(b, rowDrafts[b.ipKey]);
                const isSavingRow = savingIpKey === b.ipKey;
                const justSaved = savedIpKey === b.ipKey && !dirty;
                const rowError = rowErrors[b.ipKey];

                return (
                  <div key={`m-${b.ipKey}`} className="p-3 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 truncate">
                          {b.insuredName}
                        </p>
                        <p className="text-[11px] font-mono text-teal-800 font-semibold">
                          IP {b.insuredNumber}
                          {b.mobileNumber ? ` · ${b.mobileNumber}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setEditingAccount(b)}
                        className="px-2 py-1 text-[11px] font-medium text-slate-700 border border-slate-200 rounded-md inline-flex items-center gap-1 shrink-0"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      <label className="flex items-center gap-2">
                        <span className="w-16 shrink-0 text-[11px] font-medium text-slate-500">
                          A/C No.
                        </span>
                        <input
                          type="text"
                          value={draft.accountNumber}
                          onChange={(e) =>
                            updateRowDraft(b, { accountNumber: e.target.value })
                          }
                          maxLength={VALIDATION_LIMITS.ACCOUNT_MAX}
                          placeholder="Account Number"
                          className="flex-1 min-w-0 px-2 py-1 text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded"
                        />
                      </label>
                      <label className="flex items-center gap-2">
                        <span className="w-16 shrink-0 text-[11px] font-medium text-slate-500">
                          Bank
                        </span>
                        <div className="flex-1 min-w-0">
                          <NudiInput
                            type="text"
                            value={draft.bankName}
                            onValueChange={(val) =>
                              updateRowDraft(b, { bankName: val })
                            }
                            maxLength={VALIDATION_LIMITS.BANK_NAME_MAX}
                            placeholder="Bank Name"
                            className="w-full px-2 py-1 text-xs text-slate-900 bg-white border border-slate-200 rounded"
                          />
                        </div>
                      </label>
                      <label className="flex items-center gap-2">
                        <span className="w-16 shrink-0 text-[11px] font-medium text-slate-500">
                          Branch
                        </span>
                        <div className="flex-1 min-w-0">
                          <NudiInput
                            type="text"
                            value={draft.branchName}
                            onValueChange={(val) =>
                              updateRowDraft(b, { branchName: val })
                            }
                            maxLength={VALIDATION_LIMITS.BRANCH_NAME_MAX}
                            placeholder="Branch Name"
                            className="w-full px-2 py-1 text-xs text-slate-900 bg-white border border-slate-200 rounded"
                          />
                        </div>
                      </label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <label className="block">
                          <span className="block text-[11px] font-medium text-slate-500 mb-0.5">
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
                            placeholder="MICR"
                            className="w-full px-2 py-1 text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded"
                          />
                        </label>
                        <label className="block">
                          <span className="block text-[11px] font-medium text-slate-500 mb-0.5">
                            IFSC
                          </span>
                          <input
                            type="text"
                            value={draft.ifscCode}
                            onChange={(e) =>
                              handleRowIfscChange(b, e.target.value)
                            }
                            maxLength={VALIDATION_LIMITS.IFSC_MAX}
                            placeholder="IFSC"
                            className="w-full px-2 py-1 text-xs font-mono uppercase text-slate-900 bg-white border border-slate-200 rounded"
                          />
                        </label>
                      </div>
                    </div>

                    {rowError && (
                      <p className="text-[11px] text-red-600">{rowError}</p>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-0.5">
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
                              <span>{isSavingRow ? 'Saving...' : 'Save'}</span>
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
                );
              })}
            </div>

            {/* Desktop Exact Table (unchanged) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                  <th className="py-2.5 px-4 align-top">Insured Number (IP)</th>
                  <th className="py-2.5 px-3 align-top">
                    Insured Person Name (IP)
                  </th>
                  <th className="py-2.5 px-3 align-top">Mobile Number</th>
                  <th className="py-2.5 px-3 align-top min-w-[330px]">
                    Update Bank Details (Top to Bottom)
                  </th>
                  <th className="py-2.5 px-4 text-right align-top">Actions</th>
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

                  return (
                    <tr key={b.ipKey} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-4 font-mono font-semibold text-teal-800 whitespace-nowrap align-top">
                        <span className="inline-flex items-center gap-1.5">
                          <span>{b.insuredNumber}</span>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyText(`ip-${b.ipKey}`, b.insuredNumber)
                            }
                            aria-label={`Copy IP Number ${b.insuredNumber}`}
                            title="Copy IP Number"
                            className="p-0.5 text-slate-400 hover:text-teal-700 rounded transition-colors"
                          >
                            {copiedKey === `ip-${b.ipKey}` ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </span>
                      </td>
                      <td className="py-3.5 px-3 font-medium text-slate-900 align-top">
                        {b.insuredName}
                      </td>
                      <td className="py-3.5 px-3 font-mono text-slate-700 whitespace-nowrap align-top">
                        {b.mobileNumber || '—'}
                      </td>
                      <td className="py-3 px-3 align-top">
                        <div className="space-y-1.5 max-w-md">
                          <label className="flex items-center gap-2">
                            <span className="w-20 shrink-0 text-[11px] font-medium text-slate-500">
                              Account No.
                            </span>
                            <input
                              type="text"
                              value={draft.accountNumber}
                              onChange={(e) =>
                                updateRowDraft(b, {
                                  accountNumber: e.target.value,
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
                            <span className="w-20 shrink-0 text-[11px] font-medium text-slate-500">
                              Bank Name
                            </span>
                            <div className="flex-1 min-w-0">
                              <NudiInput
                                type="text"
                                value={draft.bankName}
                                onValueChange={(val) =>
                                  updateRowDraft(b, { bankName: val })
                                }
                                maxLength={VALIDATION_LIMITS.BANK_NAME_MAX}
                                placeholder="Bank Name"
                                className="w-full px-2 py-1 text-xs text-slate-900 bg-white border border-slate-200 rounded focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600/20"
                              />
                            </div>
                          </label>

                          <label className="flex items-center gap-2">
                            <span className="w-20 shrink-0 text-[11px] font-medium text-slate-500">
                              Branch
                            </span>
                            <div className="flex-1 min-w-0">
                              <NudiInput
                                type="text"
                                value={draft.branchName}
                                onValueChange={(val) =>
                                  updateRowDraft(b, { branchName: val })
                                }
                                maxLength={VALIDATION_LIMITS.BRANCH_NAME_MAX}
                                placeholder="Branch Name"
                                className="w-full px-2 py-1 text-xs text-slate-900 bg-white border border-slate-200 rounded focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600/20"
                              />
                            </div>
                          </label>

                          <label className="flex items-center gap-2">
                            <span className="w-20 shrink-0 text-[11px] font-medium text-slate-500">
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
                              className="flex-1 min-w-0 px-2 py-1 text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600/20"
                            />
                          </label>

                          <label className="flex items-center gap-2">
                            <span className="w-20 shrink-0 text-[11px] font-medium text-slate-500">
                              IFSC Code
                            </span>
                            <input
                              type="text"
                              value={draft.ifscCode}
                              onChange={(e) =>
                                handleRowIfscChange(b, e.target.value)
                              }
                              maxLength={VALIDATION_LIMITS.IFSC_MAX}
                              placeholder="IFSC Code"
                              className="flex-1 min-w-0 px-2 py-1 text-xs font-mono uppercase text-slate-900 bg-white border border-slate-200 rounded focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600/20"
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

                          {rowError && (
                            <p className="pl-[88px] text-[11px] text-red-600">
                              {rowError}
                            </p>
                          )}

                          {(dirty || justSaved) && (
                            <div className="pl-[88px] pt-1 flex items-center gap-2">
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
                      <td className="py-3.5 px-4 text-right whitespace-nowrap align-top">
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
                                  onClick={() => void handleDeleteBankRecord(b)}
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
    </div>
  );
};
