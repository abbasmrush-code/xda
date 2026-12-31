import { useEffect, useRef, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { toArabicDigits } from '../lib/researchStructure';

export interface AttendanceColumn {
  id: string;
  title: string;
}

export interface AttendanceRow {
  id: string;
  name: string;
  values: Record<string, string>;
}

interface AttendanceRegisterData {
  columns: AttendanceColumn[];
  rows: AttendanceRow[];
}

const STORAGE_KEY = 'kalimat_attendance_register_v1';
const MAX_COLUMNS = 360;

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

function createInitialData(): AttendanceRegisterData {
  return {
    columns: [{ id: 'col_1', title: '' }],
    rows: [],
  };
}

function loadRegisterData(): AttendanceRegisterData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialData();
    const parsed = JSON.parse(raw) as Partial<AttendanceRegisterData>;
    const columns =
      Array.isArray(parsed.columns) && parsed.columns.length > 0
        ? parsed.columns
            .slice(0, MAX_COLUMNS)
            .filter(
              (c): c is AttendanceColumn =>
                Boolean(c) && typeof c.id === 'string' && typeof c.title === 'string'
            )
        : createInitialData().columns;
    const rows = Array.isArray(parsed.rows)
      ? parsed.rows.filter(
          (r): r is AttendanceRow =>
            Boolean(r) &&
            typeof r.id === 'string' &&
            typeof r.name === 'string' &&
            typeof r.values === 'object' &&
            r.values !== null
        )
      : [];
    return {
      columns: columns.length > 0 ? columns : createInitialData().columns,
      rows,
    };
  } catch {
    return createInitialData();
  }
}

interface AttendanceRegisterProps {
  onNotify?: (message: string) => void;
}

