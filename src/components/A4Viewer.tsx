import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Maximize2, Pencil, Printer, Share2, ZoomIn, ZoomOut } from 'lucide-react';
import type { A4Page, ShareTarget, ViewerTarget } from '../types';
import { paginateDocument, paginateResearch } from '../lib/a4Pagination';
import { schedulePrintAfterPaint } from '../lib/shareFile';
import { A4SheetRenderer } from './A4SheetRenderer';

const A4_WIDTH_PX = 794;
const A4_HEIGHT_PX = 1123;

interface A4ViewerProps {
  target: ViewerTarget;
  onClose: () => void;
  onEdit?: () => void;
  onPrintPages: (pages: A4Page[]) => void;
  onShare: (target: ShareTarget) => void;
}

export function A4Viewer({ target, onClose, onEdit, onPrintPages, onShare }: A4ViewerProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [fitScale, setFitScale] = useState(0.5);
  const [zoomMultiplier, setZoomMultiplier] = useState(1);

  const pages = useMemo<A4Page[]>(() => {
    if (target.kind === 'research') return paginateResearch(target.paper);
    return paginateDocument(target.doc);
  }, [target]);

  const title = target.kind === 'research' ? target.paper.title || 'معاينة البحث' : target.doc.title || 'معاينة المستند';

  useEffect(() => {
    const updateFit = () => {
      const containerWidth = scrollRef.current?.clientWidth ?? window.innerWidth;
      const available = Math.max(280, containerWidth - 32);
      const nextFit = Math.min(1, available / A4_WIDTH_PX);
      setFitScale(nextFit);
    };
    updateFit();
    window.addEventListener('resize', updateFit);
    return () => window.removeEventListener('resize', updateFit);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const activeScale = Math.min(1.5, Math.max(0.32, fitScale * zoomMultiplier));
  const scaledWidth = Math.round(A4_WIDTH_PX * activeScale);
  const scaledHeight = Math.round(A4_HEIGHT_PX * activeScale);

  const handlePrint = () => {
    onPrintPages(pages);
    schedulePrintAfterPaint();
  };

  const handleShare = () => {
    if (target.kind === 'research') {
      onShare({ kind: 'research', paper: target.paper });
    } else {
      onShare({ kind: 'document', doc: target.doc });
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex flex-col bg-[#22282a] text-white"
      role="dialog"
      aria-modal="true"
      aria-label={`معاينة A4: ${title}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#171c1e] px-3 py-2.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-white/15 px-2.5 text-xs font-extrabold text-white transition-colors hover:bg-white/25"
            aria-label="رجوع"
            title="رجوع"
          >
            <ArrowRight className="h-4 w-4" />
            <span>رجوع</span>
          </button>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-bold text-white sm:text-base">{title}</h2>
            <p className="font-mono-nums text-xs text-white/70">
              A4 · {pages.length} {pages.length === 1 ? 'صفحة' : pages.length === 2 ? 'صفحتان' : 'صفحات'} · {Math.round(activeScale * 100)}%
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoomMultiplier((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl bg-white/10 text-white transition-colors hover:bg-white/20"
            aria-label="تصغير"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoomMultiplier(1)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white/10 px-3 text-xs font-bold whitespace-nowrap text-white transition-colors hover:bg-white/20"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span>ملاءمة</span>
          </button>
          <button
            type="button"
            onClick={() => setZoomMultiplier((z) => Math.min(1.6, +(z + 0.15).toFixed(2)))}
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl bg-white/10 text-white transition-colors hover:bg-white/20"
            aria-label="تكبير"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleShare}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white/10 px-3.5 text-xs font-bold whitespace-nowrap text-white transition-colors hover:bg-white/20"
          >
            <Share2 className="h-4 w-4" />
            <span>مشاركة</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#9e1b32] px-4 text-xs font-bold whitespace-nowrap text-white transition-colors hover:bg-[#7d1426]"
          >
            <Printer className="h-4 w-4" />
            <span>طباعة / PDF</span>
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="flex flex-1 flex-col items-center gap-6 overflow-auto px-4 py-6 pb-14"
      >
        {pages.map((page, idx) => (
          <div
            key={`${page.kind}_${page.pageNumber}`}
            className="relative shrink-0 overflow-hidden bg-white shadow-2xl"
            style={{ width: scaledWidth, height: scaledHeight }}
          >
            {idx === 0 && onEdit && (
              <button
                type="button"
                onClick={onEdit}
                title="تعديل القالب"
                aria-label="تعديل القالب"
                className="no-print absolute top-3 left-3 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#9e1b32] text-white shadow-lg ring-2 ring-white/90 transition-transform hover:scale-105 hover:bg-[#7d1426]"
              >
                <Pencil className="h-4 w-4" />
              </button>
            )}
            <div className="flex justify-center" style={{ width: scaledWidth, height: scaledHeight }}>
              <A4SheetRenderer page={page} scale={activeScale} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
