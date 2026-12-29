// Email authentication uses Supabase Auth only. No passwords, mail codes or
// provider tokens are stored by One Shot. Disabled until operator configures
// confirmed email, OTP templates, SMTP and Supabase's own CAPTCHA protection.
import {authConfig, providerJSON} from './social.js';
import {createSocialSession, revokeIdentitySessions, clientRateAllowed} from './auth.js';
import {testEmails, validAccessMode} from './access.js';
import {checkTurnstile,turnstileSiteKey} from './turnstile.js';

const actions = new Set(['signup','login','verify','recover','reset']);
const emailPattern = /^[-a-z0-9.!#$%&'*+/=?^_`{|}~]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
const subjectPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const json = (data,status=200,headers={}) => Response.json(data,{status,headers:{
  'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',...headers
}});
const error=(message,status)=>json({error:message},status);
const unavailable=()=>error('Email sign-in is unavailable.',503);
const invalid=()=>error('Check your email, password or verification code.',401);
const accepted=()=>json({ok:true});
const validPassword=p=>typeof p==='string'&&p.length>=12&&new TextEncoder().encode(p).length<=72;
const loginPassword=p=>typeof p==='string'&&p.length>=1&&new TextEncoder().encode(p).length<=72;
const sendAction=a=>a==='signup'||a==='recover';
const codeAction=a=>a==='verify'||a==='reset';

export function emailAuthReady(env) {
  const cfg=authConfig(env);
  return env.EMAIL_AUTH_ENABLED==='true'&&env.COMMUNITY_ENABLED==='true'&&!!cfg&&
    !!turnstileSiteKey(env)&&
    (env.COMMUNITY_ACCESS!=='private-test'||(typeof env.EMAIL_TEST_INVITE==='string'&&env.EMAIL_TEST_INVITE.length>=32&&env.EMAIL_TEST_INVITE.length<=256))&&
    typeof env.RATE_LIMIT_SECRET==='string'&&env.RATE_LIMIT_SECRET.length>=32&&
    validAccessMode(env,cfg.providers);
}
function validIdentity(user,email) {
  return typeof user?.id==='string'&&subjectPattern.test(user.id)&&
    typeof user.email==='string'&&user.email.toLowerCase()===email&&!!user.email_confirmed_at&&
    user.is_anonymous!==true&&Array.isArray(user.app_metadata?.providers)&&user.app_metadata.providers.includes('email');
}
export async function emailRoute(request,env,action,input,fetcher=fetch) {
  if(!actions.has(action)) return error('Not found.',404);
  if(request.method!=='POST') return error('Method not allowed.',405);
  if(!emailAuthReady(env)) return unavailable();
  const cfg=authConfig(env);
  if(new URL(request.url).origin!==cfg.origin||request.headers.get('Origin')!==cfg.origin)
    return error('Origin not allowed.',403);
  const email=typeof input?.email==='string'?input.email.trim().toLowerCase():'';
  const password=input?.password;
  const token=input?.turnstileToken;
  const otp=input?.code;
  if(email.length>254||!emailPattern.test(email)||typeof token!=='string'||!token||token.length>2048||
    (action==='login'&&!loginPassword(password))||
    ((action==='signup'||action==='reset')&&!validPassword(password))||
    (codeAction(action)&&(typeof otp!=='string'||!/^\d{6}$/.test(otp)))) return error('Invalid input.',400);
  if(!await clientRateAllowed(request,env,'email-'+action,sendAction(action)?3:10,3600))
    return error('Too many attempts.',429);
  // In beta a separate unguessable operator-provided invite protects the
  // private email allowlist from probing. Never return or persist it.
  if(env.COMMUNITY_ACCESS==='private-test') {
    const invite=input?.invite;
    if(typeof invite!=='string'||invite.length>256) return invalid();
    const enc=new TextEncoder();
    const key=await crypto.subtle.importKey('raw',enc.encode(env.RATE_LIMIT_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
    const expected=await crypto.subtle.sign('HMAC',key,enc.encode(env.EMAIL_TEST_INVITE));
    if(!await crypto.subtle.verify('HMAC',key,expected,enc.encode(invite))) return invalid();
    if(!testEmails(env)?.includes(email)) return sendAction(action)?accepted():invalid();
  }
  const attemptStartedAt=Date.now();
  const base=cfg.base+'/auth/v1';
  const headers={apikey:cfg.key,'Content-Type':'application/json',Accept:'application/json'};
  const call=(path,body,accessToken,method='POST')=>providerJSON(fetcher,base+path,{
    method,headers:{...headers,...(accessToken?{Authorization:'Bearer '+accessToken}:{})},
    ...(body===undefined?{}:{body:JSON.stringify(body)})
  },sendAction(action)?25000:10000);
  try {
    // A Turnstile token is single-use. Supabase must verify it for signup,
    // password login and recovery requests. OTP verification has its own
    // Worker Siteverify check and Supabase's native OTP limits.
    const security={gotrue_meta_security:{captcha_token:token}};
    if(sendAction(action)) {
      const result=await call(action==='signup'?'/signup':'/recover',{
        email,...(action==='signup'?{password}:{}),...security
      });
      // Never issue a session from a signup response. Auto-confirm must be off.
      if(result?.access_token) return unavailable();
      // Generic response, including duplicate/nonexistent address or provider
      // rejection, avoids account enumeration. Never relay provider messages.
      return accepted();
    }
    if(codeAction(action)) {
      const checked=await checkTurnstile(request,env,token,fetcher);
      if(!checked.ok) return error('Security check unsuccessful.',403);
    }
    const result=action==='login'
      ? await call('/token?grant_type=password',{email,password,...security})
      : await call('/verify',{email,token:otp,type:action==='reset'?'recovery':'email'});
    const accessToken=result?.access_token;
    if(typeof accessToken!=='string'||!accessToken||accessToken.length>16000) return invalid();
    const user=await call('/user',undefined,accessToken,'GET');
    if(!validIdentity(user,email)) return invalid();
    if(action==='reset') {
      // Invalidate One Shot sessions before changing password; on update
      // failure the user can safely repeat recovery. No recovery session issued.
      await revokeIdentitySessions(env,cfg.base,user.id);
      const updated=await call('/user',{password},accessToken,'PUT');
      if(!validIdentity(updated,email)||updated.id!==user.id) return invalid();
      await revokeIdentitySessions(env,cfg.base,user.id);
      return json({ok:true},200,{'Set-Cookie':'__Host-oneshot-session=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0'});
    }
    const session=await createSocialSession(request,env,cfg.base,user.id,attemptStartedAt);
    return json({ok:true},200,{'Set-Cookie':session});
  } catch {return unavailable();}
}
