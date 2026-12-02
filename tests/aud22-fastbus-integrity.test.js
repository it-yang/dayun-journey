'use strict';
const test=require('node:test'),a=require('node:assert/strict'),D=require('../src/fastbus-diagnostics-v5');
function fixture(){
 const row={teamId:'T1',financialCloseAudit:{status:'reconciled'},byBusiness:[{id:'fastbus',servedUnits:100,revenueWan:2,costWan:1.5,depreciationWan:.2}],energyLedger:{groups:[{businessId:'fastbus',energyCostYuan:5000,directCostYuan:15000}]}},h={periodId:'Y1Q1',rows:[row],results:[{teamId:'T1',businessId:'fastbus',revenuePolicy:'ticket_gross',capacityUnits:120,servedUnits:100,recognizedRevenue:20000,gmv:20000,supplierSettlement:0,directCost:15000,vehicleKm:300}]};
 return {h,row};
}
test('AUD-22 fastbus diagnostic accepts reconciled ticket-only revenue and stays read-only',()=>{
 const {h,row}=fixture(),before=JSON.stringify(h),x=D.quarter(h,row);a.equal(x.contributionWan,.3);a.equal(x.energyCostWan,.5);a.equal(D.history({history:[h]},'T1').status,'verified');a.equal(JSON.stringify(h),before);
});
test('AUD-22 invalid revenue policy, duplicate fastbus row and negative energy fail closed',()=>{
 for(const corrupt of [({h})=>h.results[0].revenuePolicy='platform_commission',({row})=>row.byBusiness.push({...row.byBusiness[0]}),({row})=>row.energyLedger.groups[0].energyCostYuan=-100,({row})=>row.energyLedger.groups[0].energyCostYuan=Infinity,({row})=>row.energyLedger.groups[0].directCostYuan=-100,({row})=>row.energyLedger.groups[0].energyCostYuan=16000]){
  const f=fixture();corrupt(f);a.throws(()=>D.quarter(f.h,f.row));const report=D.history({history:[fixture().h,f.h]},'T1');a.equal(report.status,'review_required');a.equal(report.totals,null);
 }
});

test('AUD-22 duplicate, skipped and truncated quarters cannot certify cumulative fastbus totals',()=>{const {h}=fixture();for(const history of [[h,h],[h,{...h,periodId:'Y1Q3'}]]){const r=D.history({history},'T1');a.equal(r.status,'review_required');a.equal(r.totals,null);}a.equal(D.history({period:2,history:[h]},'T1').status,'review_required');a.equal(D.history({period:2,history:[h,{...h,periodId:'Y1Q2'}]},'T1').totals.revenueWan,4);});
test('AUD-22 loss explanation uses verified unit contribution and energy share, not a forecast',()=>{const {h,row}=fixture(),v=D.quarter(h,row),x=D.aggregate([v]);a.equal(x.contributionPerServedYuan,30);a.equal(x.energyShareOfDirectCostPct,33.33);a.equal(D.aggregate([]).contributionPerServedYuan,null);a.equal(D.aggregate([]).energyShareOfDirectCostPct,null);});
