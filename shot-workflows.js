// Explicit, curated form definitions. Never derive fields from untrusted prompts.
const field = (label, hint, multiline = false) => ({ label, hint, multiline });
const workflows = {
  'holiday-finder': [
    field('Departure and destination', 'e.g. Manchester to somewhere warm'),
    field('Dates and travellers', 'e.g. flexible in June, 2 adults'),
    field('Total budget', 'e.g. £1,600 including flights and hotel'),
    field('Preferences and must-haves', 'e.g. beach, direct flights, quiet hotel', true),
  ],
  'shopping-research-agent': [
    field('What are you buying?', 'e.g. lightweight laptop for university'),
    field('Budget and delivery country', 'e.g. £700, UK'),
    field('Requirements and deal-breakers', 'e.g. 16 GB RAM, good battery life', true),
    field('Preferences', 'e.g. refurbished is acceptable'),
  ],
  'job-search-agent': [
    field('Target roles and industries', 'e.g. junior product engineering'),
    field('Location and work preferences', 'e.g. London or remote'),
    field('Experience and availability', 'e.g. degree, internship, July start', true),
    field('Salary goals and exclusions', 'e.g. £45k+, no relocation', true),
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
export function personalizePrompt(base, fields, values) {
  const brief = fields.map((f,i)=>[f.label,String(values[i]??'').trim().slice(0,2000)]).filter(([,value])=>value);
  if (!brief.length) return base;
  return base + '\n\nMY TASK DETAILS\nUse the following user-provided context to fill relevant intake fields and ask only for remaining essential details.\n' + JSON.stringify(Object.fromEntries(brief),null,2);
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
export const featuredIds = ['holiday-finder','job-search-agent','cv-review-ats-audit','shopping-research-agent'];
