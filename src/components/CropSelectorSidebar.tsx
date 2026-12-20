import React, { useMemo, useState } from 'react';
import { Check, ChevronDown, HelpCircle, PanelLeftClose, RotateCcw, Search, Upload } from 'lucide-react';
import type {
  CropCategory,
  CropSeries,
  CurrencyMode,
  MarketLayer,
  PaymentFormMode,
  SaleBasisMode,
  UnitMode,
  VatRate,
} from '../types/agro';
import { computeDisplayPrice, formatPrice } from '../utils/pricing';
import { CropIcon } from './CropIcon';

interface CropSelectorSidebarProps {
  layerSeries: CropSeries[];
  colorMap: Record<string, string>;
  selectedIds: string[];
  visibleSelectedCount: number;
  marketLayer: MarketLayer;
  onMarketLayerChange: (l: MarketLayer) => void;
  onToggleSeries: (id: string) => void;
  onResetDefaults: () => void;
  onOpenCsvImport: () => void;
  currencyMode: CurrencyMode;
  baseUsdRate: number;
  unitMode: UnitMode;
  cpiMap: Map<string, number>;
  useRealCpi: boolean;
  latestCpiIndex: number;
  vatRate: VatRate;
  customUsdRate: number | null;
  saleBasis: SaleBasisMode;
  logisticsUah: number;
  paymentForm: PaymentFormMode;
  f2DiscountPct: number;
  onDoneMobile?: () => void;
  onCollapseDesktop?: () => void;
}

const CATEGORY_META: { key: CropCategory; label: string }[] = [
  { key: 'grains', label: 'Зернові' },
  { key: 'oilseeds', label: 'Олійні та олія' },
  { key: 'vegetables', label: 'Овочі та сад' },
  { key: 'processing', label: 'Цукор і переробка' },
];

