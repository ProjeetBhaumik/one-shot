# One Shot

One Shot is a static prototype for discovering, copying and privately maintaining reusable AI prompts.

## Run locally

From this directory, run:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [One Shot](http://127.0.0.1:8000) in a modern browser. The localhost server loads the JavaScript modules and provides the secure context required by the Clipboard API. No packages, build step or service credentials are required.

## Architecture

- `index.html` defines the library, reusable Shot card template and native dialogs for detail and private editing.
- `style.css` contains the responsive layout and visual identity.
- `seed.js` contains the original Shot and its full original prompt.
- `starter-shots.js` contains ten editorial Shots for different tasks and audiences. The library labels these “Starter Shot”.
- `retrieval.js` ranks Shots against a plain-language task using normalized keywords, a small vocabulary of equivalent terms, and field weights.
- `app.js` handles rendering, search, clipboard access and local persistence. A Shot has five string fields: `id`, `title`, `description`, `category` and `content`. Private Shots receive UUIDs and are stored as a JSON array under the existing versioned `one-shot.shots.v1` key.

Search matches each query term, case-insensitively, across the title, description, category and prompt. Users can combine live search with a category filter. **Find best Shot** ranks the selected library and highlights one result with the task terms it matched. It uses local retrieval without generating an answer or calling a model. When the query has too little overlap, the interface reports no clear match. If clipboard access is blocked, the app selects the full text for manual copying.

## Limits and next milestone

Discover displays only the public, built-in library. My Shots is a separate device-local collection: users can create private prompts, save editable copies of public Shots, edit/delete their own copies, search/filter their library, and export/import a JSON backup. Existing saved Shots are retained. No prompt is sent to a server or included in public search. Imported backups merge by ID and never overwrite existing private prompts.

Private Shots belong to the browser profile and origin where they were created; they are not encrypted against other users of that browser, do not sync between devices, and can be lost when site data is cleared. Backup files contain private content and should be stored securely. The original Shot and starter collection come from the application files.

The next milestone is a small shared Shot store with a publish endpoint, public read access and stable detail URLs. The current model can carry forward while persistence moves from the browser to the server.

## Roadmap after the proof of concept

| Milestone | Scope | What to validate |
| --- | --- | --- |
| **0.2 · Shared library** | Deploy the app, add shared storage and a publishing API, and give every Shot a stable URL. Start with invite-only or moderated publishing and basic attribution. | A second person can open a link, use the Shot and contribute one from another device. |
| **0.3 · Discovery** | Improve keyword ranking and category filters with a real corpus. Add semantic search when observed searches show keyword gaps. | Can someone find a useful Shot within 30 seconds, and do they copy it? |
| **0.4 · Community and reliability** | Add output examples and model notes, followed by revisions, forks and reviews if contributors need them. | Do people return, contribute and get better results when reusing Shots? |
| **1.0 · Reusable workflows** | Introduce structured inputs, multi-step workflows, integrations and evaluations when repeated use calls for them. | Do people reuse the same workflows often enough to benefit from running them directly? |

The homepage takes its title-first list from [Hacker News](https://news.ycombinator.com/), category treatment from [Lobsters](https://lobste.rs/about) and topic-row structure from [Discourse Meta](https://meta.discourse.org/latest).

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
