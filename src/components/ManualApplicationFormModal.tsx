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
import { OFFICE_INFO, PatientRelation, PATIENT_RELATION_OPTIONS } from '../types/claims';
import { amountToWordsEn, amountToWordsKn, formatRsOffice } from '../types/officeBills';
import { UiLanguage } from '../utils/nudiKannada';
import { attachSafePrintCleanup, setTempPrintTitle } from '../utils/printLayout';
import { buildPublicTrackUrl, QR_TRACK_CAPTION } from '../utils/trackingUrl';
import { NudiInput } from './NudiInput';
import { OfficeLetterhead } from './OfficeLetterhead';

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
  prescriptionCount: string;
  cashBillCount: string;
  address: string;
  mobileNumber: string;
  place: string;
  date: string;
  dcBillNumber: string;
  dcBillDate: string;
  // Below 1000 Medical Officer remarks (single-sheet bottom section)
  moRemarks: string;
  referredDetails: string;
  // Above 1000 23-item checklist
  checklist: Record<number, { orig: string; copy: string; enclosed: '' | 'yes' | 'no' }>;
  // Optional official tracking identifiers for QR ?track=<serialNumber || referenceNo>
  serialNumber?: string;
  referenceNo?: string;
}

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
      '1. Death Supporting Certificate',
      '2. Treatment Summary',
      '3. Cause of Death Certificate',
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
    kn: 'ಕಾ.ರಾ.ವಿ. ಆಸ್ಪತ್ರೆ ಸರ್ಕಾರಿ ಹೊಂದಾಣಿಕೆ ಆಸ್ಪತ್ರೆಗಳಲ್ಲಿ ಚಿಕಿತ್ಸಾ ಸೌಲಭ್ಯ ಇಲ್ಲದಿದ್ದಲ್ಲಿ ರೋಗಿಯನ್ನು ಇತರೆ ಆಸ್ಪತ್ರೆಗೆ ಕಳುಹಿಸಲಾದ ಸಲಹಾ ಪತ್ರ (ಕಾ.ರಾ.ವಿ. ಆಸ್ಪತ್ರೆಯಲ್ಲಿದೆ)',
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
    en: 'Statement of medicines/consumables purchased (all certifications duly attested as per rules)',
    kn: 'ವಿವರಣಾ ಪಟ್ಟಿ (ಔಷಧಿಗಳು ಮತ್ತು ಉಪಕರಣಗಳನ್ನು ಖರೀದಿಸಿರುವ ಬಗ್ಗೆ ನಿಯಮಾನುಸಾರ ಎಲ್ಲಾ ದೃಢೀಕರಣಗಳನ್ನು ದೃಢೀಕರಿಸಿರಬೇಕು)',
  },
  {
    no: 18,
    en: 'Details/proof of any money received from other sources (Insurance, Relief Fund, etc.)',
    kn: 'ವೈದ್ಯಕೀಯ ವೆಚ್ಚಕ್ಕಾಗಿ ಇತರೆ ಮೂಲಗಳಿಂದ ಪಡೆದಿದ್ದರೆ ಹಣದ ವಿವರಗಳು/ದಾಖಲಾತಿಗಳು (ಇನ್ಶೂರೆನ್ಸ್, ರಿಲೀಫ್ ಫಂಡ್ ಇತರೆ)',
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
    dispensaryNameEn: partial?.dispensaryNameEn ?? 'ESI Dispensary, Belawadi, Mysuru',
    dispensaryNameKn: partial?.dispensaryNameKn ?? 'ಕಾ.ರಾ.ವಿ. ಚಿಕಿತ್ಸಾಲಯ, ಬೆಳವಾಡಿ, ಮೈಸೂರು',
    claimedAmount: partial?.claimedAmount ?? '',
    isFamilyMember: partial?.isFamilyMember ?? false,
    familyDetails: partial?.familyDetails ?? '',
    patientRelations:
      partial?.patientRelations && partial.patientRelations.length > 0
        ? partial.patientRelations
        : ['Self'],
    prescriptionCount: partial?.prescriptionCount ?? '',
    cashBillCount: partial?.cashBillCount ?? '',
    address: partial?.address ?? '',
    mobileNumber: partial?.mobileNumber ?? '',
    place: partial?.place ?? 'Belawadi, Mysuru',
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

const renderBiLabel = (lang: UiLanguage, en: string, kn: string, sep = ' / ') => {
  if (lang === 'kn') return kn;
  if (lang === 'en') return en;
  return `${kn}${sep}${en}`;
};

function buildBelow1000RefId(data: ManualApplicationFormData): string {
  const dcClean = (data.dcBillNumber || '').replace(/[^a-zA-Z0-9/-]/g, '').trim();
  if (dcClean) return `DC-${dcClean}`;
  const ipClean = (data.insuredNumber || '').replace(/\D/g, '');
  const ipSuffix = ipClean ? ipClean.slice(-6) : 'NEW';
  const dateClean = (data.date || '').replace(/\D/g, '').slice(0, 8);
  return dateClean ? `B1K-${ipSuffix}-${dateClean}` : `B1K-${ipSuffix}`;
}

const Below1000PrintPages: React.FC<{
  data: ManualApplicationFormData;
  lang: UiLanguage;
  includeLetterhead: boolean;
  qrDataUrl: string;
  referenceId: string;
}> = ({ data, lang, includeLetterhead, qrDataUrl, referenceId }) => {
  const isKn = lang === 'kn';
  const isBoth = lang === 'both';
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
    ? data.dispensaryNameKn || data.dispensaryNameEn
    : isBoth
      ? `${data.dispensaryNameKn} / ${data.dispensaryNameEn}`
      : data.dispensaryNameEn || data.dispensaryNameKn;

  const patientDisplay = data.isFamilyMember
    ? data.familyDetails || data.patientRelations.filter((r) => r !== 'Self').join(', ')
    : data.insuredFullName
      ? isKn
        ? 'ಸ್ವಯಂ (ವಿಮಾದಾರರು)'
        : isBoth
          ? 'Self / ಸ್ವಯಂ (ವಿಮಾದಾರರು)'
          : 'Self'
      : '';

  const addressAndMobile = [
    data.address?.trim(),
    data.mobileNumber?.trim()
      ? `${isKn ? 'ಮೊಬೈಲ್' : isBoth ? 'Mob / ಮೊ.' : 'Mobile'}: ${data.mobileNumber.trim()}`
      : '',
  ]
    .filter(Boolean)
    .join('   ·   ');

  const rows: Array<{ no: number; kn: string; en: string; value: string; tall?: boolean }> = [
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

  const refUpper = (data.referredDetails || '').trim().toLowerCase();
  const isRefYes = refUpper.startsWith('yes') || refUpper.startsWith('ಹೌದು');
  const isRefNo = refUpper.startsWith('no') || refUpper.startsWith('ಇಲ್ಲ');

  const sheetBaseClass =
    'manual-app-page manual-app-a5-sheet w-full max-w-[210mm] min-h-[148mm] mx-auto bg-white text-slate-900 border border-slate-300 rounded-lg p-3.5 sm:p-4 flex flex-col justify-between box-border print:border-0 print:rounded-none print:max-w-none print:mx-0';

  return (
    <div className="space-y-4 print:space-y-0">
      {/* ================= SIDE 1 (FRONT) — A5 LANDSCAPE (210mm × 148mm) ================= */}
      <div className={sheetBaseClass}>
        <div>
          {/* Official Header with QR, Reference ID & DC Bill No./Date */}
          <div className="pb-1.5 mb-1.5 border-b-2 border-slate-900 flex items-center justify-between gap-2">
            <div className="flex-1 min-w-0">
              {includeLetterhead ? (
                <OfficeLetterhead compact lang={lang} printCompact />
              ) : (
                <div style={{ height: '12mm' }} />
              )}
            </div>
            <div className="shrink-0 flex flex-col items-end">
              <div className="flex items-center gap-1.5">
                <div className="border border-slate-500 rounded px-1.5 py-1 text-[8px] leading-tight bg-slate-50 min-w-[104px]">
                  <div className="flex justify-between gap-1.5">
                    <span className="font-semibold text-slate-600">
                      {data.serialNumber ? 'S.No:' : 'Ref:'}
                    </span>
                    <span className="font-mono font-bold text-slate-900 truncate">
                      {referenceId}
                    </span>
                  </div>
                  <div className="flex justify-between gap-1.5 border-t border-slate-300 mt-0.5 pt-0.5">
                    <span className="font-semibold text-slate-600">DC Bill:</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {data.dcBillNumber || '________'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-1.5 mt-0.5">
                    <span className="font-semibold text-slate-600">Date:</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {data.dcBillDate || '________'}
                    </span>
                  </div>
                </div>
                <div className="w-[50px] h-[50px] border border-slate-700 rounded bg-white flex items-center justify-center overflow-hidden shrink-0">
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt={`QR track ${referenceId}`}
                      className="w-[48px] h-[48px] object-contain"
                      style={{ imageRendering: 'pixelated' }}
                    />
                  ) : (
                    <span className="text-[7px] font-mono text-slate-400">QR</span>
                  )}
                </div>
              </div>
              <p className="mt-0.5 text-[6px] font-semibold text-slate-700 leading-tight text-right max-w-[162px]">
                {QR_TRACK_CAPTION}
              </p>
            </div>
          </div>

          {/* Bilingual Form Title */}
          <div className="text-center mb-1.5">
            <p className="text-[8.5px] font-semibold text-slate-700 uppercase tracking-wide leading-tight">
              {isKn
                ? 'ರೂ. 1,000/- ಮತ್ತು ಒಳಗಿನ ವೈದ್ಯಕೀಯ ವೆಚ್ಚ ಮರುಪಾವತಿ · ಭಾಗ I'
                : isBoth
                  ? 'Part I · Below / Up to Rs. 1,000/- · ರೂ. 1,000/- ಮತ್ತು ಒಳಗಿನ'
                  : 'Part I · Medical Reimbursement Claim (Below / Up to Rs. 1,000/-)'}
            </p>
            <h2 className="text-[11.5px] font-bold text-slate-900 underline underline-offset-2 leading-tight mt-0.5">
              {isKn
                ? 'ವಿಮಾದಾರರ ವೈದ್ಯಕೀಯ ವೆಚ್ಚ ಮರುಪಾವತಿ ಅರ್ಜಿ'
                : isBoth
                  ? "ವಿಮಾದಾರರ ವೈದ್ಯಕೀಯ ವೆಚ್ಚ ಮರುಪಾವತಿ ಅರ್ಜಿ / Insured Person's Medical Reimbursement Application"
                  : "Insured Person's Medical Reimbursement Application"}
            </h2>
          </div>

          {/* Compact table-fixed Items 1–8 */}
          <table className="w-full table-fixed border-collapse border border-slate-900 text-[9.5px]">
            <tbody>
              {rows.map((r) => (
                <tr key={r.no}>
                  <td className="border border-slate-900 px-1 py-0.5 text-center font-bold w-[24px] align-top bg-slate-50/70">
                    {r.no}
                  </td>
                  <td className="border border-slate-900 px-1.5 py-0.5 w-[46%] align-top leading-tight">
                    {(isKn || isBoth) && <div className="font-semibold text-slate-900">{r.kn}</div>}
                    {(!isKn || isBoth) && (
                      <div className={isBoth ? 'text-[8.2px] text-slate-700 mt-0.5' : 'font-semibold text-slate-900'}>
                        {r.en}
                      </div>
                    )}
                  </td>
                  <td
                    className={`border border-slate-900 px-1.5 py-0.5 align-top font-medium text-slate-900 leading-tight break-words ${
                      r.tall ? 'h-[30px]' : 'h-[21px]'
                    } ${r.no === 2 ? 'font-mono tracking-wide' : ''}`}
                  >
                    {r.value || '\u00A0'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Place / Date / IP Signature */}
          <div className="mt-2.5 flex items-end justify-between gap-4 text-[9.5px] text-slate-900">
            <div className="space-y-1 min-w-0">
              <p className="flex items-baseline gap-1">
                <span className="font-semibold shrink-0">{renderBiLabel(lang, 'Place:', 'ಸ್ಥಳ:')}</span>
                <span className="inline-block min-w-[130px] border-b border-dotted border-slate-700 px-1">
                  {data.place || '\u00A0'}
                </span>
              </p>
              <p className="flex items-baseline gap-1">
                <span className="font-semibold shrink-0">{renderBiLabel(lang, 'Date:', 'ದಿನಾಂಕ:')}</span>
                <span className="inline-block min-w-[130px] border-b border-dotted border-slate-700 px-1 font-mono">
                  {data.date || '\u00A0'}
                </span>
              </p>
            </div>
            <div className="text-center min-w-[185px] shrink-0">
              <div className="h-6 border-b border-dotted border-slate-500 mb-0.5" />
              <p className="text-[9.5px] font-bold leading-tight">
                {renderBiLabel(lang, 'Signature of the Insured Person', 'ವಿಮಾದಾರರ ಸಹಿ')}
              </p>
            </div>
          </div>
        </div>

        {/* Side 1 Footer Note */}
        <div className="pt-1 mt-1 border-t border-slate-300 flex items-center justify-between text-[7.5px] text-slate-600">
          <span className="font-semibold">A5 Landscape · Flip Short Edge</span>
          <span>Side 1 (Front) · Part I — Turn over for Part II (MO Remarks)</span>
        </div>
      </div>

      {/* ================= SIDE 2 (BACK) — A5 LANDSCAPE (210mm × 148mm) ================= */}
      <div className={sheetBaseClass}>
        <div className="flex-1 flex flex-col">
          {/* Compact Header Strip with Emblem, Part II Title & Quick IP/Amount Ref */}
          <div className="pb-1.5 mb-2 border-b-2 border-slate-900 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <img
                src={OFFICE_INFO.logoPath}
                alt="ESIS Emblem"
                className="w-8 h-8 object-contain shrink-0"
              />
              <div className="min-w-0 leading-tight">
                <div className="text-[10.5px] font-bold text-slate-900">
                  {renderBiLabel(
                    lang,
                    'Part II — Medical Officer Remarks & Recommendation',
                    'ಭಾಗ II — ವೈದ್ಯಾಧಿಕಾರಿಗಳ ಷರಾ ಮತ್ತು ಶಿಫಾರಸು'
                  )}
                </div>
                <div className="text-[8px] text-slate-600">
                  {isKn
                    ? data.dispensaryNameKn
                    : isBoth
                      ? `${data.dispensaryNameKn} · ${data.dispensaryNameEn}`
                      : data.dispensaryNameEn}
                </div>
              </div>
            </div>

            <div className="shrink-0 border border-slate-500 rounded px-2 py-1 bg-slate-50 text-[8px] leading-tight min-w-[165px]">
              <div className="flex justify-between gap-2">
                <span className="font-semibold text-slate-600">IP No:</span>
                <span className="font-mono font-bold text-slate-900">
                  {data.insuredNumber || '____________'}
                </span>
              </div>
              <div className="flex justify-between gap-2 mt-0.5">
                <span className="font-semibold text-slate-600">Amount:</span>
                <span className="font-mono font-bold text-slate-900">{quickAmountText}</span>
              </div>
              <div className="flex justify-between gap-2 mt-0.5">
                <span className="font-semibold text-slate-600">Ref:</span>
                <span className="font-mono text-slate-700">{referenceId}</span>
              </div>
            </div>
          </div>

          {/* Bordered Part II Box with Generous Handwriting Space */}
          <div className="border-[1.5px] border-slate-900 rounded p-2.5 flex-1 flex flex-col justify-between gap-2">
            <div className="space-y-2.5 text-[9.5px]">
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
                      <p className={isBoth ? 'text-[8.3px] text-slate-700 mt-0.5' : 'font-semibold text-slate-900'}>
                        Remarks and recommendation of the Dispensary Medical Officer on the circumstances under which the Insured Person purchased medicines from the open market:
                      </p>
                    )}
                  </div>
                </div>
                <div className="mt-1 ml-3.5 border border-slate-500 rounded min-h-[118px] p-2 whitespace-pre-wrap text-[9.5px] text-slate-900 leading-snug bg-white">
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
                      <p className={isBoth ? 'text-[8.3px] text-slate-700 mt-0.5' : 'font-semibold text-slate-900'}>
                        Whether the Insured Person / family member was referred to ESI Hospital / Government Hospital for further treatment?:
                      </p>
                    )}
                    <div className="mt-1 flex items-center gap-5 text-[9px] font-semibold text-slate-900">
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
                      <span className="text-[8px] font-normal text-slate-600">
                        {isKn
                          ? '(ಹೌದಾದರೆ, ಆಸ್ಪತ್ರೆ / ದಿನಾಂಕ ವಿವರ ಬರೆಯಿರಿ)'
                          : '(If Yes, mention Hospital / Date details below)'}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="mt-1 ml-3.5 border border-slate-500 rounded min-h-[70px] p-2 whitespace-pre-wrap text-[9.5px] text-slate-900 leading-snug bg-white">
                  {data.referredDetails || '\u00A0'}
                </div>
              </div>
            </div>

            {/* Date & IMO Signature & Seal */}
            <div className="pt-2 flex items-end justify-between gap-6 text-[9.5px] text-slate-900">
              <div>
                <p className="flex items-baseline gap-1.5">
                  <span className="font-semibold shrink-0">{renderBiLabel(lang, 'Date:', 'ದಿನಾಂಕ:')}</span>
                  <span className="inline-block min-w-[125px] border-b border-dotted border-slate-700 px-1 font-mono">
                    {'\u00A0'}
                  </span>
                </p>
              </div>
              <div className="text-center min-w-[235px] shrink-0">
                <div className="h-9 border-b border-dotted border-slate-600 mb-0.5" />
                {(isKn || isBoth) && (
                  <p className="text-[10px] font-bold leading-tight">ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿಗಳ ಸಹಿ ಮತ್ತು ಮೊಹರು</p>
                )}
                {(!isKn || isBoth) && (
                  <p className={isBoth ? 'text-[8.5px] font-semibold text-slate-700 mt-0.5' : 'text-[10px] font-bold'}>
                    Signature and Seal of the Insurance Medical Officer
                  </p>
                )}
                <p className="mt-0.5 text-[8px] text-slate-700 leading-tight">
                  {isKn
                    ? data.dispensaryNameKn
                    : isBoth
                      ? `${data.dispensaryNameKn} / ${data.dispensaryNameEn}`
                      : data.dispensaryNameEn}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Side 2 Footer Note */}
        <div className="pt-1 mt-1 border-t border-slate-300 flex items-center justify-between text-[7.5px] text-slate-600">
          <span className="font-semibold">A5 Landscape · Flip Short Edge</span>
          <span className="font-mono">Side 2 (Back) · Part II · Ref: {referenceId}</span>
        </div>
      </div>
    </div>
  );
};

