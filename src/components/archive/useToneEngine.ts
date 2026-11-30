import { useEffect, useRef, useState } from 'react';
import { fadeOutAndClose } from '../../lib/audio';

interface Voice {
  kind: 'tone' | 'vowel' | 'ratio';
  oscs: OscillatorNode[];
  gain: GainNode;
}

const toneLevel = (freq: number) => (freq > 1800 ? 0.015 : freq > 900 ? 0.025 : 0.04);

/**
 * Tiny Web Audio engine shared by the archive's sine-tone, vowel-formant and interval-ratio players.
 * One sound at a time; every stop fades. It fades out and closes when the component using it unmounts.
 */
export function useToneEngine() {
  const [activeVowel, setActiveVowel] = useState<string | null>(null);
  const [activeFreq, setActiveFreq] = useState<number | null>(null);
  const [activeRatioId, setActiveRatioId] = useState<string | null>(null);

  const ctxRef = useRef<AudioContext | null>(null);
  const masterRef = useRef<GainNode | null>(null);
  const voiceRef = useRef<Voice | null>(null);

  useEffect(() => () => {
    fadeOutAndClose(ctxRef.current, masterRef.current);
    ctxRef.current = null;
    masterRef.current = null;
    voiceRef.current = null;
  }, []);

  // Called from a click, which is what lets every browser start audio.
  const getContext = () => {
    if (!ctxRef.current) {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      const ctx: AudioContext = new AudioContextClass();
      const master = ctx.createGain();
      master.connect(ctx.destination);
      ctxRef.current = ctx;
      masterRef.current = master;
    }
    if (ctxRef.current.state === 'suspended') ctxRef.current.resume();
    return ctxRef.current;
  };

  const release = (fadeSec = 0.09) => {
    const voice = voiceRef.current;
    const ctx = ctxRef.current;
    if (!voice || !ctx) return;
    // Let go of it now, so a quick restart starts a new voice instead of reusing this one.
    voiceRef.current = null;
    const now = ctx.currentTime;
    const { gain } = voice.gain;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value, now);
    gain.linearRampToValueAtTime(0, now + fadeSec);
    voice.oscs.forEach(osc => osc.stop(now + fadeSec + 0.02));
    voice.oscs[0].onended = () => voice.gain.disconnect();
  };

  /** Starts a voice: a gain that fades in to `level`, with the oscillators `build` connects to it. */
  const start = (
    kind: Voice['kind'],
    level: number,
    attackSec: number,
    build: (ctx: AudioContext, out: GainNode) => OscillatorNode[],
  ) => {
    release();
    const ctx = getContext();
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(level, now + attackSec);
    gain.connect(masterRef.current!);
    const oscs = build(ctx, gain);
    oscs.forEach(osc => osc.start(now));
    voiceRef.current = { kind, oscs, gain };
  };

  const osc = (ctx: AudioContext, type: OscillatorType, freq: number) => {
    const node = ctx.createOscillator();
    node.type = type;
    node.frequency.setValueAtTime(freq, ctx.currentTime);
    return node;
  };

  const playFrequency = (freq: number) => {
    const voice = voiceRef.current;
    if (voice?.kind !== 'tone') {
      start('tone', toneLevel(freq), 0.03, (ctx, out) => {
        const tone = osc(ctx, 'triangle', freq);
        tone.connect(out);
        return [tone];
      });
      return;
    }
    // From one tone to another: glide.
    const now = getContext().currentTime;
    const glide = (param: AudioParam, value: number) => {
      param.cancelScheduledValues(now);
      param.setValueAtTime(param.value, now);
      param.exponentialRampToValueAtTime(value, now + 0.04);
    };
    glide(voice.oscs[0].frequency, freq);
    glide(voice.gain.gain, toneLevel(freq));
  };

  const playVowel = (formants: [number, number, number]) => {
    start('vowel', 0.05, 0.08, (ctx, out) => {
      const glottis = osc(ctx, 'sawtooth', 115);
      const levels = [0.6, 0.4, 0.2];
      formants.forEach((freq, i) => {
        const band = ctx.createBiquadFilter();
        band.type = 'bandpass';
        band.frequency.setValueAtTime(freq, ctx.currentTime);
        band.Q.setValueAtTime(14, ctx.currentTime);
        const level = ctx.createGain();
        level.gain.setValueAtTime(levels[i], ctx.currentTime);
        glottis.connect(band);
        band.connect(level);
        level.connect(out);
      });
      return [glottis];
    });
  };

  const playRatio = (cents: number) => {
    start('ratio', 0.12, 0.05, (ctx, out) => {
      const root = 220; // A3
      const pair = [osc(ctx, 'sine', root), osc(ctx, 'sine', root * Math.pow(2, cents / 1200))];
      pair.forEach(node => node.connect(out));
      return pair;
    });
  };

  /** Marks one control as the one that is sounding. */
  const setActive = (active: { vowel?: string; freq?: number; ratioId?: string } = {}) => {
    setActiveVowel(active.vowel ?? null);
    setActiveFreq(active.freq ?? null);
    setActiveRatioId(active.ratioId ?? null);
  };

  const handleStopAll = () => {
    release();
    setActive();
  };

  const toggle = (isOn: boolean, play: () => void, active: Parameters<typeof setActive>[0]) => {
    if (isOn) {
      handleStopAll();
      return;
    }
    try {
      play();
      setActive(active);
    } catch (e) {
      console.warn('Audio error:', e);
    }
  };

  const handleToggleVowel = (name: string, f1: number, f2: number, f3: number) =>
    toggle(activeVowel === name, () => playVowel([f1, f2, f3]), { vowel: name });

  const handleToggleFreq = (freq: number) =>
    toggle(activeFreq === freq, () => playFrequency(freq), { freq });

  const handleToggleRatio = (id: string, cents: number) =>
    toggle(activeRatioId === id, () => playRatio(cents), { ratioId: id });

  return {
    activeFreq,
    activeRatioId,
    activeVowel,
    handleStopAll,
    handleToggleFreq,
    handleToggleRatio,
    handleToggleVowel,
  };
}
