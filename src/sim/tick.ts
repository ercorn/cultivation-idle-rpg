import { BODY_VOLUMES, getBodyRankXpRequired } from './data/body';
import { GONGFA_TABLE } from './data/gongfa';
import { ALCHEMY_RECIPES, ITEMS_TABLE } from './data/items';
import { getCultivatorStats } from './data/realms';
import { validateGameState } from './invariants';
import { appendLog } from './log';
import type { BodyVolumeId, GameState } from './state';

export const DAYS_PER_YEAR = 365;
export const SECONDS_PER_DAY = 10;
export const TICKS_PER_DAY = 10;
export const SECONDS_PER_YEAR = DAYS_PER_YEAR * SECONDS_PER_DAY;

export const OFFLINE_STEP_SECONDS = 10;
export const MAX_OFFLINE_SECONDS = 7 * 86400;

const BASE_QI_PER_SEC = 4.0;
const BASE_COMP_PER_SEC = 1.6;
const BASE_BODY_XP_PER_SEC = 3.0;
const INSTABILITY_DECAY_MEDITATE = 0.25;
const INSTABILITY_DECAY_STUDY = 0.2;

function getGongfaBonuses(equippedIds: readonly string[]): { qiMult: number; compMult: number } {
  let qiBonus = 0;
  let compBonus = 0;
  for (const id of equippedIds) {
    const def = GONGFA_TABLE[id];
    if (def) {
      qiBonus += def.qiMultiplier - 1;
      compBonus += def.comprehensionMultiplier - 1;
    }
  }
  return {
    qiMult: 1 + qiBonus,
    compMult: 1 + compBonus,
  };
}

function resolveBodyVolume(targetId: string | null): BodyVolumeId {
  if (
    targetId === 'skin' ||
    targetId === 'strength' ||
    targetId === 'tendons' ||
    targetId === 'bones' ||
    targetId === 'blood'
  ) {
    return targetId;
  }
  return 'skin';
}

function canAffordRecipe(
  state: GameState,
  spiritStoneCost: number,
  ingredients: readonly { readonly itemId: string; readonly count: number }[],
): boolean {
  if (state.inventory.spiritStones < spiritStoneCost) {
    return false;
  }
  for (const ing of ingredients) {
    if ((state.inventory.items[ing.itemId] ?? 0) < ing.count) {
      return false;
    }
  }
  return true;
}

function nextBoundaryDt(state: GameState, remaining: number): number {
  let step = remaining;
  const remainingLife =
    (state.cultivator.lifespanYears - state.cultivator.ageYears) * SECONDS_PER_YEAR;
  step = Math.min(step, remainingLife);

  if (state.cultivator.foundationWoundedTicks > 0) {
    step = Math.min(step, state.cultivator.foundationWoundedTicks);
  }

  const stats = getCultivatorStats(state);
  if (state.idle.activity === 'temper_body') {
    const vol = resolveBodyVolume(state.idle.targetId);
    const req = getBodyRankXpRequired(vol, state.body[vol].rank);
    const xpRate = BASE_BODY_XP_PER_SEC * stats.compGainMult;
    const needed = req - state.body[vol].xp;
    if (needed > 0 && xpRate > 0) {
      step = Math.min(step, needed / xpRate);
    }
  } else if (state.idle.activity === 'alchemy') {
    const recipe =
      ALCHEMY_RECIPES.find((r) => r.id === state.idle.targetId) ?? ALCHEMY_RECIPES[0]!;
    const needed = recipe.durationTicks - state.idle.progressSeconds;
    if (needed > 0) {
      step = Math.min(step, needed);
    }
  }

  return Math.max(0, step);
}

