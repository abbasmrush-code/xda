import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Eraser,
  Eye,
  FileDown,
  FileText,
  Pencil,
  Plus,
  Save,
  Share2,
  Trash2,
} from 'lucide-react';
import type { A4Page, ExamPaperData, ExamTableRow, ShareTarget, StudyDocument } from '../types';
import {
  createScienceTableRow,
  formatExamPaperAsText,
  paginateExamPaper,
} from '../lib/examTemplate';
import { buildExamWordDocxBlob } from '../lib/docxExport';
import { toArabicDigits } from '../lib/researchStructure';
import { sanitizeFileName, schedulePrintAfterPaint, triggerDownload } from '../lib/shareFile';
import { AtomEmblem, BottomScienceDivider, MicroscopeEmblem } from './ScienceDecorIcons';

interface ScienceTableExamEditorProps {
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

const INPUT_CLASS =
  'w-full rounded bg-[#f4fbfc] border border-dashed border-[#0d6b7c]/55 px-1.5 py-0.5 outline-none transition-colors focus:border-[#d9a423] focus:border-solid focus:bg-white';

export function ScienceTableExamEditor({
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
}: ScienceTableExamEditorProps) {
  const exam = doc.examTemplate!;
  const tableHeaders = exam.tableHeaders ?? { index: 'ت', question: 'السؤال', answer: 'الإجابة' };
  const rows = exam.tableRows ?? [];

  // Independent edit toggles for Header, Table/Fields, and Footer
  const [editHeader, setEditHeader] = useState(defaultEditing);
  const [editBody, setEditBody] = useState(defaultEditing);
  const [editFooter, setEditFooter] = useState(defaultEditing);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const pages = useMemo(() => paginateExamPaper(exam), [exam]);

  const commitExam = (nextExam: ExamPaperData) => {
    const templateLabel = doc.typeLabel || 'قالب علوم اسئلة ابتدائية';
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

  const updateField = <K extends keyof ExamPaperData>(key: K, value: ExamPaperData[K]) => {
    commitExam({ ...exam, [key]: value });
  };

  const updateHeaderLabel = (key: 'index' | 'question' | 'answer', value: string) => {
    commitExam({
      ...exam,
      tableHeaders: { ...tableHeaders, [key]: value },
    });
  };

  const updateRow = (id: string, patch: Partial<ExamTableRow>) => {
    commitExam({
      ...exam,
      tableRows: rows.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    });
  };

  const addRow = () => {
    commitExam({
      ...exam,
      tableRows: [...rows, createScienceTableRow()],
    });
  };

  const removeRow = (id: string) => {
    commitExam({
      ...exam,
      tableRows: rows.filter((r) => r.id !== id),
    });
  };

  const moveRow = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= rows.length) return;
    const copy = [...rows];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    commitExam({ ...exam, tableRows: copy });
  };

  const clearAllCells = () => {
    commitExam({
      ...exam,
      tableRows: rows.map((r) => ({ ...r, question: '', answer: '' })),
    });
  };

  const handleExportWord = async () => {
    const blob = await buildExamWordDocxBlob(doc);
    triggerDownload(blob, sanitizeFileName(doc.title || 'قالب علوم اسئلة ابتدائية', 'docx'));
  };

  const handleExportPdf = () => {
    onExportPdf(pages);
    schedulePrintAfterPaint();
  };

  return (
    <div className="space-y-4">
      {/* Top Action Bar */}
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
              {doc.typeLabel || 'قالب علوم اسئلة ابتدائية'}
            </h2>
            <p className="text-[11px] font-bold text-[var(--on-surface-variant)]">
              <span className="font-mono-nums text-[#0b6575]">{toArabicDigits(rows.length)}</span>{' '}
              صفوف في الجدول ·{' '}
              <span className="font-mono-nums">{toArabicDigits(pages.length)}</span>{' '}
              {pages.length === 1 ? 'صفحة A4' : 'صفحات A4'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onShare({ kind: 'document', doc })}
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
            onClick={() => void handleExportWord()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#0b6575]/40 bg-[#f0f9fa] px-3 text-xs font-bold whitespace-nowrap text-[#0b6575] hover:bg-[#e1f3f5]"
          >
            <FileText className="h-4 w-4" />
            <span>Word (.docx)</span>
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-3 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-low)]"
          >
            <FileDown className="h-4 w-4" />
            <span>PDF / طباعة</span>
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

