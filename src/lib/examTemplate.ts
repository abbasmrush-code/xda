import type {
  A4ExamPage,
  ExamPaperData,
  ExamQuestion,
  ExamQuestionType,
  ExamTableRow,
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
        items: ['', '', ''],
      };
    case 'define':
      return {
        id,
        type,
        prompt: 'عرّف كل مما يأتي:',
        marks: 20,
        defineLayout: 'inline',
        items: ['', '', '', ''],
      };
    case 'two_branches':
      return {
        id,
        type,
        prompt: 'أجب عن الفرعين الآتيين:',
        marks: 20,
        branchA: '',
        branchB: '',
      };
    case 'true_false':
      return {
        id,
        type,
        prompt: TRUE_FALSE_DEFAULT_PROMPT,
        marks: 20,
        items: ['', '', ''],
      };
    case 'mcq':
      return {
        id,
        type,
        prompt: 'اختر الإجابة الصحيحة مما بين الأقواس:',
        marks: 20,
        items: ['', '', ''],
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

export function createScienceTableRow(): ExamTableRow {
  return {
    id: makeId('row'),
    question: '',
    answer: '',
  };
}

export type BuiltInExamTemplateId =
  | 'arabic'
  | 'math'
  | 'english'
  | 'science_primary'
  | 'social_fourth';
export type ExamTemplateId = BuiltInExamTemplateId | (string & {});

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
          branchA: '',
          branchB: '',
        },
        {
          id: makeId('q'),
          type: 'fill_blank',
          prompt: 'أكمل الفراغات الآتية بما يناسبها رياضياً:',
          marks: 25,
          items: ['', '', ''],
        },
        {
          id: makeId('q'),
          type: 'define',
          prompt: 'عرّف أو اكتب القاعدة الرياضية لكل مما يأتي:',
          marks: 25,
          defineLayout: 'list',
          items: ['', '', ''],
        },
        {
          id: makeId('q'),
          type: 'two_branches',
          prompt: 'أجب عن الفرعين الآتيين:',
          marks: 25,
          branchA: '',
          branchB: '',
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
          items: ['', '', ''],
        },
        {
          id: makeId('q'),
          type: 'mcq',
          prompt: 'Q2/ Choose the correct word between brackets:',
          marks: 25,
          items: ['', '', ''],
        },
        {
          id: makeId('q'),
          type: 'fill_blank',
          prompt: 'Q3/ Fill in the blanks with suitable words:',
          marks: 25,
          items: ['', '', ''],
        },
        {
          id: makeId('q'),
          type: 'two_branches',
          prompt: 'Q4/ Do as required:',
          marks: 25,
          branchA: '',
          branchB: '',
        },
      ],
      teacherName: 'Teacher: ............................',
      closingText: 'Good Luck to All Students',
    }),
  },
  {
    id: 'science_primary',
    name: 'قالب علوم اسئلة ابتدائية',
    description:
      'قالب جدول أسئلة وإجابة للعلوم الابتدائية (٢٢ صفاً فارغاً) بإطار فيروزي وذهبي، مع تعديل مستقل للترويسة والجدول والتذييل.',
    badge: 'جدول ٢٢ صفاً · فارغ',
    build: () => ({
      layout: 'science_table',
      ministryName: 'جمهورية العراق',
      schoolName: 'مدرسة ....................',
      examTitle: 'أسئلة امتحانات نصف السنة',
      academicYear: '٢٠٢٦ - ٢٠٢٧',
      round: 'الأول',
      subject: 'العلوم',
      grade: 'الثاني ابتدائي',
      examDate: '',
      duration: '',
      note: '',
      questions: [],
      tableHeaders: {
        index: 'ت',
        question: 'السؤال',
        answer: 'الإجابة',
      },
      tableRows: Array.from({ length: 22 }, () => createScienceTableRow()),
      teacherName: 'معلم/ة المادة: ....................',
      closingText: 'تمنياتي لكم بالنجاح والتوفيق',
    }),
  },
  {
    id: 'social_fourth',
    name: 'اجتماعيات رابع',
    description:
      'قالب جدول أسئلة وإجابة للاجتماعيات للصف الرابع الابتدائي (٢٢ صفاً فارغاً) بإطار فيروزي وذهبي، مع تعديل مستقل للترويسة والجدول والتذييل.',
    badge: 'جدول ٢٢ صفاً · فارغ',
    build: () => ({
      layout: 'science_table',
      ministryName: 'جمهورية العراق',
      schoolName: 'مدرسة ....................',
      examTitle: 'أسئلة امتحانات نصف السنة',
      academicYear: '٢٠٢٦ - ٢٠٢٧',
      round: 'الأول',
      subject: 'الاجتماعيات',
      grade: 'الرابع ابتدائي',
      examDate: '',
      duration: '',
      note: '',
      questions: [],
      tableHeaders: {
        index: 'ت',
        question: 'السؤال',
        answer: 'الإجابة',
      },
      tableRows: Array.from({ length: 22 }, () => createScienceTableRow()),
      teacherName: 'معلم/ة المادة: ....................',
      closingText: 'تمنياتي لكم بالنجاح والتوفيق',
    }),
  },
];

