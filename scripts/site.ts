/** Shared settings for the build scripts. */

/** The site's public address. Set SITE_URL to build for another address (e.g. a preview). */
export const SITE_URL = (process.env.SITE_URL || 'https://spacekidlabs.com').replace(/\/$/, '');

export const SITE_NAME = 'SPACEKID LABS';

export const DEFAULT_DESCRIPTION =
  'Experimental audio research, music production and interactive DSP experiments by SPACEKID.';

/** Pages that aren't archive posts. Keep in sync with the routes in src/App.tsx. */
export const STATIC_PAGES: Array<{ path: string; title?: string; description: string }> = [
  { path: '/', description: DEFAULT_DESCRIPTION },
  {
    path: '/archive',
    title: 'Archive',
    description:
      'A log of thoughts, esoteric tools, recommended reading, and unorganized debris from the production process, with interactive audio labs.',
  },
  {
    path: '/samples',
    title: 'Samples',
    description:
      'Sample packs by SPACEKID, including the DataBend Process Pack. Not pristine. Not genre-correct. Just useful chaos. Preview every sample in the browser.',
  },
  {
    path: '/videos',
    title: 'Videos',
    description: 'Every SpaceKidLabs video in one place: showcases and short clips of DATABEND, Granular Drums, Squigs, BIRD and GENDY.',
  },
  {
    path: '/sketches',
    title: 'Sketches',
    description: 'Rough demos and loose ideas by SPACEKID. Unfinished on purpose.',
  },
  { path: '/services', title: 'Services', description:
      'Music production, mixing, mastering, sound design and audio software by SPACEKID: examples of the work, how a project runs, and how to get a quote.' },
  { path: '/tools', title: 'Tools', description: 'Every audio plugin and app by SPACEKID: DATABEND, Granular Drums, Squigs, BIRD, GENDY, Spectral Rotator, Noise Forge, Waveset Quantizer and DataPaint.' },
  {
    path: '/tools/databend',
    title: 'DATABEND',
    description:
      'Download DATABEND, an offline experimental audio destroyer for glitch, noise and sound design.',
  },
  {
    path: '/tools/granular-drums',
    title: 'Granular Drums',
    description: 'A granular drum sampler for macOS (VST3 and CLAP). Drop in any recording and play it as a 16-pad drum kit. Free download.',
  },
  {
    path: '/tools/squigs',
    title: 'Squigs',
    description: 'Draw a synthesizer: sketch boxes, connect them with cables and hear the drawing. A free, experimental modular app for macOS.',
  },
  {
    path: '/tools/bird',
    title: 'BIRD',
    description: 'A physical modelling synthesizer for macOS (VST3 and CLAP): eight exciters, two coupled bodies and MTS-ESP microtonal tuning. Free download.',
  },
  {
    path: '/tools/gendy',
    title: 'GENDY',
    description: 'A synthesizer after Xenakis\'s dynamic stochastic synthesis for macOS (VST3 and CLAP): a waveform whose points take a random walk, with MTS-ESP tuning. Free download.',
  },
  {
    path: '/tools/spectral-rotator',
    title: 'Spectral Rotator',
    description: 'A spectral processor that swaps time and frequency axes before reshaping the result. Runs in the browser.',
  },
  {
    path: '/tools/noise-forge',
    title: 'Noise Forge',
    description: 'Crush any audio file with degradation state machines, buffer truncation and bit-leak algorithms. Runs in the browser.',
  },
  {
    path: '/privacy',
    title: 'Privacy',
    description: 'What spacekidlabs.com collects and what it doesn\'t: no cookies, no ads, no trackers, nothing sold or shared.',
  },
  {
    path: '/terms',
    title: 'Terms',
    description: 'The terms for using spacekidlabs.com and its free plugins, apps, tools and samples.',
  },
  {
    path: '/tools/waveset-quantizer',
    title: 'Waveset Quantizer',
    description:
      'Audio cycles are clustered using K-Means and rebuilt from their centroids, creating metallic hybrid timbres. Runs in the browser.',
  },
  {
    path: '/tools/datapaint',
    title: 'DataPaint',
    description: 'Draw on a canvas and hear the strokes as FM synthesis. Runs in the browser.',
  },
];
