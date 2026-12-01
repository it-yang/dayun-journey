'use strict';
const test=require('node:test'),a=require('node:assert/strict'),G=require('../src/financial-evidence-guard-v5');
const claim={vehicleId:'V1',originPeriod:1,duePeriod:2,amountWan:2};
const q1={period:1,openingClaimReceivableWan:0,recognizedRecoveryWan:2,cashCollectedWan:0,closingClaimReceivableWan:2,outstandingClaims:[claim],collectedClaims:[]};
const q2={period:2,openingClaimReceivableWan:2,recognizedRecoveryWan:0,cashCollectedWan:2,closingClaimReceivableWan:0,outstandingClaims:[],collectedClaims:[claim]};
test('AUD-34 exact claim carry-forward and collection evidence',()=>{a.equal(G.insuranceTiming(q1,null,1),true);a.equal(G.insuranceTiming(q2,q1,2),true);});
test('AUD-34 balanced totals cannot hide swapped claim identity or missing history',()=>{a.equal(G.insuranceTiming({...q2,collectedClaims:[{...claim,vehicleId:'V2'}]},q1,2),false);a.equal(G.insuranceTiming(q2,null,2),false);a.equal(G.insuranceTiming({...q1,outstandingClaims:[]},null,1),false);a.equal(G.insuranceTiming({...q2,collectedClaims:[{...claim,amountWan:2.001}]},q1,2),false);});
const rec=Object.fromEntries(['revenueDifference','directCostDifference','opexDifference','depreciationDifference','ebitDifference','fixedNetDifference','receivableDifference','payableDifference'].map(k=>[k,0]));
const row={id:'fastbus',fixedNetWan:10,receivableWan:2,payableWan:1,closingOperatingCapitalWan:11,revenueWan:4,directCostWan:1,allocatedOpexWan:1,depreciationWan:1,ebitWan:1};
const seg={rows:[row],reconciliation:rec,closingOperatingCapitalWan:11,fixedAssetAttribution:{returnsSupported:true}};
const balance={fixedAssetsGross:12,accumulatedDepreciation:2,accountsReceivable:2,accountsPayable:1},income={revenue:4,directCost:1,operatingExpenses:1,depreciation:1,operatingProfit:1};
test('AUD-35/36 accepts exact legal entity segment bridge, including opening without income',()=>{a.equal(G.segmentSource(seg,balance,income),true);a.equal(G.segmentSource(seg,balance),true);});
test('AUD-35 equal and opposite entity misallocation cannot be accepted solely by group totals',()=>{for(const d of [-1,1]){const s={...seg,rows:[{...row,revenueWan:row.revenueWan+d}]};a.equal(G.segmentSource(s,balance,income),false);}});
test('AUD-36 rejects missing reconciliation, invalid historical row, or unsupported asset attribution',()=>{for(const s of [{...seg,reconciliation:{}},{...seg,rows:[{...row,closingOperatingCapitalWan:12}]},{...seg,fixedAssetAttribution:{returnsSupported:false}},{...seg,rows:[{...row,fixedNetWan:10.001}]}])a.equal(G.segmentSource(s,balance),false);});

test('AUD-35/36 refuses offsetting cost-category errors even if total EBIT and capital agree',()=>{a.equal(G.segmentSource({...seg,rows:[{...row,directCostWan:2,allocatedOpexWan:0}]},balance,income),false);a.equal(G.segmentSource({...seg,rows:[{...row,directCostWan:2,ebitWan:1}]},balance),false);a.equal(G.segmentSource({...seg,rows:[{...row,depreciationWan:undefined}]},balance),false);});

test('AUD34 current accident source and claim identities reconcile even when totals match',()=>{
 const source={lossWan:3,recoveryWan:2,netLossWan:1,claims:[{vehicleId:'V1',period:1,covered:true,lossWan:3,recoveryWan:2,netLossWan:1}]};
 a.equal(G.claimSource(source,q1,1),true);
 a.equal(G.claimSource(source,{...q1,outstandingClaims:[{...claim,vehicleId:'V2'}]},1),false);
 a.equal(G.claimSource({...source,claims:[{...source.claims[0],covered:false}]},q1,1),false);
 a.equal(G.claimSource({...source,claims:[{...source.claims[0],netLossWan:0}]},q1,1),false);
 a.equal(G.claimSource({...source,claims:[]},q1,1),false);
});
