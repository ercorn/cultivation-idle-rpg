import type { BodyVolumeId } from './state';

export const BODY_VOLUME_KEYS: readonly BodyVolumeId[] = [
  'skin',
  'strength',
  'tendons',
  'bones',
  'blood',
];

export function assertFiniteNonNegative(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`Simulation invariant violated: ${label} must be finite and >= 0 (got ${value})`);
  }
}
