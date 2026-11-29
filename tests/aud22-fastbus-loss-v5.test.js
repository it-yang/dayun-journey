'use strict';
const test=require('node:test'),a=require('node:assert/strict'),L=require('../src/league'),Q=require('../src/quarterly-transactions'),R=require('../tools/calibration-rc8'),D=require('../src/fastbus-diagnostics-v5');
test('AUD-22 loss diagnostic derives only settled fastbus amounts and rejects mismatched source',()=>{
 const config=R.localConfig(),l=L.initial(config),tx=Q.create(l),r=Q.settle(tx,l,L.plans(l,1,'equal'),{}),h=r.league.history[0],row=h.rows[0],v=D.quarter(h,row),b=row.byBusiness.find(x=>x.id==='fastbus');
 a.equal(v.revenueWan,b.revenueWan);a.equal(v.directCostWan,b.costWan);a.equal(v.depreciationWan,b.depreciationWan);a.ok(v.servedUnits<=v.capacityUnits);
 const x=D.aggregate([v,v]);a.equal(x.contributionWan,Math.round(v.contributionWan*200)/100);a.equal(x.energyCostWan,Math.round(v.energyCostWan*200)/100);a.equal(D.aggregate([]).saleableCapacityUtilizationPct,null);
 const bad=structuredClone(row);bad.byBusiness.find(x=>x.id==='fastbus').revenueWan++;a.throws(()=>D.quarter(h,bad),/settled amount mismatch/);
 a.throws(()=>D.quarter(h,{...row,financialCloseAudit:{status:'review_required'}}),/unverified/);
});
