import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Plus,
  Trash2,
} from 'lucide-react';
import type { ResearchBranch, ResearchMabhath, ResearchMatlab } from '../types';
import { createId } from '../lib/db';
import { toArabicDigits } from '../lib/researchStructure';
import { ResearchFormattingTextarea } from './ResearchFormattingTextarea';

interface ResearchBodyEditorProps {
  body: ResearchMabhath[];
  onChange: (next: ResearchMabhath[]) => void;
}

const ORDINAL_NAMES = [
  'الأول',
  'الثاني',
  'الثالث',
  'الرابع',
  'الخامس',
  'السادس',
  'السابع',
  'الثامن',
  'التاسع',
  'العاشر',
];

function ordinalTitle(prefix: string, index: number): string {
  return `${prefix} ${ORDINAL_NAMES[index] ?? toArabicDigits(index + 1)}`;
}

export function ResearchBodyEditor({ body, onChange }: ResearchBodyEditorProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const toggleCollapse = (id: string) => {
    setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const moveItem = <T,>(list: T[], index: number, delta: -1 | 1): T[] => {
    const target = index + delta;
    if (target < 0 || target >= list.length) return list;
    const copy = [...list];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    return copy;
  };

  const addMabhath = () => {
    const next: ResearchMabhath = {
      id: createId('mabhath'),
      title: `${ordinalTitle('المبحث', body.length)}: عنوان المبحث`,
      content: '',
      matalib: [],
    };
    onChange([...body, next]);
  };

  const updateMabhath = (id: string, patch: Partial<ResearchMabhath>) => {
    onChange(body.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  };

  const deleteMabhath = (id: string) => {
    onChange(body.filter((m) => m.id !== id));
  };

  const addMatlab = (mabhathId: string) => {
    onChange(
      body.map((m) => {
        if (m.id !== mabhathId) return m;
        const next: ResearchMatlab = {
          id: createId('matlab'),
          title: `${ordinalTitle('المطلب', m.matalib.length)}: عنوان المطلب`,
          content: '',
          branches: [],
        };
        return { ...m, matalib: [...m.matalib, next] };
      })
    );
  };

  const updateMatlab = (mabhathId: string, matlabId: string, patch: Partial<ResearchMatlab>) => {
    onChange(
      body.map((m) =>
        m.id !== mabhathId
          ? m
          : {
              ...m,
              matalib: m.matalib.map((mt) => (mt.id === matlabId ? { ...mt, ...patch } : mt)),
            }
      )
    );
  };

  const deleteMatlab = (mabhathId: string, matlabId: string) => {
    onChange(
      body.map((m) =>
        m.id !== mabhathId
          ? m
          : { ...m, matalib: m.matalib.filter((mt) => mt.id !== matlabId) }
      )
    );
  };

  const moveMatlab = (mabhathId: string, index: number, delta: -1 | 1) => {
    onChange(
      body.map((m) =>
        m.id !== mabhathId ? m : { ...m, matalib: moveItem(m.matalib, index, delta) }
      )
    );
  };

  const addBranch = (mabhathId: string, matlabId: string) => {
    onChange(
      body.map((m) => {
        if (m.id !== mabhathId) return m;
        return {
          ...m,
          matalib: m.matalib.map((mt) => {
            if (mt.id !== matlabId) return mt;
            const next: ResearchBranch = {
              id: createId('branch'),
              title: `${ordinalTitle('الفرع', mt.branches.length)}: عنوان الفرع`,
              content: '',
            };
            return { ...mt, branches: [...mt.branches, next] };
          }),
        };
      })
    );
  };

  const updateBranch = (
    mabhathId: string,
    matlabId: string,
    branchId: string,
    patch: Partial<ResearchBranch>
  ) => {
    onChange(
      body.map((m) =>
        m.id !== mabhathId
          ? m
          : {
              ...m,
              matalib: m.matalib.map((mt) =>
                mt.id !== matlabId
                  ? mt
                  : {
                      ...mt,
                      branches: mt.branches.map((br) =>
                        br.id === branchId ? { ...br, ...patch } : br
                      ),
                    }
              ),
            }
      )
    );
  };

  const deleteBranch = (mabhathId: string, matlabId: string, branchId: string) => {
    onChange(
      body.map((m) =>
        m.id !== mabhathId
          ? m
          : {
              ...m,
              matalib: m.matalib.map((mt) =>
                mt.id !== matlabId
                  ? mt
                  : { ...mt, branches: mt.branches.filter((br) => br.id !== branchId) }
              ),
            }
      )
    );
  };

  const moveBranch = (mabhathId: string, matlabId: string, index: number, delta: -1 | 1) => {
    onChange(
      body.map((m) =>
        m.id !== mabhathId
          ? m
          : {
              ...m,
              matalib: m.matalib.map((mt) =>
                mt.id !== matlabId
                  ? mt
                  : { ...mt, branches: moveItem(mt.branches, index, delta) }
              ),
            }
      )
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-extrabold">4. متن البحث الهرمي</h3>
          <p className="mt-0.5 text-xs text-[var(--on-surface-variant)]">
            أضف المباحث، وداخل كل مبحث مطالب، وداخل كل مطلب فروعاً مع إمكانية إعادة الترتيب.
          </p>
        </div>
        <button
          type="button"
          onClick={addMabhath}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 text-xs font-bold whitespace-nowrap text-[var(--on-primary)] hover:bg-[var(--primary-hover)]"
        >
          <Plus className="h-4 w-4" />
          <span>مبحث جديد</span>
        </button>
      </div>

      {body.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--outline-variant)] bg-[var(--surface-card)] p-8 text-center">
          <p className="text-sm font-bold">لا توجد مباحث بعد</p>
          <p className="mt-1 text-xs text-[var(--on-surface-variant)]">
            اضغط «مبحث جديد» لبناء متن البحث الهرمي.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {body.map((mabhath, mIdx) => {
            const isMabhathCollapsed = Boolean(collapsed[mabhath.id]);
            return (
              <section
                key={mabhath.id}
                className="overflow-hidden rounded-2xl border border-[var(--primary)]/35 bg-[var(--surface-card)]"
              >
                {/* Mabhath Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--surface-variant)]/55 px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleCollapse(mabhath.id)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-right"
                  >
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[var(--primary)] transition-transform ${
                        isMabhathCollapsed ? '-rotate-90' : ''
                      }`}
                    />
                    <span className="truncate text-sm font-extrabold text-[var(--primary)]">
                      {mabhath.title || `المبحث ${toArabicDigits(mIdx + 1)}`}
                    </span>
                    <span className="shrink-0 text-[11px] font-bold text-[var(--on-surface-variant)]">
                      ({toArabicDigits(mabhath.matalib.length)} مطالب)
                    </span>
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={mIdx === 0}
                      onClick={() => onChange(moveItem(body, mIdx, -1))}
                      className="inline-flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg bg-[var(--surface-card)] text-[var(--on-surface-variant)] disabled:opacity-35"
                      aria-label="نقل المبحث لأعلى"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={mIdx === body.length - 1}
                      onClick={() => onChange(moveItem(body, mIdx, 1))}
                      className="inline-flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg bg-[var(--surface-card)] text-[var(--on-surface-variant)] disabled:opacity-35"
                      aria-label="نقل المبحث لأسفل"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteMabhath(mabhath.id)}
                      className="inline-flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg bg-[var(--error-container)] text-[var(--on-error-container)]"
                      aria-label="حذف المبحث"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {!isMabhathCollapsed && (
                  <div className="space-y-4 p-4">
                    <input
                      type="text"
                      value={mabhath.title}
                      onChange={(e) => updateMabhath(mabhath.id, { title: e.target.value })}
                      placeholder="عنوان المبحث (مثال: المبحث الأول: الإطار النظري)"
                      className="w-full rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3.5 py-2.5 text-sm font-extrabold outline-none focus:border-[var(--primary)] focus:bg-[var(--surface-card)]"
                    />

                    <ResearchFormattingTextarea
                      label="تمهيد المبحث (اختياري)"
                      value={mabhath.content}
                      onChange={(val) => updateMabhath(mabhath.id, { content: val })}
                      rows={3}
                      placeholder="مدخل مختصر للمبحث قبل تقسيمه إلى مطالب..."
                    />

                    {/* Matalib inside Mabhath */}
                    <div className="space-y-3 border-r-2 border-[var(--primary)]/35 pr-3 sm:pr-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[var(--on-surface-variant)]">
                          مطالب هذا المبحث
                        </span>
                        <button
                          type="button"
                          onClick={() => addMatlab(mabhath.id)}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-[var(--primary)]/40 bg-[var(--surface-low)] px-3 text-xs font-bold text-[var(--primary)] hover:bg-[var(--surface-variant)]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>مطلب جديد</span>
                        </button>
                      </div>

                      {mabhath.matalib.map((matlab, mtIdx) => {
                        const isMtCollapsed = Boolean(collapsed[matlab.id]);
                        return (
                          <div
                            key={matlab.id}
                            className="space-y-3 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] p-3.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => toggleCollapse(matlab.id)}
                                className="flex min-w-0 flex-1 items-center gap-1.5 text-right"
                              >
                                <ChevronDown
                                  className={`h-4 w-4 shrink-0 text-[var(--on-surface-variant)] transition-transform ${
                                    isMtCollapsed ? '-rotate-90' : ''
                                  }`}
                                />
                                <span className="truncate text-xs font-extrabold text-[var(--on-surface)]">
                                  {matlab.title || `المطلب ${toArabicDigits(mtIdx + 1)}`}
                                </span>
                              </button>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={mtIdx === 0}
                                  onClick={() => moveMatlab(mabhath.id, mtIdx, -1)}
                                  className="inline-flex min-h-[30px] min-w-[30px] items-center justify-center rounded-lg bg-[var(--surface-card)] text-[var(--on-surface-variant)] disabled:opacity-35"
                                  aria-label="نقل المطلب لأعلى"
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={mtIdx === mabhath.matalib.length - 1}
                                  onClick={() => moveMatlab(mabhath.id, mtIdx, 1)}
                                  className="inline-flex min-h-[30px] min-w-[30px] items-center justify-center rounded-lg bg-[var(--surface-card)] text-[var(--on-surface-variant)] disabled:opacity-35"
                                  aria-label="نقل المطلب لأسفل"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteMatlab(mabhath.id, matlab.id)}
                                  className="inline-flex min-h-[30px] min-w-[30px] items-center justify-center rounded-lg bg-[var(--error-container)] text-[var(--on-error-container)]"
                                  aria-label="حذف المطلب"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            {!isMtCollapsed && (
                              <div className="space-y-3">
                                <input
                                  type="text"
                                  value={matlab.title}
                                  onChange={(e) =>
                                    updateMatlab(mabhath.id, matlab.id, { title: e.target.value })
                                  }
                                  placeholder="عنوان المطلب"
                                  className="w-full rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-3 py-2 text-sm font-bold outline-none focus:border-[var(--primary)]"
                                />

                                <ResearchFormattingTextarea
                                  label="متن المطلب"
                                  value={matlab.content}
                                  onChange={(val) =>
                                    updateMatlab(mabhath.id, matlab.id, { content: val })
                                  }
                                  rows={4}
                                  placeholder="اكتب محتوى المطلب... استخدم الأزرار لإدراج تفريع أو قائمة مرقمة."
                                />

                                {/* Branches inside Matlab */}
                                <div className="space-y-2.5 border-r-2 border-[var(--outline-variant)] pr-3">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-bold text-[var(--on-surface-variant)]">
                                      الفروع ({toArabicDigits(matlab.branches.length)})
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => addBranch(mabhath.id, matlab.id)}
                                      className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-card)] px-2.5 text-[11px] font-bold text-[var(--primary)] hover:bg-[var(--surface-variant)]"
                                    >
                                      <Plus className="h-3 w-3" />
                                      <span>فرع جديد</span>
                                    </button>
                                  </div>

                                  {matlab.branches.map((branch, bIdx) => (
                                    <div
                                      key={branch.id}
                                      className="space-y-2 rounded-xl border border-[var(--outline-subtle)] bg-[var(--surface-card)] p-3"
                                    >
                                      <div className="flex items-center gap-1.5">
                                        <input
                                          type="text"
                                          value={branch.title}
                                          onChange={(e) =>
                                            updateBranch(mabhath.id, matlab.id, branch.id, {
                                              title: e.target.value,
                                            })
                                          }
                                          placeholder="عنوان الفرع"
                                          className="min-w-0 flex-1 rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-low)] px-2.5 py-1.5 text-xs font-bold outline-none focus:border-[var(--primary)]"
                                        />
                                        <button
                                          type="button"
                                          disabled={bIdx === 0}
                                          onClick={() =>
                                            moveBranch(mabhath.id, matlab.id, bIdx, -1)
                                          }
                                          className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded-lg bg-[var(--surface-low)] text-[var(--on-surface-variant)] disabled:opacity-35"
                                          aria-label="نقل الفرع لأعلى"
                                        >
                                          <ArrowUp className="h-3 w-3" />
                                        </button>
                                        <button
                                          type="button"
                                          disabled={bIdx === matlab.branches.length - 1}
                                          onClick={() => moveBranch(mabhath.id, matlab.id, bIdx, 1)}
                                          className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded-lg bg-[var(--surface-low)] text-[var(--on-surface-variant)] disabled:opacity-35"
                                          aria-label="نقل الفرع لأسفل"
                                        >
                                          <ArrowDown className="h-3 w-3" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            deleteBranch(mabhath.id, matlab.id, branch.id)
                                          }
                                          className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded-lg bg-[var(--error-container)] text-[var(--on-error-container)]"
                                          aria-label="حذف الفرع"
                                        >
                                          <Trash2 className="h-3 w-3" />
                                        </button>
                                      </div>

                                      <ResearchFormattingTextarea
                                        value={branch.content}
                                        onChange={(val) =>
                                          updateBranch(mabhath.id, matlab.id, branch.id, {
                                            content: val,
                                          })
                                        }
                                        rows={3}
                                        placeholder="نص الفرع..."
                                      />
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
