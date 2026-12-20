import {
  isTerrainWalkable,
  type SurfaceIdValue,
  type TerrainIdValue,
} from '../data/v2/surfaces';
import {
  MAX_ENTITIES,
  StatusBit,
  despawnEntity,
  getEntitySlotAt,
  spawnEntity,
  type EntitySlot,
} from '../entities/entityTable';
import { appendChronicle, markChunkDirty, type WorldState } from '../v2/state';
import { chunkKey, cloneChunksMap, getOrCreateChunk, worldToChunk } from '../world/chunk';
import { applySurfaceReaction } from '../world/surfaces';
import { collectActiveTags, getNormalizedPowerTier, type AffinityTag } from './paths';
import { evaluateTagInteractions } from './tagMatrix';

export type EffectOp =
  | {
      readonly op: 'DAMAGE';
      readonly amount: number;
      readonly element: 'physical' | 'qi' | 'soul' | 'mental';
      readonly scaleAttr?: 'atk' | 'tier';
      readonly elevationMult?: number;
    }
  | {
      readonly op: 'HEAL_OR_RESOURCE';
      readonly resource: 'hp' | 'qi' | 'stamina' | 'hunger';
      readonly amount: number;
    }
  | {
      readonly op: 'APPLY_STATUS';
      readonly status: string;
      readonly bit: number;
    }
  | {
      readonly op: 'CLEANSE_STATUS';
      readonly bit: number;
    }
  | {
      readonly op: 'SPAWN_SURFACE';
      readonly surface: SurfaceIdValue;
      readonly ttl: number;
      readonly radius?: number;
    }
  | {
      readonly op: 'DISPLACE';
      readonly mode: 'knockback' | 'pull' | 'blink';
      readonly distance: number;
    }
  | {
      readonly op: 'SUMMON_ENTITY';
      readonly kind: string;
      readonly hp: number;
      readonly atk: number;
      readonly def: number;
      readonly speed: number;
      readonly maxActiveForOwner?: number;
    }
  | {
      readonly op: 'SEAL_OR_STEAL';
      readonly mode: 'seal' | 'steal';
      readonly turns: number;
    }
  | {
      readonly op: 'ALTER_TERRAIN';
      readonly terrain: TerrainIdValue;
      readonly radius?: number;
    }
  | {
      readonly op: 'AURA_SUPPRESS';
      readonly radius: number;
      readonly tierAdvantageRequired: number;
    }
  | {
      readonly op: 'SELF_BACKLASH';
      readonly hpCost?: number;
      readonly staminaCost?: number;
      readonly instabilityDelta?: number;
    };

export interface AbilityV3Def {
  readonly id: string;
  readonly name: string;
  readonly pathId: string;
  readonly minTier: number;
  readonly tags: readonly AffinityTag[];
  readonly slot: 'action' | 'swift' | 'reaction' | 'passive';
  readonly targeting: {
    readonly shape: 'self' | 'single' | 'line' | 'cone' | 'ring';
    readonly range: number;
    readonly requiresLoS: boolean;
  };
  readonly costs: {
    readonly stamina?: number;
    readonly qi?: number;
    readonly spirituality?: number;
    readonly hp?: number;
    readonly itemCharges?: string;
  };
  readonly ops: readonly EffectOp[];
  readonly sourceRefs?: readonly string[];
}

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

function cloneSlot(slots: (EntitySlot | null)[], idx: number): EntitySlot | null {
  const s = slots[idx];
  return s ? { ...s, intent: { ...s.intent } } : null;
}

/**
 * Pure, copy-on-write EffectOp[] virtual machine.
 * Executes a sequence of data-driven primitives without mutating the input WorldState,
 * WorldChunk typed arrays, or EntityTable slots.
 */
