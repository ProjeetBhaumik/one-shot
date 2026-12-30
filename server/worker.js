import { firstShot } from '../seed.js';
import { starterShots } from '../starter-shots.js';
import { AUTH_SCHEMA_SQL, authRoute, getAccount, clientRateAllowed, validPublicAlias, revocationStatement } from './auth.js';
import { SOCIAL_SCHEMA_SQL, socialRoute, socialProviders } from './social.js';
import { emailAuthReady, emailRoute } from './email.js';
import { validAccessMode } from './access.js';
import { turnstileSiteKey, checkTurnstile } from './turnstile.js';
import { validateSubmission, screenSubmission, reviewSubmission } from './review.js';

const BUILT_INS = [firstShot, ...starterShots].map(shot => ({
  ...shot, author: 'One Shot', createdAt: null, reviewed: false, status: 'published'
}));
const schemas = [...AUTH_SCHEMA_SQL, ...SOCIAL_SCHEMA_SQL,
  `CREATE TABLE IF NOT EXISTS shots (
    id TEXT PRIMARY KEY, author_id TEXT NOT NULL REFERENCES accounts(id),
    author_alias TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL,
    category TEXT NOT NULL, content TEXT NOT NULL, created_at TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('pending','published','withdrawn')),
    reviewed INTEGER NOT NULL DEFAULT 0
  )`,
  'CREATE INDEX IF NOT EXISTS shots_status_date ON shots(status,created_at)',
  'CREATE INDEX IF NOT EXISTS shots_author ON shots(author_id,created_at)',
  `CREATE TABLE IF NOT EXISTS copy_events (
    shot_id TEXT NOT NULL, account_id TEXT NOT NULL REFERENCES accounts(id), day TEXT NOT NULL,
    PRIMARY KEY(shot_id,account_id,day)
  )`,
  'CREATE INDEX IF NOT EXISTS copy_day ON copy_events(day)',
  `CREATE TABLE IF NOT EXISTS limits (
    scope TEXT NOT NULL, day TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY(scope,day)
  )`,
  `CREATE TABLE IF NOT EXISTS reviewed_versions (
    account_id TEXT NOT NULL REFERENCES accounts(id), digest TEXT NOT NULL, day TEXT NOT NULL,
    PRIMARY KEY(account_id,digest)
  )`,
  `CREATE TABLE IF NOT EXISTS withdrawals (
    shot_id TEXT PRIMARY KEY REFERENCES shots(id) ON DELETE CASCADE, withdrawn_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS reports (
    shot_id TEXT NOT NULL REFERENCES shots(id) ON DELETE CASCADE,
    reporter_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    reason TEXT NOT NULL CHECK(reason IN ('privacy','spam','harmful','other')),
    created_at TEXT NOT NULL, PRIMARY KEY(shot_id,reporter_id)
  )`
];
const ready = new WeakMap();
async function init(db) {
  if (!ready.has(db)) {
    const task = db.batch(schemas.map(sql => db.prepare(sql))).catch(error => {
      ready.delete(db); throw error;
    });
    ready.set(db, task);
  }
  await ready.get(db);
}

