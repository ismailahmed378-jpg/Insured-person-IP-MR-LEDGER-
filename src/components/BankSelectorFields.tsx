import React, { useState } from 'react';
import { VALIDATION_LIMITS } from '../types/claims';
import {
  isValidIfsc,
  isValidMicr9,
  sanitizeEnglishBankText,
} from '../utils/ledgerStore';

interface BankSelectorFieldsProps {
  accountHolderName: string;
  accountNumber: string;
  bankName: string;
  branchName: string;
  ifscCode: string;
  micrCode: string;
  onChange: (patch: {
    accountHolderName?: string;
    accountNumber?: string;
    bankName?: string;
    branchName?: string;
    ifscCode?: string;
    micrCode?: string;
  }) => void;
  required?: boolean;
  compact?: boolean;
  vertical?: boolean;
}

export const BankSelectorFields: React.FC<BankSelectorFieldsProps> = ({
  accountHolderName,
  accountNumber,
  bankName,
  branchName,
  ifscCode,
  micrCode,
  onChange,
  required = false,
  compact = false,
  vertical = false,
}) => {
  const [nonEnglishWarn, setNonEnglishWarn] = useState<string | null>(null);

  const handleEnglishField = (
    field: 'accountHolderName' | 'bankName' | 'branchName',
    raw: string,
    maxLen: number
  ) => {
    const { value, strippedNonEnglish } = sanitizeEnglishBankText(raw, maxLen);
    if (strippedNonEnglish) {
      setNonEnglishWarn(
        'English letters only — Kannada characters are not supported in bank details.'
      );
    } else if (nonEnglishWarn) {
      setNonEnglishWarn(null);
    }
    onChange({ [field]: value });
  };

  const trimmedIfsc = ifscCode.trim().toUpperCase();
  const showIfscWarn = trimmedIfsc.length > 0 && !isValidIfsc(trimmedIfsc);
  const trimmedMicr = micrCode.trim();
  const showMicrWarn = trimmedMicr.length > 0 && !isValidMicr9(trimmedMicr);

  const gridCols = vertical
    ? 'grid-cols-1'
    : compact
      ? 'grid-cols-1 sm:grid-cols-2'
      : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';

  return (
    <div className="space-y-3">
      <div className={`grid ${gridCols} gap-3.5`}>
        {/* 1. Name as per Bank Account (English only, never auto-filled from IP Name) */}
        <div className={vertical ? '' : 'sm:col-span-2 lg:col-span-3'}>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Name as per Bank Account {required && '*'}
          </label>
          <input
            type="text"
            lang="en"
            required={required}
            value={accountHolderName}
            onChange={(e) =>
              handleEnglishField(
                'accountHolderName',
                e.target.value,
                VALIDATION_LIMITS.ACCOUNT_HOLDER_MAX
              )
            }
            placeholder="EXACT NAME ON BANK PASSBOOK (ENGLISH ONLY)"
            maxLength={VALIDATION_LIMITS.ACCOUNT_HOLDER_MAX}
            className="w-full px-3 py-2 text-xs uppercase border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
          />
          <p className="mt-1 text-[11px] text-slate-500">
            Enter the exact bank passbook name in English (Kannada not
            supported). Used automatically in Payment Annexure.
          </p>
        </div>

        {/* 2. Account Number */}
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Account Number {required && '*'}
          </label>
          <input
            type="text"
            inputMode="numeric"
            required={required}
            value={accountNumber}
            onChange={(e) =>
              onChange({
                accountNumber: e.target.value.replace(/[^A-Za-z0-9]/g, ''),
              })
            }
            placeholder="Bank Account Number"
            maxLength={VALIDATION_LIMITS.ACCOUNT_MAX}
            className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
          />
        </div>

        {/* 3. Bank Name (English only) */}
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Bank Name {required && '*'}
          </label>
          <input
            type="text"
            lang="en"
            required={required}
            value={bankName}
            onChange={(e) =>
              handleEnglishField(
                'bankName',
                e.target.value,
                VALIDATION_LIMITS.BANK_NAME_MAX
              )
            }
            placeholder="ENTER BANK NAME (ENGLISH ONLY)"
            maxLength={VALIDATION_LIMITS.BANK_NAME_MAX}
            className="w-full px-3 py-2 text-xs uppercase border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
          />
        </div>

        {/* 4. Branch Name (English only) */}
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Branch Name {required && '*'}
          </label>
          <input
            type="text"
            lang="en"
            required={required}
            value={branchName}
            onChange={(e) =>
              handleEnglishField(
                'branchName',
                e.target.value,
                VALIDATION_LIMITS.BRANCH_NAME_MAX
              )
            }
            placeholder="ENTER BRANCH NAME (ENGLISH ONLY)"
            maxLength={VALIDATION_LIMITS.BRANCH_NAME_MAX}
            className="w-full px-3 py-2 text-xs uppercase border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
          />
        </div>

        {/* 5. MICR Code */}
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            MICR Code
          </label>
          <input
            type="text"
            inputMode="numeric"
            value={micrCode}
            onChange={(e) => {
              const digits = e.target.value
                .replace(/\D/g, '')
                .slice(0, VALIDATION_LIMITS.MICR_MAX);
              onChange({ micrCode: digits });
            }}
            placeholder="9-digit MICR Code (optional)"
            maxLength={VALIDATION_LIMITS.MICR_MAX}
            className={`w-full px-3 py-2 text-xs font-mono border rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 ${
              showMicrWarn ? 'border-amber-400' : 'border-slate-200'
            }`}
          />
          {showMicrWarn && (
            <p className="mt-1 text-[11px] text-amber-700">
              Standard MICR code is 9 digits.
            </p>
          )}
        </div>

        {/* 6. IFSC Code */}
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            IFSC Code {required && '*'}
          </label>
          <input
            type="text"
            lang="en"
            required={required}
            value={ifscCode}
            onChange={(e) => {
              const upper = e.target.value
                .toUpperCase()
                .replace(/[^A-Z0-9]/g, '')
                .slice(0, VALIDATION_LIMITS.IFSC_MAX);
              onChange({ ifscCode: upper });
            }}
            placeholder="e.g. SBIN0040559"
            maxLength={VALIDATION_LIMITS.IFSC_MAX}
            className={`w-full px-3 py-2 text-xs font-mono uppercase border rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 ${
              showIfscWarn ? 'border-amber-400' : 'border-slate-200'
            }`}
          />
          {showIfscWarn && (
            <p className="mt-1 text-[11px] text-amber-700">
              Standard IFSC format is 11 characters (e.g. SBIN0040559).
            </p>
          )}
        </div>
      </div>

      {nonEnglishWarn && (
        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
          {nonEnglishWarn}
        </p>
      )}
    </div>
  );
};
