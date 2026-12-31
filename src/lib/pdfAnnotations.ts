import { BlendMode, PDFDocument, rgb } from 'pdf-lib';

export type PdfAnnotationTool = 'none' | 'pen' | 'highlighter' | 'eraser';

export interface PdfStrokePoint {
  /** Normalized horizontal coordinate in [0..1] relative to page width */
  x: number;
  /** Normalized vertical coordinate in [0..1] relative to page height */
  y: number;
  /** Pointer pressure in [0..1] (defaults to 0.5 when unavailable) */
  pressure: number;
}

export interface PdfStroke {
  id: string;
  tool: 'pen' | 'highlighter';
  color: string;
  /** Normalized stroke width relative to page width */
  width: number;
  points: PdfStrokePoint[];
}

export interface PdfPageAnnotation {
  strokes: PdfStroke[];
  tintColor: string;
}

export type PdfAnnotationsMap = Record<number, PdfPageAnnotation>;

export const PEN_COLORS = [
  { label: 'أسود', value: '#111111' },
  { label: 'قرمزي', value: '#9e1b32' },
  { label: 'أزرق', value: '#1d4ed8' },
  { label: 'زيتوني', value: '#3f4a20' },
  { label: 'أصفر', value: '#eab308' },
  { label: 'أخضر', value: '#16a34a' },
  { label: 'وردي', value: '#db2777' },
];

export const HIGHLIGHT_COLORS = [
  { label: 'أصفر', value: '#fde047' },
  { label: 'أخضر', value: '#86efac' },
  { label: 'سماوي', value: '#7dd3fc' },
  { label: 'وردي', value: '#f9a8d4' },
  { label: 'برتقالي', value: '#fdba74' },
];

export const PAGE_TINT_PRESETS = [
  { label: 'بدون لون', value: '' },
  { label: 'أصفر دافئ', value: '#fef3c7' },
  { label: 'كريمي', value: '#f5ebe0' },
  { label: 'أخضر فاتح', value: '#dcfce7' },
  { label: 'أزرق فاتح', value: '#dbeafe' },
  { label: 'وردي فاتح', value: '#fce7f3' },
  { label: 'رمادي هادئ', value: '#e5e7eb' },
];

export const PEN_WIDTH_PRESETS = [
  { label: 'رفيع', pen: 0.0024, highlighter: 0.018 },
  { label: 'متوسط', pen: 0.0044, highlighter: 0.028 },
  { label: 'عريض', pen: 0.0076, highlighter: 0.042 },
];

export function hasAnyAnnotations(map: PdfAnnotationsMap): boolean {
  return Object.values(map).some(
    (entry) => entry.strokes.length > 0 || Boolean(entry.tintColor)
  );
}

/**
 * Draws one normalized stroke onto any 2D canvas context.
 * Uses variable pressure segments for pen strokes and translucent multiply ink for highlighters.
 */
