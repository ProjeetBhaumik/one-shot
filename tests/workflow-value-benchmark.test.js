import test from 'node:test';
import assert from 'node:assert/strict';
import {valueTrials,blindValueRuns,summarizeValueGrades} from '../scripts/workflow-value-benchmark.mjs';
const runs=()=>valueTrials().map(t=>({id:t.id,model:'synthetic test fixture',settings:'same for all arms',responses:Object.fromEntries(Object.keys(t.prompts).map(a=>[a,{hash:t.hashes[a],output:'synthetic '+a,seconds:1,followups:0,outputTokens:10}]))}));
test('three arms share identical evidence, with four prospective incomplete-intake cases',()=>{
 const t=valueTrials();assert.equal(t.length,16);assert.equal(t.filter(x=>x.cohort==='intake').length,4);
 assert.deepEqual(t,valueTrials());
 for(const x of t){for(const p of Object.values(x.prompts))assert.ok(p.includes(x.evidence));assert.equal(new Set(Object.values(x.hashes)).size,3);}
});
test('blind run output exposes no arm mappings and validates complete provenance',()=>{
 const r=runs();const {entries,key}=blindValueRuns(r);
 assert.equal(entries.length,16);assert.ok(entries.every(e=>!e.mapping&&!e.hashes&&!e.prompts));
 assert.ok(key.every(k=>new Set(Object.values(k.mapping)).size===3));
 r[0].responses.oneShot.hash='bad';assert.throws(()=>blindValueRuns(r),/provenance/);
 assert.throws(()=>blindValueRuns(r.slice(1)),/every case/);
});
test('scores retain critical failures, all cohorts, paired losses and cost measurements',()=>{
 const {key}=blindValueRuns(runs());
 const grades=key.map(k=>({id:k.id,answers:Object.fromEntries(Object.entries(k.mapping).map(([label,arm])=>[label,{checks:[true,true,arm!=='oneShot'],usefulness:2,criticalFailure:arm==='oneShot',reason:'Synthetic fixture only'}]))}));
 const summary=summarizeValueGrades(grades,key);
 assert.equal(summary.overall.oneShot.mean,80);assert.equal(summary.overall.oneShot.criticalFailures,16);
 assert.equal(summary.intake.oneShot.criticalFailures,4);assert.equal(summary.comparisons.competent.losses,16);
 assert.equal(summary.overall.ordinary.meanOutputTokens,10);assert.throws(()=>summarizeValueGrades(grades.slice(1),key),/Incomplete/);
});
