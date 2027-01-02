import { firstShot } from './seed.js';
import { rankShots, splitSearchResults } from './retrieval.js';
import { discoverGroups, discoverCategory, discoverSearchExamples, createSearchPlaceholder } from './categories.js';
import { starterShots } from './starter-shots.js';
import {workflowFields,personalizePrompt,chatLaunch,assistantFor,featuredIds,flagshipIds,setupKey,workflowChecklist,workflowExample,workflowExampleRows,readWorkflowSetup,saveWorkflowSetup,careerContext,withCareerContext} from './shot-workflows.js';
import {workspaceKey,workspaceKind,readWorkspace,workspacePrompt,jobContextLimit} from './workspace.js';
import {initWorkspace} from './workspace-ui.js';
import {rememberWelcome} from './onboarding.js';
import { storageKey, fields, readPrivate, writePrivate, putPrivate, mergeBackup, shotHistory, restorePrivate, clearPrivateHistory, samePrivateVersion } from './private-store.js';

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
const communityTab = document.querySelector('#community-tab');
const communityTools = document.querySelector('#community-tools');
const communityStatus = document.querySelector('#community-status');
const submitCopy = document.querySelector('#submit-copy');
const shareShot = document.querySelector('#share-shot');
const withdrawShot = document.querySelector('#withdraw-shot');
const deleteSubmission = document.querySelector('#delete-submission');
const reportShot = document.querySelector('#report-shot');
const reportForm = document.querySelector('#report-form');
const submitPublic = document.querySelector('#submit-public');
const communityMaintenance = document.querySelector('#community-maintenance');
const publicMeta = document.querySelector('#detail-public-meta');
const accountDialog = document.querySelector('#account-dialog');
const privacyDialog = document.querySelector('#privacy-dialog');
const welcomeDialog = document.querySelector('#welcome-dialog');
const workspaceDialog = document.querySelector('#workspace-dialog');
const workspaceButton = document.querySelector('#workspace-button');
const welcomeButton = document.querySelector('#welcome-button');
let welcomeOpenedManually = false;
welcomeButton.addEventListener('click',()=>{welcomeOpenedManually=true;welcomeDialog.showModal();});
document.querySelector('#welcome-start').addEventListener('click',()=>welcomeDialog.close('start'));
welcomeDialog.addEventListener('close',()=>{
  try { rememberWelcome(localStorage); } catch { /* local storage unavailable */ }
  if(welcomeDialog.returnValue==='start') { if(view!=='discover')setView('discover',false); search.focus(); }
  else if(welcomeOpenedManually) welcomeButton.focus();
  else discoverTab.focus();
  welcomeDialog.returnValue='';welcomeOpenedManually=false;
});
document.querySelector('#privacy-button').addEventListener('click', () => privacyDialog.showModal());
const submissionDialog = document.querySelector('#submission-dialog');
const publicShotRecords = new WeakSet();
const ownedShotRecords = new WeakSet();
let communityShots = [];
let communitySort = 'trending';
let communityRequest = 0;
let submissionNotice = '';
let account = null;
let accountRequest = 0;
let communityEnabled = false;
let communitySubmissionsEnabled = false;
const saveCopy = document.querySelector('#save-copy');
const editShot = document.querySelector('#edit-shot');
const deleteShot = document.querySelector('#delete-shot');
let view = 'discover';
let editingId = null;
let editingSnapshot = null;
let activeCategory = discoverCategory(new URL(location.href).searchParams.get('category'), builtInShots)?.id ?? '';
let browseAll = false;
let findingBest = false;
let currentShot;
let focusReturn;

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const searchPlaceholder = createSearchPlaceholder(search, () =>
  document.hidden || document.activeElement === search || reducedMotion.matches ||
  detail.open || publish.open || accountDialog.open || submissionDialog.open || privacyDialog.open || welcomeDialog.open || workspaceDialog.open);
window.setInterval(() => searchPlaceholder.advance(), 5000);


function readLocalShots() {
  return readPrivate(localStorage, builtInIds);
}

function libraryShots() {
  if (view === 'discover') return [...builtInShots].sort((a,b)=>(featuredIds.includes(a.id)?featuredIds.indexOf(a.id):99)-(featuredIds.includes(b.id)?featuredIds.indexOf(b.id):99));
  if (view === 'community') return communityShots;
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
  browseAll = false;
  clearCategoryUrl();
  findingBest = false;
  search.value = '';
  const personal = view === 'private';
  const community = view === 'community';
  for (const [tab, name] of [[discoverTab, 'discover'], [privateTab, 'private'], [communityTab, 'community']]) {
    tab.setAttribute('aria-pressed', String(view === name));
  }
  document.querySelector('#hero-title').textContent = personal ? 'My Shots' : community ? 'Community' : 'Get more out of AI.';
  document.querySelector('#hero-intro').textContent = personal
    ? 'Your own prompts, ready whenever you need them.'
    : community ? 'Explore prompts shared by other people.'
    : 'Check a claim, plan a thoughtful gift or find your next job with a ready-to-use AI workflow. No account needed.';
  document.querySelector('#library-title').textContent = personal ? 'Private library' : community ? 'Public library' : 'Explore Shots';
  document.querySelector('#hero-how').hidden = personal || community;
  privateTools.hidden = !personal;
  communityTools.hidden = !community;
  privateStatus.textContent = '';
  if (!community) communityRequest++;
  if (community) {
    communityShots = [];
    loadCommunity();
  } else render();
  if (focus) (personal ? privateTab : community ? communityTab : discoverTab).focus();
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
  if (builtInIds.has(shot.id)) origin.textContent = 'One Shot library';
  if (shot.id === firstShot.id) origin.textContent = 'Original Shot';
  if (publicShotRecords.has(shot)) {
    if (!builtInIds.has(shot.id)) origin.textContent = 'By ' + shot.author;
    if (ownedShotRecords.has(shot)) origin.textContent = shotStatus(shot.status);
    else if (typeof shot.copyCount === 'number') origin.textContent += ' · ' + shot.copyCount + ' copies / 7 days';
  }
  card.querySelector('.shot-title').textContent = shot.title;
  card.querySelector('.shot-description').textContent = shot.description;
  const button = card.querySelector('button');
  button.setAttribute('aria-label', 'View Shot: ' + shot.title);
  button.addEventListener('click', () => openShot(shot, button, view === 'discover' ? search.value : ''));
  return card;
}

function clearCategoryUrl() {
  const url = new URL(location.href);
  if (url.searchParams.has('category')) {
    url.searchParams.delete('category');
    history.replaceState(null, '', url);
  }
}

function renderDiscovery(groups, selected, searching) {
  const home = view === 'discover' && !selected && !searching && !browseAll;
  const grid = document.querySelector('#category-grid');
  document.querySelector('#category-section').hidden = !home;
  grid.replaceChildren();
  document.querySelector('#editorial-heading').hidden = !home;
  document.querySelector('#category-navigation').hidden = view !== 'discover' || home;
  filters.hidden = view === 'discover';
  if (view !== 'discover') return false;
  document.querySelector('#library-title').textContent = searching ? 'Search results' : selected ? selected.name : browseAll ? 'All Shots' : 'Start with a task';
  for (const group of home ? groups : []) {
    const link = document.createElement('a');
    link.className = 'category-card';
    link.href = group.shots.length === 1 ? '?shot=' + encodeURIComponent(group.shots[0].id) : '?category=' + encodeURIComponent(group.id);
    const label = document.createElement('span');
    label.className = 'category-name';
    label.textContent = group.name;
    const description = document.createElement('span');
    description.className = 'category-description';
    description.textContent = group.description;
    const meta = document.createElement('span');
    meta.className = 'category-meta';
    meta.textContent = 'Explore →';
    link.append(label,description,meta);
    grid.append(link);
  }
  return home;
}
document.querySelector('#browse-all').addEventListener('click',()=>{
  browseAll = true;
  render();
  document.querySelector('#library-title').focus();
});
document.querySelector('#category-back').addEventListener('click',event=>{
  event.preventDefault();
  setView('discover',false);
  document.querySelector('#library-title').focus();
});

function render() {
  const shots = libraryShots();
  const categories = categoryList(shots);
  const groups = view === 'discover' ? discoverGroups(shots) : [];
  const selected = view === 'discover' ? discoverCategory(activeCategory, shots) : null;
  searchPlaceholder.setExamples(view === 'discover' ? discoverSearchExamples(shots, selected) :
    [view === 'private' ? 'Search your private prompts' : 'Search public Shots']);
  if (view !== 'discover' && !categories.some(category => normalize(category) === activeCategory)) activeCategory = '';
  const categoryMatches = view === 'discover' ? selected?.shots ?? shots : shots.filter(shot=>!activeCategory||activeCategory===normalize(shot.category));
  const words = normalize(search.value).split(/\s+/).filter(Boolean);
  const ranked = words.length ? rankShots(search.value,categoryMatches).map(r=>r.shot) : [];
  const exact = words.length ? categoryMatches.filter(shot=>words.every(word=>normalize(fields.map(field=>shot[field]).join(' ')).includes(word))) : categoryMatches;
  const results = words.length ? (ranked.length || view === 'discover' ? ranked : exact) : categoryMatches;
  const {recommended, remaining} = splitSearchResults(results, view === 'discover' && findingBest);
  renderRecommendation(recommended);
  cards.classList.toggle('discover-grid',view==='discover');
  renderActivity();renderCareerResume();
  const categoryHome = renderDiscovery(groups, selected, words.length > 0);
  document.querySelector('#library').hidden = !!recommended && remaining.length === 0;
  if (recommended && remaining.length) document.querySelector('#library-title').textContent = 'Other matching workflows';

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
  document.querySelector('#count').textContent = categoryHome ? '' : remaining.length + (remaining.length === 1 ? ' workflow' : ' workflows');

  const displayed = categoryHome ? shots.filter(shot=>featuredIds.includes(shot.id)) : remaining;
  cards.replaceChildren(...displayed.map(makeCard));
  if (!results.length) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = view === 'private' && shots.length === 0
      ? 'Your private library is empty. ' : view === 'community' && shots.length === 0
        ? 'No community Shots to show. ' : view === 'discover'
          ? 'We do not have a clear workflow for this task yet. Try a different search or browse the library. ' : 'No Shots match your search. ';
    const reset = document.createElement('button');
    reset.textContent = view === 'private' && shots.length === 0 ? 'Create your first Shot' : 'Clear filters';
    reset.addEventListener('click', () => {
      findingBest = false;
      if (view === 'private' && shots.length === 0) { openEditor(); return; }
      search.value = '';
      activeCategory = '';
      browseAll = false;
      clearCategoryUrl();
      render();
      search.focus();
    });
    empty.append(reset);
    cards.append(empty);
  }
}

