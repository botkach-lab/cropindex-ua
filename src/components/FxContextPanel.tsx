import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { ArrowRight, Banknote, ChevronDown } from 'lucide-react';
import type {
  AgroEvent,
  BaseRateEntry,
  CropSeries,
  CurrencyMode,
  FxDailyTuple,
  PaymentFormMode,
  SaleBasisMode,
  UnitMode,
  VatRate,
} from '../types/agro';
import {
  computeDisplayPrice,
  findLatestPointInRange,
  findNearestWithoutCrossingGap,
  formatPrice,
  lookupCpiIndex,
  lookupFxNearest,
} from '../utils/pricing';

interface FxContextPanelProps {
  fxDaily: FxDailyTuple[];
  baseRates: Record<string, BaseRateEntry>;
  baseYear: string;
  currencyMode: CurrencyMode;
  unitMode: UnitMode;
  startDate: string;
  endDate: string;
  hoveredDate: string | null;
  pinnedDate: string | null;
  selectedSeries: CropSeries[];
  colorMap: Record<string, string>;
  events: AgroEvent[];
  cpiMap: Map<string, number>;
  useRealCpi: boolean;
  latestCpiIndex: number;
  vatRate: VatRate;
  customUsdRate: number | null;
  saleBasis: SaleBasisMode;
  logisticsUah: number;
  paymentForm: PaymentFormMode;
  f2DiscountPct: number;
  onSelectEvent: (eventId: string) => void;
  theme: 'light' | 'dark';
}

