'use strict';
// Final legal-entity metrics: rederive from audited opening and posted closing, never mutate old segment metrics.
const F=require('./finance'),A=require('./quarter-close-audit');
function project(row,journals,taxRate){
 const unavailable=reason=>({status:'review_required',reason,metrics:null});
 try{
 const audit=row?.financialCloseAudit;if(audit?.status!=='reconciled'||!Array.isArray(audit.openingJournal?.entries)||!Array.isArray(journals))return unavailable('CLOSE_EVIDENCE_MISSING');
 const openingJournal=audit.openingJournal;
 if(audit.teamId!==row.teamId||!/^Y(?:[1-9]|10)Q[1-4]$/.test(audit.periodId)||openingJournal.periodId!==audit.periodId||openingJournal.id!==`OPEN:${audit.periodId}:${row.teamId}`||openingJournal.source!=='period-opening-snapshot-not-posted'||new Set(openingJournal.entries.map(e=>e?.account)).size!==openingJournal.entries.length)return unavailable('OPENING_IDENTITY_INVALID');
 const signs=A.balanceSigns,opening=Object.fromEntries(Object.keys(signs).map(k=>[k,0])),cents=n=>Math.round(n*100);
 for(const e of audit.openingJournal.entries){if(e.teamId!==row.teamId||!Object.hasOwn(signs,e.account)||!['debit','credit'].includes(e.side)||!Number.isFinite(e.amount)||e.amount<=0||!Number.isSafeInteger(cents(e.amount))||Math.abs(e.amount*100-cents(e.amount))>1e-5)return unavailable('OPENING_EVIDENCE_INVALID');opening[e.account]+=signs[e.account]*(e.side==='debit'?1:-1)*cents(e.amount);}
 for(const k of Object.keys(opening))opening[k]/=100;
 const o=F.normalizeBS(opening),b=row.statements.balanceSheet,i=row.statements.incomeStatement,cf=row.statements.cashFlow;
 if(o.balanceDifference!==0||!Object.keys(signs).every(k=>Number.isFinite(b[k]))||![i.revenue,i.operatingProfit,i.netProfit,cf.operatingCashFlow].every(Number.isFinite)||Object.entries(F.normalizeBS(b)).some(([k,v])=>!Number.isFinite(b[k])||cents(b[k])!==cents(v)))return unavailable('BALANCE_INVALID');
 const js=journals.filter(j=>j.periodId===audit.periodId);
 if(new Set(js.map(j=>j.id)).size!==js.length||A.auditTeam({teamId:row.teamId,periodId:audit.periodId,opening:o,row,journals:js}).status!=='reconciled')return unavailable('POSTED_CLOSE_MISMATCH');
 // EBIT is a derived value, so check independently of the mapped ledger fields.
 if(cents(i.operatingProfit)!==cents(i.revenue)-cents(i.directCost)-cents(i.operatingExpenses)-cents(i.depreciation))return unavailable('EBIT_MISMATCH');
 const result=F.capitalEfficiencyMetrics({openingBalanceSheet:o,closingBalanceSheet:b,incomeStatement:i,cashFlow:cf,taxRate});
 return {...result,status:'verified',periodId:audit.periodId,basis:'post_transaction_legal_entity',notice:'最终法人关账指标；期初期末平均余额，非年化。季度末股权/资本交易会影响平均值；分业务仍为交易前估算。'};
 }catch{return unavailable('CAPITAL_EVIDENCE_INVALID');}
}
module.exports={project};
