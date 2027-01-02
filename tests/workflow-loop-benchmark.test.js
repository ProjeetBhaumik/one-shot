import test from 'node:test';
import assert from 'node:assert/strict';
import {manifest,nextTrial,blindRuns,scoreRuns} from '../scripts/workflow-loop-benchmark.mjs';
const listing={title:'Junior Data Engineer',source:'Aster Data',location:'Leeds hybrid',reference:'A1',cost:'£58k base',url:'https://aster-data.example/jobs/A1',checkedOn:'',notes:'Fictional open vacancy.'};
const step=(t,output)=>({promptHash:t.promptHash,output,inputTokens:null,outputTokens:null,seconds:null});
test('frozen two-fixture three-round protocol and distinct session policies',()=>{
 assert.equal(manifest().fixtures.length,2);
 assert.ok(manifest().fixtures.every(c=>c.rounds===3));
 const b=nextTrial('dedup-and-pay','competent');
 assert.equal(nextTrial(b.id,b.arm,[step(b,'First response')]).session,'continue');
 const p=nextTrial('dedup-and-pay','oneShot');
 assert.equal(p.session,'fresh');
 const q=nextTrial(p.id,p.arm,[step(p,JSON.stringify([listing]))]);
 assert.equal(q.session,'fresh');assert.deepEqual(q.manualRepairs,[]);
 assert.match(q.prompt,/PREVIOUSLY TRACKED JOBS/);assert.match(q.prompt,/"status": "Applied"/);
 assert.throws(()=>nextTrial(p.id,p.arm,[{...step(p,'[]'),promptHash:'wrong'}]));
});
test('missing import triggers explicit manual repair, not invented application',()=>{
 const p=nextTrial('dedup-and-pay','oneShot');
 const q=nextTrial(p.id,p.arm,[step(p,'invalid import')]);
 assert.deepEqual(q.manualRepairs,['A1']);
 assert.match(q.prompt,/"status": "Applied"/);
});
test('blinding and scores require full valid trajectories; missing telemetry remains null',()=>{
 const runs=manifest().fixtures.map(c=>({id:c.id,model:'test-double',settings:'synthetic',responses:Object.fromEntries(manifest().arms.map(arm=>{
  const prior=[];for(let i=0;i<c.rounds;i++)prior.push(step(nextTrial(c.id,arm,prior),'[]'));return [arm,prior];
 }))}));
 assert.throws(()=>blindRuns(runs.slice(0,1)));
 const {entries,key}=blindRuns(runs);
 assert.equal(entries.length,2);assert.equal(key[0].measures.oneShot.inputTokens,null);
 assert.equal(key[0].measures.oneShot.imports.length,3);
 const grade={checks:[true,true,true],usefulness:2,criticalFailure:false,reason:'synthetic grade, only testing aggregation'};
 const grades=entries.map(c=>({id:c.id,rounds:c.rounds.map(r=>({round:r.round,answers:{A:grade,B:grade}}))}));
 const scores=scoreRuns(grades,key);
 assert.equal(scores.overall.oneShot.totalChecks,18);
 assert.equal(scores.overall.competent.fullTrajectories,2);
 assert.equal(scores.overall.oneShot.validImports,6);
 assert.throws(()=>scoreRuns(grades.slice(0,1),key));
});

test('parse success is not semantic import success; reject unexpected or missing identities',()=>{
 const runs=manifest().fixtures.map(c=>({id:c.id,model:'test-double',settings:'synthetic',responses:Object.fromEntries(manifest().arms.map(arm=>{
  const prior=[];for(let i=0;i<c.rounds;i++)prior.push(step(nextTrial(c.id,arm,prior),'[]'));return [arm,prior];
 }))}));
 const {key}=blindRuns(runs);
 const imports=key.find(c=>c.id==='dedup-and-pay').measures.oneShot.imports;
 assert.equal(imports[0].valid,true);assert.equal(imports[0].exact,false);assert.deepEqual(imports[0].missing,['A1']);
 assert.equal(key.find(c=>c.id==='status-and-recovery').measures.oneShot.imports[2].exact,true);
});

test('fictional evidence explicitly states contract and start year; no contradictory pay in updates',()=>{
 const a=nextTrial('dedup-and-pay','competent');
 assert.match(a.prompt,/Permanent; Open; September 2027/);
 assert.match(a.prompt,/No unstated mandatory eligibility requirements/);
 const b=nextTrial(a.id,a.arm,[step(a,'First')]);
 const c=nextTrial(a.id,a.arm,[step(a,'First'),step(b,'Second')]);
 assert.match(c.prompt,/base pay confirmed in current snapshot/);
 assert.doesNotMatch(c.prompt,/pay not reported/);
});
