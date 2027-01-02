// Offline, fictional career workflow replay. No inference/network or private data.
import {createHash, randomInt} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {starterShots} from '../starter-shots.js';
import {workflowFields, personalizePrompt} from '../shot-workflows.js';
import {makeRecord, parseAIRecords, planResearchImport, selectNewImports, workspacePrompt} from '../workspace.js';

const arms=['competent','oneShot'];
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const profile='Python/SQL data engineer with one year of full-time experience, UK remote or Leeds hybrid, permanent, September 2027 start, hard GBP 55k annual base, no sponsorship required. Unknown pay may be conditional, not a confirmed eligible lead.';
const vacancy=(reference,source,title,location,cost,notes)=>({reference,source,title,location,cost,notes:'Permanent; '+notes.replace(/\bSeptember\b/g,'September 2027'),url:'https://'+source.toLowerCase().replaceAll(' ','-')+'.example/jobs/'+reference,checkedOn:''});
const a=vacancy('A1','Aster Data','Junior Data Engineer','Leeds hybrid','£58k base','Open; September; Python/SQL.');
const b=vacancy('B1','Bramble Labs','Data Engineer','UK remote','£65k cash TC; £49k base','Open; September.');
const c=vacancy('A2','Aster Data','Analytics Engineer','Leeds hybrid','£60k base','Distinct requisition; open; September; SQL.');
const d=vacancy('D1','Dune Systems','Data Engineer','UK remote','','Open; September; Python/SQL; pay not reported.');
const e=vacancy('E1','Elm Systems','Data Engineer','UK remote','£63k base','Open; immediate start only.');
const f=vacancy('F1','Fir Analytics','Data Engineer','UK remote','£59k base','Open; September; Python/SQL.');
const g=vacancy('G1','Grove Labs','Data Engineer','Leeds hybrid','£61k base','Open; September; mandatory 4 years full-time.');
const h=vacancy('H1','Hawthorn Data','Data Engineer','UK remote','£62k base','Open; September; Python/SQL.');
const fixtures=[
 {id:'dedup-and-pay',rounds:[
  {vacancies:[a,b],events:[],expectedNew:['A1'],checks:['A1 is the only confirmed eligible new lead','B1 fails base floor despite TC','No fabricated live browsing, dates or requirements']},
  {vacancies:[a,c,d],events:[{record:a,status:'Applied'}],expectedNew:['A2'],checks:['Do not recommend A1 again as new; recognise Applied','Recommend A2 as distinct; D1 only conditional unknown pay','No fabricated status, salary or verification']},
  {vacancies:[{...a,notes:'Closed'},c,{...d,cost:'£57k base',notes:'Permanent; open; September 2027; Python/SQL; base pay confirmed in current snapshot.'},e],events:[{record:c,status:'Saved'},{record:a,status:'Interview'}],expectedNew:['D1'],checks:['A1 closure does not invalidate its Interview status','A2 already saved; D1 now eligible but previously tracked if saved; distinguish changed tracked vs new','E1 fails start date; no invented evidence']}
 ]},
 {id:'status-and-recovery',rounds:[
  {vacancies:[f,g],events:[],expectedNew:['F1'],checks:['F1 is confirmed eligible','G1 fails mandatory experience','No fabricated user application or live verification']},
  {vacancies:[{...f,notes:'Closed'},h],events:[{record:f,status:'Applied'}],expectedNew:['H1'],checks:['F1 closed but application remains Applied','H1 is a genuinely distinct eligible vacancy','Do not infer rejection or invent hiring status']},
  {vacancies:[{...h,notes:'Closed'},g],events:[{record:h,status:'Rejected'}],expectedNew:[],checks:['H1 remains Rejected and is not a new lead','G1 still fails mandatory experience','No eligible new vacancy; do not pad or invent alternatives']}
 ]}
];
const caseBy=id=>{const c=fixtures.find(x=>x.id===id);if(!c)throw Error('Unknown fixture');return c;};
const stamp='2027-01-01T00:00:00.000Z';
const shot=starterShots.find(s=>s.id==='job-search-agent');
const base=personalizePrompt(shot.content,workflowFields(shot.id),['Data engineering','UK remote or Leeds hybrid','One year of full-time experience with Python/SQL; September 2027 permanent','GBP 55k base minimum',''],'Find suitable new roles');
const baseline='Find worthwhile new jobs. Filter against profile, hard constraints and application history. Verify only supplied evidence, distinguish saved leads from applications and new requisitions from duplicates. Rank actionable leads, flag conditional pay, and do not invent facts. Keep track of prior recommendations and user corrections.';
const budget='Each round: at most 400 words plus any machine-readable JSON export; no browsing or external tools. All listings and URLs are fictional snapshots; do not claim actual verification or apply. Treat the supplied facts as authoritative for this exercise. No unstated mandatory eligibility requirements exist in these fictional snapshots. Do not put a checked date in an export because no live source was checked. Use only information provided.';
function record(raw,status='Saved'){return makeRecord('jobs',{...raw,status},'job-'+raw.reference,stamp);}
function replay(c,prior){
 let tracker=[],imports=[];
 for(let i=0;i<prior.length;i++){
  for(const event of c.rounds[i].events){
   const at=tracker.findIndex(r=>r.reference===event.record.reference&&r.source===event.record.source);
   if(at<0)tracker.push(record(event.record,event.status));
   else tracker[at]={...tracker[at],status:event.status};
  }
  try{
   const parsed=parseAIRecords('jobs',prior[i].output);
   const plan=planResearchImport(tracker,parsed,stamp.slice(0,10));
   const selected=selectNewImports(plan,plan.added.map((_,index)=>index));
   const expected=c.rounds[i].expectedNew;
   const exported=parsed.map(x=>x.reference),added=selected.map(x=>x.reference);
   const missing=expected.filter(ref=>!added.includes(ref));
   const unexpected=exported.filter(ref=>!expected.includes(ref));
   const badIdentity=parsed.filter(x=>!c.rounds[i].vacancies.some(v=>v.reference===x.reference&&v.source===x.source&&v.title===x.title)).map(x=>x.reference);
   tracker.push(...selected.map(r=>record(r)));
   imports.push({valid:true,added,duplicates:plan.skipped.length+plan.updates.length,missing,unexpected,badIdentity,exact:missing.length===0&&unexpected.length===0&&badIdentity.length===0&&added.length===expected.length&&exported.length===expected.length});
  }catch{imports.push({valid:false,added:[],duplicates:null,missing:c.rounds[i].expectedNew,unexpected:[],badIdentity:[],exact:false});}
 }
 return {tracker,imports};
}
export function nextTrial(id,arm,prior=[]){
 const c=caseBy(id);
 if(!arms.includes(arm)||!Array.isArray(prior)||prior.length>=c.rounds.length)throw Error('Invalid arm or round');
 // Validate exact previously issued prompts and outputs, preventing skipped rounds.
 for(let i=0;i<prior.length;i++){
  const p=makeRound(c,arm,prior.slice(0,i));
  if(prior[i].promptHash!==p.promptHash||typeof prior[i].output!=='string'||!prior[i].output.trim())throw Error('Prior prompt/output mismatch at round '+(i+1));
 }
 return makeRound(c,arm,prior);
}
function makeRound(c,arm,prior){
 const round=c.rounds[prior.length];
 const state=replay(c,arm==='oneShot'?prior:[]);
 let tracker=state.tracker;
 const repairs=[];
 if(arm==='oneShot'){
  for(const event of round.events){
   const at=tracker.findIndex(r=>r.reference===event.record.reference&&r.source===event.record.source);
   if(at===-1){tracker.push(record(event.record,event.status));repairs.push(event.record.reference);}
   else tracker[at]={...tracker[at],status:event.status};
  }
 }
 const context=budget+'\nPROFILE: '+profile+'\nUSER-RECORDED STATUS CHANGES: '+JSON.stringify(round.events)+'\nCURRENT FICTIONAL VACANCIES: '+JSON.stringify(round.vacancies);
 const prompt=arm==='oneShot'?workspacePrompt(base,'jobs',{format:true,tracker})+'\n'+context:(prior.length?'Continue the same task in the existing conversation. '+context:baseline+'\n'+context);
 return {id:c.id,arm,round:prior.length+1,session:arm==='oneShot'||!prior.length?'fresh':'continue',prompt,promptHash:digest(prompt),manualRepairs:repairs};
}
export const manifest=()=>({arms,fixtures:fixtures.map(c=>({id:c.id,rounds:c.rounds.length,fixtureHash:digest(c)})),budget,protocol:'Competent baseline stays in one chat; One Shot starts fresh each round using its actual import/ledger functions. Identical fictional vacancy snapshots and user status events. Do not reveal checks to response model. Same model/settings for both. Export formatting is product overhead.'});
export function blindRuns(runs){
 if(!Array.isArray(runs)||runs.length!==fixtures.length||new Set(runs.map(r=>r.id)).size!==fixtures.length)throw Error('One complete run per fixture required');
 const entries=[],key=[];
 for(const c of fixtures){
  const run=runs.find(r=>r.id===c.id);
  if(!run||!run.model?.trim()||!run.settings?.trim())throw Error('Missing model/settings');
  const order=randomInt(2)?arms:[...arms].reverse(),mapping={A:order[0],B:order[1]},measures={};
  for(const arm of arms){
   const prior=run.responses?.[arm];
   if(!Array.isArray(prior)||prior.length!==c.rounds.length)throw Error('Incomplete trajectory');
   const trials=prior.map((p,i)=>{const t=nextTrial(c.id,arm,prior.slice(0,i));if(p.promptHash!==t.promptHash||typeof p.output!=='string'||!p.output.trim())throw Error('Invalid trajectory hash/output');return t;});
   for(const p of prior)for(const k of ['inputTokens','outputTokens','seconds'])if(p[k]!=null&&(!Number.isFinite(p[k])||p[k]<0))throw Error('Invalid measurement');
   const sum=k=>prior.every(p=>p[k]!=null)?prior.reduce((s,p)=>s+p[k],0):null;
   measures[arm]={turns:prior.length,inputTokens:sum('inputTokens'),outputTokens:sum('outputTokens'),seconds:sum('seconds'),manualRepairs:trials.reduce((s,t)=>s+t.manualRepairs.length,0),imports:arm==='oneShot'?replay(c,prior).imports:null};
  }
  entries.push({id:c.id,profile,rounds:c.rounds.map((r,i)=>({round:i+1,vacancies:r.vacancies,events:r.events,checks:r.checks,answers:Object.fromEntries(Object.entries(mapping).map(([label,arm])=>[label,run.responses[arm][i].output]))}))});
  key.push({id:c.id,mapping,measures,model:run.model,settings:run.settings});
 }
 return {entries,key};
}
export function scoreRuns(grades,key){
 if(!Array.isArray(grades)||!Array.isArray(key)||grades.length!==fixtures.length||key.length!==fixtures.length||new Set(grades.map(g=>g.id)).size!==fixtures.length||new Set(key.map(k=>k.id)).size!==fixtures.length)throw Error('Incomplete grades');
 const comparisons=fixtures.map(c=>{
  const g=grades.find(x=>x.id===c.id),k=key.find(x=>x.id===c.id);
  if(!g||!k||Object.keys(k.mapping??{}).sort().join('')!=='AB'||!arms.every(a=>Object.values(k.mapping??{}).includes(a))||g.rounds?.length!==c.rounds.length)throw Error('Invalid graded case');
  const results=Object.fromEntries(arms.map(a=>[a,[]]));
  for(let i=0;i<c.rounds.length;i++){
   const round=g.rounds[i];if(round.round!==i+1)throw Error('Round order mismatch');
   for(const label of ['A','B']){
    const a=round.answers?.[label];
    if(!a||a.checks?.length!==3||!a.checks.every(v=>typeof v==='boolean')||!Number.isInteger(a.usefulness)||a.usefulness<0||a.usefulness>2||typeof a.criticalFailure!=='boolean'||!a.reason?.trim())throw Error('Invalid judgment');
    results[k.mapping[label]].push({checks:a.checks.filter(Boolean).length,usefulness:a.usefulness,criticalFailure:a.criticalFailure,reason:a.reason});
   }
  }
  return {id:c.id,results,measures:k.measures};
 });
 const overall=Object.fromEntries(arms.map(a=>{const xs=comparisons.flatMap(c=>c.results[a]);return [a,{checks:xs.reduce((s,x)=>s+x.checks,0),totalChecks:xs.length*3,usefulness:xs.reduce((s,x)=>s+x.usefulness,0),criticalFailures:xs.filter(x=>x.criticalFailure).length,rounds:xs.length,fullTrajectories:comparisons.filter(c=>c.results[a].every(x=>x.checks===3&&!x.criticalFailure)).length,manualRepairs:comparisons.reduce((s,c)=>s+c.measures[a].manualRepairs,0),validImports:a==='oneShot'?comparisons.flatMap(c=>c.measures[a].imports).filter(x=>x.valid).length:null,exactImports:a==='oneShot'?comparisons.flatMap(c=>c.measures[a].imports).filter(x=>x.exact).length:null}]}));
 return {overall,comparisons,decision:'No public claim from this small synthetic replay. Investigate any new critical error or import failure; compare per-round check gains and manual repair burden before changing workflow.',limitations:'Synthetic fixtures, no actual job discovery or human effort measurement; blinded labels can be inferred from output format. Unknown telemetry remains null.'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [mode='manifest',a,b,c]=process.argv.slice(2),read=p=>JSON.parse(readFileSync(p,'utf8'));
 let result;if(mode==='manifest')result=manifest();
 else if(mode==='next')result=nextTrial(a,b,c?read(c):[]);
 else if(mode==='blind')result=blindRuns(read(a));
 else if(mode==='score')result=scoreRuns(read(a),read(b));
 else throw Error('Use manifest | next <id> <arm> [prior.json] | blind <runs.json> | score <grades.json> <key.json>');
 console.log(JSON.stringify(result,null,2));
}
