// Explicit, curated form definitions. Never derive fields from untrusted prompts.
const field = (label, hint, multiline = false) => ({ label, hint, multiline });
const workflows = {
  "refund-evidence-pack": [field("Purchase and jurisdiction", "e.g. faulty headphones, UK; remove identifying details"), field("Price, remedy and timeline", "e.g. £120 + £5 delivery, not yet refunded", true), field("Evidence and correspondence", "Summarise redacted receipt and replies", true)],
  "medical-appointment-brief": [field("Appointment purpose", "e.g. routine review; omit identifiers"), field("Observations and timeline", "Use brief non-identifying notes, or add details privately in your AI assistant", true), field("Questions and relevant records", "e.g. medicine dose unknown; questions to ask", true)],
  "accessible-day-out": [field("Area, date and group", "e.g. city centre, Saturday, 2 people"), field("Non-negotiable access requirements", "e.g. step-free route, seating every 100m", true), field("Interests, budget and fallback", "e.g. museum, £30 total; alternative if lift unavailable", true)],
  "experiment-design-pilot": [field("Idea, hypothesis and decision", "e.g. testing two print settings"), field("Variables, resources and constraints", "e.g. 20 test pages, two printers", true), field("Outcome and measurement", "e.g. smudged pages per run, same paper", true)],
  "recipe-failure-detective": [field("Recipe and expected result", "e.g. cookies should be thick and crisp"), field("Ingredients, quantities and steps", "e.g. butter melted rather than creamed", true), field("Actual result and substitutions", "e.g. spread flat, skipped chilling", true)],
  "device-troubleshooting-triage": [field("Device and model", "e.g. wireless keyboard, model unknown"), field("Symptoms and recent changes", "e.g. intermittently disconnects since laptop update", true), field("Checks already tried and data safety", "e.g. works on another laptop; backup available", true)],
  "customer-feedback-to-pilot": [field("Product and decision", "e.g. improve onboarding or pricing page"), field("Anonymised feedback and sample", "e.g. five support messages; remove identifiers", true), field("Constraints and success metric", "e.g. one week; completion rate and support requests", true)],
  "oral-history-interview": [field("Person and topic", "e.g. grandparent, early working life"), field("Time and consent boundaries", "e.g. 30 minutes, notes only"), field("What do you already know?", "Use general themes rather than sensitive details", true)],
  "check-a-claim-before-sharing": [field("Claim or headline", "Type the exact wording, without identifying private people", true), field("Where and when did you see it?", "e.g. forwarded screenshot, date unknown"), field("Depth", "Quick check or deeper evidence review")],
  "garden-from-site-conditions": [field("Region and space", "e.g. UK, 2m × 1m balcony"), field("Light, soil, watering and exposure", "e.g. morning sun, windy, pots", true), field("Time, budget and safety constraints", "e.g. 15 minutes/week, pet access", true)],
  "instruction-manual-test": [field("Task and audience", "e.g. monthly reporting, new volunteer"), field("Known steps and tools", "Paste non-sensitive notes, never credentials", true), field("Success and common mistakes", "e.g. all totals match source, no overwritten formulas", true)],
  "gift-intent-planner": [field("Recipient and occasion", "e.g. friend moving away"), field("Budget and deadline", "e.g. £20 by Friday"), field("Interests, existing gifts and constraints", "e.g. coffee, no bulky objects", true)],
  "quote-scope-audit": [field("Work and scope", "e.g. repaint walls and ceiling, 2 rooms"), field("Budget, timing and country", "e.g. £1,200 incl VAT; UK"), field("Quotes and missing details", "Use redacted quotes; remove names and addresses", true)],
  "spreadsheet-error-detective": [field("Purpose of the spreadsheet", "e.g. sales report, planning budget"), field("Known formulas and assumptions", "Paste ranges or redacted examples", true), field("What looks wrong?", "e.g. totals not matching, possible double counts")],
  "adaptive-study-coach": [field("Subject, exam and date", "e.g. statistics exam, next Thursday"), field("Syllabus and question format", "Paste the learning objectives or sample question", true), field("Time and current weaknesses", "e.g. 4 hours, weak on conditional probability", true)],
  "household-bill-review": [field("Country, currency and services", "e.g. UK broadband and subscriptions"), field("Current charges and contract dates", "Use redacted bills or type prices and terms", true), field("What must stay?", "e.g. internet speed, essential cover")],
  "family-photo-archive-plan": [field("Collection and formats", "e.g. 600 prints and a few albums"), field("Goal and privacy", "e.g. searchable family-only folder"), field("Time, known dates and uncertain labels", "Avoid names or photos unless you want to share them", true)],
  "paperwork-deadline-map": [field("Goal and country", "e.g. understand a service notice; UK"), field("Relevant dates and deadlines", "e.g. letter dated 1 June, reply within 14 days"), field("Redacted paperwork", "Remove names, addresses, account details and codes", true)],
  'holiday-finder': [
    field('Departure and destination', 'e.g. Manchester to somewhere warm'),
    field('Dates and travellers', 'e.g. flexible in June, 2 adults'),
    field('Total budget', 'e.g. £1,600 including flights and hotel'),
    field('Preferences and must-haves', 'e.g. beach, direct flights, quiet hotel', true),
    field('Budget inclusions and travel constraints', 'e.g. total for the party, baggage and transfers included, no overnight connections', true),
  ],
  'shopping-research-agent': [
    field('What are you buying?', 'e.g. lightweight laptop for university'),
    field('Budget and delivery country', 'e.g. £700, UK'),
    field('Requirements and deal-breakers', 'e.g. 16 GB RAM, good battery life', true),
    field('Preferences', 'e.g. refurbished is acceptable'),
    field('Delivery, returns and condition', 'e.g. by Friday, minimum 1-year warranty, new or certified refurbished', true),
  ],
  'job-search-agent': [
    field('Target roles and industries', 'e.g. junior product engineering'),
    field('Location and work preferences', 'e.g. London or remote'),
    field('Experience and availability', 'e.g. degree, internship, July start', true),
    field('Salary goals and exclusions', 'e.g. £45k+, no relocation', true),
    field('Previous applications or roles to exclude (optional)', 'List company and role titles only, or provide a tracker directly in your AI assistant', true),
  ],
  'cv-review-ats-audit': [
    field('Target role and level', 'e.g. graduate software engineer'),
    field('Country and industry', 'e.g. UK technology'),
    field('Review objective', 'e.g. general audit or specific vacancy'),
    field('Relevant job description (optional)', 'Paste a redacted description or add it directly in ChatGPT', true),
  ],
  'study-mistake-clinic': [
    field('Subject or topic', 'e.g. probability'),
    field('Problem and your attempt', 'Paste your work, or add it in ChatGPT', true),
    field('What are you unsure about?', 'e.g. how to start'),
  ],
  'clear-meeting-handoff': [
    field('Audience', 'e.g. project team'),
    field('Notes', 'Use redacted notes, or paste privately in ChatGPT', true),
  ],
  'cover-letter-from-evidence': [
    field('Role and company', 'e.g. analyst role'),
    field('Relevant experience', 'Only include evidence you want to share', true),
    field('Motivation', 'What interests you about this role?'),
  ],
  'dinner-from-what-i-have': [
    field('Ingredients', 'e.g. rice, carrots, eggs', true),
    field('Servings, time and equipment', 'e.g. 2 people, 25 minutes, hob'),
    field('Allergies or other constraints', 'e.g. none'),
  ],
  'make-a-scene-turn': [
    field('Scene or outline', 'Paste a short summary', true),
    field('Character goal and constraints', 'What must stay unchanged?', true),
    field('Desired reader reaction', 'e.g. suspense'),
  ],
  'community-event-run-sheet': [
    field('Event and date', 'e.g. small community craft fair'),
    field('Venue and resources', 'Use a general location, equipment and staffing', true),
    field('Constraints', 'e.g. two volunteers, 40 attendees', true),
  ],
};
export function workflowFields(id) {
  return Object.hasOwn(workflows,id) ? workflows[id].map(f=>({...f})) : [];
}
export function personalizePrompt(base, fields, values, taskBrief = '') {
  const brief = fields.map((f,i)=>[f.label,String(values[i]??'').trim().slice(0,2000)]).filter(([,value])=>value);
  const goal = String(taskBrief ?? '').trim().slice(0,2000);
  if (goal) brief.unshift(['Task in my own words (current request)',goal]);
  if (!brief.length) return base;
  return base + '\n\nMY TASK DETAILS\nUse the following user-provided context to fill relevant intake fields and ask only for remaining essential details. If current request conflicts with saved details, ask for clarification.\n' + JSON.stringify(Object.fromEntries(brief),null,2);
}
export const assistants = Object.freeze({
  chatgpt: Object.freeze({name:'ChatGPT',href:'https://chatgpt.com/'}),
  claude: Object.freeze({name:'Claude',href:'https://claude.ai/new'}),
  gemini: Object.freeze({name:'Gemini',href:'https://gemini.google.com/app'}),
});
export function assistantFor(id) {
  return Object.hasOwn(assistants,id) ? assistants[id] : assistants.chatgpt;
}
// Only an untouched, explicitly curated public template can enter a URL.
// Everything supplied or edited by a user is clipboard-only, even if short.
export function chatLaunch(content, trustedOriginal, provider = 'chatgpt') {
  const url = assistantFor(provider).href;
  if(provider !== 'chatgpt') return {href:url,copy:true};
  if(typeof content!=='string'||typeof trustedOriginal!=='string'||content!==trustedOriginal) return {href:url,copy:true};
  try {
    const direct = url+'?q='+encodeURIComponent(content);
    if(direct.length<=1800) return {href:direct,copy:false};
  } catch { /* Invalid Unicode falls back to clipboard. */ }
  return {href:url,copy:true};
}
export const featuredIds = ["job-search-agent","refund-evidence-pack","recipe-failure-detective","family-photo-archive-plan","shopping-research-agent","holiday-finder","cv-review-ats-audit"];

