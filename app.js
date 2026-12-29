import { firstShot } from './seed.js';
import { rankShots } from './retrieval.js';
import { starterShots } from './starter-shots.js';
import { storageKey, fields, readPrivate, writePrivate, putPrivate, mergeBackup } from './private-store.js';

const builtInShots = [firstShot, ...starterShots];
const builtInIds = new Set(builtInShots.map(shot => shot.id));

/** @typedef {{id: string, title: string, description: string, category: string, content: string}} Shot */
const search = document.querySelector('#search');
const filters = document.querySelector('#filters');
const taskSearch = document.querySelector('#task-search');
const recommendation = document.querySelector('#recommendation');
const cards = document.querySelector('#shots');
const template = document.querySelector('#shot-template');
const detail = document.querySelector('#detail');
const publish = document.querySelector('#publish');
const form = document.querySelector('#publish-form');
const error = document.querySelector('#publish-error');
const copyStatus = document.querySelector('#copy-status');
const promptText = document.querySelector('#detail-content');
const privateTools = document.querySelector('#private-tools');
const privateStatus = document.querySelector('#private-status');
const discoverTab = document.querySelector('#discover-tab');
const privateTab = document.querySelector('#private-tab');
const saveCopy = document.querySelector('#save-copy');
const editShot = document.querySelector('#edit-shot');
const deleteShot = document.querySelector('#delete-shot');
let view = 'discover';
let editingId = null;
let activeCategory = '';
let findingBest = false;
let currentShot;
let focusReturn;

function readLocalShots() {
  return readPrivate(localStorage, builtInIds);
}

function libraryShots() {
  if (view === 'discover') return builtInShots;
  try {
    return readLocalShots();
  } catch {
    privateStatus.textContent = 'Private storage is unavailable. Your existing data has not been changed.';
    return [];
  }
}

function setView(next, focus = true) {
  view = next;
  activeCategory = '';
  findingBest = false;
  search.value = '';
  const personal = view === 'private';
  discoverTab.setAttribute('aria-pressed', String(!personal));
  privateTab.setAttribute('aria-pressed', String(personal));
  document.querySelector('#hero-title').textContent = personal ? 'My Shots' : 'What do you want to do?';
  document.querySelector('#hero-intro').textContent = personal
    ? 'Your own prompts, ready whenever you need them.'
    : 'Find a prompt for a task, or save one you’d use again.';
  document.querySelector('#library-title').textContent = personal ? 'Private library' : 'Browse Shots';
  search.placeholder = personal ? 'Search your private prompts' : 'e.g. Help me build a web app';
  privateTools.hidden = !personal;
  privateStatus.textContent = '';
  render();
  if (focus) (personal ? privateTab : discoverTab).focus();
}

const normalize = value => value.trim().toLowerCase();

function categoryList(shots) {
  const categories = new Map();
  for (const { category } of shots) categories.set(normalize(category), category);
  return [...categories.values()].sort((a, b) => a.localeCompare(b));
}

function makeCard(shot) {
  const card = template.content.cloneNode(true);
  card.querySelector('.chip').textContent = shot.category;
  const origin = card.querySelector('.origin');
  origin.textContent = 'Private';
  if (builtInIds.has(shot.id)) origin.textContent = 'Starter Shot';
  if (shot.id === firstShot.id) origin.textContent = 'Original Shot';
  card.querySelector('.shot-title').textContent = shot.title;
  card.querySelector('.shot-description').textContent = shot.description;
  const button = card.querySelector('button');
  button.setAttribute('aria-label', 'View Shot: ' + shot.title);
  button.addEventListener('click', () => openShot(shot, button));
  return card;
}

