'use strict';
const test=require('node:test'),a=require('node:assert/strict'),S=require('../src/strategy-league'),G=require('../src/governance'),A=require('../src/advisors'),L=require('../src/league');
test('eight strategies through actual governance and shared market for six core businesses',()=>{const r=S.run({periods:32,events:{5:{demand:.85,diesel:1.2}}});a.equal(r.periods,32);a.equal(r.cumulativeThrough,32);a.equal(new Set(r.modes).size,8);const seen=new Set();for(const h of r.records){a.equal(h.teams.length,8);for(const p of h.pools)a.equal(p.served+p.external+p.unmet,p.gross);for(const t of h.teams){a.equal(t.closeStatus,'reconciled');for(const b of t.businesses)if(b.servedUnits>0)seen.add(b.id);}}a.equal(seen.size,6);a.ok(r.records.some(h=>new Set(h.teams.map(t=>t.profitWan)).size>1));});
test('own settled team review is evidence not a score; rival data private',()=>{let {state:s,credentials:c}=G.create();s.league=L.runQuarter(s.league,L.plans(s.league,1),{});const k=c.teams[0].members[0].token,h=L.hash(s),r=A.analyze(s,k,'review');a.equal(L.hash(s),h);a.equal(r.learning.teamReview.questions.length,6);a.equal(r.learning.teamReview.businesses.length,6);a.equal(r.learning.teamReview.approval.available,false);s.teams.T2.reflections.push({period:1,text:'private'});a.deepEqual(A.analyze(s,k,'review'),r);});
test('unchanged focal team responds to seven rivals competing under constrained demand',()=>{const opts={periods:1,events:{1:{demand:.2}}};const x=S.run({...opts,modes:['balanced',...Array(7).fill('cost-leadership')]}),y=S.run({...opts,modes:['balanced',...Array(7).fill('service-differentiation')]});const u=x.records[0],v=y.records[0];a.equal(u.choices[0].planHash,v.choices[0].planHash);a.notEqual(u.teams[0].profitWan,v.teams[0].profitWan);a.notDeepEqual(u.teams[0].marketShares,v.teams[0].marketShares);for(const h of [u,v])for(const p of h.pools)a.equal(h.teams.reduce((n,t)=>n+t.marketShares.find(m=>m.poolId===p.poolId).units,0),p.served);});
test('AI advisor remains available for read-only review after final quarter',()=>{const {state:s,credentials:c}=G.create();s.league.period=s.league.config.years*4;const r=A.analyze(s,c.teams[0].members[0].token,'bot');a.equal(r.plan,null);a.equal(r.proposal,null);a.ok(r.items.some(x=>x.title==='赛季已结束'));});


test('AUD-22 opt-in fastbus teaching decision uses actual governance and does not change control defaults',()=>{
 const P=require('../tools/calibration-rc8'),R=require('../tools/fastbus-paired-trial-v5'),F=require('../src/fairness-v5');
 const config=P.localConfig(),before=L.hash(config),opts={config,periods:1,modes:F.ids,captureFastbusDiagnostics:true};
 const x=S.run(opts),y=S.run({...opts,fastbusTrial:R.trial});
 a.equal(L.hash(config),before);a.equal(x.fastbusTrial,undefined);a.deepEqual(y.fastbusTrial,R.trial);
 a.equal(y.records[0].choices.filter(c=>c.chosen.endsWith(':fastbus-teaching-trial')).length,1);
 a.equal(y.records[0].choices.find(c=>c.mode==='cost-leadership').chosen,'cost-leadership:fastbus-teaching-trial');
 for(const z of [x,y])for(const h of z.records){a.ok(h.pools.every(p=>p.gross===p.external+p.served+p.unmet));a.ok(h.teams.every(t=>t.closeStatus==='reconciled'));}
 a.throws(()=>S.run({...opts,fastbusTrial:{...R.trial,price:29}}),/invalid fastbus teaching trial/);
});


