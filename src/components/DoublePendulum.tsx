import { useEffect, useRef, useState } from 'react';
import { Hand, Volume2, VolumeX } from 'lucide-react';
import { fadeOutAndClose } from '../lib/audio';
import workletUrl from './doublePendulum.worklet.js?url&no-inline';
import { ActionButton, Hint, Lab, LabHeader, Panel, Readout, Slider } from './ui/Lab';

const EARTH = 9.81;
/** Pixels per rod in the drawing. */
const ROD = 100;

interface Frame {
  x: number;
  t1: number;
  t2: number;
  /** The lower weight's path since the previous frame: x, y, x, y, … in rod lengths. */
  path: number[];
}

const REST: Frame = { x: 0, t1: 0, t2: 0, path: [] };

// Sliders run from 0 to 1; gravity, friction and tap cover wide ranges, so they are exponential.
const expo = (min: number, max: number) => ({
  to: (v: number) => min * Math.pow(max / min, v),
  from: (x: number) => Math.log(x / min) / Math.log(max / min),
});
const GRAVITY = expo(10_000, 1_000_000); // times Earth's
const FRICTION = expo(1.5, 150); // per second
const TAP = expo(0.05, 2); // metres

export function DoublePendulum() {
  const [gravity, setGravity] = useState(GRAVITY.from(195_000));
  const [length, setLength] = useState(1);
  const [friction, setFriction] = useState(FRICTION.from(8));
  const [strength, setStrength] = useState(TAP.from(0.5));
  const [volume, setVolume] = useState(0.7);
  const [frame, setFrame] = useState<Frame>(REST);
  const [moving, setMoving] = useState(false);
  const [resets, setResets] = useState(0);
  const [error, setError] = useState('');

  const ctxRef = useRef<AudioContext | null>(null);
  const masterRef = useRef<GainNode | null>(null);
  const nodeRef = useRef<Promise<AudioWorkletNode> | null>(null);
  const stillRef = useRef(false);

  const params = {
    type: 'params',
    gravity: EARTH * GRAVITY.to(gravity),
    length,
    friction: FRICTION.to(friction),
  };
  const paramsRef = useRef(params);
  paramsRef.current = params;

  useEffect(() => {
    nodeRef.current?.then(node => node.port.postMessage(paramsRef.current)).catch(() => {});
  }, [gravity, length, friction]);

  useEffect(() => {
    const ctx = ctxRef.current;
    if (ctx) masterRef.current?.gain.setTargetAtTime(volume, ctx.currentTime, 0.02);
  }, [volume]);

  useEffect(() => () => {
    fadeOutAndClose(ctxRef.current, masterRef.current);
    ctxRef.current = null;
    masterRef.current = null;
    nodeRef.current = null;
  }, []);

  const start = () => {
    const ctx = new AudioContext();
    const master = ctx.createGain();
    master.gain.setValueAtTime(volume, 0);
    master.connect(ctx.destination);
    ctxRef.current = ctx;
    masterRef.current = master;

    const node = ctx.audioWorklet.addModule(workletUrl).then(() => {
      const worklet = new AudioWorkletNode(ctx, 'double-pendulum', { numberOfInputs: 0, outputChannelCount: [1] });
      worklet.port.onmessage = ({ data }) => {
        if (data.reset) setResets(n => n + 1);
        if (data.idle || data.reset) {
          setFrame(REST);
          setMoving(false);
          return;
        }
        // Reduced motion: one still picture per tap instead of an animation.
        if (stillRef.current && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        stillRef.current = true;
        setFrame(data);
        setMoving(true);
      };
      worklet.connect(master);
      worklet.port.postMessage(paramsRef.current);
      return worklet;
    });
    nodeRef.current = node;
  };

  const tap = async () => {
    try {
      if (!ctxRef.current) start();
      // Inside the tap: iOS only starts audio from a gesture.
      const resumed = ctxRef.current!.state === 'suspended' ? ctxRef.current!.resume() : null;
      const node = await nodeRef.current!;
      await resumed;
      stillRef.current = false;
      node.port.postMessage({ type: 'tap', distance: TAP.to(strength) });
      setError('');
    } catch (e) {
      console.error(e);
      setError('This browser could not start the simulation.');
    }
  };

  const hz = Math.sqrt(params.gravity / length) / (2 * Math.PI);
  const ring = 13.8 / params.friction; // seconds to fall by 60 dB at small swings

  const ax = frame.x * ROD;
  const x1 = ax + ROD * Math.sin(frame.t1);
  const y1 = ROD * Math.cos(frame.t1);
  const x2 = x1 + ROD * Math.sin(frame.t2);
  const y2 = y1 + ROD * Math.cos(frame.t2);
  let trail = '';
  for (let i = 0; i < frame.path.length; i += 2) {
    trail += `${i ? 'L' : 'M'}${(frame.path[i] * ROD).toFixed(1)} ${(frame.path[i + 1] * ROD).toFixed(1)}`;
  }

  return (
    <Lab id="double-pendulum-lab">
      <LabHeader eyebrow="Double pendulum lab" title="Tap a Pendulum at Audio Rate">
        <ActionButton onClick={tap}>
          <Hand aria-hidden="true" className="w-3.5 h-3.5" />
          Tap
        </ActionButton>
      </LabHeader>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 space-y-4">
          <Panel title="Pendulum">
            <Slider
              label="Gravity"
              display={`${(Math.round(GRAVITY.to(gravity) / 1000) * 1000).toLocaleString('en')} × Earth`}
              min={0} max={1} step={0.005} value={gravity} onValue={setGravity}
            />
            <Slider
              label="Rod length"
              display={`${length.toFixed(2)} m`}
              min={0.3} max={3} step={0.05} value={length} onValue={setLength}
              hint="Both rods. Shorter rods swing faster, and the same tap throws them further."
            />
            <Slider
              label="Friction"
              display={`rings ${ring < 1 ? `${Math.round(ring * 1000)} ms` : `${ring.toFixed(1)} s`}`}
              min={0} max={1} step={0.005} value={friction} onValue={setFriction}
            />
          </Panel>
          <Panel title="Tap and output">
            <Slider
              label="Tap strength"
              display={`${TAP.to(strength).toFixed(2)} m`}
              min={0} max={1} step={0.005} value={strength} onValue={setStrength}
              hint="How far a tap moves the anchor out and back. Hard taps on short rods make it chaotic."
            />
            <Slider
              label="Output level"
              display={`${Math.round(volume * 100)}%`}
              icon={volume === 0 ? <VolumeX aria-hidden="true" className="w-4 h-4 text-zinc-500 shrink-0" /> : <Volume2 aria-hidden="true" className="w-4 h-4 text-zinc-400 shrink-0" />}
              min={0} max={1} step={0.02} value={volume} onValue={setVolume}
            />
          </Panel>
        </div>

        <div className="order-first lg:order-none lg:col-span-7 space-y-4">
          <button
            type="button"
            onClick={tap}
            aria-label="Tap the pendulum"
            className="block w-full bg-zinc-950/60 border border-zinc-900 hover:border-zinc-800 rounded-sm cursor-pointer touch-manipulation transition-colors"
          >
            <svg viewBox="-230 -230 460 460" aria-hidden="true" className="w-full max-h-[420px] font-mono">
              <line x1="-120" y1="0" x2="120" y2="0" className="stroke-zinc-800" strokeDasharray="3 3" />
              {trail && <path d={trail} fill="none" className="stroke-post-accent" strokeWidth="1.5" opacity="0.7" />}
              <line x1={ax} y1="0" x2={x1} y2={y1} className="stroke-zinc-600" strokeWidth="5" strokeLinecap="round" />
              <line x1={x1} y1={y1} x2={x2} y2={y2} className="stroke-zinc-600" strokeWidth="5" strokeLinecap="round" />
              <circle cx={ax} cy="0" r="5" className="fill-brand-gold" />
              <circle cx={x1} cy={y1} r="10" className="fill-zinc-300" />
              <circle cx={x2} cy={y2} r="12" className="fill-post-accent" />
              {!moving && (
                <text x="0" y="-60" textAnchor="middle" fontSize="14" letterSpacing="1" className="fill-zinc-400">
                  TAP HERE
                </text>
              )}
            </svg>
          </button>
          <Hint>
            The gold dot is the anchor the tap moves; the lower weight's sideways position is what you hear. It swings too
            fast to follow, so each frame shows one moment, and the line is the path of the lower weight since the frame
            before.
          </Hint>
          <Readout label="One rod alone">{hz < 100 ? hz.toFixed(1) : Math.round(hz)} Hz</Readout>
          <Readout label="Resets">{resets}</Readout>
          {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        </div>
      </div>
    </Lab>
  );
}
