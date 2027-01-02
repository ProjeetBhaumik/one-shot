// Explicit, curated form definitions. Never derive fields from untrusted prompts.
const field = (label, hint, multiline = false) => ({ label, hint, multiline });
const workflows = {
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
export const featuredIds = ['job-search-agent','shopping-research-agent','holiday-finder','cv-review-ats-audit'];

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
  'job-search-agent':'A ranked shortlist with employer, role, fit evidence, eligibility, salary if supported, direct application link and recommended next step. Unverified leads are separate.',
  'shopping-research-agent':'A shortlist comparing exact product variants, all-in price, availability, requirements, seller and returns, with links and unresolved trade-offs.',
  'holiday-finder':'A comparison of feasible itineraries with dates, flights, accommodation, estimated total for the party, hidden charges and booking checks.',
  'cv-review-ats-audit':'A prioritised CV audit with specific evidence gaps, parsing risks, suggested bullet edits and a role-specific action plan. Scores are estimates.'
});
export function workflowExample(id) { return Object.hasOwn(examples,id) ? examples[id] : ''; }

// Small illustrative output excerpts, with fictional data and no external links.
const exampleRows=Object.freeze({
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
