'use strict';
const G=require('../src/governance'),L=require('../src/league'),S=require('../src/ai-simulation-v5'),a=require('node:assert/strict');
const c=structuredClone(require('../config/league.json'));c.regionalMarketPolicy=structuredClone(require('../config/customer-market-policy.example.json'));c.lineMarketPolicy=structuredClone(require('../config/guizhou-nine-network.example.json'));c.dispatchPolicy={...require('../config/dispatch-policy.example.json'),driversPerTeam:66};c.initialVehicles.electric=6;c.gates.fastbus=1;c.customerAssetPolicy=structuredClone(require('../config/customer-commercial-policy.example.json'));c.organizationPolicy={minimumApprovals:6};
let {state:s,credentials}=G.create({config:c});const samples=[];let fastbus=0;const covered=new Set();
for(let p=1;p<=32;p++){
 if([1,9,17,25,32].includes(p)){
  const hash=L.hash(s);for(const t of credentials.teams){const r=S.compare(s,t.members[0].token,{businessId:'fastbus',expectedPeriod:p,revision:s.teams[t.teamId].revision});a.ok(r.scenarios.every(x=>x.status==='simulated'&&Math.abs(x.balanceDifferenceWan)===0));samples.push({period:p,teamId:t.teamId,scenarios:r.scenarios});}a.equal(L.hash(s),hash);
 }
 for(const t of credentials.teams){const key=t.members[0].token;s=G.transition(s,key,{action:'propose',revision:s.teams[t.teamId].revision,reason:'八年推演抽样专项'});const h=s.teams[t.teamId].proposal.hash;for(const m of t.members.slice(0,6))s=G.transition(s,m.token,{action:'vote',hash:h,approve:true});s=G.transition(s,key,{action:'submit',hash:h});}
 s=G.transition(s,credentials.host,{action:'settle',rev:s.rev});for(const r of s.league.history.at(-1).rows){a.equal(Math.abs(r.statements.balanceSheet.balanceDifference),0);a.equal(r.financialCloseAudit.status,'reconciled');for(const b of r.byBusiness)if(b.servedUnits>0)covered.add(b.id);fastbus+=r.byBusiness.find(b=>b.id==='fastbus')?.servedUnits??0;}
}
a.throws(()=>S.compare(s,credentials.teams[0].members[0].token),/赛季已结束/);console.log(JSON.stringify({periods:s.league.period,sampledComparisons:samples.length,sampledScenarios:samples.length*4,covered:[...covered].sort(),fastbus,samples},null,2));
