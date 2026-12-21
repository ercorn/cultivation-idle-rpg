import { describe, expect, it } from 'vitest';
import {
  easeOutCubic,
  lungeOffset,
  snapGuard,
  strideProgress,
} from '../../src/ui/canvas/motionMath';

describe('v4 canvas motion math', () => {
  describe('easeOutCubic', () => {
    it('evaluates canonical curve points', () => {
      expect(easeOutCubic(0)).toBe(0);
      expect(easeOutCubic(0.5)).toBeCloseTo(0.875, 6);
      expect(easeOutCubic(1)).toBe(1);
    });

    it('clamps inputs outside [0, 1]', () => {
      expect(easeOutCubic(-0.25)).toBe(0);
      expect(easeOutCubic(-100)).toBe(0);
      expect(easeOutCubic(1.25)).toBe(1);
      expect(easeOutCubic(99)).toBe(1);
    });
  });

  describe('strideProgress', () => {
    it('completes by 240 ms using cubic ease-out', () => {
      expect(strideProgress(-10)).toBe(0);
      expect(strideProgress(0)).toBe(0);
      expect(strideProgress(120)).toBeCloseTo(0.875, 6);
      expect(strideProgress(240)).toBe(1);
      expect(strideProgress(500)).toBe(1);
    });

    it('supports custom stride durations', () => {
      expect(strideProgress(100, 200)).toBeCloseTo(0.875, 6);
      expect(strideProgress(200, 200)).toBe(1);
    });
  });

  describe('lungeOffset', () => {
    it('peaks at durationMs / 2 and returns 0 outside [0, durationMs]', () => {
      expect(lungeOffset(-1, 200, 12)).toBe(0);
      expect(lungeOffset(0, 200, 12)).toBeCloseTo(0, 6);
      expect(lungeOffset(100, 200, 12)).toBeCloseTo(12, 6);
      expect(lungeOffset(200, 200, 12)).toBeCloseTo(0, 6);
      expect(lungeOffset(201, 200, 12)).toBe(0);
    });

    it('defaults durationMs to 200', () => {
      expect(lungeOffset(100)).toBeGreaterThan(0);
      expect(lungeOffset(200)).toBeCloseTo(0, 6);
      expect(lungeOffset(201)).toBe(0);
    });
  });

  describe('snapGuard', () => {
    it('returns curr when |curr - prev| > threshold', () => {
      expect(snapGuard(0, 3)).toBe(3);
      expect(snapGuard(10, 7)).toBe(7);
      expect(snapGuard(0, 2.01)).toBe(2.01);
    });

    it('returns prev when |curr - prev| <= threshold', () => {
      expect(snapGuard(0, 0)).toBe(0);
      expect(snapGuard(0, 1)).toBe(0);
      expect(snapGuard(0, 2)).toBe(0);
      expect(snapGuard(5, 3)).toBe(5);
    });

    it('supports custom thresholds', () => {
      expect(snapGuard(0, 4, 4)).toBe(0);
      expect(snapGuard(0, 4.5, 4)).toBe(4.5);
    });
  });
});
