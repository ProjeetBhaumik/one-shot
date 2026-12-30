import test from 'node:test';
import assert from 'node:assert/strict';
import {readPrivate,writePrivate,putPrivate,mergeBackup,restorePrivate,clearPrivateHistory,shotHistory,samePrivateVersion,historyLimit} from '../private-store.js';
const shot={id:'example-local',title:'Example',description:'Synthetic test',category:'Work',content:'first revision'};
const timestamp='2026-12-30T12:00:00.000Z';
const local=()=>{ const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)}; };
const backup=shots=>JSON.stringify({format:'one-shot-private-v1',shots});
test('older browser data and backups remain readable without revisions',()=>{
  const storage=local();writePrivate(storage,[shot]);assert.deepEqual(readPrivate(storage),[shot]);
  assert.deepEqual(mergeBackup([],backup([shot])).shots,[shot]);
});
test('edits retain bounded previous versions, but identical saves add nothing',()=>{
  let items=[shot];
  for(let i=1;i<=8;i++)items=putPrivate(items,{...shot,content:'version '+i},true,timestamp);
  assert.equal(shotHistory(items[0]).length,historyLimit);
  assert.equal(shotHistory(items[0])[0].content,'version 7');
  assert.equal(shotHistory(items[0]).at(-1).content,'version 3');
  assert.strictEqual(putPrivate(items,items[0],true,timestamp),items);
  assert.equal(shot.content,'first revision');
});
test('restore is reversible and history can be deleted independently',()=>{
  let items=putPrivate([shot],{...shot,content:'new text',title:'New title'},true,timestamp);
  items=restorePrivate(items,shot.id,0,timestamp);
  assert.equal(items[0].content,shot.content);assert.equal(items[0].title,shot.title);
  assert.equal(shotHistory(items[0])[0].title,'New title');
  assert.deepEqual(clearPrivateHistory(items,shot.id),[shot]);
  assert.throws(()=>restorePrivate([shot],shot.id,0));
});
test('backups include sanitised history, preserve current records and exclude extra metadata',()=>{
  const items=putPrivate([shot],{...shot,content:'new text'},true,timestamp);
  const input={...items[0],untrusted:'ignored',history:[{...items[0].history[0],secret:'ignore'},{title:'malformed'}]};
  const imported=mergeBackup([],backup([input]));
  assert.deepEqual(imported.shots,items);
  assert.deepEqual(mergeBackup([shot],backup([input])).shots,[shot]);
  assert.equal(mergeBackup([],backup([input]),new Set([shot.id])).added,0);
  const storage=local();writePrivate(storage,imported.shots);assert.deepEqual(readPrivate(storage),items);
});
test('version comparison detects content and history changes; new private copies never inherit history',()=>{
  const updated=putPrivate([shot],{...shot,content:'changed'},true,timestamp)[0];
  assert.ok(!samePrivateVersion(shot,updated));
  assert.ok(!samePrivateVersion(updated,clearPrivateHistory([updated],shot.id)[0]));
  assert.ok(samePrivateVersion(updated,JSON.parse(JSON.stringify(updated))));
  assert.equal(shotHistory(putPrivate([],{...updated,id:'copy'})[0]).length,0);
});
