/**
 * GET /api/update/<slug>?v=<installed version>: tells a plugin whether a newer version is out, and links to the
 * GitHub release page (notes + installer) and, for the plugins' Windows builds, to the Windows zip. The plugins ask
 * this at most once a day, off the audio thread, and show an "Update available" banner when `newer` is true
 * (website#110).
 *
 * Reads only that plugin's repository, and is cached for 5 minutes at each Cloudflare location (the cache key leaves
 * out ?v=, so every installed version shares one GitHub request).
 */
import { TOOL_REPOS, parseRelease } from '../src/data/toolReleases';

interface UpdateEnv {
  GITHUB_TOKEN?: string;
  GITHUB_PROJECTS_TOKEN?: string;
}

/**
 * Plugins that check for updates. The ones not in TOOL_REPOS keep their /tools page "In development"; until a plugin
 * has a GitHub release its lookup fails and the banner stays hidden.
 */
export const UPDATE_REPOS: Record<string, string> = {
  ...TOOL_REPOS,
  'pv-synth': 'PV_SYNTH',
  people: 'people',
  datamos: 'datamos',
  kelp: 'kelp',
  fakepiano: 'FakePiano',
  fakeguitar: 'FakeGuitar',
};

const MAX_AGE = 300;

const json = (status: number, body: unknown, cache = 'no-store') =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': cache, 'Access-Control-Allow-Origin': '*' },
  });

/** Numeric dotted-version compare ("0.10.0" > "0.9.0"); a leading "v" and anything after "-" or "+" are ignored. */
export function compareVersions(a: string, b: string): number {
  const parts = (v: string) => v.trim().replace(/^v/i, '').split(/[-+]/)[0].split('.').map(n => parseInt(n, 10) || 0);
  const pa = parts(a);
  const pb = parts(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

/** `windows` is the Windows zip on the repository's windows-test pre-release, if it has one. */
type Latest = { latest: string; url: string; date: string; windows: string | null };

async function latestRelease(slug: string, repo: string, request: Request, env: UpdateEnv): Promise<Latest | null> {
  const cache = caches.default;
  const key = new Request(new URL(`/api/update/${slug}`, request.url).toString());
  const hit = await cache.match(key);
  if (hit) return (await hit.json()) as Latest;

  const headers: Record<string, string> = { Accept: 'application/vnd.github+json', 'User-Agent': 'spacekidlabs-site' };
  const token = env.GITHUB_PROJECTS_TOKEN ?? env.GITHUB_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    const res = await fetch(`https://api.github.com/repos/SpacekidLabs/${repo}/releases/latest`, {
      headers,
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const release = parseRelease(await res.json());
    if (!release) return null;
    const latest: Latest = {
      latest: release.version,
      url: release.pageUrl,
      date: release.date,
      windows: await windowsZip(repo, headers),
    };
    await cache.put(key, json(200, latest, `public, max-age=${MAX_AGE}`));
    return latest;
  } catch {
    return null;
  }
}

/** The x64 zip on the windows-test pre-release (its name has no version, so the link stays the same). */
async function windowsZip(repo: string, headers: Record<string, string>): Promise<string | null> {
  try {
    const res = await fetch(`https://api.github.com/repos/SpacekidLabs/${repo}/releases/tags/windows-test`, {
      headers,
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const assets = ((await res.json()) as { assets?: Array<{ name: string; browser_download_url: string }> }).assets ?? [];
    return assets.find(a => /windows.*\.zip$/i.test(a.name))?.browser_download_url ?? null;
  } catch {
    return null;
  }
}

export async function handleUpdate(request: Request, env: UpdateEnv, slug: string): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return json(405, { error: 'Use GET' });
  const repo = UPDATE_REPOS[slug];
  if (!repo) return json(404, { error: 'Unknown plugin' });
  const latest = await latestRelease(slug, repo, request, env);
  if (!latest) return json(502, { error: 'GitHub could not be read' });
  const installed = new URL(request.url).searchParams.get('v');
  const newer = installed ? compareVersions(latest.latest, installed) > 0 : false;
  return json(200, { ...latest, newer }, `public, max-age=${MAX_AGE}`);
}
