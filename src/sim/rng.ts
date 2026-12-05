const FALLBACK_SEED = 0x9e3779b9;

export function normalizeSeed(seed: number): number {
  const uint = seed >>> 0;
  return uint === 0 ? FALLBACK_SEED : uint;
}

export function nextUint32(rngState: number): [number, number] {
  let x = normalizeSeed(rngState);
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  const next = (x >>> 0) === 0 ? FALLBACK_SEED : x >>> 0;
  return [next, next];
}

export function nextFloat01(rngState: number): [number, number] {
  const [next, value] = nextUint32(rngState);
  return [next, value / 0x100000000];
}
