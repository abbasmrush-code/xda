import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  initializeFirestore,
  limit,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
  type DocumentReference,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  BackupPayload,
  DocumentCategory,
  GoogleAccountProfile,
  ResearchPaper,
  ResearchSection,
  StudyDocument,
} from '../types';

const app = initializeApp(firebaseConfig);
function createFirestoreInstance(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}
export const db = createFirestoreInstance();
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Explicitly persist Google auth session locally across Web reloads and Android/Capacitor WebView restarts
const persistenceReady: Promise<void> = setPersistence(auth, browserLocalPersistence).catch(
  () => {
    // Fallback gracefully if storage persistence is restricted in the current browser context
  }
);

export function isCapacitorNative(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as Window & {
    Capacitor?: { isNativePlatform?: () => boolean };
  };
  try {
    return Boolean(win.Capacitor?.isNativePlatform?.());
  } catch {
    return false;
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

// --- Blueprint-Synchronized Constants ---
const VALID_ID_RE = /^[a-zA-Z0-9_\-]+$/;
const VALID_CATEGORIES = new Set<DocumentCategory>([
  'أسئلة امتحانات',
  'سجلات الطلاب',
  'ملازم ومذكرات',
]);
const MAX_BATCH_OPS = 380;
const MAX_QUERY_LIMIT = 200;

function sanitizeId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  if (cleaned.length > 0 && VALID_ID_RE.test(cleaned)) return cleaned;
  return `${fallbackPrefix}_${Date.now()}`;
}

function clampString(value: unknown, maxLen: number, fallback = ''): string {
  const str = typeof value === 'string' ? value : fallback;
  return str.length > maxLen ? str.slice(0, maxLen) : str;
}

function nonEmptyString(value: unknown, maxLen: number, fallback: string): string {
  const trimmed = clampString(value, maxLen, '').trim();
  return trimmed.length > 0 ? trimmed : fallback.slice(0, maxLen);
}

function sanitizeCategory(value: unknown): DocumentCategory {
  if (typeof value === 'string' && VALID_CATEGORIES.has(value as DocumentCategory)) {
    return value as DocumentCategory;
  }
  return 'ملازم ومذكرات';
}

function safeInt(value: unknown, min: number, max: number, fallback = 0): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : fallback;
  return Math.min(max, Math.max(min, n));
}

export function toAccountProfile(user: User): GoogleAccountProfile {
  return {
    uid: user.uid,
    name: clampString(user.displayName, 120, '') || user.email?.split('@')[0] || 'مستخدم Google',
    email: clampString(user.email, 254, ''),
    picture: user.photoURL ? clampString(user.photoURL, 1024, '') : undefined,
  };
}

export function subscribeToFirebaseAuth(
  onChange: (user: User | null, profile: GoogleAccountProfile | null) => void
): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (user) {
      onChange(user, toAccountProfile(user));
    } else {
      onChange(null, null);
    }
  });
}

export async function resolveFirebaseRedirectResult(): Promise<GoogleAccountProfile | null> {
  await persistenceReady;
  const result = await getRedirectResult(auth);
  if (!result?.user) return null;
  if (!result.user.emailVerified) {
    throw new Error('يرجى التحقق من البريد الإلكتروني لحساب Google قبل المزامنة.');
  }
  return toAccountProfile(result.user);
}

/**
 * Signs in with Google via Firebase Authentication.
 * - Uses signInWithPopup on Web (including preview iframes).
 * - Persists session locally via browserLocalPersistence.
 * - Falls back to signInWithRedirect on Android/Capacitor WebView or when popups are blocked/unsupported.
 * Returns null if a redirect flow was initiated and will complete after returning to the app.
 */
