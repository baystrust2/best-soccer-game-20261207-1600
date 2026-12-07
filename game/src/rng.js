// A tiny seeded random source, so a staged screenshot scene plays out the
// same way every time it is rendered. The live game seeds from the clock;
// the screenshot stager passes a fixed seed.

// mulberry32: small, fast, and good enough for bounce and crowd variation.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function range(rng, min, max) {
  return min + rng() * (max - min);
}

export function pick(rng, list) {
  return list[Math.floor(rng() * list.length)];
}

// A bell-ish spread around zero, used for shot error and deflections.
export function gaussian(rng) {
  return (rng() + rng() + rng() - 1.5) / 1.5;
}
