import React from 'react';
import {
  Calendar,
  ChevronDown,
  Download,
  FileSpreadsheet,
  Moon,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import type {
  BaseRateEntry,
  ChartScaleMode,
  CurrencyMode,
  MarketLayer,
  PaymentFormMode,
  SaleBasisMode,
  UnitMode,
  VatRate,
} from '../types/agro';
import { subtractOneYearIso } from '../utils/pricing';
import { CropIcon } from './CropIcon';
import { DraftNumberInput } from './DraftNumberInput';

interface HeaderControlsProps {
  currencyMode: CurrencyMode;
  onCurrencyModeChange: (m: CurrencyMode) => void;
  baseYear: string;
  onBaseYearChange: (y: string) => void;
  baseRates: Record<string, BaseRateEntry>;
  marketLayer: MarketLayer;
  onMarketLayerChange: (l: MarketLayer) => void;
  scaleMode: ChartScaleMode;
  onScaleModeChange: (s: ChartScaleMode) => void;
  unitMode: UnitMode;
  onUnitModeChange: (u: UnitMode) => void;
  useRealCpi: boolean;
  onUseRealCpiChange: (v: boolean) => void;
  vatRate: VatRate;
  onVatRateChange: (v: VatRate) => void;
  saleBasis: SaleBasisMode;
  onSaleBasisChange: (b: SaleBasisMode) => void;
  paymentForm: PaymentFormMode;
  onPaymentFormChange: (p: PaymentFormMode) => void;
  f2DiscountPct: number;
  logisticsUah: number;
  customUsdRate: number | null;
  largeText: boolean;
  onToggleLargeText: () => void;
  startDate: string;
  endDate: string;
  maxDate: string;
  onRangeChange: (start: string, end: string) => void;
  fxEndDate: string;
  latestUsdRate: number | null;
  activeFilterCount: number;
  filtersOpen: boolean;
  onToggleFiltersOpen: () => void;
  onOpenMobileFilters: () => void;
  onExportCsv: () => void;
  onExportPng: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

export const HeaderControls: React.FC<HeaderControlsProps> = ({
  currencyMode,
  onCurrencyModeChange,
  baseYear,
  onBaseYearChange,
  baseRates,
  marketLayer,
  onMarketLayerChange,
  scaleMode,
  onScaleModeChange,
  unitMode,
  onUnitModeChange,
  useRealCpi,
  onUseRealCpiChange,
  vatRate,
  onVatRateChange,
  saleBasis,
  onSaleBasisChange,
  paymentForm,
  onPaymentFormChange,
  f2DiscountPct,
  logisticsUah,
  customUsdRate,
  largeText,
  onToggleLargeText,
  startDate,
  endDate,
  maxDate,
  onRangeChange,
  fxEndDate,
  latestUsdRate,
  activeFilterCount,
  filtersOpen,
  onToggleFiltersOpen,
  onOpenMobileFilters,
  onExportCsv,
  onExportPng,
  theme,
  onToggleTheme,
}) => {
  const selectableYears = ['2021', '2020', '2019'].filter((y) => baseRates[y]);
  const isCpiApplicable = currencyMode === 'uah';
  const endYearLabel = maxDate.slice(0, 4);
  const datePresets = [
    { id: 'prewar', label: '2019–2021', start: '2019-01-01', end: '2021-12-31' },
    { id: 'war', label: `Війна 2022–${endYearLabel}`, start: '2022-01-01', end: maxDate },
    { id: 'last1y', label: 'Останній рік', start: subtractOneYearIso(maxDate), end: maxDate },
    { id: 'all', label: 'Весь період', start: '2019-01-01', end: maxDate },
  ];

  const currencyLabel =
    currencyMode === 'usd'
      ? '$ USD'
      : currencyMode === 'eur'
        ? '€ EUR'
        : currencyMode === 'uah_fixed'
          ? `₴ за курсом ${baseYear} (${baseRates[baseYear]?.usd_uah.toFixed(2) ?? '27.28'} ₴)`
          : customUsdRate !== null
            ? `₴ за своїм курсом (${customUsdRate.toFixed(2)} ₴/$)`
            : '₴ НБУ на дату';

  const vatLabel = vatRate === 0 ? 'Без ПДВ' : `+${vatRate}% ПДВ`;
  const basisLabel =
    saleBasis === 'exw'
      ? `Елеватор EXW (UA-порт −${logisticsUah.toLocaleString('uk-UA')} ₴/т; ЄС/CBOT без змін)`
      : `Порт FOB/CPT (UA-EXW +${logisticsUah.toLocaleString('uk-UA')} ₴/т; ЄС/CBOT без змін)`;

  return (
    <header className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface-strong)] backdrop-blur-md">
      <div className="mx-auto max-w-[1680px] px-3 sm:px-4">
        {/* TOP ROW: Compact Mobile (48px) / Desktop (58px) */}
        <div className="landscape-header-top flex h-12 items-center justify-between gap-2 lg:h-[58px]">
          <div className="flex min-w-0 items-center gap-2">
            <div className="glass-icon-well h-8 w-8 shrink-0 rounded-xl sm:h-9 sm:w-9">
              <CropIcon seriesId="wheat_ua_exw" size={21} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="font-editorial whitespace-nowrap text-[14px] font-bold tracking-[-0.02em] text-[var(--ink-primary)] min-[420px]:text-[15px] sm:text-[18px]">
                  <span>АгроАналітика</span>
                  <span className="hidden xl:inline"> Україна</span>
                </h1>
                <span className="hidden whitespace-nowrap rounded-full border border-[var(--border-hairline)] bg-[var(--gold-tint)] px-2.5 py-0.5 font-mono-num text-[11px] font-semibold text-[var(--gold-ink)] xl:inline-block">
                  2019–{fxEndDate.split('-').reverse().join('.')}
                </span>
              </div>
              <p className="hidden text-[10px] font-semibold tracking-[0.06em] text-[var(--ink-secondary)] uppercase xl:block">
                Аналітичний Атлас Агроринку
              </p>
            </div>
          </div>

          {/* Mobile right cluster: Live NBU chip + Day/Night key + Filters key */}
          <div className="flex shrink-0 items-center gap-1 lg:hidden">
            {latestUsdRate !== null && (
              <span className="hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-recess)] px-1.5 py-1 font-mono-num text-[11px] font-semibold text-[var(--ink-primary)] min-[400px]:inline-flex sm:px-2 sm:text-xs">
                ₴{latestUsdRate.toFixed(2)}
                <span className="hidden sm:inline">/$</span>
              </span>
            )}
            <button
              type="button"
              data-testid="mobile-large-text-btn"
              aria-label="Перемкнути великий шрифт"
              aria-pressed={largeText}
              onClick={onToggleLargeText}
              className={`glass-key hidden min-h-[40px] min-w-[40px] items-center justify-center rounded-xl px-2 text-xs font-extrabold min-[460px]:inline-flex ${
                largeText ? 'glass-key-active' : ''
              }`}
              title="Збільшити розмір шрифту (А+)"
            >
              А+
            </button>
            <button
              type="button"
              data-testid="mobile-theme-toggle-btn"
              aria-label={theme === 'dark' ? 'Увімкнути денний режим' : 'Увімкнути нічний режим'}
              onClick={onToggleTheme}
              className="glass-key inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl px-2"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4 text-[var(--accent-gold)]" />
              ) : (
                <Moon className="h-4 w-4 text-[var(--accent-primary)]" />
              )}
            </button>
            <button
              type="button"
              data-testid="mobile-filters-btn"
              onClick={onOpenMobileFilters}
              className="glass-key relative inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
              <span>Фільтри</span>
              {activeFilterCount > 0 && (
                <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent-primary)] px-1 font-mono-num text-[11px] font-semibold text-[var(--accent-solid-contrast)]">
                  {activeFilterCount}
                </span>
              )}
            </button>
          </div>

          {/* Desktop 4-Way Tactile Glass Currency Switcher + Collapsible Filters Key + Day/Night + Export */}
          <div className="hidden shrink-0 items-center gap-1.5 lg:flex">
            <div
              className="currency-track shrink-0 gap-0.5 whitespace-nowrap rounded-2xl p-1"
              role="group"
              aria-label="Режим валюти та курсу"
            >
              {(
                [
                  ['usd', '$ USD', ''],
                  ['eur', '€ EUR', ''],
                  ['uah', '₴ НБУ', ' на дату'],
                ] as const
              ).map(([mode, shortLabel, longSuffix]) => {
                const active = currencyMode === mode;
                return (
                  <div
                    key={mode}
                    className={`relative z-10 shrink-0 rounded-[10px] border transition-colors ${
                      active
                        ? 'currency-pill-active'
                        : 'border-transparent'
                    }`}
                  >
                    <button
                      type="button"
                      data-testid={`mode-${mode}`}
                      onClick={() => onCurrencyModeChange(mode)}
                      className={`whitespace-nowrap rounded-[10px] px-2.5 py-1.5 text-[12.5px] font-bold transition-colors xl:px-3 xl:text-[13px] ${
                        active
                          ? 'text-[var(--lens-text)]'
                          : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      {shortLabel}
                      {longSuffix && <span className="hidden xl:inline">{longSuffix}</span>}
                    </button>
                  </div>
                );
              })}

              <div
                className={`relative z-10 flex shrink-0 items-center whitespace-nowrap rounded-[10px] border transition-colors ${
                  currencyMode === 'uah_fixed'
                    ? 'currency-pill-active'
                    : 'border-transparent'
                }`}
              >
                <button
                  type="button"
                  data-testid="mode-uah-fixed"
                  onClick={() => onCurrencyModeChange('uah_fixed')}
                  className={`whitespace-nowrap py-1.5 pl-2.5 pr-1 text-[12.5px] font-bold transition-colors xl:pl-3 xl:pr-1.5 xl:text-[13px] ${
                    currencyMode === 'uah_fixed'
                      ? 'text-[var(--lens-text)]'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                  title="Перераховує USD-ціну за стабільним курсом базового року — прибирає девальвацію гривні"
                >
                  <span className="xl:hidden">₴ Фікс</span>
                  <span className="hidden xl:inline">₴ Без девальвації</span>
                </button>
                <select
                  aria-label="Базовий стабільний рік"
                  data-testid="base-year-select"
                  value={baseYear}
                  onChange={(e) => {
                    onBaseYearChange(e.target.value);
                    onCurrencyModeChange('uah_fixed');
                  }}
                  className={`mr-1 rounded-lg px-1.5 py-0.5 font-mono-num text-xs font-semibold ${
                    currencyMode === 'uah_fixed'
                      ? 'bg-black/20 text-[var(--lens-text)]'
                      : 'bg-[var(--bg-surface-solid)] text-[var(--ink-primary)]'
                  }`}
                >
                  {selectableYears.map((yr) => (
                    <option
                      key={yr}
                      value={yr}
                      className="bg-[var(--bg-surface-solid)] text-[var(--ink-primary)]"
                    >
                      {yr} ({baseRates[yr].usd_uah.toFixed(2)}₴)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="button"
              data-testid="toggle-header-filters-btn"
              aria-expanded={filtersOpen}
              onClick={onToggleFiltersOpen}
              className={`glass-key inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-xs font-bold ${
                !filtersOpen && activeFilterCount > 0 ? 'glass-key-atlas-active text-[var(--gold-ink)]' : ''
              }`}
              title={filtersOpen ? 'Згорнути верхню панель фільтрів' : 'Показати верхню панель фільтрів'}
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
              <span>Фільтри</span>
              {!filtersOpen && activeFilterCount > 0 && (
                <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent-primary)] px-1 font-mono-num text-[10px] font-bold text-[var(--accent-solid-contrast)]">
                  {activeFilterCount}
                </span>
              )}
              <ChevronDown
                className={`h-3.5 w-3.5 opacity-75 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  filtersOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            <button
              type="button"
              data-testid="large-text-btn"
              aria-label="Збільшений шрифт інтерфейсу (А+)"
              aria-pressed={largeText}
              onClick={onToggleLargeText}
              className={`glass-key inline-flex items-center rounded-xl px-2.5 py-1.5 text-xs font-extrabold ${
                largeText ? 'glass-key-active' : ''
              }`}
              title="Збільшений шрифт інтерфейсу (для зручного читання)"
            >
              А+
            </button>

            <button
              type="button"
              data-testid="theme-toggle-btn"
              onClick={onToggleTheme}
              className="glass-key inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold"
              title="Перемкнути світлий («Агро-Атлас») або темний («Нічний Чорнозем») режим"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
                  <span>День</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                  <span>Ніч</span>
                </>
              )}
            </button>

            <div className="flex items-center gap-1.5 border-l border-[var(--border-hairline)] pl-2">
              <button
                type="button"
                data-testid="export-csv-btn"
                onClick={onExportCsv}
                className="glass-key inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-bold"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
                CSV
              </button>
              <button
                type="button"
                onClick={onExportPng}
                className="glass-key inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-bold"
              >
                <Download className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
                PNG
              </button>
            </div>
          </div>
        </div>

        {/* MOBILE ROW 2: Equal-width 4-Way Tactile Glass Currency Bar */}
        <div className="landscape-currency-wrap pb-2 lg:hidden">
          <div
            className="landscape-currency-bar grid min-h-[48px] grid-cols-4 gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] p-1"
            role="group"
            aria-label="Мобільний перемикач валюти"
          >
            {(
              [
                ['usd', '$ USD'],
                ['eur', '€ EUR'],
                ['uah', '₴ UAH'],
                ['uah_fixed', '₴ Фікс'],
              ] as const
            ).map(([m, label]) => {
              const active = currencyMode === m;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => onCurrencyModeChange(m)}
                  className={`min-h-[40px] rounded-lg text-xs font-bold transition-all duration-150 ${
                    active
                      ? 'glass-key-active shadow-xs'
                      : 'text-[var(--ink-secondary)]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {currencyMode === 'uah_fixed' && (
            <div className="atlas-hud-in mt-1.5 flex items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--gold-tint)] px-2.5 py-1 text-xs text-[var(--gold-ink)]">
              <span className="font-semibold">Базовий рік без девальвації:</span>
              <div className="flex items-center gap-1">
                {selectableYears.map((yr) => (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => onBaseYearChange(yr)}
                    className={`rounded-md px-2 py-0.5 font-mono-num text-xs font-bold ${
                      baseYear === yr
                        ? 'glass-key-active'
                        : 'bg-[var(--bg-surface-solid)] text-[var(--ink-primary)]'
                    }`}
                  >
                    {yr}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* DESKTOP ROW 2: Collapsible analytical filters in tactile capsules */}
        {filtersOpen && (
          <div
            data-testid="header-filters-row"
            className="atlas-panel-enter hidden min-h-[44px] flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] py-1.5 text-xs lg:flex"
          >
          <div className="flex flex-wrap items-center gap-2">
            {/* Market layer */}
            <div className="flex items-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] p-0.5">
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
                  data-testid={`layer-${val}`}
                  onClick={() => onMarketLayerChange(val)}
                  className={`rounded-lg px-2.5 py-1 font-bold ${
                    marketLayer === val
                      ? 'glass-key-active'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Scale */}
            <div className="flex items-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] p-0.5">
              <button
                type="button"
                data-testid="scale-absolute"
                onClick={() => onScaleModeChange('absolute')}
                className={`rounded-lg px-2.5 py-1 font-bold ${
                  scaleMode === 'absolute'
                    ? 'glass-key-active'
                    : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                }`}
              >
                У грошах
              </button>
              <button
                type="button"
                data-testid="scale-indexed"
                onClick={() => onScaleModeChange('indexed')}
                className={`rounded-lg px-2.5 py-1 font-bold ${
                  scaleMode === 'indexed'
                    ? 'glass-key-active'
                    : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                }`}
                title="Приводить усі культури до 100% на спільну дату — зручно порівнювати відносний ріст"
              >
                У % (ріст)
              </button>
            </div>

            {/* Units */}
            <div className="flex items-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] p-0.5">
              <button
                type="button"
                data-testid="unit-tonne"
                onClick={() => onUnitModeChange('tonne')}
                className={`rounded-lg px-2 py-1 font-bold ${
                  unitMode === 'tonne'
                    ? 'glass-key-active'
                    : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                }`}
              >
                За тонну
              </button>
              <button
                type="button"
                data-testid="unit-kg"
                onClick={() => onUnitModeChange('kg')}
                className={`rounded-lg px-2 py-1 font-bold ${
                  unitMode === 'kg'
                    ? 'glass-key-active'
                    : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                }`}
              >
                За кг / л
              </button>
            </div>

            {/* Inflation CPI toggle */}
            <div className="flex items-center gap-1.5">
              <label
                className={`glass-key flex cursor-pointer items-center gap-1.5 rounded-xl px-2.5 py-1 font-bold ${
                  useRealCpi && isCpiApplicable
                    ? 'glass-key-atlas-active text-[var(--gold-ink)]'
                    : ''
                }`}
                title="Ділить номінальну гривневу ціну (₴ НБУ на дату) на індекс споживчих цін України (2021 = 100)"
              >
                <input
                  type="checkbox"
                  data-testid="cpi-toggle"
                  checked={useRealCpi}
                  onChange={(e) => onUseRealCpiChange(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-[var(--accent-gold)]"
                />
                <span>ІСЦ</span>
              </label>

              {/* VAT selector (presets + custom %) */}
              <div
                className="flex items-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] p-0.5"
                title="Режим урахування ПДВ: 0%, 14% (зернові/олійні), 20% або власний %"
              >
                {(
                  [
                    [0, 'Без ПДВ'],
                    [14, '+14%'],
                    [20, '+20%'],
                  ] as const
                ).map(([rate, label]) => (
                  <button
                    key={rate}
                    type="button"
                    data-testid={`vat-${rate}`}
                    onClick={() => onVatRateChange(rate)}
                    className={`rounded-lg px-2 py-1 font-bold ${
                      vatRate === rate
                        ? 'glass-key-active'
                        : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
                <label
                  className="ml-0.5 flex items-center gap-0.5 rounded-lg border border-transparent bg-[var(--bg-surface)] px-1.5 py-0.5 focus-within:border-[var(--accent-gold)]"
                  title="Введіть або прокрутіть будь-який власний відсоток ПДВ (0–50%)"
                >
                  <DraftNumberInput
                    data-testid="vat-custom-input"
                    aria-label="Свій відсоток ПДВ"
                    min={0}
                    max={50}
                    step={1}
                    value={vatRate}
                    onCommit={onVatRateChange}
                    className="w-[42px] rounded bg-transparent text-center font-mono-num text-[11px] font-bold text-[var(--ink-primary)]"
                  />
                  <span className="text-[11px] font-bold text-[var(--ink-secondary)]">%</span>
                </label>
              </div>

              {/* Payment Form Ф1 / Ф2 selector */}
              <div
                className="flex items-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] p-0.5"
                title="Форма розрахунку: Ф1 (безготівка з ПДВ/офіційно) або Ф2 (готівковий дисконт)"
              >
                <button
                  type="button"
                  data-testid="payment-form-f1"
                  onClick={() => onPaymentFormChange('f1')}
                  className={`rounded-lg px-2 py-1 font-bold ${
                    paymentForm === 'f1'
                      ? 'glass-key-active'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  Ф1
                </button>
                <button
                  type="button"
                  data-testid="payment-form-f2"
                  onClick={() => onPaymentFormChange('f2')}
                  className={`rounded-lg px-2 py-1 font-bold ${
                    paymentForm === 'f2'
                      ? 'glass-key-active'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  Ф2 −{f2DiscountPct}%
                </button>
              </div>

              {/* Sale Basis selector: EXW vs Port */}
              <div
                className="flex items-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] p-0.5"
                title="Базис продажу для українських культур (перераховує EXW та Порт із поправкою на логістику з калькулятора)"
              >
                <button
                  type="button"
                  data-testid="basis-exw"
                  onClick={() => onSaleBasisChange('exw')}
                  className={`rounded-lg px-2 py-1 font-bold ${
                    saleBasis === 'exw'
                      ? 'glass-key-active'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  Елеватор (EXW)
                </button>
                <button
                  type="button"
                  data-testid="basis-cpt"
                  onClick={() => onSaleBasisChange('cpt')}
                  className={`rounded-lg px-2 py-1 font-bold ${
                    saleBasis === 'cpt'
                      ? 'glass-key-active'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  Порт (FOB/CPT)
                </button>
              </div>

              {useRealCpi && !isCpiApplicable && (
                <button
                  type="button"
                  onClick={() => onCurrencyModeChange('uah')}
                  className="glass-key rounded-xl px-2.5 py-1 text-xs font-bold text-[var(--gold-ink)]"
                >
                  ІСЦ лише для ₴
                </button>
              )}
            </div>
          </div>

          {/* Date presets + custom range */}
          <div className="flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
            {datePresets.map((p) => {
              const active = startDate === p.start && endDate === p.end;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onRangeChange(p.start, p.end)}
                  className={`glass-key rounded-xl px-2.5 py-1 font-bold ${
                    active ? 'glass-key-active' : ''
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
            <div className="flex items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono-num text-xs">
              <input
                type="date"
                aria-label="Дата початку"
                min="2019-01-01"
                max={endDate}
                value={startDate}
                onChange={(e) => e.target.value && onRangeChange(e.target.value, endDate)}
                className="rounded bg-transparent text-[var(--ink-primary)]"
              />
              <span className="text-[var(--ink-secondary)]">–</span>
              <input
                type="date"
                aria-label="Дата завершення"
                min={startDate}
                max={maxDate}
                value={endDate}
                onChange={(e) => e.target.value && onRangeChange(startDate, e.target.value)}
                className="rounded bg-transparent text-[var(--ink-primary)]"
              />
            </div>
          </div>
        </div>
        )}

        {/* Live Mode Hint Strip */}
        <div
          data-testid="mode-hint-bar"
          className="hidden items-center justify-between gap-3 border-t border-[var(--border-hairline)] py-1 text-[11px] text-[var(--ink-secondary)] lg:flex"
        >
          <span className="truncate">
            Активний режим: <strong className="text-[var(--ink-primary)]">{currencyLabel}</strong> ·{' '}
            <strong className="text-[var(--ink-primary)]">{vatLabel}</strong> ·{' '}
            <strong className="text-[var(--ink-primary)]">
              {paymentForm === 'f2' ? `Ф2 (−${f2DiscountPct}%)` : 'Ф1'}
            </strong>{' '}
            · <strong className="text-[var(--ink-primary)]">{basisLabel}</strong> ·{' '}
            <span>{unitMode === 'kg' ? 'За кг/л' : 'За тонну'}</span>
            {useRealCpi && isCpiApplicable ? ' · З урахуванням інфляції (ІСЦ)' : ''}
          </span>
          <div className="flex shrink-0 items-center gap-2">
            {!filtersOpen && (
              <button
                type="button"
                onClick={onToggleFiltersOpen}
                className="font-bold text-[var(--gold-ink)] underline hover:text-[var(--ink-primary)]"
              >
                Показати фільтри
              </button>
            )}
            <span className="font-mono-num">
              Оновлено до {maxDate}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
};
