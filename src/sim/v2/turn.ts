import { ABILITIES_TABLE } from '../data/v2/abilities';
import { ABILITIES_V3 } from '../data/v3/abilities';
import { PATHS_V3 } from '../data/v3/paths';
import { ITEMS_TABLE } from '../data/v2/items';
import { REALMS_V2 } from '../data/v2/realms';
import { type CampPracticeId } from '../data/v2/skills';
import { SurfaceId, TerrainId, isTerrainWalkable } from '../data/v2/surfaces';
import { runEffectOps } from '../v3/effectVm';
import {
  applyFoundationBreakthrough,
  etchFormationArray,
  synthesizeBloodline,
} from '../v3/hooks';
import { collectActiveTags, getNormalizedPowerTier } from '../v3/paths';
import { evaluateTagInteractions } from '../v3/tagMatrix';
import { reincarnateIntoNextLifetime } from '../v3/legacy';
import { PLANE_DEFS, isValidPlaneId, type PlaneId } from '../v3/planes';
import { maybeSpawnWorldArc, resolveArcChoice } from '../v3/arcs';
import { getNotableNpcBoardCoord, recordNpcInteraction, type NpcInteractionKind } from '../v3/npcs';
import { spawnEcologyForChunk } from '../v3/ecology';
import { projectMacroIntoChunk } from '../v3/landmarks';
import { getOrBuildMacroAtlas, getOrBuildWorldHistory } from '../v3/worldBridge';
import {
  MAX_ENTITIES,
  StatusBit,
  despawnEntity,
  getEntitySlotAt,
  type EntitySlot,
} from '../entities/entityTable';
import { getEfficiencyPct, grantSkillXp } from '../entities/skills';
import { nextUint32 } from '../rng';
import { chunkKey, cloneChunksMap, getOrCreateChunk, worldToChunk } from '../world/chunk';
import { computeVisibility } from '../world/los';
import { applySurfaceReaction, tickChunkSurfaces } from '../world/surfaces';
import { DISCOVERY_FLAGS, unlockFlag } from './discovery';
import { validateWorldState } from './invariants';
import { appendChronicle, markChunkDirty, type WorldState } from './state';

export type PlayerTurnAction =
  | { type: 'MOVE'; dx: -1 | 0 | 1; dy: -1 | 0 | 1 }
  | { type: 'USE_ABILITY'; abilityId: string; targetWx: number; targetWy: number }
  | { type: 'USE_ITEM'; itemId: string }
  | { type: 'FORAGE_TILE' }
  | { type: 'OBSERVE_TILE' }
  | { type: 'ATTEMPT_BREAKTHROUGH' }
  | { type: 'SET_CAMP_PRACTICE'; practiceId: CampPracticeId }
  | { type: 'SET_CAMP_HERE' }
  | { type: 'CAST_V3_ABILITY'; abilityId: string; targetWx: number; targetWy: number }
  | { type: 'ADVANCE_PATH'; pathId: string }
  | { type: 'SYNTHESIZE_BLOODLINE'; bloodlineId: string; donorPurity: number; hasPurifier: boolean }
  | { type: 'ETCH_FORMATION'; centerWx: number; centerWy: number; radius?: number }
  | { type: 'SHIFT_PLANE'; planeId: PlaneId }
  | { type: 'TRIGGER_REINCARNATION'; causeOfDeath: string }
  | { type: 'INTERACT_NPC'; npcId: string; interactionKind: NpcInteractionKind }
  | { type: 'RESOLVE_ARC_CHOICE'; arcInstanceId: string; choiceId: string }
  | { type: 'WAIT' }
  | { type: 'END_TURN' };

export function computePlayerAtk(state: WorldState): number {
  const player = state.entities.slots[0]!;
  const eff = getEfficiencyPct(player.stamina, player.maxStamina, state.protoSkills.famine.rank) / 100;
  const weaponDef = state.cultivator.equippedWeaponId
    ? ITEMS_TABLE[state.cultivator.equippedWeaponId]
    : undefined;
  const weaponBonus =
    weaponDef && state.cultivator.weaponDurability > 0 ? (weaponDef.atkBonus ?? 0) : 0;
  const skillBonus =
    state.cultivator.equippedWeaponId && state.cultivator.weaponDurability > 0
      ? state.protoSkills.blade.rank
      : state.protoSkills.unarmed.rank;
  return Math.max(1, Math.round((player.atk + weaponBonus + skillBonus) * eff));
}

export function computePlayerDef(state: WorldState): number {
  const player = state.entities.slots[0]!;
  const armorDef = state.cultivator.equippedArmorId
    ? ITEMS_TABLE[state.cultivator.equippedArmorId]
    : undefined;
  const armorBonus =
    armorDef && state.cultivator.armorDurability > 0 ? (armorDef.defBonus ?? 0) : 0;
  return player.def + armorBonus;
}