export function AttendanceRegister({ onNotify }: AttendanceRegisterProps) {
  const [data, setData] = useState<AttendanceRegisterData>(() => loadRegisterData());
  const [editingColId, setEditingColId] = useState<string | null>(null);
  const [focusRowId, setFocusRowId] = useState<string | null>(null);

  const scrollWrapRef = useRef<HTMLDivElement | null>(null);
  const headerInputRef = useRef<HTMLInputElement | null>(null);
  const nameInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  // Persist changes automatically in localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Ignore quota errors
    }
  }, [data]);

  // Focus active column header input when pencil icon is clicked
  useEffect(() => {
    if (editingColId && headerInputRef.current) {
      headerInputRef.current.focus();
      headerInputRef.current.select();
    }
  }, [editingColId]);

  // Focus newly added student row name input
  useEffect(() => {
    if (!focusRowId) return;
    const input = nameInputRefs.current[focusRowId];
    if (input) {
      input.focus();
      setFocusRowId(null);
    }
  }, [focusRowId, data.rows]);

  const handleAddColumn = () => {
    if (data.columns.length >= MAX_COLUMNS) {
      onNotify?.(`وصل السجل إلى الحد الأقصى (${toArabicDigits(MAX_COLUMNS)} حقلاً).`);
      return;
    }
    const newCol: AttendanceColumn = { id: makeId('col'), title: '' };
    setData((prev) => ({
      ...prev,
      columns: [...prev.columns, newCol],
    }));
    // Smoothly scroll left (RTL forward direction) so the new column & + button stay in view
    window.requestAnimationFrame(() => {
      const el = scrollWrapRef.current;
      if (el) {
        el.scrollTo({ left: -el.scrollWidth, behavior: 'smooth' });
      }
    });
  };

  const handleUpdateColumnTitle = (colId: string, title: string) => {
    setData((prev) => ({
      ...prev,
      columns: prev.columns.map((c) => (c.id === colId ? { ...c, title } : c)),
    }));
  };

  const handleAddRow = () => {
    const newRow: AttendanceRow = {
      id: makeId('row'),
      name: '',
      values: {},
    };
    setData((prev) => ({
      ...prev,
      rows: [...prev.rows, newRow],
    }));
    setFocusRowId(newRow.id);
  };

  const handleUpdateRowName = (rowId: string, name: string) => {
    setData((prev) => ({
      ...prev,
      rows: prev.rows.map((r) => (r.id === rowId ? { ...r, name } : r)),
    }));
  };

  const handleUpdateCell = (rowId: string, colId: string, value: string) => {
    setData((prev) => ({
      ...prev,
      rows: prev.rows.map((r) =>
        r.id === rowId ? { ...r, values: { ...r.values, [colId]: value } } : r
      ),
    }));
  };

  const handleDeleteRow = (rowId: string) => {
    setData((prev) => ({
      ...prev,
      rows: prev.rows.filter((r) => r.id !== rowId),
    }));
  };

  const canAddMoreCols = data.columns.length < MAX_COLUMNS;

  return (
    <div dir="rtl" className="w-full space-y-2">
      <div
        ref={scrollWrapRef}
        className="w-full overflow-x-auto rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-low)]"
      >
        <table className="w-max min-w-full border-collapse text-right text-xs sm:text-sm">
          <thead>
            <tr className="bg-[var(--surface-container)] text-[var(--on-surface)]">
              {/* Fixed rightmost column: ت */}
              <th
                className="sticky right-0 z-20 w-[48px] min-w-[48px] border-b border-l border-[var(--outline-variant)] bg-[var(--surface-container)] px-2 py-2.5 text-center font-extrabold text-[var(--primary)]"
              >
                ت
              </th>

              {/* Fixed second column: الاسم */}
              <th
                className="sticky right-[48px] z-20 w-[160px] min-w-[160px] border-b border-l border-[var(--outline-variant)] bg-[var(--surface-container)] px-3 py-2.5 text-right font-extrabold"
              >
                الاسم
              </th>

              {/* Dynamic editable columns extending horizontally right-to-left */}
              {data.columns.map((col) => {
                const isEditing = editingColId === col.id;
                return (
                  <th
                    key={col.id}
                    className="w-[116px] min-w-[116px] border-b border-l border-[var(--outline-variant)] bg-[var(--surface-container)] px-1.5 py-2 align-middle"
                  >
                    {isEditing ? (
                      <input
                        ref={headerInputRef}
                        type="text"
                        value={col.title}
                        placeholder="عنوان..."
                        onChange={(e) => handleUpdateColumnTitle(col.id, e.target.value)}
                        onBlur={() => setEditingColId(null)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === 'Escape') {
                            setEditingColId(null);
                          }
                        }}
                        className="w-full rounded-lg border border-[var(--primary)] bg-[var(--surface-card)] px-2 py-1 text-center text-xs font-bold text-[var(--on-surface)] outline-none"
                      />
                    ) : (
                      <div className="flex min-h-[28px] items-center justify-between gap-1 rounded-lg bg-[var(--surface-card)]/70 px-1.5 py-0.5">
                        <span
                          className="min-w-0 flex-1 truncate text-center text-xs font-bold text-[var(--on-surface)]"
                          title={col.title || 'حقل فارغ'}
                        >
                          {col.title}
                        </span>
                        <button
                          type="button"
                          onClick={() => setEditingColId(col.id)}
                          aria-label="تعديل عنوان الحقل"
                          title="تعديل عنوان الحقل"
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--primary)] transition-colors hover:bg-[var(--primary)]/15"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </th>
                );
              })}

              {/* Plus button immediately after the last header field */}
              <th className="w-[46px] min-w-[46px] border-b border-[var(--outline-variant)] bg-[var(--surface-container)] px-1.5 py-2 text-center align-middle">
                <button
                  type="button"
                  disabled={!canAddMoreCols}
                  onClick={handleAddColumn}
                  aria-label="إضافة حقل جديد"
                  title={
                    canAddMoreCols
                      ? `إضافة حقل (${toArabicDigits(data.columns.length)} / ${toArabicDigits(MAX_COLUMNS)})`
                      : `الحد الأقصى ${toArabicDigits(MAX_COLUMNS)} حقلاً`
                  }
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--primary)] text-[var(--on-primary)] shadow-sm transition-transform hover:scale-105 hover:bg-[var(--primary-hover)] active:scale-95 disabled:opacity-40"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </th>
            </tr>
          </thead>

          <tbody>
            {data.rows.map((row, idx) => (
              <tr
                key={row.id}
                className="group border-b border-[var(--outline-subtle)] bg-[var(--surface-card)] transition-colors hover:bg-[var(--surface-variant)]/25"
              >
                {/* Sticky sequence number: ت */}
                <td className="sticky right-0 z-10 w-[48px] min-w-[48px] border-l border-[var(--outline-variant)] bg-[var(--surface-card)] px-1 py-1.5 text-center font-mono-nums text-xs font-extrabold text-[var(--primary)]">
                  <div className="flex flex-col items-center justify-center gap-0.5">
                    <span>{idx + 1}</span>
                    <button
                      type="button"
                      onClick={() => handleDeleteRow(row.id)}
                      aria-label={`حذف الصف ${idx + 1}`}
                      title="حذف الصف"
                      className="inline-flex h-4 w-4 items-center justify-center rounded text-[var(--on-surface-variant)] opacity-40 transition-opacity hover:text-[#9e1b32] group-hover:opacity-100"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </td>

                {/* Sticky editable Name cell */}
                <td className="sticky right-[48px] z-10 w-[160px] min-w-[160px] border-l border-[var(--outline-variant)] bg-[var(--surface-card)] px-1.5 py-1.5">
                  <input
                    ref={(el) => {
                      nameInputRefs.current[row.id] = el;
                    }}
                    type="text"
                    value={row.name}
                    placeholder="اكتب الاسم..."
                    onChange={(e) => handleUpdateRowName(row.id, e.target.value)}
                    className="w-full rounded-md bg-transparent px-2 py-1.5 text-xs font-bold text-[var(--on-surface)] outline-none transition-colors placeholder:text-[var(--on-surface-variant)]/50 focus:bg-[var(--surface-low)] focus:ring-1 focus:ring-[var(--primary)] sm:text-sm"
                  />
                </td>

                {/* Dynamic editable cells */}
                {data.columns.map((col) => (
                  <td
                    key={`${row.id}_${col.id}`}
                    className="w-[116px] min-w-[116px] border-l border-[var(--outline-subtle)] px-1 py-1.5"
                  >
                    <input
                      type="text"
                      value={row.values[col.id] ?? ''}
                      onChange={(e) => handleUpdateCell(row.id, col.id, e.target.value)}
                      aria-label={`${col.title || 'حقل'} - صف ${idx + 1}`}
                      className="w-full rounded-md bg-transparent px-2 py-1.5 text-center text-xs font-bold text-[var(--on-surface)] outline-none transition-colors focus:bg-[var(--surface-low)] focus:ring-1 focus:ring-[var(--primary)]"
                    />
                  </td>
                ))}

                {/* Spacer aligned under the + button column */}
                <td className="w-[46px] min-w-[46px]" />
              </tr>
            ))}

            {/* Clickable area directly beneath the header / last row to add a new student row */}
            <tr>
              <td
                colSpan={data.columns.length + 3}
                className="p-0"
              >
                <button
                  type="button"
                  onClick={handleAddRow}
                  className="sticky right-0 flex w-full min-h-[42px] items-center justify-start gap-2 px-4 text-xs font-bold text-[var(--on-surface-variant)] transition-colors hover:bg-[var(--surface-variant)]/40 hover:text-[var(--primary)]"
                >
                  <Plus className="h-4 w-4 text-[var(--primary)]" />
                  <span>اضغط هنا لإضافة صف</span>
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
