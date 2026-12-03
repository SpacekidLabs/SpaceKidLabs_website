/**
 * The YouTube videos on /videos (website#109).
 *
 * - At build time, scripts/fetch-videos.ts writes the live list from https://spacekidlabs.com/api/videos to
 *   src/data/videos.json, so the built page already shows them;
 * - on the page, /api/videos (worker/videos.ts) answers with the same list fresh from YouTube, so a video made public
 *   since the last build shows up too.
 *
 * Only public videos are ever in either. Which tool a video is about comes from its title ("BIRD: ...") or from the
 * tool's own video in tools.ts; nothing needs to be typed in for a new video.
 */
import { TOOLS, toolPath } from './tools';
import BUILT from './videos.json';

export interface PublicVideo {
  id: string;
  title: string;
  /** When it went public (ISO). */
  published: string;
  /** "2:30" */
  duration: string;
}

export type VideoKind = 'showcase' | 'short';

export interface ShownVideo extends PublicVideo {
  kind: VideoKind;
  /** The title without "#Shorts". */
  name: string;
  /** What it's about, with a link: a tool page or the beta page. */
  about: { label: string; path: string; slug: string } | null;
}

export const CHANNEL_URL = 'https://www.youtube.com/@SpaceKidLabs';

export const BUILT_VIDEOS = BUILT as PublicVideo[];

const seconds = (clock: string) => clock.split(':').reduce((sum, part) => sum * 60 + Number(part || 0), 0);

/** A Short says so in its title, or is a minute or less (YouTube's own rule up to 2024; the beta clip has no tag). */
const isShort = (v: PublicVideo) => /#shorts?\b/i.test(v.title) || (seconds(v.duration) > 0 && seconds(v.duration) <= 60);

function aboutOf(v: PublicVideo): ShownVideo['about'] {
  const head = v.title.split(':')[0].trim().toLowerCase();
  const tool = TOOLS.find(t => t.title.toLowerCase() === head || t.video?.id === v.id);
  if (tool) return { label: tool.title, path: toolPath(tool.slug), slug: tool.slug };
  if (/windows beta/i.test(v.title)) return { label: 'Windows beta', path: '/beta', slug: 'beta' };
  return null;
}

export function shownVideos(list: PublicVideo[]): ShownVideo[] {
  return [...list]
    .sort((a, b) => Date.parse(b.published) - Date.parse(a.published))
    .map(v => ({
      ...v,
      kind: isShort(v) ? 'short' : 'showcase',
      name: v.title.replace(/\s*#shorts?\b/gi, '').trim(),
      about: aboutOf(v),
    }));
}
