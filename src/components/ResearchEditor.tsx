import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Compass,
  Eye,
  FileText,
  ImagePlus,
  Layers,
  ListChecks,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Settings2,
  Share2,
  Trash2,
} from 'lucide-react';
import type {
  A4TocEntry,
  IraqiResearchStructure,
  ResearchPaper,
  ResearchSourceCategory,
  ResearchTocItem,
  ShareTarget,
} from '../types';
import { createId } from '../lib/db';
import { paginateResearch } from '../lib/a4Pagination';
import {
  countBodyNodes,
  createResearchNumberedPage,
  createResearchTocItem,
  ensureIraqiResearch,
  readAndResizeLogoFile,
  syncLegacyFieldsFromAcademic,
  toArabicDigits,
} from '../lib/researchStructure';
import { ResearchBodyEditor } from './ResearchBodyEditor';
import { ResearchFormattingTextarea } from './ResearchFormattingTextarea';

type EditorTab =
  | 'cover'
  | 'quran'
  | 'dedication'
  | 'acknowledgement'
  | 'toc'
  | 'pages'
  | 'intro'
  | 'body'
  | 'conclusion'
  | 'sources'
  | 'settings';

const FRONT_TABS: Array<{ id: EditorTab; label: string; shortLabel: string; icon: typeof FileText }> = [
  { id: 'cover', label: '1. الغلاف الخارجي للبحث', shortLabel: '1. الغلاف', icon: FileText },
  { id: 'quran', label: '2. الآية القرآنية', shortLabel: '2. الآية', icon: BookOpen },
  { id: 'dedication', label: '3. الإهداء', shortLabel: '3. الإهداء', icon: BookOpen },
  { id: 'acknowledgement', label: '4. الشكر والتقدير', shortLabel: '4. الشكر', icon: BookOpen },
  { id: 'toc', label: '5. قائمة المحتويات', shortLabel: '5. المحتويات', icon: ListChecks },
];

const EXTRA_TABS: Array<{ id: EditorTab; label: string; shortLabel: string; icon: typeof FileText }> = [
  { id: 'intro', label: 'المدخل البحثي', shortLabel: 'المدخل', icon: Compass },
  { id: 'body', label: 'متن البحث (مباحث)', shortLabel: 'المتن', icon: Layers },
  { id: 'conclusion', label: 'الخاتمة (النتائج والتوصيات)', shortLabel: 'الخاتمة', icon: ListChecks },
  { id: 'sources', label: 'قائمة المصادر', shortLabel: 'المصادر', icon: BookOpen },
  { id: 'settings', label: 'إعدادات البحث', shortLabel: 'الإعدادات', icon: Settings2 },
];

interface NumberedListEditorProps {
  title: string;
  items: string[];
  addLabel: string;
  placeholder: string;
  onChange: (items: string[]) => void;
}

