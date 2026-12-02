import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { loadWorkouts, syncWithLocalFile } from './services/workoutStore';
import { retryLocalFile } from './services/localFileService';
import { initFileSync } from './services/fileSyncService';
import { requestPersistentStorage } from './services/storageService';
import { HOSTED } from './config';

void loadWorkouts().then(syncWithLocalFile);
void initFileSync();
void requestPersistentStorage();
// Pick up changes made in another tab when this one regains focus.
window.addEventListener('focus', () => {
  void loadWorkouts();
  retryLocalFile();
});

// Hosted build only: offline support and "Add to Home Screen". The local version is
// always served by its own server, so it does not need (or risk stale) caching.
if (HOSTED && import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => { /* offline support is optional */ });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
