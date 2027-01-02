import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Eye,
  FileDown,
  FileText,
  Minus,
  Pencil,
  Save,
  Share2,
  Trash2,
} from 'lucide-react';
import type { A4Page, ShareTarget, StudyDocument } from '../types';
import { calculateTotalMarks, paginateExamPaper } from '../lib/examTemplate';
import { toArabicDigits } from '../lib/researchStructure';
import { buildExamWordDocxBlob } from '../lib/docxExport';
import { sanitizeFileName, schedulePrintAfterPaint, triggerDownload } from '../lib/shareFile';
import { A4SheetRenderer } from './A4SheetRenderer';
import { ExamTemplateEditor } from './ExamTemplateEditor';

const A4_WIDTH_PX = 794;
const A4_HEIGHT_PX = 1123;

interface ExamTemplateModalProps {
  doc: StudyDocument;
  isPreset: boolean;
  canDelete?: boolean;
  defaultEditing?: boolean;
  initialPreview?: boolean;
  isExisting: boolean;
  onChange: (doc: StudyDocument) => void;
  onClose: () => void;
  onSave: (doc: StudyDocument, templateName: string) => void | Promise<void>;
  onDelete?: (id: string) => void;
  onExportPdf: (pages: A4Page[]) => void;
  onShare: (target: ShareTarget) => void;
}

