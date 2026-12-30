// Private prompts are stored locally. No network access or user accounts.
export const storageKey = 'one-shot.shots.v1'; // Keep existing saved prompts.
export const fields = ['title', 'description', 'category', 'content'];

export function validShot(shot, reserved = new Set()) {
  return shot && typeof shot.id === 'string' && shot.id.length > 0 &&
    !reserved.has(shot.id) && fields.every(field => typeof shot[field] === 'string');
}

// Keep only five previous saved versions. History travels only in explicit local backups.
export const historyLimit = 5;
const snapshot = shot => Object.fromEntries(fields.map(field => [field, shot[field]]));
const sameFields = (a,b) => fields.every(field => a[field] === b[field]);
export function shotHistory(shot) {
  if (!Array.isArray(shot?.history)) return [];
  return shot.history.filter(item => item && fields.every(field => typeof item[field] === 'string') &&
    typeof item.savedAt === 'string' && Number.isFinite(Date.parse(item.savedAt)))
    .slice(0,historyLimit).map(item=>({...snapshot(item),savedAt:item.savedAt}));
}
function cleanShot(shot) {
  const clean = {id:shot.id,...snapshot(shot)};
  const history = shotHistory(shot);
  return history.length ? {...clean,history} : clean;
}
export function samePrivateVersion(a,b) {
  return !!a && !!b && JSON.stringify(cleanShot(a)) === JSON.stringify(cleanShot(b));
}

export function readPrivate(storage, reserved = new Set()) {
  const saved = JSON.parse(storage.getItem(storageKey) ?? '[]');
  if (!Array.isArray(saved)) throw new Error('Invalid private library');
  const seen = new Set();
  return saved.filter(shot => {
    if (!validShot(shot, reserved) || seen.has(shot.id)) return false;
    seen.add(shot.id);
    return true;
  }).map(cleanShot);
}

export function writePrivate(storage, shots) {
  storage.setItem(storageKey, JSON.stringify(shots));
}

export function putPrivate(shots, shot, edit = false, now = new Date().toISOString()) {
  if (edit) {
    const previous = shots.find(item => item.id === shot.id);
    if (!previous) throw new Error('Shot no longer exists');
    if (sameFields(previous,shot)) return shots;
    const history = [{...snapshot(previous),savedAt:now},...shotHistory(previous)].slice(0,historyLimit);
    return shots.map(item => item.id === shot.id ? {...cleanShot({...shot,history})} : item);
  }
  if (shots.some(item => item.id === shot.id)) throw new Error('Duplicate Shot');
  return [{id:shot.id,...snapshot(shot)}, ...shots];
}
export function restorePrivate(shots,id,index,now = new Date().toISOString()) {
  const shot = shots.find(item=>item.id===id);
  const revision = shotHistory(shot)[index];
  if (!revision) throw new Error('Version no longer exists');
  return putPrivate(shots,{id,...snapshot(revision)},true,now);
}
export function clearPrivateHistory(shots,id) {
  if (!shots.some(item=>item.id===id)) throw new Error('Shot no longer exists');
  return shots.map(item=>item.id===id ? {id,...snapshot(item)} : item);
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
    added.push(cleanShot(shot));
  }
  return { shots: [...existing, ...added], added: added.length, skipped: backup.shots.length - added.length };
}