function renderRecommendation(best) {
  recommendation.hidden = !best;
  recommendation.replaceChildren();
  if (!best) return;
  const heading = document.createElement('h2');
  heading.textContent = 'Suggested workflow';
  const evidence = document.createElement('p');
  evidence.textContent = 'Matched to your task. Review or personalise before opening.';
  recommendation.append(heading, evidence, makeCard(best));
}

function isPrivateShot(shot) {
  return !builtInIds.has(shot.id) && !publicShotRecords.has(shot);
}
function isPublishedShot(shot) {
  return publicShotRecords.has(shot) && (!ownedShotRecords.has(shot) || shot.status === 'published');
}
function shotStatus(status) {
  return ({pending: 'Pending moderation', published: 'Published', rejected: 'Not approved', withdrawn: 'Withdrawn'})[status] || 'Submission';
}

function openShot(shot, trigger, brief = '') {
  currentShot = shot;
  focusReturn = trigger;
  copyStatus.textContent = '';
  detail.scrollTop=0;
  document.querySelector('#detail-title').textContent = shot.title;
  document.querySelector('#detail-category').textContent = shot.category;
  document.querySelector('#detail-description').textContent = shot.description;
  promptText.value = shot.content;
  document.querySelector('#prompt-preview').open = false;
  lastPersonalized='';
  setupPersonalization(shot,brief);
  updateLaunch();
  updateFavorite();
  const personal = isPrivateShot(shot);
  saveCopy.hidden = personal;
  editShot.hidden = !personal;
  renderHistory(shot);
  deleteShot.hidden = !personal;
  submitCopy.hidden = !personal || !communitySubmissionsEnabled;
  const shared = isPublishedShot(shot);
  shareShot.hidden = !(shared || builtInIds.has(shot.id));
  withdrawShot.hidden = !ownedShotRecords.has(shot) || !['pending', 'published'].includes(shot.status);
  deleteSubmission.hidden = !ownedShotRecords.has(shot);
  reportShot.hidden = !(account && shared && !builtInIds.has(shot.id) && !ownedShotRecords.has(shot));
  reportForm.hidden = true;
  reportForm.reset();
  publicMeta.hidden = !publicShotRecords.has(shot);
  publicMeta.textContent = publicShotRecords.has(shot) ? (
    (ownedShotRecords.has(shot) ? shotStatus(shot.status) : 'By ' + shot.author)
    + (shot.reviewed ? ' · AI review' : '')
  ) : '';
  if (shared || builtInIds.has(shot.id)) setPublicUrl(shot.id);
  detail.showModal();
  promptText.scrollTop = 0;
}

