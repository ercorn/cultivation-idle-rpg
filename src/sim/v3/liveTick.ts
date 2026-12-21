import { ITEMS_TABLE } from '../data/v2/items';
import { SurfaceId, isTerrainWalkable } from '../data/v2/surfaces';
import {
  MAX_ENTITIES,
  despawnEntity,
  getEntitySlotAt,
  type EntitySlot,
} from '../entities/entityTable';
import { DISCOVERY_FLAGS, computeAgeYears, unlockFlag } from '../v2/discovery';
import { validateWorldState } from '../v2/invariants';
import { appendChronicle, markChunkDirty, type WorldState } from '../v2/state';
import {
  applyStrike,
  computePlayerDef,
  stepTurn,
  type PlayerTurnAction,
} from '../v2/turn';
import {
  chunkKey,
  cloneChunksMap,
  generateChunk,
  getOrCreateChunk,
  worldToChunk,
  type WorldChunk,
} from '../world/chunk';
import { computeVisibility } from '../world/los';
import { tickChunkSurfaces } from '../world/surfaces';
import { reincarnateIntoNextLifetime } from './legacy';

export const ALERT_RADIUS = 5;
export const BEAT_MINUTES = 15;
export const HUNGER_DRAIN_PER_BEAT = 0.08;
export const GRAVE_INJURY_MINUTES = 30 * 1440;

export type ZeroTickCommand =
  | { type: 'SET_STANCE'; stance: 'balanced' | 'defensive' | 'meditate' }
  | { type: 'QUICK_EAT'; itemId: string }
  | { type: 'DISMISS_CARD'; cardId: string };

export type ArmedSlot =
  | {
      kind: 'ability';
      abilityId: string;
      targetWx: number;
      targetWy: number;
      targetEntityId?: number;
      isV3: boolean;
    }
  | { kind: 'interact'; targetWx: number; targetWy: number; npcId?: string }
  | null;

export interface InputBufferState {
  zeroTickToggles: ZeroTickCommand[];
  nextAction: PlayerTurnAction | null;
  moveQueue: Array<{ wx: number; wy: number }>;
  armedSlot: ArmedSlot;
  /** UI-only timestamp for preview animations. FORBIDDEN inside stepLiveBeat(). */
  lastBufferedAt: number;
  cancelRequested: boolean;
}

export type LiveBeatEvent =
  | { kind: 'step'; wx: number; wy: number }
  | { kind: 'hit'; targetWx: number; targetWy: number; damage: number; targetSlot: number }
  | { kind: 'crit'; targetWx: number; targetWy: number; damage: number; targetSlot: number }
  | { kind: 'blocked'; wx: number; wy: number; reason: string }
  | { kind: 'discovery'; flagId: string }
  | { kind: 'grave_injury'; wx: number; wy: number; untilMin: number }
  | { kind: 'reincarnate'; generation: number; cause: string }
  | { kind: 'threat_stop'; reason: 'hostile' | 'low_hp' | 'hazard' }
  | { kind: 'eat'; itemId: string }
  | { kind: 'interact_ready'; targetWx: number; targetWy: number; npcId?: string };

export function createEmptyInputBuffer(): InputBufferState {
  return {
    zeroTickToggles: [],
    nextAction: null,
    moveQueue: [],
    armedSlot: null,
    lastBufferedAt: 0,
    cancelRequested: false,
  };
}

const CARDINAL_DIRS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

function isHostileFaction(faction: EntitySlot['faction']): boolean {
  return faction === 'beast' || faction === 'rogue';
}

function isHazardSurface(surface: number): boolean {
  return surface === SurfaceId.Fire || surface === SurfaceId.LightningField;
}

function cloneArmedSlot(slot: ArmedSlot): ArmedSlot {
  if (!slot) return null;
  return { ...slot };
}

function readTerrainPure(
  world: WorldState,
  scratch: Map<string, WorldChunk>,
  wx: number,
  wy: number,
): number {
  const pos = worldToChunk(wx, wy);
  const key = chunkKey(pos.cx, pos.cy, world.currentPlane);
  let ch = world.chunks.get(key) ?? scratch.get(key);
  if (!ch) {
    ch = generateChunk(world.worldSeed, pos.cx, pos.cy, world.currentPlane);
    scratch.set(key, ch);
  }
  return ch.terrain[pos.idx]!;
}

/**
 * Deterministic 4-directional BFS shortest walkable path.
 * Does not mutate `world.chunks`. Returns steps excluding start, capped at `maxSteps`.
 */
