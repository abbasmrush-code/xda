import { Eye, Plus } from 'lucide-react';
import type { ExamTemplateId } from '../lib/examTemplate';

export interface ResolvedExamTemplateItem {
  id: ExamTemplateId;
  name: string;
  description: string;
  badge: string;
  isCustomized: boolean;
  isUserCreated?: boolean;
}

interface ExamTemplatesGridProps {
  templates: ResolvedExamTemplateItem[];
  onOpenTemplate: (id: ExamTemplateId) => void;
  onPreviewTemplate: (id: ExamTemplateId) => void;
  onAddTemplate: () => void;
}

export function ExamTemplatesGrid({
  templates,
  onOpenTemplate,
  onPreviewTemplate,
  onAddTemplate,
}: ExamTemplatesGridProps) {
  return (
    <div
      dir="rtl"
      className="grid w-full grid-cols-3 gap-3"
      role="list"
      aria-label="قوالب الأسئلة"
    >
      {templates.map((tpl) => (
        <div
          key={tpl.id}
          role="listitem"
          className="flex min-w-0 flex-col items-center gap-1.5"
        >
          {/* 3D Cherry Rounded-Rectangle Template Button */}
          <button
            type="button"
            onClick={() => onOpenTemplate(tpl.id)}
            title={`فتح وتعديل قالب: ${tpl.name}`}
            aria-label={`فتح وتعديل قالب ${tpl.name}`}
            className="group relative flex min-h-[86px] w-full cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border-b-4 border-[#4C0519] bg-gradient-to-b from-[#BE123C] to-[#881337] px-2 py-2.5 text-center text-white shadow-lg shadow-[#4C0519]/25 transition-all duration-150 hover:from-[#E11D48] hover:to-[#9F1239] focus:outline-none focus:ring-2 focus:ring-[#BE123C]/50 active:translate-y-1 active:border-b-0 active:shadow-sm sm:min-h-[94px] dark:shadow-black/50 dark:ring-1 dark:ring-white/10"
          >
            {/* Subtle top bevel highlight for clear 3D elevation */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-1/2 rounded-t-2xl bg-gradient-to-b from-white/25 to-transparent"
            />
            <span className="relative z-10 line-clamp-3 w-full break-words text-center text-[11.5px] font-black leading-[1.35] text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.28)] sm:text-[13px]">
              {tpl.name}
            </span>
          </button>

          {/* Compact Eye Preview Button + status chip */}
          <div className="flex w-full items-center justify-center gap-1">
            <button
              type="button"
              onClick={() => onPreviewTemplate(tpl.id)}
              title={`معاينة قالب: ${tpl.name}`}
              aria-label={`معاينة قالب ${tpl.name}`}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--outline-subtle)] bg-[var(--surface-card)] text-[#9F1239] shadow-xs transition-all hover:scale-105 hover:bg-[#9F1239] hover:text-white active:scale-95 dark:border-white/15 dark:text-rose-300 dark:hover:bg-[#9F1239] dark:hover:text-white"
            >
              <Eye className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
            <span className="min-w-0 truncate rounded-full bg-[var(--surface-low)] px-1.5 py-0.5 text-[9.5px] font-bold text-[var(--on-surface-variant)]">
              {tpl.isCustomized ? 'معدّل' : tpl.badge.split('·')[0].trim()}
            </span>
          </div>
        </div>
      ))}

      {/* Additional 3D Rounded-Rectangle '+' Add New Template Button */}
      <div role="listitem" className="flex min-w-0 flex-col items-center gap-1.5">
        <button
          type="button"
          onClick={onAddTemplate}
          title="إضافة قالب أسئلة جديد"
          aria-label="إضافة قالب أسئلة جديد"
          className="group relative flex min-h-[86px] w-full cursor-pointer flex-col items-center justify-center gap-1 overflow-hidden rounded-2xl border-b-4 border-[#063F35] bg-gradient-to-b from-[#0E8A73] to-[#0B6B5B] px-2 py-2.5 text-center text-white shadow-lg shadow-[#063F35]/25 transition-all duration-150 hover:from-[#12A187] hover:to-[#0E8A73] focus:outline-none focus:ring-2 focus:ring-[#0E8A73]/50 active:translate-y-1 active:border-b-0 active:shadow-sm sm:min-h-[94px] dark:shadow-black/50 dark:ring-1 dark:ring-white/10"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-1/2 rounded-t-2xl bg-gradient-to-b from-white/25 to-transparent"
          />
          <Plus className="relative z-10 h-6 w-6 text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.28)]" strokeWidth={2.8} />
          <span className="relative z-10 text-[11px] font-black leading-tight text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.28)] sm:text-[12px]">
            قالب جديد
          </span>
        </button>

        <span className="inline-flex h-7 items-center px-1.5 text-[9.5px] font-bold text-[var(--on-surface-variant)]">
          إضافة
        </span>
      </div>
    </div>
  );
}
