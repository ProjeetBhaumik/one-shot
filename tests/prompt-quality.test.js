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

test('CV review defaults to qualitative feedback and excludes untested file categories from requested scores',()=>{
  const cv=starterShots.find(s=>s.id==='cv-review-ats-audit').content;
  assert.match(cv,/Only if the user explicitly requests a numerical score/);
  assert.match(cv,/omit that entire category from numerical scoring/);
  assert.match(cv,/without file extraction and visual inspection, omit both ATS parse readiness and structure\/readability/);
  assert.match(cv,/If an excerpt or incomplete CV is supplied, withhold the numerical overall score/);
  assert.match(cv,/Do not numerically re-score hypothetical revisions/);
});

test('job search keeps compensation gates, history uncertainty and clean exports explicit',()=>{
  const job=starterShots.find(s=>s.id==='job-search-agent').content;
  assert.match(job,/Hard constraints are gates/);
  assert.match(job,/Hard salary floors require evidence/);
  assert.match(job,/no submission inference from alerts or silence/);
  assert.match(job,/not guaranteed never applied/);
  assert.match(job,/do not mix conditional or duplicate leads into new eligible results/);
  assert.match(job,/Never submit applications, contact employers or create accounts/);
});
