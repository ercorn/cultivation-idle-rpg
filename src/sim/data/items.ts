export type ItemCategory = 'material' | 'pill';

export interface ItemDef {
  readonly id: string;
  readonly name: string;
  readonly category: ItemCategory;
  readonly description: string;
  readonly healHp?: number;
  readonly instabilityDelta?: number;
  readonly healWoundTicks?: number;
}

export interface AlchemyRecipe {
  readonly id: string;
  readonly name: string;
  readonly outputItemId: string;
  readonly outputCount: number;
  readonly durationTicks: number;
  readonly spiritStoneCost: number;
  readonly ingredients: readonly { readonly itemId: string; readonly count: number }[];
}

export const ITEMS_TABLE: Readonly<Record<string, ItemDef>> = {
  spirit_herb: {
    id: 'spirit_herb',
    name: 'Morning Dew Herb',
    category: 'material',
    description: 'Mild spiritual herb gathered from misty valleys for basic alchemy.',
  },
  beast_core: {
    id: 'beast_core',
    name: 'Feral Beast Core',
    category: 'material',
    description: 'Condensed monster vitality used in body tempering and higher elixirs.',
  },
  crimson_lotus_petal: {
    id: 'crimson_lotus_petal',
    name: 'Crimson Lotus Petal',
    category: 'material',
    description: 'Fiery blossom found in deep gorges, prized for Foundation elixirs.',
  },
  healing_pill: {
    id: 'healing_pill',
    name: 'Jade Marrow Pill',
    category: 'pill',
    description: 'Restores 80 HP and mends 20 ticks of wounded meridians.',
    healHp: 80,
    healWoundTicks: 20,
  },
  stabilization_pill: {
    id: 'stabilization_pill',
    name: 'Clear Heart Elixir',
    category: 'pill',
    description: 'Reduces Instability by 25 and clears 15 ticks of Foundation wounds.',
    instabilityDelta: -25,
    healWoundTicks: 15,
  },
  foundation_pill: {
    id: 'foundation_pill',
    name: 'Heavenly Foundation Pill',
    category: 'pill',
    description: 'Essential catalyst for condensing a Heaven or Perfect Foundation.',
    instabilityDelta: -10,
  },
} as const;

export const ALCHEMY_RECIPES: readonly AlchemyRecipe[] = [
  {
    id: 'brew_healing_pill',
    name: 'Concoct Jade Marrow Pill',
    outputItemId: 'healing_pill',
    outputCount: 1,
    durationTicks: 8,
    spiritStoneCost: 5,
    ingredients: [{ itemId: 'spirit_herb', count: 2 }],
  },
  {
    id: 'brew_stabilization_pill',
    name: 'Concoct Clear Heart Elixir',
    outputItemId: 'stabilization_pill',
    outputCount: 1,
    durationTicks: 12,
    spiritStoneCost: 8,
    ingredients: [
      { itemId: 'spirit_herb', count: 2 },
      { itemId: 'beast_core', count: 1 },
    ],
  },
  {
    id: 'brew_foundation_pill',
    name: 'Concoct Heavenly Foundation Pill',
    outputItemId: 'foundation_pill',
    outputCount: 1,
    durationTicks: 20,
    spiritStoneCost: 25,
    ingredients: [
      { itemId: 'spirit_herb', count: 3 },
      { itemId: 'beast_core', count: 2 },
      { itemId: 'crimson_lotus_petal', count: 1 },
    ],
  },
] as const;
