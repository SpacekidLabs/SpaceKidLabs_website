/**
 * The accent colours an archive post can use, the same as the `--color-accent-*` tokens in src/index.css
 * (keep the two in sync). Posts store the hex value as `accentColor: "#…"` so the /dev editor can read and
 * change it; the brand orange and gold are allowed too.
 */
export const ACCENTS = [
  { name: 'brand-orange', hex: '#ffaa00' },
  { name: 'brand-gold', hex: '#ffcc66' },
  { name: 'indigo', hex: '#7375f2' },
  { name: 'blue', hex: '#3b82f6' },
  { name: 'sky', hex: '#38bdf8' },
  { name: 'cyan', hex: '#00e5ff' },
  { name: 'mint', hex: '#00ffbb' },
  { name: 'teal', hex: '#14b8a6' },
  { name: 'lime', hex: '#aaff00' },
  { name: 'orange', hex: '#f97316' },
  { name: 'vermilion', hex: '#ff5500' },
  { name: 'rose', hex: '#f43f5e' },
  { name: 'pink', hex: '#ec4899' },
  { name: 'fuchsia', hex: '#d946ef' },
  { name: 'purple', hex: '#ab5cf7' },
  { name: 'electric', hex: '#d71aff' },
] as const;
