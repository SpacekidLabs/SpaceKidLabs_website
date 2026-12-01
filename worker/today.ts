/**
 * Today on the phone: what the "SpacekidLabs Today" iOS Shortcut talks to, with its own key (worker/keys.ts).
 *   GET  /api/today                        { prompt, items }: the streak, and one line per open issue of today
 *   POST /api/today (form: item, action)   action "done" closes that issue as completed, "skip" is Not today. `item` is
 *                                          the line as it was shown ("repo #12 · Title"). Plain text answer.
 * Only issues in today's list can be changed. Both take X-Local-Time (the phone's ISO 8601 time with its offset), so
 * "today" and the streak follow the phone's midnight.
 *
 * The list is the one on the Launchpad: the accepted morning pick (worker/morning.ts), or the automatic one
 * (worker/focus.ts). Not today on the automatic pick is kept in D1 `settings` for the day, for the phone and /dev alike.
 */
import { cleanEnv, GitHub, type DevEnv } from './dev';
import { FocusError, todayPick } from './focus';
import { IdeaError } from './ideas';
import { IssueError, ownRepo, saveIssue, type Rest } from './issues';
import { checkKey } from './keys';
import { momentum, streakOf } from './momentum';
import { decideToday, morning, skipToday, todaySkips } from './morning';

const REF = /^([A-Za-z0-9._-]{1,100}) ?#([1-9]\d{0,9})\b/;

/** The phone's day, and a time zone for the streak: the network's if it agrees with the phone's clock, else the offset. */
function phoneTime(request: Request) {
  const network = (request.cf?.timezone as string | undefined) ?? 'UTC';
  const m = /^(\d{4}-\d{2}-\d{2})T[\d:.]+(Z|[+-]\d{2}:?\d{2})$/.exec(request.headers.get('X-Local-Time')?.trim() ?? '');
  const dayIn = (zone: string) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  if (!m) return { day: dayIn(network), zone: network };
  const offset = m[2] === 'Z' ? '+00:00' : m[2].replace(/^(...)(\d\d)$/, '$1:$2');
  const name = new Intl.DateTimeFormat('en-US', { timeZone: network, timeZoneName: 'longOffset' }).formatToParts(new Date())
    .find(p => p.type === 'timeZoneName')?.value.replace('GMT', '') || '+00:00';
  return { day: m[1], zone: name === offset ? network : offset };
}

interface Item { repo: string; number: number; title: string; why: string }
const refOf = (i: { repo: string; number: number }) => `${i.repo}#${i.number}`;

async function todayList(env: DevEnv, rest: Rest, owner: string, day: string) {
  const m = await morning(env, rest, owner, day);
  if (m.state === 'accepted' && m.picks.length) {
    return { accepted: m.picks, suggestion: false, items: m.picks.filter(p => p.state === 'open') as Item[] };
  }
  const { pick } = await todayPick(rest, owner, 3, await todaySkips(env, day));
  return { accepted: null, suggestion: m.state === 'pending', items: pick as Item[] };
}

const line = (i: Item) => `${i.repo} #${i.number} · ${i.title.replace(/\s+/g, ' ')}`;

async function show(env: DevEnv, gh: GitHub, rest: Rest, owner: string, site: string, time: { day: string; zone: string }) {
  const [list, m] = await Promise.all([
    todayList(env, rest, owner, time.day),
    momentum(env, (q, v) => gh.graphql(q, v), owner, site).catch(() => null),
  ]);
  const parts: string[] = [];
  // Without GitHub or the inbox the count would be wrong, so then there is none.
  if (m && !m.errors.some(e => /^(GitHub|Ideas):/.test(e))) {
    const s = streakOf(m.events, time.zone);
    parts.push(s.streak ? `${s.streak}-day streak${s.alive ? '' : ', not yet today'}` : 'No streak yet');
  }
  if (list.suggestion) parts.push("Claude's suggestion waits in /dev");
  if (!list.items.length) parts.push(list.accepted ? 'All done for today' : 'Nothing to do today');
  return { prompt: parts.join(' · ') || 'Today', items: list.items.length ? list.items.map(line) : ['OK'] };
}

async function act(env: DevEnv, rest: Rest, owner: string, day: string, item: string, action: string) {
  const m = REF.exec(item.trim());
  if (!m) throw new IssueError(400, 'No issue chosen.');
  if (action !== 'done' && action !== 'skip') throw new IssueError(400, 'Action is done or skip.');
  const ref = `${m[1]}#${m[2]}`;
  const list = await todayList(env, rest, owner, day);
  const found = list.items.find(i => refOf(i) === ref);
  if (!found) throw new IssueError(409, `${ref} is not in today's list any more. Run Today again.`);
  if (action === 'done') {
    await saveIssue(rest, ownRepo(found.repo, owner), { number: found.number, state: 'closed', reason: 'completed' });
    // GitHub's search can still list it for a moment.
    await skipToday(env, day, ref);
    return `Done: ${line(found)}`;
  }
  if (list.accepted) {
    const left = list.accepted.filter(p => refOf(p) !== ref).map(({ repo, number, why }) => ({ repo, number, why }));
    await decideToday(env, rest, owner, left.length ? { day, accept: true, picks: left } : { day, accept: false });
  }
  await skipToday(env, day, ref);
  return `Not today: ${line(found)}`;
}

const HEADERS = { 'Cache-Control': 'no-store' };

export async function handleToday(request: Request, rawEnv: DevEnv): Promise<Response> {
  const get = request.method === 'GET';
  // The Shortcut lists `items` under `prompt`, so an error is shown the same way.
  const fail = (status: number, text: string) => get
    ? Response.json({ prompt: text, items: ['OK'] }, { status, headers: HEADERS })
    : new Response(text, { status, headers: { ...HEADERS, 'Content-Type': 'text/plain; charset=utf-8' } });
  if (!get && request.method !== 'POST') return fail(405, 'Use GET or POST.');
  try {
    const env = cleanEnv(rawEnv);
    const key = await checkKey(env, 'today', request);
    if (key === 'off') return fail(401, 'Today on the phone is off. Make a key in /dev → Launchpad → Phone Today.');
    if (key === 'wrong') return fail(401, 'Wrong key. Make a new one in /dev → Launchpad → Phone Today.');
    if (!env.GITHUB_TOKEN || !env.GITHUB_REPO) return fail(503, 'GitHub is not set up.');
    const gh = new GitHub({ GITHUB_TOKEN: env.GITHUB_PROJECTS_TOKEN || env.GITHUB_TOKEN, GITHUB_REPO: env.GITHUB_REPO, GITHUB_API: env.GITHUB_API });
    const rest: Rest = (m, p, b) => gh.rest(m, p, b);
    const [owner, site] = env.GITHUB_REPO.split('/');
    const time = phoneTime(request);
    if (get) return Response.json(await show(env, gh, rest, owner, site, time), { headers: HEADERS });
    const form = await request.formData();
    const text = await act(env, rest, owner, time.day, String(form.get('item') ?? ''), String(form.get('action') ?? ''));
    return new Response(text, { headers: { ...HEADERS, 'Content-Type': 'text/plain; charset=utf-8' } });
  } catch (err) {
    if (err instanceof IssueError || err instanceof FocusError || err instanceof IdeaError || (err instanceof Error && 'status' in err)) {
      return fail(Number((err as { status?: number }).status) || 500, err.message);
    }
    console.error('Today:', err instanceof Error ? err.message : String(err));
    return fail(500, 'Today failed. See the Worker logs.');
  }
}
