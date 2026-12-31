import type {
  A4ExamPage,
  ExamPaperData,
  ExamQuestion,
  ExamQuestionType,
  StudyDocument,
} from '../types';
import { toArabicDigits } from './researchStructure';

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export const EXAM_QUESTION_TYPE_LABELS: Record<ExamQuestionType, string> = {
  fill_blank: 'املأ الفراغات',
  define: 'عرّف كل مما يأتي',
  two_branches: 'سؤال بفرعين (أ / ب)',
  true_false: 'صح أو خطأ',
  mcq: 'اختر الإجابة الصحيحة من بين الأقواس',
};

export const TRUE_FALSE_DEFAULT_PROMPT =
  'ضع علامة ✓ أمام العبارة الصحيحة وعلامة ✗ أمام العبارة الخاطئة لكل مما يأتي:';

export function createQuestionByType(type: ExamQuestionType): ExamQuestion {
  const id = makeId('q');
  switch (type) {
    case 'fill_blank':
      return {
        id,
        type,
        prompt: 'املأ الفراغات التالية بما يناسبها:',
        marks: 20,
        items: [
          'تُعدّ .......... الأساس الأول في بناء المعرفة العلمية.',
          'تقع عاصمة جمهورية العراق .......... على ضفاف نهر دجلة.',
          'من أبرز قواعد الكتابة الصحيحة وضوح .......... وسلامة الإملاء.',
        ],
      };
    case 'define':
      return {
        id,
        type,
        prompt: 'عرّف كل مما يأتي:',
        marks: 20,
        defineLayout: 'inline',
        items: ['المفهوم الأول', 'المفهوم الثاني', 'المفهوم الثالث', 'المفهوم الرابع'],
      };
    case 'two_branches':
      return {
        id,
        type,
        prompt: 'أجب عن الفرعين الآتيين:',
        marks: 20,
        branchA: 'وضّح بإيجاز المقصود بالعنصر الأول مع ذكر مثال مناسب.',
        branchB: 'عدّد ثلاث نقاط رئيسة توضّح أهمية الموضوع المدروس.',
      };
    case 'true_false':
      return {
        id,
        type,
        prompt: TRUE_FALSE_DEFAULT_PROMPT,
        marks: 20,
        items: [
          'القراءة المنهجية تساعد على تطوير مهارة التفكير الناقد.',
          'يمكن إهمال ترتيب الخطوات عند حل المسائل العلمية.',
          'يُكتب التاريخ الهجري والميلادي في أعلى الوثائق الرسمية.',
        ],
      };
    case 'mcq':
      return {
        id,
        type,
        prompt: 'اختر الإجابة الصحيحة مما بين الأقواس:',
        marks: 20,
        items: [
          'تُسمى الكلمة التي تدل على حدث مقترن بزمن معيّن (اسماً / فعلاً / حرفاً).',
          'عدد أركان الجملة الاسمية هو (ركن واحد / ركنان / ثلاثة أركان).',
          'نهاية الجملة الاستفهامية توضع علامة (؟ / ! / .).',
        ],
      };
  }
}

export function createDefaultExamPaper(): ExamPaperData {
  return {
    ministryName: 'وزارة التربية',
    schoolName: 'مدرسة .................... الابتدائية / المتوسطة',
    examTitle: 'أسئلة امتحانات نصف السنة',
    academicYear: '٢٠٢٥ - ٢٠٢٦',
    round: 'الأول',
    subject: 'اللغة العربية',
    grade: 'السادس',
    examDate: '   /   / ٢٠٢٦',
    duration: 'ساعتان',
    note: 'ملاحظة: أجب عن خمسة أسئلة فقط لكل سؤال ٢٠ درجة',
    questions: [
      createQuestionByType('fill_blank'),
      createQuestionByType('define'),
      createQuestionByType('two_branches'),
      createQuestionByType('true_false'),
      createQuestionByType('mcq'),
    ],
    teacherName: 'الأستاذ / ................................',
    closingText: 'تمنياتي لكم بالنجاح والتوفيق',
  };
}

