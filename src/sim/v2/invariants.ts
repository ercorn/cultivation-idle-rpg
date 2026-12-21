import { REALMS_V2 } from '../data/v2/realms';
import { PRACTICE_DEFS, PROTO_SKILLS, type ProtoSkillId } from '../data/v2/skills';
import { MAX_ENTITIES } from '../entities/entityTable';
import { assertSim } from '../invariants';
import { assertFiniteNonNegative } from '../invariantsHelpers';
import { CHUNK_TILES } from '../world/chunk';
import { MAX_CHRONICLE_ENTRIES, type WorldState } from './state';
import { MAX_ACTIVE_ARCS } from '../v3/arcs';
import { MAX_LEGACY_ARCHIVE } from '../v3/legacy';
import { MAX_NOTABLE_NPCS, MAX_NPC_MEMORIES } from '../v3/npcs';
import { isValidPlaneId } from '../v3/planes';

export function validateWorldState(state: WorldState): void {
  assertSim(state.version === 2, 'invalid v2 version');
  assertSim(Number.isInteger(state.worldSeed) && state.worldSeed > 0, 'worldSeed must be > 0');
  assertSim(Number.isInteger(state.rngState) && state.rngState > 0, 'rngState must be > 0');
  assertFiniteNonNegative(state.worldTick, 'worldTick');
  assertFiniteNonNegative(state.lastSavedAtMs, 'lastSavedAtMs');

  // Additive v4 clock, discovery & recovery fields
  const worldMinutes = state.worldMinutes ?? 0;
  if (state.worldMinutes !== undefined) {
    assertFiniteNonNegative(state.worldMinutes, 'worldMinutes');
  }
  if (state.gravelyInjuredUntilMin !== undefined) {
    assertFiniteNonNegative(state.gravelyInjuredUntilMin, 'gravelyInjuredUntilMin');
  }
  if (state.seclusionStreak !== undefined) {
    assertSim(
      Number.isInteger(state.seclusionStreak) && state.seclusionStreak >= 0,
      'seclusionStreak must be integer >= 0',
    );
  }
  if (state.worldBundleId !== undefined) {
    assertSim(
      typeof state.worldBundleId === 'string' && state.worldBundleId.trim().length > 0,
      'worldBundleId must be a non-empty string',
    );
  }
  if (state.discoveryFlags !== undefined) {
    assertSim(
      typeof state.discoveryFlags === 'object' &&
        state.discoveryFlags !== null &&
        !Array.isArray(state.discoveryFlags),
      'discoveryFlags must be a plain record',
    );
    for (const [flagId, unlockedAt] of Object.entries(state.discoveryFlags)) {
      if (unlockedAt !== undefined) {
        assertFiniteNonNegative(unlockedAt, `discoveryFlags.${flagId}`);
      }
    }
  }

  // Turn economy
  assertFiniteNonNegative(state.turnEconomy.movePoints, 'turnEconomy.movePoints');
  assertSim(
    Number.isInteger(state.turnEconomy.maxMovePoints) && state.turnEconomy.maxMovePoints > 0,
    'turnEconomy.maxMovePoints must be > 0',
  );
  assertSim(typeof state.turnEconomy.hasAction === 'boolean', 'turnEconomy.hasAction must be boolean');
  assertSim(typeof state.turnEconomy.hasSwift === 'boolean', 'turnEconomy.hasSwift must be boolean');

  // Camp
  assertSim(Number.isInteger(state.camp.wx) && Number.isInteger(state.camp.wy), 'camp coords must be integers');
  assertSim(state.camp.practiceId in PRACTICE_DEFS, 'invalid camp practiceId');
  assertSim(
    Array.isArray(state.camp.discoveredPractices) &&
      state.camp.discoveredPractices.every((p) => p in PRACTICE_DEFS),
    'invalid discoveredPractices',
  );

  // Cultivator
  const c = state.cultivator;
  assertFiniteNonNegative(c.ageYears, 'ageYears');
  if (c.startingAgeYears !== undefined) {
    assertSim(
      Number.isFinite(c.startingAgeYears) && c.startingAgeYears > 0,
      'startingAgeYears must be finite > 0',
    );
  }
  if (c.birthWorldMinutes !== undefined) {
    assertSim(
      Number.isFinite(c.birthWorldMinutes) && c.birthWorldMinutes <= worldMinutes,
      'birthWorldMinutes must be finite <= worldMinutes',
    );
  }
  assertSim(Number.isFinite(c.lifespanYears) && c.lifespanYears > 0, 'lifespanYears must be > 0');
  assertSim(c.ageYears <= c.lifespanYears + 1e-6, 'ageYears cannot exceed lifespanYears');
  assertSim(
    Number.isInteger(c.realmIndex) && c.realmIndex >= 0 && c.realmIndex < REALMS_V2.length,
    'realmIndex out of bounds',
  );
  assertFiniteNonNegative(c.comprehension, 'comprehension');
  assertSim(Number.isFinite(c.comprehensionCap) && c.comprehensionCap > 0, 'comprehensionCap must be > 0');
  assertSim(c.comprehension <= c.comprehensionCap + 1e-6, 'comprehension exceeds cap');
  assertSim(Number.isFinite(c.instability) && c.instability >= 0 && c.instability <= 100, 'instability out of [0,100]');
  assertFiniteNonNegative(c.hunger, 'hunger');
  assertSim(Number.isFinite(c.maxHunger) && c.maxHunger > 0, 'maxHunger must be > 0');
  assertSim(c.hunger <= c.maxHunger + 1e-6, 'hunger exceeds maxHunger');
  assertFiniteNonNegative(c.weaponDurability, 'weaponDurability');
  assertFiniteNonNegative(c.armorDurability, 'armorDurability');
  assertSim(
    Number.isFinite(c.foundationQuality) && c.foundationQuality >= 0 && c.foundationQuality <= 100,
    'foundationQuality out of [0,100]',
  );
  assertSim(Number.isInteger(c.bodyStage) && c.bodyStage >= 0 && c.bodyStage <= 4, 'bodyStage out of [0,4]');
  assertSim(
    Number.isFinite(c.bloodlinePurity) && c.bloodlinePurity >= 0 && c.bloodlinePurity <= 100,
    'bloodlinePurity out of [0,100]',
  );
  assertSim(
    Number.isFinite(c.digestionProgress) && c.digestionProgress >= 0 && c.digestionProgress <= 100,
    'digestionProgress out of [0,100]',
  );
  assertSim(Array.isArray(c.knownAbilities), 'knownAbilities must be array');
  assertSim(Array.isArray(c.activePaths), 'activePaths must be array');
  assertSim(
    typeof c.pathStages === 'object' && c.pathStages !== null && !Array.isArray(c.pathStages),
    'pathStages must be record',
  );
  for (const [pathId, stage] of Object.entries(c.pathStages)) {
    assertSim(
      typeof pathId === 'string' && Number.isInteger(stage) && stage >= 0,
      `invalid pathStage for ${pathId}`,
    );
  }
  assertSim(
    ['Flawed', 'Common', 'Earth', 'Heaven', 'Perfect'].includes(c.foundationGrade),
    'invalid foundationGrade',
  );
  assertSim(
    Number.isFinite(c.cognitiveStability) && c.cognitiveStability >= 0 && c.cognitiveStability <= 100,
    'cognitiveStability out of [0,100]',
  );
  assertSim(Number.isInteger(c.astralLayer) && c.astralLayer >= 0, 'astralLayer must be integer >= 0');

  // ProtoSkills
  for (const id of Object.keys(PROTO_SKILLS) as ProtoSkillId[]) {
    const sk = state.protoSkills[id];
    assertSim(sk !== undefined && sk !== null, `missing protoSkill ${id}`);
    assertSim(Number.isInteger(sk.rank) && sk.rank >= 0, `invalid rank for ${id}`);
    assertFiniteNonNegative(sk.xp, `invalid xp for ${id}`);
  }

  // Entities
  assertSim(Array.isArray(state.entities.slots) && state.entities.slots.length === MAX_ENTITIES, 'entity slots length mismatch');
  assertSim(Number.isInteger(state.entities.nextId) && state.entities.nextId >= 1, 'entities.nextId invalid');
  const player = state.entities.slots[0];
  assertSim(player !== null && player !== undefined, 'player slot 0 missing');

  let counted = 0;
  for (let i = 0; i < MAX_ENTITIES; i++) {
    const slot = state.entities.slots[i];
    if (!slot) continue;
    counted++;
    assertSim(Number.isInteger(slot.wx) && Number.isInteger(slot.wy), `entity[${i}] coords must be integers`);
    assertSim(Number.isFinite(slot.maxHp) && slot.maxHp > 0, `entity[${i}].maxHp must be > 0`);
    assertFiniteNonNegative(slot.hp, `entity[${i}].hp`);
    assertSim(slot.hp <= slot.maxHp + 1e-6, `entity[${i}].hp exceeds maxHp`);
    assertFiniteNonNegative(slot.qiCap, `entity[${i}].qiCap`);
    assertFiniteNonNegative(slot.qi, `entity[${i}].qi`);
    assertSim(slot.qi <= slot.qiCap + 1e-6, `entity[${i}].qi exceeds qiCap`);
    assertSim(Number.isFinite(slot.maxStamina) && slot.maxStamina > 0, `entity[${i}].maxStamina must be > 0`);
    assertFiniteNonNegative(slot.stamina, `entity[${i}].stamina`);
    assertSim(slot.stamina <= slot.maxStamina + 1e-6, `entity[${i}].stamina exceeds maxStamina`);
    assertFiniteNonNegative(slot.atk, `entity[${i}].atk`);
    assertFiniteNonNegative(slot.def, `entity[${i}].def`);
    assertFiniteNonNegative(slot.speed, `entity[${i}].speed`);
  }
  assertSim(state.entities.activeCount === counted, 'entities.activeCount mismatch');

  // Chunks & Weather
  assertSim(Number.isFinite(state.weather.temperatureC), 'weather.temperatureC invalid');
  assertSim(Number.isFinite(state.weather.moisture), 'weather.moisture invalid');
  assertSim(Array.isArray(state.dirtyChunkKeys), 'dirtyChunkKeys must be array');
  for (const [k, ch] of state.chunks.entries()) {
    assertSim(Number.isInteger(ch.cx) && Number.isInteger(ch.cy), `chunk ${k} coords invalid`);
    assertSim(ch.terrain.length === CHUNK_TILES && ch.surface.length === CHUNK_TILES, `chunk ${k} buffer length invalid`);
  }

  assertFiniteNonNegative(state.inventory.spiritStones, 'spiritStones');
  for (const [id, qty] of Object.entries(state.inventory.items)) {
    assertSim(Number.isInteger(qty) && qty >= 0, `item ${id} invalid qty`);
  }
  assertSim(Array.isArray(state.chronicle) && state.chronicle.length <= MAX_CHRONICLE_ENTRIES, 'chronicle exceeds max entries');
  assertSim(isValidPlaneId(state.currentPlane), 'invalid currentPlane');
  assertSim(Number.isInteger(state.generation) && state.generation >= 1, 'generation must be integer >= 1');
  assertSim(
    Array.isArray(state.legacyArchive) && state.legacyArchive.length <= MAX_LEGACY_ARCHIVE,
    'legacyArchive exceeds max capacity',
  );
  for (let i = 0; i < state.legacyArchive.length; i++) {
    const rec = state.legacyArchive[i];
    assertSim(rec !== null && typeof rec === 'object', `legacyArchive[${i}] invalid`);
    assertSim(Number.isInteger(rec.generation) && rec.generation >= 1, `legacyArchive[${i}].generation invalid`);
    assertSim(Number.isFinite(rec.peakTier) && rec.peakTier >= 0 && rec.peakTier <= 10, `legacyArchive[${i}].peakTier invalid`);
    assertFiniteNonNegative(rec.ageYears, `legacyArchive[${i}].ageYears`);
    assertSim(typeof rec.causeOfDeath === 'string', `legacyArchive[${i}].causeOfDeath invalid`);
    assertSim(Number.isInteger(rec.finalWx) && Number.isInteger(rec.finalWy), `legacyArchive[${i}] coords invalid`);
    assertSim(typeof rec.primaryPath === 'string', `legacyArchive[${i}].primaryPath invalid`);
  }
  assertSim(
    Array.isArray(state.activeArcs) && state.activeArcs.length <= MAX_ACTIVE_ARCS,
    'activeArcs exceeds max capacity',
  );
  for (let i = 0; i < state.activeArcs.length; i++) {
    const a = state.activeArcs[i];
    assertSim(a !== null && typeof a === 'object', `activeArcs[${i}] invalid`);
    assertSim(
      typeof a.id === 'string' && a.id.trim().length > 0 && typeof a.arcDefId === 'string' && a.arcDefId.trim().length > 0,
      `activeArcs[${i}] ids invalid`,
    );
    assertSim(Number.isInteger(a.stageIndex) && a.stageIndex >= 0, `activeArcs[${i}].stageIndex invalid`);
    assertFiniteNonNegative(a.elapsedHours, `activeArcs[${i}].elapsedHours`);
    assertSim(
      Number.isInteger(a.mx) && a.mx >= 0 && a.mx <= 255 && Number.isInteger(a.my) && a.my >= 0 && a.my <= 255,
      `activeArcs[${i}] coords invalid`,
    );
  }
  assertSim(
    Array.isArray(state.notableNpcs) && state.notableNpcs.length <= MAX_NOTABLE_NPCS,
    'notableNpcs exceeds max capacity',
  );
  const validMemKinds = new Set(['greet', 'spar', 'gift', 'trade']);
  for (let i = 0; i < state.notableNpcs.length; i++) {
    const n = state.notableNpcs[i];
    assertSim(n !== null && typeof n === 'object', `notableNpcs[${i}] invalid`);
    assertSim(
      typeof n.id === 'string' && n.id.trim().length > 0 && typeof n.name === 'string' && n.name.trim().length > 0,
      `notableNpcs[${i}] ids invalid`,
    );
    assertSim(typeof n.role === 'string' && typeof n.faction === 'string' && typeof n.trait === 'string' && typeof n.goal === 'string', `notableNpcs[${i}] metadata invalid`);
    assertSim(Number.isInteger(n.mx) && Number.isInteger(n.my), `notableNpcs[${i}] coords invalid`);
    assertSim(Number.isFinite(n.powerTier) && n.powerTier >= 0 && n.powerTier <= 10, `notableNpcs[${i}].powerTier invalid`);
    assertSim(Number.isFinite(n.favor) && n.favor >= -100 && n.favor <= 100, `notableNpcs[${i}].favor invalid`);
    assertSim(Number.isFinite(n.grudge) && n.grudge >= 0 && n.grudge <= 100, `notableNpcs[${i}].grudge invalid`);
    assertSim(Array.isArray(n.memories) && n.memories.length <= MAX_NPC_MEMORIES, `notableNpcs[${i}].memories invalid`);
    for (let j = 0; j < n.memories.length; j++) {
      const m = n.memories[j];
      assertSim(
        m !== null &&
          typeof m === 'object' &&
          Number.isFinite(m.tick) &&
          m.tick >= 0 &&
          validMemKinds.has(m.kind) &&
          typeof m.summary === 'string',
        `notableNpcs[${i}].memories[${j}] invalid`,
      );
    }
  }
}
