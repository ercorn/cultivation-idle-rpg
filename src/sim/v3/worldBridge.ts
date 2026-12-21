import type { BiomeId } from '../data/v2/biomes';
import { MacroBiome, type MacroAtlas, type MacroSite } from './macroAtlas';
import { worldToMacroCell } from './planes';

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
