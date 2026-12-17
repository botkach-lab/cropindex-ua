import type { CropSeries } from '../types/agro';

/**
 * Editorial Agro-Atlas Light palette (high contrast against warm linen/ivory surfaces).
 */
export const LIGHT_CHART_PALETTE = [
  '#1B3B2B', // 1. Deep Field Pine
  '#C88A1E', // 2. Harvest Gold
  '#B5492B', // 3. Warm Terracotta
  '#20744D', // 4. Meadow Emerald
  '#5B4B9E', // 5. Rich Iris Violet
  '#0F5F8C', // 6. Dnipro Cobalt
  '#9C5C38', // 7. Roasted Walnut
  '#BE185D', // 8. Berry Crimson
] as const;

/**
 * Night Chernozem Dark palette (bright luminous tones against #101814).
 */
export const DARK_CHART_PALETTE = [
  '#E2AE4B', // 1. Harvest Amber Gold
  '#44B883', // 2. Luminous Emerald
  '#E88263', // 3. Warm Apricot Terracotta
  '#68B9E8', // 4. Sky Cobalt
  '#B9A5F5', // 5. Soft Lavender
  '#F2CE63', // 6. Wheat Highlight
  '#E0976E', // 7. Roasted Amber
  '#F472B6', // 8. Rose
] as const;

export const CHART_PALETTE = LIGHT_CHART_PALETTE;

const PINNED_INDEX_MAP: Record<string, number> = {
  wheat_ua_exw: 0,
  corn_ua_fob: 1,
  rapeseed_pl: 2,
  rye_pl_milling: 3,
  potatoes_ua: 4,
  soybeans_cbot: 5,
};

/**
 * Assign CVD-safe editorial colors matched to the active light or dark theme.
 */
export function assignSeriesColors(
  seriesList: CropSeries[],
  theme: 'light' | 'dark' = 'light',
): Record<string, string> {
  const palette = theme === 'dark' ? DARK_CHART_PALETTE : LIGHT_CHART_PALETTE;
  const map: Record<string, string> = {};
  const usedColors = new Set<string>();

  for (const s of seriesList) {
    const pinnedIdx = PINNED_INDEX_MAP[s.id];
    if (pinnedIdx !== undefined) {
      const c = palette[pinnedIdx];
      map[s.id] = c;
      usedColors.add(c);
    }
  }

  let slotIdx = 0;
  for (const s of seriesList) {
    if (map[s.id]) continue;
    if (s.market_layer === 'custom') {
      map[s.id] = theme === 'dark' ? '#56D1B8' : '#0E7490';
      continue;
    }
    let chosen: string | undefined;
    for (let k = 0; k < palette.length; k += 1) {
      const candidate = palette[(slotIdx + k) % palette.length];
      if (!usedColors.has(candidate)) {
        chosen = candidate;
        usedColors.add(candidate);
        slotIdx = (slotIdx + k + 1) % palette.length;
        break;
      }
    }
    if (!chosen) {
      chosen = palette[slotIdx % palette.length];
      slotIdx += 1;
    }
    map[s.id] = chosen;
  }

  return map;
}
