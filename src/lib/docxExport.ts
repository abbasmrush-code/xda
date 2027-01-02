import {
  AlignmentType,
  BorderStyle,
  convertMillimetersToTwip,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import type { ExamPaperData, ResearchPaper } from '../types';

export const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const ARABIC_FONT = 'Traditional Arabic';
const ARABIC_FONT_SANS = 'Arial';

const A4_PAGE = {
  size: {
    width: convertMillimetersToTwip(210),
    height: convertMillimetersToTwip(297),
  },
  margin: {
    top: convertMillimetersToTwip(18),
    right: convertMillimetersToTwip(18),
    bottom: convertMillimetersToTwip(18),
    left: convertMillimetersToTwip(18),
  },
};

const A4_EXAM_PAGE = {
  size: {
    width: convertMillimetersToTwip(210),
    height: convertMillimetersToTwip(297),
  },
  margin: {
    top: convertMillimetersToTwip(12),
    right: convertMillimetersToTwip(12),
    bottom: convertMillimetersToTwip(12),
    left: convertMillimetersToTwip(12),
  },
};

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

function rtlRun(
  text: string,
  opts: {
    bold?: boolean;
    size?: number;
    color?: string;
    font?: string;
  } = {}
): TextRun {
  return new TextRun({
    text,
    bold: opts.bold ?? false,
    size: opts.size ?? 26, // half-points (26 = 13pt)
    color: opts.color ?? '111111',
    rightToLeft: true,
    font: {
      ascii: opts.font ?? ARABIC_FONT,
      hAnsi: opts.font ?? ARABIC_FONT,
      cs: opts.font ?? ARABIC_FONT,
    },
  });
}

function rtlParagraph(
  text: string,
  opts: {
    bold?: boolean;
    size?: number;
    color?: string;
    font?: string;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    spaceBefore?: number;
    spaceAfter?: number;
    line?: number;
    heading?: (typeof HeadingLevel)[keyof typeof HeadingLevel];
  } = {}
): Paragraph {
  return new Paragraph({
    bidirectional: true,
    alignment: opts.align ?? AlignmentType.RIGHT,
    heading: opts.heading,
    spacing: {
      before: opts.spaceBefore ?? 0,
      after: opts.spaceAfter ?? 120,
      line: opts.line ?? 320,
    },
    children: [
      rtlRun(text, {
        bold: opts.bold,
        size: opts.size,
        color: opts.color,
        font: opts.font,
      }),
    ],
  });
}

function borderSpec(color: string, size = 6) {
  return {
    style: BorderStyle.SINGLE,
    size,
    color,
  };
}

function noBorders() {
  const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  return { top: none, bottom: none, left: none, right: none };
}

function allBorders(color: string, size = 6) {
  const b = borderSpec(color, size);
  return { top: b, bottom: b, left: b, right: b };
}

async function packDocToBlob(doc: Document): Promise<Blob> {
  const blob = await Packer.toBlob(doc);
  return new Blob([blob], { type: DOCX_MIME });
}

/**
 * Generates an authentic editable Arabic RTL `.docx` document for general documents,
 * notes, handouts, or formatted text content.
 */
export async function buildWordDocxBlob(
  title: string,
  textBody: string
): Promise<Blob> {
  const children: Paragraph[] = [
    rtlParagraph(title.trim() || 'ملف كلمات', {
      bold: true,
      size: 36,
      color: '0F766E',
      align: AlignmentType.CENTER,
      spaceAfter: 240,
      heading: HeadingLevel.TITLE,
    }),
  ];

  const blocks = textBody
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  if (blocks.length === 0) {
    children.push(rtlParagraph('', { size: 28 }));
  } else {
    for (const block of blocks) {
      const lines = block.split('\n');
      const isDividerOnly = lines.every((l) => /^—+$/.test(l.trim()));
      if (isDividerOnly) continue;

      const runs: TextRun[] = [];
      lines.forEach((line, idx) => {
        if (/^—+$/.test(line.trim())) return;
        runs.push(
          new TextRun({
            text: line,
            size: 28,
            color: '111111',
            rightToLeft: true,
            break: idx > 0 ? 1 : undefined,
            font: {
              ascii: ARABIC_FONT,
              hAnsi: ARABIC_FONT,
              cs: ARABIC_FONT,
            },
          })
        );
      });

      if (runs.length > 0) {
        children.push(
          new Paragraph({
            bidirectional: true,
            alignment: AlignmentType.RIGHT,
            spacing: { after: 160, line: 340 },
            children: runs,
          })
        );
      }
    }
  }

  const docx = new Document({
    title: title.trim() || 'ملف كلمات',
    creator: 'كلمات',
    sections: [
      {
        properties: { page: A4_PAGE },
        children,
      },
    ],
  });

  return packDocToBlob(docx);
}

/**
 * Generates an authentic editable Arabic RTL `.docx` document for Iraqi exam papers,
 * preserving the teal/gold 3-column table for `science_table` and the classic framed
 * layout for standard exam templates.
 */
export async function buildExamWordDocxBlob(doc: {
  title: string;
  content: string;
  examTemplate?: ExamPaperData;
}): Promise<Blob> {
  const exam = doc.examTemplate;
  if (!exam) {
    return buildWordDocxBlob(doc.title, doc.content);
  }

  if (exam.layout === 'science_table') {
    const th = exam.tableHeaders ?? {
      index: 'ت',
      question: 'السؤال',
      answer: 'الإجابة',
    };
    const rows = exam.tableRows ?? [];

    const headerTable = new Table({
      visuallyRightToLeft: true,
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: {
        ...noBorders(),
        insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 30, type: WidthType.PERCENTAGE },
              borders: noBorders(),
              verticalAlign: VerticalAlign.TOP,
              children: [
                rtlParagraph('إدارة', {
                  bold: true,
                  size: 22,
                  font: ARABIC_FONT_SANS,
                  spaceAfter: 40,
                }),
                rtlParagraph(exam.schoolName || 'مدرسة', {
                  bold: true,
                  size: 22,
                  font: ARABIC_FONT_SANS,
                  spaceAfter: 0,
                }),
              ],
            }),
            new TableCell({
              width: { size: 40, type: WidthType.PERCENTAGE },
              borders: noBorders(),
              verticalAlign: VerticalAlign.TOP,
              children: [
                rtlParagraph(exam.ministryName || 'جمهورية العراق', {
                  bold: true,
                  size: 24,
                  font: ARABIC_FONT_SANS,
                  align: AlignmentType.CENTER,
                  spaceAfter: 40,
                }),
                rtlParagraph(exam.examTitle || 'أسئلة امتحانات نصف السنة', {
                  bold: true,
                  size: 26,
                  color: '0B6575',
                  font: ARABIC_FONT_SANS,
                  align: AlignmentType.CENTER,
                  spaceAfter: 40,
                }),
                rtlParagraph(
                  `للعام الدراسي ${exam.academicYear || '٢٠٢٦ - ٢٠٢٧'}`,
                  {
                    bold: true,
                    size: 22,
                    font: ARABIC_FONT_SANS,
                    align: AlignmentType.CENTER,
                    spaceAfter: 40,
                  }
                ),
                rtlParagraph(`الدور ${exam.round || 'الأول'}`, {
                  bold: true,
                  size: 22,
                  font: ARABIC_FONT_SANS,
                  align: AlignmentType.CENTER,
                  spaceAfter: 0,
                }),
              ],
            }),
            new TableCell({
              width: { size: 30, type: WidthType.PERCENTAGE },
              borders: noBorders(),
              verticalAlign: VerticalAlign.TOP,
              children: [
                rtlParagraph(`الصف: ${exam.grade || ''}`, {
                  bold: true,
                  size: 22,
                  font: ARABIC_FONT_SANS,
                  align: AlignmentType.LEFT,
                  spaceAfter: 40,
                }),
                rtlParagraph(`المادة: ${exam.subject || ''}`, {
                  bold: true,
                  size: 22,
                  font: ARABIC_FONT_SANS,
                  align: AlignmentType.LEFT,
                  spaceAfter: 0,
                }),
              ],
            }),
          ],
        }),
      ],
    });

    const dataTable = new Table({
      visuallyRightToLeft: true,
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: allBorders('0B6575', 10),
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            new TableCell({
              width: { size: 8, type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, fill: 'A8931A' },
              borders: allBorders('0B6575', 6),
              verticalAlign: VerticalAlign.CENTER,
              margins: { top: 100, bottom: 100, left: 60, right: 60 },
              children: [
                rtlParagraph(th.index, {
                  bold: true,
                  size: 22,
                  color: 'FFFFFF',
                  font: ARABIC_FONT_SANS,
                  align: AlignmentType.CENTER,
                  spaceAfter: 0,
                }),
              ],
            }),
            new TableCell({
              width: { size: 46, type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, fill: 'D9A423' },
              borders: allBorders('0B6575', 6),
              verticalAlign: VerticalAlign.CENTER,
              margins: { top: 100, bottom: 100, left: 100, right: 100 },
              children: [
                rtlParagraph(th.question, {
                  bold: true,
                  size: 22,
                  color: 'FFFFFF',
                  font: ARABIC_FONT_SANS,
                  align: AlignmentType.CENTER,
                  spaceAfter: 0,
                }),
              ],
            }),
            new TableCell({
              width: { size: 46, type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, fill: '0B6B7C' },
              borders: allBorders('0B6575', 6),
              verticalAlign: VerticalAlign.CENTER,
              margins: { top: 100, bottom: 100, left: 100, right: 100 },
              children: [
                rtlParagraph(th.answer, {
                  bold: true,
                  size: 22,
                  color: 'FFFFFF',
                  font: ARABIC_FONT_SANS,
                  align: AlignmentType.CENTER,
                  spaceAfter: 0,
                }),
              ],
            }),
          ],
        }),
        ...rows.map(
          (row, idx) =>
            new TableRow({
              children: [
                new TableCell({
                  width: { size: 8, type: WidthType.PERCENTAGE },
                  borders: allBorders('8AAEB4', 4),
                  verticalAlign: VerticalAlign.CENTER,
                  margins: { top: 80, bottom: 80, left: 60, right: 60 },
                  children: [
                    rtlParagraph(toArDigits(idx + 1), {
                      bold: true,
                      size: 22,
                      color: '0B6575',
                      font: ARABIC_FONT_SANS,
                      align: AlignmentType.CENTER,
                      spaceAfter: 0,
                    }),
                  ],
                }),
                new TableCell({
                  width: { size: 46, type: WidthType.PERCENTAGE },
                  borders: allBorders('8AAEB4', 4),
                  verticalAlign: VerticalAlign.CENTER,
                  margins: { top: 80, bottom: 80, left: 100, right: 100 },
                  children: [
                    rtlParagraph(row.question || ' ', {
                      size: 22,
                      font: ARABIC_FONT_SANS,
                      spaceAfter: 0,
                    }),
                  ],
                }),
                new TableCell({
                  width: { size: 46, type: WidthType.PERCENTAGE },
                  borders: allBorders('8AAEB4', 4),
                  verticalAlign: VerticalAlign.CENTER,
                  margins: { top: 80, bottom: 80, left: 100, right: 100 },
                  children: [
                    rtlParagraph(row.answer || ' ', {
                      size: 22,
                      font: ARABIC_FONT_SANS,
                      spaceAfter: 0,
                    }),
                  ],
                }),
              ],
            })
        ),
      ],
    });

    const footerTable = new Table({
      visuallyRightToLeft: true,
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: {
        top: borderSpec('D9A423', 10),
        bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 50, type: WidthType.PERCENTAGE },
              borders: noBorders(),
              margins: { top: 100, bottom: 0, left: 60, right: 60 },
              children: [
                rtlParagraph(exam.closingText || '', {
                  bold: true,
                  size: 21,
                  color: '0B6575',
                  font: ARABIC_FONT_SANS,
                  spaceAfter: 0,
                }),
              ],
            }),
            new TableCell({
              width: { size: 50, type: WidthType.PERCENTAGE },
              borders: noBorders(),
              margins: { top: 100, bottom: 0, left: 60, right: 60 },
              children: [
                rtlParagraph(exam.teacherName || '', {
                  bold: true,
                  size: 21,
                  font: ARABIC_FONT_SANS,
                  align: AlignmentType.LEFT,
                  spaceAfter: 0,
                }),
              ],
            }),
          ],
        }),
      ],
    });

    const docx = new Document({
      title: doc.title || exam.examTitle,
      creator: 'كلمات',
      sections: [
        {
          properties: { page: A4_EXAM_PAGE },
          children: [
            headerTable,
            new Paragraph({ spacing: { after: 140 }, children: [] }),
            dataTable,
            new Paragraph({ spacing: { after: 120 }, children: [] }),
            footerTable,
          ],
        },
      ],
    });

    return packDocToBlob(docx);
  }

  // Standard Iraqi exam template
  const headerTable = new Table({
    visuallyRightToLeft: true,
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: allBorders('3F4A20', 12),
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 33, type: WidthType.PERCENTAGE },
            borders: allBorders('4A5328', 4),
            margins: { top: 100, bottom: 100, left: 100, right: 100 },
            children: [
              rtlParagraph(exam.ministryName || 'وزارة التربية', {
                bold: true,
                size: 24,
                color: '9E1B32',
                spaceAfter: 40,
              }),
              rtlParagraph(exam.schoolName || '', {
                bold: true,
                size: 22,
                spaceAfter: 40,
              }),
              rtlParagraph(`الصف: ${exam.grade || ''}`, {
                bold: true,
                size: 22,
                spaceAfter: 0,
              }),
            ],
          }),
          new TableCell({
            width: { size: 34, type: WidthType.PERCENTAGE },
            borders: allBorders('4A5328', 4),
            margins: { top: 100, bottom: 100, left: 100, right: 100 },
            children: [
              rtlParagraph(exam.examTitle || '', {
                bold: true,
                size: 26,
                color: '9E1B32',
                align: AlignmentType.CENTER,
                spaceAfter: 40,
              }),
              rtlParagraph(`العام الدراسي: ${exam.academicYear || ''}`, {
                bold: true,
                size: 22,
                align: AlignmentType.CENTER,
                spaceAfter: 40,
              }),
              rtlParagraph(`الدور: ${exam.round || ''}`, {
                bold: true,
                size: 22,
                align: AlignmentType.CENTER,
                spaceAfter: 0,
              }),
            ],
          }),
          new TableCell({
            width: { size: 33, type: WidthType.PERCENTAGE },
            borders: allBorders('4A5328', 4),
            margins: { top: 100, bottom: 100, left: 100, right: 100 },
            children: [
              rtlParagraph(`المادة: ${exam.subject || ''}`, {
                bold: true,
                size: 22,
                spaceAfter: 40,
              }),
              rtlParagraph(`التاريخ: ${exam.examDate || '  /  /  '}`, {
                bold: true,
                size: 22,
                spaceAfter: 40,
              }),
              rtlParagraph(`الوقت: ${exam.duration || ''}`, {
                bold: true,
                size: 22,
                spaceAfter: 0,
              }),
            ],
          }),
        ],
      }),
    ],
  });

  const children: Array<Paragraph | Table> = [headerTable];

  if (exam.note.trim()) {
    children.push(new Paragraph({ spacing: { after: 100 }, children: [] }));
    children.push(
      new Table({
        visuallyRightToLeft: true,
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: allBorders('4A5328', 6),
        rows: [
          new TableRow({
            children: [
              new TableCell({
                shading: { type: ShadingType.CLEAR, fill: 'F7F2F1' },
                margins: { top: 80, bottom: 80, left: 120, right: 120 },
                children: [
                  rtlParagraph(exam.note.trim(), {
                    bold: true,
                    size: 24,
                    align: AlignmentType.CENTER,
                    spaceAfter: 0,
                  }),
                ],
              }),
            ],
          }),
        ],
      })
    );
  }

  exam.questions.forEach((q, idx) => {
    const qNum = toArDigits(idx + 1);
    const marks = `(${toArDigits(q.marks)} درجة)`;

    children.push(
      new Paragraph({
        bidirectional: true,
        alignment: AlignmentType.RIGHT,
        spacing: { before: 180, after: 80, line: 320 },
        border: {
          top: idx > 0 ? borderSpec('C5C9AE', 4) : undefined,
        },
        children: [
          rtlRun(`س${qNum}/ `, { bold: true, size: 26, color: '9E1B32' }),
          rtlRun(q.prompt || '', { bold: true, size: 26 }),
          rtlRun(`   ${marks}`, { bold: true, size: 23, color: '9E1B32' }),
        ],
      })
    );

    if (q.type === 'two_branches') {
      if (q.branchA?.trim()) {
        children.push(
          new Paragraph({
            bidirectional: true,
            alignment: AlignmentType.RIGHT,
            indent: { start: 320 },
            spacing: { after: 60, line: 300 },
            children: [
              rtlRun('أ) ', { bold: true, size: 24, color: '3F4A20' }),
              rtlRun(q.branchA.trim(), { size: 24 }),
            ],
          })
        );
      }
      if (q.branchB?.trim()) {
        children.push(
          new Paragraph({
            bidirectional: true,
            alignment: AlignmentType.RIGHT,
            indent: { start: 320 },
            spacing: { after: 60, line: 300 },
            children: [
              rtlRun('ب) ', { bold: true, size: 24, color: '3F4A20' }),
              rtlRun(q.branchB.trim(), { size: 24 }),
            ],
          })
        );
      }
    } else {
      const clean = (q.items ?? []).map((x) => x.trim()).filter(Boolean);
      clean.forEach((item, i) => {
        children.push(
          new Paragraph({
            bidirectional: true,
            alignment: AlignmentType.RIGHT,
            indent: { start: 320 },
            spacing: { after: 50, line: 300 },
            children: [
              rtlRun(`${toArDigits(i + 1)}- `, {
                bold: true,
                size: 24,
                color: '3F4A20',
              }),
              rtlRun(item, { size: 24 }),
            ],
          })
        );
      });
    }
  });

  children.push(new Paragraph({ spacing: { after: 200 }, children: [] }));
  children.push(
    new Table({
      visuallyRightToLeft: true,
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: {
        top: borderSpec('4A5328', 6),
        bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 50, type: WidthType.PERCENTAGE },
              borders: noBorders(),
              margins: { top: 100, bottom: 0, left: 60, right: 60 },
              children: [
                rtlParagraph(exam.closingText || '', {
                  bold: true,
                  size: 24,
                  color: '9E1B32',
                  spaceAfter: 0,
                }),
              ],
            }),
            new TableCell({
              width: { size: 50, type: WidthType.PERCENTAGE },
              borders: noBorders(),
              margins: { top: 100, bottom: 0, left: 60, right: 60 },
              children: [
                rtlParagraph(exam.teacherName || '', {
                  bold: true,
                  size: 24,
                  color: '3F4A20',
                  align: AlignmentType.LEFT,
                  spaceAfter: 0,
                }),
              ],
            }),
          ],
        }),
      ],
    })
  );

  const docx = new Document({
    title: doc.title || exam.examTitle,
    creator: 'كلمات',
    sections: [
      {
        properties: { page: A4_EXAM_PAGE },
        children,
      },
    ],
  });

  return packDocToBlob(docx);
}

