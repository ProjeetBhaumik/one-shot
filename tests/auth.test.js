import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { AUTH_SCHEMA_SQL, authRoute, getAccount } from '../server/auth.js';

// Minimal D1-compatible adapter over a throwaway in-memory SQLite database.
function fixture() {
  const sqlite = new DatabaseSync(':memory:');
  for (const sql of AUTH_SCHEMA_SQL) sqlite.exec(sql);
  const db = {
    prepare(sql) {
      const statement = sqlite.prepare(sql);
      const bind = (...params) => ({
        run: async () => ({ meta: { changes: Number(statement.run(...params).changes) } }),
        first: async () => statement.get(...params) || null,
      });
      return { bind, ...bind() };
    },
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const result = [];
        for (const statement of statements) result.push(await statement.run());
        sqlite.exec('COMMIT');
        return result;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };
  const env = { DB: db };
  const request = (path, method, body, cookie) => new Request('https://example.test' + path, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(cookie === undefined ? {} : { Cookie: cookie }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const call = (path, method = 'GET', body, cookie) => authRoute(request(path, method, body, cookie), env, path);
  return { sqlite, env, call, request };
}

const cookiePair = response => response.headers.get('Set-Cookie').split(';')[0];
const hash = async value => Array.from(new Uint8Array(
  await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
), byte => byte.toString(16).padStart(2, '0')).join('');

test('signup returns recovery code once and persists only credential digests', async () => {
  const { sqlite, env, call, request } = fixture();
  const response = await call('/api/account', 'POST', { alias: 'sample_user' });
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.match(body.recoveryCode, /^osr_[A-Za-z0-9_-]{43}$/);
  assert.equal(body.account.alias, 'sample_user');
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  const cookie = response.headers.get('Set-Cookie');
  assert.match(cookie, /^__Host-oneshot-session=oss_[A-Za-z0-9_-]{43}; Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=2592000$/);
  const storedAccount = sqlite.prepare('SELECT * FROM accounts').get();
  const storedSession = sqlite.prepare('SELECT * FROM sessions').get();
  assert.equal(storedAccount.recovery_hash, await hash(body.recoveryCode));
  assert.equal(storedSession.token_hash, await hash(cookiePair(response).split('=')[1]));
  assert.equal(storedAccount.id, body.account.id);
  assert.notEqual(storedSession.token_hash, cookiePair(response).split('=')[1]);
  assert.deepEqual(await getAccount(request('/api/me', 'GET', undefined, cookiePair(response)), env), body.account);
  const me = await call('/api/me', 'GET', undefined, cookiePair(response));
  assert.deepEqual(await me.json(), { account: body.account });
});

test('login rotates current cookie; logout and expired sessions revoke server-side access', async () => {
  const { sqlite, call } = fixture();
  const signup = await call('/api/account', 'POST', { alias: 'sample_user' });
  const signupCookie = cookiePair(signup);
  const { account, recoveryCode } = await signup.json();
  const login = await call('/api/login', 'POST', { recoveryCode }, signupCookie);
  assert.equal(login.status, 200);
  assert.deepEqual(await login.json(), { account });
  const loginCookie = cookiePair(login);
  assert.notEqual(loginCookie, signupCookie);
  assert.deepEqual(await (await call('/api/me', 'GET', undefined, signupCookie)).json(), { account: null });
  assert.deepEqual(await (await call('/api/me', 'GET', undefined, loginCookie)).json(), { account });
  const logout = await call('/api/logout', 'POST', undefined, loginCookie);
  assert.deepEqual(await logout.json(), { ok: true });
  assert.match(logout.headers.get('Set-Cookie'), /Max-Age=0$/);
  assert.deepEqual(await (await call('/api/me', 'GET', undefined, loginCookie)).json(), { account: null });

  const anotherLogin = await call('/api/login', 'POST', { recoveryCode });
  sqlite.exec('UPDATE sessions SET expires_at = 0');
  assert.deepEqual(await (await call('/api/me', 'GET', undefined, cookiePair(anotherLogin))).json(), { account: null });
});

test('anonymous, malformed and duplicate cookie values are unauthenticated', async () => {
  const { call } = fixture();
  const signup = await call('/api/account', 'POST', { alias: 'same_alias' });
  const pair = cookiePair(signup);
  for (const cookie of [undefined, 'other=x', '__Host-oneshot-session=bad', pair + '; ' + pair]) {
    const response = await call('/api/me', 'GET', undefined, cookie);
    assert.deepEqual(await response.json(), { account: null });
  }
  // Aliases are deliberately not unique; they are display labels, not credentials.
  const second = await call('/api/account', 'POST', { alias: 'same_alias' });
  assert.equal(second.status, 201);
  assert.notEqual((await signup.json()).account.id, (await second.json()).account.id);
});

test('alias and JSON validation, wrong methods and credential failures do not expose data', async () => {
  const { env, call, sqlite } = fixture();
  for (const alias of ['x', '', '_user', 'a@example.test', 'three four', 'a'.repeat(31), '<script>']) {
    assert.equal((await call('/api/account', 'POST', { alias })).status, 400);
  }
  const oversized = await call('/api/account', 'POST', { alias: 'sample_user', extra: 'a'.repeat(5000) });
  assert.equal(oversized.status, 400);
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM accounts').get().n, 0);
  const wrongMethod = await call('/api/login', 'GET');
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get('Allow'), 'POST');
  const fakeCode = 'osr_' + 'A'.repeat(43);
  const invalid = await call('/api/login', 'POST', { recoveryCode: fakeCode });
  assert.equal(invalid.status, 401);
  assert.deepEqual(await invalid.json(), { error: 'Invalid recovery code.' });
  const broken = await authRoute(new Request('https://example.test/api/account', {
    method: 'POST',
    body: '{}',
    headers: { 'Content-Type': 'application/json' },
  }), { DB: { prepare() { throw new Error('private driver data'); } } }, '/api/account');
  assert.equal(broken.status, 503);
  assert.deepEqual(await broken.json(), { error: 'Account service temporarily unavailable.' });
  assert.equal(await authRoute(new Request('https://example.test/api/nope'), env, '/api/nope'), null);
});

test('global and per-account fixed-window rate limits cap requests without IP data', async () => {
  const { sqlite, call } = fixture();
  const signup = await call('/api/account', 'POST', { alias: 'sample_user' });
  const { recoveryCode, account } = await signup.json();
  const bucket = Math.floor(Date.now() / 3600000);
  sqlite.prepare('INSERT INTO auth_limits VALUES (?, ?, ?)').run('account:' + account.id, bucket, 12);
  assert.equal((await call('/api/login', 'POST', { recoveryCode })).status, 429);
  sqlite.prepare('UPDATE auth_limits SET count = 180 WHERE scope = ?').run('login');
  assert.equal((await call('/api/login', 'POST', { recoveryCode: 'invalid' })).status, 429);
  sqlite.prepare('UPDATE auth_limits SET count = 60 WHERE scope = ?').run('signup');
  const response = await call('/api/account', 'POST', { alias: 'another_user' });
  assert.equal(response.status, 429);
  assert.equal(response.headers.get('Retry-After'), '3600');
  const scopes = sqlite.prepare('SELECT scope FROM auth_limits').all().map(row => row.scope).sort();
  assert.deepEqual(scopes, ['account:' + account.id, 'login', 'signup']);
});
