import type {
  A4ContentPage,
  A4Page,
  A4PageItem,
  A4TocEntry,
  ResearchPaper,
  StudyDocument,
} from '../types';
import { ensureIraqiResearch, toAbjadLetter, toArabicDigits } from './researchStructure';
import { paginateExamPaper } from './examTemplate';

/**
 * Available vertical text area inside a 794×1123px A4 sheet
 * after top/bottom padding (64px each) and page number footer (54px).
 */
const PAGE_BODY_HEIGHT = 1123 - 128 - 54;
const HEADING_HEIGHT = 60;
const SUBHEADING_HEIGHT = 44;
const MINOR_HEADING_HEIGHT = 36;
const CHARS_PER_LINE_BODY = 72;
const LINE_HEIGHT_BODY = 33;
const PARA_MARGIN_BOTTOM = 13;
const DOC_HEADER_HEIGHT = 96;

function estimateParagraphLines(text: string): number {
  const parts = text.split('\n');
  let lines = 0;
  for (const part of parts) {
    const len = part.trim().length;
    lines += Math.max(1, Math.ceil(len / CHARS_PER_LINE_BODY));
  }
  return lines;
}

function splitLongParagraph(text: string, maxLines: number): [string, string] {
  const approxChars = Math.max(80, Math.floor(maxLines * CHARS_PER_LINE_BODY));
  if (text.length <= approxChars) return [text, ''];

  let cut = text.lastIndexOf('\n', approxChars);
  if (cut < approxChars * 0.45) {
    cut = text.lastIndexOf('.', approxChars);
    if (cut !== -1) cut += 1;
  }
  if (cut < approxChars * 0.45) {
    cut = text.lastIndexOf(' ', approxChars);
  }
  if (cut <= 0) cut = approxChars;

  return [text.slice(0, cut).trim(), text.slice(cut).trim()];
}

