import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import worker, {cleanup} from '../server/worker.js';
import {authRoute,createSocialSession} from '../server/auth.js';
import {verifyTurnstile,checkTurnstile} from '../server/turnstile.js';
import {readdir,readFile} from 'node:fs/promises';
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
  const env={DB,COMMUNITY_ENABLED:'true',COMMUNITY_SUBMISSIONS_ENABLED:'true',COMMUNITY_ACCESS:'public',RATE_LIMIT_SECRET:'synthetic-test-only-credential-not-real',
    SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_synthetic_test_only',
    SUPABASE_SITE_ORIGIN:'https://one-shot.example',TURNSTILE_SITE_KEY:'synthetic_site_key',
    TURNSTILE_SECRET_KEY:'synthetic-secret-not-real',AI:{run:async()=>{aiCalls++;return {response:{score:80,summary:'A clear task.',suggestions:[{
    issue:'Missing constraints',original:'Compare options.',replacement:'Compare options against the budget.',reason:'Clarifies the selection.'
  }]}}}}};
  async function call(path,method='GET',data,cookie,origin='https://one-shot.example') {
    const headers={Origin:origin,'CF-Connecting-IP':'192.0.2.123'};
    if(cookie) headers.Cookie=cookie;
    if(data!==undefined) headers['Content-Type']='application/json';
    return worker.fetch(new Request('https://one-shot.example'+path,{method,headers,body:data===undefined?undefined:JSON.stringify(data)}),env);
  }
  async function account(alias) {
    // Create synthetic legacy users directly in test setup; actual public signup is disabled.
    await call('/api/auth/providers');
    const res=await authRoute(new Request('https://one-shot.example/api/account',{method:'POST',headers:{
      Origin:'https://one-shot.example','CF-Connecting-IP':'192.0.2.123','Content-Type':'application/json'
    },body:JSON.stringify({alias})}),{...env,SUPABASE_URL:undefined},'/api/account');assert.equal(res.status,201);
    return res.headers.get('Set-Cookie').split(';')[0];
  }
  return {sql,env,call,account,calls:()=>aiCalls};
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
  const dist=new URL('../dist/',import.meta.url);
  const assets=['app.js','private-store.js','retrieval.js','seed.js','starter-shots.js','style.css','shot-workflows.js','categories.js','onboarding.js','workspace.js','workspace-ui.js'];
  const html=await readFile(new URL('index.html',dist),'utf8');
  const release=html.match(/src="\/(assets-[a-f0-9]{20})\/app\.js"/)?.[1];
  assert.ok(release);
  assert.ok(html.includes('href="/'+release+'/style.css"'));
  assert.deepEqual((await readdir(dist)).sort(),['_headers','index.html',release,...assets].sort());
  assert.deepEqual((await readdir(new URL(release+'/',dist))).sort(),assets.sort());
  for(const asset of assets) assert.deepEqual(await readFile(new URL(release+'/'+asset,dist)),await readFile(new URL(asset,dist)));
  assert.match(await readFile(new URL('_headers',dist),'utf8'),/Cache-Control: no-cache/);
});

