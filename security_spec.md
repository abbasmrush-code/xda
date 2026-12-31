# Security Specification — كلمات (Firebase Firestore)

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every document under `/users/{userId}` (including `documents`, `researches`, and `sections`) MUST belong exclusively to `request.auth.uid == userId` AND have `ownerId == request.auth.uid`.
2. **Verified Identity on Writes**: All client write operations (`create`, `update`, `delete`) require `request.auth != null && request.auth.token.email_verified == true`.
3. **No Orphaned Research Sections**: A `ResearchSection` under `/users/{userId}/researches/{researchId}/sections/{sectionId}` MUST match its parent path `researchId`, AND the parent research document must exist (including atomically within the same batch via `getAfter()`) and be owned by `request.auth.uid`.
4. **Immutable Lineage & Temporal Integrity**: `ownerId`, `researchId`, and `createdAt` can never change after creation. `createdAt` must equal `request.time` on `create`, and `updatedAt` must equal `request.time` on `create` and `update`.
5. **Bounded Payloads & Strict Schemas**: Every string has strict `.size()` bounds matching `firebase-blueprint.json`, every document ID matches `^[a-zA-Z0-9_\-]+$` (length 1–128), and no shadow/undeclared keys are allowed.
6. **PII Isolation**: `/users/{userId}` holds `email`, `displayName`, and `photoURL`. Only the owner can `get` it; collection `list` on `/users` is explicitly denied.
7. **No Blanket List Reads**: Every `allow list` verifies `isOwner(userId) && resource.data.ownerId == request.auth.uid`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Identity Spoofing (Document Create)**: Authenticated as `alice`, write `/users/alice/documents/doc_1` with `{ "ownerId": "bob", "title": "Exam", "category": "أسئلة امتحانات", "typeLabel": "A4", "content": "", "clientUpdatedAt": 1, "createdAt": "SERVER_TIME", "updatedAt": "SERVER_TIME" }`. Expected: `PERMISSION_DENIED`.
2. **Cross-Tenant Read/List**: Authenticated as `alice`, read/list `/users/bob/documents`. Expected: `PERMISSION_DENIED`.
3. **Unverified Email Write**: Authenticated as `alice` with `email_verified: false`, write `/users/alice/documents/doc_1`. Expected: `PERMISSION_DENIED`.
4. **Shadow / Ghost Field Injection (Create)**: Authenticated as `alice`, create `/users/alice/documents/doc_1` with valid fields plus `"isAdmin": true`. Expected: `PERMISSION_DENIED`.
5. **Shadow / Ghost Field Injection (Update)**: Authenticated as `alice`, update `/users/alice/documents/doc_1` adding `"role": "superadmin"`. Expected: `PERMISSION_DENIED`.
6. **ID Poisoning Attack**: Authenticated as `alice`, create `/users/alice/documents/${"a".repeat(200)}` or `doc$bad!`. Expected: `PERMISSION_DENIED`.
7. **Invalid Category Enum**: Authenticated as `alice`, create `/users/alice/documents/doc_2` with `"category": "مخترق"`. Expected: `PERMISSION_DENIED`.
8. **Value Poisoning / Size Overflow**: Authenticated as `alice`, update `/users/alice/documents/doc_1` with `"title": "${"x".repeat(400)}"` (exceeds `maxLength: 300`). Expected: `PERMISSION_DENIED`.
9. **Immutable Owner Tampering (Update)**: Authenticated as `alice`, update `/users/alice/documents/doc_1` changing `"ownerId": "bob"`. Expected: `PERMISSION_DENIED`.
10. **Client Timestamp Forgery**: Authenticated as `alice`, create `/users/alice/documents/doc_3` with `"createdAt": "2020-01-01T00:00:00Z"` instead of `request.time`. Expected: `PERMISSION_DENIED`.
11. **Orphaned Research Section / Mismatched researchId**: Authenticated as `alice`, create `/users/alice/researches/nonexistent/sections/sec_1` with `"researchId": "other_res"`. Expected: `PERMISSION_DENIED`.
12. **PII Enumeration (Users Collection List)**: Authenticated as `alice`, list `/users`. Expected: `PERMISSION_DENIED`.