// Browser-only interaction state. Store only curated IDs, not prompt contents.
const favoriteButton = document.querySelector('#favorite-shot');
const launchChat = document.querySelector('#launch-chat');
const launchNote = document.querySelector('#launch-note');
const assistantSelect = document.querySelector('#assistant-select');
const assistantKey = 'one-shot.assistant.v1';
try { const saved = localStorage.getItem(assistantKey); if ([...assistantSelect.options].some(o=>o.value===saved)) assistantSelect.value=saved; } catch { /* default */ }
assistantSelect.addEventListener('change',()=>{
  try { localStorage.setItem(assistantKey,assistantSelect.value); } catch { /* optional preference */ }
  updateLaunch();
});
const personalPanel = document.querySelector('#personalize-panel');
const personalFields = document.querySelector('#personalize-fields');
const taskBrief = document.querySelector('#task-brief');
const advancedDetails = document.querySelector('#personalize-advanced');
const applyDetailsButton = document.querySelector('#apply-details');
const setupControls = document.querySelector('#setup-controls');
const setupStatus = document.querySelector('#setup-status');
const forgetSetup = document.querySelector('#forget-setup');
const setupChecklist = document.querySelector('#workflow-checklist');
const careerOption=document.querySelector('#career-context-option');
const careerUse=document.querySelector('#career-context-use');
let activeCareerContext=null;
careerUse.addEventListener('change',detailsChanged);
function configureCareer(shot){
  activeCareerContext=null;careerUse.checked=false;
  if(builtInIds.has(shot.id)&&!publicShotRecords.has(shot)){
    try{activeCareerContext=careerContext(localStorage,shot.id);}catch{/* Optional local storage */}
  }
  careerOption.hidden=!activeCareerContext;
}
function localSetup(id){try{return readWorkflowSetup(localStorage,id);}catch{return null;}}
function changeSetup(remove=false){
  const id=currentShot?.id;
  if(!builtInIds.has(id)||!flagshipIds.includes(id))return;
  if(remove&&!window.confirm('Remove the saved setup from this browser? Your current answers stay in the form until you close it.'))return;
  const values=remove?[]:activeInputs.map(input=>input.value);
  if(!remove&&!values.some(value=>value.trim())){setupStatus.textContent='Enter at least one detail before saving.';return;}
  let saved=false;try{saved=saveWorkflowSetup(localStorage,id,values);}catch{/* storage unavailable */}
  if(!saved){setupStatus.textContent='Could not update the saved setup.';return;}
  forgetSetup.hidden=remove;
  document.querySelector('#saved-setup-summary').hidden=remove;
  setupStatus.textContent=remove?'Saved setup removed.':'Setup saved in this browser. Review it before your next run.';
}
document.querySelector('#save-setup').addEventListener('click',()=>changeSetup());
forgetSetup.addEventListener('click',()=>changeSetup(true));
let activeFields = [], activeInputs = [];
const activityKeys = { favorites: 'one-shot.favorites.v1', recent: 'one-shot.recent.v1' };
function activity(kind) {
  try {
    const data = JSON.parse(localStorage.getItem(activityKeys[kind]) || '[]');
    return Array.isArray(data) ? [...new Set(data.filter(id=>typeof id==='string'&&builtInIds.has(id)))].slice(0,20) : [];
  } catch { return []; }
}
function writeActivity(kind, ids) {
  try { localStorage.setItem(activityKeys[kind],JSON.stringify(ids.slice(0,20))); return true; }
  catch { return false; }
}
document.querySelector('#clear-recent').addEventListener('click',()=>{
  if(writeActivity('recent',[])) renderActivity();
  else document.querySelector('#activity-status').textContent='Could not clear recently used Shots.';
});
function renderActivity() {
  const panel=document.querySelector('#personal-activity');
  if(view!=='private' && !(view==='discover'&&!activeCategory&&!search.value.trim()&&!browseAll)){ panel.hidden=true; return; }
  for(const [kind, sectionId, listId] of [['favorites','favorites-section','favorite-list'],['recent','recent-section','recent-list']]){
    const items=activity(kind);
    const section=document.querySelector('#'+sectionId), list=document.querySelector('#'+listId);
    section.hidden=!items.length;
    list.replaceChildren(...items.map(id=>{
      const shot=builtInShots.find(item=>item.id===id);
      const button=document.createElement('button');
      button.type='button';button.className='activity-button';button.textContent=shot.title;
      button.addEventListener('click',()=>openShot(shot,button));return button;
    }));
  }
  const saved=flagshipIds.filter(id=>localSetup(id)&&builtInIds.has(id));
  document.querySelector('#saved-workflows-section').hidden=!saved.length;
  document.querySelector('#saved-workflow-list').replaceChildren(...saved.map(id=>{
    const shot=builtInShots.find(item=>item.id===id);
    const button=document.createElement('button');button.type='button';button.className='activity-button';button.textContent=shot.title;
    button.addEventListener('click',()=>openShot(shot,button));return button;
  }));
  panel.hidden=!saved.length&&activity('favorites').length===0&&activity('recent').length===0;
}
function updateFavorite(){
  favoriteButton.hidden=!currentShot||!builtInIds.has(currentShot.id);
  const saved=!!currentShot&&activity('favorites').includes(currentShot.id);
  favoriteButton.textContent=saved?'Remove favourite':'Save favourite';
  favoriteButton.setAttribute('aria-pressed',String(saved));
}
favoriteButton.addEventListener('click',()=>{
  if(!currentShot||!builtInIds.has(currentShot.id))return;
  const ids=activity('favorites'),id=currentShot.id;
  if(!writeActivity('favorites',ids.includes(id)?ids.filter(x=>x!==id):[id,...ids])){
    launchNote.textContent='Local storage is unavailable. Favourite not saved.';return;
  }
  updateFavorite();
});
function recordUse(shot){
  if(!shot||!builtInIds.has(shot.id))return;
  writeActivity('recent',[shot.id,...activity('recent').filter(id=>id!==shot.id)]);
}
const workspaceOptions=document.querySelector('#workspace-run-options');
const workspaceFormat=document.querySelector('#workspace-export-results');
const workspaceTracker=document.querySelector('#workspace-include-tracker');
const workspaceContextNote=document.querySelector('#workspace-context-note');
let activeTracker=[];
function currentWorkspaceKind(shot=currentShot){
  return shot&&builtInIds.has(shot.id)&&!publicShotRecords.has(shot)?workspaceKind(shot.id):null;
}
function preparedPrompt(shot){
  const base=personalizePrompt(shot.content,activeFields,activeInputs.map(input=>input.value),activeFields.length?taskBrief.value:'');
  return workspacePrompt(withCareerContext(base,careerUse.checked?activeCareerContext:null),currentWorkspaceKind(shot),{format:workspaceFormat.checked,tracker:workspaceTracker.checked?activeTracker:[]});
}
function workspaceNote(){
  const kind=currentWorkspaceKind();
  const returnPanel=document.querySelector('#workspace-return');if(returnPanel)returnPanel.hidden=!kind;
  workspaceContextNote.textContent=(workspaceFormat.checked?'After using your AI, return here and paste its answer to save results. ':'')+
    (kind==='jobs'?(workspaceTracker.checked?'Including '+Math.min(activeTracker.length,jobContextLimit)+' of '+activeTracker.length+' tracked jobs (applications and outcomes first). ':'Tracker context is off. ')+
      'If selected, role, company, location, reference and status enter the prompt. Notes, salary and links are excluded. Review before pasting into your AI.':'Review AI results and verify sources before acting.');
}
function refreshPreparedPrompt(){
  lastPersonalized=preparedPrompt(currentShot);promptText.value=lastPersonalized;updateLaunch();workspaceNote();
}
function configureWorkspace(shot){
  const kind=currentWorkspaceKind(shot);
  activeTracker=[];workspaceFormat.checked=false;workspaceTracker.checked=false;
  workspaceOptions.hidden=!kind;
  const returnPanel=document.querySelector('#workspace-return');if(returnPanel)returnPanel.hidden=!kind;
  document.querySelector('#workspace-tracker-option').hidden=kind!=='jobs';
  if(kind)workspaceNote();
}
for(const control of [workspaceFormat,workspaceTracker]){
  control.addEventListener('change',()=>{
    if(!currentWorkspaceKind())return;
    if(promptText.value!==currentShot.content&&promptText.value!==lastPersonalized&&!window.confirm('Replace your manual prompt edits to update these options?')){control.checked=!control.checked;return;}
    if(control===workspaceTracker){
      try{activeTracker=control.checked?readWorkspace(localStorage).filter(record=>record.kind==='jobs'):[];}
      catch{control.checked=false;activeTracker=[];refreshPreparedPrompt();workspaceContextNote.textContent='Workspace storage is unavailable. No tracker context was included.';return;}
    }
    refreshPreparedPrompt();
  });
}
function runWorkspaceWorkflow(id,brief='',{includeTracker=false,trigger=workspaceButton}={}){
  const shot=builtInShots.find(record=>record.id===id);
  if(!shot)return;
  if(detail.open){
    if(currentShot?.id===id&&!brief){
      if(!includeTracker)return;
      if(promptText.value!==currentShot.content&&promptText.value!==lastPersonalized&&!window.confirm('Replace your manual prompt edits to include tracked jobs?'))return;
    }else{
      if(promptText.value!==currentShot?.content&&!window.confirm('Leave the current prompt and open this workflow?'))return;
      detail.close();
    }
  }
  if(!detail.open)openShot(shot,trigger,brief);
  if(!brief&&currentWorkspaceKind(shot)){
    workspaceFormat.checked=true;
    let storageError=false;
    if(includeTracker&&currentWorkspaceKind(shot)==='jobs'){
      try{activeTracker=readWorkspace(localStorage).filter(record=>record.kind==='jobs');workspaceTracker.checked=activeTracker.length>0;}
      catch{storageError=true;activeTracker=[];workspaceTracker.checked=false;}
    }
    refreshPreparedPrompt();
    if(storageError)workspaceContextNote.textContent='Workspace storage is unavailable. No tracker context was included.';
  }
}
const workspaceUi=initWorkspace({runWorkflow:runWorkspaceWorkflow});
function renderCareerResume(){
  const panel=document.querySelector('#career-resume');
  if(!panel)return; // Compatibility with HTML cached before this panel existed.
  if(view!=='discover'||activeCategory||search.value.trim()||browseAll){panel.hidden=true;return;}
  let jobs=0;
  try{jobs=readWorkspace(localStorage).filter(record=>record.kind==='jobs').length;}catch{/* unavailable storage */}
  const saved=!!localSetup('job-search-agent');
  panel.hidden=!saved&&!jobs;
  const run=document.querySelector('#career-resume-run');
  run.textContent=jobs?'Find new jobs using tracker':'Resume job search';
  run.dataset.includeTracker=String(jobs>0);
  document.querySelector('#career-resume-summary').textContent=[saved?'Saved search preferences':null,jobs?jobs+' tracked job'+(jobs===1?'':'s'):null,jobs?'Review tracker context before sending to AI':null].filter(Boolean).join(' · ');
}
document.querySelector('#career-resume-run')?.addEventListener('click',event=>{
  const trigger=event.currentTarget;
  const includeTracker=trigger.dataset.includeTracker==='true';
  runWorkspaceWorkflow('job-search-agent','',{includeTracker,trigger});
});
document.querySelector('#career-resume-open')?.addEventListener('click',()=>workspaceUi.open('jobs'));
workspaceDialog.addEventListener('close',renderCareerResume);
workspaceButton.addEventListener('click',()=>workspaceUi.open());
document.querySelector('#workspace-from-shot').addEventListener('click',()=>{
  const kind=currentWorkspaceKind();if(kind)workspaceUi.open(kind);
});
document.querySelector('#workspace-import-from-shot').addEventListener('click',()=>{
  const kind=currentWorkspaceKind();if(kind)workspaceUi.open(kind,{importResults:true});
});
function setupPersonalization(shot,brief){
  configureWorkspace(shot);configureCareer(shot);
  activeFields=builtInIds.has(shot.id)?workflowFields(shot.id):[];
  activeInputs=[];personalFields.replaceChildren();
  personalPanel.hidden=!activeFields.length;
  taskBrief.value=activeFields.length?String(brief??'').trim().slice(0,2000):'';
  advancedDetails.open=false;applyDetailsButton.hidden=true;
  const example=builtInIds.has(shot.id)?workflowExample(shot.id):'';
  document.querySelector('#workflow-example').hidden=!example;
  document.querySelector('#workflow-example-text').textContent=example;
  document.querySelector('#workflow-example-rows')?.replaceChildren(...(example?workflowExampleRows(shot.id):[]).map(row=>{
    const li=document.createElement('li');li.textContent=row;return li;
  }));
  const flagship=builtInIds.has(shot.id)&&flagshipIds.includes(shot.id);
  const saved=flagship?localSetup(shot.id):null;
  setupControls.hidden=!flagship;forgetSetup.hidden=!saved;
  document.querySelector('#saved-setup-summary').hidden=!saved;
  setupStatus.textContent=saved?'Saved setup loaded. Check that your dates and requirements are still current.':'';
  const checks=flagship?workflowChecklist(shot.id):[];
  setupChecklist.hidden=!checks.length;setupChecklist.open=false;
  document.querySelector('#workflow-checklist-items').replaceChildren(...checks.map(check=>{
    const li=document.createElement('li');li.textContent=check;return li;
  }));
  for(const field of activeFields){
    const label=document.createElement('label');label.textContent=field.label;
    const input=document.createElement(field.multiline?'textarea':'input');
    input.maxLength=2000;input.placeholder=field.hint;input.autocomplete='off';
    if(field.multiline)input.rows=2;
    input.value=saved?.[activeInputs.length]??'';
    label.append(input);personalFields.append(label);activeInputs.push(input);
    input.addEventListener('input',detailsChanged);
  }
  if(saved||taskBrief.value||currentWorkspaceKind(shot)){
    lastPersonalized=preparedPrompt(shot);
    promptText.value=lastPersonalized;
  }
}
function detailsChanged(){
  if(!currentShot||!activeFields.length)return;
  if(promptText.value===currentShot.content||promptText.value===lastPersonalized){
    refreshPreparedPrompt();applyDetailsButton.hidden=true;
  }else{
    advancedDetails.open=true;applyDetailsButton.hidden=false;
    launchNote.textContent='Your manual prompt edits are preserved. Replace them with the updated details only if you choose.';
  }
}
taskBrief.addEventListener('input',detailsChanged);
function updateLaunch(){
  if(!currentShot)return;
  const original=builtInShots.find(s=>s.id===currentShot.id);
  // Only an authentic built-in record is trusted; imported/private content never enters a URL.
  const trusted=builtInIds.has(currentShot.id)&&!publicShotRecords.has(currentShot)?original?.content:undefined;
  const provider=assistantSelect.value;
  const mode=chatLaunch(promptText.value,trusted,provider);
  const name=assistantFor(provider).name;
  launchChat.href=mode.href;
  launchChat.textContent=mode.copy?'Copy & open '+name+' ↗':'Open in '+name+' ↗';
  launchNote.textContent=mode.copy?'Opens a new tab. Paste the copied prompt into '+name+'.':'Opens ChatGPT with the public template where supported. Copy manually if it is not filled.';
}
function applyDetails(){
  if(!currentShot||!activeFields.length)return;
  const personalized=preparedPrompt(currentShot);
  // Preview edits are not silently overwritten by form changes.
  if(promptText.value!==currentShot.content&&promptText.value!==lastPersonalized&&!window.confirm('Replace your current prompt edits with these details?'))return;
  promptText.value=personalized;lastPersonalized=personalized;
  applyDetailsButton.hidden=true;updateLaunch();launchNote.textContent='Details applied. Review your prompt or open ChatGPT.';
}
let lastPersonalized='';
document.querySelector('#apply-details').addEventListener('click',applyDetails);
document.querySelector('#reset-details').addEventListener('click',()=>{
  if(!currentShot)return;
  if(promptText.value!==currentShot.content&&!window.confirm('Reset the current prompt and remove your entered details?'))return;
  activeInputs.forEach(input=>input.value='');taskBrief.value='';configureWorkspace(currentShot);configureCareer(currentShot);refreshPreparedPrompt();applyDetailsButton.hidden=true;
});
promptText.addEventListener('input',updateLaunch);
function selectPrompt(message){
  document.querySelector('#prompt-preview').open=true;
  promptText.focus();promptText.select();launchNote.textContent=message;
}
async function copyCurrent(shot){
  const content=promptText.value;
  if(!content.trim()){launchNote.textContent='Enter a prompt first.';return false;}
  try{
    await navigator.clipboard.writeText(content);
    if(currentShot===shot&&detail.open){copyStatus.textContent='Copied to clipboard.';launchNote.textContent=currentWorkspaceKind(shot)?'Copied. Paste into your AI, then return here to bring back its answer.':'Copied. Paste into your AI assistant.';}
    recordUse(shot);
    if(communityEnabled&&account&&(isPublishedShot(shot)||builtInIds.has(shot.id))){
      void api('/api/shots/'+encodeURIComponent(shot.id)+'/copy',{method:'POST'}).catch(()=>{});
    }
    return true;
  }catch{
    if(currentShot===shot&&detail.open)selectPrompt('Clipboard access failed. Use your device’s Copy command.');
    return false;
  }
}
document.querySelector('#copy').addEventListener('click',()=>void copyCurrent(currentShot));
launchChat.addEventListener('click',event=>{
  if(!currentShot||!promptText.value.trim()){event.preventDefault();launchNote.textContent='Enter a prompt first.';return;}
  const original=builtInShots.find(s=>s.id===currentShot.id);
  const trusted=builtInIds.has(currentShot.id)&&!publicShotRecords.has(currentShot)?original?.content:undefined;
  const mode=chatLaunch(promptText.value,trusted,assistantSelect.value);
  launchChat.href=mode.href;
  if(mode.copy){
    // Clipboard write is initiated synchronously by the click. The anchor opens a fixed URL.
    void copyCurrent(currentShot);
  }else recordUse(currentShot);
});

