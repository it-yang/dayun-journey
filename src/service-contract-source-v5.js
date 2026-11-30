'use strict';
// Read-only source check: each posted contract movement must match its own purpose.
function verify({contractId,periodId,teamId,revenueWan,penaltyWan,refs,journals}){
 const valid=n=>Number.isFinite(n)&&n>=0&&Number.isSafeInteger(Math.round(n*100))&&Math.abs(n-Math.round(n*100)/100)<1e-9;
 if(![contractId,periodId,teamId].every(x=>typeof x==='string'&&x.length>0)||!valid(revenueWan)||!valid(penaltyWan)||!Array.isArray(refs)||!Array.isArray(journals))return false;
 const links=refs.filter(r=>r?.contractId===contractId),ids=links[0]?.journalIds;
 const expected=[['revenue',revenueWan,'AccountsReceivable','ContractServiceRevenue'],['penalty',penaltyWan,'ContractPenaltyExpense','CustomerCompensationPayable']];
 const positive=expected.filter(x=>x[1]>0),prefix=contractId+':'+periodId+':';
 if(links.length!==1||!Array.isArray(ids)||ids.length!==positive.length||new Set(ids).size!==ids.length||!positive.every(x=>ids.includes(prefix+x[0])))return false;
 return expected.every(([suffix,amount,debit,credit])=>{
  const matches=journals.filter(j=>j?.id===prefix+suffix);
  if(amount===0)return matches.length===0;
  if(matches.length!==1||matches[0].periodId!==periodId||!Array.isArray(matches[0].entries)||matches[0].entries.length!==2)return false;
  const entries=matches[0].entries;
  return [[debit,'debit'],[credit,'credit']].every(([account,side])=>entries.filter(e=>e?.teamId===teamId&&e.account===account&&e.side===side&&e.amount===amount).length===1);
 });
}
module.exports={verify};
