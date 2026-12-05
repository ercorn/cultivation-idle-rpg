export interface GongfaSkill {
  readonly id: string;
  readonly name: string;
  readonly qiCost: number;
  readonly cooldownTurns: number;
  readonly powerMultiplier: number;
  readonly instabilityDelta: number;
  readonly description: string;
}

export interface GongfaDef {
  readonly id: string;
  readonly name: string;
  readonly qiMultiplier: number;
  readonly comprehensionMultiplier: number;
  readonly minRealmIndex: number;
  readonly skill: GongfaSkill;
  readonly lore: string;
}

export const GONGFA_TABLE: Readonly<Record<string, GongfaDef>> = {
  longevity_qi_art: {
    id: 'longevity_qi_art',
    name: 'Longevity Qi Breathing Art',
    qiMultiplier: 1.15,
    comprehensionMultiplier: 1.05,
    minRealmIndex: 0,
    skill: {
      id: 'azure_palm',
      name: 'Azure Breathing Palm',
      qiCost: 15,
      cooldownTurns: 2,
      powerMultiplier: 1.6,
      instabilityDelta: -2,
      description: 'Channel steady Qi into a palm strike that also calms minor turmoil.',
    },
    lore: 'An orthodox starter breathing scripture prized for steady foundation building.',
  },
  crimson_flame_lotus: {
    id: 'crimson_flame_lotus',
    name: 'Crimson Flame Lotus Scripture',
    qiMultiplier: 1.35,
    comprehensionMultiplier: 1.0,
    minRealmIndex: 1,
    skill: {
      id: 'lotus_flare',
      name: 'Crimson Lotus Flare',
      qiCost: 28,
      cooldownTurns: 3,
      powerMultiplier: 2.35,
      instabilityDelta: 3,
      description: 'Unleash scorching lotus fire for heavy damage at a slight cost to stability.',
    },
    lore: 'Aggressive fire-path scripture; rapid Qi surges carry faint backlash.',
  },
  taiji_yinyang_circulation: {
    id: 'taiji_yinyang_circulation',
    name: 'Taiji Yin-Yang Circulation',
    qiMultiplier: 1.1,
    comprehensionMultiplier: 1.4,
    minRealmIndex: 1,
    skill: {
      id: 'yin_yang_seal',
      name: 'Yin-Yang Reversal Seal',
      qiCost: 22,
      cooldownTurns: 3,
      powerMultiplier: 1.85,
      instabilityDelta: -5,
      description: 'Harmonize opposing flows to strike cleanly and purge instability.',
    },
    lore: 'Scholars and arcanists favor this balanced circulation to deepen Dao insight.',
  },
  starlight_body_mantra: {
    id: 'starlight_body_mantra',
    name: 'Starlight Body Mantra',
    qiMultiplier: 1.25,
    comprehensionMultiplier: 1.25,
    minRealmIndex: 2,
    skill: {
      id: 'astral_meteor_fist',
      name: 'Astral Meteor Fist',
      qiCost: 40,
      cooldownTurns: 3,
      powerMultiplier: 2.75,
      instabilityDelta: 0,
      description: 'Draw faint starlight onto your fist for devastating Core-shaking impact.',
    },
    lore: 'Fragmentary astral scripture bridging mortal flesh and heavenly constellations.',
  },
} as const;
