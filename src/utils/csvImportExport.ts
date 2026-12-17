import type { CropSeries, FxDailyTuple, PricePointTuple } from '../types/agro';
import { lookupFxNearest } from './pricing';

export function exportVisibleCsv(
  selectedSeries: CropSeries[],
  startDate: string,
  endDate: string,
  baseUsdRate: number,
  baseYear: string,
  fxDaily: FxDailyTuple[],
): string {
  const header = [
    'date',
    'series_id',
    'crop_name_uk',
    'basis',
    'usd_per_t',
    'eur_per_t',
    'uah_per_t',
    `uah_fixed_${baseYear}_per_t`,
    'nbu_usd_uah',
    'nbu_eur_uah',
  ];
  const lines = [header.join(',')];

  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;

  for (const s of selectedSeries) {
    for (const [d, usd, eur, uah] of s.points) {
      if (d < startDate || d > endDate) continue;
      if (usd === null || eur === null || uah === null) continue;
      const fx = lookupFxNearest(fxDaily, d);
      const uahFixed = Math.round(usd * baseUsdRate * 100) / 100;
      lines.push(
        [
          d,
          esc(s.id),
          esc(s.name_uk),
          esc(s.basis),
          usd.toFixed(2),
          eur.toFixed(2),
          uah.toFixed(2),
          uahFixed.toFixed(2),
          fx ? fx.usd_uah.toFixed(4) : '',
          fx ? fx.eur_uah.toFixed(4) : '',
        ].join(','),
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

let customSeriesSeq = 0;

export function parseUserCsv(
  csvText: string,
  seriesTitle: string,
  defaultCurrency: 'USD' | 'EUR' | 'UAH',
  defaultUnit: 'tonne' | 'kg',
  fxDaily: FxDailyTuple[],
): ParsedCustomCsvResult {
  const rawLines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (rawLines.length === 0) {
    throw new Error('Файл CSV порожній.');
  }

  const sep = rawLines[0].includes('\t') ? '\t' : rawLines[0].includes(';') ? ';' : ',';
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
  let curIdx = -1;
  let unitIdx = -1;
  let forcedExportCurrency: 'USD' | 'EUR' | 'UAH' | null = null;
  let startIdx = 0;

  if (hasHeader) {
    startIdx = 1;
    dateIdx = firstCols.findIndex((c) => c.includes('date') || c.includes('дат'));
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

  const pointsByDate = new Map<string, PricePointTuple>();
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

    const rowUnitRaw = unitIdx >= 0 ? (cols[unitIdx] ?? '').toLowerCase() : defaultUnit;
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

    if (pointsByDate.has(dIso)) {
      duplicateCount += 1;
    }
    pointsByDate.set(dIso, [
      dIso,
      Math.round(usd * 100) / 100,
      Math.round(eur * 100) / 100,
      Math.round(uah * 100) / 100,
    ]);
  }

  const points = Array.from(pointsByDate.values()).sort((a, b) => a[0].localeCompare(b[0]));

  if (points.length === 0) {
    throw new Error('Не знайдено жодного валідного рядка формату: date,price[,currency,unit].');
  }

  const effCur = forcedExportCurrency ?? defaultCurrency;
  customSeriesSeq += 1;
  const series: CropSeries = {
    id: `custom_${Date.now()}_${customSeriesSeq}`,
    crop_group: 'custom',
    crop_group_uk: 'Власні дані',
    category: 'grains',
    name_uk: seriesTitle.trim() || 'Користувацький CSV',
    short_uk: seriesTitle.trim() || 'Мій CSV',
    market_layer: 'custom',
    also_show_in_ua: true,
    basis: 'Імпортовано користувачем (CSV)',
    basis_badge: 'Мій CSV',
    native_currency: effCur,
    native_unit: `${effCur}/${defaultUnit === 'kg' ? 'кг' : 'т'}`,
    kg_factor: 0.001,
    unit_label_small: 'кг',
    frequency: 'custom',
    color: '#0ea5e9',
    default_active: true,
    source_name: 'Локальний CSV користувача',
    source_url: 'local://csv',
    coverage_start: points[0][0],
    coverage_end: points[points.length - 1][0],
    point_count: points.length,
    gap_count: 0,
    points,
  };

  return { series, rowCount: points.length, skippedCount, duplicateCount };
}
