import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { initLinkedFile, loadWorkouts, syncLinkedFile, syncWithLocalFile } from './services/workoutStore';
import { retryLocalFile } from './services/localFileService';
import { requestPersistentStorage } from './services/storageService';
import { HOSTED } from './config';
import { initDrive, syncDrive } from './services/driveSyncService';

void loadWorkouts().then(syncWithLocalFile).then(initLinkedFile).then(initDrive);
void requestPersistentStorage();
// Pick up changes made in another tab, or written to the linked file by another device,
// when the app comes back to the foreground (phones fire visibilitychange rather than focus).
let lastForeground = 0;
const onForeground = () => {
  if (Date.now() - lastForeground < 2000) return; // focus + visibilitychange fire together
  lastForeground = Date.now();
  void loadWorkouts().then(syncLinkedFile).then(syncDrive);
  retryLocalFile();
};
window.addEventListener('focus', onForeground);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') onForeground();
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