function render() {
  const shots = libraryShots();
  const categories = categoryList(shots);
  if (!categories.some(category => normalize(category) === activeCategory)) activeCategory = '';
  const words = findingBest ? [] : normalize(search.value).split(/\s+/).filter(Boolean);
  renderRecommendation(shots);

  const results = shots.filter(shot => {
    const haystack = normalize(fields.map(field => shot[field]).join(' '));
    return (!activeCategory || activeCategory === normalize(shot.category)) &&
      words.every(word => haystack.includes(word));
  });

  const focusedFilter = filters.contains(document.activeElement);
  filters.replaceChildren();
  const categoryOptions = [['', view === 'private' ? 'All my Shots' : 'All Shots'], ...categories.map(category => [normalize(category), category])];
  for (const [key, label] of categoryOptions) {
    const button = document.createElement('button');
    button.className = 'filter';
    button.textContent = label;
    button.setAttribute('aria-pressed', String(key === activeCategory));
    button.addEventListener('click', () => {
      activeCategory = key;
      render();
    });
    filters.append(button);
    if (focusedFilter && key === activeCategory) button.focus();
  }

  const options = categoryList([...builtInShots, ...shots]).map(category => Object.assign(document.createElement('option'), { value: category }));
  document.querySelector('#categories').replaceChildren(...options);
  document.querySelector('#count').textContent = results.length + (results.length === 1 ? ' Shot' : ' Shots');

  cards.replaceChildren(...results.map(makeCard));
  if (!results.length) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = view === 'private' && shots.length === 0
      ? 'Your private library is empty. ' : 'No Shots match your search. ';
    const reset = document.createElement('button');
    reset.textContent = view === 'private' && shots.length === 0 ? 'Create your first Shot' : 'Clear filters';
    reset.addEventListener('click', () => {
      if (view === 'private' && shots.length === 0) { openEditor(); return; }
      search.value = '';
      activeCategory = '';
      render();
      search.focus();
    });
    empty.append(reset);
    cards.append(empty);
  }
}

function renderRecommendation(shots) {
  recommendation.hidden = !findingBest;
  recommendation.replaceChildren();
  if (!findingBest) return;

  const [best] = rankShots(search.value, shots);
  const heading = document.createElement('h2');
  const evidence = document.createElement('p');
  evidence.setAttribute('role', 'status');
  heading.textContent = best ? 'Best match' : 'No clear match';
  evidence.textContent = best
    ? 'Matched task terms: ' + best.matches.join(', ') + '.'
    : 'Try a shorter task or browse the Shots below.';
  recommendation.append(heading, evidence);
  if (best) recommendation.append(makeCard(best.shot));
}

function openShot(shot, trigger) {
  currentShot = shot;
  focusReturn = trigger;
  copyStatus.textContent = '';
  document.querySelector('#detail-title').textContent = shot.title;
  document.querySelector('#detail-category').textContent = shot.category;
  document.querySelector('#detail-description').textContent = shot.description;
  promptText.textContent = shot.content;
  const personal = !builtInIds.has(shot.id);
  saveCopy.hidden = personal;
  editShot.hidden = !personal;
  deleteShot.hidden = !personal;
  detail.showModal();
  promptText.scrollTop = 0;
}

document.querySelector('#copy').addEventListener('click', async () => {
  const shot = currentShot;
  try {
    await navigator.clipboard.writeText(shot.content);
    if (currentShot === shot && detail.open) copyStatus.textContent = 'Copied to clipboard.';
  } catch {
    if (currentShot !== shot || !detail.open) return;
    const range = document.createRange();
    range.selectNodeContents(promptText);
    const selection = window.getSelection();
    promptText.focus();
    selection.removeAllRanges();
    selection.addRange(range);
    copyStatus.textContent = 'Prompt selected. Use your device’s Copy command.';
  }
});

function openEditor(source, edit = false) {
  editingId = edit ? source.id : null;
  form.reset();
  for (const field of fields) {
    form.elements[field].setCustomValidity('');
    if (source) form.elements[field].value = source[field];
  }
  error.hidden = true;
  document.querySelector('#publish-title').textContent = edit ? 'Edit private Shot' : 'New private Shot';
  if (detail.open) detail.close();
  publish.showModal();
  form.elements.title.focus();
}

discoverTab.addEventListener('click', () => setView('discover'));
privateTab.addEventListener('click', () => setView('private'));
for (const button of document.querySelectorAll('[data-new]')) {
  button.addEventListener('click', () => openEditor());
}

