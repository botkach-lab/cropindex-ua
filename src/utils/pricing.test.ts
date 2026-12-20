import { describe, expect, it } from 'vitest';
import type { CropSeries, FxDailyTuple, PricePointTuple } from '../types/agro';
import {
  computeDisplayPrice,
  computeEventImpact,
  computeFarmEconomics,
  computeHoldVsSellScenario,
  computePortElevatorSpreadSeries,
  computeRatioSeries,
  computeSeasonality,
  computeSeriesValues,
  findCommonAnchorDate,
  getBasisAdjustmentUah,
  getCropAgroDefaults,
  lookupCpiIndex,
  lookupFxNearest,
  subtractOneYearIso,
} from './pricing';
import { exportVisibleCsv, parseUserCsv, parseUserCsvSeriesList } from './csvImportExport';

const sampleCpi = new Map<string, number>([
  ['2021-06', 100.0],
  ['2026-11', 180.0],
]);

const sampleFx: FxDailyTuple[] = [
  ['2021-06-01', 27.5, 33.5],
  ['2022-07-19', 29.2549, 29.8],
  ['2022-08-01', 36.5686, 37.3],
  ['2023-08-01', 36.5686, 40.3],
  ['2024-06-01', 40.5, 44.0],
  ['2026-11-01', 45.0, 49.0],
];

const mkSeries = (
  id: string,
  pts: PricePointTuple[],
  frequency: CropSeries['frequency'] = 'weekly',
  kgFactor = 0.001,
): CropSeries => ({
  id,
  crop_group: 'wheat',
  crop_group_uk: 'Пшениця',
  category: 'grains',
  name_uk: 'Тест',
  short_uk: 'Тест',
  market_layer: 'ua',
  also_show_in_ua: true,
  basis: 'EXW',
  basis_badge: 'UA EXW',
  native_currency: 'UAH',
  native_unit: 'UAH/т',
  kg_factor: kgFactor,
  unit_label_small: kgFactor === 0.00092 ? 'л' : 'кг',
  frequency,
  color: '#000000',
  default_active: true,
  source_name: 'Test',
  source_url: 'https://example.com',
  coverage_start: pts[0][0],
  coverage_end: pts[pts.length - 1][0],
  point_count: pts.filter((p) => p[1] !== null).length,
  gap_count: 0,
  points: pts,
});