export function computeBfsPath(
  world: WorldState,
  startWx: number,
  startWy: number,
  goalWx: number,
  goalWy: number,
  maxSteps = 32,
): Array<{ wx: number; wy: number }> {
  if (maxSteps <= 0 || (startWx === goalWx && startWy === goalWy)) {
    return [];
  }

  const scratch = new Map<string, WorldChunk>();
  const startKey = `${startWx},${startWy}`;
  const goalKey = `${goalWx},${goalWy}`;
  const visited = new Set<string>([startKey]);
  const parent = new Map<string, string>();
  const queue: Array<{ wx: number; wy: number; dist: number }> = [
    { wx: startWx, wy: startWy, dist: 0 },
  ];

  let found = false;
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.dist >= maxSteps) continue;

    for (const [dx, dy] of CARDINAL_DIRS) {
      const nx = cur.wx + dx;
      const ny = cur.wy + dy;
      const nKey = `${nx},${ny}`;
      if (visited.has(nKey)) continue;
      visited.add(nKey);

      const isGoal = nKey === goalKey;
      const terrain = readTerrainPure(world, scratch, nx, ny);
      if (!isTerrainWalkable(terrain) && !isGoal) continue;
      if (!isTerrainWalkable(terrain)) continue;

      parent.set(nKey, `${cur.wx},${cur.wy}`);
      if (isGoal) {
        found = true;
        break;
      }
      queue.push({ wx: nx, wy: ny, dist: cur.dist + 1 });
    }
    if (found) break;
  }

  if (!found) {
    return [];
  }

  const path: Array<{ wx: number; wy: number }> = [];
  let cursor = goalKey;
  while (cursor !== startKey) {
    const sep = cursor.indexOf(',');
    const wx = Number(cursor.slice(0, sep));
    const wy = Number(cursor.slice(sep + 1));
    path.push({ wx, wy });
    const prev = parent.get(cursor);
    if (!prev) break;
    cursor = prev;
  }
  path.reverse();
  return path.slice(0, maxSteps);
}

function resetLiveTurnEconomy(state: WorldState): WorldState {
  return {
    ...state,
    turnEconomy: {
      ...state.turnEconomy,
      movePoints: state.turnEconomy.maxMovePoints,
      hasAction: true,
      hasSwift: true,
    },
  };
}

function executeStepMove(
  state: WorldState,
  tx: number,
  ty: number,
  events: LiveBeatEvent[],
): { state: WorldState; moved: boolean } {
  const player = state.entities.slots[0]!;
  const tPos = worldToChunk(tx, ty);
  const tKey = chunkKey(tPos.cx, tPos.cy, state.currentPlane);
  const tChunk = getOrCreateChunk(state.chunks, state.worldSeed, tPos.cx, tPos.cy, state.currentPlane);
  if (!isTerrainWalkable(tChunk.terrain[tPos.idx]!)) {
    events.push({ kind: 'blocked', wx: tx, wy: ty, reason: 'terrain' });
    return { state, moved: false };
  }
  const occupant = getEntitySlotAt(state.entities, tx, ty);
  if (occupant > 0) {
    events.push({ kind: 'blocked', wx: tx, wy: ty, reason: 'occupied' });
    return { state, moved: false };
  }

  const slots = [...state.entities.slots];
  slots[0] = { ...player, wx: tx, wy: ty };
  const next: WorldState = {
    ...state,
    entities: { ...state.entities, slots },
    dirtyChunkKeys: markChunkDirty(state.dirtyChunkKeys, tKey),
  };
  computeVisibility(next.chunks, next.worldSeed, tx, ty, 7, next.currentPlane);
  events.push({ kind: 'step', wx: tx, wy: ty });
  return { state: next, moved: true };
}

function executeMeleeStrike(
  state: WorldState,
  targetWx: number,
  targetWy: number,
  events: LiveBeatEvent[],
): WorldState {
  const targetSlot = getEntitySlotAt(state.entities, targetWx, targetWy);
  const beforeHp = targetSlot > 0 ? (state.entities.slots[targetSlot]?.hp ?? 0) : 0;
  let next = applyStrike(resetLiveTurnEconomy(state), 'basic_strike', targetWx, targetWy);
  if (targetSlot > 0) {
    const afterHp = next.entities.slots[targetSlot]?.hp ?? 0;
    const damage = Math.max(0, beforeHp - afterHp);
    if (damage > 0) {
      events.push({ kind: 'hit', targetWx, targetWy, damage, targetSlot });
      next = unlockFlag(
        next,
        DISCOVERY_FLAGS.COMBAT_ENGAGED,
        'Steel and nerve clash for the first time.',
      );
    }
  }
  return next;
}

