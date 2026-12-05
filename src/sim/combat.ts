import { GONGFA_TABLE } from './data/gongfa';
import { ITEMS_TABLE } from './data/items';
import { getCultivatorStats } from './data/realms';
import { ENEMIES_TABLE, SECRET_REALMS } from './data/secretRealms';
import { validateGameState } from './invariants';
import { appendLog } from './log';
import { nextFloat01 } from './rng';
import type { GameState } from './state';

export type CombatMove =
  | { kind: 'basic' }
  | { kind: 'gongfa'; gongfaId: string }
  | { kind: 'pill'; itemId: string };

function applyDefeatSetback(state: GameState, enemyName: string): GameState {
  const c = state.cultivator;
  const nextAge = Math.min(c.lifespanYears, c.ageYears + 5);
  const next = appendLog(
    {
      ...state,
      cultivator: {
        ...c,
        hp: 1,
        foundationWoundedTicks: Math.max(c.foundationWoundedTicks, 120),
        ageYears: nextAge,
      },
      expedition: null,
    },
    {
      kind: 'warning',
      message: `Defeated by ${enemyName}! You escaped clinging to life (HP 1, Foundation wounded, +5y age).`,
    },
  );
  validateGameState(next);
  return next;
}

function applyVictoryRewards(state: GameState, enemyId: string): GameState {
  const exp = state.expedition;
  if (!exp) return state;

  const enemyDef = ENEMIES_TABLE[enemyId];
  if (!enemyDef) {
    throw new Error(`Missing enemyDef ${enemyId}`);
  }

  const nextItems = { ...state.inventory.items };
  nextItems[enemyDef.lootItemId] = (nextItems[enemyDef.lootItemId] ?? 0) + 1;

  const nextComp = Math.min(
    state.cultivator.comprehensionCap,
    state.cultivator.comprehension + enemyDef.comprehensionReward,
  );

  const cleared = { ...state.clearedRealms };
  const discoveries = [...state.samsara.unlockedDiscoveries];
  let extraMsg = '';

  if (enemyDef.isBoss) {
    const prev = cleared[exp.realmId] ?? { clears: 0, gambitEnabled: false };
    cleared[exp.realmId] = { ...prev, clears: prev.clears + 1 };
    const realmDef = SECRET_REALMS[exp.realmId];
    if (realmDef?.gongfaRewardId && !discoveries.includes(realmDef.gongfaRewardId)) {
      discoveries.push(realmDef.gongfaRewardId);
      const gfName = GONGFA_TABLE[realmDef.gongfaRewardId]?.name ?? realmDef.gongfaRewardId;
      extraMsg = ` Unlocked ${gfName}!`;
    } else if (realmDef?.bonusGongfaRewardId && !discoveries.includes(realmDef.bonusGongfaRewardId)) {
      discoveries.push(realmDef.bonusGongfaRewardId);
      const gfName = GONGFA_TABLE[realmDef.bonusGongfaRewardId]?.name ?? realmDef.bonusGongfaRewardId;
      extraMsg = ` Unlocked ${gfName}!`;
    }
  }

  const next = appendLog(
    {
      ...state,
      cultivator: {
        ...state.cultivator,
        comprehension: nextComp,
      },
      inventory: {
        ...state.inventory,
        spiritStones: state.inventory.spiritStones + enemyDef.spiritStones,
        items: nextItems,
      },
      clearedRealms: cleared,
      samsara: {
        ...state.samsara,
        unlockedDiscoveries: discoveries,
      },
      expedition: {
        ...exp,
        combat: null,
        completed: exp.completed || enemyDef.isBoss,
      },
    },
    {
      kind: 'loot',
      message: `Defeated ${enemyDef.name}! +${enemyDef.spiritStones} Spirit Stones, +${enemyDef.comprehensionReward} Comprehension, +1 ${enemyDef.lootItemId}.${extraMsg}`,
    },
  );
  validateGameState(next);
  return next;
}

