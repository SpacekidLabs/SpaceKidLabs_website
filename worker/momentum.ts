/**
 * Momentum for the /dev Launchpad: everything you shipped in the last year, as dated events, plus what's going stale.
 *
 * What counts (decided with the owner): anything public (sketches, samples and archive posts added to the website,
 * releases in any repository, public YouTube videos), issues closed as done, ideas captured, and promo ticked off (worker/ship.ts).
 * GitHub parts come from one GraphQL query with the projects token; ideas from the D1 inbox (worker/ideas.ts).
 * The browser buckets events into days in its own time zone, so streaks follow your local midnight.
 */
import { getSetting, setSetting, type GoogleEnv } from './google';
import { dbReady, ideasDb } from './ideas';
import { promoEvents, promoQueue } from './ship';
import { messageCounts } from './messages';
import { listReleases } from './drive';
import { knownVideos, publicRefs } from './youtube';
import { knownPosts, postRefs as igRefs } from './instagram';
import { notHidden } from './hidden';

export type MomentumKind = 'idea' | 'sketch' | 'samples' | 'post' | 'release' | 'video' | 'issue' | 'promo';
export interface MomentumEvent { t: number; kind: MomentumKind; label: string; url?: string }
export interface StaleIssue { repo: string; number: number; title: string; url: string; updated: string }

type GraphQL = <T>(query: string, variables: object) => Promise<T>;

const YEAR = 371 * 86_400_000; // 53 weeks, what the heatmap shows
const STALE_DAYS = 21;

interface Commit { committedDate: string; messageHeadline: string; url: string }
interface Closed {
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
  nodes: Array<{ title?: string; number?: number; url?: string; closedAt?: string; repository?: { name: string } }>;
}
interface Data {
  site: { object: { sketches: { nodes: Commit[] }; samples: { nodes: Commit[] }; posts: { nodes: Commit[] } } | null } | null;
  owner: { repositories: { nodes: Array<{ name: string; releases: { nodes: Array<{ name: string | null; tagName: string; publishedAt: string | null; url: string; isDraft: boolean }> } }> } } | null;
  stale: { issueCount: number; nodes: Array<{ title?: string; number?: number; url?: string; updatedAt?: string; repository?: { name: string } }> };
}

const CLOSED_FIELDS = `pageInfo { hasNextPage endCursor }
    nodes { ... on Issue { title number url closedAt repository { name } } }`;
/** GitHub search gives 100 per page and 1000 in all. */
const CLOSED_QUERY = `query ($closedQ: String!, $after: String) { closed: search(query: $closedQ, type: ISSUE, first: 100, after: $after) { ${CLOSED_FIELDS} } }`;

type ClosedIssue = Closed['nodes'][number];
/** Closed issues kept in D1: the whole year is read again once a day, otherwise only what closed since the last look. */
const CLOSED_KEY = 'momentum_closed';
const FULL_EVERY = 86_400_000;
/** Overlap with the last look, so an issue closed while it was asking isn't missed. */
const OVERLAP = 10 * 60_000;

async function closedIssues(env: GoogleEnv, graphql: GraphQL, owner: string, since: number, now: number): Promise<ClosedIssue[]> {
  const d = ideasDb(env);
  await dbReady();
  let kept: { at: number; full: number; items: ClosedIssue[] } | null = null;
  try { kept = JSON.parse((await getSetting(d, CLOSED_KEY)) ?? 'null'); } catch { kept = null; }
  const full = !kept || now - kept.full > FULL_EVERY;
  // GitHub search takes a full time here, so the small read only gets the last few minutes' closes.
  const from = full ? new Date(since).toISOString().slice(0, 10) : new Date(kept!.at - OVERLAP).toISOString().replace(/\.\d+Z$/, 'Z');
  const closedQ = `user:${owner} is:issue archived:false${notHidden(owner)} is:closed reason:completed closed:>=${from} sort:updated-desc`;
  const found = new Map<string | undefined, ClosedIssue>(full ? [] : kept!.items.map(i => [i.url, i]));
  let after: string | null = null;
  for (let n = 1; n <= 10; n++) {
    const page: Closed = (await graphql<{ closed: Closed }>(CLOSED_QUERY, { closedQ, after })).closed;
    for (const i of page.nodes) found.set(i.url, i);
    if (!page.pageInfo.hasNextPage) break;
    after = page.pageInfo.endCursor;
  }
  const items = [...found.values()].filter(i => i.closedAt && Date.parse(i.closedAt) >= since);
  await setSetting(d, CLOSED_KEY, JSON.stringify({ at: now, full: full ? now : kept!.full, items }));
  return items;
}

