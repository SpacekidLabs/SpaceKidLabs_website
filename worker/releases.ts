/**
 * GET /api/releases: the latest GitHub release of each downloadable tool (src/data/toolReleases.ts), for the /tools
 * pages to show a release published since the last build. Public, read-only, and cached for 5 minutes at each
 * Cloudflare location, so GitHub sees a handful of requests an hour however many people visit.
 *
 * Uses GITHUB_PROJECTS_TOKEN or GITHUB_TOKEN when set (the repositories are public, the token only lifts GitHub's
 * rate limit); neither ever appears in the answer.
 */
import { fetchLatestReleases } from '../src/data/toolReleases';

interface ReleasesEnv {
  GITHUB_TOKEN?: string;
  GITHUB_PROJECTS_TOKEN?: string;
}

const MAX_AGE = 300;

export async function handleReleases(request: Request, env: ReleasesEnv): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(JSON.stringify({ error: 'Use GET' }), { status: 405, headers: { 'Content-Type': 'application/json' } });
  }
  const cache = caches.default;
  const key = new Request(new URL('/api/releases', request.url).toString());
  const hit = await cache.match(key);
  if (hit) return hit;

  const releases = await fetchLatestReleases(env.GITHUB_PROJECTS_TOKEN ?? env.GITHUB_TOKEN);
  if (Object.keys(releases).length === 0) {
    // The page keeps what it was built with.
    return new Response(JSON.stringify({ error: 'GitHub could not be read' }), {
      status: 502,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }
  const response = new Response(JSON.stringify(releases), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${MAX_AGE}` },
  });
  await cache.put(key, response.clone());
  return response;
}