export function runEffectOps(
  state: WorldState,
  actorSlot: number,
  targetWx: number,
  targetWy: number,
  ops: readonly EffectOp[],
  _abilityTags: readonly AffinityTag[] = [],
): WorldState {
  if (actorSlot < 0 || actorSlot >= MAX_ENTITIES || !state.entities.slots[actorSlot]) {
    return state;
  }

  let current: WorldState = {
    ...state,
    entities: {
      ...state.entities,
      slots: [...state.entities.slots],
    },
    chunks: state.chunks,
    dirtyChunkKeys: state.dirtyChunkKeys,
    cultivator: { ...state.cultivator },
  };
  let chunksCloned = false;

  const ensureClonedChunks = () => {
    if (!chunksCloned) {
      current = { ...current, chunks: cloneChunksMap(current.chunks) };
      chunksCloned = true;
    }
    return current.chunks;
  };

  const activeTags = collectActiveTags(current.cultivator.activePaths);
  const interactions = evaluateTagInteractions(
    activeTags,
    current.cultivator.activePaths.length,
    current.cultivator.bloodlineId ? 1 : 0,
  );

  for (const effect of ops) {
    const slots = [...current.entities.slots];
    const actor = cloneSlot(slots, actorSlot);
    if (!actor) break;

    switch (effect.op) {
      case 'DAMAGE': {
        const targetIdx = getEntitySlotAt(current.entities, targetWx, targetWy);
        if (targetIdx === -1) break;
        const target = cloneSlot(slots, targetIdx);
        if (!target) break;
        let rawDmg = Math.max(0, effect.amount);
        if (effect.scaleAttr === 'atk') {
          rawDmg += actor.atk;
        }
        if (effect.elevationMult && effect.elevationMult > 0) {
          rawDmg *= effect.elevationMult;
        }
        let mitigated = Math.max(0, Math.round(rawDmg));
        if (rawDmg > 0 && effect.element === 'physical') {
          mitigated = Math.max(1, Math.round(rawDmg - Math.floor(target.def * 0.5)));
        } else if (rawDmg > 0 && effect.element === 'qi') {
          mitigated = Math.max(1, Math.round(rawDmg - Math.floor(target.def * 0.25)));
        }
        target.hp = clamp(target.hp - mitigated, 0, target.maxHp);
        slots[targetIdx] = target;
        let nextEntities = { ...current.entities, slots };
        if (targetIdx > 0 && target.hp <= 0) {
          nextEntities = despawnEntity(nextEntities, targetIdx);
        }
        current = appendChronicle(
          { ...current, entities: nextEntities },
          {
            kind: 'combat',
            message: `${actor.kind} deals ${mitigated} ${effect.element} dmg to ${target.kind}.`,
            wx: targetWx,
            wy: targetWy,
          },
        );
        break;
      }

      case 'HEAL_OR_RESOURCE': {
        const delta = Number.isFinite(effect.amount) ? effect.amount : 0;
        if (effect.resource === 'hp') {
          actor.hp = clamp(actor.hp + delta, 0, actor.maxHp);
        } else if (effect.resource === 'qi') {
          actor.qi = clamp(actor.qi + delta, 0, actor.qiCap);
        } else if (effect.resource === 'stamina') {
          actor.stamina = clamp(actor.stamina + delta, 0, actor.maxStamina);
        } else if (effect.resource === 'hunger' && actorSlot === 0) {
          current = {
            ...current,
            cultivator: {
              ...current.cultivator,
              hunger: clamp(current.cultivator.hunger + delta, 0, current.cultivator.maxHunger),
            },
          };
          break;
        }
        slots[actorSlot] = actor;
        current = { ...current, entities: { ...current.entities, slots } };
        break;
      }

      case 'APPLY_STATUS': {
        const targetIdx = getEntitySlotAt(current.entities, targetWx, targetWy);
        if (targetIdx === -1) break;
        const target = cloneSlot(slots, targetIdx);
        if (!target) break;
        target.statusMask |= effect.bit;
        slots[targetIdx] = target;
        current = { ...current, entities: { ...current.entities, slots } };
        break;
      }

      case 'CLEANSE_STATUS': {
        const targetIdx = getEntitySlotAt(current.entities, targetWx, targetWy);
        if (targetIdx === -1) break;
        const target = cloneSlot(slots, targetIdx);
        if (!target) break;
        target.statusMask &= ~effect.bit;
        slots[targetIdx] = target;
        current = { ...current, entities: { ...current.entities, slots } };
        break;
      }

      case 'SPAWN_SURFACE': {
        const chunks = ensureClonedChunks();
        const r = Math.max(0, Math.min(3, Math.floor(effect.radius ?? 0)));
        let dirty = current.dirtyChunkKeys;
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            const wx = targetWx + dx;
            const wy = targetWy + dy;
            const result = applySurfaceReaction(
              chunks,
              current.worldSeed,
              wx,
              wy,
              effect.surface,
              current.entities,
              Math.max(1, Math.floor(effect.ttl)),
            );
            for (const [ax, ay] of result.affectedCoords) {
              const pos = worldToChunk(ax, ay);
              dirty = markChunkDirty(dirty, chunkKey(pos.cx, pos.cy));
            }
          }
        }
        current = { ...current, chunks, dirtyChunkKeys: dirty };
        break;
      }

      case 'ALTER_TERRAIN': {
        const chunks = ensureClonedChunks();
        const r = Math.max(0, Math.min(2, Math.floor(effect.radius ?? 0)));
        let dirty = current.dirtyChunkKeys;
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            const wx = targetWx + dx;
            const wy = targetWy + dy;
            const pos = worldToChunk(wx, wy);
            const ch = getOrCreateChunk(chunks, current.worldSeed, pos.cx, pos.cy);
            ch.terrain[pos.idx] = effect.terrain;
            dirty = markChunkDirty(dirty, chunkKey(pos.cx, pos.cy));
          }
        }
        current = { ...current, chunks, dirtyChunkKeys: dirty };
        break;
      }

      case 'DISPLACE': {
        const dist = Math.max(1, Math.min(8, Math.floor(effect.distance)));
        const chunks = ensureClonedChunks();
        if (effect.mode === 'blink') {
          const pos = worldToChunk(targetWx, targetWy);
          const ch = getOrCreateChunk(chunks, current.worldSeed, pos.cx, pos.cy);
          const occupied = getEntitySlotAt(current.entities, targetWx, targetWy) !== -1;
          if (isTerrainWalkable(ch.terrain[pos.idx]!) && !occupied) {
            actor.wx = targetWx;
            actor.wy = targetWy;
            slots[actorSlot] = actor;
            current = { ...current, chunks, entities: { ...current.entities, slots } };
          } else {
            current = { ...current, chunks };
          }
          break;
        }
        const targetIdx = getEntitySlotAt(current.entities, targetWx, targetWy);
        if (targetIdx === -1 || targetIdx === actorSlot) break;
        const target = cloneSlot(slots, targetIdx);
        if (!target) break;
        const dirSign = effect.mode === 'knockback' ? 1 : -1;
        const dx = target.wx === actor.wx ? 0 : target.wx > actor.wx ? 1 : -1;
        const dy = target.wy === actor.wy ? 0 : target.wy > actor.wy ? 1 : -1;
        let curX = target.wx;
        let curY = target.wy;
        let slammed = false;
        for (let s = 0; s < dist; s++) {
          const nx = curX + dx * dirSign;
          const ny = curY + dy * dirSign;
          const pos = worldToChunk(nx, ny);
          const ch = getOrCreateChunk(chunks, current.worldSeed, pos.cx, pos.cy);
          const blocked = !isTerrainWalkable(ch.terrain[pos.idx]!);
          const occ = getEntitySlotAt({ ...current.entities, slots }, nx, ny) !== -1;
          if (blocked || occ) {
            slammed = blocked;
            break;
          }
          curX = nx;
          curY = ny;
        }
        target.wx = curX;
        target.wy = curY;
        if (slammed) {
          target.hp = clamp(target.hp - 4, 0, target.maxHp);
        }
        slots[targetIdx] = target;
        let nextEntities = { ...current.entities, slots };
        if (targetIdx > 0 && target.hp <= 0) {
          nextEntities = despawnEntity(nextEntities, targetIdx);
        }
        current = { ...current, chunks, entities: nextEntities };
        break;
      }

      case 'SUMMON_ENTITY': {
        if (effect.maxActiveForOwner !== undefined) {
          const owned = current.entities.slots.filter(
            (s) => s !== null && s.ownerSlot === actorSlot && s.kind === effect.kind,
          ).length;
          if (owned >= effect.maxActiveForOwner) {
            current = appendChronicle(current, {
              kind: 'warning',
              message: `Cannot summon more ${effect.kind} (limit ${effect.maxActiveForOwner}).`,
              wx: targetWx,
              wy: targetWy,
            });
            break;
          }
        }
        const spawned = spawnEntity(current.entities, {
          kind: effect.kind,
          faction: 'summon',
          wx: targetWx,
          wy: targetWy,
          hp: Math.max(1, effect.hp),
          maxHp: Math.max(1, effect.hp),
          qi: 0,
          qiCap: 0,
          stamina: 20,
          maxStamina: 20,
          atk: Math.max(0, effect.atk),
          def: Math.max(0, effect.def),
          speed: Math.max(1, effect.speed),
          ownerSlot: actorSlot,
        });
        if (!spawned) {
          current = appendChronicle(current, {
            kind: 'warning',
            message: `Entity table full (${MAX_ENTITIES}); ${effect.kind} summon failed.`,
            wx: targetWx,
            wy: targetWy,
          });
          break;
        }
        current = appendChronicle(
          { ...current, entities: spawned.table },
          {
            kind: 'info',
            message: `Summoned ${effect.kind}.`,
            wx: targetWx,
            wy: targetWy,
          },
        );
        break;
      }

      case 'SEAL_OR_STEAL': {
        const targetIdx = getEntitySlotAt(current.entities, targetWx, targetWy);
        if (targetIdx === -1) break;
        const target = cloneSlot(slots, targetIdx);
        if (!target) break;
        target.intent = {
          kind: 'idle',
          targetWx: target.wx,
          targetWy: target.wy,
          label: effect.mode === 'seal' ? `Sealed (${effect.turns}t)` : `Copied (${effect.turns}t)`,
        };
        slots[targetIdx] = target;
        current = appendChronicle(
          { ...current, entities: { ...current.entities, slots } },
          {
            kind: 'combat',
            message:
              effect.mode === 'seal'
                ? `Sealed ${target.kind} for ${effect.turns} turn(s).`
                : `Temporarily mirrored a technique from ${target.kind}.`,
            wx: targetWx,
            wy: targetWy,
          },
        );
        break;
      }

      case 'AURA_SUPPRESS': {
        const r = Math.max(1, Math.min(12, Math.floor(effect.radius)));
        const actorTier =
          actorSlot === 0 ? getNormalizedPowerTier(current.cultivator.pathStages) : 0;
        let suppressedCount = 0;
        for (let i = 1; i < MAX_ENTITIES; i++) {
          const e = slots[i];
          if (!e || e.hp <= 0 || i === actorSlot || e.faction === 'summon') continue;
          const dist = Math.max(Math.abs(e.wx - targetWx), Math.abs(e.wy - targetWy));
          const targetTier = Math.max(0, Math.floor(e.maxHp / 40));
          if (dist <= r && actorTier - targetTier >= effect.tierAdvantageRequired) {
            slots[i] = {
              ...e,
              statusMask: e.statusMask | StatusBit.Chilled,
              intent: { ...e.intent, label: 'Suppressed' },
            };
            suppressedCount++;
          }
        }
        current = appendChronicle(
          { ...current, entities: { ...current.entities, slots } },
          {
            kind: 'combat',
            message: `Aura pressure suppresses ${suppressedCount} nearby target(s).`,
            wx: targetWx,
            wy: targetWy,
          },
        );
        break;
      }

      case 'SELF_BACKLASH': {
        const mult = 1 - interactions.backlashReduction;
        const hpCost = Math.max(0, Math.round((effect.hpCost ?? 0) * mult));
        const staminaCost = Math.max(0, Math.round((effect.staminaCost ?? 0) * mult));
        const instDelta = Math.max(0, Math.round((effect.instabilityDelta ?? 0) * mult));
        actor.hp = clamp(actor.hp - hpCost, 0, actor.maxHp);
        actor.stamina = clamp(actor.stamina - staminaCost, 0, actor.maxStamina);
        slots[actorSlot] = actor;
        const nextInst =
          actorSlot === 0
            ? clamp(current.cultivator.instability + instDelta, 0, 100)
            : current.cultivator.instability;
        current = {
          ...current,
          entities: { ...current.entities, slots },
          cultivator: { ...current.cultivator, instability: nextInst },
        };
        break;
      }
    }
  }

  return current;
}
