/**
 * Dedicated IndexedDB store for uploaded handout/booklet binary files (PDF & Word).
 * Uses its own database so existing offline document schemas remain untouched.
 */

export interface StoredHandoutBinary {
  docId: string;
  fileName: string;
  mimeType: string;
  ext: 'pdf' | 'docx' | 'doc';
  bytes: ArrayBuffer;
  savedAt: number;
}

const DB_NAME = 'kalimat_handout_files_v1';
const DB_VERSION = 1;
const STORE_NAME = 'files';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'docId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('تعذّر فتح تخزين الملفات المحلي.'));
  });
}

export function detectHandoutExt(file: File): 'pdf' | 'docx' | 'doc' | null {
  const name = file.name.toLowerCase();
  const type = (file.type || '').toLowerCase();
  if (name.endsWith('.pdf') || type === 'application/pdf') return 'pdf';
  if (
    name.endsWith('.docx') ||
    type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'docx';
  }
  if (name.endsWith('.doc') || type === 'application/msword') return 'doc';
  return null;
}

export async function saveHandoutBinary(docId: string, file: File, ext: 'pdf' | 'docx' | 'doc'): Promise<void> {
  const bytes = await file.arrayBuffer();
  const record: StoredHandoutBinary = {
    docId,
    fileName: file.name,
    mimeType:
      file.type ||
      (ext === 'pdf'
        ? 'application/pdf'
        : ext === 'docx'
          ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
          : 'application/msword'),
    ext,
    bytes,
    savedAt: Date.now(),
  };

  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('تعذّر حفظ ملف الملزمة.'));
  });
  db.close();
}

export async function getHandoutBinary(docId: string): Promise<StoredHandoutBinary | null> {
  try {
    const db = await openDb();
    const result = await new Promise<StoredHandoutBinary | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(docId);
      req.onsuccess = () => resolve((req.result as StoredHandoutBinary | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function deleteHandoutBinary(docId: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(docId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore cleanup errors
  }
}
