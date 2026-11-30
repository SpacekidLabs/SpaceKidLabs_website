/** Offline versions of the two resonators in the Impossible Instruments lab, rendered into sample arrays. */

/** Sample rate the models are rendered at, so a delay of d samples is the same pitch on every device. */
export const MODEL_RATE = 48000;

const onePole = (cutoff: number) => 1 - Math.exp((-2 * Math.PI * cutoff) / MODEL_RATE);

/** Pitch of the string loop: the delay plus what the low-pass filter delays at that same pitch. */
export function stringPitch(delaySamples: number, cutoff: number) {
  const b = 1 - onePole(cutoff);
  let hz = MODEL_RATE / delaySamples;
  for (let i = 0; i < 20; i++) {
    const w = (2 * Math.PI * hz) / MODEL_RATE;
    hz = MODEL_RATE / (delaySamples + Math.atan2(b * Math.sin(w), 1 - b * Math.cos(w)) / w);
  }
  return hz;
}

/** Scales to a peak of `peak` and fades the last 5 ms, so it starts and ends quietly. */
function finish(out: Float32Array, peak: number) {
  let max = 0;
  for (const s of out) max = Math.max(max, Math.abs(s));
  const fade = Math.min(out.length, MODEL_RATE * 0.005);
  for (let i = 0; i < out.length; i++) {
    const end = Math.min(1, (out.length - 1 - i) / fade);
    out[i] *= (max && peak / max) * end;
  }
  return out;
}

/**
 * Karplus-Strong: a burst of noise as long as the delay goes into the loop, which is a delay line, a one-pole
 * low-pass filter and a gain, in that order. Runs until the loop is 60 dB down, 4 s at most.
 */
export function renderString({ delaySamples, cutoff, feedback, peak = 0.3 }: {
  delaySamples: number; cutoff: number; feedback: number; peak?: number;
}) {
  const passes = Math.log(0.001) / Math.log(feedback);
  const seconds = Math.min(4, Math.max(0.15, (passes * delaySamples) / MODEL_RATE));
  const out = new Float32Array(Math.round(seconds * MODEL_RATE));
  const line = new Float32Array(delaySamples);
  const a = onePole(cutoff);

  const burst = Float32Array.from({ length: delaySamples }, () => Math.random() * 2 - 1);
  const mean = burst.reduce((sum, s) => sum + s, 0) / delaySamples;

  let low = 0;
  for (let i = 0; i < out.length; i++) {
    const at = i % delaySamples;
    low += a * (line[at] - low);
    const input = i < delaySamples ? burst[i] - mean : 0;
    const sample = input + low * feedback;
    line[at] = sample;
    out[i] = sample;
  }
  return finish(out, peak);
}

/** Modes of a free bar (ratios 1 : 2.76 : 5.40): frequency, seconds to fall by 60 dB, level. */
export const BAR_MODES = [
  { hz: 220, ring: 2.5, level: 1 },
  { hz: 606, ring: 1.2, level: 0.7 },
  { hz: 1189, ring: 0.5, level: 0.5 },
];

/** Modal synthesis: one 0.4 ms hit into a two-pole resonator per mode, side by side, added together. */
export function renderModes(modes = BAR_MODES, peak = 0.3) {
  const out = new Float32Array(Math.round(Math.max(...modes.map(m => m.ring)) * MODEL_RATE));
  const hit = Math.round(MODEL_RATE * 0.0004);
  for (const { hz, ring, level } of modes) {
    const w = (2 * Math.PI * hz) / MODEL_RATE;
    const r = Math.exp(Math.log(0.001) / (ring * MODEL_RATE));
    let y1 = 0;
    let y2 = 0;
    for (let i = 0; i < out.length; i++) {
      const x = i < hit ? Math.sin((Math.PI * i) / hit) * Math.sin(w) * level : 0;
      const y = x + 2 * r * Math.cos(w) * y1 - r * r * y2;
      y2 = y1;
      y1 = y;
      out[i] += y;
    }
  }
  return finish(out, peak);
}
