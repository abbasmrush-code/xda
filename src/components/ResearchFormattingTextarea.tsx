import { useRef } from 'react';
import { toArabicDigits } from '../lib/researchStructure';

const ORDINALS = ['أولاً:', 'ثانياً:', 'ثالثاً:', 'رابعاً:', 'خامساً:', 'سادساً:'];

interface ResearchFormattingTextareaProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  rows?: number;
  label?: string;
}

export function ResearchFormattingTextarea({
  id,
  value,
  onChange,
  placeholder,
  rows = 5,
  label,
}: ResearchFormattingTextareaProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const insertSnippet = (snippet: string) => {
    const el = textareaRef.current;
    if (!el) {
      onChange(value ? `${value}\n${snippet}` : snippet);
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const prefix = value.slice(0, start);
    const suffix = value.slice(end);
    const needsLeadBreak = prefix.length > 0 && !prefix.endsWith('\n');
    const insertion = `${needsLeadBreak ? '\n' : ''}${snippet}`;
    const next = `${prefix}${insertion}${suffix}`;
    onChange(next);
    window.requestAnimationFrame(() => {
      const pos = prefix.length + insertion.length;
      el.focus();
      el.setSelectionRange(pos, pos);
    });
  };

  const insertNextOrdinal = () => {
    const usedCount = ORDINALS.filter((ord) => value.includes(ord)).length;
    const labelOrd = ORDINALS[usedCount] ?? `${toArabicDigits(usedCount + 1)}-`;
    insertSnippet(`${labelOrd} `);
  };

  const insertNextNumber = () => {
    const matches = value.match(/(?:^|\n)[\d٠-٩]+\./g);
    const nextIdx = (matches?.length ?? 0) + 1;
    insertSnippet(`${toArabicDigits(nextIdx)}. `);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {label ? (
          <label htmlFor={id} className="text-xs font-bold text-[var(--on-surface-variant)]">
            {label}
          </label>
        ) : (
          <span />
        )}

        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => insertSnippet('\n')}
            className="rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-low)] px-2 py-1 text-[11px] font-bold text-[var(--on-surface-variant)] transition-colors hover:bg-[var(--surface-variant)] hover:text-[var(--primary)]"
          >
            + فقرة
          </button>
          <button
            type="button"
            onClick={insertNextOrdinal}
            className="rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-low)] px-2 py-1 text-[11px] font-bold text-[var(--on-surface-variant)] transition-colors hover:bg-[var(--surface-variant)] hover:text-[var(--primary)]"
          >
            + أولاً، ثانياً
          </button>
          <button
            type="button"
            onClick={insertNextNumber}
            className="rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-low)] px-2 py-1 text-[11px] font-bold text-[var(--on-surface-variant)] transition-colors hover:bg-[var(--surface-variant)] hover:text-[var(--primary)]"
          >
            + قائمة مرقمة
          </button>
        </div>
      </div>

      <textarea
        ref={textareaRef}
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={rows}
        placeholder={placeholder}
        className="w-full resize-y rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3.5 py-2.5 text-sm leading-7 outline-none transition-colors focus:border-[var(--primary)] focus:bg-[var(--surface-card)]"
      />
    </div>
  );
}
