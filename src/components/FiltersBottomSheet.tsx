import React, { useEffect } from 'react';
import { Download, FileSpreadsheet, RotateCcw, Upload, X } from 'lucide-react';
import { DraftNumberInput } from './DraftNumberInput';
import type {
  BaseRateEntry,
  ChartScaleMode,
  CurrencyMode,
  EventCategory,
  MarketLayer,
  PaymentFormMode,
  SaleBasisMode,
  UnitMode,
  VatRate,
} from '../types/agro';

interface FiltersBottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  marketLayer: MarketLayer;
  onMarketLayerChange: (l: MarketLayer) => void;
  scaleMode: ChartScaleMode;
  onScaleModeChange: (s: ChartScaleMode) => void;
  commonAnchorDate?: string;
  unitMode: UnitMode;
  onUnitModeChange: (u: UnitMode) => void;
  currencyMode: CurrencyMode;
  onCurrencyModeChange: (m: CurrencyMode) => void;
  useRealCpi: boolean;
  onUseRealCpiChange: (v: boolean) => void;
  vatRate: VatRate;
  onVatRateChange: (v: VatRate) => void;
  saleBasis: SaleBasisMode;
  onSaleBasisChange: (b: SaleBasisMode) => void;
  paymentForm: PaymentFormMode;
  onPaymentFormChange: (p: PaymentFormMode) => void;
  f2DiscountPct: number;
  largeText: boolean;
  onToggleLargeText: () => void;
  baseYear: string;
  onBaseYearChange: (y: string) => void;
  baseRates: Record<string, BaseRateEntry>;
  startDate: string;
  endDate: string;
  maxDate: string;
  onRangeChange: (start: string, end: string) => void;
  showEvents: boolean;
  onToggleEvents: () => void;
  eventDensity: 'major' | 'all';
  onEventDensityChange: (d: 'major' | 'all') => void;
  activeEventCategories: EventCategory[];
  onToggleEventCategory: (cat: EventCategory) => void;
  majorEventsCount: number;
  totalEventsCount: number;
  onResetFilters: () => void;
  onExportCsv: () => void;
  onExportPng: () => void;
  onOpenCsvImport: () => void;
  theme: 'light' | 'dark';
}

const EVENT_CATS: { key: EventCategory; label: string; color: string; darkColor: string }[] = [
  { key: 'war_logistics', label: 'Війна та логістика', color: '#B5492B', darkColor: '#DE7A5B' },
  { key: 'trade_policy', label: 'Торгівля та квоти', color: '#5B4B9E', darkColor: '#B9A5F5' },
  { key: 'fx_macro', label: 'Валюта та НБУ', color: '#0F5F8C', darkColor: '#68B9E8' },
  { key: 'weather_harvest', label: 'Погода та врожай', color: '#C88A1E', darkColor: '#E2AE4B' },
];

