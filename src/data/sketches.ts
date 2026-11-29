import data from './sketches.json';

/**
 * Sketches: unfinished demos and loose ideas, shown on /sketches.
 *
 * The entries live in sketches.json (newest first). The easiest way to add one is the local dashboard:
 * run `npm run dev` and open http://localhost:3000/dev. To add one by hand, copy an entry in the JSON.
 * - kind 'demo': a rough recording. Put the mp3 in public/audio/sketches/ and set `file` to its path,
 *   e.g. '/audio/sketches/night-drive.mp3'. Leave `file` out and the card shows "audio coming soon".
 * - kind 'idea': a written note. `text` can hold several paragraphs separated by a blank line.
 * - `hidden: true`: a draft, left off the page until it's published.
 */

export type SketchKind = 'demo' | 'idea';

export interface Sketch {
  id: string;
  kind: SketchKind;
  title: string;
  /** YYYY-MM-DD */
  date: string;
  /** Short note shown under the title (demos), or the idea itself. */
  text?: string;
  /** Audio file under public/, for demos. */
  file?: string;
  /** Waveform outline of the audio: SKETCH_PEAK_BARS characters, one per bar (see Waveform.tsx). */
  peaks?: string;
  /** Length of the audio in seconds. */
  duration?: number;
  /** Optional extras shown as small chips, e.g. BPM, key, gear. */
  tags?: string[];
  /** A draft: saved, but not shown until it's published from /dev (or by Claude, when you say so). */
  hidden?: boolean;
}

/** Bars in a demo's waveform (samples use 64; demos are whole tracks, so they get more). */
export const SKETCH_PEAK_BARS = 120;

export const SKETCHES =(data as Sketch[]).filter(s => !s.hidden);
