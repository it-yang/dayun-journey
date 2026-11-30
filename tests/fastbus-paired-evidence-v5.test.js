'use strict';
const test=require('node:test'),a=require('node:assert/strict'),V=require('../src/fastbus-paired-evidence-v5');
const modes=['balanced','cost-leadership','service-differentiation','scale-expansion','innovation','focused','asset-light','adaptive-ai'],trial={strategy:'cost-leadership',routeId:'TEACH-LOCAL-35',price:18,weight:2,trips:4};
const ids=modes.map((_,i)=>'T'+(i+1));
function fixture(){
 function run(candidate){
  const metrics=(i,id)=>{const revenue=candidate&&id==='T2'?12:10;return {periodId:'Y1Q'+(i+1),servedUnits:100,capacityUnits:120,vehicleKm:200,revenueWan:revenue,directCostWan:6,energyCostWan:2,otherDirectCostWan:4,depreciationWan:1,contributionWan:revenue-7};};
  const records=[0,1].map(i=>({period:i+1,choices:ids.map((id,j)=>({teamId:id,mode:modes[j],chosen:modes[j]+(candidate&&id==='T2'&&i===0?':fastbus-teaching-trial':'')})),teams:ids.map(id=>{const m=metrics(i,id);return {teamId:id,closeStatus:'reconciled',businesses:[{id:'fastbus',servedUnits:m.servedUnits,revenueWan:m.revenueWan,contributionWan:m.contributionWan}]};})}));
  const fastbusDiagnostics=[0,1].map(i=>({period:i+1,teams:ids.map(id=>({teamId:id,metrics:metrics(i,id)}))}));
  const teams=ids.map((seat,j)=>{const m=metrics(0,seat);return {seat,strategy:modes[j],fastbusIncludedInNewBusiness:false,score:50,profitWan:3,cashWan:5,businesses:{fastbus:{servedUnits:200,revenueWan:m.revenueWan*2,contributionWan:m.contributionWan*2}}};});
  return {periods:2,modes:[...modes],records,fastbusDiagnostics,finalEvidence:{parameterHash:'p',scoringHash:'s',teams},...(candidate?{fastbusTrial:{...trial}}:{})};
 }
 return {control:run(false),candidate:run(true),modes,trial,periods:2};
}
test('AUD-22 paired evidence exposes actual marker periods and diagnostic deltas',()=>{const f=fixture(),before=JSON.stringify(f),r=V.review(f);a.equal(r.focalSeat,'T2');a.deepEqual(r.appliedPeriods,[1]);a.equal(r.appliedQuarterCount,1);a.equal(r.focalDelta.contributionWan,4);a.equal(r.diagnostics.candidate.T2.energyCostWan,4);a.equal(JSON.stringify(f),before);});
test('AUD-22 incomplete or duplicate quarter and team evidence is rejected',()=>{for(const edit of [f=>f.candidate.fastbusDiagnostics.pop(),f=>f.candidate.records[1].period=1,f=>f.candidate.fastbusDiagnostics[0].teams[1].teamId='T1',f=>f.candidate.records[0].teams[1].businesses=[]]){const f=fixture();edit(f);a.throws(()=>V.review(f));}});
test('AUD-22 wrong seat, control exposure, absent intervention and mismatched assignment are rejected',()=>{for(const edit of [f=>f.control.records[0].choices[1].chosen+=':fastbus-teaching-trial',f=>f.candidate.records[0].choices[0].chosen+=':fastbus-teaching-trial',f=>f.candidate.records[0].choices[1].chosen='cost-leadership',f=>f.candidate.records[0].choices[1].mode='balanced']){const f=fixture();edit(f);a.throws(()=>V.review(f));}});
test('AUD-22 quarter and final diagnostics cannot disagree with settled business amounts',()=>{for(const edit of [f=>f.candidate.fastbusDiagnostics[0].teams[1].metrics.revenueWan++,f=>f.candidate.fastbusDiagnostics[0].teams[1].metrics=null,f=>f.candidate.finalEvidence.teams[1].businesses.fastbus.contributionWan++,f=>f.candidate.finalEvidence.teams[1].fastbusIncludedInNewBusiness=true]){const f=fixture();edit(f);a.throws(()=>V.review(f));}});
test('AUD-22 frozen basis and trial metadata must agree',()=>{for(const edit of [f=>f.candidate.finalEvidence.scoringHash='changed',f=>f.candidate.finalEvidence.parameterHash='changed',f=>f.candidate.fastbusTrial.price=28]){const f=fixture();edit(f);a.throws(()=>V.review(f));}});
