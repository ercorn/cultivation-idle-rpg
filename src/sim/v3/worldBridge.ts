import type { BiomeId } from '../data/v2/biomes';
import { normalizeSeed } from '../rng';
import { simulateWorldHistory, type WorldHistory } from './historySim';
import { MacroBiome, generateMacroAtlas, type MacroAtlas, type MacroSite } from './macroAtlas';
import { worldToMacroCell } from './planes';

const atlasCache = new Map<number, MacroAtlas>();
const historyCache = new Map<number, WorldHistory>();

/**
 * Pure deterministic cache for upfront-generated Macro World Atlases keyed by normalized worldSeed.
 */
export function getOrBuildMacroAtlas(worldSeed: number): MacroAtlas {
  const key = normalizeSeed(worldSeed);
  const existing = atlasCache.get(key);
  if (existing) return existing;
  const created = generateMacroAtlas(key);
  if (atlasCache.size > 4) {
    const firstKey = atlasCache.keys().next().value;
    if (firstKey !== undefined) atlasCache.delete(firstKey);
  }
  atlasCache.set(key, created);
  return created;
}

/**
 * Pure deterministic cache for upfront-simulated 240-year WorldHistory keyed by normalized worldSeed.
 */
export function getOrBuildWorldHistory(worldSeed: number): WorldHistory {
  const key = normalizeSeed(worldSeed);
  const existing = historyCache.get(key);
  if (existing) return existing;
  const created = simulateWorldHistory(getOrBuildMacroAtlas(key), 240);
  if (historyCache.size > 4) {
    const firstKey = historyCache.keys().next().value;
    if (firstKey !== undefined) historyCache.delete(firstKey);
  }
  historyCache.set(key, created);
  return created;
}

export interface MacroRegionSummary {
  readonly mx: number;
  readonly my: number;
  readonly macroBiome: number;
  readonly tacticalBiome: BiomeId;
  readonly qiField: number;
  readonly regionTier: number;
  readonly nearestSite: MacroSite | null;
}

export function mapMacroBiomeToTacticalBiome(macroBiome: number): BiomeId {
  switch (macroBiome) {
    case MacroBiome.Forest:
    case MacroBiome.Marsh:
    case MacroBiome.Coast:
      return 'misty_forest';
    case MacroBiome.Volcanic:
    case MacroBiome.Desert:
    case MacroBiome.Highland:
      return 'crimson_gorge';
    case MacroBiome.Tundra:
    case MacroBiome.Archipelago:
      return 'ancient_ruins';
    case MacroBiome.Ocean:
    case MacroBiome.Plains:
    default:
      return 'spirit_valley';
  }
}

/**
 * Pure deterministic lookup bridging continuous world coordinates (wx, wy)
 * back to the enclosing Macro World Atlas cell, Qi field, tier, and nearest site.
 */
export function getMacroRegionSummary(
  atlas: MacroAtlas,
  wx: number,
  wy: number,
): MacroRegionSummary {
  const { mx, my, idx } = worldToMacroCell(wx, wy);
  const macroBiome = atlas.biome[idx] ?? MacroBiome.Plains;
  const qiField = atlas.qiField[idx] ?? 0;
  const regionTier = Number(Math.min(10, Math.max(0.5, (qiField / 255) * 6)).toFixed(2));

  let nearestSite: MacroSite | null = null;
  let bestDistSq = Infinity;
  for (const site of atlas.sites) {
    const dSq = (site.mx - mx) ** 2 + (site.my - my) ** 2;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      nearestSite = site;
    }
  }

  return {
    mx,
    my,
    macroBiome,
    tacticalBiome: mapMacroBiomeToTacticalBiome(macroBiome),
    qiField,
    regionTier,
    nearestSite,
  };
}
