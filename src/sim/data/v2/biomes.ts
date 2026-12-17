export type BiomeId = 'spirit_valley' | 'misty_forest' | 'crimson_gorge' | 'ancient_ruins';

export interface BiomeDef {
  readonly id: BiomeId;
  readonly name: string;
  readonly wallDensityPct: number;
  readonly treeDensityPct: number;
  readonly waterDensityPct: number;
  readonly veinChancePct: number;
  readonly baseQiDensity: number;
}

export const BIOMES_TABLE: Readonly<Record<BiomeId, BiomeDef>> = {
  spirit_valley: {
    id: 'spirit_valley',
    name: 'Spirit Valley',
    wallDensityPct: 6,
    treeDensityPct: 10,
    waterDensityPct: 5,
    veinChancePct: 2,
    baseQiDensity: 35,
  },
  misty_forest: {
    id: 'misty_forest',
    name: 'Misty Forest',
    wallDensityPct: 4,
    treeDensityPct: 24,
    waterDensityPct: 8,
    veinChancePct: 1,
    baseQiDensity: 28,
  },
  crimson_gorge: {
    id: 'crimson_gorge',
    name: 'Crimson Gorge',
    wallDensityPct: 16,
    treeDensityPct: 3,
    waterDensityPct: 2,
    veinChancePct: 3,
    baseQiDensity: 55,
  },
  ancient_ruins: {
    id: 'ancient_ruins',
    name: 'Ancient Ruins',
    wallDensityPct: 18,
    treeDensityPct: 4,
    waterDensityPct: 4,
    veinChancePct: 4,
    baseQiDensity: 65,
  },
} as const;
