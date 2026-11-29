'use strict';
const test=require('node:test'),a=require('node:assert/strict'),G=require('../src/governance'),L=require('../src/league'),P=require('../src/innovation-pilot-v5');
const policy=require('../config/innovation-retention-policy.example.json'),v1=require('../config/innovation-pilot-policy.example.json');
const proposal={hypothesis:'独立行李寄存',priceYuan:10,capacity:1000};
const offers=()=>Array.from({length:8},(_,i)=>({teamId:'T'+(i+1),cashBudgetYuan:20000,proposal:i<2?{...proposal}:null}));
test('AUD-03 retention: shared demand, capacity, prior evidence and deterministic rotation',()=>{
 const cfg={...policy,quarterDemand:100,retentionRatePct:100},o=offers(),prior={T1:1000,T2:1000},before=L.hash({cfg,o,prior});
 const r=P.evaluate(cfg,o,{period:2,priorServed:prior});a.equal(r.served,100);a.equal(r.unmet,0);a.equal(r.rows.reduce((n,x)=>n+x.repeatServedUnits,0),100);a.ok(r.rows.every(x=>x.servedUnits===x.repeatServedUnits+x.competitiveServedUnits&&x.servedUnits<=x.capacity));a.deepEqual(P.evaluate(cfg,[...o].reverse(),{period:2,priorServed:prior}),r);a.equal(L.hash({cfg,o,prior}),before);
 const zero=P.evaluate(cfg,o,{period:2,priorServed:prior,demandMultiplier:0});a.equal(zero.served,0);a.equal(zero.rows[0].costYuan,1500);
 a.throws(()=>P.evaluate({...cfg,retentionRatePct:101},o));a.throws(()=>P.evaluate(cfg,o,{priorServed:{T1:-1}}));a.throws(()=>P.evaluate(cfg,o,{priorServed:{T9:10}}));
});
test('AUD-03 retention: no automatic commitment, previous quarter only, v1 unchanged',()=>{
 const o=offers();o[0].proposal=null;
 const r=P.evaluate(policy,o,{period:2,priorServed:{T1:1000,T2:1000}});a.equal(r.rows[0].repeatEligibleUnits,0);a.equal(r.rows[0].servedUnits,0);a.equal(r.rows[0].costYuan,0);a.equal(r.rows[1].repeatEligibleUnits,300);
 const old=P.evaluate(v1,o,{period:2,priorServed:{T2:1000}});a.deepEqual(old,P.evaluate(v1,o,{period:2}));a.equal(old.rows[1].repeatServedUnits,undefined);
});
function advance(s,c,participate){if(participate){const k=c.teams[0].members[0].token;s=G.transition(s,k,{action:'setInnovationProposal',expectedPeriod:s.league.period+1,revision:s.teams.T1.revision,confirm:true,proposal});}
 for(const t of c.teams){const k=t.members[0].token;s=G.transition(s,k,{action:'propose',revision:s.teams[t.teamId].revision,reason:'复购教学验证'});const hash=s.teams[t.teamId].proposal.hash;for(const m of t.members.slice(0,G.voteMinimum(s,s.teams[t.teamId])))s=G.transition(s,m.token,{action:'vote',hash,approve:true});s=G.transition(s,k,{action:'submit',hash});}
 return G.transition(s,c.host,{action:'settle',rev:s.rev});
}
test('AUD-03 retention: four real quarters, no second booking, independent fastbus and approved renewal',()=>{
 const config={...structuredClone(require('../config/league.json')),innovationPilotPolicy:policy};let {state:s,credentials:c}=G.create({config});const key=c.teams[0].members[0].token;for(const active of [true,true,false,true]){s=advance(s,c,active);const h=s.league.history.at(-1),r=h.rows[0],v=r.innovationPilot;a.equal(h.innovationMarket.served+h.innovationMarket.unmet,h.innovationMarket.demand);a.equal(v.servedUnits,v.repeatServedUnits+v.competitiveServedUnits);a.equal(v.revenueYuan,v.servedUnits*10);a.equal(v.costYuan,active?4500:0);a.equal(r.financialCloseAudit.status,'reconciled');a.equal(r.byBusiness.filter(b=>b.id==='fastbus').length,1);a.equal(r.byBusiness.length,11);a.ok(Math.abs(r.gmv-r.supplier-r.statements.incomeStatement.revenue)<=.011);a.equal(s.teams.T1.draft.innovationProposal,undefined);a.equal(G.view(s,c.teams[1].members[0].token).team.history.at(-1).row.innovationPilot.repeatServedUnits,0);}
 a.deepEqual(s.league.history.map(h=>h.rows[0].innovationPilot.repeatServedUnits),[0,300,0,0]);a.equal(G.view(s,key).team.history.at(-1).row.innovationPilot.priorServedUnits,0);
});
