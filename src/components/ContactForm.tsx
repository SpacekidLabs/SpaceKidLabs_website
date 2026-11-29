import { useId, useState, type FormEvent } from 'react';
import { CheckCircle2, Loader2, Send } from 'lucide-react';
import { CONTACT_FORM_ACTION, SERVICES, contactEmail, type Service } from '../data/contact';
import { fieldClass, labelClass } from './ui/Field';
import { Button, TextLink } from './ui/Button';

type Status = 'idle' | 'sending' | 'sent' | 'error';

interface Props {
  /** Pass both to control the service from outside (e.g. "Ask about mixing" links on the Services page). */
  service?: Service | '';
  onServiceChange?: (service: Service | '') => void;
}


/**
 * Contact form. Posts to /api/contact (worker/index.ts), which emails the message through Cloudflare Email
 * Routing. See docs/HOSTING.md.
 */
export function ContactForm({ service: controlledService, onServiceChange }: Props) {
  const id = useId();
  const [ownService, setOwnService] = useState<Service | ''>('');
  const service = controlledService ?? ownService;
  const setService = onServiceChange ?? setOwnService;
  const [status, setStatus] = useState<Status>('idle');

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    data.set('page', window.location.pathname);
    setStatus('sending');
    try {
      const res = await fetch(CONTACT_FORM_ACTION, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(data as unknown as Record<string, string>).toString(),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      form.reset();
      setService('');
      setStatus('sent');
    } catch {
      setStatus('error');
    }
  }

  if (status === 'sent') {
    return (
      <div role="status" className="border border-brand-orange/40 bg-brand-orange/5 p-8 text-center">
        <CheckCircle2 className="w-8 h-8 text-brand-orange mx-auto mb-4" aria-hidden />
        <p className="font-display font-bold text-white uppercase tracking-widest mb-2">Message sent</p>
        <p className="font-sans font-light text-zinc-400 mb-6">Thanks. I'll get back to you by email, usually within a few days.</p>
        <Button variant="secondary" onClick={() => setStatus('idle')}>
          Send another message
        </Button>
      </div>
    );
  }

  const sending = status === 'sending';

  return (
    <form
      method="POST"
      action={CONTACT_FORM_ACTION}
      onSubmit={handleSubmit}
      className="grid gap-5 text-left"
    >
      {/* Honeypot: hidden from people, filled in by bots; the Worker drops any submission that has it. */}
      <p className="hidden" aria-hidden>
        <label>
          Leave this empty: <input name="bot-field" tabIndex={-1} autoComplete="off" />
        </label>
      </p>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor={`${id}-name`} className={labelClass()}>Name</label>
          <input id={`${id}-name`} name="name" required autoComplete="name" className={fieldClass()} />
        </div>
        <div>
          <label htmlFor={`${id}-email`} className={labelClass()}>Email</label>
          <input id={`${id}-email`} name="email" type="email" required autoComplete="email" className={fieldClass()} />
        </div>
      </div>

      <div>
        <label htmlFor={`${id}-service`} className={labelClass()}>What it's about</label>
        <select
          id={`${id}-service`}
          name="service"
          required
          value={service}
          onChange={e => setService(e.target.value as Service | '')}
          className={fieldClass()}
        >
          <option value="" disabled>Choose one…</option>
          {SERVICES.map(s => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor={`${id}-message`} className={labelClass()}>Message</label>
        <textarea
          id={`${id}-message`}
          name="message"
          required
          rows={6}
          placeholder="What you're working on, what you need, and your deadline."
          className={fieldClass('md', 'resize-y')}
        />
      </div>

      <div>
        <label htmlFor={`${id}-links`} className={labelClass()}>
          Links <span className="normal-case tracking-normal text-zinc-600">(optional: demo, references, stems)</span>
        </label>
        <input id={`${id}-links`} name="links" placeholder="https://…" className={fieldClass()} />
      </div>

      {status === 'error' && (
        <p role="alert" className="font-sans text-sm text-red-400">
          The message didn't go through. Please try again, or email{' '}
          <TextLink href={`mailto:${contactEmail()}`}>{contactEmail()}</TextLink>.
        </p>
      )}

      <div>
        <Button type="submit" size="lg" disabled={sending} className="disabled:cursor-wait">
          {sending ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Send className="w-4 h-4" aria-hidden />}
          {sending ? 'Sending…' : 'Send message'}
        </Button>
      </div>
    </form>
  );
}