export async function signInWithFirebaseGoogle(): Promise<GoogleAccountProfile | null> {
  await persistenceReady;

  if (isCapacitorNative()) {
    await signInWithRedirect(auth, googleProvider);
    return null;
  }

  try {
    const result = await signInWithPopup(auth, googleProvider);
    const user = result.user;
    if (!user.emailVerified) {
      throw new Error('يرجى التحقق من البريد الإلكتروني لحساب Google قبل المزامنة.');
    }
    return toAccountProfile(user);
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code ?? '')
        : '';
    if (code === 'auth/operation-not-supported-in-this-environment') {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw err;
  }
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

export function formatFirebaseErrorAr(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
  const combined = `${code} ${raw}`;

  if (combined.includes('Quota exceeded')) {
    if (combined.includes('Free daily')) {
      const upgradeUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`;
      return `تم تجاوز الحصة اليومية المجانية لقاعدة بيانات Firebase. تتجدد الحصة غداً (منتصف الليل بتوقيت المحيط الهادئ). يمكنك مراجعة خطتك عبر: ${upgradeUrl}`;
    }
    return 'تم تجاوز حصة Firebase اليومية. تتجدد الحصة غداً عند منتصف الليل بتوقيت المحيط الهادئ.';
  }
  if (combined.includes('auth/popup-closed-by-user') || combined.includes('auth/cancelled-popup-request')) {
    return 'تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.';
  }
  if (combined.includes('auth/popup-blocked')) {
    return 'حظر المتصفح نافذة تسجيل الدخول المنبثقة. اسمح بالنوافذ المنبثقة وحاول مجدداً.';
  }
  if (combined.includes('auth/network-request-failed')) {
    return 'تعذّر الاتصال بخدمات Google/Firebase. تحقّق من اتصالك بالإنترنت.';
  }
  if (combined.includes('auth/unauthorized-domain')) {
    return 'هذا النطاق غير مصرّح له في إعدادات Firebase Authentication — أضفه في لوحة Firebase.';
  }
  if (combined.includes('auth/operation-not-allowed')) {
    return 'تسجيل الدخول بحساب Google غير مفعّل في مشروع Firebase.';
  }
  if (combined.includes('auth/operation-not-supported-in-this-environment') || combined.includes('auth/web-storage-unsupported')) {
    return 'هذه البيئة لا تدعم نافذة تسجيل الدخول المنبثقة — تأكد من تفعيل التخزين المحلي أو افتح التطبيق في متصفح حديث.';
  }
  if (combined.includes('auth/account-exists-with-different-credential')) {
    return 'هذا البريد الإلكتروني مرتبط بطريقة تسجيل دخول أخرى.';
  }
  if (combined.includes('auth/user-disabled')) {
    return 'تم تعطيل هذا الحساب من قِبَل إدارة Google/Firebase.';
  }
  if (combined.includes('auth/too-many-requests')) {
    return 'محاولات متكررة جداً — انتظر قليلاً ثم أعد المحاولة.';
  }
  if (combined.includes('auth/invalid-api-key') || combined.includes('auth/internal-error')) {
    return 'تعذّر التحقق من إعدادات Firebase — تأكد من الاتصال وحاول مجدداً.';
  }
  if (combined.includes('access-denied') || combined.includes('access_denied')) {
    return 'تم رفض منح الصلاحية لحساب Google.';
  }
  if (combined.includes('Missing or insufficient permissions') || combined.includes('permission-denied')) {
    return 'تم رفض العملية لعدم كفاية الصلاحيات أو عدم التحقق من الحساب.';
  }
  return raw || 'حدث خطأ أثناء الاتصال بخدمة Firebase.';
}

export interface CloudSummary {
  exists: boolean;
  documentsCount: number;
  researchesCount: number;
  lastSyncedAt: number | null;
}

export async function getCloudSummary(uid: string): Promise<CloudSummary> {
  const profilePath = `users/${uid}`;
  const docsPath = `users/${uid}/documents`;
  const resPath = `users/${uid}/researches`;

  let lastSyncedAt: number | null = null;
  let profileExists = false;

  try {
    const snap = await getDoc(doc(db, 'users', uid));
    profileExists = snap.exists();
    const data = snap.data();
    if (data?.lastSyncedAt instanceof Timestamp) {
      lastSyncedAt = data.lastSyncedAt.toMillis();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, profilePath);
  }

  let documentsCount = 0;
  let researchesCount = 0;

  try {
    const docsCountSnap = await getCountFromServer(
      query(collection(db, 'users', uid, 'documents'), where('ownerId', '==', uid), limit(MAX_QUERY_LIMIT))
    );
    documentsCount = docsCountSnap.data().count;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, docsPath);
  }

  try {
    const resCountSnap = await getCountFromServer(
      query(collection(db, 'users', uid, 'researches'), where('ownerId', '==', uid), limit(MAX_QUERY_LIMIT))
    );
    researchesCount = resCountSnap.data().count;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, resPath);
  }

  return {
    exists: profileExists || documentsCount > 0 || researchesCount > 0,
    documentsCount,
    researchesCount,
    lastSyncedAt,
  };
}

type BatchAction =
  | { kind: 'set'; ref: DocumentReference; data: Record<string, unknown> }
  | { kind: 'update'; ref: DocumentReference; data: Record<string, unknown> }
  | { kind: 'delete'; ref: DocumentReference };

async function commitActionsInChunks(actions: BatchAction[], pathLabel: string): Promise<void> {
  for (let i = 0; i < actions.length; i += MAX_BATCH_OPS) {
    const chunk = actions.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(db);
    for (const action of chunk) {
      if (action.kind === 'set') {
        batch.set(action.ref, action.data);
      } else if (action.kind === 'update') {
        batch.update(action.ref, action.data);
      } else {
        batch.delete(action.ref);
      }
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, pathLabel);
    }
  }
}

export async function syncAllToFirestore(
  user: GoogleAccountProfile,
  documents: StudyDocument[],
  researches: ResearchPaper[]
): Promise<{ syncedAt: number }> {
  const uid = user.uid;
  if (!uid) {
    throw new Error('يجب تسجيل الدخول بحساب Google أولاً.');
  }

  const profileRef = doc(db, 'users', uid);
  let profileExists = false;
  try {
    const profileSnap = await getDoc(profileRef);
    profileExists = profileSnap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }

  const existingDocIds = new Set<string>();
  const existingResIds = new Set<string>();

  try {
    const docsSnap = await getDocs(
      query(collection(db, 'users', uid, 'documents'), where('ownerId', '==', uid), limit(MAX_QUERY_LIMIT))
    );
    docsSnap.forEach((d) => existingDocIds.add(d.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/documents`);
  }

  try {
    const resSnap = await getDocs(
      query(collection(db, 'users', uid, 'researches'), where('ownerId', '==', uid), limit(MAX_QUERY_LIMIT))
    );
    resSnap.forEach((d) => existingResIds.add(d.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/researches`);
  }

  const existingSectionsByRes = new Map<string, Set<string>>();
  for (const resId of existingResIds) {
    const secSet = new Set<string>();
    try {
      const secSnap = await getDocs(
        query(
          collection(db, 'users', uid, 'researches', resId, 'sections'),
          where('ownerId', '==', uid),
          limit(MAX_QUERY_LIMIT)
        )
      );
      secSnap.forEach((s) => secSet.add(s.id));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, `users/${uid}/researches/${resId}/sections`);
    }
    existingSectionsByRes.set(resId, secSet);
  }

  const profileMutable: Record<string, unknown> = {
    displayName: nonEmptyString(user.name, 120, 'مستخدم Google'),
    lastSyncedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (user.email) profileMutable.email = clampString(user.email, 254);
  if (user.picture) profileMutable.photoURL = clampString(user.picture, 1024);

  // Batch 1: User profile + StudyDocuments + ResearchPapers (so parent docs exist before section writes)
  const parentActions: BatchAction[] = [
    profileExists
      ? { kind: 'update', ref: profileRef, data: profileMutable }
      : {
          kind: 'set',
          ref: profileRef,
          data: {
            ownerId: uid,
            ...profileMutable,
            createdAt: serverTimestamp(),
          },
        },
  ];

  const localDocIds = new Set<string>();
  for (const item of documents.slice(0, MAX_QUERY_LIMIT)) {
    const docId = sanitizeId(item.id, 'doc');
    localDocIds.add(docId);
    const ref = doc(db, 'users', uid, 'documents', docId);
    const mutable = {
      title: nonEmptyString(item.title, 300, 'مستند بدون عنوان'),
      category: sanitizeCategory(item.category),
      typeLabel: nonEmptyString(item.typeLabel, 40, 'A4'),
      content: clampString(item.content, 150000, ''),
      clientUpdatedAt: safeInt(item.updatedAt, 0, Number.MAX_SAFE_INTEGER, Date.now()),
      updatedAt: serverTimestamp(),
    };

    if (existingDocIds.has(docId)) {
      parentActions.push({ kind: 'update', ref, data: mutable });
    } else {
      parentActions.push({
        kind: 'set',
        ref,
        data: {
          ownerId: uid,
          ...mutable,
          createdAt: serverTimestamp(),
        },
      });
    }
  }

  const localResIds = new Set<string>();
  const sectionActions: BatchAction[] = [];

  for (const paper of researches.slice(0, MAX_QUERY_LIMIT)) {
    const resId = sanitizeId(paper.id, 'res');
    localResIds.add(resId);
    const sections = paper.sections.slice(0, MAX_QUERY_LIMIT);
    const ref = doc(db, 'users', uid, 'researches', resId);
    const mutable = {
      university: clampString(paper.university, 300, ''),
      college: clampString(paper.college, 300, ''),
      title: nonEmptyString(paper.title, 400, 'بحث جامعي بدون عنوان'),
      author: clampString(paper.author, 200, ''),
      supervisor: clampString(paper.supervisor, 200, ''),
      year: clampString(paper.year, 80, ''),
      includeCover: Boolean(paper.includeCover),
      includeToc: Boolean(paper.includeToc),
      includeBorder: Boolean(paper.includeBorder),
      sectionCount: safeInt(sections.length, 0, 200, 0),
      clientUpdatedAt: safeInt(paper.updatedAt, 0, Number.MAX_SAFE_INTEGER, Date.now()),
      updatedAt: serverTimestamp(),
    };

    if (existingResIds.has(resId)) {
      parentActions.push({ kind: 'update', ref, data: mutable });
    } else {
      parentActions.push({
        kind: 'set',
        ref,
        data: {
          ownerId: uid,
          ...mutable,
          createdAt: serverTimestamp(),
        },
      });
    }

    const existingSecs = existingSectionsByRes.get(resId) ?? new Set<string>();
    const localSecIds = new Set<string>();

    sections.forEach((sec, index) => {
      const secId = sanitizeId(sec.id, `sec_${index}`);
      localSecIds.add(secId);
      const secRef = doc(db, 'users', uid, 'researches', resId, 'sections', secId);
      const secMutable = {
        title: clampString(sec.title, 300, ''),
        content: clampString(sec.content, 150000, ''),
        order: safeInt(index, 0, 199, index),
        updatedAt: serverTimestamp(),
      };

      if (existingSecs.has(secId)) {
        sectionActions.push({ kind: 'update', ref: secRef, data: secMutable });
      } else {
        sectionActions.push({
          kind: 'set',
          ref: secRef,
          data: {
            ownerId: uid,
            researchId: resId,
            ...secMutable,
            createdAt: serverTimestamp(),
          },
        });
      }
    });

    for (const remoteSecId of existingSecs) {
      if (!localSecIds.has(remoteSecId)) {
        sectionActions.push({
          kind: 'delete',
          ref: doc(db, 'users', uid, 'researches', resId, 'sections', remoteSecId),
        });
      }
    }
  }

  // Delete removed remote StudyDocuments
  for (const remoteDocId of existingDocIds) {
    if (!localDocIds.has(remoteDocId)) {
      parentActions.push({
        kind: 'delete',
        ref: doc(db, 'users', uid, 'documents', remoteDocId),
      });
    }
  }

  // Delete sections of removed remote ResearchPapers before deleting the parents
  const deleteRemovedResActions: BatchAction[] = [];
  for (const remoteResId of existingResIds) {
    if (!localResIds.has(remoteResId)) {
      const remoteSecs = existingSectionsByRes.get(remoteResId) ?? new Set<string>();
      for (const remoteSecId of remoteSecs) {
        sectionActions.push({
          kind: 'delete',
          ref: doc(db, 'users', uid, 'researches', remoteResId, 'sections', remoteSecId),
        });
      }
      deleteRemovedResActions.push({
        kind: 'delete',
        ref: doc(db, 'users', uid, 'researches', remoteResId),
      });
    }
  }

  await commitActionsInChunks(parentActions, `users/${uid}`);
  if (sectionActions.length > 0) {
    await commitActionsInChunks(sectionActions, `users/${uid}/researches/*/sections`);
  }
  if (deleteRemovedResActions.length > 0) {
    await commitActionsInChunks(deleteRemovedResActions, `users/${uid}/researches`);
  }

  return { syncedAt: Date.now() };
}

export async function fetchCloudSnapshot(uid: string): Promise<BackupPayload> {
  const documents: StudyDocument[] = [];
  const researches: ResearchPaper[] = [];

  try {
    const docsSnap = await getDocs(
      query(collection(db, 'users', uid, 'documents'), where('ownerId', '==', uid), limit(MAX_QUERY_LIMIT))
    );
    docsSnap.forEach((snap) => {
      const d = snap.data();
      documents.push({
        id: snap.id,
        title: typeof d.title === 'string' ? d.title : 'مستند بدون عنوان',
        category: sanitizeCategory(d.category),
        typeLabel: typeof d.typeLabel === 'string' ? d.typeLabel : 'A4',
        content: typeof d.content === 'string' ? d.content : '',
        updatedAt:
          typeof d.clientUpdatedAt === 'number'
            ? d.clientUpdatedAt
            : d.updatedAt instanceof Timestamp
              ? d.updatedAt.toMillis()
              : Date.now(),
        syncStatus: 'synced',
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/documents`);
  }

  let resDocs: Array<{ id: string; data: Record<string, unknown> }> = [];
  try {
    const resSnap = await getDocs(
      query(collection(db, 'users', uid, 'researches'), where('ownerId', '==', uid), limit(MAX_QUERY_LIMIT))
    );
    resDocs = resSnap.docs.map((snap) => ({ id: snap.id, data: snap.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/researches`);
  }

  for (const resItem of resDocs) {
    const r = resItem.data;
    const sectionsWithOrder: Array<{ order: number; sec: ResearchSection }> = [];
    try {
      const secSnap = await getDocs(
        query(
          collection(db, 'users', uid, 'researches', resItem.id, 'sections'),
          where('ownerId', '==', uid),
          limit(MAX_QUERY_LIMIT)
        )
      );
      secSnap.forEach((s) => {
        const sd = s.data();
        sectionsWithOrder.push({
          order: typeof sd.order === 'number' ? sd.order : 0,
          sec: {
            id: s.id,
            title: typeof sd.title === 'string' ? sd.title : '',
            content: typeof sd.content === 'string' ? sd.content : '',
          },
        });
      });
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.LIST,
        `users/${uid}/researches/${resItem.id}/sections`
      );
    }

    sectionsWithOrder.sort((a, b) => a.order - b.order);

    researches.push({
      id: resItem.id,
      university: typeof r.university === 'string' ? r.university : '',
      college: typeof r.college === 'string' ? r.college : '',
      title: typeof r.title === 'string' ? r.title : 'بحث جامعي بدون عنوان',
      author: typeof r.author === 'string' ? r.author : '',
      supervisor: typeof r.supervisor === 'string' ? r.supervisor : '',
      year: typeof r.year === 'string' ? r.year : '',
      includeCover: Boolean(r.includeCover),
      includeToc: Boolean(r.includeToc),
      includeBorder: Boolean(r.includeBorder),
      sections: sectionsWithOrder.map((x) => x.sec),
      updatedAt:
        typeof r.clientUpdatedAt === 'number'
          ? r.clientUpdatedAt
          : r.updatedAt instanceof Timestamp
            ? r.updatedAt.toMillis()
            : Date.now(),
      syncStatus: 'synced',
    });
  }

  documents.sort((a, b) => b.updatedAt - a.updatedAt);
  researches.sort((a, b) => b.updatedAt - a.updatedAt);

  return {
    app: 'kalimat',
    version: 1,
    exportedAt: Date.now(),
    documents,
    researches,
  };
}
