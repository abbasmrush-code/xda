import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PDFDocument, rgb } from 'pdf-lib';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Camera,
  Copy,
  Download,
  ImagePlus,
  Loader2,
  Lock,
  Plus,
  Printer,
  RotateCw,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import type { ShareTarget } from '../types';
import {
  applyScanFilterToCanvas,
  detectDocumentQuadFromDataUrl,
  warpQuadToCanvas,
  type ScanFilter,
} from '../lib/documentScanner';
import { toArabicDigits } from '../lib/researchStructure';
import { printPdfBytes, triggerDownload } from '../lib/shareFile';
import { ScannerModal } from './ScannerModal';

const MM_TO_PT = 72 / 25.4;
const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;
const A4_WIDTH_PT = A4_WIDTH_MM * MM_TO_PT;
const A4_HEIGHT_PT = A4_HEIGHT_MM * MM_TO_PT;
const PAGE_MARGIN_MM = 10;
const ITEM_GAP_MM = 6;

interface IraqiDocumentSpec {
  id: string;
  label: string;
  note: string;
  widthMm: number;
  heightMm: number;
  fullPage?: boolean;
}

const IRAQI_DOCUMENTS: IraqiDocumentSpec[] = [
  {
    id: 'national_id',
    label: 'البطاقة الوطنية الموحدة',
    note: 'حجم بطاقة قياسي (CR80)',
    widthMm: 85.6,
    heightMm: 54,
  },
  {
    id: 'housing_card',
    label: 'بطاقة السكن',
    note: 'البطاقة العراقية المغلفة',
    widthMm: 91,
    heightMm: 60,
  },
  {
    id: 'ration_card',
    label: 'البطاقة التموينية',
    note: 'الورقة / الدفتر القياسي (A5)',
    widthMm: 148,
    heightMm: 210,
  },
  {
    id: 'passport',
    label: 'جواز السفر العراقي',
    note: 'صفحة البيانات / الجواز المغلق (B7)',
    widthMm: 125,
    heightMm: 88,
  },
  {
    id: 'driving_license',
    label: 'إجازة السوق',
    note: 'البطاقة الذكية القياسية (CR80)',
    widthMm: 85.6,
    heightMm: 54,
  },
  {
    id: 'civil_id',
    label: 'هوية الأحوال المدنية',
    note: 'الورقية القديمة',
    widthMm: 105,
    heightMm: 75,
  },
  {
    id: 'citizenship_cert',
    label: 'شهادة الجنسية العراقية',
    note: 'الورقية الرسمية',
    widthMm: 130,
    heightMm: 180,
  },
  {
    id: 'voter_employee_card',
    label: 'بطاقة الناخب / الموظف / الطالب',
    note: 'حجم البطاقة القياسية (CR80)',
    widthMm: 85.6,
    heightMm: 54,
  },
  {
    id: 'personal_photo',
    label: 'صورة شخصية (معاملة / جواز)',
    note: 'خلفية بيضاء قياسية',
    widthMm: 35,
    heightMm: 45,
  },
  {
    id: 'official_a4',
    label: 'وثيقة دراسية / تأييد رسمي',
    note: 'ورقة A4 كاملة',
    widthMm: 210,
    heightMm: 297,
    fullPage: true,
  },
];

const FILTER_OPTIONS: Array<{ id: ScanFilter; label: string }> = [
  { id: 'original', label: 'الأصلية' },
  { id: 'premium', label: 'البريميوم' },
  { id: 'bw', label: 'الأبيض والأسود' },
];

type DocSide = 'أمام' | 'خلف';

interface OrganizedIdItem {
  id: string;
  specId: string;
  label: string;
  side?: DocSide;
  sheetIndex: number;
  widthMm: number;
  heightMm: number;
  fullPage?: boolean;
  dataUrl: string;
  rotation: number;
}

interface PlacedItem {
  item: OrganizedIdItem;
  index: number;
  xMm: number;
  yMm: number;
  wMm: number;
  hMm: number;
}

interface PackedPage {
  key: string;
  sheetIndex: number;
  isOverflow: boolean;
  placements: PlacedItem[];
}

function getEffectiveSizeMm(item: OrganizedIdItem): { wMm: number; hMm: number } {
  const rot = ((item.rotation % 360) + 360) % 360;
  const swap = rot === 90 || rot === 270;
  return swap
    ? { wMm: item.heightMm, hMm: item.widthMm }
    : { wMm: item.widthMm, hMm: item.heightMm };
}

