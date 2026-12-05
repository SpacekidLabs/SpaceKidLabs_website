import { DATABEND_RELEASE, DATABEND_RELEASES_URL, DATABEND_WEB_URL } from './databend';
import { BUILD_RELEASES, formatSize, type ToolRelease } from './toolReleases';
import type { Accent } from '../components/ui/Button';

/**
 * Everything on /tools. A tool gets a page (/tools/<slug>) once it's out; until then it's in IN_DEVELOPMENT, with no page.
 * Releases come from GitHub: DATABEND's at build time (src/data/databend.ts); Granular Drums', Squigs', BIRD's and GENDY's
 * at build time and again live on their pages (src/data/toolReleases.ts). Their `release` and `download.url` below are
 * only the fallback for when GitHub can't be read. Update the other tools' `release` by hand.
 * To add a tool: an entry here, its screenshot (public/tools/<slug>.webp, listed in components/ToolPreview.tsx), and its page's description in scripts/site.ts.
 */
interface ToolBase {
  slug: string;
  title: string;
  subtitle: string;
  accent: Accent;
  tags: string[];
  description: string;
  features: string[];
}

export interface Tool extends ToolBase {
  /** One line, for the cards and the feed. */
  hook: string;
  /** `date`: YYYY-MM-DD, puts the release in the home page's feed. */
  /** `notes`: the release notes from GitHub (Markdown), shown on the tool's page. */
  release?: { version: string; date: string | null; url: string; notes?: string };
  /** The installer, for plugins and apps. `install`: steps after downloading. `windows`: shows Windows as coming soon. */
  download?: { url: string; label: string; requirements: string[]; install: string[]; notes?: string[]; windows?: 'coming-soon' };
  /** A YouTube video of it, shown on its page. */
  video?: { id: string; title: string };
  /** Where it runs in the browser. */
  appUrl?: string;
  /** Another site that lists it, e.g. ODDSound's MTS-ESP list. */
  listedOn?: { label: string; url: string };
  /** Archive posts about it (slugs). */
  posts: string[];
}

export type UpcomingTool = ToolBase;

