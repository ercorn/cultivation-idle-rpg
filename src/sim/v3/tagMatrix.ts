import type { AffinityTag } from './paths';

export interface InteractionEffect {
  readonly id: string;
  readonly label: string;
  readonly kind: 'friction' | 'synergy';
  readonly description: string;
}

export interface TagInteractionSummary {
  readonly frictions: readonly InteractionEffect[];
  readonly synergies: readonly InteractionEffect[];
  readonly instabilityDelta: number;
  readonly lifespanDragMult: number;
  readonly comprehensionDragMult: number;
  readonly formationEfficiencyBonus: number;
  readonly backlashReduction: number;
  readonly nightQiRecoveryBonus: number;
  readonly bloodlineRejectionMult: number;
}

const MAX_DRAG_MULT = 4.0;
const MAX_BACKLASH_REDUCTION = 0.5;
const MIN_BLOODLINE_REJECTION_MULT = 0.5;

/**
 * Evaluates deterministic friction and synergy interactions for a cultivator's
 * active affinity tags, active path count, and active bloodline count.
 */
export function evaluateTagInteractions(
  activeTags: readonly AffinityTag[],
  activePathCount: number,
  bloodlineCount: number,
): TagInteractionSummary {
  const tags = new Set<AffinityTag>(activeTags);
  const safePathCount = Number.isFinite(activePathCount) ? Math.max(0, Math.floor(activePathCount)) : 0;
  const safeBloodlineCount = Number.isFinite(bloodlineCount) ? Math.max(0, Math.floor(bloodlineCount)) : 0;

  const frictions: InteractionEffect[] = [];
  const synergies: InteractionEffect[] = [];

  let instabilityDelta = 0;
  let lifespanDragMult = 1.0;
  let comprehensionDragMult = 1.0;
  let formationEfficiencyBonus = 0;
  let backlashReduction = 0;
  let nightQiRecoveryBonus = 0;
  let bloodlineRejectionMult = 1.0;

  // --- Frictions (default tension when mixing paths) ---
  if (safeBloodlineCount >= 2) {
    frictions.push({
      id: 'bloodline_rejection',
      label: 'Bloodline Rejection',
      kind: 'friction',
      description: 'Competing ancestral lineages strain vessels and cap purity until purified.',
    });
    bloodlineRejectionMult += 0.5 * (safeBloodlineCount - 1);
    instabilityDelta += 4 * (safeBloodlineCount - 1);
  }

  if (tags.has('eldritch') && tags.has('arcane')) {
    frictions.push({
      id: 'cognitive_dissonance',
      label: 'Cognitive Dissonance',
      kind: 'friction',
      description: 'Geometric models fracture under eldritch whispers, spiking instability.',
    });
    instabilityDelta += 6;
    comprehensionDragMult *= 1.15;
  }

  if (tags.has('eldritch') && tags.has('qi')) {
    frictions.push({
      id: 'qi_deviation_risk',
      label: 'Qi Deviation Risk',
      kind: 'friction',
      description: 'Residual will destabilizes meridian circulation during breakthroughs.',
    });
    instabilityDelta += 5;
  }

  if (safePathCount >= 3) {
    const extraPaths = safePathCount - 2;
    frictions.push({
      id: 'multi_path_drag',
      label: 'Multi-Path Drag',
      kind: 'friction',
      description: `Pursuing ${safePathCount} traditions simultaneously multiplies lifespan and comprehension load.`,
    });
    lifespanDragMult *= Math.pow(1.22, extraPaths);
    comprehensionDragMult *= Math.pow(1.2, extraPaths);
  }

  // --- Rare Deep Synergies ---
  if (tags.has('arcane') && tags.has('formation')) {
    synergies.push({
      id: 'geometric_resonance',
      label: 'Geometric Resonance',
      kind: 'synergy',
      description: 'Arcane matrices sharpen formation arrays (+25% efficiency).',
    });
    formationEfficiencyBonus = 0.25;
  }

  if (tags.has('flesh') && tags.has('totem')) {
    synergies.push({
      id: 'primal_vessel',
      label: 'Primal Vessel',
      kind: 'synergy',
      description: 'Tempered flesh anchors totem power (-35% physical backlash).',
    });
    backlashReduction += 0.35;
  }

  if (tags.has('astral') && tags.has('qi')) {
    synergies.push({
      id: 'celestial_meridians',
      label: 'Celestial Meridians',
      kind: 'synergy',
      description: 'Starlight channels amplify ambient Qi recovery at night (+20%).',
    });
    nightQiRecoveryBonus = 0.2;
  }

  if (tags.has('alchemy') && tags.has('bloodline')) {
    synergies.push({
      id: 'purification_catalyst',
      label: 'Purification Catalyst',
      kind: 'synergy',
      description: 'Alchemical refinement halves bloodline rejection friction.',
    });
    bloodlineRejectionMult *= 0.5;
  }

  return {
    frictions,
    synergies,
    instabilityDelta: Math.max(0, Math.min(40, instabilityDelta)),
    lifespanDragMult: Math.max(1.0, Math.min(MAX_DRAG_MULT, Number(lifespanDragMult.toFixed(4)))),
    comprehensionDragMult: Math.max(
      1.0,
      Math.min(MAX_DRAG_MULT, Number(comprehensionDragMult.toFixed(4))),
    ),
    formationEfficiencyBonus: Math.max(0, Math.min(0.5, formationEfficiencyBonus)),
    backlashReduction: Math.max(0, Math.min(MAX_BACKLASH_REDUCTION, backlashReduction)),
    nightQiRecoveryBonus: Math.max(0, Math.min(0.5, nightQiRecoveryBonus)),
    bloodlineRejectionMult: Math.max(
      MIN_BLOODLINE_REJECTION_MULT,
      Math.min(3.0, Number(bloodlineRejectionMult.toFixed(4))),
    ),
  };
}
