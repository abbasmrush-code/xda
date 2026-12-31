import type {
  IraqiResearchStructure,
  ResearchMabhath,
  ResearchNumberedPage,
  ResearchPaper,
  ResearchSection,
  ResearchSourceCategory,
  ResearchTocItem,
} from '../types';

const ARABIC_INDIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
const ABJAD_LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح', 'ط', 'ي'];

export function toArabicDigits(value: number | string): string {
  return String(value).replace(/\d/g, (d) => ARABIC_INDIC_DIGITS[Number(d)] ?? d);
}

export function toAbjadLetter(index: number): string {
  return ABJAD_LETTERS[index] ?? toArabicDigits(index + 1);
}

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createResearchNumberedPage(_index?: number): ResearchNumberedPage {
  return {
    id: makeId('rpage'),
    title: '',
    content: '',
  };
}

export function createResearchTocItem(seed?: Partial<Omit<ResearchTocItem, 'id'>>): ResearchTocItem {
  return {
    id: makeId('toc'),
    title: seed?.title ?? '',
    pageLabel: seed?.pageLabel ?? '',
    level: seed?.level ?? 0,
  };
}

export function createDefaultSourceCategories(): ResearchSourceCategory[] {
  return [
    { id: makeId('src_cat'), title: 'القرآن الكريم', items: [] },
    { id: makeId('src_cat'), title: 'أولاً: الكتب اللغوية', items: [] },
    { id: makeId('src_cat'), title: 'ثانياً: الكتب القانونية/العلمية', items: [] },
    { id: makeId('src_cat'), title: 'ثالثاً: المجلات العلمية', items: [] },
    { id: makeId('src_cat'), title: 'رابعاً: القوانين', items: [] },
  ];
}

export function createDefaultIraqiStructure(seed?: {
  university?: string;
  college?: string;
  year?: string;
}): IraqiResearchStructure {
  const yearText = seed?.year?.trim() || '';
  const hijriMatch = yearText.match(/(\d{4}\s*هـ)/);
  const gregMatch = yearText.match(/(\d{4}\s*م)/);

  return {
    cover: {
      logoDataUrl: undefined,
      republic: 'جمهورية العراق',
      ministry: 'وزارة التعليم العالي والبحث العلمي',
      universityCollege: seed?.university?.trim() || 'جامعة بغداد / كلية ...',
      department: seed?.college?.trim() || 'قسم ...',
      submissionStatement:
        'بحث مقدم إلى مجلس كلية (...) وهو جزء من متطلبات نيل شهادة البكالوريوس في (...)',
      hijriYear: hijriMatch ? hijriMatch[1] : '1447 هـ',
      gregorianYear: gregMatch ? gregMatch[1] : '2026 م',
    },
    preliminary: {
      quranBasmala: 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ',
      quranVerse: '﴿يَرْفَعِ اللَّهُ الَّذِينَ آمَنُوا مِنكُمْ وَالَّذِينَ أُوتُوا الْعِلْمَ دَرَجَاتٍ﴾',
      quranSurah: 'سورة المجادلة — الآية (11)',
      dedication: '',
      acknowledgement: '',
    },
    numberedPages: [createResearchNumberedPage(1)],
    intro: {
      introduction: '',
      problem: '',
      importance: '',
      methodology: '',
      objectives: [''],
      structure: '',
    },
    body: [
      {
        id: makeId('mabhath'),
        title: 'المبحث الأول: الإطار المفاهيمي والنظري',
        content: '',
        matalib: [
          {
            id: makeId('matlab'),
            title: 'المطلب الأول: المفهوم والتعريف',
            content: '',
            branches: [],
          },
        ],
      },
    ],
    conclusion: {
      results: [''],
      recommendations: [''],
    },
    sources: createDefaultSourceCategories(),
  };
}