export const TOOLS: Tool[] = [
  {
    slug: 'databend',
    title: 'DATABEND',
    subtitle: 'Offline audio mangler',
    accent: 'brand-orange',
    tags: ['macOS', 'Web app', 'Glitch'],
    hook: 'An offline audio destroyer for glitch, noise and sound design.',
    description: "When existing tools didn't break audio hard enough, I built my own. DATABEND is an experimental offline audio glitching and sound mangling app designed for sound designers and noise musicians.",
    features: [],
    release: { version: DATABEND_RELEASE.version, date: DATABEND_RELEASE.date, url: DATABEND_RELEASE.pageUrl ?? DATABEND_RELEASES_URL },
    appUrl: DATABEND_WEB_URL,
    video: { id: 'CnXfKw57WOM', title: "DATABEND: an offline audio mangler (free app)" },
    posts: ['systems-fail', 'wavesets', 'databend'],
  },
  {
    slug: 'granular-drums',
    title: 'Granular Drums',
    subtitle: 'Granular drum sampler',
    accent: 'vermilion',
    tags: ['VST3', 'CLAP', 'macOS', 'Sampler'],
    hook: 'Drop in any recording and play it as a drum kit.',
    description: "Granular Drums turns a recording into a 16-pad kit: kicks, snares, hats, toms and percussion, each cut from the part of the sound where that texture is loudest. Every pad has its own grains, envelope, filter and level, and a 16-step sequencer plays them. It comes with 40 sounds from the SpaceKidLabs sample packs, so a new instance plays straight away.",
    features: ['Grain size, spray, density and reverse per pad', 'A tuned low body under kicks and toms', 'Steps with velocity, chance, ratchets and locks', 'Randomise each role, with a way back', 'Drag the pattern out as MIDI and the kit as WAVs', 'Kits saved as single files'],
    release: { version: '0.2.0', date: '2026-12-01', url: 'https://github.com/SpacekidLabs/granular-drums/releases/tag/v0.2.0' },
    download: {
      url: 'https://github.com/SpacekidLabs/granular-drums/releases/download/v0.2.0/Granular-Drums-0.2.0-universal.pkg',
      label: 'Download for macOS · 155 MB',
      windows: 'coming-soon',
      requirements: ['macOS 11 Big Sur or later, Apple Silicon or Intel', 'A DAW that hosts VST3 or CLAP instruments', "No Audio Unit, so it won't load in Logic Pro or GarageBand"],
      install: [
        'Open the downloaded .pkg.',
        "It isn't signed with an Apple developer certificate, so macOS blocks it the first time. Open System Settings → Privacy & Security, scroll down and click Open Anyway. On macOS 14 or earlier you can right-click the file and choose Open.",
        'Restart your DAW or rescan its plug-ins. Granular Drums is listed under SpaceKidLabs.',
      ],
      notes: ['Open source, MIT licensed. The code and the sounds are on GitHub.'],
    },
    video: { id: 'LrACvah7EgM', title: 'Granular Drums: turn any recording into a drum kit' },
    posts: [],
  },
  {
    slug: 'squigs',
    title: 'Squigs',
    subtitle: 'Drawn modular synthesizer',
    accent: 'purple',
    tags: ['macOS', 'App', 'Modular', 'Interactive'],
    hook: 'Draw a synthesizer.',
    description: 'Sketch boxes on a canvas, name them, connect them with cables, and hear the drawing. Squigs has 84 modules, and any output can drive any input at audio rate, feedback included. Freehand lines become waveforms, filters and spectra, and pictures, words and your own recordings work as signals too. A short lesson on the first start shows you how to draw a sound. It is experimental, so expect things to change.',
    features: ['Feedback anywhere, one-sample delays shown on the cable', 'Lines that become waveforms, motions, filters or spectra', 'Frames: save your own modules, play them as eight voices', 'Piano roll, step grids and drawn curves', 'MIDI notes and knobs, stereo cables', '18 boards and 14 recipes to open and change'],
    release: { version: '0.11.0', date: '2026-12-01', url: 'https://github.com/SpacekidLabs/squigs/releases/tag/v0.11.0' },
    download: {
      url: 'https://github.com/SpacekidLabs/squigs/releases/download/v0.11.0/Squigs-0.11.0-universal.dmg',
      label: 'Download for macOS · 14 MB',
      windows: 'coming-soon',
      requirements: ['macOS 11 Big Sur or later, Apple Silicon or Intel', "A standalone app: no plugin version, and it doesn't host plugins"],
      install: [
        'Open the downloaded .dmg and drag Squigs into Applications.',
        "It isn't signed with an Apple developer certificate, so macOS blocks the first launch. Open System Settings → Privacy & Security, scroll down and click Open Anyway. On macOS 14 or earlier you can right-click the app and choose Open.",
        'Follow the lesson, or open a board under Library → Examples.',
      ],
      notes: ['Open source, MIT licensed. The code is on GitHub.'],
    },
    video: { id: 'Cp6dlGDKMks', title: "Squigs: draw a modular synthesizer (free app)" },
    posts: [],
  },
  {
    slug: 'bird',
    title: 'BIRD',
    subtitle: 'Physical modelling synthesizer',
    accent: 'orange',
    tags: ['VST3', 'CLAP', 'macOS', 'Microtonal'],
    hook: 'Strike, bow or blow two bodies that answer each other.',
    description: "BIRD excites two coupled bodies and lets them ring into each other. There are eight exciters, from plucks and bows to grains and dust, and six bodies: string, tube, plate, membrane, bell and crystal. Three macros shape most of the sound: Strike or sustain goes from a short hit to a held note, Material goes through all six bodies, and Movement sets how much the sound changes by itself. Every other control is on the Advanced page.",
    features: ['Two bodies in parallel, in series or in feedback', 'Morphing between neighbouring bodies and exciters', 'Eight modulation routes per voice', 'MTS-ESP tuning, and partials that snap to the scale', 'Dice with lockable sections, and a way back', '21 factory sounds, and your own saved as files'],
    release: { version: '0.5.0', date: '2026-12-01', url: 'https://github.com/SpacekidLabs/bird-synth/releases/tag/v0.5.0' },
    download: {
      url: 'https://github.com/SpacekidLabs/bird-synth/releases/download/v0.5.0/BIRD-0.5.0-universal.pkg',
      label: 'Download for macOS · 8 MB',
      windows: 'coming-soon',
      requirements: ['macOS 11 Big Sur or later, Apple Silicon or Intel', 'A DAW that hosts VST3 or CLAP instruments', "No Audio Unit, so it won't load in Logic Pro or GarageBand"],
      install: [
        'Open the downloaded .pkg.',
        "It isn't signed with an Apple developer certificate, so macOS blocks it the first time. Open System Settings → Privacy & Security, scroll down and click Open Anyway. On macOS 14 or earlier you can right-click the file and choose Open.",
        'Restart your DAW or rescan its plug-ins. BIRD is listed under SpaceKidLabs.',
      ],
      notes: ['Open source, GPL-3.0-or-later. The code is on GitHub.'],
    },
    listedOn: { label: "Listed on ODDSound's MTS-ESP list", url: 'https://oddsound.com/usingmtsesp.php' },
    video: { id: 'eVLXl1VvUfA', title: "BIRD: a physical modelling synth (free plugin)" },
    posts: ['bird'],
  },
  {
    slug: 'gendy',
    title: 'GENDY',
    subtitle: 'Dynamic stochastic synthesis instrument',
    accent: 'sky',
    tags: ['VST3', 'CLAP', 'macOS', 'Microtonal'],
    hook: 'A waveform that never plays the same cycle twice.',
    description: "GENDY is a synthesizer after Iannis Xenakis's dynamic stochastic synthesis. You see one cycle of a waveform, and every cycle its points take a small random step. Keep the steps tiny for a tone that breathes, or let them run until it breaks into noise. Drag the mutation field to let time and amplitude drift, pick how the points walk and what happens at the edges, freeze a shape you like, or let a second oscillator bend the first through FM, PM or phase distortion.",
    features: ['A random-walk breakpoint oscillator, band-limited', 'Random and chaotic walks, with reflect, wrap or fold barriers', 'Starting shapes, Reset and Freeze', 'A second oscillator through FM, PM or phase distortion', 'MTS-ESP tuning, mono with glide, Drone', '11 factory sounds, your own saved as files, and Random with a way back'],
    release: { version: '1.0.0', date: '2026-12-02', url: 'https://github.com/SpacekidLabs/gendy/releases/tag/v1.0.0' },
    download: {
      url: 'https://github.com/SpacekidLabs/gendy/releases/download/v1.0.0/GENDY-1.0.0-universal.pkg',
      label: 'Download for macOS · 8 MB',
      windows: 'coming-soon',
      requirements: ['macOS 11 Big Sur or later, Apple Silicon or Intel', 'A DAW that hosts VST3 or CLAP instruments', "No Audio Unit, so it won't load in Logic Pro or GarageBand"],
      install: [
        'Open the downloaded .pkg.',
        "It isn't signed with an Apple developer certificate, so macOS blocks it the first time. Open System Settings → Privacy & Security, scroll down and click Open Anyway. On macOS 14 or earlier you can right-click the file and choose Open.",
        'Restart your DAW or rescan its plug-ins. GENDY is listed under SpaceKidLabs.',
      ],
      notes: ['Open source, GPL-3.0-or-later. The code is on GitHub.', 'GENDY 0.5.1 stays installed beside it, so older sessions still open.'],
    },
    listedOn: { label: "Listed on ODDSound's MTS-ESP list", url: 'https://oddsound.com/usingmtsesp.php' },
    video: { id: 'V3UkVUlkzYE', title: 'GENDY: a living waveform synth (free plugin)' },
    posts: [],
  },
  {
    slug: 'spectral-rotator',
    title: 'Spectral Rotator',
    subtitle: 'Time-frequency coordinate swap',
    accent: 'teal',
    tags: ['Web app', 'DSP', 'Math'],
    hook: 'Turn sound sideways.',
    description: 'A spectral processor that swaps time and frequency axes before reshaping the result, producing impossible timbres conventional DSP chains can\'t reach.',
    features: ['Lossless coordinate-axis rotation', 'Rotated state DSP wave-shaping', 'Bypasses standard phase limitations'],
    release: { version: '1.2.0', date: '2026-11-28', url: 'https://github.com/SpacekidLabs/spectral-rotator/releases/tag/v1.2.0' },
    appUrl: 'https://spectralrotator.spacekidlabs.com',
    posts: ['spectral-rotator'],
  },
  {
    slug: 'noise-forge',
    title: 'Noise Forge',
    subtitle: 'Digital degradation laboratory',
    accent: 'rose',
    tags: ['Web app', 'Bitcrush', 'Lo-fi'],
    hook: 'Fracture the digital stream.',
    description: 'An extreme browser-based sandbox dedicated entirely to digital signal disintegration. Crush any audio file through unconventional degradation state machines, custom buffer truncation, and bit-leak algorithms.',
    features: ['Real-time buffer decimation', 'Multi-stage digital signal clipping', 'Organic lo-fi texture forging'],
    release: { version: '1.0.0', date: '2026-11-28', url: 'https://github.com/SpacekidLabs/noise-forge/releases/tag/v1.0.0' },
    appUrl: 'https://noiseforge.spacekidlabs.com',
    posts: ['systems-fail'],
  },
  {
    slug: 'waveset-quantizer',
    title: 'Waveset Quantizer',
    subtitle: 'Zero-crossing clustering synth',
    accent: 'mint',
    tags: ['Web app', 'K-means', 'Wavesets'],
    hook: 'Teach waveforms new categories.',
    description: 'Audio cycles are clustered using K-Means and rebuilt from their centroids, creating metallic hybrid timbres that blur synthesis and machine learning.',
    features: ['Adaptive K-Means clustering algorithm', 'Complex, metallic resynthesis timbres'],
    posts: ['wavesets', 'oscillator-remembers'],
  },
  {
    slug: 'datapaint',
    title: 'DataPaint',
    subtitle: 'Canvas frequency reconstructor',
    accent: 'pink',
    tags: ['Web app', 'Interactive', 'FM synth'],
    hook: 'Draw sounds into existence.',
    description: 'Vector strokes become FM synthesis structures, transforming sketches into unstable instruments.',
    features: ['Dynamic canvas-to-audio engine', 'Visual trace path parameters', 'FM synthesis collision grids'],
    release: { version: '1.1.0', date: '2026-11-28', url: 'https://github.com/SpacekidLabs/datapaint/releases/tag/v1.1.0' },
    appUrl: 'https://datapaint.spacekidlabs.com',
    posts: [],
  },
];