function runMinimalEnemyStep(
  state: WorldState,
  events: LiveBeatEvent[],
): WorldState {
  let current = state;
  const slots = [...current.entities.slots];
  let player = slots[0]!;
  const playerDef = computePlayerDef(current);
  let playerTookDamage = false;

  for (let i = 1; i < MAX_ENTITIES; i++) {
    const enemy = slots[i];
    if (!enemy || enemy.hp <= 0 || enemy.faction === 'summon') continue;
    if (!isHostileFaction(enemy.faction)) continue;

    const dx = player.wx - enemy.wx;
    const dy = player.wy - enemy.wy;
    const dist = Math.abs(dx) + Math.abs(dy);

    if (dist <= 1) {
      const dmg = Math.max(1, enemy.atk - Math.floor(playerDef * 0.5));
      const nextHp = Math.max(0, player.hp - dmg);
      player = { ...player, hp: nextHp };
      slots[0] = player;
      slots[i] = {
        ...enemy,
        intent: {
          kind: 'attack',
          targetWx: player.wx,
          targetWy: player.wy,
          label: `Strike (${dmg} dmg)`,
        },
      };
      playerTookDamage = true;
      events.push({
        kind: 'hit',
        targetWx: player.wx,
        targetWy: player.wy,
        damage: dmg,
        targetSlot: 0,
      });
      current = appendChronicle(current, {
        kind: 'combat',
        message: `${enemy.kind} strikes you for ${dmg} dmg.`,
        wx: enemy.wx,
        wy: enemy.wy,
      });
    } else if (dist <= 8) {
      const stepX = dx === 0 ? 0 : dx > 0 ? 1 : -1;
      const stepY = dy === 0 ? 0 : dy > 0 ? 1 : -1;
      const candX = Math.abs(dx) >= Math.abs(dy) ? enemy.wx + stepX : enemy.wx;
      const candY = Math.abs(dx) >= Math.abs(dy) ? enemy.wy : enemy.wy + stepY;
      const pos = worldToChunk(candX, candY);
      const ch = getOrCreateChunk(current.chunks, current.worldSeed, pos.cx, pos.cy, current.currentPlane);
      const walkable = isTerrainWalkable(ch.terrain[pos.idx]!);
      const occupied = getEntitySlotAt({ ...current.entities, slots }, candX, candY) !== -1;

      if (walkable && !occupied) {
        slots[i] = {
          ...enemy,
          wx: candX,
          wy: candY,
          intent: {
            kind: Math.abs(player.wx - candX) + Math.abs(player.wy - candY) <= 1 ? 'attack' : 'move',
            targetWx: player.wx,
            targetWy: player.wy,
            label: 'Closing in',
          },
        };
      }
    }
  }

  current = {
    ...current,
    entities: { ...current.entities, slots },
  };

  if (playerTookDamage) {
    current = unlockFlag(
      current,
      DISCOVERY_FLAGS.COMBAT_ENGAGED,
      'You feel the sting of mortal danger.',
    );
  }

  return current;
}

function retreatToCamp(state: WorldState): WorldState {
  let recoveredTable = {
    ...state.entities,
    slots: [...state.entities.slots],
  };
  const player = recoveredTable.slots[0]!;
  const campOccupant = getEntitySlotAt(recoveredTable, state.camp.wx, state.camp.wy);
  if (campOccupant > 0) {
    const occ = recoveredTable.slots[campOccupant]!;
    let moved = false;
    for (const [odx, ody] of CARDINAL_DIRS) {
      const nx = state.camp.wx + odx;
      const ny = state.camp.wy + ody;
      const nPos = worldToChunk(nx, ny);
      const nChunk = getOrCreateChunk(state.chunks, state.worldSeed, nPos.cx, nPos.cy, state.currentPlane);
      if (
        isTerrainWalkable(nChunk.terrain[nPos.idx]!) &&
        getEntitySlotAt(recoveredTable, nx, ny) === -1
      ) {
        recoveredTable.slots[campOccupant] = { ...occ, wx: nx, wy: ny };
        moved = true;
        break;
      }
    }
    if (!moved) {
      recoveredTable = despawnEntity(recoveredTable, campOccupant);
    }
  }
  const recoveredSlots = [...recoveredTable.slots];
  recoveredSlots[0] = {
    ...player,
    wx: state.camp.wx,
    wy: state.camp.wy,
    hp: 1,
    stamina: Math.max(10, player.stamina),
  };
  const worldMinutes = state.worldMinutes ?? 0;
  const untilMin = worldMinutes + GRAVE_INJURY_MINUTES;
  const next: WorldState = appendChronicle(
    {
      ...state,
      gravelyInjuredUntilMin: untilMin,
      cultivator: {
        ...state.cultivator,
        instability: Math.min(100, state.cultivator.instability + 10),
      },
      entities: { ...recoveredTable, slots: recoveredSlots },
    },
    {
      kind: 'warning',
      message: 'Gravely injured! You retreat to camp to recover (30 days).',
      wx: state.camp.wx,
      wy: state.camp.wy,
      worldMinutes,
    },
  );
  computeVisibility(next.chunks, next.worldSeed, state.camp.wx, state.camp.wy, 7, next.currentPlane);
  return next;
}

