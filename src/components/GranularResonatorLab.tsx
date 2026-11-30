import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Upload, Sliders, Sparkles, Activity } from 'lucide-react';
import { motion } from 'motion/react';
import { fadeOutAndClose } from '../lib/audio';
import { Lab, LabHeader, LevelIcon, Note, OptionButton, Panel, PlayButton, Progress, Readout, Slider } from './ui/Lab';

interface ResonatorFreq {
  freq: number;
  weight: number;
  label: string;
}

interface GrainParticle {
  id: number;
  x: number; // percentage source position
  y: number; // intensity
  size: number;
  age: number;
  maxAge: number;
  color: string;
}

export function GranularResonatorLab() {
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [volume, setVolume] = useState<number>(0.20);
  const [exciterSource, setExciterSource] = useState<'vocal' | 'guitar' | 'field' | 'upload'>('vocal');
  const [sourceName, setSourceName] = useState<string>('Synthetic vowel');
  
  // Granular Engine State
  const [grainPosition, setGrainPosition] = useState<number>(0.4); // 0.0 to 1.0 in the buffer
  const [grainSize, setGrainSize] = useState<number>(120); // 40ms to 350ms
  const [grainDensity, setGrainDensity] = useState<number>(20); // grains per second (8 to 45)
  const [grainPitch, setGrainPitch] = useState<number>(1.0); // 0.5x to 2.0x playback rate
  
  // Resonator Engine State
  const [resonanceQ, setResonanceQ] = useState<number>(45); // high Q = metallic rings
  const [feedbackLevel, setFeedbackLevel] = useState<number>(0.6); // feedback resonance loop
  const [resonatorAdapterRate, setResonatorAdapterRate] = useState<number>(75); // how fast resonators adapt (Hz)

  // Real-time Visual States
  const [activeHarmonics, setActiveHarmonics] = useState<ResonatorFreq[]>([]);
  const [particles, setParticles] = useState<GrainParticle[]>([]);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  // Web Audio Refs
  const audioCtxRef = useRef<AudioContext | null>(null);
  const mainGainNodeRef = useRef<GainNode | null>(null);
  const activeExciterBufferRef = useRef<AudioBuffer | null>(null);
  const uploadedAudioBufferRef = useRef<AudioBuffer | null>(null);
  
  // Resonator Node structures
  const biquadFiltersRef = useRef<BiquadFilterNode[]>([]);
  const feedbackGainNodesRef = useRef<GainNode[]>([]);
  const feedbackDelaysRef = useRef<DelayNode[]>([]);
  
  // Keep live slider parameters accessible to fast audio loop
  const paramsRef = useRef({
    grainPosition,
    grainSize,
    grainDensity,
    grainPitch,
    resonanceQ,
    feedbackLevel,
    exciterSource
  });

  useEffect(() => {
    paramsRef.current = {
      grainPosition,
      grainSize,
      grainDensity,
      grainPitch,
      resonanceQ,
      feedbackLevel,
      exciterSource
    };
  }, [grainPosition, grainSize, grainDensity, grainPitch, resonanceQ, feedbackLevel, exciterSource]);

  // The latest startAudio, for restarts that happen after a state change (a new source).
  const startRef = useRef<() => void>(() => {});
  const fileInputRef = useRef<HTMLInputElement>(null);
  const timerIdRef = useRef<any>(null);
  const pIdCounterRef = useRef<number>(0);

  // Stop everything safely
  const stopAudio = () => {
    if (timerIdRef.current) {
      clearTimeout(timerIdRef.current);
      timerIdRef.current = null;
    }
    // Fade out, then close the context: closing stops and frees every node, with no click.
    fadeOutAndClose(audioCtxRef.current, mainGainNodeRef.current);
    audioCtxRef.current = null;
    mainGainNodeRef.current = null;
    biquadFiltersRef.current = [];
    feedbackGainNodesRef.current = [];
    feedbackDelaysRef.current = [];

    setIsPlaying(false);
    setParticles([]);
  };

  useEffect(() => {
    return () => stopAudio();
  }, [exciterSource]);

  // Change the feedback of the running resonators
  useEffect(() => {
    const ctx = audioCtxRef.current;
    if (!ctx) return;
    feedbackGainNodesRef.current.forEach(node => {
      node.gain.setTargetAtTime(feedbackLevel * 0.9, ctx.currentTime, 0.03);
    });
  }, [feedbackLevel]);

  // Handle master volume adjustments in real-time
  useEffect(() => {
    if (mainGainNodeRef.current && audioCtxRef.current) {
      mainGainNodeRef.current.gain.setTargetAtTime(volume, audioCtxRef.current.currentTime, 0.05);
    }
  }, [volume]);

  // Setup live dynamically adapting Resonator Harmonics based on Selected Source
  const currentHarmonics = useMemo<ResonatorFreq[]>(() => {
    if (exciterSource === 'vocal') {
      return [
        { freq: 480, weight: 1.0, label: 'Formant F1' },
        { freq: 1150, weight: 0.8, label: 'Formant F2' },
        { freq: 2250, weight: 0.55, label: 'Formant F3' },
        { freq: 3100, weight: 0.35, label: 'Formant F4' },
        { freq: 4200, weight: 0.2, label: 'High band (sibilance)' }
      ];
    } else if (exciterSource === 'guitar') {
      // Harmonic series of A2 (110 Hz) (Rich metallic string structure)
      return [
        { freq: 110, weight: 1.0, label: 'Fundamental (A2)' },
        { freq: 220, weight: 0.9, label: '2nd Harmonic (Octave)' },
        { freq: 330, weight: 0.75, label: '3rd Harmonic (Octave + Perfect 5th)' },
        { freq: 440, weight: 0.65, label: '4th Harmonic (Double Octave)' },
        { freq: 550, weight: 0.5, label: '5th Harmonic (Major 3rd)' },
        { freq: 660, weight: 0.4, label: '6th Harmonic (Perfect 5th)' }
      ];
    } else if (exciterSource === 'field') {
      // Ethereal rain-induced microtonal crystal chimes (sparse non-harmonic peaks)
      return [
        { freq: 830, weight: 0.8, label: 'Peak 1' },
        { freq: 1450, weight: 0.95, label: 'Peak 2' },
        { freq: 2150, weight: 0.7, label: 'Peak 3' },
        { freq: 3880, weight: 0.5, label: 'Peak 4' },
        { freq: 6100, weight: 0.3, label: 'Peak 5' }
      ];
    } else {
      // For Custom Uploaded source, let's create dynamic synthetic peaks based on grain pitch adjustments
      const baseVal = Math.round(350 * grainPitch);
      return [
        { freq: baseVal, weight: 1.0, label: 'Base (350 Hz × pitch)' },
        { freq: baseVal * 1.5, weight: 0.8, label: 'Base × 1.5' },
        { freq: baseVal * 2.0, weight: 0.6, label: 'Base × 2' },
        { freq: baseVal * 2.5, weight: 0.4, label: 'Base × 2.5' },
        { freq: baseVal * 3.0, weight: 0.25, label: 'Base × 3' }
      ];
    }
  }, [exciterSource, grainPitch]);

  useEffect(() => {
    setActiveHarmonics(currentHarmonics);
  }, [currentHarmonics]);

  // Adjust resonator filter values in raw Nodes
  useEffect(() => {
    if (audioCtxRef.current && biquadFiltersRef.current.length > 0) {
      const activeCtx = audioCtxRef.current;
      currentHarmonics.forEach((harmonic, idx) => {
        const filterNode = biquadFiltersRef.current[idx];
        if (filterNode) {
          // Slide smoothly towards the target frequencies
          filterNode.frequency.setTargetAtTime(harmonic.freq, activeCtx.currentTime, 0.08);
          filterNode.Q.setTargetAtTime(resonanceQ, activeCtx.currentTime, 0.06);
          feedbackDelaysRef.current[idx]?.delayTime.setTargetAtTime(1 / harmonic.freq, activeCtx.currentTime, 0.08);
        }
      });
    }
  }, [currentHarmonics, resonanceQ]);

  // Generate Synthesized Buffers
  const generateVocalBuffer = (ctx: AudioContext): AudioBuffer => {
    const sr = ctx.sampleRate;
    const duration = 3.0; // 3 sec loop
    const buffer = ctx.createBuffer(1, sr * duration, sr);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < data.length; i++) {
      const time = i / sr;
      // Synthesize rhythmic speech syllables (swept formants)
      // "Ga-La-Ba-Ooo"
      const sweep = Math.sin(2 * Math.PI * 0.9 * time);
      const f1 = 400 + Math.max(0, sweep) * 400; // formant 1 sweep
      const f2 = 1200 + sweep * 600; // formant 2 sweep

      const pulse = Math.sin(2 * Math.PI * 110 * time) 
                  + 0.5 * Math.sin(2 * Math.PI * 220 * time)
                  + 0.2 * (Math.random() * 2 - 1); // rough vocal cords

      // Resonance filter emulation in writing
      const bandpassRes = Math.sin(2 * Math.PI * f1 * time) * 0.35 + Math.sin(2 * Math.PI * f2 * time) * 0.25;
      data[i] = pulse * bandpassRes * 0.35 * Math.max(0.1, Math.sin(2 * Math.PI * 1.8 * time));
    }
    return buffer;
  };

  const generateGuitarBuffer = (ctx: AudioContext): AudioBuffer => {
    const sr = ctx.sampleRate;
    const duration = 4.0;
    const buffer = ctx.createBuffer(1, sr * duration, sr);
    const data = buffer.getChannelData(0);

    // Evolving multi-string picking drone
    const notes = [110, 165, 220, 275]; // A major chord harmonics
    for (let i = 0; i < data.length; i++) {
      const time = i / sr;
      let val = 0;
      
      notes.forEach((freq, idx) => {
        const strokeEnv = Math.exp(-(time % 1.0) * (3.5 + idx));
        // Add metallic saw components
        const wave = Math.sin(2 * Math.PI * freq * time) 
                   + 0.3 * Math.sin(2 * Math.PI * freq * 2 * time)
                   + 0.1 * Math.sin(2 * Math.PI * freq * 4 * time);
        val += wave * strokeEnv * 0.2;
      });

      data[i] = val + (Math.random() * 2 - 1) * 0.015; // string dust friction
    }
    return buffer;
  };

  const generateFieldRainBuffer = (ctx: AudioContext): AudioBuffer => {
    const sr = ctx.sampleRate;
    const duration = 4.5;
    const buffer = ctx.createBuffer(1, sr * duration, sr);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < data.length; i++) {
      const time = i / sr;
      
      // Rain drops (exponential decay impulse envelope clicking)
      let val = 0;
      const densityFreq = 22; // rapid clicks
      const randomTrigger = Math.sin(2 * Math.PI * densityFreq * time + Math.sin(2 * Math.PI * 4 * time));
      
      if (randomTrigger > 0.85) {
        // High click
        val += (Math.random() * 2 - 1) * Math.exp(-(i % 1200) / 100) * 0.35;
      }
      
      // Wind rustle hum
      const rumble = Math.sin(2 * Math.PI * 45 * time) * 0.08;
      
      data[i] = val + (Math.random() * 2 - 1) * 0.04 + rumble;
    }
    return buffer;
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadProgress(12);
    setExciterSource('upload');
    setSourceName(file.name);

    try {
      const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
      const decodeCtx = new AudioCtxClass();
      const reader = new FileReader();

      reader.onload = async (evt) => {
        setUploadProgress(40);
        const arrayBuffer = evt.target?.result as ArrayBuffer;
        try {
          const decoded = await decodeCtx.decodeAudioData(arrayBuffer);
          uploadedAudioBufferRef.current = decoded;
          setUploadProgress(100);
          setTimeout(() => setUploadProgress(null), 850);
          
          if (isPlaying) {
            stopAudio();
            setTimeout(() => startRef.current(), 100);
          }
        } catch (err) {
          alert('Could not decode this audio file.');
          setUploadProgress(null);
        } finally {
          decodeCtx.close();
        }
      };
      reader.readAsArrayBuffer(file);
    } catch (err) {
      console.error(err);
      setUploadProgress(null);
    }
  };

  const startAudio = () => {
    try {
      const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtxClass) {
        alert('Web Audio API is not supported in this environment.');
        return;
      }

      const ctx = new AudioCtxClass();
      // iOS Safari can create the context suspended; resuming inside the tap unlocks audio.
      if (ctx.state === 'suspended') ctx.resume();
      audioCtxRef.current = ctx;

      // Master output gain
      const masterNode = ctx.createGain();
      masterNode.gain.setValueAtTime(volume, ctx.currentTime);
      masterNode.connect(ctx.destination);
      mainGainNodeRef.current = masterNode;

      // Populate targeted Exciter Buffer
      let expBuffer: AudioBuffer;
      if (exciterSource === 'upload') {
        if (!uploadedAudioBufferRef.current) {
          alert('Upload an audio file first, or pick one of the built-in sources.');
          ctx.close();
          audioCtxRef.current = null;
          return;
        }
        expBuffer = uploadedAudioBufferRef.current;
      } else if (exciterSource === 'vocal') {
        expBuffer = generateVocalBuffer(ctx);
      } else if (exciterSource === 'guitar') {
        expBuffer = generateGuitarBuffer(ctx);
      } else {
        expBuffer = generateFieldRainBuffer(ctx);
      }

      activeExciterBufferRef.current = expBuffer;

      // Setup parallel Resonator Nodes filter-bank
      // Each harmonic maps to a bandpass filtered path with positive feedback loops
      biquadFiltersRef.current = [];
      feedbackGainNodesRef.current = [];
      feedbackDelaysRef.current = [];

      currentHarmonics.forEach((harmonic) => {
        // High-Q bandpass
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(harmonic.freq, ctx.currentTime);
        filter.Q.setValueAtTime(resonanceQ, ctx.currentTime);

        const feedbackGain = ctx.createGain();
        feedbackGain.gain.setValueAtTime(feedbackLevel * 0.9, ctx.currentTime);

        // Feedback loop: Filter -> Delay (one period) -> FeedbackGain -> Filter.
        // Web Audio mutes any feedback cycle that has no DelayNode in it, so without the delay the
        // resonators were silent. A delay of one period also tunes the loop to the filter's own pitch.
        const feedbackDelay = ctx.createDelay(0.1);
        feedbackDelay.delayTime.setValueAtTime(1 / harmonic.freq, ctx.currentTime);
        filter.connect(feedbackDelay);
        feedbackDelay.connect(feedbackGain);
        feedbackGain.connect(filter);

        // Blend with master output
        filter.connect(masterNode);

        biquadFiltersRef.current.push(filter);
        feedbackGainNodesRef.current.push(feedbackGain);
        feedbackDelaysRef.current.push(feedbackDelay);
      });

      setIsPlaying(true);

      // Launch Granular scheduler loop. Each grain sets the time of the next one from the current density.
      let nextAt = performance.now();
      const nextGrain = () => {
        triggerGrainSchedule();
        const now = performance.now();
        nextAt = Math.max(now, nextAt + 1000 / paramsRef.current.grainDensity);
        timerIdRef.current = setTimeout(nextGrain, nextAt - now);
      };
      nextGrain();

    } catch (err) {
      console.error('Failed to initialize Granular Resonator engine', err);
    }
  };

  // Trigger individual small grain audio schedule
  const triggerGrainSchedule = () => {
    const ctx = audioCtxRef.current;
    const exciterBuffer = activeExciterBufferRef.current;
    if (!ctx || !exciterBuffer || ctx.state === 'closed') return;

    const {
      grainPosition: posVal,
      grainSize: sizeMs,
      grainPitch: pitchVal,
      resonanceQ: currentQ,
      feedbackLevel: fback
    } = paramsRef.current;

    // 1. Calculate boundaries of chunk. A grain of sizeSec seconds reads sizeSec × pitch seconds of the buffer.
    const duration = exciterBuffer.duration;
    const sizeSec = Math.min(sizeMs / 1000, duration / pitchVal);
    const readSec = sizeSec * pitchVal;
    const startOffset = Math.max(0, Math.min(duration - readSec, posVal * duration));

    // 2. Play micro source segment
    const grainNode = ctx.createBufferSource();
    grainNode.buffer = exciterBuffer;
    grainNode.playbackRate.setValueAtTime(pitchVal, ctx.currentTime);

    // Apply linear envelope fade-in/fade-out to avoid digital clicks
    const grainEnvelope = ctx.createGain();
    grainEnvelope.gain.setValueAtTime(0, ctx.currentTime);
    
    // Attack phase (10% of length)
    grainEnvelope.gain.linearRampToValueAtTime(0.4, ctx.currentTime + (sizeSec * 0.15));
    // Hold phase (70%)
    grainEnvelope.gain.setValueAtTime(0.4, ctx.currentTime + (sizeSec * 0.8));
    // Decay phase (20%)
    grainEnvelope.gain.linearRampToValueAtTime(0, ctx.currentTime + sizeSec);

    // Connect node through grain envelope
    grainNode.connect(grainEnvelope);

    // 3. ROUTE grain to active filters
    // Send grain in parallel to ALL resonators inside bank
    biquadFiltersRef.current.forEach((filterNode, idx) => {
      // Connect grain envelope to resonance bank input
      grainEnvelope.connect(filterNode);
    });

    // Start immediately. The third argument counts buffer time, so this plays for exactly sizeSec.
    try {
      grainNode.start(0, startOffset, readSec);
    } catch(err) {}

    // Add particle bubble representing live grain excitation
    const particleColor = exciterSource === 'vocal' ? '#d946ef' : // Fuchsia
                          exciterSource === 'guitar' ? '#3b82f6' :  // Blues
                          exciterSource === 'field' ? '#10b981' :   // Sage
                          '#f43f5e';                                // Upload Rose

    const newParticle: GrainParticle = {
      id: pIdCounterRef.current++,
      x: posVal * 100,
      y: 10 + Math.random() * 80,
      size: 4 + (sizeMs / 35),
      age: 0,
      maxAge: Math.max(10, Math.round(sizeMs / 15)),
      color: particleColor
    };

    setParticles(prev => [newParticle, ...prev.slice(0, 36)]);
  };

  // Perform dynamic progress decay of grain visualizer bubbles
  useEffect(() => {
    let animId: any;
    const updateParticles = () => {
      setParticles(prev => 
        prev
          .map(p => ({
            ...p,
            age: p.age + 1,
            // make bubbles float up & drift
            y: p.y - 1.2,
            x: p.x + (Math.sin(p.age * 0.1) * 0.3)
          }))
          .filter(p => p.age < p.maxAge)
      );
      animId = requestAnimationFrame(updateParticles);
    };

    if (isPlaying) {
      animId = requestAnimationFrame(updateParticles);
    }
    return () => cancelAnimationFrame(animId);
  }, [isPlaying]);

  const handleSourceToggle = (src: 'vocal' | 'guitar' | 'field' | 'upload') => {
    setExciterSource(src);
    let title = '';
    if (src === 'vocal') title = 'Synthetic vowel';
    else if (src === 'guitar') title = 'Synthetic guitar-like drone';
    else if (src === 'field') title = 'Synthetic rain and wind';
    else title = uploadedAudioBufferRef.current ? fileInputRef.current?.files?.[0]?.name || 'Uploaded file' : 'No file loaded';

    setSourceName(title);

    if (isPlaying) {
      stopAudio();
      setTimeout(() => startRef.current(), 100);
    }
  };

  startRef.current = startAudio;

  return (
    <Lab id="granular-resonator-lab">
      <LabHeader eyebrow="Granular resonator lab" title="Grains Into a Resonator Bank">
        <PlayButton playing={isPlaying} label="Play" onClick={() => { isPlaying ? stopAudio() : startAudio(); }} />
      </LabHeader>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        
        {/* Controls Layout column */}
        <div className="lg:col-span-5 space-y-6">
          
          {/* Signal Selection */}
          <Panel title="Source">
            
            <div className="grid grid-cols-2 gap-2">
              <OptionButton active={exciterSource === 'vocal'} onClick={() => handleSourceToggle('vocal')}>
                <Activity className="w-3 h-3" />
                Synth Vowel
              </OptionButton>
              
              <OptionButton active={exciterSource === 'guitar'} onClick={() => handleSourceToggle('guitar')}>
                <Sliders className="w-3 h-3" />
                Guitar-like Drone
              </OptionButton>

              <OptionButton active={exciterSource === 'field'} onClick={() => handleSourceToggle('field')}>
                <Sparkles className="w-3 h-3" />
                Rain
              </OptionButton>

              <OptionButton active={exciterSource === 'upload'} onClick={() => { fileInputRef.current?.click(); }}>
                <Upload className="w-3 h-3" />
                {uploadedAudioBufferRef.current ? 'Upload Another' : 'Upload File'}
              </OptionButton>
            </div>

            <input 
              type="file" 
              ref={fileInputRef} 
              onChange={handleFileUpload} 
              accept="audio/*" 
              className="hidden" 
            />

            {uploadProgress !== null && <Progress label="Loading file" value={uploadProgress} />}

            <Readout label="Source">{sourceName}</Readout>
          </Panel>

          {/* Granular Parameter Suite */}
          <Panel title="Granular Parameters">

            {/* Slider 1: Position */}
            <Slider
              label="Grain position"
              display={`${Math.round(grainPosition * 100)}%`}
              min={0} max={0.95} step={0.02} value={grainPosition} onValue={setGrainPosition}
              hint="Where in the source each grain starts, as a percentage of its length (0–95%)."
            />

            {/* Slider 2: Size */}
            <Slider
              label="Grain size"
              display={`${grainSize} ms`}
              min={40} max={350} step={5} value={grainSize} onValue={setGrainSize}
              hint="Length of each grain, 40–350 ms, with a short fade in and out."
            />

            {/* Slider 3: Density */}
            <Slider
              label="Grain density"
              display={`${grainDensity} grains/s`}
              min={8} max={45} step={1} value={grainDensity} onValue={setGrainDensity}
              hint="Grains started per second, 8–45."
            />

            {/* Slider 4: Pitch rate */}
            <Slider
              label="Grain pitch (playback rate)"
              display={`${grainPitch.toFixed(2)}x`}
              min={0.5} max={2} step={0.05} value={grainPitch} onValue={setGrainPitch}
              hint="Playback rate of each grain, 0.5–2× (an octave down to an octave up). For an uploaded file it also moves the resonator frequencies."
            />

          </Panel>

          {/* Resonator feedback parameters */}
          <Panel title="Resonators">
            
            {/* Resonance Q slider */}
            <Slider
              label="Resonator Q"
              display={resonanceQ}
              min={10} max={120} step={2} value={resonanceQ} onValue={setResonanceQ}
              hint="Q of the bandpass resonators, 10–120. Higher Q gives a narrower band and a longer ring."
            />

            {/* Feedback level slider */}
            <Slider
              label="Feedback"
              display={`${Math.round(feedbackLevel * 100)}%`}
              min={0} max={0.95} step={0.05} value={feedbackLevel} onValue={setFeedbackLevel}
              hint="Share of each resonator's output fed back into it through a one-period delay, 0–95%; more feedback rings longer."
            />

            {/* Volume controls */}
            <Slider
              label="Output level"
              display={`${Math.round(volume * 100)}%`}
              min={0} max={0.4} step={0.02} value={volume} onValue={setVolume}
              icon={<LevelIcon muted={volume === 0} />}
            />
          </Panel>

        </div>

        {/* Visualizer output: Right panel */}
        <div className="lg:col-span-7 space-y-6">
          
          {/* Timeline and Bubbles cloud */}
          <Panel title="Grains (by position in source)" className="space-y-3">

            {/* Interactive Timeline scanner display */}
            <div className="h-[120px] bg-black border border-zinc-900 relative overflow-hidden rounded-sm flex items-center justify-center">
              
              {/* Vertical grids representing 4 beats */}
              <div className="absolute inset-0 grid grid-cols-4 pointer-events-none">
                <div className="border-r border-zinc-900 height-full" />
                <div className="border-r border-zinc-900 height-full" />
                <div className="border-r border-zinc-900 height-full" />
                <div className="border-r border-zinc-900 height-full" />
              </div>

              {/* Visualized particles (Grain triggers) */}
              {particles.map(p => (
                <div
                  key={p.id}
                  className="absolute rounded-full pointer-events-none transform -translate-x-1/2 -translate-y-1/2 shadow-sm transition-opacity"
                  style={{
                    left: `${p.x}%`,
                    top: `${p.y}%`,
                    width: `${p.size}px`,
                    height: `${p.size}px`,
                    backgroundColor: p.color,
                    opacity: 1.0 - (p.age / p.maxAge),
                    boxShadow: `0 0 10px ${p.color}30`
                  }}
                />
              ))}

              {/* Glowing positional scanner cursor */}
              <div 
                className="absolute top-0 bottom-0 w-[2px] bg-post-accent pointer-events-none" 
                style={{ left: `${grainPosition * 100}%` }}
              >
                <div className="absolute -top-1 -left-1 w-2 h-2 rounded-full bg-white shadow-[0_0_8px] shadow-post-accent" />
              </div>

              {/* Guide prompt when empty list */}
              {!isPlaying && (
                <div className="text-zinc-650 font-mono text-[10px] uppercase tracking-wider text-center pointer-events-none z-10 px-4">
                  [ STOPPED // PRESS PLAY TO SEE GRAINS ]
                </div>
              )}
            </div>

            <div className="flex justify-between items-center text-[10px] font-mono text-zinc-650">
              <span>START OF SOURCE</span>
              <span>END OF SOURCE</span>
            </div>
          </Panel>

          {/* Tuning Adapting Resonators list */}
          <Panel title="Resonator Frequencies">

            {/* Active vibrating strings representation */}
            <div className="space-y-3 pt-1">
              {activeHarmonics.map((harmonic, idx) => {
                
                // Represent harmonic values visually
                // String frequency controls visual vibrating animation speed
                const speed = 1.0 / (harmonic.freq * 0.002);
                const isPulse = isPlaying && particles.length > 0;

                return (
                  <div key={harmonic.label} className="space-y-1">
                    <div className="flex justify-between text-[10px] font-mono">
                      <span className="text-zinc-300 font-medium">{harmonic.label}</span>
                      <span className="text-post-accent font-bold">{harmonic.freq} Hz</span>
                    </div>

                    {/* Elastic wire layout representing resonance */}
                    <div className="relative h-2.5 bg-zinc-950 rounded-sm overflow-hidden flex items-center justify-center border border-zinc-900">
                      
                      {/* Resonant string vector */}
                      <svg width="100%" height="10" className="absolute select-none pointer-events-none">
                        <path
                          d="M0 5 Q225 5 450 5"
                          fill="none"
                          className={isPulse ? 'stroke-post-accent' : 'stroke-zinc-800'}
                          strokeWidth="1.5"
                        />
                        {isPulse && (
                          <motion.path
                            key={`swing-${idx}`}
                            d="M0 5 Q225 2 450 5"
                            fill="none"
                            className="stroke-post-accent"
                            strokeWidth="1.5"
                            animate={{
                              d: ["M0 5 Q225 1 450 5", "M0 5 Q225 9 450 5", "M0 5 Q225 5 450 5"]
                            }}
                            transition={{
                              repeat: Infinity,
                              duration: speed,
                              ease: "easeInOut"
                            }}
                          />
                        )}
                      </svg>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex justify-between items-center text-[10px] font-mono text-zinc-500 pt-2 border-t border-zinc-900">
              <span className="uppercase tracking-wider">Built-in sources: fixed presets</span>
              <span className="uppercase tracking-wider">Upload: follows grain pitch</span>
            </div>
          </Panel>

          {/* Interactive Information Panel */}
          <Note title="How it works">
                <p>
                  The source isn't played directly. It is cut into grains, and each grain is sent in parallel into five or six bandpass resonators with feedback, so what you hear is the resonators ringing, not the grains themselves.
                </p>
                <p>
                  The resonator frequencies are presets for each built-in source. For an uploaded file they are 350 Hz times the grain pitch and 1.5, 2, 2.5 and 3 times that. They don't follow the spectrum of the audio.
                </p>
          </Note>

        </div>

      </div>
    </Lab>
  );
}
