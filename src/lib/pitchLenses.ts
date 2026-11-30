/**
 * Three ways of reading the pitch of one audio frame, and what to do when they disagree. Ported from
 * representation-fragility-lab (src/framework/disagreement.py and src/core/generic.py): same thresholds, same rules.
 *
 *   stft      harmonic summation on the magnitude spectrum
 *   acf       first strong peak of the normalised autocorrelation
 *   cepstrum  strongest peak of the real cepstrum
 *
 * Every reading is a pitch in Hz (0 = none) and a confidence from 0 to 1. A lens under TRUST is blind and has no
 * vote. Two lenses agree when they are less than AGREE_CENTS apart. The consensus needs at least two trusted lenses
 * that agree; otherwise it abstains.
 */

export const LENSES = ['stft', 'acf', 'cepstrum'] as const;
export type LensName = (typeof LENSES)[number];
export interface Reading { f0: number; confidence: number }
export type Readings = Record<LensName, Reading>;

export interface Pair {
  a: LensName; b: LensName;
  /** Distance in cents; null when one of them found no pitch. */
  cents: number | null;
  agree: boolean;
  /** Whole octaves apart (within AGREE_CENTS). */
  octave: boolean;
  /** 0 = same pitch and confidence, 1 = as different as it gets. */
  score: number;
}

export interface Comparison {
  readings: Readings;
  pairs: Pair[];
  /** Mean pair score. */
  disagreement: number;
  outlier: LensName | null;
  /** Hz, or null when it abstains. */
  consensus: number | null;
  from: LensName[];
}

export const FMIN = 80;
export const FMAX = 1000;
export const FRAME = 2048;
export const TRUST = 0.5;
export const AGREE_CENTS = 50;
const OUTLIER_MARGIN = 0.1;
const SILENCE_RMS = 1e-8;
const NONE: Reading = { f0: 0, confidence: 0 };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** In-place radix-2 FFT. `re` and `im` have the same power-of-two length. */
export function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const step = (-2 * Math.PI) / len;
    for (let k = 0; k < half; k++) {
      const wr = Math.cos(step * k);
      const wi = Math.sin(step * k);
      for (let i = k; i < n; i += len) {
        const j = i + half;
        const xr = re[j] * wr - im[j] * wi;
        const xi = re[j] * wi + im[j] * wr;
        re[j] = re[i] - xr;
        im[j] = im[i] - xi;
        re[i] += xr;
        im[i] += xi;
      }
    }
  }
}

const nextPow2 = (n: number) => 1 << Math.max(0, Math.ceil(Math.log2(Math.max(n, 1))));

/** Peak position between samples, from a parabola through three points. */
function refine(v: ArrayLike<number>, i: number): number {
  if (i <= 0 || i >= v.length - 1) return i;
  const denom = v[i - 1] - 2 * v[i] + v[i + 1];
  if (Math.abs(denom) < 1e-12) return i;
  return i + clamp((0.5 * (v[i - 1] - v[i + 1])) / denom, -0.5, 0.5);
}

function argmax(v: ArrayLike<number>): number {
  let best = 0;
  for (let i = 1; i < v.length; i++) if (v[i] > v[best]) best = i;
  return best;
}

function median(v: ArrayLike<number>): number {
  const s = Float64Array.from(v as ArrayLike<number>).sort();
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : 0.5 * (s[m - 1] + s[m]);
}

/** Magnitudes of the Hann-windowed frame, bins 0 to nFft / 2. */
function magnitudes(frame: ArrayLike<number>): { mag: Float64Array; nFft: number } {
  const n = frame.length;
  const nFft = Math.max(4096, nextPow2(n));
  const re = new Float64Array(nFft);
  const im = new Float64Array(nFft);
  for (let i = 0; i < n; i++) re[i] = frame[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)));
  fft(re, im);
  const mag = new Float64Array(nFft / 2 + 1);
  for (let i = 0; i < mag.length; i++) mag[i] = Math.hypot(re[i], im[i]);
  return { mag, nFft };
}

