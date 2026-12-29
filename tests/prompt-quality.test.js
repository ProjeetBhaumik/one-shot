import test from 'node:test';
import assert from 'node:assert/strict';
import {starterShots} from '../starter-shots.js';
import {firstShot} from '../seed.js';

test('curated prompt IDs remain unique and the four core templates state key uncertainty rules',()=>{
  const shots=[firstShot,...starterShots];
  assert.equal(new Set(shots.map(s=>s.id)).size,shots.length);
  const prompt=id=>shots.find(s=>s.id===id).content;
  assert.match(prompt('holiday-finder'),/conditional\/unverified/);
  assert.match(prompt('holiday-finder'),/crosses a hard budget ceiling/);
  assert.match(prompt('shopping-research-agent'),/safety-critical/);
  assert.match(prompt('shopping-research-agent'),/Do not upload reference pictures/);
  assert.match(prompt('job-search-agent'),/requisition ID/);
  assert.match(prompt('job-search-agent'),/not counted as confirmed open/);
  assert.match(prompt('cv-review-ats-audit'),/withhold the numerical overall score/);
  assert.match(prompt('cv-review-ats-audit'),/advance\/hold\/reject/);
  for(const shot of shots) {
    assert.ok(shot.title.length<=100,shot.id);
    assert.ok(shot.content.length>100,shot.id);
  }
});
