import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const app = await readFile(new URL('../app.js', import.meta.url), 'utf8');
const build = await readFile(new URL('../scripts/build.mjs', import.meta.url), 'utf8');

test('every native form uses an explicit non-network POST destination and CSP blocks native submissions', () => {
  const forms = [...html.matchAll(/<form\b[^>]*>/g)].map(match => match[0]);
  assert.ok(forms.length >= 5);
  for (const form of forms) {
    assert.match(form, /\bmethod="post"/, form);
    assert.match(form, /\baction="about:blank"/, form);
  }
  assert.ok(html.includes('http-equiv="Content-Security-Policy" content="form-action \'none\'"'));
  assert.ok(build.includes("form-action 'none'"));
});

test('registration and community contribution controls are fail-closed before configuration loads', () => {
  assert.doesNotMatch(html, /id="create-account-form"/);
  assert.doesNotMatch(html, /id="login-form"|id="recovery-panel"/);
  assert.match(html, /<button[^>]+id="submit-public"[^>]+disabled/);
  assert.match(html, /<div[^>]+id="social-login"[^>]+hidden/);
  assert.match(app, /let communityEnabled = false/);
  assert.match(app, /let turnstileSiteKey = null/);
  assert.match(app, /let communitySubmissionsEnabled = false/);
  assert.match(app, /if \(!communitySubmissionsEnabled\).*return/);
});

test('Turnstile is scoped to the verified Cloudflare widget source and tokens are carried in POST bodies', () => {
  assert.match(app, /https:\/\/challenges\.cloudflare\.com\/turnstile\/v0\/api\.js\?render=explicit/);
  assert.match(app, /action: 'oneshot_auth'/);
  assert.match(app, /data:\{turnstileToken:token\}/);
  assert.match(app, /mode: 'same-origin', referrerPolicy: 'strict-origin'/);
  assert.doesNotMatch(app, /recoveryCode|\/api\/login/);
  assert.ok(build.includes("script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com"));
  assert.doesNotMatch(html, /<script[^>]+challenges\.cloudflare\.com/);
});

test('all statically selected ID controls exist once in HTML', () => {
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const match of app.matchAll(/querySelector\('#([^']+)'\)/g)) {
    assert.ok(ids.includes(match[1]), match[1]);
  }
});

test('email forms stay hidden until server opt-in; password and code controls use POST only', () => {
  assert.match(html, /<div id="email-auth" hidden>/);
  assert.match(html, /<form method="post" action="about:blank" id="email-auth-form">/);
  assert.match(app, /let emailAuthEnabled = false/);
  assert.match(app, /emailAuthEnabled = result.emailAuthEnabled === true/);
  assert.match(app, /emailAuthForm\.elements\.password\.value = ''/);
});

test('username save feedback is next to the form and success requires matching server account', () => {
  assert.match(html, /Save username<\/button>\s*<p id="alias-status"[^>]*role="status"/);
  assert.match(app, /aliasStatus\.textContent = 'Saving username/);
  assert.match(app, /result\.account\?\.id !== accountId \|\| result\.account\.alias !== expected/);
  assert.match(app, /aliasStatus\.textContent = 'Username saved/);
  assert.match(app, /aliasStatus\.textContent=error\.message/);
});

test('first-use workflow retains context locally and exposes optional result formatting before launch',()=>{
  assert.match(app,/openShot\(shot, button, view === 'discover' \? search.value : ''\)/);
  assert.match(app,/taskBrief\.addEventListener\('input',detailsChanged\)/);
  assert.match(app,/taskBrief\.value='';promptText\.value=''/);
  assert.match(app,/workspaceFormat\.checked=false;workspaceTracker\.checked=false/);
  assert.match(html,/<details id="personalize-advanced">/);
  assert.ok(html.indexOf('id="workspace-run-options"') < html.indexOf('id="launch-chat"'));
  assert.match(html,/<section id="workspace-run-options"/);
  assert.doesNotMatch(app,/if\(shouldShowWelcome/);
});

test('cross-workflow career context is optional and cleared on reset or close',()=>{
  assert.match(html,/<input id="career-context-use" type="checkbox">/);
  assert.match(app,/activeCareerContext=null;careerUse.checked=false/);
  assert.match(app,/withCareerContext\(base,careerUse.checked\?activeCareerContext:null\)/);
  assert.match(app,/configureWorkspace\(currentShot\);configureCareer\(currentShot\)/);
});

test('explicit search advances focus to the suggested workflow or results, never while typing',()=>{
  assert.match(app,/splitSearchResults\(results, view === 'discover' && findingBest\)/);
  assert.match(app,/document\.querySelector\('#library'\)\.hidden = !!recommended && remaining\.length === 0/);
  assert.match(app,/const next = !recommendation\.hidden \? recommendation\.querySelector\('button'\) : document\.querySelector\('#library-title'\);\s*next\?\.focus\(\)/);
  assert.match(app,/search\.addEventListener\('input', \(\) => \{[^}]+findingBest = false/);
});

test('result import is available without opting into export before using AI',()=>{
  assert.match(app,/if\(kind\)workspaceUi.open\(kind,\{importResults:true\}\)/);
  assert.ok(html.indexOf('id="workspace-import-from-shot"')>html.indexOf('id="workspace-run-options"'));
  assert.match(html,/id="workspace-import-helper"[^>]*readonly/);
});

test('returning job search exposes an explicit local-only tracker action and retains per-run consent',()=>{
  assert.match(html,/<section id="career-resume"[^>]+hidden/);
  assert.match(app,/runWorkspaceWorkflow\('job-search-agent','',\{includeTracker,trigger\}\)/);
  assert.match(app,/jobs\?'Find new jobs using tracker'/);
  assert.match(app,/trigger\.dataset\.includeTracker==='true'/);
  assert.match(app,/workspaceTracker\.checked=false/);
  assert.match(html,/id="workspace-export-results" type="checkbox"/);
  assert.match(html,/id="workspace-import-from-shot">Bring back AI results/);
  assert.match(app,/li\.textContent=row/);
});
