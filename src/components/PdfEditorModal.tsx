import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Download,
  FilePlus2,
  Printer,
  RotateCw,
  Share2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { degrees, PDFDocument } from 'pdf-lib';
import type { ShareTarget } from '../types';
import { openPdfDocument } from '../lib/pdfReader';
import { printPdfBytes } from '../lib/shareFile';
import { PdfPageCanvas } from './PdfPageCanvas';

interface SourcePdf {
  id: string;
  name: string;
  bytes: Uint8Array;
}

interface EditablePageItem {
  id: string;
  sourceId: string | 'blank';
  sourceName: string;
  sourcePageIndex: number; // 0-based
  rotation: number; // 0, 90, 180, 270
}

interface PdfEditorModalProps {
  open: boolean;
  onClose: () => void;
  onShare: (target: ShareTarget) => void;
  onNotify: (message: string) => void;
}

export function PdfEditorModal({ open, onClose, onShare, onNotify }: PdfEditorModalProps) {
  const [sources, setSources] = useState<SourcePdf[]>([]);
  const [pages, setPages] = useState<EditablePageItem[]>([]);
  const [docTitle, setDocTitle] = useState('');
  const [docAuthor, setDocAuthor] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<PDFDocumentProxy | null>(null);
  const [previewWidth, setPreviewWidth] = useState<number>(520);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const previewDocRef = useRef<PDFDocumentProxy | null>(null);
  previewDocRef.current = previewDoc;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    const el = previewContainerRef.current;
    if (!el) return;
    const update = () => {
      if (el.clientWidth > 0) setPreviewWidth(el.clientWidth);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, pages.length, previewDoc]);

  useEffect(() => {
    return () => {
      if (previewDocRef.current) {
        void previewDocRef.current.cleanup().catch(() => {});
        previewDocRef.current = null;
      }
    };
  }, []);

  if (!open) return null;

  const appendPdfFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setErrorMsg('يرجى اختيار ملف بصيغة PDF فقط.');
      return;
    }
    setErrorMsg(null);
    setIsBusy(true);
    try {
      const arrayBuf = await file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);
      const pdf = await PDFDocument.load(bytes);
      const count = pdf.getPageCount();
      const sourceId = `src_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

      setSources((prev) => [...prev, { id: sourceId, name: file.name, bytes }]);
      setPages((prev) => [
        ...prev,
        ...Array.from({ length: count }, (_, idx) => ({
          id: `pg_${sourceId}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
          sourceId,
          sourceName: file.name,
          sourcePageIndex: idx,
          rotation: 0,
        })),
      ]);

      if (!docTitle) {
        setDocTitle(file.name.replace(/\.pdf$/i, ''));
      }
      onNotify(`تم تحميل ${count} صفحة من ${file.name}.`);
    } catch {
      setErrorMsg('تعذّر قراءة ملف PDF. تأكد أنه غير محمي بكلمة مرور.');
    } finally {
      setIsBusy(false);
    }
  };

  const rotatePage = (id: string) => {
    setPages((prev) =>
      prev.map((p) => (p.id === id ? { ...p, rotation: (p.rotation + 90) % 360 } : p))
    );
  };

  const movePage = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= pages.length) return;
    setPages((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const removePage = (id: string) => {
    setPages((prev) => prev.filter((p) => p.id !== id));
  };

  const addBlankA4Page = () => {
    setPages((prev) => [
      ...prev,
      {
        id: `blank_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        sourceId: 'blank',
        sourceName: 'صفحة فارغة (A4)',
        sourcePageIndex: 0,
        rotation: 0,
      },
    ]);
  };

  const buildEditedPdfBytes = async (): Promise<Uint8Array> => {
    const out = await PDFDocument.create();
    if (docTitle.trim()) out.setTitle(docTitle.trim());
    if (docAuthor.trim()) out.setAuthor(docAuthor.trim());

    const loadedCache = new Map<string, PDFDocument>();
    for (const s of sources) {
      loadedCache.set(s.id, await PDFDocument.load(s.bytes));
    }

    for (const item of pages) {
      if (item.sourceId === 'blank') {
        const blank = out.addPage([595.28, 841.89]); // A4 in points
        if (item.rotation) blank.setRotation(degrees(item.rotation));
        continue;
      }
      const srcDoc = loadedCache.get(item.sourceId);
      if (!srcDoc) continue;
      const [copied] = await out.copyPages(srcDoc, [item.sourcePageIndex]);
      const existingAngle = copied.getRotation().angle;
      copied.setRotation(degrees((existingAngle + item.rotation) % 360));
      out.addPage(copied);
    }

    return out.save();
  };

  const handlePreviewResult = async () => {
    if (pages.length === 0) {
      setErrorMsg('أضف صفحة واحدة على الأقل قبل المعاينة.');
      return;
    }
    setErrorMsg(null);
    setIsBusy(true);
    try {
      const bytes = await buildEditedPdfBytes();
      const nextDoc = await openPdfDocument(bytes);
      if (previewDocRef.current) {
        void previewDocRef.current.cleanup().catch(() => {});
      }
      previewDocRef.current = nextDoc;
      setPreviewDoc(nextDoc);
    } catch {
      setErrorMsg('حدث خطأ أثناء إنشاء معاينة PDF.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (pages.length === 0) {
      setErrorMsg('لا توجد صفحات لحفظها.');
      return;
    }
    setErrorMsg(null);
    setIsBusy(true);
    try {
      const bytes = await buildEditedPdfBytes();
      const safe = new Uint8Array(bytes.byteLength);
      safe.set(bytes);
      const blob = new Blob([safe], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${docTitle.trim() || 'kalimat-edited'}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify('تم حفظ وتنزيل ملف PDF المعدّل بنجاح.');
    } catch {
      setErrorMsg('تعذّر تصدير ملف PDF المعدّل.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSharePdf = async () => {
    if (pages.length === 0) {
      setErrorMsg('لا توجد صفحات لمشاركتها.');
      return;
    }
    setErrorMsg(null);
    setIsBusy(true);
    try {
      const bytes = await buildEditedPdfBytes();
      onShare({ kind: 'pdf', title: docTitle.trim() || 'kalimat-edited', bytes });
    } catch {
      setErrorMsg('تعذّرت مشاركة ملف PDF.');
    } finally {
      setIsBusy(false);
    }
  };

  const handlePrintPdf = async () => {
    if (pages.length === 0) {
      setErrorMsg('لا توجد صفحات للطباعة.');
      return;
    }
    setErrorMsg(null);
    setIsBusy(true);
    try {
      const bytes = await buildEditedPdfBytes();
      const ok = printPdfBytes(bytes);
      if (!ok) {
        setErrorMsg('تعذّر فتح نافذة الطباعة. استخدم زر «حفظ وتنزيل PDF» للطباعة من جهازك.');
      }
    } catch {
      setErrorMsg('تعذّرت طباعة ملف PDF.');
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex flex-col bg-[var(--surface)] text-[var(--on-surface)]"
      role="dialog"
      aria-modal="true"
      aria-label="تحرير PDF"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--outline-variant)] bg-[var(--surface-card)] px-4 py-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-[var(--surface-low)] px-2.5 text-xs font-extrabold text-[var(--on-surface)] transition-colors hover:bg-[var(--surface-container)]"
            aria-label="رجوع"
            title="رجوع"
          >
            <ArrowRight className="h-4 w-4" />
            <span>رجوع</span>
          </button>
          <h2 className="text-sm font-extrabold sm:text-base">تحرير PDF</h2>
        </div>

        {pages.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3.5 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-container)]">
              <Upload className="h-4 w-4" />
              <span>دمج ملف PDF</span>
              <input
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) appendPdfFile(file);
                  e.target.value = '';
                }}
              />
            </label>
            <button
              type="button"
              onClick={addBlankA4Page}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-container)]"
            >
              <FilePlus2 className="h-4 w-4" />
              <span>صفحة فارغة</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isBusy}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 text-xs font-bold whitespace-nowrap text-[var(--on-primary)] hover:bg-[var(--primary-hover)] disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              <span>{isBusy ? 'جاري المعالجة...' : 'حفظ وتنزيل PDF'}</span>
            </button>
          </div>
        )}
      </header>

      <div className="flex-1 overflow-auto p-4 lg:p-6">
        <div className="mx-auto max-w-5xl space-y-4">
          {errorMsg && (
            <div className="rounded-xl bg-[var(--error-container)] px-4 py-3 text-xs font-bold text-[var(--on-error-container)]">
              {errorMsg}
            </div>
          )}

          {pages.length === 0 ? (
            <div className="flex min-h-[60vh] items-center justify-center p-4">
              <label className="flex w-full max-w-md cursor-pointer flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed border-[var(--outline-variant)] bg-[var(--surface-card)] px-6 py-16 text-center transition-colors hover:border-[var(--primary)]">
                <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--primary)] text-[var(--on-primary)] shadow-md">
                  <Upload className="h-7 w-7" />
                </span>
                <span className="text-base font-extrabold text-[var(--on-surface)]">
                  تحميل ملف PDF
                </span>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) appendPdfFile(file);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-5">
                <section className="space-y-3 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-4">
                  <h3 className="text-sm font-bold">بيانات ملف PDF</h3>
                  <div className="space-y-1">
                    <label htmlFor="pdfe-title" className="block text-xs font-bold text-[var(--on-surface-variant)]">
                      اسم الملف / العنوان
                    </label>
                    <input
                      id="pdfe-title"
                      type="text"
                      value={docTitle}
                      onChange={(e) => setDocTitle(e.target.value)}
                      placeholder="kalimat-edited"
                      className="w-full rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3 py-2 text-sm outline-none focus:border-[var(--primary)]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="pdfe-author" className="block text-xs font-bold text-[var(--on-surface-variant)]">
                      المؤلف (اختياري)
                    </label>
                    <input
                      id="pdfe-author"
                      type="text"
                      value={docAuthor}
                      onChange={(e) => setDocAuthor(e.target.value)}
                      className="w-full rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3 py-2 text-sm outline-none focus:border-[var(--primary)]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handlePreviewResult}
                    disabled={isBusy}
                    className="inline-flex min-h-[40px] w-full items-center justify-center rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] text-xs font-bold hover:bg-[var(--surface-container)]"
                  >
                    تحديث معاينة النتيجة
                  </button>

                  <div className="grid grid-cols-1 gap-2 border-t border-[var(--outline-subtle)] pt-3 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={handleSharePdf}
                      disabled={isBusy || pages.length === 0}
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3 text-xs font-bold whitespace-nowrap text-[var(--primary)] hover:bg-[var(--surface-variant)] disabled:opacity-50"
                    >
                      <Share2 className="h-4 w-4" />
                      <span>مشاركة PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={handlePrintPdf}
                      disabled={isBusy || pages.length === 0}
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-variant)] disabled:opacity-50"
                    >
                      <Printer className="h-4 w-4" />
                      <span>طباعة PDF</span>
                    </button>
                  </div>
                </section>

                <section className="space-y-2.5 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold">صفحات الملف</h3>
                    <span className="font-mono-nums text-xs font-bold text-[var(--on-surface-variant)]">
                      {pages.length} صفحة
                    </span>
                  </div>

                  <div className="max-h-[420px] space-y-2 overflow-y-auto pl-1">
                    {pages.map((item, idx) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 rounded-xl bg-[var(--surface-low)] p-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold">
                            <span className="font-mono-nums text-[var(--primary)]">ص {idx + 1}</span> ·{' '}
                            <span className="truncate">
                              {item.sourceId === 'blank'
                                ? 'صفحة فارغة (A4)'
                                : `${item.sourceName} (${item.sourcePageIndex + 1})`}
                            </span>
                          </p>
                          <p className="font-mono-nums mt-0.5 text-[11px] text-[var(--on-surface-variant)]">
                            تدوير: {item.rotation}°
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => rotatePage(item.id)}
                            className="inline-flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg bg-[var(--surface-card)] text-[var(--on-surface-variant)] hover:bg-[var(--surface-variant)]"
                            aria-label="تدوير 90 درجة"
                          >
                            <RotateCw className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => movePage(idx, -1)}
                            className="inline-flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg bg-[var(--surface-card)] text-[var(--on-surface-variant)] disabled:opacity-35"
                            aria-label="تحريك لأعلى"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === pages.length - 1}
                            onClick={() => movePage(idx, 1)}
                            className="inline-flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg bg-[var(--surface-card)] text-[var(--on-surface-variant)] disabled:opacity-35"
                            aria-label="تحريك لأسفل"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removePage(item.id)}
                            className="inline-flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg bg-[var(--error-container)] text-[var(--on-error-container)]"
                            aria-label="حذف الصفحة"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </div>

              <section
                ref={previewContainerRef}
                className="flex min-h-[420px] flex-col overflow-auto rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-low)] p-3 lg:col-span-7"
              >
                {previewDoc ? (
                  <div className="mx-auto flex flex-col items-center gap-4 pb-4">
                    {Array.from({ length: previewDoc.numPages }, (_, i) => i + 1).map((pNum) => (
                      <PdfPageCanvas
                        key={`edit_preview_${pNum}`}
                        doc={previewDoc}
                        pageNumber={pNum}
                        containerWidth={previewWidth}
                        zoom={1}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl bg-[var(--surface-card)] p-8 text-center">
                    <p className="text-sm font-bold">جاهز للتصدير والمعاينة</p>
                    <p className="max-w-xs text-xs text-[var(--on-surface-variant)]">
                      رتّب أو دوّر الصفحات ثم اضغط «تحديث معاينة النتيجة» أو «حفظ وتنزيل PDF».
                    </p>
                    <button
                      type="button"
                      onClick={handlePreviewResult}
                      className="inline-flex min-h-[40px] items-center rounded-xl bg-[var(--primary)] px-4 text-xs font-bold text-[var(--on-primary)]"
                    >
                      عرض المعاينة الآن
                    </button>
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
