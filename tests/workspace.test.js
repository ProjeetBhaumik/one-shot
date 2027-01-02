import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {workspaceKey,workspaceKinds,workspaceConfig,workspaceKind,readWorkspace,writeWorkspace,makeRecord,updateRecord,possibleDuplicate,parseAIRecords,planImport,backupWorkspace,restoreWorkspace,jobSearchContext,workspacePrompt,workspaceImportRecoveryPrompt,workspaceFollowupPrompt,planResearchImport,selectNewImports,applyResearchUpdates,researchWarnings,safeRecordUrl,maxRecords} from '../workspace.js';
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
  assert.match(personal,/Included 100 of 105 job records/);
  assert.match(personal,/relative to the supplied tracker/);
  assert.match(personal,/Do not infer changes in salary or listing status/);
  assert.match(personal,/or infer an application outcome from a listing closing/);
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

test('research updates require explicit choice, preserve status and notes, and retain price evidence history',async()=>{
  const {planResearchImport,applyResearchUpdates}=await import('../workspace.js');
  const original=makeRecord('shopping',{title:'Example model',source:'Example retailer',location:'Blue 128 GB',reference:'SKU123',cost:'GBP 120',checkedOn:'2026-01-01',url:'https://example.com/item',notes:'Private decision',status:'Watch'},'example',now);
  const [incoming]=parseAIRecords('shopping',JSON.stringify([{...original,cost:'GBP 100',checkedOn:'2026-01-03',notes:'Public current offer',status:'Purchased'}]));
  const plan=planResearchImport([original],[incoming],'2026-01-03');
  assert.equal(plan.added.length,0);assert.equal(plan.updates.length,1);
  assert.deepEqual(applyResearchUpdates([original],plan,[],now),[original]);
  const updated=applyResearchUpdates([original],plan,['example'],'2026-01-03T00:00:00Z')[0];
  assert.equal(updated.status,'Watch');assert.equal(updated.notes,'Private decision');
  assert.equal(updated.cost,'GBP 100');assert.equal(updated.createdAt,original.createdAt);
  assert.deepEqual(updated.researchHistory.map(e=>e.cost),['GBP 120','GBP 100']);
  assert.equal(updated.researchHistory[1].evidence,'Public current offer');
  assert.equal(planResearchImport([updated],[incoming],'2026-01-03').updates.length,0);
  assert.throws(()=>applyResearchUpdates([updated],plan,['example'],now),/changed/);
  assert.throws(()=>applyResearchUpdates([original],plan,['unknown'],now),/selection/);
  const manuallyEdited=updateRecord([updated],updated,{...updated,status:'Purchased'},now)[0];
  assert.deepEqual(manuallyEdited.researchHistory,updated.researchHistory);
  assert.deepEqual(restoreWorkspace([],backupWorkspace([manuallyEdited])).records,[manuallyEdited]);
  const storage=store();const {researchHistory,...legacy}=original;
  storage.setItem(workspaceKey,JSON.stringify([legacy]));assert.deepEqual(readWorkspace(storage),[original]);
});

test('rechecks fail closed on ambiguous matches, incomplete identity, repeat input, stale or future evidence',async()=>{
  const {planResearchImport,applyResearchUpdates}=await import('../workspace.js');
  const saved=job('one',{checkedOn:'2026-01-03',status:'Applied',cost:'Old salary'});
  const fresh={...saved,checkedOn:'2026-01-04',url:'https://example.com/current',notes:'New evidence',cost:''};
  const check=(records,entries)=>planResearchImport(records,entries,'2026-01-04');
  for(const incoming of [
    {...fresh,title:'Different role'}, {...fresh,reference:''}, {...fresh,location:''},
    {...fresh,checkedOn:'2026-01-02'}, {...fresh,checkedOn:'2026-01-05'},
    {...fresh,checkedOn:''}, {...fresh,url:''}, {...fresh,notes:''}, {...fresh,notes:'x'.repeat(1001)}
  ])assert.equal(check([saved],[incoming]).updates.length,0,JSON.stringify(incoming));
  assert.equal(check([saved,job('two')],[fresh]).updates.length,0);
  assert.equal(check([saved],[fresh,fresh]).updates.length,0);
  const applied=applyResearchUpdates([saved],check([saved],[fresh]),['one'],now)[0];
  assert.equal(applied.cost,'');assert.equal(applied.researchHistory[0].cost,'Old salary');
  assert.equal(applied.status,'Applied');
  const noVariant=makeRecord('shopping',{title:'Example',source:'Example shop',reference:'SKU',url:'https://example.com/x'},'item',now);
  assert.equal(check([noVariant],[{...noVariant,checkedOn:'2026-01-04',notes:'Evidence'}]).updates.length,0);
  const cv=makeRecord('cv',{title:'CV review',source:'Example company'},'cv',now);
  assert.equal(check([cv],[{...cv,checkedOn:'2026-01-04',url:'https://example.com/x'}]).updates.length,0);
});