const historyPanel = document.querySelector('#version-history');
const historyList = document.querySelector('#version-list');
const historyStatus = document.querySelector('#version-status');
function renderHistory(shot) {
  historyPanel.open=false;historyList.replaceChildren();historyStatus.textContent='';
  const versions=isPrivateShot(shot)?shotHistory(shot):[];
  historyPanel.hidden=!versions.length;
  versions.forEach((version,index)=>{
    const item=document.createElement('details');item.className='version-item';
    const summary=document.createElement('summary');
    summary.textContent='Previous version '+(index+1)+' · replaced '+new Date(version.savedAt).toLocaleString();
    const title=document.createElement('p');title.textContent=version.title+' / '+version.category;
    const description=document.createElement('p');description.textContent=version.description;
    const content=document.createElement('pre');content.textContent=version.content;
    const restore=document.createElement('button');restore.type='button';restore.className='button secondary';restore.textContent='Restore this version';
    restore.addEventListener('click',()=>changeHistory(shot,index));
    item.append(summary,title,description,content,restore);historyList.append(item);
  });
}
function changeHistory(shot,index) {
  if(!shot||!isPrivateShot(shot)||currentShot!==shot)return;
  if(promptText.value!==shot.content) {historyStatus.textContent='Save or discard your unsaved prompt edits before changing history.';return;}
  const clearing=index===null;
  if(!window.confirm(clearing?'Permanently clear saved versions of this Shot? The current prompt stays unchanged.':'Restore this previous version? Your current saved prompt will become a previous version.'))return;
  try {
    const local=readLocalShots();
    if(!samePrivateVersion(local.find(item=>item.id===shot.id),shot)) {
      historyStatus.textContent='This Shot changed in another tab. Reopen the latest saved version first.';return;
    }
    const updated=clearing?clearPrivateHistory(local,shot.id):restorePrivate(local,shot.id,index);
    writePrivate(localStorage,updated);
    const latest=updated.find(item=>item.id===shot.id);
    render();openShot(latest,privateTab);
    copyStatus.textContent=clearing?'Previous versions cleared.':'Previous version restored.';
    if(!historyPanel.hidden)historyPanel.open=true;
  } catch {historyStatus.textContent='Could not update version history. Your saved prompt has not been changed.';}
}
document.querySelector('#clear-versions').addEventListener('click',()=>changeHistory(currentShot,null));