      {/* Independent Section Edit Toggles */}
      <div className="no-print mx-auto flex max-w-[820px] flex-wrap items-center justify-center gap-2 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-2.5">
        <button
          type="button"
          onClick={() => setEditHeader((v) => !v)}
          aria-pressed={editHeader}
          className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition-colors ${
            editHeader
              ? 'bg-[#0b6575] text-white shadow-sm'
              : 'bg-[var(--surface-low)] text-[var(--on-surface)] hover:bg-[var(--surface-container)]'
          }`}
        >
          <Pencil className="h-3.5 w-3.5" />
          <span>{editHeader ? 'إنهاء تعديل الترويسة' : 'تعديل الترويسة'}</span>
        </button>

        <button
          type="button"
          onClick={() => setEditBody((v) => !v)}
          aria-pressed={editBody}
          className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition-colors ${
            editBody
              ? 'bg-[#c89116] text-white shadow-sm'
              : 'bg-[var(--surface-low)] text-[var(--on-surface)] hover:bg-[var(--surface-container)]'
          }`}
        >
          <Pencil className="h-3.5 w-3.5" />
          <span>{editBody ? 'إنهاء تعديل الجدول' : 'تعديل الجدول'}</span>
        </button>

        <button
          type="button"
          onClick={() => setEditFooter((v) => !v)}
          aria-pressed={editFooter}
          className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition-colors ${
            editFooter
              ? 'bg-[#0b6575] text-white shadow-sm'
              : 'bg-[var(--surface-low)] text-[var(--on-surface)] hover:bg-[var(--surface-container)]'
          }`}
        >
          <Pencil className="h-3.5 w-3.5" />
          <span>{editFooter ? 'إنهاء تعديل التذييل' : 'تعديل التذييل'}</span>
        </button>
      </div>

      {/* Teal & Gold Science Table Sheet */}
      <div className="mx-auto w-full max-w-[820px]">
        <article
          dir="rtl"
          className="relative flex w-full flex-col justify-between rounded-[26px] border-[4px] border-[#0d6b7c] bg-white px-3.5 pt-14 pb-4 text-[#111111] shadow-xl outline outline-2 outline-offset-[-7px] outline-[#d9a423] sm:px-6 sm:pt-12 sm:pb-6"
        >
          {/* Floating Top-Left Pencil Edit Toggle Button */}
          <button
            type="button"
            onClick={() => {
              const next = !(editHeader && editBody && editFooter);
              setEditHeader(next);
              setEditBody(next);
              setEditFooter(next);
            }}
            aria-pressed={editHeader || editBody || editFooter}
            title={
              editHeader && editBody && editFooter
                ? 'إنهاء تعديل القالب'
                : 'تعديل القالب بالكامل'
            }
            aria-label={
              editHeader && editBody && editFooter
                ? 'إنهاء تعديل القالب'
                : 'تعديل القالب بالكامل'
            }
            className={`no-print absolute top-3.5 left-3.5 z-20 inline-flex h-10 w-10 items-center justify-center rounded-full shadow-lg ring-2 transition-transform hover:scale-105 ${
              editHeader || editBody || editFooter
                ? 'bg-[#c89116] text-white ring-[#0b6575]'
                : 'bg-[#0b6575] text-white ring-white hover:bg-[#095360]'
            }`}
          >
            <Pencil className="h-4 w-4" />
          </button>

          {/* 1. HEADER SECTION (independently editable) */}
          <header
            className={`relative mb-3 grid grid-cols-1 items-center gap-3 rounded-xl p-2 transition-colors sm:grid-cols-[1fr_1.45fr_1fr] ${
              editHeader ? 'bg-[#f4fbfc] ring-2 ring-[#0d6b7c]/40' : ''
            }`}
          >
            {/* Right: الإدارة / مدرسة + Atom */}
            <div className="flex flex-col items-start gap-1 text-right text-[13px] font-extrabold">
              <span>إدارة</span>
              {editHeader ? (
                <input
                  type="text"
                  dir="auto"
                  value={exam.schoolName}
                  onChange={(e) => updateField('schoolName', e.target.value)}
                  placeholder="اسم المدرسة"
                  className={`${INPUT_CLASS} text-[13px] font-bold text-[#0b6575]`}
                />
              ) : (
                <p dir="auto" className="text-[13px] font-bold text-[#0b6575]">
                  {exam.schoolName || 'مدرسة ....................'}
                </p>
              )}
              <div className="pt-0.5 pr-1">
                <AtomEmblem className="h-11 w-11 sm:h-12 sm:w-12" />
              </div>
            </div>

            {/* Center: جمهورية العراق / العنوان / العام / الدور */}
            <div className="space-y-1 text-center font-extrabold">
              {editHeader ? (
                <>
                  <input
                    type="text"
                    dir="auto"
                    value={exam.ministryName ?? 'جمهورية العراق'}
                    onChange={(e) => updateField('ministryName', e.target.value)}
                    placeholder="جمهورية العراق"
                    className={`${INPUT_CLASS} text-center text-[13.5px]`}
                  />
                  <input
                    type="text"
                    dir="auto"
                    value={exam.examTitle}
                    onChange={(e) => updateField('examTitle', e.target.value)}
                    placeholder="أسئلة امتحانات نصف السنة"
                    className={`${INPUT_CLASS} text-center text-[15px] text-[#0b6575]`}
                  />
                  <div className="flex items-center justify-center gap-1.5 text-[12px]">
                    <span className="shrink-0">للعام الدراسي</span>
                    <input
                      type="text"
                      value={exam.academicYear}
                      onChange={(e) => updateField('academicYear', e.target.value)}
                      placeholder="٢٠٢٦ - ٢٠٢٧"
                      className={`${INPUT_CLASS} max-w-[115px] text-center`}
                    />
                  </div>
                  <div className="flex items-center justify-center gap-1.5 text-[12px]">
                    <span className="shrink-0">الدور</span>
                    <select
                      value={exam.round}
                      onChange={(e) =>
                        updateField('round', e.target.value as 'الأول' | 'الثاني')
                      }
                      className={`${INPUT_CLASS} max-w-[95px] text-center`}
                    >
                      <option value="الأول">الأول</option>
                      <option value="الثاني">الثاني</option>
                    </select>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-[14px]">{exam.ministryName || 'جمهورية العراق'}</p>
                  <h1 dir="auto" className="text-[16px] text-[#0b6575]">
                    {exam.examTitle || 'أسئلة امتحانات نصف السنة'}
                  </h1>
                  <p className="text-[13px]">
                    للعام الدراسي {exam.academicYear || '٢٠٢٦ - ٢٠٢٧'}
                  </p>
                  <p className="text-[13px]">الدور {exam.round || 'الأول'}</p>
                </>
              )}
            </div>

            {/* Left: الصف / المادة + Microscope */}
            <div className="flex flex-col items-end gap-1 text-left text-[12.5px] font-extrabold sm:items-end">
              {editHeader ? (
                <div className="w-full space-y-1">
                  <div className="flex items-center gap-1.5">
                    <span className="w-12 shrink-0 text-right text-[#0b6575]">الصف:</span>
                    <input
                      type="text"
                      dir="auto"
                      value={exam.grade}
                      onChange={(e) => updateField('grade', e.target.value)}
                      placeholder="الثاني ابتدائي"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-12 shrink-0 text-right text-[#0b6575]">المادة:</span>
                    <input
                      type="text"
                      dir="auto"
                      value={exam.subject}
                      onChange={(e) => updateField('subject', e.target.value)}
                      placeholder="العلوم"
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
              ) : (
                <>
                  <p>
                    <span className="text-[#0b6575]">الصف : </span>
                    <span dir="auto">{exam.grade || '—'}</span>
                  </p>
                  <p>
                    <span className="text-[#0b6575]">المادة : </span>
                    <span dir="auto">{exam.subject || '—'}</span>
                  </p>
                </>
              )}
              <div className="pt-0.5 pl-1">
                <MicroscopeEmblem className="h-12 w-12 sm:h-14 sm:w-14" />
              </div>
            </div>
          </header>

          {/* 2. TABLE SECTION (independently editable headers & rows) */}
          <div
            className={`overflow-x-auto rounded-lg transition-shadow ${
              editBody ? 'ring-2 ring-[#c89116]/60' : ''
            }`}
          >
            <table className="w-full border-collapse border-2 border-[#0d6b7c] text-[13px]">
              <thead>
                <tr className="text-white">
                  <th
                    className="w-[46px] border border-[#0b6575] px-1.5 py-2 text-center font-extrabold"
                    style={{ background: 'linear-gradient(180deg, #a7921b 0%, #867715 100%)' }}
                  >
                    {editBody ? (
                      <input
                        type="text"
                        value={tableHeaders.index}
                        onChange={(e) => updateHeaderLabel('index', e.target.value)}
                        aria-label="عنوان عمود الترقيم"
                        className="w-full rounded bg-white/20 px-1 text-center text-xs font-extrabold text-white placeholder:text-white/70 outline-none focus:bg-white/30"
                      />
                    ) : (
                      tableHeaders.index
                    )}
                  </th>
                  <th
                    className="w-[46%] border border-[#0b6575] px-2.5 py-2 text-center font-extrabold"
                    style={{ background: 'linear-gradient(180deg, #e0b22e 0%, #c89116 100%)' }}
                  >
                    {editBody ? (
                      <input
                        type="text"
                        value={tableHeaders.question}
                        onChange={(e) => updateHeaderLabel('question', e.target.value)}
                        aria-label="عنوان عمود السؤال"
                        className="w-full rounded bg-white/20 px-2 text-center text-xs font-extrabold text-white placeholder:text-white/70 outline-none focus:bg-white/30"
                      />
                    ) : (
                      tableHeaders.question
                    )}
                  </th>
                  <th
                    className="w-[46%] border border-[#0b6575] px-2.5 py-2 text-center font-extrabold"
                    style={{ background: 'linear-gradient(180deg, #0d7a8b 0%, #095967 100%)' }}
                  >
                    {editBody ? (
                      <input
                        type="text"
                        value={tableHeaders.answer}
                        onChange={(e) => updateHeaderLabel('answer', e.target.value)}
                        aria-label="عنوان عمود الإجابة"
                        className="w-full rounded bg-white/20 px-2 text-center text-xs font-extrabold text-white placeholder:text-white/70 outline-none focus:bg-white/30"
                      />
                    ) : (
                      tableHeaders.answer
                    )}
                  </th>
                  {editBody && (
                    <th
                      className="no-print w-[82px] border border-[#0b6575] px-1 py-2 text-center text-[11px] font-bold"
                      style={{ background: '#0b6575' }}
                    >
                      إجراءات
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => (
                  <tr key={row.id} className={idx % 2 === 1 ? 'bg-[#f4fafa]' : 'bg-white'}>
                    <td
                      className="border border-[#a8c2c7] px-1 py-1.5 text-center font-bold text-[#0b6575]"
                      style={{ height: '32px' }}
                    >
                      {toArabicDigits(idx + 1)}
                    </td>
                    <td className="border border-[#a8c2c7] px-2 py-1 align-middle" style={{ height: '32px' }}>
                      {editBody ? (
                        <input
                          type="text"
                          dir="auto"
                          value={row.question}
                          onChange={(e) => updateRow(row.id, { question: e.target.value })}
                          placeholder={`السؤال ${toArabicDigits(idx + 1)}...`}
                          className="w-full bg-transparent text-right text-[13px] text-[#111111] outline-none placeholder:text-[#8aa2a8] focus:bg-[#fffbef]"
                        />
                      ) : (
                        <span dir="auto" className="block min-h-[20px] text-right text-[#111111]">
                          {row.question}
                        </span>
                      )}
                    </td>
                    <td className="border border-[#a8c2c7] px-2 py-1 align-middle" style={{ height: '32px' }}>
                      {editBody ? (
                        <input
                          type="text"
                          dir="auto"
                          value={row.answer}
                          onChange={(e) => updateRow(row.id, { answer: e.target.value })}
                          placeholder={`الإجابة ${toArabicDigits(idx + 1)}...`}
                          className="w-full bg-transparent text-right text-[13px] text-[#111111] outline-none placeholder:text-[#8aa2a8] focus:bg-[#eef9fa]"
                        />
                      ) : (
                        <span dir="auto" className="block min-h-[20px] text-right text-[#111111]">
                          {row.answer}
                        </span>
                      )}
                    </td>
                    {editBody && (
                      <td className="no-print border border-[#a8c2c7] px-1 py-1 text-center">
                        <div className="inline-flex items-center justify-center gap-0.5">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveRow(idx, -1)}
                            aria-label={`تحريك الصف ${idx + 1} لأعلى`}
                            className="inline-flex h-6 w-6 items-center justify-center rounded text-[#0b6575] hover:bg-[#e1f3f5] disabled:opacity-30"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === rows.length - 1}
                            onClick={() => moveRow(idx, 1)}
                            aria-label={`تحريك الصف ${idx + 1} لأسفل`}
                            className="inline-flex h-6 w-6 items-center justify-center rounded text-[#0b6575] hover:bg-[#e1f3f5] disabled:opacity-30"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeRow(row.id)}
                            aria-label={`حذف الصف ${idx + 1}`}
                            className="inline-flex h-6 w-6 items-center justify-center rounded text-[#b3261e] hover:bg-[#fbe8e6]"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Always-visible '+' button to add table rows/fields */}
          <div className="no-print mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setEditBody(true);
                addRow();
              }}
              aria-label="إضافة حقل أو صف جديد"
              title="إضافة حقل / صف"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#0b6575] px-3.5 text-xs font-bold text-white shadow-sm hover:bg-[#095360]"
            >
              <Plus className="h-4 w-4" />
              <span>إضافة حقل / صف</span>
            </button>
            {editBody && (
              <button
                type="button"
                onClick={clearAllCells}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#b3261e]/35 bg-[#fbe8e6]/60 px-3 text-xs font-bold text-[#b3261e] hover:bg-[#fbe8e6]"
              >
                <Eraser className="h-3.5 w-3.5" />
                <span>تفريغ جميع الخلايا</span>
              </button>
            )}
          </div>

          {/* 3. FOOTER SECTION (independently editable) */}
          <footer
            className={`mt-3 rounded-xl px-2 pt-2 pb-1 transition-colors ${
              editFooter ? 'bg-[#f4fbfc] ring-2 ring-[#0d6b7c]/40' : ''
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] font-bold">
              <div className="min-w-[180px] flex-1">
                {editFooter ? (
                  <input
                    type="text"
                    dir="auto"
                    value={exam.closingText}
                    onChange={(e) => updateField('closingText', e.target.value)}
                    placeholder="عبارة الختام (مثلاً: تمنياتي لكم بالنجاح)"
                    className={`${INPUT_CLASS} text-[#0b6575]`}
                  />
                ) : (
                  <span className="text-[#0b6575]">{exam.closingText}</span>
                )}
              </div>

              <div className="min-w-[180px] flex-1 text-left">
                {editFooter ? (
                  <input
                    type="text"
                    dir="auto"
                    value={exam.teacherName}
                    onChange={(e) => updateField('teacherName', e.target.value)}
                    placeholder="اسم معلم/ة المادة"
                    className={`${INPUT_CLASS} text-left text-[#111111]`}
                  />
                ) : (
                  <span className="text-[#111111]">{exam.teacherName}</span>
                )}
              </div>

              <span className="font-mono-nums shrink-0 text-[#867715]">
                {toArabicDigits(1)}/{toArabicDigits(Math.max(1, pages.length))}
              </span>
            </div>

            <BottomScienceDivider />
          </footer>
        </article>

        {/* Delete saved template button */}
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
