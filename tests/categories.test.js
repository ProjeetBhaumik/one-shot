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
  assert.equal(discoverCategory('finance',shots),null);
  const candidate={id:'synthetic-finance',category:'Finance'};
  assert.deepEqual(discoverCategory('finance',[...shots,candidate]).shots,[candidate]);
  assert.equal(discoverCategory('health',[...shots,candidate]),null);
});