test('research history is bounded and is not copied to assistant prompts',async()=>{
  const {planResearchImport,applyResearchUpdates}=await import('../workspace.js');
  let record=job('one',{notes:'PERSONAL_SECRET',checkedOn:'2026-01-01'});
  for(let day=2;day<=6;day++){
    const date='2026-01-0'+day;
    const input={...record,checkedOn:date,cost:'Salary '+day,url:'https://example.com/x',notes:'PRIVATE_HISTORICAL_EVIDENCE '+day};
    const plan=planResearchImport([record],[input],date);
    record=applyResearchUpdates([record],plan,['one'],date+'T00:00:00Z')[0];
  }
  assert.equal(record.researchHistory.length,3);
  assert.deepEqual(record.researchHistory.map(r=>r.checkedOn),['2026-01-04','2026-01-05','2026-01-06']);
  const prompt=workspaceFollowupPrompt('jobs',[record]);
  assert.match(prompt,/OPTIONAL ONE SHOT RESEARCH UPDATE/);
  assert.doesNotMatch(prompt,/PRIVATE_HISTORICAL_EVIDENCE|PERSONAL_SECRET|https:\/\/example.com\/x/);
  const invalid={...record,researchHistory:[{cost:'1',url:'javascript:alert(1)',checkedOn:'2026-01-01',evidence:''}]};
  assert.throws(()=>writeWorkspace(store(),[invalid]),/HTTPS/);
});

test('selected job seeds CV and application tasks without including private notes, links or status',async()=>{
 const {careerTaskBrief}=await import('../workspace.js');
 const r=job('sample',{notes:'private note',cost:'private salary',url:'https://example.com/private-path',status:'Applied'});
 for(const id of ['cv-review-ats-audit','cover-letter-from-evidence']){
   const brief=careerTaskBrief(r,id);
   assert.match(brief,/Software engineer/);assert.match(brief,/Example company/);assert.match(brief,/role-1/);
   assert.doesNotMatch(brief,/private note|private salary|private-path|Applied/);
   assert.match(brief,/current job description and relevant CV evidence/);
   assert.equal(chatLaunch(brief,'Original').copy,true);
 }
 assert.throws(()=>careerTaskBrief(r,'holiday-finder'),/Select/);
 assert.throws(()=>careerTaskBrief({...r,kind:'shopping'},'cv-review-ats-audit'),/Select/);
 assert.equal(r.status,'Applied');
});

test('two successive job searches retain application status and import only new distinct references by default',()=>{
  const storage=store();
  const input=JSON.stringify([{title:'Engineer',source:'Example employer',location:'London',reference:'req-a',notes:'Initial evidence',status:'Applied'}]);
  const initial=parseAIRecords('jobs',input);
  const saved=makeRecord('jobs',initial[0],'first',now);
  const applied=updateRecord([saved],saved,{...saved,status:'Applied',notes:'PRIVATE_INTERVIEW_NOTES'},now);
  writeWorkspace(storage,applied);
  const prompt=workspacePrompt('Discover matching roles','jobs',{format:true,tracker:readWorkspace(storage)});
  assert.match(prompt,/req-a/);assert.match(prompt,/"status": "Applied"/);
  assert.match(prompt,/history may be incomplete/);assert.match(prompt,/Do not add unchanged tracked roles/);
  assert.doesNotMatch(prompt,/PRIVATE_INTERVIEW_NOTES/);
  const second=parseAIRecords('jobs',JSON.stringify([
    {title:'Engineer',source:'Example employer',location:'London',reference:'req-a'},
    {title:'Engineer',source:'Example employer',location:'London',reference:'req-b',status:'Interview'}
  ]));
  const plan=planResearchImport(readWorkspace(storage),second);
  assert.equal(plan.skipped.length,1);assert.equal(plan.updates.length,0);
  assert.deepEqual(plan.added.map(r=>r.reference),['req-b']);
  const final=[...applyResearchUpdates(applied,plan,[]),...plan.added.map(r=>makeRecord('jobs',r,'second',now))];
  writeWorkspace(storage,final);
  assert.deepEqual(readWorkspace(storage).map(r=>[r.reference,r.status]),[['req-a','Applied'],['req-b','Saved']]);
  assert.equal(readWorkspace(storage)[0].notes,'PRIVATE_INTERVIEW_NOTES');
});


