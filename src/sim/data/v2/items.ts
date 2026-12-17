export type ItemV2Kind = 'food' | 'material' | 'weapon' | 'armor' | 'pill' | 'scroll';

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
} as const;
