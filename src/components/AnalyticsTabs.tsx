import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as echarts from 'echarts';
import {
  Activity,
  ArrowUpRight,
  Calculator,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  Flag,
  GitCompare,
  Plus,
  RotateCcw,
  Target,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AgroDataset,
  AgroEvent,
  AnalyticsTabId,
  CropSeries,
  CurrencyMode,
  EventCategory,
  FarmCalcParams,
  PaymentFormMode,
  SaleBasisMode,
  UnitMode,
  VatRate,
} from '../types/agro';
import {
  computeEventImpact,
  computeHoldVsSellScenario,
  computeRatioSeries,
  computeSeasonality,
  formatPrice,
  getCropAgroDefaults,
  getCurrencySymbol,
  lookupCpiIndex,
  lookupFxNearest,
  type FarmEconomicsSummary,
  type SeasonalityResult,
} from '../utils/pricing';
import { CropIcon } from './CropIcon';
import { DraftNumberInput } from './DraftNumberInput';

interface AnalyticsTabsProps {
  dataset: AgroDataset;
  allEvents: AgroEvent[];
  onAddCustomEvent: (ev: Omit<AgroEvent, 'id' | 'is_custom'>) => void;
  onDeleteCustomEvent: (id: string) => void;
  allSeries: CropSeries[];
  hiddenSeriesIds: string[];
  onToggleHideSeries: (id: string) => void;
  onRestoreHiddenSeries: () => void;
  onDeleteCustomSeries: (id: string) => void;
  onOpenCsvImport: () => void;
  selectedSeries: CropSeries[];
  colorMap: Record<string, string>;
  activeTab: AnalyticsTabId;
  onTabChange: (tab: AnalyticsTabId) => void;
  selectedEventId: string | null;
  onSelectEvent: (id: string) => void;
  onJumpToEventOnChart: (ev: AgroEvent) => void;
  currencyMode: CurrencyMode;
  baseYear: string;
  baseUsdRate: number;
  unitMode: UnitMode;
  startDate: string;
  endDate: string;
  maxDate: string;
  cpiMap: Map<string, number>;
  useRealCpi: boolean;
  latestCpiIndex: number;
  vatRate: VatRate;
  saleBasis: SaleBasisMode;
  paymentForm: PaymentFormMode;
  onPaymentFormChange: (p: PaymentFormMode) => void;
  farmParams: FarmCalcParams;
  onFarmParamsChange: (next: FarmCalcParams) => void;
  farmEconomics: FarmEconomicsSummary | null;
  primaryFarmSeries?: CropSeries;
  onFocusFarmSeries: (seriesId: string) => void;
  onShowProfitChart: () => void;
  calcPrefill?: { seriesId: string; buyDate: string; nonce: number } | null;
  mobileViewMode?: 'analytics' | 'calculator';
  theme: 'light' | 'dark';
}

const MONTHS_UK = [
  'Січ',
  'Лют',
  'Бер',
  'Кві',
  'Тра',
  'Чер',
  'Лип',
  'Сер',
  'Вер',
  'Жов',
  'Лис',
  'Гру',
];

const CAT_BADGE: Record<EventCategory, { label: string; cls: string }> = {
  war_logistics: {
    label: 'Війна та логістика',
    cls: 'bg-[var(--neg-tint)] text-[var(--neg-ink)] border border-[var(--border-hairline)]',
  },
  trade_policy: {
    label: 'Торгівля та квоти',
    cls: 'bg-[var(--accent-tint)] text-[var(--ink-primary)] border border-[var(--border-hairline)]',
  },
  fx_macro: {
    label: 'Валюта та НБУ',
    cls: 'bg-[var(--pos-tint)] text-[var(--accent-positive)] border border-[var(--border-hairline)]',
  },
  weather_harvest: {
    label: 'Погода та врожай',
    cls: 'bg-[var(--gold-tint)] text-[var(--gold-ink)] border border-[var(--border-hairline)]',
  },
};

const YEAR_COLORS_LIGHT: Record<string, string> = {
  '2019': '#94A3B8',
  '2020': '#64748B',
  '2021': '#0F5F8C',
  '2022': '#B5492B',
  '2023': '#C88A1E',
  '2024': '#5B4B9E',
  '2025': '#20744D',
  '2026': '#1B3B2B',
};

const YEAR_COLORS_DARK: Record<string, string> = {
  '2019': '#7B8A82',
  '2020': '#9AA89F',
  '2021': '#68B9E8',
  '2022': '#E88263',
  '2023': '#E2AE4B',
  '2024': '#B9A5F5',
  '2025': '#44B883',
  '2026': '#F3EFE6',
};

