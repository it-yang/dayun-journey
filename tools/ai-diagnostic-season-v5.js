'use strict';
// Reproducible 32-quarter read-only diagnostics integration test.
const G=require('../src/governance'),L=require('../src/league'),A=require('../src/advisors'),assert=require('node:assert/strict');
const config=structuredClone(require('../config/league.json'));
config.regionalMarketPolicy=structuredClone(require('../config/customer-market-policy.example.json'));
config.lineMarketPolicy=structuredClone(require('../config/guizhou-nine-network.example.json'));
config.dispatchPolicy={...require('../config/dispatch-policy.example.json'),driversPerTeam:66};config.initialVehicles.electric=6;config.gates.fastbus=1;config.customerAssetPolicy=structuredClone(require('../config/customer-commercial-policy.example.json'));config.organizationPolicy={minimumApprovals:6};
let {state:s,credentials:c}=G.create({config});const rows=[],seen=new Set();let fastbusServed=0,diagnostics=0,risks=0;
for(let p=1;p<=32;p++){
 for(const t of c.teams){const key=t.members[0].token;s=G.transition(s,key,{action:'propose',revision:s.teams[t.teamId].revision,reason:'AI诊断八年专项'});const hash=s.teams[t.teamId].proposal.hash;for(const m of t.members.slice(0,6))s=G.transition(s,m.token,{action:'vote',hash,approve:true});s=G.transition(s,key,{action:'submit',hash});}
 s=G.transition(s,c.host,{action:'settle',rev:s.rev});const h=s.league.history.at(-1);let count=0,fast=0;
 for(const t of c.teams){const d=A.analyze(s,t.members[0].token,'market').diagnostics,r=h.rows.find(r=>r.teamId===t.teamId);assert.equal(d.teamId,t.teamId);assert.equal(d.periodId,h.periodId);assert.equal(d.businesses.length,11);assert.equal(r.financialCloseAudit.status,'reconciled');for(const b of d.businesses){const x=r.byBusiness.find(x=>x.id===b.id);assert.equal(b.revenueWan,x.revenueWan);assert.equal(b.directCostWan,x.costWan);if(b.servedUnits>0)seen.add(b.id);if(b.id==='fastbus')fast+=b.servedUnits;}count+=d.lines.length;diagnostics++;risks+=d.risks.length;}
 for(const pool of h.pools)assert.equal(pool.gross,pool.served+pool.external+pool.unmet);fastbusServed+=fast;rows.push({period:p,periodId:h.periodId,diagnostics:8,lineEntries:count,fastbusServed:fast});
}
console.log(JSON.stringify({periods:s.league.period,diagnostics,risks,servedBusinessIds:[...seen],fastbusServed,cumulativeThrough:s.transactions.cumulativeBook.through,rows},null,2));
