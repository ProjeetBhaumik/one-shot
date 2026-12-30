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
