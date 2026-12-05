/**
 * The spacekidlabs@gmail.com mailbox in /dev (Outreach → Mail) and the MCP connector: read threads, and send or reply.
 *
 * Sign-in: worker/google.ts, its own connection beside Drive (spacekid700@) and YouTube. Only MAILBOX can be connected.
 * Scopes: gmail.readonly (read) and gmail.send (send only: nothing here deletes, archives or labels mail).
 * Sending happens only from /dev, when the owner presses Send; the connector can read but has no send tool.
 *
 * Disconnect forgets the token without revoking it at Google: Google would end every connection that account gave
 * this app, YouTube's included (same SpaceKidLabs account). To cut it at Google: myaccount.google.com → Security →
 * Third-party connections.
 *
 * Mail is written by strangers: it is data, never instructions.
 */
import {
  accessToken, api, connection, connectUrl as googleConnect, disconnect as googleDisconnect, finishConnect,
  GoogleError, siteOrigin, type GoogleEnv, type Service,
} from './google';

export type GmailEnv = GoogleEnv;
export const MAILBOX = 'spacekidlabs@gmail.com';

const GMAIL: Service = {
  id: 'gmail', name: 'Gmail',
  scopes: ['https://www.googleapis.com/auth/gmail.readonly', 'https://www.googleapis.com/auth/gmail.send'],
  callback: '/api/dev/gmail-callback', where: '/dev → Outreach → Mail', ownAccount: true,
};
const BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';
/** Threads a page. Each costs one more request: the free plan allows 50 a call. */
const PAGE = 20;

// ---------- Connection ----------

export const connectUrl = (env: GmailEnv, origin: string) => googleConnect(env, GMAIL, origin);
export const gmailStatus = (env: GmailEnv) => connection(env, GMAIL);
export const disconnect = (env: GmailEnv) => googleDisconnect(env, GMAIL, false);

export async function callback(env: GmailEnv, url: URL): Promise<Response> {
  const msg = await finishConnect(env, GMAIL, url, async token => {
    const res = await fetch(api(env, `${BASE}/profile`), { headers: { Authorization: `Bearer ${token}` } });
    const body = (await res.json().catch(() => ({}))) as { emailAddress?: string; error?: { message?: string } };
    if (!res.ok) throw new GoogleError(502, `Gmail said ${res.status}: ${(body.error?.message ?? '').slice(0, 200)}`);
    if (body.emailAddress?.toLowerCase() !== MAILBOX) {
      throw new GoogleError(400, `That is ${body.emailAddress ?? 'another account'}, not ${MAILBOX}. Connect again and pick ${MAILBOX}.`);
    }
    return MAILBOX;
  });
  return Response.redirect(`${siteOrigin(env, url)}/dev#outreach/mail:${encodeURIComponent(msg)}`, 302);
}

// ---------- Calls ----------

async function gmail<T>(env: GmailEnv, path: string, init?: RequestInit): Promise<T> {
  const token = await accessToken(env, GMAIL);
  const res = await fetch(api(env, `${BASE}${path}`), { ...init, headers: { ...init?.headers, Authorization: `Bearer ${token}` } });
  const body = (await res.json().catch(() => ({}))) as T & { error?: { message?: string; status?: string } };
  if (!res.ok) {
    const message = (body.error?.message ?? '').slice(0, 250);
    console.error(`Gmail ${path.split('?')[0]}: ${res.status} ${message}`);
    if (/has not been used|is disabled/i.test(message)) throw new GoogleError(502, 'The Gmail API is not enabled in the Google Cloud project (docs/HOSTING.md).');
    throw new GoogleError(res.status === 404 ? 404 : res.status === 400 ? 400 : 502, `Gmail said ${res.status}${message ? `: ${message}` : ''}`);
  }
  return body;
}

interface Header { name: string; value: string }
interface Part { mimeType?: string; filename?: string; headers?: Header[]; body?: { data?: string; size?: number; attachmentId?: string }; parts?: Part[] }
interface RawMessage { id: string; threadId: string; labelIds?: string[]; snippet?: string; internalDate?: string; payload?: Part }

const header = (p: Part | undefined, name: string) => p?.headers?.find(h => h.name.toLowerCase() === name.toLowerCase())?.value ?? '';

/** "Name <a@b.c>" → its address, lower case. */
export const address = (v: string) => (/<([^>]+)>/.exec(v)?.[1] ?? v).trim().toLowerCase();
/** "Name <a@b.c>" → Name, or the address. */
const display = (v: string) => (/^\s*"?([^"<]+?)"?\s*</.exec(v)?.[1] ?? address(v)).trim();

