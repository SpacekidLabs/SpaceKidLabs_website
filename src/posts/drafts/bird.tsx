import type { PostMeta } from '../types';

export const meta: PostMeta = {
  title: "BIRD: Two Coupled Bodies in a Synthesizer",
  slug: "bird",
  date: "2026-12-01",
  type: "release",
  tags: ["SYNTHESIS", "PHYSICAL MODELING", "WAVEGUIDE", "RESONANCE", "MICROTONAL", "TOOLS"],
  index: 31,
  accentColor: "#d71aff",
  description: "How BIRD 0.4.0 makes sound: eight exciters, two coupled bodies, and partials that can move to an MTS-ESP scale.",
};

export default function Post() {
  return (
    <div className="space-y-5 text-zinc-300 font-sans font-light leading-relaxed">
      <p>
        BIRD is a free synthesizer plugin for macOS (VST3 and CLAP) that feeds an exciter, such as a pluck, a bow or a burst of grains, into two resonating bodies that are coupled to each other. The exciter supplies the energy and the bodies decide most of the pitch and timbre, as in other physical modelling instruments. Version 0.4.0 is out, and <a href="https://spacekidlabs.com/tools/bird" target="_blank" rel="noreferrer" className="text-brand-orange hover:underline">its page</a> has the download and the install steps. This post is about how it works.
      </p>

      <h3 className="text-white font-display font-medium text-lg pt-2">The exciter</h3>

      <p>
        There are eight exciters: Pluck, Bow, Blow, Hit, FM, Grains, Dust and Reed. Pluck and Hit are short. Bow, Blow and Reed keep driving the body for as long as the note is held. Grains and Dust are streams of small events, windowed bursts for Grains and random impulses for Dust, with a density from 0.5 to 80 Hz. The Energy control sets how much excitation continues after the attack for the exciters that don't sustain by themselves.
      </p>

      <p>
        Velocity also changes the timbre, without any routing: a harder note is brighter, has a shorter contact and is struck nearer the edge. Striking a note that is still ringing hits the same body again, so the new strike adds to what is there.
      </p>

      <h3 className="text-white font-display font-medium text-lg pt-2">The bodies</h3>

      <p>
        String and Tube are waveguides: a delay line whose length sets the pitch, with a low-pass filter and an all-pass filter in the loop. The low-pass makes high partials die away sooner. The all-pass delays frequencies by different amounts (dispersion), which moves the partials away from whole multiples of the fundamental. Both filters add phase of their own, which would pull the note out of tune, so the delay length is calculated to bring the phase around the whole loop to exactly one cycle at the fundamental.
      </p>

      <p>
        Plate, Membrane, Bell and Crystal are banks of twelve resonators, each with its own frequency and decay. They differ mainly in the frequency ratios of those twelve modes. The first four are:
      </p>

      <ul className="list-disc pl-6 space-y-1.5 text-zinc-400 marker:text-[#d71aff]/60">
        <li><span className="text-zinc-200">Plate:</span> 1, 1.47, 2.09, 2.56</li>
        <li><span className="text-zinc-200">Membrane:</span> 1, 1.59, 2.14, 2.30</li>
        <li><span className="text-zinc-200">Bell:</span> 1, 2.00, 2.41, 3.02</li>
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

      <ul className="list-disc pl-6 space-y-1.5 text-zinc-400 marker:text-[#d71aff]/60">
        <li><span className="text-zinc-200">Strike or sustain</span> sets Energy and scales both decays, up to six times longer from one end to the other.</li>
        <li><span className="text-zinc-200">Material</span> goes through all six bodies, with B keeping its distance from A.</li>
        <li><span className="text-zinc-200">Movement</span> sets the amount of slow change and scales its rate, up to eight times faster from one end to the other.</li>
      </ul>

      <p>
        Everything else is on the Advanced page. There are 70 automatable parameters, and eight modulation routes per voice, each with a choice of nine sources and fifteen destinations. There are twelve voices and twelve factory sounds. Dice makes a random sound within set ranges, with locks for the exciter, bodies, motion and output.
      </p>

      <p>
        Release works like a damper. When you let go of a key, the bodies are damped with the high partials going first. The longest setting, Ring out, leaves them undamped.
      </p>

      <h3 className="text-white font-display font-medium text-lg pt-2">Tuning</h3>

      <p>
        BIRD follows an <a href="https://github.com/ODDSound/MTS-ESP" target="_blank" rel="noreferrer" className="text-brand-orange hover:underline">MTS-ESP</a> master, including while notes are held. Without one it plays 12 EDO at A4 = 440 Hz. It doesn't load Scala files itself, but a master such as MTS-ESP Mini does.
      </p>

      <p>
        With Scale snap, the upper modes of Plate, Membrane, Bell and Crystal move towards the nearest pitches of the master's scale, by 0 to 100%. The fundamental stays where it is. The idea is to let the partials of a note fall on pitches that other notes of the scale also use. The modes of these bodies are inharmonic, so without the snap they often land between the scale's pitches. String and Tube aren't affected. For more on tunings, see <a href="https://spacekidlabs.com/archive/tuning-systems" target="_blank" rel="noreferrer" className="text-brand-orange hover:underline">tuning systems</a> and the list of <a href="https://spacekidlabs.com/archive/microtonal-software" target="_blank" rel="noreferrer" className="text-brand-orange hover:underline">microtonal software</a>.
      </p>

      <h3 className="text-white font-display font-medium text-lg pt-2">Levels and limits</h3>

      <p>
        The factory sounds are matched to about −14 LUFS for single notes at velocity 0.8, averaged over three octaves. A peak limiter starts working at −6 dBFS and holds the output below −1 dBFS, with a release of 0.2 s. Chords can drive it hard: of the four-note chords I measured, the loudest would have peaked at +7.3 dBFS without it (Dust Cathedral). Turn Level down if you don't want it to act. Dust is quieter than the other exciters because its impulses are sparse.
      </p>

      <p>
        Projects made with 0.3.1 load with their settings, but they sound different, and some change a lot in level. Turn the volume down before opening one.
      </p>

      <p>
        Strike or sustain does less on Bow, Blow and Reed, because Energy doesn't affect them. The FM and wavefolding stages aren't fully band-limited, so high notes with a lot of either can alias. The formant and output filters are shared by all voices and follow the average of their modulation. There is no Audio Unit, so it doesn't load in Logic Pro or GarageBand, and there is no MPE or tempo sync. I tested 0.3.1 in Ableton Live as a VST3, and played a build of the 0.4.0 code there briefly. The CLAP has passed an automated check but hasn't been tried in a host.
      </p>

      <h3 className="text-white font-display font-medium text-lg pt-2">Sources</h3>

      <p>
        The banks of resonators follow the general technique described in Julius O. Smith's <a href="https://www.dsprelated.com/freebooks/pasp/Modal_Expansion.html" target="_blank" rel="noreferrer" className="text-brand-orange hover:underline">Physical Audio Signal Processing</a>. The <a href="https://faustlibraries.grame.fr/libs/physmodels/" target="_blank" rel="noreferrer" className="text-brand-orange hover:underline">Faust physical modelling library</a> was another reference. The plugin is written in Rust with <a href="https://github.com/robbert-vdh/nih-plug" target="_blank" rel="noreferrer" className="text-brand-orange hover:underline">NIH-plug</a> and <a href="https://github.com/emilk/egui" target="_blank" rel="noreferrer" className="text-brand-orange hover:underline">egui</a>. The <a href="https://github.com/SpacekidLabs/bird-synth" target="_blank" rel="noreferrer" className="text-brand-orange hover:underline">source code</a> is under GPL-3.0-or-later.
      </p>
    </div>
  );
}

