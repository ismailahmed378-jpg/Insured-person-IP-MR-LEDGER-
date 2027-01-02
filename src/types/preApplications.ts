import { Timestamp } from 'firebase/firestore';
import { PATIENT_RELATION_OPTIONS, PatientRelation } from './claims';
import { ManualFormVariant } from '../components/ManualApplicationFormModal';

export type PreApplicationStatus = 'pending' | 'received' | 'rejected';

export interface PreApplicationRecord {
  id: string;
  referenceNo: string;
  formVariant: ManualFormVariant;
  insuredFullName: string;
  insuredNumber: string;
  mobileNumber: string;
  claimedAmount: number;
  patientRelations: string;
  familyDetails: string;
  prescriptionCount: string;
  cashBillCount: string;
  address: string;
  place: string;
  applicationDate: string;
  moRemarks: string;
  referredDetails: string;
  checklistJson: string;
  sourceApp: string;
  status: PreApplicationStatus;
  linkedClaimId: string;
  linkedSerialNumber: string;
  staffNote: string;
  processedByUid: string;
  processedByUsername: string;
  submittedAt: Timestamp | null;
  updatedAt: Timestamp | null;
  fromJsonImport?: boolean;
}

const RELATION_SYNONYMS: ReadonlyArray<{
  canonical: PatientRelation;
  pattern: RegExp;
}> = [
  {
    canonical: 'Spouse',
    pattern: /\b(spouse|husband|wife|partner)\b|ಪತಿ|ಪತ್ನಿ/i,
  },
  {
    canonical: 'Father',
    pattern: /\b(father|dad)\b|ತಂದೆ/i,
  },
  {
    canonical: 'Mother',
    pattern: /\b(mother|mom|mum)\b|ತಾಯಿ/i,
  },
  {
    canonical: 'Son',
    pattern: /\bson\b|ಮಗ/i,
  },
  {
    canonical: 'Daughter',
    pattern: /\bdaughter\b|ಮಗಳು/i,
  },
  {
    canonical: 'Self',
    pattern: /\b(self|ip|insured\s*person)\b|ಸ್ವತಃ|ವಿಮಾದಾರ/i,
  },
];

export function parseRelationsList(raw: string): PatientRelation[] {
  const valid = new Set<string>(PATIENT_RELATION_OPTIONS);
  const parts = String(raw || '')
    .split(/[,;/|&\n]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const out: PatientRelation[] = [];
  const push = (rel: PatientRelation) => {
    if (valid.has(rel) && !out.includes(rel)) {
      out.push(rel);
    }
  };
  for (const part of parts) {
    const exact = PATIENT_RELATION_OPTIONS.find(
      (opt) => opt.toLowerCase() === part.toLowerCase()
    );
    if (exact) {
      push(exact);
      continue;
    }
    for (const syn of RELATION_SYNONYMS) {
      if (syn.pattern.test(part)) {
        push(syn.canonical);
      }
    }
  }
  return out.length > 0 ? out : ['Self'];
}
