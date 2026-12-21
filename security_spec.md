# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **Verified Identity Required**: Every read and write operation requires `request.auth != null` and `request.auth.token.email_verified == true`.
2. **PII Isolation**: Staff emails and phone numbers live exclusively in `/staffPrivate/{uid}` and are readable only by the profile owner or an admin (`isAdmin()`). `/staffPublic/{uid}` contains zero PII.
3. **No Self-Assigned Privileges**: Non-admin users creating `/staffPublic/{uid}` can only register with `role: 'intake'`. Only an existing admin (`IsmailAhmed378@gmail.com` with verified email or doc in `/admins/{uid}`) can assign `'pharmacist'` or `'admin'` roles or create `/admins/{uid}`.
4. **Master Gate for Subcollections**: Every document in `/claims/{claimId}/lineItems/{itemId}` and `/claims/{claimId}/auditLogs/{logId}` must verify that `/claims/{claimId}` exists and that the caller has authorized access to the parent claim.
5. **Immutable Creator & Server Timestamps**: `receivedByUid`, `createdByUid`, `actorUid`, and `createdAt` cannot be forged or altered after creation; `createdAt` and `updatedAt` must equal `request.time`.
6. **Terminal State Locking**: Once a claim reaches `status == 'settled'` or `status == 'rejected'`, non-admin users cannot mutate the claim or its line items.
7. **Append-Only Audit Trail**: Documents in `/claims/{claimId}/auditLogs/{logId}` cannot be updated or deleted by anyone.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Email Spoof**: Request with `email: 'IsmailAhmed378@gmail.com'` and `email_verified: false` -> `PERMISSION_DENIED`.
2. **Self-Assigned Admin Role**: Non-admin user creating `/staffPublic/{uid}` with `role: 'admin'` -> `PERMISSION_DENIED`.
3. **Role Escalation Update**: Non-admin user updating own `/staffPublic/{uid}` with `role: 'pharmacist'` -> `PERMISSION_DENIED`.
4. **Cross-User PII Read**: Non-admin user calling `get` on `/staffPrivate/{otherUid}` -> `PERMISSION_DENIED`.
5. **Blanket Claims List by Intake User**: Intake user querying `/claims` without matching `receivedByUid == request.auth.uid` -> `PERMISSION_DENIED`.
6. **Shadow Field Injection on Claim Create**: Payload including an unexpected ghost field `isVerified: true` -> `PERMISSION_DENIED`.
7. **Identity Spoofing on Bill Receipt**: Intake user creating `/claims/{id}` with `receivedByUid: 'anotherUser'` -> `PERMISSION_DENIED`.
8. **Client Timestamp Forgery**: Creating `/claims/{id}` with a backdated `createdAt` != `request.time` -> `PERMISSION_DENIED`.
9. **ID Poisoning**: Creating `/claims/{150_char_invalid_id!}` -> `PERMISSION_DENIED`.
10. **Intake Officer Writing Pharmacist Statement**: Non-pharmacist/non-admin attempting to update `pharmacistStatement` or `approvedAmount` -> `PERMISSION_DENIED`.
11. **Terminal State Tampering**: Pharmacist attempting to modify a claim after `status == 'settled'` -> `PERMISSION_DENIED`.
12. **Orphaned Line Item / Audit Tampering**: Creating `/claims/nonexistent/lineItems/item1` or updating an existing `/claims/{id}/auditLogs/{logId}` -> `PERMISSION_DENIED`.
