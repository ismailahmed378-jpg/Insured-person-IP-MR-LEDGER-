import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  normalizeIpKey,
  ReimbursementClaim,
  VALIDATION_LIMITS,
} from '../types/claims';

export type CounterKind = 'claims' | 'dc' | 'payment' | 'office';

export interface IpClaimCheckRecord {
  claimId: string;
  ipKey: string;
  insuredNumber: string;
  serialNumber: string;
  receivedDate: string;
  receivedDateIso: string;
  billType: string;
  patientRelation: string;
  claimedAmount: number;
  status: ReimbursementClaim['status'];
  isObjected: boolean;
  financialYear: string;
  receivedByUid: string;
}

export interface DuplicateUtrMatch {
  utr: string;
  claimId: string;
  serialNumber: string;
  insuredNumber: string;
  insuredFullName: string;
  amountSanctionedDate: string;
}

export function getCounterDocId(kind: CounterKind, fy: string): string {
  const safeFy = fy.replace(/[^0-9-]/g, '');
  return `${kind}_${safeFy}`;
}

export function getCurrentFyShort(date = new Date()): string {
  const y = date.getMonth() >= 3 ? date.getFullYear() : date.getFullYear() - 1;
  return `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
}

export function getCurrentFyLong(date = new Date()): string {
  const y = date.getMonth() >= 3 ? date.getFullYear() : date.getFullYear() - 1;
  return `${y}-${y + 1}`;
}

export function buildRecentFyLongOptions(count = 10): string[] {
  const startY =
    new Date().getMonth() >= 3
      ? new Date().getFullYear()
      : new Date().getFullYear() - 1;
  return Array.from({ length: count }, (_, idx) => {
    const y = startY - idx;
    return `${y}-${y + 1}`;
  });
}

export function buildRecentFyShortOptions(count = 10): string[] {
  const startY =
    new Date().getMonth() >= 3
      ? new Date().getFullYear()
      : new Date().getFullYear() - 1;
  return Array.from({ length: count }, (_, idx) => {
    const y = startY - idx;
    return `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
  });
}

export function getDefaultActiveFyShorts(date = new Date()): string[] {
  const startY = date.getMonth() >= 3 ? date.getFullYear() : date.getFullYear() - 1;
  const curr = `${startY}-${String((startY + 1) % 100).padStart(2, '0')}`;
  const prevY = startY - 1;
  const prev = `${prevY}-${String((prevY + 1) % 100).padStart(2, '0')}`;
  return [curr, prev];
}

export async function getCounterLastSeq(
  kind: CounterKind,
  fy: string
): Promise<number | null> {
  const counterId = getCounterDocId(kind, fy);
  const snap = await getDoc(doc(db, 'counters', counterId));
  if (!snap.exists()) return null;
  const val = snap.data().lastSeq;
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

/**
 * Admin-only: sets the NEXT number that will be issued (stores nextNumber - 1 as lastSeq).
 */
export async function setAdminNextStartingNumber(params: {
  kind: CounterKind;
  fy: string;
  nextNumber: number;
  uid: string;
}): Promise<number> {
  const clampedNext = Math.max(1, Math.min(99999, Math.floor(params.nextNumber)));
  const lastSeq = clampedNext - 1;
  const counterId = getCounterDocId(params.kind, params.fy);
  await setDoc(doc(db, 'counters', counterId), {
    counterId,
    kind: params.kind,
    fy: params.fy,
    lastSeq,
    updatedByUid: params.uid,
    updatedAt: serverTimestamp(),
  });
  return clampedNext;
}

/**
 * Atomically allocates `count` consecutive sequence numbers using a Firestore transaction.
 * Guarantees two staff members saving at the exact same second never get the same number.
 */
export async function allocateNextSequence(params: {
  kind: CounterKind;
  fy: string;
  count?: number;
  seedMinLastSeq?: number;
  uid: string;
}): Promise<{ firstSeq: number; lastSeq: number }> {
  const count = Math.max(1, Math.min(25, Math.floor(params.count || 1)));
  const seed = Math.max(0, Math.min(99998, Math.floor(params.seedMinLastSeq || 0)));
  const counterId = getCounterDocId(params.kind, params.fy);
  const ref = doc(db, 'counters', counterId);

  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const existingSeq = snap.exists()
      ? Number(snap.data().lastSeq || 0)
      : 0;
    const base = Math.max(
      Number.isFinite(existingSeq) ? Math.floor(existingSeq) : 0,
      seed
    );
    const firstSeq = Math.max(1, Math.min(99999, base + 1));
    const lastSeq = Math.max(firstSeq, Math.min(99999, base + count));

    tx.set(ref, {
      counterId,
      kind: params.kind,
      fy: params.fy,
      lastSeq,
      updatedByUid: params.uid,
      updatedAt: serverTimestamp(),
    });

    return { firstSeq, lastSeq };
  });
}

