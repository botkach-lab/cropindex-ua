import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { Calculator, Flag, Maximize2, Minimize2, Pin, RotateCcw, X, ZoomOut } from 'lucide-react';
import type {
  AgroEvent,
  ChartScaleMode,
  CropSeries,
  CurrencyMode,
  EventCategory,
  FarmCalcParams,
  FxDailyTuple,
  MainChartViewMode,
  PaymentFormMode,
  SaleBasisMode,
  UnitMode,
  VatRate,
} from '../types/agro';
import {
  computeSeriesValues,
  formatPrice,
  getCurrencySymbol,
  lookupCpiIndex,
  lookupFxNearest,
  subtractOneYearIso,
  type FarmEconomicsSummary,
  type PortElevatorSpreadResult,
} from '../utils/pricing';
import { ActiveCropTicker } from './ActiveCropTicker';
import { CropIcon } from './CropIcon';
import { useDialogA11y } from '../hooks/useDialogA11y';

export interface MainPriceChartHandle {
  exportPng: () => void;
}

interface MainPriceChartProps {
  selectedSeries: CropSeries[];
  colorMap: Record<string, string>;
  focusedSeriesId: string | null;
  onToggleFocus: (id: string) => void;
  onRemoveSeries: (id: string) => void;
  onResetDefaults: () => void;
  onOpenCropsPicker: () => void;
  events: AgroEvent[];
  showEvents: boolean;
  onToggleEvents: () => void;
  eventDensity: 'major' | 'all';
  onEventDensityChange: (d: 'major' | 'all') => void;
  activeEventCategories: EventCategory[];
  onToggleEventCategory: (cat: EventCategory) => void;
  selectedEventId: string | null;
  onSelectEvent: (eventId: string | null) => void;
  startDate: string;
  endDate: string;
  maxDate: string;
  onRangeChange: (start: string, end: string) => void;
  currencyMode: CurrencyMode;
  baseYear: string;
  baseUsdRate: number;
  unitMode: UnitMode;
  scaleMode: ChartScaleMode;
  commonAnchorDate?: string;
  cpiMap: Map<string, number>;
  useRealCpi: boolean;
  latestCpiIndex: number;
  vatRate: VatRate;
  saleBasis: SaleBasisMode;
  paymentForm: PaymentFormMode;
  farmParams: FarmCalcParams;
  chartViewMode: MainChartViewMode;
  onChartViewModeChange: (m: MainChartViewMode) => void;
  onToggleBreakevenLine: () => void;
  primaryFarmSeries?: CropSeries;
  farmEconomics: FarmEconomicsSummary | null;
  portSpreadResult: PortElevatorSpreadResult | null;
  fxDaily: FxDailyTuple[];
  hoveredDate: string | null;
  pinnedDate: string | null;
  onHoverDate: (dateIso: string | null) => void;
  onPinDate: (dateIso: string | null) => void;
  onCalculateFromDate: (dateIso: string) => void;
  theme: 'light' | 'dark';
}

const EVENT_CAT_INFO: { key: EventCategory; label: string; color: string; darkColor: string }[] = [
  { key: 'war_logistics', label: 'Війна та логістика', color: '#B5492B', darkColor: '#DE7A5B' },
  { key: 'trade_policy', label: 'Торгівля та квоти', color: '#5B4B9E', darkColor: '#B9A5F5' },
  { key: 'fx_macro', label: 'Валюта та НБУ', color: '#0F5F8C', darkColor: '#68B9E8' },
  { key: 'weather_harvest', label: 'Погода та врожай', color: '#C88A1E', darkColor: '#E2AE4B' },
];

