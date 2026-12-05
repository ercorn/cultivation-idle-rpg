import type { BodyVolumeId } from '../state';

export interface BodyVolumeDef {
  readonly id: BodyVolumeId;
  readonly name: string;
  readonly focusLabel: string;
  readonly description: string;
  readonly baseXpRequired: number;
  readonly xpGrowth: number;
  readonly stoneCostPerStep: number;
  readonly coreCostPerRank: number;
}

export const BODY_VOLUMES: Readonly<Record<BodyVolumeId, BodyVolumeDef>> = {
  skin: {
    id: 'skin',
    name: 'Undying Skin',
    focusLabel: 'Defense (+4 DEF, +15 HP/rank)',
    description: 'Temper outer flesh from Iron Skin toward Gold Skin to shrug off strikes and lightning.',
    baseXpRequired: 40,
    xpGrowth: 1.45,
    stoneCostPerStep: 1,
    coreCostPerRank: 1,
  },
  strength: {
    id: 'strength',
    name: 'Undying Heavenly King',
    focusLabel: 'Strength (+8 ATK/rank)',
    description: 'Compress muscle fibers with the force of ten mammoths and ancient demons.',
    baseXpRequired: 45,
    xpGrowth: 1.45,
    stoneCostPerStep: 1,
    coreCostPerRank: 1,
  },
  tendons: {
    id: 'tendons',
    name: 'Undying Tendons',
    focusLabel: 'Speed (+3 SPD/rank)',
    description: 'Stretch and steel the tendons for lethal first-strike velocity.',
    baseXpRequired: 40,
    xpGrowth: 1.4,
    stoneCostPerStep: 1,
    coreCostPerRank: 1,
  },
  bones: {
    id: 'bones',
    name: 'Undying Bones',
    focusLabel: 'Vitality (+35 HP, +3 DEF/rank)',
    description: 'Sinter skeletal marrow to fuse durability with explosive foundation stability.',
    baseXpRequired: 55,
    xpGrowth: 1.5,
    stoneCostPerStep: 2,
    coreCostPerRank: 1,
  },
  blood: {
    id: 'blood',
    name: 'Undying Blood',
    focusLabel: 'Regeneration (+6 HP/turn/rank)',
    description: 'Refine immortal vitality within every drop of blood.',
    baseXpRequired: 60,
    xpGrowth: 1.5,
    stoneCostPerStep: 2,
    coreCostPerRank: 2,
  },
} as const;

export function getBodyRankXpRequired(volumeId: BodyVolumeId, currentRank: number): number {
  const def = BODY_VOLUMES[volumeId];
  return Math.round(def.baseXpRequired * Math.pow(def.xpGrowth, currentRank));
}