test('read-only mode defaults closed; missing secrets cannot enable registration',async()=>{
  const f=fixture();const a=await f.account('sample_a');
  f.env.COMMUNITY_ENABLED=undefined;
  const config=await (await f.call('/api/auth/providers')).json();
  assert.equal(config.communityEnabled,false);
  assert.equal(config.legacySignup,false);
  assert.equal((await f.call('/api/auth/google','POST',{turnstileToken:'synthetic'})).status,503);
  assert.equal((await f.call('/api/account','POST',{alias:'sample'})).status,403);
  assert.equal((await f.call('/api/shots','POST',prompt,a)).status,503);
  assert.equal((await f.call('/api/review','POST',prompt,a)).status,503);
  assert.equal((await f.call('/api/shots')).status,200);
  f.env.COMMUNITY_ENABLED='true';delete f.env.TURNSTILE_SECRET_KEY;
  assert.equal((await (await f.call('/api/auth/providers')).json()).communityEnabled,false);
});
test('deletion and reports enforce ownership; deletion removes related live data',async()=>{
  const f=fixture();const a=await f.account('sample_a');const b=await f.account('sample_b');
  const result=await f.call('/api/shots','POST',prompt,a);
  assert.equal(result.status,201);const {shot}=await result.json();
  const path='/api/shots/'+shot.id;
  assert.equal((await f.call(path+'/report','POST',{reason:'spam'},b)).status,404);
  f.sql.prepare("UPDATE shots SET status='published' WHERE id=?").run(shot.id);
  assert.equal((await f.call(path+'/report','POST',{reason:'privacy'},b)).status,200);
  assert.equal((await f.call(path+'/report','POST',{reason:'privacy'},b)).status,200);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM reports').get().n,1);
  assert.equal((await f.call(path+'/copy','POST',undefined,b)).status,200);
  assert.equal((await f.call(path+'/delete','POST',{confirm:true},b)).status,404);
  assert.equal((await f.call(path+'/delete','POST',{confirm:false},a)).status,400);
  assert.equal((await f.call(path+'/delete','POST',{confirm:true},a)).status,200);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM reports').get().n,0);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM copy_events').get().n,0);
  const next=await f.call('/api/shots','POST',prompt,a); assert.equal(next.status,201);
  assert.equal((await f.call('/api/delete-account','POST',{confirm:true},a)).status,200);
  assert.equal((await (await f.call('/api/me','GET',undefined,a)).json()).account,null);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM shots').get().n,0);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM accounts').get().n,1);
  assert.equal((await f.call('/api/mine','GET',undefined,b)).status,200);
});
test('retention deletes expired pending and withdrawn content',async()=>{
  const f=fixture();const a=await f.account('sample_a');
  const first=await (await f.call('/api/shots','POST',prompt,a)).json();
  const second=await (await f.call('/api/shots','POST',{...prompt,content:'Compare hotels.'},a)).json();
  const third=await (await f.call('/api/shots','POST',{...prompt,content:'Compare flights.'},a)).json();
  f.sql.prepare("UPDATE shots SET created_at='2000-01-01' WHERE id=?").run(first.shot.id);
  await f.call('/api/shots/'+second.shot.id+'/withdraw','POST',undefined,a);
  f.sql.prepare("UPDATE withdrawals SET withdrawn_at='2000-01-01'").run();
  f.sql.prepare("UPDATE shots SET status='published',created_at='2000-01-01' WHERE id=?").run(third.shot.id);
  await cleanup(f.env);
  assert.deepEqual(f.sql.prepare('SELECT id FROM shots').all().map(row=>row.id),[third.shot.id]);
});
test('Turnstile verifier fails closed, checks action and hostname, never returns secret',async()=>{
  const f=fixture();const request=new Request('https://one-shot.example');
  let calls=0;
  const mock=async(url,options)=>{
    calls++;assert.equal(url,'https://challenges.cloudflare.com/turnstile/v0/siteverify');
    assert.equal(options.body.get('response'),'synthetic-token');
    assert.equal(options.redirect,'manual');
    return Response.json({success:true,action:'oneshot_auth',hostname:'one-shot.example'});
  };
  assert.equal(await verifyTurnstile(request,f.env,'',mock),false);
  assert.equal(calls,0);
  assert.equal(await verifyTurnstile(request,f.env,'synthetic-token',mock),true);
  assert.equal(calls,1);
  assert.equal(await verifyTurnstile(request,f.env,'synthetic-token',async()=>Response.json({success:true,action:'wrong',hostname:'one-shot.example'})),false);
  assert.equal(await verifyTurnstile(request,f.env,'synthetic-token',async()=>Response.json({success:true,action:'oneshot_auth',hostname:'another.example'})),false);
  assert.equal(await verifyTurnstile(request,f.env,'synthetic-token',async()=>{throw Error('private details');}),false);
});

