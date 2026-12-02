/**
 * The decisions log (website#101): rules the owner decided for a project, or for every project ("*"), kept in D1 so
 * every Claude session using the connector (claude.ai, the phone, Claude Code) and the /dev Projects tab see the same
 * ones. A decision is never edited: replacing one adds a new row and marks the old one superseded, so the history stays.
 * Retiring one marks it superseded by nothing.
 */
import { dbReady, ideasDb, type IdeasEnv } from './ideas';

export const EVERY = '*';

export interface Decision {
  id: string;
  /** Repository short name, or "*" for every project. */
  repo: string;
  text: string;
  why: string;
  created: number;
  source: string;
  /** The decision that replaced this one; "retired" when it was dropped with no replacement. */
  supersededBy: string | null;
  retired: number | null;
}

export class DecisionError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const MAX_TEXT = 2_000;

async function db(env: IdeasEnv) {
  const d = ideasDb(env);
  await dbReady();
  return d;
}

const newId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 12);

function cleanRepo(v: unknown): string {
  if (v === EVERY) return EVERY;
  if (typeof v !== 'string' || !/^[A-Za-z0-9._-]{1,100}$/.test(v)) throw new DecisionError(400, 'repo is a repository name, or "*" for every project');
  return v;
}

function cleanText(v: unknown, what: string, required: boolean): string {
  const s = typeof v === 'string' ? v.replace(/\r\n/g, '\n').trim() : '';
  if (required && !s) throw new DecisionError(400, `${what} is empty`);
  if (s.length > MAX_TEXT) throw new DecisionError(400, `${what} is longer than ${MAX_TEXT} characters`);
  return s;
}

const cleanSource = (v: unknown) => (v === 'dev' ? 'dev' : 'chat');

interface Row { id: string; repo: string; text: string; why: string; created: number; source: string; superseded_by: string | null; retired: number | null }
const toDecision = (r: Row): Decision => ({
  id: r.id, repo: r.repo, text: r.text, why: r.why, created: r.created, source: r.source, supersededBy: r.superseded_by, retired: r.retired,
});

/**
 * Current decisions. With a repo: that project's plus the ones for every project. Without: all of them.
 * `history` also returns replaced and retired ones (newest first).
 */
export async function listDecisions(env: IdeasEnv, repo?: unknown, history = false) {
  const d = await db(env);
  const where: string[] = [];
  const args: unknown[] = [];
  if (repo !== undefined && repo !== null && repo !== '') {
    const r = cleanRepo(repo);
    where.push(r === EVERY ? 'repo = ?' : '(repo = ? OR repo = ?)');
    args.push(...(r === EVERY ? [EVERY] : [r, EVERY]));
  }
  if (!history) where.push('superseded_by IS NULL AND retired IS NULL');
  const sql = `SELECT * FROM decisions ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY (repo = '*') DESC, repo, created ${history ? 'DESC' : 'ASC'} LIMIT 500`;
  return (await d.prepare(sql).bind(...args).all<Row>()).results.map(toDecision);
}

/** Current decisions grouped by project, for the Projects tab: { "*": [...], "bird-synth": [...] }. */
export async function decisionsByRepo(env: IdeasEnv) {
  const out: Record<string, Decision[]> = {};
  for (const x of await listDecisions(env)) (out[x.repo] ??= []).push(x);
  return out;
}

export async function saveDecision(env: IdeasEnv, input: Record<string, unknown>): Promise<Decision> {
  const d = await db(env);
  const x: Decision = {
    id: newId(), repo: cleanRepo(input.repo), text: cleanText(input.text, 'The decision', true), why: cleanText(input.why, 'Why', false),
    created: Date.now(), source: cleanSource(input.source), supersededBy: null, retired: null,
  };
  await d.prepare('INSERT INTO decisions (id, repo, text, why, created, source, superseded_by, retired) VALUES (?, ?, ?, ?, ?, ?, NULL, NULL)')
    .bind(x.id, x.repo, x.text, x.why, x.created, x.source).run();
  return x;
}

async function current(d: D1Database, id: unknown) {
  const row = await d.prepare('SELECT * FROM decisions WHERE id = ?').bind(String(id ?? '')).first<Row>();
  if (!row) throw new DecisionError(404, 'No such decision');
  if (row.superseded_by || row.retired) throw new DecisionError(409, 'That decision was already replaced or retired');
  return row;
}

/** Adds the new wording (same project unless `repo` is given) and marks the old one replaced by it. */
export async function replaceDecision(env: IdeasEnv, input: Record<string, unknown>): Promise<{ replaced: string; decision: Decision }> {
  const d = await db(env);
  const old = await current(d, input.id);
  const decision = await saveDecision(env, { ...input, repo: input.repo ?? old.repo, why: input.why ?? old.why });
  await d.prepare('UPDATE decisions SET superseded_by = ? WHERE id = ?').bind(decision.id, old.id).run();
  return { replaced: old.id, decision };
}

/** Drops a decision that no longer holds. It stays in the history. */
export async function retireDecision(env: IdeasEnv, id: unknown) {
  const d = await db(env);
  const old = await current(d, id);
  await d.prepare('UPDATE decisions SET retired = ? WHERE id = ?').bind(Date.now(), old.id).run();
  return { retired: old.id };
}
