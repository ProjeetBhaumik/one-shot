import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import worker from '../server/worker.js';
import {readdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';

function fixture() {
  const sql=new DatabaseSync(':memory:');
  const DB={
    prepare(query) {
      const bind=(...args)=>({
        run:async()=>({meta:{changes:Number(sql.prepare(query).run(...args).changes)}}),
        all:async()=>({results:sql.prepare(query).all(...args)}),
        first:async()=>sql.prepare(query).get(...args)||null
      });
      return {...bind(),bind};
    },
    async batch(statements) {
      sql.exec('BEGIN');
      try {const results=[];for(const s of statements) results.push(await s.run());sql.exec('COMMIT');return results;}
      catch(e){sql.exec('ROLLBACK');throw e;}
    }
  };
  let aiCalls=0;
  const env={DB,AI:{run:async()=>{aiCalls++;return {response:{score:80,summary:'A clear task.',suggestions:[{
    issue:'Missing constraints',original:'Compare options.',replacement:'Compare options against the budget.',reason:'Clarifies the selection.'
  }]}}}}};
  async function call(path,method='GET',data,cookie,origin='https://one-shot.example') {
    const headers={Origin:origin};
    if(cookie) headers.Cookie=cookie;
    if(data!==undefined) headers['Content-Type']='application/json';
    return worker.fetch(new Request('https://one-shot.example'+path,{method,headers,body:data===undefined?undefined:JSON.stringify(data)}),env);
  }
  async function account(alias) {
    const res=await call('/api/account','POST',{alias});assert.equal(res.status,201);
    return res.headers.get('Set-Cookie').split(';')[0];
  }
  return {sql,call,account,calls:()=>aiCalls};
}
const prompt={title:'Compare options',description:'Choose a suitable option.',category:'Shopping',content:'Compare options.',consent:true};
test('community publishing, review, moderation, ownership and distinct copy events',async()=>{
  const f=fixture();const a=await f.account('sample_a');const b=await f.account('sample_b');
  assert.equal((await f.call('/api/shots','POST',prompt)).status,401);
  assert.equal((await f.call('/api/review','POST',{...prompt,consent:false},a)).status,400);
  assert.equal((await f.call('/api/review','POST',{...prompt,content:'example@example.invalid'},a)).status,400);
  assert.equal(f.calls(),0);
  const review=await f.call('/api/review','POST',prompt,a);
  assert.equal(review.status,200);const result=await review.json();assert.equal(f.calls(),1);
  const publish=await f.call('/api/shots','POST',{...prompt,content:result.revisedContent},a);
  assert.equal(publish.status,201);const {shot}=await publish.json();
  assert.equal(shot.reviewed,true);assert.equal(shot.status,'pending');
  assert.equal((await f.call('/api/shots/'+shot.id)).status,404);
  assert.equal((await (await f.call('/api/mine','GET',undefined,b)).json()).shots.length,0);
  assert.equal((await (await f.call('/api/mine','GET',undefined,a)).json()).shots.length,1);
  f.sql.prepare("UPDATE shots SET status='published' WHERE id=?").run(shot.id);
  assert.equal((await f.call('/api/shots/'+shot.id)).status,200);
  for (const cookie of [undefined,a,a,b]) assert.equal((await f.call('/api/shots/'+shot.id+'/copy','POST',undefined,cookie)).status,200);
  const feed=await (await f.call('/api/shots?sort=trending')).json();
  assert.equal(feed.shots[0].id,shot.id);assert.equal(feed.shots[0].copyCount,2);
  assert.ok(!('author_id' in feed.shots[0]));
  assert.equal((await f.call('/api/shots/'+shot.id+'/withdraw','POST',undefined,b)).status,404);
  assert.equal((await f.call('/api/shots/'+shot.id+'/withdraw','POST',undefined,a)).status,200);
  assert.equal((await f.call('/api/shots/'+shot.id)).status,404);
});
test('origin and review quotas enforce boundaries',async()=>{
  const f=fixture();const a=await f.account('sample_a');
  assert.equal((await f.call('/api/shots','POST',prompt,a,'https://other.example')).status,403);
  for(let i=0;i<2;i++) assert.equal((await f.call('/api/review','POST',prompt,a)).status,200);
  assert.equal((await f.call('/api/review','POST',prompt,a)).status,429);
  assert.equal(f.calls(),2);
});
test('build allowlists only browser assets',async()=>{
  execFileSync(process.execPath,['scripts/build.mjs'],{cwd:new URL('../',import.meta.url)});
  assert.deepEqual((await readdir(new URL('../dist/',import.meta.url))).sort(),
    ['_headers','app.js','index.html','private-store.js','retrieval.js','seed.js','starter-shots.js','style.css'].sort());
});
