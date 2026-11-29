/**
 * Adds a waveform outline (peaks) and length (duration, seconds) to every demo in src/data/sketches.json
 * that has an audio file but no waveform yet, so /sketches can draw it.
 *
 * Demos added from /dev get these in the browser (src/lib/devAudio.ts); this script is for demos added
 * by hand, or to redo them all:
 *   npm run sketch-peaks            (only demos without peaks)
 *   npm run sketch-peaks -- --force (every demo)
 *
 * Needs ffmpeg (brew install ffmpeg). Same outline format as the samples (see make-sample-previews.ts),
 * just with more bars because demos are whole tracks.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { SKETCH_PEAK_BARS } from '../src/data/sketches';

const ROOT = resolve(import.meta.dirname, '..');
const DATA_FILE = join(ROOT, 'src', 'data', 'sketches.json');
const FORCE = process.argv.includes('--force');
const PEAK_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
// Read the audio the way the dashboard does in the browser (44.1 kHz, loudest of the two channels, not a mono
// mix), so a demo's waveform looks the same whether it came from here or from /dev.
const RATE = 44100;
const CHANNELS = 2;

/** Loudest point in each slice of the sound, scaled so the loudest bar is full height; and the length. */
function analyse(file: string): { peaks: string; duration: number } {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-ac', String(CHANNELS), '-ar', String(RATE), '-f', 'f32le', '-'], {
    maxBuffer: 1 << 30,
  });
  if (r.status !== 0) throw new Error(`ffmpeg failed on ${file}: ${r.stderr}`);
  const pcm = new Float32Array(r.stdout.buffer, r.stdout.byteOffset, Math.floor(r.stdout.byteLength / 4));
  const frames = Math.floor(pcm.length / CHANNELS);
  const bars = new Array(SKETCH_PEAK_BARS).fill(0);
  for (let i = 0; i < frames * CHANNELS; i++) {
    const bar = Math.min(SKETCH_PEAK_BARS - 1, Math.floor((Math.floor(i / CHANNELS) / frames) * SKETCH_PEAK_BARS));
    bars[bar] = Math.max(bars[bar], Math.abs(pcm[i]));
  }
  const loudest = Math.max(...bars) || 1;
  return {
    peaks: bars.map(v => PEAK_ALPHABET[Math.round((v / loudest) * 63)]).join(''),
    duration: Math.round((frames / RATE) * 10) / 10,
  };
}

type Entry = { id: string; kind: string; file?: string; peaks?: string; duration?: number };
const list = JSON.parse(readFileSync(DATA_FILE, 'utf8')) as Entry[];
let changed = 0;

for (const s of list) {
  if (s.kind !== 'demo' || !s.file || (s.peaks && !FORCE)) continue;
  const path = join(ROOT, 'public', s.file);
  if (!existsSync(path)) {
    console.warn(`skip ${s.id}: ${s.file} not found`);
    continue;
  }
  Object.assign(s, analyse(path));
  changed++;
  console.log(`${s.id}: ${s.duration}s`);
}

if (changed) {
  // One entry per line, like the file already is, so diffs stay readable.
  const line = (s: Entry) => `{ ${Object.entries(s).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(', ')} }`;
  writeFileSync(DATA_FILE, '[\n' + list.map(s => '  ' + line(s)).join(',\n') + '\n]\n');
}
console.log(changed ? `Updated ${changed} demo(s).` : 'Nothing to do.');
