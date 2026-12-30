// Editorial groups for the public library. Personal/community categories are untouched.
const groups = [
  {id:'finance', name:'Finance & money', description:'Understand spending, investments and financial decisions with evidence.', categories:['Finance']},
  {id:'property', name:'Property & living', description:'Compare homes, housing costs and practical moving options.', categories:['Property']},
  {id:'health', name:'Health & fitness', description:'Plan balanced routines and prepare for informed health conversations.', categories:['Health & Fitness']},
  {id:'business', name:'Business & entrepreneurship', description:'Research markets, test business ideas and plan growth.', categories:['Business']},
  {id:'technology', name:'Technology & engineering', description:'Solve technical problems and evaluate systems carefully.', categories:['Technology']},
  {id:'administration', name:'Consumer rights & administration', description:'Understand documents, compare services and organise paperwork.', categories:['Administration']},
  {id:'career', name:'Career', description:'Find roles, strengthen your CV and write applications.', categories:['Career']},
  {id:'travel', name:'Travel', description:'Find holidays, flights and accommodation that fit your budget.', categories:['Travel']},
  {id:'shopping', name:'Shopping', description:'Research products, compare offers and make better purchases.', categories:['Shopping']},
  {id:'learning', name:'Learning', description:'Understand difficult topics and learn from your mistakes.', categories:['Learning']},
  {id:'work', name:'Work & projects', description:'Plan projects, organise information and turn ideas into action.', categories:['Work','Planning','Product building']},
  {id:'decisions', name:'Decision making', description:'Compare options, challenge assumptions and reduce uncertainty.', categories:['Decision Making']},
  {id:'everyday', name:'Everyday life', description:'Practical help with everyday tasks and routines.', categories:['Everyday']},
  {id:'creative', name:'Writing & creativity', description:'Develop ideas and improve stories.', categories:['Creative']},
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