export function paginateResearch(rawPaper: ResearchPaper): A4Page[] {
  const paper = ensureIraqiResearch(rawPaper);
  const academic = paper.academic!;
  const pages: A4Page[] = [];
  const withBorder = paper.includeBorder;
  let absolutePage = 1;

  // 1. Cover Page (unnumbered)
  if (paper.includeCover) {
    pages.push({
      kind: 'cover',
      pageNumber: absolutePage++,
      logoDataUrl: academic.cover.logoDataUrl,
      republic: academic.cover.republic || 'جمهورية العراق',
      ministry: academic.cover.ministry || 'وزارة التعليم العالي والبحث العلمي',
      university: academic.cover.universityCollege || paper.university || 'الجامعة / الكلية',
      college: academic.cover.department || paper.college || 'القسم',
      title: paper.title || 'عنوان البحث الجامعي',
      submissionStatement: academic.cover.submissionStatement,
      author: paper.author || 'غير محدد',
      supervisor: paper.supervisor || 'غير محدد',
      hijriYear: academic.cover.hijriYear,
      gregorianYear: academic.cover.gregorianYear,
      year: paper.year || `${academic.cover.hijriYear} - ${academic.cover.gregorianYear}`,
      withBorder,
    });
  }

  // 2. Preliminary Pages with separate Abjad numbering (أ، ب، ج، د)
  const prelimEntries: A4TocEntry[] = [];
  let prelimIndex = 0;

  const quranLabel = toAbjadLetter(prelimIndex++);
  pages.push({
    kind: 'preliminary',
    pageNumber: absolutePage++,
    labelNumber: quranLabel,
    variant: 'quran',
    title: 'الآية القرآنية',
    basmala: academic.preliminary.quranBasmala,
    verse: academic.preliminary.quranVerse,
    surah: academic.preliminary.quranSurah,
    withBorder,
  });
  prelimEntries.push({
    title: 'الآية القرآنية',
    pageNumber: 1,
    pageLabel: quranLabel,
    level: 0,
  });

  const dedicationLabel = toAbjadLetter(prelimIndex++);
  pages.push({
    kind: 'preliminary',
    pageNumber: absolutePage++,
    labelNumber: dedicationLabel,
    variant: 'dedication',
    title: 'الإهداء',
    body: academic.preliminary.dedication.trim() || 'يُكتب نص الإهداء هنا...',
    withBorder,
  });
  prelimEntries.push({
    title: 'الإهداء',
    pageNumber: 2,
    pageLabel: dedicationLabel,
    level: 0,
  });

  const ackLabel = toAbjadLetter(prelimIndex++);
  pages.push({
    kind: 'preliminary',
    pageNumber: absolutePage++,
    labelNumber: ackLabel,
    variant: 'acknowledgement',
    title: 'الشكر والتقدير',
    body: academic.preliminary.acknowledgement.trim() || 'يُكتب نص الشكر والتقدير هنا...',
    withBorder,
  });
  prelimEntries.push({
    title: 'الشكر والتقدير',
    pageNumber: 3,
    pageLabel: ackLabel,
    level: 0,
  });

  // Table of Contents slot (page د)
  const tocSlotIndex = paper.includeToc ? pages.length : -1;
  const tocLabel = toAbjadLetter(prelimIndex++);
  if (paper.includeToc) {
    pages.push({
      kind: 'toc',
      pageNumber: absolutePage++,
      labelNumber: tocLabel,
      entries: [],
      withBorder,
    });
    prelimEntries.push({
      title: 'قائمة المحتويات',
      pageNumber: 4,
      pageLabel: tocLabel,
      level: 0,
    });
  }

  // 3. Numeric Content Pages starting from ١، ٢، ٣...
  const bodyTocEntries: A4TocEntry[] = [];
  let displayNumber = 1;
  let currentItems: A4PageItem[] = [];
  let usedHeight = 0;

  const commitPage = () => {
    if (currentItems.length === 0) return;
    pages.push({
      kind: 'content',
      pageNumber: absolutePage++,
      displayNumber,
      labelNumber: toArabicDigits(displayNumber),
      items: currentItems,
      withBorder,
    });
    displayNumber++;
    currentItems = [];
    usedHeight = 0;
  };

  const addParagraphs = (rawText: string) => {
    const blocks = rawText
      .split(/\n{2,}/)
      .map((b) => b.trim())
      .filter(Boolean);

    for (const block of blocks) {
      let remaining = block;
      while (remaining.length > 0) {
        const availableHeight = PAGE_BODY_HEIGHT - usedHeight;
        const lines = estimateParagraphLines(remaining);
        const neededHeight = lines * LINE_HEIGHT_BODY + PARA_MARGIN_BOTTOM;

        if (neededHeight <= availableHeight) {
          currentItems.push({ type: 'paragraph', text: remaining });
          usedHeight += neededHeight;
          remaining = '';
        } else {
          const maxLines = Math.floor((availableHeight - PARA_MARGIN_BOTTOM) / LINE_HEIGHT_BODY);
          if (maxLines >= 3) {
            const [head, tail] = splitLongParagraph(remaining, maxLines);
            currentItems.push({ type: 'paragraph', text: head });
            remaining = tail;
            commitPage();
          } else if (currentItems.length > 0) {
            commitPage();
          } else {
            const [head, tail] = splitLongParagraph(
              remaining,
              Math.max(4, Math.floor(PAGE_BODY_HEIGHT / LINE_HEIGHT_BODY))
            );
            currentItems.push({ type: 'paragraph', text: head });
            remaining = tail;
            commitPage();
          }
        }
      }
    }
  };

  const addNumberedList = (items: string[]) => {
    const cleaned = items.map((x) => x.trim()).filter(Boolean);
    if (cleaned.length === 0) return;
    for (let i = 0; i < cleaned.length; i++) {
      const lineText = `${toArabicDigits(i + 1)}. ${cleaned[i]}`;
      const lines = estimateParagraphLines(lineText);
      const neededHeight = lines * LINE_HEIGHT_BODY + 8;
      if (usedHeight > 0 && usedHeight + neededHeight > PAGE_BODY_HEIGHT) {
        commitPage();
      }
      currentItems.push({ type: 'paragraph', text: lineText });
      usedHeight += neededHeight;
    }
  };

  const addHeading = (
    text: string,
    level: 0 | 1 | 2,
    sectionId?: string,
    includeInToc = true
  ) => {
    const height =
      level === 0 ? HEADING_HEIGHT : level === 1 ? SUBHEADING_HEIGHT : MINOR_HEADING_HEIGHT;
    const minSpace = height + LINE_HEIGHT_BODY * 2;
    if (usedHeight > 0 && usedHeight + minSpace > PAGE_BODY_HEIGHT) {
      commitPage();
    }
    if (includeInToc) {
      bodyTocEntries.push({
        title: text,
        pageNumber: displayNumber,
        pageLabel: toArabicDigits(displayNumber),
        level,
      });
    }
    currentItems.push({
      type: level === 0 ? 'heading' : level === 1 ? 'subheading' : 'minorheading',
      text,
      sectionId,
    });
    usedHeight += height;
  };

  // --- User-managed numbered pages sequence (١، ٢، ٣... to end) ---
  const numberedPages = academic.numberedPages ?? [];
  for (let i = 0; i < numberedPages.length; i++) {
    const pg = numberedPages[i];
    if (currentItems.length > 0) commitPage();

    const pgTitle = pg.title.trim();
    const pgBody = pg.content.trim();

    if (pgTitle) {
      addHeading(pgTitle, 0, pg.id);
    } else if (pgBody) {
      bodyTocEntries.push({
        title: `صفحة ${toArabicDigits(displayNumber)}`,
        pageNumber: displayNumber,
        pageLabel: toArabicDigits(displayNumber),
        level: 0,
      });
    }

    if (pgBody) {
      addParagraphs(pgBody);
    } else if (!pgTitle) {
      currentItems.push({
        type: 'paragraph',
        text: `صفحة ${toArabicDigits(displayNumber)} — أضف عنواناً أو نصاً لهذه الصفحة.`,
      });
    }

    commitPage();
  }

  // --- Section 3: Research Intro (المدخل البحثي) ---
  const intro = academic.intro;
  const introHasContent =
    intro.introduction.trim() ||
    intro.problem.trim() ||
    intro.importance.trim() ||
    intro.methodology.trim() ||
    intro.objectives.some((o) => o.trim()) ||
    intro.structure.trim();

  if (introHasContent) {
    addHeading('المدخل البحثي', 0, 'intro_root');
    if (intro.introduction.trim()) {
      addHeading('المقدمة', 1, 'intro_main');
      addParagraphs(intro.introduction);
    }
    if (intro.problem.trim()) {
      addHeading('مشكلة البحث', 1, 'intro_problem');
      addParagraphs(intro.problem);
    }
    if (intro.importance.trim()) {
      addHeading('أهمية البحث', 1, 'intro_importance');
      addParagraphs(intro.importance);
    }
    if (intro.methodology.trim()) {
      addHeading('منهج البحث', 1, 'intro_method');
      addParagraphs(intro.methodology);
    }
    const cleanObjs = intro.objectives.map((x) => x.trim()).filter(Boolean);
    if (cleanObjs.length > 0) {
      addHeading('أهداف البحث', 1, 'intro_objectives');
      addNumberedList(cleanObjs);
    }
    if (intro.structure.trim()) {
      addHeading('هيكلية البحث', 1, 'intro_structure');
      addParagraphs(intro.structure);
    }
  }

  // --- Section 4: Hierarchical Body (المباحث / المطالب / الفروع) ---
  for (const mabhath of academic.body) {
    if (currentItems.length > 0) commitPage();
    addHeading(mabhath.title.trim() || 'مبحث بدون عنوان', 0, mabhath.id);
    if (mabhath.content.trim()) {
      addParagraphs(mabhath.content);
    }
    for (const matlab of mabhath.matalib) {
      addHeading(matlab.title.trim() || 'مطلب بدون عنوان', 1, matlab.id);
      if (matlab.content.trim()) {
        addParagraphs(matlab.content);
      }
      for (const branch of matlab.branches) {
        addHeading(branch.title.trim() || 'فرع بدون عنوان', 2, branch.id);
        if (branch.content.trim()) {
          addParagraphs(branch.content);
        }
      }
    }
  }

  // --- Section 5: Conclusion (الخاتمة) ---
  const resItems = academic.conclusion.results.map((x) => x.trim()).filter(Boolean);
  const recItems = academic.conclusion.recommendations.map((x) => x.trim()).filter(Boolean);
  if (resItems.length > 0 || recItems.length > 0) {
    if (currentItems.length > 0) commitPage();
    addHeading('الخاتمة', 0, 'conclusion_root');
    if (resItems.length > 0) {
      addHeading('أولاً: النتائج', 1, 'conclusion_results');
      addNumberedList(resItems);
    }
    if (recItems.length > 0) {
      addHeading('ثانياً: التوصيات', 1, 'conclusion_recommendations');
      addNumberedList(recItems);
    }
  }

  // --- Section 6: Classified Sources (قائمة المصادر المصنّفة) ---
  const nonEmptySources = academic.sources.filter((cat) =>
    cat.items.some((item) => item.trim().length > 0)
  );
  if (nonEmptySources.length > 0) {
    if (currentItems.length > 0) commitPage();
    addHeading('قائمة المصادر والمراجع', 0, 'sources_root');
    for (const cat of nonEmptySources) {
      addHeading(cat.title.trim() || 'مصادر عامة', 1, cat.id);
      addNumberedList(cat.items);
    }
  }

  if (currentItems.length > 0 || displayNumber === 1) {
    if (currentItems.length === 0 && displayNumber === 1) {
      currentItems.push({
        type: 'paragraph',
        text: 'ابدأ بكتابة المدخل البحثي والمباحث من شاشة تحرير البحث ليظهر المحتوى منسقاً هنا على ورق A4.',
      });
    }
    commitPage();
  }

  // Fill TOC table entries (prefers user-edited custom rows when present, otherwise auto-generated)
  if (tocSlotIndex !== -1) {
    const tocPage = pages[tocSlotIndex];
    if (tocPage && tocPage.kind === 'toc') {
      const allEntries: A4TocEntry[] = Array.isArray(academic.customTocEntries)
        ? academic.customTocEntries.map((item) => ({
            title: item.title,
            pageNumber: 0,
            pageLabel: item.pageLabel,
            level: item.level,
          }))
        : [...prelimEntries, ...bodyTocEntries];
      const maxRowsPerPage = 24;
      if (allEntries.length <= maxRowsPerPage) {
        tocPage.entries = allEntries;
      } else {
        tocPage.entries = allEntries.slice(0, maxRowsPerPage);
        const extraChunks: A4TocEntry[][] = [];
        for (let i = maxRowsPerPage; i < allEntries.length; i += maxRowsPerPage) {
          extraChunks.push(allEntries.slice(i, i + maxRowsPerPage));
        }
        const extraPages: A4Page[] = extraChunks.map((chunk, idx) => ({
          kind: 'toc',
          pageNumber: tocPage.pageNumber + idx + 1,
          labelNumber: toAbjadLetter(prelimIndex + idx),
          entries: chunk,
          withBorder,
        }));
        pages.splice(tocSlotIndex + 1, 0, ...extraPages);
      }
    }
  }

  return pages;
}

