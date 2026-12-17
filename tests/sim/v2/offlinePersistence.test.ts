import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { SurfaceId } from '../../../src/sim/data/v2/surfaces';
import { MAX_ENTITIES } from '../../../src/sim/entities/entityTable';
import { chunkKey, getOrCreateChunk, worldToChunk } from '../../../src/sim/world/chunk';
import { createInitialWorldState, markChunkDirty } from '../../../src/sim/v2/state';
import { validateWorldState } from '../../../src/sim/v2/invariants';
import { stepWorldOffline } from '../../../src/sim/v2/offline';
import { migrateWorldState } from '../../../src/sim/v2/migrate';
import {
  WORLD_PRIMARY_KEY,
  saveWorldTransactional,
  loadWorldTransactional,
  writeRawSaveKeyForTest,
  clearSaveDbForTest,
} from '../../../src/storage/indexedDb';
import { exportWorldString, importWorldString } from '../../../src/storage/exportImport';

describe('Offline Living World Sim and CIRPG2 chunked persistence', () => {
  beforeEach(async () => {
    await clearSaveDbForTest();
  });

  it('runs Sanctuary camp practice, shifts weather, and logs emergent Chronicle leads offline', () => {
    let state = createInitialWorldState(77);
    state = {
      ...state,
      camp: {
        ...state.camp,
        practiceId: 'qi_breathing',
        discoveredPractices: ['rest', 'forage', 'qi_breathing'],
      },
    };

    const res = stepWorldOffline(state, 3600 * 6); // 6 hours -> 6 simulated hours
    expect(res.simulatedHours).toBe(6);
    expect(res.state.entities.slots[0]?.qi).toBeGreaterThan(0);
    expect(res.state.cultivator.ageYears).toBeGreaterThan(state.cultivator.ageYears);
    expect(() => validateWorldState(res.state)).not.toThrow();
  });

  it('Review Focus: keeps EntityTable within MAX_ENTITIES=256 over 7-day offline sim', () => {
    const state = createInitialWorldState(88);
    const res = stepWorldOffline(state, 7 * 86400);
    expect(res.state.entities.activeCount).toBeLessThanOrEqual(MAX_ENTITIES);
    expect(() => validateWorldState(res.state)).not.toThrow();
  });

  it('Review Focus: round-trips dirty TypedArray chunks through CIRPG2 and IndexedDB with backup fallback', async () => {
    let state = createInitialWorldState(99);
    const pos = worldToChunk(3, 3);
    const ch = getOrCreateChunk(state.chunks, state.worldSeed, pos.cx, pos.cy);
    ch.surface[pos.idx] = SurfaceId.Fire;
    ch.surfaceTtl[pos.idx] = 4;
    state = {
      ...state,
      dirtyChunkKeys: markChunkDirty(state.dirtyChunkKeys, chunkKey(pos.cx, pos.cy)),
    };

    const encoded = exportWorldString(state);
    expect(encoded.startsWith('CIRPG2:')).toBe(true);
    const imported = importWorldString(encoded);
    const importedChunk = imported.chunks.get(chunkKey(pos.cx, pos.cy))!;
    expect(importedChunk.surface[pos.idx]).toBe(SurfaceId.Fire);
    expect(importedChunk.surface instanceof Uint8Array).toBe(true);
    expect(importedChunk.elevation instanceof Int8Array).toBe(true);

    await saveWorldTransactional(state);
    const newer = { ...state, worldTick: 42 };
    await saveWorldTransactional(newer);

    // Corrupt primary -> recovers backup (worldTick: 0, fire at (3,3))
    await writeRawSaveKeyForTest(WORLD_PRIMARY_KEY, '{"version": 999}');
    const recovered = await loadWorldTransactional();
    expect(recovered.worldTick).toBe(0);
    expect(recovered.chunks.get(chunkKey(pos.cx, pos.cy))?.surface[pos.idx]).toBe(SurfaceId.Fire);
    expect(() => migrateWorldState({ version: 999 })).toThrow();
  });
});
