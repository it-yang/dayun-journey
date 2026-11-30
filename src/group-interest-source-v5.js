'use strict';
// Compare each simulated internal interest accrual/payment with both entities' source journals.
// Reporting only: never posts a journal or adjusts a balance.
function matchesJournal(journals,id,periodId,entries){
 if(!Array.isArray(journals))return false;
 const matches=journals.filter(j=>j?.id===id);
 if(matches.length!==1||matches[0].periodId!==periodId||!Array.isArray(matches[0].entries)||matches[0].entries.length!==entries.length)return false;
 return entries.every(x=>matches[0].entries.filter(y=>y&&y.teamId===x.teamId&&y.account===x.account&&y.side===x.side&&y.amount===x.amount).length===1);
}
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
  const id=prefix+suffix;
  if(amount===0)return !matched.some(j=>j.id===id);
  return matchesJournal(matched,id,periodId,entries.map(x=>({...x,amount})));
 });
}
module.exports={verify,matchesJournal};