export type ExamTemplateId = 'arabic' | 'math' | 'english';

export interface ExamTemplatePreset {
  id: ExamTemplateId;
  name: string;
  description: string;
  badge: string;
  build: () => ExamPaperData;
}

export const EXAM_TEMPLATES: ExamTemplatePreset[] = [
  {
    id: 'arabic',
    name: 'لغة عربية',
    description: 'قالب أسئلة اللغة العربية وفق الهيكل العراقي: فراغات، تعاريف، فرعين أ/ب، صح أو خطأ، واختيارات.',
    badge: '٥ أسئلة · ١٠٠ درجة',
    build: createDefaultExamPaper,
  },
  {
    id: 'math',
    name: 'رياضيات',
    description: 'قالب أسئلة الرياضيات للمسائل الجبرية والهندسية والتعاريف والفراغات مع تقسيم الفروع (أ / ب).',
    badge: '٤ أسئلة · ١٠٠ درجة',
    build: () => ({
      ministryName: 'وزارة التربية',
      schoolName: 'متوسطة / إعدادية ....................',
      examTitle: 'أسئلة امتحان الرياضيات',
      academicYear: '٢٠٢٥ - ٢٠٢٦',
      round: 'الأول',
      subject: 'الرياضيات',
      grade: 'الثالث المتوسط',
      examDate: '   /   / ٢٠٢٦',
      duration: 'ساعتان',
      note: 'ملاحظة: أجب عن أربعة أسئلة فقط مع توضيح خطوات الحل كاملة',
      questions: [
        {
          id: makeId('q'),
          type: 'two_branches',
          prompt: 'أوجد الناتج مع خطوات الحل لكل مما يأتي:',
          marks: 25,
          branchA: 'بسّط المقدار الجبري الآتي واكتبه بأبسط صورة: ........................',
          branchB: 'حل المعادلة التالية وتحقق من صحة الناتج: ........................',
        },
        {
          id: makeId('q'),
          type: 'fill_blank',
          prompt: 'أكمل الفراغات الآتية بما يناسبها رياضياً:',
          marks: 25,
          items: [
            'مجموع قياسات زوايا المثلث الداخلية يساوي .......... درجة.',
            'ميل المستقيم الموازي لمحور السينات يساوي .......... .',
            'محيط المستطيل يساوي ضعف .......... .',
          ],
        },
        {
          id: makeId('q'),
          type: 'define',
          prompt: 'عرّف أو اكتب القاعدة الرياضية لكل مما يأتي:',
          marks: 25,
          defineLayout: 'list',
          items: ['مبرهنة فيثاغورس', 'قانون المميّز', 'المتتابعة الحسابية'],
        },
        {
          id: makeId('q'),
          type: 'two_branches',
          prompt: 'أجب عن الفرعين الآتيين:',
          marks: 25,
          branchA: 'جد مساحة دائرة نصف قطرها (٧ سم) مع كتابة القانون.',
          branchB: 'بيّن نوع جذري المعادلة التربيعية الآتية باستخدام المميّز: ........................',
        },
      ],
      teacherName: 'الأستاذ / ................................',
      closingText: 'مع تمنياتي لكم بالتفوق والنجاح',
    }),
  },
  {
    id: 'english',
    name: 'انكليزي',
    description: 'قالب أسئلة اللغة الإنكليزية: Reading، Grammar، Fill in the blanks، وDo as required.',
    badge: '٤ أسئلة · ١٠٠ درجة',
    build: () => ({
      ministryName: 'وزارة التربية',
      schoolName: '.................... Secondary School',
      examTitle: 'Mid-Year Examination — English',
      academicYear: '2025 - 2026',
      round: 'الأول',
      subject: 'English Language',
      grade: '6th Grade',
      examDate: '   /   / 2026',
      duration: '2 Hours',
      note: 'Note: Answer all the questions clearly and neatly.',
      questions: [
        {
          id: makeId('q'),
          type: 'true_false',
          prompt: 'Q1/ Read the passage carefully and write (True) or (False):',
          marks: 25,
          items: [
            'Ali goes to school every morning at seven o’clock. (      )',
            'He studies English and Science in his classroom. (      )',
            'Reading books helps students learn new words. (      )',
          ],
        },
        {
          id: makeId('q'),
          type: 'mcq',
          prompt: 'Q2/ Choose the correct word between brackets:',
          marks: 25,
          items: [
            'She (is / are / am) a clever student.',
            'Yesterday we (visit / visited / visiting) the museum.',
            'There (is / are) three books on the desk.',
          ],
        },
        {
          id: makeId('q'),
          type: 'fill_blank',
          prompt: 'Q3/ Fill in the blanks with suitable words:',
          marks: 25,
          items: [
            'My favourite subject at school is ............... .',
            'The capital of Iraq is ............... .',
            'Good morning, ............... are you today?',
          ],
        },
        {
          id: makeId('q'),
          type: 'two_branches',
          prompt: 'Q4/ Do as required:',
          marks: 25,
          branchA: 'Write the missing letters: sch_ol , teac_er , Iraq_ .',
          branchB: 'Punctuate: (are you coming to baghdad on monday)',
        },
      ],
      teacherName: 'Teacher: ............................',
      closingText: 'Good Luck to All Students',
    }),
  },
];

