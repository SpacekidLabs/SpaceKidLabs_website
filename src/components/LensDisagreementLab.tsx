import { useEffect, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { fadeOutAndClose, rampGain } from '../lib/audio';
import {
  compareReadings, decimate, decimationFilter, FMAX, FMIN, FRAME, LENSES, readLenses, TRUST,
  type Comparison, type LensName,
} from '../lib/pitchLenses';
import { seededRandom } from '../lib/seededRandom';
import { cn } from '../lib/utils';
import { Hint, Lab, LabHeader, LevelIcon, Note, OptionButton, Panel, PlayButton, Segmented, Slider } from './ui/Lab';

type Sound = 'harmonic' | 'sine' | 'nofund' | 'vibrato' | 'file';

const SOUNDS: { value: Sound; label: string }[] = [
  { value: 'harmonic', label: '20 harmonics' },
  { value: 'sine', label: 'Sine' },
  { value: 'nofund', label: 'No fundamental' },
  { value: 'vibrato', label: 'Vibrato' },
];

const LENS_INFO: Record<LensName, { label: string; color: string; looksFor: string }> = {
  stft: { label: 'STFT', color: '--color-accent-sky', looksFor: 'harmonics in the spectrum' },
  acf: { label: 'ACF', color: '--color-accent-orange', looksFor: 'the waveform repeating' },
  cepstrum: { label: 'Cepstrum', color: '--color-accent-mint', looksFor: 'evenly spaced harmonics' },
};

/** Signal level before the volume control, as RMS. Tone and noise together always come out at this level. */
const LEVEL = 0.2;
/** The noise slider's leftmost position: no noise. */
const CLEAN = 42;
const MAX_FILE_SECONDS = 30;
const HISTORY = 160; // points, 20 a second: 8 s

type Point = Comparison | null;

interface Engine {
  ctx: AudioContext;
  mix: GainNode;
  master: GainNode;
  analyser: AnalyserNode;
  noise: GainNode;
  /** The sound playing now, with its own fade gain. */
  source: { fade: GainNode; stop: () => void; setPitch: (hz: number) => void; rms: number } | null;
  factor: number;
}

const note = (hz: number) => {
  const n = Math.round(69 + 12 * Math.log2(hz / 440));
  return `${['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][((n % 12) + 12) % 12]}${Math.floor(n / 12) - 1}`;
};

const cents = (n: number) => `${n} cent${Math.abs(n) === 1 ? '' : 's'}`;

const cssColor = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** Loops without a click: the first and last 10 ms fade. Mono, at most MAX_FILE_SECONDS. */
function loopable(ctx: BaseAudioContext, buf: AudioBuffer): AudioBuffer {
  const length = Math.min(buf.length, Math.floor(MAX_FILE_SECONDS * buf.sampleRate));
  const out = ctx.createBuffer(1, length, buf.sampleRate);
  const d = out.getChannelData(0);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const s = buf.getChannelData(c);
    for (let i = 0; i < length; i++) d[i] += s[i] / buf.numberOfChannels;
  }
  const edge = Math.min(Math.floor(0.01 * buf.sampleRate), length >> 1);
  for (let i = 0; i < edge; i++) {
    d[i] *= i / edge;
    d[length - 1 - i] *= i / edge;
  }
  return out;
}

