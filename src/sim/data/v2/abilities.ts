import { SurfaceId, type SurfaceIdValue } from './surfaces';

export type AbilitySlot = 'action' | 'swift';

export interface AbilityDef {
  readonly id: string;
  readonly name: string;
  readonly slot: AbilitySlot;
  readonly starter: boolean;
  readonly range: number;
  readonly staminaCost: number;
  readonly qiCost: number;
  readonly powerMult: number;
  readonly knockback: number;
  readonly createsSurface: SurfaceIdValue;
  readonly surfaceTtl: number;
  readonly description: string;
}

export const ABILITIES_TABLE: Readonly<Record<string, AbilityDef>> = {
  basic_strike: {
    id: 'basic_strike',
    name: 'Strike',
    slot: 'action',
    starter: true,
    range: 1,
    staminaCost: 6,
    qiCost: 0,
    powerMult: 1.0,
    knockback: 0,
    createsSurface: SurfaceId.None,
    surfaceTtl: 0,
    description: 'Direct physical blow using your equipped weapon or bare fists.',
  },
  shove: {
    id: 'shove',
    name: 'Shove',
    slot: 'action',
    starter: true,
    range: 1,
    staminaCost: 8,
    qiCost: 0,
    powerMult: 0.4,
    knockback: 1,
    createsSurface: SurfaceId.None,
    surfaceTtl: 0,
    description: 'Push an adjacent foe 1 tile back; slamming into walls deals bonus impact damage.',
  },
  ember_spark: {
    id: 'ember_spark',
    name: 'Flint Spark',
    slot: 'action',
    starter: true,
    range: 2,
    staminaCost: 10,
    qiCost: 0,
    powerMult: 0.65,
    knockback: 0,
    createsSurface: SurfaceId.Fire,
    surfaceTtl: 3,
    description: 'Improvise a spark at short range, igniting the target tile.',
  },
  quick_step: {
    id: 'quick_step',
    name: 'Swift Sidestep',
    slot: 'swift',
    starter: true,
    range: 1,
    staminaCost: 5,
    qiCost: 0,
    powerMult: 0,
    knockback: 0,
    createsSurface: SurfaceId.None,
    surfaceTtl: 0,
    description: 'Dash 1 tile as a Swift Action to flank or reach High Ground.',
  },
  crimson_lotus_flare: {
    id: 'crimson_lotus_flare',
    name: 'Crimson Lotus Flare',
    slot: 'action',
    starter: false,
    range: 3,
    staminaCost: 6,
    qiCost: 22,
    powerMult: 2.1,
    knockback: 0,
    createsSurface: SurfaceId.Fire,
    surfaceTtl: 5,
    description: 'Discovered fire-path art scorching a distant tile and igniting miasma.',
  },
  thunder_palm: {
    id: 'thunder_palm',
    name: 'Nine-Heavens Thunder Palm',
    slot: 'action',
    starter: false,
    range: 2,
    staminaCost: 6,
    qiCost: 24,
    powerMult: 1.9,
    knockback: 1,
    createsSurface: SurfaceId.LightningField,
    surfaceTtl: 2,
    description: 'Discovered lightning art that chains violently across wet Spirit Water tiles.',
  },
} as const;
