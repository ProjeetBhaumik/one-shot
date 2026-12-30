import test from 'node:test';
import assert from 'node:assert/strict';
import {buildTrials,blindTrials} from '../scripts/workflow-benchmark.mjs';
test('benchmark uses 12 synthetic trials, identical evidence and reproducible actual workflow hashes',()=>{
  const trials=buildTrials();
  assert.equal(trials.length,12);
  assert.equal(new Set(trials.map(t=>t.id)).size,12);
  assert.equal(new Set(trials.map(t=>t.shotId)).size,4);
  assert.deepEqual(buildTrials(),trials);
  for(const t of trials){
    assert.ok(t.baselinePrompt.includes(t.input.evidence));
    assert.ok(t.candidatePrompt.includes(t.input.evidence));
    assert.match(t.candidatePrompt,/ONE SHOT RESULT EXPORT/);
    assert.match(t.candidateHash,/^[a-f0-9]{64}$/);
    assert.equal(t.checks.length,3);
  }
});
test('blind review requires actual paired output provenance and excludes mappings from judge entries',()=>{
  const outputs=buildTrials().map(t=>({id:t.id,candidateHash:t.candidateHash,model:'test-fixture',settings:'test settings',baselineOutput:'Example baseline',candidateOutput:'Example candidate'}));
  const {entries,key}=blindTrials(outputs);
  assert.equal(entries.length,12);assert.equal(key.length,12);
  assert.ok(entries.every(e=>!('candidate' in e)&&!('candidateHash' in e)));
  assert.throws(()=>blindTrials([]),/paired output/);
  outputs[0].candidateHash='incorrect';
  assert.throws(()=>blindTrials(outputs),/provenance/);
});
