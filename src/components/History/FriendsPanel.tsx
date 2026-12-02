import { useState } from 'react';
import { useFriends } from '../../hooks/useFriends';
import { addFriend, MAX_NAME, removeFriend, renameFriend, sameName } from '../../services/friendsService';
import { formatDateLabel } from '../../utils/time';

/** Friends list (History, under the collapsed section): add, rename, remove. */
export default function FriendsPanel() {
  const friends = useFriends();
  const [editing, setEditing] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [newName, setNewName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const startEdit = (name: string) => { setEditing(name); setText(name); setError(null); };

  const saveEdit = async () => {
    if (!editing) return;
    const to = text.trim();
    if (!to || to === editing) { setEditing(null); return; }
    if (friends.some((f) => !sameName(f.name, editing) && sameName(f.name, to))
      && !window.confirm(`${to} is already on the list. Merge ${editing} into ${to}?`)) return;
    try {
      await renameFriend(editing, to);
      setEditing(null);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const remove = async (name: string, count: number) => {
    const msg = count
      ? `Remove ${name}? They will also be taken off ${count} workout${count === 1 ? '' : 's'} (the workouts stay).`
      : `Remove ${name} from your friends?`;
    if (!window.confirm(msg)) return;
    try {
      await removeFriend(name);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="friends-panel">
      <h3>Friends</h3>
      <p className="small muted">People you train with. Pick them under "Trained with" when you save a workout; Insights shows who you train with most.</p>
      {friends.length > 0 && (
        <ul className="friend-list">
          {friends.map((f) => (
            <li key={f.name}>
              {editing === f.name ? (
                <>
                  <input autoFocus value={text} maxLength={MAX_NAME} aria-label={`New name for ${f.name}`}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') void saveEdit(); if (e.key === 'Escape') setEditing(null); }} />
                  <button className="btn primary" onClick={() => void saveEdit()}>Save</button>
                  <button className="btn ghost" onClick={() => setEditing(null)}>Cancel</button>
                </>
              ) : (
                <>
                  <span className="friend-name">{f.name}</span>
                  <span className="muted small">
                    {f.count ? `${f.count} workout${f.count === 1 ? '' : 's'} · last ${formatDateLabel(f.last!)}` : 'no workouts yet'}
                  </span>
                  <span className="row gap-sm friend-actions">
                    <button className="btn ghost" onClick={() => startEdit(f.name)}>Rename</button>
                    <button className="btn ghost" onClick={() => void remove(f.name, f.count)}>Remove</button>
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="row gap-sm">
        <input value={newName} maxLength={MAX_NAME} placeholder="Friend's name" aria-label="New friend's name"
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && addFriend(newName)) setNewName(''); }} />
        <button className="btn" disabled={!newName.trim()} onClick={() => { if (addFriend(newName)) setNewName(''); }}>Add</button>
      </div>
      {error && <p className="error-text small">{error}</p>}
    </div>
  );
}
