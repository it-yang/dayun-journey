'use strict';
// Translate the liquidation waterfall and pre-disposal balance into main-ledger
// journals. The capital ledger retains its original summary journal.
const {validateJournal}=require('./ledger');
const cents=x=>{if(!Number.isFinite(x)||!Number.isSafeInteger(Math.round(x*100)))throw Error('invalid liquidation amount');return Math.round(x*100);};
function buildLiquidationJournals(old,record){
 const {id,companyId:teamId,periodId}=record, journals=[];
 const e=(account,n)=>({teamId,account,side:n>0?'debit':'credit',amount:Math.abs(n)/100});
 function post(kind,lines,extra={}){const entries=lines.filter(([,n])=>n!==0).map(([account,n])=>e(account,n));if(!entries.length)return;const j={id:`CAP:${id}:liquidation:${kind}`,periodId,source:'liquidation-main-ledger',...extra,entries};validateJournal(j);if(lines.reduce((s,[,n])=>s+n,0)!==0)throw Error('liquidation journal imbalance');journals.push(j);}
 const b=k=>cents(old[k]);
 const gain=cents(record.assetDisposalGain);
 post('assets',[['Cash',cents(record.assetProceeds)],['AccountsReceivable',-b('accountsReceivable')],['Inventory',-b('inventory')],['Prepayments',-b('prepayments')],['FixedAssets',-b('fixedAssetsGross')],['AccumulatedDepreciation',b('accumulatedDepreciation')],['EquityInvestment',-b('investments')],['OtherAssets',-b('otherAssets')],[gain>=0?'AssetDisposalGain':'AssetDisposalLoss',-gain]]);
 const fee=cents(record.administrationFees);
 post('fees',[['LiquidationExpense',fee],['Cash',-fee]]);
 const liabilities=['accountsPayable','accruedLiabilities','taxPayable','debt','otherLiabilities'];
 const names=['AccountsPayable','AccruedLiabilities','TaxPayable','Debt','OtherLiabilities'];
 const liabilityTotal=liabilities.reduce((s,k)=>s+b(k),0);
 if(liabilityTotal!==cents(record.claimsTotal))throw Error('liquidation claims/book mismatch');
 post('claims-register',[...liabilities.map((k,i)=>[names[i],b(k)]),['LiquidationClaimsClearing',-liabilityTotal]]);
 for(const cls of ['secured','employee','tax','ordinary','subordinated']){
  const rows=record.allocations.filter(a=>a.claimClass===cls), total=rows.reduce((s,a)=>s+cents(a.amount),0), paid=rows.reduce((s,a)=>s+cents(a.paid),0);
  post(`claim-${cls}`,[['LiquidationClaimsClearing',total],['Cash',-paid],['CreditorShortfallDischarge',-(total-paid)]],{claimClass:cls});
 }
 const dist=cents(record.remainingForShareholders);
 post('distribution',[['ShareholderDistribution',dist],['Cash',-dist]]);
 // Reclassify paid-in capital and other equity before distributing residual.
 post('equity-close',[['PaidInCapital',b('shareCapital')],['OtherEquity',b('otherEquity')],['RetainedEarnings',-b('shareCapital')-b('otherEquity')]]);
 return journals;
}
module.exports={buildLiquidationJournals};