test('private test launch requires explicit mode and valid allowlist; ordinary sessions are not accepted',async()=>{
  const f=fixture();
  const ordinary=await f.account('sample_a');
  const config=async()=>await (await f.call('/api/auth/providers')).json();
  delete f.env.COMMUNITY_ACCESS;
  assert.equal((await config()).communityEnabled,false);
  f.env.COMMUNITY_ACCESS='private-test';
  f.env.SUPABASE_PROVIDERS='google';
  assert.equal((await config()).communityEnabled,false);
  f.env.TEST_USER_EMAILS='invalid';
  assert.equal((await config()).communityEnabled,false);
  f.env.TEST_USER_EMAILS='allowed@example.invalid';
  f.env.COMMUNITY_ENABLED='false';
  assert.equal((await config()).privateTestConfigured,true);
  assert.equal((await config()).communityEnabled,false);
  f.env.COMMUNITY_ENABLED='true';
  const enabled=await config();
  assert.equal(enabled.communityEnabled,true);
  assert.equal(enabled.accessMode,'private-test');
  assert.ok(!JSON.stringify(enabled).includes(f.env.TEST_USER_EMAILS));
  assert.equal((await (await f.call('/api/me','GET',undefined,ordinary)).json()).account,null);
  assert.equal((await f.call('/api/review','POST',prompt,ordinary)).status,401);
  assert.equal((await f.call('/api/shots','POST',prompt,ordinary)).status,401);
  f.env.SUPABASE_PROVIDERS='google,github';
  assert.equal((await config()).communityEnabled,false);
});

test('retired recovery routes cannot issue or rotate credentials',async()=>{
  const f=fixture();
  const session=await f.account('sample_a');
  for(const path of ['/api/account','/api/login','/api/recovery/rotate']){
    const response=await f.call(path,'POST',{recoveryCode:'synthetic'},session);
    assert.equal(response.status,403);
    assert.equal(response.headers.get('Set-Cookie'),null);
  }
});
test('security diagnostic codes distinguish only fixed safe categories',async()=>{
  const f=fixture(), request=new Request('https://one-shot.example'), token='synthetic-token';
  for(const [result, reason] of [
    [{success:false,'error-codes':['invalid-input-secret','secret-text']},'challenge_secret'],
    [{success:false,'error-codes':['timeout-or-duplicate']},'challenge'],
    [{success:true,action:'unexpected',hostname:'one-shot.example'},'challenge_action'],
    [{success:true,action:'oneshot_auth',hostname:'wrong.example'},'challenge_hostname'],
    [{success:false,'error-codes':['internal-error']},'challenge_unavailable']
  ]){
    assert.deepEqual(await checkTurnstile(request,f.env,token,async()=>Response.json(result)),{ok:false,reason});
  }
  const response=await f.call('/api/auth/google','POST',{turnstileToken:token},undefined,'null');
  assert.equal(response.status,403);
  assert.equal((await response.json()).reason,'origin');
});

test('Turnstile retries transient failures once with the same idempotency key, never follows redirects',async()=>{
  const f=fixture(),request=new Request('https://one-shot.example');
  const keys=[];
  const check=await checkTurnstile(request,f.env,'synthetic-token',async(url,options)=>{
    keys.push(options.body.get('idempotency_key'));
    assert.equal(options.redirect,'manual');
    if(keys.length===1) return new Response(null,{status:503});
    return Response.json({success:true,action:'oneshot_auth',hostname:'one-shot.example'});
  });
  assert.deepEqual(check,{ok:true});
  assert.equal(keys.length,2);assert.equal(keys[0],keys[1]);
  let calls=0;
  const redirect=await checkTurnstile(request,f.env,'synthetic-token',async()=>{
    calls++;return new Response(null,{status:302,headers:{Location:'https://wrong.example'}});
  });
  assert.deepEqual(redirect,{ok:false,reason:'challenge_unavailable'});
  assert.equal(calls,1);
});