function openEditor(source, edit = false) {
  editingId = edit ? source.id : null;
  editingSnapshot = edit ? currentShot : null;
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
communityTab.addEventListener('click', () => setView('community'));
for (const button of document.querySelectorAll('[data-new]')) {
  button.addEventListener('click', () => openEditor());
}

saveCopy.addEventListener('click', () => {
  if (currentShot && !isPrivateShot(currentShot)) openEditor({...currentShot,content:promptText.value});
});
editShot.addEventListener('click', () => {
  if (currentShot && isPrivateShot(currentShot)) openEditor({...currentShot,content:promptText.value}, true);
});
deleteShot.addEventListener('click', () => {
  if (!currentShot || !isPrivateShot(currentShot)) return;
  if (!window.confirm('Delete this private Shot and its previous versions from this browser? Export a backup first if you want to keep them.')) return;
  try {
    writePrivate(localStorage, readLocalShots().filter(shot => shot.id !== currentShot.id));
    detail.close();
    setView('private');
    privateStatus.textContent = 'Private Shot and its previous versions deleted.';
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
    privateStatus.textContent = 'Backup downloaded. It contains your private prompts and their saved versions; keep it somewhere safe.';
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
  button.addEventListener('click', () => {
    const modal = button.closest('dialog');
    if (modal === accountDialog && accountBusy) return;
    modal.close();
  });
}
detail.addEventListener('close', () => {
  if(detail.open)return;
  clearPublicUrl();
  personalFields.replaceChildren();activeFields=[];activeInputs=[];taskBrief.value='';promptText.value='';launchChat.href='https://chatgpt.com/';
  historyList.replaceChildren();historyStatus.textContent='';historyPanel.hidden=true;
  lastPersonalized='';activeTracker=[];workspaceTracker.checked=false;activeCareerContext=null;careerUse.checked=false;currentShot=null;
  renderActivity();renderCareerResume();
  if (!publish.open && !submissionDialog.open && !workspaceDialog.open) {
    if(focusReturn?.isConnected) focusReturn.focus();
    else (view==='private'?privateTab:view==='community'?communityTab:discoverTab).focus();
  }
});

publish.addEventListener('close',()=>{
  if(publish.open)return;
  form.reset();editingId=null;editingSnapshot=null;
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
    const local = readLocalShots();
    if(editingId!==null&&!samePrivateVersion(local.find(item=>item.id===editingId),editingSnapshot)) {
      error.textContent='This Shot changed in another tab. Your edits are still here. Copy them before reopening the latest saved version.';
      error.hidden=false;return;
    }
    const updated = putPrivate(local,shot,editingId!==null);
    writePrivate(localStorage,updated);
    Object.assign(shot,updated.find(item=>item.id===shot.id));
  } catch {
    error.textContent = 'This browser could not save your Shot. Your draft is still here.';
    error.hidden = false;
    return;
  }
  form.reset();
  editingId = null;editingSnapshot=null;
  publish.close();
  setView('private', false);
  document.querySelector('#library').scrollIntoView({ block: 'nearest' });
  openShot(shot, cards.querySelector('button'));
});

search.addEventListener('input', () => {
  findingBest = false;
  if (view === 'discover' && search.value.trim()) { activeCategory = ''; clearCategoryUrl(); }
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
  clearCategoryUrl();
  render();
  // Explicit submission moves focus to the next useful action, never while typing.
  const next = !recommendation.hidden ? recommendation.querySelector('button') : document.querySelector('#library-title');
  next?.focus();
});
window.addEventListener('storage', event => {
  if ((view === 'private' && event.key === storageKey) || event.key === null) render();
  else if(event.key===setupKey||event.key===workspaceKey||Object.values(activityKeys).includes(event.key)){renderActivity();renderCareerResume();}
});
document.addEventListener('keydown', event => {
  if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey ||
      detail.open || publish.open || accountDialog.open || submissionDialog.open || privacyDialog.open || welcomeDialog.open || workspaceDialog.open || event.target.closest?.('input, textarea, [contenteditable]')) return;
  event.preventDefault();
  search.focus();
});


// Public services are isolated from local-only library. Only explicit form actions
// send draft fields to One Shot. User-entered or private prompts never enter URLs.
async function api(path, {method = 'GET', data} = {}) {
  const options = { method, mode: 'same-origin', referrerPolicy: 'strict-origin', redirect: 'error', credentials: 'same-origin', cache: 'no-store',
    headers: { Accept: 'application/json' } };
  if (data !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(data);
  }
  const response = await fetch(path, options);
  const type = response.headers.get('content-type') || '';
  if (!type.includes('application/json')) throw new Error('Community services are not available.');
  const result = await response.json();
  if (!response.ok) {
    // Do not surface raw provider/backend errors or user-supplied payloads.
    const messages = {400: 'Please check the information entered.', 401: 'Please sign in first.',
      403: 'This action is not permitted.', 404: 'This Shot is not available.',
      409: 'This action could not be completed. Try again.', 413: 'This draft is too long.',
      429: 'Too many requests. Please try again later.', 503: 'This service is temporarily unavailable.'};
    let message = messages[response.status] || 'Unable to complete this request.';
    if (response.status === 400 && Array.isArray(result.warnings) && result.warnings.length) {
      message = 'Possible sensitive information detected. Replace contact details, keys, credentials and personal identifiers with generic placeholders.';
    }
    if (path === '/api/alias' && response.status === 400) message = 'Choose a username with 3–30 letters, numbers, underscores or hyphens. Avoid personal identifiers and official names.';
    if (path === '/api/alias' && response.status === 409) message = 'That username is unavailable. Choose another.';
    if (path === '/api/review' && response.status === 429) {
      const reasons = {
        review_network_limit: 'Your network has reached its daily AI review request limit.',
        review_account_limit: 'Your account has reached its daily AI review limit.',
        review_global_limit: 'One Shot has reached its site-wide daily AI review limit.',
      };
      message = (Object.hasOwn(reasons,result.reason)?reasons[result.reason]:'The daily AI review limit has been reached.') + ' Try again after midnight UTC or edit manually.';
    }
    if (path === '/api/review' && response.status === 503) {
      const reasons = {
        binding_missing: 'AI review is not connected on the server (AI-01).',
        inference_failed: 'The AI provider could not complete the request (AI-02).',
        invalid_output: 'The AI returned a review that did not pass validation (AI-03).',
      };
      message = Object.hasOwn(reasons, result.reason) ? reasons[result.reason] : 'AI review is temporarily unavailable (AI-00).';
      message += ' You can still edit manually.';
    }
    if (response.status === 403 && /^\/api\/auth\/(google|github)$/.test(path)) {
      const reasons = {origin: 'Sign-in request origin could not be verified. Reload One Shot and try again.',
        challenge: 'Security check rejected. Repeat the security check and try again.',
        challenge_config: 'Sign-in security configuration could not be verified. Contact the site operator.',
        challenge_secret: 'Security widget server key was rejected. Contact the site operator.',
        challenge_action: 'Security widget action did not match. Reload the site and try again.',
        challenge_hostname: 'The security widget hostname did not match. Contact the site operator.',
        challenge_unavailable: 'The security service could not be reached. Try again shortly.'};
      if (Object.hasOwn(reasons,result.reason)) message = reasons[result.reason];
    }
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  return result;
}
const publicId = id => typeof id === 'string' && /^[a-zA-Z0-9-]{1,100}$/.test(id);

function publicShot(raw, mine = false) {
  if (!raw || !publicId(raw.id) || fields.some(key => typeof raw[key] !== 'string') ||
      typeof raw.author !== 'string') return null;
  const clean = {
    id: raw.id, ...Object.fromEntries(fields.map(key => [key, raw[key]])), author: raw.author,
    createdAt: raw.createdAt, copyCount: Number.isSafeInteger(raw.copyCount) && raw.copyCount >= 0 ? raw.copyCount : null,
    reviewed: raw.reviewed === true, status: raw.status
  };
  publicShotRecords.add(clean);
  if (mine) ownedShotRecords.add(clean);
  return clean;
}
function setPublicUrl(id) {
  if (!publicId(id)) return;
  const url = new URL(location.href);
  url.searchParams.set('shot', id);
  history.replaceState(null, '', url);
}
function clearPublicUrl() {
  const url = new URL(location.href);
  if (!url.searchParams.has('shot')) return;
  url.searchParams.delete('shot');
  history.replaceState(null, '', url);
}

async function loadCommunity() {
  const request = ++communityRequest;
  const sort = communitySort;
  const mine = sort === 'mine';
  communityShots = [];
  document.querySelector('#library-title').textContent = mine ? 'My submissions' : sort === 'trending' ? 'Trending Shots' : 'Latest Shots';
  for (const [id, selected] of [['trending-tab', sort === 'trending'], ['latest-tab', sort === 'new'], ['mine-tab', mine]]) {
    document.querySelector('#' + id).setAttribute('aria-pressed', String(selected));
  }
  communityStatus.textContent = 'Loading community Shots…';
  if (!mine) submissionNotice = '';
  render();
  try {
    const data = await api(mine ? '/api/mine' : '/api/shots?sort=' + sort);
    if (request !== communityRequest || view !== 'community') return;
    if (!Array.isArray(data.shots)) throw new Error('Invalid response');
    const seen = new Set();
    communityShots = data.shots.map(shot => publicShot(shot, mine)).filter(shot => {
      if (!shot || (!mine && builtInIds.has(shot.id)) || seen.has(shot.id)) return false;
      seen.add(shot.id);
      return true;
    });
    communityStatus.textContent = mine && submissionNotice ? submissionNotice : mine && !communityShots.length
      ? (communitySubmissionsEnabled ? 'No submissions yet. Use Submit a Shot to contribute.' : 'No submissions yet. New contributions are paused.')
      : !mine && !communityShots.length ? 'No approved community Shots yet. Explore the curated library in Discover.'
      : sort === 'trending' && !communityShots.some(shot => shot.copyCount > 0)
        ? 'No public copy activity yet. Rankings will update when signed-in users copy Shots.'
        : '';
    render();
  } catch (error) {
    if (request !== communityRequest || view !== 'community') return;
    // Do not present offline built-ins as community results or fabricated trends.
    communityStatus.textContent = mine && submissionNotice ? submissionNotice + ' Could not refresh your submissions.' : mine && error.status === 401 ? 'Sign in to see your submissions.'
      : 'Community is temporarily unavailable. Discover and My Shots still work in this browser.';
    render();
  }
}
for (const [id, sort] of [['trending-tab', 'trending'], ['latest-tab', 'new'], ['mine-tab', 'mine']]) {
  document.querySelector('#' + id).addEventListener('click', () => {
    communitySort = sort;
    loadCommunity();
  });
}
shareShot.addEventListener('click', async () => {
  if (!currentShot || (!isPublishedShot(currentShot) && !builtInIds.has(currentShot.id))) return;
  const url = new URL(location.origin + location.pathname);
  url.searchParams.set('shot', currentShot.id);
  try {
    await navigator.clipboard.writeText(url.href);
    copyStatus.textContent = 'Public link copied.';
  } catch {
    copyStatus.textContent = 'Use the address bar to copy this public link.';
  }
});
withdrawShot.addEventListener('click', async () => {
  const shot = currentShot;
  if (!shot || !ownedShotRecords.has(shot) || !window.confirm('Withdraw this submission from the public library? Copies already saved by other people cannot be recalled.')) return;
  withdrawShot.disabled = true;
  try {
    await api('/api/shots/' + encodeURIComponent(shot.id) + '/withdraw', {method: 'POST'});
    if (detail.open && currentShot === shot) detail.close();
    if (view === 'community') {
      communitySort = 'mine';
      await loadCommunity();
    }
    communityStatus.textContent = 'Submission withdrawn.';
  } catch (error) {
    if (detail.open && currentShot === shot) copyStatus.textContent = error.message;
  } finally { withdrawShot.disabled = false; }
});
deleteSubmission.addEventListener('click', async () => {
  const shot = currentShot;
  if (!shot || !ownedShotRecords.has(shot) || !account ||
      !window.confirm('Permanently delete this submission from One Shot? This cannot be undone. Copies saved by other people cannot be recalled.')) return;
  deleteSubmission.disabled = true;
  try {
    await api('/api/shots/' + encodeURIComponent(shot.id) + '/delete', {method: 'POST', data: {confirm: true}});
    if (detail.open && currentShot === shot) detail.close();
    communitySort = 'mine';
    if (view === 'community') await loadCommunity();
    communityStatus.textContent = 'Submission permanently deleted from the active One Shot database.';
  } catch (error) {
    if (detail.open && currentShot === shot) copyStatus.textContent = error.message;
  } finally { deleteSubmission.disabled = false; }
});
reportShot.addEventListener('click', () => {
  if (!account || !currentShot || !isPublishedShot(currentShot) || builtInIds.has(currentShot.id) || ownedShotRecords.has(currentShot)) return;
  reportForm.hidden = false;
  reportForm.elements.reason.focus();
});
document.querySelector('#cancel-report').addEventListener('click', () => {
  reportForm.hidden = true;
  reportForm.reset();
  reportShot.focus();
});
reportForm.addEventListener('submit', async event => {
  event.preventDefault();
  const shot = currentShot;
  const reason = reportForm.elements.reason.value;
  if (!account || !shot || !isPublishedShot(shot) || builtInIds.has(shot.id) || ownedShotRecords.has(shot) ||
      !['privacy','spam','harmful','other'].includes(reason)) return;
  const submit = reportForm.querySelector('[type="submit"]');
  if (submit.disabled) return;
  submit.disabled = true;
  try {
    await api('/api/shots/' + encodeURIComponent(shot.id) + '/report', {method: 'POST', data: {reason}});
    if (detail.open && currentShot === shot) {
      reportForm.hidden = true;
      reportForm.reset();
      copyStatus.textContent = 'Report received for moderation.';
    }
  } catch (error) {
    if (detail.open && currentShot === shot) copyStatus.textContent = error.message;
  } finally { submit.disabled = false; }
});

const accountButton = document.querySelector('#account-button');
const accountStatus = document.querySelector('#account-status');
const aliasForm = document.querySelector('#alias-form');
const aliasStatus = document.querySelector('#alias-status');
const socialLogin = document.querySelector('#social-login');
let availableProviders = [];
let emailAuthEnabled = false;
let emailInviteRequired = false;
let emailMode = 'login';
const emailAuth = document.querySelector('#email-auth');
const emailAuthForm = document.querySelector('#email-auth-form');
const emailStatus = document.querySelector('#email-auth-status');
const passwordLabel = document.querySelector('#email-password-label');
const codeLabel = document.querySelector('#email-code-label');
function setEmailMode(mode) {
  emailMode = mode;
  emailStatus.textContent = '';
  emailAuthForm.elements.password.value = '';
  emailAuthForm.elements.code.value = '';
  const needsPassword = ['login','signup','reset'].includes(mode);
  const needsCode = ['verify','reset'].includes(mode);
  passwordLabel.hidden = !needsPassword;
  emailAuthForm.elements.password.disabled = !needsPassword;
  emailAuthForm.elements.password.required = needsPassword;
  emailAuthForm.elements.password.minLength = mode === 'login' ? 1 : 12;
  emailAuthForm.elements.password.autocomplete = mode === 'login' ? 'current-password' : 'new-password';
  codeLabel.hidden = !needsCode;
  emailAuthForm.elements.code.disabled = !needsCode;
  emailAuthForm.elements.code.required = needsCode;
  document.querySelector('#email-password-hint').hidden = !['signup','reset'].includes(mode);
  document.querySelector('#email-auth-title').textContent = ({login:'Sign in with email',signup:'Create an account',verify:'Verify your email',recover:'Reset your password',reset:'Choose a new password'})[mode];
  document.querySelector('#email-submit').textContent = ({login:'Sign in',signup:'Send verification code',verify:'Verify email',recover:'Send reset code',reset:'Reset password'})[mode];
  document.querySelector('#email-signup-mode').hidden = mode !== 'login';
  document.querySelector('#email-recover-mode').hidden = mode !== 'login';
  document.querySelector('#email-verify-mode').hidden = mode !== 'login';
  document.querySelector('#email-reset-mode').hidden = mode !== 'login' && mode !== 'recover';
  document.querySelector('#email-login-mode').hidden = mode === 'login';
}
for (const mode of ['signup','recover','verify','reset','login']) {
  document.querySelector('#email-'+mode+'-mode').addEventListener('click', () => {
    setEmailMode(mode); accountStatus.textContent = '';
  });
}
emailAuthForm.addEventListener('submit', async event => {
  event.preventDefault();
  if(accountBusy || !communityEnabled || !emailAuthEnabled) return;
  accountStatus.textContent = '';
  const token = consumeAuthChallenge();
  if(!token) { emailStatus.textContent = 'Complete the security check first.'; accountStatus.textContent = ''; return; }
  const mode = emailMode;
  const data = Object.fromEntries(new FormData(emailAuthForm));
  data.turnstileToken = token;
  // Do not retain password or mail code in the DOM after submission.
  emailAuthForm.elements.password.value = '';
  emailAuthForm.elements.code.value = '';
  accountControls(true);
  emailStatus.textContent = ['signup','recover'].includes(mode) ? 'Requesting email code. This can take up to 25 seconds…' : 'Checking…';
  try {
    await api('/api/auth/email/'+mode,{method:'POST',data});
    if(mode === 'signup' || mode === 'recover') {
      setEmailMode(mode === 'signup' ? 'verify' : 'reset');
      emailStatus.textContent = 'If the address is eligible, a code will arrive by email. Complete the security check again.';
    } else if(mode === 'reset') {
      updateAccount(null); setEmailMode('login');
      emailStatus.textContent = 'Password reset. Sign in with your new password.';
    } else {
      await refreshAccount();
      if(!account) throw new Error('Sign-in could not be completed. Try again.');
      accountStatus.textContent = account.alias.startsWith('member-') ? 'Choose your public username.' : 'Signed in.';
      emailAuthForm.reset(); setEmailMode('login');
    }
  } catch(err) {
    emailStatus.textContent = err.status===401?'Check your email, password, invitation or verification code.':err.status===503 && ['signup','recover'].includes(mode)?'Email request could not be confirmed. Check your inbox before retrying. If a code arrived, use Verify email or Have a reset code from the sign-in screen.':err.message;
  } finally {resetAuthChallenge();accountControls(false);}
});
let turnstileSiteKey = null;
let turnstileToken = '';
let turnstileWidget = null;
let turnstileScript = null;
let widgetKey = null;
let providerRequest = 0;
const authChallenge = document.querySelector('#auth-challenge');
const turnstileStatus = document.querySelector('#turnstile-status');
const accountMaintenance = document.querySelector('#account-maintenance');
function updateOnboarding() {
  communityMaintenance.hidden = communitySubmissionsEnabled;
  submitPublic.disabled = !communitySubmissionsEnabled;
  if (currentShot) {
    submitCopy.hidden = !communitySubmissionsEnabled || !isPrivateShot(currentShot);
  }
  accountMaintenance.hidden = communityEnabled && Boolean(turnstileSiteKey);
  accountMaintenance.textContent = !turnstileSiteKey
    ? 'Registration and sign-in are unavailable while security configuration is completed. Already signed-in users can manage their existing account.'
    : 'Registration and new contributions are currently paused. You can still manage your existing account.';
  document.querySelector('#email-invite-label').hidden = !emailInviteRequired;
  emailAuthForm.elements.invite.disabled = !emailInviteRequired;
  emailAuthForm.elements.invite.required = emailInviteRequired;
  if(!emailInviteRequired) emailAuthForm.elements.invite.value = '';
  emailAuth.hidden = !communityEnabled || !turnstileSiteKey || !emailAuthEnabled;
  document.querySelector('#social-heading').textContent = emailAuthEnabled ? 'Or continue with' : 'Sign in or create an account';
  socialLogin.hidden = !communityEnabled || !turnstileSiteKey || availableProviders.length === 0;
  for (const provider of ['google','github']) {
    const button = document.querySelector('#'+provider+'-login');
    button.hidden = !availableProviders.includes(provider);
  }
  authChallenge.hidden = !communityEnabled || !turnstileSiteKey;
  if (accountDialog.open && !account && communityEnabled && turnstileSiteKey) void ensureTurnstile();
}
function loadTurnstile() {
  if (window.turnstile?.render) return Promise.resolve(window.turnstile);
  if (turnstileScript) return turnstileScript;
  turnstileScript = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.addEventListener('load', () => {
      if (window.turnstile?.render) resolve(window.turnstile);
      else reject(new Error('Security check did not load.'));
    }, {once: true});
    script.addEventListener('error', () => {
      script.remove();
      reject(new Error('Security check could not load.'));
    }, {once: true});
    document.head.append(script);
  }).catch(error => { turnstileScript = null; throw error; });
  return turnstileScript;
}
async function ensureTurnstile() {
  try {
    const key = turnstileSiteKey;
    if (!key || !communityEnabled || !accountDialog.open || account) return;
    const turnstile = await loadTurnstile();
    if (!accountDialog.open || account || key !== turnstileSiteKey) return;
    if (widgetKey === key && turnstileWidget !== null) return;
    if (turnstileWidget !== null) turnstile.remove(turnstileWidget);
    turnstileToken = '';
    turnstileWidget = null;
    widgetKey = key;
    turnstileWidget = turnstile.render('#turnstile-widget', {
      sitekey: key, action: 'oneshot_auth', appearance: 'always', 'response-field': false,
      callback: token => { if (key === turnstileSiteKey) { turnstileToken = token; turnstileStatus.textContent = 'Security check complete.'; } },
      'expired-callback': () => { turnstileToken = ''; turnstileStatus.textContent = 'Security check expired. Please complete it again.'; },
      'error-callback': () => { turnstileToken = ''; turnstileStatus.textContent = 'Security check failed. Please try again.'; }
    });
  } catch {
    turnstileToken = '';
    turnstileStatus.textContent = 'Security check unavailable. Try reloading this page.';
  }
}
function consumeAuthChallenge() {
  if (!turnstileSiteKey || !turnstileToken) {
    accountStatus.textContent = 'Complete the security check first.';
    return null;
  }
  const token = turnstileToken;
  turnstileToken = '';
  turnstileStatus.textContent = 'Checking…';
  return token;
}
function clearAuthWidget() {
  turnstileToken = '';
  turnstileStatus.textContent = '';
  if (turnstileWidget !== null) {
    try { window.turnstile?.remove(turnstileWidget); } catch {}
  }
  turnstileWidget = null;
  widgetKey = null;
}
function resetAuthChallenge() {
  turnstileToken = '';
  turnstileStatus.textContent = '';
  if (turnstileWidget !== null) {
    try { window.turnstile?.reset(turnstileWidget); } catch { turnstileStatus.textContent = 'Reload to repeat the security check.'; }
  }
}
async function refreshProviders() {
  const request = ++providerRequest;
  try {
    const result = await api('/api/auth/providers');
    if (request !== providerRequest) return;
    availableProviders = Array.isArray(result.providers) ? result.providers.filter(p => ['google','github'].includes(p)) : [];
    communityEnabled = result.communityEnabled === true;
    communitySubmissionsEnabled = communityEnabled && result.communitySubmissionsEnabled === true;
    emailAuthEnabled = result.emailAuthEnabled === true;
    emailInviteRequired = result.emailInviteRequired === true;
    const nextKey = typeof result.turnstileSiteKey === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(result.turnstileSiteKey) ? result.turnstileSiteKey : null;
    if (nextKey !== turnstileSiteKey) clearAuthWidget();
    turnstileSiteKey = nextKey;
  } catch {
    if (request !== providerRequest) return;
    availableProviders = [];
    emailAuthEnabled = false;
    emailInviteRequired = false;
    communityEnabled = false;
    communitySubmissionsEnabled = false;
    clearAuthWidget();
    turnstileSiteKey = null;
  }
  updateOnboarding();
}
for (const provider of ['google','github']) {
  document.querySelector('#'+provider+'-login').addEventListener('click', async () => {
    if (accountBusy || !communityEnabled || !availableProviders.includes(provider)) return;
    const token = consumeAuthChallenge();
    if (!token) return;
    accountControls(true);
    accountStatus.textContent = 'Opening secure sign-in…';
    try {
      const result = await api('/api/auth/'+provider,{method:'POST', data:{turnstileToken:token}});
      const target = new URL(result.url);
      if (target.protocol !== 'https:' || !/^[a-z0-9]{20}\.supabase\.co$/.test(target.hostname) ||
          target.port || target.username || target.password || target.pathname !== '/auth/v1/authorize')
        throw new Error('Invalid sign-in destination.');
      location.assign(target.href);
    } catch (error) { accountStatus.textContent=error.message; }
    finally { resetAuthChallenge(); accountControls(false); }
  });
}
aliasForm.elements.alias.addEventListener('input', () => { aliasStatus.textContent = ''; });
aliasForm.elements.alias.addEventListener('invalid', () => {
  aliasStatus.textContent = 'Enter 3–30 letters, numbers, underscores or hyphens, starting with a letter or number.';
});
aliasForm.addEventListener('submit', async event => {
  event.preventDefault();
  if(accountBusy || !account) return;
  const data = Object.fromEntries(new FormData(aliasForm));
  const expected = data.alias.trim();
  const accountId = account.id;
  ++accountRequest;
  accountControls(true);
  aliasForm.elements.alias.disabled = true;
  aliasStatus.textContent = 'Saving username…';
  accountStatus.textContent = '';
  try {
    const result=await api('/api/alias',{method:'POST',data});
    if (result.account?.id !== accountId || result.account.alias !== expected)
      throw new Error('Username save could not be confirmed. Reopen your account and check the saved username.');
    updateAccount(result.account);
    aliasStatus.textContent = 'Username saved. You can now publish Shots under this name.';
  } catch(error) { aliasStatus.textContent=error.message; }
  finally { aliasForm.elements.alias.disabled = false; accountControls(false); }
});
let accountBusy = false;
function updateAccount(next) {
  account = next && typeof next.id === 'string' && typeof next.alias === 'string' ? next : null;
  const newMember = !!account && /^member-[a-f0-9]{12}$/.test(account.alias);
  accountButton.textContent = account ? 'Account' : 'Sign in';
  document.querySelector('#account-title').textContent = account ? (newMember ? 'Choose your username' : 'Your account') : 'Welcome to One Shot';
  document.querySelector('#account-intro').textContent = account
    ? 'Your username appears on public posts. Your personal prompts remain in this browser.'
    : 'Sign in to publish and manage your community Shots.';
  document.querySelector('#account-signed-in').hidden = !account;
  document.querySelector('#account-signed-out').hidden = !!account;
  document.querySelector('#account-identity').textContent = account && !newMember ? 'Signed in as ' + account.alias : '';
  aliasForm.elements.alias.value = account && !newMember ? account.alias : '';
  if (account) clearAuthWidget();
  updateOnboarding();
}
async function refreshAccount() {
  const request = ++accountRequest;
  try {
    const data = await api('/api/me');
    if (request === accountRequest) updateAccount(data.account);
  } catch {
    if (request === accountRequest) updateAccount(null);
  }
}
function openAccount(message = '') {
  void refreshProviders();
  accountStatus.textContent = message;
  if (!accountDialog.open) accountDialog.showModal();
  if (!account && communityEnabled && turnstileSiteKey) void ensureTurnstile();
}
accountButton.addEventListener('click', () => openAccount());
accountDialog.addEventListener('close', () => {
  clearAuthWidget();
  aliasStatus.textContent = '';
  emailAuthForm.reset(); setEmailMode('login');
  accountStatus.textContent = '';
});
function accountControls(busy) {
  accountBusy = busy;
  for (const button of accountDialog.querySelectorAll('button')) button.disabled = busy;
}
accountDialog.addEventListener('cancel', event => { if (accountBusy) event.preventDefault(); });
document.querySelector('#account-mine').addEventListener('click', () => {
  accountDialog.close();
  communitySort = 'mine';
  setView('community');
});
async function manageAccount(path, data, message) {
  if (!account || accountBusy) return;
  ++accountRequest;
  accountControls(true);
  try {
    await api(path, {method:'POST', data});
    updateAccount(null);
    submissionNotice = '';
      accountStatus.textContent = message;
    if (view === 'community') loadCommunity();
  } catch (error) { accountStatus.textContent = error.message; }
  finally { accountControls(false); }
}
document.querySelector('#logout-all-button').addEventListener('click', async () => {
  if (!window.confirm('Sign out of One Shot on all devices?')) return;
  await manageAccount('/api/logout-all', undefined, 'Signed out on all devices. Your private library is unchanged.');
});
document.querySelector('#delete-account-button').addEventListener('click', async () => {
  if (!window.confirm('Permanently delete your One Shot account, its submissions and associated active database records? This cannot be undone. Your browser-local private library and external sign-in identity will remain.')) return;
  await manageAccount('/api/delete-account', {confirm:true}, 'One Shot account and associated active database records deleted. Your private library is unchanged.');
});
document.querySelector('#logout-button').addEventListener('click', async () => {
  ++accountRequest;
  accountControls(true);
  try {
    await api('/api/logout', {method:'POST'});
    updateAccount(null);
    submissionNotice = '';
      accountStatus.textContent = 'Signed out. Your private library is unchanged.';
    if (view === 'community') loadCommunity();
  } catch (error) { accountStatus.textContent = error.message; }
  finally { accountControls(false); }
});

