import { describe, expect, it } from 'vitest';
import { ABILITIES_V3 } from '../../../src/sim/data/v3/abilities';
import { SurfaceId, TerrainId } from '../../../src/sim/data/v2/surfaces';
import { MAX_ENTITIES, StatusBit, spawnEntity } from '../../../src/sim/entities/entityTable';
import { createInitialWorldState } from '../../../src/sim/v2/state';
import { validateWorldState } from '../../../src/sim/v2/invariants';
import { runEffectOps } from '../../../src/sim/v3/effectVm';
import { worldToChunk } from '../../../src/sim/world/chunk';

describe('v3 EffectOp[] Ability VM', () => {
  it('defines 6+ originalized starter abilities', () => {
    const ids = Object.keys(ABILITIES_V3);
    expect(ids.length).toBeGreaterThanOrEqual(6);
    for (const ab of Object.values(ABILITIES_V3)) {
      expect(ab.ops.length).toBeGreaterThan(0);
      expect(ab.targeting.range).toBeGreaterThanOrEqual(0);
    }
  });

  it('executes DAMAGE, HEAL_OR_RESOURCE, APPLY_STATUS, CLEANSE_STATUS without mutating input state', () => {
    const base = createInitialWorldState(12345);
    const enemy = base.entities.slots[1]!;
    const prevHp = enemy.hp;
    const prevPlayerHp = base.entities.slots[0]!.hp;

    const next = runEffectOps(
      base,
      0,
      enemy.wx,
      enemy.wy,
      [
        { op: 'DAMAGE', amount: 12, element: 'qi' },
        { op: 'APPLY_STATUS', status: 'Burning', bit: StatusBit.Burning },
        { op: 'HEAL_OR_RESOURCE', resource: 'hp', amount: -5 },
      ],
      ['qi'],
    );

    // Input state untouched (COW)
    expect(base.entities.slots[1]!.hp).toBe(prevHp);
    expect(base.entities.slots[1]!.statusMask & StatusBit.Burning).toBe(0);
    expect(base.entities.slots[0]!.hp).toBe(prevPlayerHp);

    // Next state updated & clamped
    expect(next.entities.slots[1]!.hp).toBe(prevHp - 12);
    expect(next.entities.slots[1]!.statusMask & StatusBit.Burning).toBe(StatusBit.Burning);

    const cleansed = runEffectOps(
      next,
      0,
      enemy.wx,
      enemy.wy,
      [{ op: 'CLEANSE_STATUS', bit: StatusBit.Burning }],
      ['qi'],
    );
    expect(cleansed.entities.slots[1]!.statusMask & StatusBit.Burning).toBe(0);
    validateWorldState(cleansed);
  });

  it('clones WorldChunk buffers on SPAWN_SURFACE and ALTER_TERRAIN and marks dirtyChunkKeys', () => {
    const base = createInitialWorldState(777);
    const pos = worldToChunk(2, 2);
    const origChunk = base.chunks.get(`${pos.cx},${pos.cy}`)!;
    const origSurface = origChunk.surface[pos.idx];
    const origTerrain = origChunk.terrain[pos.idx];

    const next = runEffectOps(
      base,
      0,
      2,
      2,
      [
        { op: 'SPAWN_SURFACE', surface: SurfaceId.Fire, ttl: 4, radius: 0 },
        { op: 'ALTER_TERRAIN', terrain: TerrainId.RuinFloor, radius: 0 },
      ],
      ['formation'],
    );

    // Original typed arrays untouched
    expect(origChunk.surface[pos.idx]).toBe(origSurface);
    expect(origChunk.terrain[pos.idx]).toBe(origTerrain);

    const nextChunk = next.chunks.get(`${pos.cx},${pos.cy}`)!;
    expect(nextChunk).not.toBe(origChunk);
    expect(nextChunk.surface[pos.idx]).toBe(SurfaceId.Fire);
    expect(nextChunk.terrain[pos.idx]).toBe(TerrainId.RuinFloor);
    expect(next.dirtyChunkKeys).toContain(`${pos.cx},${pos.cy}`);
    validateWorldState(next);
  });

  it('handles DISPLACE (blink, pull, knockback) safely', () => {
    const base = createInitialWorldState(42);
    const blinked = runEffectOps(
      base,
      0,
      3,
      0,
      [{ op: 'DISPLACE', mode: 'blink', distance: 3 }],
      ['astral'],
    );
    expect(blinked.entities.slots[0]!.wx).toBe(3);
    expect(blinked.entities.slots[0]!.wy).toBe(0);
    // Original player unchanged
    expect(base.entities.slots[0]!.wx).toBe(0);
    validateWorldState(blinked);

    const enemy = base.entities.slots[1]!;
    const knocked = runEffectOps(
      base,
      0,
      enemy.wx,
      enemy.wy,
      [{ op: 'DISPLACE', mode: 'knockback', distance: 1 }],
      ['flesh'],
    );
    expect(knocked.entities.slots[1]!).toBeDefined();
    validateWorldState(knocked);
  });

  it('enforces MAX_ENTITIES cap gracefully on SUMMON_ENTITY', () => {
    let full = createInitialWorldState(99);
    while (full.entities.activeCount < MAX_ENTITIES) {
      const res = spawnEntity(full.entities, {
        kind: 'filler',
        faction: 'summon',
        wx: 10,
        wy: 10,
        hp: 5,
        maxHp: 5,
        qi: 0,
        qiCap: 0,
        stamina: 5,
        maxStamina: 5,
        atk: 1,
        def: 0,
        speed: 5,
        ownerSlot: 0,
      });
      if (!res) break;
      full = { ...full, entities: res.table };
    }
    expect(full.entities.activeCount).toBe(MAX_ENTITIES);

    const next = runEffectOps(
      full,
      0,
      1,
      0,
      [{ op: 'SUMMON_ENTITY', kind: 'spirit_blade', hp: 12, atk: 5, def: 1, speed: 11 }],
      ['qi'],
    );
    expect(next.entities.activeCount).toBe(MAX_ENTITIES);
    expect(next.chronicle.some((e) => e.kind === 'warning')).toBe(true);
    validateWorldState(next);
  });

  it('handles SEAL_OR_STEAL, AURA_SUPPRESS, and SELF_BACKLASH within invariant bounds', () => {
    const base = createInitialWorldState(101);
    const enemy = base.entities.slots[1]!;
    const next = runEffectOps(
      base,
      0,
      enemy.wx,
      enemy.wy,
      [
        { op: 'SEAL_OR_STEAL', mode: 'seal', turns: 2 },
        { op: 'AURA_SUPPRESS', radius: 6, tierAdvantageRequired: 0 },
        { op: 'SELF_BACKLASH', hpCost: 10, staminaCost: 15, instabilityDelta: 20 },
      ],
      ['flesh', 'totem'],
    );
    expect(next.cultivator.instability).toBeGreaterThan(0);
    expect(next.cultivator.instability).toBeLessThanOrEqual(100);
    expect(next.entities.slots[0]!.hp).toBeGreaterThanOrEqual(0);
    expect(next.entities.slots[0]!.hp).toBeLessThan(base.entities.slots[0]!.hp);
    validateWorldState(next);
  });

  it('does not mutate caller chunks map when DISPLACE blinks into an ungenerated chunk', () => {
    const base = createInitialWorldState(202);
    const origSize = base.chunks.size;
    const origKeys = Array.from(base.chunks.keys());

    const next = runEffectOps(
      base,
      0,
      40,
      40,
      [{ op: 'DISPLACE', mode: 'blink', distance: 8 }],
      ['astral'],
    );
    expect(base.chunks.size).toBe(origSize);
    expect(Array.from(base.chunks.keys())).toEqual(origKeys);
    expect(next.chunks).not.toBe(base.chunks);
    validateWorldState(next);
  });

  it('despawns defeated non-player entities on lethal DAMAGE and decrements activeCount', () => {
    const base = createInitialWorldState(303);
    const enemy = base.entities.slots[1]!;
    const prevCount = base.entities.activeCount;
    const next = runEffectOps(
      base,
      0,
      enemy.wx,
      enemy.wy,
      [{ op: 'DAMAGE', amount: 999, element: 'physical' }],
      ['flesh'],
    );
    expect(next.entities.slots[1]).toBeNull();
    expect(next.entities.activeCount).toBe(prevCount - 1);
    validateWorldState(next);
  });
});