/**
 * Generates a structured editable `.docx` academic research paper with RTL headings,
 * cover details, preliminary sections, hierarchy, conclusion, and sources.
 */
export async function buildResearchDocxBlob(
  paper: ResearchPaper,
  fallbackText: string
): Promise<Blob> {
  const academic = paper.academic;
  if (!academic) {
    return buildWordDocxBlob(paper.title || 'بحث جامعي', fallbackText);
  }

  const children: Paragraph[] = [
    rtlParagraph(academic.cover.republic || '', {
      bold: true,
      size: 28,
      align: AlignmentType.CENTER,
      spaceAfter: 60,
    }),
    rtlParagraph(academic.cover.ministry || '', {
      bold: true,
      size: 26,
      align: AlignmentType.CENTER,
      spaceAfter: 60,
    }),
    rtlParagraph(academic.cover.universityCollege || '', {
      bold: true,
      size: 26,
      align: AlignmentType.CENTER,
      spaceAfter: 60,
    }),
    rtlParagraph(academic.cover.department || '', {
      bold: true,
      size: 24,
      align: AlignmentType.CENTER,
      spaceAfter: 280,
    }),
    rtlParagraph(paper.title || 'بحث جامعي', {
      bold: true,
      size: 40,
      color: '0F766E',
      align: AlignmentType.CENTER,
      spaceAfter: 240,
      heading: HeadingLevel.TITLE,
    }),
    rtlParagraph(academic.cover.submissionStatement || '', {
      size: 26,
      align: AlignmentType.CENTER,
      spaceAfter: 220,
    }),
  ];

  if (paper.author?.trim()) {
    children.push(
      rtlParagraph(`إعداد الطالب: ${paper.author.trim()}`, {
        bold: true,
        size: 26,
        align: AlignmentType.CENTER,
        spaceAfter: 80,
      })
    );
  }
  if (paper.supervisor?.trim()) {
    children.push(
      rtlParagraph(`بإشراف: ${paper.supervisor.trim()}`, {
        bold: true,
        size: 26,
        align: AlignmentType.CENTER,
        spaceAfter: 160,
      })
    );
  }
  const years = [
    academic.cover.hijriYear?.trim(),
    academic.cover.gregorianYear?.trim(),
  ]
    .filter(Boolean)
    .join(' - ');
  if (years) {
    children.push(
      rtlParagraph(years, {
        bold: true,
        size: 24,
        align: AlignmentType.CENTER,
        spaceAfter: 360,
      })
    );
  }

  const pushSection = (heading: string, body: string) => {
    if (!body.trim()) return;
    children.push(
      rtlParagraph(heading, {
        bold: true,
        size: 32,
        color: '0F766E',
        spaceBefore: 240,
        spaceAfter: 120,
        heading: HeadingLevel.HEADING_1,
      })
    );
    body
      .split(/\n+/)
      .map((l) => l.trim())
      .filter(Boolean)
      .forEach((line) => {
        children.push(rtlParagraph(line, { size: 28, spaceAfter: 120, line: 360 }));
      });
  };

  pushSection(
    'الآية القرآنية',
    [
      academic.preliminary.quranBasmala,
      academic.preliminary.quranVerse,
      academic.preliminary.quranSurah,
    ]
      .filter(Boolean)
      .join('\n')
  );
  pushSection('الإهداء', academic.preliminary.dedication);
  pushSection('الشكر والتقدير', academic.preliminary.acknowledgement);

  for (const pg of academic.numberedPages ?? []) {
    if (!pg.title.trim() && !pg.content.trim()) continue;
    pushSection(pg.title.trim() || 'صفحة', pg.content);
  }

  const introParts = [
    academic.intro.introduction.trim() ? `المقدمة:\n${academic.intro.introduction.trim()}` : '',
    academic.intro.problem.trim() ? `مشكلة البحث:\n${academic.intro.problem.trim()}` : '',
    academic.intro.importance.trim() ? `أهمية البحث:\n${academic.intro.importance.trim()}` : '',
    academic.intro.methodology.trim() ? `منهج البحث:\n${academic.intro.methodology.trim()}` : '',
    academic.intro.objectives.filter((o) => o.trim()).length > 0
      ? `أهداف البحث:\n${academic.intro.objectives
          .map((o) => o.trim())
          .filter(Boolean)
          .map((o, i) => `${toArDigits(i + 1)}. ${o}`)
          .join('\n')}`
      : '',
    academic.intro.structure.trim() ? `هيكلية البحث:\n${academic.intro.structure.trim()}` : '',
  ].filter(Boolean);
  pushSection('المدخل البحثي', introParts.join('\n\n'));

  for (const mabhath of academic.body) {
    children.push(
      rtlParagraph(mabhath.title.trim() || 'مبحث', {
        bold: true,
        size: 32,
        color: '0F766E',
        spaceBefore: 240,
        spaceAfter: 120,
        heading: HeadingLevel.HEADING_1,
      })
    );
    if (mabhath.content.trim()) {
      mabhath.content
        .split(/\n+/)
        .filter((l) => l.trim())
        .forEach((line) => children.push(rtlParagraph(line.trim(), { size: 28, line: 360 })));
    }
    for (const matlab of mabhath.matalib) {
      children.push(
        rtlParagraph(matlab.title.trim() || 'مطلب', {
          bold: true,
          size: 28,
          color: '132220',
          spaceBefore: 160,
          spaceAfter: 80,
          heading: HeadingLevel.HEADING_2,
        })
      );
      if (matlab.content.trim()) {
        matlab.content
          .split(/\n+/)
          .filter((l) => l.trim())
          .forEach((line) => children.push(rtlParagraph(line.trim(), { size: 28, line: 360 })));
      }
      for (const branch of matlab.branches) {
        children.push(
          rtlParagraph(branch.title.trim() || 'فرع', {
            bold: true,
            size: 26,
            color: '132220',
            spaceBefore: 120,
            spaceAfter: 60,
            heading: HeadingLevel.HEADING_3,
          })
        );
        if (branch.content.trim()) {
          branch.content
            .split(/\n+/)
            .filter((l) => l.trim())
            .forEach((line) => children.push(rtlParagraph(line.trim(), { size: 28, line: 360 })));
        }
      }
    }
  }

  const concParts = [
    academic.conclusion.results.filter((x) => x.trim()).length > 0
      ? `أولاً: النتائج:\n${academic.conclusion.results
          .map((x) => x.trim())
          .filter(Boolean)
          .map((x, i) => `${toArDigits(i + 1)}. ${x}`)
          .join('\n')}`
      : '',
    academic.conclusion.recommendations.filter((x) => x.trim()).length > 0
      ? `ثانياً: التوصيات:\n${academic.conclusion.recommendations
          .map((x) => x.trim())
          .filter(Boolean)
          .map((x, i) => `${toArDigits(i + 1)}. ${x}`)
          .join('\n')}`
      : '',
  ].filter(Boolean);
  pushSection('الخاتمة', concParts.join('\n\n'));

  const srcParts = academic.sources
    .filter((cat) => cat.items.some((i) => i.trim()))
    .map(
      (cat) =>
        `${cat.title}\n${cat.items
          .map((x) => x.trim())
          .filter(Boolean)
          .map((x, i) => `${toArDigits(i + 1)}. ${x}`)
          .join('\n')}`
    );
  pushSection('قائمة المصادر والمراجع', srcParts.join('\n\n'));

  const docx = new Document({
    title: paper.title || 'بحث جامعي',
    creator: 'كلمات',
    sections: [
      {
        properties: { page: A4_PAGE },
        children,
      },
    ],
  });

  return packDocToBlob(docx);
}
