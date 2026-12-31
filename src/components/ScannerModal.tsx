import { useCallback, useEffect, useRef, useState } from 'react';
import { PDFDocument } from 'pdf-lib';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Check,
  Crop,
  Download,
  Eye,
  ImagePlus,
  Loader2,
  Lock,
  Maximize2,
  Printer,
  RefreshCw,
  RotateCw,
  Save,
  ScanLine,
  Share2,
  ShieldCheck,
  Sparkles,
  SwitchCamera,
  Trash2,
  X,
} from 'lucide-react';
import type { ShareTarget } from '../types';
import { toArabicDigits } from '../lib/researchStructure';
import { printPdfBytes, triggerDownload } from '../lib/shareFile';
import {
  applyScanFilterToCanvas,
  DEFAULT_MANUAL_QUAD,
  detectDocumentQuadFromDataUrl,
  detectDocumentWithConfidence,
  isConvexQuad,
  shiftQuadEdge,
  smoothQuad,
  sortQuadCorners,
  warpQuadToCanvas,
  type DocumentQuad,
  type NormalizedPoint,
  type ScanFilter,
} from '../lib/documentScanner';

const A4_WIDTH_PT = 595.28;
const A4_HEIGHT_PT = 841.89;

const SCAN_FILTERS: Array<{ id: ScanFilter; label: string; hint?: string }> = [
  { id: 'original', label: 'الأصلية' },
  { id: 'premium', label: 'البريميوم', hint: 'دقة عالية جداً' },
  { id: 'bw', label: 'الأبيض والأسود' },
];

interface ScannedPage {
  id: string;
  rawDataUrl: string;
  rotation: number; // 0, 90, 180, 270
  filter: ScanFilter;
  detectedQuad: DocumentQuad | null;
  quad: DocumentQuad | null;
  autoCropEnabled: boolean;
  detectionStatus: 'auto' | 'manual' | 'none';
}

interface ScannerModalProps {
  open: boolean;
  cameraGranted: boolean;
  onOpenPermissions: () => void;
  onClose: () => void;
  onShare: (target: ShareTarget) => void;
  onOpenInPdfReader?: (file: File) => void;
  onNotify?: (message: string) => void;
  captureTitle?: string;
  onCaptureConfirm?: (result: { dataUrl: string; filter: ScanFilter }) => void;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('تعذّرت قراءة الصورة.'));
    reader.readAsDataURL(file);
  });
}

async function dataUrlToBytes(dataUrl: string): Promise<Uint8Array> {
  const base64 = dataUrl.split(',')[1] ?? '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Renders a scanned page with automatic/manual perspective rectification, rotation,
 * and document enhancement filter onto a JPEG data URL.
 */
async function renderFilteredScanJpg(page: ScannedPage, maxDim = 1800): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      let baseCanvas: HTMLCanvasElement;

      if (page.autoCropEnabled && page.quad) {
        baseCanvas = warpQuadToCanvas(img, page.quad, maxDim);
      } else {
        const naturalW = img.naturalWidth || img.width;
        const naturalH = img.naturalHeight || img.height;
        const scale = Math.min(1, maxDim / Math.max(naturalW, naturalH));
        baseCanvas = document.createElement('canvas');
        baseCanvas.width = Math.max(1, Math.round(naturalW * scale));
        baseCanvas.height = Math.max(1, Math.round(naturalH * scale));
        const bctx = baseCanvas.getContext('2d');
        if (!bctx) {
          reject(new Error('تعذّرت معالجة الصورة.'));
          return;
        }
        bctx.fillStyle = '#ffffff';
        bctx.fillRect(0, 0, baseCanvas.width, baseCanvas.height);
        bctx.drawImage(img, 0, 0, baseCanvas.width, baseCanvas.height);
      }

      const rot = ((page.rotation % 360) + 360) % 360;
      let outputCanvas = baseCanvas;
      if (rot !== 0) {
        const swap = rot === 90 || rot === 270;
        const rCanvas = document.createElement('canvas');
        rCanvas.width = swap ? baseCanvas.height : baseCanvas.width;
        rCanvas.height = swap ? baseCanvas.width : baseCanvas.height;
        const rctx = rCanvas.getContext('2d');
        if (rctx) {
          rctx.fillStyle = '#ffffff';
          rctx.fillRect(0, 0, rCanvas.width, rCanvas.height);
          rctx.translate(rCanvas.width / 2, rCanvas.height / 2);
          rctx.rotate((rot * Math.PI) / 180);
          rctx.drawImage(baseCanvas, -baseCanvas.width / 2, -baseCanvas.height / 2);
          outputCanvas = rCanvas;
        }
      }

      applyScanFilterToCanvas(outputCanvas, page.filter);
      const quality = page.filter === 'premium' ? 0.95 : 0.9;
      resolve(outputCanvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => reject(new Error('تعذّر تحميل الصورة الملتقطة.'));
    img.src = page.rawDataUrl;
  });
}

function defaultScanTitle(): string {
  const dateStr = new Date().toISOString().slice(0, 10);
  return `مستند-ممسوح-${dateStr}`;
}

