export type CurrencyMode = 'usd' | 'eur' | 'uah' | 'uah_fixed';
export type MarketLayer = 'ua' | 'global' | 'both';
export type UnitMode = 'tonne' | 'kg';
export type ChartScaleMode = 'absolute' | 'indexed';
export type VatRate = number;
export type SaleBasisMode = 'exw' | 'cpt';
export type PaymentFormMode = 'f1' | 'f2';
export type MainChartViewMode = 'prices' | 'profit' | 'spread' | 'grid';

export interface FarmCalcParams {
  areaHa: number;
  yieldPerHa: number;
  costPerHaUah: number;
  logisticsUah: number;
  scaleCostByCpi: boolean;
  useCustomUsd: boolean;
  customUsdRate: number;
  showBreakevenLine: boolean;
  targetPriceUah: number | null;
  soldPct: number;
  storageMonths: number;
  storageCostPerTonneMonth: number;
  f2DiscountPct: number;
}

export type EventCategory =
  | 'war_logistics'
  | 'trade_policy'
  | 'fx_macro'
  | 'weather_harvest';

export type CropCategory = 'grains' | 'oilseeds' | 'vegetables' | 'processing';

/** Compact tuple: [dateISO, usd_per_t, eur_per_t, uah_per_t] (nulls mark explicit data gaps) */
export type PricePointTuple = [string, number | null, number | null, number | null];

/** Compact tuple: [dateISO, usd_uah, eur_uah] */
export type FxDailyTuple = [string, number, number];

export interface CpiMonthEntry {
  month: string;
  raw: number;
  index_2021: number;
}

export interface AgroEvent {
  id: string;
  date: string;
  end_date?: string;
  is_major?: boolean;
  title_uk: string;
  short_title_uk?: string;
  is_custom?: boolean;
  category: EventCategory;
  impact_uk: string;
  crops: string[];
  source_label: string;
}

export interface CropSeries {
  id: string;
  crop_group: string;
  crop_group_uk: string;
  category: CropCategory;
  name_uk: string;
  short_uk: string;
  market_layer: 'ua' | 'global' | 'custom';
  also_show_in_ua: boolean;
  basis: string;
  basis_badge: string;
  native_currency: 'USD' | 'EUR' | 'UAH';
  native_unit: string;
  kg_factor: number;
  unit_label_small: string;
  frequency: 'weekly' | 'monthly' | 'custom';
  color: string;
  default_active: boolean;
  source_name: string;
  source_url: string;
  coverage_start: string;
  coverage_end: string;
  point_count: number;
  gap_count: number;
  points: PricePointTuple[];
}

export interface BaseRateEntry {
  usd_uah: number;
  eur_uah: number;
}

export interface AgroDataset {
  meta: {
    generated_at: string;
    date_start: string;
    date_end: string;
    fx_end_date: string;
    cpi_end_month: string;
    base_rates: Record<string, BaseRateEntry>;
    default_base_year: string;
  };
  fx_daily: FxDailyTuple[];
  cpi_monthly: CpiMonthEntry[];
  events: AgroEvent[];
  series: CropSeries[];
}

export type AnalyticsTabId =
  | 'events'
  | 'seasonality'
  | 'spreads'
  | 'calculator'
  | 'audit';
