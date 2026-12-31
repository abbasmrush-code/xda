import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eraser,
  Eye,
  GraduationCap,
  Highlighter,
  PaintBucket,
  PenTool,
  Printer,
  Save,
  Search,
  Share2,
  Trash2,
  Type,
  Undo2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ShareTarget, StudyDocument } from '../types';
import {
  exportAnnotatedPdfBytes,
  hasAnyAnnotations,
  HIGHLIGHT_COLORS,
  isPointNearStroke,
  PAGE_TINT_PRESETS,
  PEN_COLORS,
  PEN_WIDTH_PRESETS,
  type PdfAnnotationsMap,
  type PdfAnnotationTool,
  type PdfStroke,
} from '../lib/pdfAnnotations';
import {
  extractPdfPageText,
  findPdfMatches,
  formatPdfErrorAr,
  isPdfFile,
  openPdfDocument,
  type PdfExtractedPage,
} from '../lib/pdfReader';
import { toArabicDigits } from '../lib/researchStructure';
import { printPdfBytes, triggerDownload } from '../lib/shareFile';
import { PdfPageCanvas } from './PdfPageCanvas';

interface PdfViewerModalProps {
  open: boolean;
  initialFile?: File | null;
  documents: StudyDocument[];
  onClose: () => void;
  onConsumeInitialFile?: () => void;
  onPreviewDocumentA4: (doc: StudyDocument) => void;
  onPrintDocument: (doc: StudyDocument) => void;
  onSaveExtractedAsDocument?: (title: string, text: string) => Promise<void> | void;
  onImportPdfAsResearch?: (file: File) => Promise<void> | void;
  onShare: (target: ShareTarget) => void;
  onNotify?: (message: string) => void;
}

