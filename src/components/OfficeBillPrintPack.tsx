import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  amountToWordsEn,
  amountToWordsKn,
  ATTENDANCE_CODES,
  DoctorSalaryMonthRow,
  formatFullMemoRefEn,
  formatFullMemoRefKn,
  formatRsOffice,
  getMonthLabelEn,
  getMonthLabelKn,
  isDateRangePeriodText,
  isDoctorSalaryCategory,
  OfficeBillRecord,
  parseMonthKeysJson,
  parseSalaryRowsJson,
} from '../types/officeBills';
import { useNudi } from '../contexts/NudiContext';
import { getCatalogOverride } from '../utils/languageCatalog';
import { UiLanguage } from '../utils/nudiKannada';
import { attachSafePrintCleanup, setTempPrintTitle } from '../utils/printLayout';
import { OfficeLetterhead } from './OfficeLetterhead';

export type OfficePrintMode =
  | 'two_copies' // Default: Copy 1/2 Payment Copy + Copy 2/2 Office Copy
  | 'copy_payment' // Reprint only Copy 1/2 Payment Copy
  | 'copy_office' // Reprint only Copy 2/2 Office Copy
  | 'full_packet' // Optional (Option B): 3 Full Sets + 2 Extra Office Memorandums
  | 'single_memo'
  | 'single_annexure'
  | 'single_attendance';

type OfficeCopyRole = 'payment' | 'office';

