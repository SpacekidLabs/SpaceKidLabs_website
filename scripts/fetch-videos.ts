/**
 * Reads the channel's public videos from the live site (GET /api/videos, worker/videos.ts) and writes them to
 * src/data/videos.json, which the /videos page is built with.
 *
 *   npx tsx scripts/fetch-videos.ts
 *
 * Runs at the start of every site build. When the list can't be read, the file from the last build stays, so the build
 * never fails because of this step.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import type { PublicVideo } from '../src/data/videos';
import { SITE_URL } from './site';

const OUT = 'src/data/videos.json';

async function main() {
  const before = readFileSync(OUT, 'utf8');
  let videos: PublicVideo[];
  try {
    const res = await fetch(`${SITE_URL}/api/videos`, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    videos = (await res.json()) as PublicVideo[];
    if (!Array.isArray(videos) || !videos.length || videos.some(v => typeof v?.id !== 'string' || typeof v?.title !== 'string')) {
      throw new Error('unexpected answer');
    }
  } catch (err) {
    console.warn(`Videos: couldn't read ${SITE_URL}/api/videos (${err instanceof Error ? err.message : String(err)}); keeping the list from the last build`);
    return;
  }
  const json = '[\n' + videos.map(v => '  ' + JSON.stringify({ id: v.id, title: v.title, published: v.published, duration: v.duration })).join(',\n') + '\n]\n';
  if (json !== before) writeFileSync(OUT, json);
  console.log(`Videos: ${videos.length} public`);
}

main();
