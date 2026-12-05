import { GONGFA_TABLE } from './data/gongfa';
import { REALMS } from './data/realms';
import { SECRET_REALMS } from './data/secretRealms';
import { BODY_VOLUME_KEYS, assertFiniteNonNegative } from './invariantsHelpers';
import {
  MAX_EQUIPPED_GONGFA,
  MAX_LOG_ENTRIES,
  type FoundationGrade,
  type GameState,
  type IdleActivity,
} from './state';

const VALID_FOUNDATION_GRADES: ReadonlySet<FoundationGrade> = new Set([
  'none',
  'flawed',
  'earth',
  'heaven',
  'perfect',
]);

const VALID_ACTIVITIES: ReadonlySet<IdleActivity> = new Set([
  'meditate',
  'study',
  'temper_body',
  'alchemy',
  'digest',
  'farm_realm',
]);

const VALID_LOG_KINDS = new Set(['info', 'breakthrough', 'combat', 'warning', 'loot']);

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
  assertSim(
    Number.isInteger(c.realmIndex) && c.realmIndex >= 0 && c.realmIndex < REALMS.length,
    'realmIndex out of bounds',
  );
  const realmDef = REALMS[c.realmIndex]!;
  assertSim(
    Number.isInteger(c.subStage) && c.subStage >= 0 && c.subStage < realmDef.subStageCount,
    'subStage out of bounds',
  );
  assertSim(VALID_FOUNDATION_GRADES.has(c.foundationGrade), 'invalid foundationGrade');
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
    assertSim(
      progress != null && Number.isInteger(progress.rank) && progress.rank >= 0,
      `body.${vol}.rank invalid`,
    );
    assertFiniteNonNegative(progress.xp, `body.${vol}.xp`);
  }

  assertSim(VALID_ACTIVITIES.has(state.idle.activity), 'invalid idle.activity');
  assertFiniteNonNegative(state.idle.progressSeconds, 'idle.progressSeconds');

  assertFiniteNonNegative(state.inventory.spiritStones, 'spiritStones');
  assertSim(Array.isArray(state.inventory.equippedGongfaIds), 'equippedGongfaIds must be an array');
  assertSim(state.inventory.equippedGongfaIds.length <= MAX_EQUIPPED_GONGFA, 'too many equipped gongfa');
  for (const gfId of state.inventory.equippedGongfaIds) {
    assertSim(typeof gfId === 'string' && GONGFA_TABLE[gfId] != null, `invalid equipped gongfa ${String(gfId)}`);
  }

  assertSim(
    typeof state.inventory.items === 'object' &&
      state.inventory.items !== null &&
      !Array.isArray(state.inventory.items),
    'inventory.items must be an object',
  );
  for (const [itemId, qty] of Object.entries(state.inventory.items)) {
    assertSim(Number.isInteger(qty) && qty >= 0, `item ${itemId} quantity invalid`);
  }

  assertSim(
    Number.isInteger(state.samsara.lives) && state.samsara.lives >= 0,
    'samsara.lives invalid',
  );
  assertFiniteNonNegative(state.samsara.daoInsights, 'samsara.daoInsights');
  assertSim(Array.isArray(state.samsara.unlockedDiscoveries), 'unlockedDiscoveries must be an array');
  for (const disc of state.samsara.unlockedDiscoveries) {
    assertSim(typeof disc === 'string', 'discovery entry must be string');
  }

  if (state.expedition !== null) {
    const exp = state.expedition;
    assertSim(typeof exp === 'object' && exp !== null, 'invalid expedition');
    assertSim(typeof exp.realmId === 'string' && SECRET_REALMS[exp.realmId] != null, 'invalid expedition.realmId');
    assertSim(Array.isArray(exp.nodes) && exp.nodes.length > 0, 'invalid expedition.nodes');
    if (exp.combat !== null) {
      const enemy = exp.combat.enemy;
      assertSim(typeof enemy === 'object' && enemy !== null, 'invalid combat.enemy');
      assertSim(Number.isFinite(enemy.maxHp) && enemy.maxHp > 0, 'enemy.maxHp must be > 0');
      assertSim(Number.isFinite(enemy.hp) && enemy.hp >= 0 && enemy.hp <= enemy.maxHp, 'enemy.hp out of bounds');
    }
  }

  assertSim(Array.isArray(state.log), 'log must be an array');
  assertSim(state.log.length <= MAX_LOG_ENTRIES, 'log exceeds MAX_LOG_ENTRIES');
  for (const entry of state.log) {
    assertSim(
      typeof entry === 'object' &&
        entry !== null &&
        typeof entry.tick === 'number' &&
        Number.isFinite(entry.tick) &&
        entry.tick >= 0 &&
        VALID_LOG_KINDS.has(entry.kind) &&
        typeof entry.message === 'string',
      'invalid log entry',
    );
  }
}
