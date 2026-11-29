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

test('AUD-22 repeated settled period cannot duplicate fastbus revenue or cost in private history',()=>{
 const {h}=fixture(),second=structuredClone(h);second.periodId='Y1Q2';
 const before=JSON.stringify([h,second]),valid=D.history({history:[h,second]},'T1');
 a.equal(valid.status,'verified');a.equal(valid.totals.revenueWan,4);a.equal(valid.totals.directCostWan,3);a.equal(valid.totals.contributionWan,.6);
 const repeated=D.history({history:[h,second,structuredClone(h)]},'T1');
 a.equal(repeated.status,'review_required');a.equal(repeated.totals,null);
 a.deepEqual(repeated.periods.map(p=>p.status),['review_required','verified','review_required']);
 a.equal(JSON.stringify([h,second]),before);
});
test('AUD-22 invalid quarter labels cannot be presented as verified fastbus history',()=>{
 for(const periodId of ['',null,'Y0Q1','Y1Q5','Y01Q1']){const {h}=fixture();h.periodId=periodId;const r=D.history({history:[h]},'T1');a.equal(r.status,'review_required');a.equal(r.totals,null);}
});

test('AUD-22 missing quarter object suppresses cumulative history instead of throwing',()=>{
 const {h}=fixture(),v=D.history({history:[h,null]},'T1');
 a.equal(v.status,'review_required');a.equal(v.totals,null);a.deepEqual(v.periods.map(p=>p.status),['verified','review_required']);a.equal(v.periods[1].periodId,null);
});