function cloneQuad(q: DocumentQuad): DocumentQuad {
  return [
    { x: q[0].x, y: q[0].y },
    { x: q[1].x, y: q[1].y },
    { x: q[2].x, y: q[2].y },
    { x: q[3].x, y: q[3].y },
  ];
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function ScannerModal({
  open,
  cameraGranted,
  onOpenPermissions,
  onClose,
  onShare,
  onOpenInPdfReader,
  onNotify,
  captureTitle,
  onCaptureConfirm,
}: ScannerModalProps) {
  const [pages, setPages] = useState<ScannedPage[]>([]);
  const [selectedPageIdx, setSelectedPageIdx] = useState<number>(0);
  const [mode, setMode] = useState<'camera' | 'review'>('camera');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [defaultFilter, setDefaultFilter] = useState<ScanFilter>('premium');
  const [replacePageId, setReplacePageId] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [docTitle, setDocTitle] = useState<string>(defaultScanTitle);
  const [isBusy, setIsBusy] = useState(false);
  const [isDetecting, setIsDetecting] = useState(false);
  const [editingCorners, setEditingCorners] = useState(false);
  const [draftQuad, setDraftQuad] = useState<DocumentQuad | null>(null);
  const [liveQuad, setLiveQuad] = useState<DocumentQuad | null>(null);
  const [liveConfidence, setLiveConfidence] = useState(0);
  const [videoBox, setVideoBox] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const [loupeState, setLoupeState] = useState<{ x: number; y: number } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const videoContainerRef = useRef<HTMLDivElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cropBoxRef = useRef<HTMLDivElement | null>(null);
  const cropImgRef = useRef<HTMLImageElement | null>(null);
  const loupeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const liveQuadRef = useRef<DocumentQuad | null>(null);
  const dragStateRef = useRef<
    | { kind: 'corner'; idx: number }
    | { kind: 'edge'; idx: number; lastX: number; lastY: number }
    | null
  >(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(
    async (facing: 'environment' | 'user') => {
      stopCamera();
      setCameraError(null);
      if (!cameraGranted) {
        setCameraError('تم رفض إذن الكاميرا — فعّل الإذن من إدارة الأذونات لاستخدام الكاميرا المباشرة.');
        return;
      }
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraError('الكاميرا المباشرة غير متاحة في هذا المتصفح — يمكنك اختيار صور من الجهاز.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facing },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraActive(true);
      } catch {
        setCameraError('تعذّر تشغيل الكاميرا — تأكد من منح إذن الكاميرا في المتصفح أو استورد صوراً.');
        setCameraActive(false);
      }
    },
    [stopCamera, cameraGranted]
  );

  useEffect(() => {
    if (!open) {
      stopCamera();
      setEditingCorners(false);
      setLiveQuad(null);
      liveQuadRef.current = null;
      setLiveConfidence(0);
      return;
    }
    if (mode === 'camera') {
      void startCamera(facingMode);
    } else {
      stopCamera();
      setLiveQuad(null);
      liveQuadRef.current = null;
      setLiveConfidence(0);
    }
    return () => {
      stopCamera();
    };
  }, [open, mode, facingMode, startCamera, stopCamera]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (open && onCaptureConfirm) {
      setPages([]);
      setSelectedPageIdx(0);
      setReplacePageId(null);
      setEditingCorners(false);
      setMode('camera');
      setErrorMsg(null);
    }
  }, [open, onCaptureConfirm]);

  // CamScanner-style real-time document border tracking while live camera is running
  useEffect(() => {
    if (!open || mode !== 'camera' || !cameraActive) return;

    let cancelled = false;
    let missCount = 0;

    const updateVideoBox = () => {
      const video = videoRef.current;
      const box = videoContainerRef.current;
      if (!video || !box || video.videoWidth <= 0 || video.videoHeight <= 0) return;
      const cw = box.clientWidth;
      const ch = box.clientHeight;
      const vr = video.videoWidth / video.videoHeight;
      const cr = cw / Math.max(1, ch);
      if (vr > cr) {
        const w = cw;
        const h = cw / vr;
        setVideoBox({ left: 0, top: (ch - h) / 2, width: w, height: h });
      } else {
        const h = ch;
        const w = ch * vr;
        setVideoBox({ left: (cw - w) / 2, top: 0, width: w, height: h });
      }
    };

    const tick = () => {
      if (cancelled) return;
      const video = videoRef.current;
      if (!video || video.readyState < 2 || video.videoWidth <= 0) return;
      updateVideoBox();
      try {
        const res = detectDocumentWithConfidence(video, 220);
        if (res && res.confidence >= 0.25) {
          missCount = 0;
          const prev = liveQuadRef.current;
          const next = prev ? smoothQuad(prev, res.quad, 0.38) : res.quad;
          liveQuadRef.current = next;
          setLiveQuad(next);
          setLiveConfidence(res.confidence);
        } else {
          missCount += 1;
          if (missCount >= 4) {
            liveQuadRef.current = null;
            setLiveQuad(null);
            setLiveConfidence(0);
          }
        }
      } catch {
        // Ignore transient frame decode issues
      }
    };

    updateVideoBox();
    const timer = window.setInterval(tick, 200);
    window.addEventListener('resize', updateVideoBox);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('resize', updateVideoBox);
    };
  }, [open, mode, cameraActive]);

  // Draw floating 2.6× zoom magnifier loupe while dragging a corner handle
  useEffect(() => {
    if (!loupeState || !loupeCanvasRef.current || !cropImgRef.current) return;
    const canvas = loupeCanvasRef.current;
    const ctx = canvas.getContext('2d');
    const img = cropImgRef.current;
    if (!ctx || !img.complete || img.naturalWidth <= 0) return;

    const size = canvas.width;
    const zoom = 2.6;
    const natW = img.naturalWidth;
    const natH = img.naturalHeight;
    const srcSpan = Math.max(40, Math.min(natW, natH) / (zoom * 2.2));
    const cx = loupeState.x * natW;
    const cy = loupeState.y * natH;

    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(
      img,
      cx - srcSpan / 2,
      cy - srcSpan / 2,
      srcSpan,
      srcSpan,
      0,
      0,
      size,
      size
    );

    // Precision crosshair inside loupe
    const half = size / 2;
    ctx.strokeStyle = 'rgba(34, 197, 94, 0.95)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(half - 14, half);
    ctx.lineTo(half - 3, half);
    ctx.moveTo(half + 3, half);
    ctx.lineTo(half + 14, half);
    ctx.moveTo(half, half - 14);
    ctx.lineTo(half, half - 3);
    ctx.moveTo(half, half + 3);
    ctx.lineTo(half, half + 14);
    ctx.stroke();

    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(half, half, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }, [loupeState]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editingCorners) {
          setEditingCorners(false);
          return;
        }
        stopCamera();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, stopCamera, editingCorners]);

  const activePage = pages[selectedPageIdx] ?? null;

  // Render filtered & auto-cropped preview whenever active page settings change
  useEffect(() => {
    if (!activePage || mode !== 'review' || editingCorners) {
      if (!activePage) setPreviewUrl('');
      return;
    }
    let cancelled = false;
    renderFilteredScanJpg(activePage, 1100)
      .then((url) => {
        if (!cancelled) setPreviewUrl(url);
      })
      .catch(() => {
        if (!cancelled) setPreviewUrl(activePage.rawDataUrl);
      });
    return () => {
      cancelled = true;
    };
  }, [activePage, mode, editingCorners]);

  if (!open) return null;

  const handleClose = () => {
    stopCamera();
    setEditingCorners(false);
    onClose();
  };

  const createScannedPageWithAutoBorder = async (
    rawDataUrl: string,
    seedLiveQuad?: DocumentQuad | null
  ): Promise<ScannedPage> => {
    const detected = await detectDocumentQuadFromDataUrl(rawDataUrl);
    const chosen = detected ?? seedLiveQuad ?? null;
    return {
      id: `scan_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      rawDataUrl,
      rotation: 0,
      filter: defaultFilter,
      detectedQuad: chosen ? cloneQuad(chosen) : null,
      quad: chosen ? cloneQuad(chosen) : null,
      autoCropEnabled: Boolean(chosen),
      detectionStatus: chosen ? 'auto' : 'none',
    };
  };

  const handleCaptureFrame = async () => {
    if (!cameraGranted) {
      onNotify?.('إذن الكاميرا غير مفعّل — فعّله من الأذونات أولاً.');
      return;
    }
    const video = videoRef.current;
    if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) return;

    const lockedSeed = liveQuadRef.current ? cloneQuad(liveQuadRef.current) : null;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.94);

    setIsDetecting(true);
    try {
      const newPage = await createScannedPageWithAutoBorder(dataUrl, lockedSeed);
      if (replacePageId) {
        setPages((prev) =>
          prev.map((p) => (p.id === replacePageId ? { ...newPage, id: p.id } : p))
        );
        setReplacePageId(null);
        setMode('review');
        setEditingCorners(false);
        onNotify?.('تم تبديل لقطة المستند وضبط حدودها بنجاح.');
      } else {
        setPages((prev) => {
          const next = [...prev, newPage];
          setSelectedPageIdx(next.length - 1);
          return next;
        });
        setMode('review');
        setEditingCorners(false);
        onNotify?.(
          newPage.detectionStatus === 'auto'
            ? 'تم التقاط الصفحة وضبط حدودها تلقائياً.'
            : 'تم التقاط الصفحة بنجاح — يمكنك ضبط الحدود يدوياً إذا أردت.'
        );
      }
    } finally {
      setIsDetecting(false);
    }
  };

  const handleImportFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setErrorMsg(null);
    setIsBusy(true);
    setIsDetecting(true);
    try {
      const added: ScannedPage[] = [];
      let autoCount = 0;
      for (const file of Array.from(fileList)) {
        if (!file.type.startsWith('image/') && !/\.(png|jpe?g|webp|bmp)$/i.test(file.name)) {
          continue;
        }
        const dataUrl = await readFileAsDataUrl(file);
        const page = await createScannedPageWithAutoBorder(dataUrl);
        if (page.detectionStatus === 'auto') autoCount += 1;
        added.push(page);
      }
      if (added.length > 0) {
        if (replacePageId) {
          const replacement = added[0];
          setPages((prev) =>
            prev.map((p) => (p.id === replacePageId ? { ...replacement, id: p.id } : p))
          );
          setReplacePageId(null);
          onNotify?.('تم تبديل صورة المستند بنجاح.');
        } else {
          setPages((prev) => {
            const next = [...prev, ...added];
            setSelectedPageIdx(next.length - 1);
            return next;
          });
          onNotify?.(
            autoCount > 0
              ? `تمت إضافة ${toArabicDigits(added.length)} صفحة وضبط حدود ${toArabicDigits(autoCount)} تلقائياً.`
              : `تمت إضافة ${toArabicDigits(added.length)} صفحة للمسح الضوئي.`
          );
        }
        setMode('review');
        setEditingCorners(false);
      }
    } catch {
      setErrorMsg('تعذّرت قراءة بعض الصور المحددة.');
    } finally {
      setIsBusy(false);
      setIsDetecting(false);
    }
  };

  const handleStartReplaceActivePage = () => {
    if (!activePage) return;
    setReplacePageId(activePage.id);
    setEditingCorners(false);
    setMode('camera');
  };

  const rotateActivePage = () => {
    if (!activePage) return;
    setPages((prev) =>
      prev.map((p) => (p.id === activePage.id ? { ...p, rotation: (p.rotation + 90) % 360 } : p))
    );
  };

  const setActivePageFilter = (filter: ScanFilter) => {
    setDefaultFilter(filter);
    if (!activePage) return;
    setPages((prev) =>
      prev.map((p) => (p.id === activePage.id ? { ...p, filter } : p))
    );
  };

  const applyFilterToAll = (filter: ScanFilter) => {
    setDefaultFilter(filter);
    setPages((prev) => prev.map((p) => ({ ...p, filter })));
    onNotify?.('تم تطبيق المرشّح على جميع الصفحات الممسوحة.');
  };

  const toggleAutoCrop = () => {
    if (!activePage) return;
    if (!activePage.quad) {
      // No quad yet — open corner adjuster initialized to safe inset quad
      setDraftQuad(cloneQuad(activePage.detectedQuad ?? DEFAULT_MANUAL_QUAD));
      setEditingCorners(true);
      return;
    }
    setPages((prev) =>
      prev.map((p) =>
        p.id === activePage.id ? { ...p, autoCropEnabled: !p.autoCropEnabled } : p
      )
    );
  };

  const rerunAutoDetect = async () => {
    if (!activePage) return;
    setIsDetecting(true);
    try {
      const detected = await detectDocumentQuadFromDataUrl(activePage.rawDataUrl);
      if (detected) {
        setPages((prev) =>
          prev.map((p) =>
            p.id === activePage.id
              ? {
                  ...p,
                  detectedQuad: cloneQuad(detected),
                  quad: cloneQuad(detected),
                  autoCropEnabled: true,
                  detectionStatus: 'auto',
                }
              : p
          )
        );
        if (editingCorners) {
          setDraftQuad(cloneQuad(detected));
        }
        onNotify?.('تم اكتشاف حدود المستند وضبطها تلقائياً.');
      } else {
        onNotify?.('لم تظهر حدود واضحة — يمكنك تعديل الزوايا يدوياً.');
      }
    } finally {
      setIsDetecting(false);
    }
  };

  const startCornerEditing = () => {
    if (!activePage) return;
    setDraftQuad(cloneQuad(activePage.quad ?? activePage.detectedQuad ?? DEFAULT_MANUAL_QUAD));
    setEditingCorners(true);
  };

  const commitCornerEditing = () => {
    if (!activePage || !draftQuad) {
      setEditingCorners(false);
      setLoupeState(null);
      return;
    }
    const sorted = sortQuadCorners(draftQuad);
    if (!isConvexQuad(sorted)) {
      onNotify?.('ترتيب الزوايا غير صحيح — تأكد من عدم تقاطع الخطوط.');
      return;
    }
    setPages((prev) =>
      prev.map((p) =>
        p.id === activePage.id
          ? {
              ...p,
              quad: sorted,
              autoCropEnabled: true,
              detectionStatus: 'manual',
            }
          : p
      )
    );
    setEditingCorners(false);
    setLoupeState(null);
    onNotify?.('تم حفظ حدود المستند وقصّه بنجاح.');
  };

  const updateDragFromPointer = (clientX: number, clientY: number) => {
    const drag = dragStateRef.current;
    const box = cropBoxRef.current;
    if (!drag || !box) return;
    const rect = box.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = clamp01((clientX - rect.left) / rect.width);
    const ny = clamp01((clientY - rect.top) / rect.height);

    if (drag.kind === 'corner') {
      setDraftQuad((prev) => {
        if (!prev) return prev;
        const next: DocumentQuad = cloneQuad(prev);
        next[drag.idx] = { x: nx, y: ny };
        return next;
      });
      setLoupeState({ x: nx, y: ny });
    } else {
      const dx = nx - drag.lastX;
      const dy = ny - drag.lastY;
      drag.lastX = nx;
      drag.lastY = ny;
      setDraftQuad((prev) => (prev ? shiftQuadEdge(prev, drag.idx, dx, dy) : prev));
    }
  };

  const endDrag = () => {
    dragStateRef.current = null;
    setLoupeState(null);
  };

  const movePage = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= pages.length) return;
    setPages((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
    setSelectedPageIdx(target);
    setEditingCorners(false);
  };

  const removePage = (idx: number) => {
    setEditingCorners(false);
    setPages((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      if (next.length === 0) {
        setSelectedPageIdx(0);
        setMode('camera');
      } else {
        setSelectedPageIdx((curr) => Math.min(curr, next.length - 1));
      }
      return next;
    });
  };

  const buildScannedPdfBytes = async (): Promise<Uint8Array> => {
    const pdfDoc = await PDFDocument.create();
    pdfDoc.setTitle(docTitle.trim() || defaultScanTitle());

    for (const p of pages) {
      const exportMaxDim = p.filter === 'premium' ? 2400 : 1900;
      const jpgUrl = await renderFilteredScanJpg(p, exportMaxDim);
      const jpgBytes = await dataUrlToBytes(jpgUrl);
      const embedded = await pdfDoc.embedJpg(jpgBytes);
      const isLandscape = embedded.width > embedded.height;
      const pageW = isLandscape ? A4_HEIGHT_PT : A4_WIDTH_PT;
      const pageH = isLandscape ? A4_WIDTH_PT : A4_HEIGHT_PT;
      const page = pdfDoc.addPage([pageW, pageH]);
      const margin = 16;
      const scale = Math.min(
        (pageW - margin * 2) / embedded.width,
        (pageH - margin * 2) / embedded.height
      );
      const drawW = embedded.width * scale;
      const drawH = embedded.height * scale;
      page.drawImage(embedded, {
        x: (pageW - drawW) / 2,
        y: (pageH - drawH) / 2,
        width: drawW,
        height: drawH,
      });
    }

    return pdfDoc.save();
  };

  const handleConfirmSingleCapture = async () => {
    if (!onCaptureConfirm || !activePage) return;
    setErrorMsg(null);
    setIsBusy(true);
    try {
      // Preserve clean perspective-cropped original so DocumentsOrganizer can re-filter non-destructively
      const cleanCroppedUrl = await renderFilteredScanJpg(
        { ...activePage, filter: 'original' },
        activePage.filter === 'premium' ? 2400 : 1800
      );
      stopCamera();
      setEditingCorners(false);
      onCaptureConfirm({ dataUrl: cleanCroppedUrl, filter: activePage.filter });
    } catch {
      setErrorMsg('تعذّرت معالجة صورة المستمسك.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (pages.length === 0) return;
    setErrorMsg(null);
    setIsBusy(true);
    try {
      const bytes = await buildScannedPdfBytes();
      const safe = new Uint8Array(bytes.byteLength);
      safe.set(bytes);
      triggerDownload(
        new Blob([safe], { type: 'application/pdf' }),
        `${docTitle.trim() || defaultScanTitle()}.pdf`
      );
      onNotify?.('تم حفظ وتنزيل ملف PDF الممسوح ضوئياً بنجاح.');
    } catch {
      setErrorMsg('تعذّر إنشاء ملف PDF.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSharePdf = async () => {
    if (pages.length === 0) return;
    setErrorMsg(null);
    setIsBusy(true);
    try {
      const bytes = await buildScannedPdfBytes();
      onShare({ kind: 'pdf', title: docTitle.trim() || defaultScanTitle(), bytes });
    } catch {
      setErrorMsg('تعذّرت مشاركة ملف PDF.');
    } finally {
      setIsBusy(false);
    }
  };

  const handlePrintPdf = async () => {
    if (pages.length === 0) return;
    setErrorMsg(null);
    setIsBusy(true);
    try {
      const bytes = await buildScannedPdfBytes();
      const ok = printPdfBytes(bytes);
      if (!ok) {
        setErrorMsg('تعذّر فتح نافذة الطباعة. استخدم زر «تنزيل PDF».');
      }
    } catch {
      setErrorMsg('تعذّرت الطباعة.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleOpenInReader = async () => {
    if (!onOpenInPdfReader || pages.length === 0) return;
    setIsBusy(true);
    try {
      const bytes = await buildScannedPdfBytes();
      const safe = new Uint8Array(bytes.byteLength);
      safe.set(bytes);
      const file = new File([safe], `${docTitle.trim() || defaultScanTitle()}.pdf`, {
        type: 'application/pdf',
      });
      handleClose();
      onOpenInPdfReader(file);
    } catch {
      setErrorMsg('تعذّر فتح المستند الممسوح في قارئ PDF.');
    } finally {
      setIsBusy(false);
    }
  };

  const polygonPoints = (q: DocumentQuad): string =>
    q.map((p: NormalizedPoint) => `${(p.x * 100).toFixed(2)},${(p.y * 100).toFixed(2)}`).join(' ');

  const outerDimPath = (q: DocumentQuad): string => {
    const inner = q
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${(p.x * 100).toFixed(2)} ${(p.y * 100).toFixed(2)}`)
      .join(' ');
    return `M 0 0 H 100 V 100 H 0 Z ${inner} Z`;
  };

  const isDraftValid = draftQuad ? isConvexQuad(sortQuadCorners(draftQuad)) : true;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex flex-col bg-[var(--surface)] text-[var(--on-surface)]"
      role="dialog"
      aria-modal="true"
      aria-label="الماسح الضوئي (سكنر)"
    >
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--outline-variant)] bg-[var(--surface-card)] px-3 py-2.5 sm:px-4">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleClose}
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl bg-[var(--surface-low)] text-[var(--on-surface-variant)] hover:bg-[var(--surface-container)]"
            aria-label="إغلاق الماسح الضوئي"
          >
            <X className="h-5 w-5" />
          </button>
          <div className="flex items-center gap-2">
            <ScanLine className="h-5 w-5 text-[var(--primary)]" />
            <h2 className="text-sm font-extrabold sm:text-base">
              {captureTitle || 'سكنر المستندات'}
              {!onCaptureConfirm && pages.length > 0 ? ` (${toArabicDigits(pages.length)})` : ''}
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {pages.length > 0 && mode === 'review' && !editingCorners && (
            <>
              <button
                type="button"
                onClick={() => {
                  if (onCaptureConfirm && activePage) {
                    setReplacePageId(activePage.id);
                  }
                  setMode('camera');
                }}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-2.5 text-xs font-bold whitespace-nowrap hover:bg-[var(--surface-variant)]"
              >
                <Camera className="h-4 w-4 text-[var(--primary)]" />
                <span>{onCaptureConfirm ? 'إعادة التصوير' : 'مسح صفحة'}</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() =>
                  void (onCaptureConfirm ? handleConfirmSingleCapture() : handleDownloadPdf())
                }
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3.5 text-xs font-bold whitespace-nowrap text-[var(--on-primary)] hover:bg-[var(--primary-hover)] disabled:opacity-50"
              >
                {isBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : onCaptureConfirm ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                <span>{onCaptureConfirm ? 'حفظ على الورقة' : 'تنزيل PDF'}</span>
              </button>
            </>
          )}
          {mode === 'camera' && pages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setReplacePageId(null);
                setMode('review');
              }}
              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-[var(--primary)] px-3 text-xs font-bold text-[var(--on-primary)]"
            >
              <span>{replacePageId ? 'إلغاء التبديل' : `معاينة (${toArabicDigits(pages.length)})`}</span>
            </button>
          )}
        </div>
      </header>

      {errorMsg && (
        <div className="mx-auto mt-3 max-w-4xl rounded-xl bg-[var(--error-container)] px-4 py-2.5 text-xs font-bold text-[var(--on-error-container)]">
          {errorMsg}
        </div>
      )}

      {/* MODE 1: Live Camera Scanner */}
      {mode === 'camera' ? (
        <div className="relative flex flex-1 flex-col items-center justify-between overflow-hidden bg-[#121212] p-4">
          <div
            ref={videoContainerRef}
            className="relative flex w-full max-w-xl flex-1 items-center justify-center overflow-hidden rounded-2xl border border-[#4a5328] bg-black"
          >
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className={`h-full w-full object-contain ${cameraActive ? 'opacity-100' : 'opacity-0'}`}
            />

            {/* CamScanner-style live real-time detected border overlay */}
            {cameraActive && (
              <>
                {liveQuad && videoBox ? (
                  <svg
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    style={{
                      left: `${videoBox.left}px`,
                      top: `${videoBox.top}px`,
                      width: `${videoBox.width}px`,
                      height: `${videoBox.height}px`,
                    }}
                    className="pointer-events-none absolute transition-all duration-100"
                  >
                    <path
                      d={outerDimPath(liveQuad)}
                      fill="rgba(0, 0, 0, 0.36)"
                      fillRule="evenodd"
                    />
                    <polygon
                      points={polygonPoints(liveQuad)}
                      fill="rgba(34, 197, 94, 0.10)"
                      stroke={liveConfidence >= 0.42 ? '#22c55e' : '#f59e0b'}
                      strokeWidth="2.6"
                      vectorEffect="non-scaling-stroke"
                    />
                    {liveQuad.map((pt, idx) => (
                      <circle
                        key={`live_c_${idx}`}
                        cx={pt.x * 100}
                        cy={pt.y * 100}
                        r="1.9"
                        fill={liveConfidence >= 0.42 ? '#22c55e' : '#f59e0b'}
                        stroke="#ffffff"
                        strokeWidth="0.7"
                        vectorEffect="non-scaling-stroke"
                      />
                    ))}
                  </svg>
                ) : (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-6 rounded-xl border-2 border-dashed border-white/55"
                  />
                )}

                <span
                  className={`pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-full px-3 py-1 text-[11px] font-bold whitespace-nowrap shadow-lg backdrop-blur-sm transition-colors ${
                    liveQuad && liveConfidence >= 0.42
                      ? 'bg-[#166534]/90 text-white'
                      : 'bg-black/65 text-white/90'
                  }`}
                >
                  {replacePageId
                    ? 'جاري تصوير بديل للصفحة الحالية — اضغط للتصوير'
                    : liveQuad && liveConfidence >= 0.42
                      ? 'تم تحديد حدود المستند بدقة — اضغط للتصوير'
                      : 'وجّه الكاميرا نحو المستند لضبط الحدود تلقائياً'}
                </span>
              </>
            )}

            {isDetecting && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-black/65 text-white">
                <Loader2 className="h-8 w-8 animate-spin text-[#9e1b32]" />
                <span className="text-xs font-bold">جاري ضبط حدود المستند تلقائياً...</span>
              </div>
            )}

            {!cameraActive && !isDetecting && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center text-white">
                <span
                  className={`flex h-16 w-16 items-center justify-center rounded-full ${
                    cameraGranted ? 'bg-[#9e1b32]/90' : 'bg-[#4a5328]'
                  }`}
                >
                  {cameraGranted ? <Camera className="h-8 w-8" /> : <Lock className="h-8 w-8" />}
                </span>
                <p className="max-w-xs text-xs font-bold leading-relaxed text-white/85">
                  {cameraError || 'جاري تشغيل الكاميرا...'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {!cameraGranted ? (
                    <button
                      type="button"
                      onClick={onOpenPermissions}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#9e1b32] px-4 text-xs font-bold text-white hover:bg-[#7d1426]"
                    >
                      <ShieldCheck className="h-4 w-4" />
                      <span>إدارة وتفعيل إذن الكاميرا</span>
                    </button>
                  ) : (
                    <label className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#9e1b32] px-4 text-xs font-bold text-white hover:bg-[#7d1426]">
                      <Camera className="h-4 w-4" />
                      <span>التقاط بكاميرا الجهاز</span>
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                        onChange={(e) => {
                          void handleImportFiles(e.target.files);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  )}

                  <label className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl border border-white/30 bg-white/10 px-4 text-xs font-bold text-white hover:bg-white/20">
                    <ImagePlus className="h-4 w-4" />
                    <span>اختيار صور</span>
                    <input
                      type="file"
                      accept="image/*,.png,.jpg,.jpeg,.webp"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        void handleImportFiles(e.target.files);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* Camera Bottom Controls */}
          <div className="mt-4 flex w-full max-w-xl items-center justify-between gap-4 px-2">
            <label
              className="inline-flex h-12 w-12 cursor-pointer items-center justify-center rounded-full bg-white/12 text-white transition-colors hover:bg-white/25"
              title="استيراد صور"
            >
              <ImagePlus className="h-5 w-5" />
              <input
                type="file"
                accept="image/*,.png,.jpg,.jpeg,.webp"
                multiple
                className="hidden"
                onChange={(e) => {
                  void handleImportFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>

            <button
              type="button"
              disabled={!cameraActive || isDetecting || !cameraGranted}
              onClick={() => void handleCaptureFrame()}
              aria-label="التقاط المستند"
              className="flex h-16 w-16 items-center justify-center rounded-full border-4 border-white bg-[#9e1b32] shadow-lg transition-transform hover:scale-105 active:scale-95 disabled:opacity-40"
            >
              <span className="h-11 w-11 rounded-full border-2 border-white/60" />
            </button>

            <button
              type="button"
              disabled={!cameraGranted}
              onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
              title="تبديل الكاميرا"
              aria-label="تبديل الكاميرا"
              className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-white/12 text-white transition-colors hover:bg-white/25 disabled:opacity-35"
            >
              <SwitchCamera className="h-5 w-5" />
            </button>
          </div>
        </div>
      ) : (
        /* MODE 2: Review, Auto/Manual Borders, Enhance Filters, Reorder & Export */
        <div className="flex-1 overflow-auto p-4 lg:p-6">
          <div className="mx-auto grid max-w-6xl grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Controls Column */}
            <aside className="space-y-4 lg:col-span-5">
              <section className="space-y-3 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-4">
                <div className="space-y-1">
                  <label
                    htmlFor="scan-title"
                    className="block text-xs font-bold text-[var(--on-surface-variant)]"
                  >
                    اسم ملف PDF
                  </label>
                  <input
                    id="scan-title"
                    type="text"
                    value={docTitle}
                    onChange={(e) => setDocTitle(e.target.value)}
                    className="w-full rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3 py-2 text-sm font-bold outline-none focus:border-[var(--primary)]"
                  />
                </div>

                {/* Automatic Border Detection Controls */}
                {activePage && (
                  <div className="space-y-2 border-t border-[var(--outline-subtle)] pt-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--on-surface-variant)]">
                        <Crop className="h-3.5 w-3.5 text-[var(--primary)]" />
                        <span>ضبط الحدود تلقائياً</span>
                      </span>
                      <span
                        className={`rounded-lg px-2 py-0.5 text-[10px] font-bold ${
                          activePage.autoCropEnabled && activePage.quad
                            ? 'bg-[#3f4a20]/15 text-[#3f4a20] dark:bg-[#607036]/25 dark:text-[#d1e0a3]'
                            : 'bg-[var(--surface-low)] text-[var(--on-surface-variant)]'
                        }`}
                      >
                        {activePage.autoCropEnabled && activePage.quad
                          ? activePage.detectionStatus === 'auto'
                            ? 'مضبوط ذاتياً'
                            : 'مضبوط يدوياً'
                          : 'الصورة الكاملة'}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        disabled={isDetecting}
                        onClick={() => void rerunAutoDetect()}
                        className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-2 text-[11px] font-bold hover:border-[var(--primary)] disabled:opacity-50"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-[var(--primary)]" />
                        <span>ضبط ذاتي</span>
                      </button>

                      <button
                        type="button"
                        onClick={startCornerEditing}
                        className={`inline-flex min-h-[36px] items-center justify-center gap-1 rounded-xl border px-2 text-[11px] font-bold transition-colors ${
                          editingCorners
                            ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary)]'
                            : 'border-[var(--outline-variant)] bg-[var(--surface-low)] hover:border-[var(--primary)]'
                        }`}
                      >
                        <Crop className="h-3.5 w-3.5" />
                        <span>تعديل الزوايا</span>
                      </button>

                      <button
                        type="button"
                        onClick={toggleAutoCrop}
                        className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-2 text-[11px] font-bold hover:border-[var(--primary)]"
                      >
                        <Maximize2 className="h-3.5 w-3.5 text-[var(--primary)]" />
                        <span>{activePage.autoCropEnabled ? 'الأصلية' : 'تطبيق القص'}</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* 3 Document Image Modes: Original · Premium HD · Black & White */}
                <div className="space-y-2 border-t border-[var(--outline-subtle)] pt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[var(--on-surface-variant)]">
                      وضع صورة المستند
                    </span>
                    <button
                      type="button"
                      onClick={() => applyFilterToAll(activePage?.filter ?? defaultFilter)}
                      className="text-[11px] font-bold text-[var(--primary)] hover:underline"
                    >
                      تطبيق على الكل
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {SCAN_FILTERS.map((f) => {
                      const active = (activePage?.filter ?? defaultFilter) === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setActivePageFilter(f.id)}
                          className={`flex flex-col items-center justify-center rounded-xl border px-2 py-2.5 text-center transition-colors ${
                            active
                              ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary)] shadow-sm'
                              : 'border-[var(--outline-variant)] bg-[var(--surface-low)] hover:border-[var(--primary)]'
                          }`}
                        >
                          <span className="text-xs font-extrabold">{f.label}</span>
                          {f.hint && (
                            <span
                              className={`mt-0.5 text-[10px] font-bold ${
                                active ? 'text-white/85' : 'text-[var(--on-surface-variant)]'
                              }`}
                            >
                              {f.hint}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Active Page Actions */}
                {activePage && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-[var(--outline-subtle)] pt-3">
                    <button
                      type="button"
                      onClick={rotateActivePage}
                      className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3 text-xs font-bold hover:bg-[var(--surface-variant)]"
                    >
                      <RotateCw className="h-4 w-4 text-[var(--primary)]" />
                      <span>تدوير ٩٠°</span>
                    </button>
                    <label className="inline-flex min-h-[36px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3 text-xs font-bold hover:bg-[var(--surface-variant)]">
                      <ImagePlus className="h-4 w-4 text-[var(--primary)]" />
                      <span>إضافة صور</span>
                      <input
                        type="file"
                        accept="image/*,.png,.jpg,.jpeg,.webp"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          void handleImportFiles(e.target.files);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                )}

                {/* Export / Share / Print / Open in PDF Reader (hidden in single-capture mode) */}
                {!onCaptureConfirm && (
                  <div className="grid grid-cols-2 gap-2 border-t border-[var(--outline-subtle)] pt-3">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleSharePdf()}
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3 text-xs font-bold text-[var(--primary)] hover:bg-[var(--surface-variant)] disabled:opacity-50"
                    >
                      <Share2 className="h-4 w-4" />
                      <span>مشاركة</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handlePrintPdf()}
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3 text-xs font-bold hover:bg-[var(--surface-variant)] disabled:opacity-50"
                    >
                      <Printer className="h-4 w-4" />
                      <span>طباعة</span>
                    </button>
                    {onOpenInPdfReader && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleOpenInReader()}
                        className="col-span-2 inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-3 text-xs font-bold hover:border-[var(--primary)] disabled:opacity-50"
                      >
                        <Eye className="h-4 w-4 text-[var(--primary)]" />
                        <span>فتح في قارئ PDF (للكتابة بالقلم والتلوين)</span>
                      </button>
                    )}
                  </div>
                )}
              </section>

              {/* Pages Queue */}
              <section className="space-y-2.5 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] p-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold">الصفحات الممسوحة</h3>
                  <span className="font-mono-nums text-xs font-bold text-[var(--primary)]">
                    {toArabicDigits(pages.length)}
                  </span>
                </div>
                <div className="max-h-[260px] space-y-2 overflow-y-auto pl-1">
                  {pages.map((p, idx) => (
                    <div
                      key={p.id}
                      onClick={() => {
                        setEditingCorners(false);
                        setSelectedPageIdx(idx);
                      }}
                      className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border p-2 transition-colors ${
                        idx === selectedPageIdx
                          ? 'border-[var(--primary)] bg-[var(--surface-variant)]/50'
                          : 'border-transparent bg-[var(--surface-low)] hover:border-[var(--outline-variant)]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <img
                          src={p.rawDataUrl}
                          alt={`صفحة ${idx + 1}`}
                          className="h-11 w-9 shrink-0 rounded border border-black/15 object-cover"
                        />
                        <div className="min-w-0">
                          <span className="block text-xs font-bold">
                            صفحة {toArabicDigits(idx + 1)}
                          </span>
                          <span className="block text-[10px] text-[var(--on-surface-variant)]">
                            {p.autoCropEnabled && p.quad ? 'حدود مضبوطة' : 'صورة كاملة'}
                          </span>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={(e) => {
                            e.stopPropagation();
                            movePage(idx, -1);
                          }}
                          aria-label="تحريك لأعلى"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--surface-card)] disabled:opacity-35"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === pages.length - 1}
                          onClick={(e) => {
                            e.stopPropagation();
                            movePage(idx, 1);
                          }}
                          aria-label="تحريك لأسفل"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--surface-card)] disabled:opacity-35"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            removePage(idx);
                          }}
                          aria-label="حذف الصفحة"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--error-container)] text-[var(--on-error-container)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </aside>

            {/* Preview / Interactive Corner Adjuster Column */}
            <section className="flex min-h-[420px] flex-col items-center justify-center gap-3 rounded-2xl bg-[#2a3133] p-4 sm:p-6 lg:col-span-7">
              {editingCorners && activePage && draftQuad ? (
                <>
                  <div className="flex w-full max-w-xl items-center justify-between gap-2 text-white">
                    <span className="text-xs font-bold">
                      اسحب الزوايا أو أضلاع الإطار لضبط الحدود بدقة
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCorners(false);
                          setLoupeState(null);
                        }}
                        className="rounded-lg bg-white/15 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/25"
                      >
                        إلغاء
                      </button>
                      <button
                        type="button"
                        disabled={!isDraftValid}
                        onClick={commitCornerEditing}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#22c55e] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#16a34a] disabled:opacity-45"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>حفظ القص</span>
                      </button>
                    </div>
                  </div>

                  <div
                    ref={cropBoxRef}
                    className="relative inline-block max-h-[68vh] touch-none select-none overflow-hidden rounded-lg bg-black shadow-2xl"
                    onPointerMove={(e) => {
                      if (dragStateRef.current) {
                        updateDragFromPointer(e.clientX, e.clientY);
                      }
                    }}
                    onPointerUp={endDrag}
                    onPointerCancel={endDrag}
                  >
                    <img
                      ref={cropImgRef}
                      src={activePage.rawDataUrl}
                      alt="تعديل حدود المستند"
                      draggable={false}
                      className="block max-h-[68vh] w-auto max-w-full object-contain"
                    />
                    <svg
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                      className="pointer-events-none absolute inset-0 h-full w-full"
                    >
                      <path
                        d={outerDimPath(draftQuad)}
                        fill="rgba(0, 0, 0, 0.52)"
                        fillRule="evenodd"
                      />
                      <polygon
                        points={polygonPoints(draftQuad)}
                        fill={isDraftValid ? 'rgba(34, 197, 94, 0.08)' : 'rgba(239, 68, 68, 0.16)'}
                        stroke={isDraftValid ? '#22c55e' : '#ef4444'}
                        strokeWidth="2.4"
                        vectorEffect="non-scaling-stroke"
                      />
                    </svg>

                    {/* CamScanner 4 edge-midpoint parallel drag handles */}
                    {[0, 1, 2, 3].map((edgeIdx) => {
                      const a = draftQuad[edgeIdx];
                      const b = draftQuad[(edgeIdx + 1) % 4];
                      const mx = (a.x + b.x) / 2;
                      const my = (a.y + b.y) / 2;
                      const angleDeg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
                      return (
                        <button
                          key={`edge_${edgeIdx}`}
                          type="button"
                          aria-label={`تحريك الضلع ${edgeIdx + 1}`}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            const box = cropBoxRef.current;
                            if (!box) return;
                            const rect = box.getBoundingClientRect();
                            dragStateRef.current = {
                              kind: 'edge',
                              idx: edgeIdx,
                              lastX: clamp01((e.clientX - rect.left) / Math.max(1, rect.width)),
                              lastY: clamp01((e.clientY - rect.top) / Math.max(1, rect.height)),
                            };
                            (e.currentTarget as HTMLButtonElement).setPointerCapture(e.pointerId);
                          }}
                          onPointerMove={(e) => {
                            if (dragStateRef.current?.kind === 'edge' && dragStateRef.current.idx === edgeIdx) {
                              e.stopPropagation();
                              updateDragFromPointer(e.clientX, e.clientY);
                            }
                          }}
                          onPointerUp={(e) => {
                            e.stopPropagation();
                            endDrag();
                          }}
                          style={{
                            left: `${mx * 100}%`,
                            top: `${my * 100}%`,
                            transform: `translate(-50%, -50%) rotate(${angleDeg}deg)`,
                          }}
                          className={`absolute h-3 w-8 cursor-move rounded-full border-2 border-white shadow-md ${
                            isDraftValid ? 'bg-[#22c55e]' : 'bg-[#ef4444]'
                          }`}
                        />
                      );
                    })}

                    {/* CamScanner 4 corner handles */}
                    {draftQuad.map((pt, idx) => (
                      <button
                        key={idx}
                        type="button"
                        aria-label={`زاوية ${idx + 1}`}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          dragStateRef.current = { kind: 'corner', idx };
                          setLoupeState({ x: pt.x, y: pt.y });
                          (e.currentTarget as HTMLButtonElement).setPointerCapture(e.pointerId);
                        }}
                        onPointerMove={(e) => {
                          if (dragStateRef.current?.kind === 'corner' && dragStateRef.current.idx === idx) {
                            e.stopPropagation();
                            updateDragFromPointer(e.clientX, e.clientY);
                          }
                        }}
                        onPointerUp={(e) => {
                          e.stopPropagation();
                          endDrag();
                        }}
                        style={{
                          left: `${pt.x * 100}%`,
                          top: `${pt.y * 100}%`,
                        }}
                        className={`absolute h-7 w-7 -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-full border-[3px] border-white shadow-lg active:cursor-grabbing ${
                          isDraftValid ? 'bg-[#22c55e]' : 'bg-[#ef4444]'
                        }`}
                      />
                    ))}

                    {/* Floating 2.6× CamScanner Magnifier Loupe while dragging any corner */}
                    {loupeState && (
                      <div
                        className={`pointer-events-none absolute top-3 z-20 overflow-hidden rounded-full border-[3px] border-white shadow-2xl ${
                          loupeState.x < 0.5 ? 'right-3' : 'left-3'
                        }`}
                        style={{ width: 108, height: 108 }}
                      >
                        <canvas
                          ref={loupeCanvasRef}
                          width={108}
                          height={108}
                          className="h-full w-full"
                        />
                      </div>
                    )}
                  </div>
                </>
              ) : previewUrl ? (
                <div className="relative flex max-h-[75vh] w-full items-center justify-center overflow-hidden rounded-lg bg-white p-2 shadow-2xl">
                  {isDetecting && (
                    <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/35">
                      <Loader2 className="h-8 w-8 animate-spin text-white" />
                    </div>
                  )}

                  {/* Two floating action icons on the LEFT side of the captured document shot: Save & Replace */}
                  <div
                    className="absolute left-3 top-1/2 z-10 flex -translate-y-1/2 flex-col gap-2.5"
                    aria-label="خيارات لقطة المستند"
                  >
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void (onCaptureConfirm ? handleConfirmSingleCapture() : handleDownloadPdf())
                      }
                      title={onCaptureConfirm ? 'حفظ المستمسك على الورقة' : 'حفظ المستند'}
                      aria-label={onCaptureConfirm ? 'حفظ المستمسك على الورقة' : 'حفظ المستند'}
                      className="flex flex-col items-center justify-center gap-1 rounded-2xl border border-white/30 bg-[#3f4a20]/95 px-2.5 py-2.5 text-white shadow-xl backdrop-blur-sm transition-transform hover:scale-105 hover:bg-[#3f4a20] active:scale-95 disabled:opacity-50"
                    >
                      <Save className="h-5 w-5" />
                      <span className="text-[10px] font-extrabold leading-none">حفظ</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={handleStartReplaceActivePage}
                      title="تبديل لقطة المستند"
                      aria-label="تبديل لقطة المستند"
                      className="flex flex-col items-center justify-center gap-1 rounded-2xl border border-white/30 bg-[#9e1b32]/95 px-2.5 py-2.5 text-white shadow-xl backdrop-blur-sm transition-transform hover:scale-105 hover:bg-[#7d1426] active:scale-95 disabled:opacity-50"
                    >
                      <RefreshCw className="h-5 w-5" />
                      <span className="text-[10px] font-extrabold leading-none">تبديل</span>
                    </button>
                  </div>

                  <img
                    src={previewUrl}
                    alt={`معاينة الصفحة ${selectedPageIdx + 1}`}
                    className="max-h-[70vh] w-auto object-contain"
                  />
                </div>
              ) : (
                <Loader2 className="h-8 w-8 animate-spin text-white/70" />
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
