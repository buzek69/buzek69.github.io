# CLAUDE.md

Notes for AI assistants working on this repo. User-facing docs are in `README.md`; read it first.

## What this is

Bring Sally Up Trainer: a React 18 + TypeScript + Vite app (charts with Recharts).
It has three hash-routed pages (`#trainer`, `#progress`, `#history`, see `src/hooks/useHashRoute.ts`).
It has no accounts or server of its own and makes no external calls, with two opt-in exceptions: the Google Drive
sync, which loads Google's sign-in script and calls the Drive API only after the user taps Connect, and "Train together"
rooms (Firebase), whose SDK is loaded by dynamic import only when the user creates or joins a room. Keep it that way.

One codebase, two builds, switched by `HOSTED` in `src/config.ts` (env `VITE_HOSTED=true`):

- **Local** (default): the owner's Windows setup. `local/server.mjs` serves `dist/` on localhost, `/api/workouts`
  syncs `data/workouts.json`, and the song is `public/audio/bring-sally-up.mp3`.
- **Hosted**: a static site on GitHub Pages for the owner's friends and phones (`.github/workflows/pages.yml`).
  No server API (`localFileService` is a no-op), no bundled audio (each user picks a song file, stored as a Blob in
  IndexedDB by `audioService`), and a PWA (`public/manifest.webmanifest`, `public/sw.js`, registered in `main.tsx`
  only when hosted). Workouts live in that browser; sharing between devices is the Google Drive sync.