export interface CustomExamTemplateOverride {
  name: string;
  examTemplate: ExamPaperData;
  updatedAt: number;
  isUserCreated?: boolean;
}

export type CustomExamTemplateMap = Record<string, CustomExamTemplateOverride>;

const CUSTOM_TEMPLATES_KEY = 'kalimat_custom_exam_templates_v1';

export function getTemplatePresetDocId(templateId: ExamTemplateId): string {
  return `tpl_${templateId}`;
}

export function createNewCustomTemplateId(): ExamTemplateId {
  return makeId('custom');
}

export function isBuiltInTemplateId(templateId: string): templateId is BuiltInExamTemplateId {
  return EXAM_TEMPLATES.some((t) => t.id === templateId);
}

export function loadCustomExamTemplates(): CustomExamTemplateMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(CUSTOM_TEMPLATES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const map: CustomExamTemplateMap = {};
    for (const [id, entry] of Object.entries(parsed as Record<string, unknown>)) {
      if (
        entry &&
        typeof entry === 'object' &&
        typeof (entry as CustomExamTemplateOverride).name === 'string' &&
        (entry as CustomExamTemplateOverride).examTemplate &&
        typeof (entry as CustomExamTemplateOverride).examTemplate === 'object'
      ) {
        const typed = entry as CustomExamTemplateOverride;
        const builtIn = EXAM_TEMPLATES.find((t) => t.id === id);
        map[id] = {
          name: typed.name.trim() || builtIn?.name || 'قالب جديد',
          examTemplate: typed.examTemplate,
          updatedAt: typeof typed.updatedAt === 'number' ? typed.updatedAt : Date.now(),
          isUserCreated: Boolean(typed.isUserCreated || !builtIn),
        };
      }
    }
    return map;
  } catch {
    return {};
  }
}

