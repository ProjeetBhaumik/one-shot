import test from 'node:test';
import assert from 'node:assert/strict';
import { discoverGroups, discoverCategory } from '../categories.js';
import { firstShot } from '../seed.js';
import { starterShots } from '../starter-shots.js';
const shots=[firstShot,...starterShots];
test('every curated Shot occurs in exactly one nonempty category',()=>{
  const groups=discoverGroups(shots);
  assert.equal(groups.flatMap(g=>g.shots).length,shots.length);
  assert.equal(new Set(groups.flatMap(g=>g.shots.map(s=>s.id))).size,shots.length);
  assert.ok(groups.every(g=>g.shots.length&&g.description));
  assert.equal(discoverCategory('career',shots).shots.length,shots.filter(s=>s.category==='Career').length);
  assert.ok(discoverCategory('work',shots).shots.includes(firstShot));
});
test('unknown category slugs are safe and uncategorised Shots do not disappear',()=>{
  assert.equal(discoverCategory('__proto__',shots),null);
  assert.equal(discoverCategory('unknown',shots),null);
  const newShot={id:'future',category:'New category'};
  assert.deepEqual(discoverCategory('other',[...shots,newShot]).shots,[newShot]);
  assert.deepEqual(discoverGroups([]),[]);
});
test('new editorial groups never render as empty placeholders',()=>{
  const nonFinance=shots.filter(s=>s.category!=='Finance');
  assert.equal(discoverCategory('finance',nonFinance),null);
  const candidate={id:'synthetic-finance',category:'Finance'};
  assert.deepEqual(discoverCategory('finance',[...nonFinance,candidate]).shots,[candidate]);
  assert.equal(discoverCategory('health',[...shots.filter(s=>s.category!=='Health & Fitness'),candidate]),null);
});

test('rotating examples match real Shots and stay within each curated category', async()=>{
  const {discoverSearchExamples} = await import('../categories.js');
  const {rankShots} = await import('../retrieval.js');
  const all = discoverSearchExamples(shots);
  assert.ok(all.length > shots.length);
  assert.equal(new Set(all).size,all.length);
  for(const group of discoverGroups(shots)) {
    const scoped=discoverSearchExamples(shots,group);
    assert.ok(scoped.length >= 2,group.id);
    for(const example of scoped){
      assert.ok(all.includes(example));
      assert.ok(group.shots.some(shot=>shot.id===rankShots(example.slice(5),shots)[0]?.shot.id),example);
    }
  }
  assert.deepEqual(discoverSearchExamples([{id:'new-shot',title:'Research a company',category:'Finance'}]),['e.g. Research a company']);
  assert.deepEqual(discoverSearchExamples([]),[]);
});

test('placeholder rotates and wraps, preserves input, resets on context changes and pauses when requested',async()=>{
  const {createSearchPlaceholder} = await import('../categories.js');
  const input={value:'',placeholder:''}; let paused=false;
  const rotation=createSearchPlaceholder(input,()=>paused);
  rotation.setExamples(['A','B','C']); assert.equal(input.placeholder,'A');
  rotation.advance();assert.equal(input.placeholder,'B');
  rotation.setExamples(['A','B','C']);assert.equal(input.placeholder,'B');
  input.value='My search';rotation.advance();assert.equal(input.placeholder,'B');assert.equal(input.value,'My search');
  input.value='';paused=true;rotation.advance();assert.equal(input.placeholder,'B');
  paused=false;rotation.advance();assert.equal(input.placeholder,'C');rotation.advance();assert.equal(input.placeholder,'A');
  rotation.setExamples(['Travel A','Travel B']);assert.equal(input.placeholder,'Travel A');rotation.advance();assert.equal(input.placeholder,'Travel B');
  rotation.setExamples(['Search your private prompts']);rotation.advance();assert.equal(input.placeholder,'Search your private prompts');
  rotation.setExamples([]);rotation.advance();assert.equal(input.placeholder,'Search Shots');
});
