import { describe, expect, it } from 'vitest';
import { SurfaceId, TerrainId } from '../../../src/sim/data/v2/surfaces';
import { spawnEntity } from '../../../src/sim/entities/entityTable';
import { computeAgeYears, MINUTES_PER_YEAR } from '../../../src/sim/v2/discovery';
import { createV4InitialWorldState, type WorldState } from '../../../src/sim/v2/state';
import { chunkKey, getOrCreateChunk, worldToChunk } from '../../../src/sim/world/chunk';
import {
  computeBfsPath,
  createEmptyInputBuffer,
  stepLiveBeat,
  type InputBufferState,
} from '../../../src/sim/v3/liveTick';

function makeClearWorld(seed = 0x12345678): WorldState {
  const base = createV4InitialWorldState(seed);
  // Ensure a clean flat walkable grass patch around origin (-6..10, -6..10)
  const chunk = getOrCreateChunk(base.chunks, base.worldSeed, 0, 0, 0);
  for (let wy = 0; wy <= 10; wy++) {
    for (let wx = 0; wx <= 10; wx++) {
      const pos = worldToChunk(wx, wy);
      chunk.terrain[pos.idx] = TerrainId.Grass;
      chunk.surface[pos.idx] = SurfaceId.None;
      chunk.surfaceTtl[pos.idx] = 0;
      chunk.elevation[pos.idx] = 0;
    }
  }
  return base;
}

function serializeForDeterminism(world: WorldState, nextBuffer: InputBufferState, events: unknown) {
  const player = world.entities.slots[0]!;
  return JSON.stringify({
    worldTick: world.worldTick,
    worldMinutes: world.worldMinutes,
    rngState: world.rngState,
    ageYears: world.cultivator.ageYears,
    hunger: world.cultivator.hunger,
    instability: world.cultivator.instability,
    gravelyInjuredUntilMin: world.gravelyInjuredUntilMin,
    generation: world.generation,
    inventory: world.inventory,
    player,
    entities: world.entities.slots.filter(Boolean),
    chronicle: world.chronicle,
    nextBuffer,
    events,
  });
}