test('AUD22 isolated adaptive service trial uses own reconciled positive quarter and cash budget, only changes service',()=>{
 const f={mode:'adaptive-ai',chosen:'focused',teamId:'T8',periodId:'Y1Q1',previous:{teamId:'T8',financialCloseAudit:{periodId:'Y1Q1',status:'reconciled'},statements:{incomeStatement:{netProfit:600},cashFlow:{operatingCashFlow:600}}},balance:{cash:2000,debt:100},config:{creditLimitWan:1000,customerAssetPolicy:{commercial:{serviceCostWan:480,maxMarketingWan:50}}},draft:{service:1,marketingExtraWan:12.5,weights:{fastbus:5},prices:{fastbus:18},buy:{diesel:0,gasoline:0,electric:0}},event:{demand:1}};
 const before=JSON.stringify(f);a.deepEqual(S.adaptiveServicePatch(f),{service:1.1});a.equal(JSON.stringify(f),before);
 for(const x of [{mode:'balanced'},{chosen:'asset-light'},{chosen:'service-differentiation'},{previous:null},{periodId:'Y1Q2'},{previous:{...f.previous,teamId:'T1'}},{previous:{...f.previous,financialCloseAudit:{periodId:'Y1Q1',status:'review_required'}}},{previous:{...f.previous,statements:{...f.previous.statements,cashFlow:{operatingCashFlow:100}}}},{event:{demand:.7}},{balance:{cash:520,debt:100}},{balance:{cash:2000,debt:950}},{draft:{...f.draft,service:1.15}},{draft:{...f.draft,buy:{diesel:1}}},{draft:{...f.draft,aiInvestment:1}},{draft:{...f.draft,marketingExtraWan:51}},{config:{creditLimitWan:1000}}]){
  a.equal(S.adaptiveServicePatch({...f,...x}),null);
 }
 a.equal(JSON.stringify(f),before);
});
test('AUD22 opt-in adaptive service trial preserves first quarter and normal governance',()=>{
 const P=require('../tools/calibration-rc8'),F=require('../src/fairness-v5'),config=P.strategyConfig('cost-pressure'),before=L.hash(config),opts={config,periods:1,modes:F.ids};
 const control=S.run(opts),trial=S.run({...opts,adaptiveServiceTrial:true});
 a.equal(L.hash(config),before);a.equal(control.adaptiveServiceTrial,undefined);a.equal(trial.adaptiveServiceAppliedQuarters,0);
 a.deepEqual(trial.records[0].choices.map(c=>c.planHash),control.records[0].choices.map(c=>c.planHash));
 a.deepEqual(trial.records[0].teams,control.records[0].teams);a.deepEqual(trial.records[0].pools,control.records[0].pools);
 a.equal(trial.cumulativeThrough,1);a.ok(trial.records[0].teams.every(t=>t.closeStatus==='reconciled'));
 a.throws(()=>S.run({...opts,adaptiveServiceTrial:true,fastbusTrial:{}}),/adaptive service trial/);
});

test('AUD22 adaptive pilot compares eight firms, treated and rivals without mistaking a winner for aggregate gain',()=>{
 const A=require('../tools/adaptive-service-pilot-v5'),F=require('../src/fairness-v5'),control=F.ids.map((strategy,i)=>({strategy,seat:F.seats[i],profitWan:100+i,cashWan:100,fastbusRevenueWan:20,fastbusContributionWan:-10})),trial=structuredClone(control);
 trial[7].profitWan+=10;trial[7].cashWan+=8;trial[7].fastbusContributionWan+=3;trial[0].profitWan-=12;trial[0].cashWan-=5;
 const before=JSON.stringify([control,trial]),r=A.aggregateImpact(control,trial);
 a.equal(r.allTeamsDelta.profitWan,-2);a.equal(r.treatedTeamDelta.profitWan,10);a.equal(r.otherSevenDelta.profitWan,-12);a.equal(r.allTeamsDelta.cashWan,3);a.equal(r.allTeamsDelta.fastbusContributionWan,3);a.equal(r.profitImprovedTeams,1);a.equal(r.profitDeclinedTeams,1);a.equal(r.aggregateProfitDirection,'decrease');a.equal(JSON.stringify([control,trial]),before);
 for(const change of [x=>x.pop(),x=>x[0].seat=x[1].seat,x=>x[0].strategy=x[1].strategy,x=>{[x[0].strategy,x[1].strategy]=[x[1].strategy,x[0].strategy]},x=>x[0].profitWan=NaN,x=>x[0].cashWan=1.001,x=>x[0].fastbusRevenueWan=-1]){const x=structuredClone(trial);change(x);a.throws(()=>A.aggregateImpact(control,x));}
 a.equal(A.aggregateImpact(control,control).aggregateProfitDirection,'unchanged');
});
test('AUD22 adaptive service pilot accepts explicit frozen scenario and all seat rotations, retains old default',()=>{
 const A=require('../tools/adaptive-service-pilot-v5'),X=require('../tools/fastbus-profile-factorial-v5');
 a.deepEqual(A.selection(),{profile:'cost-pressure',rotation:0});
 for(const p of X.profiles)for(let i=0;i<8;i++)a.deepEqual(A.selection(p,i),{profile:p,rotation:i});
 for(const [p,i] of [['unknown',0],['cost-pressure',-1],['cost-pressure',8],['cost-pressure',.5],['cost-pressure','1']])a.throws(()=>A.selection(p,i));
});
