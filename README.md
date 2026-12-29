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
- **Accounts:** a public alias and a randomly generated recovery code instead of email or password. Save the code securely when shown; losing it can mean permanently losing access. Only credential digests are stored; session cookies are Secure, HttpOnly and SameSite=Strict.
- **Submission:** a contributor can request AI feedback on an explicitly selected draft, accept or reject edits, and submit the chosen version for human approval. Submitted drafts are not publicly visible until approved. Contributors can withdraw their submissions. Public copies already made by other people cannot be recalled.
- **AI review:** structured quality feedback, exact-passage edits, and a proposed rewrite. No model access to other drafts, account data, credentials or tools. The review label means that exact version was reviewed, not that it has been independently tested. Partial or manual edits may require re-review to receive the label.
- **Privacy:** heuristic screening rejects common sensitive patterns before review and submission, but does not guarantee anonymity. Do not submit credentials, personal information, confidential work or private CV contents. AI receives only the explicitly submitted title, description, category and prompt. No model calls on ordinary browsing or private saving.

## Cloudflare deployment

The Git-connected Workers project can use the existing deploy command `npx wrangler deploy` from the repository root, on the free plan. Wrangler runs the allowlisted asset build from its configuration. D1 (binding `DB`) and Workers AI (binding `AI`) are managed Cloudflare resources, not client-side API tokens. Wrangler supports automatic provisioning for D1; the default Workers Builds token may not have D1 edit permission. If provisioning fails, edit the existing build token permissions privately in the Cloudflare dashboard to grant D1 edit for this account, then retry the deployment. Do not copy or expose the token value. Never put an API credential or account recovery code into the repository or client code. No paid-plan upgrade is required or assumed.

The app limits AI review attempts to two per account per UTC day, and five site-wide per UTC day. Cloudflare's own free-plan quota is a separate limit. AI failures leave drafts intact; AI review is optional. Do not add paid billing or raise the quotas without reviewing costs.

The asset build copies only the seven named client files into `dist/` and adds security headers. Source code, database files, deployment configuration and tests are not served as static assets. GitHub is public, so no sensitive content belongs in any tracked file. Demo tests use synthetic data only.

### Moderation

Community submissions start as pending. There is deliberately no public admin endpoint. An authorized operator can inspect individual pending records through the Cloudflare D1 console, then approve only a suitable, non-sensitive prompt:

```sql
SELECT id, title, description, category, content FROM shots WHERE status = 'pending';
UPDATE shots SET status = 'published' WHERE id = 'REPLACE_WITH_REVIEWED_ID' AND status = 'pending';
```

Do not copy pending submissions into external logs, public issue trackers or repository files. Withdraw unsafe content by setting its status to withdrawn. Before opening contributions to a large audience, add a proper moderation UI, reporting, retention/deletion controls, stronger abuse prevention and an account recovery/rotation strategy.

## Architecture

- `server/worker.js`: shared D1 library, moderation state, copy activity, review limits and authorization.
- `server/auth.js`: account and session handling, credential digests and authentication limits.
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