function runEnemyTurns(state: WorldState): WorldState {
  let current = state;
  let slots = [...current.entities.slots];
  let player = slots[0]!;
  const playerDef = computePlayerDef(current);

  for (let i = 1; i < MAX_ENTITIES; i++) {
    const enemy = slots[i];
    if (!enemy || enemy.hp <= 0 || enemy.faction === 'summon') continue;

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

  // Defeat setback: return to Sanctuary Camp with HP 1, +5y age
  if (player.hp <= 0) {
    let recoveredTable = { ...current.entities, slots: [...current.entities.slots] };
    const campOccupant = getEntitySlotAt(recoveredTable, current.camp.wx, current.camp.wy);
    if (campOccupant > 0) {
      const occ = recoveredTable.slots[campOccupant]!;
      let moved = false;
      for (const [odx, ody] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nx = current.camp.wx + odx;
        const ny = current.camp.wy + ody;
        const nPos = worldToChunk(nx, ny);
        const nChunk = getOrCreateChunk(current.chunks, current.worldSeed, nPos.cx, nPos.cy, current.currentPlane);
        if (isTerrainWalkable(nChunk.terrain[nPos.idx]!) && getEntitySlotAt(recoveredTable, nx, ny) === -1) {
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
      wx: current.camp.wx,
      wy: current.camp.wy,
      hp: 1,
      stamina: Math.max(10, player.stamina),
    };
    const nextAge = Math.min(current.cultivator.lifespanYears, current.cultivator.ageYears + 5);
    current = appendChronicle(
      {
        ...current,
        cultivator: {
          ...current.cultivator,
          ageYears: nextAge,
          instability: Math.min(100, current.cultivator.instability + 15),
        },
        entities: { ...recoveredTable, slots: recoveredSlots },
      },
      {
        kind: 'warning',
        message: 'Critically wounded! You crawled back to Sanctuary Camp (+5y age).',
        wx: current.camp.wx,
        wy: current.camp.wy,
      },
    );
    computeVisibility(current.chunks, current.worldSeed, current.camp.wx, current.camp.wy, 7, current.currentPlane);
  }

  return current;
}

function advanceTurnClock(state: WorldState): WorldState {
  tickChunkSurfaces(state.chunks);
  const afterEnemies = runEnemyTurns(state);
  const player = afterEnemies.entities.slots[0]!;
  const hungerNext = Math.max(0, afterEnemies.cultivator.hunger - 0.5);
  const staminaRegen = hungerNext > 15 ? 8 : 3;
  const slots = [...afterEnemies.entities.slots];
  slots[0] = {
    ...player,
    stamina: Math.min(player.maxStamina, player.stamina + staminaRegen),
  };

  const nextTick = afterEnemies.worldTick + 1;
  let nextWorld: WorldState = {
    ...afterEnemies,
    worldTick: nextTick,
    turnEconomy: {
      movePoints: afterEnemies.turnEconomy.maxMovePoints,
      maxMovePoints: afterEnemies.turnEconomy.maxMovePoints,
      hasAction: true,
      hasSwift: true,
    },
    cultivator: {
      ...afterEnemies.cultivator,
      hunger: hungerNext,
    },
    entities: { ...afterEnemies.entities, slots },
  };
  if (nextTick > 0 && nextTick % 12 === 0) {
    const autoArc = maybeSpawnWorldArc(nextWorld, nextWorld.rngState);
    nextWorld = { ...autoArc.state, rngState: autoArc.rngState };
  }
  return nextWorld;
}

export function applyStrike(
  state: WorldState,
  abilityId: string,
  targetWx: number,
  targetWy: number,
): WorldState {
  const def = ABILITIES_TABLE[abilityId];
  if (!def || !state.cultivator.knownAbilities.includes(abilityId)) {
    return state;
  }

  if (def.slot === 'action' && !state.turnEconomy.hasAction) {
    return appendChronicle(state, { kind: 'warning', message: 'No Main Action remaining this turn.' });
  }
  if (def.slot === 'swift' && !state.turnEconomy.hasSwift) {
    return appendChronicle(state, { kind: 'warning', message: 'No Swift Action remaining this turn.' });
  }

  const player = state.entities.slots[0]!;
  const dist = Math.max(Math.abs(targetWx - player.wx), Math.abs(targetWy - player.wy));
  const pPos = worldToChunk(player.wx, player.wy);
  const tPos = worldToChunk(targetWx, targetWy);
  const pChunk = getOrCreateChunk(state.chunks, state.worldSeed, pPos.cx, pPos.cy, state.currentPlane);
  const tChunk = getOrCreateChunk(state.chunks, state.worldSeed, tPos.cx, tPos.cy, state.currentPlane);
  const pElev = pChunk.elevation[pPos.idx]!;
  const tElev = tChunk.elevation[tPos.idx]!;
  const effectiveRange = def.range + (pElev > tElev ? 1 : 0);

  if (dist > effectiveRange) {
    return appendChronicle(state, { kind: 'warning', message: 'Target is out of range.' });
  }
  if (player.qi < def.qiCost) {
    return appendChronicle(state, { kind: 'warning', message: 'Insufficient Qi.' });
  }

  // Handle Swift Sidestep movement
  if (abilityId === 'quick_step') {
    if (!isTerrainWalkable(tChunk.terrain[tPos.idx]!) || getEntitySlotAt(state.entities, targetWx, targetWy) !== -1) {
      return state;
    }
    const slots = [...state.entities.slots];
    slots[0] = {
      ...player,
      wx: targetWx,
      wy: targetWy,
      stamina: Math.max(0, player.stamina - def.staminaCost),
    };
    let next: WorldState = {
      ...state,
      chunks: cloneChunksMap(state.chunks),
      turnEconomy: { ...state.turnEconomy, hasSwift: false },
      entities: { ...state.entities, slots },
      dirtyChunkKeys: markChunkDirty(state.dirtyChunkKeys, chunkKey(tPos.cx, tPos.cy, state.currentPlane)),
    };
    computeVisibility(next.chunks, next.worldSeed, targetWx, targetWy, 7, state.currentPlane);
    validateWorldState(next);
    return next;
  }

  let next = state;
  let dirty = next.dirtyChunkKeys;
  let reactionBurst = 0;
  let affectedCoords: [number, number][] = [];

  if (def.createsSurface !== SurfaceId.None) {
    const react = applySurfaceReaction(
      next.chunks,
      next.worldSeed,
      targetWx,
      targetWy,
      def.createsSurface,
      next.entities,
      def.surfaceTtl,
    );
    reactionBurst = react.burstDamage;
    affectedCoords = react.affectedCoords;
    for (const [ax, ay] of react.affectedCoords) {
      const aPos = worldToChunk(ax, ay);
      dirty = markChunkDirty(dirty, chunkKey(aPos.cx, aPos.cy, next.currentPlane));
    }
    if (react.label) {
      next = appendChronicle(next, {
        kind: 'combat',
        message: `${react.label}!`,
        wx: targetWx,
        wy: targetWy,
      });
    }
  }

  const targetSlot = getEntitySlotAt(next.entities, targetWx, targetWy);
  let slots = [...next.entities.slots];
  let nextEntities = next.entities;
  let nextWeaponDp = next.cultivator.weaponDurability;
  let nextSkills = next.protoSkills;

  // Apply chain burst damage to entities standing on chained reaction tiles (excluding direct target handled below)
  if (reactionBurst > 0 && affectedCoords.length > 0) {
    for (const [ax, ay] of affectedCoords) {
      if (ax === targetWx && ay === targetWy && targetSlot > 0) continue;
      const chainSlot = getEntitySlotAt({ ...nextEntities, slots }, ax, ay);
      if (chainSlot <= 0) continue;
      const victim = slots[chainSlot]!;
      const rem = Math.max(0, victim.hp - reactionBurst);
      if (rem === 0) {
        nextEntities = despawnEntity({ ...nextEntities, slots }, chainSlot);
        slots = nextEntities.slots;
        const items = { ...next.inventory.items };
        items.beast_core = (items.beast_core ?? 0) + 1;
        next = {
          ...next,
          inventory: {
            ...next.inventory,
            spiritStones: next.inventory.spiritStones + 4,
            items,
          },
        };
        next = appendChronicle(next, {
          kind: 'combat',
          message: `Chain reaction defeated ${victim.kind} (+4 Stones, +1 Beast Core).`,
          wx: ax,
          wy: ay,
        });
      } else {
        slots = [...slots];
        slots[chainSlot] = { ...victim, hp: rem };
      }
    }
  }

  if (targetSlot > 0) {
    let target = slots[targetSlot]!;
    const baseAtk = computePlayerAtk(next);
    const highGroundMult = pElev > tElev ? 1.2 : 1.0;
    const bloodlineMult =
      next.cultivator.bloodlineId && target.faction === 'beast'
        ? 1.2 + next.cultivator.bloodlinePurity * 0.002
        : 1.0;
    let dmg =
      Math.max(1, Math.round(baseAtk * def.powerMult * highGroundMult * bloodlineMult) - target.def) +
      reactionBurst;

    // Knockback check
    if (def.knockback > 0) {
      const kdx = Math.sign(targetWx - player.wx);
      const kdy = Math.sign(targetWy - player.wy);
      const kx = target.wx + kdx * def.knockback;
      const ky = target.wy + kdy * def.knockback;
      const kPos = worldToChunk(kx, ky);
      const kChunk = getOrCreateChunk(next.chunks, next.worldSeed, kPos.cx, kPos.cy, next.currentPlane);
      if (!isTerrainWalkable(kChunk.terrain[kPos.idx]!)) {
        dmg += 6; // Wall slam bonus
        next = appendChronicle(next, {
          kind: 'combat',
          message: `Slammed ${target.kind} into obstacle (+6 impact dmg)!`,
          wx: target.wx,
          wy: target.wy,
        });
      } else if (getEntitySlotAt(nextEntities, kx, ky) === -1) {
        target = { ...target, wx: kx, wy: ky };
      }
    }

    const remainingHp = Math.max(0, target.hp - dmg);
    const usedBlade = nextWeaponDp > 0 && def.powerMult > 0;
    if (usedBlade) {
      nextWeaponDp = Math.max(0, nextWeaponDp - 1);
    }
    nextSkills = grantSkillXp(
      nextSkills,
      usedBlade ? 'blade' : 'unarmed',
      4,
    ).skills;

    if (remainingHp === 0) {
      nextEntities = despawnEntity({ ...nextEntities, slots }, targetSlot);
      slots = nextEntities.slots;
      const items = { ...next.inventory.items };
      items.beast_core = (items.beast_core ?? 0) + 1;
      next = {
        ...next,
        inventory: {
          ...next.inventory,
          spiritStones: next.inventory.spiritStones + 4,
          items,
        },
      };
      next = appendChronicle(next, {
        kind: 'combat',
        message: `Defeated ${target.kind} (+4 Stones, +1 Beast Core).`,
        wx: targetWx,
        wy: targetWy,
      });
    } else {
      slots = [...slots];
      slots[targetSlot] = { ...target, hp: remainingHp };
      next = appendChronicle(next, {
        kind: 'combat',
        message: `${def.name} hits ${target.kind} for ${dmg} dmg.`,
        wx: targetWx,
        wy: targetWy,
      });
    }
  }

  if (player.stamina <= 15) {
    nextSkills = grantSkillXp(nextSkills, 'famine', 3).skills;
  }

  const nextSlots = [...slots];
  const backlashHp = def.selfBacklashHp ?? 0;
  const extraStamDrain = def.selfStaminaDrain ?? 0;
  const curP = nextSlots[0]!;
  nextSlots[0] = {
    ...curP,
    hp: backlashHp > 0 ? Math.max(1, curP.hp - backlashHp) : curP.hp,
    stamina: Math.max(0, curP.stamina - def.staminaCost - extraStamDrain),
    qi: Math.max(0, curP.qi - def.qiCost),
    statusMask: backlashHp > 0 ? curP.statusMask | StatusBit.Wounded : curP.statusMask,
  };

  let knownAbilities = next.cultivator.knownAbilities;
  if (
    def.evolvesToAbilityId &&
    next.cultivator.bodyStage >= 3 &&
    !knownAbilities.includes(def.evolvesToAbilityId)
  ) {
    knownAbilities = [...knownAbilities, def.evolvesToAbilityId];
    next = appendChronicle(next, {
      kind: 'discovery',
      message: `${def.name} evolved into ${ABILITIES_TABLE[def.evolvesToAbilityId]?.name ?? def.evolvesToAbilityId}!`,
      wx: player.wx,
      wy: player.wy,
    });
  }

  const digestionGain = def.actingTag ? 10 : 0;
  const nextDigestion = Math.min(100, next.cultivator.digestionProgress + digestionGain);
  const nextInstab = def.actingTag
    ? Math.max(0, next.cultivator.instability - 3)
    : next.cultivator.instability;

  next = {
    ...next,
    turnEconomy: {
      ...next.turnEconomy,
      hasAction: def.slot === 'action' ? false : next.turnEconomy.hasAction,
      hasSwift: def.slot === 'swift' ? false : next.turnEconomy.hasSwift,
    },
    cultivator: {
      ...next.cultivator,
      weaponDurability: nextWeaponDp,
      knownAbilities,
      digestionProgress: nextDigestion,
      instability: nextInstab,
    },
    protoSkills: nextSkills,
    entities: { ...nextEntities, slots: nextSlots },
    dirtyChunkKeys: dirty,
  };

  validateWorldState(next);
  return next;
}

export function stepTurn(inputState: WorldState, action: PlayerTurnAction): WorldState {
  const state: WorldState = {
    ...inputState,
    chunks: cloneChunksMap(inputState.chunks),
  };
  const player = state.entities.slots[0]!;
  let next = state;

  switch (action.type) {
    case 'MOVE': {
      const tx = player.wx + action.dx;
      const ty = player.wy + action.dy;
      const occupant = getEntitySlotAt(state.entities, tx, ty);
      if (occupant > 0) {
        return applyStrike(state, 'basic_strike', tx, ty);
      }
      if (state.turnEconomy.movePoints <= 0) {
        return appendChronicle(state, { kind: 'warning', message: 'Out of Movement this turn; End Turn.' });
      }
      const tPos = worldToChunk(tx, ty);
      const tKey = chunkKey(tPos.cx, tPos.cy, state.currentPlane);
      const isNewChunk = !state.chunks.has(tKey);
      const nextChunks = cloneChunksMap(state.chunks);
      let tChunk = getOrCreateChunk(nextChunks, state.worldSeed, tPos.cx, tPos.cy, state.currentPlane);
      if (isNewChunk && state.currentPlane === 0) {
        const atlas = getOrBuildMacroAtlas(state.worldSeed);
        const history = getOrBuildWorldHistory(state.worldSeed);
        tChunk = projectMacroIntoChunk(tChunk, atlas, history);
        nextChunks.set(tKey, tChunk);
      }
      if (!isTerrainWalkable(tChunk.terrain[tPos.idx]!)) {
        return state;
      }

      const walkDiscount = Math.max(0.5, 1 - state.protoSkills.walking.rank * 0.02);
      const stamCost = Math.max(1, Math.round(4 * walkDiscount));
      const slots = [...state.entities.slots];
      slots[0] = {
        ...player,
        wx: tx,
        wy: ty,
        stamina: Math.max(0, player.stamina - stamCost),
      };
      let nextEntities = { ...state.entities, slots };
      if (isNewChunk) {
        const regionTier = Math.max(0.5, getNormalizedPowerTier(state.cultivator.pathStages));
        nextEntities = spawnEcologyForChunk(
          nextEntities,
          tChunk,
          state.worldSeed,
          tPos.cx,
          tPos.cy,
          regionTier,
          2,
        );
      }
      let skills = grantSkillXp(state.protoSkills, 'walking', 3).skills;
      if (player.stamina <= 15) {
        skills = grantSkillXp(skills, 'famine', 2).skills;
      }
      if (tChunk.surface[tPos.idx] === SurfaceId.SpiritWater) {
        skills = grantSkillXp(skills, 'rain_endurance', 2).skills;
      }

      next = {
        ...state,
        chunks: nextChunks,
        turnEconomy: {
          ...state.turnEconomy,
          movePoints: state.turnEconomy.movePoints - 1,
        },
        protoSkills: skills,
        entities: nextEntities,
        dirtyChunkKeys: markChunkDirty(state.dirtyChunkKeys, tKey),
      };
      computeVisibility(next.chunks, next.worldSeed, tx, ty, 7, state.currentPlane);
      break;
    }

    case 'USE_ABILITY':
      return applyStrike(state, action.abilityId, action.targetWx, action.targetWy);

    case 'USE_ITEM': {
      const qty = state.inventory.items[action.itemId] ?? 0;
      const def = ITEMS_TABLE[action.itemId];
      if (qty <= 0 || !def || def.kind === 'material') return state;

      if (def.kind === 'weapon' || def.kind === 'armor') {
        const nextCultivator =
          def.kind === 'weapon'
            ? {
                ...state.cultivator,
                equippedWeaponId: def.id,
                weaponDurability: def.maxDurability ?? 40,
              }
            : {
                ...state.cultivator,
                equippedArmorId: def.id,
                armorDurability: def.maxDurability ?? 40,
              };
        next = appendChronicle(
          {
            ...state,
            cultivator: nextCultivator,
          },
          { kind: 'info', message: `Equipped ${def.name}.` },
        );
        break;
      }

      const items = { ...state.inventory.items, [action.itemId]: qty - 1 };
      const slots = [...state.entities.slots];
      let nextPlayer: EntitySlot = {
        ...player,
        hp: Math.min(player.maxHp, player.hp + (def.healHp ?? 0)),
        stamina: Math.min(player.maxStamina, player.stamina + (def.restoreStamina ?? 0)),
      };
      slots[0] = nextPlayer;

      let practices = state.camp.discoveredPractices;
      if (def.unlocksPracticeId && !practices.includes(def.unlocksPracticeId as CampPracticeId)) {
        practices = [...practices, def.unlocksPracticeId as CampPracticeId];
      }
      let knownAbilities = state.cultivator.knownAbilities;
      if (def.unlocksAbilityId && !knownAbilities.includes(def.unlocksAbilityId)) {
        knownAbilities = [...knownAbilities, def.unlocksAbilityId];
      }

      next = appendChronicle(
        {
          ...state,
          turnEconomy: {
            ...state.turnEconomy,
            movePoints: state.turnEconomy.movePoints + (def.grantMovePoints ?? 0),
          },
          camp: { ...state.camp, discoveredPractices: practices },
          cultivator: {
            ...state.cultivator,
            knownAbilities,
            instability: Math.max(0, Math.min(100, state.cultivator.instability + (def.instabilityDelta ?? 0))),
            bloodlineId: def.bloodlineId ?? state.cultivator.bloodlineId,
            bloodlinePurity: Math.min(
              100,
              state.cultivator.bloodlinePurity + (def.bloodlinePurityDelta ?? 0),
            ),
            hunger: Math.min(
              state.cultivator.maxHunger,
              state.cultivator.hunger + (def.restoreHunger ?? 0),
            ),
          },
          inventory: { ...state.inventory, items },
          entities: { ...state.entities, slots },
        },
        {
          kind: def.kind === 'scroll' ? 'discovery' : 'info',
          message:
            def.kind === 'scroll'
              ? `Comprehended ${def.name}!`
              : `Used ${def.name}.`,
        },
      );
      break;
    }

    case 'OBSERVE_TILE': {
      if (!state.turnEconomy.hasSwift) {
        return appendChronicle(state, { kind: 'warning', message: 'No Swift Action left.' });
      }
      let richTile = false;
      let sawAnomaly = false;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const tPos = worldToChunk(player.wx + dx, player.wy + dy);
          const tChunk = getOrCreateChunk(state.chunks, state.worldSeed, tPos.cx, tPos.cy, state.currentPlane);
          const terrain = tChunk.terrain[tPos.idx]!;
          if (terrain === TerrainId.SpiritVein || terrain === TerrainId.Altar) {
            richTile = true;
            sawAnomaly = true;
          } else if (terrain === TerrainId.RuinFloor) {
            richTile = true;
          }
        }
      }
      const compGain = richTile ? 2 : 1;
      const skills = grantSkillXp(state.protoSkills, 'observation', richTile ? 6 : 3).skills;
      const nextComp = Math.min(state.cultivator.comprehensionCap, state.cultivator.comprehension + compGain);
      const nextDigestion = Math.min(100, state.cultivator.digestionProgress + 8);
      const nextInstab = Math.max(0, state.cultivator.instability - 2);
      next = appendChronicle(
        {
          ...state,
          turnEconomy: { ...state.turnEconomy, hasSwift: false },
          protoSkills: skills,
          cultivator: {
            ...state.cultivator,
            comprehension: nextComp,
            digestionProgress: nextDigestion,
            instability: nextInstab,
          },
        },
        {
          kind: richTile ? 'discovery' : 'info',
          message: `Observed surroundings (+${compGain} Comprehension).`,
          wx: player.wx,
          wy: player.wy,
        },
      );
      if (sawAnomaly) {
        next = unlockFlag(
          next,
          DISCOVERY_FLAGS.FIRST_ANOMALY_SEEN,
          'You notice a faint hum radiating from nearby ground.',
        );
        next = unlockFlag(
          next,
          DISCOVERY_FLAGS.QI_SENSED,
          'A subtle current brushes your senses—the world breathes with unseen energy.',
        );
      }
      break;
    }

    case 'ATTEMPT_BREAKTHROUGH': {
      const nextRealm = REALMS_V2[state.cultivator.realmIndex + 1];
      if (!nextRealm) {
        return appendChronicle(state, { kind: 'info', message: 'Already at the highest realm in Phase 2.' });
      }
      const reqComp = Math.min(nextRealm.requiredComprehension, state.cultivator.comprehensionCap);
      if (state.cultivator.comprehension < reqComp) {
        return appendChronicle(state, {
          kind: 'warning',
          message: `Need ${reqComp} Comprehension to break through to ${nextRealm.name}.`,
        });
      }
      const quality = Math.min(
        100,
        Math.round(
          60 +
            (state.cultivator.comprehension / Math.max(1, state.cultivator.comprehensionCap)) * 25 +
            state.cultivator.bodyStage * 3 -
            state.cultivator.instability * 0.25,
        ),
      );
      const qMult = 1 + quality / 200;
      const slots = [...state.entities.slots];
      const nextMaxHp = Math.round(player.maxHp * 1.45 * (0.9 + qMult * 0.1));
      const nextQiCap = Math.max(nextRealm.baseQiCap, Math.round(nextRealm.baseQiCap * qMult));
      slots[0] = {
        ...player,
        maxHp: nextMaxHp,
        hp: nextMaxHp,
        qiCap: nextQiCap,
        qi: nextQiCap,
        atk: Math.round(player.atk * 1.35),
        def: player.def + 2,
      };
      next = appendChronicle(
        {
          ...state,
          cultivator: {
            ...state.cultivator,
            realmIndex: nextRealm.index,
            comprehensionCap: Math.max(state.cultivator.comprehensionCap, nextRealm.comprehensionCap),
            lifespanYears: Math.max(state.cultivator.lifespanYears, nextRealm.lifespanYears),
            foundationQuality: Math.max(state.cultivator.foundationQuality, quality),
          },
          entities: { ...state.entities, slots },
        },
        {
          kind: 'discovery',
          message: `Broke through to ${nextRealm.name}! Foundation Quality: ${quality}%.`,
          wx: player.wx,
          wy: player.wy,
        },
      );
      break;
    }

    case 'FORAGE_TILE': {
      if (!state.turnEconomy.hasAction) {
        return appendChronicle(state, { kind: 'warning', message: 'No Main Action left.' });
      }
      const [nextRng, roll] = nextUint32(state.rngState);
      const itemId = roll % 2 === 0 ? 'wild_fruit' : 'spirit_herb';
      const items = {
        ...state.inventory.items,
        [itemId]: (state.inventory.items[itemId] ?? 0) + 1,
      };
      const skills = grantSkillXp(state.protoSkills, 'foraging', 4).skills;
      next = appendChronicle(
        {
          ...state,
          rngState: nextRng,
          turnEconomy: { ...state.turnEconomy, hasAction: false },
          protoSkills: skills,
          inventory: { ...state.inventory, items },
        },
        { kind: 'info', message: `Foraged 1x ${ITEMS_TABLE[itemId]?.name ?? itemId}.` },
      );
      break;
    }

    case 'SET_CAMP_PRACTICE': {
      if (!state.camp.discoveredPractices.includes(action.practiceId)) {
        return state;
      }
      next = {
        ...state,
        camp: { ...state.camp, practiceId: action.practiceId },
      };
      break;
    }

    case 'SET_CAMP_HERE': {
      next = appendChronicle(
        {
          ...state,
          camp: { ...state.camp, wx: player.wx, wy: player.wy },
        },
        { kind: 'info', message: `Moved Sanctuary Camp to (${player.wx}, ${player.wy}).`, wx: player.wx, wy: player.wy },
      );
      break;
    }

    case 'CAST_V3_ABILITY': {
      const def = ABILITIES_V3[action.abilityId];
      if (!def) {
        return appendChronicle(state, { kind: 'warning', message: `Unknown v3 ability: ${action.abilityId}.` });
      }
      if (!Number.isInteger(action.targetWx) || !Number.isInteger(action.targetWy)) {
        return appendChronicle(state, { kind: 'warning', message: 'Target coordinates must be integers.' });
      }
      if (def.slot === 'action' && !state.turnEconomy.hasAction) {
        return appendChronicle(state, { kind: 'warning', message: 'No Main Action left.' });
      }
      if (def.slot === 'swift' && !state.turnEconomy.hasSwift) {
        return appendChronicle(state, { kind: 'warning', message: 'No Swift Action left.' });
      }
      const actorTier = getNormalizedPowerTier(state.cultivator.pathStages);
      if (actorTier < def.minTier) {
        return appendChronicle(state, {
          kind: 'warning',
          message: `Requires Power Tier ${def.minTier.toFixed(1)} to cast ${def.name}.`,
        });
      }
      const qiCost = (def.costs.qi ?? 0) + (def.costs.spirituality ?? 0);
      const staminaCost = def.costs.stamina ?? 0;
      const hpCost = def.costs.hp ?? 0;
      if (player.qi < qiCost || player.stamina < staminaCost || player.hp <= hpCost) {
        return appendChronicle(state, { kind: 'warning', message: `Not enough resources for ${def.name}.` });
      }
      const range = Math.max(Math.abs(action.targetWx - player.wx), Math.abs(action.targetWy - player.wy));
      if (range > def.targeting.range) {
        return appendChronicle(state, { kind: 'warning', message: `${def.name} target out of range.` });
      }
      if (def.targeting.requiresLoS && (action.targetWx !== player.wx || action.targetWy !== player.wy)) {
        const tPos = worldToChunk(action.targetWx, action.targetWy);
        const tChunk = state.chunks.get(chunkKey(tPos.cx, tPos.cy, state.currentPlane));
        if (tChunk && tChunk.visibility[tPos.idx] !== 2) {
          return appendChronicle(state, { kind: 'warning', message: 'Target not in line of sight.' });
        }
      }
      const slots = [...state.entities.slots];
      slots[0] = {
        ...player,
        qi: Math.max(0, player.qi - qiCost),
        stamina: Math.max(0, player.stamina - staminaCost),
        hp: Math.max(0, player.hp - hpCost),
      };
      const spentState: WorldState = {
        ...state,
        turnEconomy: {
          ...state.turnEconomy,
          hasAction: def.slot === 'action' ? false : state.turnEconomy.hasAction,
          hasSwift: def.slot === 'swift' ? false : state.turnEconomy.hasSwift,
        },
        entities: { ...state.entities, slots },
      };
      next = runEffectOps(spentState, 0, action.targetWx, action.targetWy, def.ops, def.tags);
      break;
    }

    case 'ADVANCE_PATH': {
      const pathDef = PATHS_V3[action.pathId];
      if (!pathDef) {
        return appendChronicle(state, { kind: 'warning', message: `Unknown path: ${action.pathId}.` });
      }
      const currentStage = state.cultivator.pathStages[action.pathId] ?? 0;
      const nextStageIdx = currentStage + 1;
      if (nextStageIdx >= pathDef.stages.length) {
        return appendChronicle(state, { kind: 'info', message: `${pathDef.name} is already at Apex.` });
      }
      const nextStage = pathDef.stages[nextStageIdx]!;
      if (state.cultivator.comprehension < nextStage.breakthroughCost) {
        return appendChronicle(state, {
          kind: 'warning',
          message: `Need ${nextStage.breakthroughCost} comprehension to advance ${pathDef.name}.`,
        });
      }
      const nextActivePaths = state.cultivator.activePaths.includes(action.pathId)
        ? state.cultivator.activePaths
        : [...state.cultivator.activePaths, action.pathId];
      const nextPathStages = {
        ...state.cultivator.pathStages,
        [action.pathId]: nextStageIdx,
      };
      const tags = collectActiveTags(nextActivePaths);
      const interactions = evaluateTagInteractions(
        tags,
        nextActivePaths.length,
        state.cultivator.bloodlineId ? 1 : 0,
      );
      const nextInst = Math.min(100, Math.max(0, state.cultivator.instability + interactions.instabilityDelta));
      const baseState: WorldState = {
        ...state,
        cultivator: {
          ...state.cultivator,
          comprehension: Math.max(0, state.cultivator.comprehension - nextStage.breakthroughCost),
          lifespanYears: state.cultivator.lifespanYears + nextStage.lifespanBonusYears,
          instability: nextInst,
          activePaths: nextActivePaths,
          pathStages: nextPathStages,
        },
      };
      const graded = applyFoundationBreakthrough(baseState, 0);
      next = appendChronicle(
        graded.state,
        {
          kind: 'discovery',
          message: `Advanced ${pathDef.name} to ${nextStage.label} (Tier ${nextStage.powerTier.toFixed(1)}).`,
        },
      );
      break;
    }

    case 'SYNTHESIZE_BLOODLINE': {
      next = synthesizeBloodline(state, action.bloodlineId, action.donorPurity, action.hasPurifier);
      break;
    }

    case 'ETCH_FORMATION': {
      next = etchFormationArray(
        state,
        action.centerWx,
        action.centerWy,
        action.radius ?? 1,
        SurfaceId.SpiritWater,
        6,
      );
      break;
    }

    case 'SHIFT_PLANE': {
      if (!isValidPlaneId(action.planeId)) {
        return appendChronicle(state, { kind: 'warning', message: 'Invalid plane id.' });
      }
      const chunks = cloneChunksMap(state.chunks);
      const pos = worldToChunk(player.wx, player.wy);
      const targetKey = chunkKey(pos.cx, pos.cy, action.planeId);
      getOrCreateChunk(chunks, state.worldSeed, pos.cx, pos.cy, action.planeId);
      computeVisibility(chunks, state.worldSeed, player.wx, player.wy, 7, action.planeId);
      const planeDef = PLANE_DEFS[action.planeId];
      next = appendChronicle(
        {
          ...state,
          currentPlane: action.planeId,
          chunks,
          dirtyChunkKeys: markChunkDirty(state.dirtyChunkKeys, targetKey),
        },
        {
          kind: 'discovery',
          message: `Entered ${planeDef.name} (Qi x${planeDef.qiMult.toFixed(1)}).`,
          wx: player.wx,
          wy: player.wy,
        },
      );
      break;
    }

    case 'TRIGGER_REINCARNATION': {
      next = reincarnateIntoNextLifetime(state, action.causeOfDeath);
      break;
    }

    case 'INTERACT_NPC': {
      const idx = state.notableNpcs.findIndex((n) => n.id === action.npcId);
      if (idx === -1) {
        return appendChronicle(state, { kind: 'warning', message: 'NPC not found.' });
      }
      const npc = state.notableNpcs[idx]!;
      const npcCoord = getNotableNpcBoardCoord(npc, idx);
      const dist = Math.max(Math.abs(npcCoord.wx - player.wx), Math.abs(npcCoord.wy - player.wy));
      if (dist > 1) {
        return appendChronicle(state, { kind: 'warning', message: 'Too far away to speak.' });
      }
      const res = recordNpcInteraction(npc, action.interactionKind, state.worldTick);
      const nextNpcs = [...state.notableNpcs];
      nextNpcs[idx] = res.npc;
      next = appendChronicle(
        { ...state, notableNpcs: nextNpcs },
        { kind: 'info', message: `${res.npc.name}: ${res.reply}` },
      );
      break;
    }

    case 'RESOLVE_ARC_CHOICE': {
      next = resolveArcChoice(state, action.arcInstanceId, action.choiceId);
      break;
    }

    case 'WAIT': {
      const slots = [...state.entities.slots];
      slots[0] = {
        ...player,
        stamina: Math.min(player.maxStamina, player.stamina + 4),
      };
      next = {
        ...state,
        entities: { ...state.entities, slots },
      };
      break;
    }

    case 'END_TURN':
      next = advanceTurnClock(state);
      break;
  }

  validateWorldState(next);
  return next;
}
