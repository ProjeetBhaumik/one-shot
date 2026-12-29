// Public widget configuration; secret goes directly into Cloudflare dashboard.
export function turnstileSiteKey(env) {
  return typeof env.TURNSTILE_SITE_KEY === 'string' && /^[A-Za-z0-9_-]{8,100}$/.test(env.TURNSTILE_SITE_KEY) &&
    typeof env.TURNSTILE_SECRET_KEY === 'string' && env.TURNSTILE_SECRET_KEY.length >= 20
    ? env.TURNSTILE_SITE_KEY : null;
}
// Only coarse, fixed diagnostic categories are returned. Never return upstream
// error text, the secret, token, or any provider response.
export async function checkTurnstile(request, env, token, fetcher=fetch) {
  const fail=reason=>({ok:false,reason});
  if(!turnstileSiteKey(env)) return fail('challenge_config');
  if(typeof token!=='string'||!token||token.length>2048) return fail('challenge');
  // Reuse the idempotency key only for a bounded retry of the same token.
  // A newer redirect mode is not required: manual + rejecting 3xx is fail-closed.
  const idempotencyKey=crypto.randomUUID();
  for(let attempt=0;attempt<2;attempt++) {
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),8000);
    try {
      const res=await fetcher('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
        method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},
        body:new URLSearchParams({secret:env.TURNSTILE_SECRET_KEY,response:token,idempotency_key:idempotencyKey}),
        redirect:'manual',signal:controller.signal
      });
      if(res.status>=300&&res.status<400) return fail('challenge_unavailable');
      if(res.status>=500||res.status===429) {
        if(attempt===0) continue;
        return fail('challenge_unavailable');
      }
      const result=await res.json();
      if(result.success!==true) {
        const codes=Array.isArray(result['error-codes'])?result['error-codes']:[];
        if(codes.includes('invalid-input-secret')||codes.includes('missing-input-secret')) return fail('challenge_secret');
        if(codes.includes('internal-error')) {
          if(attempt===0) continue;
          return fail('challenge_unavailable');
        }
        return fail('challenge');
      }
      if(!res.ok) return fail('challenge_unavailable');
      if(result.action!=='oneshot_auth') return fail('challenge_action');
      if(result.hostname!==new URL(request.url).hostname) return fail('challenge_hostname');
      return {ok:true};
    } catch {
      if(attempt!==0) return fail('challenge_unavailable');
    } finally {clearTimeout(timer);}
  }
  return fail('challenge_unavailable');
}
export async function verifyTurnstile(request,env,token,fetcher=fetch) {
  return (await checkTurnstile(request,env,token,fetcher)).ok;
}
