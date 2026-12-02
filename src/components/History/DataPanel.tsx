import { useRef, useState } from 'react';
import { useLinkState, useLocalFileState, useWorkouts } from '../../hooks/useWorkouts';
import { csvToWorkouts, downloadText, workoutsToCsv } from '../../services/csvService';
import { createLinkedFile, importWorkouts, openLinkedFile, reconnectLinkedFile, syncLinkedFile } from '../../services/workoutStore';
import { canCreateFile, canOpenFile, unlinkFile } from '../../services/fileSyncService';
import { HOSTED } from '../../config';
import { todayKey } from '../../utils/time';

/** CSV export / import (backup & restore) and the optional linked CSV file. */
export default function DataPanel() {
  const { workouts } = useWorkouts();
  const link = useLinkState();
  const localFile = useLocalFileState();
  const fileRef = useRef<HTMLInputElement>(null);
  const [report, setReport] = useState<{ kind: 'ok' | 'error'; text: string; details?: string[] } | null>(null);
  const [busy, setBusy] = useState(false);

  const exportCsv = () => {
    downloadText(`bsu-workouts-${todayKey()}.csv`, workoutsToCsv(workouts));
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setReport(null);
    try {
      const text = await file.text();
      const { workouts: parsed, errors } = csvToWorkouts(text);
      if (parsed.length === 0 && errors.length) {
        setReport({ kind: 'error', text: 'Nothing imported.', details: errors.slice(0, 10).map((e) => `Row ${e.row}: ${e.message}`) });
        return;
      }
      const { added, duplicates } = await importWorkouts(parsed);
      const parts = [`Imported ${added} workout${added === 1 ? '' : 's'}`];
      if (duplicates) parts.push(`skipped ${duplicates} duplicate${duplicates === 1 ? '' : 's'}`);
      if (errors.length) parts.push(`${errors.length} invalid row${errors.length === 1 ? '' : 's'} ignored`);
      setReport({
        kind: errors.length ? 'error' : 'ok',
        text: parts.join(', ') + '.',
        details: errors.slice(0, 10).map((e) => `Row ${e.row}: ${e.message}`),
      });
    } catch (err) {
      setReport({ kind: 'error', text: `Import failed: ${(err as Error).message}` });
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const run = async (fn: () => Promise<void>) => {
    setReport(null);
    try {
      await fn();
    } catch (err) {
      if ((err as Error).name !== 'AbortError') setReport({ kind: 'error', text: (err as Error).message });
    }
  };

  return (
    <section className="card data-panel">
      <h3>Backup &amp; CSV</h3>
      <div className="linked local-file">
        <h4>{localFile.status === 'hosted' ? 'Where your workouts are' : 'Workout file'}</h4>
        {localFile.status === 'hosted' && (
          <p className="small">
            Your workouts are stored only in this browser, on this device. Nobody else can see them.
            {link.status !== 'unsupported'
              ? <> To keep them in a file on your device too, use <strong>Workout file on this device</strong> below.</>
              : <> To keep a copy or move them to another device, use <strong>Export CSV</strong> and <strong>Import CSV</strong>.</>}
            {' '}Clearing this site's browser data deletes the browser copy.
          </p>
        )}
        {localFile.status === 'checking' && <p className="small muted">Connecting to the workout file...</p>}
        {localFile.status === 'ok' && (
          <>
            <p className="small">
              Every change is saved automatically to <code className="path">{localFile.path}</code>
              {localFile.lastWrite ? ` · last saved ${localFile.lastWrite}` : ''}
            </p>
            <p className="small muted">If the browser's data is ever cleared, your workouts are restored from this file on the next start. Daily copies are kept in the <code>backups</code> folder next to it.</p>
            {localFile.error && <p className="error-text small">{localFile.error}</p>}
          </>
        )}
        {localFile.status === 'unavailable' && (
          <p className="error-text small">
            Not saving to a file: the trainer server is not reachable ({localFile.error}). Start the app with start.bat or the desktop shortcut.
            Workouts are still kept in this browser.
          </p>
        )}
      </div>
      <div className="row gap wrap">
        <button className="btn" onClick={exportCsv} disabled={workouts.length === 0}>Export CSV</button>
        <button className="btn" onClick={() => fileRef.current?.click()} disabled={busy}>{busy ? 'Importing...' : 'Import CSV'}</button>
        <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => onFile(e.target.files?.[0])} />
      </div>
      <p className="small muted">
        Export saves every workout. Importing merges records: rows already in your history (same id, or same date, time, exercise time,
        songs and notes) are skipped, so importing the same backup twice is safe. Required columns: <code>date</code>, <code>exercise_time_sec</code>.
      </p>

      {report && (
        <div className={`banner ${report.kind === 'ok' ? 'ok' : 'warn'}`}>
          <div>
            {report.text}
            {report.details && report.details.length > 0 && <ul className="small">{report.details.map((d) => <li key={d}>{d}</li>)}</ul>}
          </div>
          <button className="btn ghost icon" onClick={() => setReport(null)} aria-label="Dismiss">✕</button>
        </div>
      )}

      <div className="linked">
        <h4>Workout file on this device <span className="muted small">(optional)</span></h4>
        {link.status === 'unsupported' && (
          <p className="small muted">
            This browser can't keep a file on your device updated{HOSTED ? ' (iPhone / Safari and Firefox can’t)' : ''}.
            Use Export CSV and Import CSV instead{HOSTED ? ', or open the app in Chrome on Android or on a computer' : ', or use Chrome or Edge'}.
          </p>
        )}
        {link.status === 'none' && (
          <>
            <p className="small muted">
              Keep your workouts in a CSV file you choose. The app reads it when it starts and saves to it after every change,
              so the file always has your full history. Opening a file that already has workouts merges them in; nothing is lost.
            </p>
            <div className="row gap wrap">
              {canOpenFile() && (
                <button className="btn" onClick={() => run(async () => {
                  const { added } = await openLinkedFile();
                  setReport({ kind: 'ok', text: added > 0 ? `File linked. Added ${added} workout${added === 1 ? '' : 's'} from it.` : 'File linked.' });
                })}>Open existing file...</button>
              )}
              {canCreateFile() && (
                <button className="btn" onClick={() => run(async () => {
                  await createLinkedFile();
                  setReport({ kind: 'ok', text: 'New file created. Your workouts are saved to it from now on.' });
                })}>Create new file...</button>
              )}
            </div>
          </>
        )}
        {link.status === 'needs-permission' && (
          <>
            <p className="small">Linked to <strong>{link.name}</strong>. Tap Reconnect to allow the app to use it again (the browser asks once per session).</p>
            <div className="row gap">
              <button className="btn primary" onClick={() => run(reconnectLinkedFile)}>Reconnect</button>
              <button className="btn ghost" onClick={() => run(unlinkFile)}>Unlink</button>
            </div>
          </>
        )}
        {link.status === 'linked' && (
          <>
            <p className="small">
              Synced with <strong>{link.name}</strong>
              {link.lastWrite ? ` · last saved ${link.lastWrite}` : link.lastRead ? ` · last read ${link.lastRead}` : ''}
            </p>
            {link.error && <p className="error-text small">{link.error}</p>}
            <div className="row gap">
              <button className="btn ghost" onClick={() => run(syncLinkedFile)}>Sync now</button>
              <button className="btn ghost" onClick={() => run(unlinkFile)}>Unlink</button>
            </div>
            <p className="small muted">Unlinking keeps the file and your workouts; the app just stops updating the file.</p>
          </>
        )}
      </div>
    </section>
  );
}
