import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {AUTH_SCHEMA_SQL, authRoute, getAccount} from '../server/auth.js';
import {socialRoute,socialProviders,SOCIAL_SCHEMA_SQL} from '../server/social.js';

const origin='https://one-shot.example';
const base='https://abcdefghijklmnopqrst.supabase.co';
const subject='11111111-2222-4333-8444-555555555555';
function fixture() {
  const sqlite=new DatabaseSync(':memory:');
  for(const query of [...AUTH_SCHEMA_SQL,...SOCIAL_SCHEMA_SQL]) sqlite.exec(query);
  const DB={
    prepare(query) {
      const bind=(...args)=>({
        run:async()=>({meta:{changes:Number(sqlite.prepare(query).run(...args).changes)}}),
        first:async()=>sqlite.prepare(query).get(...args)||null
      });
      return {...bind(),bind};
    },
    async batch(statements) {
      sqlite.exec('BEGIN');
      try { const out=[];for(const statement of statements) out.push(await statement.run());sqlite.exec('COMMIT');return out; }
      catch(error){sqlite.exec('ROLLBACK');throw error;}
    }
  };
  const env={DB,SUPABASE_URL:base,SUPABASE_SITE_ORIGIN:origin,
    SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'synthetic_test_only',SUPABASE_PROVIDERS:'google,github',
    RATE_LIMIT_SECRET:'synthetic-rate-testing-value-only-123'};
  const request=(path,method='GET',headers={},data)=>new Request(origin+path,
    {method,headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.10',...headers},body:data===undefined?undefined:JSON.stringify(data)});
  const call=(path,method='GET',headers={},fetcher)=>socialRoute(request(path,method,headers),env,path.split('?')[0],fetcher);
  return {sqlite,env,request,call};
}
function providerMock(expectedVerifier,options={}) {
  const sent=[];
  const fetcher=async(url,request)=>{
    sent.push({url,request});
    if(url===base+'/auth/v1/token?grant_type=pkce') {
      assert.equal(request.headers.apikey,'sb_publishable_synthetic_test_only');
      assert.equal(request.redirect,'manual');
      assert.equal(JSON.parse(request.body).code_verifier,expectedVerifier);
      return Response.json({access_token:'synthetic-token',refresh_token:'never-persist-this'});
    }
    if(url===base+'/auth/v1/user') {
      assert.equal(request.headers.Authorization,'Bearer synthetic-token');
      return Response.json({id:subject,email:'test@example.invalid',user_metadata:{name:'Unused name'},
        app_metadata:{providers:['google']},...options});
    }
    throw new Error('Unexpected network destination');
  };
  return {sent,fetcher};
}
test('PKCE starts only on configured origin and returns provider URL without secrets',async()=>{
  const f=fixture();
  assert.deepEqual(socialProviders(f.env),['google','github']);
  const unavailable=await socialRoute(f.request('/api/auth/google','POST'),{DB:f.env.DB},'/api/auth/google');
  assert.equal(unavailable.status,503);
  assert.equal((await f.call('/api/auth/google','POST',{Origin:'https://wrong.example'})).status,403);
  const start=await f.call('/api/auth/google','POST');
  assert.equal(start.status,200);
  const {url}=await start.json();const target=new URL(url);
  assert.equal(target.origin,base);assert.equal(target.pathname,'/auth/v1/authorize');
  assert.equal(target.searchParams.get('provider'),'google');
  assert.equal(target.searchParams.get('redirect_to'),origin+'/api/auth/callback');
  assert.equal(target.searchParams.get('code_challenge_method'),'s256');
  const raw=start.headers.get('Set-Cookie');
  assert.match(raw,/^__Host-oneshot-pkce=[A-Za-z0-9_-]{64}; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=600$/);
  const verifier=raw.split(';')[0].split('=')[1];
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier)));
  assert.equal(target.searchParams.get('code_challenge'),Buffer.from(hash).toString('base64url'));
  assert.ok(!url.includes(verifier));assert.ok(!url.includes(f.env.SUPABASE_PUBLISHABLE_KEY));
  const record=f.sqlite.prepare('SELECT * FROM oauth_flows').get();
  assert.equal(record.verifier_hash,target.searchParams.get('code_challenge'));
  assert.equal(record.provider,'google');
  assert.equal(record.project_origin,base);assert.equal(record.site_origin,origin);
  assert.ok(record.expires_at>Math.floor(Date.now()/1000));
  assert.ok(!JSON.stringify(record).includes(verifier));
});
test('callback binds login to verifier, validates identity and creates stable anonymous profile',async()=>{
  const f=fixture();
  const first=await f.call('/api/auth/google','POST');
  const pkce=first.headers.get('Set-Cookie').split(';')[0];
  const mock=providerMock(pkce.split('=')[1]);
  const callback=await f.call('/api/auth/callback?code=synthetic-code','GET',{Cookie:pkce},mock.fetcher);
  assert.equal(callback.status,303);assert.equal(callback.headers.get('Location'),'/?signin=success');
  const cookies=callback.headers.getSetCookie();
  assert.ok(cookies.some(c=>c.includes('__Host-oneshot-pkce=;')));
  const session=cookies.find(c=>c.startsWith('__Host-oneshot-session=')).split(';')[0];
  const account=await getAccount(f.request('/api/me','GET',{Cookie:session}),f.env);
  assert.match(account.alias,/^member-[a-f0-9]{12}$/);
  assert.equal(mock.sent.length,2);
  assert.equal(f.sqlite.prepare('SELECT count(*) AS n FROM oauth_flows').get().n,0);
  const row=f.sqlite.prepare('SELECT * FROM accounts').get();
  assert.equal(row.id,account.id);
  const stored=JSON.stringify(row)+JSON.stringify(f.sqlite.prepare('SELECT * FROM sessions').all());
  for(const privateValue of [subject,'test@example.invalid','Unused name','synthetic-token','never-persist-this',session.split('=')[1]])
    assert.ok(!stored.includes(privateValue));
  const alias=await authRoute(f.request('/api/alias','POST',{Cookie:session,'Content-Type':'application/json'},{alias:'sample_alias'}),f.env,'/api/alias');
  assert.equal(alias.status,200);
  const second=await f.call('/api/auth/github','POST');
  const newPkce=second.headers.get('Set-Cookie').split(';')[0];
  const repeat=providerMock(newPkce.split('=')[1],{app_metadata:{providers:['github']}});
  const again=await f.call('/api/auth/callback?code=another-code','GET',{Cookie:newPkce+'; '+session},repeat.fetcher);
  const newSession=again.headers.getSetCookie().find(c=>c.startsWith('__Host-oneshot-session=')).split(';')[0];
  assert.deepEqual(await getAccount(f.request('/api/me','GET',{Cookie:newSession}),f.env),{id:account.id,alias:'sample_alias'});
  assert.equal(await getAccount(f.request('/api/me','GET',{Cookie:session}),f.env),null);
  assert.equal(f.sqlite.prepare('SELECT count(*) AS n FROM accounts').get().n,1);
});
test('invalid callbacks never contact provider or disclose error text',async()=>{
  const f=fixture();let calls=0;
  const fetcher=async()=>{calls++;throw new Error('Never expose private error');};
  for(const path of ['/api/auth/callback','/api/auth/callback?code=abc','/api/auth/callback?error=private-message','/api/auth/callback?code=a&code=b']) {
    const result=await f.call(path,'GET',{},fetcher);
    assert.equal(result.headers.get('Location'),'/?signin=failed');
    assert.equal(await result.text(),'');
  }
  assert.equal(calls,0);assert.equal(f.sqlite.prepare('SELECT count(*) AS n FROM accounts').get().n,0);
});
test('rejects failed provider validation and disables new recovery-code signups when configured',async()=>{
  const f=fixture();
  const start=await f.call('/api/auth/google','POST');
  const pkce=start.headers.get('Set-Cookie').split(';')[0];
  const mock=providerMock(pkce.split('=')[1],{app_metadata:{providers:['email']}});
  assert.equal((await f.call('/api/auth/callback?code=abc','GET',{Cookie:pkce},mock.fetcher)).headers.get('Location'),'/?signin=failed');
  assert.equal(f.sqlite.prepare('SELECT count(*) AS n FROM accounts').get().n,0);
  const result=await authRoute(f.request('/api/account','POST',{'Content-Type':'application/json'},{alias:'sample'}),f.env,'/api/account');
  assert.equal(result.status,403);
  assert.deepEqual(socialProviders({...f.env,SUPABASE_URL:'https://evil.example'}),[]);
  assert.deepEqual(socialProviders({...f.env,SUPABASE_PUBLISHABLE_KEY:'not-a-publishable-key'}),[]);
});


