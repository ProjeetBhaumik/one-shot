// Offline aggregation of anonymous, explicitly consented first-user test metrics.
// Never put a real input file or individual-level rows into the public repository.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const enumValue=(value,allowed)=>allowed.includes(value);
const keys=(obj,allowed)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===allowed.length&&allowed.every(k=>Object.hasOwn(obj,k));
const armKeys=['task','completion','handoffSeconds','latencySeconds','corrections','points','criticalError','blocker'];
const participantKeys=['code','device','order','oneShot','usualAI','preference','wouldReuse','repeatUse'];
const nonnegative=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const count=v=>Number.isInteger(v)&&v>=0;
const nullable=(v,check)=>v===null||check(v);
const allowedBlockers=['none','discovery','matching','intake','handoff','ai-response','unsupported','accessibility','privacy','other'];
function validateArm(row){
 if(!keys(row,armKeys)||!enumValue(row.task,['A','B'])||!enumValue(row.completion,['unaided','assisted','not-completed'])||
  !nullable(row.handoffSeconds,nonnegative)||!nullable(row.latencySeconds,nonnegative)||!nullable(row.corrections,count)||
  !nullable(row.points,v=>count(v)&&v<=5)||!nullable(row.criticalError,v=>typeof v==='boolean')||!enumValue(row.blocker,allowedBlockers))throw Error('Invalid arm metrics. Use only fixed categories and numeric measurements.');
 if(row.completion==='unaided'&&(row.handoffSeconds===null||row.points===null||row.criticalError===null))throw Error('Unaided completion requires handoff, checklist and critical-error measurements.');
 if(row.completion==='not-completed'&&row.points!==null)throw Error('Incomplete task points must be null.');
}
const median=values=>{const xs=values.filter(v=>v!==null).sort((a,b)=>a-b);return xs.length?xs.length%2?xs[(xs.length-1)/2]:(xs[xs.length/2-1]+xs[xs.length/2])/2:null;};
const ratio=(yes,total)=>({yes,total,rate:total?yes/total:null});
export function summarizePilot(rows){
 if(!Array.isArray(rows)||rows.length>1000)throw Error('Use an array of up to 1000 anonymous participants.');
 const codes=new Set();
 for(const row of rows){
  if(!keys(row,participantKeys)||typeof row.code!=='string'||!/^P[0-9]{3,6}$/.test(row.code)||codes.has(row.code)||
    !enumValue(row.device,['mobile','desktop','tablet'])||!enumValue(row.order,['oneShot-first','usualAI-first'])||
    !enumValue(row.preference,['oneShot','usualAI','tie','no-response'])||
    !enumValue(row.wouldReuse,['yes','no','unsure','no-response'])||!enumValue(row.repeatUse,['yes','no','no-response']))throw Error('Invalid or duplicate anonymous participant. Do not include names or free text.');
  codes.add(row.code);validateArm(row.oneShot);validateArm(row.usualAI);
 }
 const n=rows.length;
 function aggregate(arm,subset=rows){
  const xs=subset.map(r=>r[arm]),scored=xs.filter(x=>x.points!==null),checked=xs.filter(x=>x.criticalError!==null);
  return {participants:xs.length,unaided:ratio(xs.filter(x=>x.completion==='unaided').length,xs.length),assisted:xs.filter(x=>x.completion==='assisted').length,
   incomplete:xs.filter(x=>x.completion==='not-completed').length,handoffMedianSeconds:median(xs.map(x=>x.handoffSeconds)),
   handoffMeasured:xs.filter(x=>x.handoffSeconds!==null).length,latencyMedianSeconds:median(xs.map(x=>x.latencySeconds)),
   correctionMedian:median(xs.map(x=>x.corrections)),checklist:{scored:scored.length,mean:scored.length?scored.reduce((s,x)=>s+x.points,0)/scored.length:null},
   criticalErrors:checked.filter(x=>x.criticalError).length,criticalErrorMeasured:checked.length,
   blockers:Object.fromEntries(allowedBlockers.filter(x=>x!=='none').map(b=>[b,xs.filter(x=>x.blocker===b).length]))};
 }
 const oneShot=aggregate('oneShot'),usualAI=aggregate('usualAI');
 const preference=ratio(rows.filter(r=>r.preference==='oneShot').length,n),repeat=ratio(rows.filter(r=>r.repeatUse==='yes').length,n);
 const needsInvestigation=['oneShot','usualAI'].some(a=>rows.some(r=>r[a].criticalError===true||['privacy','accessibility'].includes(r[a].blocker)));
 return {participants:n,order:{oneShotFirst:rows.filter(r=>r.order==='oneShot-first').length,usualAIFirst:rows.filter(r=>r.order==='usualAI-first').length},
  oneShot,usualAI,byTask:Object.fromEntries(['A','B'].map(t=>[t,Object.fromEntries(['oneShot','usualAI'].map(a=>[a,aggregate(a,rows.filter(r=>r[a].task===t))]))])),
  preference:{...preference,usualAI:rows.filter(r=>r.preference==='usualAI').length,ties:rows.filter(r=>r.preference==='tie').length,noResponse:rows.filter(r=>r.preference==='no-response').length},
  wouldReuse:Object.fromEntries(['yes','no','unsure','no-response'].map(v=>[v,rows.filter(r=>r.wouldReuse===v).length])),
  repeatUse:{...repeat,noResponse:rows.filter(r=>r.repeatUse==='no-response').length},
  targets:{sampleAtLeast10:n>=10,unaided:n>0&&oneShot.unaided.rate>=.8,handoff:n>0&&oneShot.handoffMeasured>0&&oneShot.handoffMedianSeconds<60,preference:n>0&&preference.rate>=.7,repeatUse:n>0&&repeat.rate>=.4,needsInvestigation},
  caveat:'Directional pilot only. Missing outcomes are not successes; time medians include measured observations only. Inspect task/order balance and blockers before claiming value. No individual participant records are included.'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(!process.argv[2])throw Error('Usage: node scripts/pilot-results.mjs /private/path/anonymous-results.json');
 console.log(JSON.stringify(summarizePilot(JSON.parse(readFileSync(process.argv[2],'utf8'))),null,2));
}
