import { useRef, useState } from 'react';
import { useLinkState, useLocalFileState, useWorkouts } from '../../hooks/useWorkouts';
import { csvToWorkouts, downloadText, workoutsToCsv } from '../../services/csvService';
import { importWorkouts } from '../../services/workoutStore';
import { linkCsvFile, reconnectCsvFile, unlinkCsvFile } from '../../services/fileSyncService';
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
            To keep a copy elsewhere or move them to another device, use <strong>Export CSV</strong> and <strong>Import CSV</strong>
            {link.status !== 'unsupported' ? <>, or link a CSV file below for automatic backups</> : null}.
            Clearing this site's browser data deletes them, so export a backup now and then.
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
        <h4>Linked CSV file <span className="muted small">(optional)</span></h4>
        {link.status === 'unsupported' && (
          <p className="small muted">Your browser does not support direct file access. Use Chrome or Edge for automatic CSV sync, or export manually.</p>
        )}
        {link.status === 'none' && (
          <>
            <p className="small muted">Pick a CSV file once. The app then rewrites it after every change, so you always have an up-to-date backup on disk.</p>
            <button className="btn" onClick={() => run(() => linkCsvFile(workouts))}>Link a CSV file...</button>
          </>
        )}
        {link.status === 'needs-permission' && (
          <>
            <p className="small">Linked to <strong>{link.name}</strong>. Click to allow writing to it again (the browser asks once per session).</p>
            <div className="row gap">
              <button className="btn primary" onClick={() => run(() => reconnectCsvFile(workouts))}>Reconnect</button>
              <button className="btn ghost" onClick={() => run(unlinkCsvFile)}>Unlink</button>
            </div>
          </>
        )}
        {link.status === 'linked' && (
          <>
            <p className="small">
              Syncing to <strong>{link.name}</strong>{link.lastWrite ? ` · last written ${link.lastWrite}` : ''}
            </p>
            {link.error && <p className="error-text small">{link.error}</p>}
            <button className="btn ghost" onClick={() => run(unlinkCsvFile)}>Unlink</button>
          </>
        )}
      </div>
    </section>
  );
}
