import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizePilot} from '../scripts/pilot-results.mjs';
const arm=(task='A',extra={})=>({task,completion:'unaided',handoffSeconds:30,latencySeconds:20,corrections:0,points:5,criticalError:false,blocker:'none',...extra});
const row=(code='P001',extra={})=>({code,device:'mobile',order:'oneShot-first',oneShot:arm(),usualAI:arm('B'),preference:'oneShot',wouldReuse:'yes',repeatUse:'yes',...extra});
test('pilot summary uses all recruited participants for preference and repeat use',()=>{
 const missing=row('P002',{preference:'no-response',repeatUse:'no-response',oneShot:arm('B',{completion:'not-completed',handoffSeconds:null,points:null,criticalError:null,blocker:'handoff'})});
 const r=summarizePilot([row(),missing]);assert.deepEqual(r.repeatUse,{yes:1,total:2,rate:.5,noResponse:1});assert.equal(r.preference.rate,.5);assert.equal(r.oneShot.unaided.rate,.5);assert.equal(r.oneShot.handoffMeasured,1);assert.equal(r.oneShot.handoffMedianSeconds,30);assert.equal(r.targets.sampleAtLeast10,false);assert.equal(r.byTask.B.oneShot.participants,1);assert.doesNotMatch(JSON.stringify(r),/P001|P002/);
});
test('privacy and critical errors raise investigation even when targets look good',()=>{
 const r=summarizePilot([row('P001',{usualAI:arm('B',{criticalError:true}),oneShot:arm('A',{blocker:'privacy'})})]);assert.equal(r.targets.needsInvestigation,true);
 assert.equal(summarizePilot([]).targets.handoff,false);
});
test('reject personal fields, nonnumeric values and duplicates',()=>{
 for(const rows of [[row('Alice')],[row('P001',{email:'person@example.invalid'})],[row(),row()],[row('P001',{oneShot:arm('A',{handoffSeconds:-1})})],[row('P001',{oneShot:arm('A',{criticalError:null})})]])assert.throws(()=>summarizePilot(rows));
});