const CopyBadgeStrip: React.FC<{ copyRole?: OfficeCopyRole; lang: UiLanguage }> = ({
  copyRole,
  lang,
}) => {
  if (!copyRole) return null;
  const isPayment = copyRole === 'payment';
  const isKn = lang === 'kn';
  const isBoth = lang === 'both';
  const labelEn = isPayment ? 'COPY 1/2 · PAYMENT COPY' : 'COPY 2/2 · OFFICE COPY';
  const labelKn = isPayment ? 'ಪ್ರತಿ 1/2 · ಪಾವತಿ ಪ್ರತಿ' : 'ಪ್ರತಿ 2/2 · ಕಚೇರಿ ಪ್ರತಿ';
  return (
    <div className="flex justify-end mb-1.5">
      <span
        className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide border rounded ${
          isPayment
            ? 'border-teal-700 bg-teal-50 text-teal-900'
            : 'border-slate-700 bg-slate-100 text-slate-900'
        }`}
      >
        {isKn ? labelKn : isBoth ? `${labelEn} / ${labelKn}` : labelEn}
      </span>
    </div>
  );
};

interface OfficeBillPrintPackProps {
  bill: OfficeBillRecord;
  lang: UiLanguage;
  mode: OfficePrintMode;
  includeLetterhead: boolean;
  onClose?: () => void;
  previewOnly?: boolean;
  manualPrint?: boolean;
}

const LetterheadSlot: React.FC<{ includeLetterhead: boolean; lang: UiLanguage }> = ({
  includeLetterhead,
  lang,
}) => {
  if (!includeLetterhead) {
    return (
      <div
        className="w-full"
        style={{ height: '26mm' }}
        aria-label="Blank space for pre-printed letterhead"
      />
    );
  }
  return (
    <div className="mb-2.5 pb-2 border-b-2 border-slate-800">
      <OfficeLetterhead compact lang={lang} />
    </div>
  );
};

const MemoRefAndDate: React.FC<{ bill: OfficeBillRecord; lang: UiLanguage }> = ({
  bill,
  lang,
}) => {
  const isKn = lang === 'kn';
  const isBoth = lang === 'both';
  return (
    <div className="flex items-start justify-between gap-4 text-xs font-semibold text-slate-900 mb-3">
      <div>
        <div>{isKn ? formatFullMemoRefKn(bill.memoNumber) : formatFullMemoRefEn(bill.memoNumber)}</div>
        {isBoth && (
          <div className="text-[11px] text-slate-600 font-normal">
            {formatFullMemoRefKn(bill.memoNumber)}
          </div>
        )}
      </div>
      <div className="text-right tabular-nums whitespace-nowrap">
        <div>
          {isKn ? `ದಿನಾಂಕ: ${bill.billDate}` : isBoth ? `Date / ದಿನಾಂಕ: ${bill.billDate}` : `Date: ${bill.billDate}`}
        </div>
      </div>
    </div>
  );
};

const AddresseeBlock: React.FC<{ lang: UiLanguage }> = ({ lang }) => {
  const isKn = lang === 'kn';
  const isBoth = lang === 'both';
  return (
    <div className="text-xs leading-snug text-slate-900 mb-3">
      <p className="font-semibold">{isKn ? 'ಗೆ,' : isBoth ? 'To / ಗೆ,' : 'To,'}</p>
      <div className="pl-5 mt-0.5 space-y-0.5">
        <p className="font-semibold">
          {isKn ? 'ವೈದ್ಯಕೀಯ ಅಧೀಕ್ಷಕರು' : isBoth ? 'The Medical Superintendent / ವೈದ್ಯಕೀಯ ಅಧೀಕ್ಷಕರು' : 'The Medical Superintendent'}
        </p>
        <p>{isKn ? 'ಕಾ.ರಾ.ವಿ. ಆಸ್ಪತ್ರೆ' : isBoth ? 'ESI Hospital / ಕಾ.ರಾ.ವಿ. ಆಸ್ಪತ್ರೆ' : 'ESI Hospital'}</p>
        <p>{isKn ? 'ಮೈಸೂರು.' : isBoth ? 'Mysuru. / ಮೈಸೂರು.' : 'Mysuru.'}</p>
      </div>
      <p className="mt-2 font-semibold">{isKn ? 'ಮಾನ್ಯರೇ,' : isBoth ? 'Sir / ಮಾನ್ಯರೇ,' : 'Sir,'}</p>
    </div>
  );
};

const OfficerSignatureBlock: React.FC<{ lang: UiLanguage; showCopyTo?: boolean }> = ({
  lang,
  showCopyTo = true,
}) => {
  const { langOverrides, wordRules } = useNudi();
  const isKn = lang === 'kn';
  const isBoth = lang === 'both';
  const amoEn = getCatalogOverride(
    langOverrides,
    'officeBills.amoOfficer',
    'en',
    'Administrative Insurance Medical Officer,',
    wordRules
  );
  const amoKn = getCatalogOverride(
    langOverrides,
    'officeBills.amoOfficer',
    'kn',
    'ಆಡಳಿತ ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿ,',
    wordRules
  );
  const clinicEn = getCatalogOverride(
    langOverrides,
    'officeBills.clinicLine',
    'en',
    'ESI Dispensary, Belawadi, Mysuru.',
    wordRules
  );
  const clinicKn = getCatalogOverride(
    langOverrides,
    'officeBills.clinicLine',
    'kn',
    'ಕಾ.ರಾ.ವಿ. ಚಿಕಿತ್ಸಾಲಯ, ಬೆಳವಾಡಿ, ಮೈಸೂರು.',
    wordRules
  );
  const copyEn = getCatalogOverride(
    langOverrides,
    'officeBills.copyToTitle',
    'en',
    'Copy to:',
    wordRules
  );
  const copyKn = getCatalogOverride(
    langOverrides,
    'officeBills.copyToTitle',
    'kn',
    'ಪ್ರತಿಯನ್ನು:',
    wordRules
  );
  const officeCopyEn = getCatalogOverride(
    langOverrides,
    'officeBills.officeCopyLine',
    'en',
    '1. Office Copy.',
    wordRules
  );
  const officeCopyKn = getCatalogOverride(
    langOverrides,
    'officeBills.officeCopyLine',
    'kn',
    '1. ಕಚೇರಿ ಪ್ರತಿ.',
    wordRules
  );
  return (
    <div className="mt-8 office-keep-together">
      <div className="flex justify-end">
        <div className="text-center text-xs leading-snug text-slate-900 min-w-[210px]">
          <div className="h-9" />
          <p className="font-semibold">{isKn ? amoKn : amoEn}</p>
          {isBoth && <p className="text-[11px] font-semibold">{amoKn}</p>}
          <p>{isKn ? clinicKn : clinicEn}</p>
          {isBoth && <p className="text-[11px]">{clinicKn}</p>}
        </div>
      </div>
      {showCopyTo && (
        <div className="mt-4 text-xs text-slate-800">
          <p className="font-semibold underline">
            {isKn ? copyKn : isBoth ? `${copyEn.replace(/:-?$/, '')} / ${copyKn}` : copyEn}
          </p>
          <p className="pl-4 mt-0.5">
            {isKn ? officeCopyKn : isBoth ? `${officeCopyEn.replace(/\.$/, '')} / ${officeCopyKn}` : officeCopyEn}
          </p>
        </div>
      )}
    </div>
  );
};

const AnnexureVerifiedSignatures: React.FC<{ lang: UiLanguage }> = ({ lang }) => {
  const { langOverrides, wordRules } = useNudi();
  const isKn = lang === 'kn';
  const isBoth = lang === 'both';
  const verifiedEn = getCatalogOverride(
    langOverrides,
    'officeBills.verifiedText',
    'en',
    '* Certified that the above Beneficiary Name, Bank Name, Account Number, and IFSC Code are verified and correct.',
    wordRules
  );
  const verifiedKn = getCatalogOverride(
    langOverrides,
    'officeBills.verifiedText',
    'kn',
    '* ಮೇಲೆ ನಮೂದಿಸಿರುವ ಫಲಾನುಭವಿಯ ಹೆಸರು, ಬ್ಯಾಂಕ್ ಹೆಸರು, ಬ್ಯಾಂಕ್ ಖಾತೆ ಸಂಖ್ಯೆ, IFSC ಕೋಡ್ ಸರಿ ಇದೆ ಎಂದು ದೃಢೀಕರಿಸಲಾಗಿದೆ.',
    wordRules
  );
  const clerkEn = getCatalogOverride(
    langOverrides,
    'officeBills.clerkSign',
    'en',
    'Clerical Staff Signature',
    wordRules
  );
  const clerkKn = getCatalogOverride(
    langOverrides,
    'officeBills.clerkSign',
    'kn',
    'ಲಿಪಿಕ ನೌಕರರ ಸಹಿ',
    wordRules
  );
  const imoEn = getCatalogOverride(
    langOverrides,
    'officeBills.imoSign',
    'en',
    'Insurance Medical Officer',
    wordRules
  );
  const imoKn = getCatalogOverride(
    langOverrides,
    'officeBills.imoSign',
    'kn',
    'ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿ ಸಹಿ',
    wordRules
  );
  return (
    <div className="office-keep-together mt-2.5">
      <p className="text-xs font-medium text-slate-900 leading-snug">
        {isKn ? verifiedKn : isBoth ? `${verifiedEn} / ${verifiedKn}` : verifiedEn}
      </p>
      <div className="mt-8 flex items-end justify-between text-xs font-semibold text-slate-900 px-2">
        <div className="text-center">
          <div className="h-8" />
          <p>{isKn ? clerkKn : isBoth ? `${clerkEn} / ${clerkKn}` : clerkEn}</p>
        </div>
        <div className="text-center">
          <div className="h-8" />
          <p>{isKn ? imoKn : isBoth ? `${imoEn} / ${imoKn}` : imoEn}</p>
        </div>
      </div>
    </div>
  );
};

const AttendanceSheetPage: React.FC<{
  bill: OfficeBillRecord;
  row: DoctorSalaryMonthRow;
  lang: UiLanguage;
  includeLetterhead: boolean;
  copyRole?: OfficeCopyRole;
}> = ({ bill, row, lang, includeLetterhead, copyRole }) => {
  const isKn = lang === 'kn';
  const isBoth = lang === 'both';
  const monthLabel = isKn
    ? getMonthLabelKn(row.monthKey)
    : isBoth
      ? `${getMonthLabelEn(row.monthKey)} (${getMonthLabelKn(row.monthKey)})`
      : getMonthLabelEn(row.monthKey);

  const shortForCode = (code: string) => {
    const found = ATTENDANCE_CODES.find((c) => c.code === code);
    if (!found) return '';
    return isKn || isBoth ? found.shortKn : found.shortEn;
  };

  const dayNumbers = Array.from({ length: row.daysInMonth }, (_, i) => i + 1);

  return (
    <div className="office-print-page office-print-landscape p-3 sm:p-5 bg-white text-slate-900 border border-slate-200 rounded-xl print:border-0 print:rounded-none print:p-0">
      <CopyBadgeStrip copyRole={copyRole} lang={lang} />
      <LetterheadSlot includeLetterhead={includeLetterhead} lang={lang} />
      <p className="text-center text-xs font-bold mb-2 leading-snug">
        {isKn
          ? `ಗುತ್ತಿಗೆ ಆಧಾರಿತ ಸೇವೆಯಲ್ಲಿ ನೇಮಕಾತಿ ಹೊಂದಿರುವ ವೈದ್ಯಾಧಿಕಾರಿಗಳು, ಕಾ.ರಾ.ವಿ. ಚಿಕಿತ್ಸಾಲಯ, ಬೆಳವಾಡಿ, ಮೈಸೂರು ಇಲ್ಲಿ ${monthLabel} ತಿಂಗಳಿನಲ್ಲಿ ಕರ್ತವ್ಯ ನಿರ್ವಹಿಸಿದ ವಿವರಣಾ ಪಟ್ಟಿ`
          : isBoth
            ? `Duty Attendance Statement of Contract Medical Officer, ESI Dispensary, Belawadi, Mysuru for ${monthLabel} / ಗುತ್ತಿಗೆ ಆಧಾರಿತ ವೈದ್ಯಾಧಿಕಾರಿಗಳ ${getMonthLabelKn(row.monthKey)} ತಿಂಗಳ ಕರ್ತವ್ಯ ವಿವರಣಾ ಪಟ್ಟಿ`
            : `Duty Attendance Statement of Contract Medical Officer, ESI Dispensary, Belawadi, Mysuru for the month of ${monthLabel}`}
      </p>

      <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full min-w-[780px] print:min-w-0 border-collapse border border-slate-900 text-[9.5px]">
          <thead>
            <tr className="bg-slate-100">
              <th rowSpan={2} className="border border-slate-900 px-1 py-1 text-center w-[30px]">
                {isKn ? 'ಕ್ರ.ಸಂ.' : isBoth ? 'Sl. / ಕ್ರ.ಸಂ.' : 'Sl.'}
              </th>
              <th rowSpan={2} className="border border-slate-900 px-1.5 py-1 text-left w-[112px]">
                {isKn ? 'ಗುತ್ತಿಗೆ ವೈದ್ಯಾಧಿಕಾರಿಗಳ ಹೆಸರು' : isBoth ? 'Doctor Name / ಹೆಸರು' : 'Contract Doctor Name'}
              </th>
              <th rowSpan={2} className="border border-slate-900 px-1 py-1 text-center w-[66px]">
                {isKn ? 'ತಿಂಗಳು' : isBoth ? 'Month / ತಿಂಗಳು' : 'Month'}
              </th>
              <th colSpan={dayNumbers.length} className="border border-slate-900 py-0.5 text-center">
                {isKn ? 'ತಾರೀಖು' : isBoth ? 'Date / ತಾರೀಖು' : 'Date'}
              </th>
              <th rowSpan={2} className="border border-slate-900 px-1 py-1 text-center w-[58px]">
                {isKn ? 'ಆಯಾ ಮಾಹೆಯಲ್ಲಿ ಕರ್ತವ್ಯ ನಿರ್ವಹಿಸಿದ ಒಟ್ಟು ದಿನಗಳು' : isBoth ? 'Paid Days / ಒಟ್ಟು' : 'Total Paid Days'}
              </th>
            </tr>
            <tr className="bg-slate-50">
              {dayNumbers.map((d) => (
                <th key={d} className="border border-slate-900 px-0.5 py-0.5 text-center font-mono text-[9px] office-day-cell">
                  {String(d).padStart(2, '0')}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="border border-slate-900 px-1 py-2 text-center font-semibold">1</td>
              <td className="border border-slate-900 px-1.5 py-2 font-semibold leading-snug">
                {isKn ? bill.payeeNameKn || bill.payeeNameEn : isBoth ? (
                  <>
                    <div>{bill.payeeNameEn}</div>
                    {bill.payeeNameKn && <div className="text-[9.5px] font-medium text-slate-700">{bill.payeeNameKn}</div>}
                  </>
                ) : bill.payeeNameEn}
              </td>
              <td className="border border-slate-900 px-1 py-2 text-center leading-snug">
                {isKn ? getMonthLabelKn(row.monthKey) : isBoth ? (
                  <>
                    <div>{getMonthLabelEn(row.monthKey)}</div>
                    <div className="text-[9.5px] text-slate-700">{getMonthLabelKn(row.monthKey)}</div>
                  </>
                ) : getMonthLabelEn(row.monthKey)}
              </td>
              {dayNumbers.map((d) => {
                const key = String(d).padStart(2, '0');
                const code = row.daysMap[key] || 'P';
                return (
                  <td
                    key={d}
                    className={`border border-slate-900 px-0.5 py-2 text-center font-semibold text-[8.5px] leading-none whitespace-nowrap office-day-cell ${
                      code === 'A'
                        ? 'bg-rose-100 text-rose-900'
                        : code === 'ML'
                          ? 'bg-purple-100 text-purple-900'
                          : ''
                    }`}
                  >
                    {shortForCode(code)}
                  </td>
                );
              })}
              <td className="border border-slate-900 px-1 py-2 text-center font-bold font-mono text-[11px] whitespace-nowrap">
                {row.paidDays} / {row.daysInMonth}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex flex-wrap items-end justify-between gap-4 text-[11px]">
        <div className="space-y-0.5">
          {ATTENDANCE_CODES.map((c) => (
            <p key={c.code}>
              <span className="font-bold">{isKn || isBoth ? c.shortKn : c.shortEn}</span> ={' '}
              {isKn ? c.labelKn : isBoth ? `${c.labelEn} / ${c.labelKn}` : c.labelEn}
            </p>
          ))}
          <p className="mt-1 text-[11px] text-slate-700">
            {isKn
              ? `ಸಾರಾಂಶ: ಹಾಜರಿ=${row.presentCount}, ಗೈ.ಹಾ.=${row.absentCount} (ಕಡಿತ), ಸಾ.ರ.=${row.clCount}, ಅನು=${row.permCount}, ML=${row.mlCount} → ಪಾವತಿ ದಿನಗಳು=${row.paidDays}`
              : isBoth
                ? `Summary: Present=${row.presentCount}, Absent=${row.absentCount} (deducted), CL=${row.clCount}, Perm=${row.permCount}, ML=${row.mlCount} → Paid Days=${row.paidDays} / ಸಾರಾಂಶ: ಹಾಜರಿ=${row.presentCount}, ಗೈ.ಹಾ.=${row.absentCount} (ಕಡಿತ), ಸಾ.ರ.=${row.clCount}, ಅನು=${row.permCount}, ML=${row.mlCount} → ಪಾವತಿ ದಿನಗಳು=${row.paidDays}`
                : `Summary: Present=${row.presentCount}, Absent=${row.absentCount} (deducted), CL=${row.clCount}, Perm=${row.permCount}, ML=${row.mlCount} → Paid Days=${row.paidDays}`}
          </p>
        </div>
        <div className="text-center font-semibold min-w-[210px]">
          <div className="h-9" />
          <p>{isKn ? 'ಆಡಳಿತ ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿ,' : 'Administrative Insurance Medical Officer,'}</p>
          {isBoth && <p className="text-[10px]">ಆಡಳಿತ ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿ,</p>}
          <p>{isKn ? 'ಕಾ.ರಾ.ವಿ. ಚಿಕಿತ್ಸಾಲಯ, ಬೆಳವಾಡಿ, ಮೈಸೂರು.' : 'ESI Dispensary, Belawadi, Mysuru.'}</p>
          {isBoth && <p className="text-[10px]">ಕಾ.ರಾ.ವಿ. ಚಿಕಿತ್ಸಾಲಯ, ಬೆಳವಾಡಿ, ಮೈಸೂರು.</p>}
        </div>
      </div>
    </div>
  );
};

const CashReceiptCertificateAnnexurePage: React.FC<{
  bill: OfficeBillRecord;
  salaryRows: DoctorSalaryMonthRow[];
  lang: UiLanguage;
  copyRole?: OfficeCopyRole;
}> = ({ bill, salaryRows, lang, copyRole }) => {
  const isKn = lang === 'kn';
  const isBoth = lang === 'both';
  const fixedMonthly =
    salaryRows.length > 0 ? salaryRows[0].fixedSalary : bill.grossAmount;
  const periodTextKn = bill.periodLabelKn || bill.periodLabelEn;
  const periodTextEn = bill.periodLabelEn || bill.periodLabelKn;

  return (
    <div className="office-print-page office-print-portrait p-4 sm:p-6 bg-white text-slate-900 border border-slate-200 rounded-xl print:border-0 print:rounded-none print:p-0">
      <CopyBadgeStrip copyRole={copyRole} lang={lang} />
      <h2 className="text-center text-sm font-bold underline mb-3">
        {isKn ? 'ಹಣ ಸಂದಾಯ ರಸೀದಿ' : isBoth ? 'CASH RECEIPT / ಹಣ ಸಂದಾಯ ರಸೀದಿ' : 'CASH RECEIPT'}
      </h2>

      {(isKn || isBoth) && (
        <p className="text-xs leading-relaxed text-justify indent-8 mb-2">
          {bill.payeeNameKn || bill.payeeNameEn}{' '}
          {bill.category === 'rural_doctor_salary'
            ? 'ಗ್ರಾಮೀಣ ವೈದ್ಯಾಧಿಕಾರಿಗಳು'
            : 'ಗುತ್ತಿಗೆ ಆಧಾರದ ವೈದ್ಯಾಧಿಕಾರಿಗಳು'}
          , ಕಾ.ರಾ.ವಿ. ಚಿಕಿತ್ಸಾಲಯ, ಬೆಳವಾಡಿ, ಮೈಸೂರು ಇಲ್ಲಿ{' '}
          {bill.category === 'rural_doctor_salary' ? 'ಕರ್ತವ್ಯ ನಿರ್ವಹಿಸುತ್ತಿದ್ದು, ಇವರಿಗೆ ' : 'ಗುತ್ತಿಗೆ ಆಧಾರದ ಮೇರೆಗೆ ಕರ್ತವ್ಯ ನಿರ್ವಹಿಸುತ್ತಿದ್ದು, ಇವರಿಗೆ '}
          {bill.referenceOrderKn?.trim() ? (
            <>
              <span className="font-bold underline">{bill.referenceOrderKn.trim()}</span> ರಂತೆ{' '}
            </>
          ) : null}
          ತಿಂಗಳಿಗೆ ರೂ.{' '}
          <span className="font-bold font-mono">{formatRsOffice(fixedMonthly)}</span>/- ಗಳ ಸಂಚಿತ ಮೊತ್ತದಂತೆ ಕರ್ತವ್ಯ ನಿರ್ವಹಿಸಿದ ದಿನಗಳಿಗೆ ಅನ್ವಯಿಸುವ ವೇತನ. ಅದರಂತೆ ಇವರಿಗೆ{' '}
          <span className="font-semibold">{periodTextKn}</span> {salaryRows.length > 1 ? 'ತಿಂಗಳುಗಳಲ್ಲಿ' : 'ತಿಂಗಳಲ್ಲಿ'} ಕರ್ತವ್ಯ ನಿರ್ವಹಿಸಿದ ದಿನಗಳಿಗನುಗುಣವಾಗಿ ಒಟ್ಟು (Gross) ರೂ.{' '}
          <span className="font-bold font-mono">{formatRsOffice(bill.grossAmount)}</span>/- ({amountToWordsKn(bill.grossAmount)}) — ಕಡಿತಗೊಳಿಸಿದ ವೃತ್ತಿ ತೆರಿಗೆ (PT) ರೂ.{' '}
          <span className="font-bold font-mono">{formatRsOffice(bill.ptDeduction)}</span>/- — ನಿವ್ವಳ ಪಾವತಿ ಮೊತ್ತ (Net) ರೂ.{' '}
          <span className="font-bold font-mono">{formatRsOffice(bill.netAmount)}</span>/- ({amountToWordsKn(bill.netAmount)}) ಗಳನ್ನು ಡ್ರಾ ಮಾಡಲಾಗಿದೆ.
        </p>
      )}
      {(!isKn || isBoth) && (
        <p className={`text-xs leading-relaxed text-justify indent-8 mb-2 ${isBoth ? 'text-slate-700' : ''}`}>
          {bill.payeeNameEn},{' '}
          {bill.category === 'rural_doctor_salary'
            ? 'Rural Medical Officer working at ESI Dispensary, Belawadi, Mysuru, is eligible for consolidated remuneration of Rs. '
            : 'Contract Medical Officer working on contract basis at ESI Dispensary, Belawadi, Mysuru, is eligible for consolidated remuneration of Rs. '}
          <span className="font-bold font-mono">{formatRsOffice(fixedMonthly)}</span>/- per month
          {(bill.referenceOrderEn?.trim() || bill.referenceOrderKn?.trim()) ? (
            <>
              {' '}as per{' '}
              <span className="font-bold underline">{bill.referenceOrderEn?.trim() || bill.referenceOrderKn?.trim()}</span>
            </>
          ) : null}
          . Accordingly, for duty performed during{' '}
          <span className="font-semibold">{periodTextEn}</span>, Gross Amount Rs.{' '}
          <span className="font-bold font-mono">{formatRsOffice(bill.grossAmount)}</span>/- ({amountToWordsEn(bill.grossAmount)}), less Professional Tax (PT) Rs.{' '}
          <span className="font-bold font-mono">{formatRsOffice(bill.ptDeduction)}</span>/-, Net Payable Rs.{' '}
          <span className="font-bold font-mono">{formatRsOffice(bill.netAmount)}</span>/- ({amountToWordsEn(bill.netAmount)}) is drawn.
        </p>
      )}

      <div className="flex justify-end mt-2 mb-1.5">
        <div className="text-center text-[11px] leading-snug min-w-[210px]">
          <div className="h-5" />
          <p className="font-semibold">
            {isKn
              ? bill.payeeNameKn || bill.payeeNameEn
              : isBoth && bill.payeeNameKn
                ? `${bill.payeeNameEn} / ${bill.payeeNameKn}`
                : bill.payeeNameEn}
          </p>
          <p>{isKn ? 'ಗುತ್ತಿಗೆ ಆಧಾರದ ವೈದ್ಯಾಧಿಕಾರಿಗಳು' : isBoth ? 'Contract Medical Officer / ಗುತ್ತಿಗೆ ಆಧಾರದ ವೈದ್ಯಾಧಿಕಾರಿಗಳು' : 'Contract Medical Officer'}</p>
          <p>{isKn ? 'ಕಾ.ರಾ.ವಿ. ಚಿಕಿತ್ಸಾಲಯ, ಬೆಳವಾಡಿ, ಮೈಸೂರು.' : isBoth ? 'ESI Dispensary, Belawadi / ಕಾ.ರಾ.ವಿ. ಚಿಕಿತ್ಸಾಲಯ, ಬೆಳವಾಡಿ' : 'ESI Dispensary, Belawadi, Mysuru.'}</p>
        </div>
      </div>

      {/* Certifications block */}
      <div className="office-keep-together border-t border-slate-300 pt-1.5 mb-2">
        <h3 className="text-xs font-bold underline mb-1">
          {isKn ? 'ದೃಢೀಕರಣ' : isBoth ? 'CERTIFICATION / ದೃಢೀಕರಣ' : 'CERTIFICATION'}
        </h3>
        <ol className="list-decimal pl-5 space-y-0.5 text-[11px] leading-snug">
          <li>
            {isKn
              ? 'ಈ ಬಿಲ್ಲಿನ ಹಣವನ್ನು ಹಿಂದಿನ ಯಾವ ಬಿಲ್ಲಿನಲ್ಲೂ ಡ್ರಾ ಮಾಡಿರುವುದಿಲ್ಲ ಎಂದು ದೃಢೀಕರಿಸಿದೆ.'
              : isBoth
                ? 'Certified that the amount of this bill has not been drawn in any previous bill. / ಈ ಬಿಲ್ಲಿನ ಹಣವನ್ನು ಹಿಂದಿನ ಯಾವ ಬಿಲ್ಲಿನಲ್ಲೂ ಡ್ರಾ ಮಾಡಿರುವುದಿಲ್ಲ ಎಂದು ದೃಢೀಕರಿಸಿದೆ.'
                : 'Certified that the amount of this bill has not been drawn in any previous bill.'}
          </li>
          <li>
            {isKn
              ? `${bill.payeeNameKn || bill.payeeNameEn} ಗುತ್ತಿಗೆ ಆಧಾರದ ವೈದ್ಯಾಧಿಕಾರಿಗಳು, ಕಾ.ರಾ.ವಿ. ಚಿಕಿತ್ಸಾಲಯ, ಬೆಳವಾಡಿ, ಮೈಸೂರು ಇಲ್ಲಿ ಗುತ್ತಿಗೆ ಆಧಾರದ ಮೇರೆಗೆ ${periodTextKn} ರಲ್ಲಿ ಕರ್ತವ್ಯ ನಿರ್ವಹಿಸಿರುತ್ತಾರೆ ಎಂದು ದೃಢೀಕರಿಸಿದೆ.`
              : isBoth
                ? `Certified that ${bill.payeeNameEn} has worked on contract basis at ESI Dispensary, Belawadi, Mysuru during ${periodTextEn}. / ${bill.payeeNameKn || bill.payeeNameEn} ರವರು ${periodTextKn} ರಲ್ಲಿ ಕರ್ತವ್ಯ ನಿರ್ವಹಿಸಿರುತ್ತಾರೆ ಎಂದು ದೃಢೀಕರಿಸಿದೆ.`
                : `Certified that ${bill.payeeNameEn}, Contract Medical Officer, worked on contract basis at ESI Dispensary, Belawadi, Mysuru during ${periodTextEn}.`}
          </li>
        </ol>
        <div className="flex justify-end mt-1.5">
          <div className="text-center text-[11px] leading-snug min-w-[210px]">
            <div className="h-5" />
            <p className="font-semibold">
              {isKn ? 'ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿ' : isBoth ? 'Insurance Medical Officer / ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿ' : 'Insurance Medical Officer'}
            </p>
            <p>{isKn ? 'ಕಾ.ರಾ.ವಿ. ಚಿಕಿತ್ಸಾಲಯ, ಬೆಳವಾಡಿ, ಮೈಸೂರು.' : isBoth ? 'ESI Dispensary, Belawadi / ಕಾ.ರಾ.ವಿ. ಚಿಕಿತ್ಸಾಲಯ, ಬೆಳವಾಡಿ' : 'ESI Dispensary, Belawadi, Mysuru.'}</p>
          </div>
        </div>
      </div>

      {/* Annexure-1 (kept completely together!) */}
      <div className="office-keep-together border-t border-slate-300 pt-1.5">
        <h3 className="text-center text-xs font-bold mb-1">
          {isKn ? 'ಅನುಬಂಧ-1' : isBoth ? 'ANNEXURE-1 / ಅನುಬಂಧ-1' : 'ANNEXURE-1'}
        </h3>
        <div className="overflow-x-auto print:overflow-visible">
          <table className="w-full min-w-[560px] print:min-w-0 border-collapse border border-slate-900 text-[11px]">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-900 px-1 py-1 text-center w-[34px]">
                  {isKn ? 'ಕ್ರ.ಸಂ.' : isBoth ? 'Sl. / ಕ್ರ.ಸಂ.' : 'Sl.'}
                </th>
                <th className="border border-slate-900 px-1.5 py-1 text-left">
                  {isKn ? 'ಪಾವತಿ ಮಾಡಬೇಕಾಗಿರುವವರ ಹೆಸರು' : isBoth ? 'Payee Name / ಪಾವತಿದಾರರ ಹೆಸರು' : 'Payee Name'}
                </th>
                <th className="border border-slate-900 px-1.5 py-1 text-left">
                  {isKn ? 'ಬ್ಯಾಂಕ್ ಹೆಸರು' : isBoth ? 'Bank Name / ಬ್ಯಾಂಕ್ ಹೆಸರು' : 'Bank Name'}
                </th>
                <th className="border border-slate-900 px-1.5 py-1 text-center">
                  {isKn ? 'ಖಾತೆ ನಂ.' : isBoth ? 'Account No. / ಖಾತೆ ನಂ.' : 'Account No.'}
                </th>
                <th className="border border-slate-900 px-1.5 py-1 text-center">
                  IFSC CODE
                </th>
                <th className="border border-slate-900 px-1.5 py-1 text-right">
                  {isKn ? 'ಒಟ್ಟು (Gross) ರೂ.' : isBoth ? 'Gross / ಒಟ್ಟು ರೂ.' : 'Gross (Rs.)'}
                </th>
                <th className="border border-slate-900 px-1.5 py-1 text-right">
                  {isKn ? 'ವೃತ್ತಿ ತೆರಿಗೆ (PT)' : isBoth ? 'PT / ವೃ.ತೆ.' : 'PT (Rs.)'}
                </th>
                <th className="border border-slate-900 px-1.5 py-1 text-right">
                  {isKn ? 'ನಿವ್ವಳ (Net) ರೂ.' : isBoth ? 'Net / ನಿವ್ವಳ ರೂ.' : 'Net (Rs.)'}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-slate-900 px-1 py-1.5 text-center font-semibold">1</td>
                <td className="border border-slate-900 px-1.5 py-1.5 font-semibold">{bill.bankPayeeName}</td>
                <td className="border border-slate-900 px-1.5 py-1.5">{bill.bankName}</td>
                <td className="border border-slate-900 px-1.5 py-1.5 text-center font-mono whitespace-nowrap">{bill.accountNumber}</td>
                <td className="border border-slate-900 px-1.5 py-1.5 text-center font-mono whitespace-nowrap">{bill.ifscCode}</td>
                <td className="border border-slate-900 px-1.5 py-1.5 text-right font-mono font-semibold whitespace-nowrap">
                  {formatRsOffice(bill.grossAmount)}
                </td>
                <td className="border border-slate-900 px-1.5 py-1.5 text-right font-mono whitespace-nowrap">
                  {formatRsOffice(bill.ptDeduction)}
                </td>
                <td className="border border-slate-900 px-1.5 py-1.5 text-right font-mono font-bold whitespace-nowrap">
                  {formatRsOffice(bill.netAmount)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <AnnexureVerifiedSignatures lang={lang} />
      </div>
    </div>
  );
};

const StandardAnnexurePage: React.FC<{
  bill: OfficeBillRecord;
  lang: UiLanguage;
  includeLetterhead: boolean;
  copyRole?: OfficeCopyRole;
}> = ({ bill, lang, includeLetterhead, copyRole }) => {
  const isKn = lang === 'kn';
  const isBoth = lang === 'both';
  const billMonthKeys = parseMonthKeysJson(bill.monthKeysJson);
  const monthLabelEn = billMonthKeys[0] ? getMonthLabelEn(billMonthKeys[0]) : '';
  const monthLabelKn = billMonthKeys[0] ? getMonthLabelKn(billMonthKeys[0]) : '';
  const periodEn =
    bill.category === 'tds'
      ? [bill.quarterFormRef || bill.periodLabelEn, monthLabelEn].filter(Boolean).join(' · ')
      : bill.periodLabelEn || monthLabelEn || bill.periodLabelKn;
  const periodKn =
    bill.category === 'tds'
      ? [bill.quarterFormRef || bill.periodLabelKn, monthLabelKn].filter(Boolean).join(' · ')
      : bill.periodLabelKn || monthLabelKn || bill.periodLabelEn;
  const hasPeriod = Boolean(periodEn || periodKn);
  return (
    <div className="office-print-page office-print-portrait p-4 sm:p-6 bg-white text-slate-900 border border-slate-200 rounded-xl print:border-0 print:rounded-none print:p-0">
      <CopyBadgeStrip copyRole={copyRole} lang={lang} />
      <LetterheadSlot includeLetterhead={includeLetterhead} lang={lang} />
      <div className="office-keep-together mt-4">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-slate-600 mb-1.5">
          <span>
            {isKn
              ? formatFullMemoRefKn(bill.memoNumber)
              : isBoth
                ? `${formatFullMemoRefEn(bill.memoNumber)} · ${formatFullMemoRefKn(bill.memoNumber)}`
                : formatFullMemoRefEn(bill.memoNumber)}
          </span>
          <span className="whitespace-nowrap">
            {isKn ? `ದಿನಾಂಕ: ${bill.billDate}` : isBoth ? `Date / ದಿನಾಂಕ: ${bill.billDate}` : `Date: ${bill.billDate}`}
          </span>
        </div>
        {hasPeriod && (
          <p className="text-[11px] font-semibold text-slate-700 mb-2">
            {bill.category === 'tds'
              ? isKn
                ? `ಅವಧಿ: ${periodKn}`
                : isBoth
                  ? `Period / ಅವಧಿ: ${periodEn === periodKn ? periodEn : `${periodEn} / ${periodKn}`}`
                  : `Period: ${periodEn}`
              : isKn
                ? `ತಿಂಗಳು: ${periodKn}`
                : isBoth
                  ? `Billing Month / ತಿಂಗಳು: ${periodEn} / ${periodKn}`
                  : `Billing Month: ${periodEn}`}
          </p>
        )}
        <h2 className="text-center text-sm font-bold mb-3">
          {isKn ? 'ಅನುಬಂಧ-1' : isBoth ? 'ANNEXURE-1 / ಅನುಬಂಧ-1' : 'ANNEXURE-1'}
        </h2>
        <div className="overflow-x-auto print:overflow-visible">
          <table className="w-full min-w-[520px] print:min-w-0 border-collapse border border-slate-900 text-[11px]">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-900 px-2 py-2 text-center w-[46px]">
                  {isKn ? 'ಕ್ರ.ಸಂ.' : isBoth ? 'Sl. / ಕ್ರ.ಸಂ.' : 'Sl. No.'}
                </th>
                <th className="border border-slate-900 px-2 py-2 text-left">
                  {isKn ? 'ಪಾವತಿ ಮಾಡಬೇಕಾಗಿರುವವರ ಹೆಸರು' : isBoth ? 'Payee Name / ಪಾವತಿದಾರರ ಹೆಸರು' : 'Payee Name'}
                </th>
                <th className="border border-slate-900 px-2 py-2 text-left">
                  {isKn ? 'ಬ್ಯಾಂಕ್ ಹೆಸರು' : isBoth ? 'Bank Name / ಬ್ಯಾಂಕ್ ಹೆಸರು' : 'Bank Name'}
                </th>
                <th className="border border-slate-900 px-2 py-2 text-center">
                  {isKn ? 'ಖಾತೆ ನಂ.' : isBoth ? 'Account No. / ಖಾತೆ ನಂ.' : 'Account No.'}
                </th>
                <th className="border border-slate-900 px-2 py-2 text-center">
                  IFSC CODE
                </th>
                <th className="border border-slate-900 px-2 py-2 text-right">
                  {isKn ? 'ಮೊತ್ತ ರೂ.' : isBoth ? 'Amount / ಮೊತ್ತ ರೂ.' : 'Amount (Rs.)'}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-slate-900 px-2 py-3 text-center font-semibold">1</td>
                <td className="border border-slate-900 px-2 py-3 font-semibold">{bill.bankPayeeName}</td>
                <td className="border border-slate-900 px-2 py-3">{bill.bankName}</td>
                <td className="border border-slate-900 px-2 py-3 text-center font-mono whitespace-nowrap">{bill.accountNumber}</td>
                <td className="border border-slate-900 px-2 py-3 text-center font-mono whitespace-nowrap">{bill.ifscCode}</td>
                <td className="border border-slate-900 px-2 py-3 text-right font-mono font-bold whitespace-nowrap">
                  {formatRsOffice(bill.netAmount)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[11px] text-slate-700">
          {isKn
            ? `ಮೊತ್ತ ಅಕ್ಷರಗಳಲ್ಲಿ: ${amountToWordsKn(bill.netAmount)}`
            : isBoth
              ? `Amount in words: ${amountToWordsEn(bill.netAmount)} / ${amountToWordsKn(bill.netAmount)}`
              : `Amount in words: ${amountToWordsEn(bill.netAmount)}`}
        </p>
        {bill.invoiceCertified && (
          <p className="mt-3 px-2.5 py-2 border border-slate-400 bg-slate-50 text-[11px] leading-snug">
            {isKn
              ? `ದೃಢೀಕರಣ: ಈ ಬಿಲ್/ಇನ್‌ವಾಯ್ಸ್ ಸಂಖ್ಯೆ ${bill.invoiceNumber || bill.rrNumber || bill.quarterFormRef || '—'} ಮೊತ್ತ ರೂ. ${formatRsOffice(bill.netAmount)}/- ಪರಿಶೀಲಿಸಿ ಸರಿ ಇದೆ ಹಾಗೂ ಹಿಂದಿನ ಯಾವ ಬಿಲ್ಲಿನಲ್ಲೂ ಡ್ರಾ ಮಾಡಿರುವುದಿಲ್ಲ ಎಂದು ದೃಢೀಕರಿಸಲಾಗಿದೆ.`
              : isBoth
                ? `Invoice Certification: Verified Bill/Invoice ${bill.invoiceNumber || bill.rrNumber || bill.quarterFormRef || '—'} for Rs. ${formatRsOffice(bill.netAmount)}/- and not claimed earlier. / ಪರಿಶೀಲಿಸಿ ಸರಿ ಇದೆ ಹಾಗೂ ಹಿಂದಿನ ಯಾವ ಬಿಲ್ಲಿನಲ್ಲೂ ಡ್ರಾ ಮಾಡಿರುವುದಿಲ್ಲ ಎಂದು ದೃಢೀಕರಿಸಲಾಗಿದೆ.`
                : `Invoice Certification: Verified that Bill/Invoice No. ${bill.invoiceNumber || bill.rrNumber || bill.quarterFormRef || '—'} for Rs. ${formatRsOffice(bill.netAmount)}/- is correct and has not been claimed in any previous bill.`}
          </p>
        )}
        <div className="mt-4">
          <AnnexureVerifiedSignatures lang={lang} />
        </div>
      </div>
    </div>
  );
};

const OfficeMemoPage: React.FC<{
  bill: OfficeBillRecord;
  salaryRows: DoctorSalaryMonthRow[];
  lang: UiLanguage;
  includeLetterhead: boolean;
  copyRole?: OfficeCopyRole;
}> = ({ bill, salaryRows, lang, includeLetterhead, copyRole }) => {
  const isKn = lang === 'kn';
  const isBoth = lang === 'both';

  const periodKn = bill.periodLabelKn || bill.periodLabelEn;
  const periodEn = bill.periodLabelEn || bill.periodLabelKn;
  const amtWordsKn = amountToWordsKn(bill.netAmount);
  const amtWordsEn = amountToWordsEn(bill.netAmount);

  return (
    <div className="office-print-page office-print-portrait p-4 sm:p-6 bg-white text-slate-900 border border-slate-200 rounded-xl print:border-0 print:rounded-none print:p-0">
      <CopyBadgeStrip copyRole={copyRole} lang={lang} />
      <LetterheadSlot includeLetterhead={includeLetterhead} lang={lang} />
      <MemoRefAndDate bill={bill} lang={lang} />
      <AddresseeBlock lang={lang} />

      {/* Category-specific Office Memorandum body matching uploaded PDFs */}
      {isDoctorSalaryCategory(bill.category) && (() => {
        const isRural = bill.category === 'rural_doctor_salary';
        const refEn = (bill.referenceOrderEn || '').trim();
        const refKn = (bill.referenceOrderKn || '').trim();
        const hasRef = Boolean(refEn || refKn);
        return (
        <>
          <div className="text-xs mb-2 space-y-1">
            <p className="font-bold text-center">
              {isKn
                ? isRural
                  ? 'ವಿಷಯ: ಈ ಚಿಕಿತ್ಸಾಲಯದಲ್ಲಿ ಕಾರ್ಯ ನಿರ್ವಹಿಸುತ್ತಿರುವ ಗ್ರಾಮೀಣ ವೈದ್ಯಾಧಿಕಾರಿಗಳಿಗೆ ವೇತನವನ್ನು ಮಂಜೂರು ಮಾಡುವ ಬಗ್ಗೆ.'
                  : 'ವಿಷಯ: ಈ ಚಿಕಿತ್ಸಾಲಯದಲ್ಲಿ ಕಾರ್ಯ ನಿರ್ವಹಿಸುತ್ತಿರುವ ಗುತ್ತಿಗೆ ಆಧಾರಿತ ವೈದ್ಯಾಧಿಕಾರಿಗಳಿಗೆ ವೇತನವನ್ನು ಮಂಜೂರು ಮಾಡುವ ಬಗ್ಗೆ.'
                : isRural
                  ? 'Subject: Sanction of salary to Rural Medical Officer working at this dispensary.'
                  : 'Subject: Sanction of salary to Contract Medical Officer working at this dispensary.'}
            </p>
            {isBoth && (
              <p className="font-bold text-center text-[11px] text-slate-800">
                {isRural
                  ? 'ವಿಷಯ: ಈ ಚಿಕಿತ್ಸಾಲಯದಲ್ಲಿ ಕಾರ್ಯ ನಿರ್ವಹಿಸುತ್ತಿರುವ ಗ್ರಾಮೀಣ ವೈದ್ಯಾಧಿಕಾರಿಗಳಿಗೆ ವೇತನವನ್ನು ಮಂಜೂರು ಮಾಡುವ ಬಗ್ಗೆ.'
                  : 'ವಿಷಯ: ಈ ಚಿಕಿತ್ಸಾಲಯದಲ್ಲಿ ಕಾರ್ಯ ನಿರ್ವಹಿಸುತ್ತಿರುವ ಗುತ್ತಿಗೆ ಆಧಾರಿತ ವೈದ್ಯಾಧಿಕಾರಿಗಳಿಗೆ ವೇತನವನ್ನು ಮಂಜೂರು ಮಾಡುವ ಬಗ್ಗೆ.'}
              </p>
            )}
            {hasRef && (
              <p className="pl-6">
                <span className="font-semibold">{isKn ? 'ಉಲ್ಲೇಖ: ' : isBoth ? 'Ref / ಉಲ್ಲೇಖ: ' : 'Ref: '}</span>
                {isKn
                  ? refKn || refEn
                  : isBoth
                    ? [refEn, refKn].filter(Boolean).join(' / ')
                    : refEn || refKn}
              </p>
            )}
            <p className="text-center tracking-widest text-slate-600">* * *</p>
          </div>
          {(!isKn || isBoth) && (
            <p className="text-[11px] leading-snug text-justify indent-8 mb-1.5">
              {hasRef
                ? `With reference to the subject and Government notification cited above, it is requested to sanction the salary payable for duty performed during ${periodEn} to the ${isRural ? 'Rural Medical Officer' : 'Contract Medical Officer'} working at this dispensary as detailed below.`
                : `With reference to the subject cited above, it is requested to sanction the salary payable for duty performed during ${periodEn} to the ${isRural ? 'Rural Medical Officer' : 'Contract Medical Officer'} working at this dispensary as detailed below.`}
            </p>
          )}
          {(isKn || isBoth) && (
            <p className={`leading-snug text-justify indent-8 mb-2.5 ${isBoth ? 'text-[11px] text-slate-800' : 'text-xs'}`}>
              {hasRef
                ? `ಮೇಲ್ಕಂಡ ವಿಷಯಕ್ಕೆ ಸಂಬಂಧಿಸಿದಂತೆ, ಉಲ್ಲೇಖಿತ ಪತ್ರದ ಅಧಿಸೂಚನೆಯನ್ವಯ, ಈ ಚಿಕಿತ್ಸಾಲಯದಲ್ಲಿ ${isRural ? 'ಕರ್ತವ್ಯ ನಿರ್ವಹಿಸುತ್ತಿರುವ ಈ ಕೆಳಕಂಡ ಗ್ರಾಮೀಣ ವೈದ್ಯಾಧಿಕಾರಿಗಳಿಗೆ' : 'ಗುತ್ತಿಗೆ ಆಧಾರದ ಮೇರೆಗೆ ಕರ್ತವ್ಯ ನಿರ್ವಹಿಸುತ್ತಿರುವ ಈ ಕೆಳಕಂಡ ವೈದ್ಯಾಧಿಕಾರಿಗಳಿಗೆ'} ${periodKn} ${salaryRows.length > 1 ? 'ತಿಂಗಳುಗಳಲ್ಲಿ' : 'ತಿಂಗಳಲ್ಲಿ'} ಕರ್ತವ್ಯ ನಿರ್ವಹಿಸಿದ ದಿನಗಳಿಗನುಗುಣವಾಗಿ ಅನ್ವಯಿಸುವ ವೇತನವನ್ನು ಈ ಕೆಳಕಂಡಂತೆ ಮಂಜೂರು ಮಾಡಿಕೊಡಬೇಕಾಗಿ ಕೋರಿದೆ.`
                : `ಮೇಲ್ಕಂಡ ವಿಷಯಕ್ಕೆ ಸಂಬಂಧಿಸಿದಂತೆ, ಈ ಚಿಕಿತ್ಸಾಲಯದಲ್ಲಿ ${isRural ? 'ಕರ್ತವ್ಯ ನಿರ್ವಹಿಸುತ್ತಿರುವ ಈ ಕೆಳಕಂಡ ಗ್ರಾಮೀಣ ವೈದ್ಯಾಧಿಕಾರಿಗಳಿಗೆ' : 'ಗುತ್ತಿಗೆ ಆಧಾರದ ಮೇರೆಗೆ ಕರ್ತವ್ಯ ನಿರ್ವಹಿಸುತ್ತಿರುವ ಈ ಕೆಳಕಂಡ ವೈದ್ಯಾಧಿಕಾರಿಗಳಿಗೆ'} ${periodKn} ${salaryRows.length > 1 ? 'ತಿಂಗಳುಗಳಲ್ಲಿ' : 'ತಿಂಗಳಲ್ಲಿ'} ಕರ್ತವ್ಯ ನಿರ್ವಹಿಸಿದ ದಿನಗಳಿಗನುಗುಣವಾಗಿ ಅನ್ವಯಿಸುವ ವೇತನವನ್ನು ಈ ಕೆಳಕಂಡಂತೆ ಮಂಜೂರು ಮಾಡಿಕೊಡಬೇಕಾಗಿ ಕೋರಿದೆ.`}
            </p>
          )}
          <div className="overflow-x-auto print:overflow-visible">
            <table className="w-full min-w-[520px] print:min-w-0 border-collapse border border-slate-900 text-[11px]">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-900 px-1 py-1.5 text-center w-[34px]">
                  {isKn ? 'ಕ್ರ.ಸಂ.' : isBoth ? 'Sl. / ಕ್ರ.ಸಂ.' : 'Sl.'}
                </th>
                <th className="border border-slate-900 px-1.5 py-1.5 text-left">
                  {isKn
                    ? isRural ? 'ಗ್ರಾಮೀಣ ವೈದ್ಯಾಧಿಕಾರಿಗಳ ಹೆಸರು' : 'ಗುತ್ತಿಗೆ ವೈದ್ಯಾಧಿಕಾರಿಗಳ ಹೆಸರು'
                    : isBoth
                      ? 'Doctor Name / ವೈದ್ಯಾಧಿಕಾರಿ ಹೆಸರು'
                      : isRural ? 'Rural Doctor Name' : 'Contract Doctor Name'}
                </th>
                <th className="border border-slate-900 px-1.5 py-1.5 text-center">
                  {isKn ? 'ತಿಂಗಳು' : isBoth ? 'Month / ತಿಂಗಳು' : 'Month'}
                </th>
                <th className="border border-slate-900 px-1.5 py-1.5 text-center w-[66px]">
                  {isKn ? 'ಕರ್ತವ್ಯ ನಿರ್ವಹಿಸಿದ ಒಟ್ಟು ದಿನಗಳು' : isBoth ? 'Paid Days / ಒಟ್ಟು ದಿನ' : 'Paid Days'}
                </th>
                <th className="border border-slate-900 px-1.5 py-1.5 text-right">
                  {isKn
                    ? `ತಿಂಗಳಿಗೆ ರೂ. ${formatRsOffice(salaryRows[0]?.fixedSalary || 60000)}/- ಸಂಚಿತ ವೇತನ`
                    : isBoth
                      ? 'Gross / ಒಟ್ಟು ವೇತನ ರೂ.'
                      : 'Gross Salary (Rs.)'}
                </th>
                <th className="border border-slate-900 px-1.5 py-1.5 text-right">
                  {isKn ? 'ಕಡಿತಗೊಳಿಸಿದ ವೃತ್ತಿ ತೆರಿಗೆ ಮೊತ್ತ ರೂ.' : isBoth ? 'PT / ವೃತ್ತಿ ತೆರಿಗೆ ರೂ.' : 'PT Deducted (Rs.)'}
                </th>
                <th className="border border-slate-900 px-1.5 py-1.5 text-right">
                  {isKn ? 'ನಿವ್ವಳ ಮೊತ್ತ ರೂ.' : isBoth ? 'Net / ನಿವ್ವಳ ಮೊತ್ತ ರೂ.' : 'Net Amount (Rs.)'}
                </th>
              </tr>
            </thead>
            <tbody>
              {salaryRows.map((r, idx) => (
                <tr key={r.monthKey}>
                  {idx === 0 && (
                    <>
                      <td
                        rowSpan={salaryRows.length}
                        className="border border-slate-900 px-1.5 py-2 text-center font-semibold align-middle"
                      >
                        1
                      </td>
                      <td
                        rowSpan={salaryRows.length}
                        className="border border-slate-900 px-1.5 py-2 font-semibold align-middle"
                      >
                        {isKn ? bill.payeeNameKn || bill.payeeNameEn : isBoth ? (
                          <>
                            <div>{bill.payeeNameEn}</div>
                            {bill.payeeNameKn && <div className="text-[10px] text-slate-700">{bill.payeeNameKn}</div>}
                          </>
                        ) : bill.payeeNameEn}
                      </td>
                    </>
                  )}
                  <td className="border border-slate-900 px-1.5 py-1.5 text-center">
                    {isKn ? getMonthLabelKn(r.monthKey) : isBoth ? (
                      <>
                        <div>{getMonthLabelEn(r.monthKey)}</div>
                        <div className="text-[9.5px] text-slate-700">{getMonthLabelKn(r.monthKey)}</div>
                      </>
                    ) : getMonthLabelEn(r.monthKey)}
                  </td>
                  <td className="border border-slate-900 px-1.5 py-1.5 text-center font-mono">
                    {r.paidDays} / {r.daysInMonth}
                  </td>
                  <td className="border border-slate-900 px-1.5 py-1.5 text-right font-mono font-semibold">
                    {formatRsOffice(r.grossAmount)}
                  </td>
                  <td className="border border-slate-900 px-1.5 py-1.5 text-right font-mono">
                    {formatRsOffice(r.ptAmount)}
                  </td>
                  <td className="border border-slate-900 px-1.5 py-1.5 text-right font-mono font-bold">
                    {formatRsOffice(r.netAmount)}
                  </td>
                </tr>
              ))}
              <tr className="bg-slate-50 font-bold">
                <td colSpan={4} className="border border-slate-900 px-2 py-2 text-center">
                  {isKn ? 'ಒಟ್ಟು ರೂ.' : isBoth ? 'TOTAL / ಒಟ್ಟು ರೂ.' : 'TOTAL (Rs.)'}
                </td>
                <td className="border border-slate-900 px-1.5 py-2 text-right font-mono">
                  {formatRsOffice(bill.grossAmount)}
                </td>
                <td className="border border-slate-900 px-1.5 py-2 text-right font-mono">
                  {formatRsOffice(bill.ptDeduction)}
                </td>
                <td className="border border-slate-900 px-1.5 py-2 text-right font-mono">
                  {formatRsOffice(bill.netAmount)}
                </td>
              </tr>
            </tbody>
            </table>
          </div>
          <p className="mt-2 text-[11px] text-slate-700">
            {isKn
              ? `ನಿವ್ವಳ ಮೊತ್ತ ಅಕ್ಷರಗಳಲ್ಲಿ: ${amtWordsKn}`
              : isBoth
                ? `Net in words / ನಿವ್ವಳ ಮೊತ್ತ ಅಕ್ಷರಗಳಲ್ಲಿ: ${amtWordsEn} / ${amtWordsKn}`
                : `Net Amount in words: ${amtWordsEn}`}
          </p>
        </>
        );
      })()}

      {bill.category === 'keb' && (
        <>
          <div className="text-xs mb-2 space-y-1">
            <p className="font-bold text-center">
              {isKn
                ? 'ವಿಷಯ: ವಿದ್ಯುತ್ ವೆಚ್ಚದ ಬಿಲ್ಲನ್ನು ಭರಿಸಲು ಮಂಜೂರಾತಿ ನೀಡುವ ಬಗ್ಗೆ.'
                : 'Subject: Sanction for payment of Electricity (KEB/CESC) Bill.'}
            </p>
            {isBoth && (
              <p className="font-bold text-center text-[11px] text-slate-800">
                ವಿಷಯ: ವಿದ್ಯುತ್ ವೆಚ್ಚದ ಬಿಲ್ಲನ್ನು ಭರಿಸಲು ಮಂಜೂರಾತಿ ನೀಡುವ ಬಗ್ಗೆ.
              </p>
            )}
            <p className="pl-6">
              <span className="font-semibold">{isKn ? 'ಉಲ್ಲೇಖ: ' : isBoth ? 'Ref / ಉಲ್ಲೇಖ: ' : 'Ref: '}</span>
              RR No.: {bill.rrNumber || '—'}, Bill No.: {bill.invoiceNumber || '—'},{' '}
              {isKn ? 'ದಿನಾಂಕ:' : isBoth ? 'Date / ದಿನಾಂಕ:' : 'Date:'} {bill.invoiceDate || bill.billDate}.
            </p>
            <p className="text-center tracking-widest text-slate-600">* * *</p>
          </div>
          {(!isKn || isBoth) && (
            <p className="text-[11px] leading-snug text-justify indent-8 mb-1.5">
              With reference to the subject and bill cited above, it is requested to sanction payment of the Electricity Bill for {periodEn} payable to {bill.bankPayeeName} for Rs. {formatRsOffice(bill.netAmount)}/- ({amtWordsEn}).
            </p>
          )}
          {(isKn || isBoth) && (
            <p className={`leading-snug text-justify indent-8 mb-2.5 ${isBoth ? 'text-[11px] text-slate-800' : 'text-xs'}`}>
              ಮೇಲ್ಕಂಡ ವಿಷಯಕ್ಕೆ ಮತ್ತು ಉಲ್ಲೇಖಿತ ಪತ್ರದಂತೆ ಈ ಚಿಕಿತ್ಸಾಲಯದ {periodKn}{' '}
              {isDateRangePeriodText(periodKn) ? 'ಅವಧಿಯ' : 'ತಿಂಗಳ'} ವಿದ್ಯುತ್ ವೆಚ್ಚದ ಬಿಲ್ಲನ್ನು {bill.bankPayeeName} ಇವರಿಗೆ ಪಾವತಿಸುವ ಸಲುವಾಗಿ ಬಿಲ್ಲಿನ ಒಟ್ಟು ಮೊತ್ತ ರೂ. {formatRsOffice(bill.netAmount)}/- ({amtWordsKn}) ಗಳನ್ನು ಪಾವತಿಸಬೇಕಾಗಿದೆ ಎಂದು ಕೋರಿದೆ.
            </p>
          )}
          <div className="overflow-x-auto print:overflow-visible">
            <table className="w-full min-w-[440px] print:min-w-0 border-collapse border border-slate-900 text-[11px]">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-900 px-2 py-2 text-center w-[52px]">
                  {isKn ? 'ಕ್ರಮ ಸಂಖ್ಯೆ' : isBoth ? 'Sl. / ಕ್ರ.ಸಂ.' : 'Sl. No.'}
                </th>
                <th className="border border-slate-900 px-2 py-2 text-left">
                  {isKn ? 'ಬಿಲ್ಲಿನ ಸಂಖ್ಯೆ ಮತ್ತು ಆರ್.ಆರ್. ಸಂಖ್ಯೆ, ದಿನಾಂಕ' : isBoth ? 'RR No., Bill No. & Date / ಬಿಲ್ಲಿನ ವಿವರ' : 'RR No., Bill No. & Date'}
                </th>
                <th className="border border-slate-900 px-2 py-2 text-center">
                  {isDateRangePeriodText(periodEn || periodKn)
                    ? isKn
                      ? 'ಅವಧಿ'
                      : isBoth
                        ? 'Period / ಅವಧಿ'
                        : 'Period'
                    : isKn
                      ? 'ತಿಂಗಳು'
                      : isBoth
                        ? 'Month / ತಿಂಗಳು'
                        : 'Month'}
                </th>
                <th className="border border-slate-900 px-2 py-2 text-right">
                  {isKn ? 'ಬಿಲ್‌ನ ಮೊತ್ತ' : isBoth ? 'Amount / ಮೊತ್ತ ರೂ.' : 'Bill Amount (Rs.)'}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-slate-900 px-2 py-2.5 text-center font-semibold">01</td>
                <td className="border border-slate-900 px-2 py-2.5">
                  <div className="font-mono font-semibold">
                    {[bill.rrNumber, bill.invoiceNumber].filter(Boolean).join(', ') || '—'}
                  </div>
                  <div className="text-[11px] text-slate-600">{bill.invoiceDate || bill.billDate}</div>
                </td>
                <td className="border border-slate-900 px-2 py-2.5 text-center">
                  {isKn ? periodKn : isBoth ? `${periodEn} / ${periodKn}` : periodEn}
                </td>
                <td className="border border-slate-900 px-2 py-2.5 text-right font-mono font-bold">
                  {formatRsOffice(bill.netAmount)}
                </td>
              </tr>
              <tr className="bg-slate-50 font-bold">
                <td colSpan={3} className="border border-slate-900 px-2 py-2 text-center">
                  {isKn ? 'ಒಟ್ಟು ರೂ.' : isBoth ? 'TOTAL / ಒಟ್ಟು ರೂ.' : 'TOTAL (Rs.)'}
                </td>
                <td className="border border-slate-900 px-2 py-2 text-right font-mono">
                  {formatRsOffice(bill.netAmount)}
                </td>
              </tr>
            </tbody>
            </table>
          </div>
          <p className="mt-2.5 text-xs font-medium">
            {isKn
              ? 'ಈ ಮೂಲಕ ಮಂಜೂರಾತಿ ನೀಡಲಾಗಿದೆ.'
              : isBoth
                ? 'Sanction is hereby accorded. / ಈ ಮೂಲಕ ಮಂಜೂರಾತಿ ನೀಡಲಾಗಿದೆ.'
                : 'Sanction is hereby accorded.'}
          </p>
        </>
      )}

      {bill.category === 'rent' && (
        <>
          <div className="text-xs mb-2 space-y-1">
            <p className="font-bold text-center">
              {isKn
                ? 'ವಿಷಯ: ಈ ಚಿಕಿತ್ಸಾಲಯದ ಕಟ್ಟಡದ ಬಾಡಿಗೆ ಬಿಲ್ಲನ್ನು ಮಂಜೂರಾತಿ ನೀಡುವ ಬಗ್ಗೆ.'
                : 'Subject: Sanction for payment of Dispensary Building Rent Bill.'}
            </p>
            {isBoth && (
              <p className="font-bold text-center text-[11px] text-slate-800">
                ವಿಷಯ: ಈ ಚಿಕಿತ್ಸಾಲಯದ ಕಟ್ಟಡದ ಬಾಡಿಗೆ ಬಿಲ್ಲನ್ನು ಮಂಜೂರಾತಿ ನೀಡುವ ಬಗ್ಗೆ.
              </p>
            )}
            <div className="pl-6 space-y-0.5 text-[11px]">
              <p>
                <span className="font-semibold">{isKn ? 'ಉಲ್ಲೇಖ: 1) ' : isBoth ? 'Ref / ಉಲ್ಲೇಖ: 1) ' : 'Ref: 1) '}</span>
                {isKn ? bill.referenceOrderKn : isBoth ? `${bill.referenceOrderEn || bill.referenceOrderKn} / ${bill.referenceOrderKn}` : bill.referenceOrderEn || bill.referenceOrderKn}
              </p>
              <p className="pl-6 sm:pl-12">
                2) {isKn ? 'ಕಟ್ಟಡದ ಮಾಲೀಕರು ನೀಡಿದ ಬಿಲ್ಲಿನ ಸಂಖ್ಯೆ:' : isBoth ? 'Owner Bill No. / ಬಿಲ್ಲಿನ ಸಂಖ್ಯೆ:' : 'Owner Bill No.:'} {bill.invoiceNumber || '—'}{' '}
                {isKn ? 'ದಿನಾಂಕ:' : isBoth ? 'Date / ದಿನಾಂಕ:' : 'Date:'} {bill.invoiceDate || bill.billDate}
              </p>
            </div>
            <p className="text-center tracking-widest text-slate-600">* * * * *</p>
          </div>
          {(!isKn || isBoth) && (
            <p className="text-[11px] leading-snug text-justify indent-8 mb-1.5">
              With reference to the subject and order cited at (1) above, sanction is hereby accorded for payment of Dispensary Building Rent for {periodEn} payable to {bill.bankPayeeName} for Rs. {formatRsOffice(bill.netAmount)}/- ({amtWordsEn}).
            </p>
          )}
          {(isKn || isBoth) && (
            <p className={`leading-snug text-justify indent-8 mb-2.5 ${isBoth ? 'text-[11px] text-slate-800' : 'text-xs'}`}>
              ಮೇಲ್ಕಂಡ ವಿಷಯಕ್ಕೆ ಸಂಬಂಧಿಸಿದಂತೆ, ಈ ಚಿಕಿತ್ಸಾಲಯದ {periodKn} ತಿಂಗಳ ಕಟ್ಟಡದ ಬಾಡಿಗೆ ಬಿಲ್ಲನ್ನು ಪಾವತಿಸುವ ಸಲುವಾಗಿ ಈ ಕೆಳಕಂಡಂತೆ ಅರ್ಹ ತಿಂಗಳ ಬಿಲ್‌ನ ಮೊತ್ತ ಉಲ್ಲೇಖ (1) ರಂತೆ ರೂ. {formatRsOffice(bill.netAmount)}/- ({amtWordsKn}) ಗಳನ್ನು ಈ ಮೂಲಕ ಮಂಜೂರಾತಿ ನೀಡಲಾಗಿದೆ.
            </p>
          )}
          <div className="overflow-x-auto print:overflow-visible">
            <table className="w-full min-w-[460px] print:min-w-0 border-collapse border border-slate-900 text-[11px]">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-900 px-2 py-2 text-center w-[52px]">
                  {isKn ? 'ಕ್ರಮ ಸಂಖ್ಯೆ' : isBoth ? 'Sl. / ಕ್ರ.ಸಂ.' : 'Sl. No.'}
                </th>
                <th className="border border-slate-900 px-2 py-2 text-left">
                  {isKn ? 'ಬಿಲ್ಲಿನ ಸಂಖ್ಯೆ/ದಿನಾಂಕ' : isBoth ? 'Bill No. & Date / ಬಿಲ್ ಸಂಖ್ಯೆ' : 'Bill No. & Date'}
                </th>
                <th className="border border-slate-900 px-2 py-2 text-center">
                  {isKn ? 'ತಿಂಗಳು' : isBoth ? 'Month / ತಿಂಗಳು' : 'Month'}
                </th>
                <th className="border border-slate-900 px-2 py-2 text-right">
                  {isKn ? 'ತಿಂಗಳ ಬಾಡಿಗೆ ಮೊತ್ತ' : isBoth ? 'Rent / ಬಾಡಿಗೆ ರೂ.' : 'Monthly Rent (Rs.)'}
                </th>
                <th className="border border-slate-900 px-2 py-2 text-right">
                  {isKn ? 'ಬಿಲ್‌ನ ಮೊತ್ತ' : isBoth ? 'Amount / ಮೊತ್ತ ರೂ.' : 'Bill Amount (Rs.)'}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-slate-900 px-2 py-2.5 text-center font-semibold">01</td>
                <td className="border border-slate-900 px-2 py-2.5 font-mono">
                  {bill.invoiceNumber || '—'} / {bill.invoiceDate || bill.billDate}
                </td>
                <td className="border border-slate-900 px-2 py-2.5 text-center">
                  {isKn ? periodKn : isBoth ? `${periodEn} / ${periodKn}` : periodEn}
                </td>
                <td className="border border-slate-900 px-2 py-2.5 text-right font-mono">
                  {formatRsOffice(bill.netAmount)}
                </td>
                <td className="border border-slate-900 px-2 py-2.5 text-right font-mono font-bold">
                  {formatRsOffice(bill.netAmount)}
                </td>
              </tr>
              <tr className="bg-slate-50 font-bold">
                <td colSpan={4} className="border border-slate-900 px-2 py-2 text-center">
                  {isKn ? 'ಒಟ್ಟು ರೂ.' : isBoth ? 'TOTAL / ಒಟ್ಟು ರೂ.' : 'TOTAL (Rs.)'}
                </td>
                <td className="border border-slate-900 px-2 py-2 text-right font-mono">
                  {formatRsOffice(bill.netAmount)}
                </td>
              </tr>
            </tbody>
            </table>
          </div>
          {(bill.leaseStartDate || bill.leaseEndDate) && (
            <div className="mt-2.5 text-[11px] leading-snug text-slate-800 space-y-0.5">
              {(!isKn || isBoth) && (
                <p>
                  <span className="font-semibold">Note: </span>
                  As per the Directorate order cited above, the dispensary building lease agreement is valid from {bill.leaseStartDate || '—'} to {bill.leaseEndDate || '—'}, and copy is enclosed.
                </p>
              )}
              {(isKn || isBoth) && (
                <p>
                  <span className="font-semibold">ಷರಾ: </span>
                  ನಿರ್ದೇಶನಾಲಯದ ಆದೇಶ ಪತ್ರದ ಪ್ರಕಾರ ಈ ಚಿಕಿತ್ಸಾಲಯದ ಬಾಡಿಗೆ ಕರಾರು ಪತ್ರ {bill.leaseStartDate || '—'} ರಿಂದ {bill.leaseEndDate || '—'} ಅವಧಿಗೆ ಚಾಲ್ತಿಯಲ್ಲಿದ್ದು, ಕರಾರು ಪತ್ರದ ಪ್ರತಿಯನ್ನು ಲಗತ್ತಿಸಿ ಪ್ರತಿಪಾದಿಸಲು ಸಲ್ಲಿಸಲಾಗಿದೆ.
                </p>
              )}
            </div>
          )}
        </>
      )}

      {bill.category === 'stationery' && (
        <>
          <div className="text-xs mb-2 space-y-1">
            <p className="font-bold text-center">
              {isKn
                ? 'ವಿಷಯ: ಕಚೇರಿ ಉಪಯೋಗಕ್ಕಾಗಿ ಲೇಖನ ಸಾಮಗ್ರಿ ಮತ್ತು ಸರಕುಗಳನ್ನು ಖರೀದಿಸಲು ಮಂಜೂರಾತಿ ನೀಡುವ ಬಗ್ಗೆ.'
                : 'Subject: Sanction for purchase of Stationery and office supplies.'}
            </p>
            {isBoth && (
              <p className="font-bold text-center text-[11px] text-slate-800">
                ವಿಷಯ: ಕಚೇರಿ ಉಪಯೋಗಕ್ಕಾಗಿ ಲೇಖನ ಸಾಮಗ್ರಿ ಮತ್ತು ಸರಕುಗಳನ್ನು ಖರೀದಿಸಲು ಮಂಜೂರಾತಿ ನೀಡುವ ಬಗ್ಗೆ.
              </p>
            )}
            <p className="text-center tracking-widest text-slate-600">* * *</p>
          </div>
          {(!isKn || isBoth) && (
            <p className="text-[11px] leading-snug text-justify indent-8 mb-1.5">
              With reference to the subject cited above, sanction is hereby accorded for purchase of stationery and office supplies for this dispensary from {bill.vendorAddressEn || bill.payeeNameEn} as detailed below.
            </p>
          )}
          {(isKn || isBoth) && (
            <p className={`leading-snug text-justify indent-8 mb-2.5 ${isBoth ? 'text-[11px] text-slate-800' : 'text-xs'}`}>
              ಮೇಲ್ಕಂಡ ವಿಷಯಕ್ಕೆ ಸಂಬಂಧಿಸಿದಂತೆ, ಈ ಚಿಕಿತ್ಸಾಲಯದ ಉಪಯೋಗಕ್ಕಾಗಿ ಲೇಖನ ಸಾಮಗ್ರಿ ಮತ್ತು ಪರಿಕರಗಳನ್ನು {bill.vendorAddressKn || bill.payeeNameKn} ಇವರಿಂದ ಖರೀದಿಸಿರುವ ಸಲುವಾಗಿ ಈ ಕೆಳಕಂಡಂತೆ ಮಂಜೂರಾತಿ ನೀಡಲಾಗಿದೆ.
            </p>
          )}
          <div className="overflow-x-auto print:overflow-visible">
            <table className="w-full min-w-[380px] print:min-w-0 border-collapse border border-slate-900 text-[11px]">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-900 px-2 py-2 text-center w-[52px]">
                  {isKn ? 'ಸಂಖ್ಯೆ' : isBoth ? 'Sl. / ಸಂಖ್ಯೆ' : 'Sl. No.'}
                </th>
                <th className="border border-slate-900 px-2 py-2 text-left">
                  {isKn ? 'ವಿವರಗಳು' : isBoth ? 'Particulars / ವಿವರಗಳು' : 'Particulars'}
                </th>
                <th className="border border-slate-900 px-2 py-2 text-right w-[125px]">
                  {isKn ? 'ಮೊತ್ತ ರೂ.' : isBoth ? 'Amount / ಮೊತ್ತ ರೂ.' : 'Amount (Rs.)'}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-slate-900 px-2 py-2.5 text-center font-semibold">1</td>
                <td className="border border-slate-900 px-2 py-2.5">
                  <div>
                    {isKn
                      ? `ಬಿಲ್ಲಿನ ಸಂಖ್ಯೆ ${bill.invoiceNumber || '—'} ದಿ: ${bill.invoiceDate || bill.billDate}`
                      : isBoth
                        ? `Invoice No. ${bill.invoiceNumber || '—'} dated ${bill.invoiceDate || bill.billDate} / ಬಿಲ್ಲಿನ ಸಂಖ್ಯೆ ${bill.invoiceNumber || '—'} ದಿ: ${bill.invoiceDate || bill.billDate}`
                        : `Invoice No. ${bill.invoiceNumber || '—'} dated ${bill.invoiceDate || bill.billDate}`}
                    {bill.invoiceRemarks ? ` (${bill.invoiceRemarks})` : ''}
                  </div>
                  {(periodEn || periodKn) && (
                    <div className="text-[10.5px] text-slate-700 mt-0.5">
                      {isKn
                        ? `ತಿಂಗಳು: ${periodKn}`
                        : isBoth
                          ? `Month / ತಿಂಗಳು: ${periodEn} / ${periodKn}`
                          : `Month: ${periodEn}`}
                    </div>
                  )}
                </td>
                <td className="border border-slate-900 px-2 py-2.5 text-right font-mono font-bold">
                  {formatRsOffice(bill.netAmount)}
                </td>
              </tr>
              <tr className="bg-slate-50 font-bold">
                <td colSpan={2} className="border border-slate-900 px-2 py-2 text-center">
                  {isKn ? 'ಒಟ್ಟು ರೂ.' : isBoth ? 'TOTAL / ಒಟ್ಟು ರೂ.' : 'TOTAL (Rs.)'}
                </td>
                <td className="border border-slate-900 px-2 py-2 text-right font-mono">
                  {formatRsOffice(bill.netAmount)}
                </td>
              </tr>
            </tbody>
            </table>
          </div>
          <p className="mt-2 text-[11px] text-slate-700">
            {isKn
              ? `ಮೊತ್ತ ಅಕ್ಷರಗಳಲ್ಲಿ: ${amtWordsKn}`
              : isBoth
                ? `Amount in words / ಮೊತ್ತ ಅಕ್ಷರಗಳಲ್ಲಿ: ${amtWordsEn} / ${amtWordsKn}`
                : `Amount in words: ${amtWordsEn}`}
          </p>
          <p className="mt-2 text-xs font-medium">
            {isKn
              ? 'ಪಾವತಿಸಬೇಕಾಗಿ ಕೋರಿದೆ.'
              : isBoth
                ? 'Requested to arrange payment. / ಪಾವತಿಸಬೇಕಾಗಿ ಕೋರಿದೆ.'
                : 'Requested to arrange payment.'}
          </p>
        </>
      )}

      {bill.category === 'tds' && (
        <>
          <div className="text-xs mb-2 space-y-1">
            <p className="font-bold text-center">
              {isKn
                ? `ವಿಷಯ: ಆದಾಯ ತೆರಿಗೆಯ ಇ-ಟಿಡಿಎಸ್ ಫೈಲಿಂಗ್ ಶುಲ್ಕವನ್ನು ${bill.payeeNameKn || bill.payeeNameEn} ಸಂಸ್ಥೆಗೆ ಪಾವತಿಸುವ ಬಗ್ಗೆ.`
                : `Subject: Payment of Income Tax e-TDS Filing Charges to ${bill.payeeNameEn}.`}
            </p>
            {isBoth && (
              <p className="font-bold text-center text-[11px] text-slate-800">
                ವಿಷಯ: ಆದಾಯ ತೆರಿಗೆಯ ಇ-ಟಿಡಿಎಸ್ ಫೈಲಿಂಗ್ ಶುಲ್ಕವನ್ನು {bill.payeeNameKn || bill.payeeNameEn} ಸಂಸ್ಥೆಗೆ ಪಾವತಿಸುವ ಬಗ್ಗೆ.
              </p>
            )}
            <p className="text-center tracking-widest text-slate-600">* * * * * * * *</p>
          </div>
          {(!isKn || isBoth) && (
            <p className="text-[11px] leading-snug text-justify indent-8 mb-1.5">
              Income tax deducted from the salaries of staff working at this dispensary has to be filed online with the Income Tax Department through {bill.vendorAddressEn || bill.payeeNameEn}. The e-TDS filing charges are detailed below for payment sanction.
            </p>
          )}
          {(isKn || isBoth) && (
            <p className={`leading-snug text-justify indent-8 mb-2.5 ${isBoth ? 'text-[11px] text-slate-800' : 'text-xs'}`}>
              ಈ ಚಿಕಿತ್ಸಾಲಯದಲ್ಲಿ ಕರ್ತವ್ಯ ನಿರ್ವಹಿಸುತ್ತಿರುವ ಸಿಬ್ಬಂದಿವರ್ಗದವರ ವೇತನದಲ್ಲಿ ಆದಾಯ ತೆರಿಗೆಯನ್ನು ಕಡಿತಗೊಳಿಸಿ, ಕಡಿತಗೊಳಿಸಲಾದ ಆದಾಯ ತೆರಿಗೆಯ ಮಾಹಿತಿಯನ್ನು ಅಂತರ್ಜಾಲದ ಮೂಲಕ ಆದಾಯ ತೆರಿಗೆ ಇಲಾಖೆಗೆ ಸಲ್ಲಿಸಬೇಕಾಗಿದ್ದು, {bill.vendorAddressKn || bill.payeeNameKn} ಇವರ ಮೂಲಕ ಸಲ್ಲಿಸಲು ಅನುಮತಿ ನೀಡಲಾಗಿದೆ. ಇ-ಟಿಡಿಎಸ್ ಫೈಲಿಂಗ್ ವೆಚ್ಚದ ವಿವರ ಕೆಳಕಂಡಂತಿರುತ್ತದೆ.
            </p>
          )}
          <div className="overflow-x-auto print:overflow-visible">
            <table className="w-full min-w-[380px] print:min-w-0 border-collapse border border-slate-900 text-[11px]">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-900 px-2 py-2 text-center w-[52px]">
                  {isKn ? 'ಕ್ರಮ ಸಂಖ್ಯೆ' : isBoth ? 'Sl. / ಕ್ರ.ಸಂ.' : 'Sl. No.'}
                </th>
                <th className="border border-slate-900 px-2 py-2 text-left">
                  {isKn ? 'ವಿವರಗಳು' : isBoth ? 'Particulars / ವಿವರಗಳು' : 'Particulars'}
                </th>
                <th className="border border-slate-900 px-2 py-2 text-right w-[125px]">
                  {isKn ? 'ಮೊತ್ತ ರೂ.' : isBoth ? 'Amount / ಮೊತ್ತ ರೂ.' : 'Amount (Rs.)'}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-slate-900 px-2 py-2.5 text-center font-semibold">1</td>
                <td className="border border-slate-900 px-2 py-2.5 font-medium">
                  <div>
                    {bill.quarterFormRef || (isKn ? periodKn : periodEn)}
                    {bill.invoiceNumber ? ` · Inv: ${bill.invoiceNumber}` : ''}
                  </div>
                  {(() => {
                    const tdsMonths = parseMonthKeysJson(bill.monthKeysJson);
                    if (tdsMonths.length === 0) return null;
                    const mEn = getMonthLabelEn(tdsMonths[0]);
                    const mKn = getMonthLabelKn(tdsMonths[0]);
                    if (bill.quarterFormRef?.includes(mEn)) return null;
                    return (
                      <div className="text-[10.5px] text-slate-700 mt-0.5">
                        {isKn ? `ತಿಂಗಳು: ${mKn}` : isBoth ? `Month / ತಿಂಗಳು: ${mEn} / ${mKn}` : `Month: ${mEn}`}
                      </div>
                    );
                  })()}
                </td>
                <td className="border border-slate-900 px-2 py-2.5 text-right font-mono font-bold">
                  {formatRsOffice(bill.netAmount)}
                </td>
              </tr>
              <tr className="bg-slate-50 font-bold">
                <td colSpan={2} className="border border-slate-900 px-2 py-2 text-center">
                  {isKn ? 'ಒಟ್ಟು ರೂ.' : isBoth ? 'TOTAL / ಒಟ್ಟು ರೂ.' : 'TOTAL (Rs.)'}
                </td>
                <td className="border border-slate-900 px-2 py-2 text-right font-mono">
                  {formatRsOffice(bill.netAmount)}
                </td>
              </tr>
            </tbody>
            </table>
          </div>
          <p className="mt-2 text-[11px] text-slate-700">
            {isKn
              ? `ಮೊತ್ತ ಅಕ್ಷರಗಳಲ್ಲಿ: ${amtWordsKn}`
              : isBoth
                ? `Amount in words / ಮೊತ್ತ ಅಕ್ಷರಗಳಲ್ಲಿ: ${amtWordsEn} / ${amtWordsKn}`
                : `Amount in words: ${amtWordsEn}`}
          </p>
        </>
      )}

      <OfficerSignatureBlock lang={lang} showCopyTo={true} />
    </div>
  );
};

export const OfficeBillPrintPack: React.FC<OfficeBillPrintPackProps> = ({
  bill,
  lang,
  mode,
  includeLetterhead,
  previewOnly = false,
  manualPrint = false,
  onClose,
}) => {
  const salaryRows = parseSalaryRowsJson(bill.salaryRowsJson);

  useEffect(() => {
    if (previewOnly || manualPrint) return;
    const styleId = 'dynamic-office-print-page-size';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = `@media print {
      @page office-portrait { size: A4 portrait; margin: 10mm 10mm 10mm 10mm; @top-right { content: none !important; } }
      @page office-landscape { size: A4 landscape; margin: 8mm 7mm 8mm 7mm; @top-right { content: none !important; } }
      @page { size: A4 portrait; margin: 10mm 10mm 10mm 10mm; @top-right { content: none !important; } }
    }`;
    document.body.classList.add('printing-office-bill');
    const restoreTitle = setTempPrintTitle(
      `Office-Bill-${bill.category}-${bill.memoNumber}-${bill.payeeNameEn || ''}`
    );

    const cancelCleanup = attachSafePrintCleanup(() => {
      restoreTitle();
      document.body.classList.remove('printing-office-bill');
      styleEl?.remove();
      onClose?.();
    });
    const timer = window.setTimeout(() => {
      try {
        window.print();
      } catch {
        cancelCleanup();
        restoreTitle();
        document.body.classList.remove('printing-office-bill');
        styleEl?.remove();
        onClose?.();
      }
    }, 100);

    return () => {
      window.clearTimeout(timer);
      cancelCleanup();
      restoreTitle();
      document.body.classList.remove('printing-office-bill');
      styleEl?.remove();
    };
  }, [previewOnly, manualPrint, onClose, bill.category, bill.memoNumber, bill.payeeNameEn]);

  const renderFullSet = (setKey: string, copyRole?: OfficeCopyRole) => (
    <React.Fragment key={setKey}>
      {isDoctorSalaryCategory(bill.category) &&
        salaryRows.map((row) => (
          <AttendanceSheetPage
            key={`${setKey}_att_${row.monthKey}`}
            bill={bill}
            row={row}
            lang={lang}
            includeLetterhead={includeLetterhead}
            copyRole={copyRole}
          />
        ))}
      <OfficeMemoPage
        key={`${setKey}_memo`}
        bill={bill}
        salaryRows={salaryRows}
        lang={lang}
        includeLetterhead={includeLetterhead}
        copyRole={copyRole}
      />
      {isDoctorSalaryCategory(bill.category) ? (
        <CashReceiptCertificateAnnexurePage
          key={`${setKey}_cash`}
          bill={bill}
          salaryRows={salaryRows}
          lang={lang}
          copyRole={copyRole}
        />
      ) : (
        <StandardAnnexurePage
          key={`${setKey}_ann`}
          bill={bill}
          lang={lang}
          includeLetterhead={includeLetterhead}
          copyRole={copyRole}
        />
      )}
    </React.Fragment>
  );

  const content = (
    <>
      {mode === 'two_copies' && (
        <>
          {renderFullSet('set1_payment', 'payment')}
          {renderFullSet('set2_office', 'office')}
        </>
      )}
      {mode === 'copy_payment' && renderFullSet('only_payment', 'payment')}
      {mode === 'copy_office' && renderFullSet('only_office', 'office')}
      {mode === 'full_packet' && (
        <>
          {renderFullSet('set1')}
          {renderFullSet('set2')}
          {renderFullSet('set3')}
          <OfficeMemoPage
            key="extra_memo_1"
            bill={bill}
            salaryRows={salaryRows}
            lang={lang}
            includeLetterhead={includeLetterhead}
          />
          <OfficeMemoPage
            key="extra_memo_2"
            bill={bill}
            salaryRows={salaryRows}
            lang={lang}
            includeLetterhead={includeLetterhead}
          />
        </>
      )}
      {mode === 'single_memo' && (
        <OfficeMemoPage
          bill={bill}
          salaryRows={salaryRows}
          lang={lang}
          includeLetterhead={includeLetterhead}
        />
      )}
      {mode === 'single_annexure' &&
        (isDoctorSalaryCategory(bill.category) ? (
          <CashReceiptCertificateAnnexurePage
            bill={bill}
            salaryRows={salaryRows}
            lang={lang}
          />
        ) : (
          <StandardAnnexurePage
            bill={bill}
            lang={lang}
            includeLetterhead={includeLetterhead}
          />
        ))}
      {mode === 'single_attendance' &&
        salaryRows.map((row) => (
          <AttendanceSheetPage
            key={`single_att_${row.monthKey}`}
            bill={bill}
            row={row}
            lang={lang}
            includeLetterhead={includeLetterhead}
          />
        ))}
    </>
  );

  if (previewOnly) {
    return <div className="space-y-4">{content}</div>;
  }

  let portal = document.getElementById('office-bill-print-portal');
  if (!portal) {
    portal = document.createElement('div');
    portal.id = 'office-bill-print-portal';
    portal.className = 'hidden print:block';
    document.body.appendChild(portal);
  }
  return createPortal(content, portal);
};
