'use strict';
const test=require('node:test'),a=require('node:assert/strict'),G=require('../src/governance'),L=require('../src/league'),QT=require('../src/quarterly-transactions'),P=require('../src/innovation-pilot-v5');
const config=()=>({...structuredClone(require('../config/league.json')),innovationPilotPolicy:structuredClone(require('../config/innovation-pilot-policy.example.json'))});
const proposal={hypothesis:'独立寄存服务，不含车票',priceYuan:10,capacity:1000};
const edit=(s,key,q=proposal)=>G.transition(s,key,{action:'setInnovationProposal',expectedPeriod:s.league.period+1,revision:s.teams.T1.revision,confirm:true,proposal:q});
function advance(s,c){for(const t of c.teams){const k=t.members[0].token;s=G.transition(s,k,{action:'propose',revision:s.teams[t.teamId].revision,reason:'创新经营验收'});const hash=s.teams[t.teamId].proposal.hash;for(const m of t.members.slice(0,5))s=G.transition(s,m.token,{action:'vote',hash,approve:true});s=G.transition(s,k,{action:'submit',hash});}return G.transition(s,c.host,{action:'settle',rev:s.rev});}
test('AUD-03 official: optional frozen policy, CEO authority, revision, explicit confirmation and crisis',()=>{
 let {state:s,credentials:c}=G.create({config:config()});const k=c.teams[0].members[0].token,hr=c.teams[0].members.find(x=>x.role==='HR').token,before=L.hash(s);
 a.throws(()=>edit(s,hr),/CEO/);a.throws(()=>edit(s,c.host));a.throws(()=>edit(s,k,{...proposal,priceYuan:99}));a.throws(()=>G.transition(s,k,{action:'setInnovationProposal',expectedPeriod:1,revision:1,confirm:true,proposal}),/版本/);a.throws(()=>G.transition(s,k,{action:'setInnovationProposal',expectedPeriod:1,revision:0,confirm:false,proposal}));a.equal(L.hash(s),before);
 const off=G.create();a.throws(()=>edit(off.state,off.credentials.teams[0].members[0].token),/未启用/);const crisis=structuredClone(s);crisis.league.teams[0].crisisPhase='protected';a.throws(()=>edit(crisis,k),/危机/);
 s=edit(s,k);a.deepEqual(s.teams.T1.draft.innovationProposal,proposal);a.equal(G.view(s,c.teams[1].members[0].token).team.draft.innovationProposal,undefined);s=edit(s,k,null);a.equal(s.teams.T1.draft.innovationProposal,undefined);
});
test('AUD-03 official: eight-team approvals, same quarter statements/ledger, independent fastbus and reset',()=>{
 let {state:s,credentials:c}=G.create({config:config()});const k=c.teams[0].members[0].token,base=QT.settle(s.transactions,s.league,Object.values(s.teams).map(t=>t.draft),{}).league.history[0].rows[0];
 s=edit(s,k);a.throws(()=>G.transition(s,c.host,{action:'settle',rev:s.rev}),/审批/);s=advance(s,c);const h=s.league.history[0],r=h.rows[0],v=r.innovationPilot;
 a.equal(v.servedUnits,1000);a.equal(v.revenueYuan,10000);a.equal(v.costYuan,4500);a.equal(v.contributionYuan,5500);
 a.equal(h.innovationMarket.served+h.innovationMarket.unmet,h.innovationMarket.demand);a.equal(r.financialCloseAudit.status,'reconciled');a.equal(r.operatingJournalSummary.reconciled,true);
 a.equal(Math.round((r.statements.incomeStatement.revenue-base.statements.incomeStatement.revenue)*100),100);a.equal(Math.round((r.statements.incomeStatement.directCost-base.statements.incomeStatement.directCost)*100),45);a.deepEqual(r.byBusiness,base.byBusiness);a.equal(r.byBusiness.length,11);
 a.equal(r.managementMetrics.businessCapitalReturn.rows.filter(x=>x.id===v.marketId).length,1);a.ok(Math.abs(r.gmv-r.supplier-r.statements.incomeStatement.revenue)<=.011);
 a.equal(s.teams.T1.draft.innovationProposal,undefined);a.deepEqual(s.reviews[0].decisions.find(x=>x.teamId==='T1').plan.innovationProposal,proposal);a.ok(h.rows.slice(1).every(x=>x.innovationPilot.revenueYuan===0));
});
test('AUD-03 official: budget and disabled-policy direct engine cannot bypass approval boundaries',()=>{
 const off=L.initial(),plans=L.plans(off,1);plans[0].innovationProposal=proposal;a.throws(()=>L.runQuarter(off,plans),/未启用/);
 const on=L.initial(config()),p=L.plans(on,1);p[0].innovationProposal=proposal;p[0].buy.diesel=20;const limited=structuredClone(on);limited.teams[0].balance.cash=.1;a.throws(()=>L.runQuarter(limited,p),/预算/);
 a.equal(P.budgetWan(config().innovationPilotPolicy,proposal,1),.45);a.throws(()=>P.budgetWan(config().innovationPilotPolicy,proposal,.44),/预算/);
 const bad=structuredClone(config());bad.innovationPilotPolicy.marketId='fastbus';a.throws(()=>L.initial(bad));
});
test('AUD-03 official: zero demand costs remain, next quarter no automatic commitment',()=>{
 let {state:s,credentials:c}=G.create({config:config()});s=G.transition(s,c.host,{action:'event',rev:s.rev,expectedPeriod:1,event:{demand:0}});s=edit(s,c.teams[0].members[0].token);s=advance(s,c);const r=s.league.history[0].rows[0];a.equal(r.innovationPilot.revenueYuan,0);a.equal(r.innovationPilot.costYuan,1500);a.equal(r.innovationPilot.contributionYuan,-1500);a.equal(r.financialCloseAudit.status,'reconciled');a.equal(s.teams.T1.draft.innovationProposal,undefined);
});
