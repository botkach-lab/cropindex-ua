import type {
  CropSeries,
  FxDailyTuple,
  PaymentFormMode,
  PricePointTuple,
  SaleBasisMode,
  UnitMode,
  VatRate,
} from '../types/agro';
import { computeDisplayPrice, lookupFxNearest } from './pricing';

export interface ExportCsvOptions {
  unitMode?: UnitMode;
  cpiMap?: Map<string, number>;
  useRealCpi?: boolean;
  latestCpiIndex?: number;
  vatRate?: VatRate;
  saleBasis?: SaleBasisMode;
  logisticsUah?: number;
  paymentForm?: PaymentFormMode;
  f2DiscountPct?: number;
  customUsdRate?: number | null;
}

const fmtUkNum = (val: number | null, decimals = 2): string => {
  if (val === null || !Number.isFinite(val)) return '';
  return val.toFixed(decimals).replace('.', ',');
};

export function exportVisibleCsv(
  selectedSeries: CropSeries[],
  startDate: string,
  endDate: string,
  baseUsdRate: number,
  baseYear: string,
  fxDaily: FxDailyTuple[],
  options?: ExportCsvOptions,
): string {
  const unitMode = options?.unitMode ?? 'tonne';
  const vatRate = options?.vatRate ?? 0;
  const saleBasis = options?.saleBasis ?? 'exw';
  const logisticsUah = options?.logisticsUah ?? 0;
  const paymentForm = options?.paymentForm ?? 'f1';
  const f2DiscountPct = options?.f2DiscountPct ?? 17;
  const useRealCpi = options?.useRealCpi ?? false;
  const cpiMap = options?.cpiMap ?? new Map<string, number>();
  const latestCpiIndex = options?.latestCpiIndex ?? 100;
  const customUsdRate = options?.customUsdRate ?? null;

  const unitShort = unitMode === 'kg' ? 'кг' : 'т';
  const header = [
    'Дата',
    'Культура',
    'Ринок',
    `Ціна (₴/${unitShort})`,
    `Ціна ($/${unitShort})`,
    `Ціна (€/${unitShort})`,
    `Ціна ₴ (курс ${baseYear})`,
    'Курс НБУ ₴/$',
    'Курс НБУ ₴/€',
    'Режим',
  ];
  const lines = [header.join(';')];

  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;

  const modeSummary = [
    saleBasis === 'cpt' ? 'Порт (FOB/CPT)' : 'Елеватор (EXW)',
    vatRate > 0 ? `+${vatRate}% ПДВ` : 'Без ПДВ',
    paymentForm === 'f2' ? `Ф2 (−${f2DiscountPct}%)` : 'Ф1',
    useRealCpi ? 'ІСЦ' : '',
    customUsdRate !== null ? `Курс ${customUsdRate.toFixed(2)}` : '',
  ]
    .filter(Boolean)
    .join(', ');

  for (const s of selectedSeries) {
    for (const pt of s.points) {
      const [d, usd, eur, uah] = pt;
      if (d < startDate || d > endDate) continue;
      if (usd === null || eur === null || uah === null) continue;
      const fx = lookupFxNearest(fxDaily, d);
      const dispUah = computeDisplayPrice(
        pt,
        'uah',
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
      const dispUsd = computeDisplayPrice(
        pt,
        'usd',
        baseUsdRate,
        unitMode,
        s.kg_factor,
        cpiMap,
        false,
        latestCpiIndex,
        vatRate,
        null,
        saleBasis,
        s.id,
        logisticsUah,
        paymentForm,
        f2DiscountPct,
      );
      const dispEur = computeDisplayPrice(
        pt,
        'eur',
        baseUsdRate,
        unitMode,
        s.kg_factor,
        cpiMap,
        false,
        latestCpiIndex,
        vatRate,
        null,
        saleBasis,
        s.id,
        logisticsUah,
        paymentForm,
        f2DiscountPct,
      );
      const dispFixed = computeDisplayPrice(
        pt,
        'uah_fixed',
        baseUsdRate,
        unitMode,
        s.kg_factor,
        cpiMap,
        false,
        latestCpiIndex,
        vatRate,
        null,
        saleBasis,
        s.id,
        logisticsUah,
        paymentForm,
        f2DiscountPct,
      );
      const decimals = unitMode === 'kg' ? 3 : 2;
      lines.push(
        [
          d,
          esc(s.short_uk),
          esc(s.basis_badge || s.basis),
          fmtUkNum(dispUah, decimals),
          fmtUkNum(dispUsd, decimals),
          fmtUkNum(dispEur, decimals),
          fmtUkNum(dispFixed, decimals),
          fx ? fmtUkNum(fx.usd_uah, 4) : '',
          fx ? fmtUkNum(fx.eur_uah, 4) : '',
          esc(modeSummary),
        ].join(';'),
      );
    }
  }
  return '\uFEFF' + lines.join('\r\n');
}

function splitCsvLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === sep && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseLocaleNumber(raw: string): number {
  let s = raw.trim().replace(/\s+/g, '');
  if (!s) return NaN;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma !== -1 && lastDot !== -1) {
    if (lastComma > lastDot) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (lastComma !== -1) {
    s = s.replace(',', '.');
  }
  return Number(s);
}

function isValidCalendarDate(y: number, m: number, d: number): boolean {
  if (y < 1990 || y > 2050 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function normalizeDateToken(raw: string): string | null {
  const s = raw.trim();
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) {
    const y = Number(iso[1]);
    const m = Number(iso[2]);
    const d = Number(iso[3]);
    return isValidCalendarDate(y, m, d)
      ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      : null;
  }
  const dmy = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
  if (dmy) {
    const d = Number(dmy[1]);
    const m = Number(dmy[2]);
    const y = Number(dmy[3]);
    return isValidCalendarDate(y, m, d)
      ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      : null;
  }
  return null;
}

function parseCurrencyToken(
  raw: string,
  fallback: 'USD' | 'EUR' | 'UAH',
): 'USD' | 'EUR' | 'UAH' {
  const t = raw.trim().toLowerCase();
  if (!t) return fallback;
  if (t === 'uah' || t === 'грн' || t === '₴' || t.includes('грив')) return 'UAH';
  if (t === 'usd' || t === '$' || t.includes('дол')) return 'USD';
  if (t === 'eur' || t === '€' || t.includes('євр')) return 'EUR';
  return fallback;
}

export interface ParsedCustomCsvResult {
  series: CropSeries;
  rowCount: number;
  skippedCount: number;
  duplicateCount: number;
}

export interface ParsedCustomCsvMultiResult {
  seriesList: CropSeries[];
  rowCount: number;
  skippedCount: number;
  duplicateCount: number;
}

let customSeriesSeq = 0;

export function parseUserCsvSeriesList(
  csvText: string,
  seriesTitle: string,
  defaultCurrency: 'USD' | 'EUR' | 'UAH',
  defaultUnit: 'tonne' | 'kg',
  fxDaily: FxDailyTuple[],
): ParsedCustomCsvMultiResult {
  let rawLines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (rawLines.length === 0) {
    throw new Error('Файл CSV порожній.');
  }

  let explicitSep: string | null = null;
  if (/^sep=./i.test(rawLines[0])) {
    explicitSep = rawLines[0].slice(4, 5);
    rawLines = rawLines.slice(1);
    if (rawLines.length === 0) {
      throw new Error('Файл CSV не містить рядків із даними.');
    }
  }

  const sep =
    explicitSep ??
    (rawLines[0].includes('\t') ? '\t' : rawLines[0].includes(';') ? ';' : ',');
  const firstCols = splitCsvLine(rawLines[0], sep).map((c) => c.toLowerCase());

  const hasHeader = firstCols.some((c) =>
    [
      'date',
      'дата',
      'price',
      'ціна',
      'currency',
      'валюта',
      'uah_per_t',
      'usd_per_t',
      'eur_per_t',
    ].some((kw) => c === kw || c.includes(kw)),
  );

  let dateIdx = 0;
  let priceIdx = 1;
  let cropIdx = -1;
  let curIdx = -1;
  let unitIdx = -1;
  let forcedExportCurrency: 'USD' | 'EUR' | 'UAH' | null = null;
  let forcedExportUnit: 'tonne' | 'kg' | null = null;
  let startIdx = 0;

  if (hasHeader) {
    startIdx = 1;
    dateIdx = firstCols.findIndex((c) => c.includes('date') || c.includes('дат'));
    cropIdx = firstCols.findIndex(
      (c) =>
        c === 'культура' ||
        c === 'назва' ||
        c === 'crop' ||
        c === 'crop_name_uk',
    );
    priceIdx = firstCols.findIndex((c) => c.includes('price') || c.includes('цін'));
    if (priceIdx < 0) {
      const uahCol = firstCols.indexOf('uah_per_t');
      const usdCol = firstCols.indexOf('usd_per_t');
      const eurCol = firstCols.indexOf('eur_per_t');
      if (uahCol >= 0) {
        priceIdx = uahCol;
        forcedExportCurrency = 'UAH';
      } else if (usdCol >= 0) {
        priceIdx = usdCol;
        forcedExportCurrency = 'USD';
      } else if (eurCol >= 0) {
        priceIdx = eurCol;
        forcedExportCurrency = 'EUR';
      }
    } else {
      const priceHeader = firstCols[priceIdx] ?? '';
      if (priceHeader.includes('₴') || priceHeader.includes('uah') || priceHeader.includes('грн')) {
        forcedExportCurrency = 'UAH';
      } else if (priceHeader.includes('$') || priceHeader.includes('usd')) {
        forcedExportCurrency = 'USD';
      } else if (priceHeader.includes('€') || priceHeader.includes('eur')) {
        forcedExportCurrency = 'EUR';
      }
      if (priceHeader.includes('/кг') || priceHeader.includes('/kg') || priceHeader.includes('/л')) {
        forcedExportUnit = 'kg';
      } else if (priceHeader.includes('/т') || priceHeader.includes('/t')) {
        forcedExportUnit = 'tonne';
      }
    }
    curIdx = firstCols.findIndex((c) => c.includes('curr') || c.includes('вал'));
    unitIdx = firstCols.findIndex(
      (c) =>
        c === 'unit' ||
        c.startsWith('unit') ||
        c.startsWith('один') ||
        c === 'од' ||
        c === 'од.',
    );
    if (dateIdx < 0) dateIdx = 0;
    if (priceIdx < 0) priceIdx = 1;
  }

  const groupedPoints = new Map<string, Map<string, PricePointTuple>>();
  let skippedCount = 0;
  let duplicateCount = 0;

  for (let i = startIdx; i < rawLines.length; i += 1) {
    const cols = splitCsvLine(rawLines[i], sep);
    const dIso = normalizeDateToken(cols[dateIdx] ?? '');
    const rawVal = parseLocaleNumber(cols[priceIdx] ?? '');

    if (!dIso || !Number.isFinite(rawVal) || rawVal <= 0) {
      skippedCount += 1;
      continue;
    }

    const rowCur = forcedExportCurrency
      ? forcedExportCurrency
      : curIdx >= 0
        ? parseCurrencyToken(cols[curIdx] ?? '', defaultCurrency)
        : defaultCurrency;

    const effDefaultUnit = forcedExportUnit ?? defaultUnit;
    const rowUnitRaw = unitIdx >= 0 ? (cols[unitIdx] ?? '').toLowerCase() : effDefaultUnit;
    const isKg = rowUnitRaw === 'kg' || rowUnitRaw === 'кг' || rowUnitRaw === 'л';
    const perTonne = isKg ? rawVal * 1000 : rawVal;

    const fx = lookupFxNearest(fxDaily, dIso);
    if (!fx) {
      skippedCount += 1;
      continue;
    }

    let usd: number;
    let eur: number;
    let uah: number;
    if (rowCur === 'USD') {
      usd = perTonne;
      uah = perTonne * fx.usd_uah;
      eur = uah / fx.eur_uah;
    } else if (rowCur === 'EUR') {
      eur = perTonne;
      uah = perTonne * fx.eur_uah;
      usd = uah / fx.usd_uah;
    } else {
      uah = perTonne;
      usd = perTonne / fx.usd_uah;
      eur = perTonne / fx.eur_uah;
    }

    const groupKey =
      cropIdx >= 0 && (cols[cropIdx] ?? '').trim()
        ? (cols[cropIdx] ?? '').trim()
        : '__default__';
    let groupMap = groupedPoints.get(groupKey);
    if (!groupMap) {
      groupMap = new Map<string, PricePointTuple>();
      groupedPoints.set(groupKey, groupMap);
    }
    if (groupMap.has(dIso)) {
      duplicateCount += 1;
    }
    groupMap.set(dIso, [
      dIso,
      Math.round(usd * 100) / 100,
      Math.round(eur * 100) / 100,
      Math.round(uah * 100) / 100,
    ]);
  }

  const effCur = forcedExportCurrency ?? defaultCurrency;
  const effUnit = forcedExportUnit ?? defaultUnit;
  const seriesColors = ['#0ea5e9', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444', '#ec4899'];
  const seriesList: CropSeries[] = [];
  let totalRows = 0;

  let colorIdx = 0;
  for (const [groupKey, map] of groupedPoints.entries()) {
    const points = Array.from(map.values()).sort((a, b) => a[0].localeCompare(b[0]));
    if (points.length === 0) continue;
    totalRows += points.length;
    customSeriesSeq += 1;
    const isMultiGroup = groupedPoints.size > 1 && groupKey !== '__default__';
    const label = isMultiGroup
      ? groupKey
      : seriesTitle.trim() || (groupKey !== '__default__' ? groupKey : 'Мій CSV');
    seriesList.push({
      id: `custom_${Date.now()}_${customSeriesSeq}`,
      crop_group: 'custom',
      crop_group_uk: 'Власні дані',
      category: 'grains',
      name_uk: label,
      short_uk: label,
      market_layer: 'custom',
      also_show_in_ua: true,
      basis: 'Імпортовано користувачем (CSV)',
      basis_badge: 'Мій CSV',
      native_currency: effCur,
      native_unit: `${effCur}/${effUnit === 'kg' ? 'кг' : 'т'}`,
      kg_factor: 0.001,
      unit_label_small: 'кг',
      frequency: 'custom',
      color: seriesColors[colorIdx % seriesColors.length],
      default_active: true,
      source_name: 'Локальний CSV користувача',
      source_url: 'local://csv',
      coverage_start: points[0][0],
      coverage_end: points[points.length - 1][0],
      point_count: points.length,
      gap_count: 0,
      points,
    });
    colorIdx += 1;
  }

  if (seriesList.length === 0) {
    throw new Error('Не знайдено жодного валідного рядка формату: Дата;Ціна;Валюта;Одиниця.');
  }

  return { seriesList, rowCount: totalRows, skippedCount, duplicateCount };
}

export function parseUserCsv(
  csvText: string,
  seriesTitle: string,
  defaultCurrency: 'USD' | 'EUR' | 'UAH',
  defaultUnit: 'tonne' | 'kg',
  fxDaily: FxDailyTuple[],
): ParsedCustomCsvResult {
  const multi = parseUserCsvSeriesList(
    csvText,
    seriesTitle,
    defaultCurrency,
    defaultUnit,
    fxDaily,
  );
  return {
    series: multi.seriesList[0],
    rowCount: multi.seriesList[0].point_count,
    skippedCount: multi.skippedCount,
    duplicateCount: multi.duplicateCount,
  };
}
