/**
 * Security Rules Adversarial Test Suite ("Dirty Dozen" Payloads)
 * Maps each attack vector from security_spec.md to the rule gate that rejects it.
 */

export interface AdversarialCase {
  id: number;
  name: string;
  targetPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  enforcingGate: string;
}

export const dirtyDozenSuite: AdversarialCase[] = [
  {
    id: 1,
    name: 'Unverified Email Spoof as Bootstrapped Admin',
    targetPath: '/claims/claim-001',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'isVerified() requires request.auth.token.email_verified == true',
  },
  {
    id: 2,
    name: 'Self-Assigned Admin Role on Registration',
    targetPath: '/staffPublic/user-123',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    enforcingGate: "staffPublic create enforces (isAdmin() || (incoming().role == 'intake' && incoming().active == true))",
  },
  {
    id: 3,
    name: 'Role Escalation Update by Non-Admin',
    targetPath: '/staffPublic/user-123',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'staffPublic update enforces incoming().role == existing().role and affectedKeys().hasOnly(...)',
  },
  {
    id: 4,
    name: 'Cross-User PII Read on staffPrivate',
    targetPath: '/staffPrivate/other-user-456',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'staffPrivate get enforces isOwner(uid) || isAdmin()',
  },
  {
    id: 5,
    name: 'Blanket Claims List by Intake Officer',
    targetPath: '/claims',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'claims list restricts intake officers to resource.data.receivedByUid == request.auth.uid',
  },
  {
    id: 6,
    name: 'Shadow Ghost Field Injection on Claim Create',
    targetPath: '/claims/claim-002',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'isValidClaim() enforces exact keys via hasAll() && hasOnly()',
  },
  {
    id: 7,
    name: 'Identity Spoofing on Bill Receipt (receivedByUid != auth.uid)',
    targetPath: '/claims/claim-003',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'claims create enforces incoming().receivedByUid == request.auth.uid',
  },
  {
    id: 8,
    name: 'Client Timestamp Forgery on Claim Create',
    targetPath: '/claims/claim-004',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'claims create enforces incoming().createdAt == request.time && incoming().updatedAt == request.time',
  },
  {
    id: 9,
    name: 'ID Poisoning (>128 chars or invalid characters)',
    targetPath: '/claims/' + 'a'.repeat(150),
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'isValidId(claimId) enforces size <= 128 and regex ^[a-zA-Z0-9_\\-]+$',
  },
  {
    id: 10,
    name: 'Intake Officer Attempting Pharmacist Statement Update',
    targetPath: '/claims/claim-001',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'Pharmacist action requires isReviewer() and affectedKeys().hasOnly(...)',
  },
  {
    id: 11,
    name: 'Terminal State Tampering on Settled Claim',
    targetPath: '/claims/claim-settled',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    enforcingGate: "Non-admin update requires !(existing().status in ['settled', 'rejected'])",
  },
  {
    id: 12,
    name: 'Orphaned Line Item / Audit Log Tampering',
    targetPath: '/claims/missing-claim/lineItems/item-1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'Master gate enforces existsParentClaim(claimId); auditLogs allow update, delete: if false',
  },
];
