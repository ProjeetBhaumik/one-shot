// One Shot account and session management. The recovery code is a bearer
// credential; only its SHA-256 digest is persisted. No password or email needed.
const COOKIE = '__Host-oneshot-session';
const SESSION_AGE = 30 * 24 * 60 * 60;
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
  `CREATE TABLE IF NOT EXISTS auth_limits (
    scope TEXT NOT NULL, bucket INTEGER NOT NULL, count INTEGER NOT NULL,
    PRIMARY KEY (scope, bucket)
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
  // Fixed one-hour window, atomic increment. No IP address or user-provided
  // identifying data is held. Global limits also cap unauthenticated guesses.
  const bucket = Math.floor(nowSeconds() / 3600);
  const result = await db.prepare(
    `INSERT INTO auth_limits (scope, bucket, count) VALUES (?, ?, 1)
     ON CONFLICT(scope, bucket) DO UPDATE SET count = count + 1 WHERE count < ?`
  ).bind(scope, bucket, limit).run();
  return result.meta.changes > 0;
}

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
  const result = await env.DB.prepare(
    `SELECT a.id, a.alias FROM sessions s
     JOIN accounts a ON a.id = s.account_id
     WHERE s.token_hash = ? AND s.expires_at > ?`
  ).bind(await digest(token), nowSeconds()).first();
  return result ? publicAccount(result) : null;
}

function newSessionStatement(db, tokenHash, accountId, expiresAt) {
  return db.prepare('INSERT INTO sessions (token_hash, account_id, expires_at) VALUES (?, ?, ?)')
    .bind(tokenHash, accountId, expiresAt);
}

async function signup(request, db) {
  if (!await rateAllowed(db, 'signup', 60)) return rateError();
  const body = await readBody(request);
  const alias = typeof body?.alias === 'string' ? body.alias.trim() : '';
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{2,29}$/.test(alias)) {
    return fail('Choose a public alias with 3–30 letters, numbers, underscores or hyphens; start with a letter or number.', 400);
  }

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

async function login(request, db) {
  if (!await rateAllowed(db, 'login', 180)) return rateError();
  const body = await readBody(request);
  const code = typeof body?.recoveryCode === 'string' ? body.recoveryCode.trim() : '';
  if (!RECOVERY_PATTERN.test(code)) return fail('Invalid recovery code.', 401);
  const row = await db.prepare('SELECT id, alias FROM accounts WHERE recovery_hash = ?')
    .bind(await digest(code)).first();
  if (!row) return fail('Invalid recovery code.', 401);
  if (!await rateAllowed(db, 'account:' + row.id, 12)) return rateError();

  await purgeExpired(db);
  const token = randomToken('oss_');
  const oldToken = sessionToken(request);
  const statements = [
    newSessionStatement(db, await digest(token), row.id, nowSeconds() + SESSION_AGE),
  ];
  if (oldToken) statements.push(db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await digest(oldToken)));
  await db.batch(statements);
  return json({ account: publicAccount(row) }, 200, { 'Set-Cookie': cookie(token) });
}

async function logout(request, db) {
  const token = sessionToken(request);
  if (token) {
    await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await digest(token)).run();
  }
  return json({ ok: true }, 200, { 'Set-Cookie': cookie('', 0) });
}

const METHODS = new Map([
  ['/api/account', 'POST'],
  ['/api/login', 'POST'],
  ['/api/logout', 'POST'],
  ['/api/me', 'GET'],
  ['/api/alias', 'POST'],
]);

export async function authRoute(request, env, path) {
  const method = METHODS.get(path);
  if (!method) return null;
  if (request.method !== method) return fail('Method not allowed.', 405, { 'Allow': method });
  try {
    switch (path) {
      case '/api/account': return env.SUPABASE_URL ? fail('Use social sign-in to create an account.', 403) : await signup(request, env.DB);
      case '/api/login': return await login(request, env.DB);
      case '/api/logout': return await logout(request, env.DB);
      case '/api/me': return json({ account: await getAccount(request, env) });
      case '/api/alias': {
        const account = await getAccount(request, env);
        if (!account) return fail('Sign in to continue.', 401);
        if (!await rateAllowed(env.DB, 'alias:' + account.id, 5)) return rateError();
        const body = await readBody(request);
        const alias = typeof body?.alias === 'string' ? body.alias.trim() : '';
        if (!/^[A-Za-z0-9][A-Za-z0-9_-]{2,29}$/.test(alias) || /^one[-_]?shot$/i.test(alias))
          return fail('Choose a public pseudonym (3–30 letters, numbers, underscores or hyphens).',400);
        await env.DB.prepare('UPDATE accounts SET alias=? WHERE id=?').bind(alias,account.id).run();
        return json({account:{id:account.id,alias}});
      }
    }
  } catch {
    // Never return driver errors: a D1 error could include bound credentials
    // or internal identifiers. The caller can treat this as a generic outage.
    return fail('Account service temporarily unavailable.', 503);
  }
}

// The externally verified identity is scoped to the configured project. Do not
// store provider email, profile, access token, or refresh token in D1.
export async function createSocialSession(request, env, project, subject) {
  await purgeExpired(env.DB);
  const id = await digest('supabase:' + project + ':' + subject.toLowerCase());
  const alias = 'member-' + id.slice(0, 12);
  const inaccessibleRecovery = await digest(randomToken('osr_'));
  const token = randomToken('oss_');
  const oldToken = sessionToken(request);
  const now = nowSeconds();
  const statements = [
    env.DB.prepare('INSERT OR IGNORE INTO accounts(id,alias,recovery_hash,created_at) VALUES (?,?,?,?)')
      .bind(id,alias,inaccessibleRecovery,now),
    newSessionStatement(env.DB,await digest(token),id,now+SESSION_AGE)
  ];
  if (oldToken) statements.push(env.DB.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await digest(oldToken)));
  await env.DB.batch(statements);
  return cookie(token);
}