export const FxContextPanel: React.FC<FxContextPanelProps> = ({
  fxDaily,
  baseRates,
  baseYear,
  currencyMode,
  unitMode,
  startDate,
  endDate,
  hoveredDate,
  pinnedDate,
  selectedSeries,
  colorMap,
  events,
  cpiMap,
  useRealCpi,
  latestCpiIndex,
  vatRate,
  customUsdRate,
  saleBasis,
  logisticsUah,
  paymentForm,
  f2DiscountPct,
  onSelectEvent,
  theme,
}) => {
  const fxChartRef = useRef<HTMLDivElement | null>(null);
  const fxInstanceRef = useRef<echarts.ECharts | null>(null);
  const [matrixExpandedMobile, setMatrixExpandedMobile] = useState(false);

  const activeDate = hoveredDate ?? pinnedDate;
  const displayDate = activeDate ?? endDate;

  const fxInfo = useMemo(
    () => lookupFxNearest(fxDaily, displayDate),
    [fxDaily, displayDate],
  );
  const baseRateUsd = baseRates[baseYear]?.usd_uah ?? 27.2835;
  const baseRateEur = baseRates[baseYear]?.eur_uah ?? 32.3;

  const devalPct = fxInfo
    ? ((fxInfo.usd_uah - baseRateUsd) / baseRateUsd) * 100
    : 0;
  const cpiVal = lookupCpiIndex(displayDate, cpiMap, latestCpiIndex);

  const fxChartPoints = useMemo(() => {
    const filtered = fxDaily.filter(([d]) => d >= startDate && d <= endDate);
    if (filtered.length <= 420) return filtered;
    const step = Math.ceil(filtered.length / 400);
    return filtered.filter((_, idx) => idx % step === 0 || idx === filtered.length - 1);
  }, [fxDaily, startDate, endDate]);

  useEffect(() => {
    const el = fxChartRef.current;
    if (!el) return;
    const chart = echarts.init(el);
    fxInstanceRef.current = chart;
    let rafId = 0;
    const triggerResize = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        if (!chart.isDisposed() && el.clientWidth > 0) {
          chart.resize();
        }
      });
    };
    const ro = new ResizeObserver(triggerResize);
    ro.observe(el);
    window.addEventListener('resize', triggerResize);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', triggerResize);
      ro.disconnect();
      chart.dispose();
      fxInstanceRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = fxInstanceRef.current;
    if (!chart || chart.isDisposed()) return;

    const isDark = theme === 'dark';
    const inkPrimary = isDark ? '#F3EFE6' : '#18261E';
    const inkSecondary = isDark ? '#9EACA4' : '#5B6B62';
    const axisCol = isDark ? 'rgba(226, 174, 75, 0.2)' : 'rgba(27, 59, 43, 0.16)';
    const splitCol = isDark ? 'rgba(226, 174, 75, 0.08)' : 'rgba(27, 59, 43, 0.08)';
    const usdCol = isDark ? '#44B883' : '#1B3B2B';
    const eurCol = isDark ? '#68B9E8' : '#0F5F8C';
    const baseCol = isDark ? '#E2AE4B' : '#B5492B';

    const option: echarts.EChartsOption = {
      animation: false,
      grid: { left: 36, right: 10, top: 22, bottom: 22 },
      tooltip: {
        trigger: 'axis',
        confine: true,
        backgroundColor: isDark ? 'rgba(16, 24, 20, 0.94)' : 'rgba(255, 253, 249, 0.96)',
        borderColor: isDark ? 'rgba(226, 174, 75, 0.35)' : 'rgba(200, 138, 30, 0.4)',
        textStyle: { color: inkPrimary, fontSize: 11 },
      },
      legend: {
        top: 0,
        right: 6,
        itemWidth: 12,
        itemHeight: 8,
        textStyle: { fontSize: 11, color: inkSecondary },
      },
      xAxis: {
        type: 'time',
        min: startDate,
        max: endDate,
        axisLabel: { color: inkSecondary, fontSize: 10 },
        axisLine: { lineStyle: { color: axisCol } },
      },
      yAxis: {
        type: 'value',
        scale: true,
        axisLabel: { color: inkSecondary, fontSize: 10, fontFamily: 'IBM Plex Mono, monospace' },
        splitLine: { lineStyle: { color: splitCol } },
      },
      series: [
        {
          name: 'USD/UAH',
          type: 'line',
          showSymbol: false,
          lineStyle: { width: 2, color: usdCol },
          itemStyle: { color: usdCol },
          data: fxChartPoints.map((r) => [r[0], r[1]]),
          markLine: {
            symbol: ['none', 'none'],
            silent: true,
            data: [
              {
                yAxis: baseRateUsd,
                lineStyle: { color: baseCol, type: 'dashed', width: 1.2 },
                label: {
                  formatter: `База ${baseYear}: ${baseRateUsd.toFixed(2)}`,
                  position: 'insideEndBottom',
                  fontSize: 10,
                  color: isDark ? '#F5CE7E' : '#8C3118',
                  backgroundColor: isDark ? 'rgba(16,24,20,0.9)' : 'rgba(255,253,249,0.92)',
                  padding: [1, 4],
                  borderRadius: 3,
                },
              },
              ...(activeDate
                ? [
                    {
                      xAxis: activeDate,
                      lineStyle: { color: isDark ? '#E2AE4B' : '#C88A1E', width: 1.75, type: 'solid' as const },
                      label: { show: false },
                    },
                  ]
                : []),
            ],
          },
        },
        {
          name: 'EUR/UAH',
          type: 'line',
          showSymbol: false,
          lineStyle: { width: 1.5, color: eurCol },
          itemStyle: { color: eurCol },
          data: fxChartPoints.map((r) => [r[0], r[2]]),
        },
      ],
    };

    chart.setOption(option, { notMerge: true });
  }, [fxChartPoints, startDate, endDate, baseRateUsd, baseYear, activeDate, theme]);

  const nearestEvent = useMemo(() => {
    let best: AgroEvent | null = null;
    let bestDays = Infinity;
    const t = Date.parse(`${displayDate}T00:00:00Z`);
    for (const ev of events) {
      const diff = Math.abs(Math.round((t - Date.parse(`${ev.date}T00:00:00Z`)) / 86400000));
      if (diff <= 45 && diff < bestDays) {
        bestDays = diff;
        best = ev;
      }
    }
    return best;
  }, [events, displayDate]);

  return (
    <aside
      data-testid="fx-context-panel"
      className="flex w-full flex-col gap-3"
    >
      {/* Card 1: Frosted Glass NBU FX Snapshot */}
      <div className="glass-card rounded-2xl p-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Banknote className="h-4 w-4 text-[var(--accent-gold)]" />
            <h2 className="font-editorial text-[15px] font-bold text-[var(--ink-primary)]">Курс НБУ</h2>
          </div>
          <span
            data-testid="fx-snapshot-date"
            className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-recess)] px-2 py-0.5 font-mono-num text-xs font-semibold text-[var(--ink-primary)]"
          >
            {displayDate}
          </span>
        </div>

        <div className="mt-2.5 grid grid-cols-2 divide-x divide-[var(--border-hairline)] border-y border-[var(--border-hairline)] py-2">
          <div className="pr-2.5">
            <div className="text-xs font-medium text-[var(--ink-secondary)]">USD / UAH</div>
            <div
              data-testid="fx-usd-value"
              className="mt-0.5 font-mono-num text-[21px] font-bold leading-tight tracking-[-0.02em] text-[var(--ink-primary)]"
            >
              {fxInfo ? `${fxInfo.usd_uah.toFixed(2)} ₴` : '—'}
            </div>
            <div className="mt-0.5 font-mono-num text-xs font-semibold text-[var(--gold-ink)]">
              {devalPct >= 0 ? `+${devalPct.toFixed(1)}%` : `${devalPct.toFixed(1)}%`} до {baseYear}
            </div>
          </div>

          <div className="pl-3">
            <div className="text-xs font-medium text-[var(--ink-secondary)]">EUR / UAH</div>
            <div
              data-testid="fx-eur-value"
              className="mt-0.5 font-mono-num text-[21px] font-bold leading-tight tracking-[-0.02em] text-[var(--ink-primary)]"
            >
              {fxInfo ? `${fxInfo.eur_uah.toFixed(2)} ₴` : '—'}
            </div>
            <div className="mt-0.5 font-mono-num text-xs text-[var(--ink-secondary)]">
              База {baseYear}: {baseRateEur.toFixed(2)} ₴
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between py-2 text-xs text-[var(--ink-secondary)]">
          <span>
            Стабільний ({baseYear}):{' '}
            <strong className="font-mono-num text-[var(--ink-primary)]">
              {baseRateUsd.toFixed(2)} ₴/$
            </strong>
          </span>
          <span>
            ІСЦ:{' '}
            <strong className="font-mono-num text-[var(--gold-ink)]">{cpiVal.toFixed(1)}</strong>
          </span>
        </div>

        <div ref={fxChartRef} className="h-[104px] w-full lg:h-[136px]" />
      </div>

      {/* Card 2: Glass 4-Currency Comparison Matrix */}
      <div className="glass-card rounded-2xl">
        <button
          type="button"
          aria-expanded={matrixExpandedMobile}
          onClick={() => setMatrixExpandedMobile((v) => !v)}
          className="flex w-full items-center justify-between px-3.5 py-3 text-left lg:hidden"
        >
          <div>
            <h3 className="font-editorial text-[15px] font-bold text-[var(--ink-primary)]">
              Ціни в 4 валютах ({unitMode === 'kg' ? 'за кг/л' : 'за т'})
            </h3>
            <p className="text-xs text-[var(--ink-secondary)]">
              {activeDate ? (
                <>
                  Станом на <strong className="font-mono-num text-[var(--ink-primary)]">{activeDate}</strong>
                </>
              ) : (
                <>
                  Останні котирування (до <span className="font-mono-num">{displayDate}</span>)
                </>
              )}
            </p>
          </div>
          <ChevronDown
            className={`h-4 w-4 text-[var(--ink-secondary)] transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              matrixExpandedMobile ? 'rotate-180' : ''
            }`}
          />
        </button>

        <div className="hidden px-3.5 py-3 lg:block">
          <h3 className="font-editorial text-[15px] font-bold text-[var(--ink-primary)]">
            Ціни в 4 валютах ({unitMode === 'kg' ? 'за кг/л' : 'за т'})
          </h3>
          <p data-testid="fx-matrix-date-label" className="text-xs text-[var(--ink-secondary)]">
            {activeDate ? (
              <>
                Станом на <strong className="font-mono-num text-[var(--ink-primary)]">{activeDate}</strong>
              </>
            ) : (
              <>
                Останні котирування (до <span className="font-mono-num">{displayDate}</span>)
              </>
            )}
          </p>
        </div>

        <div className="atlas-accordion" data-open={matrixExpandedMobile}>
          <div className="atlas-accordion-inner">
            <div className="border-t border-[var(--border-hairline)]">
          {selectedSeries.length === 0 ? (
            <p className="px-3.5 py-3 text-xs text-[var(--ink-secondary)]">Немає обраних культур.</p>
          ) : (
            <div className="max-h-[300px] overflow-x-auto overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-[var(--bg-surface-strong)] text-[11px] font-bold text-[var(--ink-secondary)] backdrop-blur-sm">
                  <tr>
                    <th className="py-1.5 pl-3 pr-1.5">Культура</th>
                    <th className={`px-1 py-1.5 text-right ${currencyMode === 'usd' ? 'bg-[var(--gold-tint)] text-[var(--gold-ink)]' : ''}`}>
                      USD
                    </th>
                    <th className={`px-1 py-1.5 text-right ${currencyMode === 'eur' ? 'bg-[var(--gold-tint)] text-[var(--gold-ink)]' : ''}`}>
                      EUR
                    </th>
                    <th className={`px-1 py-1.5 text-right ${currencyMode === 'uah' ? 'bg-[var(--gold-tint)] text-[var(--gold-ink)]' : ''}`}>
                      UAH
                    </th>
                    <th className={`py-1.5 pl-1 pr-3 text-right ${currencyMode === 'uah_fixed' ? 'bg-[var(--gold-tint)] text-[var(--gold-ink)]' : ''}`}>
                      {baseYear.slice(2)}₴
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {selectedSeries.map((s) => {
                    const win = s.frequency === 'monthly' ? 35 : 18;
                    const pt = activeDate
                      ? findNearestWithoutCrossingGap(s.points, activeDate, -win, win)
                      : findLatestPointInRange(s.points, startDate, endDate);

                    const valUsd = pt
                      ? computeDisplayPrice(pt, 'usd', baseRateUsd, unitMode, s.kg_factor, cpiMap, false, latestCpiIndex, vatRate, null, saleBasis, s.id, logisticsUah, paymentForm, f2DiscountPct)
                      : null;
                    const valEur = pt
                      ? computeDisplayPrice(pt, 'eur', baseRateUsd, unitMode, s.kg_factor, cpiMap, false, latestCpiIndex, vatRate, null, saleBasis, s.id, logisticsUah, paymentForm, f2DiscountPct)
                      : null;
                    const valUah = pt
                      ? computeDisplayPrice(pt, 'uah', baseRateUsd, unitMode, s.kg_factor, cpiMap, useRealCpi && currencyMode === 'uah', latestCpiIndex, vatRate, currencyMode === 'uah' ? customUsdRate : null, saleBasis, s.id, logisticsUah, paymentForm, f2DiscountPct)
                      : null;
                    const valFix = pt
                      ? computeDisplayPrice(pt, 'uah_fixed', baseRateUsd, unitMode, s.kg_factor, cpiMap, false, latestCpiIndex, vatRate, null, saleBasis, s.id, logisticsUah, paymentForm, f2DiscountPct)
                      : null;

                    const fmtCompact = (v: number | null, sym: string) => {
                      if (v === null) return '—';
                      if (unitMode === 'kg') return `${sym}${v.toFixed(2)}`;
                      return `${sym}${Math.round(v).toLocaleString('uk-UA')}`;
                    };

                    return (
                      <tr
                        key={s.id}
                        data-testid={`fx-card-${s.id}`}
                        className="transition-colors hover:bg-[var(--bg-recess)]"
                      >
                        <td className="py-2 pl-3 pr-1.5">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: colorMap[s.id] ?? s.color }}
                            />
                            <span className="max-w-[92px] truncate font-bold text-[var(--ink-primary)]">
                              {s.short_uk.replace(/\s*\(.*?\)/, '')}
                            </span>
                          </div>
                          <div className="pl-3.5 font-mono-num text-[11px] text-[var(--ink-secondary)]">
                            {pt ? pt[0].slice(2) : 'немає'}
                          </div>
                        </td>
                        <td className={`px-1 py-2 text-right font-mono-num font-medium ${currencyMode === 'usd' ? 'bg-[var(--gold-tint)] font-bold text-[var(--gold-ink)]' : 'text-[var(--ink-primary)]'}`}>
                          {fmtCompact(valUsd, '$')}
                        </td>
                        <td className={`px-1 py-2 text-right font-mono-num font-medium ${currencyMode === 'eur' ? 'bg-[var(--gold-tint)] font-bold text-[var(--gold-ink)]' : 'text-[var(--ink-primary)]'}`}>
                          {fmtCompact(valEur, '€')}
                        </td>
                        <td className={`px-1 py-2 text-right font-mono-num font-medium ${currencyMode === 'uah' ? 'bg-[var(--gold-tint)] font-bold text-[var(--gold-ink)]' : 'text-[var(--ink-primary)]'}`}>
                          {fmtCompact(valUah, '')}
                        </td>
                        <td className={`py-2 pl-1 pr-3 text-right font-mono-num font-medium ${currencyMode === 'uah_fixed' ? 'bg-[var(--gold-tint)] font-bold text-[var(--gold-ink)]' : 'text-[var(--ink-primary)]'}`}>
                          {fmtCompact(valFix, '')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div
                data-testid="fx-matrix-footer"
                className="border-t border-[var(--border-hairline)] px-3 py-1.5 text-xs text-[var(--ink-secondary)]"
              >
                {formatPrice(1, 'uah', unitMode).replace(/[10.,]/g, '').trim()} для UAH та {baseYear.slice(2)}₴ (
                {unitMode === 'kg' ? 'за кг/л' : 'за 1 тонну'})
                {vatRate > 0 ? ` · +${vatRate}% ПДВ` : ''}
                {paymentForm === 'f2' ? ` · Ф2 (−${f2DiscountPct}%)` : ''}
                {saleBasis === 'cpt' ? ' · Порт' : ''}
                {useRealCpi && currencyMode === 'uah' ? ' · ІСЦ' : ''}
                {customUsdRate !== null && currencyMode === 'uah'
                  ? ` · свій курс ${customUsdRate.toFixed(2)}`
                  : ''}
              </div>
            </div>
          )}
            </div>
          </div>
        </div>
      </div>

      {/* Card 3: Nearest Event Link outside plot */}
      {nearestEvent && (
        <div className="glass-card hidden rounded-2xl p-3.5 lg:block">
          <div className="flex items-center justify-between text-xs text-[var(--ink-secondary)]">
            <span className="font-bold text-[var(--neg-ink)]">Найближча подія</span>
            <span className="font-mono-num">{nearestEvent.date}</span>
          </div>
          <p
            key={nearestEvent.id}
            className="atlas-text-swap mt-1 text-[13px] font-bold leading-snug text-[var(--ink-primary)]"
          >
            {nearestEvent.title_uk}
          </p>
          <button
            type="button"
            onClick={() => onSelectEvent(nearestEvent.id)}
            className="glass-key mt-2.5 inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-bold text-[var(--accent-primary)]"
          >
            Дивитись реакцію цін (Δ%)
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </aside>
  );
};
