import { GONGFA_TABLE } from './data/gongfa';
import { ALCHEMY_RECIPES, ITEMS_TABLE } from './data/items';
import { BODY_VOLUME_KEYS } from './invariantsHelpers';
import {
  REALMS,
  getCultivatorStats,
  getEffectiveQiCap,
  getRealmDef,
  getSubStageLabel,
} from './data/realms';
import { SECRET_REALMS } from './data/secretRealms';
import { resolveCombatTurn, type CombatMove } from './combat';
import { generateExpedition, stepExpeditionNode } from './expedition';
import { validateGameState } from './invariants';
import { appendLog } from './log';
import { nextFloat01 } from './rng';
import {
  MAX_EQUIPPED_GONGFA,
  createInitialState,
  type FoundationGrade,
  type GameState,
  type IdleActivity,
} from './state';

export type GameAction =
  | { type: 'SET_ACTIVITY'; activity: IdleActivity; targetId?: string | null }
  | { type: 'ATTEMPT_BREAKTHROUGH'; force: boolean; foundationGrade?: FoundationGrade }
  | { type: 'EQUIP_GONGFA'; gongfaId: string }
  | { type: 'CONSUME_PILL'; itemId: string }
  | { type: 'TRIGGER_SAMSARA' }
  | { type: 'CLEAR_EXPEDITION' }
  | { type: 'START_EXPEDITION'; realmId: string }
  | { type: 'ADVANCE_NODE'; nodeId: string }
  | { type: 'COMBAT_ACTION'; move: CombatMove }
  | { type: 'RETREAT_EXPEDITION' };

export function getBreakthroughComprehensionReq(state: GameState): number {
  const realm = getRealmDef(state.cultivator.realmIndex);
  const isMajorBreakthrough = state.cultivator.subStage >= realm.subStageCount - 1;
  if (isMajorBreakthrough) {
    return realm.requiredComprehension;
  }
  const ratio = 0.4 + (state.cultivator.subStage / Math.max(1, realm.subStageCount)) * 0.55;
  return Math.max(10, Math.round(realm.requiredComprehension * ratio));
}

type FoundationResolution =
  | { ok: true; grade: FoundationGrade; pillCost: number }
  | { ok: false; reason: string };

function resolveFoundationGrade(
  state: GameState,
  requested: FoundationGrade | undefined,
  forced: boolean,
  comprehensionReq: number,
): FoundationResolution {
  if (forced) {
    return { ok: true, grade: 'flawed', pillCost: 0 };
  }
  const pills = state.inventory.items.foundation_pill ?? 0;
  const comp = state.cultivator.comprehension;

  if (requested === 'perfect') {
    if (pills < 2 || comp < comprehensionReq * 1.6) {
      return {
        ok: false,
        reason: `Perfect Foundation requires 2 Heavenly Foundation Pills (${pills}/2) and ${Math.ceil(comprehensionReq * 1.6)} Comprehension (${Math.floor(comp)}).`,
      };
    }
    return { ok: true, grade: 'perfect', pillCost: 2 };
  }
  if (requested === 'heaven') {
    if (pills < 1 || comp < comprehensionReq * 1.25) {
      return {
        ok: false,
        reason: `Heaven Foundation requires 1 Heavenly Foundation Pill (${pills}/1) and ${Math.ceil(comprehensionReq * 1.25)} Comprehension (${Math.floor(comp)}).`,
      };
    }
    return { ok: true, grade: 'heaven', pillCost: 1 };
  }
  if (requested === 'flawed') {
    return { ok: true, grade: 'flawed', pillCost: 0 };
  }
  return { ok: true, grade: 'earth', pillCost: 0 };
}

function normalizeIdleTarget(activity: IdleActivity, targetId: string | null | undefined): string | null {
  if (activity === 'temper_body') {
    const match = BODY_VOLUME_KEYS.find((k) => k === targetId);
    return match ?? 'skin';
  }
  if (activity === 'alchemy') {
    const recipe = ALCHEMY_RECIPES.find((r) => r.id === targetId);
    return recipe ? recipe.id : ALCHEMY_RECIPES[0]!.id;
  }
  return null;
}

