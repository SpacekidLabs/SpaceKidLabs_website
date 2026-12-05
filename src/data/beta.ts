/**
 * /beta: the hidden page for Windows testers. Each zip is the "windows-test" pre-release of its repo, which the
 * repo's .github/workflows/windows.yml rebuilds on every push to main or windows-build. The zip's name has no
 * version, so these links keep working after a version bump.
 */

export interface BetaCheck {
  id: string;
  text: string;
  hint?: string;
}

export interface BetaTool {
  slug: string;
  title: string;
  kind: string;
  /** The page on the site, when there is one. */
  page?: string;
  zip: string;
  checks: BetaCheck[];
}

/** When a zip was last rebuilt, from /api/beta (worker/beta.ts): tool slug → upload time (ISO) and size in bytes. */
export type BetaBuilds = Record<string, { built: string; size: number }>;

/** The repository and file name a zip link points at. */
export function betaZipParts(url: string): { repo: string; file: string } | null {
  const m = url.match(/^https:\/\/github\.com\/SpacekidLabs\/([^/]+)\/releases\/download\/windows-test\/([^/]+)$/);
  return m ? { repo: m[1], file: m[2] } : null;
}

const zip = (repo: string, name: string) => `https://github.com/SpacekidLabs/${repo}/releases/download/windows-test/${name}-windows-x64.zip`;

export const BETA_SHARED: Array<{ group: string; checks: BetaCheck[] }> = [
  {
    group: 'Install',
    checks: [
      { id: 'c-unzip', text: 'The zip downloads and unzips', hint: 'Note any Windows Defender, SmartScreen or antivirus warning, and its exact words.' },
      { id: 'c-copy', text: 'The plugin copies into C:\\Program Files\\Common Files\\VST3 (or …\\CLAP) as INSTALL.txt says' },
      { id: 'c-scan', text: 'Your DAW finds it after a rescan, listed under SpaceKidLabs' },
    ],
  },
  {
    group: 'Window',
    checks: [
      { id: 'c-open', text: 'The plugin window opens and shows everything, nothing cut off' },
      { id: 'c-scale', text: 'It looks right at your display scaling', hint: 'Settings → System → Display → Scale. 125% and 150% are where things usually go wrong. Note yours.' },
      { id: 'c-mouse', text: 'Knobs, buttons and menus respond to the mouse, mouse wheel and typing' },
      { id: 'c-reopen', text: 'Closing and reopening the window works, and two copies on two tracks both work' },
    ],
  },
  {
    group: 'Sound',
    checks: [
      { id: 'c-sound', text: 'It makes sound when you play MIDI notes, with no clicks, dropouts or silence' },
      { id: 'c-buffer', text: 'Sound stays clean at a small buffer (128 samples) and at 48 kHz and 96 kHz' },
      { id: 'c-cpu', text: "CPU use looks reasonable in your DAW's meter", hint: 'Note the number if it seems high.' },
      { id: 'c-auto', text: 'Automating a knob from the DAW moves it and changes the sound' },
    ],
  },
  {
    group: 'Saving',
    checks: [
      { id: 'c-save', text: 'Save the project, close the DAW, reopen it: the sound and settings come back the same' },
      { id: 'c-quit', text: 'The DAW closes without freezing or a crash message' },
      { id: 'c-render', text: 'Exporting or bouncing the track sounds the same as playback' },
    ],
  },
];

export const BETA_TOOLS: BetaTool[] = [
  {
    slug: 'granular-drums',
    title: 'Granular Drums',
    kind: 'Drum sampler · VST3, CLAP',
    page: '/tools/granular-drums',
    zip: zip('granular-drums', 'Granular-Drums'),
    checks: [
      { id: 'gd-factory', text: 'A new instance plays a factory sound straight away, and you can step through the 40 sounds' },
      { id: 'gd-drop', text: 'Dragging a WAV from File Explorer onto it builds a 16-pad kit' },
      { id: 'gd-midi', text: 'Dragging the pattern out as MIDI onto a DAW track works' },
      { id: 'gd-wav', text: 'Dragging the kit out as WAVs into the DAW and into a File Explorer folder works' },
      { id: 'gd-kit', text: 'Saving a kit and opening it again works, including from a folder with spaces in its name' },
      { id: 'gd-seq', text: "The sequencer stays in time with the DAW's tempo" },
    ],
  },
  {
    slug: 'bird',
    title: 'BIRD',
    kind: 'Waveguide synth · VST3, CLAP',
    page: '/tools/bird',
    zip: zip('bird-synth', 'BIRD'),
    checks: [
      { id: 'b-patches', text: 'Every factory patch loads and sounds' },
      { id: 'b-cables', text: 'Patching cables in the patch bay works: drag, connect, remove' },
      { id: 'b-body', text: 'Changing body, exciter and reverb changes the sound without clicks or a jump in level' },
      { id: 'b-loud', text: 'Loud chords stay under 0 dB (it has a limiter)' },
      { id: 'b-mts', text: 'Only if you have MTS-ESP: a tuning from the MTS-ESP master retunes BIRD' },
    ],
  },
  {
    slug: 'gendy',
    title: 'GENDY',
    kind: 'Living waveform synth · VST3, CLAP',
    page: '/tools/gendy',
    zip: zip('gendy', 'GENDY'),
    checks: [
      { id: 'g-factory', text: 'The 11 factory sounds load, and the waveform display moves while it plays' },
      { id: 'g-own', text: 'Saving your own sound as a file and loading it back works' },
      { id: 'g-field', text: 'Dragging in the mutation field and the waveform works smoothly' },
      { id: 'g-random', text: 'Random, and the way back from it, both work' },
      { id: 'g-mts', text: 'Only if you have MTS-ESP: a tuning from the MTS-ESP master retunes GENDY' },
    ],
  },
  {
    slug: 'squigs',
    title: 'Squigs',
    kind: 'Standalone app',
    page: '/tools/squigs',
    zip: zip('squigs', 'Squigs'),
    checks: [
      { id: 's-start', text: 'Squigs.exe starts with no black console window behind it', hint: 'SmartScreen may say "Windows protected your PC": press More info, then Run anyway.' },
      { id: 's-audio', text: 'Sound comes out of your normal speakers or audio interface' },
      { id: 's-draw', text: 'Drawing modules and cables works with a mouse, and with a pen or touchscreen if you have one' },
      { id: 's-files', text: 'Saving a board and opening it again works', hint: "Known: speech modules don't speak on Windows yet. No need to report it." },
      { id: 's-window', text: 'Resizing, maximising and closing the window work' },
    ],
  },
  {
    slug: 'databend',
    title: 'DATABEND',
    kind: 'Standalone app',
    page: '/tools/databend',
    zip: zip('data-bend', 'DATABEND'),
    checks: [
      { id: 'd-start', text: 'DATABEND.exe starts with no black console window behind it' },
      { id: 'd-open', text: 'Opening WAV, MP3, FLAC and M4A works, from the menu and by dragging onto the window' },
      { id: 'd-play', text: 'Playback works, and a selection plays only the selection' },
      { id: 'd-fx', text: 'A few effects apply, and their audition loop plays before you commit' },
      { id: 'd-save', text: 'Saving a WAV works, including to a folder with spaces or accents in its name' },
      { id: 'd-recover', text: 'After force-closing it in Task Manager, the next launch brings your audio back' },
    ],
  },
];
