import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface PdfExtractedPage {
  pageNumber: number;
  text: string;
}

export interface PdfTextExtractionResult {
  pageCount: number;
  pages: PdfExtractedPage[];
  fullText: string;
}

export interface PdfSearchMatch {
  pageNumber: number;
  count: number;
  snippet: string;
}

/**
 * Loads a PDF safely from a Uint8Array copy so pdf.js transferring the buffer
 * to its worker never detaches the caller's original bytes (needed for share/print/download).
 */
export async function openPdfDocument(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const loadingTask = pdfjsLib.getDocument({
    data: copy,
    useSystemFonts: true,
  });
  return loadingTask.promise;
}

interface PositionedTextRun {
  str: string;
  x: number;
  y: number;
  width: number;
  hasEOL: boolean;
}

const ARABIC_CHAR_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;

/**
 * Extracts text from a single PDF page while grouping runs into visual lines
 * and respecting Arabic RTL ordering when a line contains Arabic characters.
 */
export async function extractPdfPageText(
  doc: PDFDocumentProxy,
  pageNumber: number
): Promise<string> {
  const page = await doc.getPage(pageNumber);
  const content = await page.getTextContent();

  const runs: PositionedTextRun[] = [];
  for (const rawItem of content.items) {
    if (!('str' in rawItem)) continue;
    const str = rawItem.str;
    if (!str && !rawItem.hasEOL) continue;
    runs.push({
      str,
      x: rawItem.transform[4] ?? 0,
      y: rawItem.transform[5] ?? 0,
      width: rawItem.width ?? 0,
      hasEOL: Boolean(rawItem.hasEOL),
    });
  }

  if (runs.length === 0) return '';

  // Group into horizontal lines by Y tolerance
  const lines: Array<{ y: number; runs: PositionedTextRun[] }> = [];
  const Y_TOLERANCE = 4;

  for (const run of runs) {
    if (!run.str.trim()) {
      if (run.hasEOL && lines.length > 0) {
        // Explicit line break marker
      }
      continue;
    }
    let matched = lines.find((line) => Math.abs(line.y - run.y) <= Y_TOLERANCE);
    if (!matched) {
      matched = { y: run.y, runs: [] };
      lines.push(matched);
    }
    matched.runs.push(run);
  }

  // Sort lines top-to-bottom (higher PDF Y coordinate is higher on the page)
  lines.sort((a, b) => b.y - a.y);

  const formattedLines = lines.map((line) => {
    const joinedSample = line.runs.map((r) => r.str).join('');
    const isArabicLine = ARABIC_CHAR_RE.test(joinedSample);
    const ordered = [...line.runs].sort((a, b) => (isArabicLine ? b.x - a.x : a.x - b.x));

    let text = '';
    for (let i = 0; i < ordered.length; i++) {
      const part = ordered[i].str;
      if (!part) continue;
      if (i > 0 && !text.endsWith(' ') && !part.startsWith(' ')) {
        text += ' ';
      }
      text += part;
    }
    return text.replace(/\s+/g, ' ').trim();
  });

  // Insert blank line on larger vertical gaps to preserve paragraph separation
  const paragraphs: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const text = formattedLines[i];
    if (!text) continue;
    if (i > 0) {
      const gap = lines[i - 1].y - lines[i].y;
      if (gap > 22) {
        paragraphs.push('');
      }
    }
    paragraphs.push(text);
  }

  return paragraphs.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export async function extractAllPdfPagesText(
  bytes: Uint8Array
): Promise<PdfTextExtractionResult> {
  const doc = await openPdfDocument(bytes);
  try {
    const pages: PdfExtractedPage[] = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const text = await extractPdfPageText(doc, p);
      pages.push({ pageNumber: p, text });
    }
    const fullText = pages
      .map((p) => (p.text ? `--- صفحة ${p.pageNumber} ---\n${p.text}` : ''))
      .filter(Boolean)
      .join('\n\n');
    return {
      pageCount: doc.numPages,
      pages,
      fullText,
    };
  } finally {
    await doc.cleanup().catch(() => {});
  }
}

export function findPdfMatches(
  pages: PdfExtractedPage[],
  rawQuery: string
): PdfSearchMatch[] {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return [];

  const matches: PdfSearchMatch[] = [];
  for (const page of pages) {
    const lower = page.text.toLowerCase();
    let idx = lower.indexOf(query);
    if (idx === -1) continue;

    let count = 0;
    const firstIdx = idx;
    while (idx !== -1) {
      count++;
      idx = lower.indexOf(query, idx + query.length);
    }

    const start = Math.max(0, firstIdx - 28);
    const end = Math.min(page.text.length, firstIdx + query.length + 42);
    const prefix = start > 0 ? '…' : '';
    const suffix = end < page.text.length ? '…' : '';
    const snippet = `${prefix}${page.text.slice(start, end).replace(/\s+/g, ' ').trim()}${suffix}`;

    matches.push({
      pageNumber: page.pageNumber,
      count,
      snippet,
    });
  }

  return matches;
}

export function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}

export function formatPdfErrorAr(err: unknown): string {
  const name = err instanceof Error ? err.name : '';
  const msg = err instanceof Error ? err.message : '';
  if (name === 'PasswordException' || /password/i.test(msg)) {
    return 'هذا الملف محمي بكلمة مرور ولا يمكن فتحه مباشرة.';
  }
  if (name === 'InvalidPDFException' || /invalid pdf/i.test(msg)) {
    return 'ملف PDF غير صالح أو تالف.';
  }
  return 'تعذّرت قراءة ملف PDF. تأكد من صلاحية الملف وجرّب مرة أخرى.';
}
