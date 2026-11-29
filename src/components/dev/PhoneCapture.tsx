import { useEffect, useState, type ReactNode } from 'react';
import { Check, Copy, Smartphone } from 'lucide-react';
import { cn } from '../../lib/utils';
import { api, postJson } from '../../lib/devApi';
import { errorText, ghostButton } from './ui';

/**
 * Launchpad → Phone capture: the key an iOS Shortcut uses to post into the idea inbox (worker/capture.ts), and
 * how to build that Shortcut. The key is shown once, right after it's made.
 */

const ENDPOINT = 'https://spacekidlabs.com/api/capture';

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

  const auth = `Bearer ${key || '<your key>'}`;

  return (
    <section className="border border-zinc-800 bg-zinc-900/40">
      <button type="button" onClick={() => setOpen(v => !v)} aria-expanded={open}
        className="w-full flex items-center gap-3 px-5 py-4 text-left hover:bg-zinc-900/70 transition-colors">
        <Smartphone className="w-4 h-4 text-brand-orange shrink-0" aria-hidden />
        <span className="font-display font-bold text-lg text-white tracking-wide">Phone capture</span>
        <span className="font-mono text-[11px] text-zinc-500">Share → SpacekidLabs, or a voice memo, straight into the inbox</span>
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
            <h3 className="font-mono text-[11px] uppercase tracking-widest text-zinc-500">2 · Build the Shortcut (on the iPhone, once)</h3>
            <ol className="list-decimal pl-5 space-y-2 marker:text-zinc-600">
              <li>Open <b>Shortcuts</b>, tap <b>+</b>, and name the shortcut <b>SpacekidLabs</b> (that's the name in the Share menu).</li>
              <li>Tap the <b>ⓘ</b> button and turn on <b>Show in Share Sheet</b>. At the top of the shortcut, set it to receive <b>Any</b> input, and <i>If there's no input</i> to <b>Continue</b>.</li>
              <li>Add <b>If</b>: <i>Shortcut Input</i> <b>has any value</b>.</li>
              <li>
                Inside <b>If</b>, add <b>Get Contents of URL</b>:
                <ul className="list-disc pl-5 mt-1 space-y-1 marker:text-zinc-600">
                  <li className="flex flex-wrap items-center gap-1">URL <Code>{ENDPOINT}</Code><CopyButton text={ENDPOINT} label="Copy URL" /></li>
                  <li>Method <b>POST</b></li>
                  <li className="flex flex-wrap items-center gap-1">Headers: <Code>Authorization</Code> = <Code>{auth}</Code>{key && <CopyButton text={auth} label="Copy header value" />}</li>
                  <li>Request Body <b>Form</b>, one field of type <b>File</b>: key <Code>file</Code>, value <i>Shortcut Input</i></li>
                </ul>
              </li>
              <li>Under <b>Otherwise</b>, add <b>Record Audio</b> (Start Recording: <i>Immediately</i>), then a second <b>Get Contents of URL</b> set up the same way but with the value <i>Recorded Audio</i>. Tip: long-press the first one → Duplicate, and drag the copy here.</li>
              <li>After <b>End If</b>, add <b>Show Notification</b> with <i>If Result</i>. It says “Saved to the inbox” or what went wrong.</li>
            </ol>
          </div>

          <div className="space-y-1 text-zinc-400">
            <h3 className="font-mono text-[11px] uppercase tracking-widest text-zinc-500">3 · Use it</h3>
            <p>
              From any app: <b>Share → SpacekidLabs</b> sends text, links, photos or files. Run it on its own (Home Screen, the Action button,
              Back Tap or “Hey Siri, SpacekidLabs”) to record a voice memo. Each send becomes one idea in the inbox below, marked <i>phone</i>.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
