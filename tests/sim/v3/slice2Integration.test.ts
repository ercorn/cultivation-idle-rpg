import { describe, expect, it } from 'vitest';
import { validateWorldState } from '../../../src/sim/v2/invariants';
import { migrateWorldState, serializeWorldState } from '../../../src/sim/v2/migrate';
import { createInitialWorldState } from '../../../src/sim/v2/state';
import { stepTurn } from '../../../src/sim/v2/turn';
import { MAX_LEGACY_ARCHIVE } from '../../../src/sim/v3/legacy';
import { chunkKey } from '../../../src/sim/world/chunk';

describe('v3 Slice 2 integration (planes, legacy reincarnation, migration)', () => {
  it('migrates legacy CIRPG2 saves missing Slice 2 fields cleanly', () => {
    const fresh = createInitialWorldState(111);
    const serialized = serializeWorldState(fresh) as unknown as Record<string, unknown>;
    delete serialized.currentPlane;
    delete serialized.generation;
    delete serialized.legacyArchive;

    const hydrated = migrateWorldState(serialized);
    expect(hydrated.currentPlane).toBe(0);
    expect(hydrated.generation).toBe(1);
    expect(hydrated.legacyArchive).toEqual([]);
    validateWorldState(hydrated);
  });

  it('SHIFT_PLANE switches planes without mutating Mortal chunks', () => {
    const base = createInitialWorldState(222);
    const origMortalChunk = base.chunks.get(chunkKey(0, 0, 0))!;
    const shifted = stepTurn(base, { type: 'SHIFT_PLANE', planeId: 1 });

    expect(shifted.currentPlane).toBe(1);
    expect(shifted.chunks.has(chunkKey(0, 0, 1))).toBe(true);
    expect(shifted.chunks.has(chunkKey(0, 0, 0))).toBe(true);
    expect(shifted.dirtyChunkKeys).toContain(chunkKey(0, 0, 1));
    expect(shifted.chunks.get(chunkKey(0, 0, 1))!.visibility[0]).toBe(2);
    expect(base.chunks.has(chunkKey(0, 0, 1))).toBe(false);
    expect(base.chunks.get(chunkKey(0, 0, 0))).toBe(origMortalChunk);
    validateWorldState(shifted);
  });

  it('TRIGGER_REINCARNATION preserves world, resets cultivator, and caps legacyArchive at 32', () => {
    let state = createInitialWorldState(333);
    state = {
      ...state,
      cultivator: {
        ...state.cultivator,
        ageYears: 85,
        comprehension: 40,
        instability: 55,
      },
      currentPlane: 2,
    };

    const next = stepTurn(state, { type: 'TRIGGER_REINCARNATION', causeOfDeath: 'Lifespan exhausted' });
    expect(next.generation).toBe(2);
    expect(next.currentPlane).toBe(0);
    expect(next.cultivator.ageYears).toBe(16);
    expect(next.cultivator.instability).toBe(0);
    expect(next.legacyArchive.length).toBe(1);
    expect(next.legacyArchive[0]!.causeOfDeath).toBe('Lifespan exhausted');
    expect(next.worldSeed).toBe(state.worldSeed);
    expect(next.dirtyChunkKeys).toEqual(state.dirtyChunkKeys);
    validateWorldState(next);

    // Cap check across 35 reincarnations
    let multi = next;
    for (let i = 0; i < MAX_LEGACY_ARCHIVE + 4; i++) {
      multi = stepTurn(multi, { type: 'TRIGGER_REINCARNATION', causeOfDeath: `Trial ${i}` });
    }
    expect(multi.legacyArchive.length).toBe(MAX_LEGACY_ARCHIVE);
    expect(multi.generation).toBe(2 + MAX_LEGACY_ARCHIVE + 4);
    validateWorldState(multi);

    // Full serialize -> migrate round-trip
    const rt = migrateWorldState(serializeWorldState(multi));
    expect(rt.generation).toBe(multi.generation);
    expect(rt.legacyArchive.length).toBe(MAX_LEGACY_ARCHIVE);
    validateWorldState(rt);
  });

  it('drops malformed legacyArchive entries during migrateWorldState and resets entity stats on reincarnation', () => {
    const fresh = createInitialWorldState(444);
    const buffedSlots = [...fresh.entities.slots];
    buffedSlots[0] = { ...buffedSlots[0]!, maxHp: 240, hp: 180, atk: 42, def: 18, speed: 20 };
    const buffed = { ...fresh, entities: { ...fresh.entities, slots: buffedSlots } };
    const reborn = stepTurn(buffed, { type: 'TRIGGER_REINCARNATION', causeOfDeath: 'Tribulation' });
    expect(reborn.entities.slots[0]!.maxHp).toBe(60);
    expect(reborn.entities.slots[0]!.atk).toBe(6);
    expect(reborn.entities.slots[0]!.def).toBe(2);
    expect(reborn.entities.slots[0]!.speed).toBe(10);
    validateWorldState(reborn);

    const payload = serializeWorldState(reborn) as unknown as Record<string, unknown>;
    payload.legacyArchive = [
      null,
      { generation: 0 },
      { generation: 1, peakTier: Number.NaN, ageYears: 20, causeOfDeath: 'x', finalWx: 0, finalWy: 0, primaryPath: 'orthodox_qi' },
      ...reborn.legacyArchive,
    ];
    const migrated = migrateWorldState(payload);
    expect(migrated.legacyArchive.length).toBe(1);
    validateWorldState(migrated);
  });
});
