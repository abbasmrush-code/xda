import { useEffect, useRef, useState } from 'react';
import html2canvas from 'html2canvas-pro';
import { PDFDocument } from 'pdf-lib';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Download,
  FileText,
  FileType2,
  Image as ImageIcon,
  Loader2,
  Printer,
  Save,
  Share2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { A4Page, ShareTarget, StudyDocument } from '../types';
import { createId } from '../lib/db';
import { importResearchFile } from '../lib/docxParser';
import { formatPdfErrorAr, openPdfDocument } from '../lib/pdfReader';
import { toArabicDigits } from '../lib/researchStructure';
import { printPdfBytes, triggerDownload } from '../lib/shareFile';
import { PdfPageCanvas } from './PdfPageCanvas';

const A4_WIDTH_PT = 595.28;
const A4_HEIGHT_PT = 841.89;

const COLOR_PRESETS = [
  { name: 'قرمزي كلمات', value: '#9e1b32' },
  { name: 'زيتوني داكن', value: '#3f4a20' },
  { name: 'أزرق رسمي', value: '#1e3a5f' },
  { name: 'فحمي كلاسيكي', value: '#262b2c' },
];

type DesignItem =
  | {
      id: string;
      kind: 'word';
      name: string;
      title: string;
      text: string;
    }
  | {
      id: string;
      kind: 'image';
      name: string;
      dataUrl: string;
      mimeType: string;
    }
  | {
      id: string;
      kind: 'pdf';
      name: string;
      bytes: Uint8Array;
      pageCount: number;
      proxy: PDFDocumentProxy;
    };

interface PdfDesignerModalProps {
  open: boolean;
  onClose: () => void;
  onSaveToLibrary: (doc: StudyDocument) => void;
  onPrintDesignedPages: (pages: A4Page[]) => void;
  onShare: (target: ShareTarget) => void;
  onNotify?: (message: string) => void;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('تعذّر قراءة ملف الصورة.'));
    reader.readAsDataURL(file);
  });
}

async function dataUrlToBytes(dataUrl: string): Promise<Uint8Array> {
  const base64 = dataUrl.split(',')[1] ?? '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function convertImageToPngDataUrl(dataUrl: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('تعذّر تحويل الصورة.'));
        return;
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('تعذّر تحميل الصورة.'));
    img.src = dataUrl;
  });
}

