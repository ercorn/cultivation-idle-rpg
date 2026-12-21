/**
 * Pure interpolation & combat-feel math shared across 2.5D and 3D grid renderers.
 * Zero DOM/React/simulation imports.
 */

export function easeOutCubic(u: number): number {
  const t = u <= 0 ? 0 : u >= 1 ? 1 : u;
  return 1 - Math.pow(1 - t, 3);
}

export function strideProgress(elapsedMs: number, strideMs = 240): number {
  if (strideMs <= 0) return 1;
  return easeOutCubic(elapsedMs / strideMs);
}

export function lungeOffset(
  elapsedMs: number,
  durationMs = 200,
  amplitudePx = 0.36 * 36,
): number {
  if (durationMs <= 0) return 0;
  const t = elapsedMs / durationMs;
  if (t < 0 || t > 1) return 0;
  return amplitudePx * Math.sin(Math.PI * t);
}

export function snapGuard(prev: number, curr: number, threshold = 2): number {
  return Math.abs(curr - prev) > threshold ? curr : prev;
}
