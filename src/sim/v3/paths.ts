import { PATHS_V3 } from '../data/v3/paths';

export type AffinityTag =
  | 'qi'
  | 'flesh'
  | 'eldritch'
  | 'bloodline'
  | 'arcane'
  | 'astral'
  | 'totem'
  | 'formation'
  | 'alchemy';

export interface PathStageDef {
  readonly index: number;
  readonly label: string;
  readonly powerTier: number; // Continuous 0.0 (Mortal) -> 10.0 (Apex)
  readonly breakthroughCost: number;
  readonly lifespanBonusYears: number;
}

export interface PathDef {
  readonly id: string;
  readonly name: string;
  readonly tags: readonly AffinityTag[];
  readonly primaryResource: 'qi' | 'stamina' | 'spirituality' | 'comprehension';
  readonly stages: readonly PathStageDef[];
  readonly frictionProfile: string;
}

/**
 * Computes a normalized power tier in [0.0, 10.0] across all cultivated paths.
 * The highest active path anchors the envelope; additional developed paths grant
 * a small, bounded synergy bonus so multi-pathing is rewarded without breaking scale.
 */
export function getNormalizedPowerTier(
  pathStages: Readonly<Record<string, number>>,
  registry: Readonly<Record<string, PathDef>> = PATHS_V3,
): number {
  const tiers: number[] = [];
  for (const [pathId, rawStage] of Object.entries(pathStages)) {
    const def = registry[pathId];
    if (!def || !Number.isFinite(rawStage)) continue;
    const clampedIdx = Math.max(0, Math.min(def.stages.length - 1, Math.floor(rawStage)));
    const stage = def.stages[clampedIdx];
    if (stage && Number.isFinite(stage.powerTier)) {
      tiers.push(Math.max(0, Math.min(10, stage.powerTier)));
    }
  }
  if (tiers.length === 0) return 0.0;
  tiers.sort((a, b) => b - a);
  const primary = tiers[0]!;
  let secondaryBonus = 0;
  for (let i = 1; i < tiers.length; i++) {
    secondaryBonus += tiers[i]! * 0.06;
  }
  return Math.max(0.0, Math.min(10.0, Number((primary + Math.min(1.5, secondaryBonus)).toFixed(3))));
}

export function collectActiveTags(
  activePaths: readonly string[],
  registry: Readonly<Record<string, PathDef>> = PATHS_V3,
): AffinityTag[] {
  const seen = new Set<AffinityTag>();
  for (const pathId of activePaths) {
    const def = registry[pathId];
    if (!def) continue;
    for (const tag of def.tags) {
      seen.add(tag);
    }
  }
  return Array.from(seen);
}
