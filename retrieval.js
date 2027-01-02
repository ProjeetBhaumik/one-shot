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

// Task intent metadata is limited to first-party templates. Broad words such
// as "budget", "review" and "write" alone are not a supported task.
const intents = {
  "refund-evidence-pack": {hit:new RegExp("\\b(?:refund|complaint|complain|money back)\\b.{0,70}\\b(?:purchase|seller|order|evidence|faulty|damaged|retailer|goods|service)\\b|\\b(?:purchase|seller|order|evidence|faulty|damaged|retailer|goods|service)\\b.{0,70}\\b(?:refund|complaint|complain|money back)\\b|\\b(?:want a refund|get a refund|refund request)\\b"),weight:32},
  "medical-appointment-brief": {hit:new RegExp("\\b(?:medical appointment|doctor appointment|gp appointment|hospital appointment|clinician|doctor|gp|medical consultation)\\b.{0,70}\\b(?:prepare|brief|questions|notes|timeline|symptoms)\\b|\\b(?:prepare|brief|questions|notes|timeline|symptoms)\\b.{0,70}\\b(?:medical appointment|doctor appointment|gp appointment|hospital appointment|clinician|doctor|gp|medical consultation)\\b"),weight:32},
  "accessible-day-out": {hit:new RegExp("\\b(?:day out|outing|trip|venue|museum|itinerary|travel|places to visit)\\b.{0,70}\\b(?:accessibility|accessible|step free|wheelchair|sensory|mobility|access needs)\\b|\\b(?:accessibility|accessible|step free|wheelchair|sensory|mobility|access needs)\\b.{0,70}\\b(?:day out|outing|trip|venue|museum|itinerary|travel|places to visit)\\b"),weight:32},
  "experiment-design-pilot": {hit:new RegExp("\\b(?:experiment|experiments|hypothesis)\\b.{0,70}\\b(?:design|plan|test|small|comparison|controlled|idea|pilot)\\b|\\b(?:design|plan|test|small|comparison|controlled|idea|pilot)\\b.{0,70}\\b(?:experiment|experiments|hypothesis)\\b|\\b(?:design|plan) a fair test\\b"),weight:32},
  "recipe-failure-detective": {hit:new RegExp("\\b(?:recipe|baking|cake|cookies|bread|dish|cooking)\\b.{0,70}\\b(?:went wrong|failed|failure|troubleshoot|spread flat|collapsed|sank|sunken|why did|diagnose)\\b|\\b(?:went wrong|failed|failure|troubleshoot|spread flat|collapsed|sank|sunken|why did|diagnose)\\b.{0,70}\\b(?:recipe|baking|cake|cookies|bread|dish|cooking)\\b"),weight:32},
  "device-troubleshooting-triage": {hit:new RegExp("\\b(?:device|keyboard|laptop|printer|headphones|phone|tablet|monitor|appliance)\\b.{0,70}\\b(?:troubleshoot|troubleshooting|broken|wrong|stopped working|disconnects|fault|fix|not working|repair|offline)\\b|\\b(?:troubleshoot|troubleshooting|broken|wrong|stopped working|disconnects|fault|fix|not working|repair|offline)\\b.{0,70}\\b(?:device|keyboard|laptop|printer|headphones|phone|tablet|monitor|appliance)\\b"),weight:32},
  "customer-feedback-to-pilot": {hit:new RegExp("\\b(?:customer feedback|user feedback|customer complaints|user complaints|customer reviews)\\b.{0,70}\\b(?:experiment|product|prioritise|prioritize|analyse|analyze|improve|pilot|feature|friction)\\b|\\b(?:experiment|product|prioritise|prioritize|analyse|analyze|improve|pilot|feature|friction)\\b.{0,70}\\b(?:customer feedback|user feedback|customer complaints|user complaints|customer reviews)\\b"),weight:32},
  "oral-history-interview": {hit:new RegExp("\\b(?:oral history|family stories|family memories|relative s stories|grandparent s stories|interview (?:my )?(?:grandmother|grandfather|grandparent|relative))\\b"),weight:30},
  "check-a-claim-before-sharing": {hit:new RegExp("\\b(?:fact check|fact checking|verify (?:a |this |the )?claim|check (?:a |this |the )?claim|check whether a claim|viral claim|check a headline)\\b"),weight:30},
  "garden-from-site-conditions": {hit:new RegExp("\\b(?:garden|balcony|windowsill)\\b.{0,55}\\b(?:plan|plants|planting|sunlight|space)\\b|\\b(?:plan|plants|planting|sunlight|space)\\b.{0,55}\\b(?:garden|balcony|windowsill)\\b"),weight:30},
  "instruction-manual-test": {hit:new RegExp("\\b(?:instruction manual|runbook|handover instructions|step by step handover|instructions someone else can follow|instructions for a colleague|task instructions)\\b"),weight:30},
  "gift-intent-planner": {hit:new RegExp("\\b(?:gift|gifts|present|presents)\\b.{0,45}\\b(?:thoughtful|meaningful|creative|ideas?|budget|birthday|occasion)\\b|\\b(?:thoughtful|meaningful|creative|ideas?|budget|birthday|occasion)\\b.{0,45}\\b(?:gift|gifts|present|presents)\\b"),weight:30},
  "quote-scope-audit": {hit:new RegExp("\\b(?:contractor|builder|builders|tradesperson|decorator|plumber|roofer|home repair|home improvement|renovation|refurbishment)\\b.{0,50}\\b(?:quotes?|estimates?|bids?)\\b|\\b(?:quotes?|estimates?|bids?)\\b.{0,50}\\b(?:contractor|builder|builders|tradesperson|decorator|plumber|roofer|home repair|home improvement|renovation|refurbishment)\\b"),weight:30},
  "spreadsheet-error-detective": {hit:new RegExp("\\b(?:spreadsheet|excel|google sheets|workbook)\\b.{0,60}\\b(?:errors?|audit|check|wrong|formula|formulas|duplicates?|totals?|reconcile)\\b|\\b(?:errors?|audit|check|wrong|formula|formulas|duplicates?|totals?|reconcile)\\b.{0,60}\\b(?:spreadsheet|excel|google sheets|workbook)\\b"),weight:30},
  "adaptive-study-coach": {hit:new RegExp("\\b(?:exam|exams|revision|revise|test prep|study plan|study coach|quiz|active recall)\\b.{0,65}\\b(?:diagnose|diagnostic|adaptive|revise|revision|plan|practice|quiz|weak|weakness|topics|tutor)\\b|\\b(?:diagnose|diagnostic|adaptive|revise|revision|plan|practice|quiz|weak|weakness|topics|tutor)\\b.{0,65}\\b(?:exam|exams|revision|revise|test prep|study plan|study coach|quiz|active recall)\\b"),weight:30},
  "household-bill-review": {hit:new RegExp("\\b(?:household bills?|broadband|subscriptions?|utility bills?|utilities|recurring bills?|phone bills?)\\b.{0,55}\\b(?:reduce|save|saving|savings|audit|review|switch|lower|cut|compare|costs?)\\b|\\b(?:reduce|save|saving|savings|audit|review|switch|lower|cut|compare|costs?)\\b.{0,55}\\b(?:household bills?|broadband|subscriptions?|utility bills?|utilities|recurring bills?|phone bills?)\\b"),weight:30},
  "family-photo-archive-plan": {hit:new RegExp("\\b(?:family|old|historic|printed)\\b.{0,35}\\b(?:photos?|photographs?|albums?|negatives?)\\b.{0,50}\\b(?:archive|organis[ez]e|catalogue|catalog|preserve|digitis[ez]e|sort)\\b|\\b(?:archive|organis[ez]e|catalogue|catalog|preserve|digitis[ez]e|sort)\\b.{0,50}\\b(?:family|old|historic|printed)\\b.{0,35}\\b(?:photos?|photographs?|albums?|negatives?)\\b"),weight:30},
  "paperwork-deadline-map": {hit:new RegExp("\\b(?:paperwork|letters|notices|documents|forms)\\b.{0,55}\\b(?:deadlines|deadline|organis[ez]e|confusing|conflict|action list|make sense)\\b|\\b(?:paperwork|confusing|organis[ez]e|make sense|deadlines|deadline|action list)\\b.{0,55}\\b(?:paperwork|letters|notices|documents|forms)\\b"),weight:30},
  'job-search-agent': {hit:/\b(?:jobs?|vacanc(?:y|ies)|employment|internships?|apprenticeships?|hiring|job openings?|(?:entry[ -]level|graduate|junior) openings?|work placements?|graduate schemes?|(?:remote|developer|engineering|engineer|software|analyst|research) roles?|(?:junior|senior|entry[ -]level|graduate) (?:[a-z]+ ){0,3}positions?|(?:find|search|looking for|new) (?:a |me |my )?(?:roles?|positions?)|(?:graduate|software engineering|data science) positions?|roles? with better pay)\b/, reject:/\b(?:cover letter|resignation|negotiate|interview (?:practice|prep|questions)|quit my job|salary negotiation)\b/,weight:12},
  'cv-review-ats-audit': {hit:/\b(?:cvs?|resumes?|ats|curriculum vitae)\b/,reject:/\b(?:cv stand for|coefficient of variation|computer vision|resume (?:playing|watching|download)|cover letter)\b/,weight:24},
  'cover-letter-from-evidence': {hit:/\bcover (?:letter|letters)\b/,weight:28},
  'holiday-finder': {hit:/\b(?:holidays?|vacations?|flights?|airfare|hotels?|accommodation|travel|trips?|weekend away|weekend in|fly in|fly to|week away|sunny break|beach break|all inclusive|getaways?|city breaks?)\b/,reject:/\b(?:cancel|refund|complaint|change (?:my |a |the )?(?:flight|hotel|travel) booking|flight status|airline compensation|insurance quote|lost luggage|visa application|apply for a visa)\b/,weight:15},
  'shopping-research-agent': {hit:/\b(?:shopping|shop|products?|deals?|discounts?|laptops?|headphones?|mobile phones?|smartphones?|washing machines?|televisions?|tvs?|tablets?|cameras?|fridges?|trainers|shoes|boots?|sofas?|cashmere|clothes|furniture|monitors?|chairs?|coats?|jackets?|watches?|earbuds?|speakers?|desks?|printers?|mattresses?|bicycles?|bikes?|coffee machines?|(?:robot )?vacuums?|vacuum cleaners?|(?:buy|purchase) (?:a|an|some|the))\b/,reject:/\b(?:sell|repair|install|troubleshoot|fix|mortgage|insurance|stocks?|shares?|bonds?|invest|refund|complaint)\b/,weight:15},
  'dinner-from-what-i-have':{hit:/\b(?:dinner|meals?|cook|cooking|leftovers?|ingredients|what to make for tea)\b/,weight:15},
  'clear-meeting-handoff':{hit:/\b(?:meeting notes|meeting minutes|call minutes|action items|meeting handoff|meeting recap|(?:minutes|notes) from (?:[a-z]+ ){0,3}meeting|summari[sz]e (?:my )?meeting|messy notes into actions)\b/,weight:15},
  'community-event-run-sheet':{hit:/\b(?:community event|volunteers?|fundrais(?:er|ing)|charity event|club event|event run sheet|fetes?|fairs?)\b/,weight:15},
  'study-mistake-clinic':{hit:/\b(?:homework|assignments?|exercises?|calculus|maths?|math|physics problem|chemistry problem|where i went wrong)\b/,reject:/\b(?:write my assignment|do my homework for me|exercise plan|workout|fitness)\b/,weight:15},
  'make-a-scene-turn':{hit:/\b(?:scenes?|novels?|fiction|stor(?:y|ies))\b/,weight:15},
  'build-one-shot-from-scratch':{hit:/\b(?:one shot|prompt library|(?:web app|app|website) (?:to|for) (?:manage|managing|store|storing|organise|organising) (?:my )?prompts)\b/,weight:15},
};
const spelling = new Map([['serach','search'],['reveiw','review'],['leter','letter'],['holidy','holiday'],['vacancys','vacancies'],['resumé','resume']]);
function normalQuery(query){
  return query.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N} ]+/gu,' ').split(/\s+/).map(word=>spelling.get(word)??word).join(' ').trim();
}

