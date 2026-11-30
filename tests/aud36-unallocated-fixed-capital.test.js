'use strict';
const test=require('node:test'),a=require('node:assert/strict'),S=require('../src/business-roic-v5');
const input=(net=15,previous)=>({businesses:['fastbus','enterprise_commute'],results:[],vehicles:[{id:'V1',gross:10,dep:0}],assignments:[{teamId:'T1',vehicleId:'V1',businessId:'fastbus'}],teamId:'T1',taxRate:.25,statements:{incomeStatement:{revenue:0,directCost:0,operatingExpenses:0,depreciation:0,operatingProfit:0},balanceSheet:{fixedAssetsGross:net,accumulatedDepreciation:0,accountsReceivable:0,accountsPayable:0,totalEquity:net,debt:0,cash:0}},opening:{fixedAssetsGross:15,accumulatedDepreciation:0,accountsReceivable:0,accountsPayable:0},previous});
test('AUD-36 pre-transaction allocation leaves non-fleet fixed assets shared and preserves fastbus capital',()=>{
 const x=S.derive(input());a.equal(x.rows.find(r=>r.id==='fastbus').fixedNetWan,10);a.equal(x.rows.at(-1).fixedNetWan,5);a.equal(x.rows.at(-1).quarterReturnPct,null);a.equal(x.fixedAssetAttribution.unallocatedOtherFixedNetWan,5);a.ok(Object.values(x.reconciliation).every(v=>v===0));
 const next=S.derive(input(15,x));a.equal(next.rows[0].averageOperatingCapitalWan,10);a.equal(next.rows.at(-1).averageCapitalReturnPct,null);
 const bad=structuredClone(x);bad.rows[0].closingOperatingCapitalWan=11;const q=S.derive(input(15,bad));a.ok(q.rows.every(r=>r.averageCapitalReturnPct===null&&r.openingOperatingCapitalWan===null));
 const excess=S.derive(input(5));a.equal(excess.fixedAssetAttribution.returnsSupported,false);a.ok(excess.rows.every(r=>r.quarterReturnPct===null&&r.averageCapitalReturnPct===null));a.ok(Object.values(excess.reconciliation).every(v=>v===0));
});