export function PdfDesignerModal({
  open,
  onClose,
  onSaveToLibrary,
  onShare,
  onNotify,
}: PdfDesignerModalProps) {
  const [items, setItems] = useState<DesignItem[]>([]);
  const [pickerExpanded, setPickerExpanded] = useState(false);
  const [docTitle, setDocTitle] = useState('');
  const [accent, setAccent] = useState(COLOR_PRESETS[0].value);
  const [showBorder, setShowBorder] = useState(true);
  const [showHeaderFooter, setShowHeaderFooter] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewWidth, setPreviewWidth] = useState(500);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const previewWrapRef = useRef<HTMLDivElement | null>(null);
  const itemsRef = useRef<DesignItem[]>([]);
  itemsRef.current = items;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    const el = previewWrapRef.current;
    if (!el) return;
    const update = () => {
      if (el.clientWidth > 0) setPreviewWidth(Math.min(540, el.clientWidth - 24));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, items.length]);

  useEffect(() => {
    return () => {
      for (const item of itemsRef.current) {
        if (item.kind === 'pdf') {
          void item.proxy.cleanup().catch(() => {});
        }
      }
    };
  }, []);

  if (!open) return null;

  const handleClose = () => {
    setPickerExpanded(false);
    setErrorMsg(null);
    onClose();
  };

  const handleAddFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    setErrorMsg(null);
    setIsBusy(true);

    const added: DesignItem[] = [];
    const errors: string[] = [];

    for (const file of files) {
      const lower = file.name.toLowerCase();
      const id = `dsg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

      try {
        if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
          const buf = await file.arrayBuffer();
          const bytes = new Uint8Array(buf);
          const proxy = await openPdfDocument(bytes);
          added.push({
            id,
            kind: 'pdf',
            name: file.name,
            bytes,
            pageCount: proxy.numPages,
            proxy,
          });
        } else if (
          file.type.startsWith('image/') ||
          /\.(png|jpe?g|webp|gif|bmp)$/i.test(lower)
        ) {
          const dataUrl = await readFileAsDataUrl(file);
          added.push({
            id,
            kind: 'image',
            name: file.name,
            dataUrl,
            mimeType: file.type || 'image/png',
          });
        } else if (/\.(docx|doc|txt)$/i.test(lower)) {
          const parsed = await importResearchFile(file);
          const text = parsed.sections
            .map((s) => `${s.title}\n${s.content}`.trim())
            .filter(Boolean)
            .join('\n\n');
          added.push({
            id,
            kind: 'word',
            name: file.name,
            title: parsed.title || file.name.replace(/\.[^.]+$/, ''),
            text,
          });
        } else {
          errors.push(`الصيغة غير مدعومة: ${file.name}`);
        }
      } catch (err) {
        errors.push(
          err instanceof Error
            ? err.message
            : lower.endsWith('.pdf')
              ? formatPdfErrorAr(err)
              : `تعذّرت قراءة ${file.name}`
        );
      }
    }

    if (added.length > 0) {
      setItems((prev) => [...prev, ...added]);
      if (!docTitle.trim()) {
        setDocTitle(added[0].name.replace(/\.[^.]+$/, ''));
      }
      setPickerExpanded(false);
      onNotify?.(`تم تحميل ${toArabicDigits(added.length)} ملف للتصميم بنجاح.`);
    }

    if (errors.length > 0) {
      setErrorMsg(errors.join(' · '));
    }

    setIsBusy(false);
  };

  const moveItem = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= items.length) return;
    setItems((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const removeItem = (id: string) => {
    setItems((prev) => {
      const found = prev.find((x) => x.id === id);
      if (found && found.kind === 'pdf') {
        void found.proxy.cleanup().catch(() => {});
      }
      return prev.filter((x) => x.id !== id);
    });
  };

  const buildCombinedPdfBytes = async (): Promise<Uint8Array> => {
    const outPdf = await PDFDocument.create();
    const titleSafe = docTitle.trim() || 'تصميم PDF';
    outPdf.setTitle(titleSafe);

    for (const item of items) {
      if (item.kind === 'pdf') {
        const srcDoc = await PDFDocument.load(item.bytes);
        const indices = Array.from({ length: srcDoc.getPageCount() }, (_, i) => i);
        const copied = await outPdf.copyPages(srcDoc, indices);
        copied.forEach((p) => outPdf.addPage(p));
        continue;
      }

      if (item.kind === 'image') {
        let embedded;
        if (item.mimeType === 'image/jpeg' || item.mimeType === 'image/jpg') {
          const imgBytes = await dataUrlToBytes(item.dataUrl);
          embedded = await outPdf.embedJpg(imgBytes);
        } else if (item.mimeType === 'image/png') {
          const imgBytes = await dataUrlToBytes(item.dataUrl);
          embedded = await outPdf.embedPng(imgBytes);
        } else {
          const pngUrl = await convertImageToPngDataUrl(item.dataUrl);
          const pngBytes = await dataUrlToBytes(pngUrl);
          embedded = await outPdf.embedPng(pngBytes);
        }

        const page = outPdf.addPage([A4_WIDTH_PT, A4_HEIGHT_PT]);
        const margin = showBorder ? 36 : 20;
        const maxW = A4_WIDTH_PT - margin * 2;
        const maxH = A4_HEIGHT_PT - margin * 2;
        const scale = Math.min(maxW / embedded.width, maxH / embedded.height, 1);
        const drawW = embedded.width * scale;
        const drawH = embedded.height * scale;
        page.drawImage(embedded, {
          x: (A4_WIDTH_PT - drawW) / 2,
          y: (A4_HEIGHT_PT - drawH) / 2,
          width: drawW,
          height: drawH,
        });
        continue;
      }

      // Word / Text item — render offscreen A4 sheet with html2canvas-pro for crisp Arabic RTL shaping
      const sheetEl = stageRef.current?.querySelector<HTMLElement>(
        `[data-design-word-id="${item.id}"]`
      );
      if (sheetEl) {
        if (typeof document !== 'undefined' && document.fonts?.ready) {
          await document.fonts.ready;
        }
        const canvas = await html2canvas(sheetEl, {
          scale: 2,
          backgroundColor: '#ffffff',
          useCORS: true,
          allowTaint: false,
          logging: false,
          windowWidth: 794,
          windowHeight: 1123,
        });
        const jpgUrl = canvas.toDataURL('image/jpeg', 0.92);
        const jpgBytes = await dataUrlToBytes(jpgUrl);
        const jpg = await outPdf.embedJpg(jpgBytes);
        const page = outPdf.addPage([A4_WIDTH_PT, A4_HEIGHT_PT]);
        page.drawImage(jpg, { x: 0, y: 0, width: A4_WIDTH_PT, height: A4_HEIGHT_PT });
      }
    }

    return outPdf.save();
  };

  const handleDownloadPdf = async () => {
    if (items.length === 0) return;
    setErrorMsg(null);
    setIsBusy(true);
    try {
      const bytes = await buildCombinedPdfBytes();
      const safe = new Uint8Array(bytes.byteLength);
      safe.set(bytes);
      triggerDownload(
        new Blob([safe], { type: 'application/pdf' }),
        `${docTitle.trim() || 'kalimat-design'}.pdf`
      );
      onNotify?.('تم تصدير وتنزيل ملف PDF المصمّم بنجاح.');
    } catch {
      setErrorMsg('تعذّر تصدير ملف PDF.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSharePdf = async () => {
    if (items.length === 0) return;
    setErrorMsg(null);
    setIsBusy(true);
    try {
      const bytes = await buildCombinedPdfBytes();
      onShare({ kind: 'pdf', title: docTitle.trim() || 'تصميم PDF', bytes });
    } catch {
      setErrorMsg('تعذّرت مشاركة ملف PDF.');
    } finally {
      setIsBusy(false);
    }
  };

  const handlePrintPdf = async () => {
    if (items.length === 0) return;
    setErrorMsg(null);
    setIsBusy(true);
    try {
      const bytes = await buildCombinedPdfBytes();
      const ok = printPdfBytes(bytes);
      if (!ok) {
        setErrorMsg('تعذّر فتح نافذة الطباعة. استخدم زر «تنزيل PDF».');
      }
    } catch {
      setErrorMsg('تعذّرت طباعة ملف PDF.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSaveToLibrary = () => {
    const combinedText = items
      .map((item) =>
        item.kind === 'word'
          ? `${item.title}\n${item.text}`
          : item.kind === 'image'
            ? `[صورة: ${item.name}]`
            : `[ملف PDF: ${item.name} — ${toArabicDigits(item.pageCount)} صفحة]`
      )
      .join('\n\n');

    const doc: StudyDocument = {
      id: createId('doc'),
      title: docTitle.trim() || 'تصميم PDF جديد',
      category: 'ملازم ومذكرات',
      typeLabel: 'PDF',
      content: combinedText.trim(),
      updatedAt: Date.now(),
      syncStatus: 'pending',
    };
    onSaveToLibrary(doc);
    handleClose();
  };

  const wordItems = items.filter((i): i is Extract<DesignItem, { kind: 'word' }> => i.kind === 'word');

  return (
    <>
      <div
        className="no-print fixed inset-0 z-50 flex flex-col bg-[var(--surface)] text-[var(--on-surface)]"
        role="dialog"
        aria-modal="true"
        aria-label="تصميم PDF"
      >
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--outline-variant)] bg-[var(--surface-card)] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleClose}
              className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-[var(--surface-low)] px-2.5 text-xs font-extrabold text-[var(--on-surface)] transition-colors hover:bg-[var(--surface-container)]"
              aria-label="رجوع"
              title="رجوع"
            >
              <ArrowRight className="h-4 w-4" />
              <span>رجوع</span>
            </button>
            <h2 className="text-sm font-extrabold sm:text-base">تصميم PDF</h2>
          </div>

          {items.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSaveToLibrary}
                disabled={isBusy}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-container)] disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                <span className="hidden sm:inline">حفظ في الملفات</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={isBusy}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 text-xs font-bold whitespace-nowrap text-[var(--on-primary)] hover:bg-[var(--primary-hover)] disabled:opacity-50"
              >
                {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                <span>تنزيل PDF</span>
              </button>
            </div>
          )}
        </header>

        <div className="flex-1 overflow-auto p-4 lg:p-6">
          {errorMsg && (
            <div className="mx-auto mb-4 max-w-4xl rounded-xl bg-[var(--error-container)] px-4 py-3 text-xs font-bold text-[var(--on-error-container)]">
              {errorMsg}
            </div>
          )}

          {items.length === 0 ? (
            <div className="flex min-h-[60vh] items-center justify-center p-4">
              <div className="w-full max-w-md space-y-4 rounded-2xl border-2 border-dashed border-[var(--outline-variant)] bg-[var(--surface-card)] px-6 py-12 text-center">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setPickerExpanded((prev) => !prev)}
                  className="mx-auto flex flex-col items-center gap-3.5 focus:outline-none disabled:opacity-60"
                >
                  <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--primary)] text-[var(--on-primary)] shadow-md transition-transform hover:scale-105">
                    {isBusy ? <Loader2 className="h-7 w-7 animate-spin" /> : <Upload className="h-7 w-7" />}
                  </span>
                  <span className="text-base font-extrabold text-[var(--on-surface)]">
                    تحميل ملفات
                  </span>
                </button>

                {pickerExpanded && (
                  <div className="grid grid-cols-3 gap-2.5 border-t border-[var(--outline-subtle)] pt-5">
                    <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-2 py-4 transition-colors hover:border-[var(--primary)]">
                      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#1e3a5f]/15 text-[#1e3a5f]">
                        <FileText className="h-5 w-5" />
                      </span>
                      <span className="text-xs font-bold">ملف وورد</span>
                      <input
                        type="file"
                        multiple
                        accept=".docx,.doc,.txt"
                        className="hidden"
                        onChange={(e) => {
                          void handleAddFiles(e.target.files);
                          e.target.value = '';
                        }}
                      />
                    </label>

                    <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-2 py-4 transition-colors hover:border-[var(--primary)]">
                      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#3f4a20]/15 text-[#3f4a20]">
                        <ImageIcon className="h-5 w-5" />
                      </span>
                      <span className="text-xs font-bold">صور</span>
                      <input
                        type="file"
                        multiple
                        accept="image/*,.png,.jpg,.jpeg,.webp"
                        className="hidden"
                        onChange={(e) => {
                          void handleAddFiles(e.target.files);
                          e.target.value = '';
                        }}
                      />
                    </label>

                    <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-2 py-4 transition-colors hover:border-[var(--primary)]">
                      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#9e1b32]/15 text-[#9e1b32]">
                        <FileType2 className="h-5 w-5" />
                      </span>
                      <span className="text-xs font-bold">ملفات PDF</span>
                      <input
                        type="file"
                        multiple
                        accept="application/pdf,.pdf"
                        className="hidden"
                        onChange={(e) => {
                          void handleAddFiles(e.target.files);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="mx-auto grid max-w-6xl grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Controls & Loaded Files */}
              <aside className="space-y-4 lg:col-span-5">
                <section className="space-y-3 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold">الملفات المحمّلة</h3>
                    <span className="font-mono-nums text-xs font-bold text-[var(--primary)]">
                      {toArabicDigits(items.length)} ملفات
                    </span>
                  </div>

                  {/* Quick Add File Type Buttons */}
                  <div className="grid grid-cols-3 gap-2">
                    <label className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-2 py-2 text-[11px] font-bold hover:border-[var(--primary)]">
                      <FileText className="h-3.5 w-3.5 text-[#1e3a5f]" />
                      <span>وورد</span>
                      <input
                        type="file"
                        multiple
                        accept=".docx,.doc,.txt"
                        className="hidden"
                        onChange={(e) => {
                          void handleAddFiles(e.target.files);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <label className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-2 py-2 text-[11px] font-bold hover:border-[var(--primary)]">
                      <ImageIcon className="h-3.5 w-3.5 text-[#3f4a20]" />
                      <span>صور</span>
                      <input
                        type="file"
                        multiple
                        accept="image/*,.png,.jpg,.jpeg,.webp"
                        className="hidden"
                        onChange={(e) => {
                          void handleAddFiles(e.target.files);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <label className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-2 py-2 text-[11px] font-bold hover:border-[var(--primary)]">
                      <FileType2 className="h-3.5 w-3.5 text-[#9e1b32]" />
                      <span>PDF</span>
                      <input
                        type="file"
                        multiple
                        accept="application/pdf,.pdf"
                        className="hidden"
                        onChange={(e) => {
                          void handleAddFiles(e.target.files);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>

                  <div className="max-h-[280px] space-y-2 overflow-y-auto pl-1">
                    {items.map((item, idx) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 rounded-xl bg-[var(--surface-low)] p-2.5"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-card)] text-[var(--primary)]">
                            {item.kind === 'pdf' ? (
                              <FileType2 className="h-4 w-4" />
                            ) : item.kind === 'image' ? (
                              <ImageIcon className="h-4 w-4" />
                            ) : (
                              <FileText className="h-4 w-4" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold">{item.name}</p>
                            <p className="text-[10px] text-[var(--on-surface-variant)]">
                              {item.kind === 'pdf'
                                ? `PDF · ${toArabicDigits(item.pageCount)} صفحة`
                                : item.kind === 'image'
                                  ? 'صورة'
                                  : 'مستند وورد'}
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveItem(idx, -1)}
                            aria-label="تحريك لأعلى"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--surface-card)] disabled:opacity-35"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === items.length - 1}
                            onClick={() => moveItem(idx, 1)}
                            aria-label="تحريك لأسفل"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--surface-card)] disabled:opacity-35"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeItem(item.id)}
                            aria-label="حذف الملف"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--error-container)] text-[var(--on-error-container)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="space-y-3 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-4">
                  <div className="space-y-1">
                    <label htmlFor="pdfd-title" className="block text-xs font-bold text-[var(--on-surface-variant)]">
                      اسم ملف PDF الناتج
                    </label>
                    <input
                      id="pdfd-title"
                      type="text"
                      value={docTitle}
                      onChange={(e) => setDocTitle(e.target.value)}
                      placeholder="تصميم PDF"
                      className="w-full rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3 py-2 text-sm font-bold outline-none focus:border-[var(--primary)]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <p className="text-xs font-bold text-[var(--on-surface-variant)]">لون الإطار والتنسيق</p>
                    <div className="grid grid-cols-2 gap-2">
                      {COLOR_PRESETS.map((preset) => (
                        <button
                          key={preset.value}
                          type="button"
                          onClick={() => setAccent(preset.value)}
                          className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-xs font-bold ${
                            accent === preset.value
                              ? 'border-[var(--primary)] bg-[var(--surface-variant)]'
                              : 'border-[var(--outline-variant)] bg-[var(--surface-low)]'
                          }`}
                        >
                          <span
                            className="h-3.5 w-3.5 shrink-0 rounded-full"
                            style={{ backgroundColor: preset.value }}
                          />
                          <span className="truncate">{preset.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-4 pt-1">
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-bold">
                      <input
                        type="checkbox"
                        checked={showBorder}
                        onChange={(e) => setShowBorder(e.target.checked)}
                        className="h-4 w-4 accent-[var(--primary)]"
                      />
                      <span>إطار أكاديمي</span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-bold">
                      <input
                        type="checkbox"
                        checked={showHeaderFooter}
                        onChange={(e) => setShowHeaderFooter(e.target.checked)}
                        className="h-4 w-4 accent-[var(--primary)]"
                      />
                      <span>ترويسة وتذييل</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-2 border-t border-[var(--outline-subtle)] pt-3">
                    <button
                      type="button"
                      onClick={handleSharePdf}
                      disabled={isBusy}
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3 text-xs font-bold text-[var(--primary)] hover:bg-[var(--surface-variant)] disabled:opacity-50"
                    >
                      <Share2 className="h-4 w-4" />
                      <span>مشاركة</span>
                    </button>
                    <button
                      type="button"
                      onClick={handlePrintPdf}
                      disabled={isBusy}
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[var(--primary)] px-3 text-xs font-bold text-[var(--on-primary)] hover:bg-[var(--primary-hover)] disabled:opacity-50"
                    >
                      <Printer className="h-4 w-4" />
                      <span>طباعة / PDF</span>
                    </button>
                  </div>
                </section>
              </aside>

              {/* Live Combined Preview Column */}
              <section
                ref={previewWrapRef}
                className="flex flex-col items-center gap-5 overflow-auto rounded-2xl bg-[#2a3133] p-4 sm:p-6 lg:col-span-7"
              >
                {items.map((item) => {
                  if (item.kind === 'image') {
                    return (
                      <div
                        key={item.id}
                        className="flex w-full max-w-[540px] items-center justify-center bg-white p-5 shadow-2xl"
                        style={{ aspectRatio: '210 / 297' }}
                      >
                        <div
                          className="flex h-full w-full items-center justify-center p-3"
                          style={
                            showBorder
                              ? { border: `2px solid ${accent}`, outline: `1px solid ${accent}`, outlineOffset: '3px' }
                              : undefined
                          }
                        >
                          <img
                            src={item.dataUrl}
                            alt={item.name}
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                      </div>
                    );
                  }

                  if (item.kind === 'word') {
                    return (
                      <div
                        key={item.id}
                        className="font-academic w-full max-w-[540px] bg-white p-7 text-[#111] shadow-2xl sm:p-9"
                        style={{ aspectRatio: '210 / 297' }}
                      >
                        <div
                          className="flex h-full flex-col justify-between overflow-hidden"
                          style={
                            showBorder
                              ? {
                                  border: `2px solid ${accent}`,
                                  outline: `1px solid ${accent}`,
                                  outlineOffset: '4px',
                                  padding: '18px',
                                }
                              : undefined
                          }
                        >
                          <div className="overflow-hidden">
                            {showHeaderFooter && (
                              <h3
                                className="mb-4 border-b-2 pb-2 text-center text-lg font-bold"
                                style={{ borderColor: accent, color: accent }}
                              >
                                {item.title}
                              </h3>
                            )}
                            <p className="whitespace-pre-wrap text-xs leading-7 text-[#1a1a1a]">
                              {item.text.slice(0, 1800)}
                            </p>
                          </div>
                          {showHeaderFooter && (
                            <div className="mt-3 border-t border-[#ddd] pt-2 text-center text-[10px] text-[#555]">
                              {docTitle || 'كلمات'}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div key={item.id} className="flex w-full flex-col items-center gap-4">
                      {Array.from({ length: item.pageCount }, (_, i) => i + 1).map((pNum) => (
                        <PdfPageCanvas
                          key={`${item.id}_${pNum}`}
                          doc={item.proxy}
                          pageNumber={pNum}
                          containerWidth={previewWidth}
                          zoom={1}
                        />
                      ))}
                    </div>
                  );
                })}
              </section>
            </div>
          )}
        </div>
      </div>

      {/* Offscreen full-resolution A4 sheets for Arabic Word-to-PDF rendering */}
      {wordItems.length > 0 && (
        <div
          ref={stageRef}
          aria-hidden="true"
          style={{
            position: 'fixed',
            left: '-12000px',
            top: 0,
            width: '794px',
            pointerEvents: 'none',
            zIndex: -1,
            background: '#ffffff',
          }}
        >
          {wordItems.map((item) => (
            <div
              key={`offscreen_${item.id}`}
              data-design-word-id={item.id}
              dir="rtl"
              className="font-academic bg-white text-[#111]"
              style={{ width: '794px', height: '1123px', padding: '44px' }}
            >
              <div
                className="flex h-full flex-col justify-between"
                style={
                  showBorder
                    ? {
                        border: `3px solid ${accent}`,
                        outline: `1px solid ${accent}`,
                        outlineOffset: '5px',
                        padding: '28px',
                      }
                    : undefined
                }
              >
                <div>
                  {showHeaderFooter && (
                    <h1
                      className="mb-6 border-b-2 pb-3 text-center text-[26px] font-bold"
                      style={{ borderColor: accent, color: accent }}
                    >
                      {item.title}
                    </h1>
                  )}
                  <p className="whitespace-pre-wrap text-[17px] leading-[1.95] text-[#1a1a1a]">
                    {item.text}
                  </p>
                </div>
                {showHeaderFooter && (
                  <footer className="mt-6 border-t border-[#ccc] pt-2 text-center text-[13px] text-[#555]">
                    {docTitle || 'كلمات'}
                  </footer>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
