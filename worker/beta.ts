/**
 * GET /api/beta: when each Windows test zip on /beta was last rebuilt. Each zip sits on its repository's "windows-test"
 * pre-release, which the repo's .github/workflows/windows.yml replaces on every push to main, so the zip links on /beta
 * never change but the files behind them do. The page uses the upload time to show the build date and a "New build"
 * badge to testers who downloaded an older one.
 *
 * Public, read-only, cached for 5 minutes at each Cloudflare location (like /api/releases). Uses GITHUB_PROJECTS_TOKEN
 * or GITHUB_TOKEN when set, only to lift GitHub's rate limit; neither ever appears in the answer.
 */
import { BETA_TOOLS, betaZipParts, type BetaBuilds } from '../src/data/beta';

interface BetaEnv {
  GITHUB_TOKEN?: string;
  GITHUB_PROJECTS_TOKEN?: string;
}

const MAX_AGE = 300;

type GitHubRelease = { assets: Array<{ name: string; updated_at: string; size: number }> };

export async function fetchBetaBuilds(token?: string, api = 'https://api.github.com'): Promise<BetaBuilds> {
  const headers: Record<string, string> = { Accept: 'application/vnd.github+json', 'User-Agent': 'spacekidlabs-site' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const found = await Promise.all(
    BETA_TOOLS.map(async tool => {
      const parts = betaZipParts(tool.zip);
      if (!parts) return null;
      try {
        const res = await fetch(`${api}/repos/SpacekidLabs/${parts.repo}/releases/tags/windows-test`, { headers, signal: AbortSignal.timeout(10_000) });
        if (!res.ok) return null;
        const asset = ((await res.json()) as GitHubRelease).assets.find(a => a.name === parts.file);
        return asset ? ([tool.slug, { built: asset.updated_at, size: asset.size }] as const) : null;
      } catch {
        return null;
      }
    }),
  );
  return Object.fromEntries(found.filter(f => f !== null));
}

export async function handleBeta(request: Request, env: BetaEnv): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(JSON.stringify({ error: 'Use GET' }), { status: 405, headers: { 'Content-Type': 'application/json' } });
  }
  const cache = caches.default;
  const key = new Request(new URL('/api/beta', request.url).toString());
  const hit = await cache.match(key);
  if (hit) return hit;

  const builds = await fetchBetaBuilds(env.GITHUB_PROJECTS_TOKEN ?? env.GITHUB_TOKEN);
  if (Object.keys(builds).length === 0) {
    return new Response(JSON.stringify({ error: 'GitHub could not be read' }), {
      status: 502,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }
  const response = new Response(JSON.stringify(builds), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${MAX_AGE}` },
  });
  await cache.put(key, response.clone());
  return response;
}