function formatLocalIsoDate(ms: number): string {
  const dt = new Date(ms);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function srgbLuminance(r: number, g: number, b: number): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function heatmapLabelColor(t: number, ramp: [string, string, string]): string {
  const clamped = Math.max(0, Math.min(1, t));
  const [cA, cB, localT] =
    clamped <= 0.5
      ? [hexToRgb(ramp[0]), hexToRgb(ramp[1]), clamped * 2]
      : [hexToRgb(ramp[1]), hexToRgb(ramp[2]), (clamped - 0.5) * 2];
  const r = Math.round(cA[0] + (cB[0] - cA[0]) * localT);
  const g = Math.round(cA[1] + (cB[1] - cA[1]) * localT);
  const b = Math.round(cA[2] + (cB[2] - cA[2]) * localT);
  const lum = srgbLuminance(r, g, b);
  const contrastDark = (lum + 0.05) / (0.0085 + 0.05);
  const contrastLight = (0.931 + 0.05) / (lum + 0.05);
  return contrastDark >= contrastLight ? '#101814' : '#FAF7F0';
}

export const AnalyticsTabs: React.FC<AnalyticsTabsProps> = ({
  dataset,
  allEvents,
  onAddCustomEvent,
  onDeleteCustomEvent,
  allSeries,
  hiddenSeriesIds,
  onToggleHideSeries,
  onRestoreHiddenSeries,
  onDeleteCustomSeries,
  onOpenCsvImport,
  selectedSeries,
  colorMap,
  activeTab,
  onTabChange,
  selectedEventId,
  onSelectEvent,
  onJumpToEventOnChart,
  currencyMode,
  baseYear,
  baseUsdRate,
  unitMode,
  startDate,
  endDate,
  maxDate,
  cpiMap,
  useRealCpi,
  latestCpiIndex,
  vatRate,
  saleBasis,
  paymentForm,
  onPaymentFormChange,
  farmParams,
  onFarmParamsChange,
  farmEconomics,
  primaryFarmSeries,
  onFocusFarmSeries,
  onShowProfitChart,
  calcPrefill,
  mobileViewMode = 'analytics',
  theme,
}) => {
  const [seasonSeriesId, setSeasonSeriesId] = useState<string>(
    selectedSeries[0]?.id ?? 'wheat_ua_exw',
  );
  const [seasonView, setSeasonView] = useState<'lines' | 'band' | 'heatmap'>('lines');
  const [disabledSeasonYears, setDisabledSeasonYears] = useState<string[]>([]);
  const [corridorOverlayYears, setCorridorOverlayYears] = useState<string[]>([maxDate.slice(0, 4)]);
  const [spreadAId, setSpreadAId] = useState<string>('rapeseed_pl');
  const [spreadBId, setSpreadBId] = useState<string>('wheat_ua_exw');

  const [showAddEventForm, setShowAddEventForm] = useState<boolean>(false);
  const [newEvDate, setNewEvDate] = useState<string>(maxDate);
  const [newEvCat, setNewEvCat] = useState<EventCategory>('war_logistics');
  const [newEvTitle, setNewEvTitle] = useState<string>('');
  const [newEvImpact, setNewEvImpact] = useState<string>('');

  const [calcSubMode, setCalcSubMode] = useState<'farm' | 'hold'>('farm');
  const [calcSeriesId, setCalcSeriesId] = useState<string>('wheat_ua_exw');
  const [calcTonnage, setCalcTonnage] = useState<number>(100);
  const [calcBuyDate, setCalcBuyDate] = useState<string>('2021-10-15');
  const [calcSellDate, setCalcSellDate] = useState<string>('2026-10-01');
  const [holdStorageRate, setHoldStorageRate] = useState<number>(0);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 1023px)').matches : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const mq = window.matchMedia('(max-width: 1023px)');
    const onChange = () => setIsMobileViewport(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const activeCustomUsdRate =
    currencyMode === 'uah' && farmParams.useCustomUsd ? farmParams.customUsdRate : null;
  const activeSym = getCurrencySymbol(currencyMode);

  const seasonChartRef = useRef<HTMLDivElement | null>(null);
  const spreadChartRef = useRef<HTMLDivElement | null>(null);
  const farmWaterfallRef = useRef<HTMLDivElement | null>(null);

  const visibleSeries = useMemo(
    () => allSeries.filter((s) => !hiddenSeriesIds.includes(s.id)),
    [allSeries, hiddenSeriesIds],
  );

  useEffect(() => {
    if (visibleSeries.length === 0) return;
    if (!visibleSeries.some((s) => s.id === seasonSeriesId)) {
      const nextId = selectedSeries.find((s) => visibleSeries.some((v) => v.id === s.id))?.id ?? visibleSeries[0].id;
      setSeasonSeriesId(nextId);
      setDisabledSeasonYears([]);
    }
    if (!visibleSeries.some((s) => s.id === spreadAId)) {
      setSpreadAId(visibleSeries[0].id);
    }
    if (!visibleSeries.some((s) => s.id === spreadBId)) {
      setSpreadBId((visibleSeries[1] ?? visibleSeries[0]).id);
    }
    if (!visibleSeries.some((s) => s.id === calcSeriesId)) {
      setCalcSeriesId(visibleSeries[0].id);
    }
  }, [visibleSeries, selectedSeries, seasonSeriesId, spreadAId, spreadBId, calcSeriesId]);

  useEffect(() => {
    if (!calcPrefill) return;
    setCalcSubMode('hold');
    setCalcSeriesId(calcPrefill.seriesId);
    const s = allSeries.find((x) => x.id === calcPrefill.seriesId);
    if (s) {
      const clampedBuy =
        calcPrefill.buyDate < s.coverage_start
          ? s.coverage_start
          : calcPrefill.buyDate > s.coverage_end
            ? s.coverage_start
            : calcPrefill.buyDate;
      setCalcBuyDate(clampedBuy);
      setCalcSellDate(s.coverage_end >= clampedBuy ? s.coverage_end : clampedBuy);
    } else {
      setCalcBuyDate(calcPrefill.buyDate);
    }
  }, [calcPrefill, allSeries]);

  const isMobileCalcOnly = mobileViewMode === 'calculator';
  const effectiveTab: AnalyticsTabId =
    isMobileCalcOnly && isMobileViewport
      ? 'calculator'
      : activeTab === 'calculator' && mobileViewMode === 'analytics' && isMobileViewport
        ? 'events'
        : activeTab;

  const activeEvent: AgroEvent = useMemo(() => {
    return (
      allEvents.find((e) => e.id === selectedEventId) ??
      allEvents.find((e) => e.id === 'invasion_2022') ??
      allEvents[0]
    );
  }, [allEvents, selectedEventId]);

  const eventImpacts = useMemo(() => {
    const targetSeries =
      selectedSeries.length > 0 ? selectedSeries : visibleSeries.slice(0, 6);
    if (targetSeries.length === 0 || !activeEvent) return [];
    return computeEventImpact(
      targetSeries,
      activeEvent.date,
      currencyMode,
      baseUsdRate,
      unitMode,
      cpiMap,
      useRealCpi,
      latestCpiIndex,
      paymentForm,
      farmParams.f2DiscountPct,
      vatRate,
      activeCustomUsdRate,
      saleBasis,
      farmParams.logisticsUah,
    );
  }, [
    selectedSeries,
    visibleSeries,
    activeEvent,
    currencyMode,
    baseUsdRate,
    unitMode,
    cpiMap,
    useRealCpi,
    latestCpiIndex,
    paymentForm,
    farmParams.f2DiscountPct,
    vatRate,
    activeCustomUsdRate,
    saleBasis,
    farmParams.logisticsUah,
  ]);

  const seasonSeries = useMemo(
    () => visibleSeries.find((s) => s.id === seasonSeriesId) ?? visibleSeries[0],
    [visibleSeries, seasonSeriesId],
  );

  const seasonAvailableYears = useMemo(() => {
    if (!seasonSeries) return [];
    const yrs = new Set<string>();
    for (const pt of seasonSeries.points) {
      if (pt[1] !== null) yrs.add(pt[0].slice(0, 4));
    }
    return Array.from(yrs).sort();
  }, [seasonSeries]);

  const seasonMonthCountByYear = useMemo(() => {
    const counts: Record<string, Set<string>> = {};
    if (!seasonSeries) return {} as Record<string, number>;
    for (const pt of seasonSeries.points) {
      if (pt[1] === null) continue;
      const y = pt[0].slice(0, 4);
      const m = pt[0].slice(5, 7);
      counts[y] ??= new Set();
      counts[y].add(m);
    }
    const res: Record<string, number> = {};
    for (const [y, set] of Object.entries(counts)) {
      res[y] = set.size;
    }
    return res;
  }, [seasonSeries]);

  useEffect(() => {
    if (seasonAvailableYears.length === 0) return;
    setCorridorOverlayYears((prev) => {
      const kept = prev.filter((y) => seasonAvailableYears.includes(y));
      if (kept.length === prev.length) return prev;
      return kept;
    });
  }, [seasonAvailableYears]);

  const toggleSeasonYear = (yr: string) => {
    setDisabledSeasonYears((prev) => {
      if (prev.includes(yr)) {
        return prev.filter((y) => y !== yr);
      }
      const activeCount = seasonAvailableYears.filter((y) => !prev.includes(y)).length;
      if (activeCount <= 1) return prev;
      return [...prev, yr];
    });
  };

  const toggleCorridorOverlayYear = (yr: string) => {
    setCorridorOverlayYears((prev) =>
      prev.includes(yr) ? prev.filter((y) => y !== yr) : [...prev, yr].sort(),
    );
  };

  const activeSeasonYears = useMemo(() => {
    if (disabledSeasonYears.length === 0) return undefined;
    return seasonAvailableYears.filter((y) => !disabledSeasonYears.includes(y));
  }, [seasonAvailableYears, disabledSeasonYears]);

  const seasonality = useMemo<SeasonalityResult>(() => {
    if (!seasonSeries) {
      return {
        years: [] as string[],
        completeYearsUsed: [] as string[],
        byYear: {} as Record<string, (number | null)[]>,
        average: Array<number | null>(12).fill(null),
        peakMonthIdx: null,
        troughMonthIdx: null,
      };
    }
    return computeSeasonality(
      seasonSeries,
      currencyMode,
      baseUsdRate,
      unitMode,
      cpiMap,
      useRealCpi,
      latestCpiIndex,
      vatRate,
      activeCustomUsdRate,
      saleBasis,
      farmParams.logisticsUah,
      activeSeasonYears,
      paymentForm,
      farmParams.f2DiscountPct,
      true,
    );
  }, [
    seasonSeries,
    currencyMode,
    baseUsdRate,
    unitMode,
    cpiMap,
    useRealCpi,
    latestCpiIndex,
    vatRate,
    activeCustomUsdRate,
    saleBasis,
    farmParams.logisticsUah,
    activeSeasonYears,
    paymentForm,
    farmParams.f2DiscountPct,
  ]);

  // Render Seasonality Chart (Lines / 5-Year Corridor Band / Year×Month Heatmap)
  useEffect(() => {
    if (effectiveTab !== 'seasonality') return;
    const el = seasonChartRef.current;
    if (!el) return;
    const chart = echarts.init(el);
    const ro = new ResizeObserver(() => {
      if (!chart.isDisposed()) chart.resize();
    });
    ro.observe(el);

    const isDark = theme === 'dark';
    const yearMap = isDark ? YEAR_COLORS_DARK : YEAR_COLORS_LIGHT;
    const inkPrimary = isDark ? '#F3EFE6' : '#18261E';
    const inkSec = isDark ? '#9EACA4' : '#5B6B62';
    const splitCol = isDark ? 'rgba(226, 174, 75, 0.08)' : 'rgba(27, 59, 43, 0.08)';
    const avgCol = isDark ? '#44B883' : '#1F6E4A';
    const goldCol = isDark ? '#E2AE4B' : '#C88A1E';
    const avgSeriesName =
      seasonality.completeYearsUsed.length > 0
        ? `Середня (${seasonality.completeYearsUsed.join(', ')})`
        : 'Середня (немає обраних років)';

    const yearLegendLabel = (yr: string) => {
      const filledMonths = (seasonality.byYear[yr] ?? []).filter((v) => v !== null).length;
      return filledMonths < 12 ? `${yr} (неповний)` : yr;
    };

    if (seasonView === 'heatmap') {
      const hmYears = seasonality.years.filter((y) => !disabledSeasonYears.includes(y));
      if (hmYears.length === 0) {
        chart.clear();
        return () => {
          ro.disconnect();
          chart.dispose();
        };
      }
      const hmData: Array<[number, number, number]> = [];
      let minV = Infinity;
      let maxV = -Infinity;
      hmYears.forEach((yr, yIdx) => {
        const row = seasonality.byYear[yr] ?? [];
        row.forEach((v, mIdx) => {
          if (v !== null) {
            hmData.push([mIdx, yIdx, v]);
            if (v < minV) minV = v;
            if (v > maxV) maxV = v;
          }
        });
      });

      const isNarrowHeatmap =
        (typeof window !== 'undefined' && window.innerWidth < 640) || el.clientWidth < 520;
      const fmtCell = (v: number) =>
        unitMode === 'kg' ? v.toFixed(2) : Math.round(v).toLocaleString('uk-UA');

      const ramp: [string, string, string] = isDark
        ? ['#8D3722', '#C88A1E', '#44B883']
        : ['#D46A4A', '#ECC163', '#20744D'];
      const rangeHm = maxV > minV ? maxV - minV : 1;
      const hmStyledData = hmData.map(([mIdx, yIdx, val]) => ({
        value: [mIdx, yIdx, val] as [number, number, number],
        label: {
          color: heatmapLabelColor((val - minV) / rangeHm, ramp),
        },
      }));

      chart.setOption({
        tooltip: {
          position: 'top',
          confine: true,
          backgroundColor: isDark ? 'rgba(16, 24, 20, 0.94)' : 'rgba(255, 253, 249, 0.96)',
          borderColor: isDark ? 'rgba(226, 174, 75, 0.35)' : 'rgba(200, 138, 30, 0.4)',
          textStyle: { color: inkPrimary, fontSize: 12 },
          formatter: (p: unknown) => {
            const item = p as { value?: [number, number, number] };
            if (!item.value) return '';
            const [mIdx, yIdx, val] = item.value;
            return `<strong>${hmYears[yIdx]} · ${MONTHS_UK[mIdx]}</strong><br/>Ціна: <strong style="font-family:'IBM Plex Mono',monospace">${fmtCell(val)} ${activeSym}</strong>`;
          },
        },
        grid: {
          left: isNarrowHeatmap ? 44 : 54,
          right: isNarrowHeatmap ? 10 : 16,
          top: 14,
          bottom: 54,
        },
        xAxis: {
          type: 'category',
          data: MONTHS_UK,
          splitArea: { show: true },
          axisLabel: { color: inkSec, fontSize: 11 },
        },
        yAxis: {
          type: 'category',
          data: hmYears,
          splitArea: { show: true },
          axisLabel: { color: inkSec, fontSize: 11, fontFamily: 'IBM Plex Mono, monospace' },
        },
        visualMap: {
          min: Number.isFinite(minV) ? minV : 0,
          max: Number.isFinite(maxV) ? (maxV > minV ? maxV : minV + 1) : 100,
          calculable: false,
          orient: 'horizontal',
          left: 'center',
          bottom: 4,
          itemHeight: 140,
          inRange: {
            color: ramp,
          },
          text: ['Вище', 'Нижче'],
          textStyle: { color: inkSec, fontSize: 11 },
        },
        series: [
          {
            name: 'Сезонна теплова карта',
            type: 'heatmap',
            data: hmStyledData,
            label: {
              show: !isNarrowHeatmap,
              fontSize: 10,
              fontFamily: 'IBM Plex Mono, monospace',
              formatter: (p: unknown) => {
                const v = (p as { value?: [number, number, number] }).value?.[2];
                return v === undefined ? '' : fmtCell(v);
              },
            },
            itemStyle: {
              borderRadius: 4,
              borderColor: isDark ? '#141F19' : '#FAF7F0',
              borderWidth: 2,
            },
          },
        ],
      });

      return () => {
        ro.disconnect();
        chart.dispose();
      };
    }

    if (seasonView === 'band') {
      const corridorYears = seasonality.completeYearsUsed;
      const overlayYears = corridorOverlayYears.filter((y) => seasonality.years.includes(y));
      const minLine: (number | null)[] = [];
      const maxLine: (number | null)[] = [];
      const bandDiff: (number | null)[] = [];

      for (let m = 0; m < 12; m += 1) {
        const vals = corridorYears
          .map((y) => seasonality.byYear[y]?.[m] ?? null)
          .filter((v): v is number => v !== null);
        if (vals.length === 0) {
          minLine.push(null);
          maxLine.push(null);
          bandDiff.push(null);
        } else {
          const mn = Math.min(...vals);
          const mx = Math.max(...vals);
          minLine.push(mn);
          maxLine.push(mx);
          bandDiff.push(Math.round((mx - mn) * 100) / 100);
        }
      }

      const overlaySeries = overlayYears.map((yr) => ({
        name: yearLegendLabel(yr),
        type: 'line' as const,
        smooth: 0.2,
        connectNulls: false,
        lineStyle: { width: 2.8, color: yearMap[yr] ?? goldCol },
        itemStyle: { color: yearMap[yr] ?? goldCol },
        data: seasonality.byYear[yr] ?? Array(12).fill(null),
      }));
      const fmtNum = (v: number | null) =>
        v === null ? '—' : `${unitMode === 'kg' ? v.toFixed(2) : Math.round(v).toLocaleString('uk-UA')} ${activeSym}`;

      chart.setOption({
        tooltip: {
          trigger: 'axis',
          confine: true,
          backgroundColor: isDark ? 'rgba(16, 24, 20, 0.94)' : 'rgba(255, 253, 249, 0.96)',
          borderColor: isDark ? 'rgba(226, 174, 75, 0.35)' : 'rgba(200, 138, 30, 0.4)',
          textStyle: { color: inkPrimary, fontSize: 12 },
          formatter: (params: unknown) => {
            const first = Array.isArray(params) ? (params[0] as { dataIndex?: number }) : undefined;
            const mIdx = first?.dataIndex ?? 0;
            const overlayRows = overlayYears
              .map(
                (yr) =>
                  `<div>${yearLegendLabel(yr)}: <strong style="font-family:'IBM Plex Mono',monospace;color:${yearMap[yr] ?? goldCol}">${fmtNum(seasonality.byYear[yr]?.[mIdx] ?? null)}</strong></div>`,
              )
              .join('');
            return `<div style="font-weight:700;margin-bottom:4px">${MONTHS_UK[mIdx]} (${corridorYears.join(', ') || 'без коридору'})</div>
              <div>Максимум: <strong style="font-family:'IBM Plex Mono',monospace">${fmtNum(maxLine[mIdx])}</strong></div>
              <div>Середня: <strong style="font-family:'IBM Plex Mono',monospace;color:${avgCol}">${fmtNum(seasonality.average[mIdx])}</strong></div>
              <div>Мінімум: <strong style="font-family:'IBM Plex Mono',monospace">${fmtNum(minLine[mIdx])}</strong></div>
              ${overlayRows}`;
          },
        },
        legend: {
          top: 0,
          type: 'scroll',
          data: ['Коридор Мін–Макс', avgSeriesName, ...overlaySeries.map((s) => s.name)],
          textStyle: { fontSize: 11, color: inkSec },
        },
        grid: { left: 54, right: 16, top: 36, bottom: 28 },
        xAxis: { type: 'category', data: MONTHS_UK, axisLabel: { color: inkSec, fontSize: 11 } },
        yAxis: {
          type: 'value',
          scale: true,
          axisLabel: { color: inkSec, fontSize: 11, fontFamily: 'IBM Plex Mono, monospace' },
          splitLine: { lineStyle: { color: splitCol } },
        },
        series: [
          {
            name: 'Нижня межа коридору',
            type: 'line',
            stack: 'corridor',
            symbol: 'none',
            silent: true,
            lineStyle: { opacity: 0 },
            areaStyle: { opacity: 0 },
            data: minLine,
          },
          {
            name: 'Коридор Мін–Макс',
            type: 'line',
            stack: 'corridor',
            symbol: 'none',
            lineStyle: { opacity: 0 },
            areaStyle: {
              color: isDark ? 'rgba(226, 174, 75, 0.24)' : 'rgba(200, 138, 30, 0.22)',
            },
            itemStyle: { color: goldCol },
            data: bandDiff,
          },
          {
            name: avgSeriesName,
            type: 'line',
            smooth: 0.2,
            lineStyle: { width: 2.5, type: 'dashed', color: avgCol },
            itemStyle: { color: avgCol },
            data: seasonality.average,
          },
          ...overlaySeries,
        ],
      });

      return () => {
        ro.disconnect();
        chart.dispose();
      };
    }

    const selectedLegendMap: Record<string, boolean> = {};
    for (const yr of seasonality.years) {
      selectedLegendMap[yearLegendLabel(yr)] = !disabledSeasonYears.includes(yr);
    }
    selectedLegendMap[avgSeriesName] = true;

    const seriesOpts: echarts.SeriesOption[] = [
      ...seasonality.years.map((yr) => ({
        name: yearLegendLabel(yr),
        type: 'line' as const,
        smooth: 0.2,
        connectNulls: false,
        lineStyle: {
          width: yr === maxDate.slice(0, 4) || yr === '2022' ? 2.5 : 1.5,
          color: yearMap[yr] ?? inkSec,
        },
        itemStyle: { color: yearMap[yr] ?? inkSec },
        data: seasonality.byYear[yr],
      })),
      {
        name: avgSeriesName,
        type: 'line',
        smooth: 0.2,
        lineStyle: { width: 3, type: 'dashed', color: avgCol },
        itemStyle: { color: avgCol },
        data: seasonality.average,
      },
    ];

    chart.setOption({
      tooltip: {
        trigger: 'axis',
        confine: true,
        backgroundColor: isDark ? 'rgba(16, 24, 20, 0.94)' : 'rgba(255, 253, 249, 0.96)',
        borderColor: isDark ? 'rgba(226, 174, 75, 0.35)' : 'rgba(200, 138, 30, 0.4)',
        textStyle: { color: inkPrimary, fontSize: 12 },
      },
      legend: {
        top: 0,
        type: 'scroll',
        selected: selectedLegendMap,
        textStyle: { fontSize: 11, color: inkSec },
      },
      grid: { left: 54, right: 16, top: 36, bottom: 28 },
      xAxis: { type: 'category', data: MONTHS_UK, axisLabel: { color: inkSec, fontSize: 11 } },
      yAxis: {
        type: 'value',
        scale: true,
        axisLabel: { color: inkSec, fontSize: 11, fontFamily: 'IBM Plex Mono, monospace' },
        splitLine: { lineStyle: { color: splitCol } },
      },
      series: seriesOpts,
    });

    const onLegendChanged = (ev: unknown) => {
      const payload = ev as { name?: string; selected?: Record<string, boolean> };
      if (!payload?.selected) return;
      if (payload.name === avgSeriesName) return;
      const nextDisabled: string[] = [];
      for (const yr of seasonality.years) {
        const lbl = yearLegendLabel(yr);
        if (payload.selected[lbl] === false) {
          nextDisabled.push(yr);
        }
      }
      if (nextDisabled.length >= seasonality.years.length) return;
      setDisabledSeasonYears(nextDisabled);
    };

    chart.on('legendselectchanged', onLegendChanged);

    return () => {
      if (!chart.isDisposed()) {
        chart.off('legendselectchanged', onLegendChanged);
      }
      ro.disconnect();
      chart.dispose();
    };
  }, [effectiveTab, seasonality, disabledSeasonYears, corridorOverlayYears, maxDate, theme, seasonView, activeSym, unitMode]);

  const spreadA = useMemo(
    () => visibleSeries.find((s) => s.id === spreadAId) ?? visibleSeries[0],
    [visibleSeries, spreadAId],
  );
  const spreadB = useMemo(
    () =>
      visibleSeries.find((s) => s.id === spreadBId) ??
      visibleSeries[1] ??
      visibleSeries[0],
    [visibleSeries, spreadBId],
  );

  // Use raw basis quotes (logisticsUah = 0) so ratio (A / B) and spread (A - B) never diverge due to single-sided deduction
  const spreadResult = useMemo(() => {
    if (!spreadA || !spreadB) {
      return { points: [], avgRatio: null, avgSpread: null };
    }
    return computeRatioSeries(
      spreadA,
      spreadB,
      startDate,
      endDate,
      currencyMode,
      baseUsdRate,
      unitMode,
      cpiMap,
      useRealCpi,
      latestCpiIndex,
      vatRate,
      activeCustomUsdRate,
      saleBasis,
      0,
      paymentForm,
      farmParams.f2DiscountPct,
    );
  }, [
    spreadA,
    spreadB,
    startDate,
    endDate,
    currencyMode,
    baseUsdRate,
    unitMode,
    cpiMap,
    useRealCpi,
    latestCpiIndex,
    vatRate,
    activeCustomUsdRate,
    saleBasis,
    paymentForm,
    farmParams.f2DiscountPct,
  ]);

  // Render Spread / Ratio Chart
  useEffect(() => {
    if (effectiveTab !== 'spreads') return;
    const el = spreadChartRef.current;
    if (!el) return;
    const chart = echarts.init(el);
    const ro = new ResizeObserver(() => {
      if (!chart.isDisposed()) chart.resize();
    });
    ro.observe(el);

    const isDark = theme === 'dark';
    const inkSec = isDark ? '#9EACA4' : '#5B6B62';
    const splitCol = isDark ? 'rgba(226, 174, 75, 0.08)' : 'rgba(27, 59, 43, 0.08)';
    const ratioCol = isDark ? '#E2AE4B' : '#1B3B2B';
    const diffCol = isDark ? '#68B9E8' : '#0F5F8C';

    chart.setOption({
      tooltip: {
        trigger: 'axis',
        confine: true,
        backgroundColor: isDark ? 'rgba(16, 24, 20, 0.94)' : 'rgba(255, 253, 249, 0.96)',
        borderColor: isDark ? 'rgba(226, 174, 75, 0.35)' : 'rgba(200, 138, 30, 0.4)',
        textStyle: { color: isDark ? '#F3EFE6' : '#18261E', fontSize: 12 },
        formatter: (params: unknown) => {
          const items = Array.isArray(params) ? params : [];
          if (items.length === 0) return '';
          const first = items[0] as {
            axisValue?: string | number;
            data?: [string, unknown];
          };
          const dVal = Array.isArray(first.data)
            ? String(first.data[0]).slice(0, 10)
            : typeof first.axisValue === 'number'
              ? formatLocalIsoDate(first.axisValue)
              : String(first.axisValue ?? '').slice(0, 10);
          const pt = spreadResult.points.find((p) => p.date === dVal);
          let html = `<div style="font-weight:700;margin-bottom:4px;font-family:'IBM Plex Mono',monospace">${dVal}</div>`;
          if (!pt || pt.ratio === null || pt.spread === null) {
            return `${html}<div style="color:${inkSec}">Пауза ринку (немає співставних торгів на цю дату)</div>`;
          }
          return `${html}
            <div>${spreadA.short_uk}: <strong style="font-family:'IBM Plex Mono',monospace">${pt.valA?.toLocaleString('uk-UA')} ${activeSym}</strong></div>
            <div>${spreadB.short_uk}: <strong style="font-family:'IBM Plex Mono',monospace">${pt.valB?.toLocaleString('uk-UA')} ${activeSym}</strong></div>
            <div style="margin-top:3px">Коефіцієнт (А / Б): <strong>${pt.ratio.toFixed(2)}x</strong></div>
            <div>Різниця (А − Б): <strong>${pt.spread >= 0 ? '+' : ''}${pt.spread.toLocaleString('uk-UA')} ${activeSym}</strong></div>`;
        },
      },
      legend: { top: 0, type: 'scroll', textStyle: { fontSize: 11, color: inkSec } },
      grid: { left: 52, right: 54, top: el.clientWidth < 500 ? 64 : 42, bottom: 32 },
      xAxis: { type: 'time', axisLabel: { color: inkSec, fontSize: 11 } },
      yAxis: [
        {
          type: 'value',
          name: 'Коеф.',
          nameTextStyle: { color: inkSec },
          scale: true,
          axisLabel: { color: inkSec, fontSize: 11, fontFamily: 'IBM Plex Mono, monospace' },
          splitLine: { lineStyle: { color: splitCol } },
        },
        {
          type: 'value',
          name: 'Різниця',
          nameTextStyle: { color: inkSec },
          scale: true,
          axisLabel: { color: inkSec, fontSize: 11, fontFamily: 'IBM Plex Mono, monospace' },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: `${spreadA.short_uk} / ${spreadB.short_uk}`,
          type: 'line',
          yAxisIndex: 0,
          showSymbol: false,
          connectNulls: false,
          lineStyle: { width: 2.25, color: ratioCol },
          itemStyle: { color: ratioCol },
          data: spreadResult.points.map((p) => [p.date, p.ratio]),
          markLine:
            spreadResult.avgRatio !== null
              ? {
                  symbol: ['none', 'none'],
                  data: [
                    {
                      yAxis: spreadResult.avgRatio,
                      lineStyle: { type: 'dashed', color: ratioCol },
                      label: {
                        formatter: `Сер.: ${spreadResult.avgRatio.toFixed(2)}x`,
                        position: 'insideEndTop',
                        color: ratioCol,
                      },
                    },
                  ],
                }
              : undefined,
        },
        {
          name: `${spreadA.short_uk} − ${spreadB.short_uk}`,
          type: 'line',
          yAxisIndex: 1,
          showSymbol: false,
          connectNulls: false,
          lineStyle: { width: 1.5, type: 'dotted', color: diffCol },
          itemStyle: { color: diffCol },
          data: spreadResult.points.map((p) => [p.date, p.spread]),
        },
      ],
    });

    return () => {
      ro.disconnect();
      chart.dispose();
    };
  }, [effectiveTab, spreadA, spreadB, spreadResult, theme]);

  const calcSeries = useMemo(
    () => visibleSeries.find((s) => s.id === calcSeriesId) ?? visibleSeries[0],
    [visibleSeries, calcSeriesId],
  );

  const handleCalcSeriesChange = (newId: string) => {
    setCalcSeriesId(newId);
    const s = visibleSeries.find((x) => x.id === newId);
    if (!s) return;
    const nonNull = s.points.filter((p) => p[1] !== null);
    if (nonNull.length < 2) return;
    let nextBuy = calcBuyDate;
    let nextSell = calcSellDate;
    if (nextBuy < s.coverage_start || nextBuy > s.coverage_end) {
      nextBuy = nonNull[Math.min(nonNull.length - 2, Math.floor(nonNull.length * 0.35))][0];
    }
    if (nextSell > s.coverage_end || nextSell < s.coverage_start) {
      nextSell = nonNull[nonNull.length - 1][0];
    }
    if (nextBuy > nextSell) {
      nextBuy = nonNull[Math.min(nonNull.length - 2, Math.floor(nonNull.length * 0.35))][0];
      nextSell = nonNull[nonNull.length - 1][0];
    }
    setCalcBuyDate(nextBuy);
    setCalcSellDate(nextSell);
  };

  // Render Farm Margin Waterfall Chart (1 tonne breakdown, handles negative margins without clamping)
  useEffect(() => {
    if (effectiveTab !== 'calculator' || calcSubMode !== 'farm') return;
    const wf = farmEconomics?.waterfall;
    const el = farmWaterfallRef.current;
    if (!el || !wf) return;
    const chart = echarts.init(el);
    const ro = new ResizeObserver(() => {
      if (!chart.isDisposed()) chart.resize();
    });
    ro.observe(el);

    const isDark = theme === 'dark';
    const inkPrimary = isDark ? '#F3EFE6' : '#18261E';
    const inkSec = isDark ? '#9EACA4' : '#5B6B62';
    const splitCol = isDark ? 'rgba(226, 174, 75, 0.08)' : 'rgba(27, 59, 43, 0.08)';
    const grossCol = isDark ? '#68B9E8' : '#1B3B2B';
    const dedCol = isDark ? '#E88263' : '#B5492B';
    const storageCol = isDark ? '#E2AE4B' : '#C88A1E';
    const netPosCol = isDark ? '#44B883' : '#1F6E4A';
    const netNegCol = isDark ? '#E88263' : '#B5492B';

    interface WaterfallStep {
      label: string;
      yStart: number;
      yEnd: number;
      displayVal: number;
      color: string;
    }

    const steps: WaterfallStep[] = [];
    let running = wf.grossPricePerTonne;
    steps.push({
      label: wf.basisLogisticsPerTonne > 0 ? 'Порт FOB' : 'Ціна/т',
      yStart: 0,
      yEnd: running,
      displayVal: running,
      color: grossCol,
    });

    if (wf.basisLogisticsPerTonne > 0) {
      const next = running - wf.basisLogisticsPerTonne;
      steps.push({
        label: '−Логістика',
        yStart: running,
        yEnd: next,
        displayVal: -wf.basisLogisticsPerTonne,
        color: dedCol,
      });
      running = next;
    }

    const postProd = running - wf.productionCostPerTonne;
    steps.push({
      label: '−Собівартість',
      yStart: running,
      yEnd: postProd,
      displayVal: -wf.productionCostPerTonne,
      color: dedCol,
    });
    running = postProd;

    if (wf.storageCostPerTonne > 0) {
      const postStorage = running - wf.storageCostPerTonne;
      steps.push({
        label: '−Зберігання',
        yStart: running,
        yEnd: postStorage,
        displayVal: -wf.storageCostPerTonne,
        color: storageCol,
      });
      running = postStorage;
    }

    steps.push({
      label: 'Чиста маржа',
      yStart: 0,
      yEnd: wf.netMarginPerTonne,
      displayVal: wf.netMarginPerTonne,
      color: wf.netMarginPerTonne >= 0 ? netPosCol : netNegCol,
    });

    let minY = 0;
    let maxY = 0;
    for (const s of steps) {
      minY = Math.min(minY, s.yStart, s.yEnd);
      maxY = Math.max(maxY, s.yStart, s.yEnd);
    }
    const rangeY = Math.max(1, maxY - minY);
    const padY = Math.max(rangeY * 0.14, maxY < 100 ? 5 : 50);

    chart.setOption({
      animationDuration: 200,
      tooltip: {
        trigger: 'axis',
        confine: true,
        backgroundColor: isDark ? 'rgba(16, 24, 20, 0.94)' : 'rgba(255, 253, 249, 0.96)',
        borderColor: isDark ? 'rgba(226, 174, 75, 0.35)' : 'rgba(200, 138, 30, 0.4)',
        textStyle: { color: inkPrimary, fontSize: 12 },
        formatter: (params: unknown) => {
          const arr = Array.isArray(params) ? (params as Array<{ dataIndex?: number }>) : [];
          const idx = arr[0]?.dataIndex ?? 0;
          const step = steps[idx];
          if (!step) return '';
          return `<strong>${step.label}</strong>: <span style="font-family:'IBM Plex Mono',monospace;font-weight:700">${Math.round(step.displayVal).toLocaleString('uk-UA')} ${activeSym}/т</span>`;
        },
      },
      grid: { left: 52, right: 12, top: 26, bottom: 28 },
      xAxis: {
        type: 'category',
        data: steps.map((s) => s.label),
        axisLabel: {
          color: inkSec,
          fontSize: el.clientWidth < 460 ? 9.5 : 10,
          fontWeight: 600,
          interval: 0,
        },
      },
      yAxis: {
        type: 'value',
        min: Math.floor(minY < 0 ? minY - padY : 0),
        max: Math.ceil(maxY + padY),
        axisLabel: { color: inkSec, fontSize: 10, fontFamily: 'IBM Plex Mono, monospace' },
        splitLine: { lineStyle: { color: splitCol } },
      },
      series: [
        {
          type: 'custom',
          renderItem: (params: unknown, api: unknown) => {
            const p = params as { dataIndex: number };
            const a = api as {
              value: (dim: number) => number;
              coord: (pt: [number, number]) => [number, number];
              size: (sz: [number, number]) => [number, number];
            };
            const idx = a.value(0);
            const y0 = a.value(1);
            const y1 = a.value(2);
            const topCoord = a.coord([idx, Math.max(y0, y1)]);
            const botCoord = a.coord([idx, Math.min(y0, y1)]);
            const bandW = a.size([1, 0])[0];
            const barW = Math.min(38, Math.max(16, bandW * 0.52));
            const height = Math.max(2, botCoord[1] - topCoord[1]);
            const step = steps[p.dataIndex];
            return {
              type: 'rect',
              shape: {
                x: topCoord[0] - barW / 2,
                y: topCoord[1],
                width: barW,
                height,
                r: 4,
              },
              style: {
                fill: step?.color ?? grossCol,
              },
            };
          },
          encode: { x: 0, y: [1, 2] },
          label: {
            show: true,
            position: 'top',
            fontSize: 10,
            fontFamily: 'IBM Plex Mono, monospace',
            color: inkPrimary,
            formatter: (p: unknown) => {
              const idx = (p as { dataIndex: number }).dataIndex;
              const val = steps[idx]?.displayVal ?? 0;
              return Math.round(val).toLocaleString('uk-UA');
            },
          },
          data: steps.map((s, idx) => [idx, s.yStart, s.yEnd]),
        },
      ],
    });

    return () => {
      ro.disconnect();
      chart.dispose();
    };
  }, [effectiveTab, calcSubMode, farmEconomics?.waterfall, activeSym, theme]);

  const calcOutcome = useMemo(() => {
    if (!calcSeries) {
      return { ok: false as const, reason: 'Немає доступних культур (увімкніть хоча б одне джерело у «Джерела даних»).' };
    }
    return computeHoldVsSellScenario(
      calcSeries,
      calcTonnage,
      calcBuyDate,
      calcSellDate,
      baseUsdRate,
      dataset.fx_daily,
      holdStorageRate,
      {
        vatRate,
        saleBasis,
        logisticsUah: farmParams.logisticsUah,
        paymentForm,
        f2DiscountPct: farmParams.f2DiscountPct,
        customUsdRate: activeCustomUsdRate,
        useRealCpi: useRealCpi && currencyMode === 'uah',
        cpiMap,
        latestCpiIndex,
      },
    );
  }, [
    calcSeries,
    calcTonnage,
    calcBuyDate,
    calcSellDate,
    baseUsdRate,
    dataset.fx_daily,
    holdStorageRate,
    vatRate,
    saleBasis,
    farmParams.logisticsUah,
    paymentForm,
    farmParams.f2DiscountPct,
    activeCustomUsdRate,
    useRealCpi,
    currencyMode,
    cpiMap,
    latestCpiIndex,
  ]);

  const allTabs: { id: AnalyticsTabId; label: string; icon: React.ReactNode }[] = [
    { id: 'events', label: 'Вплив подій', icon: <Flag className="h-3.5 w-3.5" /> },
    { id: 'seasonality', label: 'Сезонність цін', icon: <Activity className="h-3.5 w-3.5" /> },
    { id: 'spreads', label: 'Порівняння культур', icon: <GitCompare className="h-3.5 w-3.5" /> },
    { id: 'calculator', label: 'Калькулятор продажу', icon: <Calculator className="h-3.5 w-3.5" /> },
    { id: 'audit', label: 'Джерела даних', icon: <Database className="h-3.5 w-3.5" /> },
  ];

  return (
    <section className="glass-card mt-3 rounded-2xl lg:mt-4">
      <div className={`border-b border-[var(--border-hairline)] p-2 sm:p-2.5 ${isMobileCalcOnly ? 'hidden lg:block' : ''}`}>
        <div
          role="tablist"
          aria-label="Розділи аналітики"
          className="no-scrollbar flex items-center gap-1.5 overflow-x-auto rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] p-1"
        >
          {allTabs.map((t, idx) => {
            const active = effectiveTab === t.id;
            const hideOnMobile = t.id === 'calculator';
            return (
              <button
                key={t.id}
                id={`analytics-tab-${t.id}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`analytics-panel-${t.id}`}
                data-testid={`tab-${t.id}`}
                onClick={() => onTabChange(t.id)}
                onKeyDown={(e) => {
                  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
                  e.preventDefault();
                  const dir = e.key === 'ArrowRight' ? 1 : -1;
                  const next = allTabs[(idx + dir + allTabs.length) % allTabs.length];
                  onTabChange(next.id);
                  document.getElementById(`analytics-tab-${next.id}`)?.focus();
                }}
                className={`glass-key inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold ${
                  hideOnMobile ? 'hidden lg:inline-flex' : ''
                } ${active ? 'glass-key-active' : ''}`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div
        key={effectiveTab}
        id={`analytics-panel-${effectiveTab}`}
        role="tabpanel"
        aria-labelledby={`analytics-tab-${effectiveTab}`}
        className="atlas-panel-enter p-3 sm:p-4"
      >
        {/* 1. ВПЛИВ ПОДІЙ (EVENT STUDY) */}
        {effectiveTab === 'events' && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="space-y-2 lg:col-span-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[var(--ink-secondary)]">
                  Хронологія ({allEvents.length} подій)
                </span>
                <button
                  type="button"
                  data-testid="toggle-add-event-btn"
                  onClick={() => setShowAddEventForm((v) => !v)}
                  className="glass-key inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-bold text-[var(--gold-ink)]"
                >
                  <Plus
                    className={`h-3.5 w-3.5 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      showAddEventForm ? 'rotate-45' : ''
                    }`}
                  />
                  {showAddEventForm ? 'Сховати форму' : 'Додати свою подію'}
                </button>
              </div>

              {showAddEventForm && (
                <form
                  data-testid="add-event-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newEvTitle.trim()) return;
                    onAddCustomEvent({
                      date: newEvDate || maxDate,
                      category: newEvCat,
                      title_uk: newEvTitle.trim(),
                      short_title_uk: newEvTitle.trim().slice(0, 26),
                      impact_uk:
                        newEvImpact.trim() || 'Користувацька подія для аналізу реакції цін.',
                      crops: ['all'],
                      source_label: 'Користувач',
                    });
                    setNewEvTitle('');
                    setNewEvImpact('');
                    setShowAddEventForm(false);
                  }}
                  className="atlas-hud-in space-y-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)]/85 p-3 text-xs"
                >
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="date"
                      required
                      min="2019-01-01"
                      max="2035-12-31"
                      value={newEvDate}
                      onChange={(e) => setNewEvDate(e.target.value)}
                      className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)] px-2 py-1 font-mono-num font-bold text-[var(--ink-primary)]"
                    />
                    <select
                      value={newEvCat}
                      onChange={(e) => setNewEvCat(e.target.value as EventCategory)}
                      className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)] px-2 py-1 font-bold text-[var(--ink-primary)]"
                    >
                      <option value="war_logistics">Війна та логістика</option>
                      <option value="trade_policy">Торгівля та квоти</option>
                      <option value="fx_macro">Валюта та НБУ</option>
                      <option value="weather_harvest">Погода та врожай</option>
                    </select>
                  </div>
                  <input
                    type="text"
                    required
                    data-testid="custom-event-title"
                    placeholder="Коротка назва події..."
                    value={newEvTitle}
                    onChange={(e) => setNewEvTitle(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)] px-2.5 py-1.5 font-semibold text-[var(--ink-primary)]"
                  />
                  <textarea
                    rows={2}
                    data-testid="custom-event-impact"
                    placeholder="Коментар про причину (необов’язково)..."
                    value={newEvImpact}
                    onChange={(e) => setNewEvImpact(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)] px-2.5 py-1.5 text-[var(--ink-primary)]"
                  />
                  <p className="text-[11px] leading-snug text-[var(--ink-secondary)]">
                    Ціни на графіку залишаються реальними. Ви вказуєте дату події — система сама знайде ціну до неї та порахує Δ% через +7, +30 і +60 днів.
                  </p>
                  <button
                    type="submit"
                    data-testid="submit-custom-event"
                    className="glass-key glass-key-active w-full rounded-lg py-1.5 font-bold"
                  >
                    Зберегти подію та порахувати Δ%
                  </button>
                </form>
              )}

              <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1 lg:max-h-[340px] lg:flex-col lg:overflow-y-auto lg:pr-1">
                {allEvents.map((ev) => {
                  const badge = CAT_BADGE[ev.category];
                  const isSel = ev.id === activeEvent.id;
                  return (
                      <div key={ev.id} className="relative w-[240px] shrink-0 lg:w-full">
                        <button
                          type="button"
                          data-testid={`event-item-${ev.id}`}
                          onClick={() => onSelectEvent(ev.id)}
                          className={`glass-key w-full cursor-pointer rounded-xl p-2.5 text-left ${
                            isSel ? 'glass-key-atlas-active' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 pr-5">
                            <span className="font-mono-num text-xs font-bold text-[var(--ink-primary)]">
                              {ev.date}
                              {ev.end_date ? ` → ${ev.end_date.slice(0, 7)}` : ''}
                            </span>
                            <span className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${badge.cls}`}>
                              {badge.label.split(' ')[0]}
                            </span>
                          </div>
                          <div className="mt-1 line-clamp-2 text-xs font-bold text-[var(--ink-primary)]">
                            {ev.title_uk}
                          </div>
                        </button>
                        {ev.is_custom && (
                          <button
                            type="button"
                            aria-label="Видалити власну подію"
                            onClick={() => onDeleteCustomEvent(ev.id)}
                            className="btn-compact absolute right-2 top-2 z-10 rounded p-0.5 text-[var(--neg-ink)] hover:bg-[var(--neg-tint)]"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)]/75 p-3.5 sm:p-4 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={`rounded-md px-2.5 py-0.5 text-xs font-bold ${CAT_BADGE[activeEvent.category].cls}`}>
                  {CAT_BADGE[activeEvent.category].label}
                </span>
                <button
                  type="button"
                  data-testid="jump-event-to-chart"
                  onClick={() => onJumpToEventOnChart(activeEvent)}
                  className="glass-key glass-key-active inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-bold"
                >
                  <span>Показати на графіку</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>
              <div key={activeEvent.id} className="atlas-text-swap">
                <h3 className="font-editorial mt-2 text-[16px] font-bold text-[var(--ink-primary)]">
                  {activeEvent.title_uk}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
                  {activeEvent.impact_uk} ({activeEvent.source_label})
                </p>
              </div>

              {/* Desktop table */}
              <div className="mt-3 hidden overflow-x-auto sm:block">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-hairline)] text-[var(--ink-secondary)]">
                      <th className="pb-2 font-bold">Культура</th>
                      <th className="pb-2 font-bold">До події</th>
                      <th className="pb-2 text-right font-bold">+7 днів</th>
                      <th className="pb-2 text-right font-bold">+30 днів</th>
                      <th className="pb-2 text-right font-bold">+60 днів</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-hairline)] font-mono-num">
                    {eventImpacts.map((row) => {
                      const fmtDelta = (d: number | null, isWeeklyOnlyCol = false) => {
                        if (d === null) {
                          if (isWeeklyOnlyCol && row.frequency === 'monthly') {
                            return <span className="font-sans text-[var(--ink-secondary)]">Щомісячні дані</span>;
                          }
                          return <span className="font-sans text-[var(--ink-secondary)]">Немає торгів</span>;
                        }
                        const cls =
                          d > 0
                            ? 'text-[var(--accent-positive)] font-bold'
                            : d < 0
                              ? 'text-[var(--accent-negative)] font-bold'
                              : 'text-[var(--ink-secondary)]';
                        return <span className={cls}>{d > 0 ? `+${d.toFixed(1)}%` : `${d.toFixed(1)}%`}</span>;
                      };
                      return (
                        <tr key={row.seriesId} data-testid={`event-impact-row-${row.seriesId}`}>
                          <td className="py-2 pr-2 font-sans font-bold text-[var(--ink-primary)]">
                            <span
                              className="mr-1.5 inline-block h-2 w-2 rounded-full"
                              style={{ backgroundColor: colorMap[row.seriesId] ?? row.color }}
                            />
                            {row.shortName}
                          </td>
                          <td className="py-2 pr-2 text-[var(--ink-primary)]">
                            {row.preValue !== null
                              ? `${formatPrice(row.preValue, currencyMode, unitMode, 'absolute', row.smallUnitLabel)} (${row.preDate})`
                              : '—'}
                          </td>
                          <td className="py-2 text-right">{fmtDelta(row.delta7d, true)}</td>
                          <td className="py-2 text-right">{fmtDelta(row.delta30d)}</td>
                          <td className="py-2 text-right">{fmtDelta(row.delta60d)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile compact impact rows */}
              <div className="mt-3 divide-y divide-[var(--border-hairline)] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] sm:hidden">
                {eventImpacts.map((row) => {
                  const pill = (label: string, d: number | null, weeklyOnly = false) => {
                    const txt =
                      d === null
                        ? weeklyOnly && row.frequency === 'monthly'
                          ? 'міс.'
                          : 'пауза'
                        : d > 0
                          ? `+${d.toFixed(1)}%`
                          : `${d.toFixed(1)}%`;
                    const cls =
                      d === null
                        ? 'bg-[var(--bg-surface)] text-[var(--ink-secondary)]'
                        : d > 0
                          ? 'bg-[var(--pos-tint)] text-[var(--accent-positive)]'
                          : 'bg-[var(--neg-tint)] text-[var(--neg-ink)]';
                    return (
                      <div className={`rounded-lg px-2 py-1 text-center ${cls}`}>
                        <div className="font-sans text-[11px] opacity-80">{label}</div>
                        <div className="font-mono-num text-xs font-bold">{txt}</div>
                      </div>
                    );
                  };
                  return (
                    <div key={row.seriesId} className="p-2.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="flex items-center gap-1.5 font-bold text-[var(--ink-primary)]">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: colorMap[row.seriesId] ?? row.color }}
                          />
                          {row.shortName}
                        </span>
                        <span className="font-mono-num text-[var(--ink-secondary)]">
                          {row.preValue !== null
                            ? formatPrice(row.preValue, currencyMode, unitMode, 'absolute', row.smallUnitLabel)
                            : '—'}
                        </span>
                      </div>
                      <div className="mt-2 grid grid-cols-3 gap-1.5">
                        {pill('+7 дн.', row.delta7d, true)}
                        {pill('+30 дн.', row.delta30d)}
                        {pill('+60 дн.', row.delta60d)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* 2. СЕЗОННІСТЬ ЦІН */}
        {effectiveTab === 'seasonality' && (
          !seasonSeries ? (
            <div className="rounded-xl bg-[var(--gold-tint)] p-3 text-xs font-semibold text-[var(--gold-ink)]">
              Усі джерела приховано — відновіть хоча б одну культуру на вкладці «Джерела даних».
            </div>
          ) : (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="glass-icon-well h-7 w-7 rounded-lg">
                  <CropIcon seriesId={seasonSeries.id} cropGroupUk={seasonSeries.crop_group_uk} size={17} />
                </span>
                <label htmlFor="seasonality-series-select" className="text-xs font-bold text-[var(--ink-primary)]">Культура:</label>
                <select
                  id="seasonality-series-select"
                  data-testid="seasonality-series-select"
                  value={seasonSeries.id}
                  onChange={(e) => {
                    setSeasonSeriesId(e.target.value);
                    setDisabledSeasonYears([]);
                  }}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)] px-2.5 py-1.5 text-xs font-bold text-[var(--ink-primary)]"
                >
                  {visibleSeries.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name_uk}
                    </option>
                  ))}
                </select>
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    data-testid="season-preset-all"
                    onClick={() => setDisabledSeasonYears([])}
                    className={`glass-key rounded-lg px-2 py-1 text-[11px] font-bold ${
                      disabledSeasonYears.length === 0 ? 'glass-key-active' : ''
                    }`}
                  >
                    Усі повні
                  </button>
                  <button
                    type="button"
                    data-testid="season-preset-prewar"
                    disabled={!seasonAvailableYears.some((y) => y <= '2021')}
                    onClick={() =>
                      setDisabledSeasonYears(
                        seasonAvailableYears.filter((y) => y > '2021'),
                      )
                    }
                    className={`glass-key rounded-lg px-2 py-1 text-[11px] font-bold disabled:opacity-40 ${
                      seasonAvailableYears.some((y) => y <= '2021') &&
                      disabledSeasonYears.length === seasonAvailableYears.filter((y) => y > '2021').length &&
                      seasonAvailableYears.filter((y) => y > '2021').every((y) => disabledSeasonYears.includes(y))
                        ? 'glass-key-active'
                        : ''
                    }`}
                  >
                    2019–2021
                  </button>
                  <button
                    type="button"
                    data-testid="season-preset-war"
                    disabled={!seasonAvailableYears.some((y) => y >= '2022')}
                    onClick={() =>
                      setDisabledSeasonYears(
                        seasonAvailableYears.filter((y) => y < '2022'),
                      )
                    }
                    className={`glass-key rounded-lg px-2 py-1 text-[11px] font-bold disabled:opacity-40 ${
                      seasonAvailableYears.some((y) => y < '2022') &&
                      disabledSeasonYears.length === seasonAvailableYears.filter((y) => y < '2022').length &&
                      seasonAvailableYears.filter((y) => y < '2022').every((y) => disabledSeasonYears.includes(y))
                        ? 'glass-key-active'
                        : ''
                    }`}
                  >
                    2022–{maxDate.slice(0, 4)}
                  </button>
                </div>
                <span data-testid="season-years-badge" className="text-xs text-[var(--ink-secondary)]">
                  Середня ({seasonality.completeYearsUsed.join(', ') || 'оберіть хоча б 1 рік у легенді'})
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="flex items-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] p-0.5">
                  <button
                    type="button"
                    data-testid="season-view-lines"
                    onClick={() => setSeasonView('lines')}
                    className={`rounded-lg px-2 py-1 text-[11px] font-bold ${
                      seasonView === 'lines' ? 'glass-key-active' : 'text-[var(--ink-secondary)]'
                    }`}
                  >
                    Лінії
                  </button>
                  <button
                    type="button"
                    data-testid="season-view-band"
                    onClick={() => setSeasonView('band')}
                    className={`rounded-lg px-2 py-1 text-[11px] font-bold ${
                      seasonView === 'band' ? 'glass-key-active' : 'text-[var(--ink-secondary)]'
                    }`}
                  >
                    Коридор років
                  </button>
                  <button
                    type="button"
                    data-testid="season-view-heatmap"
                    onClick={() => setSeasonView('heatmap')}
                    className={`rounded-lg px-2 py-1 text-[11px] font-bold ${
                      seasonView === 'heatmap' ? 'glass-key-active' : 'text-[var(--ink-secondary)]'
                    }`}
                  >
                    Теплова карта
                  </button>
                </div>
                {seasonality.troughMonthIdx !== null && (
                  <span className="rounded-lg bg-[var(--pos-tint)] px-2.5 py-1 font-bold text-[var(--accent-positive)]">
                    Найдешевше зазвичай: {MONTHS_UK[seasonality.troughMonthIdx]}
                  </span>
                )}
                {seasonality.peakMonthIdx !== null && (
                  <span className="rounded-lg bg-[var(--gold-tint)] px-2.5 py-1 font-bold text-[var(--gold-ink)]">
                    Найдорожче зазвичай: {MONTHS_UK[seasonality.peakMonthIdx]}
                  </span>
                )}
              </div>
            </div>
            {/* Touch-friendly year toggle chips for all Seasonality views */}
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-[11px] font-semibold text-[var(--ink-secondary)]">
                Роки у графіку/середній:
              </span>
              {seasonAvailableYears.map((yr) => {
                const active = !disabledSeasonYears.includes(yr);
                const mCount = seasonMonthCountByYear[yr] ?? 12;
                const isPartial = mCount < 12;
                const dotCol = (theme === 'dark' ? YEAR_COLORS_DARK : YEAR_COLORS_LIGHT)[yr] ?? 'var(--accent-gold)';
                return (
                  <button
                    key={yr}
                    type="button"
                    data-testid={`season-year-chip-${yr}`}
                    aria-pressed={active}
                    title={
                      isPartial
                        ? `${yr}: неповний рік (${mCount}/12 міс.) — не спотворює середню, поки обрані повні роки`
                        : `${yr}: повний рік (${mCount}/12 міс.)`
                    }
                    onClick={() => toggleSeasonYear(yr)}
                    className={`glass-key btn-compact inline-flex min-h-[30px] items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono-num text-[11px] font-bold transition ${
                      active ? 'glass-key-atlas-active text-[var(--ink-primary)]' : 'opacity-45'
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: dotCol }}
                    />
                    <span>{yr}</span>
                    {isPartial && <span className="text-[9.5px] opacity-65">*</span>}
                  </button>
                );
              })}
            </div>
            {seasonView === 'band' && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-[11px] font-semibold text-[var(--ink-secondary)]">
                  Накласти рік на коридор:
                </span>
                {seasonAvailableYears.map((yr) => {
                  const active = corridorOverlayYears.includes(yr);
                  const dotCol =
                    active && theme === 'light' && yr === '2026'
                      ? '#E2AE4B'
                      : (theme === 'dark' ? YEAR_COLORS_DARK : YEAR_COLORS_LIGHT)[yr] ?? 'var(--accent-gold)';
                  return (
                    <button
                      key={yr}
                      type="button"
                      data-testid={`corridor-overlay-${yr}`}
                      aria-pressed={active}
                      onClick={() => toggleCorridorOverlayYear(yr)}
                      className={`glass-key btn-compact inline-flex min-h-[30px] items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono-num text-[11px] font-bold transition ${
                        active ? 'glass-key-active' : 'opacity-65'
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${active ? 'ring-1 ring-white/40' : ''}`}
                        style={{ backgroundColor: dotCol }}
                      />
                      <span>{yr}</span>
                    </button>
                  );
                })}
              </div>
            )}
            <div key={seasonView} className="atlas-panel-enter">
              <div ref={seasonChartRef} className="mt-3 h-[280px] w-full sm:h-[320px]" />
            </div>
            {seasonSeries.gap_count > 0 && (
              <p
                data-testid="season-gap-note"
                className="mt-2 text-xs text-[var(--ink-secondary)]"
              >
                Перервані лінії (напр. 2022, 2023 чи 2026 р.) — це місяці реальної зупинки морських торгів або відсутності котирувань у першоджерелі; штучного з’єднання немає.
              </p>
            )}
          </div>
          )
        )}

        {/* 3. ПОРІВНЯННЯ КУЛЬТУР (СПРЕДИ) */}
        {effectiveTab === 'spreads' && (
          !spreadA || !spreadB ? (
            <div className="rounded-xl bg-[var(--gold-tint)] p-3 text-xs font-semibold text-[var(--gold-ink)]">
              Недостатньо активних культур для порівняння.
            </div>
          ) : (
          <div>
            <div className="mb-2 flex flex-wrap items-center gap-1.5 text-xs">
              <span className="font-semibold text-[var(--ink-secondary)]">Швидкі пресети:</span>
              {(
                [
                  ['wheat-cbot', 'Пшениця UA EXW vs CBOT', 'wheat_ua_exw', 'wheat_cbot'],
                  ['wheat-port-exw', 'Пшениця Порт FOB vs EXW', 'wheat_ua_fob', 'wheat_ua_exw'],
                  ['corn-cbot', 'Кукурудза UA FOB vs CBOT', 'corn_ua_fob', 'corn_cbot'],
                ] as const
              ).map(([slug, label, idA, idB]) => {
                const existsA = visibleSeries.some((s) => s.id === idA);
                const existsB = visibleSeries.some((s) => s.id === idB);
                if (!existsA || !existsB) return null;
                const active = spreadA.id === idA && spreadB.id === idB;
                return (
                  <button
                    key={slug}
                    type="button"
                    data-testid={`spread-preset-${slug}`}
                    onClick={() => {
                      setSpreadAId(idA);
                      setSpreadBId(idB);
                    }}
                    className={`glass-key rounded-xl px-2.5 py-1 text-[11px] font-bold ${
                      active ? 'glass-key-active' : ''
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label htmlFor="spread-a-select" className="font-bold text-[var(--ink-primary)]">Культура А:</label>
                <select
                  id="spread-a-select"
                  value={spreadA.id}
                  onChange={(e) => setSpreadAId(e.target.value)}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)] px-2.5 py-1.5 text-xs font-bold text-[var(--ink-primary)]"
                >
                  {visibleSeries.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name_uk}
                    </option>
                  ))}
                </select>
                <label htmlFor="spread-b-select" className="font-bold text-[var(--ink-secondary)]">проти культури Б:</label>
                <select
                  id="spread-b-select"
                  value={spreadB.id}
                  onChange={(e) => setSpreadBId(e.target.value)}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)] px-2.5 py-1.5 text-xs font-bold text-[var(--ink-primary)]"
                >
                  {visibleSeries.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name_uk}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {spreadResult.avgRatio !== null && (
                  <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--gold-tint)] px-2.5 py-1 font-mono-num text-xs font-bold text-[var(--gold-ink)]">
                    Середнє: {spreadResult.avgRatio.toFixed(2)}x
                    {spreadResult.avgSpread !== null
                      ? ` · ${spreadResult.avgSpread >= 0 ? '+' : ''}${
                          unitMode === 'kg'
                            ? spreadResult.avgSpread.toFixed(2)
                            : Math.round(spreadResult.avgSpread).toLocaleString('uk-UA')
                        } ${activeSym}`
                      : ''}
                  </div>
                )}
              </div>
            </div>
            {(spreadA.basis_badge.includes('4кл') || spreadB.basis_badge.includes('3кл')) &&
              spreadA.crop_group === spreadB.crop_group && (
                <p className="mt-1.5 text-xs text-[var(--ink-secondary)]">
                  Примітка: порівняння йде по чистих базисах джерел — наприклад, фураж 4 кл. (FOB) часто торгувався дешевше за 3-й продовольчий клас (EXW) на переробку.
                </p>
              )}
            <div ref={spreadChartRef} className="mt-3 h-[280px] w-full sm:h-[320px]" />
          </div>
          )
        )}

        {/* 4. КАЛЬКУЛЯТОР ПРОДАЖУ ТА ЕКОНОМІКИ ГОСПОДАРСТВА */}
        {effectiveTab === 'calculator' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] p-1 text-xs">
                <button
                  type="button"
                  data-testid="calc-submode-farm"
                  onClick={() => setCalcSubMode('farm')}
                  className={`rounded-lg px-3 py-1.5 font-bold ${
                    calcSubMode === 'farm'
                      ? 'glass-key-active'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  Прибуток господарства (га / в нуль)
                </button>
                <button
                  type="button"
                  data-testid="calc-submode-hold"
                  onClick={() => setCalcSubMode('hold')}
                  className={`rounded-lg px-3 py-1.5 font-bold ${
                    calcSubMode === 'hold'
                      ? 'glass-key-active'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  Тримати чи продавати (2 дати)
                </button>
              </div>
              <span className="text-xs text-[var(--ink-secondary)]">
                Активний базис:{' '}
                <strong className="text-[var(--ink-primary)]">
                  {saleBasis === 'exw' ? 'Елеватор (EXW)' : 'Порт (FOB/CPT)'}
                </strong>{' '}
                ·{' '}
                <strong className="text-[var(--ink-primary)]">
                  {vatRate === 0 ? 'Без ПДВ' : `+${vatRate}% ПДВ`}
                </strong>
              </span>
            </div>

            {calcSubMode === 'farm' ? (
              <div key="farm" className="atlas-panel-enter grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="space-y-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)]/75 p-3.5 sm:p-4 lg:col-span-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="glass-icon-well h-8 w-8 rounded-xl">
                        <CropIcon
                          seriesId={primaryFarmSeries?.id ?? 'wheat_ua_exw'}
                          cropGroupUk={primaryFarmSeries?.crop_group_uk}
                          size={19}
                        />
                      </span>
                      <div>
                        <h3 className="font-editorial text-[15px] font-bold text-[var(--ink-primary)]">
                          Калькулятор господарства
                        </h3>
                        <p className="text-xs text-[var(--ink-secondary)]">
                          Точка «в нуль», логістика і власний курс $
                        </p>
                      </div>
                    </div>
                    {primaryFarmSeries && (
                      <button
                        type="button"
                        data-testid="farm-apply-crop-defaults"
                        onClick={() => {
                          const d = getCropAgroDefaults(primaryFarmSeries.crop_group, primaryFarmSeries.id);
                          onFarmParamsChange({
                            ...farmParams,
                            yieldPerHa: d.yieldPerHa,
                            costPerHaUah: d.costPerHaUah,
                            logisticsUah: d.logisticsUah,
                          });
                        }}
                        className="glass-key rounded-xl px-2.5 py-1 text-xs font-bold text-[var(--gold-ink)]"
                      >
                        Типові для «{primaryFarmSeries.crop_group_uk}»
                      </button>
                    )}
                  </div>

                  <div>
                    <label htmlFor="farm-series-select" className="block text-xs font-bold text-[var(--ink-secondary)]">
                      Культура розрахунку (для прибутку на графіку)
                    </label>
                    <select
                      id="farm-series-select"
                      data-testid="farm-series-select"
                      value={primaryFarmSeries?.id ?? visibleSeries[0]?.id ?? ''}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        onFocusFarmSeries(nextId);
                      }}
                      className="mt-1 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)] px-3 py-2 text-xs font-bold text-[var(--ink-primary)]"
                    >
                      {visibleSeries.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name_uk}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Area + steppers + quick chips */}
                  <div>
                    <div className="flex items-center justify-between text-xs font-bold text-[var(--ink-secondary)]">
                      <span>Площа посіву (га)</span>
                      <span className="font-mono-num text-[var(--ink-primary)]">
                        Вал: {Math.round(farmParams.areaHa * farmParams.yieldPerHa).toLocaleString('uk-UA')} т
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label="Зменшити площу на 50 га"
                        onClick={() =>
                          onFarmParamsChange({
                            ...farmParams,
                            areaHa: Math.max(10, farmParams.areaHa - 50),
                          })
                        }
                        className="glass-key h-9 w-9 rounded-xl font-bold"
                      >
                        −
                      </button>
                      <DraftNumberInput
                        data-testid="farm-area-input"
                        min={1}
                        max={100000}
                        value={farmParams.areaHa}
                        onCommit={(val) =>
                          onFarmParamsChange({ ...farmParams, areaHa: val })
                        }
                        className="h-9 flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)] px-3 text-center font-mono-num text-sm font-bold text-[var(--ink-primary)]"
                      />
                      <button
                        type="button"
                        aria-label="Збільшити площу на 50 га"
                        onClick={() =>
                          onFarmParamsChange({
                            ...farmParams,
                            areaHa: Math.min(100000, farmParams.areaHa + 50),
                          })
                        }
                        className="glass-key h-9 w-9 rounded-xl font-bold"
                      >
                        +
                      </button>
                    </div>
                    <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                      {[400, 1000, 1600, 2500].map((ha) => (
                        <button
                          key={ha}
                          type="button"
                          data-testid={`farm-area-preset-${ha}`}
                          onClick={() => onFarmParamsChange({ ...farmParams, areaHa: ha })}
                          className={`glass-key rounded-xl py-1 font-mono-num text-xs font-bold ${
                            farmParams.areaHa === ha ? 'glass-key-active' : ''
                          }`}
                        >
                          {ha.toLocaleString('uk-UA')} га
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <div>
                      <label className="block text-xs font-bold text-[var(--ink-secondary)]">
                        Урожайність (т/га)
                      </label>
                      <DraftNumberInput
                        step="0.1"
                        min={0.2}
                        max={100}
                        data-testid="farm-yield-input"
                        value={farmParams.yieldPerHa}
                        onCommit={(val) =>
                          onFarmParamsChange({ ...farmParams, yieldPerHa: val })
                        }
                        className="mt-1 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)] px-3 py-2 font-mono-num text-xs font-bold text-[var(--ink-primary)]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[var(--ink-secondary)]">
                        Витрати на 1 га (₴)
                      </label>
                      <DraftNumberInput
                        step="500"
                        min={0}
                        max={1000000}
                        data-testid="farm-cost-input"
                        value={farmParams.costPerHaUah}
                        onCommit={(val) =>
                          onFarmParamsChange({ ...farmParams, costPerHaUah: val })
                        }
                        className="mt-1 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)] px-3 py-2 font-mono-num text-xs font-bold text-[var(--ink-primary)]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[var(--ink-secondary)]">
                        Логістика до порту (₴/т)
                      </label>
                      <DraftNumberInput
                        step="50"
                        min={0}
                        max={50000}
                        data-testid="farm-logistics-input"
                        value={farmParams.logisticsUah}
                        onCommit={(val) =>
                          onFarmParamsChange({ ...farmParams, logisticsUah: val })
                        }
                        className="mt-1 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)] px-3 py-2 font-mono-num text-xs font-bold text-[var(--ink-primary)]"
                      />
                    </div>
                  </div>

                  {/* Target Sale Price (₴/t) */}
                  <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-center gap-1.5 font-bold text-[var(--ink-primary)]">
                        <Target className="h-3.5 w-3.5 text-[var(--accent-positive)]" />
                        <span>Цільова ціна продажу (₴/т)</span>
                      </label>
                      <div className="flex items-center gap-1.5">
                        <DraftNumberInput
                          step="100"
                          min={0}
                          max={200000}
                          allowEmpty
                          placeholder="не задано"
                          data-testid="target-price-input"
                          value={farmParams.targetPriceUah}
                          onCommit={(val) =>
                            onFarmParamsChange({ ...farmParams, targetPriceUah: val > 0 ? val : null })
                          }
                          onEmpty={() =>
                            onFarmParamsChange({ ...farmParams, targetPriceUah: null })
                          }
                          className="w-24 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)] px-2 py-1 text-right font-mono-num text-xs font-bold text-[var(--ink-primary)]"
                        />
                        <button
                          type="button"
                          data-testid="target-preset-plus20"
                          onClick={() => {
                            const beUah =
                              farmParams.costPerHaUah / Math.max(0.2, farmParams.yieldPerHa) +
                              farmParams.storageMonths * farmParams.storageCostPerTonneMonth;
                            onFarmParamsChange({
                              ...farmParams,
                              targetPriceUah: Math.round(beUah * 1.2),
                            });
                          }}
                          className="glass-key rounded-lg px-2 py-1 font-bold text-[var(--accent-positive)]"
                        >
                          В нуль +20%
                        </button>
                      </div>
                    </div>
                    {farmParams.targetPriceUah !== null &&
                      farmParams.targetPriceUah > 0 &&
                      farmEconomics?.latestPrice !== null &&
                      farmEconomics?.latestPrice !== undefined && (() => {
                        const refDate = farmEconomics.latestDate ?? endDate;
                        const fx = lookupFxNearest(dataset.fx_daily, refDate);
                        const effUsd = activeCustomUsdRate && activeCustomUsdRate > 0 ? activeCustomUsdRate : fx?.usd_uah ?? 45;
                        const eurRate = fx?.eur_uah ?? 49;
                        let targetConv = farmParams.targetPriceUah;
                        if (useRealCpi && currencyMode === 'uah') {
                          const cIdx = lookupCpiIndex(refDate, cpiMap, latestCpiIndex);
                          if (cIdx > 0) targetConv *= 100 / cIdx;
                        }
                        if (currencyMode === 'usd') targetConv /= effUsd;
                        else if (currencyMode === 'eur') targetConv /= eurRate;
                        else if (currencyMode === 'uah_fixed') targetConv = (targetConv / effUsd) * baseUsdRate;
                        if (unitMode === 'kg') {
                          targetConv *= primaryFarmSeries?.kg_factor ?? 0.001;
                        }
                        const gap = targetConv - farmEconomics.latestPrice;
                        const reached = gap <= 0;
                        return (
                          <div
                            data-testid="target-status-badge"
                            className={`mt-2 flex items-center justify-between rounded-lg px-2.5 py-1 font-semibold ${
                              reached
                                ? 'bg-[var(--pos-tint)] text-[var(--accent-positive)]'
                                : 'bg-[var(--gold-tint)] text-[var(--gold-ink)]'
                            }`}
                          >
                            <span>
                              {reached
                                ? 'Ціль досягнута на поточну дату!'
                                : `До цілі залишилось: +${unitMode === 'kg' ? gap.toFixed(2) : Math.round(gap).toLocaleString('uk-UA')} ${activeSym}`}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                onFarmParamsChange({ ...farmParams, targetPriceUah: null })
                              }
                              className="text-[var(--ink-secondary)] underline hover:text-[var(--ink-primary)]"
                            >
                              Скинути
                            </button>
                          </div>
                        );
                      })()}
                  </div>

                  {/* Digital Grain Bin: Storage + Sold % + F2 Discount */}
                  <div className="space-y-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-[var(--ink-primary)]">
                      <span>Зберігання, Ф2 та залишок («Цифровий комір»)</span>
                      <span className="font-mono-num text-[var(--gold-ink)]">
                        На складі: {(farmEconomics?.remainingTonnes ?? 0).toLocaleString('uk-UA')} т (
                        {100 - farmParams.soldPct}%)
                      </span>
                    </div>
                    <div>
                      <div className="flex items-center justify-between text-[11px] text-[var(--ink-secondary)]">
                        <span>
                          Вже продано: <strong className="font-mono-num text-[var(--ink-primary)]">{farmParams.soldPct}%</strong> ({(farmEconomics?.soldTonnes ?? 0).toLocaleString('uk-UA')} т)
                        </span>
                        <span className="font-mono-num font-bold text-[var(--ink-primary)]">
                          Всього: {(farmEconomics?.tonnageTotal ?? 0).toLocaleString('uk-UA')} т
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        data-testid="farm-sold-slider"
                        value={farmParams.soldPct}
                        onChange={(e) =>
                          onFarmParamsChange({ ...farmParams, soldPct: Number(e.target.value) })
                        }
                        className="mt-1 w-full accent-[var(--accent-gold)]"
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <div>
                        <div className="flex items-center justify-between gap-1">
                          <label className="text-[11px] font-bold text-[var(--ink-secondary)]">
                            Зберігання (міс.)
                          </label>
                          <div className="flex items-center gap-1">
                            {[0, 3, 6].map((m) => (
                              <button
                                key={m}
                                type="button"
                                data-testid={`storage-preset-${m}`}
                                onClick={() =>
                                  onFarmParamsChange({ ...farmParams, storageMonths: m })
                                }
                                className={`btn-compact rounded px-1.5 py-0.5 font-mono-num text-[10px] font-bold ${
                                  farmParams.storageMonths === m
                                    ? 'glass-key-active'
                                    : 'border border-[var(--border-hairline)] text-[var(--ink-secondary)]'
                                }`}
                              >
                                {m}м
                              </button>
                            ))}
                          </div>
                        </div>
                        <DraftNumberInput
                          min={0}
                          max={24}
                          step={1}
                          data-testid="storage-months-input"
                          value={farmParams.storageMonths}
                          onCommit={(val) =>
                            onFarmParamsChange({ ...farmParams, storageMonths: val })
                          }
                          className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)] px-2 py-1 text-right font-mono-num text-xs font-bold text-[var(--ink-primary)]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[var(--ink-secondary)]">
                          Тариф (₴/т·міс)
                        </label>
                        <DraftNumberInput
                          min={0}
                          max={2000}
                          step={10}
                          data-testid="storage-cost-input"
                          value={farmParams.storageCostPerTonneMonth}
                          onCommit={(val) =>
                            onFarmParamsChange({ ...farmParams, storageCostPerTonneMonth: val })
                          }
                          className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)] px-2 py-1 text-right font-mono-num text-xs font-bold text-[var(--ink-primary)]"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between gap-1">
                          <label className="text-[11px] font-bold text-[var(--ink-secondary)]">
                            Дисконт Ф2 (%)
                          </label>
                          <button
                            type="button"
                            data-testid="calc-toggle-f2-btn"
                            onClick={() =>
                              onPaymentFormChange(paymentForm === 'f2' ? 'f1' : 'f2')
                            }
                            className={`btn-compact rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              paymentForm === 'f2'
                                ? 'glass-key-active'
                                : 'border border-[var(--border-hairline)] text-[var(--gold-ink)]'
                            }`}
                          >
                            {paymentForm === 'f2' ? 'Ф2 ввімк.' : 'Увімк. Ф2'}
                          </button>
                        </div>
                        <DraftNumberInput
                          min={0}
                          max={45}
                          step={1}
                          data-testid="f2-discount-input"
                          value={farmParams.f2DiscountPct}
                          onCommit={(val) =>
                            onFarmParamsChange({ ...farmParams, f2DiscountPct: val })
                          }
                          className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)] px-2 py-1 text-right font-mono-num text-xs font-bold text-[var(--ink-primary)]"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ink-secondary)]">
                      <span>
                        {farmParams.storageMonths > 0 ? (
                          <strong className="text-[var(--gold-ink)]">
                            +{(farmParams.storageMonths * farmParams.storageCostPerTonneMonth).toLocaleString('uk-UA')} ₴/т додано до точки «в нуль»
                          </strong>
                        ) : (
                          'Оберіть 3м або 6м, щоб додати витрати зберігання в маржу й точку «в нуль».'
                        )}
                      </span>
                      {paymentForm === 'f1' && (
                        <span>Зараз активна форма Ф1 — натисніть «Увімк. Ф2», щоб застосувати дисконт −{farmParams.f2DiscountPct}%.</span>
                      )}
                    </div>
                  </div>

                  {/* CPI cost scaling + Custom USD slider */}
                  <div className="space-y-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] p-3 text-xs">
                    <label className="flex cursor-pointer items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--ink-primary)]">
                        Коригувати історичну собівартість за ІСЦ
                      </span>
                      <input
                        type="checkbox"
                        checked={farmParams.scaleCostByCpi}
                        onChange={(e) =>
                          onFarmParamsChange({ ...farmParams, scaleCostByCpi: e.target.checked })
                        }
                        className="h-4 w-4 accent-[var(--accent-gold)]"
                      />
                    </label>

                    <div className="border-t border-[var(--border-hairline)] pt-2">
                      <div className="flex items-center justify-between gap-2">
                        <label className="flex cursor-pointer items-center gap-2 font-bold text-[var(--ink-primary)]">
                          <input
                            type="checkbox"
                            data-testid="custom-usd-toggle"
                            checked={farmParams.useCustomUsd}
                            onChange={(e) =>
                              onFarmParamsChange({ ...farmParams, useCustomUsd: e.target.checked })
                            }
                            className="h-4 w-4 accent-[var(--accent-gold)]"
                          />
                          <span>Симулятор «Свій курс $» (для режиму ₴ НБУ)</span>
                        </label>
                        <DraftNumberInput
                          step="0.25"
                          min={20}
                          max={70}
                          data-testid="custom-usd-input"
                          value={farmParams.customUsdRate}
                          onCommit={(val) =>
                            onFarmParamsChange({
                              ...farmParams,
                              useCustomUsd: true,
                              customUsdRate: val,
                            })
                          }
                          className="w-20 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)] px-2 py-1 text-right font-mono-num text-xs font-bold text-[var(--ink-primary)]"
                        />
                      </div>
                      <input
                        type="range"
                        min={24}
                        max={60}
                        step={0.25}
                        data-testid="custom-usd-slider"
                        value={farmParams.customUsdRate}
                        onChange={(e) =>
                          onFarmParamsChange({
                            ...farmParams,
                            useCustomUsd: true,
                            customUsdRate: Number(e.target.value),
                          })
                        }
                        className="mt-2 w-full accent-[var(--accent-gold)]"
                      />
                    </div>
                  </div>
                </div>

                {/* Farm Economics Summary Cards */}
                <div className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)]/75 p-3.5 sm:p-4 lg:col-span-6">
                  {!farmEconomics || farmEconomics.latestPrice === null ? (
                    <div className="rounded-xl bg-[var(--gold-tint)] p-3 text-xs font-semibold text-[var(--gold-ink)]">
                      На обраний інтервал дат немає даних для вибраної культури.
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-secondary)]">
                        <span>
                          Оцінка на{' '}
                          <strong className="font-mono-num text-[var(--ink-primary)]">
                            {farmEconomics.latestDate}
                          </strong>
                        </span>
                        <button
                          type="button"
                          data-testid="farm-open-profit-chart"
                          onClick={onShowProfitChart}
                          className="glass-key glass-key-active inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-bold"
                        >
                          Графік прибутку вгорі
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] p-3">
                          <div className="text-xs font-semibold text-[var(--ink-secondary)]">
                            Виручка ({farmEconomics.tonnageTotal.toLocaleString('uk-UA')} т)
                          </div>
                          <div
                            data-testid="farm-total-revenue"
                            className="mt-1 font-mono-num text-lg font-bold text-[var(--ink-primary)]"
                          >
                            {activeSym}
                            {(farmEconomics.totalRevenue ?? 0).toLocaleString('uk-UA')}
                          </div>
                          <div className="mt-1 font-mono-num text-xs text-[var(--ink-secondary)]">
                            Витрати: {activeSym}
                            {(farmEconomics.totalCost ?? 0).toLocaleString('uk-UA')}
                          </div>
                        </div>

                        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] p-3">
                          <div className="text-xs font-semibold text-[var(--ink-secondary)]">
                            Чистий прибуток
                          </div>
                          <div
                            data-testid="farm-total-profit"
                            className={`mt-1 font-mono-num text-lg font-bold ${
                              (farmEconomics.totalProfit ?? 0) >= 0
                                ? 'text-[var(--accent-positive)]'
                                : 'text-[var(--accent-negative)]'
                            }`}
                          >
                            {(farmEconomics.totalProfit ?? 0) >= 0 ? '+' : ''}
                            {activeSym}
                            {(farmEconomics.totalProfit ?? 0).toLocaleString('uk-UA')}
                          </div>
                          <div className="mt-1 font-mono-num text-xs text-[var(--ink-secondary)]">
                            {activeSym}
                            {(farmEconomics.profitPerHa ?? 0).toLocaleString('uk-UA')} / га · ROI{' '}
                            {farmEconomics.roiPct !== null ? `${farmEconomics.roiPct.toFixed(1)}%` : '—'}
                          </div>
                        </div>

                        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] p-3">
                          <div className="text-xs font-semibold text-[var(--ink-secondary)]">
                            Точка «в нуль»
                          </div>
                          <div
                            data-testid="farm-breakeven"
                            className="mt-1 font-mono-num text-lg font-bold text-[var(--neg-ink)]"
                          >
                            {activeSym}
                            {unitMode === 'kg'
                              ? farmEconomics.breakevenLatest?.toFixed(2)
                              : Math.round(farmEconomics.breakevenLatest ?? 0).toLocaleString('uk-UA')}
                            /{unitMode === 'kg' ? (primaryFarmSeries?.unit_label_small ?? 'кг') : 'т'}
                          </div>
                          <div className="mt-1 font-mono-num text-xs text-[var(--ink-secondary)]">
                            Маржа:{' '}
                            <strong
                              className={
                                (farmEconomics.marginPerTonne ?? 0) >= 0
                                  ? 'text-[var(--accent-positive)]'
                                  : 'text-[var(--accent-negative)]'
                              }
                            >
                              {(farmEconomics.marginPerTonne ?? 0) >= 0 ? '+' : ''}
                              {unitMode === 'kg'
                                ? farmEconomics.marginPerTonne?.toFixed(2)
                                : Math.round(farmEconomics.marginPerTonne ?? 0).toLocaleString('uk-UA')}{' '}
                              {activeSym}
                            </strong>
                          </div>
                        </div>
                      </div>

                      {/* Digital Grain Bin Live Unsold Summary */}
                      <div
                        data-testid="farm-bin-summary-card"
                        className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-[var(--ink-primary)]">
                            Цифровий комір (непроданий залишок)
                          </span>
                          <span className="rounded-md bg-[var(--gold-tint)] px-2 py-0.5 font-mono-num font-bold text-[var(--gold-ink)]">
                            {farmEconomics.remainingTonnes.toLocaleString('uk-UA')} т із {farmEconomics.tonnageTotal.toLocaleString('uk-UA')} т ({100 - farmEconomics.soldPct}%)
                          </span>
                        </div>
                        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                          <div>
                            <div className="text-[11px] text-[var(--ink-secondary)]">Вартість залишку</div>
                            <div className="font-mono-num font-bold text-[var(--ink-primary)]">
                              {activeSym}
                              {(farmEconomics.remainingRevenue ?? 0).toLocaleString('uk-UA')}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] text-[var(--ink-secondary)]">Чистий прибуток залишку</div>
                            <div
                              className={`font-mono-num font-bold ${
                                (farmEconomics.remainingProfit ?? 0) >= 0
                                  ? 'text-[var(--accent-positive)]'
                                  : 'text-[var(--accent-negative)]'
                              }`}
                            >
                              {(farmEconomics.remainingProfit ?? 0) >= 0 ? '+' : ''}
                              {activeSym}
                              {(farmEconomics.remainingProfit ?? 0).toLocaleString('uk-UA')}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] text-[var(--ink-secondary)]">Зберігання залишку</div>
                            <div className="font-mono-num font-bold text-[var(--neg-ink)]">
                              {(farmEconomics.remainingStorageCost ?? 0) > 0
                                ? `−${activeSym}${(farmEconomics.remainingStorageCost ?? 0).toLocaleString('uk-UA')}`
                                : '0 (0 міс.)'}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Margin Waterfall (1 tonne) */}
                      {farmEconomics.waterfall && (
                        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] p-3">
                          <div className="mb-1 flex items-center justify-between text-xs">
                            <span className="font-bold text-[var(--ink-primary)]">
                              Каскад маржі на 1 тонну
                            </span>
                            <span className="font-mono-num text-[var(--ink-secondary)]">
                              {(farmEconomics.totalStorageCost ?? 0) > 0
                                ? `Зберігання всього: ${activeSym}${(farmEconomics.totalStorageCost ?? 0).toLocaleString('uk-UA')}`
                                : `${activeSym}/т`}
                            </span>
                          </div>
                          <div
                            ref={farmWaterfallRef}
                            data-testid="farm-waterfall-chart"
                            className="h-[185px] w-full"
                          />
                        </div>
                      )}

                      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--gold-tint)] px-3 py-2.5 text-xs text-[var(--gold-ink)]">
                        <strong>Як читати «в нуль»:</strong> вирощування{' '}
                        <span className="font-mono-num font-bold">
                          {Math.round(farmParams.costPerHaUah / farmParams.yieldPerHa).toLocaleString('uk-UA')} ₴/т
                        </span>
                        {farmParams.storageMonths > 0 && farmParams.storageCostPerTonneMonth > 0 ? (
                          <>
                            {' '}
                            + зберігання{' '}
                            <span className="font-mono-num font-bold">
                              {(farmParams.storageMonths * farmParams.storageCostPerTonneMonth).toLocaleString('uk-UA')} ₴/т
                            </span>{' '}
                            ({farmParams.storageMonths} міс. × {farmParams.storageCostPerTonneMonth} ₴) ={' '}
                            <span className="font-mono-num font-bold">
                              {Math.round(
                                farmParams.costPerHaUah / farmParams.yieldPerHa +
                                  farmParams.storageMonths * farmParams.storageCostPerTonneMonth,
                              ).toLocaleString('uk-UA')}{' '}
                              ₴/т
                            </span>
                          </>
                        ) : (
                          ' (без урахування зберігання, бо 0 міс.)'
                        )}
                        . Червона пунктирна лінія на головному графіку показує цей поріг одразу над кривими.
                      </div>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div key="hold" className="atlas-panel-enter grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="space-y-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)]/75 p-3.5 sm:p-4 lg:col-span-5">
                  <div className="flex items-center gap-2">
                    <span className="glass-icon-well h-8 w-8 rounded-xl">
                      <CropIcon seriesId={calcSeries?.id ?? 'wheat_ua_exw'} cropGroupUk={calcSeries?.crop_group_uk} size={19} />
                    </span>
                    <h3 className="font-editorial text-[15px] font-bold text-[var(--ink-primary)]">
                      Калькулятор продажу партії
                    </h3>
                  </div>
                  <div>
                    <label htmlFor="calc-series-select" className="block text-xs font-bold text-[var(--ink-secondary)]">Культура</label>
                    <select
                      id="calc-series-select"
                      data-testid="calc-series-select"
                      value={calcSeries?.id ?? ''}
                      onChange={(e) => handleCalcSeriesChange(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)] px-3 py-2 text-xs font-bold text-[var(--ink-primary)]"
                    >
                      {visibleSeries.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name_uk}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-bold text-[var(--ink-secondary)]">Обсяг (т)</label>
                      <DraftNumberInput
                        data-testid="calc-tonnage"
                        min={1}
                        max={100000}
                        value={calcTonnage}
                        onCommit={setCalcTonnage}
                        className="mt-1 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)] px-3 py-2 font-mono-num text-xs font-bold text-[var(--ink-primary)]"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between">
                        <label className="block text-xs font-bold text-[var(--ink-secondary)]">
                          Зберігання (₴/т·міс)
                        </label>
                        <button
                          type="button"
                          data-testid="hold-storage-chip-120"
                          onClick={() => setHoldStorageRate((v) => (v === 120 ? 0 : 120))}
                          className={`rounded px-1.5 py-0.5 font-mono-num text-[10px] font-bold ${
                            holdStorageRate === 120
                              ? 'glass-key-active'
                              : 'border border-[var(--border-hairline)] text-[var(--gold-ink)]'
                          }`}
                        >
                          {holdStorageRate === 120 ? 'Скинути 0 ₴' : '+120 ₴/міс'}
                        </button>
                      </div>
                      <DraftNumberInput
                        data-testid="hold-storage-input"
                        min={0}
                        max={2000}
                        step={10}
                        value={holdStorageRate}
                        onCommit={setHoldStorageRate}
                        className="mt-1 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)] px-3 py-2 font-mono-num text-xs font-bold text-[var(--ink-primary)]"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-bold text-[var(--ink-secondary)]">Дата збору</label>
                      <input
                        type="date"
                        data-testid="calc-buy-date"
                        min="2019-01-01"
                        max={maxDate}
                        value={calcBuyDate}
                        onChange={(e) => setCalcBuyDate(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)] px-2.5 py-2 font-mono-num text-xs font-bold text-[var(--ink-primary)]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[var(--ink-secondary)]">Дата продажу</label>
                      <input
                        type="date"
                        data-testid="calc-sell-date"
                        min="2019-01-01"
                        max={maxDate}
                        value={calcSellDate}
                        onChange={(e) => setCalcSellDate(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)] px-2.5 py-2 font-mono-num text-xs font-bold text-[var(--ink-primary)]"
                      />
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)]/75 p-3.5 sm:p-4 lg:col-span-7">
                  {!calcOutcome.ok ? (
                    <div
                      data-testid="calc-error"
                      className="rounded-xl bg-[var(--gold-tint)] p-3 text-xs font-semibold text-[var(--gold-ink)]"
                    >
                      {calcOutcome.reason}
                    </div>
                  ) : (
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-secondary)]">
                        <span>
                          Фактичні дати:{' '}
                          <strong className="font-mono-num text-[var(--ink-primary)]">
                            {calcOutcome.data.buyDateActual}
                          </strong>{' '}
                          →{' '}
                          <strong className="font-mono-num text-[var(--ink-primary)]">
                            {calcOutcome.data.sellDateActual}
                          </strong>
                        </span>
                        <span className="font-mono-num font-bold text-[var(--ink-primary)]">
                          Партія: {calcOutcome.data.tonnage} т
                        </span>
                      </div>

                      <div className="mt-3 grid grid-cols-2 divide-x divide-y divide-[var(--border-hairline)] overflow-hidden rounded-xl border border-[var(--border-hairline)] sm:grid-cols-4 sm:divide-y-0">
                        {(
                          [
                            ['USD (на дату)', '$', calcOutcome.data.buyRevenue.usd, calcOutcome.data.sellRevenue.usd, calcOutcome.data.diffPct.usd],
                            ['EUR (на дату)', '€', calcOutcome.data.buyRevenue.eur, calcOutcome.data.sellRevenue.eur, calcOutcome.data.diffPct.eur],
                            ['UAH (курс НБУ)', '₴', calcOutcome.data.buyRevenue.uah, calcOutcome.data.sellRevenue.uah, calcOutcome.data.diffPct.uah],
                            [`UAH (база ${baseYear})`, '₴', calcOutcome.data.buyRevenue.uahFixed, calcOutcome.data.sellRevenue.uahFixed, calcOutcome.data.diffPct.uahFixed],
                          ] as const
                        ).map(([label, sym, b, s, pct]) => (
                          <div key={label} className="bg-[var(--bg-recess)] p-3">
                            <div className="text-xs font-semibold text-[var(--ink-secondary)]">{label}</div>
                            <div className="mt-1 font-mono-num text-xs text-[var(--ink-secondary)]">
                              {sym}{Math.round(b).toLocaleString('uk-UA')}
                            </div>
                            <div className="font-mono-num text-sm font-bold text-[var(--ink-primary)]">
                              → {sym}{Math.round(s).toLocaleString('uk-UA')}
                            </div>
                            <div
                              className={`mt-1 font-mono-num text-xs font-bold ${
                                pct >= 0 ? 'text-[var(--accent-positive)]' : 'text-[var(--accent-negative)]'
                              }`}
                            >
                              {pct >= 0 ? `+${pct.toFixed(1)}%` : `${pct.toFixed(1)}%`}
                            </div>
                          </div>
                        ))}
                      </div>

                      <div
                        data-testid="calc-fx-gain"
                        className="mt-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--gold-tint)] px-3 py-2.5 text-xs text-[var(--gold-ink)]"
                      >
                        <strong>Курсова складова у гривневій виручці:</strong>{' '}
                        <span className="font-mono-num font-bold">
                          {calcOutcome.data.fxGainUah >= 0 ? '+' : ''}
                          {Math.round(calcOutcome.data.fxGainUah).toLocaleString('uk-UA')} ₴
                        </span>{' '}
                        {activeCustomUsdRate !== null
                          ? `— застосовано фіксований свій курс ${activeCustomUsdRate.toFixed(2)} ₴/$ на обидві дати (курсова різниця 0).`
                          : '— різниця через зміну курсу НБУ між датою збору та датою продажу.'}
                      </div>
                      {calcOutcome.data.storageCostUah > 0 ? (
                        <div
                          data-testid="calc-storage-summary"
                          className="mt-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] px-3 py-2 text-xs text-[var(--ink-primary)]"
                        >
                          <strong>Зберігання ({calcOutcome.data.holdingMonths} міс.):</strong>{' '}
                          <span className="font-mono-num font-bold text-[var(--neg-ink)]">
                            −{Math.round(calcOutcome.data.storageCostUah).toLocaleString('uk-UA')} ₴
                          </span>{' '}
                          · Чистий фінансовий результат у ₴:{' '}
                          <strong
                            className={`font-mono-num ${
                              calcOutcome.data.netDiffUahAfterStorage >= 0
                                ? 'text-[var(--accent-positive)]'
                                : 'text-[var(--accent-negative)]'
                            }`}
                          >
                            {calcOutcome.data.netDiffUahAfterStorage >= 0 ? '+' : ''}
                            {Math.round(calcOutcome.data.netDiffUahAfterStorage).toLocaleString('uk-UA')} ₴
                          </strong>
                        </div>
                      ) : (
                        <div className="mt-2 text-[11px] text-[var(--ink-secondary)]">
                          Тривалість зберігання: <strong className="font-mono-num">{calcOutcome.data.holdingMonths} міс.</strong> Натисніть «+120 ₴/міс» зліва або введіть свій тариф елеватора, щоб відняти витрати на зберігання.
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 5. ДЖЕРЕЛА ДАНИХ */}
        {effectiveTab === 'audit' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--pos-tint)] p-3.5 text-xs leading-relaxed text-[var(--ink-primary)]">
              <div className="max-w-4xl">
                <strong className="text-[var(--accent-positive)]">Прозорі першоджерела без домислів:</strong> усі{' '}
                {allSeries.length} рядів завантажені напряму з офіційних баз — щоденного курсу{' '}
                <strong>НБУ</strong> (до {dataset.meta.fx_end_date}), індексу споживчих цін України
                (до {dataset.meta.cpi_end_month}), <strong>ФАО / Держстату</strong>,{' '}
                <strong>Європейської Комісії (EC Agri-Food)</strong> та біржових ф’ючерсів{' '}
                <strong>CBOT/ICE</strong>. Ви можете приховати зайві ряди або додати власний CSV-прайс.
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {hiddenSeriesIds.length > 0 && (
                  <button
                    type="button"
                    data-testid="restore-hidden-sources"
                    onClick={onRestoreHiddenSeries}
                    className="glass-key inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 font-bold text-[var(--gold-ink)]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Показати приховані ({hiddenSeriesIds.length})
                  </button>
                )}
                <button
                  type="button"
                  data-testid="audit-add-csv-btn"
                  onClick={onOpenCsvImport}
                  className="glass-key glass-key-active inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-bold"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Додати власне джерело (CSV)
                </button>
              </div>
            </div>

            <div className="space-y-2 md:hidden">
              {allSeries.map((s) => {
                const isHidden = hiddenSeriesIds.includes(s.id);
                return (
                  <div
                    key={s.id}
                    className={`rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)]/75 p-3 text-xs ${isHidden ? 'opacity-50' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-bold text-[var(--ink-primary)]">{s.name_uk}</div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onToggleHideSeries(s.id)}
                          className="glass-key rounded-lg px-2 py-1 text-[11px] font-bold"
                        >
                          {isHidden ? 'Показати' : 'Приховати'}
                        </button>
                        {s.market_layer === 'custom' && (
                          <button
                            type="button"
                            aria-label="Видалити CSV-ряд"
                            onClick={() => onDeleteCustomSeries(s.id)}
                            className="glass-key rounded-lg p-1 text-[var(--neg-ink)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="mt-1 text-[var(--ink-secondary)]">{s.basis}</div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono-num text-[var(--ink-primary)]">
                      <span>
                        {s.coverage_start} — {s.coverage_end}
                      </span>
                      <span className="text-[var(--ink-secondary)]">
                        {s.point_count} точок ({s.native_unit})
                      </span>
                    </div>
                    {s.source_url.startsWith('http') && (
                      <a
                        href={s.source_url}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-2 inline-flex items-center gap-1 font-bold text-[var(--gold-ink)] hover:underline"
                      >
                        {s.source_name}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-hairline)] text-[var(--ink-secondary)]">
                    <th className="pb-2 pr-3 font-bold">Культура</th>
                    <th className="pb-2 pr-3 font-bold">Умови (базис)</th>
                    <th className="pb-2 pr-3 font-bold">Валюта джерела</th>
                    <th className="pb-2 pr-3 font-bold">Період даних</th>
                    <th className="pb-2 pr-3 text-right font-bold">Точок</th>
                    <th className="pb-2 pr-3 text-right font-bold">Пауз</th>
                    <th className="pb-2 pr-3 font-bold">Джерело</th>
                    <th className="pb-2 text-right font-bold">Керування</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {allSeries.map((s) => {
                    const isHidden = hiddenSeriesIds.includes(s.id);
                    return (
                      <tr
                        key={s.id}
                        data-testid={`source-row-${s.id}`}
                        className={`hover:bg-[var(--bg-recess)] ${isHidden ? 'opacity-45' : ''}`}
                      >
                        <td className="py-2 pr-3 font-bold text-[var(--ink-primary)]">{s.name_uk}</td>
                        <td className="py-2 pr-3 text-[var(--ink-secondary)]">{s.basis}</td>
                        <td className="py-2 pr-3 font-mono-num text-[var(--ink-secondary)]">{s.native_unit}</td>
                        <td className="py-2 pr-3 font-mono-num text-[var(--ink-primary)]">
                          {s.coverage_start} — {s.coverage_end}
                        </td>
                        <td className="py-2 pr-3 text-right font-mono-num text-[var(--ink-primary)]">{s.point_count}</td>
                        <td className="py-2 pr-3 text-right font-mono-num text-[var(--ink-secondary)]">{s.gap_count}</td>
                        <td className="py-2 pr-3">
                          {s.source_url.startsWith('http') ? (
                            <a
                              href={s.source_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 font-bold text-[var(--gold-ink)] hover:underline"
                            >
                              {s.source_name}
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : (
                            <span className="text-[var(--ink-secondary)]">{s.source_name}</span>
                          )}
                        </td>
                        <td className="py-2 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              data-testid={`toggle-source-${s.id}`}
                              onClick={() => onToggleHideSeries(s.id)}
                              className="glass-key inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold"
                            >
                              {isHidden ? (
                                <>
                                  <Eye className="h-3 w-3 text-[var(--accent-positive)]" />
                                  Показати
                                </>
                              ) : (
                                <>
                                  <EyeOff className="h-3 w-3 text-[var(--ink-secondary)]" />
                                  Приховати
                                </>
                              )}
                            </button>
                            {s.market_layer === 'custom' && (
                              <button
                                type="button"
                                aria-label="Видалити CSV-ряд"
                                onClick={() => onDeleteCustomSeries(s.id)}
                                className="glass-key rounded-lg p-1 text-[var(--neg-ink)]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
