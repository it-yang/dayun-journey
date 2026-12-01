'use strict';
const test=require('node:test'),a=require('node:assert/strict'),G=require('../src/governance'),A=require('../src/advisors'),L=require('../src/league'),Q=require('../src/quarter-ai'),U=require('../src/unit-contribution-v5');
test('AUD22 unit contribution preserves zero, unknown and positive fastbus weights; no source mutation',()=>{
 const w={fastbus:4,provincial_route:4,unobserved:2,disabled:0},h={byBusiness:[{id:'fastbus',active:true,vehicles:2,revenueWan:10,costWan:12,depreciationWan:2},{id:'provincial_route',active:true,vehicles:4,revenueWan:100,costWan:40,depreciationWan:20}]},before=L.hash({w,h});
 a.deepEqual(U.contributionWeights(w,null),w);
 a.deepEqual(U.contributionWeights(w,h),{fastbus:1,provincial_route:4,unobserved:2,disabled:0});
 a.deepEqual(U.contributionWeights(w,{byBusiness:[h.byBusiness[0]]}),w);
 a.equal(L.hash({w,h}),before);
});
test('AUD22 optional config accepts only explicit profile and default remains unchanged',()=>{
 const c=structuredClone(require('../config/league.json'));a.equal(c.strategyDecisionProfile,undefined);
 a.doesNotThrow(()=>L.initial({...c,strategyDecisionProfile:'unit-contribution-v2'}));a.throws(()=>L.initial({...c,strategyDecisionProfile:'unverified'}));
});
test('AUD22 real governance AI proposals apply optional weight only, keep other strategies and price/service unchanged',()=>{
 const cfg=structuredClone(require('../config/league.json'));cfg.years=5;cfg.gates.fastbus=1;cfg.strategyDecisionProfile='unit-contribution-v2';
 let {state:s,credentials:c}=G.create({config:cfg});const key=c.teams[0].members[0].token;
 for(let p=1;p<=4;p++){
  for(const t of c.teams){const k=t.members[0].token,r=A.analyze(s,k,'bot','cost-leadership');
   const facts=A.facts(s,{teamId:t.teamId}),base=Q.build({...facts,strategyDecisionProfile:undefined},'cost-leadership').plan,expected=U.contributionWeights(base.weights,facts.history.at(-1));
   a.deepEqual(r.plan,{...base,weights:expected});a.equal(r.strategyTrace.businesses.find(b=>b.id==='fastbus').weight,expected.fastbus);a.match(r.strategyTrace.decisionProfile,/unit-contribution-v2/);
   for(const m of Q.STRATEGIES.filter(x=>x.id!=='cost-leadership'))a.deepEqual(Q.build(facts,m.id),Q.build({...facts,strategyDecisionProfile:undefined},m.id));
   s=G.transition(s,k,{action:'acceptAIPlan',mode:r.proposal.mode,revision:r.proposal.revision,expectedPeriod:p,fingerprint:r.proposal.fingerprint});
   a.deepEqual(s.teams[t.teamId].draft.weights,r.plan.weights);
   s=G.transition(s,k,{action:'propose',revision:s.teams[t.teamId].revision,reason:'unit contribution acceptance'});const hash=s.teams[t.teamId].proposal.hash;
   for(const m of t.members.slice(0,G.voteMinimum(s,s.teams[t.teamId])))s=G.transition(s,m.token,{action:'vote',hash,approve:true});s=G.transition(s,k,{action:'submit',hash});
  }
  s=G.transition(s,c.host,{action:'settle',rev:s.rev});const h=s.league.history.at(-1);
  a.equal(h.rows.length,8);a.ok(h.rows.every(x=>x.financialCloseAudit.status==='reconciled'));a.ok(h.pools.every(x=>x.gross===x.external+x.served+x.unmet));
 }
 a.equal(s.league.period,4);a.equal(s.transactions.cumulativeBook.through,4);a.ok(s.league.history.some(h=>h.rows.some(x=>x.byBusiness.find(b=>b.id==='fastbus')?.servedUnits>0)));
});
