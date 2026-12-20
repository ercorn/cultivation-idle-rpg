import { isTerrainWalkable } from '../data/v2/surfaces';
import { SPECIES_V3, type SpeciesDef } from '../data/v3/ecology';
import {
  MAX_ENTITIES,
  getEntitySlotAt,
  spawnEntity,
  type EntityTable,
} from '../entities/entityTable';
import { nextUint32 } from '../rng';
import { CHUNK_SIZE, hashChunkSeed, type WorldChunk } from '../world/chunk';

/**
 * Deterministically populates a chunk with biome-appropriate wildlife, predators,
 * bloodline beasts, and wandering faction patrols without mutating the input EntityTable.
 */
export function spawnEcologyForChunk(
  table: EntityTable,
  chunk: WorldChunk,
  worldSeed: number,
  cx: number,
  cy: number,
  regionTier: number,
  maxSpawns = 3,
): EntityTable {
  const safeMax = Math.max(0, Math.min(8, Math.floor(maxSpawns)));
  if (safeMax === 0 || table.activeCount >= MAX_ENTITIES) {
    return table;
  }

  const candidates: SpeciesDef[] = Object.values(SPECIES_V3).filter(
    (s) =>
      s.biomes.includes(chunk.biome) &&
      regionTier >= s.minTier &&
      regionTier <= s.maxTier,
  );
  if (candidates.length === 0) {
    return table;
  }

  let current = table;
  let rng = hashChunkSeed(worldSeed ^ 0x51a7f00d, cx, cy);
  let spawnedCount = 0;

  for (let attempt = 0; attempt < safeMax * 8 && spawnedCount < safeMax; attempt++) {
    if (current.activeCount >= MAX_ENTITIES) break;
    let rPick: number;
    let rX: number;
    let rY: number;
    [rng, rPick] = nextUint32(rng);
    [rng, rX] = nextUint32(rng);
    [rng, rY] = nextUint32(rng);

    const lx = rX % CHUNK_SIZE;
    const ly = rY % CHUNK_SIZE;
    const idx = ly * CHUNK_SIZE + lx;
    if (!isTerrainWalkable(chunk.terrain[idx]!)) continue;

    const wx = cx * CHUNK_SIZE + lx;
    const wy = cy * CHUNK_SIZE + ly;
    if (getEntitySlotAt(current, wx, wy) !== -1) continue;

    const sp = candidates[rPick % candidates.length]!;
    const tierScale = 1 + Math.max(0, regionTier - sp.minTier) * 0.25;
    const res = spawnEntity(current, {
      kind: sp.id,
      faction: sp.faction,
      wx,
      wy,
      hp: Math.max(1, Math.round(sp.hp * tierScale)),
      maxHp: Math.max(1, Math.round(sp.hp * tierScale)),
      qi: 0,
      qiCap: 0,
      stamina: 30,
      maxStamina: 30,
      atk: Math.max(1, Math.round(sp.atk * tierScale)),
      def: Math.max(0, Math.round(sp.def * tierScale)),
      speed: sp.speed,
      ownerSlot: null,
    });
    if (!res) break;
    current = res.table;
    spawnedCount++;
  }

  return current;
}