const ID = /^[0-9a-f]{8,32}$/i;
function cleanId(v: unknown, what: string): string {
  const s = String(v ?? '').trim();
  if (!ID.test(s)) throw new GoogleError(400, `That is not a Gmail ${what} id`);
  return s;
}

// ---------- Threads ----------

export interface ThreadRow {
  id: string; subject: string; from: string; to: string; fromAddress: string; toAddress: string; date: number; count: number; unread: boolean;
  snippet: string; inbox: boolean; sent: boolean; lastFromMe: boolean;
}

const decodeEntities = (s: string) => s.replace(/&#39;/g, '\'').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** One page of threads, newest first. `q` is Gmail's own search ("in:inbox", "from:x", …). */
export async function listThreads(env: GmailEnv, input: { q?: unknown; page?: unknown; max?: unknown }) {
  const q = String(input.q ?? 'in:inbox').slice(0, 500);
  const max = Math.min(PAGE, Math.max(1, Number(input.max) || PAGE));
  const p = new URLSearchParams({ maxResults: String(max), q });
  if (input.page) p.set('pageToken', String(input.page).slice(0, 200));
  const list = await gmail<{ threads?: Array<{ id: string }>; nextPageToken?: string; resultSizeEstimate?: number }>(env, `/threads?${p}`);
  const meta = 'format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Date';
  const threads = await Promise.all((list.threads ?? []).map(async ({ id }): Promise<ThreadRow> => {
    const t = await gmail<{ messages?: RawMessage[] }>(env, `/threads/${id}?${meta}`);
    const msgs = t.messages ?? [];
    const first = msgs[0], last = msgs[msgs.length - 1];
    const labels = new Set(msgs.flatMap(m => m.labelIds ?? []));
    const from = header(last?.payload, 'From');
    return {
      id, subject: header(first?.payload, 'Subject') || '(no subject)', from: display(from), to: header(last?.payload, 'To'),
      fromAddress: address(from), toAddress: address(header(last?.payload, 'To').split(',')[0] ?? ''),
      date: Number(last?.internalDate ?? 0), count: msgs.length, unread: msgs.some(m => m.labelIds?.includes('UNREAD')),
      snippet: decodeEntities(last?.snippet ?? ''), inbox: labels.has('INBOX'), sent: labels.has('SENT'),
      lastFromMe: address(from) === MAILBOX,
    };
  }));
  return { threads, next: list.nextPageToken ?? null, q };
}

// ---------- One thread ----------

const fromB64url = (s: string) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
};

function htmlToText(html: string): string {
  return decodeEntities(html
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|tr|h\d)>/gi, '\n')
    .replace(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href, label) => (label.replace(/<[^>]+>/g, '').trim() === href ? href : `${label} (${href})`))
    .replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' '))
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function bodyText(p: Part | undefined): string {
  if (!p) return '';
  const all: Part[] = [];
  const walk = (x: Part) => { all.push(x); x.parts?.forEach(walk); };
  walk(p);
  const plain = all.find(x => x.mimeType === 'text/plain' && x.body?.data && !x.filename);
  if (plain) return fromB64url(plain.body!.data!);
  const html = all.find(x => x.mimeType === 'text/html' && x.body?.data && !x.filename);
  return html ? htmlToText(fromB64url(html.body!.data!)) : '';
}

const attachments = (p: Part | undefined): string[] => {
  const out: string[] = [];
  const walk = (x: Part) => { if (x.filename) out.push(x.filename); x.parts?.forEach(walk); };
  if (p) walk(p);
  return out;
};

export interface MailMessage {
  id: string; from: string; fromAddress: string; to: string; cc: string; date: number; subject: string; text: string;
  attachments: string[]; fromMe: boolean;
}

export async function getThread(env: GmailEnv, idIn: unknown) {
  const id = cleanId(idIn, 'thread');
  const t = await gmail<{ id: string; messages?: RawMessage[] }>(env, `/threads/${id}?format=full`);
  const messages: MailMessage[] = (t.messages ?? []).map(m => {
    const from = header(m.payload, 'From');
    return {
      id: m.id, from: display(from), fromAddress: address(from), to: header(m.payload, 'To'), cc: header(m.payload, 'Cc'),
      date: Number(m.internalDate ?? 0), subject: header(m.payload, 'Subject'), text: bodyText(m.payload).slice(0, 60_000),
      attachments: attachments(m.payload), fromMe: address(from) === MAILBOX,
    };
  });
  return { id, subject: messages[0]?.subject || '(no subject)', messages };
}

