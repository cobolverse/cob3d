// Statistics for the benchmark: medians, spreads, and 95% confidence intervals
// worked out by resampling (a bootstrap), so nothing assumes frame times are
// normally distributed, which they never are. The resampling is seeded, so the
// same samples always give the same interval.

/** A small seeded random number generator (mulberry32). */
export function seeded(seed = 1) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const sorted = a => Float64Array.from(a).sort();
/** The q quantile (0 to 1) of sorted numbers, between neighbours. */
export function quantile(s, q) {
  if (!s.length) return NaN;
  const at = (s.length - 1) * q, lo = Math.floor(at), hi = Math.ceil(at);
  return s[lo] + (s[hi] - s[lo]) * (at - lo);
}
export const median = a => quantile(sorted(a), 0.5);

/** The median of `samples`, resampled `rounds` times: its 95% interval. */
export function medianInterval(samples, { rounds = 2000, seed = 7 } = {}) {
  const n = samples.length;
  if (n < 2) return [samples[0] ?? NaN, samples[0] ?? NaN];
  const rand = seeded(seed), got = new Float64Array(rounds), pick = new Float64Array(n);
  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < n; i++) pick[i] = samples[(rand() * n) | 0];
    got[r] = quantile(pick.sort(), 0.5);
  }
  got.sort();
  return [quantile(got, 0.025), quantile(got, 0.975)];
}

/** Everything the results page shows about one set of samples. */
export function summarize(samples) {
  const s = sorted(samples.filter(Number.isFinite)), n = s.length;
  if (!n) return null;
  const mean = s.reduce((a, b) => a + b, 0) / n, sd = Math.sqrt(s.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, n - 1));
  return { n, median: quantile(s, 0.5), mean, sd, min: s[0], p10: quantile(s, 0.1), p90: quantile(s, 0.9), max: s[n - 1], ci: medianInterval(Array.from(s)) };
}

/** How many times as long `a` takes as `b`, the ratio of their medians, with a 95% interval from
 *  resampling each on its own. Above 1, a is slower. */
export function ratio(a, b, { rounds = 2000, seed = 11 } = {}) {
  a = a.filter(Number.isFinite); b = b.filter(Number.isFinite);
  if (!a.length || !b.length) return null;
  const rand = seeded(seed), got = new Float64Array(rounds), pa = new Float64Array(a.length), pb = new Float64Array(b.length);
  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < a.length; i++) pa[i] = a[(rand() * a.length) | 0];
    for (let i = 0; i < b.length; i++) pb[i] = b[(rand() * b.length) | 0];
    got[r] = quantile(pa.sort(), 0.5) / quantile(pb.sort(), 0.5);
  }
  got.sort();
  return { value: median(a) / median(b), ci: [quantile(got, 0.025), quantile(got, 0.975)] };
}

/** Did `now` get slower than `before` (two ratios), by more than `tolerance`, with intervals that don't overlap? */
export function regressed(now, before, tolerance = 0.25) {
  if (!now || !before) return false;
  return now.value > before.value * (1 + tolerance) && now.ci[0] > before.ci[1];
}
