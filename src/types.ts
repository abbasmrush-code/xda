export type DocumentCategory = 'أسئلة امتحانات' | 'سجلات الطلاب' | 'ملازم ومذكرات';

export type SyncStatus = 'synced' | 'pending';

export type NavTab = 'home' | 'files' | 'research' | 'exams' | 'settings';

export type ThemeMode = 'light' | 'dark';

export interface GoogleAccountProfile {
  uid: string;
  name: string;
  email: string;
  picture?: string;
}

export type ExamQuestionType =
  | 'fill_blank'
  | 'define'
  | 'two_branches'
  | 'true_false'
  | 'mcq';

export interface ExamQuestion {
  id: string;
  type: ExamQuestionType;
  prompt: string;
  marks: number;
  items?: string[];
  defineLayout?: 'inline' | 'list';
  branchA?: string;
  branchB?: string;
}

export interface ExamTableRow {
  id: string;
  question: string;
  answer: string;
}

export interface ExamPaperData {
  layout?: 'standard' | 'science_table';
  ministryName?: string;
  schoolName: string;
  examTitle: string;
  academicYear: string;
  round: 'الأول' | 'الثاني';
  subject: string;
  grade: string;
  examDate?: string;
  duration: string;
  note: string;
  questions: ExamQuestion[];
  tableHeaders?: {
    index: string;
    question: string;
    answer: string;
  };
  tableRows?: ExamTableRow[];
  teacherName: string;
  closingText: string;
}

export interface StudyDocument {
  id: string;
  title: string;
  category: DocumentCategory;
  typeLabel: string;
  content: string;
  examTemplate?: ExamPaperData;
  updatedAt: number;
  syncStatus: SyncStatus;
}

export interface ResearchSection {
  id: string;
  title: string;
  content: string;
}

export interface ResearchCoverInfo {
  logoDataUrl?: string;
  republic: string;
  ministry: string;
  universityCollege: string;
  department: string;
  submissionStatement: string;
  hijriYear: string;
  gregorianYear: string;
}

export interface ResearchPreliminaryInfo {
  quranBasmala: string;
  quranVerse: string;
  quranSurah: string;
  dedication: string;
  acknowledgement: string;
}

export interface ResearchIntroInfo {
  introduction: string;
  problem: string;
  importance: string;
  methodology: string;
  objectives: string[];
  structure: string;
}

export interface ResearchBranch {
  id: string;
  title: string;
  content: string;
}

export interface ResearchMatlab {
  id: string;
  title: string;
  content: string;
  branches: ResearchBranch[];
}

export interface ResearchMabhath {
  id: string;
  title: string;
  content: string;
  matalib: ResearchMatlab[];
}

export interface ResearchConclusionInfo {
  results: string[];
  recommendations: string[];
}

export interface ResearchSourceCategory {
  id: string;
  title: string;
  items: string[];
}

export interface ResearchNumberedPage {
  id: string;
  title: string;
  content: string;
}

export interface ResearchTocItem {
  id: string;
  title: string;
  pageLabel: string;
  level: 0 | 1 | 2;
}

export interface IraqiResearchStructure {
  cover: ResearchCoverInfo;
  preliminary: ResearchPreliminaryInfo;
  customTocEntries?: ResearchTocItem[];
  numberedPages?: ResearchNumberedPage[];
  intro: ResearchIntroInfo;
  body: ResearchMabhath[];
  conclusion: ResearchConclusionInfo;
  sources: ResearchSourceCategory[];
}

export interface ResearchPaper {
  id: string;
  university: string;
  college: string;
  title: string;
  author: string;
  supervisor: string;
  year: string;
  includeCover: boolean;
  includeToc: boolean;
  includeBorder: boolean;
  sections: ResearchSection[];
  academic?: IraqiResearchStructure;
  updatedAt: number;
  syncStatus: SyncStatus;
}

export interface AppSettings {
  theme: ThemeMode;
  lastSyncedAt: number | null;
  seeded: boolean;
  autoSyncEnabled?: boolean;
}

export interface BackupPayload {
  app: 'kalimat';
  version: 1;
  exportedAt: number;
  documents: StudyDocument[];
  researches: ResearchPaper[];
}

export interface A4PageItem {
  type: 'heading' | 'subheading' | 'minorheading' | 'paragraph' | 'list';
  text: string;
  items?: string[];
  sectionId?: string;
}

export interface A4CoverPage {
  kind: 'cover';
  pageNumber: number;
  logoDataUrl?: string;
  republic?: string;
  ministry?: string;
  university: string;
  college: string;
  title: string;
  submissionStatement?: string;
  author: string;
  supervisor: string;
  hijriYear?: string;
  gregorianYear?: string;
  year: string;
  withBorder: boolean;
}

export interface A4PreliminaryPage {
  kind: 'preliminary';
  pageNumber: number;
  labelNumber: string;
  variant: 'quran' | 'dedication' | 'acknowledgement';
  title: string;
  basmala?: string;
  verse?: string;
  surah?: string;
  body?: string;
  withBorder: boolean;
}

export interface A4TocEntry {
  title: string;
  pageNumber: number;
  pageLabel: string;
  level: 0 | 1 | 2;
}

export interface A4TocPage {
  kind: 'toc';
  pageNumber: number;
  labelNumber?: string;
  entries: A4TocEntry[];
  withBorder: boolean;
}

export interface A4ContentPage {
  kind: 'content';
  pageNumber: number;
  displayNumber: number;
  labelNumber?: string;
  items: A4PageItem[];
  withBorder: boolean;
  docHeader?: {
    title: string;
    category: string;
    typeLabel: string;
    dateLabel: string;
  };
}

export interface A4ExamPage {
  kind: 'exam';
  pageNumber: number;
  totalPages: number;
  exam: ExamPaperData;
  questions: ExamQuestion[];
  scienceRows?: ExamTableRow[];
  startIndex: number;
  isFirstPage: boolean;
  isLastPage: boolean;
  withBorder: boolean;
}

export type A4Page =
  | A4CoverPage
  | A4PreliminaryPage
  | A4TocPage
  | A4ContentPage
  | A4ExamPage;

export type ViewerTarget =
  | { kind: 'research'; paper: ResearchPaper }
  | { kind: 'document'; doc: StudyDocument };

export type ShareTarget =
  | { kind: 'research'; paper: ResearchPaper }
  | { kind: 'document'; doc: StudyDocument }
  | { kind: 'pdf'; title: string; bytes: Uint8Array }
  | { kind: 'pages'; title: string; text: string; pages: A4Page[] };
