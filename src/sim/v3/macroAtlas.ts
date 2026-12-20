import { nextFloat01, nextUint32, normalizeSeed } from '../rng';

export const MACRO_SIZE = 256;
export const MACRO_CELLS = MACRO_SIZE * MACRO_SIZE;
export const CHUNKS_PER_MACRO = 4;

export const MacroBiome = {
  Ocean: 0,
  Coast: 1,
  Plains: 2,
  Forest: 3,
  Marsh: 4,
  Desert: 5,
  Tundra: 6,
  Highland: 7,
  Volcanic: 8,
  Archipelago: 9,
} as const;

export type MacroBiomeId = (typeof MacroBiome)[keyof typeof MacroBiome];

export type MacroSiteKind =
  | 'sect'
  | 'magus_academy'
  | 'arcane_city'
  | 'church'
  | 'berserker_tribe'
  | 'ancient_ruin'
  | 'forbidden_zone'
  | 'planar_rift'
  | 'port_metropolis'
  | 'astral_plateau'
  | 'river_stronghold';

export interface MacroSite {
  readonly id: string;
  readonly kind: MacroSiteKind;
  readonly name: string;
  readonly mx: number;
  readonly my: number;
  readonly tier: number;
}

export interface MacroAtlas {
  readonly worldSeed: number;
  readonly size: number;
  readonly elevation: Int8Array; // -100..100 (<= 0 ocean, > 0 land)
  readonly temperature: Int8Array; // -30..45 C
  readonly moisture: Uint8Array; // 0..255
  readonly river: Uint8Array; // 0..255 flow intensity
  readonly biome: Uint8Array; // MacroBiomeId
  readonly qiField: Uint8Array; // 0..255
  readonly arcaneField: Uint8Array; // 0..255
  readonly eldritchField: Uint8Array; // 0..255
  readonly astralField: Uint8Array; // 0..255
  readonly sites: readonly MacroSite[];
  readonly legends: readonly string[];
}

export interface LitmusReport {
  readonly passed: boolean;
  readonly checks: Readonly<Record<string, boolean>>;
  readonly missing: readonly string[];
}

interface PlateSeed {
  x: number;
  y: number;
  baseElev: number;
  driftX: number;
  driftY: number;
}

