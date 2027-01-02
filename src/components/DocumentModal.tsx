import { useEffect, useState } from 'react';
import { ArrowRight, Eye, Printer, Share2, Trash2 } from 'lucide-react';
import type { DocumentCategory, ShareTarget, StudyDocument } from '../types';
import { createId } from '../lib/db';

const CATEGORIES: DocumentCategory[] = [
  'أسئلة امتحانات',
  'سجلات الطلاب',
  'ملازم ومذكرات',
];

const QUICK_TEMPLATES: Record<DocumentCategory, string> = {
  'أسئلة امتحانات': `بسم الله الرحمن الرحيم
المادة: ........................        الزمن: ساعتان        الدرجة الكلية: 50 درجة
اسم الطالب: ...........................................        الشعبة: ...................

السؤال الأول: (20 درجة)

السؤال الثاني: (15 درجة)

السؤال الثالث: (15 درجة)

انتهت الأسئلة — بالتوفيق والنجاح.`,
  'سجلات الطلاب': `سجل الدرجات والحضور
المقرر: ........................        الشعبة: (أ)

1. الاسم الكامل | الحضور: /10 | النشاط: /10 | الامتحان: /30 | المجموع: /50
2. الاسم الكامل | الحضور: /10 | النشاط: /10 | الامتحان: /30 | المجموع: /50

ملاحظات:
- `,
  'ملازم ومذكرات': `عنوان المحاضرة / الدرس

أولاً: الأهداف التعليمية
- 

ثانياً: الشرح والمفاهيم الأساسية


ثالثاً: خلاصة وتمارين تطبيقية
1. `,
};

interface DocumentModalProps {
  open: boolean;
  initialDoc: StudyDocument | null;
  defaultCategory: DocumentCategory;
  onClose: () => void;
  onSave: (doc: StudyDocument) => void;
  onDelete: (id: string) => void;
  onPreviewA4: (doc: StudyDocument) => void;
  onPrintDoc: (doc: StudyDocument) => void;
  onShare: (target: ShareTarget) => void;
}

