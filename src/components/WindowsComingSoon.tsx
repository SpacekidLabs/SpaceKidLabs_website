import { buttonClass } from './ui/Button';

/** Not a link: the Windows build is being tested. */
export function WindowsComingSoon({ block = false }: { block?: boolean }) {
  return (
    <span className={buttonClass({ variant: 'secondary', block }, 'cursor-default text-zinc-400 border-dashed hover:border-current/40 hover:bg-transparent')}>
      Windows · coming soon
    </span>
  );
}
