'use strict';
// Compare each simulated internal interest accrual/payment with both entities' source journals.
// Reporting only: never posts a journal or adjusts a balance.
function verify(journals,debt,periodId,interest,paid){
 if(!Array.isArray(journals)||!debt||![interest,paid].every(n=>Number.isFinite(n)&&n>=0&&Number.isSafeInteger(Math.round(n*100))))return false;
 const e=(teamId,account,side)=>({teamId,account,side});
 const d=debt.debtorId,c=debt.creditorId,prefix='IL:'+debt.id+':'+periodId+':';
 const expected=[
 ['accrue:debtor',interest,[e(d,'InterestExpense','debit'),e(d,'IntercompanyInterestPayable','credit')]],
 ['accrue:creditor',interest,[e(c,'IntercompanyInterestReceivable','debit'),e(c,'IntercompanyInterestIncome','credit')]],
 ['pay:debtor',paid,[e(d,'IntercompanyInterestPayable','debit'),e(d,'Cash','credit')]],
 ['pay:creditor',paid,[e(c,'Cash','debit'),e(c,'IntercompanyInterestReceivable','credit')]]
 ];
 const matched=journals.filter(j=>typeof j?.id==='string'&&j.id.startsWith(prefix));
 if(matched.length!==expected.filter(x=>x[1]>0).length)return false;
 return expected.every(([suffix,amount,entries])=>{
  const rows=matched.filter(j=>j.id===prefix+suffix);
  if(amount===0)return rows.length===0;
  if(rows.length!==1||rows[0].periodId!==periodId||!Array.isArray(rows[0].entries)||rows[0].entries.length!==entries.length)return false;
  return entries.every(x=>rows[0].entries.filter(y=>y&&y.teamId===x.teamId&&y.account===x.account&&y.side===x.side&&y.amount===amount).length===1);
 });
}
module.exports={verify};
