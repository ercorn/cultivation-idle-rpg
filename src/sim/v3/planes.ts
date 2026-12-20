import { CHUNK_SIZE } from '../world/chunk';
import { CHUNKS_PER_MACRO, MACRO_SIZE } from './macroAtlas';

export type PlaneId = 0 | 1 | 2 | 3 | 4;

export interface PlaneDef {
  readonly id: PlaneId;
  readonly name: string;
  readonly qiMult: number;
  readonly hazardLevel: number;
  readonly minRecommendedTier: number;
  readonly description: string;
}

export const PLANE_DEFS: Readonly<Record<PlaneId, PlaneDef>> = {
  0: {
    id: 0,
    name: 'Mortal Super-Continent',
    qiMult: 1.0,
    hazardLevel: 0,
    minRecommendedTier: 0.0,
    description: 'The vast starting continent hosting all mortal sects, academies, and kingdoms.',
  },
  1: {
    id: 1,
    name: 'Spirit World',
    qiMult: 1.8,
    hazardLevel: 2,
    minRecommendedTier: 2.0,
    description: 'Layered spirit reflection overlapping mist coastlines and ancient altars.',
  },
  2: {
    id: 2,
    name: 'Astral River',
    qiMult: 2.2,
    hazardLevel: 3,
    minRecommendedTier: 3.0,
    description: 'High-pressure starlight current granting potent traits at escalating backlash risk.',
  },
  3: {
    id: 3,
    name: 'Starry Sky',
    qiMult: 2.8,
    hazardLevel: 4,
    minRecommendedTier: 5.0,
    description: 'Void expanses connecting drifting worlds, fortresses, and ancient remnants.',
  },
  4: {
    id: 4,
    name: 'Immortal / Dao Realms',
    qiMult: 4.0,
    hazardLevel: 5,
    minRecommendedTier: 7.0,
    description: 'Apex planes saturated with source essence and sovereign tribulations.',
  },
};

export function isValidPlaneId(value: unknown): value is PlaneId {
  return value === 0 || value === 1 || value === 2 || value === 3 || value === 4;
}

const TILES_PER_MACRO = CHUNK_SIZE * CHUNKS_PER_MACRO; // 128

/**
 * Maps continuous world tile coordinates (wx, wy) onto the 256x256 Macro World Atlas.
 * World origin (0, 0) sits at the center cell (128, 128).
 */
export function worldToMacroCell(
  wx: number,
  wy: number,
): { mx: number; my: number; idx: number } {
  const half = Math.floor(MACRO_SIZE / 2);
  const rawMx = half + Math.floor(wx / TILES_PER_MACRO);
  const rawMy = half + Math.floor(wy / TILES_PER_MACRO);
  const mx = Math.max(0, Math.min(MACRO_SIZE - 1, rawMx));
  const my = Math.max(0, Math.min(MACRO_SIZE - 1, rawMy));
  return { mx, my, idx: my * MACRO_SIZE + mx };
}