test('fabricated, expired, and replayed verifiers cannot contact provider',async()=>{
  const f=fixture();let calls=0;
  const noFetch=async()=>{calls++;throw new Error('No provider request expected');};
  const forged='__Host-oneshot-pkce='+'f'.repeat(64);
  const fake=await f.call('/api/auth/callback?code=synthetic','GET',{Cookie:forged},noFetch);
  assert.equal(fake.headers.get('Location'),'/?signin=failed');
  const expired=(await f.call('/api/auth/google','POST')).headers.get('Set-Cookie').split(';')[0];
  f.sqlite.prepare('UPDATE oauth_flows SET expires_at=?').run(Math.floor(Date.now()/1000)-1);
  const stale=await f.call('/api/auth/callback?code=synthetic','GET',{Cookie:expired},noFetch);
  assert.equal(stale.headers.get('Location'),'/?signin=failed');
  assert.equal(calls,0);
  const current=(await f.call('/api/auth/google','POST')).headers.get('Set-Cookie').split(';')[0];
  assert.equal(f.sqlite.prepare('SELECT count(*) AS n FROM oauth_flows').get().n,1);
  const mock=providerMock(current.split('=')[1]);
  const ok=await f.call('/api/auth/callback?code=synthetic','GET',{Cookie:current},mock.fetcher);
  assert.equal(ok.headers.get('Location'),'/?signin=success');
  const replayed=await f.call('/api/auth/callback?code=synthetic','GET',{Cookie:current},noFetch);
  assert.equal(replayed.headers.get('Location'),'/?signin=failed');
  assert.equal(calls,0);
});

