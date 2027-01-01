import html2canvas from 'html2canvas-pro';
import { PDFDocument } from 'pdf-lib';

const A4_WIDTH_PT = 595.28;
const A4_HEIGHT_PT = 841.89;

async function dataUrlToUint8Array(dataUrl: string): Promise<Uint8Array> {
  const base64 = dataUrl.split(',')[1] ?? '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Renders every `.a4-sheet` element inside `container` into a real multi-page
 * Arabic RTL A4 PDF file (`Uint8Array`), preserving fonts, borders, tables, and logos.
 */
export async function renderSheetsContainerToPdfBytes(
  container: HTMLElement
): Promise<Uint8Array> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const sheets = Array.from(container.querySelectorAll<HTMLElement>('.a4-sheet'));
  if (sheets.length === 0) {
    throw new Error('لم يتم العثور على صفحات A4 لتوليد ملف PDF.');
  }

  const pdfDoc = await PDFDocument.create();

  for (const sheet of sheets) {
    const canvas = await html2canvas(sheet, {
      scale: 2,
      backgroundColor: '#ffffff',
      useCORS: true,
      allowTaint: false,
      logging: false,
      windowWidth: sheet.scrollWidth || 794,
      windowHeight: sheet.scrollHeight || 1123,
    });

    const jpgUrl = canvas.toDataURL('image/jpeg', 0.92);
    const jpgBytes = await dataUrlToUint8Array(jpgUrl);
    const embeddedImage = await pdfDoc.embedJpg(jpgBytes);
    const page = pdfDoc.addPage([A4_WIDTH_PT, A4_HEIGHT_PT]);
    page.drawImage(embeddedImage, {
      x: 0,
      y: 0,
      width: A4_WIDTH_PT,
      height: A4_HEIGHT_PT,
    });
  }

  return pdfDoc.save();
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Builds a Word-compatible RTL `.doc` file from a rendered container or plain Arabic text
 * so users can share editable documents directly to WhatsApp, Telegram, Email, or Word.
 */
export function buildWordDocBlob(title: string, textBody: string): Blob {
  const paragraphs = textBody
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const lines = block.split('\n').map(escapeHtml).join('<br />');
      return `<p style="margin:0 0 10pt 0; line-height:1.8; text-align:right;">${lines}</p>`;
    })
    .join('\n');

  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title || 'ملف كلمات')}</title>