export const CropSelectorSidebar: React.FC<CropSelectorSidebarProps> = ({
  layerSeries,
  colorMap,
  selectedIds,
  visibleSelectedCount,
  marketLayer,
  onMarketLayerChange,
  onToggleSeries,
  onResetDefaults,
  onOpenCsvImport,
  currencyMode,
  baseUsdRate,
  unitMode,
  cpiMap,
  useRealCpi,
  latestCpiIndex,
  vatRate,
  customUsdRate,
  saleBasis,
  logisticsUah,
  paymentForm,
  f2DiscountPct,
  onDoneMobile,
  onCollapseDesktop,
}) => {
  const [query, setQuery] = useState('');
  const [catFilter, setCatFilter] = useState<CropCategory | 'all'>('all');
  const [hoveredSeriesId, setHoveredSeriesId] = useState<string | null>(null);

  const hoveredSeries = useMemo(
    () => (hoveredSeriesId ? layerSeries.find((s) => s.id === hoveredSeriesId) ?? null : null),
    [hoveredSeriesId, layerSeries],
  );

  const filteredSeries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return layerSeries.filter((s) => {
      if (catFilter !== 'all' && s.market_layer !== 'custom' && s.category !== catFilter) {
        return false;
      }
      if (!q) return true;
      return (
        s.name_uk.toLowerCase().includes(q) ||
        s.crop_group_uk.toLowerCase().includes(q) ||
        s.basis.toLowerCase().includes(q)
      );
    });
  }, [layerSeries, catFilter, query]);

  const customSeries = filteredSeries.filter((s) => s.market_layer === 'custom');

  const getLatestFormatted = (s: CropSeries): string => {
    for (let i = s.points.length - 1; i >= 0; i -= 1) {
      const pt = s.points[i];
      if (pt[1] !== null) {
        const val = computeDisplayPrice(
          pt,
          currencyMode,
          baseUsdRate,
          unitMode,
          s.kg_factor,
          cpiMap,
          useRealCpi,
          latestCpiIndex,
          vatRate,
          customUsdRate,
          saleBasis,
          s.id,
          logisticsUah,
          paymentForm,
          f2DiscountPct,
        );
        return formatPrice(val, currencyMode, unitMode, 'absolute', s.unit_label_small);
      }
    }
    return '—';
  };

  return (
    <aside className="glass-card atlas-rail-in flex flex-col rounded-2xl lg:max-h-[calc(100dvh-var(--header-h,148px)-24px)]">
      <div className="border-b border-[var(--border-hairline)] p-3">
        <div className="flex items-center justify-between gap-2">
          <h2
            data-testid="sidebar-selected-heading"
            title={`Обрано ${visibleSelectedCount} із ${layerSeries.length} доступних у поточному фільтрі ринку`}
            className="font-editorial text-[15px] font-bold text-[var(--ink-primary)]"
          >
            Культури ({visibleSelectedCount}/{layerSeries.length})
          </h2>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onResetDefaults}
              className="glass-key inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-bold"
              title="Повернути 6 базових культур"
            >
              <RotateCcw className="h-3 w-3 text-[var(--accent-gold)]" />
              <span>Базові</span>
            </button>
            {onCollapseDesktop && (
              <button
                type="button"
                data-testid="collapse-crops-sidebar-btn"
                onClick={onCollapseDesktop}
                aria-label="Сховати панель культур"
                title="Сховати панель культур (більше місця для графіків)"
                className="glass-key btn-compact hidden h-7 w-7 items-center justify-center rounded-xl lg:inline-flex"
              >
                <PanelLeftClose className="h-3.5 w-3.5 text-[var(--ink-secondary)]" />
              </button>
            )}
          </div>
        </div>

        {/* Market layer switcher on mobile */}
        <div className="mt-2.5 grid grid-cols-3 gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] p-1 lg:hidden">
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
              className={`min-h-[36px] rounded-lg px-2 text-xs font-bold transition ${
                marketLayer === val
                  ? 'glass-key-active'
                  : 'text-[var(--ink-secondary)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative mt-2.5">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[var(--ink-secondary)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Пошук культури або базису..."
            className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] py-2 pl-8 pr-3 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)] focus:border-[var(--accent-gold)] focus:bg-[var(--bg-surface-solid)]"
          />
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCatFilter('all')}
            className={`glass-key shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${
              catFilter === 'all' ? 'glass-key-active' : ''
            }`}
          >
            Усі
          </button>
          {CATEGORY_META.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => setCatFilter(c.key)}
              className={`glass-key shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${
                catFilter === c.key ? 'glass-key-active' : ''
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <details className="mt-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--gold-tint)] px-2.5 py-2 text-xs text-[var(--ink-primary)]">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-1.5 font-bold text-[var(--gold-ink)]">
            <span className="flex items-center gap-1.5">
              <HelpCircle className="h-3.5 w-3.5 shrink-0" />
              <span>Що означають назви ринків (EXW / FOB / CBOT)?</span>
            </span>
            <ChevronDown className="details-chevron h-3.5 w-3.5 shrink-0 opacity-75" />
          </summary>
          <ul className="mt-1.5 space-y-1 text-[11px] leading-snug text-[var(--ink-secondary)]">
            <li>
              <strong className="text-[var(--ink-primary)]">UA EXW 3кл.:</strong> ціна на лінійному елеваторі / переробці в Україні (без доставки до порту).
            </li>
            <li>
              <strong className="text-[var(--ink-primary)]">UA FOB / 4кл.:</strong> експортна ціна в портах Одеси чи Дунаю (4 кл. = фуражна пшениця &lt;11% білка).
            </li>
            <li>
              <strong className="text-[var(--ink-primary)]">PL/ЄС · HU/ЄС · CIF ЄС:</strong> ринки сусідніх країн ЄС (Польща, Угорщина) або імпорт у порти Європи.
            </li>
            <li>
              <strong className="text-[var(--ink-primary)]">CBOT / ICE:</strong> світові біржові ф’ючерси (Чикаго, Нью-Йорк) як глобальний орієнтир.
            </li>
            <li>
              <strong className="text-[var(--ink-primary)]">UA Роздріб:</strong> середні магазинні/ринкові ціни Держстату (овочі, цукор, олія), не опт із поля.
            </li>
          </ul>
        </details>
      </div>

      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-2.5 lg:p-2">
        {customSeries.length > 0 && (
          <div>
            <div className="px-2 py-1 text-xs font-bold text-[var(--gold-ink)]">
              Власні прайси (CSV)
            </div>
            <div className="space-y-1.5">
              {customSeries.map((s) => {
                const checked = selectedIds.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => onToggleSeries(s.id)}
                    className={`glass-key flex min-h-[50px] w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left ${
                      checked ? 'glass-key-atlas-active' : ''
                    }`}
                  >
                    <span className="glass-icon-well h-7 w-7 shrink-0 rounded-lg">
                      <CropIcon seriesId={s.id} cropGroupUk={s.crop_group_uk} size={17} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-bold text-[var(--ink-primary)]">
                        {s.short_uk}
                      </div>
                      <div className="font-mono-num text-xs text-[var(--ink-secondary)]">
                        {s.coverage_start} – {s.coverage_end}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {CATEGORY_META.map((cat) => {
          const items = filteredSeries.filter(
            (s) => s.market_layer !== 'custom' && s.category === cat.key,
          );
          if (items.length === 0) return null;
          return (
            <div key={cat.key}>
              <div className="px-2 py-1 text-[11px] font-bold tracking-wide text-[var(--ink-secondary)] uppercase">
                {cat.label} ({items.length})
              </div>
              <div className="space-y-1">
                {items.map((s) => {
                  const checked = selectedIds.includes(s.id);
                  const dotColor = colorMap[s.id] ?? 'var(--ink-secondary)';
                  return (
                    <label
                      key={s.id}
                      title={`${s.name_uk}\nБазис: ${s.basis}\nДжерело: ${s.source_name}`}
                      onMouseEnter={() => setHoveredSeriesId(s.id)}
                      onMouseLeave={() =>
                        setHoveredSeriesId((prev) => (prev === s.id ? null : prev))
                      }
                      className={`glass-key flex min-h-[46px] cursor-pointer items-center gap-2 rounded-xl px-2 py-1.5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--accent-gold)] ${
                        checked ? 'glass-key-atlas-active' : ''
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggleSeries(s.id)}
                        onFocus={() => setHoveredSeriesId(s.id)}
                        onBlur={() =>
                          setHoveredSeriesId((prev) => (prev === s.id ? null : prev))
                        }
                        className="sr-only"
                      />
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition ${
                          checked
                            ? 'border-[var(--accent-gold)] bg-[var(--accent-primary)] text-[var(--accent-solid-contrast)]'
                            : 'border-[var(--border-control)] bg-[var(--bg-surface-solid)]'
                        }`}
                      >
                        {checked && <Check className="atlas-check-in h-3 w-3" strokeWidth={2.7} />}
                      </span>
                      <span className="glass-icon-well h-7 w-7 shrink-0 rounded-lg">
                        <CropIcon seriesId={s.id} cropGroupUk={s.crop_group_uk} size={17} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: dotColor }}
                          />
                          <span className="truncate text-[12.5px] font-bold text-[var(--ink-primary)]">
                            {s.short_uk}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center justify-between gap-1.5">
                          <span className="flex min-w-0 items-center gap-1.5">
                            <span
                              className={`whitespace-nowrap rounded px-1.5 py-px text-[10px] font-bold ${
                                s.market_layer === 'ua'
                                  ? 'bg-[var(--gold-tint)] text-[var(--gold-ink)]'
                                  : 'bg-[var(--bg-recess)] text-[var(--ink-secondary)]'
                              }`}
                            >
                              {s.basis_badge}
                            </span>
                            <span className="truncate font-mono-num text-[10.5px] text-[var(--ink-secondary)]">
                              {s.coverage_start.startsWith('2019-')
                                ? s.coverage_end.slice(0, 7)
                                : `з ${s.coverage_start.slice(0, 4)} · ${s.coverage_end.slice(0, 7)}`}
                            </span>
                          </span>
                          <span className="shrink-0 font-mono-num text-xs font-bold text-[var(--ink-primary)]">
                            {getLatestFormatted(s)}
                          </span>
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Fixed-height Full Crop Hover Inspector (never shifts scroll height) + Footer */}
      <div
        data-testid="sidebar-crop-hover-card"
        className="flex h-[84px] shrink-0 flex-col justify-center overflow-hidden border-t border-[var(--border-hairline)] bg-[var(--gold-tint)] px-3 py-2 text-xs"
      >
        {hoveredSeries ? (
          <div key={hoveredSeries.id} className="atlas-text-swap">
            <div className="truncate font-bold leading-snug text-[var(--ink-primary)]">
              {hoveredSeries.name_uk}
            </div>
            <div className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-[var(--ink-secondary)]">
              {hoveredSeries.basis}
            </div>
            <div className="mt-0.5 flex items-center justify-between gap-2 font-mono-num text-[10.5px] text-[var(--gold-ink)]">
              <span className="truncate">{hoveredSeries.source_name}</span>
              <span className="shrink-0">
                {hoveredSeries.coverage_start.slice(0, 7)}–{hoveredSeries.coverage_end.slice(0, 7)}
              </span>
            </div>
          </div>
        ) : (
          <div key="empty" className="atlas-text-swap text-[11px] leading-snug text-[var(--ink-secondary)]">
            Наведіть курсор на будь-яку культуру вище, щоб побачити повну назву, умови поставки й джерело.
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 border-t border-[var(--border-hairline)] p-2.5">
        <button
          type="button"
          onClick={onOpenCsvImport}
          className="glass-key flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border-dashed px-3 text-xs font-bold"
        >
          <Upload className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
          <span>Додати свій прайс (CSV)</span>
        </button>

        {onDoneMobile && (
          <button
            type="button"
            data-testid="mobile-crops-apply-btn"
            onClick={onDoneMobile}
            className="glass-key glass-key-active min-h-[40px] rounded-xl px-4 text-xs font-bold lg:hidden"
          >
            На графік ({visibleSelectedCount})
          </button>
        )}
      </div>
    </aside>
  );
};