type ReaderMode = 'pages' | 'text';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function PdfViewerModal({
  open,
  initialFile,
  onClose,
  onConsumeInitialFile,
  onSaveExtractedAsDocument,
  onImportPdfAsResearch,
  onShare,
  onNotify,
}: PdfViewerModalProps) {
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [fileSize, setFileSize] = useState<number>(0);
  const [numPages, setNumPages] = useState<number>(0);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageInput, setPageInput] = useState<string>('1');
  const [zoom, setZoom] = useState<number>(1);
  const [readerMode, setReaderMode] = useState<ReaderMode>('pages');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  // Stylus / Highlighter / Page Coloring state
  const [activeTool, setActiveTool] = useState<PdfAnnotationTool>('none');
  const [penColor, setPenColor] = useState<string>(PEN_COLORS[1].value); // Crimson default
  const [highlighterColor, setHighlighterColor] = useState<string>(HIGHLIGHT_COLORS[0].value);
  const [widthIdx, setWidthIdx] = useState<number>(1);
  const [penOnly, setPenOnly] = useState<boolean>(false);
  const [showTintPanel, setShowTintPanel] = useState<boolean>(false);
  const [annotations, setAnnotations] = useState<PdfAnnotationsMap>({});

  // Text extraction & in-document search state
  const [extractedPages, setExtractedPages] = useState<PdfExtractedPage[]>([]);
  const [isExtractingText, setIsExtractingText] = useState<boolean>(false);
  const [textExtractionDone, setTextExtractionDone] = useState<boolean>(false);
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeMatchIdx, setActiveMatchIdx] = useState<number>(0);

  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(780);
  const pdfDocRef = useRef<PDFDocumentProxy | null>(null);
  pdfDocRef.current = pdfDoc;

  const cleanupCurrentPdf = useCallback(() => {
    if (pdfDocRef.current) {
      void pdfDocRef.current.cleanup().catch(() => {});
      pdfDocRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cleanupCurrentPdf();
    };
  }, [cleanupCurrentPdf]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (searchOpen) {
          setSearchOpen(false);
        } else if (showTintPanel) {
          setShowTintPanel(false);
        } else {
          onClose();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, searchOpen, showTintPanel]);

  useEffect(() => {
    if (!open) return;
    const el = scrollAreaRef.current;
    if (!el) return;
    const updateWidth = () => {
      if (el.clientWidth > 0) setContainerWidth(el.clientWidth);
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, pdfDoc, readerMode]);

  const handleLoadFile = useCallback(
    async (file: File) => {
      if (!isPdfFile(file)) {
        setErrorMsg('يرجى اختيار ملف بصيغة PDF فقط.');
        return;
      }
      setErrorMsg(null);
      setIsLoading(true);
      cleanupCurrentPdf();
      setPdfDoc(null);
      setPdfBytes(null);
      setExtractedPages([]);
      setTextExtractionDone(false);
      setSearchQuery('');
      setActiveMatchIdx(0);
      setReaderMode('pages');
      setZoom(1);
      setActiveTool('none');
      setShowTintPanel(false);
      setAnnotations({});

      try {
        const arrayBuf = await file.arrayBuffer();
        const bytes = new Uint8Array(arrayBuf);
        const doc = await openPdfDocument(bytes);
        pdfDocRef.current = doc;

        setPdfDoc(doc);
        setPdfBytes(bytes);
        setSourceFile(file);
        setFileName(file.name);
        setFileSize(file.size);
        setNumPages(doc.numPages);
        setCurrentPage(1);
        setPageInput('1');
      } catch (err) {
        setErrorMsg(formatPdfErrorAr(err));
      } finally {
        setIsLoading(false);
      }
    },
    [cleanupCurrentPdf]
  );

  useEffect(() => {
    if (open && initialFile) {
      void handleLoadFile(initialFile);
      onConsumeInitialFile?.();
    }
  }, [open, initialFile, handleLoadFile, onConsumeInitialFile]);

  const ensureTextExtracted = useCallback(async (): Promise<PdfExtractedPage[]> => {
    const activeDoc = pdfDocRef.current;
    if (!activeDoc) return [];
    if (textExtractionDone) return extractedPages;
    setIsExtractingText(true);
    try {
      const results: PdfExtractedPage[] = [];
      for (let p = 1; p <= activeDoc.numPages; p += 1) {
        const text = await extractPdfPageText(activeDoc, p);
        results.push({ pageNumber: p, text });
      }
      setExtractedPages(results);
      setTextExtractionDone(true);
      return results;
    } catch {
      setErrorMsg('تعذّر استخراج النص من هذا الملف.');
      return [];
    } finally {
      setIsExtractingText(false);
    }
  }, [textExtractionDone, extractedPages]);

  const handleSwitchMode = (mode: ReaderMode) => {
    setReaderMode(mode);
    if (mode === 'text') {
      setActiveTool('none');
      setShowTintPanel(false);
      void ensureTextExtracted();
    }
  };

  const handleToggleSearch = () => {
    const next = !searchOpen;
    setSearchOpen(next);
    if (next) {
      void ensureTextExtracted();
    }
  };

  const matches = useMemo(
    () => findPdfMatches(extractedPages, searchQuery),
    [extractedPages, searchQuery]
  );

  useEffect(() => {
    setActiveMatchIdx(0);
  }, [searchQuery]);

  const jumpToPage = useCallback(
    (target: number) => {
      const clamped = Math.max(1, Math.min(numPages || 1, target));
      setCurrentPage(clamped);
      setPageInput(String(clamped));
      const el = document.getElementById(
        readerMode === 'text' ? `pdf-text-page-${clamped}` : `pdf-page-${clamped}`
      );
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    [numPages, readerMode]
  );

  const handlePageVisible = useCallback((pageNum: number) => {
    setCurrentPage(pageNum);
    setPageInput(String(pageNum));
  }, []);

  const handleStepMatch = (delta: -1 | 1) => {
    if (matches.length === 0) return;
    const nextIdx = (activeMatchIdx + delta + matches.length) % matches.length;
    setActiveMatchIdx(nextIdx);
    jumpToPage(matches[nextIdx].pageNumber);
  };

  // Stylus / Highlighter / Eraser / Tint mutations
  const handleAddStroke = useCallback((pageNum: number, stroke: PdfStroke) => {
    setAnnotations((prev) => {
      const existing = prev[pageNum] ?? { strokes: [], tintColor: '' };
      return {
        ...prev,
        [pageNum]: { ...existing, strokes: [...existing.strokes, stroke] },
      };
    });
  }, []);

  const handleEraseAt = useCallback((pageNum: number, normX: number, normY: number) => {
    setAnnotations((prev) => {
      const existing = prev[pageNum];
      if (!existing || existing.strokes.length === 0) return prev;
      const nextStrokes = existing.strokes.filter(
        (s) => !isPointNearStroke(s, normX, normY)
      );
      if (nextStrokes.length === existing.strokes.length) return prev;
      return {
        ...prev,
        [pageNum]: { ...existing, strokes: nextStrokes },
      };
    });
  }, []);

  const handleUndoPage = () => {
    setAnnotations((prev) => {
      const existing = prev[currentPage];
      if (!existing || existing.strokes.length === 0) return prev;
      return {
        ...prev,
        [currentPage]: { ...existing, strokes: existing.strokes.slice(0, -1) },
      };
    });
  };

  const handleClearPageStrokes = () => {
    setAnnotations((prev) => {
      const existing = prev[currentPage];
      if (!existing) return prev;
      return {
        ...prev,
        [currentPage]: { ...existing, strokes: [] },
      };
    });
    onNotify?.(`تم مسح الكتابة عن صفحة ${toArabicDigits(currentPage)}.`);
  };

  const handleApplyTintToPage = (color: string) => {
    setAnnotations((prev) => {
      const existing = prev[currentPage] ?? { strokes: [], tintColor: '' };
      return {
        ...prev,
        [currentPage]: { ...existing, tintColor: color },
      };
    });
  };

  const handleApplyTintToAll = (color: string) => {
    setAnnotations((prev) => {
      const next: PdfAnnotationsMap = { ...prev };
      for (let p = 1; p <= numPages; p += 1) {
        const existing = next[p] ?? { strokes: [], tintColor: '' };
        next[p] = { ...existing, tintColor: color };
      }
      return next;
    });
    onNotify?.(color ? 'تم تلوين جميع صفحات الملف.' : 'تمت إزالة التلوين من جميع الصفحات.');
  };

  const handleClear = () => {
    cleanupCurrentPdf();
    setPdfDoc(null);
    setPdfBytes(null);
    setSourceFile(null);
    setFileName('');
    setFileSize(0);
    setNumPages(0);
    setCurrentPage(1);
    setPageInput('1');
    setExtractedPages([]);
    setTextExtractionDone(false);
    setSearchQuery('');
    setSearchOpen(false);
    setErrorMsg(null);
    setZoom(1);
    setReaderMode('pages');
    setActiveTool('none');
    setShowTintPanel(false);
    setAnnotations({});
  };

  const getExportBytes = async (): Promise<Uint8Array | null> => {
    if (!pdfBytes) return null;
    if (!hasAnyAnnotations(annotations)) return pdfBytes;
    setIsExporting(true);
    try {
      return await exportAnnotatedPdfBytes(pdfBytes, annotations);
    } finally {
      setIsExporting(false);
    }
  };

  const handleShare = async () => {
    const outBytes = await getExportBytes();
    if (!outBytes) return;
    const baseName = (fileName || 'document.pdf').replace(/\.pdf$/i, '');
    onShare({ kind: 'pdf', title: baseName, bytes: outBytes });
  };

  const handlePrint = async () => {
    const outBytes = await getExportBytes();
    if (!outBytes) return;
    const ok = printPdfBytes(outBytes);
    if (!ok) {
      setErrorMsg('تعذّر فتح نافذة الطباعة. استخدم زر «تنزيل» للطباعة من جهازك.');
    }
  };

  const handleDownload = async () => {
    const outBytes = await getExportBytes();
    if (!outBytes) return;
    const safe = new Uint8Array(outBytes.byteLength);
    safe.set(outBytes);
    const outName = hasAnyAnnotations(annotations)
      ? `${(fileName || 'document').replace(/\.pdf$/i, '')}-معدل.pdf`
      : fileName || 'document.pdf';
    triggerDownload(new Blob([safe], { type: 'application/pdf' }), outName);
    onNotify?.(
      hasAnyAnnotations(annotations)
        ? 'تم تنزيل ملف PDF مع الكتابة والتلوين.'
        : 'تم تنزيل ملف PDF.'
    );
  };

  const combinedText = useMemo(
    () =>
      extractedPages
        .map((p) => (p.text ? `صفحة ${toArabicDigits(p.pageNumber)}\n${p.text}` : ''))
        .filter(Boolean)
        .join('\n\n'),
    [extractedPages]
  );

  const copyStringToClipboard = async (text: string, successLabel: string) => {
    if (!text.trim()) {
      onNotify?.('لا يوجد نص قابل للنسخ في هذا الملف (قد يكون ملفاً مصوّراً).');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      onNotify?.(successLabel);
    } catch {
      onNotify?.('تعذّر النسخ التلقائي — افتح «النص المستخرج» وحدّد النص يدوياً.');
    }
  };

  const handleQuickCopyAll = async () => {
    const pagesData = await ensureTextExtracted();
    const allText = pagesData
      .map((p) => (p.text ? `صفحة ${toArabicDigits(p.pageNumber)}\n${p.text}` : ''))
      .filter(Boolean)
      .join('\n\n');
    await copyStringToClipboard(allText, 'تم نسخ نصوص ملف PDF بالكامل.');
  };

  const handleCopySinglePage = async (pageNum: number, text?: string) => {
    let pageText = text;
    if (pageText === undefined && pdfDocRef.current) {
      pageText = await extractPdfPageText(pdfDocRef.current, pageNum);
    }
    await copyStringToClipboard(
      pageText || '',
      `تم نسخ نص الصفحة ${toArabicDigits(pageNum)}.`
    );
  };

  const handleSaveAsDoc = async () => {
    if (!onSaveExtractedAsDocument) return;
    if (!combinedText.trim()) {
      onNotify?.('لا يوجد نص مستخرج لحفظه كمستند.');
      return;
    }
    const baseName = (fileName || 'ملف PDF').replace(/\.pdf$/i, '').trim();
    await onSaveExtractedAsDocument(baseName, combinedText);
  };

  const handleConvertToResearch = async () => {
    if (!onImportPdfAsResearch || !sourceFile) return;
    onClose();
    await onImportPdfAsResearch(sourceFile);
  };

  if (!open) return null;

  const pageNumbers = Array.from({ length: numPages }, (_, i) => i + 1);
  const activeMatchPage = matches[activeMatchIdx]?.pageNumber;
  const activeWidthSpec = PEN_WIDTH_PRESETS[widthIdx] ?? PEN_WIDTH_PRESETS[1];
  const currentPageAnnotation = annotations[currentPage];
  const currentPageStrokesCount = currentPageAnnotation?.strokes.length ?? 0;
  const currentPageTint = currentPageAnnotation?.tintColor ?? '';
  const hasEdits = hasAnyAnnotations(annotations);
  const effectiveColor = activeTool === 'highlighter' ? highlighterColor : penColor;
  const effectiveWidth =
    activeTool === 'highlighter' ? activeWidthSpec.highlighter : activeWidthSpec.pen;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex flex-col bg-[var(--surface)] text-[var(--on-surface)]"
      role="dialog"
      aria-modal="true"
      aria-label="قارئ PDF"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setIsDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        const file = e.dataTransfer.files?.[0];
        if (file) void handleLoadFile(file);
      }}
    >
      {/* Top Header */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--outline-variant)] bg-[var(--surface-card)] px-3 py-2.5 sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-xl bg-[var(--surface-low)] px-2.5 text-xs font-extrabold text-[var(--on-surface)] transition-colors hover:bg-[var(--surface-container)]"
            aria-label="رجوع"
            title="رجوع"
          >
            <ArrowRight className="h-4 w-4" />
            <span>رجوع</span>
          </button>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-extrabold sm:text-base">قارئ PDF</h2>
            {fileName && (
              <p className="truncate text-xs text-[var(--on-surface-variant)]">
                {fileName} · {formatBytes(fileSize)} · {toArabicDigits(numPages)} صفحة
                {hasEdits ? ' · معدّل' : ''}
              </p>
            )}
          </div>
        </div>

        {pdfDoc && (
          <div className="flex flex-wrap items-center gap-1.5">
            <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3 text-xs font-bold whitespace-nowrap text-[var(--on-primary)] hover:bg-[var(--primary-hover)]">
              <Upload className="h-4 w-4" />
              <span className="hidden sm:inline">فتح آخر</span>
              <input
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleLoadFile(file);
                  e.target.value = '';
                }}
              />
            </label>
            <button
              type="button"
              onClick={handleToggleSearch}
              title="بحث داخل الملف"
              aria-label="بحث داخل الملف"
              className={`inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border text-xs font-bold ${
                searchOpen
                  ? 'border-[var(--primary)] bg-[var(--surface-variant)] text-[var(--primary)]'
                  : 'border-[var(--outline-variant)] bg-[var(--surface-low)] hover:bg-[var(--surface-container)]'
              }`}
            >
              <Search className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => void handleShare()}
              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-2.5 text-xs font-bold whitespace-nowrap text-[var(--primary)] hover:bg-[var(--surface-variant)] disabled:opacity-50"
            >
              <Share2 className="h-4 w-4" />
              <span className="hidden sm:inline">مشاركة</span>
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => void handlePrint()}
              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-2.5 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-container)] disabled:opacity-50"
            >
              <Printer className="h-4 w-4" />
              <span className="hidden sm:inline">طباعة</span>
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => void handleDownload()}
              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-2.5 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-container)] disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              <span className="hidden sm:inline">{hasEdits ? 'حفظ PDF' : 'تنزيل'}</span>
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex min-h-[38px] items-center rounded-xl border border-[var(--outline-variant)] px-2.5 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-low)]"
            >
              إغلاق
            </button>
          </div>
        )}
      </header>

      {/* Secondary Reading, Stylus, Coloring & Copy Toolbar */}
      {pdfDoc && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--outline-subtle)] bg-[var(--surface-low)] px-3 py-2 sm:px-4">
          {/* View mode switcher */}
          <div className="inline-flex items-center gap-1 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-0.5">
            <button
              type="button"
              onClick={() => handleSwitchMode('pages')}
              className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2.5 text-xs font-bold whitespace-nowrap transition-colors ${
                readerMode === 'pages'
                  ? 'bg-[var(--primary)] text-[var(--on-primary)]'
                  : 'text-[var(--on-surface-variant)] hover:text-[var(--on-surface)]'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>الصفحات</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchMode('text')}
              className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2.5 text-xs font-bold whitespace-nowrap transition-colors ${
                readerMode === 'text'
                  ? 'bg-[var(--primary)] text-[var(--on-primary)]'
                  : 'text-[var(--on-surface-variant)] hover:text-[var(--on-surface)]'
              }`}
            >
              <Type className="h-3.5 w-3.5" />
              <span>النص</span>
            </button>
          </div>

          {/* Stylus Drawing, Highlighter, Eraser, Page Tint & Quick Copy */}
          {readerMode === 'pages' && (
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setActiveTool((t) => (t === 'pen' ? 'none' : 'pen'));
                  setShowTintPanel(false);
                }}
                aria-pressed={activeTool === 'pen'}
                className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg border px-2.5 text-xs font-bold whitespace-nowrap ${
                  activeTool === 'pen'
                    ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary)]'
                    : 'border-[var(--outline-variant)] bg-[var(--surface-card)] hover:bg-[var(--surface-variant)]'
                }`}
              >
                <PenTool className="h-3.5 w-3.5" />
                <span>قلم</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTool((t) => (t === 'highlighter' ? 'none' : 'highlighter'));
                  setShowTintPanel(false);
                }}
                aria-pressed={activeTool === 'highlighter'}
                className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg border px-2.5 text-xs font-bold whitespace-nowrap ${
                  activeTool === 'highlighter'
                    ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary)]'
                    : 'border-[var(--outline-variant)] bg-[var(--surface-card)] hover:bg-[var(--surface-variant)]'
                }`}
              >
                <Highlighter className="h-3.5 w-3.5" />
                <span>تظليل</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTool((t) => (t === 'eraser' ? 'none' : 'eraser'));
                  setShowTintPanel(false);
                }}
                aria-pressed={activeTool === 'eraser'}
                className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg border px-2.5 text-xs font-bold whitespace-nowrap ${
                  activeTool === 'eraser'
                    ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary)]'
                    : 'border-[var(--outline-variant)] bg-[var(--surface-card)] hover:bg-[var(--surface-variant)]'
                }`}
              >
                <Eraser className="h-3.5 w-3.5" />
                <span>ممحاة</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowTintPanel((v) => !v);
                }}
                aria-pressed={showTintPanel}
                className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg border px-2.5 text-xs font-bold whitespace-nowrap ${
                  showTintPanel || currentPageTint
                    ? 'border-[var(--primary)] bg-[var(--surface-variant)] text-[var(--primary)]'
                    : 'border-[var(--outline-variant)] bg-[var(--surface-card)] hover:bg-[var(--surface-variant)]'
                }`}
              >
                <PaintBucket className="h-3.5 w-3.5" />
                <span>تلوين الصفحة</span>
              </button>

              <button
                type="button"
                onClick={() => void handleQuickCopyAll()}
                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-card)] px-2.5 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-variant)]"
                title="نسخ نصوص ملف PDF"
              >
                <Copy className="h-3.5 w-3.5 text-[var(--primary)]" />
                <span>نسخ النص</span>
              </button>
            </div>
          )}

          {/* Page Navigation */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => jumpToPage(currentPage - 1)}
              aria-label="الصفحة السابقة"
              className="inline-flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-card)] disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const parsed = Number.parseInt(pageInput, 10);
                if (!Number.isNaN(parsed)) jumpToPage(parsed);
              }}
              className="flex items-center gap-1 text-xs font-bold"
            >
              <input
                type="number"
                min={1}
                max={numPages}
                value={pageInput}
                onChange={(e) => setPageInput(e.target.value)}
                onBlur={() => {
                  const parsed = Number.parseInt(pageInput, 10);
                  if (!Number.isNaN(parsed)) {
                    jumpToPage(parsed);
                  } else {
                    setPageInput(String(currentPage));
                  }
                }}
                aria-label="رقم الصفحة"
                className="font-mono-nums w-11 rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-card)] px-1 py-1 text-center text-xs font-bold outline-none focus:border-[var(--primary)]"
              />
              <span className="text-[var(--on-surface-variant)]">
                / {toArabicDigits(numPages)}
              </span>
            </form>
            <button
              type="button"
              disabled={currentPage >= numPages}
              onClick={() => jumpToPage(currentPage + 1)}
              aria-label="الصفحة التالية"
              className="inline-flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-card)] disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          </div>

          {/* Zoom Controls or Extracted Text Actions */}
          {readerMode === 'pages' ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={zoom <= 0.6}
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
                aria-label="تصغير"
                className="inline-flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-card)] disabled:opacity-40"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                title="ملاءمة العرض"
                className="font-mono-nums min-h-[32px] rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-card)] px-2 text-xs font-bold"
              >
                {toArabicDigits(Math.round(zoom * 100))}%
              </button>
              <button
                type="button"
                disabled={zoom >= 2.25}
                onClick={() => setZoom((z) => Math.min(2.25, Number((z + 0.15).toFixed(2))))}
                aria-label="تكبير"
                className="inline-flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-card)] disabled:opacity-40"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={!combinedText.trim()}
                onClick={() => void copyStringToClipboard(combinedText, 'تم نسخ نصوص ملف PDF بالكامل.')}
                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-card)] px-2.5 text-xs font-bold disabled:opacity-40"
              >
                <Copy className="h-3.5 w-3.5 text-[var(--primary)]" />
                <span>نسخ الكل</span>
              </button>
              {onSaveExtractedAsDocument && (
                <button
                  type="button"
                  disabled={!combinedText.trim()}
                  onClick={handleSaveAsDoc}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-card)] px-2.5 text-xs font-bold text-[var(--primary)] disabled:opacity-40"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>حفظ كمستند</span>
                </button>
              )}
              {onImportPdfAsResearch && sourceFile && (
                <button
                  type="button"
                  onClick={handleConvertToResearch}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-[var(--primary)] px-2.5 text-xs font-bold text-[var(--on-primary)]"
                >
                  <GraduationCap className="h-3.5 w-3.5" />
                  <span>تحويل إلى بحث</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Stylus Pen & Highlighter Options Strip */}
      {pdfDoc && readerMode === 'pages' && activeTool !== 'none' && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--outline-variant)] bg-[var(--surface-card)] px-3 py-2 sm:px-4">
          <div className="flex flex-wrap items-center gap-2">
            {(activeTool === 'pen' || activeTool === 'highlighter') && (
              <>
                <div className="flex items-center gap-1.5">
                  {(activeTool === 'highlighter' ? HIGHLIGHT_COLORS : PEN_COLORS).map((c) => {
                    const selected =
                      activeTool === 'highlighter'
                        ? highlighterColor === c.value
                        : penColor === c.value;
                    return (
                      <button
                        key={c.value}
                        type="button"
                        title={c.label}
                        aria-label={c.label}
                        onClick={() =>
                          activeTool === 'highlighter'
                            ? setHighlighterColor(c.value)
                            : setPenColor(c.value)
                        }
                        className={`h-6 w-6 rounded-full border-2 transition-transform ${
                          selected
                            ? 'scale-110 border-[#9e1b32] ring-2 ring-[#9e1b32]/35'
                            : 'border-black/20 hover:scale-105'
                        }`}
                        style={{ backgroundColor: c.value }}
                      />
                    );
                  })}
                </div>

                <div className="flex items-center gap-1 border-r border-[var(--outline-subtle)] pr-2">
                  {PEN_WIDTH_PRESETS.map((w, idx) => (
                    <button
                      key={w.label}
                      type="button"
                      onClick={() => setWidthIdx(idx)}
                      className={`rounded-lg px-2 py-1 text-[11px] font-bold ${
                        widthIdx === idx
                          ? 'bg-[var(--primary)] text-[var(--on-primary)]'
                          : 'bg-[var(--surface-low)] text-[var(--on-surface-variant)]'
                      }`}
                    >
                      {w.label}
                    </button>
                  ))}
                </div>
              </>
            )}

            <button
              type="button"
              onClick={() => setPenOnly((v) => !v)}
              aria-pressed={penOnly}
              title="عند التفعيل يكتب القلم فقط ويتحرك التمرير بالإصبع"
              className={`inline-flex min-h-[28px] items-center gap-1 rounded-lg border px-2 text-[11px] font-bold ${
                penOnly
                  ? 'border-[#3f4a20] bg-[#3f4a20] text-white'
                  : 'border-[var(--outline-variant)] bg-[var(--surface-low)] text-[var(--on-surface-variant)]'
              }`}
            >
              <PenTool className="h-3 w-3" />
              <span>قلم فقط</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={currentPageStrokesCount === 0}
              onClick={handleUndoPage}
              className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-low)] px-2 text-[11px] font-bold disabled:opacity-40"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span>تراجع</span>
            </button>
            <button
              type="button"
              disabled={currentPageStrokesCount === 0}
              onClick={handleClearPageStrokes}
              className="inline-flex min-h-[28px] items-center gap-1 rounded-lg bg-[var(--error-container)] px-2 text-[11px] font-bold text-[var(--on-error-container)] disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>مسح الصفحة</span>
            </button>
          </div>
        </div>
      )}

      {/* Page Coloring / Tinting Palette Strip */}
      {pdfDoc && readerMode === 'pages' && showTintPanel && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--outline-variant)] bg-[var(--surface-card)] px-3 py-2 sm:px-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-[var(--on-surface-variant)]">
              لون صفحة {toArabicDigits(currentPage)}:
            </span>
            {PAGE_TINT_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                title={preset.label}
                onClick={() => handleApplyTintToPage(preset.value)}
                className={`h-7 w-7 rounded-full border-2 transition-transform ${
                  currentPageTint === preset.value
                    ? 'scale-110 border-[#9e1b32] ring-2 ring-[#9e1b32]/30'
                    : 'border-black/20 hover:scale-105'
                }`}
                style={{ backgroundColor: preset.value || '#ffffff' }}
              />
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleApplyTintToAll(currentPageTint)}
              className="rounded-lg bg-[var(--primary)] px-2.5 py-1 text-[11px] font-bold text-[var(--on-primary)]"
            >
              تطبيق اللون على الكل
            </button>
            <button
              type="button"
              onClick={() => setShowTintPanel(false)}
              className="rounded-lg border border-[var(--outline-variant)] px-2 py-1 text-[11px] font-bold"
            >
              إخفاء
            </button>
          </div>
        </div>
      )}

      {/* Search Bar inside PDF */}
      {pdfDoc && searchOpen && (
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--outline-variant)] bg-[var(--surface-card)] px-3 py-2 sm:px-4">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--on-surface-variant)]" />
            <input
              type="search"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث عن كلمة أو عبارة داخل ملف PDF..."
              className="w-full rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] py-2 pr-9 pl-3 text-xs font-bold outline-none focus:border-[var(--primary)]"
            />
          </div>
          {isExtractingText ? (
            <span className="text-xs font-bold text-[var(--on-surface-variant)]">
              جاري فهرسة النص...
            </span>
          ) : searchQuery.trim() ? (
            matches.length > 0 ? (
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-[var(--primary)]">
                  {toArabicDigits(activeMatchIdx + 1)} / {toArabicDigits(matches.length)} صفحة
                </span>
                <button
                  type="button"
                  onClick={() => handleStepMatch(-1)}
                  className="inline-flex min-h-[30px] min-w-[30px] items-center justify-center rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-low)]"
                  aria-label="النتيجة السابقة"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleStepMatch(1)}
                  className="inline-flex min-h-[30px] min-w-[30px] items-center justify-center rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-low)]"
                  aria-label="النتيجة التالية"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <span className="text-xs font-bold text-[var(--on-surface-variant)]">
                لا توجد نتائج مطابقة
              </span>
            )
          ) : null}
          <button
            type="button"
            onClick={() => {
              setSearchOpen(false);
              setSearchQuery('');
            }}
            aria-label="إغلاق البحث"
            className="inline-flex min-h-[30px] min-w-[30px] items-center justify-center rounded-lg bg-[var(--surface-low)] text-[var(--on-surface-variant)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main Content Area */}
      <div
        ref={scrollAreaRef}
        className={`relative flex-1 overflow-auto p-3 sm:p-5 ${
          isDragging ? 'bg-[var(--surface-variant)]/60' : ''
        }`}
      >
        {errorMsg && (
          <div className="mx-auto mb-4 max-w-3xl rounded-xl bg-[var(--error-container)] px-4 py-3 text-xs font-bold text-[var(--on-error-container)]">
            {errorMsg}
          </div>
        )}

        {isLoading ? (
          <div className="flex h-full min-h-[55vh] flex-col items-center justify-center gap-3 text-center">
            <div className="h-9 w-9 animate-spin rounded-full border-2 border-[var(--outline-subtle)] border-t-[var(--primary)]" />
            <p className="text-sm font-bold">جاري فتح ملف PDF...</p>
          </div>
        ) : pdfDoc ? (
          readerMode === 'pages' ? (
            <div className="mx-auto flex flex-col items-center gap-5 pb-10">
              {pageNumbers.map((pNum) => {
                const entry = annotations[pNum];
                return (
                  <PdfPageCanvas
                    key={`${fileName}_${pNum}`}
                    doc={pdfDoc}
                    pageNumber={pNum}
                    containerWidth={containerWidth}
                    zoom={zoom}
                    highlighted={activeMatchPage === pNum && searchQuery.trim().length > 0}
                    onVisible={handlePageVisible}
                    tool={activeTool}
                    penColor={effectiveColor}
                    penWidth={effectiveWidth}
                    penOnly={penOnly}
                    pageTint={entry?.tintColor ?? ''}
                    strokes={entry?.strokes}
                    onAddStroke={handleAddStroke}
                    onEraseAt={handleEraseAt}
                  />
                );
              })}
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-4 pb-10">
              {isExtractingText ? (
                <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-6 py-14 text-center">
                  <div className="h-8 w-8 animate-spin rounded-full border-2 border-[var(--outline-subtle)] border-t-[var(--primary)]" />
                  <p className="text-sm font-bold">جاري استخراج النص من صفحات PDF...</p>
                </div>
              ) : extractedPages.every((p) => !p.text.trim()) ? (
                <div className="rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-6 py-12 text-center">
                  <p className="text-sm font-bold">
                    هذا الملف لا يحتوي على طبقة نص قابلة للنسخ
                  </p>
                  <button
                    type="button"
                    onClick={() => setReaderMode('pages')}
                    className="mt-4 inline-flex min-h-[38px] items-center rounded-xl bg-[var(--primary)] px-4 text-xs font-bold text-[var(--on-primary)]"
                  >
                    العودة إلى الصفحات
                  </button>
                </div>
              ) : (
                extractedPages.map((pg) => {
                  const isMatch =
                    searchQuery.trim().length > 0 &&
                    pg.text.toLowerCase().includes(searchQuery.trim().toLowerCase());
                  return (
                    <article
                      key={pg.pageNumber}
                      id={`pdf-text-page-${pg.pageNumber}`}
                      className={`scroll-mt-4 rounded-2xl border bg-[var(--surface-card)] p-5 ${
                        isMatch && activeMatchPage === pg.pageNumber
                          ? 'border-[var(--primary)] ring-2 ring-[var(--primary)]/35'
                          : isMatch
                            ? 'border-[var(--primary)]/60'
                            : 'border-[var(--outline-variant)]'
                      }`}
                    >
                      <div className="mb-3 flex items-center justify-between border-b border-[var(--outline-subtle)] pb-2">
                        <span className="text-xs font-extrabold text-[var(--primary)]">
                          صفحة {toArabicDigits(pg.pageNumber)}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={!pg.text.trim()}
                            onClick={() => void handleCopySinglePage(pg.pageNumber, pg.text)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-low)] px-2 py-1 text-[11px] font-bold hover:border-[var(--primary)] disabled:opacity-40"
                          >
                            <Copy className="h-3 w-3 text-[var(--primary)]" />
                            <span>نسخ الصفحة</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setReaderMode('pages');
                              window.setTimeout(() => jumpToPage(pg.pageNumber), 60);
                            }}
                            className="text-[11px] font-bold text-[var(--on-surface-variant)] hover:text-[var(--primary)]"
                          >
                            عرض الصفحة
                          </button>
                        </div>
                      </div>
                      <p className="select-text whitespace-pre-wrap text-sm leading-8 text-[var(--on-surface)]">
                        {pg.text || 'صفحة فارغة أو تحتوي على صور فقط.'}
                      </p>
                    </article>
                  );
                })
              )}
            </div>
          )
        ) : (
          <div className="flex h-full min-h-[60vh] items-center justify-center p-4">
            <label className="flex w-full max-w-md cursor-pointer flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed border-[var(--outline-variant)] bg-[var(--surface-card)] px-6 py-16 text-center transition-colors hover:border-[var(--primary)]">
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--primary)] text-[var(--on-primary)] shadow-md">
                <Upload className="h-7 w-7" />
              </span>
              <span className="text-base font-extrabold text-[var(--on-surface)]">
                اختيار ملف PDF
              </span>
              <input
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleLoadFile(file);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        )}
      </div>
    </div>
  );
}
