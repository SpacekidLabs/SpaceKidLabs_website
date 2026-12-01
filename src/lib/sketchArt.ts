import { seededRandom } from './seededRandom';

/**
 * The artwork of a sketch (and, in its accent colour, of an archive post): a picture of its own waveform, in the style of the sample pack covers
 * (scripts/make-pack-covers.ts). Nothing is saved: it's drawn from `peaks`, and the sketch's id picks the style,
 * colours and small variations. The same sketch always gets the same picture, whatever other sketches exist.
 * Without peaks (a written idea, or a demo not analysed yet) the waveform is made up from the id.
 */

export interface ArtPath {
  d: string;
  fill?: string;
  stroke?: string;
  width?: number;
  opacity?: number;
}

type Draw = (v: number[], rand: () => number, colors: string[]) => ArtPath[];

/** Width and height of the drawing (SVG viewBox). */
export const ART_SIZE = 400;
const MID = ART_SIZE / 2;
const BLACK = '#050505';
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const ORANGE = '#ffaa00', GOLD = '#ffcc66', WHITE = '#ffffff', GREY = '#8a8a8a', CYAN = '#00d8ff', PURPLE = '#c084fc';
/** Main colour, second colour, quiet colour. */
const PALETTES = [
  [ORANGE, WHITE, GREY],
  [WHITE, ORANGE, GREY],
  [ORANGE, CYAN, GREY],
  [CYAN, ORANGE, WHITE],
  [GOLD, ORANGE, WHITE],
  [PURPLE, ORANGE, WHITE],
];

// One decimal is plenty for a 400-unit drawing, keeps the page small, and is the same on every machine.
const f = (n: number) => +n.toFixed(1);
const polar = (r: number, a: number) => `${f(MID + Math.cos(a) * r)} ${f(MID + Math.sin(a) * r)}`;

function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  // Extra mixing, so ids that differ by one letter don't end up with the same style.
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return (h ^ (h >>> 13)) >>> 0;
}

/** Loudness of each bar, 0 to 1, stretched so a flat, heavily compressed track still shows its shape. */
function levels(peaks: string | undefined, rand: () => number): number[] {
  if (!peaks) {
    const [a, b, c] = [2 + rand() * 4, 7 + rand() * 9, rand() * 6];
    return Array.from({ length: 120 }, (_, i) => {
      const t = i / 120;
      return Math.min(1, Math.abs(Math.sin(t * a * Math.PI + c)) * 0.6 + Math.abs(Math.sin(t * b * Math.PI)) * 0.25 + rand() * 0.15);
    });
  }
  const raw = [...peaks].map(c => Math.max(0, ALPHABET.indexOf(c)) / 63);
  const sorted = [...raw].sort((a, b) => a - b);
  const low = sorted[Math.floor(raw.length * 0.04)], high = sorted[Math.floor(raw.length * 0.97)];
  return raw.map(v => 0.1 + 0.9 * Math.min(1, Math.max(0, (v - low) / (high - low || 1))));
}

/** The waveform at any position 0 to 1. */
function at(v: number[], t: number): number {
  const x = Math.min(1, Math.max(0, t)) * (v.length - 1), i = Math.floor(x);
  return v[i] + ((v[i + 1] ?? v[i]) - v[i]) * (x - i);
}

/** Groups many small shapes into one path per colour and opacity. */
function grouped() {
  const map = new Map<string, ArtPath>();
  return {
    add(d: string, style: Omit<ArtPath, 'd'>) {
      const key = JSON.stringify(style);
      const path = map.get(key);
      if (path) path.d += d;
      else map.set(key, { ...style, d });
    },
    paths: () => [...map.values()],
  };
}

/** The track as spokes around a circle. */
const burst: Draw = (v, rand, [a, b, c]) => {
  const out = grouped(), inner = 34 + rand() * 24, turn = rand() * Math.PI * 2;
  v.forEach((level, i) => {
    const angle = turn + (i / v.length) * Math.PI * 2;
    const color = level > 0.72 ? a : level > 0.4 ? b : c;
    out.add(`M${polar(inner, angle)}L${polar(inner + 10 + level * (172 - inner), angle)}`, { stroke: color, width: 2.4, opacity: 0.9 });
  });
  out.add(circle(inner - 10), { stroke: a, width: 1.5 });
  return out.paths();
};

/** The track as a spiral of tape. */
const reel: Draw = (v, rand, [a, b, c]) => {
  const out = grouped(), turns = 4 + Math.floor(rand() * 3), start = rand() * Math.PI * 2;
  const inner = 38, outer = 182, gap = (outer - inner) / (turns + 1), count = 300;
  const split = 0.3 + rand() * 0.4;
  for (let i = 0; i < count; i++) {
    const t = i / count, angle = start + t * turns * Math.PI * 2, r = inner + t * turns * gap;
    const level = at(v, t);
    out.add(`M${polar(r, angle)}L${polar(r + 1 + level * gap * 0.86, angle)}`, {
      stroke: level < 0.35 ? c : t < split ? a : b,
      // Wider blocks further out, in three steps.
      width: [2, 3.2, 4.4][Math.min(2, Math.floor(t * 3))],
      opacity: 0.95,
    });
  }
  out.add(circle(inner - 12), { stroke: a, width: 1.5 });
  return out.paths();
};

