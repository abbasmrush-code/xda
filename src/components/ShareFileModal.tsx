import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Globe,
  Loader2,
  Mail,
  MessageSquare,
  MoreHorizontal,
  Nfc,
  Printer,
  Share2,
  ShieldCheck,
  Smartphone,
  Users,
  X,
} from 'lucide-react';
import type { A4Page, ShareTarget } from '../types';
import {
  isContactPickerSupported,
  isPermissionDeniedError,
  isWebNfcSupported,
  pickSingleContact,
  writeNfcShareTag,
} from '../lib/permissions';
import { paginateDocument, paginateResearch } from '../lib/a4Pagination';
import {
  buildExamWordDocBlob,
  buildPlainTextBlob,
  buildWordDocBlob,
  formatBytesAr,
  renderSheetsContainerToPdfBytes,
} from '../lib/pdfExport';
import {
  canShareFileNatively,
  canShareTextNatively,
  formatDocumentForShare,
  formatResearchForShare,
  printPdfBytes,
  sanitizeFileName,
  shareNativeFile,
  shareNativeText,
  triggerDownload,
} from '../lib/shareFile';
import { toArabicDigits } from '../lib/researchStructure';
import { A4SheetRenderer } from './A4SheetRenderer';

type ExportFormat = 'pdf' | 'doc' | 'txt';

interface ShareFileModalProps {
  target: ShareTarget | null;
  contactsGranted: boolean;
  nfcGranted: boolean;
  onOpenPermissions: () => void;
  onClose: () => void;
  onPrintPages: (pages: A4Page[]) => void;
  onNotify: (message: string) => void;
}

function WhatsAppIcon({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z" />
      <path d="M12.004 2C6.486 2 2 6.485 2 12.002c0 1.93.549 3.733 1.498 5.261L2 22l4.864-1.46A9.956 9.956 0 0 0 12.004 22C17.522 22 22 17.516 22 12.002 22 6.485 17.522 2 12.004 2zm0 18.181c-1.652 0-3.27-.444-4.682-1.282l-.336-.199-2.885.866.885-2.812-.219-.348a8.148 8.148 0 0 1-1.263-4.404c0-4.513 3.671-8.183 8.184-8.183 2.186 0 4.241.852 5.786 2.398a8.133 8.133 0 0 1 2.398 5.785c0 4.514-3.671 8.184-8.184 8.184z" />
    </svg>
  );
}

function TelegramIcon({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M21.944 4.273a1.12 1.12 0 0 0-1.15-.18L2.88 11.16c-.89.352-.856 1.617.053 1.92l4.41 1.47 1.696 5.283c.262.816 1.298 1.01 1.85.346l2.49-2.996 4.787 3.516c.666.49 1.622.132 1.797-.674l2.927-14.44a1.12 1.12 0 0 0-.946-1.312zM8.57 13.79l9.286-5.826c.214-.134.43.153.247.326l-7.55 7.123a.92.92 0 0 0-.273.49l-.34 2.496c-.032.238-.366.256-.424.022l-.995-4.01a.62.62 0 0 1 .049-.621z" />
    </svg>
  );
}

