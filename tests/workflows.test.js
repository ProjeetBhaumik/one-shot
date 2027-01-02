import test from 'node:test';
import assert from 'node:assert/strict';
import {chatLaunch,personalizePrompt,workflowFields} from '../shot-workflows.js';
import {rankShots} from '../retrieval.js';
import {starterShots} from '../starter-shots.js';
test('launch transfers only an untouched short public template; all other content uses the fixed URL',()=>{
  const publicTemplate='Review my writing';
  assert.equal(new URL(chatLaunch(publicTemplate,publicTemplate).href).searchParams.get('q'),publicTemplate);
  for(const [content,original] of [['synthetic private info',undefined],['modified prompt',publicTemplate],['x'.repeat(3000),'x'.repeat(3000)],['\uD800','\uD800']]){
    assert.deepEqual(chatLaunch(content,original),{href:'https://chatgpt.com/',copy:true});
  }
});
test('personalisation preserves base instructions and includes only bounded non-empty entered details',()=>{
  const fields=workflowFields('holiday-finder');
  const base='Original instructions';
  assert.equal(personalizePrompt(base,fields,['','','','']),base);
  const draft=personalizePrompt(base,fields,['London','','£800','']);
  assert.ok(draft.startsWith(base));
  assert.ok(draft.includes('London')&&draft.includes('£800'));
  assert.ok(!draft.includes('Dates and travellers'));
  assert.equal(workflowFields('unknown').length,0);
  assert.equal(workflowFields('__proto__').length,0);
  assert.equal(chatLaunch(draft,base).copy,true);
});
test('natural task search matches the four core curated workflows',()=>{
  for(const [query,id] of [
    ['find an affordable vacation with flights and accommodation','holiday-finder'],
    ['find a vacancy in my industry','job-search-agent'],
    ['critique my resume','cv-review-ats-audit'],
    ['buy products within my budget','shopping-research-agent'],
  ]) assert.equal(rankShots(query,starterShots)[0]?.shot.id,id,query);
  assert.equal(rankShots('unicorn interstellar teleportation',starterShots).length,0);
});
test('specific task searches suppress incidental mentions and support common everyday wording',()=>{
  assert.deepEqual(rankShots('holiday budget flights',starterShots).map(r=>r.shot.id),['holiday-finder']);
  assert.equal(rankShots('what should I cook with my leftovers',starterShots)[0]?.shot.id,'dinner-from-what-i-have');
  assert.equal(rankShots('writing a short story',starterShots)[0]?.shot.id,'make-a-scene-turn');
});
test('alternative assistants use official fixed destinations and never put prompt text in URLs',()=>{
  for(const [provider,url] of [['claude','https://claude.ai/new'],['gemini','https://gemini.google.com/app'],['javascript:alert(1)','https://chatgpt.com/'],['__proto__','https://chatgpt.com/']]){
    assert.deepEqual(chatLaunch('synthetic private context',undefined,provider),{href:url,copy:true});
    assert.deepEqual(chatLaunch('public template','public template',provider),{href:url,copy:true});
  }
});
test('finance taxonomy recognises alternative task language without publishing synthetic fixtures',()=>{
  const fixtures=[
    {id:'spending',title:'Audit my spending and cash flow',description:'Examine subscriptions and bills.',category:'Finance',content:'Reconcile expenses and transfers.'},
    {id:'company',title:'Research a listed company before investing',description:'Analyse its financial statements and valuation.',category:'Finance',content:'Compare evidence and risks.'}
  ];
  for(const [q,id] of [['analyse my expenses','spending'],['subscription audit','spending'],['research stocks','company']]){
    assert.equal(rankShots(q,[...starterShots,...fixtures])[0]?.shot.id,id,q);
  }
});

