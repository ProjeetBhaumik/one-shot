// Private configuration only. Never return the allowlist or identity data.
export function testEmails(env) {
  if(typeof env.TEST_USER_EMAILS!=='string'||env.TEST_USER_EMAILS.length>4096) return null;
  const emails=env.TEST_USER_EMAILS.split(',').map(e=>e.trim().toLowerCase());
  if(!emails.length||emails.length>20||emails.some(e=>e.length>254||!/^[-a-z0-9.!#$%&'*+/=?^_`{|}~]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(e))) return null;
  return [...new Set(emails)].sort();
}

export function validAccessMode(env,providers) {
  if(env.COMMUNITY_ACCESS==='public') return providers.length>0;
  return env.COMMUNITY_ACCESS==='private-test'&&providers.length===1&&providers[0]==='google'&&!!testEmails(env);
}

export function allowedTestIdentity(env,user,provider) {
  const emails=testEmails(env);
  const email=typeof user.email==='string'?user.email.toLowerCase():'';
  if(provider!=='google'||!emails?.includes(email)||!user.email_confirmed_at) return false;
  // Provider identity data from the authenticated Supabase user endpoint,
  // never editable user_metadata or an email supplied by the browser.
  return Array.isArray(user.identities)&&user.identities.some(identity=>
    identity.provider==='google'&&identity.identity_data?.email_verified===true&&
    typeof identity.identity_data.email==='string'&&identity.identity_data.email.toLowerCase()===email);
}