const submissionForm = document.querySelector('#submission-form');
const submissionStatus = document.querySelector('#submission-status');
const reviewStatus = document.querySelector('#review-status');
const reviewResult = document.querySelector('#review-result');
const reviewConsent = document.querySelector('#review-consent');
const publicationConsent = document.querySelector('#submission-consent');
let submissionBusy = false;
let draftVersion = 0;
function resetReview() {
  reviewResult.replaceChildren();
  reviewResult.hidden = true;
  reviewStatus.textContent = '';
}
function openSubmission(source) {
  if (!communitySubmissionsEnabled) return;
  if (!account) {
    openAccount('Sign in or create an account before submitting a public Shot.');
    return;
  }
  submissionForm.reset();
  resetReview();
  submissionStatus.textContent = '';
  ++draftVersion;
  if (source) {
    for (const field of fields) submissionForm.elements[field].value = source[field];
  }
  if (detail.open) detail.close();
  submissionDialog.showModal();
  submissionForm.elements.title.focus();
}
document.querySelector('#submit-public').addEventListener('click', () => openSubmission());
submitCopy.addEventListener('click', () => {
  if (!communitySubmissionsEnabled || !currentShot || !isPrivateShot(currentShot)) return;
  // Explicit copy into a separate form only; this action makes no network request.
  if (!account) {
    detail.close();
    openAccount('Sign in first, then reopen your private Shot and select Submit a public copy.');
    return;
  }
  openSubmission(currentShot);
});
submissionDialog.addEventListener('close', () => {
  submissionForm.reset();
  resetReview();
  submissionStatus.textContent = '';
  ++draftVersion;
});
submissionDialog.addEventListener('cancel', event => { if (submissionBusy) event.preventDefault(); });
function setSubmissionBusy(busy) {
  submissionBusy = busy;
  for (const control of submissionDialog.querySelectorAll('button, input, textarea')) control.disabled = busy || control.dataset.decided === 'true';
}
const localScreenRules = [
  [/(?:[\w.%+-]{1,64})@[\w.-]{1,253}\.[a-z]{2,63}/i, 'Possible email address. Replace personal contact details with placeholders.'],
  [/\+\d{1,3}(?:[ .()-]?\d){8,14}\b|(?:\(\d{3,5}\)|\b0\d{3,4})[ .-]?\d{3}[ .-]?\d{3,4}\b|\b\d{3}[-. ]\d{3}[-. ]\d{4}\b/, 'Possible telephone number. Replace personal contact details with placeholders.'],
  [/-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----|\b(?:os[rs]_[a-z0-9_-]{43}(?![a-z0-9_-])|sb_secret_[a-z0-9_-]{16,}|GOCSPX-[a-z0-9_-]{16,}|sk-(?:proj-|live-|test-)?[a-z0-9_-]{16,}|gh[pousr]_[a-z0-9]{20,}|github_pat_[a-z0-9_]{20,}|AKIA[A-Z0-9]{16}|AIza[a-z0-9_-]{30,}|xox[baprs]-[a-z0-9-]{16,}|eyJ[a-z0-9_-]{8,}\.eyJ[a-z0-9_-]{8,}\.[a-z0-9_-]{8,})/i, 'Possible credential or private key. Remove it rather than sharing it.'],
  [/\b(?:api[_ -]?key|access[_ -]?token|client[_ -]?secret|password|secret[_ -]?key)\s*[:=]\s*["']?[a-z0-9_./+~-]{12,}|\bAuthorization\s*:\s*Bearer\s+[a-z0-9_./+~-]{12,}|https?:\/\/[^\s/@]+:[^\s/@]+@/i, 'Possible credential assignment or authenticated link. Remove it rather than sharing it.'],
  [/(?:\/Users\/|\/home\/|[a-z]:\\Users\\)[^\s/\\]+/i, 'Possible personal computer path. Replace it with a generic path.'],
  [/\b(?:\d{1,5}\s+[a-z][a-z0-9 .'-]{2,50}\s+(?:Street|St\.|Road|Rd\.|Lane|Drive|Avenue|Ave\.|Close|Way)\b)/i, 'Possible street address. Replace personal locations with placeholders.'],
  [/\b(?:\d{3}-\d{2}-\d{4}|[a-z]{2}\d{6}[a-d])\b/i, 'Possible government identifier. Remove it rather than sharing it.'],
];
function draftWarnings(draft) {
  const text = fields.map(field => draft[field]).join('\n');
  return localScreenRules.filter(([pattern]) => pattern.test(text)).map(([, warning]) => warning);
}
function readSubmission() {
  const draft = Object.fromEntries(fields.map(field => [field, submissionForm.elements[field].value]));
  const limits = {title: 100, description: 400, category: 40, content: 12000};
  for (const field of fields) {
    const value = draft[field];
    if (!value.trim() || value.length > limits[field]) {
      const input = submissionForm.elements[field];
      input.setCustomValidity('Enter ' + field + ' (up to ' + limits[field] + ' characters).');
      input.reportValidity();
      return null;
    }
    draft[field] = value.trim();
  }
  return draft;
}
function checkDraftPrivacy(draft, status) {
  const warnings = draftWarnings(draft);
  if (!warnings.length) return true;
  status.textContent = warnings.join(' ') + ' This draft has not been sent.';
  return false;
}
submissionForm.addEventListener('input', event => {
  event.target.setCustomValidity?.('');
  if (fields.includes(event.target.name)) {
    draftVersion++;
    publicationConsent.checked = false;
    if (!reviewResult.hidden) reviewStatus.textContent = 'Draft changed since review. Review again if you want an updated assessment.';
  }
});
function changeContent(content) {
  submissionForm.elements.content.value = content;
  draftVersion++;
  publicationConsent.checked = false;
  reviewStatus.textContent = 'Draft changed. Check the updated content before submitting.';
}
function addText(tag, value, parent, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = String(value ?? '');
  parent.append(node);
  return node;
}
function displayReview(result, reviewedDraft) {
  resetReview();
  reviewResult.hidden = false;
  const value = Number(result.score);
  if (!Number.isFinite(value) || value < 0 || value > 100 || !Array.isArray(result.suggestions)) {
    resetReview();
    reviewStatus.textContent = 'The reviewer returned an invalid result. No changes have been made.';
    return;
  }
  addText('p', value + '/100', reviewResult, 'review-score');
  addText('p', result.summary, reviewResult);
  if (typeof result.model === 'string') addText('p', 'Model: ' + result.model, reviewResult, 'muted');
  for (const suggestion of result.suggestions.slice(0, 20)) {
    if (!suggestion || !['issue','original','replacement','reason'].every(key => typeof suggestion[key] === 'string')) continue;
    const panel = document.createElement('article');
    panel.className = 'review-suggestion';
    reviewResult.append(panel);
    addText('h4', suggestion.issue, panel);
    addText('p', suggestion.reason, panel);
    addText('p', 'Original', panel, 'muted');
    addText('pre', suggestion.original || '(No matching excerpt)', panel);
    addText('p', 'Suggested replacement', panel, 'muted');
    addText('pre', suggestion.replacement || '(Remove excerpt)', panel);
    const actions = document.createElement('div');
    actions.className = 'dialog-actions';
    panel.append(actions);
    const apply = addText('button', 'Accept change', actions, 'button secondary');
    apply.type = 'button';
    const reject = addText('button', 'Reject', actions, 'button secondary');
    reject.type = 'button';
    apply.addEventListener('click', () => {
      const current = submissionForm.elements.content.value;
      const first = current.indexOf(suggestion.original);
      if (!suggestion.original || first < 0 || current.indexOf(suggestion.original, first + suggestion.original.length) >= 0) {
        reviewStatus.textContent = 'This excerpt is missing or appears more than once. Edit the draft manually.';
        return;
      }
      changeContent(current.slice(0, first) + suggestion.replacement + current.slice(first + suggestion.original.length));
      apply.dataset.decided = reject.dataset.decided = 'true';
      apply.disabled = reject.disabled = true;
      addText('p', 'Applied to draft.', panel, 'muted');
    });
    reject.addEventListener('click', () => {
      apply.dataset.decided = reject.dataset.decided = 'true';
      apply.disabled = reject.disabled = true;
      addText('p', 'Rejected. Draft unchanged.', panel, 'muted');
    });
  }
  if (typeof result.revisedContent === 'string' && result.revisedContent.trim() && result.revisedContent.length <= 12000) {
    const full = document.createElement('article');
    full.className = 'review-suggestion';
    reviewResult.append(full);
    addText('h4', 'Full suggested rewrite (optional)', full);
    addText('p', 'Read this version before choosing whether to replace your draft.', full, 'muted');
    addText('pre', result.revisedContent, full);
    const use = addText('button', 'Replace draft with rewrite', full, 'button secondary');
    use.type = 'button';
    use.addEventListener('click', () => {
      if (submissionForm.elements.content.value !== reviewedDraft.content &&
          !window.confirm('Replace your current edited content with the full AI rewrite?')) return;
      changeContent(result.revisedContent);
      reviewResult.querySelectorAll('button').forEach(button => { button.dataset.decided = 'true'; button.disabled = true; });
    });
  }
  addText('p', 'You can edit the prompt directly above, accept selected changes or keep your original.', reviewResult, 'muted');
}
document.querySelector('#request-review').addEventListener('click', async () => {
  if (submissionBusy) return;
  if (!communitySubmissionsEnabled) { reviewStatus.textContent = 'Community review is paused.'; return; }
  if (!reviewConsent.checked) {
    reviewStatus.textContent = 'Confirm AI review consent before sending the draft.';
    reviewConsent.focus();
    return;
  }
  const draft = readSubmission();
  if (!draft || !checkDraftPrivacy(draft, reviewStatus)) return;
  resetReview();
  const version = draftVersion;
  setSubmissionBusy(true);
  reviewStatus.textContent = 'Reviewing your prompt…';
  try {
    const result = await api('/api/review', {method:'POST', data: {...draft, consent: true}});
    if (submissionDialog.open && version === draftVersion) displayReview(result, draft);
  } catch (error) {
    if (submissionDialog.open && version === draftVersion) reviewStatus.textContent = error.message + ' Your draft is unchanged.';
  } finally { setSubmissionBusy(false); }
});
submissionForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (submissionBusy) return;
  if (!communitySubmissionsEnabled) { submissionStatus.textContent = 'Community submissions are paused.'; return; }
  const draft = readSubmission();
  if (!draft || !publicationConsent.checked || !checkDraftPrivacy(draft, submissionStatus)) return;
  if (!window.confirm('Submit this exact draft for moderation and possible public publication under your username?')) return;
  setSubmissionBusy(true);
  submissionStatus.textContent = 'Submitting for publication…';
  try {
    const data = await api('/api/shots', {method:'POST', data: {...draft, consent: true}});
    submissionDialog.close();
    communitySort = 'mine';
    setView('community', false);
    submissionNotice = data.status === 'published'
      ? 'Your Shot is published.' : 'Your Shot has been submitted for moderation. It is not currently public.';
    communityStatus.textContent = submissionNotice;
  } catch (error) {
    submissionStatus.textContent = error.message + ' Your draft is unchanged.';
  } finally { setSubmissionBusy(false); }
});

async function openDeepLink() {
  const id = new URL(location.href).searchParams.get('shot');
  if (!id) return;
  if (!publicId(id)) { clearPublicUrl(); return; }
  const builtin = builtInShots.find(shot => shot.id === id);
  if (builtin) {
    openShot(builtin, discoverTab);
    return;
  }
  setView('community', false);
  try {
    const data = await api('/api/shots/' + encodeURIComponent(id));
    const shot = publicShot(data.shot);
    if (!shot || shot.id !== id) throw new Error('Not available');
    if (!detail.open && !publish.open && !accountDialog.open && !submissionDialog.open && view === 'community') {
      openShot(shot, communityTab);
    }
  } catch {
    clearPublicUrl();
    if (view === 'community') communityStatus.textContent = 'This shared Shot is no longer available.';
  }
}

render();
// The optional guide is available from the footer; never interrupt first use.
void refreshAccount();
void openDeepLink();

// OAuth callback carries only a generic status and no tokens. Clear it promptly.
const signInStatus = new URL(location.href).searchParams.get('signin');
if (signInStatus === 'success' || signInStatus === 'failed') {
  const url = new URL(location.href);
  url.searchParams.delete('signin');
  history.replaceState(null, '', url);
  void refreshAccount().then(() => openAccount(signInStatus === 'success' && account
    ? (account.alias.startsWith('member-') ? 'Choose your username to publish prompts.' : 'Signed in.')
    : 'Sign-in did not complete. Please try again.'));
}
void refreshProviders();
