'use strict';
const test=require('node:test'),a=require('node:assert/strict'),X=require('../tools/fastbus-cross-season-v5'),R=require('../tools/calibration-rc8'),L=require('../src/league'),F=require('../src/fairness-v5');
test('AUD-22 cross-season paired configurations preserve scenario length, demand shares and baseline; no score modification',()=>{
 let quarters=0;
 for(const p of X.profiles){const b=X.configuration(p,'baseline'),c=X.configuration(p,'combined');a.deepEqual(b,R.strategyConfig(p));a.equal(c.years,b.years);a.deepEqual({...c,lineMarketPolicy:b.lineMarketPolicy,strategyDecisionProfile:undefined},{...b,strategyDecisionProfile:undefined});const share=x=>x.lineMarketPolicy.pools.short_trip_shared.reduce((n,r)=>n+r.share,0);a.ok(Math.abs(share(b)-share(c))<1e-9);a.notEqual(L.initial(b).parameterHash,L.initial(c).parameterHash);quarters+=b.years*4*8*2;}
 a.equal(quarters,1472);a.equal(X.profiles.length*X.variants.length*F.seats.length,48);a.throws(()=>X.configuration('unknown','baseline'));a.throws(()=>X.configuration('cost-pressure','unknown'));
});
