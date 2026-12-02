/**
 * The SpaceKidLabs Instagram account (@spacekidlabs) in /dev (Instagram tab). Part 1 (#93): the connection only.
 *
 * Sign-in: none here. The token was made once on the Meta app's dashboard ("SpaceKidLabs Dev", Instagram API with
 * Unified login, configuration "Instagram API (Unified Login)") and is the INSTAGRAM_TOKEN secret. Meta lists that
 * configuration's tokens as never expiring; status() reports what the token really is (which API host takes it, its
 * expiry, its permissions, and whether it reads insights), so the rest can be built on facts.
 *
 * Only IG_USER_ID can be used. The token goes in the Authorization header, never in a URL we build, and never in a log
 * line or a response.
 */

export interface InstagramEnv {
  INSTAGRAM_TOKEN?: string;
}

export class InstagramError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** instagram.com/spacekidlabs */
export const IG_USER_ID = '17841454694991187';
const USERNAME = 'spacekidlabs';
const VERSION = 'v24.0';
const HOSTS = { facebook: `https://graph.facebook.com/${VERSION}`, instagram: `https://graph.instagram.com/${VERSION}` } as const;
type Host = keyof typeof HOSTS;

interface GraphError { error?: { message?: string; code?: number; error_subcode?: number; type?: string } }
type Result<T> = { ok: true; data: T } | { ok: false; status: number; code?: number; message: string };

const clean = (s: string) => s.replace(/<[^>]*>/g, '').slice(0, 250);

async function call<T>(token: string, host: Host, path: string): Promise<Result<T>> {
  let res: Response;
  try {
    res = await fetch(`${HOSTS[host]}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  } catch (err) {
    return { ok: false, status: 0, message: `Could not reach Meta: ${err instanceof Error ? err.message : String(err)}` };
  }
  const body = (await res.json().catch(() => ({}))) as T & GraphError;
  if (res.ok && !body.error) return { ok: true, data: body };
  return { ok: false, status: res.status, code: body.error?.code, message: clean(body.error?.message ?? `HTTP ${res.status}`) };
}

interface Account { id?: string; user_id?: string; username?: string; name?: string; followers_count?: number; media_count?: number; profile_picture_url?: string }

export interface InstagramStatus {
  configured: boolean;
  connected: boolean;
  /** Plain words for /dev when not connected. */
  problem?: string;
  account?: { id: string; username: string; name: string | null; followers: number | null; posts: number | null; picture: string | null };
  /** What the token turned out to be. */
  token?: {
    host: Host;
    /** null when Meta wouldn't say. 0 means it never expires. */
    expiresAt: number | null;
    scopes: string[] | null;
    insights: { ok: boolean; message?: string };
  };
}

const ACCOUNT_FIELDS = 'id,username,name,followers_count,media_count,profile_picture_url';

/** Finds the API host that takes the token, and the account it reaches. */
async function account(token: string): Promise<{ host: Host; data: Account } | { error: string; invalid: boolean }> {
  const fb = await call<Account>(token, 'facebook', `/${IG_USER_ID}?fields=${ACCOUNT_FIELDS}`);
  if (fb.ok) return { host: 'facebook', data: fb.data };
  const ig = await call<Account>(token, 'instagram', `/me?fields=user_id,username,name,followers_count,media_count,profile_picture_url`);
  if (ig.ok) return { host: 'instagram', data: { ...ig.data, id: ig.data.user_id ?? ig.data.id } };
  console.error(`Instagram account: facebook ${fb.status} ${fb.code ?? ''} ${fb.message} | instagram ${ig.status} ${ig.code ?? ''} ${ig.message}`);
  const invalid = fb.code === 190 || ig.code === 190;
  return { error: invalid ? 'Meta says the token is not valid any more.' : `Meta refused the token: ${fb.message}`, invalid };
}

/** Expiry and permissions, when Meta lets the token describe itself. */
async function describe(token: string): Promise<{ expiresAt: number | null; scopes: string[] | null }> {
  const r = await call<{ data?: { expires_at?: number; data_access_expires_at?: number; scopes?: string[] } }>(
    token, 'facebook', `/debug_token?input_token=${encodeURIComponent(token)}`,
  );
  if (!r.ok) {
    console.error(`Instagram debug_token: ${r.status} ${r.code ?? ''} ${r.message}`);
    return { expiresAt: null, scopes: null };
  }
  return { expiresAt: r.data.data?.expires_at ?? null, scopes: r.data.data?.scopes ?? null };
}

async function insightsCheck(token: string, host: Host): Promise<{ ok: boolean; message?: string }> {
  const r = await call<unknown>(token, host, `/${IG_USER_ID}/insights?metric=reach&period=day`);
  return r.ok ? { ok: true } : { ok: false, message: r.message };
}

export async function status(env: InstagramEnv): Promise<InstagramStatus> {
  const token = env.INSTAGRAM_TOKEN?.trim();
  if (!token) return { configured: false, connected: false, problem: 'INSTAGRAM_TOKEN is not set (docs/HOSTING.md).' };
  const found = await account(token);
  if ('error' in found) {
    return {
      configured: true, connected: false,
      problem: `${found.error} Generate a new one on the Meta app's dashboard and run \`npx wrangler secret put INSTAGRAM_TOKEN\` (docs/HOSTING.md).`,
    };
  }
  const { host, data } = found;
  if (data.id !== IG_USER_ID) {
    return { configured: true, connected: false, problem: `That token is for @${data.username ?? data.id}, not @${USERNAME}. Generate one for @${USERNAME}.` };
  }
  const [about, insights] = await Promise.all([describe(token), insightsCheck(token, host)]);
  return {
    configured: true,
    connected: true,
    account: {
      id: IG_USER_ID, username: data.username ?? USERNAME, name: data.name ?? null,
      followers: data.followers_count ?? null, posts: data.media_count ?? null, picture: data.profile_picture_url ?? null,
    },
    token: { host, ...about, insights },
  };
}