export function createExamDocumentFromTemplate(
  templateId: ExamTemplateId = 'arabic'
): StudyDocument {
  const preset = EXAM_TEMPLATES.find((t) => t.id === templateId) ?? EXAM_TEMPLATES[0];
  const examTemplate = preset.build();
  const titleParts = [examTemplate.examTitle.trim(), examTemplate.subject.trim()].filter(Boolean);
  return {
    id: makeId('exam'),
    title: titleParts.join(' — ') || preset.name,
    category: 'أسئلة امتحانات',
    typeLabel: preset.name,
    content: formatExamPaperAsText(examTemplate),
    examTemplate,
    updatedAt: Date.now(),
    syncStatus: 'pending',
  };
}

export function createNewExamDocument(): StudyDocument {
  return createExamDocumentFromTemplate('arabic');
}

export function calculateTotalMarks(questions: ExamQuestion[]): number {
  return questions.reduce((sum, q) => sum + (Number.isFinite(q.marks) ? Math.max(0, q.marks) : 0), 0);
}

export function formatExamPaperAsText(exam: ExamPaperData): string {
  const header = [
    (exam.ministryName || 'وزارة التربية').trim(),
    `${exam.schoolName.trim()} | الصف: ${exam.grade.trim()}`,
    `${exam.examTitle.trim()} | العام الدراسي: ${exam.academicYear.trim()} | الدور: ${exam.round}`,
    `المادة: ${exam.subject.trim()} | التاريخ: ${(exam.examDate || '—').trim()} | الوقت: ${exam.duration.trim()}`,
    exam.note.trim(),
    '—'.repeat(30),
  ].filter(Boolean);

  const qBlocks = exam.questions.map((q, idx) => {
    const qHeader = `س${toArabicDigits(idx + 1)}/ ${q.prompt.trim()} (${toArabicDigits(q.marks)} درجة)`;
    if (q.type === 'two_branches') {
      return [
        qHeader,
        q.branchA?.trim() ? `أ) ${q.branchA.trim()}` : '',
        q.branchB?.trim() ? `ب) ${q.branchB.trim()}` : '',
      ]
        .filter(Boolean)
        .join('\n');
    }
    const items = (q.items ?? []).map((item) => item.trim()).filter(Boolean);
    if (q.type === 'define' && q.defineLayout === 'inline') {
      return `${qHeader}\n${items.map((t, i) => `${toArabicDigits(i + 1)}- ${t}`).join('   ،   ')}`;
    }
    return `${qHeader}\n${items.map((t, i) => `${toArabicDigits(i + 1)}- ${t}`).join('\n')}`;
  });

  const footer = [
    '—'.repeat(30),
    `معلم/ة المادة: ${exam.teacherName.trim()}`,
    exam.closingText.trim(),
    `مجموع الدرجات: ${toArabicDigits(calculateTotalMarks(exam.questions))} درجة`,
  ].filter(Boolean);

  return [...header, '', ...qBlocks.flatMap((b) => [b, '']), ...footer].join('\n').trim();
}

