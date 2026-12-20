import { isTerrainWalkable } from '../data/v2/surfaces';
import { despawnEntity, getEntitySlotAt } from '../entities/entityTable';
import { appendChronicle, markChunkDirty, type WorldState } from '../v2/state';
import { chunkKey, cloneChunksMap, getOrCreateChunk, worldToChunk } from '../world/chunk';
import { computeVisibility } from '../world/los';
import { getNormalizedPowerTier } from './paths';

export const MAX_LEGACY_ARCHIVE = 32;

export interface LegacyRecord {
  readonly generation: number;
  readonly peakTier: number;
  readonly ageYears: number;
  readonly causeOfDeath: string;
  readonly finalWx: number;
  readonly finalWy: number;
  readonly primaryPath: string;
}

/**
 * Transitions into the next lifetime while preserving the persistent world
 * (worldSeed, chunks, dirtyChunkKeys, camp) and archiving the fallen cultivator.
 */
export function reincarnateIntoNextLifetime(
  state: WorldState,
  causeOfDeath: string,
): WorldState {
  const player = state.entities.slots[0]!;
  const safeCause = causeOfDeath.trim() || 'Unknown catastrophe';
  const peakTier = getNormalizedPowerTier(state.cultivator.pathStages);
  const primaryPath = state.cultivator.activePaths[0] ?? 'orthodox_qi';

  const record: LegacyRecord = {
    generation: state.generation,
    peakTier,
    ageYears: Math.round(state.cultivator.ageYears * 10) / 10,
    causeOfDeath: safeCause,
    finalWx: player.wx,
    finalWy: player.wy,
    primaryPath,
  };

  const combinedArchive = [...state.legacyArchive, record];
  const nextArchive =
    combinedArchive.length > MAX_LEGACY_ARCHIVE
      ? combinedArchive.slice(combinedArchive.length - MAX_LEGACY_ARCHIVE)
      : combinedArchive;

  // Ensure camp tile is clear of any non-player occupant before placing the new mortal
  let nextEntities = {
    ...state.entities,
    slots: [...state.entities.slots],
  };
  const occupantSlot = getEntitySlotAt(nextEntities, state.camp.wx, state.camp.wy);
  if (occupantSlot > 0) {
    const occ = nextEntities.slots[occupantSlot]!;
    let relocated = false;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nx = state.camp.wx + dx;
      const ny = state.camp.wy + dy;
      const pos = worldToChunk(nx, ny);
      const ch = state.chunks.get(chunkKey(pos.cx, pos.cy, 0));
      const walkable = ch ? isTerrainWalkable(ch.terrain[pos.idx]!) : true;
      if (walkable && getEntitySlotAt(nextEntities, nx, ny) === -1) {
        nextEntities.slots[occupantSlot] = { ...occ, wx: nx, wy: ny };
        relocated = true;
        break;
      }
    }
    if (!relocated) {
      nextEntities = despawnEntity(nextEntities, occupantSlot);
    }
  }

  // Ensure player slot 0 is reset at Sanctuary Camp on Mortal plane (0)
  nextEntities.slots[0] = {
    ...player,
    wx: state.camp.wx,
    wy: state.camp.wy,
    hp: 60,
    maxHp: 60,
    qi: 0,
    qiCap: 50,
    stamina: 100,
    maxStamina: 100,
    atk: 6,
    def: 2,
    speed: 10,
    statusMask: 0,
    intent: { kind: 'idle', targetWx: state.camp.wx, targetWy: state.camp.wy, label: 'Awakened' },
  };

  // Clone chunks Map for COW safety and recompute visibility at camp on Mortal plane
  const nextChunks = cloneChunksMap(state.chunks);
  const campPos = worldToChunk(state.camp.wx, state.camp.wy);
  const campKey = chunkKey(campPos.cx, campPos.cy, 0);
  let nextDirty = state.dirtyChunkKeys;
  if (!nextChunks.has(campKey)) {
    getOrCreateChunk(nextChunks, state.worldSeed, campPos.cx, campPos.cy, 0);
    nextDirty = markChunkDirty(nextDirty, campKey);
  }
  computeVisibility(nextChunks, state.worldSeed, state.camp.wx, state.camp.wy, 7, 0);

  const nextGeneration = state.generation + 1;
  return appendChronicle(
    {
      ...state,
      currentPlane: 0,
      generation: nextGeneration,
      legacyArchive: nextArchive,
      chunks: nextChunks,
      dirtyChunkKeys: nextDirty,
      entities: nextEntities,
      turnEconomy: {
        ...state.turnEconomy,
        movePoints: state.turnEconomy.maxMovePoints,
        hasAction: true,
        hasSwift: true,
      },
      cultivator: {
        ...state.cultivator,
        ageYears: 16,
        lifespanYears: 100,
        realmIndex: 0,
        comprehension: 0,
        comprehensionCap: 50,
        instability: 0,
        hunger: state.cultivator.maxHunger,
        foundationQuality: 0,
        foundationGrade: 'Common',
        cognitiveStability: 100,
        astralLayer: 0,
        bodyStage: 0,
        bloodlineId: null,
        bloodlinePurity: 0,
        digestionProgress: 0,
        activePaths: ['orthodox_qi'],
        pathStages: { orthodox_qi: 0 },
      },
    },
    {
      kind: 'discovery',
      message: `Generation ${nextGeneration} awakens at camp. Prior life (${safeCause}, Tier ${peakTier.toFixed(1)}) archived.`,
      wx: state.camp.wx,
      wy: state.camp.wy,
    },
  );
}
