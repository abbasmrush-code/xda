import { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Eye,
  FileDown,
  FileText,
  Pencil,
  Plus,
  Save,
  Share2,
  Trash2,
} from 'lucide-react';
import type {
  A4Page,
  ExamPaperData,
  ExamQuestion,
  ExamQuestionType,
  ShareTarget,
  StudyDocument,
} from '../types';
import {
  calculateTotalMarks,
  createQuestionByType,
  EXAM_QUESTION_TYPE_LABELS,
  formatExamPaperAsText,
  paginateExamPaper,
} from '../lib/examTemplate';
import { toArabicDigits } from '../lib/researchStructure';
import { buildExamWordDocxBlob } from '../lib/docxExport';
import { sanitizeFileName, schedulePrintAfterPaint, triggerDownload } from '../lib/shareFile';
import { ScienceTableExamEditor } from './ScienceTableExamEditor';

const QUESTION_TYPES: ExamQuestionType[] = [
  'fill_blank',
  'define',
  'two_branches',
  'true_false',
  'mcq',
];

interface ExamTemplateEditorProps {
  doc: StudyDocument;
  defaultEditing?: boolean;
  hideTopBar?: boolean;
  onChange: (doc: StudyDocument) => void;
  onBack: () => void;
  onSave: (doc: StudyDocument) => void;
  onDelete?: (id: string) => void;
  isExisting: boolean;
  onViewPdf: (doc: StudyDocument) => void;
  onExportPdf: (pages: A4Page[]) => void;
  onShare: (target: ShareTarget) => void;
}

const INLINE_INPUT_CLASS =
  'w-full rounded bg-transparent border border-dashed border-[#4a5328]/45 px-1.5 py-0.5 outline-none transition-colors focus:border-[#9e1b32] focus:border-solid focus:bg-[#fbf7f6]';

export function ExamTemplateEditor(props: ExamTemplateEditorProps) {
  if (props.doc.examTemplate?.layout === 'science_table') {
    return <ScienceTableExamEditor {...props} />;
  }
  return <StandardExamTemplateEditor {...props} />;
}

