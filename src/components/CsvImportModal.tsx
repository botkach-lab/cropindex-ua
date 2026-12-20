import React, { useEffect, useRef, useState } from 'react';
import { Download, Plus, Trash2, Upload, X } from 'lucide-react';
import type { CropSeries, FxDailyTuple } from '../types/agro';
import { parseUserCsvSeriesList } from '../utils/csvImportExport';
import { useDialogA11y } from '../hooks/useDialogA11y';

interface CsvImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  fxDaily: FxDailyTuple[];
  maxDate?: string;
  onImport: (seriesList: CropSeries[]) => void;
}

interface ManualPriceRow {
  id: number;
  date: string;
  price: string;
}

const DEFAULT_MANUAL_ROWS: ManualPriceRow[] = [
  { id: 1, date: '2026-10-15', price: '5300' },
  { id: 2, date: '2026-11-15', price: '5100' },
  { id: 3, date: '2026-12-15', price: '4978' },
];

const SAMPLE_CSV = `Дата;Ціна;Валюта;Одиниця
2025-10-01;5450;грн;т
2026-03-01;5900;грн;т
2026-09-01;5400;грн;т
2026-10-15;5300;грн;т
2026-11-15;5100;грн;т
2026-12-15;4978;грн;т`;

export const CsvImportModal: React.FC<CsvImportModalProps> = ({
  isOpen,
  onClose,
  fxDaily,
  maxDate = '2026-12-16',
  onImport,
}) => {
  const [mode, setMode] = useState<'manual' | 'file'>('manual');
  const [title, setTitle] = useState('Пшениця 4 кл. (мій елеватор)');
  const [currency, setCurrency] = useState<'UAH' | 'USD' | 'EUR'>('UAH');
  const [unit, setUnit] = useState<'tonne' | 'kg'>('tonne');
  const [rows, setRows] = useState<ManualPriceRow[]>(DEFAULT_MANUAL_ROWS);
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [importedWithNotice, setImportedWithNotice] = useState<boolean>(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useDialogA11y(isOpen, onClose, dialogRef);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setNotice(null);
    setImportedWithNotice(false);
  }, [isOpen]);

  if (!isOpen) return null;

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setCsvText(text);
    setTitle(file.name.replace(/\.csv$/i, ''));
    setError(null);
    setNotice(null);
    e.target.value = '';
  };

  const handleDownloadTemplate = () => {
    const bom = '\uFEFF';
    const blob = new Blob([bom + SAMPLE_CSV], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'shablon-moih-tsin.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAddRow = () => {
    const nextId = (rows[rows.length - 1]?.id ?? 0) + 1;
    const lastDate = rows[rows.length - 1]?.date || maxDate;
    const dObj = new Date(`${lastDate}T00:00:00Z`);
    if (!Number.isNaN(dObj.getTime())) {
      dObj.setUTCDate(dObj.getUTCDate() + 1);
    }
    const candidate = dObj.toISOString().slice(0, 10);
    const nextDate = candidate <= maxDate ? candidate : maxDate;
    setRows((prev) => [...prev, { id: nextId, date: nextDate, price: '5000' }]);
    setNotice(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload =
        mode === 'manual'
          ? [
              `Дата;Ціна;Валюта;Одиниця`,
              ...rows
                .filter((r) => r.date && r.price.trim() !== '')
                .map(
                  (r) =>
                    `${r.date};${r.price.trim()};${currency};${unit === 'tonne' ? 'т' : 'кг'}`,
                ),
            ].join('\n')
          : csvText;

      const { seriesList, skippedCount, duplicateCount } = parseUserCsvSeriesList(
        payload,
        title,
        currency,
        unit,
        fxDaily,
      );
      onImport(seriesList);
      setError(null);
      if (skippedCount > 0 || duplicateCount > 0) {
        const parts: string[] = [];
        if (skippedCount > 0) parts.push(`пропущено некоректних: ${skippedCount}`);
        if (duplicateCount > 0) parts.push(`об’єднано повторів дат: ${duplicateCount}`);
        setNotice(`Серію додано (${parts.join(', ')}).`);
        setImportedWithNotice(true);
      } else {
        setNotice(null);
        setImportedWithNotice(false);
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося прочитати дані.');
    }
  };

  return (
    <div
      className="atlas-backdrop-in fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
      style={{ backgroundColor: 'var(--backdrop-overlay)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Додати свій прайс (CSV)"
      data-testid="csv-import-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="glass-card atlas-modal-in max-h-[90vh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-2xl bg-[var(--bg-surface-solid)] p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="font-editorial text-[16px] font-bold text-[var(--ink-primary)]">
              Додати ціни свого елеватора / трейдера
            </h3>
            <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
              Ваша лінія з’явиться на графіку поверх ринку — зручно бачити, хто платить вище.
            </p>
          </div>
          <button
            type="button"
            aria-label="Закрити вікно"
            onClick={onClose}
            className="glass-key shrink-0 rounded-xl p-1.5 text-[var(--ink-secondary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 2 Clear Modes */}
        <div className="mt-3 grid grid-cols-2 gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] p-1 text-xs">
          <button
            type="button"
            data-testid="csv-mode-manual"
            onClick={() => {
              setMode('manual');
              setError(null);
            }}
            className={`min-h-[36px] rounded-lg px-2 font-bold ${
              mode === 'manual' ? 'glass-key-active' : 'text-[var(--ink-secondary)]'
            }`}
          >
            Ввести вручну (без файлів)
          </button>
          <button
            type="button"
            data-testid="csv-mode-file"
            onClick={() => {
              setMode('file');
              setError(null);
            }}
            className={`min-h-[36px] rounded-lg px-2 font-bold ${
              mode === 'file' ? 'glass-key-active' : 'text-[var(--ink-secondary)]'
            }`}
          >
            Завантажити файл / з Excel
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-3 space-y-3 text-xs">
          <div>
            <label htmlFor="csv-title-input" className="block font-bold text-[var(--ink-primary)]">
              Назва серії на графіку
            </label>
            <input
              id="csv-title-input"
              type="text"
              data-testid="csv-title-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] px-3 py-2 font-semibold text-[var(--ink-primary)]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="csv-currency-select" className="block font-bold text-[var(--ink-primary)]">
                Валюта цін
              </label>
              <select
                id="csv-currency-select"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as 'UAH' | 'USD' | 'EUR')}
                className="mt-1 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] px-2.5 py-2 font-bold text-[var(--ink-primary)]"
              >
                <option value="UAH">UAH (гривня)</option>
                <option value="USD">USD (долар)</option>
                <option value="EUR">EUR (євро)</option>
              </select>
            </div>
            <div>
              <label htmlFor="csv-unit-select" className="block font-bold text-[var(--ink-primary)]">
                За яку одиницю
              </label>
              <select
                id="csv-unit-select"
                value={unit}
                onChange={(e) => setUnit(e.target.value as 'tonne' | 'kg')}
                className="mt-1 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] px-2.5 py-2 font-bold text-[var(--ink-primary)]"
              >
                <option value="tonne">за 1 тонну (т)</option>
                <option value="kg">за 1 кілограм (кг)</option>
              </select>
            </div>
          </div>

          {mode === 'manual' ? (
            <div className="space-y-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] p-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[var(--ink-primary)]">
                  Кілька ваших дат і цін (приклади вже заповнені):
                </span>
                <button
                  type="button"
                  data-testid="csv-add-row-btn"
                  onClick={handleAddRow}
                  className="glass-key inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-[var(--gold-ink)]"
                >
                  <Plus className="h-3 w-3" />
                  Додати дату
                </button>
              </div>
              <div className="space-y-1.5">
                {rows.map((r) => (
                  <div key={r.id} className="flex items-center gap-2">
                    <input
                      type="date"
                      value={r.date}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((x) => (x.id === r.id ? { ...x, date: e.target.value } : x)),
                        )
                      }
                      className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)] px-2 py-1.5 font-mono-num font-bold text-[var(--ink-primary)]"
                    />
                    <input
                      type="number"
                      step="0.01"
                      placeholder="Ціна"
                      value={r.price}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((x) => (x.id === r.id ? { ...x, price: e.target.value } : x)),
                        )
                      }
                      className="w-28 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)] px-2 py-1.5 text-right font-mono-num font-bold text-[var(--ink-primary)]"
                    />
                    <button
                      type="button"
                      aria-label="Видалити рядок"
                      disabled={rows.length <= 1}
                      onClick={() =>
                        setRows((prev) => (prev.length <= 1 ? prev : prev.filter((x) => x.id !== r.id)))
                      }
                      className="glass-key rounded-lg p-1.5 text-[var(--neg-ink)] disabled:opacity-35"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--gold-tint)] p-3 leading-relaxed text-[var(--ink-primary)]">
                <div className="font-bold text-[var(--gold-ink)]">Як це працює за 3 кроки:</div>
                <ol className="mt-1 list-inside list-decimal space-y-0.5 text-[11px] text-[var(--ink-secondary)]">
                  <li>
                    Завантажте наш готовий{' '}
                    <button
                      type="button"
                      data-testid="csv-download-template"
                      onClick={handleDownloadTemplate}
                      className="inline-flex items-center gap-0.5 font-bold text-[var(--gold-ink)] underline"
                    >
                      <Download className="h-3 w-3" />
                      шаблон для Excel (.csv)
                    </button>{' '}
                    або скопіюйте 2 стовпці (Дата і Ціна) з таблиці.
                  </li>
                  <li>
                    Додайте свої дати (напр.{' '}
                    <span className="font-mono-num font-semibold text-[var(--ink-primary)]">
                      {maxDate}
                    </span>
                    ) і ціни за {unit === 'kg' ? 'кілограм' : 'тонну'}.
                  </li>
                  <li>
                    Оберіть файл нижче або вставте текст з Excel / експортованого раніше{' '}
                    <strong className="text-[var(--ink-primary)]">CSV</strong> — сайт підтримує кілька культур одразу та сам перерахує курс НБУ.
                  </li>
                </ol>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[var(--ink-primary)]">Текст або файл CSV</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setCsvText(SAMPLE_CSV);
                        setError(null);
                      }}
                      className="font-bold text-[var(--ink-secondary)] hover:underline"
                    >
                      Вставити приклад
                    </button>
                    <label className="cursor-pointer font-bold text-[var(--gold-ink)] hover:underline">
                      Обрати файл .csv
                      <input type="file" accept=".csv,text/csv" onChange={handleFile} className="sr-only" />
                    </label>
                  </div>
                </div>
                <textarea
                  rows={5}
                  data-testid="csv-text-input"
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] p-2.5 font-mono-num text-xs text-[var(--ink-primary)]"
                />
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              aria-live="polite"
              className="rounded-xl bg-[var(--neg-tint)] px-3 py-2 text-xs font-semibold text-[var(--neg-ink)]"
            >
              {error}
            </div>
          )}
          {notice && !error && (
            <div className="rounded-xl bg-[var(--gold-tint)] px-3 py-2 text-xs font-semibold text-[var(--gold-ink)]">
              {notice}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            {importedWithNotice ? (
              <button
                type="button"
                data-testid="csv-done-btn"
                onClick={onClose}
                className="glass-key glass-key-active rounded-xl px-4 py-2 font-bold"
              >
                Готово
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="glass-key rounded-xl px-4 py-2 font-bold"
                >
                  Скасувати
                </button>
                <button
                  type="submit"
                  data-testid="csv-submit-btn"
                  className="glass-key glass-key-active inline-flex items-center gap-1.5 rounded-xl px-4 py-2 font-bold"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Додати на графік</span>
                </button>
              </>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
