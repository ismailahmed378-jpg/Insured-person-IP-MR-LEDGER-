import React from 'react';
import { VALIDATION_LIMITS } from '../types/claims';
import { NudiInput } from './NudiInput';

interface BankSelectorFieldsProps {
  accountNumber: string;
  bankName: string;
  branchName: string;
  ifscCode: string;
  micrCode: string;
  onChange: (patch: {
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
  const gridCols = vertical
    ? 'grid-cols-1'
    : compact
      ? 'grid-cols-1 sm:grid-cols-2'
      : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';

  return (
    <div className={`grid ${gridCols} gap-3.5`}>
      {/* 1. Account Number */}
      <div>
        <label className="block text-xs font-medium text-slate-700 mb-1">
          Account Number {required && '*'}
        </label>
        <input
          type="text"
          required={required}
          value={accountNumber}
          onChange={(e) => onChange({ accountNumber: e.target.value })}
          placeholder="Bank Account Number"
          maxLength={VALIDATION_LIMITS.ACCOUNT_MAX}
          className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
        />
      </div>

      {/* 2. Bank Name */}
      <div>
        <label className="block text-xs font-medium text-slate-700 mb-1">
          Bank Name {required && '*'}
        </label>
        <NudiInput
          type="text"
          required={required}
          value={bankName}
          onValueChange={(val) => onChange({ bankName: val })}
          placeholder="Enter Bank Name"
          maxLength={VALIDATION_LIMITS.BANK_NAME_MAX}
          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
        />
      </div>

      {/* 3. Branch Name */}
      <div>
        <label className="block text-xs font-medium text-slate-700 mb-1">
          Branch Name {required && '*'}
        </label>
        <NudiInput
          type="text"
          required={required}
          value={branchName}
          onValueChange={(val) => onChange({ branchName: val })}
          placeholder="Enter Branch Name"
          maxLength={VALIDATION_LIMITS.BRANCH_NAME_MAX}
          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
        />
      </div>

      {/* 4. MICR Code */}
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
          className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
        />
      </div>

      {/* 5. IFSC Code */}
      <div>
        <label className="block text-xs font-medium text-slate-700 mb-1">
          IFSC Code {required && '*'}
        </label>
        <input
          type="text"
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
          className="w-full px-3 py-2 text-xs font-mono uppercase border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
        />
      </div>
    </div>
  );
};