/* Written in the /dev dashboard. Edit the text there; this line is what it reads:
@dev-source "BIRD is a free synthesizer plugin for macOS (VST3 and CLAP) that feeds an exciter, such as a pluck, a bow or a burst of grains, into two resonating bodies that are coupled to each other. The exciter supplies the energy and the bodies decide most of the pitch and timbre, as in other physical modelling instruments. Version 0.4.0 is out, and [its page](https://spacekidlabs.com/tools/bird) has the download and the install steps. This post is about how it works.\n\n## The exciter\n\nThere are eight exciters: Pluck, Bow, Blow, Hit, FM, Grains, Dust and Reed. Pluck and Hit are short. Bow, Blow and Reed keep driving the body for as long as the note is held. Grains and Dust are streams of small events, windowed bursts for Grains and random impulses for Dust, with a density from 0.5 to 80 Hz. The Energy control sets how much excitation continues after the attack for the exciters that don't sustain by themselves.\n\nVelocity also changes the timbre, without any routing: a harder note is brighter, has a shorter contact and is struck nearer the edge. Striking a note that is still ringing hits the same body again, so the new strike adds to what is there.\n\n## The bodies\n\nString and Tube are waveguides: a delay line whose length sets the pitch, with a low-pass filter and an all-pass filter in the loop. The low-pass makes high partials die away sooner. The all-pass delays frequencies by different amounts (dispersion), which moves the partials away from whole multiples of the fundamental. Both filters add phase of their own, which would pull the note out of tune, so the delay length is calculated to bring the phase around the whole loop to exactly one cycle at the fundamental.\n\nPlate, Membrane, Bell and Crystal are banks of twelve resonators, each with its own frequency and decay. They differ mainly in the frequency ratios of those twelve modes. The first four are:\n\n- **Plate:** 1, 1.47, 2.09, 2.56\n- **Membrane:** 1, 1.59, 2.14, 2.30\n- **Bell:** 1, 2.00, 2.41, 3.02\n- **Crystal:** 1, 1.414, 1.732, 2.236 (the square roots of 1, 2, 3 and 5)\n\nThese are designed spectra, and they aren't measurements of real objects. Structure moves the upper modes between plain harmonics at 0% and the ratios above at 100%. Scan chooses which group of upper modes is loudest. Each body can also crossfade into the next one in the list, with the fundamental kept in place.\n\n## Coupling\n\nEach body has its own model, tuning, decay, damping and dispersion. There are three ways to connect them. In parallel, the exciter drives both, and each also receives a little of the difference between them. In series, the exciter mainly drives A, and A drives B. In feedback, each body receives the other's output. The signals in the series and feedback connections go through a tanh, which limits how hard one body can drive the other.\n\n## Playing it\n\nThe front page shows the signal path from left to right, with three macros above it. They move the ordinary parameters, so a host records those.\n\n- **Strike or sustain** sets Energy and scales both decays, up to six times longer from one end to the other.\n- **Material** goes through all six bodies, with B keeping its distance from A.\n- **Movement** sets the amount of slow change and scales its rate, up to eight times faster from one end to the other.\n\nEverything else is on the Advanced page. There are 70 automatable parameters, and eight modulation routes per voice, each with a choice of nine sources and fifteen destinations. There are twelve voices and twelve factory sounds. Dice makes a random sound within set ranges, with locks for the exciter, bodies, motion and output.\n\nRelease works like a damper. When you let go of a key, the bodies are damped with the high partials going first. The longest setting, Ring out, leaves them undamped.\n\n## Tuning\n\nBIRD follows an [MTS-ESP](https://github.com/ODDSound/MTS-ESP) master, including while notes are held. Without one it plays 12 EDO at A4 = 440 Hz. It doesn't load Scala files itself, but a master such as MTS-ESP Mini does.\n\nWith Scale snap, the upper modes of Plate, Membrane, Bell and Crystal move towards the nearest pitches of the master's scale, by 0 to 100%. The fundamental stays where it is. The idea is to let the partials of a note fall on pitches that other notes of the scale also use. The modes of these bodies are inharmonic, so without the snap they often land between the scale's pitches. String and Tube aren't affected. For more on tunings, see [tuning systems](https://spacekidlabs.com/archive/tuning-systems) and the list of [microtonal software](https://spacekidlabs.com/archive/microtonal-software).\n\n## Levels and limits\n\nThe factory sounds are matched to about −14 LUFS for single notes at velocity 0.8, averaged over three octaves. A peak limiter starts working at −6 dBFS and holds the output below −1 dBFS, with a release of 0.2 s. Chords can drive it hard: of the four-note chords I measured, the loudest would have peaked at +7.3 dBFS without it (Dust Cathedral). Turn Level down if you don't want it to act. Dust is quieter than the other exciters because its impulses are sparse.\n\nProjects made with 0.3.1 load with their settings, but they sound different, and some change a lot in level. Turn the volume down before opening one.\n\nStrike or sustain does less on Bow, Blow and Reed, because Energy doesn't affect them. The FM and wavefolding stages aren't fully band-limited, so high notes with a lot of either can alias. The formant and output filters are shared by all voices and follow the average of their modulation. There is no Audio Unit, so it doesn't load in Logic Pro or GarageBand, and there is no MPE or tempo sync. I tested 0.3.1 in Ableton Live as a VST3, and played a build of the 0.4.0 code there briefly. The CLAP has passed an automated check but hasn't been tried in a host.\n\n## Sources\n\nThe banks of resonators follow the general technique described in Julius O. Smith's [Physical Audio Signal Processing](https://www.dsprelated.com/freebooks/pasp/Modal_Expansion.html). The [Faust physical modelling library](https://faustlibraries.grame.fr/libs/physmodels/) was another reference. The plugin is written in Rust with [NIH-plug](https://github.com/robbert-vdh/nih-plug) and [egui](https://github.com/emilk/egui). The [source code](https://github.com/SpacekidLabs/bird-synth) is under GPL-3.0-or-later."
*/
