import { nextUint32, normalizeSeed } from '../rng';
import type { MacroAtlas, MacroSiteKind } from './macroAtlas';
import type { NpcTrait } from './npcs';

export type FactionStatus = 'thriving' | 'declining' | 'fallen';
export type SiteScar = 'intact' | 'besieged' | 'ruined';

export interface WorldFaction {
  readonly id: string;
  readonly name: string;
  readonly homeSiteId: string;
  readonly power: number;
  readonly status: FactionStatus;
  readonly relations: Readonly<Record<string, number>>; // [-100, 100]
}

export interface TradeRoute {
  readonly fromSiteId: string;
  readonly toSiteId: string;
  readonly fromMx: number;
  readonly fromMy: number;
  readonly toMx: number;
  readonly toMy: number;
}

export interface HistoricalFigure {
  readonly id: string;
  readonly name: string;
  readonly role: 'rival' | 'mentor' | 'alchemist' | 'scholar' | 'elder';
  readonly factionId: string;
  readonly factionName: string;
  readonly trait: NpcTrait;
  readonly goal: string;
  readonly powerTier: number;
  readonly initialGrudge: number;
  readonly mx: number;
  readonly my: number;
  readonly bornYear: number;
}

export interface HistoryChronicleEntry {
  readonly year: number;
  readonly kind: 'founding' | 'alliance' | 'war' | 'fall' | 'ascension';
  readonly summary: string;
  readonly siteId?: string;
}

export interface WorldHistory {
  readonly worldSeed: number;
  readonly simulatedYears: number;
  readonly factions: readonly WorldFaction[];
  readonly tradeRoutes: readonly TradeRoute[];
  readonly siteScars: Readonly<Record<string, SiteScar>>;
  readonly figures: readonly HistoricalFigure[];
  readonly chronicle: readonly HistoryChronicleEntry[];
}

const FACTION_SITE_KINDS = new Set<MacroSiteKind>([
  'sect',
  'river_stronghold',
  'magus_academy',
  'arcane_city',
  'church',
  'berserker_tribe',
  'port_metropolis',
]);

const FIRST_NAMES = ['Lin', 'Shen', 'Bai', 'Qiu', 'Mo', 'Su', 'Rui', 'Wen', 'An', 'Zhe'] as const;
const LAST_NAMES = ['Yan', 'Chen', 'Gu', 'Lan', 'Huo', 'Ning', 'Luo', 'Pei', 'Song', 'Tang'] as const;
const TRAITS: readonly NpcTrait[] = ['stoic', 'ambitious', 'curious', 'mercantile', 'wary', 'kind'];
const ROLES = ['rival', 'mentor', 'alchemist', 'scholar', 'elder'] as const;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Deterministic upfront historical simulator ("Chronicle of Ages").
 * Runs 10-year epochs over the upfront MacroAtlas to produce living factions,
 * trade routes, scarred/ruined sites, notable figures, and world history
 * BEFORE Turn 1. Derived strictly from worldSeed — never serialized.
 */
