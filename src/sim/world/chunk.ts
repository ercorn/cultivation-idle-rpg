import { BIOMES_TABLE, type BiomeDef, type BiomeId } from '../data/v2/biomes';
import { SurfaceId, TerrainId } from '../data/v2/surfaces';
import { nextUint32, normalizeSeed } from '../rng';

export const CHUNK_SIZE = 32;
export const CHUNK_TILES = CHUNK_SIZE * CHUNK_SIZE;

export interface WorldChunk {
  cx: number;
  cy: number;
  biome: BiomeId;
  terrain: Uint8Array;
  elevation: Int8Array;
  surface: Uint8Array;
  surfaceTtl: Uint8Array;
  qiDensity: Uint8Array;
  visibility: Uint8Array;
}

export function chunkKey(cx: number, cy: number, planeId = 0): string {
  return planeId > 0 ? `p${planeId}:${cx},${cy}` : `${cx},${cy}`;
}

export function worldToChunk(
  wx: number,
  wy: number,
): { cx: number; cy: number; lx: number; ly: number; idx: number } {
  const cx = Math.floor(wx / CHUNK_SIZE);
  const cy = Math.floor(wy / CHUNK_SIZE);
  const lx = ((wx % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
  const ly = ((wy % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
  return { cx, cy, lx, ly, idx: ly * CHUNK_SIZE + lx };
}

export function hashChunkSeed(worldSeed: number, cx: number, cy: number, planeId = 0): number {
  let h = normalizeSeed(worldSeed);
  h = Math.imul(h ^ (cx | 0), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (cy | 0), 0xc2b2ae35) >>> 0;
  if (planeId > 0) {
    h = Math.imul(h ^ (planeId | 0), 0x27d4eb2d) >>> 0;
  }
  h ^= h >>> 16;
  return normalizeSeed(h);
}

const BIOME_KEYS: readonly BiomeId[] = [
  'spirit_valley',
  'misty_forest',
  'crimson_gorge',
  'ancient_ruins',
];

export function pickChunkBiome(worldSeed: number, cx: number, cy: number): BiomeDef {
  if (cx === 0 && cy === 0) {
    return BIOMES_TABLE.spirit_valley;
  }
  const [, val] = nextUint32(hashChunkSeed(worldSeed, cx, cy));
  const id = BIOME_KEYS[val % BIOME_KEYS.length] ?? 'spirit_valley';
  return BIOMES_TABLE[id];
}

export function generateChunk(worldSeed: number, cx: number, cy: number, planeId = 0): WorldChunk {
  const biome = pickChunkBiome(worldSeed, cx, cy);
  let rng = hashChunkSeed(worldSeed, cx, cy, planeId);

  const terrain = new Uint8Array(CHUNK_TILES);
  const elevation = new Int8Array(CHUNK_TILES);
  const surface = new Uint8Array(CHUNK_TILES);
  const surfaceTtl = new Uint8Array(CHUNK_TILES);
  const qiDensity = new Uint8Array(CHUNK_TILES);
  const visibility = new Uint8Array(CHUNK_TILES);

  for (let ly = 0; ly < CHUNK_SIZE; ly++) {
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const idx = ly * CHUNK_SIZE + lx;
      let roll: number;
      [rng, roll] = nextUint32(rng);
      const pct = roll % 100;

      let elevVal: number;
      [rng, elevVal] = nextUint32(rng);
      elevation[idx] = (elevVal % 3) - 1; // -1..+1 natural undulation

      let qiJitter: number;
      [rng, qiJitter] = nextUint32(rng);
      qiDensity[idx] = Math.min(255, Math.max(0, biome.baseQiDensity + ((qiJitter % 21) - 10)));

      if (pct < biome.wallDensityPct) {
        terrain[idx] = TerrainId.StoneWall;
        elevation[idx] = 2;
      } else if (pct < biome.wallDensityPct + biome.treeDensityPct) {
        terrain[idx] = TerrainId.Tree;
      } else if (pct < biome.wallDensityPct + biome.treeDensityPct + biome.waterDensityPct) {
        terrain[idx] = TerrainId.Water;
        elevation[idx] = -1;
        surface[idx] = SurfaceId.SpiritWater;
        surfaceTtl[idx] = 255;
      } else if (
        pct <
        biome.wallDensityPct + biome.treeDensityPct + biome.waterDensityPct + biome.veinChancePct
      ) {
        terrain[idx] = TerrainId.SpiritVein;
        qiDensity[idx] = Math.min(255, biome.baseQiDensity + 90);
      } else {
        terrain[idx] = biome.id === 'ancient_ruins' ? TerrainId.RuinFloor : TerrainId.Grass;
      }
    }
  }

  // Guarantee Sanctuary clearing at world origin (0, 0)
  if (cx === 0 && cy === 0) {
    for (let ly = 0; ly < 4; ly++) {
      for (let lx = 0; lx < 4; lx++) {
        const idx = ly * CHUNK_SIZE + lx;
        terrain[idx] = TerrainId.Grass;
        elevation[idx] = 0;
        surface[idx] = SurfaceId.None;
        surfaceTtl[idx] = 0;
      }
    }
    terrain[0] = TerrainId.CampArray;
    qiDensity[0] = 60;
  }

  // Scale ambient Qi richness on upper planes (planeId 0 stays byte-identical with v2)
  if (planeId > 0) {
    const planeQiMults = [1.0, 1.8, 2.2, 2.8, 4.0];
    const mult = planeQiMults[planeId] ?? 1.0;
    for (let i = 0; i < CHUNK_TILES; i++) {
      qiDensity[i] = Math.min(255, Math.round(qiDensity[i]! * mult));
    }
  }

  return {
    cx,
    cy,
    biome: biome.id,
    terrain,
    elevation,
    surface,
    surfaceTtl,
    qiDensity,
    visibility,
  };
}

export function getOrCreateChunk(
  chunks: Map<string, WorldChunk>,
  worldSeed: number,
  cx: number,
  cy: number,
  planeId = 0,
): WorldChunk {
  const key = chunkKey(cx, cy, planeId);
  const existing = chunks.get(key);
  if (existing) {
    return existing;
  }
  const created = generateChunk(worldSeed, cx, cy, planeId);
  chunks.set(key, created);
  return created;
}

export function cloneChunk(chunk: WorldChunk): WorldChunk {
  return {
    cx: chunk.cx,
    cy: chunk.cy,
    biome: chunk.biome,
    terrain: new Uint8Array(chunk.terrain),
    elevation: new Int8Array(chunk.elevation),
    surface: new Uint8Array(chunk.surface),
    surfaceTtl: new Uint8Array(chunk.surfaceTtl),
    qiDensity: new Uint8Array(chunk.qiDensity),
    visibility: new Uint8Array(chunk.visibility),
  };
}

export function cloneChunksMap(chunks: Map<string, WorldChunk>): Map<string, WorldChunk> {
  const next = new Map<string, WorldChunk>();
  for (const [key, chunk] of chunks.entries()) {
    next.set(key, cloneChunk(chunk));
  }
  return next;
}
