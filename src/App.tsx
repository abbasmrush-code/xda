import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  BookOpen,
  ChevronDown,
  ClipboardList,
  CreditCard,
  Eye,
  FilePenLine,
  FileText,
  FileType2,
  FolderOpen,
  GraduationCap,
  Home,
  Menu,
  Moon,
  MoreVertical,
  Palette,
  Pencil,
  PenLine,
  Plus,
  Printer,
  RefreshCw,
  RotateCw,
  Save,
  ScanLine,
  Search,
  Settings,
  Share2,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  A4Page,
  AppSettings,
  BackupPayload,
  DocumentCategory,
  GoogleAccountProfile,
  NavTab,
  ResearchPaper,
  ShareTarget,
  StudyDocument,
  ThemeMode,
  ViewerTarget,
} from './types';
import {
  buildBackupPayload,
  createId,
  DEFAULT_SETTINGS,
  deleteDocument,
  deleteResearch,
  loadInitialData,
  markAllSynced,
  replaceAllFromBackup,
  saveDocument,
  saveResearch,
  saveSettings,
} from './lib/db';
import { importResearchFile } from './lib/docxParser';
import { estimateResearchPageCount, paginateDocument, paginateResearch } from './lib/a4Pagination';
import {
  createNewIraqiResearch,
  ensureIraqiResearch,
  syncLegacyFieldsFromAcademic,
} from './lib/researchStructure';
import {
  fetchCloudSnapshot,
  formatFirebaseErrorAr,
  getCloudSummary,
  isCapacitorNative,
  resolveFirebaseRedirectResult,
  signInWithFirebaseGoogle,
  signOutFirebase,
  subscribeToFirebaseAuth,
  syncAllToFirestore,
} from './lib/firebase';
import {
  createExamDocumentFromTemplate,
  EXAM_TEMPLATES,
  type ExamTemplateId,
} from './lib/examTemplate';
import {
  deleteHandoutBinary,
  detectHandoutExt,
  getHandoutBinary,
  saveHandoutBinary,
} from './lib/handoutFiles';
import { schedulePrintAfterPaint, triggerDownload } from './lib/shareFile';
import { currentVersion } from './lib/appConfig';
import {
  applyAppUpdateAndReload,
  checkForAppUpdate,
  clearUpdateQueryParam,
  triggerApkDownload,
  type AppUpdateCheckResult,
} from './lib/appUpdater';
import { UpdateModal } from './components/UpdateModal';
import { A4SheetRenderer } from './components/A4SheetRenderer';
import { A4Viewer } from './components/A4Viewer';
import { AttendanceRegister } from './components/AttendanceRegister';
import { DocumentModal } from './components/DocumentModal';
import { DocumentsOrganizer } from './components/DocumentsOrganizer';
import { ExamTemplateEditor } from './components/ExamTemplateEditor';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { PdfDesignerModal } from './components/PdfDesignerModal';
import { PdfEditorModal } from './components/PdfEditorModal';
import { PdfViewerModal } from './components/PdfViewerModal';
import {
  isPermissionGranted,
  loadPermissionsState,
  savePermissionsState,
  type AppPermissionKey,
  type AppPermissionsState,
  type PermissionDecision,
} from './lib/permissions';
import { PermissionsModal } from './components/PermissionsModal';
import { ResearchEditor } from './components/ResearchEditor';
import { ScannerModal } from './components/ScannerModal';
import { SettingsView } from './components/SettingsView';
import { ShareFileModal } from './components/ShareFileModal';

const CATEGORY_TABS: Array<'الكل' | DocumentCategory> = [
  'الكل',
  'أسئلة امتحانات',
  'سجلات الطلاب',
  'ملازم ومذكرات',
];

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'الرئيسية', icon: Home },
  { id: 'files', label: 'الملفات', icon: FolderOpen },
  { id: 'exams', label: 'الامتحانات', icon: PenLine },
  { id: 'research', label: 'البحوث', icon: GraduationCap },
  { id: 'settings', label: 'الإعدادات', icon: Settings },
];

const HEADER_MOBILE_NAV_ITEMS = NAV_ITEMS.filter(
  (item) => item.id === 'home' || item.id === 'files',
);

