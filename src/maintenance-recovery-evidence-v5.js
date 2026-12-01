'use strict';
// Observe the next settled quarter; never remove lifecycle/insurance downtime or mutate dispatch.
const periodId=p=>'Y'+(Math.floor((p-1)/4)+1)+'Q'+((p-1)%4+1);
function review({league,teamId,period,windows,records,proofHash,rosterHash}){
 const next=period+1,h=league.history?.[period],row=h?.rows?.filter(r=>r.teamId===teamId);
 return (windows??[]).map(w=>{
  const common={activityId:w.activityId,vehicleId:w.vehicleId,nextPeriod:next,accountingEffect:'none',causalRecoveryVerified:false};
  const status=(state,detail={})=>({...common,status:state,...detail});
  const rs=records.filter(r=>r.activityId===w.activityId);
  if(!rs.length)return status('completion_not_recorded');
  const r=rs[0];
  if(rs.length!==1||r.id!==JSON.stringify([teamId,period,w.activityId])||r.teamId!==teamId||r.period!==period||r.vehicleId!==w.vehicleId||r.proofHash!==proofHash||r.rosterHash!==rosterHash||r.status!=='completed_teaching'||r.accountingEffect!=='none'||r.additionalExpenseWan!==0||r.actualCompletionVerified!==false||r.day!==w.day||!Number.isSafeInteger(r.startMinute)||!Number.isSafeInteger(r.endMinute)||r.startMinute<w.startMinute||r.endMinute>w.endMinute||r.startMinute>=r.endMinute||r.minutes!==r.endMinute-r.startMinute)return status('review_required');
  if(league.period<next)return status(period>=league.config.years*4?'season_finished':'awaiting_next_close');
  if(h?.periodId!==periodId(next)||row?.length!==1||row[0].financialCloseAudit?.status!=='reconciled'||!Array.isArray(h.assignments))return status('review_required');
  const matches=h.assignments.filter(a=>a.vehicleId===w.vehicleId);
  if(matches.length>1||matches.some(a=>a.periodId!==periodId(next)))return status('review_required');
  // A sale or exit can change ownership. Never disclose another team's destination or claim a fault.
  if(!matches.length||matches[0].teamId!==teamId)return status('not_observed_in_own_dispatch');
  const a=matches[0],ledger=row[0].energyLedger;
  const km=ledger?.rows?.filter(x=>x.vehicleId===w.vehicleId);
  if(ledger?.teamId!==teamId||ledger.periodId!==periodId(next)||km?.length!==1||!Number.isFinite(km[0].km)||km[0].km<0||typeof a.businessId!=='string'||!a.businessId)return status('review_required');
  return status('assigned_next_quarter',{businessId:a.businessId,modeledKm:km[0].km});
 });
}
module.exports={review};