type Repo = NonNullable<Data['owner']>['repositories']['nodes'][number];
/**
 * Releases of every repository took 2 seconds to ask for. A new release pushes a tag, so it's in one of the repositories
 * pushed last: those are asked for each time, the rest kept in D1 and read in full every few hours.
 */
const RELEASES_KEY = 'momentum_releases';
const RELEASES_FULL_EVERY = 6 * 3_600_000;
const RECENT_REPOS = 10;

async function releases(env: GoogleEnv, graphql: GraphQL, owner: string, now: number): Promise<Pick<Data, 'owner'>> {
  const d = ideasDb(env);
  await dbReady();
  let kept: { full: number; repos: Repo[] } | null = null;
  try { kept = JSON.parse((await getSetting(d, RELEASES_KEY)) ?? 'null'); } catch { kept = null; }
  const full = !kept || now - kept.full > RELEASES_FULL_EVERY;
  const r = await graphql<Pick<Data, 'owner'>>(RELEASES_QUERY, { owner, first: full ? 100 : RECENT_REPOS });
  const asked = r.owner?.repositories.nodes ?? [];
  const byName = new Map((full ? [] : kept!.repos).map(x => [x.name, x]));
  for (const x of asked) byName.set(x.name, x);
  const repos = [...byName.values()];
  await setSetting(d, RELEASES_KEY, JSON.stringify({ full: full ? now : kept!.full, repos }));
  return { owner: { repositories: { nodes: repos } } };
}

// Asked for at the same time rather than as one big query, which took 6 seconds.
const SITE_QUERY = `query ($owner: String!, $site: String!, $since: GitTimestamp!) {
  site: repository(owner: $owner, name: $site) {
    object(expression: "main") {
      ... on Commit {
        sketches: history(first: 100, since: $since, path: "src/data/sketches.json") { nodes { committedDate messageHeadline url } }
        samples: history(first: 100, since: $since, path: "src/data/samples.ts") { nodes { committedDate messageHeadline url } }
        posts: history(first: 100, since: $since, path: "src/posts") { nodes { committedDate messageHeadline url } }
      }
    }
  }
}`;
const RELEASES_QUERY = `query ($owner: String!, $first: Int!) {
  owner: repositoryOwner(login: $owner) {
    repositories(first: $first, orderBy: { field: PUSHED_AT, direction: DESC }) {
      nodes { name releases(first: 20, orderBy: { field: CREATED_AT, direction: DESC }) { nodes { name tagName publishedAt url isDraft } } }
    }
  }
}`;
const STALE_QUERY = `query ($staleQ: String!) {
  stale: search(query: $staleQ, type: ISSUE, first: 5) {
    issueCount
    nodes { ... on Issue { title number url updatedAt repository { name } } }
  }
}`;

/**
 * Only commits named "Sketches:", "Samples:" or "Archive:" followed by add or publish count, as /dev and the connector
 * name them; code changes touch the same files without shipping anything. Drafts and hidden things aren't public yet:
 * they count when they're published ("Sketches: publish …", "Archive: publish …").
 */
export const isAdd = (message: string) =>
  /^(sketches|samples|archive): (add|publish)\b/i.test(message) &&
  // Only the verb part: a title in quotes ("Hidden track", "Draft 2") says nothing about what the commit did.
  !/\b(remove|removed|delete|deleted|edit|edited|fix|fixes|rename|revert|draft|hidden|hide|unpublish)\b/i.test(message.replace(/".*"/, ''));

/** "Sketches: add "Foo"" → "Foo"; anything else stays as it is. */
const what = (message: string) => /"(.+)"/.exec(message)?.[1] ?? message.replace(/^[^:]{1,30}:\s*/, '');

