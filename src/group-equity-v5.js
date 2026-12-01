'use strict';
// Reporting only: source journal movements, never a balancing plug or an extra posting.
const A=require('./quarter-close-audit');
const F=require('./finance');
const cents=n=>Math.round(n*100), money=n=>n/100;
function entity(row,journals){
 const movement={shareCapital:0,retainedEarnings:0,otherEquity:0},sources=[];
 for(const j of journals)for(const e of j.entries){if(e.teamId!==row.teamId)continue;const a=A.canonicalAccount(e,j);if(!Object.hasOwn(movement,a))continue;if(!Number.isFinite(e.amount)||e.amount<0||!Number.isSafeInteger(cents(e.amount))||Math.abs(e.amount-money(cents(e.amount)))>1e-8||!['credit','debit'].includes(e.side))throw Error('invalid equity movement source');const n=cents(e.amount)*(e.side==='credit'?1:-1);movement[a]+=n;sources.push({journalId:j.id,account:a,amount:money(n)});}
 const opening=Object.fromEntries(row.financialCloseAudit.openingJournal.entries.map(e=>[e.account,e.amount*(e.side==='debit'?1:-1)*A.balanceSigns[e.account]]));
 const closing=row.statements.balanceSheet;
 const report=F.equityMovementStatement({opening,closing,netProfit:row.statements.incomeStatement.netProfit,movements:{shareCapitalAdjustments:money(movement.shareCapital),retainedEarningsAdjustments:money(movement.retainedEarnings),otherEquityMovements:money(movement.otherEquity)}});
 return {teamId:row.teamId,...report,sourceMovements:sources,netDirectMovement:money(Object.values(movement).reduce((a,b)=>a+b,0))};
}
function derive({tx,rows,prev,report,periodId}){
 const journals=tx.ledger.journals.filter(j=>j.periodId===periodId);
 const entities=rows.map(r=>entity(r,journals));
 const groupMove=entities.reduce((n,e)=>n+cents(e.netDirectMovement),0);
 const nciMove=report.subsidiaries.reduce((n,s)=>n+Math.round(cents(entities.find(e=>e.teamId===s.companyId).netDirectMovement)*(100-s.ownershipPct)/100),0);
 function line(open,profit,move,close){const difference=cents(close)-cents(open)-cents(profit)-move;return {opening:open,netProfit:profit,directEquityMovements:money(move),closing:close,difference:money(difference)};}
 const total=line(prev.balanceSheet.totalEquity,report.incomeStatement.netProfit,groupMove,report.balanceSheet.totalEquity);
 const nci=line(prev.totalNci,report.incomeStatement.profitAttributableToNci,nciMove,report.totalNci);
 const parent=line(prev.equityAttributableToParent,report.incomeStatement.profitAttributableToParent,groupMove-nciMove,report.equityAttributableToParent);
 // Proportional NCI rounds independently for each subsidiary at beginning/end and profit.
 const tolerance=report.subsidiaries.length*0.02;
 const ok=total.difference===0&&Math.abs(nci.difference)<=tolerance&&Math.abs(parent.difference)<=tolerance;
 return {status:ok?'reconciled':'review_required',periodId,total,nci,parent,entities,roundingTolerance:tolerance,basis:'period source journals; stable control scope only; direct equity movements are not inferred from balance residual'};
}
module.exports={entity,derive};