function handleAttemptBreakthrough(
  state: GameState,
  action: Extract<GameAction, { type: 'ATTEMPT_BREAKTHROUGH' }>,
): GameState {
  const c = state.cultivator;
  if (c.ageYears >= c.lifespanYears) {
    return appendLog(state, {
      kind: 'warning',
      message: 'Your lifespan is exhausted. Enter Samsara to begin anew.',
    });
  }

  const maxRealmIndex = REALMS.length - 1;
  const currentRealm = getRealmDef(c.realmIndex);
  if (c.realmIndex >= maxRealmIndex && c.subStage >= currentRealm.subStageCount - 1) {
    return appendLog(state, {
      kind: 'info',
      message: 'You have reached Peak Core Formation, the apex of Phase 1.',
    });
  }

  if (c.qi < c.qiCap) {
    return appendLog(state, {
      kind: 'warning',
      message: `Insufficient Qi (${Math.floor(c.qi)}/${c.qiCap}) to break through.`,
    });
  }

  const reqComp = getBreakthroughComprehensionReq(state);
  const lacksComprehension = c.comprehension < reqComp;

  if (lacksComprehension && !action.force) {
    return appendLog(state, {
      kind: 'warning',
      message: `Comprehension (${Math.floor(c.comprehension)}/${reqComp}) is too shallow. Study laws first or force at grave risk.`,
    });
  }

  let nextRng = state.rngState;
  let nextInstability = c.instability;

  if (lacksComprehension && action.force) {
    nextInstability = Math.min(100, c.instability + 40);
    const [rNext, roll] = nextFloat01(nextRng);
    nextRng = rNext;

    if (nextInstability >= 70 || roll < 0.7) {
      const nextAge = Math.min(c.lifespanYears, c.ageYears + 5);
      const nextState = appendLog(
        {
          ...state,
          rngState: nextRng,
          cultivator: {
            ...c,
            qi: Math.floor(c.qi * 0.5),
            instability: nextInstability,
            foundationWoundedTicks: Math.max(c.foundationWoundedTicks, 120),
            ageYears: nextAge,
          },
        },
        {
          kind: 'warning',
          message: 'Qi Deviation! Forcing the barrier shattered your focus (-50% Qi, +5y age, Foundation wounded).',
        },
      );
      validateGameState(nextState);
      return nextState;
    }
  }

  const isMajor = c.subStage >= currentRealm.subStageCount - 1;
  const nextRealmIndex = isMajor ? c.realmIndex + 1 : c.realmIndex;
  const nextSubStage = isMajor ? 0 : c.subStage + 1;
  const nextRealm = getRealmDef(nextRealmIndex);

  let nextFoundation = c.foundationGrade;
  const nextItems = { ...state.inventory.items };

  if (c.realmIndex === 1 && isMajor) {
    const resolved = resolveFoundationGrade(
      state,
      action.foundationGrade,
      lacksComprehension,
      reqComp,
    );
    if (!resolved.ok) {
      return appendLog(state, {
        kind: 'warning',
        message: resolved.reason,
      });
    }
    nextFoundation = resolved.grade;
    if (resolved.pillCost > 0) {
      nextItems.foundation_pill = (nextItems.foundation_pill ?? 0) - resolved.pillCost;
    }
  }

  let advanced: GameState = {
    ...state,
    rngState: nextRng,
    cultivator: {
      ...c,
      realmIndex: nextRealmIndex,
      subStage: nextSubStage,
      qi: 0,
      instability: nextInstability,
      foundationGrade: nextFoundation,
      comprehensionCap: nextRealm.comprehensionCap,
      lifespanYears: nextRealm.lifespanYears,
    },
    inventory: {
      ...state.inventory,
      items: nextItems,
    },
  };

  const nextQiCap = getEffectiveQiCap(advanced);
  const nextStats = getCultivatorStats(advanced);

  advanced = {
    ...advanced,
    cultivator: {
      ...advanced.cultivator,
      qiCap: nextQiCap,
      maxHp: nextStats.maxHp,
      hp: nextStats.maxHp,
    },
  };

  const label = `${nextRealm.name} (${getSubStageLabel(nextRealmIndex, nextSubStage)})`;
  advanced = appendLog(advanced, {
    kind: 'breakthrough',
    message:
      c.realmIndex === 1 && isMajor
        ? `Breakthrough succeeded! Condensed ${nextFoundation} Foundation into ${label}.`
        : `Breakthrough succeeded! Entered ${label}.`,
  });

  validateGameState(advanced);
  return advanced;
}

function handleEquipGongfa(state: GameState, gongfaId: string): GameState {
  const def = GONGFA_TABLE[gongfaId];
  if (!def) {
    return state;
  }
  const isKnown =
    gongfaId === 'longevity_qi_art' || state.samsara.unlockedDiscoveries.includes(gongfaId);
  if (!isKnown) {
    return appendLog(state, {
      kind: 'warning',
      message: `You have not yet discovered ${def.name}.`,
    });
  }
  if (state.cultivator.realmIndex < def.minRealmIndex) {
    return appendLog(state, {
      kind: 'warning',
      message: `${def.name} requires ${getRealmDef(def.minRealmIndex).name}.`,
    });
  }

  const equipped = state.inventory.equippedGongfaIds;
  if (equipped.includes(gongfaId)) {
    if (equipped.length <= 1) {
      return state;
    }
    return {
      ...state,
      inventory: {
        ...state.inventory,
        equippedGongfaIds: equipped.filter((id) => id !== gongfaId),
      },
    };
  }

  if (equipped.length >= MAX_EQUIPPED_GONGFA) {
    return appendLog(state, {
      kind: 'warning',
      message: `Cannot equip more than ${MAX_EQUIPPED_GONGFA} scriptures at once.`,
    });
  }

  return {
    ...state,
    inventory: {
      ...state.inventory,
      equippedGongfaIds: [...equipped, gongfaId],
    },
  };
}