export function ShareFileModal({
  target,
  contactsGranted,
  nfcGranted,
  onOpenPermissions,
  onClose,
  onPrintPages,
  onNotify,
}: ShareFileModalProps) {
  const [format, setFormat] = useState<ExportFormat>('pdf');
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [nativeBlockedNote, setNativeBlockedNote] = useState<string | null>(null);
  const [permissionBlockedMsg, setPermissionBlockedMsg] = useState<string | null>(null);
  const [pickedContact, setPickedContact] = useState<{ name: string; tel?: string; email?: string } | null>(null);
  const [copiedText, setCopiedText] = useState(false);
  const [showMoreOptions, setShowMoreOptions] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);

  const meta = useMemo(() => {
    if (!target) return null;
    if (target.kind === 'pdf') {
      return {
        title: target.title.trim() || 'ملف PDF',
        text: '',
        pages: [] as A4Page[],
        allowTextFormats: false,
        isExamDoc: false,
      };
    }
    if (target.kind === 'pages') {
      return {
        title: target.title.trim() || 'تصميم PDF',
        text: target.text,
        pages: target.pages,
        allowTextFormats: true,
        isExamDoc: false,
      };
    }
    if (target.kind === 'research') {
      return {
        title: target.paper.title.trim() || 'بحث جامعي',
        text: formatResearchForShare(target.paper),
        pages: paginateResearch(target.paper),
        allowTextFormats: true,
        isExamDoc: false,
      };
    }
    const isExamDoc =
      Boolean(target.doc.examTemplate) || target.doc.category === 'أسئلة امتحانات';
    return {
      title: target.doc.title.trim() || 'ملف كلمات',
      text: formatDocumentForShare(target.doc),
      pages: paginateDocument(target.doc),
      allowTextFormats: true,
      isExamDoc,
    };
  }, [target]);

  // Reset modal state when target changes
  useEffect(() => {
    setFormat('pdf');
    setPdfError(null);
    setNativeBlockedNote(null);
    setPermissionBlockedMsg(null);
    setPickedContact(null);
    setCopiedText(false);
    setShowMoreOptions(false);
    if (!target) {
      setPdfBytes(null);
      setPdfLoading(false);
      return;
    }
    if (target.kind === 'pdf') {
      setPdfBytes(target.bytes);
      setPdfLoading(false);
    } else {
      setPdfBytes(null);
      setPdfLoading(true);
    }
  }, [target]);

  // Pre-build the real PDF file in the background so `navigator.share({ files })`
  // executes immediately inside the user's tap gesture without async timeout.
  useEffect(() => {
    if (!target || target.kind === 'pdf' || !meta) return;
    let cancelled = false;

    const generate = async () => {
      try {
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        );
        await new Promise<void>((resolve) => window.setTimeout(resolve, 140));
        if (cancelled || !stageRef.current) return;
        const bytes = await renderSheetsContainerToPdfBytes(stageRef.current);
        if (!cancelled) {
          setPdfBytes(bytes);
          setPdfLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setPdfError(
            err instanceof Error
              ? err.message
              : 'تعذّر تجهيز ملف PDF تلقائياً — يمكنك تنزيل ملف Word أو النص.'
          );
          setPdfLoading(false);
        }
      }
    };

    void generate();
    return () => {
      cancelled = true;
    };
  }, [target, meta]);

  // Prepare the active File & Blob in memory synchronously when ready
  const activeArtifact = useMemo(() => {
    if (!meta) return null;
    if (format === 'pdf') {
      if (!pdfBytes) return null;
      const safeBytes = new Uint8Array(pdfBytes.byteLength);
      safeBytes.set(pdfBytes);
      const blob = new Blob([safeBytes], { type: 'application/pdf' });
      const fileName = sanitizeFileName(meta.title, 'pdf');
      const file =
        typeof File === 'function' ? new File([blob], fileName, { type: 'application/pdf' }) : null;
      return {
        blob,
        file,
        fileName,
        sizeLabel: formatBytesAr(safeBytes.byteLength),
        extLabel: 'PDF',
      };
    }
    if (format === 'doc') {
      const blob =
        target?.kind === 'document' && target.doc.examTemplate
          ? buildExamWordDocBlob(target.doc)
          : buildWordDocBlob(meta.title, meta.text);
      const fileName = sanitizeFileName(meta.title, 'doc');
      const file =
        typeof File === 'function' ? new File([blob], fileName, { type: 'application/msword' }) : null;
      return {
        blob,
        file,
        fileName,
        sizeLabel: formatBytesAr(blob.size),
        extLabel: 'Word (.doc)',
      };
    }
    const blob = buildPlainTextBlob(meta.text);
    const fileName = sanitizeFileName(meta.title, 'txt');
    const file =
      typeof File === 'function'
        ? new File([blob], fileName, { type: 'text/plain;charset=utf-8' })
        : null;
    return { blob, file, fileName, sizeLabel: formatBytesAr(blob.size), extLabel: 'TXT' };
  }, [meta, format, pdfBytes, target]);

  const nativeFileSupported = activeArtifact?.file ? canShareFileNatively(activeArtifact.file) : false;
  const nativeTextSupported = canShareTextNatively();

  if (!target || !meta) return null;

  const isPreparingPdf = format === 'pdf' && pdfLoading;

  const handleNativeShare = async () => {
    if (!activeArtifact?.file) return;
    setNativeBlockedNote(null);
    const outcome = await shareNativeFile(activeArtifact.file, meta.title);
    if (outcome === 'shared') {
      onNotify(`تمت مشاركة ملف ${activeArtifact.extLabel} بنجاح.`);
      onClose();
      return;
    }
    if (outcome === 'cancelled') return;
    setNativeBlockedNote(
      'المتصفح الحالي أو نافذة العرض لا تسمح بإرسال الملف مباشرة — استخدم «تنزيل الملف» أو خيارات «أخرى».'
    );
    setShowMoreOptions(true);
  };

  const handleNativeTextShare = async () => {
    setNativeBlockedNote(null);
    const outcome = await shareNativeText({
      title: meta.title,
      text: meta.text ? `${meta.title}\n\n${meta.text.slice(0, 2000)}` : meta.title,
    });
    if (outcome === 'shared') {
      onNotify('تمت مشاركة النص عبر تطبيقات الجهاز.');
      onClose();
      return;
    }
    if (outcome === 'cancelled') return;
    setNativeBlockedNote('المتصفح لا يدعم مشاركة النص مباشرة عبر النظام — يمكنك استخدام النسخ أو الروابط المباشرة.');
  };

  const handleDownload = () => {
    if (!activeArtifact) return;
    triggerDownload(activeArtifact.blob, activeArtifact.fileName);
    onNotify(`تم تنزيل ${activeArtifact.fileName} — جاهز للإرسال والمشاركة.`);
  };

  const handlePrint = () => {
    if (target.kind === 'pdf') {
      const ok = printPdfBytes(target.bytes);
      if (!ok) {
        onNotify('تعذّر فتح نافذة الطباعة. استخدم زر «تنزيل الملف» للطباعة من جهازك.');
      }
      return;
    }
    onPrintPages(meta.pages);
  };

  const handleCopyText = async () => {
    const content = meta.text.trim() || meta.title;
    try {
      await navigator.clipboard.writeText(content);
      setCopiedText(true);
      onNotify('تم نسخ المحتوى للحافظة.');
      window.setTimeout(() => setCopiedText(false), 2000);
    } catch {
      onNotify('تعذّر نسخ النص.');
    }
  };

  const handlePickContact = async () => {
    setNativeBlockedNote(null);
    setPermissionBlockedMsg(null);
    if (!contactsGranted) {
      setPermissionBlockedMsg('تم رفض إذن جهات الاتصال — لا يمكن اختيار مستلم من جهات اتصالك حتى تقوم بتفعيل الإذن.');
      return;
    }
    if (!isContactPickerSupported()) {
      setNativeBlockedNote('متصفحك الحالي لا يدعم منتقي جهات الاتصال مباشرة — يمكنك استخدام واتساب أو تلجرام أو البريد.');
      return;
    }
    try {
      const contact = await pickSingleContact();
      if (!contact) return;
      setPickedContact(contact);
      onNotify(`تم اختيار جهة الاتصال: ${contact.name || contact.tel || contact.email}`);
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        const msg = 'تم رفض إذن الوصول إلى جهات الاتصال — اسمح بالوصول من إعدادات الجهاز أو المتصفح لاختيار مستلم.';
        setPermissionBlockedMsg(msg);
        onNotify(msg);
      } else {
        onNotify('أُلغي اختيار جهة الاتصال.');
      }
    }
  };

  const handleNfcShare = async () => {
    setNativeBlockedNote(null);
    setPermissionBlockedMsg(null);
    if (!nfcGranted) {
      setPermissionBlockedMsg('تم رفض إذن NFC — لا يمكن استخدام المشاركة عبر NFC حتى تقوم بتفعيل الإذن.');
      return;
    }
    if (!isWebNfcSupported()) {
      setNativeBlockedNote('جهازك أو متصفحك الحالي لا يدعم تقنية Web NFC — استخدم المشاركة المباشرة أو التنزيل.');
      return;
    }
    try {
      onNotify('قرّب الهاتف من شريحة NFC لإرسال بيانات المستند...');
      await writeNfcShareTag(meta.title, meta.text);
      onNotify('تمت كتابة بيانات المستند عبر NFC بنجاح.');
    } catch {
      setNativeBlockedNote('تعذّرت المشاركة عبر NFC — تأكد من تفعيل NFC في إعدادات جهازك والمحاولة مرة أخرى.');
    }
  };

  const quickMessage = encodeURIComponent(
    meta.text ? `${meta.title}\n\n${meta.text.slice(0, 1200)}` : meta.title
  );
  const waHref = `https://wa.me/?text=${quickMessage}`;
  const tgHref = `https://t.me/share/url?url=${encodeURIComponent(' ')}&text=${quickMessage}`;
  const mailHref = `mailto:?subject=${encodeURIComponent(meta.title)}&body=${quickMessage}`;
  const smsHref = `sms:?body=${quickMessage}`;
  const xHref = `https://twitter.com/intent/tweet?text=${encodeURIComponent(meta.title)}`;
  const fbHref = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(
    typeof window !== 'undefined' ? window.location.href : 'https://kalimat.app'
  )}&quote=${encodeURIComponent(meta.title)}`;

  const handleCircleAppClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    appName: string
  ) => {
    if (nativeFileSupported && activeArtifact?.file && !isPreparingPdf) {
      e.preventDefault();
      void handleNativeShare();
      return;
    }
    onNotify(`تم فتح ${appName} — يمكنك إرسال الرسالة أو إرفاق الملف المنزّل.`);
  };

  return (
    <>
      <div
        className="no-print fixed inset-0 z-[65] flex items-end justify-center bg-black/55 p-0 sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-modal-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="max-h-[90vh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-3xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-5 text-[var(--on-surface)] shadow-2xl sm:rounded-2xl">
          {/* Header */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl bg-[var(--surface-low)] px-2.5 text-xs font-extrabold text-[var(--on-surface)] transition-colors hover:bg-[var(--surface-container)]"
                aria-label="رجوع"
                title="رجوع"
              >
                <ArrowRight className="h-4 w-4" />
                <span>رجوع</span>
              </button>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-variant)] text-[var(--primary)]">
                <Share2 className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h2 id="share-modal-title" className="text-base font-extrabold">
                  مشاركة الملف
                </h2>
                <p className="truncate text-xs text-[var(--on-surface-variant)]">
                  {meta.title}
                </p>
              </div>
            </div>
          </div>

          {/* Format selector (Exams: PDF / Word only; Others: PDF / Word / TXT) */}
          {meta.allowTextFormats && (
            <div
              className={`grid gap-1.5 rounded-xl bg-[var(--surface-low)] p-1 ${
                meta.isExamDoc ? 'grid-cols-2' : 'grid-cols-3'
              }`}
            >
              {(
                (meta.isExamDoc
                  ? [
                      { id: 'pdf', label: 'ملف PDF' },
                      { id: 'doc', label: 'ملف Word' },
                    ]
                  : [
                      { id: 'pdf', label: 'ملف PDF' },
                      { id: 'doc', label: 'ملف Word' },
                      { id: 'txt', label: 'ملف نصي' },
                    ]) as Array<{ id: ExportFormat; label: string }>
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setFormat(item.id);
                    setNativeBlockedNote(null);
                  }}
                  className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors ${
                    format === item.id
                      ? 'bg-[var(--surface-card)] text-[var(--primary)] shadow-sm'
                      : 'text-[var(--on-surface-variant)] hover:text-[var(--on-surface)]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}

          {/* Ready file status card */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <FileText className="h-5 w-5 shrink-0 text-[var(--primary)]" />
              <div className="min-w-0">
                <p className="truncate text-xs font-bold">
                  {activeArtifact?.fileName ?? sanitizeFileName(meta.title, format)}
                </p>
                <p className="text-[11px] text-[var(--on-surface-variant)]">
                  {isPreparingPdf
                    ? 'جاري تجهيز ملف PDF المطابق للطباعة...'
                    : format === 'pdf' && pdfError
                      ? pdfError
                      : activeArtifact
                        ? `${activeArtifact.extLabel}${
                            meta.pages.length > 0 && format === 'pdf'
                              ? ` · ${toArabicDigits(meta.pages.length)} صفحات A4`
                              : ''
                          } · ${activeArtifact.sizeLabel}`
                        : 'جاهز'}
                </p>
              </div>
            </div>
            {isPreparingPdf && (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[var(--primary)]" />
            )}
          </div>

          {nativeBlockedNote && (
            <p className="rounded-xl bg-[var(--warning-container)] px-3.5 py-2.5 text-xs font-bold leading-relaxed text-[var(--on-warning-container)]">
              {nativeBlockedNote}
            </p>
          )}

          {permissionBlockedMsg && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--error-container)] px-3.5 py-2.5 text-xs font-bold text-[var(--on-error-container)]">
              <span className="leading-relaxed">{permissionBlockedMsg}</span>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPermissions();
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[var(--primary)] px-2.5 py-1.5 text-[11px] font-bold text-white"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>إدارة الأذونات</span>
              </button>
            </div>
          )}

          {pickedContact && (
            <div className="space-y-2 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3.5 py-2.5">
              <p className="text-xs font-bold">
                المستلم: {pickedContact.name || 'جهة اتصال'}
              </p>
              <div className="flex flex-wrap gap-2">
                {pickedContact.tel && (
                  <a
                    href={`https://wa.me/${pickedContact.tel.replace(/[^\d]/g, '')}?text=${encodeURIComponent(
                      meta.text ? `${meta.title}\n\n${meta.text.slice(0, 1200)}` : meta.title
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-lg bg-[#25D366] px-3 py-1.5 text-[11px] font-bold text-white"
                  >
                    إرسال واتساب ({pickedContact.tel})
                  </a>
                )}
                {pickedContact.email && (
                  <a
                    href={`mailto:${encodeURIComponent(pickedContact.email)}?subject=${encodeURIComponent(
                      meta.title
                    )}&body=${encodeURIComponent(meta.text.slice(0, 1200))}`}
                    className="rounded-lg bg-[var(--primary)] px-3 py-1.5 text-[11px] font-bold text-white"
                  >
                    إرسال بريد ({pickedContact.email})
                  </a>
                )}
              </div>
            </div>
          )}

          {/* Circular Share Destinations in ONE horizontal row: WhatsApp · Telegram · More */}
          <div className="py-1">
            <div className="flex items-start justify-center gap-7 sm:gap-9">
              {/* WhatsApp Circle */}
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => handleCircleAppClick(e, 'واتساب')}
                className="group flex flex-col items-center gap-2 focus:outline-none"
                aria-label="مشاركة عبر واتساب"
              >
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#25D366] text-white shadow-md ring-2 ring-[#25D366]/20 transition-transform duration-150 group-hover:scale-110 group-active:scale-95">
                  <WhatsAppIcon className="h-6 w-6" />
                </span>
                <span className="text-xs font-bold text-[var(--on-surface)]">واتساب</span>
              </a>

              {/* Telegram Circle */}
              <a
                href={tgHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => handleCircleAppClick(e, 'تلجرام')}
                className="group flex flex-col items-center gap-2 focus:outline-none"
                aria-label="مشاركة عبر تلجرام"
              >
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#229ED9] text-white shadow-md ring-2 ring-[#229ED9]/20 transition-transform duration-150 group-hover:scale-110 group-active:scale-95">
                  <TelegramIcon className="h-6 w-6" />
                </span>
                <span className="text-xs font-bold text-[var(--on-surface)]">تلجرام</span>
              </a>

              {/* More Options Circle */}
              <button
                type="button"
                aria-expanded={showMoreOptions}
                onClick={() => setShowMoreOptions((prev) => !prev)}
                className="group flex flex-col items-center gap-2 focus:outline-none"
                aria-label="خيارات مشاركة أخرى"
              >
                <span
                  className={`flex h-12 w-12 items-center justify-center rounded-full shadow-md ring-2 transition-all duration-150 group-hover:scale-110 group-active:scale-95 ${
                    showMoreOptions
                      ? 'bg-[var(--primary)] text-[var(--on-primary)] ring-[var(--pill-dark)]/40'
                      : 'bg-[var(--pill-dark)] text-[var(--pill-dark-ink)] ring-[var(--pill-dark)]/20'
                  }`}
                >
                  <MoreHorizontal className="h-6 w-6" />
                </span>
                <span className="text-xs font-bold text-[var(--on-surface)]">أخرى</span>
              </button>
            </div>
          </div>

          {/* Expanded Multi-Option Panel triggered by the "أخرى" circle */}
          {showMoreOptions && (
            <div className="space-y-3 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-low)] p-3.5">
              <p className="text-[11px] font-bold text-[var(--on-surface-variant)]">
                اختر وجهة أو طريقة المشاركة:
              </p>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={!activeArtifact?.file || isPreparingPdf}
                  onClick={handleNativeShare}
                  className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-2 py-3 text-center transition-colors hover:border-[var(--primary)] disabled:opacity-50"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--primary)]/10 text-[var(--primary)]">
                    <Smartphone className="h-4 w-4" />
                  </span>
                  <span className="text-[11px] font-bold leading-tight">تطبيقات الجهاز</span>
                </button>

                {!meta.isExamDoc && (
                  <button
                    type="button"
                    onClick={handleNativeTextShare}
                    disabled={!nativeTextSupported}
                    className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-2 py-3 text-center transition-colors hover:border-[var(--primary)] disabled:opacity-50"
                  >
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--tertiary-container)] text-[var(--on-tertiary-container)]">
                      <Share2 className="h-4 w-4" />
                    </span>
                    <span className="text-[11px] font-bold leading-tight">مشاركة كنص</span>
                  </button>
                )}

                <a
                  href={mailHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-2 py-3 text-center transition-colors hover:border-[var(--primary)]"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#c5221f]/12 text-[#c5221f]">
                    <Mail className="h-4 w-4" />
                  </span>
                  <span className="text-[11px] font-bold leading-tight">البريد</span>
                </a>

                <a
                  href={smsHref}
                  className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-2 py-3 text-center transition-colors hover:border-[var(--primary)]"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--primary)]/12 text-[var(--primary)]">
                    <MessageSquare className="h-4 w-4" />
                  </span>
                  <span className="text-[11px] font-bold leading-tight">رسالة SMS</span>
                </a>

                <a
                  href={fbHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-2 py-3 text-center transition-colors hover:border-[var(--primary)]"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1877F2]/12 text-[#1877F2]">
                    <Globe className="h-4 w-4" />
                  </span>
                  <span className="text-[11px] font-bold leading-tight">فيسبوك</span>
                </a>

                <a
                  href={xHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-2 py-3 text-center transition-colors hover:border-[var(--primary)]"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/10 text-[var(--on-surface)]">
                    <ExternalLink className="h-4 w-4" />
                  </span>
                  <span className="text-[11px] font-bold leading-tight">منصة X</span>
                </a>

                {!meta.isExamDoc && (
                  <>
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-2 py-3 text-center transition-colors hover:border-[var(--primary)]"
                    >
                      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#25D366]/15 text-[#128C7E]">
                        <WhatsAppIcon className="h-4 w-4" />
                      </span>
                      <span className="text-[11px] font-bold leading-tight">واتساب نص</span>
                    </a>

                    <a
                      href={tgHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-2 py-3 text-center transition-colors hover:border-[var(--primary)]"
                    >
                      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#229ED9]/15 text-[#229ED9]">
                        <TelegramIcon className="h-4 w-4" />
                      </span>
                      <span className="text-[11px] font-bold leading-tight">تلجرام نص</span>
                    </a>

                    <button
                      type="button"
                      onClick={handleCopyText}
                      className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-2 py-3 text-center transition-colors hover:border-[var(--primary)]"
                    >
                      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface-variant)] text-[var(--primary)]">
                        {copiedText ? <Check className="h-4 w-4 text-[var(--success)]" /> : <Copy className="h-4 w-4" />}
                      </span>
                      <span className="text-[11px] font-bold leading-tight">
                        {copiedText ? 'تم النسخ' : 'نسخ النص'}
                      </span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => void handlePickContact()}
                  className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border bg-[var(--surface-card)] px-2 py-3 text-center transition-colors hover:border-[var(--primary)] ${
                    contactsGranted ? 'border-[var(--outline-variant)]' : 'border-dashed border-[var(--accent)]/55 opacity-75'
                  }`}
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--primary)]/12 text-[var(--primary)]">
                    <Users className="h-4 w-4" />
                  </span>
                  <span className="text-[11px] font-bold leading-tight">
                    {contactsGranted ? 'جهات الاتصال' : 'جهات الاتصال (مقفل)'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleNfcShare()}
                  className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border bg-[var(--surface-card)] px-2 py-3 text-center transition-colors hover:border-[var(--primary)] ${
                    nfcGranted ? 'border-[var(--outline-variant)]' : 'border-dashed border-[var(--accent)]/55 opacity-75'
                  }`}
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--tertiary-container)] text-[var(--accent)]">
                    <Nfc className="h-4 w-4" />
                  </span>
                  <span className="text-[11px] font-bold leading-tight">
                    {nfcGranted ? 'مشاركة NFC' : 'NFC (مقفل)'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Essential Quick Actions: Download & Print */}
          <div className="grid grid-cols-2 gap-2 border-t border-[var(--outline-subtle)] pt-3">
            <button
              type="button"
              disabled={!activeArtifact || isPreparingPdf}
              onClick={handleDownload}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[var(--primary)] px-3 text-xs font-bold text-[var(--on-primary)] transition-colors hover:bg-[var(--primary-hover)] disabled:opacity-55"
            >
              <Download className="h-4 w-4" />
              <span>تنزيل {activeArtifact?.extLabel ?? 'الملف'}</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-3 text-xs font-bold hover:bg-[var(--surface-low)]"
            >
              <Printer className="h-4 w-4 text-[var(--primary)]" />
              <span>طباعة الآن</span>
            </button>
          </div>
        </div>
      </div>

      {/* Off-screen full-resolution A4 sheets for html2canvas-pro PDF generation.
          NOTE: Must remain opacity:1 off-screen so html2canvas renders every pixel crisply. */}
      {target.kind !== 'pdf' && meta.pages.length > 0 && (
        <div
          ref={stageRef}
          aria-hidden="true"
          style={{
            position: 'fixed',
            left: '-12000px',
            top: 0,
            width: '794px',
            pointerEvents: 'none',
            zIndex: -1,
            background: '#ffffff',
          }}
        >
          {meta.pages.map((page) => (
            <A4SheetRenderer
              key={`share_pdf_${page.kind}_${page.pageNumber}`}
              page={page}
            />
          ))}
        </div>
      )}
    </>
  );
}
