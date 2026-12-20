import { describe, expect, it } from 'vitest';
import {
  MACRO_CELLS,
  MACRO_SIZE,
  generateMacroAtlas,
  verifyLitmusTest,
} from '../../../src/sim/v3/macroAtlas';

describe('v3 256x256 4-pass Macro World Atlas', () => {
  it('generates deterministically under 500ms with valid TypedArray bounds', () => {
    const t0 = performance.now();
    const a = generateMacroAtlas(0x517cc1b7);
    const elapsedMs = performance.now() - t0;

    expect(elapsedMs).toBeLessThan(500);
    expect(a.size).toBe(MACRO_SIZE);
    expect(a.elevation.length).toBe(MACRO_CELLS);
    expect(a.temperature.length).toBe(MACRO_CELLS);
    expect(a.moisture.length).toBe(MACRO_CELLS);
    expect(a.river.length).toBe(MACRO_CELLS);
    expect(a.biome.length).toBe(MACRO_CELLS);
    expect(a.qiField.length).toBe(MACRO_CELLS);
    expect(a.arcaneField.length).toBe(MACRO_CELLS);
    expect(a.eldritchField.length).toBe(MACRO_CELLS);
    expect(a.astralField.length).toBe(MACRO_CELLS);
    expect(a.sites.length).toBeGreaterThanOrEqual(11);
    expect(a.legends.length).toBeGreaterThan(0);

    // Determinism check
    const b = generateMacroAtlas(0x517cc1b7);
    expect(b.elevation).toEqual(a.elevation);
    expect(b.biome).toEqual(a.biome);
    expect(b.qiField).toEqual(a.qiField);
    expect(b.sites).toEqual(a.sites);

    // Different seed produces distinct world
    const c = generateMacroAtlas(0x1337c0de);
    expect(c.elevation).not.toEqual(a.elevation);
  });

  it('passes the 11-Book Litmus Test across 3 distinct seeds', () => {
    for (const seed of [0x517cc1b7, 0x1337c0de, 0xdeadbeef]) {
      const atlas = generateMacroAtlas(seed);
      const report = verifyLitmusTest(atlas);
      expect(report.missing, `seed ${seed} missing: ${report.missing.join(', ')}`).toEqual([]);
      expect(report.passed).toBe(true);
    }
  });
});
