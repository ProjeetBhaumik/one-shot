// Private prompts are stored locally. No network access or user accounts.
export const storageKey = 'one-shot.shots.v1'; // Keep existing saved prompts.
export const fields = ['title', 'description', 'category', 'content'];

export function validShot(shot, reserved = new Set()) {
  return shot && typeof shot.id === 'string' && shot.id.length > 0 &&
    !reserved.has(shot.id) && fields.every(field => typeof shot[field] === 'string');
}

export function readPrivate(storage, reserved = new Set()) {
  const saved = JSON.parse(storage.getItem(storageKey) ?? '[]');
  if (!Array.isArray(saved)) throw new Error('Invalid private library');
  const seen = new Set();
  return saved.filter(shot => {
    if (!validShot(shot, reserved) || seen.has(shot.id)) return false;
    seen.add(shot.id);
    return true;
  });
}

export function writePrivate(storage, shots) {
  storage.setItem(storageKey, JSON.stringify(shots));
}

export function putPrivate(shots, shot, edit = false) {
  if (edit) {
    if (!shots.some(item => item.id === shot.id)) throw new Error('Shot no longer exists');
    return shots.map(item => item.id === shot.id ? shot : item);
  }
  if (shots.some(item => item.id === shot.id)) throw new Error('Duplicate Shot');
  return [shot, ...shots];
}

export function mergeBackup(existing, text, reserved = new Set()) {
  const backup = JSON.parse(text);
  if (!backup || backup.format !== 'one-shot-private-v1' || !Array.isArray(backup.shots) ||
      backup.shots.length > 1000) throw new Error('Invalid One Shot backup');
  if (backup.shots.some(shot => !validShot(shot) || fields.some(field => !shot[field].trim()))) {
    throw new Error('Invalid Shot in backup');
  }
  const ids = new Set([...reserved, ...existing.map(shot => shot.id)]);
  const added = [];
  for (const shot of backup.shots) {
    if (ids.has(shot.id)) continue;
    ids.add(shot.id);
    added.push({ id: shot.id, ...Object.fromEntries(fields.map(field => [field, shot[field]])) });
  }
  return { shots: [...existing, ...added], added: added.length, skipped: backup.shots.length - added.length };
}
