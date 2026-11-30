import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Play, ZapOff } from 'lucide-react';
import { ActionButton, Lab, LabHeader, LevelIcon, Panel, Slider } from './ui/Lab';

export function ZwickerToneLab() {
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [volume, setVolume] = useState<number>(0.15); // safe low level for noise
  const [notchFreq, setNotchFreq] = useState<number>(1500); // Between 1000 and 2000 Hz
  // Width of the silent gap in octaves. The Zwicker tone needs a wide, deep gap (about half an octave or more);
  // a single notch filter is only deep at its very centre, so the gap is built from a low-pass and a high-pass.
  const [gapOctaves, setGapOctaves] = useState<number>(0.75);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const noiseSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const lowEdgeRef = useRef<BiquadFilterNode[]>([]);
  const highEdgeRef = useRef<BiquadFilterNode[]>([]);
  const masterGainRef = useRef<GainNode | null>(null);

  // Stop function - extremely rapid cut to trigger the psychoacoustic illusion
  const stopAudio = () => {
    if (noiseSourceRef.current) {
      try { noiseSourceRef.current.stop(); } catch (e) {}
      try { noiseSourceRef.current.disconnect(); } catch (e) {}
      noiseSourceRef.current = null;
    }
    [...lowEdgeRef.current, ...highEdgeRef.current].forEach(f => { try { f.disconnect(); } catch (e) {} });
    lowEdgeRef.current = [];
    highEdgeRef.current = [];
    if (masterGainRef.current) {
      try { masterGainRef.current.disconnect(); } catch (e) {}
      masterGainRef.current = null;
    }
    if (audioCtxRef.current) {
      if (audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => {});
      }
      audioCtxRef.current = null;
    }
    setIsPlaying(false);
  };

  // Safe cleaner
  useEffect(() => {
    return () => {
      stopAudio();
    };
  }, []);

  // Update master volume in real-time
  useEffect(() => {
    if (masterGainRef.current && audioCtxRef.current) {
      masterGainRef.current.gain.setTargetAtTime(volume, audioCtxRef.current.currentTime, 0.02);
    }
  }, [volume]);

  // Gap edges: half the width below and above the centre frequency.
  const gapEdges = (center: number, octaves: number) => [center / 2 ** (octaves / 2), center * 2 ** (octaves / 2)];

  // Move the gap in real time
  useEffect(() => {
    const ctx = audioCtxRef.current;
    if (!ctx) return;
    const [low, high] = gapEdges(notchFreq, gapOctaves);
    lowEdgeRef.current.forEach(f => f.frequency.setTargetAtTime(low, ctx.currentTime, 0.05));
    highEdgeRef.current.forEach(f => f.frequency.setTargetAtTime(high, ctx.currentTime, 0.05));
  }, [notchFreq, gapOctaves]);

  // Generate White Noise Buffer
  const createNoiseBuffer = (ctx: AudioContext) => {
    const bufferSize = ctx.sampleRate * 2; // 2 seconds of noise
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    
    // Fill buffer with random noise values between -1 and 1
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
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

      // Master Gain Node
      const masterNode = ctx.createGain();
      masterNode.gain.setValueAtTime(volume, ctx.currentTime);
      masterNode.connect(ctx.destination);
      masterGainRef.current = masterNode;

      // Band gap: noise below the gap (two low-pass stages) plus noise above it (two high-pass stages),
      // 24 dB/octave on each edge, so the gap is silent across its whole width.
      const [low, high] = gapEdges(notchFreq, gapOctaves);
      const makeEdge = (type: BiquadFilterType, freq: number) => {
        const stages = [0, 1].map(() => {
          const f = ctx.createBiquadFilter();
          f.type = type;
          f.frequency.setValueAtTime(freq, ctx.currentTime);
          f.Q.setValueAtTime(Math.SQRT1_2, ctx.currentTime);
          return f;
        });
        stages[0].connect(stages[1]);
        stages[1].connect(masterNode);
        return stages;
      };
      lowEdgeRef.current = makeEdge('lowpass', low);
      highEdgeRef.current = makeEdge('highpass', high);

      // White Noise Source
      const noiseBuffer = createNoiseBuffer(ctx);
      const sourceNode = ctx.createBufferSource();
      sourceNode.buffer = noiseBuffer;
      sourceNode.loop = true;
      sourceNode.connect(lowEdgeRef.current[0]);
      sourceNode.connect(highEdgeRef.current[0]);
      sourceNode.start();
      noiseSourceRef.current = sourceNode;

      setIsPlaying(true);
    } catch (err) {
      console.error('Failed to construct Zwicker noise generator context', err);
    }
  };

  // Generate simulated spectral curve path for SVG visualization
  const spectralPath = useMemo(() => {
    const points: string[] = [];
    const width = 450;
    const height = 120;
    const padding = 12;
    const drawWidth = width - padding * 2;

    // We draw a flat spectrum (white noise) that dips severely at notchFreq
    // Center of notch mapped relative to range 800 - 2500 Hz
    const logMin = Math.log(800);
    const logMax = Math.log(2500);
    const notchLogPosition = (Math.log(notchFreq) - logMin) / (logMax - logMin);
    const notchPixelX = padding + notchLogPosition * drawWidth;

    // Half the gap width in pixels (the axis spans log2(2500 / 800) octaves)
    const halfGapPixels = (gapOctaves / 2 / Math.log2(2500 / 800)) * drawWidth;

    for (let x = 0; x <= drawWidth; x++) {
      const currentX = padding + x;
      
      // Calculate notch filter depth (simulated magnitude)
      const distance = Math.abs(currentX - notchPixelX);
      // Flat-bottomed gap with steep edges
      const outside = Math.max(0, distance - halfGapPixels);
      const attenuation = 1 / (1 + Math.pow(outside / 6, 2)); // 1 inside the gap, falling off outside
      
      // We add random grass noise jitter to make it look like "live noise"
      const jitter = isPlaying ? (Math.random() * 4 - 2) : 0;
      const baselineY = 25; // flat white noise line location
      const notchMaxDepth = 80; // depth of notch visually
      
      const currentYValue = baselineY + attenuation * notchMaxDepth + jitter;

      if (x === 0) {
        points.push(`M ${currentX} ${currentYValue}`);
      } else {
        points.push(`L ${currentX} ${currentYValue}`);
      }
    }
    return points.join(' ');
  }, [notchFreq, gapOctaves, isPlaying]);

  return (
    <Lab id="zwicker-tone-lab">
      <LabHeader eyebrow="Auditory afterimage" title="Zwicker Tone">
        <span className="font-mono text-[10px] text-zinc-500 uppercase tracking-wider">Zwicker 1964</span>
      </LabHeader>

      {/* Overview Instruction */}
      <p className="text-zinc-400 font-sans font-light text-sm leading-relaxed max-w-xl">
        Plays white noise with a band removed (the <strong className="text-post-accent font-normal">gap</strong>), made with two low-pass and two high-pass filters, 24 dB per octave on each edge. Listen for 5–10 seconds, then press <strong className="text-red-400 font-normal">Stop noise</strong>. Some listeners hear a faint tone for a few seconds afterwards, pitched inside the gap near its lower edge.
      </p>

      {/* Layout Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* Parameters Column */}
        <div className="lg:col-span-5 space-y-5">
          <Panel title="Noise and gap">
            
            {/* Play Notched Noise */}
            <div className="grid grid-cols-1 gap-2">
              <ActionButton aria-pressed={isPlaying} onClick={() => { isPlaying ? stopAudio() : startAudio(); }}>
                <Play aria-hidden="true" className="w-3.5 h-3.5 fill-current" />
                {isPlaying ? 'Playing (click to stop)' : 'Play noise'}
              </ActionButton>

              {/* Stop immediately button (Abrupt trigger) */}
              <ActionButton
                onClick={stopAudio}
                disabled={!isPlaying}
                className="bg-red-500/10 border-red-500/50 text-red-400 hover:bg-red-500/25 hover:border-red-500"
              >
                <ZapOff aria-hidden="true" className="w-3.5 h-3.5" />
                Stop noise
              </ActionButton>
            </div>

            {/* Slider: Notch Frequency */}
            <Slider
              label="Gap centre" aria-label="Gap centre frequency in hertz"
              display={`${notchFreq} Hz`}
              min={800} max={2500} step={50} value={notchFreq} onValue={setNotchFreq}
              hint="Centre of the gap, 800 to 2500 Hz in 50 Hz steps."
            />

            {/* Slider: Q-factor (Narrowness) */}
            <Slider
              label="Gap width" aria-label="Gap width in octaves"
              display={`${gapOctaves.toFixed(2)} oct`}
              min={0.25} max={1.5} step={0.05} value={gapOctaves} onValue={setGapOctaves}
              hint="Width of the gap, 0.25 to 1.5 octaves. Try 0.5 to 1 octave; a narrow gap usually produces no tone."
            />

            {/* Selector: Volume */}
            <Slider
              label="Noise level"
              display={`${Math.round(volume * 100)}%`}
              min={0} max={0.3} step={0.02} value={volume} onValue={setVolume}
              icon={<LevelIcon muted={volume === 0} />}
            />
          </Panel>
        </div>

        {/* Spectral visualizer preview */}
        <div className="lg:col-span-7 space-y-4">
          <Panel title="Gap position (drawn, not measured)" right="Log frequency">

            {/* Canvas model representing the void */}
            <div className="relative bg-black border border-zinc-900 flex items-center justify-center rounded-sm h-[130px] overflow-hidden">
              
              {/* Plotting graph coordinates */}
              <div className="absolute inset-0 grid grid-cols-6 grid-rows-4 pointer-events-none">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={`col-${i}`} className="border-r border-zinc-900 h-full" />
                ))}
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={`row-${i}`} className="border-b border-zinc-900 w-full" />
                ))}
              </div>

              {/* Spectral outline curve */}
              <svg width="100%" height="100%" viewBox="0 0 450 120" preserveAspectRatio="none">
                {/* Horizontal reference lines */}
                <line x1="10" y1="25" x2="440" y2="25" stroke="#ffffff" strokeOpacity="0.05" strokeWidth="1" />
                
                {/* Real-time spectrum line */}
                <path
                  d={spectralPath}
                  fill="none"
                  className={isPlaying ? 'stroke-post-accent' : 'stroke-zinc-800'}
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {/* Spectral notch locator bracket */}
                {isPlaying && (
                  <g>
                    <line 
                      x1={Math.round(12 + ((Math.log(notchFreq) - Math.log(800)) / (Math.log(2500) - Math.log(800))) * 426)} 
                      y1="0" 
                      x2={Math.round(12 + ((Math.log(notchFreq) - Math.log(800)) / (Math.log(2500) - Math.log(800))) * 426)} 
                      y2="120" 
                      className="stroke-post-accent"
                      strokeOpacity="0.25" 
                      strokeDasharray="2,2"
                    />
                  </g>
                )}
              </svg>

              {/* The void indicator highlight tag */}
              <div className="absolute bottom-2 left-1/2 transform -translate-x-1/2 flex items-center gap-1.5 bg-black/80 px-2 py-0.5 border border-zinc-900 rounded-sm pointer-events-none select-none">
                <div className={`w-1.5 h-1.5 rounded-full ${isPlaying ? 'bg-post-accent animate-pulse' : 'bg-zinc-800'}`} />
                <span className="font-mono text-[10px] text-zinc-500 uppercase tracking-widest">
                  {isPlaying ? `GAP CENTRE ${notchFreq} Hz` : 'NOISE OFF'}
                </span>
              </div>
            </div>

            <div className="flex justify-between text-[10px] font-mono text-zinc-650 px-1">
              <span>800 Hz</span>
              <span>2.5 kHz</span>
            </div>
          </Panel>

          {/* Quick instructions of use */}
          <div className="p-3 bg-zinc-950/40 border border-zinc-900 rounded-sm">
            <span className="block font-mono text-[10px] text-zinc-500 uppercase tracking-widest mb-1.5">STEPS</span>
            <ol className="list-decimal list-inside text-[11px] font-sans text-zinc-400 space-y-1 font-light">
              <li>Use headphones at a moderate level.</li>
              <li>Press <strong className="text-zinc-300">Play noise</strong>.</li>
              <li>Listen to the noise for <strong className="text-zinc-300">5 to 10 seconds</strong>.</li>
              <li>Press <strong className="text-red-400 font-normal">Stop noise</strong>. The sound cuts off with no fade.</li>
              <li>Listen to the silence for a few seconds. If you hear a faint tone, it sits inside the gap near its lower edge. Not everyone hears it.</li>
            </ol>
          </div>
        </div>

      </div>
    </Lab>
  );
}
