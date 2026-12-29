import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {AUTH_SCHEMA_SQL,getAccount} from '../server/auth.js';
import {emailRoute,emailAuthReady} from '../server/email.js';

const origin='https://one-shot.example';
const base='https://abcdefghijklmnopqrst.supabase.co';
const address='person@example.invalid';
const password='synthetic-test-only-password';
const subject='11111111-2222-4333-8444-555555555555';
const user={id:subject,email:address,email_confirmed_at:'2026-01-01T00:00:00Z',app_metadata:{providers:['email']}};
const invite='synthetic-beta-invite-only-not-real-123';
const input={email:address,password,invite,turnstileToken:'synthetic-widget-token',code:'123456'};
function fixture() {
  const sql=new DatabaseSync(':memory:');
  for(const stmt of AUTH_SCHEMA_SQL) sql.exec(stmt);
  const DB={
    prepare(q) {
      const bind=(...args)=>({run:async()=>({meta:{changes:Number(sql.prepare(q).run(...args).changes)}}),first:async()=>sql.prepare(q).get(...args)||null});
      return {...bind(),bind};
    },
    async batch(stmts) {
      sql.exec('BEGIN');
      try {const out=[];for(const s of stmts) out.push(await s.run());sql.exec('COMMIT');return out;}
      catch(e){sql.exec('ROLLBACK');throw e;}
    }
  };
  const env={DB,EMAIL_AUTH_ENABLED:'true',COMMUNITY_ENABLED:'true',COMMUNITY_ACCESS:'private-test',
    TEST_USER_EMAILS:address,EMAIL_TEST_INVITE:invite,SUPABASE_URL:base,SUPABASE_SITE_ORIGIN:origin,
    SUPABASE_PUBLISHABLE_KEY:'sb_publishable_synthetic_test_only',SUPABASE_PROVIDERS:'google',
    RATE_LIMIT_SECRET:'synthetic-rate-testing-value-only-123',TURNSTILE_SITE_KEY:'synthetic_site_key',
    TURNSTILE_SECRET_KEY:'synthetic-secret-not-real'};
  const req=(path,method='POST',headers={})=>new Request(origin+path,{method,headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.123',...headers}});
  const call=(action,data,fetcher,headers={},allow=async()=>true)=>emailRoute(req('/api/auth/email/'+action,'POST',headers),env,action,data,fetcher,allow);
  return {sql,env,req,call};
}
function mock(identity=user,overrides={}) {
  const calls=[];
  const fetcher=async(url,options)=>{
    calls.push({url,options});
    if(url==='https://challenges.cloudflare.com/turnstile/v0/siteverify') return Response.json({success:true,action:'oneshot_auth',hostname:'one-shot.example'});
    assert.ok(url.startsWith(base+'/auth/v1/'));assert.equal(options.redirect,'manual');
    assert.equal(options.headers.apikey,'sb_publishable_synthetic_test_only');
    const path=url.slice((base+'/auth/v1').length);
    if(overrides[path]) return overrides[path](options);
    if(path==='/signup'||path==='/recover') return Response.json({});
    if(path==='/verify'||path==='/token?grant_type=password') return Response.json({access_token:'synthetic-access',refresh_token:'synthetic-refresh'});
    if(path==='/user') {
      assert.equal(options.headers.Authorization,'Bearer synthetic-access');
      return Response.json(identity);
    }
    throw Error('Unexpected provider path');
  };
  return {calls,fetcher};
}
test('email auth remains disabled until explicitly enabled, and beta cannot access other addresses',async()=>{
  const f=fixture(); const m=mock();
  delete f.env.EMAIL_AUTH_ENABLED;
  assert.equal(emailAuthReady(f.env),false);
  assert.equal((await f.call('login',input,m.fetcher)).status,503);
  f.env.EMAIL_AUTH_ENABLED='true';
  assert.equal((await f.call('signup',{...input,email:'other@example.invalid'},m.fetcher)).status,200);
  assert.equal((await f.call('login',{...input,email:'other@example.invalid'},m.fetcher)).status,401);
  assert.equal((await f.call('login',input,m.fetcher,{Origin:'https://wrong.example'})).status,403);
  assert.equal((await f.call('login',{...input,invite:'wrong'},m.fetcher)).status,401);
  delete f.env.EMAIL_TEST_INVITE;
  assert.equal(emailAuthReady(f.env),false);
  assert.equal(m.calls.length,0);
});
test('signup and recover send CAPTCHA to Supabase once; no local session or sensitive data persisted',async()=>{
  const f=fixture(); const m=mock();
  assert.equal((await f.call('signup',{...input,password:'short'},m.fetcher)).status,400);
  for(const action of ['signup','recover']) {
    const result=await f.call(action,input,m.fetcher);
    assert.deepEqual(await result.json(),{ok:true});
    assert.equal(result.headers.get('Set-Cookie'),null);
  }
  assert.deepEqual(m.calls.map(c=>c.url),[base+'/auth/v1/signup',base+'/auth/v1/recover']);
  assert.deepEqual(JSON.parse(m.calls[0].options.body),{email:address,password,gotrue_meta_security:{captcha_token:input.turnstileToken}});
  assert.deepEqual(JSON.parse(m.calls[1].options.body),{email:address,gotrue_meta_security:{captcha_token:input.turnstileToken}});
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM accounts').get().n,0);
});
test('signup auto-confirm response fails closed and duplicate/unknown errors stay generic',async()=>{
  const f=fixture();
  const auto=mock(user,{'/signup':()=>Response.json({access_token:'unexpected'})});
  assert.equal((await f.call('signup',input,auto.fetcher)).status,503);
  const denied=mock(user,{'/signup':()=>Response.json({error:'private provider details'},{status:400})});
  assert.deepEqual(await (await f.call('signup',input,denied.fetcher)).json(),{ok:true});
});
test('password login and email verification share a stable account with only verified provider identity',async()=>{
  const f=fixture(); const m=mock();
  for(const identity of [{...user,email_confirmed_at:null},{...user,email:'other@example.invalid'},{...user,app_metadata:{providers:['google']}},{...user,is_anonymous:true}]) {
    assert.equal((await f.call('login',input,mock(identity).fetcher)).status,401);
  }
  const login=await f.call('login',input,m.fetcher);
  assert.equal(login.status,200);
  const cookie=login.headers.get('Set-Cookie').split(';')[0];
  const account=await getAccount(f.req('/api/me','GET',{Cookie:cookie}),f.env);
  assert.ok(account);
  const verified=await f.call('verify',input,m.fetcher);
  assert.equal(verified.status,200);
  const second=verified.headers.get('Set-Cookie').split(';')[0];
  assert.deepEqual(await getAccount(f.req('/api/me','GET',{Cookie:second}),f.env),account);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM accounts').get().n,1);
  const data=JSON.stringify(f.sql.prepare('SELECT * FROM accounts').all())+JSON.stringify(f.sql.prepare('SELECT * FROM sessions').all())+JSON.stringify(f.sql.prepare('SELECT * FROM client_limits').all());
  for(const secret of [address,password,invite,input.code,input.turnstileToken,'synthetic-access','synthetic-refresh',subject,cookie.split('=')[1]]) {
    // Six digit sequences can appear randomly inside a cryptographic digest.
    if(secret!==input.code) assert.ok(!data.includes(secret));
  }
});
test('password reset uses recovery OTP and revokes all local sessions without signing in',async()=>{
  const f=fixture(); const m=mock();
  const login=await f.call('login',input,m.fetcher);
  const cookie=login.headers.get('Set-Cookie').split(';')[0];
  const reset=await f.call('reset',input,m.fetcher);
  assert.equal(reset.status,200);
  assert.match(reset.headers.get('Set-Cookie'),/Max-Age=0/);
  assert.equal(await getAccount(f.req('/api/me','GET',{Cookie:cookie}),f.env),null);
  const verify=m.calls.find(c=>c.url.endsWith('/verify'));
  assert.deepEqual(JSON.parse(verify.options.body),{email:address,token:input.code,type:'recovery'});
  const update=m.calls.find(c=>c.options.method==='PUT');
  assert.deepEqual(JSON.parse(update.options.body),{password});
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM sessions').get().n,0);
});
test('OTP verification fails without successful server challenge and provider errors are not exposed',async()=>{
  const f=fixture(); let calls=0;
  const denied=async()=>{calls++;return Response.json({success:false,'error-codes':['invalid-input-response']});};
  assert.equal((await f.call('verify',input,denied)).status,403);
  assert.equal(calls,1);
  const failed=mock(user,{'/token?grant_type=password':()=>Response.json({error:'private provider error'},{status:400})});
  const result=await f.call('login',input,failed.fetcher);
  assert.equal(result.status,401);
  assert.ok(!(await result.text()).includes('private provider error'));
});

test('an in-flight login started before password reset cannot recreate a revoked session',async()=>{
  const f=fixture();const m=mock();
  const original=await f.call('login',input,m.fetcher);
  assert.equal(original.status,200);
  let release, entered;
  const waiting=new Promise(resolve=>{release=resolve;});
  const started=new Promise(resolve=>{entered=resolve;});
  const slow=mock(user,{'/token?grant_type=password':async()=>{entered();await waiting;return Response.json({access_token:'synthetic-access'});}});
  const pending=f.call('login',input,slow.fetcher);
  await started;
  assert.equal((await f.call('reset',input,m.fetcher)).status,200);
  release();
  const stale=await pending;
  assert.equal(stale.status,503);
  assert.equal(stale.headers.get('Set-Cookie'),null);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM sessions').get().n,0);
});

test('sign-out-everywhere fences an in-flight provider login',async()=>{
  const f=fixture(); const m=mock();
  const login=await f.call('login',input,m.fetcher);
  const cookie=login.headers.get('Set-Cookie').split(';')[0];
  let entered,release;
  const started=new Promise(r=>entered=r), wait=new Promise(r=>release=r);
  const slow=mock(user,{'/token?grant_type=password':async()=>{entered();await wait;return Response.json({access_token:'synthetic-access'});}});
  const pending=f.call('login',input,slow.fetcher);
  await started;
  const {authRoute}=await import('../server/auth.js');
  assert.equal((await authRoute(f.req('/api/logout-all','POST',{Cookie:cookie}),f.env,'/api/logout-all')).status,200);
  release();
  assert.equal((await pending).status,503);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM sessions').get().n,0);
});

test('revocation fence prevents an old provider callback from recreating a removed account',async()=>{
  const f=fixture();const m=mock();
  const login=await f.call('login',input,m.fetcher);
  const cookie=login.headers.get('Set-Cookie').split(';')[0];
  const account=await getAccount(f.req('/api/me','GET',{Cookie:cookie}),f.env);
  const started=Date.now();
  const {revocationStatement,createSocialSession}=await import('../server/auth.js');
  await f.env.DB.batch([revocationStatement(f.env.DB,account.id),
    f.env.DB.prepare('DELETE FROM sessions WHERE account_id=?').bind(account.id),
    f.env.DB.prepare('DELETE FROM accounts WHERE id=?').bind(account.id)]);
  await assert.rejects(createSocialSession(f.req('/api/auth/email/login'),f.env,base,subject,started));
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM accounts').get().n,0);
});

test('email delivery can complete beyond the ordinary ten-second provider deadline', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const f=fixture();
  let release, signal;
  const pending=new Promise(resolve=>{release=resolve;});
  const reached=new Promise(resolve=>{
    const m=mock(user,{'/signup':options=>{signal=options.signal;resolve();return pending;}});
    const request=f.call('signup',input,m.fetcher);
    release.request=request;
  });
  await reached;
  t.mock.timers.tick(11000);
  assert.equal(signal.aborted,false);
  release(Response.json({}));
  assert.equal((await release.request).status,200);
});
