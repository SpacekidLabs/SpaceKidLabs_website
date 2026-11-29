import { useState, useEffect, useRef } from 'react';
import { Volume2, Sliders, Play, Waves, Zap, Cpu, Filter, Activity, Info, Sparkles } from 'lucide-react';

type ExcitationType = 'noise' | 'sine' | 'click' | 'saw';
type NonlinearType = 'none' | 'tanh' | 'cubic' | 'diode';
type NodeType = 'excitation' | 'delay' | 'filter' | 'shaper';

export function WaveguidePlayground() {
  const [pitch, setPitch] = useState(220); // A3 frequency
  const [damping, setDamping] = useState(0.994); // feedback coefficient
  const [excitationType, setExcitationType] = useState<ExcitationType>('noise');
  const [nonlinearType, setNonlinearType] = useState<NonlinearType>('tanh');
  const [nonLinDrive, setNonLinDrive] = useState(0.4); // drive/saturation amount
  const [activeNode, setActiveNode] = useState<NodeType>('delay');
  
  const [isPlucking, setIsPlucking] = useState(false);
  const [isAudioSupported, setIsAudioSupported] = useState(true);
  
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationRef = useRef<number | null>(null);
  const amplitudeRef = useRef<number>(0);
  const activeFeedbackRef = useRef<number>(0);
  const audioCtxRef = useRef<AudioContext | null>(null);

  // Close the audio context when the post closes or the page changes.
  useEffect(() => () => {
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
  }, []);

  // Handle fallback if AudioContext is not available
  useEffect(() => {
    if (typeof window !== 'undefined' && !(window.AudioContext || (window as any).webkitAudioContext)) {
      setIsAudioSupported(false);
    }
  }, []);

  // Visual string animation loop using a canvas to simulate traveling waves
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resizeCanvas = () => {
      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width * window.devicePixelRatio;
      canvas.height = 120 * window.devicePixelRatio;
      ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
    };
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    let time = 0;
    const draw = () => {
      const w = canvas.width / window.devicePixelRatio;
      const h = 120;
      
      ctx.clearRect(0, 0, w, h);

      // Draw background trace grid lines
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.02)';
      ctx.lineWidth = 1;
      for (let x = 0; x < w; x += 30) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      // Decay the string vibration amplitude naturally
      amplitudeRef.current *= 0.95;
      if (amplitudeRef.current < 0.01) {
        amplitudeRef.current = 0;
      }

      // Draw active model wave
      ctx.beginPath();
      ctx.moveTo(10, h / 2);

      const numPoints = 80;
      for (let i = 0; i <= numPoints; i++) {
        const x = 10 + (w - 20) * (i / numPoints);
        
        // Base standing wave (1st harmonic)
        const fundamental = Math.sin((i / numPoints) * Math.PI);
        // Overtones
        const overtone1 = Math.sin((i / numPoints) * Math.PI * 2) * 0.35;
        const overtone2 = Math.sin((i / numPoints) * Math.PI * 3) * 0.2;
        
        // String flutter based on pitch and drive
        const wavePeriod = 2 * Math.PI * (pitch / 95);
        let flutter = Math.sin(time * wavePeriod + (i / numPoints) * Math.PI * 4) * 0.15;

        // Apply visual nonlinearity distortion clipping on the wave
        if (nonlinearType !== 'none') {
          const clipMult = 1.0 + nonLinDrive * 3;
          flutter = Math.tanh(flutter * clipMult) / clipMult;
        }

        const displacement = fundamental * (1 + overtone1 + overtone2) * Math.sin(time * 0.18);
        const totalWave = displacement + flutter;

        const y = h / 2 + totalWave * amplitudeRef.current * 32;
        ctx.lineTo(x, y);
      }

      // Colors adapted from current saturated or linear types
      let waveColor = 'rgba(255, 255, 255, 0.15)';
      if (amplitudeRef.current > 0.01) {
        if (nonlinearType === 'tanh') {
          waveColor = `rgba(255, 140, 0, ${0.4 + 0.6 * amplitudeRef.current})`;
        } else if (nonlinearType === 'diode') {
          waveColor = `rgba(0, 255, 204, ${0.4 + 0.6 * amplitudeRef.current})`;
        } else if (nonlinearType === 'cubic') {
          waveColor = `rgba(170, 0, 255, ${0.4 + 0.6 * amplitudeRef.current})`;
        } else {
          waveColor = `rgba(239, 68, 68, ${0.4 + 0.6 * amplitudeRef.current})`;
        }
      }

      ctx.strokeStyle = waveColor;
      ctx.shadowColor = nonlinearType === 'none' ? 'rgba(239, 68, 68, 0.4)' : nonlinearType === 'tanh' ? 'rgba(255, 140, 0, 0.5)' : 'rgba(0, 255, 204, 0.5)';
      ctx.shadowBlur = amplitudeRef.current > 0.01 ? amplitudeRef.current * 10 : 0;
      ctx.lineWidth = amplitudeRef.current > 0.01 ? 1.5 + amplitudeRef.current * 2 : 1.2;
      ctx.stroke();
      ctx.shadowBlur = 0; // reset

      // Draw bridge termination boundary pins
      ctx.fillStyle = nonlinearType === 'none' ? '#ef4444' : '#ffaa00';
      ctx.beginPath();
      ctx.arc(10, h / 2, 3, 0, Math.PI * 2);
      ctx.arc(w - 10, h / 2, 3, 0, Math.PI * 2);
      ctx.fill();

      // Traveling pointer indicating delay length cycle
      if (amplitudeRef.current > 0.01) {
        const speedMultiplier = (pitch / 220);
        const travelX = 10 + (w - 20) * ((time * 0.03 * speedMultiplier) % 1);
        ctx.fillStyle = '#00ffcc';
        ctx.beginPath();
        ctx.arc(travelX, h / 2, 3, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = 'rgba(0, 255, 204, 0.8)';
        ctx.font = '7px monospace';
        ctx.fillText('z^-M loop', travelX - 22, h / 2 - 12);
      }

      time += 1;
      animationRef.current = requestAnimationFrame(draw);
    };

    draw();

    return () => {
      window.removeEventListener('resize', resizeCanvas);
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, [pitch, nonlinearType, nonLinDrive]);

  // Karplus-Strong Audio synthesis carrying exact digital waveguide nodes
  const handlePluck = () => {
    setIsPlucking(true);
    setTimeout(() => setIsPlucking(false), 150);

    amplitudeRef.current = 1.0;

    if (!isAudioSupported) return;

    try {
      // One context for every pluck (a new one per pluck piled up and was never closed).
      if (!audioCtxRef.current) {
        const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
        audioCtxRef.current = new AudioCtxClass();
      }
      const audioCtx = audioCtxRef.current;
      // iOS Safari can create the context suspended; resuming inside the tap unlocks audio.
      if (audioCtx.state === 'suspended') audioCtx.resume();
      
      const sampleRate = audioCtx.sampleRate;
      const duration = 2.0; 
      const numSamples = sampleRate * duration;
      const buffer = audioCtx.createBuffer(1, numSamples, sampleRate);
      const data = buffer.getChannelData(0);

      // Buffer loop size based on fundamental frequency
      const delayPeriod = Math.floor(sampleRate / pitch);

      // Excitation impulses
      const delayLine = new Float32Array(delayPeriod);
      for (let i = 0; i < delayPeriod; i++) {
        if (excitationType === 'noise') {
          // Classic Karplus-strong high energy burst
          delayLine[i] = Math.random() * 2 - 1;
        } else if (excitationType === 'sine') {
          // Soft warm organic launch
          delayLine[i] = Math.sin((i / delayPeriod) * Math.PI) * 1.5;
        } else if (excitationType === 'saw') {
          // Buzzy string/bow tone
          delayLine[i] = ((i / delayPeriod) * 2 - 1) * 1.2;
        } else if (excitationType === 'click') {
          // Sharp hammer wood strike strike
          delayLine[i] = i < 5 ? (1.5 - i * 0.3) : 0;
        }
      }

      // High-pass DC-blocker tracking states to prevent nonlinear saturation accumulation
      let delayIndex = 0;
      let lastVal = 0;
      let lastOut = 0;

      for (let i = 0; i < numSamples; i++) {
        // 1. Read out delayed sample from circular list
        const currentSample = delayLine[delayIndex];
        data[i] = currentSample;

        const nextIndex = (delayIndex + 1) % delayPeriod;
        const nextSample = delayLine[nextIndex];

        // 2. Pure dynamic moving average lowpass (Damping)
        const movingAverage = (currentSample + nextSample) * 0.5;
        let feedback = movingAverage * damping;

        // 3. Nonlinear Waveshaping saturation inside active feedback path
        if (nonlinearType === 'tanh') {
          const drive = 1.0 + nonLinDrive * 5.0;
          feedback = Math.tanh(feedback * drive) / drive;
        } else if (nonlinearType === 'cubic') {
          const drive = 1.0 + nonLinDrive * 3.0;
          let temp = feedback * drive;
          temp = Math.max(-1.5, Math.min(1.5, temp)); // safety range limiter
          feedback = (temp - (temp * temp * temp) / 3.0) / drive;
        } else if (nonlinearType === 'diode') {
          const drive = 1.0 + nonLinDrive * 6.0;
          let temp = feedback * drive;
          // Half-wave asymmetric leak clipping
          if (temp > 0) {
            temp = Math.log(1.0 + temp);
          } else {
            temp = -Math.log(1.0 - temp) * 0.25; 
          }
          feedback = temp / drive;
        }

        // 4. Stable DC Blocker filter: y[n] = x[n] - x[n-1] + 0.995 * y[n-1]
        const hpfOut = feedback - lastVal + 0.995 * lastOut;
        lastVal = feedback;
        lastOut = hpfOut;
        feedback = hpfOut;

        // 5. Rewrite processed wave elements back into circular buffer
        delayLine[delayIndex] = feedback;
        delayIndex = nextIndex;
      }

      const bufferSource = audioCtx.createBufferSource();
      bufferSource.buffer = buffer;

      const gainNode = audioCtx.createGain();
      gainNode.gain.setValueAtTime(0.25, audioCtx.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration - 0.05);

      bufferSource.connect(gainNode);
      gainNode.connect(audioCtx.destination);
      bufferSource.start();
    } catch (e) {
      console.warn("Audio Context blocked or failed:", e);
    }
  };

  // Node glossary descriptions
  const nodeInfo = {
    excitation: {
      title: 'Excitation',
      formula: 'delay line filled once at n = 0',
      desc: 'At the start of each pluck the delay line is filled with M samples of the chosen excitation: white noise, a half-sine bump, a 5-sample click, or a rising ramp (saw). Nothing is added after that, so the loop only loses energy from then on.',
    },
    delay: {
      title: 'Delay line (z^-M)',
      formula: 'M = floor(f_s / f_0) samples',
      desc: 'The string is a delay line M samples long, where f_s is the sample rate of your audio device and f_0 is the pitch setting. A higher pitch means a shorter line. The averaging filter adds about half a sample to the loop, so the pitch you hear is close to f_s / (M + 1/2) rather than exactly the slider value.',
    },
    filter: {
      title: 'Low-pass and loss',
      formula: 'y[n] = g * (x[n] + x[n+1]) / 2',
      desc: 'Each sample is averaged with the next one, a gentle low-pass, and multiplied by the feedback amount g (0.950 to 0.999). High frequencies lose more on every pass than low ones, so the tone darkens as it decays. A DC blocker in the same loop stops the saturator from building up an offset.',
    },
    shaper: {
      title: 'Saturator',
      formula: 'tanh: y[n] = tanh(α * x[n]) / α',
      desc: 'A saturating curve inside the feedback loop, so it acts on every pass. Drive sets α, how hard the signal is pushed into the curve. tanh and cubic are symmetric and add odd harmonics; the diode curve treats the negative half much more gently than the positive half, which adds even harmonics as well.',
    }
  };

  return (
    <div className="border border-zinc-800 bg-[#0c0c0e] p-5 md:p-8 rounded-sm relative overflow-hidden mt-8">
      {/* Background ambient neon styling */}
      <div className="absolute top-0 right-0 left-0 h-[2px] bg-gradient-to-r from-transparent via-brand-orange/30 to-transparent" />

      {/* 1. INTERACTIVE DSP FLOWCHART / ARCHITECTURE SCHEMATIC */}
      <div className="mb-8">
        <div className="flex items-center justify-between mb-3 border-b border-zinc-900 pb-2">
          <span className="font-mono text-[9px] uppercase tracking-widest text-brand-orange flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" /> Karplus-Strong block diagram
          </span>
          <span className="font-mono text-[8px] text-zinc-500 uppercase tracking-widest hidden sm:inline">
            Click a block for details
          </span>
        </div>

        {/* Diagram Nodes container */}
        <div className="relative bg-black/60 border border-zinc-900/65 rounded p-5 flex flex-col md:flex-row items-center justify-between gap-6 overflow-hidden md:h-36">
          
          {/* Node: Excitation */}
          <button 
            onClick={() => setActiveNode('excitation')}
            className={`flex-1 w-full md:w-auto relative border p-3 rounded-sm transition-all text-left ${
              activeNode === 'excitation' 
                ? 'border-brand-orange/80 bg-brand-orange/10 shadow-[0_0_12px_rgba(255,170,0,0.15)]' 
                : 'border-zinc-850 bg-zinc-950/40 hover:border-zinc-700'
            }`}
          >
            <div className={`absolute top-0 right-0 h-1 w-8 rounded-r-sm ${isPlucking ? 'bg-amber-400 animate-ping' : ''}`} />
            <div className="flex items-center gap-2 mb-1">
              <Zap className={`w-3.5 h-3.5 ${activeNode === 'excitation' ? 'text-brand-orange' : 'text-zinc-500'}`} />
              <span className="font-mono text-[9.5px] uppercase tracking-wider text-white font-semibold">1. Excitation</span>
            </div>
            <p className="font-mono text-[8px] text-zinc-500 capitalize">{excitationType} burst</p>
          </button>

          {/* Connection Vector Arrow */}
          <div className="hidden md:flex items-center text-zinc-700 select-none">→</div >

          {/* Node: Delay Line */}
          <button 
            onClick={() => setActiveNode('delay')}
            className={`flex-1 w-full md:w-auto relative border p-3 rounded-sm transition-all text-left ${
              activeNode === 'delay' 
                ? 'border-brand-orange/80 bg-brand-orange/10 shadow-[0_0_12px_rgba(255,170,0,0.15)]' 
                : 'border-zinc-850 bg-zinc-950/40 hover:border-zinc-700'
            }`}
          >
            <div className="flex items-center gap-2 mb-1">
              <Cpu className={`w-3.5 h-3.5 ${activeNode === 'delay' ? 'text-brand-orange' : 'text-zinc-500'}`} />
              <span className="font-mono text-[9.5px] uppercase tracking-wider text-white font-semibold">2. Delay line</span>
            </div>
            <p className="font-mono text-[8px] text-zinc-500">{Math.floor(44100 / pitch)} samples at 44.1 kHz</p>
          </button>

          {/* Connection Vector Arrow */}
          <div className="hidden md:flex items-center text-zinc-700 select-none">→</div >

          {/* Node: Lowpass Filter */}
          <button 
            onClick={() => setActiveNode('filter')}
            className={`flex-1 w-full md:w-auto relative border p-3 rounded-sm transition-all text-left ${
              activeNode === 'filter' 
                ? 'border-brand-orange/80 bg-brand-orange/10 shadow-[0_0_12px_rgba(255,170,0,0.15)]' 
                : 'border-zinc-850 bg-zinc-950/40 hover:border-zinc-700'
            }`}
          >
            <div className="flex items-center gap-2 mb-1">
              <Filter className={`w-3.5 h-3.5 ${activeNode === 'filter' ? 'text-brand-orange' : 'text-zinc-500'}`} />
              <span className="font-mono text-[9.5px] uppercase tracking-wider text-white font-semibold">3. Low-pass + loss</span>
            </div>
            <p className="font-mono text-[8px] text-zinc-500">Feedback: {(damping * 100).toFixed(1)}% per pass</p>
          </button>

          {/* Connection Vector Arrow */}
          <div className="hidden md:flex items-center text-zinc-700 select-none">→</div >

          {/* Node: Nonlinear saturator feedback loop */}
          <button 
            onClick={() => setActiveNode('shaper')}
            className={`flex-1 w-full md:w-auto relative border p-3 rounded-sm transition-all text-left ${
              activeNode === 'shaper' 
                ? 'border-brand-orange/80 bg-brand-orange/10 shadow-[0_0_12px_rgba(255,170,0,0.15)]' 
                : 'border-zinc-850 bg-zinc-950/40 hover:border-zinc-700'
            }`}
          >
            <div className={`absolute left-0 bottom-0 top-0 w-0.5 rounded-l-sm bg-[#00ffcc]`} style={{ height: `${nonLinDrive * 100}%` }} />
            <div className="flex items-center gap-2 mb-1">
              <Activity className={`w-3.5 h-3.5 ${activeNode === 'shaper' ? 'text-brand-orange' : 'text-zinc-400'}`} />
              <span className="font-mono text-[9.5px] uppercase tracking-wider text-white font-semibold">4. Saturator</span>
            </div>
            <p className="font-mono text-[8px] text-zinc-500 capitalize">Curve: {nonlinearType}</p>
          </button>

        </div>
      </div>

      {/* 2. LIVE SECTOR: MATH DETAILS FROM CLICKED NODE (DYNAMIC GLOSSARY) */}
      {activeNode && (
        <div className="bg-[#111116] border border-zinc-900/80 p-4 rounded-sm mb-8 relative overflow-hidden transition-all duration-300">
          <div className="flex items-start gap-3.5">
            <div className="p-2 bg-brand-orange/10 border border-brand-orange/20 text-brand-orange rounded-sm mt-0.5">
              <Info className="w-4 h-4" />
            </div>
            <div className="flex-1 space-y-1">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <h3 className="text-white font-mono text-[11px] uppercase tracking-wider font-bold">
                  {nodeInfo[activeNode].title}
                </h3>
                <code className="text-[#00ffcc] font-mono text-[10px] bg-black/40 px-2 py-0.5 border border-zinc-900 leading-none">
                  {nodeInfo[activeNode].formula}
                </code>
              </div>
              <p className="text-zinc-400 text-xs font-sans font-light leading-relaxed pt-1.5">
                {nodeInfo[activeNode].desc}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 3. CORE SIMULATOR BODY: GRAPHICS & CONTROLS */}
      <div className="flex flex-col lg:flex-row gap-8 items-stretch">
        
        {/* Visualizer & Pluck Stage */}
        <div className="flex-1 flex flex-col justify-between min-h-[225px]">
          <div>
            <div className="flex items-center justify-between mb-4">
              <span className="font-mono text-[9px] uppercase tracking-widest text-brand-orange flex items-center gap-1.5 bg-brand-orange/10 px-2.5 py-0.5 rounded-sm border border-brand-orange/20">
                <Waves className="w-3.5 h-3.5" /> String
              </span>
              <span className="font-mono text-[9px] text-zinc-500 uppercase tracking-tight">
                MONO · 2 S PER PLUCK
              </span>
            </div>

            <div 
              onClick={handlePluck}
              className="w-full bg-black/60 hover:bg-black/80 border border-zinc-900 rounded cursor-pointer relative group flex items-center justify-center h-[120px] transition-all overflow-hidden"
              title="Click anywhere to pluck"
            >
              <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
              
              <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none select-none">
                <span className="font-mono text-[10px] text-white bg-black/80 px-4 py-2 border border-zinc-800 tracking-widest uppercase">
                  Click to pluck
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-4 border-t border-zinc-900 mt-4">
            <button
              onClick={handlePluck}
              className={`px-6 py-2.5 bg-brand-orange/10 hover:bg-brand-orange text-brand-orange hover:text-black font-mono text-xs font-bold uppercase tracking-widest border border-brand-orange/30 hover:border-brand-orange transition-all flex items-center gap-2 rounded-sm ${
                isPlucking ? 'scale-95 bg-brand-orange text-black' : ''
              }`}
            >
              <Play className="w-4 h-4 fill-current" /> Pluck String
            </button>
            <div className="font-mono text-[9px] text-zinc-500 flex items-center gap-2 uppercase">
              <Volume2 className="w-3.5 h-3.5 text-zinc-650" /> Animation is illustrative
            </div>
          </div>
        </div>

        {/* Physics Control Sliders */}
        <div className="w-full lg:w-[320px] bg-black/40 border border-zinc-900/60 p-5 flex flex-col justify-between rounded-sm">
          <div className="space-y-6">
            <div className="flex items-center gap-2 border-b border-zinc-900 pb-2">
              <Sliders className="w-3.5 h-3.5 text-brand-orange" />
              <span className="font-mono text-[10px] text-white uppercase tracking-widest">String controls</span>
            </div>

            {/* Parameter: Excitation profile selector */}
            <div className="space-y-2">
              <label className="font-mono text-xs text-zinc-400 block mb-1">1. Excitation</label>
              <div className="grid grid-cols-4 gap-1.5">
                {(['noise', 'sine', 'click', 'saw'] as ExcitationType[]).map((type) => (
                  <button
                    key={type}
                    onClick={() => setExcitationType(type)}
                    className={`font-mono text-[9px] uppercase py-1 border rounded-sm transition-all ${
                      excitationType === type 
                        ? 'border-brand-orange text-brand-orange bg-brand-orange/10' 
                        : 'border-zinc-850 text-zinc-500 hover:text-white'
                    }`}
                  >
                    {type}
                  </button>
                ))}
              </div>
            </div>

            {/* Slider 1: Pitch (String Length) */}
            <div className="space-y-1.5">
              <div className="flex justify-between font-mono text-xs text-zinc-400">
                <span>2. Pitch (delay length)</span>
                <span className="text-brand-orange font-semibold">{pitch} Hz</span>
              </div>
              <input
                aria-label="Pitch (delay length)"
                type="range"
                min="110" // A2
                max="660" // E5
                step="5"
                value={pitch}
                onChange={(e) => setPitch(Number(e.target.value))}
                className="w-full h-1 bg-zinc-850 rounded-lg appearance-none cursor-pointer accent-brand-orange"
              />
              <div className="flex justify-between font-mono text-[8px] text-zinc-600">
                <span>110 Hz [LONGER DELAY]</span>
                <span>660 Hz [SHORTER DELAY]</span>
              </div>
            </div>

            {/* Slider 2: Damping (Reflection loss / Materials) */}
            <div className="space-y-1.5">
              <div className="flex justify-between font-mono text-xs text-zinc-400">
                <span>3. Feedback per pass</span>
                <span className="text-[#00ffcc] font-semibold">{(damping * 100).toFixed(2)}%</span>
              </div>
              <input
                aria-label="Feedback per pass"
                type="range"
                min="0.950"
                max="0.999"
                step="0.001"
                value={damping}
                onChange={(e) => setDamping(Number(e.target.value))}
                className="w-full h-1 bg-zinc-850 rounded-lg appearance-none cursor-pointer accent-[#00ffcc]"
              />
              <div className="flex justify-between font-mono text-[8px] text-zinc-600">
                <span>95% [SHORT DECAY]</span>
                <span>99.9% [LONG DECAY]</span>
              </div>
            </div>

            {/* Parameter: Nonlinear Saturation Model */}
            <div className="space-y-2 pt-2 border-t border-zinc-900/60">
              <label className="font-mono text-xs text-zinc-400 block mb-1">4. Saturator in the loop</label>
              <div className="grid grid-cols-4 gap-1.5 mb-2">
                {(['none', 'tanh', 'cubic', 'diode'] as NonlinearType[]).map((type) => (
                  <button
                    key={type}
                    onClick={() => setNonlinearType(type)}
                    className={`font-mono text-[9px] uppercase py-1 border rounded-sm transition-all ${
                      nonlinearType === type 
                        ? 'border-[#00ffcc] text-[#00ffcc] bg-[#00ffcc]/10' 
                        : 'border-zinc-850 text-zinc-500 hover:text-white'
                    }`}
                  >
                    {type}
                  </button>
                ))}
              </div>

              {nonlinearType !== 'none' && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex justify-between font-mono text-xs text-zinc-400">
                    <span className="text-zinc-500">Drive</span>
                    <span className="text-[#00ffcc]">{(nonLinDrive * 100).toFixed(0)}%</span>
                  </div>
                  <input
                    aria-label="Saturator drive"
                    type="range"
                    min="0"
                    max="1.0"
                    step="0.02"
                    value={nonLinDrive}
                    onChange={(e) => setNonLinDrive(Number(e.target.value))}
                    className="w-full h-1 bg-zinc-850 rounded-lg appearance-none cursor-pointer accent-[#00ffcc]"
                  />
                </div>
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-zinc-950 mt-6 text-[10px] font-mono text-zinc-500 leading-normal">
            <span className="text-brand-orange font-bold block mb-0.5">[TRY]</span>
            <span className="text-zinc-350">Noise</span> with the <span className="text-zinc-350">diode</span> saturator at about 90% drive gives a grittier pluck with added even harmonics.
          </div>
        </div>
        
      </div>
    </div>
  );
}
