import { GOOGLE_CLIENT_ID } from '../config';

/**
 * Minimal Google Drive client for the optional sync. Everything runs in the browser:
 * Google Identity Services gives a short-lived (1 h) access token, and the Drive REST API
 * reads / writes ONE file the app created in the user's own Drive.
 *
 * Scope drive.file: the app can only see files it created itself, nothing else in the Drive.
 * Nothing goes through any server of ours; Google is contacted only after the user connects.
 */

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const GIS_SRC = 'https://accounts.google.com/gsi/client';
export const DRIVE_FILE_NAME = 'Bring Sally Up workouts.json';
const TOKEN_KEY = 'bsu.driveToken';
const FILE_KEY = 'bsu.driveFileId';

export const isDriveConfigured = (): boolean => GOOGLE_CLIENT_ID !== '';

// ---- Google Identity Services (loaded on demand) ----

interface TokenResponse { access_token?: string; expires_in?: number; error?: string; error_description?: string }
interface TokenClient { requestAccessToken(o?: { prompt?: string }): void }
interface Gis {
  accounts: {
    oauth2: {
      initTokenClient(o: {
        client_id: string;
        scope: string;
        callback: (r: TokenResponse) => void;
        error_callback?: (e: { type?: string; message?: string }) => void;
      }): TokenClient;
      revoke(token: string, done?: () => void): void;
    };
  };
}
declare global {
  interface Window { google?: Gis }
}

let gisPromise: Promise<Gis> | null = null;
let tokenClient: TokenClient | null = null;
let pending: { resolve: (t: string) => void; reject: (e: Error) => void } | null = null;

/** Load Google's sign-in script. Called ahead of time so a later click can open the popup synchronously. */
export function preloadGis(): Promise<Gis> {
  if (!isDriveConfigured()) return Promise.reject(new Error('Google Drive sync is not set up.'));
  if (!gisPromise) {
    gisPromise = new Promise<Gis>((resolve, reject) => {
      if (window.google?.accounts?.oauth2) return resolve(window.google);
      const s = document.createElement('script');
      s.src = GIS_SRC;
      s.async = true;
      s.onload = () => (window.google?.accounts?.oauth2 ? resolve(window.google) : reject(new Error('Google sign-in did not load.')));
      s.onerror = () => reject(new Error('Could not reach Google. Check your internet connection.'));
      document.head.appendChild(s);
    }).then((gis) => {
      tokenClient = gis.accounts.oauth2.initTokenClient({
        client_id: GOOGLE_CLIENT_ID,
        scope: SCOPE,
        callback: (r) => {
          const p = pending;
          pending = null;
          if (!p) return;
          if (r.error || !r.access_token) {
            p.reject(new Error(r.error_description || r.error || 'Google sign-in failed.'));
            return;
          }
          saveToken(r.access_token, r.expires_in ?? 3600);
          p.resolve(r.access_token);
        },
        error_callback: (e) => {
          const p = pending;
          pending = null;
          p?.reject(new Error(e.type === 'popup_closed' ? 'Google sign-in was closed.'
            : e.type === 'popup_failed_to_open' ? 'The Google sign-in window was blocked. Allow pop-ups for this site and try again.'
              : e.message || 'Google sign-in failed.'));
        },
      });
      return gis;
    });
    gisPromise.catch(() => {
      gisPromise = null;
    });
  }
  return gisPromise;
}

// ---- token cache (localStorage, so reopening the app within the hour needs no sign-in) ----

function saveToken(token: string, expiresInSec: number) {
  try {
    localStorage.setItem(TOKEN_KEY, JSON.stringify({ token, expiresAt: Date.now() + (expiresInSec - 120) * 1000 }));
  } catch {
    /* ignore */
  }
}

