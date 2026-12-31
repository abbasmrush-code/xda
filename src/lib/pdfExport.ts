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

export function formatBytesAr(byteLength: number): string {
  if (byteLength < 1024) return `${byteLength} بايت`;
  const kb = byteLength / 1024;
  if (kb < 1024) return `${Math.round(kb)} كيلوبايت`;
  return `${(kb / 1024).toFixed(1)} ميغابايت`;
}