test('only one of two simultaneous callbacks can claim a flow, even if exchange fails',async()=>{
  const f=fixture();
  const pkce=(await f.call('/api/auth/google','POST')).headers.get('Set-Cookie').split(';')[0];
  let exchanges=0;
  let release;const pending=new Promise(resolve=>{release=resolve;});
  let entered;const started=new Promise(resolve=>{entered=resolve;});
  const fetcher=async()=>{exchanges++;entered();await pending;return new Response(null,{status:400});};
  const first=f.call('/api/auth/callback?code=abc','GET',{Cookie:pkce},fetcher);
  await started;
  const second=await f.call('/api/auth/callback?code=abc','GET',{Cookie:pkce},fetcher);
  assert.equal(second.headers.get('Location'),'/?signin=failed');
  assert.equal(exchanges,1);
  release();
  assert.equal((await first).headers.get('Location'),'/?signin=failed');
  assert.equal(f.sqlite.prepare('SELECT count(*) AS n FROM oauth_flows').get().n,0);
});

test('provider identity must match flow provider, not simply another enabled provider',async()=>{
  const f=fixture();
  const pkce=(await f.call('/api/auth/google','POST')).headers.get('Set-Cookie').split(';')[0];
  const mock=providerMock(pkce.split('=')[1],{app_metadata:{providers:['github']}});
  assert.equal((await f.call('/api/auth/callback?code=abc','GET',{Cookie:pkce},mock.fetcher)).headers.get('Location'),'/?signin=failed');
  assert.equal(f.sqlite.prepare('SELECT count(*) AS n FROM accounts').get().n,0);
});

test('start and callback have independent per-client quotas and fail closed without trusted configuration',async()=>{
  const f=fixture();
  const valid=(await f.call('/api/auth/google','POST')).headers.get('Set-Cookie').split(';')[0];
  for(let i=0;i<9;i++) assert.equal((await f.call('/api/auth/google','POST')).status,200);
  assert.equal((await f.call('/api/auth/google','POST')).status,429);
  assert.equal((await f.call('/api/auth/google','POST',{'CF-Connecting-IP':'192.0.2.200'})).status,200);
  const forged='__Host-oneshot-pkce='+'f'.repeat(64);
  let calls=0;const noFetch=async()=>{calls++;throw new Error('Unexpected provider call');};
  for(let i=0;i<20;i++) {
    const result=await f.call('/api/auth/callback?code=abc','GET',{Cookie:forged},noFetch);
    assert.equal(result.headers.get('Location'),'/?signin=failed');
  }
  assert.equal((await f.call('/api/auth/callback?code=abc','GET',{Cookie:valid},noFetch)).headers.get('Location'),'/?signin=failed');
  assert.equal(calls,0);
  const mock=providerMock(valid.split('=')[1]);
  const other=await f.call('/api/auth/callback?code=abc','GET',{Cookie:valid,'CF-Connecting-IP':'192.0.2.200'},mock.fetcher);
  assert.equal(other.headers.get('Location'),'/?signin=success');
  assert.equal(mock.sent.length,2);
  const noSecret={...f.env,RATE_LIMIT_SECRET:undefined};
  const unavailable=await socialRoute(f.request('/api/auth/google','POST'),noSecret,'/api/auth/google');
  assert.equal(unavailable.status,503);
  assert.equal((await f.call('/api/auth/google','POST',{'CF-Connecting-IP':''})).status,503);
  const limiterRows=JSON.stringify(f.sqlite.prepare('SELECT * FROM client_limits').all());
  assert.ok(!limiterRows.includes('192.0.2.10'));assert.ok(!limiterRows.includes('192.0.2.200'));
  assert.ok(!limiterRows.includes(f.env.RATE_LIMIT_SECRET));
});

