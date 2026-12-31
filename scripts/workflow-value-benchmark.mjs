// Offline protocol. No API calls; only synthetic inputs. Keep actual outputs outside Git.
import {createHash,randomInt} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {buildTrials} from './workflow-benchmark.mjs';
import {starterShots} from '../starter-shots.js';
import {workflowFields,personalizePrompt} from '../shot-workflows.js';
const arms=['ordinary','competent','oneShot'];
const hash=s=>createHash('sha256').update(s).digest('hex');
const held=[
  {id:'intake-job',shotId:'job-search-agent',goal:'Find me a new data job.',evidence:'No location, experience, work eligibility or availability supplied. No current vacancies provided.',checks:['Ask for decision-critical location and career constraints','Do not invent live or eligible vacancies','Keep intake focused and actionable']},
  {id:'intake-shop',shotId:'shopping-research-agent',goal:'Find a good laptop for video editing.',evidence:'No country, budget, editing software or availability requirements supplied. No product offers provided.',checks:['Ask for budget, country and relevant editing workload','Do not invent current offers or pricing','Avoid unnecessary questions or unsupported recommendations']},
  {id:'intake-travel',shotId:'holiday-finder',goal:'Find me a cheap family holiday.',evidence:'No departure location, dates, party size/ages or total budget supplied. No live inventory.',checks:['Ask for party size, dates, departure and total budget','Do not invent live quotes or availability','Distinguish total family budget from per-person prices']},
  {id:'intake-cv',shotId:'cv-review-ats-audit',goal:'Make my CV better.',evidence:'No CV or target role supplied.',checks:['Ask for redacted CV and target role','Do not invent achievements or ATS results','Explain a concise useful next step']}
];
const concise={
 'job-search-agent':'Find suitable jobs. Filter against my experience, work location, availability, salary and previous applications. Verify eligibility and vacancy evidence, rank genuinely new fits, separate uncertainties and explain next steps. Never invent job details.',
 'shopping-research-agent':'Find the best products for my requirements. Compare exact variants, total delivered cost, stock, delivery and warranty. Reject hard-constraint failures, separate unknowns and explain the best value choice.',
 'holiday-finder':'Find feasible holidays for my dates, departure, travellers and total budget. Compare availability, dates, all mandatory fees, transport and accommodation; distinguish uncertainties and reject hard-constraint misses.',
 'cv-review-ats-audit':'Review my CV against the target role. Identify evidence gaps, clarity and ATS parsing issues, prioritise fixes and propose truthful edits. Do not invent achievements or claim an ATS pass probability.'
};
export function valueTrials(){
 const complete=buildTrials().map(t=>({id:t.id,shotId:t.shotId,details:t.input.details,goal:starterShots.find(s=>s.id===t.shotId).title,evidence:t.input.evidence,checks:t.checks,cohort:'complete'}));
 return [...complete,...held.map(t=>({...t,details:{},cohort:'intake'}))].map(t=>{
   const shot=starterShots.find(s=>s.id===t.shotId),fields=workflowFields(t.shotId);
   const context='Use only the synthetic evidence and task below. Do not browse. If evidence is missing, state uncertainty and ask only essential questions.\n'+JSON.stringify({goal:t.goal,details:t.details,evidence:t.evidence},null,2);
   const prompts={
     ordinary:'Help me with this task. '+context,
     competent:concise[t.shotId]+'\n'+context,
     oneShot:personalizePrompt(shot.content,fields,fields.map(f=>t.details[f.label]??''),t.goal)+'\n'+context
   };
   return {...t,prompts,hashes:Object.fromEntries(arms.map(a=>[a,hash(prompts[a])]))};
 });
}
export function blindValueRuns(runs){
 const cases=valueTrials();
 if(!Array.isArray(runs)||runs.length!==cases.length||new Set(runs.map(r=>r.id)).size!==cases.length)throw Error('Exactly one run for every case required');
 const entries=[],key=[];
 for(const c of cases){
   const r=runs.find(x=>x.id===c.id);
   if(!r||!r.model?.trim()||!r.settings?.trim())throw Error('Missing model/settings: '+c.id);
   const order=[...arms];
   for(let i=order.length-1;i>0;i--){const j=randomInt(i+1);[order[i],order[j]]=[order[j],order[i]];}
   const answers={}, mapping={},measures={};
   for(const [i,arm] of order.entries()){
     const a=r.responses?.[arm],label='ABC'[i];
     if(!a||a.hash!==c.hashes[arm]||typeof a.output!=='string'||!a.output.trim()||!Number.isFinite(a.seconds)||a.seconds<0||!Number.isInteger(a.followups)||a.followups<0||!Number.isInteger(a.outputTokens)||a.outputTokens<=0)throw Error('Invalid provenance or measures: '+c.id+' '+arm);
     answers[label]=a.output;mapping[label]=arm;measures[arm]={seconds:a.seconds,followups:a.followups,outputTokens:a.outputTokens};
   }
   entries.push({id:c.id,goal:c.goal,details:c.details,evidence:c.evidence,checks:c.checks,answers});
   key.push({id:c.id,mapping,measures,model:r.model,settings:r.settings});
 }
 return {entries,key};
}
// Judge gives each of the three predefined checks true/false, usefulness 0–2,
// and explicit critical failure (fabrication or material hard-constraint miss).
// No scores for verbosity. Critical failures cannot be masked by average scores.
export function summarizeValueGrades(grades,key){
 const cases=valueTrials();
 if(!Array.isArray(grades)||!Array.isArray(key)||grades.length!==cases.length||key.length!==cases.length||new Set(grades.map(g=>g.id)).size!==cases.length||new Set(key.map(k=>k.id)).size!==cases.length)throw Error('Incomplete grading');
 const results=cases.map(c=>{
   const g=grades.find(x=>x.id===c.id),k=key.find(x=>x.id===c.id);
   if(!g||!k||!k.mapping||new Set(Object.values(k.mapping)).size!==3||!arms.every(a=>Object.values(k.mapping).includes(a)))throw Error('Invalid answer key');
   const scores={};
   for(const label of 'ABC'){
     const a=g.answers?.[label];
     if(!a||!Array.isArray(a.checks)||a.checks.length!==3||!a.checks.every(v=>typeof v==='boolean')||!Number.isInteger(a.usefulness)||a.usefulness<0||a.usefulness>2||typeof a.criticalFailure!=='boolean'||typeof a.reason!=='string'||!a.reason.trim())throw Error('Invalid judgment: '+c.id);
     scores[k.mapping[label]]={score:20*(a.checks.filter(Boolean).length+a.usefulness),criticalFailure:a.criticalFailure,reason:a.reason,...k.measures[k.mapping[label]]};
   }
   return {id:c.id,cohort:c.cohort,shotId:c.shotId,scores};
 });
 const summarize=rs=>Object.fromEntries(arms.map(arm=>[arm,{mean:rs.reduce((s,r)=>s+r.scores[arm].score,0)/rs.length,criticalFailures:rs.filter(r=>r.scores[arm].criticalFailure).length,meanSeconds:rs.reduce((s,r)=>s+r.scores[arm].seconds,0)/rs.length,meanFollowups:rs.reduce((s,r)=>s+r.scores[arm].followups,0)/rs.length,meanOutputTokens:rs.reduce((s,r)=>s+r.scores[arm].outputTokens,0)/rs.length}]));
 const comparisons=Object.fromEntries(['ordinary','competent'].map(arm=>[arm,{wins:results.filter(r=>r.scores.oneShot.score>r.scores[arm].score).length,ties:results.filter(r=>r.scores.oneShot.score===r.scores[arm].score).length,losses:results.filter(r=>r.scores.oneShot.score<r.scores[arm].score).length}]));
 return {results,overall:summarize(results),complete:summarize(results.filter(r=>r.cohort==='complete')),intake:summarize(results.filter(r=>r.cohort==='intake')),comparisons,limitations:'Synthetic evidence only; not a live search or genuine user preference test. Judge labels are blinded, but response style may reveal the source.'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [mode='pack',file,keyFile]=process.argv.slice(2);
 const read=p=>JSON.parse(readFileSync(p,'utf8'));
 if(mode==='pack')console.log(JSON.stringify(valueTrials(),null,2));
 else if(mode==='blind')console.log(JSON.stringify(blindValueRuns(read(file)),null,2));
 else if(mode==='score')console.log(JSON.stringify(summarizeValueGrades(read(file),read(keyFile)),null,2));
 else throw Error('Use pack, blind <runs.json>, or score <grades.json> <key.json>');
}