function readStft(mag: Float64Array, nFft: number, n: number, sr: number): Reading {
  const binHz = sr / nFft;
  const fLim = Math.min(5000, 0.45 * sr);
  const inBand = (i: number) => i * binHz >= 0.5 * FMIN && i * binHz <= fLim;
  let peak = 0;
  for (let i = 0; i < mag.length; i++) if (inBand(i) && mag[i] > peak) peak = mag[i];
  if (peak <= 0) return NONE;

  // Weighted harmonic summation on a 25-cent grid.
  const at = (hz: number) => {
    const p = Math.min(hz / binHz, mag.length - 1);
    const i = Math.min(Math.floor(p), mag.length - 2);
    return mag[i] + (mag[i + 1] - mag[i]) * (p - i);
  };
  const count = Math.ceil(Math.log2(FMAX / FMIN) * 48 + 1);
  const salience = new Float64Array(count);
  for (let c = 0; c < count; c++) {
    const f0 = FMIN * 2 ** (c / 48);
    for (let k = 1; k * f0 <= fLim; k++) salience[c] += at(k * f0) / k;
  }
  const f0 = FMIN * 2 ** (refine(salience, argmax(salience)) / 48);

  // Confidence: energy on the harmonics of f0 compared with what a flat spectrum would put there.
  const tol = (2 * sr) / n;
  const harmonics = Math.floor(fLim / f0);
  let onComb = 0, total = 0, combBins = 0, bandBins = 0;
  for (let i = 0; i < mag.length; i++) {
    if (!inBand(i)) continue;
    const hz = i * binHz;
    const e = mag[i] * mag[i];
    total += e;
    bandBins++;
    const k = clamp(Math.round(hz / f0), 1, harmonics);
    if (harmonics >= 1 && Math.abs(hz - k * f0) <= tol) { onComb += e; combBins++; }
  }
  if (total <= 0 || !bandBins) return NONE;
  const expected = combBins / bandBins;
  return { f0, confidence: clamp((onComb / total - expected) / (1 - expected + 1e-12), 0, 1) };
}

function readAcf(frame: ArrayLike<number>, sr: number): Reading {
  const n = frame.length;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += frame[i] / n;
  const size = nextPow2(2 * n);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let i = 0; i < n; i++) re[i] = frame[i] - mean;
  fft(re, im);
  for (let i = 0; i < size; i++) { re[i] = re[i] * re[i] + im[i] * im[i]; im[i] = 0; }
  fft(re, im); // the power spectrum is even, so a forward FFT is the inverse up to the scale, which cancels below
  if (re[0] <= 0) return NONE;

  const lagMin = Math.max(2, Math.floor(sr / FMAX));
  const lagMax = Math.min(Math.ceil(sr / FMIN), Math.floor(n / 2));
  if (lagMax <= lagMin + 2) return NONE;
  const seg = new Float64Array(lagMax - lagMin + 1);
  for (let i = 0; i < seg.length; i++) seg[i] = (re[lagMin + i] * n) / (n - lagMin - i) / re[0];

  let idx = -1, top = -Infinity;
  const peaks: number[] = [];
  for (let i = 1; i < seg.length - 1; i++) {
    if (seg[i] >= seg[i - 1] && seg[i] >= seg[i + 1]) { peaks.push(i); if (seg[i] > top) top = seg[i]; }
  }
  if (!peaks.length) idx = argmax(seg);
  // The first peak close to the strongest one: avoids picking twice the period.
  else idx = top > 0 ? peaks.find(i => seg[i] >= 0.9 * top)! : peaks[0];
  return { f0: sr / (lagMin + refine(seg, idx)), confidence: clamp(seg[idx], 0, 1) };
}

function readCepstrum(mag: Float64Array, nFft: number, n: number, sr: number): Reading {
  let peak = 0;
  for (let i = 0; i < mag.length; i++) if (mag[i] > peak) peak = mag[i];
  if (peak <= 0) return NONE;
  const re = new Float64Array(nFft);
  const im = new Float64Array(nFft);
  for (let i = 0; i < mag.length; i++) {
    re[i] = Math.log(mag[i] + 1e-6 * peak);
    if (i > 0 && i < nFft / 2) re[nFft - i] = re[i];
  }
  fft(re, im);

  const qMin = Math.max(2, Math.floor(sr / FMAX));
  const qMax = Math.min(Math.ceil(sr / FMIN), Math.floor(n / 2));
  if (qMax <= qMin + 2) return NONE;
  const seg = re.slice(qMin, qMax + 1);
  for (let i = 0; i < seg.length; i++) seg[i] /= nFft;
  const idx = argmax(seg);
  const med = median(seg);
  const mad = 1.4826 * median(seg.map(v => Math.abs(v - med))) + 1e-12;
  // z around 3 is what noise reaches; 10 is a clear peak.
  return { f0: sr / (qMin + refine(seg, idx)), confidence: clamp(((seg[idx] - med) / mad - 3) / 7, 0, 1) };
}

