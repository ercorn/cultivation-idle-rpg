import { describe, expect, it } from 'vitest';
import { TerrainId } from '../../../src/sim/data/v2/surfaces';
import { validateWorldState } from '../../../src/sim/v2/invariants';
import { createInitialWorldState } from '../../../src/sim/v2/state';
import { projectMacroIntoChunk } from '../../../src/sim/v3/landmarks';
import { getOrBuildMacroAtlas, getOrBuildWorldHistory } from '../../../src/sim/v3/worldBridge';
import { CHUNK_SIZE, generateChunk } from '../../../src/sim/world/chunk';

describe('v3 Slice 6 integration: upfront history -> NPCs -> scarred landmarks', () => {
  it('seeds Notable NPCs directly from upfront WorldHistory figures', () => {
    const seed = 0x517cc1b7;
    const history = getOrBuildWorldHistory(seed);
    const world = createInitialWorldState(seed);

    expect(world.notableNpcs.length).toBe(3);
    expect(world.notableNpcs[0]!.id).toBe(history.figures[0]!.id);
    expect(world.notableNpcs[0]!.name).toBe(history.figures[0]!.name);
    expect(world.notableNpcs[0]!.faction).toBe(history.figures[0]!.factionName);
    validateWorldState(world);
  });

  it('projects historical war scars onto tactical landmark chunks', () => {
    const seed = 0x517cc1b7;
    const atlas = getOrBuildMacroAtlas(seed);
    const history = getOrBuildWorldHistory(seed);
    const targetSite = atlas.sites.find((s) => s.kind === 'sect') ?? atlas.sites[0]!;
    const cx = (targetSite.mx - 128) * 4;
    const cy = (targetSite.my - 128) * 4;
    const baseChunk = generateChunk(seed, cx, cy);

    const ruinedHistory = {
      ...history,
      siteScars: { ...history.siteScars, [targetSite.id]: 'ruined' as const },
    };
    const projected = projectMacroIntoChunk(baseChunk, atlas, ruinedHistory);
    expect(projected.terrain[16 * CHUNK_SIZE + 16]).toBe(TerrainId.RuinFloor);
  });
});