/** A still-valid access token, or null. Never opens anything. */
export function cachedToken(): string | null {
  try {
    const raw = localStorage.getItem(TOKEN_KEY);
    if (!raw) return null;
    const { token, expiresAt } = JSON.parse(raw) as { token: string; expiresAt: number };
    return typeof token === 'string' && Date.now() < expiresAt ? token : null;
  } catch {
    return null;
  }
}

export function forgetToken(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore */
  }
}

/**
 * Get a token, showing Google's popup if needed. MUST be called synchronously inside a
 * click handler (before any await), or browsers - especially Safari on iPhone - block the popup.
 * After the first consent the popup closes by itself.
 */
export function requestTokenFromClick(firstTime: boolean): Promise<string> {
  const t = cachedToken();
  if (t) return Promise.resolve(t);
  if (!tokenClient) {
    void preloadGis();
    return Promise.reject(new Error('Google sign-in is still loading. Try again in a moment.'));
  }
  pending?.reject(new Error('Superseded by a new sign-in.'));
  const p = new Promise<string>((resolve, reject) => {
    pending = { resolve, reject };
  });
  tokenClient.requestAccessToken({ prompt: firstTime ? 'consent' : '' });
  return p;
}

export function revokeAccess(): void {
  const t = cachedToken();
  forgetToken();
  if (t) window.google?.accounts.oauth2.revoke(t);
}

// ---- Drive REST ----

export class DriveAuthError extends Error {}

async function api(token: string, url: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` } });
  if (res.status === 401) {
    forgetToken();
    throw new DriveAuthError('Google sign-in expired.');
  }
  return res;
}

async function failed(res: Response, what: string): Promise<never> {
  let detail = '';
  try {
    detail = ((await res.json()) as { error?: { message?: string } }).error?.message ?? '';
  } catch {
    /* ignore */
  }
  throw new Error(`${what} failed (HTTP ${res.status}${detail ? `: ${detail}` : ''}).`);
}

export function storedFileId(): string | null {
  try {
    return localStorage.getItem(FILE_KEY);
  } catch {
    return null;
  }
}
export function setStoredFileId(id: string | null): void {
  try {
    if (id) localStorage.setItem(FILE_KEY, id);
    else localStorage.removeItem(FILE_KEY);
  } catch {
    /* ignore */
  }
}

/** Find the app's file in the user's Drive (only files this app created are visible). */
export async function findFile(token: string): Promise<string | null> {
  const q = encodeURIComponent(`name = '${DRIVE_FILE_NAME}' and trashed = false`);
  const res = await api(token, `https://www.googleapis.com/drive/v3/files?q=${q}&spaces=drive&orderBy=modifiedTime desc&fields=files(id)`);
  if (!res.ok) await failed(res, 'Looking for the workout file');
  const body = (await res.json()) as { files?: { id: string }[] };
  return body.files?.[0]?.id ?? null;
}

/** Download the file. Returns null if it no longer exists (deleted or trashed). */
export async function downloadFile(token: string, id: string): Promise<string | null> {
  const res = await api(token, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media`);
  if (res.status === 404) return null;
  if (!res.ok) await failed(res, 'Downloading the workout file');
  return res.text();
}

export async function createFile(token: string, content: string): Promise<string> {
  const boundary = 'bsu' + Math.random().toString(36).slice(2);
  const body = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify({ name: DRIVE_FILE_NAME, mimeType: 'application/json', description: 'Workout history synced by Bring Sally Up Trainer.' }),
    `--${boundary}`,
    'Content-Type: application/json',
    '',
    content,
    `--${boundary}--`,
    '',
  ].join('\r\n');
  const res = await api(token, 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
  if (!res.ok) await failed(res, 'Creating the workout file');
  return ((await res.json()) as { id: string }).id;
}

/** Overwrite the file. Returns false if it no longer exists. */
export async function updateFile(token: string, id: string, content: string): Promise<boolean> {
  const res = await api(token, `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(id)}?uploadType=media`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: content,
  });
  if (res.status === 404) return false;
  if (!res.ok) await failed(res, 'Saving the workout file');
  return true;
}
