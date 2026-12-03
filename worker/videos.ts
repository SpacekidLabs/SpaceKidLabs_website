/**
 * GET /api/videos: the channel's public videos, newest first, for the /videos page (website#109). Public and read-only:
 * private, unlisted, scheduled and still-processing videos never appear, and only what the page shows is sent (no
 * numbers, no descriptions). Cached for 5 minutes at each Cloudflare location; behind that, worker/youtube.ts keeps its
 * own copy, so YouTube is asked a few times an hour however many people visit.
 *
 * When YouTube can't be reached, answers 502 and the page keeps the list it was built with (src/data/videos.json).
 */
import { knownVideos, type YouTubeEnv } from './youtube';

/** The same shape as PublicVideo in src/data/videos.ts (not imported: that file pulls in the site's tools list). */
interface PublicVideo { id: string; title: string; published: string; duration: string }

const MAX_AGE = 300;

export async function handleVideos(request: Request, env: YouTubeEnv): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(JSON.stringify({ error: 'Use GET' }), { status: 405, headers: { 'Content-Type': 'application/json' } });
  }
  const cache = caches.default;
  const key = new Request(new URL('/api/videos', request.url).toString());
  const hit = await cache.match(key);
  if (hit) return hit;

  const videos: PublicVideo[] = (await knownVideos(env))
    .filter(v => v.privacy === 'public' && !v.processing && v.embeddable)
    .map(v => ({ id: v.id, title: v.title, published: v.published, duration: v.duration }));
  if (!videos.length) {
    return new Response(JSON.stringify({ error: 'YouTube could not be read' }), {
      status: 502,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }
  const response = new Response(JSON.stringify(videos), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${MAX_AGE}` },
  });
  await cache.put(key, response.clone());
  return response;
}
