// Expand common task wording, then score evidence from the Shot itself.
const commonWords = new Set(
  'a an and about am are as at be by can could do does find for from get give help how i in is it me my of on or please shot shots should so some that the this to up use want was we what when where which who will with would you your need like'.split(' '),
);
const equivalents = [
  ['app', 'application', 'apps', 'applications'],
  ['build', 'building', 'create', 'creating', 'make', 'develop', 'developing'],
  ['web', 'website', 'websites', 'site', 'sites'],
  ['write', 'writing', 'draft', 'drafting', 'compose'],
  ['email', 'emails', 'mail'],
  ['summarize', 'summarise', 'summary', 'summarizing', 'summarising'],
  ['review', 'reviewing', 'critique', 'feedback'],
  ['debug', 'debugging', 'troubleshoot', 'troubleshooting'],
  ['holiday','holidays','vacation','vacations','trip','trips','travel','getaway'],
  ['flight','flights','airfare'],
  ['hotel','hotels','accommodation','accommodations'],
  ['job','jobs','vacancy','vacancies','employment','roles'],
  ['cv','cvs','resume','resumes','résumé'],
  ['buy','buying','purchase','purchasing','shopping','shop'],
  ['product','products','item','items'],
  ['deal','deals','discount','discounts','bargain'],
  ['homework','assignment','exercise','exercises'],
  ['meeting','meetings'],
  ['meal','meals','dinner','cook','cooking','leftover','leftovers','ingredients'],
  ['budget','cost','affordable','cheap','cheaper','price','prices'],
  ['interview','interviews','interviewing'],
  ['practise','practice','rehearse','rehearsal'],
  ['decision','decisions','decide','deciding','choose','choice','choices'],
  ['project','projects'],
  ['brief','briefing','requirements','specification','spec'],
  ['idea','ideas','concept','concepts'],
  ['spending','expense','expenses','outgoings','expenditure','budgeting'],
  ['audit','auditing','analyse','analyze','analysis','analysing','analyzing'],
  ['subscription','subscriptions','memberships'],
  ['investment','investments','investing','invest','equity','equities','stock','stocks','shares'],
  ['company','companies','firm','firms'],
  ['valuation','valuations','value'],
  ['cashflow','cashflows'],

  ['scene','scenes','fiction','story','stories','novel','novels'],
];
const vocabulary = new Map(equivalents.flatMap(group => group.map(word => [word, group[0]])));

function words(text) {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter(word => !commonWords.has(word))
    .map(word => ({ word, key: vocabulary.get(word) ?? word }));
}

export function rankShots(query, shots) {
  const terms = [...new Map(words(query).map(term => [term.key, term])).values()];
  if (!terms.length) return [];

  const results = shots.map(shot => {
    const sources = [
      [new Set(words(shot.title).map(term => term.key)), 5],
      [new Set(words(shot.description).map(term => term.key)), 3],
      [new Set(words(shot.category).map(term => term.key)), 2],
      [new Set(words(shot.content).map(term => term.key)), 1],
    ];
    const matches = [];
    let score = 0;
    for (const term of terms) {
      const source = sources.find(([tokens]) => tokens.has(term.key));
      if (!source) continue;
      matches.push(term.word);
      score += source[1];
    }
    const topicKeys = new Set([...sources[0][0],...sources[1][0],...sources[2][0]]);
    const topical = terms.filter(term=>topicKeys.has(term.key)).length;
    return { shot, matches, score, topical };
  }).filter(result => {
    const minimumCoverage = Math.min(terms.length, Math.max(2, Math.ceil(terms.length / 2)));
    // A clear task phrase in title/description is stronger evidence than generic
    // words appearing throughout a long prompt. Allow a partial match for verbose queries.
    return result.topical > 0 && result.score >= 2 && (result.matches.length >= minimumCoverage || (result.topical>=2&&result.score>=8));
  }).sort((a, b) => b.score - a.score || b.matches.length - a.matches.length);
  // Once a clear task match exists, suppress incidental mentions in much longer prompts.
  const best = results[0]?.score ?? 0;
  return best >= 10 ? results.filter(result=>result.score >= best * 0.45) : results;
}
