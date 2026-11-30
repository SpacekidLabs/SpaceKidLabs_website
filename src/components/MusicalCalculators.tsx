import { useState, useRef, useEffect } from 'react';
import { Lab, LabHeader, Panel, PlayButton, Slider } from './ui/Lab';
import { fieldClass, labelClass } from './ui/Field';

export function MusicalCalculators() {
  const [bpm, setBpm] = useState<number>(120);
  
  // Frequency/Pitch states
  const [freqInput, setFreqInput] = useState<string>("440");
  const [pitchName, setPitchName] = useState<string>("A4");
  const [centsDeviation, setCentsDeviation] = useState<number>(0);
  const [midiNoteVal, setMidiNoteVal] = useState<number>(69);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  
  // Resampling / Stretch states
  const [origBpm, setOrigBpm] = useState<number>(120);
  const [targetBpm, setTargetBpm] = useState<number>(140);
  const [semitoneShift, setSemitoneShift] = useState<number>(2.68);
  const [centsShift, setCentsShift] = useState<number>(268.4);
  const [percentRatio, setPercentRatio] = useState<number>(116.7);
  
  // Audio File Size states
  const [durationMin, setDurationMin] = useState<number>(3);
  const [durationSec, setDurationSec] = useState<number>(20);
  const [sampleRate, setSampleRate] = useState<number>(44100);
  const [bitDepth, setBitDepth] = useState<number>(16);
  const [channels, setChannels] = useState<number>(2); // 1 = Mono, 2 = Stereo

  const audioCtxRef = useRef<AudioContext | null>(null);
  const oscRef = useRef<OscillatorNode | null>(null);
  const gainRef = useRef<GainNode | null>(null);

  // 1. Calculations: Delay Times (ms) based on BPM
  const calcDelayTime = (fraction: number) => {
    // quarter note is 60000 / bpm
    return (60000 / bpm) * fraction;
  };

  const delayTypes = [
    { name: '1/2 (Half Note)', mult: 2.0 },
    { name: '1/2 Triplet', mult: 4 / 3 },
    { name: '1/2 Dotted', mult: 3.0 },
    { name: '1/4 (Quarter)', mult: 1.0 },
    { name: '1/4 Triplet', mult: 2 / 3 },
    { name: '1/4 Dotted', mult: 1.5 },
    { name: '1/8 (Eighth)', mult: 0.5 },
    { name: '1/8 Triplet', mult: 1 / 3 },
    { name: '1/8 Dotted', mult: 0.75 },
    { name: '1/16 (Sixteenth)', mult: 0.25 },
    { name: '1/16 Triplet', mult: 1 / 6 },
    { name: '1/16 Dotted', mult: 0.375 },
    { name: '1/32 (Thirty-Second)', mult: 0.125 },
  ];

  // 2. calculations: Note to frequency and Frequency to note
  // Note names
  const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

  const handleMidiChange = (midi: number) => {
    setMidiNoteVal(midi);
    const f = 440 * Math.pow(2, (midi - 69) / 1200 * 100);
    setFreqInput(f.toFixed(2));
    
    const noteName = NOTE_NAMES[midi % 12];
    const octave = Math.floor(midi / 12) - 1;
    setPitchName(`${noteName}${octave}`);
    setCentsDeviation(0);

    // Update playing osc on fly
    if (isPlaying && oscRef.current && audioCtxRef.current) {
      oscRef.current.frequency.setValueAtTime(f, audioCtxRef.current.currentTime);
    }
  };

  const handleFreqChange = (freqStr: string) => {
    setFreqInput(freqStr);
    const f = parseFloat(freqStr);
    if (!isNaN(f) && f > 0) {
      // midi = 69 + 12 * log2(f / 440)
      const exactMidi = 69 + 12 * Math.log2(f / 440);
      const roundedMidi = Math.round(exactMidi);
      if (roundedMidi >= 0 && roundedMidi <= 127) {
        setMidiNoteVal(roundedMidi);
        const noteName = NOTE_NAMES[roundedMidi % 12];
        const octave = Math.floor(roundedMidi / 12) - 1;
        const cents = (exactMidi - roundedMidi) * 100;
        setPitchName(`${noteName}${octave}`);
        setCentsDeviation(cents);
      }

      if (isPlaying && oscRef.current && audioCtxRef.current) {
        oscRef.current.frequency.setValueAtTime(f, audioCtxRef.current.currentTime);
      }
    }
  };

  const toggleSound = () => {
    try {
      if (isPlaying) {
        stopSound();
      } else {
        if (!audioCtxRef.current) {
          const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
          audioCtxRef.current = new AudioContextClass();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended') {
          ctx.resume();
        }

        const osc = ctx.createOscillator();
        const gainNode = ctx.createGain();

        const f = parseFloat(freqInput) || 440;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, ctx.currentTime);

        gainNode.gain.setValueAtTime(0.001, ctx.currentTime);
        gainNode.gain.linearRampToValueAtTime(0.08, ctx.currentTime + 0.1);

        osc.connect(gainNode);
        gainNode.connect(ctx.destination);
        osc.start();

        oscRef.current = osc;
        gainRef.current = gainNode;
        setIsPlaying(true);
      }
    } catch (e) {
      console.warn("Could not start audio context", e);
    }
  };

  const stopSound = () => {
    if (oscRef.current && gainRef.current && audioCtxRef.current) {
      const now = audioCtxRef.current.currentTime;
      try {
        gainRef.current.gain.cancelScheduledValues(now);
        gainRef.current.gain.setValueAtTime(gainRef.current.gain.value, now);
        gainRef.current.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
        
        const oldOsc = oscRef.current;
        const oldGain = gainRef.current;
        oscRef.current = null;
        gainRef.current = null;

        setTimeout(() => {
          try {
            oldOsc.stop();
            oldOsc.disconnect();
            oldGain.disconnect();
          } catch (e) {}
        }, 120);
      } catch (e) {}
    }
    setIsPlaying(false);
  };

  useEffect(() => {
    return () => {
      stopSound();
      audioCtxRef.current?.close().catch(() => {});
      audioCtxRef.current = null;
    };
  }, []);

  // 3. Resampling Rate change / pitch stretch calculation
  useEffect(() => {
    if (origBpm > 0 && targetBpm > 0) {
      const ratio = targetBpm / origBpm;
      const semitones = 12 * Math.log2(ratio);
      const cents = semitones * 100;

      setPercentRatio(ratio * 100);
      setSemitoneShift(semitones);
      setCentsShift(cents);
    }
  }, [origBpm, targetBpm]);

  // 4. File sizing computations
  const getFileSizeMB = () => {
    const totalSecs = durationMin * 60 + durationSec;
    // Bytes = sampleRate * (bitDepth / 8) * channels * seconds
    const bytes = sampleRate * (bitDepth / 8) * channels * totalSecs;
    const mb = bytes / (1024 * 1024);
    return mb.toFixed(2);
  };

  return (
    <Lab id="musical-calculators">
      <LabHeader eyebrow="Studio calculators" title="Utility Rack" />
      <p className="text-sm text-zinc-400 font-sans font-light">
        Delay times from a tempo, notes to frequencies, the pitch change from resampling to a new tempo, and uncompressed file sizes.
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* LEFT COLUMN: delay and reverb calculator */}
        <div className="lg:col-span-6 space-y-6">
          <Panel title="Delay Times from Tempo" right="60000 / BPM">

            <div className="space-y-4">
              <div className="flex items-center gap-4">
                <Slider
                  label="Tempo (BPM)"
                  display={`${bpm} BPM`}
                  min={40} max={220} value={bpm} onValue={setBpm}
                  className="flex-1"
                />
                <input
                  aria-label="Project Tempo (BPM)"
                  type="number"
                  min="40"
                  max="220"
                  value={bpm}
                  onChange={(e) => setBpm(Math.max(40, Math.min(250, parseInt(e.target.value) || 120)))}
                  className={fieldClass('sm', 'w-20 font-mono text-xs text-center')}
                />
              </div>
            </div>

            {/* Delay subdiv grid */}
            <div className="space-y-1.5">
              <div className="grid grid-cols-3 text-zinc-600 font-mono text-[10px] uppercase tracking-wider border-b border-zinc-900 pb-1 mb-1 px-1">
                <span>Value</span>
                <span className="text-right">Delay Time</span>
                <span className="text-right">Rate (1 / time)</span>
              </div>
              <div tabIndex={0} role="region" aria-label="Delay times per note value" className="max-h-[220px] overflow-y-auto space-y-1 pr-1 custom-scrollbar">
                {delayTypes.map((tap, idx) => {
                  const ms = calcDelayTime(tap.mult);
                  // Frequency of LFO in Hz is 1 / (ms / 1000)
                  const hz = 1000 / ms;

                  return (
                    <div 
                      key={idx} 
                      className="grid grid-cols-3 text-zinc-350 font-mono text-[10px] p-1.5 bg-black/60 hover:bg-zinc-900 border border-zinc-900 hover:border-zinc-800 transition-all rounded-sm px-2"
                    >
                      <span className="text-zinc-500 group-hover:text-zinc-300 font-sans">{tap.name}</span>
                      <span className="text-right text-post-accent font-bold">{ms.toFixed(1)} ms</span>
                      <span className="text-right text-zinc-500">{hz.toFixed(2)} Hz</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Pre-delay tips */}
            <div className="p-3 bg-black/60 border border-zinc-900 rounded-sm">
              <div className="text-[11px] text-zinc-300 font-mono font-bold uppercase mb-1">
                Reverb pre-delay
              </div>
              <p className="text-[11px] text-zinc-500 leading-normal font-sans font-light">
                A tempo-synced pre-delay lets the start of a vocal sound before the reverb comes in. At {bpm} BPM, a 1/64 note is <strong className="text-white">{(calcDelayTime(1/16)).toFixed(1)} ms</strong> and a 1/256 note is <strong className="text-white">{(calcDelayTime(1/64)).toFixed(1)} ms</strong>.
              </p>
            </div>
          </Panel>
        </div>

        {/* RIGHT COLUMN: pitch converting & stretch calculators */}
        <div className="lg:col-span-6 space-y-6">
          
          {/* Note Pitch to Freq mapping */}
          <Panel title="Note and Frequency" right="A4 = 440 HZ">

            <div className="grid grid-cols-2 gap-4">
              <div>
                <span className={labelClass("sm")}>Frequency (Hz)</span>
                <input
                  aria-label="Frequency (Hz)"
                  type="text"
                  value={freqInput}
                  onChange={(e) => handleFreqChange(e.target.value)}
                  className={fieldClass('sm', 'font-mono text-xs')}
                />
              </div>
              <div>
                <span className={labelClass("sm")}>Nearest Note</span>
                <div className={fieldClass('sm', 'font-mono text-xs font-bold')}>
                  {pitchName} {centsDeviation !== 0 ? `(${centsDeviation > 0 ? '+' : ''}${centsDeviation.toFixed(1)}¢)` : ''}
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <Slider
                label="MIDI note"
                display={`MIDI ${midiNoteVal} (${NOTE_NAMES[midiNoteVal % 12]}${Math.floor(midiNoteVal / 12) - 1})`}
                min={21} max={108} value={midiNoteVal} onValue={handleMidiChange}
                hint="A0 to C8, the range of a piano; 60 is middle C (C4)"
              />
            </div>

            {/* Live synth preview button */}
            <PlayButton playing={isPlaying} label="Play sine tone" stopLabel="Stop tone" className="w-full" onClick={toggleSound} />
          </Panel>

          {/* Time stretch / Sample rate resample pitch shift */}
          <Panel title="Resample to a New Tempo" right="12 × LOG2(RATIO)">

            <p className="text-[10px] text-zinc-500 leading-normal mb-4 font-sans font-light">
              Changing a sample's tempo by changing its playback speed, as a tape machine or a sampler without time-stretch does, also changes its pitch. Enter the sample's tempo and the project tempo to get the playback speed and the resulting pitch shift.
            </p>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <span className={labelClass("sm")}>Sample BPM</span>
                <input
                  aria-label="Sample BPM"
                  type="number"
                  min="30"
                  max="300"
                  value={origBpm}
                  onChange={(e) => setOrigBpm(Math.max(30, parseInt(e.target.value) || 120))}
                  className={fieldClass('sm', 'font-mono text-xs')}
                />
              </div>
              <div>
                <span className={labelClass("sm")}>Project BPM</span>
                <input
                  aria-label="Project BPM"
                  type="number"
                  min="30"
                  max="300"
                  value={targetBpm}
                  onChange={(e) => setTargetBpm(Math.max(30, parseInt(e.target.value) || 140))}
                  className={fieldClass('sm', 'font-mono text-xs')}
                />
              </div>
            </div>

            <div className="bg-black/60 border border-zinc-900 p-3 rounded-sm font-mono text-[11px] space-y-2 text-zinc-400">
              <div className="flex justify-between border-b border-zinc-900 pb-1.5">
                <span>Playback speed:</span>
                <span className="text-white font-bold">{percentRatio.toFixed(1)}%</span>
              </div>
              <div className="flex justify-between border-b border-zinc-900 pb-1.5">
                <span>Pitch shift:</span>
                <span className="text-post-accent font-bold">
                  {semitoneShift >= 0 ? '+' : ''}{semitoneShift.toFixed(2)} semitones
                </span>
              </div>
              <div className="flex justify-between text-[10px] text-zinc-500 pt-0.5">
                <span>In cents:</span>
                <span>{centsShift >= 0 ? '+' : ''}{centsShift.toFixed(0)}¢</span>
              </div>
            </div>
          </Panel>

          {/* Sample Sizing data calculator */}
          <Panel title="Uncompressed File Size" right="PCM">

            <div className="grid grid-cols-2 gap-4">
              <div>
                <span className={labelClass("sm")}>Duration (Min:Sec)</span>
                <div className="flex gap-1.5">
                  <input
                    aria-label="Duration minutes"
                    type="number"
                    min="0"
                    placeholder="Min"
                    value={durationMin}
                    onChange={(e) => setDurationMin(Math.max(0, parseInt(e.target.value) || 0))}
                    className={fieldClass('sm', 'font-mono text-xs')}
                  />
                  <input
                    aria-label="Duration seconds"
                    type="number"
                    min="0"
                    max="59"
                    placeholder="Sec"
                    value={durationSec}
                    onChange={(e) => setDurationSec(Math.max(0, Math.min(59, parseInt(e.target.value) || 0)))}
                    className={fieldClass('sm', 'font-mono text-xs')}
                  />
                </div>
              </div>

              <div>
                <span className={labelClass("sm")}>Sample Rate</span>
                <select aria-label="Sample rate"
                  value={sampleRate}
                  onChange={(e) => setSampleRate(parseInt(e.target.value))}
                  className={fieldClass('sm', 'font-mono text-xs')}
                >
                  <option value={44100}>44.1 kHz (CD)</option>
                  <option value={48000}>48 kHz (video)</option>
                  <option value={88200}>88.2 kHz</option>
                  <option value={96000}>96 kHz</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <span className={labelClass("sm")}>Bit Depth</span>
                <select aria-label="Bit depth"
                  value={bitDepth}
                  onChange={(e) => setBitDepth(parseInt(e.target.value))}
                  className={fieldClass('sm', 'font-mono text-xs')}
                >
                  <option value={16}>16-bit integer</option>
                  <option value={24}>24-bit integer</option>
                  <option value={32}>32-bit float</option>
                </select>
              </div>

              <div>
                <span className={labelClass("sm")}>Channels</span>
                <select aria-label="Channels"
                  value={channels}
                  onChange={(e) => setChannels(parseInt(e.target.value))}
                  className={fieldClass('sm', 'font-mono text-xs')}
                >
                  <option value={1}>1 (mono)</option>
                  <option value={2}>2 (stereo)</option>
                </select>
              </div>
            </div>

            <div className="p-3 bg-black/60 border border-zinc-900 rounded-sm text-center font-mono">
              <span className="text-[10px] text-zinc-500 uppercase block">Audio data, without file header:</span>
              <span className="text-lg text-white font-bold tracking-tight">{getFileSizeMB()} MiB</span>
            </div>
          </Panel>

        </div>
      </div>
    </Lab>
  );
}
