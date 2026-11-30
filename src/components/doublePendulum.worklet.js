// AudioWorklet for the Double Pendulum lab: solves the equations of motion at audio rate.
//
// Two equal rods of length L and two equal weights hang from an anchor that the input moves sideways by X.
// With both angles measured from straight down and x = X / L, the equations only depend on w2 = g / L:
//
//   2 t1'' +   t2'' cos(d) + t2'^2 sin(d) + 2 (w2 sin(t1) + x'' cos(t1)) + 2 k t1' = 0      d = t1 - t2
//     t2'' +   t1'' cos(d) - t1'^2 sin(d) +    w2 sin(t2) + x'' cos(t2)  +   k t2' = 0
//
// The output is the sideways position of the lower weight, x + sin(t1) + sin(t2).

const OVERSAMPLE = 2;
const PATH_STEP = 8; // samples between two points of the drawn path
const PATH_MAX = 160;

class DoublePendulum extends AudioWorkletProcessor {
  constructor() {
    super();
    this.w2 = 9.81 * 195000;
    this.k = 8;
    this.length = 1;
    this.tail = 0; // what is left of the output at the last reset, fading out so the reset doesn't click
    this.rest();
    this.port.onmessage = ({ data }) => {
      if (data.type === 'params') {
        this.w2 = data.gravity / data.length;
        this.length = data.length;
        this.k = data.friction;
      } else if (data.type === 'tap') {
        this.tap(data.distance);
      }
    };
  }

  rest() {
    this.t1 = 0; this.t2 = 0; this.v1 = 0; this.v2 = 0;
    this.pulses = [];
    this.dcIn = 0; this.dcOut = 0; this.lastOut = 0;
    this.active = false;
    this.quiet = 0;
    this.sinceFrame = 0;
    this.path = [];
  }

  fadeTail(out, from) {
    for (let i = from; i < out.length; i++) {
      out[i] = this.tail;
      this.tail *= 0.98;
    }
  }

  // A tap moves the anchor out and back once, in half a swing: X(t) = A (1 - cos(2 pi t / T)) / 2.
  tap(distance) {
    const period = (2 * Math.PI) / Math.sqrt(this.w2);
    if (this.pulses.length < 4) this.pulses.push({ a: distance / this.length, T: period / 2, t: 0 });
    this.active = true;
    this.quiet = 0;
  }

  anchor(offset) {
    let x = 0, acc = 0;
    for (const p of this.pulses) {
      const t = p.t + offset;
      if (t < 0 || t >= p.T) continue;
      const w = (2 * Math.PI) / p.T;
      x += (p.a * (1 - Math.cos(w * t))) / 2;
      acc += (p.a * w * w * Math.cos(w * t)) / 2;
    }
    return [x, acc];
  }

  // Angular accelerations for one state, with the anchor accelerating at `acc`.
  accel(t1, t2, v1, v2, acc) {
    const d = t1 - t2, c = Math.cos(d), s = Math.sin(d);
    const r1 = -v2 * v2 * s - 2 * (this.w2 * Math.sin(t1) + acc * Math.cos(t1)) - 2 * this.k * v1;
    const r2 = v1 * v1 * s - this.w2 * Math.sin(t2) - acc * Math.cos(t2) - this.k * v2;
    const det = 2 - c * c;
    this.a1 = (r1 - c * r2) / det;
    this.a2 = (2 * r2 - c * r1) / det;
  }

  // One Runge-Kutta (RK4) step of h seconds.
  step(h) {
    const { t1, t2, v1, v2 } = this;
    const acc0 = this.anchor(0)[1], accM = this.anchor(h / 2)[1], accE = this.anchor(h)[1];
    this.accel(t1, t2, v1, v2, acc0);
    const a1 = this.a1, b1 = this.a2;
    const v1b = v1 + (a1 * h) / 2, v2b = v2 + (b1 * h) / 2;
    this.accel(t1 + (v1 * h) / 2, t2 + (v2 * h) / 2, v1b, v2b, accM);
    const a2 = this.a1, b2 = this.a2;
    const v1c = v1 + (a2 * h) / 2, v2c = v2 + (b2 * h) / 2;
    this.accel(t1 + (v1b * h) / 2, t2 + (v2b * h) / 2, v1c, v2c, accM);
    const a3 = this.a1, b3 = this.a2;
    const v1d = v1 + a3 * h, v2d = v2 + b3 * h;
    this.accel(t1 + v1c * h, t2 + v2c * h, v1d, v2d, accE);
    const a4 = this.a1, b4 = this.a2;
    this.t1 = t1 + (h / 6) * (v1 + 2 * v1b + 2 * v1c + v1d);
    this.t2 = t2 + (h / 6) * (v2 + 2 * v2b + 2 * v2c + v2d);
    this.v1 = v1 + (h / 6) * (a1 + 2 * a2 + 2 * a3 + a4);
    this.v2 = v2 + (h / 6) * (b1 + 2 * b2 + 2 * b3 + b4);
    for (const p of this.pulses) p.t += h;
    if (this.pulses.length && this.pulses[0].t >= this.pulses[0].T) this.pulses = this.pulses.filter(p => p.t < p.T);
  }

  frame(x, extra) {
    this.port.postMessage({ type: 'frame', x, t1: this.t1, t2: this.t2, path: this.path, ...extra });
    this.path = [];
    this.sinceFrame = 0;
  }

  process(_inputs, outputs) {
    const out = outputs[0][0];
    if (!this.active) {
      this.fadeTail(out, 0);
      return true;
    }
    const h = 1 / (sampleRate * OVERSAMPLE);

    for (let i = 0; i < out.length; i++) {
      for (let o = 0; o < OVERSAMPLE; o++) this.step(h);

      const fast = Math.max(Math.abs(this.v1), Math.abs(this.v2)) * h;
      if (!(fast < 0.5) || !Number.isFinite(this.t1 + this.t2)) {
        // Too fast to solve at this step size: put it back at rest.
        this.tail += this.lastOut;
        this.rest();
        this.frame(0, { reset: true });
        this.fadeTail(out, i);
        return true;
      }

      const x = this.anchor(0)[0];
      const pos = (x + Math.sin(this.t1) + Math.sin(this.t2)) / 2;
      // DC blocker (about 15 Hz), then a soft limit: never above 0.5 whatever the pendulum does.
      const r = 1 - (2 * Math.PI * 15) / sampleRate;
      this.dcOut = pos - this.dcIn + r * this.dcOut;
      this.dcIn = pos;
      this.lastOut = Math.tanh(this.dcOut) * 0.5;
      out[i] = this.lastOut + this.tail;
      this.tail *= 0.98;

      if (++this.sinceFrame % PATH_STEP === 0 && this.path.length < PATH_MAX * 2) {
        this.path.push(
          x + Math.sin(this.t1) + Math.sin(this.t2),
          Math.cos(this.t1) + Math.cos(this.t2),
        );
      }
    }

    const swing = Math.max(
      Math.abs(Math.sin(this.t1)), Math.abs(Math.sin(this.t2)),
      Math.abs(this.v1) / Math.sqrt(this.w2), Math.abs(this.v2) / Math.sqrt(this.w2),
      Math.abs(this.dcOut),
    );
    this.quiet = swing < 5e-5 ? this.quiet + out.length : 0;
    if (this.quiet > sampleRate * 0.1) {
      this.rest();
      this.frame(0, { idle: true });
    } else if (this.sinceFrame >= sampleRate / 60) {
      this.frame(this.anchor(0)[0]);
    }
    return true;
  }
}

registerProcessor('double-pendulum', DoublePendulum);
