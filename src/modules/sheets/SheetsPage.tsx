import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  Download,
  Eraser,
  FileSpreadsheet,
  FolderOpen,
  Plus,
  Table2,
  X,
} from 'lucide-react';
import { toast } from '../../components/ui/Toast';
import { takeHandoff } from '../../lib/handoff';
import { saveBlob } from '../../lib/saveBlob';
import {
  cellLabel,
  displayValue,
  evaluateSheet,
  type CellError,
  type CellValue,
} from './sheetEngine';

// src/modules/sheets/SheetsPage.tsx
// Lightweight spreadsheet: editable grid, A1 formulas (SUM/AVERAGE/IF/
// VLOOKUP…), CSV/XLSX import and export. Same local-first rules as Docs —
// no account, no cloud, no ads.

const DEFAULT_ROWS = 40;
const DEFAULT_COLS = 12;
const DRAFT_KEY = 'paperkit-sheets-draft';

interface Sheet {
  id: string;
  name: string;
  grid: string[][];
}

const newSheet = (name: string): Sheet => ({
  id: `sheet-${Math.random().toString(36).slice(2, 10)}`,
  name,
  grid: blankGrid(DEFAULT_ROWS, DEFAULT_COLS),
});

/** Excel sheet names: max 31 chars, no []:*?/\ characters. */
const safeSheetName = (name: string, fallback: string): string => {
  const cleaned = name.replace(/[[\]:*?/\\]/g, ' ').trim().slice(0, 31);
  return cleaned || fallback;
};

const blankGrid = (rows: number, cols: number): string[][] =>
  Array.from({ length: rows }, () => Array.from({ length: cols }, () => ''));

const resize = (grid: string[][], rows: number, cols: number): string[][] =>
  Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => grid[r]?.[c] ?? ''),
  );

const parseCsv = (text: string): string[][] => {
  const delimiter = text.includes('\t') && !text.includes(',') ? '\t' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch !== '\r') {
      cell += ch;
    }
  }
  row.push(cell);
  rows.push(row);
  return rows;
};

const toCsv = (grid: (CellValue | CellError)[][]): string =>
  grid
    .map((row) =>
      row
        .map((v) => {
          const text = displayValue(v);
          return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
        })
        .join(','),
    )
    .join('\n');

