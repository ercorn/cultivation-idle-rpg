export type ItemV2Kind = 'food' | 'material' | 'weapon' | 'armor' | 'pill' | 'scroll' | 'tool';

export interface ItemV2Def {
  readonly id: string;
  readonly name: string;
  readonly kind: ItemV2Kind;
  readonly description: string;
  readonly restoreStamina?: number;
  readonly restoreHunger?: number;
  readonly healHp?: number;
  readonly atkBonus?: number;
  readonly defBonus?: number;
  readonly maxDurability?: number;
  readonly grantMovePoints?: number;
  readonly instabilityDelta?: number;
  readonly bloodlineId?: string;
  readonly bloodlinePurityDelta?: number;
  readonly unlocksAbilityId?: string;
  readonly unlocksPracticeId?: string;
}

export const ITEMS_TABLE: Readonly<Record<string, ItemV2Def>> = {
  wild_fruit: {
    id: 'wild_fruit',
    name: 'Wild Spirit Apple',
    kind: 'food',
    description: 'Restores 25 Hunger and 15 Stamina.',
    restoreHunger: 25,
    restoreStamina: 15,
  },
  spirit_herb: {
    id: 'spirit_herb',
    name: 'Morning Dew Herb',
    kind: 'material',
    description: 'Common spiritual herb used in basic healing & alchemy.',
  },
  beast_core: {
    id: 'beast_core',
    name: 'Feral Beast Core',
    kind: 'material',
    description: 'Condensed beast vitality for Body Tempering or trade.',
  },
  iron_blade: {
    id: 'iron_blade',
    name: 'Worn Iron Jian',
    kind: 'weapon',
    description: 'Simple mortal straight sword (+5 ATK, 40 dp).',
    atkBonus: 5,
    maxDurability: 40,
  },
  leather_coat: {
    id: 'leather_coat',
    name: 'Traveler Hide Coat',
    kind: 'armor',
    description: 'Light leather vest (+3 DEF, 50 dp).',
    defBonus: 3,
    maxDurability: 50,
  },
  healing_pill: {
    id: 'healing_pill',
    name: 'Jade Marrow Pill',
    kind: 'pill',
    description: 'Restores 60 HP immediately.',
    healHp: 60,
  },
  qi_breathing_scroll: {
    id: 'qi_breathing_scroll',
    name: 'Longevity Qi Scroll',
    kind: 'scroll',
    description: 'Unlocks Qi Breathing at Sanctuary Camp.',
    unlocksPracticeId: 'qi_breathing',
  },
  wind_pennant: {
    id: 'wind_pennant',
    name: 'Wind Pennant',
    kind: 'tool',
    description: 'Emulates spirit flight even as a Mortal (+3 Movement this turn).',
    grantMovePoints: 3,
  },
  undying_skin_slip: {
    id: 'undying_skin_slip',
    name: 'Undying Skin Jade Slip',
    kind: 'scroll',
    description: 'Unlocks Body Tempering at camp and the trump-card Emperor Fist.',
    unlocksPracticeId: 'body_tempering',
    unlocksAbilityId: 'emperor_fist',
  },
  seer_elixir: {
    id: 'seer_elixir',
    name: 'Mist-Eye Seer Elixir',
    kind: 'pill',
    description: 'Grants Pathway insight (+25 Instability, unlocks Digest practice).',
    instabilityDelta: 25,
    unlocksPracticeId: 'digest',
  },
  serpent_blood_vial: {
    id: 'serpent_blood_vial',
    name: 'Kemoyin Blood Vial',
    kind: 'pill',
    description: 'Awakens Giant Kemoyin Serpent bloodline (+15% Purity, unlocks Serpent Gaze).',
    bloodlineId: 'kemoyin_serpent',
    bloodlinePurityDelta: 15,
    unlocksAbilityId: 'serpent_gaze',
  },
} as const;
