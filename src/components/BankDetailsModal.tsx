import React, { useMemo, useState } from 'react';
import { AlertTriangle, Check, Copy, Lock, Unlock, X } from 'lucide-react';
import { useConfirm } from '../contexts/ConfirmContext';
import { formatFriendlyError } from '../lib/firebase';
import {
  updateClaimBankDetails,
  upsertIpBankAccount,
} from '../services/claimsService';
import {
  IpBankAccount,
  normalizeIpKey,
  ReimbursementClaim,
  StaffPublic,
  VALIDATION_LIMITS,
} from '../types/claims';
import { BankSelectorFields } from './BankSelectorFields';

interface BankDetailsModalProps {
  initialIpNumber: string;
  initialInsuredName: string;
  initialMobile: string;
  existingBank: IpBankAccount | null;
  claimToSync?: ReimbursementClaim | null;
  savedAccounts?: IpBankAccount[] | Record<string, IpBankAccount>;
  actor: StaffPublic;
  onClose: () => void;
  onSaved: () => void;
}

export const BankDetailsModal: React.FC<BankDetailsModalProps> = ({
  initialIpNumber,
  initialInsuredName,
  initialMobile,
  existingBank,
  claimToSync,
  savedAccounts,
  actor,
  onClose,
  onSaved,
}) => {
  const confirmAction = useConfirm();
  const [insuredNumber, setInsuredNumber] = useState(
    existingBank?.insuredNumber || initialIpNumber
  );
  const [ipLocked, setIpLocked] = useState(
    Boolean(existingBank || claimToSync) ||
      /^\d{10}$/.test((existingBank?.insuredNumber || initialIpNumber).trim())
  );
  const [insuredName, setInsuredName] = useState(
    existingBank?.insuredName || initialInsuredName
  );
  const [mobileNumber, setMobileNumber] = useState(
    (existingBank?.mobileNumber || initialMobile)
      .replace(/\D/g, '')
      .slice(0, 10)
  );
  // Never auto-fill Name as per Bank Account from IP Name
  const [accountHolderName, setAccountHolderName] = useState(
    existingBank?.accountHolderName || claimToSync?.accountHolderName || ''
  );
  const [accountNumber, setAccountNumber] = useState(
    existingBank?.accountNumber || claimToSync?.accountNumber || ''
  );
  const [bankName, setBankName] = useState(
    existingBank?.bankName || claimToSync?.bankName || ''
  );
  const [branchName, setBranchName] = useState(
    existingBank?.branchName || claimToSync?.branchName || ''
  );
  const [ifscCode, setIfscCode] = useState(
    existingBank?.ifscCode || claimToSync?.ifscCode || ''
  );
  const [micrCode, setMicrCode] = useState(
    existingBank?.micrCode || claimToSync?.micrCode || ''
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const accountsList = useMemo<IpBankAccount[]>(() => {
    if (!savedAccounts) return [];
    return Array.isArray(savedAccounts)
      ? savedAccounts
      : Object.values(savedAccounts);
  }, [savedAccounts]);

  const duplicateAccountOwner = useMemo(() => {
    const cleanAcc = accountNumber.replace(/\s+/g, '').trim();
    if (cleanAcc.length < VALIDATION_LIMITS.ACCOUNT_MIN) return null;
    const myKey = insuredNumber.trim()
      ? normalizeIpKey(insuredNumber.trim())
      : '';
    return (
      accountsList.find(
        (b) =>
          b.ipKey !== myKey &&
          (b.accountNumber || '').replace(/\s+/g, '').trim() === cleanAcc
      ) || null
    );
  }, [accountNumber, accountsList, insuredNumber]);

  const handleCopy = (key: string, value: string) => {
    const clean = (value || '').trim();
    if (!clean) return;
    navigator.clipboard?.writeText(clean).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1500);
  };

  const handleIpChange = (val: string) => {
    const digits = val.replace(/\D/g, '').slice(0, 10);
    setInsuredNumber(digits);
    setIpLocked(digits.length === 10);
  };

  const handleSubmit = async (e: React.FormEvent) => {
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

    if (!existingBank && !claimToSync && !/^\d{10}$/.test(cleanIp)) {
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
    if (cleanBank.length < VALIDATION_LIMITS.BANK_NAME_MIN) {
      setError('Please enter the Bank Name in English.');
      return;
    }
    if (cleanBranch.length < VALIDATION_LIMITS.BRANCH_NAME_MIN) {
      setError('Please enter the Branch Name in English.');
      return;
    }

    const ok = await confirmAction({
      tone: 'save',
      title: duplicateAccountOwner
        ? 'Duplicate Account Number — Save Anyway?'
        : 'Save Bank Details?',
      message: duplicateAccountOwner
        ? `Account No. ${accountNumber.trim()} is already saved for IP ${duplicateAccountOwner.insuredNumber} (${duplicateAccountOwner.insuredName}). Confirm only if this is intentional (e.g. joint account).`
        : claimToSync
          ? 'Confirm updating bank details for this bill and the IP bank directory.'
          : 'Confirm saving these bank account details to the IP bank directory.',
      details: [
        { label: 'IP Number', value: cleanIp || '—' },
        { label: 'Bank Account Name', value: cleanHolder },
        { label: 'Account No.', value: accountNumber.trim() || '—' },
        { label: 'Bank', value: cleanBank || '—' },
        { label: 'IFSC', value: ifscCode.trim().toUpperCase() || '—' },
      ],
      confirmLabel: duplicateAccountOwner
        ? 'Save Anyway'
        : 'Save Bank Details',
    });
    if (!ok) return;
    setSaving(true);
    try {
      const payload = {
        insuredNumber: cleanIp,
        insuredName: insuredName.trim().toUpperCase(),
        mobileNumber: cleanMobile,
        accountHolderName: cleanHolder,
        accountNumber: accountNumber.trim(),
        bankName: cleanBank,
        branchName: cleanBranch,
        ifscCode: ifscCode.trim().toUpperCase(),
        micrCode: micrCode.replace(/\D/g, '').trim(),
      };
      if (claimToSync) {
        await updateClaimBankDetails({
          claim: claimToSync,
          bank: payload,
          actor,
        });
      } else {
        await upsertIpBankAccount(payload, actor);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(formatFriendlyError(err, 'Unable to save bank details.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-4 sm:p-6 my-6 max-h-[92dvh] overflow-y-auto">
        <div className="flex items-start justify-between gap-2 pb-3.5 border-b border-slate-200">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {existingBank || claimToSync?.accountNumber
                ? 'Edit Insured Person Bank Details'
                : 'Add Insured Person Bank Details'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Enter bank details in English only (Kannada not supported). Name
              as per Bank Account auto-fetches into Payment Annexure.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {(insuredNumber.trim() ||
          accountNumber.trim() ||
          ifscCode.trim()) && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {insuredNumber.trim() && (
              <button
                type="button"
                onClick={() => handleCopy('ip', insuredNumber)}
                className="px-2 py-1 text-[11px] font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 inline-flex items-center gap-1"
              >
                {copiedKey === 'ip' ? (
                  <Check className="w-3 h-3 text-emerald-600" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                <span>Copy IP</span>
              </button>
            )}
            {accountNumber.trim() && (
              <button
                type="button"
                onClick={() => handleCopy('acc', accountNumber)}
                className="px-2 py-1 text-[11px] font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 inline-flex items-center gap-1"
              >
                {copiedKey === 'acc' ? (
                  <Check className="w-3 h-3 text-emerald-600" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                <span>Copy A/C</span>
              </button>
            )}
            {ifscCode.trim() && (
              <button
                type="button"
                onClick={() =>
                  handleCopy('ifsc', ifscCode.trim().toUpperCase())
                }
                className="px-2 py-1 text-[11px] font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 inline-flex items-center gap-1"
              >
                {copiedKey === 'ifsc' ? (
                  <Check className="w-3 h-3 text-emerald-600" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                <span>Copy IFSC</span>
              </button>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-3.5">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-slate-700">
                  Insured Number (IP) *
                </label>
                {!existingBank && !claimToSync && ipLocked && (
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
                  disabled={Boolean(existingBank || claimToSync)}
                  readOnly={!existingBank && !claimToSync && ipLocked}
                  value={insuredNumber}
                  onChange={(e) => handleIpChange(e.target.value)}
                  maxLength={10}
                  placeholder="10-digit IP Number"
                  className={`w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg disabled:bg-slate-50 ${
                    ipLocked && !existingBank && !claimToSync
                      ? 'bg-slate-100 border-teal-600 pr-7'
                      : ''
                  }`}
                />
                {ipLocked && !existingBank && !claimToSync && (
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
                maxLength={VALIDATION_LIMITS.INSURED_NAME_MAX}
                placeholder="FULL NAME"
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
            vertical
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

          {duplicateAccountOwner && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Duplicate Account Warning: This account number is already saved
                under IP{' '}
                <strong className="font-mono">
                  {duplicateAccountOwner.insuredNumber}
                </strong>{' '}
                ({duplicateAccountOwner.insuredName}).
              </span>
            </div>
          )}

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Bank Details'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
