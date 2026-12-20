import type { AbilityV3Def } from './effectVm';

export interface ValidatedAbilityPack {
  readonly abilities: Readonly<Record<string, AbilityV3Def>>;
  readonly rejectedCount: number;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Pure runtime validator/loader for compiled v3 ability JSON packs.
 * Rejects malformed entries safely and never mutates input registries.
 */
export function validateContentPack(
  raw: unknown,
  baseRegistry: Readonly<Record<string, AbilityV3Def>> = {},
): ValidatedAbilityPack {
  if (!Array.isArray(raw)) {
    return { abilities: { ...baseRegistry }, rejectedCount: 1 };
  }

  const merged: Record<string, AbilityV3Def> = { ...baseRegistry };
  let rejectedCount = 0;

  for (const item of raw) {
    if (!isPlainObject(item)) {
      rejectedCount++;
      continue;
    }
    const id = item.id;
    const name = item.name;
    const pathId = item.pathId;
    const minTier = item.minTier;
    const ops = item.ops;

    const opsValid =
      Array.isArray(ops) &&
      ops.length > 0 &&
      ops.every((o) => isPlainObject(o) && typeof o.op === 'string' && o.op.trim().length > 0);
    if (
      typeof id !== 'string' ||
      id.trim().length === 0 ||
      typeof name !== 'string' ||
      name.trim().length === 0 ||
      typeof pathId !== 'string' ||
      typeof minTier !== 'number' ||
      !Number.isFinite(minTier) ||
      !opsValid
    ) {
      rejectedCount++;
      continue;
    }

    const clampedTier = Math.max(0, Math.min(10, minTier));
    merged[id] = {
      ...(item as unknown as AbilityV3Def),
      id,
      name,
      pathId,
      minTier: clampedTier,
    };
  }

  return { abilities: merged, rejectedCount };
}