export function rankShots(query, shots) {
  const normalized=normalQuery(query);
  const terms = [...new Map(words(normalized).map(term => [term.key, term])).values()];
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
    const rule=Object.hasOwn(intents,shot.id)?intents[shot.id]:null;
    const intent=rule&&rule.hit.test(normalized)&&!rule.reject?.test(normalized)?rule.weight:0;
    return { shot, matches, score:score+intent, topical, intent, curated:!!rule };
  }).filter(result => {
    if(result.curated)return result.intent>0;
    const minimumCoverage = Math.min(terms.length, Math.max(2, Math.ceil(terms.length / 2)));
    // A clear task phrase in title/description is stronger evidence than generic
    // words appearing throughout a long prompt. Allow a partial match for verbose queries.
    return result.topical > 0 && result.score >= 2 && (result.matches.length >= minimumCoverage || (result.topical>=2&&result.score>=8));
  }).sort((a, b) => b.score - a.score || b.matches.length - a.matches.length);
  // Once a clear task match exists, suppress incidental mentions in much longer prompts.
  const best = results[0]?.score ?? 0;
  return best >= 10 ? results.filter(result=>result.score >= best * 0.45) : results;
}

// Promote at most one match on explicit discovery submission. Browsing and
// private/community searches retain their ordinary list and never duplicate cards.
export function splitSearchResults(results, promote) {
  return promote && results.length
    ? {recommended: results[0], remaining: results.slice(1)}
    : {recommended: null, remaining: results};
}