export const FiltersBottomSheet: React.FC<FiltersBottomSheetProps> = ({
  isOpen,
  onClose,
  marketLayer,
  onMarketLayerChange,
  scaleMode,
  onScaleModeChange,
  commonAnchorDate,
  unitMode,
  onUnitModeChange,
  currencyMode,
  onCurrencyModeChange,
  useRealCpi,
  onUseRealCpiChange,
  vatRate,
  onVatRateChange,
  saleBasis,
  onSaleBasisChange,
  paymentForm,
  onPaymentFormChange,
  f2DiscountPct,
  largeText,
  onToggleLargeText,
  baseYear,
  onBaseYearChange,
  baseRates,
  startDate,
  endDate,
  maxDate,
  onRangeChange,
  showEvents,
  onToggleEvents,
  eventDensity,
  onEventDensityChange,
  activeEventCategories,
  onToggleEventCategory,
  majorEventsCount,
  totalEventsCount,
  onResetFilters,
  onExportCsv,
  onExportPng,
  onOpenCsvImport,
  theme,
}) => {
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const selectableYears = ['2021', '2020', '2019'].filter((y) => baseRates[y]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center lg:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Параметри графіка та фільтри"
      data-testid="filters-bottom-sheet"
    >
      <div
        className="fixed inset-0 backdrop-blur-xs"
        style={{ backgroundColor: 'var(--backdrop-overlay)' }}
        onClick={onClose}
      />

      <div className="relative z-10 flex max-h-[85dvh] w-full flex-col rounded-t-2xl border-t border-[var(--border-hairline)] bg-[var(--bg-surface-solid)] shadow-[0_-14px_38px_rgba(0,0,0,0.28)]">
        <div className="flex flex-col items-center border-b border-[var(--border-hairline)] px-4 pb-3 pt-2.5">
          <div className="mb-2 h-1 w-10 rounded-full bg-[var(--border-control)]" />
          <div className="flex w-full items-center justify-between">
            <h2 className="font-editorial text-[16px] font-bold text-[var(--ink-primary)]">
              Параметри графіка
            </h2>
            <button
              type="button"
              aria-label="Закрити параметри"
              onClick={onClose}
              className="glass-key rounded-xl p-1.5 text-[var(--ink-secondary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-4 text-sm">
          <div>
            <div className="mb-2 text-xs font-bold text-[var(--ink-secondary)]">Ринок котирувань</div>
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] p-1">
              {(
                [
                  ['ua', 'Україна'],
                  ['global', 'Світ та ЄС'],
                  ['both', 'Усі ринки'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => onMarketLayerChange(val)}
                  className={`min-h-[40px] rounded-lg px-2 text-xs font-bold transition ${
                    marketLayer === val
                      ? 'glass-key-active'
                      : 'text-[var(--ink-secondary)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <div className="mb-2 text-xs font-bold text-[var(--ink-secondary)]">Шкала графіка</div>
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] p-1">
                <button
                  type="button"
                  onClick={() => onScaleModeChange('absolute')}
                  className={`min-h-[40px] rounded-lg px-2 text-xs font-bold transition ${
                    scaleMode === 'absolute'
                      ? 'glass-key-active'
                      : 'text-[var(--ink-secondary)]'
                  }`}
                >
                  У грошах
                </button>
                <button
                  type="button"
                  onClick={() => onScaleModeChange('indexed')}
                  className={`min-h-[40px] rounded-lg px-2 text-xs font-bold transition ${
                    scaleMode === 'indexed'
                      ? 'glass-key-active'
                      : 'text-[var(--ink-secondary)]'
                  }`}
                >
                  У % (ріст)
                </button>
              </div>
              {scaleMode === 'indexed' && commonAnchorDate && (
                <p className="mt-1.5 font-mono-num text-xs font-semibold text-[var(--accent-positive)]">
                  Старт 100% на спільну дату: {commonAnchorDate}
                </p>
              )}
            </div>

            <div>
              <div className="mb-2 text-xs font-bold text-[var(--ink-secondary)]">Одиниця виміру</div>
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] p-1">
                <button
                  type="button"
                  onClick={() => onUnitModeChange('tonne')}
                  className={`min-h-[40px] rounded-lg px-2 text-xs font-bold transition ${
                    unitMode === 'tonne'
                      ? 'glass-key-active'
                      : 'text-[var(--ink-secondary)]'
                  }`}
                >
                  За тонну
                </button>
                <button
                  type="button"
                  onClick={() => onUnitModeChange('kg')}
                  className={`min-h-[40px] rounded-lg px-2 text-xs font-bold transition ${
                    unitMode === 'kg'
                      ? 'glass-key-active'
                      : 'text-[var(--ink-secondary)]'
                  }`}
                >
                  За кг / л
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] p-3">
            <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-[var(--ink-primary)]">
                  З поправкою на інфляцію (ІСЦ 2021)
                </div>
                <div className="text-xs text-[var(--ink-secondary)]">
                  Показує реальну купівельну силу гривні в цінах 2021 р.
                </div>
              </div>
              <input
                type="checkbox"
                checked={useRealCpi}
                onChange={(e) => onUseRealCpiChange(e.target.checked)}
                className="h-5 w-5 shrink-0 rounded accent-[var(--accent-gold)]"
              />
            </label>

            {useRealCpi && currencyMode !== 'uah' && (
              <div className="flex items-center justify-between gap-2 rounded-lg bg-[var(--gold-tint)] px-3 py-2 text-xs text-[var(--gold-ink)]">
                <span>Інфляція застосовується лише в режимі «₴ UAH».</span>
                <button
                  type="button"
                  onClick={() => onCurrencyModeChange('uah')}
                  className="glass-key shrink-0 rounded-lg px-2.5 py-1 font-bold"
                >
                  Увімкнути ₴ UAH
                </button>
              </div>
            )}

            <div className="border-t border-[var(--border-hairline)] pt-3">
              <div className="mb-2 text-xs font-bold text-[var(--ink-secondary)]">
                Стабільний базовий рік (для режиму «₴ Фікс»)
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {selectableYears.map((yr) => {
                  const active = baseYear === yr;
                  return (
                    <button
                      key={yr}
                      type="button"
                      onClick={() => {
                        onBaseYearChange(yr);
                        onCurrencyModeChange('uah_fixed');
                      }}
                      className={`glass-key min-h-[40px] rounded-xl px-2 py-1.5 font-mono-num text-xs font-bold ${
                        active ? 'glass-key-active' : ''
                      }`}
                    >
                      {yr} ({baseRates[yr].usd_uah.toFixed(2)}₴)
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-[var(--border-hairline)] pt-3">
              <div className="mb-2 text-xs font-bold text-[var(--ink-secondary)]">
                ПДВ та базис продажу
              </div>
              <div className="grid grid-cols-4 gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)] p-1">
                {([0, 14, 20] as const).map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => onVatRateChange(rate)}
                    className={`min-h-[38px] rounded-lg px-1.5 text-xs font-bold ${
                      vatRate === rate ? 'glass-key-active' : 'text-[var(--ink-secondary)]'
                    }`}
                  >
                    {rate === 0 ? 'Без ПДВ' : `+${rate}%`}
                  </button>
                ))}
                <label className="flex min-h-[38px] items-center justify-center gap-0.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-recess)] px-1.5 font-mono-num text-xs font-bold text-[var(--ink-primary)]">
                  <DraftNumberInput
                    min={0}
                    max={50}
                    step={1}
                    aria-label="Свій відсоток ПДВ"
                    value={vatRate}
                    onCommit={onVatRateChange}
                    className="w-10 bg-transparent text-center outline-none"
                  />
                  <span className="text-[var(--ink-secondary)]">%</span>
                </label>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)] p-1">
                <button
                  type="button"
                  onClick={() => onSaleBasisChange('exw')}
                  className={`min-h-[38px] rounded-lg px-2 text-xs font-bold ${
                    saleBasis === 'exw' ? 'glass-key-active' : 'text-[var(--ink-secondary)]'
                  }`}
                >
                  Елеватор (EXW)
                </button>
                <button
                  type="button"
                  onClick={() => onSaleBasisChange('cpt')}
                  className={`min-h-[38px] rounded-lg px-2 text-xs font-bold ${
                    saleBasis === 'cpt' ? 'glass-key-active' : 'text-[var(--ink-secondary)]'
                  }`}
                >
                  Порт (FOB/CPT)
                </button>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)] p-1">
                <button
                  type="button"
                  data-testid="mobile-payment-form-f1"
                  onClick={() => onPaymentFormChange('f1')}
                  className={`min-h-[38px] rounded-lg px-2 text-xs font-bold ${
                    paymentForm === 'f1' ? 'glass-key-active' : 'text-[var(--ink-secondary)]'
                  }`}
                >
                  Форма Ф1 (офіц.)
                </button>
                <button
                  type="button"
                  data-testid="mobile-payment-form-f2"
                  onClick={() => onPaymentFormChange('f2')}
                  className={`min-h-[38px] rounded-lg px-2 text-xs font-bold ${
                    paymentForm === 'f2' ? 'glass-key-active' : 'text-[var(--ink-secondary)]'
                  }`}
                >
                  Форма Ф2 (−{f2DiscountPct}%)
                </button>
              </div>
            </div>

            <label className="flex min-h-[40px] cursor-pointer items-center justify-between border-t border-[var(--border-hairline)] pt-2">
              <span className="text-xs font-bold text-[var(--ink-primary)]">
                Збільшений шрифт інтерфейсу (А+)
              </span>
              <input
                type="checkbox"
                checked={largeText}
                onChange={onToggleLargeText}
                className="h-5 w-5 shrink-0 rounded accent-[var(--accent-gold)]"
              />
            </label>
          </div>

          <div className="space-y-3">
            <div className="text-xs font-bold text-[var(--ink-secondary)]">Точний інтервал дат</div>
            <div className="grid grid-cols-2 gap-2">
              <label className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] px-3 py-2 text-xs">
                <span className="block text-[var(--ink-secondary)]">Від</span>
                <input
                  type="date"
                  min="2019-01-01"
                  max={endDate}
                  value={startDate}
                  onChange={(e) => e.target.value && onRangeChange(e.target.value, endDate)}
                  className="mt-0.5 w-full bg-transparent font-mono-num font-bold text-[var(--ink-primary)] outline-none"
                />
              </label>
              <label className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] px-3 py-2 text-xs">
                <span className="block text-[var(--ink-secondary)]">До</span>
                <input
                  type="date"
                  min={startDate}
                  max={maxDate}
                  value={endDate}
                  onChange={(e) => e.target.value && onRangeChange(startDate, e.target.value)}
                  className="mt-0.5 w-full bg-transparent font-mono-num font-bold text-[var(--ink-primary)] outline-none"
                />
              </label>
            </div>

            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-[var(--ink-primary)]">Події на графіку</span>
                <button
                  type="button"
                  onClick={onToggleEvents}
                  className={`glass-key rounded-xl px-3 py-1 text-xs font-bold ${
                    showEvents ? 'glass-key-active' : ''
                  }`}
                >
                  {showEvents ? 'Увімкнено' : 'Вимкнено'}
                </button>
              </div>

              {showEvents && (
                <>
                  <div className="mt-2.5 grid grid-cols-2 gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)] p-1">
                    <button
                      type="button"
                      onClick={() => onEventDensityChange('major')}
                      className={`min-h-[36px] rounded-lg text-xs font-bold ${
                        eventDensity === 'major' ? 'glass-key-active' : 'text-[var(--ink-secondary)]'
                      }`}
                    >
                      Ключові ({majorEventsCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => onEventDensityChange('all')}
                      className={`min-h-[36px] rounded-lg text-xs font-bold ${
                        eventDensity === 'all' ? 'glass-key-active' : 'text-[var(--ink-secondary)]'
                      }`}
                    >
                      Усі ({totalEventsCount})
                    </button>
                  </div>

                  <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                    {EVENT_CATS.map((cat) => {
                      const active = activeEventCategories.includes(cat.key);
                      const dotColor = theme === 'dark' ? cat.darkColor : cat.color;
                      return (
                        <button
                          key={cat.key}
                          type="button"
                          onClick={() => onToggleEventCategory(cat.key)}
                          className={`glass-key flex min-h-[40px] items-center gap-2 rounded-xl px-2.5 text-left text-xs font-semibold ${
                            active ? 'glass-key-atlas-active' : 'opacity-65'
                          }`}
                        >
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: dotColor }}
                          />
                          <span className="truncate">{cat.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-bold text-[var(--ink-secondary)]">Дані та експорт</div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  onExportCsv();
                  onClose();
                }}
                className="glass-key flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-bold"
              >
                <FileSpreadsheet className="h-4 w-4 text-[var(--accent-gold)]" />
                CSV
              </button>
              <button
                type="button"
                onClick={() => {
                  onExportPng();
                  onClose();
                }}
                className="glass-key flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-bold"
              >
                <Download className="h-4 w-4 text-[var(--accent-gold)]" />
                PNG
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCsvImport();
                }}
                className="glass-key flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-bold"
              >
                <Upload className="h-4 w-4 text-[var(--accent-gold)]" />
                Свій CSV
              </button>
            </div>
          </div>
        </div>

        <div
          className="flex items-center gap-2 border-t border-[var(--border-hairline)] bg-[var(--bg-surface-solid)] px-4 py-3"
          style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
        >
          <button
            type="button"
            onClick={onResetFilters}
            className="glass-key inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-bold"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Скинути
          </button>
          <button
            type="button"
            data-testid="filters-done-btn"
            onClick={onClose}
            className="glass-key glass-key-active min-h-[44px] flex-1 rounded-xl px-4 text-sm font-bold"
          >
            Готово
          </button>
        </div>
      </div>
    </div>
  );
};