export function paginateDocument(doc: StudyDocument): A4Page[] {
  if (doc.examTemplate) {
    return paginateExamPaper(doc.examTemplate);
  }

  const pages: A4ContentPage[] = [];
  const blocks = doc.content
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  const dateLabel = new Date(doc.updatedAt).toLocaleDateString('ar-EG', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  let pageNumber = 1;
  let currentItems: A4PageItem[] = [];
  let usedHeight = DOC_HEADER_HEIGHT;

  const commitPage = (isFirst: boolean) => {
    pages.push({
      kind: 'content',
      pageNumber,
      displayNumber: pageNumber,
      labelNumber: toArabicDigits(pageNumber),
      items: currentItems,
      withBorder: false,
      docHeader: isFirst
        ? {
            title: doc.title || 'مستند بدون عنوان',
            category: doc.category,
            typeLabel: doc.typeLabel,
            dateLabel,
          }
        : undefined,
    });
    pageNumber++;
    currentItems = [];
    usedHeight = 0;
  };

  if (blocks.length === 0) {
    currentItems.push({ type: 'paragraph', text: 'المستند فارغ حالياً.' });
    commitPage(true);
    return pages;
  }

  for (const block of blocks) {
    let remaining = block;
    while (remaining.length > 0) {
      const availableHeight = PAGE_BODY_HEIGHT - usedHeight;
      const neededHeight = estimateParagraphLines(remaining) * LINE_HEIGHT_BODY + PARA_MARGIN_BOTTOM;
      if (neededHeight <= availableHeight) {
        currentItems.push({ type: 'paragraph', text: remaining });
        usedHeight += neededHeight;
        remaining = '';
      } else {
        const maxLines = Math.floor((availableHeight - PARA_MARGIN_BOTTOM) / LINE_HEIGHT_BODY);
        if (maxLines >= 3) {
          const [head, tail] = splitLongParagraph(remaining, maxLines);
          currentItems.push({ type: 'paragraph', text: head });
          remaining = tail;
          commitPage(pages.length === 0);
        } else {
          commitPage(pages.length === 0);
        }
      }
    }
  }

  if (currentItems.length > 0) {
    commitPage(pages.length === 0);
  }

  return pages;
}

export function estimateResearchPageCount(paper: ResearchPaper): number {
  return paginateResearch(paper).length;
}
