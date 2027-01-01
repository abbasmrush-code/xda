import {
  Cloud,
  CloudDownload,
  CloudUpload,
  Download,
  LogOut,
  Moon,
  ShieldCheck,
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
import { GoogleSignInButton } from './GoogleSignInButton';

interface SettingsViewProps {
  settings: AppSettings;
  googleUser: GoogleAccountProfile | null;
  authReady: boolean;
  documentsCount: number;
  researchesCount: number;
  pendingCount: number;
  isSigningIn: boolean;
  isSyncing: boolean;
  authError?: string | null;
  onClearAuthError?: () => void;
  onGoogleSignIn: () => void;
  onGoogleSignOut: () => void;
  onSyncNow: () => void;
  onRestoreFromCloud: () => void;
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
  documentsCount,
  researchesCount,
  pendingCount,
  isSigningIn,
  isSyncing,
  authError,
  onClearAuthError,
  onGoogleSignIn,
  onGoogleSignOut,
  onSyncNow,
  onRestoreFromCloud,
  onExportBackup,
  onImportBackup,
  onSetTheme,
  permissionsState,
  onUpdatePermission,
  onOpenPermissionsModal,
}: SettingsViewProps) {
  const accountsGranted = permissionsState.hasPrompted && permissionsState.decisions.accounts === 'granted';
  const lastSyncLabel = settings.lastSyncedAt
    ? new Date(settings.lastSyncedAt).toLocaleString('ar-EG', {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : 'لم تتم المزامنة السحابية بعد';

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start">
      <section className="space-y-4 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-variant)] text-[var(--primary)]">
            <Cloud className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold">المزامنة السحابية عبر Firebase</h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--on-surface-variant)]">
              سجّل الدخول بحساب Google لحفظ ملفاتك وبحوثك ومزامنتها واستعادتها بأمان عبر قاعدة بيانات Firebase الخاصة بحسابك فقط.
            </p>
          </div>
        </div>

        {!authReady ? (
          <div className="rounded-xl bg-[var(--surface-low)] p-4 text-xs text-[var(--on-surface-variant)]">
            جاري التحقق من حالة حساب Google...
          </div>
        ) : googleUser ? (
          <div className="space-y-3 rounded-xl bg-[var(--surface-low)] p-4">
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
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--primary)] text-sm font-bold text-[var(--on-primary)]">
                    {googleUser.name.slice(0, 1)}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[var(--on-surface)]">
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
                className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-3 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-container)]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>خروج</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={onSyncNow}
                disabled={isSyncing}
                className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 text-xs font-bold whitespace-nowrap text-[var(--on-primary)] hover:bg-[var(--primary-hover)] disabled:opacity-60"
              >
                <CloudUpload className="h-4 w-4" />
                <span>{isSyncing ? 'جاري المزامنة...' : 'مزامنة الآن (رفع)'}</span>
              </button>
              <button
                type="button"
                onClick={onRestoreFromCloud}
                disabled={isSyncing}
                className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-4 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-container)] disabled:opacity-60"
              >
                <CloudDownload className="h-4 w-4" />
                <span>استعادة من Firebase</span>
              </button>
            </div>
          </div>
        ) : !accountsGranted ? (
          <div className="space-y-3 rounded-xl bg-[var(--error-container)]/55 p-4">
            <p className="text-xs font-bold leading-relaxed text-[var(--on-error-container)]">
              تم رفض إذن الوصول إلى الحسابات — لن تتمكن من تسجيل الدخول بحساب Google أو المزامنة السحابية حتى تقوم بالموافقة على الإذن.
            </p>
            <button
              type="button"
              onClick={onOpenPermissionsModal}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3.5 text-xs font-bold text-white"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>تفعيل إذن الحسابات</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3 rounded-xl bg-[var(--surface-low)] p-4">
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
            className="flex items-start justify-between gap-2 rounded-xl border border-[var(--on-error-container)]/30 bg-[var(--error-container)]/75 p-3 text-xs font-bold leading-relaxed text-[var(--on-error-container)]"
          >
            <span>{authError}</span>
            {onClearAuthError && (
              <button
                type="button"
                onClick={onClearAuthError}
                className="shrink-0 rounded-lg px-2 py-0.5 text-[11px] underline hover:opacity-80"
              >
                إخفاء
              </button>
            )}
          </div>
        )}

        <p className="text-xs text-[var(--on-surface-variant)]">
          {googleUser ? 'حالة الجلسة: محفوظة ونشطة · ' : ''}
          آخر مزامنة: {lastSyncLabel} · تغييرات محلية معلقة:{' '}
          <span className="font-mono-nums font-bold">{pendingCount}</span>
        </p>
      </section>

      <div className="space-y-5">
        <section className="space-y-4 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-5">
          <div>
            <h2 className="text-base font-bold">النسخ الاحتياطي اليدوي (بدون إنترنت)</h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--on-surface-variant)]">
              تصدير أو استيراد كامل قاعدة البيانات المحلية (بما فيها الامتحانات والسجلات والبحوث) كملف JSON مستقل.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onExportBackup}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-4 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-container)]"
            >
              <Download className="h-4 w-4" />
              <span>تصدير نسخة JSON</span>
            </button>
            <label className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-4 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-container)]">
              <Upload className="h-4 w-4" />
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
            المحفوظ حالياً: <span className="font-mono-nums font-bold">{documentsCount}</span> ملفات ·{' '}
            <span className="font-mono-nums font-bold">{researchesCount}</span> بحوث جامعية
          </p>
        </section>

        <section className="space-y-3 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-5">
          <h2 className="text-base font-bold">المظهر</h2>
          <div className="inline-flex w-full rounded-xl bg-[var(--surface-low)] p-1 sm:w-auto">
            <button
              type="button"
              onClick={() => onSetTheme('light')}
              className={`inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-lg px-4 text-xs font-bold transition-colors sm:flex-none ${
                settings.theme === 'light'
                  ? 'bg-[var(--surface-card)] text-[var(--primary)] shadow-sm'
                  : 'text-[var(--on-surface-variant)] hover:text-[var(--on-surface)]'
              }`}
            >
              <Sun className="h-4 w-4" />
              <span>فاتح</span>
            </button>
            <button
              type="button"
              onClick={() => onSetTheme('dark')}
              className={`inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-lg px-4 text-xs font-bold transition-colors sm:flex-none ${
                settings.theme === 'dark'
                  ? 'bg-[var(--surface-card)] text-[var(--primary)] shadow-sm'
                  : 'text-[var(--on-surface-variant)] hover:text-[var(--on-surface)]'
              }`}
            >
              <Moon className="h-4 w-4" />
              <span>داكن</span>
            </button>
          </div>
        </section>
        <section className="space-y-3 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-[var(--primary)]" />
              <h2 className="text-base font-bold">الأذونات والخصوصية</h2>
            </div>
            <button
              type="button"
              onClick={onOpenPermissionsModal}
              className="text-xs font-bold text-[var(--primary)] hover:underline"
            >
              فتح نافذة الأذونات
            </button>
          </div>

          <div className="space-y-2">
            {PERMISSION_LIST.map((item) => {
              const granted = permissionsState.decisions[item.key] === 'granted';
              return (
                <div
                  key={item.key}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--surface-low)] px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold">{item.title}</p>
                    <p className="text-[10px] text-[var(--on-surface-variant)]">
                      {granted ? 'مسموح' : 'مرفوض (الميزة معطّلة)'}
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--surface-card)] p-0.5">
                    <button
                      type="button"
                      onClick={() => onUpdatePermission(item.key, 'granted')}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors ${
                        granted
                          ? 'bg-[var(--primary)] text-[var(--on-primary)]'
                          : 'text-[var(--on-surface-variant)] hover:text-[var(--on-surface)]'
                      }`}
                    >
                      موافق
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdatePermission(item.key, 'denied')}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors ${
                        !granted
                          ? 'bg-[#b3261e] text-white'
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
    </div>
  );
}
