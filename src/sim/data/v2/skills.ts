export type ProtoSkillId =
  | 'walking'
  | 'unarmed'
  | 'blade'
  | 'foraging'
  | 'famine'
  | 'rain_endurance'
  | 'cold_endurance'
  | 'observation';

export interface ProtoSkillDef {
  readonly id: ProtoSkillId;
  readonly name: string;
  readonly description: string;
  readonly baseXpToNext: number;
  readonly perkPerRank: string;
}

export const PROTO_SKILLS: Readonly<Record<ProtoSkillId, ProtoSkillDef>> = {
  walking: {
    id: 'walking',
    name: 'Long March',
    description: 'Leveled by traversing tiles across the wilds.',
    baseXpToNext: 20,
    perkPerRank: '-2% Stamina cost per step',
  },
  unarmed: {
    id: 'unarmed',
    name: 'Mortal Fist',
    description: 'Leveled by bare-handed strikes and shoves.',
    baseXpToNext: 15,
    perkPerRank: '+1 Unarmed ATK',
  },
  blade: {
    id: 'blade',
    name: 'Blade Intent',
    description: 'Leveled by attacking with bladed weapons.',
    baseXpToNext: 18,
    perkPerRank: '+1 Weapon ATK',
  },
  foraging: {
    id: 'foraging',
    name: 'Wildcraft',
    description: 'Leveled by gathering herbs, fruit, and materials.',
    baseXpToNext: 12,
    perkPerRank: '+5% forage yield',
  },
  famine: {
    id: 'famine',
    name: 'Famine Endurance',
    description: 'Leveled by acting while hungry or low on stamina.',
    baseXpToNext: 16,
    perkPerRank: '+4% minimum eff% floor',
  },
  rain_endurance: {
    id: 'rain_endurance',
    name: 'Storm Body',
    description: 'Leveled by enduring rain and wet tiles.',
    baseXpToNext: 16,
    perkPerRank: '+3% shock/wet resilience',
  },
  cold_endurance: {
    id: 'cold_endurance',
    name: 'Frost Endurance',
    description: 'Leveled by braving cold weather and frost.',
    baseXpToNext: 16,
    perkPerRank: '-5% cold stamina drain',
  },
  observation: {
    id: 'observation',
    name: 'Spirit Sight',
    description: 'Leveled by inspecting entities, ruins, and anomalies.',
    baseXpToNext: 14,
    perkPerRank: '+1 Sight / Comprehension gain',
  },
} as const;

export type CampPracticeId =
  | 'rest'
  | 'forage'
  | 'qi_breathing'
  | 'body_tempering'
  | 'alchemy'
  | 'digest';

export interface CampPracticeDef {
  readonly id: CampPracticeId;
  readonly name: string;
  readonly starter: boolean;
  readonly description: string;
}

export const PRACTICE_DEFS: Readonly<Record<CampPracticeId, CampPracticeDef>> = {
  rest: {
    id: 'rest',
    name: 'Rest at Camp',
    starter: true,
    description: 'Recover HP, Stamina, and calm minor Instability while watching the world.',
  },
  forage: {
    id: 'forage',
    name: 'Forage Perimeter',
    starter: true,
    description: 'Gather wild fruit, herbs, and tinder around your Sanctuary.',
  },
  qi_breathing: {
    id: 'qi_breathing',
    name: 'Qi Breathing',
    starter: false,
    description: 'Discovered scripture practice: draw ambient Qi into your dantian.',
  },
  body_tempering: {
    id: 'body_tempering',
    name: 'Body Tempering',
    starter: false,
    description: 'Discovered Undying Codex practice: refine flesh, bones, and blood.',
  },
  alchemy: {
    id: 'alchemy',
    name: 'Concoct Elixirs',
    starter: false,
    description: 'Discovered furnace art: refine herbs and cores into pills.',
  },
  digest: {
    id: 'digest',
    name: 'Digest & Contemplate',
    starter: false,
    description: 'Stabilize Residual Will and convert observations into Comprehension.',
  },
} as const;