Any change must work in both. Use relative URLs (`data/...`, `api/...`, `vite.config.ts` has `base: './'`),
because the hosted site may live in a sub-folder (it is at the root of https://buzek69.github.io today, repo `buzek69/buzek69.github.io`).

## Commands

```bash
npm test           # vitest unit tests (src/services/core.test.ts)
npm run typecheck  # tsc -b
npm run build      # tsc -b && vite build -> dist/
npm run dev        # Vite dev server on http://localhost:5173
npm start          # node local/server.mjs --open (serves dist/)
```

Before finishing a code change, run `npm test` and `npm run typecheck`. The user runs the built app through `start.bat`,
which only builds when `dist/` is missing, so tell them to run `start.bat --rebuild` after source changes.
Files in `public/` (MP3, timeline JSON) are served live by `local/server.mjs` before `dist/` and need no rebuild.

To test the hosted build, build it somewhere other than `dist/` (which is the local build `start.bat` serves):
`VITE_HOSTED=true npx vite build --outDir <scratch>/site`, then serve `<scratch>` and open `/site/` (a sub-folder, to check relative URLs).
`node scripts/make-icons.mjs` regenerates the PWA icons in `public/icons/`.

## Layout

- `src/services/`: all business logic, no React.
  - `timerService.ts`: `WorkoutEngine`, the state machine `idle -> song -> rest -> song ... -> review -> idle`.
    `getEngine()` is a singleton; UI reads it through `useSyncExternalStore` (`hooks/useEngine.ts`).
  - `audioService.ts`: a single shared `<audio>` element (`getAudio()`). Its source is the user-picked file from
    IndexedDB if there is one, else the bundled MP3 (local) or status `missing` (hosted). Picker UI: `components/Trainer/SongPicker.tsx`.
  - `timelineService.ts`: parses `public/data/bsu-timeline.json` and answers "what movement is it at time t".
  - `workoutStore.ts`: in-memory cache of workouts backed by IndexedDB (`storageService.ts`). Every mutation goes
    DB -> cache -> listeners -> mirrored to `data/workouts.json` (`localFileService.ts`, local version only),
    then `onLocalChange` listeners (the Drive sync). Changes pulled from Drive come in via `applyRemoteChanges`, which
    does not notify those listeners (no sync loop). Deletions are recorded as tombstones (`storageService` meta `deletedWorkouts`).
    (An earlier "linked CSV file" feature was removed in favour of the Drive sync; old IndexedDB meta `linkedCsvHandle` is unused.)
  - Google Drive sync: `driveService.ts` (Google Identity Services token + Drive REST, scope `drive.file`, one file
    `Bring Sally Up workouts.json`), `syncMerge.ts` (pure two-way merge with tombstones, unit-tested),
    `driveSyncService.ts` (when to sync, state for `components/History/DrivePanel.tsx`). Client ID: `GOOGLE_CLIENT_ID`
    in `src/config.ts` (public; empty hides the feature). Google's popup must be opened synchronously inside a click
    handler (Safari blocks it otherwise), so `requestTokenFromClick` is called before any `await`.
  - Train together (Firebase, project `sally-up`, config `FIREBASE_CONFIG` in `src/config.ts`): `roomSchedule.ts` is the
    pure shared timeline (`targetAt(plan, serverNow)` -> countdown / song position / rest, group pause via `pausedAt`,
    `resumeAt`, `pausedTotal`; unit-tested). `roomService.ts` loads Firebase lazily, signs in anonymously, keeps
    `rooms/{CODE}` (rules: `firebase/database.rules.json`, must match any field you add), uses `.info/serverTimeOffset`
    for the clock, and every 250 ms calls `engine.syncTo(target, rest)`, which seeks only when drift > 0.25 s.
    FAIL is local; PAUSE goes to the room while following (`isFollowingRoom`). `audio.unlock()` runs in the Create/Join/Start
    click so iPhones allow the timed play(). `roomPartners(draft.id)` prefills "Trained with". UI: `components/Trainer/TrainTogether.tsx`.
  - `motivationService.ts`: pure and unit-tested. `dayStreak` (with streak rescue: one missed day is bridged when the
    next day reaches the previous day's best + 15 s, capped at the record, after a 2+ day run), `challengeFor(day)`
    (from workouts before that day, deterministic per date), `milestones` (what to beat live: last, 30-day average,
    challenge, record), `achievementsOf(workout)`. Nothing is stored: all derived from workouts.
    UI: `Trainer/RecordChase.tsx` (live chase and celebrations, sounds in `utils/chime.ts`, primed in the START/room clicks),
    the streak/challenge card in `TrainerPage.tsx`, `common/ResultImage.tsx` + `utils/resultCard.ts` (1080x1350 canvas
    card, optional photo that is never stored) on the review screen and in History.
  - `csvService.ts`: CSV import/export and `dedupeImport`. `statsService.ts`: daily aggregation for Progress.
  - `insightsService.ts`: pure analysis for the Progress "Insights" tab (`components/Progress/InsightsView.tsx`).
    Group comparisons use `residuals()` (time minus the mean of the 6 nearest workouts by date), never raw averages,
    so long-term progress doesn't masquerade as an effect. Reps = DOWN cues in the timeline up to the exercise time.
    `dayStreak()` drives the streak badge on the Trainer. (A "where you fail" analysis was removed at the user's request.)
- `src/pages/`, `src/components/`: UI. `src/types/`: shared model (`Workout`, `TimelineEvent`). `src/utils/time.ts`: date/duration helpers.
- `local/`: everything only the local version needs. `server.mjs`: static server plus `/api/workouts`;
  `--open` / `--stop` (PID in `local/.server.pid`). `create-shortcut.ps1`: desktop shortcuts.
  `start.bat` in the root is the single launcher (`--rebuild`, `--stop`, `--shortcuts`); keep the root uncluttered.
- `local/workoutFileApi.mjs`: the `/api/workouts` GET/PUT handler, shared by `local/server.mjs` and the Vite dev plugin in
  `vite.config.ts`, so dev and production use the same data file.

## Rules that matter

- **Timing never drifts.** Song time comes only from the audio element's `currentTime`/`ended`; rest uses absolute
  `performance.now()` deadlines. Don't replace these with accumulating `setInterval` counters.
- **Exercise time** = full length of every completed song + elapsed part of the final song. Rest and pauses never
  count (`computeExerciseTime`). `sessionDurationSec` is wall-clock and does include them.
- **Dates are local.** `Workout.date` is the local `YYYY-MM-DD`; never derive it from a UTC ISO string
  (use `toLocalDateKey`). Durations are always seconds.
- **Nothing saves automatically after a workout.** FAIL leads to the review screen, where the user chooses Save or Discard.
  An in-progress session is persisted to `localStorage` (`bsu.activeSession`) only for crash recovery.
- **Sync model:** IndexedDB is the working copy. On startup it merges both ways with `data/workouts.json`
  (`mergeWorkouts`, newer `updatedAt` wins). Writes to the file are atomic, with one backup per day in `data/backups/` (30 kept).
  The data dir can be moved with `BSU_DATA_DIR`.
- **CSV import must stay idempotent**: duplicates are skipped by id or by date + start time + exercise time + songs + notes.
  Accept comma/semicolon/tab, `YYYY-MM-DD` or `D.M.YYYY`, and seconds or `m:ss`. Keep `README.md`'s column list in sync.
- **Loopback only.** The server binds to localhost and PUT requests are rejected unless their `Origin` is the app's own localhost origin. Don't expose it to the network.
- **Optional workout extras**: `feeling` 1-5, `effort` 1-10, `sleepHours`. Entered on the
  review screen and in the edit form via `components/common/WorkoutExtras.tsx`; CSV columns `feeling, effort, sleep_hours`.
  Old workouts simply lack them; analysis must treat missing as unknown, not zero.
- **Training partners**: `partners?: string[]` (names) on the workout; CSV column `partners` (comma-separated).
  `friendsService.ts` derives the friend list from workouts plus names added on this device (localStorage `bsu.friends`);
  rename/remove rewrite the workouts (`updateWorkouts`). UI: `PartnerPicker` (save screen, edit form), `History/FriendsPanel`.
- **`exercise` field**: every workout carries `exercise: 'bsu'`. It exists so other programs can be added later;
  keep it when changing the model.
- Keyboard shortcuts (Space = start/pause, Enter = FAIL) are handled in the capture phase in `TrainerPage.tsx` and
  are ignored while typing in inputs.

## Data and privacy

`public/audio/*.mp3` (copyrighted), `data/` and `my-workouts.csv` hold the user's own audio and workout data and are
gitignored. Never commit them or send their contents anywhere. **The hosted build must never contain audio**:
the song is copyrighted and the site is public. `vite.config.ts` (`stripAudio`) deletes audio from hosted output;
don't remove that, and don't add any other way to ship or download the song. The movement timeline (`public/data/bsu-timeline.json`)
was recorded by the user; don't regenerate or overwrite it unless asked.

## Testing

Tests live in `src/services/core.test.ts` (time utils, exercise time, CSV, timeline, daily series, merge).
Add tests there for changes to pure logic. The engine and UI have no automated tests; check those in the running app.
