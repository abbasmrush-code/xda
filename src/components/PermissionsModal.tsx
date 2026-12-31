import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Camera,
  Check,
  MapPin,
  Nfc,
  ShieldCheck,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import {
  PERMISSION_LIST,
  type AppPermissionKey,
  type AppPermissionsState,
  type PermissionDecision,
} from '../lib/permissions';

interface PermissionsModalProps {
  open: boolean;
  /** True when shown automatically on first launch (prevents accidental backdrop dismiss). */
  isFirstRun: boolean;
  state: AppPermissionsState;
  onSave: (decisions: Record<AppPermissionKey, PermissionDecision>) => void;
  onClose?: () => void;
}

const PERMISSION_ICONS: Record<AppPermissionKey, typeof Camera> = {
  accounts: UserCircle2,
  camera: Camera,
  contacts: Users,
  location: MapPin,
  nfc: Nfc,
};

export function PermissionsModal({
  open,
  isFirstRun,
  state,
  onSave,
  onClose,
}: PermissionsModalProps) {
  const [draft, setDraft] = useState<Record<AppPermissionKey, PermissionDecision>>(state.decisions);

  useEffect(() => {
    if (open) {
      setDraft({ ...state.decisions });
    }
  }, [open, state.decisions]);

  if (!open) return null;

  const setOne = (key: AppPermissionKey, value: PermissionDecision) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const setAll = (value: PermissionDecision) => {
    setDraft({
      accounts: value,
      camera: value,
      contacts: value,
      location: value,
      nfc: value,
    });
  };

  const deniedCount = Object.values(draft).filter((v) => v === 'denied').length;

  return (
    <div
      className="no-print fixed inset-0 z-[75] flex items-end justify-center bg-black/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="permissions-modal-title"
      onClick={(e) => {
        if (!isFirstRun && e.target === e.currentTarget && onClose) {
          onClose();
        }
      }}
    >
      <div className="max-h-[92vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-t-3xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-5 text-[var(--on-surface)] shadow-2xl sm:rounded-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            {!isFirstRun && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl bg-[var(--surface-low)] px-2.5 text-xs font-extrabold text-[var(--on-surface)] transition-colors hover:bg-[var(--surface-container)]"
                aria-label="رجوع"
                title="رجوع"
              >
                <ArrowRight className="h-4 w-4" />
                <span>رجوع</span>
              </button>
            )}
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--primary)]/12 text-[var(--primary)]">
              <ShieldCheck className="h-6 w-6" />
            </span>
            <div>
              <h2 id="permissions-modal-title" className="text-base font-extrabold">
                أذونات التطبيق
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-[var(--on-surface-variant)]">
                {isFirstRun
                  ? 'اختر الأذونات التي تسمح بها مرة واحدة، وسيحتفظ التطبيق باختياراتك دائماً.'
                  : 'يمكنك مراجعة وتعديل أذونات التطبيق المحفوظة في أي وقت.'}
              </p>
            </div>
          </div>
        </div>

        {/* Permission rows */}
        <div className="space-y-2.5">
          {PERMISSION_LIST.map((item) => {
            const Icon = PERMISSION_ICONS[item.key];
            const granted = draft[item.key] === 'granted';
            return (
              <div
                key={item.key}
                className="flex flex-col gap-2.5 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-low)] p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                      granted
                        ? 'bg-[var(--primary)]/12 text-[var(--primary)]'
                        : 'bg-[var(--surface-container)] text-[var(--on-surface-variant)]'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-xs font-extrabold sm:text-sm">{item.title}</h3>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--on-surface-variant)]">
                      {item.description}
                    </p>
                  </div>
                </div>

                {/* Explicit Allow / Deny choice per permission */}
                <div
                  className="grid shrink-0 grid-cols-2 gap-1 rounded-xl bg-[var(--surface-card)] p-1 sm:w-[168px]"
                  role="group"
                  aria-label={`إذن ${item.title}`}
                >
                  <button
                    type="button"
                    onClick={() => setOne(item.key, 'granted')}
                    className={`inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg px-2 text-[11px] font-bold transition-colors ${
                      granted
                        ? 'bg-[#3f4a20] text-white shadow-sm'
                        : 'text-[var(--on-surface-variant)] hover:text-[var(--on-surface)]'
                    }`}
                  >
                    {granted && <Check className="h-3.5 w-3.5" />}
                    <span>موافقة</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setOne(item.key, 'denied')}
                    className={`inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg px-2 text-[11px] font-bold transition-colors ${
                      !granted
                        ? 'bg-[#9e1b32] text-white shadow-sm'
                        : 'text-[var(--on-surface-variant)] hover:text-[var(--on-surface)]'
                    }`}
                  >
                    {!granted && <X className="h-3.5 w-3.5" />}
                    <span>عدم الموافقة</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Notice if any permission is denied */}
        {deniedCount > 0 && (
          <p className="rounded-xl bg-[var(--warning-container)] px-3.5 py-2.5 text-[11px] font-bold leading-relaxed text-[var(--on-warning-container)]">
            تنبيه: الميزات المرتبطة بالأذونات غير الموافق عليها ستبقى معطّلة داخل التطبيق، ويمكنك تفعيلها لاحقاً من الإعدادات.
          </p>
        )}

        {/* Quick actions & Save */}
        <div className="space-y-2 border-t border-[var(--outline-subtle)] pt-3">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setAll('granted')}
              className="min-h-[38px] rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3 text-xs font-bold text-[#3f4a20] transition-colors hover:bg-[var(--surface-container)] dark:text-[#b7c87e]"
            >
              الموافقة على الكل
            </button>
            <button
              type="button"
              onClick={() => setAll('denied')}
              className="min-h-[38px] rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3 text-xs font-bold text-[#9e1b32] transition-colors hover:bg-[var(--surface-container)] dark:text-[#f29aa7]"
            >
              عدم الموافقة على الكل
            </button>
          </div>
          <button
            type="button"
            onClick={() => onSave(draft)}
            className="min-h-[44px] w-full rounded-xl bg-[var(--primary)] px-4 text-sm font-extrabold text-[var(--on-primary)] transition-colors hover:bg-[var(--primary-hover)]"
          >
            {isFirstRun ? 'حفظ الاختيارات والمتابعة' : 'حفظ التغييرات'}
          </button>
        </div>
      </div>
    </div>
  );
}
