'use strict';
const test=require('node:test'),a=require('node:assert/strict'),Q=require('../src/quarter-ai'),L=require('../src/league'),G=require('../src/governance'),A=require('../src/advisors'),S=require('../src/strategy-league'),F=require('../src/fairness-v5'),B=require('../tools/aud22-batch-run-v5');
const profile='unit-contribution-v2';
test('AUD22 unit contribution profile bounds, positive fastbus weight and no-data fallback',()=>{
 const w={fastbus:4,provincial_route:4,county_route:2,unknown:3,disabled:0},before=L.hash(w),prior={byBusiness:[{id:'fastbus',active:true,vehicles:2,revenueWan:10,costWan:12,depreciationWan:2},{id:'provincial_route',active:true,vehicles:4,revenueWan:100,costWan:40,depreciationWan:20},{id:'county_route',active:true,vehicles:1,revenueWan:100,costWan:0,depreciationWan:0}]};
 a.deepEqual(Q.contributionWeights(w,null),w);
 const x=Q.contributionWeights(w,prior);a.equal(x.fastbus,1);a.equal(x.unknown,3);a.equal(x.disabled,0);a.ok(x.county_route<=4&&x.county_route>=1.5);a.equal(L.hash(w),before);
 a.deepEqual(Q.contributionWeights(w,{byBusiness:[prior.byBusiness[0]]}),w);
});
test('AUD22 optional profile defaults unchanged and real AI proposal uses only own history, with actual approval boundary',()=>{
 const {config,snapshot}=B.identity(),candidate={...config,strategyDecisionProfile:profile};
 a.equal(config.strategyDecisionProfile,undefined);a.throws(()=>L.initial({...config,strategyDecisionProfile:'invalid-profile'},snapshot));
 let {state:s,credentials:c}=G.create({config:candidate,snapshot}),key=c.teams[0].members[0].token;
 const first=A.analyze(s,key,'bot','cost-leadership');a.deepEqual(first.plan,Q.build({...A.facts(s,G.authenticate(s,key)),strategyDecisionProfile:undefined},'cost-leadership').plan);
 for(const t of c.teams){const k=t.members[0].token;s=G.transition(s,k,{action:'propose',revision:s.teams[t.teamId].revision,reason:'unit contribution test'});const h=s.teams[t.teamId].proposal.hash;for(const m of t.members.slice(0,G.voteMinimum(s,s.teams[t.teamId])))s=G.transition(s,m.token,{action:'vote',hash:h,approve:true});s=G.transition(s,k,{action:'submit',hash:h});}
 s=G.transition(s,c.host,{action:'settle',rev:s.rev});
 const f=A.facts(s,G.authenticate(s,key)),plain={...f,strategyDecisionProfile:undefined},r=A.analyze(s,key,'bot','cost-leadership'),p=Q.build(plain,'cost-leadership').plan;
 a.deepEqual(r.plan,{...p,weights:Q.contributionWeights(p.weights,f.history.at(-1))});a.match(r.strategyTrace.decisionProfile,/unit-contribution-v2/);a.equal(r.strategyTrace.businesses.find(b=>b.id==='fastbus').weight,r.plan.weights.fastbus);
 for(const mode of F.ids.filter(x=>x!=='cost-leadership'))a.deepEqual(Q.build(f,mode).plan,Q.build(plain,mode).plan);
 const before=L.hash(s);s.teams.T2.draft.service=1.49;s.league.history.at(-1).rows[1].byBusiness[0].costWan+=9999;a.deepEqual(A.analyze(s,key,'bot','cost-leadership'),r);a.notEqual(L.hash(s),before);
 const leagueHash=L.hash(s.league),n=G.transition(s,key,{action:'acceptAIPlan',mode:r.proposal.mode,revision:r.proposal.revision,expectedPeriod:2,fingerprint:r.proposal.fingerprint});
 a.deepEqual(n.teams.T1.draft.weights,r.plan.weights);a.equal(n.teams.T1.proposal,null);a.equal(n.teams.T1.submitted,null);a.equal(L.hash(n.league),leagueHash);
});
test('AUD22 actual optional profile completes 32 quarters, preserves independent fastbus accounting and scoring',()=>{
 const {config,snapshot,plan}=B.identity(),run=plan.runs[176],modes=run.assignment.map(x=>x.strategy),candidate={...config,strategyDecisionProfile:profile};
 const opts={snapshot,periods:32,events:run.events,modes,captureFairness:true},x=S.run({...opts,config}),y=S.run({...opts,config:candidate});
 for(const z of [x,y]){a.equal(z.periods,32);a.equal(z.cumulativeThrough,32);for(const h of z.records){a.equal(h.teams.length,8);a.ok(h.teams.every(t=>t.closeStatus==='reconciled'));a.ok(h.pools.every(p=>p.gross===p.external+p.served+p.unmet));}for(const t of z.finalEvidence.teams){a.equal(t.fastbusIncludedInNewBusiness,false);a.equal(Object.keys(t.businesses).length,11);a.ok(Number.isFinite(t.businesses.fastbus.revenueWan));}}
 a.equal(x.finalEvidence.scoringHash,y.finalEvidence.scoringHash);a.notEqual(x.finalEvidence.parameterHash,y.finalEvidence.parameterHash);
 const focal=z=>z.finalEvidence.teams.find(t=>t.strategy==='cost-leadership');a.ok(focal(y).profitWan>focal(x).profitWan);a.ok(focal(y).businesses.fastbus.contributionWan>focal(x).businesses.fastbus.contributionWan);
 console.log('UNIT_PROFILE',JSON.stringify({control:focal(x),candidate:focal(y),scoringHash:y.finalEvidence.scoringHash,controlParameterHash:x.finalEvidence.parameterHash,candidateParameterHash:y.finalEvidence.parameterHash,periods:32}));
});
