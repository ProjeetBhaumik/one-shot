// Public widget configuration; secret goes directly into Cloudflare dashboard.
export function turnstileSiteKey(env) {
  return typeof env.TURNSTILE_SITE_KEY === 'string' && /^[A-Za-z0-9_-]{8,100}$/.test(env.TURNSTILE_SITE_KEY) &&
    typeof env.TURNSTILE_SECRET_KEY === 'string' && env.TURNSTILE_SECRET_KEY.length >= 20
    ? env.TURNSTILE_SITE_KEY : null;
}
export async function verifyTurnstile(request, env, token, fetcher=fetch) {
  if(!turnstileSiteKey(env)||typeof token!=='string'||!token||token.length>2048) return false;
  try {
    const res=await fetcher('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({secret:env.TURNSTILE_SECRET_KEY,response:token}),
      redirect:'error',signal:AbortSignal.timeout(6000)
    });
    if(!res.ok) return false;
    const result=await res.json();
    return result.success===true && result.action==='oneshot_auth' &&
      result.hostname===new URL(request.url).hostname;
  } catch { return false; }
}