function handleConsumePill(state: GameState, itemId: string): GameState {
  if (state.expedition?.combat != null) {
    return appendLog(state, {
      kind: 'warning',
      message: 'Cannot consume pills from your pouch mid-combat; use them in the Combat Arena.',
    });
  }
  const qty = state.inventory.items[itemId] ?? 0;
  const def = ITEMS_TABLE[itemId];
  if (qty <= 0 || !def || def.category !== 'pill') {
    return state;
  }

  const nextHp = Math.min(state.cultivator.maxHp, state.cultivator.hp + (def.healHp ?? 0));
  const nextInstability = Math.max(
    0,
    Math.min(100, state.cultivator.instability + (def.instabilityDelta ?? 0)),
  );
  const nextWound = Math.max(0, state.cultivator.foundationWoundedTicks - (def.healWoundTicks ?? 0));

  const next = appendLog(
    {
      ...state,
      cultivator: {
        ...state.cultivator,
        hp: nextHp,
        instability: nextInstability,
        foundationWoundedTicks: nextWound,
      },
      inventory: {
        ...state.inventory,
        items: {
          ...state.inventory.items,
          [itemId]: qty - 1,
        },
      },
    },
    {
      kind: 'info',
      message: `Consumed ${def.name}.`,
    },
  );
  validateGameState(next);
  return next;
}

function handleTriggerSamsara(state: GameState): GameState {
  const c = state.cultivator;
  const earnedInsights = Math.max(
    c.realmIndex >= 1 || c.ageYears >= c.lifespanYears || c.foundationWoundedTicks > 0 ? 1 : 0,
    c.realmIndex * 5 + c.subStage + Math.floor(c.comprehension / 40),
  );

  const fresh = createInitialState(state.rngState, state.lastSavedAtMs);
  const reborn = appendLog(
    {
      ...fresh,
      tickCount: state.tickCount,
      samsara: {
        lives: state.samsara.lives + 1,
        daoInsights: state.samsara.daoInsights + earnedInsights,
        unlockedDiscoveries: [...state.samsara.unlockedDiscoveries],
      },
    },
    {
      kind: 'breakthrough',
      message: `Entered the Wheel of Samsara (Life #${state.samsara.lives + 1}). Carried forward +${earnedInsights} Dao Insights.`,
    },
  );
  validateGameState(reborn);
  return reborn;
}

export function dispatch(state: GameState, action: GameAction): GameState {
  let next: GameState;
  switch (action.type) {
    case 'SET_ACTIVITY': {
      const targetId = normalizeIdleTarget(action.activity, action.targetId);
      const changed =
        state.idle.activity !== action.activity || state.idle.targetId !== targetId;
      next = {
        ...state,
        idle: {
          activity: action.activity,
          targetId,
          progressSeconds: changed ? 0 : state.idle.progressSeconds,
        },
      };
      break;
    }
    case 'ATTEMPT_BREAKTHROUGH':
      next = handleAttemptBreakthrough(state, action);
      break;
    case 'EQUIP_GONGFA':
      next = handleEquipGongfa(state, action.gongfaId);
      break;
    case 'CONSUME_PILL':
      next = handleConsumePill(state, action.itemId);
      break;
    case 'TRIGGER_SAMSARA':
      next = handleTriggerSamsara(state);
      break;
    case 'CLEAR_EXPEDITION':
    case 'RETREAT_EXPEDITION':
      next = {
        ...state,
        expedition: null,
      };
      if (action.type === 'RETREAT_EXPEDITION' && state.expedition) {
        next = appendLog(next, {
          kind: 'info',
          message: 'Retreated safely from the Secret Realm.',
        });
      }
      break;
    case 'START_EXPEDITION': {
      const realm = SECRET_REALMS[action.realmId];
      if (!realm) {
        next = state;
        break;
      }
      if (state.expedition) {
        next = appendLog(state, {
          kind: 'warning',
          message: 'Finish or retreat from your current expedition first.',
        });
        break;
      }
      if (state.inventory.spiritStones < realm.entryStoneCost) {
        next = appendLog(state, {
          kind: 'warning',
          message: `Need ${realm.entryStoneCost} Spirit Stones to enter ${realm.name}.`,
        });
        break;
      }
      const { expedition, nextRng } = generateExpedition(action.realmId, state.rngState);
      next = appendLog(
        {
          ...state,
          rngState: nextRng,
          inventory: {
            ...state.inventory,
            spiritStones: state.inventory.spiritStones - realm.entryStoneCost,
          },
          expedition,
        },
        {
          kind: 'info',
          message: `Entered ${realm.name}. Choose a path forward.`,
        },
      );
      break;
    }
    case 'ADVANCE_NODE':
      next = stepExpeditionNode(state, action.nodeId);
      break;
    case 'COMBAT_ACTION':
      next = resolveCombatTurn(state, action.move);
      break;
  }

  validateGameState(next);
  return next;
}