test('email routes are disabled and unadvertised by default even when social accounts are open',async()=>{
  const f=fixture();
  assert.equal((await (await f.call('/api/auth/providers')).json()).emailAuthEnabled,false);
  for(const action of ['signup','login','verify','recover','reset'])
    assert.equal((await f.call('/api/auth/email/'+action,'POST',{email:'person@example.invalid'})).status,503);
  f.env.EMAIL_AUTH_ENABLED='true';
  assert.equal((await (await f.call('/api/auth/providers')).json()).emailAuthEnabled,true);
  f.env.COMMUNITY_ENABLED='false';
  assert.equal((await (await f.call('/api/auth/providers')).json()).emailAuthEnabled,false);
  assert.equal((await f.call('/api/auth/email/login','POST',{})).status,503);
});


test('review failures expose only fixed diagnostic codes and never store reviewed versions',async()=>{
  const f=fixture();const a=await f.account('sample_a');
  const original=f.env.AI;
  delete f.env.AI;
  let res=await f.call('/api/review','POST',prompt,a);
  assert.equal(res.status,503);assert.equal((await res.json()).reason,'binding_missing');
  f.env.AI={run:async()=>{throw new Error('synthetic private provider error');}};
  res=await f.call('/api/review','POST',prompt,a);
  assert.equal(res.status,503);const error=await res.json();assert.equal(error.reason,'inference_failed');
  assert.ok(!JSON.stringify(error).includes('synthetic private'));
  f.env.AI={run:async()=>({response:'invalid model output'})};
  res=await f.call('/api/review','POST',prompt,a);
  assert.equal(res.status,503);assert.equal((await res.json()).reason,'invalid_output');
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM reviewed_versions').get().n,0);
  f.env.AI=original;
});


test('private testing gains bounded retry headroom, without changing public quotas',async()=>{
  const f=fixture();
  f.env.COMMUNITY_ACCESS='private-test';
  f.env.SUPABASE_PROVIDERS='google';
  f.env.TEST_USER_EMAILS='allowed@example.invalid';
  await f.call('/api/auth/providers');
  const session=await createSocialSession(new Request('https://one-shot.example'),f.env,'https://abcdefghijklmnopqrst.supabase.co','00000000-0000-4000-8000-000000000001');
  const a=session.split(';')[0];
  for(let i=0;i<5;i++) assert.equal((await f.call('/api/review','POST',prompt,a)).status,200);
  const capped=await f.call('/api/review','POST',prompt,a);
  assert.equal(capped.status,429);
  assert.equal((await capped.json()).reason,'review_account_limit');
  assert.equal(f.calls(),5);
});


test('submissions and AI reviews are independently fail-closed without disabling sign-in or browsing',async()=>{
  const f=fixture();const a=await f.account('sample_a');
  delete f.env.COMMUNITY_SUBMISSIONS_ENABLED;
  const config=await (await f.call('/api/auth/providers')).json();
  assert.equal(config.communityEnabled,true);
  assert.equal(config.communitySubmissionsEnabled,false);
  assert.equal((await f.call('/api/me','GET',undefined,a)).status,200);
  assert.equal((await f.call('/api/shots')).status,200);
  assert.equal((await f.call('/api/shots','POST',prompt,a)).status,503);
  assert.equal((await f.call('/api/review','POST',prompt,a)).status,503);
  assert.equal(f.calls(),0);
});

test('community exact-duplicate check protects unpublished drafts from cross-account discovery',async()=>{
  const f=fixture(),a=await f.account('sample_a'),b=await f.account('sample_b'),c=await f.account('sample_c');
  const first=await f.call('/api/shots','POST',prompt,a);
  assert.equal(first.status,201);
  const {shot}=await first.json();
  assert.equal((await f.call('/api/shots','POST',{...prompt,title:'Changed title'},a)).status,409);
  // Another account cannot learn that the same content is pending.
  assert.equal((await f.call('/api/shots','POST',prompt,b)).status,201);
  f.sql.prepare("UPDATE shots SET status='published' WHERE id=?").run(shot.id);
  assert.equal((await f.call('/api/shots','POST',prompt,c)).status,409);
  const {starterShots}=await import('../starter-shots.js');
  assert.equal((await f.call('/api/shots','POST',{...starterShots[0],consent:true},c)).status,409);
});
