import { describe, expect, it } from 'vitest';
import { SurfaceId } from '../../../src/sim/data/v2/surfaces';
import { spawnEntity } from '../../../src/sim/entities/entityTable';
import { migrateWorldState, serializeWorldState } from '../../../src/sim/v2/migrate';
import { stepWorldOffline } from '../../../src/sim/v2/offline';
import { createInitialWorldState } from '../../../src/sim/v2/state';
import { stepTurn } from '../../../src/sim/v2/turn';
import { chunkKey, getOrCreateChunk, worldToChunk } from '../../../src/sim/world/chunk';

describe('Phase 1 Review Fixes', () => {
  it('keeps chunks immutable (copy-on-write) across repeated stepTurn calls (StrictMode safety)', () => {
    const base = createInitialWorldState(12345, 1000);
    const p = base.entities.slots[0]!;
    const pos = worldToChunk(p.wx, p.wy);
    const ch = getOrCreateChunk(base.chunks, base.worldSeed, pos.cx, pos.cy);
    ch.surface[pos.idx] = SurfaceId.Fire;
    ch.surfaceTtl[pos.idx] = 4;

    const first = stepTurn(base, { type: 'END_TURN' });
    const second = stepTurn(base, { type: 'END_TURN' });

    const origChunk = base.chunks.get(chunkKey(pos.cx, pos.cy))!;
    const firstChunk = first.chunks.get(chunkKey(pos.cx, pos.cy))!;
    const secondChunk = second.chunks.get(chunkKey(pos.cx, pos.cy))!;

    expect(origChunk.surfaceTtl[pos.idx]).toBe(4);
    expect(firstChunk.surfaceTtl[pos.idx]).toBe(3);
    expect(secondChunk.surfaceTtl[pos.idx]).toBe(3);
  });

  it('rejects partially corrupted saves in migrateWorldState so backup fallback triggers', () => {
    const valid = serializeWorldState(createInitialWorldState(777, 1000)) as unknown as Record<string, unknown>;
    const badSkills = { ...valid, protoSkills: { walking: { rank: -1, xp: 0 } } };
    expect(() => migrateWorldState(badSkills)).toThrow();

    const badCamp = { ...valid, camp: 'corrupted' };
    expect(() => migrateWorldState(badCamp)).toThrow();
  });

  it('tracks cross-chunk dirty keys and damages enemies on chained surface reaction tiles', () => {
    let state = createInitialWorldState(999, 1000);
    // Move player near chunk boundary (31, 0)
    const slots = [...state.entities.slots];
    slots[0] = { ...slots[0]!, wx: 30, wy: 0 };
    state = {
      ...state,
      entities: { ...state.entities, slots },
    };

    // Lay OilMiasma across (31,0) [chunk 0,0] and (32,0) [chunk 1,0]
    const p1 = worldToChunk(31, 0);
    const c1 = getOrCreateChunk(state.chunks, state.worldSeed, p1.cx, p1.cy);
    c1.surface[p1.idx] = SurfaceId.OilMiasma;
    c1.surfaceTtl[p1.idx] = 6;

    const p2 = worldToChunk(32, 0);
    const c2 = getOrCreateChunk(state.chunks, state.worldSeed, p2.cx, p2.cy);
    c2.surface[p2.idx] = SurfaceId.OilMiasma;
    c2.surfaceTtl[p2.idx] = 6;

    const spawned = spawnEntity(state.entities, {
      kind: 'spirit_boar',
      faction: 'beast',
      wx: 32,
      wy: 0,
      hp: 40,
      maxHp: 40,
      qi: 0,
      qiCap: 0,
      stamina: 50,
      maxStamina: 50,
      atk: 4,
      def: 1,
      speed: 8,
      ownerSlot: null,
    });
    expect(spawned).toBeTruthy();
    state = { ...state, entities: spawned!.table };

    const after = stepTurn(state, {
      type: 'USE_ABILITY',
      abilityId: 'ember_spark',
      targetWx: 31,
      targetWy: 0,
    });

    expect(after.dirtyChunkKeys).toContain(chunkKey(0, 0));
    expect(after.dirtyChunkKeys).toContain(chunkKey(1, 0));
    const boar = after.entities.slots[spawned!.slotIndex]!;
    expect(boar.hp).toBeLessThan(40);
  });

  it('supports diagonal melee (Chebyshev), ignores material USE_ITEM, and equips weapons', () => {
    let state = createInitialWorldState(555, 1000);
    const p = state.entities.slots[0]!;
    const spawned = spawnEntity(state.entities, {
      kind: 'spirit_boar',
      faction: 'beast',
      wx: p.wx + 1,
      wy: p.wy + 1,
      hp: 30,
      maxHp: 30,
      qi: 0,
      qiCap: 0,
      stamina: 50,
      maxStamina: 50,
      atk: 4,
      def: 1,
      speed: 8,
      ownerSlot: null,
    });
    state = {
      ...state,
      inventory: {
        ...state.inventory,
        items: { ...state.inventory.items, spirit_herb: 2, iron_blade: 1 },
      },
      entities: spawned!.table,
    };

    // Material should not be consumed
    const afterHerb = stepTurn(state, { type: 'USE_ITEM', itemId: 'spirit_herb' });
    expect(afterHerb.inventory.items.spirit_herb).toBe(2);

    // Weapon should equip
    const afterEquip = stepTurn(afterHerb, { type: 'USE_ITEM', itemId: 'iron_blade' });
    expect(afterEquip.cultivator.equippedWeaponId).toBe('iron_blade');

    // Diagonal strike should hit
    const afterStrike = stepTurn(afterEquip, {
      type: 'USE_ABILITY',
      abilityId: 'basic_strike',
      targetWx: p.wx + 1,
      targetWy: p.wy + 1,
    });
    const boar = afterStrike.entities.slots[spawned!.slotIndex];
    expect(boar ? boar.hp : 0).toBeLessThan(30);
  });

  it('spawns offline entities only on walkable unoccupied tiles', () => {
    const state = createInitialWorldState(4242, 1000);
    const { state: after } = stepWorldOffline(state, 72 * 3600);
    const coords = new Set<string>();
    for (const slot of after.entities.slots) {
      if (!slot) continue;
      const key = `${slot.wx},${slot.wy}`;
      expect(coords.has(key)).toBe(false);
      coords.add(key);
    }
  });
});