function StandardExamTemplateEditor({
  doc,
  defaultEditing = false,
  hideTopBar = false,
  onChange,
  onBack,
  onSave,
  onDelete,
  isExisting,
  onViewPdf,
  onExportPdf,
  onShare,
}: ExamTemplateEditorProps) {
  const exam = doc.examTemplate!;
  const [isEditing, setIsEditing] = useState<boolean>(defaultEditing);
  const [newQuestionType, setNewQuestionType] = useState<ExamQuestionType>('fill_blank');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  const pages = useMemo(() => paginateExamPaper(exam), [exam]);
  const totalMarks = useMemo(() => calculateTotalMarks(exam.questions), [exam.questions]);

  const commitExam = (nextExam: ExamPaperData) => {
    const templateLabel = doc.typeLabel || 'لغة عربية';
    const nextTitle =
      [nextExam.examTitle.trim(), nextExam.subject.trim()].filter(Boolean).join(' — ') ||
      templateLabel;
    onChange({
      ...doc,
      title: nextTitle,
      category: 'أسئلة امتحانات',
      typeLabel: templateLabel,
      content: formatExamPaperAsText(nextExam),
      examTemplate: nextExam,
      updatedAt: Date.now(),
      syncStatus: 'pending',
    });
  };

  const updateHeaderField = <K extends keyof ExamPaperData>(
    key: K,
    value: ExamPaperData[K]
  ) => {
    commitExam({ ...exam, [key]: value });
  };

  const updateQuestion = (id: string, patch: Partial<ExamQuestion>) => {
    commitExam({
      ...exam,
      questions: exam.questions.map((q) => (q.id === id ? { ...q, ...patch } : q)),
    });
  };

  const addQuestion = (type: ExamQuestionType = newQuestionType) => {
    commitExam({
      ...exam,
      questions: [...exam.questions, createQuestionByType(type)],
    });
  };

  const removeQuestion = (id: string) => {
    commitExam({
      ...exam,
      questions: exam.questions.filter((q) => q.id !== id),
    });
  };

  const moveQuestion = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= exam.questions.length) return;
    const copy = [...exam.questions];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    commitExam({ ...exam, questions: copy });
  };

  const updateItem = (q: ExamQuestion, idx: number, value: string) => {
    const nextItems = (q.items ?? []).map((it, i) => (i === idx ? value : it));
    updateQuestion(q.id, { items: nextItems });
  };

  const addItem = (q: ExamQuestion, defaultValue = '') => {
    updateQuestion(q.id, { items: [...(q.items ?? []), defaultValue] });
  };

  const removeItem = (q: ExamQuestion, idx: number) => {
    const nextItems = (q.items ?? []).filter((_, i) => i !== idx);
    updateQuestion(q.id, { items: nextItems.length > 0 ? nextItems : [''] });
  };

  const handleToggleEdit = () => {
    const next = !isEditing;
    setIsEditing(next);
    if (next) {
      window.setTimeout(() => titleInputRef.current?.focus(), 60);
    }
  };

  const handleShare = () => {
    onShare({ kind: 'document', doc });
  };

  const handleExportPdf = () => {
    onExportPdf(pages);
    schedulePrintAfterPaint();
  };

  return (
    <div className="space-y-4">
      {/* Compact Top Action Bar */}
      {!hideTopBar && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--outline-subtle)] pb-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-3.5 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-low)]"
          >
            <ArrowRight className="h-4 w-4" />
            <span>رجوع</span>
          </button>
          <div>
            <h2 className="text-sm font-extrabold sm:text-base">
              قالب أسئلة: {doc.typeLabel || 'لغة عربية'}
            </h2>
            <p className="text-[11px] font-bold text-[var(--on-surface-variant)]">
              مجموع الدرجات:{' '}
              <span className="text-[var(--primary)]">{toArabicDigits(totalMarks)}</span> درجة ·{' '}
              {toArabicDigits(pages.length)} {pages.length === 1 ? 'صفحة A4' : 'صفحات A4'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleShare}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-3 text-xs font-bold whitespace-nowrap text-[var(--primary)] hover:bg-[var(--surface-variant)]"
          >
            <Share2 className="h-4 w-4" />
            <span className="hidden sm:inline">مشاركة</span>
          </button>
          <button
            type="button"
            onClick={() => onViewPdf(doc)}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-3 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-low)]"
          >
            <Eye className="h-4 w-4" />
            <span className="hidden sm:inline">عرض PDF</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              const blob = await buildExamWordDocxBlob(doc);
              triggerDownload(blob, sanitizeFileName(doc.title || 'أسئلة امتحان', 'docx'));
            }}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-3 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-low)]"
          >
            <FileText className="h-4 w-4 text-[#1d5fa7]" />
            <span>Word (.docx)</span>
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-3 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-low)]"
          >
            <FileDown className="h-4 w-4" />
            <span>طباعة / PDF</span>
          </button>
          <button
            type="button"
            onClick={() => onSave(doc)}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 text-xs font-bold whitespace-nowrap text-[var(--on-primary)] hover:bg-[var(--primary-hover)]"
          >
            <Save className="h-4 w-4" />
            <span>حفظ القالب</span>
          </button>
        </div>
      </div>
      )}

      {/* Single Continuous Unified Exam Paper Sheet (Header -> Note -> Questions -> Teacher -> Footer) */}
      <div className="mx-auto w-full max-w-[820px]">
        <article
          dir="rtl"
          className="relative flex min-h-[960px] w-full flex-col justify-between rounded-sm border border-[#4a5328] bg-white px-5 pt-14 pb-8 text-[#111111] shadow-xl sm:px-12 sm:pt-12 sm:pb-10"
        >
          {/* Fixed Top-Left Pencil Edit Toggle Button */}
          <button
            type="button"
            onClick={handleToggleEdit}
            aria-pressed={isEditing}
            title={isEditing ? 'إنهاء التعديل وعرض الورقة النهائية' : 'تعديل القالب'}
            aria-label={isEditing ? 'إنهاء التعديل وعرض الورقة النهائية' : 'تعديل القالب'}
            className={`no-print absolute top-3 left-3 z-20 inline-flex h-10 w-10 items-center justify-center rounded-full shadow-lg ring-2 transition-transform hover:scale-105 ${
              isEditing
                ? 'bg-[#3f4a20] text-white ring-[#9e1b32]'
                : 'bg-[#9e1b32] text-white ring-white hover:bg-[#7d1426]'
            }`}
          >
            <Pencil className="h-4 w-4" />
          </button>

          <div>
            {/* 1. Unified 3-Column Header inside one continuous rounded olive frame */}
            <header className="grid grid-cols-1 items-center gap-3 rounded-2xl border-2 border-[#3f4a20] px-4 py-3 text-[13.5px] leading-[1.6] sm:grid-cols-3">
              {/* Right Column: Ministry, School Name, Grade */}
              <div className="space-y-1 text-right font-bold">
                {isEditing ? (
                  <>
                    <input
                      type="text"
                      dir="auto"
                      value={exam.ministryName ?? 'وزارة التربية'}
                      onChange={(e) => updateHeaderField('ministryName', e.target.value)}
                      placeholder="وزارة التربية"
                      className={`${INLINE_INPUT_CLASS} text-[13px] font-extrabold text-[#9e1b32]`}
                    />
                    <input
                      type="text"
                      dir="auto"
                      value={exam.schoolName}
                      onChange={(e) => updateHeaderField('schoolName', e.target.value)}
                      placeholder="اسم المدرسة"
                      className={`${INLINE_INPUT_CLASS} text-[13px] font-bold`}
                    />
                    <div className="flex items-center gap-1.5 text-[12.5px]">
                      <span className="w-10 shrink-0 text-[#9e1b32]">الصف:</span>
                      <input
                        type="text"
                        dir="auto"
                        value={exam.grade}
                        onChange={(e) => updateHeaderField('grade', e.target.value)}
                        placeholder="الصف"
                        className={INLINE_INPUT_CLASS}
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <p className="text-[13.5px] font-extrabold text-[#9e1b32]">
                      {exam.ministryName || 'وزارة التربية'}
                    </p>
                    <p dir="auto" className="text-[13px] leading-snug text-[#111111]">
                      {exam.schoolName || 'اسم المدرسة'}
                    </p>
                    <p className="text-[12.5px] text-[#222222]">
                      <span className="text-[#9e1b32]">الصف: </span>
                      <span dir="auto">{exam.grade || '—'}</span>
                    </p>
                  </>
                )}
              </div>

              {/* Center Column: Exam Title, Academic Year, Round */}
              <div className="space-y-1 border-y border-[#4a5328] py-2 text-center font-bold sm:border-x sm:border-y-0 sm:px-3 sm:py-0">
                {isEditing ? (
                  <>
                    <input
                      ref={titleInputRef}
                      type="text"
                      dir="auto"
                      value={exam.examTitle}
                      onChange={(e) => updateHeaderField('examTitle', e.target.value)}
                      placeholder="أسئلة الامتحان"
                      className={`${INLINE_INPUT_CLASS} text-center text-[15px] font-bold text-[#9e1b32]`}
                    />
                    <div className="flex items-center justify-center gap-1.5 text-[12px]">
                      <span className="shrink-0 font-bold text-[#3f4a20]">العام الدراسي:</span>
                      <input
                        type="text"
                        value={exam.academicYear}
                        onChange={(e) => updateHeaderField('academicYear', e.target.value)}
                        placeholder="٢٠٢٥ - ٢٠٢٦"
                        className={`${INLINE_INPUT_CLASS} max-w-[105px] text-center font-bold`}
                      />
                    </div>
                    <div className="flex items-center justify-center gap-1.5 text-[12px]">
                      <span className="shrink-0 font-bold text-[#3f4a20]">الدور:</span>
                      <select
                        value={exam.round}
                        onChange={(e) =>
                          updateHeaderField('round', e.target.value as 'الأول' | 'الثاني')
                        }
                        className={`${INLINE_INPUT_CLASS} max-w-[95px] text-center font-bold`}
                      >
                        <option value="الأول">الأول</option>
                        <option value="الثاني">الثاني</option>
                      </select>
                    </div>
                  </>
                ) : (
                  <>
                    <h1 dir="auto" className="text-[16px] font-bold leading-snug text-[#9e1b32]">
                      {exam.examTitle || 'أسئلة الامتحان'}
                    </h1>
                    <p className="text-[12.5px] text-[#222222]">
                      العام الدراسي: {exam.academicYear || '—'}
                    </p>
                    <p className="text-[12.5px] text-[#222222]">الدور: {exam.round}</p>
                  </>
                )}
              </div>

              {/* Left Column: Subject, Date, Time */}
              <div className="space-y-1 text-right text-[12.5px] font-bold sm:pr-1">
                {isEditing ? (
                  <>
                    <div className="flex items-center gap-1.5">
                      <span className="w-12 shrink-0 text-[#9e1b32]">المادة:</span>
                      <input
                        type="text"
                        dir="auto"
                        value={exam.subject}
                        onChange={(e) => updateHeaderField('subject', e.target.value)}
                        placeholder="المادة"
                        className={INLINE_INPUT_CLASS}
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-12 shrink-0 text-[#9e1b32]">التاريخ:</span>
                      <input
                        type="text"
                        dir="auto"
                        value={exam.examDate ?? ''}
                        onChange={(e) => updateHeaderField('examDate', e.target.value)}
                        placeholder="  /  / ٢٠٢٦"
                        className={INLINE_INPUT_CLASS}
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-12 shrink-0 text-[#9e1b32]">الوقت:</span>
                      <input
                        type="text"
                        dir="auto"
                        value={exam.duration}
                        onChange={(e) => updateHeaderField('duration', e.target.value)}
                        placeholder="الوقت"
                        className={INLINE_INPUT_CLASS}
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <p>
                      <span className="text-[#9e1b32]">المادة: </span>
                      <span dir="auto">{exam.subject || '—'}</span>
                    </p>
                    <p>
                      <span className="text-[#9e1b32]">التاريخ: </span>
                      <span dir="ltr" className="inline-block">
                        {exam.examDate?.trim() || '   /   /   '}
                      </span>
                    </p>
                    <p>
                      <span className="text-[#9e1b32]">الوقت: </span>
                      <span dir="auto">{exam.duration || '—'}</span>
                    </p>
                  </>
                )}
              </div>
            </header>

            {/* 2. Continuous Note Bar directly beneath the header */}
            {(isEditing || exam.note.trim()) && (
              <div className="mt-3 rounded-lg border border-[#4a5328] bg-[#f7f2f1] px-3 py-1.5 text-center text-[13.5px] font-bold text-[#2e1116]">
                {isEditing ? (
                  <input
                    type="text"
                    value={exam.note}
                    onChange={(e) => updateHeaderField('note', e.target.value)}
                    placeholder="ملاحظة: أجب عن خمسة أسئلة فقط..."
                    className={`${INLINE_INPUT_CLASS} text-center text-[13.5px] font-bold text-[#2e1116]`}
                  />
                ) : (
                  exam.note
                )}
              </div>
            )}

            {/* 3. Continuous Questions Flow — separated ONLY by thin horizontal olive lines */}
            <div className="mt-4">
              {exam.questions.length === 0 ? (
                <p className="py-10 text-center text-[15px] text-[#555555]">
                  لم تتم إضافة أسئلة بعد. {isEditing ? 'أضف سؤالاً من الشريط بالأسفل.' : 'اضغط أيقونة القلم أعلى اليسار للتعديل.'}
                </p>
              ) : (
                exam.questions.map((q, idx) => {
                  const qNum = toArabicDigits(idx + 1);
                  const cleanItems = (q.items ?? []).filter((item) => item.trim().length > 0);
                  const isLastQ = idx === exam.questions.length - 1;

                  return (
                    <section
                      key={q.id}
                      className={`py-3.5 ${!isLastQ ? 'border-b border-[#6e774a]' : ''}`}
                    >
                      {/* Question Prompt Line + Left Marks */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 flex-1 items-start gap-1.5 text-[15.5px] font-bold leading-[1.65]">
                          <span className="shrink-0 text-[#9e1b32]">س{qNum}/</span>
                          {isEditing ? (
                            <input
                              type="text"
                              dir="auto"
                              value={q.prompt}
                              onChange={(e) => updateQuestion(q.id, { prompt: e.target.value })}
                              placeholder="اكتب منطوق السؤال..."
                              className={`${INLINE_INPUT_CLASS} font-bold text-[#111111]`}
                            />
                          ) : (
                            <p dir="auto" className="flex-1 text-[#111111]">
                              {q.prompt}
                            </p>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-1 pt-0.5">
                          {isEditing ? (
                            <>
                              <label className="inline-flex items-center gap-0.5 text-[12px] font-bold text-[#9e1b32]">
                                <span>(</span>
                                <input
                                  type="number"
                                  min={0}
                                  max={200}
                                  value={q.marks}
                                  onChange={(e) =>
                                    updateQuestion(q.id, {
                                      marks: Math.max(0, Number(e.target.value) || 0),
                                    })
                                  }
                                  aria-label={`درجة السؤال ${idx + 1}`}
                                  className="font-mono-nums w-10 rounded border border-dashed border-[#9e1b32]/60 bg-[#fbf7f6] px-1 text-center text-[12px] font-bold text-[#9e1b32] outline-none focus:border-solid"
                                />
                                <span>درجة)</span>
                              </label>
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveQuestion(idx, -1)}
                                aria-label="تحريك لأعلى"
                                className="inline-flex h-6 w-6 items-center justify-center rounded text-[#3f4a20] hover:bg-[#edf0e4] disabled:opacity-30"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={isLastQ}
                                onClick={() => moveQuestion(idx, 1)}
                                aria-label="تحريك لأسفل"
                                className="inline-flex h-6 w-6 items-center justify-center rounded text-[#3f4a20] hover:bg-[#edf0e4] disabled:opacity-30"
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeQuestion(q.id)}
                                aria-label="حذف السؤال"
                                className="inline-flex h-6 w-6 items-center justify-center rounded text-[#b3261e] hover:bg-[#fbe8e6]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          ) : (
                            <span className="whitespace-nowrap text-[13.5px] font-bold text-[#9e1b32]">
                              ({toArabicDigits(q.marks)} درجة)
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Question Body by Type */}
                      {q.type === 'two_branches' ? (
                        <div className="mt-2 space-y-1.5 pr-6 text-[14.5px] leading-[1.7] text-[#1b1b1b]">
                          {isEditing ? (
                            <>
                              <div className="flex items-start gap-1.5">
                                <span className="mt-1 shrink-0 font-bold text-[#3f4a20]">أ)</span>
                                <textarea
                                  dir="auto"
                                  rows={2}
                                  value={q.branchA ?? ''}
                                  onChange={(e) => updateQuestion(q.id, { branchA: e.target.value })}
                                  placeholder="نص الفرع (أ)..."
                                  className={`${INLINE_INPUT_CLASS} resize-y text-[14px]`}
                                />
                              </div>
                              <div className="flex items-start gap-1.5">
                                <span className="mt-1 shrink-0 font-bold text-[#3f4a20]">ب)</span>
                                <textarea
                                  dir="auto"
                                  rows={2}
                                  value={q.branchB ?? ''}
                                  onChange={(e) => updateQuestion(q.id, { branchB: e.target.value })}
                                  placeholder="نص الفرع (ب)..."
                                  className={`${INLINE_INPUT_CLASS} resize-y text-[14px]`}
                                />
                              </div>
                            </>
                          ) : (
                            <>
                              {q.branchA?.trim() && (
                                <p dir="auto">
                                  <span className="ml-1.5 font-bold text-[#3f4a20]">أ)</span>
                                  {q.branchA}
                                </p>
                              )}
                              {q.branchB?.trim() && (
                                <p dir="auto">
                                  <span className="ml-1.5 font-bold text-[#3f4a20]">ب)</span>
                                  {q.branchB}
                                </p>
                              )}
                            </>
                          )}
                        </div>
                      ) : !isEditing && q.type === 'define' && q.defineLayout === 'inline' ? (
                        <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 pr-6 text-[14.5px] leading-[1.7] text-[#1b1b1b]">
                          {cleanItems.map((term, i) => (
                            <span key={i} dir="auto">
                              <span className="ml-1 font-bold text-[#3f4a20]">
                                {toArabicDigits(i + 1)}-
                              </span>
                              {term}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <div className="mt-2 space-y-1.5 pr-6 text-[14.5px] leading-[1.7] text-[#1b1b1b]">
                          {isEditing && q.type === 'define' && (
                            <div className="mb-1 flex items-center gap-2 text-[11px] font-bold text-[#4a5328]">
                              <span>العرض عند الطباعة:</span>
                              <button
                                type="button"
                                onClick={() => updateQuestion(q.id, { defineLayout: 'inline' })}
                                className={`underline-offset-2 ${
                                  q.defineLayout === 'inline' ? 'text-[#9e1b32] underline' : ''
                                }`}
                              >
                                سطر واحد
                              </button>
                              <span>/</span>
                              <button
                                type="button"
                                onClick={() => updateQuestion(q.id, { defineLayout: 'list' })}
                                className={`underline-offset-2 ${
                                  q.defineLayout !== 'inline' ? 'text-[#9e1b32] underline' : ''
                                }`}
                              >
                                قائمة
                              </button>
                            </div>
                          )}

                          {(isEditing ? q.items ?? [] : cleanItems).map((item, i) => (
                            <div key={i} className="flex items-start gap-1.5">
                              <span className="mt-0.5 shrink-0 font-bold text-[#3f4a20]">
                                {toArabicDigits(i + 1)}-
                              </span>
                              {isEditing ? (
                                <>
                                  <input
                                    type="text"
                                    dir="auto"
                                    value={item}
                                    onChange={(e) => updateItem(q, i, e.target.value)}
                                    placeholder={
                                      q.type === 'fill_blank'
                                        ? 'عبارة تحتوي على فراغ نقطي (.....)'
                                        : q.type === 'define'
                                          ? 'اسم المصطلح'
                                          : q.type === 'mcq'
                                            ? 'السؤال (خيار ١ / خيار ٢)'
                                            : 'العبارة'
                                    }
                                    className={`${INLINE_INPUT_CLASS} flex-1 text-[14px]`}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => removeItem(q, i)}
                                    aria-label="حذف البند"
                                    className="mt-1 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-[#b3261e] hover:bg-[#fbe8e6]"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </>
                              ) : (
                                <span dir="auto" className="flex-1">
                                  {item}
                                </span>
                              )}
                            </div>
                          ))}

                          {isEditing && (
                            <button
                              type="button"
                              onClick={() => addItem(q, '')}
                              className="inline-flex items-center gap-1 pt-0.5 text-[11px] font-bold text-[#9e1b32] hover:underline"
                            >
                              <Plus className="h-3 w-3" />
                              <span>إضافة بند</span>
                            </button>
                          )}
                        </div>
                      )}
                    </section>
                  );
                })
              )}

              {/* Always-visible '+' Add Question / Field Row (hidden in print) */}
              <div className="no-print mt-3 flex flex-wrap items-center justify-center gap-2 border-t border-dashed border-[#4a5328]/50 pt-3">
                <select
                  value={newQuestionType}
                  onChange={(e) => setNewQuestionType(e.target.value as ExamQuestionType)}
                  aria-label="نوع السؤال الجديد"
                  className="rounded-lg border border-[#4a5328]/50 bg-[#fbf7f6] px-2.5 py-1.5 text-xs font-bold text-[#111111] outline-none focus:border-[#9e1b32]"
                >
                  {QUESTION_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {EXAM_QUESTION_TYPE_LABELS[t]}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    if (!isEditing) setIsEditing(true);
                    addQuestion(newQuestionType);
                  }}
                  aria-label="إضافة سؤال أو حقل جديد"
                  title="إضافة حقل / سؤال"
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#9e1b32] px-3.5 text-xs font-bold text-white shadow-sm hover:bg-[#7d1426]"
                >
                  <Plus className="h-4 w-4" />
                  <span>إضافة سؤال / حقل</span>
                </button>
                <button
                  type="button"
                  onClick={handleToggleEdit}
                  aria-label={isEditing ? 'إنهاء التعديل' : 'تعديل القالب'}
                  title={isEditing ? 'إنهاء التعديل' : 'تعديل القالب'}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-3 text-xs font-bold transition-colors ${
                    isEditing
                      ? 'border-[#3f4a20] bg-[#3f4a20] text-white'
                      : 'border-[#9e1b32]/40 bg-white text-[#9e1b32] hover:bg-[#fbf7f6]'
                  }`}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>{isEditing ? 'إنهاء التعديل' : 'تعديل'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* 4 & 5. Continuous Footer (Teacher Signature + Closing Line + Page Number) */}
          <footer className="mt-8 pt-3">
            <div className="mb-3 flex justify-end">
              <div className="min-w-[200px] text-left text-[13.5px] font-bold text-[#1b1b1b]">
                <p className="text-[11.5px] text-[#9e1b32]">معلم/ة المادة</p>
                {isEditing ? (
                  <input
                    type="text"
                    value={exam.teacherName}
                    onChange={(e) => updateHeaderField('teacherName', e.target.value)}
                    placeholder="الأستاذ / ............"
                    className={`${INLINE_INPUT_CLASS} mt-0.5 text-left font-bold`}
                  />
                ) : (
                  <p>{exam.teacherName || '—'}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-3 items-center gap-2 border-t border-[#4a5328] pt-2.5 text-[13px] font-bold text-[#333333]">
              <span />
              <div className="text-center">
                {isEditing ? (
                  <input
                    type="text"
                    value={exam.closingText}
                    onChange={(e) => updateHeaderField('closingText', e.target.value)}
                    placeholder="تمنياتي لكم بالنجاح والتوفيق"
                    className={`${INLINE_INPUT_CLASS} text-center text-[13px] font-bold text-[#9e1b32]`}
                  />
                ) : (
                  <p className="text-[13.5px] text-[#9e1b32]">
                    {exam.closingText || 'تمنياتي لكم بالنجاح والتوفيق'}
                  </p>
                )}
              </div>
              <p className="text-left font-bold text-[#3f4a20]">
                {toArabicDigits(1)}/{toArabicDigits(Math.max(1, pages.length))}
              </p>
            </div>
          </footer>
        </article>

        {/* Subtle Delete Template Action Beneath the Sheet (if saved) */}
        {isExisting && onDelete && (
          <div className="mt-3 flex items-center justify-end">
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[var(--error-container)] px-3.5 text-xs font-bold text-[var(--on-error-container)]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>حذف هذا القالب</span>
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onDelete(doc.id)}
                  className="inline-flex min-h-[36px] items-center rounded-xl bg-[#b3261e] px-3.5 text-xs font-bold text-white"
                >
                  تأكيد الحذف
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="inline-flex min-h-[36px] items-center rounded-xl border border-[var(--outline-variant)] px-3 text-xs font-bold"
                >
                  إلغاء
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
