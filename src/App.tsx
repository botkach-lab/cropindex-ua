import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PanelLeftOpen } from 'lucide-react';
import type {
  AgroDataset,
  AgroEvent,
  AnalyticsTabId,
  ChartScaleMode,
  CropSeries,
  CurrencyMode,
  EventCategory,
  FarmCalcParams,
  MainChartViewMode,
  MarketLayer,
  PaymentFormMode,
  SaleBasisMode,
  UnitMode,
  VatRate,
} from './types/agro';
import {
  buildCpiMap,
  computeFarmEconomics,
  computePortElevatorSpreadSeries,
  findCommonAnchorDate,
} from './utils/pricing';
import { assignSeriesColors } from './utils/palette';
import { exportVisibleCsv } from './utils/csvImportExport';
import { TopographicBackdrop } from './components/TopographicBackdrop';
import { HeaderControls } from './components/HeaderControls';
import { CropSelectorSidebar } from './components/CropSelectorSidebar';
import {
  MainPriceChart,
  type MainPriceChartHandle,
} from './components/MainPriceChart';
import { FxContextPanel } from './components/FxContextPanel';
import { AnalyticsTabs } from './components/AnalyticsTabs';
import { CsvImportModal } from './components/CsvImportModal';
import { FiltersBottomSheet } from './components/FiltersBottomSheet';
import { MobileBottomNav, type MobileTabId } from './components/MobileBottomNav';

const DEFAULT_SELECTED_IDS = [
  'wheat_ua_exw',
  'rye_pl_milling',
  'corn_ua_fob',
  'potatoes_ua',
  'soybeans_cbot',
  'rapeseed_pl',
];

const THEME_STORAGE_KEY = 'agro_atlas_theme';
const HIDDEN_SERIES_KEY = 'agro_atlas_hidden_series';
const CUSTOM_EVENTS_KEY = 'agro_atlas_custom_events';
const CUSTOM_SERIES_KEY = 'agro_atlas_custom_series';
const HEADER_FILTERS_OPEN_KEY = 'agro_atlas_header_filters_open';
const CROPS_SIDEBAR_OPEN_KEY = 'agro_atlas_crops_sidebar_open';

export function isSeriesInMarketLayer(s: CropSeries, layer: MarketLayer): boolean {
  if (s.market_layer === 'custom') return true;
  if (layer === 'both') return true;
  if (layer === 'ua') return s.market_layer === 'ua' || s.also_show_in_ua;
  return s.market_layer === 'global';
}