// Flagship workflows have deliberately scoped local configurations; no account or server storage.
const flagship = new Map([
  ['job-search-agent', ['Verify each vacancy on a live employer page and check its apply link.', 'Check mandatory requirements, location, start date and salary evidence.', 'Check against previous applications and keep unverified leads separate.']],
  ['shopping-research-agent', ['Check the exact variant, current stock and all-in price including delivery.', 'Compare with at least one credible alternative, not just advertised discounts.', 'Verify return policy, warranty and seller before buying.']],
  ['holiday-finder', ['Check exact dates, travellers, room and flight availability.', 'Check total cost including baggage, transfers, taxes and other required fees.', 'Verify booking terms and entry requirements with current authoritative sources.']],
  ['cv-review-ats-audit', ['Check each claim against the original CV and do not invent achievements.', 'Check role-specific evidence and parsing risks; treat any score as an estimate.', 'Prioritise changes and compare the revised CV against the same criteria.']],
]);
export const flagshipIds = Object.freeze([...flagship.keys()]);
export const setupKey = 'one-shot.workflow-setups.v1';
export function workflowChecklist(id) { return [...(flagship.get(id) ?? [])]; }

function validSetup(id, raw) {
  if (!flagship.has(id) || !raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const fields = workflowFields(id);
  const values = fields.map(field => Object.hasOwn(raw,field.label) && typeof raw[field.label] === 'string' ? raw[field.label].slice(0,2000) : '');
  return values.some(value => value.trim()) ? values : null;
}
export function readWorkflowSetup(storage, id) {
  if (!flagship.has(id)) return null;
  try {
    const data = JSON.parse(storage.getItem(setupKey) ?? '{}');
    return data && Object.hasOwn(data,id) ? validSetup(id,data[id]) : null;
  } catch { return null; }
}
export function saveWorkflowSetup(storage, id, values) {
  if (!flagship.has(id) || !Array.isArray(values)) return false;
  try {
    const existing = JSON.parse(storage.getItem(setupKey) ?? '{}');
    if (!existing || typeof existing !== 'object' || Array.isArray(existing)) return false;
    // Preserve other valid setups and never allow arbitrary keys or prompt text.
    const data = Object.fromEntries(flagshipIds.flatMap(key => {
      const saved = Object.hasOwn(existing,key) ? validSetup(key,existing[key]) : null;
      return saved ? [[key,Object.fromEntries(workflowFields(key).map((field,i)=>[field.label,saved[i]]))]] : [];
    }));
    if (values.some(value=>typeof value==='string'&&value.trim())) {
      data[id] = Object.fromEntries(workflowFields(id).map((field,i)=>[field.label, typeof values[i] === 'string' ? values[i].trim().slice(0,2000) : '']));
      if (!validSetup(id,data[id])) return false;
    } else { delete data[id]; }
    storage.setItem(setupKey,JSON.stringify(data)); return true;
  } catch { return false; }
}

// Short examples of deliverables, not fabricated live recommendations.
const examples = Object.freeze({
  "refund-evidence-pack": "A factual complaint draft, reconciled remedy amount and evidence-led escalation plan.",
  "medical-appointment-brief": "A concise private appointment brief with a reported timeline, unanswered questions and relevant records to bring.",
  "accessible-day-out": "A conditional itinerary with route-by-route access evidence, rest stops, cost and alternatives.",
  "experiment-design-pilot": "A reproducible small experiment card with a fair comparison, data log and decision rule.",
  "recipe-failure-detective": "A ranked cause analysis and a safe one-variable comparison for the next attempt.",
  "device-troubleshooting-triage": "A safe diagnostic decision tree, test log and conditional repair decision.",
  "customer-feedback-to-pilot": "A problem-evidence matrix and a small experiment with a measurable success criterion.",
  "oral-history-interview": "A non-leading interview plan and an evidence-backed chronology with consent boundaries.",
  "check-a-claim-before-sharing": "Individual claims separated and checked against primary evidence, with uncertainty labelled.",
  "garden-from-site-conditions": "A small planting plan with site-specific suitability, care schedule and safety checks.",
  "instruction-manual-test": "A novice-friendly runbook with step checks, safe recovery and a dry-run test.",
  "gift-intent-planner": "Three personal gift concepts with cost and delivery constraints, including low-clutter alternatives.",
  "quote-scope-audit": "A comparison of like-for-like work, incomplete costs, and questions to clarify before choosing.",
  "spreadsheet-error-detective": "A cell-level issue register, independently reconciled totals and a correction test.",
  "adaptive-study-coach": "A diagnostic question followed by a mastery map and next practice based on the user’s attempt.",
  "household-bill-review": "A net-savings ledger after installation costs and exit fees with an action checklist.",
  "family-photo-archive-plan": "A catalog template, non-destructive preservation plan and questions for relatives.",
  "paperwork-deadline-map": "A document chronology, priority action list and clarification questions for uncertain deadlines.",
  'job-search-agent':'A ranked shortlist with employer, role, fit evidence, eligibility, salary if supported, direct application link and recommended next step. Unverified leads are separate.',
  'shopping-research-agent':'A shortlist comparing exact product variants, all-in price, availability, requirements, seller and returns, with links and unresolved trade-offs.',
  'holiday-finder':'A comparison of feasible itineraries with dates, flights, accommodation, estimated total for the party, hidden charges and booking checks.',
  'cv-review-ats-audit':'A prioritised CV audit with specific evidence gaps, parsing risks, suggested bullet edits and a role-specific action plan. Scores are estimates.'
});
export function workflowExample(id) { return Object.hasOwn(examples,id) ? examples[id] : ''; }

// Small illustrative output excerpts, with fictional data and no external links.
const exampleRows=Object.freeze({
  "refund-evidence-pack": ["Evidence E01 · Receipt: £120 + £5 delivery. No refund received yet.","Request · £125, subject to verified local rules and appropriate remedy."],
  "medical-appointment-brief": ["Timeline · Intermittent discomfort for 6 weeks; worse when typing (reported).","Question · Discuss what to monitor and when to seek further help."],
  "accessible-day-out": ["Venue A · Level entrance confirmed in example; toilet details unresolved.","Transport · £10 return for two; verify lift before committing."],
  "experiment-design-pilot": ["Metric · Number of smudged pages out of 10, by setting.","Design · Alternate settings across document types; log conditions before inspecting outcomes."],
  "recipe-failure-detective": ["Possible cause · Melted butter; compare against original creaming method.","Next trial · Keep quantities constant; test one change before adjusting recipe."],
  "device-troubleshooting-triage": ["Test · Try a different compatible port; note whether disconnects continue.","Interpretation · If only one laptop affected, examine settings before replacement."],
  "customer-feedback-to-pilot": ["Checkout friction · 2 distinct respondents; 1 positive counterexample.","Pilot · Compare completion and errors; sample is not a market-demand estimate."],
  "oral-history-interview": ["Question · What do you remember about your first day at work?","Chronology · Move date 1957–1960; conflicting memories, documentary confirmation pending."],
  "check-a-claim-before-sharing": ["Claim · 5,000 to 6,000 is a 20% increase, not doubling.","Source · Counts not yet verified; check original annual transport report."],
  "garden-from-site-conditions": ["Pilot · Start with two containers suited to measured light; verify mature size.","Safety · Exclude plants with unverified pet toxicity; check authoritative guidance."],
  "instruction-manual-test": ["Step 3 · Paste values in designated range; confirm row count before refresh.","Stop · If range is uncertain, use a copy and ask the owner before overwriting."],
  "gift-intent-planner": ["Idea · A photo walk together; personal experience without extra belongings.","Fallback · A handwritten note with a favourite shared memory; achievable tomorrow."],
  "quote-scope-audit": ["Quote A · £1,020 confirmed + unpriced ceiling work. Total incomplete.","Quote B · £1,150 all stated scope included; confirm paint specification."],
  "spreadsheet-error-detective": ["Issue · Duplicate invoice in rows 3–4. Deduplicate only under the stated invoice rule.","Check · SUM excludes final row. Recalculate with correct range and test before editing."],
  "adaptive-study-coach": ["Observed weakness · Independence vs mutual exclusivity; revisit with a contrasting example.","Next test · One unfamiliar conditional-probability question, no solution until attempted."],
  "household-bill-review": ["Broadband · £480 existing annual cost versus £422 alternative including fees. £58 illustrative saving.","Streaming · £12/month optional service; verify contract before cancelling."],
  "family-photo-archive-plan": ["Item F001 · “summer 1968?” · Date approximate, source: inscription.","Item F002 · Person unknown · Ask relative; do not identify from face."],
  "paperwork-deadline-map": ["Letter A · Reply within 14 calendar days; earlier deadline takes priority until confirmed.","Email B · Suggests extension; verify whether it supersedes letter A."],
  'job-search-agent': [
    '1. Example Data · Junior analyst · £38k example base · Matches SQL and location; check live vacancy.',
    '2. Example Labs · Data analyst · Pay unknown · Conditional, confirm salary before applying.'
  ],
  'shopping-research-agent': [
    'Option A · Example laptop · £620 + £15 delivery = £635 · Meets memory requirement.',
    'Option B · Example laptop · £599 total · Lower price, but warranty unconfirmed.'
  ],
  'holiday-finder': [
    'Option A · Example city break · £840 for two · Flights, room and baggage included in estimate.',
    'Option B · Example beach trip · £790 for two · Transfers not priced; confirm before booking.'
  ],
  'cv-review-ats-audit': [
    'High priority · Replace “made reports” with the actual audience, tools and purpose.',
    'Example edit · “Prepared weekly sales reports using SQL.” Add impact only if supported.'
  ]
});
export function workflowExampleRows(id){return Object.hasOwn(exampleRows,id)?[...exampleRows[id]]:[];}

// Reuse existing job search settings only after a deliberate per-run choice.
// Do not carry the previous-application list or salary/exclusions into other tasks.
export function careerContext(storage, shotId) {
  if (!['cv-review-ats-audit','cover-letter-from-evidence'].includes(shotId)) return null;
  const saved=readWorkflowSetup(storage,'job-search-agent');
  if(!saved)return null;
  const fields=workflowFields('job-search-agent');
  const context=Object.fromEntries(fields.slice(0,3).map((f,i)=>[f.label,saved[i].trim()]).filter(([,v])=>v));
  return Object.keys(context).length?context:null;
}
export function withCareerContext(base, context) {
  if(!context)return base;
  return base+'\n\nOPTIONAL SAVED CAREER CONTEXT (user supplied, not verified):\n'+JSON.stringify(context,null,2)+'\nUse only relevant preferences and background. The current task and supplied CV/job description take priority; ask about conflicts. Never turn preferences or unverified background into achievements; do not invent evidence.';
}
