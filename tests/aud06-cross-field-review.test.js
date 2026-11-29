'use strict';
const test=require('node:test'),a=require('node:assert/strict'),C=require('../src/calibration-440'),L=require('../src/league'),G=require('../src/governance'),P=require('../src/parameter-review-v5');
const defaults=require('../config/league.json'),snapshot=require('../config/full-business-teaching-scenario.json');
const c=(path,value)=>({path,value,sourceType:'teaching_assumption',sourceRef:'AUD06 cross-field fixture',reason:'static rule parity'});
const build=changes=>C.build({schema:1,profileId:'cross-field-test',changes});
const review=(config=defaults,snap=snapshot)=>C.reviewCrossFields(structuredClone(config),structuredClone(snap));
const find=(r,id)=>r.checks.find(x=>x.id===id);
test('AUD-06 frozen parameter review exposes actual cross-field checks and keeps acknowledgement fingerprint',()=>{
 const {state:s}=G.create();const before=L.hash(s),p=P.preview(s);
 a.equal(p.fingerprint,L.hash(P.inventory(s)));a.equal(L.hash(s),before);
 a.equal(p.crossFieldReview.ok,true);a.equal(p.crossFieldReview.productionReady,false);a.equal(p.crossFieldReview.independentApproval,false);
 a.ok(p.crossFieldReview.checks.every(x=>x.status==='pass'));
 a.ok(find(p.crossFieldReview,'fastbus_ticket_bounds'));a.ok(find(p.crossFieldReview,'commission:custom_mobility_brokerage'));a.ok(find(p.crossFieldReview,'shared_pool'));
 a.equal(Object.keys(p.core).length,6);a.ok(p.core.fastbus.parameterRows>0);
});
test('AUD-06 cross-field fastbus boundary and price ordering reject individually allowed values',()=>{
 for(const [key,value,id,pattern] of [['minPrice',7,'fastbus_ticket_bounds',/8—28/],['basePrice',27,'price_order',/PRICE_BOUNDS_INVALID/]]){
  const s=structuredClone(snapshot);if(key==='basePrice')s.businesses.fastbus.price.maxPrice=25;
  s.businesses.fastbus.price[key]=value;
  const r=review(defaults,s);a.equal(find(r,id).status,'fail');
  const changes=[c('snapshot.businesses.fastbus.price.'+key,value),...(key==='basePrice'?[c('snapshot.businesses.fastbus.price.maxPrice',25)]:[])];
  a.throws(()=>build(changes),pattern);
 }
 a.equal(find(review(),'fastbus_ticket_bounds').status,'pass');
});
test('AUD-06 paired commission and payout accepted, mismatched net commission rejected, gross business unaffected',()=>{
 const path='snapshot.businesses.custom_mobility_brokerage.';
 const s=structuredClone(snapshot);s.businesses.custom_mobility_brokerage.pricing.commissionRate=.2;
 a.equal(find(review(defaults,s),'commission:custom_mobility_brokerage').status,'fail');
 a.throws(()=>build([c(path+'pricing.commissionRate',.2)]),/佣金与供应商结算比例不匹配/);
 const b=build([c(path+'pricing.commissionRate',.2),c(path+'cost.supplierPayoutRate',.8)]);
 a.equal(C.reviewCrossFields(b.config,b.snapshot).ok,true);
 a.equal(b.snapshot.businesses.fastbus.revenuePolicy,'ticket_gross');
 a.equal(find(review(),'commission:tourism_charter'),undefined);
});
test('AUD-06 pooled share totals and credit limits are actual import constraints',()=>{
 const s=structuredClone(snapshot);s.businesses.fastbus.marketShare=1;s.businesses.county_route.marketShare=1;
 const result=review(defaults,s);
 a.equal(find(result,'shared_pool').status,'fail');
 a.ok(find(result,'shared_pool').errors.some(e=>e.code==='SHARED_MARKET_SHARES_EXCEED_100'&&e.poolId==='short_trip_shared'));
 a.throws(()=>build([c('snapshot.businesses.fastbus.marketShare',1),c('snapshot.businesses.county_route.marketShare',1)]),/SHARED_MARKET_SHARES_EXCEED_100/);
 const cfg={...structuredClone(defaults),creditLimitWan:500,initialDebtWan:1000};
 a.equal(find(review(cfg),'league_config').status,'fail');
 a.throws(()=>build([c('league.creditLimitWan',500)]),/债务超过授信/);
});