export function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      return saved === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [dataset, setDataset] = useState<AgroDataset | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [customSeries, setCustomSeries] = useState<CropSeries[]>(() => {
    try {
      const raw = localStorage.getItem(CUSTOM_SERIES_KEY);
      return raw ? (JSON.parse(raw) as CropSeries[]) : [];
    } catch {
      return [];
    }
  });
  const [hiddenSeriesIds, setHiddenSeriesIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(HIDDEN_SERIES_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [customEvents, setCustomEvents] = useState<AgroEvent[]>(() => {
    try {
      const raw = localStorage.getItem(CUSTOM_EVENTS_KEY);
      return raw ? (JSON.parse(raw) as AgroEvent[]) : [];
    } catch {
      return [];
    }
  });
  const [selectedIds, setSelectedIds] = useState<string[]>(DEFAULT_SELECTED_IDS);
  const [focusedSeriesId, setFocusedSeriesId] = useState<string | null>(null);

  const [currencyMode, setCurrencyMode] = useState<CurrencyMode>('uah');
  const [baseYear, setBaseYear] = useState<string>('2021');
  const [marketLayer, setMarketLayer] = useState<MarketLayer>('both');
  const [scaleMode, setScaleMode] = useState<ChartScaleMode>('absolute');
  const [unitMode, setUnitMode] = useState<UnitMode>('tonne');
  const [useRealCpi, setUseRealCpi] = useState<boolean>(false);
  const [vatRate, setVatRate] = useState<VatRate>(0);
  const [saleBasis, setSaleBasis] = useState<SaleBasisMode>('exw');
  const [paymentForm, setPaymentForm] = useState<PaymentFormMode>('f1');
  const [chartViewMode, setChartViewMode] = useState<MainChartViewMode>('prices');
  const [largeText, setLargeText] = useState<boolean>(false);
  const [headerFiltersOpen, setHeaderFiltersOpen] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(HEADER_FILTERS_OPEN_KEY);
      return saved === 'false' ? false : true;
    } catch {
      return true;
    }
  });
  const [cropsSidebarOpen, setCropsSidebarOpen] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(CROPS_SIDEBAR_OPEN_KEY);
      return saved === 'false' ? false : true;
    } catch {
      return true;
    }
  });
  const [farmParams, setFarmParams] = useState<FarmCalcParams>({
    areaHa: 400,
    yieldPerHa: 5.5,
    costPerHaUah: 28500,
    logisticsUah: 1150,
    scaleCostByCpi: true,
    useCustomUsd: false,
    customUsdRate: 41.5,
    showBreakevenLine: true,
    targetPriceUah: null,
    soldPct: 0,
    storageMonths: 0,
    storageCostPerTonneMonth: 120,
    f2DiscountPct: 17,
  });

  const [startDate, setStartDate] = useState<string>('2019-01-01');
  const [endDate, setEndDate] = useState<string>('2026-12-16');

  const [showEvents, setShowEvents] = useState<boolean>(true);
  const [eventDensity, setEventDensity] = useState<'major' | 'all'>('major');
  const [activeEventCategories, setActiveEventCategories] = useState<EventCategory[]>([
    'war_logistics',
    'trade_policy',
    'fx_macro',
    'weather_harvest',
  ]);
  const [selectedEventId, setSelectedEventId] = useState<string | null>('invasion_2022');
  const [hoveredDate, setHoveredDate] = useState<string | null>(null);
  const [pinnedDate, setPinnedDate] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AnalyticsTabId>('events');
  const [mobileTab, setMobileTab] = useState<MobileTabId>('chart');
  const [filtersSheetOpen, setFiltersSheetOpen] = useState<boolean>(false);
  const [csvModalOpen, setCsvModalOpen] = useState<boolean>(false);
  const [calcPrefill, setCalcPrefill] = useState<{
    seriesId: string;
    buyDate: string;
    nonce: number;
  } | null>(null);

  const mainChartRef = useRef<MainPriceChartHandle | null>(null);
  const headerWrapperRef = useRef<HTMLDivElement | null>(null);
  const desktopChartSectionRef = useRef<HTMLDivElement | null>(null);
  const analyticsSectionRef = useRef<HTMLDivElement | null>(null);
  const [headerHeightPx, setHeaderHeightPx] = useState<number>(134);

  useEffect(() => {
    const el = headerWrapperRef.current;
    if (!el) return undefined;
    const measure = () => {
      const h = el.getBoundingClientRect().height;
      if (h > 0) setHeaderHeightPx(Math.ceil(h));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [dataset, headerFiltersOpen, largeText]);

  useEffect(() => {
    try {
      localStorage.setItem(HIDDEN_SERIES_KEY, JSON.stringify(hiddenSeriesIds));
    } catch {
      // Ignore storage failures
    }
  }, [hiddenSeriesIds]);

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_EVENTS_KEY, JSON.stringify(customEvents));
    } catch {
      // Ignore storage failures
    }
  }, [customEvents]);

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_SERIES_KEY, JSON.stringify(customSeries));
    } catch {
      // Ignore storage failures
    }
  }, [customSeries]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage failures
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.classList.toggle('large-text', largeText);
  }, [largeText]);

  useEffect(() => {
    try {
      localStorage.setItem(HEADER_FILTERS_OPEN_KEY, String(headerFiltersOpen));
    } catch {
      // Ignore storage failures
    }
  }, [headerFiltersOpen]);

  useEffect(() => {
    try {
      localStorage.setItem(CROPS_SIDEBAR_OPEN_KEY, String(cropsSidebarOpen));
    } catch {
      // Ignore storage failures
    }
  }, [cropsSidebarOpen]);

  // Tactile glass cursor spotlight + subtle topographic parallax (desktop pointer only)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia('(pointer: fine)').matches) {
      return undefined;
    }

    const onMove = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      const surface = target?.closest('.glass-key, .glass-card') as HTMLElement | null;
      if (surface) {
        const rect = surface.getBoundingClientRect();
        surface.style.setProperty('--mx', `${e.clientX - rect.left}px`);
        surface.style.setProperty('--my', `${e.clientY - rect.top}px`);
      }

      const backdrop = document.getElementById('atlas-backdrop');
      if (backdrop) {
        const rx = (e.clientX / window.innerWidth - 0.5) * 14;
        const ry = (e.clientY / window.innerHeight - 0.5) * 10;
        backdrop.style.setProperty('--px', `${rx.toFixed(1)}px`);
        backdrop.style.setProperty('--py', `${ry.toFixed(1)}px`);
      }
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  useEffect(() => {
    setLoadError(null);
    fetch('/data/agro_dataset.json')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<AgroDataset>;
      })
      .then((data) => {
        setDataset(data);
        setBaseYear(data.meta.default_base_year || '2021');
        const fetchedMax = data.meta.date_end || data.meta.fx_end_date;
        if (fetchedMax) {
          setEndDate((prev) => (prev === '2026-12-16' ? fetchedMax : prev));
        }
        const fxArr = data.fx_daily ?? [];
        if (fxArr.length > 0) {
          const latestFx = Math.round(fxArr[fxArr.length - 1][1] * 100) / 100;
          setFarmParams((prev) => ({ ...prev, customUsdRate: latestFx }));
        }
      })
      .catch((err) => {
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Не вдалося завантажити ціни. Перевірте інтернет і спробуйте ще раз.',
        );
      });
  }, [reloadNonce]);

  const allSeries = useMemo(
    () => (dataset ? [...customSeries, ...dataset.series] : []),
    [dataset, customSeries],
  );

  const visibleAllSeries = useMemo(
    () => allSeries.filter((s) => !hiddenSeriesIds.includes(s.id)),
    [allSeries, hiddenSeriesIds],
  );

  const allEvents = useMemo(
    () =>
      dataset
        ? [...dataset.events, ...customEvents].sort((a, b) => a.date.localeCompare(b.date))
        : customEvents,
    [dataset, customEvents],
  );

  const layerSeries = useMemo(
    () => visibleAllSeries.filter((s) => isSeriesInMarketLayer(s, marketLayer)),
    [visibleAllSeries, marketLayer],
  );

  const selectedSeries = useMemo(
    () => layerSeries.filter((s) => selectedIds.includes(s.id)),
    [layerSeries, selectedIds],
  );

  const colorMap = useMemo(
    () => assignSeriesColors(selectedSeries, theme),
    [selectedSeries, theme],
  );

  const commonAnchorDate = useMemo(
    () =>
      scaleMode === 'indexed'
        ? findCommonAnchorDate(selectedSeries, startDate, endDate)
        : undefined,
    [scaleMode, selectedSeries, startDate, endDate],
  );

  const cpiMap = useMemo(
    () => buildCpiMap(dataset?.cpi_monthly ?? []),
    [dataset],
  );

  const latestCpiIndex = useMemo(() => {
    const arr = dataset?.cpi_monthly ?? [];
    return arr.length > 0 ? arr[arr.length - 1].index_2021 : 100;
  }, [dataset]);

  const latestUsdRate = useMemo(() => {
    const arr = dataset?.fx_daily ?? [];
    return arr.length > 0 ? arr[arr.length - 1][1] : null;
  }, [dataset]);

  const baseUsdRate = dataset?.meta.base_rates[baseYear]?.usd_uah ?? 27.2835;
  const maxDate = dataset?.meta.date_end || dataset?.meta.fx_end_date || '2026-12-16';
  const activeCustomUsdRate =
    currencyMode === 'uah' && farmParams.useCustomUsd ? farmParams.customUsdRate : null;

  const majorEventsCount = useMemo(
    () => allEvents.filter((ev) => ev.is_major || ev.id === selectedEventId).length,
    [allEvents, selectedEventId],
  );

  const primaryFarmSeries = useMemo(() => {
    if (visibleAllSeries.length === 0) return undefined;
    if (focusedSeriesId) {
      const f = selectedSeries.find((s) => s.id === focusedSeriesId);
      if (f) return f;
    }
    return selectedSeries[0] ?? layerSeries[0] ?? visibleAllSeries[0];
  }, [focusedSeriesId, selectedSeries, layerSeries, visibleAllSeries]);

  const farmEconomics = useMemo(
    () =>
      computeFarmEconomics(
        primaryFarmSeries,
        startDate,
        endDate,
        currencyMode,
        baseUsdRate,
        unitMode,
        cpiMap,
        useRealCpi,
        latestCpiIndex,
        vatRate,
        saleBasis,
        farmParams,
        paymentForm,
      ),
    [
      primaryFarmSeries,
      startDate,
      endDate,
      currencyMode,
      baseUsdRate,
      unitMode,
      cpiMap,
      useRealCpi,
      latestCpiIndex,
      vatRate,
      saleBasis,
      farmParams,
      paymentForm,
    ],
  );

  const portSpreadResult = useMemo(
    () =>
      computePortElevatorSpreadSeries(
        allSeries,
        primaryFarmSeries,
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
        farmParams.logisticsUah,
        paymentForm,
        farmParams.f2DiscountPct,
      ),
    [
      allSeries,
      primaryFarmSeries,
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
      farmParams.logisticsUah,
      paymentForm,
      farmParams.f2DiscountPct,
    ],
  );

  const activeFilterCount = useMemo(() => {
    let n = 0;
    if (marketLayer !== 'both') n += 1;
    if (scaleMode !== 'absolute') n += 1;
    if (unitMode !== 'tonne') n += 1;
    if (useRealCpi && currencyMode === 'uah') n += 1;
    if (vatRate !== 0) n += 1;
    if (saleBasis !== 'exw') n += 1;
    if (paymentForm !== 'f1') n += 1;
    if (startDate !== '2019-01-01' || endDate !== maxDate) n += 1;
    if (eventDensity !== 'major') n += 1;
    return n;
  }, [
    marketLayer,
    scaleMode,
    unitMode,
    currencyMode,
    useRealCpi,
    vatRate,
    saleBasis,
    paymentForm,
    startDate,
    endDate,
    maxDate,
    eventDensity,
  ]);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const handleToggleSeries = useCallback((id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
    setFocusedSeriesId((prev) => (prev === id ? null : prev));
  }, []);

  const handleRemoveSeries = useCallback((id: string) => {
    setSelectedIds((prev) => prev.filter((x) => x !== id));
    setFocusedSeriesId((prev) => (prev === id ? null : prev));
  }, []);

  const handleToggleFocus = useCallback((id: string) => {
    setFocusedSeriesId((prev) => (prev === id ? null : id));
  }, []);

  const handleResetDefaults = useCallback(() => {
    setSelectedIds(DEFAULT_SELECTED_IDS);
    setFocusedSeriesId(null);
  }, []);

  const handleResetFilters = useCallback(() => {
    setMarketLayer('both');
    setScaleMode('absolute');
    setUnitMode('tonne');
    setUseRealCpi(false);
    setVatRate(0);
    setSaleBasis('exw');
    setPaymentForm('f1');
    setStartDate('2019-01-01');
    setEndDate(maxDate);
    setEventDensity('major');
    setActiveEventCategories(['war_logistics', 'trade_policy', 'fx_macro', 'weather_harvest']);
  }, [maxDate]);

  const handleFocusFarmSeries = useCallback(
    (seriesId: string) => {
      const target = allSeries.find((s) => s.id === seriesId);
      if (target && !isSeriesInMarketLayer(target, marketLayer)) {
        setMarketLayer('both');
      }
      setSelectedIds((prev) => (prev.includes(seriesId) ? prev : [...prev, seriesId]));
      setFocusedSeriesId(seriesId);
    },
    [allSeries, marketLayer],
  );

  const handleShowProfitChart = useCallback(() => {
    setChartViewMode('profit');
    setMobileTab('chart');
    desktopChartSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const handleToggleEvents = useCallback(() => {
    setShowEvents((v) => !v);
  }, []);

  const handleToggleBreakevenLine = useCallback(() => {
    setFarmParams((p) => ({ ...p, showBreakevenLine: !p.showBreakevenLine }));
  }, []);

  const handleOpenCropsPicker = useCallback(() => {
    setMobileTab('crops');
  }, []);

  const pendingChartAnchorRef = useRef<number | null>(null);

  const handleMarketLayerChange = useCallback(
    (nextLayer: MarketLayer) => {
      if (nextLayer === marketLayer) {
        pendingChartAnchorRef.current = null;
        return;
      }
      const chartEl = desktopChartSectionRef.current?.querySelector<HTMLElement>(
        '[data-testid="main-price-chart"]',
      );
      const rect = chartEl?.getBoundingClientRect();
      if (chartEl && rect && rect.height > 0 && window.scrollY > 40) {
        pendingChartAnchorRef.current = rect.top;
      } else {
        pendingChartAnchorRef.current = null;
      }
      setMarketLayer(nextLayer);
    },
    [marketLayer],
  );

  useLayoutEffect(() => {
    const prevTop = pendingChartAnchorRef.current;
    if (prevTop === null) return;
    pendingChartAnchorRef.current = null;
    const chartEl = desktopChartSectionRef.current?.querySelector<HTMLElement>(
      '[data-testid="main-price-chart"]',
    );
    if (!chartEl) return;
    const rect = chartEl.getBoundingClientRect();
    if (rect.height === 0) return;
    const delta = rect.top - prevTop;
    if (Math.abs(delta) > 2) {
      window.scrollBy({ top: delta, behavior: 'instant' as ScrollBehavior });
    }
  }, [marketLayer]);

  const handleRangeChange = useCallback((s: string, e: string) => {
    setStartDate(s);
    setEndDate(e);
    setPinnedDate((prev) => (prev && (prev < s || prev > e) ? null : prev));
    setHoveredDate((prev) => (prev && (prev < s || prev > e) ? null : prev));
  }, []);

  const handleToggleEventCategory = useCallback((cat: EventCategory) => {
    setActiveEventCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat],
    );
  }, []);

  const handleSelectEvent = useCallback((eventId: string) => {
    setSelectedEventId(eventId);
    setActiveTab('events');
  }, []);

  const handleSelectEventFromChart = useCallback((id: string | null) => {
    setSelectedEventId(id);
    if (id) setActiveTab('events');
  }, []);

  const handleSelectEventAndScroll = useCallback((eventId: string) => {
    setSelectedEventId(eventId);
    setActiveTab('events');
    setMobileTab('analytics');
    requestAnimationFrame(() => {
      analyticsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, []);

  const hiddenSelectionRef = useRef<Set<string>>(new Set());

  const handleToggleHideSeries = useCallback(
    (id: string) => {
      const isCurrentlyHidden = hiddenSeriesIds.includes(id);
      if (!isCurrentlyHidden) {
        if (selectedIds.includes(id)) {
          hiddenSelectionRef.current.add(id);
        }
        setHiddenSeriesIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
        setSelectedIds((prev) => prev.filter((x) => x !== id));
        setFocusedSeriesId((prev) => (prev === id ? null : prev));
      } else {
        const wasSelected = hiddenSelectionRef.current.has(id);
        hiddenSelectionRef.current.delete(id);
        setHiddenSeriesIds((prev) => prev.filter((x) => x !== id));
        if (wasSelected) {
          setSelectedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
        }
      }
    },
    [hiddenSeriesIds, selectedIds],
  );

  const handleRestoreHiddenSeries = useCallback(() => {
    const toRestore = allSeries
      .filter(
        (s) =>
          hiddenSeriesIds.includes(s.id) &&
          (hiddenSelectionRef.current.has(s.id) || s.default_active),
      )
      .map((s) => s.id);
    hiddenSelectionRef.current.clear();
    setSelectedIds((prev) => Array.from(new Set([...prev, ...toRestore])));
    setHiddenSeriesIds([]);
  }, [allSeries, hiddenSeriesIds]);

  const handleMobileTabChange = useCallback((tab: MobileTabId) => {
    setMobileTab(tab);
    if (typeof window !== 'undefined' && window.innerWidth < 1024 && window.scrollY > 80) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const handleDeleteCustomSeries = useCallback((id: string) => {
    setCustomSeries((prev) => prev.filter((s) => s.id !== id));
    setSelectedIds((prev) => prev.filter((x) => x !== id));
    setHiddenSeriesIds((prev) => prev.filter((x) => x !== id));
    setFocusedSeriesId((prev) => (prev === id ? null : prev));
  }, []);

  const handleAddCustomEvent = useCallback((ev: Omit<AgroEvent, 'id' | 'is_custom'>) => {
    const created: AgroEvent = {
      ...ev,
      id: `custom_${Date.now()}`,
      is_major: true,
      is_custom: true,
    };
    setCustomEvents((prev) => [...prev, created]);
    setSelectedEventId(created.id);
  }, []);

  const handleDeleteCustomEvent = useCallback((id: string) => {
    setCustomEvents((prev) => prev.filter((e) => e.id !== id));
    setSelectedEventId((prev) => (prev === id ? 'invasion_2022' : prev));
  }, []);

  const handleJumpToEventOnChart = useCallback(
    (ev: AgroEvent) => {
      setSelectedEventId(ev.id);
      setShowEvents(true);
      if (!ev.is_major) {
        setEventDensity('all');
      }
      if (!activeEventCategories.includes(ev.category)) {
        setActiveEventCategories((prev) => [...prev, ev.category]);
      }
      if (ev.date < startDate) setStartDate('2019-01-01');
      if (ev.date > endDate) setEndDate(maxDate);
      setPinnedDate(ev.date);
      setMobileTab('chart');
      desktopChartSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    [activeEventCategories, startDate, endDate, maxDate],
  );

  const handleCalculateFromDate = useCallback(
    (dateIso: string) => {
      const targetSeriesId = focusedSeriesId ?? selectedSeries[0]?.id ?? 'wheat_ua_exw';
      setCalcPrefill({ seriesId: targetSeriesId, buyDate: dateIso, nonce: Date.now() });
      setActiveTab('calculator');
      setMobileTab('calculator');
    },
    [focusedSeriesId, selectedSeries],
  );

  const handleExportCsv = useCallback(() => {
    if (!dataset || selectedSeries.length === 0) return;
    const csv = exportVisibleCsv(
      selectedSeries,
      startDate,
      endDate,
      baseUsdRate,
      baseYear,
      dataset.fx_daily,
      {
        unitMode,
        cpiMap,
        useRealCpi,
        latestCpiIndex,
        vatRate,
        saleBasis,
        logisticsUah: farmParams.logisticsUah,
        paymentForm,
        f2DiscountPct: farmParams.f2DiscountPct,
        customUsdRate: activeCustomUsdRate,
      },
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `agro-atlas-${startDate}_${endDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [
    dataset,
    selectedSeries,
    startDate,
    endDate,
    baseUsdRate,
    baseYear,
    unitMode,
    cpiMap,
    useRealCpi,
    latestCpiIndex,
    vatRate,
    saleBasis,
    farmParams.logisticsUah,
    paymentForm,
    farmParams.f2DiscountPct,
    activeCustomUsdRate,
  ]);

  const handleExportPng = useCallback(() => {
    mainChartRef.current?.exportPng();
  }, []);

  const handleImportCustomCsv = useCallback((seriesList: CropSeries[]) => {
    setCustomSeries((prev) => [...seriesList, ...prev]);
    setSelectedIds((prev) => [...prev, ...seriesList.map((s) => s.id)]);
    setMobileTab('chart');
  }, []);

  if (loadError) {
    return (
      <div className="relative flex min-h-screen items-center justify-center p-6">
        <TopographicBackdrop />
        <div className="glass-card relative z-10 max-w-md space-y-3 rounded-2xl p-5 text-sm">
          <div className="font-bold text-[var(--neg-ink)]">
            Не вдалося завантажити ціни. Перевірте зв’язок і спробуйте ще раз.
          </div>
          <p className="font-mono-num text-xs text-[var(--ink-secondary)]">{loadError}</p>
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="glass-key glass-key-active rounded-xl px-4 py-2 text-xs font-bold"
          >
            Спробувати ще раз
          </button>
        </div>
      </div>
    );
  }

  if (!dataset) {
    return (
      <div className="relative min-h-screen p-4">
        <TopographicBackdrop />
        <div className="relative z-10 mx-auto max-w-[1680px] space-y-3">
          <div className="glass-card h-14 animate-pulse rounded-2xl" />
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="glass-card hidden h-[480px] animate-pulse rounded-2xl lg:col-span-2 lg:block" />
            <div className="glass-card h-[340px] animate-pulse rounded-2xl lg:col-span-7 lg:h-[480px]" />
            <div className="glass-card h-[220px] animate-pulse rounded-2xl lg:col-span-3 lg:h-[480px]" />
          </div>
          <p className="text-center text-xs font-semibold text-[var(--ink-secondary)]">
            Оновлюємо ціни та курс НБУ…
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen pb-24 lg:pb-10">
      <TopographicBackdrop />

      <div ref={headerWrapperRef} className="sticky top-0 z-30">
      <HeaderControls
        currencyMode={currencyMode}
        onCurrencyModeChange={setCurrencyMode}
        baseYear={baseYear}
        onBaseYearChange={setBaseYear}
        baseRates={dataset.meta.base_rates}
        marketLayer={marketLayer}
        onMarketLayerChange={handleMarketLayerChange}
        scaleMode={scaleMode}
        onScaleModeChange={setScaleMode}
        unitMode={unitMode}
        onUnitModeChange={setUnitMode}
        useRealCpi={useRealCpi}
        onUseRealCpiChange={setUseRealCpi}
        vatRate={vatRate}
        onVatRateChange={setVatRate}
        saleBasis={saleBasis}
        onSaleBasisChange={setSaleBasis}
        paymentForm={paymentForm}
        onPaymentFormChange={setPaymentForm}
        f2DiscountPct={farmParams.f2DiscountPct}
        logisticsUah={farmParams.logisticsUah}
        customUsdRate={activeCustomUsdRate}
        largeText={largeText}
        onToggleLargeText={() => setLargeText((v) => !v)}
        startDate={startDate}
        endDate={endDate}
        maxDate={maxDate}
        onRangeChange={handleRangeChange}
        fxEndDate={dataset.meta.fx_end_date}
        latestUsdRate={latestUsdRate}
        activeFilterCount={activeFilterCount}
        filtersOpen={headerFiltersOpen}
        onToggleFiltersOpen={() => setHeaderFiltersOpen((v) => !v)}
        onOpenMobileFilters={() => setFiltersSheetOpen(true)}
        onExportCsv={handleExportCsv}
        onExportPng={handleExportPng}
        theme={theme}
        onToggleTheme={handleToggleTheme}
      />
      </div>

      <main
        style={{ '--header-h': `${headerHeightPx}px` } as React.CSSProperties}
        className="relative mx-auto max-w-[1680px] px-3 pt-3 sm:px-4 sm:pt-4"
      >
        {/* UNIFIED SINGLE-MOUNT WORKSPACE */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:gap-4">
          <div
            style={{ top: `${headerHeightPx + 12}px` }}
            className={`${
              mobileTab === 'crops'
                ? cropsSidebarOpen
                  ? 'block'
                  : 'block lg:hidden'
                : cropsSidebarOpen
                  ? 'hidden lg:block'
                  : 'hidden'
            } lg:sticky lg:w-[278px] lg:shrink-0 xl:w-[294px]`}
          >
            <CropSelectorSidebar
              layerSeries={layerSeries}
              colorMap={colorMap}
              selectedIds={selectedIds}
              visibleSelectedCount={selectedSeries.length}
              marketLayer={marketLayer}
              onMarketLayerChange={handleMarketLayerChange}
              onToggleSeries={handleToggleSeries}
              onResetDefaults={handleResetDefaults}
              onOpenCsvImport={() => setCsvModalOpen(true)}
              currencyMode={currencyMode}
              baseUsdRate={baseUsdRate}
              unitMode={unitMode}
              cpiMap={cpiMap}
              useRealCpi={useRealCpi}
              latestCpiIndex={latestCpiIndex}
              vatRate={vatRate}
              customUsdRate={activeCustomUsdRate}
              saleBasis={saleBasis}
              logisticsUah={farmParams.logisticsUah}
              paymentForm={paymentForm}
              f2DiscountPct={farmParams.f2DiscountPct}
              onDoneMobile={() => setMobileTab('chart')}
              onCollapseDesktop={() => setCropsSidebarOpen(false)}
            />
          </div>

          {!cropsSidebarOpen && (
            <div
              style={{ top: `${headerHeightPx + 12}px` }}
              className="atlas-rail-in hidden lg:sticky lg:flex lg:shrink-0"
            >
              <button
                type="button"
                data-testid="expand-crops-sidebar-btn"
                onClick={() => setCropsSidebarOpen(true)}
                aria-label="Показати панель культур"
                title={`Показати панель культур (${selectedSeries.length} із ${layerSeries.length})`}
                className="glass-card glass-key flex w-11 flex-col items-center gap-2.5 rounded-2xl px-1.5 py-3 text-xs font-bold text-[var(--ink-primary)]"
              >
                <PanelLeftOpen className="h-4 w-4 shrink-0 text-[var(--accent-gold)]" />
                <span className="rounded-full bg-[var(--gold-tint)] px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-[var(--gold-ink)]">
                  {selectedSeries.length}/{layerSeries.length}
                </span>
                <span className="rotate-180 text-[11px] font-bold tracking-wide text-[var(--ink-secondary)] [writing-mode:vertical-rl]">
                  Культури
                </span>
              </button>
            </div>
          )}

          <div
            ref={desktopChartSectionRef}
            className={mobileTab === 'chart' ? 'min-w-0 flex-1' : 'hidden min-w-0 flex-1 lg:block'}
          >
            <MainPriceChart
              ref={mainChartRef}
              selectedSeries={selectedSeries}
              colorMap={colorMap}
              focusedSeriesId={focusedSeriesId}
              onToggleFocus={handleToggleFocus}
              onRemoveSeries={handleRemoveSeries}
              onResetDefaults={handleResetDefaults}
              onOpenCropsPicker={handleOpenCropsPicker}
              events={allEvents}
              showEvents={showEvents}
              onToggleEvents={handleToggleEvents}
              eventDensity={eventDensity}
              onEventDensityChange={setEventDensity}
              activeEventCategories={activeEventCategories}
              onToggleEventCategory={handleToggleEventCategory}
              selectedEventId={selectedEventId}
              onSelectEvent={handleSelectEventFromChart}
              startDate={startDate}
              endDate={endDate}
              maxDate={maxDate}
              onRangeChange={handleRangeChange}
              currencyMode={currencyMode}
              baseYear={baseYear}
              baseUsdRate={baseUsdRate}
              unitMode={unitMode}
              scaleMode={scaleMode}
              commonAnchorDate={commonAnchorDate}
              cpiMap={cpiMap}
              useRealCpi={useRealCpi}
              latestCpiIndex={latestCpiIndex}
              vatRate={vatRate}
              saleBasis={saleBasis}
              paymentForm={paymentForm}
              farmParams={farmParams}
              chartViewMode={chartViewMode}
              onChartViewModeChange={setChartViewMode}
              onToggleBreakevenLine={handleToggleBreakevenLine}
              primaryFarmSeries={primaryFarmSeries}
              farmEconomics={farmEconomics}
              portSpreadResult={portSpreadResult}
              fxDaily={dataset.fx_daily}
              hoveredDate={hoveredDate}
              pinnedDate={pinnedDate}
              onHoverDate={setHoveredDate}
              onPinDate={setPinnedDate}
              onCalculateFromDate={handleCalculateFromDate}
              theme={theme}
            />
          </div>

          <div
            style={{ top: `${headerHeightPx + 12}px` }}
            className={`${
              mobileTab === 'chart'
                ? 'w-full'
                : 'hidden w-full lg:block'
            } lg:sticky lg:w-[318px] lg:shrink-0`}
          >
            <FxContextPanel
              fxDaily={dataset.fx_daily}
              baseRates={dataset.meta.base_rates}
              baseYear={baseYear}
              currencyMode={currencyMode}
              unitMode={unitMode}
              startDate={startDate}
              endDate={endDate}
              hoveredDate={hoveredDate}
              pinnedDate={pinnedDate}
              selectedSeries={selectedSeries}
              colorMap={colorMap}
              events={allEvents}
              cpiMap={cpiMap}
              useRealCpi={useRealCpi}
              latestCpiIndex={latestCpiIndex}
              vatRate={vatRate}
              customUsdRate={activeCustomUsdRate}
              saleBasis={saleBasis}
              logisticsUah={farmParams.logisticsUah}
              paymentForm={paymentForm}
              f2DiscountPct={farmParams.f2DiscountPct}
              onSelectEvent={handleSelectEventAndScroll}
              theme={theme}
            />
          </div>
        </div>

        <div
          ref={analyticsSectionRef}
          className={
            mobileTab === 'analytics' || mobileTab === 'calculator'
              ? 'block scroll-mt-24'
              : 'hidden scroll-mt-24 lg:block'
          }
        >
          <AnalyticsTabs
            dataset={dataset}
            allEvents={allEvents}
            onAddCustomEvent={handleAddCustomEvent}
            onDeleteCustomEvent={handleDeleteCustomEvent}
            allSeries={allSeries}
            hiddenSeriesIds={hiddenSeriesIds}
            onToggleHideSeries={handleToggleHideSeries}
            onRestoreHiddenSeries={handleRestoreHiddenSeries}
            onDeleteCustomSeries={handleDeleteCustomSeries}
            onOpenCsvImport={() => setCsvModalOpen(true)}
            selectedSeries={selectedSeries}
            colorMap={colorMap}
            activeTab={activeTab}
            onTabChange={setActiveTab}
            selectedEventId={selectedEventId}
            onSelectEvent={handleSelectEvent}
            onJumpToEventOnChart={handleJumpToEventOnChart}
            currencyMode={currencyMode}
            baseYear={baseYear}
            baseUsdRate={baseUsdRate}
            unitMode={unitMode}
            startDate={startDate}
            endDate={endDate}
            maxDate={maxDate}
            cpiMap={cpiMap}
            useRealCpi={useRealCpi}
            latestCpiIndex={latestCpiIndex}
            vatRate={vatRate}
            saleBasis={saleBasis}
            paymentForm={paymentForm}
            onPaymentFormChange={setPaymentForm}
            farmParams={farmParams}
            onFarmParamsChange={setFarmParams}
            farmEconomics={farmEconomics}
            primaryFarmSeries={primaryFarmSeries}
            onFocusFarmSeries={handleFocusFarmSeries}
            onShowProfitChart={handleShowProfitChart}
            calcPrefill={calcPrefill}
            mobileViewMode={mobileTab === 'calculator' ? 'calculator' : 'analytics'}
            theme={theme}
          />
        </div>
      </main>

      <MobileBottomNav
        activeTab={mobileTab}
        onChange={handleMobileTabChange}
        selectedCount={selectedSeries.length}
      />

      <FiltersBottomSheet
        isOpen={filtersSheetOpen}
        onClose={() => setFiltersSheetOpen(false)}
        marketLayer={marketLayer}
        onMarketLayerChange={handleMarketLayerChange}
        scaleMode={scaleMode}
        onScaleModeChange={setScaleMode}
        commonAnchorDate={commonAnchorDate}
        unitMode={unitMode}
        onUnitModeChange={setUnitMode}
        currencyMode={currencyMode}
        onCurrencyModeChange={setCurrencyMode}
        useRealCpi={useRealCpi}
        onUseRealCpiChange={setUseRealCpi}
        vatRate={vatRate}
        onVatRateChange={setVatRate}
        saleBasis={saleBasis}
        onSaleBasisChange={setSaleBasis}
        paymentForm={paymentForm}
        onPaymentFormChange={setPaymentForm}
        f2DiscountPct={farmParams.f2DiscountPct}
        largeText={largeText}
        onToggleLargeText={() => setLargeText((v) => !v)}
        baseYear={baseYear}
        onBaseYearChange={setBaseYear}
        baseRates={dataset.meta.base_rates}
        startDate={startDate}
        endDate={endDate}
        maxDate={maxDate}
        onRangeChange={handleRangeChange}
        showEvents={showEvents}
        onToggleEvents={() => setShowEvents((v) => !v)}
        eventDensity={eventDensity}
        onEventDensityChange={setEventDensity}
        activeEventCategories={activeEventCategories}
        onToggleEventCategory={handleToggleEventCategory}
        majorEventsCount={majorEventsCount}
        totalEventsCount={allEvents.length}
        onResetFilters={handleResetFilters}
        onExportCsv={handleExportCsv}
        onExportPng={handleExportPng}
        onOpenCsvImport={() => setCsvModalOpen(true)}
        theme={theme}
      />

      <CsvImportModal
        isOpen={csvModalOpen}
        onClose={() => setCsvModalOpen(false)}
        fxDaily={dataset.fx_daily}
        maxDate={maxDate}
        onImport={handleImportCustomCsv}
      />
    </div>
  );
}

export default App;