function NumberedListEditor({
  title,
  items,
  addLabel,
  placeholder,
  onChange,
}: NumberedListEditorProps) {
  const move = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= items.length) return;
    const copy = [...items];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    onChange(copy);
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-bold text-[var(--on-surface)]">{title}</h4>
        <button
          type="button"
          onClick={() => onChange([...items, ''])}
          className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3 text-xs font-bold text-[var(--primary)] hover:bg-[var(--surface-variant)]"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{addLabel}</span>
        </button>
      </div>

      <div className="space-y-2">
        {items.map((item, idx) => (
          <div key={idx} className="flex items-start gap-2">
            <span className="mt-2.5 w-6 shrink-0 text-center text-xs font-extrabold text-[var(--primary)]">
              {toArabicDigits(idx + 1)}.
            </span>
            <input
              type="text"
              value={item}
              onChange={(e) =>
                onChange(items.map((val, i) => (i === idx ? e.target.value : val)))
              }
              placeholder={placeholder}
              className="min-w-0 flex-1 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3 py-2 text-sm outline-none focus:border-[var(--primary)] focus:bg-[var(--surface-card)]"
            />
            <div className="mt-1 flex shrink-0 items-center gap-1">
              <button
                type="button"
                disabled={idx === 0}
                onClick={() => move(idx, -1)}
                className="inline-flex min-h-[30px] min-w-[30px] items-center justify-center rounded-lg bg-[var(--surface-low)] text-[var(--on-surface-variant)] disabled:opacity-35"
                aria-label="نقل لأعلى"
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={idx === items.length - 1}
                onClick={() => move(idx, 1)}
                className="inline-flex min-h-[30px] min-w-[30px] items-center justify-center rounded-lg bg-[var(--surface-low)] text-[var(--on-surface-variant)] disabled:opacity-35"
                aria-label="نقل لأسفل"
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = items.filter((_, i) => i !== idx);
                  onChange(next.length > 0 ? next : ['']);
                }}
                className="inline-flex min-h-[30px] min-w-[30px] items-center justify-center rounded-lg bg-[var(--error-container)] text-[var(--on-error-container)]"
                aria-label="حذف"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

interface ResearchEditorProps {
  paper: ResearchPaper;
  onChange: (paper: ResearchPaper) => void;
  onBack: () => void;
  onSave: (paper: ResearchPaper, silent?: boolean) => void;
  onDelete: (id: string) => void;
  onPreviewA4: (paper: ResearchPaper) => void;
  onPrintResearch: (paper: ResearchPaper) => void;
  onShare: (target: ShareTarget) => void;
  onNotify: (message: string) => void;
}

export function ResearchEditor({
  paper: rawPaper,
  onChange,
  onBack,
  onSave,
  onDelete,
  onPreviewA4,
  onPrintResearch,
  onShare,
  onNotify,
}: ResearchEditorProps) {
  const paper = useMemo(() => ensureIraqiResearch(rawPaper), [rawPaper]);
  const academic = paper.academic!;

  const [activeTab, setActiveTab] = useState<EditorTab>('cover');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [autoSaveState, setAutoSaveState] = useState<'idle' | 'saving' | 'saved'>('saved');

  const dirtyRef = useRef(false);
  const autoSaveTimerRef = useRef<number | null>(null);
  const latestPaperRef = useRef<ResearchPaper>(paper);
  latestPaperRef.current = paper;

  // Debounced auto-save to IndexedDB whenever the user edits
  useEffect(() => {
    if (!dirtyRef.current) return;
    setAutoSaveState('saving');
    if (autoSaveTimerRef.current) window.clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = window.setTimeout(() => {
      onSave(latestPaperRef.current, true);
      dirtyRef.current = false;
      setAutoSaveState('saved');
    }, 450);
    return () => {
      if (autoSaveTimerRef.current) window.clearTimeout(autoSaveTimerRef.current);
    };
  }, [paper, onSave]);

  const commitChange = (nextPaper: ResearchPaper) => {
    dirtyRef.current = true;
    setAutoSaveState('saving');
    onChange(syncLegacyFieldsFromAcademic(nextPaper));
  };

  const updateAcademic = <K extends keyof IraqiResearchStructure>(
    section: K,
    value: IraqiResearchStructure[K]
  ) => {
    commitChange({
      ...paper,
      academic: { ...academic, [section]: value },
    });
  };

  const updateCover = <K extends keyof IraqiResearchStructure['cover']>(
    key: K,
    value: IraqiResearchStructure['cover'][K]
  ) => {
    updateAcademic('cover', { ...academic.cover, [key]: value });
  };

  const updatePreliminary = <K extends keyof IraqiResearchStructure['preliminary']>(
    key: K,
    value: IraqiResearchStructure['preliminary'][K]
  ) => {
    updateAcademic('preliminary', { ...academic.preliminary, [key]: value });
  };

  const updateIntro = <K extends keyof IraqiResearchStructure['intro']>(
    key: K,
    value: IraqiResearchStructure['intro'][K]
  ) => {
    updateAcademic('intro', { ...academic.intro, [key]: value });
  };

  const updateConclusion = <K extends keyof IraqiResearchStructure['conclusion']>(
    key: K,
    value: IraqiResearchStructure['conclusion'][K]
  ) => {
    updateAcademic('conclusion', { ...academic.conclusion, [key]: value });
  };

  const handleLogoUpload = async (file: File) => {
    try {
      const dataUrl = await readAndResizeLogoFile(file, 320);
      updateCover('logoDataUrl', dataUrl);
      onNotify('تم رفع شعار الجامعة/الكلية وحفظه محلياً على الغلاف.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذّر قراءة صورة الشعار.');
    }
  };

  const handleManualSave = () => {
    if (autoSaveTimerRef.current) window.clearTimeout(autoSaveTimerRef.current);
    dirtyRef.current = false;
    onSave(paper, false);
    setAutoSaveState('saved');
  };

  const handleBack = () => {
    if (autoSaveTimerRef.current) window.clearTimeout(autoSaveTimerRef.current);
    if (dirtyRef.current) {
      dirtyRef.current = false;
      onSave(latestPaperRef.current, true);
    }
    onBack();
  };

  const handleShare = () => {
    onShare({ kind: 'research', paper });
  };

  // Compute live pagination + live 3-column Table of Contents
  const computedPages = useMemo(() => paginateResearch(paper), [paper]);
  const liveTocEntries = useMemo<A4TocEntry[]>(() => {
    const entries: A4TocEntry[] = [];
    for (const p of computedPages) {
      if (p.kind === 'toc') {
        entries.push(...p.entries);
      }
    }
    return entries;
  }, [computedPages]);

  const bodyCounts = useMemo(() => countBodyNodes(academic), [academic]);
  const numberedPages = academic.numberedPages ?? [];
  const isCustomToc = Array.isArray(academic.customTocEntries);

  // Resolve editable TOC rows: use saved custom rows if edited, otherwise seed from auto pagination
  const editableTocRows = useMemo<ResearchTocItem[]>(() => {
    if (Array.isArray(academic.customTocEntries)) {
      return academic.customTocEntries;
    }
    return liveTocEntries.map((entry, idx) => ({
      id: `auto_toc_${idx}`,
      title: entry.title,
      pageLabel: entry.pageLabel,
      level: entry.level,
    }));
  }, [academic.customTocEntries, liveTocEntries]);

  const materializeTocRows = (): ResearchTocItem[] => {
    if (Array.isArray(academic.customTocEntries)) {
      return academic.customTocEntries.map((row) => ({ ...row }));
    }
    return liveTocEntries.map((entry, idx) => ({
      id: `auto_toc_${idx}`,
      title: entry.title,
      pageLabel: entry.pageLabel,
      level: entry.level,
    }));
  };

  const addTocRow = (afterIndex?: number) => {
    const base = materializeTocRows();
    const insertAt =
      typeof afterIndex === 'number' && afterIndex >= 0 ? afterIndex + 1 : base.length;
    base.splice(insertAt, 0, createResearchTocItem({ title: '', pageLabel: '', level: 0 }));
    updateAcademic('customTocEntries', base);
  };

  const updateTocRow = (
    idx: number,
    patch: Partial<Pick<ResearchTocItem, 'title' | 'pageLabel' | 'level'>>
  ) => {
    const base = materializeTocRows();
    if (!base[idx]) return;
    base[idx] = { ...base[idx], ...patch };
    updateAcademic('customTocEntries', base);
  };

  const moveTocRow = (idx: number, delta: -1 | 1) => {
    const base = materializeTocRows();
    const target = idx + delta;
    if (target < 0 || target >= base.length) return;
    const [moved] = base.splice(idx, 1);
    base.splice(target, 0, moved);
    updateAcademic('customTocEntries', base);
  };

  const deleteTocRow = (idx: number) => {
    const base = materializeTocRows();
    base.splice(idx, 1);
    updateAcademic('customTocEntries', base);
  };

  const resetTocToAuto = () => {
    updateAcademic('customTocEntries', undefined);
    onNotify('تم تحديث قائمة المحتويات تلقائياً من عناوين البحث.');
  };

  // Numbered pages sequence CRUD (١، ٢، ٣... to end)
  const addNumberedPage = (afterIndex?: number) => {
    const insertAt =
      typeof afterIndex === 'number' && afterIndex >= 0 ? afterIndex + 1 : numberedPages.length;
    const newPage = createResearchNumberedPage(insertAt + 1);
    const next = [...numberedPages];
    next.splice(insertAt, 0, newPage);
    updateAcademic('numberedPages', next);
    setActiveTab('pages');
    onNotify(`تمت إضافة الصفحة رقم ${toArabicDigits(insertAt + 1)}.`);
  };

  const updateNumberedPage = (id: string, field: 'title' | 'content', value: string) => {
    updateAcademic(
      'numberedPages',
      numberedPages.map((pg) => (pg.id === id ? { ...pg, [field]: value } : pg))
    );
  };

  const moveNumberedPage = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= numberedPages.length) return;
    const next = [...numberedPages];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    updateAcademic('numberedPages', next);
  };

  const deleteNumberedPage = (id: string) => {
    updateAcademic(
      'numberedPages',
      numberedPages.filter((pg) => pg.id !== id)
    );
    onNotify('تم حذف الصفحة وإعادة ترقيم الصفحات المتبقية تلقائياً.');
  };

  // Sources CRUD
  const addSourceCategory = () => {
    const title = newCategoryName.trim();
    if (!title) return;
    const next: ResearchSourceCategory = { id: createId('src_cat'), title, items: [] };
    updateAcademic('sources', [...academic.sources, next]);
    setNewCategoryName('');
  };

  const deleteSourceCategory = (catId: string) => {
    updateAcademic(
      'sources',
      academic.sources.filter((c) => c.id !== catId)
    );
  };

  const updateCategoryTitle = (catId: string, title: string) => {
    updateAcademic(
      'sources',
      academic.sources.map((c) => (c.id === catId ? { ...c, title } : c))
    );
  };

  const addSourceItem = (catId: string) => {
    updateAcademic(
      'sources',
      academic.sources.map((c) => (c.id === catId ? { ...c, items: [...c.items, ''] } : c))
    );
  };

  const updateSourceItem = (catId: string, idx: number, value: string) => {
    updateAcademic(
      'sources',
      academic.sources.map((c) =>
        c.id !== catId
          ? c
          : { ...c, items: c.items.map((item, i) => (i === idx ? value : item)) }
      )
    );
  };

  const removeSourceItem = (catId: string, idx: number) => {
    updateAcademic(
      'sources',
      academic.sources.map((c) =>
        c.id !== catId ? c : { ...c, items: c.items.filter((_, i) => i !== idx) }
      )
    );
  };

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--outline-subtle)] pb-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-3.5 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-low)]"
          >
            <ArrowRight className="h-4 w-4" />
            <span>رجوع</span>
          </button>
          <span className="text-[11px] font-bold text-[var(--on-surface-variant)]">
            {autoSaveState === 'saving' ? 'جاري الحفظ...' : 'محفوظ تلقائياً'} ·{' '}
            <span className="font-mono-nums">{toArabicDigits(computedPages.length)}</span> صفحة A4
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onPreviewA4(paper)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-3.5 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-low)]"
          >
            <Eye className="h-4 w-4" />
            <span>معاينة A4</span>
          </button>
          <button
            type="button"
            onClick={handleManualSave}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 text-xs font-bold whitespace-nowrap text-[var(--on-primary)] hover:bg-[var(--primary-hover)]"
          >
            <Save className="h-4 w-4" />
            <span>حفظ</span>
          </button>
        </div>
      </div>

      {/* Mobile horizontal quick navigation bar */}
      <nav
        className="scrollbar-none -mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-1 lg:hidden"
        aria-label="أقسام البحث"
      >
        {FRONT_TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[38px] shrink-0 rounded-xl border px-3 text-xs font-bold whitespace-nowrap transition-colors ${
                isActive
                  ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary)]'
                  : 'border-[var(--outline-variant)] bg-[var(--surface-card)] text-[var(--on-surface-variant)]'
              }`}
            >
              {tab.shortLabel}
            </button>
          );
        })}

        <span
          className="mx-0.5 h-6 w-px shrink-0 bg-[var(--outline-variant)]"
          aria-hidden="true"
        />

        <button
          type="button"
          onClick={() => setActiveTab('pages')}
          className={`min-h-[38px] shrink-0 rounded-xl border px-3 text-xs font-bold whitespace-nowrap transition-colors ${
            activeTab === 'pages'
              ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary)]'
              : 'border-[var(--outline-variant)] bg-[var(--surface-card)] text-[var(--on-surface-variant)]'
          }`}
        >
          الصفحات (١-{toArabicDigits(Math.max(1, numberedPages.length))})
        </button>

        {EXTRA_TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[38px] shrink-0 rounded-xl border px-3 text-xs font-bold whitespace-nowrap transition-colors ${
                isActive
                  ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary)]'
                  : 'border-[var(--outline-variant)] bg-[var(--surface-card)] text-[var(--on-surface-variant)]'
              }`}
            >
              {tab.shortLabel}
            </button>
          );
        })}
      </nav>

      {/* Main layout: Desktop sticky right sidebar + editor workspace */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        <aside className="hidden lg:sticky lg:top-20 lg:col-span-3 lg:block">
          <nav
            className="space-y-1 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-2.5"
            aria-label="هيكل البحث"
          >
            <p className="px-3 py-1.5 text-[11px] font-bold text-[var(--on-surface-variant)]">
              تقسيم البحث الأساسي
            </p>
            {FRONT_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex min-h-[40px] w-full items-center justify-between gap-2 rounded-xl px-3 text-right text-xs font-bold transition-colors ${
                    isActive
                      ? 'bg-[var(--surface-variant)] text-[var(--primary)]'
                      : 'text-[var(--on-surface-variant)] hover:bg-[var(--surface-low)] hover:text-[var(--on-surface)]'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{tab.label}</span>
                  </span>
                </button>
              );
            })}

            {/* 6. Visual divider before numbered pages sequence */}
            <div className="px-2 py-2">
              <div className="flex items-center gap-2 text-[10px] font-bold text-[var(--on-surface-variant)]">
                <span>6.</span>
                <span className="h-px flex-1 bg-[var(--outline-variant)]" />
              </div>
              <p className="mt-1.5 px-1 text-[11px] font-extrabold text-[var(--primary)]">
                تسلسل الصفحات المرقّمة (١ إلى {toArabicDigits(Math.max(1, numberedPages.length))})
              </p>
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('pages')}
              className={`flex min-h-[40px] w-full items-center justify-between gap-2 rounded-xl px-3 text-right text-xs font-bold transition-colors ${
                activeTab === 'pages'
                  ? 'bg-[var(--surface-variant)] text-[var(--primary)]'
                  : 'text-[var(--on-surface-variant)] hover:bg-[var(--surface-low)] hover:text-[var(--on-surface)]'
              }`}
            >
              <span className="flex items-center gap-2 truncate">
                <FileText className="h-4 w-4 shrink-0" />
                <span className="truncate">الصفحات المرقّمة</span>
              </span>
              <span className="font-mono-nums text-[11px] opacity-80">
                {toArabicDigits(numberedPages.length)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => addNumberedPage()}
              className="flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[var(--outline-variant)] bg-[var(--surface-low)] px-3 text-xs font-bold text-[var(--primary)] transition-colors hover:bg-[var(--surface-variant)]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>إضافة صفحة جديدة</span>
            </button>

            {/* Remaining Academic Content (preserved without deletion) */}
            <div className="my-2 border-t border-[var(--outline-subtle)] pt-2">
              <p className="px-3 py-1 text-[11px] font-bold text-[var(--on-surface-variant)]">
                باقي المحتويات الأكاديمية
              </p>
            </div>

            {EXTRA_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex min-h-[38px] w-full items-center justify-between gap-2 rounded-xl px-3 text-right text-xs font-bold transition-colors ${
                    isActive
                      ? 'bg-[var(--surface-variant)] text-[var(--primary)]'
                      : 'text-[var(--on-surface-variant)] hover:bg-[var(--surface-low)] hover:text-[var(--on-surface)]'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{tab.label}</span>
                  </span>
                  {tab.id === 'body' && (
                    <span className="font-mono-nums text-[11px] opacity-80">
                      {toArabicDigits(bodyCounts.mabath)}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Active Section Editor */}
        <div className="space-y-5 lg:col-span-9">
          {/* 1. COVER PAGE */}
          {activeTab === 'cover' && (
            <section className="space-y-4 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-5">
              <div>
                <h3 className="text-base font-extrabold">1. صفحة الغلاف</h3>
                <p className="mt-0.5 text-xs text-[var(--on-surface-variant)]">
                  الترويسة العراقية الرسمية مع شعار الجامعة وعنوان البحث وعبارة التقديم والسنة الهجرية والميلادية.
                </p>
              </div>

              {/* Crest / Logo uploader */}
              <div className="flex flex-wrap items-center gap-4 rounded-xl bg-[var(--surface-low)] p-4">
                {academic.cover.logoDataUrl ? (
                  <img
                    src={academic.cover.logoDataUrl}
                    alt="شعار الجامعة أو الكلية"
                    className="h-20 w-20 shrink-0 rounded-xl border border-[var(--outline-variant)] bg-white object-contain p-1"
                  />
                ) : (
                  <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-dashed border-[var(--outline-variant)] bg-[var(--surface-card)] text-[var(--on-surface-variant)]">
                    <ImagePlus className="h-7 w-7 opacity-70" />
                  </div>
                )}

                <div className="space-y-2">
                  <p className="text-xs font-bold">شعار الجامعة أو الكلية (أعلى الغلاف)</p>
                  <div className="flex flex-wrap gap-2">
                    <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3.5 text-xs font-bold text-[var(--on-primary)] hover:bg-[var(--primary-hover)]">
                      <ImagePlus className="h-3.5 w-3.5" />
                      <span>{academic.cover.logoDataUrl ? 'تغيير الشعار' : 'رفع صورة الشعار'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void handleLogoUpload(file);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {academic.cover.logoDataUrl && (
                      <button
                        type="button"
                        onClick={() => updateCover('logoDataUrl', undefined)}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-[var(--error-container)] px-3 text-xs font-bold text-[var(--on-error-container)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>إزالة الشعار</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label htmlFor="cv-rep" className="block text-xs font-bold text-[var(--on-surface-variant)]">
                    الدولة
                  </label>
                  <input
                    id="cv-rep"
                    type="text"
                    value={academic.cover.republic}
                    onChange={(e) => updateCover('republic', e.target.value)}
                    className="w-full rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--primary)] focus:bg-[var(--surface-card)]"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="cv-min" className="block text-xs font-bold text-[var(--on-surface-variant)]">
                    الوزارة
                  </label>
                  <input
                    id="cv-min"
                    type="text"
                    value={academic.cover.ministry}
                    onChange={(e) => updateCover('ministry', e.target.value)}
                    className="w-full rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--primary)] focus:bg-[var(--surface-card)]"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="cv-uni" className="block text-xs font-bold text-[var(--on-surface-variant)]">
                    اسم الجامعة / الكلية
                  </label>
                  <input
                    id="cv-uni"
                    type="text"
                    value={academic.cover.universityCollege}
                    onChange={(e) => updateCover('universityCollege', e.target.value)}
                    placeholder="جامعة بغداد / كلية القانون"
                    className="w-full rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--primary)] focus:bg-[var(--surface-card)]"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="cv-dept" className="block text-xs font-bold text-[var(--on-surface-variant)]">
                    القسم
                  </label>
                  <input
                    id="cv-dept"
                    type="text"
                    value={academic.cover.department}
                    onChange={(e) => updateCover('department', e.target.value)}
                    placeholder="قسم ..."
                    className="w-full rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--primary)] focus:bg-[var(--surface-card)]"
                  />
                </div>
              </div>

              <div className="space-y-1.5 rounded-xl border border-[var(--primary)]/30 bg-[var(--surface-low)] p-4">
                <label htmlFor="cv-title" className="block text-center text-xs font-bold text-[var(--primary)]">
                  عنوان البحث (يظهر بخط عريض وبارز في المنتصف)
                </label>
                <input
                  id="cv-title"
                  type="text"
                  value={paper.title}
                  onChange={(e) => commitChange({ ...paper, title: e.target.value })}
                  placeholder="اكتب عنوان البحث الجامعي هنا..."
                  className="w-full rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-4 py-3 text-center text-lg font-extrabold outline-none focus:border-[var(--primary)]"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="cv-stmt" className="block text-xs font-bold text-[var(--on-surface-variant)]">
                  عبارة التقديم
                </label>
                <textarea
                  id="cv-stmt"
                  rows={2}
                  value={academic.cover.submissionStatement}
                  onChange={(e) => updateCover('submissionStatement', e.target.value)}
                  placeholder="بحث مقدم إلى مجلس كلية ... وهو جزء من متطلبات نيل شهادة البكالوريوس"
                  className="w-full resize-y rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3.5 py-2.5 text-sm leading-6 outline-none focus:border-[var(--primary)] focus:bg-[var(--surface-card)]"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label htmlFor="cv-author" className="block text-xs font-bold text-[var(--on-surface-variant)]">
                    إعداد الطالب
                  </label>
                  <input
                    id="cv-author"
                    type="text"
                    value={paper.author}
                    onChange={(e) => commitChange({ ...paper, author: e.target.value })}
                    placeholder="الاسم الكامل للطالب"
                    className="w-full rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--primary)] focus:bg-[var(--surface-card)]"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="cv-sup" className="block text-xs font-bold text-[var(--on-surface-variant)]">
                    بإشراف
                  </label>
                  <input
                    id="cv-sup"
                    type="text"
                    value={paper.supervisor}
                    onChange={(e) => commitChange({ ...paper, supervisor: e.target.value })}
                    placeholder="أ.د. / م.د. ..."
                    className="w-full rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--primary)] focus:bg-[var(--surface-card)]"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="cv-hijri" className="block text-xs font-bold text-[var(--on-surface-variant)]">
                    السنة الهجرية
                  </label>
                  <input
                    id="cv-hijri"
                    type="text"
                    value={academic.cover.hijriYear}
                    onChange={(e) => updateCover('hijriYear', e.target.value)}
                    placeholder="1447 هـ"
                    className="w-full rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--primary)] focus:bg-[var(--surface-card)]"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="cv-greg" className="block text-xs font-bold text-[var(--on-surface-variant)]">
                    السنة الميلادية
                  </label>
                  <input
                    id="cv-greg"
                    type="text"
                    value={academic.cover.gregorianYear}
                    onChange={(e) => updateCover('gregorianYear', e.target.value)}
                    placeholder="2026 م"
                    className="w-full rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--primary)] focus:bg-[var(--surface-card)]"
                  />
                </div>
              </div>
            </section>
          )}

          {/* 2. QURAN VERSE PAGE (أ) */}
          {activeTab === 'quran' && (
            <section className="space-y-3 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-extrabold">2. الآية القرآنية</h3>
                <span className="text-xs font-bold text-[var(--primary)]">صفحة (أ)</span>
              </div>
              <div className="space-y-1">
                <label htmlFor="pre-basmala" className="block text-xs font-bold text-[var(--on-surface-variant)]">
                  البسملة
                </label>
                <input
                  id="pre-basmala"
                  type="text"
                  value={academic.preliminary.quranBasmala}
                  onChange={(e) => updatePreliminary('quranBasmala', e.target.value)}
                  className="w-full rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3.5 py-2.5 text-center text-sm font-bold outline-none focus:border-[var(--primary)]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="pre-verse" className="block text-xs font-bold text-[var(--on-surface-variant)]">
                  نص الآية الكريمة
                </label>
                <textarea
                  id="pre-verse"
                  rows={3}
                  value={academic.preliminary.quranVerse}
                  onChange={(e) => updatePreliminary('quranVerse', e.target.value)}
                  className="w-full resize-y rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3.5 py-2.5 text-center text-base font-bold leading-8 outline-none focus:border-[var(--primary)]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="pre-surah" className="block text-xs font-bold text-[var(--on-surface-variant)]">
                  السورة ورقم الآية
                </label>
                <input
                  id="pre-surah"
                  type="text"
                  value={academic.preliminary.quranSurah}
                  onChange={(e) => updatePreliminary('quranSurah', e.target.value)}
                  placeholder="سورة المجادلة — الآية (11)"
                  className="w-full rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3.5 py-2 text-center text-sm outline-none focus:border-[var(--primary)]"
                />
              </div>
            </section>
          )}

          {/* 3. DEDICATION PAGE (ب) */}
          {activeTab === 'dedication' && (
            <section className="space-y-3 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-extrabold">3. الإهداء</h3>
                <span className="text-xs font-bold text-[var(--primary)]">صفحة (ب)</span>
              </div>
              <textarea
                rows={7}
                value={academic.preliminary.dedication}
                onChange={(e) => updatePreliminary('dedication', e.target.value)}
                placeholder="إلى من كان لهم الفضل بعد الله..."
                className="w-full resize-y rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3.5 py-3 text-sm leading-8 outline-none focus:border-[var(--primary)]"
              />
            </section>
          )}

          {/* 4. ACKNOWLEDGEMENT PAGE (ج) */}
          {activeTab === 'acknowledgement' && (
            <section className="space-y-3 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-extrabold">4. الشكر والتقدير</h3>
                <span className="text-xs font-bold text-[var(--primary)]">صفحة (ج)</span>
              </div>
              <textarea
                rows={7}
                value={academic.preliminary.acknowledgement}
                onChange={(e) => updatePreliminary('acknowledgement', e.target.value)}
                placeholder="أتقدم بجزيل الشكر والامتنان إلى الأستاذ المشرف..."
                className="w-full resize-y rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3.5 py-3 text-sm leading-8 outline-none focus:border-[var(--primary)]"
              />
            </section>
          )}

          {/* 5. TABLE OF CONTENTS (د) — Editable & expandable */}
          {activeTab === 'toc' && (
            <section className="space-y-4 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-extrabold">5. قائمة المحتويات</h3>
                    <span className="text-xs font-bold text-[var(--primary)]">صفحة (د)</span>
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--on-surface-variant)]">
                    {isCustomToc
                      ? 'وضع التعديل اليدوي مفعّل: يمكنك تعديل الحقول أو إضافة سطور أو إعادة المزامنة التلقائية.'
                      : 'تُقرأ تلقائياً من عناوين البحث. ابدأ بتعديل أي حقل أو إضافة سطر لتخصيصها.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {isCustomToc && (
                    <button
                      type="button"
                      onClick={resetTocToAuto}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3 text-xs font-bold text-[var(--on-surface)] hover:bg-[var(--surface-variant)]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>مزامنة تلقائية</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => addTocRow()}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3.5 text-xs font-bold whitespace-nowrap text-[var(--on-primary)] hover:bg-[var(--primary-hover)]"
                  >
                    <Plus className="h-4 w-4" />
                    <span>إضافة سطر</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-[var(--outline-variant)]">
                <table className="w-full min-w-[540px] border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-[var(--surface-variant)]/70 text-[var(--primary)]">
                      <th className="w-11 border-b border-l border-[var(--outline-variant)] px-2 py-2.5 text-center font-extrabold">
                        ت
                      </th>
                      <th className="border-b border-l border-[var(--outline-variant)] px-3 py-2.5 text-right font-extrabold">
                        الموضوع
                      </th>
                      <th className="w-24 border-b border-l border-[var(--outline-variant)] px-2 py-2.5 text-center font-extrabold">
                        الصفحة
                      </th>
                      <th className="w-32 border-b border-[var(--outline-variant)] px-2 py-2.5 text-center font-extrabold">
                        إجراءات
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {editableTocRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="px-4 py-8 text-center text-xs font-bold text-[var(--on-surface-variant)]"
                        >
                          لا توجد سطور في قائمة المحتويات حالياً. اضغط «إضافة سطر» للبدء.
                        </td>
                      </tr>
                    ) : (
                      editableTocRows.map((entry, idx) => (
                        <tr
                          key={entry.id}
                          className="border-b border-[var(--outline-subtle)] last:border-b-0 hover:bg-[var(--surface-low)]/50"
                        >
                          <td className="border-l border-[var(--outline-subtle)] px-2 py-2 text-center font-bold text-[var(--on-surface-variant)]">
                            {toArabicDigits(idx + 1)}
                          </td>
                          <td className="border-l border-[var(--outline-subtle)] px-2 py-1.5">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={entry.title}
                                onChange={(e) => updateTocRow(idx, { title: e.target.value })}
                                placeholder="اكتب عنوان الموضوع..."
                                aria-label={`الموضوع ${idx + 1}`}
                                className={`min-w-0 flex-1 rounded-lg border border-transparent bg-transparent py-1.5 text-right outline-none focus:border-[var(--primary)] focus:bg-[var(--surface-low)] ${
                                  entry.level === 0
                                    ? 'px-2 font-bold text-[var(--on-surface)]'
                                    : entry.level === 1
                                      ? 'pr-5 pl-2 font-medium text-[var(--on-surface)]'
                                      : 'pr-8 pl-2 text-[var(--on-surface-variant)]'
                                }`}
                              />
                              <select
                                value={entry.level}
                                onChange={(e) =>
                                  updateTocRow(idx, {
                                    level: Number(e.target.value) as 0 | 1 | 2,
                                  })
                                }
                                aria-label={`مستوى السطر ${idx + 1}`}
                                className="shrink-0 rounded-lg border border-[var(--outline-subtle)] bg-[var(--surface-low)] px-1.5 py-1 text-[11px] font-bold text-[var(--on-surface-variant)] outline-none focus:border-[var(--primary)]"
                              >
                                <option value={0}>رئيسي</option>
                                <option value={1}>فرعي</option>
                                <option value={2}>ثانوي</option>
                              </select>
                            </div>
                          </td>
                          <td className="border-l border-[var(--outline-subtle)] px-2 py-1.5">
                            <input
                              type="text"
                              value={entry.pageLabel}
                              onChange={(e) => updateTocRow(idx, { pageLabel: e.target.value })}
                              placeholder="١"
                              aria-label={`رقم الصفحة ${idx + 1}`}
                              className="w-full rounded-lg border border-transparent bg-transparent px-2 py-1.5 text-center font-bold text-[var(--primary)] outline-none focus:border-[var(--primary)] focus:bg-[var(--surface-low)]"
                            />
                          </td>
                          <td className="px-1.5 py-1.5">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveTocRow(idx, -1)}
                                aria-label="تحريك السطر لأعلى"
                                title="تحريك لأعلى"
                                className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded-lg border border-[var(--outline-subtle)] bg-[var(--surface-low)] text-[var(--on-surface-variant)] disabled:opacity-35"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === editableTocRows.length - 1}
                                onClick={() => moveTocRow(idx, 1)}
                                aria-label="تحريك السطر لأسفل"
                                title="تحريك لأسفل"
                                className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded-lg border border-[var(--outline-subtle)] bg-[var(--surface-low)] text-[var(--on-surface-variant)] disabled:opacity-35"
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => addTocRow(idx)}
                                aria-label="إضافة سطر أسفله"
                                title="إضافة سطر أسفله"
                                className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded-lg border border-[var(--outline-subtle)] bg-[var(--surface-low)] text-[var(--primary)] hover:bg-[var(--surface-variant)]"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteTocRow(idx)}
                                aria-label="حذف السطر"
                                title="حذف السطر"
                                className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded-lg bg-[var(--error-container)] text-[var(--on-error-container)]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => addTocRow()}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-dashed border-[var(--outline-variant)] bg-[var(--surface-low)] px-3.5 text-xs font-bold text-[var(--primary)] hover:bg-[var(--surface-variant)]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>إضافة سطر جديد في النهاية</span>
                </button>
                <span className="text-[11px] font-bold text-[var(--on-surface-variant)]">
                  إجمالي السطور: {toArabicDigits(editableTocRows.length)}
                </span>
              </div>

              {/* Direct transition divider to numbered pages */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--outline-variant)] pt-4">
                <p className="text-xs font-bold text-[var(--on-surface-variant)]">
                  6. ــــــــــ بعدها يبدأ تسلسل الصفحات المرقّمة من (١) حتى نهاية البحث.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('pages')}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 text-xs font-bold text-[var(--on-primary)] hover:bg-[var(--primary-hover)]"
                >
                  <span>الانتقال إلى الصفحات المرقّمة</span>
                </button>
              </div>
            </section>
          )}

          {/* 6. NUMBERED PAGES SEQUENCE (١، ٢، ٣... Add / Delete / Reorder) */}
          {activeTab === 'pages' && (
            <div className="space-y-4">
              <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-4 sm:p-5">
                <div>
                  <h3 className="text-base font-extrabold">
                    6. تسلسل الصفحات المرقّمة (١ إلى {toArabicDigits(Math.max(1, numberedPages.length))})
                  </h3>
                  <p className="mt-0.5 text-xs text-[var(--on-surface-variant)]">
                    يمكنك زيادة الصفحات أو حذف أي صفحة أو إعادة ترتيبها مع بقاء جميع المحتويات الأخرى دون حذف.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => addNumberedPage()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 text-xs font-bold whitespace-nowrap text-[var(--on-primary)] hover:bg-[var(--primary-hover)]"
                >
                  <Plus className="h-4 w-4" />
                  <span>إضافة صفحة جديدة</span>
                </button>
              </section>

              {numberedPages.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-[var(--outline-variant)] bg-[var(--surface-card)] px-6 py-10 text-center">
                  <p className="text-sm font-bold">لا توجد صفحات مرقّمة مضافة يدوياً حالياً</p>
                  <p className="text-xs text-[var(--on-surface-variant)]">
                    باقي أقسام البحث (المدخل، المتن، الخاتمة، والمصادر) محفوظة كما هي دون حذف.
                  </p>
                  <button
                    type="button"
                    onClick={() => addNumberedPage()}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 text-xs font-bold text-[var(--on-primary)]"
                  >
                    <Plus className="h-4 w-4" />
                    <span>إضافة صفحة ١</span>
                  </button>
                </div>
              ) : (
                numberedPages.map((pg, idx) => (
                  <section
                    key={pg.id}
                    className="space-y-3 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-4 sm:p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--outline-subtle)] pb-3">
                      <span className="inline-flex items-center rounded-xl bg-[var(--surface-variant)] px-3 py-1 text-xs font-extrabold text-[var(--primary)]">
                        صفحة {toArabicDigits(idx + 1)}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveNumberedPage(idx, -1)}
                          aria-label="تحريك لأعلى"
                          className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-low)] disabled:opacity-40"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === numberedPages.length - 1}
                          onClick={() => moveNumberedPage(idx, 1)}
                          aria-label="تحريك لأسفل"
                          className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-low)] disabled:opacity-40"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => addNumberedPage(idx)}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-low)] px-2.5 text-[11px] font-bold text-[var(--primary)] hover:bg-[var(--surface-variant)]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>صفحة بعدها</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteNumberedPage(pg.id)}
                          aria-label="حذف الصفحة"
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[var(--error-container)] px-2.5 text-[11px] font-bold text-[var(--on-error-container)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>حذف</span>
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-[var(--on-surface-variant)]">
                        عنوان الصفحة (اختياري — يظهر في قائمة المحتويات تلقائياً)
                      </label>
                      <input
                        type="text"
                        value={pg.title}
                        onChange={(e) => updateNumberedPage(pg.id, 'title', e.target.value)}
                        placeholder={`مثال: صفحة ${toArabicDigits(idx + 1)} أو عنوان القسم`}
                        className="w-full rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3.5 py-2 text-sm font-bold outline-none focus:border-[var(--primary)] focus:bg-[var(--surface-card)]"
                      />
                    </div>

                    <ResearchFormattingTextarea
                      label="محتوى الصفحة"
                      value={pg.content}
                      onChange={(val) => updateNumberedPage(pg.id, 'content', val)}
                      placeholder="اكتب محتوى هذه الصفحة هنا..."
                      rows={7}
                    />
                  </section>
                ))
              )}
            </div>
          )}

          {/* EXTRA: RESEARCH INTRO */}
          {activeTab === 'intro' && (
            <section className="space-y-5 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-5">
              <div>
                <h3 className="text-base font-extrabold">المدخل البحثي</h3>
                <p className="mt-0.5 text-xs text-[var(--on-surface-variant)]">
                  يتواصل الترقيم الرقمي للصفحات (١، ٢، ٣...) تلقائياً بعد الصفحات المرقّمة أو يبدأ من هذا القسم.
                </p>
              </div>

              <ResearchFormattingTextarea
                id="in-intro"
                label="المقدمة"
                value={academic.intro.introduction}
                onChange={(val) => updateIntro('introduction', val)}
                rows={5}
                placeholder="تمهيد عام حول موضوع البحث وأهميته في سياقه العلمي..."
              />

              <ResearchFormattingTextarea
                id="in-problem"
                label="مشكلة البحث"
                value={academic.intro.problem}
                onChange={(val) => updateIntro('problem', val)}
                rows={4}
                placeholder="ما الإشكالية الرئيسة أو التساؤلات التي يسعى البحث للإجابة عنها؟"
              />

              <ResearchFormattingTextarea
                id="in-importance"
                label="أهمية البحث"
                value={academic.intro.importance}
                onChange={(val) => updateIntro('importance', val)}
                rows={4}
                placeholder="الأهمية النظرية والتطبيقية للبحث..."
              />

              <ResearchFormattingTextarea
                id="in-method"
                label="منهج البحث"
                value={academic.intro.methodology}
                onChange={(val) => updateIntro('methodology', val)}
                rows={3}
                placeholder="مثال: اعتمد البحث المنهج الوصفي التحليلي..."
              />

              <div className="rounded-xl border border-[var(--outline-subtle)] bg-[var(--surface-low)]/60 p-4">
                <NumberedListEditor
                  title="أهداف البحث (قائمة مرقمة)"
                  items={academic.intro.objectives}
                  addLabel="إضافة هدف"
                  placeholder="اكتب هدفاً واضحاً ومحدداً..."
                  onChange={(items) => updateIntro('objectives', items)}
                />
              </div>

              <ResearchFormattingTextarea
                id="in-structure"
                label="هيكلية البحث"
                value={academic.intro.structure}
                onChange={(val) => updateIntro('structure', val)}
                rows={3}
                placeholder="قُسّم البحث إلى مقدمة ومبحثين وخاتمة..."
              />
            </section>
          )}

          {/* 4. HIERARCHICAL BODY */}
          {activeTab === 'body' && (
            <ResearchBodyEditor
              body={academic.body}
              onChange={(nextBody) => updateAcademic('body', nextBody)}
            />
          )}

          {/* EXTRA: CONCLUSION */}
          {activeTab === 'conclusion' && (
            <section className="space-y-5 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-5">
              <div>
                <h3 className="text-base font-extrabold">الخاتمة</h3>
                <p className="mt-0.5 text-xs text-[var(--on-surface-variant)]">
                  قسمان جاهزان لتنظيم أبرز النتائج المستخلصة والتوصيات العملية.
                </p>
              </div>

              <div className="rounded-xl border border-[var(--outline-subtle)] bg-[var(--surface-low)]/60 p-4">
                <NumberedListEditor
                  title="أولاً: النتائج"
                  items={academic.conclusion.results}
                  addLabel="إضافة نتيجة"
                  placeholder="اكتب النتيجة التي توصل إليها البحث..."
                  onChange={(items) => updateConclusion('results', items)}
                />
              </div>

              <div className="rounded-xl border border-[var(--outline-subtle)] bg-[var(--surface-low)]/60 p-4">
                <NumberedListEditor
                  title="ثانياً: التوصيات"
                  items={academic.conclusion.recommendations}
                  addLabel="إضافة توصية"
                  placeholder="اكتب توصية أو مقترحاً عملياً..."
                  onChange={(items) => updateConclusion('recommendations', items)}
                />
              </div>
            </section>
          )}

          {/* EXTRA: CLASSIFIED SOURCES */}
          {activeTab === 'sources' && (
            <section className="space-y-4 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-5">
              <div>
                <h3 className="text-base font-extrabold">قائمة المصادر المصنّفة</h3>
                <p className="mt-0.5 text-xs text-[var(--on-surface-variant)]">
                  تصنيفات أكاديمية جاهزة مع إمكانية إضافة أو حذف المصادر والتصنيفات.
                </p>
              </div>

              <div className="space-y-3">
                {academic.sources.map((cat) => (
                  <div
                    key={cat.id}
                    className="space-y-2.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] p-3.5"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={cat.title}
                        onChange={(e) => updateCategoryTitle(cat.id, e.target.value)}
                        className="min-w-0 flex-1 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-3 py-1.5 text-sm font-bold outline-none focus:border-[var(--primary)]"
                      />
                      <button
                        type="button"
                        onClick={() => addSourceItem(cat.id)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-[var(--primary)] px-3 text-xs font-bold text-[var(--on-primary)]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>مصدر</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteSourceCategory(cat.id)}
                        className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-xl bg-[var(--error-container)] text-[var(--on-error-container)]"
                        aria-label="حذف التصنيف"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {cat.items.length === 0 ? (
                      <p className="px-1 text-[11px] text-[var(--on-surface-variant)]">
                        لا توجد مصادر مضافة تحت هذا التصنيف بعد.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {cat.items.map((item, idx) => (
                          <div key={idx} className="flex items-center gap-2">
                            <span className="w-6 shrink-0 text-center text-xs font-bold text-[var(--primary)]">
                              {toArabicDigits(idx + 1)}.
                            </span>
                            <input
                              type="text"
                              value={item}
                              onChange={(e) => updateSourceItem(cat.id, idx, e.target.value)}
                              placeholder="المؤلف، عنوان الكتاب/المقال، دار النشر، السنة، ص."
                              className="min-w-0 flex-1 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-3 py-2 text-xs outline-none focus:border-[var(--primary)] sm:text-sm"
                            />
                            <button
                              type="button"
                              onClick={() => removeSourceItem(cat.id, idx)}
                              className="inline-flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg bg-[var(--error-container)] text-[var(--on-error-container)]"
                              aria-label="حذف المصدر"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex flex-col gap-2 border-t border-[var(--outline-subtle)] pt-3 sm:flex-row">
                <input
                  type="text"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="إضافة تصنيف جديد (مثال: خامساً: الرسائل والأطاريح)"
                  className="min-w-0 flex-1 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--primary)]"
                />
                <button
                  type="button"
                  onClick={addSourceCategory}
                  className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-4 text-xs font-bold text-[var(--primary)] hover:bg-[var(--surface-variant)]"
                >
                  <Plus className="h-4 w-4" />
                  <span>إضافة تصنيف</span>
                </button>
              </div>
            </section>
          )}

          {/* 7. INTERNAL SETTINGS (Print / Share / A4 Format / Delete) */}
          {activeTab === 'settings' && (
            <div className="space-y-4">
              <section className="space-y-3 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-5">
                <h3 className="text-base font-extrabold">إعدادات التنسيق والورق (A4)</h3>
                <label className="flex min-h-[36px] cursor-pointer items-center gap-2.5 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={paper.includeCover}
                    onChange={(e) => commitChange({ ...paper, includeCover: e.target.checked })}
                    className="h-4 w-4 accent-[var(--primary)]"
                  />
                  <span>تضمين صفحة الغلاف الأكاديمية</span>
                </label>
                <label className="flex min-h-[36px] cursor-pointer items-center gap-2.5 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={paper.includeToc}
                    onChange={(e) => commitChange({ ...paper, includeToc: e.target.checked })}
                    className="h-4 w-4 accent-[var(--primary)]"
                  />
                  <span>تضمين قائمة المحتويات الجدولية التلقائية</span>
                </label>
                <label className="flex min-h-[36px] cursor-pointer items-center gap-2.5 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={paper.includeBorder}
                    onChange={(e) => commitChange({ ...paper, includeBorder: e.target.checked })}
                    className="h-4 w-4 accent-[var(--primary)]"
                  />
                  <span>إضافة إطار أكاديمي أنيق لصفحات A4</span>
                </label>

                <div className="grid grid-cols-1 gap-2 border-t border-[var(--outline-subtle)] pt-4 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={handleShare}
                    className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3.5 text-xs font-bold whitespace-nowrap text-[var(--primary)] hover:bg-[var(--surface-variant)]"
                  >
                    <Share2 className="h-4 w-4" />
                    <span>مشاركة البحث</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onPrintResearch(paper)}
                    className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3.5 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-variant)]"
                  >
                    <Printer className="h-4 w-4" />
                    <span>طباعة / PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onPreviewA4(paper)}
                    className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[var(--primary)] px-3.5 text-xs font-bold whitespace-nowrap text-[var(--on-primary)] hover:bg-[var(--primary-hover)]"
                  >
                    <Eye className="h-4 w-4" />
                    <span>معاينة A4</span>
                  </button>
                </div>
              </section>

              <section className="flex items-center justify-between rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-5">
                <p className="text-xs text-[var(--on-surface-variant)]">
                  حذف هذا البحث نهائياً من الجهاز المحلي.
                </p>
                {!confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--error-container)] px-4 text-xs font-bold text-[var(--on-error-container)]"
                  >
                    <Trash2 className="h-4 w-4" />
                    <span>حذف البحث</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onDelete(paper.id)}
                      className="inline-flex min-h-[40px] items-center rounded-xl bg-[#b3261e] px-4 text-xs font-bold text-white"
                    >
                      تأكيد الحذف
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="inline-flex min-h-[40px] items-center rounded-xl border border-[var(--outline-variant)] px-3 text-xs font-bold"
                    >
                      إلغاء
                    </button>
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