function packSheetsToA4Pages(items: OrganizedIdItem[], sheetCount: number): PackedPage[] {
  const printableW = A4_WIDTH_MM - PAGE_MARGIN_MM * 2;
  const printableH = A4_HEIGHT_MM - PAGE_MARGIN_MM * 2;
  const maxItemSheet = items.reduce((m, it) => Math.max(m, it.sheetIndex), 0);
  const totalSheets = Math.max(1, sheetCount, maxItemSheet + 1);
  const result: PackedPage[] = [];

  for (let sheetIdx = 0; sheetIdx < totalSheets; sheetIdx += 1) {
    const sheetEntries = items
      .map((item, index) => ({ item, index }))
      .filter((entry) => entry.item.sheetIndex === sheetIdx);

    if (sheetEntries.length === 0) {
      result.push({
        key: `sheet_${sheetIdx}_empty`,
        sheetIndex: sheetIdx,
        isOverflow: false,
        placements: [],
      });
      continue;
    }

    let subIndex = 0;
    let currentPlacements: PlacedItem[] = [];
    let cursorX = PAGE_MARGIN_MM;
    let cursorY = PAGE_MARGIN_MM;
    let rowHeight = 0;

    const flushSubPage = () => {
      if (currentPlacements.length > 0) {
        result.push({
          key: `sheet_${sheetIdx}_sub_${subIndex}`,
          sheetIndex: sheetIdx,
          isOverflow: subIndex > 0,
          placements: currentPlacements,
        });
        subIndex += 1;
        currentPlacements = [];
      }
      cursorX = PAGE_MARGIN_MM;
      cursorY = PAGE_MARGIN_MM;
      rowHeight = 0;
    };

    sheetEntries.forEach(({ item, index }) => {
      const isFull = Boolean(item.fullPage) || (item.widthMm >= 200 && item.heightMm >= 285);
      if (isFull) {
        flushSubPage();
        result.push({
          key: `sheet_${sheetIdx}_sub_${subIndex}`,
          sheetIndex: sheetIdx,
          isOverflow: subIndex > 0,
          placements: [{ item, index, xMm: 0, yMm: 0, wMm: A4_WIDTH_MM, hMm: A4_HEIGHT_MM }],
        });
        subIndex += 1;
        return;
      }

      let { wMm, hMm } = getEffectiveSizeMm(item);
      if (wMm > printableW || hMm > printableH) {
        const clampScale = Math.min(printableW / wMm, printableH / hMm);
        wMm *= clampScale;
        hMm *= clampScale;
      }

      if (cursorX + wMm > PAGE_MARGIN_MM + printableW + 0.01 && currentPlacements.length > 0) {
        cursorX = PAGE_MARGIN_MM;
        cursorY += rowHeight + ITEM_GAP_MM;
        rowHeight = 0;
      }

      if (cursorY + hMm > PAGE_MARGIN_MM + printableH + 0.01 && currentPlacements.length > 0) {
        flushSubPage();
      }

      currentPlacements.push({ item, index, xMm: cursorX, yMm: cursorY, wMm, hMm });
      cursorX += wMm + ITEM_GAP_MM;
      rowHeight = Math.max(rowHeight, hMm);
    });

    flushSubPage();
  }

  return result;
}

const DB_NAME = 'kalimat_id_docs_v1';
const DB_VERSION = 1;
const STORE_NAME = 'items';

function openDocsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveOrganizerState(payload: {
  items: OrganizedIdItem[];
  sheetTitle: string;
  filter: ScanFilter;
  sheetCount: number;
}): Promise<void> {
  try {
    const db = await openDocsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({ key: 'state', ...payload });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore storage errors
  }
}

