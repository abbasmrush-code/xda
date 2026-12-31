import type { ResearchPaper, ResearchSection } from '../types';
import { createId } from './db';
import { extractAllPdfPagesText, formatPdfErrorAr } from './pdfReader';
import { ensureIraqiResearch } from './researchStructure';

interface ParsedParagraph {
  text: string;
  isHeading: boolean;
}

const HEADING_PATTERNS = [
  /^(المقدمة|مقدمة|التمهيد|تمهيد|الخاتمة|خاتمة|النتائج|التوصيات|المصادر والمراجع|المصادر|المراجع|قائمة المصادر|قائمة المراجع|الملخص|الإهداء|الشكر والتقدير)\s*[:\-–]?$/,
  /^(الفصل|المبحث|المطلب|الباب|المحور|الفرع)\s+(الأول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر|\d+)/,
  /^(أولاً|ثانياً|ثالثاً|رابعاً|خامساً|سادساً|سابعاً|ثامناً)\s*[:\-–]/,
  /^(Chapter|Section|Introduction|Conclusion|References)\b/i,
];

function looksLikeHeading(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 95) return false;
  if (/[.!؟،؛]$/.test(trimmed) && trimmed.length > 42) return false;
  return HEADING_PATTERNS.some((pattern) => pattern.test(trimmed));
}

function readUint16LE(view: DataView, offset: number): number {
  return view.getUint16(offset, true);
}

function readUint32LE(view: DataView, offset: number): number {
  return view.getUint32(offset, true);
}

async function inflateRaw(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('المتصفح لا يدعم فك ضغط ملفات Word محلياً. جرّب متصفحاً حديثاً أو ملف .txt.');
  }
  const safeBytes = new Uint8Array(compressed.byteLength);
  safeBytes.set(compressed);
  const stream = new Blob([safeBytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const buffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(buffer);
}

/**
 * Pure client-side ZIP entry extractor for .docx files (supports STORE method 0 and DEFLATE method 8).
 */
async function extractZipEntry(buffer: ArrayBuffer, targetPath: string): Promise<string | null> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const decoder = new TextDecoder('utf-8');

  // Locate End of Central Directory (EOCD) record signature 0x06054b50
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65558);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (readUint32LE(view, i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset === -1) {
    throw new Error('الملف المحدد ليس أرشيف docx صالحاً.');
  }

  const totalEntries = readUint16LE(view, eocdOffset + 10);
  let cdOffset = readUint32LE(view, eocdOffset + 16);

  for (let i = 0; i < totalEntries; i++) {
    if (cdOffset + 46 > bytes.length || readUint32LE(view, cdOffset) !== 0x02014b50) {
      break;
    }
    const compressionMethod = readUint16LE(view, cdOffset + 10);
    const compressedSize = readUint32LE(view, cdOffset + 20);
    const fileNameLen = readUint16LE(view, cdOffset + 28);
    const extraLen = readUint16LE(view, cdOffset + 30);
    const commentLen = readUint16LE(view, cdOffset + 32);
    const localHeaderOffset = readUint32LE(view, cdOffset + 42);

    const fileNameBytes = bytes.slice(cdOffset + 46, cdOffset + 46 + fileNameLen);
    const fileName = decoder.decode(fileNameBytes);

    if (fileName === targetPath) {
      if (readUint32LE(view, localHeaderOffset) !== 0x04034b50) {
        throw new Error('تعذّر قراءة بيانات داخل ملف Word.');
      }
      const localNameLen = readUint16LE(view, localHeaderOffset + 26);
      const localExtraLen = readUint16LE(view, localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
      const compressedData = bytes.slice(dataStart, dataStart + compressedSize);

      if (compressionMethod === 0) {
        return decoder.decode(compressedData);
      }
      if (compressionMethod === 8) {
        const inflated = await inflateRaw(compressedData);
        return decoder.decode(inflated);
      }
      throw new Error('طريقة ضغط ملف Word غير مدعومة.');
    }

    cdOffset += 46 + fileNameLen + extraLen + commentLen;
  }

  return null;
}

function parseDocxXml(xmlText: string): ParsedParagraph[] {
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlText, 'application/xml');
  const parseError = xmlDoc.querySelector('parsererror');
  if (parseError) {
    throw new Error('تعذّر تحليل بنية XML داخل ملف Word.');
  }

  const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const paragraphs = Array.from(xmlDoc.getElementsByTagNameNS(W_NS, 'p'));
  const results: ParsedParagraph[] = [];

  for (const p of paragraphs) {
    const textNodes = Array.from(p.getElementsByTagNameNS(W_NS, 't'));
    const brNodes = Array.from(p.getElementsByTagNameNS(W_NS, 'br'));
    const raw = textNodes.map((n) => n.textContent ?? '').join('').trim();
    if (!raw) continue;

    // Detect explicit Word Heading styles
    const pStyle = p.getElementsByTagNameNS(W_NS, 'pStyle')[0];
    const styleVal = pStyle?.getAttributeNS(W_NS, 'val') ?? pStyle?.getAttribute('w:val') ?? '';
    const isStyleHeading = /^(heading|title|subtitle|toc\s*heading)/i.test(styleVal);

    // Detect short bold-only paragraphs
    const runs = Array.from(p.getElementsByTagNameNS(W_NS, 'r'));
    const allBold =
      runs.length > 0 &&
      raw.length <= 75 &&
      runs.every((r) => {
        const t = r.getElementsByTagNameNS(W_NS, 't')[0]?.textContent?.trim();
        if (!t) return true;
        return r.getElementsByTagNameNS(W_NS, 'b').length > 0;
      });

    const hasBreak = brNodes.length > 0;
    const isHeading = isStyleHeading || (!hasBreak && allBold && raw.length <= 70) || looksLikeHeading(raw);

    results.push({ text: raw, isHeading });
  }

  return results;
}

