import type {
  AppSettings,
  BackupPayload,
  ResearchPaper,
  StudyDocument,
} from '../types';

const DB_NAME = 'kalimat_offline_db';
const DB_VERSION = 1;
const STORE_DOCS = 'documents';
const STORE_RESEARCH = 'researches';
const STORE_SETTINGS = 'settings';
const SETTINGS_KEY = 'app_settings';

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  lastSyncedAt: null,
  seeded: false,
};

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

const STARTER_DOCUMENTS: StudyDocument[] = [
  {
    id: 'doc_exam_arabic_1',
    title: 'امتحان نصف الفصل — اللغة العربية',
    category: 'أسئلة امتحانات',
    typeLabel: 'A4',
    updatedAt: Date.now() - 1000 * 60 * 60 * 4,
    syncStatus: 'pending',
    content: `بسم الله الرحمن الرحيم
المادة: اللغة العربية وآدابها        الزمن: ساعتان        الدرجة الكلية: 50 درجة

اسم الطالب: ...........................................        الشعبة: ...................

السؤال الأول: القراءة والفهم (15 درجة)
اقرأ النص التالي ثم أجب عن الأسئلة التي تليه:
"إن القراءة المنهجية تفتح للإنسان آفاقاً رحبة من الوعي، وتمنحه قدرة راسخة على التمييز بين المعرفة الموثوقة والمعلومات العابرة."
1. استخرج الفكرة الرئيسة من النص بأسلوبك.
2. هات مرادف كلمة (رحبة) وضد كلمة (الراسخة).
3. كيف تسهم القراءة المنهجية في بناء الفكر الناقد؟

السؤال الثاني: القواعد النحوية (20 درجة)
1. أعرب ما تحته خط في الجمل التالية:
   أ) يكتب الباحثون نتائج دراستهم بدقة عالية.
   ب) إن العلم نور يهتدي به الإنسان.
2. حوّل الجملة الفعلية التالية إلى جملة اسمية مع ضبط أواخر الكلمات.

السؤال الثالث: التعبير الكتابي (15 درجة)
اكتب فقرة متماسكة لا تقل عن عشرة أسطر حول أهمية تنظيم الوقت في التحصيل الدراسي.

انتهت الأسئلة — بالتوفيق والنجاح.`,
  },
  {
    id: 'doc_grades_section_a',
    title: 'سجل درجات وحضور الشعبة (أ)',
    category: 'سجلات الطلاب',
    typeLabel: 'سجل',
    updatedAt: Date.now() - 1000 * 60 * 60 * 26,
    syncStatus: 'pending',
    content: `سجل الدرجات والحضور — الفصل الدراسي الأول
المقرر: مهارات البحث العلمي        الشعبة: (أ)        عدد الطلاب: 24

1. أحمد محمد العلي        | الحضور: 12/12 | النشاط: 10/10 | الامتحان النصفي: 28/30 | المجموع: 50
2. فاطمة خالد حسن        | الحضور: 11/12 | النشاط: 9/10  | الامتحان النصفي: 29/30 | المجموع: 49
3. عمر يوسف إبراهيم      | الحضور: 12/12 | النشاط: 10/10 | الامتحان النصفي: 26/30 | المجموع: 46
4. سارة عبد الله محمود   | الحضور: 10/12 | النشاط: 8/10  | الامتحان النصفي: 27/30 | المجموع: 45
5. زينب طارق السالم      | الحضور: 12/12 | النشاط: 9/10  | الامتحان النصفي: 25/30 | المجموع: 44

ملاحظات الأستاذ:
- موعد تسليم خطة البحث النهائية: الأسبوع القادم.
- يعقد الاختبار التعويضي للطلاب المجازين يوم الأربعاء.`,
  },
  {
    id: 'doc_notes_methodology',
    title: 'ملزمة أساسيات كتابة البحث الأكاديمي',
    category: 'ملازم ومذكرات',
    typeLabel: 'ملزمة',
    updatedAt: Date.now() - 1000 * 60 * 60 * 50,
    syncStatus: 'pending',
    content: `أولاً: مكونات البحث العلمي الرصين
يتألف البحث الجامعي المنظم من عناصر أساسية تبدأ بصفحة الغلاف الرسمية، تليها صفحة الإهداء والشكر (عند الحاجة)، ثم الفهرس العام، فالمقدمة التي توضح إشكالية البحث وأهدافه ومنهجه، وبعدها الفصول والمباحث التحليلية، وصولاً إلى الخاتمة والنتائج والتوصيات وقائمة المصادر والمراجع.

ثانياً: ضوابط التوثيق العلمي
1. توثيق كل فكرة أو نص مقتبس بدقة وأمانة علمية.
2. ترتيب قائمة المراجع ترتيباً هجائياً وفق اسم المؤلف أو عنوان المصدر.
3. توحيد نمط الهوامش في كامل صفحات البحث.

ثالثاً: معايير التنسيق على ورق A4
- الهوامش المتوازنة من جميع الجهات لتسهيل التجليد والطباعة.
- وضوح تدرج العناوين بين الفصل والمبحث والمطلب.
- ترقيم الصفحات بشكل متسلسل ومنظم بدءاً من المقدمة.`,
  },
];