saveCopy.addEventListener('click', () => {
  if (currentShot && builtInIds.has(currentShot.id)) openEditor(currentShot);
});
editShot.addEventListener('click', () => {
  if (currentShot && !builtInIds.has(currentShot.id)) openEditor(currentShot, true);
});
deleteShot.addEventListener('click', () => {
  if (!currentShot || builtInIds.has(currentShot.id)) return;
  if (!window.confirm('Delete this private Shot from this browser? Export a backup first if you want to keep it.')) return;
  try {
    writePrivate(localStorage, readLocalShots().filter(shot => shot.id !== currentShot.id));
    detail.close();
    setView('private');
    privateStatus.textContent = 'Private Shot deleted.';
  } catch {
    copyStatus.textContent = 'Could not delete this Shot. Your data has not been changed.';
  }
});

document.querySelector('#export-private').addEventListener('click', () => {
  try {
    const shots = readLocalShots();
    const blob = new Blob([JSON.stringify({format: 'one-shot-private-v1', shots}, null, 2)], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'one-shot-private-backup.json';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    privateStatus.textContent = 'Backup downloaded. It contains your private prompt text; keep it somewhere safe.';
  } catch {
    privateStatus.textContent = 'Could not export the private library.';
  }
});
const backupFile = document.querySelector('#backup-file');
document.querySelector('#import-private').addEventListener('click', () => backupFile.click());
backupFile.addEventListener('change', async () => {
  const file = backupFile.files?.[0];
  if (!file) return;
  try {
    if (file.size > 5 * 1024 * 1024) throw new Error('Backup too large (5 MB limit)');
    const text = await file.text();
    const result = mergeBackup(readLocalShots(), text, builtInIds);
    writePrivate(localStorage, result.shots);
    setView('private');
    privateStatus.textContent = 'Imported ' + result.added + ' Shots; skipped ' + result.skipped + ' existing or reserved IDs.';
  } catch {
    privateStatus.textContent = 'Could not import this backup. Existing prompts have not been overwritten.';
  } finally {
    backupFile.value = '';
  }
});
for (const button of document.querySelectorAll('[data-close]')) {
  button.addEventListener('click', () => button.closest('dialog').close());
}
detail.addEventListener('close', () => {
  if (!publish.open && focusReturn?.isConnected) focusReturn.focus();
});

form.addEventListener('input', event => event.target.setCustomValidity(''));
form.addEventListener('submit', event => {
  event.preventDefault();
  const values = new FormData(form);
  for (const field of fields) {
    if (!values.get(field).trim()) {
      form.elements[field].setCustomValidity('Please fill in this field.');
      form.elements[field].reportValidity();
      return;
    }
  }
  const category = values.get('category').trim();
  const shot = {
    id: editingId ?? crypto.randomUUID(),
    title: values.get('title').trim(),
    description: values.get('description').trim(),
    category: categoryList([...builtInShots, ...libraryShots()]).find(item => normalize(item) === normalize(category)) ?? category,
    content: values.get('content'),
  };
  try {
    writePrivate(localStorage, putPrivate(readLocalShots(), shot, editingId !== null));
  } catch {
    error.textContent = 'This browser could not save your Shot. Your draft is still here.';
    error.hidden = false;
    return;
  }
  form.reset();
  editingId = null;
  publish.close();
  setView('private', false);
  document.querySelector('#library').scrollIntoView({ block: 'nearest' });
  openShot(shot, cards.querySelector('button'));
});

search.addEventListener('input', () => {
  findingBest = false;
  render();
});
taskSearch.addEventListener('submit', event => {
  event.preventDefault();
  if (!search.value.trim()) {
    search.focus();
    return;
  }
  findingBest = true;
  activeCategory = '';
  render();
});
window.addEventListener('storage', event => {
  if (view === 'private' && (event.key === storageKey || event.key === null)) render();
});
document.addEventListener('keydown', event => {
  if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey ||
      detail.open || publish.open || event.target.closest?.('input, textarea, [contenteditable]')) return;
  event.preventDefault();
  search.focus();
});

render();
