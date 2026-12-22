import React, { useState } from 'react';
import { Lock, Unlock, X } from 'lucide-react';
import { useConfirm } from '../contexts/ConfirmContext';
import { formatFriendlyError } from '../lib/firebase';
import {
  updateClaimBankDetails,
  upsertIpBankAccount,
} from '../services/claimsService';
import {
  IpBankAccount,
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
    (existingBank?.mobileNumber || initialMobile).replace(/\D/g, '').slice(0, 10)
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
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    if (!existingBank && !claimToSync && !/^\d{10}$/.test(cleanIp)) {
      setError('Please enter a mandatory 10-digit Insured Number (IP).');
      return;
    }
    if (!/^\d{10}$/.test(cleanMobile)) {
      setError('Please enter a mandatory 10-digit Mobile Number.');
      return;
    }
    const ok = await confirmAction({
      tone: 'save',
      title: 'Save Bank Details?',
      message: claimToSync
        ? 'Confirm updating bank details for this bill and the IP bank directory.'
        : 'Confirm saving these bank account details to the IP bank directory.',
      details: [
        { label: 'IP Number', value: cleanIp || '—' },
        { label: 'Account No.', value: accountNumber.trim() || '—' },
        { label: 'Bank', value: bankName.trim() || '—' },
        { label: 'IFSC', value: ifscCode.trim().toUpperCase() || '—' },
      ],
      confirmLabel: 'Save Bank Details',
    });
    if (!ok) return;
    setSaving(true);
    try {
      const payload = {
        insuredNumber: cleanIp,
        insuredName: insuredName.trim(),
        mobileNumber: cleanMobile,
        accountNumber: accountNumber.trim(),
        bankName: bankName.trim(),
        branchName: branchName.trim(),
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
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-6 my-8">
        <div className="flex items-center justify-between pb-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {existingBank || claimToSync?.accountNumber
                ? 'Edit Insured Person Bank Details'
                : 'Add Insured Person Bank Details'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Enter Account Number, Bank, Branch, MICR &amp; IFSC details manually
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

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
