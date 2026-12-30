// Editorial groups for the public library. Personal/community categories are untouched.
const groups = [
  {id:'career', name:'Career', description:'Find roles, strengthen your CV and prepare for interviews.', categories:['Career']},
  {id:'travel', name:'Travel', description:'Find holidays, flights and accommodation that fit your budget.', categories:['Travel']},
  {id:'shopping', name:'Shopping', description:'Research products, compare offers and make better purchases.', categories:['Shopping']},
  {id:'learning', name:'Learning', description:'Understand difficult topics and learn from your mistakes.', categories:['Learning']},
  {id:'work', name:'Work & projects', description:'Plan projects, organise information and turn ideas into action.', categories:['Work','Planning','Product building']},
  {id:'decisions', name:'Decision making', description:'Compare options, challenge assumptions and reduce uncertainty.', categories:['Decision Making']},
  {id:'everyday', name:'Everyday life', description:'Practical help with everyday tasks and routines.', categories:['Everyday']},
  {id:'creative', name:'Writing & creativity', description:'Develop ideas, improve stories and communicate clearly.', categories:['Creative']},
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
