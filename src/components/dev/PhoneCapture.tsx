import { useEffect, useState, type ReactNode } from 'react';
import { Check, Copy, Smartphone } from 'lucide-react';
import { cn } from '../../lib/utils';
import { api, postJson } from '../../lib/devApi';
import { errorText, ghostButton } from './ui';

/**
 * Launchpad → Phone capture: the key an iOS Shortcut uses to post into the idea inbox (worker/capture.ts), and
 * the Shortcut itself to download (public/shortcuts). The key is shown once, right after it's made.
 */

const ENDPOINT = 'https://spacekidlabs.com/api/capture';
/** Signed import file with no key inside (it asks for one). The only copy: edit it in Shortcuts, then re-export. */
const SHORTCUT = '/shortcuts/SpacekidLabs.shortcut';

interface KeyStatus { hasKey: boolean; created: number | null }

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" aria-label={label} title={label}
      onClick={() => navigator.clipboard.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); })}
      className="p-1 text-zinc-400 hover:text-white shrink-0">
      {done ? <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden /> : <Copy className="w-3.5 h-3.5" aria-hidden />}
    </button>
  );
}

const Code = ({ children }: { children: ReactNode }) => <code className="font-mono text-[12px] text-zinc-100 bg-black/40 border border-zinc-800 px-1">{children}</code>;

export function PhoneCapture() {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<KeyStatus | null>(null);
  const [key, setKey] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open && !status) api<KeyStatus>('capture-key').then(setStatus).catch(e => setError(errorText(e)));
  }, [open, status]);

  const make = () => {
    if (status?.hasKey && !confirm('Make a new key? The Shortcut stops working until you paste the new one into it.')) return;
    setBusy(true); setError('');
    postJson<{ key: string; created: number }>('capture-key', {})
      .then(r => { setKey(r.key); setStatus({ hasKey: true, created: r.created }); })
      .catch(e => setError(errorText(e)))
      .finally(() => setBusy(false));
  };
  const off = () => {
    if (!confirm('Turn phone capture off? The Shortcut stops working until you make a new key.')) return;
    setBusy(true); setError('');
    postJson<KeyStatus>('capture-key', { remove: true })
      .then(r => { setKey(''); setStatus(r); })
      .catch(e => setError(errorText(e)))
      .finally(() => setBusy(false));
  };

  return (
    <section className="border border-zinc-800 bg-zinc-900/40">
      <button type="button" onClick={() => setOpen(v => !v)} aria-expanded={open}
        className="w-full flex items-center gap-3 px-5 py-4 text-left hover:bg-zinc-900/70 transition-colors">
        <Smartphone className="w-4 h-4 text-brand-orange shrink-0" aria-hidden />
        <span className="font-display font-bold text-lg text-white tracking-wide">Phone capture</span>
        <span className="font-mono text-[11px] text-zinc-500">Share, dictate, record, or send a photo or file straight into the inbox</span>
        <span className="ml-auto font-mono text-[11px] uppercase tracking-widest text-zinc-500">{open ? 'Hide' : 'Set up'}</span>
      </button>

      {open && (
        <div className="px-5 pb-5 space-y-5 text-sm text-zinc-300 leading-relaxed">
          <div className="space-y-2">
            <h3 className="font-mono text-[11px] uppercase tracking-widest text-zinc-500">1 · Your key</h3>
            {!status ? <p className="text-zinc-500">{error || 'Loading…'}</p> : (
              <>
                <p className="text-zinc-400">
                  {status.hasKey
                    ? <>A key is set (made {status.created ? new Date(status.created).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'earlier'}). It can't be shown again: make a new one if you need it.</>
                    : 'Phone capture is off. Make a key to turn it on.'}
                </p>
                {key && (
                  <div className="border border-brand-orange/50 bg-brand-orange/5 p-3 space-y-1">
                    <p className="font-mono text-[11px] text-brand-orange">Copy it now; it won't be shown again. Anyone with it can add ideas to your inbox (nothing else).</p>
                    <div className="flex items-center gap-2">
                      <code className="font-mono text-xs text-white break-all">{key}</code>
                      <CopyButton text={key} label="Copy key" />
                    </div>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={make} disabled={busy} className={cn(ghostButton, 'py-1.5')}>{status.hasKey ? 'Make a new key' : 'Make a key'}</button>
                  {status.hasKey && <button type="button" onClick={off} disabled={busy} className={cn(ghostButton, 'py-1.5')}>Turn off</button>}
                </div>
              </>
            )}
            {error && status && <p className="font-mono text-xs text-red-400">{error}</p>}
          </div>

          <div className="space-y-2">
            <h3 className="font-mono text-[11px] uppercase tracking-widest text-zinc-500">2 · Add the Shortcut (on the iPhone, once)</h3>
            <a href={SHORTCUT} download="SpacekidLabs.shortcut" className={cn(ghostButton, 'py-1.5 inline-flex')}>Download the Shortcut</a>
            <ol className="list-decimal pl-5 space-y-2 marker:text-zinc-600">
              <li>Download it here on the iPhone and open it, or AirDrop it from the Mac. Tap <b>Add Shortcut</b>.</li>
              <li>Paste your key when it asks, without “Bearer”. If it doesn't ask, edit the shortcut and paste the key into the <b>Text</b> box at the top.</li>
              <li>Run it once and allow what it asks for. The notification says “Saved to the inbox” or what went wrong.</li>
            </ol>
            <p className="text-zinc-400">
              On another device, copy the key from that <b>Text</b> box: a new key stops the old one. The file has no key in it; your own copy does, so don't share that one.
              It posts to <Code>{ENDPOINT}</Code> with the header <Code>{'Authorization: Bearer <your key>'}</Code>.
            </p>
          </div>

          <div className="space-y-1 text-zinc-400">
            <h3 className="font-mono text-[11px] uppercase tracking-widest text-zinc-500">3 · Use it</h3>
            <p>
              From any app: <b>Share → SpacekidLabs</b>. Run it on its own (Home Screen, the Action button or Back Tap) for a menu: <b>Speak English</b> or{' '}
              <b>Speak Hebrew</b> (dictated, text only), <b>Record sound</b>, <b>Choose photo</b>, <b>Take photo</b>, <b>Choose file</b>. Up to 25 MB a file, one at a
              time. Each send becomes one idea in the inbox, marked <i>phone</i>.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