/** Stacked ridge lines, each a window further into the track; a few are torn sideways. */
const ridges: Draw = (v, rand, [a, b, c]) => {
  const rows = 20, points = 36, span = 0.2 + rand() * 0.15, gap = 290 / rows;
  return Array.from({ length: rows }, (_, row) => {
    const y = 80 + row * gap, torn = rand() < 0.18, dx = torn ? (rand() - 0.5) * 70 : 0;
    const line = Array.from({ length: points }, (_, k) => {
      const t = k / (points - 1), env = Math.sin(Math.PI * t) ** 1.3;
      const level = at(v, (row / rows) * (1 - span) + t * span) ** 2;
      return `${f(40 + t * 320 + dx)} ${f(y - level * env * gap * 4)}`;
    }).join('L');
    // Filled black, so nearer lines hide the ones behind them.
    return { d: `M${line}`, fill: BLACK, stroke: torn ? b : row % 7 === 6 ? c : a, width: 1.8 };
  });
};

/** The track wrapped into rows of cells, loud ones lit; a few rows slip sideways. */
const raster: Draw = (v, rand, [a, b, c]) => {
  const out = grouped(), rows = 26, cols = 16, w = 320 / cols, h = 320 / rows;
  const edge = rand();
  for (let row = 0; row < rows; row++) {
    const slip = rand() < 0.14 ? (rand() - 0.5) * 110 : 0;
    const color = slip ? b : Math.abs(row / rows - edge) < 0.12 ? c : a;
    for (let col = 0; col < cols; col++) {
      const level = at(v, (row * cols + col) / (rows * cols)) * (0.55 + rand() * 0.45);
      if (level < 0.18) continue;
      out.add(`M${f(40 + col * w + slip)} ${f(40 + row * h)}h${f(w - 1.5)}v${f(h - 2)}h${f(1.5 - w)}z`, {
        fill: color,
        opacity: [0.2, 0.4, 0.65, 0.95][Math.min(3, Math.floor(level * 4))],
      });
    }
  }
  return out.paths();
};

/** The track as one long recording, wrapped into tape lanes. */
const lanes: Draw = (v, rand, [a, b, c]) => {
  const out = grouped(), count = 6 + Math.floor(rand() * 4), bars = 46, h = 320 / count, w = 320 / bars;
  const first = Math.floor(rand() * count), second = Math.floor(rand() * count);
  for (let lane = 0; lane < count; lane++) {
    for (let k = 0; k < bars; k++) {
      const size = Math.max(1.5, at(v, (lane + k / bars) / count) ** 1.4 * h * 0.9);
      out.add(`M${f(40 + k * w)} ${f(40 + lane * h + (h - size) / 2)}h${f(w * 0.62)}v${f(size)}h${f(-w * 0.62)}z`, {
        fill: lane === first ? b : lane === second ? c : a,
        opacity: 0.9,
      });
    }
  }
  return out.paths();
};

/** The track mirrored around a point, as nested contour lines, like a map. */
const bloom: Draw = (v, rand, [a, b, c]) => {
  const layers = 16, points = 36, petals = 2 + Math.floor(rand() * 4), turn = rand() * Math.PI * 2, twist = (rand() - 0.5) * 0.2;
  const highlight = 2 + Math.floor(rand() * 3);
  return Array.from({ length: layers }, (_, layer) => {
    const scale = (1 - layer / (layers + 1)) ** 0.9;
    const line = Array.from({ length: points * 2 }, (_, k) => {
      // There and back through this layer's part of the track, so both sides match.
      const half = k < points ? k / points : 2 - k / points;
      const angle = turn + layer * twist + (k / (points * 2)) * Math.PI * 2;
      const level = at(v, layer / layers + half / layers);
      const wave = 0.5 + 0.5 * Math.cos(petals * (k / (points * 2)) * Math.PI * 2);
      return polar(scale * (85 + 75 * level * (0.5 + 0.5 * wave) + 30 * wave), angle);
    }).join('L');
    const color = layer % 5 === highlight ? b : layer % 5 === 0 ? c : a;
    return { d: `M${line}Z`, fill: BLACK, stroke: color, width: 1.8 };
  });
};

function circle(radius: number): string {
  const r = f(radius);
  return `M${f(MID - r)} ${MID}a${r} ${r} 0 1 0 ${f(2 * r)} 0a${r} ${r} 0 1 0 ${f(-2 * r)} 0`;
}

const STYLES: Draw[] = [burst, reel, ridges, raster, lanes, bloom];

export interface ArtSource {
  id: string;
  peaks?: string;
  /** Main colour, instead of one picked from the id. */
  color?: string;
  /** Which style, instead of one picked from the id: consecutive numbers look different. */
  style?: number;
}

export function sketchArt(sketch: ArtSource): ArtPath[] {
  // The number in front was picked so the first sketches cover every style. Changing it redraws every artwork.
  const seed = hash(`3622:${sketch.id}`);
  const rand = seededRandom(seed);
  const style = STYLES[(sketch.style ?? seed) % STYLES.length];
  const colors = sketch.color ? [sketch.color, WHITE, GREY] : PALETTES[Math.floor(seed / STYLES.length) % PALETTES.length];
  return style(levels(sketch.peaks, rand), rand, colors);
}