test('callbacks fail closed if the hosted project or production origin changes',async()=>{
  const f=fixture();
  const pkce=(await f.call('/api/auth/google','POST')).headers.get('Set-Cookie').split(';')[0];
  let calls=0;const noFetch=async()=>{calls++;throw Error('Unexpected provider call');};
  const path='/api/auth/callback?code=abc';
  const changed=await socialRoute(
    f.request(path,'GET',{Cookie:pkce}),
    {...f.env,SUPABASE_URL:'https://zyxwvutsrqponmlkjihg.supabase.co'},'/api/auth/callback',noFetch);
  assert.equal(changed.headers.get('Location'),'/?signin=failed');
  const noSecret=await socialRoute(f.request(path,'GET',{Cookie:pkce}),
    {...f.env,RATE_LIMIT_SECRET:undefined},'/api/auth/callback',noFetch);
  assert.equal(noSecret.headers.get('Location'),'/?signin=failed');
  assert.equal(calls,0);
  const mock=providerMock(pkce.split('=')[1]);
  assert.equal((await f.call(path,'GET',{Cookie:pkce},mock.fetcher)).headers.get('Location'),'/?signin=success');
});

test('private test permits only verified Google identities on a private allowlist',async()=>{
  const f=fixture();
  f.env.COMMUNITY_ACCESS='private-test';
  f.env.TEST_USER_EMAILS='allowed@example.invalid';
  const verified={email:'allowed@example.invalid',email_confirmed_at:'2026-01-01T00:00:00Z',
    identities:[{provider:'google',identity_data:{email:'allowed@example.invalid',email_verified:true}}]};
  for(const input of [
    {email:'other@example.invalid',email_confirmed_at:'2026-01-01T00:00:00Z',identities:verified.identities},
    {...verified,email_confirmed_at:null},
    {...verified,identities:[{provider:'google',identity_data:{email:verified.email,email_verified:false}}]},
    {...verified,identities:[],user_metadata:{email:verified.email,email_verified:true}},
  ]){
    const pkce=(await f.call('/api/auth/google','POST')).headers.get('Set-Cookie').split(';')[0];
    const mock=providerMock(pkce.split('=')[1],input);
    const result=await f.call('/api/auth/callback?code=synthetic','GET',{Cookie:pkce},mock.fetcher);
    assert.equal(result.headers.get('Location'),'/?signin=failed');
    assert.equal(f.sqlite.prepare('SELECT count(*) AS n FROM accounts').get().n,0);
  }
  const pkce=(await f.call('/api/auth/google','POST')).headers.get('Set-Cookie').split(';')[0];
  const mock=providerMock(pkce.split('=')[1],verified);
  const result=await f.call('/api/auth/callback?code=synthetic','GET',{Cookie:pkce},mock.fetcher);
  assert.equal(result.headers.get('Location'),'/?signin=success');
  const session=result.headers.getSetCookie().find(c=>c.startsWith('__Host-oneshot-session=')).split(';')[0];
  const request=f.request('/api/me','GET',{Cookie:session});
  assert.ok(await getAccount(request,f.env));
  assert.equal(await getAccount(request,{...f.env,TEST_USER_EMAILS:'other@example.invalid'}),null);
  assert.equal(await getAccount(request,{...f.env,COMMUNITY_ACCESS:'public'}),null);
  const data=JSON.stringify(f.sqlite.prepare('SELECT * FROM accounts').all())+JSON.stringify(f.sqlite.prepare('SELECT * FROM sessions').all());
  assert.ok(!data.includes(verified.email));
  const logout=await authRoute(f.request('/api/logout','POST',{Cookie:session}),f.env,'/api/logout');
  assert.equal(logout.status,200);
  assert.equal(await getAccount(request,f.env),null);
});
