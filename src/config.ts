/**
 * Build flavour.
 *  - Local (default): served by server.mjs / Vite on localhost, with /api/workouts
 *    writing data/workouts.json and the MP3 read from public/audio/.
 *  - Hosted (VITE_HOSTED=true, used for GitHub Pages): a static site. No server API,
 *    no bundled MP3 (each user picks their own song file), installable as a PWA.
 */
export const HOSTED = import.meta.env.VITE_HOSTED === 'true';
