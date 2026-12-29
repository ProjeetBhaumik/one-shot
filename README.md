# One Shot

One Shot is an open prompt library for discovering, copying, privately maintaining and contributing reusable AI prompts.

## Run locally

Use Node.js 24 or newer for the build and tests:

```sh
npm test
npm run build
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Open [One Shot](http://127.0.0.1:8000). The static preview supports built-in prompts and device-local private prompts. For local API development, use `npx wrangler dev` with the local D1 database. Do not run cloud inference in tests; tests use a synthetic model response.

## Community MVP

- **Discover:** curated starter Shots and approved community contributions, with keyword and category search and stable links.
- **Trending:** real distinct signed-in accounts copying a Shot per UTC day, aggregated across the previous seven days including today. Anonymous copies and private activity are not recorded. No fabricated counts. New accounts and submissions are rate-limited; this is a lightweight signal, not a fraud-proof ranking.
- **My Shots:** private browser-local editable prompts, including import/export and copies of public Shots. No automatic upload or cross-device synchronization. Browser storage is not encrypted against other users of the same browser profile; clearing it can lose content.
- **Accounts:** Google and GitHub sign-in via Supabase Auth when configured. One Shot verifies identity server-side and creates an independent, pseudonymous account; provider profiles, email addresses and tokens are never persisted to One Shot's database. Users may pick an alias for future submissions. Existing recovery-code accounts can continue signing in; new recovery-code registration is disabled on the public Worker. Sessions are secure, HttpOnly, SameSite=Strict cookies and expire after seven days. Public aliases must be unique (case-insensitive), avoid official labels or likely sensitive identifiers, and be chosen explicitly before submission.
- **Submission:** a contributor can request AI feedback on an explicitly selected draft, accept or reject edits, and submit the chosen version for human approval. Submitted drafts are not publicly visible until approved. Contributors can withdraw their submissions. Public copies already made by other people cannot be recalled.
- **AI review:** structured quality feedback, exact-passage edits, and a proposed rewrite. No model access to other drafts, account data, credentials or tools. The review label means that exact version was reviewed, not that it has been independently tested. Partial or manual edits may require re-review to receive the label.
- **Privacy:** heuristic screening rejects common sensitive patterns before review and submission, but does not guarantee anonymity. Do not submit credentials, personal information, confidential work or private CV contents. AI receives only the explicitly submitted title, description, category and prompt. No model calls on ordinary browsing or private saving.

## Cloudflare deployment

The Git-connected Workers project can use the existing deploy command `npx wrangler deploy` from the repository root, on the free plan. Wrangler is pinned in package.json and package-lock.json; install with `npm ci` and use the project-local CLI. The custom build runs the automated test suite before uploading assets. Wrangler runs the allowlisted asset build from its configuration. D1 (binding `DB`) and Workers AI (binding `AI`) are managed Cloudflare resources, not client-side API tokens. Wrangler supports automatic provisioning for D1; the default Workers Builds token may not have D1 edit permission. If provisioning fails, edit the existing build token permissions privately in the Cloudflare dashboard to grant D1 edit for this account, then retry the deployment. Do not copy or expose the token value. Never put an API credential or account recovery code into the repository or client code. No paid-plan upgrade is required or assumed.

The app limits AI review attempts to two per account per UTC day, and five site-wide per UTC day. Cloudflare's own free-plan quota is a separate limit. AI failures leave drafts intact; AI review is optional. Do not add paid billing or raise the quotas without reviewing costs.

The asset build copies only the seven named client files into `dist/` and adds security headers. Source code, database files, deployment configuration and tests are not served as static assets. GitHub is public, so no sensitive content belongs in any tracked file. Demo tests use synthetic data only.

### Enable Google and GitHub sign-in (one-time configuration)

The sign-in integration uses Supabase Auth's hosted OAuth PKCE flow. It does not require a service-role key or paid subscription. Configure only the providers you intend to offer; the free plan has usage limits.

1. Create a free Supabase project in the Supabase dashboard. Keep its URL and publishable key available privately. Do not use a secret/service-role key for this integration.
2. In **Authentication > URL Configuration**, set Site URL to the actual public HTTPS One Shot origin (no trailing path). Add that exact origin followed by `/api/auth/callback` to Redirect URLs. Avoid wildcard production redirect URLs.
3. In **Authentication > Sign In / Providers**, enable Google and/or GitHub. Create distinct provider OAuth applications with the display name One Shot. For each app, copy the Supabase-provided callback URL (of the form `https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback`) into the provider's authorized callback configuration. For Google, complete the consent-screen setup and publish the OAuth app when appropriate; testing mode limits access to configured test users. For GitHub, request only basic identity scopes. Disable any sign-in methods not offered by One Shot.
4. Enter the Google and GitHub OAuth client credentials directly into Supabase's provider settings. Do not paste client secrets into a conversation, browser JavaScript, repositories, screenshots or logs.
5. In Cloudflare Workers > one-shot > Settings > Variables and Secrets, add these values privately (never add them to the repo):

   | Name | Value |
   | --- | --- |
   | `SUPABASE_URL` | Hosted Supabase project URL |
   | `SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key (not the secret/service-role key) |
   | `SUPABASE_SITE_ORIGIN` | Exact HTTPS production origin |
   | `SUPABASE_PROVIDERS` | `google,github` or only the enabled provider |

