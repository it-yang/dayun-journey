'use strict';
const test=require('node:test'),a=require('node:assert/strict'),F=require('../src/fairness-v5'),D=require('../tools/aud22-distinct-blocks');
const hashes={parameterHash:'a'.repeat(64),scoringHash:'b'.repeat(64),engineHash:'c'.repeat(64)},ids=[...F.core,'provincial_route','intercity_express','county_route','tourism_route','digital_mobility_platform'];
function fixture({seed=17,events={},rotations=[0,1,2,3,4,5,6,7],loss=false,dominant=false}={}){
 const plan=F.makePlan({years:5,scenarios:[{id:'fixture',events}],seeds:[seed],...hashes});
 const results=plan.runs.filter(r=>rotations.includes(r.rotation)).map(run=>({runId:run.id,...hashes,planHash:run.planHash,completedPeriods:20,teams:run.assignment.map(t=>({...t,score:dominant&&t.strategy==='service-differentiation'?90:80,profitWan:10,cashWan:100,status:'active',businesses:Object.fromEntries(ids.map(id=>[id,{revenueWan:10,contributionWan:id==='fastbus'&&loss?-2:2,servedUnits:100}])),ticketRevenueWan:60,newBusinessRevenueWan:50,revenueWan:110,fastbusIncludedInNewBusiness:false}))}));return {plan,results};
}
test('AUD-22 distinct-block diagnosis combines complementary rotations and deduplicates seed labels',()=>{const r=D.diagnose([fixture({rotations:[0,1,2,3]}),fixture({seed:43,rotations:[4,5,6,7]}),fixture()]);a.equal(r.counts.uniqueRuns,8);a.equal(r.reports.length,1);a.equal(r.reports[0].report.balancedRuns,8);a.equal(r.status,'SCREEN_PASS');});
test('AUD-22 dominant strategy and loss flags remain visible within each scenario',()=>{const r=D.diagnose([fixture(),fixture({events:{5:{demand:.85}},loss:true,dominant:true})]);a.equal(r.reports.length,2);a.equal(r.status,'REVIEW_REQUIRED');a.ok(r.reports[1].report.issues.includes('WIN_CONCENTRATION'));a.equal(r.reports[1].negativeFastbusStrategies.length,8);});
test('AUD-22 missing rotations never masquerade as complete; contradictory duplicate fails',()=>{a.equal(D.diagnose([fixture({rotations:[0,1]})]).status,'INCOMPLETE');a.throws(()=>D.diagnose([fixture(),fixture({seed:43,loss:true})]),/conflicting outcome/);});
test('AUD-22 entirely missing planned scenario cannot disappear behind a passing block',()=>{const r=D.diagnose([fixture(),fixture({events:{5:{demand:.5}},rotations:[]})]);a.equal(r.reports.length,2);a.equal(r.reports[1].completedRotations,0);a.equal(r.status,'INCOMPLETE');});
test('AUD-22 neutral events and omitted events share one diagnostic block across complementary rotations',()=>{const r=D.diagnose([fixture({rotations:[0,1,2,3]}),fixture({seed:43,events:{1:{demand:1,diesel:1},2:{}},rotations:[4,5,6,7]})]);a.equal(r.counts.uniqueRuns,8);a.equal(r.counts.completeRotationBlocks,1);a.equal(r.reports.length,1);a.equal(r.reports[0].completedRotations,8);a.equal(r.status,'SCREEN_PASS');});
test('AUD-22 zero demand and genuinely missing blocks remain distinct from neutral aliases',()=>{const r=D.diagnose([fixture(),fixture({events:{1:{demand:1}},rotations:[]}),fixture({events:{1:{demand:0}},rotations:[]})]);a.equal(r.reports.length,2);a.equal(r.reports[0].completedRotations,8);a.equal(r.reports[1].completedRotations,0);a.equal(r.status,'INCOMPLETE');});

test('AUD-22 neutral multipliers share one block and padded keys fail closed',()=>{
 const normal=fixture({events:{5:{demand:.85}}});
 const equivalent=fixture({seed:43,events:{3:{},5:{demand:.85,diesel:1}}});
 const distinct=fixture({events:{5:{demand:.85,diesel:1.1}}});
 const evidence=D.diagnose([normal,equivalent,distinct]);
 a.equal(evidence.counts.uniqueRuns,16);
 a.equal(evidence.counts.duplicates,8);
 a.equal(evidence.counts.completeRotationBlocks,2);
 a.equal(evidence.reports.length,2);
 a.deepEqual(evidence.reports[0].settings.events,{5:{demand:.85}});
 a.throws(()=>D.diagnose([fixture({events:{'05':{demand:.5}}})]),/noncanonical event quarter/);
});
