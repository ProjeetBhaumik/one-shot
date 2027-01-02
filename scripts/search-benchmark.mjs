import {pathToFileURL} from 'node:url';
import {rankShots} from '../retrieval.js';
import {starterShots} from '../starter-shots.js';
import {firstShot} from '../seed.js';
const J='job-search-agent', C='cv-review-ats-audit', H='holiday-finder', S='shopping-research-agent', L='cover-letter-from-evidence', D='dinner-from-what-i-have', M='clear-meeting-handoff', T='study-mistake-clinic', E='community-event-run-sheet', W='make-a-scene-turn', B='build-one-shot-from-scratch';
// Synthetic task requests, not real user searches. Null means the current library has no suitable workflow.
export const cases=[
 ['I need a new laptop for uni',S],['cheap weekend in Barcelona',H],['where should we go for a weekend away',H],
 ['find me a graduate software engineering position',J],['I got rejected from jobs and want to fix my resume',C],['proofread my CV',C],
 ['how do I make my cover letter less generic',L],['what can I cook with chicken and rice',D],['make a plan for a charity fundraiser',E],
 ['turn messy notes into action items',M],['how do I debug my homework solution',T],['my novel has stalled',W],
 ['build a website for my business',null],['help me find an apartment to rent',null],['compare mortgage rates',null],
 ['how do I invest my savings',null],['learn guitar',null],['how do I sleep better',null],
 ['shopping laptop',S],['flights to Rome',H],['job serach',J],['cv reveiw',C],
 ['holiday package',H],['compare mobile phones',S],['interview practice',null],['cover leter',L],
 ['what is the weather like',null],['plan my family holiday',H],['write a letter to the council',null],
 ['can you help me find a role with better pay',J],['price check a washing machine',S],['best value headphones under £100',S],
 ['tailor my resume to a software vacancy',C],['check if my résumé is ATS friendly',C],['help find internships',J],
 ['what roles are hiring near me',J],['all inclusive trips for two in July',H],['find a hotel for a long weekend',H],
 ['turn call minutes into a recap',M],['give me a hint on my calculus assignment',T],['how to plan a volunteer fundraiser',E],
 ['my story needs a better turning point',W],['what to make for tea with leftovers',D],
 ['create a web app for storing prompts',B],['draft a job application cover letter using my CV',L],
 ['sell my old laptop',null],['install Linux on a laptop',null],['what does CV stand for in statistics',null],
 ['cancel a hotel reservation',null],['find a cheap car insurance quote',null],['write a resignation letter for my job',null],
 ['how to negotiate a salary after an offer',null],['should I buy stocks or bonds',null],['compare stocks and shares',null],
 ['shopping deals',S],['summarise meeting notes',M],['fix a stalled scene',W],['find a vacation with airfare',H],
];
// Second cohort, initially held out, now retained as regression cases after fixes.
export const holdoutCases=[
 ['what are the best headphones for commuting',S],['find affordable hiking boots',S],['I want to compare robot vacuum prices',S],['find a sofa for my flat',S],
 ['weekend city breaks from Leeds',H],['somewhere hot to fly in February',H],['compare package holidays to Crete',H],['find accommodation for three nights',H],
 ['find new employment opportunities in insurance',J],['find London graduate schemes',J],['jobs for experienced marketing managers',J],['search for an apprenticeship',J],
 ['check my resume against the job description',C],['improve the wording on my CV',C],['make my cover letter sound more human',L],
 ['recipe ideas for leftover pasta',D],['turn meeting minutes into tasks',M],['explain my mistake on a maths exercise',T],
 ['organise a club event with volunteers',E],['make the middle of my novel more interesting',W],['create an app to manage my prompts',B],
 ['review my tenancy agreement',null],['write a wedding speech',null],['find a good mortgage lender',null],['buy a bond for retirement',null],
 ['how can I fix my broken headphones','device-troubleshooting-triage'],['how do I change my flight booking',null],['how to get a driving licence',null],['learn Python basics',null],['convert a PDF to Word',null],
];
export function evaluateSearch(rank=rankShots,cohort=cases){
  const all=[firstShot,...starterShots];
  const rows=cohort.map(([query,expected])=>({query,expected,actual:rank(query,all)[0]?.shot.id??null}));
  const supported=rows.filter(x=>x.expected!==null),unsupported=rows.filter(x=>x.expected===null);
  return {total:rows.length,correct:rows.filter(x=>x.actual===x.expected).length,supportedCorrect:supported.filter(x=>x.actual===x.expected).length,supported:supported.length,unsupportedCorrect:unsupported.filter(x=>x.actual===null).length,unsupported:unsupported.length,failures:rows.filter(x=>x.actual!==x.expected)};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify({development:evaluateSearch(),holdout:evaluateSearch(rankShots,holdoutCases)},null,2));
