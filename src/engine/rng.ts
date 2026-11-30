/**
 * Seeded pseudo-random numbers (mulberry32). The same seed always gives the same
 * sequence, so every simulated signal and every lost packet is reproducible.
 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Temperatures are compared in tenths of a degree (sensor resolution 0.1 ℃). */
export const toTenths = (c: number): number => Math.round(c * 10);
export const fromTenths = (n: number): number => n / 10;
