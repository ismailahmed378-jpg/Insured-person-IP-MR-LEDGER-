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

export function parseRelationsList(raw: string): PatientRelation[] {
  const valid = new Set<string>(PATIENT_RELATION_OPTIONS);
  const parts = String(raw || '')
    .split(/[,;/]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const out: PatientRelation[] = [];
  for (const part of parts) {
    const match = PATIENT_RELATION_OPTIONS.find(
      (opt) => opt.toLowerCase() === part.toLowerCase()
    );
    if (match && valid.has(match) && !out.includes(match)) {
      out.push(match);
    }
  }
  return out.length > 0 ? out : ['Self'];
}
