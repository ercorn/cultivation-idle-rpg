import { describe, expect, it } from 'vitest';
import { simulateWorldHistory } from '../../../src/sim/v3/historySim';
import { generateMacroAtlas } from '../../../src/sim/v3/macroAtlas';

describe('v3 Slice 6 Task 1: deterministic upfront WorldHistory simulator', () => {
  it('simulates 240 years deterministically in < 50ms with valid bounds', () => {
    const atlas = generateMacroAtlas(0x517cc1b7);
    const t0 = performance.now();
    const h1 = simulateWorldHistory(atlas, 240);
    const elapsed = performance.now() - t0;

    expect(elapsed).toBeLessThan(50);
    expect(h1.simulatedYears).toBe(240);
    expect(h1.factions.length).toBeGreaterThanOrEqual(5);
    expect(h1.tradeRoutes.length).toBeGreaterThanOrEqual(1);
    expect(h1.figures.length).toBeGreaterThanOrEqual(3);
    expect(h1.chronicle.length).toBeGreaterThanOrEqual(2);

    for (const f of h1.factions) {
      for (const [otherId, rel] of Object.entries(f.relations)) {
        expect(rel).toBeGreaterThanOrEqual(-100);
        expect(rel).toBeLessThanOrEqual(100);
        const other = h1.factions.find((x) => x.id === otherId);
        expect(other?.relations[f.id]).toBe(rel);
      }
    }
    const fallenSiteIds = new Set(
      h1.factions.filter((f) => f.status === 'fallen').map((f) => f.homeSiteId),
    );
    for (const route of h1.tradeRoutes) {
      expect(fallenSiteIds.has(route.fromSiteId)).toBe(false);
      expect(fallenSiteIds.has(route.toSiteId)).toBe(false);
    }

    const h2 = simulateWorldHistory(atlas, 240);
    expect(h2).toEqual(h1);

    const otherAtlas = generateMacroAtlas(0x1337c0de);
    const h3 = simulateWorldHistory(otherAtlas, 240);
    expect(h3.figures).not.toEqual(h1.figures);
  });
});
