import { ListChecks } from 'lucide-react';
import { AddShortcut, PhoneSection } from './PhoneKey';

/** Launchpad → Phone Today: the key and the Shortcut that shows today's issues and marks them (worker/today.ts). */
export function PhoneToday() {
  return (
    <PhoneSection icon={ListChecks} title="Phone Today" hint="Your streak and today's issues on the iPhone: Done or Not today"
      action="today-key" warning="Anyone with it can read the titles of today's issues and your streak, and mark those issues done or not today (nothing else).">
      <AddShortcut file="/shortcuts/SpacekidLabs-Today.shortcut" name="SpacekidLabs Today"
        after="Run it once and allow the connection to spacekidlabs.com. It shows your list, or what went wrong.">
        {' '}This key is not the Phone capture key.
      </AddShortcut>
      <div className="space-y-1 text-zinc-400">
        <h3 className="font-mono text-[11px] uppercase tracking-widest text-zinc-500">3 · Use it</h3>
        <p>
          Run <b>SpacekidLabs Today</b>: your streak is at the top, with the same issues as Today above. Tap one, then <b>Done</b> (closes it on GitHub) or{' '}
          <b>Not today</b> (out of the list until midnight, here too).
        </p>
      </div>
    </PhoneSection>
  );
}
