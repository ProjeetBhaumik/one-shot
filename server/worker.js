import { firstShot } from '../seed.js';
import { starterShots } from '../starter-shots.js';
import { AUTH_SCHEMA_SQL, authRoute, getAccount } from './auth.js';
import { socialRoute } from './social.js';
import { validateSubmission, screenSubmission, reviewSubmission } from './review.js';

const BUILT_INS = [firstShot, ...starterShots].map(shot => ({
  ...shot, author: 'One Shot', createdAt: null, reviewed: false, status: 'published'
}));
const schemas = [...AUTH_SCHEMA_SQL,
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
async function api(request, env, url) {
  const path=url.pathname, method=request.method, db=env.DB;
  if (method !== 'GET' && method !== 'POST') return error('Method not allowed.',405);
  if (method === 'POST' && request.headers.get('Origin') !== url.origin) return error('Origin not allowed.',403);
  if (!db) return error('Community service temporarily unavailable.',503);
  await init(db);
  const social=await socialRoute(request,env,path);
  if (social) return social;
  const auth=await authRoute(request,env,path);
  if (auth) return auth;
  if (method==='GET' && path==='/api/shots') {
    const counts=await countCopies(db);
    const {results}=await db.prepare(`SELECT ${columns} FROM shots WHERE status='published' ORDER BY created_at DESC LIMIT 1000`).all();
    const shots=[...BUILT_INS.map(s=>({...s,copyCount:counts.get(s.id)||0})),...results.map(s=>serialize(s,counts))];
    const byNew=(a,b)=>(b.createdAt||'').localeCompare(a.createdAt||'');
    if(url.searchParams.get('sort')==='trending') shots.sort((a,b)=>b.copyCount-a.copyCount||byNew(a,b));
    else shots.sort(byNew);
    return json({shots});
  }
  const match=path.match(/^\/api\/shots\/([a-zA-Z0-9-]{1,100})(?:\/(copy|withdraw))?$/);
  if (match && method==='GET' && !match[2]) {
    const shot=await publicShot(db,match[1],await countCopies(db));
    return shot ? json({shot}) : error('Shot not found.',404);
  }
  const account=await getAccount(request,env);
  if (match && method==='POST' && match[2]==='copy') {
    const shot=await publicShot(db,match[1],new Map());
    if(!shot) return error('Shot not found.',404);
    if (!account) return json({ok:true}); // anonymous copies are not tracked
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
    const result=await db.prepare("UPDATE shots SET status='withdrawn' WHERE id=? AND author_id=? AND status!='withdrawn'").bind(match[1],account.id).run();
    return result.meta.changes ? json({ok:true}) : error('Shot not found.',404);
  }
  if(method==='POST' && (path==='/api/review'||path==='/api/shots')) {
    const input=await body(request);
    if (!input || input.consent!==true) return error('Explicit consent is required.',400);
    let submission;
    try { submission=validateSubmission(input); }
    catch(e) { return error(e.message,400); }
    if(screenSubmission(submission).length) return json({error:'Remove possible sensitive information before sharing.',warnings:screenSubmission(submission)},400);
    if(path==='/api/review') {
      if (!env.AI) return error('AI review is temporarily unavailable. You can still submit manually.',503);
      if (!await limit(db,'review:'+account.id,2) || !await limit(db,'review:global',5)) return error('Free daily review limit reached. Try again tomorrow.',429);
      let result;
      try { result=await reviewSubmission(submission,env); }
      catch { return error('AI review could not be completed. Your draft is unchanged.',503); }
      await db.batch([
        db.prepare('DELETE FROM reviewed_versions WHERE day < ?').bind(daysAgo(7)),
        ...await Promise.all([submission,{...submission,content:result.revisedContent}].map(async s=>db.prepare(
          'INSERT OR REPLACE INTO reviewed_versions(account_id,digest,day) VALUES (?,?,?)'
        ).bind(account.id,await fingerprint(s),today())))
      ]);
      return json(result);
    }
    if (!await limit(db,'submit:'+account.id,5)||!await limit(db,'submit:global',50)) return error('Daily submission limit reached.',429);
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
export default {
  async fetch(request,env) {
    const url=new URL(request.url);
    if (url.pathname==='/api'||url.pathname.startsWith('/api/')) {
      try { return await api(request,env,url); }
      catch { return error('Community service temporarily unavailable.',503); }
    }
    return env.ASSETS.fetch(request);
  }
};
