import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  BookOpen,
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
  Minus,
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
  Wifi,
  WifiOff,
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
  clearOfflineSyncQueue,
  enqueueOfflineOperation,
  loadCachedAuthProfile,
  loadOfflineSyncQueue,
  markQueueFailed,
  markQueueSyncing,
  saveCachedAuthProfile,
  type OfflineQueueItem,
} from './lib/offlineSyncQueue';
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
  const [authReady, setAuthReady] = useState(() => {
    if (typeof navigator !== 'undefined' && !navigator.onLine && loadCachedAuthProfile()) {
      return true;
    }
    return false;
  });
  const [googleUser, setGoogleUser] = useState<GoogleAccountProfile | null>(() =>
    loadCachedAuthProfile()
  );
  const [syncQueue, setSyncQueue] = useState<OfflineQueueItem[]>(() => loadOfflineSyncQueue());
  const [authError, setAuthError] = useState<string | null>(null);
  const autoSyncEnabled = settings.autoSyncEnabled !== false;
  const documentsRef = useRef<StudyDocument[]>(documents);
  const researchesRef = useRef<ResearchPaper[]>(researches);
  const googleUserRef = useRef<GoogleAccountProfile | null>(googleUser);
  const isOnlineRef = useRef<boolean>(isOnline);
  const autoSyncEnabledRef = useRef<boolean>(autoSyncEnabled);
  const isSyncingRef = useRef<boolean>(isSyncing);
  const autoSyncRunningRef = useRef<boolean>(false);
  const autoSyncTimerRef = useRef<number | null>(null);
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

  // Collapsible floating horizontal navigation dock state (closed -> downward arrow, open -> minus button)
  const [horizontalNavOpen, setHorizontalNavOpen] = useState(false);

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
  const accountsGrantedRef = useRef<boolean>(accountsGranted);

  useEffect(() => {
    documentsRef.current = documents;
  }, [documents]);
  useEffect(() => {
    researchesRef.current = researches;
  }, [researches]);
  useEffect(() => {
    googleUserRef.current = googleUser;
  }, [googleUser]);
  useEffect(() => {
    isOnlineRef.current = isOnline;
  }, [isOnline]);
  useEffect(() => {
    autoSyncEnabledRef.current = autoSyncEnabled;
  }, [autoSyncEnabled]);
  useEffect(() => {
    accountsGrantedRef.current = accountsGranted;
  }, [accountsGranted]);
  useEffect(() => {
    isSyncingRef.current = isSyncing;
  }, [isSyncing]);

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
    setExpandedSections((prev) => {
      const willOpen = !prev[key];
      if (key === 'pdf' || key === 'idDocs') {
        return {
          ...prev,
          pdf: key === 'pdf' ? willOpen : false,
          idDocs: key === 'idDocs' ? willOpen : false,
        };
      }
      return { ...prev, [key]: willOpen };
    });
  };

  const toggleHorizontalSection = (
    key: 'exams' | 'grades' | 'notes' | 'research'
  ) => {
    setExpandedSections((prev) => {
      const willOpen = !prev[key];
      return {
        ...prev,
        exams: key === 'exams' ? willOpen : false,
        grades: key === 'grades' ? willOpen : false,
        notes: key === 'notes' ? willOpen : false,
        research: key === 'research' ? willOpen : false,
      };
    });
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
      setSyncQueue(enqueueOfflineOperation('document', newDoc.id, 'upsert'));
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

  // Check version.json silently on app open when online (and clean ?_updated param after reload)
  useEffect(() => {
    clearUpdateQueryParam();
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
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
    const goOnline = () => {
      isOnlineRef.current = true;
      setIsOnline(true);
    };
    const goOffline = () => {
      isOnlineRef.current = false;
      setIsOnline(false);
    };
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  // Subscribe to Firebase Auth state (with offline cached profile continuity) & finish redirect sign-in
  useEffect(() => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const cached = loadCachedAuthProfile();
      if (cached) {
        setGoogleUser(cached);
        setAuthReady(true);
      }
    }

    const unsubscribe = subscribeToFirebaseAuth((_user, profile) => {
      if (profile) {
        saveCachedAuthProfile(profile);
        setGoogleUser(profile);
        setAuthReady(true);
        setAuthError(null);
      } else if (typeof navigator === 'undefined' || navigator.onLine) {
        saveCachedAuthProfile(null);
        setGoogleUser(null);
        setAuthReady(true);
      } else {
        // Offline: keep cached profile so previously signed-in users enter local data immediately
        const cached = loadCachedAuthProfile();
        setGoogleUser(cached);
        setAuthReady(true);
      }
    });

    if (typeof navigator === 'undefined' || navigator.onLine) {
      void resolveFirebaseRedirectResult()
        .then((profile) => {
          if (profile) {
            saveCachedAuthProfile(profile);
            setGoogleUser(profile);
            setAuthError(null);
            showToast(`مرحباً ${profile.name} — تم ربط حساب Google بـ Firebase.`);
          }
        })
        .catch((err) => {
          if (typeof navigator !== 'undefined' && !navigator.onLine) return;
          const msg = formatFirebaseErrorAr(err);
          setAuthError(msg);
          showToast(msg);
        });
    }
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
          setSyncQueue(enqueueOfflineOperation('research', parsed.id, 'upsert'));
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
      setSyncQueue(enqueueOfflineOperation('document', doc.id, 'upsert'));
      setDocuments((prev) => [doc, ...prev]);
      showToast('تم استلام المحتوى المشارك وحفظه في مكتبتك.');
    });
    window.history.replaceState({}, document.title, window.location.pathname);
  }, [ready, showToast]);

  const pendingCount = useMemo(() => {
    const d = documents.filter((x) => x.syncStatus === 'pending').length;
    const r = researches.filter((x) => x.syncStatus === 'pending').length;
    return Math.max(d + r, syncQueue.length);
  }, [documents, researches, syncQueue.length]);

  const statusText = useMemo(() => {
    if (!ready) return 'جاري التحميل...';
    if (isSyncing) return 'جارٍ المزامنة...';
    if (!isOnline) return 'وضع بدون إنترنت (تُحفَظ البيانات محلياً)';
    if (!authReady) return 'متصل بالإنترنت';
    if (!googleUser) return 'متصل بالإنترنت (محفوظ محلياً)';
    if (pendingCount > 0) return `بانتظار المزامنة (${pendingCount})`;
    return 'متصل بالإنترنت';
  }, [ready, isSyncing, isOnline, authReady, googleUser, pendingCount]);

  // Silent background sync runner triggered on browser `online` event and after local mutations
  const runAutoSync = useCallback(async () => {
    if (
      !ready ||
      autoSyncRunningRef.current ||
      isSyncingRef.current ||
      !isOnlineRef.current ||
      !autoSyncEnabledRef.current ||
      !accountsGrantedRef.current ||
      !googleUserRef.current
    ) {
      return;
    }

    const currentQueue = loadOfflineSyncQueue();
    const currentDocs = documentsRef.current;
    const currentRes = researchesRef.current;
    const hasPendingItems =
      currentQueue.length > 0 ||
      currentDocs.some((x) => x.syncStatus === 'pending') ||
      currentRes.some((x) => x.syncStatus === 'pending');

    if (!hasPendingItems) return;

    autoSyncRunningRef.current = true;
    setIsSyncing(true);
    setSyncQueue(markQueueSyncing());
    try {
      const { syncedAt } = await syncAllToFirestore(
        googleUserRef.current,
        currentDocs,
        currentRes
      );
      const synced = await markAllSynced(currentDocs, currentRes, syncedAt);
      setDocuments(synced.documents);
      setResearches(synced.researches);
      setSettings((prev) => ({ ...prev, lastSyncedAt: syncedAt }));
      setSyncQueue(clearOfflineSyncQueue());
      showToast('تمت مزامنة التغييرات المحلية تلقائياً مع Firebase.');
    } catch (err) {
      setSyncQueue(markQueueFailed(formatFirebaseErrorAr(err)));
    } finally {
      autoSyncRunningRef.current = false;
      setIsSyncing(false);
    }
  }, [ready, showToast]);

  // Trigger auto-sync whenever the browser regains connectivity
  useEffect(() => {
    if (!ready || !isOnline || !autoSyncEnabled || !googleUser || !accountsGranted) return;
    if (syncQueue.length === 0 && pendingCount === 0) return;
    if (autoSyncTimerRef.current) window.clearTimeout(autoSyncTimerRef.current);
    autoSyncTimerRef.current = window.setTimeout(() => {
      void runAutoSync();
    }, 1800);
    return () => {
      if (autoSyncTimerRef.current) window.clearTimeout(autoSyncTimerRef.current);
    };
  }, [ready, isOnline, autoSyncEnabled, googleUser, accountsGranted, syncQueue.length, pendingCount, runAutoSync]);

  const handleToggleAutoSync = async (enabled: boolean) => {
    const next: AppSettings = { ...settings, autoSyncEnabled: enabled };
    setSettings(next);
    await saveSettings(next).catch(() => {});
    showToast(
      enabled
        ? 'تم تفعيل المزامنة التلقائية عند الاتصال بالإنترنت.'
        : 'تم إيقاف المزامنة التلقائية — ستُحفَظ التغييرات محلياً فقط.'
    );
  };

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
      saveCachedAuthProfile(profile);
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
    saveCachedAuthProfile(null);
    try {
      if (isOnline) {
        await signOutFirebase();
      }
      setGoogleUser(null);
      showToast('تم تسجيل الخروج من حساب Google.');
    } catch (err) {
      setGoogleUser(null);
      const msg = formatFirebaseErrorAr(err);
      setAuthError(msg);
      showToast(msg);
    }
  };

  const executeCloudUpload = async (profile: GoogleAccountProfile) => {
    setIsSyncing(true);
    setSyncQueue(markQueueSyncing());
    try {
      const { syncedAt } = await syncAllToFirestore(profile, documents, researches);
      const synced = await markAllSynced(documents, researches, syncedAt);
      setDocuments(synced.documents);
      setResearches(synced.researches);
      setSettings((prev) => ({ ...prev, lastSyncedAt: syncedAt }));
      setSyncQueue(clearOfflineSyncQueue());
      showToast('تمت المزامنة وحفظ جميع ملفاتك وبحوثك على Firebase بنجاح.');
    } catch (err) {
      const msg = formatFirebaseErrorAr(err);
      setSyncQueue(markQueueFailed(msg));
      showToast(msg);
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
            setSyncQueue(clearOfflineSyncQueue());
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
    setSyncQueue(enqueueOfflineOperation('document', doc.id, 'upsert'));
    setDocuments((prev) => {
      const exists = prev.some((d) => d.id === doc.id);
      const next = exists ? prev.map((d) => (d.id === doc.id ? doc : d)) : [doc, ...prev];
      return [...next].sort((a, b) => b.updatedAt - a.updatedAt);
    });
    setDocModalOpen(false);
    showToast(isOnline ? 'تم حفظ الملف محلياً.' : 'تم الحفظ محلياً (بانتظار المزامنة عند الاتصال).');
  };

  const handleSaveExamDoc = async (doc: StudyDocument) => {
    await saveDocument(doc);
    setSyncQueue(enqueueOfflineOperation('document', doc.id, 'upsert'));
    setDocuments((prev) => {
      const exists = prev.some((d) => d.id === doc.id);
      const next = exists ? prev.map((d) => (d.id === doc.id ? doc : d)) : [doc, ...prev];
      return [...next].sort((a, b) => b.updatedAt - a.updatedAt);
    });
    setEditingExamDoc(doc);
    showToast(
      isOnline
        ? 'تم حفظ قالب الأسئلة محلياً بنجاح.'
        : 'تم حفظ قالب الأسئلة محلياً (بانتظار المزامنة عند الاتصال).'
    );
  };

  const handleDeleteDoc = async (id: string) => {
    await deleteDocument(id);
    await deleteHandoutBinary(id);
    setSyncQueue(enqueueOfflineOperation('document', id, 'delete'));
    setDocuments((prev) => prev.filter((d) => d.id !== id));
    setDocModalOpen(false);
    showToast('تم حذف الملف.');
  };

  const handleDeleteExamDoc = async (id: string) => {
    await deleteDocument(id);
    setSyncQueue(enqueueOfflineOperation('document', id, 'delete'));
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
    setSyncQueue(enqueueOfflineOperation('document', doc.id, 'upsert'));
    setDocuments((prev) => [doc, ...prev]);
    showToast('تم حفظ النص المستخرج كمستند جديد في مكتبتك.');
  };

  const handleImportWord = async (file: File) => {
    try {
      const parsed = ensureIraqiResearch(await importResearchFile(file));
      await saveResearch(parsed);
      setSyncQueue(enqueueOfflineOperation('research', parsed.id, 'upsert'));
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
      setSyncQueue(enqueueOfflineOperation('research', updated.id, 'upsert'));
      setResearches((prev) => {
        const exists = prev.some((r) => r.id === updated.id);
        const next = exists ? prev.map((r) => (r.id === updated.id ? updated : r)) : [updated, ...prev];
        return [...next].sort((a, b) => b.updatedAt - a.updatedAt);
      });
      if (!silent) {
        setEditingResearch(updated);
        showToast(
          isOnlineRef.current
            ? 'تم حفظ البحث الجامعي محلياً.'
            : 'تم حفظ البحث محلياً (بانتظار المزامنة عند الاتصال).'
        );
      }
    },
    [showToast]
  );

  const handleDeleteResearch = async (id: string) => {
    await deleteResearch(id);
    setSyncQueue(enqueueOfflineOperation('research', id, 'delete'));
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
      next.documents.forEach((d) => enqueueOfflineOperation('document', d.id, 'upsert'));
      next.researches.forEach((r) => enqueueOfflineOperation('research', r.id, 'upsert'));
      setSyncQueue(loadOfflineSyncQueue());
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
      <div
        className={`app-root flex min-h-screen flex-col text-[var(--on-surface)] ${
          horizontalNavOpen ? 'pb-32' : 'pb-24'
        }`}
      >
        {/* Top Bar: 52px gradient rounded-18px logo + bold split name + subtitle, and 46px circular white icon buttons */}
        <header className="sticky top-0 z-20 bg-[var(--surface)]/80 backdrop-blur-lg">
          <div className="mx-auto flex max-w-[560px] items-center justify-between gap-3 px-[18px] py-3.5">
            {/* Brand Lockup */}
            <button
              type="button"
              onClick={() => handleSelectNav('home')}
              className="klt-press flex min-w-0 items-center gap-3 text-right"
            >
              <span
                className="klt-grad-primary flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-[18px] text-[24px] font-black text-white shadow-[0_10px_24px_rgba(11,107,91,0.28)]"
                aria-hidden="true"
              >
                ك
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[22px] font-black leading-tight tracking-tight text-[var(--on-surface)]">
                  كلـ<span className="text-[var(--primary)]">مات</span>
                </span>
                <span className="mt-0.5 block truncate text-[11px] font-medium text-[var(--on-surface-variant)]">
                  منظم الملفات والبحوث
                </span>
              </span>
            </button>

            {/* Opposite circular white 46px icon buttons */}
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                aria-label="الماسح الضوئي (سكنر)"
                title="سكنر المستندات"
                className="klt-icon-btn inline-flex h-[46px] w-[46px] items-center justify-center text-[var(--primary)]"
              >
                <ScanLine className="h-[20px] w-[20px]" strokeWidth={1.9} />
              </button>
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
                className={`klt-icon-btn relative inline-flex h-[46px] w-[46px] items-center justify-center ${
                  sideMenuOpen
                    ? '!bg-[var(--pill-dark)] text-[var(--pill-dark-ink)]'
                    : 'text-[var(--on-surface)]'
                }`}
              >
                <Menu className="h-[20px] w-[20px]" strokeWidth={1.9} />
                {(updateAvailable || (pendingCount > 0 && googleUser && accountsGranted)) && !sideMenuOpen && (
                  <span
                    className="absolute right-2.5 top-2.5 h-2.5 w-2.5 rounded-full bg-[var(--accent)] ring-2 ring-[var(--surface-card)]"
                    aria-hidden="true"
                  />
                )}
              </button>
            </div>
          </div>
        </header>

        {/* Side Drawer Menu */}
        {sideMenuOpen && (
          <div
            className="no-print fixed inset-0 z-50 flex justify-end bg-[#061613]/45 backdrop-blur-[3px]"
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
              className="flex h-full w-[300px] max-w-[85vw] flex-col rounded-r-[28px] bg-[var(--surface-card)] p-5 text-[var(--on-surface)] shadow-2xl"
            >
              {/* Drawer Header */}
              <div className="mb-5 flex items-center justify-between border-b border-[var(--outline-subtle)] pb-4">
                <div className="flex items-center gap-2.5">
                  <img
                    src="/icon.png"
                    alt="شعار تطبيق كلمات"
                    width={38}
                    height={38}
                    className="h-9 w-9 rounded-full object-contain shadow-xs"
                  />
                  <div>
                    <span className="block text-base font-black leading-tight">
                      كلـ<span className="text-[var(--primary)]">مات</span>
                    </span>
                    <span className="block text-[10px] font-medium text-[var(--on-surface-variant)]">
                      القائمة السريعة
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSideMenuOpen(false)}
                  aria-label="رجوع"
                  title="رجوع"
                  className="klt-press inline-flex min-h-[36px] items-center gap-1 rounded-full bg-[var(--surface-low)] px-3 text-xs font-bold text-[var(--on-surface)]"
                >
                  <ArrowRight className="h-4 w-4" strokeWidth={1.9} />
                  <span>رجوع</span>
                </button>
              </div>

              {/* Account Mini Card inside Drawer */}
              <div className="mb-4">
                {googleUser ? (
                  <button
                    type="button"
                    onClick={() => handleSelectNav('settings')}
                    className="klt-press flex w-full items-center gap-3 rounded-[20px] bg-[var(--surface-low)] p-3 text-right"
                  >
                    {googleUser.picture ? (
                      <img
                        src={googleUser.picture}
                        alt={googleUser.name}
                        referrerPolicy="no-referrer"
                        className="h-10 w-10 shrink-0 rounded-full object-cover"
                      />
                    ) : (
                      <span className="klt-grad-primary flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-black text-white">
                        {googleUser.name.slice(0, 1)}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-black">{googleUser.name}</p>
                      <p className="truncate text-[10px] text-[var(--on-surface-variant)]" dir="ltr">
                        {googleUser.email}
                      </p>
                    </div>
                  </button>
                ) : (
                  <div className={`${!accountsGranted && permissionsState.hasPrompted ? 'opacity-60' : ''}`}>
                    <GoogleSignInButton
                      disabled={isSigningIn}
                      label={
                        !accountsGranted && permissionsState.hasPrompted
                          ? 'إذن الحسابات مقفل'
                          : isSigningIn
                            ? 'جاري الدخول...'
                            : 'تسجيل الدخول بحساب Google'
                      }
                      onClick={() => {
                        setSideMenuOpen(false);
                        void handleGoogleSignIn();
                      }}
                    />
                  </div>
                )}
              </div>

              {/* Menu Items */}
              <div className="space-y-2.5 overflow-y-auto">
                <button
                  type="button"
                  onClick={() => handleSelectNav('settings')}
                  className={`klt-press flex w-full items-center gap-3 rounded-[20px] p-2.5 text-right text-sm font-bold ${
                    activeTab === 'settings'
                      ? 'bg-[var(--pill-dark)] text-[var(--pill-dark-ink)] shadow-sm'
                      : 'bg-[var(--surface-low)] text-[var(--on-surface)]'
                  }`}
                >
                  <span
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] ${
                      activeTab === 'settings'
                        ? 'bg-white/15 text-[var(--pill-dark-ink)]'
                        : 'bg-[var(--primary-soft)] text-[var(--primary)]'
                    }`}
                  >
                    <Settings className="h-5 w-5" strokeWidth={1.9} />
                  </span>
                  <span className="flex-1 text-[13px] font-black">الإعدادات والأذونات</span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleTheme}
                  className="klt-press flex w-full items-center justify-between gap-3 rounded-[20px] bg-[var(--surface-low)] p-2.5 text-right text-[var(--on-surface)]"
                  aria-label={
                    settings.theme === 'dark'
                      ? 'التبديل إلى الوضع النهاري'
                      : 'التبديل إلى الوضع الليلي'
                  }
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-[var(--status-amber-bg)] text-[var(--status-amber)]">
                      {settings.theme === 'dark' ? (
                        <Sun className="h-5 w-5" strokeWidth={1.9} />
                      ) : (
                        <Moon className="h-5 w-5" strokeWidth={1.9} />
                      )}
                    </span>
                    <div className="text-right">
                      <p className="text-[13px] font-black leading-snug">
                        {settings.theme === 'dark' ? 'الوضع النهاري' : 'الوضع الليلي'}
                      </p>
                      <p className="text-[11px] text-[var(--on-surface-variant)]">
                        {settings.theme === 'dark' ? 'مفعّل: الليلي' : 'مفعّل: النهاري'}
                      </p>
                    </div>
                  </div>
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                      settings.theme === 'dark' ? 'klt-grad-primary' : 'bg-[var(--outline-variant)]'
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
                  className={`klt-press flex w-full items-center gap-3 rounded-[20px] bg-[var(--surface-low)] p-2.5 text-right text-[var(--on-surface)] disabled:opacity-60 ${
                    !accountsGranted && permissionsState.hasPrompted ? 'opacity-60' : ''
                  }`}
                >
                  <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-[var(--status-blue-bg)] text-[var(--status-blue)]">
                    <RefreshCw className={`h-5 w-5 ${isSyncing ? 'animate-spin' : ''}`} strokeWidth={1.9} />
                    {pendingCount > 0 && googleUser && accountsGranted && (
                      <span
                        className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-[var(--accent)] ring-2 ring-[var(--surface-card)]"
                        aria-hidden="true"
                      />
                    )}
                  </span>
                  <div className="flex-1 text-right">
                    <p className="text-[13px] font-black leading-snug">المزامنة</p>
                    <p className="text-[11px] text-[var(--on-surface-variant)]">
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
                  className="klt-press flex w-full items-center gap-3 rounded-[20px] bg-[var(--surface-low)] p-2.5 text-right text-[var(--on-surface)]"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-[var(--status-green-bg)] text-[var(--status-green)]">
                    <Share2 className="h-5 w-5" strokeWidth={1.9} />
                  </span>
                  <div className="flex-1 text-right">
                    <p className="text-[13px] font-black leading-snug">مشاركة التطبيق</p>
                    <p className="text-[11px] text-[var(--on-surface-variant)]">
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
                  className={`klt-press flex w-full items-center gap-3 rounded-[20px] p-2.5 text-right ${
                    updateAvailable
                      ? 'bg-[var(--accent-soft)] text-[var(--on-surface)]'
                      : 'bg-[var(--surface-low)] text-[var(--on-surface)]'
                  }`}
                >
                  <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-[var(--accent-soft)] text-[var(--accent)]">
                    <RotateCw
                      className={`h-5 w-5 ${
                        isCheckingUpdate || isApplyingUpdate || updateAvailable ? 'animate-spin' : ''
                      }`}
                      strokeWidth={1.9}
                    />
                    {updateAvailable && (
                      <span
                        className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-[var(--status-red)] ring-2 ring-[var(--surface-card)]"
                        aria-hidden="true"
                      />
                    )}
                  </span>
                  <div className="flex-1 text-right">
                    <p className="text-[13px] font-black leading-snug">تحديث التطبيق</p>
                    <p className="text-[11px] text-[var(--on-surface-variant)]">
                      {updateAvailable ? 'يتوفر إصدار جديد' : 'فحص وجود تحديث جديد'}
                    </p>
                  </div>
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* Main Workspace — constrained to 560px with 18px horizontal padding */}
        <main className="mx-auto w-full max-w-[560px] flex-1 space-y-4 px-[18px] pt-1 pb-6">
          {/* Unobtrusive Connectivity & Sync Status Capsule */}
          <div className="no-print flex justify-center">
            <div
              role="status"
              aria-live="polite"
              className={`inline-flex max-w-full items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold shadow-xs transition-colors ${
                isSyncing
                  ? 'bg-[#E3EDF8] text-[#2B6CB0]'
                  : !isOnline
                    ? 'bg-[#FBF0D7] text-[#B97D10]'
                    : 'bg-[#DFF3E4] text-[#1C7A3D]'
              }`}
            >
              {isSyncing ? (
                <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin" strokeWidth={2.1} />
              ) : !isOnline ? (
                <WifiOff className="h-3.5 w-3.5 shrink-0" strokeWidth={2.1} />
              ) : (
                <Wifi className="h-3.5 w-3.5 shrink-0" strokeWidth={2.1} />
              )}
              <span className="truncate">
                {isSyncing
                  ? 'جارٍ المزامنة...'
                  : !isOnline
                    ? 'وضع بدون إنترنت (تُحفَظ البيانات محلياً)'
                    : 'متصل بالإنترنت'}
              </span>
              {!isSyncing && pendingCount > 0 && (
                <span className="font-mono-nums shrink-0 rounded-full bg-black/10 px-1.5 py-0.5 text-[10px] font-black leading-none">
                  بانتظار المزامنة: {pendingCount}
                </span>
              )}
            </div>
          </div>

          {/* Sub-header for non-home views */}
          {showSearchBar && activeTab !== 'home' && (
            <div className="klt-fade-up space-y-3">
              <div>
                <h1 className="text-[24px] font-black leading-tight text-[var(--on-surface)]">
                  {activeTab === 'files' && 'جميع الملفات'}
                  {activeTab === 'research' && 'البحوث الجامعية'}
                  {activeTab === 'exams' && 'نماذج الامتحانات'}
                </h1>
                <p className="mt-0.5 text-xs text-[var(--on-surface-variant)]">
                  {statusText} · <span className="font-mono-nums">{documents.length}</span> ملفات ·{' '}
                  <span className="font-mono-nums">{researches.length}</span> بحوث
                </p>
              </div>

              {/* Capsule white search with dark #10201C circular icon button */}
              <div className="klt-soft-shadow flex items-center gap-2 rounded-full bg-[var(--surface-card)] py-1.5 pr-4 pl-1.5">
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    activeTab === 'research'
                      ? 'ابحث في البحوث أو الباحث...'
                      : 'ابحث عن امتحان، سجل، أو ملزمة...'
                  }
                  className="min-w-0 flex-1 bg-transparent text-sm text-[var(--on-surface)] outline-none placeholder:text-[var(--on-surface-variant)]"
                />
                <span
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#10201C] text-white"
                  aria-hidden="true"
                >
                  <Search className="h-4 w-4" strokeWidth={1.9} />
                </span>
              </div>
            </div>
          )}

          {activeTab === 'settings' && !editingResearch && !editingExamDoc && (
            <div className="klt-fade-up">
              <h1 className="text-[24px] font-black leading-tight text-[var(--on-surface)]">
                الإعدادات والمزامنة
              </h1>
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

          {/* VIEW 1: Home */}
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

            // Real readiness / sync progress percentage for the hero ring
            const totalItems = documents.length + researches.length;
            const syncedItems =
              documents.filter((d) => d.syncStatus === 'synced').length +
              researches.filter((r) => r.syncStatus === 'synced').length;
            const ringPct =
              totalItems === 0
                ? 100
                : googleUser && accountsGranted
                  ? Math.round((syncedItems / totalItems) * 100)
                  : 100;
            const ringRadius = 32;
            const ringCirc = 2 * Math.PI * ringRadius;
            const ringOffset = ringCirc - (ringPct / 100) * ringCirc;

            const renderDocCard = (doc: StudyDocument) => (
              <article
                key={doc.id}
                className="klt-card klt-press rounded-[24px] p-3.5"
              >
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => openEditDocModal(doc, false)}
                    className="flex min-w-0 flex-1 items-start gap-3 text-right"
                  >
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[16px] bg-[var(--status-blue-bg)] text-[var(--status-blue)]">
                      <FileText className="h-5 w-5" strokeWidth={1.9} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="line-clamp-1 text-sm font-black leading-snug text-[var(--on-surface)]">
                        {doc.title}
                      </h3>
                      <p className="mt-0.5 text-[11px] text-[var(--on-surface-variant)]">
                        {formatDateAr(doc.updatedAt)} · <span className="font-mono-nums">{doc.typeLabel}</span>
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            doc.syncStatus === 'synced'
                              ? 'bg-[var(--status-green-bg)] text-[var(--status-green)]'
                              : 'bg-[var(--status-blue-bg)] text-[var(--status-blue)]'
                          }`}
                        >
                          {doc.syncStatus === 'synced' ? 'متزامن' : 'محلي'}
                        </span>
                      </div>
                    </div>
                  </button>

                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditDocModal(doc, true)}
                      className="klt-press rounded-full bg-[var(--primary-soft)] px-3 py-1.5 text-[11px] font-black text-[var(--primary)]"
                    >
                      تعديل
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleQuickPrintDoc(doc)}
                        title="طباعة / PDF"
                        aria-label={`طباعة ${doc.title}`}
                        className="klt-press inline-flex h-7 w-7 items-center justify-center rounded-full bg-[var(--surface-low)] text-[var(--on-surface-variant)]"
                      >
                        <Printer className="h-3.5 w-3.5" strokeWidth={1.9} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewerTarget({ kind: 'document', doc })}
                        title="معاينة A4"
                        aria-label={`معاينة ${doc.title}`}
                        className="klt-press inline-flex h-7 w-7 items-center justify-center rounded-full bg-[var(--surface-low)] text-[var(--on-surface-variant)]"
                      >
                        <Eye className="h-3.5 w-3.5" strokeWidth={1.9} />
                      </button>
                    </div>
                  </div>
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
              <div className="klt-fade-up space-y-4">
                {/* HERO GLASS CARD — Turquoise Gradient + Warm Top Glow + Glass Corner Circle + Progress Ring */}
                <section className="klt-grad-primary klt-hero-glow relative overflow-hidden rounded-[32px] p-5 text-white shadow-[0_14px_34px_rgba(6,63,53,0.22)]">
                  <div className="relative z-10 flex items-center justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <h1 className="text-[22px] font-black leading-tight">
                        مكتبة كلمات
                      </h1>
                      <p className="mt-1.5 text-xs leading-relaxed text-white/80">
                        <span className="font-mono-nums font-bold text-white">{documents.length}</span> ملفات ·{' '}
                        <span className="font-mono-nums font-bold text-white">{researches.length}</span> بحوث جامعية
                      </p>
                      <p className="mt-1 text-[11px] font-medium text-white/75">
                        {googleUser && accountsGranted
                          ? pendingCount > 0
                            ? `${pendingCount} عناصر بانتظار المزامنة السحابية`
                            : 'جميع ملفاتك متزامنة وآمنة'
                          : 'محفوظة محلياً وجاهزة دون إنترنت'}
                      </p>
                    </div>

                    {/* Circular Progress Ring */}
                    <div className="relative flex h-[84px] w-[84px] shrink-0 items-center justify-center">
                      <svg className="h-full w-full -rotate-90" viewBox="0 0 84 84" aria-hidden="true">
                        <circle
                          cx="42"
                          cy="42"
                          r={ringRadius}
                          fill="none"
                          stroke="rgba(255,255,255,0.22)"
                          strokeWidth="10"
                        />
                        <circle
                          cx="42"
                          cy="42"
                          r={ringRadius}
                          fill="none"
                          stroke="#FFFFFF"
                          strokeWidth="10"
                          strokeLinecap="round"
                          strokeDasharray={ringCirc}
                          strokeDashoffset={ringOffset}
                          className="transition-all duration-500"
                        />
                      </svg>
                      <span className="font-mono-nums absolute text-base font-black text-white">
                        {ringPct}%
                      </span>
                    </div>
                  </div>

                  {/* Capsule Search Bar placed inside the Hero card below the progress ring */}
                  <div className="relative z-10 mt-4 flex items-center gap-2 rounded-full bg-white py-1.5 pr-4 pl-1.5 shadow-[0_6px_20px_rgba(6,22,19,0.16)]">
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="ابحث عن امتحان، سجل، بحث، أو ملزمة..."
                      className="min-w-0 flex-1 bg-transparent text-sm text-[#10201C] outline-none placeholder:text-[#6B7A74]"
                    />
                    <span
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#10201C] text-white"
                      aria-hidden="true"
                    >
                      <Search className="h-4 w-4" strokeWidth={1.9} />
                    </span>
                  </div>
                </section>

                {/* 4 HORIZONTAL ICON CARDS — matching icons instead of numbers, directly opening their panels below */}
                <section className="grid grid-cols-4 gap-2" aria-label="الأقسام الرئيسية">
                  {([
                    {
                      key: 'exams' as const,
                      label: 'الأسئلة',
                      icon: PenLine,
                      iconBg: 'bg-[var(--status-blue-bg)] text-[var(--status-blue)]',
                      isOpen: examsOpen,
                    },
                    {
                      key: 'grades' as const,
                      label: 'السجلات',
                      icon: ClipboardList,
                      iconBg: 'bg-[var(--status-green-bg)] text-[var(--status-green)]',
                      isOpen: gradesOpen,
                    },
                    {
                      key: 'notes' as const,
                      label: 'الملازم',
                      icon: BookOpen,
                      iconBg: 'bg-[var(--status-amber-bg)] text-[var(--status-amber)]',
                      isOpen: notesOpen,
                    },
                    {
                      key: 'research' as const,
                      label: 'البحوث',
                      icon: GraduationCap,
                      iconBg: 'bg-[var(--accent-soft)] text-[var(--accent)]',
                      isOpen: researchOpen,
                    },
                  ]).map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        aria-expanded={item.isOpen}
                        onClick={() => toggleHorizontalSection(item.key)}
                        className={`klt-press flex flex-col items-center gap-2 rounded-[22px] px-1.5 py-3 text-center transition-all ${
                          item.isOpen
                            ? 'klt-grad-primary text-white shadow-[0_10px_24px_rgba(11,107,91,0.28)]'
                            : 'klt-card text-[var(--on-surface)]'
                        }`}
                      >
                        <span
                          className={`flex h-11 w-11 items-center justify-center rounded-[14px] transition-colors ${
                            item.isOpen ? 'bg-white/20 text-white' : item.iconBg
                          }`}
                          aria-hidden="true"
                        >
                          <Icon className="h-5 w-5" strokeWidth={1.9} />
                        </span>
                        <span
                          className={`text-[11px] font-black whitespace-nowrap ${
                            item.isOpen ? 'text-white' : 'text-[var(--on-surface)]'
                          }`}
                        >
                          {item.label}
                        </span>
                      </button>
                    );
                  })}
                </section>

                {/* Active Panel moved from the matching vertical icon */}
                {examsOpen && (
                  <section className="klt-card klt-fade-up overflow-hidden rounded-[24px]">
                    <div className="flex items-center justify-between gap-3 p-4">
                      <div className="flex min-w-0 items-center gap-3.5">
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[15px] bg-[var(--status-blue-bg)] text-[var(--status-blue)]">
                          <PenLine className="h-5 w-5" strokeWidth={1.9} />
                        </span>
                        <div className="min-w-0">
                          <h2 className="text-[15px] font-black leading-snug text-[var(--on-surface)]">
                            كتابة الأسئلة والامتحانات
                          </h2>
                          <p className="mt-0.5 text-[11px] text-[var(--on-surface-variant)]">
                            4 قوالب جاهزة A4 · <span className="font-mono-nums">{examDocs.length}</span> نماذج
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleHorizontalSection('exams')}
                        aria-label="إغلاق الأسئلة"
                        className="klt-press inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--surface-low)] text-[var(--primary)]"
                      >
                        <Minus className="h-4 w-4" strokeWidth={2.2} />
                      </button>
                    </div>

                    <div className="space-y-3.5 border-t border-[var(--outline-subtle)] p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleOpenNewExamTemplate('arabic', false)}
                          className="klt-btn-primary inline-flex min-h-[40px] items-center gap-1.5 px-4 text-xs font-black whitespace-nowrap"
                        >
                          <ClipboardList className="h-4 w-4" strokeWidth={1.9} />
                          <span>قالب أسئلة جاهزة</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openNewDocModal('أسئلة امتحانات')}
                          className="klt-btn-secondary inline-flex min-h-[40px] items-center gap-1.5 px-3.5 text-xs font-bold whitespace-nowrap"
                        >
                          <Plus className="h-4 w-4" strokeWidth={1.9} />
                          <span>جديدة</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectNav('exams')}
                          className="klt-press rounded-full bg-[var(--primary-soft)] px-3 py-2 text-[11px] font-black text-[var(--primary)] whitespace-nowrap"
                        >
                          عرض القوالب
                        </button>
                      </div>

                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        {EXAM_TEMPLATES.map((tpl, idx) => (
                          <article
                            key={tpl.id}
                            className="relative flex flex-col justify-between gap-2 rounded-[20px] bg-[var(--surface-low)] p-3.5"
                          >
                            <button
                              type="button"
                              onClick={() => handleOpenNewExamTemplate(tpl.id, true)}
                              title={`تعديل ${tpl.name}`}
                              aria-label={`تعديل ${tpl.name}`}
                              className="klt-icon-btn absolute top-2.5 left-2.5 inline-flex h-8 w-8 items-center justify-center text-[var(--primary)]"
                            >
                              <Pencil className="h-3.5 w-3.5" strokeWidth={1.9} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenNewExamTemplate(tpl.id, false)}
                              className="pl-9 text-right"
                            >
                              <h3 className="text-xs font-black text-[var(--on-surface)]">
                                {idx + 1}. {tpl.name}
                              </h3>
                              <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[var(--on-surface-variant)]">
                                {tpl.description}
                              </p>
                              <span className="mt-2 inline-block rounded-full bg-[var(--primary-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--primary)]">
                                {tpl.badge}
                              </span>
                            </button>
                          </article>
                        ))}
                      </div>

                      {examDocs.length === 0 ? (
                        <div className="rounded-[20px] bg-[var(--surface-low)] px-4 py-5 text-center text-xs text-[var(--on-surface-variant)]">
                          لا توجد نماذج أسئلة مطابقة. اضغط «قالب أسئلة جاهزة» لإنشاء ورقة امتحان كاملة.
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {examDocs.slice(0, 6).map(renderDocCard)}
                        </div>
                      )}
                    </div>
                  </section>
                )}

                {gradesOpen && (
                  <section className="klt-card klt-fade-up overflow-hidden rounded-[24px]">
                    <div className="flex items-center justify-between gap-3 p-4">
                      <div className="flex min-w-0 items-center gap-3.5">
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[15px] bg-[var(--status-green-bg)] text-[var(--status-green)]">
                          <ClipboardList className="h-5 w-5" strokeWidth={1.9} />
                        </span>
                        <div className="min-w-0">
                          <h2 className="text-[15px] font-black leading-snug text-[var(--on-surface)]">
                            سجلات الطلاب والدرجات
                          </h2>
                          <p className="mt-0.5 text-[11px] text-[var(--on-surface-variant)]">
                            الحضور والشعب · <span className="font-mono-nums">{gradeDocs.length}</span> ملفات
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleHorizontalSection('grades')}
                        aria-label="إغلاق السجلات"
                        className="klt-press inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--surface-low)] text-[var(--primary)]"
                      >
                        <Minus className="h-4 w-4" strokeWidth={2.2} />
                      </button>
                    </div>
                    <div className="border-t border-[var(--outline-subtle)] p-3">
                      <AttendanceRegister onNotify={showToast} />
                    </div>
                  </section>
                )}

                {notesOpen && (
                  <section className="klt-card klt-fade-up overflow-visible rounded-[24px]">
                    <div className="flex items-center justify-between gap-3 p-4">
                      <div className="flex min-w-0 items-center gap-3.5">
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[15px] bg-[var(--status-amber-bg)] text-[var(--status-amber)]">
                          <BookOpen className="h-5 w-5" strokeWidth={1.9} />
                        </span>
                        <div className="min-w-0">
                          <h2 className="text-[15px] font-black leading-snug text-[var(--on-surface)]">
                            الملازم والمذكرات
                          </h2>
                          <p className="mt-0.5 text-[11px] text-[var(--on-surface-variant)]">
                            <span className="font-mono-nums">{noteDocs.length}</span> ملزمة محفوظة
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleHorizontalSection('notes')}
                        aria-label="إغلاق الملازم"
                        className="klt-press inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--surface-low)] text-[var(--primary)]"
                      >
                        <Minus className="h-4 w-4" strokeWidth={2.2} />
                      </button>
                    </div>

                    <div className="space-y-3.5 border-t border-[var(--outline-subtle)] p-4">
                      <button
                        type="button"
                        onClick={() => setHandoutUploadOpen(true)}
                        className="klt-btn-primary inline-flex min-h-[44px] w-full items-center justify-center gap-2 px-4 text-xs font-black"
                      >
                        <Plus className="h-4 w-4" strokeWidth={1.9} />
                        <span>إضافة ملزمة</span>
                      </button>

                      {noteDocs.length > 0 && (
                        <div className="overflow-visible rounded-[20px] bg-[var(--surface-low)]">
                          <table className="w-full border-collapse text-right text-sm">
                            <thead>
                              <tr className="border-b border-[var(--outline-subtle)] text-[11px] font-black text-[var(--on-surface-variant)]">
                                <th className="w-14 px-3 py-2.5 text-center">#</th>
                                <th className="px-2 py-2.5">عنوان الملزمة</th>
                                <th className="w-20 px-2 py-2.5 text-center">خيارات</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--outline-subtle)]">
                              {noteDocs.map((doc, idx) => {
                                const isMoving = movingNoteId === doc.id;
                                const isMenuOpen = noteMenuDocId === doc.id;
                                const orderedIds = noteDocs.map((d) => d.id);
                                return (
                                  <tr key={doc.id} className={isMoving ? 'bg-[var(--primary-soft)]/50' : ''}>
                                    <td className="px-3 py-3 text-center font-mono-nums text-xs font-black text-[var(--primary)]">
                                      {idx + 1}
                                    </td>
                                    <td className="px-2 py-3">
                                      <button
                                        type="button"
                                        onClick={() => void handleOpenHandoutDoc(doc)}
                                        className="w-full text-right text-xs font-bold text-[var(--on-surface)] hover:text-[var(--primary)]"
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
                                            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[var(--surface-card)] text-[var(--primary)] shadow-xs disabled:opacity-35"
                                          >
                                            <ArrowUp className="h-3.5 w-3.5" strokeWidth={1.9} />
                                          </button>
                                          <button
                                            type="button"
                                            disabled={idx === noteDocs.length - 1}
                                            onClick={() => moveNoteInOrder(orderedIds, doc.id, 1)}
                                            aria-label="تحريك لأسفل"
                                            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[var(--surface-card)] text-[var(--primary)] shadow-xs disabled:opacity-35"
                                          >
                                            <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.9} />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setMovingNoteId(null)}
                                            className="klt-grad-primary rounded-full px-2 py-1 text-[10px] font-bold text-white"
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
                                            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--on-surface-variant)] hover:bg-[var(--surface-card)]"
                                          >
                                            <MoreVertical className="h-4 w-4" strokeWidth={1.9} />
                                          </button>

                                          {isMenuOpen && (
                                            <div
                                              role="menu"
                                              className="klt-card absolute left-0 top-9 z-30 w-36 overflow-hidden rounded-[18px] py-1 text-right"
                                            >
                                              <button
                                                type="button"
                                                role="menuitem"
                                                onClick={() => {
                                                  setNoteMenuDocId(null);
                                                  void handleSaveHandoutDoc(doc);
                                                }}
                                                className="flex w-full items-center gap-2.5 px-3 py-2 text-xs font-bold text-[var(--on-surface)] hover:bg-[var(--surface-low)]"
                                              >
                                                <Save className="h-3.5 w-3.5 text-[var(--primary)]" strokeWidth={1.9} />
                                                <span>حفظ</span>
                                              </button>
                                              <button
                                                type="button"
                                                role="menuitem"
                                                onClick={() => {
                                                  setNoteMenuDocId(null);
                                                  void handleDeleteDoc(doc.id);
                                                }}
                                                className="flex w-full items-center gap-2.5 px-3 py-2 text-xs font-bold text-[var(--status-red)] hover:bg-[var(--status-red-bg)]"
                                              >
                                                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.9} />
                                                <span>حذف</span>
                                              </button>
                                              <button
                                                type="button"
                                                role="menuitem"
                                                onClick={() => {
                                                  setNoteMenuDocId(null);
                                                  setMovingNoteId(doc.id);
                                                }}
                                                className="flex w-full items-center gap-2.5 px-3 py-2 text-xs font-bold text-[var(--on-surface)] hover:bg-[var(--surface-low)]"
                                              >
                                                <ArrowUpDown className="h-3.5 w-3.5 text-[var(--primary)]" strokeWidth={1.9} />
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
                  </section>
                )}

                {researchOpen && (
                  <section className="klt-card klt-fade-up overflow-hidden rounded-[24px]">
                    <div className="flex items-center justify-between gap-3 p-4">
                      <div className="flex min-w-0 items-center gap-3.5">
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[15px] bg-[var(--accent-soft)] text-[var(--accent)]">
                          <GraduationCap className="h-5 w-5" strokeWidth={1.9} />
                        </span>
                        <div className="min-w-0">
                          <h2 className="text-[15px] font-black leading-snug text-[var(--on-surface)]">
                            البحوث الجامعية
                          </h2>
                          <p className="mt-0.5 text-[11px] text-[var(--on-surface-variant)]">
                            تنسيق الغلاف والفهرس A4 · <span className="font-mono-nums">{filteredResearches.length}</span> بحث
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleHorizontalSection('research')}
                        aria-label="إغلاق البحوث"
                        className="klt-press inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--surface-low)] text-[var(--primary)]"
                      >
                        <Minus className="h-4 w-4" strokeWidth={2.2} />
                      </button>
                    </div>

                    <div className="space-y-3 border-t border-[var(--outline-subtle)] p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="klt-btn-primary inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 px-4 text-xs font-black whitespace-nowrap">
                          <Upload className="h-4 w-4" strokeWidth={1.9} />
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
                          className="klt-btn-secondary inline-flex min-h-[40px] items-center gap-1.5 px-3.5 text-xs font-bold whitespace-nowrap"
                        >
                          <Plus className="h-4 w-4" strokeWidth={1.9} />
                          <span>بحث جديد</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectNav('research')}
                          className="klt-press rounded-full bg-[var(--primary-soft)] px-3 py-2 text-[11px] font-black text-[var(--primary)] whitespace-nowrap"
                        >
                          عرض الكل
                        </button>
                      </div>

                      {filteredResearches.length === 0 ? (
                        <div className="rounded-[20px] bg-[var(--surface-low)] px-4 py-5 text-center text-xs text-[var(--on-surface-variant)]">
                          لا توجد بحوث جامعية مطابقة حالياً. ارفع ملف Word أو أنشئ بحثاً جديداً.
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {filteredResearches.slice(0, 4).map((res) => (
                            <article key={res.id} className="klt-press flex items-center justify-between gap-3 rounded-[20px] bg-[var(--surface-low)] p-3">
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveTab('research');
                                  setEditingResearch(res);
                                }}
                                className="flex min-w-0 flex-1 items-center gap-3 text-right"
                              >
                                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-[var(--accent-soft)] text-[var(--accent)]">
                                  <GraduationCap className="h-5 w-5" strokeWidth={1.9} />
                                </span>
                                <div className="min-w-0 flex-1">
                                  <h3 className="line-clamp-1 text-xs font-black text-[var(--on-surface)]">
                                    {res.title}
                                  </h3>
                                  <p className="mt-0.5 text-[11px] text-[var(--on-surface-variant)]">
                                    {res.author || 'باحث غير محدد'} · <span className="font-mono-nums">{estimateResearchPageCount(res)}</span> ص
                                  </p>
                                </div>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveTab('research');
                                  setEditingResearch(res);
                                }}
                                className="klt-press shrink-0 rounded-full bg-[var(--primary-soft)] px-3 py-1.5 text-[11px] font-black text-[var(--primary)]"
                              >
                                تحرير
                              </button>
                            </article>
                          ))}
                        </div>
                      )}
                    </div>
                  </section>
                )}

                {/* Remaining Tools — converted to the same horizontal icon card style */}
                <div className="space-y-3">
                  <section className="grid grid-cols-2 gap-2.5" aria-label="أدوات إضافية">
                    {([
                      {
                        key: 'pdf' as const,
                        label: 'أدوات PDF',
                        icon: FileType2,
                        iconBg: 'bg-[var(--status-red-bg)] text-[var(--status-red)]',
                        isOpen: expandedSections.pdf,
                      },
                      {
                        key: 'idDocs' as const,
                        label: 'تنظيم المستمسكات',
                        icon: CreditCard,
                        iconBg: 'bg-[var(--primary-soft)] text-[var(--primary)]',
                        isOpen: expandedSections.idDocs,
                      },
                    ]).map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          aria-expanded={item.isOpen}
                          onClick={() => toggleHomeSection(item.key)}
                          className={`klt-press flex flex-col items-center gap-2 rounded-[22px] px-3 py-3.5 text-center transition-all ${
                            item.isOpen
                              ? 'klt-grad-primary text-white shadow-[0_10px_24px_rgba(11,107,91,0.28)]'
                              : 'klt-card text-[var(--on-surface)]'
                          }`}
                        >
                          <span
                            className={`flex h-11 w-11 items-center justify-center rounded-[14px] transition-colors ${
                              item.isOpen ? 'bg-white/20 text-white' : item.iconBg
                            }`}
                            aria-hidden="true"
                          >
                            <Icon className="h-5 w-5" strokeWidth={1.9} />
                          </span>
                          <span
                            className={`text-xs font-black whitespace-nowrap ${
                              item.isOpen ? 'text-white' : 'text-[var(--on-surface)]'
                            }`}
                          >
                            {item.label}
                          </span>
                        </button>
                      );
                    })}
                  </section>

                  {expandedSections.pdf && (
                    <section className="klt-card klt-fade-up overflow-hidden rounded-[24px]">
                      <div className="flex items-center justify-between gap-3 p-4">
                        <div className="flex min-w-0 items-center gap-3.5">
                          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[15px] bg-[var(--status-red-bg)] text-[var(--status-red)]">
                            <FileType2 className="h-5 w-5" strokeWidth={1.9} />
                          </span>
                          <div className="min-w-0">
                            <h2 className="text-[15px] font-black leading-snug text-[var(--on-surface)]">
                              أدوات PDF
                            </h2>
                            <p className="mt-0.5 text-[11px] text-[var(--on-surface-variant)]">
                              عرض · تصميم · تحرير دون إنترنت
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleHomeSection('pdf')}
                          aria-label="إغلاق أدوات PDF"
                          className="klt-press inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--surface-low)] text-[var(--primary)]"
                        >
                          <Minus className="h-4 w-4" strokeWidth={2.2} />
                        </button>
                      </div>

                      <div className="grid grid-cols-3 gap-2 border-t border-[var(--outline-subtle)] p-3.5">
                        <button
                          type="button"
                          onClick={() => setPdfToolOpen('view')}
                          className="klt-press flex min-h-[90px] flex-col items-center justify-center gap-2 rounded-[20px] bg-[var(--surface-low)] px-2 py-3 text-center"
                        >
                          <span className="flex h-11 w-11 items-center justify-center rounded-[16px] bg-[var(--status-blue-bg)] text-[var(--status-blue)]">
                            <Eye className="h-5 w-5" strokeWidth={1.9} />
                          </span>
                          <span className="text-[11px] font-black text-[var(--on-surface)] whitespace-nowrap">
                            قراءة PDF
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setPdfToolOpen('design')}
                          className="klt-press flex min-h-[90px] flex-col items-center justify-center gap-2 rounded-[20px] bg-[var(--surface-low)] px-2 py-3 text-center"
                        >
                          <span className="flex h-11 w-11 items-center justify-center rounded-[16px] bg-[var(--primary-soft)] text-[var(--primary)]">
                            <Palette className="h-5 w-5" strokeWidth={1.9} />
                          </span>
                          <span className="text-[11px] font-black text-[var(--on-surface)] whitespace-nowrap">
                            تصميم PDF
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setPdfToolOpen('edit')}
                          className="klt-press flex min-h-[90px] flex-col items-center justify-center gap-2 rounded-[20px] bg-[var(--surface-low)] px-2 py-3 text-center"
                        >
                          <span className="flex h-11 w-11 items-center justify-center rounded-[16px] bg-[var(--accent-soft)] text-[var(--accent)]">
                            <FilePenLine className="h-5 w-5" strokeWidth={1.9} />
                          </span>
                          <span className="text-[11px] font-black text-[var(--on-surface)] whitespace-nowrap">
                            تحرير PDF
                          </span>
                        </button>
                      </div>
                    </section>
                  )}

                  {expandedSections.idDocs && (
                    <section className="klt-card klt-fade-up overflow-hidden rounded-[24px]">
                      <div className="flex items-center justify-between gap-3 p-4">
                        <div className="flex min-w-0 items-center gap-3.5">
                          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[15px] bg-[var(--primary-soft)] text-[var(--primary)]">
                            <CreditCard className="h-5 w-5" strokeWidth={1.9} />
                          </span>
                          <div className="min-w-0">
                            <h2 className="text-[15px] font-black leading-snug text-[var(--on-surface)]">
                              تنظيم المستمسكات
                            </h2>
                            <p className="mt-0.5 text-[11px] text-[var(--on-surface-variant)]">
                              تجميع البطاقات في ورقة A4 للطباعة
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleHomeSection('idDocs')}
                          aria-label="إغلاق تنظيم المستمسكات"
                          className="klt-press inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--surface-low)] text-[var(--primary)]"
                        >
                          <Minus className="h-4 w-4" strokeWidth={2.2} />
                        </button>
                      </div>

                      <div className="border-t border-[var(--outline-subtle)] p-4">
                        <DocumentsOrganizer
                          cameraGranted={cameraGranted}
                          onOpenPermissions={() => setPermissionsModalOpen(true)}
                          onShare={setShareTarget}
                          onNotify={showToast}
                        />
                      </div>
                    </section>
                  )}
                </div>
              </div>
            );
          })()}

          {/* VIEW 1B: All Files & Exams Tabs */}
          {!editingExamDoc && (activeTab === 'files' || activeTab === 'exams') && (
            <section className="klt-fade-up space-y-4">
              {activeTab === 'exams' && (
                <div className="klt-card space-y-4 rounded-[26px] p-4">
                  <div className="flex items-start gap-3.5">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[16px] bg-[var(--status-blue-bg)] text-[var(--status-blue)]">
                      <ClipboardList className="h-[22px] w-[22px]" strokeWidth={1.9} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h2 className="text-base font-black">قوالب كتابة الأسئلة (٤ قوالب)</h2>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--on-surface-variant)]">
                        قوالب امتحانات جاهزة مع تصدير ومشاركة كملف وورد (.docx) أو PDF.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {EXAM_TEMPLATES.map((tpl, idx) => (
                      <article
                        key={tpl.id}
                        className="relative flex flex-col justify-between gap-2.5 rounded-[20px] bg-[var(--surface-low)] p-3.5"
                      >
                        <button
                          type="button"
                          onClick={() => handleOpenNewExamTemplate(tpl.id, true)}
                          title={`تعديل ${tpl.name}`}
                          aria-label={`تعديل ${tpl.name}`}
                          className="klt-icon-btn absolute top-2.5 left-2.5 inline-flex h-8 w-8 items-center justify-center text-[var(--primary)]"
                        >
                          <Pencil className="h-3.5 w-3.5" strokeWidth={1.9} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenNewExamTemplate(tpl.id, false)}
                          className="flex-1 pl-9 text-right"
                        >
                          <h3 className="text-xs font-black text-[var(--on-surface)]">
                            {idx + 1}. {tpl.name}
                          </h3>
                          <p className="mt-1 text-[11px] leading-relaxed text-[var(--on-surface-variant)]">
                            {tpl.description}
                          </p>
                        </button>
                        <div className="flex items-center justify-between pt-1">
                          <span className="rounded-full bg-[var(--status-blue-bg)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--status-blue)]">
                            {tpl.badge}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleOpenNewExamTemplate(tpl.id, false)}
                            className="klt-press rounded-full bg-[var(--primary-soft)] px-3 py-1 text-[11px] font-black text-[var(--primary)]"
                          >
                            فتح القالب
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => openNewDocModal('أسئلة امتحانات')}
                    className="klt-btn-primary inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 px-4 text-xs font-black"
                  >
                    <Plus className="h-4 w-4" strokeWidth={1.9} />
                    <span>أسئلة نصية جديدة</span>
                  </button>
                </div>
              )}

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-baseline gap-2">
                  <h2 className="text-base font-black">
                    {activeTab === 'exams' ? 'الأسئلة والقوالب المحفوظة' : 'ملفاتي المحفوظة'}
                  </h2>
                  <span className="rounded-full bg-[var(--primary-soft)] px-2 py-0.5 font-mono-nums text-[11px] font-bold text-[var(--primary)]">
                    {filteredDocuments.length}
                  </span>
                </div>

                {activeTab !== 'exams' && (
                  <button
                    type="button"
                    onClick={() => setPdfToolOpen('view')}
                    className="klt-btn-secondary inline-flex min-h-[38px] items-center gap-1.5 px-3.5 text-xs font-bold whitespace-nowrap text-[var(--primary)]"
                  >
                    <BookOpen className="h-4 w-4" strokeWidth={1.9} />
                    <span>قراءة PDF</span>
                  </button>
                )}
              </div>

              {/* Capsule Filter Chips */}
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
                        className={`klt-press min-h-[38px] rounded-full px-4 text-xs font-bold whitespace-nowrap shrink-0 ${
                          selected
                            ? 'bg-[var(--primary)] text-white shadow-[0_6px_16px_rgba(11,107,91,0.22)]'
                            : 'klt-soft-shadow bg-[var(--surface-card)] text-[var(--on-surface-variant)]'
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
              )}

              {filteredDocuments.length === 0 ? (
                <div className="klt-card flex flex-col items-center justify-center rounded-[26px] px-6 py-12 text-center">
                  <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-[16px] bg-[var(--surface-low)] text-[var(--on-surface-variant)]">
                    <FolderOpen className="h-6 w-6" strokeWidth={1.9} />
                  </span>
                  <p className="text-sm font-black">لا توجد ملفات مطابقة</p>
                  <p className="mt-1 text-xs text-[var(--on-surface-variant)]">
                    جرّب تغيير كلمة البحث أو اضغط زر الإضافة بالأسفل.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredDocuments.map((doc) => (
                    <article key={doc.id} className="klt-card klt-press rounded-[24px] p-3.5">
                      <div className="flex items-start gap-3">
                        <button
                          type="button"
                          onClick={() => openEditDocModal(doc, false)}
                          className="flex min-w-0 flex-1 items-start gap-3 text-right"
                        >
                          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[16px] bg-[var(--status-blue-bg)] text-[var(--status-blue)]">
                            <FileText className="h-5 w-5" strokeWidth={1.9} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <h3 className="line-clamp-1 text-sm font-black leading-snug text-[var(--on-surface)]">
                              {doc.title}
                            </h3>
                            <p className="mt-0.5 text-[11px] text-[var(--on-surface-variant)]">
                              {doc.category} · <span className="font-mono-nums">{doc.typeLabel}</span> · {formatDateAr(doc.updatedAt)}
                            </p>
                            <div className="mt-1.5">
                              <span
                                className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                                  doc.syncStatus === 'synced'
                                    ? 'bg-[var(--status-green-bg)] text-[var(--status-green)]'
                                    : 'bg-[var(--status-blue-bg)] text-[var(--status-blue)]'
                                }`}
                              >
                                {doc.syncStatus === 'synced' ? 'متزامن' : 'محلي'}
                              </span>
                            </div>
                          </div>
                        </button>

                        <div className="flex shrink-0 flex-col items-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditDocModal(doc, true)}
                            className="klt-press rounded-full bg-[var(--primary-soft)] px-3 py-1.5 text-[11px] font-black text-[var(--primary)]"
                          >
                            تعديل
                          </button>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleQuickPrintDoc(doc)}
                              title="طباعة / PDF"
                              className="klt-press inline-flex h-7 w-7 items-center justify-center rounded-full bg-[var(--surface-low)] text-[var(--on-surface-variant)]"
                            >
                              <Printer className="h-3.5 w-3.5" strokeWidth={1.9} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setViewerTarget({ kind: 'document', doc })}
                              title="معاينة A4"
                              className="klt-press inline-flex h-7 w-7 items-center justify-center rounded-full bg-[var(--surface-low)] text-[var(--on-surface-variant)]"
                            >
                              <Eye className="h-3.5 w-3.5" strokeWidth={1.9} />
                            </button>
                          </div>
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
            <div className="klt-fade-up space-y-4">
              <section className="klt-card space-y-4 rounded-[26px] p-5">
                <div className="flex items-start gap-3.5">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[16px] bg-[var(--accent-soft)] text-[var(--accent)]">
                    <GraduationCap className="h-[22px] w-[22px]" strokeWidth={1.9} />
                  </span>
                  <div>
                    <h2 className="text-base font-black">هيكل البحث الجامعي</h2>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--on-surface-variant)]">
                      غلاف رسمي بالشعار، صفحات تمهيدية، متن هرمي (مبحث/مطلب/فرع)، خاتمة ومصادر مصنّفة.
                    </p>
                  </div>
                </div>

                <div className="flex flex-col gap-2.5 sm:flex-row">
                  <label className="klt-btn-primary inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 px-4 text-xs font-black whitespace-nowrap">
                    <Upload className="h-4 w-4" strokeWidth={1.9} />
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
                    className="klt-btn-secondary inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 px-4 text-xs font-bold whitespace-nowrap"
                  >
                    <Plus className="h-4 w-4" strokeWidth={1.9} />
                    <span>إنشاء بحث جديد</span>
                  </button>
                </div>
              </section>

              <div className="flex items-baseline gap-2">
                <h3 className="text-base font-black">أبحاثي الجامعية</h3>
                <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 font-mono-nums text-[11px] font-bold text-[var(--accent)]">
                  {filteredResearches.length}
                </span>
              </div>

              {filteredResearches.length === 0 ? (
                <div className="klt-card flex flex-col items-center justify-center rounded-[26px] px-6 py-12 text-center">
                  <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-[16px] bg-[var(--accent-soft)] text-[var(--accent)]">
                    <GraduationCap className="h-6 w-6" strokeWidth={1.9} />
                  </span>
                  <p className="text-sm font-black">لا توجد بحوث جامعية بعد</p>
                  <p className="mt-1 text-xs text-[var(--on-surface-variant)]">
                    ارفع ملف وورد (.docx) لتنسيقه تلقائياً أو أنشئ بحثاً جديداً.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredResearches.map((res) => (
                    <article key={res.id} className="klt-card klt-press rounded-[24px] p-3.5">
                      <div className="flex items-start gap-3">
                        <button
                          type="button"
                          onClick={() => setEditingResearch(res)}
                          className="flex min-w-0 flex-1 items-start gap-3 text-right"
                        >
                          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[16px] bg-[var(--accent-soft)] text-[var(--accent)]">
                            <GraduationCap className="h-5 w-5" strokeWidth={1.9} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <h4 className="line-clamp-1 text-sm font-black leading-snug">
                              {res.title}
                            </h4>
                            <p className="mt-0.5 text-[11px] text-[var(--on-surface-variant)]">
                              {res.author || 'باحث غير محدد'} · {res.supervisor || 'بدون مشرف'}
                            </p>
                            <p className="mt-0.5 text-[11px] text-[var(--on-surface-variant)]">
                              <span className="font-mono-nums">{res.sections.length}</span> فصول ·{' '}
                              <span className="font-mono-nums">{estimateResearchPageCount(res)}</span> ص A4 · {formatDateAr(res.updatedAt)}
                            </p>
                          </div>
                        </button>

                        <div className="flex shrink-0 flex-col items-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingResearch(res)}
                            className="klt-press rounded-full bg-[var(--primary-soft)] px-3 py-1.5 text-[11px] font-black text-[var(--primary)]"
                          >
                            تحرير
                          </button>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleQuickPrintResearch(res)}
                              title="طباعة / PDF"
                              className="klt-press inline-flex h-7 w-7 items-center justify-center rounded-full bg-[var(--surface-low)] text-[var(--on-surface-variant)]"
                            >
                              <Printer className="h-3.5 w-3.5" strokeWidth={1.9} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setViewerTarget({ kind: 'research', paper: res })}
                              title="معاينة A4"
                              className="klt-press inline-flex h-7 w-7 items-center justify-center rounded-full bg-[var(--surface-low)] text-[var(--on-surface-variant)]"
                            >
                              <Eye className="h-3.5 w-3.5" strokeWidth={1.9} />
                            </button>
                          </div>
                        </div>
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
              isOnline={isOnline}
              documentsCount={documents.length}
              researchesCount={researches.length}
              pendingCount={pendingCount}
              queueCount={syncQueue.length}
              autoSyncEnabled={autoSyncEnabled}
              isSigningIn={isSigningIn}
              isSyncing={isSyncing}
              authError={authError}
              onClearAuthError={() => setAuthError(null)}
              onGoogleSignIn={handleGoogleSignIn}
              onGoogleSignOut={handleGoogleSignOut}
              onSyncNow={handleSyncCloud}
              onRestoreFromCloud={handleRestoreFromCloud}
              onToggleAutoSync={handleToggleAutoSync}
              onExportBackup={handleExportBackup}
              onImportBackup={handleImportBackup}
              onSetTheme={handleSetTheme}
              permissionsState={permissionsState}
              onUpdatePermission={handleUpdateSinglePermission}
              onOpenPermissionsModal={() => setPermissionsModalOpen(true)}
            />
          )}

          {/* Quiet Temporary-Version Notice (scrolls naturally above the floating dock) */}
          <footer role="contentinfo" className="no-print pt-4 pb-2 text-center">
            <p className="inline-flex items-center justify-center gap-2 rounded-full bg-[var(--surface-card)]/75 px-4 py-1.5 text-[11px] font-bold text-[var(--on-surface-variant)] shadow-xs">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" aria-hidden="true" />
              <span>نسخة مؤقتة لغرض الفائدة... بإنتظار التحديث النهائي</span>
            </p>
          </footer>
        </main>

        {/* COLLAPSIBLE FLOATING HORIZONTAL ICON DOCK — downward arrow to open, minus button when open */}
        <nav
          aria-label="التنقل الرئيسي"
          className="no-print fixed inset-x-3 bottom-[max(0.85rem,env(safe-area-inset-bottom))] z-30 mx-auto max-w-[540px]"
        >
          {horizontalNavOpen ? (
            <div className="klt-fade-up flex items-center gap-2">
              <div
                id="horizontal-nav-dock"
                className="klt-glass-dock grid flex-1 grid-cols-5 items-center gap-1 rounded-full px-2 py-1.5"
              >
                {([
                  { id: 'home' as NavTab, label: 'الرئيسية', icon: Home },
                  { id: 'files' as NavTab, label: 'الملفات', icon: FolderOpen },
                ]).map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectNav(item.id)}
                      className={`klt-press flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-full px-1 text-[10px] font-bold ${
                        isActive
                          ? 'bg-[var(--pill-dark)] text-[var(--pill-dark-ink)] shadow-sm'
                          : 'text-[var(--on-surface-variant)] hover:text-[var(--on-surface)]'
                      }`}
                    >
                      <Icon className="h-[19px] w-[19px]" strokeWidth={1.9} />
                      <span className="whitespace-nowrap">{item.label}</span>
                    </button>
                  );
                })}

                {/* Central 54px Gradient + Action Button */}
                <div className="flex items-center justify-center">
                  <button
                    type="button"
                    onClick={() => {
                      if (activeTab === 'research') {
                        handleCreateResearch();
                      } else if (activeTab === 'exams') {
                        handleOpenNewExamTemplate('arabic', false);
                      } else {
                        openNewDocModal('ملازم ومذكرات');
                      }
                    }}
                    aria-label="إضافة جديدة"
                    title="إضافة جديدة"
                    className="klt-grad-primary klt-press flex h-[54px] w-[54px] -translate-y-2 items-center justify-center rounded-full text-white shadow-[0_12px_26px_rgba(11,107,91,0.36)] ring-4 ring-[var(--surface)]/75"
                  >
                    <Plus className="h-6 w-6" strokeWidth={2.2} />
                  </button>
                </div>

                {([
                  { id: 'exams' as NavTab, label: 'الامتحانات', icon: PenLine },
                  { id: 'research' as NavTab, label: 'البحوث', icon: GraduationCap },
                ]).map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectNav(item.id)}
                      className={`klt-press flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-full px-1 text-[10px] font-bold ${
                        isActive
                          ? 'bg-[var(--pill-dark)] text-[var(--pill-dark-ink)] shadow-sm'
                          : 'text-[var(--on-surface-variant)] hover:text-[var(--on-surface)]'
                      }`}
                    >
                      <Icon className="h-[19px] w-[19px]" strokeWidth={1.9} />
                      <span className="whitespace-nowrap">{item.label}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setHorizontalNavOpen(false)}
                aria-expanded={true}
                aria-controls="horizontal-nav-dock"
                aria-label="إغلاق الأيقونات الأفقية"
                title="إغلاق الأيقونات الأفقية"
                className="klt-glass-dock klt-press flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full text-[var(--on-surface)]"
              >
                <Minus className="h-5 w-5" strokeWidth={2.2} />
              </button>
            </div>
          ) : (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setHorizontalNavOpen(true)}
                aria-expanded={false}
                aria-label="فتح الأيقونات الأفقية"
                title="فتح الأيقونات الأفقية"
                className="klt-glass-dock klt-press flex h-[48px] w-[48px] items-center justify-center rounded-full text-[var(--primary)]"
              >
                <Plus className="h-5 w-5" strokeWidth={2.2} />
              </button>
            </div>
          )}
        </nav>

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
