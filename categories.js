// Editorial groups for the public library. Personal/community categories are untouched.
const groups = [
  {id:'finance', name:'Finance & money', description:'Understand spending, investments and financial decisions with evidence.', categories:['Finance']},
  {id:'property', name:'Property & living', description:'Compare homes, housing costs and practical moving options.', categories:['Property']},
  {id:'health', name:'Health & fitness', description:'Prepare for informed conversations with healthcare professionals.', categories:['Health & Fitness']},
  {id:'business', name:'Business & entrepreneurship', description:'Understand customer problems and test product improvements.', categories:['Business']},
  {id:'technology', name:'Technology & engineering', description:'Solve technical problems and evaluate systems carefully.', categories:['Technology']},
  {id:'administration', name:'Consumer rights & administration', description:'Understand documents, compare services and organise paperwork.', categories:['Administration']},
  {id:'career', name:'Career', description:'Find roles, strengthen your CV and write applications.', categories:['Career']},
  {id:'travel', name:'Travel', description:'Plan holidays, travel and days out around your budget and needs.', categories:['Travel']},
  {id:'shopping', name:'Shopping', description:'Research products, compare offers and make better purchases.', categories:['Shopping']},
  {id:'learning', name:'Learning', description:'Understand difficult topics and learn from your mistakes.', categories:['Learning']},
  {id:'work', name:'Work & projects', description:'Plan projects, organise information and turn ideas into action.', categories:['Work','Planning','Product building']},
  {id:'decisions', name:'Decision making', description:'Compare options, challenge assumptions and reduce uncertainty.', categories:['Decision Making']},
  {id:'everyday', name:'Everyday life', description:'Practical help with everyday tasks and routines.', categories:['Everyday']},
  {id:'creative', name:'Creativity & personal projects', description:'Make meaningful gifts, preserve stories and develop creative ideas.', categories:['Creative']},
];
export function discoverGroups(shots) {
  const known = groups.map(group=>({...group, shots:shots.filter(shot=>group.categories.includes(shot.category))})).filter(group=>group.shots.length);
  const ungrouped=shots.filter(shot=>!groups.some(group=>group.categories.includes(shot.category)));
  if(ungrouped.length)known.push({id:'other',name:'Other',description:'More useful workflows.',shots:ungrouped});
  return known;
}
export function discoverCategory(id, shots) {
  return discoverGroups(shots).find(group=>group.id===id)??null;
}

// Examples are tied to available editorial Shots, not speculative categories.
const examples = new Map([
  ["refund-evidence-pack",["Build a refund or complaint case from my evidence","Get a refund for a faulty purchase","Draft a complaint to a seller about a damaged order"]],
  ["medical-appointment-brief",["Prepare a useful brief for a medical appointment","Prepare questions for my doctor appointment","Organise symptom notes before seeing a clinician"]],
  ["accessible-day-out",["Plan a day out around specific accessibility needs","Find a step free day out","Plan a wheelchair accessible outing"]],
  ["experiment-design-pilot",["Turn an idea into a small experiment that teaches me something","Design a small experiment to test a hypothesis","Plan a controlled experiment with a comparison"]],
  ["recipe-failure-detective",["Work out why my recipe went wrong","Why did my cookies spread flat","Troubleshoot a failed baking recipe"]],
  ["device-troubleshooting-triage",["Find out what is wrong with my everyday device before replacing it","Troubleshoot a broken printer","How can I fix my broken headphones"]],
  ["customer-feedback-to-pilot",["Turn scattered customer feedback into the next product experiment","Analyse customer feedback to prioritise improvements","Turn user complaints into a product pilot"]],
  ["oral-history-interview",["Capture a relative’s stories before they are forgotten","Prepare a family oral history interview","Record family stories with consent"]],
  ["check-a-claim-before-sharing",["Check whether a claim is worth believing or sharing","Fact check a viral claim","Verify a claim before forwarding it"]],
  ["garden-from-site-conditions",["Plan a garden that suits my actual space","Plan a balcony garden with limited sunlight","Choose plants for my garden"]],
  ["instruction-manual-test",["Turn a task I know into instructions someone else can follow","Write a runbook for a colleague","Make step by step handover instructions"]],
  ["gift-intent-planner",["Find a thoughtful gift that isn’t just another product","Find a meaningful gift on a budget","Creative birthday gift ideas"]],
  ["quote-scope-audit",["Compare builders’ quotes","Compare home repair estimates","Check contractor quote omissions"]],
  ["spreadsheet-error-detective",["Find errors in my spreadsheet","Check Excel formulas and duplicate rows","Audit a spreadsheet total"]],
  ["adaptive-study-coach",["Diagnose what I need to revise for an exam","Build an adaptive exam revision plan","Quiz my weak topics"]],
  ["household-bill-review",["Find ways to reduce my household bills","Reduce broadband and subscription costs","Compare recurring bill savings"]],
  ["family-photo-archive-plan",["Turn old family photos into an organised archive","Organise and catalogue old photos","Preserve family memories and photos"]],
  ["paperwork-deadline-map",["Make sense of a confusing pile of paperwork","Organise documents and deadlines","Make sense of these notices"]],
  ['holiday-finder', ['Find a holiday within my budget', 'Compare flights and hotels', 'Find an affordable beach holiday']],
  ['shopping-research-agent', ['Compare laptops within my budget', 'Find the best shopping deals', 'Compare products before buying']],
  ['job-search-agent', ['Find jobs that match my experience', 'Find relevant graduate jobs', 'Find remote job opportunities']],
  ['cv-review-ats-audit', ['Review my CV', 'Check my CV for ATS compatibility', 'Audit my CV for recruiter impact']],
  ['cover-letter-from-evidence', ['Write a tailored cover letter', 'Improve my cover letter']],
  ['study-mistake-clinic', ['Find the first mistake in my homework', 'Find my homework mistake', 'Give me a hint for an exercise']],
  ['clear-meeting-handoff', ['Turn meeting notes into actions', 'Summarise my meeting notes']],
  ['community-event-run-sheet', ['Plan a community event', 'Organise an event with volunteers']],
  ['build-one-shot-from-scratch', ['Build a prompt library website', 'Plan a prompt library app']],
  ['dinner-from-what-i-have', ['Make dinner with what I have', 'What should I cook with my leftovers', 'Plan dinner around my ingredients']],
  ['make-a-scene-turn', ['Fix a stalled scene in my story', 'Fix a stalled novel scene', 'Find a new direction for my scene']],
]);

export function discoverSearchExamples(shots, selected = null) {
  const perShot = (selected?.shots ?? shots).map(shot => examples.get(shot.id) ?? [shot.title]).filter(list => list[0]);
  const result = [];
  // Take one example from each Shot before repeating a workflow.
  for (let round = 0; perShot.some(list => round < list.length); round++) {
    for (const list of perShot) if (list[round]) result.push('e.g. ' + list[round]);
  }
  return [...new Set(result)];
}

// Only the placeholder changes; the input value, focus and results stay untouched.
export function createSearchPlaceholder(input, paused = () => false) {
  let items = [], index = 0;
  function apply() { input.placeholder = items[index] ?? 'Search Shots'; }
  return {
    setExamples(next) {
      if (items.length === next.length && items.every((item, i) => item === next[i])) return;
      items = [...next]; index = 0; apply();
    },
    advance() {
      if (items.length < 2 || input.value || paused()) return;
      index = (index + 1) % items.length;
      apply();
    },
  };
}