6. Configure the security controls below before enabling public community registration. Deploy and test both enabled providers with accounts you control. Verify that the browser returns to One Shot, shows a random initial alias, permits alias changes, and signs out correctly. Validate that private browser prompts remain unchanged. Use the same Supabase project across deployments; changing the configured project changes social account identity. Existing recovery accounts are separate and are not linked automatically.

Supabase and the chosen social provider process identity information as part of authentication. One Shot does not request access to contacts, repositories, or email content. It does not persist provider emails, display names, access/refresh tokens or raw provider user IDs. The server verifies the returned identity against the configured Supabase project, issues a local seven-day session, and discards provider tokens. Logging out revokes the local session, not the provider's own session; Sign out everywhere revokes all One Shot sessions. Revocation at the external provider does not instantly revoke existing One Shot sessions. Legacy account recovery codes can be rotated via the authenticated recovery rotation API. Do not enable logging of OAuth URLs or credentials. Tests use fake identities and fake tokens; no live OAuth or inference was exercised.

Official setup guides: [Google](https://supabase.com/docs/guides/auth/social-login/auth-google), [GitHub](https://supabase.com/docs/guides/auth/social-login/auth-github), [redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls).

### Security launch gate (default: read-only)

The public library, prompt copying and browser-local private library remain accessible without registration. Registration, social sign-in, AI review and new public contributions are disabled unless all required configuration is present and `COMMUNITY_ENABLED` is explicitly set to `true` with an explicit valid `COMMUNITY_ACCESS` mode. New recovery-code registrations are never open on the public Worker. Existing recovery-code users may sign in to manage their account once Turnstile and throttling are configured. During maintenance social sign-in is paused; signed-in users may still withdraw/delete their data or sign out.

In Cloudflare **Turnstile**, create a Free managed widget restricted to the exact One Shot hostname. Leave pre-clearance disabled. Add the following Worker variables directly in the dashboard:

| Variable | Type | Purpose |
| --- | --- | --- |
| `RATE_LIMIT_SECRET` | Secret | Random value with at least 32 characters; never put it in GitHub or chat. HMAC fingerprints scoped to purpose and time window, not raw IPs, enforce network limits. |
| `TURNSTILE_SITE_KEY` | Text | Public widget site key |
| `TURNSTILE_SECRET_KEY` | Secret | Server-only widget verification key |
| `COMMUNITY_ENABLED` | Text | Leave unset or `false` until controlled tests are ready; `true` enables registration and contributions only with valid config. |
| `COMMUNITY_ACCESS` | Text | `private-test` for controlled Google sign-in, or `public` after release approval. Unset or invalid closes community access. |
| `TEST_USER_EMAILS` | Secret | Comma-separated exact Google email addresses of consenting testers, up to 20. Only used during private testing. Never put these addresses in source code, screenshots or chat. |

For controlled testing, set `SUPABASE_PROVIDERS=google`, `COMMUNITY_ACCESS=private-test` and configure the private allowlist while leaving `COMMUNITY_ENABLED=false`. Verify that the public `/api/auth/providers` endpoint has `privateTestConfigured:true` and `communityEnabled:false` before switching `COMMUNITY_ENABLED=true`. Google testing mode is not an access boundary for basic identity scopes. The server checks a confirmed Google identity against the allowlist before issuing a One Shot account/session; Supabase may still create an auth identity before One Shot denies access. Test sessions cannot be used after changing the allowlist or switching to public mode; old ordinary sessions cannot access private testing. The public API never returns the addresses. No recovery sign-in or recovery rotation is allowed in private-test mode. After testing, disable the gate before changing modes, remove the test allowlist, and only explicitly enable public mode once authorized.

Turnstile tokens are verified with the official Siteverify endpoint, expected hostname and action before authentication; tokens are not stored. PKCE flow records are single-use, stored as digests for up to ten minutes and atomically consumed before token exchange. Auth and callback network quotas are independent; account and site-wide AI/submission quotas remain intentionally bounded. Rate limiting is not a complete DDoS defense and shared networks may share quotas.

Before toggling the gate on publicly, enable MFA on the Cloudflare, Supabase, and GitHub administrator accounts, secure recovery options and review collaborator permissions, protect the GitHub production branch, confirm the production deployment is running the intended commit, confirm public asset headers and the D1/AI bindings, and test both OAuth providers with two controlled accounts. Verify account isolation, logout everywhere, independent aliases, Turnstile, moderation visibility, deletion and daily quota. Immediately set the gate back to false if any test fails. Protect a separate staging Worker with Cloudflare Access for tests rather than restricting the public library. Do not add paid resources or enter credentials in code.

### Data lifecycle

- Private browser prompts and backups are controlled locally and not uploaded automatically. They are not encrypted against other users of the same browser.
- Withdraw hides a submission immediately; the operator can review abuse reports privately in the D1 console. Withdrawn content is pruned after 30 days and unapproved drafts after 90 days. Published prompts are retained until withdrawn/deleted.
- Users can permanently delete a submission or their One Shot account, revoking all local sessions and deleting related active D1 records. This does not recall copies other people have saved, nor immediately erase provider backups, Supabase authentication identities or prior inference processing. An authorized operator must handle any separate provider-side deletion request through the private Supabase dashboard. Do not use public issues to share identity information.
- Daily cleanup removes expired sessions, OAuth flows, short-lived abuse counters, review fingerprints and old copy/report activity. HMAC network counters expire after roughly 48 hours; report categories are retained for up to 90 days. No raw IPs, provider tokens or submitted content are emitted to application logs.

### Moderation

Community submissions start as pending. There is deliberately no public admin endpoint. An authorized operator can inspect individual pending records through the Cloudflare D1 console, then approve only a suitable, non-sensitive prompt:

```sql
SELECT id, title, description, category, content FROM shots WHERE status = 'pending';
UPDATE shots SET status = 'published' WHERE id = 'REPLACE_WITH_REVIEWED_ID' AND status = 'pending';
```

Do not copy pending submissions into external logs, public issue trackers or repository files. Withdraw unsafe content by setting its status to withdrawn. Review the reports table regularly. Operator moderation currently requires private D1 dashboard access; build a separately protected operator dashboard before increasing onboarding volume.

## Architecture

- `server/worker.js`: shared D1 library, moderation state, copy activity, review limits and authorization.
- `server/auth.js`: account and local session handling, credential digests and authentication limits.
- `server/social.js`: server-side OAuth PKCE, configured provider validation and identity verification.
- `server/review.js`: privacy screening, bounded structured Workers AI review and validated edits.
- `index.html`, `style.css`, `app.js`: responsive library, account and submission experience.
- `private-store.js`: browser-local editing, validation and backups.
- `seed.js`, `starter-shots.js`, `retrieval.js`: first-party content and deterministic search.
- `scripts/build.mjs`: public asset allowlist.
- `tests/`: local authentication, AI validation and community integration tests.

## Roadmap

1. Verify the live deployment and run a controlled two-account release test. Add an operator moderation interface, reporting and abuse controls.
2. Add funded or free-tier-compatible review evaluations using representative test inputs, version history and prompt forks. Measure actual task success separately from LLM quality scores.
3. Improve discovery using observed search failures, model-specific notes, useful output examples and optional semantic retrieval.
4. Consider opt-in encrypted private synchronization and team workspaces only after resolving privacy, recovery, retention and operating costs.

## Starter Shot trials

Three agents independently ran the six prompt drafts on synthetic cases. The table records what came out of each trial and what changed after review. These are single-model spot checks on invented inputs.

| Shot | Trial and observed result | Revision |
| --- | --- | --- |
| Homework mistake | Found the first incorrect inequality step, gave one hint, and withheld the solution. With only the final answer supplied, it asked for the missing calculation. | Draft passed both cases. |
| Meeting handoff | Separated a confirmed venue from a tentative start time, surfaced conflicting deposit reports, and marked a task with no owner or deadline. | Clarified that suggestions belong under open questions and unassigned work must be an actual commitment. |
| Cover letter | Used the applicant’s library records and front-desk work as evidence. It flagged missing Salesforce experience and kept the letter under 220 words. | Distinguished direct evidence from transferable experience. |
| Dinner | Proposed a ten-minute skillet meal using listed ingredients and left out the peanut sauce in the allergy scenario. In a separate case with dry pasta and no way to heat it, it asked what constraint could change. | Made the listed-ingredients rule explicit for optional additions and pantry staples. |
| Stalled scene | Diagnosed a repetitive beat and proposed three different choices for a museum registrar, keeping the specified viewpoint and ending. | Asked it to flag new facts or procedures that require the writer’s approval. |
| Community event | Found that the advertised hours outlasted required two-person coverage, proposed closing early, and assigned non-overlapping tasks. | Moved schedule conflicts above the table and added an explicit departure step. |