<style>
  @page { size: A4; margin: 20mm; }
  body { font-family: 'Amiri', 'Traditional Arabic', 'Times New Roman', serif; direction: rtl; text-align: right; color: #111111; font-size: 14pt; }
  h1 { font-size: 18pt; color: #9e1b32; margin: 0 0 12pt 0; text-align: center; }
</style>
</head>
<body dir="rtl">
<h1>${escapeHtml(title || 'ملف كلمات')}</h1>
${paragraphs}
</body>
</html>`;

  return new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
}

export function buildPlainTextBlob(textBody: string): Blob {
  return new Blob(['\ufeff', textBody], { type: 'text/plain;charset=utf-8' });
}

function toArDigits(num: number): string {
  const map = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(num)
    .split('')
    .map((ch) => {
      const n = Number(ch);
      return Number.isInteger(n) && ch >= '0' && ch <= '9' ? map[n] : ch;
    })
    .join('');
}

/**
 * Generates a formatted Arabic RTL Word (.doc) file tailored for exam papers.
 * Renders a full teal-and-gold 3-column table for `science_table` templates,
 * or a clean 3-column header + numbered questions layout for standard templates.
 */
export function buildExamWordDocBlob(doc: {
  title: string;
  content: string;
  examTemplate?: import('../types').ExamPaperData;
}): Blob {
  const exam = doc.examTemplate;
  if (!exam) {
    return buildWordDocBlob(doc.title, doc.content);
  }

  if (exam.layout === 'science_table') {
    const th = exam.tableHeaders ?? { index: 'ت', question: 'السؤال', answer: 'الإجابة' };
    const rows = exam.tableRows ?? [];
    const rowsHtml = rows
      .map(
        (row, idx) => `
      <tr>
        <td style="width:8%; border:1px solid #8aaeb4; text-align:center; padding:6pt 4pt; font-weight:bold; color:#0b6575;">${toArDigits(idx + 1)}</td>
        <td style="width:46%; border:1px solid #8aaeb4; text-align:right; padding:6pt 8pt; height:24pt;">${escapeHtml(row.question || '')}</td>
        <td style="width:46%; border:1px solid #8aaeb4; text-align:right; padding:6pt 8pt; height:24pt;">${escapeHtml(row.answer || '')}</td>
      </tr>`
      )
      .join('\n');

    const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(doc.title || exam.examTitle)}</title>
<style>
  @page { size: A4; margin: 12mm; }
  body { font-family: 'Tajawal', 'Amiri', 'Traditional Arabic', Arial, sans-serif; direction: rtl; text-align: right; color: #111111; font-size: 11.5pt; }
  table { border-collapse: collapse; width: 100%; }
</style>
</head>
<body dir="rtl">
  <div style="border:3px solid #0d6b7c; border-radius:10px; padding:10pt 12pt;">
    <table style="width:100%; margin-bottom:10pt;">
      <tr>
        <td style="width:30%; text-align:right; vertical-align:top; font-weight:bold; font-size:11pt; line-height:1.7;">
          <div>إدارة</div>
          <div>${escapeHtml(exam.schoolName || 'مدرسة')}</div>
        </td>
        <td style="width:40%; text-align:center; vertical-align:top; font-weight:bold; line-height:1.6;">
          <div style="font-size:12pt;">${escapeHtml(exam.ministryName || 'جمهورية العراق')}</div>
          <div style="font-size:13pt; color:#0b6575;">${escapeHtml(exam.examTitle || 'أسئلة امتحانات نصف السنة')}</div>
          <div style="font-size:11pt;">للعام الدراسي ${escapeHtml(exam.academicYear || '٢٠٢٦ - ٢٠٢٧')}</div>
          <div style="font-size:11pt;">الدور ${escapeHtml(exam.round || 'الأول')}</div>
        </td>
        <td style="width:30%; text-align:left; vertical-align:top; font-weight:bold; font-size:11pt; line-height:1.7;">
          <div>الصف: ${escapeHtml(exam.grade || '')}</div>
          <div>المادة: ${escapeHtml(exam.subject || '')}</div>
        </td>
      </tr>
    </table>

    <table style="width:100%; border:2px solid #0b6575;">
      <thead>
        <tr>
          <th style="width:8%; background-color:#a8931a; color:#ffffff; border:1px solid #0b6575; padding:7pt 4pt; text-align:center; font-size:11.5pt;">${escapeHtml(th.index)}</th>
          <th style="width:46%; background-color:#d9a423; color:#ffffff; border:1px solid #0b6575; padding:7pt 8pt; text-align:center; font-size:11.5pt;">${escapeHtml(th.question)}</th>
          <th style="width:46%; background-color:#0b6b7c; color:#ffffff; border:1px solid #0b6575; padding:7pt 8pt; text-align:center; font-size:11.5pt;">${escapeHtml(th.answer)}</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>

    <table style="width:100%; margin-top:10pt; border-top:2px solid #d9a423; padding-top:6pt;">
      <tr>
        <td style="width:50%; text-align:right; font-weight:bold; font-size:10.5pt; color:#0b6575;">${escapeHtml(exam.closingText || '')}</td>
        <td style="width:50%; text-align:left; font-weight:bold; font-size:10.5pt; color:#111111;">${escapeHtml(exam.teacherName || '')}</td>
      </tr>
    </table>
  </div>
</body>
</html>`;

    return new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
  }

  // Standard Iraqi exam template Word export
  const questionsHtml = exam.questions
    .map((q, idx) => {
      const qNum = toArDigits(idx + 1);
      const marks = `(${toArDigits(q.marks)} درجة)`;
      let body = '';
      if (q.type === 'two_branches') {
        const parts: string[] = [];
        if (q.branchA?.trim()) parts.push(`<div><strong>أ)</strong> ${escapeHtml(q.branchA.trim())}</div>`);
        if (q.branchB?.trim()) parts.push(`<div><strong>ب)</strong> ${escapeHtml(q.branchB.trim())}</div>`);
        body = parts.join('');
      } else {
        const clean = (q.items ?? []).map((x) => x.trim()).filter(Boolean);
        if (clean.length > 0) {
          body = clean
            .map((it, i) => `<div><strong>${toArDigits(i + 1)}-</strong> ${escapeHtml(it)}</div>`)
            .join('');
        }
      }
      return `
      <div style="border-bottom:1px solid #6e774a; padding:8pt 0;">
        <table style="width:100%;">
          <tr>
            <td style="text-align:right; font-weight:bold; font-size:12.5pt;">
              <span style="color:#9e1b32;">س${qNum}/</span> ${escapeHtml(q.prompt)}
            </td>
            <td style="width:20%; text-align:left; font-weight:bold; font-size:11pt; color:#9e1b32; white-space:nowrap;">
              ${marks}
            </td>
          </tr>
        </table>
        ${body ? `<div style="margin-top:4pt; padding-right:16pt; line-height:1.7;">${body}</div>` : ''}
      </div>`;
    })
    .join('\n');

  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(doc.title || exam.examTitle)}</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { font-family: 'Amiri', 'Traditional Arabic', 'Tajawal', Arial, sans-serif; direction: rtl; text-align: right; color: #111111; font-size: 12pt; }
  table { border-collapse: collapse; width: 100%; }
</style>
</head>
<body dir="rtl">
  <table style="width:100%; border:2px solid #3f4a20; margin-bottom:8pt;">
    <tr>
      <td style="width:33%; padding:8pt; vertical-align:top; font-weight:bold; text-align:right;">
        <div style="color:#9e1b32;">${escapeHtml(exam.ministryName || 'وزارة التربية')}</div>
        <div>${escapeHtml(exam.schoolName || '')}</div>
        <div>الصف: ${escapeHtml(exam.grade || '')}</div>
      </td>
      <td style="width:34%; padding:8pt; vertical-align:top; font-weight:bold; text-align:center; border-right:1px solid #4a5328; border-left:1px solid #4a5328;">
        <div style="color:#9e1b32; font-size:13.5pt;">${escapeHtml(exam.examTitle || '')}</div>
        <div>العام الدراسي: ${escapeHtml(exam.academicYear || '')}</div>
        <div>الدور: ${escapeHtml(exam.round || '')}</div>
      </td>
      <td style="width:33%; padding:8pt; vertical-align:top; font-weight:bold; text-align:right;">
        <div>المادة: ${escapeHtml(exam.subject || '')}</div>
        <div>التاريخ: ${escapeHtml(exam.examDate || '  /  /  ')}</div>
        <div>الوقت: ${escapeHtml(exam.duration || '')}</div>
      </td>
    </tr>
  </table>
  ${exam.note.trim() ? `<div style="border:1px solid #4a5328; background-color:#f7f2f1; padding:5pt 8pt; text-align:center; font-weight:bold; margin-bottom:8pt;">${escapeHtml(exam.note)}</div>` : ''}
  ${questionsHtml}
  <table style="width:100%; margin-top:16pt; border-top:1px solid #4a5328; padding-top:6pt;">
    <tr>
      <td style="width:40%; text-align:right;"></td>
      <td style="width:35%; text-align:center; font-weight:bold; color:#9e1b32;">${escapeHtml(exam.closingText || '')}</td>
      <td style="width:25%; text-align:left; font-weight:bold;">${escapeHtml(exam.teacherName || '')}</td>
    </tr>
  </table>
</body>
</html>`;

  return new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
}

export function formatBytesAr(byteLength: number): string {
  if (byteLength < 1024) return `${byteLength} بايت`;
  const kb = byteLength / 1024;
  if (kb < 1024) return `${Math.round(kb)} كيلوبايت`;
  return `${(kb / 1024).toFixed(1)} ميغابايت`;
}
