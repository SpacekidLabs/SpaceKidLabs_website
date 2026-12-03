/**
 * The morning pick (#45): each weekday a Claude scheduled task suggests 1–3 issues for today (`suggest_today` in
 * worker/mcp.ts, prompt in docs/MORNING_PICK.md). The suggestion waits on the Launchpad; nothing is set until it is
 * accepted there, with any issue swapped or taken out. Without an accepted pick, Today shows the automatic one
 * (worker/focus.ts todayPick).
 *
 * One row per day (the owner's local day) in D1 `today_picks`, kept 60 days so the next mornings can see which
 * projects had their turn.
 */
import { dbReady, ideasDb, type IdeasEnv } from './ideas';
import { FocusError } from './focus';
import { ownRepo, searchIssues, type Rest } from './issues';
import { getSetting } from './keys';
import { byNext, milestoneOverview } from './milestones';
import { notHidden } from './hidden';

type GraphQL = <T>(query: string, variables: object) => Promise<T>;

const DAY = 86_400_000;
const KEEP_DAYS = 60;
const MAX_PICKS = 3;
const MAX_WHY = 200;
const MAX_NOTE = 500;

export interface PickInput { repo: string; number: number; why: string }
/** pending: waiting on the Launchpad. accepted: `accepted` holds today's issues. dismissed: show the automatic pick. */
export type MorningState = 'pending' | 'accepted' | 'dismissed';

interface Row { day: string; created: number; picks: string; note: string; state: MorningState; accepted: string | null; decided: number | null }

async function db(env: IdeasEnv) {
  const d = ideasDb(env);
  await dbReady();
  return d;
}

export function cleanDay(v: unknown): string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) throw new FocusError(400, 'Day is YYYY-MM-DD');
  return v;
}

/** 1–3 different issues of the owner's repositories. */
function cleanPicks(v: unknown, owner: string): PickInput[] {
  if (!Array.isArray(v) || !v.length || v.length > MAX_PICKS) throw new FocusError(400, `Pick 1–${MAX_PICKS} issues`);
  const picks = v.map((p: Partial<PickInput>): PickInput => {
    const repo = ownRepo(p?.repo, owner).split('/')[1];
    const number = Number(p?.number);
    if (!Number.isInteger(number) || number < 1) throw new FocusError(400, 'Bad issue number');
    return { repo, number, why: String(p?.why ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_WHY) };
  });
  if (new Set(picks.map(p => `${p.repo}#${p.number}`)).size !== picks.length) throw new FocusError(400, 'The same issue is picked twice');
  return picks;
}

interface GhIssue {
  number: number; title: string; html_url: string; state: 'open' | 'closed'; updated_at: string; repository_url?: string;
  labels: Array<{ name: string } | string>; milestone: { number: number; title: string; due_on: string | null } | null; pull_request?: unknown;
}

const names = (i: GhIssue) => i.labels.map(l => (typeof l === 'string' ? l : l.name));
const shape = (i: GhIssue, repo: string) => ({
  repo, number: i.number, title: i.title, url: i.html_url, state: i.state,
  size: names(i).find(n => n.startsWith('size:'))?.slice(5) ?? null,
  priority: names(i).includes('now') ? 'now' : names(i).includes('later') ? 'later' : null,
  milestone: i.milestone?.title ?? null,
  waitedDays: Math.floor((Date.now() - Date.parse(i.updated_at)) / DAY),
});
export type PickIssue = ReturnType<typeof shape> & { why: string };

/** Each pick with its issue as it is now. One that can't be read (moved, deleted) is left out. */
async function withIssues(rest: Rest, owner: string, picks: PickInput[]): Promise<PickIssue[]> {
  const found = await Promise.all(picks.map(async p => {
    try {
      const i = await rest<GhIssue>('GET', `/repos/${owner}/${p.repo}/issues/${p.number}`);
      return { ...shape(i, p.repo), why: p.why };
    } catch {
      return null;
    }
  }));
  return found.filter((p): p is PickIssue => p !== null);
}

async function requireOpen(rest: Rest, owner: string, picks: PickInput[]) {
  for (const p of picks) {
    const ref = `${p.repo} #${p.number}`;
    let i: GhIssue;
    try { i = await rest<GhIssue>('GET', `/repos/${owner}/${p.repo}/issues/${p.number}`); }
    catch { throw new FocusError(404, `${ref} can't be read`); }
    if (i.pull_request) throw new FocusError(400, `${ref} is a pull request`);
    if (i.state !== 'open') throw new FocusError(400, `${ref} is closed`);
  }
}

const readRow = async (d: D1Database, day: string) =>
  (await d.prepare('SELECT * FROM today_picks WHERE day = ?').bind(day).first<Row>()) ?? null;

/** Saves a day's suggestion, replacing one that is still pending. A day that was decided on stays as it is. */
export async function suggestToday(env: IdeasEnv, rest: Rest, owner: string, input: { day: unknown; picks: unknown; note?: unknown }) {
  const day = cleanDay(input.day);
  const picks = cleanPicks(input.picks, owner);
  const note = String(input.note ?? '').trim().slice(0, MAX_NOTE);
  const d = await db(env);
  await requireOpen(rest, owner, picks);
  const now = Date.now();
  const r = await d.prepare(
    `INSERT INTO today_picks (day, created, picks, note, state) VALUES (?, ?, ?, ?, 'pending')
     ON CONFLICT (day) DO UPDATE SET created = excluded.created, picks = excluded.picks, note = excluded.note
     WHERE today_picks.state = 'pending'`,
  ).bind(day, now, JSON.stringify(picks), note).run();
  if (!r.meta.changes) {
    const row = await readRow(d, day);
    throw new FocusError(409, `The pick for ${day} is already ${row?.state ?? 'decided'}; nothing changed`);
  }
  await d.prepare('DELETE FROM today_picks WHERE created < ?').bind(now - KEEP_DAYS * DAY).run();
  return { day, state: 'pending' as const, picks };
}