const Above1000PrintPages: React.FC<{
  data: ManualApplicationFormData;
  lang: UiLanguage;
  includeLetterhead: boolean;
}> = ({ data, lang, includeLetterhead }) => {
  const isKn = lang === 'kn';
  const isBoth = lang === 'both';
  const numAmt = Number((data.claimedAmount || '').replace(/,/g, '')) || 0;

  const dispensaryText = isKn
    ? data.dispensaryNameKn || data.dispensaryNameEn
    : isBoth
      ? `${data.dispensaryNameKn} / ${data.dispensaryNameEn}`
      : data.dispensaryNameEn || data.dispensaryNameKn;

  const patientDisplay = data.isFamilyMember
    ? data.familyDetails || data.patientRelations.filter((r) => r !== 'Self').join(', ')
    : data.insuredFullName
      ? isKn
        ? 'ಸ್ವಯಂ (ವಿಮಾದಾರರು)'
        : isBoth
          ? 'Self / ಸ್ವಯಂ'
          : 'Self'
      : '';

  // Aadhaar Card Number row (#9 in original PDF) is REMOVED — cleanly numbered 1–9
  const appRows: Array<{ no: number; kn: string; en: string; value: string; isAmount?: boolean }> = [
    { no: 1, kn: 'ವಿಮಾದಾರರ ಹೆಸರು', en: 'Name of the Insured Person', value: data.insuredFullName },
    { no: 2, kn: 'ವಿಮಾ ಸಂಖ್ಯೆ', en: 'Insurance (IP) Number', value: data.insuredNumber },
    { no: 3, kn: 'ಹೊಂದಿಕೊಂಡಿರುವ ಕಾ.ರಾ.ವಿ. ಚಿಕಿತ್ಸಾಲಯ', en: 'Attached ESI Dispensary', value: dispensaryText },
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
      kn: 'ದೂರವಾಣಿ / ಮೊಬೈಲ್ ಸಂಖ್ಯೆ',
      en: 'Phone / Mobile Number',
      value: data.mobileNumber,
    },
  ];

  const page1Checklist = ABOVE_1000_CHECKLIST.slice(0, 12);
  const page2Checklist = ABOVE_1000_CHECKLIST.slice(12);

  const renderChecklistRows = (items: ChecklistDef[], compact = false) => {
    const cellPad = compact ? 'px-1 py-[2px]' : 'px-1.5 py-1';
    return (
      <tbody>
        {items.map((item) => {
          const entry = data.checklist[item.no] || { orig: '', copy: '', enclosed: '' };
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
              <td className={`border border-slate-900 ${cellPad} text-center font-semibold align-top`}>
                {item.no}
              </td>
              <td className={`border border-slate-900 ${cellPad} align-top leading-tight`}>
                {(isKn || isBoth) && (
                  <div className={compact ? 'text-[9.5px] font-medium text-slate-900 leading-[1.2]' : 'font-medium text-slate-900'}>
                    {item.kn}
                  </div>
                )}
                {(!isKn || isBoth) && (
                  <div
                    className={
                      isBoth
                        ? 'text-[9px] text-slate-700 leading-[1.15]'
                        : 'font-medium text-slate-900'
                    }
                  >
                    {item.en}
                  </div>
                )}
                {item.subKn && item.subEn && (
                  <div
                    className={
                      compact
                        ? 'pl-1.5 mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[8.5px] leading-[1.15] text-slate-800'
                        : 'pl-2.5 mt-0.5 text-[9.5px] leading-tight space-y-0.5'
                    }
                  >
                    {item.subKn.map((sk, idx) => (
                      <span key={sk} className={compact ? 'whitespace-nowrap' : 'block'}>
                        {isKn ? sk : isBoth ? `${sk} / ${item.subEn![idx]}` : item.subEn![idx]}
                      </span>
                    ))}
                  </div>
                )}
              </td>
              <td className={`border border-slate-900 ${cellPad} text-center font-mono align-middle`}>
                {entry.orig || '\u00A0'}
              </td>
              <td className={`border border-slate-900 ${cellPad} text-center font-mono align-middle`}>
                {entry.copy || '\u00A0'}
              </td>
              <td className={`border border-slate-900 ${cellPad} text-center font-semibold align-middle ${compact ? 'text-[9px]' : ''}`}>
                {enclosedLabel || '\u00A0'}
              </td>
            </tr>
          );
        })}
      </tbody>
    );
  };

  const renderChecklistHead = (compact = false) => (
    <thead>
      <tr className={`bg-slate-100 ${compact ? 'text-[9px]' : ''}`}>
        <th className={`border border-slate-900 px-1 py-0.5 text-center ${compact ? 'w-[24px]' : 'w-[32px]'}`}>
          {isKn ? 'ಕ್ರ.ಸಂ.' : isBoth ? 'Sl.' : 'Sl. No.'}
        </th>
        <th className="border border-slate-900 px-1.5 py-0.5 text-left">
          {isKn ? 'ದಾಖಲಾತಿಗಳ ವಿವರ' : isBoth ? 'Document Details / ದಾಖಲಾತಿಗಳ ವಿವರ' : 'Document Details'}
        </th>
        <th className={`border border-slate-900 px-1 py-0.5 text-center ${compact ? 'w-[46px]' : 'w-[52px]'}`}>
          {isKn ? 'ಮೂಲಪ್ರತಿ' : isBoth ? 'Orig./ಮೂಲ' : 'Original'}
        </th>
        <th className={`border border-slate-900 px-1 py-0.5 text-center ${compact ? 'w-[46px]' : 'w-[52px]'}`}>
          {isKn ? 'ನಕಲು ಪ್ರತಿ' : isBoth ? 'Copy/ನಕಲು' : 'Copy'}
        </th>
        <th className={`border border-slate-900 px-1 py-0.5 text-center ${compact ? 'w-[76px]' : 'w-[88px]'}`}>
          {isKn ? 'ಲಗತ್ತಿಸಿದೆ / ಲಗತ್ತಿಸಿಲ್ಲ' : isBoth ? 'Status / ಸ್ಥಿತಿ' : 'Enclosed'}
        </th>
      </tr>
    </thead>
  );

  const renderRefStrip = (pageNo: number, compact = false) => (
    <div className={`flex items-center justify-between gap-4 pb-1 ${compact ? 'mb-1.5' : 'mb-2.5'} border-b border-slate-300 text-[9.5px] text-slate-700`}>
      <span className="truncate">
        <span className="font-semibold">{renderBiLabel(lang, 'IP No.:', 'ವಿಮಾ ಸಂಖ್ಯೆ:')}</span>{' '}
        <span className="inline-block min-w-[90px] border-b border-dotted border-slate-500 px-1.5 font-mono text-slate-900">
          {data.insuredNumber || '\u00A0'}
        </span>
      </span>
      <span className="text-[11px] font-bold text-slate-900 shrink-0">{pageNo}</span>
      <span className="truncate text-right">
        <span className="font-semibold">{renderBiLabel(lang, 'Name:', 'ಹೆಸರು:')}</span>{' '}
        <span className="inline-block min-w-[130px] border-b border-dotted border-slate-500 px-1.5 text-slate-900">
          {data.insuredFullName || '\u00A0'}
        </span>
      </span>
    </div>
  );

  const renderHeaderBlock = (compact = false) => (
    <div className={`text-center ${compact ? 'leading-tight mb-1.5' : 'leading-snug mb-2'}`}>
      <p className={compact ? 'text-[10px] font-bold' : 'text-[11px] font-bold'}>
        {isKn ? 'ನಮೂನೆ' : isBoth ? 'PROFORMA / ನಮೂನೆ' : 'PROFORMA'}
      </p>
      {(isKn || isBoth) && (
        <p className={compact ? 'text-[9.5px] font-semibold leading-tight mt-0.5' : 'text-[11px] font-semibold leading-snug mt-0.5'}>
          ವಿಮಾದಾರರ ವೈದ್ಯಕೀಯ ವೆಚ್ಚ ರೂ. 1,000/- ಕ್ಕೂ ಮೇಲ್ಪಟ್ಟು / ರೂ. 5,000/- ಕ್ಕೂ ಒಳಪಟ್ಟು / ರೂ. 5,000/- ಕ್ಕೂ ಮೇಲ್ಪಟ್ಟು ಹಾಗೂ ಉತ್ಕೃಷ್ಟ ತಜ್ಞ ಚಿಕಿತ್ಸೆ ವೈದ್ಯಕೀಯ ವೆಚ್ಚ ಮರುಪಾವತಿ ಮಂಜೂರಾತಿಗಾಗಿ ಸಲ್ಲಿಸಬೇಕಾದ ದಾಖಲಾತಿಗಳ ವಿವರಗಳು
        </p>
      )}
      {(!isKn || isBoth) && (
        <p className={isBoth ? 'text-[9px] text-slate-700 leading-tight mt-0.5' : 'text-[11px] font-semibold leading-snug mt-0.5'}>
          Details of documents required for sanction of Medical Reimbursement above Rs. 1,000/-, up to Rs. 5,000/-, above Rs. 5,000/- &amp; Super Specialty Treatment
        </p>
      )}
      <div className={`${compact ? 'mt-1 text-[10px]' : 'mt-1.5 text-[11px]'} flex flex-wrap items-center justify-center gap-x-8 gap-y-0.5 font-bold`}>
        <span className="inline-flex items-baseline gap-1">
          <span className="shrink-0">{renderBiLabel(lang, 'D.C. Bill No.:', 'ಡಿ.ಸಿ. ಬಿಲ್ ಸಂಖ್ಯೆ:')}</span>
          <span className="inline-block min-w-[105px] border-b border-dotted border-slate-700 px-1 font-mono">
            {data.dcBillNumber || '\u00A0'}
          </span>
        </span>
        <span className="inline-flex items-baseline gap-1">
          <span className="shrink-0">{renderBiLabel(lang, 'Date:', 'ದಿನಾಂಕ:')}</span>
          <span className="inline-block min-w-[95px] border-b border-dotted border-slate-700 px-1 font-mono">
            {data.dcBillDate || data.date || '\u00A0'}
          </span>
        </span>
      </div>
      <h2 className={`${compact ? 'mt-1 text-[12px]' : 'mt-1.5 text-[14px]'} font-bold underline underline-offset-4 leading-snug`}>
        {isKn
          ? 'ವಿಮಾದಾರರ ವೈದ್ಯಕೀಯ ವೆಚ್ಚ ಮರುಪಾವತಿ ಅರ್ಜಿ'
          : isBoth
            ? 'ವಿಮಾದಾರರ ವೈದ್ಯಕೀಯ ವೆಚ್ಚ ಮರುಪಾವತಿ ಅರ್ಜಿ / Medical Reimbursement Application'
            : "Insured Person's Medical Reimbursement Application"}
      </h2>
    </div>
  );

  const renderApplicationTable = (compact = false) => (
    <table className={`w-full table-fixed border-collapse border border-slate-900 ${compact ? 'text-[10px]' : 'text-[11px]'}`}>
      <tbody>
        {appRows.map((r) => (
          <tr key={r.no}>
            <td className={`border border-slate-900 px-1 ${compact ? 'py-[3px] w-[26px]' : 'py-1.5 w-[32px]'} text-center font-semibold align-top`}>
              {r.no}
            </td>
            <td className={`border border-slate-900 ${compact ? 'px-1.5 py-[3px] w-[46%] leading-tight' : 'px-2 py-1.5 w-[47%] leading-snug'} align-top`}>
              {(isKn || isBoth) && <span className="font-semibold text-slate-900">{r.kn}</span>}
              {isBoth && <span className="block text-[9px] text-slate-700 leading-[1.15]">{r.en}</span>}
              {!isKn && !isBoth && <span className="font-semibold text-slate-900">{r.en}</span>}
            </td>
            <td
              className={`border border-slate-900 ${compact ? 'px-2 py-[3px] leading-tight' : 'px-2.5 py-1.5 leading-snug'} align-top font-medium ${
                r.no === 2 || r.no === 9 ? 'font-mono tracking-wide' : ''
              } ${r.no === 8 ? (compact ? 'min-h-[30px]' : 'min-h-[44px] h-11') : ''}`}
            >
              {r.isAmount ? (
                <span>
                  {isKn ? 'ರೂ. ' : 'Rs. '}
                  <span className="font-mono font-semibold">{r.value || ''}</span>
                </span>
              ) : (
                r.value || '\u00A0'
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  const renderApplicantSignature = (compact = false) => (
    <div className={`${compact ? 'mt-2.5 text-[10px]' : 'mt-4 text-[11px]'} flex items-end justify-between gap-6`}>
      <div className={`${compact ? 'space-y-1' : 'space-y-1.5'} min-w-0`}>
        <p className="flex items-baseline gap-1.5 flex-wrap">
          <span className="font-semibold shrink-0">{renderBiLabel(lang, 'Place:', 'ಸ್ಥಳ:')}</span>
          <span className="inline-block min-w-[130px] border-b border-dotted border-slate-700 px-1.5">
            {data.place || '\u00A0'}
          </span>
        </p>
        <p className="flex items-baseline gap-1.5 flex-wrap">
          <span className="font-semibold shrink-0">{renderBiLabel(lang, 'Date:', 'ದಿನಾಂಕ:')}</span>
          <span className="inline-block min-w-[130px] border-b border-dotted border-slate-700 px-1.5 font-mono">
            {data.date || '\u00A0'}
          </span>
        </p>
      </div>
      <div className="text-center min-w-[200px] shrink-0">
        <div className={`${compact ? 'h-6 mb-0.5' : 'h-8 mb-1'} border-b border-dotted border-slate-500`} />
        <p className={`${compact ? 'text-[10.5px]' : 'text-[11.5px]'} font-bold leading-snug`}>
          {renderBiLabel(lang, 'Signature of the Insured Person', 'ವಿಮಾದಾರರ ಸಹಿ')}
        </p>
      </div>
    </div>
  );

  const renderVerificationBlock = (compact = false) => (
    <div className={`${compact ? 'mt-2 text-[10px] leading-tight' : 'mt-3 text-[11px] leading-snug'}`}>
      {(isKn || isBoth) && (
        <p className="text-center font-semibold underline underline-offset-2">
          ಮೇಲ್ಕಂಡ ಎಲ್ಲಾ ದಾಖಲಾತಿಗಳನ್ನು ಪರಿಶೀಲಿಸಿ ಎಲ್ಲ ಸರಿಯಾಗಿರುವುದಾಗಿ ಈ ಮೂಲಕ ದೃಢೀಕರಿಸಲಾಗಿದೆ.
        </p>
      )}
      {(!isKn || isBoth) && (
        <p className={`text-center ${isBoth ? 'text-[9px] text-slate-700 mt-0.5' : 'font-semibold underline underline-offset-2'}`}>
          Certified that all the above documents have been verified and found to be correct.
        </p>
      )}
      <div className={`${compact ? 'mt-7' : 'mt-8'} flex justify-end`}>
        <div className={`text-center ${compact ? 'text-[10.5px]' : 'text-[11.5px]'} font-bold min-w-[220px] shrink-0`}>
          {isKn
            ? 'ಆಡಳಿತ ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿ'
            : isBoth
              ? 'ಆಡಳಿತ ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿ / Admin. Insurance Medical Officer'
              : 'Administrative Insurance Medical Officer'}
        </div>
      </div>
    </div>
  );

  const renderRecommendationBlock = (compact = false) => (
    <div className={`${compact ? 'mt-2.5 pt-2 text-[9.5px] leading-[1.3]' : 'mt-5 pt-3 text-[11px] leading-snug'} border-t border-slate-300`}>
      <h4 className={`text-center font-bold ${compact ? 'text-[10.5px] mb-1' : 'text-[11.5px] mb-1.5'}`}>
        {isKn
          ? 'ಆಡಳಿತ ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿಗಳಿಂದ ವಿಮಾದಾರರ ವೈದ್ಯಕೀಯ ವೆಚ್ಚದ ಬಗ್ಗೆ ಶಿಫಾರಸು'
          : isBoth
            ? 'ಆಡಳಿತ ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿಗಳಿಂದ ಶಿಫಾರಸು / Recommendation of Admin. IMO'
            : 'Recommendation of the Administrative Insurance Medical Officer'}
      </h4>
      {(isKn || isBoth) && (
        <p className="text-justify">
          ವಿಮಾದಾರರು ಸಲ್ಲಿಸಿರುವ ಮೇಲ್ಕಂಡ ಎಲ್ಲಾ ದಾಖಲಾತಿಗಳನ್ನು ನಾನು ಪರಿಶೀಲಿಸಿದ್ದು ಕೋರಿರುವ ವೈದ್ಯಕೀಯ ವೆಚ್ಚವು ಪ್ರಾಮಾಣಿಕತೆಯಿಂದ ಕೂಡಿದ್ದು, ಸದರಿ ಮೊತ್ತಕ್ಕೆ ಡಿ.ಸಿ. ಬಿಲ್ ಸಂಖ್ಯೆ:{' '}
          <span className="inline-block min-w-[95px] border-b border-dotted border-slate-700 px-1 text-center font-mono">
            {data.dcBillNumber || '\u00A0'}
          </span>{' '}
          ದಿನಾಂಕ:{' '}
          <span className="inline-block min-w-[85px] border-b border-dotted border-slate-700 px-1 text-center font-mono">
            {data.dcBillDate || '\u00A0'}
          </span>{' '}
          ರಲ್ಲಿ ತಯಾರಿಸಿ ಎಲ್ಲಾ ದಾಖಲೆಗಳನ್ನು ಈ ಪತ್ರದೊಂದಿಗೆ ಲಗತ್ತಿಸಿ ಮುಂದಿನ ಕ್ರಮಕ್ಕಾಗಿ ವೈದ್ಯಕೀಯ ಅಧೀಕ್ಷಕರು, ಕಾ.ರಾ.ವಿ. ಆಸ್ಪತ್ರೆ ಇವರಿಗೆ ಸಲ್ಲಿಸಲಾಗಿದೆ.
        </p>
      )}
      {(!isKn || isBoth) && (
        <p className={`text-justify ${compact ? 'mt-1' : 'mt-1.5'} ${isBoth ? 'text-[9px] text-slate-700 leading-[1.22]' : ''}`}>
          Having verified all the above documents submitted by the Insured Person, the claim is found genuine. Prepared D.C. Bill No.{' '}
          <span className="inline-block min-w-[85px] border-b border-dotted border-slate-700 px-1 text-center font-mono">
            {data.dcBillNumber || '\u00A0'}
          </span>{' '}
          dated{' '}
          <span className="inline-block min-w-[75px] border-b border-dotted border-slate-700 px-1 text-center font-mono">
            {data.dcBillDate || '\u00A0'}
          </span>{' '}
          and forwarded along with all enclosures to the Medical Superintendent, ESI Hospital for further action.
        </p>
      )}
      <div className={`${compact ? 'mt-7' : 'mt-9'} flex justify-end`}>
        <div className={`text-center ${compact ? 'text-[10.5px]' : 'text-[11.5px]'} font-bold min-w-[230px] shrink-0`}>
          {isKn
            ? 'ಆಡಳಿತ ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿ'
            : isBoth
              ? 'ಆಡಳಿತ ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿ / Admin. Insurance Medical Officer'
              : 'Administrative Insurance Medical Officer'}
        </div>
      </div>
    </div>
  );

  const renderNotesBlock = (compact = false) => (
    <div className={`${compact ? 'mt-2.5 pt-2 text-[9px] leading-[1.25] space-y-0.5' : 'mt-4 pt-3 text-[10.5px] leading-snug space-y-1'} border-t border-slate-300`}>
      <p className={`font-bold ${compact ? 'text-[9.5px]' : 'text-[11px]'}`}>{renderBiLabel(lang, 'Note:', 'ಸೂಚನೆ:')}</p>
      <ol className={`list-decimal pl-4 ${compact ? 'space-y-1' : 'space-y-1.5'}`}>
        <li>
          {(isKn || isBoth) && (
            <span>
              ರೂ. 5,000/- ಕ್ಕೂ ಮೇಲ್ಪಟ್ಟ ವೈದ್ಯಕೀಯ ವೆಚ್ಚದ ಬಿಲ್ಲನ್ನು ವೈದ್ಯಕೀಯ ಅಧೀಕ್ಷಕರು, ಕಾ.ರಾ.ವಿ. ಆಸ್ಪತ್ರೆ ಇವರ ಮಂಜೂರಾತಿಗಾಗಿ ಸಲ್ಲಿಸುವಾಗ ನಮೂನೆಯ ಪ್ರಕಾರ ದಾಖಲಾತಿಗಳನ್ನು ಸಲ್ಲಿಸಿರುವರೇ ಎಂದು ಪರಿಶೀಲಿಸಿ ಸ್ಪಷ್ಟ ಶಿಫಾರಸಿನೊಂದಿಗೆ ವೈದ್ಯಕೀಯ ಅಧೀಕ್ಷಕರು, ಕಾ.ರಾ.ವಿ. ಆಸ್ಪತ್ರೆ ಇವರಿಗೆ ಸಲ್ಲಿಸುವುದು.
            </span>
          )}
          {(!isKn || isBoth) && (
            <span className={isBoth ? 'block text-[8.5px] text-slate-700 leading-[1.2] mt-0.5' : ''}>
              Claims above Rs. 5,000/- shall be scrutinized as per the proforma and forwarded with clear recommendation to the Medical Superintendent, ESI Hospital for sanction.
            </span>
          )}
        </li>
        <li>
          {(isKn || isBoth) && (
            <span>
              ಉತ್ಕೃಷ್ಟ ತಜ್ಞ ಚಿಕಿತ್ಸೆಗೆ ಸಂಬಂಧಿಸಿದ ವೈದ್ಯಕೀಯ ವೆಚ್ಚ ಮರುಪಾವತಿ ಬಗ್ಗೆ ನಮೂನೆಯಲ್ಲಿರುವ ಎಲ್ಲಾ ವಿವರಗಳೊಂದಿಗೆ ವೈದ್ಯಕೀಯ ಅಧೀಕ್ಷಕರು, ಕಾ.ರಾ.ವಿ. ಆಸ್ಪತ್ರೆ ಇವರಿಗೆ ಕಳುಹಿಸುವುದು ಮತ್ತು ವೈದ್ಯಕೀಯ ಅಧೀಕ್ಷಕರು, ಕಾ.ರಾ.ವಿ. ಆಸ್ಪತ್ರೆ ಇವರು ಪರಿಶೀಲಿಸಿ ಮಂಜೂರಾತಿಗಾಗಿ ನಿರ್ದೇಶನಾಲಯಕ್ಕೆ ಸಲ್ಲಿಸುವುದು.
            </span>
          )}
          {(!isKn || isBoth) && (
            <span className={isBoth ? 'block text-[8.5px] text-slate-700 leading-[1.2] mt-0.5' : ''}>
              Super Specialty reimbursement claims shall be sent with complete proforma details to MS, ESI Hospital for scrutiny and onward submission to the Directorate for sanction.
            </span>
          )}
        </li>
      </ol>
    </div>
  );

  const renderUndertakingBlock = (compact = false) => (
    <div className={`${compact ? 'mt-2.5 pt-2 text-[9.5px] leading-[1.3]' : 'mt-5 pt-3 text-[11px] leading-snug'} border-t border-slate-400`}>
      <h4 className={`text-center font-bold underline underline-offset-4 ${compact ? 'text-[10.5px] mb-1' : 'text-[12px] mb-1.5'}`}>
        {renderBiLabel(lang, 'UNDERTAKING', 'ಮುಚ್ಚಳಿಕೆ')}
      </h4>
      {(isKn || isBoth) && (
        <p className="text-justify">
          ವಿಮಾದಾರರಾದ ನಾನು{' '}
          <span className="inline-block min-w-[140px] border-b border-dotted border-slate-700 px-1 text-center font-medium">
            {data.insuredFullName || '\u00A0'}
          </span>{' '}
          ವಿಮಾ ಸಂಖ್ಯೆ{' '}
          <span className="inline-block min-w-[100px] border-b border-dotted border-slate-700 px-1 text-center font-mono">
            {data.insuredNumber || '\u00A0'}
          </span>{' '}
          ಆಗಿದ್ದು, ತಮ್ಮಲ್ಲಿ ಈ ಮೂಲಕ ಕೋರುವುದೇನೆಂದರೆ, ನನ್ನ ಹಾಗೂ ನನ್ನ ಕುಟುಂಬವರ್ಗದವರು ತುರ್ತು ಸಂದರ್ಭದಲ್ಲಿ ಖಾಸಗಿ ಆಸ್ಪತ್ರೆಯಲ್ಲಿ ವೈದ್ಯಕೀಯ ಸೌಲಭ್ಯವನ್ನು ಪಡೆದಿದ್ದು ಇದಕ್ಕೆ ತಗಲುವ ವೆಚ್ಚವನ್ನು ಸರ್ಕಾರದ ನಿಯಮಾನುಸಾರ ಮರುಪಾವತಿ ಮಾಡಲು ಒಪ್ಪಿರುತ್ತೇನೆ. ಇದರ ಬಗ್ಗೆ ಯಾವುದೇ ಆಕ್ಷೇಪಣೆಗಳನ್ನು ನಾನು ಮಾಡುವುದಿಲ್ಲವೆಂದು ಈ ಮೂಲಕ ದೃಢೀಕರಿಸುತ್ತೇನೆ.
        </p>
      )}
      {(!isKn || isBoth) && (
        <p className={`text-justify ${compact ? 'mt-1' : 'mt-1.5'} ${isBoth ? 'text-[9px] text-slate-700 leading-[1.22]' : ''}`}>
          I,{' '}
          <span className="inline-block min-w-[130px] border-b border-dotted border-slate-700 px-1 text-center font-medium">
            {data.insuredFullName || '\u00A0'}
          </span>
          , IP No.{' '}
          <span className="inline-block min-w-[95px] border-b border-dotted border-slate-700 px-1 text-center font-mono">
            {data.insuredNumber || '\u00A0'}
          </span>
          , state that I/my family member obtained emergency treatment at a private hospital and agree to reimbursement as per Government rules without raising any objection.
        </p>
      )}
      <div className={`${compact ? 'mt-8' : 'mt-10'} flex justify-end`}>
        <div className={`text-center ${compact ? 'text-[10.5px]' : 'text-[11.5px]'} font-bold min-w-[200px] shrink-0`}>
          {renderBiLabel(lang, 'Signature of the Insured Person', 'ವಿಮಾದಾರರ ಸಹಿ')}
        </div>
      </div>
    </div>
  );

  // Always strictly 2 A4 portrait pages (matching uploaded PDF: Page 1 items 1–12, Page 2 items 13–23 + declarations).
  // Bilingual ("Both") mode uses tighter vertical rhythm & wider description column so both pages fit comfortably.
  return (
    <>
      {/* PAGE 1 */}
      <div className="manual-app-page p-4 sm:p-5 bg-white text-slate-900 border border-slate-300 rounded-xl print:border-0 print:rounded-none print:p-0">
        {includeLetterhead ? (
          <div className={`${isBoth ? 'mb-1.5 pb-1' : 'mb-2 pb-1.5'} border-b-2 border-slate-900`}>
            <OfficeLetterhead compact lang={lang} />
          </div>
        ) : (
          <div style={{ height: isBoth ? '12mm' : '14mm' }} />
        )}
        {renderHeaderBlock(isBoth)}
        {renderApplicationTable(isBoth)}
        {renderApplicantSignature(isBoth)}
        <h3 className={`${isBoth ? 'mt-2 mb-1 text-[10.5px]' : 'mt-3 mb-1.5 text-[11.5px]'} text-center font-bold leading-snug`}>
          {renderBiLabel(lang, 'Medical Reimbursement Documents Checklist', 'ವೈದ್ಯಕೀಯ ವೆಚ್ಚ ದಾಖಲಾತಿಗಳು')}
        </h3>
        <table
          className={`manual-checklist-table ${isBoth ? 'checklist-compact text-[9.5px] leading-tight' : 'text-[10px] leading-snug'} w-full table-fixed border-collapse border border-slate-900`}
        >
          {renderChecklistHead(isBoth)}
          {renderChecklistRows(page1Checklist, isBoth)}
        </table>
      </div>

      {/* PAGE 2 */}
      <div className="manual-app-page p-4 sm:p-5 bg-white text-slate-900 border border-slate-300 rounded-xl print:border-0 print:rounded-none print:p-0">
        {renderRefStrip(2, isBoth)}
        <table
          className={`manual-checklist-table ${isBoth ? 'checklist-compact text-[9.5px] leading-tight' : 'text-[10px] leading-snug'} w-full table-fixed border-collapse border border-slate-900`}
        >
          {renderChecklistHead(isBoth)}
          {renderChecklistRows(page2Checklist, isBoth)}
        </table>
        {renderVerificationBlock(isBoth)}
        {renderRecommendationBlock(isBoth)}
        {renderNotesBlock(isBoth)}
        {renderUndertakingBlock(isBoth)}
      </div>
    </>
  );
};

export const ManualApplicationFormModal: React.FC<ManualApplicationFormModalProps> = ({
  initialVariant,
  initialData,
  onApplyToBillReceive,
  onClose,
}) => {
  const { bi } = useNudi();
  const [variant, setVariant] = useState<ManualFormVariant>(initialVariant);
  const [data, setData] = useState<ManualApplicationFormData>(initialData);
  const [lang, setLang] = useState<UiLanguage>('both');
  const [includeLetterhead, setIncludeLetterhead] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<'edit' | 'checklist' | 'preview'>('edit');
  const [printing, setPrinting] = useState<boolean>(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const amountNum = useMemo(
    () => Number((data.claimedAmount || '').replace(/,/g, '')) || 0,
    [data.claimedAmount]
  );

  const below1000RefId = useMemo(() => buildBelow1000RefId(data), [data]);
  const appTrackId = useMemo(
    () =>
      (data.serialNumber || data.referenceNo || below1000RefId).trim(),
    [data.serialNumber, data.referenceNo, below1000RefId]
  );

  useEffect(() => {
    let active = true;
    const trackUrl = buildPublicTrackUrl(
      data.serialNumber,
      data.referenceNo || below1000RefId
    );
    if (!trackUrl) {
      setQrDataUrl('');
      return () => {
        active = false;
      };
    }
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
  }, [data.serialNumber, data.referenceNo, below1000RefId]);

  // Isolated print portal handler (A5 Landscape Front & Back for Below ₹1,000; A4 Portrait 2-page for Above ₹1,000)
  useEffect(() => {
    // Preload Kannada fonts eagerly so synchronous iOS/mobile printing renders crisp text immediately.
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
        : `@media print { @page { size: A4 portrait; margin: 6mm 7mm 6mm 7mm; @top-right { content: none !important; } } }`;
    document.body.classList.add('printing-manual-application');
    const restoreTitle = setTempPrintTitle(
      `Manual-Application-Form-${variant === 'above_1000' ? 'Above-1000' : 'Below-1000-A5-Duplex'}-${data.insuredNumber || 'Blank'}`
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
        dispensaryNameEn: 'ESI Dispensary, Belawadi, Mysuru',
        dispensaryNameKn: 'ಕಾ.ರಾ.ವಿ. ಚಿಕಿತ್ಸಾಲಯ, ಬೆಳವಾಡಿ, ಮೈಸೂರು',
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
        includeLetterhead={includeLetterhead}
        qrDataUrl={qrDataUrl}
        referenceId={appTrackId}
      />
    ) : (
      <Above1000PrintPages
        data={data}
        lang={lang}
        includeLetterhead={includeLetterhead}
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
                        'Medical Reimbursement Application Form (A5 Landscape)',
                        'ವೈದ್ಯಕೀಯ ವೆಚ್ಚ ಮರುಪಾವತಿ ಅರ್ಜಿ ನಮೂನೆ (A5 ಅಡ್ಡ)'
                      )
                    : bi(
                        'Medical Reimbursement Application Form (A4)',
                        'ವೈದ್ಯಕೀಯ ವೆಚ್ಚ ಮರುಪಾವತಿ ಅರ್ಜಿ ನಮೂನೆ (A4)'
                      )}
                </span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {variant === 'below_1000'
                  ? bi(
                      'Below / Up to ₹1,000 (2 Sides · A5 Landscape 210×148mm · Front & Back · Flip Short Edge)',
                      'ರೂ. 1,000/- ಒಳಗೆ (2 ಬದಿ · A5 ಅಡ್ಡ 210×148mm · ಮುಂಭಾಗ & ಹಿಂಭಾಗ · Flip Short Edge)'
                    )
                  : bi(
                      'Above ₹1,000 Proforma (2 Pages · A4 Portrait · Aadhaar row removed · 23-item Checklist)',
                      'ರೂ. 1,000/- ಮೇಲ್ಪಟ್ಟು ನಮೂನೆ (2 ಪುಟ · A4 · ಆಧಾರ್ ಸಾಲು ತೆಗೆಯಲಾಗಿದೆ · 23 ದಾಖಲಾತಿ ಪಟ್ಟಿ)'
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

          {/* Controls row */}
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
                {bi('Below ₹1,000', '₹1,000 ಒಳಗೆ')}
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

              <select
                value={lang}
                onChange={(e) => setLang(e.target.value as UiLanguage)}
                aria-label="Form Language"
                className="h-8 px-2 text-xs bg-white border border-slate-300 rounded-lg font-medium text-slate-800"
              >
                <option value="both">Both (ಕನ್ನಡ + EN)</option>
                <option value="kn">ಕನ್ನಡ (Official)</option>
                <option value="en">English</option>
              </select>

              <button
                type="button"
                onClick={() => setIncludeLetterhead((v) => !v)}
                className={`h-8 px-2.5 text-xs font-medium rounded-lg border ${
                  includeLetterhead
                    ? 'bg-teal-50 border-teal-300 text-teal-800'
                    : 'bg-white border-slate-300 text-slate-700'
                }`}
              >
                {includeLetterhead
                  ? bi('With Letterhead', 'ಲೆಟರ್‌ಹೆಡ್ ಸಹಿತ')
                  : bi('Pre-Printed Paper', 'ಪ್ರಿಂಟ್ ಲೆಟರ್‌ಹೆಡ್')}
              </button>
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
                    'Fill details below to auto-fill Bill Receive & print, OR click "Clear for Blank Form" to print empty paper copies.',
                    'ಕೆಳಗಿನ ವಿವರಗಳನ್ನು ಭರ್ತಿ ಮಾಡಿ ಬಿಲ್ ಸ್ವೀಕೃತಿಗೆ ಕಳುಹಿಸಬಹುದು ಅಥವಾ ಖಾಲಿ ಫಾರ್ಮ್ ಮುದ್ರಿಸಲು "ಖಾಲಿ ಫಾರ್ಮ್" ಒತ್ತಿ.'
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
                    onValueChange={(v) => setData((p) => ({ ...p, insuredFullName: v }))}
                    placeholder="Full name"
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {bi('2. IP Number (10 digits)', '2. ವಿಮಾ ಸಂಖ್ಯೆ (10 ಅಂಕಿ)')}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={10}
                    value={data.insuredNumber}
                    onChange={(e) =>
                      setData((p) => ({
                        ...p,
                        insuredNumber: e.target.value.replace(/\D/g, '').slice(0, 10),
                      }))
                    }
                    placeholder="10-digit IP number"
                    className="w-full h-9 px-2.5 font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {bi('Mobile Number (10 digits)', 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ (10 ಅಂಕಿ)')}
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={data.mobileNumber}
                    onChange={(e) =>
                      setData((p) => ({
                        ...p,
                        mobileNumber: e.target.value.replace(/\D/g, '').slice(0, 10),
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
                      if (n > 1000 && variant === 'below_1000') setVariant('above_1000');
                      if (n > 0 && n <= 1000 && variant === 'above_1000') setVariant('below_1000');
                    }}
                    placeholder="e.g. 850 or 2500"
                    className="w-full h-9 px-2.5 font-mono font-semibold border border-slate-300 rounded-lg"
                  />
                  {amountNum > 0 && (
                    <p className="mt-1 text-[11px] text-teal-800">
                      {amountNum <= 1000
                        ? bi('Auto-selected: Below ₹1,000 form', 'ಸ್ವಯಂ ಆಯ್ಕೆ: ₹1,000 ಒಳಗಿನ ನಮೂನೆ')
                        : bi('Auto-selected: Above ₹1,000 form', 'ಸ್ವಯಂ ಆಯ್ಕೆ: ₹1,000 ಮೇಲ್ಪಟ್ಟ ನಮೂನೆ')}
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
                    onChange={(e) => setData((p) => ({ ...p, prescriptionCount: e.target.value }))}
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
                    onChange={(e) => setData((p) => ({ ...p, cashBillCount: e.target.value }))}
                    placeholder="e.g. 3"
                    className="w-full h-9 px-2.5 font-mono border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="block font-medium text-slate-700 mb-1">
                    {bi('Patient Relation to IP', 'ರೋಗಿಯು ವಿಮಾದಾರರಿಗೆ ಇರುವ ಸಂಬಂಧ')}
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
                  <div className="sm:col-span-2 lg:col-span-3">
                    <label className="block font-medium text-slate-700 mb-1">
                      {bi(
                        'Family Member Name, Age & Relationship',
                        'ಕುಟುಂಬ ಸದಸ್ಯರ ಹೆಸರು, ವಯಸ್ಸು ಮತ್ತು ಸಂಬಂಧ'
                      )}
                    </label>
                    <NudiInput
                      value={data.familyDetails}
                      onValueChange={(v) => setData((p) => ({ ...p, familyDetails: v }))}
                      placeholder="e.g. Lakshmi, Wife, 38 yrs"
                      className="w-full h-9 px-2.5 border border-slate-300 rounded-lg"
                    />
                  </div>
                )}

                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="block font-medium text-slate-700 mb-1">
                    {bi('Residential Address', 'ವಿಮಾದಾರರ ಮನೆ ವಿಳಾಸ')}
                  </label>
                  <NudiInput
                    value={data.address}
                    onValueChange={(v) => setData((p) => ({ ...p, address: v }))}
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
                    onChange={(e) => setData((p) => ({ ...p, date: e.target.value }))}
                    placeholder="dd-mm-yyyy"
                    className="w-full h-9 px-2.5 font-mono border border-slate-300 rounded-lg"
                  />
                </div>

                {variant === 'above_1000' && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        {bi('D.C. Bill No.', 'ಡಿ.ಸಿ. ಬಿಲ್ ಸಂ.')}
                      </label>
                      <input
                        type="text"
                        value={data.dcBillNumber}
                        onChange={(e) => setData((p) => ({ ...p, dcBillNumber: e.target.value }))}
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
                        onChange={(e) => setData((p) => ({ ...p, dcBillDate: e.target.value }))}
                        placeholder="dd-mm-yyyy"
                        className="w-full h-9 px-2 font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                )}

                {variant === 'below_1000' && (
                  <>
                    <div className="sm:col-span-2 lg:col-span-3">
                      <label className="block font-medium text-slate-700 mb-1">
                        {bi('Medical Officer Remarks (Optional)', 'ವೈದ್ಯಾಧಿಕಾರಿಗಳ ಷರಾ (ಐಚ್ಛಿಕ)')}
                      </label>
                      <NudiInput
                        value={data.moRemarks}
                        onValueChange={(v) => setData((p) => ({ ...p, moRemarks: v }))}
                        placeholder="Leave blank to write by hand after printing"
                        className="w-full h-9 px-2.5 border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div className="sm:col-span-2 lg:col-span-3">
                      <label className="block font-medium text-slate-700 mb-1">
                        {bi(
                          'Referred to ESI / Govt. Hospital? (Optional)',
                          'ಹೆಚ್ಚಿನ ಚಿಕಿತ್ಸೆಗಾಗಿ ಉಲ್ಲೇಖಿಸಲಾಗಿದೆಯೇ? (ಐಚ್ಛಿಕ)'
                        )}
                      </label>
                      <NudiInput
                        value={data.referredDetails}
                        onValueChange={(v) => setData((p) => ({ ...p, referredDetails: v }))}
                        placeholder="Leave blank to write by hand after printing"
                        className="w-full h-9 px-2.5 border border-slate-300 rounded-lg"
                      />
                    </div>
                  </>
                )}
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
                        {bi('Document Details (Leave blank for hand entry)', 'ದಾಖಲಾತಿಗಳ ವಿವರ')}
                      </th>
                      <th className="px-2 py-2 text-center w-[72px]">{bi('Original', 'ಮೂಲ')}</th>
                      <th className="px-2 py-2 text-center w-[72px]">{bi('Copy', 'ನಕಲು')}</th>
                      <th className="px-2 py-2 text-center w-[120px]">{bi('Status', 'ಸ್ಥಿತಿ')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {ABOVE_1000_CHECKLIST.map((item) => {
                      const entry = data.checklist[item.no] || { orig: '', copy: '', enclosed: '' };
                      const updateEntry = (
                        patch: Partial<{ orig: string; copy: string; enclosed: '' | 'yes' | 'no' }>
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
                          <td className="px-2 py-2 text-center font-mono font-semibold">{item.no}</td>
                          <td className="px-2 py-2">
                            <div className="font-medium text-slate-900">{item.kn}</div>
                            <div className="text-[11px] text-slate-500">{item.en}</div>
                            {item.subKn && item.subEn && (
                              <div className="pl-3 mt-1 space-y-0.5 text-[11px] text-slate-600">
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
                              onChange={(e) => updateEntry({ orig: e.target.value })}
                              className="w-12 h-8 px-1 text-center font-mono border border-slate-300 rounded"
                            />
                          </td>
                          <td className="px-2 py-2 text-center">
                            <input
                              type="text"
                              value={entry.copy}
                              onChange={(e) => updateEntry({ copy: e.target.value })}
                              className="w-12 h-8 px-1 text-center font-mono border border-slate-300 rounded"
                            />
                          </td>
                          <td className="px-2 py-2 text-center">
                            <select
                              value={entry.enclosed}
                              onChange={(e) =>
                                updateEntry({ enclosed: e.target.value as '' | 'yes' | 'no' })
                              }
                              className="h-8 px-1.5 text-xs bg-white border border-slate-300 rounded"
                            >
                              <option value="">—</option>
                              <option value="yes">{bi('Enclosed', 'ಲಗತ್ತಿಸಿದೆ')}</option>
                              <option value="no">{bi('Not Enclosed', 'ಲಗತ್ತಿಸಿಲ್ಲ')}</option>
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
            <div className="space-y-4 max-w-[210mm] mx-auto">{renderPages()}</div>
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
                <span>{bi('Send to Bill Receive', 'ಬಿಲ್ ಸ್ವೀಕೃತಿಗೆ ಕಳುಹಿಸಿ')}</span>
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
                  ? bi('Print A5 (Front & Back)', 'A5 ಮುದ್ರಿಸಿ (ಮುಂಭಾಗ ಮತ್ತು ಹಿಂಭಾಗ)')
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
