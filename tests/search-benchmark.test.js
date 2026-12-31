import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateSearch,cases,holdoutCases} from '../scripts/search-benchmark.mjs';
import {rankShots} from '../retrieval.js';
test('curated task search regression corpus includes supported and out-of-scope requests',()=>{
  for(const cohort of [cases,holdoutCases]){
    const result=evaluateSearch(rankShots,cohort);
    assert.ok(result.supported>0&&result.unsupported>0);
    assert.deepEqual(result.failures,[]);
  }
});
test('non-editorial prompts remain searchable without curated intent metadata',()=>{
  const prompt={id:'custom',title:'Make a guitar practice schedule',description:'Plan daily musical drills',category:'Music',content:'Practice scales.'};
  assert.equal(rankShots('guitar practice',[prompt])[0]?.shot.id,'custom');
});
test('no full-text fallback in curated discovery',async()=>{
  const {readFile}=await import('node:fs/promises');
  const app=await readFile(new URL('../app.js',import.meta.url),'utf8');
  assert.match(app,/ranked\.length \|\| view === 'discover'/);
});

test('submitted discovery promotes a match without duplicating it or dropping alternatives', async () => {
  const {splitSearchResults}=await import('../retrieval.js');
  const a={id:'a'}, b={id:'b'};
  assert.deepEqual(splitSearchResults([a,b],true),{recommended:a,remaining:[b]});
  assert.deepEqual(splitSearchResults([a],true),{recommended:a,remaining:[]});
  assert.deepEqual(splitSearchResults([],true),{recommended:null,remaining:[]});
  assert.deepEqual(splitSearchResults([a,b],false),{recommended:null,remaining:[a,b]});
});
