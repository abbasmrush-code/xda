import type { GoogleAccountProfile } from '../types';

export type SyncEntityType = 'document' | 'research';
export type SyncActionType = 'upsert' | 'delete';

export interface OfflineQueueItem {
  id: string;
  entityType: SyncEntityType;
  entityId: string;
  action: SyncActionType;
  timestamp: number;
  status: 'pending' | 'syncing' | 'failed';
  error?: string;
}

const QUEUE_STORAGE_KEY = 'kalimat_offline_sync_queue_v1';
const CACHED_AUTH_KEY = 'kalimat_cached_auth_profile_v1';

export function loadOfflineSyncQueue(): OfflineQueueItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is OfflineQueueItem =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as OfflineQueueItem).id === 'string' &&
        typeof (item as OfflineQueueItem).entityId === 'string' &&
        ((item as OfflineQueueItem).entityType === 'document' ||
          (item as OfflineQueueItem).entityType === 'research') &&
        ((item as OfflineQueueItem).action === 'upsert' ||
          (item as OfflineQueueItem).action === 'delete')
    );
  } catch {
    return [];
  }
}

function persistQueue(items: OfflineQueueItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota / privacy mode failures
  }
}

/**
 * Adds or updates an offline change in the local sync queue.
 * Deduplicates by entityType + entityId so only the latest mutation is kept.
 */
export function enqueueOfflineOperation(
  entityType: SyncEntityType,
  entityId: string,
  action: SyncActionType
): OfflineQueueItem[] {
  const key = `${entityType}:${entityId}`;
  const current = loadOfflineSyncQueue().filter((item) => item.id !== key);
  const next: OfflineQueueItem[] = [
    ...current,
    {
      id: key,
      entityType,
      entityId,
      action,
      timestamp: Date.now(),
      status: 'pending',
    },
  ];
  persistQueue(next);
  return next;
}

export function clearOfflineSyncQueue(): OfflineQueueItem[] {
  persistQueue([]);
  return [];
}

export function markQueueSyncing(): OfflineQueueItem[] {
  const next = loadOfflineSyncQueue().map((item) => ({
    ...item,
    status: 'syncing' as const,
    error: undefined,
  }));
  persistQueue(next);
  return next;
}

export function markQueueFailed(errorMessage: string): OfflineQueueItem[] {
  const next = loadOfflineSyncQueue().map((item) => ({
    ...item,
    status: 'failed' as const,
    error: errorMessage,
  }));
  persistQueue(next);
  return next;
}

/**
 * Persists the last verified Google account profile locally so users who signed in
 * earlier can continue accessing local data offline without re-authenticating.
 */
export function loadCachedAuthProfile(): GoogleAccountProfile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CACHED_AUTH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GoogleAccountProfile>;
    if (!parsed || typeof parsed.uid !== 'string' || !parsed.uid.trim()) return null;
    return {
      uid: parsed.uid,
      name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name : 'مستخدم Google',
      email: typeof parsed.email === 'string' ? parsed.email : '',
      picture: typeof parsed.picture === 'string' ? parsed.picture : undefined,
    };
  } catch {
    return null;
  }
}

export function saveCachedAuthProfile(profile: GoogleAccountProfile | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!profile) {
      window.localStorage.removeItem(CACHED_AUTH_KEY);
    } else {
      window.localStorage.setItem(CACHED_AUTH_KEY, JSON.stringify(profile));
    }
  } catch {
    // Ignore storage failures
  }
}
