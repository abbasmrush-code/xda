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
      <div className="klt-fade-up w-full max-w-md space-y-4 rounded-[28px] bg-[var(--surface-card)] p-5 shadow-2xl">
        {/* Header with Back button */}
        <div className="flex items-center justify-between gap-2 pb-1">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isUpdating}
              aria-label="رجوع"
              title="رجوع"
              className="klt-btn-secondary klt-press inline-flex min-h-[36px] shrink-0 items-center gap-1 px-3 text-xs font-extrabold text-[var(--on-surface)] disabled:opacity-50"
            >
              <ArrowRight className="h-4 w-4" strokeWidth={1.9} />
              <span>رجوع</span>
            </button>
            <h3
              id="app-update-modal-title"
              className="truncate text-base font-black text-[var(--on-surface)]"
            >
              يتوفر إصدار جديد {latestVersion}
            </h3>
          </div>
          <span
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[16px] bg-[#E2F0EA] text-[#0B6B5B]"
            aria-hidden="true"
          >
            <RotateCw className={`h-5 w-5 ${isUpdating ? 'animate-spin' : ''}`} strokeWidth={1.9} />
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
        <div className="flex items-center gap-2.5 rounded-[18px] bg-[#DFF3E4] px-3.5 py-2.5 text-xs font-bold text-[#1C7A3D]">
          <ShieldCheck className="h-4 w-4 shrink-0" strokeWidth={1.9} />
          <span>لن تُفقد أي من بياناتك أو ملفاتك المحفوظة عند التحديث.</span>
        </div>

        {/* Optional direct APK link on web when apkUrl exists */}
        {!isNativeAndroid && apkUrl && (
          <a
            href={apkUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="klt-btn-secondary klt-press flex w-full items-center justify-center gap-1.5 py-2.5 text-xs font-extrabold text-[#0B6B5B]"
          >
            <Download className="h-4 w-4" strokeWidth={1.9} />
            <span>تنزيل نسخة أندرويد (APK)</span>
          </a>
        )}

        {/* Action buttons */}
        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={isUpdating}
            className="klt-btn-secondary klt-press inline-flex min-h-[44px] items-center px-5 text-xs font-extrabold text-[var(--on-surface)] disabled:opacity-50"
          >
            لاحقاً
          </button>
          <button
            type="button"
            onClick={onUpdateNow}
            disabled={isUpdating}
            className="klt-btn-primary klt-press inline-flex min-h-[44px] items-center gap-1.5 px-6 text-xs font-extrabold disabled:opacity-60"
          >
            <RotateCw className={`h-3.5 w-3.5 ${isUpdating ? 'animate-spin' : ''}`} strokeWidth={1.9} />
            <span>{isUpdating ? 'جاري التحديث...' : 'تحديث الآن'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
