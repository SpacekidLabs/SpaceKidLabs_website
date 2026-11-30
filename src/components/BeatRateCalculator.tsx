import React, { useState, useEffect, useRef } from 'react';

import { fadeOutAndClose } from '../lib/audio';
import { Lab, LabHeader, LevelIcon, OptionButton, Panel, PlayButton, Slider } from './ui/Lab';
import { fieldClass } from './ui/Field';

export function BeatRateCalculator() {
  const [freq1, setFreq1] = useState<number>(440);
  const [freq2, setFreq2] = useState<number>(442);
  const [beatRate, setBeatRate] = useState<number>(2);
  const [centsDiff, setCentsDiff] = useState<number>(0);
  
  // Audio State & Refs
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [volume, setVolume] = useState<number>(0.15); // Default to low volume for comfort
  
  const audioCtxRef = useRef<AudioContext | null>(null);
  const osc1Ref = useRef<OscillatorNode | null>(null);
  const osc2Ref = useRef<OscillatorNode | null>(null);
  const gainRef = useRef<GainNode | null>(null);

  // Synchronize maths
  useEffect(() => {
    // Beat Rate is simply the absolute difference
    const beats = Math.abs(freq1 - freq2);
    setBeatRate(beats);

    // Cents difference = 1200 * log2(max / min)
    if (freq1 > 0 && freq2 > 0) {
      const cents = 1200 * Math.log2(Math.max(freq1, freq2) / Math.min(freq1, freq2));
      setCentsDiff(cents);
    } else {
      setCentsDiff(0);
    }
  }, [freq1, freq2]);

  // Synchronize oscillator frequencies instantly as user changes them
  useEffect(() => {
    if (osc1Ref.current && audioCtxRef.current) {
      osc1Ref.current.frequency.setValueAtTime(freq1, audioCtxRef.current.currentTime);
    }
  }, [freq1]);

  useEffect(() => {
    if (osc2Ref.current && audioCtxRef.current) {
      osc2Ref.current.frequency.setValueAtTime(freq2, audioCtxRef.current.currentTime);
    }
  }, [freq2]);

  // Synchronize volume
  useEffect(() => {
    if (gainRef.current && audioCtxRef.current) {
      // Smooth volume transition to prevent clicks
      gainRef.current.gain.setTargetAtTime(volume, audioCtxRef.current.currentTime, 0.05);
    }
  }, [volume]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopAudio();
    };
  }, []);

  const startAudio = () => {
    try {
      // 1. Setup AudioContext (checking for window availability)
      const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtxClass) {
        alert('Web Audio API is not supported in this browser.');
        return;
      }

      const ctx = new AudioCtxClass();
      // iOS Safari can create the context suspended; resuming inside the tap unlocks audio.
      if (ctx.state === 'suspended') ctx.resume();
      audioCtxRef.current = ctx;

      // 2. Setup Master Gain
      const gainNode = ctx.createGain();
      gainNode.gain.setValueAtTime(volume, ctx.currentTime);
      gainNode.connect(ctx.destination);
      gainRef.current = gainNode;

      // 3. Create Oscillator 1 (Sine wave for pure interference)
      const osc1 = ctx.createOscillator();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(freq1, ctx.currentTime);
      osc1.connect(gainNode);
      osc1.start();
      osc1Ref.current = osc1;

      // 4. Create Oscillator 2
      const osc2 = ctx.createOscillator();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(freq2, ctx.currentTime);
      osc2.connect(gainNode);
      osc2.start();
      osc2Ref.current = osc2;

      setIsPlaying(true);
    } catch (e) {
      console.error('Failed to start AudioContext', e);
    }
  };

  const stopAudio = () => {
    // Fade out, then close the context: closing stops and frees every node, with no click.
    fadeOutAndClose(audioCtxRef.current, gainRef.current);
    audioCtxRef.current = null;
    gainRef.current = null;
    osc1Ref.current = null;
    osc2Ref.current = null;

    setIsPlaying(false);
  };

  const handleToggleAudition = () => {
    if (isPlaying) {
      stopAudio();
    } else {
      startAudio();
    }
  };

  return (
    <Lab id="beat-rate-calc">
      <LabHeader eyebrow="Calculator" title="Beat Rate and Cents Difference">
        <PlayButton playing={isPlaying} label="Play both sines" onClick={handleToggleAudition} />
      </LabHeader>

      <Slider
        label="Volume"
        display={`${Math.round(volume * 250)}%`}
        icon={<LevelIcon muted={volume === 0} />}
        min={0} max={0.4} step={0.01} value={volume} onValue={setVolume}
        className="sm:max-w-xs"
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Frequency 1 Input Control */}
        <div className="space-y-3">
          <Slider
            label="Frequency 1 (f1)"
            display={`${freq1.toFixed(2)} Hz`}
            min={20} max={1000} step={0.01} value={freq1} onValue={setFreq1}
          />
          <div className="flex gap-2">
            <input
              aria-label="Frequency 1 in hertz"
              type="number"
              min="1"
              max="20000"
              step="0.1"
              value={freq1}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                if (!isNaN(val)) setFreq1(val);
              }}
              className={fieldClass('sm', 'font-mono')}
            />
            <OptionButton active={freq1 === 440} onClick={() => setFreq1(440)}>A440</OptionButton>
          </div>
        </div>

        {/* Frequency 2 Input Control */}
        <div className="space-y-3">
          <Slider
            label="Frequency 2 (f2)"
            display={`${freq2.toFixed(2)} Hz`}
            min={20} max={1000} step={0.01} value={freq2} onValue={setFreq2}
          />
          <div className="flex gap-2">
            <input
              aria-label="Frequency 2 in hertz"
              type="number"
              min="1"
              max="20000"
              step="0.1"
              value={freq2}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                if (!isNaN(val)) setFreq2(val);
              }}
              className={fieldClass('sm', 'font-mono')}
            />
            <OptionButton active={freq2 === 442} onClick={() => setFreq2(442)}>442</OptionButton>
          </div>
        </div>
      </div>

      {/* READOUT DASHBOARD */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-zinc-900">
        <Panel title="Beat rate">
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-display font-medium text-white transition-all">
              {beatRate.toFixed(3)}
            </span>
            <span className="text-xs font-mono text-zinc-400">Hz (beats per second)</span>
          </div>
          <p className="text-[10px] text-zinc-400 font-sans font-light leading-relaxed">
            |f1 − f2|: how many times per second the loudness of the two summed sines rises and falls.
          </p>
        </Panel>

        <Panel title="Cents difference">
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-display font-medium text-post-accent transition-all">
              {centsDiff.toFixed(2)}
            </span>
            <span className="text-xs font-mono text-zinc-400">cents</span>
          </div>
          <p className="text-[10px] text-zinc-400 font-sans font-light leading-relaxed">
            1200 × log2 of the higher frequency over the lower; a 12 EDO semitone is 100 cents.
          </p>
        </Panel>
      </div>
    </Lab>
  );
}
