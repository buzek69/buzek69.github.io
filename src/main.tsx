import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { loadWorkouts, syncWithLocalFile } from './services/workoutStore';
import { retryLocalFile } from './services/localFileService';
import { initFileSync } from './services/fileSyncService';
import { requestPersistentStorage } from './services/storageService';

void loadWorkouts().then(syncWithLocalFile);
void initFileSync();
void requestPersistentStorage();
// Pick up changes made in another tab when this one regains focus.
window.addEventListener('focus', () => {
  void loadWorkouts();
  retryLocalFile();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
