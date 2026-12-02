import { useEffect, useState } from 'react';
import { ArrowUpRight, Instagram, RefreshCw } from 'lucide-react';
import { cn } from '../../lib/utils';
import { api } from '../../lib/devApi';
import { errorText, ghostButton } from './ui';

/**
 * Instagram: the @spacekidlabs connection (worker/instagram.ts). The token is the INSTAGRAM_TOKEN secret, made on the
 * Meta app's dashboard, so there is no Connect button here. Posts and numbers come in #94.
 */

interface Status {
  configured: boolean;
  connected: boolean;
  problem?: string;
  account?: { id: string; username: string; name: string | null; followers: number | null; posts: number | null; picture: string | null };
  token?: { host: 'facebook' | 'instagram'; expiresAt: number | null; scopes: string[] | null; insights: { ok: boolean; message?: string } };
}

const nf = new Intl.NumberFormat();

function expiry(at: number | null | undefined): string {
  if (at === null || at === undefined) return 'Meta didn\'t say when the token expires.';
  if (at === 0) return 'The token never expires.';
  const days = Math.floor((at * 1000 - Date.now()) / 86_400_000);
  const date = new Date(at * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  return days < 0 ? `The token expired on ${date}.` : `The token expires on ${date}, in ${days} day${days === 1 ? '' : 's'}.`;
}

export function InstagramTab() {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    setBusy(true);
    setError('');
    try { setStatus(await api<Status>('instagram-status')); } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  }
  useEffect(() => { void load(); }, []);

  const a = status?.account;
  const t = status?.token;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3 border border-zinc-800 bg-zinc-950/40 px-4 py-3">
        <Instagram className={cn('w-4 h-4', status?.connected ? 'text-emerald-400' : 'text-zinc-500')} aria-hidden />
        {!status ? (
          <span className="text-sm text-zinc-500">{busy ? 'Asking Meta…' : ''}</span>
        ) : status.connected && a ? (
          <span className="text-sm text-zinc-300">
            Connected to{' '}
            <a href={`https://www.instagram.com/${a.username}/`} target="_blank" rel="noreferrer" className="font-mono text-zinc-100 hover:text-brand-orange inline-flex items-center gap-1">
              @{a.username}<ArrowUpRight className="w-3 h-3" aria-hidden />
            </a>
          </span>
        ) : (
          <span className="text-sm text-red-400">{status.problem}</span>
        )}
        <span className="flex-grow" />
        <button type="button" onClick={load} disabled={busy} className={cn(ghostButton, 'py-1.5 px-3 text-[11px] inline-flex items-center gap-1.5')}>
          <RefreshCw className={cn('w-3 h-3', busy && 'animate-spin')} aria-hidden /> Check again
        </button>
        {error && <p role="status" className="w-full font-mono text-xs text-red-400">{error}</p>}
      </div>

      {status?.connected && a && t && (
        <>
          <dl className="grid grid-cols-2 md:grid-cols-3 gap-3">
            <div className="border border-zinc-900 px-4 py-3">
              <dt className="font-mono text-[10px] uppercase tracking-widest text-zinc-500">Followers</dt>
              <dd className="mt-1 text-2xl text-white tabular-nums">{a.followers === null ? '–' : nf.format(a.followers)}</dd>
            </div>
            <div className="border border-zinc-900 px-4 py-3">
              <dt className="font-mono text-[10px] uppercase tracking-widest text-zinc-500">Posts</dt>
              <dd className="mt-1 text-2xl text-white tabular-nums">{a.posts === null ? '–' : nf.format(a.posts)}</dd>
            </div>
          </dl>
          <section className="space-y-1 font-mono text-[11px] text-zinc-500">
            <p className={t.expiresAt !== 0 && t.expiresAt !== null ? 'text-amber-400' : ''}>{expiry(t.expiresAt)}</p>
            <p className={t.insights.ok ? '' : 'text-amber-400'}>
              {t.insights.ok ? 'Numbers (insights) can be read.' : `Numbers (insights) can't be read yet: ${t.insights.message ?? 'no reason given'}`}
            </p>
            <p>API host: graph.{t.host}.com{t.scopes ? ` · permissions: ${t.scopes.join(', ')}` : ''}</p>
          </section>
        </>
      )}
    </div>
  );
}
