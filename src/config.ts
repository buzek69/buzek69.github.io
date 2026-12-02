/**
 * Build flavour.
 *  - Local (default): served by local/server.mjs / Vite on localhost, with /api/workouts
 *    writing data/workouts.json and the MP3 read from public/audio/.
 *  - Hosted (VITE_HOSTED=true, used for GitHub Pages): a static site. No server API,
 *    no bundled MP3 (each user picks their own song file), installable as a PWA.
 */
export const HOSTED = import.meta.env.VITE_HOSTED === 'true';

/**
 * OAuth client ID (Google Cloud console, type "Web application") for the optional
 * Google Drive sync. It is public by design (it identifies the app, it is not a secret).
 * Allowed JavaScript origins must include https://buzek69.github.io and http://localhost:5173.
 * Google Cloud project "sally-up". Empty = the Drive sync option is hidden. VITE_GOOGLE_CLIENT_ID overrides it.
 */
export const GOOGLE_CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID
  || '43393091283-otg8vr6mn8v6n4kdq5uvo5tn0pliv3af.apps.googleusercontent.com';