const STARTER_RESEARCHES: ResearchPaper[] = [
  {
    id: 'res_sample_1',
    university: 'وزارة التعليم العالي والبحث العلمي — جامعة بغداد',
    college: 'كلية التربية — قسم اللغة العربية',
    title: 'أثر التنظيم المنهجي في جودة البحث الأكاديمي لدى طلبة الدراسات الجامعية',
    author: 'أحمد عبد الرحمن السالم',
    supervisor: 'أ.د. محمد جاسم العلي',
    year: '1447 هـ - 2026 م',
    includeCover: true,
    includeToc: true,
    includeBorder: true,
    updatedAt: Date.now() - 1000 * 60 * 60 * 12,
    syncStatus: 'pending',
    sections: [
      {
        id: 'sec_intro',
        title: 'المقدمة',
        content: `يمثل البحث الأكاديمي الركيزة الأساسية في بناء المعرفة الجامعية وتنمية التفكير النقدي لدى الطلبة. ومع اتساع حجم المصادر الرقمية وتنوع أساليب جمع المادة العلمية، برزت الحاجة الملحّة إلى أدوات ومنهجيات واضحة تعين الطالب على ترتيب أفكاره وتبويب فصوله وإخراج بحثه بصورة علمية رصينة.

تتناول هذه الدراسة أثر التنظيم المنهجي وتنسيق الوثائق الأكاديمية في رفع جودة الكتابة الجامعية، وتيسير عملية المراجعة والتقييم العلمي من قبل المشرفين الأكاديميين ولجان المناقشة.

وتكمن أهمية البحث في تقديم إطار عملي مبسط يمكن للطالب الجامعي تطبيقه منذ لحظة صياغة العنوان وحتى طباعة النسخة النهائية على ورق A4 وفق المعايير المعتمدة.`,
      },
      {
        id: 'sec_ch1',
        title: 'الفصل الأول: الإطار النظري ومشكلة البحث',
        content: `تواجه شريحة واسعة من طلبة الجامعات صعوبات متكررة عند إعداد أبحاث التخرج والمشاريع الفصلية، لا تتعلق بالمحتوى العلمي فحسب، بل تشمل ضعف تقسيم الفصول والمباحث، وغياب الفهرس الدقيق، وعدم اتساق التنسيق الطباعي بين الصفحات.

أهداف البحث:
1. تحديد أبرز التحديات التي تواجه الطلبة في هيكلة البحوث الجامعية.
2. بيان دور التقسيم المنطقي للعناوين في تحسين وضوح الحجة العلمية.
3. قياس أثر استخدام نماذج A4 الموحدة في تقليل الوقت المستغرق لإخراج البحث.

منهج البحث:
اعتمدت الدراسة المنهج الوصفي التحليلي من خلال استعراض الأدبيات التربوية المختصة بكتابة البحث العلمي، وتحليل نماذج فعلية من أبحاث جامعية أُعدّت وفق معايير هيكلة وتوثيق واضحة.`,
      },
      {
        id: 'sec_ch2',
        title: 'الفصل الثاني: مراحل بناء البحث وتنسيقه',
        content: `يمر البحث الجامعي الناجح بأربع مراحل متكاملة تبدأ بالتخطيط وجمع المصادر، ثم الصياغة والتحليل، فالمراجعة اللغوية والعلمية، وتنتهي بالإخراج النهائي والطباعة.

في مرحلة الإخراج النهائي ينبغي التحقق من اكتمال بيانات صفحة الغلاف، وتطابق عناوين الفصول والمباحث مع أرقام الصفحات في قائمة المحتويات، وسلامة الانتقال بين الفقرات دون تقطيع يخلّ بسياق القراءة.

كما يسهم التباين المتوازن بين حجم العناوين الرئيسة ونص المتن في إبراز البنية المعرفية للبحث، ومساعدة القارئ على تتبع النتائج والتوصيات بيسر ودقة.`,
      },
      {
        id: 'sec_conclusion',
        title: 'الخاتمة والنتائج',
        content: `أظهرت الدراسة أن وضوح الهيكل البحثي ودقة التنسيق يرفعان بشكل ملموس من قابلية قراءة البحث وجودة تقييمه الأكاديمي.

أهم التوصيات:
1. تدريب الطلبة مبكراً على أدوات تقسيم البحوث وتوثيق المراجع.
2. اعتماد قوالب طباعة قياسية بحجم A4 تتضمن غلافاً واضحاً وفهرساً محدثاً.
3. الحفاظ على نسخ احتياطية منظمة لمسودات البحث خلال جميع مراحل الإعداد.`,
      },
      {
        id: 'sec_refs',
        title: 'المصادر والمراجع',
        content: `1. إبراهيم، طارق. أصول كتابة البحث العلمي ومناهجه. دار الفكر الجامعي، 2022.
2. العلي، محمد جاسم. الدليل العملي لتنسيق الرسائل والأطاريح. مطبعة المعرفة، 2024.
3. محمود، سليم. مهارات التوثيق الأكاديمي والتحرير العربي. الدار العلمية، 2021.`,
      },
    ],
  },
];

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_DOCS)) {
        db.createObjectStore(STORE_DOCS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_RESEARCH)) {
        db.createObjectStore(STORE_RESEARCH, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function loadInitialData(): Promise<{
  documents: StudyDocument[];
  researches: ResearchPaper[];
  settings: AppSettings;
}> {
  const db = await openDB();
  const tx = db.transaction([STORE_DOCS, STORE_RESEARCH, STORE_SETTINGS], 'readwrite');
  const docStore = tx.objectStore(STORE_DOCS);
  const resStore = tx.objectStore(STORE_RESEARCH);
  const setStore = tx.objectStore(STORE_SETTINGS);

  const savedSettings = await reqToPromise<AppSettings | undefined>(setStore.get(SETTINGS_KEY));
  let settings: AppSettings = { ...DEFAULT_SETTINGS, ...(savedSettings ?? {}) };

  let documents = await reqToPromise<StudyDocument[]>(docStore.getAll());
  let researches = await reqToPromise<ResearchPaper[]>(resStore.getAll());

  if (!settings.seeded && documents.length === 0 && researches.length === 0) {
    for (const d of STARTER_DOCUMENTS) docStore.put(d);
    for (const r of STARTER_RESEARCHES) resStore.put(r);
    documents = [...STARTER_DOCUMENTS];
    researches = [...STARTER_RESEARCHES];
    settings = { ...settings, seeded: true };
    setStore.put(settings, SETTINGS_KEY);
  } else if (!settings.seeded) {
    settings = { ...settings, seeded: true };
    setStore.put(settings, SETTINGS_KEY);
  }

  await txDone(tx);

  documents.sort((a, b) => b.updatedAt - a.updatedAt);
  researches.sort((a, b) => b.updatedAt - a.updatedAt);

  return { documents, researches, settings };
}

export async function saveDocument(doc: StudyDocument): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_DOCS, 'readwrite');
  tx.objectStore(STORE_DOCS).put(doc);
  await txDone(tx);
}

