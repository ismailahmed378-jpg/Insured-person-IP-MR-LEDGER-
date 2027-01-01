import React, { useEffect, useMemo, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import {
  ArrowRightCircle,
  CheckSquare,
  Eraser,
  Eye,
  FileText,
  Printer,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import { useNudi } from '../contexts/NudiContext';
import {
  OFFICE_INFO,
  PatientRelation,
  PATIENT_RELATION_OPTIONS,
} from '../types/claims';
import {
  amountToWordsEn,
  amountToWordsKn,
  formatRsOffice,
} from '../types/officeBills';
import { UiLanguage } from '../utils/nudiKannada';
import {
  attachSafePrintCleanup,
  setTempPrintTitle,
} from '../utils/printLayout';
import { buildFormTrackingUrl } from '../utils/trackingUrl';
import { NudiInput } from './NudiInput';

export type ManualFormVariant = 'below_1000' | 'above_1000';

export interface ManualApplicationFormData {
  insuredFullName: string;
  insuredNumber: string;
  dispensaryNameEn: string;
  dispensaryNameKn: string;
  claimedAmount: string;
  isFamilyMember: boolean;
  familyDetails: string;
  patientRelations: PatientRelation[];
  /** Optional free-text relation / multi-family label (e.g. "All Family Members"). */
  otherRelationText?: string;
  /** Optional comma-separated family member age(s) (e.g. "38, 19"). */
  familyMemberAge?: string;
  prescriptionCount: string;
  cashBillCount: string;
  address: string;
  mobileNumber: string;
  place: string;
  date: string;
  dcBillNumber: string;
  dcBillDate: string;
  moRemarks: string;
  referredDetails: string;
  checklist: Record<
    number,
    { orig: string; copy: string; enclosed: '' | 'yes' | 'no' }
  >;
  serialNumber?: string;
  referenceNo?: string;
}

const OFFICIAL_HEADER = {
  enLine1: 'Office of the Administrative Insurance Medical Officer',
  enLine2: 'ESI Dispensary Belawadi, Mysore - 570018',
  knLine1: 'ಆಡಳಿತ ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿಗಳ ಕಚೇರಿ',
  knLine2: 'ಕಾರಾವಿ ಚಿಕಿತ್ಸಾಲಯ, ಬೆಳವಾಡಿ, ಮೈಸೂರು - 570018',
} as const;

interface ChecklistDef {
  no: number;
  en: string;
  kn: string;
  subEn?: string[];
  subKn?: string[];
}

const ABOVE_1000_CHECKLIST: ChecklistDef[] = [
  {
    no: 1,
    en: 'Medical Reimbursement Application from the Insured Person',
    kn: 'ವಿಮಾದಾರರಿಂದ ವೈದ್ಯಕೀಯ ವೆಚ್ಚ ಮರುಪಾವತಿ ಅರ್ಜಿ',
  },
  {
    no: 2,
    en: 'ESI Card (e-Pehchan Card)',
    kn: 'ಇ.ಎಸ್.ಐ. ಕಾರ್ಡ್',
  },
  {
    no: 3,
    en: 'Ration Card / Aadhaar Card / Voter ID Card',
    kn: 'ರೇಷನ್ ಕಾರ್ಡ್ / ಆಧಾರ್ ಕಾರ್ಡ್ / ಚುನಾವಣಾ ಗುರುತಿನ ಚೀಟಿ',
  },
  {
    no: 4,
    en: 'Employment Certificate (with photograph attested by employer if family member)',
    kn: 'ಉದ್ಯೋಗ ಪ್ರಮಾಣ ಪತ್ರ (ಕುಟುಂಬ ಸದಸ್ಯರಾಗಿದ್ದರೆ ಸಂಸ್ಥೆಯ ಮಾಲೀಕರಿಂದ ದೃಢೀಕರಿಸಲಾದ ಭಾವಚಿತ್ರ)',
  },
  {
    no: 5,
    en: 'Contribution / Eligibility Certificate (if applicable)',
    kn: 'ಅನುದಾನ ಪತ್ರ : ಸಕ್ರಮೀಕರಣ ಪತ್ರ',
  },
  {
    no: 6,
    en: 'Insurance Continuity / Validity Certificate (relevant to treatment period)',
    kn: 'ವಿಮಾಚಾಲ್ತಿ ಪತ್ರ (ಚಿಕಿತ್ಸಾವಧಿಗೆ ಸಂಬಂಧಿಸಿದಂತೆ)',
  },
  {
    no: 7,
    en: 'Dispensary Medical Officer Prescription Slip',
    kn: 'ಚಿಕಿತ್ಸಾಲಯದ ವೈದ್ಯರ ಸಲಹಾ ಚೀಟಿ',
  },
  {
    no: 8,
    en: 'ESI Hospital Outpatient (OPD) Slip',
    kn: 'ಕಾ.ರಾ.ವಿ. ಆಸ್ಪತ್ರೆಯ ಹೊರ ರೋಗಿಯ ವಿಭಾಗದ ಚೀಟಿ',
  },
  {
    no: 9,
    en: 'ESI Hospital Admission and Discharge Certificate',
    kn: 'ಕಾ.ರಾ.ವಿ. ಆಸ್ಪತ್ರೆಯ ದಾಖಲಾತಿ ಮತ್ತು ಬಿಡುಗಡೆ ಪತ್ರ',
  },
  {
    no: 10,
    en: 'If the insured patient died after admission:',
    kn: 'ವಿಮಾರೋಗಿಯು ದಾಖಲಾಗಿ ಮರಣ ಹೊಂದಿದಲ್ಲಿ:',
    subEn: [
      '1. Death Supporting Cert.',
      '2. Treatment Summary',
      '3. Cause of Death Cert.',
    ],
    subKn: [
      '1. ಮರಣ ಸಮರ್ಥನಾ ಪತ್ರ',
      '2. ಚಿಕಿತ್ಸೆಯ ಸಾರಾಂಶ',
      '3. ಕಾಸ್ ಆಫ್ ಡೆತ್',
    ],
  },
  {
    no: 11,
    en: 'Outpatient (OPD) Slip if treated at another hospital',
    kn: 'ಇತರೆ ಆಸ್ಪತ್ರೆಯಾಗಿದ್ದಲ್ಲಿ ಹೊರ ರೋಗಿ ವಿಭಾಗದ ಚೀಟಿ',
  },
  {
    no: 12,
    en: 'Admission and Discharge Summary of the other hospital',
    kn: 'ಇತರೆ ಆಸ್ಪತ್ರೆಯ ದಾಖಲೆ ಮತ್ತು ಬಿಡುಗಡೆ ಪತ್ರ',
  },
  {
    no: 13,
    en: 'Referral letter from ESI Hospital if facility was not available at ESI / Tie-up hospital',
    kn: 'ಕಾ.ರಾ.ವಿ. ಆಸ್ಪತ್ರೆ ಸರ್ಕಾರಿ ಹೊಂದಾಣಿಕೆ ಆಸ್ಪತ್ರೆಗಳಲ್ಲಿ ಚಿಕಿತ್ಸಾ ಸೌಲಭ್ಯ ಇಲ್ಲದಿದ್ದಲ್ಲಿ ರೋಗಿಯನ್ನು ಇತರೆ ಆಸ್ಪತ್ರೆಗೆ ಕಳುಹಿಸಲಾದ ಸಲಹಾ ಪತ್ರ',
  },
  {
    no: 14,
    en: 'Accident Certificate (if accident occurred inside factory)',
    kn: 'ಕಾರ್ಖಾನೆಯಲ್ಲಿ ಅಪಘಾತವಾಗಿದ್ದಲ್ಲಿ ಅಪಘಾತದ ಪ್ರಮಾಣ ಪತ್ರ',
  },
  {
    no: 15,
    en: 'First Information Report (FIR), if road accident',
    kn: 'ರಸ್ತೆ ಅಪಘಾತವಾಗಿದ್ದಲ್ಲಿ ಪ್ರಥಮ ತನಿಖಾ ವರದಿ (ಎಫ್.ಐ.ಆರ್.)',
  },
  {
    no: 16,
    en: 'Original medicine purchase receipts matching prescriptions',
    kn: 'ವೈದ್ಯರ ಸಲಹಾ ಚೀಟಿ ತಾಳೆಯಾಗುವಂತೆ ಔಷಧಿಗಳನ್ನು ಖರೀದಿಸಲಾದ ರಸೀತಿ (ಮೂಲ ಬಿಲ್‌ಗಳು)',
  },
  {
    no: 17,
    en: 'Statement of medicines/consumables purchased (duly attested as per rules)',
    kn: 'ವಿವರಣಾ ಪಟ್ಟಿ (ಔಷಧಿಗಳು/ಉಪಕರಣಗಳ ಖರೀದಿ ಬಗ್ಗೆ ನಿಯಮಾನುಸಾರ ದೃಢೀಕರಿಸಿರಬೇಕು)',
  },
  {
    no: 18,
    en: 'Details/proof of any money received from other sources (Insurance, Relief Fund, etc.)',
    kn: 'ಇತರೆ ಮೂಲಗಳಿಂದ ಪಡೆದಿದ್ದರೆ ಹಣದ ವಿವರಗಳು/ದಾಖಲಾತಿಗಳು (ಇನ್ಶೂರೆನ್ಸ್, ರಿಲೀಫ್ ಫಂಡ್ ಇತರೆ)',
  },
  {
    no: 19,
    en: 'Notifiable Disease (if applicable)',
    kn: 'ಗುರುತಿಸಲಾದ ರೋಗ',
  },
  {
    no: 20,
    en: 'Reason for taking treatment at a private hospital',
    kn: 'ಖಾಸಗಿ ಆಸ್ಪತ್ರೆಯಲ್ಲಿ ಚಿಕಿತ್ಸೆ ಪಡೆದಿದ್ದಲ್ಲಿ ಕಾರಣ',
  },
  {
    no: 21,
    en: 'Details with documents if any advance or medical reimbursement was received earlier',
    kn: 'ಈ ಹಿಂದೆ ಠೇವಣಿ ಅಥವಾ ವೈದ್ಯಕೀಯ ವೆಚ್ಚ ಮರುಪಾವತಿ ಪಡೆದಿದ್ದಲ್ಲಿ ದಾಖಲಾತಿಗಳೊಂದಿಗೆ ವಿವರ',
  },
  {
    no: 22,
    en: 'Original travel tickets for ambulance/conveyance claim (certified by doctor)',
    kn: 'ಪ್ರಯಾಣ ವೆಚ್ಚಕ್ಕೆ ಸಂಬಂಧಿಸಿದಂತೆ ಮೂಲ ಟಿಕೆಟ್‌ಗಳು (ವೈದ್ಯರು ದೃಢೀಕರಿಸಿರಬೇಕು)',
  },
  {
    no: 23,
    en: 'Details of places travelled by the patient (place, distance and route)',
    kn: 'ವಿಮಾ ರೋಗಿಯು ಪ್ರಯಾಣ ಮಾಡಲಾದ ಸ್ಥಳದ ವಿವರ (ಸ್ಥಳ, ಅಂತರ ಮತ್ತು ದೂರದ ವಿವರ)',
  },
];

function createEmptyChecklist(): ManualApplicationFormData['checklist'] {
  const out: ManualApplicationFormData['checklist'] = {};
  for (const item of ABOVE_1000_CHECKLIST) {
    out[item.no] = { orig: '', copy: '', enclosed: '' };
  }
  return out;
}

export function createInitialManualFormData(
  partial?: Partial<ManualApplicationFormData>
): ManualApplicationFormData {
  return {
    insuredFullName: partial?.insuredFullName ?? '',
    insuredNumber: partial?.insuredNumber ?? '',
    dispensaryNameEn:
      partial?.dispensaryNameEn ?? 'ESI Dispensary Belawadi, Mysore - 570018',
    dispensaryNameKn:
      partial?.dispensaryNameKn ??
      'ಕಾರಾವಿ ಚಿಕಿತ್ಸಾಲಯ, ಬೆಳವಾಡಿ, ಮೈಸೂರು - 570018',
    claimedAmount: partial?.claimedAmount ?? '',
    isFamilyMember: partial?.isFamilyMember ?? false,
    familyDetails: partial?.familyDetails ?? '',
    patientRelations:
      partial?.patientRelations && partial.patientRelations.length > 0
        ? partial.patientRelations
        : ['Self'],
    otherRelationText: partial?.otherRelationText ?? '',
    familyMemberAge: partial?.familyMemberAge ?? '',
    prescriptionCount: partial?.prescriptionCount ?? '',
    cashBillCount: partial?.cashBillCount ?? '',
    address: partial?.address ?? '',
    mobileNumber: partial?.mobileNumber ?? '',
    place: partial?.place ?? 'Belawadi, Mysore',
    date: partial?.date ?? '',
    dcBillNumber: partial?.dcBillNumber ?? '',
    dcBillDate: partial?.dcBillDate ?? '',
    moRemarks: partial?.moRemarks ?? '',
    referredDetails: partial?.referredDetails ?? '',
    checklist: partial?.checklist
      ? { ...createEmptyChecklist(), ...partial.checklist }
      : createEmptyChecklist(),
    serialNumber: partial?.serialNumber ?? '',
    referenceNo: partial?.referenceNo ?? '',
  };
}

export interface ManualApplicationFormModalProps {
  initialVariant: ManualFormVariant;
  initialData: ManualApplicationFormData;
  onApplyToBillReceive?: (data: {
    insuredNumber: string;
    insuredFullName: string;
    mobileNumber: string;
    claimedAmount: string;
    patientRelations: PatientRelation[];
  }) => void;
  onClose: () => void;
}

const renderBiLabel = (
  lang: UiLanguage,
  en: string,
  kn: string,
  sep = ' / '
) => {
  if (lang === 'kn') return kn;
  if (lang === 'en') return en;
  return `${kn}${sep}${en}`;
};

function getDisplayRefLabel(data: ManualApplicationFormData): string {
  const ref = (data.referenceNo || '').trim();
  if (ref && ref.toUpperCase() !== 'JSON IMPORT') return ref;
  const sn = (data.serialNumber || '').trim();
  if (sn) return sn;
  return '';
}

function formatPatientFamilyDisplay(
  data: ManualApplicationFormData,
  lang: UiLanguage
): string {
  const otherRel = (data.otherRelationText || '').trim();
  const agesRaw = (data.familyMemberAge || '').trim();
  const famDetails = (data.familyDetails || '').trim();
  const nonSelfRels = data.patientRelations.filter((r) => r !== 'Self');
  const isFamily =
    data.isFamilyMember ||
    nonSelfRels.length > 0 ||
    Boolean(otherRel) ||
    Boolean(agesRaw) ||
    (Boolean(famDetails) && !/^self$/i.test(famDetails));

  if (!isFamily) {
    if (!data.insuredFullName.trim()) return '';
    return lang === 'kn'
      ? 'ಸ್ವಯಂ (ವಿಮಾದಾರರು)'
      : lang === 'both'
        ? 'Self / ಸ್ವಯಂ (ವಿಮಾದಾರರು)'
        : 'Self';
  }

  const parts: string[] = [];
  if (famDetails) {
    parts.push(famDetails);
  }
  if (otherRel && !famDetails.toLowerCase().includes(otherRel.toLowerCase())) {
    parts.push(otherRel);
  }
  if (!famDetails && !otherRel && nonSelfRels.length > 0) {
    parts.push(nonSelfRels.join(', '));
  } else if (famDetails && nonSelfRels.length > 0) {
    const missingRels = nonSelfRels.filter(
      (r) => !famDetails.toLowerCase().includes(r.toLowerCase())
    );
    if (missingRels.length > 0 && !otherRel.toLowerCase().includes('all family')) {
      parts.push(missingRels.join(', '));
    }
  }
  if (agesRaw) {
    const alreadyHasAges = parts.some((p) =>
      p.toLowerCase().includes(agesRaw.toLowerCase())
    );
    if (!alreadyHasAges) {
      parts.push(
        lang === 'kn'
          ? `ವಯಸ್ಸು: ${agesRaw} ವರ್ಷ`
          : `Age: ${agesRaw} yrs`
      );
    }
  }
  return parts.join(' · ');
}

function summarizeChecklistCounts(
  checklist: ManualApplicationFormData['checklist']
): { origTotal: number; copyTotal: number; enclosedCount: number; filledCount: number } {
  let origTotal = 0;
  let copyTotal = 0;
  let enclosedCount = 0;
  let filledCount = 0;
  for (const item of ABOVE_1000_CHECKLIST) {
    const row = checklist[item.no];
    if (!row) continue;
    const origNum = parseInt(String(row.orig || '').trim(), 10);
    const copyNum = parseInt(String(row.copy || '').trim(), 10);
    const hasOrig = String(row.orig || '').trim() !== '';
    const hasCopy = String(row.copy || '').trim() !== '';
    const hasEnc = row.enclosed === 'yes' || row.enclosed === 'no';
    if (Number.isFinite(origNum) && origNum > 0) origTotal += origNum;
    if (Number.isFinite(copyNum) && copyNum > 0) copyTotal += copyNum;
    if (row.enclosed === 'yes') enclosedCount += 1;
    if (hasOrig || hasCopy || hasEnc) filledCount += 1;
  }
  return { origTotal, copyTotal, enclosedCount, filledCount };
}

/** Shared official bilingual header with compact ESIS emblem (left) & live tracking QR (right). */
const OfficialFormHeader: React.FC<{
  lang: UiLanguage;
  qrDataUrl: string;
  referenceLabel: string;
  serialNumber?: string;
  hasDirectTrack: boolean;
  compact?: boolean;
  showQr?: boolean;
  rightMeta?: React.ReactNode;
}> = ({
  lang,
  qrDataUrl,
  referenceLabel,
  serialNumber,
  hasDirectTrack,
  compact = false,
  showQr = true,
  rightMeta,
}) => {
  const isKn = lang === 'kn';
  const isBoth = lang === 'both';
  const logoSize = compact ? 'w-10 h-10' : 'w-12 h-12';
  const qrSize = compact ? 'w-[46px] h-[46px]' : 'w-[54px] h-[54px]';

  return (
    <div
      className={`border-b-2 border-slate-900 flex items-center justify-between gap-2 ${
        compact ? 'pb-1.5 mb-1.5' : 'pb-2 mb-2'
      }`}
    >
      {/* Left: Compact ESIS emblem/logo */}
      <div className="shrink-0 flex items-center">
        <img
          src={OFFICE_INFO.logoPath}
          alt="ESIS Emblem"
          className={`${logoSize} object-contain`}
        />
      </div>

      {/* Center: Exact official bilingual header */}
      <div className="flex-1 min-w-0 text-center leading-tight">
        {(isKn || isBoth) && (
          <>
            <p
              className={`font-bold text-slate-900 ${
                compact
                  ? isBoth
                    ? 'text-[9.5px]'
                    : 'text-[11px]'
                  : isBoth
                    ? 'text-[11px]'
                    : 'text-[13px]'
              }`}
            >
              {OFFICIAL_HEADER.knLine1}
            </p>
            <p
              className={`font-semibold text-slate-800 ${
                compact
                  ? isBoth
                    ? 'text-[8.5px]'
                    : 'text-[9.8px]'
                  : isBoth
                    ? 'text-[9.8px]'
                    : 'text-[11.2px]'
              }`}
            >
              {OFFICIAL_HEADER.knLine2}
            </p>
          </>
        )}
        {(!isKn || isBoth) && (
          <>
            <p
              className={`font-bold text-slate-900 ${
                isBoth ? 'mt-0.5' : ''
              } ${
                compact
                  ? isBoth
                    ? 'text-[8.6px]'
                    : 'text-[10.8px]'
                  : isBoth
                    ? 'text-[10px]'
                    : 'text-[12.8px]'
              }`}
            >
              {OFFICIAL_HEADER.enLine1}
            </p>
            <p
              className={`font-semibold text-slate-700 ${
                compact
                  ? isBoth
                    ? 'text-[8px]'
                    : 'text-[9.5px]'
                  : isBoth
                    ? 'text-[9.2px]'
                    : 'text-[11px]'
              }`}
            >
              {OFFICIAL_HEADER.enLine2}
            </p>
          </>
        )}
      </div>

      {/* Right: Optional compact meta + live tracking QR code */}
      <div className="shrink-0 flex items-center gap-1.5">
        {rightMeta}
        {showQr && (
          <div className="flex flex-col items-center shrink-0">
            <div
              className={`${qrSize} border border-slate-800 rounded-sm bg-white flex items-center justify-center overflow-hidden p-[1px]`}
            >
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={
                    referenceLabel
                      ? `Track ${referenceLabel}`
                      : 'Track bill status QR'
                  }
                  className="w-full h-full object-contain"
                  style={{ imageRendering: 'pixelated' }}
                />
              ) : (
                <span className="text-[7px] font-mono text-slate-400">QR</span>
              )}
            </div>
            <span className="mt-[1px] text-[5.8px] font-semibold text-slate-700 leading-none whitespace-nowrap">
              {hasDirectTrack
                ? referenceLabel || serialNumber
                : isKn
                  ? 'ಸ್ಥಿತಿ ಟ್ರ್ಯಾಕ್'
                  : 'Scan to Track'}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};

/* ================= BELOW / UP TO ₹1,000 — 2-PAGE A5 LANDSCAPE (FRONT & BACK) ================= */
const Below1000PrintPages: React.FC<{
  data: ManualApplicationFormData;
  lang: UiLanguage;
  qrDataUrl: string;
  hasDirectTrack: boolean;
}> = ({ data, lang, qrDataUrl, hasDirectTrack }) => {
  const isKn = lang === 'kn';
  const isBoth = lang === 'both';
  const refLabel = getDisplayRefLabel(data);
  const numAmt = Number((data.claimedAmount || '').replace(/,/g, '')) || 0;

  const amountDisplay =
    numAmt > 0
      ? isKn
        ? `ರೂ. ${formatRsOffice(numAmt)}/- (${amountToWordsKn(numAmt)})`
        : isBoth
          ? `Rs. ${formatRsOffice(numAmt)}/- (${amountToWordsEn(numAmt)} / ${amountToWordsKn(numAmt)})`
          : `Rs. ${formatRsOffice(numAmt)}/- (${amountToWordsEn(numAmt)})`
      : '';
  const quickAmountText = numAmt > 0 ? `Rs. ${formatRsOffice(numAmt)}/-` : '—';

  const dispensaryText = isKn
    ? data.dispensaryNameKn || OFFICIAL_HEADER.knLine2
    : isBoth
      ? `${OFFICIAL_HEADER.knLine2} / ${OFFICIAL_HEADER.enLine2}`
      : data.dispensaryNameEn || OFFICIAL_HEADER.enLine2;

  const patientDisplay = formatPatientFamilyDisplay(data, lang);

  const addressAndMobile = [
    data.address?.trim(),
    data.mobileNumber?.trim()
      ? `${isKn ? 'ಮೊಬೈಲ್' : isBoth ? 'Mob / ಮೊ.' : 'Mobile'}: ${data.mobileNumber.trim()}`
      : '',
  ]
    .filter(Boolean)
    .join('   ·   ');

  const rows: Array<{
    no: number;
    kn: string;
    en: string;
    value: string;
    tall?: boolean;
  }> = [
    {
      no: 1,
      kn: 'ವಿಮಾದಾರರ ಹೆಸರು',
      en: 'Name of the Insured Person',
      value: data.insuredFullName,
    },
    {
      no: 2,
      kn: 'ವಿಮಾ ಸಂಖ್ಯೆ',
      en: 'Insurance (IP) Number',
      value: data.insuredNumber,
    },
    {
      no: 3,
      kn: 'ಯಾವ ಕಾ.ರಾ.ವಿ. ಚಿಕಿತ್ಸಾಲಯಕ್ಕೆ ಹೊಂದಿಕೊಂಡಿದೆ',
      en: 'Attached ESI Dispensary',
      value: dispensaryText,
    },
    {
      no: 4,
      kn: 'ಕ್ಲೈಂ ಮಾಡಿರುವ ಮೊತ್ತ (ಅಂಕಿ ಮತ್ತು ಅಕ್ಷರಗಳಲ್ಲಿ)',
      en: 'Claimed Amount (in figures & words)',
      value: amountDisplay,
      tall: true,
    },
    {
      no: 5,
      kn: 'ಚಿಕಿತ್ಸೆ ವಿಮಾದಾರರಿಗೋ / ಕುಟುಂಬ ಸದಸ್ಯರಿಗೋ? (ಹೆಸರು, ವಯಸ್ಸು, ಸಂಬಂಧ)',
      en: 'For IP or family member? (Name, Age & Relationship)',
      value: patientDisplay,
      tall: true,
    },
    {
      no: 6,
      kn: 'ಲಗತ್ತಿಸಿರುವ (ಪ್ರಿ) ಚೀಟಿಗಳ ಸಂಖ್ಯೆ',
      en: 'Number of prescriptions enclosed',
      value: data.prescriptionCount,
    },
    {
      no: 7,
      kn: 'ಲಗತ್ತಿಸಿರುವ ನಗದು ಬಿಲ್ಲುಗಳ ಸಂಖ್ಯೆ',
      en: 'Number of cash bills enclosed',
      value: data.cashBillCount,
    },
    {
      no: 8,
      kn: 'ವಿಮಾದಾರರ ವಿಳಾಸ ಮತ್ತು ಮೊಬೈಲ್ ಸಂಖ್ಯೆ',
      en: 'Address & Mobile Number of IP',
      value: addressAndMobile,
      tall: true,
    },
  ];

  const refLower = (data.referredDetails || '').trim().toLowerCase();
  const isRefYes = refLower.startsWith('yes') || refLower.startsWith('ಹೌದು');
  const isRefNo = refLower.startsWith('no') || refLower.startsWith('ಇಲ್ಲ');

  const sheetBaseClass =
    'manual-app-page manual-app-a5-sheet w-full max-w-[210mm] min-h-[148mm] mx-auto bg-white text-slate-900 border border-slate-300 rounded-lg p-3.5 sm:p-4 flex flex-col justify-between box-border print:border-0 print:rounded-none print:max-w-none print:mx-0';

  const footerTextLeft = `A5 Landscape · Flip on Short Edge${
    refLabel ? ` · Ref: ${refLabel}` : ''
  }`;

  return (
    <div className="space-y-4 print:space-y-0">
      {/* -------- PAGE 1 (FRONT) — A5 LANDSCAPE -------- */}
      <div className={sheetBaseClass}>
        <div>
          <OfficialFormHeader
            lang={lang}
            qrDataUrl={qrDataUrl}
            referenceLabel={refLabel}
            serialNumber={data.serialNumber}
            hasDirectTrack={hasDirectTrack}
            compact
            rightMeta={
              <div className="border border-slate-500 rounded px-1.5 py-0.5 text-[7.2px] leading-tight bg-slate-50 min-w-[92px]">
                <div className="flex justify-between gap-1">
                  <span className="font-semibold text-slate-600">
                    {data.referenceNo &&
                    data.referenceNo.toUpperCase() !== 'JSON IMPORT'
                      ? 'Ref:'
                      : 'S.No:'}
                  </span>
                  <span className="font-mono font-bold text-slate-900 truncate max-w-[58px]">
                    {refLabel || '______'}
                  </span>
                </div>
                <div className="flex justify-between gap-1 border-t border-slate-300 mt-0.5 pt-0.5">
                  <span className="font-semibold text-slate-600">DC Bill:</span>
                  <span className="font-mono text-slate-900 truncate max-w-[52px]">
                    {data.dcBillNumber || '______'}
                  </span>
                </div>
                <div className="flex justify-between gap-1">
                  <span className="font-semibold text-slate-600">Date:</span>
                  <span className="font-mono text-slate-900 truncate max-w-[52px]">
                    {data.dcBillDate || '______'}
                  </span>
                </div>
              </div>
            }
          />

          <div className="text-center mb-1.5">
            <p className="text-[8px] font-semibold text-slate-700 uppercase tracking-wide leading-tight">
              {isKn
                ? 'ರೂ. 1,000/- ಮತ್ತು ಒಳಗಿನ ವೈದ್ಯಕೀಯ ವೆಚ್ಚ ಮರುಪಾವತಿ · ಭಾಗ I'
                : isBoth
                  ? 'Part I · Below / Up to Rs. 1,000/- · ರೂ. 1,000/- ಮತ್ತು ಒಳಗಿನ'
                  : 'Part I · Medical Reimbursement Claim (Below / Up to Rs. 1,000/-)'}
            </p>
            <h2
              className={`font-bold text-slate-900 underline underline-offset-2 leading-tight mt-0.5 ${
                isBoth ? 'text-[10.8px]' : 'text-[12.2px]'
              }`}
            >
              {isKn
                ? 'ವಿಮಾದಾರರ ವೈದ್ಯಕೀಯ ವೆಚ್ಚ ಮರುಪಾವತಿ ಅರ್ಜಿ'
                : isBoth
                  ? "ವಿಮಾದಾರರ ವೈದ್ಯಕೀಯ ವೆಚ್ಚ ಮರುಪಾವತಿ ಅರ್ಜಿ / Insured Person's Medical Reimbursement Application"
                  : "Insured Person's Medical Reimbursement Application"}
            </h2>
          </div>

          <table
            className={`w-full table-fixed border-collapse border border-slate-900 ${
              isBoth ? 'text-[9px]' : 'text-[10.5px]'
            }`}
          >
            <tbody>
              {rows.map((r) => (
                <tr key={r.no}>
                  <td className="border border-slate-900 px-1 py-0.5 text-center font-bold w-[24px] align-top bg-slate-50/70">
                    {r.no}
                  </td>
                  <td className="border border-slate-900 px-1.5 py-0.5 w-[45%] align-top leading-tight">
                    {(isKn || isBoth) && (
                      <div className="font-semibold text-slate-900">{r.kn}</div>
                    )}
                    {(!isKn || isBoth) && (
                      <div
                        className={
                          isBoth
                            ? 'text-[7.8px] text-slate-700 leading-[1.12] mt-[1px]'
                            : 'font-semibold text-slate-900'
                        }
                      >
                        {r.en}
                      </div>
                    )}
                  </td>
                  <td
                    className={`border border-slate-900 px-1.5 py-0.5 align-top font-medium text-slate-900 leading-tight break-words ${
                      r.tall ? 'h-[28px]' : 'h-[19px]'
                    } ${r.no === 2 ? 'font-mono tracking-wide font-semibold' : ''}`}
                  >
                    {r.value || '\u00A0'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div
            className={`mt-2 flex items-end justify-between gap-4 text-slate-900 ${
              isBoth ? 'text-[9px]' : 'text-[10px]'
            }`}
          >
            <div className="space-y-1 min-w-0">
              <p className="flex items-baseline gap-1">
                <span className="font-semibold shrink-0">
                  {renderBiLabel(lang, 'Place:', 'ಸ್ಥಳ:')}
                </span>
                <span className="inline-block min-w-[130px] border-b border-dotted border-slate-700 px-1">
                  {data.place || '\u00A0'}
                </span>
              </p>
              <p className="flex items-baseline gap-1">
                <span className="font-semibold shrink-0">
                  {renderBiLabel(lang, 'Date:', 'ದಿನಾಂಕ:')}
                </span>
                <span className="inline-block min-w-[130px] border-b border-dotted border-slate-700 px-1 font-mono">
                  {data.date || '\u00A0'}
                </span>
              </p>
            </div>
            <div className="text-center min-w-[195px] shrink-0">
              <div className="h-8 border-b border-dotted border-slate-600 mb-0.5" />
              <p className="font-bold leading-tight text-[9.2px]">
                {renderBiLabel(
                  lang,
                  'Signature of the Insured Person',
                  'ವಿಮಾದಾರರ ಸಹಿ'
                )}
              </p>
            </div>
          </div>
        </div>

        {/* Single-line truncated footer */}
        <div className="pt-1 mt-1 border-t border-slate-300 flex items-center justify-between gap-3 text-[7px] text-slate-600 whitespace-nowrap overflow-hidden">
          <span className="truncate font-semibold">{footerTextLeft}</span>
          <span className="shrink-0 truncate">
            Page 1/2 (Front) · Turn over for Part II (MO Remarks)
          </span>
        </div>
      </div>

      {/* -------- PAGE 2 (BACK) — A5 LANDSCAPE -------- */}
      <div className={sheetBaseClass}>
        <div className="flex-1 flex flex-col">
          <OfficialFormHeader
            lang={lang}
            qrDataUrl={qrDataUrl}
            referenceLabel={refLabel}
            serialNumber={data.serialNumber}
            hasDirectTrack={hasDirectTrack}
            compact
            showQr={false}
            rightMeta={
              <div className="border border-slate-500 rounded px-2 py-0.5 bg-slate-50 text-[7.5px] leading-tight min-w-[155px]">
                <div className="flex justify-between gap-2">
                  <span className="font-semibold text-slate-600">IP No:</span>
                  <span className="font-mono font-bold text-slate-900">
                    {data.insuredNumber || '__________'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="font-semibold text-slate-600">Amount:</span>
                  <span className="font-mono font-bold text-slate-900">
                    {quickAmountText}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="font-semibold text-slate-600">Ref:</span>
                  <span className="font-mono text-slate-700 truncate max-w-[92px]">
                    {refLabel || '—'}
                  </span>
                </div>
              </div>
            }
          />

          <div className="text-center mb-1">
            <h2
              className={`font-bold text-slate-900 leading-tight ${
                isBoth ? 'text-[10px]' : 'text-[11.2px]'
              }`}
            >
              {renderBiLabel(
                lang,
                'Part II — Medical Officer Remarks & Recommendation',
                'ಭಾಗ II — ವೈದ್ಯಾಧಿಕಾರಿಗಳ ಷರಾ ಮತ್ತು ಶಿಫಾರಸು'
              )}
            </h2>
          </div>

          <div className="border-[1.5px] border-slate-900 rounded p-2.5 flex-1 flex flex-col justify-between gap-2">
            <div
              className={`space-y-2 ${isBoth ? 'text-[9px]' : 'text-[10.2px]'}`}
            >
              <div>
                <div className="flex gap-1.5 leading-snug">
                  <span className="font-bold shrink-0">1.</span>
                  <div>
                    {(isKn || isBoth) && (
                      <p className="font-semibold text-slate-900">
                        ವಿಮಾದಾರರು ಯಾವ ಸಂದರ್ಭದಲ್ಲಿ ಔಷಧಿಗಳನ್ನು ತೆರೆದ ಮಾರುಕಟ್ಟೆಯಲ್ಲಿ ಖರೀದಿಸಿರುತ್ತಾರೆ ಎಂಬುದಕ್ಕೆ ಚಿಕಿತ್ಸಾಲಯದ ವೈದ್ಯಾಧಿಕಾರಿಗಳ ಷರಾ ಮತ್ತು ಶಿಫಾರಸು:
                      </p>
                    )}
                    {(!isKn || isBoth) && (
                      <p
                        className={
                          isBoth
                            ? 'text-[8px] text-slate-700 mt-0.5'
                            : 'font-semibold text-slate-900'
                        }
                      >
                        Remarks and recommendation of the Dispensary Medical
                        Officer on the circumstances under which the Insured
                        Person purchased medicines from the open market:
                      </p>
                    )}
                  </div>
                </div>
                <div className="mt-1 ml-3.5 border border-slate-500 rounded min-h-[108px] p-2 whitespace-pre-wrap text-[9.5px] text-slate-900 leading-snug bg-white">
                  {data.moRemarks || '\u00A0'}
                </div>
              </div>

              <div>
                <div className="flex gap-1.5 leading-snug">
                  <span className="font-bold shrink-0">2.</span>
                  <div className="flex-1">
                    {(isKn || isBoth) && (
                      <p className="font-semibold text-slate-900">
                        ವಿಮಾದಾರರು / ಕುಟುಂಬದ ಸದಸ್ಯರನ್ನು ಕಾ.ರಾ.ವಿ. ಆಸ್ಪತ್ರೆ / ಸರ್ಕಾರಿ ಆಸ್ಪತ್ರೆಗೆ ಹೆಚ್ಚಿನ ಚಿಕಿತ್ಸೆಗಾಗಿ ಉಲ್ಲೇಖಿಸಲಾಗಿದೆಯೇ?:
                      </p>
                    )}
                    {(!isKn || isBoth) && (
                      <p
                        className={
                          isBoth
                            ? 'text-[8px] text-slate-700 mt-0.5'
                            : 'font-semibold text-slate-900'
                        }
                      >
                        Whether the Insured Person / family member was referred
                        to ESI Hospital / Government Hospital for further
                        treatment?:
                      </p>
                    )}
                    <div className="mt-1 flex items-center gap-5 text-[8.8px] font-semibold text-slate-900">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="inline-block w-3.5 h-3.5 border border-slate-900 text-center leading-[12px] text-[9px]">
                          {isRefYes ? '✓' : '\u00A0'}
                        </span>
                        <span>{renderBiLabel(lang, 'Yes', 'ಹೌದು')}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="inline-block w-3.5 h-3.5 border border-slate-900 text-center leading-[12px] text-[9px]">
                          {isRefNo ? '✓' : '\u00A0'}
                        </span>
                        <span>{renderBiLabel(lang, 'No', 'ಇಲ್ಲ')}</span>
                      </span>
                      <span className="text-[7.6px] font-normal text-slate-600">
                        {isKn
                          ? '(ಹೌದಾದರೆ, ಆಸ್ಪತ್ರೆ / ದಿನಾಂಕ ವಿವರ ಬರೆಯಿರಿ)'
                          : '(If Yes, mention Hospital / Date details below)'}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="mt-1 ml-3.5 border border-slate-500 rounded min-h-[62px] p-2 whitespace-pre-wrap text-[9.5px] text-slate-900 leading-snug bg-white">
                  {data.referredDetails || '\u00A0'}
                </div>
              </div>
            </div>

            {/* Date & Tall Wet-Ink IMO Signature & Rubber Stamp Block */}
            <div className="pt-1.5 flex items-end justify-between gap-6 text-[9.2px] text-slate-900">
              <div>
                <p className="flex items-baseline gap-1.5">
                  <span className="font-semibold shrink-0">
                    {renderBiLabel(lang, 'Date:', 'ದಿನಾಂಕ:')}
                  </span>
                  <span className="inline-block min-w-[125px] border-b border-dotted border-slate-700 px-1 font-mono">
                    {'\u00A0'}
                  </span>
                </p>
              </div>
              <div className="text-center min-w-[245px] shrink-0">
                <div className="h-[48px] border border-dashed border-slate-400 rounded-sm bg-white mb-0.5 flex items-end justify-center pb-0.5">
                  <span className="text-[6.5px] text-slate-400">
                    Signature &amp; Rubber Stamp
                  </span>
                </div>
                {(isKn || isBoth) && (
                  <p className="text-[9.5px] font-bold leading-tight">
                    ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿಗಳ ಸಹಿ ಮತ್ತು ಮೊಹರು
                  </p>
                )}
                {(!isKn || isBoth) && (
                  <p
                    className={
                      isBoth
                        ? 'text-[8px] font-semibold text-slate-700 mt-0.5'
                        : 'text-[9.8px] font-bold'
                    }
                  >
                    Signature and Seal of the Insurance Medical Officer
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Single-line truncated footer */}
        <div className="pt-1 mt-1 border-t border-slate-300 flex items-center justify-between gap-3 text-[7px] text-slate-600 whitespace-nowrap overflow-hidden">
          <span className="truncate font-semibold">{footerTextLeft}</span>
          <span className="shrink-0 truncate font-mono">
            Page 2/2 (Back) · Part II (MO Remarks)
          </span>
        </div>
      </div>
    </div>
  );
};

/* ================= ABOVE ₹1,000 — STRICTLY 2-PAGE A4 PORTRAIT ================= */
const Above1000PrintPages: React.FC<{
  data: ManualApplicationFormData;
  lang: UiLanguage;
  qrDataUrl: string;
  hasDirectTrack: boolean;
}> = ({ data, lang, qrDataUrl, hasDirectTrack }) => {
  const isKn = lang === 'kn';
  const isBoth = lang === 'both';
  const refLabel = getDisplayRefLabel(data);
  const numAmt = Number((data.claimedAmount || '').replace(/,/g, '')) || 0;

  const dispensaryText = isKn
    ? data.dispensaryNameKn || OFFICIAL_HEADER.knLine2
    : isBoth
      ? `${OFFICIAL_HEADER.knLine2} / ${OFFICIAL_HEADER.enLine2}`
      : data.dispensaryNameEn || OFFICIAL_HEADER.enLine2;

  const patientDisplay = formatPatientFamilyDisplay(data, lang);
  const checklistStats = summarizeChecklistCounts(data.checklist);

  // Strictly 10 rows so Row 10 is ALWAYS Mobile Number / ಮೊಬೈಲ್ ಸಂಖ್ಯೆ
  const appRows: Array<{
    no: number;
    kn: string;
    en: string;
    value: string;
    isAmount?: boolean;
  }> = [
    {
      no: 1,
      kn: 'ವಿಮಾದಾರರ ಹೆಸರು',
      en: 'Name of the Insured Person',
      value: data.insuredFullName,
    },
    {
      no: 2,
      kn: 'ವಿಮಾ ಸಂಖ್ಯೆ',
      en: 'Insurance (IP) Number',
      value: data.insuredNumber,
    },
    {
      no: 3,
      kn: 'ಹೊಂದಿಕೊಂಡಿರುವ ಕಾ.ರಾ.ವಿ. ಚಿಕಿತ್ಸಾಲಯ',
      en: 'Attached ESI Dispensary',
      value: dispensaryText,
    },
    {
      no: 4,
      kn: 'ಕುಟುಂಬ ಸದಸ್ಯರಾಗಿದ್ದಲ್ಲಿ; ಹೆಸರು, ಸಂಬಂಧ & ವಯಸ್ಸು',
      en: 'If family member: Name, Relationship & Age',
      value: patientDisplay,
    },
    {
      no: 5,
      kn: 'ಲಗತ್ತಿಸಿರುವ ವೈದ್ಯಕೀಯ ಚೀಟಿಗಳ ಸಂಖ್ಯೆ',
      en: 'Number of medical prescriptions enclosed',
      value: data.prescriptionCount,
    },
    {
      no: 6,
      kn: 'ಲಗತ್ತಿಸಿರುವ ನಗದು ಬಿಲ್‌ಗಳ ಸಂಖ್ಯೆ',
      en: 'Number of cash bills enclosed',
      value: data.cashBillCount,
    },
    {
      no: 7,
      kn: 'ಮರುಪಾವತಿಗೆ ಕೋರಿರುವ ಮೊತ್ತ',
      en: 'Amount claimed for reimbursement',
      value: numAmt > 0 ? formatRsOffice(numAmt) : '',
      isAmount: true,
    },
    {
      no: 8,
      kn: 'ವಿಮಾದಾರರ ಮನೆ ವಿಳಾಸ',
      en: 'Residential address of the Insured Person',
      value: data.address,
    },
    {
      no: 9,
      kn: 'ಗುರುತಿನ ಚೀಟಿ (ರೇಷನ್ / ಆಧಾರ್ / ಮತದಾರರ ಚೀಟಿ - ಐಚ್ಛಿಕ)',
      en: 'ID Proof Enclosed (Ration / Aadhaar / Voter ID - Optional)',
      value: '',
    },
    {
      no: 10,
      kn: 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ',
      en: 'Mobile Number',
      value: data.mobileNumber,
    },
  ];

  const page1Checklist = ABOVE_1000_CHECKLIST.slice(0, 12);
  const page2Checklist = ABOVE_1000_CHECKLIST.slice(12);

  const renderChecklistHead = () => (
    <thead>
      <tr
        className={`bg-slate-100 ${
          isBoth ? 'text-[8.2px]' : 'text-[9.8px]'
        }`}
      >
        <th
          className={`border border-slate-900 px-1 py-0.5 text-center ${
            isBoth ? 'w-[22px]' : 'w-[30px]'
          }`}
        >
          {isKn ? 'ಕ್ರ.ಸಂ.' : isBoth ? 'Sl.' : 'Sl. No.'}
        </th>
        <th className="border border-slate-900 px-1.5 py-0.5 text-left">
          {isKn
            ? 'ದಾಖಲಾತಿಗಳ ವಿವರ'
            : isBoth
              ? 'Document Details / ದಾಖಲಾತಿಗಳ ವಿವರ'
              : 'Document Details'}
        </th>
        <th
          className={`border border-slate-900 px-1 py-0.5 text-center ${
            isBoth ? 'w-[40px]' : 'w-[48px]'
          }`}
        >
          {isKn ? 'ಮೂಲ' : isBoth ? 'Orig./ಮೂಲ' : 'Original'}
        </th>
        <th
          className={`border border-slate-900 px-1 py-0.5 text-center ${
            isBoth ? 'w-[40px]' : 'w-[48px]'
          }`}
        >
          {isKn ? 'ನಕಲು' : isBoth ? 'Copy/ನಕಲು' : 'Copy'}
        </th>
        <th
          className={`border border-slate-900 px-1 py-0.5 text-center ${
            isBoth ? 'w-[66px]' : 'w-[80px]'
          }`}
        >
          {isKn ? 'ಸ್ಥಿತಿ' : isBoth ? 'Status/ಸ್ಥಿತಿ' : 'Enclosed'}
        </th>
      </tr>
    </thead>
  );

  const renderChecklistRows = (items: ChecklistDef[]) => {
    const cellPad = isBoth ? 'px-1 py-[2px]' : 'px-1.5 py-[3.5px]';
    return (
      <tbody>
        {items.map((item) => {
          const entry = data.checklist[item.no] || {
            orig: '',
            copy: '',
            enclosed: '',
          };
          const enclosedLabel =
            entry.enclosed === 'yes'
              ? isKn
                ? 'ಲಗತ್ತಿಸಿದೆ'
                : isBoth
                  ? 'ಲಗತ್ತಿಸಿದೆ / Yes'
                  : 'Yes'
              : entry.enclosed === 'no'
                ? isKn
                  ? 'ಲಗತ್ತಿಸಿಲ್ಲ'
                  : isBoth
                    ? 'ಲಗತ್ತಿಸಿಲ್ಲ / No'
                    : 'No'
                : '';

          return (
            <tr key={item.no}>
              <td
                className={`border border-slate-900 ${cellPad} text-center font-semibold align-top ${
                  isBoth ? 'text-[8.5px]' : 'text-[10px]'
                }`}
              >
                {item.no}
              </td>
              <td
                className={`border border-slate-900 ${cellPad} align-top leading-tight`}
              >
                {(isKn || isBoth) && (
                  <div
                    className={
                      isBoth
                        ? 'text-[8.3px] font-medium text-slate-900 leading-[1.15]'
                        : 'text-[10.2px] font-medium text-slate-900 leading-[1.22]'
                    }
                  >
                    {item.kn}
                  </div>
                )}
                {(!isKn || isBoth) && (
                  <div
                    className={
                      isBoth
                        ? 'text-[7.7px] text-slate-700 leading-[1.12]'
                        : 'text-[10.2px] font-medium text-slate-900 leading-[1.22]'
                    }
                  >
                    {item.en}
                  </div>
                )}
                {/* 3-column inline sub-items for Checklist Item #10 */}
                {item.subKn && item.subEn && (
                  <div
                    className={`mt-0.5 pl-1 grid grid-cols-3 gap-x-2 text-slate-800 ${
                      isBoth
                        ? 'text-[7.2px] leading-[1.1]'
                        : 'text-[8.8px] leading-[1.15]'
                    }`}
                  >
                    {item.subKn.map((sk, idx) => (
                      <div key={sk} className="min-w-0 break-words">
                        {(isKn || isBoth) && (
                          <div className="font-medium">{sk}</div>
                        )}
                        {(!isKn || isBoth) && (
                          <div className={isBoth ? 'text-slate-600' : 'font-medium'}>
                            {item.subEn![idx]}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </td>
              <td
                className={`border border-slate-900 ${cellPad} text-center font-mono align-middle ${
                  isBoth ? 'text-[8.3px]' : 'text-[9.8px]'
                }`}
              >
                {entry.orig || '\u00A0'}
              </td>
              <td
                className={`border border-slate-900 ${cellPad} text-center font-mono align-middle ${
                  isBoth ? 'text-[8.3px]' : 'text-[9.8px]'
                }`}
              >
                {entry.copy || '\u00A0'}
              </td>
              <td
                className={`border border-slate-900 ${cellPad} text-center font-semibold align-middle ${
                  isBoth ? 'text-[7.5px]' : 'text-[9px]'
                }`}
              >
                {enclosedLabel || '\u00A0'}
              </td>
            </tr>
          );
        })}
      </tbody>
    );
  };

  const singleLineFooter = (pageNo: number) => (
    <div className="pt-1 mt-1 border-t border-slate-300 flex items-center justify-between gap-3 text-[7.2px] text-slate-600 whitespace-nowrap overflow-hidden">
      <span className="truncate">
        {OFFICIAL_HEADER.enLine2}
        {refLabel ? ` · Ref: ${refLabel}` : ''}
        {data.dcBillNumber ? ` · DC Bill: ${data.dcBillNumber}` : ''}
      </span>
      <span className="shrink-0 truncate font-semibold">
        Page {pageNo}/2 · Above ₹1,000 Proforma
      </span>
    </div>
  );

  const hasOfficeOrMoNotes =
    Boolean(data.moRemarks?.trim()) || Boolean(data.referredDetails?.trim());

  const pageBoxClass =
    'manual-app-page manual-app-a4-sheet w-full max-w-[210mm] min-h-[278mm] mx-auto bg-white text-slate-900 border border-slate-300 rounded-xl p-4 sm:p-5 flex flex-col justify-between box-border print:border-0 print:rounded-none print:max-w-none print:mx-0 print:p-0';

  return (
    <div className="space-y-4 print:space-y-0">
      {/* -------- PAGE 1 — A4 PORTRAIT -------- */}
      <div className={pageBoxClass}>
        <div>
          <OfficialFormHeader
            lang={lang}
            qrDataUrl={qrDataUrl}
            referenceLabel={refLabel}
            serialNumber={data.serialNumber}
            hasDirectTrack={hasDirectTrack}
          />

          {/* Proforma Heading & DC Bill No. / Date */}
          <div className={`text-center ${isBoth ? 'mb-1 leading-tight' : 'mb-1.5 leading-snug'}`}>
            <p className={isBoth ? 'text-[8.6px] font-bold' : 'text-[10.5px] font-bold'}>
              {isKn ? 'ನಮೂನೆ' : isBoth ? 'PROFORMA / ನಮೂನೆ' : 'PROFORMA'}
            </p>
            {(isKn || isBoth) && (
              <p
                className={
                  isBoth
                    ? 'text-[8.2px] font-semibold leading-tight mt-[1px]'
                    : 'text-[10.2px] font-semibold leading-snug mt-0.5'
                }
              >
                ವಿಮಾದಾರರ ವೈದ್ಯಕೀಯ ವೆಚ್ಚ ರೂ. 1,000/- ಕ್ಕೂ ಮೇಲ್ಪಟ್ಟು / ರೂ. 5,000/- ಕ್ಕೂ ಒಳಪಟ್ಟು / ರೂ. 5,000/- ಕ್ಕೂ ಮೇಲ್ಪಟ್ಟು ಹಾಗೂ ಉತ್ಕೃಷ್ಟ ತಜ್ಞ ಚಿಕಿತ್ಸೆ ಮರುಪಾವತಿ ಮಂಜೂರಾತಿಗಾಗಿ ಸಲ್ಲಿಸಬೇಕಾದ ದಾಖಲಾತಿಗಳ ವಿವರಗಳು
              </p>
            )}
            {(!isKn || isBoth) && (
              <p
                className={
                  isBoth
                    ? 'text-[7.7px] text-slate-700 leading-tight'
                    : 'text-[10.2px] font-semibold leading-snug mt-0.5'
                }
              >
                Details of documents required for sanction of Medical Reimbursement above Rs. 1,000/-, up to Rs. 5,000/-, above Rs. 5,000/- &amp; Super Specialty Treatment
              </p>
            )}
            <div
              className={`mt-1 flex flex-wrap items-center justify-center gap-x-6 gap-y-0.5 font-bold ${
                isBoth ? 'text-[8.8px]' : 'text-[10.2px]'
              }`}
            >
              <span className="inline-flex items-baseline gap-1">
                <span>{renderBiLabel(lang, 'D.C. Bill No.:', 'ಡಿ.ಸಿ. ಬಿಲ್ ಸಂಖ್ಯೆ:')}</span>
                <span className="inline-block min-w-[95px] border-b border-dotted border-slate-700 px-1 font-mono">
                  {data.dcBillNumber || '\u00A0'}
                </span>
              </span>
              <span className="inline-flex items-baseline gap-1">
                <span>{renderBiLabel(lang, 'D.C. Bill Date:', 'ಡಿ.ಸಿ. ದಿನಾಂಕ:')}</span>
                <span className="inline-block min-w-[85px] border-b border-dotted border-slate-700 px-1 font-mono">
                  {data.dcBillDate || '\u00A0'}
                </span>
              </span>
              {refLabel && (
                <span className="inline-flex items-baseline gap-1">
                  <span>{isKn ? 'ಉಲ್ಲೇಖ:' : 'Ref:'}</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {refLabel}
                  </span>
                </span>
              )}
            </div>
            <h2
              className={`mt-1 font-bold underline underline-offset-2 leading-tight ${
                isBoth ? 'text-[10.8px]' : 'text-[12.8px]'
              }`}
            >
              {isKn
                ? 'ವಿಮಾದಾರರ ವೈದ್ಯಕೀಯ ವೆಚ್ಚ ಮರುಪಾವತಿ ಅರ್ಜಿ'
                : isBoth
                  ? 'ವಿಮಾದಾರರ ವೈದ್ಯಕೀಯ ವೆಚ್ಚ ಮರುಪಾವತಿ ಅರ್ಜಿ / Medical Reimbursement Application'
                  : "Insured Person's Medical Reimbursement Application"}
            </h2>
          </div>

          {/* 10-Row Application Table — Row 10 strictly aligned to Mobile Number / ಮೊಬೈಲ್ ಸಂಖ್ಯೆ */}
          <table
            className={`w-full table-fixed border-collapse border border-slate-900 ${
              isBoth ? 'text-[8.6px]' : 'text-[10.2px]'
            }`}
          >
            <tbody>
              {appRows.map((r) => (
                <tr key={r.no}>
                  <td
                    className={`border border-slate-900 px-1 text-center font-semibold align-top ${
                      isBoth ? 'py-[2px] w-[24px]' : 'py-[3px] w-[30px]'
                    }`}
                  >
                    {r.no}
                  </td>
                  <td
                    className={`border border-slate-900 px-1.5 align-top leading-tight ${
                      isBoth ? 'py-[2px] w-[46%]' : 'py-[3px] w-[46%]'
                    }`}
                  >
                    {(isKn || isBoth) && (
                      <span className="font-semibold text-slate-900">{r.kn}</span>
                    )}
                    {isBoth && (
                      <span className="block text-[7.6px] text-slate-700 leading-[1.1]">
                        {r.en}
                      </span>
                    )}
                    {!isKn && !isBoth && (
                      <span className="font-semibold text-slate-900">{r.en}</span>
                    )}
                  </td>
                  <td
                    className={`border border-slate-900 px-2 align-top font-medium leading-tight break-words ${
                      isBoth ? 'py-[2px]' : 'py-[3px]'
                    } ${
                      r.no === 2 || r.no === 10
                        ? 'font-mono tracking-wide font-semibold'
                        : ''
                    } ${
                      r.no === 8
                        ? isBoth
                          ? 'min-h-[24px] h-[24px]'
                          : 'min-h-[30px] h-[30px]'
                        : ''
                    }`}
                  >
                    {r.isAmount ? (
                      <span>
                        {isKn ? 'ರೂ. ' : 'Rs. '}
                        <span className="font-mono font-semibold">
                          {r.value || ''}
                        </span>
                      </span>
                    ) : (
                      r.value || '\u00A0'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Place / Date / Comfortable IP Signature Box (Page 1) */}
          <div
            className={`mt-2 flex items-end justify-between gap-6 ${
              isBoth ? 'text-[8.8px]' : 'text-[10.2px]'
            }`}
          >
            <div className="space-y-1 min-w-0">
              <p className="flex items-baseline gap-1.5 flex-wrap">
                <span className="font-semibold shrink-0">
                  {renderBiLabel(lang, 'Place:', 'ಸ್ಥಳ:')}
                </span>
                <span className="inline-block min-w-[130px] border-b border-dotted border-slate-700 px-1.5">
                  {data.place || '\u00A0'}
                </span>
              </p>
              <p className="flex items-baseline gap-1.5 flex-wrap">
                <span className="font-semibold shrink-0">
                  {renderBiLabel(lang, 'Date:', 'ದಿನಾಂಕ:')}
                </span>
                <span className="inline-block min-w-[130px] border-b border-dotted border-slate-700 px-1.5 font-mono">
                  {data.date || '\u00A0'}
                </span>
              </p>
            </div>
            <div className="text-center min-w-[215px] shrink-0">
              <div
                className={`${
                  isBoth ? 'h-[34px]' : 'h-[40px]'
                } border border-dashed border-slate-400 rounded-sm bg-white mb-0.5 flex items-end justify-center pb-0.5`}
              >
                <span className="text-[6.5px] text-slate-400">
                  IP Signature
                </span>
              </div>
              <p
                className={`font-bold leading-tight ${
                  isBoth ? 'text-[9px]' : 'text-[10.2px]'
                }`}
              >
                {renderBiLabel(
                  lang,
                  'Signature of the Insured Person',
                  'ವಿಮಾದಾರರ ಸಹಿ'
                )}
              </p>
            </div>
          </div>

          {/* Checklist Heading + Optional Summary Counts */}
          <div
            className={`mt-2 mb-1 flex flex-wrap items-center justify-between gap-2 ${
              isBoth ? 'text-[9.2px]' : 'text-[10.6px]'
            }`}
          >
            <h3 className="font-bold leading-tight">
              {renderBiLabel(
                lang,
                'Medical Reimbursement Documents Checklist (1–23)',
                'ವೈದ್ಯಕೀಯ ವೆಚ್ಚ ದಾಖಲಾತಿಗಳ ಪಟ್ಟಿ (1–23)'
              )}
            </h3>
            {checklistStats.filledCount > 0 && (
              <span className="font-mono text-[7.8px] font-semibold text-slate-700 bg-slate-100 border border-slate-300 rounded px-1.5 py-0.5">
                Orig: {checklistStats.origTotal} · Copy:{' '}
                {checklistStats.copyTotal} · Enclosed:{' '}
                {checklistStats.enclosedCount}/23
              </span>
            )}
          </div>

          <table
            className={`manual-checklist-table ${
              isBoth ? 'checklist-compact' : ''
            } w-full table-fixed border-collapse border border-slate-900`}
          >
            {renderChecklistHead()}
            {renderChecklistRows(page1Checklist)}
          </table>
        </div>

        {singleLineFooter(1)}
      </div>

      {/* -------- PAGE 2 — A4 PORTRAIT -------- */}
      <div className={pageBoxClass}>
        <div>
          {/* Compact Top Reference Strip */}
          <div
            className={`flex items-center justify-between gap-3 pb-1 mb-1.5 border-b border-slate-400 whitespace-nowrap overflow-hidden ${
              isBoth ? 'text-[8.5px]' : 'text-[9.5px]'
            } text-slate-700`}
          >
            <span className="truncate">
              <strong className="text-slate-900">
                {renderBiLabel(lang, 'IP No.:', 'ವಿಮಾ ಸಂ.:')}
              </strong>{' '}
              <span className="font-mono text-slate-900">
                {data.insuredNumber || '____________'}
              </span>
            </span>
            <span className="font-bold text-slate-900 shrink-0">
              Page 2 / 2
            </span>
            <span className="truncate text-right">
              <strong className="text-slate-900">
                {renderBiLabel(lang, 'Name:', 'ಹೆಸರು:')}
              </strong>{' '}
              <span className="text-slate-900">
                {data.insuredFullName || '________________'}
              </span>
            </span>
          </div>

          <table
            className={`manual-checklist-table ${
              isBoth ? 'checklist-compact' : ''
            } w-full table-fixed border-collapse border border-slate-900`}
          >
            {renderChecklistHead()}
            {renderChecklistRows(page2Checklist)}
          </table>

          {/* Optional MO Remarks / Referred Hospital line if entered */}
          {hasOfficeOrMoNotes && (
            <div
              className={`mt-1.5 border border-slate-400 rounded px-2 py-1 bg-slate-50/60 leading-snug ${
                isBoth ? 'text-[8px]' : 'text-[9px]'
              }`}
            >
              {data.moRemarks?.trim() && (
                <p>
                  <strong>
                    {renderBiLabel(lang, 'MO Remarks:', 'ವೈದ್ಯಾಧಿಕಾರಿಗಳ ಷರಾ:')}
                  </strong>{' '}
                  {data.moRemarks.trim()}
                </p>
              )}
              {data.referredDetails?.trim() && (
                <p className="mt-0.5">
                  <strong>
                    {renderBiLabel(
                      lang,
                      'Referred Hospital Details:',
                      'ಉಲ್ಲೇಖಿತ ಆಸ್ಪತ್ರೆ ವಿವರ:'
                    )}
                  </strong>{' '}
                  {data.referredDetails.trim()}
                </p>
              )}
            </div>
          )}

          {/* Medical Officer Block 1: Verification Certification + Tall Wet-Ink Stamp Box */}
          <div
            className={`mt-2 pt-1.5 border-t border-slate-300 ${
              isBoth ? 'text-[8.6px] leading-tight' : 'text-[10px] leading-snug'
            }`}
          >
            {(isKn || isBoth) && (
              <p className="text-center font-semibold underline underline-offset-2">
                ಮೇಲ್ಕಂಡ ಎಲ್ಲಾ ದಾಖಲಾತಿಗಳನ್ನು ಪರಿಶೀಲಿಸಿ ಎಲ್ಲ ಸರಿಯಾಗಿರುವುದಾಗಿ ಈ ಮೂಲಕ ದೃಢೀಕರಿಸಲಾಗಿದೆ.
              </p>
            )}
            {(!isKn || isBoth) && (
              <p
                className={`text-center ${
                  isBoth
                    ? 'text-[7.9px] text-slate-700 mt-0.5'
                    : 'font-semibold underline underline-offset-2'
                }`}
              >
                Certified that all the above documents have been verified and
                found to be correct.
              </p>
            )}
            <div className="mt-1.5 flex items-end justify-between gap-4">
              <div className="text-[8px] text-slate-600">
                <span>{renderBiLabel(lang, 'Date:', 'ದಿನಾಂಕ:')}</span>{' '}
                <span className="inline-block min-w-[90px] border-b border-dotted border-slate-600">
                  {'\u00A0'}
                </span>
              </div>
              <div className="text-center min-w-[235px] shrink-0">
                <div
                  className={`${
                    isBoth ? 'h-[52px]' : 'h-[58px]'
                  } border border-dashed border-slate-400 rounded-sm bg-white mb-0.5 flex items-end justify-center pb-0.5`}
                >
                  <span className="text-[6.5px] text-slate-400">
                    MO Signature &amp; Rubber Stamp
                  </span>
                </div>
                <p
                  className={`font-bold leading-tight ${
                    isBoth ? 'text-[8.8px]' : 'text-[10px]'
                  }`}
                >
                  {isKn
                    ? 'ಆಡಳಿತ ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿ'
                    : isBoth
                      ? 'ಆಡಳಿತ ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿ / Admin. Insurance Medical Officer'
                      : 'Administrative Insurance Medical Officer'}
                </p>
              </div>
            </div>
          </div>

          {/* Medical Officer Block 2: Recommendation + Tall Wet-Ink Stamp Box */}
          <div
            className={`mt-2 pt-1.5 border-t border-slate-300 ${
              isBoth ? 'text-[8.4px] leading-[1.24]' : 'text-[9.8px] leading-snug'
            }`}
          >
            <h4
              className={`text-center font-bold mb-1 ${
                isBoth ? 'text-[9.2px]' : 'text-[10.6px]'
              }`}
            >
              {isKn
                ? 'ಆಡಳಿತ ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿಗಳಿಂದ ವಿಮಾದಾರರ ವೈದ್ಯಕೀಯ ವೆಚ್ಚದ ಬಗ್ಗೆ ಶಿಫಾರಸು'
                : isBoth
                  ? 'ಆಡಳಿತ ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿಗಳಿಂದ ಶಿಫಾರಸು / Recommendation of Admin. IMO'
                  : 'Recommendation of the Administrative Insurance Medical Officer'}
            </h4>
            {(isKn || isBoth) && (
              <p className="text-justify">
                ವಿಮಾದಾರರು ಸಲ್ಲಿಸಿರುವ ಮೇಲ್ಕಂಡ ಎಲ್ಲಾ ದಾಖಲಾತಿಗಳನ್ನು ನಾನು ಪರಿಶೀಲಿಸಿದ್ದು ಕೋರಿರುವ ವೈದ್ಯಕೀಯ ವೆಚ್ಚವು ಪ್ರಾಮಾಣಿಕತೆಯಿಂದ ಕೂಡಿದ್ದು, ಸದರಿ ಮೊತ್ತಕ್ಕೆ ಡಿ.ಸಿ. ಬಿಲ್ ಸಂಖ್ಯೆ:{' '}
                <span className="inline-block min-w-[85px] border-b border-dotted border-slate-700 px-1 text-center font-mono">
                  {data.dcBillNumber || '\u00A0'}
                </span>{' '}
                ದಿನಾಂಕ:{' '}
                <span className="inline-block min-w-[75px] border-b border-dotted border-slate-700 px-1 text-center font-mono">
                  {data.dcBillDate || '\u00A0'}
                </span>{' '}
                ರಲ್ಲಿ ತಯಾರಿಸಿ ಎಲ್ಲಾ ದಾಖಲೆಗಳನ್ನು ಈ ಪತ್ರದೊಂದಿಗೆ ಲಗತ್ತಿಸಿ ಮುಂದಿನ ಕ್ರಮಕ್ಕಾಗಿ ವೈದ್ಯಕೀಯ ಅಧೀಕ್ಷಕರು, ಕಾ.ರಾ.ವಿ. ಆಸ್ಪತ್ರೆ ಇವರಿಗೆ ಸಲ್ಲಿಸಲಾಗಿದೆ.
              </p>
            )}
            {(!isKn || isBoth) && (
              <p
                className={`text-justify ${
                  isBoth
                    ? 'mt-0.5 text-[7.8px] text-slate-700 leading-[1.18]'
                    : 'mt-1'
                }`}
              >
                Having verified all the above documents submitted by the Insured
                Person, the claim is found genuine. Prepared D.C. Bill No.{' '}
                <span className="inline-block min-w-[80px] border-b border-dotted border-slate-700 px-1 text-center font-mono">
                  {data.dcBillNumber || '\u00A0'}
                </span>{' '}
                dated{' '}
                <span className="inline-block min-w-[70px] border-b border-dotted border-slate-700 px-1 text-center font-mono">
                  {data.dcBillDate || '\u00A0'}
                </span>{' '}
                and forwarded along with all enclosures to the Medical
                Superintendent, ESI Hospital for further action.
              </p>
            )}
            <div className="mt-1.5 flex items-end justify-between gap-4">
              <div className="text-[8px] text-slate-600">
                <span>{renderBiLabel(lang, 'Date:', 'ದಿನಾಂಕ:')}</span>{' '}
                <span className="inline-block min-w-[90px] border-b border-dotted border-slate-600">
                  {'\u00A0'}
                </span>
              </div>
              <div className="text-center min-w-[235px] shrink-0">
                <div
                  className={`${
                    isBoth ? 'h-[52px]' : 'h-[58px]'
                  } border border-dashed border-slate-400 rounded-sm bg-white mb-0.5 flex items-end justify-center pb-0.5`}
                >
                  <span className="text-[6.5px] text-slate-400">
                    MO Signature &amp; Rubber Stamp
                  </span>
                </div>
                <p
                  className={`font-bold leading-tight ${
                    isBoth ? 'text-[8.8px]' : 'text-[10px]'
                  }`}
                >
                  {isKn
                    ? 'ಆಡಳಿತ ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿ'
                    : isBoth
                      ? 'ಆಡಳಿತ ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿ / Admin. Insurance Medical Officer'
                      : 'Administrative Insurance Medical Officer'}
                </p>
              </div>
            </div>
          </div>

          {/* Notes Block */}
          <div
            className={`mt-2 pt-1.5 border-t border-slate-300 space-y-0.5 ${
              isBoth ? 'text-[7.8px] leading-[1.18]' : 'text-[9.2px] leading-snug'
            }`}
          >
            <p className="font-bold">{renderBiLabel(lang, 'Note:', 'ಸೂಚನೆ:')}</p>
            <ol className="list-decimal pl-4 space-y-0.5">
              <li>
                {(isKn || isBoth) && (
                  <span>
                    ರೂ. 5,000/- ಕ್ಕೂ ಮೇಲ್ಪಟ್ಟ ವೈದ್ಯಕೀಯ ವೆಚ್ಚದ ಬಿಲ್ಲನ್ನು ವೈದ್ಯಕೀಯ ಅಧೀಕ್ಷಕರು, ಕಾ.ರಾ.ವಿ. ಆಸ್ಪತ್ರೆ ಇವರ ಮಂಜೂರಾತಿಗಾಗಿ ನಮೂನೆಯ ಪ್ರಕಾರ ಪರಿಶೀಲಿಸಿ ಸ್ಪಷ್ಟ ಶಿಫಾರಸಿನೊಂದಿಗೆ ಸಲ್ಲಿಸುವುದು.
                  </span>
                )}
                {(!isKn || isBoth) && (
                  <span
                    className={
                      isBoth ? 'block text-[7.3px] text-slate-700' : ''
                    }
                  >
                    Claims above Rs. 5,000/- shall be scrutinized as per the
                    proforma and forwarded with clear recommendation to MS, ESI
                    Hospital for sanction.
                  </span>
                )}
              </li>
              <li>
                {(isKn || isBoth) && (
                  <span>
                    ಉತ್ಕೃಷ್ಟ ತಜ್ಞ ಚಿಕಿತ್ಸೆಗೆ ಸಂಬಂಧಿಸಿದ ವೈದ್ಯಕೀಯ ವೆಚ್ಚ ಮರುಪಾವತಿ ಬಗ್ಗೆ ಎಲ್ಲಾ ವಿವರಗಳೊಂದಿಗೆ ವೈದ್ಯಕೀಯ ಅಧೀಕ್ಷಕರು, ಕಾ.ರಾ.ವಿ. ಆಸ್ಪತ್ರೆ ಇವರಿಗೆ ಕಳುಹಿಸಿ ನಿರ್ದೇಶನಾಲಯಕ್ಕೆ ಸಲ್ಲಿಸುವುದು.
                  </span>
                )}
                {(!isKn || isBoth) && (
                  <span
                    className={
                      isBoth ? 'block text-[7.3px] text-slate-700' : ''
                    }
                  >
                    Super Specialty claims shall be sent with complete proforma
                    details to MS, ESI Hospital for onward submission to the
                    Directorate.
                  </span>
                )}
              </li>
            </ol>
          </div>

          {/* Undertaking Block + Comfortable IP Signature Box */}
          <div
            className={`mt-2 pt-1.5 border-t border-slate-400 ${
              isBoth ? 'text-[8.4px] leading-[1.24]' : 'text-[9.8px] leading-snug'
            }`}
          >
            <h4
              className={`text-center font-bold underline underline-offset-2 mb-1 ${
                isBoth ? 'text-[9.4px]' : 'text-[10.8px]'
              }`}
            >
              {renderBiLabel(lang, 'UNDERTAKING', 'ಮುಚ್ಚಳಿಕೆ')}
            </h4>
            {(isKn || isBoth) && (
              <p className="text-justify">
                ವಿಮಾದಾರರಾದ ನಾನು{' '}
                <span className="inline-block min-w-[125px] border-b border-dotted border-slate-700 px-1 text-center font-medium">
                  {data.insuredFullName || '\u00A0'}
                </span>{' '}
                ವಿಮಾ ಸಂಖ್ಯೆ{' '}
                <span className="inline-block min-w-[95px] border-b border-dotted border-slate-700 px-1 text-center font-mono">
                  {data.insuredNumber || '\u00A0'}
                </span>{' '}
                ಆಗಿದ್ದು, ನನ್ನ ಹಾಗೂ ನನ್ನ ಕುಟುಂಬವರ್ಗದವರು ತುರ್ತು ಸಂದರ್ಭದಲ್ಲಿ ಖಾಸಗಿ ಆಸ್ಪತ್ರೆಯಲ್ಲಿ ವೈದ್ಯಕೀಯ ಸೌಲಭ್ಯವನ್ನು ಪಡೆದಿದ್ದು ಇದಕ್ಕೆ ತಗಲುವ ವೆಚ್ಚವನ್ನು ಸರ್ಕಾರದ ನಿಯಮಾನುಸಾರ ಮರುಪಾವತಿ ಮಾಡಲು ಒಪ್ಪಿರುತ್ತೇನೆ.
              </p>
            )}
            {(!isKn || isBoth) && (
              <p
                className={`text-justify ${
                  isBoth
                    ? 'mt-0.5 text-[7.8px] text-slate-700 leading-[1.18]'
                    : 'mt-1'
                }`}
              >
                I,{' '}
                <span className="inline-block min-w-[120px] border-b border-dotted border-slate-700 px-1 text-center font-medium">
                  {data.insuredFullName || '\u00A0'}
                </span>
                , IP No.{' '}
                <span className="inline-block min-w-[90px] border-b border-dotted border-slate-700 px-1 text-center font-mono">
                  {data.insuredNumber || '\u00A0'}
                </span>
                , state that I/my family member obtained emergency treatment at
                a private hospital and agree to reimbursement as per Government
                rules without raising any objection.
              </p>
            )}
            <div className="mt-1.5 flex items-end justify-between gap-4">
              <div className="text-[8px] text-slate-600 space-y-0.5">
                <p>
                  {renderBiLabel(lang, 'Place:', 'ಸ್ಥಳ:')}{' '}
                  <span className="inline-block min-w-[100px] border-b border-dotted border-slate-600 px-1">
                    {data.place || '\u00A0'}
                  </span>
                </p>
                <p>
                  {renderBiLabel(lang, 'Date:', 'ದಿನಾಂಕ:')}{' '}
                  <span className="inline-block min-w-[100px] border-b border-dotted border-slate-600 px-1 font-mono">
                    {data.date || '\u00A0'}
                  </span>
                </p>
              </div>
              <div className="text-center min-w-[215px] shrink-0">
                <div
                  className={`${
                    isBoth ? 'h-[40px]' : 'h-[46px]'
                  } border border-dashed border-slate-400 rounded-sm bg-white mb-0.5 flex items-end justify-center pb-0.5`}
                >
                  <span className="text-[6.5px] text-slate-400">
                    IP Signature
                  </span>
                </div>
                <p
                  className={`font-bold leading-tight ${
                    isBoth ? 'text-[8.8px]' : 'text-[10px]'
                  }`}
                >
                  {renderBiLabel(
                    lang,
                    'Signature of the Insured Person',
                    'ವಿಮಾದಾರರ ಸಹಿ'
                  )}
                </p>
              </div>
            </div>
          </div>
        </div>

        {singleLineFooter(2)}
      </div>
    </div>
  );
};

export const ManualApplicationFormModal: React.FC<
  ManualApplicationFormModalProps
> = ({ initialVariant, initialData, onApplyToBillReceive, onClose }) => {
  const { bi } = useNudi();
  const [variant, setVariant] = useState<ManualFormVariant>(initialVariant);
  const [data, setData] = useState<ManualApplicationFormData>(initialData);
  const [lang, setLang] = useState<UiLanguage>('both');
  const [activeTab, setActiveTab] = useState<'edit' | 'checklist' | 'preview'>(
    'edit'
  );
  const [printing, setPrinting] = useState<boolean>(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const amountNum = useMemo(
    () => Number((data.claimedAmount || '').replace(/,/g, '')) || 0,
    [data.claimedAmount]
  );

  const hasDirectTrack = useMemo(() => {
    const ref = (data.referenceNo || '').trim();
    const sn = (data.serialNumber || '').trim();
    return Boolean(
      (ref && ref.toUpperCase() !== 'JSON IMPORT') || sn
    );
  }, [data.referenceNo, data.serialNumber]);

  const trackUrl = useMemo(
    () => buildFormTrackingUrl(data.referenceNo, data.serialNumber),
    [data.referenceNo, data.serialNumber]
  );

  useEffect(() => {
    let active = true;
    void QRCode.toDataURL(trackUrl, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 220,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [trackUrl]);

  useEffect(() => {
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready;
    }
    return () => {
      document.body.classList.remove('printing-manual-application');
      document.getElementById('dynamic-manual-app-print-style')?.remove();
    };
  }, []);

  const handlePrintNow = () => {
    flushSync(() => setPrinting(true));
    const styleId = 'dynamic-manual-app-print-style';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent =
      variant === 'below_1000'
        ? `@media print { @page { size: A5 landscape; margin: 0; @top-right { content: none !important; } } }`
        : `@media print { @page { size: A4 portrait; margin: 7.5mm 9mm 7.5mm 9mm; @top-right { content: none !important; } } }`;
    document.body.classList.add('printing-manual-application');
    const restoreTitle = setTempPrintTitle(
      `MR-Application-${
        variant === 'above_1000' ? 'Above-1000-A4' : 'Below-1000-A5-Duplex'
      }-${data.insuredNumber || 'Blank'}`
    );
    attachSafePrintCleanup(() => {
      restoreTitle();
      document.body.classList.remove('printing-manual-application');
      styleEl?.remove();
      setPrinting(false);
    });
    try {
      window.print();
    } catch {
      restoreTitle();
      document.body.classList.remove('printing-manual-application');
      styleEl?.remove();
      setPrinting(false);
    }
  };

  const handleClearBlank = () => {
    setData(
      createInitialManualFormData({
        dispensaryNameEn: OFFICIAL_HEADER.enLine2,
        dispensaryNameKn: OFFICIAL_HEADER.knLine2,
        place: '',
        date: '',
      })
    );
  };

  const handleSendToBillReceive = () => {
    if (!onApplyToBillReceive) return;
    const relations: PatientRelation[] = data.isFamilyMember
      ? data.patientRelations.filter((r) => r !== 'Self').length > 0
        ? data.patientRelations.filter((r) => r !== 'Self')
        : ['Spouse']
      : ['Self'];
    onApplyToBillReceive({
      insuredNumber: data.insuredNumber.replace(/\D/g, '').slice(0, 10),
      insuredFullName: data.insuredFullName.trim().toUpperCase(),
      mobileNumber: data.mobileNumber.replace(/\D/g, '').slice(0, 10),
      claimedAmount: data.claimedAmount.trim(),
      patientRelations: relations,
    });
    onClose();
  };

  const toggleRelation = (rel: PatientRelation) => {
    setData((prev) => {
      const exists = prev.patientRelations.includes(rel);
      const next = exists
        ? prev.patientRelations.filter((x) => x !== rel)
        : [...prev.patientRelations, rel];
      const safeNext: PatientRelation[] = next.length > 0 ? next : ['Self'];
      return {
        ...prev,
        patientRelations: safeNext,
        isFamilyMember: safeNext.some((r) => r !== 'Self'),
      };
    });
  };

  const renderPages = () =>
    variant === 'below_1000' ? (
      <Below1000PrintPages
        data={data}
        lang={lang}
        qrDataUrl={qrDataUrl}
        hasDirectTrack={hasDirectTrack}
      />
    ) : (
      <Above1000PrintPages
        data={data}
        lang={lang}
        qrDataUrl={qrDataUrl}
        hasDirectTrack={hasDirectTrack}
      />
    );

  let printPortal: React.ReactPortal | null = null;
  if (printing && typeof document !== 'undefined') {
    let portalEl = document.getElementById('manual-application-print-portal');
    if (!portalEl) {
      portalEl = document.createElement('div');
      portalEl.id = 'manual-application-print-portal';
      portalEl.className = 'hidden print:block';
      document.body.appendChild(portalEl);
    }
    printPortal = createPortal(renderPages(), portalEl);
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex flex-col p-2 sm:p-5 no-print">
      <div className="bg-white rounded-2xl border border-slate-200 max-w-5xl w-full mx-auto flex flex-col max-h-full overflow-hidden shadow-2xl">
        {/* Top Modal Header */}
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <FileText className="w-4 h-4 text-teal-700" />
                <span>
                  {variant === 'below_1000'
                    ? bi(
                        'MR Application Form — Below / Up to ₹1,000 (A5 Landscape)',
                        'ವೈದ್ಯಕೀಯ ವೆಚ್ಚ ಮರುಪಾವತಿ ಅರ್ಜಿ — ₹1,000 ಒಳಗೆ (A5 ಅಡ್ಡ)'
                      )
                    : bi(
                        'MR Application Form — Above ₹1,000 (A4 · 2 Pages)',
                        'ವೈದ್ಯಕೀಯ ವೆಚ್ಚ ಮರುಪಾವತಿ ಅರ್ಜಿ — ₹1,000 ಮೇಲ್ಪಟ್ಟು (A4 · 2 ಪುಟ)'
                      )}
                </span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {variant === 'below_1000'
                  ? bi(
                      'Strictly 2 Pages · A5 Landscape (210×148mm) · Front & Back ("Flip on Short Edge") · Official Header & Live QR',
                      '2 ಪುಟಗಳು · A5 ಅಡ್ಡ (210×148mm) · ಮುಂಭಾಗ & ಹಿಂಭಾಗ ("Flip on Short Edge") · ಲೆಟರ್‌ಹೆಡ್ & ಲೈವ್ QR'
                    )
                  : bi(
                      'Strictly 2 Pages · A4 Portrait (7.5mm T/B, 9mm L/R) · Row 10 Mobile No. · 23-Item Checklist · Tall MO Stamp Boxes',
                      '2 ಪುಟಗಳು · A4 (7.5mm ಮೇ/ಕೆ, 9mm ಎ/ಬ) · ಸಾಲು 10 ಮೊಬೈಲ್ ಸಂ. · 23 ದಾಖಲಾತಿ ಪಟ್ಟಿ · ವೈದ್ಯಾಧಿಕಾರಿ ಮುದ್ರೆ ಸ್ಥಳ'
                    )}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close application form"
              className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Controls row: Slab toggle + Both / EN / ಕನ್ನಡ segmented toggle + Tab toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setVariant('below_1000')}
                className={`h-8 px-2.5 text-xs font-semibold rounded-lg border transition-colors ${
                  variant === 'below_1000'
                    ? 'bg-teal-700 border-teal-700 text-white'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {bi('Up to ₹1,000', '₹1,000 ಒಳಗೆ')}
              </button>
              <button
                type="button"
                onClick={() => setVariant('above_1000')}
                className={`h-8 px-2.5 text-xs font-semibold rounded-lg border transition-colors ${
                  variant === 'above_1000'
                    ? 'bg-teal-700 border-teal-700 text-white'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {bi('Above ₹1,000', '₹1,000 ಮೇಲ್ಪಟ್ಟು')}
              </button>

              {/* Segmented language toggle: Both (default) / EN / ಕನ್ನಡ */}
              <div
                role="group"
                aria-label="Form Language"
                className="inline-flex rounded-lg border border-slate-300 bg-white overflow-hidden"
              >
                {(
                  [
                    { value: 'both', label: 'Both' },
                    { value: 'en', label: 'EN' },
                    { value: 'kn', label: 'ಕನ್ನಡ' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setLang(opt.value)}
                    aria-pressed={lang === opt.value}
                    className={`h-8 px-2.5 text-xs font-semibold transition-colors ${
                      lang === opt.value
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('edit')}
                className={`h-8 px-2.5 text-xs font-semibold rounded-lg border inline-flex items-center gap-1 ${
                  activeTab === 'edit'
                    ? 'bg-slate-800 border-slate-800 text-white'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{bi('Fill Form', 'ವಿವರ ಭರ್ತಿ')}</span>
              </button>
              {variant === 'above_1000' && (
                <button
                  type="button"
                  onClick={() => setActiveTab('checklist')}
                  className={`h-8 px-2.5 text-xs font-semibold rounded-lg border inline-flex items-center gap-1 ${
                    activeTab === 'checklist'
                      ? 'bg-slate-800 border-slate-800 text-white'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  <span>{bi('Checklist (23)', 'ದಾಖಲಾತಿ (23)')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveTab('preview')}
                className={`h-8 px-2.5 text-xs font-semibold rounded-lg border inline-flex items-center gap-1 ${
                  activeTab === 'preview'
                    ? 'bg-slate-800 border-slate-800 text-white'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{bi('Preview', 'ಪೂರ್ವವೀಕ್ಷಣೆ')}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="p-3 sm:p-4 overflow-y-auto flex-1 bg-slate-100 space-y-4">
          {activeTab === 'edit' && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <p className="text-xs text-slate-600">
                  {bi(
                    'Fill details below to print the official bilingual form or send to Bill Receive. Click "Clear for Blank Form" for empty copies.',
                    'ಕೆಳಗಿನ ವಿವರಗಳನ್ನು ಭರ್ತಿ ಮಾಡಿ ಮುದ್ರಿಸಿ ಅಥವಾ ಬಿಲ್ ಸ್ವೀಕೃತಿಗೆ ಕಳುಹಿಸಿ. ಖಾಲಿ ಪ್ರತಿಗಾಗಿ "ಖಾಲಿ ಫಾರ್ಮ್" ಒತ್ತಿ.'
                  )}
                </p>
                <button
                  type="button"
                  onClick={handleClearBlank}
                  className="h-8 px-2.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 inline-flex items-center gap-1"
                >
                  <Eraser className="w-3.5 h-3.5" />
                  <span>{bi('Clear for Blank Form', 'ಖಾಲಿ ಫಾರ್ಮ್')}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {bi('1. Insured Person Name', '1. ವಿಮಾದಾರರ ಹೆಸರು')}
                  </label>
                  <NudiInput
                    value={data.insuredFullName}
                    onValueChange={(v) =>
                      setData((p) => ({ ...p, insuredFullName: v }))
                    }
                    placeholder="Full name"
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {bi(
                      '2. IP Number (10 digits)',
                      '2. ವಿಮಾ ಸಂಖ್ಯೆ (10 ಅಂಕಿ)'
                    )}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={10}
                    value={data.insuredNumber}
                    onChange={(e) =>
                      setData((p) => ({
                        ...p,
                        insuredNumber: e.target.value
                          .replace(/\D/g, '')
                          .slice(0, 10),
                      }))
                    }
                    placeholder="10-digit IP number"
                    className="w-full h-9 px-2.5 font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {bi(
                      'Mobile Number (10 digits)',
                      'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ (10 ಅಂಕಿ)'
                    )}
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={data.mobileNumber}
                    onChange={(e) =>
                      setData((p) => ({
                        ...p,
                        mobileNumber: e.target.value
                          .replace(/\D/g, '')
                          .slice(0, 10),
                      }))
                    }
                    placeholder="10-digit mobile"
                    className="w-full h-9 px-2.5 font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {bi('Claimed Amount (Rs.)', 'ಕ್ಲೈಂ ಮೊತ್ತ (ರೂ.)')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={data.claimedAmount}
                    onChange={(e) => {
                      const val = e.target.value;
                      setData((p) => ({ ...p, claimedAmount: val }));
                      const n = Number(val) || 0;
                      if (n > 1000 && variant === 'below_1000') {
                        setVariant('above_1000');
                      }
                      if (n > 0 && n <= 1000 && variant === 'above_1000') {
                        setVariant('below_1000');
                      }
                    }}
                    placeholder="e.g. 850 or 2500"
                    className="w-full h-9 px-2.5 font-mono font-semibold border border-slate-300 rounded-lg"
                  />
                  {amountNum > 0 && (
                    <p className="mt-1 text-[11px] text-teal-800">
                      {amountNum <= 1000
                        ? bi(
                            'Auto-selected: Up to ₹1,000 (A5 Landscape)',
                            'ಸ್ವಯಂ ಆಯ್ಕೆ: ₹1,000 ಒಳಗೆ (A5 ಅಡ್ಡ)'
                          )
                        : bi(
                            'Auto-selected: Above ₹1,000 (A4 2-Page)',
                            'ಸ್ವಯಂ ಆಯ್ಕೆ: ₹1,000 ಮೇಲ್ಪಟ್ಟು (A4 2 ಪುಟ)'
                          )}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {bi('No. of Prescriptions', 'ಚೀಟಿಗಳ ಸಂಖ್ಯೆ')}
                  </label>
                  <input
                    type="text"
                    value={data.prescriptionCount}
                    onChange={(e) =>
                      setData((p) => ({
                        ...p,
                        prescriptionCount: e.target.value,
                      }))
                    }
                    placeholder="e.g. 2"
                    className="w-full h-9 px-2.5 font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {bi('No. of Cash Bills', 'ನಗದು ಬಿಲ್‌ಗಳ ಸಂಖ್ಯೆ')}
                  </label>
                  <input
                    type="text"
                    value={data.cashBillCount}
                    onChange={(e) =>
                      setData((p) => ({ ...p, cashBillCount: e.target.value }))
                    }
                    placeholder="e.g. 3"
                    className="w-full h-9 px-2.5 font-mono border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="block font-medium text-slate-700 mb-1">
                    {bi(
                      'Patient Relation to IP',
                      'ರೋಗಿಯು ವಿಮಾದಾರರಿಗೆ ಇರುವ ಸಂಬಂಧ'
                    )}
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {PATIENT_RELATION_OPTIONS.map((rel) => {
                      const active = data.patientRelations.includes(rel);
                      return (
                        <button
                          key={rel}
                          type="button"
                          onClick={() => toggleRelation(rel)}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded-md border ${
                            active
                              ? 'bg-teal-700 border-teal-700 text-white'
                              : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {rel}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {data.isFamilyMember && (
                  <>
                    <div className="sm:col-span-2 lg:col-span-3">
                      <label className="block font-medium text-slate-700 mb-1">
                        {bi(
                          'Family Member Name, Age & Relationship',
                          'ಕುಟುಂಬ ಸದಸ್ಯರ ಹೆಸರು, ವಯಸ್ಸು ಮತ್ತು ಸಂಬಂಧ'
                        )}
                      </label>
                      <NudiInput
                        value={data.familyDetails}
                        onValueChange={(v) =>
                          setData((p) => ({ ...p, familyDetails: v }))
                        }
                        placeholder="e.g. Lakshmi, Wife, 38 yrs"
                        className="w-full h-9 px-2.5 border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div className="sm:col-span-1 lg:col-span-2">
                      <label className="block font-medium text-slate-700 mb-1">
                        {bi(
                          'Multi-Family / Other Relation Text (Optional)',
                          'ಬಹು-ಕುಟುಂಬ / ಇತರೆ ಸಂಬಂಧ (ಐಚ್ಛಿಕ)'
                        )}
                      </label>
                      <NudiInput
                        value={data.otherRelationText || ''}
                        onValueChange={(v) =>
                          setData((p) => ({ ...p, otherRelationText: v }))
                        }
                        placeholder="e.g. All Family Members"
                        className="w-full h-9 px-2.5 border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        {bi(
                          'Age(s), comma-separated',
                          'ವಯಸ್ಸು (ಅಲ್ಪವಿರಾಮದಿಂದ)'
                        )}
                      </label>
                      <input
                        type="text"
                        value={data.familyMemberAge || ''}
                        onChange={(e) =>
                          setData((p) => ({
                            ...p,
                            familyMemberAge: e.target.value,
                          }))
                        }
                        placeholder="e.g. 38, 19"
                        className="w-full h-9 px-2.5 font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                  </>
                )}

                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="block font-medium text-slate-700 mb-1">
                    {bi('Residential Address', 'ವಿಮಾದಾರರ ಮನೆ ವಿಳಾಸ')}
                  </label>
                  <NudiInput
                    value={data.address}
                    onValueChange={(v) =>
                      setData((p) => ({ ...p, address: v }))
                    }
                    placeholder="Full address"
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {bi('Place', 'ಸ್ಥಳ')}
                  </label>
                  <NudiInput
                    value={data.place}
                    onValueChange={(v) => setData((p) => ({ ...p, place: v }))}
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {bi('Application Date (dd-mm-yyyy)', 'ದಿನಾಂಕ')}
                  </label>
                  <input
                    type="text"
                    value={data.date}
                    onChange={(e) =>
                      setData((p) => ({ ...p, date: e.target.value }))
                    }
                    placeholder="dd-mm-yyyy"
                    className="w-full h-9 px-2.5 font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      {bi('D.C. Bill No.', 'ಡಿ.ಸಿ. ಬಿಲ್ ಸಂ.')}
                    </label>
                    <input
                      type="text"
                      value={data.dcBillNumber}
                      onChange={(e) =>
                        setData((p) => ({
                          ...p,
                          dcBillNumber: e.target.value,
                        }))
                      }
                      placeholder="Optional"
                      className="w-full h-9 px-2 font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      {bi('D.C. Date', 'ಡಿ.ಸಿ. ದಿನಾಂಕ')}
                    </label>
                    <input
                      type="text"
                      value={data.dcBillDate}
                      onChange={(e) =>
                        setData((p) => ({ ...p, dcBillDate: e.target.value }))
                      }
                      placeholder="dd-mm-yyyy"
                      className="w-full h-9 px-2 font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                {/* MO Remarks & Referred Hospital stay editable for BOTH slabs */}
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="block font-medium text-slate-700 mb-1">
                    {bi(
                      'Medical Officer Remarks (Optional)',
                      'ವೈದ್ಯಾಧಿಕಾರಿಗಳ ಷರಾ (ಐಚ್ಛಿಕ)'
                    )}
                  </label>
                  <NudiInput
                    value={data.moRemarks}
                    onValueChange={(v) =>
                      setData((p) => ({ ...p, moRemarks: v }))
                    }
                    placeholder="Leave blank for doctor to write by hand after printing"
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="block font-medium text-slate-700 mb-1">
                    {bi(
                      'Referred Hospital Details (Optional)',
                      'ಉಲ್ಲೇಖಿತ ಆಸ್ಪತ್ರೆ ವಿವರ (ಐಚ್ಛಿಕ)'
                    )}
                  </label>
                  <NudiInput
                    value={data.referredDetails}
                    onValueChange={(v) =>
                      setData((p) => ({ ...p, referredDetails: v }))
                    }
                    placeholder="Leave blank to write by hand after printing"
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'checklist' && variant === 'above_1000' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-700">
                      <th className="px-2 py-2 text-center w-[40px]">#</th>
                      <th className="px-2 py-2 text-left">
                        {bi(
                          'Document Details (Leave blank for hand entry)',
                          'ದಾಖಲಾತಿಗಳ ವಿವರ'
                        )}
                      </th>
                      <th className="px-2 py-2 text-center w-[72px]">
                        {bi('Original', 'ಮೂಲ')}
                      </th>
                      <th className="px-2 py-2 text-center w-[72px]">
                        {bi('Copy', 'ನಕಲು')}
                      </th>
                      <th className="px-2 py-2 text-center w-[120px]">
                        {bi('Status', 'ಸ್ಥಿತಿ')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {ABOVE_1000_CHECKLIST.map((item) => {
                      const entry = data.checklist[item.no] || {
                        orig: '',
                        copy: '',
                        enclosed: '',
                      };
                      const updateEntry = (
                        patch: Partial<{
                          orig: string;
                          copy: string;
                          enclosed: '' | 'yes' | 'no';
                        }>
                      ) => {
                        setData((prev) => ({
                          ...prev,
                          checklist: {
                            ...prev.checklist,
                            [item.no]: { ...entry, ...patch },
                          },
                        }));
                      };
                      return (
                        <tr key={item.no}>
                          <td className="px-2 py-2 text-center font-mono font-semibold">
                            {item.no}
                          </td>
                          <td className="px-2 py-2">
                            <div className="font-medium text-slate-900">
                              {item.kn}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {item.en}
                            </div>
                            {item.subKn && item.subEn && (
                              <div className="pl-2 mt-1 grid grid-cols-1 sm:grid-cols-3 gap-x-2 gap-y-0.5 text-[11px] text-slate-600">
                                {item.subKn.map((sk, idx) => (
                                  <div key={sk}>
                                    {sk} / {item.subEn![idx]}
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-2 text-center">
                            <input
                              type="text"
                              value={entry.orig}
                              onChange={(e) =>
                                updateEntry({ orig: e.target.value })
                              }
                              className="w-12 h-8 px-1 text-center font-mono border border-slate-300 rounded"
                            />
                          </td>
                          <td className="px-2 py-2 text-center">
                            <input
                              type="text"
                              value={entry.copy}
                              onChange={(e) =>
                                updateEntry({ copy: e.target.value })
                              }
                              className="w-12 h-8 px-1 text-center font-mono border border-slate-300 rounded"
                            />
                          </td>
                          <td className="px-2 py-2 text-center">
                            <select
                              value={entry.enclosed}
                              onChange={(e) =>
                                updateEntry({
                                  enclosed: e.target.value as
                                    | ''
                                    | 'yes'
                                    | 'no',
                                })
                              }
                              className="h-8 px-1.5 text-xs bg-white border border-slate-300 rounded"
                            >
                              <option value="">—</option>
                              <option value="yes">
                                {bi('Enclosed', 'ಲಗತ್ತಿಸಿದೆ')}
                              </option>
                              <option value="no">
                                {bi('Not Enclosed', 'ಲಗತ್ತಿಸಿಲ್ಲ')}
                              </option>
                            </select>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'preview' && (
            <div className="space-y-4 max-w-[210mm] mx-auto">
              {renderPages()}
            </div>
          )}
        </div>

        {/* Footer Action Bar */}
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {onApplyToBillReceive && (
              <button
                type="button"
                onClick={handleSendToBillReceive}
                className="h-9 px-3.5 text-xs font-semibold text-teal-900 bg-teal-50 border border-teal-300 rounded-lg hover:bg-teal-100 inline-flex items-center gap-1.5"
              >
                <ArrowRightCircle className="w-4 h-4" />
                <span>
                  {bi('Send to Bill Receive', 'ಬಿಲ್ ಸ್ವೀಕೃತಿಗೆ ಕಳುಹಿಸಿ')}
                </span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
            >
              {bi('Close', 'ಮುಚ್ಚಿ')}
            </button>
            <button
              type="button"
              onClick={handlePrintNow}
              className="h-9 px-4 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-1.5"
            >
              <Printer className="w-4 h-4" />
              <span>
                {variant === 'below_1000'
                  ? bi(
                      'Print A5 (Front & Back)',
                      'A5 ಮುದ್ರಿಸಿ (ಮುಂಭಾಗ ಮತ್ತು ಹಿಂಭಾಗ)'
                    )
                  : bi('Print A4 (2 Pages)', 'A4 ಮುದ್ರಿಸಿ (2 ಪುಟ)')}
              </span>
            </button>
          </div>
        </div>
      </div>

      {printPortal}
    </div>
  );
};
