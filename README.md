# Bring Sally Up Trainer

A web app for Bring Sally Up training: a synchronized trainer, progress graphs and a workout history.
There are no accounts, no cloud and no external calls. It comes in two flavours from the same code:

- **Local version (Windows):** runs on your own computer, plays the MP3 from the app folder and saves every
  workout to `data\workouts.json`. Setup below.
- **Hosted version (any device, including phones):** a static site on GitHub Pages that friends can open in a browser
  and install to their home screen. Each person picks their own song file once, and their workouts stay in their own
  browser. See [Hosted version](#hosted-version-github-pages-and-phones).

## First-time setup (Windows)

1. Install **Node.js LTS** from https://nodejs.org (one time).
2. Copy your MP3 to `public\audio\bring-sally-up.mp3`.
3. Double-click **`create-shortcut.bat`**. This creates two desktop shortcuts:
   - **Bring Sally Up Trainer** starts the app and opens your browser.
   - **Stop Bring Sally Up Trainer** stops the local server.

The first launch installs dependencies and builds the app (about a minute). Later launches are instant.

## Daily use

- **Start:** the desktop shortcut, or double-click `start.bat`. The app opens at http://localhost:5173.
- **Stop:** close the minimized "Bring Sally Up Trainer - server" window, or run `stop.bat` / the Stop shortcut.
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

Each round is song, then rest (default 60 s, adjustable on the page), then the next song, repeating until you press FAIL.
All song timing comes from the audio playback position, and rest countdowns use absolute deadlines, so nothing drifts.
After FAIL you review the result, add notes, and choose **Save** or **Discard**. Nothing is saved automatically.

**Exercise time** = full length of every completed song + elapsed part of the final song. Rest never counts.

If the browser is refreshed or closed mid-workout, the Trainer offers to recover that session on the next visit.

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

`time` is seconds from the start of the MP3. The file ships **empty**, so the trainer shows a setup message instead of
wrong instructions. The easiest way to create it:

1. Trainer page, then **Timeline recorder**, then **Record**.
2. Tap `D` / `↓` on every "Bring Sally down" and `U` / `↑` on every "Bring Sally up" (`Backspace` undoes).
3. **Download bsu-timeline.json**, save it over `public/data/bsu-timeline.json`, then press **Reload timeline**.

"Movement time" sets how long each DOWN/UP lasts before switching to HOLD. "Reaction compensation" shifts taps
earlier to cancel out your reaction delay. You can fine-tune the JSON by hand afterwards.

## Progress & History

- **Progress:** a daily line graph (one node per day; multiple workouts on a day are summed). It has range presets,
  custom dates, prev/next navigation, zoom buttons and a drag-to-zoom brush. Days without workouts have no marker,
  and a day logged with 0:00 shows a hollow marker. Click a node for that day's workouts. The **Calendar** toggle shows
  a GitHub-style year grid.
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
- The Backup panel on the History page shows the file path and the last save time, or a warning if the server is unreachable.
- **Export CSV** saves everything. **Import CSV** merges and skips duplicates (same id, or same date, time, exercise time,
  songs and notes), so re-importing a backup is safe. Comma, semicolon (Excel in many European locales) and
  tab-separated files work. Dates may be `YYYY-MM-DD` or `D.M.YYYY`, and durations may be seconds or `m:ss`.
- **Linked CSV file** (Chrome / Edge): pick a file once and the app rewrites it after every change, giving you an
  automatic on-disk backup. After a browser restart, click **Reconnect** to re-grant access.

CSV columns: `id, date, start_time, exercise_time_sec, completed_songs, final_song_sec, session_duration_sec,
rest_duration_sec, source, notes, exercise, created_at, updated_at`. Only `date` and `exercise_time_sec` are required on import.

## Hosted version (GitHub Pages and phones)

Every push to `master` builds the hosted version and publishes it with GitHub Actions
(`.github/workflows/pages.yml`). One-time setup: on GitHub open the repo's **Settings → Pages** and set
**Source** to **GitHub Actions**. The site then lives at `https://<your-user>.github.io/<repo>/`.

How it differs from the local version:

- **No song is included.** The song is copyrighted, so the hosted build never contains audio (the build removes any
  file from `public/audio/`). On first use the Trainer asks the user to **Choose song file**. The file is stored in that
  browser (IndexedDB), so it is picked once per device, works offline and never leaves the device.
  Use the same recording the timeline was made for, or the arrows will be out of sync.
- **Workouts live in the browser only.** There is no server and no `data\workouts.json`. Use **Export CSV** /
  **Import CSV** to back up or move workouts between devices (and the linked CSV file in desktop Chrome / Edge).
  Clearing the site's browser data deletes them.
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

Structure: `src/services` holds the business logic (audio, workout engine, timeline, IndexedDB, CSV, file sync, stats),
`src/pages` and `src/components` hold the UI, and `src/types` holds the shared data model. Workouts carry an `exercise`
field (`"bsu"`) so other programs can be added later.