export function readLenses(frame: ArrayLike<number>, sr: number): Readings {
  const n = frame.length;
  let energy = 0;
  for (let i = 0; i < n; i++) energy += (frame[i] * frame[i]) / n;
  if (Math.sqrt(energy) < SILENCE_RMS) return { stft: NONE, acf: NONE, cepstrum: NONE };
  const { mag, nFft } = magnitudes(frame);
  return {
    stft: readStft(mag, nFft, n, sr),
    acf: readAcf(frame, sr),
    cepstrum: readCepstrum(mag, nFft, n, sr),
  };
}

export const centsBetween = (a: number, b: number) => 1200 * Math.abs(Math.log2(a / b));

function comparePair(a: LensName, b: LensName, r: Readings): Pair {
  const x = r[a], y = r[b];
  const gap = Math.abs(x.confidence - y.confidence);
  if (!x.f0 || !y.f0) {
    const distance = x.f0 || y.f0 ? 1 : 0;
    return { a, b, cents: null, agree: false, octave: false, score: 0.5 * distance + 0.5 * gap };
  }
  const cents = centsBetween(x.f0, y.f0);
  return {
    a, b, cents,
    agree: cents < AGREE_CENTS,
    octave: cents >= 600 && Math.abs(cents - 1200 * Math.round(cents / 1200)) <= AGREE_CENTS,
    score: 0.5 * Math.min(cents / 1200, 1) + 0.5 * gap,
  };
}

/** Confidence-weighted median of the group's pitches. */
function fuse(group: LensName[], r: Readings): number {
  const sorted = [...group].sort((a, b) => r[a].f0 - r[b].f0);
  const total = sorted.reduce((s, l) => s + r[l].confidence, 0);
  let cum = 0;
  for (const l of sorted) {
    cum += r[l].confidence;
    if (cum >= 0.5 * total) return r[l].f0;
  }
  return r[sorted[sorted.length - 1]].f0;
}

export function compareReadings(readings: Readings): Comparison {
  const pairs = [comparePair('stft', 'acf', readings), comparePair('stft', 'cepstrum', readings), comparePair('acf', 'cepstrum', readings)];
  const agree = (a: LensName, b: LensName) => pairs.some(p => p.agree && ((p.a === a && p.b === b) || (p.a === b && p.b === a)));
  const trusted = LENSES.filter(l => readings[l].f0 > 0 && readings[l].confidence >= TRUST);

  let from: LensName[] = [];
  if (trusted.length === 3 && pairs.every(p => p.agree)) from = [...trusted];
  else {
    let best = -1;
    for (let i = 0; i < trusted.length; i++) {
      for (let j = i + 1; j < trusted.length; j++) {
        const sum = readings[trusted[i]].confidence + readings[trusted[j]].confidence;
        if (agree(trusted[i], trusted[j]) && sum > best) { best = sum; from = [trusted[i], trusted[j]]; }
      }
    }
  }

  const divergence = LENSES.map(l => {
    const mine = pairs.filter(p => p.a === l || p.b === l);
    return mine.reduce((s, p) => s + p.score, 0) / mine.length;
  });
  const order = [0, 1, 2].sort((a, b) => divergence[b] - divergence[a]);
  const outlier = trusted.length && divergence[order[0]] - divergence[order[1]] >= OUTLIER_MARGIN ? LENSES[order[0]] : null;

  return {
    readings, pairs,
    disagreement: pairs.reduce((s, p) => s + p.score, 0) / pairs.length,
    outlier,
    consensus: from.length ? fuse(from, readings) : null,
    from,
  };
}

/** Low-pass FIR (windowed sinc) that makes it safe to keep every `factor`-th sample. */
export function decimationFilter(factor: number, taps = 127): Float64Array {
  const h = new Float64Array(taps);
  const mid = (taps - 1) / 2;
  const fc = 0.46 / factor;
  let sum = 0;
  for (let i = 0; i < taps; i++) {
    const x = i - mid;
    const sinc = x === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * x) / (Math.PI * x);
    h[i] = sinc * (0.42 - 0.5 * Math.cos((2 * Math.PI * i) / (taps - 1)) + 0.08 * Math.cos((4 * Math.PI * i) / (taps - 1)));
    sum += h[i];
  }
  for (let i = 0; i < taps; i++) h[i] /= sum;
  return h;
}

/** The newest `out.length` samples of `input` at 1/factor of its rate. Needs out.length * factor + taps input samples. */
export function decimate(input: Float32Array, factor: number, h: Float64Array, out: Float64Array) {
  const start = input.length - h.length - (out.length - 1) * factor;
  for (let i = 0; i < out.length; i++) {
    const s = start + i * factor;
    let y = 0;
    for (let k = 0; k < h.length; k++) y += input[s + k] * h[k];
    out[i] = y;
  }
}
