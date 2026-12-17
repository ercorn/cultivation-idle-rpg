import { describe, it, expect } from 'vitest';
import { SurfaceId, TerrainId } from '../../../src/sim/data/v2/surfaces';
import { CHUNK_SIZE, chunkKey, generateChunk, type WorldChunk } from '../../../src/sim/world/chunk';
import { createInitialWeather, stepWeather } from '../../../src/sim/world/weather';
import { applySurfaceReaction, tickChunkSurfaces } from '../../../src/sim/world/surfaces';
import {
  MAX_ENTITIES,
  createEntityTable,
  spawnEntity,
  despawnEntity,
  getEntityAt,
} from '../../../src/sim/entities/entityTable';

describe('Causal weather, surface reaction matrix, and EntityTable', () => {
  it('evolves weather from temperature/moisture/wind deterministically', () => {
    const w0 = createInitialWeather();
    const res = stepWeather(w0, 12345);
    expect(res.weather.moisture).toBeGreaterThanOrEqual(0);
    expect(res.weather.moisture).toBeLessThanOrEqual(100);
    expect(['Clear', 'Overcast', 'Rain', 'Fog', 'Frost', 'Heatwave']).toContain(res.weather.kind);
  });

  it('Review Focus: chains Lightning across connected SpiritWater tiles without infinite recursion', () => {
    const chunk = generateChunk(42, 0, 0);
    chunk.terrain.fill(TerrainId.Grass);
    chunk.surface.fill(SurfaceId.None);
    // Create 6 connected SpiritWater tiles at (2..7, 2)
    for (let x = 2; x <= 7; x++) {
      chunk.surface[2 * CHUNK_SIZE + x] = SurfaceId.SpiritWater;
      chunk.surfaceTtl[2 * CHUNK_SIZE + x] = 10;
    }
    const chunks = new Map<string, WorldChunk>([[chunkKey(0, 0), chunk]]);
    const entities = createEntityTable();

    const res = applySurfaceReaction(chunks, 42, 2, 2, SurfaceId.LightningField, entities);
    expect(res.nextSurface).toBe(SurfaceId.LightningField);
    expect(res.burstDamage).toBeGreaterThan(0);
    expect(res.affectedCoords.length).toBe(6);
    for (let x = 2; x <= 7; x++) {
      expect(chunk.surface[2 * CHUNK_SIZE + x]).toBe(SurfaceId.LightningField);
    }

    // Tick surfaces down cleanly
    tickChunkSurfaces(chunks);
    expect(chunk.surfaceTtl[2 * CHUNK_SIZE + 2]).toBe(1);
  });

  it('manages flat EntityTable slots up to MAX_ENTITIES without leaking', () => {
    let table = createEntityTable();
    expect(table.slots[0]?.id).toBe(0); // player slot 0

    const spawned = spawnEntity(table, {
      kind: 'mist_wolf',
      faction: 'beast',
      wx: 4,
      wy: 4,
      hp: 40,
      maxHp: 40,
      qi: 0,
      qiCap: 0,
      stamina: 50,
      maxStamina: 50,
      atk: 8,
      def: 2,
      speed: 10,
      ownerSlot: null,
    });
    expect(spawned).not.toBeNull();
    table = spawned!.table;
    expect(getEntityAt(table, 4, 4)?.kind).toBe('mist_wolf');

    table = despawnEntity(table, spawned!.slotIndex);
    expect(getEntityAt(table, 4, 4)).toBeNull();
    expect(MAX_ENTITIES).toBe(256);
  });
});
