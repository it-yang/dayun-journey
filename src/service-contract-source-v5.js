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
// Replay the frozen signed terms in the original currency before checking the rounded ledger.
function verifyTerms({contract:c,settlement:v,periodId,teamId,contractId}){
 try{
  const t=c?.terms,{money}=require('./ledger'),{periodNumber}=require('./contracts');
  if(!t||c.id!==contractId||c.type!=='customer_service'||v?.contractId!==contractId||v.type!==c.type||v.periodId!==periodId||t.providerTeamId!==teamId||![c.proposerId,c.counterpartyId].includes(teamId)||c.proposerId===c.counterpartyId||periodNumber(periodId)<periodNumber(c.startPeriod)||periodNumber(periodId)>periodNumber(c.endPeriod))return false;
  if(!Array.isArray(c.settledPeriods)||c.settledPeriods.filter(p=>p===periodId).length!==1||!Array.isArray(c.settlementHistory))return false;
  const h=c.settlementHistory.filter(s=>s?.periodId===periodId);
  const fields=['contractId','type','periodId','deliveredUnits','committedUnits','shortfallUnits','revenue','penalty','defaulted'];
  if(h.length!==1||!fields.every(k=>h[0][k]===v[k]))return false;
  if(!Number.isSafeInteger(t.committedUnits)||t.committedUnits<0||!Number.isSafeInteger(v.deliveredUnits)||v.deliveredUnits<0||v.deliveredUnits>t.committedUnits||!(t.unitPrice>0)||money(t.unitPrice)!==t.unitPrice||money(t.penaltyRate)!==t.penaltyRate||t.penaltyRate>2||!Number.isFinite(t.defaultThreshold)||t.defaultThreshold<0||t.defaultThreshold>1)return false;
  const shortfall=t.committedUnits-v.deliveredUnits;
  return v.committedUnits===t.committedUnits&&v.shortfallUnits===shortfall&&v.revenue===money(v.deliveredUnits*t.unitPrice)&&v.penalty===money(shortfall*t.unitPrice*t.penaltyRate)&&v.defaulted===(t.committedUnits>0&&shortfall/t.committedUnits>=t.defaultThreshold);
 }catch{return false;}
}
module.exports={verify,verifyTerms};