export function simulateWorldHistory(atlas: MacroAtlas, years = 240): WorldHistory {
  const simYears = Math.max(20, Math.min(1000, Math.floor(years)));
  let rng = normalizeSeed(atlas.worldSeed ^ 0x7f4a7c15);

  const siteScars: Record<string, SiteScar> = {};
  for (const s of atlas.sites) {
    siteScars[s.id] = 'intact';
  }

  const factionSites = atlas.sites.filter((s) => FACTION_SITE_KINDS.has(s.kind));
  const mutableFactions = factionSites.map((site, i) => ({
    id: `fac_${i}`,
    name: site.name,
    homeSiteId: site.id,
    mx: site.mx,
    my: site.my,
    power: 45 + site.tier * 10,
    status: 'thriving' as FactionStatus,
    relations: {} as Record<string, number>,
  }));

  for (let i = 0; i < mutableFactions.length; i++) {
    for (let j = i + 1; j < mutableFactions.length; j++) {
      let r: number;
      [rng, r] = nextUint32(rng);
      const rel = (r % 121) - 60;
      mutableFactions[i]!.relations[mutableFactions[j]!.id] = rel;
      mutableFactions[j]!.relations[mutableFactions[i]!.id] = rel;
    }
  }

  const chronicle: HistoryChronicleEntry[] = [
    {
      year: 1,
      kind: 'founding',
      summary: `${mutableFactions.length} major powers rose across the Super-Continent.`,
    },
  ];

  // Step through 10-year epochs
  for (let year = 10; year <= simYears; year += 10) {
    if (mutableFactions.length < 2) break;
    let rA: number;
    let rB: number;
    let rEvt: number;
    [rng, rA] = nextUint32(rng);
    [rng, rB] = nextUint32(rng);
    [rng, rEvt] = nextUint32(rng);

    const a = mutableFactions[rA % mutableFactions.length]!;
    let b = mutableFactions[rB % mutableFactions.length]!;
    if (a.id === b.id) {
      b = mutableFactions[(rB + 1) % mutableFactions.length]!;
    }

    const evt = rEvt % 100;
    if (evt < 35 && a.status !== 'fallen' && b.status !== 'fallen') {
      // Diplomacy / alliance warming
      const rel = clamp((a.relations[b.id] ?? 0) + 18, -100, 100);
      a.relations[b.id] = rel;
      b.relations[a.id] = rel;
      a.power = Math.min(200, a.power + 4);
      b.power = Math.min(200, b.power + 4);
      if (rel >= 40 && chronicle.length < 24) {
        chronicle.push({
          year,
          kind: 'alliance',
          summary: `${a.name} and ${b.name} forged a trade compact.`,
          siteId: a.homeSiteId,
        });
      }
    } else if (evt < 68 && a.status !== 'fallen' && b.status !== 'fallen') {
      // Border war — may scar a site
      const rel = clamp((a.relations[b.id] ?? 0) - 24, -100, 100);
      a.relations[b.id] = rel;
      b.relations[a.id] = rel;
      const loser = a.power >= b.power ? b : a;
      const winner = loser === a ? b : a;
      winner.power = Math.min(200, winner.power + 6);
      loser.power = Math.max(0, loser.power - 14);
      if (loser.power < 25) {
        loser.status = 'fallen';
        siteScars[loser.homeSiteId] = 'ruined';
        if (chronicle.length < 24) {
          chronicle.push({
            year,
            kind: 'fall',
            summary: `${loser.name} fell in war against ${winner.name}, leaving scarred ruins.`,
            siteId: loser.homeSiteId,
          });
        }
      } else if (loser.power < 45) {
        loser.status = 'declining';
        siteScars[loser.homeSiteId] = 'besieged';
        if (chronicle.length < 24) {
          chronicle.push({
            year,
            kind: 'war',
            summary: `${winner.name} besieged the outer courts of ${loser.name}.`,
            siteId: loser.homeSiteId,
          });
        }
      }
    } else if (a.status !== 'fallen') {
      // Scholarly or martial ascension
      a.power = Math.min(200, a.power + 3);
      if (chronicle.length < 24 && evt > 88) {
        chronicle.push({
          year,
          kind: 'ascension',
          summary: `An elder of ${a.name} broke through a bottleneck, inspiring disciples.`,
          siteId: a.homeSiteId,
        });
      }
    }
  }

  // Establish trade routes between friendly surviving neighbors
  const tradeRoutes: TradeRoute[] = [];
  for (let i = 0; i < mutableFactions.length; i++) {
    for (let j = i + 1; j < mutableFactions.length; j++) {
      const a = mutableFactions[i]!;
      const b = mutableFactions[j]!;
      if (a.status === 'fallen' || b.status === 'fallen') continue;
      if ((a.relations[b.id] ?? 0) >= 10 || (a.status === 'thriving' && b.status === 'thriving' && tradeRoutes.length < 4)) {
        tradeRoutes.push({
          fromSiteId: a.homeSiteId,
          toSiteId: b.homeSiteId,
          fromMx: a.mx,
          fromMy: a.my,
          toMx: b.mx,
          toMy: b.my,
        });
      }
    }
  }

  // Seed 6 historical figures anchored directly to the simulated factions
  const figures: HistoricalFigure[] = [];
  for (let i = 0; i < Math.min(6, mutableFactions.length); i++) {
    let r1: number;
    let r2: number;
    let r3: number;
    [rng, r1] = nextUint32(rng);
    [rng, r2] = nextUint32(rng);
    [rng, r3] = nextUint32(rng);
    const fac = mutableFactions[i]!;
    const role = ROLES[i % ROLES.length]!;
    const trait = TRAITS[r2 % TRAITS.length]!;
    figures.push({
      id: `npc_hist_${i}`,
      name: `${FIRST_NAMES[r1 % FIRST_NAMES.length]} ${LAST_NAMES[(r1 >>> 4) % LAST_NAMES.length]}`,
      role,
      factionId: fac.id,
      factionName: fac.name,
      trait,
      goal:
        fac.status === 'fallen'
          ? `Reclaim the ruins of ${fac.name}`
          : fac.status === 'declining'
            ? `Steady ${fac.name} through turbulent years`
            : `Advance the standing of ${fac.name}`,
      powerTier: Number(clamp(0.5 + (fac.power / 100) * 2.2, 0.5, 6.0).toFixed(1)),
      initialGrudge: fac.status === 'thriving' ? r3 % 12 : 12 + (r3 % 20),
      mx: fac.mx,
      my: fac.my,
      bornYear: Math.max(1, simYears - (20 + (r2 % 60))),
    });
  }

  return {
    worldSeed: atlas.worldSeed,
    simulatedYears: simYears,
    factions: mutableFactions.map(({ mx: _mx, my: _my, ...rest }) => rest),
    tradeRoutes,
    siteScars,
    figures,
    chronicle,
  };
}
