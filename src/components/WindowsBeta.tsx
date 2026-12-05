import { ButtonLink } from './ui/Button';

/** Instead of a Windows download, until the Windows builds are released: an invitation to test them on /beta. */
export function WindowsBeta({ block = false }: { block?: boolean }) {
  return (
    <ButtonLink to="/beta" variant="secondary" block={block} title="Free Windows (64-bit) test builds: sign up with just a name">
      Windows · try the beta
    </ButtonLink>
  );
}
