import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
// @ts-expect-error - plain JS module shared with server.mjs
import { handleWorkoutApi } from './workoutFileApi.mjs';

const PORT = 5173;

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

export default defineConfig({
  plugins: [react(), workoutFileApi()],
  server: { host: 'localhost', port: PORT, strictPort: true },
  preview: { host: 'localhost', port: PORT },
  build: { chunkSizeWarningLimit: 1000 },
  test: { environment: 'node' },
} as never);
