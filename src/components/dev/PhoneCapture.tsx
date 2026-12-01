import { Smartphone } from 'lucide-react';
import { AddShortcut, Code, PhoneSection } from './PhoneKey';

/** Launchpad → Phone capture: the key and the Shortcut that posts into the idea inbox (worker/capture.ts). */
export function PhoneCapture() {
  return (
    <PhoneSection icon={Smartphone} title="Phone capture" hint="Share, dictate, record, or send a photo or file straight into the inbox"
      action="capture-key" warning="Anyone with it can add ideas to your inbox (nothing else).">
      <AddShortcut file="/shortcuts/SpacekidLabs.shortcut" name="SpacekidLabs"
        after="Run it once and allow what it asks for. The notification says “Saved to the inbox” or what went wrong.">
        {' '}It posts to <Code>https://spacekidlabs.com/api/capture</Code> with the header <Code>{'Authorization: Bearer <your key>'}</Code>.
      </AddShortcut>
      <div className="space-y-1 text-zinc-400">
        <h3 className="font-mono text-[11px] uppercase tracking-widest text-zinc-500">3 · Use it</h3>
        <p>
          From any app: <b>Share → SpacekidLabs</b>. Run it on its own (Home Screen, the Action button or Back Tap) for a menu: <b>Speak English</b> or{' '}
          <b>Speak Hebrew</b> (dictated, text only), <b>Record sound</b>, <b>Choose photo</b>, <b>Take photo</b>, <b>Choose file</b>. Up to 25 MB a file, one at a
          time. Each send becomes one idea in the inbox, marked <i>phone</i>.
        </p>
      </div>
    </PhoneSection>
  );
}
