// Server-side Supabase Auth PKCE. No provider secret or Supabase service-role key.
import { createSocialSession } from './auth.js';

const COOKIE = '__Host-oneshot-pkce';
const PROVIDERS = new Set(['google', 'github']);
const cookie = (value, age = 600) => `${COOKIE}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${age}`;
const base64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const json = (value,status=200,headers={}) => Response.json(value,{status,headers:{
  'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',...headers
}});
function config(env) {
  try {
    const base=new URL(env.SUPABASE_URL);
    const origin=new URL(env.SUPABASE_SITE_ORIGIN);
    const key=env.SUPABASE_PUBLISHABLE_KEY;
    // Standard hosted projects only; never fetch a configurable arbitrary host.
    if(base.protocol!=='https:'||!/^([a-z0-9]{20})\.supabase\.co$/.test(base.hostname)||
      base.port||base.username||base.password||base.pathname!=='/'||base.search||base.hash||
      origin.protocol!=='https:'||origin.username||origin.password||origin.pathname!=='/'||
      origin.search||origin.hash||typeof key!=='string'||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return null;
    const providers=String(env.SUPABASE_PROVIDERS||'google,github').split(',').map(p=>p.trim()).filter(p=>PROVIDERS.has(p));
    return {base:base.origin,origin:origin.origin,key,providers:[...new Set(providers)]};
  } catch { return null; }
}
export const socialProviders = env => config(env)?.providers || [];
function callbackResult(success, sessionCookie) {
  const headers=new Headers({'Location':success?'/?signin=success':'/?signin=failed',
    'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});
  headers.append('Set-Cookie',cookie('',0));
  if(sessionCookie) headers.append('Set-Cookie',sessionCookie);
  return new Response(null,{status:303,headers});
}
async function start(request,cfg,provider,db) {
  if(!cfg||!cfg.providers.includes(provider)) return json({error:'Social sign-in is not configured.'},503);
  if(new URL(request.url).origin!==cfg.origin||request.headers.get('Origin')!==cfg.origin)
    return json({error:'Origin not allowed.'},403);
  // Bound unauthenticated attempts without storing raw IPs.
  const bucket=Math.floor(Date.now()/3600000);
  const quota=await db.prepare(`INSERT INTO auth_limits(scope,bucket,count) VALUES ('social-start',?,1)
    ON CONFLICT(scope,bucket) DO UPDATE SET count=count+1 WHERE count<180`).bind(bucket).run();
  if(!quota.meta.changes) return json({error:'Too many sign-in attempts.'},429);
  const verifier=base64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge=base64url(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
  const url=new URL('/auth/v1/authorize',cfg.base);
  url.searchParams.set('provider',provider);
  url.searchParams.set('redirect_to',cfg.origin+'/api/auth/callback');
  url.searchParams.set('code_challenge',challenge);
  url.searchParams.set('code_challenge_method','s256');
  return json({url:url.href},200,{'Set-Cookie':cookie(verifier)});
}
async function callback(request,cfg,env,fetcher) {
  if(!cfg||new URL(request.url).origin!==cfg.origin) return callbackResult(false);
  const url=new URL(request.url);
  const code=url.searchParams.get('code');
  const matches=(request.headers.get('Cookie')||'').split(';').map(p=>p.trim()).filter(p=>p.startsWith(COOKIE+'='));
  const verifier=matches.length===1?matches[0].slice(COOKIE.length+1):null;
  if(url.searchParams.has('error')||url.searchParams.getAll('code').length!==1||!code||code.length>1024||
    !verifier||!/^[A-Za-z0-9_-]{64}$/.test(verifier)) return callbackResult(false);
  try {
    const exchange=await fetcher(cfg.base+'/auth/v1/token?grant_type=pkce',{
      method:'POST',headers:{apikey:cfg.key,'Content-Type':'application/json',Accept:'application/json'},
      body:JSON.stringify({auth_code:code,code_verifier:verifier}),redirect:'error',signal:AbortSignal.timeout(10000)
    });
    if(!exchange.ok) return callbackResult(false);
    const token=(await exchange.json()).access_token;
    if(typeof token!=='string'||token.length>16000||!token) return callbackResult(false);
    // Authoritative identity from the auth service, never an unverified JWT/client field.
    const profile=await fetcher(cfg.base+'/auth/v1/user',{
      headers:{apikey:cfg.key,Authorization:'Bearer '+token,Accept:'application/json'},
      redirect:'error',signal:AbortSignal.timeout(10000)
    });
    if(!profile.ok) return callbackResult(false);
    const user=await profile.json();
    if(typeof user.id!=='string'||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(user.id)||
      !Array.isArray(user.app_metadata?.providers)||!user.app_metadata.providers.some(p=>cfg.providers.includes(p)))
      return callbackResult(false);
    const session=await createSocialSession(request,env,cfg.base,user.id);
    return callbackResult(true,session);
  } catch { return callbackResult(false); }
}

export async function socialRoute(request,env,path,fetcher=fetch) {
  const cfg=config(env);
  if(path==='/api/auth/providers') return request.method==='GET'?json({providers:socialProviders(env),legacySignup:!env.SUPABASE_URL}):json({error:'Method not allowed.'},405);
  if(path==='/api/auth/callback') return request.method==='GET'?callback(request,cfg,env,fetcher):json({error:'Method not allowed.'},405);
  const match=path.match(/^\/api\/auth\/(google|github)$/);
  if(!match) return null;
  if(request.method!=='POST') return json({error:'Method not allowed.'},405);
  try {return await start(request,cfg,match[1],env.DB);}
  catch {return json({error:'Sign-in temporarily unavailable.'},503);}
}