/** The day's suggestion, or what was accepted of it. null: nothing suggested. */
export async function morning(env: IdeasEnv, rest: Rest, owner: string, dayInput: unknown) {
  const day = cleanDay(dayInput);
  const row = await readRow(await db(env), day);
  if (!row) return { day, state: null, note: '', picks: [] as PickIssue[] };
  const stored = JSON.parse(row.state === 'accepted' ? row.accepted ?? '[]' : row.picks) as PickInput[];
  return { day, state: row.state, note: row.note, picks: row.state === 'dismissed' ? [] : await withIssues(rest, owner, stored) };
}

/** Accept (with the final 1–3 issues) or dismiss. Accepting again replaces the issues, e.g. after "Not today" on one. */
export async function decideToday(env: IdeasEnv, rest: Rest, owner: string, input: { day?: unknown; accept?: unknown; picks?: unknown }) {
  const day = cleanDay(input.day);
  const d = await db(env);
  const row = await readRow(d, day);
  if (!row) throw new FocusError(404, 'Nothing was suggested for that day');
  if (input.accept === true) {
    const picks = cleanPicks(input.picks, owner);
    // Issues already accepted may be closed by now (done); only new ones must be open.
    const had = new Set(((row.state === 'accepted' && row.accepted ? JSON.parse(row.accepted) : []) as PickInput[]).map(p => `${p.repo}#${p.number}`));
    await requireOpen(rest, owner, picks.filter(p => !had.has(`${p.repo}#${p.number}`)));
    await d.prepare("UPDATE today_picks SET state = 'accepted', accepted = ?, decided = ? WHERE day = ?").bind(JSON.stringify(picks), Date.now(), day).run();
  } else {
    await d.prepare("UPDATE today_picks SET state = 'dismissed', accepted = NULL, decided = ? WHERE day = ?").bind(Date.now(), day).run();
  }
  return morning(env, rest, owner, day);
}

// Not today on the automatic pick, shared by /dev and the phone (worker/today.ts). Only the newest day is kept.

/** "repo#12" of the issues put off on that day. */
export async function todaySkips(env: IdeasEnv, dayInput: unknown): Promise<string[]> {
  const day = cleanDay(dayInput);
  const saved = JSON.parse((await getSetting(env, 'today_skips')) ?? 'null') as { day: string; refs: string[] } | null;
  return saved?.day === day ? saved.refs : [];
}

export async function skipToday(env: IdeasEnv, dayInput: unknown, ref: unknown) {
  const day = cleanDay(dayInput);
  if (typeof ref !== 'string' || !/^[A-Za-z0-9._-]{1,100}#[1-9]\d{0,9}$/.test(ref)) throw new FocusError(400, 'Bad issue');
  const refs = [...new Set([...(await todaySkips(env, day)), ref])].slice(-50);
  await (await db(env)).prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value')
    .bind('today_skips', JSON.stringify({ day, refs })).run();
  return { day, refs };
}

/** Every open issue, for swapping a suggestion and for choosing one. "later" ones last. */
export async function openIssues(rest: Rest, owner: string) {
  const { items: all, total } = await searchIssues<GhIssue>(rest, `user:${owner} is:issue is:open archived:false${notHidden(owner)}`, 'asc');
  const rank = (p: string | null) => (p === 'now' ? 0 : p === null ? 1 : 2);
  const issues = all.map(i => shape(i, i.repository_url?.split('/').pop() ?? '')).sort((a, b) => rank(a.priority) - rank(b.priority));
  return { total, issues };
}

/** What Claude weighs each morning: open issues, every project's next milestone, and the last two weeks of picks. */
export async function morningData(env: IdeasEnv, rest: Rest, graphql: GraphQL, owner: string, dayInput: unknown) {
  const day = cleanDay(dayInput);
  const d = await db(env);
  const [open, ms, rows] = await Promise.all([
    openIssues(rest, owner),
    milestoneOverview(graphql, owner),
    d.prepare('SELECT * FROM today_picks WHERE created > ? ORDER BY day DESC').bind(Date.now() - 14 * DAY).all<Row>(),
  ]);
  const next = Object.entries(ms.repos)
    .map(([repo, list]) => ({ repo, milestone: list[0] }))
    .sort((a, b) => byNext(a.milestone, b.milestone))
    .map(({ repo, milestone: m }) => ({ repo, title: m.title, due: m.due?.slice(0, 10) ?? null, open: m.open, closed: m.closed }));
  return {
    day,
    today: rows.results.find(r => r.day === day)?.state ?? null,
    nextMilestones: next,
    recent: rows.results.filter(r => r.day < day).map(r => ({
      day: r.day, state: r.state,
      issues: (JSON.parse((r.state === 'accepted' ? r.accepted : null) ?? r.picks) as PickInput[]).map(p => `${p.repo}#${p.number}`),
    })),
    openTotal: open.total,
    issues: open.issues.map(({ url: _url, state: _state, ...i }) => i),
  };
}
