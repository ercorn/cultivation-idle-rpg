export interface EnemyDef {
  readonly id: string;
  readonly name: string;
  readonly hp: number;
  readonly atk: number;
  readonly def: number;
  readonly speed: number;
  readonly spiritStones: number;
  readonly comprehensionReward: number;
  readonly lootItemId: string;
  readonly isBoss: boolean;
}

export interface SecretRealmDef {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly recommendedRealmIndex: number;
  readonly entryStoneCost: number;
  readonly enemyPool: readonly string[];
  readonly bossId: string;
  readonly gongfaRewardId: string | null;
  readonly bonusGongfaRewardId?: string | null;
}

export const ENEMIES_TABLE: Readonly<Record<string, EnemyDef>> = {
  mist_wolf: {
    id: 'mist_wolf',
    name: 'Mist-Fang Wolf',
    hp: 65,
    atk: 11,
    def: 2,
    speed: 11,
    spiritStones: 8,
    comprehensionReward: 4,
    lootItemId: 'beast_core',
    isBoss: false,
  },
  jade_serpent: {
    id: 'jade_serpent',
    name: 'Jade Scale Viper',
    hp: 80,
    atk: 14,
    def: 3,
    speed: 13,
    spiritStones: 10,
    comprehensionReward: 5,
    lootItemId: 'spirit_herb',
    isBoss: false,
  },
  valley_patriarch_puppet: {
    id: 'valley_patriarch_puppet',
    name: 'Ancient Mist Guardian',
    hp: 175,
    atk: 21,
    def: 6,
    speed: 14,
    spiritStones: 35,
    comprehensionReward: 15,
    lootItemId: 'beast_core',
    isBoss: true,
  },
  ember_ape: {
    id: 'ember_ape',
    name: 'Cinderback Ape',
    hp: 260,
    atk: 34,
    def: 10,
    speed: 17,
    spiritStones: 22,
    comprehensionReward: 10,
    lootItemId: 'beast_core',
    isBoss: false,
  },
  flame_wraith: {
    id: 'flame_wraith',
    name: 'Crimson Gorge Wraith',
    hp: 230,
    atk: 40,
    def: 8,
    speed: 22,
    spiritStones: 26,
    comprehensionReward: 12,
    lootItemId: 'crimson_lotus_petal',
    isBoss: false,
  },
  gorge_sovereign: {
    id: 'gorge_sovereign',
    name: 'Blazing Lotus Sovereign',
    hp: 520,
    atk: 54,
    def: 16,
    speed: 21,
    spiritStones: 85,
    comprehensionReward: 32,
    lootItemId: 'crimson_lotus_petal',
    isBoss: true,
  },
} as const;

export const SECRET_REALMS: Readonly<Record<string, SecretRealmDef>> = {
  whispering_mist_valley: {
    id: 'whispering_mist_valley',
    name: 'Whispering Mist Valley',
    description: 'An outer-sect spirit valley veiled in fog. Ideal for Mortal and Qi Condensation cultivators.',
    recommendedRealmIndex: 1,
    entryStoneCost: 0,
    enemyPool: ['mist_wolf', 'jade_serpent'],
    bossId: 'valley_patriarch_puppet',
    gongfaRewardId: 'taiji_yinyang_circulation',
  },
  crimson_gorge: {
    id: 'crimson_gorge',
    name: 'Crimson Lotus Gorge',
    description: 'A scorched rift rich in Crimson Lotuses and Foundation-tier beasts.',
    recommendedRealmIndex: 2,
    entryStoneCost: 15,
    enemyPool: ['ember_ape', 'flame_wraith'],
    bossId: 'gorge_sovereign',
    gongfaRewardId: 'crimson_flame_lotus',
    bonusGongfaRewardId: 'starlight_body_mantra',
  },
} as const;
