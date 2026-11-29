'use strict';
const r=n=>Math.round((n+Number.EPSILON)*100)/100;
const num=p=>{const m=/^Y(\d+)Q([1-4])$/.exec(p||'');return m?(+m[1]-1)*4+(+m[2]):NaN;};
function derive(tx,members,basis,periodId,rows){
 const reasons=[],entries=[],verifiedOps=new Set(),byBorrower={},byLender={},byArrears={};let principal=0,interest=0,arrears=0,haircut=0;
 // A later unrelated subsidiary acquisition must not move the consolidation start of an earlier borrower/lender pair.
 const acquisitionPeriods=new Map(basis.filter(Boolean).map(b=>[b.companyId,num(b.periodId)])),end=num(periodId),ops=tx.capitalState.operations||[];
 const acquisitionStart=id=>{if(!members.has(id))return Infinity;if(!acquisitionPeriods.has(id))return 0;const p=acquisitionPeriods.get(id);return Number.isFinite(p)?p:Infinity;};
 for(const d of Object.values(tx.capitalState.debts||{})){
  if(!members.has(d.debtorId)||!members.has(d.creditorId))continue;
  if(d.debtKind!=='intercompany-demand'){if(d.principal>0)reasons.push('INTERNAL_DEBT_REQUIRES_ELIMINATION');continue;}
  const origin=ops.find(o=>o.id===d.id&&o.type==='intercompany_loan'),o=origin?.detail,begin=num(d.originPeriod),start=Math.max(acquisitionStart(d.debtorId),acquisitionStart(d.creditorId));
  if(!o||!(begin>start&&begin<=end)||o.periodId!==d.originPeriod||o.debtorId!==d.debtorId||o.creditorId!==d.creditorId||o.principal!==d.originalPrincipal||o.rate!==d.rate){reasons.push('INTERNAL_LOAN_BASIS_UNVERIFIED');continue;}
  let balance=o.principal,valid=Number.isFinite(balance)&&balance>0,cur=0,unpaid=0,cutThisPeriod=0;const seen=[];
  for(let q=begin;q<=end;q++){
   const hs=(d.interestHistory||[]).filter(h=>num(h.periodId)===q);
   if(q>begin&&(balance>0||unpaid>0)){
    const amount=r(balance*d.rate/400),h=hs[0],paid=h?.paid??amount,opening=h?.openingArrears??0,closing=h?.closingArrears??0;
    if(hs.length!==1||h.openingPrincipal!==balance||h.interest!==amount||opening!==unpaid||!Number.isFinite(paid)||paid<0||paid>r(unpaid+amount)||closing!==r(unpaid+amount-paid))valid=false;
    else{unpaid=closing;if(q===end)cur=amount;}seen.push(...hs);
   }else if(hs.length)valid=false;
   for(const h of (d.history||[]).filter(h=>num(h.periodId)===q)){
    const op=ops.find(x=>x.id===h.operationId&&x.type==='debt_restructure');
    if(!op||op.detail.debtId!==d.id||op.detail.debtorId!==d.debtorId||op.detail.creditorId!==d.creditorId||op.detail.cashRepayment!==h.cashRepayment||op.detail.periodId!==h.periodId||op.detail.haircut!==h.haircut||h.debtToEquity||op.detail.debtToEquity||!Number.isFinite(h.haircut)||h.haircut<0||!Number.isFinite(h.cashRepayment)||h.cashRepayment<0||!(r(h.cashRepayment+h.haircut)>0&&r(h.cashRepayment+h.haircut)<=balance)||h.newRate!==d.rate||h.newMaturityPeriod!==null){valid=false;continue;}
    if(h.haircut>0){const dr=tx.capitalState.resolutions[op.detail.resolutionId],cr=tx.capitalState.resolutions[op.detail.creditorResolutionId];if(dr?.companyId!==d.debtorId||cr?.companyId!==d.creditorId||dr?.type!=='debt_restructure'||cr?.type!=='debt_restructure'||dr?.status!=='approved'||cr?.status!=='approved'){valid=false;continue;}if(q===end)cutThisPeriod=r(cutThisPeriod+h.haircut);}
    balance=r(balance-h.cashRepayment-h.haircut);if(balance!==h.remainingPrincipal||balance!==op.detail.remainingPrincipal)valid=false;seen.push(h);
   }
  }
  if(!valid||seen.length!==(d.history||[]).length+(d.interestHistory||[]).length||balance!==d.principal||unpaid!==(d.interestArrearsWan||0)){reasons.push('INTERNAL_LOAN_BASIS_UNVERIFIED');continue;}
  haircut=r(haircut+cutThisPeriod);verifiedOps.add(d.id);for(const h of d.history)verifiedOps.add(h.operationId);principal=r(principal+balance);interest=r(interest+cur);byBorrower[d.debtorId]=r((byBorrower[d.debtorId]||0)+balance);byLender[d.creditorId]=r((byLender[d.creditorId]||0)+balance+unpaid);byArrears[d.debtorId]=r((byArrears[d.debtorId]||0)+unpaid);arrears=r(arrears+unpaid);entries.push({id:d.id,debtorId:d.debtorId,creditorId:d.creditorId,principal:balance,interest:cur,arrears:unpaid,haircut:cutThisPeriod});
 }
 for(const [side,field] of [[byBorrower,'debt'],[byLender,'otherAssets'],[byArrears,'otherLiabilities']])for(const [id,v] of Object.entries(side))if((rows.find(x=>x.teamId===id)?.statements.balanceSheet[field]??-1)<v)reasons.push('INTERNAL_LOAN_BALANCE_EXCEEDS_ENTITY_LEDGER');
 return {reasons,verifiedOps,principal,interest,arrears,haircut,entries};
}
module.exports={derive};