export function saveCustomExamTemplate(
  templateId: ExamTemplateId,
  name: string,
  examTemplate: ExamPaperData,
  isUserCreated?: boolean
): CustomExamTemplateMap {
  const current = loadCustomExamTemplates();
  const preset = EXAM_TEMPLATES.find((t) => t.id === templateId);
  const cleanName = name.trim() || preset?.name || 'قالب جديد';
  const next: CustomExamTemplateMap = {
    ...current,
    [templateId]: {
      name: cleanName,
      examTemplate,
      updatedAt: Date.now(),
      isUserCreated: isUserCreated ?? !preset,
    },
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CUSTOM_TEMPLATES_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function deleteCustomExamTemplate(templateId: ExamTemplateId): CustomExamTemplateMap {
  const current = loadCustomExamTemplates();
  const next: CustomExamTemplateMap = { ...current };
  delete next[templateId];
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CUSTOM_TEMPLATES_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function resolveExamTemplates(customMap?: CustomExamTemplateMap): Array<{
  id: ExamTemplateId;
  name: string;
  description: string;
  badge: string;
  isCustomized: boolean;
  isUserCreated: boolean;
}> {
  const overrides = customMap ?? loadCustomExamTemplates();
  const builtIns = EXAM_TEMPLATES.map((preset) => {
    const custom = overrides[preset.id];
    if (!custom) {
      return {
        id: preset.id,
        name: preset.name,
        description: preset.description,
        badge: preset.badge,
        isCustomized: false,
        isUserCreated: false,
      };
    }
    const exam = custom.examTemplate;
    const badge =
      exam.layout === 'science_table'
        ? `جدول ${toArabicDigits((exam.tableRows ?? []).length)} صفاً`
        : `${toArabicDigits(exam.questions.length)} أسئلة · ${toArabicDigits(
            calculateTotalMarks(exam.questions)
          )} درجة`;
    return {
      id: preset.id,
      name: custom.name || preset.name,
      description: preset.description,
      badge,
      isCustomized: true,
      isUserCreated: false,
    };
  });

  const userCreated = Object.entries(overrides)
    .filter(([id]) => !isBuiltInTemplateId(id))
    .map(([id, custom]) => {
      const exam = custom.examTemplate;
      const badge =
        exam.layout === 'science_table'
          ? `جدول ${toArabicDigits((exam.tableRows ?? []).length)} صفاً`
          : `${toArabicDigits(exam.questions.length)} أسئلة · ${toArabicDigits(
              calculateTotalMarks(exam.questions)
            )} درجة`;
      return {
        id,
        name: custom.name || 'قالب جديد',
        description: 'قالب مخصص تم إنشاؤه وحفظه من قِبل المستخدم.',
        badge,
        isCustomized: true,
        isUserCreated: true,
      };
    })
    .sort((a, b) => (overrides[a.id]?.updatedAt ?? 0) - (overrides[b.id]?.updatedAt ?? 0));

  return [...builtIns, ...userCreated];
}

export function cloneExamPaper(exam: ExamPaperData): ExamPaperData {
  return JSON.parse(JSON.stringify(exam)) as ExamPaperData;
}

export function createExamDocumentFromTemplate(
  templateId: ExamTemplateId = 'arabic',
  options?: { useStablePresetId?: boolean; customMap?: CustomExamTemplateMap }
): StudyDocument {
  const preset = EXAM_TEMPLATES.find((t) => t.id === templateId);
  const overrides = options?.customMap ?? loadCustomExamTemplates();
  const custom = overrides[templateId];
  const fallbackPreset = preset ?? EXAM_TEMPLATES[0];
  const examTemplate = custom ? cloneExamPaper(custom.examTemplate) : fallbackPreset.build();
  const displayName = custom?.name?.trim() || (preset ? preset.name : 'قالب جديد');
  const titleParts = [examTemplate.examTitle.trim(), examTemplate.subject.trim()].filter(Boolean);
  return {
    id: options?.useStablePresetId ? getTemplatePresetDocId(templateId) : makeId('exam'),
    title: options?.useStablePresetId
      ? displayName
      : titleParts.join(' — ') || displayName,
    category: 'أسئلة امتحانات',
    typeLabel: displayName,
    content: formatExamPaperAsText(examTemplate),
    examTemplate,
    updatedAt: custom?.updatedAt ?? Date.now(),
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
  if (exam.layout === 'science_table') {
    const th = exam.tableHeaders ?? { index: 'ت', question: 'السؤال', answer: 'الإجابة' };
    const rows = exam.tableRows ?? [];
    const header = [
      (exam.ministryName || 'جمهورية العراق').trim(),
      `إدارة ${exam.schoolName.trim()} | الصف: ${exam.grade.trim()}`,
      `${exam.examTitle.trim()} | للعام الدراسي ${exam.academicYear.trim()} | الدور ${exam.round}`,
      `المادة: ${exam.subject.trim()}`,
      '—'.repeat(30),
      `${th.index} | ${th.question} | ${th.answer}`,
    ].filter(Boolean);

    const rowLines = rows.map((row, idx) => {
      const q = row.question.trim();
      const a = row.answer.trim();
      if (!q && !a) return `${toArabicDigits(idx + 1)}.`;
      return `${toArabicDigits(idx + 1)}. ${q}${a ? ` — ${a}` : ''}`;
    });

    const footer = [
      '—'.repeat(30),
      exam.teacherName.trim(),
      exam.closingText.trim(),
    ].filter(Boolean);

    return [...header, ...rowLines, ...footer].join('\n').trim();
  }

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
    if (items.length === 0) return qHeader;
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
  if (exam.layout === 'science_table') {
    const rows = exam.tableRows ?? [];
    const FIRST_PAGE_ROWS = 22;
    const NEXT_PAGE_ROWS = 26;
    if (rows.length === 0) {
      return [
        {
          kind: 'exam',
          pageNumber: 1,
          totalPages: 1,
          exam,
          questions: [],
          scienceRows: [],
          startIndex: 0,
          isFirstPage: true,
          isLastPage: true,
          withBorder: false,
        },
      ];
    }

    const chunks: Array<{ rows: ExamTableRow[]; startIndex: number }> = [];
    let cursor = 0;
    while (cursor < rows.length) {
      const limit = cursor === 0 ? FIRST_PAGE_ROWS : NEXT_PAGE_ROWS;
      chunks.push({
        rows: rows.slice(cursor, cursor + limit),
        startIndex: cursor,
      });
      cursor += limit;
    }

    const totalPages = chunks.length;
    return chunks.map((chunk, idx) => ({
      kind: 'exam',
      pageNumber: idx + 1,
      totalPages,
      exam,
      questions: [],
      scienceRows: chunk.rows,
      startIndex: chunk.startIndex,
      isFirstPage: idx === 0,
      isLastPage: idx === totalPages - 1,
      withBorder: false,
    }));
  }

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
