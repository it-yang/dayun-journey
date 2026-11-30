'use strict';
const cents=x=>Number.isFinite(x)&&Number.isSafeInteger(Math.round(x*100))&&Math.abs(x*100-Math.round(x*100))<1e-6?Math.round(x*100):null;
const nonnegative=x=>cents(x)!==null&&x>=0;
function insuranceTiming(v,previous,period){
 if(!v||v.period!==period||!Number.isSafeInteger(period)||period<1)return false;
 const amounts=['openingClaimReceivableWan','recognizedRecoveryWan','cashCollectedWan','closingClaimReceivableWan'];
 if(!amounts.every(k=>nonnegative(v[k])))return false;
 const list=(xs,origin,due)=>Array.isArray(xs)&&xs.every(x=>x&&typeof x.vehicleId==='string'&&x.vehicleId.trim()&&x.originPeriod===origin&&x.duePeriod===due&&nonnegative(x.amountWan)&&x.amountWan>0)&&new Set(xs.map(x=>x.vehicleId)).size===xs.length;
 const sum=xs=>xs.reduce((n,x)=>n+cents(x.amountWan),0);
 if(!list(v.outstandingClaims,period,period+1)||!list(v.collectedClaims,period-1,period))return false;
 if(sum(v.outstandingClaims)!==cents(v.closingClaimReceivableWan)||sum(v.collectedClaims)!==cents(v.cashCollectedWan)||cents(v.recognizedRecoveryWan)!==cents(v.closingClaimReceivableWan)||cents(v.openingClaimReceivableWan)!==cents(v.cashCollectedWan))return false;
 if(period===1)return !previous&&v.openingClaimReceivableWan===0;
 if(!previous||previous.period!==period-1||!list(previous.outstandingClaims,period-1,period)||cents(previous.closingClaimReceivableWan)!==cents(v.openingClaimReceivableWan))return false;
 const prior=new Map(previous.outstandingClaims.map(x=>[x.vehicleId,cents(x.amountWan)]));
 return prior.size===v.collectedClaims.length&&v.collectedClaims.every(x=>prior.get(x.vehicleId)===cents(x.amountWan));
}
function profitSource(rows,income){
 const pairs=[['revenueWan','revenue'],['directCostWan','directCost'],['allocatedOpexWan','operatingExpenses'],['depreciationWan','depreciation']];
 if(!Array.isArray(rows)||!rows.length||rows.some(r=>!r||typeof r.id!=='string'||!r.id.trim()||!pairs.every(([k])=>nonnegative(r[k]))||cents(r.ebitWan)===null||cents(r.revenueWan)-cents(r.directCostWan)-cents(r.allocatedOpexWan)-cents(r.depreciationWan)!==cents(r.ebitWan)))return false;
 if(income==null)return true;
 return pairs.every(([k,account])=>nonnegative(income[account])&&rows.reduce((n,r)=>n+cents(r[k]),0)===cents(income[account]))&&cents(income.operatingProfit)!==null&&rows.reduce((n,r)=>n+cents(r.ebitWan),0)===cents(income.operatingProfit);
}
function segmentSource(segment,balance,income){
 const rows=segment?.rows,rec=segment?.reconciliation;
 if(!Array.isArray(rows)||!rows.length||new Set(rows.map(r=>r?.id)).size!==rows.length||!rec||!['revenueDifference','directCostDifference','opexDifference','depreciationDifference','ebitDifference','fixedNetDifference','receivableDifference','payableDifference'].every(k=>rec[k]===0)||segment.fixedAssetAttribution?.returnsSupported===false)return false;
 const keys=['fixedNetWan','receivableWan','payableWan','closingOperatingCapitalWan'];
 if(rows.some(r=>!r||!keys.every(k=>cents(r[k])!==null)||keys.slice(0,3).some(k=>r[k]<0)||cents(r.fixedNetWan)+cents(r.receivableWan)-cents(r.payableWan)!==cents(r.closingOperatingCapitalWan)))return false;
 const sum=k=>rows.reduce((n,r)=>n+cents(r[k]),0);
 if(!balance||!['fixedAssetsGross','accumulatedDepreciation','accountsReceivable','accountsPayable'].every(k=>nonnegative(balance[k])))return false;
 if(sum('fixedNetWan')!==cents(balance.fixedAssetsGross)-cents(balance.accumulatedDepreciation)||sum('receivableWan')!==cents(balance.accountsReceivable)||sum('payableWan')!==cents(balance.accountsPayable)||sum('closingOperatingCapitalWan')!==cents(segment.closingOperatingCapitalWan))return false;
 if(!profitSource(rows,income))return false;
 return true;
}
module.exports={insuranceTiming,segmentSource};
