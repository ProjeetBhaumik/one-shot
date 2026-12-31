import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {workspaceKey,workspaceKinds,workspaceConfig,workspaceKind,readWorkspace,writeWorkspace,makeRecord,updateRecord,possibleDuplicate,parseAIRecords,planImport,backupWorkspace,restoreWorkspace,jobSearchContext,workspacePrompt,workspaceFollowupPrompt,researchWarnings,safeRecordUrl,maxRecords} from '../workspace.js';
import {chatLaunch} from '../shot-workflows.js';
const now='2026-01-01T00:00:00.000Z';
const job=(id,overrides={})=>makeRecord('jobs',{title:'Software engineer',source:'Example company',location:'London',reference:'role-1',...overrides},id,now);
const store=()=>{const map=new Map();return {getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,value)};};
test('four supported workflows roundtrip through local storage with independent statuses',()=>{
  const storage=store();const records=workspaceKinds.map((kind,i)=>makeRecord(kind,{title:'Example '+i,source:'Example',status:workspaceConfig(kind).statuses.at(-1)},'id-'+i,now));
  assert.deepEqual(readWorkspace(storage),[]);writeWorkspace(storage,records);
  assert.deepEqual(readWorkspace(storage),records);
  for(const kind of workspaceKinds)assert.equal(workspaceKind(workspaceConfig(kind).shot),kind);
  assert.equal(workspaceKind('unknown'),null);
  assert.throws(()=>makeRecord('jobs',{title:'Example'},'id',now),/company/);
});
test('AI imports validate fields, reject unsafe links and always mark records Saved',()=>{
  const [record]=parseAIRecords('jobs','```json\n[{"title":"Role","source":"Company","status":"Applied","checkedOn":"2026-01-01"}]\n```');
  assert.equal(record.status,'Saved');assert.equal(record.checkedOn,'2026-01-01');
  assert.deepEqual(parseAIRecords('jobs','[]'),[]);
  for(const data of ['[{}]','{}','[{"title":"x","source":"example","checkedOn":"2026-02-30"}]','[{"title":"x","source":"example","url":"javascript:alert(1)"}]','[{"title":"x","source":"example","notes":1}]'])assert.throws(()=>parseAIRecords('jobs',data));
  for(const url of ['http://example.com','https://user:pass@example.com','https://example.com/?token=abc','https://example.com/#access_token=abc','https://example.com/?X-Amz-Signature=abc'])assert.throws(()=>safeRecordUrl(url));
  assert.equal(safeRecordUrl('https://example.com/job?id=123'),'https://example.com/job?id=123');
});
test('duplicates do not overwrite records or collapse distinct vacancies',()=>{
  const original=job('one',{status:'Applied'});
  const duplicate=job('two',{title:'Different title'});
  const distinct=job('three',{reference:'role-2'});
  assert.equal(possibleDuplicate(original,duplicate),true);
  assert.equal(possibleDuplicate(original,distinct),false);
  assert.deepEqual(planImport([original],[duplicate,distinct,distinct]),{added:[distinct],duplicates:[{item:duplicate,match:original},{item:distinct,match:distinct}]});
  assert.equal(original.status,'Applied');
});
test('edits reject a stale record and backup restores merge without overwriting',()=>{
  const original=job('one');const edited=updateRecord([original],original,{...original,status:'Interview'},now)[0];
  assert.equal(edited.status,'Interview');assert.throws(()=>updateRecord([edited],original,original,now),/changed/);
  const backup=backupWorkspace([original,job('two',{reference:'role-2'})]);
  assert.deepEqual(restoreWorkspace([edited],backup),{records:[edited,job('two',{reference:'role-2'})],added:1,skipped:1});
  const storage=store();storage.setItem(workspaceKey,'broken');assert.throws(()=>readWorkspace(storage));assert.equal(storage.getItem(workspaceKey),'broken');
  assert.throws(()=>writeWorkspace(storage,Array.from({length:maxRecords+1},(_,i)=>job('x-'+i))),/limit/);
});
test('tracker context is opt-in, bounded, and excludes private fields from AI prompts and launch URLs',()=>{
  const records=Array.from({length:105},(_,i)=>job('id-'+i,{notes:'CONFIDENTIAL_NOTES',cost:'PRIVATE_SALARY',url:'https://example.com/private'}));
  assert.equal(jobSearchContext(records).length,100);
  const base='Find jobs';assert.equal(workspacePrompt(base,'jobs'),base);
  const formatted=workspacePrompt(base,'jobs',{format:true});assert.match(formatted,/ONE SHOT RESULT EXPORT/);assert.doesNotMatch(formatted,/Example company/);
  const personal=workspacePrompt(base,'jobs',{format:true,tracker:records});
  assert.match(personal,/Example company/);assert.doesNotMatch(personal,/CONFIDENTIAL_NOTES|PRIVATE_SALARY|example\.com\/private/);
  assert.equal(chatLaunch(personal,base).href,'https://chatgpt.com/');
  assert.doesNotMatch(workspacePrompt(base,'shopping',{tracker:records}),/Example company/);
});
test('workspace UI uses existing HTML controls and no network or HTML injection APIs',async()=>{
  const ui=await readFile(new URL('../workspace-ui.js',import.meta.url),'utf8');
  const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
  for(const m of ui.matchAll(/byId\('([^']+)'\)/g))assert.ok(html.includes('id="'+m[1]+'"'),m[1]);
  assert.doesNotMatch(ui,/\bfetch\(|XMLHttpRequest|\.innerHTML\s*=|\.outerHTML\s*=|insertAdjacentHTML|sendBeacon/);
});

test('full responses import a single JSON result block, never ambiguous or invalid blocks',()=>{
  const text='Here are the findings.\r\n\r\n```json\r\n[{"title":"Role","source":"Company"}]\r\n```\r\nCheck the source.';
  assert.equal(parseAIRecords('jobs',text)[0].title,'Role');
  assert.deepEqual(parseAIRecords('jobs','No matches.\n```\n[]\n```'),[]);
  assert.throws(()=>parseAIRecords('jobs','```json\n[]\n```\n```json\n[]\n```'),/exactly one/);
  assert.throws(()=>parseAIRecords('jobs','```json\n[broken]\n```'),/invalid/);
  assert.throws(()=>parseAIRecords('jobs','Look here: []'),/exactly one/);
});
test('follow-up prompts contain only selected safe context and never launch private data via URLs',()=>{
  for(const kind of workspaceKinds){
    const entry=makeRecord(kind,{title:'Selected item',source:'Example',notes:'CONFIDENTIAL_NOTES',url:'https://example.com/private',cost:'OLD_TOTAL'},'entry',now);
    const prompt=workspaceFollowupPrompt(kind,[entry]);
    assert.match(prompt,/Selected item/);
    assert.doesNotMatch(prompt,/CONFIDENTIAL_NOTES|example\.com\/private/);
    assert.equal(prompt.includes('OLD_TOTAL'),kind==='shopping'||kind==='travel');
    assert.equal(chatLaunch(prompt,'public').href,'https://chatgpt.com/');
  }
  assert.throws(()=>workspaceFollowupPrompt('jobs',[]),/Select/);
  assert.throws(()=>workspaceFollowupPrompt('cv',[job('one')]),/Select/);
  assert.throws(()=>workspaceFollowupPrompt('jobs',Array(5).fill(job('one'))),/Select/);
});

test('research recheck reminders flag missing, old and future evidence without treating recent as verified',()=>{
 const today='2026-01-08';
 const ready=job('ready',{checkedOn:'2026-01-07',url:'https://example.com/job'});
 assert.deepEqual(researchWarnings(ready,today),[]);
 assert.deepEqual(researchWarnings(job('old',{checkedOn:'2026-01-01',url:'https://example.com/job'}),today),['Checked date is at least 7 days old']);
 assert.deepEqual(researchWarnings(job('future',{checkedOn:'2026-01-09'}),today),['No source link recorded','Checked date is in the future']);
 assert.deepEqual(researchWarnings(job('closed',{status:'Rejected'}),today),[]);
 const item=makeRecord('shopping',{title:'Example product'},'item',now);
 assert.deepEqual(researchWarnings(item,today),['No source link recorded','No checked date recorded','Total cost not recorded']);
 assert.deepEqual(researchWarnings(makeRecord('cv',{title:'Example CV'},'cv',now),today),[]);
});

test('all-in cost calculation uses exact minor units and compares only complete same-currency inputs',async()=>{
  const {compareCosts,amountInMinorUnits}=await import('../workspace.js');
  assert.equal(amountInMinorUnits('0.29'),29);
  assert.equal(amountInMinorUnits(' 100.1 '),10010);
  for(const value of ['', 'NaN', '-1', '1e3', '10.001', '£40', '1,000', '999999999',null])assert.equal(amountInMinorUnits(value),null);
  const result=compareCosts('GBP','105.00',[
    {base:'90.10',extras:'15.20',discount:'0.30'},
    {base:'99.99',extras:'12',discount:'0'},
    {base:'100',extras:'5',discount:'0'}
  ]);
  assert.deepEqual(result,{complete:true,rows:[
    {total:10500,headroom:0,difference:0},
    {total:11199,headroom:-699,difference:699},
    {total:10500,headroom:0,difference:0}
  ]});
  const incomplete=compareCosts('EUR','',[
    {base:'1',extras:'0',discount:'0'},
    {base:'2',extras:'',discount:'0'}
  ]);
  assert.equal(incomplete.complete,false);
  assert.equal(incomplete.rows[0].difference,null);
  assert.equal(incomplete.rows[0].headroom,null);
  assert.equal(incomplete.rows[1].total,null);
  assert.equal(compareCosts('GBP','0',[{base:'1',extras:'0',discount:'2'}]).rows[0].total,null);
  assert.throws(()=>compareCosts('','',[]),/currency/);
  assert.throws(()=>compareCosts('GBP','-1',[{}]),/budget/);
  assert.throws(()=>compareCosts('GBP','',Array(5).fill({})),/Select/);
});