/**
 * Best-effort sync of lightweight non-bank claim check record so Intake-only staff
 * can detect duplicate bills and 5-year Spectacles repeats entered by other staff.
 */
export async function syncIpClaimCheck(
  claim: Pick<
    ReimbursementClaim,
    | 'id'
    | 'ipKey'
    | 'insuredNumber'
    | 'serialNumber'
    | 'receivedDate'
    | 'receivedDateIso'
    | 'billType'
    | 'patientRelation'
    | 'claimedAmount'
    | 'status'
    | 'isObjected'
    | 'financialYear'
    | 'receivedByUid'
  >
): Promise<void> {
  if (!claim.id || !VALIDATION_LIMITS.ID_REGEX.test(claim.id)) return;
  const ipKey = claim.ipKey || normalizeIpKey(claim.insuredNumber || '');
  if (!ipKey || !VALIDATION_LIMITS.ID_REGEX.test(ipKey)) return;
  try {
    await setDoc(doc(db, 'ipClaimChecks', claim.id), {
      claimId: claim.id,
      ipKey: ipKey.slice(0, 60),
      insuredNumber: (claim.insuredNumber || '').trim().slice(0, 60),
      serialNumber: (claim.serialNumber || '').trim().slice(0, 20),
      receivedDate: (claim.receivedDate || '').slice(0, 10),
      receivedDateIso: (claim.receivedDateIso || '').slice(0, 10),
      billType: (claim.billType || 'Medicine').slice(0, 60),
      patientRelation: (claim.patientRelation || 'Self').slice(0, 100),
      claimedAmount: Math.max(0, Math.min(10000000, Number(claim.claimedAmount) || 0)),
      status: claim.status,
      isObjected: Boolean(claim.isObjected),
      financialYear: (claim.financialYear || getCurrentFyLong()).slice(0, 12),
      receivedByUid: claim.receivedByUid,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking best-effort index write
  }
}

export async function deleteIpClaimCheck(claimId: string): Promise<void> {
  if (!claimId || !VALIDATION_LIMITS.ID_REGEX.test(claimId)) return;
  try {
    await deleteDoc(doc(db, 'ipClaimChecks', claimId));
  } catch {
    // Ignore missing or restricted delete
  }
}

/**
 * Fetches ALL matching records for one IP Number directly from Firestore across ALL years
 * and ALL staff (targeted query: only reads matching docs for this IP).
 */
export async function fetchClaimsByIpForChecks(params: {
  ipNumber: string;
  canReadAllClaims: boolean;
  localClaims: ReimbursementClaim[];
}): Promise<{
  checks: IpClaimCheckRecord[];
  fullClaims: ReimbursementClaim[];
}> {
  const cleanIp = params.ipNumber.trim();
  const ipKey = normalizeIpKey(cleanIp);
  if (!cleanIp || !ipKey) {
    return { checks: [], fullClaims: [] };
  }

  const fullById = new Map<string, ReimbursementClaim>();
  const checksById = new Map<string, IpClaimCheckRecord>();

  // Seed with local cached claims matching this IP
  for (const c of params.localClaims) {
    if (
      (c.insuredNumber || '').trim() === cleanIp ||
      normalizeIpKey(c.insuredNumber || '') === ipKey
    ) {
      fullById.set(c.id, c);
      checksById.set(c.id, {
        claimId: c.id,
        ipKey: c.ipKey || ipKey,
        insuredNumber: c.insuredNumber,
        serialNumber: c.serialNumber,
        receivedDate: c.receivedDate,
        receivedDateIso: c.receivedDateIso,
        billType: c.billType || 'Medicine',
        patientRelation: c.patientRelation || 'Self',
        claimedAmount: Number(c.claimedAmount) || 0,
        status: c.status,
        isObjected: Boolean(c.isObjected),
        financialYear: c.financialYear,
        receivedByUid: c.receivedByUid,
      });
    }
  }

  const tasks: Promise<void>[] = [];

  if (params.canReadAllClaims) {
    tasks.push(
      getDocs(
        query(
          collection(db, 'claims'),
          where('insuredNumber', '==', cleanIp),
          limit(100)
        )
      )
        .then((snap) => {
          snap.forEach((d) => {
            const c = { id: d.id, ...d.data() } as ReimbursementClaim;
            fullById.set(c.id, c);
            checksById.set(c.id, {
              claimId: c.id,
              ipKey: c.ipKey || ipKey,
              insuredNumber: c.insuredNumber,
              serialNumber: c.serialNumber,
              receivedDate: c.receivedDate,
              receivedDateIso: c.receivedDateIso,
              billType: c.billType || 'Medicine',
              patientRelation: c.patientRelation || 'Self',
              claimedAmount: Number(c.claimedAmount) || 0,
              status: c.status,
              isObjected: Boolean(c.isObjected),
              financialYear: c.financialYear,
              receivedByUid: c.receivedByUid,
            });
          });
        })
        .catch(() => {
          // Keep local fallback
        })
    );
  }

  tasks.push(
    getDocs(
      query(
        collection(db, 'ipClaimChecks'),
        where('ipKey', '==', ipKey),
        limit(100)
      )
    )
      .then((snap) => {
        snap.forEach((d) => {
          const r = d.data() as IpClaimCheckRecord;
          if (r?.claimId && !checksById.has(r.claimId)) {
            checksById.set(r.claimId, r);
          }
        });
      })
      .catch(() => {
        // Keep local fallback
      })
  );

  await Promise.all(tasks);

  return {
    checks: Array.from(checksById.values()),
    fullClaims: Array.from(fullById.values()),
  };
}

/**
 * Queries Firestore across ALL years to detect if any entered bank UTR number
 * was already recorded on a different claim.
 */
export async function findDuplicateUtrsInDb(
  utrs: string[],
  excludeClaimIds: Set<string> = new Set()
): Promise<DuplicateUtrMatch[]> {
  const uniqueUtrs = Array.from(
    new Set(
      utrs
        .map((u) => (u || '').trim().toUpperCase())
        .filter((u) => u.length >= 4)
    )
  ).slice(0, 15);

  if (uniqueUtrs.length === 0) return [];

  const matches: DuplicateUtrMatch[] = [];
  const seenKeys = new Set<string>();

  await Promise.all(
    uniqueUtrs.map(async (utr) => {
      try {
        const snap = await getDocs(
          query(
            collection(db, 'claims'),
            where('bankUtrNumber', '==', utr),
            limit(5)
          )
        );
        snap.forEach((d) => {
          if (excludeClaimIds.has(d.id)) return;
          const data = d.data() as ReimbursementClaim;
          if (data.status === 'rejected') return;
          const key = `${utr}::${d.id}`;
          if (seenKeys.has(key)) return;
          seenKeys.add(key);
          matches.push({
            utr,
            claimId: d.id,
            serialNumber: data.serialNumber || d.id,
            insuredNumber: data.insuredNumber || '',
            insuredFullName: data.insuredFullName || '',
            amountSanctionedDate: data.amountSanctionedDate || '',
          });
        });
      } catch {
        // Ignore transient offline check error
      }
    })
  );

  return matches;
}
