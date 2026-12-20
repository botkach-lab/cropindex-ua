import React from 'react';
import { Plus, X } from 'lucide-react';
import type {
  ChartScaleMode,
  CropSeries,
  CurrencyMode,
  PaymentFormMode,
  SaleBasisMode,
  UnitMode,
  VatRate,
} from '../types/agro';
import {
  computeDisplayPrice,
  computeRawPrice,
  findLatestPointInRange,
  findNearestWithoutCrossingGap,
  formatPrice,
  getBasisAdjustmentUah,
} from '../utils/pricing';
import { CropIcon } from './CropIcon';

interface ActiveCropTickerProps {
  selectedSeries: CropSeries[];
  colorMap: Record<string, string>;
  focusedSeriesId: string | null;
  onToggleFocus: (id: string) => void;
  onRemoveSeries: (id: string) => void;
  onOpenCropsPicker: () => void;
  activeDate: string | null;
  startDate: string;
  endDate: string;
  currencyMode: CurrencyMode;
  baseUsdRate: number;
  unitMode: UnitMode;
  scaleMode: ChartScaleMode;
  cpiMap: Map<string, number>;
  useRealCpi: boolean;
  latestCpiIndex: number;
  vatRate: VatRate;
  customUsdRate: number | null;
  saleBasis: SaleBasisMode;
  logisticsUah: number;
  paymentForm: PaymentFormMode;
  f2DiscountPct: number;
}

