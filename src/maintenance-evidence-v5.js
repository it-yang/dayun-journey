'use strict';
// Read-only evidence of modeled quarter service, not actual maintenance completion.
const round=n=>Math.round((n+Number.EPSILON)*100)/100;
const amount=n=>Number.isFinite(n)&&n>=0&&Number.isSafeInteger(Math.round(n*100));
function review({period,teamId,history,row,policy,journals}){
 const periodId=`Y${Math.floor((period-1)/4)+1}Q${(period-1)%4+1}`;
 const pending=()=>({status:'review_required',periodId,expenseWan:null,jobs:[],actualCompletionVerified:false});
 if(!policy)return {status:'not_enabled',periodId,expenseWan:null,jobs:[],actualCompletionVerified:false};
 if(!Number.isSafeInteger(period)||period<1||history?.periodId!==periodId||!Array.isArray(history.rows)||history.rows.filter(r=>r?.teamId===teamId).length!==1||row?.teamId!==teamId)return pending();
 const life=row.lifecycleSummary;
 if(!life&&row.exited===true)return {status:'no_operating_evidence_after_exit',periodId,expenseWan:null,jobs:[],actualCompletionVerified:false};
 const ledger=row.energyLedger,idle=ledger?.fleetCostAudit?.idleRows,active=ledger?.rows;
 if(!life||life.source!=='teaching-lifecycle-not-actual'||life.postingPolicy!=='included-once-in-operating-expenses'||row.financialCloseAudit?.status!=='reconciled'||!Array.isArray(life.jobs)||!amount(life.expenseWan)||!Array.isArray(idle)||!Array.isArray(active)||!Array.isArray(history.assignments)||ledger.teamId!==teamId||ledger.periodId!==periodId||!Array.isArray(journals))return pending();
 const seen=new Set(),vehicles=new Set();let total=0;
 for(const j of life.jobs){
  if(!j||typeof j.vehicleId!=='string'||!j.vehicleId||j.period!==period||!amount(j.expenseWan))return pending();
  const expected=j.kind==='preventive-service'?policy.maintenanceServiceWan:j.kind==='battery-exchange-service'?policy.batteryExchangeServiceWan:null;
  const key=JSON.stringify([j.vehicleId,j.kind]),idleMatches=idle.filter(v=>v?.vehicleId===j.vehicleId);
  if(!amount(expected)||j.expenseWan!==expected||seen.has(key)||idleMatches.length!==1||active.some(v=>v?.vehicleId===j.vehicleId)||history.assignments.some(v=>v?.vehicleId===j.vehicleId)||j.kind==='battery-exchange-service'&&idleMatches[0].propulsion!=='electric')return pending();
  seen.add(key);vehicles.add(j.vehicleId);total+=j.expenseWan;
 }
 // The lifecycle engine blocks the union of maintenance, exchange and modeled accident vehicles.
 const insurance=life.insurance,accidents=new Set();
 if(policy.insurance!==undefined){
  if(!insurance||insurance.source!=='teaching-prior-quarter-exposure-not-actual-claims'||!Array.isArray(insurance.claims))return pending();
  for(const c of insurance.claims){
   if(!c||typeof c.vehicleId!=='string'||!c.vehicleId||c.period!==period||c.downtime!=='one-modeled-quarter'||accidents.has(c.vehicleId)||idle.filter(v=>v?.vehicleId===c.vehicleId).length!==1||active.some(v=>v?.vehicleId===c.vehicleId)||history.assignments.some(v=>v?.vehicleId===c.vehicleId))return pending();
   accidents.add(c.vehicleId);vehicles.add(c.vehicleId);
  }
  if(insurance.blockedVehicles!==accidents.size)return pending();
 }else if(insurance!==undefined)return pending();
 if(!amount(total)||round(total)!==life.expenseWan||life.blockedVehicles!==vehicles.size||!Number.isSafeInteger(ledger.fleetCostAudit.fleetCount)||vehicles.size>ledger.fleetCostAudit.fleetCount)return pending();
 const refs=row.operatingJournalSummary;
 if(refs?.periodId!==periodId||refs.teamId!==teamId||refs.reconciled!==true||!Array.isArray(refs.journalIds))return pending();
 function expenseVoucher(kind){
  const id=`OP:${periodId}:${teamId}:${kind}`,source=journals.filter(j=>j?.id===id),count=refs.journalIds.filter(x=>x===id).length;
  if(!source.length)return count?null:{amount:0,id:null};
  if(source.length!==1||count!==1)return null;
  const j=source[0],es=j.entries;
  if(j.periodId!==periodId||j.source!=='modeled-operating-quarter'||j.moneyUnit!=='万元'||!Array.isArray(es)||es.length!==2)return null;
  const debit=es.find(e=>e?.teamId===teamId&&e.account==='OperatingExpense'&&e.side==='debit'),credit=es.find(e=>e?.teamId===teamId&&e.account==='Cash'&&e.side==='credit');
  if(!amount(debit?.amount)||debit.amount<=0||round(debit.amount)!==debit.amount||debit.amount!==credit?.amount)return null;
  return {amount:debit.amount,id};
 }
 const base=expenseVoucher('operatingExpenses'),service=expenseVoucher('maintenance-service'),rent=expenseVoucher('battery-rental');
 if(!base||!service||!rent)return pending();
 const split=refs.maintenanceServiceExpenseWan!==undefined;
 if(split){if(refs.maintenanceServiceExpenseWan!==life.expenseWan||service.amount!==life.expenseWan)return pending();}
 else if(service.id||base.amount<life.expenseWan)return pending();
 const rental=row.batteryAsset?.rentalExpenseWan;
 if(rental!==undefined){if(!amount(rental)||refs.batteryRentalExpenseWan!==rental||rent.amount!==rental)return pending();}
 else if(rent.id||refs.batteryRentalExpenseWan!==undefined)return pending();
 const aggregate=round(base.amount+service.amount+rent.amount);
 return {status:'modeled_reconciled',periodId,expenseWan:life.expenseWan,aggregateOperatingExpenseWan:aggregate,jobs:life.jobs.map(j=>({vehicleId:j.vehicleId,kind:j.kind,expenseWan:j.expenseWan,modeledQuarterDowntime:true})),actualCompletionVerified:false,...(split?{maintenanceVoucherId:service.id,postingBasis:'separate-modeled-maintenance-voucher'}:{}),notice:split?'逐车季度模型与冻结政策、停运和独立维修费用凭证一致；不代表实际日期工单完工。':'逐车季度模型与冻结政策、停运和汇总经营费用凭证一致；没有独立维修付款凭证，不代表实际工单完工。'};
}
module.exports={review};
