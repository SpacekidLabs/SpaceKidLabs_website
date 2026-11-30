import React, { useState, useEffect, useRef } from 'react';
import { Upload, Sparkles, RefreshCw, Layers } from 'lucide-react';
import { motion } from 'motion/react';
import { bandBins, fadeOutAndClose } from '../lib/audio';
import { Lab, LabHeader, LevelIcon, Note, OptionButton, Panel, PlayButton, Progress, Readout, Slider } from './ui/Lab';

const FREQ_BANDS = [
  { label: 'Band 1', freq: 120, range: '120 Hz' },
  { label: 'Band 2', freq: 350, range: '350 Hz' },
  { label: 'Band 3', freq: 800, range: '800 Hz' },
  { label: 'Band 4', freq: 1800, range: '1800 Hz' },
  { label: 'Band 5', freq: 4000, range: '4000 Hz' },
  { label: 'Band 6', freq: 9000, range: '9000 Hz' }
];

export function NoiseFossilLab() {
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [volume, setVolume] = useState<number>(0.15);
  const [carvingMode, setCarvingMode] = useState<'negative' | 'positive'>('negative');
  const [carveDepth, setCarveDepth] = useState<number>(0.85); // how aggressively to carve
  // What the audio loop reads, so it always sees the current slider value.
  const carveDepthRef = useRef(carveDepth);
  carveDepthRef.current = carveDepth;
  const [selectedSource, setSelectedSource] = useState<'drums' | 'arp' | 'vocal' | 'upload'>('drums');
  const [sourceName, setSourceName] = useState<string>('Synthetic drums, 135 BPM');
  
  // Real-time analysis states for UI representation
  const [sourceBandEnergies, setSourceBandEnergies] = useState<number[]>([0, 0, 0, 0, 0, 0]);
  const [noiseBandGains, setNoiseBandGains] = useState<number[]>([1, 1, 1, 1, 1, 1]);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  // Web Audio refs
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const noiseSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const sourceAnalyserRef = useRef<AnalyserNode | null>(null);
  const noiseAnalyserRef = useRef<AnalyserNode | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  
  // Filter nodes refs for noise band splitting
  const noiseFiltersRef = useRef<BiquadFilterNode[]>([]);
  const noiseGainsRef = useRef<GainNode[]>([]);

  // Stored loaded custom AudioBuffer
  const uploadedAudioBufferRef = useRef<AudioBuffer | null>(null);
  // The latest startAudio, for restarts that happen after a state change (a new source).
  const startRef = useRef<() => void>(() => {});
  const fileInputRef = useRef<HTMLInputElement>(null);
  const animationFrameRef = useRef<number | null>(null);

  // Stop everything safely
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
    noiseSourceRef.current = null;
    noiseFiltersRef.current = [];
    noiseGainsRef.current = [];

    setIsPlaying(false);
    setSourceBandEnergies([0, 0, 0, 0, 0, 0]);
    setNoiseBandGains(carvingMode === 'negative' ? [1, 1, 1, 1, 1, 1] : [0, 0, 0, 0, 0, 0]);
  };

  useEffect(() => {
    return () => stopAudio();
  }, [carvingMode]);

  // Adjust master volume in real-time
  useEffect(() => {
    if (masterGainRef.current && audioCtxRef.current) {
      masterGainRef.current.gain.setTargetAtTime(volume, audioCtxRef.current.currentTime, 0.05);
    }
  }, [volume]);

  // Generate dynamic synthetic buffer sources (Techno Drums / Cosmic Arp / Formant Voice)
  const generateSyntheticBuffer = (ctx: AudioContext, type: 'drums' | 'arp' | 'vocal'): AudioBuffer => {
    const sampleRate = ctx.sampleRate;
    const duration = 4.0; // 4 seconds loop
    const totalSamples = sampleRate * duration;
    const buffer = ctx.createBuffer(1, totalSamples, sampleRate);
    const data = buffer.getChannelData(0);

    if (type === 'drums') {
      // Periodic rhythmic triggers: 135 BPM -> 4 beats per loop
      const bpm = 135;
      const beatLength = sampleRate * (60 / bpm);
      
      for (let i = 0; i < totalSamples; i++) {
        // Kick on every beat
        const beatNum = Math.floor(i / beatLength);
        const relativeSample = i % beatLength;
        const time = relativeSample / sampleRate;
        
        let sampleVal = 0;

        // 1. Heavy sub-kick
        const kickFreq = 150 * Math.exp(-time * 48); // pitch sweep
        const kickEnv = Math.exp(-time * 14);
        if (kickFreq > 30) {
          sampleVal += Math.sin(2 * Math.PI * kickFreq * time) * kickEnv * 0.7;
        }

        // 2. Heavy Snare on beats 1 and 3 (0-indexed: beat 1, beat 3)
        if (beatNum % 2 === 1) {
          const snareEnv = Math.exp(-time * 8);
          // Noise mix for snare
          const snareNoise = (Math.random() * 2 - 1) * snareEnv * 0.25;
          // Body mix
          const snareBody = Math.sin(2 * Math.PI * 180 * time) * Math.exp(-time * 25) * snareEnv * 0.2;
          sampleVal += snareNoise + snareBody;
        }

        // 3. Shuffling Hihats on offbeats (0.5, 1.5, etc.)
        const offbeatSample = Math.floor(i + beatLength / 2) % beatLength;
        const offbeatTime = offbeatSample / sampleRate;
        const hatEnv = Math.exp(-offbeatTime * 45);
        sampleVal += (Math.random() * 2 - 1) * hatEnv * 0.15;

        // Clamp values safely
        data[i] = Math.max(-1, Math.min(1, sampleVal));
      }
    } else if (type === 'arp') {
      // Cosmic arpeggio sequence
      const baseFreq = 110; // A2
      // Sequence: A2 (110) -> C3 (130) -> E3 (165) -> G3 (196) -> A3 (220) -> C4 (261) -> E4 (330) -> G4 (392)
      const ratioSeq = [1, 1.2, 1.5, 1.78, 2, 2.4, 3, 3.56];
      const noteDuration = sampleRate * 0.15; // rapid 16th notes
      
      let phase = 0;
      for (let i = 0; i < totalSamples; i++) {
        const noteIndex = Math.floor(i / noteDuration) % ratioSeq.length;
        const freq = baseFreq * ratioSeq[noteIndex];
        
        const noteSample = i % noteDuration;
        const time = noteSample / sampleRate;
        const env = Math.exp(-time * 12) * (1 - Math.exp(-time * 100)); // snappy rise & decay
        
        // Square wave with slight filter simulated by rounding off
        const rawWave = Math.sin(2 * Math.PI * freq * time) + 0.3 * Math.sin(6 * Math.PI * freq * time);
        data[i] = rawWave * env * 0.35;
      }
    } else {
      // Rhythmic Cyber Formant Voice loop
      // Generate vocalized phrases using filter-simulation sweeps
      const baseFreq = 85; 
      for (let i = 0; i < totalSamples; i++) {
        const time = i / sampleRate;
        const vowelSweep = Math.sin(2 * Math.PI * 0.5 * time); // vowel transitions
        
        // Modulate formant harmonics
        const f1 = 500 + vowelSweep * 200;
        const f2 = 1500 - vowelSweep * 500;
        const f3 = 2500 + Math.cos(2 * Math.PI * time) * 300;

        // Voice pulse: fundamental + overtones
        const pulse = Math.sin(2 * Math.PI * baseFreq * time) 
                    + 0.5 * Math.sin(2 * Math.PI * baseFreq * 2 * time)
                    + 0.25 * Math.sin(2 * Math.PI * baseFreq * 3 * time);

        // Vocal envelope rhythm
        const rhythmGate = Math.max(0, Math.sin(2 * Math.PI * 1.5 * time));
        
        // Dynamic formant filter application
        const resonance = Math.sin(2 * Math.PI * f1 * time) * 0.3 
                        + Math.sin(2 * Math.PI * f2 * time) * 0.25
                        + Math.sin(2 * Math.PI * f3 * time) * 0.15;

        data[i] = pulse * resonance * rhythmGate * 0.45;
      }
    }
    return buffer;
  };

  // Generate White Noise Buffer
  const generateWhiteNoise = (ctx: AudioContext, length: number): AudioBuffer => {
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadProgress(10);
    setSelectedSource('upload');
    setSourceName(file.name);

    try {
      const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
      const tempCtx = new AudioCtxClass();
      
      const fileReader = new FileReader();
      fileReader.onload = async (event) => {
        setUploadProgress(40);
        const arrayBuffer = event.target?.result as ArrayBuffer;
        
        try {
          // Decode audio data asynchronously
          const decodedBuffer = await tempCtx.decodeAudioData(arrayBuffer);
          uploadedAudioBufferRef.current = decodedBuffer;
          setUploadProgress(100);
          setTimeout(() => setUploadProgress(null), 1000);
          
          // If already playing, trigger refresh
          if (isPlaying) {
            stopAudio();
            setTimeout(() => startRef.current(), 100);
          }
        } catch (err) {
          alert("Could not decode this file. Try a WAV, MP3 or OGG file.");
          setUploadProgress(null);
        } finally {
          tempCtx.close();
        }
      };
      fileReader.readAsArrayBuffer(file);
    } catch (err) {
      console.error(err);
      setUploadProgress(null);
    }
  };

  const startAudio = () => {
    try {
      const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtxClass) {
        alert('Web Audio API is not supported in this browser.');
        return;
      }

      const ctx = new AudioCtxClass();
      // iOS Safari can create the context suspended; resuming inside the tap unlocks audio.
      if (ctx.state === 'suspended') ctx.resume();
      audioCtxRef.current = ctx;

      // Master output Node
      const masterNode = ctx.createGain();
      masterNode.gain.setValueAtTime(volume, ctx.currentTime);
      masterNode.connect(ctx.destination);
      masterGainRef.current = masterNode;

      // 1. Setup Source Buffer Node
      let sourceBuffer: AudioBuffer;
      if (selectedSource === 'upload') {
        if (!uploadedAudioBufferRef.current) {
          alert("Load an audio file first, or pick one of the synthetic sources.");
          ctx.close();
          audioCtxRef.current = null;
          return;
        }
        sourceBuffer = uploadedAudioBufferRef.current;
      } else {
        sourceBuffer = generateSyntheticBuffer(ctx, selectedSource);
      }

      const sourceNode = ctx.createBufferSource();
      sourceNode.buffer = sourceBuffer;
      sourceNode.loop = true;

      // Analyser for Source Signal
      const srcAnalyser = ctx.createAnalyser();
      srcAnalyser.fftSize = 2048; // bins of about 23 Hz, fine enough for the 120 Hz band
      sourceNode.connect(srcAnalyser);
      
      // Keep source in the background signal chain with 0 volume 
      // (so we ONLY hear the fossilized noise!)
      const silenceGain = ctx.createGain();
      silenceGain.gain.value = 0.0;
      sourceNode.connect(silenceGain);
      silenceGain.connect(masterNode);
      
      // Start original trigger source
      sourceNode.start();
      sourceRef.current = sourceNode;
      sourceAnalyserRef.current = srcAnalyser;

      // 2. Setup Companion White Noise Buffer Node (exact same size for temporal sync)
      const noiseBuffer = generateWhiteNoise(ctx, sourceBuffer.length);
      const noiseNode = ctx.createBufferSource();
      noiseNode.buffer = noiseBuffer;
      noiseNode.loop = true;

      // 3. Multi-Band Noise Carver Splitter
      // We carve the noise path into 6 parallel sub-band frequencies
      const tempFilters: BiquadFilterNode[] = [];
      const tempGains: GainNode[] = [];

      FREQ_BANDS.forEach((band) => {
        // Bandpass filter centered on exact coordinate frequency
        const bpFilter = ctx.createBiquadFilter();
        bpFilter.type = 'bandpass';
        bpFilter.frequency.value = band.freq;
        bpFilter.Q.value = 2.0; // Moderate band width overlap

        // Companion gain controller for that band
        const bandGain = ctx.createGain();
        bandGain.gain.value = carvingMode === 'negative' ? 1.0 : 0.0;

        // Chain: Noise -> Filter -> Gain -> Master Out
        noiseNode.connect(bpFilter);
        bpFilter.connect(bandGain);
        bandGain.connect(masterNode);

        tempFilters.push(bpFilter);
        tempGains.push(bandGain);
      });

      noiseFiltersRef.current = tempFilters;
      noiseGainsRef.current = tempGains;

      // Noise Output Analyser for visual output of carved negative
      const nAnalyser = ctx.createAnalyser();
      nAnalyser.fftSize = 256;
      masterNode.connect(nAnalyser);
      noiseAnalyserRef.current = nAnalyser;

      // Start the noise stream!
      noiseNode.start();
      noiseSourceRef.current = noiseNode;

      setIsPlaying(true);

      // 4. Start Real-time Spectral Interlace Loop
      runVisualsLoop(ctx, srcAnalyser, tempGains);

    } catch (err) {
      console.error("Failed to boot Noise Fossil Audio Engine", err);
    }
  };

  // Perform multi-band envelope analysis in animation loop
  const runVisualsLoop = (
    ctx: AudioContext, 
    srcAnalyser: AnalyserNode, 
    noiseGains: GainNode[]
  ) => {
    const fData = new Uint8Array(srcAnalyser.frequencyBinCount);
    const bins = bandBins(FREQ_BANDS.map(b => b.freq), ctx.sampleRate, srcAnalyser.fftSize);

    const update = () => {
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') return;

      srcAnalyser.getByteFrequencyData(fData);
      
      const carveDepth = carveDepthRef.current;
      const energyLevels = [0, 0, 0, 0, 0, 0];

      bins.forEach(([first, end], b) => {
        let sum = 0;
        for (let i = first; i < end; i++) sum += fData[i];
        // Normalize energy to 0 - 1.0 scale
        energyLevels[b] = Math.min(1.0, sum / (end - first) / 180);
      });

      setSourceBandEnergies(energyLevels);

      // Apply actual spectral carving math on physical Web Audio gains
      const currentGains = energyLevels.map((energy) => {
        if (carvingMode === 'negative') {
          // Negative (Fossil): More source energy = LESS noise gain in this band
          return Math.max(0.01, 1 - energy * carveDepth);
        } else {
          // Positive (Imprint): More source energy = MORE noise gain in this band
          return Math.max(0.01, energy * carveDepth);
        }
      });

      setNoiseBandGains(currentGains);

      // Push values to AudioNodes
      noiseGains.forEach((gn, idx) => {
        const targetValue = currentGains[idx];
        gn.gain.setTargetAtTime(targetValue, ctx.currentTime, 0.02);
      });

      animationFrameRef.current = requestAnimationFrame(update);
    };

    animationFrameRef.current = requestAnimationFrame(update);
  };

  const handleSourceChange = (type: 'drums' | 'arp' | 'vocal' | 'upload') => {
    setSelectedSource(type);
    let name = '';
    if (type === 'drums') name = 'Synthetic drums, 135 BPM';
    else if (type === 'arp') name = 'Synthetic arpeggio';
    else if (type === 'vocal') name = 'Synthetic voice';
    else name = uploadedAudioBufferRef.current ? fileInputRef.current?.files?.[0]?.name || 'Uploaded file' : 'No file loaded';
    
    setSourceName(name);

    if (isPlaying) {
      stopAudio();
      setTimeout(() => startRef.current(), 100);
    }
  };

  startRef.current = startAudio;

  return (
    <Lab id="noise-fossil-lab">
      <LabHeader eyebrow="Noise fossil lab" title="Carving White Noise with a Source">
        <PlayButton playing={isPlaying} label="Start" onClick={() => { isPlaying ? stopAudio() : startAudio(); }} />
      </LabHeader>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        
        {/* Controls: Left Panel */}
        <div className="lg:col-span-5 space-y-6">
          
          {/* Signal Source Selector */}
          <Panel title="Source">
            
            <div className="grid grid-cols-2 gap-2">
              <OptionButton active={selectedSource === 'drums'} onClick={() => handleSourceChange('drums')}>
                <Sparkles className="w-3 h-3" />
                Drums
              </OptionButton>
              
              <OptionButton active={selectedSource === 'arp'} onClick={() => handleSourceChange('arp')}>
                <Layers className="w-3 h-3" />
                Arpeggio
              </OptionButton>

              <OptionButton active={selectedSource === 'vocal'} onClick={() => handleSourceChange('vocal')}>
                <RefreshCw className="w-3 h-3" />
                Voice
              </OptionButton>

              <OptionButton active={selectedSource === 'upload'} onClick={() => { fileInputRef.current?.click(); }}>
                <Upload className="w-3 h-3" />
                {uploadedAudioBufferRef.current ? 'Load Another' : 'Load File'}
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

          {/* Carver settings parameters */}
          <Panel title="Carving">

            {/* Carving Mode toggle (Negative vs Positive) */}
            <div className="space-y-1.5">
              <span className="text-zinc-400 font-mono text-[11px] block uppercase">Mode</span>
              <div className="grid grid-cols-2 gap-2">
                <OptionButton active={carvingMode === 'negative'} onClick={() => setCarvingMode('negative')} title="Each noise band is turned down when the source has energy there. Switching mode stops playback.">
                  Negative
                </OptionButton>
                <OptionButton active={carvingMode === 'positive'} onClick={() => setCarvingMode('positive')} title="Each noise band is turned up only when the source has energy there. Switching mode stops playback.">
                  Positive
                </OptionButton>
              </div>
            </div>

            {/* Carve Depth slider */}
            <Slider
              label="Carving Strength"
              display={`${Math.round(carveDepth * 100)}%`}
              min={0.2} max={1} step={0.05} value={carveDepth} onValue={setCarveDepth}
              hint="Scales how far the source level moves each noise band's gain, from 20% to 100%."
            />

            {/* Master Volume */}
            <Slider
              label="Output Gain"
              display={`${Math.round(volume * 100)}%`}
              min={0} max={0.4} step={0.02} value={volume} onValue={setVolume}
              icon={<LevelIcon muted={volume === 0} />}
            />
          </Panel>
        </div>

        {/* Visualizers: Right Panel */}
        <div className="lg:col-span-7 space-y-5">
          
          {/* Main Visual Wave Matrix */}
          <Panel title="Band Levels">

            {/* Visual Bars for original signal vs noise fossiled output */}
            <div className="space-y-4">
              {FREQ_BANDS.map((band, idx) => {
                const srcEnergy = sourceBandEnergies[idx];
                const noiseGain = noiseBandGains[idx];

                // Calculate width percentages safely
                const srcPercent = Math.round(srcEnergy * 100);
                const noisePercent = Math.round(noiseGain * 100);

                return (
                  <div key={band.label} className="space-y-1">
                    {/* Header line */}
                    <div className="flex justify-between items-center text-[10px] font-mono">
                      <span className="text-zinc-300 font-medium">{band.label} <span className="text-zinc-600 font-light text-[10px]">{band.range}</span></span>
                      <div className="flex gap-3 text-[10px]">
                        <span className="text-zinc-500 font-light">SOURCE: <span className="text-zinc-400">{srcPercent}%</span></span>
                        <span className="text-zinc-500 font-light">NOISE GAIN: <span className="text-post-accent">{noisePercent}%</span></span>
                      </div>
                    </div>

                    {/* Coupled sliding graphs */}
                    <div className="grid grid-cols-2 gap-4 h-4">
                      {/* Original Input energy bar */}
                      <div className="h-full bg-zinc-950 border border-zinc-900 rounded-sm relative overflow-hidden">
                        <motion.div
                          className="h-full bg-zinc-800 rounded-r-sm"
                          style={{ width: `${srcPercent}%` }}
                          transition={{ type: 'spring', stiffness: 200, damping: 20 }}
                        />
                      </div>

                      {/* Noise filter gain energy bar (FOSSIL NEGATIVE) */}
                      <div className="h-full bg-zinc-950 border border-zinc-900 rounded-sm relative overflow-hidden">
                        <motion.div
                          className={`h-full rounded-r-sm ${carvingMode === 'negative' ? 'bg-post-accent/50' : 'bg-post-accent/50'}`}
                          style={{ width: `${noisePercent}%` }}
                          transition={{ type: 'spring', stiffness: 200, damping: 20 }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex justify-between items-center text-[10px] font-mono text-zinc-500 pt-2 border-t border-zinc-900">
              <span className="uppercase tracking-wider">Left: source level per band</span>
              <span className="uppercase tracking-wider">Right: noise band gain</span>
            </div>
          </Panel>

          {/* Interactive Information Panel */}
          <Note title="What you hear">
                <p>
                  You only hear white noise; the source is analysed but muted. The noise is split by six bandpass filters (Q 2, centred at 120 to 9000 Hz), and the source's level in six analyser regions sets each band's gain, updated once per screen frame with a 20 ms smoothing time constant. The bands are broad and overlap, so carving makes dips in the noise, not silent gaps.
                </p>
                <p className="pt-1 select-none text-[10px] font-mono text-post-accent">Negative turns noise down where the source is loud; positive lets noise through only there, like a simple noise-excited vocoder.
                </p>
          </Note>

        </div>

      </div>
    </Lab>
  );
}