/** FakePiano's and FakeGuitar's card text: the dictionary entry for "fake". */
const FAKE = 'fake /feɪk/ adjective. Not genuine; made to look like the real thing. noun. A copy or imitation passed off as real.';

export const IN_DEVELOPMENT: UpcomingTool[] = [
  {
    slug: 'raster',
    title: 'RASTER',
    subtitle: 'Spectrogram effects',
    accent: 'indigo',
    tags: ['VST3', 'CLAP', 'Spectral'],
    description: 'Image processing for audio.',
    features: ['Ten image effects on a live spectrogram: blur, edge, shift, rotate, pixel sort and more', 'A painted Mask stamp that loops in time with the song', 'Four slots in a row, 19 factory presets'],
  },
  {
    slug: 'pendula',
    title: 'PENDULA',
    subtitle: 'Double pendulum effect',
    accent: 'orange',
    tags: ['VST3', 'CLAP', 'Physical modelling'],
    description: 'Your sound shakes the top of a double pendulum, and you hear the bottom weight swing. It rings at its own pitch and wobbles when you push it.',
    features: ['The input moves the anchor, the bob is the output', 'Gravity, friction and two rod lengths set its pitch', 'Live drawing of the pendulum and its trace'],
  },
  {
    slug: 'lasy',
    title: 'LASy-X',
    subtitle: 'Cellular automata drum machine',
    accent: 'orange',
    tags: ['VST3', 'CLAP', 'Cellular automata'],
    description: 'Six drums made of cellular automata. Each voice is a tape of 32 768 cells, and every sample a rule table looks back along it and writes a new cell; a hit strikes the tape and the rule decides whether it rings at a pitch or breaks into noise. Draw the rules, morph between two of them, and watch the tape change row by row.',
    features: ['Six voices: kick, snare, hat, perc, clap, bell', 'Drawable rule tables A and B, with Morph and Chaos', '16-step pattern with chance, ratchets and locks'],
  },
  {
    slug: 'people',
    title: 'PEOPLE',
    subtitle: 'Real-time waveset distortion',
    accent: 'brand-gold',
    tags: ['VST3', 'CLAP', 'Distortion'],
    description: 'Cuts sound into wavesets, the pieces between two upward zero crossings, then repeats, drops, reverses, stretches or averages them as it plays. Nine modes after Trevor Wishart\'s CDP distort programs, live in your DAW with 20 ms latency, and a scope that numbers every waveset.',
    features: ['Nine CDP-style waveset modes', 'Speaker filters and 20 Small Speaker IRs', 'Auto Gain that keeps peaks under the dry signal'],
  },
  {
    slug: 'pv-synth',
    title: 'PV Synth',
    subtitle: 'Phase vocoder instrument',
    accent: 'blue',
    tags: ['VST3', 'CLAP', 'Phase vocoder'],
    description: 'A sampler that plays sounds through a phase vocoder: scrub, freeze and smear any sample, play it from the keys, or record a drag across the waveform for notes to follow. 28 factory sounds made from my own recordings.',
    features: ['Scrub, freeze and phase smear', 'Recorded gesture modulation', '28 factory sounds and a sound browser'],
  },
  {
    slug: 'fakepiano',
    title: 'FakePiano',
    subtitle: 'Sample-free felt piano',
    accent: 'vermilion',
    tags: ['VST3', 'CLAP', 'Physical modelling'],
    description: FAKE,
    features: ['Waveguide strings and a felt hammer, no samples', 'Soundboard and sympathetic resonance', 'Playable keyboard and presets'],
  },
  {
    slug: 'fakeguitar',
    title: 'FakeGuitar',
    subtitle: 'Sample-free nylon guitar',
    accent: 'teal',
    tags: ['VST3', 'CLAP', 'Physical modelling'],
    description: FAKE,
    features: ['Six modelled nylon strings, no samples', 'Notes find their own strings, chords strum', 'Playable fretboard and presets'],
  },
  {
    slug: 'datamos',
    title: 'DATAMOS',
    subtitle: 'Concatenative mosaic engine',
    accent: 'cyan',
    tags: ['VST3', 'Web app', 'Concatenative'],
    description: 'An experimental concatenative engine that reconstructs acoustic signals solely through micro-segments of a loaded background target file.',
    features: ['Surgical concatenative synthesis', 'Spectral matching distance algorithm', 'Unpredictable artifact layering'],
  },
];

/** A tool with its latest GitHub release: version, date, notes, and the installer's link and size on the button. */
export function withRelease(tool: Tool, release: ToolRelease | undefined): Tool {
  if (!release) return tool;
  const { installer } = release;
  return {
    ...tool,
    release: { version: release.version, date: release.date, url: release.pageUrl, notes: release.notes },
    download: tool.download && installer
      ? { ...tool.download, url: installer.url, label: `Download for macOS · ${formatSize(installer.size)}` }
      : tool.download,
  };
}

TOOLS.forEach((tool, i) => { TOOLS[i] = withRelease(tool, BUILD_RELEASES[tool.slug]); });

export const toolPath = (slug: string) => `/tools/${slug}`;
