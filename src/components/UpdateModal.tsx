import { ArrowRight, Download, RotateCw, ShieldCheck } from 'lucide-react';
import type { AppUpdateCheckResult } from '../lib/appUpdater';

interface UpdateModalProps {
  open: boolean;
  result: AppUpdateCheckResult | null;
  isUpdating: boolean;
  isNativeAndroid: boolean;
  onClose: () => void;
  onUpdateNow: () => void;
}

export function UpdateModal({
  open,
  result,
  isUpdating,
  isNativeAndroid,
  onClose,
  onUpdateNow,
}: UpdateModalProps) {
  if (!open || !result) return null;

  const latestVersion = result.latest?.version || result.current.version;
  const notes = result.latest?.notes ?? [];
  const apkUrl = result.latest?.apkUrl;

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-update-modal-title"
    >
      <div className="w-full max-w-md space-y-4 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-5 shadow-2xl">
        {/* Header with Back button */}
        <div className="flex items-center justify-between gap-2 border-b border-[var(--outline-subtle)] pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              disabled={isUpdating}
              aria-label="رجوع"
              title="رجوع"
              className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl bg-[var(--surface-low)] px-2.5 text-xs font-extrabold text-[var(--on-surface)] transition-colors hover:bg-[var(--surface-container)] disabled:opacity-50"
            >
              <ArrowRight className="h-4 w-4" />
              <span>رجوع</span>
            </button>
            <h3
              id="app-update-modal-title"
              className="truncate text-base font-extrabold text-[var(--on-surface)]"
            >
              يتوفر إصدار جديد {latestVersion}
            </h3>
          </div>
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--primary)]/12 text-[var(--primary)]"
            aria-hidden="true"
          >
            <RotateCw className={`h-[18px] w-[18px] ${isUpdating ? 'animate-spin' : ''}`} />
          </span>
        </div>

        {/* Version badge row */}
        <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--surface-low)] px-3.5 py-2.5 text-xs font-bold">
          <span className="text-[var(--on-surface-variant)]">
            الإصدار الحالي:{' '}
            <span className="font-mono-nums text-[var(--on-surface)]">
              {result.current.version}
            </span>
          </span>
          <span className="text-[var(--primary)]">
            الإصدار الجديد:{' '}
            <span className="font-mono-nums">{latestVersion}</span>
          </span>
        </div>

        {/* What's new notes */}
        <div className="space-y-2">
          <h4 className="text-xs font-extrabold text-[var(--on-surface)]">
            ما الجديد في هذا الإصدار
          </h4>
          {notes.length > 0 ? (
            <ul className="max-h-44 space-y-1.5 overflow-y-auto rounded-xl border border-[var(--outline-subtle)] bg-[var(--surface)] p-3 text-sm leading-relaxed text-[var(--on-surface-variant)]">
              {notes.map((note, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span
                    className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--primary)]"
                    aria-hidden="true"
                  />
                  <span>{note}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-xl border border-[var(--outline-subtle)] bg-[var(--surface)] p-3 text-sm text-[var(--on-surface-variant)]">
              تحسينات عامة على الأداء والاستقرار.
            </p>
          )}
        </div>

        {/* Data safety note */}
        <div className="flex items-center gap-2 rounded-xl bg-[var(--surface-low)] px-3 py-2 text-xs font-medium text-[var(--on-surface-variant)]">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#2d6a4f]" />
          <span>لن تُفقد أي من بياناتك أو ملفاتك المحفوظة عند التحديث.</span>
        </div>

        {/* Optional direct APK link on web when apkUrl exists */}
        {!isNativeAndroid && apkUrl && (
          <a
            href={apkUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface)] py-2 text-xs font-bold text-[var(--primary)] transition-colors hover:bg-[var(--surface-low)]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>تنزيل نسخة أندرويد (APK)</span>
          </a>
        )}

        {/* Action buttons */}
        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={isUpdating}
            className="inline-flex min-h-[42px] items-center rounded-xl border border-[var(--outline-variant)] px-4 text-xs font-bold text-[var(--on-surface)] transition-colors hover:bg-[var(--surface-low)] disabled:opacity-50"
          >
            لاحقاً
          </button>
          <button
            type="button"
            onClick={onUpdateNow}
            disabled={isUpdating}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[var(--primary)] px-5 text-xs font-bold text-[var(--on-primary)] transition-colors hover:bg-[var(--primary-hover)] disabled:opacity-60"
          >
            <RotateCw className={`h-3.5 w-3.5 ${isUpdating ? 'animate-spin' : ''}`} />
            <span>{isUpdating ? 'جاري التحديث...' : 'تحديث الآن'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
