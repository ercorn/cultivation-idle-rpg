import type { SurfaceIdValue } from '../data/v2/surfaces';
import { nextFloat01 } from '../rng';
import { appendChronicle, markChunkDirty, type WorldState } from '../v2/state';
import { chunkKey, cloneChunksMap, worldToChunk } from '../world/chunk';
import { applySurfaceReaction } from '../world/surfaces';

export type FoundationGrade = 'Flawed' | 'Common' | 'Earth' | 'Heaven' | 'Perfect';

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

/**
 * 1. FoundationGrading: classifies breakthrough preparation quality on [0, 100].
 */
export function evaluateFoundationGrade(quality: number): FoundationGrade {
  const q = clamp(quality, 0, 100);
  if (q < 25) return 'Flawed';
  if (q < 50) return 'Common';
  if (q < 75) return 'Earth';
  if (q < 95) return 'Heaven';
  return 'Perfect';
}

export function applyFoundationBreakthrough(
  state: WorldState,
  bonusQuality: number,
): { state: WorldState; grade: FoundationGrade } {
  const safeBonus = Number.isFinite(bonusQuality) ? bonusQuality : 0;
  const nextQuality = clamp(state.cultivator.foundationQuality + safeBonus, 0, 100);
  const grade = evaluateFoundationGrade(nextQuality);
  const nextState = appendChronicle(
    {
      ...state,
      cultivator: {
        ...state.cultivator,
        foundationQuality: nextQuality,
        foundationGrade: grade,
      },
    },
    {
      kind: 'discovery',
      message: `Foundation graded ${grade} (${Math.round(nextQuality)}%).`,
    },
  );
  return { state: nextState, grade };
}

/**
 * 2. ActingDigestion: matching in-world actions digest residual will and ease instability.
 */
export function applyActingDigestion(state: WorldState, matchScore: number): WorldState {
  const delta = clamp(matchScore, 0, 100);
  const nextDigestion = clamp(state.cultivator.digestionProgress + delta, 0, 100);
  const relief = Math.round(delta * 0.25);
  const nextInstability = clamp(state.cultivator.instability - relief, 0, 100);
  return appendChronicle(
    {
      ...state,
      cultivator: {
        ...state.cultivator,
        digestionProgress: nextDigestion,
        instability: nextInstability,
      },
    },
    {
      kind: 'info',
      message: `Resonance digested (+${Math.round(delta)}%, instability -${relief}).`,
    },
  );
}

/**
 * 3. BloodlineSynthesis: merges or shifts ancestral bloodline purity with rejection friction.
 * Purification (alchemy synergy / purifier catalyst) halves the rejection penalty.
 */
export function synthesizeBloodline(
  state: WorldState,
  newBloodlineId: string,
  donorPurity: number,
  hasPurifier: boolean,
): WorldState {
  const safeDonor = clamp(donorPurity, 0, 100);
  const currentId = state.cultivator.bloodlineId;
  const currentPurity = state.cultivator.bloodlinePurity;

  if (!currentId || currentId === newBloodlineId) {
    const nextPurity = !currentId
      ? safeDonor
      : clamp(currentPurity + Math.round(safeDonor * 0.35), 0, 100);
    return appendChronicle(
      {
        ...state,
        cultivator: {
          ...state.cultivator,
          bloodlineId: newBloodlineId,
          bloodlinePurity: nextPurity,
        },
      },
      {
        kind: 'discovery',
        message: `Bloodline refined: ${newBloodlineId} (${Math.round(nextPurity)}% purity).`,
      },
    );
  }

  // Conflicting bloodline triggers Bloodline Rejection
  const rawRejection = 18;
  const instGain = hasPurifier ? Math.round(rawRejection * 0.5) : rawRejection;
  const hpPenalty = hasPurifier ? 4 : 8;
  const nextPurity = clamp(Math.round((currentPurity + safeDonor) * 0.5) + (hasPurifier ? 6 : -4), 0, 100);
  const nextInst = clamp(state.cultivator.instability + instGain, 0, 100);

  const slots = [...state.entities.slots];
  const player = slots[0];
  if (player) {
    slots[0] = { ...player, hp: clamp(player.hp - hpPenalty, 0, player.maxHp) };
  }

  return appendChronicle(
    {
      ...state,
      entities: { ...state.entities, slots },
      cultivator: {
        ...state.cultivator,
        bloodlineId: newBloodlineId,
        bloodlinePurity: nextPurity,
        instability: nextInst,
      },
    },
    {
      kind: 'warning',
      message: hasPurifier
        ? `Purified Bloodline Rejection while merging ${newBloodlineId} (+${instGain} instability, -${hpPenalty} HP).`
        : `Bloodline Rejection erupted while forcing ${newBloodlineId} (+${instGain} instability, -${hpPenalty} HP).`,
    },
  );
}

/**
 * 4. CognitiveWorld: Observation/research builds worldview models; contradictions can
 * trigger Paradigm Shock (instability + stability drop, rewarded with comprehension burst).
 */
