import type { FoundationGrade, GameState } from '../state';

export interface RealmDef {
  readonly index: number;
  readonly name: string;
  readonly subStageCount: number;
  readonly subStageLabels: readonly string[];
  readonly baseQiCap: number;
  readonly requiredComprehension: number;
  readonly comprehensionCap: number;
  readonly lifespanYears: number;
  readonly baseHp: number;
  readonly baseAtk: number;
  readonly baseDef: number;
  readonly baseSpeed: number;
}

export const REALMS: readonly RealmDef[] = [
  {
    index: 0,
    name: 'Mortal',
    subStageCount: 1,
    subStageLabels: ['Mortal Vessel'],
    baseQiCap: 100,
    requiredComprehension: 20,
    comprehensionCap: 50,
    lifespanYears: 100,
    baseHp: 100,
    baseAtk: 12,
    baseDef: 4,
    baseSpeed: 10,
  },
  {
    index: 1,
    name: 'Qi Condensation',
    subStageCount: 9,
    subStageLabels: [
      'Layer 1',
      'Layer 2',
      'Layer 3',
      'Layer 4',
      'Layer 5',
      'Layer 6',
      'Layer 7',
      'Layer 8',
      'Layer 9',
    ],
    baseQiCap: 250,
    requiredComprehension: 45,
    comprehensionCap: 140,
    lifespanYears: 150,
    baseHp: 180,
    baseAtk: 22,
    baseDef: 8,
    baseSpeed: 14,
  },
  {
    index: 2,
    name: 'Foundation Establishment',
    subStageCount: 4,
    subStageLabels: ['Early', 'Mid', 'Late', 'Peak'],
    baseQiCap: 900,
    requiredComprehension: 110,
    comprehensionCap: 320,
    lifespanYears: 300,
    baseHp: 420,
    baseAtk: 48,
    baseDef: 18,
    baseSpeed: 20,
  },
  {
    index: 3,
    name: 'Core Formation',
    subStageCount: 4,
    subStageLabels: ['Early', 'Mid', 'Late', 'Peak'],
    baseQiCap: 3200,
    requiredComprehension: 260,
    comprehensionCap: 700,
    lifespanYears: 600,
    baseHp: 980,
    baseAtk: 105,
    baseDef: 40,
    baseSpeed: 28,
  },
] as const;

export const FOUNDATION_MULTIPLIERS: Readonly<Record<FoundationGrade, number>> = {
  none: 1.0,
  flawed: 1.0,
  earth: 1.25,
  heaven: 1.6,
  perfect: 2.2,
} as const;

export function getRealmDef(realmIndex: number): RealmDef {
  const realm = REALMS[realmIndex];
  if (!realm) {
    throw new Error(`Unknown realmIndex: ${realmIndex}`);
  }
  return realm;
}

export function getSubStageLabel(realmIndex: number, subStage: number): string {
  const realm = getRealmDef(realmIndex);
  return realm.subStageLabels[subStage] ?? `Stage ${subStage + 1}`;
}

export function getEffectiveQiCap(state: GameState): number {
  const realm = getRealmDef(state.cultivator.realmIndex);
  const subMult = 1 + state.cultivator.subStage * 0.22;
  const foundationMult = FOUNDATION_MULTIPLIERS[state.cultivator.foundationGrade];
  return Math.round(realm.baseQiCap * subMult * foundationMult);
}

export interface CultivatorDerivedStats {
  maxHp: number;
  atk: number;
  def: number;
  speed: number;
  regenPerTurn: number;
  qiGainMult: number;
  compGainMult: number;
}

export function getCultivatorStats(state: GameState): CultivatorDerivedStats {
  const realm = getRealmDef(state.cultivator.realmIndex);
  const subScale = 1 + state.cultivator.subStage * 0.14;
  const foundationMult = FOUNDATION_MULTIPLIERS[state.cultivator.foundationGrade];
  const woundedMult = state.cultivator.foundationWoundedTicks > 0 ? 0.7 : 1.0;

  const skinRank = state.body.skin.rank;
  const strengthRank = state.body.strength.rank;
  const tendonsRank = state.body.tendons.rank;
  const bonesRank = state.body.bones.rank;
  const bloodRank = state.body.blood.rank;

  const maxHp = Math.round(
    (realm.baseHp * subScale * foundationMult) + bonesRank * 35 + skinRank * 15,
  );
  const atk = Math.round(
    (realm.baseAtk * subScale * foundationMult + strengthRank * 8) * woundedMult,
  );
  const def = Math.round(realm.baseDef * subScale + skinRank * 4 + bonesRank * 3);
  const speed = Math.round(realm.baseSpeed + state.cultivator.subStage + tendonsRank * 3);
  const regenPerTurn = bloodRank * 6;

  const insightBonus = 1 + state.samsara.daoInsights * 0.05;
  const qiGainMult = foundationMult * woundedMult;
  const compGainMult = insightBonus;

  return {
    maxHp,
    atk,
    def,
    speed,
    regenPerTurn,
    qiGainMult,
    compGainMult,
  };
}
