import type { AbilityV3Def } from './effectVm';
import type { SpeciesDef } from '../data/v3/ecology';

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

const VALID_ROLES = new Set(['passive_fauna', 'predator', 'bloodline_beast', 'faction_patrol']);
const VALID_BIOMES = new Set(['spirit_valley', 'misty_forest', 'crimson_gorge', 'ancient_ruins']);
const VALID_FACTIONS = new Set(['player', 'beast', 'rogue', 'sect', 'summon']);

export interface ValidatedMonsterPack {
  readonly species: Readonly<Record<string, SpeciesDef>>;
  readonly rejectedCount: number;
}

/**
 * Pure runtime validator/loader for compiled v3 monster/ecology JSON packs.
 * Never mutates baseRegistry.
 */
export function validateMonsterPack(
  raw: unknown,
  baseRegistry: Readonly<Record<string, SpeciesDef>> = {},
): ValidatedMonsterPack {
  if (!Array.isArray(raw)) {
    return { species: { ...baseRegistry }, rejectedCount: 1 };
  }

  const merged: Record<string, SpeciesDef> = { ...baseRegistry };
  let rejectedCount = 0;

  for (const item of raw) {
    if (!isPlainObject(item)) {
      rejectedCount++;
      continue;
    }
    const { id, name, role, biomes, minTier, maxTier, hp, atk, def, speed, faction } = item;
    if (
      typeof id !== 'string' ||
      id.trim().length === 0 ||
      typeof name !== 'string' ||
      name.trim().length === 0 ||
      typeof role !== 'string' ||
      !VALID_ROLES.has(role) ||
      !Array.isArray(biomes) ||
      biomes.length === 0 ||
      !biomes.every((b) => typeof b === 'string' && VALID_BIOMES.has(b)) ||
      typeof minTier !== 'number' ||
      !Number.isFinite(minTier) ||
      typeof maxTier !== 'number' ||
      !Number.isFinite(maxTier) ||
      typeof hp !== 'number' ||
      !Number.isFinite(hp) ||
      hp <= 0 ||
      typeof atk !== 'number' ||
      !Number.isFinite(atk) ||
      atk < 0 ||
      typeof def !== 'number' ||
      !Number.isFinite(def) ||
      def < 0 ||
      typeof speed !== 'number' ||
      !Number.isFinite(speed) ||
      speed <= 0 ||
      typeof faction !== 'string' ||
      !VALID_FACTIONS.has(faction)
    ) {
      rejectedCount++;
      continue;
    }

    const lo = Math.max(0, Math.min(10, minTier));
    const hi = Math.max(lo, Math.min(10, maxTier));
    merged[id] = {
      id,
      name,
      role: role as SpeciesDef['role'],
      biomes: [...biomes] as SpeciesDef['biomes'],
      minTier: lo,
      maxTier: hi,
      hp: Math.max(1, Math.round(hp)),
      atk: Math.max(0, Math.round(atk)),
      def: Math.max(0, Math.round(def)),
      speed: Math.max(1, Math.round(speed)),
      faction: faction as SpeciesDef['faction'],
    };
  }

  return { species: merged, rejectedCount };
}
