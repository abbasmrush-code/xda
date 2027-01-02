import {
  Cloud,
  CloudDownload,
  CloudUpload,
  Download,
  LogOut,
  Moon,
  ShieldCheck,
  Smartphone,
  Sun,
  Upload,
} from 'lucide-react';
import type { AppSettings, GoogleAccountProfile, ThemeMode } from '../types';
import {
  PERMISSION_LIST,
  type AppPermissionKey,
  type AppPermissionsState,
  type PermissionDecision,
} from '../lib/permissions';
import { usePWAInstall } from '../lib/usePWAInstall';
import { GoogleSignInButton } from './GoogleSignInButton';

interface SettingsViewProps {
  settings: AppSettings;
  googleUser: GoogleAccountProfile | null;
  authReady: boolean;
  isOnline: boolean;
  documentsCount: number;
  researchesCount: number;
  pendingCount: number;
  queueCount: number;
  autoSyncEnabled: boolean;
  isSigningIn: boolean;
  isSyncing: boolean;
  authError?: string | null;
  onClearAuthError?: () => void;
  onGoogleSignIn: () => void;
  onGoogleSignOut: () => void;
  onSyncNow: () => void;
  onRestoreFromCloud: () => void;
  onToggleAutoSync: (enabled: boolean) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  onSetTheme: (theme: ThemeMode) => void;
  permissionsState: AppPermissionsState;
  onUpdatePermission: (key: AppPermissionKey, decision: PermissionDecision) => void;
  onOpenPermissionsModal: () => void;
}

