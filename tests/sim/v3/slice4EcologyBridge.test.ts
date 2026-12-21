import { describe, expect, it } from 'vitest';
import { validateWorldState } from '../../../src/sim/v2/invariants';
import { createInitialWorldState } from '../../../src/sim/v2/state';
import { stepTurn } from '../../../src/sim/v2/turn';
import { MacroBiome, generateMacroAtlas } from '../../../src/sim/v3/macroAtlas';
import { getMacroRegionSummary, mapMacroBiomeToTacticalBiome } from '../../../src/sim/v3/worldBridge';
import { chunkKey } from '../../../src/sim/world/chunk';

describe('v3 Slice 4 Task 2: Macro Atlas bridge & live ecology streaming', () => {
  it('maps macro biomes to tactical biomes and summarizes regions deterministically', () => {
    expect(mapMacroBiomeToTacticalBiome(MacroBiome.Forest)).toBe('misty_forest');
    expect(mapMacroBiomeToTacticalBiome(MacroBiome.Volcanic)).toBe('crimson_gorge');
    expect(mapMacroBiomeToTacticalBiome(MacroBiome.Tundra)).toBe('ancient_ruins');
    expect(mapMacroBiomeToTacticalBiome(MacroBiome.Plains)).toBe('spirit_valley');

    const atlas = generateMacroAtlas(0x517cc1b7);
    const s = getMacroRegionSummary(atlas, 0, 0);
    expect(s.mx).toBe(128);
    expect(s.my).toBe(128);
    expect(s.regionTier).toBeGreaterThanOrEqual(0.5);
    expect(s.regionTier).toBeLessThanOrEqual(10);
    expect(s.nearestSite).not.toBeNull();
  });

  it('streams living ecology when stepping into a brand-new chunk', () => {
    let state = createInitialWorldState(909);
    // Position player at edge of chunk (0,0) next to unvisited chunk (1,0)
    const slots = [...state.entities.slots];
    slots[0] = { ...slots[0]!, wx: 31, wy: 0, stamina: 100 };
    state = { ...state, entities: { ...state.entities, slots } };
    expect(state.chunks.has(chunkKey(1, 0, 0))).toBe(false);

    const prevEntities = state.entities.activeCount;
    const moved = stepTurn(state, { type: 'MOVE', dx: 1, dy: 0 });
    expect(moved.chunks.has(chunkKey(1, 0, 0))).toBe(true);
    expect(moved.entities.activeCount).toBeGreaterThanOrEqual(prevEntities);
    validateWorldState(moved);
  });
});