export async function momentum(env: GoogleEnv, graphql: GraphQL | null, owner: string, site: string) {
  const now = Date.now();
  const since = now - YEAR;
  const events: MomentumEvent[] = [];
  let videoRefs = new Map<string, number>();
  let postRefs = new Map<string, number>();
  const errors: string[] = [];
  let stale: StaleIssue[] = [];
  let staleCount = 0;

  // The inbox, videos and promo (D1, YouTube, Instagram) and GitHub are asked at the same time.
  /** How long each part took, in ms: for finding what is slow (the Launchpad ignores it). */
  const ms: Record<string, number> = {};
  const timed = <T,>(name: string, p: Promise<T>) => { const t0 = Date.now(); return p.finally(() => { ms[name] = Date.now() - t0; }); };
  const local = async () => {
    try {
      const db = ideasDb(env);
      await dbReady();
      const rows = (await db.prepare('SELECT created, text FROM ideas WHERE created >= ? ORDER BY created').bind(since).all<{ created: number; text: string }>()).results;
      for (const r of rows) events.push({ t: r.created, kind: 'idea', label: r.text.split('\n')[0].slice(0, 80) || 'Idea with files' });
      const [videos, posts] = await Promise.all([knownVideos(env), knownPosts(env)]);
      videoRefs = await publicRefs(env, videos);
      for (const v of videos) {
        const t = Date.parse(v.published);
        if (v.privacy === 'public' && t >= since) events.push({ t, kind: 'video', label: v.title.slice(0, 80), url: v.url });
      }
      // A post linked to a ship counts once, as that ship's Instagram promo.
      postRefs = await igRefs(env, posts);
      for (const [, t] of postRefs) if (t >= since) events.push({ t, kind: 'promo', label: 'Instagram post' });
      events.push(...(await promoEvents(env, since, videoRefs, postRefs)));
    } catch (err) {
      errors.push(`Ideas: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const github = async () => {
    if (!graphql) {
      errors.push('GitHub: no token set, so only ideas count here (see docs/HOSTING.md).');
      return;
    }
    try {
      const day = (t: number) => new Date(t).toISOString().slice(0, 10);
      const [s, o, st, closed] = await Promise.all([
        timed('site', graphql<Pick<Data, 'site'>>(SITE_QUERY, { owner, site, since: new Date(since).toISOString() })),
        timed('releases', releases(env, graphql, owner, now)),
        timed('stale', graphql<Pick<Data, 'stale'>>(STALE_QUERY, { staleQ: `user:${owner} is:issue is:open archived:false${notHidden(owner)} updated:<${day(now - STALE_DAYS * 86_400_000)} sort:updated-asc` })),
        timed('closed', closedIssues(env, graphql, owner, since, now)),
      ]);
      const d = { ...s, ...o, ...st };
      const c = d.site?.object;
      const content: Array<[MomentumKind, Commit[] | undefined]> = [['sketch', c?.sketches.nodes], ['samples', c?.samples.nodes], ['post', c?.posts.nodes]];
      for (const [kind, commits] of content) {
        for (const x of commits ?? []) {
          if (isAdd(x.messageHeadline)) events.push({ t: Date.parse(x.committedDate), kind, label: what(x.messageHeadline).slice(0, 80), url: x.url });
        }
      }
      for (const repo of d.owner?.repositories.nodes ?? []) {
        for (const r of repo.releases.nodes) {
          if (r.isDraft || !r.publishedAt || Date.parse(r.publishedAt) < since) continue;
          events.push({ t: Date.parse(r.publishedAt), kind: 'release', label: `${repo.name} ${r.name || r.tagName}`.slice(0, 80), url: r.url });
        }
      }
      for (const i of closed) {
        if (!i.closedAt || !i.repository) continue;
        events.push({ t: Date.parse(i.closedAt), kind: 'issue', label: `${i.repository.name}#${i.number} ${i.title}`.slice(0, 80), url: i.url });
      }
      staleCount = d.stale.issueCount;
      stale = d.stale.nodes.filter(i => i.repository && i.url).map(i => ({
        repo: i.repository!.name, number: i.number!, title: i.title ?? '', url: i.url!, updated: i.updatedAt ?? '',
      }));
    } catch (err) {
      errors.push(`GitHub: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  await Promise.all([timed('local', local()), timed('github', github())]);
  const tail = Date.now();

  events.sort((a, b) => a.t - b.t);
  const [promo, messages, queuedSamples] = await Promise.all([
    promoQueue(env, events, videoRefs, postRefs).catch(err => { errors.push(`Promo: ${err instanceof Error ? err.message : String(err)}`); return null; }),
    messageCounts(env).catch(err => { errors.push(`Messages: ${err instanceof Error ? err.message : String(err)}`); return null; }),
    // The releases table appears with the Drive feature; nothing queued is the right answer before that.
    listReleases(env).then(r => r.reduce((n, x) => n + x.files.length, 0)).catch(() => 0),
  ]);
  ms.tail = Date.now() - tail;
  return { events, stale, staleCount, staleDays: STALE_DAYS, promo, messages, queuedSamples, errors, ms };
}

/** YYYY-MM-DD of a time in a time zone (an IANA name like "Europe/Paris"); UTC if the name is unknown. */
export function dayIn(timeZone: string) {
  let f: Intl.DateTimeFormat;
  try { f = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }); }
  catch { f = new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }); }
  return (t: number) => f.format(new Date(t));
}

/** The same streak rule as the Launchpad (src/components/dev/Momentum.tsx): alive until midnight. */
export function streakOf(events: MomentumEvent[], timeZone: string) {
  const day = dayIn(timeZone);
  const days = new Set(events.map(e => day(e.t)));
  const now = Date.now();
  const today = events.filter(e => day(e.t) === day(now)).length;
  let streak = 0;
  for (let t = today ? now : now - 86_400_000; days.has(day(t)); t -= 86_400_000) streak++;
  return { streak, today, alive: today > 0 };
}
