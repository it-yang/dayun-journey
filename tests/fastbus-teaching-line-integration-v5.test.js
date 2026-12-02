'use strict';
const test=require('node:test'),a=require('node:assert/strict'),P=require('../src/fastbus-teaching-trial-v5'),M=require('../src/line-market-v5');
const snapshot=require('../config/full-business-teaching-scenario.json'),catalog=require('../config/business-catalog.json'),regional=require('../config/customer-market-policy.example.json');
const trial={strategy:'cost-leadership',routeId:'TEACH-LOCAL-35',price:18,weight:2,trips:4};
const types=['diesel','gasoline','electric'],vehicles=types.flatMap(type=>Array.from({length:3},(_,i)=>({id:type+i,type})));
function fixture(){
 const policy=structuredClone(require('../config/line-external-competition.example.json')),lines=policy.pools.short_trip_shared,original=lines.find(x=>x.id==='GY-AS'),local=structuredClone(original);
 original.share*=.5;Object.assign(local,{id:trial.routeId,origin:'教学社区A',destination:'教学枢纽B',distanceKm:35,share:original.share});lines.push(local);
 const config={lineMarketPolicy:policy},draft={weights:{fastbus:10,county_route:4},lineWeights:{'county_route:GY-AS':5},lineTrips:{'county_route:GY-AS':2},linePrices:{'county_route:GY-AS':snapshot.businesses.county_route.price.basePrice}};
 return {policy,lines,config,draft,segments:regional.pools.short_trip_shared};
}
test('AUD-22 candidate corridor preserves regional demand shares and passes native line policy checks',()=>{
 const f=fixture(),before=JSON.stringify(f),patch=P.trialPatch({trial,config:f.config,snapshot,draft:f.draft,mode:trial.strategy});
 M.validate(f.policy,regional,Object.keys(regional.pools));M.validateDecision(patch.lineWeights,f.policy,catalog.businesses);M.validatePrices(patch.linePrices,f.policy,catalog.businesses,snapshot);M.validateTrips(patch.lineTrips,f.policy,catalog.businesses,snapshot);
 a.equal(patch.weights.fastbus,2);a.equal(patch.lineWeights['fastbus:TEACH-LOCAL-35'],100);a.equal(patch.linePrices['fastbus:TEACH-LOCAL-35'],18);a.equal(patch.lineTrips['fastbus:TEACH-LOCAL-35'],4);a.equal(JSON.stringify(f),before);
});
test('AUD-22 native physical assignment puts each already allocated fastbus vehicle on the candidate corridor exactly once',()=>{
 const f=fixture(),patch=P.trialPatch({trial,config:f.config,snapshot,draft:f.draft,mode:trial.strategy});
 const groups=M.assignFleet({lines:f.lines,segments:f.segments,vehicles,types,businessId:'fastbus',lineWeights:patch.lineWeights});
 a.equal(groups.length,3);a.equal(groups.every(g=>g.line.id===trial.routeId&&g.count===3),true);a.deepEqual(groups.flatMap(g=>g.vehicles.map(v=>v.id)).sort(),vehicles.map(v=>v.id).sort());
 a.deepEqual(M.assignFleet({lines:f.lines,segments:f.segments,vehicles:[],types,businessId:'fastbus',lineWeights:patch.lineWeights}),[]);
});
test('AUD-22 candidate edit does not replace other business line fields and remains strategy gated',()=>{
 const f=fixture(),patch=P.trialPatch({trial,config:f.config,snapshot,draft:f.draft,mode:trial.strategy});for(const k of ['lineWeights','lineTrips','linePrices'])a.equal(patch[k]['county_route:GY-AS'],f.draft[k]['county_route:GY-AS']);
 a.equal(P.trialPatch({trial,config:f.config,snapshot,draft:f.draft,mode:'balanced'}),null);a.equal(P.trialPatch({trial,config:f.config,snapshot,draft:{weights:{}},mode:trial.strategy}),null);
});
