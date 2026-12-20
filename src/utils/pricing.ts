import type {
  ChartScaleMode,
  CpiMonthEntry,
  CropSeries,
  CurrencyMode,
  FarmCalcParams,
  FxDailyTuple,
  PaymentFormMode,
  PricePointTuple,
  SaleBasisMode,
  UnitMode,
  VatRate,
} from '../types/agro';

export function buildCpiMap(cpiList: CpiMonthEntry[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const row of cpiList) {
    m.set(row.month, row.index_2021);
  }
  return m;
}

export function lookupCpiIndex(
  dateIso: string,
  cpiMap: Map<string, number>,
  latestCpiIndex: number,
): number {
  const monthKey = dateIso.slice(0, 7);
  const direct = cpiMap.get(monthKey);
  if (direct !== undefined) return direct;

  let earliestKey: string | null = null;
  for (const k of cpiMap.keys()) {
    if (earliestKey === null || k < earliestKey) earliestKey = k;
  }
  if (earliestKey !== null && monthKey < earliestKey) {
    return cpiMap.get(earliestKey) ?? latestCpiIndex;
  }

  const [yStr, mStr] = monthKey.split('-');
  let y = Number(yStr);
  let m = Number(mStr);
  for (let i = 0; i < 6; i += 1) {
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
    const key = `${y}-${String(m).padStart(2, '0')}`;
    const found = cpiMap.get(key);
    if (found !== undefined) return found;
  }
  return latestCpiIndex;
}

export function isUaPortSeries(seriesId: string): boolean {
  return seriesId.endsWith('_ua_fob');
}

export function isUaGrainExwSeries(seriesId: string): boolean {
  return seriesId === 'wheat_ua_exw' || seriesId === 'wheat_flour_ua_exw' || seriesId.endsWith('_ua_exw');
}

export function getBasisAdjustmentUah(
  seriesId: string,
  saleBasis: SaleBasisMode,
  logisticsUah: number,
): number {
  if (logisticsUah <= 0 || !seriesId) return 0;
  if (saleBasis === 'exw' && isUaPortSeries(seriesId)) {
    return -logisticsUah;
  }
  if (saleBasis === 'cpt' && isUaGrainExwSeries(seriesId)) {
    return logisticsUah;
  }
  return 0;
}

/**
 * Unrounded price computation used internally before downstream ratio/percentage math
 * so kg/tonne conversions never introduce rounding drift into dimensionless metrics.
 * CPI deflation applies ONLY to nominal historical UAH (`mode === 'uah'`), never `uah_fixed`.
 */
export function computeRawPrice(
  point: PricePointTuple,
  mode: CurrencyMode,
  baseUsdRate: number,
  unitMode: UnitMode,
  kgFactor: number,
  cpiMap: Map<string, number>,
  useRealCpi: boolean,
  latestCpiIndex = 100,
  vatRate: VatRate = 0,
  customUsdRate: number | null = null,
  saleBasis: SaleBasisMode = 'exw',
  seriesId = '',
  logisticsUah = 0,
  paymentForm: PaymentFormMode = 'f1',
  f2DiscountPct = 17,
): number | null {
  const [dateIso, usd, eur, uah] = point;
  if (usd === null || eur === null || uah === null) return null;

  const fxUsd = usd > 0 ? uah / usd : baseUsdRate;
  const fxEur = eur > 0 ? uah / eur : fxUsd;
  const effUsdRate =
    customUsdRate !== null && customUsdRate > 0 ? customUsdRate : fxUsd;

  let val: number;
  if (mode === 'usd') {
    val = usd;
  } else if (mode === 'eur') {
    val = eur;
  } else if (mode === 'uah') {
    val =
      customUsdRate !== null && customUsdRate > 0 ? usd * customUsdRate : uah;
  } else {
    val = usd * baseUsdRate;
  }

  const basisAdjUah = getBasisAdjustmentUah(seriesId, saleBasis, logisticsUah);
  if (basisAdjUah !== 0) {
    if (mode === 'uah') {
      val += basisAdjUah;
    } else if (mode === 'usd') {
      val += effUsdRate > 0 ? basisAdjUah / effUsdRate : 0;
    } else if (mode === 'eur') {
      val += fxEur > 0 ? basisAdjUah / fxEur : 0;
    } else {
      val += effUsdRate > 0 ? (basisAdjUah / effUsdRate) * baseUsdRate : 0;
    }
    val = Math.max(0, val);
  }

  const safeVat = Math.max(0, Math.min(100, vatRate));
  if (safeVat > 0) {
    val = val * (1 + safeVat / 100);
  }

  if (paymentForm === 'f2') {
    const safeDisc = Math.max(0, Math.min(50, f2DiscountPct));
    val = val * (1 - safeDisc / 100);
  }

  if (useRealCpi && mode === 'uah') {
    const idx = lookupCpiIndex(dateIso, cpiMap, latestCpiIndex);
    if (idx > 0) {
      val = val * (100 / idx);
    }
  }

  if (unitMode === 'kg') {
    val = val * kgFactor;
  }

  return val;
}

export function computeDisplayPrice(
  point: PricePointTuple,
  mode: CurrencyMode,
  baseUsdRate: number,
  unitMode: UnitMode,
  kgFactor: number,
  cpiMap: Map<string, number>,
  useRealCpi: boolean,
  latestCpiIndex = 100,
  vatRate: VatRate = 0,
  customUsdRate: number | null = null,
  saleBasis: SaleBasisMode = 'exw',
  seriesId = '',
  logisticsUah = 0,
  paymentForm: PaymentFormMode = 'f1',
  f2DiscountPct = 17,
): number | null {
  const raw = computeRawPrice(
    point,
    mode,
    baseUsdRate,
    unitMode,
    kgFactor,
    cpiMap,
    useRealCpi,
    latestCpiIndex,
    vatRate,
    customUsdRate,
    saleBasis,
    seriesId,
    logisticsUah,
    paymentForm,
    f2DiscountPct,
  );
  return raw === null ? null : Math.round(raw * 100) / 100;
}

export function getCurrencySymbol(mode: CurrencyMode): string {
  if (mode === 'usd') return '$';
  if (mode === 'eur') return '€';
  return '₴';
}

