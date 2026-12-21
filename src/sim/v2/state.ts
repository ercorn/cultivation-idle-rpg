import type { CampPracticeId } from '../data/v2/skills';
import {
  createEntityTable,
  spawnEntity,
  type EntityTable,
} from '../entities/entityTable';
import { createInitialProtoSkills, type ProtoSkillMap } from '../entities/skills';
import { normalizeSeed } from '../rng';
import {
  chunkKey,
  generateChunk,
  type WorldChunk,
} from '../world/chunk';
import { computeVisibility } from '../world/los';
import { createInitialWeather, type WeatherState } from '../world/weather';
import type { ActiveArcInstance } from '../v3/arcs';
import { seedInitialNotableNpcs, type NotableNpc } from '../v3/npcs';
import type { FoundationGrade } from '../v3/hooks';
import type { LegacyRecord } from '../v3/legacy';
import type { PlaneId } from '../v3/planes';
import type { DiscoveryFlagId } from './discovery';

export const CURRENT_V2_VERSION = 2;
export const MAX_CHRONICLE_ENTRIES = 100;

export interface ChronicleEntry {
  tick: number;
  worldMinutes?: number;
  kind: 'info' | 'combat' | 'discovery' | 'weather' | 'warning';
  message: string;
  wx?: number;
  wy?: number;
}

export interface WorldState {
  version: number;
  worldSeed: number;
  rngState: number;
  worldTick: number;
  worldMinutes?: number;
  worldBundleId?: string;
  discoveryFlags?: Partial<Record<DiscoveryFlagId, number>>;
  gravelyInjuredUntilMin?: number;
  seclusionStreak?: number;
  lastSavedAtMs: number;
  turnEconomy: {
    movePoints: number;
    maxMovePoints: number;
    hasAction: boolean;
    hasSwift: boolean;
  };
  camp: {
    wx: number;
    wy: number;
    practiceId: CampPracticeId;
    discoveredPractices: CampPracticeId[];
  };
  cultivator: {
    ageYears: number;
    startingAgeYears?: number;
    birthWorldMinutes?: number;
    lifespanYears: number;
    realmIndex: number;
    comprehension: number;
    comprehensionCap: number;
    instability: number;
    hunger: number;
    maxHunger: number;
    equippedWeaponId: string | null;
    weaponDurability: number;
    equippedArmorId: string | null;
    armorDurability: number;
    foundationQuality: number;
    bodyStage: number;
    bloodlineId: string | null;
    bloodlinePurity: number;
    digestionProgress: number;
    knownAbilities: string[];
    activePaths: string[];
    pathStages: Record<string, number>;
    foundationGrade: FoundationGrade;
    cognitiveStability: number;
    astralLayer: number;
  };
  protoSkills: ProtoSkillMap;
  inventory: {
    spiritStones: number;
    items: Record<string, number>;
  };
  entities: EntityTable;
  chunks: Map<string, WorldChunk>;
  dirtyChunkKeys: string[];
  weather: WeatherState;
  chronicle: ChronicleEntry[];
  currentPlane: PlaneId;
  generation: number;
  legacyArchive: LegacyRecord[];
  activeArcs: ActiveArcInstance[];
  notableNpcs: NotableNpc[];
}

export function appendChronicle(
  state: WorldState,
  entry: Omit<ChronicleEntry, 'tick'>,
): WorldState {
  const nextEntry: ChronicleEntry = {
    tick: state.worldTick,
    ...entry,
  };
  const combined = [...state.chronicle, nextEntry];
  const trimmed =
    combined.length > MAX_CHRONICLE_ENTRIES
      ? combined.slice(combined.length - MAX_CHRONICLE_ENTRIES)
      : combined;
  return {
    ...state,
    chronicle: trimmed,
  };
}

export function markChunkDirty(dirtyKeys: readonly string[], key: string): string[] {
  if (dirtyKeys.includes(key)) {
    return dirtyKeys as string[];
  }
  return [...dirtyKeys, key];
}

export function createInitialWorldState(seed = 0x517cc1b7, savedAtMs = 0): WorldState {
  const worldSeed = normalizeSeed(seed);
  const chunks = new Map<string, WorldChunk>();
  const startKey = chunkKey(0, 0);
  chunks.set(startKey, generateChunk(worldSeed, 0, 0));

  let entities = createEntityTable();
  const wolf = spawnEntity(entities, {
    kind: 'mist_wolf',
    faction: 'beast',
    wx: 6,
    wy: 3,
    hp: 28,
    maxHp: 28,
    qi: 0,
    qiCap: 0,
    stamina: 50,
    maxStamina: 50,
    atk: 6,
    def: 1,
    speed: 9,
    ownerSlot: null,
  });
  if (wolf) {
    entities = wolf.table;
  }

  computeVisibility(chunks, worldSeed, 0, 0, 7);

  return {
    version: CURRENT_V2_VERSION,
    worldSeed,
    rngState: worldSeed,
    worldTick: 0,
    lastSavedAtMs: savedAtMs,
    turnEconomy: {
      movePoints: 3,
      maxMovePoints: 3,
      hasAction: true,
      hasSwift: true,
    },
    camp: {
      wx: 0,
      wy: 0,
      practiceId: 'rest',
      discoveredPractices: ['rest', 'forage'],
    },
    cultivator: {
      ageYears: 16,
      lifespanYears: 100,
      realmIndex: 0,
      comprehension: 0,
      comprehensionCap: 50,
      instability: 0,
      hunger: 100,
      maxHunger: 100,
      equippedWeaponId: 'iron_blade',
      weaponDurability: 40,
      equippedArmorId: 'leather_coat',
      armorDurability: 50,
      foundationQuality: 0,
      bodyStage: 0,
      bloodlineId: null,
      bloodlinePurity: 0,
      digestionProgress: 0,
      knownAbilities: ['basic_strike', 'shove', 'ember_spark', 'quick_step'],
      activePaths: ['orthodox_qi'],
      pathStages: { orthodox_qi: 0 },
      foundationGrade: 'Common',
      cognitiveStability: 100,
      astralLayer: 0,
    },
    protoSkills: createInitialProtoSkills(),
    inventory: {
      spiritStones: 10,
      items: {
        wild_fruit: 2,
        spirit_herb: 2,
        qi_breathing_scroll: 1,
        wind_pennant: 1,
        undying_skin_slip: 1,
      },
    },
    entities,
    chunks,
    dirtyChunkKeys: [startKey],
    weather: createInitialWeather(),
    currentPlane: 0,
    generation: 1,
    legacyArchive: [],
    activeArcs: [],
    notableNpcs: seedInitialNotableNpcs(worldSeed),
    chronicle: [
      {
        tick: 0,
        kind: 'info',
        message: 'You awaken at a quiet clearing with a worn blade and faint rumours of immortals.',
        wx: 0,
        wy: 0,
      },
    ],
  };
}