/**
 * Estimates vertical height (in 96dpi px) of a single exam question on an A4 sheet
 * so up to ~5 standard Iraqi exam questions fit smoothly on 1 page without clipping.
 */
function estimateQuestionHeight(q: ExamQuestion): number {
  const basePrompt = Math.max(1, Math.ceil(q.prompt.trim().length / 72)) * 28 + 18;
  if (q.type === 'two_branches') {
    const aLines = q.branchA?.trim() ? Math.max(1, Math.ceil(q.branchA.trim().length / 68)) : 0;
    const bLines = q.branchB?.trim() ? Math.max(1, Math.ceil(q.branchB.trim().length / 68)) : 0;
    return basePrompt + (aLines + bLines) * 26 + 16;
  }

  const items = (q.items ?? []).filter((x) => x.trim().length > 0);
  if (q.type === 'define' && q.defineLayout === 'inline') {
    const joined = items.join('    ');
    const lines = Math.max(1, Math.ceil(joined.length / 64));
    return basePrompt + lines * 28 + 12;
  }

  let itemsHeight = 0;
  for (const item of items) {
    itemsHeight += Math.max(1, Math.ceil(item.trim().length / 68)) * 26 + 4;
  }
  return basePrompt + itemsHeight + 12;
}

/**
 * Paginates an Iraqi school exam paper across 1 or more exact A4 pages.
 * Keeps header + note on page 1 and footer (teacher + closing phrase) on the last page.
 */
export function paginateExamPaper(exam: ExamPaperData): A4ExamPage[] {
  const A4_CONTENT_HEIGHT = 1123 - 92; // 46px top + 46px bottom padding
  const HEADER_AND_NOTE_HEIGHT = 168;
  const FOOTER_HEIGHT = 82;

  const totalQ = exam.questions.length;
  if (totalQ === 0) {
    return [
      {
        kind: 'exam',
        pageNumber: 1,
        totalPages: 1,
        exam,
        questions: [],
        startIndex: 0,
        isFirstPage: true,
        isLastPage: true,
        withBorder: false,
      },
    ];
  }

  const pages: Array<{ questions: ExamQuestion[]; startIndex: number }> = [];
  let bucket: ExamQuestion[] = [];
  let bucketStart = 0;
  let used = HEADER_AND_NOTE_HEIGHT;

  for (let i = 0; i < totalQ; i++) {
    const q = exam.questions[i];
    const h = estimateQuestionHeight(q);
    const isLast = i === totalQ - 1;
    const reserveFooter = isLast ? FOOTER_HEIGHT : 0;

    if (bucket.length > 0 && used + h + reserveFooter > A4_CONTENT_HEIGHT) {
      pages.push({ questions: bucket, startIndex: bucketStart });
      bucket = [q];
      bucketStart = i;
      used = 44 + h;
    } else {
      bucket.push(q);
      used += h;
    }
  }

  if (bucket.length > 0) {
    pages.push({ questions: bucket, startIndex: bucketStart });
  }

  // If the last page only barely overflows because of footer height, make sure footer fits safely
  const totalPages = pages.length;
  return pages.map((p, idx) => ({
    kind: 'exam',
    pageNumber: idx + 1,
    totalPages,
    exam,
    questions: p.questions,
    startIndex: p.startIndex,
    isFirstPage: idx === 0,
    isLastPage: idx === totalPages - 1,
    withBorder: false,
  }));
}
