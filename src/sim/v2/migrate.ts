import type { BiomeId } from '../data/v2/biomes';
import { CHUNK_TILES, generateChunk, type WorldChunk } from '../world/chunk';
import { computeVisibility } from '../world/los';
import { validateWorldState } from './invariants';
import { deriveVeteranDiscoveryFlags } from './discovery';
import { CURRENT_V2_VERSION, createInitialWorldState, type WorldState } from './state';
import { MAX_ACTIVE_ARCS } from '../v3/arcs';
import { MAX_LEGACY_ARCHIVE } from '../v3/legacy';
import { MAX_NOTABLE_NPCS, MAX_NPC_MEMORIES } from '../v3/npcs';
import { isValidPlaneId } from '../v3/planes';

export interface SerializedChunk {
  cx: number;
  cy: number;
  biome: BiomeId;
  terrain: number[];
  elevation: number[];
  surface: number[];
  surfaceTtl: number[];
  qiDensity: number[];
  visibility: number[];
}

export interface SerializedWorldState extends Omit<WorldState, 'chunks'> {
  dirtyChunks: Record<string, SerializedChunk>;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function serializeWorldState(state: WorldState): SerializedWorldState {
  validateWorldState(state);
  const dirtyChunks: Record<string, SerializedChunk> = {};
  for (const key of state.dirtyChunkKeys) {
    const ch = state.chunks.get(key);
    if (!ch) continue;
    dirtyChunks[key] = {
      cx: ch.cx,
      cy: ch.cy,
      biome: ch.biome,
      terrain: Array.from(ch.terrain),
      elevation: Array.from(ch.elevation),
      surface: Array.from(ch.surface),
      surfaceTtl: Array.from(ch.surfaceTtl),
      qiDensity: Array.from(ch.qiDensity),
      visibility: Array.from(ch.visibility),
    };
  }
  const { chunks: _omit, ...rest } = state;
  return {
    ...rest,
    dirtyChunks,
  };
}

function hydrateChunk(raw: SerializedChunk): WorldChunk {
  if (
    !Number.isInteger(raw.cx) ||
    !Number.isInteger(raw.cy) ||
    typeof raw.biome !== 'string' ||
    !Array.isArray(raw.terrain) ||
    raw.terrain.length !== CHUNK_TILES ||
    !Array.isArray(raw.elevation) ||
    raw.elevation.length !== CHUNK_TILES ||
    !Array.isArray(raw.surface) ||
    raw.surface.length !== CHUNK_TILES ||
    !Array.isArray(raw.surfaceTtl) ||
    raw.surfaceTtl.length !== CHUNK_TILES ||
    !Array.isArray(raw.qiDensity) ||
    raw.qiDensity.length !== CHUNK_TILES ||
    !Array.isArray(raw.visibility) ||
    raw.visibility.length !== CHUNK_TILES
  ) {
    throw new Error('Corrupted chunk payload');
  }
  return {
    cx: raw.cx,
    cy: raw.cy,
    biome: raw.biome,
    terrain: new Uint8Array(raw.terrain),
    elevation: new Int8Array(raw.elevation),
    surface: new Uint8Array(raw.surface),
    surfaceTtl: new Uint8Array(raw.surfaceTtl),
    qiDensity: new Uint8Array(raw.qiDensity),
    visibility: new Uint8Array(raw.visibility),
  };
}

export function migrateWorldState(raw: unknown): WorldState {
  if (!isPlainRecord(raw)) {
    throw new Error('World save must be a plain object');
  }
  const version = raw.version;
  if (version !== CURRENT_V2_VERSION) {
    throw new Error(`Unsupported world save version: ${String(version)}`);
  }

  const base = createInitialWorldState(
    typeof raw.worldSeed === 'number' ? raw.worldSeed : undefined,
  );
  const dirtyRaw = raw.dirtyChunks;
  if (!isPlainRecord(dirtyRaw)) {
    throw new Error('World save missing dirtyChunks');
  }

  const chunks = new Map<string, WorldChunk>();
  for (const [key, val] of Object.entries(dirtyRaw)) {
    if (!isPlainRecord(val)) {
      throw new Error(`Invalid chunk entry ${key}`);
    }
    chunks.set(key, hydrateChunk(val as unknown as SerializedChunk));
  }

  if (!chunks.has('0,0')) {
    chunks.set('0,0', generateChunk(base.worldSeed, 0, 0));
  }

  if (
    !isPlainRecord(raw.turnEconomy) ||
    !isPlainRecord(raw.camp) ||
    !isPlainRecord(raw.cultivator) ||
    !isPlainRecord(raw.protoSkills) ||
    !isPlainRecord(raw.inventory) ||
    !isPlainRecord(raw.entities) ||
    !Array.isArray(raw.entities.slots) ||
    !isPlainRecord(raw.weather) ||
    !Array.isArray(raw.chronicle)
  ) {
    throw new Error('World save missing required sections');
  }

  const { dirtyChunks: _omit, ...rest } = raw as unknown as SerializedWorldState;
  const rawCult = rest.cultivator as Partial<WorldState['cultivator']>;
  const safeActivePaths =
    Array.isArray(rawCult.activePaths) && rawCult.activePaths.every((p) => typeof p === 'string')
      ? rawCult.activePaths
      : base.cultivator.activePaths;
  const safePathStages = isPlainRecord(rawCult.pathStages)
    ? Object.fromEntries(
        Object.entries(rawCult.pathStages).filter(
          (entry): entry is [string, number] =>
            typeof entry[1] === 'number' && Number.isInteger(entry[1]) && entry[1] >= 0,
        ),
      )
    : base.cultivator.pathStages;
  const candidate: WorldState = {
    ...base,
    ...rest,
    worldMinutes: rest.worldMinutes === undefined ? 0 : rest.worldMinutes,
    cultivator: {
      ...base.cultivator,
      ...rawCult,
      startingAgeYears:
        rawCult.startingAgeYears === undefined
          ? typeof rawCult.ageYears === 'number'
            ? rawCult.ageYears
            : base.cultivator.ageYears
          : rawCult.startingAgeYears,
      birthWorldMinutes:
        rawCult.birthWorldMinutes === undefined ? 0 : rawCult.birthWorldMinutes,
      activePaths: safeActivePaths,
      pathStages: safePathStages,
      foundationGrade:
        typeof rawCult.foundationGrade === 'string' &&
        ['Flawed', 'Common', 'Earth', 'Heaven', 'Perfect'].includes(rawCult.foundationGrade)
          ? rawCult.foundationGrade
          : base.cultivator.foundationGrade,
      cognitiveStability:
        typeof rawCult.cognitiveStability === 'number' &&
        Number.isFinite(rawCult.cognitiveStability)
          ? Math.max(0, Math.min(100, rawCult.cognitiveStability))
          : base.cultivator.cognitiveStability,
      astralLayer:
        typeof rawCult.astralLayer === 'number' &&
        Number.isInteger(rawCult.astralLayer) &&
        rawCult.astralLayer >= 0
          ? rawCult.astralLayer
          : base.cultivator.astralLayer,
    },
    chunks,
    version: CURRENT_V2_VERSION,
    currentPlane: isValidPlaneId(raw.currentPlane) ? raw.currentPlane : 0,
    generation:
      typeof raw.generation === 'number' && Number.isInteger(raw.generation) && raw.generation >= 1
        ? raw.generation
        : 1,
    legacyArchive: Array.isArray(raw.legacyArchive)
      ? raw.legacyArchive
          .filter(
            (r): r is WorldState['legacyArchive'][number] =>
              isPlainRecord(r) &&
              typeof r.generation === 'number' &&
              Number.isInteger(r.generation) &&
              r.generation >= 1 &&
              typeof r.peakTier === 'number' &&
              Number.isFinite(r.peakTier) &&
              r.peakTier >= 0 &&
              r.peakTier <= 10 &&
              typeof r.ageYears === 'number' &&
              Number.isFinite(r.ageYears) &&
              r.ageYears >= 0 &&
              typeof r.causeOfDeath === 'string' &&
              typeof r.finalWx === 'number' &&
              Number.isInteger(r.finalWx) &&
              typeof r.finalWy === 'number' &&
              Number.isInteger(r.finalWy) &&
              typeof r.primaryPath === 'string',
          )
          .slice(-MAX_LEGACY_ARCHIVE)
      : [],
    activeArcs: Array.isArray(raw.activeArcs)
      ? raw.activeArcs
          .filter(
            (a): a is WorldState['activeArcs'][number] =>
              isPlainRecord(a) &&
              typeof a.id === 'string' &&
              a.id.trim().length > 0 &&
              typeof a.arcDefId === 'string' &&
              a.arcDefId.trim().length > 0 &&
              typeof a.stageIndex === 'number' &&
              Number.isInteger(a.stageIndex) &&
              a.stageIndex >= 0 &&
              typeof a.elapsedHours === 'number' &&
              Number.isFinite(a.elapsedHours) &&
              a.elapsedHours >= 0 &&
              typeof a.mx === 'number' &&
              Number.isInteger(a.mx) &&
              a.mx >= 0 &&
              a.mx <= 255 &&
              typeof a.my === 'number' &&
              Number.isInteger(a.my) &&
              a.my >= 0 &&
              a.my <= 255,
          )
          .slice(0, MAX_ACTIVE_ARCS)
      : [],
    notableNpcs: (() => {
      if (!Array.isArray(raw.notableNpcs)) return base.notableNpcs;
      const validKinds = new Set(['greet', 'spar', 'gift', 'trade']);
      const parsed = raw.notableNpcs
        .filter(
          (n): n is WorldState['notableNpcs'][number] =>
            isPlainRecord(n) &&
            typeof n.id === 'string' &&
            n.id.trim().length > 0 &&
            typeof n.name === 'string' &&
            n.name.trim().length > 0 &&
            typeof n.role === 'string' &&
            typeof n.faction === 'string' &&
            typeof n.trait === 'string' &&
            typeof n.goal === 'string' &&
            typeof n.mx === 'number' &&
            Number.isInteger(n.mx) &&
            typeof n.my === 'number' &&
            Number.isInteger(n.my) &&
            typeof n.powerTier === 'number' &&
            Number.isFinite(n.powerTier) &&
            n.powerTier >= 0 &&
            n.powerTier <= 10 &&
            typeof n.favor === 'number' &&
            Number.isFinite(n.favor) &&
            n.favor >= -100 &&
            n.favor <= 100 &&
            typeof n.grudge === 'number' &&
            Number.isFinite(n.grudge) &&
            n.grudge >= 0 &&
            n.grudge <= 100 &&
            Array.isArray(n.memories),
        )
        .map((n) => ({
          ...n,
          memories: n.memories
            .filter(
              (m): m is WorldState['notableNpcs'][number]['memories'][number] =>
                isPlainRecord(m) &&
                typeof m.tick === 'number' &&
                Number.isFinite(m.tick) &&
                m.tick >= 0 &&
                typeof m.kind === 'string' &&
                validKinds.has(m.kind) &&
                typeof m.summary === 'string',
            )
            .slice(-MAX_NPC_MEMORIES),
        }))
        .slice(0, MAX_NOTABLE_NPCS);
      return parsed.length > 0 ? parsed : base.notableNpcs;
    })(),
  };

  if (raw.discoveryFlags === undefined) {
    candidate.discoveryFlags = deriveVeteranDiscoveryFlags(candidate);
  }

  validateWorldState(candidate);
  const p = candidate.entities.slots[0];
  if (p) {
    computeVisibility(candidate.chunks, candidate.worldSeed, p.wx, p.wy, 7);
  }
  return candidate;
}