export async function deleteDocument(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_DOCS, 'readwrite');
  tx.objectStore(STORE_DOCS).delete(id);
  await txDone(tx);
}

export async function saveResearch(paper: ResearchPaper): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_RESEARCH, 'readwrite');
  tx.objectStore(STORE_RESEARCH).put(paper);
  await txDone(tx);
}

export async function deleteResearch(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_RESEARCH, 'readwrite');
  tx.objectStore(STORE_RESEARCH).delete(id);
  await txDone(tx);
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_SETTINGS, 'readwrite');
  tx.objectStore(STORE_SETTINGS).put(settings, SETTINGS_KEY);
  await txDone(tx);
}

export async function markAllSynced(
  documents: StudyDocument[],
  researches: ResearchPaper[],
  syncedAt: number
): Promise<{ documents: StudyDocument[]; researches: ResearchPaper[] }> {
  const nextDocs = documents.map((d) => ({ ...d, syncStatus: 'synced' as const }));
  const nextRes = researches.map((r) => ({ ...r, syncStatus: 'synced' as const }));
  const db = await openDB();
  const tx = db.transaction([STORE_DOCS, STORE_RESEARCH, STORE_SETTINGS], 'readwrite');
  const dStore = tx.objectStore(STORE_DOCS);
  const rStore = tx.objectStore(STORE_RESEARCH);
  const sStore = tx.objectStore(STORE_SETTINGS);

  for (const d of nextDocs) dStore.put(d);
  for (const r of nextRes) rStore.put(r);
  const curSettings = (await reqToPromise<AppSettings | undefined>(sStore.get(SETTINGS_KEY))) ?? DEFAULT_SETTINGS;
  sStore.put({ ...curSettings, lastSyncedAt: syncedAt }, SETTINGS_KEY);
  await txDone(tx);
  return { documents: nextDocs, researches: nextRes };
}

export async function replaceAllFromBackup(payload: BackupPayload): Promise<{
  documents: StudyDocument[];
  researches: ResearchPaper[];
}> {
  const docs = Array.isArray(payload.documents) ? payload.documents : [];
  const res = Array.isArray(payload.researches) ? payload.researches : [];
  const db = await openDB();
  const tx = db.transaction([STORE_DOCS, STORE_RESEARCH], 'readwrite');
  const dStore = tx.objectStore(STORE_DOCS);
  const rStore = tx.objectStore(STORE_RESEARCH);
  dStore.clear();
  rStore.clear();
  for (const d of docs) dStore.put(d);
  for (const r of res) rStore.put(r);
  await txDone(tx);
  docs.sort((a, b) => b.updatedAt - a.updatedAt);
  res.sort((a, b) => b.updatedAt - a.updatedAt);
  return { documents: docs, researches: res };
}

export function buildBackupPayload(
  documents: StudyDocument[],
  researches: ResearchPaper[]
): BackupPayload {
  return {
    app: 'kalimat',
    version: 1,
    exportedAt: Date.now(),
    documents,
    researches,
  };
}
