// Server-side Supabase Auth PKCE. No provider secret or Supabase service-role key.
import { createSocialSession, clientRateAllowed } from './auth.js';
import { allowedTestIdentity } from './access.js';

const COOKIE = '__Host-oneshot-pkce';
const PROVIDERS = new Set(['google', 'github']);
const FLOW_AGE = 600;
const RATE_WINDOW = 900;
const START_MAX = 10;
const CALLBACK_MAX = 20;
export const SOCIAL_SCHEMA_SQL = [
  `CREATE TABLE IF NOT EXISTS oauth_flows (
    verifier_hash TEXT PRIMARY KEY,
    provider TEXT NOT NULL,
    project_origin TEXT NOT NULL,
    site_origin TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS oauth_flows_expires ON oauth_flows(expires_at)'
];
const nowSeconds = () => Math.floor(Date.now()/1000);
const cookie = (value, age = FLOW_AGE) => `${COOKIE}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${age}`;
const base64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const verifierHash = async verifier => base64url(new Uint8Array(
  await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))
));
const json = (value,status=200,headers={}) => Response.json(value,{status,headers:{
  'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',...headers
}});
export function authConfig(env) {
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
export const socialProviders = env => authConfig(env)?.providers || [];
function callbackResult(success, sessionCookie) {
  const headers=new Headers({'Location':success?'/?signin=success':'/?signin=failed',
    'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});
  headers.append('Set-Cookie',cookie('',0));
  if(sessionCookie) headers.append('Set-Cookie',sessionCookie);
  return new Response(null,{status:303,headers});
}
async function start(request,cfg,provider,env) {
  if(!cfg||!cfg.providers.includes(provider)) return json({error:'Social sign-in is not configured.'},503);
  if(new URL(request.url).origin!==cfg.origin||request.headers.get('Origin')!==cfg.origin)
    return json({error:'Origin not allowed.',reason:'origin'},403);
  // Per-client bound prevents one source from exhausting a site-wide sign-in bucket.
  if(!await clientRateAllowed(request,env,'social-start',START_MAX,RATE_WINDOW))
    return json({error:'Too many sign-in attempts.'},429,{'Retry-After':String(RATE_WINDOW)});
  const verifier=base64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge=await verifierHash(verifier);
  const now=nowSeconds();
  // Only a one-way digest is stored. Neither raw verifier, code nor provider
  // tokens enter the database. Records are short-lived and single-use.
  await env.DB.batch([
    env.DB.prepare('DELETE FROM oauth_flows WHERE expires_at<=?').bind(now),
    env.DB.prepare(`INSERT INTO oauth_flows(verifier_hash,provider,project_origin,site_origin,expires_at)
      VALUES (?,?,?,?,?)`).bind(challenge,provider,cfg.base,cfg.origin,now+FLOW_AGE)
  ]);
  const url=new URL('/auth/v1/authorize',cfg.base);
  url.searchParams.set('provider',provider);
  url.searchParams.set('redirect_to',cfg.origin+'/api/auth/callback');
  url.searchParams.set('code_challenge',challenge);
  url.searchParams.set('code_challenge_method','s256');
  return json({url:url.href},200,{'Set-Cookie':cookie(verifier)});
}
// Explicit timeout and manual redirect behavior work across Worker runtimes.
export async function providerJSON(fetcher,url,options,timeoutMs=10000) {
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),timeoutMs);
  try {
    const response=await fetcher(url,{...options,redirect:'manual',signal:controller.signal});
    if(!response.ok) return null;
    return await response.json();
  } finally {clearTimeout(timer);}
}
async function callback(request,cfg,env,fetcher) {
  if(!cfg||new URL(request.url).origin!==cfg.origin) return callbackResult(false);
  const url=new URL(request.url);
  const code=url.searchParams.get('code');
  const matches=(request.headers.get('Cookie')||'').split(';').map(p=>p.trim()).filter(p=>p.startsWith(COOKIE+'='));
  const verifier=matches.length===1?matches[0].slice(COOKIE.length+1):null;
  if(url.searchParams.has('error')||url.searchParams.getAll('code').length!==1||!code||code.length>1024||
    !verifier||!/^[A-Za-z0-9_-]{64}$/.test(verifier)) return callbackResult(false);
  const attemptStartedAt=Date.now();
  try {
    // Throttle independently of starts; even syntactically valid fabricated
    // cookies must never reach the provider without an issued flow.
    if(!await clientRateAllowed(request,env,'social-callback',CALLBACK_MAX,RATE_WINDOW))
      return callbackResult(false);
    const challenge=await verifierHash(verifier);
    // SQLite's atomic DELETE RETURNING means two concurrent callbacks cannot
    // both claim the same row. Consume before contacting the provider, even if
    // exchange later fails; the user must initiate another fresh flow.
    const flow=await env.DB.prepare(`DELETE FROM oauth_flows WHERE verifier_hash=?
      AND expires_at>? AND project_origin=? AND site_origin=? RETURNING provider`)
      .bind(challenge,nowSeconds(),cfg.base,cfg.origin).first();
    if(!flow||!cfg.providers.includes(flow.provider)) return callbackResult(false);
    const exchange=await providerJSON(fetcher,cfg.base+'/auth/v1/token?grant_type=pkce',{
      method:'POST',headers:{apikey:cfg.key,'Content-Type':'application/json',Accept:'application/json'},
      body:JSON.stringify({auth_code:code,code_verifier:verifier})
    });
    const token=exchange?.access_token;
    if(typeof token!=='string'||token.length>16000||!token) return callbackResult(false);
    // Authoritative identity from the auth service, never an unverified JWT/client field.
    const user=await providerJSON(fetcher,cfg.base+'/auth/v1/user',{
      headers:{apikey:cfg.key,Authorization:'Bearer '+token,Accept:'application/json'}
    });
    if(!user||typeof user.id!=='string'||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(user.id)||
      !Array.isArray(user.app_metadata?.providers)||!user.app_metadata.providers.includes(flow.provider))
      return callbackResult(false);
    if(env.COMMUNITY_ACCESS==='private-test'&&!allowedTestIdentity(env,user,flow.provider)) return callbackResult(false);
    const session=await createSocialSession(request,env,cfg.base,user.id,attemptStartedAt);
    return callbackResult(true,session);
  } catch { return callbackResult(false); }
}

export async function socialRoute(request,env,path,fetcher=fetch) {
  const cfg=authConfig(env);
  if(path==='/api/auth/providers') return request.method==='GET'?json({providers:socialProviders(env),legacySignup:!env.SUPABASE_URL}):json({error:'Method not allowed.'},405);
  if(path==='/api/auth/callback') return request.method==='GET'?callback(request,cfg,env,fetcher):json({error:'Method not allowed.'},405);
  const match=path.match(/^\/api\/auth\/(google|github)$/);
  if(!match) return null;
  if(request.method!=='POST') return json({error:'Method not allowed.'},405);
  try {return await start(request,cfg,match[1],env);}
  catch {return json({error:'Sign-in temporarily unavailable.'},503);}
}