export const ActiveCropTicker: React.FC<ActiveCropTickerProps> = ({
  selectedSeries,
  colorMap,
  focusedSeriesId,
  onToggleFocus,
  onRemoveSeries,
  onOpenCropsPicker,
  activeDate,
  startDate,
  endDate,
  currencyMode,
  baseUsdRate,
  unitMode,
  scaleMode: _scaleMode,
  cpiMap,
  useRealCpi,
  latestCpiIndex,
  vatRate,
  customUsdRate,
  saleBasis,
  logisticsUah,
  paymentForm,
  f2DiscountPct,
}) => {
  const formatBound = (val: number | null, s: CropSeries): string => {
    if (val === null) return '—';
    const full = formatPrice(val, currencyMode, unitMode, 'absolute', s.unit_label_small);
    return full.replace(/\/т$|\/кг$|\/л$/, '');
  };

  return (
    <div
      data-testid="active-crop-ticker"
      className="landscape-ticker-wrap border-b border-[var(--border-hairline)] px-3 py-3 sm:px-4"
    >
      <div className="landscape-ticker-row no-scrollbar flex items-stretch gap-2.5 overflow-x-auto pb-1 snap-x sm:grid sm:grid-cols-2 sm:overflow-visible sm:pb-0 xl:grid-cols-3">
        {selectedSeries.map((s) => {
          const inRangePoints = s.points.filter(
            (p) => p[0] >= startDate && p[0] <= endDate,
          );
          const inRangeActiveDate =
            activeDate && activeDate >= startDate && activeDate <= endDate
              ? activeDate
              : null;

          const win = s.frequency === 'monthly' ? 35 : 18;
          const pt = inRangeActiveDate
            ? findNearestWithoutCrossingGap(inRangePoints, inRangeActiveDate, -win, win)
            : findLatestPointInRange(inRangePoints, startDate, endDate);

          const displayVal = pt
            ? computeDisplayPrice(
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
              )
            : null;

          // Unrounded raw per-tonne values drive dimensionless gaugePct and deltaPct
          const currentRaw = pt
            ? computeRawPrice(
                pt,
                currencyMode,
                baseUsdRate,
                'tonne',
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
              )
            : null;

          let minRaw: number | null = null;
          let maxRaw: number | null = null;
          let firstRaw: number | null = null;
          let minDisplay: number | null = null;
          let maxDisplay: number | null = null;

          for (const p of inRangePoints) {
            if (p[1] === null) continue;
            const raw = computeRawPrice(
              p,
              currencyMode,
              baseUsdRate,
              'tonne',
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
            const disp = computeDisplayPrice(
              p,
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
            if (raw === null || disp === null) continue;
            if (firstRaw === null) firstRaw = raw;
            if (minRaw === null || raw < minRaw) {
              minRaw = raw;
              minDisplay = disp;
            }
            if (maxRaw === null || raw > maxRaw) {
              maxRaw = raw;
              maxDisplay = disp;
            }
          }

          const showGaugeDot =
            currentRaw !== null && minRaw !== null && maxRaw !== null;
          const gaugePct =
            currentRaw !== null && minRaw !== null && maxRaw !== null && maxRaw > minRaw
              ? Math.max(4, Math.min(96, ((currentRaw - minRaw) / (maxRaw - minRaw)) * 100))
              : 50;

          const deltaPct =
            currentRaw !== null && firstRaw !== null && firstRaw > 0
              ? ((currentRaw - firstRaw) / firstRaw) * 100
              : null;

          const color = colorMap[s.id] ?? s.color;
          const isFocused = focusedSeriesId === s.id;
          const isDimmed = focusedSeriesId !== null && !isFocused;

          return (
            <div
              key={s.id}
              data-testid={`ticker-chip-${s.id}`}
              className={`glass-key atlas-ticker-card group relative flex w-[210px] shrink-0 snap-start flex-col justify-between rounded-2xl p-3 sm:w-auto ${
                isFocused ? 'glass-key-atlas-active ring-1 ring-[var(--accent-gold)]' : ''
              } ${isDimmed ? 'opacity-75' : 'opacity-100'}`}
            >
              <button
                type="button"
                aria-label={`Прибрати ${s.short_uk}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onRemoveSeries(s.id);
                }}
                className="btn-compact absolute right-1.5 top-1.5 z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--ink-secondary)] transition-colors hover:bg-[var(--neg-tint)] hover:text-[var(--neg-ink)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => onToggleFocus(s.id)}
                aria-pressed={isFocused}
                title={
                  isFocused
                    ? 'Натисніть, щоб показати всі лінії однаково'
                    : 'Натисніть, щоб виділити цю культуру на графіку'
                }
                className="flex w-full flex-col text-left"
              >
                <div className="flex items-center gap-2 pr-7">
                  <span className="glass-icon-well h-8 w-8 shrink-0 rounded-xl">
                    <CropIcon seriesId={s.id} cropGroupUk={s.crop_group_uk} size={20} />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: color }}
                      />
                      <span className="truncate text-[13px] font-bold text-[var(--ink-primary)]">
                        {s.short_uk.replace(/\s*\(.*?\)/, '')}
                      </span>
                    </div>
                    <span className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-[var(--ink-secondary)]">
                      <span>{s.basis_badge}</span>
                      {(() => {
                        const adj = getBasisAdjustmentUah(s.id, saleBasis, logisticsUah);
                        if (adj === 0) return null;
                        return (
                          <span className="whitespace-nowrap rounded bg-[var(--gold-tint)] px-1.5 py-px font-mono-num text-[10px] font-bold text-[var(--gold-ink)]">
                            {adj < 0
                              ? `−${Math.abs(adj).toLocaleString('uk-UA')}₴ → EXW`
                              : `+${adj.toLocaleString('uk-UA')}₴ → Порт`}
                          </span>
                        );
                      })()}
                    </span>
                  </div>
                </div>

                <div className="landscape-ticker-price mt-2.5 flex items-baseline justify-between gap-2">
                  <span
                    key={`${s.id}-${currencyMode}-${unitMode}-${vatRate}-${saleBasis}-${paymentForm}`}
                    className="roll-animate whitespace-nowrap font-mono-num text-[16px] font-bold leading-none tracking-[-0.02em] text-[var(--ink-primary)] xl:text-[18px]"
                  >
                    {formatPrice(
                      displayVal,
                      currencyMode,
                      unitMode,
                      'absolute',
                      s.unit_label_small,
                    )}
                  </span>
                  {deltaPct !== null && (
                    <span
                      className={`font-mono-num text-xs font-semibold ${
                        deltaPct >= 0 ? 'text-[var(--accent-positive)]' : 'text-[var(--accent-negative)]'
                      }`}
                    >
                      {deltaPct >= 0 ? `+${deltaPct.toFixed(0)}%` : `${deltaPct.toFixed(0)}%`}
                    </span>
                  )}
                </div>
              </button>

              {/* True unrounded range Min–Now–Max thermometer (hides dot cleanly when price is absent/gap) */}
              <div className="landscape-hide-gauge mt-2.5">
                <div className={`atlas-gauge-track ${!showGaugeDot ? 'opacity-45' : ''}`}>
                  {showGaugeDot && (
                    <span
                      className="atlas-gauge-dot"
                      style={{
                        left: `${gaugePct.toFixed(1)}%`,
                        backgroundColor: color,
                      }}
                    />
                  )}
                </div>
                <div className="mt-1 flex items-center justify-between font-mono-num text-[10px] text-[var(--ink-secondary)]">
                  <span>{minDisplay !== null ? `min ${formatBound(minDisplay, s)}` : 'немає даних'}</span>
                  <span>{maxDisplay !== null ? `max ${formatBound(maxDisplay, s)}` : 'пауза'}</span>
                </div>
              </div>
            </div>
          );
        })}

        <button
          type="button"
          onClick={onOpenCropsPicker}
          className="glass-key flex min-h-[44px] w-[140px] shrink-0 items-center justify-center gap-1.5 rounded-2xl border-dashed px-3 text-xs font-bold text-[var(--accent-primary)] sm:w-auto lg:hidden"
        >
          <Plus className="h-4 w-4" />
          <span>Культури</span>
        </button>
      </div>
    </div>
  );
};