export function drawStrokeOnContext(
  ctx: CanvasRenderingContext2D,
  stroke: PdfStroke,
  canvasWidth: number,
  canvasHeight: number
): void {
  const pts = stroke.points;
  if (pts.length === 0) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;

  if (stroke.tool === 'highlighter') {
    ctx.globalAlpha = 0.36;
    ctx.globalCompositeOperation = 'multiply';
    ctx.lineWidth = Math.max(4, stroke.width * canvasWidth);
    ctx.beginPath();
    ctx.moveTo(pts[0].x * canvasWidth, pts[0].y * canvasHeight);
    if (pts.length === 1) {
      ctx.lineTo(pts[0].x * canvasWidth + 0.1, pts[0].y * canvasHeight + 0.1);
    } else {
      for (let i = 1; i < pts.length - 1; i += 1) {
        const midX = ((pts[i].x + pts[i + 1].x) / 2) * canvasWidth;
        const midY = ((pts[i].y + pts[i + 1].y) / 2) * canvasHeight;
        ctx.quadraticCurveTo(pts[i].x * canvasWidth, pts[i].y * canvasHeight, midX, midY);
      }
      const last = pts[pts.length - 1];
      ctx.lineTo(last.x * canvasWidth, last.y * canvasHeight);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Pen stroke with stylus pressure modulation
  const baseWidth = Math.max(1.2, stroke.width * canvasWidth);
  if (pts.length === 1) {
    const p = pts[0];
    const r = (baseWidth * (0.55 + Math.max(0.15, p.pressure) * 0.9)) / 2;
    ctx.beginPath();
    ctx.arc(p.x * canvasWidth, p.y * canvasHeight, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  for (let i = 1; i < pts.length; i += 1) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const avgPressure = (prev.pressure + curr.pressure) / 2;
    const w = baseWidth * (0.5 + Math.max(0.15, Math.min(1, avgPressure)) * 0.95);
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(prev.x * canvasWidth, prev.y * canvasHeight);
    if (i < pts.length - 1) {
      const next = pts[i + 1];
      const midX = ((curr.x + next.x) / 2) * canvasWidth;
      const midY = ((curr.y + next.y) / 2) * canvasHeight;
      ctx.quadraticCurveTo(curr.x * canvasWidth, curr.y * canvasHeight, midX, midY);
    } else {
      ctx.lineTo(curr.x * canvasWidth, curr.y * canvasHeight);
    }
    ctx.stroke();
  }

  ctx.restore();
}

export function isPointNearStroke(
  stroke: PdfStroke,
  normX: number,
  normY: number,
  threshold = 0.028
): boolean {
  const effectiveThreshold = Math.max(threshold, stroke.width * 1.15);
  const tSq = effectiveThreshold * effectiveThreshold;
  for (const pt of stroke.points) {
    const dx = pt.x - normX;
    const dy = pt.y - normY;
    if (dx * dx + dy * dy <= tSq) return true;
  }
  return false;
}

function hexToRgbUnit(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) return null;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return null;
  return { r: r / 255, g: g / 255, b: b / 255 };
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

/**
 * Burns page background tints and stylus/highlighter strokes directly into a copy of the PDF bytes
 * so downloaded, printed, or shared PDFs preserve every annotation.
 */
export async function exportAnnotatedPdfBytes(
  originalBytes: Uint8Array,
  annotations: PdfAnnotationsMap
): Promise<Uint8Array> {
  if (!hasAnyAnnotations(annotations)) {
    const copy = new Uint8Array(originalBytes.byteLength);
    copy.set(originalBytes);
    return copy;
  }

  const pdfDoc = await PDFDocument.load(originalBytes);
  const pages = pdfDoc.getPages();

  for (let idx = 0; idx < pages.length; idx += 1) {
    const pageNum = idx + 1;
    const entry = annotations[pageNum];
    if (!entry) continue;

    const page = pages[idx];
    const { width, height } = page.getSize();

    // 1. Page color tint (Multiply blend keeps underlying PDF text razor sharp)
    if (entry.tintColor) {
      const color = hexToRgbUnit(entry.tintColor);
      if (color) {
        page.drawRectangle({
          x: 0,
          y: 0,
          width,
          height,
          color: rgb(color.r, color.g, color.b),
          opacity: 0.72,
          blendMode: BlendMode.Multiply,
        });
      }
    }

    // 2. Stylus / highlighter strokes rendered to a crisp transparent overlay PNG
    if (entry.strokes.length > 0) {
      const scale = Math.min(2.2, 1600 / Math.max(width, height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        for (const stroke of entry.strokes) {
          drawStrokeOnContext(ctx, stroke, canvas.width, canvas.height);
        }
        const pngBytes = await dataUrlToBytes(canvas.toDataURL('image/png'));
        const pngImage = await pdfDoc.embedPng(pngBytes);
        page.drawImage(pngImage, {
          x: 0,
          y: 0,
          width,
          height,
        });
      }
    }
  }

  return pdfDoc.save();
}