export function observeCognitiveWorld(
  state: WorldState,
  noveltyScore: number,
  contradictionRisk: number,
): { state: WorldState; paradigmShock: boolean; stabilityDelta: number } {
  const novelty = clamp(noveltyScore, 0, 100);
  const risk = clamp(contradictionRisk, 0, 1);
  const [nextRngState, rollUnit] = nextFloat01(state.rngState);
  const paradigmShock = risk >= 1.0 || (risk > 0 && rollUnit < risk);

  const compGain = paradigmShock ? novelty * 1.5 : novelty;
  const nextComp = clamp(
    state.cultivator.comprehension + compGain,
    0,
    state.cultivator.comprehensionCap,
  );
  const instGain = paradigmShock ? 12 : 0;
  const stabilityDelta = paradigmShock ? -15 : 2;
  const nextInst = clamp(state.cultivator.instability + instGain, 0, 100);
  const nextStability = clamp(state.cultivator.cognitiveStability + stabilityDelta, 0, 100);

  const nextState = appendChronicle(
    {
      ...state,
      rngState: nextRngState,
      cultivator: {
        ...state.cultivator,
        comprehension: nextComp,
        instability: nextInst,
        cognitiveStability: nextStability,
      },
    },
    {
      kind: paradigmShock ? 'warning' : 'discovery',
      message: paradigmShock
        ? `Paradigm Shock! Worldview fractured (+${Math.round(compGain)} comp, +${instGain} instability).`
        : `Model refined (+${Math.round(compGain)} comprehension).`,
    },
  );

  return { state: nextState, paradigmShock, stabilityDelta };
}

/**
 * 5. AstralGateRisk: bonding with higher Astral River layers early yields stronger traits
 * at escalating deterministic backlash risk.
 */
export function attemptAstralGateBond(
  state: WorldState,
  targetLayer: number,
): { state: WorldState; succeeded: boolean; backlashDamage: number; nextLayer: number } {
  const safeTarget = Math.max(1, Math.min(9, Math.floor(Number.isFinite(targetLayer) ? targetLayer : 1)));
  const currentGap = Math.max(0, safeTarget - (state.cultivator.realmIndex + 1));
  const backlashDamage = currentGap * 6 + Math.max(0, safeTarget - 1) * 2;
  const [nextRngState, rollUnit] = nextFloat01(state.rngState);
  const successThreshold = Math.max(0.2, 0.9 - currentGap * 0.12);
  const succeeded = rollUnit <= successThreshold;

  const slots = [...state.entities.slots];
  const player = slots[0];
  if (player) {
    slots[0] = { ...player, hp: clamp(player.hp - backlashDamage, 0, player.maxHp) };
  }
  const nextInst = clamp(
    state.cultivator.instability + Math.round(backlashDamage * 0.5),
    0,
    100,
  );

  const nextLayer = succeeded ? safeTarget : Math.max(0, safeTarget - 1);
  const nextState = appendChronicle(
    {
      ...state,
      rngState: nextRngState,
      entities: { ...state.entities, slots },
      cultivator: {
        ...state.cultivator,
        instability: nextInst,
        astralLayer: succeeded
          ? Math.max(state.cultivator.astralLayer, nextLayer)
          : state.cultivator.astralLayer,
      },
    },
    {
      kind: succeeded ? 'discovery' : 'warning',
      message: succeeded
        ? `Bonded Astral Layer ${safeTarget} (${backlashDamage} backlash dmg).`
        : `Astral Layer ${safeTarget} repelled the tether (${backlashDamage} backlash dmg).`,
    },
  );

  return {
    state: nextState,
    succeeded,
    backlashDamage,
    nextLayer,
  };
}

/**
 * 6. FormationArray: etches a copy-on-write multi-tile rune pattern onto WorldChunks.
 */
export function etchFormationArray(
  state: WorldState,
  centerWx: number,
  centerWy: number,
  radius: number,
  surfaceType: SurfaceIdValue,
  ttl: number,
): WorldState {
  const safeR = Math.max(0, Math.min(3, Math.floor(Number.isFinite(radius) ? radius : 1)));
  const safeTtl = Math.max(1, Math.min(20, Math.floor(Number.isFinite(ttl) ? ttl : 5)));
  const chunks = cloneChunksMap(state.chunks);
  let dirty = state.dirtyChunkKeys;

  for (let dy = -safeR; dy <= safeR; dy++) {
    for (let dx = -safeR; dx <= safeR; dx++) {
      // Cross / diamond rune footprint for clear visual silhouette
      if (Math.abs(dx) + Math.abs(dy) > safeR) continue;
      const wx = centerWx + dx;
      const wy = centerWy + dy;
      const res = applySurfaceReaction(
        chunks,
        state.worldSeed,
        wx,
        wy,
        surfaceType,
        state.entities,
        safeTtl,
      );
      for (const [ax, ay] of res.affectedCoords) {
        const pos = worldToChunk(ax, ay);
        dirty = markChunkDirty(dirty, chunkKey(pos.cx, pos.cy));
      }
    }
  }

  return appendChronicle(
    {
      ...state,
      chunks,
      dirtyChunkKeys: dirty,
    },
    {
      kind: 'discovery',
      message: `Etched formation array (r=${safeR}) at (${centerWx}, ${centerWy}).`,
      wx: centerWx,
      wy: centerWy,
    },
  );
}