export function formatPrice(
  value: number | null,
  mode: CurrencyMode,
  unitMode: UnitMode,
  scaleMode: ChartScaleMode = 'absolute',
  smallUnitLabel = 'кг',
): string {
  if (value === null || Number.isNaN(value)) return '—';
  if (scaleMode === 'indexed') {
    return `${value.toFixed(1)}%`;
  }
  const sym = getCurrencySymbol(mode);
  const decimals = unitMode === 'kg' ? 2 : 0;
  const formatted = value.toLocaleString('uk-UA', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  const unitSuffix = unitMode === 'kg' ? `/${smallUnitLabel}` : '/т';
  return `${sym}${formatted}${unitSuffix}`;
}

export function daysBetween(d1: string, d2: string): number {
  const t1 = Date.parse(`${d1}T00:00:00Z`);
  const t2 = Date.parse(`${d2}T00:00:00Z`);
  return Math.round((t2 - t1) / 86400000);
}

/**
 * Find nearest non-null point within [minOffsetDays, maxOffsetDays] relative to targetDate,
 * refusing any candidate separated from targetDate by an explicit null gap marker.
 */
export function findNearestWithoutCrossingGap(
  points: PricePointTuple[],
  targetDate: string,
  minOffsetDays = -14,
  maxOffsetDays = 7,
): PricePointTuple | null {
  let best: PricePointTuple | null = null;
  let bestAbs = Infinity;

  for (let i = 0; i < points.length; i += 1) {
    const pt = points[i];
    if (pt[1] === null) continue;
    const diff = daysBetween(targetDate, pt[0]);
    if (diff < minOffsetDays || diff > maxOffsetDays) continue;

    const loDate = pt[0] < targetDate ? pt[0] : targetDate;
    const hiDate = pt[0] < targetDate ? targetDate : pt[0];
    let crossesGap = false;
    for (let k = 0; k < points.length; k += 1) {
      if (points[k][1] === null && points[k][0] > loDate && points[k][0] < hiDate) {
        crossesGap = true;
        break;
      }
    }
    if (crossesGap) continue;

    const absDiff = Math.abs(diff);
    if (absDiff < bestAbs) {
      bestAbs = absDiff;
      best = pt;
    }
  }
  return best;
}

export function findNearestPoint(
  points: PricePointTuple[],
  targetDate: string,
  minOffsetDays = -14,
  maxOffsetDays = 7,
): PricePointTuple | null {
  return findNearestWithoutCrossingGap(points, targetDate, minOffsetDays, maxOffsetDays);
}

export function findLatestPointInRange(
  points: PricePointTuple[],
  startDate: string,
  endDate: string,
): PricePointTuple | null {
  for (let i = points.length - 1; i >= 0; i -= 1) {
    const pt = points[i];
    if (pt[1] !== null && pt[0] >= startDate && pt[0] <= endDate) {
      return pt;
    }
  }
  return null;
}

/**
 * Find the earliest date at which ALL active series have started (common overlap start),
 * so Index = 100% aligns every crop to the exact same calendar baseline when possible.
 */
export function findCommonAnchorDate(
  seriesList: CropSeries[],
  startDate: string,
  endDate: string,
): string | undefined {
  if (seriesList.length <= 1) return undefined;
  let maxFirst = '';
  let minLast = '9999-99-99';

  for (const s of seriesList) {
    const nonNull = s.points.filter(
      (p) => p[1] !== null && p[0] >= startDate && p[0] <= endDate,
    );
    if (nonNull.length === 0) continue;
    const first = nonNull[0][0];
    const last = nonNull[nonNull.length - 1][0];
    if (first > maxFirst) maxFirst = first;
    if (last < minLast) minLast = last;
  }

  if (!maxFirst || maxFirst > minLast) return undefined;
  return maxFirst;
}

export interface ComputedPoint {
  date: string;
  value: number | null;
}

export function computeSeriesValues(
  series: CropSeries,
  startDate: string,
  endDate: string,
  mode: CurrencyMode,
  baseUsdRate: number,
  unitMode: UnitMode,
  scaleMode: ChartScaleMode,
  cpiMap: Map<string, number>,
  useRealCpi: boolean,
  latestCpiIndex = 100,
  commonAnchorDate?: string,
  vatRate: VatRate = 0,
  customUsdRate: number | null = null,
  saleBasis: SaleBasisMode = 'exw',
  logisticsUah = 0,
  paymentForm: PaymentFormMode = 'f1',
  f2DiscountPct = 17,
): ComputedPoint[] {
  const filtered = series.points.filter(([d]) => d >= startDate && d <= endDate);

  if (scaleMode === 'absolute') {
    return filtered.map((pt) => ({
      date: pt[0],
      value: computeDisplayPrice(
        pt,
        mode,
        baseUsdRate,
        unitMode,
        series.kg_factor,
        cpiMap,
        useRealCpi,
        latestCpiIndex,
        vatRate,
        customUsdRate,
        saleBasis,
        series.id,
        logisticsUah,
        paymentForm,
        f2DiscountPct,
      ),
    }));
  }

  // Compute Index = 100% using unrounded per-tonne values so unitMode never alters %
  const rawPerTonne = filtered.map((pt) => ({
    date: pt[0],
    raw: computeRawPrice(
      pt,
      mode,
      baseUsdRate,
      'tonne',
      series.kg_factor,
      cpiMap,
      useRealCpi,
      latestCpiIndex,
      vatRate,
      customUsdRate,
      saleBasis,
      series.id,
      logisticsUah,
      paymentForm,
      f2DiscountPct,
    ),
  }));

  let anchorPoint: { date: string; raw: number | null } | undefined;
  if (commonAnchorDate) {
    anchorPoint =
      rawPerTonne.find((p) => p.date >= commonAnchorDate && p.raw !== null && p.raw > 0) ??
      rawPerTonne.find((p) => p.raw !== null && p.raw > 0);
  } else {
    anchorPoint = rawPerTonne.find((p) => p.raw !== null && p.raw > 0);
  }

  if (!anchorPoint || anchorPoint.raw === null) {
    return rawPerTonne.map((p) => ({ date: p.date, value: null }));
  }

  const baseVal = anchorPoint.raw;
  return rawPerTonne.map((p) => ({
    date: p.date,
    value: p.raw === null ? null : Math.round((p.raw / baseVal) * 10000) / 100,
  }));
}

export interface EventImpactRow {
  seriesId: string;
  shortName: string;
  basisBadge: string;
  smallUnitLabel: string;
  frequency: CropSeries['frequency'];
  color: string;
  preDate: string | null;
  preValue: number | null;
  delta7d: number | null;
  delta30d: number | null;
  delta60d: number | null;
}

function addDays(dateIso: string, days: number): string {
  const d = new Date(`${dateIso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function computeEventImpact(
  seriesList: CropSeries[],
  eventDate: string,
  mode: CurrencyMode,
  baseUsdRate: number,
  unitMode: UnitMode,
  cpiMap: Map<string, number>,
  useRealCpi: boolean,
  latestCpiIndex = 100,
  paymentForm: PaymentFormMode = 'f1',
  f2DiscountPct = 17,
  vatRate: VatRate = 0,
  customUsdRate: number | null = null,
  saleBasis: SaleBasisMode = 'exw',
  logisticsUah = 0,
): EventImpactRow[] {
  return seriesList.map((s) => {
    const prePt = findNearestWithoutCrossingGap(s.points, eventDate, -35, 0);

    // Detect historical monthly cadence even on mixed-cadence series (e.g. wheat_ua_exw 2019-2022)
    // unless post-event points already transitioned to weekly cadence (< 20d apart).
    let effectiveFrequency: CropSeries['frequency'] = s.frequency;
    if (s.frequency === 'weekly' && prePt) {
      let prevValidDate: string | null = null;
      let nextValidAfterPre: string | null = null;
      let secondValidAfterPre: string | null = null;
      for (let i = 0; i < s.points.length; i += 1) {
        const pt = s.points[i];
        if (pt[1] === null) continue;
        if (pt[0] < prePt[0]) prevValidDate = pt[0];
        if (pt[0] > prePt[0]) {
          if (nextValidAfterPre === null) nextValidAfterPre = pt[0];
          else if (secondValidAfterPre === null) secondValidAfterPre = pt[0];
        }
      }
      const preGapDays = prevValidDate ? daysBetween(prevValidDate, prePt[0]) : 0;
      const postPreDays = nextValidAfterPre ? daysBetween(prePt[0], nextValidAfterPre) : 0;
      const postPostDays =
        nextValidAfterPre && secondValidAfterPre
          ? daysBetween(nextValidAfterPre, secondValidAfterPre)
          : postPreDays;
      const hasNullBeforePrev =
        prevValidDate !== null &&
        s.points.some((p) => p[1] === null && p[0] > prevValidDate! && p[0] < prePt[0]);
      const hasNullBeforeNext =
        nextValidAfterPre !== null &&
        s.points.some((p) => p[1] === null && p[0] > prePt[0] && p[0] < nextValidAfterPre!);
      const postStillMonthly = postPostDays >= 20;
      if (
        postStillMonthly &&
        ((preGapDays >= 20 && !hasNullBeforePrev) ||
          (postPreDays >= 20 && !hasNullBeforeNext))
      ) {
        effectiveFrequency = 'monthly';
      }
    }

    const effCustomUsd = mode === 'uah' ? customUsdRate : null;

    const rawPerTonne = (pt: PricePointTuple | null): number | null =>
      pt
        ? computeRawPrice(
            pt,
            mode,
            baseUsdRate,
            'tonne',
            s.kg_factor,
            cpiMap,
            useRealCpi,
            latestCpiIndex,
            vatRate,
            effCustomUsd,
            saleBasis,
            s.id,
            logisticsUah,
            paymentForm,
            f2DiscountPct,
          )
        : null;

    const preRaw = rawPerTonne(prePt);
    const preDisplay = prePt
      ? computeDisplayPrice(
          prePt,
          mode,
          baseUsdRate,
          unitMode,
          s.kg_factor,
          cpiMap,
          useRealCpi,
          latestCpiIndex,
          vatRate,
          effCustomUsd,
          saleBasis,
          s.id,
          logisticsUah,
          paymentForm,
          f2DiscountPct,
        )
      : null;

    const pctAt = (daysAfter: number, minOff: number, maxOff: number): number | null => {
      if (preRaw === null || preRaw === 0 || !prePt) return null;
      const anchorBase = effectiveFrequency === 'monthly' && daysAfter >= 30 ? prePt[0] : eventDate;
      const target = addDays(anchorBase, daysAfter);
      const postPt = findNearestWithoutCrossingGap(s.points, target, minOff, maxOff);
      if (!postPt || postPt[0] <= eventDate) return null;
      const crossesGap = s.points.some(
        (p) => p[1] === null && p[0] > prePt[0] && p[0] < postPt[0],
      );
      if (crossesGap) return null;
      const postRaw = rawPerTonne(postPt);
      if (postRaw === null) return null;
      return Math.round(((postRaw - preRaw) / preRaw) * 1000) / 10;
    };

    return {
      seriesId: s.id,
      shortName: s.short_uk,
      basisBadge: s.basis_badge,
      smallUnitLabel: s.unit_label_small,
      frequency: effectiveFrequency,
      color: s.color,
      preDate: prePt ? prePt[0] : null,
      preValue: preDisplay,
      delta7d: effectiveFrequency === 'monthly' ? null : pctAt(7, -3, 7),
      delta30d:
        effectiveFrequency === 'monthly'
          ? pctAt(30, -15, 16)
          : pctAt(30, -10, 15),
      delta60d:
        effectiveFrequency === 'monthly'
          ? pctAt(61, -16, 16)
          : pctAt(60, -12, 20),
    };
  });
}

export interface FxLookupResult {
  date: string;
  usd_uah: number;
  eur_uah: number;
}

export function lookupFxNearest(
  fxDaily: FxDailyTuple[],
  targetDate: string,
): FxLookupResult | null {
  if (fxDaily.length === 0) return null;
  let lo = 0;
  let hi = fxDaily.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const d = fxDaily[mid][0];
    if (d === targetDate) {
      return { date: d, usd_uah: fxDaily[mid][1], eur_uah: fxDaily[mid][2] };
    }
    if (d < targetDate) lo = mid + 1;
    else hi = mid - 1;
  }
  const idx = Math.max(0, Math.min(fxDaily.length - 1, hi));
  return {
    date: fxDaily[idx][0],
    usd_uah: fxDaily[idx][1],
    eur_uah: fxDaily[idx][2],
  };
}

export interface SeasonalityResult {
  years: string[];
  completeYearsUsed: string[];
  byYear: Record<string, (number | null)[]>;
  average: (number | null)[];
  peakMonthIdx: number | null;
  troughMonthIdx: number | null;
}

export function computeSeasonality(
  series: CropSeries,
  mode: CurrencyMode,
  baseUsdRate: number,
  unitMode: UnitMode,
  cpiMap: Map<string, number>,
  useRealCpi: boolean,
  latestCpiIndex = 100,
  vatRate: VatRate = 0,
  customUsdRate: number | null = null,
  saleBasis: SaleBasisMode = 'exw',
  logisticsUah = 0,
  includedYears?: string[],
  paymentForm: PaymentFormMode = 'f1',
  f2DiscountPct = 17,
  onlyCompleteForAvg = false,
): SeasonalityResult {
  const bucketsRaw: Record<string, Record<number, number[]>> = {};
  for (const pt of series.points) {
    const raw = computeRawPrice(
      pt,
      mode,
      baseUsdRate,
      'tonne',
      series.kg_factor,
      cpiMap,
      useRealCpi,
      latestCpiIndex,
      vatRate,
      customUsdRate,
      saleBasis,
      series.id,
      logisticsUah,
      paymentForm,
      f2DiscountPct,
    );
    if (raw === null) continue;
    const year = pt[0].slice(0, 4);
    const monthIdx = Number(pt[0].slice(5, 7)) - 1;
    if (Number.isNaN(monthIdx) || monthIdx < 0 || monthIdx > 11) continue;
    bucketsRaw[year] ??= {};
    bucketsRaw[year][monthIdx] ??= [];
    bucketsRaw[year][monthIdx].push(raw);
  }

  const years = Object.keys(bucketsRaw).sort();
  const unitMult = unitMode === 'kg' ? series.kg_factor : 1;
  const round2 = (v: number) => Math.round(v * 100) / 100;

  const byYearRaw: Record<string, (number | null)[]> = {};
  const byYear: Record<string, (number | null)[]> = {};
  for (const y of years) {
    byYearRaw[y] = Array.from({ length: 12 }, (_, m) => {
      const arr = bucketsRaw[y][m];
      if (!arr || arr.length === 0) return null;
      return arr.reduce((a, b) => a + b, 0) / arr.length;
    });
    byYear[y] = byYearRaw[y].map((v) => (v === null ? null : round2(v * unitMult)));
  }

  const full12 = years.filter((y) => Object.keys(bucketsRaw[y]).length === 12);
  const nearFull = years.filter((y) => Object.keys(bucketsRaw[y]).length >= 11);
  let avgYears: string[];
  if (includedYears !== undefined) {
    const selectedValid = includedYears.filter((y) => years.includes(y));
    if (onlyCompleteForAvg) {
      const selectedFull = selectedValid.filter((y) => full12.includes(y));
      avgYears = selectedFull.length > 0 ? selectedFull : selectedValid;
    } else {
      avgYears = selectedValid;
    }
  } else {
    avgYears = full12.length > 0 ? full12 : nearFull.length > 0 ? nearFull : years;
  }

  const averageRaw: (number | null)[] = Array.from({ length: 12 }, (_, m) => {
    const vals = avgYears.map((y) => byYearRaw[y][m]).filter((v): v is number => v !== null);
    if (vals.length === 0) return null;
    return vals.reduce((a, b) => a + b, 0) / vals.length;
  });
  const average = averageRaw.map((v) => (v === null ? null : round2(v * unitMult)));

  let peakMonthIdx: number | null = null;
  let troughMonthIdx: number | null = null;
  let maxV = -Infinity;
  let minV = Infinity;
  averageRaw.forEach((v, i) => {
    if (v === null) return;
    if (v > maxV) {
      maxV = v;
      peakMonthIdx = i;
    }
    if (v < minV) {
      minV = v;
      troughMonthIdx = i;
    }
  });

  return {
    years,
    completeYearsUsed: avgYears,
    byYear,
    average,
    peakMonthIdx,
    troughMonthIdx,
  };
}

export interface RatioPoint {
  date: string;
  ratio: number | null;
  spread: number | null;
  valA: number | null;
  valB: number | null;
}

export function computeRatioSeries(
  seriesA: CropSeries,
  seriesB: CropSeries,
  startDate: string,
  endDate: string,
  mode: CurrencyMode,
  baseUsdRate: number,
  unitMode: UnitMode,
  cpiMap: Map<string, number>,
  useRealCpi: boolean,
  latestCpiIndex = 100,
  vatRate: VatRate = 0,
  customUsdRate: number | null = null,
  saleBasis: SaleBasisMode = 'exw',
  logisticsUah = 0,
  paymentForm: PaymentFormMode = 'f1',
  f2DiscountPct = 17,
): { points: RatioPoint[]; avgRatio: number | null; avgSpread: number | null } {
  const pts: RatioPoint[] = [];
  const validRatios: number[] = [];
  const validSpreads: number[] = [];

  for (const ptA of seriesA.points) {
    if (ptA[0] < startDate || ptA[0] > endDate) continue;
    if (ptA[1] === null) {
      pts.push({ date: ptA[0], ratio: null, spread: null, valA: null, valB: null });
      continue;
    }

    const ptB = findNearestWithoutCrossingGap(seriesB.points, ptA[0], -16, 16);
    if (!ptB || ptB[1] === null || ptB[1] === 0) {
      pts.push({ date: ptA[0], ratio: null, spread: null, valA: null, valB: null });
      continue;
    }

    const ratio = Math.round((ptA[1] / ptB[1]) * 1000) / 1000;

    const unifiedFactor = unitMode === 'kg' ? 0.001 : 1;
    const vA = computeRawPrice(
      ptA,
      mode,
      baseUsdRate,
      unitMode,
      unifiedFactor,
      cpiMap,
      useRealCpi,
      latestCpiIndex,
      vatRate,
      customUsdRate,
      saleBasis,
      seriesA.id,
      logisticsUah,
      paymentForm,
      f2DiscountPct,
    );
    const vB = computeRawPrice(
      ptB,
      mode,
      baseUsdRate,
      unitMode,
      unifiedFactor,
      cpiMap,
      useRealCpi,
      latestCpiIndex,
      vatRate,
      customUsdRate,
      saleBasis,
      seriesB.id,
      logisticsUah,
      paymentForm,
      f2DiscountPct,
    );
    if (vA === null || vB === null) {
      pts.push({ date: ptA[0], ratio: null, spread: null, valA: null, valB: null });
      continue;
    }

    const spread = Math.round((vA - vB) * 100) / 100;
    pts.push({
      date: ptA[0],
      ratio,
      spread,
      valA: Math.round(vA * 100) / 100,
      valB: Math.round(vB * 100) / 100,
    });
    validRatios.push(ratio);
    validSpreads.push(spread);
  }

  if (validRatios.length === 0) {
    return { points: pts, avgRatio: null, avgSpread: null };
  }
  const avgRatio =
    Math.round((validRatios.reduce((a, b) => a + b, 0) / validRatios.length) * 1000) / 1000;
  const avgSpread =
    Math.round((validSpreads.reduce((a, b) => a + b, 0) / validSpreads.length) * 100) / 100;
  return { points: pts, avgRatio, avgSpread };
}

export interface HoldScenarioResult {
  buyDateActual: string;
  sellDateActual: string;
  tonnage: number;
  buyRevenue: { usd: number; eur: number; uah: number; uahFixed: number };
  sellRevenue: { usd: number; eur: number; uah: number; uahFixed: number };
  diffPct: { usd: number; eur: number; uah: number; uahFixed: number };
  fxGainUah: number;
  holdingMonths: number;
  storageCostUah: number;
  netDiffUahAfterStorage: number;
}

export type HoldScenarioOutcome =
  | { ok: true; data: HoldScenarioResult }
  | { ok: false; reason: string };

export interface HoldScenarioAdjustments {
  vatRate?: VatRate;
  saleBasis?: SaleBasisMode;
  logisticsUah?: number;
  paymentForm?: PaymentFormMode;
  f2DiscountPct?: number;
  customUsdRate?: number | null;
  useRealCpi?: boolean;
  cpiMap?: Map<string, number>;
  latestCpiIndex?: number;
}

export function computeHoldVsSellScenario(
  series: CropSeries,
  tonnage: number,
  buyDate: string,
  sellDate: string,
  baseUsdRate: number,
  fxDaily?: FxDailyTuple[],
  storageCostPerTonneMonth = 0,
  adjustments?: HoldScenarioAdjustments,
): HoldScenarioOutcome {
  if (!buyDate || !sellDate || buyDate > sellDate) {
    return {
      ok: false,
      reason: 'Дата продажу має бути не раніше дати збору.',
    };
  }

  const maxWindow = series.frequency === 'monthly' ? 35 : 18;
  const ptBuy = findNearestWithoutCrossingGap(series.points, buyDate, -maxWindow, maxWindow);
  const ptSell = findNearestWithoutCrossingGap(series.points, sellDate, -maxWindow, maxWindow);

  if (
    !ptBuy ||
    !ptSell ||
    ptBuy[1] === null ||
    ptSell[1] === null ||
    ptBuy[2] === null ||
    ptBuy[3] === null ||
    ptSell[2] === null ||
    ptSell[3] === null ||
    (buyDate !== sellDate && ptBuy[0] === ptSell[0])
  ) {
    return {
      ok: false,
      reason: `На одну з обраних дат немає спостережень без прогалин (покриття ряду: ${series.coverage_start}..${series.coverage_end}).`,
    };
  }

  const vatRate = adjustments?.vatRate ?? 0;
  const saleBasis = adjustments?.saleBasis ?? 'exw';
  const logisticsUah = adjustments?.logisticsUah ?? 0;
  const paymentForm = adjustments?.paymentForm ?? 'f1';
  const f2DiscountPct = adjustments?.f2DiscountPct ?? 17;
  const customUsd = adjustments?.customUsdRate ?? null;
  const useRealCpi = adjustments?.useRealCpi ?? false;
  const cpiMap = adjustments?.cpiMap ?? new Map<string, number>();
  const latestCpiIndex = adjustments?.latestCpiIndex ?? 100;

  const perModeRev = (pt: PricePointTuple, m: CurrencyMode) => {
    const raw = computeRawPrice(
      pt,
      m,
      baseUsdRate,
      'tonne',
      series.kg_factor,
      cpiMap,
      useRealCpi && m === 'uah',
      latestCpiIndex,
      vatRate,
      m === 'uah' ? customUsd : null,
      saleBasis,
      series.id,
      logisticsUah,
      paymentForm,
      f2DiscountPct,
    );
    return Math.round((raw ?? 0) * tonnage * 100) / 100;
  };

  const rev = (pt: PricePointTuple) => ({
    usd: perModeRev(pt, 'usd'),
    eur: perModeRev(pt, 'eur'),
    uah: perModeRev(pt, 'uah'),
    uahFixed: perModeRev(pt, 'uah_fixed'),
  });

  const buyRevenue = rev(ptBuy);
  const sellRevenue = rev(ptSell);
  const pct = (a: number, b: number) =>
    a === 0 ? 0 : Math.round(((b - a) / a) * 1000) / 10;

  const diffPct = {
    usd: pct(buyRevenue.usd, sellRevenue.usd),
    eur: pct(buyRevenue.eur, sellRevenue.eur),
    uah: pct(buyRevenue.uah, sellRevenue.uah),
    uahFixed: pct(buyRevenue.uahFixed, sellRevenue.uahFixed),
  };

  const rBuy =
    customUsd !== null && customUsd > 0
      ? customUsd
      : (fxDaily && lookupFxNearest(fxDaily, ptBuy[0])?.usd_uah) ||
        (ptBuy[3] as number) / (ptBuy[1] as number);
  const rSell =
    customUsd !== null && customUsd > 0
      ? customUsd
      : (fxDaily && lookupFxNearest(fxDaily, ptSell[0])?.usd_uah) ||
        (ptSell[3] as number) / (ptSell[1] as number);
  const fxGainUah = (Math.round(sellRevenue.usd * (rSell - rBuy) * 100) / 100) || 0;

  const holdingDays = Math.max(0, daysBetween(ptBuy[0], ptSell[0]));
  const holdingMonths = Math.round((holdingDays / 30) * 10) / 10;
  const storageCostUah =
    Math.round(holdingMonths * Math.max(0, storageCostPerTonneMonth) * tonnage * 100) / 100;
  const netDiffUahAfterStorage =
    Math.round((sellRevenue.uah - buyRevenue.uah - storageCostUah) * 100) / 100;

  return {
    ok: true,
    data: {
      buyDateActual: ptBuy[0],
      sellDateActual: ptSell[0],
      tonnage,
      buyRevenue,
      sellRevenue,
      diffPct,
      fxGainUah,
      holdingMonths,
      storageCostUah,
      netDiffUahAfterStorage,
    },
  };
}

export function subtractOneYearIso(dateIso: string): string {
  const parts = dateIso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return '2025-01-01';
  const [y, m, d] = parts;
  const targetYear = Math.max(2019, y - 1);
  const clampedDay = m === 2 && d === 29 ? 28 : d;
  return `${targetYear}-${String(m).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export const CROP_AGRO_DEFAULTS: Record<
  string,
  { yieldPerHa: number; costPerHaUah: number; logisticsUah: number }
> = {
  wheat: { yieldPerHa: 5.5, costPerHaUah: 28500, logisticsUah: 1150 },
  corn: { yieldPerHa: 7.8, costPerHaUah: 35000, logisticsUah: 1200 },
  barley: { yieldPerHa: 4.8, costPerHaUah: 24000, logisticsUah: 1150 },
  rye: { yieldPerHa: 4.2, costPerHaUah: 21500, logisticsUah: 1100 },
  oats: { yieldPerHa: 3.6, costPerHaUah: 19500, logisticsUah: 1100 },
  soybeans: { yieldPerHa: 2.6, costPerHaUah: 27000, logisticsUah: 1250 },
  rapeseed: { yieldPerHa: 3.1, costPerHaUah: 34000, logisticsUah: 1300 },
  sunflower: { yieldPerHa: 2.7, costPerHaUah: 28000, logisticsUah: 1250 },
  sunflower_oil: { yieldPerHa: 1.2, costPerHaUah: 36000, logisticsUah: 1400 },
  sugar: { yieldPerHa: 6.5, costPerHaUah: 49000, logisticsUah: 1350 },
  potatoes: { yieldPerHa: 24.0, costPerHaUah: 98000, logisticsUah: 950 },
  cabbage: { yieldPerHa: 35.0, costPerHaUah: 125000, logisticsUah: 950 },
  onions: { yieldPerHa: 32.0, costPerHaUah: 120000, logisticsUah: 950 },
  carrots: { yieldPerHa: 30.0, costPerHaUah: 115000, logisticsUah: 950 },
  apples: { yieldPerHa: 28.0, costPerHaUah: 135000, logisticsUah: 1100 },
  flour: { yieldPerHa: 4.0, costPerHaUah: 32000, logisticsUah: 1150 },
};

export function getCropAgroDefaults(cropGroup: string, seriesId = '') {
  const bySeries = seriesId ? seriesId.replace(/_ua(?:_exw|_fob)?$/, '') : '';
  return (
    CROP_AGRO_DEFAULTS[bySeries] ??
    CROP_AGRO_DEFAULTS[cropGroup] ?? {
      yieldPerHa: 5.0,
      costPerHaUah: 28000,
      logisticsUah: 1150,
    }
  );
}

export interface FarmPointEconomics {
  date: string;
  price: number | null;
  breakeven: number | null;
  profitTotal: number | null;
  profitPerHa: number | null;
}

export interface FarmWaterfallBreakdown {
  grossPricePerTonne: number;
  basisLogisticsPerTonne: number;
  productionCostPerTonne: number;
  storageCostPerTonne: number;
  netMarginPerTonne: number;
}

export interface FarmEconomicsSummary {
  seriesId: string;
  tonnageTotal: number;
  soldPct: number;
  soldTonnes: number;
  remainingTonnes: number;
  remainingRevenue: number | null;
  remainingProfit: number | null;
  remainingStorageCost: number | null;
  totalStorageCost: number | null;
  breakevenLatest: number | null;
  latestDate: string | null;
  latestPrice: number | null;
  marginPerTonne: number | null;
  totalRevenue: number | null;
  totalCost: number | null;
  totalProfit: number | null;
  profitPerHa: number | null;
  roiPct: number | null;
  waterfall: FarmWaterfallBreakdown | null;
  seriesPoints: FarmPointEconomics[];
}

/**
 * Computes full farm revenue, breakeven per tonne ("в нуль"), and profit curve
 * across the visible range in the active currency / VAT / basis / payment-form mode.
 */
export function computeFarmEconomics(
  series: CropSeries | undefined,
  startDate: string,
  endDate: string,
  mode: CurrencyMode,
  baseUsdRate: number,
  unitMode: UnitMode,
  cpiMap: Map<string, number>,
  useRealCpi: boolean,
  latestCpiIndex: number,
  vatRate: VatRate,
  saleBasis: SaleBasisMode,
  params: FarmCalcParams,
  paymentForm: PaymentFormMode = 'f1',
): FarmEconomicsSummary | null {
  if (!series) return null;
  const safeArea = Math.max(1, params.areaHa);
  const safeYield = Math.max(0.1, params.yieldPerHa);
  const safeCostHa = Math.max(0, params.costPerHaUah);
  const safeSoldPct = Math.max(0, Math.min(100, params.soldPct ?? 0));
  const safeStorageMonths = Math.max(0, params.storageMonths ?? 0);
  const safeStorageRate = Math.max(0, params.storageCostPerTonneMonth ?? 0);
  const storagePerTonneUah = safeStorageMonths * safeStorageRate;
  const f2DiscountPct = params.f2DiscountPct ?? 17;

  const tonnageTotal = Math.round(safeArea * safeYield * 100) / 100;
  const remainingTonnes = Math.round(tonnageTotal * (1 - safeSoldPct / 100) * 100) / 100;
  const soldTonnes = Math.round((tonnageTotal - remainingTonnes) * 100) / 100;
  // Custom USD simulator applies strictly to UAH NBU mode ("для режиму ₴ НБУ")
  const customUsd = mode === 'uah' && params.useCustomUsd ? params.customUsdRate : null;

  const filtered = series.points.filter(([d]) => d >= startDate && d <= endDate);
  const seriesPoints: FarmPointEconomics[] = [];
  let latestValid: {
    pt: PricePointTuple;
    date: string;
    price: number;
    pricePerTonne: number;
    breakeven: number;
    costHaInMode: number;
    storagePerTonneInMode: number;
    profitPerHa: number;
    profitTotal: number;
  } | null = null;

  const convertUahAmount = (
    uahAmt: number,
    dIso: string,
    fxEur: number,
    effUsd: number,
  ): number => {
    let val = uahAmt;
    if (useRealCpi && mode === 'uah') {
      const idx = lookupCpiIndex(dIso, cpiMap, latestCpiIndex);
      if (idx > 0) val = val * (100 / idx);
    }
    if (mode === 'uah') return val;
    if (mode === 'usd') return effUsd > 0 ? val / effUsd : 0;
    if (mode === 'eur') return fxEur > 0 ? val / fxEur : 0;
    return effUsd > 0 ? (val / effUsd) * baseUsdRate : 0;
  };

  for (const pt of filtered) {
    const [dIso, usd, eur, uah] = pt;
    const price = computeRawPrice(
      pt,
      mode,
      baseUsdRate,
      unitMode,
      series.kg_factor,
      cpiMap,
      useRealCpi,
      latestCpiIndex,
      vatRate,
      customUsd,
      saleBasis,
      series.id,
      params.logisticsUah,
      paymentForm,
      f2DiscountPct,
    );

    if (price === null || usd === null || eur === null || uah === null) {
      seriesPoints.push({
        date: dIso,
        price: null,
        breakeven: null,
        profitTotal: null,
        profitPerHa: null,
      });
      continue;
    }

    const cpiIdx = lookupCpiIndex(dIso, cpiMap, latestCpiIndex);
    const cpiScale =
      params.scaleCostByCpi && latestCpiIndex > 0 ? cpiIdx / latestCpiIndex : 1;
    const costHaUahAtDate = safeCostHa * cpiScale;

    const fxUsd = usd > 0 ? uah / usd : baseUsdRate;
    const fxEur = eur > 0 ? uah / eur : fxUsd;
    const effUsd = customUsd && customUsd > 0 ? customUsd : fxUsd;

    const costHaInMode = convertUahAmount(costHaUahAtDate, dIso, fxEur, effUsd);
    const storagePerTonneInMode = convertUahAmount(
      storagePerTonneUah,
      dIso,
      fxEur,
      effUsd,
    );

    const breakevenPerTonne = costHaInMode / safeYield + storagePerTonneInMode;
    const breakevenDisplay =
      unitMode === 'kg' ? breakevenPerTonne * series.kg_factor : breakevenPerTonne;
    const pricePerTonne = unitMode === 'kg' ? price / (series.kg_factor || 0.001) : price;
    const revenuePerHa = pricePerTonne * safeYield;
    const totalCostPerHaInMode = costHaInMode + storagePerTonneInMode * safeYield;
    const profitPerHa = revenuePerHa - totalCostPerHaInMode;
    const profitTotal = profitPerHa * safeArea;

    const item = {
      date: dIso,
      price: Math.round(price * 100) / 100,
      breakeven: Math.round(breakevenDisplay * 100) / 100,
      profitTotal: Math.round(profitTotal),
      profitPerHa: Math.round(profitPerHa),
    };
    seriesPoints.push(item);

    latestValid = {
      pt,
      date: dIso,
      price: item.price,
      pricePerTonne,
      breakeven: item.breakeven,
      costHaInMode,
      storagePerTonneInMode,
      profitPerHa,
      profitTotal,
    };
  }

  if (!latestValid) {
    return {
      seriesId: series.id,
      tonnageTotal,
      soldPct: safeSoldPct,
      soldTonnes,
      remainingTonnes,
      remainingRevenue: null,
      remainingProfit: null,
      remainingStorageCost: null,
      totalStorageCost: null,
      breakevenLatest: null,
      latestDate: null,
      latestPrice: null,
      marginPerTonne: null,
      totalRevenue: null,
      totalCost: null,
      totalProfit: null,
      profitPerHa: null,
      roiPct: null,
      waterfall: null,
      seriesPoints,
    };
  }

  const totalStorageCost = latestValid.storagePerTonneInMode * tonnageTotal;
  const totalCost = latestValid.costHaInMode * safeArea + totalStorageCost;
  const totalRevenue = totalCost + latestValid.profitTotal;
  const remainingRevenue = Math.round(latestValid.pricePerTonne * remainingTonnes);
  const roiPct = totalCost > 0 ? (latestValid.profitTotal / totalCost) * 100 : null;

  const salePricePerTonne = latestValid.pricePerTonne;
  const hasPortLogisticsDeduction =
    saleBasis === 'exw' && isUaPortSeries(series.id) && params.logisticsUah > 0;
  const grossBeforeLogisticsRaw = hasPortLogisticsDeduction
    ? computeRawPrice(
        latestValid.pt,
        mode,
        baseUsdRate,
        'tonne',
        series.kg_factor,
        cpiMap,
        useRealCpi,
        latestCpiIndex,
        vatRate,
        customUsd,
        'cpt',
        series.id,
        0,
        paymentForm,
        f2DiscountPct,
      )
    : salePricePerTonne;
  const grossPricePerTonne =
    grossBeforeLogisticsRaw !== null ? grossBeforeLogisticsRaw : salePricePerTonne;
  const basisLogisticsPerTonne = hasPortLogisticsDeduction
    ? Math.max(0, grossPricePerTonne - salePricePerTonne)
    : 0;
  const productionCostPerTonne = latestValid.costHaInMode / safeYield;
  const storageCostPerTonne = latestValid.storagePerTonneInMode;
  const netMarginPerTonne =
    salePricePerTonne - productionCostPerTonne - storageCostPerTonne;
  const remainingStorageCost = Math.round(latestValid.storagePerTonneInMode * remainingTonnes);
  const remainingProfit = Math.round(netMarginPerTonne * remainingTonnes);

  return {
    seriesId: series.id,
    tonnageTotal,
    soldPct: safeSoldPct,
    soldTonnes,
    remainingTonnes,
    remainingRevenue,
    remainingProfit,
    remainingStorageCost,
    totalStorageCost: Math.round(totalStorageCost),
    breakevenLatest: latestValid.breakeven,
    latestDate: latestValid.date,
    latestPrice: latestValid.price,
    marginPerTonne: Math.round((latestValid.price - latestValid.breakeven) * 100) / 100,
    totalRevenue: Math.round(totalRevenue),
    totalCost: Math.round(totalCost),
    totalProfit: Math.round(latestValid.profitTotal),
    profitPerHa: Math.round(latestValid.profitPerHa),
    roiPct: roiPct !== null ? Math.round(roiPct * 10) / 10 : null,
    waterfall: {
      grossPricePerTonne: Math.round(grossPricePerTonne * 100) / 100,
      basisLogisticsPerTonne: Math.round(basisLogisticsPerTonne * 100) / 100,
      productionCostPerTonne: Math.round(productionCostPerTonne * 100) / 100,
      storageCostPerTonne: Math.round(storageCostPerTonne * 100) / 100,
      netMarginPerTonne: Math.round(netMarginPerTonne * 100) / 100,
    },
    seriesPoints,
  };
}

export interface PortElevatorSpreadResult {
  isEmpiricalPair: boolean;
  portLabel: string;
  elevatorLabel: string;
  points: { date: string; spread: number | null; portVal: number | null; exwVal: number | null }[];
  latestSpread: number | null;
  avgSpread: number | null;
}

/**
 * Computes Port (FOB) minus Elevator (EXW) spread series.
 * Uses true empirical paired series when available (e.g. UA Wheat FOB vs UA EXW),
 * or falls back cleanly to observed logistics basis differential for single-series UA crops.
 */
export function computePortElevatorSpreadSeries(
  allSeries: CropSeries[],
  primarySeries: CropSeries | undefined,
  startDate: string,
  endDate: string,
  mode: CurrencyMode,
  baseUsdRate: number,
  unitMode: UnitMode,
  cpiMap: Map<string, number>,
  useRealCpi: boolean,
  latestCpiIndex: number,
  vatRate: VatRate,
  customUsdRate: number | null,
  logisticsUah: number,
  paymentForm: PaymentFormMode = 'f1',
  f2DiscountPct = 17,
): PortElevatorSpreadResult {
  const empty: PortElevatorSpreadResult = {
    isEmpiricalPair: false,
    portLabel: 'Порт (FOB)',
    elevatorLabel: 'Елеватор (EXW)',
    points: [],
    latestSpread: null,
    avgSpread: null,
  };
  if (!primarySeries) return empty;

  let portSeries: CropSeries | undefined;
  let exwSeries: CropSeries | undefined;
  if (primarySeries.crop_group === 'wheat') {
    portSeries =
      allSeries.find((s) => s.id === 'wheat_ua_fob') ??
      allSeries.find((s) => s.id === 'feed_wheat_ua_fob');
    exwSeries = allSeries.find((s) => s.id === 'wheat_ua_exw');
  }

  if (portSeries && exwSeries) {
    const ratioOut = computeRatioSeries(
      portSeries,
      exwSeries,
      startDate,
      endDate,
      mode,
      baseUsdRate,
      unitMode,
      cpiMap,
      useRealCpi,
      latestCpiIndex,
      vatRate,
      customUsdRate,
      'exw',
      0,
      paymentForm,
      f2DiscountPct,
    );
    const pts = ratioOut.points.map((p) => ({
      date: p.date,
      spread: p.spread,
      portVal: p.valA,
      exwVal: p.valB,
    }));
    const valid = pts.filter((p) => p.spread !== null);
    return {
      isEmpiricalPair: true,
      portLabel: portSeries.short_uk,
      elevatorLabel: exwSeries.short_uk,
      points: pts,
      latestSpread: valid.length > 0 ? valid[valid.length - 1].spread : null,
      avgSpread: ratioOut.avgSpread,
    };
  }

  // Fallback for crops with single UA quote: exact difference between CPT and EXW quotes
  const pts: PortElevatorSpreadResult['points'] = [];
  const validSpreads: number[] = [];
  for (const pt of primarySeries.points) {
    if (pt[0] < startDate || pt[0] > endDate) continue;
    const vCpt = computeRawPrice(
      pt,
      mode,
      baseUsdRate,
      unitMode,
      primarySeries.kg_factor,
      cpiMap,
      useRealCpi,
      latestCpiIndex,
      vatRate,
      customUsdRate,
      'cpt',
      primarySeries.id,
      logisticsUah,
      paymentForm,
      f2DiscountPct,
    );
    const vExw = computeRawPrice(
      pt,
      mode,
      baseUsdRate,
      unitMode,
      primarySeries.kg_factor,
      cpiMap,
      useRealCpi,
      latestCpiIndex,
      vatRate,
      customUsdRate,
      'exw',
      primarySeries.id,
      logisticsUah,
      paymentForm,
      f2DiscountPct,
    );
    if (vCpt === null || vExw === null) {
      pts.push({ date: pt[0], spread: null, portVal: null, exwVal: null });
      continue;
    }
    const spread = Math.round((vCpt - vExw) * 100) / 100;
    pts.push({
      date: pt[0],
      spread,
      portVal: Math.round(vCpt * 100) / 100,
      exwVal: Math.round(vExw * 100) / 100,
    });
    validSpreads.push(spread);
  }
  const avgSpread =
    validSpreads.length > 0
      ? Math.round(
          (validSpreads.reduce((a, b) => a + b, 0) / validSpreads.length) * 100,
        ) / 100
      : null;
  return {
    isEmpiricalPair: false,
    portLabel: `${primarySeries.short_uk} (Порт)`,
    elevatorLabel: `${primarySeries.short_uk} (Елеватор)`,
    points: pts,
    latestSpread: validSpreads.length > 0 ? validSpreads[validSpreads.length - 1] : null,
    avgSpread,
  };
}
