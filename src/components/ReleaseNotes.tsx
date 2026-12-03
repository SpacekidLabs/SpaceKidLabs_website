import { parseBody, type Inline } from '../lib/postText';

/**
 * A GitHub release's notes on a tool's page. Read with the archive posts' rules (src/lib/postText.ts): "## " headings,
 * "- " lists, [links](…), **bold**; `code` shows as plain text.
 */
export function ReleaseNotes({ notes }: { notes: string }) {
  const blocks = parseBody(notes.replace(/`([^`]+)`/g, '$1'));
  return (
    <div className="space-y-4 text-sm text-zinc-300 leading-relaxed">
      {blocks.map((b, i) =>
        b.kind === 'heading' ? <h3 key={i} className="pt-2 font-mono text-xs uppercase tracking-wide text-post-accent"><Runs runs={b.content} /></h3>
        : b.kind === 'list' ? (
          <ul key={i} className="list-disc pl-5 space-y-2 marker:text-post-accent">
            {b.items.map((item, j) => <li key={j}><Runs runs={item} /></li>)}
          </ul>
        )
        : <p key={i}><Runs runs={b.content} /></p>,
      )}
    </div>
  );
}

function Runs({ runs }: { runs: Inline[] }) {
  return (
    <>
      {runs.map((r, i) =>
        r.kind === 'text' ? r.text
        : r.kind === 'bold' ? <strong key={i} className="font-medium text-white">{r.text}</strong>
        : <a key={i} href={r.href} target="_blank" rel="noreferrer" className="text-post-accent hover:underline">{r.text}</a>,
      )}
    </>
  );
}
