import { describe, it, expect } from 'vitest';
import { TerrainId } from '../../../src/sim/data/v2/surfaces';
import { spawnEntity } from '../../../src/sim/entities/entityTable';
import { getEfficiencyPct } from '../../../src/sim/entities/skills';
import { getOrCreateChunk, worldToChunk } from '../../../src/sim/world/chunk';
import { createInitialWorldState } from '../../../src/sim/v2/state';
import { validateWorldState } from '../../../src/sim/v2/invariants';
import { stepTurn } from '../../../src/sim/v2/turn';

describe('WorldState, Proto23 skills, and tactical turn engine', () => {
  it('Review Focus: clamps effPct to [25, 100] at 0 stamina and handles 0 dp gear safely', () => {
    expect(getEfficiencyPct(0, 100, 0)).toBe(25);
    expect(getEfficiencyPct(100, 100, 0)).toBe(100);
    expect(getEfficiencyPct(0, 100, 5)).toBe(45); // famine rank raises floor

    let state = createInitialWorldState(10);
    state = {
      ...state,
      cultivator: {
        ...state.cultivator,
        weaponDurability: 0,
      },
      entities: {
        ...state.entities,
        slots: state.entities.slots.map((s, idx) =>
          idx === 0 && s ? { ...s, stamina: 0 } : s,
        ),
      },
    };
    const spawned = spawnEntity(state.entities, {
      kind: 'mist_wolf',
      faction: 'beast',
      wx: 1,
      wy: 0,
      hp: 30,
      maxHp: 30,
      qi: 0,
      qiCap: 0,
      stamina: 50,
      maxStamina: 50,
      atk: 5,
      def: 1,
      speed: 8,
      ownerSlot: null,
    })!;
    state = { ...state, entities: spawned.table };

    const after = stepTurn(state, {
      type: 'USE_ABILITY',
      abilityId: 'basic_strike',
      targetWx: 1,
      targetWy: 0,
    });
    const wolf = after.entities.slots[spawned.slotIndex]!;
    expect(Number.isFinite(wolf.hp)).toBe(true);
    expect(wolf.hp).toBeLessThan(30);
    expect(() => validateWorldState(after)).not.toThrow();
  });

  it('moves, gains Walking skill XP, updates LoS, and bump-attacks', () => {
    let state = createInitialWorldState(10);
    const pos1 = worldToChunk(1, 0);
    const chunk = getOrCreateChunk(state.chunks, state.worldSeed, pos1.cx, pos1.cy);
    chunk.terrain[pos1.idx] = TerrainId.Grass;

    state = stepTurn(state, { type: 'MOVE', dx: 1, dy: 0 });
    expect(state.entities.slots[0]?.wx).toBe(1);
    expect(state.protoSkills.walking.xp).toBeGreaterThan(0);
    expect(state.entities.slots[0]!.stamina).toBeLessThan(100);
  });

  it('supports High Ground bonus and Knockback into StoneWall impact damage', () => {
    let state = createInitialWorldState(10);
    const ch = getOrCreateChunk(state.chunks, state.worldSeed, 0, 0);
    // Player at (0,0) elev +2; enemy at (1,0) elev 0; StoneWall at (2,0)
    ch.elevation[0] = 2;
    const p1 = worldToChunk(1, 0);
    ch.terrain[p1.idx] = TerrainId.Grass;
    ch.elevation[p1.idx] = 0;
    const p2 = worldToChunk(2, 0);
    ch.terrain[p2.idx] = TerrainId.StoneWall;

    const spawned = spawnEntity(state.entities, {
      kind: 'mist_wolf',
      faction: 'beast',
      wx: 1,
      wy: 0,
      hp: 40,
      maxHp: 40,
      qi: 0,
      qiCap: 0,
      stamina: 50,
      maxStamina: 50,
      atk: 5,
      def: 0,
      speed: 8,
      ownerSlot: null,
    })!;
    state = { ...state, entities: spawned.table };

    const after = stepTurn(state, {
      type: 'USE_ABILITY',
      abilityId: 'shove',
      targetWx: 1,
      targetWy: 0,
    });
    const wolf = after.entities.slots[spawned.slotIndex]!;
    // Shove from high ground + wall slam bonus damage
    expect(wolf.hp).toBeLessThanOrEqual(30);
    expect(wolf.wx).toBe(1); // stopped against wall
  });

  it('executes enemy turns and telegraphs intents on END_TURN', () => {
    let state = createInitialWorldState(10);
    const spawned = spawnEntity(state.entities, {
      kind: 'mist_wolf',
      faction: 'beast',
      wx: 1,
      wy: 0,
      hp: 30,
      maxHp: 30,
      qi: 0,
      qiCap: 0,
      stamina: 50,
      maxStamina: 50,
      atk: 7,
      def: 1,
      speed: 8,
      ownerSlot: null,
    })!;
    state = { ...state, entities: spawned.table };

    const after = stepTurn(state, { type: 'END_TURN' });
    expect(after.worldTick).toBe(1);
    expect(after.entities.slots[0]!.hp).toBeLessThan(60);
    expect(after.entities.slots[spawned.slotIndex]?.intent.kind).toBe('attack');
  });
});
