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

  return shots.map(shot => {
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
    return { shot, matches, score };
  }).filter(result => {
    const minimumCoverage = Math.min(terms.length, Math.max(2, Math.ceil(terms.length / 2)));
    return result.score >= 2 && result.matches.length >= minimumCoverage;
  }).sort((a, b) => b.matches.length - a.matches.length || b.score - a.score);
}
