/**
 * Reads the latest GitHub release of each downloadable tool (src/data/toolReleases.ts TOOL_REPOS) and writes them to
 * src/data/tool-releases.json, which src/data/tools.ts applies to the /tools pages at build time.
 *
 *   npx tsx scripts/fetch-tool-releases.ts
 *
 * Runs at the start of every site build. A tool whose release can't be read keeps its entry from the last build (or
 * the version typed in tools.ts), so the build never fails because of this step.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fetchLatestReleases, TOOL_REPOS, type ToolReleases } from '../src/data/toolReleases';

const OUT = 'src/data/tool-releases.json';

async function main() {
  const before = JSON.parse(readFileSync(OUT, 'utf8')) as ToolReleases;
  const fresh = await fetchLatestReleases(process.env.GITHUB_TOKEN);
  const merged: ToolReleases = {};
  for (const slug of Object.keys(TOOL_REPOS)) {
    const release = fresh[slug] ?? before[slug];
    if (release) merged[slug] = release;
    if (!fresh[slug]) console.warn(`Tool releases: couldn't read ${TOOL_REPOS[slug]}'s latest release; keeping ${release ? `v${release.version}` : 'the version in tools.ts'}`);
  }
  const json = JSON.stringify(merged, null, 2) + '\n';
  if (JSON.stringify(before, null, 2) + '\n' !== json) writeFileSync(OUT, json);
  console.log(`Tool releases: ${Object.entries(merged).map(([slug, r]) => `${slug} v${r.version}`).join(', ')}`);
}

main();