export function ExamTemplateModal({
  doc,
  isPreset,
  canDelete = !isPreset,
  defaultEditing = true,
  initialPreview = false,
  isExisting,
  onChange,
  onClose,
  onSave,
  onDelete,
  onExportPdf,
  onShare,
}: ExamTemplateModalProps) {
  const [previewMode, setPreviewMode] = useState<boolean>(initialPreview);
  const [templateName, setTemplateName] = useState<string>(doc.typeLabel || doc.title || 'قالب أسئلة');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const [fitScale, setFitScale] = useState(0.5);

  const exam = doc.examTemplate!;
  const pages = useMemo(() => paginateExamPaper(exam), [exam]);
  const totalMarks = useMemo(() => calculateTotalMarks(exam.questions), [exam.questions]);

  useEffect(() => {
    setTemplateName(doc.typeLabel || doc.title || 'قالب أسئلة');
  }, [doc.id, doc.typeLabel]);

  useEffect(() => {
    if (!previewMode) return;
    const updateScale = () => {
      const w = previewContainerRef.current?.clientWidth ?? window.innerWidth;
      const available = Math.max(260, w - 24);
      setFitScale(Math.min(0.95, Math.max(0.32, available / A4_WIDTH_PX)));
    };
    updateScale();
    window.addEventListener('resize', updateScale);
    return () => window.removeEventListener('resize', updateScale);
  }, [previewMode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  const handleSave = () => {
    const cleanName = templateName.trim() || doc.typeLabel || 'قالب أسئلة';
    const nextDoc: StudyDocument = {
      ...doc,
      typeLabel: cleanName,
      title: isPreset
        ? cleanName
        : [exam.examTitle.trim(), exam.subject.trim()].filter(Boolean).join(' — ') || cleanName,
      updatedAt: Date.now(),
      syncStatus: 'pending',
    };
    void onSave(nextDoc, cleanName);
  };

  const handleDocxDownload = async () => {
    const cleanName = templateName.trim() || doc.title || 'أسئلة امتحان';
    const blob = await buildExamWordDocxBlob({
      title: cleanName,
      content: doc.content,
      examTemplate: doc.examTemplate,
    });
    triggerDownload(blob, sanitizeFileName(cleanName, 'docx'));
  };

  const handlePrintPdf = () => {
    onExportPdf(pages);
    schedulePrintAfterPaint();
  };

  const scaledW = Math.round(A4_WIDTH_PX * fitScale);
  const scaledH = Math.round(A4_HEIGHT_PX * fitScale);

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label={`قالب الأسئلة: ${templateName}`}
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#061613]/65 p-2 backdrop-blur-sm sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="klt-fade-up flex max-h-[94vh] w-full max-w-[920px] flex-col overflow-hidden rounded-[26px] border border-[var(--outline-subtle)] bg-[var(--surface)] text-[var(--on-surface)] shadow-2xl">
        {/* Sticky Modal Header & Toolbar */}
        <div className="shrink-0 space-y-2.5 border-b border-[var(--outline-subtle)] bg-[var(--surface-card)] px-3.5 py-3 sm:px-5">
          {/* Row 1: Editable Template Name + Minus (–) Close Button */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <span
                className="h-3.5 w-3.5 shrink-0 rounded-full bg-[#9F1239] shadow-xs"
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                {previewMode ? (
                  <h2 className="truncate text-[15px] font-black text-[var(--on-surface)] sm:text-base">
                    معاينة: {templateName}
                  </h2>
                ) : (
                  <label className="flex items-center gap-2">
                    <span className="sr-only">اسم القالب</span>
                    <input
                      type="text"
                      dir="auto"
                      value={templateName}
                      onChange={(e) => {
                        const nextName = e.target.value;
                        setTemplateName(nextName);
                        onChange({
                          ...doc,
                          typeLabel: nextName,
                          updatedAt: Date.now(),
                          syncStatus: 'pending',
                        });
                      }}
                      placeholder="اسم القالب..."
                      className="w-full max-w-[320px] rounded-xl border border-dashed border-[#9F1239]/50 bg-[var(--surface-low)] px-3 py-1 text-sm font-black text-[var(--on-surface)] outline-none transition-colors focus:border-solid focus:border-[#9F1239] focus:bg-[var(--surface-card)]"
                    />
                  </label>
                )}
                <p className="mt-0.5 text-[11px] font-bold text-[var(--on-surface-variant)]">
                  {exam.layout === 'science_table'
                    ? `${toArabicDigits((exam.tableRows ?? []).length)} صفوف في الجدول`
                    : `مجموع الدرجات: ${toArabicDigits(totalMarks)} درجة`}{' '}
                  · {toArabicDigits(pages.length)} {pages.length === 1 ? 'صفحة A4' : 'صفحات A4'}
                  {isPreset ? ' · قالب قابل للتعديل والحفظ' : ''}
                </p>
              </div>
            </div>

            {/* Prominent Minus (–) Close Button in Top Corner */}
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق نافذة القالب"
              title="إغلاق (–)"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#9F1239] text-white shadow-md transition-all hover:scale-105 hover:bg-[#881337] active:scale-95"
            >
              <Minus className="h-5 w-5" strokeWidth={2.8} />
            </button>
          </div>

          {/* Row 2: Action Toolbar (Preview Eye, Save Changes, Word, PDF, Share) */}
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Save Changes Button */}
            <button
              type="button"
              onClick={handleSave}
              className="klt-btn-primary inline-flex min-h-[38px] items-center gap-1.5 px-4 text-xs font-black whitespace-nowrap"
            >
              <Save className="h-4 w-4" strokeWidth={2} />
              <span>حفظ التعديلات</span>
            </button>

            {/* Eye Preview / Back to Edit Toggle */}
            <button
              type="button"
              onClick={() => setPreviewMode((prev) => !prev)}
              aria-pressed={previewMode}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-3.5 text-xs font-black whitespace-nowrap transition-colors ${
                previewMode
                  ? 'bg-[#9F1239] text-white shadow-sm hover:bg-[#881337]'
                  : 'border border-[#9F1239]/35 bg-[#9F1239]/10 text-[#9F1239] hover:bg-[#9F1239]/20 dark:border-rose-400/35 dark:bg-rose-500/15 dark:text-rose-200 dark:hover:bg-rose-500/25'
              }`}
            >
              {previewMode ? (
                <>
                  <Pencil className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>رجوع إلى التعديل</span>
                </>
              ) : (
                <>
                  <Eye className="h-4 w-4" strokeWidth={2} />
                  <span>معاينة</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => void handleDocxDownload()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[var(--outline-subtle)] bg-[var(--surface-low)] px-3 text-xs font-bold whitespace-nowrap text-[var(--on-surface)] transition-colors hover:bg-[var(--surface-container)]"
            >
              <FileText className="h-4 w-4 text-[#1d5fa7] dark:text-sky-300" strokeWidth={1.9} />
              <span>Word (.docx)</span>
            </button>

            <button
              type="button"
              onClick={handlePrintPdf}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[var(--outline-subtle)] bg-[var(--surface-low)] px-3 text-xs font-bold whitespace-nowrap text-[var(--on-surface)] transition-colors hover:bg-[var(--surface-container)]"
            >
              <FileDown className="h-4 w-4" strokeWidth={1.9} />
              <span>PDF / طباعة</span>
            </button>

            <button
              type="button"
              onClick={() => onShare({ kind: 'document', doc: { ...doc, typeLabel: templateName.trim() || doc.typeLabel } })}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[var(--outline-subtle)] bg-[var(--surface-low)] px-3 text-xs font-bold whitespace-nowrap text-[var(--primary)] transition-colors hover:bg-[var(--primary-soft)]"
            >
              <Share2 className="h-4 w-4" strokeWidth={1.9} />
              <span>مشاركة</span>
            </button>
          </div>
        </div>

        {/* Scrollable Modal Body: Edit Mode vs Instant A4 Print Preview */}
        <div
          ref={previewContainerRef}
          className="flex-1 overflow-y-auto overscroll-contain bg-[var(--surface)] px-2.5 py-4 sm:px-5"
        >
          {previewMode ? (
            <div className="flex flex-col items-center gap-5 pb-4">
              <p className="rounded-full bg-[var(--surface-card)] px-4 py-1.5 text-center text-[11px] font-bold text-[var(--on-surface-variant)] shadow-xs">
                معاينة فورية مطابقة لشكل الورقة عند الطباعة والتصدير ({toArabicDigits(Math.round(fitScale * 100))}%)
              </p>
              {pages.map((page) => (
                <div
                  key={`modal_preview_${page.pageNumber}`}
                  className="overflow-hidden rounded-sm shadow-xl"
                  style={{ width: `${scaledW}px`, height: `${scaledH}px` }}
                >
                  <div
                    style={{
                      width: `${A4_WIDTH_PX}px`,
                      height: `${A4_HEIGHT_PX}px`,
                      transform: `scale(${fitScale})`,
                      transformOrigin: 'top right',
                    }}
                  >
                    <A4SheetRenderer page={page} />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="pb-4">
              <ExamTemplateEditor
                doc={{ ...doc, typeLabel: templateName }}
                defaultEditing={defaultEditing}
                hideTopBar
                onChange={onChange}
                onBack={onClose}
                onSave={() => handleSave()}
                onDelete={undefined}
                isExisting={false}
                onViewPdf={() => setPreviewMode(true)}
                onExportPdf={onExportPdf}
                onShare={onShare}
              />

              {/* Delete action for saved non-builtin docs & user-created templates */}
              {canDelete && isExisting && onDelete && (
                <div className="mx-auto mt-3 flex max-w-[820px] items-center justify-end">
                  {!confirmDelete ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[var(--status-red-bg)] px-4 text-xs font-bold text-[var(--status-red)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>حذف هذا القالب</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onDelete(doc.id)}
                        className="inline-flex min-h-[36px] items-center rounded-full bg-[#b3261e] px-4 text-xs font-bold text-white"
                      >
                        تأكيد الحذف
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="inline-flex min-h-[36px] items-center rounded-full border border-[var(--outline-variant)] px-4 text-xs font-bold"
                      >
                        إلغاء
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