function stepSegment(state: GameState, dt: number): GameState {
  const stats = getCultivatorStats(state);
  const gongfa = getGongfaBonuses(state.inventory.equippedGongfaIds);
  const remainingLife =
    (state.cultivator.lifespanYears - state.cultivator.ageYears) * SECONDS_PER_YEAR;
  const hitCap = dt >= remainingLife - 1e-9;
  const nextAge = hitCap
    ? state.cultivator.lifespanYears
    : Math.min(state.cultivator.lifespanYears, state.cultivator.ageYears + dt / SECONDS_PER_YEAR);

  const nextWounded =
    dt >= state.cultivator.foundationWoundedTicks - 1e-9
      ? 0
      : Math.max(0, state.cultivator.foundationWoundedTicks - dt);

  let next: GameState = {
    ...state,
    tickCount: state.tickCount + dt,
    cultivator: {
      ...state.cultivator,
      ageYears: nextAge,
      foundationWoundedTicks: nextWounded,
      maxHp: stats.maxHp,
      hp:
        state.expedition?.combat == null
          ? Math.min(
              stats.maxHp,
              state.cultivator.hp + (0.5 + state.body.blood.rank * 0.5) * dt,
            )
          : Math.min(stats.maxHp, state.cultivator.hp),
    },
  };

  const activity = state.idle.activity;

  if (activity === 'meditate') {
    const gainedQi = BASE_QI_PER_SEC * stats.qiGainMult * gongfa.qiMult * dt;
    next = {
      ...next,
      cultivator: {
        ...next.cultivator,
        qi: Math.min(next.cultivator.qiCap, next.cultivator.qi + gainedQi),
        instability: Math.max(0, next.cultivator.instability - INSTABILITY_DECAY_MEDITATE * dt),
      },
    };
  } else if (activity === 'study') {
    const gainedComp = BASE_COMP_PER_SEC * stats.compGainMult * gongfa.compMult * dt;
    next = {
      ...next,
      cultivator: {
        ...next.cultivator,
        comprehension: Math.min(
          next.cultivator.comprehensionCap,
          next.cultivator.comprehension + gainedComp,
        ),
        instability: Math.max(0, next.cultivator.instability - INSTABILITY_DECAY_STUDY * dt),
      },
    };
  } else if (activity === 'temper_body') {
    const vol = resolveBodyVolume(state.idle.targetId);
    const def = BODY_VOLUMES[vol];
    let rank = next.body[vol].rank;
    let xp = next.body[vol].xp + BASE_BODY_XP_PER_SEC * stats.compGainMult * dt;
    let stones = next.inventory.spiritStones;
    let cores = next.inventory.items.beast_core ?? 0;
    let paused = false;
    let rankedUp = 0;

    while (xp >= getBodyRankXpRequired(vol, rank) - 1e-9) {
      const req = getBodyRankXpRequired(vol, rank);
      if (stones < def.stoneCostPerStep || cores < def.coreCostPerRank) {
        xp = req;
        paused = true;
        break;
      }
      stones -= def.stoneCostPerStep;
      cores -= def.coreCostPerRank;
      xp = Math.max(0, xp - req);
      rank += 1;
      rankedUp += 1;
    }

    const updatedItems = { ...next.inventory.items };
    if (cores > 0 || 'beast_core' in updatedItems) {
      updatedItems.beast_core = cores;
    }

    next = {
      ...next,
      body: {
        ...next.body,
        [vol]: { rank, xp },
      },
      inventory: {
        ...next.inventory,
        spiritStones: stones,
        items: updatedItems,
      },
    };

    const refreshedStats = getCultivatorStats(next);
    next = {
      ...next,
      cultivator: {
        ...next.cultivator,
        maxHp: refreshedStats.maxHp,
        hp: Math.min(refreshedStats.maxHp, next.cultivator.hp),
      },
    };

    if (rankedUp > 0) {
      next = appendLog(next, {
        kind: 'breakthrough',
        message: `${def.name} reached Rank ${rank}!`,
      });
    }
    if (paused) {
      next = {
        ...next,
        idle: { activity: 'meditate', targetId: null, progressSeconds: 0 },
      };
      next = appendLog(next, {
        kind: 'warning',
        message: `Insufficient Spirit Stones or Beast Cores for ${def.name}; returning to meditation.`,
      });
    }
  } else if (activity === 'alchemy') {
    const recipe =
      ALCHEMY_RECIPES.find((r) => r.id === state.idle.targetId) ?? ALCHEMY_RECIPES[0]!;
    if (!canAffordRecipe(next, recipe.spiritStoneCost, recipe.ingredients)) {
      next = {
        ...next,
        idle: { activity: 'meditate', targetId: null, progressSeconds: 0 },
      };
      next = appendLog(next, {
        kind: 'warning',
        message: `Out of ingredients for ${recipe.name}; returning to meditation.`,
      });
    } else {
      let progress = next.idle.progressSeconds + dt;
      let stones = next.inventory.spiritStones;
      const items = { ...next.inventory.items };
      let crafted = 0;

      while (progress >= recipe.durationTicks - 1e-9) {
        const hasMaterials =
          stones >= recipe.spiritStoneCost &&
          recipe.ingredients.every((ing) => (items[ing.itemId] ?? 0) >= ing.count);

        if (!hasMaterials) {
          break;
        }

        stones -= recipe.spiritStoneCost;
        for (const ing of recipe.ingredients) {
          items[ing.itemId] = (items[ing.itemId] ?? 0) - ing.count;
        }
        items[recipe.outputItemId] = (items[recipe.outputItemId] ?? 0) + recipe.outputCount;
        progress = Math.max(0, progress - recipe.durationTicks);
        crafted += recipe.outputCount;
      }

      const canContinue =
        stones >= recipe.spiritStoneCost &&
        recipe.ingredients.every((ing) => (items[ing.itemId] ?? 0) >= ing.count);

      next = {
        ...next,
        idle: canContinue
          ? { ...next.idle, targetId: recipe.id, progressSeconds: progress }
          : { activity: 'meditate', targetId: null, progressSeconds: 0 },
        inventory: {
          ...next.inventory,
          spiritStones: stones,
          items,
        },
      };

      if (crafted > 0) {
        const itemName = ITEMS_TABLE[recipe.outputItemId]?.name ?? recipe.outputItemId;
        next = appendLog(next, {
          kind: 'loot',
          message: `Concocted ${crafted}x ${itemName}.`,
        });
      }
      if (!canContinue) {
        next = appendLog(next, {
          kind: 'warning',
          message: `Ingredients exhausted for ${recipe.name}; returning to meditation.`,
        });
      }
    }
  } else if (activity === 'digest') {
    next = {
      ...next,
      cultivator: {
        ...next.cultivator,
        instability: Math.max(0, next.cultivator.instability - 0.4 * dt),
      },
    };
  }

  return next;
}

