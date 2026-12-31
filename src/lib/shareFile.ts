import type { ResearchPaper, StudyDocument } from '../types';

export type ShareOutcome = 'shared' | 'downloaded' | 'unsupported' | 'cancelled';

export function sanitizeFileName(raw: string, ext: string): string {
  const cleaned = raw
    .trim()
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .slice(0, 80);
  const base = cleaned || 'kalimat-file';
  return base.toLowerCase().endsWith(`.${ext.toLowerCase()}`) ? base : `${base}.${ext}`;
}

export function triggerDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function isAbortError(err: unknown): boolean {
  return (
    err instanceof Error &&
    (err.name === 'AbortError' || err.message.toLowerCase().includes('abort'))
  );
}

export function canShareFileNatively(file: File): boolean {
  if (typeof navigator === 'undefined') return false;
  if (typeof navigator.share !== 'function') return false;
  if (typeof navigator.canShare === 'function') {
    try {
      return navigator.canShare({ files: [file] });
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Shares an actual `File` object via the OS share sheet (WhatsApp, Telegram, Gmail, Drive, AirDrop, etc.).
 * IMPORTANT: Never passes `text` alongside `files`, because many Android/iOS browsers strip the file
 * or fail to attach it when both are provided. Never silently falls back to clipboard copying.
 */
export async function shareNativeFile(file: File, title?: string): Promise<ShareOutcome> {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return 'unsupported';
  }
  if (!canShareFileNatively(file)) {
    return 'unsupported';
  }
  try {
    await navigator.share({
      title: title?.trim() || file.name,
      files: [file],
    });
    return 'shared';
  } catch (err) {
    if (isAbortError(err)) return 'cancelled';
    return 'unsupported';
  }
}

export function canShareTextNatively(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
}

export async function shareNativeText(payload: {
  title?: string;
  text?: string;
  url?: string;
}): Promise<ShareOutcome> {
  if (!canShareTextNatively()) return 'unsupported';
  const data: ShareData = {};
  if (payload.title?.trim()) data.title = payload.title.trim();
  if (payload.text?.trim()) data.text = payload.text.trim();
  if (payload.url?.trim()) data.url = payload.url.trim();
  if (!data.title && !data.text && !data.url) return 'unsupported';
  try {
    await navigator.share(data);
    return 'shared';
  } catch (err) {
    if (isAbortError(err)) return 'cancelled';
    return 'unsupported';
  }
}

export function formatDocumentForShare(doc: StudyDocument): string {
  if (doc.examTemplate) {
    return doc.content.trim() || doc.title.trim() || 'قالب اسئلة جاهزة';
  }
  const lines = [
    doc.title.trim() || 'ملف بدون عنوان',
    `التصنيف: ${doc.category} · النوع: ${doc.typeLabel}`,
    '—'.repeat(24),
    doc.content.trim(),
  ];
  return lines.join('\n').trim();
}

export function formatResearchForShare(paper: ResearchPaper): string {
  const academic = paper.academic;
  if (!academic) {
    const headerLines = [
      paper.university.trim(),
      paper.college.trim(),
      '',
      paper.title.trim() || 'بحث جامعي بدون عنوان',
      paper.author.trim() ? `إعداد الطالب/الباحث: ${paper.author.trim()}` : '',
      paper.supervisor.trim() ? `بإشراف: ${paper.supervisor.trim()}` : '',
      paper.year.trim() ? `العام الجامعي: ${paper.year.trim()}` : '',
    ].filter(Boolean);

    const sectionBlocks = paper.sections.map((sec, idx) => {
      const heading = sec.title.trim() || `القسم ${idx + 1}`;
      return `\n\n${heading}\n${'—'.repeat(20)}\n${sec.content.trim()}`;
    });

    return `${headerLines.join('\n')}${sectionBlocks.join('')}`.trim();
  }

  const out: string[] = [
    academic.cover.republic.trim(),
    academic.cover.ministry.trim(),
    academic.cover.universityCollege.trim(),
    academic.cover.department.trim(),
    '',
    paper.title.trim() || 'بحث جامعي بدون عنوان',
    academic.cover.submissionStatement.trim(),
    paper.author.trim() ? `إعداد الطالب: ${paper.author.trim()}` : '',
    paper.supervisor.trim() ? `بإشراف: ${paper.supervisor.trim()}` : '',
    [academic.cover.hijriYear.trim(), academic.cover.gregorianYear.trim()].filter(Boolean).join(' - '),
  ].filter((x, i) => i === 4 || Boolean(x));

  const pushBlock = (heading: string, body: string) => {
    if (!body.trim()) return;
    out.push(`\n\n${heading}\n${'—'.repeat(20)}\n${body.trim()}`);
  };

  pushBlock(
    'الآية القرآنية',
    [academic.preliminary.quranBasmala, academic.preliminary.quranVerse, academic.preliminary.quranSurah]
      .filter(Boolean)
      .join('\n')
  );
  pushBlock('الإهداء', academic.preliminary.dedication);
  pushBlock('الشكر والتقدير', academic.preliminary.acknowledgement);

  const numberedPages = academic.numberedPages ?? [];
  numberedPages.forEach((pg, idx) => {
    if (!pg.title.trim() && !pg.content.trim()) return;
    pushBlock(pg.title.trim() || `صفحة ${idx + 1}`, pg.content.trim());
  });

  const introParts = [
    academic.intro.introduction.trim() ? `المقدمة:\n${academic.intro.introduction.trim()}` : '',
    academic.intro.problem.trim() ? `مشكلة البحث:\n${academic.intro.problem.trim()}` : '',
    academic.intro.importance.trim() ? `أهمية البحث:\n${academic.intro.importance.trim()}` : '',
    academic.intro.methodology.trim() ? `منهج البحث:\n${academic.intro.methodology.trim()}` : '',
    academic.intro.objectives.filter((o) => o.trim()).length > 0
      ? `أهداف البحث:\n${academic.intro.objectives
          .map((o) => o.trim())
          .filter(Boolean)
          .map((o, i) => `${i + 1}. ${o}`)
          .join('\n')}`
      : '',
    academic.intro.structure.trim() ? `هيكلية البحث:\n${academic.intro.structure.trim()}` : '',
  ].filter(Boolean);
  pushBlock('المدخل البحثي', introParts.join('\n\n'));

  for (const mabhath of academic.body) {
    const blocks: string[] = [];
    if (mabhath.content.trim()) blocks.push(mabhath.content.trim());
    for (const matlab of mabhath.matalib) {
      blocks.push(`${matlab.title.trim() || 'مطلب'}`);
      if (matlab.content.trim()) blocks.push(matlab.content.trim());
      for (const branch of matlab.branches) {
        blocks.push(`${branch.title.trim() || 'فرع'}`);
        if (branch.content.trim()) blocks.push(branch.content.trim());
      }
    }
    pushBlock(mabhath.title.trim() || 'مبحث', blocks.join('\n\n'));
  }

  const concParts = [
    academic.conclusion.results.filter((x) => x.trim()).length > 0
      ? `أولاً: النتائج:\n${academic.conclusion.results
          .map((x) => x.trim())
          .filter(Boolean)
          .map((x, i) => `${i + 1}. ${x}`)
          .join('\n')}`
      : '',
    academic.conclusion.recommendations.filter((x) => x.trim()).length > 0
      ? `ثانياً: التوصيات:\n${academic.conclusion.recommendations
          .map((x) => x.trim())
          .filter(Boolean)
          .map((x, i) => `${i + 1}. ${x}`)
          .join('\n')}`
      : '',
  ].filter(Boolean);
  pushBlock('الخاتمة', concParts.join('\n\n'));

  const srcParts = academic.sources
    .filter((cat) => cat.items.some((i) => i.trim()))
    .map(
      (cat) =>
        `${cat.title}\n${cat.items
          .map((x) => x.trim())
          .filter(Boolean)
          .map((x, i) => `${i + 1}. ${x}`)
          .join('\n')}`
    );
  pushBlock('قائمة المصادر والمراجع', srcParts.join('\n\n'));

  return out.join('\n').trim();
}

export async function sharePdfBytes(title: string, bytes: Uint8Array): Promise<ShareOutcome> {
  const safeTitle = title.trim() || 'kalimat-document';
  const fileName = sanitizeFileName(safeTitle, 'pdf');
  const safeBytes = new Uint8Array(bytes.byteLength);
  safeBytes.set(bytes);
  const blob = new Blob([safeBytes], { type: 'application/pdf' });

  if (typeof File === 'function') {
    const file = new File([blob], fileName, { type: 'application/pdf' });
    const nativeOutcome = await shareNativeFile(file, safeTitle);
    if (nativeOutcome === 'shared' || nativeOutcome === 'cancelled') {
      return nativeOutcome;
    }
  }

  triggerDownload(blob, fileName);
  return 'downloaded';
}

export async function shareTextDocument(
  title: string,
  text: string,
  extension = 'txt'
): Promise<ShareOutcome> {
  const safeTitle = title.trim() || 'ملف كلمات';
  const fileName = sanitizeFileName(safeTitle, extension);
  const blob = new Blob(['\ufeff', text], { type: 'text/plain;charset=utf-8' });

  if (typeof File === 'function') {
    const file = new File([blob], fileName, { type: 'text/plain;charset=utf-8' });
    const nativeOutcome = await shareNativeFile(file, safeTitle);
    if (nativeOutcome === 'shared' || nativeOutcome === 'cancelled') {
      return nativeOutcome;
    }
  }

  triggerDownload(blob, fileName);
  return 'downloaded';
}

/**
 * Waits for React to commit & paint `#print-area` A4 sheets before calling `window.print()`.
 * Fixes blank or stale first-page print previews on mobile & desktop browsers.
 */
export function schedulePrintAfterPaint(onAfter?: () => void): void {
  const run = async () => {
    try {
      if (typeof document !== 'undefined' && document.fonts?.ready) {
        await document.fonts.ready;
      }
    } catch {
      // Ignore font promise rejection
    }
    window.setTimeout(() => {
      window.print();
      onAfter?.();
    }, 120);
  };

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      void run();
    });
  });
}