function formatDateAr(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString('ar-EG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export default function App() {
  const [ready, setReady] = useState(false);
  const [documents, setDocuments] = useState<StudyDocument[]>([]);
  const [researches, setResearches] = useState<ResearchPaper[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [categoryFilter, setCategoryFilter] = useState<'الكل' | DocumentCategory>('الكل');
  const [searchQuery, setSearchQuery] = useState('');
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);
  const [isApplyingUpdate, setIsApplyingUpdate] = useState(false);
  const [updateCheckResult, setUpdateCheckResult] = useState<AppUpdateCheckResult | null>(null);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [sideMenuOpen, setSideMenuOpen] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [googleUser, setGoogleUser] = useState<GoogleAccountProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  // Research editor state
  const [editingResearch, setEditingResearch] = useState<ResearchPaper | null>(null);

  // Ready-made Iraqi exam paper template editor state
  const [editingExamDoc, setEditingExamDoc] = useState<StudyDocument | null>(null);
  const [editingExamStartInEdit, setEditingExamStartInEdit] = useState<boolean>(false);

  // Document modal state
  const [docModalOpen, setDocModalOpen] = useState(false);
  const [editingDoc, setEditingDoc] = useState<StudyDocument | null>(null);
  const [docDefaultCategory, setDocDefaultCategory] =
    useState<DocumentCategory>('أسئلة امتحانات');

  // A4 viewer, share modal & print state
  const [viewerTarget, setViewerTarget] = useState<ViewerTarget | null>(null);
  const [shareTarget, setShareTarget] = useState<ShareTarget | null>(null);
  const [printPages, setPrintPages] = useState<A4Page[]>([]);

  // Home collapsible sections state (all closed by default until clicked)
  const [expandedSections, setExpandedSections] = useState<
    Record<'research' | 'exams' | 'pdf' | 'grades' | 'notes' | 'idDocs', boolean>
  >({
    research: false,
    exams: false,
    pdf: false,
    grades: false,
    notes: false,
    idDocs: false,
  });

  // Active PDF tool modal, scanner modal & OS-launched PDF file
  const [pdfToolOpen, setPdfToolOpen] = useState<'view' | 'design' | 'edit' | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [pendingPdfFile, setPendingPdfFile] = useState<File | null>(null);

  // Persistent one-time app permissions (Accounts, Camera, Contacts, NFC)
  const [permissionsState, setPermissionsState] = useState<AppPermissionsState>(() =>
    loadPermissionsState()
  );
  const [permissionsModalOpen, setPermissionsModalOpen] = useState(false);

  const accountsGranted = isPermissionGranted(permissionsState, 'accounts');
  const cameraGranted = isPermissionGranted(permissionsState, 'camera');
  const contactsGranted = isPermissionGranted(permissionsState, 'contacts');
  const nfcGranted = isPermissionGranted(permissionsState, 'nfc');

  const handleSavePermissions = (decisions: Record<AppPermissionKey, PermissionDecision>) => {
    const next = savePermissionsState({
      hasPrompted: true,
      decisions,
      updatedAt: Date.now(),
    });
    setPermissionsState(next);
    setPermissionsModalOpen(false);
    showToast('تم حفظ أذونات التطبيق بنجاح.');
  };

  const handleUpdateSinglePermission = (key: AppPermissionKey, decision: PermissionDecision) => {
    setPermissionsState((prev) => {
      const next = savePermissionsState({
        ...prev,
        hasPrompted: true,
        decisions: { ...prev.decisions, [key]: decision },
      });
      return next;
    });
    showToast(decision === 'granted' ? 'تم تفعيل الإذن.' : 'تم إيقاف الإذن وتعطيل الميزة المرتبطة به.');
  };

  const toggleHomeSection = (
    key: 'research' | 'exams' | 'pdf' | 'grades' | 'notes' | 'idDocs'
  ) => {
    setExpandedSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Sequential notes/handouts custom order & 3-dot menu state
  const [notesOrder, setNotesOrder] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem('kalimat_notes_order_v1');
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
    } catch {
      return [];
    }
  });
  const [noteMenuDocId, setNoteMenuDocId] = useState<string | null>(null);
  const [movingNoteId, setMovingNoteId] = useState<string | null>(null);
  const [handoutUploadOpen, setHandoutUploadOpen] = useState(false);
  const [handoutUploading, setHandoutUploading] = useState(false);

  const handleUploadHandoutFile = async (file: File) => {
    const ext = detectHandoutExt(file);
    if (!ext) {
      showToast('يُسمح فقط باختيار ملفات PDF أو Word (.doc / .docx).');
      return;
    }
    setHandoutUploading(true);
    try {
      const id = createId('note');
      await saveHandoutBinary(id, file, ext);
      const cleanTitle = file.name.replace(/\.(pdf|docx?|PDF|DOCX?)$/, '').trim() || 'ملزمة جديدة';
      const newDoc: StudyDocument = {
        id,
        title: cleanTitle,
        category: 'ملازم ومذكرات',
        typeLabel: ext === 'pdf' ? 'PDF' : 'Word',
        content: `ملف ملزمة (${ext.toUpperCase()}): ${file.name}`,
        updatedAt: Date.now(),
        syncStatus: 'pending',
      };
      await saveDocument(newDoc);
      setDocuments((prev) => [...prev, newDoc]);
      setHandoutUploadOpen(false);
      showToast(`تم تحميل الملزمة «${cleanTitle}» بنجاح.`);
    } catch {
      showToast('تعذّر تحميل ملف الملزمة من التخزين.');
    } finally {
      setHandoutUploading(false);
    }
  };

  const handleOpenHandoutDoc = async (doc: StudyDocument) => {
    const stored = await getHandoutBinary(doc.id);
    if (!stored) {
      openEditDocModal(doc, false);
      return;
    }
    if (stored.ext === 'pdf') {
      const file = new File([stored.bytes], stored.fileName, { type: 'application/pdf' });
      setPendingPdfFile(file);
      setPdfToolOpen('view');
      return;
    }
    // Stored Word file: download directly so user opens it in Word/Docs cleanly
    triggerDownload(new Blob([stored.bytes], { type: stored.mimeType }), stored.fileName);
    showToast(`تم فتح وتنزيل ملف Word: ${stored.fileName}`);
  };

  const handleSaveHandoutDoc = async (doc: StudyDocument) => {
    const stored = await getHandoutBinary(doc.id);
    if (!stored) {
      setShareTarget({ kind: 'document', doc });
      return;
    }
    if (stored.ext === 'pdf') {
      setShareTarget({
        kind: 'pdf',
        title: doc.title,
        bytes: new Uint8Array(stored.bytes),
      });
      return;
    }
    triggerDownload(new Blob([stored.bytes], { type: stored.mimeType }), stored.fileName);
    showToast(`تم حفظ ملف الملزمة: ${stored.fileName}`);
  };

  useEffect(() => {
    if (!noteMenuDocId) return;
    const closeMenu = () => setNoteMenuDocId(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNoteMenuDocId(null);
    };
    window.addEventListener('click', closeMenu);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('click', closeMenu);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [noteMenuDocId]);

  const moveNoteInOrder = (currentOrderedIds: string[], docId: string, delta: -1 | 1) => {
    const idx = currentOrderedIds.indexOf(docId);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= currentOrderedIds.length) return;
    const next = [...currentOrderedIds];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    setNotesOrder(next);
    try {
      window.localStorage.setItem('kalimat_notes_order_v1', JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  };

  // Toast state
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMsg(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
    }, 3200);
  }, []);

  // Load IndexedDB on mount
  useEffect(() => {
    let active = true;
    loadInitialData()
      .then((data) => {
        if (!active) return;
        setDocuments(data.documents);
        setResearches(data.researches);
        setSettings(data.settings);
        setReady(true);
      })
      .catch(() => {
        if (!active) return;
        setReady(true);
        showToast('تعذّر فتح قاعدة البيانات المحلية IndexedDB.');
      });
    return () => {
      active = false;
    };
  }, [showToast]);

  // Check version.json silently on app open (and clean ?_updated param after reload)
  useEffect(() => {
    clearUpdateQueryParam();
    let active = true;
    void checkForAppUpdate().then((result) => {
      if (!active) return;
      if (result.hasUpdate) {
        setUpdateCheckResult(result);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const updateAvailable = Boolean(updateCheckResult?.hasUpdate);

  const openUpdateConfirmModal = useCallback((result: AppUpdateCheckResult) => {
    setUpdateCheckResult(result);
    setUpdateModalOpen(true);
  }, []);

  const handleUpdateNow = useCallback(async () => {
    const apkUrl = updateCheckResult?.latest?.apkUrl;
    if (isCapacitorNative() && apkUrl) {
      triggerApkDownload(apkUrl);
      setUpdateModalOpen(false);
      showToast('جاري فتح رابط تنزيل الإصدار الجديد...');
      return;
    }

    setIsApplyingUpdate(true);
    showToast('جاري تحديث التطبيق...');
    await applyAppUpdateAndReload();
  }, [showToast, updateCheckResult]);

  const handleCheckAppUpdate = useCallback(async () => {
    if (isCheckingUpdate || isApplyingUpdate) return;
    if (updateAvailable && updateCheckResult) {
      openUpdateConfirmModal(updateCheckResult);
      return;
    }

    setIsCheckingUpdate(true);
    const minSpin = new Promise((resolve) => window.setTimeout(resolve, 600));
    try {
      const [result] = await Promise.all([checkForAppUpdate(), minSpin]);
      setUpdateCheckResult(result.hasUpdate ? result : null);
      if (result.hasUpdate) {
        openUpdateConfirmModal(result);
      } else if (result.error) {
        showToast('تعذّر التحقق من التحديثات حالياً. تأكد من الاتصال بالإنترنت.');
      } else {
        showToast(`أنت تستخدم أحدث إصدار من التطبيق (${currentVersion})`);
      }
    } finally {
      setIsCheckingUpdate(false);
    }
  }, [
    isApplyingUpdate,
    isCheckingUpdate,
    openUpdateConfirmModal,
    showToast,
    updateAvailable,
    updateCheckResult,
  ]);

  // Sync theme attribute on <html>
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

  // Track online/offline status
  useEffect(() => {
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  // Subscribe to Firebase Auth state (Auth Readiness Gate) & finish any Capacitor/Web redirect sign-in
  useEffect(() => {
    const unsubscribe = subscribeToFirebaseAuth((_user, profile) => {
      setGoogleUser(profile);
      setAuthReady(true);
      if (profile) setAuthError(null);
    });
    void resolveFirebaseRedirectResult()
      .then((profile) => {
        if (profile) {
          setGoogleUser(profile);
          setAuthError(null);
          showToast(`مرحباً ${profile.name} — تم ربط حساب Google بـ Firebase.`);
        }
      })
      .catch((err) => {
        const msg = formatFirebaseErrorAr(err);
        setAuthError(msg);
        showToast(msg);
      });
    return unsubscribe;
  }, [showToast]);

  // Listen for OS-level file "Open with كلمات" via PWA Launch Queue API
  useEffect(() => {
    const w = window as Window & {
      launchQueue?: {
        setConsumer: (
          consumer: (params: {
            files?: Array<{ getFile: () => Promise<File> }>;
          }) => void | Promise<void>
        ) => void;
      };
    };
    if (!w.launchQueue) return;
    w.launchQueue.setConsumer(async (params) => {
      const handle = params.files?.[0];
      if (!handle) return;
      try {
        const file = await handle.getFile();
        if (!file) return;
        const lower = file.name.toLowerCase();
        if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
          setPendingPdfFile(file);
          setPdfToolOpen('view');
        } else {
          const parsed = ensureIraqiResearch(await importResearchFile(file));
          await saveResearch(parsed);
          setResearches((prev) => [parsed, ...prev]);
          setActiveTab('research');
          setEditingResearch(parsed);
          showToast(`تم فتح الملف "${file.name}" بنجاح داخل كلمات.`);
        }
      } catch {
        showToast('تعذّر فتح الملف من النظام.');
      }
    });
  }, [showToast]);

  // Receive incoming Web Share Target (shared text / title / url) from other apps
  useEffect(() => {
    if (!ready) return;
    const params = new URLSearchParams(window.location.search);
    const sharedTitle = params.get('shared_title')?.trim() ?? '';
    const sharedText = params.get('shared_text')?.trim() ?? '';
    const sharedUrl = params.get('shared_url')?.trim() ?? '';
    if (!sharedTitle && !sharedText && !sharedUrl) return;

    const combined = [sharedText, sharedUrl].filter(Boolean).join('\n');
    const doc: StudyDocument = {
      id: createId('doc'),
      title: sharedTitle || (sharedText ? sharedText.slice(0, 48) : 'محتوى مشارك'),
      category: 'ملازم ومذكرات',
      typeLabel: 'مشارك',
      content: combined || sharedTitle,
      updatedAt: Date.now(),
      syncStatus: 'pending',
    };
    void saveDocument(doc).then(() => {
      setDocuments((prev) => [doc, ...prev]);
      showToast('تم استلام المحتوى المشارك وحفظه في مكتبتك.');
    });
    window.history.replaceState({}, document.title, window.location.pathname);
  }, [ready, showToast]);

  const pendingCount = useMemo(() => {
    const d = documents.filter((x) => x.syncStatus === 'pending').length;
    const r = researches.filter((x) => x.syncStatus === 'pending').length;
    return d + r;
  }, [documents, researches]);

  const statusText = useMemo(() => {
    if (!ready) return 'جاري التحميل...';
    if (!isOnline) return 'دون إنترنت';
    if (!authReady) return 'جاري التحقق من الحساب...';
    if (!googleUser) return 'محفوظ محلياً (غير مسجل)';
    if (pendingCount > 0) return `بانتظار المزامنة (${pendingCount})`;
    return 'متزامن مع Firebase';
  }, [ready, isOnline, authReady, googleUser, pendingCount]);

  const filteredDocuments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return documents.filter((doc) => {
      if (activeTab === 'exams' && doc.category !== 'أسئلة امتحانات') return false;
      if (activeTab !== 'exams' && categoryFilter !== 'الكل' && doc.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        doc.title.toLowerCase().includes(q) ||
        doc.category.toLowerCase().includes(q) ||
        doc.content.toLowerCase().includes(q)
      );
    });
  }, [documents, activeTab, categoryFilter, searchQuery]);

  const filteredResearches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return researches;
    return researches.filter((res) => {
      return (
        res.title.toLowerCase().includes(q) ||
        res.author.toLowerCase().includes(q) ||
        res.university.toLowerCase().includes(q) ||
        res.sections.some(
          (s) => s.title.toLowerCase().includes(q) || s.content.toLowerCase().includes(q)
        )
      );
    });
  }, [researches, searchQuery]);

  const handleSetTheme = async (theme: ThemeMode) => {
    const next = { ...settings, theme };
    setSettings(next);
    await saveSettings(next).catch(() => {});
  };

  const handleToggleTheme = () => {
    handleSetTheme(settings.theme === 'dark' ? 'light' : 'dark');
  };

  const handleShareApp = async () => {
    const shareUrl = typeof window !== 'undefined' ? window.location.origin : '';
    const shareData = {
      title: 'كلمات',
      text: 'تطبيق كلمات لتنظيم الامتحانات وسجلات الطلاب والملازم والبحوث الجامعية وأدوات PDF وسكنر المستندات.',
      url: shareUrl,
    };
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share(shareData);
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl || window.location.href);
      showToast('تم نسخ رابط التطبيق — جاهز للمشاركة.');
    } catch {
      showToast('تعذّر نسخ رابط التطبيق.');
    }
  };

  const handleGoogleSignIn = async (): Promise<GoogleAccountProfile | null> => {
    setAuthError(null);
    if (!isPermissionGranted(permissionsState, 'accounts')) {
      const msg = 'تم رفض إذن الوصول إلى الحسابات — فعّله من الأذونات لاستخدام تسجيل الدخول بحساب Google.';
      setAuthError(msg);
      showToast(msg);
      setPermissionsModalOpen(true);
      return null;
    }
    if (!isOnline) {
      const msg = 'أنت غير متصل بالإنترنت — لا يمكن تسجيل الدخول حالياً.';
      setAuthError(msg);
      showToast(msg);
      return null;
    }
    setIsSigningIn(true);
    try {
      const profile = await signInWithFirebaseGoogle();
      if (!profile) {
        // Redirect flow initiated (e.g. Android/Capacitor WebView)
        showToast('جاري تحويلك لإتمام تسجيل الدخول بحساب Google...');
        return null;
      }
      setGoogleUser(profile);
      setAuthError(null);
      showToast(`مرحباً ${profile.name} — تم ربط حساب Google بـ Firebase.`);
      return profile;
    } catch (err) {
      const msg = formatFirebaseErrorAr(err);
      setAuthError(msg);
      showToast(msg);
      return null;
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleGoogleSignOut = async () => {
    setAuthError(null);
    try {
      await signOutFirebase();
      setGoogleUser(null);
      showToast('تم تسجيل الخروج من حساب Google.');
    } catch (err) {
      const msg = formatFirebaseErrorAr(err);
      setAuthError(msg);
      showToast(msg);
    }
  };

  const executeCloudUpload = async (profile: GoogleAccountProfile) => {
    setIsSyncing(true);
    try {
      const { syncedAt } = await syncAllToFirestore(profile, documents, researches);
      const synced = await markAllSynced(documents, researches, syncedAt);
      setDocuments(synced.documents);
      setResearches(synced.researches);
      setSettings((prev) => ({ ...prev, lastSyncedAt: syncedAt }));
      showToast('تمت المزامنة وحفظ جميع ملفاتك وبحوثك على Firebase بنجاح.');
    } catch (err) {
      showToast(formatFirebaseErrorAr(err));
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSyncCloud = async () => {
    if (!isPermissionGranted(permissionsState, 'accounts')) {
      showToast('تم رفض إذن الوصول إلى الحسابات — فعّله من الأذونات للمزامنة السحابية.');
      setPermissionsModalOpen(true);
      return;
    }
    if (!isOnline) {
      showToast('أنت غير متصل بالإنترنت — بياناتك محفوظة محلياً.');
      return;
    }
    let activeUser = googleUser;
    if (!activeUser) {
      activeUser = await handleGoogleSignIn();
      if (!activeUser) return;
    }
    setIsSyncing(true);
    try {
      const summary = await getCloudSummary(activeUser.uid);
      setIsSyncing(false);
      if (summary.exists) {
        const modLabel = summary.lastSyncedAt
          ? new Date(summary.lastSyncedAt).toLocaleString('ar-EG', {
              dateStyle: 'medium',
              timeStyle: 'short',
            })
          : 'غير معروف';
        setConfirmAction({
          title: 'تحديث النسخة السحابية على Firebase',
          message: `توجد بيانات سابقة على حسابك في Firebase (${summary.documentsCount} ملفات و${summary.researchesCount} بحوث، آخر مزامنة: ${modLabel}). هل تريد تحديثها ببياناتك الحالية (${documents.length} ملفات و${researches.length} بحوث)؟`,
          confirmLabel: 'تأكيد المزامنة والرفع',
          onConfirm: () => executeCloudUpload(activeUser!),
        });
      } else {
        await executeCloudUpload(activeUser);
      }
    } catch (err) {
      setIsSyncing(false);
      showToast(formatFirebaseErrorAr(err));
    }
  };

  const handleRestoreFromCloud = async () => {
    if (!isPermissionGranted(permissionsState, 'accounts')) {
      showToast('تم رفض إذن الوصول إلى الحسابات — فعّله من الأذونات للاستعادة السحابية.');
      setPermissionsModalOpen(true);
      return;
    }
    if (!isOnline) {
      showToast('أنت غير متصل بالإنترنت.');
      return;
    }
    let activeUser = googleUser;
    if (!activeUser) {
      activeUser = await handleGoogleSignIn();
      if (!activeUser) return;
    }
    setIsSyncing(true);
    try {
      const summary = await getCloudSummary(activeUser.uid);
      setIsSyncing(false);
      if (!summary.exists || (summary.documentsCount === 0 && summary.researchesCount === 0)) {
        showToast('لا توجد ملفات أو بحوث محفوظة على Firebase بعد.');
        return;
      }
      const modLabel = summary.lastSyncedAt
        ? new Date(summary.lastSyncedAt).toLocaleString('ar-EG', {
            dateStyle: 'medium',
            timeStyle: 'short',
          })
        : 'غير معروف';
      setConfirmAction({
        title: 'استعادة البيانات من Firebase',
        message: `سيتم استبدال ملفاتك المحلية الحالية بالنسخة السحابية (${summary.documentsCount} ملفات و${summary.researchesCount} بحوث، آخر مزامنة: ${modLabel}). هل تريد المتابعة؟`,
        confirmLabel: 'تأكيد الاستعادة',
        onConfirm: async () => {
          setIsSyncing(true);
          try {
            const payload = await fetchCloudSnapshot(activeUser!.uid);
            const restored = await replaceAllFromBackup(payload);
            const syncedAt = summary.lastSyncedAt ?? Date.now();
            setDocuments(restored.documents);
            setResearches(restored.researches);
            setEditingResearch(null);
            const nextSettings = { ...settings, lastSyncedAt: syncedAt };
            setSettings(nextSettings);
            await saveSettings(nextSettings).catch(() => {});
            showToast('تمت استعادة ملفاتك وبحوثك من Firebase بنجاح.');
          } catch (err) {
            showToast(formatFirebaseErrorAr(err));
          } finally {
            setIsSyncing(false);
          }
        },
      });
    } catch (err) {
      setIsSyncing(false);
      showToast(formatFirebaseErrorAr(err));
    }
  };

  // Document CRUD
  const openNewDocModal = (category: DocumentCategory) => {
    setEditingDoc(null);
    setDocDefaultCategory(category);
    setDocModalOpen(true);
  };

  const handleOpenNewExamTemplate = (
    templateId: ExamTemplateId = 'arabic',
    startEditing = false
  ) => {
    setActiveTab('exams');
    setEditingResearch(null);
    setEditingExamStartInEdit(startEditing);
    setEditingExamDoc(createExamDocumentFromTemplate(templateId));
  };

  const openEditDocModal = (doc: StudyDocument, startEditing = false) => {
    if (doc.examTemplate) {
      setEditingResearch(null);
      setEditingExamStartInEdit(startEditing);
      setEditingExamDoc(doc);
      return;
    }
    setEditingDoc(doc);
    setDocDefaultCategory(doc.category);
    setDocModalOpen(true);
  };

  const handleSaveDoc = async (doc: StudyDocument) => {
    await saveDocument(doc);
    setDocuments((prev) => {
      const exists = prev.some((d) => d.id === doc.id);
      const next = exists ? prev.map((d) => (d.id === doc.id ? doc : d)) : [doc, ...prev];
      return [...next].sort((a, b) => b.updatedAt - a.updatedAt);
    });
    setDocModalOpen(false);
    showToast('تم حفظ الملف محلياً.');
  };

  const handleSaveExamDoc = async (doc: StudyDocument) => {
    await saveDocument(doc);
    setDocuments((prev) => {
      const exists = prev.some((d) => d.id === doc.id);
      const next = exists ? prev.map((d) => (d.id === doc.id ? doc : d)) : [doc, ...prev];
      return [...next].sort((a, b) => b.updatedAt - a.updatedAt);
    });
    setEditingExamDoc(doc);
    showToast('تم حفظ قالب الأسئلة محلياً بنجاح.');
  };

  const handleDeleteDoc = async (id: string) => {
    await deleteDocument(id);
    await deleteHandoutBinary(id);
    setDocuments((prev) => prev.filter((d) => d.id !== id));
    setDocModalOpen(false);
    showToast('تم حذف الملف.');
  };

  const handleDeleteExamDoc = async (id: string) => {
    await deleteDocument(id);
    setDocuments((prev) => prev.filter((d) => d.id !== id));
    setEditingExamDoc(null);
    showToast('تم حذف قالب الأسئلة.');
  };

  // Research CRUD
  const handleCreateResearch = () => {
    const fresh = createNewIraqiResearch();
    setActiveTab('research');
    setEditingResearch(fresh);
  };

  const handleSavePdfTextAsDoc = async (title: string, text: string) => {
    const doc: StudyDocument = {
      id: createId('doc'),
      title: title.trim() || 'ملف PDF مستخرج',
      category: 'ملازم ومذكرات',
      typeLabel: 'PDF',
      content: text,
      updatedAt: Date.now(),
      syncStatus: 'pending',
    };
    await saveDocument(doc);
    setDocuments((prev) => [doc, ...prev]);
    showToast('تم حفظ النص المستخرج كمستند جديد في مكتبتك.');
  };

  const handleImportWord = async (file: File) => {
    try {
      const parsed = ensureIraqiResearch(await importResearchFile(file));
      await saveResearch(parsed);
      setResearches((prev) => [parsed, ...prev]);
      setActiveTab('research');
      setEditingResearch(parsed);
      showToast(`تم استيراد الملف وتحويله إلى هيكل بحث من ${parsed.sections.length} أقسام.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذّر قراءة الملف المحدد.');
    }
  };

  const handleSaveResearch = useCallback(
    async (paper: ResearchPaper, silent = false) => {
      const normalized = syncLegacyFieldsFromAcademic(ensureIraqiResearch(paper));
      const updated: ResearchPaper = {
        ...normalized,
        title: normalized.title.trim() || 'بحث جامعي بدون عنوان',
        updatedAt: Date.now(),
        syncStatus: 'pending',
      };
      await saveResearch(updated);
      setResearches((prev) => {
        const exists = prev.some((r) => r.id === updated.id);
        const next = exists ? prev.map((r) => (r.id === updated.id ? updated : r)) : [updated, ...prev];
        return [...next].sort((a, b) => b.updatedAt - a.updatedAt);
      });
      if (!silent) {
        setEditingResearch(updated);
        showToast('تم حفظ البحث الجامعي محلياً.');
      }
    },
    [showToast]
  );

  const handleDeleteResearch = async (id: string) => {
    await deleteResearch(id);
    setResearches((prev) => prev.filter((r) => r.id !== id));
    setEditingResearch(null);
    showToast('تم حذف البحث.');
  };

  // Backup Export / Import
  const handleExportBackup = () => {
    const payload = buildBackupPayload(documents, researches);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kalimat-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('تم تصدير النسخة الاحتياطية بنجاح.');
  };

  const handleImportBackup = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as BackupPayload;
      if (!parsed || (!Array.isArray(parsed.documents) && !Array.isArray(parsed.researches))) {
        throw new Error('صيغة ملف النسخة الاحتياطية غير صحيحة.');
      }
      const next = await replaceAllFromBackup(parsed);
      setDocuments(next.documents);
      setResearches(next.researches);
      setEditingResearch(null);
      showToast('تم استيراد النسخة الاحتياطية واستبدال البيانات بنجاح.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذّر قراءة ملف JSON.');
    }
  };

  const triggerPrintPages = (pages: A4Page[]) => {
    setPrintPages(pages);
    schedulePrintAfterPaint();
  };

  const handleQuickPrintDoc = (doc: StudyDocument) => {
    triggerPrintPages(paginateDocument(doc));
  };

  const handleQuickPrintResearch = (paper: ResearchPaper) => {
    triggerPrintPages(paginateResearch(paper));
  };

  const handleSelectNav = (tab: NavTab) => {
    setActiveTab(tab);
    setSideMenuOpen(false);
    if (tab !== 'research') setEditingResearch(null);
    setEditingExamDoc(null);
    if (tab === 'exams') {
      setCategoryFilter('أسئلة امتحانات');
    } else if (tab === 'files' && categoryFilter === 'أسئلة امتحانات') {
      setCategoryFilter('الكل');
    }
  };

  const showSearchBar =
    !editingResearch &&
    !editingExamDoc &&
    (activeTab === 'home' || activeTab === 'files' || activeTab === 'research' || activeTab === 'exams');

  return (
    <>
      <div className="app-root flex min-h-screen flex-col bg-[var(--surface)] text-[var(--on-surface)] pb-16">
        {/* Top Bar: Clean 3-zone desktop contract, compact sticky mobile bar */}
        <header className="sticky top-0 z-20 border-b border-[var(--outline-subtle)] bg-[var(--surface)]/92 backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-1.5 px-2.5 sm:gap-4 sm:px-4 lg:h-16 lg:gap-8 lg:px-6">
            {/* Zone 1: Brand wordmark */}
            <button
              type="button"
              onClick={() => handleSelectNav('home')}
              className="flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center sm:h-9 sm:w-9 lg:h-10 lg:w-10">
                <img
                  src="/icon.png"
                  alt="شعار تطبيق كلمات"
                  width={40}
                  height={40}
                  className="h-full w-full rounded-full object-contain drop-shadow-sm"
                />
              </span>
              <span className="text-base font-extrabold tracking-tight sm:text-xl">كلمات</span>
            </button>

            {/* Zone 2: Mobile compact pill (Home & Files) */}
            <nav
              className="flex items-center gap-0.5 rounded-full border border-[var(--outline-variant)] bg-[var(--surface-card)] p-0.5 shadow-[0_6px_18px_-8px_rgba(19,34,32,0.16)] lg:hidden"
              aria-label="التنقل السريع"
            >
              {HEADER_MOBILE_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectNav(item.id)}
                    aria-label={item.label}
                    title={item.label}
                    className={`inline-flex h-8 w-8 items-center justify-center rounded-full transition-all sm:h-9 sm:w-auto sm:gap-1.5 sm:px-3 ${
                      isActive
                        ? 'bg-[var(--pill-dark)] text-[var(--pill-dark-ink)] shadow-sm'
                        : 'text-[var(--on-surface-variant)] hover:bg-[var(--surface-low)] hover:text-[var(--on-surface)]'
                    }`}
                  >
                    <Icon className="h-[17px] w-[17px] shrink-0" />
                    <span className="hidden text-xs font-bold whitespace-nowrap sm:inline">
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </nav>

            {/* Zone 2: Desktop floating white pill nav bar */}
            <nav
              className="hidden items-center gap-1 rounded-full border border-[var(--outline-variant)] bg-[var(--surface-card)] p-1 shadow-[0_6px_22px_-8px_rgba(19,34,32,0.14)] lg:flex"
              aria-label="التنقل الرئيسي"
            >
              {NAV_ITEMS.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectNav(item.id)}
                    className={`rounded-full px-4 py-1.5 text-sm font-bold whitespace-nowrap shrink-0 transition-all ${
                      isActive
                        ? 'bg-[var(--pill-dark)] text-[var(--pill-dark-ink)] shadow-sm'
                        : 'text-[var(--on-surface-variant)] hover:bg-[var(--surface-low)] hover:text-[var(--on-surface)]'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>

            {/* Zone 3: Actions */}
            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="inline-flex h-8 w-8 sm:h-10 sm:w-10 items-center justify-center rounded-full border border-[var(--outline-variant)] bg-[var(--surface-card)] text-[var(--primary)] shadow-xs transition-colors hover:border-[var(--primary)]/45 hover:bg-[var(--surface-variant)]"
                aria-label="الماسح الضوئي (سكنر)"
                title="سكنر المستندات"
              >
                <ScanLine className="h-[16px] w-[16px] sm:h-[18px] sm:w-[18px]" />
              </button>
              <button
                type="button"
                onClick={handleToggleTheme}
                className="hidden sm:inline-flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full border border-[var(--outline-variant)] bg-[var(--surface-card)] text-[var(--on-surface-variant)] shadow-xs transition-colors hover:border-[var(--primary)]/45 hover:text-[var(--primary)]"
                aria-label={settings.theme === 'dark' ? 'التبديل إلى الوضع الفاتح' : 'التبديل إلى الوضع الداكن'}
              >
                {settings.theme === 'dark' ? (
                  <Sun className="h-[17px] w-[17px] sm:h-[18px] sm:w-[18px]" />
                ) : (
                  <Moon className="h-[17px] w-[17px] sm:h-[18px] sm:w-[18px]" />
                )}
              </button>
              {googleUser ? (
                <button
                  type="button"
                  onClick={() => handleSelectNav('settings')}
                  className="inline-flex min-h-[36px] sm:min-h-[38px] items-center gap-2 rounded-full border border-[var(--outline-variant)] bg-[var(--surface-card)] py-1 pr-1 pl-1 sm:pl-3 text-xs font-bold whitespace-nowrap shrink-0 shadow-xs hover:border-[var(--primary)]"
                  title={googleUser.email}
                >
                  {googleUser.picture ? (
                    <img
                      src={googleUser.picture}
                      alt={googleUser.name}
                      referrerPolicy="no-referrer"
                      className="h-7 w-7 rounded-full object-cover"
                    />
                  ) : (
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--pill-dark)] text-[11px] font-bold text-[var(--pill-dark-ink)]">
                      {googleUser.name.slice(0, 1)}
                    </span>
                  )}
                  <span className="hidden max-w-[96px] truncate sm:inline">{googleUser.name}</span>
                </button>
              ) : (
                <div className={`flex items-center shrink-0 ${!accountsGranted && permissionsState.hasPrompted ? 'opacity-55' : ''}`}>
                  <GoogleSignInButton
                    compact
                    disabled={isSigningIn}
                    label={
                      !accountsGranted && permissionsState.hasPrompted
                        ? 'مقفل'
                        : isSigningIn
                          ? 'جاري...'
                          : 'دخول'
                    }
                    onClick={() => handleGoogleSignIn()}
                  />
                </div>
              )}
              <button
                type="button"
                onClick={() => setSideMenuOpen((prev) => !prev)}
                aria-label="القائمة الجانبية"
                aria-expanded={sideMenuOpen}
                aria-controls="app-side-menu"
                title={
                  updateAvailable
                    ? 'القائمة — يتوفر تحديث جديد'
                    : pendingCount > 0 && googleUser && accountsGranted
                      ? 'القائمة — توجد تغييرات بانتظار المزامنة'
                      : 'القائمة'
                }
                className={`relative inline-flex h-8 w-8 sm:h-10 sm:w-10 items-center justify-center rounded-full transition-colors ${
                  sideMenuOpen
                    ? 'bg-[var(--pill-dark)] text-[var(--pill-dark-ink)] shadow-sm'
                    : 'border border-[var(--outline-variant)] bg-[var(--surface-card)] text-[var(--on-surface)] shadow-xs hover:border-[var(--primary)]/45 hover:text-[var(--primary)]'
                }`}
              >
                <Menu className="h-[17px] w-[17px] sm:h-5 sm:w-5" />
                {(updateAvailable || (pendingCount > 0 && googleUser && accountsGranted)) && !sideMenuOpen && (
                  <span
                    className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-[var(--accent)] ring-2 ring-[var(--surface-card)]"
                    aria-hidden="true"
                  />
                )}
              </button>
            </div>
          </div>
        </header>

        {/* Side Dropdown / Drawer Menu (opens on the side of the Menu button) */}
        {sideMenuOpen && (
          <div
            className="no-print fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[2px]"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSideMenuOpen(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setSideMenuOpen(false);
            }}
            role="presentation"
          >
            <aside
              id="app-side-menu"
              dir="rtl"
              role="dialog"
              aria-modal="true"
              aria-label="القائمة الجانبية"
              className="flex h-full w-72 max-w-[82vw] flex-col border-r border-[var(--outline-variant)] bg-[var(--surface-card)] p-4 text-[var(--on-surface)] shadow-2xl"
            >
              {/* Drawer Header */}
              <div className="mb-4 flex items-center justify-between border-b border-[var(--outline-subtle)] pb-3">
                <div className="flex items-center gap-2.5">
                  <img
                    src="/icon.png"
                    alt="شعار تطبيق كلمات"
                    width={32}
                    height={32}
                    className="h-8 w-8 rounded-full object-contain drop-shadow-xs"
                  />
                  <span className="text-base font-extrabold">كلمات</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSideMenuOpen(false)}
                  aria-label="رجوع"
                  title="رجوع"
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-[var(--surface-low)] px-2.5 text-xs font-extrabold text-[var(--on-surface)] transition-colors hover:bg-[var(--surface-container)]"
                >
                  <ArrowRight className="h-4 w-4" />
                  <span>رجوع</span>
                </button>
              </div>

              {/* Menu Items */}
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => handleSelectNav('settings')}
                  className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-right text-sm font-bold transition-colors ${
                    activeTab === 'settings'
                      ? 'bg-[var(--pill-dark)] text-[var(--pill-dark-ink)] shadow-sm'
                      : 'bg-[var(--surface-low)] text-[var(--on-surface)] hover:bg-[var(--surface-container)]'
                  }`}
                >
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                      activeTab === 'settings'
                        ? 'bg-white/15 text-[var(--pill-dark-ink)]'
                        : 'bg-[var(--surface-card)] text-[var(--primary)] shadow-xs'
                    }`}
                  >
                    <Settings className="h-[18px] w-[18px]" />
                  </span>
                  <span className="flex-1">الإعدادات</span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleTheme}
                  className="flex w-full items-center justify-between gap-3 rounded-xl bg-[var(--surface-low)] px-3.5 py-3 text-right text-sm font-bold text-[var(--on-surface)] transition-colors hover:bg-[var(--surface-container)]"
                  aria-label={
                    settings.theme === 'dark'
                      ? 'التبديل إلى الوضع النهاري'
                      : 'التبديل إلى الوضع الليلي'
                  }
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-card)] text-[var(--primary)] shadow-xs">
                      {settings.theme === 'dark' ? (
                        <Sun className="h-[18px] w-[18px]" />
                      ) : (
                        <Moon className="h-[18px] w-[18px]" />
                      )}
                    </span>
                    <div className="text-right">
                      <p className="text-sm font-bold leading-snug">
                        {settings.theme === 'dark' ? 'الوضع النهاري' : 'الوضع الليلي'}
                      </p>
                      <p className="text-[11px] font-normal text-[var(--on-surface-variant)]">
                        {settings.theme === 'dark' ? 'مفعّل حالياً: الليلي' : 'مفعّل حالياً: النهاري'}
                      </p>
                    </div>
                  </div>
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                      settings.theme === 'dark' ? 'bg-[var(--primary)]' : 'bg-[var(--outline-variant)]'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                        settings.theme === 'dark' ? '-translate-x-6' : '-translate-x-1'
                      }`}
                    />
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={() => {
                    setSideMenuOpen(false);
                    void handleSyncCloud();
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl bg-[var(--surface-low)] px-3.5 py-3 text-right text-sm font-bold text-[var(--on-surface)] transition-colors hover:bg-[var(--surface-container)] disabled:opacity-60 ${
                    !accountsGranted && permissionsState.hasPrompted ? 'opacity-60' : ''
                  }`}
                >
                  <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-card)] text-[var(--primary)] shadow-xs">
                    <RefreshCw className={`h-[18px] w-[18px] ${isSyncing ? 'animate-spin' : ''}`} />
                    {pendingCount > 0 && googleUser && accountsGranted && (
                      <span
                        className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-[var(--accent)] ring-2 ring-[var(--surface-card)]"
                        aria-hidden="true"
                      />
                    )}
                  </span>
                  <div className="flex-1 text-right">
                    <p className="text-sm font-bold leading-snug">المزامنة</p>
                    <p className="text-[11px] font-normal text-[var(--on-surface-variant)]">
                      {!accountsGranted && permissionsState.hasPrompted
                        ? 'إذن الحسابات مرفوض'
                        : isSyncing
                          ? 'جاري المزامنة...'
                          : pendingCount > 0 && googleUser
                            ? `${pendingCount} تغييرات بانتظار الرفع`
                            : statusText}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSideMenuOpen(false);
                    void handleShareApp();
                  }}
                  className="flex w-full items-center gap-3 rounded-xl bg-[var(--surface-low)] px-3.5 py-3 text-right text-sm font-bold text-[var(--on-surface)] transition-colors hover:bg-[var(--surface-container)]"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-card)] text-[var(--primary)] shadow-xs">
                    <Share2 className="h-[18px] w-[18px]" />
                  </span>
                  <div className="flex-1 text-right">
                    <p className="text-sm font-bold leading-snug">مشاركة التطبيق</p>
                    <p className="text-[11px] font-normal text-[var(--on-surface-variant)]">
                      إرسال رابط تطبيق كلمات
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={isApplyingUpdate}
                  onClick={() => {
                    setSideMenuOpen(false);
                    void handleCheckAppUpdate();
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-right text-sm font-bold transition-colors ${
                    updateAvailable
                      ? 'bg-[var(--primary)]/12 text-[var(--primary)] ring-1 ring-[var(--primary)]/35 hover:bg-[var(--primary)]/20'
                      : 'bg-[var(--surface-low)] text-[var(--on-surface)] hover:bg-[var(--surface-container)]'
                  }`}
                >
                  <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-card)] text-[var(--primary)] shadow-xs">
                    <RotateCw
                      className={`h-[18px] w-[18px] ${
                        isCheckingUpdate || isApplyingUpdate || updateAvailable ? 'animate-spin' : ''
                      }`}
                    />
                    {updateAvailable && (
                      <span
                        className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-[var(--accent)] ring-2 ring-[var(--surface-card)]"
                        aria-hidden="true"
                      />
                    )}
                  </span>
                  <div className="flex-1 text-right">
                    <p className="text-sm font-bold leading-snug">تحديث التطبيق</p>
                    <p className="text-[11px] font-normal text-[var(--on-surface-variant)]">
                      {updateAvailable ? 'يتوفر إصدار جديد' : 'فحص وجود تحديث جديد'}
                    </p>
                  </div>
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* Main workspace */}
        <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-5 lg:px-6 lg:py-7">
          {/* Sub-header with real status text & search */}
          {showSearchBar && (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h1 className="text-xl font-extrabold text-[var(--on-surface)] lg:text-2xl">
                  {activeTab === 'home' && 'مكتبة كلمات'}
                  {activeTab === 'files' && 'جميع الملفات'}
                  {activeTab === 'research' && 'البحوث الجامعية'}
                  {activeTab === 'exams' && 'نماذج الامتحانات'}
                </h1>
                <p className="mt-0.5 text-xs text-[var(--on-surface-variant)]">
                  {statusText} · <span className="font-mono-nums">{documents.length}</span> ملفات ·{' '}
                  <span className="font-mono-nums">{researches.length}</span> بحوث
                </p>
              </div>

              <div className="relative w-full sm:max-w-sm">
                <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--on-surface-variant)]" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    activeTab === 'research'
                      ? 'ابحث في البحوث أو الفصول أو الباحث...'
                      : 'ابحث عن امتحان، سجل، بحث، أو ملزمة...'
                  }
                  className="w-full rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-card)] py-2.5 pr-10 pl-3.5 text-sm outline-none transition-colors focus:border-[var(--primary)]"
                />
              </div>
            </div>
          )}

          {activeTab === 'settings' && !editingResearch && !editingExamDoc && (
            <div>
              <h1 className="text-xl font-extrabold text-[var(--on-surface)] lg:text-2xl">الإعدادات والمزامنة</h1>
              <p className="mt-0.5 text-xs text-[var(--on-surface-variant)]">
                حالة التخزين: {statusText}
              </p>
            </div>
          )}

          {/* VIEW 0: Ready-Made Iraqi Exam Paper Continuous Sheet Editor */}
          {editingExamDoc && (
            <ExamTemplateEditor
              key={`${editingExamDoc.id}_${editingExamStartInEdit ? 'edit' : 'view'}`}
              doc={editingExamDoc}
              defaultEditing={editingExamStartInEdit}
              onChange={setEditingExamDoc}
              onBack={() => setEditingExamDoc(null)}
              onSave={handleSaveExamDoc}
              onDelete={handleDeleteExamDoc}
              isExisting={documents.some((d) => d.id === editingExamDoc.id)}
              onViewPdf={(doc) => setViewerTarget({ kind: 'document', doc })}
              onExportPdf={setPrintPages}
              onShare={setShareTarget}
            />
          )}

          {/* VIEW 1: Home (Ordered Sections) */}
          {!editingExamDoc && activeTab === 'home' && (() => {
            const q = searchQuery.trim().toLowerCase();
            const matchDoc = (d: StudyDocument) =>
              !q ||
              d.title.toLowerCase().includes(q) ||
              d.category.toLowerCase().includes(q) ||
              d.content.toLowerCase().includes(q);
            const examDocs = documents.filter((d) => d.category === 'أسئلة امتحانات' && matchDoc(d));
            const gradeDocs = documents.filter((d) => d.category === 'سجلات الطلاب' && matchDoc(d));
            const rawNoteDocs = documents.filter((d) => d.category === 'ملازم ومذكرات' && matchDoc(d));
            const noteOrderIndex = new Map(notesOrder.map((id, idx) => [id, idx]));
            const noteDocs = [...rawNoteDocs].sort((a, b) => {
              const ia = noteOrderIndex.has(a.id) ? noteOrderIndex.get(a.id)! : Number.MAX_SAFE_INTEGER;
              const ib = noteOrderIndex.has(b.id) ? noteOrderIndex.get(b.id)! : Number.MAX_SAFE_INTEGER;
              if (ia !== ib) return ia - ib;
              return a.updatedAt - b.updatedAt;
            });

            const renderDocCard = (doc: StudyDocument) => (
              <article
                key={doc.id}
                className="relative flex flex-col justify-between gap-3 rounded-xl bg-[var(--surface-low)] p-4 transition-colors hover:bg-[var(--surface-variant)]/50"
              >
                <button
                  type="button"
                  onClick={() => openEditDocModal(doc, true)}
                  title="تعديل"
                  aria-label={`تعديل ${doc.title}`}
                  className="absolute top-3 left-3 inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--outline-variant)] bg-[var(--surface-card)] text-[var(--primary)] shadow-sm transition-colors hover:bg-[var(--primary)] hover:text-[var(--on-primary)]"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => openEditDocModal(doc, false)}
                  className="flex items-start gap-3 pl-9 text-right"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-variant)] text-[var(--primary)]">
                    <FileText className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="line-clamp-2 text-sm font-bold leading-snug text-[var(--on-surface)]">
                      {doc.title}
                    </h3>
                    <p className="mt-1 text-xs text-[var(--on-surface-variant)]">
                      {formatDateAr(doc.updatedAt)} · <span className="font-mono-nums">{doc.typeLabel}</span> ·{' '}
                      {doc.syncStatus === 'synced' ? 'متزامن' : 'محلي'}
                    </p>
                  </div>
                </button>
                <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-[var(--outline-subtle)] pt-3">
                  <button
                    type="button"
                    onClick={() => handleQuickPrintDoc(doc)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[var(--surface-card)] px-2.5 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-variant)]"
                    title="طباعة / PDF"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>طباعة</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewerTarget({ kind: 'document', doc })}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[var(--surface-card)] px-2.5 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-variant)]"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>A4</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditDocModal(doc)}
                    className="inline-flex min-h-[34px] items-center rounded-lg bg-[var(--surface-card)] px-2.5 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-variant)]"
                  >
                    تعديل
                  </button>
                </div>
              </article>
            );

            const isOpen = (key: 'research' | 'exams' | 'grades' | 'notes', count: number) =>
              q.length > 0 ? count > 0 : expandedSections[key];

            const researchOpen = isOpen('research', filteredResearches.length);
            const examsOpen = isOpen('exams', examDocs.length);
            const gradesOpen = isOpen('grades', gradeDocs.length);
            const notesOpen = isOpen('notes', noteDocs.length);

            return (
              <div className="space-y-3.5">
                {/* القسم الأول: كتابة الأسئلة */}
                <section
                  className={`overflow-hidden rounded-2xl border bg-[var(--surface-card)] transition-colors ${
                    examsOpen ? 'border-[var(--primary)]/50' : 'border-[var(--outline-variant)] hover:border-[var(--primary)]/60'
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={examsOpen}
                    onClick={() => toggleHomeSection('exams')}
                    className="flex w-full items-center justify-between gap-3 p-4 text-right sm:p-5"
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--primary)] text-[var(--on-primary)]">
                        <PenLine className="h-6 w-6" />
                      </span>
                      <div className="min-w-0">
                        <h2 className="text-base font-extrabold text-[var(--on-surface)] lg:text-lg">
                          1. كتابة الأسئلة والامتحانات
                        </h2>
                        <p className="mt-0.5 text-xs text-[var(--on-surface-variant)]">
                          إعداد نماذج أسئلة امتحانات جاهزة للطباعة على ورق A4 ·{' '}
                          <span className="font-mono-nums">{examDocs.length}</span> نماذج
                        </p>
                      </div>
                    </div>
                    <ChevronDown
                      className={`h-5 w-5 shrink-0 text-[var(--on-surface-variant)] transition-transform duration-200 ${
                        examsOpen ? 'rotate-180 text-[var(--primary)]' : ''
                      }`}
                    />
                  </button>

                  {examsOpen && (
                    <div className="space-y-4 border-t border-[var(--outline-subtle)] p-4 sm:p-5">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleOpenNewExamTemplate('arabic', false)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3.5 text-xs font-bold whitespace-nowrap text-[var(--on-primary)] transition-colors hover:bg-[var(--primary-hover)]"
                        >
                          <ClipboardList className="h-4 w-4" />
                          <span>قالب اسئلة جاهزة</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openNewDocModal('أسئلة امتحانات')}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3.5 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-container)]"
                        >
                          <Plus className="h-4 w-4" />
                          <span>كتابة أسئلة جديدة</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectNav('exams')}
                          className="px-2 text-xs font-bold whitespace-nowrap text-[var(--primary)] underline-offset-4 hover:underline"
                        >
                          عرض القوالب
                        </button>
                      </div>

                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                        {EXAM_TEMPLATES.map((tpl, idx) => (
                          <article
                            key={tpl.id}
                            className="relative flex flex-col justify-between gap-2 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] p-3.5 transition-colors hover:border-[var(--primary)]"
                          >
                            <button
                              type="button"
                              onClick={() => handleOpenNewExamTemplate(tpl.id, true)}
                              title={`تعديل ${tpl.name}`}
                              aria-label={`تعديل ${tpl.name}`}
                              className="absolute top-2.5 left-2.5 inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--outline-variant)] bg-[var(--surface-card)] text-[var(--primary)] shadow-sm transition-colors hover:bg-[var(--primary)] hover:text-[var(--on-primary)]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenNewExamTemplate(tpl.id, false)}
                              className="pl-9 text-right"
                            >
                              <h3 className="text-xs font-extrabold text-[var(--on-surface)] sm:text-sm">
                                {idx + 1}. {tpl.name}
                              </h3>
                              <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[var(--on-surface-variant)]">
                                {tpl.description}
                              </p>
                              <span className="mt-2 inline-block text-[11px] font-bold text-[var(--primary)]">
                                {tpl.badge}
                              </span>
                            </button>
                          </article>
                        ))}
                      </div>

                      {examDocs.length === 0 ? (
                        <div className="rounded-xl bg-[var(--surface-low)] px-4 py-6 text-center text-xs text-[var(--on-surface-variant)]">
                          لا توجد نماذج أسئلة مطابقة. اضغط «قالب اسئلة جاهزة» لإنشاء ورقة امتحان عراقية كاملة.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                          {examDocs.slice(0, 6).map(renderDocCard)}
                        </div>
                      )}
                    </div>
                  )}
                </section>

                {/* القسم الثاني: سجلات الطلاب والدرجات */}
                <section
                  className={`overflow-hidden rounded-2xl border bg-[var(--surface-card)] transition-colors ${
                    gradesOpen ? 'border-[var(--primary)]/50' : 'border-[var(--outline-variant)] hover:border-[var(--primary)]/60'
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={gradesOpen}
                    onClick={() => toggleHomeSection('grades')}
                    className="flex w-full items-center justify-between gap-3 p-4 text-right sm:p-5"
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--secondary-container)] text-[var(--on-secondary-container)]">
                        <ClipboardList className="h-6 w-6" />
                      </span>
                      <div className="min-w-0">
                        <h2 className="text-base font-extrabold text-[var(--on-surface)] lg:text-lg">
                          2. سجلات الطلاب والدرجات
                        </h2>
                        <p className="mt-0.5 text-xs text-[var(--on-surface-variant)]">
                          الحضور والشعب والدرجات · <span className="font-mono-nums">{gradeDocs.length}</span> ملفات
                        </p>
                      </div>
                    </div>
                    <ChevronDown
                      className={`h-5 w-5 shrink-0 text-[var(--on-surface-variant)] transition-transform duration-200 ${
                        gradesOpen ? 'rotate-180 text-[var(--primary)]' : ''
                      }`}
                    />
                  </button>

                  {gradesOpen && (
                    <div className="border-t border-[var(--outline-subtle)] p-3 sm:p-4">
                      <AttendanceRegister onNotify={showToast} />
                    </div>
                  )}
                </section>

                {/* القسم الثالث: الملازم والمذكرات */}
                <section
                  className={`rounded-2xl border bg-[var(--surface-card)] transition-colors ${
                    notesOpen
                      ? 'overflow-visible border-[var(--primary)]/50'
                      : 'overflow-hidden border-[var(--outline-variant)] hover:border-[var(--primary)]/60'
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={notesOpen}
                    onClick={() => toggleHomeSection('notes')}
                    className="flex w-full items-center justify-between gap-3 p-4 text-right sm:p-5"
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-variant)] text-[var(--primary)]">
                        <BookOpen className="h-6 w-6" />
                      </span>
                      <div className="min-w-0">
                        <h2 className="text-base font-extrabold text-[var(--on-surface)] lg:text-lg">
                          3. الملازم والمذكرات
                        </h2>
                        <p className="mt-0.5 text-xs text-[var(--on-surface-variant)]">
                          <span className="font-mono-nums">{noteDocs.length}</span> ملزمة
                        </p>
                      </div>
                    </div>
                    <ChevronDown
                      className={`h-5 w-5 shrink-0 text-[var(--on-surface-variant)] transition-transform duration-200 ${
                        notesOpen ? 'rotate-180 text-[var(--primary)]' : ''
                      }`}
                    />
                  </button>

                  {notesOpen && (
                    <div className="space-y-4 border-t border-[var(--outline-subtle)] p-4 sm:p-5">
                      {/* Only Add Handout button */}
                      <div>
                        <button
                          type="button"
                          onClick={() => setHandoutUploadOpen(true)}
                          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-xs font-extrabold whitespace-nowrap text-[var(--on-primary)] shadow-sm transition-colors hover:bg-[var(--primary-hover)]"
                        >
                          <Plus className="h-4 w-4" />
                          <span>إضافة ملزمة</span>
                        </button>
                      </div>

                      {/* Sequential Numbered Table of Handouts */}
                      {noteDocs.length > 0 && (
                        <div className="overflow-visible rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)]">
                          <table className="w-full border-collapse text-right text-sm">
                            <thead>
                              <tr className="border-b border-[var(--outline-variant)] bg-[var(--surface-container)]/60 text-xs font-extrabold text-[var(--on-surface-variant)]">
                                <th className="w-16 px-3 py-2.5 text-center">الرقم</th>
                                <th className="px-3 py-2.5">عنوان الملزمة</th>
                                <th className="w-24 px-2 py-2.5 text-center">خيارات</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--outline-subtle)]">
                              {noteDocs.map((doc, idx) => {
                                const isMoving = movingNoteId === doc.id;
                                const isMenuOpen = noteMenuDocId === doc.id;
                                const orderedIds = noteDocs.map((d) => d.id);
                                return (
                                  <tr
                                    key={doc.id}
                                    className={`transition-colors ${
                                      isMoving ? 'bg-[var(--surface-variant)]/55' : 'hover:bg-[var(--surface-card)]/70'
                                    }`}
                                  >
                                    <td className="px-3 py-3 text-center font-mono-nums text-xs font-extrabold text-[var(--primary)]">
                                      {idx + 1}
                                    </td>
                                    <td className="px-3 py-3">
                                      <button
                                        type="button"
                                        onClick={() => void handleOpenHandoutDoc(doc)}
                                        className="w-full text-right text-xs font-bold text-[var(--on-surface)] hover:text-[var(--primary)] sm:text-sm"
                                      >
                                        {doc.title}
                                      </button>
                                    </td>
                                    <td className="relative px-2 py-2 text-center">
                                      {isMoving ? (
                                        <div className="inline-flex items-center justify-center gap-1">
                                          <button
                                            type="button"
                                            disabled={idx === 0}
                                            onClick={() => moveNoteInOrder(orderedIds, doc.id, -1)}
                                            aria-label="تحريك لأعلى"
                                            title="تحريك لأعلى"
                                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-card)] text-[var(--primary)] disabled:opacity-35"
                                          >
                                            <ArrowUp className="h-3.5 w-3.5" />
                                          </button>
                                          <button
                                            type="button"
                                            disabled={idx === noteDocs.length - 1}
                                            onClick={() => moveNoteInOrder(orderedIds, doc.id, 1)}
                                            aria-label="تحريك لأسفل"
                                            title="تحريك لأسفل"
                                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-card)] text-[var(--primary)] disabled:opacity-35"
                                          >
                                            <ArrowDown className="h-3.5 w-3.5" />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setMovingNoteId(null)}
                                            className="rounded-lg bg-[var(--primary)] px-2 py-1 text-[10px] font-bold text-[var(--on-primary)]"
                                          >
                                            تم
                                          </button>
                                        </div>
                                      ) : (
                                        <div
                                          className="relative inline-block"
                                          onClick={(e) => e.stopPropagation()}
                                        >
                                          <button
                                            type="button"
                                            aria-haspopup="menu"
                                            aria-expanded={isMenuOpen}
                                            aria-label={`خيارات ${doc.title}`}
                                            onClick={() =>
                                              setNoteMenuDocId((cur) => (cur === doc.id ? null : doc.id))
                                            }
                                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--on-surface-variant)] transition-colors hover:bg-[var(--surface-container)] hover:text-[var(--primary)]"
                                          >
                                            <MoreVertical className="h-4 w-4" />
                                          </button>

                                          {isMenuOpen && (
                                            <div
                                              role="menu"
                                              className="absolute left-0 top-9 z-30 w-36 overflow-hidden rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-card)] py-1 text-right shadow-xl"
                                            >
                                              <button
                                                type="button"
                                                role="menuitem"
                                                onClick={() => {
                                                  setNoteMenuDocId(null);
                                                  void handleSaveHandoutDoc(doc);
                                                }}
                                                className="flex w-full items-center gap-2.5 px-3 py-2 text-xs font-bold text-[var(--on-surface)] transition-colors hover:bg-[var(--surface-low)]"
                                              >
                                                <Save className="h-3.5 w-3.5 text-[var(--primary)]" />
                                                <span>حفظ</span>
                                              </button>

                                              <button
                                                type="button"
                                                role="menuitem"
                                                onClick={() => {
                                                  setNoteMenuDocId(null);
                                                  void handleDeleteDoc(doc.id);
                                                }}
                                                className="flex w-full items-center gap-2.5 px-3 py-2 text-xs font-bold text-[#b3261e] transition-colors hover:bg-[var(--error-container)]/50 dark:text-[#f59c98]"
                                              >
                                                <Trash2 className="h-3.5 w-3.5" />
                                                <span>حذف</span>
                                              </button>

                                              <button
                                                type="button"
                                                role="menuitem"
                                                onClick={() => {
                                                  setNoteMenuDocId(null);
                                                  setMovingNoteId(doc.id);
                                                }}
                                                className="flex w-full items-center gap-2.5 px-3 py-2 text-xs font-bold text-[var(--on-surface)] transition-colors hover:bg-[var(--surface-low)]"
                                              >
                                                <ArrowUpDown className="h-3.5 w-3.5 text-[var(--primary)]" />
                                                <span>تحريك</span>
                                              </button>
                                            </div>
                                          )}
                                        </div>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </section>

                {/* القسم الرابع: أدوات PDF */}
                <section
                  className={`overflow-hidden rounded-2xl border bg-[var(--surface-card)] transition-colors ${
                    expandedSections.pdf
                      ? 'border-[var(--primary)]/50'
                      : 'border-[var(--outline-variant)] hover:border-[var(--primary)]/60'
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={expandedSections.pdf}
                    onClick={() => toggleHomeSection('pdf')}
                    className="flex w-full items-center justify-between gap-3 p-4 text-right sm:p-5"
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--error-container)] text-[var(--on-error-container)]">
                        <FileType2 className="h-6 w-6" />
                      </span>
                      <div className="min-w-0">
                        <h2 className="text-base font-extrabold text-[var(--on-surface)] lg:text-lg">
                          4. أدوات PDF
                        </h2>
                        <p className="mt-0.5 text-xs text-[var(--on-surface-variant)]">
                          عرض · تصميم · تحرير ملفات PDF دون إنترنت
                        </p>
                      </div>
                    </div>
                    <ChevronDown
                      className={`h-5 w-5 shrink-0 text-[var(--on-surface-variant)] transition-transform duration-200 ${
                        expandedSections.pdf ? 'rotate-180 text-[var(--primary)]' : ''
                      }`}
                    />
                  </button>

                  {expandedSections.pdf && (
                    <div className="grid grid-cols-3 gap-2 border-t border-[var(--outline-subtle)] p-3 sm:gap-3 sm:p-5">
                      <button
                        type="button"
                        onClick={() => setPdfToolOpen('view')}
                        className="flex min-h-[88px] flex-col items-center justify-center gap-2 rounded-xl bg-[var(--surface-low)] px-2 py-3.5 text-center transition-colors hover:bg-[var(--surface-variant)] sm:gap-2.5 sm:px-4 sm:py-5"
                      >
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--info-container)] text-[var(--on-info-container)] sm:h-12 sm:w-12">
                          <Eye className="h-5 w-5 sm:h-6 sm:w-6" />
                        </span>
                        <div className="min-w-0">
                          <span className="block whitespace-nowrap text-xs font-extrabold text-[var(--on-surface)] sm:text-sm">
                            قراءة PDF
                          </span>
                          <span className="mt-0.5 hidden text-xs text-[var(--on-surface-variant)] sm:block">
                            قراءة وبحث واستخراج نص
                          </span>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPdfToolOpen('design')}
                        className="flex min-h-[88px] flex-col items-center justify-center gap-2 rounded-xl bg-[var(--surface-low)] px-2 py-3.5 text-center transition-colors hover:bg-[var(--surface-variant)] sm:gap-2.5 sm:px-4 sm:py-5"
                      >
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--primary)] text-[var(--on-primary)] sm:h-12 sm:w-12">
                          <Palette className="h-5 w-5 sm:h-6 sm:w-6" />
                        </span>
                        <div className="min-w-0">
                          <span className="block whitespace-nowrap text-xs font-extrabold text-[var(--on-surface)] sm:text-sm">
                            تصميم PDF
                          </span>
                          <span className="mt-0.5 hidden text-xs text-[var(--on-surface-variant)] sm:block">
                            إنشاء صفحة A4 أنيقة
                          </span>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPdfToolOpen('edit')}
                        className="flex min-h-[88px] flex-col items-center justify-center gap-2 rounded-xl bg-[var(--surface-low)] px-2 py-3.5 text-center transition-colors hover:bg-[var(--surface-variant)] sm:gap-2.5 sm:px-4 sm:py-5"
                      >
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--tertiary-container)] text-[var(--on-tertiary-container)] sm:h-12 sm:w-12">
                          <FilePenLine className="h-5 w-5 sm:h-6 sm:w-6" />
                        </span>
                        <div className="min-w-0">
                          <span className="block whitespace-nowrap text-xs font-extrabold text-[var(--on-surface)] sm:text-sm">
                            تحرير PDF
                          </span>
                          <span className="mt-0.5 hidden text-xs text-[var(--on-surface-variant)] sm:block">
                            ترتيب، تدوير، دمج، وحذف
                          </span>
                        </div>
                      </button>
                    </div>
                  )}
                </section>

                {/* القسم الخامس: البحوث الجامعية */}
                <section
                  className={`overflow-hidden rounded-2xl border bg-[var(--surface-card)] transition-colors ${
                    researchOpen ? 'border-[var(--primary)]/50' : 'border-[var(--outline-variant)] hover:border-[var(--primary)]/60'
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={researchOpen}
                    onClick={() => toggleHomeSection('research')}
                    className="flex w-full items-center justify-between gap-3 p-4 text-right sm:p-5"
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--tertiary-container)] text-[var(--on-tertiary-container)]">
                        <GraduationCap className="h-6 w-6" />
                      </span>
                      <div className="min-w-0">
                        <h2 className="text-base font-extrabold text-[var(--on-surface)] lg:text-lg">
                          5. البحوث الجامعية
                        </h2>
                        <p className="mt-0.5 text-xs text-[var(--on-surface-variant)]">
                          استيراد Word وتنسيق الغلاف والفهرس على ورق A4 ·{' '}
                          <span className="font-mono-nums">{filteredResearches.length}</span> بحث
                        </p>
                      </div>
                    </div>
                    <ChevronDown
                      className={`h-5 w-5 shrink-0 text-[var(--on-surface-variant)] transition-transform duration-200 ${
                        researchOpen ? 'rotate-180 text-[var(--primary)]' : ''
                      }`}
                    />
                  </button>

                  {researchOpen && (
                    <div className="space-y-4 border-t border-[var(--outline-subtle)] p-4 sm:p-5">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3.5 text-xs font-bold whitespace-nowrap text-[var(--on-primary)] transition-colors hover:bg-[var(--primary-hover)]">
                          <Upload className="h-4 w-4" />
                          <span>استيراد Word / PDF</span>
                          <input
                            type="file"
                            accept=".docx,.doc,.pdf,.txt,application/pdf"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) handleImportWord(file);
                              e.target.value = '';
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          onClick={handleCreateResearch}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3.5 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-container)]"
                        >
                          <Plus className="h-4 w-4" />
                          <span>بحث جديد</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectNav('research')}
                          className="px-2 text-xs font-bold whitespace-nowrap text-[var(--primary)] underline-offset-4 hover:underline"
                        >
                          عرض الكل
                        </button>
                      </div>

                      {filteredResearches.length === 0 ? (
                        <div className="rounded-xl bg-[var(--surface-low)] px-4 py-6 text-center text-xs text-[var(--on-surface-variant)]">
                          لا توجد بحوث جامعية مطابقة حالياً. ارفع ملف Word أو أنشئ بحثاً جديداً.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                          {filteredResearches.slice(0, 4).map((res) => (
                            <article
                              key={res.id}
                              className="flex flex-col justify-between gap-3 rounded-xl bg-[var(--surface-low)] p-4 transition-colors hover:bg-[var(--surface-variant)]/50"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveTab('research');
                                  setEditingResearch(res);
                                }}
                                className="flex items-start gap-3 text-right"
                              >
                                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--tertiary-container)] text-[var(--on-tertiary-container)]">
                                  <GraduationCap className="h-5 w-5" />
                                </span>
                                <div className="min-w-0 flex-1">
                                  <h3 className="line-clamp-2 text-sm font-bold leading-snug">
                                    {res.title}
                                  </h3>
                                  <p className="mt-1 text-xs text-[var(--on-surface-variant)]">
                                    {res.author || 'باحث غير محدد'} ·{' '}
                                    <span className="font-mono-nums">{res.sections.length}</span> فصول ·{' '}
                                    <span className="font-mono-nums">{estimateResearchPageCount(res)}</span> صفحات A4
                                  </p>
                                </div>
                              </button>
                              <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-[var(--outline-subtle)] pt-2.5">
                                <button
                                  type="button"
                                  onClick={() => handleQuickPrintResearch(res)}
                                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[var(--surface-card)] px-2.5 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-variant)]"
                                  title="طباعة / PDF"
                                >
                                  <Printer className="h-3.5 w-3.5" />
                                  <span>طباعة</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setViewerTarget({ kind: 'research', paper: res })}
                                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[var(--surface-card)] px-3 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-variant)]"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  <span>معاينة A4</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveTab('research');
                                    setEditingResearch(res);
                                  }}
                                  className="inline-flex min-h-[34px] items-center rounded-lg bg-[var(--primary)] px-3 text-xs font-bold whitespace-nowrap text-[var(--on-primary)]"
                                >
                                  تحرير
                                </button>
                              </div>
                            </article>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </section>

                {/* القسم السادس: تنظيم مستمسكات */}
                <section
                  className={`overflow-hidden rounded-2xl border bg-[var(--surface-card)] transition-colors ${
                    expandedSections.idDocs
                      ? 'border-[var(--primary)]/50'
                      : 'border-[var(--outline-variant)] hover:border-[var(--primary)]/60'
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={expandedSections.idDocs}
                    onClick={() => toggleHomeSection('idDocs')}
                    className="flex w-full items-center justify-between gap-3 p-4 text-right sm:p-5"
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-variant)] text-[var(--primary)]">
                        <CreditCard className="h-6 w-6" />
                      </span>
                      <div className="min-w-0">
                        <h2 className="text-base font-extrabold text-[var(--on-surface)] lg:text-lg">
                          6. تنظيم مستمسكات
                        </h2>
                        <p className="mt-0.5 text-xs text-[var(--on-surface-variant)]">
                          تجميع البطاقات والمستمسكات في ورقة A4 جاهزة للطباعة
                        </p>
                      </div>
                    </div>
                    <ChevronDown
                      className={`h-5 w-5 shrink-0 text-[var(--on-surface-variant)] transition-transform duration-200 ${
                        expandedSections.idDocs ? 'rotate-180 text-[var(--primary)]' : ''
                      }`}
                    />
                  </button>

                  {expandedSections.idDocs && (
                    <div className="border-t border-[var(--outline-subtle)] p-4 sm:p-5">
                      <DocumentsOrganizer
                        cameraGranted={cameraGranted}
                        onOpenPermissions={() => setPermissionsModalOpen(true)}
                        onShare={setShareTarget}
                        onNotify={showToast}
                      />
                    </div>
                  )}
                </section>
              </div>
            );
          })()}

          {/* VIEW 1B: All Files & Exams Tabs */}
          {!editingExamDoc && (activeTab === 'files' || activeTab === 'exams') && (
            <section className="space-y-4">
              {activeTab === 'exams' && (
                <div className="space-y-4 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-5">
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                    <div className="flex items-center gap-3.5">
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--primary)] text-[var(--on-primary)]">
                        <ClipboardList className="h-6 w-6" />
                      </span>
                      <div>
                        <h2 className="text-base font-bold">قوالب كتابة الأسئلة (٤ قوالب)</h2>
                        <p className="mt-0.5 text-xs text-[var(--on-surface-variant)]">
                          قوالب امتحانات جاهزة من الترويسة إلى التذييل، مع تصدير ومشاركة بصيغتي Word وPDF.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openNewDocModal('أسئلة امتحانات')}
                      className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-4 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-container)]"
                    >
                      <Plus className="h-4 w-4" />
                      <span>أسئلة نصية جديدة</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {EXAM_TEMPLATES.map((tpl, idx) => (
                      <article
                        key={tpl.id}
                        className="relative flex flex-col justify-between gap-2.5 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-low)] p-4 transition-colors hover:border-[var(--primary)]"
                      >
                        <button
                          type="button"
                          onClick={() => handleOpenNewExamTemplate(tpl.id, true)}
                          title={`تعديل ${tpl.name}`}
                          aria-label={`تعديل ${tpl.name}`}
                          className="absolute top-3 left-3 inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--outline-variant)] bg-[var(--surface-card)] text-[var(--primary)] shadow-sm transition-transform hover:scale-105 hover:bg-[var(--primary)] hover:text-[var(--on-primary)]"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenNewExamTemplate(tpl.id, false)}
                          className="flex-1 pl-11 text-right"
                        >
                          <h3 className="text-sm font-extrabold text-[var(--on-surface)]">
                            {idx + 1}. {tpl.name}
                          </h3>
                          <p className="mt-1.5 text-xs leading-relaxed text-[var(--on-surface-variant)]">
                            {tpl.description}
                          </p>
                        </button>
                        <div className="flex items-center justify-between border-t border-[var(--outline-subtle)] pt-2.5">
                          <span className="text-[11px] font-bold text-[var(--primary)]">
                            {tpl.badge}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleOpenNewExamTemplate(tpl.id, false)}
                            className="inline-flex min-h-[30px] items-center rounded-lg bg-[var(--primary)] px-3 text-[11px] font-bold text-[var(--on-primary)] hover:bg-[var(--primary-hover)]"
                          >
                            فتح القالب
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-baseline gap-2.5">
                  <h2 className="text-base font-bold lg:text-lg">
                    {activeTab === 'exams' ? 'أسئلة الامتحانات والقوالب المحفوظة' : 'ملفاتي المحفوظة'}
                  </h2>
                  <span className="font-mono-nums text-xs font-bold text-[var(--on-surface-variant)]">
                    {filteredDocuments.length}
                  </span>
                </div>

                {activeTab !== 'exams' && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPdfToolOpen('view')}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3.5 text-xs font-bold whitespace-nowrap text-[var(--primary)] hover:bg-[var(--surface-variant)]"
                    >
                      <BookOpen className="h-4 w-4" />
                      <span>قراءة PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openNewDocModal('ملازم ومذكرات')}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 text-xs font-bold whitespace-nowrap text-[var(--on-primary)] transition-colors hover:bg-[var(--primary-hover)] lg:hidden"
                    >
                      <Plus className="h-4 w-4" />
                      <span>ملف جديد</span>
                    </button>
                  </div>
                )}
              </div>

              {activeTab !== 'exams' && (
                <div
                  className="scrollbar-none flex items-center gap-2 overflow-x-auto pb-1"
                  role="tablist"
                  aria-label="تصنيف الملفات"
                >
                  {CATEGORY_TABS.map((cat) => {
                    const selected = categoryFilter === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => setCategoryFilter(cat)}
                        className={`min-h-[38px] rounded-lg border px-3.5 text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                          selected
                            ? 'border-[var(--primary)] bg-[var(--surface-variant)] text-[var(--primary)]'
                            : 'border-[var(--outline-variant)] bg-[var(--surface-card)] text-[var(--on-surface-variant)] hover:text-[var(--on-surface)]'
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
              )}

              {filteredDocuments.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-6 py-12 text-center">
                  <FolderOpen className="mb-3 h-9 w-9 text-[var(--on-surface-variant)] opacity-70" />
                  <p className="text-sm font-bold">لا توجد ملفات مطابقة</p>
                  <p className="mt-1 text-xs text-[var(--on-surface-variant)]">
                    جرّب تغيير كلمة البحث أو أضف ملفاً جديداً.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
                  {filteredDocuments.map((doc) => (
                    <article
                      key={doc.id}
                      className="relative flex flex-col justify-between gap-3 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-4 transition-colors hover:border-[var(--primary)]"
                    >
                      <button
                        type="button"
                        onClick={() => openEditDocModal(doc, true)}
                        title="تعديل"
                        aria-label={`تعديل ${doc.title}`}
                        className="absolute top-3 left-3 inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--outline-variant)] bg-[var(--surface-low)] text-[var(--primary)] shadow-sm transition-colors hover:bg-[var(--primary)] hover:text-[var(--on-primary)]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditDocModal(doc, false)}
                        className="flex items-start gap-3 pl-9 text-right"
                      >
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-variant)] text-[var(--primary)]">
                          <FileText className="h-5 w-5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <h3 className="line-clamp-2 text-sm font-bold leading-snug text-[var(--on-surface)]">
                            {doc.title}
                          </h3>
                          <p className="mt-1 text-xs text-[var(--on-surface-variant)]">
                            {doc.category} · <span className="font-mono-nums">{doc.typeLabel}</span>
                          </p>
                        </div>
                      </button>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--outline-subtle)] pt-3">
                        <span className="text-xs text-[var(--on-surface-variant)]">
                          {formatDateAr(doc.updatedAt)} · {doc.syncStatus === 'synced' ? 'متزامن' : 'محلي'}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleQuickPrintDoc(doc)}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[var(--surface-low)] px-2.5 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-variant)]"
                            title="طباعة / PDF"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            <span>طباعة</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setViewerTarget({ kind: 'document', doc })}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[var(--surface-low)] px-2.5 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-variant)]"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>A4</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditDocModal(doc)}
                            className="inline-flex min-h-[34px] items-center rounded-lg bg-[var(--surface-low)] px-2.5 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-variant)]"
                          >
                            تعديل
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* VIEW 2: Research List */}
          {!editingExamDoc && activeTab === 'research' && !editingResearch && (
            <div className="space-y-5">
              <section className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-5 sm:flex-row sm:items-center">
                <div className="flex items-center gap-3.5">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--tertiary-container)] text-[var(--on-tertiary-container)]">
                    <GraduationCap className="h-6 w-6" />
                  </span>
                  <div>
                    <h2 className="text-base font-bold">هيكل بحث — بناء وتنسيق البحوث الجامعية العراقية</h2>
                    <p className="mt-0.5 text-xs text-[var(--on-surface-variant)]">
                      غلاف رسمي بالشعار، صفحات تمهيدية (أ - د)، مدخل بحثي، متن هرمي (مبحث/مطلب/فرع)، خاتمة ومصادر مصنّفة.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 text-xs font-bold whitespace-nowrap text-[var(--on-primary)] transition-colors hover:bg-[var(--primary-hover)]">
                    <Upload className="h-4 w-4" />
                    <span>استيراد Word / PDF</span>
                    <input
                      type="file"
                      accept=".docx,.doc,.pdf,.txt,application/pdf"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleImportWord(file);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={handleCreateResearch}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-4 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-container)]"
                  >
                    <Plus className="h-4 w-4" />
                    <span>إنشاء بحث جديد</span>
                  </button>
                </div>
              </section>

              <div className="flex items-baseline gap-2.5">
                <h3 className="text-base font-bold">أبحاثي الجامعية</h3>
                <span className="font-mono-nums text-xs font-bold text-[var(--on-surface-variant)]">
                  {filteredResearches.length}
                </span>
              </div>

              {filteredResearches.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-6 py-14 text-center">
                  <GraduationCap className="mb-3 h-10 w-10 text-[var(--on-surface-variant)] opacity-70" />
                  <p className="text-sm font-bold">لا توجد بحوث جامعية بعد</p>
                  <p className="mt-1 text-xs text-[var(--on-surface-variant)]">
                    ارفع ملف وورد (.docx) لتنسيقه تلقائياً أو أنشئ بحثاً جديداً.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                  {filteredResearches.map((res) => (
                    <article
                      key={res.id}
                      className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-4 transition-colors hover:border-[var(--primary)]"
                    >
                      <button
                        type="button"
                        onClick={() => setEditingResearch(res)}
                        className="flex items-start gap-3 text-right"
                      >
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--tertiary-container)] text-[var(--on-tertiary-container)]">
                          <GraduationCap className="h-5 w-5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <h4 className="line-clamp-2 text-sm font-bold leading-snug">
                            {res.title}
                          </h4>
                          <p className="mt-1 text-xs text-[var(--on-surface-variant)]">
                            {res.author || 'باحث غير محدد'} · {res.supervisor || 'بدون مشرف'}
                          </p>
                          <p className="mt-1 text-xs text-[var(--on-surface-variant)]">
                            <span className="font-mono-nums">{res.sections.length}</span> فصول ·{' '}
                            <span className="font-mono-nums">{estimateResearchPageCount(res)}</span> صفحات A4 ·{' '}
                            {formatDateAr(res.updatedAt)}
                          </p>
                        </div>
                      </button>

                      <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-[var(--outline-subtle)] pt-3">
                        <button
                          type="button"
                          onClick={() => handleQuickPrintResearch(res)}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[var(--surface-low)] px-2.5 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-variant)]"
                          title="طباعة / PDF"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          <span>طباعة</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setViewerTarget({ kind: 'research', paper: res })}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[var(--surface-low)] px-3 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-variant)]"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>معاينة A4</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingResearch(res)}
                          className="inline-flex min-h-[34px] items-center rounded-lg bg-[var(--primary)] px-3 text-xs font-bold whitespace-nowrap text-[var(--on-primary)]"
                        >
                          تحرير
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* VIEW 3: Research Editor */}
          {!editingExamDoc && activeTab === 'research' && editingResearch && (
            <ResearchEditor
              paper={editingResearch}
              onChange={setEditingResearch}
              onBack={() => setEditingResearch(null)}
              onSave={handleSaveResearch}
              onDelete={handleDeleteResearch}
              onPreviewA4={(paper) => setViewerTarget({ kind: 'research', paper })}
              onPrintResearch={handleQuickPrintResearch}
              onShare={setShareTarget}
              onNotify={showToast}
            />
          )}

          {/* VIEW 4: Cloud & Settings */}
          {!editingExamDoc && activeTab === 'settings' && (
            <SettingsView
              settings={settings}
              googleUser={googleUser}
              authReady={authReady}
              documentsCount={documents.length}
              researchesCount={researches.length}
              pendingCount={pendingCount}
              isSigningIn={isSigningIn}
              isSyncing={isSyncing}
              authError={authError}
              onClearAuthError={() => setAuthError(null)}
              onGoogleSignIn={handleGoogleSignIn}
              onGoogleSignOut={handleGoogleSignOut}
              onSyncNow={handleSyncCloud}
              onRestoreFromCloud={handleRestoreFromCloud}
              onExportBackup={handleExportBackup}
              onImportBackup={handleImportBackup}
              onSetTheme={handleSetTheme}
              permissionsState={permissionsState}
              onUpdatePermission={handleUpdateSinglePermission}
              onOpenPermissionsModal={() => setPermissionsModalOpen(true)}
            />
          )}
        </main>

        {/* Bottom Notice Bar */}
        <footer
          role="contentinfo"
          className="no-print fixed inset-x-0 bottom-0 z-20 border-t border-[var(--outline-variant)] bg-[var(--surface-card)]/95 px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-md shadow-[0_-4px_20px_-8px_rgba(19,34,32,0.12)]"
        >
          <p className="mx-auto flex max-w-6xl items-center justify-center gap-2 text-center text-xs font-bold text-[var(--on-surface-variant)]">
            <span
              className="inline-block h-2 w-2 shrink-0 rounded-full bg-[var(--accent)]"
              aria-hidden="true"
            />
            <span>نسخة مؤقتة لغرض الفائدة... بإنتظار التحديث النهائي</span>
          </p>
        </footer>

        {/* Document Create/Edit Modal */}
        <DocumentModal
          open={docModalOpen}
          initialDoc={editingDoc}
          defaultCategory={docDefaultCategory}
          onClose={() => setDocModalOpen(false)}
          onSave={handleSaveDoc}
          onDelete={handleDeleteDoc}
          onPreviewA4={(doc) => setViewerTarget({ kind: 'document', doc })}
          onPrintDoc={handleQuickPrintDoc}
          onShare={setShareTarget}
        />

        {/* Fullscreen A4 Viewer */}
        {viewerTarget && (
          <A4Viewer
            target={viewerTarget}
            onClose={() => setViewerTarget(null)}
            onEdit={() => {
              const target = viewerTarget;
              setViewerTarget(null);
              if (target.kind === 'document') {
                openEditDocModal(target.doc, true);
              } else {
                setActiveTab('research');
                setEditingResearch(target.paper);
              }
            }}
            onPrintPages={setPrintPages}
            onShare={setShareTarget}
          />
        )}

        {/* PDF Tools Modals */}
        <PdfViewerModal
          open={pdfToolOpen === 'view'}
          initialFile={pendingPdfFile}
          onConsumeInitialFile={() => setPendingPdfFile(null)}
          documents={documents}
          onClose={() => setPdfToolOpen(null)}
          onPreviewDocumentA4={(doc) => setViewerTarget({ kind: 'document', doc })}
          onPrintDocument={handleQuickPrintDoc}
          onSaveExtractedAsDocument={handleSavePdfTextAsDoc}
          onImportPdfAsResearch={handleImportWord}
          onShare={setShareTarget}
          onNotify={showToast}
        />

        <PdfDesignerModal
          open={pdfToolOpen === 'design'}
          onClose={() => setPdfToolOpen(null)}
          onSaveToLibrary={handleSaveDoc}
          onPrintDesignedPages={setPrintPages}
          onShare={setShareTarget}
          onNotify={showToast}
        />

        <PdfEditorModal
          open={pdfToolOpen === 'edit'}
          onClose={() => setPdfToolOpen(null)}
          onShare={setShareTarget}
          onNotify={showToast}
        />

        {/* Document Scanner Modal */}
        <ScannerModal
          open={scannerOpen}
          cameraGranted={cameraGranted}
          onOpenPermissions={() => setPermissionsModalOpen(true)}
          onClose={() => setScannerOpen(false)}
          onShare={setShareTarget}
          onOpenInPdfReader={(file) => {
            setPendingPdfFile(file);
            setPdfToolOpen('view');
          }}
          onNotify={showToast}
        />

        {/* Minimal Upload-Only Modal for Handouts (PDF / Word) */}
        {handoutUploadOpen && (
          <div
            className="no-print fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4"
            role="dialog"
            aria-modal="true"
            aria-label="إضافة ملزمة"
            onClick={(e) => {
              if (e.target === e.currentTarget && !handoutUploading) setHandoutUploadOpen(false);
            }}
          >
            <div className="relative flex w-full max-w-xs flex-col items-center justify-center rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-6 pb-8 pt-14 shadow-2xl">
              <button
                type="button"
                disabled={handoutUploading}
                onClick={() => setHandoutUploadOpen(false)}
                aria-label="رجوع"
                title="رجوع"
                className="absolute right-3 top-3 inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-[var(--surface-low)] px-2.5 text-xs font-extrabold text-[var(--on-surface)] transition-colors hover:bg-[var(--surface-container)] disabled:opacity-50"
              >
                <ArrowRight className="h-4 w-4" />
                <span>رجوع</span>
              </button>

              <label
                className={`inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl bg-[var(--primary)] px-6 text-sm font-extrabold text-[var(--on-primary)] shadow-md transition-colors hover:bg-[var(--primary-hover)] ${
                  handoutUploading ? 'pointer-events-none opacity-60' : ''
                }`}
              >
                <Upload className="h-5 w-5" />
                <span>{handoutUploading ? 'جاري التحميل...' : 'تحميل'}</span>
                <input
                  type="file"
                  accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleUploadHandoutFile(file);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>
        )}

        {/* Real File Share Sheet (PDF / Word / TXT) */}
        <ShareFileModal
          target={shareTarget}
          contactsGranted={contactsGranted}
          nfcGranted={nfcGranted}
          onOpenPermissions={() => setPermissionsModalOpen(true)}
          onClose={() => setShareTarget(null)}
          onPrintPages={triggerPrintPages}
          onNotify={showToast}
        />

        {/* One-time Startup & Editable App Permissions Modal */}
        <PermissionsModal
          open={(ready && !permissionsState.hasPrompted) || permissionsModalOpen}
          isFirstRun={!permissionsState.hasPrompted}
          state={permissionsState}
          onSave={handleSavePermissions}
          onClose={permissionsState.hasPrompted ? () => setPermissionsModalOpen(false) : undefined}
        />

        {/* Confirmation Modal for Firebase overwrite / restore */}
        {confirmAction && (
          <div
            className="no-print fixed inset-0 z-[55] flex items-center justify-center bg-black/55 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-action-title"
          >
            <div className="w-full max-w-md space-y-4 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-5 text-[var(--on-surface)] shadow-2xl">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  aria-label="رجوع"
                  title="رجوع"
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl bg-[var(--surface-low)] px-2.5 text-xs font-extrabold text-[var(--on-surface)] transition-colors hover:bg-[var(--surface-container)]"
                >
                  <ArrowRight className="h-4 w-4" />
                  <span>رجوع</span>
                </button>
                <h3 id="confirm-action-title" className="text-base font-extrabold">
                  {confirmAction.title}
                </h3>
              </div>
              <p className="text-sm leading-relaxed text-[var(--on-surface-variant)]">
                {confirmAction.message}
              </p>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  className="inline-flex min-h-[40px] items-center rounded-xl border border-[var(--outline-variant)] px-4 text-xs font-bold hover:bg-[var(--surface-low)]"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const action = confirmAction.onConfirm;
                    setConfirmAction(null);
                    await action();
                  }}
                  className="inline-flex min-h-[40px] items-center rounded-xl bg-[var(--primary)] px-4 text-xs font-bold text-[var(--on-primary)] hover:bg-[var(--primary-hover)]"
                >
                  {confirmAction.confirmLabel}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* App Update Modal */}
        <UpdateModal
          open={updateModalOpen}
          result={updateCheckResult}
          isUpdating={isApplyingUpdate}
          isNativeAndroid={isCapacitorNative()}
          onClose={() => {
            if (!isApplyingUpdate) setUpdateModalOpen(false);
          }}
          onUpdateNow={() => void handleUpdateNow()}
        />

        {/* Toast Notification */}
        {toastMsg && (
          <div
            role="status"
            aria-live="polite"
            className="no-print fixed bottom-20 left-1/2 z-[60] max-w-[90vw] -translate-x-1/2 whitespace-nowrap rounded-full bg-[var(--inverse-surface)] px-4 py-2.5 text-xs font-bold text-[var(--inverse-on-surface)] shadow-xl lg:bottom-6"
          >
            {toastMsg}
          </div>
        )}
      </div>

      {/* Hidden A4 Print Area */}
      <div id="print-area" aria-hidden="true">
        {printPages.map((page) => (
          <A4SheetRenderer key={`print_${page.kind}_${page.pageNumber}`} page={page} />
        ))}
      </div>
    </>
  );
}
