export const TerrainId = {
  Grass: 0,
  Dirt: 1,
  StoneWall: 2,
  Water: 3,
  Tree: 4,
  SpiritVein: 5,
  RuinFloor: 6,
  Altar: 7,
  CampArray: 8,
} as const;

export type TerrainIdValue = (typeof TerrainId)[keyof typeof TerrainId];

export const SurfaceId = {
  None: 0,
  Fire: 1,
  OilMiasma: 2,
  SpiritWater: 3,
  Frost: 4,
  LightningField: 5,
  BloodPool: 6,
  MistFog: 7,
} as const;

export type SurfaceIdValue = (typeof SurfaceId)[keyof typeof SurfaceId];

export interface SurfaceReactionRule {
  readonly existing: SurfaceIdValue;
  readonly incoming: SurfaceIdValue;
  readonly resultSurface: SurfaceIdValue;
  readonly resultTtl: number;
  readonly burstDamage: number;
  readonly propagateKind: 'none' | 'wet_chain' | 'oil_detonation';
  readonly label: string;
}

export const SURFACE_REACTIONS: readonly SurfaceReactionRule[] = [
  {
    existing: SurfaceId.OilMiasma,
    incoming: SurfaceId.Fire,
    resultSurface: SurfaceId.Fire,
    resultTtl: 4,
    burstDamage: 24,
    propagateKind: 'oil_detonation',
    label: 'Miasma Detonation',
  },
  {
    existing: SurfaceId.Fire,
    incoming: SurfaceId.OilMiasma,
    resultSurface: SurfaceId.Fire,
    resultTtl: 4,
    burstDamage: 24,
    propagateKind: 'oil_detonation',
    label: 'Miasma Detonation',
  },
  {
    existing: SurfaceId.SpiritWater,
    incoming: SurfaceId.LightningField,
    resultSurface: SurfaceId.LightningField,
    resultTtl: 2,
    burstDamage: 18,
    propagateKind: 'wet_chain',
    label: 'Conductive Chain Shock',
  },
  {
    existing: SurfaceId.Fire,
    incoming: SurfaceId.Frost,
    resultSurface: SurfaceId.MistFog,
    resultTtl: 5,
    burstDamage: 0,
    propagateKind: 'none',
    label: 'Steam Cloud',
  },
  {
    existing: SurfaceId.Frost,
    incoming: SurfaceId.Fire,
    resultSurface: SurfaceId.MistFog,
    resultTtl: 5,
    burstDamage: 0,
    propagateKind: 'none',
    label: 'Steam Cloud',
  },
  {
    existing: SurfaceId.SpiritWater,
    incoming: SurfaceId.Frost,
    resultSurface: SurfaceId.Frost,
    resultTtl: 6,
    burstDamage: 0,
    propagateKind: 'none',
    label: 'Flash Freeze',
  },
] as const;

export function isTerrainWalkable(terrain: number): boolean {
  return terrain !== TerrainId.StoneWall && terrain !== TerrainId.Tree;
}

export function isTerrainOpaque(terrain: number): boolean {
  return terrain === TerrainId.StoneWall || terrain === TerrainId.Tree;
}
