import { PROTO_SKILLS, type ProtoSkillId } from '../data/v2/skills';

export interface ProtoSkillProgress {
  rank: number;
  xp: number;
}

export type ProtoSkillMap = Record<ProtoSkillId, ProtoSkillProgress>;

export function createInitialProtoSkills(): ProtoSkillMap {
  return {
    walking: { rank: 0, xp: 0 },
    unarmed: { rank: 0, xp: 0 },
    blade: { rank: 0, xp: 0 },
    foraging: { rank: 0, xp: 0 },
    famine: { rank: 0, xp: 0 },
    rain_endurance: { rank: 0, xp: 0 },
    cold_endurance: { rank: 0, xp: 0 },
    observation: { rank: 0, xp: 0 },
  };
}

export function getSkillXpToNext(skillId: ProtoSkillId, rank: number): number {
  const def = PROTO_SKILLS[skillId];
  return Math.round(def.baseXpToNext * Math.pow(1.35, rank));
}

export function grantSkillXp(
  skills: ProtoSkillMap,
  skillId: ProtoSkillId,
  amount: number,
): { skills: ProtoSkillMap; rankedUp: number } {
  if (!Number.isFinite(amount) || amount <= 0) {
    return { skills, rankedUp: 0 };
  }
  let rank = skills[skillId].rank;
  let xp = skills[skillId].xp + amount;
  let rankedUp = 0;

  while (xp >= getSkillXpToNext(skillId, rank)) {
    xp -= getSkillXpToNext(skillId, rank);
    rank += 1;
    rankedUp += 1;
  }

  return {
    skills: {
      ...skills,
      [skillId]: { rank, xp },
    },
    rankedUp,
  };
}

export function getEfficiencyPct(
  stamina: number,
  maxStamina: number,
  famineRank: number,
): number {
  if (!Number.isFinite(maxStamina) || maxStamina <= 0) {
    return 25;
  }
  const floor = Math.min(80, 25 + famineRank * 4);
  const ratio = Math.max(0, Math.min(1, stamina / maxStamina));
  return Math.round(floor + (100 - floor) * ratio);
}