test('selected new jobs retain preview order, reject stale indexes, and do not change applied records',()=>{
  const applied=job('a',{status:'Applied',notes:'private notes'});
  const incoming=parseAIRecords('jobs',JSON.stringify([
    {title:'Software engineer',source:'Example company',location:'London',reference:'role-1'},
    {title:'Software engineer',source:'Example company',location:'London',reference:'role-2'},
    {title:'Data engineer',source:'Example company',location:'London',reference:'role-3'}
  ]));
  const plan=planResearchImport([applied],incoming,'2026-01-03');
  assert.deepEqual(selectNewImports(plan,[1,0]).map(x=>x.reference),['role-2','role-3']);
  const chosen=selectNewImports(plan,[1]);
  assert.deepEqual(chosen.map(x=>x.reference),['role-3']);
  assert.deepEqual(selectNewImports(plan,[]),[]);
  for(const indexes of [[-1],[2],[0,0],[0.5]])assert.throws(()=>selectNewImports(plan,indexes),/Invalid new-entry selection/);
  const storage=store();writeWorkspace(storage,[applied,...chosen.map(x=>makeRecord('jobs',x,'new',now))]);
  const after=readWorkspace(storage);
  assert.deepEqual(after.map(x=>[x.reference,x.status]),[['role-1','Applied'],['role-3','Saved']]);
  const updated=updateRecord(after,after[0],{...after[0],status:'Interview'},'2026-01-02T00:00:00Z');
  assert.equal(updated[0].notes,'private notes');assert.equal(updated[0].status,'Interview');
  assert.equal(updated[0].createdAt,after[0].createdAt);assert.equal(updated[1].status,'Saved');
  assert.throws(()=>updateRecord(updated,after[0],{...after[0],status:'Rejected'}),/changed/);
});


test('repeat searches prioritise older submitted applications over newer saved leads at the context cap',()=>{
 const submitted=job('submitted',{title:'Prior application',status:'Rejected'});
 const records=Array.from({length:105},(_,i)=>makeRecord('jobs',{title:'New lead '+i,source:'Example',status:'Saved'},'lead-'+i,'2026-02-01T00:00:00.000Z'));
 const context=jobSearchContext([...records,submitted]);
 assert.equal(context.length,100);
 assert.equal(context[0].title,'Prior application');
 assert.equal(context[0].status,'Rejected');
 assert.match(workspacePrompt('Find jobs','jobs',{tracker:[...records,submitted]}),/Included 100 of 106.*applications and outcomes first/);
 assert.equal(records.length,105);
});

test('result recovery works across all flagship workflows without exposing personal context',()=>{
  for(const kind of workspaceKinds){
    const helper=workspaceImportRecoveryPrompt(kind);
    assert.match(helper,/previous answer/);
    assert.match(helper,/Do not perform new research/);
    assert.match(helper,/exactly one JSON array/);
    assert.match(helper,/use empty strings for unknown optional data/);
    assert.doesNotMatch(helper,/Example company|CONFIDENTIAL_NOTES|PRIVATE_SALARY/);
    assert.match(workspacePrompt('Task',kind,{format:true}),/ONE SHOT RESULT EXPORT/);
    assert.doesNotMatch(workspacePrompt('Task',kind),/ONE SHOT RESULT EXPORT/);
  }
  assert.match(workspaceImportRecoveryPrompt('jobs'),/Exclude conditional leads, uncertain duplicates/);
  assert.match(workspaceImportRecoveryPrompt('jobs',{updatesOnly:true}),/Do not add new entries/);
  assert.match(workspaceImportRecoveryPrompt('shopping',{updatesOnly:true}),/exactly/);
  assert.throws(()=>workspaceImportRecoveryPrompt('unknown'),/supported workspace/);
});

test('one standalone trailing array after prose imports without guessing; ambiguity and invalid data fail closed',()=>{
  const valid='[{"title":"Example role","source":"Example employer","status":"Applied"}]';
  const [r]=parseAIRecords('jobs','Here is the shortlist.\n\n'+valid);
  assert.equal(r.title,'Example role');assert.equal(r.status,'Saved');
  assert.deepEqual(parseAIRecords('jobs','No matching roles.\n[]'),[]);
  for(const response of [
    'Two arrays:\n[]\n'+valid,
    'Two arrays:\n```json\n[]\n```\n'+valid,
    'Here is one.\n'+valid+'\nFurther commentary.',
    'Here is one.\n[broken]',
    'Here is one.\n[{"title":"x","source":"y","url":"javascript:alert(1)"}]',
    'Here is one.\n~~~json\n'+valid+'\n~~~'
  ])assert.throws(()=>parseAIRecords('jobs',response));
});