function applyReincarnation(state: WorldState, cause: string): WorldState {
  const currentMin = state.worldMinutes ?? 0;
  const reborn = reincarnateIntoNextLifetime(state, cause);
  return {
    ...reborn,
    worldMinutes: currentMin,
    gravelyInjuredUntilMin: 0,
    cultivator: {
      ...reborn.cultivator,
      startingAgeYears: 16,
      birthWorldMinutes: currentMin,
      ageYears: 16,
    },
  };
}

/**
 * Pure, deterministic single live-heartbeat step (spec §1.2).
 * NEVER reads `inputBuffer.lastBufferedAt`. Does not mutate inputs.
 */
export function stepLiveBeat(
  inputWorld: WorldState,
  inputBuffer: InputBufferState,
): { world: WorldState; nextBuffer: InputBufferState; events: LiveBeatEvent[] } {
  const events: LiveBeatEvent[] = [];
  let state: WorldState = {
    ...inputWorld,
    chunks: cloneChunksMap(inputWorld.chunks),
  };
  const flagsBefore = new Set(Object.keys(state.discoveryFlags ?? {}));

  let moveQueue = inputBuffer.moveQueue.map((p) => ({ wx: p.wx, wy: p.wy }));
  let nextAction: PlayerTurnAction | null = inputBuffer.nextAction;
  let armedSlot: ArmedSlot = cloneArmedSlot(inputBuffer.armedSlot);

  // 1. Interrupt & safety auto-stop
  if (inputBuffer.cancelRequested) {
    moveQueue = [];
    nextAction = null;
    armedSlot = null;
  }

  if (moveQueue.length > 0) {
    const player = state.entities.slots[0]!;
    let stopReason: 'hostile' | 'low_hp' | 'hazard' | null = null;

    if (player.hp < player.maxHp * 0.3) {
      stopReason = 'low_hp';
    } else {
      for (let i = 1; i < MAX_ENTITIES; i++) {
        const e = state.entities.slots[i];
        if (!e || e.hp <= 0 || !isHostileFaction(e.faction)) continue;
        const cheb = Math.max(Math.abs(e.wx - player.wx), Math.abs(e.wy - player.wy));
        if (cheb <= ALERT_RADIUS) {
          stopReason = 'hostile';
          break;
        }
      }
    }

    if (!stopReason) {
      const nextStep = moveQueue[0]!;
      const nPos = worldToChunk(nextStep.wx, nextStep.wy);
      const nChunk = getOrCreateChunk(state.chunks, state.worldSeed, nPos.cx, nPos.cy, state.currentPlane);
      if (isHazardSurface(nChunk.surface[nPos.idx]!)) {
        stopReason = 'hazard';
      }
    }

    if (stopReason) {
      moveQueue = [];
      events.push({ kind: 'threat_stop', reason: stopReason });
    }
  }

  // 2. Zero-tick toggles (drain all; consume at most 1 QUICK_EAT per beat)
  let ateThisBeat = false;
  for (const cmd of inputBuffer.zeroTickToggles) {
    if (cmd.type === 'QUICK_EAT' && !ateThisBeat) {
      const qty = state.inventory.items[cmd.itemId] ?? 0;
      const def = ITEMS_TABLE[cmd.itemId];
      if (qty > 0 && def && (def.kind === 'food' || def.kind === 'pill')) {
        const player = state.entities.slots[0]!;
        const slots = [...state.entities.slots];
        slots[0] = {
          ...player,
          hp: Math.min(player.maxHp, player.hp + (def.healHp ?? 0)),
          stamina: Math.min(player.maxStamina, player.stamina + (def.restoreStamina ?? 0)),
        };
        const items = { ...state.inventory.items, [cmd.itemId]: qty - 1 };
        state = appendChronicle(
          {
            ...state,
            cultivator: {
              ...state.cultivator,
              hunger: Math.min(
                state.cultivator.maxHunger,
                state.cultivator.hunger + (def.restoreHunger ?? 0),
              ),
            },
            inventory: { ...state.inventory, items },
            entities: { ...state.entities, slots },
          },
          { kind: 'info', message: `Ate ${def.name}.` },
        );
        ateThisBeat = true;
        events.push({ kind: 'eat', itemId: cmd.itemId });
      }
    }
  }

  // 3. Primary Player Action (first match wins)
  if (nextAction !== null) {
    const action = nextAction;
    nextAction = null;
    if (action.type === 'MOVE') {
      const player = state.entities.slots[0]!;
      const tx = player.wx + action.dx;
      const ty = player.wy + action.dy;
      const occ = getEntitySlotAt(state.entities, tx, ty);
      if (occ > 0 && isHostileFaction(state.entities.slots[occ]!.faction)) {
        state = executeMeleeStrike(state, tx, ty, events);
      } else {
        state = executeStepMove(state, tx, ty, events).state;
      }
    } else if (action.type === 'USE_ABILITY') {
      const targetSlot = getEntitySlotAt(state.entities, action.targetWx, action.targetWy);
      const beforeHp = targetSlot > 0 ? (state.entities.slots[targetSlot]?.hp ?? 0) : 0;
      state = applyStrike(
        resetLiveTurnEconomy(state),
        action.abilityId,
        action.targetWx,
        action.targetWy,
      );
      if (targetSlot > 0) {
        const afterHp = state.entities.slots[targetSlot]?.hp ?? 0;
        const dmg = Math.max(0, beforeHp - afterHp);
        if (dmg > 0) {
          events.push({
            kind: 'hit',
            targetWx: action.targetWx,
            targetWy: action.targetWy,
            damage: dmg,
            targetSlot,
          });
          state = unlockFlag(
            state,
            DISCOVERY_FLAGS.COMBAT_ENGAGED,
            'Steel and nerve clash for the first time.',
          );
        }
      }
    } else if (action.type !== 'WAIT' && action.type !== 'END_TURN') {
      state = stepTurn(resetLiveTurnEconomy(state), action);
    }
  } else if (armedSlot !== null) {
    const player = state.entities.slots[0]!;
    if (armedSlot.kind === 'ability') {
      let targetWx = armedSlot.targetWx;
      let targetWy = armedSlot.targetWy;
      if (armedSlot.targetEntityId !== undefined) {
        const targetEntityId = armedSlot.targetEntityId;
        const live = state.entities.slots.find(
          (s) => s !== null && s.id === targetEntityId && s.hp > 0,
        );
        if (live) {
          targetWx = live.wx;
          targetWy = live.wy;
        }
      }
      const targetSlot = getEntitySlotAt(state.entities, targetWx, targetWy);
      const beforeHp = targetSlot > 0 ? (state.entities.slots[targetSlot]?.hp ?? 0) : 0;
      if (armedSlot.isV3) {
        state = stepTurn(resetLiveTurnEconomy(state), {
          type: 'CAST_V3_ABILITY',
          abilityId: armedSlot.abilityId,
          targetWx,
          targetWy,
        });
      } else {
        state = applyStrike(resetLiveTurnEconomy(state), armedSlot.abilityId, targetWx, targetWy);
      }
      if (targetSlot > 0) {
        const afterHp = state.entities.slots[targetSlot]?.hp ?? 0;
        const dmg = Math.max(0, beforeHp - afterHp);
        if (dmg > 0) {
          events.push({ kind: 'hit', targetWx, targetWy, damage: dmg, targetSlot });
          state = unlockFlag(
            state,
            DISCOVERY_FLAGS.COMBAT_ENGAGED,
            'Steel and nerve clash for the first time.',
          );
        }
      }
      armedSlot = null;
    } else {
      const dist = Math.max(
        Math.abs(armedSlot.targetWx - player.wx),
        Math.abs(armedSlot.targetWy - player.wy),
      );
      if (dist <= 1) {
        events.push({
          kind: 'interact_ready',
          targetWx: armedSlot.targetWx,
          targetWy: armedSlot.targetWy,
          npcId: armedSlot.npcId,
        });
        armedSlot = null;
      } else {
        const path = computeBfsPath(state, player.wx, player.wy, armedSlot.targetWx, armedSlot.targetWy);
        if (path.length > 0) {
          const step = path[0]!;
          state = executeStepMove(state, step.wx, step.wy, events).state;
        } else {
          events.push({ kind: 'blocked', wx: armedSlot.targetWx, wy: armedSlot.targetWy, reason: 'unreachable' });
          armedSlot = null;
        }
      }
    }
  } else if (moveQueue.length > 0) {
    const goal = moveQueue[moveQueue.length - 1]!;
    const step = moveQueue.shift()!;
    const occ = getEntitySlotAt(state.entities, step.wx, step.wy);
    if (occ > 0 && isHostileFaction(state.entities.slots[occ]!.faction)) {
      state = executeMeleeStrike(state, step.wx, step.wy, events);
      moveQueue = [];
    } else {
      const moveRes = executeStepMove(state, step.wx, step.wy, events);
      if (moveRes.moved) {
        state = moveRes.state;
      } else {
        // Recompute path once if blocked
        const player = state.entities.slots[0]!;
        const recomputed = computeBfsPath(state, player.wx, player.wy, goal.wx, goal.wy);
        if (recomputed.length > 0) {
          const retry = recomputed.shift()!;
          const retryRes = executeStepMove(state, retry.wx, retry.wy, events);
          state = retryRes.state;
          moveQueue = retryRes.moved ? recomputed : [];
        } else {
          moveQueue = [];
        }
      }
    }
  }

  // 4. AI, Combat & Surface Phase
  state = runMinimalEnemyStep(state, events);
  tickChunkSurfaces(state.chunks);

  const nextTick = state.worldTick + 1;
  const nextMinutes = (state.worldMinutes ?? 0) + BEAT_MINUTES;
  const hungerNext = Math.max(0, Number((state.cultivator.hunger - HUNGER_DRAIN_PER_BEAT).toFixed(4)));
  const isStarving = hungerNext === 0;
  const staminaRegen = isStarving ? 3 : 8;
  const exhaustionDmg = isStarving && nextTick % 8 === 0 ? 1 : 0;

  const slots = [...state.entities.slots];
  const player = slots[0]!;
  slots[0] = {
    ...player,
    hp: exhaustionDmg > 0 ? Math.max(0, player.hp - exhaustionDmg) : player.hp,
    stamina: Math.min(player.maxStamina, player.stamina + staminaRegen),
  };

  state = {
    ...state,
    worldTick: nextTick,
    worldMinutes: nextMinutes,
    turnEconomy: {
      ...state.turnEconomy,
      movePoints: state.turnEconomy.maxMovePoints,
      hasAction: true,
      hasSwift: true,
    },
    cultivator: {
      ...state.cultivator,
      hunger: hungerNext,
    },
    entities: { ...state.entities, slots },
  };
  const nextAge = computeAgeYears(state);
  state = {
    ...state,
    cultivator: {
      ...state.cultivator,
      ageYears: nextAge,
    },
  };

  // Emit discovery events for any newly unlocked flags this beat
  for (const flagId of Object.keys(state.discoveryFlags ?? {})) {
    if (!flagsBefore.has(flagId)) {
      events.push({ kind: 'discovery', flagId });
    }
  }

  // Two-Tier Defeat (spec §4.1)
  const isGravelyInjured = (state.gravelyInjuredUntilMin ?? 0) > nextMinutes;
  const afterPlayer = state.entities.slots[0]!;

  if (nextAge >= state.cultivator.lifespanYears) {
    state = applyReincarnation(state, 'Old age');
    events.push({ kind: 'reincarnate', generation: state.generation, cause: 'Old age' });
  } else if (afterPlayer.hp <= 0) {
    if (isGravelyInjured) {
      state = applyReincarnation(state, 'Succumbed to grave injuries');
      events.push({
        kind: 'reincarnate',
        generation: state.generation,
        cause: 'Succumbed to grave injuries',
      });
    } else {
      state = retreatToCamp(state);
      events.push({
        kind: 'grave_injury',
        wx: state.camp.wx,
        wy: state.camp.wy,
        untilMin: state.gravelyInjuredUntilMin ?? nextMinutes + GRAVE_INJURY_MINUTES,
      });
    }
  }

  validateWorldState(state);

  const nextBuffer: InputBufferState = {
    zeroTickToggles: [],
    nextAction,
    moveQueue,
    armedSlot,
    lastBufferedAt: 0,
    cancelRequested: false,
  };

  return { world: state, nextBuffer, events };
}
