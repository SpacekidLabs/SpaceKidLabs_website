/**
 * The latest GitHub release of each downloadable tool (not DATABEND, which has its own page and data).
 *
 * Read twice, the same way:
 * - at build time, scripts/fetch-tool-releases.ts writes tool-releases.json, which src/data/tools.ts applies to TOOLS;
 * - on the page, /api/releases (worker/releases.ts) answers with the same data fresh from GitHub, so a new release
 *   shows up within minutes, without a rebuild.
 * GitHub's "latest" release skips drafts and pre-releases (the Windows test builds are pre-releases).
 * Shared by the build script, the Worker and the site, so it imports nothing.
 */
import RELEASES_JSON from './tool-releases.json';

/** Tool slug → its repository under SpacekidLabs. */
export const TOOL_REPOS: Record<string, string> = {
  'granular-drums': 'granular-drums',
  squigs: 'squigs',
  bird: 'bird-synth',
  gendy: 'gendy',
};

export type ToolRelease = {
  version: string;
  /** YYYY-MM-DD */
  date: string;
  /** The GitHub release page. */
  pageUrl: string;
  /** Release notes, as written on GitHub (Markdown). */
  notes: string;
  /** The macOS installer (.pkg or .dmg), if the release has one. */
  installer: { name: string; url: string; size: number } | null;
};

export type ToolReleases = Record<string, ToolRelease>;

export const BUILD_RELEASES = RELEASES_JSON as ToolReleases;

type GitHubRelease = {
  tag_name: string;
  published_at: string | null;
  html_url: string;
  body: string | null;
  assets: Array<{ name: string; browser_download_url: string; size: number }>;
};

export function parseRelease(release: GitHubRelease): ToolRelease | null {
  if (!release.published_at) return null;
  const installer = release.assets.find(a => /\.(pkg|dmg)$/i.test(a.name) && !/win|linux/i.test(a.name));
  return {
    version: release.tag_name.replace(/^v/, ''),
    date: release.published_at.slice(0, 10),
    pageUrl: release.html_url,
    notes: (release.body ?? '').replace(/\r\n/g, '\n').trim(),
    installer: installer ? { name: installer.name, url: installer.browser_download_url, size: installer.size } : null,
  };
}

/**
 * Every tool's latest release. A tool whose repository can't be read (no release yet, GitHub down) is left out, so
 * callers keep what they had for it.
 */
export async function fetchLatestReleases(token?: string, api = 'https://api.github.com'): Promise<ToolReleases> {
  const headers: Record<string, string> = { Accept: 'application/vnd.github+json', 'User-Agent': 'spacekidlabs-site' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const found = await Promise.all(
    Object.entries(TOOL_REPOS).map(async ([slug, repo]) => {
      try {
        const res = await fetch(`${api}/repos/SpacekidLabs/${repo}/releases/latest`, { headers, signal: AbortSignal.timeout(10_000) });
        if (!res.ok) return null;
        const release = parseRelease((await res.json()) as GitHubRelease);
        return release ? ([slug, release] as const) : null;
      } catch {
        return null;
      }
    }),
  );
  return Object.fromEntries(found.filter(f => f !== null));
}

export function formatSize(bytes: number): string {
  return bytes >= 1e6 ? `${(bytes / 1e6).toFixed(0)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}
