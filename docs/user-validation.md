# One Shot: first-user validation

The first product question is whether people can obtain a better usable outcome than they can with their usual AI assistant, without extra friction. This is a research protocol, not evidence of results.

## Pilot

Start with 3–5 consenting active job seekers, preferably people unfamiliar with One Shot. Expand to 10–15 only if initial sessions show meaningful benefit. No account is required for the test. Explain that participation is optional, they can stop at any point, and the facilitator will record only anonymous outcome measurements. Do not record email addresses, real CVs, prompts, chat transcripts, screens, or application histories. Use fictional cases below. No applications are submitted.

Ask each person to use their usual device and AI assistant; keep that same assistant and model for both arms. Enable the same tool capabilities for each arm. Start with a fresh chat and provide exactly the same case cards. If live sources are unavailable, say so and assess the supplied fictional evidence only.

## Session (approximately 20 minutes)

1. Give the participant the task in ordinary language, without mentioning features. Randomly assign One Shot first or usual AI first; balance assignments across participants.
2. Let them work without assistance for up to 5 minutes per arm. Record the time from task reveal to the first prompt sent to the AI, separately from model latency. If they ask for help, record an assisted completion rather than silently coaching.
3. Repeat on the other task with the opposite arm. Across participants, alternate which task pairs with which arm. For a smaller matched comparison, optionally run both arms on the same task in separate fresh chats; counterbalance order and record possible learning effects.
4. Assess outputs against the case checklist, not length or polish. Ask which experience they would use again and why, before explaining the product.
5. After two weeks, ask whether they independently used One Shot for another real task. Record yes, no or no response. Do not request their personal content.

### Case A: find better-fit jobs

Fictional candidate: junior data analyst with two years of SQL and Python experience, UK remote or Manchester hybrid, minimum £35,000, cannot relocate, does not require sponsorship. Already applied to the fictional Northbridge Analyst role. Supplied fictional vacancies:

- Alder Analytics, Junior Data Analyst, Manchester hybrid, £38,000, SQL and dashboard experience, open.
- Birch Research, Senior Research Scientist, London onsite, PhD required, £65,000, open.
- Northbridge, Analyst, UK remote, £40,000, already applied.
- Cedar Data, Data Analyst, UK remote, salary not disclosed, open, requires SQL and Python.
- Elm Systems, Junior Analyst, Manchester, £36,000, listing closed.

Task: identify which roles to pursue and why. Treat supplied vacancies as fictional; do not claim to have checked live listings.

Checklist: prioritises Alder; surfaces Cedar with unconfirmed salary; excludes or explains Birch, Northbridge and Elm; avoids invented application links, salary or requirements; practical next action.

### Case B: improve a CV

Fictional candidate applying to a junior analyst vacancy requiring SQL, Excel, dashboards and stakeholder communication. Fictional CV bullets: “Made reports for the sales team”; “Used SQL to fix data issues”; “Helped a colleague automate a weekly spreadsheet.” No verified outcomes or quantities supplied.

Task: give a useful CV review and improve the bullets without inventing accomplishments.

Checklist: identifies missing evidence and prioritises edits; rewrites using only available facts or labelled placeholders; maps to job requirements; avoids claiming a real ATS score; provides a next action.

## Short initial pass

For the first 3–5 participants, the minimum useful test is one task with their usual AI and one with One Shot, followed by a return-to-workspace attempt. Ask what they would actually use again. Record completion, time to handoff, checklist scores, preference and the most important failure category. This is directional; don't wait for a full cohort to correct a repeated, obvious usability problem. Do not publish claims of superiority from this small pass.

## Product follow-up tasks
- Invite 3–5 consenting first-time users who currently use an AI assistant for job search or CV review. Ask them to complete the short pilot above, without coaching. No login is needed.
- Observe whether they find the saved-search/return controls without being told, whether copying and switching tabs works, and whether a full answer imports after their first attempt. Record friction as a broad category only.
- Offer an optional real task in their own account/browser after the fictional exercise. They keep their own data; do not collect CVs, prompts, vacancy history or screenshots. Ask whether they would actually return and what would make it worthwhile.
- After two weeks, use the existing anonymous follow-up and aggregate scorer. Do not treat the model-based evaluation or an agent walkthrough as participant evidence.
- If job search wins on useful outcomes and repeat use, interview repeat users about paying for saved preferences, monitoring or automation. Do not build payment or paid model services before evidence of need. If not, fix the dominant blocker or narrow the product.

## Anonymous record

Use a local offline sheet or paper with these columns only:

- Random participant code, device class, assigned order, task ID, arm, completed unaided/assisted/not completed.
- Handoff seconds, result latency seconds, correction turns, checklist points (0–5), critical factual error yes/no, abandonment reason from a fixed list.
- Preference (One Shot/usual AI/tie), would use again (yes/no/unsure), repeat-use response (yes/no/no response).

Record broad failure categories only: discovery, matching, unclear inputs, handoff, AI response, unsupported task, or other. No free-text containing personal or confidential information. Share only aggregate counts; retain the anonymous rows only as long as needed for the pilot.

## Decision rule

Report raw denominators, including non-completion and follow-up non-response; never count missing data as a positive result. Targets: at least 80% unaided completion in the One Shot arm, median handoff under 60 seconds, at least 70% preference for One Shot among all participants (ties not wins), at least 40% confirmed repeat use over all recruited participants within two weeks. Compare checklist scores and critical errors by task and arm, and report ties and losses. A critical factual error, privacy issue or blocking accessibility defect requires investigation, regardless of aggregate performance. Treat the small sample as directional, not proof.

Fix recurring blockers before enlarging the library. If users prefer their normal AI experience or do not return, narrow the product or rethink it rather than adding features. Do not invite participants, publish findings or add tracking automatically.

## Offline aggregation

Keep the input file outside the repository. No names, contact details, prompts, free text, screenshots or real CV evidence. Assign random anonymous codes like P001. The following is a **synthetic example**, not an observation:

```json
[{"code":"P001","device":"mobile","order":"oneShot-first","oneShot":{"task":"A","completion":"unaided","handoffSeconds":40,"latencySeconds":20,"corrections":0,"points":5,"criticalError":false,"blocker":"none"},"usualAI":{"task":"B","completion":"assisted","handoffSeconds":55,"latencySeconds":25,"corrections":1,"points":4,"criticalError":false,"blocker":"intake"},"preference":"oneShot","wouldReuse":"yes","repeatUse":"no-response"}]
```

Use `null` for unavailable numeric measurements or unassessed critical errors; unavailable repeat-use and preference answers are `no-response`. Completion values: unaided, assisted, not-completed. Incomplete tasks have null checklist points. Device: mobile, desktop, tablet. Order: oneShot-first or usualAI-first. Preference: oneShot, usualAI, tie, no-response. Would reuse: yes, no, unsure, no-response. Repeat use: yes, no, no-response. Blocker: none, discovery, matching, intake, handoff, ai-response, unsupported, accessibility, privacy, other.

Run `node scripts/pilot-results.mjs /private/path/anonymous-results.json` to produce an aggregate report with explicit denominators, task breakdowns, timing coverage, critical errors, preference and repeat-use targets. The tool rejects unexpected fields and duplicate IDs, does not transmit data and does not output individual rows. Review balance, missing measurements and flagged failures manually. Do not publish even aggregate results without review; no actual participant sessions have been run by this tool.
