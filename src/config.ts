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

/**
 * Firebase web config for "Train together" rooms (Realtime Database + anonymous sign-in).
 * Public by design: access is limited by firebase/database.rules.json. Project "sally-up".
 * The SDK is loaded only when the user opens Train together. Empty apiKey = the feature is hidden.
 */
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyDWW1_Dp1IEGEMRQQp_DFrrfTi9kHr1v1I',
  authDomain: 'sally-up.firebaseapp.com',
  databaseURL: 'https://sally-up-default-rtdb.europe-west1.firebasedatabase.app',
  projectId: 'sally-up',
  storageBucket: 'sally-up.firebasestorage.app',
  messagingSenderId: '43393091283',
  appId: '1:43393091283:web:a4111b782edbc5b085b626',
};
