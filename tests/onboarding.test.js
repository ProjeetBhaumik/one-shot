import test from 'node:test';
import assert from 'node:assert/strict';
import {shouldShowWelcome,rememberWelcome} from '../onboarding.js';
const storage=()=>{const map=new Map();return {getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,value)};};
test('first visit only; dismissal stores only a local seen flag',()=>{
 const s=storage();const url='https://example.test/';
 assert.equal(shouldShowWelcome(s,url),true);
 assert.equal(rememberWelcome(s),true);
 assert.equal(shouldShowWelcome(s,url),false);
 assert.equal(shouldShowWelcome(storage(),url),true);
});
test('welcome does not interrupt deep links or auth callbacks and storage failure is nonblocking',()=>{
 const s=storage();for(const suffix of ['?category=career','?shot=job-search-agent','?signin=success','#section'])assert.equal(shouldShowWelcome(s,'https://example.test/'+suffix),false);
 const blocked={getItem(){throw Error('blocked')},setItem(){throw Error('blocked')}};
 assert.equal(shouldShowWelcome(blocked,'https://example.test/'),false);
 assert.equal(rememberWelcome(blocked),false);
});
