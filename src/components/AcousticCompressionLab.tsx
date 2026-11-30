import React, { useState, useEffect, useRef } from 'react';
import { Upload, Activity, RefreshCw, Zap } from 'lucide-react';
import { motion } from 'motion/react';
import { bandBins, fadeOutAndClose, rampGain } from '../lib/audio';
import { Lab, LabHeader, LevelIcon, Note, OptionButton, Panel, PlayButton, Progress, Readout, Slider } from './ui/Lab';

interface BandConfig {
  freq: number;
  label: string;
}

const BANDS: BandConfig[] = [
  { freq: 150, label: '150 Hz' },
  { freq: 300, label: '300 Hz' },
  { freq: 600, label: '600 Hz' },
  { freq: 1200, label: '1.2 kHz' },
  { freq: 2200, label: '2.2 kHz' },
  { freq: 4000, label: '4 kHz' },
  { freq: 7000, label: '7 kHz' },
  { freq: 12000, label: '12 kHz' }
];

export function AcousticCompressionLab() {
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [volume, setVolume] = useState<number>(0.20);
  const [selectedSource, setSelectedSource] = useState<'melody' | 'drumbeat' | 'vocal' | 'upload'>('melody');
  const [sourceName, setSourceName] = useState<string>('Synthetic chord pad');
  
  // Acoustic Compression Parameters
  const [compressionRatio, setCompressionRatio] = useState<number>(0.60); // 0 (none) to 1 (extreme)
  const [allowedBands, setAllowedBands] = useState<number>(3); // 1 to 8 bands allowed simultaneously
  const [temporalResolution, setTemporalResolution] = useState<number>(8); // Update speed: 1 (super slow, blocky) to 15 (fluid real-time)
  const [resynthesisMode, setResynthesisMode] = useState<'filtered' | 'sinebank'>('filtered');

  // What the audio loop reads, so it always sees the current slider values.
  const paramsRef = useRef({ compressionRatio, allowedBands, temporalResolution });
  paramsRef.current = { compressionRatio, allowedBands, temporalResolution };

  // Real-time signals state for visual render
  const [inputBandLevels, setInputBandLevels] = useState<number[]>(new Array(8).fill(0));
  const [compressedBandLevels, setCompressedBandLevels] = useState<number[]>(new Array(8).fill(0));
  const [activeBandIndicators, setActiveBandIndicators] = useState<boolean[]>(new Array(8).fill(true));
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  // Audio Context and Core Graph nodes refs
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  
  // Signal Splitters: analyzer for source inputs
  const srcAnalyserRef = useRef<AnalyserNode | null>(null);
  const uploadedAudioBufferRef = useRef<AudioBuffer | null>(null);
  // The latest startAudio, for restarts that happen after a state change (a new source).
  const startRef = useRef<() => void>(() => {});
  const fileInputRef = useRef<HTMLInputElement>(null);
  const animationFrameRef = useRef<number | null>(null);

  // Parallel filter banks & dynamic controllers
  const filterNodesRef = useRef<BiquadFilterNode[]>([]);
  const gainNodesRef = useRef<GainNode[]>([]);
  const oscillatorNodesRef = useRef<OscillatorNode[]>([]);

  // Keep track of temporal update timing
  const lastUpdateTimeRef = useRef<number>(0);
  const previousGainsRef = useRef<number[]>(new Array(8).fill(0));

  const stopAudio = () => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    // Fade out, then close the context: closing stops and frees every node, with no click.
    fadeOutAndClose(audioCtxRef.current, masterGainRef.current);
    audioCtxRef.current = null;
    masterGainRef.current = null;
    sourceRef.current = null;
    filterNodesRef.current = [];
    gainNodesRef.current = [];
    oscillatorNodesRef.current = [];

    setIsPlaying(false);
    setInputBandLevels(new Array(8).fill(0));
    setCompressedBandLevels(new Array(8).fill(0));
    setActiveBandIndicators(new Array(8).fill(true));
  };

  useEffect(() => {
    return () => stopAudio();
  }, [resynthesisMode]);

  // Handle master volume adjustments in real-time
  useEffect(() => {
    if (masterGainRef.current && audioCtxRef.current) {
      masterGainRef.current.gain.setTargetAtTime(volume, audioCtxRef.current.currentTime, 0.05);
    }
  }, [volume]);

  // Synthetic loop synthesizers helper
  const createMelodicLoopBuffer = (ctx: AudioContext): AudioBuffer => {
    const sampleRate = ctx.sampleRate;
    const duration = 5.0; 
    const totalSamples = sampleRate * duration;
    const buffer = ctx.createBuffer(1, totalSamples, sampleRate);
    const data = buffer.getChannelData(0);

    // Dynamic evolving polyphonic chord pad
    // Cmaj9 -> Am9 -> Fmaj7 -> G7sus4
    const chords = [
      [130.81, 196.00, 261.63, 293.66, 329.63], // Cmaj9
      [110.00, 165.00, 220.00, 261.63, 311.13], // Am9
      [87.31, 130.81, 174.61, 218.08, 261.63],  // Fmaj7
      [98.00, 146.83, 196.00, 246.94, 293.66]   // G7sus4
    ];

    for (let i = 0; i < totalSamples; i++) {
      const time = i / sampleRate;
      const chordIndex = Math.floor(time / (duration / chords.length)) % chords.length;
      const activeChord = chords[chordIndex];
      
      let val = 0;
      activeChord.forEach((freq, idx) => {
        // Soft phase-shifted wave shapes to generate dense spectrum
        const mod = Math.sin(2 * Math.PI * 0.2 * time + idx);
        const pitchShift = freq + mod * (freq * 0.005); // light chorus/vibrato
        const harmonicEnv = 1.0 - (0.15 * idx); // weaker higher notes
        
        // Complex rich triangle wave mix
        const wave = Math.sin(2 * Math.PI * pitchShift * time) 
                   + 0.4 * Math.sin(6 * Math.PI * pitchShift * time)
                   + 0.15 * Math.sin(10 * Math.PI * pitchShift * time);
        
        val += wave * harmonicEnv;
      });

      // Smooth envelope transitions at boundaries
      const segmentTime = time % (duration / chords.length);
      const segDuration = duration / chords.length;
      let fadeEnv = 1.0;
      if (segmentTime < 0.25) {
        fadeEnv = segmentTime / 0.25; // fade in note
      } else if (segmentTime > segDuration - 0.25) {
        fadeEnv = (segDuration - segmentTime) / 0.25; // fade out note
      }

      data[i] = val * 0.16 * fadeEnv;
    }
    return buffer;
  };

  const createDrumbeatLoopBuffer = (ctx: AudioContext): AudioBuffer => {
    const sampleRate = ctx.sampleRate;
    const duration = 4.0;
    const totalSamples = sampleRate * duration;
    const buffer = ctx.createBuffer(1, totalSamples, sampleRate);
    const data = buffer.getChannelData(0);

    const bpm = 125;
    const beatLen = sampleRate * (60 / bpm);

    for (let i = 0; i < totalSamples; i++) {
      const relativeSample = i % beatLen;
      const time = relativeSample / sampleRate;
      const beatNum = Math.floor(i / beatLen);
      
      let val = 0;

      // Heavy resonant kick drum
      const kickFreq = 160 * Math.exp(-time * 52);
      const kickEnv = Math.exp(-time * 16);
      if (kickFreq > 40) {
        val += Math.sin(2 * Math.PI * kickFreq * time) * kickEnv * 0.65;
      }

      // Snappy noise rimshot on beat 2 & 4
      if (beatNum % 2 === 1) {
        const rimEnv = Math.exp(-time * 35);
        const rimNoise = (Math.random() * 2 - 1) * rimEnv * 0.22;
        const rimTone = Math.sin(2 * Math.PI * 450 * time) * Math.exp(-time * 120) * 0.15;
        val += rimNoise + rimTone;
      }

      // Sizzling metallic hi-hat patterns
      const hatIndex = Math.floor(i / (beatLen / 4)) % 4; // subdivision
      if (hatIndex % 2 === 1) {
        const hEnv = Math.exp(-(i % (beatLen / 4)) / sampleRate * 90);
        val += (Math.random() * 2 - 1) * hEnv * 0.12;
      }

      data[i] = Math.max(-1.0, Math.min(1.0, val));
    }
    return buffer;
  };

  const createCyberVoiceLoopBuffer = (ctx: AudioContext): AudioBuffer => {
    const sampleRate = ctx.sampleRate;
    const duration = 4.8;
    const totalSamples = sampleRate * duration;
    const buffer = ctx.createBuffer(1, totalSamples, sampleRate);
    const data = buffer.getChannelData(0);

    // Multi-formant electronic vocoded syllables "Acoustic-Compression-Acoustic-Simpler"
    const pitch = 95; // F2 base pitch
    for (let i = 0; i < totalSamples; i++) {
      const time = i / sampleRate;
      
      // Words gates rhythmic pattern
      const wordEnvelope = Math.max(0, Math.sin(2 * Math.PI * 0.83 * time)) * 0.6
                        + Math.max(0, Math.sin(4 * Math.PI * 1.66 * time)) * 0.35;
      
      // Vibrato
      const vib = Math.sin(2 * Math.PI * 6.5 * time) * 1.5;
      
      // Formant filters sweeps representing vowel sounds
      const vowelFreq1 = 450 + 250 * Math.sin(2 * Math.PI * 1.2 * time);
      const vowelFreq2 = 1800 - 400 * Math.cos(2 * Math.PI * 1.2 * time);

      const signal = Math.sin(2 * Math.PI * (pitch + vib) * time)
                   + 0.4 * Math.sin(2 * Math.PI * (pitch * 2 + vib) * time)
                   + 0.15 * Math.sin(2 * Math.PI * (pitch * 4 + vib) * time);

      // Simple analog resonator band modeling
      const reso = Math.sin(2 * Math.PI * vowelFreq1 * time) * 0.4
                 + Math.sin(2 * Math.PI * vowelFreq2 * time) * 0.35;

      data[i] = signal * reso * wordEnvelope * 0.45;
    }
    return buffer;
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadProgress(15);
    setSelectedSource('upload');
    setSourceName(file.name);

    try {
      const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
      const parserCtx = new AudioCtxClass();
      const reader = new FileReader();

      reader.onload = async (evt) => {
        setUploadProgress(45);
        const arrayBuffer = evt.target?.result as ArrayBuffer;
        try {
          const decoded = await parserCtx.decodeAudioData(arrayBuffer);
          uploadedAudioBufferRef.current = decoded;
          setUploadProgress(100);
          setTimeout(() => setUploadProgress(null), 800);
          
          if (isPlaying) {
            stopAudio();
            setTimeout(() => startRef.current(), 150);
          }
        } catch (err) {
          alert('Could not decode this audio file.');
          setUploadProgress(null);
        } finally {
          parserCtx.close();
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
        alert('This browser does not support the Web Audio API.');
        return;
      }

      const ctx = new AudioCtxClass();
      // iOS Safari can create the context suspended; resuming inside the tap unlocks audio.
      if (ctx.state === 'suspended') ctx.resume();
      audioCtxRef.current = ctx;

      // Master output level gain
      const masterNode = ctx.createGain();
      masterNode.gain.setValueAtTime(volume, ctx.currentTime);
      masterNode.connect(ctx.destination);
      masterGainRef.current = masterNode;

      // Choose buffer source
      let sourceBuffer: AudioBuffer;
      if (selectedSource === 'upload') {
        if (!uploadedAudioBufferRef.current) {
          alert("Upload an audio file first, or pick one of the built-in sources.");
          ctx.close();
          audioCtxRef.current = null;
          return;
        }
        sourceBuffer = uploadedAudioBufferRef.current;
      } else if (selectedSource === 'melody') {
        sourceBuffer = createMelodicLoopBuffer(ctx);
      } else if (selectedSource === 'drumbeat') {
        sourceBuffer = createDrumbeatLoopBuffer(ctx);
      } else {
        sourceBuffer = createCyberVoiceLoopBuffer(ctx);
      }

      const playSourceNode = ctx.createBufferSource();
      playSourceNode.buffer = sourceBuffer;
      playSourceNode.loop = true;

      // Setup Input Monitoring Analyser
      const rawAnalyser = ctx.createAnalyser();
      rawAnalyser.fftSize = 2048; // bins of about 23 Hz, enough to tell the 150 and 300 Hz bands apart
      playSourceNode.connect(rawAnalyser);
      srcAnalyserRef.current = rawAnalyser;

      // Connect source to filters/modulators
      filterNodesRef.current = [];
      gainNodesRef.current = [];
      oscillatorNodesRef.current = [];

      BANDS.forEach((band, idx) => {
        // Multi-channel bandpass splits
        const bpFilter = ctx.createBiquadFilter();
        bpFilter.type = 'bandpass';
        bpFilter.frequency.value = band.freq;
        bpFilter.Q.value = 3.5; // Distinct channels with minimal overlaps

        // Output levels
        const channelGain = ctx.createGain();
        channelGain.gain.value = 0.05;

        if (resynthesisMode === 'filtered') {
          // Mode A: Splice original audio directly using bands
          playSourceNode.connect(bpFilter);
          bpFilter.connect(channelGain);
          channelGain.connect(masterNode);
        } else {
          // Mode B: Sine wave additive resynthesis
          // Pure oscillators tracking energy instead of source leak
          const sineOsc = ctx.createOscillator();
          sineOsc.type = 'sine';
          sineOsc.frequency.value = band.freq;
          
          sineOsc.connect(channelGain);
          channelGain.connect(masterNode);
          sineOsc.start();
          
          oscillatorNodesRef.current.push(sineOsc);
        }

        // Store references
        filterNodesRef.current.push(bpFilter);
        gainNodesRef.current.push(channelGain);
      });

      // Launch source player
      playSourceNode.start();
      sourceRef.current = playSourceNode;
      setIsPlaying(true);

      // Trigger compression DSP analysis frame loop
      lastUpdateTimeRef.current = 0;
      previousGainsRef.current = new Array(8).fill(0);
      runCompressionLoop(ctx, rawAnalyser, gainNodesRef.current);

    } catch (err) {
      console.error('Failed to construct Acoustic Compression Audio graph', err);
    }
  };

  const runCompressionLoop = (
    ctx: AudioContext, 
    analyser: AnalyserNode, 
    bandGains: GainNode[]
  ) => {
    const fData = new Uint8Array(analyser.frequencyBinCount);
    const bins = bandBins(BANDS.map(b => b.freq), ctx.sampleRate, analyser.fftSize);

    const update = (timestamp: number) => {
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') return;

      analyser.getByteFrequencyData(fData);
      const { compressionRatio, allowedBands, temporalResolution } = paramsRef.current;

      // Extract raw levels in our 8 bands
      const rawCurrentLevels = new Array(8).fill(0);

      bins.forEach(([first, end], b) => {
        let sum = 0;
        for (let i = first; i < end; i++) sum += fData[i];
        rawCurrentLevels[b] = Math.min(1.0, sum / (end - first) / 175);
      });

      setInputBandLevels(rawCurrentLevels);

      // --- ACOUSTIC COMPRESSION MATH ---
      
      // Rule 1: Temporal resolution decimation (Sample-and-Hold / Time-step blockiness)
      // Determine update interval based on temporalResolution slider
      // Lower resolution means blockier updates
      const minIntervalMs = 1500 / temporalResolution; // 100ms fluid to 1.5s blocky
      const timeSinceLast = timestamp - lastUpdateTimeRef.current;
      
      let finalBandGains = [...previousGainsRef.current];

      if (timeSinceLast >= minIntervalMs || lastUpdateTimeRef.current === 0) {
        lastUpdateTimeRef.current = timestamp;

        // Pair each band's current energy with its original index for sorting
        const indexedBands = rawCurrentLevels.map((lvl, index) => ({ lvl, index }));

        // Rule 2: Band Capping (Complexity constraint)
        // Select the top N strongest bands, silence the rest to squeeze information structure
        // If allowedBands is 3, only 3 bands can pass!
        const sortedBands = [...indexedBands].sort((a, b) => b.lvl - a.lvl);
        
        const activeIndicators = new Array(8).fill(false);
        const processedLevels = new Array(8).fill(0);

        // Turn on the top 'allowedBands' only
        for (let i = 0; i < allowedBands; i++) {
          if (sortedBands[i] && sortedBands[i].lvl > 0.05) {
            const idx = sortedBands[i].index;
            activeIndicators[idx] = true;
            
            // Rule 3: Compression scaling (compressionRatio)
            // If compression ratio is high, we push amplitude values into coarser visual steps (quantizing amplitude)
            let val = sortedBands[i].lvl;
            if (compressionRatio > 0.1) {
              const steps = Math.max(2, Math.round(15 * (1 - compressionRatio))); // fewer steps at higher compression
              val = Math.round(val * steps) / steps;
            }

            processedLevels[idx] = val;
          }
        }

        finalBandGains = processedLevels;
        setActiveBandIndicators(activeIndicators);
        previousGainsRef.current = processedLevels;

        // Boost factor to make low allowedBands counts louder, maintaining perception volume
        const makeupGain = 1.0 + (8 - allowedBands) * 0.22;
        bandGains.forEach((gainNode, idx) => {
          const target = processedLevels[idx] * makeupGain * (resynthesisMode === 'sinebank' ? 0.35 : 1.35);
          // Short enough to keep the steps of a slow update rate audible as steps.
          rampGain(gainNode.gain, target, ctx);
        });
      }

      setCompressedBandLevels(finalBandGains);

      animationFrameRef.current = requestAnimationFrame(update);
    };

    animationFrameRef.current = requestAnimationFrame(update);
  };

  const handleSourceSelect = (src: 'melody' | 'drumbeat' | 'vocal' | 'upload') => {
    setSelectedSource(src);
    let title = '';
    if (src === 'melody') title = 'Synthetic chord pad';
    else if (src === 'drumbeat') title = 'Synthetic drum loop (125 BPM)';
    else if (src === 'vocal') title = 'Synthetic voice';
    else title = uploadedAudioBufferRef.current ? fileInputRef.current?.files?.[0]?.name || 'Uploaded file' : 'No file loaded';

    setSourceName(title);

    if (isPlaying) {
      stopAudio();
      setTimeout(() => startRef.current(), 100);
    }
  };

  startRef.current = startAudio;

  return (
    <Lab id="acoustic-compression-lab">
      <LabHeader eyebrow="Acoustic compression lab" title="Eight-Band Spectral Compressor">
        <PlayButton playing={isPlaying} label="Play" onClick={() => { isPlaying ? stopAudio() : startAudio(); }} />
      </LabHeader>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        
        {/* Parameters: Left panel */}
        <div className="lg:col-span-5 space-y-6">
          
          {/* Loop Source Selector */}
          <Panel title="Source">
            
            <div className="grid grid-cols-2 gap-2">
              <OptionButton active={selectedSource === 'melody'} onClick={() => handleSourceSelect('melody')}>
                <Activity className="w-3 h-3" />
                Chord Pad
              </OptionButton>
              
              <OptionButton active={selectedSource === 'drumbeat'} onClick={() => handleSourceSelect('drumbeat')}>
                <Zap className="w-3 h-3" />
                Drum Loop
              </OptionButton>

              <OptionButton active={selectedSource === 'vocal'} onClick={() => handleSourceSelect('vocal')}>
                <RefreshCw className="w-3 h-3" />
                Synth Voice
              </OptionButton>

              <OptionButton active={selectedSource === 'upload'} onClick={() => { fileInputRef.current?.click(); }}>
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

            {uploadProgress !== null && <Progress label="Decoding file" value={uploadProgress} />}

            <Readout label="Source">{sourceName}</Readout>
          </Panel>

          {/* Decimator Parameters */}
          <Panel title="Parameters">

            {/* Selector: Resynthesis Method */}
            <div className="space-y-1.5">
              <span className="text-zinc-400 font-mono text-[11px] block uppercase">Output Mode</span>
              <div className="grid grid-cols-2 gap-2">
                <OptionButton active={resynthesisMode === 'filtered'} onClick={() => setResynthesisMode('filtered')} title="Plays the original audio through the open bands. Switching mode stops playback.">
                  Filtered
                </OptionButton>
                <OptionButton active={resynthesisMode === 'sinebank'} onClick={() => setResynthesisMode('sinebank')} title="Replaces each band with a sine wave at its centre frequency. Switching mode stops playback.">
                  Sine Bank
                </OptionButton>
              </div>
            </div>

            {/* Slider 1: Allowed simultaneous bands */}
            <Slider
              label="Band cap"
              display={`${allowedBands} / 8 bands`}
              min={1} max={8} step={1} value={allowedBands} onValue={setAllowedBands}
              hint="How many of the loudest bands are let through, 1–8; bands below 5% level are muted anyway."
            />

            {/* Slider 2: Envelope Amplitude Quantization Ratio */}
            <Slider
              label="Amplitude resolution"
              display={`${Math.round(compressionRatio * 100)}%`}
              min={0} max={0.95} step={0.05} value={compressionRatio} onValue={setCompressionRatio}
              hint="Higher values round band levels to fewer steps (13 at 15%, 2 at 95%; no rounding at 10% or below)."
            />

            {/* Slider 3: Temporal Frame rate Resolution */}
            <Slider
              label="Update rate"
              display={`${(temporalResolution / 1.5).toFixed(1)} Hz`}
              min={1} max={15} step={1} value={temporalResolution} onValue={setTemporalResolution}
              hint="How often band levels are recalculated, from every 1.5 s to every 100 ms; in between they are held."
            />

            {/* Master Gain Volume */}
            <Slider
              label="Output level"
              display={`${Math.round(volume * 100)}%`}
              min={0} max={0.4} step={0.02} value={volume} onValue={setVolume}
              icon={<LevelIcon muted={volume === 0} />}
            />
          </Panel>
        </div>

        {/* Visualizer: Right Panel */}
        <div className="lg:col-span-7 space-y-5">
          <Panel title="Band levels: input and output">

            {/* Matrix comparison blocks */}
            <div className="space-y-4">
              {BANDS.map((band, idx) => {
                const isApproved = activeBandIndicators[idx];
                const rawLvl = inputBandLevels[idx];
                const compressedLvl = compressedBandLevels[idx];

                const rawPercent = Math.round(rawLvl * 100);
                const compressedPercent = Math.round(compressedLvl * 100);

                return (
                  <div key={band.label} className={`space-y-1.5 transition-opacity duration-200 ${isApproved ? 'opacity-100' : 'opacity-60'}`}>
                    {/* Channel tags */}
                    <div className="flex justify-between items-center text-[10px] font-mono">
                      <div className="flex items-center gap-1.5">
                        <div className={`w-1.5 h-1.5 rounded-full ${isApproved ? 'bg-post-accent' : 'bg-zinc-800'}`} />
                        <span className={`${isApproved ? 'text-zinc-200' : 'text-zinc-500'} font-medium`}>{band.label}</span>
                      </div>
                      
                      <div className="flex gap-4 text-[10px] text-zinc-500">
                        <span>IN: <strong className="font-normal text-zinc-400">{rawPercent}%</strong></span>
                        <span>OUT: <strong className="font-normal text-post-accent">{compressedPercent}%</strong></span>
                      </div>
                    </div>

                    {/* Coupled Slider display comparison */}
                    <div className="relative h-3.5 bg-zinc-950 border border-zinc-900 rounded-sm overflow-hidden flex items-center justify-between">
                      {/* Original spectral value tracking (Dashed thin backdrop) */}
                      <div 
                        className="absolute left-0 top-0 bottom-0 bg-zinc-900/80 border-r border-post-accent/20 transition-all duration-100" 
                        style={{ width: `${rawPercent}%` }} 
                      />

                      {/* Decimated Compressed output value (Colored block) */}
                      <motion.div 
                        className="h-full absolute left-0 top-0 bottom-0 bg-gradient-to-r from-post-accent/60 to-post-accent opacity-75"
                        style={{ width: `${compressedPercent}%` }}
                        transition={{ type: 'spring', stiffness: 220, damping: 25 }}
                      />

                      {/* Indicator tag label layer */}
                      <span className="absolute right-2 font-mono text-[10px] text-zinc-400 leading-none">
                        {isApproved ? 'OPEN' : 'MUTED'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex justify-between items-center text-[10px] font-mono text-zinc-500 pt-2 border-t border-zinc-900">
              <span className="uppercase tracking-wider">Grey bar: input level</span>
              <span className="uppercase tracking-wider">Coloured bar: level let through</span>
            </div>
          </Panel>

          {/* Extra conceptual guide section */}
          <Note title="How this differs from a normal compressor">
                <p>
                  A normal compressor turns the signal down when it goes over a threshold, which reduces dynamic range. This one reduces spectral detail instead: it measures the level in eight bands, lets only the loudest few through, rounds their levels to a few steps and holds them between updates. Make-up gain rises as fewer bands are allowed, so the output stays at roughly the same loudness.
                </p>
                <p>
                  With tight settings the sound is reduced to a few fixed bands switching on and off, closer to a crude channel vocoder than to the original, though the rhythm of the input still comes through.
                </p>
          </Note>

        </div>

      </div>
    </Lab>
  );
}
