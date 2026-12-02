import { useState } from 'react';
import { useFriends } from '../../hooks/useFriends';
import { addFriend, MAX_NAME, sameName } from '../../services/friendsService';

/**
 * "Trained with": tap friends to toggle them, or add a new name.
 * `value` is the selected names; none selected = solo.
 */
export default function PartnerPicker({ value, onChange }: { value: string[]; onChange: (next: string[]) => void }) {
  const friends = useFriends();
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');

  const has = (n: string) => value.some((v) => sameName(v, n));
  const toggle = (n: string) => onChange(has(n) ? value.filter((v) => !sameName(v, n)) : [...value, n]);

  const add = () => {
    const name = addFriend(text);
    setText('');
    setAdding(false);
    if (name && !has(name)) onChange([...value, name]);
  };

  // Selected names not (yet) in the list, e.g. while editing an imported workout.
  const names = [...friends.map((f) => f.name), ...value.filter((v) => !friends.some((f) => sameName(f.name, v)))];

  return (
    <div className="extras-group">
      <span className="extras-label">
        Trained with <em className="muted">· {value.length ? value.join(', ') : 'solo'}</em>
      </span>
      <div className="chips" role="group" aria-label="Trained with">
        {names.map((n) => (
          <button key={n} type="button" className={`chip ${has(n) ? 'on' : ''}`} aria-pressed={has(n)} onClick={() => toggle(n)}>
            {n}
          </button>
        ))}
        {adding ? (
          <span className="chip-add">
            <input autoFocus value={text} maxLength={MAX_NAME} placeholder="Friend's name" aria-label="Friend's name"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') { e.preventDefault(); add(); }
                if (e.key === 'Escape') { setAdding(false); setText(''); }
              }} />
            <button type="button" className="btn primary" onClick={add} disabled={!text.trim()}>Add</button>
          </span>
        ) : (
          <button type="button" className="chip add" onClick={() => setAdding(true)}>+ Add friend</button>
        )}
      </div>
    </div>
  );
}