export function tick(state: GameState, dtSeconds: number): GameState {
  if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) {
    return state;
  }
  if (state.cultivator.ageYears >= state.cultivator.lifespanYears) {
    return state;
  }

  let current = state;
  let remaining = dtSeconds;
  let guard = 0;

  while (
    remaining > 1e-9 &&
    current.cultivator.ageYears < current.cultivator.lifespanYears &&
    guard < 50000
  ) {
    guard++;

    if (current.idle.activity === 'alchemy') {
      const recipe =
        ALCHEMY_RECIPES.find((r) => r.id === current.idle.targetId) ?? ALCHEMY_RECIPES[0]!;
      if (!canAffordRecipe(current, recipe.spiritStoneCost, recipe.ingredients)) {
        current = appendLog(
          {
            ...current,
            idle: { activity: 'meditate', targetId: null, progressSeconds: 0 },
          },
          {
            kind: 'warning',
            message: `Out of ingredients for ${recipe.name}; returning to meditation.`,
          },
        );
      }
    }

    const step = nextBoundaryDt(current, remaining);
    if (step <= 1e-12) {
      break;
    }
    current = stepSegment(current, step);
    remaining -= step;
  }

  if (
    current.cultivator.ageYears >= current.cultivator.lifespanYears &&
    state.cultivator.ageYears < state.cultivator.lifespanYears
  ) {
    current = appendLog(current, {
      kind: 'warning',
      message:
        'Your mortal lifespan is exhausted. Enter the Wheel of Samsara to carry your Dao forward.',
    });
  }

  validateGameState(current);
  return current;
}

export function catchUpOffline(
  state: GameState,
  elapsedSeconds: number,
): { state: GameState; simulatedSeconds: number; hitLifespan: boolean } {
  if (!Number.isFinite(elapsedSeconds) || elapsedSeconds <= 0) {
    return {
      state,
      simulatedSeconds: 0,
      hitLifespan: state.cultivator.ageYears >= state.cultivator.lifespanYears,
    };
  }

  const clamped = Math.min(elapsedSeconds, MAX_OFFLINE_SECONDS);
  let current = state;
  let remaining = clamped;
  let simulatedSeconds = 0;

  while (remaining > 0 && current.cultivator.ageYears < current.cultivator.lifespanYears) {
    const step = Math.min(OFFLINE_STEP_SECONDS, remaining);
    const prevTick = current.tickCount;
    current = tick(current, step);
    simulatedSeconds += current.tickCount - prevTick;
    remaining -= step;
    if (current.tickCount === prevTick) {
      break;
    }
  }

  return {
    state: current,
    simulatedSeconds,
    hitLifespan: current.cultivator.ageYears >= current.cultivator.lifespanYears,
  };
}