describe('liveTick: stepLiveBeat, InputBufferState, BFS & Two-Tier Defeat', () => {
  it('cancelRequested clears moveQueue, nextAction, and armedSlot', () => {
    const world = makeClearWorld();
    const buffer: InputBufferState = {
      ...createEmptyInputBuffer(),
      nextAction: { type: 'MOVE', dx: 1, dy: 0 },
      moveQueue: [
        { wx: 1, wy: 0 },
        { wx: 2, wy: 0 },
      ],
      armedSlot: { kind: 'interact', targetWx: 4, targetWy: 0, npcId: 'elder' },
      cancelRequested: true,
    };

    const res = stepLiveBeat(world, buffer);
    expect(res.world.entities.slots[0]!.wx).toBe(0);
    expect(res.world.entities.slots[0]!.wy).toBe(0);
    expect(res.nextBuffer.moveQueue).toEqual([]);
    expect(res.nextBuffer.nextAction).toBeNull();
    expect(res.nextBuffer.armedSlot).toBeNull();
    expect(res.nextBuffer.cancelRequested).toBe(false);
  });

  it('nextAction overrides moveQueue', () => {
    const world = makeClearWorld();
    const buffer: InputBufferState = {
      ...createEmptyInputBuffer(),
      nextAction: { type: 'MOVE', dx: 0, dy: 1 },
      moveQueue: [
        { wx: 1, wy: 0 },
        { wx: 2, wy: 0 },
      ],
    };

    const res = stepLiveBeat(world, buffer);
    expect(res.world.entities.slots[0]!.wx).toBe(0);
    expect(res.world.entities.slots[0]!.wy).toBe(1);
    expect(res.nextBuffer.nextAction).toBeNull();
    // moveQueue was not shifted because nextAction took priority
    expect(res.nextBuffer.moveQueue).toEqual([
      { wx: 1, wy: 0 },
      { wx: 2, wy: 0 },
    ]);
  });

  it('consumes at most 1 QUICK_EAT per beat even when 3 are queued', () => {
    const base = makeClearWorld();
    const world: WorldState = {
      ...base,
      cultivator: { ...base.cultivator, hunger: 20 },
      inventory: {
        ...base.inventory,
        items: { ...base.inventory.items, wild_fruit: 5 },
      },
    };
    const buffer: InputBufferState = {
      ...createEmptyInputBuffer(),
      zeroTickToggles: [
        { type: 'QUICK_EAT', itemId: 'wild_fruit' },
        { type: 'QUICK_EAT', itemId: 'wild_fruit' },
        { type: 'QUICK_EAT', itemId: 'wild_fruit' },
      ],
    };

    const res = stepLiveBeat(world, buffer);
    expect(res.world.inventory.items.wild_fruit).toBe(4);
    expect(res.nextBuffer.zeroTickToggles).toEqual([]);
    // 20 + 25 (wild_fruit) - 0.08 (beat drain) = 44.92
    expect(res.world.cultivator.hunger).toBeCloseTo(44.92, 5);
    expect(res.events.some((e) => e.kind === 'eat')).toBe(true);
  });

  it('runs passive WAIT when input buffer is empty', () => {
    const base = makeClearWorld();
    const slots = [...base.entities.slots];
    slots[0] = { ...slots[0]!, stamina: 50 };
    const world: WorldState = { ...base, entities: { ...base.entities, slots } };

    const res = stepLiveBeat(world, createEmptyInputBuffer());
    expect(res.world.worldTick).toBe(1);
    expect(res.world.worldMinutes).toBe(15);
    expect(res.world.cultivator.hunger).toBeCloseTo(99.92, 5);
    expect(res.world.entities.slots[0]!.stamina).toBe(58);
  });

  it('ignores lastBufferedAt completely (byte-identical outputs)', () => {
    const world = makeClearWorld();
    const bufA: InputBufferState = {
      ...createEmptyInputBuffer(),
      moveQueue: [{ wx: 1, wy: 0 }],
      lastBufferedAt: 1000,
    };
    const bufB: InputBufferState = {
      ...createEmptyInputBuffer(),
      moveQueue: [{ wx: 1, wy: 0 }],
      lastBufferedAt: 999999999,
    };

    const resA = stepLiveBeat(world, bufA);
    const resB = stepLiveBeat(world, bufB);
    expect(serializeForDeterminism(resA.world, resA.nextBuffer, resA.events)).toBe(
      serializeForDeterminism(resB.world, resB.nextBuffer, resB.events),
    );
  });

  it('auto-stops moveQueue on hostile within ALERT_RADIUS = 5', () => {
    const base = makeClearWorld();
    const spawned = spawnEntity(base.entities, {
      kind: 'mist_wolf',
      faction: 'beast',
      wx: 5,
      wy: 0,
      hp: 20,
      maxHp: 20,
      qi: 0,
      qiCap: 0,
      stamina: 30,
      maxStamina: 30,
      atk: 4,
      def: 1,
      speed: 8,
      ownerSlot: null,
    })!;
    const world: WorldState = { ...base, entities: spawned.table };
    const buffer: InputBufferState = {
      ...createEmptyInputBuffer(),
      moveQueue: [
        { wx: 1, wy: 0 },
        { wx: 2, wy: 0 },
      ],
    };

    const res = stepLiveBeat(world, buffer);
    expect(res.nextBuffer.moveQueue).toEqual([]);
    expect(res.events.some((e) => e.kind === 'threat_stop')).toBe(true);
    expect(res.world.entities.slots[0]!.wx).toBe(0);
  });

  it('auto-stops moveQueue when player HP < 30% of maxHp', () => {
    const base = makeClearWorld();
    const slots = [...base.entities.slots];
    slots[0] = { ...slots[0]!, hp: 10, maxHp: 60 };
    const world: WorldState = { ...base, entities: { ...base.entities, slots } };
    const buffer: InputBufferState = {
      ...createEmptyInputBuffer(),
      moveQueue: [{ wx: 1, wy: 0 }],
    };

    const res = stepLiveBeat(world, buffer);
    expect(res.nextBuffer.moveQueue).toEqual([]);
    expect(res.events.some((e) => e.kind === 'threat_stop')).toBe(true);
    expect(res.world.entities.slots[0]!.wx).toBe(0);
  });

  it('auto-stops moveQueue when next step is a hazard surface (Fire/LightningField)', () => {
    const world = makeClearWorld();
    const ch = world.chunks.get(chunkKey(0, 0, 0))!;
    const pos = worldToChunk(1, 0);
    ch.surface[pos.idx] = SurfaceId.Fire;
    ch.surfaceTtl[pos.idx] = 5;

    const buffer: InputBufferState = {
      ...createEmptyInputBuffer(),
      moveQueue: [
        { wx: 1, wy: 0 },
        { wx: 2, wy: 0 },
      ],
    };

    const res = stepLiveBeat(world, buffer);
    expect(res.nextBuffer.moveQueue).toEqual([]);
    expect(res.events.some((e) => e.kind === 'threat_stop')).toBe(true);
    expect(res.world.entities.slots[0]!.wx).toBe(0);

    // Also LightningField
    const world2 = makeClearWorld();
    const ch2 = world2.chunks.get(chunkKey(0, 0, 0))!;
    ch2.surface[pos.idx] = SurfaceId.LightningField;
    ch2.surfaceTtl[pos.idx] = 5;
    const res2 = stepLiveBeat(world2, buffer);
    expect(res2.nextBuffer.moveQueue).toEqual([]);
    expect(res2.events.some((e) => e.kind === 'threat_stop')).toBe(true);
  });

  it('auto-targets basic_strike when stepping onto an adjacent hostile via moveQueue', () => {
    const base = makeClearWorld();
    const spawned = spawnEntity(base.entities, {
      kind: 'rogue_bandit',
      faction: 'rogue',
      wx: 1,
      wy: 0,
      hp: 30,
      maxHp: 30,
      qi: 0,
      qiCap: 0,
      stamina: 30,
      maxStamina: 30,
      atk: 2,
      def: 1,
      speed: 8,
      ownerSlot: null,
    })!;
    const world: WorldState = { ...base, entities: spawned.table };
    // Use nextAction MOVE into adjacent hostile (since moveQueue would auto-stop at dist 1)
    const buffer: InputBufferState = {
      ...createEmptyInputBuffer(),
      nextAction: { type: 'MOVE', dx: 1, dy: 0 },
    };

    const res = stepLiveBeat(world, buffer);
    const enemy = res.world.entities.slots[spawned.slotIndex]!;
    expect(enemy.hp).toBeLessThan(30);
    expect(res.events.some((e) => e.kind === 'hit')).toBe(true);
    expect(res.world.discoveryFlags?.COMBAT_ENGAGED).toBeDefined();
  });

  it('advances clock, drains hunger by 0.08/beat, and applies starvation at hunger === 0', () => {
    const base = makeClearWorld();
    const slots = [...base.entities.slots];
    slots[0] = { ...slots[0]!, hp: 50, maxHp: 60, stamina: 40, maxStamina: 100 };
    const world: WorldState = {
      ...base,
      worldTick: 7,
      worldMinutes: 7 * 15,
      cultivator: { ...base.cultivator, hunger: 0 },
      entities: { ...base.entities, slots },
    };

    const res = stepLiveBeat(world, createEmptyInputBuffer());
    expect(res.world.worldTick).toBe(8);
    expect(res.world.worldMinutes).toBe(120);
    expect(res.world.cultivator.hunger).toBe(0);
    // Starvation: stamina regen drops from 8 to 3
    expect(res.world.entities.slots[0]!.stamina).toBe(43);
    // Exhaustion: -1 HP every 8 beats (worldTick % 8 === 0)
    expect(res.world.entities.slots[0]!.hp).toBe(49);
    expect(res.world.cultivator.ageYears).toBeCloseTo(computeAgeYears(res.world), 10);
  });

  it('Two-Tier Defeat: grave injury on first lethal hit, reincarnation on second while gravely injured', () => {
    const base = makeClearWorld();
    const slots = [...base.entities.slots];
    slots[0] = { ...slots[0]!, wx: 2, wy: 2, hp: 1, maxHp: 60 };
    const spawned = spawnEntity(
      { ...base.entities, slots },
      {
        kind: 'feral_wolf',
        faction: 'beast',
        wx: 3,
        wy: 2,
        hp: 40,
        maxHp: 40,
        qi: 0,
        qiCap: 0,
        stamina: 30,
        maxStamina: 30,
        atk: 20,
        def: 1,
        speed: 9,
        ownerSlot: null,
      },
    )!;
    const world1: WorldState = {
      ...base,
      worldMinutes: 1000,
      cultivator: { ...base.cultivator, instability: 5 },
      entities: spawned.table,
    };

    // First lethal hit -> grave injury
    const res1 = stepLiveBeat(world1, createEmptyInputBuffer());
    expect(res1.events.some((e) => e.kind === 'grave_injury')).toBe(true);
    expect(res1.world.entities.slots[0]!.hp).toBe(1);
    expect(res1.world.entities.slots[0]!.wx).toBe(world1.camp.wx);
    expect(res1.world.entities.slots[0]!.wy).toBe(world1.camp.wy);
    expect(res1.world.gravelyInjuredUntilMin).toBe((res1.world.worldMinutes ?? 0) + 30 * 1440);
    expect(res1.world.cultivator.instability).toBe(15);
    expect(res1.world.generation).toBe(1);

    // Move enemy next to player at camp while still gravely injured -> second lethal hit -> reincarnate
    const slots2 = [...res1.world.entities.slots];
    slots2[spawned.slotIndex] = { ...slots2[spawned.slotIndex]!, wx: 1, wy: 0, atk: 20 };
    const world2: WorldState = {
      ...res1.world,
      entities: { ...res1.world.entities, slots: slots2 },
    };
    const prevMin = world2.worldMinutes ?? 0;

    const res2 = stepLiveBeat(world2, createEmptyInputBuffer());
    expect(res2.events.some((e) => e.kind === 'reincarnate')).toBe(true);
    expect(res2.world.generation).toBe(2);
    expect(res2.world.worldMinutes).toBe(prevMin + 15);
    expect(res2.world.cultivator.startingAgeYears).toBe(16);
    expect(res2.world.cultivator.birthWorldMinutes).toBe(res2.world.worldMinutes);
    expect(res2.world.cultivator.ageYears).toBeCloseTo(16, 6);
    expect(res2.world.worldMinutes!).toBeGreaterThan(prevMin);
    expect(computeAgeYears(res2.world)).toBeCloseTo(16, 6);
  });

  it('triggers reincarnation when ageYears >= lifespanYears', () => {
    const base = makeClearWorld();
    const world: WorldState = {
      ...base,
      worldMinutes: 84 * MINUTES_PER_YEAR,
      cultivator: {
        ...base.cultivator,
        startingAgeYears: 16,
        birthWorldMinutes: 0,
        ageYears: 100,
        lifespanYears: 100,
      },
    };
    const prevMin = world.worldMinutes ?? 0;
    const res = stepLiveBeat(world, createEmptyInputBuffer());
    expect(res.events.some((e) => e.kind === 'reincarnate')).toBe(true);
    expect(res.world.generation).toBe(2);
    expect(res.world.worldMinutes).toBe(prevMin + 15);
    expect(res.world.cultivator.birthWorldMinutes).toBe(res.world.worldMinutes);
    expect(res.world.cultivator.startingAgeYears).toBe(16);
  });

  it('ArmedSlot tracks moving targetEntityId before falling back to (targetWx, targetWy)', () => {
    const base = makeClearWorld();
    const spawned = spawnEntity(base.entities, {
      kind: 'rogue_cultivator',
      faction: 'rogue',
      wx: 1,
      wy: 1,
      hp: 30,
      maxHp: 30,
      qi: 0,
      qiCap: 0,
      stamina: 30,
      maxStamina: 30,
      atk: 1,
      def: 0,
      speed: 8,
      ownerSlot: null,
    })!;
    const entityId = spawned.table.slots[spawned.slotIndex]!.id;
    const world: WorldState = { ...base, entities: spawned.table };
    // Stale fallback coordinates (5, 5), actual entity moved to (1, 1) (in basic_strike range!)
    const buffer: InputBufferState = {
      ...createEmptyInputBuffer(),
      armedSlot: {
        kind: 'ability',
        abilityId: 'basic_strike',
        targetWx: 5,
        targetWy: 5,
        targetEntityId: entityId,
        isV3: false,
      },
    };

    const res = stepLiveBeat(world, buffer);
    expect(res.world.entities.slots[spawned.slotIndex]!.hp).toBeLessThan(30);
    expect(res.events.some((e) => e.kind === 'hit')).toBe(true);
    expect(res.nextBuffer.armedSlot).toBeNull();
  });

  it('ArmedSlot interact emits interact_ready when dist <= 1', () => {
    const world = makeClearWorld();
    const buffer: InputBufferState = {
      ...createEmptyInputBuffer(),
      armedSlot: { kind: 'interact', targetWx: 1, targetWy: 0, npcId: 'elder_li' },
    };
    const res = stepLiveBeat(world, buffer);
    expect(res.events.some((e) => e.kind === 'interact_ready')).toBe(true);
    expect(res.nextBuffer.armedSlot).toBeNull();
  });

  it('computeBfsPath returns deterministic shortest walkable path and respects maxSteps', () => {
    const world = makeClearWorld();
    const ch = world.chunks.get(chunkKey(0, 0, 0))!;
    // Block direct line at (1, 0) and (2, 0)
    ch.terrain[worldToChunk(1, 0).idx] = TerrainId.StoneWall;
    ch.terrain[worldToChunk(2, 0).idx] = TerrainId.StoneWall;

    const path = computeBfsPath(world, 0, 0, 3, 0, 32);
    expect(path.length).toBeGreaterThan(3);
    expect(path[path.length - 1]).toEqual({ wx: 3, wy: 0 });
    for (const step of path) {
      const pos = worldToChunk(step.wx, step.wy);
      expect(ch.terrain[pos.idx]).not.toBe(TerrainId.StoneWall);
    }

    const capped = computeBfsPath(world, 0, 0, 3, 0, 2);
    expect(capped.length).toBeLessThanOrEqual(2);
  });

  it('does not mutate inputWorld or inputBuffer (pure COW)', () => {
    const world = makeClearWorld();
    const startTick = world.worldTick;
    const startMin = world.worldMinutes;
    const startHunger = world.cultivator.hunger;
    const startPlayerWx = world.entities.slots[0]!.wx;
    const buffer: InputBufferState = {
      ...createEmptyInputBuffer(),
      moveQueue: [
        { wx: 1, wy: 0 },
        { wx: 2, wy: 0 },
      ],
      zeroTickToggles: [{ type: 'QUICK_EAT', itemId: 'wild_fruit' }],
    };

    stepLiveBeat(world, buffer);
    expect(world.worldTick).toBe(startTick);
    expect(world.worldMinutes).toBe(startMin);
    expect(world.cultivator.hunger).toBe(startHunger);
    expect(world.entities.slots[0]!.wx).toBe(startPlayerWx);
    expect(buffer.moveQueue).toHaveLength(2);
    expect(buffer.zeroTickToggles).toHaveLength(1);
  });
});
