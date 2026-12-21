import { ARCS_V3 } from '../data/v3/arcs';
import { nextUint32, normalizeSeed } from '../rng';
import { appendChronicle, type WorldState } from '../v2/state';

export const MAX_ACTIVE_ARCS = 12;

export interface ArcChoiceDef {
  readonly id: string;
  readonly label: string;
  readonly comprehensionDelta: number;
  readonly spiritStonesDelta: number;
  readonly instabilityDelta: number;
  readonly completeArc: boolean;
}

export interface ArcStageDef {
  readonly label: string;
  readonly advanceAfterHours: number;
  readonly choices: readonly ArcChoiceDef[];
}

export interface EventArcDef {
  readonly id: string;
  readonly name: string;
  readonly timeoutHours: number;
  readonly stages: readonly ArcStageDef[];
}

export interface ActiveArcInstance {
  readonly id: string;
  readonly arcDefId: string;
  readonly stageIndex: number;
  readonly elapsedHours: number;
  readonly mx: number;
  readonly my: number;
}

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

export function spawnEventArc(
  state: WorldState,
  arcDefId: string,
  mx: number,
  my: number,
): WorldState {
  const def = ARCS_V3[arcDefId];
  if (!def) return state;
  if (state.activeArcs.length >= MAX_ACTIVE_ARCS) return state;
  if (state.activeArcs.some((a) => a.arcDefId === arcDefId)) return state;

  const instance: ActiveArcInstance = {
    id: `${arcDefId}:${state.worldTick}:${state.activeArcs.length}`,
    arcDefId,
    stageIndex: 0,
    elapsedHours: 0,
    mx: Math.max(0, Math.min(255, Math.floor(mx))),
    my: Math.max(0, Math.min(255, Math.floor(my))),
  };

  return appendChronicle(
    {
      ...state,
      activeArcs: [...state.activeArcs, instance],
    },
    {
      kind: 'discovery',
      message: `World Arc began: ${def.name} (${def.stages[0]?.label ?? 'Opening'}).`,
    },
  );
}

export function advanceActiveArcs(state: WorldState, hoursElapsed: number): WorldState {
  const hrs = Number.isFinite(hoursElapsed) && hoursElapsed > 0 ? hoursElapsed : 0;
  if (hrs === 0 || state.activeArcs.length === 0) return state;

  const nextArcs: ActiveArcInstance[] = [];
  let current = state;

  for (const arc of state.activeArcs) {
    const def = ARCS_V3[arc.arcDefId];
    if (!def) continue;

    const nextElapsed = arc.elapsedHours + hrs;
    if (nextElapsed >= def.timeoutHours) {
      current = appendChronicle(current, {
        kind: 'info',
        message: `World Arc concluded in your absence: ${def.name}.`,
      });
      continue;
    }

    let nextStageIdx = arc.stageIndex;
    while (nextStageIdx < def.stages.length - 1) {
      const stage = def.stages[nextStageIdx]!;
      if (nextElapsed >= stage.advanceAfterHours) {
        nextStageIdx++;
      } else {
        break;
      }
    }

    if (nextStageIdx > arc.stageIndex) {
      current = appendChronicle(current, {
        kind: 'info',
        message: `${def.name} progressed to: ${def.stages[nextStageIdx]?.label ?? 'Final Stage'}.`,
      });
    }

    nextArcs.push({
      ...arc,
      stageIndex: nextStageIdx,
      elapsedHours: nextElapsed,
    });
  }

  return {
    ...current,
    activeArcs: nextArcs,
  };
}

export function resolveArcChoice(
  state: WorldState,
  arcInstanceId: string,
  choiceId: string,
): WorldState {
  const idx = state.activeArcs.findIndex((a) => a.id === arcInstanceId);
  if (idx === -1) return state;
  const arc = state.activeArcs[idx]!;
  const def = ARCS_V3[arc.arcDefId];
  const stage = def?.stages[arc.stageIndex];
  const choice = stage?.choices.find((c) => c.id === choiceId);
  if (!def || !choice) return state;

  const nextComp = clamp(
    state.cultivator.comprehension + choice.comprehensionDelta,
    0,
    state.cultivator.comprehensionCap,
  );
  const nextInst = clamp(state.cultivator.instability + choice.instabilityDelta, 0, 100);
  const nextStones = Math.max(0, state.inventory.spiritStones + choice.spiritStonesDelta);

  const nextArcs = [...state.activeArcs];
  if (choice.completeArc || arc.stageIndex >= def.stages.length - 1) {
    nextArcs.splice(idx, 1);
  } else {
    nextArcs[idx] = { ...arc, stageIndex: arc.stageIndex + 1 };
  }

  return appendChronicle(
    {
      ...state,
      activeArcs: nextArcs,
      cultivator: {
        ...state.cultivator,
        comprehension: nextComp,
        instability: nextInst,
      },
      inventory: {
        ...state.inventory,
        spiritStones: nextStones,
      },
    },
    {
      kind: 'discovery',
      message: `${def.name}: chose "${choice.label}".`,
    },
  );
}

/**
 * Deterministically spawns a new world arc when fewer than 3 arcs are active.
 */
export function maybeSpawnWorldArc(
  state: WorldState,
  rngState: number,
): { state: WorldState; rngState: number; spawned: boolean } {
  if (state.activeArcs.length >= 3 || state.activeArcs.length >= MAX_ACTIVE_ARCS) {
    return { state, rngState, spawned: false };
  }

  const activeIds = new Set(state.activeArcs.map((a) => a.arcDefId));
  const pool = Object.keys(ARCS_V3).filter((id) => !activeIds.has(id));
  if (pool.length === 0) {
    return { state, rngState, spawned: false };
  }

  let rng = normalizeSeed(rngState);
  let rPick: number;
  let rX: number;
  let rY: number;
  [rng, rPick] = nextUint32(rng);
  [rng, rX] = nextUint32(rng);
  [rng, rY] = nextUint32(rng);

  const arcDefId = pool[rPick % pool.length]!;
  const mx = 16 + (rX % 224);
  const my = 16 + (rY % 224);
  const nextState = spawnEventArc(state, arcDefId, mx, my);
  return {
    state: nextState,
    rngState: rng,
    spawned: nextState.activeArcs.length > state.activeArcs.length,
  };
}
