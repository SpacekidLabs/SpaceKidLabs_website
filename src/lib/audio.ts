/**
 * Stops a lab's sound without a click: ramps the master gain to silence over a few milliseconds, then closes
 * the AudioContext (which also stops and frees every node in it). Without the ramp, cutting a sustained tone
 * mid-cycle makes an audible pop.
 */
export function fadeOutAndClose(ctx: AudioContext | null, master: GainNode | null, fadeMs = 30) {
  if (!ctx || ctx.state === 'closed') return;
  if (master && ctx.state === 'running') {
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(master.gain.value, now);
    master.gain.linearRampToValueAtTime(0, now + fadeMs / 1000);
    setTimeout(() => ctx.close().catch(() => {}), fadeMs + 20);
  } else {
    ctx.close().catch(() => {});
  }
}

/**
 * Which FFT bins belong to which band: each band runs from halfway (in octaves) to the band below up to halfway
 * to the band above, so a band with a filter at 600 Hz is measured around 600 Hz. Returns [first, end) per band.
 */
export function bandBins(freqs: number[], sampleRate: number, fftSize: number): [number, number][] {
  const binHz = sampleRate / fftSize;
  const edges = freqs.slice(1).map((f, i) => Math.sqrt(f * freqs[i]));
  const bin = (hz: number) => Math.round(hz / binHz);
  return freqs.map((f, i) => {
    const low = i === 0 ? (f * f) / edges[0] : edges[i - 1];
    const high = i === freqs.length - 1 ? (f * f) / edges[i - 1] : edges[i];
    const first = Math.max(1, bin(low));
    return [first, Math.min(fftSize / 2, Math.max(first + 1, bin(high)))];
  });
}

/** Moves a gain to a new level over a few milliseconds instead of jumping, which would click. */
export function rampGain(gain: AudioParam, value: number, ctx: BaseAudioContext, ms = 10) {
  const now = ctx.currentTime;
  gain.cancelScheduledValues(now);
  gain.setValueAtTime(gain.value, now);
  gain.linearRampToValueAtTime(value, now + ms / 1000);
}
