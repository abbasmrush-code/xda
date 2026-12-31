/**
 * Device-local app permission preferences (prompted once on first entry and persisted permanently).
 * Controls access to: Accounts (Firebase/Google), Camera (Scanner), Contacts (Share picker), NFC (Quick share).
 */

export type AppPermissionKey = 'accounts' | 'camera' | 'contacts' | 'location' | 'nfc';
export type PermissionDecision = 'granted' | 'denied';

export interface AppPermissionsState {
  hasPrompted: boolean;
  decisions: Record<AppPermissionKey, PermissionDecision>;
  updatedAt: number;
}

export interface PermissionMeta {
  key: AppPermissionKey;
  title: string;
  description: string;
  deniedHint: string;
}

export const PERMISSION_LIST: PermissionMeta[] = [
  {
    key: 'accounts',
    title: 'الوصول إلى الحسابات',
    description: 'لتسجيل الدخول بحساب Google والمزامنة السحابية والنسخ الاحتياطي عبر Firebase.',
    deniedHint: 'تم رفض إذن الوصول إلى الحسابات — لن تتمكن من تسجيل الدخول أو المزامنة السحابية.',
  },
  {
    key: 'camera',
    title: 'الكاميرا',
    description: 'لتشغيل الماسح الضوئي (السكنر) والتقاط المستندات مباشرة بالكاميرا.',
    deniedHint: 'تم رفض إذن الكاميرا — لا يمكن فتح الكاميرا المباشرة في السكنر.',
  },
  {
    key: 'contacts',
    title: 'جهات الاتصال',
    description: 'لاختيار مستلم مباشرة من جهات اتصالك عند مشاركة الملفات.',
    deniedHint: 'تم رفض إذن جهات الاتصال — لا يمكن اختيار المستلم من جهات الاتصال.',
  },
  {
    key: 'location',
    title: 'الموقع الجغرافي',
    description: 'للوصول إلى الموقع الجغرافي للجهاز عند الحاجة وإرفاقه مع المستندات أو المشاركة.',
    deniedHint: 'تم رفض إذن الموقع الجغرافي — لا يمكن الوصول إلى موقعك داخل التطبيق.',
  },
  {
    key: 'nfc',
    title: 'تقنية NFC',
    description: 'لمشاركة روابط أو ملخصات المستندات بسرعة عبر اللمس (NFC).',
    deniedHint: 'تم رفض إذن NFC — لا يمكن استخدام ميزة المشاركة عبر NFC.',
  },
];

const STORAGE_KEY = 'kalimat_app_permissions_v1';

export const DEFAULT_PERMISSIONS_STATE: AppPermissionsState = {
  hasPrompted: false,
  decisions: {
    accounts: 'granted',
    camera: 'granted',
    contacts: 'granted',
    location: 'granted',
    nfc: 'granted',
  },
  updatedAt: 0,
};

export function loadPermissionsState(): AppPermissionsState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PERMISSIONS_STATE;
    const parsed = JSON.parse(raw) as Partial<AppPermissionsState>;
    const decisions = parsed.decisions;
    return {
      hasPrompted: Boolean(parsed.hasPrompted),
      decisions: {
        accounts: decisions?.accounts === 'denied' ? 'denied' : 'granted',
        camera: decisions?.camera === 'denied' ? 'denied' : 'granted',
        contacts: decisions?.contacts === 'denied' ? 'denied' : 'granted',
        location: decisions?.location === 'denied' ? 'denied' : 'granted',
        nfc: decisions?.nfc === 'denied' ? 'denied' : 'granted',
      },
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return DEFAULT_PERMISSIONS_STATE;
  }
}