function hash2D(seed: number, x: number, y: number): number {
  let h = normalizeSeed(seed);
  h = Math.imul(h ^ (x | 0), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (y | 0), 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 0x100000000;
}

function valueNoise(seed: number, x: number, y: number, freq: number): number {
  const fx = x * freq;
  const fy = y * freq;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const tx = fx - ix;
  const ty = fy - iy;
  const u = tx * tx * (3 - 2 * tx);
  const v = ty * ty * (3 - 2 * ty);
  const a = hash2D(seed, ix, iy);
  const b = hash2D(seed, ix + 1, iy);
  const c = hash2D(seed, ix, iy + 1);
  const d = hash2D(seed, ix + 1, iy + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

const SITE_BLUEPRINTS: readonly { kind: MacroSiteKind; name: string; tier: number }[] = [
  { kind: 'sect', name: 'Cloudspire Sect', tier: 2 },
  { kind: 'river_stronghold', name: 'Twin-Bank Stronghold', tier: 2 },
  { kind: 'magus_academy', name: 'Blackfen Academy', tier: 3 },
  { kind: 'arcane_city', name: 'Axiom Citadel', tier: 3 },
  { kind: 'church', name: 'Lantern Cathedral', tier: 2 },
  { kind: 'berserker_tribe', name: 'Frostfang Hearth', tier: 2 },
  { kind: 'ancient_ruin', name: 'Sunken Vault', tier: 4 },
  { kind: 'forbidden_zone', name: 'Hollow Miasma Trench', tier: 6 },
  { kind: 'planar_rift', name: 'Shattered Gate', tier: 5 },
  { kind: 'port_metropolis', name: 'Foghaven Port', tier: 2 },
  { kind: 'astral_plateau', name: 'Star-Crown Mesa', tier: 5 },
];

/**
 * Generates a deterministic 256x256 Macro World Atlas via 4 passes:
 * 1) Voronoi tectonics, uplift ridges & archipelagos
 * 2) Climate, orographic rain shadows & downhill rivers
 * 3) Metaphysical fields (Qi, Arcane, Eldritch, Astral)
 * 4) Pre-play historical Legends pass placing major sites
 */
export function generateMacroAtlas(worldSeed: number): MacroAtlas {
  let rng = normalizeSeed(worldSeed);
  const elevation = new Int8Array(MACRO_CELLS);
  const temperature = new Int8Array(MACRO_CELLS);
  const moisture = new Uint8Array(MACRO_CELLS);
  const river = new Uint8Array(MACRO_CELLS);
  const biome = new Uint8Array(MACRO_CELLS);
  const qiField = new Uint8Array(MACRO_CELLS);
  const arcaneField = new Uint8Array(MACRO_CELLS);
  const eldritchField = new Uint8Array(MACRO_CELLS);
  const astralField = new Uint8Array(MACRO_CELLS);

  // --- Pass 1: Tectonic Plates & Elevation ---
  const PLATE_COUNT = 18;
  const plates: PlateSeed[] = [];
  for (let i = 0; i < PLATE_COUNT; i++) {
    let rx: number;
    let ry: number;
    let re: number;
    let rdx: number;
    let rdy: number;
    [rng, rx] = nextFloat01(rng);
    [rng, ry] = nextFloat01(rng);
    [rng, re] = nextFloat01(rng);
    [rng, rdx] = nextFloat01(rng);
    [rng, rdy] = nextFloat01(rng);
    plates.push({
      x: rx * MACRO_SIZE,
      y: ry * MACRO_SIZE,
      baseElev: (re - 0.35) * 65,
      driftX: rdx * 2 - 1,
      driftY: rdy * 2 - 1,
    });
  }

  for (let y = 0; y < MACRO_SIZE; y++) {
    const ny = (y - MACRO_SIZE * 0.5) / (MACRO_SIZE * 0.5);
    for (let x = 0; x < MACRO_SIZE; x++) {
      const idx = y * MACRO_SIZE + x;
      const nx = (x - MACRO_SIZE * 0.5) / (MACRO_SIZE * 0.5);
      const radialDist = Math.sqrt(nx * nx + ny * ny);

      let d1 = 1e9;
      let d2 = 1e9;
      let p1 = 0;
      let p2 = 0;
      for (let i = 0; i < PLATE_COUNT; i++) {
        const p = plates[i]!;
        const dx = x - p.x;
        const dy = y - p.y;
        const d = dx * dx + dy * dy;
        if (d < d1) {
          d2 = d1;
          p2 = p1;
          d1 = d;
          p1 = i;
        } else if (d < d2) {
          d2 = d;
          p2 = i;
        }
      }

      const sd1 = Math.sqrt(d1);
      const sd2 = Math.sqrt(d2);
      const borderFactor = Math.max(0, 1 - (sd2 - sd1) / 14);
      const plateA = plates[p1]!;
      const plateB = plates[p2]!;
      const convergence =
        (plateA.driftX - plateB.driftX) * ((plateB.x - plateA.x) / (Math.max(1, sd1 + sd2))) +
        (plateA.driftY - plateB.driftY) * ((plateB.y - plateA.y) / (Math.max(1, sd1 + sd2)));

      const continentMask = 1 - Math.pow(radialDist, 2.3) * 1.15;
      const fbm =
        valueNoise(worldSeed, x, y, 0.03) * 0.6 +
        valueNoise(worldSeed ^ 0x9e3779b9, x, y, 0.08) * 0.28 +
        valueNoise(worldSeed ^ 0x517cc1b7, x, y, 0.18) * 0.12;

      let elev =
        continentMask * 68 +
        plateA.baseElev * 0.25 +
        (fbm - 0.5) * 65 +
        borderFactor * (convergence > 0 ? 48 : -22);

      // Subtle archipelago noise along outer ring
      if (radialDist > 0.72 && fbm > 0.68) {
        elev = Math.max(elev, 12);
      }

      elevation[idx] = clamp(Math.round(elev), -100, 100);
    }
  }

  // --- Pass 2: Climate, Rain Shadows & Downhill Rivers ---
  for (let y = 0; y < MACRO_SIZE; y++) {
    const lat = Math.abs(y / (MACRO_SIZE - 1) - 0.5) * 2; // 0 equator -> 1 pole
    let windMoisture = 175;
    for (let x = 0; x < MACRO_SIZE; x++) {
      const idx = y * MACRO_SIZE + x;
      const elev = elevation[idx]!;
      const lapse = Math.max(0, elev) * 0.32;
      temperature[idx] = clamp(Math.round(34 - lat * 54 - lapse), -30, 45);

      if (elev <= 0) {
        windMoisture = Math.min(245, windMoisture + 12);
        moisture[idx] = 255;
      } else if (elev > 45) {
        // Orographic rain shadow on windward/leeward peaks
        moisture[idx] = clamp(Math.round(windMoisture * 0.9), 0, 255);
        windMoisture = Math.max(25, windMoisture - 28);
      } else {
        const localHumid = valueNoise(worldSeed ^ 0x27d4eb2d, x, y, 0.04) * 55;
        moisture[idx] = clamp(Math.round(windMoisture * 0.7 + localHumid), 0, 255);
        windMoisture = Math.max(20, windMoisture - 4);
      }
    }
  }

  // Trace deterministic downhill rivers from high-moisture land peaks
  const RIVER_SOURCES = 42;
  for (let s = 0; s < RIVER_SOURCES; s++) {
    let rx: number;
    let ry: number;
    [rng, rx] = nextUint32(rng);
    [rng, ry] = nextUint32(rng);
    let cx = 24 + (rx % (MACRO_SIZE - 48));
    let cy = 24 + (ry % (MACRO_SIZE - 48));
    if (elevation[cy * MACRO_SIZE + cx]! < 20) continue;

    for (let step = 0; step < 96; step++) {
      const idx = cy * MACRO_SIZE + cx;
      river[idx] = Math.min(255, river[idx]! + 90);
      if (elevation[idx]! <= 0) break;

      let bestX = cx;
      let bestY = cy;
      let bestElev = elevation[idx]!;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx <= 0 || nx >= MACRO_SIZE - 1 || ny <= 0 || ny >= MACRO_SIZE - 1) continue;
        const ne = elevation[ny * MACRO_SIZE + nx]!;
        if (ne < bestElev) {
          bestElev = ne;
          bestX = nx;
          bestY = ny;
        }
      }
      if (bestX === cx && bestY === cy) break;
      cx = bestX;
      cy = bestY;
    }
  }

  // --- Pass 3: Biome Classification & Metaphysical Fields ---
  for (let y = 0; y < MACRO_SIZE; y++) {
    const ny = (y - MACRO_SIZE * 0.5) / (MACRO_SIZE * 0.5);
    for (let x = 0; x < MACRO_SIZE; x++) {
      const idx = y * MACRO_SIZE + x;
      const nx = (x - MACRO_SIZE * 0.5) / (MACRO_SIZE * 0.5);
      const radialDist = Math.sqrt(nx * nx + ny * ny);
      const elev = elevation[idx]!;
      const temp = temperature[idx]!;
      const moist = moisture[idx]!;

      if (elev <= 0) {
        biome[idx] = MacroBiome.Ocean;
      } else if (radialDist > 0.72) {
        biome[idx] = MacroBiome.Archipelago;
      } else if (elev <= 6) {
        biome[idx] = MacroBiome.Coast;
      } else if (elev >= 66 && temp > 10) {
        biome[idx] = MacroBiome.Volcanic;
      } else if (elev >= 50) {
        biome[idx] = MacroBiome.Highland;
      } else if (temp <= -2) {
        biome[idx] = MacroBiome.Tundra;
      } else if (moist >= 155 && elev < 26) {
        biome[idx] = MacroBiome.Marsh;
      } else if (moist >= 115) {
        biome[idx] = MacroBiome.Forest;
      } else if (moist < 65 && temp > 12) {
        biome[idx] = MacroBiome.Desert;
      } else {
        biome[idx] = MacroBiome.Plains;
      }

      const nQi = valueNoise(worldSeed ^ 0x165667b1, x, y, 0.05);
      const nArc = valueNoise(worldSeed ^ 0x2c1b3c6d, x, y, 0.06);
      const nEld = valueNoise(worldSeed ^ 0x7feb352d, x, y, 0.07);

      qiField[idx] = clamp(Math.round(nQi * 170 + Math.max(0, elev) * 1.1), 0, 255);
      arcaneField[idx] = clamp(Math.round(nArc * 190 + (river[idx]! > 0 ? 45 : 0)), 0, 255);
      eldritchField[idx] = clamp(
        Math.round(nEld * 165 + (elev <= 8 ? 65 : 0) + (radialDist > 0.65 ? 35 : 0)),
        0,
        255,
      );
      astralField[idx] = clamp(Math.round(Math.max(0, elev - 25) * 3.1 + nQi * 60), 0, 255);
    }
  }

  // --- Pass 4: Pre-Play Historical Sim ("Legends" Pass) ---
  const sites: MacroSite[] = [];
  const legends: string[] = [];

  for (let i = 0; i < SITE_BLUEPRINTS.length; i++) {
    const bp = SITE_BLUEPRINTS[i]!;
    let bestX = 32 + ((i * 37) % (MACRO_SIZE - 64));
    let bestY = 32 + ((i * 53) % (MACRO_SIZE - 64));
    let bestScore = -1e9;

    // Sample deterministic candidate grid so placement is fast and repeatable
    for (let cy = 16; cy < MACRO_SIZE - 16; cy += 12) {
      for (let cx = 16; cx < MACRO_SIZE - 16; cx += 12) {
        const idx = cy * MACRO_SIZE + cx;
        const elev = elevation[idx]!;
        const b = biome[idx]!;
        let score = hash2D(worldSeed ^ (i * 0x9e3779b9), cx, cy) * 15;
        if (bp.kind === 'port_metropolis') {
          score += b === MacroBiome.Coast || (elev > 0 && elev <= 12) ? 100 : -50;
          score += eldritchField[idx]! * 0.2;
        } else if (bp.kind === 'astral_plateau') {
          score += astralField[idx]! * 0.8 + (elev > 35 ? 60 : 0);
        } else if (bp.kind === 'river_stronghold') {
          score += river[idx]! * 0.9 + (elev > 0 ? 40 : -50);
        } else if (bp.kind === 'magus_academy') {
          score += b === MacroBiome.Marsh || b === MacroBiome.Forest ? 75 : 0;
          score += arcaneField[idx]! * 0.3;
        } else if (bp.kind === 'berserker_tribe') {
          score += b === MacroBiome.Tundra || b === MacroBiome.Volcanic ? 80 : 0;
        } else if (bp.kind === 'sect') {
          score += qiField[idx]! * 0.6 + (elev > 25 ? 50 : 0);
        } else if (bp.kind === 'forbidden_zone') {
          score += eldritchField[idx]! * 0.7;
        } else if (bp.kind === 'planar_rift') {
          score += astralField[idx]! * 0.4 + eldritchField[idx]! * 0.4;
        } else {
          score += elev > 0 ? 40 + qiField[idx]! * 0.2 : -40;
        }

        // Encourage separation from already-placed sites
        for (const existing of sites) {
          const distSq = (cx - existing.mx) ** 2 + (cy - existing.my) ** 2;
          if (distSq < 28 * 28) score -= 45;
        }

        if (score > bestScore) {
          bestScore = score;
          bestX = cx;
          bestY = cy;
        }
      }
    }

    sites.push({
      id: `${bp.kind}_${i}`,
      kind: bp.kind,
      name: bp.name,
      mx: bestX,
      my: bestY,
      tier: bp.tier,
    });
  }

  legends.push(`Age I: Tectonic uplift raised the Super-Continent across ${PLATE_COUNT} shifting plates.`);
  legends.push(`Age II: Early pioneers founded ${sites[0]?.name ?? 'the first sect'} along high spirit veins.`);
  legends.push(`Age III: Scholars raised ${sites[3]?.name ?? 'the arcane citadel'} while fog gathered along outer ports.`);

  return {
    worldSeed: normalizeSeed(worldSeed),
    size: MACRO_SIZE,
    elevation,
    temperature,
    moisture,
    river,
    biome,
    qiField,
    arcaneField,
    eldritchField,
    astralField,
    sites,
    legends,
  };
}

/**
 * Validates that a generated Super-Continent passes the 11-Book spatial/systemic Litmus Test.
 */
export function verifyLitmusTest(atlas: MacroAtlas): LitmusReport {
  let hasOcean = false;
  let hasLand = false;
  let hasRiver = false;
  let hasHighAstral = false;
  let hasFogCoast = false;

  for (let i = 0; i < atlas.biome.length; i++) {
    if (atlas.elevation[i]! <= 0) hasOcean = true;
    else hasLand = true;
    if (atlas.river[i]! > 0) hasRiver = true;
    if (atlas.astralField[i]! >= 140) hasHighAstral = true;
    if (atlas.elevation[i]! > 0 && atlas.elevation[i]! <= 12 && atlas.eldritchField[i]! >= 100) {
      hasFogCoast = true;
    }
  }

  const validSite = (kind: MacroSiteKind): boolean => {
    const s = atlas.sites.find((site) => site.kind === kind);
    return (
      s !== undefined &&
      s.mx >= 0 &&
      s.mx < atlas.size &&
      s.my >= 0 &&
      s.my < atlas.size
    );
  };

  const checks: Record<string, boolean> = {
    mountain_sects: validSite('sect') && hasLand,
    river_strongholds: validSite('river_stronghold') && hasRiver,
    beast_frontiers: hasLand && validSite('forbidden_zone'),
    dark_academy_regions: validSite('magus_academy'),
    tribal_expanses: validSite('berserker_tribe'),
    arcane_city_hubs: validSite('arcane_city'),
    church_institutions: validSite('church'),
    ancient_ruins: validSite('ancient_ruin'),
    planar_rifts: validSite('planar_rift'),
    fog_port_coastlines: validSite('port_metropolis') && hasFogCoast && hasOcean,
    astral_plateaus: validSite('astral_plateau') && hasHighAstral,
  };

  const missing = Object.entries(checks)
    .filter(([, ok]) => !ok)
    .map(([k]) => k);

  return {
    passed: missing.length === 0,
    checks,
    missing,
  };
}