const json = (value, status = 200) => Response.json(value, {
  status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer', 'Vary': 'Cookie' }
});
const error = (message, status) => json({error: message}, status);
const today = () => new Date().toISOString().slice(0,10);
const daysAgo = n => new Date(Date.now() - n*86400000).toISOString().slice(0,10);
const columns = 'id, title, description, category, content, author_alias, created_at, status, reviewed';
const serialize = (row, counts = new Map()) => ({
  id: row.id, title: row.title, description: row.description, category: row.category,
  content: row.content, author: row.author_alias, createdAt: row.created_at,
  status: row.status, reviewed: Boolean(row.reviewed), copyCount: counts.get(row.id) || 0
});
async function countCopies(db) {
  const {results} = await db.prepare('SELECT shot_id, count(*) AS n FROM copy_events WHERE day >= ? GROUP BY shot_id')
    .bind(daysAgo(6)).all();
  return new Map(results.map(row => [row.shot_id, row.n]));
}
async function publicShot(db, id, counts) {
  const builtin = BUILT_INS.find(s => s.id === id);
  if (builtin) return {...builtin, copyCount: counts.get(id) || 0};
  const row = await db.prepare(`SELECT ${columns} FROM shots WHERE id=? AND status='published'`).bind(id).first();
  return row ? serialize(row, counts) : null;
}
async function limit(db, scope, max) {
  const result = await db.prepare(`INSERT INTO limits(scope,day,count) VALUES (?,?,1)
    ON CONFLICT(scope,day) DO UPDATE SET count=count+1 WHERE count < ?`)
    .bind(scope, today(), max).run();
  return result.meta.changes > 0;
}
async function fingerprint(s) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(
    JSON.stringify([s.title,s.description,s.category,s.content])));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2,'0')).join('');
}
async function body(request) {
  if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json' || !request.body) return null;
  if (Number(request.headers.get('Content-Length')) > 64000) return null;
  const reader = request.body.getReader();
  let length = 0;
  const chunks = [];
  try {
    while (true) {
      const {value,done} = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 64000) { await reader.cancel(); return null; }
      chunks.push(value);
    }
    const data = new Uint8Array(length); let offset=0;
    for (const chunk of chunks) { data.set(chunk,offset); offset+=chunk.byteLength; }
    const parsed=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data));
    return parsed && typeof parsed==='object' && !Array.isArray(parsed) ? parsed : null;
  } catch { return null; } finally { reader.releaseLock(); }
}
function communityOpen(env) {
  return env.COMMUNITY_ENABLED === 'true' && !!turnstileSiteKey(env) &&
    typeof env.RATE_LIMIT_SECRET === 'string' && env.RATE_LIMIT_SECRET.length >= 32 &&
    validAccessMode(env,socialProviders(env));
}
const readOnly = () => error('Community registration and contributions are temporarily paused.',503);
const clearSession = () => Response.json({ok:true},{headers:{
  'Cache-Control':'no-store','Referrer-Policy':'no-referrer',
  'Set-Cookie':'__Host-oneshot-session=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0'
}});
const CONFIRM = /^(?:privacy|spam|harmful|other)$/;
async function api(request, env, url) {
  const path=url.pathname, method=request.method, db=env.DB;
  if (method !== 'GET' && method !== 'POST') return error('Method not allowed.',405);
  if (method === 'POST' && request.headers.get('Origin') !== url.origin) return json({error:'Origin not allowed.',reason:'origin'},403);
  if (!db) return error('Community service temporarily unavailable.',503);
  await init(db);
  const enabled=communityOpen(env);
  if(path==='/api/auth/providers'&&method==='GET') return json({
    providers:socialProviders(env),legacySignup:false,communityEnabled:enabled,turnstileSiteKey:turnstileSiteKey(env),
    communitySubmissionsEnabled:enabled&&env.COMMUNITY_SUBMISSIONS_ENABLED==='true',
    emailAuthEnabled:enabled&&emailAuthReady(env),
    emailInviteRequired:enabled&&emailAuthReady(env)&&env.COMMUNITY_ACCESS==='private-test',
    accessMode:enabled?env.COMMUNITY_ACCESS:'closed',privateTestConfigured:env.COMMUNITY_ACCESS==='private-test'&&validAccessMode(env,socialProviders(env))
  });
  const emailMatch=path.match(/^\/api\/auth\/email\/(signup|login|verify|recover|reset)$/);
  if(emailMatch) {
    if(!enabled||!emailAuthReady(env)) return readOnly();
    if(method!=='POST') return error('Method not allowed.',405);
    return emailRoute(request,env,emailMatch[1],await body(request));
  }
  // Recovery-code registration, login and rotation are retired on the public Worker.
  if(['/api/account','/api/login','/api/recovery/rotate'].includes(path)) return error('Use social sign-in.',403);
  if(!enabled&&(/^\/api\/auth\/(google|github|callback)$/.test(path)||
      (method==='POST'&&(path==='/api/review'||path==='/api/shots')))) return readOnly();
  if(method==='POST'&&/^\/api\/auth\/(google|github)$/.test(path)) {
    // Rate limit first so invalid challenges cannot flood the upstream verifier.
    if(!await clientRateAllowed(request,env,'challenge',15,3600)) return error('Too many authentication attempts.',429);
    const input=await body(request);
    const check=await checkTurnstile(request,env,input?.turnstileToken,fetch);
    if(!check.ok) return json({error:'Complete the security check and try again.',reason:check.reason},403);
    const headers=new Headers(request.headers);
    headers.delete('Content-Length');
    delete input.turnstileToken;
    request=new Request(request.url,{method,headers,body:JSON.stringify(input)});
  }
  const social=await socialRoute(request,env,path);
  if (social) return social;
  const auth=await authRoute(request,env,path);
  if (auth) return auth;
  if (method==='GET' && path==='/api/shots') {
    const counts=await countCopies(db);
    const {results}=await db.prepare(`SELECT ${columns} FROM shots WHERE status='published' ORDER BY created_at DESC LIMIT 100`).all();
    const shots=[...BUILT_INS.map(s=>({...s,copyCount:counts.get(s.id)||0})),...results.map(s=>serialize(s,counts))];
    const byNew=(a,b)=>(b.createdAt||'').localeCompare(a.createdAt||'');
    if(url.searchParams.get('sort')==='trending') shots.sort((a,b)=>b.copyCount-a.copyCount||byNew(a,b));
    else shots.sort(byNew);
    return json({shots});
  }
  const match=path.match(/^\/api\/shots\/([a-zA-Z0-9-]{1,100})(?:\/(copy|withdraw|delete|report))?$/);
  if (match && method==='GET' && !match[2]) {
    const shot=await publicShot(db,match[1],await countCopies(db));
    return shot ? json({shot}) : error('Shot not found.',404);
  }
  const account=await getAccount(request,env);
  if (match && method==='POST' && match[2]==='copy') {
    const shot=await publicShot(db,match[1],new Map());
    if(!shot) return error('Shot not found.',404);
    if (!account || !enabled) return json({ok:true}); // anonymous and read-only copies are not tracked
    if (!await limit(db,'copy:'+account.id,100)) return error('Daily copy tracking limit reached.',429);
    await db.batch([
      db.prepare('DELETE FROM copy_events WHERE day < ?').bind(daysAgo(6)),
      db.prepare('INSERT OR IGNORE INTO copy_events(shot_id,account_id,day) VALUES (?,?,?)').bind(shot.id,account.id,today())
    ]);
    return json({ok:true});
  }
  if (!account) return error('Sign in to continue.',401);
  if(method==='GET' && path==='/api/mine') {
    const {results}=await db.prepare(`SELECT ${columns} FROM shots WHERE author_id=? ORDER BY created_at DESC LIMIT 1000`).bind(account.id).all();
    return json({shots:results.map(s=>serialize(s))});
  }
  if(match && method==='POST' && match[2]==='withdraw') {
    const results=await db.batch([
      db.prepare("INSERT OR IGNORE INTO withdrawals(shot_id,withdrawn_at) SELECT id,? FROM shots WHERE id=? AND author_id=? AND status!='withdrawn'")
        .bind(new Date().toISOString(),match[1],account.id),
      db.prepare("UPDATE shots SET status='withdrawn' WHERE id=? AND author_id=? AND status!='withdrawn'").bind(match[1],account.id)
    ]);
    return results[1].meta.changes ? json({ok:true}) : error('Shot not found.',404);
  }
  if(match && method==='POST' && match[2]==='delete') {
    if((await body(request))?.confirm!==true) return error('Explicit deletion confirmation required.',400);
    const id=match[1];
    const results=await db.batch([
      db.prepare('DELETE FROM copy_events WHERE shot_id=? AND EXISTS (SELECT 1 FROM shots WHERE id=? AND author_id=?)').bind(id,id,account.id),
      db.prepare('DELETE FROM reports WHERE shot_id=? AND EXISTS (SELECT 1 FROM shots WHERE id=? AND author_id=?)').bind(id,id,account.id),
      db.prepare('DELETE FROM withdrawals WHERE shot_id=? AND EXISTS (SELECT 1 FROM shots WHERE id=? AND author_id=?)').bind(id,id,account.id),
      db.prepare('DELETE FROM shots WHERE id=? AND author_id=?').bind(id,account.id)
    ]);
    return results[3].meta.changes?json({ok:true}):error('Shot not found.',404);
  }
  if(match && method==='POST' && match[2]==='report') {
    const input=await body(request);
    if(typeof input?.reason!=='string'||!CONFIRM.test(input.reason)) return error('Choose a report reason.',400);
    if(!await limit(db,'report:'+account.id,10)) return error('Daily report limit reached.',429);
    const result=await db.prepare(`INSERT OR IGNORE INTO reports(shot_id,reporter_id,reason,created_at)
       SELECT id,?,?,? FROM shots WHERE id=? AND status='published'`)
      .bind(account.id,input.reason,new Date().toISOString(),match[1]).run();
    if(result.meta.changes) return json({ok:true});
    const existing=await db.prepare('SELECT 1 FROM reports WHERE shot_id=? AND reporter_id=?').bind(match[1],account.id).first();
    return existing?json({ok:true}):error('Shot not found.',404);
  }
  if(method==='POST' && path==='/api/delete-account') {
    if((await body(request))?.confirm!==true) return error('Explicit deletion confirmation required.',400);
    const id=account.id;
    await db.batch([
      db.prepare('DELETE FROM copy_events WHERE account_id=? OR shot_id IN (SELECT id FROM shots WHERE author_id=?)').bind(id,id),
      db.prepare('DELETE FROM reports WHERE reporter_id=? OR shot_id IN (SELECT id FROM shots WHERE author_id=?)').bind(id,id),
      db.prepare('DELETE FROM withdrawals WHERE shot_id IN (SELECT id FROM shots WHERE author_id=?)').bind(id),
      db.prepare('DELETE FROM reviewed_versions WHERE account_id=?').bind(id),
      db.prepare('DELETE FROM shots WHERE author_id=?').bind(id),
      db.prepare('DELETE FROM sessions WHERE account_id=?').bind(id),
      db.prepare('DELETE FROM limits WHERE scope IN (?,?,?,?,?)').bind('copy:'+id,'review:'+id,'submit:'+id,'report:'+id,'alias:'+id),
      db.prepare('DELETE FROM auth_limits WHERE scope IN (?,?)').bind('account:'+id,'alias:'+id),
      revocationStatement(db,id),
      db.prepare('DELETE FROM accounts WHERE id=?').bind(id)
    ]);
    return clearSession();
  }
  if(method==='POST' && (path==='/api/review'||path==='/api/shots')) {
    if(env.COMMUNITY_SUBMISSIONS_ENABLED!=='true') return error('New community submissions are currently paused.',503);
    const input=await body(request);
    if (!input || input.consent!==true) return error('Explicit consent is required.',400);
    let submission;
    try { submission=validateSubmission(input); }
    catch(e) { return error(e.message,400); }
    if(screenSubmission(submission).length) return json({error:'Remove possible sensitive information before sharing.',warnings:screenSubmission(submission)},400);
    if(path==='/api/shots'&&!validPublicAlias(account.alias)) return error('Choose an available username before submitting.',400);
    // Only allowlisted private testers receive additional bounded review attempts.
    // Both modes still share the same counters, so switching modes does not reset quota.
    const privateTest=env.COMMUNITY_ACCESS==='private-test';
    const isReview=path==='/api/review';
    if(!await clientRateAllowed(request,env,isReview?'review':'submit',isReview?(privateTest?8:3):8,86400))
      return isReview?json({error:'Daily request limit reached.',reason:'review_network_limit'},429):error('Daily request limit reached.',429);
    if(path==='/api/review') {
      if (typeof env.AI?.run !== 'function') return json({error:'AI review is unavailable.',reason:'binding_missing'},503);
      if (!await limit(db,'review:'+account.id,privateTest?5:2)) return json({error:'Daily review limit reached.',reason:'review_account_limit'},429);
      if (!await limit(db,'review:global',privateTest?8:5)) return json({error:'Site daily review limit reached.',reason:'review_global_limit'},429);
      let result;
      try { result=await reviewSubmission(submission,env); }
      catch (e) {
        const reason=['binding_missing','inference_failed','invalid_output'].includes(e?.reason)?e.reason:'review_unavailable';
        return json({error:'AI review could not be completed. Your draft is unchanged.',reason},503);
      }
      await db.batch([
        db.prepare('DELETE FROM reviewed_versions WHERE day < ?').bind(daysAgo(7)),
        ...await Promise.all([submission,{...submission,content:result.revisedContent}].map(async s=>db.prepare(
          'INSERT OR REPLACE INTO reviewed_versions(account_id,digest,day) VALUES (?,?,?)'
        ).bind(account.id,await fingerprint(s),today())))
      ]);
      return json(result);
    }
    if (!await limit(db,'submit:'+account.id,5)||!await limit(db,'submit:global',50)) return error('Daily submission limit reached.',429);
    // Only the public catalogue and this account's own pending submissions may
    // influence duplicate feedback. Other accounts' drafts must remain private.
    const exactDuplicate = BUILT_INS.some(shot=>shot.content.trim()===submission.content) ||
      await db.prepare("SELECT 1 FROM shots WHERE content=? AND (status='published' OR (author_id=? AND status='pending')) LIMIT 1")
        .bind(submission.content,account.id).first();
    if (exactDuplicate) return error('This exact prompt already exists in the public library or your pending submissions. Make a meaningfully different contribution.',409);
    const reviewed=await db.prepare('SELECT 1 FROM reviewed_versions WHERE account_id=? AND digest=? AND day>=?')
      .bind(account.id,await fingerprint(submission),daysAgo(7)).first();
    const id=crypto.randomUUID(), createdAt=new Date().toISOString();
    await db.batch([
      db.prepare('DELETE FROM limits WHERE day < ?').bind(daysAgo(7)),
      db.prepare(`INSERT INTO shots(id,author_id,author_alias,title,description,category,content,created_at,status,reviewed)
        VALUES (?,?,?,?,?,?,?,?,'pending',?)`).bind(id,account.id,account.alias,submission.title,submission.description,
          submission.category,submission.content,createdAt,reviewed?1:0)
    ]);
    return json({shot:{id,...submission,author:account.alias,createdAt,status:'pending',reviewed:!!reviewed,copyCount:0},status:'pending'},201);
  }
  return error('Not found.',404);
}
// Retention routine runs daily; published prompts remain until owner deletion.
export async function cleanup(env) {
  if(!env.DB) return;
  const db=env.DB;
  await init(db);
  const expired="SELECT id FROM shots WHERE (status='pending' AND created_at < ?) OR (status='withdrawn' AND COALESCE((SELECT withdrawn_at FROM withdrawals WHERE shot_id=shots.id),created_at) < ?)";
  const args=[daysAgo(90),daysAgo(30)];
  await db.batch([
    db.prepare('DELETE FROM copy_events WHERE day < ? OR shot_id IN ('+expired+')').bind(daysAgo(6),...args),
    db.prepare('DELETE FROM reports WHERE created_at < ? OR shot_id IN ('+expired+')').bind(daysAgo(90),...args),
    db.prepare('DELETE FROM shots WHERE id IN ('+expired+')').bind(...args),
    db.prepare('DELETE FROM withdrawals WHERE shot_id NOT IN (SELECT id FROM shots)'),
    db.prepare('DELETE FROM reviewed_versions WHERE day < ?').bind(daysAgo(7)),
    db.prepare('DELETE FROM limits WHERE day < ?').bind(daysAgo(7)),
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(Math.floor(Date.now()/1000)),
    db.prepare('DELETE FROM auth_limits WHERE bucket < ?').bind(Math.floor(Date.now()/3600000)-48),
    db.prepare('DELETE FROM client_limits WHERE bucket_start < ?').bind(Math.floor(Date.now()/1000)-172800),
    db.prepare('DELETE FROM auth_revocations WHERE revoked_at_ms < ?').bind(Date.now()-86400000),
    db.prepare('DELETE FROM oauth_flows WHERE expires_at <= ?').bind(Math.floor(Date.now()/1000))
  ]);
}
export default {
  async scheduled(_event, env, ctx) {ctx.waitUntil(cleanup(env));},
  async fetch(request,env) {
    const url=new URL(request.url);
    if (url.pathname==='/api'||url.pathname.startsWith('/api/')) {
      try { return await api(request,env,url); }
      catch { return error('Community service temporarily unavailable.',503); }
    }
    return env.ASSETS.fetch(request);
  }
};
