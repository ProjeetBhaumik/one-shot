import { firstShot } from './seed.js';
import { rankShots } from './retrieval.js';
import { starterShots } from './starter-shots.js';

const builtInShots = [firstShot, ...starterShots];
const builtInIds = new Set(builtInShots.map(shot => shot.id));

/** @typedef {{id: string, title: string, description: string, category: string, content: string}} Shot */
const storageKey = 'one-shot.shots.v1';
const fields = ['title', 'description', 'category', 'content'];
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
let activeCategory = '';
let findingBest = false;
let currentShot;
let focusReturn;

/** @returns {Shot[]} */
function readLocalShots() {
  const saved = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
  if (!Array.isArray(saved)) throw new Error('Invalid Shot storage');
  return saved.filter(shot => shot && typeof shot.id === 'string' &&
    !builtInIds.has(shot.id) && fields.every(field => typeof shot[field] === 'string'));
}

function libraryShots() {
  try {
    return [...readLocalShots(), ...builtInShots];
  } catch {
    return builtInShots;
  }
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
  origin.textContent = 'Saved locally';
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
  const categoryOptions = [['', 'All Shots'], ...categories.map(category => [normalize(category), category])];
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

  const options = categories.map(category => Object.assign(document.createElement('option'), { value: category }));
  document.querySelector('#categories').replaceChildren(...options);
  document.querySelector('#count').textContent = results.length + (results.length === 1 ? ' Shot' : ' Shots');

  cards.replaceChildren(...results.map(makeCard));
  if (!results.length) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = 'No Shots match your search. ';
    const reset = document.createElement('button');
    reset.textContent = 'Clear filters';
    reset.addEventListener('click', () => {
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

for (const button of document.querySelectorAll('[data-publish]')) {
  button.addEventListener('click', () => {
    error.hidden = true;
    publish.showModal();
    form.elements.title.focus();
  });
}
for (const button of document.querySelectorAll('[data-close]')) {
  button.addEventListener('click', () => button.closest('dialog').close());
}
detail.addEventListener('close', () => {
  if (focusReturn?.isConnected) focusReturn.focus();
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
    id: crypto.randomUUID(),
    title: values.get('title').trim(),
    description: values.get('description').trim(),
    category: categoryList(libraryShots()).find(item => normalize(item) === normalize(category)) ?? category,
    content: values.get('content'),
  };
  try {
    localStorage.setItem(storageKey, JSON.stringify([shot, ...readLocalShots()]));
  } catch {
    error.textContent = 'This browser could not save your Shot. Your draft is still here.';
    error.hidden = false;
    return;
  }
  form.reset();
  publish.close();
  search.value = '';
  findingBest = false;
  activeCategory = '';
  render();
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
  if (event.key === storageKey || event.key === null) render();
});
document.addEventListener('keydown', event => {
  if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey ||
      detail.open || publish.open || event.target.closest?.('input, textarea, [contenteditable]')) return;
  event.preventDefault();
  search.focus();
});

render();
