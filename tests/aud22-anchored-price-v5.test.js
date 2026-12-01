'use strict';
const test=require('node:test'),a=require('node:assert/strict'),G=require('../src/governance'),A=require('../src/advisors'),L=require('../src/league'),C=require('../src/championship'),F=require('../tools/fastbus-fairness-factorial-v5');
test('AUD22 anchored experiment holds market configuration and score policy constant',()=>{
 const base=F.variantConfig('combined'),next=F.variantConfig('anchored');
 a.equal(base.strategyDecisionProfile,'margin-aware-v1');
 a.equal(next.strategyDecisionProfile,'anchored-price-v2');
 a.deepEqual({...next,strategyDecisionProfile:base.strategyDecisionProfile},base);
 a.notEqual(L.initial(base).parameterHash,L.initial(next).parameterHash);
 a.equal(L.hash(C.policy()),L.hash(C.policy()));
 a.notEqual(require('../config/league.json').strategyDecisionProfile,'anchored-price-v2');
});
test('AUD22 anchored pricing is independent of prior draft price; legacy advice is unchanged',()=>{
 const run=(variant,price,mode)=>{
  const {state,credentials}=G.create({config:F.variantConfig(variant)});
  state.teams.T1.draft.prices.fastbus=price;
  const prior=L.hash(state.league);
  const result=A.analyze(state,credentials.teams[0].members[0].token,'bot',mode);
  a.equal(L.hash(state.league),prior);
  a.equal(state.teams.T1.draft.prices.fastbus,price);
  a.equal(state.teams.T1.submitted,null);
  a.equal(result.strategyTrace.businesses.find(b=>b.id==='fastbus').revenuePolicy,'ticket_gross');
  return result.plan.prices.fastbus;
 };
 for(const mode of ['service-differentiation','cost-leadership','scale-expansion','balanced']){
  a.equal(run('anchored',12,mode),run('anchored',24,mode),mode);
  a.notEqual(run('combined',12,mode),run('combined',24,mode),mode);
 }
});