export function SettingsView({
  settings,
  googleUser,
  authReady,
  isOnline,
  documentsCount,
  researchesCount,
  pendingCount,
  queueCount,
  autoSyncEnabled,
  isSigningIn,
  isSyncing,
  authError,
  onClearAuthError,
  onGoogleSignIn,
  onGoogleSignOut,
  onSyncNow,
  onRestoreFromCloud,
  onToggleAutoSync,
  onExportBackup,
  onImportBackup,
  onSetTheme,
  permissionsState,
  onUpdatePermission,
  onOpenPermissionsModal,
}: SettingsViewProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const accountsGranted =
    permissionsState.hasPrompted && permissionsState.decisions.accounts === 'granted';
  const lastSyncLabel = settings.lastSyncedAt
    ? new Date(settings.lastSyncedAt).toLocaleString('ar-EG', {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : 'لم تتم المزامنة السحابية بعد';

  return (
    <div className="klt-fade-up space-y-4">
      <section className="klt-card space-y-4 rounded-[26px] p-5">
        <div className="flex items-start gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[16px] bg-[var(--status-blue-bg)] text-[var(--status-blue)]">
            <Cloud className="h-5 w-5" strokeWidth={1.9} />
          </div>
          <div>
            <h2 className="text-[17px] font-black leading-snug">المزامنة السحابية عبر Firebase</h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--on-surface-variant)]">
              سجّل الدخول بحساب Google لحفظ ملفاتك وبحوثك ومزامنتها واستعادتها بأمان عبر قاعدة بيانات Firebase الخاصة بحسابك فقط.
            </p>
          </div>
        </div>

        {!authReady ? (
          <div className="rounded-[20px] bg-[var(--surface-low)] p-4 text-xs text-[var(--on-surface-variant)]">
            جاري التحقق من حالة حساب Google...
          </div>
        ) : googleUser ? (
          <div className="space-y-3 rounded-[20px] bg-[var(--surface-low)] p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                {googleUser.picture ? (
                  <img
                    src={googleUser.picture}
                    alt={googleUser.name}
                    referrerPolicy="no-referrer"
                    className="h-11 w-11 shrink-0 rounded-full object-cover"
                  />
                ) : (
                  <span className="klt-grad-primary flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-black text-white">
                    {googleUser.name.slice(0, 1)}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="truncate text-sm font-black text-[var(--on-surface)]">
                    {googleUser.name}
                  </p>
                  <p className="truncate text-xs text-[var(--on-surface-variant)]" dir="ltr">
                    {googleUser.email}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onGoogleSignOut}
                className="klt-btn-secondary inline-flex min-h-[38px] shrink-0 items-center gap-1.5 px-3.5 text-xs font-bold whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" strokeWidth={1.9} />
                <span>خروج</span>
              </button>
            </div>

            <div className="flex flex-col gap-2 pt-1 sm:flex-row">
              <button
                type="button"
                onClick={onSyncNow}
                disabled={isSyncing}
                className="klt-btn-primary inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 px-4 text-xs font-black whitespace-nowrap disabled:opacity-60"
              >
                <CloudUpload className="h-4 w-4" strokeWidth={1.9} />
                <span>{isSyncing ? 'جاري المزامنة...' : 'مزامنة الآن (رفع)'}</span>
              </button>
              <button
                type="button"
                onClick={onRestoreFromCloud}
                disabled={isSyncing}
                className="klt-btn-secondary inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 px-4 text-xs font-bold whitespace-nowrap disabled:opacity-60"
              >
                <CloudDownload className="h-4 w-4" strokeWidth={1.9} />
                <span>استعادة من Firebase</span>
              </button>
            </div>
          </div>
        ) : !accountsGranted ? (
          <div className="space-y-3 rounded-[20px] bg-[var(--status-red-bg)] p-4">
            <p className="text-xs font-bold leading-relaxed text-[var(--status-red)]">
              تم رفض إذن الوصول إلى الحسابات — لن تتمكن من تسجيل الدخول بحساب Google أو المزامنة السحابية حتى تقوم بالموافقة على الإذن.
            </p>
            <button
              type="button"
              onClick={onOpenPermissionsModal}
              className="klt-btn-primary inline-flex min-h-[40px] items-center gap-1.5 px-4 text-xs font-bold"
            >
              <ShieldCheck className="h-4 w-4" strokeWidth={1.9} />
              <span>تفعيل إذن الحسابات</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3 rounded-[20px] bg-[var(--surface-low)] p-4">
            <GoogleSignInButton
              onClick={onGoogleSignIn}
              disabled={isSigningIn}
              label={isSigningIn ? 'جاري تسجيل الدخول...' : 'تسجيل الدخول بحساب Google'}
            />
            <p className="text-xs leading-relaxed text-[var(--on-surface-variant)]">
              يعمل التطبيق بالكامل دون إنترنت مع حفظ تلقائي محلي. سجّل الدخول بحساب Google لحفظ ومزامنة ملفاتك واستعادتها على أي جهاز آخر، وتُحفظ جلسة الدخول تلقائياً.
            </p>
          </div>
        )}

        {authError && (
          <div
            role="alert"
            className="flex items-start justify-between gap-2 rounded-[18px] bg-[var(--status-red-bg)] p-3.5 text-xs font-bold leading-relaxed text-[var(--status-red)]"
          >
            <span>{authError}</span>
            {onClearAuthError && (
              <button
                type="button"
                onClick={onClearAuthError}
                className="shrink-0 rounded-full px-2.5 py-0.5 text-[11px] underline hover:opacity-80"
              >
                إخفاء
              </button>
            )}
          </div>
        )}

        <div className="flex items-center justify-between gap-3 rounded-[20px] bg-[var(--surface-low)] px-4 py-3">
          <div className="min-w-0">
            <p className="text-xs font-black text-[var(--on-surface)]">
              المزامنة التلقائية عند عودة الإنترنت
            </p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--on-surface-variant)]">
              {autoSyncEnabled
                ? 'مفعّلة — تُرفع التغييرات المحفوظة محلياً تلقائياً عند الاتصال.'
                : 'موقوفة — تبقى التغييرات محلية حتى تضغط مزامنة الآن.'}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={autoSyncEnabled}
            aria-label="تفعيل أو إيقاف المزامنة التلقائية"
            onClick={() => onToggleAutoSync(!autoSyncEnabled)}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
              autoSyncEnabled ? 'klt-grad-primary' : 'bg-[var(--outline-variant)]'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                autoSyncEnabled ? '-translate-x-6' : '-translate-x-1'
              }`}
            />
          </button>
        </div>

        <p className="text-xs leading-relaxed text-[var(--on-surface-variant)]">
          {googleUser
            ? isOnline
              ? 'حالة الجلسة: محفوظة ونشطة · '
              : 'حالة الجلسة: دخول محلي بدون إنترنت · '
            : ''}
          آخر مزامنة: {lastSyncLabel} · بانتظار المزامنة:{' '}
          <span className="font-mono-nums font-bold text-[var(--on-surface)]">
            {Math.max(pendingCount, queueCount)}
          </span>
        </p>
      </section>

      {!isInstalled && (isInstallable || isIOS) && (
        <section className="klt-card space-y-3 rounded-[26px] p-5">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[16px] bg-[var(--primary-soft)] text-[var(--primary)]">
              <Smartphone className="h-5 w-5" strokeWidth={1.9} />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-[16px] font-black leading-snug">تثبيت التطبيق على الجهاز</h2>
              <p className="mt-1 text-xs leading-relaxed text-[var(--on-surface-variant)]">
                ثبّت تطبيق كلمات ليعمل فوراً من الشاشة الرئيسية حتى دون اتصال بالإنترنت.
              </p>
            </div>
          </div>

          {isInstallable ? (
            <button
              type="button"
              onClick={() => void install()}
              className="klt-btn-primary inline-flex min-h-[44px] w-full items-center justify-center gap-2 px-4 text-xs font-black"
            >
              <Download className="h-4 w-4" strokeWidth={1.9} />
              <span>تثبيت تطبيق كلمات</span>
            </button>
          ) : (
            <p className="rounded-[18px] bg-[var(--surface-low)] px-3.5 py-3 text-xs leading-relaxed text-[var(--on-surface-variant)]">
              على أجهزة iPhone و iPad: اضغط زر المشاركة في Safari ثم اختر{' '}
              <strong className="text-[var(--on-surface)]">«إضافة إلى الشاشة الرئيسية»</strong>.
            </p>
          )}
        </section>
      )}

      <section className="klt-card space-y-4 rounded-[26px] p-5">
        <div>
          <h2 className="text-[17px] font-black">النسخ الاحتياطي اليدوي</h2>
          <p className="mt-1 text-xs leading-relaxed text-[var(--on-surface-variant)]">
            تصدير أو استيراد كامل قاعدة البيانات المحلية (بما فيها الامتحانات والسجلات والبحوث) كملف JSON مستقل.
          </p>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row">
          <button
            type="button"
            onClick={onExportBackup}
            className="klt-btn-primary inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 px-4 text-xs font-black whitespace-nowrap"
          >
            <Download className="h-4 w-4" strokeWidth={1.9} />
            <span>تصدير نسخة JSON</span>
          </button>
          <label className="klt-btn-secondary inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 px-4 text-xs font-bold whitespace-nowrap">
            <Upload className="h-4 w-4" strokeWidth={1.9} />
            <span>استيراد نسخة JSON</span>
            <input
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onImportBackup(file);
                e.target.value = '';
              }}
            />
          </label>
        </div>

        <p className="text-xs text-[var(--on-surface-variant)]">
          المحفوظ حالياً:{' '}
          <span className="font-mono-nums font-bold text-[var(--on-surface)]">{documentsCount}</span> ملفات ·{' '}
          <span className="font-mono-nums font-bold text-[var(--on-surface)]">{researchesCount}</span> بحوث جامعية
        </p>
      </section>

      <section className="klt-card space-y-3 rounded-[26px] p-5">
        <h2 className="text-[17px] font-black">المظهر</h2>
        <div className="inline-flex w-full rounded-full bg-[var(--surface-low)] p-1">
          <button
            type="button"
            onClick={() => onSetTheme('light')}
            className={`klt-press inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-full px-4 text-xs font-bold ${
              settings.theme === 'light'
                ? 'bg-[var(--pill-dark)] text-[var(--pill-dark-ink)] shadow-sm'
                : 'text-[var(--on-surface-variant)] hover:text-[var(--on-surface)]'
            }`}
          >
            <Sun className="h-4 w-4" strokeWidth={1.9} />
            <span>نهاري</span>
          </button>
          <button
            type="button"
            onClick={() => onSetTheme('dark')}
            className={`klt-press inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-full px-4 text-xs font-bold ${
              settings.theme === 'dark'
                ? 'bg-[var(--pill-dark)] text-[var(--pill-dark-ink)] shadow-sm'
                : 'text-[var(--on-surface-variant)] hover:text-[var(--on-surface)]'
            }`}
          >
            <Moon className="h-4 w-4" strokeWidth={1.9} />
            <span>ليلي</span>
          </button>
        </div>
      </section>

      <section className="klt-card space-y-3 rounded-[26px] p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[16px] bg-[var(--primary-soft)] text-[var(--primary)]">
              <ShieldCheck className="h-5 w-5" strokeWidth={1.9} />
            </span>
            <h2 className="text-[17px] font-black">الأذونات والخصوصية</h2>
          </div>
          <button
            type="button"
            onClick={onOpenPermissionsModal}
            className="klt-press rounded-full bg-[var(--primary-soft)] px-3 py-1.5 text-[11px] font-black text-[var(--primary)]"
          >
            إدارة الكل
          </button>
        </div>

        <div className="space-y-2">
          {PERMISSION_LIST.map((item) => {
            const granted = permissionsState.decisions[item.key] === 'granted';
            return (
              <div
                key={item.key}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[20px] bg-[var(--surface-low)] px-3.5 py-3"
              >
                <div className="min-w-0">
                  <p className="text-xs font-black">{item.title}</p>
                  <p className="text-[11px] text-[var(--on-surface-variant)]">
                    {granted ? 'مسموح' : 'مرفوض (الميزة معطّلة)'}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-1 rounded-full bg-[var(--surface-card)] p-0.5 shadow-xs">
                  <button
                    type="button"
                    onClick={() => onUpdatePermission(item.key, 'granted')}
                    className={`klt-press rounded-full px-3 py-1 text-[11px] font-bold ${
                      granted
                        ? 'bg-[var(--status-green)] text-white'
                        : 'text-[var(--on-surface-variant)] hover:text-[var(--on-surface)]'
                    }`}
                  >
                    موافق
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdatePermission(item.key, 'denied')}
                    className={`klt-press rounded-full px-3 py-1 text-[11px] font-bold ${
                      !granted
                        ? 'bg-[var(--status-red)] text-white'
                        : 'text-[var(--on-surface-variant)] hover:text-[var(--on-surface)]'
                    }`}
                  >
                    مرفوض
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