function groupIntoSections(paragraphs: ParsedParagraph[], fallbackTitle: string): {
  title: string;
  sections: ResearchSection[];
} {
  if (paragraphs.length === 0) {
    return {
      title: fallbackTitle,
      sections: [
        {
          id: createId('sec'),
          title: 'المقدمة',
          content: '',
        },
      ],
    };
  }

  let detectedTitle = fallbackTitle;
  const sections: ResearchSection[] = [];
  let currentTitle = '';
  let currentBody: string[] = [];
  let startIndex = 0;

  // Use first short paragraph as document title if it isn't a generic section name
  const first = paragraphs[0];
  if (
    first &&
    first.text.length <= 120 &&
    !/^(المقدمة|مقدمة|الفصل|المبحث|أولاً)/.test(first.text)
  ) {
    detectedTitle = first.text;
    startIndex = 1;
  }

  const flush = () => {
    const content = currentBody.join('\n\n').trim();
    if (!currentTitle && !content) return;
    sections.push({
      id: createId('sec'),
      title: currentTitle || 'المقدمة',
      content,
    });
    currentTitle = '';
    currentBody = [];
  };

  for (let i = startIndex; i < paragraphs.length; i++) {
    const p = paragraphs[i];
    if (p.isHeading) {
      flush();
      currentTitle = p.text;
    } else {
      currentBody.push(p.text);
    }
  }
  flush();

  if (sections.length === 0) {
    sections.push({
      id: createId('sec'),
      title: 'محتوى البحث',
      content: paragraphs.map((p) => p.text).join('\n\n'),
    });
  }

  return { title: detectedTitle, sections };
}

export async function importResearchFile(file: File): Promise<ResearchPaper> {
  const cleanName = file.name.replace(/\.(docx|doc|txt|pdf)$/i, '').trim() || 'بحث مستورد';
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  let paragraphs: ParsedParagraph[] = [];

  if (ext === 'pdf' || file.type === 'application/pdf') {
    try {
      const buffer = await file.arrayBuffer();
      const result = await extractAllPdfPagesText(new Uint8Array(buffer));
      const nonEmptyPages = result.pages.filter((p) => p.text.trim().length > 0);
      if (nonEmptyPages.length === 0) {
        throw new Error(
          'هذا الملف لا يحتوي على نص قابل للاستخراج (قد يكون مصوّراً). يمكنك فتحه في «قارئ PDF» لقراءته.'
        );
      }
      const sections: ResearchSection[] = nonEmptyPages.map((p) => ({
        id: createId('sec'),
        title: `صفحة ${p.pageNumber}`,
        content: p.text,
      }));
      return ensureIraqiResearch({
        id: createId('res'),
        university: '',
        college: '',
        title: cleanName,
        author: '',
        supervisor: '',
        year: '1447 هـ - 2026 م',
        includeCover: true,
        includeToc: true,
        includeBorder: true,
        sections,
        updatedAt: Date.now(),
        syncStatus: 'pending',
      });
    } catch (err) {
      if (err instanceof Error && /[\u0600-\u06FF]/.test(err.message)) {
        throw err;
      }
      throw new Error(formatPdfErrorAr(err));
    }
  } else if (ext === 'docx') {
    const buffer = await file.arrayBuffer();
    const xml = await extractZipEntry(buffer, 'word/document.xml');
    if (!xml) {
      throw new Error('لم يتم العثور على محتوى word/document.xml داخل الملف.');
    }
    paragraphs = parseDocxXml(xml);
  } else if (ext === 'txt') {
    const text = await file.text();
    paragraphs = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => ({ text: line, isHeading: looksLikeHeading(line) }));
  } else if (ext === 'doc') {
    // Legacy .doc binary fallback: extract readable text chunks if possible
    const buffer = await file.arrayBuffer();
    const decoder = new TextDecoder('utf-8', { fatal: false });
    const raw = decoder.decode(buffer);
    const cleaned = raw
      .replace(/[^\u0600-\u06FF\u0750-\u077F\w\s.,:;!?()\-–\n]/g, ' ')
      .replace(/[ \t]{2,}/g, ' ');
    paragraphs = cleaned
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 6)
      .map((l) => ({ text: l, isHeading: looksLikeHeading(l) }));
    if (paragraphs.length === 0) {
      throw new Error('صيغة .doc القديمة غير مدعومة بالكامل محلياً. يرجى حفظ الملف بصيغة .docx أو .pdf أو .txt.');
    }
  } else {
    throw new Error('يرجى اختيار ملف بصيغة .docx أو .doc أو .pdf أو .txt.');
  }

  const { title, sections } = groupIntoSections(paragraphs, cleanName);

  return ensureIraqiResearch({
    id: createId('res'),
    university: '',
    college: '',
    title,
    author: '',
    supervisor: '',
    year: '1447 هـ - 2026 م',
    includeCover: true,
    includeToc: true,
    includeBorder: true,
    sections,
    updatedAt: Date.now(),
    syncStatus: 'pending',
  });
}
