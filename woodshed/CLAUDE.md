# Woodshed

A web app that teaches one person to read music and play piano and guitar: staff drills, a playable piano and fretboard, and grading of real playing through MIDI and the microphone. ("Woodshedding" is musicians' slang for solo practice.) This folder is its own app. Every rule in the repo-root `CLAUDE.md` applies here too; read its Movie Night file names and Figma file as this app's own, listed below.

**Status:** plan awaiting approval. Nothing is scaffolded yet, so the commands, folders and files below describe what Phase 1 creates.

## Stack

Vite + React + TypeScript + Tailwind CSS v4, on the same versions as Riseset. Vite rather than Next.js because everything runs in the browser: there is no server, account or API. Deployed as a static site from its own Vercel project with root directory `woodshed/`.

Run from this folder:

- `npm install`
- `npm run dev`
- `npm test` (Vitest, single run)
- `npm run build` (type-check and bundle)

Coding standards: the repo-root `docs/CODING_STANDARDS.md` applies, reading `src/` as `woodshed/src/`. Its server, Supabase and household-store rules have nothing to act on here.

| Need | Choice | Why |
| --- | --- | --- |
| Notation | `vexflow`, imported from `vexflow/core` | Gives each note its own SVG group to colour, and draws TAB. The core entry is 191 KB gzipped against 791 KB for the default entry, which embeds its fonts |
| Music font | Bravura `.woff2`, self-hosted in `public/fonts/` | `vexflow/core` ships no font, and its loader defaults to a public CDN |
| Sound | Our own sampler and scheduler on Web Audio | Tone.js adds 61 KB gzipped for the small part we need |
| Piano samples | Salamander Grand Piano MP3s (30 files, 5 MB), self-hosted, loaded on demand | CC BY 3.0: the app must credit Alexander Holm |
| Persistence | IndexedDB through `idb` | Every answer is logged and queried, which outgrows `localStorage` |
| Shared state | React state and `useSyncExternalStore` | No state library |

## Architecture

```
src/
  music/       Theory: pitch, interval, key, scale, chord, tuning, fretboard. Pure.
  engine/      Exercise generation, grading, spaced repetition. Pure.
  audio/       The AudioContext, sampler, metronome and scheduler.
  input/       Note sources: MIDI, microphone, on-screen, computer keyboard.
  notation/    Turns a Score into SVG. The only importer of vexflow.
  data/        ProgressStore interface, its IndexedDB implementation, an in-memory fake.
  curriculum/  Lessons as typed data.
  hooks/       The bridge: the only place React meets audio/, input/ and data/.
  components/  Presentational. Props in, callbacks out.
  screens/     Compose hooks and components.
```

Imports run one way: `screens` → `hooks` → `audio`, `input`, `data` → `engine` → `music`. `components` may import `notation` and `music`; `curriculum` imports only `music` and `engine` types.

- **Hardware stays behind hooks.** `navigator.requestMIDIAccess`, `getUserMedia`, `AudioContext` and `indexedDB` are touched only in `audio/`, `input/` and `data/`. Those modules are plain TypeScript with no React. A component receives notes, levels and connection status as props, so it renders in a test or in Figma-comparison harnesses with no hardware.
- **One note event for every instrument.** Each source implements `NoteSource` and emits `NoteEvent { type: 'on' | 'off', midi, velocity, time, source }`. Grading reads only `NoteEvent`, so a new input needs no grading change.
- **Pure means deterministic.** `music/` and `engine/` take the clock and the random source as arguments and have no DOM access. Most tests belong here.
- **Pitches are spelled.** Notation, keys and chords use a spelled pitch (letter, accidental, octave), because F♯ and G♭ are different notes to a reader. Convert to a MIDI number only to play or grade.
- **Guitar is written an octave above where it sounds.** `music/` owns that conversion; `notation/` receives written pitch, and `input/` and `audio/` deal in sounding pitch.

## Audio, MIDI and microphone

- **One clock.** Musical time is `AudioContext.currentTime`. Schedule sound ahead on that clock with a short lookahead timer, and drive the beat light from the same schedule. `input/` converts MIDI timestamps (which use `performance.now()` time) before emitting an event.
- **Unlock on a tap.** Create or resume the `AudioContext` inside a user gesture; browsers start it suspended otherwise.
- **MIDI needs Chrome, Edge or Firefox.** Safari has no Web MIDI, and that includes every browser on iPhone and iPad. Detect the feature, explain it in the UI, and leave the on-screen piano usable.
- **MIDI and the microphone need HTTPS or `localhost`.** A phone opening the dev server by LAN address gets neither; use a Vercel preview.
- **Raw microphone signal.** Request it with `echoCancellation`, `noiseSuppression` and `autoGainControl` off, since voice processing distorts sustained notes. Run detection in an `AudioWorklet`.
- **The microphone hears the speakers.** While it is grading, silence reference notes and show the metronome visually, unless the user says they have headphones on.
- **YIN hears one note at a time.** Grade single notes with it. For chords, compare the spectrum's pitch classes with the chord the exercise expects and report which notes are missing.
- **Audio stays on the device.** Never record or upload it.

## UI

- Dark is the default theme. Tokens live in `src/styles.css` under Tailwind's `@theme`; use the utilities they generate, never literal or arbitrary colour values.
- Correct and wrong always carry a second cue besides green and red (an icon, shape or label).
- The practice view shows the exercise, the instrument, tempo and progress. Everything else waits until the exercise ends.
- VexFlow measures text through canvas, which jsdom lacks, so note positions are meaningless in unit tests. Test the Score passed to `notation/`, and check the drawing in headless Chromium.

## Figma

No file yet. Create it before the first UI PR and record its key here. The repo-root "Design first" rule applies to every screen.

## Roadmap

Each phase ships as sequential PRs. Get approval before starting the next phase. Out of scope throughout: accounts, cloud sync, importing scores, recording.

### Phase 1: Read and play

1. Scaffold the app, its CI job and the empty shell.
2. `music/` and `engine/`: spelled pitch, exercise generator, grading, answer scheduling.
3. `audio/` and the on-screen piano, playable by touch, mouse and computer keyboard.
4. `notation/`: treble, bass and grand staff, with notes marked correct, wrong or current.
5. Web MIDI input, with connection status and hot-plugging.
6. The sight-reading drill, untimed: it waits for the right note, tracks accuracy and streak, and logs every answer.
7. In-tempo mode: metronome, beat light, BPM control and timing grades.

**Done when** a plugged-in keyboard can play a generated exercise in either clef, each note is marked as it is played, and weak notes come back more often after a reload.

### Phase 2: Theory and piano

Drills for key signatures, intervals and rhythm; two-handed grand-staff reading; the piano chord and scale visualizer with roots, intervals and fingerings.

**Done when** all four drill types feed the same spaced repetition.

### Phase 3: Guitar

Fretboard with standard and custom tunings and a left-handed view; chord diagrams; CAGED and pentatonic shapes; TAB and standard notation that stay in step.

**Done when** changing the tuning or handedness updates every fretboard, diagram and TAB.

### Phase 4: Microphone

YIN pitch detection, a tuner, note grading, chord checking and latency calibration.

**Done when** the Phase 1 drill can be passed on an acoustic guitar.

### Phase 5: Learning path

Lessons that carry one idea across staff, piano and guitar; the dashboard with practice streak, XP and weak areas; progress export and import.

**Done when** the C major lesson runs from staff to piano to guitar and the dashboard reflects it.
