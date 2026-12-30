import test from 'node:test';
import assert from 'node:assert/strict';
import { inspect, exportCandidate, fingerprint, criteria, inspectHoldout, exportHoldout } from '../scripts/curation.mjs';

function sample() {
  const candidate = {id:'example',title:'Example',description:'A synthetic fixture',category:'Test',content:'Synthetic prompt fixture. '.repeat(8)};
  const scores = value => Object.fromEntries(Object.keys(criteria).map(key => [key,value]));
  return { candidate, provenance:'Original fixture',rightsReview:'Original test material',safetyReview:'pass',privacyReview:'pass',
    cases: Array.from({length:3}, (_, i) => ({id:String(i),input:'Synthetic scenario '+i,model:'fixture, not a real run',
      baselinePrompt:'Simple prompt',baselineOutput:'Fixture baseline',candidateOutput:'Fixture candidate',evidence:'Synthetic rubric evidence',
      candidateHash:fingerprint(candidate),baselineScores:scores(3),candidateScores:scores(5),criticalFailure:false})) };
}
test('quality alone does not authorise publication',()=>{
  const record = sample();
  assert.equal(inspect(record).ready,true);
  assert.equal(inspect(record).approved,false);
  assert.throws(()=>exportCandidate(record));
});
test('approval is tied to exact candidate version',()=>{
  const record = sample();
  record.approval = {decision:'approve',reviewer:'fixture',date:'2026-01-01',candidateHash:fingerprint(record.candidate)};
  assert.deepEqual(exportCandidate(record),record.candidate);
  record.candidate.content += 'Changed';
  assert.equal(inspect(record).approved,false);
  assert.throws(()=>exportCandidate(record));
});
test('missing cases, safety concerns, low gains and critical failures block approval',()=>{
  for (const mutate of [
    r=>r.cases.pop(),r=>r.privacyReview='fail',r=>r.cases[0].criticalFailure=true,
    r=>r.cases.forEach(c=>c.baselineScores=c.candidateScores),r=>r.cases[1].id=r.cases[0].id
  ]) {
    const record = sample();
    mutate(record);
    assert.equal(inspect(record).ready,false);
    assert.throws(()=>exportCandidate(record));
  }
});

test('guided intake holdout must meet original improvement gate and separate strong non-inferiority cohort',()=>{
  const holdout=sample(),prior=sample();
  prior.cases.forEach(c=>{c.id='prior-'+c.id;c.input='Prior '+c.input;c.baselineScores=c.candidateScores;});
  holdout.protocol='Prospective incomplete-input evaluation';
  holdout.approval={decision:'approve',reviewer:'fixture',date:'2026-01-01',candidateHash:fingerprint(holdout.candidate)};
  assert.equal(inspect(prior).ready,false);
  assert.equal(inspectHoldout(holdout,prior).approved,true);
  assert.deepEqual(exportHoldout(holdout,prior),holdout.candidate);
  prior.cases[0].criticalFailure=true;
  assert.equal(inspectHoldout(holdout,prior).approved,false);
  prior.cases[0].criticalFailure=false;
  prior.cases[0].input=holdout.cases[0].input;
  assert.equal(inspectHoldout(holdout,prior).ready,false);
  prior.cases[0].input='Independent';
  holdout.cases.forEach(c=>c.baselineScores=c.candidateScores);
  assert.equal(inspectHoldout(holdout,prior).ready,false);
});
