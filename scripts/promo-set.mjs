#!/usr/bin/env node
/**
 * Promo set files (website#100), made on the Mac from a project's promo recipe. Never run in the Worker.
 *
 *   node scripts/promo-set.mjs cut <recipe.json> <out dir>
 *     recipe.json is the `recipe` from the connector's get_promo_recipe. Makes, with ffmpeg:
 *       story.mp4      the Story clip, 1080x1920 (the vertical crop scaled to 1080 wide, centred on black), 30 fps
 *       reel.mp4       the Reel clip, the same way
 *       frame-N.jpg    the carousel frames, cropped, scaled to `width` (default 1440)
 *     and prints manifest.json (name, type and size of each file): pass those to make_promo_set.
 *
 *   node scripts/promo-set.mjs upload <out dir> <links.json>
 *     links.json is make_promo_set's `uploads` list (secrets: keep the file in the scratchpad, delete it after).
 *     Sends each file to its link by name and reports only "sent" or the error, never the link.
 *
 * Only the owner's own footage goes in: the recipe points at a showcase video they filmed.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const [cmd, a, b] = process.argv.slice(2);

function die(msg) {
  console.error(msg);
  process.exit(1);
}

function ffmpeg(args) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: ['ignore', 'inherit', 'inherit'] });
  if (r.error) die(`ffmpeg is missing: ${r.error.message}`);
  if (r.status !== 0) die(`ffmpeg failed (${r.status})`);
}

const crop = c => (c ? `crop=${c},` : '');

function vertical(recipe, clip, out) {
  const vf = `${crop(recipe.verticalCrop || recipe.crop)}scale=1080:1920:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos,` +
    'pad=1080:1920:(ow-iw)/2:(oh-ih)/2:black,fps=30,format=yuv420p';
  ffmpeg([
    '-ss', String(clip.start), '-to', String(clip.end), '-i', recipe.video,
    '-vf', vf, '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-profile:v', 'high',
    '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-movflags', '+faststart', out,
  ]);
}

function cut(recipePath, outDir) {
  if (!recipePath || !outDir) die('Usage: promo-set.mjs cut <recipe.json> <out dir>');
  const raw = JSON.parse(readFileSync(recipePath, 'utf8'));
  const recipe = raw.recipe ?? raw;
  if (!recipe.video || !existsSync(recipe.video)) die(`The showcase video isn't there: ${recipe.video}`);
  mkdirSync(outDir, { recursive: true });

  vertical(recipe, recipe.story, join(outDir, 'story.mp4'));
  vertical(recipe, recipe.reel, join(outDir, 'reel.mp4'));
  const width = recipe.width || 1440;
  recipe.frames.forEach((t, i) => {
    ffmpeg(['-ss', String(t), '-i', recipe.video, '-frames:v', '1', '-vf', `${crop(recipe.crop)}scale=${width}:-2:flags=lanczos`, '-q:v', '2',
      join(outDir, `frame-${i + 1}.jpg`)]);
  });

  const file = (name, type) => ({ name, type, size: statSync(join(outDir, name)).size });
  const manifest = {
    story: file('story.mp4', 'video/mp4'),
    reel: file('reel.mp4', 'video/mp4'),
    carousel: recipe.frames.map((_, i) => file(`frame-${i + 1}.jpg`, 'image/jpeg')),
  };
  const big = [...manifest.carousel].filter(f => f.size > 8 * 1024 * 1024);
  if (big.length) die(`Over Instagram's 8 MB for JPEGs: ${big.map(f => f.name).join(', ')}. Lower the width.`);
  writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(JSON.stringify(manifest, null, 2));
}

async function upload(outDir, linksPath) {
  if (!outDir || !linksPath) die('Usage: promo-set.mjs upload <out dir> <links.json>');
  const raw = JSON.parse(readFileSync(linksPath, 'utf8'));
  const links = Array.isArray(raw) ? raw : raw.uploads;
  if (!Array.isArray(links)) die('links.json is make_promo_set\'s uploads list');
  let failed = 0;
  for (const u of links) {
    const path = join(outDir, u.name);
    if (!existsSync(path)) { console.log(`${u.part} ${u.name}: missing`); failed++; continue; }
    const body = readFileSync(path);
    if (body.length !== u.size) { console.log(`${u.part} ${u.name}: size changed since make_promo_set (${body.length} vs ${u.size})`); failed++; continue; }
    try {
      const res = await fetch(u.url, { method: 'PUT', headers: { 'Content-Type': u.type }, body });
      if (res.ok) console.log(`${u.part} ${u.name}: sent`);
      else { console.log(`${u.part} ${u.name}: refused (${res.status})`); failed++; }
    } catch (err) {
      console.log(`${u.part} ${u.name}: ${err instanceof Error ? err.message : String(err)}`);
      failed++;
    }
  }
  if (failed) process.exit(1);
}

if (cmd === 'cut') cut(a, b);
else if (cmd === 'upload') await upload(a, b);
else die('Usage: promo-set.mjs cut <recipe.json> <out dir> | upload <out dir> <links.json>');
