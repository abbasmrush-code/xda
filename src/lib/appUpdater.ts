import { APP_CONFIG, currentVersion, currentVersionCode } from './appConfig';

export interface AppVersionInfo {
  version: string;
  versionCode: number;
  notes: string[];
  apkUrl?: string;
}

export interface AppUpdateCheckResult {
  hasUpdate: boolean;
  current: AppVersionInfo;
  latest: AppVersionInfo | null;
  swWaiting: boolean;
  error?: 'offline' | 'invalid';
}

export const CURRENT_APP_VERSION: AppVersionInfo = {
  version: currentVersion,
  versionCode: currentVersionCode,
  notes: [],
};

function sanitizeHttpUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function parseNotes(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw
      .map((item) => (typeof item === 'string' ? item.trim() : ''))
      .filter(Boolean);
  }
  if (typeof raw === 'string') {
    return raw
      .split(/\r?\n|;|•/g)
      .map((line) => line.replace(/^[-*–—]\s*/, '').trim())
      .filter(Boolean);
  }
  return [];
}

/**
 * Compares two dot-separated version strings (e.g. "1.2.0" vs "1.0.9").
 * Returns > 0 if `a` is newer than `b`, < 0 if older, 0 if equal.
 */
export function compareVersions(a: string, b: string): number {
  const partsA = a
    .replace(/^v/i, '')
    .trim()
    .split('.')
    .map((p) => Number.parseInt(p, 10));
  const partsB = b
    .replace(/^v/i, '')
    .trim()
    .split('.')
    .map((p) => Number.parseInt(p, 10));

  const maxLen = Math.max(partsA.length, partsB.length);
  for (let i = 0; i < maxLen; i++) {
    const numA = Number.isFinite(partsA[i]) ? partsA[i] : 0;
    const numB = Number.isFinite(partsB[i]) ? partsB[i] : 0;
    if (numA !== numB) return numA - numB;
  }
  return 0;
}

function isRemoteVersionNewer(remote: AppVersionInfo, current: AppVersionInfo): boolean {
  if (remote.version && current.version) {
    const cmp = compareVersions(remote.version, current.version);
    if (cmp !== 0) return cmp > 0;
  }
  if (Number.isFinite(remote.versionCode) && Number.isFinite(current.versionCode)) {
    if (remote.versionCode !== current.versionCode) {
      return remote.versionCode > current.versionCode;
    }
  }
  return false;
}

async function hasWaitingServiceWorker(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return false;
  }
  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    for (const reg of registrations) {
      try {
        await reg.update();
      } catch {
        // Ignore update errors when offline or running inside a restricted preview iframe
      }
      if (reg.waiting) {
        return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

export async function checkForAppUpdate(): Promise<AppUpdateCheckResult> {
  const swWaiting = await hasWaitingServiceWorker();

  try {
    const url = `${APP_CONFIG.versionFileUrl}?t=${Date.now()}`;
    const response = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache',
        Pragma: 'no-cache',
      },
    });

    if (!response.ok) {
      return {
        hasUpdate: swWaiting,
        current: CURRENT_APP_VERSION,
        latest: null,
        swWaiting,
        error: swWaiting ? undefined : 'offline',
      };
    }

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('json')) {
      return {
        hasUpdate: swWaiting,
        current: CURRENT_APP_VERSION,
        latest: null,
        swWaiting,
        error: swWaiting ? undefined : 'invalid',
      };
    }

    const data = (await response.json()) as Record<string, unknown>;
    const rawVersion =
      typeof data.version === 'string' && data.version.trim()
        ? data.version.trim()
        : typeof data.versionName === 'string' && data.versionName.trim()
          ? data.versionName.trim()
          : currentVersion;

    const latest: AppVersionInfo = {
      version: rawVersion,
      versionCode: Number(data.versionCode) || currentVersionCode,
      notes: parseNotes(data.notes),
      apkUrl: sanitizeHttpUrl(data.apkUrl),
    };

    const versionNewer = isRemoteVersionNewer(latest, CURRENT_APP_VERSION);
    return {
      hasUpdate: versionNewer || swWaiting,
      current: CURRENT_APP_VERSION,
      latest,
      swWaiting,
    };
  } catch {
    return {
      hasUpdate: swWaiting,
      current: CURRENT_APP_VERSION,
      latest: null,
      swWaiting,
      error: swWaiting ? undefined : 'offline',
    };
  }
}

export function triggerApkDownload(apkUrl: string): void {
  const safeUrl = sanitizeHttpUrl(apkUrl);
  if (!safeUrl || typeof document === 'undefined') return;
  const anchor = document.createElement('a');
  anchor.href = safeUrl;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

/**
 * Clears Cache Storage and updates Service Workers without touching
 * localStorage or IndexedDB so all user data remains completely intact.
 */
export async function applyAppUpdateAndReload(): Promise<void> {
  if (typeof window === 'undefined') return;

  try {
    if ('caches' in window && window.caches) {
      const cacheKeys = await window.caches.keys();
      await Promise.all(cacheKeys.map((key) => window.caches.delete(key)));
    }
  } catch {
    // Continue reload even if cache clearing is blocked
  }

  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        registrations.map(async (reg) => {
          try {
            await reg.update();
          } catch {
            // Ignore SW update failure
          }
          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
        })
      );
      if (registrations.some((r) => Boolean(r.waiting))) {
        await new Promise((resolve) => window.setTimeout(resolve, 250));
      }
    }
  } catch {
    // Continue reload even if SW API is unavailable
  }

  const nextUrl = new URL(window.location.href);
  nextUrl.searchParams.set('_updated', String(Date.now()));
  window.location.replace(nextUrl.toString());
}

export function clearUpdateQueryParam(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('_updated')) {
      url.searchParams.delete('_updated');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }
  } catch {
    // Ignore history API restrictions
  }
}
