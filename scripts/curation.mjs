import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

// Offline review only. This script cannot modify the site or publish a Shot.
export const criteria = Object.freeze({ correctness: 30, usefulness: 25, constraintHandling: 20, uncertainty: 15, clarity: 10 });
export const gates = Object.freeze({ minimumScore: 75, minimumGain: 10, minimumCases: 3 });
const hasText = value => typeof value === 'string' && value.trim().length > 0;
const validScores = scores => scores && Object.keys(criteria).every(key => Number.isInteger(scores[key]) && scores[key] >= 0 && scores[key] <= 5);
const weighted = scores => Object.entries(criteria).reduce((sum, [key, weight]) => sum + scores[key] * weight / 5, 0);
const canonical = candidate => JSON.stringify([candidate.id, candidate.title, candidate.description, candidate.category, candidate.content]);
export const fingerprint = candidate => createHash('sha256').update(canonical(candidate)).digest('hex');

export function inspect(record) {
  const c = record?.candidate;
  if (!c || !['id','title','description','category','content'].every(key => hasText(c[key])) ||
      !/^[a-z0-9-]+$/.test(c.id) || c.title.length > 100 || c.content.length < 100) {
    throw new Error('Invalid candidate metadata or prompt.');
  }
  const digest = fingerprint(c);
  const problems = [];
  const cases = record.cases;
  if (!hasText(record.provenance) || !hasText(record.rightsReview)) problems.push('Document provenance and reuse rights.');
  if (record.safetyReview !== 'pass' || record.privacyReview !== 'pass') problems.push('Safety and privacy reviews must pass.');
  let candidateScore = null, baselineScore = null;
  if (!Array.isArray(cases) || cases.length < gates.minimumCases ||
      new Set(cases.map(item => item?.id)).size !== cases.length ||
      !cases.every(item => item && ['id','input','model','baselinePrompt','baselineOutput','candidateOutput','evidence'].every(key => hasText(item[key])) &&
      item.candidateHash === digest && validScores(item.baselineScores) && validScores(item.candidateScores) &&
      typeof item.criticalFailure === 'boolean')) {
    problems.push('At least three distinct, recorded paired cases with the same candidate version are required.');
  } else {
    if (cases.some(item => item.criticalFailure)) problems.push('A critical evaluation failure blocks approval.');
    candidateScore = cases.reduce((sum, item) => sum + weighted(item.candidateScores), 0) / cases.length;
    baselineScore = cases.reduce((sum, item) => sum + weighted(item.baselineScores), 0) / cases.length;
    if (candidateScore < gates.minimumScore) problems.push('Candidate score is below the proposed quality floor.');
    if (candidateScore - baselineScore < gates.minimumGain) problems.push('Improvement over the simple baseline is too small.');
  }
  const ready = problems.length === 0;
  const approved = ready && record.approval?.decision === 'approve' && record.approval?.candidateHash === digest &&
    hasText(record.approval?.reviewer) && hasText(record.approval?.date);
  return { digest, candidateScore, baselineScore, ready, approved, problems };
}

export function exportCandidate(record) {
  if (!inspect(record).approved) throw new Error('Candidate is not eligible and explicitly approved for this version.');
  const { id, title, description, category, content } = record.candidate;
  return { id, title, description, category, content };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [command, file] = process.argv.slice(2);
    if (!file || !['inspect','export'].includes(command)) throw new Error('Usage: node scripts/curation.mjs inspect|export /path/to/private-candidate.json');
    const record = JSON.parse(await readFile(file, 'utf8'));
    console.log(JSON.stringify(command === 'inspect' ? inspect(record) : exportCandidate(record), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