export function createNewIraqiResearch(): ResearchPaper {
  const academic = createDefaultIraqiStructure();
  const paper: ResearchPaper = {
    id: makeId('res'),
    university: `${academic.cover.republic} — ${academic.cover.ministry} — ${academic.cover.universityCollege}`,
    college: academic.cover.department,
    title: '',
    author: '',
    supervisor: '',
    year: `${academic.cover.hijriYear} - ${academic.cover.gregorianYear}`,
    includeCover: true,
    includeToc: true,
    includeBorder: true,
    sections: [],
    academic,
    updatedAt: Date.now(),
    syncStatus: 'pending',
  };
  return syncLegacyFieldsFromAcademic(paper);
}

/**
 * Ensures any older ResearchPaper or imported Word file has a full Iraqi academic structure
 * without losing any existing sections or text.
 */
export function ensureIraqiResearch(paper: ResearchPaper): ResearchPaper {
  if (paper.academic) {
    if (!Array.isArray(paper.academic.numberedPages)) {
      return {
        ...paper,
        academic: {
          ...paper.academic,
          numberedPages: [],
        },
      };
    }
    return paper;
  }

  const base = createDefaultIraqiStructure({
    university: paper.university,
    college: paper.college,
    year: paper.year,
  });

  // Map existing legacy sections intelligently into Intro, Body, Conclusion, and Sources
  const bodyMabath: ResearchMabhath[] = [];
  const introNotes: string[] = [];
  const conclusionItems: string[] = [];
  const refItems: string[] = [];

  for (const sec of paper.sections ?? []) {
    const t = sec.title.trim();
    const c = sec.content.trim();
    if (!t && !c) continue;

    if (/^(المقدمة|مقدمة|التمهيد|تمهيد)/.test(t)) {
      base.intro.introduction = base.intro.introduction
        ? `${base.intro.introduction}\n\n${c}`
        : c;
    } else if (/الإهداء/.test(t)) {
      base.preliminary.dedication = c;
    } else if (/الشكر/.test(t)) {
      base.preliminary.acknowledgement = c;
    } else if (/الخاتمة|النتائج|التوصيات/.test(t)) {
      conclusionItems.push(...c.split(/\r?\n/).map((l) => l.trim()).filter(Boolean));
    } else if (/المصادر|المراجع/.test(t)) {
      refItems.push(...c.split(/\r?\n/).map((l) => l.trim()).filter(Boolean));
    } else {
      bodyMabath.push({
        id: sec.id || makeId('mabhath'),
        title: t || `المبحث ${bodyMabath.length + 1}`,
        content: c,
        matalib: [],
      });
    }
  }

  if (introNotes.length > 0 && !base.intro.introduction) {
    base.intro.introduction = introNotes.join('\n\n');
  }
  if (bodyMabath.length > 0) {
    base.body = bodyMabath;
  }
  if (conclusionItems.length > 0) {
    base.conclusion.results = conclusionItems;
  }
  if (refItems.length > 0) {
    const generalCat = base.sources[1] ?? base.sources[0];
    if (generalCat) generalCat.items = refItems;
  }

  return syncLegacyFieldsFromAcademic({ ...paper, academic: base });
}

/**
 * Keeps flat legacy fields (`university`, `college`, `year`, `sections`) synchronized
 * from the Iraqi academic structure so existing search, card summaries, and Firestore sync keep working.
 */
