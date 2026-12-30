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

// A complete-input trial can establish non-inferiority, not superiority. For
// guided intake workflows, a prospectively defined, separate incomplete-input
// cohort must still clear the original improvement gate. Keep both cohorts.
export function inspectHoldout(record, prior) {
  const result = inspect(record);
  const earlier = inspect(prior);
  const problems = [...result.problems];
  if (typeof record.protocol !== 'string' || !record.protocol.trim()) problems.push('Record the prospective holdout protocol.');
  if (result.digest !== earlier.digest) problems.push('Candidate versions differ.');
  if (earlier.problems.some(problem => problem !== 'Improvement over the simple baseline is too small.') ||
      earlier.candidateScore === null || earlier.candidateScore < 90 ||
      earlier.candidateScore - earlier.baselineScore < -2) {
    problems.push('Complete-input cohort did not establish high quality and non-inferiority.');
  }
  const previousIds = new Set((prior.cases ?? []).map(item=>item.id));
  const previousInputs = new Set((prior.cases ?? []).map(item=>item.input));
  if ((record.cases ?? []).some(item=>previousIds.has(item.id)||previousInputs.has(item.input))) {
    problems.push('Holdout cases must be distinct from the complete-input cohort.');
  }
  const ready = problems.length === 0;
  return {...result, earlierCandidateScore:earlier.candidateScore, earlierBaselineScore:earlier.baselineScore,
    ready, approved:ready && result.approved, problems};
}

export function exportHoldout(record, prior) {
  if (!inspectHoldout(record,prior).approved) throw new Error('Holdout release requirements have not been met.');
  return exportCandidate(record);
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