/**
 * Prints raw PDF bytes using an offscreen iframe (non-zero dimensions for better Safari/mobile compatibility).
 */
export function printPdfBytes(bytes: Uint8Array): boolean {
  try {
    const safeBytes = new Uint8Array(bytes.byteLength);
    safeBytes.set(bytes);
    const blob = new Blob([safeBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.left = '-10000px';
    iframe.style.top = '0';
    iframe.style.width = '794px';
    iframe.style.height = '1123px';
    iframe.style.opacity = '0';
    iframe.style.border = '0';
    iframe.style.pointerEvents = 'none';
    iframe.src = url;
    iframe.onload = () => {
      window.setTimeout(() => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } catch {
          // Some browsers block cross-viewer printing
        } finally {
          window.setTimeout(() => {
            iframe.remove();
            URL.revokeObjectURL(url);
          }, 60_000);
        }
      }, 260);
    };
    document.body.appendChild(iframe);
    return true;
  } catch {
    return false;
  }
}

export function shareOutcomeMessage(outcome: ShareOutcome, label = 'الملف'): string | null {
  switch (outcome) {
    case 'shared':
      return `تمت مشاركة ${label} بنجاح.`;
    case 'downloaded':
      return `تم تنزيل ${label} لسهولة إرساله إلى أي تطبيق.`;
    case 'unsupported':
      return `المتصفح الحالي لا يدعم الإرسال المباشر للملفات — اضغط «تنزيل الملف» لمشاركته.`;
    case 'cancelled':
      return null;
  }
}
