import { useCallback, useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import {
  drawStrokeOnContext,
  type PdfAnnotationTool,
  type PdfStroke,
  type PdfStrokePoint,
} from '../lib/pdfAnnotations';
import { toArabicDigits } from '../lib/researchStructure';

interface PdfPageCanvasProps {
  doc: PDFDocumentProxy;
  pageNumber: number;
  containerWidth: number;
  zoom: number;
  highlighted?: boolean;
  showPageBadge?: boolean;
  onVisible?: (pageNumber: number) => void;
  // Annotation & styling props (optional for read-only previews)
  tool?: PdfAnnotationTool;
  penColor?: string;
  penWidth?: number;
  penOnly?: boolean;
  pageTint?: string;
  strokes?: PdfStroke[];
  onAddStroke?: (pageNumber: number, stroke: PdfStroke) => void;
  onEraseAt?: (pageNumber: number, normX: number, normY: number) => void;
}

const EMPTY_STROKES: PdfStroke[] = [];

export function PdfPageCanvas({
  doc,
  pageNumber,
  containerWidth,
  zoom,
  highlighted = false,
  showPageBadge = true,
  onVisible,
  tool = 'none',
  penColor = '#111111',
  penWidth = 0.0044,
  penOnly = false,
  pageTint = '',
  strokes = EMPTY_STROKES,
  onAddStroke,
  onEraseAt,
}: PdfPageCanvasProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const inkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeStrokeRef = useRef<PdfStroke | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const isErasingRef = useRef<boolean>(false);

  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [rendering, setRendering] = useState(true);
  const [error, setError] = useState(false);

  // Track visibility so the toolbar shows the current page as the user scrolls
  useEffect(() => {
    if (!onVisible || !wrapperRef.current) return;
    const node = wrapperRef.current;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.35) {
            onVisible(pageNumber);
          }
        }
      },
      { threshold: [0.35, 0.65] }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [onVisible, pageNumber]);

  const redrawInkLayer = useCallback(
    (extraStroke?: PdfStroke | null) => {
      const inkCanvas = inkCanvasRef.current;
      if (!inkCanvas) return;
      const ctx = inkCanvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, inkCanvas.width, inkCanvas.height);
      for (const stroke of strokes) {
        drawStrokeOnContext(ctx, stroke, inkCanvas.width, inkCanvas.height);
      }
      if (extraStroke) {
        drawStrokeOnContext(ctx, extraStroke, inkCanvas.width, inkCanvas.height);
      }
    },
    [strokes]
  );

  // Render the base PDF page pixels
  useEffect(() => {
    let active = true;
    let renderTask: RenderTask | null = null;

    const renderPage = async () => {
      setRendering(true);
      setError(false);
      try {
        const page = await doc.getPage(pageNumber);
        if (!active) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const safeWidth = Math.max(240, Math.min(containerWidth - 16, 1080));
        const fitScale = safeWidth / baseViewport.width;
        const cssScale = fitScale * zoom;
        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);

        const cssViewport = page.getViewport({ scale: cssScale });
        const renderViewport = page.getViewport({ scale: cssScale * dpr });

        const canvas = canvasRef.current;
        const inkCanvas = inkCanvasRef.current;
        if (!canvas || !active) return;

        const cssW = Math.floor(cssViewport.width);
        const cssH = Math.floor(cssViewport.height);
        const pxW = Math.max(1, Math.floor(renderViewport.width));
        const pxH = Math.max(1, Math.floor(renderViewport.height));

        canvas.width = pxW;
        canvas.height = pxH;
        canvas.style.width = `${cssW}px`;
        canvas.style.height = `${cssH}px`;

        if (inkCanvas) {
          inkCanvas.width = pxW;
          inkCanvas.height = pxH;
          inkCanvas.style.width = `${cssW}px`;
          inkCanvas.style.height = `${cssH}px`;
        }

        setSize({ width: cssW, height: cssH });

        renderTask = page.render({
          canvas,
          viewport: renderViewport,
        });
        await renderTask.promise;
        if (active) {
          setRendering(false);
          redrawInkLayer(activeStrokeRef.current);
        }
      } catch (err) {
        const isCancel =
          err instanceof Error && err.name === 'RenderingCancelledException';
        if (!isCancel && active) {
          setError(true);
          setRendering(false);
        }
      }
    };

    void renderPage();

    return () => {
      active = false;
      if (renderTask) {
        try {
          renderTask.cancel();
        } catch {
          // ignore cancellation errors
        }
      }
    };
  }, [doc, pageNumber, containerWidth, zoom, redrawInkLayer]);

  // Keep ink overlay synced when strokes change or page resizes
  useEffect(() => {
    redrawInkLayer(activeStrokeRef.current);
  }, [strokes, size, redrawInkLayer]);

  const toNormalizedPoint = (e: React.PointerEvent<HTMLCanvasElement>): PdfStrokePoint | null => {
    const inkCanvas = inkCanvasRef.current;
    if (!inkCanvas) return null;
    const rect = inkCanvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const pressure =
      e.pointerType === 'pen' && e.pressure > 0 ? Math.min(1, e.pressure) : 0.55;
    return { x, y, pressure };
  };

  const canHandlePointer = (e: React.PointerEvent<HTMLCanvasElement>): boolean => {
    if (tool === 'none') return false;
    // Palm rejection: when "قلم فقط" is active, ignore fingers so they scroll cleanly
    if (penOnly && e.pointerType === 'touch') return false;
    return true;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canHandlePointer(e)) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const pt = toNormalizedPoint(e);
    if (!pt) return;

    e.preventDefault();
    e.stopPropagation();

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore unsupported capture
    }

    activePointerIdRef.current = e.pointerId;

    if (tool === 'eraser') {
      isErasingRef.current = true;
      onEraseAt?.(pageNumber, pt.x, pt.y);
      return;
    }

    const stroke: PdfStroke = {
      id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      tool: tool === 'highlighter' ? 'highlighter' : 'pen',
      color: penColor,
      width: penWidth,
      points: [pt],
    };
    activeStrokeRef.current = stroke;
    redrawInkLayer(stroke);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    const pt = toNormalizedPoint(e);
    if (!pt) return;

    e.preventDefault();

    if (isErasingRef.current && tool === 'eraser') {
      onEraseAt?.(pageNumber, pt.x, pt.y);
      return;
    }

    const current = activeStrokeRef.current;
    if (!current) return;

    // Coalesced events provide ultra-smooth stylus curves on S Pen / Apple Pencil
    const native = e.nativeEvent as PointerEvent & {
      getCoalescedEvents?: () => PointerEvent[];
    };
    const inkCanvas = inkCanvasRef.current;
    const rect = inkCanvas?.getBoundingClientRect();

    const coalesced = native.getCoalescedEvents?.();
    if (coalesced && coalesced.length > 0 && rect && rect.width > 0 && rect.height > 0) {
      for (const ev of coalesced) {
        current.points.push({
          x: Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width)),
          y: Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height)),
          pressure:
            ev.pointerType === 'pen' && ev.pressure > 0 ? Math.min(1, ev.pressure) : 0.55,
        });
      }
    } else {
      current.points.push(pt);
    }

    redrawInkLayer(current);
  };

  const finishPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    activePointerIdRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore release errors
    }

    if (isErasingRef.current) {
      isErasingRef.current = false;
      return;
    }

    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;
    if (finished && finished.points.length > 0) {
      onAddStroke?.(pageNumber, finished);
    } else {
      redrawInkLayer(null);
    }
  };

  const isDrawingActive = tool !== 'none';
  const cursorClass =
    tool === 'eraser'
      ? 'cursor-cell'
      : tool === 'pen' || tool === 'highlighter'
        ? 'cursor-crosshair'
        : '';

  return (
    <div
      ref={wrapperRef}
      id={`pdf-page-${pageNumber}`}
      className="flex flex-col items-center gap-2 scroll-mt-4"
    >
      <div
        className={`relative overflow-hidden rounded-lg border bg-white shadow-sm transition-shadow ${
          highlighted
            ? 'border-[var(--primary)] ring-2 ring-[var(--primary)]/40'
            : 'border-[var(--outline-variant)]'
        }`}
        style={
          size
            ? { width: size.width, minHeight: size.height }
            : { width: Math.max(240, Math.min(containerWidth - 16, 720)), minHeight: 340 }
        }
      >
        <canvas ref={canvasRef} className="block max-w-none" />

        {/* Subtle full-page color tint layer (multiply keeps PDF text sharp) */}
        {pageTint && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 mix-blend-multiply transition-colors"
            style={{ backgroundColor: pageTint, opacity: 0.72 }}
          />
        )}

        {/* Pressure-sensitive stylus & highlighter ink layer */}
        <canvas
          ref={inkCanvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishPointer}
          onPointerCancel={finishPointer}
          className={`absolute inset-0 block max-w-none ${
            isDrawingActive ? `pointer-events-auto ${cursorClass}` : 'pointer-events-none'
          }`}
          style={{
            touchAction: isDrawingActive && !penOnly ? 'none' : 'pan-y pinch-zoom',
          }}
        />

        {rendering && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-white/75 text-xs font-bold text-[#4a5328]">
            جاري عرض الصفحة {toArabicDigits(pageNumber)}...
          </div>
        )}
        {error && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#fbf7f6] p-4 text-center text-xs font-bold text-[#9e1b32]">
            تعذّر عرض الصفحة {toArabicDigits(pageNumber)}
          </div>
        )}
      </div>
      {showPageBadge && (
        <span className="text-[11px] font-bold text-[var(--on-surface-variant)]">
          صفحة {toArabicDigits(pageNumber)}
        </span>
      )}
    </div>
  );
}