export function syncLegacyFieldsFromAcademic(paper: ResearchPaper): ResearchPaper {
  const academic = paper.academic;
  if (!academic) return paper;

  const flatSections: ResearchSection[] = [];
  const numberedPages = academic.numberedPages ?? [];
  numberedPages.forEach((pg, idx) => {
    if (!pg.title.trim() && !pg.content.trim()) return;
    flatSections.push({
      id: pg.id,
      title: pg.title.trim() || `صفحة ${toArabicDigits(idx + 1)}`,
      content: pg.content.trim(),
    });
  });

  const introParts: string[] = [];
  if (academic.intro.introduction.trim()) introParts.push(academic.intro.introduction.trim());
  if (academic.intro.problem.trim()) introParts.push(`مشكلة البحث:\n${academic.intro.problem.trim()}`);
  if (academic.intro.importance.trim()) introParts.push(`أهمية البحث:\n${academic.intro.importance.trim()}`);
  if (academic.intro.methodology.trim()) introParts.push(`منهج البحث:\n${academic.intro.methodology.trim()}`);
  const cleanObjectives = academic.intro.objectives.map((o) => o.trim()).filter(Boolean);
  if (cleanObjectives.length > 0) {
    introParts.push(`أهداف البحث:\n${cleanObjectives.map((o, i) => `${i + 1}. ${o}`).join('\n')}`);
  }
  if (academic.intro.structure.trim()) introParts.push(`هيكلية البحث:\n${academic.intro.structure.trim()}`);

  if (introParts.length > 0) {
    flatSections.push({
      id: 'sec_intro_auto',
      title: 'المدخل البحثي',
      content: introParts.join('\n\n'),
    });
  }

  for (const mabhath of academic.body) {
    const chunks: string[] = [];
    if (mabhath.content.trim()) chunks.push(mabhath.content.trim());
    for (const matlab of mabhath.matalib) {
      chunks.push(`## ${matlab.title.trim() || 'مطلب'}`);
      if (matlab.content.trim()) chunks.push(matlab.content.trim());
      for (const branch of matlab.branches) {
        chunks.push(`### ${branch.title.trim() || 'فرع'}`);
        if (branch.content.trim()) chunks.push(branch.content.trim());
      }
    }
    flatSections.push({
      id: mabhath.id,
      title: mabhath.title.trim() || 'مبحث بدون عنوان',
      content: chunks.join('\n\n'),
    });
  }

  const concParts: string[] = [];
  const resItems = academic.conclusion.results.map((x) => x.trim()).filter(Boolean);
  const recItems = academic.conclusion.recommendations.map((x) => x.trim()).filter(Boolean);
  if (resItems.length > 0) {
    concParts.push(`أولاً: النتائج:\n${resItems.map((x, i) => `${i + 1}. ${x}`).join('\n')}`);
  }
  if (recItems.length > 0) {
    concParts.push(`ثانياً: التوصيات:\n${recItems.map((x, i) => `${i + 1}. ${x}`).join('\n')}`);
  }
  if (concParts.length > 0) {
    flatSections.push({
      id: 'sec_conclusion_auto',
      title: 'الخاتمة',
      content: concParts.join('\n\n'),
    });
  }

  const srcParts: string[] = [];
  for (const cat of academic.sources) {
    const items = cat.items.map((x) => x.trim()).filter(Boolean);
    if (items.length > 0) {
      srcParts.push(`${cat.title}\n${items.map((x, i) => `${i + 1}. ${x}`).join('\n')}`);
    }
  }
  if (srcParts.length > 0) {
    flatSections.push({
      id: 'sec_sources_auto',
      title: 'قائمة المصادر والمراجع',
      content: srcParts.join('\n\n'),
    });
  }

  const yearLabel = [academic.cover.hijriYear.trim(), academic.cover.gregorianYear.trim()]
    .filter(Boolean)
    .join(' - ');

  return {
    ...paper,
    university:
      [academic.cover.republic.trim(), academic.cover.ministry.trim(), academic.cover.universityCollege.trim()]
        .filter(Boolean)
        .join(' — ') || paper.university,
    college: academic.cover.department.trim() || paper.college,
    year: yearLabel || paper.year,
    sections: flatSections,
  };
}

/**
 * Resizes an uploaded logo image client-side so IndexedDB stays fast and light.
 */
export function readAndResizeLogoFile(file: File, maxSize = 320): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('يرجى اختيار ملف صورة صالح (PNG أو JPG أو WebP).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذّرت قراءة ملف الصورة.'));
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        reject(new Error('تعذّر تحميل بيانات الصورة.'));
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(dataUrl);
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        try {
          resolve(canvas.toDataURL('image/png'));
        } catch {
          resolve(dataUrl);
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export function countBodyNodes(academic: IraqiResearchStructure): {
  mabath: number;
  matalib: number;
  branches: number;
} {
  let matalib = 0;
  let branches = 0;
  for (const m of academic.body) {
    matalib += m.matalib.length;
    for (const mt of m.matalib) {
      branches += mt.branches.length;
    }
  }
  return { mabath: academic.body.length, matalib, branches };
}