describe('pricing math engine & regressions', () => {
  it('computes all 4 currency modes and restricts CPI deflation strictly to nominal UAH', () => {
    const pt: PricePointTuple = ['2026-11-01', 200, 183.67, 9000];
    const base2021 = 27.29;

    expect(computeDisplayPrice(pt, 'usd', base2021, 'tonne', 0.001, sampleCpi, false)).toBe(200);
    expect(computeDisplayPrice(pt, 'eur', base2021, 'tonne', 0.001, sampleCpi, false)).toBe(183.67);
    expect(computeDisplayPrice(pt, 'uah', base2021, 'tonne', 0.001, sampleCpi, false)).toBe(9000);
    expect(computeDisplayPrice(pt, 'uah_fixed', base2021, 'tonne', 0.001, sampleCpi, false)).toBe(
      5458,
    );
    expect(computeDisplayPrice(pt, 'uah', base2021, 'kg', 0.001, sampleCpi, false)).toBe(9);
    expect(computeDisplayPrice(pt, 'uah', base2021, 'tonne', 0.001, sampleCpi, true)).toBe(5000);
    // uah_fixed must NOT be double-deflated by UAH CPI
    expect(computeDisplayPrice(pt, 'uah_fixed', base2021, 'tonne', 0.001, sampleCpi, true)).toBe(
      5458,
    );
  });

  it('indexes series cleanly to commonAnchorDate and stays identical across tonne vs kg', () => {
    const s1 = mkSeries('s1', [
      ['2019-01-01', 100, 88, 2770],
      ['2021-01-03', 200, 164, 5500],
      ['2024-06-01', 250, 230, 10125],
    ]);
    const s2 = mkSeries('s2', [
      ['2021-01-03', 400, 328, 11000],
      ['2024-06-01', 480, 440, 19440],
    ]);
    const anchor = findCommonAnchorDate([s1, s2], '2019-01-01', '2026-12-16');
    expect(anchor).toBe('2021-01-03');

    const idxTonne = computeSeriesValues(
      s1,
      '2019-01-01',
      '2026-12-16',
      'eur',
      27.29,
      'tonne',
      'indexed',
      sampleCpi,
      false,
      100,
      anchor,
    );
    const idxKg = computeSeriesValues(
      s1,
      '2019-01-01',
      '2026-12-16',
      'eur',
      27.29,
      'kg',
      'indexed',
      sampleCpi,
      false,
      100,
      anchor,
    );
    expect(idxTonne).toEqual(idxKg);
    expect(idxTonne[1]).toEqual({ date: '2021-01-03', value: 100 });
    expect(idxTonne[0]).toEqual({ date: '2019-01-01', value: 53.66 });
  });

  it('prevents post-event baseline leakage and never fabricates +7d on monthly series', () => {
    const weekly = mkSeries('w', [
      ['2022-07-15', 200, 198, 5850],
      ['2022-07-22', 140, 138, 5120],
      ['2022-07-29', 150, 148, 5485],
      ['2022-08-19', 180, 178, 6582],
    ]);
    const monthly = mkSeries(
      'm',
      [
        ['2022-07-01', 200, 190, 5850],
        ['2022-08-01', 220, 210, 8045],
      ],
      'monthly',
    );
    const res = computeEventImpact([weekly, monthly], '2022-07-21', 'usd', 27.29, 'kg', sampleCpi, false);
    expect(res[0].preDate).toBe('2022-07-15');
    expect(res[0].delta7d).toBe(-25);
    expect(res[0].delta30d).toBe(-10);
    expect(res[1].delta7d).toBeNull();
    expect(res[1].delta30d).toBe(10);
  });

  it('preserves null gaps and currency invariance in computeRatioSeries', () => {
    const a = mkSeries('a', [
      ['2022-07-19', 300, 294.5, 8776.47],
      ['2022-07-25', null, null, null],
      ['2023-08-01', 250, 226.8, 9142.15],
    ]);
    const b = mkSeries('b', [
      ['2022-08-01', 150, 147.0, 5485.29],
      ['2023-08-01', 125, 113.4, 4571.08],
    ]);
    const rUsd = computeRatioSeries(a, b, '2019-01-01', '2026-12-16', 'usd', 27.29, 'tonne', sampleCpi, false);
    const rUah = computeRatioSeries(a, b, '2019-01-01', '2026-12-16', 'uah', 27.29, 'tonne', sampleCpi, false);
    expect(rUsd.points[1].ratio).toBeNull();
    expect(rUsd.avgRatio).toBe(2);
    expect(rUah.avgRatio).toBe(2);
  });

  it('computes 0 FX gain under pegged FX and rejects reversed dates or gap jumping', () => {
    const s = mkSeries('s', [
      ['2022-04-22', 300, 280, 8776.47],
      ['2022-05-02', null, null, null],
      ['2022-08-02', 200, 195, 7313.72],
      ['2023-08-01', 250, 226, 9142.15],
    ]);

    const pegged = computeHoldVsSellScenario(s, 100, '2022-08-02', '2023-08-01', 27.2835, sampleFx);
    expect(pegged.ok).toBe(true);
    if (pegged.ok) {
      expect(pegged.data.fxGainUah).toBe(0);
    }

    const reversed = computeHoldVsSellScenario(s, 100, '2023-08-01', '2022-08-02', 27.2835);
    expect(reversed.ok).toBe(false);

    const inGap = computeHoldVsSellScenario(s, 100, '2022-05-15', '2022-06-01', 27.2835);
    expect(inGap.ok).toBe(false);
  });

  it('excludes partial years from Seasonality multi-year average', () => {
    const pts: PricePointTuple[] = [];
    for (let m = 1; m <= 12; m += 1) {
      pts.push([`2024-${String(m).padStart(2, '0')}-01`, 100 + m * 10, 90, (100 + m * 10) * 40]);
    }
    for (let m = 1; m <= 10; m += 1) {
      pts.push([`2026-${String(m).padStart(2, '0')}-01`, 500, 450, 22500]);
    }
    const s = mkSeries('sf', pts, 'monthly');
    const seas = computeSeasonality(s, 'uah', 27.29, 'tonne', sampleCpi, false);
    expect(seas.completeYearsUsed).toEqual(['2024']);
    expect(seas.peakMonthIdx).toBe(11);
  });

  it('parses quoted Excel Ukrainian CSVs, validates calendar dates, and round-trips exportVisibleCsv', () => {
    const excelCsv = `"Дата";"Ціна";"Валюта";"Одиниця"\r\n"1.6.2024";"10,50";"USD";"кг"\r\n"02.06.2024";"8 400,00";"грн";"т"`;
    const r1 = parseUserCsv(excelCsv, 'Елеватор', 'UAH', 'tonne', sampleFx);
    expect(r1.rowCount).toBe(2);
    expect(r1.series.points[0][1]).toBe(10500);
    expect(r1.series.points[1][3]).toBe(8400);

    const quotedCommaCsv = `date,price,currency,unit\n2024-06-01,"8,400.50",UAH,tonne`;
    const r2 = parseUserCsv(quotedCommaCsv, 'Comma', 'UAH', 'tonne', sampleFx);
    expect(r2.series.points[0][3]).toBe(8400.5);

    expect(() =>
      parseUserCsv('date,price\n2024-13-45,5000\n06/25/2024,5000', 'Bad', 'UAH', 'tonne', sampleFx),
    ).toThrow();

    const exported = exportVisibleCsv(
      [mkSeries('w', [['2024-06-01', 200, 184.09, 8100]])],
      '2019-01-01',
      '2026-12-16',
      27.29,
      '2021',
      sampleFx,
    );
    const roundTripped = parseUserCsv(exported, 'RT', 'USD', 'tonne', sampleFx);
    expect(roundTripped.rowCount).toBe(1);
    expect(roundTripped.series.points[0][3]).toBe(8100);

    expect(lookupFxNearest(sampleFx, '2024-06-15')?.usd_uah).toBe(40.5);
  });

  it('prevents kg/tonne drift in Seasonality, anchors pre-2019 CPI, and prevents monthly +30d skipping & mixed-cadence +7d', () => {
    const cpiMap = new Map<string, number>([
      ['2019-01', 87.13],
      ['2021-06', 100.0],
      ['2026-11', 185.6],
    ]);
    // Pre-2019 date resolves earliest CPI (87.13), never latest (185.6)
    expect(lookupCpiIndex('2018-06-01', cpiMap, 185.6)).toBe(87.13);

    // Mixed-cadence monthly history before switching to weekly
    const mixed = mkSeries(
      'wheat_ua_exw',
      [
        ['2022-01-28', 250, 224, 7100],
        ['2022-03-04', 240, 215, 7050],
        ['2022-04-01', 260, 232, 7600],
      ],
      'weekly',
    );
    const monthlyPotatoes = mkSeries(
      'potatoes_ua',
      [
        ['2022-02-01', 300, 270, 9540],
        ['2022-03-01', 360, 325, 11700],
        ['2022-04-01', 340, 305, 10230],
      ],
      'monthly',
    );
    const impact = computeEventImpact(
      [mixed, monthlyPotatoes],
      '2022-02-24',
      'uah',
      27.29,
      'tonne',
      cpiMap,
      false,
    );
    expect(impact[0].frequency).toBe('monthly');
    expect(impact[0].delta7d).toBeNull();
    // Monthly +30d targets 1st month after prePt ('2022-03-01' = +22.6%), not skipping to '2022-04-01'
    expect(impact[1].delta30d).toBe(22.6);

    // Seasonality peak/trough invariant across tonne vs kg despite close values
    const closePts: PricePointTuple[] = Array.from({ length: 12 }, (_, idx) => {
      const m = String(idx + 1).padStart(2, '0');
      const usd = idx === 11 ? 100.004 : idx === 5 ? 100.001 : 90;
      return [`2024-${m}-01`, usd, usd * 0.9, usd * 40];
    });
    const closeSeries = mkSeries('close_test', closePts, 'monthly');
    const sTonne = computeSeasonality(closeSeries, 'usd', 27.29, 'tonne', cpiMap, false);
    const sKg = computeSeasonality(closeSeries, 'usd', 27.29, 'kg', cpiMap, false);
    expect(sTonne.peakMonthIdx).toBe(11);
    expect(sKg.peakMonthIdx).toBe(11);
  });

  it('computes VAT, EXW/CPT logistics basis, custom USD rate, breakeven, and Port-EXW spread accurately', () => {
    const port = mkSeries('wheat_ua_fob', [['2026-11-01', 220, 202.04, 9900]], 'weekly');
    const exw = mkSeries('wheat_ua_exw', [['2026-11-01', 180, 165.31, 8100]], 'weekly');

    // VAT +14% on EXW 8100 -> 9234 UAH
    expect(
      computeDisplayPrice(
        exw.points[0],
        'uah',
        27.29,
        'tonne',
        0.001,
        sampleCpi,
        false,
        180,
        14,
        null,
        'exw',
        exw.id,
        1150,
      ),
    ).toBe(9234);

    // Port quote under EXW basis subtracts logistics (9900 - 1150 = 8750)
    expect(
      computeDisplayPrice(
        port.points[0],
        'uah',
        27.29,
        'tonne',
        0.001,
        sampleCpi,
        false,
        180,
        0,
        null,
        'exw',
        port.id,
        1150,
      ),
    ).toBe(8750);

    // Custom USD rate (50 UAH/$) overrides UAH value (180 * 50 = 9000)
    expect(
      computeDisplayPrice(
        exw.points[0],
        'uah',
        27.29,
        'tonne',
        0.001,
        sampleCpi,
        false,
        180,
        0,
        50,
        'exw',
        exw.id,
        1150,
      ),
    ).toBe(9000);

    // Farm economics: 1000 ha * 5 t/ha = 5000 t, cost 25000/ha -> breakeven 5000 UAH/t, profit (8100 - 5000)*5000 = 15,500,000 UAH
    const farm = computeFarmEconomics(
      exw,
      '2026-01-01',
      '2026-12-31',
      'uah',
      27.29,
      'tonne',
      sampleCpi,
      false,
      180,
      0,
      'exw',
      {
        areaHa: 1000,
        yieldPerHa: 5,
        costPerHaUah: 25000,
        logisticsUah: 1150,
        scaleCostByCpi: false,
        useCustomUsd: false,
        customUsdRate: 45,
        showBreakevenLine: true,
        targetPriceUah: null,
        soldPct: 0,
        storageMonths: 0,
        storageCostPerTonneMonth: 120,
        f2DiscountPct: 17,
      },
    );
    expect(farm?.tonnageTotal).toBe(5000);
    expect(farm?.breakevenLatest).toBe(5000);
    expect(farm?.totalProfit).toBe(15500000);

    // Empirical Wheat Port - EXW spread (9900 - 8100 = 1800 UAH/t)
    const spread = computePortElevatorSpreadSeries(
      [port, exw],
      exw,
      '2026-01-01',
      '2026-12-31',
      'uah',
      27.29,
      'tonne',
      sampleCpi,
      false,
      180,
      0,
      null,
      1150,
    );
    expect(spread.isEmpiricalPair).toBe(true);
    expect(spread.latestSpread).toBe(1800);

    expect(subtractOneYearIso('2026-12-20')).toBe('2025-12-20');
    expect(subtractOneYearIso('2024-02-29')).toBe('2023-02-28');

    // Retail series must NEVER be shifted by port-elevator logistics, only grain EXW & FOB
    expect(getBasisAdjustmentUah('potatoes_ua', 'cpt', 1150)).toBe(0);
    expect(getBasisAdjustmentUah('sunflower_oil_ua', 'cpt', 1150)).toBe(0);
    expect(getBasisAdjustmentUah('wheat_ua_exw', 'cpt', 1150)).toBe(1150);
    expect(getBasisAdjustmentUah('corn_ua_fob', 'exw', 1150)).toBe(-1150);

    // Custom VAT rate (e.g. 7%)
    expect(
      computeDisplayPrice(
        exw.points[0],
        'uah',
        27.29,
        'tonne',
        0.001,
        sampleCpi,
        false,
        180,
        7,
        null,
        'exw',
        exw.id,
        1150,
      ),
    ).toBe(8667);

    // Dynamic Seasonality with includedYears subset & empty subset
    const multiYrPts: PricePointTuple[] = [
      ['2021-01-01', 100, 90, 2750],
      ['2024-01-01', 200, 180, 8000],
      ['2025-01-01', 300, 270, 12000],
    ];
    const multiYrSeries = mkSeries('wheat_ua_exw', multiYrPts, 'monthly');
    const subSeason = computeSeasonality(
      multiYrSeries,
      'uah',
      27.29,
      'tonne',
      sampleCpi,
      false,
      180,
      0,
      null,
      'exw',
      0,
      ['2024', '2025'],
    );
    expect(subSeason.completeYearsUsed).toEqual(['2024', '2025']);
    expect(subSeason.average[0]).toBe(10000);

    const emptySeason = computeSeasonality(
      multiYrSeries,
      'uah',
      27.29,
      'tonne',
      sampleCpi,
      false,
      180,
      0,
      null,
      'exw',
      0,
      [],
    );
    expect(emptySeason.average[0]).toBeNull();
    expect(emptySeason.peakMonthIdx).toBeNull();
  });

  it('applies F2 discount, farm storage & remaining inventory, and hold storage costs accurately', () => {
    const exw = mkSeries('wheat_ua_exw', [
      ['2026-06-01', 180, 165, 8100],
      ['2026-11-28', 200, 184, 9000],
    ], 'weekly');

    // F2 -17% on 8100 UAH/t = 6723 UAH/t; on 180 USD = 149.4 USD/t
    expect(
      computeDisplayPrice(
        exw.points[0],
        'uah',
        27.29,
        'tonne',
        0.001,
        sampleCpi,
        false,
        180,
        0,
        null,
        'exw',
        exw.id,
        1150,
        'f2',
        17,
      ),
    ).toBe(6723);

    expect(
      computeDisplayPrice(
        exw.points[0],
        'usd',
        27.29,
        'tonne',
        0.001,
        sampleCpi,
        false,
        180,
        0,
        null,
        'exw',
        exw.id,
        1150,
        'f2',
        17,
      ),
    ).toBe(149.4);

    // Ratio invariance holds when both series use F2
    const port = mkSeries('wheat_ua_fob', [['2026-06-01', 360, 330, 16200]], 'weekly');
    const ratioF2 = computeRatioSeries(
      port,
      exw,
      '2026-01-01',
      '2026-12-31',
      'uah',
      27.29,
      'tonne',
      sampleCpi,
      false,
      180,
      0,
      null,
      'exw',
      0,
      'f2',
      17,
    );
    expect(ratioF2.avgRatio).toBe(2);

    // Storage 3 months * 120 UAH/t = 360 UAH/t -> breakeven rises from 5000 to 5360, margin drops to 3640, remaining 60% of 5000t = 3000t
    const farmWithStorage = computeFarmEconomics(
      exw,
      '2026-01-01',
      '2026-12-31',
      'uah',
      27.29,
      'tonne',
      sampleCpi,
      false,
      180,
      0,
      'exw',
      {
        areaHa: 1000,
        yieldPerHa: 5,
        costPerHaUah: 25000,
        logisticsUah: 1150,
        scaleCostByCpi: false,
        useCustomUsd: false,
        customUsdRate: 45,
        showBreakevenLine: true,
        targetPriceUah: 9500,
        soldPct: 40,
        storageMonths: 3,
        storageCostPerTonneMonth: 120,
        f2DiscountPct: 17,
      },
      'f1',
    );
    expect(farmWithStorage?.breakevenLatest).toBe(5360);
    expect(farmWithStorage?.marginPerTonne).toBe(3640);
    expect(farmWithStorage?.soldTonnes).toBe(2000);
    expect(farmWithStorage?.remainingTonnes).toBe(3000);
    expect(farmWithStorage?.remainingRevenue).toBe(27000000);
    expect(farmWithStorage?.remainingProfit).toBe(10920000);
    expect(farmWithStorage?.remainingStorageCost).toBe(1080000);
    expect(farmWithStorage?.totalStorageCost).toBe(1800000);
    expect(farmWithStorage?.waterfall?.netMarginPerTonne).toBe(3640);

    // Hold-vs-Sell over 180 days (6.0 months) @ 120 UAH/t·mo on 100 t -> 72,000 UAH storage cost
    const holdOutcome = computeHoldVsSellScenario(
      exw,
      100,
      '2026-06-01',
      '2026-11-28',
      27.29,
      sampleFx,
      120,
    );
    expect(holdOutcome.ok).toBe(true);
    if (holdOutcome.ok) {
      expect(holdOutcome.data.holdingMonths).toBe(6);
      expect(holdOutcome.data.storageCostUah).toBe(72000);
      // 900,000 - 810,000 - 72,000 = 18,000 UAH
      expect(holdOutcome.data.netDiffUahAfterStorage).toBe(18000);
    }

    // Event impact applies active VAT/CPT/F2 and keeps weekly post-event spacing when mixed series already shifted to weekly
    const mixedToWeekly = mkSeries(
      'wheat_ua_exw',
      [
        ['2022-01-28', 250, 224, 7100],
        ['2022-02-25', 255, 228, 7450],
        ['2022-03-04', 260, 232, 7600],
        ['2022-03-25', 275, 246, 8040],
        ['2022-04-22', 300, 268, 8775],
      ],
      'weekly',
    );
    const evVat = computeEventImpact(
      [mixedToWeekly],
      '2022-02-24',
      'uah',
      27.29,
      'tonne',
      sampleCpi,
      false,
      180,
      'f1',
      17,
      20,
      null,
      'exw',
      1150,
    );
    // preValue at 2022-01-28 = 7100 * 1.20 = 8520
    expect(evVat[0].preValue).toBe(8520);
    // With weekly post-event data, +30d picks ~2022-03-25 (8040 vs 7100 = +13.2%), NOT +1d 2022-02-25
    expect(evVat[0].delta30d).toBe(13.2);

    // Hold-vs-Sell reflects active VAT + F2
    const holdAdj = computeHoldVsSellScenario(
      exw,
      100,
      '2026-06-01',
      '2026-11-28',
      27.29,
      sampleFx,
      0,
      { vatRate: 20, paymentForm: 'f2', f2DiscountPct: 17 },
    );
    expect(holdAdj.ok).toBe(true);
    if (holdAdj.ok) {
      // 8100 * 1.2 * 0.83 * 100 = 806,760 UAH
      expect(holdAdj.data.buyRevenue.uah).toBe(806760);
    }

    // CSV Excel tab-paste + Ukrainian column containing 'од' ('Період') must not misparse units
    const tabExcel = `Період\tЦіна\tВалюта\n2026-11-01\t10\tUSD`;
    const parsedTab = parseUserCsv(tabExcel, 'TabTest', 'UAH', 'kg', sampleFx);
    expect(parsedTab.series.points[0][1]).toBe(10000);

    // Multi-crop Ukrainian Excel export (semicolon + decimal comma + VAT/F2) round-trips cleanly per crop
    const multiExported = exportVisibleCsv(
      [
        { ...mkSeries('wheat_ua_exw', [['2026-11-01', 180, 165, 8100]], 'weekly'), short_uk: 'Пшениця (UA EXW)' },
        { ...mkSeries('corn_ua_fob', [['2026-11-01', 200, 184, 9000]], 'weekly'), short_uk: 'Кукурудза (UA FOB)' },
      ],
      '2026-01-01',
      '2026-12-31',
      27.29,
      '2021',
      sampleFx,
      { vatRate: 20, saleBasis: 'exw', logisticsUah: 1150, paymentForm: 'f1' },
    );
    expect(multiExported).toContain('Дата;Культура;Ринок;Ціна (₴/т);');
    expect(multiExported).toContain('9720,00'); // wheat EXW 8100 * 1.20 VAT
    const multiRoundTrip = parseUserCsvSeriesList(multiExported, 'Batch', 'UAH', 'tonne', sampleFx);
    expect(multiRoundTrip.seriesList.length).toBe(2);
    expect(multiRoundTrip.seriesList[0].points[0][3]).toBe(9720);
  });

  it('guards seasonality partial years, resolves vegetable defaults by seriesId, and applies CPI in hold scenario', () => {
    const pts: PricePointTuple[] = [];
    for (let m = 1; m <= 12; m += 1) {
      pts.push([`2024-${String(m).padStart(2, '0')}-01`, 200, 180, 8000]);
    }
    for (let m = 1; m <= 4; m += 1) {
      pts.push([`2022-${String(m).padStart(2, '0')}-01`, 300, 270, 9000]);
    }
    const s = mkSeries('wheat_ua_fob', pts, 'monthly');
    // Turning off nothing / explicitly including both with onlyCompleteForAvg=true keeps 2022 out of average
    const seas = computeSeasonality(
      s,
      'uah',
      27.29,
      'tonne',
      sampleCpi,
      false,
      180,
      0,
      null,
      'exw',
      0,
      ['2022', '2024'],
      'f1',
      17,
      true,
    );
    expect(seas.completeYearsUsed).toEqual(['2024']);
    expect(seas.average[0]).toBe(8000);

    // If ONLY the partial year is selected, gracefully show it instead of blank average
    const seasPartialOnly = computeSeasonality(
      s,
      'uah',
      27.29,
      'tonne',
      sampleCpi,
      false,
      180,
      0,
      null,
      'exw',
      0,
      ['2022'],
      'f1',
      17,
      true,
    );
    expect(seasPartialOnly.completeYearsUsed).toEqual(['2022']);
    expect(seasPartialOnly.average[0]).toBe(9000);

    expect(getCropAgroDefaults('vegetables', 'cabbage_ua').yieldPerHa).toBe(35);
    expect(getCropAgroDefaults('vegetables', 'apples_ua').yieldPerHa).toBe(28);
    expect(getCropAgroDefaults('vegetables', 'onions_ua').yieldPerHa).toBe(32);
    expect(getCropAgroDefaults('vegetables', 'carrots_ua').yieldPerHa).toBe(30);

    // Hold-vs-Sell respects CPI deflation in UAH mode (2021-06 CPI=100, 2026-11 CPI=180 -> 9000 -> 5000 real UAH)
    const cpiSeries = mkSeries('wheat_ua_exw', [
      ['2021-06-01', 200, 165, 5500],
      ['2026-11-01', 200, 184, 9000],
    ]);
    const holdCpi = computeHoldVsSellScenario(
      cpiSeries,
      10,
      '2021-06-01',
      '2026-11-01',
      27.29,
      sampleFx,
      0,
      { useRealCpi: true, cpiMap: sampleCpi, latestCpiIndex: 180 },
    );
    expect(holdCpi.ok).toBe(true);
    if (holdCpi.ok) {
      expect(holdCpi.data.buyRevenue.uah).toBe(55000);
      expect(holdCpi.data.sellRevenue.uah).toBe(50000);
    }
  });
});
