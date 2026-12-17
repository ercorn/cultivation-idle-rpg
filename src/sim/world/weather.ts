import { nextUint32 } from '../rng';

export type WeatherKind = 'Clear' | 'Overcast' | 'Rain' | 'Fog' | 'Frost' | 'Heatwave';

export interface WorldAnomaly {
  kind: string;
  epicenterWx: number;
  epicenterWy: number;
  radiusTiles: number;
  ttlHours: number;
}

export interface WeatherState {
  temperatureC: number;
  moisture: number;
  windDx: -1 | 0 | 1;
  windDy: -1 | 0 | 1;
  kind: WeatherKind;
  activeAnomaly: WorldAnomaly | null;
}

export function deriveWeatherKind(temperatureC: number, moisture: number): WeatherKind {
  if (temperatureC <= 1) return 'Frost';
  if (temperatureC >= 33 && moisture < 40) return 'Heatwave';
  if (moisture >= 76) return 'Rain';
  if (moisture >= 60 && temperatureC <= 16) return 'Fog';
  if (moisture >= 48) return 'Overcast';
  return 'Clear';
}

export function createInitialWeather(): WeatherState {
  return {
    temperatureC: 19,
    moisture: 38,
    windDx: 1,
    windDy: 0,
    kind: 'Clear',
    activeAnomaly: null,
  };
}

export function stepWeather(
  weather: WeatherState,
  rngState: number,
): { weather: WeatherState; nextRng: number } {
  let rng = rngState;
  let r1: number;
  let r2: number;
  let r3: number;

  [rng, r1] = nextUint32(rng);
  [rng, r2] = nextUint32(rng);
  [rng, r3] = nextUint32(rng);

  const dTemp = (r1 % 5) - 2; // -2..+2
  const dMoist = (r2 % 15) - 7; // -7..+7

  const nextTemp = Math.max(-10, Math.min(38, weather.temperatureC + dTemp));
  const nextMoist = Math.max(0, Math.min(100, weather.moisture + dMoist));
  const windDirs: readonly (-1 | 0 | 1)[] = [-1, 0, 1];
  const windDx = r3 % 5 === 0 ? windDirs[(r3 >>> 3) % 3]! : weather.windDx;
  const windDy = r3 % 7 === 0 ? windDirs[(r3 >>> 5) % 3]! : weather.windDy;

  let nextAnomaly = weather.activeAnomaly;
  if (nextAnomaly) {
    const ttl = nextAnomaly.ttlHours - 1;
    nextAnomaly = ttl > 0 ? { ...nextAnomaly, ttlHours: ttl } : null;
  }

  return {
    weather: {
      temperatureC: nextTemp,
      moisture: nextMoist,
      windDx,
      windDy,
      kind: deriveWeatherKind(nextTemp, nextMoist),
      activeAnomaly: nextAnomaly,
    },
    nextRng: rng,
  };
}
