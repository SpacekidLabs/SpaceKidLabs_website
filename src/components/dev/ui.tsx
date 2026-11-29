import type { ReactNode } from 'react';
import { buttonClass } from '../ui/Button';
import { fieldClass, labelClass } from '../ui/Field';

/** Form styles shared by the /dev tabs: the site-wide ones from components/ui, at their /dev size. */
export const input = fieldClass('sm');
export const label = labelClass('sm');
export const button = buttonClass({ variant: 'primary' });
export const ghostButton = buttonClass({ variant: 'secondary' });

export function Field({ name, children, hint }: { name: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="block">
      <span className={label}>{name}</span>
      {children}
      {hint && <span className="block mt-1 text-xs text-zinc-500">{hint}</span>}
    </label>
  );
}

export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
