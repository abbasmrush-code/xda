import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';

let testEnv: RulesTestEnvironment;

export async function runSecurityRuleTests() {
  testEnv = await initializeTestEnvironment({
    projectId: 'kalimat-rules-test',
    firestore: {
      rules: readFileSync('firestore.rules', 'utf8'),
    },
  });

  const alice = testEnv.authenticatedContext('alice', {
    email: 'alice@example.com',
    email_verified: true,
  });
  const aliceUnverified = testEnv.authenticatedContext('alice', {
    email: 'alice@example.com',
    email_verified: false,
  });
  const bob = testEnv.authenticatedContext('bob', {
    email: 'bob@example.com',
    email_verified: true,
  });

  const validDoc = (ownerId = 'alice') => ({
    ownerId,
    title: 'امتحان اللغة العربية',
    category: 'أسئلة امتحانات',
    typeLabel: 'A4',
    content: 'السؤال الأول',
    clientUpdatedAt: Date.now(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Positive baseline: Alice creates her own doc
  await assertSucceeds(setDoc(doc(alice.firestore(), 'users/alice/documents/doc_1'), validDoc()));

  // 1. Identity Spoofing
  await assertFails(setDoc(doc(alice.firestore(), 'users/alice/documents/doc_spoof'), validDoc('bob')));

  // 2. Cross-Tenant Read & List
  await assertFails(getDoc(doc(bob.firestore(), 'users/alice/documents/doc_1')));
  await assertFails(
    getDocs(query(collection(bob.firestore(), 'users/alice/documents'), where('ownerId', '==', 'alice')))
  );

  // 3. Unverified Email Write
  await assertFails(setDoc(doc(aliceUnverified.firestore(), 'users/alice/documents/doc_unv'), validDoc()));

  // 4. Shadow Field Injection (Create)
  await assertFails(
    setDoc(doc(alice.firestore(), 'users/alice/documents/doc_shadow'), { ...validDoc(), isAdmin: true })
  );

  // 5. Shadow Field Injection (Update)
  await assertFails(
    updateDoc(doc(alice.firestore(), 'users/alice/documents/doc_1'), {
      role: 'superadmin',
      updatedAt: serverTimestamp(),
    })
  );

  // 6. ID Poisoning Attack
  await assertFails(setDoc(doc(alice.firestore(), `users/alice/documents/${'a'.repeat(160)}`), validDoc()));
  await assertFails(setDoc(doc(alice.firestore(), 'users/alice/documents/bad$id!'), validDoc()));

  // 7. Invalid Category Enum
  await assertFails(
    setDoc(doc(alice.firestore(), 'users/alice/documents/doc_bad_cat'), { ...validDoc(), category: 'مخترق' })
  );

  // 8. Value Poisoning / Size Overflow
  await assertFails(
    updateDoc(doc(alice.firestore(), 'users/alice/documents/doc_1'), {
      title: 'x'.repeat(350),
      updatedAt: serverTimestamp(),
    })
  );

  // 9. Immutable Owner Tampering
  await assertFails(
    updateDoc(doc(alice.firestore(), 'users/alice/documents/doc_1'), {
      ownerId: 'bob',
      updatedAt: serverTimestamp(),
    })
  );

  // 10. Client Timestamp Forgery
  await assertFails(
    setDoc(doc(alice.firestore(), 'users/alice/documents/doc_time'), {
      ...validDoc(),
      createdAt: new Date('2020-01-01T00:00:00Z'),
    })
  );

  // 11. Orphaned Research Section & Mismatched researchId
  await assertFails(
    setDoc(doc(alice.firestore(), 'users/alice/researches/nonexistent/sections/sec_1'), {
      ownerId: 'alice',
      researchId: 'other_res',
      title: 'المقدمة',
      content: 'نص',
      order: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Positive atomic batch for ResearchPaper + Section
  const batch = writeBatch(alice.firestore());
  batch.set(doc(alice.firestore(), 'users/alice/researches/res_1'), {
    ownerId: 'alice',
    university: 'جامعة بغداد',
    college: 'كلية التربية',
    title: 'بحث تجريبي',
    author: 'أحمد',
    supervisor: 'د. محمد',
    year: '2026',
    includeCover: true,
    includeToc: true,
    includeBorder: true,
    sectionCount: 1,
    clientUpdatedAt: Date.now(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(alice.firestore(), 'users/alice/researches/res_1/sections/sec_1'), {
    ownerId: 'alice',
    researchId: 'res_1',
    title: 'المقدمة',
    content: 'محتوى المقدمة',
    order: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await assertSucceeds(batch.commit());

  // 12. PII Enumeration (Users Collection List)
  await assertFails(getDocs(collection(alice.firestore(), 'users')));

  await testEnv.cleanup();
}
