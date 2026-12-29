import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {AUTH_SCHEMA_SQL, authRoute, getAccount} from '../server/auth.js';
import {socialRoute,socialProviders} from '../server/social.js';

const origin='https://one-shot.example';
const base='https://abcdefghijklmnopqrst.supabase.co';
const subject='11111111-2222-4333-8444-555555555555';
function fixture() {
  const sqlite=new DatabaseSync(':memory:');
  for(const query of AUTH_SCHEMA_SQL) sqlite.exec(query);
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
    SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'synthetic_test_only',SUPABASE_PROVIDERS:'google,github'};
  const request=(path,method='GET',headers={},data)=>new Request(origin+path,
    {method,headers:{Origin:origin,...headers},body:data===undefined?undefined:JSON.stringify(data)});
  const call=(path,method='GET',headers={},fetcher)=>socialRoute(request(path,method,headers),env,path.split('?')[0],fetcher);
  return {sqlite,env,request,call};
}
function providerMock(expectedVerifier,options={}) {
  const sent=[];
  const fetcher=async(url,request)=>{
    sent.push({url,request});
    if(url===base+'/auth/v1/token?grant_type=pkce') {
      assert.equal(request.headers.apikey,'sb_publishable_synthetic_test_only');
      assert.equal(request.redirect,'error');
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
