// One Shot account and session management. The recovery code is a bearer
// credential; only its SHA-256 digest is persisted. No password or email needed.
import { screenSubmission } from './review.js';
import { testEmails } from './access.js';

const COOKIE = '__Host-oneshot-session';
const SESSION_AGE = 7 * 24 * 60 * 60;
const MAX_BODY = 4096;
const RECOVERY_PATTERN = /^osr_[A-Za-z0-9_-]{43}$/;
const SESSION_PATTERN = /^oss_[A-Za-z0-9_-]{43}$/;

export const AUTH_SCHEMA_SQL = [
  `CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY, alias TEXT NOT NULL,
    recovery_hash TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS sessions_expires ON sessions(expires_at)',
  `CREATE TABLE IF NOT EXISTS auth_revocations (
    account_id TEXT PRIMARY KEY, revoked_at_ms INTEGER NOT NULL
  )`,
  // Clamp any sessions issued under the previous 30-day policy.
  'UPDATE sessions SET expires_at = unixepoch() + 604800 WHERE expires_at > unixepoch() + 604800',
  // Non-unique index plus triggers protects new inserts/updates without requiring
  // a lossy migration of existing accounts that may have duplicate labels.
  'CREATE INDEX IF NOT EXISTS accounts_alias_lower ON accounts(lower(alias))',
  `CREATE TRIGGER IF NOT EXISTS unique_new_alias BEFORE INSERT ON accounts
    WHEN EXISTS(SELECT 1 FROM accounts WHERE lower(alias)=lower(NEW.alias) AND id<>NEW.id)
    BEGIN SELECT RAISE(ABORT,'alias unavailable'); END`,
  `CREATE TRIGGER IF NOT EXISTS unique_changed_alias BEFORE UPDATE OF alias ON accounts
    WHEN EXISTS(SELECT 1 FROM accounts WHERE lower(alias)=lower(NEW.alias) AND id<>NEW.id)
    BEGIN SELECT RAISE(ABORT,'alias unavailable'); END`,
  `CREATE TABLE IF NOT EXISTS auth_limits (
    scope TEXT NOT NULL, bucket INTEGER NOT NULL, count INTEGER NOT NULL,
    PRIMARY KEY (scope, bucket)
  )`,
  `CREATE TABLE IF NOT EXISTS client_limits (
    bucket_start INTEGER NOT NULL, fingerprint TEXT NOT NULL, count INTEGER NOT NULL,
    PRIMARY KEY (bucket_start, fingerprint)
  )`
];

function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

function randomToken(prefix) {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return prefix + btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function digest(value) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}

// Private-test sessions cannot be used in public mode (or after the
// allowlist changes), and ordinary sessions cannot be used in private tests.
async function sessionDigest(token, env) {
  if(env.COMMUNITY_ACCESS !== 'private-test') return digest(token);
  const emails=testEmails(env);
  if(!emails || typeof env.RATE_LIMIT_SECRET!=='string'||env.RATE_LIMIT_SECRET.length<32)
    return null;
  return digest(JSON.stringify(['private-test-session-v1',token,emails,env.RATE_LIMIT_SECRET]));
}

function cookie(token, maxAge = SESSION_AGE) {
  return `${COOKIE}=${token}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${maxAge}`;
}

function sessionToken(request) {
  const matches = (request.headers.get('Cookie') || '').split(';')
    .map(part => part.trim())
    .filter(part => part.startsWith(COOKIE + '='));
  if (matches.length !== 1) return null;
  const token = matches[0].slice(COOKIE.length + 1);
  return SESSION_PATTERN.test(token) ? token : null;
}

function json(data, status = 200, headers = {}) {
  return Response.json(data, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'Vary': 'Cookie',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      ...headers,
    },
  });
}

function fail(error, status, headers) {
  return json({ error }, status, headers);
}

async function readBody(request) {
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return null;
  }
  if (Number(request.headers.get('Content-Length')) > MAX_BODY || !request.body) return null;
  const reader = request.body.getReader();
  let size = 0;
  const chunks = [];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    const buffer = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      buffer.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

async function rateAllowed(db, scope, limit) {
  // Fixed one-hour budget, charged only for valid account actions.
  const bucket = Math.floor(nowSeconds() / 3600);
  const result = await db.prepare(
    `INSERT INTO auth_limits (scope, bucket, count) VALUES (?, ?, 1)
     ON CONFLICT(scope, bucket) DO UPDATE SET count = count + 1 WHERE count < ?`
  ).bind(scope, bucket, limit).run();
  return result.meta.changes > 0;
}

// The worker receives CF-Connecting-IP from Cloudflare's ingress. Do not trust
// X-Forwarded-For or a value provided by the request body. Refuse to open auth
// when either the ingress metadata or the operator's HMAC secret is absent.
function clientNetwork(request) {
  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip || !/^[0-9a-f:.]+$/i.test(ip)) throw new Error('Missing ingress identity');
  if (ip.includes(':')) {
    // URL parsing validates IPv6 and normalizes its representation, then keep
    // only the /64 network; rotating interface addresses cannot evade limits.
    const normalized = new URL('https://[' + ip + ']/').hostname.slice(1, -1);
    const halves = normalized.split('::');
    const left = halves[0] ? halves[0].split(':') : [];
    const right = halves.length===2 && halves[1] ? halves[1].split(':') : [];
    const groups = halves.length===2 ? [...left,...Array(8-left.length-right.length).fill('0'),...right] : left;
    if (groups.length!==8) throw new Error('Invalid ingress identity');
    // IPv4-mapped IPv6 should not collapse all clients into one /64.
    if (groups.slice(0,5).every(g=>parseInt(g,16)===0) && parseInt(groups[5],16)===0xffff)
      return 'v4:' + [parseInt(groups[6],16)>>8,parseInt(groups[6],16)&255,parseInt(groups[7],16)>>8,parseInt(groups[7],16)&255].join('.');
    return 'v6:' + groups.slice(0,4).map(g=>parseInt(g,16).toString(16)).join(':');
  }
  const groups=ip.split('.');
  if(groups.length!==4||!groups.every(g=>/^\d{1,3}$/.test(g)&&Number(g)<=255)) throw new Error('Invalid ingress identity');
  return 'v4:' + groups.map(Number).join('.');
}

// Rotating, scoped fingerprints avoid persisting raw IP addresses or stable IP
// hashes. This limits a network, not a person, and is not a DDoS defence.
const purgeTimes = new WeakMap();
export async function clientRateAllowed(request, env, scope, max, windowSeconds=3600) {
  if(typeof env.RATE_LIMIT_SECRET!=='string'||env.RATE_LIMIT_SECRET.length<32)
    throw new Error('Rate limiting unavailable');
  if(!Number.isSafeInteger(max)||max<1||!Number.isSafeInteger(windowSeconds)||windowSeconds<60||windowSeconds>86400)
    throw new Error('Invalid rate limit');
  const now=nowSeconds(), bucket=Math.floor(now/windowSeconds)*windowSeconds;
  const network=clientNetwork(request);
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.RATE_LIMIT_SECRET),
    {name:'HMAC',hash:'SHA-256'},false,['sign']);
  const bytes=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(JSON.stringify([scope,windowSeconds,bucket,network])));
  const fingerprint=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
  if((purgeTimes.get(env.DB)||0)<=now-3600) {
    await env.DB.prepare('DELETE FROM client_limits WHERE bucket_start < ?').bind(now-172800).run();
    purgeTimes.set(env.DB,now);
  }
  const result=await env.DB.prepare(`INSERT INTO client_limits(bucket_start,fingerprint,count) VALUES(?,?,1)
    ON CONFLICT(bucket_start,fingerprint) DO UPDATE SET count=count+1 WHERE count<?`)
    .bind(bucket,fingerprint,max).run();
  return result.meta.changes>0;
}

export function validPublicAlias(alias) {
  if(typeof alias!=='string'||! /^[A-Za-z0-9][A-Za-z0-9_-]{2,29}$/.test(alias)) return false;
  const canonical=alias.toLowerCase().replace(/[-_]/g,'');
  // Official/role-like display labels must not be mistaken for site staff.
  if(/^(?:oneshot|admin|administrator|moderator|support|staff|official|system|root|member)/.test(canonical)) return false;
  return screenSubmission({content:alias}).length===0;
}
async function aliasExists(db,alias,except='') {
  return !!await db.prepare('SELECT 1 AS present FROM accounts WHERE lower(alias)=lower(?) AND id<>? LIMIT 1')
    .bind(alias,except).first();
}
const aliasFailure=()=>fail('Choose an available username (3–30 letters, numbers, underscores or hyphens; no personal identifiers or official names).',400);
const aliasConflict=()=>fail('Username is unavailable.',409);

function rateError() {
  return fail('Too many requests. Please try again later.', 429, { 'Retry-After': '3600' });
}

async function purgeExpired(db) {
  const now = nowSeconds();
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now),
    db.prepare('DELETE FROM auth_limits WHERE bucket < ?').bind(Math.floor(now / 3600) - 48),
  ]);
}

function publicAccount(row) {
  return { id: row.id, alias: row.alias };
}

export async function getAccount(request, env) {
  const token = sessionToken(request);
  if (!token) return null;
  const tokenHash=await sessionDigest(token,env);
  if(!tokenHash) return null;
  const result = await env.DB.prepare(
    `SELECT a.id, a.alias FROM sessions s
     JOIN accounts a ON a.id = s.account_id
     WHERE s.token_hash = ? AND s.expires_at > ?`
  ).bind(tokenHash, nowSeconds()).first();
  return result ? publicAccount(result) : null;
}

function newSessionStatement(db, tokenHash, accountId, expiresAt) {
  return db.prepare('INSERT INTO sessions (token_hash, account_id, expires_at) VALUES (?, ?, ?)')
    .bind(tokenHash, accountId, expiresAt);
}

async function signup(request, env) {
  const db=env.DB;
  if (!await clientRateAllowed(request,env,'signup-attempt',30)) return rateError();
  const body = await readBody(request);
  const alias = typeof body?.alias === 'string' ? body.alias.trim() : '';
  if (!validPublicAlias(alias)) return aliasFailure();
  if (await aliasExists(db,alias)) return aliasConflict();
  if (!await clientRateAllowed(request,env,'signup-valid',5)) return rateError();
  if (!await rateAllowed(db, 'signup', 60)) return rateError();

  const id = crypto.randomUUID();
  const recoveryCode = randomToken('osr_');
  const token = randomToken('oss_');
  const now = nowSeconds();
  const oldToken = sessionToken(request);
  const statements = [
    db.prepare('INSERT INTO accounts (id, alias, recovery_hash, created_at) VALUES (?, ?, ?, ?)')
      .bind(id, alias, await digest(recoveryCode), now),
    newSessionStatement(db, await digest(token), id, now + SESSION_AGE),
  ];
  if (oldToken) statements.push(db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await digest(oldToken)));
  await db.batch(statements);
  return json({ account: { id, alias }, recoveryCode }, 201, { 'Set-Cookie': cookie(token) });
}

async function login(request, env) {
  const db=env.DB;
  if (!await clientRateAllowed(request,env,'login-attempt',30)) return rateError();
  const body = await readBody(request);
  const code = typeof body?.recoveryCode === 'string' ? body.recoveryCode.trim() : '';
  if (!RECOVERY_PATTERN.test(code)) return fail('Invalid recovery code.', 401);
  const row = await db.prepare('SELECT id, alias FROM accounts WHERE recovery_hash = ?')
    .bind(await digest(code)).first();
  if (!row) return fail('Invalid recovery code.', 401);
  if (!await rateAllowed(db, 'account:' + row.id, 12)) return rateError();
  // Failed guesses cannot exhaust the site-wide successful-login quota.
  if (!await rateAllowed(db, 'login', 180)) return rateError();

  await purgeExpired(db);
  const token = randomToken('oss_');
  const oldToken = sessionToken(request);
  const credentialHash=await digest(code);
  const statements = [
    // Prevent a concurrent recovery rotation from issuing a stale-credential session.
    db.prepare('INSERT INTO sessions(token_hash,account_id,expires_at) SELECT ?,id,? FROM accounts WHERE id=? AND recovery_hash=?')
      .bind(await digest(token),nowSeconds()+SESSION_AGE,row.id,credentialHash),
  ];
  if (oldToken) statements.push(db.prepare('DELETE FROM sessions WHERE token_hash=? AND EXISTS(SELECT 1 FROM accounts WHERE id=? AND recovery_hash=?)')
    .bind(await digest(oldToken),row.id,credentialHash));
  const result=await db.batch(statements);
  if (!result[0].meta.changes) return fail('Invalid recovery code.',401);
  return json({ account: publicAccount(row) }, 200, { 'Set-Cookie': cookie(token) });
}

async function logout(request, env) {
  const db=env.DB;
  const token = sessionToken(request);
  if (token) {
    await db.prepare('DELETE FROM sessions WHERE token_hash IN (?,?)').bind(await digest(token),await sessionDigest(token,env)).run();
  }
  return json({ ok: true }, 200, { 'Set-Cookie': cookie('', 0) });
}

const METHODS = new Map([
  ['/api/account', 'POST'],
  ['/api/login', 'POST'],
  ['/api/logout', 'POST'],
  ['/api/logout-all', 'POST'],
  ['/api/recovery/rotate', 'POST'],
  ['/api/me', 'GET'],
  ['/api/alias', 'POST'],
]);

export async function authRoute(request, env, path) {
  const method = METHODS.get(path);
  if (!method) return null;
  if (request.method !== method) return fail('Method not allowed.', 405, { 'Allow': method });
  try {
    switch (path) {
      case '/api/account': return env.SUPABASE_URL ? fail('Use social sign-in to create an account.', 403) : await signup(request, env);
      case '/api/login': return env.COMMUNITY_ACCESS==='private-test'?fail('Use approved Google sign-in during private testing.',403):await login(request, env);
      case '/api/logout': return await logout(request, env);
      case '/api/logout-all': {
        const account=await getAccount(request,env);
        if(!account) return fail('Sign in to continue.',401);
        await env.DB.batch([revocationStatement(env.DB,account.id),
          env.DB.prepare('DELETE FROM sessions WHERE account_id=?').bind(account.id)]);
        return json({ok:true},200,{'Set-Cookie':cookie('',0)});
      }
      case '/api/recovery/rotate': {
        if(env.COMMUNITY_ACCESS==='private-test') return fail('Unavailable during private testing.',403);
        const account=await getAccount(request,env);
        if(!account) return fail('Sign in to continue.',401);
        // Social accounts have no usable recovery credential.
        if(!await clientRateAllowed(request,env,'recovery-rotate',5)) return rateError();
        const body=await readBody(request);
        const oldCode=typeof body?.recoveryCode==='string'?body.recoveryCode.trim():'';
        if(!RECOVERY_PATTERN.test(oldCode)) return fail('Invalid recovery code.',401);
        const oldHash=await digest(oldCode);
        const replacement=randomToken('osr_'), newHash=await digest(replacement);
        const token=randomToken('oss_');
        const result=await env.DB.batch([
          env.DB.prepare('UPDATE accounts SET recovery_hash=? WHERE id=? AND recovery_hash=?')
            .bind(newHash,account.id,oldHash),
          env.DB.prepare('DELETE FROM sessions WHERE account_id=? AND EXISTS(SELECT 1 FROM accounts WHERE id=? AND recovery_hash=?)')
            .bind(account.id,account.id,newHash),
          env.DB.prepare('INSERT INTO sessions(token_hash,account_id,expires_at) SELECT ?,id,? FROM accounts WHERE id=? AND recovery_hash=?')
            .bind(await digest(token),nowSeconds()+SESSION_AGE,account.id,newHash)
        ]);
        if(!result[0].meta.changes) return fail('Invalid recovery code.',401);
        return json({account,recoveryCode:replacement},200,{'Set-Cookie':cookie(token)});
      }
      case '/api/me': return json({ account: await getAccount(request, env) });
      case '/api/alias': {
        const account = await getAccount(request, env);
        if (!account) return fail('Sign in to continue.', 401);
        if (!await clientRateAllowed(request,env,'alias-attempt',30)) return rateError();
        const body = await readBody(request);
        const alias = typeof body?.alias === 'string' ? body.alias.trim() : '';
        if (!validPublicAlias(alias)) return aliasFailure();
        if (await aliasExists(env.DB,alias,account.id)) return aliasConflict();
        if (!await rateAllowed(env.DB, 'alias:' + account.id, 5)) return rateError();
        await env.DB.prepare('UPDATE accounts SET alias=? WHERE id=?').bind(alias,account.id).run();
        return json({account:{id:account.id,alias}});
      }
    }
  } catch (err) {
    if (typeof err?.message==='string' && err.message.includes('alias unavailable')) return aliasConflict();
    // Never return driver errors: a D1 error could include bound credentials
    // or internal identifiers. The caller can treat this as a generic outage.
    return fail('Account service temporarily unavailable.', 503);
  }
}

// The externally verified identity is scoped to the configured project. Do not
// store provider email, profile, access token, or refresh token in D1.
export function revocationStatement(db, id) {
  return db.prepare(`INSERT INTO auth_revocations(account_id,revoked_at_ms) VALUES(?,?)
    ON CONFLICT(account_id) DO UPDATE SET revoked_at_ms=max(revoked_at_ms,excluded.revoked_at_ms)`).bind(id,Date.now());
}

export async function revokeIdentitySessions(env, project, subject) {
  const id = await digest('supabase:' + project + ':' + subject.toLowerCase());
  await env.DB.batch([
    revocationStatement(env.DB,id),
    env.DB.prepare('DELETE FROM sessions WHERE account_id=?').bind(id)
  ]);
}

export async function createSocialSession(request, env, project, subject, attemptStartedAt=Date.now()) {
  await purgeExpired(env.DB);
  const id = await digest('supabase:' + project + ':' + subject.toLowerCase());
  const alias = 'member-' + crypto.randomUUID().replace(/-/g,'').slice(0,12);
  const inaccessibleRecovery = await digest(randomToken('osr_'));
  const token = randomToken('oss_');
  const oldToken = sessionToken(request);
  const now = nowSeconds();
  const tokenHash=await sessionDigest(token,env);
  if(!tokenHash) throw new Error('Session unavailable');
  const statements = [
    env.DB.prepare(`INSERT OR IGNORE INTO accounts(id,alias,recovery_hash,created_at)
      SELECT ?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM auth_revocations WHERE account_id=? AND revoked_at_ms>=?)`)
      .bind(id,alias,inaccessibleRecovery,now,id,attemptStartedAt),
    env.DB.prepare(`INSERT INTO sessions(token_hash,account_id,expires_at)
      SELECT ?,?,? WHERE NOT EXISTS(SELECT 1 FROM auth_revocations WHERE account_id=? AND revoked_at_ms>=?)`)
      .bind(tokenHash,id,now+SESSION_AGE,id,attemptStartedAt)
  ];
  if (oldToken) statements.push(env.DB.prepare('DELETE FROM sessions WHERE token_hash IN (?,?)').bind(await digest(oldToken),await sessionDigest(oldToken,env)));
  const created=await env.DB.batch(statements);
  if(!created[1].meta.changes) throw new Error('Authentication attempt revoked');
  return cookie(token);
}