export function resolveCombatTurn(state: GameState, move: CombatMove): GameState {
  const exp = state.expedition;
  const combat = exp?.combat;
  if (!exp || !combat) {
    return state;
  }

  const stats = getCultivatorStats(state);
  let rng = state.rngState;
  let playerHp = state.cultivator.hp;
  let playerQi = state.cultivator.qi;
  let playerInstability = state.cultivator.instability;
  let playerWound = state.cultivator.foundationWoundedTicks;
  let enemyHp = combat.enemy.hp;
  const nextItems = { ...state.inventory.items };
  const nextCooldowns: Record<string, number> = {};

  for (const [k, v] of Object.entries(combat.cooldowns)) {
    if (v > 1) nextCooldowns[k] = v - 1;
  }

  // Validate move preconditions cleanly before spending turn
  if (move.kind === 'gongfa') {
    const def = GONGFA_TABLE[move.gongfaId];
    if (!def || !state.inventory.equippedGongfaIds.includes(move.gongfaId)) {
      return appendLog(state, { kind: 'warning', message: 'Selected Gongfa is not equipped.' });
    }
    if ((combat.cooldowns[move.gongfaId] ?? 0) > 0) {
      return appendLog(state, {
        kind: 'warning',
        message: `${def.skill.name} is on cooldown (${combat.cooldowns[move.gongfaId]} turns).`,
      });
    }
    if (playerQi < def.skill.qiCost) {
      return appendLog(state, {
        kind: 'warning',
        message: `Insufficient Qi (${Math.floor(playerQi)}/${def.skill.qiCost}) for ${def.skill.name}.`,
      });
    }
  } else if (move.kind === 'pill') {
    const qty = nextItems[move.itemId] ?? 0;
    const itemDef = ITEMS_TABLE[move.itemId];
    if (qty <= 0 || !itemDef || itemDef.category !== 'pill') {
      return appendLog(state, { kind: 'warning', message: 'No such pill available.' });
    }
  }

  const summaries: string[] = [];

  const runPlayerAction = (): void => {
    const [r1, f1] = nextFloat01(rng);
    rng = r1;
    const variance = 0.95 + f1 * 0.1;

    if (move.kind === 'basic') {
      const dmg = Math.max(1, Math.round((stats.atk - combat.enemy.def * 0.5) * variance));
      enemyHp = Math.max(0, enemyHp - dmg);
      playerQi = Math.min(state.cultivator.qiCap, playerQi + 10);
      summaries.push(`Basic strike deals ${dmg} dmg (+10 Qi).`);
    } else if (move.kind === 'gongfa') {
      const def = GONGFA_TABLE[move.gongfaId]!;
      const dmg = Math.max(
        1,
        Math.round((stats.atk * def.skill.powerMultiplier - combat.enemy.def * 0.5) * variance),
      );
      playerQi = Math.max(0, playerQi - def.skill.qiCost);
      playerInstability = Math.max(0, Math.min(100, playerInstability + def.skill.instabilityDelta));
      nextCooldowns[move.gongfaId] = def.skill.cooldownTurns;
      enemyHp = Math.max(0, enemyHp - dmg);
      summaries.push(`${def.skill.name} deals ${dmg} dmg!`);
    } else if (move.kind === 'pill') {
      const itemDef = ITEMS_TABLE[move.itemId]!;
      nextItems[move.itemId] = (nextItems[move.itemId] ?? 0) - 1;
      const heal = itemDef.healHp ?? 0;
      playerHp = Math.min(state.cultivator.maxHp, playerHp + heal);
      playerInstability = Math.max(
        0,
        Math.min(100, playerInstability + (itemDef.instabilityDelta ?? 0)),
      );
      playerWound = Math.max(0, playerWound - (itemDef.healWoundTicks ?? 0));
      summaries.push(`Took ${itemDef.name}.`);
    }

    if (stats.regenPerTurn > 0 && playerHp > 0) {
      playerHp = Math.min(state.cultivator.maxHp, playerHp + stats.regenPerTurn);
    }
  };

  const runEnemyAction = (): void => {
    const [r2, f2] = nextFloat01(rng);
    rng = r2;
    const variance = 0.95 + f2 * 0.1;
    const dmg = Math.max(1, Math.round((combat.enemy.atk - stats.def * 0.6) * variance));
    playerHp = Math.max(0, playerHp - dmg);
    summaries.push(`${combat.enemy.name} hits for ${dmg} dmg.`);
  };

  if (stats.speed >= combat.enemy.speed) {
    runPlayerAction();
    if (enemyHp > 0) {
      runEnemyAction();
    }
  } else {
    runEnemyAction();
    if (playerHp > 0) {
      runPlayerAction();
    }
  }

  const updated: GameState = {
    ...state,
    rngState: rng,
    cultivator: {
      ...state.cultivator,
      hp: playerHp,
      qi: playerQi,
      instability: playerInstability,
      foundationWoundedTicks: playerWound,
    },
    inventory: {
      ...state.inventory,
      items: nextItems,
    },
    expedition: {
      ...exp,
      combat: {
        ...combat,
        enemy: { ...combat.enemy, hp: enemyHp },
        turn: combat.turn + 1,
        cooldowns: nextCooldowns,
        lastActionSummary: summaries.join(' '),
      },
    },
  };

  if (playerHp <= 0) {
    return applyDefeatSetback(updated, combat.enemy.name);
  }
  if (enemyHp <= 0) {
    return applyVictoryRewards(updated, combat.enemy.id);
  }

  validateGameState(updated);
  return updated;
}
