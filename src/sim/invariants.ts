import {
  BODY_VOLUME_KEYS,
  assertFiniteNonNegative,
} from './invariantsHelpers';
import { MAX_EQUIPPED_GONGFA, MAX_LOG_ENTRIES, type GameState } from './state';

export function assertSim(cond: boolean, msg: string): asserts cond {
  if (!cond) {
    throw new Error(`Simulation invariant violated: ${msg}`);
  }
}

export function validateGameState(state: GameState): void {
  assertSim(Number.isInteger(state.version) && state.version >= 1, 'invalid version');
  assertSim(Number.isInteger(state.rngState) && state.rngState > 0, 'rngState must be positive uint32');
  assertFiniteNonNegative(state.tickCount, 'tickCount');
  assertFiniteNonNegative(state.lastSavedAtMs, 'lastSavedAtMs');

  const c = state.cultivator;
  assertFiniteNonNegative(c.ageYears, 'ageYears');
  assertSim(Number.isFinite(c.lifespanYears) && c.lifespanYears > 0, 'lifespanYears must be > 0');
  assertSim(c.ageYears <= c.lifespanYears + 1e-6, 'ageYears cannot exceed lifespanYears');
  assertSim(Number.isInteger(c.realmIndex) && c.realmIndex >= 0 && c.realmIndex <= 8, 'realmIndex out of bounds');
  assertSim(Number.isInteger(c.subStage) && c.subStage >= 0, 'subStage must be non-negative integer');
  assertFiniteNonNegative(c.qi, 'qi');
  assertSim(Number.isFinite(c.qiCap) && c.qiCap > 0, 'qiCap must be > 0');
  assertSim(c.qi <= c.qiCap + 1e-6, 'qi cannot exceed qiCap');
  assertFiniteNonNegative(c.comprehension, 'comprehension');
  assertSim(Number.isFinite(c.comprehensionCap) && c.comprehensionCap > 0, 'comprehensionCap must be > 0');
  assertSim(c.comprehension <= c.comprehensionCap + 1e-6, 'comprehension cannot exceed comprehensionCap');
  assertSim(Number.isFinite(c.instability) && c.instability >= 0 && c.instability <= 100, 'instability out of [0, 100]');
  assertFiniteNonNegative(c.foundationWoundedTicks, 'foundationWoundedTicks');
  assertFiniteNonNegative(c.hp, 'hp');
  assertSim(Number.isFinite(c.maxHp) && c.maxHp > 0, 'maxHp must be > 0');
  assertSim(c.hp <= c.maxHp + 1e-6, 'hp cannot exceed maxHp');

  for (const vol of BODY_VOLUME_KEYS) {
    const progress = state.body[vol];
    assertSim(Number.isInteger(progress.rank) && progress.rank >= 0, `body.${vol}.rank invalid`);
    assertFiniteNonNegative(progress.xp, `body.${vol}.xp`);
  }

  assertFiniteNonNegative(state.idle.progressSeconds, 'idle.progressSeconds');
  assertFiniteNonNegative(state.inventory.spiritStones, 'spiritStones');
  assertSim(state.inventory.equippedGongfaIds.length <= MAX_EQUIPPED_GONGFA, 'too many equipped gongfa');
  for (const [itemId, qty] of Object.entries(state.inventory.items)) {
    assertSim(Number.isInteger(qty) && qty >= 0, `item ${itemId} quantity invalid`);
  }

  assertSim(state.log.length <= MAX_LOG_ENTRIES, 'log exceeds MAX_LOG_ENTRIES');
}
