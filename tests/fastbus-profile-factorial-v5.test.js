'use strict';
const test=require('node:test'),a=require('node:assert/strict'),F=require('../src/fairness-v5'),X=require('../tools/fastbus-profile-factorial-v5');
const names=['v2Control','v2Trial','v3Control','v3Trial'];
function fixture(){return Object.fromEntries(names.map((k,j)=>[k,F.ids.map((strategy,i)=>({strategy,seat:F.seats[i],status:'active',profitWan:100+[0,10,20,40][j]+i,cashWan:100,score:50+i,fastbusRevenueWan:20,fastbusContributionWan:[-10,-2,-5,4][j],servedUnits:100}))]));}
test('AUD22 four-arm contrasts isolate decision profile, trial and interaction without choosing winners',()=>{
 const x=X.contrast(fixture()),r=x.contrasts.find(t=>t.strategy==='cost-leadership');
 a.equal(r.v2TrialEffect.profitWan,10);a.equal(r.v3TrialEffect.profitWan,20);a.equal(r.profileEffectWithoutTrial.profitWan,20);a.equal(r.profileEffectWithTrial.profitWan,30);a.equal(r.interaction.profitWan,10);a.equal(r.interaction.fastbusContributionWan,1);a.deepEqual(x.winnerByArm.v2Control,['adaptive-ai']);
});
test('AUD22 factorial rejects missing arms, shifted seats, duplicate strategies and invalid metrics',()=>{
 for(const edit of [v=>delete v.v3Trial,v=>{[v.v3Trial[0].seat,v.v3Trial[1].seat]=[v.v3Trial[1].seat,v.v3Trial[0].seat];},v=>v.v2Trial[0].strategy=v.v2Trial[1].strategy,v=>v.v3Control[0].profitWan=NaN]){const v=fixture();edit(v);a.throws(()=>X.contrast(v));}
});
test('AUD22 same three synthetic scenarios change only explicit profile in the comparison',()=>{
 for(const profile of X.profiles){const a2=X.experiment(profile,X.decisions[0]),b=X.experiment(profile,X.decisions[1]);a.equal(a2.config.strategyDecisionProfile,'unit-contribution-v2');a.equal(b.config.strategyDecisionProfile,'unit-service-v3');delete a2.config.strategyDecisionProfile;delete b.config.strategyDecisionProfile;a.deepEqual(a2,b);}
 a.throws(()=>X.experiment('unknown',X.decisions[0]));
});