export function DocumentModal({
  open,
  initialDoc,
  defaultCategory,
  onClose,
  onSave,
  onDelete,
  onPreviewA4,
  onPrintDoc,
  onShare,
}: DocumentModalProps) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<DocumentCategory>(defaultCategory);
  const [typeLabel, setTypeLabel] = useState('A4');
  const [content, setContent] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    setConfirmDelete(false);
    if (initialDoc) {
      setTitle(initialDoc.title);
      setCategory(initialDoc.category);
      setTypeLabel(initialDoc.typeLabel);
      setContent(initialDoc.content);
    } else {
      setTitle('');
      setCategory(defaultCategory);
      setTypeLabel(
        defaultCategory === 'أسئلة امتحانات'
          ? 'A4'
          : defaultCategory === 'سجلات الطلاب'
            ? 'سجل'
            : 'ملزمة'
      );
      setContent(QUICK_TEMPLATES[defaultCategory]);
    }
  }, [open, initialDoc, defaultCategory]);

  if (!open) return null;

  const buildCurrentDoc = (): StudyDocument => ({
    id: initialDoc?.id ?? createId('doc'),
    title: title.trim() || 'ملف بدون عنوان',
    category,
    typeLabel: typeLabel.trim() || 'A4',
    content,
    updatedAt: Date.now(),
    syncStatus: 'pending',
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(buildCurrentDoc());
  };

  const handleShare = () => {
    onShare({ kind: 'document', doc: buildCurrentDoc() });
  };

  return (
    <div
      className="no-print fixed inset-0 z-40 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="doc-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="klt-fade-up flex max-h-[92vh] w-full max-w-2xl flex-col rounded-t-[32px] bg-[var(--surface-card)] text-[var(--on-surface)] shadow-2xl sm:rounded-[28px]"
      >
        <div className="flex items-center justify-between gap-2 px-5 pb-3 pt-5">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="klt-btn-secondary klt-press inline-flex min-h-[38px] items-center gap-1 px-3 text-xs font-extrabold text-[var(--on-surface)]"
              aria-label="رجوع"
              title="رجوع"
            >
              <ArrowRight className="h-4 w-4" strokeWidth={1.9} />
              <span>رجوع</span>
            </button>
            <h2 id="doc-modal-title" className="text-base font-black">
              {initialDoc ? 'تعديل الملف' : 'إضافة ملف جديد'}
            </h2>
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="space-y-1.5">
            <label htmlFor="doc-title-input" className="block text-xs font-bold text-[var(--on-surface-variant)]">
              عنوان الملف
            </label>
            <input
              id="doc-title-input"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="مثال: امتحان نهاية الفصل — الرياضيات"
              className="klt-input w-full px-3.5 py-2.5 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor="doc-category-select" className="block text-xs font-bold text-[var(--on-surface-variant)]">
                التصنيف
              </label>
              <select
                id="doc-category-select"
                value={category}
                onChange={(e) => setCategory(e.target.value as DocumentCategory)}
                className="klt-input w-full px-3.5 py-2.5 text-sm"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="doc-type-input" className="block text-xs font-bold text-[var(--on-surface-variant)]">
                النوع
              </label>
              <input
                id="doc-type-input"
                type="text"
                value={typeLabel}
                onChange={(e) => setTypeLabel(e.target.value)}
                placeholder="A4"
                className="klt-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="doc-content-area" className="text-xs font-bold text-[var(--on-surface-variant)]">
                المحتوى
              </label>
              <button
                type="button"
                onClick={() => setContent(QUICK_TEMPLATES[category])}
                className="text-xs font-bold text-[#0B6B5B] underline-offset-4 hover:underline"
              >
                إدراج قالب {category}
              </button>
            </div>
            <textarea
              id="doc-content-area"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={11}
              placeholder="اكتب محتوى الامتحان أو السجل أو الملزمة..."
              className="klt-input w-full resize-y px-3.5 py-3 text-sm leading-7"
            />
          </div>

          <div className="space-y-2.5 rounded-[22px] bg-[var(--surface-low)] p-3.5">
            <p className="text-xs font-bold text-[var(--on-surface-variant)]">
              إعدادات الملف (المشاركة والطباعة)
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <button
                type="button"
                onClick={handleShare}
                className="klt-btn-secondary klt-press inline-flex min-h-[42px] items-center justify-center gap-1.5 px-3 text-xs font-extrabold whitespace-nowrap text-[#0B6B5B]"
              >
                <Share2 className="h-4 w-4" strokeWidth={1.9} />
                <span>مشاركة</span>
              </button>
              <button
                type="button"
                onClick={() => onPrintDoc(buildCurrentDoc())}
                className="klt-btn-secondary klt-press inline-flex min-h-[42px] items-center justify-center gap-1.5 px-3 text-xs font-extrabold whitespace-nowrap"
              >
                <Printer className="h-4 w-4 text-[#0B6B5B]" strokeWidth={1.9} />
                <span>طباعة / PDF</span>
              </button>
              <button
                type="button"
                onClick={() => onPreviewA4(buildCurrentDoc())}
                className="klt-btn-secondary klt-press inline-flex min-h-[42px] items-center justify-center gap-1.5 px-3 text-xs font-extrabold whitespace-nowrap"
              >
                <Eye className="h-4 w-4 text-[#0B6B5B]" strokeWidth={1.9} />
                <span>معاينة A4</span>
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 pb-safe">
          <div className="flex items-center gap-2">
            {initialDoc && !confirmDelete && (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="klt-press inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[#FBE7E7] px-4 text-xs font-extrabold text-[#D64545]"
              >
                <Trash2 className="h-4 w-4" strokeWidth={1.9} />
                <span>حذف</span>
              </button>
            )}
            {initialDoc && confirmDelete && (
              <button
                type="button"
                onClick={() => onDelete(initialDoc.id)}
                className="klt-press inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[#D64545] px-4 text-xs font-extrabold text-white"
              >
                تأكيد الحذف
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="klt-btn-secondary klt-press inline-flex min-h-[44px] items-center px-5 text-xs font-extrabold whitespace-nowrap"
            >
              إلغاء
            </button>
            <button
              type="submit"
              className="klt-btn-primary klt-press inline-flex min-h-[44px] items-center px-6 text-xs font-extrabold whitespace-nowrap"
            >
              حفظ الملف
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
