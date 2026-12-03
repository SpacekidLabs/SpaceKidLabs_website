/**
 * Roadmaps from GitHub milestones: every active repository has one or more open milestones (a release such as
 * "0.7.0", or a general "next"), and its issues are assigned to them. Progress is closed / total issues.
 *
 * "Next" milestone of a repository: the open one with the earliest due date; without due dates, the oldest one
 * (lowest number). The Projects tab shows it on each card; the morning Today pick weighs it.
 */
import { allPages, type Rest } from './issues';
import { isHiddenRepo } from './hidden';


type GraphQL = <T>(query: string, variables: object) => Promise<T>;

export class MilestoneError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export interface Milestone {
  number: number; title: string; description: string; due: string | null; url: string;
  state: 'open' | 'closed'; open: number; closed: number;
}

/** Earliest due date first (none last), then oldest. */
export const byNext = (a: Milestone, b: Milestone) =>
  (a.due ? Date.parse(a.due) : Infinity) - (b.due ? Date.parse(b.due) : Infinity) || a.number - b.number;

interface GqlMilestone {
  number: number; title: string; description: string | null; dueOn: string | null; url: string;
  open: { totalCount: number }; closed: { totalCount: number };
}

/** Open milestones of every non-archived repository, in one GraphQL call. Keyed by short repo name, next first. */
export async function milestoneOverview(graphql: GraphQL, owner: string) {
  const r = await graphql<{ repositoryOwner: { repositories: { nodes: Array<{ name: string; milestones: { nodes: GqlMilestone[] } }> } } | null }>(
    `query($owner: String!) {
      repositoryOwner(login: $owner) {
        repositories(first: 100, isArchived: false, ownerAffiliations: OWNER, orderBy: { field: PUSHED_AT, direction: DESC }) {
          nodes { name milestones(first: 20, states: OPEN) { nodes {
            number title description dueOn url
            open: issues(states: OPEN) { totalCount }
            closed: issues(states: CLOSED) { totalCount }
          } } }
        }
      }
    }`,
    { owner },
  );
  const repos: Record<string, Milestone[]> = {};
  for (const repo of r.repositoryOwner?.repositories.nodes ?? []) {
    if (isHiddenRepo(repo.name)) continue;
    const list = repo.milestones.nodes.map((m): Milestone => ({
      number: m.number, title: m.title, description: m.description ?? '', due: m.dueOn, url: m.url,
      state: 'open', open: m.open.totalCount, closed: m.closed.totalCount,
    })).sort(byNext);
    if (list.length) repos[repo.name] = list;
  }
  return { repos };
}

interface GhMilestone {
  number: number; title: string; description: string | null; due_on: string | null; html_url: string;
  state: 'open' | 'closed'; open_issues: number; closed_issues: number;
}
interface GhIssue {
  number: number; title: string; state: 'open' | 'closed'; html_url: string; updated_at: string;
  labels: Array<{ name: string } | string>; milestone: { number: number } | null; pull_request?: unknown;
}

const milestone = (m: GhMilestone): Milestone => ({
  number: m.number, title: m.title, description: m.description ?? '', due: m.due_on, url: m.html_url,
  state: m.state, open: m.open_issues, closed: m.closed_issues,
});

/**
 * One repository's milestones (open ones next-first, then closed ones newest first), each with its issues, and the
 * open issues that have no milestone yet.
 */
export async function repoMilestones(rest: Rest, repo: string) {
  const [ms, issues] = await Promise.all([
    rest<GhMilestone[]>('GET', `/repos/${repo}/milestones?state=all&per_page=100`),
    allPages<GhIssue>(rest, `/repos/${repo}/issues?state=all&sort=updated&direction=desc`),
  ]);
  const list = issues.filter(i => !i.pull_request).map(i => ({
    number: i.number, title: i.title, state: i.state, url: i.html_url, updated: i.updated_at,
    labels: i.labels.map(l => (typeof l === 'string' ? l : l.name)), milestone: i.milestone?.number ?? null,
  }));
  const open = ms.filter(m => m.state === 'open').map(milestone).sort(byNext);
  const closed = ms.filter(m => m.state === 'closed').map(milestone).sort((a, b) => b.number - a.number);
  return {
    milestones: [...open, ...closed].map(m => ({
      ...m,
      // Open issues first, in the order they were opened; the closed ones show what's done.
      issues: list.filter(i => i.milestone === m.number).sort((a, b) => (a.state === b.state ? a.number - b.number : a.state === 'open' ? -1 : 1)),
    })),
    unassigned: list.filter(i => i.milestone === null && i.state === 'open'),
  };
}

function date(v: unknown): string | null {
  if (v === null || v === '') return null;
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) throw new MilestoneError(400, 'Due date is YYYY-MM-DD');
  // GitHub keeps the day of the timestamp it is given; noon UTC keeps it the same day everywhere.
  return `${v}T12:00:00Z`;
}

/** Creates a milestone (no number) or edits one: title, description, due date (YYYY-MM-DD or null), open/closed. */
export async function saveMilestone(rest: Rest, repo: string, input: Record<string, unknown>) {
  const body: Record<string, unknown> = {};
  if (input.title !== undefined) {
    const t = typeof input.title === 'string' ? input.title.trim() : '';
    if (!t || t.length > 100) throw new MilestoneError(400, 'Title is 1–100 characters');
    body.title = t;
  }
  if (input.description !== undefined) body.description = String(input.description ?? '').slice(0, 5000);
  if (input.due !== undefined) body.due_on = date(input.due);
  if (input.state === 'open' || input.state === 'closed') body.state = input.state;
  if (input.number === undefined || input.number === null) {
    if (!body.title) throw new MilestoneError(400, 'Title is 1–100 characters');
    return { repo: repo.split('/')[1], milestone: milestone(await rest<GhMilestone>('POST', `/repos/${repo}/milestones`, body)) };
  }
  const n = Number(input.number);
  if (!Number.isInteger(n) || n < 1) throw new MilestoneError(400, 'Bad milestone number');
  return { repo: repo.split('/')[1], milestone: milestone(await rest<GhMilestone>('PATCH', `/repos/${repo}/milestones/${n}`, body)) };
}

/**
 * Puts issues of one repository into a milestone, given by number or title (null takes them out). Each issue's
 * result is reported on its own so one failure doesn't stop the rest.
 */
export async function setIssueMilestone(rest: Rest, repo: string, issues: number[], target: number | string | null) {
  let number: number | null = null;
  if (typeof target === 'number') number = target;
  else if (typeof target === 'string') {
    const ms = await rest<GhMilestone[]>('GET', `/repos/${repo}/milestones?state=all&per_page=100`);
    const found = ms.find(m => m.title.toLowerCase() === target.trim().toLowerCase());
    if (!found) throw new MilestoneError(404, `No milestone "${target}" in ${repo.split('/')[1]}`);
    number = found.number;
  }
  const results = [];
  for (const n of issues) {
    try {
      if (!Number.isInteger(n) || n < 1) throw new MilestoneError(400, 'Bad issue number');
      await rest('PATCH', `/repos/${repo}/issues/${n}`, { milestone: number });
      results.push({ ok: true, number: n });
    } catch (err) {
      results.push({ ok: false, number: n, error: (err instanceof Error ? err.message : String(err)).slice(0, 200) });
    }
  }
  return { repo: repo.split('/')[1], milestone: number, results };
}
