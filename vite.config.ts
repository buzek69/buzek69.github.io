import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
// @ts-expect-error - plain JS module shared with server.mjs
import { handleWorkoutApi } from './local/workoutFileApi.mjs';

const PORT = 5173;
/** VITE_HOSTED=true builds the static version for GitHub Pages (see src/config.ts). */
const HOSTED = process.env.VITE_HOSTED === 'true';

/** Serve /api/workouts in `npm run dev` too, so dev and production use the same data file. */
function workoutFileApi(): Plugin {
  const hosts = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`, `[::1]:${PORT}`]);
  return {
    name: 'bsu-workout-file-api',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!handleWorkoutApi(req, res, hosts)) next();
      });
    },
  };
}

/**
 * The hosted build must never contain audio: the song is copyrighted, so each user picks
 * their own file. public/ is copied into dist/ as-is, so remove any audio from the output.
 */
function stripAudio(): Plugin {
  let outDir = 'dist';
  return {
    name: 'bsu-strip-audio',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const dir = path.join(outDir, 'audio');
      if (!fs.existsSync(dir)) return;
      for (const f of fs.readdirSync(dir)) {
        if (/\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|webm)$/i.test(f)) fs.rmSync(path.join(dir, f));
      }
    },
  };
}

export default defineConfig({
  // Relative asset paths, so the same build works at / (local) and /<repo>/ (GitHub Pages).
  base: './',
  plugins: [react(), workoutFileApi(), ...(HOSTED ? [stripAudio()] : [])],
  server: { host: 'localhost', port: PORT, strictPort: true },
  preview: { host: 'localhost', port: PORT },
  build: { chunkSizeWarningLimit: 1000 },
  test: { environment: 'node' },
} as never);
