import type { PostMeta } from './types';
import { TextLink } from '../components/ui/Button';
import chromaticWeather from '../assets/bird/chromatic-weather.mp3';
import moltenGlass from '../assets/bird/molten-glass.mp3';
import dustCathedral from '../assets/bird/dust-cathedral.mp3';
import frontPage from '../assets/bird/front.webp';

export const meta: PostMeta = {
  title: "BIRD: Two Coupled Bodies in a Synthesizer",
  slug: "bird",
  date: "2026-12-01",
  type: "release",
  tags: ["SYNTHESIS", "PHYSICAL MODELING", "WAVEGUIDE", "RESONANCE", "MICROTONAL", "TOOLS"],
  index: 31,
  accentColor: "#d71aff",
  description: "How BIRD 0.5.0 makes sound: eight exciters, two coupled bodies, and partials that can move to an MTS-ESP scale.",
};

const DEMOS = [
  { title: 'Chromatic Weather', src: chromaticWeather, note: 'Grains into Plate and Bell' },
  { title: 'Molten Glass', src: moltenGlass, note: 'FM into Bell and Crystal' },
  { title: 'Dust Cathedral', src: dustCathedral, note: 'Dust at 5 Hz into Crystal and Plate' },
];

export default function Post() {
  return (
    <div className="space-y-5 text-zinc-300 font-sans font-light leading-relaxed">
      <p>
        BIRD is a free synthesizer plugin for macOS (VST3 and CLAP) that feeds an exciter, such as a pluck, a bow or a burst of grains, into two resonating bodies that are coupled to each other. The exciter supplies the energy and the bodies decide most of the pitch and timbre, as in other physical modelling instruments. Version 0.5.0 is out, and <TextLink to="/tools/bird">its page</TextLink> has the download and the install steps. This post is about how it works.
      </p>

      <figure className="space-y-3">
        <ul className="space-y-3">
          {DEMOS.map(d => (
            <li key={d.title}>
              <p className="text-sm mb-1.5"><span className="text-zinc-200">{d.title}</span> <span className="text-zinc-500">{d.note}</span></p>
              <audio controls preload="none" src={d.src} aria-label={`${d.title}, audio example`} className="w-full h-10 [color-scheme:dark]" />
            </li>
          ))}
        </ul>
        <figcaption className="text-xs text-zinc-500">
          Three factory sounds, rendered from the 0.5.0 engine: C4 at velocity 0.8, held for 5 of the 7 seconds. Each clip
          is set to peak near −1.7 dBFS, so start with the volume down.
        </figcaption>
      </figure>

      <h3 className="text-white font-display font-medium text-lg pt-2">The exciter</h3>

      <p>
        There are eight exciters: Pluck, Bow, Blow, Hit, FM, Grains, Dust and Reed. Pluck and Hit are short. Bow, Blow and Reed keep driving the body for as long as the note is held. Grains and Dust are streams of small events, windowed bursts for Grains and random impulses for Dust, with a density from 0.5 to 80 Hz. The Energy control sets how much excitation continues after the attack. Bow, Blow and Reed listen to both bodies: a bow sticks to the moving body and slips, an air jet answers half a period later, and a reed shuts under pressure. How strongly they react depends on the material, and Energy, velocity and pressure change their tone.
      </p>

      <p>
        Velocity also changes the timbre, without any routing: a harder note is brighter, has a shorter contact and is struck nearer the edge. Striking a note that is still ringing hits the same body again, so the new strike adds to what is there.
      </p>

      <h3 className="text-white font-display font-medium text-lg pt-2">The bodies</h3>

      <p>
        String and Tube are waveguides: a delay line whose length sets the pitch, with a low-pass filter and an all-pass filter in the loop. The low-pass makes high partials die away sooner. The all-pass delays frequencies by different amounts (dispersion), which moves the partials away from whole multiples of the fundamental. The tube also inverts the wave on each trip, which leaves the odd harmonics of a pipe closed at one end. Both filters add phase of their own, which would pull the note out of tune, so the delay length is calculated to bring the phase around the whole loop to exactly one cycle at the fundamental.
      </p>

      <p>
        Plate, Membrane, Bell and Crystal are banks of resonators, each with its own frequency and decay: 32 for Plate and Membrane, 24 for Bell and twelve for Crystal. They differ in the frequency ratios of those modes and in how fast the high ones die away. A struck membrane also starts up to two semitones high and drops to its pitch. The first four ratios are:
      </p>

      <ul className="list-disc pl-6 space-y-1.5 text-zinc-400 marker:text-[var(--post-accent)]/60">
        <li><span className="text-zinc-200">Plate:</span> 1, 1.47, 2.25, 3.35</li>
        <li><span className="text-zinc-200">Membrane:</span> 1, 1.59, 2.14, 2.30</li>
        <li><span className="text-zinc-200">Bell:</span> 1, 2.00, 2.01, 2.41 (the upper modes mostly come in close pairs, which beat)</li>
        <li><span className="text-zinc-200">Crystal:</span> 1, 1.414, 1.732, 2.236 (the square roots of 1, 2, 3 and 5)</li>
      </ul>

      <p>
        These are designed spectra, and they aren't measurements of real objects. Structure moves the upper modes between plain harmonics at 0% and the ratios above at 100%. Scan chooses which group of upper modes is loudest. Each body can also crossfade into the next one in the list, with the fundamental kept in place.
      </p>

      <h3 className="text-white font-display font-medium text-lg pt-2">Coupling</h3>

      <p>
        Each body has its own model, tuning, decay, damping and dispersion. There are three ways to connect them. In parallel, the exciter drives both, and each also receives a little of the difference between them. In series, the exciter mainly drives A, and A drives B. In feedback, each body receives the other's output. The signals in the series and feedback connections go through a tanh, which limits how hard one body can drive the other.
      </p>

      <h3 className="text-white font-display font-medium text-lg pt-2">Playing it</h3>

      <p>
        The front page shows the signal path from left to right, with three macros above it. They move the ordinary parameters, so a host records those.
      </p>

      <figure className="space-y-2">
        <a href={frontPage} target="_blank" rel="noreferrer" className="block border border-zinc-900 rounded-sm overflow-hidden">
          <img src={frontPage} width={1600} height={977} loading="lazy" alt="BIRD's front page: three macro bars above four columns for the exciter, body A, body B and the output, with Chromatic Weather loaded." className="block w-full h-auto" />
        </a>
        <figcaption className="text-xs text-zinc-500">The front page while a note plays.</figcaption>
      </figure>

      <ul className="list-disc pl-6 space-y-1.5 text-zinc-400 marker:text-[var(--post-accent)]/60">
        <li><span className="text-zinc-200">Strike or sustain</span> sets Energy and scales both decays, up to six times longer from one end to the other.</li>
        <li><span className="text-zinc-200">Material</span> goes through all six bodies, with B keeping its distance from A.</li>
        <li><span className="text-zinc-200">Movement</span> sets the amount of slow change and scales its rate, up to eight times faster from one end to the other.</li>
      </ul>

      <p>
        Everything else is on the Advanced page. There are 70 automatable parameters, and eight modulation routes per voice, each with a choice of nine sources and fifteen destinations. There are twelve voices and 21 factory sounds: textures, struck and plucked sounds, and three for microtonal tunings. Dice makes a random sound within set ranges, with locks for the exciter, bodies, motion and output.
      </p>

      <p>
        Release works like a damper. When you let go of a key, the bodies are damped with the high partials going first. The longest setting, Ring out, leaves them undamped.
      </p>

      <h3 className="text-white font-display font-medium text-lg pt-2">Tuning</h3>

      <p>
        BIRD follows an <TextLink href="https://github.com/ODDSound/MTS-ESP">MTS-ESP</TextLink> master, including while notes are held. Without one it plays 12 EDO at A4 = 440 Hz. It doesn't load Scala files itself, but a master such as MTS-ESP Mini does.
      </p>

      <p>
        With Scale snap, the upper modes of Plate, Membrane, Bell and Crystal move towards the nearest pitches of the master's scale, by 0 to 100%. The fundamental stays where it is. The idea is to let the partials of a note fall on pitches that other notes of the scale also use. The modes of these bodies are inharmonic, so without the snap they often land between the scale's pitches. String and Tube aren't affected. For more on tunings, see <TextLink to="/archive/tuning-systems">tuning systems</TextLink> and the list of <TextLink to="/archive/microtonal-software">microtonal software</TextLink>.
      </p>

      <h3 className="text-white font-display font-medium text-lg pt-2">Levels and limits</h3>

      <p>
        The factory sounds are matched to about −14 LUFS for single notes at velocity 0.8, averaged over three octaves. A peak limiter starts working at −3 dBFS and holds the output below −1 dBFS, with a release of 0.2 s. It hears 1.5 ms ahead, so that it can turn down smoothly before a peak arrives. BIRD reports that delay to the host as latency. Chords can drive it hard: of the four-note chords I measured, the loudest would have peaked at +7.7 dBFS without it (Bright Wire). Turn Level down if you don't want it to act. Dust is quieter than the other exciters because its impulses are sparse.
      </p>

      <p>
        Projects made with 0.4.0 or 0.3.1 load with their settings, but they sound different and can change in level, those from 0.3.1 by a lot. Turn the volume down before opening one.
      </p>

      <p>
        Low Membrane notes with Bow, Blow or Reed, a short decay and low Energy can be flat and very quiet. The FM and wavefolding stages aren't fully band-limited, so high notes with a lot of either can alias. The formant and output filters are shared by all voices and follow the average of their modulation. There is no Audio Unit, so it doesn't load in Logic Pro or GarageBand, and there is no MPE or tempo sync. I tested 0.3.1 in Ableton Live as a VST3, and played a build of the 0.4.0 code there briefly. 0.5.0 hasn't been tried in a DAW yet. The CLAP has passed an automated check but hasn't been tried in a host.
      </p>

      <h3 className="text-white font-display font-medium text-lg pt-2">Sources</h3>

      <p>
        The banks of resonators follow the general technique described in Julius O. Smith's <TextLink href="https://www.dsprelated.com/freebooks/pasp/Modal_Expansion.html">Physical Audio Signal Processing</TextLink>. The <TextLink href="https://faustlibraries.grame.fr/libs/physmodels/">Faust physical modelling library</TextLink> was another reference. The plugin is written in Rust with <TextLink href="https://github.com/robbert-vdh/nih-plug">NIH-plug</TextLink> and <TextLink href="https://github.com/emilk/egui">egui</TextLink>. The <TextLink href="https://github.com/SpacekidLabs/bird-synth">source code</TextLink> is under GPL-3.0-or-later.
      </p>
    </div>
  );
}
