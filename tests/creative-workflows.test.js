import test from 'node:test';
import assert from 'node:assert/strict';
import { starterShots } from '../starter-shots.js';
import { workflowFields,workflowExample,workflowExampleRows } from '../shot-workflows.js';
import { rankShots } from '../retrieval.js';
const examples = [["oral-history-interview",["Capture a relative’s stories before they are forgotten","Prepare a family oral history interview","Record family stories with consent"]],["check-a-claim-before-sharing",["Check whether a claim is worth believing or sharing","Fact check a viral claim","Verify a claim before forwarding it"]],["garden-from-site-conditions",["Plan a garden that suits my actual space","Plan a balcony garden with limited sunlight","Choose plants for my garden"]],["instruction-manual-test",["Turn a task I know into instructions someone else can follow","Write a runbook for a colleague","Make step by step handover instructions"]],["gift-intent-planner",["Find a thoughtful gift that isn’t just another product","Find a meaningful gift on a budget","Creative birthday gift ideas"]],["quote-scope-audit",["Compare builders’ quotes","Compare home repair estimates","Check contractor quote omissions"]],["spreadsheet-error-detective",["Find errors in my spreadsheet","Check Excel formulas and duplicate rows","Audit a spreadsheet total"]],["adaptive-study-coach",["Diagnose what I need to revise for an exam","Build an adaptive exam revision plan","Quiz my weak topics"]],["household-bill-review",["Find ways to reduce my household bills","Reduce broadband and subscription costs","Compare recurring bill savings"]],["family-photo-archive-plan",["Turn old family photos into an organised archive","Organise and catalogue old photos","Preserve family memories and photos"]],["paperwork-deadline-map",["Make sense of a confusing pile of paperwork","Organise documents and deadlines","Make sense of these notices"]]];
test('creative workflows have unique IDs, guided intake, examples and searchable intent',()=>{
  assert.equal(new Set(starterShots.map(s=>s.id)).size,starterShots.length);
  for(const [id,queries] of examples){
    const shot=starterShots.find(s=>s.id===id);
    assert.ok(shot?.content.length>600,id);
    assert.ok(workflowFields(id).length>=3,id);
    assert.ok(workflowExample(id),id);
    assert.ok(workflowExampleRows(id).length>=2,id);
    for(const query of queries) assert.equal(rankShots(query,starterShots)[0]?.shot.id,id,query);
  }
});
