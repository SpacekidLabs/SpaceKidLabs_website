/**
 * Phone capture: POST /api/capture puts whatever an iOS Shortcut sends (text, a link, photos, a voice memo, any
 * file) into the private idea inbox. It can't use the /dev login cookie, so it takes a personal key instead:
 *   Authorization: Bearer <key>
 * The key is made in /dev (Launchpad → Phone capture); see worker/keys.ts.
 *
 * Body, any of:
 *   - multipart/form-data: text fields become the idea's text, file fields its files (a small text/plain file, which
 *     is how Shortcuts sends shared text and links, becomes text too);
 *   - application/x-www-form-urlencoded or JSON with a `text` field;
 *   - text/*: the text itself;
 *   - anything else: one file (name from an X-Filename header, else made from the type).
 * The answer is plain text ("Saved to the inbox."), so the Shortcut can show it as a notification.
 */
import { addIdea, IdeaError, MAX_FILE_BYTES, type IdeasEnv } from './ideas';
import { checkKey } from './keys';

/** A shared text or link arrives as a small text file; anything bigger stays a file. */
const TEXT_FILE_MAX = 20_000;

const plain = (status: number, text: string) =>
  new Response(text, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/heic': 'heic', 'image/gif': 'gif', 'image/webp': 'webp',
  'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/aac': 'aac',
  'video/quicktime': 'mov', 'video/mp4': 'mp4', 'application/pdf': 'pdf',
};
const fileName = (type: string) => {
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ').replace(':', '.');
  const kind = type.startsWith('audio/') ? 'Voice memo' : type.startsWith('image/') ? 'Photo' : type.startsWith('video/') ? 'Video' : 'File';
  return `${kind} ${stamp}.${EXT[type] ?? 'bin'}`;
};

const isTextFile = (f: File) =>
  f.size <= TEXT_FILE_MAX && (/^text\/(plain|uri-list|x-url)/.test(f.type) || /\.(txt|url)$/i.test(f.name));

export async function handleCapture(request: Request, env: IdeasEnv): Promise<Response> {
  if (request.method !== 'POST') return plain(405, 'Send a POST.');
  try {
    const key = await checkKey(env, 'capture', request);
    if (key === 'off') return plain(401, 'Phone capture is off. Make a key in /dev → Launchpad → Phone capture.');
    if (key === 'wrong') return plain(401, 'Wrong key. Make a new one in /dev → Launchpad → Phone capture.');

    const type = (request.headers.get('Content-Type') ?? '').toLowerCase();
    const texts: string[] = [];
    const files: File[] = [];
    if (type.startsWith('multipart/form-data') || type.startsWith('application/x-www-form-urlencoded')) {
      const form = await request.formData();
      for (const [, v] of form.entries()) {
        if (typeof v === 'string') texts.push(v);
        else if (isTextFile(v)) texts.push(await v.text());
        else if (v.size) files.push(v.name && v.name !== 'blob' ? v : new File([v], fileName(v.type), { type: v.type }));
      }
    } else if (type.startsWith('application/json')) {
      const body = (await request.json().catch(() => ({}))) as { text?: unknown };
      if (typeof body.text === 'string') texts.push(body.text);
    } else if (type.startsWith('text/')) {
      texts.push(await request.text());
    } else {
      const blob = await request.blob();
      if (blob.size > MAX_FILE_BYTES) return plain(413, `That file is over ${MAX_FILE_BYTES / 1e6} MB.`);
      const mime = type.split(';')[0].trim() || 'application/octet-stream';
      const name = request.headers.get('X-Filename')?.trim() || fileName(mime);
      if (blob.size) files.push(new File([blob], name, { type: mime }));
    }

    const text = texts.map(t => t.trim()).filter(Boolean).join('\n\n');
    await addIdea(env, { text, source: 'phone' }, files);
    const what = [text && 'text', files.length && `${files.length} file${files.length > 1 ? 's' : ''}`].filter(Boolean).join(' + ');
    return plain(200, `Saved to the inbox (${what}).`);
  } catch (err) {
    if (err instanceof IdeaError) return plain(err.status, err.message);
    console.error('Capture:', err instanceof Error ? err.message : String(err));
    return plain(500, 'Saving failed. See the Worker logs.');
  }
}