export default function SheetsPage() {
  const { t } = useTranslation();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [sheets, setSheets] = useState<Sheet[]>(() => [newSheet('Sheet1')]);
  const [activeSheetId, setActiveSheetId] = useState('');
  const [active, setActive] = useState({ r: 0, c: 0 });
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const activeSheet =
    sheets.find((sheet) => sheet.id === activeSheetId) ?? sheets[0];
  const raw = activeSheet.grid;

  /** Update only the active sheet's grid (keeps the other tabs untouched). */
  const setRaw = (
    next: string[][] | ((prev: string[][]) => string[][]),
  ): void => {
    setSheets((prev) =>
      prev.map((sheet) => {
        if (sheet.id !== activeSheet.id) return sheet;
        return {
          ...sheet,
          grid: typeof next === 'function' ? next(sheet.grid) : next,
        };
      }),
    );
  };

  // Accept a grid handed over by another module (AI reply → table), or
  // restore the locally autosaved workbook.
  useEffect(() => {
    const handoff = takeHandoff('sheets');
    if (handoff && handoff.rows.length > 0) {
      const data = handoff.rows.map((row) =>
        row.map((cell) => String(cell ?? '')),
      );
      const rowCount = Math.max(DEFAULT_ROWS, data.length + 10);
      const colCount = Math.max(
        DEFAULT_COLS,
        Math.max(...data.map((row) => row.length), 0) + 2,
      );
      const sheet: Sheet = {
        ...newSheet('Sheet1'),
        grid: resize(data, rowCount, colCount),
      };
      setSheets([sheet]);
      setActiveSheetId(sheet.id);
      setActive({ r: 0, c: 0 });
      toast.success(t('sheets.received'));
      return;
    }
    try {
      const stored = localStorage.getItem(DRAFT_KEY);
      if (!stored) return;
      const saved = JSON.parse(stored) as {
        sheets?: Sheet[];
        activeId?: string;
      };
      if (!Array.isArray(saved.sheets)) return;
      const valid = saved.sheets.filter(
        (sheet) =>
          sheet &&
          typeof sheet.id === 'string' &&
          typeof sheet.name === 'string' &&
          Array.isArray(sheet.grid),
      );
      if (valid.length === 0) return;
      setSheets(valid);
      if (
        saved.activeId &&
        valid.some((sheet) => sheet.id === saved.activeId)
      ) {
        setActiveSheetId(saved.activeId);
      }
    } catch {
      // ignore malformed drafts
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Autosave the workbook locally so navigation never loses work.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(
          DRAFT_KEY,
          JSON.stringify({ sheets, activeId: activeSheet.id }),
        );
      } catch {
        // storage may be unavailable
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [sheets, activeSheet.id]);

  const { values } = useMemo(() => evaluateSheet(raw), [raw]);
  const rows = raw.length;
  const cols = raw[0]?.length ?? 0;

  const setCell = (r: number, c: number, value: string) => {
    setRaw((prev) => {
      const next = prev.map((row) => [...row]);
      if (!next[r]) next[r] = [];
      next[r][c] = value;
      return next;
    });
  };

  const startEdit = (initial?: string) => {
    setDraft(initial ?? raw[active.r]?.[active.c] ?? '');
    setEditing(true);
  };

  const commit = (move: 'down' | 'right' | 'stay' = 'down') => {
    setCell(active.r, active.c, draft);
    setEditing(false);
    if (move === 'down') {
      setActive((p) => ({ ...p, r: Math.min(rows - 1, p.r + 1) }));
    } else if (move === 'right') {
      setActive((p) => ({ ...p, c: Math.min(cols - 1, p.c + 1) }));
    }
    // Return focus to the grid so arrow keys keep working after editing.
    window.requestAnimationFrame(() => gridRef.current?.focus());
  };

  const move = (dr: number, dc: number) => {
    setActive((p) => ({
      r: Math.max(0, Math.min(rows - 1, p.r + dr)),
      c: Math.max(0, Math.min(cols - 1, p.c + dc)),
    }));
  };

  const onGridKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (editing) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      move(1, 0);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      move(-1, 0);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      move(0, 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      move(0, -1);
    } else if (e.key === 'Tab') {
      e.preventDefault();
      move(0, e.shiftKey ? -1 : 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      startEdit();
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      setCell(active.r, active.c, '');
    } else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      startEdit(e.key);
    }
  };

  const importFile = async (file: File) => {
    try {
      if (/\.xlsx?$/i.test(file.name)) {
        const XLSX = await import('xlsx');
        const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
        const imported: Sheet[] = wb.SheetNames.map((name, index) => {
          const aoa = XLSX.utils.sheet_to_json(wb.Sheets[name], {
            header: 1,
            raw: false,
            defval: '',
          }) as unknown[][];
          const data = aoa.map((row) =>
            row.map((cell) => String(cell ?? '')),
          );
          const rowCount = Math.max(DEFAULT_ROWS, data.length + 10);
          const colCount = Math.max(
            DEFAULT_COLS,
            Math.max(...data.map((row) => row.length), 0) + 2,
          );
          return {
            id: `sheet-${Date.now().toString(36)}-${index}`,
            name: safeSheetName(name, `Sheet${index + 1}`),
            grid: resize(data, rowCount, colCount),
          };
        });
        if (imported.length === 0) throw new Error('Empty workbook');
        setSheets(imported);
        setActiveSheetId(imported[0].id);
        setActive({ r: 0, c: 0 });
      } else {
        const data = parseCsv(await file.text());
        const rowCount = Math.max(DEFAULT_ROWS, data.length + 10);
        const colCount = Math.max(
          DEFAULT_COLS,
          Math.max(...data.map((r) => r.length), 0) + 2,
        );
        setRaw(resize(data, rowCount, colCount));
        setActive({ r: 0, c: 0 });
      }
      toast.success(t('sheets.imported'));
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      toast.error(t('sheets.importFailed', { error: detail }), 6000);
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const exportAs = async (kind: 'csv' | 'xlsx') => {
    try {
      if (kind === 'csv') {
        await saveBlob(
          new Blob([toCsv(values)], { type: 'text/csv;charset=utf-8' }),
          'sheet.csv',
        );
        return;
      }
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();
      const used = new Set<string>();
      sheets.forEach((sheet, index) => {
        const base = safeSheetName(sheet.name, `Sheet${index + 1}`);
        let name = base;
        let suffix = 2;
        while (used.has(name.toLowerCase())) {
          const tail = ` ${suffix}`;
          name = `${base.slice(0, 31 - tail.length)}${tail}`;
          suffix += 1;
        }
        used.add(name.toLowerCase());
        const { values: sheetValues } = evaluateSheet(sheet.grid);
        const ws = XLSX.utils.aoa_to_sheet(
          sheetValues.map((row) => row.map((v) => displayValue(v))),
        );
        XLSX.utils.book_append_sheet(wb, ws, name);
      });
      const data = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
      await saveBlob(
        new Blob([data], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        }),
        'sheet.xlsx',
      );
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      toast.error(t('sheets.exportFailed', { error: detail }), 6000);
    }
  };

  const addSheet = () => {
    const sheet = newSheet(`Sheet${sheets.length + 1}`);
    setSheets((prev) => [...prev, sheet]);
    setActiveSheetId(sheet.id);
    setActive({ r: 0, c: 0 });
    setEditing(false);
  };

  const renameSheet = (sheet: Sheet) => {
    const name = window.prompt(t('sheets.sheetName'), sheet.name);
    if (name === null) return;
    const safe = safeSheetName(name, sheet.name);
    setSheets((prev) =>
      prev.map((item) =>
        item.id === sheet.id ? { ...item, name: safe } : item,
      ),
    );
  };

  const removeSheet = (sheet: Sheet) => {
    if (sheets.length <= 1) return;
    const index = sheets.findIndex((item) => item.id === sheet.id);
    const next = sheets.filter((item) => item.id !== sheet.id);
    setSheets(next);
    if (activeSheet.id === sheet.id) {
      setActiveSheetId(next[Math.max(0, index - 1)].id);
      setActive({ r: 0, c: 0 });
      setEditing(false);
    }
  };

  const activeLabel = cellLabel(active.r, active.c);

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* ===== Header ===== */}
      <header
        className="flex shrink-0 items-center gap-3 border-b px-6 py-3"
        style={{ borderColor: 'var(--color-border-subtle)' }}
      >
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)]"
          style={{ backgroundColor: 'var(--color-accent-soft)' }}
        >
          <Table2 size={17} color="var(--color-accent)" />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-[17px] font-semibold" style={{ color: 'var(--color-text)' }}>
            {t('modules.sheets.title', '表格')}
          </h1>
          <p className="text-[11px]" style={{ color: 'var(--color-text-subtle)' }}>
            {t('sheets.hint')}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex h-8 items-center gap-1.5 rounded-[var(--radius-md)] px-2.5 text-[12px] transition-colors hover:bg-[var(--color-hover)]"
            style={{ color: 'var(--color-text-muted)' }}
          >
            <FolderOpen size={14} />
            {t('sheets.open')}
          </button>
          <button
            type="button"
            onClick={() => void exportAs('csv')}
            className="flex h-8 items-center gap-1.5 rounded-[var(--radius-md)] px-2.5 text-[12px] transition-colors hover:bg-[var(--color-hover)]"
            style={{ color: 'var(--color-text-muted)' }}
          >
            <Download size={14} />
            CSV
          </button>
          <button
            type="button"
            onClick={() => void exportAs('xlsx')}
            className="flex h-8 items-center gap-1.5 rounded-[var(--radius-md)] px-3 text-[12px] font-medium"
            style={{
              backgroundColor: 'var(--color-accent)',
              color: 'var(--color-accent-contrast)',
            }}
          >
            <FileSpreadsheet size={14} />
            {t('sheets.exportXlsx')}
          </button>
          <button
            type="button"
            onClick={() => {
              setRaw(blankGrid(DEFAULT_ROWS, DEFAULT_COLS));
              setActive({ r: 0, c: 0 });
            }}
            title={t('sheets.clear')}
            className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] transition-colors hover:bg-[var(--color-hover)]"
            style={{ color: 'var(--color-text-muted)' }}
          >
            <Eraser size={14} />
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".csv,.tsv,.xlsx,.xls"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void importFile(f);
          }}
        />
      </header>

      {/* ===== Formula bar ===== */}
      <div
        className="flex shrink-0 items-center gap-2 border-b px-4 py-1.5"
        style={{ borderColor: 'var(--color-border-subtle)' }}
      >
        <span
          className="flex h-7 w-14 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[11px] font-medium"
          style={{
            backgroundColor: 'var(--color-surface-2)',
            color: 'var(--color-text-muted)',
            fontFamily: 'var(--font-mono)',
          }}
        >
          {activeLabel}
        </span>
        <input
          value={raw[active.r]?.[active.c] ?? ''}
          onChange={(e) => setCell(active.r, active.c, e.target.value)}
          placeholder={t('sheets.formulaPlaceholder')}
          className="h-7 min-w-0 flex-1 rounded-[var(--radius-sm)] px-2 text-[12px] outline-none"
          style={{
            backgroundColor: 'var(--color-surface-2)',
            color: 'var(--color-text)',
            fontFamily: 'var(--font-mono)',
          }}
        />
      </div>

      {/* ===== Grid ===== */}
      <div
        ref={gridRef}
        className="min-h-0 flex-1 overflow-auto outline-none"
        tabIndex={0}
        onKeyDown={onGridKeyDown}
        style={{ backgroundColor: 'var(--color-bg)' }}
      >
        <table className="border-separate border-spacing-0 text-[12px]">
          <thead>
            <tr>
              <th
                className="sticky left-0 top-0 z-20 h-7 w-10 border-b border-r"
                style={{
                  backgroundColor: 'var(--color-surface-2)',
                  borderColor: 'var(--color-border-subtle)',
                }}
              />
              {Array.from({ length: cols }, (_, c) => (
                <th
                  key={c}
                  className="sticky top-0 z-10 h-7 min-w-[96px] border-b border-r px-2 text-center font-medium"
                  style={{
                    backgroundColor:
                      active.c === c ? 'var(--color-active)' : 'var(--color-surface-2)',
                    borderColor: 'var(--color-border-subtle)',
                    color: 'var(--color-text-subtle)',
                  }}
                >
                  {cellLabel(0, c).replace(/\d+$/, '')}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: rows }, (_, r) => (
              <tr key={r}>
                <th
                  className="sticky left-0 z-10 h-7 w-10 border-b border-r text-center font-medium"
                  style={{
                    backgroundColor:
                      active.r === r ? 'var(--color-active)' : 'var(--color-surface-2)',
                    borderColor: 'var(--color-border-subtle)',
                    color: 'var(--color-text-subtle)',
                  }}
                >
                  {r + 1}
                </th>
                {Array.from({ length: cols }, (_, c) => {
                  const isActive = active.r === r && active.c === c;
                  const computed = values[r]?.[c];
                  const numeric = typeof computed === 'number';
                  const error =
                    typeof computed === 'string' && computed.startsWith('#');
                  return (
                    <td
                      key={c}
                      onClick={() => {
                        setActive({ r, c });
                        setEditing(false);
                        gridRef.current?.focus();
                      }}
                      onDoubleClick={() => {
                        setActive({ r, c });
                        setDraft(raw[r]?.[c] ?? '');
                        setEditing(true);
                      }}
                      className="h-7 min-w-[96px] max-w-[280px] cursor-cell border-b border-r px-2"
                      style={{
                        borderColor: 'var(--color-border-subtle)',
                        backgroundColor: isActive
                          ? 'var(--color-accent-soft)'
                          : 'var(--color-surface)',
                        boxShadow: isActive
                          ? 'inset 0 0 0 1.5px var(--color-accent)'
                          : undefined,
                        color: error
                          ? 'var(--color-error)'
                          : 'var(--color-text)',
                        textAlign: numeric ? 'right' : 'left',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {isActive && editing ? (
                        <input
                          autoFocus
                          value={draft}
                          onChange={(e) => setDraft(e.target.value)}
                          onBlur={() => commit('stay')}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              commit('down');
                            } else if (e.key === 'Tab') {
                              e.preventDefault();
                              commit(e.shiftKey ? 'stay' : 'right');
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              setEditing(false);
                            }
                          }}
                          className="h-6 w-full bg-transparent text-[12px] outline-none"
                          style={{
                            color: 'var(--color-text)',
                            textAlign: numeric ? 'right' : 'left',
                          }}
                        />
                      ) : (
                        <span className="block truncate">
                          {displayValue(computed)}
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* ===== Sheet tabs ===== */}
      <div
        className="flex shrink-0 items-center gap-1 overflow-x-auto border-t px-3 py-1"
        style={{ borderColor: 'var(--color-border-subtle)' }}
      >
        {sheets.map((sheet) => {
          const isActive = sheet.id === activeSheet.id;
          return (
            <div
              key={sheet.id}
              className="flex shrink-0 items-center rounded-[var(--radius-sm)]"
              style={{
                backgroundColor: isActive ? 'var(--color-surface)' : 'transparent',
                boxShadow: isActive
                  ? 'inset 0 0 0 1px var(--color-border)'
                  : undefined,
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setActiveSheetId(sheet.id);
                  setActive({ r: 0, c: 0 });
                  setEditing(false);
                }}
                onDoubleClick={() => renameSheet(sheet)}
                title={`${sheet.name} · ${t('sheets.renameHint')}`}
                className="px-2 py-1 text-[11px]"
                style={{
                  color: isActive
                    ? 'var(--color-text)'
                    : 'var(--color-text-muted)',
                }}
              >
                {sheet.name}
              </button>
              {sheets.length > 1 && isActive && (
                <button
                  type="button"
                  onClick={() => removeSheet(sheet)}
                  aria-label={t('common.remove')}
                  className="mr-1 flex h-4 w-4 items-center justify-center rounded transition-colors hover:bg-[var(--color-hover)]"
                  style={{ color: 'var(--color-text-subtle)' }}
                >
                  <X size={10} />
                </button>
              )}
            </div>
          );
        })}
        <button
          type="button"
          onClick={addSheet}
          className="flex shrink-0 items-center gap-1 rounded px-2 py-1 text-[11px] transition-colors hover:bg-[var(--color-hover)]"
          style={{ color: 'var(--color-text-muted)' }}
        >
          <Plus size={11} />
          {t('sheets.addSheet')}
        </button>
      </div>

      {/* ===== Footer ===== */}
      <footer
        className="flex shrink-0 items-center gap-3 border-t px-6 py-1.5 text-[11px]"
        style={{
          borderColor: 'var(--color-border-subtle)',
          color: 'var(--color-text-subtle)',
        }}
      >
        <span>
          {rows} × {cols}
        </span>
        <button
          type="button"
          onClick={() => setRaw((prev) => [...prev, Array.from({ length: cols }, () => '')])}
          className="flex items-center gap-1 rounded px-1.5 py-0.5 transition-colors hover:bg-[var(--color-hover)]"
        >
          <Plus size={11} />
          {t('sheets.addRow')}
        </button>
        <button
          type="button"
          onClick={() =>
            setRaw((prev) => prev.map((row) => [...row, '']))
          }
          className="flex items-center gap-1 rounded px-1.5 py-0.5 transition-colors hover:bg-[var(--color-hover)]"
        >
          <Plus size={11} />
          {t('sheets.addCol')}
        </button>
        <span className="ml-auto">{t('sheets.formulaHint')}</span>
      </footer>
    </div>
  );
}