test('flagship local setups are explicitly saved, retained independently, bounded and deletable',async()=>{
  const {flagshipIds,setupKey,saveWorkflowSetup,readWorkflowSetup,workflowChecklist}=await import('../shot-workflows.js');
  const map=new Map();const storage={getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,value)};
  const [job,shopping,holiday]=flagshipIds;
  assert.ok(flagshipIds.every(id=>workflowChecklist(id).length===3));
  assert.equal(readWorkflowSetup(storage,job),null);
  assert.equal(saveWorkflowSetup(storage,job,['synthetic role','synthetic location']),true);
  assert.equal(saveWorkflowSetup(storage,holiday,['synthetic destination','x'.repeat(3000)]),true);
  assert.deepEqual(readWorkflowSetup(storage,job),['synthetic role','synthetic location','','','']);
  assert.equal(readWorkflowSetup(storage,holiday)[1].length,2000);
  assert.equal(saveWorkflowSetup(storage,'__proto__',['bad']),false);
  assert.equal(saveWorkflowSetup(storage,shopping,['','',42,'']),true);
  assert.equal(readWorkflowSetup(storage,shopping),null);
  const personalized=personalizePrompt('Original',workflowFields(job),readWorkflowSetup(storage,job));
  assert.equal(chatLaunch(personalized,'Original').copy,true);
  assert.equal(saveWorkflowSetup(storage,job,[]),true);
  assert.equal(readWorkflowSetup(storage,job),null);
  assert.ok(readWorkflowSetup(storage,holiday));
  map.set(setupKey,'broken');assert.equal(saveWorkflowSetup(storage,shopping,['test']),false);assert.equal(map.get(setupKey),'broken');
});

test('a free-text search brief is bounded, included without duplicate entry, and never eligible for URL prefill',()=>{
  const base='Original';
  const fields=workflowFields('shopping-research-agent');
  const brief='Help me find a £700 laptop that can run CAD';
  const result=personalizePrompt(base,fields,[],brief);
  assert.ok(result.includes(brief));
  assert.ok(!result.includes('What are you buying?'));
  assert.equal(chatLaunch(result,base).href,'https://chatgpt.com/');
  assert.equal(personalizePrompt(base,fields,[],'  '),base);
  const long=personalizePrompt(base,fields,[],'x'.repeat(2500));
  assert.ok(long.includes('x'.repeat(2000)));
  assert.ok(!long.includes('x'.repeat(2001)));
  assert.match(personalizePrompt(base,fields,['Old product'],brief),/conflicts with saved details/);
});

test('career reuse is scoped to supported workflows, excludes prior applications and salary, and does not alter stored setup',async()=>{
  const {careerContext,withCareerContext,saveWorkflowSetup,readWorkflowSetup}=await import('../shot-workflows.js');
  const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
  assert.equal(careerContext(storage,'cv-review-ats-audit'),null);
  saveWorkflowSetup(storage,'job-search-agent',['Synthetic role','Synthetic region','Synthetic experience','excluded salary','excluded applications']);
  const before=JSON.stringify([...map]);
  for(const id of ['cv-review-ats-audit','cover-letter-from-evidence']){
    const c=careerContext(storage,id); const p=withCareerContext('Base',c);
    assert.match(p,/Synthetic role/);assert.match(p,/Synthetic experience/);assert.doesNotMatch(p,/excluded salary|excluded applications/);
    assert.match(p,/Never turn preferences or unverified background into achievements/);
    assert.equal(chatLaunch(p,'Base').copy,true);
  }
  assert.equal(careerContext(storage,'job-search-agent'),null);
  assert.equal(careerContext(storage,'__proto__'),null);
  assert.equal(withCareerContext('Base',null),'Base');
  assert.equal(JSON.stringify([...map]),before);
  assert.ok(readWorkflowSetup(storage,'job-search-agent'));
  saveWorkflowSetup(storage,'job-search-agent',[]);
  assert.equal(careerContext(storage,'cover-letter-from-evidence'),null);
});

test('each flagship has compact fictional example rows, no links or private user data',async()=>{
  const {flagshipIds,workflowExampleRows}=await import('../shot-workflows.js');
  for(const id of flagshipIds){
    const rows=workflowExampleRows(id);assert.equal(rows.length,2);
    assert.ok(rows.every(row=>row.length<200&&!row.includes('https://')));
  }
  assert.deepEqual(workflowExampleRows('__proto__'),[]);
});