async function loadOrganizerState(): Promise<{
  items: OrganizedIdItem[];
  sheetTitle: string;
  filter: ScanFilter;
  sheetCount: number;
} | null> {
  try {
    const db = await openDocsDb();
    const res = await new Promise<Record<string, unknown> | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get('state');
      req.onsuccess = () => resolve((req.result as Record<string, unknown> | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (!res) return null;

    const rawItems = Array.isArray(res.items) ? res.items : [];
    const normalizedItems: OrganizedIdItem[] = rawItems
      .map((entry) => {
        const obj = entry as Partial<OrganizedIdItem>;
        const matched = IRAQI_DOCUMENTS.find(
          (d) => d.id === obj.specId || (typeof obj.label === 'string' && obj.label.startsWith(d.label))
        );
        return {
          id: typeof obj.id === 'string' ? obj.id : `iddoc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          specId: matched?.id ?? (typeof obj.specId === 'string' ? obj.specId : 'national_id'),
          label: typeof obj.label === 'string' ? obj.label : matched?.label ?? 'البطاقة الوطنية الموحدة',
          side: obj.side === 'أمام' || obj.side === 'خلف' ? obj.side : undefined,
          sheetIndex: typeof obj.sheetIndex === 'number' && obj.sheetIndex >= 0 ? Math.floor(obj.sheetIndex) : 0,
          widthMm: typeof obj.widthMm === 'number' && obj.widthMm > 0 ? obj.widthMm : matched?.widthMm ?? 85.6,
          heightMm: typeof obj.heightMm === 'number' && obj.heightMm > 0 ? obj.heightMm : matched?.heightMm ?? 54,
          fullPage: Boolean(obj.fullPage ?? matched?.fullPage),
          dataUrl: typeof obj.dataUrl === 'string' ? obj.dataUrl : '',
          rotation: typeof obj.rotation === 'number' ? obj.rotation : 0,
        };
      })
      .filter((it) => Boolean(it.dataUrl));

    const maxSheet = normalizedItems.reduce((m, it) => Math.max(m, it.sheetIndex), 0);
    const savedCount = typeof res.sheetCount === 'number' && res.sheetCount >= 1 ? Math.floor(res.sheetCount) : 1;

    return {
      items: normalizedItems,
      sheetTitle: typeof res.sheetTitle === 'string' ? res.sheetTitle : 'مستمسكات رسمية',
      filter: (['original', 'premium', 'bw'].includes(String(res.filter))
        ? String(res.filter)
        : 'premium') as ScanFilter,
      sheetCount: Math.max(1, savedCount, maxSheet + 1),
    };
  } catch {
    return null;
  }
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

async function renderItemJpg(
  dataUrl: string,
  rotation: number,
  filter: ScanFilter,
  maxDim = 1600
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const rot = ((rotation % 360) + 360) % 360;
      const swap = rot === 90 || rot === 270;
      const nw = img.naturalWidth || img.width;
      const nh = img.naturalHeight || img.height;
      const scale = Math.min(1, maxDim / Math.max(nw, nh));
      const dw = Math.max(1, Math.round(nw * scale));
      const dh = Math.max(1, Math.round(nh * scale));

      const canvas = document.createElement('canvas');
      canvas.width = swap ? dh : dw;
      canvas.height = swap ? dw : dh;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('تعذّرت معالجة الصورة.'));
        return;
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((rot * Math.PI) / 180);
      ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);

      applyScanFilterToCanvas(canvas, filter);
      resolve(canvas.toDataURL('image/jpeg', filter === 'premium' ? 0.94 : 0.88));
    };
    img.onerror = () => reject(new Error('تعذّر تحميل الصورة.'));
    img.src = dataUrl;
  });
}

async function autoCropIfDetected(rawDataUrl: string): Promise<string> {
  try {
    const quad = await detectDocumentQuadFromDataUrl(rawDataUrl);
    if (!quad) return rawDataUrl;
    return await new Promise<string>((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const warped = warpQuadToCanvas(img, quad, 1600);
          resolve(warped.toDataURL('image/jpeg', 0.92));
        } catch {
          resolve(rawDataUrl);
        }
      };
      img.onerror = () => resolve(rawDataUrl);
      img.src = rawDataUrl;
    });
  } catch {
    return rawDataUrl;
  }
}

function formatCm(mm: number): string {
  const cm = Math.round((mm / 10) * 100) / 100;
  return toArabicDigits(cm);
}

interface DocumentsOrganizerProps {
  cameraGranted: boolean;
  onOpenPermissions: () => void;
  onShare: (target: ShareTarget) => void;
  onNotify?: (message: string) => void;
}

export function DocumentsOrganizer({
  cameraGranted,
  onOpenPermissions,
  onShare,
  onNotify,
}: DocumentsOrganizerProps) {
  const [items, setItems] = useState<OrganizedIdItem[]>([]);
  const [sheetCount, setSheetCount] = useState(1);
  const [targetSheetIndex, setTargetSheetIndex] = useState(0);
  const [sheetTitle, setSheetTitle] = useState('مستمسكات رسمية');
  const [filter, setFilter] = useState<ScanFilter>('premium');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [sourceMode, setSourceMode] = useState<'camera' | 'storage' | null>(null);
  const [smartCameraTarget, setSmartCameraTarget] = useState<{
    spec: IraqiDocumentSpec;
    side: DocSide;
    sheetIndex: number;
  } | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const modalRef = useRef<HTMLDivElement>(null);

  const handleSmartCaptureConfirm = useCallback(
    (result: { dataUrl: string; filter: ScanFilter }) => {
      if (!smartCameraTarget) return;
      const { spec, side, sheetIndex } = smartCameraTarget;
      const newItem: OrganizedIdItem = {
        id: `iddoc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        specId: spec.id,
        label: `${spec.label} (${side})`,
        side,
        sheetIndex,
        widthMm: spec.widthMm,
        heightMm: spec.heightMm,
        fullPage: spec.fullPage,
        dataUrl: result.dataUrl,
        rotation: 0,
      };
      setItems((prev) => [...prev, newItem]);
      setFilter(result.filter);
      setSelectedItemId(newItem.id);
      setSmartCameraTarget(null);
      onNotify?.(
        `تمت إضافة ${spec.label} (${side}) بعد تحديد الحواف بدقة (${formatCm(spec.widthMm)}×${formatCm(spec.heightMm)} سم).`
      );
    },
    [smartCameraTarget, onNotify]
  );

  const handleCloseSmartCamera = useCallback(() => {
    setSmartCameraTarget(null);
  }, []);

  useEffect(() => {
    let active = true;
    loadOrganizerState().then((saved) => {
      if (!active) return;
      if (saved) {
        setItems(saved.items);
        setSheetTitle(saved.sheetTitle);
        setFilter(saved.filter);
        setSheetCount(saved.sheetCount);
      }
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!loaded) return;
    void saveOrganizerState({ items, sheetTitle, filter, sheetCount });
  }, [items, sheetTitle, filter, sheetCount, loaded]);

  useEffect(() => {
    if (!pickerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPickerOpen(false);
        setSourceMode(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pickerOpen]);

  const pages = useMemo(() => packSheetsToA4Pages(items, sheetCount), [items, sheetCount]);
  const selectedItemIndex = items.findIndex((it) => it.id === selectedItemId);
  const selectedItem = selectedItemIndex >= 0 ? items[selectedItemIndex] : null;
  const nonEmptyPages = useMemo(() => pages.filter((p) => p.placements.length > 0), [pages]);

  const openPickerForSheet = (sheetIdx: number) => {
    setTargetSheetIndex(sheetIdx);
    setSourceMode(null);
    setPickerOpen(true);
  };

  const closePicker = () => {
    setPickerOpen(false);
    setSourceMode(null);
  };

  const handleAddSheet = () => {
    setSheetCount((prev) => prev + 1);
    onNotify?.(`تمت إضافة ورقة A4 رقم ${toArabicDigits(sheetCount + 1)}.`);
  };

  const handleRemoveEmptySheet = (sheetIdx: number) => {
    if (sheetCount <= 1) return;
    const hasItems = items.some((it) => it.sheetIndex === sheetIdx);
    if (hasItems) return;
    setItems((prev) =>
      prev.map((it) =>
        it.sheetIndex > sheetIdx ? { ...it, sheetIndex: it.sheetIndex - 1 } : it
      )
    );
    setSheetCount((prev) => Math.max(1, prev - 1));
  };

  const handleAddFiles = async (
    fileList: FileList | null,
    spec: IraqiDocumentSpec,
    side: DocSide
  ) => {
    if (!fileList || fileList.length === 0) return;
    setIsBusy(true);
    try {
      const added: OrganizedIdItem[] = [];
      for (const file of Array.from(fileList)) {
        if (!file.type.startsWith('image/') && !/\.(png|jpe?g|webp|bmp)$/i.test(file.name)) {
          continue;
        }
        const raw = await readFileAsDataUrl(file);
        const cropped = await autoCropIfDetected(raw);
        added.push({
          id: `iddoc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          specId: spec.id,
          label: `${spec.label} (${side})`,
          side,
          sheetIndex: targetSheetIndex,
          widthMm: spec.widthMm,
          heightMm: spec.heightMm,
          fullPage: spec.fullPage,
          dataUrl: cropped,
          rotation: 0,
        });
      }
      if (added.length > 0) {
        setItems((prev) => [...prev, ...added]);
        setSelectedItemId(added[added.length - 1].id);
        closePicker();
        onNotify?.(
          `تمت إضافة ${spec.label} (${side}) بحجمه الحقيقي (${formatCm(spec.widthMm)}×${formatCm(spec.heightMm)} سم).`
        );
      }
    } catch {
      onNotify?.('تعذّرت قراءة بعض الصور.');
    } finally {
      setIsBusy(false);
    }
  };

  const rotateItem = (id: string) => {
    setItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, rotation: (it.rotation + 90) % 360 } : it))
    );
  };

  const duplicateItem = (item: OrganizedIdItem) => {
    const copy: OrganizedIdItem = {
      ...item,
      id: `iddoc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    };
    setItems((prev) => {
      const idx = prev.findIndex((x) => x.id === item.id);
      if (idx < 0) return [...prev, copy];
      const next = [...prev];
      next.splice(idx + 1, 0, copy);
      return next;
    });
    setSelectedItemId(copy.id);
  };

  const updateLabel = (id: string, label: string) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, label } : it)));
  };

  const moveItem = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= items.length) return;
    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const removeItem = (id: string) => {
    setItems((prev) => prev.filter((it) => it.id !== id));
    if (selectedItemId === id) setSelectedItemId(null);
  };

  const buildOrganizedPdfBytes = async (): Promise<Uint8Array> => {
    const pdfDoc = await PDFDocument.create();
    pdfDoc.setTitle(sheetTitle.trim() || 'مستمسكات رسمية');

    for (const packedPage of nonEmptyPages) {
      const page = pdfDoc.addPage([A4_WIDTH_PT, A4_HEIGHT_PT]);
      for (const placed of packedPage.placements) {
        const { item, xMm, yMm, wMm, hMm } = placed;
        const jpgUrl = await renderItemJpg(item.dataUrl, item.rotation, filter, 1600);
        const bytes = await dataUrlToBytes(jpgUrl);
        const embedded = await pdfDoc.embedJpg(bytes);

        const boxXPt = xMm * MM_TO_PT;
        const boxWPt = wMm * MM_TO_PT;
        const boxHPt = hMm * MM_TO_PT;
        const boxYPt = A4_HEIGHT_PT - (yMm + hMm) * MM_TO_PT;

        const scale = Math.min(boxWPt / embedded.width, boxHPt / embedded.height);
        const drawW = embedded.width * scale;
        const drawH = embedded.height * scale;

        page.drawImage(embedded, {
          x: boxXPt + (boxWPt - drawW) / 2,
          y: boxYPt + (boxHPt - drawH) / 2,
          width: drawW,
          height: drawH,
        });

        if (!item.fullPage && !(item.widthMm >= 200 && item.heightMm >= 285)) {
          page.drawRectangle({
            x: boxXPt,
            y: boxYPt,
            width: boxWPt,
            height: boxHPt,
            borderColor: rgb(0.68, 0.72, 0.76),
            borderWidth: 0.6,
            borderDashArray: [3, 2],
          });
        }
      }
    }

    return pdfDoc.save();
  };

  const handleDownloadPdf = async () => {
    if (nonEmptyPages.length === 0) return;
    setIsBusy(true);
    try {
      const bytes = await buildOrganizedPdfBytes();
      const safe = new Uint8Array(bytes.byteLength);
      safe.set(bytes);
      triggerDownload(
        new Blob([safe], { type: 'application/pdf' }),
        `${sheetTitle.trim() || 'مستمسكات-رسمية'}.pdf`
      );
      onNotify?.('تم تنزيل أوراق المستمسكات A4 بالمقاسات الحقيقية.');
    } catch {
      onNotify?.('تعذّر إنشاء ملف PDF للمستمسكات.');
    } finally {
      setIsBusy(false);
    }
  };

  const handlePrintPdf = async () => {
    if (nonEmptyPages.length === 0) return;
    setIsBusy(true);
    try {
      const bytes = await buildOrganizedPdfBytes();
      const ok = printPdfBytes(bytes);
      if (!ok) onNotify?.('تعذّر فتح نافذة الطباعة — استخدم زر تنزيل PDF.');
    } catch {
      onNotify?.('تعذّرت الطباعة.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSharePdf = async () => {
    if (nonEmptyPages.length === 0) return;
    setIsBusy(true);
    try {
      const bytes = await buildOrganizedPdfBytes();
      onShare({ kind: 'pdf', title: sheetTitle.trim() || 'مستمسكات رسمية', bytes });
    } catch {
      onNotify?.('تعذّرت مشاركة ملف المستمسكات.');
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* A4 Sheets */}
      <div className="space-y-5">
        {pages.map((page, pageIdx) => {
          const isEmpty = page.placements.length === 0;
          const canDeleteEmpty = isEmpty && sheetCount > 1 && !page.isOverflow;

          return (
            <div key={page.key} className="space-y-2">
              {/* Subtle sheet header when multiple sheets or sheet has items */}
              {(pages.length > 1 || !isEmpty) && (
                <div className="mx-auto flex w-full max-w-[420px] items-center justify-between gap-2 px-1 text-[11px] font-bold text-[var(--on-surface-variant)]">
                  <span>
                    ورقة A4 رقم {toArabicDigits(pageIdx + 1)}
                    {page.isOverflow ? ' (تابع)' : ''}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {!isEmpty && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openPickerForSheet(page.sheetIndex)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--primary)]/50 bg-[var(--surface-low)] px-2.5 py-1 text-[11px] font-bold text-[var(--primary)] hover:bg-[var(--surface-container)]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>إضافة مستمسك</span>
                      </button>
                    )}
                    {canDeleteEmpty && (
                      <button
                        type="button"
                        onClick={() => handleRemoveEmptySheet(page.sheetIndex)}
                        aria-label="حذف الورقة الفارغة"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--error-container)] text-[var(--on-error-container)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {isEmpty ? (
                /* Empty Sheet: Single A4 paper icon with + inside */
                <div className="flex justify-center py-1">
                  <button
                    type="button"
                    onClick={() => openPickerForSheet(page.sheetIndex)}
                    disabled={isBusy}
                    aria-label="إضافة مستمسك إلى ورقة A4"
                    className="group relative flex aspect-[210/297] w-40 flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-[var(--primary)]/70 bg-white shadow-sm transition-all duration-150 hover:scale-[1.03] hover:border-[var(--primary)] hover:shadow-md active:scale-[0.98] disabled:opacity-55 sm:w-44"
                  >
                    <span
                      aria-hidden="true"
                      className="absolute top-0 left-0 h-7 w-7 border-r border-b border-[var(--primary)]/35 bg-[var(--surface-low)]"
                      style={{ clipPath: 'polygon(0 0, 100% 0, 0 100%)' }}
                    />
                    <span className="font-mono-nums absolute top-2 right-2.5 text-[10px] font-extrabold tracking-wider text-[var(--primary)]/80">
                      A4
                    </span>
                    <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--primary)]/10 text-[var(--primary)] transition-colors group-hover:bg-[var(--primary)] group-hover:text-[var(--on-primary)]">
                      {isBusy ? (
                        <Loader2 className="h-7 w-7 animate-spin" />
                      ) : (
                        <Plus className="h-8 w-8 stroke-[2.5]" />
                      )}
                    </span>
                    <span className="mt-3 text-xs font-extrabold text-[var(--on-surface)]">
                      إضافة مستمسك
                    </span>
                    <span className="mt-0.5 font-mono-nums text-[10px] text-[var(--on-surface-variant)]">
                      21 × 29.7 سم
                    </span>
                  </button>
                </div>
              ) : (
                /* Filled A4 Sheet preview (exact relative mm positions) */
                <div className="relative mx-auto aspect-[210/297] w-full max-w-[420px] overflow-hidden rounded-lg border border-[var(--outline-variant)] bg-white shadow-sm">
                  {page.placements.map((placed) => {
                    const isSelected = placed.item.id === selectedItemId;
                    const leftPct = (placed.xMm / A4_WIDTH_MM) * 100;
                    const topPct = (placed.yMm / A4_HEIGHT_MM) * 100;
                    const widthPct = (placed.wMm / A4_WIDTH_MM) * 100;
                    const heightPct = (placed.hMm / A4_HEIGHT_MM) * 100;
                    const isFull =
                      Boolean(placed.item.fullPage) ||
                      (placed.item.widthMm >= 200 && placed.item.heightMm >= 285);

                    return (
                      <button
                        key={placed.item.id}
                        type="button"
                        onClick={() =>
                          setSelectedItemId(isSelected ? null : placed.item.id)
                        }
                        title={`${placed.item.label} — ${formatCm(placed.wMm)}×${formatCm(placed.hMm)} سم`}
                        style={{
                          left: `${leftPct}%`,
                          top: `${topPct}%`,
                          width: `${widthPct}%`,
                          height: `${heightPct}%`,
                        }}
                        className={`absolute overflow-hidden bg-white transition-shadow ${
                          isSelected
                            ? 'z-10 shadow-md ring-2 ring-[var(--primary)]'
                            : isFull
                            ? ''
                            : 'border border-dashed border-slate-400/70 hover:ring-1 hover:ring-[var(--primary)]/60'
                        }`}
                      >
                        <img
                          src={placed.item.dataUrl}
                          alt={placed.item.label}
                          style={{
                            transform: `rotate(${placed.item.rotation}deg)`,
                            filter:
                              filter === 'bw'
                                ? 'grayscale(1) contrast(1.45) brightness(1.08)'
                                : filter === 'premium'
                                ? 'contrast(1.12) brightness(1.04) saturate(1.08)'
                                : undefined,
                          }}
                          className="h-full w-full object-contain"
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {/* Add New A4 Sheet (+) Button directly beneath the A4 paper */}
        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={handleAddSheet}
            aria-label="إضافة ورقة A4 جديدة"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-full border-2 border-dashed border-[var(--primary)]/65 bg-[var(--surface-low)] px-5 text-xs font-extrabold text-[var(--primary)] transition-all hover:border-[var(--primary)] hover:bg-[var(--surface-container)] active:scale-[0.98]"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            <span>إضافة ورقة A4</span>
          </button>
        </div>
      </div>

      {/* Selected Item Quick Controls */}
      {selectedItem && (
        <div className="space-y-2.5 rounded-xl border border-[var(--primary)]/40 bg-[var(--surface-low)] p-3">
          <div className="flex items-center justify-between gap-2">
            <input
              type="text"
              value={selectedItem.label}
              onChange={(e) => updateLabel(selectedItem.id, e.target.value)}
              aria-label="اسم المستمسك"
              className="min-w-0 flex-1 rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-card)] px-2.5 py-1.5 text-xs font-bold outline-none focus:border-[var(--primary)]"
            />
            <span className="shrink-0 font-mono-nums text-[11px] font-bold text-[var(--primary)]">
              {formatCm(getEffectiveSizeMm(selectedItem).wMm)}×
              {formatCm(getEffectiveSizeMm(selectedItem).hMm)} سم
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => rotateItem(selectedItem.id)}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-card)] px-2.5 text-xs font-bold hover:border-[var(--primary)]"
            >
              <RotateCw className="h-3.5 w-3.5 text-[var(--primary)]" />
              <span>تدوير</span>
            </button>
            <button
              type="button"
              onClick={() => duplicateItem(selectedItem)}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-card)] px-2.5 text-xs font-bold hover:border-[var(--primary)]"
            >
              <Copy className="h-3.5 w-3.5 text-[var(--primary)]" />
              <span>تكرار</span>
            </button>
            <button
              type="button"
              disabled={selectedItemIndex <= 0}
              onClick={() => moveItem(selectedItemIndex, -1)}
              aria-label="تقديم"
              className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-card)] disabled:opacity-35"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={selectedItemIndex >= items.length - 1}
              onClick={() => moveItem(selectedItemIndex, 1)}
              aria-label="تأخير"
              className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-card)] disabled:opacity-35"
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => removeItem(selectedItem.id)}
              className="mr-auto inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[var(--error-container)] px-2.5 text-xs font-bold text-[var(--on-error-container)]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>حذف</span>
            </button>
          </div>
        </div>
      )}

      {/* Export, Print, Share & Filter */}
      {items.length > 0 && (
        <div className="space-y-3 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] p-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label
                htmlFor="id-sheet-title"
                className="block text-[11px] font-bold text-[var(--on-surface-variant)]"
              >
                اسم الملف
              </label>
              <input
                id="id-sheet-title"
                type="text"
                value={sheetTitle}
                onChange={(e) => setSheetTitle(e.target.value)}
                className="w-full rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-3 py-2 text-xs font-bold outline-none focus:border-[var(--primary)]"
              />
            </div>

            <div className="space-y-1">
              <span className="block text-[11px] font-bold text-[var(--on-surface-variant)]">
                وضع الصورة
              </span>
              <div className="grid grid-cols-3 gap-1">
                {FILTER_OPTIONS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFilter(f.id)}
                    className={`rounded-lg border py-1.5 text-[11px] font-bold transition-colors ${
                      filter === f.id
                        ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary)]'
                        : 'border-[var(--outline-variant)] bg-[var(--surface-card)]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 border-t border-[var(--outline-subtle)] pt-3">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleDownloadPdf()}
              className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--primary)] px-3 text-xs font-bold text-[var(--on-primary)] hover:bg-[var(--primary-hover)] disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              <span>تنزيل PDF ({toArabicDigits(nonEmptyPages.length)} ص)</span>
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handlePrintPdf()}
              className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-3 text-xs font-bold hover:border-[var(--primary)] disabled:opacity-50"
            >
              <Printer className="h-4 w-4 text-[var(--primary)]" />
              <span>طباعة</span>
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleSharePdf()}
              className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-card)] px-3 text-xs font-bold text-[var(--primary)] hover:border-[var(--primary)] disabled:opacity-50"
            >
              <Share2 className="h-4 w-4" />
              <span>مشاركة</span>
            </button>
          </div>
        </div>
      )}

      {/* Camera / Storage Choice -> Iraqi Official Documents (Front & Back icons) Modal */}
      {pickerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-3 backdrop-blur-xs sm:items-center"
          onClick={(e) => {
            if (e.target === e.currentTarget) closePicker();
          }}
        >
          <div
            ref={modalRef}
            role="dialog"
            aria-modal="true"
            aria-label={sourceMode ? 'اختيار مستمسك عراقي' : 'اختيار مصدر المستمسك'}
            className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-card)] shadow-xl"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between gap-2 border-b border-[var(--outline-subtle)] px-4 py-3.5">
              <div className="flex min-w-0 items-center gap-2">
                {sourceMode && (
                  <button
                    type="button"
                    onClick={() => setSourceMode(null)}
                    aria-label="رجوع"
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-low)] text-[var(--on-surface)] hover:bg-[var(--surface-container)]"
                  >
                    <ArrowRight className="h-4 w-4" />
                  </button>
                )}
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-extrabold text-[var(--on-surface)]">
                    {!sourceMode
                      ? `إضافة مستمسك (ورقة ${toArabicDigits(targetSheetIndex + 1)})`
                      : sourceMode === 'camera'
                      ? 'تصوير مستمسك بالكاميرا'
                      : 'اختيار مستمسك من التخزين'}
                  </h3>
                  <p className="text-[11px] text-[var(--on-surface-variant)]">
                    {!sourceMode
                      ? 'اختر التصوير بالكاميرا أو الاستيراد من تخزين الجهاز'
                      : 'اضغط على أيقونة أمام أو خلف للمستمسك المطلوب'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closePicker}
                aria-label="إغلاق"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-low)] text-[var(--on-surface-variant)] hover:bg-[var(--surface-container)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="overflow-y-auto p-3.5">
              {!sourceMode ? (
                <div className="grid grid-cols-2 gap-3 py-2">
                  {/* Camera Option */}
                  {cameraGranted ? (
                    <button
                      type="button"
                      onClick={() => setSourceMode('camera')}
                      className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-4 py-6 text-center transition-all hover:border-[var(--primary)] hover:bg-[var(--surface-container)] active:scale-[0.98]"
                    >
                      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--primary)]/12 text-[var(--primary)]">
                        <Camera className="h-7 w-7" />
                      </span>
                      <span className="text-sm font-extrabold text-[var(--on-surface)]">
                        كاميرا
                      </span>
                      <span className="text-[11px] text-[var(--on-surface-variant)]">
                        تصوير مباشر وضبط الحدود
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        closePicker();
                        onOpenPermissions();
                      }}
                      className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-[#9e1b32]/60 bg-[var(--surface-low)] px-4 py-6 text-center transition-all hover:border-[#9e1b32] active:scale-[0.98]"
                    >
                      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#9e1b32]/10 text-[#9e1b32] dark:text-[#f29aa7]">
                        <Lock className="h-6 w-6" />
                      </span>
                      <span className="text-sm font-extrabold text-[#9e1b32] dark:text-[#f29aa7]">
                        كاميرا
                      </span>
                      <span className="text-[11px] text-[var(--on-surface-variant)]">
                        اضغط لتفعيل إذن الكاميرا
                      </span>
                    </button>
                  )}

                  {/* Storage Option */}
                  <button
                    type="button"
                    onClick={() => setSourceMode('storage')}
                    className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-low)] px-4 py-6 text-center transition-all hover:border-[var(--primary)] hover:bg-[var(--surface-container)] active:scale-[0.98]"
                  >
                    <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--primary)]/12 text-[var(--primary)]">
                      <ImagePlus className="h-7 w-7" />
                    </span>
                    <span className="text-sm font-extrabold text-[var(--on-surface)]">
                      تخزين
                    </span>
                    <span className="text-[11px] text-[var(--on-surface-variant)]">
                      اختيار صورة من الجهاز
                    </span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {IRAQI_DOCUMENTS.map((doc) => {
                    const maxDim = Math.max(doc.widthMm, doc.heightMm);
                    const iconW = Math.max(20, Math.round((doc.widthMm / maxDim) * 34));
                    const iconH = Math.max(14, Math.round((doc.heightMm / maxDim) * 34));

                    return (
                      <div
                        key={doc.id}
                        className="rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)] p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate text-sm font-extrabold text-[var(--on-surface)]">
                              {doc.label}
                            </div>
                            <div className="mt-0.5 text-[11px] text-[var(--on-surface-variant)]">
                              {doc.note}
                            </div>
                          </div>
                          <div className="shrink-0 text-left font-mono-nums">
                            <div className="text-xs font-extrabold text-[var(--primary)]">
                              {formatCm(doc.widthMm)}×{formatCm(doc.heightMm)} سم
                            </div>
                            <div className="text-[10px] text-[var(--on-surface-variant)]">
                              {toArabicDigits(doc.widthMm)}×{toArabicDigits(doc.heightMm)} ملم
                            </div>
                          </div>
                        </div>

                        {/* Paired Front & Back Icons */}
                        <div className="mt-2.5 grid grid-cols-2 gap-2">
                          {(['أمام', 'خلف'] as const).map((side) => {
                            const sideContent = (
                              <>
                                <span
                                  style={{ width: `${iconW}px`, height: `${iconH}px` }}
                                  className={`flex shrink-0 flex-col justify-between rounded-[3px] border-2 p-[2px] ${
                                    side === 'أمام'
                                      ? 'border-[var(--primary)] bg-[var(--primary)]/12'
                                      : 'border-slate-500 bg-slate-100'
                                  }`}
                                >
                                  {side === 'أمام' ? (
                                    <span className="block h-[40%] w-[38%] rounded-[1px] bg-[var(--primary)]/60" />
                                  ) : (
                                    <span className="block h-[22%] w-full rounded-[1px] bg-slate-500/70" />
                                  )}
                                  <span className="block h-[2px] w-[70%] rounded-full bg-current opacity-40" />
                                </span>
                                <span>{side}</span>
                              </>
                            );

                            if (sourceMode === 'camera') {
                              return (
                                <button
                                  key={side}
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    closePicker();
                                    setSmartCameraTarget({
                                      spec: doc,
                                      side,
                                      sheetIndex: targetSheetIndex,
                                    });
                                  }}
                                  className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-[var(--outline-variant)] bg-white px-3 py-2 text-xs font-extrabold text-[var(--on-surface)] transition-colors hover:border-[var(--primary)] hover:bg-[var(--primary)]/5 disabled:opacity-55"
                                >
                                  {sideContent}
                                </button>
                              );
                            }

                            return (
                              <label
                                key={side}
                                className={`flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-[var(--outline-variant)] bg-white px-3 py-2 text-xs font-extrabold text-[var(--on-surface)] transition-colors hover:border-[var(--primary)] hover:bg-[var(--primary)]/5 ${
                                  isBusy ? 'pointer-events-none opacity-55' : ''
                                }`}
                              >
                                {sideContent}
                                <input
                                  type="file"
                                  accept="image/*,.png,.jpg,.jpeg,.webp"
                                  className="hidden"
                                  onChange={(e) => {
                                    void handleAddFiles(e.target.files, doc, side);
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Smart Edge-Detecting Live Camera Scanner for Iraqi Documents */}
      <ScannerModal
        open={Boolean(smartCameraTarget)}
        cameraGranted={cameraGranted}
        onOpenPermissions={() => {
          setSmartCameraTarget(null);
          onOpenPermissions();
        }}
        onClose={handleCloseSmartCamera}
        onShare={onShare}
        onNotify={onNotify}
        captureTitle={
          smartCameraTarget
            ? `${smartCameraTarget.spec.label} (${smartCameraTarget.side})`
            : undefined
        }
        onCaptureConfirm={handleSmartCaptureConfirm}
      />
    </div>
  );
}
