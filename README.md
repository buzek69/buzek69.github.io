# Bring Sally Up Trainer

A web app for Bring Sally Up training: a synchronized trainer, progress graphs and a workout history.
There are no accounts of its own and no server of its own. The only outside service is the optional
[Google Drive sync](#google-drive-sync-phone--computer), which talks to the user's own Drive and nothing else.
It comes in two flavours from the same code:

- **Local version (Windows):** runs on your own computer, plays the MP3 from the app folder and saves every
  workout to `data\workouts.json`. Setup below.
- **Hosted version (any device, including phones):** a static site on GitHub Pages that friends can open in a browser
  and install to their home screen. Each person picks their own song file once, and their workouts stay in their own
  browser. See [Hosted version](#hosted-version-github-pages-and-phones).

## First-time setup (Windows)

1. Install **Node.js LTS** from https://nodejs.org (one time).
2. Copy your MP3 to `public\audio\bring-sally-up.mp3`.
3. Run **`start.bat --shortcuts`** once (from a terminal in the app folder). This creates two desktop shortcuts:
   - **Bring Sally Up Trainer** starts the app and opens your browser.
   - **Stop Bring Sally Up Trainer** stops the local server.

The first launch installs dependencies and builds the app (about a minute). Later launches are instant.

## Daily use

- **Start:** the desktop shortcut, or double-click `start.bat`. The app opens at http://localhost:5173.
- **Stop:** close the minimized "Bring Sally Up Trainer - server" window, or use the Stop shortcut (`start.bat --stop`).
  Stopping is always safe: every change is already written to `data\workouts.json` and to the browser.
- The server listens on `127.0.0.1` / `::1` only and is never reachable from other devices.
- After changing source code, run `start.bat --rebuild` (or `npm run build`).
  The MP3 and the timeline JSON are read live from `public/`, so replacing them does **not** need a rebuild.

## Trainer

| Control | Mouse | Keyboard |
|---|---|---|
| Start | START | Space |
| Pause / resume | PAUSE / RESUME | Space |
| Fail (end workout) | FAIL | Enter |

The page shows the song time as a big clock with the move instructions under it, and (before you start) your
**daily streak**: how many days in a row you've trained. Today without a workout yet doesn't break it until midnight.

Each round is song, then rest (default 60 s, adjustable on the page), then the next song, repeating until you press FAIL.
All song timing comes from the audio playback position, and rest countdowns use absolute deadlines, so nothing drifts.
After FAIL you review the result and choose **Save** or **Discard**. Nothing is saved automatically.
The review screen also asks (all optional) **How was it?**: how you felt (5 levels), how hard it was (1-10),
and hours of sleep, plus **Trained with**: tap the friends you trained with (or **+ Add friend**).
These can be edited later in History and feed the Insights.

### Records, challenges and streak rescue

- **Chasing your records:** during a workout a line under the clock shows the next time to beat (your last workout,
  your 30-day average, today's challenge, your record) and how much is left. Passing one pops up a message with a short
  chime and a buzz on phones; passing your record shows **NEW RECORD!** with confetti and turns the clock gold.
- **Daily challenge** (before you start, from your 3rd workout): beat your last workout, beat your average by 15 s,
  or get within 20 s of your record, and on Sundays beat the record itself. It is fixed for the day; 🏅 counts the
  challenges you've completed.
- **Streak rescue:** miss a single day after a streak of 2+ days and the streak isn't gone yet. The next day, reach your
  last training day's time + 15 s (at most your record) and the streak continues as if you hadn't missed it.
  Miss two days and it's over.
- **Result image:** on the save screen (and **📸 Image** on any workout in History) the app draws a picture with your time,
  record, streak, challenge and friends, over a mini graph or over a photo (**Take photo** / **Choose photo**).
  **Share / save to photos** on phones, **Download image** anywhere. The photo is only used for the image, not stored.

All of this is worked out from your saved workouts, so it needs no setup and syncs with them.

**Exercise time** = full length of every completed song + elapsed part of the final song. Rest never counts.

If the browser is refreshed or closed mid-workout, the Trainer offers to recover that session on the next visit.

### Train together

Work out with friends somewhere else, in step: tap **Train together** under the Trainer, type your name and
**Create a room**. Friends tap **Train together**, type the 4-character code and **Join**. Anyone in the room presses
**START FOR EVERYONE**: after a 5-second countdown the song starts on every phone at the same moment, rests line up,
and **PAUSE** / **RESUME** pause everyone. **FAIL** ends only your own workout; the others keep going. The room shows
each person's round and time. When you save, **Trained with** is already filled in with the people in the room.

Everyone needs their own song file (the app warns if the lengths differ). Rest length comes from whoever presses START.
If a phone blocks the song from starting by itself, the button shows **PLAY**: tap it to jump in at the right spot.
Rooms run on Google Firebase (Realtime Database, anonymous sign-in, free tier); only your name and live status
(round, exercise time) are shared, and only while you're in a room. The database rules are in `firebase/database.rules.json`
(paste them into the Firebase console, Realtime Database → Rules, after changing them).

## Movement timeline

The arrows (DOWN / HOLD DOWN / UP / HOLD UP) are driven by `public/data/bsu-timeline.json`:

```json
[
  { "time": 0.0,  "action": "DOWN" },
  { "time": 1.5,  "action": "HOLD_DOWN" },
  { "time": 12.3, "action": "UP" },
  { "time": 13.8, "action": "HOLD_UP" }
]
```

`time` is seconds from the start of the MP3. The timeline for the song is already recorded and ships with the app
(the in-app recorder was removed once it was done). To adjust it, edit the JSON by hand and reload the page.

## Progress & History

- **Progress:** a daily line graph (one node per day; multiple workouts on a day are summed). It has range presets,
  custom dates, prev/next navigation, zoom buttons and a drag-to-zoom brush. Days without workouts have no marker,
  and a day logged with 0:00 shows a hollow marker. Click a node for that day's workouts. The **Calendar** toggle shows
  a GitHub-style year grid (on phones, a month view with ‹ › to change month; tap a day for its workouts).
- **Friends:** History → *Friends, backup & song file* lists everyone you've trained with (rename or remove a name
  there; renaming updates every workout). Friends are stored on the workouts, so they sync with Google Drive.
- **Insights** (third tab on Progress): who you train with most and how you do with friends vs solo, reps done in total (counted from the movement timeline), week streak, your trend
  per week with a forecast of when you'll pass the next whole minute, a "your best workouts happen..." summary, and how
  rest days, time of day, weekday, feeling, sleep and effort relate to your result. Each comparison is against *your usual
  level at that time* (the mean of the 6 nearest workouts by date), so getting stronger over time doesn't bias it.
  It needs 4+ workouts.
- **History:** search, date and source filters, details, edit, delete and **+ Add workout** (manual entry).
  Durations accept `3:30` or seconds (`210`).

## Data, CSV and backups

- **Workout file:** every save, edit, delete and import is written automatically to **`data\workouts.json`** in the app
  folder (no picker, no permission prompts). It is plain JSON you can copy anywhere. Before the first write of each day
  the previous file is copied to `data\backups\workouts-YYYY-MM-DD.json`, and the last 30 daily copies are kept.
  Set the `BSU_DATA_DIR` environment variable to keep the file somewhere else (for example a synced folder).
- The browser's **IndexedDB** (for `http://localhost:5173`) is the working copy. On every start the app merges it with
  the workout file in both directions: if the browser's data was cleared, everything is restored from the file; if the
  browser has workouts the file lacks, the file is updated. When both have the same workout, the newer edit wins.
  A workout deleted while the server was not running can reappear from the file; just delete it again.
- The History page shows the latest 5 workouts (**Show all** for the rest; searching or filtering shows every match).
  Below it are **Google Drive sync** and a collapsed **Backup & song file** section, which shows the file path and
  last save time, or a warning if the server is unreachable.
- **Export CSV** saves everything. **Import CSV** merges and skips duplicates (same id, or same date, time, exercise time,
  songs and notes), so re-importing a backup is safe. Comma, semicolon (Excel in many European locales) and
  tab-separated files work. Dates may be `YYYY-MM-DD` or `D.M.YYYY`, and durations may be seconds or `m:ss`.

## Google Drive sync (phone + computer)

One history on every device, Android and iPhone included: on the History page, **Connect Google Drive** with the same
Google account on each device. The app keeps `Bring Sally Up workouts.json` in that person's own Drive and merges it
with each device:

- New and edited workouts go both ways (the newer edit wins). Deleted workouts are deleted everywhere.
- It syncs on start, when the app comes back to the foreground, about 1.5 s after every change, and on **Sync now**.
- Google's sign-in token lasts an hour. After that the panel says so, and the next **Sync now** or **Save workout**
  tap renews it (Google's window opens and closes by itself). Changes made meanwhile are kept and uploaded then.
- Permission is `drive.file`: the app can only see the file it created, nothing else in the Drive. Data goes straight
  from the browser to Google. Each friend connects their own Google account and has their own file.

**One-time setup (owner only):** the app needs a Google OAuth client ID.
1. https://console.cloud.google.com → create a project (any name).
2. **APIs & Services → Library**: enable **Google Drive API**.
3. **Google Auth Platform** (OAuth consent screen): app name, your email, audience **External**; under **Data access**
   add the scope `.../auth/drive.file`; then **Publish app** (with only this scope no Google review is needed).
4. **Clients → Create client → Web application**. Authorized JavaScript origins: `https://<your-user>.github.io`
   and `http://localhost:5173`. No redirect URIs.
5. Put the client ID in `src/config.ts` (`GOOGLE_CLIENT_ID`), commit and push. It is not a secret.

Until a client ID is set, the Drive card is hidden.

CSV columns: `id, date, start_time, exercise_time_sec, completed_songs, final_song_sec, session_duration_sec,
rest_duration_sec, source, notes, feeling, effort, sleep_hours, partners, exercise, created_at, updated_at`
(`feeling` 1-5, `effort` 1-10, `sleep_hours` 0-24, `partners` names separated by commas). Only `date` and `exercise_time_sec` are required on import.

## Hosted version (GitHub Pages and phones)

Every push to `master` builds the hosted version and publishes it with GitHub Actions
(`.github/workflows/pages.yml`). One-time setup: on GitHub open the repo's **Settings → Pages** and set
**Source** to **GitHub Actions**. The site then lives at `https://<your-user>.github.io/<repo>/`, or at `https://<your-user>.github.io/` if the repository is named `<your-user>.github.io` (this one is: **https://buzek69.github.io**).

How it differs from the local version:

- **No song is included.** The song is copyrighted, so the hosted build never contains audio (the build removes any
  file from `public/audio/`). On first use the Trainer asks the user to **Choose song file**. The file is stored in that
  browser (IndexedDB), so it is picked once per device, works offline and never leaves the device.
  Use the same recording the timeline was made for, or the arrows will be out of sync.
- **Workouts live in the browser.** There is no server and no `data\workouts.json`. To share them between devices
  use **Google Drive sync**; to back them up use **Export CSV** / **Import CSV**.
  Clearing the site's browser data deletes the browser copy.
- **Installable and offline.** It is a PWA: on Android use Chrome's **Install app** / **Add to Home screen**, on iPhone
  Safari's **Share → Add to Home Screen**. After the first visit it also works without a connection.
- **The screen stays on** during a workout (Screen Wake Lock), because a locked phone pauses timers and can block the
  next song. Keep the app in the foreground while training.

To change or remove the song later, use the **Song file** card on the History page (in the local version this also lets you
use a different file without copying it into `public\audio`).

To try the hosted build locally: `VITE_HOSTED=true npx vite build --outDir <folder>` and serve that folder.
Don't build it into `dist/`, which is what `start.bat` serves.

## Development

```bash
npm install
npm run dev     # Vite dev server on http://localhost:5173 (same origin, so same data)
npm test        # unit tests (timing math, CSV, timeline, daily aggregation)
npm run build   # production build into dist/ (local version)
npm start       # serve dist/ and open the browser
```

Files only the local version needs (its server and the shortcut script) are in `local/`; `start.bat` is its single
launcher (`--rebuild`, `--stop`, `--shortcuts`).

Structure: `src/services` holds the business logic (audio, workout engine, timeline, IndexedDB, CSV, file sync, stats),
`src/pages` and `src/components` hold the UI, and `src/types` holds the shared data model. Workouts carry an `exercise`
field (`"bsu"`) so other programs can be added later.
