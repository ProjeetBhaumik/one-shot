# One Shot

One Shot is a curated library of guided AI workflows with a browser-local research workspace for tracking and comparing results.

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
- **Workspace:** four browser-local areas for job applications, shopping, holidays and CV reviews. Add or edit entries, track statuses, filter, compare up to four, and export or restore a separate JSON backup. Each supported workflow can request a structured result array for manual import. Preview and confirm imports; possible duplicates are skipped, never overwritten. All imports are marked Saved. The job-search workflow can optionally include up to 100 previous tracked roles (role, company, location, reference and status only) to reduce repeat recommendations. This is explicit opt-in, clipboard-only and does not access or send notes, salary, links or other accounts. AI claims, prices and source URLs are not independently verified. Capacity is 250 records; no automatic monitoring, booking, applying, or cross-device sync. Workspace storage and backups are not encrypted.
- **My Shots:** private browser-local editable prompts, including import/export and copies of public Shots. No automatic upload or cross-device synchronization. Browser storage is not encrypted against other users of the same browser profile; clearing it can lose content.
- **Accounts:** Google and GitHub sign-in via Supabase Auth when configured. One Shot verifies identity server-side and creates an independent, pseudonymous account; provider profiles, email addresses and tokens are never persisted to One Shot's database. Users choose a public username for future submissions. Email/password sign-in is implemented but disabled until the separate email launch checklist below is complete. Recovery-code registration and sign-in are retired on the public Worker. Existing records are retained; previously issued sessions can expire normally. Sessions are secure, HttpOnly, SameSite=Strict cookies and expire after seven days. Usernames must be unique (case-insensitive), avoid official labels or likely sensitive identifiers, and be chosen explicitly before submission.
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
3. In **Authentication > Sign In / Providers**, enable Google and/or GitHub. Create distinct provider OAuth applications with the display name One Shot. For each app, copy the Supabase-provided callback URL (of the form `https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback`) into the provider's authorized callback configuration. For Google, complete the consent-screen setup and publish the OAuth app when appropriate; testing mode limits access to configured test users. For GitHub, request only basic identity scopes. Keep other sign-in methods disabled until they are configured and tested.
4. Enter the Google and GitHub OAuth client credentials directly into Supabase's provider settings. Do not paste client secrets into a conversation, browser JavaScript, repositories, screenshots or logs.
5. In Cloudflare Workers > one-shot > Settings > Variables and Secrets, add these values privately (never add them to the repo):

   | Name | Value |
   | --- | --- |
   | `SUPABASE_URL` | Hosted Supabase project URL |
   | `SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key (not the secret/service-role key) |
   | `SUPABASE_SITE_ORIGIN` | Exact HTTPS production origin |
   | `SUPABASE_PROVIDERS` | `google,github` or only the enabled provider |

6. Configure the security controls below before enabling public community registration. Deploy and test both enabled providers with accounts you control. Verify that the browser returns to One Shot, prompts the new user to choose a username, permits username changes, and signs out correctly. Validate that private browser prompts remain unchanged. Use the same Supabase project across deployments; changing the configured project changes social account identity. Existing recovery accounts are separate and are not linked automatically.

Supabase and the chosen social provider process identity information as part of authentication. One Shot does not request access to contacts, repositories, or email content. It does not persist provider emails, display names, access/refresh tokens or raw provider user IDs. The server verifies the returned identity against the configured Supabase project, issues a local seven-day session, and discards provider tokens. Logging out revokes the local session, not the provider's own session; Sign out everywhere revokes all One Shot sessions. Revocation at the external provider does not instantly revoke existing One Shot sessions. Recovery-code login and rotation are disabled on the public Worker. Do not enable logging of OAuth URLs or credentials. Tests use fake identities and fake tokens; no live OAuth or inference was exercised.

Official setup guides: [Google](https://supabase.com/docs/guides/auth/social-login/auth-google), [GitHub](https://supabase.com/docs/guides/auth/social-login/auth-github), [redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls).

### Email/password: implemented, disabled until configuration and testing

The frontend includes sign-in, signup, email verification, forgotten password and reset forms. Supabase handles password hashing and one-time email codes; One Shot uses the same project-scoped account identity and HttpOnly local session as social sign-in. Passwords, verification codes, invite values and access/refresh tokens are not stored by One Shot or included in URLs. Keep the entire email feature disabled until the following steps are complete:

1. Select a transactional email provider and configure its SMTP credentials directly in Supabase Auth. Do not expose credentials or use a personal sender address publicly. Supabase's built-in mail service is restricted to project team addresses and low throughput. Choose a free-tier-compatible sender and confirm domain verification, deliverability and quota requirements before committing to it.
2. In Supabase Auth, enable email/password authentication and **Confirm email**; disable anonymous sign-in and manual identity linking. Require at least 12 characters; enforce the provider's password security controls. Built-in compromised-password screening requires a paid plan, which is not assumed here. Confirm local and upstream rates and provider security settings.
3. Configure Supabase's CAPTCHA protection with Turnstile and the existing production widget secret privately. The signup, password login and recovery endpoints pass the fresh token to Supabase; verify/reset OTP operations instead verify a fresh token in the Worker. A Turnstile token is single-use. Never enable email without provider CAPTCHA, since the public Supabase Auth API is also reachable directly. Confirm direct endpoint requests without a CAPTCHA fail, while social login still works.
4. Customize the Confirm signup and Reset password templates to display the six-digit code using Supabase's documented `{{ .Token }}` template variable, **not** clickable confirmation links. Set the code lifetime to a short practical window (for example ten minutes) and test the actual code length. Send no emails containing a password. Set the upstream SMTP rate limit and provider hard quotas; One Shot adds per-network throttling before each Auth call.
5. For private beta only, configure an unguessable `EMAIL_TEST_INVITE` Worker **secret** (32–256 characters) in addition to the existing private test email allowlist. The invitation is only for beta testing, never a normal user credential. It is checked before contacting the provider. Use dedicated non-personal test email accounts. In public mode the invite is not used.
6. Set Cloudflare runtime variable `EMAIL_AUTH_ENABLED=true` **only** after all prior steps are verified. This setting is additive to the community launch gate; default unset/false keeps every email route closed and the forms hidden. The public config only reports boolean feature availability; it never returns secrets. Disable immediately if delivery or verification fails.
7. Test signup/confirmation, duplicate signup responses, invalid/expired codes, password login, recovery and reset, local session revocation, cross-account isolation, Google/email identity linking using the same verified address, and bot restrictions against the actual hosted service. Confirm no credential payload is stored, logged or exposed. Before public enablement, remove the private invite secret and allowlist and complete the same release gate as social login.

A reset invalidates all existing One Shot sessions and fences against an in-flight login writing a stale local session. The external provider owns its own token/session revocation, which is not equivalent to local session revocation. Supabase changes that are made outside the One Shot flow are not instantly propagated to local sessions. The email tests use synthetic provider responses; they do not prove delivery, hosted Auth configuration, account linking, or provider session behavior. No email-specific feature is permitted to go live until these checks pass.

Official guidance: [Password-based Auth](https://supabase.com/docs/guides/auth/passwords), [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp), [CAPTCHA](https://supabase.com/docs/guides/auth/auth-captcha), [email templates](https://supabase.com/docs/guides/auth/auth-email-templates), [identity linking](https://supabase.com/docs/guides/auth/identities).

### Security launch gate (default: read-only)

The public library, prompt copying and browser-local private library remain accessible without registration. Registration, social sign-in, AI review and new public contributions are disabled unless all required configuration is present and `COMMUNITY_ENABLED` is explicitly set to `true` with an explicit valid `COMMUNITY_ACCESS` mode. Recovery-code registration and sign-in are disabled on the public Worker. Email auth also requires the separate explicit activation and provider setup above. During maintenance sign-in is paused; signed-in users may still withdraw/delete their data or sign out.

In Cloudflare **Turnstile**, create a Free managed widget restricted to the exact One Shot hostname. Leave pre-clearance disabled. Add the following Worker variables directly in the dashboard:

| Variable | Type | Purpose |
| --- | --- | --- |
| `RATE_LIMIT_SECRET` | Secret | Random value with at least 32 characters; never put it in GitHub or chat. HMAC fingerprints scoped to purpose and time window, not raw IPs, enforce network limits. |
| `TURNSTILE_SITE_KEY` | Text | Public widget site key |
| `TURNSTILE_SECRET_KEY` | Secret | Server-only widget verification key |
| `COMMUNITY_ENABLED` | Text | Leave unset or `false` until controlled tests are ready; `true` enables account access only with valid config. |
| `COMMUNITY_SUBMISSIONS_ENABLED` | Text | Unset or false by default. Only set to true after safety, quality and human moderation gates have been tested. This independently controls new submissions and AI reviews; it does not disable accounts or browsing. |
| `COMMUNITY_ACCESS` | Text | `private-test` for controlled Google sign-in, or `public` after release approval. Unset or invalid closes community access. |
| `TEST_USER_EMAILS` | Secret | Comma-separated exact Google email addresses of consenting testers, up to 20. Only used during private testing. Never put these addresses in source code, screenshots or chat. |

For controlled testing, set `SUPABASE_PROVIDERS=google`, `COMMUNITY_ACCESS=private-test` and configure the private allowlist while leaving `COMMUNITY_ENABLED=false`. Verify that the public `/api/auth/providers` endpoint has `privateTestConfigured:true` and `communityEnabled:false` before switching `COMMUNITY_ENABLED=true`. Google testing mode is not an access boundary for basic identity scopes. The server checks a confirmed Google identity against the allowlist before issuing a One Shot account/session; Supabase may still create an auth identity before One Shot denies access. Test sessions cannot be used after changing the allowlist or switching to public mode; old ordinary sessions cannot access private testing. The public API never returns the addresses. No recovery sign-in or recovery rotation is allowed in private-test mode. After testing, disable the gate before changing modes, remove the test allowlist, and only explicitly enable public mode once authorized.

Turnstile tokens are verified with the official Siteverify endpoint, expected hostname and action before authentication; tokens are not stored. PKCE flow records are single-use, stored as digests for up to ten minutes and atomically consumed before token exchange. Auth and callback network quotas are independent; account and site-wide AI/submission quotas remain intentionally bounded. Rate limiting is not a complete DDoS defense and shared networks may share quotas.

Before toggling the gate on publicly, enable MFA on the Cloudflare, Supabase, and GitHub administrator accounts, secure recovery options and review collaborator permissions, protect the GitHub production branch, confirm the production deployment is running the intended commit, confirm public asset headers and the D1/AI bindings, and test both OAuth providers with two controlled accounts. Verify account isolation, logout everywhere, independent aliases, Turnstile, moderation visibility, deletion and daily quota. Immediately set the gate back to false if any test fails. Protect a separate staging Worker with Cloudflare Access for tests rather than restricting the public library. Do not add paid resources or enter credentials in code.

### Data lifecycle

- Private browser prompts and backups are controlled locally and not uploaded automatically. They are not encrypted against other users of the same browser.
- Withdraw hides a submission immediately; the operator can review abuse reports privately in the D1 console. Withdrawn content is pruned after 30 days and unapproved drafts after 90 days. Published prompts are retained until withdrawn/deleted.
- Users can permanently delete a submission or their One Shot account, revoking all local sessions and deleting related active D1 records. A hashed-ID revocation fence is retained for at least 24 hours until daily cleanup to prevent stale login attempts. This does not recall copies other people have saved, nor immediately erase provider backups, Supabase authentication identities or prior inference processing. An authorized operator must handle any separate provider-side deletion request through the private Supabase dashboard. Do not use public issues to share identity information.
- Daily cleanup removes expired sessions, OAuth flows, short-lived password-reset, logout-all and deletion revocation fences, short-lived abuse counters, review fingerprints and old copy/report activity. HMAC network counters expire after roughly 48 hours; report categories are retained for up to 90 days. No raw IPs, provider tokens or submitted content are emitted to application logs.

### Moderation

New submissions and AI reviews are paused by default via the independent contribution flag. Existing submissions and account controls are preserved. When deliberately enabled, community submissions start as pending. There is deliberately no public admin endpoint. An authorized operator can inspect individual pending records through the Cloudflare D1 console, then approve only a suitable, non-sensitive prompt:

```sql
SELECT id, title, description, category, content FROM shots WHERE status = 'pending';
UPDATE shots SET status = 'published' WHERE id = 'REPLACE_WITH_REVIEWED_ID' AND status = 'pending';
```

Do not copy pending submissions into external logs, public issue trackers or repository files. Withdraw unsafe content by setting its status to withdrawn. Review the reports table regularly. Operator moderation currently requires private D1 dashboard access; build a separately protected operator dashboard before increasing onboarding volume.

## Architecture

- `server/worker.js`: shared D1 library, moderation state, copy activity, review limits and authorization.
- `server/auth.js`: account and local session handling, credential digests and authentication limits.
- `server/social.js`: server-side OAuth PKCE, configured provider validation and identity verification.
- `server/email.js`: separately gated Supabase email authentication, verification and recovery.
- `server/review.js`: privacy screening, bounded structured Workers AI review and validated edits.
- `index.html`, `style.css`, `app.js`: responsive library, account and submission experience.
- `workspace.js` and `workspace-ui.js`: bounded local research records, safe links, duplicate-aware import, comparison and backup.
- `private-store.js`: browser-local editing, validation and backups.
- `shot-workflows.js`: explicit first-party personalisation fields, bounded prompt composition and privacy-aware ChatGPT launch links.
- `seed.js`, `starter-shots.js`, `retrieval.js`: first-party content and deterministic search.
- `scripts/build.mjs`: public asset allowlist.
- `tests/`: local authentication, AI validation and community integration tests.

## Outcome-first product roadmap

Goal: make it easier to get a useful, actionable result from an AI assistant than starting from an empty chat. The library is a means to that outcome, not the outcome itself. Do not expand the scope without evidence of demand.

### Phase 1: First-use experience (P0)
- [x] Explain the benefit and the no-account workflow on the landing page; make the guide optional.
- [x] Feature the four flagship workflows above category browsing; avoid highlighting the raw catalogue size.
- [x] Preserve the search brief in the chosen curated workflow; keep it temporary and clipboard-only.
- [x] Use progressive disclosure for structured inputs, saved setups and result tracking; auto-compose the prompt while preserving deliberate manual edits.
- [x] Show an illustrative deliverable and make assistant handoff the primary action.
- [ ] Walk through on mobile, desktop and keyboard-only; test search to launch, saved setups, manual edits, workspace re-entry and unsupported searches. Verify first result handoff under 60 seconds with users.
- [ ] Evaluate dedicated workflow pages and a simpler result-return experience; only replace dialogs if usability testing indicates benefit.

### Phase 2: Evidence of value (P0, parallel)
- [ ] Run the existing 12-case paired flagship pack with identical model settings, inputs and evidence; capture actual baseline and candidate outputs privately.
- [x] Implement three-arm value benchmark protocol: ordinary request, competent detailed baseline and One Shot; randomised blinded labels and per-case correctness, usefulness, critical failures, response time, token use and corrective turns. An initial eight-case synthetic pilot has been run privately; the complete pack, independent holdouts and real-user evidence remain outstanding.
- [x] Add four prospective incomplete-intake fixtures before tuning.
- [ ] Run fresh independent holdouts after any tuning; reject critical failures and retain losses and ties.
- [ ] Verify real-world links, availability and prices on separate live cases where feasible. Do not imply offline fixture tests prove live research accuracy.
- [ ] Promote only workflows that show material, repeatable improvement; communicate methodology and limitations plainly.

### Phase 3: Career flagship (P1, validate before expanding)
- [x] Reuse the existing browser-local job-search setup in CV review and application drafting through an explicit per-run opt-in. Excludes salary/exclusions and previous applications; reset or forget the original setup to remove it.
- [x] Connect search results to the existing job tracker; test duplicate detection, source dates, fit evidence, status and next actions. New job imports are individually selectable; application status can be changed directly on a job card. Existing notes and statuses are preserved during import.
- [x] From one selected job in Workspace, open a role-specific CV review or application drafting workflow using only role, employer, location and reference. No notes, salary, links or status included; no automatic sending or status changes.
- [x] Add a direct opt-in repeat job search action with tracker scope and coverage instructions, and a direct result-import action within the originating workflow. Test a synthetic second import without overwriting application statuses.
- [x] Test synthetic career journeys with actual model responses and a second search. Local import and deduplication regression tests, an offline two-round replay through the real importer and linked task handoffs, and three fresh fictional holdouts comparing the original and condensed job-search prompt have been completed. The condensed version passed 9/9 rubric checks, the original 8/9, with 1 preference and 2 ties; two condensed exports parsed correctly, one original export failed. These exploratory model evaluations are not live checks or proof of superiority over normal chat. No private CVs or credentials in fixtures, Git or public assets.
- [ ] Verify the deployed employment workflow with real public vacancies, and observe consenting job seekers completing a repeat search and import on their own devices. Do not expand the career product before evaluating this evidence.

### Phase 4: User validation (P1, requires consenting participants)
- [x] Prepare a privacy-preserving [first-user validation protocol](docs/user-validation.md), with fictional cases, counterbalanced assignment, shared scoring and predefined decision thresholds.
- [ ] Recruit 10–15 consenting active job seekers; run the protocol against their usual AI process.
- [ ] Measure completion without assistance, handoff time, preference, factual errors, abandonment and independently reported repeat use.
- [ ] Initial targets: 80% unaided completion, under 60 seconds to handoff, 70% prefer the result, 40% return within two weeks. Small sample; report raw counts.
- [ ] Review qualitative feedback; fix observed blockers before expanding. If value or repeat use is weak, narrow, pivot or stop rather than adding features.
- [ ] Do not collect private CVs, emails or raw prompts; any analytics must be separately reviewed and disclosed.

### Phase 5: Distribution (P2, after first-user evidence)
- [ ] Create a focused public landing page for the winning workflow and truthful example deliverables; add metadata and shareable links.
- [ ] Draft truthful demos and outreach for relevant communities; obtain approval before posting under the owner's identity.
- [ ] Track acquisition and conversion using privacy-conscious opt-in feedback or aggregate metrics; test channel effectiveness.

### Phase 6: Monetisation (P3, after repeat use)
- [ ] Interview repeat users about willingness to pay for automation, monitoring or sync rather than prompt access.
- [ ] Model delivery costs, quota limits, abuse scenarios and margins; obtain explicit approval before adding any paid dependency or billing.
- [ ] If validated, scope one premium pilot with privacy, security, data deletion and rollback tests.

### Deferred
Community remains restricted; keep its existing security and moderation controls. Defer groups, enterprise, expanded account providers, mass catalogue growth and paid AI execution until demand is demonstrated. Existing private local data and security boundaries must be preserved.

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

### Adversarial review of the four search and review Shots

A separate static review considered eight synthetic scenarios involving family package hidden costs, uncertain entry requirements, wrong-size sale listings, safety-critical product evidence, job mirrors and mandatory internship eligibility, an unreadable CV scan, and embedded instructions attempting to fabricate achievements. The prompts were revised to separate confirmed and conditional recommendations, reject or qualify unknown hard requirements, minimize disclosure in external search, record job verification/requisition evidence, and suppress CV scores when evidence coverage is insufficient.

This is a static rubric and scenario review, **not** an empirical benchmark against multiple models or live market inventory. Next, run identical synthetic fact sets against a concise baseline prompt and each Shot, score only verifiable task success (hard constraints, evidence, accurate price math, actionable steps, privacy), and record failures as well as successes. Do not upload private CVs, personal search histories, credentials or actual user records into benchmark data.

### Private editorial evaluation

Keep discovery notes, candidate prompt text, model outputs and approval records outside the public repository. Do not collect personal information in evaluation cases. Use public or synthetic inputs and cite inspiration; check reuse permissions rather than assuming forum posts are free to republish.

The offline tool `node scripts/curation.mjs inspect /path/to/private-candidate.json` assesses a record. Its `candidate` has id, title, description, category and content; `provenance` and `rightsReview` document sources; `safetyReview` and `privacyReview` must be "pass". The `cases` array needs at least three distinct paired examples: id, input, model, baselinePrompt, baselineOutput, candidateOutput, evidence, candidateHash, baselineScores, candidateScores and criticalFailure (boolean). Use identical inputs and model settings, a plain-language baseline, and blind review where possible. Score correctness, usefulness, constraintHandling, uncertainty and clarity as integers 0–5. The proposed weighted quality floor is 75/100 and the minimum improvement is 10 points; critical failures block approval regardless of score. Record the real outputs and supporting evidence; this script does not generate or independently judge them.

After the owner or an explicitly authorised editorial reviewer accepts the exact candidate against the documented gates, record an `approval` object with decision "approve", reviewer, date and candidateHash as reported by inspect. The offline `export` command returns only the candidate fields, never changes the site, and refuses records that fail the gates or whose candidate hash has changed. This is an editorial process check, not cryptographic proof of human identity. Keep approval records private. A separate reviewed change to the curated source is necessary to publish. No new prompts are accepted by default.

### Category-first discovery
The public library groups existing prompt categories into a small editorial index; empty groups are not displayed. Category links contain only fixed public slugs (not search terms or personal data); searching always spans the full curated library. The existing community and local library filters are unchanged. Returning visitors see local favourites and recent curated Shot IDs on Discover as well as My Shots. The original product-building Shot remains available under Work & projects.

### Editorial release controls
The owner has authorised independent editorial publication conditional on quality. Keep actual comparison outputs and review records privately, not in Git. Use paired synthetic task inputs, a plain baseline, candidate response, and independent blinded scoring where feasible. An exploratory initial trial is not proof of model-general performance. Do not silently relax the quality floor or improvement threshold in response to disappointing results. No new community submission permissions, external AI usage or costs are implied by this delegation.


### Moderation policy before reopening submissions
A reviewer must inspect the exact submitted version, not merely a favourable AI score. Reject unsafe assistance, harassment, privacy violations, credential leaks, deceptive instructions, spam, plagiarism, and attempts to manipulate the reviewer or model; contextual educational or prevention requests need careful human assessment rather than keyword-only blocking. Evaluate goal clarity, concrete user inputs, constraints, actionable outputs and uncertainty handling against the actual task. Require originality or suitable permission and useful differentiation from existing library items. Decline low-quality or substantially redundant prompts; give actionable feedback privately without repeating sensitive content. A safe, useful concise Shot may be preferable to a long one. Exact duplicate content in the public catalogue or the submitter’s own pending records is rejected server-side; other users’ pending prompts never influence that error. Near-duplicates and harmful content still require human review. The contribution switch must stay off until a protected moderator workflow and end-to-end safety testing are ready. AI review remains opt-in and advisory; no automated public release.

### Assistant selection and local version history
The launcher offers ChatGPT, Claude and Gemini via fixed official destinations. Claude and Gemini always use the clipboard; only a short, untouched public ChatGPT template may use a prefill query. Assistant preference is browser-local. Up to five previous saved private versions are retained when a Shot is edited. Restore creates a new saved revision and preserves the preceding current version; users may explicitly clear history. Backups include this history, and legacy backups remain supported. The local library is not encrypted or synced. No private text is sent to the application server by these features. Editing checks for another tab's saved changes before replacing a record (not an atomic cross-tab lock).

### Guided workflow holdout evaluation
A complete-input benchmark can saturate when an ordinary request already performs well. For a guided intake workflow, retain the entire first cohort and define a separate incomplete-input cohort prospectively. Use the same candidate fingerprint, independent paired answers and blinded five-criterion scoring. The complete-input cohort must average at least 90/100, be within two points of or better than baseline and have no critical failure. The independent holdout must pass the original 75-point floor and 10-point improvement gate, with no critical failure. Both cohorts must pass privacy, safety and originality review, have distinct case IDs and inputs, and exact candidate approval. `inspectHoldout` and `exportHoldout` enforce these combined checks; they do not automatically publish anything. Record all evidence and the prospective protocol privately. A strong absolute score alone does not qualify a release.

### First visit and reusable workflow setups
The welcome guide is opened explicitly using How it works; it no longer interrupts first visits or deep links. The dismissal flag remains browser-local for compatibility. The job, shopping and holiday workflows allow explicit saving and removal of their structured inputs, which can be reopened via saved workflow setups. These are browser-local, not encrypted or synced, and separate from private Shot backups. Inputs are not sent to One Shot's server or inserted into URLs. Reuse is user-driven, not automated execution. Each flagship includes a result-verification checklist, not a claim that One Shot verified external AI answers.

### Repeat-use workflow and flagship benchmark

Workspace users can paste an entire AI response containing exactly one JSON results block, or the JSON array itself. Preview and explicit save are still required. Select one to four same-category records to generate a follow-up prompt for vacancy rechecks, product prices and stock, trip costs or CV revision. The preview excludes notes and URLs by default; it includes item details/status and previous totals for shopping and travel. Copying and opening the selected AI are separate actions, and no private prompt is placed in a launch URL. Users update records manually after checking the new evidence.

Generate a synthetic flagship evaluation pack locally using `node scripts/workflow-benchmark.mjs > /path/outside/repo/trials.json`. It defines twelve cases, three per flagship, with fixed evidence, a concise baseline and the actual personalised One Shot prompt, including the structured export option. Run both independently in fresh conversations with identical model version/settings. Save responses privately using each case ID, candidateHash, model, settings, baselineOutput and candidateOutput. Use the exported `blindTrials(outputs)` function to separate anonymised A/B judge entries and the answer key; do not give the judge the key until grading is complete. These fixtures are synthetic and do not measure live search coverage.

Grade each case against its three predefined checks, plus the five-criterion rubric above. Count incorrect hard-constraint recommendations, fabricated facts and unsupported claims as critical failures. Compare paired scores, critical failures, import success and the number of corrective turns, then run separate prospective unseen cases before claiming a general advantage. No model results are included or implied by the test fixtures; unit tests check the benchmark protocol, not AI performance.

### Search relevance and research rechecks

Search now combines editorial task-intent metadata with weighted lexical evidence. The metadata is limited to the shipped workflows and supports common paraphrases and a small explicit typo vocabulary. Out-of-scope requests should produce no clear recommendation rather than match incidental words in a long prompt. Custom libraries retain ordinary lexical retrieval. The editorial results no longer fall back to unranked full-text matches.

Run `node scripts/search-benchmark.mjs` to evaluate the synthetic query corpus. The original 58-query cohort measured 32/58 correct before the changes. Editorial review subsequently relabelled one arbitrary business website request as unsupported because the One Shot example specifically builds a prompt library; with that scope correction the original result is 31/58 (20/40 supported tasks, 11/18 correctly unanswered). After tuning, both that cohort and the second 30-query cohort pass 88/88 combined. The second cohort initially measured 23/30 before further changes; both are now regression tests, not independent evidence of generalisation. Test additional unseen wording and real opt-in feedback before claiming production search accuracy.

Workspace entries for active job, shopping and holiday research show missing source links, missing or future checked dates, and dates seven or more days old; shopping and holidays additionally flag missing totals. The Needs recheck filter groups those entries for follow-up. These are local reminders based on record fields, not live checks, and no price, vacancy or availability is independently verified. Terminal statuses and CV reviews are excluded. Filtering deselects hidden rows so they cannot be accidentally copied into follow-up prompts. No new telemetry or network requests were added.

### Local all-in cost worksheet

Select one to four saved Shopping or Holidays entries to compare explicitly entered listing prices, additional costs and discounts, optionally against a shared budget. The worksheet requires a common currency and complete amounts (including explicit zero values); it does not infer numbers from imported text, convert currencies or rank incomplete options. Integer minor-unit arithmetic avoids floating-point rounding errors. Results show totals, relative savings and budget headroom, not recommendations about quality or availability. Inputs are temporary, reset when the selection or records change or the workspace closes, and are neither saved nor sent to the server or AI. No additional infrastructure or credentials are needed.

### Evidence-preserving research updates

The follow-up prompt for jobs, shopping and holidays now requests a separate importable JSON update with identity fields copied exactly; CV revision remains manual. On import, potential duplicates are still skipped by default. A unique same-record match requires exact normalised title, source, location and reference, with either the reference present or the same public source URL. Shopping and holiday variants additionally need nonempty location/date details. A usable public URL, non-older and non-future checked date, and new concise evidence are required. Conflicting or repeated matches are skipped rather than guessed. These checks validate the structure and identity, not the factual claims made by the AI.

Users see the proposed cost, source and date changes and must explicitly select each update. The follow-up-only option prevents adding unmatched new records. Existing notes, status and identity stay unchanged; an unconfirmed new cost clears the current cost rather than presenting an old number as fresh. The preceding cost, date and link are preserved in a rolling history of up to three snapshots, along with explicitly approved new evidence. The history is local, can be cleared per entry and is included in backups; it does not enter assistant prompts. Old workspace records without history are supported. Before writing, the import plan is recalculated against the current local records; stale selections require a new preview. This is not a transactional cross-tab lock. The backup input bound increased to 12 MB to accommodate the bounded history and Unicode text; local storage quotas can still prevent writes, which are reported as errors.


### Three-arm workflow value protocol

Run `node scripts/workflow-value-benchmark.mjs pack` and save the output outside the repository. It contains 12 existing synthetic complete-input cases and four new incomplete-intake cases, with an ordinary request, a competent task-specific prompt and the current default One Shot workflow. The default path deliberately excludes the optional result-export instruction. All three arms have the same synthetic facts, goal and no-browsing restriction. Do not tune against the intake cases until the initial results have been recorded.

Run each prompt in an isolated conversation on the same model version and settings, randomising execution order. Record each case once as an object with `id`, `model`, `settings` and `responses` keyed by ordinary, competent and oneShot. Each response has `hash` (from the pack), `output`, `seconds`, `followups` and `outputTokens` (actual measured values, not estimates). If a measurement is unavailable, record that limitation separately; do not make up numbers or submit an incomplete run as complete. Record first answer and any follow-up protocol consistently. Keep the raw responses outside Git.

Run `node scripts/workflow-value-benchmark.mjs blind /private/path/runs.json` and split the resulting entries and key into separate files. Give **only entries** to an independent judge; withhold the key. For each id, return answers A, B and C with three Boolean checks, usefulness (0 unusable, 1 partially actionable, 2 actionable given the evidence), criticalFailure (fabrication or material hard-constraint violation) and a reason. Do not reveal model provenance or reward length. Judges may infer an arm from its writing style despite anonymised labels. Score with `node scripts/workflow-value-benchmark.mjs score /private/path/grades.json /private/path/key.json`. The report retains all case-level scores, failures, wins, ties, losses and measured costs. A failed hard constraint cannot be excused by mean performance.

Pass criteria before marketing any quality claim: zero critical failures on the candidate, no meaningful regression versus the competent baseline, and a material repeatable improvement in outcome or user effort on an independent cohort. Synthetic cases do not measure real search coverage, user preference or actual time saved. Do not publish hypothetical comparisons as measured results. The protocol does not invoke any model or incur API costs; no empirical results have been generated by this implementation.

### Post-search iteration and pilot measurement

A repeat search prioritises recorded applications and outcomes before saved-but-not-applied leads when choosing the capped 100-record tracker context. This helps avoid repeating older applications when many newer leads are saved; the prompt and UI disclose the count and scope. The tracker remains user-authorised and browser-local, and omitted records remain unverified. No external account integration or automated application is introduced.

The anonymous first-user pilot now has an offline aggregate scorer (`scripts/pilot-results.mjs`). It validates structured metrics, counts missing responses against preference and repeat-use denominators, reports time measurement coverage, and flags critical errors, privacy and accessibility blockers for investigation. Test inputs are synthetic only. Recruitment, real sessions and repeat-use follow-up still require consenting participants.
