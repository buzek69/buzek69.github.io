import { useRef, useState } from 'react';
import { useLocalFileState, useWorkouts } from '../../hooks/useWorkouts';
import { csvToWorkouts, downloadText, workoutsToCsv } from '../../services/csvService';
import { importWorkouts } from '../../services/workoutStore';
import { todayKey } from '../../utils/time';

/** Backup: CSV export / import, plus (local version) where the workout file is. */
export default function DataPanel() {
  const { workouts } = useWorkouts();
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
      if (duplicates) parts.push(`skipped ${duplicates} already in your history`);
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

  return (
    <div className="data-panel">
      <h3>Backup</h3>
      <p className="small muted">
        Save all workouts to a CSV file (opens in Excel), or load workouts from one. Importing never creates duplicates.
      </p>
      <div className="row gap wrap">
        <button className="btn" onClick={exportCsv} disabled={workouts.length === 0}>Export CSV</button>
        <button className="btn" onClick={() => fileRef.current?.click()} disabled={busy}>{busy ? 'Importing...' : 'Import CSV'}</button>
        <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => onFile(e.target.files?.[0])} />
      </div>

      {report && (
        <div className={`banner ${report.kind === 'ok' ? 'ok' : 'warn'}`}>
          <div>
            {report.text}
            {report.details && report.details.length > 0 && <ul className="small">{report.details.map((d) => <li key={d}>{d}</li>)}</ul>}
          </div>
          <button className="btn ghost icon" onClick={() => setReport(null)} aria-label="Dismiss">✕</button>
        </div>
      )}

      {localFile.status === 'ok' && (
        <p className="small muted">
          This computer also saves every change to <code className="path">{localFile.path}</code>
          {localFile.lastWrite ? ` (last saved ${localFile.lastWrite})` : ''}, with daily copies in the <code>backups</code> folder.
        </p>
      )}
      {localFile.status === 'ok' && localFile.error && <p className="error-text small">{localFile.error}</p>}
      {localFile.status === 'unavailable' && (
        <p className="error-text small">
          Not saving to the workout file: the trainer server is not running ({localFile.error}). Start the app with start.bat.
        </p>
      )}
    </div>
  );
}
