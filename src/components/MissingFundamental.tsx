import React, { useState, useEffect, useRef, useMemo } from 'react';
import { RefreshCw, Sparkles } from 'lucide-react';
import { motion } from 'motion/react';
import { fadeOutAndClose } from '../lib/audio';
import { Lab, LabHeader, LevelIcon, OptionButton, Panel, PlayButton, Slider } from './ui/Lab';

export function MissingFundamental() {
  const [fundamentalFreq, setFundamentalFreq] = useState<number>(100);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [volume, setVolume] = useState<number>(0.15); // safe low default
  
  // Harmonics state (1-indexed for clarity: index 1 to 8)
  // We keep a boolean indicating if each harmonic is active
  const [activeHarmonics, setActiveHarmonics] = useState<boolean[]>([
    false, // padding 0 index
    true,  // 1: Fundamental (100Hz)
    true,  // 2: 200Hz
    true,  // 3: 300Hz
    true,  // 4: 400Hz
    true,  // 5: 500Hz
    true,  // 6: 600Hz
    true,  // 7: 700Hz
    true,  // 8: 800Hz
  ]);

  // Audio nodes referents
  const audioCtxRef = useRef<AudioContext | null>(null);
  const oscsRef = useRef<(OscillatorNode | null)[]>(new Array(9).fill(null));
  const gainsRef = useRef<(GainNode | null)[]>(new Array(9).fill(null));
  const masterGainRef = useRef<GainNode | null>(null);

  // Stop function
  const stopAudio = () => {
    // Fade out, then close the context: closing stops and frees every node, with no click.
    fadeOutAndClose(audioCtxRef.current, masterGainRef.current);
    audioCtxRef.current = null;
    masterGainRef.current = null;
    oscsRef.current = new Array(9).fill(null);
    gainsRef.current = new Array(9).fill(null);

    setIsPlaying(false);
  };

  // Safe cleaner
  useEffect(() => {
    return () => {
      stopAudio();
    };
  }, []);

  // Update master volume
  useEffect(() => {
    if (masterGainRef.current && audioCtxRef.current) {
      masterGainRef.current.gain.setTargetAtTime(volume, audioCtxRef.current.currentTime, 0.05);
    }
  }, [volume]);

  // Synchronize oscillator frequencies and amplitudes on changes in real-time
  useEffect(() => {
    if (!audioCtxRef.current) return;
    const ctx = audioCtxRef.current;

    for (let i = 1; i <= 8; i++) {
      const osc = oscsRef.current[i];
      const gn = gainsRef.current[i];
      if (osc && gn) {
        // frequency = fundamental x index
        const freq = fundamentalFreq * i;
        osc.frequency.setValueAtTime(freq, ctx.currentTime);

        // Amplitude follows standard sawtooth formula: 1/i, or 0 if inactive
        const baseAmplitude = 1 / i;
        const targetValue = activeHarmonics[i] ? baseAmplitude : 0;
        // Smoothly ramp gain to prevent pop
        gn.gain.setTargetAtTime(targetValue, ctx.currentTime, 0.05);
      }
    }
  }, [fundamentalFreq, activeHarmonics]);

  const startAudio = () => {
    try {
      const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtxClass) {
        alert('Web Audio API is not supported in your browser.');
        return;
      }

      const ctx = new AudioCtxClass();
      // iOS Safari can create the context suspended; resuming inside the tap unlocks audio.
      if (ctx.state === 'suspended') ctx.resume();
      audioCtxRef.current = ctx;

      // Master Gain
      const masterNode = ctx.createGain();
      masterNode.gain.setValueAtTime(volume, ctx.currentTime);
      masterNode.connect(ctx.destination);
      masterGainRef.current = masterNode;

      // Initialize all 8 oscillators
      for (let i = 1; i <= 8; i++) {
        const osc = ctx.createOscillator();
        osc.type = 'sine'; // build full saw wave out of individual sine-wave harmonics
        osc.frequency.setValueAtTime(fundamentalFreq * i, ctx.currentTime);

        const oscGain = ctx.createGain();
        const baseAmp = 1 / i;
        oscGain.gain.setValueAtTime(activeHarmonics[i] ? baseAmp : 0, ctx.currentTime);

        osc.connect(oscGain);
        oscGain.connect(masterNode);

        osc.start();

        oscsRef.current[i] = osc;
        gainsRef.current[i] = oscGain;
      }

      setIsPlaying(true);
    } catch (err) {
      console.error('Failed to construct psychoacoustic audio context', err);
    }
  };

  const togglePlayback = () => {
    if (isPlaying) {
      stopAudio();
    } else {
      startAudio();
    }
  };

  const toggleHarmonic = (index: number) => {
    setActiveHarmonics(prev => {
      const copy = [...prev];
      copy[index] = !copy[index];
      return copy;
    });
  };

  const setAllHarmonics = (state: boolean) => {
    setActiveHarmonics([false, state, state, state, state, state, state, state, state]);
  };

  const muteFundamental = () => {
    setActiveHarmonics(prev => {
      const copy = [...prev];
      copy[1] = false;
      return copy;
    });
  };

  const resetToFullSaw = () => {
    setActiveHarmonics([false, true, true, true, true, true, true, true, true]);
  };

  // Generate a preview waveform path mathematically
  const waveformPath = useMemo(() => {
    const points: string[] = [];
    const width = 400;
    const height = 120;
    const midY = height / 2;
    const padding = 10;
    const drawWidth = width - padding * 2;

    for (let x = 0; x <= drawWidth; x++) {
      // theta goes from 0 to 2 * PI * numCycles
      const cycles = 2;
      const t = (x / drawWidth) * cycles * 2 * Math.PI;

      // sum of active harmonics: standard sawtooth is Sum [(1/n) * sin(n * t)]
      let yVal = 0;
      let totalWeight = 0;
      for (let i = 1; i <= 8; i++) {
        if (activeHarmonics[i]) {
          const weight = 1 / i;
          yVal += weight * Math.sin(i * t);
          totalWeight += weight;
        }
      }

      // Normalized amplitude rendering
      // Max height swing scaled for clarity
      const amplitudeFactor = totalWeight > 0 ? (midY - 20) / Math.max(totalWeight, 1.0) : 0;
      const y = midY - yVal * amplitudeFactor * 1.5;

      if (x === 0) {
        points.push(`M ${x + padding} ${y}`);
      } else {
        points.push(`L ${x + padding} ${y}`);
      }
    }
    return points.join(' ');
  }, [activeHarmonics]);

  return (
    <Lab id="missing-fundamental-lab">
      <LabHeader eyebrow="Residue pitch" title="Missing Fundamental">
        <span className="font-mono text-[10px] text-zinc-500 uppercase tracking-wider">8 sine harmonics, 1/n</span>
      </LabHeader>

      {/* Overview Instruction */}
      <p className="text-zinc-400 font-sans font-light text-sm leading-relaxed max-w-xl">
        Builds a sawtooth-like tone from eight sine harmonics with amplitudes of 1/n. When you mute the <strong className="text-post-accent font-normal">1st harmonic (the fundamental)</strong>, there is no energy left at f₀, but the note is still heard at the same pitch (residue pitch). What you lose is the physical low end at f₀, and the timbre gets thinner.
      </p>

      {/* Two column control layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* Left column: Parameters & Master Controls */}
        <div className="lg:col-span-4 space-y-5">
          <Panel title="Controls">
            
            <PlayButton playing={isPlaying} className="w-full" onClick={togglePlayback} />

            {/* Slider: Fundamental Frequency */}
            <Slider
              label="FUNDAMENTAL (f₀)" aria-label="Fundamental frequency in hertz"
              display={`${fundamentalFreq} Hz`}
              min={70} max={220} step={5} value={fundamentalFreq} onValue={setFundamentalFreq}
              hint="Sets f₀ from 70 to 220 Hz in 5 Hz steps; the harmonics are its multiples."
            />

            {/* Slider: Volume */}
            <Slider
              label="Volume"
              display={`${Math.round(volume * 100)}%`}
              min={0} max={0.4} step={0.02} value={volume} onValue={setVolume}
              icon={<LevelIcon muted={volume === 0} />}
            />
          </Panel>

          {/* Quick preset triggers */}
          <Panel title="Presets" className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <OptionButton onClick={resetToFullSaw}>
                <RefreshCw className="w-2.5 h-2.5" />
                All on
              </OptionButton>
              <OptionButton onClick={muteFundamental} disabled={!activeHarmonics[1]}>
                <Sparkles className="w-2.5 h-2.5" />
                Mute f₀
              </OptionButton>
            </div>
            <p className="text-[10px] font-sans text-zinc-500 leading-normal">
              Switch between <strong className="text-zinc-400 font-normal">All on</strong> and <strong className="text-red-400/80 font-normal">Mute f₀</strong> and listen for whether the pitch changes.
            </p>
          </Panel>
        </div>

        {/* Right column: Spectrum Bars & Interactive Canvas preview */}
        <div className="lg:col-span-8 space-y-5">
          
          {/* Real-time Simulated Waveform Path Preview */}
          <Panel title="Waveform (calculated, not measured)" right={<span className={`text-[10px] font-mono px-1.5 py-0.5 rounded-sm ${!activeHarmonics[1] ? 'bg-red-900/20 text-red-400 border border-red-900/40' : 'bg-zinc-900 text-zinc-500 border border-zinc-800'}`}>
                {!activeHarmonics[1] ? "f₀ MUTED" : "f₀ ON"}
              </span>}>

            <div className="relative bg-black/80 border border-zinc-900 flex items-center justify-center rounded-sm h-[130px] overflow-hidden">
              {/* Subtle background graphing grids */}
              <div className="absolute inset-0 grid grid-cols-8 grid-rows-4 pointer-events-none">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={`col-${i}`} className="border-r border-zinc-900 h-full" />
                ))}
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={`row-${i}`} className="border-b border-zinc-900 w-full" />
                ))}
              </div>

              {/* Zero-crossing centerline */}
              <div className="absolute top-[65px] left-0 right-0 border-b border-zinc-800" />

              <svg width="100%" height="100%" viewBox="0 0 400 120" preserveAspectRatio="none">
                <motion.path
                  id="waveform-preview-path"
                  d={waveformPath}
                  fill="none"
                  className={activeHarmonics[1] ? 'stroke-zinc-300' : 'stroke-post-accent'}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  animate={{ opacity: [0.85, 1.0, 0.85] }}
                  transition={{ repeat: Infinity, duration: 4, ease: "easeInOut" }}
                />
              </svg>
            </div>
            <div className="flex justify-between text-[10px] font-mono text-zinc-600">
              <span>SUM OF ACTIVE HARMONICS</span>
              <span>2 PERIODS OF f₀</span>
            </div>
          </Panel>

          {/* Spectrum Bar Chart Controller */}
          <Panel title="Harmonics (click a bar to mute or unmute it)">

            <div className="grid grid-cols-8 gap-2 items-end h-[140px] pt-4">
              {Array.from({ length: 8 }).map((_, i) => {
                const harmonicIndex = i + 1;
                const active = activeHarmonics[harmonicIndex];
                const amplitude = 1 / harmonicIndex;
                const freq = fundamentalFreq * harmonicIndex;
                const percentHeight = Math.round(amplitude * 100);

                return (
                  <div key={harmonicIndex} className="flex flex-col h-full justify-end items-center group">
                    {/* Bar container */}
                    <button
                      onClick={() => toggleHarmonic(harmonicIndex)}
                      className={`w-full relative rounded-t-sm transition-all duration-300 border-x border-t ${
                        active
                          ? harmonicIndex === 1
                            ? 'bg-post-accent/40 border-post-accent hover:bg-post-accent/60'
                            : 'bg-zinc-700/50 border-zinc-600 hover:bg-zinc-600/70'
                          : 'bg-transparent border-zinc-800 border-dashed hover:bg-red-500/5'
                      }`}
                      style={{ height: `${percentHeight}%` }}
                      title={`Harmonic ${harmonicIndex}: ${freq} Hz, amplitude 1/${harmonicIndex}. Click to mute or unmute.`}
                      aria-label={`Harmonic ${harmonicIndex}, ${freq} hertz`}
                      aria-pressed={!!active}
                    >
                      {/* Active Indicator light dot inside */}
                      {active && (
                        <div className={`absolute top-1 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full ${
                          harmonicIndex === 1 ? 'bg-post-accent' : 'bg-zinc-300'
                        }`} />
                      )}
                    </button>

                    {/* Meta tags */}
                    <div className="mt-2 text-center select-none">
                      <span className={`block font-mono text-[10px] font-bold ${
                        active 
                          ? harmonicIndex === 1 ? 'text-post-accent' : 'text-zinc-300'
                          : 'text-zinc-500 line-through'
                      }`}>
                        f{harmonicIndex}
                      </span>
                      <span className="block font-sans text-[10px] text-zinc-600">
                        {freq} Hz
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-4 text-[10px] font-mono text-zinc-500 pt-1 border-t border-zinc-900 justify-between">
              <div className="flex items-center gap-2">
                <span className="inline-block w-2.5 h-2.5 bg-post-accent/40 border border-post-accent" />
                Fundamental (f₀, bar f1)
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-block w-2.5 h-2.5 bg-zinc-700/50 border border-zinc-600" />
                Harmonics 2–8 (integer multiples)
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-block w-2.5 h-2.5 border border-dashed border-zinc-800" />
                Muted
              </div>
            </div>
          </Panel>

        </div>

      </div>
    </Lab>
  );
}
