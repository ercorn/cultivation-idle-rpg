export interface RealmV2Def {
  readonly index: number;
  readonly name: string;
  readonly baseQiCap: number;
  readonly requiredComprehension: number;
  readonly comprehensionCap: number;
  readonly lifespanYears: number;
  readonly powerRankBase: number;
}

export const REALMS_V2: readonly RealmV2Def[] = [
  {
    index: 0,
    name: 'Mortal',
    baseQiCap: 50,
    requiredComprehension: 20,
    comprehensionCap: 50,
    lifespanYears: 100,
    powerRankBase: 999_999_999_000,
  },
  {
    index: 1,
    name: 'Qi Condensation',
    baseQiCap: 250,
    requiredComprehension: 55,
    comprehensionCap: 150,
    lifespanYears: 150,
    powerRankBase: 10_000_000,
  },
  {
    index: 2,
    name: 'Foundation Establishment',
    baseQiCap: 900,
    requiredComprehension: 120,
    comprehensionCap: 340,
    lifespanYears: 300,
    powerRankBase: 250_000,
  },
  {
    index: 3,
    name: 'Core Formation',
    baseQiCap: 3200,
    requiredComprehension: 280,
    comprehensionCap: 750,
    lifespanYears: 600,
    powerRankBase: 5_000,
  },
] as const;
