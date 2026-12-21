import { describe, expect, it } from 'vitest';
import { TerrainId } from '../../../src/sim/data/v2/surfaces';
import { projectMacroIntoChunk, stampSiteLandmark } from '../../../src/sim/v3/landmarks';
import { generateMacroAtlas } from '../../../src/sim/v3/macroAtlas';
import { CHUNK_SIZE, generateChunk } from '../../../src/sim/world/chunk';

describe('v3 Slice 5 Task 1: Macro-to-tactical landmark projection', () => {
  it('stamps deterministic architectural footprints without mutating input chunk', () => {
    const base = generateChunk(12345, 2, 2);
    const origTerrain = new Uint8Array(base.terrain);

    const sect = stampSiteLandmark(base, 'sect');
    expect(base.terrain).toEqual(origTerrain);
    expect(sect.terrain[16 * CHUNK_SIZE + 16]).toBe(TerrainId.Altar);
    expect(sect.terrain[16 * CHUNK_SIZE + 13]).toBe(TerrainId.SpiritVein);
    expect(sect.terrain[16 * CHUNK_SIZE + 19]).toBe(TerrainId.SpiritVein);

    const port = stampSiteLandmark(base, 'port_metropolis');
    expect(port.terrain[24 * CHUNK_SIZE + 10]).toBe(TerrainId.Water);
    expect(port.terrain[18 * CHUNK_SIZE + 16]).toBe(TerrainId.RuinFloor);

    const astral = stampSiteLandmark(base, 'astral_plateau');
    expect(astral.terrain[16 * CHUNK_SIZE + 16]).toBe(TerrainId.Altar);
    expect(astral.elevation[16 * CHUNK_SIZE + 16]).toBe(3);
  });

  it('preserves (0,0) Sanctuary clearing during projectMacroIntoChunk', () => {
    const atlas = generateMacroAtlas(0x517cc1b7);
    const origin = generateChunk(0x517cc1b7, 0, 0);
    const projected = projectMacroIntoChunk(origin, atlas);
    expect(projected.terrain[0]).toBe(TerrainId.CampArray);
    expect(projected.terrain[1]).toBe(TerrainId.Grass);
  });
});