function formatLocalIsoDate(ms: number): string {
  const dt = new Date(ms);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const MainPriceChart = forwardRef<MainPriceChartHandle, MainPriceChartProps>(
  (
    {
      selectedSeries,
      colorMap,
      focusedSeriesId,
      onToggleFocus,
      onRemoveSeries,
      onResetDefaults,
      onOpenCropsPicker,
      events,
      showEvents,
      onToggleEvents,
      eventDensity,
      onEventDensityChange,
      activeEventCategories,
      onToggleEventCategory,
      selectedEventId,
      onSelectEvent,
      startDate,
      endDate,
      maxDate,
      onRangeChange,
      currencyMode,
      baseYear: _baseYear,
      baseUsdRate,
      unitMode,
      scaleMode,
      commonAnchorDate,
      cpiMap,
      useRealCpi,
      latestCpiIndex,
      vatRate,
      saleBasis,
      paymentForm,
      farmParams,
      chartViewMode,
      onChartViewModeChange,
      onToggleBreakevenLine,
      primaryFarmSeries,
      farmEconomics,
      portSpreadResult,
      fxDaily,
      hoveredDate,
      pinnedDate,
      onHoverDate,
      onPinDate,
      onCalculateFromDate,
      theme,
    },
    ref,
  ) => {
    const sectionRef = useRef<HTMLElement | null>(null);
    const chartContainerRef = useRef<HTMLDivElement | null>(null);
    const chartInstanceRef = useRef<echarts.ECharts | null>(null);
    const zoomRangeRef = useRef<{ start: number; end: number }>({ start: 0, end: 100 });
    const lastEmittedHoverRef = useRef<string | null>(null);
    const onHoverDateRef = useRef(onHoverDate);
    const onPinDateRef = useRef(onPinDate);
    const onSelectEventRef = useRef(onSelectEvent);
    onHoverDateRef.current = onHoverDate;
    onPinDateRef.current = onPinDate;
    onSelectEventRef.current = onSelectEvent;

    const [hoveredEventId, setHoveredEventId] = useState<string | null>(null);
    const [isZoomed, setIsZoomed] = useState(false);
    const [touchPanMode, setTouchPanMode] = useState<'inspect' | 'pan'>('inspect');
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [isCompact, setIsCompact] = useState<boolean>(
      typeof window !== 'undefined' ? window.innerWidth < 640 : false,
    );
    const isTouchDevice =
      typeof window !== 'undefined' &&
      (window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0);

    const activeDate = hoveredDate ?? pinnedDate;
    const activeCustomUsdRate =
      currencyMode === 'uah' && farmParams.useCustomUsd ? farmParams.customUsdRate : null;

    useEffect(() => {
      zoomRangeRef.current = { start: 0, end: 100 };
      setIsZoomed(false);
      setTouchPanMode('inspect');
    }, [startDate, endDate]);

    useDialogA11y(isFullscreen, () => setIsFullscreen(false), sectionRef);

    const handleResetZoom = () => {
      zoomRangeRef.current = { start: 0, end: 100 };
      setIsZoomed(false);
      setTouchPanMode('inspect');
      const chart = chartInstanceRef.current;
      if (chart && !chart.isDisposed()) {
        chart.dispatchAction({ type: 'dataZoom', start: 0, end: 100 });
      }
    };
    const mobilePeriods = useMemo(
      () => [
        { label: '1Р', start: subtractOneYearIso(maxDate), end: maxDate },
        { label: 'Війна', start: '2022-01-01', end: maxDate },
        { label: '19–21', start: '2019-01-01', end: '2021-12-31' },
        { label: 'Усе', start: '2019-01-01', end: maxDate },
      ],
      [maxDate],
    );

    const visibleEvents = useMemo(
      () =>
        events.filter(
          (ev) =>
            (eventDensity === 'all' || ev.is_major || ev.id === selectedEventId) &&
            activeEventCategories.includes(ev.category) &&
            ev.date >= startDate &&
            ev.date <= endDate,
        ),
      [events, eventDensity, selectedEventId, activeEventCategories, startDate, endDate],
    );

    const majorEventsCount = useMemo(
      () =>
        events.filter(
          (ev) =>
            (ev.is_major || ev.id === selectedEventId) &&
            activeEventCategories.includes(ev.category) &&
            ev.date >= startDate &&
            ev.date <= endDate,
        ).length,
      [events, selectedEventId, activeEventCategories, startDate, endDate],
    );

    const hoveredEvent = useMemo(
      () => (hoveredEventId ? visibleEvents.find((e) => e.id === hoveredEventId) ?? null : null),
      [hoveredEventId, visibleEvents],
    );

    const activeDetailEvent = useMemo(
      () =>
        hoveredEvent ??
        (selectedEventId ? visibleEvents.find((e) => e.id === selectedEventId) ?? null : null),
      [hoveredEvent, selectedEventId, visibleEvents],
    );

    const hasGapsInVisible = useMemo(
      () => selectedSeries.some((s) => s.gap_count > 0),
      [selectedSeries],
    );

    const pinnedFx = useMemo(
      () => (pinnedDate ? lookupFxNearest(fxDaily, pinnedDate) : null),
      [fxDaily, pinnedDate],
    );

    useImperativeHandle(ref, () => ({
      exportPng: () => {
        if (selectedSeries.length === 0) return;
        if (chartViewMode === 'grid') {
          const cols = Math.min(3, Math.max(1, selectedSeries.length));
          const rows = Math.ceil(selectedSeries.length / cols);
          const pad = 20;
          const cardW = 340;
          const cardH = 170;
          const canvas = document.createElement('canvas');
          canvas.width = pad * 2 + cols * cardW + (cols - 1) * 14;
          canvas.height = 56 + pad + rows * cardH + (rows - 1) * 14;
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          const isDark = theme === 'dark';
          ctx.fillStyle = isDark ? '#101814' : '#F7F3EA';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.fillStyle = isDark ? '#F3EFE6' : '#18261E';
          ctx.font = 'bold 16px Manrope, sans-serif';
          ctx.fillText(`АгроАналітика Україна — ${startDate}..${endDate}`, pad, 34);

          selectedSeries.forEach((s, i) => {
            const c = i % cols;
            const r = Math.floor(i / cols);
            const x0 = pad + c * (cardW + 14);
            const y0 = 56 + r * (cardH + 14);
            ctx.fillStyle = isDark ? '#16221C' : '#FFFDFA';
            ctx.strokeStyle = isDark ? 'rgba(226,174,75,0.28)' : 'rgba(27,59,43,0.16)';
            ctx.lineWidth = 1;
            ctx.fillRect(x0, y0, cardW, cardH);
            ctx.strokeRect(x0, y0, cardW, cardH);

            const pts = computeSeriesValues(
              s,
              startDate,
              endDate,
              currencyMode,
              baseUsdRate,
              unitMode,
              scaleMode,
              cpiMap,
              useRealCpi,
              latestCpiIndex,
              commonAnchorDate,
              vatRate,
              activeCustomUsdRate,
              saleBasis,
              farmParams.logisticsUah,
              paymentForm,
              farmParams.f2DiscountPct,
            );
            const valid = pts.filter((p): p is { date: string; value: number } => p.value !== null);
            const latest = valid[valid.length - 1]?.value ?? null;
            ctx.fillStyle = isDark ? '#F3EFE6' : '#18261E';
            ctx.font = 'bold 13px Manrope, sans-serif';
            ctx.fillText(s.short_uk, x0 + 12, y0 + 24);
            ctx.font = 'bold 13px IBM Plex Mono, monospace';
            const latestTxt = formatPrice(latest, currencyMode, unitMode, scaleMode, s.unit_label_small);
            ctx.fillText(latestTxt, x0 + cardW - ctx.measureText(latestTxt).width - 12, y0 + 24);

            if (valid.length > 1) {
              let minV = Infinity;
              let maxV = -Infinity;
              for (const p of valid) {
                if (p.value < minV) minV = p.value;
                if (p.value > maxV) maxV = p.value;
              }
              const rangeV = maxV > minV ? maxV - minV : 1;
              ctx.strokeStyle = colorMap[s.id] ?? s.color;
              ctx.lineWidth = 2;
              ctx.beginPath();
              let open = false;
              pts.forEach((p, idx) => {
                if (p.value === null) {
                  open = false;
                  return;
                }
                const px = x0 + 14 + (pts.length > 1 ? (idx / (pts.length - 1)) * (cardW - 28) : 0);
                const py = y0 + 46 + (1 - (p.value - minV) / rangeV) * (cardH - 72);
                if (!open) {
                  ctx.moveTo(px, py);
                  open = true;
                } else {
                  ctx.lineTo(px, py);
                }
              });
              ctx.stroke();
            }
          });
          const url = canvas.toDataURL('image/png');
          const a = document.createElement('a');
          a.href = url;
          a.download = `agro-atlas-grid-${currencyMode}-${startDate}_${endDate}.png`;
          a.click();
          return;
        }
        const chart = chartInstanceRef.current;
        if (!chart || chart.isDisposed()) return;
        const url = chart.getDataURL({
          type: 'png',
          pixelRatio: 2,
          backgroundColor: theme === 'dark' ? '#101814' : '#FFFDFA',
        });
        const a = document.createElement('a');
        a.href = url;
        a.download = `agro-atlas-${currencyMode}-${startDate}_${endDate}.png`;
        a.click();
      },
    }), [
      selectedSeries,
      chartViewMode,
      currencyMode,
      startDate,
      endDate,
      theme,
      baseUsdRate,
      unitMode,
      scaleMode,
      cpiMap,
      useRealCpi,
      latestCpiIndex,
      commonAnchorDate,
      vatRate,
      activeCustomUsdRate,
      saleBasis,
      farmParams.logisticsUah,
      paymentForm,
      farmParams.f2DiscountPct,
      colorMap,
    ]);

    // Initialize ECharts instance + ResizeObserver (never unmounted)
    useEffect(() => {
      const el = chartContainerRef.current;
      if (!el) return;
      const instance = echarts.init(el);
      chartInstanceRef.current = instance;

      const ro = new ResizeObserver((entries) => {
        const w = entries[0]?.contentRect.width ?? 0;
        if (w > 0) {
          setIsCompact(w < 640);
          if (!instance.isDisposed()) {
            instance.resize();
          }
        }
      });
      ro.observe(el);

      return () => {
        ro.disconnect();
        instance.dispose();
        chartInstanceRef.current = null;
      };
    }, []);

    // Update ECharts options (strictly unobstructed canvas: hover tooltip only while hovering)
    useEffect(() => {
      const chart = chartInstanceRef.current;
      if (!chart || chart.isDisposed()) return;

      if (chartViewMode === 'grid') {
        return;
      }
      if (selectedSeries.length === 0) {
        chart.clear();
        return;
      }

      chart.resize();
      requestAnimationFrame(() => {
        if (!chart.isDisposed()) chart.resize();
      });

      const isDark = theme === 'dark';
      const inkSec = isDark ? '#9EACA4' : '#5B6B62';
      const axisLineCol = isDark ? 'rgba(226, 174, 75, 0.22)' : 'rgba(27, 59, 43, 0.16)';
      const splitLineCol = isDark ? 'rgba(226, 174, 75, 0.09)' : 'rgba(27, 59, 43, 0.08)';
      const pinColor = isDark ? '#E2AE4B' : '#1B3B2B';
      const pinTextColor = isDark ? '#101814' : '#FAF7F0';

      const sym = getCurrencySymbol(currencyMode);
      const catColor = (c: EventCategory) => {
        const info = EVENT_CAT_INFO.find((x) => x.key === c);
        if (!info) return inkSec;
        return isDark ? info.darkColor : info.color;
      };

      const posBarCol = isDark ? '#44B883' : '#1F6E4A';
      const negBarCol = isDark ? '#E88263' : '#B5492B';
      const goldBarCol = isDark ? '#E2AE4B' : '#C88A1E';

      let echartsSeries: echarts.SeriesOption[] = [];
      let yAxisName = `${sym}/${unitMode === 'kg' ? 'кг' : 'т'}`;

      if (chartViewMode === 'profit' && farmEconomics) {
        yAxisName = sym;
        echartsSeries = [
          {
            id: 'farm_profit',
            name: `Прибуток (${primaryFarmSeries?.short_uk ?? 'культура'})`,
            type: 'bar',
            barMaxWidth: 16,
            data: farmEconomics.seriesPoints.map((p) => ({
              value: [p.date, p.profitTotal],
              itemStyle: {
                color: (p.profitTotal ?? 0) >= 0 ? posBarCol : negBarCol,
                borderRadius: (p.profitTotal ?? 0) >= 0 ? [3, 3, 0, 0] : [0, 0, 3, 3],
              },
            })),
            markLine: {
              symbol: ['none', 'none'],
              silent: true,
              data: [
                {
                  yAxis: 0,
                  lineStyle: { color: axisLineCol, width: 1.5, type: 'dashed' },
                  label: {
                    formatter: 'В нуль (0)',
                    color: inkSec,
                    fontSize: 10,
                  },
                },
              ],
            },
          },
        ];
      } else if (chartViewMode === 'spread' && portSpreadResult) {
        yAxisName = `${sym}/${unitMode === 'kg' ? 'кг' : 'т'}`;
        echartsSeries = [
          {
            id: 'port_exw_spread',
            name: `${portSpreadResult.portLabel} − ${portSpreadResult.elevatorLabel}`,
            type: 'bar',
            barMaxWidth: 16,
            data: portSpreadResult.points.map((p) => ({
              value: [p.date, p.spread],
              itemStyle: {
                color: (p.spread ?? 0) >= 0 ? goldBarCol : negBarCol,
                borderRadius: (p.spread ?? 0) >= 0 ? [3, 3, 0, 0] : [0, 0, 3, 3],
              },
            })),
            markLine: {
              symbol: ['none', 'none'],
              silent: true,
              data: [
                {
                  yAxis: 0,
                  lineStyle: { color: axisLineCol, width: 1.3, type: 'dashed' },
                  label: { show: false },
                },
              ],
            },
          },
        ];
      } else {
        yAxisName =
          scaleMode === 'indexed'
            ? '%'
            : `${sym}/${unitMode === 'kg' ? 'кг' : 'т'}`;

        // In portrait mobile single-crop focus mode, plot only the focused series so Y-axis fills 100% cleanly
        const focusedObj = focusedSeriesId
          ? selectedSeries.find((s) => s.id === focusedSeriesId)
          : undefined;
        const plotSeries =
          isCompact && !isFullscreen && focusedObj ? [focusedObj] : selectedSeries;

        echartsSeries = plotSeries.map((s, idx) => {
          const computed = computeSeriesValues(
            s,
            startDate,
            endDate,
            currencyMode,
            baseUsdRate,
            unitMode,
            scaleMode,
            cpiMap,
            useRealCpi,
            latestCpiIndex,
            commonAnchorDate,
            vatRate,
            activeCustomUsdRate,
            saleBasis,
            farmParams.logisticsUah,
            paymentForm,
            farmParams.f2DiscountPct,
          );

          const dataPoints = computed.map((p) => [p.date, p.value]);
          const lineColor = colorMap[s.id] ?? s.color;
          const isFocused = focusedSeriesId === s.id;
          const isDimmed = focusedSeriesId !== null && !isFocused;

          const markLineData: Array<Record<string, unknown>> = [];

          if (
            idx === 0 &&
            scaleMode === 'absolute' &&
            farmParams.showBreakevenLine &&
            farmEconomics?.breakevenLatest !== null &&
            farmEconomics?.breakevenLatest !== undefined
          ) {
            const be = farmEconomics.breakevenLatest;
            markLineData.push({
              yAxis: be,
              name: 'В нуль',
              lineStyle: {
                color: isDark ? '#E88263' : '#B5492B',
                width: 1.6,
                type: 'dashed',
              },
              label: {
                show: true,
                formatter: `В нуль: ${unitMode === 'kg' ? be.toFixed(1) : Math.round(be).toLocaleString('uk-UA')} ${sym}`,
                position: 'insideEndBottom',
                color: isDark ? '#101814' : '#FAF7F0',
                backgroundColor: isDark ? '#E88263' : '#B5492B',
                padding: [2, 6],
                borderRadius: 4,
                fontSize: 10,
                fontFamily: 'IBM Plex Mono, monospace',
              },
            });
          }

          if (
            idx === 0 &&
            scaleMode === 'absolute' &&
            farmParams.targetPriceUah !== null &&
            farmParams.targetPriceUah > 0
          ) {
            const refDate = farmEconomics?.latestDate ?? endDate;
            const latestFx =
              lookupFxNearest(fxDaily, refDate) ??
              (fxDaily.length > 0
                ? { date: refDate, usd_uah: fxDaily[fxDaily.length - 1][1], eur_uah: fxDaily[fxDaily.length - 1][2] }
                : { date: refDate, usd_uah: 45, eur_uah: 49 });
            const effUsd = activeCustomUsdRate && activeCustomUsdRate > 0 ? activeCustomUsdRate : latestFx.usd_uah;
            let targetConverted = farmParams.targetPriceUah;
            if (useRealCpi && currencyMode === 'uah') {
              const cpiIdx = lookupCpiIndex(refDate, cpiMap, latestCpiIndex);
              if (cpiIdx > 0) targetConverted *= 100 / cpiIdx;
            }
            if (currencyMode === 'usd') targetConverted = effUsd > 0 ? targetConverted / effUsd : targetConverted;
            else if (currencyMode === 'eur') targetConverted = latestFx.eur_uah > 0 ? targetConverted / latestFx.eur_uah : targetConverted;
            else if (currencyMode === 'uah_fixed') targetConverted = effUsd > 0 ? (targetConverted / effUsd) * baseUsdRate : targetConverted;
            if (unitMode === 'kg') {
              targetConverted *= primaryFarmSeries?.kg_factor ?? 0.001;
            }
            const targetCol = isDark ? '#44B883' : '#1F6E4A';
            markLineData.push({
              yAxis: Math.round(targetConverted * 100) / 100,
              name: 'Ціль продажу',
              lineStyle: { color: targetCol, width: 1.7, type: 'dashed' },
              label: {
                show: true,
                formatter: `Ціль: ${unitMode === 'kg' ? targetConverted.toFixed(1) : Math.round(targetConverted).toLocaleString('uk-UA')} ${sym}`,
                position: 'insideEndTop',
                color: isDark ? '#101814' : '#FAF7F0',
                backgroundColor: targetCol,
                padding: [2, 6],
                borderRadius: 4,
                fontSize: 10,
                fontFamily: 'IBM Plex Mono, monospace',
              },
            });
          }

          if (idx === 0 && pinnedDate) {
            markLineData.push({
              xAxis: pinnedDate,
              name: 'Закріплена дата',
              lineStyle: { color: pinColor, width: 1.85, type: 'solid' },
              label: {
                show: true,
                formatter: pinnedDate,
                position: 'insideStartTop',
                rotate: 0,
                color: pinTextColor,
                backgroundColor: pinColor,
                padding: [2, 6],
                borderRadius: 4,
                fontSize: 10,
                fontFamily: 'IBM Plex Mono, monospace',
              },
            });
          }

          // Subtle dashed lines only — NO floating overlays/cards covering the plot
          if (idx === 0 && showEvents) {
            for (const ev of visibleEvents) {
              const isSelected = ev.id === selectedEventId;
              markLineData.push({
                xAxis: ev.date,
                name: ev.title_uk,
                eventId: ev.id,
                eventDate: ev.date,
                lineStyle: {
                  color: catColor(ev.category),
                  width: isSelected ? 1.8 : 1,
                  type: isSelected ? 'solid' : [3, 4],
                  opacity: isSelected ? 0.85 : 0.35,
                },
                label: {
                  show: isSelected,
                  formatter: ev.date.slice(0, 7),
                  position: 'insideEndTop',
                  rotate: 0,
                  color: isDark ? '#101814' : '#FAF7F0',
                  backgroundColor:
                    ev.category === 'weather_harvest' && !isDark
                      ? '#8C5C08'
                      : catColor(ev.category),
                  padding: [2, 5],
                  borderRadius: 4,
                  fontSize: 10,
                  fontFamily: 'IBM Plex Mono, monospace',
                },
              });
            }
          }

          const markAreaData: Array<
            [
              { name: string; xAxis: string; itemStyle: { color: string } },
              { xAxis: string },
            ]
          > =
            idx === 0 && showEvents
              ? visibleEvents
                  .filter((ev) => ev.end_date)
                  .map((ev) => [
                    {
                      name: ev.title_uk,
                      xAxis: ev.date,
                      itemStyle: {
                        color:
                          ev.category === 'war_logistics'
                            ? isDark
                              ? 'rgba(222, 122, 91, 0.06)'
                              : 'rgba(181, 73, 43, 0.04)'
                            : isDark
                              ? 'rgba(226, 174, 75, 0.04)'
                              : 'rgba(27, 59, 43, 0.035)',
                      },
                    },
                    { xAxis: ev.end_date! <= endDate ? ev.end_date! : endDate },
                  ])
              : [];

          const areaTopOpacity = isDimmed ? 0.015 : isFocused ? 0.16 : isDark ? 0.1 : 0.07;

          return {
            id: s.id,
            name: s.short_uk,
            type: 'line',
            showSymbol: false,
            symbolSize: 6,
            connectNulls: false,
            smooth: 0.12,
            z: isFocused ? 10 : 2,
            lineStyle: {
              width: isFocused ? 3 : isCompact ? 2 : 2.3,
              type: s.market_layer === 'custom' ? 'dashed' : 'solid',
              color: lineColor,
              opacity: isDimmed ? 0.18 : 1,
              cap: 'round',
            },
            areaStyle: {
              color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: lineColor },
                { offset: 1, color: 'rgba(0,0,0,0)' },
              ]),
              opacity: areaTopOpacity,
            },
            itemStyle: { color: lineColor, opacity: isDimmed ? 0.2 : 1 },
            data: dataPoints,
            markLine:
              markLineData.length > 0
                ? {
                    symbol: ['none', 'circle'],
                    symbolSize: 4,
                    silent: false,
                    data: markLineData as never,
                  }
                : undefined,
            markArea:
              markAreaData.length > 0
                ? {
                    silent: true,
                    label: { show: false },
                    data: markAreaData,
                  }
                : undefined,
          };
        });
      }

      const formatYTick = (v: number): string => {
        if (chartViewMode === 'profit') {
          if (Math.abs(v) >= 1_000_000) return `${sym}${(v / 1_000_000).toFixed(1)}M`;
          if (Math.abs(v) >= 1000) return `${sym}${Math.round(v / 1000)}k`;
          return `${sym}${Math.round(v)}`;
        }
        if (scaleMode === 'indexed' && chartViewMode === 'prices') return `${v.toFixed(0)}%`;
        if (unitMode === 'kg') return `${sym}${v.toFixed(1)}`;
        if (isCompact && Math.abs(v) >= 1000) {
          return `${sym}${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k`;
        }
        return `${sym}${Math.round(v)}`;
      };

      const option: echarts.EChartsOption = {
        animationDuration: 220,
        animationEasing: 'cubicOut',
        grid: isCompact
          ? isFullscreen
            ? { left: 52, right: 12, top: 24, bottom: 64 }
            : isZoomed
              ? { left: 48, right: 12, top: 24, bottom: 58 }
              : { left: 48, right: 12, top: 24, bottom: 26 }
          : { left: 66, right: 20, top: 32, bottom: 68 },
        tooltip: {
          trigger: 'axis',
          confine: true,
          backgroundColor: isDark ? 'rgba(16, 24, 20, 0.94)' : 'rgba(255, 253, 249, 0.96)',
          borderColor: isDark ? 'rgba(226, 174, 75, 0.35)' : 'rgba(200, 138, 30, 0.45)',
          borderWidth: 1,
          textStyle: {
            color: isDark ? '#F3EFE6' : '#18261E',
            fontSize: 12,
            fontFamily: 'Manrope, sans-serif',
          },
          axisPointer: {
            type: 'cross',
            lineStyle: {
              color: isDark ? '#E2AE4B' : '#C88A1E',
              width: 1.2,
              type: 'dashed',
            },
          },
          formatter: (params: unknown) => {
            const items = Array.isArray(params) ? params : [];
            if (items.length === 0) return '';
            const first = items[0] as {
              axisValue?: string | number;
              value?: [string | number, unknown];
              data?: { value?: [string | number, unknown] } | [string | number, unknown];
            };
            const rawDate = Array.isArray(first.value)
              ? first.value[0]
              : first.data && !Array.isArray(first.data) && Array.isArray(first.data.value)
                ? first.data.value[0]
                : Array.isArray(first.data)
                  ? first.data[0]
                  : first.axisValue;

            const toIso = (val: string | number | undefined): string => {
              if (typeof val === 'string') return val.slice(0, 10);
              if (typeof val === 'number' && Number.isFinite(val)) {
                return formatLocalIsoDate(val);
              }
              return '';
            };

            const dVal = toIso(rawDate) || toIso(first.axisValue);
            const findNearestPoint = <T extends { date: string }>(arr: T[]): T | undefined => {
              const exact = arr.find((p) => p.date === dVal);
              if (exact) return exact;
              const targetMs = Date.parse(`${dVal}T00:00:00Z`);
              if (Number.isNaN(targetMs)) return undefined;
              let best: T | undefined;
              let bestDiff = Infinity;
              for (const p of arr) {
                const diff = Math.abs(Date.parse(`${p.date}T00:00:00Z`) - targetMs);
                if (diff <= 3 * 86400000 && diff < bestDiff) {
                  bestDiff = diff;
                  best = p;
                }
              }
              return best;
            };

            let html = `<div style="font-weight:700;margin-bottom:4px;font-family:'IBM Plex Mono',monospace;color:${isDark ? '#E2AE4B' : '#1B3B2B'}">${dVal}</div>`;
            if (chartViewMode === 'profit' && farmEconomics) {
              const pt = findNearestPoint(farmEconomics.seriesPoints);
              if (!pt || pt.profitTotal === null) return `${html}<div>Немає даних</div>`;
              return `${html}
                <div>Ціна: <strong style="font-family:'IBM Plex Mono',monospace">${pt.price?.toLocaleString('uk-UA')} ${sym}</strong></div>
                <div>В нуль: <strong style="font-family:'IBM Plex Mono',monospace">${pt.breakeven?.toLocaleString('uk-UA')} ${sym}</strong></div>
                <div>Прибуток з га: <strong style="font-family:'IBM Plex Mono',monospace">${pt.profitPerHa?.toLocaleString('uk-UA')} ${sym}/га</strong></div>
                <div>Загалом (${farmParams.areaHa} га): <strong style="font-family:'IBM Plex Mono',monospace">${pt.profitTotal.toLocaleString('uk-UA')} ${sym}</strong></div>`;
            }
            if (chartViewMode === 'spread' && portSpreadResult) {
              const pt = findNearestPoint(portSpreadResult.points);
              if (!pt || pt.spread === null) return `${html}<div>Немає даних</div>`;
              return `${html}
                <div>${portSpreadResult.portLabel}: <strong style="font-family:'IBM Plex Mono',monospace">${pt.portVal?.toLocaleString('uk-UA')} ${sym}</strong></div>
                <div>${portSpreadResult.elevatorLabel}: <strong style="font-family:'IBM Plex Mono',monospace">${pt.exwVal?.toLocaleString('uk-UA')} ${sym}</strong></div>
                <div>Різниця (Порт − Елеватор): <strong style="font-family:'IBM Plex Mono',monospace">${pt.spread >= 0 ? '+' : ''}${pt.spread.toLocaleString('uk-UA')} ${sym}</strong></div>`;
            }
            for (const rawItem of items) {
              const it = rawItem as {
                seriesName: string;
                color: string;
                data?: [string, number | null];
                seriesId?: string;
              };
              const val = it.data?.[1] ?? null;
              const meta = selectedSeries.find((s) => s.id === it.seriesId);
              const txt = formatPrice(
                val,
                currencyMode,
                unitMode,
                scaleMode,
                meta?.unit_label_small ?? 'кг',
              );
              html += `<div style="display:flex;justify-content:space-between;gap:14px;align-items:center;margin:2px 0">
                <span><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${it.color};margin-right:6px"></span>${it.seriesName}</span>
                <span style="font-weight:600;font-family:'IBM Plex Mono',monospace">${txt}</span>
              </div>`;
            }
            return html;
          },
        },
        legend: { show: false },
        xAxis: {
          type: 'time',
          min: startDate,
          max: endDate,
          axisLine: { lineStyle: { color: axisLineCol } },
          axisLabel: {
            color: inkSec,
            fontSize: 11,
            fontFamily: 'Manrope, sans-serif',
          },
          splitLine: { show: false },
        },
        yAxis: {
          type: 'value',
          name: yAxisName,
          nameGap: 8,
          nameTextStyle: {
            color: inkSec,
            fontSize: 11,
            fontWeight: 600,
            align: 'right',
            padding: [0, 4, 0, 0],
          },
          scale: true,
          axisLabel: {
            color: inkSec,
            fontSize: 11,
            fontFamily: 'IBM Plex Mono, monospace',
            formatter: formatYTick,
          },
          splitLine: { lineStyle: { color: splitLineCol } },
        },
        dataZoom:
          isCompact && !isFullscreen && !isZoomed
            ? [
                {
                  type: 'inside',
                  xAxisIndex: [0],
                  filterMode: 'none',
                  throttle: 40,
                  start: zoomRangeRef.current.start,
                  end: zoomRangeRef.current.end,
                  zoomOnMouseWheel: true,
                  moveOnMouseMove: isTouchDevice ? touchPanMode === 'pan' : true,
                  moveOnMouseWheel: false,
                },
              ]
            : [
                {
                  type: 'inside',
                  xAxisIndex: [0],
                  filterMode: 'none',
                  throttle: 40,
                  start: zoomRangeRef.current.start,
                  end: zoomRangeRef.current.end,
                  zoomOnMouseWheel: true,
                  moveOnMouseMove: isTouchDevice ? touchPanMode === 'pan' : true,
                  moveOnMouseWheel: false,
                },
                {
                  type: 'slider',
                  xAxisIndex: [0],
                  filterMode: 'none',
                  height: 20,
                  bottom: 12,
                  start: zoomRangeRef.current.start,
                  end: zoomRangeRef.current.end,
                  borderColor: axisLineCol,
                  backgroundColor: isDark ? 'rgba(20, 31, 25, 0.7)' : 'rgba(235, 229, 215, 0.45)',
                  fillerColor: isDark ? 'rgba(226, 174, 75, 0.16)' : 'rgba(27, 59, 43, 0.12)',
                  handleStyle: { color: isDark ? '#E2AE4B' : '#1B3B2B' },
                  textStyle: { color: inkSec },
                },
              ],
        series: echartsSeries,
      };

      chart.setOption(option, { notMerge: true });

      const onDataZoom = () => {
        const opt = chart.getOption() as {
          dataZoom?: Array<{ start?: number; end?: number }>;
        };
        const dz = opt?.dataZoom?.[0];
        if (!dz) return;
        const s = typeof dz.start === 'number' ? dz.start : 0;
        const e = typeof dz.end === 'number' ? dz.end : 100;
        zoomRangeRef.current = { start: s, end: e };
        const zoomed = s > 0.5 || e < 99.5;
        setIsZoomed((prev) => (prev !== zoomed ? zoomed : prev));
      };

      const onPointer = (ev: unknown) => {
        const payload = ev as { axesInfo?: Array<{ value?: number | string }> };
        const rawVal = payload?.axesInfo?.[0]?.value;
        if (rawVal === undefined) return;
        const iso =
          typeof rawVal === 'number'
            ? formatLocalIsoDate(rawVal)
            : String(rawVal).slice(0, 10);
        if (/^\d{4}-\d{2}-\d{2}$/.test(iso) && lastEmittedHoverRef.current !== iso) {
          lastEmittedHoverRef.current = iso;
          onHoverDateRef.current(iso);
        }
      };

      let markLineHandledAt = 0;
      let dragStart: { x: number; y: number } | null = null;
      let dragMoved = false;
      let dragResetTimer: ReturnType<typeof setTimeout> | null = null;

      const onZrMouseDown = (ev: unknown) => {
        const z = ev as { offsetX?: number; offsetY?: number };
        dragStart =
          typeof z.offsetX === 'number' && typeof z.offsetY === 'number'
            ? { x: z.offsetX, y: z.offsetY }
            : null;
        dragMoved = false;
      };

      const onZrMouseMove = (ev: unknown) => {
        if (!dragStart) return;
        const z = ev as { offsetX?: number; offsetY?: number };
        if (typeof z.offsetX === 'number' && typeof z.offsetY === 'number') {
          if (
            Math.abs(z.offsetX - dragStart.x) > 6 ||
            Math.abs(z.offsetY - dragStart.y) > 6
          ) {
            dragMoved = true;
          }
        }
      };

      const onZrMouseUp = () => {
        dragStart = null;
        if (dragResetTimer !== null) clearTimeout(dragResetTimer);
        dragResetTimer = setTimeout(() => {
          dragMoved = false;
          dragResetTimer = null;
        }, 40);
      };

      const onZrDblClick = () => {
        zoomRangeRef.current = { start: 0, end: 100 };
        setIsZoomed(false);
        setTouchPanMode('inspect');
        if (!chart.isDisposed()) {
          chart.dispatchAction({ type: 'dataZoom', start: 0, end: 100 });
        }
      };

      const onClick = (params: unknown) => {
        if (dragMoved) return;
        const p = params as {
          componentType?: string;
          data?: { eventId?: string; eventDate?: string } | [string, unknown];
          value?: [string, unknown];
        };
        if (p?.componentType === 'markLine' && p.data && !Array.isArray(p.data) && p.data.eventId) {
          markLineHandledAt = Date.now();
          onSelectEventRef.current(p.data.eventId);
          if (p.data.eventDate) {
            onPinDateRef.current(p.data.eventDate);
          }
          return;
        }
        const clickedDate = Array.isArray(p?.value)
          ? String(p.value[0]).slice(0, 10)
          : Array.isArray(p?.data)
            ? String(p.data[0]).slice(0, 10)
            : null;
        if (clickedDate && /^\d{4}-\d{2}-\d{2}$/.test(clickedDate)) {
          markLineHandledAt = Date.now();
          onPinDateRef.current(clickedDate);
        }
      };

      const onZrClick = (ev: unknown) => {
        if (dragMoved || Date.now() - markLineHandledAt < 50) return;
        const zrEv = ev as { offsetX?: number; offsetY?: number };
        if (typeof zrEv.offsetX !== 'number' || typeof zrEv.offsetY !== 'number') return;
        const pointInPixel = [zrEv.offsetX, zrEv.offsetY];
        if (!chart.isDisposed() && chart.containPixel('grid', pointInPixel)) {
          const coord = chart.convertFromPixel({ seriesIndex: 0 }, pointInPixel);
          if (Array.isArray(coord) && typeof coord[0] === 'number') {
            const iso = formatLocalIsoDate(coord[0]);
            if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
              onPinDateRef.current(iso);
            }
          }
        }
      };

      const onMouseOut = () => {
        lastEmittedHoverRef.current = null;
        onHoverDateRef.current(null);
      };

      chart.on('datazoom', onDataZoom);
      chart.on('updateAxisPointer', onPointer);
      chart.on('click', onClick);
      chart.on('globalout', onMouseOut);
      const zr = chart.getZr();
      zr?.on('mousedown', onZrMouseDown);
      zr?.on('mousemove', onZrMouseMove);
      zr?.on('mouseup', onZrMouseUp);
      zr?.on('dblclick', onZrDblClick);
      zr?.on('click', onZrClick);

      return () => {
        if (dragResetTimer !== null) {
          clearTimeout(dragResetTimer);
          dragResetTimer = null;
        }
        if (!chart.isDisposed()) {
          chart.off('datazoom', onDataZoom);
          chart.off('updateAxisPointer', onPointer);
          chart.off('click', onClick);
          chart.off('globalout', onMouseOut);
          zr?.off('mousedown', onZrMouseDown);
          zr?.off('mousemove', onZrMouseMove);
          zr?.off('mouseup', onZrMouseUp);
          zr?.off('dblclick', onZrDblClick);
          zr?.off('click', onZrClick);
        }
      };
    }, [
      selectedSeries,
      colorMap,
      focusedSeriesId,
      visibleEvents,
      showEvents,
      selectedEventId,
      startDate,
      endDate,
      currencyMode,
      baseUsdRate,
      unitMode,
      scaleMode,
      commonAnchorDate,
      cpiMap,
      useRealCpi,
      latestCpiIndex,
      vatRate,
      activeCustomUsdRate,
      saleBasis,
      paymentForm,
      farmParams,
      fxDaily,
      chartViewMode,
      farmEconomics,
      portSpreadResult,
      primaryFarmSeries,
      pinnedDate,
      isCompact,
      isFullscreen,
      isZoomed,
      isTouchDevice,
      touchPanMode,
      theme,
    ]);

    return (
      <section
        ref={sectionRef}
        role={isFullscreen ? 'dialog' : undefined}
        aria-modal={isFullscreen ? true : undefined}
        aria-label={isFullscreen ? 'Графік на весь екран' : undefined}
        className={
          isFullscreen
            ? 'atlas-panel-enter fixed inset-0 z-[90] flex h-[100dvh] w-screen flex-col overflow-hidden overscroll-none bg-[var(--bg-surface-solid)] p-2 sm:p-4'
            : 'glass-card flex flex-col rounded-2xl'
        }
      >
        {/* Style 3 Min–Now–Max Glass Crop Ticker Cards */}
        {!isFullscreen && selectedSeries.length > 0 && (
          <ActiveCropTicker
            selectedSeries={selectedSeries}
            colorMap={colorMap}
            focusedSeriesId={focusedSeriesId}
            onToggleFocus={onToggleFocus}
            onRemoveSeries={onRemoveSeries}
            onOpenCropsPicker={onOpenCropsPicker}
            activeDate={activeDate}
            startDate={startDate}
            endDate={endDate}
            currencyMode={currencyMode}
            baseUsdRate={baseUsdRate}
            unitMode={unitMode}
            scaleMode={scaleMode}
            cpiMap={cpiMap}
            useRealCpi={useRealCpi}
            latestCpiIndex={latestCpiIndex}
            vatRate={vatRate}
            customUsdRate={activeCustomUsdRate}
            saleBasis={saleBasis}
            logisticsUah={farmParams.logisticsUah}
            paymentForm={paymentForm}
            f2DiscountPct={farmParams.f2DiscountPct}
          />
        )}

        {/* Toolbar row outside plot canvas */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-3 py-2 sm:px-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Chart View Mode: Prices / Profit / Port-EXW Spread / Small Multiples Grid */}
            <div className="flex flex-wrap items-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] p-0.5 text-xs">
              {(
                [
                  ['prices', 'Ціни'],
                  ['profit', 'Прибуток'],
                  ['spread', 'Порт − Елеватор'],
                  ['grid', 'Сітка'],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={chartViewMode === m}
                  data-testid={`chart-mode-${m}`}
                  onClick={() => onChartViewModeChange(m)}
                  className={`rounded-lg px-2.5 py-1 font-bold ${
                    chartViewMode === m
                      ? 'glass-key-active'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {chartViewMode === 'prices' && scaleMode === 'absolute' && (
              <button
                type="button"
                aria-pressed={farmParams.showBreakevenLine}
                data-testid="breakeven-line-toggle"
                onClick={onToggleBreakevenLine}
                className={`glass-key rounded-xl px-2.5 py-1 text-xs font-bold ${
                  farmParams.showBreakevenLine
                    ? 'glass-key-atlas-active text-[var(--neg-ink)]'
                    : ''
                }`}
                title="Показує червону пунктирну лінію собівартості «в нуль» із калькулятора господарства"
              >
                Лінія «В нуль»
              </button>
            )}

            <div className="flex flex-wrap items-center gap-1 lg:hidden">
              {mobilePeriods.map((p) => {
                const active = startDate === p.start && endDate === p.end;
                return (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => onRangeChange(p.start, p.end)}
                    className={`glass-key rounded-lg px-2 py-1 text-xs font-bold ${
                      active ? 'glass-key-active' : ''
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
              {selectedSeries.length > 1 && chartViewMode === 'prices' && (
                <button
                  type="button"
                  data-testid="mobile-focus-toggle"
                  onClick={() =>
                    onToggleFocus(focusedSeriesId ?? selectedSeries[0].id)
                  }
                  className={`glass-key rounded-lg px-2 py-1 text-xs font-bold ${
                    focusedSeriesId ? 'glass-key-atlas-active text-[var(--gold-ink)]' : ''
                  }`}
                >
                  {focusedSeriesId ? 'Усі лінії' : '1 культура'}
                </button>
              )}
            </div>
          </div>

          <div className="hidden flex-wrap items-center gap-2 lg:flex">
            {chartViewMode === 'profit' && primaryFarmSeries && (
              <span className="rounded-lg border border-[var(--border-hairline)] bg-[var(--pos-tint)] px-2.5 py-0.5 text-xs font-semibold text-[var(--accent-positive)]">
                Прибуток: {primaryFarmSeries.short_uk} ({farmParams.areaHa.toLocaleString('uk-UA')} га)
              </span>
            )}
            {chartViewMode === 'spread' && portSpreadResult && (
              <span className="rounded-lg border border-[var(--border-hairline)] bg-[var(--gold-tint)] px-2.5 py-0.5 text-xs font-semibold text-[var(--gold-ink)]">
                {portSpreadResult.portLabel} − {portSpreadResult.elevatorLabel}
                {portSpreadResult.avgSpread !== null
                  ? ` · середнє: ${
                      unitMode === 'kg'
                        ? portSpreadResult.avgSpread.toFixed(2)
                        : Math.round(portSpreadResult.avgSpread).toLocaleString('uk-UA')
                    } ${getCurrencySymbol(currencyMode)}`
                  : ''}
                {!portSpreadResult.isEmpiricalPair && portSpreadResult.avgSpread === 0
                  ? ' (оберіть UA-культуру)'
                  : ''}
              </span>
            )}
            {chartViewMode === 'prices' && focusedSeriesId && (
              <button
                type="button"
                onClick={() => onToggleFocus(focusedSeriesId)}
                className="glass-key glass-key-atlas-active inline-flex items-center gap-1 rounded-lg px-2.5 py-0.5 text-xs font-bold"
              >
                Режим фокусу <X className="h-3 w-3" />
              </button>
            )}
            {chartViewMode === 'prices' && scaleMode === 'indexed' && commonAnchorDate && (
              <span
                data-testid="indexed-anchor-badge"
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--pos-tint)] px-2.5 py-0.5 font-mono-num text-xs font-semibold text-[var(--accent-positive)]"
              >
                База 100%: {commonAnchorDate}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {isZoomed && chartViewMode !== 'grid' && selectedSeries.length > 0 && (
              <>
                {isTouchDevice && (
                  <button
                    type="button"
                    data-testid="touch-pan-toggle"
                    onClick={() => setTouchPanMode((m) => (m === 'inspect' ? 'pan' : 'inspect'))}
                    className={`glass-key inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-bold ${
                      touchPanMode === 'pan' ? 'glass-key-atlas-active text-[var(--gold-ink)]' : ''
                    }`}
                    title="Перемикає дію пальця на збільшеному графіку: перегляд дат і цін або переміщення графіка"
                  >
                    {touchPanMode === 'inspect' ? 'Пальцем: ціни' : 'Пальцем: рухати'}
                  </button>
                )}
                <button
                  type="button"
                  data-testid="reset-zoom-btn"
                  onClick={handleResetZoom}
                  className="glass-key glass-key-atlas-active inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-bold text-[var(--gold-ink)]"
                  title="Скинути масштаб (або двічі клацніть по графіку)"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                  <span>Скинути зум</span>
                </button>
              </>
            )}

            <button
              type="button"
              data-testid="chart-fullscreen-btn"
              aria-label={isFullscreen ? 'Згорнути графік' : 'Розгорнути графік на весь екран'}
              onClick={() => setIsFullscreen((v) => !v)}
              className="glass-key inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-bold"
              title="Розгорнути графік на весь екран (зручно для телефону в горизонталі)"
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
                  <span>Згорнути</span>
                </>
              ) : (
                <>
                  <Maximize2 className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
                  <span className="hidden sm:inline">На весь екран</span>
                </>
              )}
            </button>

            <button
              type="button"
              aria-pressed={showEvents}
              data-testid="toggle-events-btn"
              onClick={onToggleEvents}
              className={`glass-key inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-bold ${
                showEvents ? 'glass-key-atlas-active text-[var(--gold-ink)]' : ''
              }`}
            >
              <Flag className="h-3.5 w-3.5" />
              <span>Події ({visibleEvents.length})</span>
            </button>

            {showEvents && (
              <div className="hidden items-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] p-0.5 text-xs sm:flex">
                <button
                  type="button"
                  data-testid="events-density-major"
                  onClick={() => onEventDensityChange('major')}
                  className={`rounded-lg px-2 py-0.5 font-bold ${
                    eventDensity === 'major'
                      ? 'glass-key-active'
                      : 'text-[var(--ink-secondary)]'
                  }`}
                >
                  Ключові ({majorEventsCount})
                </button>
                <button
                  type="button"
                  data-testid="events-density-all"
                  onClick={() => onEventDensityChange('all')}
                  className={`rounded-lg px-2 py-0.5 font-bold ${
                    eventDensity === 'all'
                      ? 'glass-key-active'
                      : 'text-[var(--ink-secondary)]'
                  }`}
                >
                  Усі ({events.length})
                </button>
              </div>
            )}

            {showEvents && (
              <div className="hidden items-center gap-1 border-l border-[var(--border-hairline)] pl-1.5 xl:flex">
                {EVENT_CAT_INFO.map((cat) => {
                  const active = activeEventCategories.includes(cat.key);
                  const dotCol = theme === 'dark' ? cat.darkColor : cat.color;
                  return (
                    <button
                      key={cat.key}
                      type="button"
                      title={cat.label}
                      onClick={() => onToggleEventCategory(cat.key)}
                      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold ${
                        active ? 'text-[var(--ink-primary)]' : 'text-[var(--ink-secondary)] opacity-55'
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: dotCol }}
                      />
                      <span>{cat.label.split(' ')[0]}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Always-visible Selected Crops Legend inside chart card */}
        {selectedSeries.length > 0 && chartViewMode !== 'grid' && (
          <div
            data-testid="chart-crop-legend"
            className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-b border-[var(--border-hairline)] bg-[var(--bg-recess)]/50 px-3 py-1.5 sm:flex-wrap sm:px-4"
          >
            {selectedSeries.map((s) => {
              const dotCol = colorMap[s.id] ?? s.color;
              const isFocused = focusedSeriesId === s.id;
              const isDimmed = focusedSeriesId !== null && !isFocused;
              return (
                <div
                  key={s.id}
                  className={`atlas-chip-in inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold transition duration-150 active:scale-[0.96] ${
                    isFocused
                      ? 'border-[var(--accent-gold)] bg-[var(--gold-tint)] text-[var(--ink-primary)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-primary)]'
                  } ${isDimmed ? 'opacity-50' : 'opacity-100'}`}
                >
                  <button
                    type="button"
                    onClick={() => onToggleFocus(s.id)}
                    title={isFocused ? 'Показати всі лінії' : `Сфокусувати ${s.name_uk}`}
                    className="btn-compact inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: dotCol }}
                    />
                    <span>{s.short_uk}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Прибрати ${s.short_uk}`}
                    onClick={() => onRemoveSeries(s.id)}
                    className="btn-compact ml-0.5 inline-flex h-5 w-5 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--neg-tint)] hover:text-[var(--neg-ink)]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Pinned Date HUD cleanly above chart canvas */}
        {pinnedDate && (
          <div
            data-testid="pinned-date-hud"
            className="atlas-hud-in flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--gold-tint)] px-3 py-1.5 text-xs sm:px-4"
          >
            <div className="flex items-center gap-2 font-semibold text-[var(--ink-primary)]">
              <Pin className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
              <span>
                Ціни на картках зафіксовані на{' '}
                <strong className="font-mono-num">{pinnedDate}</strong>
                {pinnedFx && (
                  <span className="ml-2 font-mono-num text-[var(--ink-secondary)]">
                    НБУ {pinnedFx.usd_uah.toFixed(2)} ₴/$
                  </span>
                )}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="pinned-calc-bridge"
                onClick={() => onCalculateFromDate(pinnedDate)}
                className="glass-key inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-bold text-[var(--ink-primary)]"
                title="Перенести цю дату в калькулятор «Тримати чи продавати»"
              >
                <Calculator className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
                У калькулятор «2 дати»
              </button>
              <button
                type="button"
                data-testid="unpin-date-btn"
                aria-label="Зняти фіксацію дати"
                onClick={() => {
                  onPinDate(null);
                  onSelectEvent(null);
                  setHoveredEventId(null);
                }}
                className="glass-key inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-bold text-[var(--neg-ink)]"
              >
                Зняти фіксацію
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Unobstructed Chart Canvas */}
        <div
          className={`relative p-1.5 sm:p-2 ${isFullscreen ? 'flex min-h-0 flex-1 flex-col' : ''}`}
        >
          {selectedSeries.length === 0 && (
            <div className="flex h-[280px] flex-col items-center justify-center gap-3 px-4 text-center sm:h-[420px]">
              <p className="text-sm font-semibold text-[var(--ink-secondary)]">
                Оберіть культуру, щоб побачити історичну динаміку цін
              </p>
              <button
                type="button"
                onClick={onResetDefaults}
                className="glass-key glass-key-active inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Показати 6 базових культур
              </button>
            </div>
          )}
          <div
            ref={chartContainerRef}
            data-testid="main-price-chart"
            className={
              selectedSeries.length === 0 || chartViewMode === 'grid'
                ? 'hidden'
                : `${
                    isFullscreen ? 'min-h-[260px] flex-1 w-full' : 'landscape-chart-box h-[280px] w-full sm:h-[420px]'
                  } ${isZoomed ? (isTouchDevice && touchPanMode === 'inspect' ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing') : ''}`
            }
          />

          {/* Small Multiples SVG Grid View */}
          {chartViewMode === 'grid' && selectedSeries.length > 0 && (
            <div
              data-testid="small-multiples-grid"
              className={`atlas-panel-enter grid grid-cols-1 gap-2.5 p-1 sm:grid-cols-2 xl:grid-cols-3 ${
                isFullscreen ? 'min-h-0 flex-1 overflow-y-auto' : ''
              }`}
            >
              {selectedSeries.map((s) => {
                const pts = computeSeriesValues(
                  s,
                  startDate,
                  endDate,
                  currencyMode,
                  baseUsdRate,
                  unitMode,
                  scaleMode,
                  cpiMap,
                  useRealCpi,
                  latestCpiIndex,
                  commonAnchorDate,
                  vatRate,
                  activeCustomUsdRate,
                  saleBasis,
                  farmParams.logisticsUah,
                  paymentForm,
                  farmParams.f2DiscountPct,
                );
                const numericPts = pts
                  .map((p, idx) => ({ idx, date: p.date, val: p.value }))
                  .filter((p): p is { idx: number; date: string; val: number } => p.val !== null);

                const w = 280;
                const h = 86;
                const padY = 8;
                let minV = Infinity;
                let maxV = -Infinity;
                for (const p of numericPts) {
                  if (p.val < minV) minV = p.val;
                  if (p.val > maxV) maxV = p.val;
                }
                const rangeV = maxV > minV ? maxV - minV : 1;
                const xAt = (idx: number) =>
                  pts.length > 1 ? (idx / (pts.length - 1)) * w : w / 2;
                const yAt = (val: number) =>
                  padY + (1 - (val - minV) / rangeV) * (h - padY * 2);

                const segments: string[] = [];
                let currentSeg: string[] = [];
                pts.forEach((p, idx) => {
                  if (p.value === null) {
                    if (currentSeg.length > 0) {
                      segments.push(currentSeg.join(' '));
                      currentSeg = [];
                    }
                    return;
                  }
                  const cmd = currentSeg.length === 0 ? 'M' : 'L';
                  currentSeg.push(`${cmd}${xAt(idx).toFixed(1)},${yAt(p.value).toFixed(1)}`);
                });
                if (currentSeg.length > 0) segments.push(currentSeg.join(' '));

                const firstVal = numericPts[0]?.val ?? null;
                const latestVal = numericPts[numericPts.length - 1]?.val ?? null;
                const latestDate = numericPts[numericPts.length - 1]?.date ?? '—';
                const deltaPct =
                  firstVal !== null && firstVal > 0 && latestVal !== null
                    ? ((latestVal - firstVal) / firstVal) * 100
                    : null;
                const strokeCol = colorMap[s.id] ?? s.color;
                const beVal =
                  primaryFarmSeries?.id === s.id &&
                  scaleMode === 'absolute' &&
                  farmParams.showBreakevenLine
                    ? farmEconomics?.breakevenLatest ?? null
                    : null;
                const showBeInMini =
                  beVal !== null && beVal >= minV * 0.7 && beVal <= maxV * 1.3;

                return (
                  <button
                    key={s.id}
                    type="button"
                    data-testid={`grid-card-${s.id}`}
                    onClick={() => {
                      if (focusedSeriesId !== s.id) onToggleFocus(s.id);
                      onChartViewModeChange('prices');
                    }}
                    className="glass-key flex flex-col justify-between rounded-2xl p-3 text-left transition-transform hover:-translate-y-0.5"
                    title="Натисніть, щоб відкрити детально на великому графіку"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="glass-icon-well h-7 w-7 shrink-0 rounded-lg">
                          <CropIcon seriesId={s.id} cropGroupUk={s.crop_group_uk} size={16} />
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-[var(--ink-primary)]">
                            {s.short_uk}
                          </div>
                          <div className="text-[11px] text-[var(--ink-secondary)]">
                            {s.basis_badge} · {latestDate}
                          </div>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="font-mono-num text-sm font-bold text-[var(--ink-primary)]">
                          {formatPrice(latestVal, currencyMode, unitMode, scaleMode, s.unit_label_small)}
                        </div>
                        {deltaPct !== null && (
                          <div
                            className={`font-mono-num text-[11px] font-bold ${
                              deltaPct >= 0
                                ? 'text-[var(--accent-positive)]'
                                : 'text-[var(--accent-negative)]'
                            }`}
                          >
                            {deltaPct >= 0 ? '+' : ''}
                            {deltaPct.toFixed(1)}%
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mt-2 w-full">
                      <svg
                        viewBox={`0 0 ${w} ${h}`}
                        className="h-[86px] w-full overflow-visible"
                        aria-hidden="true"
                      >
                        <line
                          x1="0"
                          y1={padY}
                          x2={w}
                          y2={padY}
                          stroke="var(--border-hairline)"
                          strokeDasharray="2 3"
                        />
                        <line
                          x1="0"
                          y1={h - padY}
                          x2={w}
                          y2={h - padY}
                          stroke="var(--border-hairline)"
                          strokeDasharray="2 3"
                        />
                        {showBeInMini && beVal !== null && (
                          <line
                            x1="0"
                            y1={yAt(beVal)}
                            x2={w}
                            y2={yAt(beVal)}
                            stroke={theme === 'dark' ? '#E88263' : '#B5492B'}
                            strokeWidth="1.2"
                            strokeDasharray="4 3"
                          />
                        )}
                        {segments.map((d, segIdx) => (
                          <path
                            key={segIdx}
                            d={d}
                            fill="none"
                            stroke={strokeCol}
                            strokeWidth="2.1"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        ))}
                      </svg>
                      <div className="mt-1 flex items-center justify-between font-mono-num text-[10px] text-[var(--ink-secondary)]">
                        <span>
                          мін{' '}
                          {numericPts.length > 0
                            ? scaleMode === 'indexed'
                              ? `${minV.toFixed(1)}%`
                              : unitMode === 'kg'
                                ? `${getCurrencySymbol(currencyMode)}${minV.toFixed(2)}`
                                : `${getCurrencySymbol(currencyMode)}${Math.round(minV).toLocaleString('uk-UA')}`
                            : '—'}
                        </span>
                        <span>
                          макс{' '}
                          {numericPts.length > 0
                            ? scaleMode === 'indexed'
                              ? `${maxV.toFixed(1)}%`
                              : unitMode === 'kg'
                                ? `${getCurrencySymbol(currencyMode)}${maxV.toFixed(2)}`
                                : `${getCurrencySymbol(currencyMode)}${Math.round(maxV).toLocaleString('uk-UA')}`
                            : '—'}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Non-blocking event pills cleanly below plot */}
        {showEvents && visibleEvents.length > 0 && (
          <div className="space-y-1.5 border-t border-[var(--border-hairline)] px-3 py-2">
            <div
              className={
                isFullscreen
                  ? 'no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1'
                  : 'no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 lg:max-h-[116px] lg:flex-wrap lg:overflow-y-auto lg:pb-0'
              }
            >
              {visibleEvents.map((ev) => {
                const info = EVENT_CAT_INFO.find((c) => c.key === ev.category);
                const color = theme === 'dark' ? info?.darkColor : info?.color;
                const isSel = ev.id === selectedEventId;
                const isPinnedEv = isSel && pinnedDate === ev.date;
                const shortText =
                  ev.short_title_uk ??
                  (ev.title_uk.length > 28
                    ? `${ev.title_uk.slice(0, 26).trimEnd()}…`
                    : ev.title_uk);
                return (
                  <button
                    key={ev.id}
                    type="button"
                    data-testid={`event-pill-${ev.id}`}
                    title={`${ev.date}: ${ev.title_uk} — ${ev.impact_uk}`}
                    onMouseEnter={() => setHoveredEventId(ev.id)}
                    onMouseLeave={() =>
                      setHoveredEventId((prev) => (prev === ev.id ? null : prev))
                    }
                    onFocus={() => setHoveredEventId(ev.id)}
                    onBlur={() =>
                      setHoveredEventId((prev) => (prev === ev.id ? null : prev))
                    }
                    onClick={() => {
                      if (isPinnedEv) {
                        onSelectEvent(null);
                        onPinDate(null);
                        setHoveredEventId(null);
                      } else {
                        onSelectEvent(ev.id);
                        onPinDate(ev.date);
                      }
                    }}
                    className={`glass-key flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1 text-xs font-semibold ${
                      isSel ? 'glass-key-active' : ''
                    }`}
                  >
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: color ?? 'var(--accent-gold)' }}
                    />
                    <span className="font-mono-num opacity-80">{ev.date.slice(0, 7)}</span>
                    <span>{shortText}</span>
                    {isSel && <X className="ml-0.5 h-3 w-3 shrink-0 opacity-80" />}
                  </button>
                );
              })}
            </div>
            {(!isFullscreen || activeDetailEvent !== null) && (
              <div
                data-testid="event-pill-hover-detail"
                className="flex min-h-[48px] shrink-0 items-center justify-between gap-2 overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recess)] px-3 py-1.5 text-xs text-[var(--ink-primary)]"
              >
                {activeDetailEvent ? (
                  <p key={activeDetailEvent.id} className="atlas-text-swap line-clamp-2 leading-snug">
                    <strong className="font-mono-num text-[var(--gold-ink)]">
                      {activeDetailEvent.date}:
                    </strong>{' '}
                    <strong>{activeDetailEvent.title_uk}</strong> —{' '}
                    <span className="text-[var(--ink-secondary)]">
                      {activeDetailEvent.impact_uk}
                    </span>
                  </p>
                ) : (
                  <span key="empty" className="atlas-text-swap text-[var(--ink-secondary)]">
                    Торкніться або наведіть на подію вище, щоб прочитати деталі й закріпити дату на графіку.
                  </span>
                )}
                {pinnedDate !== null && (
                  <button
                    type="button"
                    data-testid="event-detail-unpin-btn"
                    aria-label="Зняти фіксацію дати"
                    onClick={() => {
                      onPinDate(null);
                      onSelectEvent(null);
                      setHoveredEventId(null);
                    }}
                    className="glass-key btn-compact inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-[var(--neg-ink)]"
                  >
                    <span className="hidden sm:inline">Зняти фіксацію</span>
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {hasGapsInVisible && selectedSeries.length > 0 && (
          <div className="border-t border-[var(--border-hairline)] px-3 py-1.5 text-xs text-[var(--ink-secondary)] sm:px-4">
            Розриви ліній показують реальні зупинки торгів (наприклад, блокаду портів навесні 2022 р.) без домальованих цифр.
          </div>
        )}
      </section>
    );
  },
);

MainPriceChart.displayName = 'MainPriceChart';
