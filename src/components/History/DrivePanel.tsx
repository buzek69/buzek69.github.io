import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  connectDrive, disconnectDrive, getDriveState, subscribeDrive, syncDriveFromClick, warmUpDrive,
} from '../../services/driveSyncService';
import { DRIVE_FILE_NAME } from '../../services/driveService';

/** "Google Drive sync" card on the History page. Hidden when no Google client ID is configured. */
export default function DrivePanel() {
  const drive = useSyncExternalStore(subscribeDrive, getDriveState);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(warmUpDrive, []);

  if (drive.status === 'unavailable') return null;

  // Each handler calls the Drive action synchronously (Google's popup needs the click).
  const act = (action: () => Promise<void>) => {
    setError(null);
    setBusy(true);
    action().catch((err: Error) => setError(err.message)).finally(() => setBusy(false));
  };

  return (
    <section className="card drive-panel">
      <h3>Google Drive sync</h3>
      {drive.status === 'off' && (
        <>
          <p className="small">
            Use the same workout history on your phone and your computer. Connect the same Google account on each device:
            your workouts are saved to <strong>{DRIVE_FILE_NAME}</strong> in <strong>your own</strong> Google Drive and merged on every device.
          </p>
          <p className="small muted">
            The app can only see the file it creates, nothing else in your Drive. Your data goes straight from your device to Google; there is no other server.
          </p>
          <button className="btn primary" disabled={busy} onClick={() => act(connectDrive)}>Connect Google Drive</button>
        </>
      )}
      {drive.status === 'on' && (
        <>
          <p className="small">
            {drive.syncing ? 'Syncing with Google Drive...'
              : drive.needsSignIn ? <>Connected. Google asks to confirm about once an hour: tap <strong>Sync now</strong> to sync again.</>
                : <>Synced with <strong>{DRIVE_FILE_NAME}</strong> in your Google Drive{drive.lastSync ? ` · last sync ${drive.lastSync}` : ''}.</>}
          </p>
          {drive.error && <p className="error-text small">{drive.error}</p>}
          <div className="row gap wrap">
            <button className={`btn ${drive.needsSignIn ? 'primary' : ''}`} disabled={busy || drive.syncing}
              onClick={() => act(syncDriveFromClick)}>Sync now</button>
            <button className="btn ghost" disabled={busy}
              onClick={() => { if (window.confirm('Stop syncing with Google Drive on this device? The file in Drive and the workouts here are kept.')) disconnectDrive(); }}>
              Disconnect
            </button>
          </div>
        </>
      )}
      {error && <p className="error-text small">{error}</p>}
    </section>
  );
}