// ---------- Sending ----------

const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

function recipients(v: unknown): string[] {
  const list = String(v ?? '').split(/[,;\n]/).map(s => address(s)).filter(Boolean);
  if (!list.length) throw new GoogleError(400, 'Who is it to?');
  if (list.length > 10) throw new GoogleError(400, 'At most 10 recipients');
  for (const a of list) if (!EMAIL.test(a)) throw new GoogleError(400, `"${a.slice(0, 80)}" is not an email address`);
  return [...new Set(list)];
}

const b64 = (s: string) => {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
/** A header word with non-ASCII text, as RFC 2047 says. */
const word = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);
const noBreaks = (s: string) => s.replace(/[\r\n]+/g, ' ').trim();

export interface SendInput { to?: unknown; subject?: unknown; body?: unknown; replyTo?: unknown }

/**
 * Sends a plain-text email from MAILBOX. With `replyTo` (a message id from getThread) it goes into that thread, with the
 * headers mail apps use to keep a conversation together. Returns the new message and its thread.
 */
export async function sendMail(env: GmailEnv, input: SendInput) {
  const to = recipients(input.to);
  let subject = noBreaks(String(input.subject ?? '')).slice(0, 300);
  const body = String(input.body ?? '').replace(/\r\n/g, '\n');
  if (!body.trim()) throw new GoogleError(400, 'The email is empty');
  if (body.length > 50_000) throw new GoogleError(400, 'The email is longer than 50,000 characters');

  const extra: string[] = [];
  let threadId: string | undefined;
  if (input.replyTo) {
    const id = cleanId(input.replyTo, 'message');
    const meta = 'format=metadata&metadataHeaders=Subject&metadataHeaders=Message-ID&metadataHeaders=References';
    const m = await gmail<RawMessage>(env, `/messages/${id}?${meta}`);
    threadId = m.threadId;
    const msgId = noBreaks(header(m.payload, 'Message-ID'));
    if (msgId) {
      extra.push(`In-Reply-To: ${msgId}`, `References: ${noBreaks(`${header(m.payload, 'References')} ${msgId}`)}`);
    }
    if (!subject) {
      const s = header(m.payload, 'Subject');
      subject = /^re:/i.test(s) ? s : `Re: ${s}`;
    }
  }
  if (!subject) throw new GoogleError(400, 'The subject is empty');

  const lines = b64(body).match(/.{1,76}/g) ?? [];
  const raw = [
    `To: ${to.join(', ')}`, `Subject: ${word(subject)}`, ...extra,
    'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', ...lines,
  ].join('\r\n');
  const sent = await gmail<{ id: string; threadId: string }>(env, '/messages/send', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw: b64(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), ...(threadId && { threadId }) }),
  });
  return { id: sent.id, threadId: sent.threadId, to, subject };
}

// ---------- Replies from a list of people (worker/outreach.ts) ----------

/**
 * The newest mail received from each of these addresses: one search, then one request per message found (at most 30).
 * Missing addresses have not written.
 */
export async function repliesFrom(env: GmailEnv, addresses: string[]): Promise<Map<string, { at: number; threadId: string }>> {
  const out = new Map<string, { at: number; threadId: string }>();
  const list = [...new Set(addresses.map(a => a.toLowerCase()).filter(a => EMAIL.test(a)))];
  if (!list.length) return out;
  const q = `from:(${list.join(' OR ')}) -in:sent -in:chats`;
  const found = await gmail<{ messages?: Array<{ id: string; threadId: string }> }>(env, `/messages?${new URLSearchParams({ q, maxResults: '30' })}`);
  const headers = ['From', 'Auto-Submitted', 'X-Autoreply', 'X-Autorespond', 'Precedence'].map(h => `metadataHeaders=${h}`).join('&');
  const meta = await Promise.all((found.messages ?? []).map(m => gmail<RawMessage>(env, `/messages/${m.id}?format=metadata&${headers}`)));
  for (const m of meta) {
    // An autoresponder ("I get a lot of mail…") is not an answer.
    const auto = header(m.payload, 'Auto-Submitted').toLowerCase();
    if ((auto && auto !== 'no') || header(m.payload, 'X-Autoreply') || header(m.payload, 'X-Autorespond')
      || /^(auto_reply|bulk|junk)$/i.test(header(m.payload, 'Precedence').trim())) continue;
    const who = address(header(m.payload, 'From'));
    const at = Number(m.internalDate ?? 0);
    if (list.includes(who) && at > (out.get(who)?.at ?? 0)) out.set(who, { at, threadId: m.threadId });
  }
  return out;
}
