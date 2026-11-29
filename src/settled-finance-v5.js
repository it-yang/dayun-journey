'use strict';
// Latest legal-entity cash and working-capital disclosure, read-only, after all transactions.
const cents=n=>Math.round(n*100),wan=n=>n/100,round=n=>wan(cents(n));
function project(row,journals){
 const audit=row?.financialCloseAudit,unavailable=reason=>({status:'review_required',reason});
 if(audit?.status!=='reconciled'||!Array.isArray(audit.openingJournal?.entries)||!Array.isArray(journals))return unavailable('CLOSE_EVIDENCE_MISSING');
 const {balanceSheet:b,incomeStatement:i,cashFlow:f}=row.statements;
 const signs={cash:1,accountsReceivable:1,inventory:1,prepayments:1,accountsPayable:-1,accruedLiabilities:-1,taxPayable:-1};
 const opening=Object.fromEntries(Object.entries(signs).map(([k,sign])=>[k,wan(audit.openingJournal.entries.filter(e=>e.teamId===row.teamId&&e.account===k).reduce((n,e)=>n+(e.side==='debit'?1:-1)*sign*cents(e.amount),0))]));
 if(!Object.keys(signs).every(k=>Number.isFinite(b[k])&&Number.isFinite(opening[k]))||![i.revenue,i.directCost,i.netProfit,i.depreciation,i.impairmentLoss,i.incomeTax,f.openingCash,f.closingCash,f.operatingCashFlow,f.investingCashFlow,f.financingCashFlow,f.netCashChange].every(Number.isFinite))return unavailable('NONFINITE_CLOSE');
 if(cents(f.openingCash)!==cents(opening.cash)||cents(f.closingCash)!==cents(b.cash)||cents(f.netCashChange)!==cents(f.closingCash)-cents(f.openingCash)||cents(f.netCashChange)!==cents(f.operatingCashFlow)+cents(f.investingCashFlow)+cents(f.financingCashFlow)+cents(f.fxEffect??0))return unavailable('CASH_BRIDGE_MISMATCH');
 const fields=['accountsReceivable','inventory','prepayments','accountsPayable','accruedLiabilities','taxPayable'];
 const movements=fields.map(k=>({account:k,openingWan:opening[k],closingWan:b[k],changeWan:wan(cents(b[k])-cents(opening[k])),cashBridgeWan:wan((cents(opening[k])-cents(b[k]))*signs[k])}));
 const nwc=x=>wan(fields.filter(k=>k!=='taxPayable').reduce((n,k)=>n+signs[k]*cents(x[k]),0));
 const avg=k=>(opening[k]+b[k])/2,ratio=(x,den)=>den>0?round(x/den*90):null;
 const dso=ratio(avg('accountsReceivable'),i.revenue),dio=ratio(avg('inventory'),i.directCost),dpo=ratio(avg('accountsPayable'),i.directCost);
 const workingCapitalCash=movements.reduce((n,x)=>n+cents(x.cashBridgeWan),0);
 const cashPreFinancing=wan(cents(f.openingCash)+cents(f.operatingCashFlow)+cents(f.investingCashFlow)+cents(f.fxEffect??0));
 // Cash tax evidence: only direct expense or explicit tax-payable payments; no inferred tax cash.
 let paid=0;const taxJournalIds=[];let unsupported=false;
 for(const j of journals){if(j.periodId!==audit.periodId)continue;const es=j.entries.filter(e=>e.teamId===row.teamId),tax=es.filter(e=>['IncomeTaxExpense','TaxPayable'].includes(e.account)),cash=es.filter(e=>e.account==='Cash');
  if(j.source==='liquidation-main-ledger'&&j.claimClass==='tax'&&cash.length)unsupported=true;
  if(!tax.length||!cash.length)continue;
  if(es.length!==2||tax.length!==1||cash.length!==1||tax[0].side!=='debit'||cash[0].side!=='credit'||cents(tax[0].amount)!==cents(cash[0].amount)){unsupported=true;continue;}paid+=cents(cash[0].amount);taxJournalIds.push(j.id);
 }
 const taxVerified=!unsupported&&cents(opening.taxPayable)+cents(i.incomeTax)-paid===cents(b.taxPayable);
 return {status:'verified',periodId:audit.periodId,movements,openingWorkingCapitalWan:nwc(opening),closingWorkingCapitalWan:nwc(b),averageBalanceDays:{dso,dio,dpo,ccc:dso===null||dio===null||dpo===null?null:round(dso+dio-dpo),periodDays:90},netProfitWan:i.netProfit,depreciationAndImpairmentWan:round(i.depreciation+i.impairmentLoss),workingCapitalCashEffectWan:wan(workingCapitalCash),otherReconciliationWan:wan(cents(f.operatingCashFlow)-cents(i.netProfit)-cents(i.depreciation)-cents(i.impairmentLoss)-workingCapitalCash),operatingCashFlowWan:f.operatingCashFlow,cashPreFinancingWan:cashPreFinancing,financingCashFlowWan:f.financingCashFlow,closingCashWan:f.closingCash,tax:{status:taxVerified?'verified':'review_required',expenseWan:i.incomeTax,openingPayableWan:opening.taxPayable,closingPayableWan:b.taxPayable,paidWan:taxVerified?wan(paid):null,journalIds:taxVerified?taxJournalIds:[]},notice:'最终法人关账教学口径；周转天数按期初期末平均余额及90天近似，非真实账龄。其他勾稽差额单列（非经营损益/非现金及交易分类），不自动推断原因；税款仅核验现有模型凭证，非新增税制。'};
}
module.exports={project};