export function LensDisagreementLab() {
  const [playing, setPlaying] = useState(false);
  const [sound, setSound] = useState<Sound>('harmonic');
  const [pitch, setPitch] = useState(220);
  const [snr, setSnr] = useState(CLEAN);
  const [volume, setVolume] = useState(0.3);
  const [file, setFile] = useState<{ name: string; buffer: AudioBuffer } | null>(null);
  const [error, setError] = useState('');
  const [view, setView] = useState<Comparison | null>(null);

  const engine = useRef<Engine | null>(null);
  const frameId = useRef(0);
  const history = useRef<Point[]>([]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // Cancels a file that is still decoding when another one is picked or the lab closes.
  const loadId = useRef(0);

  const known = sound === 'file' || sound === 'vibrato' ? null : pitch;

  function makeSource(e: Engine, kind: Sound, hz: number, buffer: AudioBuffer | null): Engine['source'] {
    const { ctx } = e;
    const fade = ctx.createGain();
    fade.gain.value = 0;
    fade.connect(e.mix);
    const nodes: AudioScheduledSourceNode[] = [];
    let rms = 1;
    let osc: OscillatorNode | null = null;
    if (kind === 'file') {
      if (!buffer) return null;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const d = buffer.getChannelData(0);
      let sum = 0, peak = 0;
      for (let i = 0; i < d.length; i++) { sum += d[i] * d[i]; peak = Math.max(peak, Math.abs(d[i])); }
      const fileRms = Math.sqrt(sum / Math.max(1, d.length));
      if (peak < 1e-5) return null;
      // As loud as the tones, but never so loud that the peaks would clip.
      const g = ctx.createGain();
      g.gain.value = Math.min(1 / fileRms, 0.9 / LEVEL / peak);
      rms = fileRms * g.gain.value;
      src.connect(g).connect(fade);
      nodes.push(src);
    } else {
      const first = kind === 'nofund' ? 2 : 1;
      const last = kind === 'sine' ? 1 : 20;
      const real = new Float32Array(last + 1);
      const imag = new Float32Array(last + 1);
      let power = 0;
      for (let k = first; k <= last; k++) { imag[k] = 1 / k; power += 0.5 / (k * k); }
      for (let k = first; k <= last; k++) imag[k] /= Math.sqrt(power);
      osc = ctx.createOscillator();
      osc.setPeriodicWave(ctx.createPeriodicWave(real, imag, { disableNormalization: true }));
      osc.frequency.value = hz;
      osc.connect(fade);
      nodes.push(osc);
      if (kind === 'vibrato') {
        const lfo = ctx.createOscillator();
        const depth = ctx.createGain();
        lfo.frequency.value = 5.5;
        depth.gain.value = 50; // cents
        lfo.connect(depth).connect(osc.detune);
        nodes.push(lfo);
      }
    }
    nodes.forEach(n => n.start());
    rampGain(fade.gain, 1, ctx, 30);
    let stopped = false;
    return {
      fade, rms,
      setPitch: f => osc?.frequency.setTargetAtTime(f, ctx.currentTime, 0.015),
      stop: () => {
        if (stopped) return;
        stopped = true;
        rampGain(fade.gain, 0, ctx, 30);
        nodes[0].onended = () => { nodes.forEach(n => n.disconnect()); fade.disconnect(); };
        nodes.forEach(n => n.stop(ctx.currentTime + 0.04));
      },
    };
  }

  /** Sets tone and noise so the noise sits `db` under the tone inside the analysed band, at a constant total level. */
  function setLevels(e: Engine, db: number) {
    const rms = e.source?.rms ?? 1;
    // The noise covers the whole band up to the context's Nyquist; the lenses see 1/factor of it.
    const n = db >= CLEAN ? 0 : rms * 10 ** (-db / 20) * Math.sqrt(e.factor);
    rampGain(e.noise.gain, n, e.ctx, 40);
    rampGain(e.mix.gain, (LEVEL * Math.max(rms, 0.05)) / Math.sqrt(rms * rms + n * n), e.ctx, 40);
  }

  function stop() {
    cancelAnimationFrame(frameId.current);
    const e = engine.current;
    engine.current = null;
    if (e) fadeOutAndClose(e.ctx, e.master);
    setPlaying(false);
  }

  function start(kind: Sound = sound, buffer: AudioBuffer | null = file?.buffer ?? null) {
    setError('');
    let ctx: AudioContext | null = null;
    try {
      ctx = new AudioContext();
      // iOS Safari can create the context suspended; resuming inside the tap unlocks audio.
      if (ctx.state === 'suspended') ctx.resume();
      const factor = Math.max(1, Math.round(ctx.sampleRate / 22050));
      const h = decimationFilter(factor);
      const master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);
      const mix = ctx.createGain();
      mix.gain.value = LEVEL;
      mix.connect(master);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2 ** Math.ceil(Math.log2(FRAME * factor + h.length));
      mix.connect(analyser); // before the volume control, so the readings don't depend on it

      const noiseBuffer = ctx.createBuffer(1, 4 * ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuffer.getChannelData(0);
      const rnd = seededRandom(43);
      for (let i = 0; i < d.length; i++) d[i] = Math.max(-4, Math.min(4, Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd())));
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = noiseBuffer;
      noiseSrc.loop = true;
      const noise = ctx.createGain();
      noise.gain.value = 0;
      noiseSrc.connect(noise).connect(mix);
      noiseSrc.start();

      const e: Engine = { ctx, mix, master, analyser, noise, source: null, factor };
      e.source = makeSource(e, kind, pitch, buffer);
      if (kind === 'file' && !e.source) setError('This file is silent.');
      setLevels(e, snr);
      rampGain(master.gain, volume, ctx, 40);
      engine.current = e;
      history.current = [];
      setPlaying(true);

      const raw = new Float32Array(analyser.fftSize);
      const frame = new Float64Array(FRAME);
      const started = ctx.currentTime;
      let last = -1;
      let shown = 0;
      const tick = () => {
        if (engine.current !== e) return;
        frameId.current = requestAnimationFrame(tick);
        const t = e.ctx.currentTime;
        // Wait until the analyser holds a full frame, then 20 times a second.
        if (t - started < raw.length / e.ctx.sampleRate + 0.06 || t - last < 0.05) return;
        last = t;
        analyser.getFloatTimeDomainData(raw);
        decimate(raw, factor, h, frame);
        const c = compareReadings(readLenses(frame, e.ctx.sampleRate / factor));
        history.current.push(c);
        if (history.current.length > HISTORY) history.current.shift();
        draw();
        if (t - shown >= 0.1) { shown = t; setView(c); }
      };
      tick();
    } catch {
      ctx?.close().catch(() => {});
      setError('This browser could not start audio.');
    }
  }

  /** Crossfades to another sound while playing. */
  function swap(kind: Sound, buffer: AudioBuffer | null) {
    setSound(kind);
    setError('');
    const e = engine.current;
    if (!e) return;
    e.source?.stop();
    e.source = makeSource(e, kind, pitch, buffer);
    if (kind === 'file' && !e.source) setError('This file is silent.');
    setLevels(e, snr);
  }

  async function load(f: File | undefined) {
    if (!f) return;
    const id = ++loadId.current;
    setError('');
    try {
      // An offline context decodes without needing the sound to be playing.
      const offline = new OfflineAudioContext(1, 1, 44100);
      const decoded = await offline.decodeAudioData(await f.arrayBuffer());
      if (id !== loadId.current) return;
      const buffer = loopable(offline, decoded);
      setFile({ name: f.name, buffer });
      swap('file', buffer);
    } catch {
      if (id === loadId.current) setError('This file could not be read as audio.');
    }
  }

  useEffect(() => () => {
    loadId.current++;
    cancelAnimationFrame(frameId.current);
    const e = engine.current;
    engine.current = null;
    if (e) fadeOutAndClose(e.ctx, e.master);
  }, []);

  useEffect(() => { engine.current?.source?.setPitch(pitch); }, [pitch]);
  useEffect(() => { if (engine.current) setLevels(engine.current, snr); }, [snr]);
  useEffect(() => {
    const e = engine.current;
    if (e) rampGain(e.master.gain, volume, e.ctx, 30);
  }, [volume]);

  function draw() {
    const el = canvas.current;
    const g = el?.getContext('2d');
    if (!el || !g) return;
    const dpr = window.devicePixelRatio || 1;
    const w = el.clientWidth, h = el.clientHeight;
    if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) {
      el.width = Math.round(w * dpr);
      el.height = Math.round(h * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const left = 34, bottom = 16;
    const y = (hz: number) => (h - bottom) - ((h - bottom - 6) * Math.log2(hz / FMIN)) / Math.log2(FMAX / FMIN);
    const x = (i: number) => left + ((w - left - 4) * i) / (HISTORY - 1);

    g.font = '10px "JetBrains Mono", monospace';
    g.textAlign = 'right';
    g.textBaseline = 'middle';
    for (const hz of [80, 160, 320, 640, 1000]) {
      g.strokeStyle = 'rgba(255,255,255,0.07)';
      g.beginPath(); g.moveTo(left, y(hz)); g.lineTo(w, y(hz)); g.stroke();
      g.fillStyle = '#71717a';
      g.fillText(String(hz), left - 6, y(hz));
    }

    const points = history.current;
    const offset = HISTORY - points.length;
    points.forEach((c, i) => {
      if (!c) return;
      const px = x(i + offset);
      if (c.consensus) {
        g.fillStyle = 'rgba(255,255,255,0.9)';
        g.fillRect(px - 2, y(c.consensus) - 4, 4, 8);
      } else {
        g.fillStyle = 'rgba(239,68,68,0.8)';
        g.fillRect(px - 2, h - bottom + 4, 4, 5);
      }
    });
    for (const l of LENSES) {
      const color = cssColor(LENS_INFO[l].color);
      points.forEach((c, i) => {
        const r = c?.readings[l];
        if (!r || !r.f0 || r.f0 < FMIN * 0.98 || r.f0 > FMAX * 1.02) return;
        g.globalAlpha = r.confidence >= TRUST ? 1 : 0.3;
        g.fillStyle = color;
        g.fillRect(x(i + offset) - 1.5, y(r.f0) - 1.5, 3, 3);
      });
    }
    g.globalAlpha = 1;
  }
  useEffect(() => {
    draw();
    const el = canvas.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => draw());
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const off = (hz: number) => Math.round(1200 * Math.log2(hz / known!));
  const decision = !view ? null : view.consensus
    ? { word: 'Answer', text: `${view.consensus.toFixed(1)} Hz (${note(view.consensus)}), from ${view.from.map(l => LENS_INFO[l].label).join(' + ')}` }
    : { word: 'Abstain', text: 'fewer than two trusted lenses agree' };

  return (
    <Lab id="lens-disagreement-lab">
      <LabHeader eyebrow="Pitch from three lenses" title="Lens Disagreement">
        <span className="font-mono text-[10px] text-zinc-500 uppercase tracking-wider">2048 samples, 20 readings a second</span>
      </LabHeader>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 space-y-5">
          <Panel title="Sound">
            <PlayButton playing={playing} className="w-full" onClick={() => (playing ? stop() : start())} />
            <Segmented label="Source" value={sound} options={SOUNDS} onChange={v => swap(v, null)} />
            <div className="space-y-1.5">
              <div className={cn('grid gap-2', file ? 'grid-cols-2' : 'grid-cols-1')}>
                {file && <OptionButton active={sound === 'file'} onClick={() => swap('file', file.buffer)} className="min-w-0"><span className="truncate">{file.name}</span></OptionButton>}
                <OptionButton onClick={() => fileInput.current?.click()}><Upload aria-hidden="true" className="w-3.5 h-3.5" /> {file ? 'Other file' : 'Load a sound'}</OptionButton>
              </div>
              <input ref={fileInput} type="file" accept="audio/*" className="sr-only" tabIndex={-1} aria-label="Load a sound file"
                onChange={e => { load(e.target.files?.[0]); e.target.value = ''; }} />
              <Hint>The file stays in your browser. The first {MAX_FILE_SECONDS} seconds loop.</Hint>
            </div>
            <Slider
              label="Pitch" display={sound === 'file' ? 'from the file' : `${pitch} Hz (${note(pitch)})`} disabled={sound === 'file'}
              min={100} max={800} step={1} value={pitch} onValue={setPitch}
            />
            <Slider
              label="Noise" display={snr >= CLEAN ? 'none' : `${snr} dB SNR`} aria-valuetext={snr >= CLEAN ? 'none' : `${snr} decibels signal to noise`}
              min={-CLEAN} max={10} step={1} value={-snr} onValue={v => setSnr(-v)}
              hint="White noise against the sound, in the band the lenses see. The overall level stays the same."
            />
            <Slider
              label="Volume" display={`${Math.round(volume * 100)}%`}
              min={0} max={1} step={0.02} value={volume} onValue={setVolume} icon={<LevelIcon muted={volume === 0} />}
            />
            {error && <p role="alert" className="text-xs text-red-400 font-mono">{error}</p>}
          </Panel>
        </div>

        <div className="lg:col-span-8 space-y-5 min-w-0">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {LENSES.map(l => {
              const r = view?.readings[l];
              const blind = !r || !r.f0 || r.confidence < TRUST;
              return (
                <div key={l} className={cn('p-3 bg-zinc-950/60 border rounded-sm space-y-2 min-w-0', view?.outlier === l ? 'border-red-500/50' : 'border-zinc-900')}>
                  <div className="flex justify-between items-baseline gap-2 font-mono text-[11px]">
                    <span className="font-bold" style={{ color: `var(${LENS_INFO[l].color})` }}>{LENS_INFO[l].label}</span>
                    <span className={blind ? 'text-zinc-500' : 'text-zinc-300'}>{!r ? '' : view?.outlier === l ? 'outlier' : blind ? 'blind' : 'trusted'}</span>
                  </div>
                  <p className={cn('font-mono text-lg tabular-nums', blind ? 'text-zinc-600' : 'text-white')}>{r?.f0 ? `${r.f0.toFixed(1)} Hz` : '–'}</p>
                  <p className="font-mono text-[11px] text-zinc-500 min-h-[1rem]">
                    {r?.f0 ? note(r.f0) : ''}{r?.f0 && known ? ` · ${off(r.f0) > 0 ? '+' : ''}${cents(off(r.f0))} off` : ''}
                  </p>
                  <div className="h-1 bg-zinc-900 relative" role="img" aria-label={`Confidence ${Math.round((r?.confidence ?? 0) * 100)} percent`}>
                    <div className="h-full" style={{ width: `${(r?.confidence ?? 0) * 100}%`, background: `var(${LENS_INFO[l].color})` }} />
                    <div aria-hidden="true" className="absolute -top-0.5 h-2 w-px bg-zinc-400" style={{ left: `${TRUST * 100}%` }} />
                  </div>
                  <p className="font-sans text-[11px] text-zinc-500 leading-snug">Looks for {LENS_INFO[l].looksFor}.</p>
                </div>
              );
            })}
          </div>

          <Panel title="Last 8 seconds (Hz)" right={<span className="text-[10px]">white = consensus · red = abstains</span>}>
            <canvas ref={canvas} role="img" aria-label="Pitch read by each lens over the last eight seconds, with the consensus" className="block w-full h-[220px]" />
          </Panel>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Panel title="Decision">
              <p className="font-mono text-sm min-h-[2.5rem]">
                {decision ? <><span className={cn('font-bold uppercase', view?.consensus ? 'text-white' : 'text-red-400')}>{decision.word}</span> <span className="text-zinc-400">{decision.text}</span></> : <span className="text-zinc-500">Press play.</span>}
              </p>
            </Panel>
            <Panel title="Disagreement" right={<span className="text-post-accent font-bold tabular-nums">{view ? view.disagreement.toFixed(2) : '–'}</span>}>
              <div className="h-1 bg-zinc-900"><div className="h-full bg-post-accent" style={{ width: `${(view?.disagreement ?? 0) * 100}%` }} /></div>
              <ul className="space-y-1 font-mono text-[11px]">
                {(view?.pairs ?? []).map(p => (
                  <li key={p.a + p.b} className="flex justify-between gap-3">
                    <span className="text-zinc-500">{LENS_INFO[p.a].label} / {LENS_INFO[p.b].label}</span>
                    <span className={cn('tabular-nums', p.agree ? 'text-zinc-400' : 'text-zinc-100')}>
                      {p.cents === null ? 'no pitch' : cents(Math.round(p.cents))}{p.octave ? ' (octave)' : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          </div>
        </div>
      </div>

      <Note title="How to read it">
        <p>
          Each lens reads the same 2048 samples. The bar is its confidence, with a mark at 50%; below that the lens counts as blind.
          Two lenses agree when they are less than 50 cents apart, and the consensus answers only when at least two trusted ones do.
        </p>
      </Note>
    </Lab>
  );
}