export function savePermissionsState(state: AppPermissionsState): AppPermissionsState {
  const next: AppPermissionsState = {
    ...state,
    hasPrompted: true,
    updatedAt: Date.now(),
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function isPermissionGranted(
  state: AppPermissionsState,
  key: AppPermissionKey
): boolean {
  return state.hasPrompted ? state.decisions[key] === 'granted' : false;
}

export function isContactPickerSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & {
    contacts?: { select?: (props: string[], opts?: { multiple?: boolean }) => Promise<unknown[]> };
  };
  return typeof nav.contacts?.select === 'function';
}

export interface PickedContact {
  name: string;
  tel?: string;
  email?: string;
}

export async function pickSingleContact(): Promise<PickedContact | null> {
  if (!isContactPickerSupported()) return null;
  const nav = navigator as Navigator & {
    contacts: {
      select: (
        props: string[],
        opts?: { multiple?: boolean }
      ) => Promise<Array<{ name?: string[]; tel?: string[]; email?: string[] }>>;
    };
  };
  const results = await nav.contacts.select(['name', 'tel', 'email'], { multiple: false });
  const first = results?.[0];
  if (!first) return null;
  return {
    name: first.name?.[0] ?? '',
    tel: first.tel?.[0],
    email: first.email?.[0],
  };
}

export function isWebNfcSupported(): boolean {
  return typeof window !== 'undefined' && 'NDEFReader' in window;
}

export async function writeNfcShareTag(title: string, text: string): Promise<void> {
  const win = window as Window & {
    NDEFReader?: new () => {
      write: (message: {
        records: Array<{ recordType: string; data?: string; mediaType?: string }>;
      }) => Promise<void>;
    };
  };
  if (!win.NDEFReader) {
    throw new Error('UNSUPPORTED');
  }
  const ndef = new win.NDEFReader();
  const payload = text ? `${title}\n\n${text.slice(0, 600)}` : title;
  await ndef.write({
    records: [{ recordType: 'text', data: payload }],
  });
}

/**
 * Opens the device rear camera by default across all app camera features.
 * Tries exact 'environment' constraints first, then falls back cleanly on devices without a rear lens.
 */
export async function openRearCameraStream(): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('UNSUPPORTED');
  }

  try {
    return await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { exact: 'environment' },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
      },
      audio: false,
    });
  } catch {
    // Fallback 1: rear camera without resolution constraints
  }

  try {
    return await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { exact: 'environment' } },
      audio: false,
    });
  } catch {
    // Fallback 2: enumerate devices and pick rear camera by label if available
  }

  try {
    const devices = await navigator.mediaDevices.enumerateDevices?.();
    const rear = devices?.find(
      (d) =>
        d.kind === 'videoinput' &&
        /back|rear|environment|خلف/i.test(d.label || '')
    );
    if (rear?.deviceId) {
      return await navigator.mediaDevices.getUserMedia({
        video: {
          deviceId: { exact: rear.deviceId },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
    }
  } catch {
    // Continue to ideal fallback
  }

  return navigator.mediaDevices.getUserMedia({
    video: {
      facingMode: { ideal: 'environment' },
      width: { ideal: 1920 },
      height: { ideal: 1080 },
    },
    audio: false,
  });
}

export interface DeviceLocation {
  latitude: number;
  longitude: number;
  accuracy: number;
}

export function isGeolocationSupported(): boolean {
  return typeof navigator !== 'undefined' && 'geolocation' in navigator;
}

export function requestCurrentLocation(timeoutMs = 12000): Promise<DeviceLocation> {
  return new Promise((resolve, reject) => {
    if (!isGeolocationSupported()) {
      reject(new Error('UNSUPPORTED'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        });
      },
      (err) => reject(err),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 60000 }
    );
  });
}

export function isPermissionDeniedError(err: unknown): boolean {
  if (!err) return false;
  const name =
    typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name ?? '') : '';
  const message =
    err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  return (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    name === 'SecurityError' ||
    /permission.?denied|not.?allowed|denied by user/i.test(message)
  );
}

export async function queryCameraPermissionState(): Promise<'granted' | 'denied' | 'prompt' | 'unknown'> {
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
    return 'unknown';
  }
  try {
    const status = await navigator.permissions.query({ name: 'camera' as PermissionName });
    if (status.state === 'granted' || status.state === 'denied' || status.state === 'prompt') {
      return status.state;
    }
    return 'unknown';
  } catch {
    return 'unknown';
  }
}


