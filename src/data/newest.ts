import { ARCHIVE_LIST } from 'virtual:archive-list';
import { DEFAULT_POST_TYPE } from '../lib/postTypes';
import { SKETCHES, type Sketch } from './sketches';
import { TOOLS, toolPath } from './tools';

/** One piece of work in the home page's feed. Sample packs have no date, so they aren't in it. */
export interface Work {
  key: string;
  /** "release", "lab", "demo"… */
  kind: string;
  section: 'Tools' | 'Archive' | 'Sketches';
  title: string;
  text?: string;
  date: string;
  to: string;
  /** Set for sketches: their artwork shows in the feed. */
  sketch?: Sketch;
}

const firstLine = (s?: string) => s?.split('\n')[0].slice(0, 160);

/** Tool releases, archive posts and sketches together, newest first. */
export const NEWEST: Work[] = [
  ...TOOLS.flatMap((t): Work[] => (t.release?.date
    ? [{ key: `tool-${t.slug}`, kind: 'release', section: 'Tools', title: `${t.title} ${t.release.version}`, text: t.hook, date: t.release.date, to: toolPath(t.slug) }]
    : [])),
  ...ARCHIVE_LIST.map((p): Work => ({
    key: `post-${p.slug}`, kind: p.type ?? DEFAULT_POST_TYPE, section: 'Archive', title: p.title, text: p.description, date: p.date, to: `/archive/${p.slug}`,
  })),
  ...SKETCHES.map((s): Work => ({
    key: `sketch-${s.id}`, kind: s.kind, section: 'Sketches', title: s.title, text: firstLine(s.text), date: s.date, to: `/sketches#${s.id}`, sketch: s,
  })),
].sort((a, b) => b.date.localeCompare(a.date));
