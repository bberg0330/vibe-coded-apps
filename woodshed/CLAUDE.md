# Woodshed

A web app that teaches one person to read music and play guitar and piano: staff drills, a playable piano and fretboard, and grading of real playing through the microphone. ("Woodshedding" is musicians' slang for solo practice.) This folder is its own app. Every rule in the repo-root `CLAUDE.md` applies here too; read its Movie Night file names and Figma file as this app's own, listed below.

**Status:** plan approved 2026-12-31; Phase 1 is in progress. A folder or file named below that doesn't exist yet is one a later step creates.

## Who it is for

A complete beginner with no musical experience, who owns a guitar, plans to buy a piano, and mainly uses Safari. So:

- **Safari is the reference browser.** A feature that Safari lacks is an extra, never a step the learner must pass.
- **The microphone is the main input.** It works in Safari and hears a guitar today and any piano later.
- **Guitar first.** Lessons start on the guitar, with the on-screen piano showing the same notes.
- **Designed for a Mac or iPad at arm's length,** with hands on an instrument: large notation, few taps. It must also work on an iPhone.
- **Teach before testing.** Introduce each symbol, note or term in a short lesson before a drill uses it, and define every musical term where it first appears.

## Stack

Vite + React + TypeScript with plain CSS, on the same versions as Riseset, so all three apps share one toolchain. Lessons, audio and grading run in the browser; Supabase, reached through `api/`, keeps a copy of progress. Deployed from its own Vercel project with root directory `woodshed/`.

Run from this folder:

- `npm install`
- `npm run dev`
- `npm test` (Vitest, single run)
- `npm run build` (type-check and bundle)

Coding standards: the repo-root `docs/CODING_STANDARDS.md` applies, reading `src/`, `api/` and `supabase/` as `woodshed/`'s own. Its household-store rules (`applyRemoteOp`, `StoreOp`) have nothing to act on here.

| Need | Choice | Why |
| --- | --- | --- |
| Notation | `vexflow`, imported from `vexflow/core` | Gives each note its own SVG group to colour, and draws TAB. The core entry is 191 KB gzipped against 791 KB for the default entry, which embeds its fonts |
| Music font | Bravura `.woff2`, self-hosted in `public/fonts/` | `vexflow/core` ships no font, and its loader defaults to a public CDN |
| Sound | Our own sampler (`audio/sampler.ts`) and, from Phase 3, scheduler on Web Audio, behind an `Instrument` interface | A new instrument is a new set of samples. If we ever need effects or multi-track mixing, Tone.js (61 KB gzipped) can replace it inside `audio/` alone |
| Piano samples | Salamander Grand Piano MP3s in `public/sounds/piano/`: C2 to D♯6 (18 files, 3.6 MB), and only those the screen needs are loaded. More are in the npm package its `LICENSE.txt` names | CC BY 3.0: the app must credit Alexander Holm |
| Guitar samples | Acoustic guitar MP3s in `public/sounds/guitar/`: the six open strings (220 KB), for the tuner. Phase 2's chords need more notes | University of Iowa Musical Instrument Samples, free for any use without restrictions. Take them from Iowa's own site: the edited copies in the `tonejs-instrument-guitar-acoustic-mp3` npm package are labelled CC BY 3.0 |
| Pitch and chord detection | Our own YIN and chord matcher | Small, pure functions we can test against recordings |
| Progress on the device | IndexedDB through `idb` | Drills read and write it directly, so practice works offline and never waits on the network |
| Progress in the cloud | Supabase | A copy that survives Safari clearing the site's data and follows the learner to other devices |
| Shared state | React state and `useSyncExternalStore` | No state library |

## Architecture

```
src/
  music/       Theory: pitch, interval, key, scale, chord, tuning, fretboard. Pure.
  engine/      Tuning, exercise generation, grading, chord matching, spaced repetition. Pure.
  audio/       The AudioContext, samplers, metronome and scheduler.
  input/       Note sources: microphone, on-screen, computer keyboard, MIDI.
  notation/    Turns a Score into SVG. The only importer of vexflow.
  data/        ProgressStore interface, its IndexedDB implementation, an in-memory fake, and sync.
  curriculum/  Lessons as typed data.
  hooks/       The bridge: the only place React meets audio/, input/ and data/.
  components/  Presentational. Props in, callbacks out.
  screens/     Compose hooks and components.
```

Imports run one way: `screens` → `hooks` → `audio`, `input`, `data` → `engine` → `music`. `components` may import `notation` and `music`; `curriculum` imports only `music` and `engine` types.

- **Hardware stays behind hooks.** `navigator.requestMIDIAccess`, `getUserMedia`, `AudioContext` and `indexedDB` are touched only in `audio/`, `input/` and `data/`. Those modules are plain TypeScript with no React. A component receives notes, levels and connection status as props, so it renders in a test or in Figma-comparison harnesses with no hardware.
- **One note event for every instrument.** Each source implements `NoteSource` and emits `NoteEvent { type: 'on' | 'off', midi, velocity, time, source }`. A strum heard by the microphone is a `StrumEvent { chroma, time }`, where `chroma` is the strength of each of the 12 pitch classes. Grading reads only these two events, so a new input needs no grading change.
- **Pure means deterministic.** `music/` and `engine/` take the clock and the random source as arguments and have no DOM access. Most tests belong here.
- **Pitches are spelled.** Notation, keys and chords use a spelled pitch (letter, accidental, octave), because F♯ and G♭ are different notes to a reader. Convert to a MIDI number only to play or grade.
- **Guitar is written an octave above where it sounds.** `music/` owns that conversion; `notation/` receives written pitch, and `input/` and `audio/` deal in sounding pitch.

## Audio, MIDI and microphone

- **One clock.** Musical time is `AudioContext.currentTime`. Schedule sound ahead on that clock with a short lookahead timer, and drive the beat light from the same schedule. `input/` converts MIDI timestamps (which use `performance.now()` time) before emitting an event.
- **The sampler evens out its recordings.** It skips the silence before each note, plays only the louder of a recording's two microphones (mixed, some notes partly cancel) and sets every note to one loudness, so a new instrument needs only recordings, a list of them like `audio/piano.ts`, and its loudness. Check new ones by rendering them in an `OfflineAudioContext` in Chromium: start delay, loudness, tuning, and the peak of a full chord. The guitar plays twice as loud as the piano, which suits one string at a time, so check a strum before Phase 2 uses it. Iowa's guitar was 22 to 41 cents flat, so retune any more notes taken from it.
- **Unlock on a tap.** Create or resume the `AudioContext` inside a user gesture; browsers start it suspended otherwise. A screen that plays is opened by a tap that calls `wakeSound`, even when the turn screen comes first.
- **The piano plays with the iPhone on silent** (`audio/session.ts`), and only while it is open: that kind of audio session shuts out the microphone.
- **MIDI and the microphone need HTTPS or `localhost`.** A phone opening the dev server by LAN address gets neither; use a Vercel preview, which only branches named `<type>/woodshed-…` get.
- **Raw microphone signal.** Request it with `echoCancellation`, `noiseSuppression` and `autoGainControl` off, since voice processing distorts sustained notes. Safari turns echo cancellation on by default. Run detection in an `AudioWorklet`.
- **The microphone hears the speakers.** While it is grading, silence reference notes and show the metronome visually, unless the user says they have headphones on. On iPhone and iPad, playback can also get quieter while the microphone is open, so close it when an exercise ends.
- **Two listeners.** YIN names single notes. For chords, `engine/` compares the strum's chroma with chord templates, to check the chord an exercise asked for (and say which notes are missing) or to name what was played. Show the closest matches when the top two are near: in planning tests G7 was usually heard as G, because only one string plays its seventh.
- **Strings ring on.** Two notes at once read as a third, lower note nobody played, so `input/listener.ts` cancels the notes still ringing before it names a new one. Known limit: a note one octave, two octaves, or an octave and a fifth above a ringing note (low E to high E, for example) is heard as the ringing note plucked again. Keep those jumps out of single-note drills, or ask the learner to stop the string first. Low strings ringing together can also be misheard.
- **A finger coming off a string sounds the open string** (F lifted gives an E nobody plucked). The listener reports such a note with `wasPlucked: false`, and the drill ignores it when it is lower than the last note. Only lower ones, because a real pluck much softer than the last can be mistaken for a lift.
- **Test the listener on real recordings when its rules change.** Made-up plucks (`input/testSounds.ts`) run in CI but are kinder than a guitar. The notes used so far are the `tonejs-instrument-guitar-acoustic-mp3` npm package, mixed so that they overlap; keep recordings out of the repo. Include long waits after the last note: beginners take their time, and old strings are misheard then.
- **The tuner follows the listener, not the raw sound.** A `PitchReading` is only the newest note's pitch, with older strings cancelled; the raw pitch jumps to an overtone as a thick string fades. The tuner never says to tighten a string that is more than two semitones out without first asking whether it is the right one, because tightening the wrong string can snap it. A reading counts only after a new pluck, since older strings ring on; one that is exactly an overtone interval below the string asked for means a ringing string is drowning it out.
- **The app's own sound is always in tune.** Ignore the microphone while a reference note plays (`hooks/useTuner.ts`).
- **MIDI is an optional extra.** Safari has no Web MIDI, on Mac, iPhone or iPad; it needs Chrome, Edge or Firefox on a computer. Detect the feature and offer the microphone where it is missing.
- **Audio stays on the device.** Never record or upload it.

## Progress and sync

- **The device leads.** Every answer is saved to IndexedDB first and synced in the background. A failed sync retries later and never interrupts practice.
- **Answers are append-only.** Each has an id made on the device, so syncing is a union: sending one twice is harmless and two devices never conflict. Streaks, XP and weak notes are calculated from the answers, not synced.
- **Safari may delete the device copy.** It can clear a site's data after 7 days of Safari use without a visit. On opening with an empty store, restore from Supabase before offering a first lesson.
- **One learner, no sign-in.** The user is Woodshed's only user, so there are no accounts and no sign-in screen. The cloud copy still has to be closed to strangers: how is undecided until Phase 1 step 7, and needs the user's approval.
- **Supabase project:** undecided until Phase 1 step 7, the first step that needs one. Keep Woodshed out of Movie Night's project, because that is the app in daily use. Proposed: share Riseset's while both are in development. In a shared project, Woodshed's tables start with `woodshed_`, and its migrations touch nothing else.

## The drill

- **It waits for the right note, however many tries it takes.** `engine/drill.ts` holds the rules and `hooks/useDrill.ts` joins them to the clock and the store. A right note stays marked for 900 ms; playing the next one right sooner counts, so nobody has to wait, and a wrong one is ignored until then.
- **What counts as a miss:** a wrong note, the right letter in the wrong octave, and "Show me where". A missed note comes up more often next time.
- **Each answer is saved as its note is played right,** so stopping early loses nothing. If saving fails, practice goes on and the result says so.
- **One instrument is heard at a time.** The microphone screen also offers the on-screen piano, which plays the drill with the microphone off. With the guitar, the piano only shows which note was played.
- **The drill outlives the microphone.** If it drops out, the learner returns to the same note, on the guitar or the piano. It closes when the drill ends.
- **The piano stays put while it is played.** In the drill it has no Lower and Higher, so its keys (`PIANO_START` in `DrillParts.tsx`) must reach every note in the deck. The computer's keyboard plays from the C below the deck's lowest note, and covers an octave and a half.
- **Until there are lessons** (Phase 1 step 8), Home offers one drill of E, F and G. The finish button says "Done", and becomes "Back to lessons" then; "Show me where" does the teaching.

## UI

- **The look is a lamp-lit practice shed:** dark green felt, sheet music on spruce-coloured paper, and the marigold lamp colour (`accent/lamp`) for what to do next, so a screen has at most one button in it. Colour, spacing and type tokens live in `src/styles.css`.
- **Practice is landscape on a phone.** The tuner, lessons and drills run the music edge to edge, in 340px of height, because Safari's toolbars take the rest. Home works both ways.
- **Ask the learner to turn the phone; never trap them.** Safari can't lock or rotate the screen. Starting practice in portrait shows the turn screen, whose "Stay in portrait" button opens the portrait layouts.
- **Three layouts, two media queries.** Mac and iPad is the default; `(orientation: landscape) and (max-height: 500px)` is a phone held sideways, and `(orientation: portrait) and (max-width: 600px)` one held upright. Compact sizes come from these, not from a prop.
- **One instrument at a time on a phone.** The on-screen piano has its own layout and stays hidden while the guitar is being played.
- **The piano fits the screen: 15, 10 or 8 white keys**, always starting on a C, with Lower and Higher moving an octave. Sliding a finger plays each key it reaches, so nothing on the piano scrolls. Its keys are the exception to 44px tap targets: black ones are always narrower, and white ones are 43px on a 375px phone. `input/fingers.ts` decides when a note starts and ends; `Piano` only reports where each finger is.
- **The piano's staff stays put from note to note.** `Score.room` lists every note that may come, and the staff is laid out to fit them all. On a phone it shifts one staff space when the clef changes.
- Write UI copy in American English.
- Correct and wrong always carry a second cue besides green and red (an icon, shape or label).
- The practice view shows the exercise, the instrument, tempo and progress. Everything else waits until the exercise ends.
- **`notation/layout.ts` decides where things go; VexFlow only draws them there.** Its rules are in staff spaces, so they serve every size, and it returns plain numbers to unit-test. VexFlow measures text through canvas, which jsdom lacks, so check `notation/engrave.ts` in headless Chromium.
- **A staff is sized by CSS.** A screen gives `Staff` its height and may set `--staff-space`; music that doesn't fit shrinks. VexFlow and Bravura load with the first staff shown; if they can't, `onLoadFailed` is called, and showing a new `Staff` tries again.
- **A grand staff takes one note at a time, on either staff.** Each note names its staff, because middle C can be written on both. Go no lower than B3 on the treble staff and no higher than D4 on the bass: past that a note runs into the names lessons print between the staffs. Two hands at once comes in Phase 4; its screens are already designed.
- **The grand staff is twice as tall, so phones drop the on-screen piano for it.** Held sideways, the paper fills the screen below the top bar, which then carries the feedback (Figma's Feedback bar). "Show me where" shows the key instead.

## Figma

File `AyqatTUabGSfuEqwxhRQB1` (Woodshed — App Design, Framebridge workspace). The CSS tokens in `src/styles.css` mirror its variables by name (`paper/ink` becomes `--paper-ink`). The repo-root "Design first" rule applies to every screen.

- `01 Foundations`: Color (one mode, **Green felt**) and Layout variables, and text styles (Caprasimo for display, Instrument Sans for UI).
- `02 Components`: Button, Lesson Row, String Button, Feedback, Piano key, Piano. Button and Feedback have a Compact size: Feedback's is for every phone, Button's for a phone held sideways. Feedback bar is for a phone held sideways, in the piano drill and later the grand staff one; React has no `Detail` in it yet, which only the grand staff uses. Code Connect publishes from `figma.config.json` here.
- The staffs in the screens are hand-drawn stand-ins for what `Staff` draws: match their sizes, marks and spacing, not each note's exact pixel.
- `03 Screens`: iPad and Mac, iPhone landscape, iPhone portrait.
- `04 Flows`: the order of the first-notes screens.
- Screens named "once there are lessons" are Phase 1 step 8's; the ones beside them without that are what the app shows now. Fretboard and the drill's progress bar are drawn in the screens, not components.
- The app icon (`App icon` in `02 Components`) is drawn in `public/favicon.svg`. After changing it, render `favicon-32.png` from it, and `apple-touch-icon.png` (180px) without the rounded corners: iPhone rounds them itself, and older ones ignore SVG icons.

## Roadmap

Each phase ships as sequential PRs. Get approval before starting the next phase. Out of scope for these five phases: sharing with other people, and recording. A song library (stored in Supabase) is planned for after them.

### Phase 1: First notes

1. Scaffold the app, its CI job and the empty shell.
2. `music/` and `engine/`: spelled pitch, exercise generator, grading, answer scheduling.
3. Microphone input and a guitar tuner. First because it carries the most risk: try it on the learner's own guitar and device before building on it.
4. `notation/`: treble, bass and grand staff, with notes marked correct, wrong or current.
5. `audio/` and the on-screen piano, playable by touch, mouse and computer keyboard.
6. The sight-reading drill, untimed: it waits for the right note from the guitar or the on-screen piano, tracks accuracy and streak, and logs every answer.
7. Progress sync, without sign-in.
8. The first lessons: how the staff works, then notes introduced a few at a time, each followed by the drill.

**Done when** a beginner can open the app in Safari, tune the guitar, learn the first notes and pass a drill on it, and weak notes come back more often, even after Safari's data is cleared.

### Phase 2: Guitar

Fretboard with standard and custom tunings and a left-handed view; chord diagrams; the chord listener, which checks a requested chord and names a free strum; CAGED and pentatonic shapes; TAB and standard notation that stay in step.

**Done when** changing the tuning or handedness updates every fretboard, diagram and TAB, and the open chords are recognized on the learner's own guitar.

### Phase 3: Rhythm and theory

Metronome with beat light and BPM control; microphone latency calibration; in-tempo sight-reading with timing grades; drills for rhythm, key signatures and intervals.

**Done when** every drill type feeds the same spaced repetition.

### Phase 4: Piano

Chord and scale visualizer with roots, intervals and fingerings; two-handed grand-staff reading; grading a real piano by microphone; Web MIDI for browsers that have it.

**Done when** the Phase 1 drill can be passed on a real piano in Safari. Test MIDI once the learner owns a keyboard that has it.

### Phase 5: Learning path

Lessons that carry one idea across staff, guitar and piano; the dashboard with practice streak, XP and weak areas.

**Done when** the C major lesson runs from staff to guitar to piano and the dashboard reflects it.
