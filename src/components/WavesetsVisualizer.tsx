import React, { type ReactNode, useState, useEffect, useRef } from 'react';
import { fadeOutAndClose } from '../lib/audio';
import { RotateCcw, HelpCircle, Shuffle, ChevronRight, Square as SquareIcon, Sparkles } from 'lucide-react';
import { Lab, LabHeader, LevelIcon, Note, OptionButton, Panel, PlayButton, Slider } from './ui/Lab';

interface Waveset {
  id: string;
  samples: number[];
}

/** Seconds the loop takes to fade in, and to fade out when it is swapped for an edited one. */
const LOOP_FADE = 0.015;

function OperationButton({ name, hint, onClick, disabled, children }: { name: string; hint: string; onClick: () => void; disabled: boolean; children: ReactNode }) {
  return (
    <OptionButton onClick={onClick} disabled={disabled} className="justify-start text-left border-zinc-800 bg-zinc-900/50">
      {children}
      <span>
        <span className="block text-white font-bold uppercase">{name}</span>
        <span className="block text-[10px] text-zinc-400 font-sans">{hint}</span>
      </span>
    </OptionButton>
  );
}

export function WavesetsVisualizer() {
  const [wavesets, setWavesets] = useState<Waveset[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolume] = useState(0.15);
  const [showInfo, setShowInfo] = useState(false);

  // Audio Context Ref
  const audioCtxRef = useRef<AudioContext | null>(null);
  const bufferSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const loopGainRef = useRef<GainNode | null>(null);

  // Generate pristine/original wave on load
  const generatePristine = () => {
    const sampleRate = 44100;
    const duration = 0.15; // 150ms segment to keep visual high-res and clear
    const totalSamples = Math.floor(sampleRate * duration);
    const samples: number[] = [];

    // Formant/vowel-like complex waveform: fundamental 120Hz + harmonics
    for (let i = 0; i < totalSamples; i++) {
      const t = i / sampleRate;
      // Synthesize a complex rich tone
      const f0 = 110;
      const wave = 
        0.5 * Math.sin(2 * Math.PI * f0 * t) +
        0.35 * Math.sin(2 * Math.PI * f0 * 2.1 * t + 0.3) * Math.sin(2 * Math.PI * 4 * t) +
        0.2 * Math.sin(2 * Math.PI * f0 * 3.0 * t + 1.2) +
        0.15 * Math.sin(2 * Math.PI * f0 * 4.9 * t - 0.7);
      
      // Apply a subtle fade-in and fade-out envelope to the whole compound signal
      const env = Math.sin(Math.PI * t / duration);
      samples.push(wave * env * 0.75);
    }

    // Direct zero-crossing segmenter
    const detected: Waveset[] = [];
    let currentSegment: number[] = [];
    let segmentIndex = 0;

    for (let i = 0; i < samples.length; i++) {
      currentSegment.push(samples[i]);
      
      // Determine zero crossing: product is negative or one is exactly zero
      const currentVal = samples[i];
      const nextVal = samples[i + 1];
      
      // We cut whenever the line crosses zero
      if (nextVal !== undefined && ((currentVal >= 0 && nextVal < 0) || (currentVal <= 0 && nextVal > 0))) {
        detected.push({
          id: `ws-${segmentIndex++}`,
          samples: [...currentSegment]
        });
        currentSegment = [];
      }
    }
    
    // Add leftover sample segment if present
    if (currentSegment.length > 0) {
      detected.push({
        id: `ws-${segmentIndex++}`,
        samples: currentSegment
      });
    }

    setWavesets(detected);
    setSelectedIds(detected.map(w => w.id)); // select all by default
  };

  useEffect(() => {
    generatePristine();
    return () => {
      stopAudio();
    };
  }, []);

  // Set up play-loop recreation whenever wavesets change
  useEffect(() => {
    if (isPlaying) {
      // Restart loop to instantly reflect the new processed waveset list
      playActiveWave(true);
    }
  }, [wavesets]);

  // Handle master volume update
  useEffect(() => {
    if (gainNodeRef.current && audioCtxRef.current) {
      gainNodeRef.current.gain.setTargetAtTime(volume, audioCtxRef.current.currentTime, 0.03);
    }
  }, [volume]);

  // Flat sample buffer extraction
  const getFlatSamples = (): number[] => {
    const flat: number[] = [];
    wavesets.forEach(w => {
      flat.push(...w.samples);
    });
    return flat;
  };

  // Web Audio Playing engine
  const playActiveWave = (keepPlaying = false) => {
    try {
      if (!keepPlaying) {
        stopAudio();
      } else {
        fadeOutLoop();
      }

      const flat = getFlatSamples();
      if (flat.length === 0) return;

      const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtxClass();
      }
      
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume();
      }

      // Re-create gain if missing
      if (!gainNodeRef.current) {
        const gainNode = ctx.createGain();
        gainNode.gain.setValueAtTime(volume, ctx.currentTime);
        gainNode.connect(ctx.destination);
        gainNodeRef.current = gainNode;
      }

      // Create an AudioBuffer
      const sampleRate = 44100;
      const audioBuffer = ctx.createBuffer(1, flat.length, sampleRate);
      const channelData = audioBuffer.getChannelData(0);
      for (let i = 0; i < flat.length; i++) {
        channelData[i] = flat[i];
      }

      // Play buffer back repeatedly in an aggressive glitchy loop
      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.loop = true;
      const loopGain = ctx.createGain();
      loopGain.gain.setValueAtTime(0, ctx.currentTime);
      loopGain.gain.linearRampToValueAtTime(1, ctx.currentTime + LOOP_FADE);
      source.connect(loopGain);
      loopGain.connect(gainNodeRef.current);
      source.start();
      bufferSourceRef.current = source;
      loopGainRef.current = loopGain;
      
      setIsPlaying(true);
    } catch (err) {
      console.error(err);
    }
  };

  // Fades out the loop that is playing; the next one fades in over the same time.
  const fadeOutLoop = () => {
    const ctx = audioCtxRef.current;
    const source = bufferSourceRef.current;
    const loopGain = loopGainRef.current;
    bufferSourceRef.current = null;
    loopGainRef.current = null;
    if (!ctx || !source || !loopGain) return;
    const now = ctx.currentTime;
    loopGain.gain.cancelScheduledValues(now);
    loopGain.gain.setValueAtTime(loopGain.gain.value, now);
    loopGain.gain.linearRampToValueAtTime(0, now + LOOP_FADE);
    source.stop(now + LOOP_FADE + 0.01);
    source.onended = () => loopGain.disconnect();
  };

  const stopAudio = () => {
    fadeOutAndClose(audioCtxRef.current, gainNodeRef.current);
    audioCtxRef.current = null;
    gainNodeRef.current = null;
    bufferSourceRef.current = null;
    loopGainRef.current = null;
    setIsPlaying(false);
  };

  const togglePlay = () => {
    if (isPlaying) {
      stopAudio();
    } else {
      playActiveWave();
    }
  };

  // --- WAVESET OPERATORS ---

  const handleToggleSelect = (id: string, e: { shiftKey: boolean }) => {
    if (e.shiftKey) {
      // Range select
      const index = wavesets.findIndex(w => w.id === id);
      const lastSelectedIndex = wavesets.findIndex(w => w.id === selectedIds[selectedIds.length - 1]);
      if (lastSelectedIndex !== -1 && index !== -1) {
        const start = Math.min(index, lastSelectedIndex);
        const end = Math.max(index, lastSelectedIndex);
        const slicedIds = wavesets.slice(start, end + 1).map(w => w.id);
        setSelectedIds(prev => Array.from(new Set([...prev, ...slicedIds])));
        return;
      }
    }

    setSelectedIds(prev => 
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const applyOperation = (name: string, op: (samples: number[]) => number[]) => {
    if (selectedIds.length === 0) return;
    setWavesets(prev => prev.map(w => {
      if (selectedIds.includes(w.id)) {
        return { ...w, samples: op(w.samples) };
      }
      return w;
    }));
  };

  // 1. Repeat Operation (Duplicates the waveset inline)
  const runRepeat = () => {
    if (selectedIds.length === 0) return;
    setWavesets(prev => {
      const next: Waveset[] = [];
      let nextIndex = 0;
      prev.forEach(w => {
        if (selectedIds.includes(w.id)) {
          // Add twice to duplicate the waveset
          next.push({ id: `ws-dup-${nextIndex++}-${Date.now()}`, samples: [...w.samples] });
          next.push({ id: `ws-dup-${nextIndex++}-${Date.now()}`, samples: [...w.samples] });
        } else {
          next.push({ ...w, id: `ws-norm-${nextIndex++}-${Date.now()}` });
        }
      });
      return next;
    });
  };

  // 2. Delete Operation (Nullifies the waveset samples)
  const runDelete = () => {
    // We substitute with flat zero silence of the same length to preserve duration, or remove entirely. 
    // In waveset, deleting usually removes the waveset completely or replaces with single silent samples.
    // Let's remove them entirely for that extreme stutter/speed-up effect!
    if (selectedIds.length === 0) return;
    setWavesets(prev => prev.filter(w => !selectedIds.includes(w.id)));
    setSelectedIds([]);
  };

  // 3. Reverse Operation
  const runReverse = () => {
    applyOperation('Reverse', (samples) => [...samples].reverse());
  };

  // 4. Invert Amplitude (Opposite level phase)
  const runInvert = () => {
    applyOperation('Invert Phase', (samples) => samples.map(s => -s));
  };

  // 5. Volume Attenuate (Halve level)
  const runHalfVolume = () => {
    applyOperation('Half Volume', (samples) => samples.map(s => s * 0.4));
  };

  // 6. Maximize Volume (Boost to peak)
  const runMaximizeVolume = () => {
    applyOperation('Maximize', (samples) => {
      const maxVal = Math.max(...samples.map(s => Math.abs(s))) || 1;
      const multiplier = 0.95 / maxVal;
      return samples.map(s => s * multiplier);
    });
  };

  // 7. Resample Stretch (stretch to 2x size using linear interpolation)
  const runStretch = () => {
    applyOperation('Stretch 2x', (samples) => {
      if (samples.length < 2) return samples;
      const stretched: number[] = [];
      const newLength = samples.length * 2;
      for (let i = 0; i < newLength; i++) {
        const floatPos = i / (newLength - 1) * (samples.length - 1);
        const low = Math.floor(floatPos);
        const s0 = samples[low];
        const s1 = samples[Math.min(low + 1, samples.length - 1)];
        const frac = floatPos - low;
        stretched.push(s0 + (s1 - s0) * frac);
      }
      return stretched;
    });
  };

  // 8. Resample Compress (shrink to 0.5x size)
  const runCompress = () => {
    applyOperation('Compress 0.5x', (samples) => {
      if (samples.length < 4) return samples;
      const compressed: number[] = [];
      const newLength = Math.max(2, Math.floor(samples.length / 2));
      for (let i = 0; i < newLength; i++) {
        const floatPos = i / (newLength - 1) * (samples.length - 1);
        const low = Math.floor(floatPos);
        const s0 = samples[low];
        const s1 = samples[Math.min(low + 1, samples.length - 1)];
        const frac = floatPos - low;
        compressed.push(s0 + (s1 - s0) * frac);
      }
      return compressed;
    });
  };

  // 9. Shuffle selected wavesets
  const runShuffle = () => {
    if (selectedIds.length <= 1) return;
    setWavesets(prev => {
      // Gather active indices
      const indicesToShuffle: number[] = [];
      const activeWavesets: Waveset[] = [];
      prev.forEach((w, index) => {
        if (selectedIds.includes(w.id)) {
          indicesToShuffle.push(index);
          activeWavesets.push(w);
        }
      });

      // Fisher-Yates shuffle
      for (let i = activeWavesets.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const temp = activeWavesets[i];
        activeWavesets[i] = activeWavesets[j];
        activeWavesets[j] = temp;
      }

      // Re-map back into array
      const next = [...prev];
      indicesToShuffle.forEach((origIndex, i) => {
        next[origIndex] = activeWavesets[i];
      });
      return next;
    });
  };

  const handleSelectAll = () => {
    setSelectedIds(wavesets.map(w => w.id));
  };

  const handleDeselectAll = () => {
    setSelectedIds([]);
  };

  return (
    <Lab id="wavesets-interactive-processor">
      <LabHeader eyebrow="Waveset lab" title="Waveset Editor">
        <OptionButton aria-expanded={showInfo} onClick={() => setShowInfo(!showInfo)}>
          <HelpCircle aria-hidden="true" className="w-3.5 h-3.5" /> {showInfo ? 'Hide notes' : 'How it works'}
        </OptionButton>
      </LabHeader>

      {showInfo && (
        <Note title="How it works">
          <p>
            The source is a 150 ms synthetic test tone at 44.1 kHz: a 110 Hz fundamental plus three weaker partials at 2.1, 3 and 4.9 times that frequency, under a sine-shaped fade in and out.
            This lab cuts it at <strong>every</strong> zero crossing, upward and downward, so each segment below is roughly half a waveset in Wishart's sense (a waveset runs from one upward zero crossing to the next).
          </p>
          <p>
            Select segments, apply an operation to them, and press Play loop to hear the edited signal repeat. The operations change the order, length, direction or level of whole segments and leave the shape inside each one alone. The reset button restores the original tone.
          </p>
        </Note>
      )}
      <div className="relative bg-black/90 p-4 border border-zinc-900 rounded-sm">
        <div className="absolute top-2 left-2 text-[10px] font-mono text-zinc-600 tracking-widest uppercase flex items-center gap-1.5">
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-post-accent animate-pulse"></span>
          Segments ({wavesets.length} between zero crossings)
        </div>

        {/* INTERACTIVE COMPOSITE WAVEFORM VIEW */}
        <div className="h-44 w-full flex items-end pt-8 pb-4 relative overflow-x-auto select-none no-scrollbar">
          <div className="flex items-center h-full min-w-full relative px-2" style={{ gap: '1px' }}>
            {/* Center Zero Line */}
            <div className="absolute left-0 right-0 top-1/2 h-0.5 bg-zinc-900 pointer-events-none" />

            {wavesets.map((w, index) => {
              const isSel = selectedIds.includes(w.id);
              // Calculate points for mini path representation of this waveset
              const sampleCount = w.samples.length;
              const boxWidth = Math.max(30, Math.min(80, sampleCount * 1.5));
              
              // Map samples to coordinate path string
              const points: string[] = [];
              const midY = 70; // middle height
              const scaleY = 60; // amplitude factor

              w.samples.forEach((v, idx) => {
                const px = (idx / Math.max(1, sampleCount - 1)) * boxWidth;
                const py = midY - v * scaleY;
                points.push(`${px.toFixed(1)},${py.toFixed(1)}`);
              });

              const pathD = points.length > 0 ? `M ${points.join(' L ')}` : '';

              return (
                <div
                  key={w.id}
                  onClick={(e) => handleToggleSelect(w.id, e)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleToggleSelect(w.id, e); }
                  }}
                  role="button"
                  tabIndex={0}
                  aria-pressed={isSel}
                  aria-label={`Segment ${index + 1}, ${sampleCount} samples`}
                  style={{ width: `${boxWidth}px` }}
                  className={`h-full border-t border-b shrink-0 relative flex flex-col justify-between p-1 transition-all cursor-pointer rounded-sm group overflow-hidden ${
                    isSel 
                      ? 'bg-post-accent/5 border-post-accent/60 hover:bg-post-accent/10' 
                      : 'bg-zinc-950/20 border-zinc-900 hover:border-zinc-600 hover:bg-zinc-900/10'
                  }`}
                >
                  {/* Local Header */}
                  <div className="flex justify-between items-center text-[10px] font-mono text-zinc-600 group-hover:text-zinc-400">
                    <span>#{index + 1}</span>
                    <span>{sampleCount}</span>
                  </div>

                  {/* SVG Waveset Render */}
                  <div className="h-28 w-full relative">
                    <svg className="w-full h-full" viewBox={`0 0 ${boxWidth} 140`} preserveAspectRatio="none">
                      {/* Grid overlay */}
                      <line x1="0" y1="70" x2={boxWidth} y2="70" className={isSel ? 'stroke-post-accent/25' : 'stroke-zinc-800'} strokeWidth="1" />
                      
                      {/* Audio path */}
                      {pathD && (
                        <path
                          d={pathD}
                          fill="none"
                          className={isSel ? 'stroke-post-accent' : 'stroke-zinc-500'}
                          strokeWidth="2.5"
                          strokeLinecap="round"
                        />
                      )}
                    </svg>
                  </div>

                  {/* Zero Crossing Indicator Dots on borders */}
                  <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-1 rounded-full bg-brand-orange/70" />
                  <div className="absolute right-0 top-1/2 -translate-y-1/2 w-1 h-1 rounded-full bg-brand-orange/70" />

                  {/* Active selection dot */}
                  <div className={`absolute bottom-1 right-1 w-2 h-2 rounded-full border transition-transform ${
                    isSel ? 'bg-post-accent border-post-accent scale-100' : 'bg-transparent border-zinc-800 scale-75 group-hover:border-zinc-600'
                  }`} />
                </div>
              );
            })}
          </div>
        </div>

        {/* SELECTION ASSISTANCE */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-zinc-500 mt-2 border-t border-zinc-900 pt-3">
          <span>CLICK to select, SHIFT+CLICK for a range · number = length in samples</span>
          <div className="flex gap-2">
            <button 
              onClick={handleSelectAll} 
              className="hover:text-white transition-colors"
            >
              [SELECT ALL]
            </button>
            <span className="text-zinc-700">|</span>
            <button 
              onClick={handleDeselectAll} 
              className="hover:text-white transition-colors"
            >
              [CLEAR SELECTION]
            </button>
          </div>
        </div>
      </div>
      <div className="flex flex-col md:flex-row md:items-center gap-4 p-4 bg-zinc-950/60 border border-zinc-900 rounded-sm">
        <div className="w-full md:w-auto flex gap-2">
          <PlayButton playing={isPlaying} label="Play loop" onClick={togglePlay} className="flex-1 md:flex-initial" />

          <OptionButton onClick={generatePristine} title="Reset to the original test tone" aria-label="Reset to the original test tone">
            <RotateCcw aria-hidden="true" className="w-4 h-4" />
          </OptionButton>
        </div>

        <div className="flex-1 w-full flex flex-wrap items-center justify-between gap-4">
          <Slider
            label="Volume"
            display={`${Math.round(volume * 333)}%`}
            min={0} max={0.3} step={0.01} value={volume} onValue={setVolume}
            className="w-full max-w-56"
            icon={<LevelIcon muted={volume === 0} />}
          />

          <div className="text-[11px] font-mono text-zinc-500">
            Selected: <span className="text-post-accent font-bold">{selectedIds.length}</span> of {wavesets.length} segments
          </div>
        </div>
      </div>
      <Panel title="Operations on selected segments">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <OperationButton name="Shuffle" hint="Random order (2+ selected)" onClick={runShuffle} disabled={selectedIds.length <= 1}>
            <Shuffle className="w-3.5 h-3.5 text-post-accent" />
          </OperationButton>
          <OperationButton name="Repeat" hint="Play each one twice" onClick={runRepeat} disabled={selectedIds.length === 0}>
            <Sparkles className="w-3.5 h-3.5 text-post-accent" />
          </OperationButton>
          <OperationButton name="Reverse" hint="Reverse each in time" onClick={runReverse} disabled={selectedIds.length === 0}>
            <ChevronRight className="w-3.5 h-3.5 rotate-180 text-post-accent" />
          </OperationButton>
          <OperationButton name="Delete" hint="Remove; loop gets shorter" onClick={runDelete} disabled={selectedIds.length === 0}>
            <SquareIcon className="w-3.5 h-3.5 text-red-500" />
          </OperationButton>
          <OperationButton name="Stretch (2x)" hint="Resample, octave down" onClick={runStretch} disabled={selectedIds.length === 0}>
            <span className="text-[10px] font-mono text-post-accent font-bold">↔</span>
          </OperationButton>
          <OperationButton name="Squash (0.5x)" hint="Resample, octave up" onClick={runCompress} disabled={selectedIds.length === 0}>
            <span className="text-[10px] font-mono text-post-accent font-bold">→←</span>
          </OperationButton>
          <OperationButton name="Invert" hint="Multiply by -1" onClick={runInvert} disabled={selectedIds.length === 0}>
            <span className="text-[10px] font-mono text-post-accent font-bold">±</span>
          </OperationButton>
          <OperationButton name="Level (40%)" hint="Scale by 0.4 (about -8 dB)" onClick={runHalfVolume} disabled={selectedIds.length === 0}>
            <span className="text-[10px] font-mono text-post-accent font-bold">▼</span>
          </OperationButton>
        </div>
      </Panel>
    </Lab>
  );
}
