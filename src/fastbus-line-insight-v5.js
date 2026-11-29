'use strict';
// Own settled fastbus economics only; never exposes rival offers or drafts.
const round=n=>Math.round(n*100)/100;
const sum=(a,f)=>a.reduce((n,x)=>n+f(x),0);
function build(league,teamId){
 if(!league.teams.some(t=>t.id===teamId))throw Error('企业不存在');
 const last=league.history.at(-1),base={readOnly:true,period:league.period,unit:'元',basis:'dedicated-quarter-modeled-not-actual'};
 if(!last)return {...base,status:'no-history',lines:[]};
 const pool=last.pools.find(p=>p.poolId==='short_trip_shared');
 if(!pool?.lines?.length)return {...base,status:'no-line-evidence',lines:[]};
 const rows=[];
 for(const l of pool.lines){
  const own=l.offers.filter(o=>o.teamId===teamId&&o.businessId==='fastbus'&&o.lineOperating);
  if(!own.length)continue;
  const capacity=sum(own,o=>o.capacityUnits),served=sum(own,o=>o.servedUnits),revenueYuan=round(sum(own,o=>o.revenueYuan)),costYuan=round(sum(own,o=>o.allocatedDirectCostYuan)),depreciationYuan=round(sum(own,o=>o.lineOperating.depreciationYuan));
  const contributionYuan=round(revenueYuan-costYuan-depreciationYuan);
  // A single common fare is necessary for meaningful aggregation of break-even passengers.
  const homogeneous=new Set(own.map(o=>o.price)).size===1,known=homogeneous&&own.every(o=>Number.isFinite(o.lineOperating.breakEvenPassengers));
  const breakEvenPassengers=known?sum(own,o=>o.lineOperating.breakEvenPassengers):null;
  const alerts=[];
  if(contributionYuan<0)alerts.push('NEGATIVE_CONTRIBUTION');
  if(breakEvenPassengers!==null&&breakEvenPassengers>capacity)alerts.push('BREAK_EVEN_ABOVE_CAPACITY');
  if(capacity>0&&served/capacity<.5)alerts.push('LOW_UTILIZATION');
  if(l.available>0&&l.unmet/l.available<.05&&capacity>served)alerts.push('LOW_UNMET_WITH_IDLE_CAPACITY');
  rows.push({lineId:l.id,origin:l.origin,destination:l.destination,distanceKm:l.distanceKm,vehicleCount:sum(own,o=>o.lineOperating.vehicleCount),capacity,served,revenueYuan,costYuan,depreciationYuan,contributionYuan,utilizationPct:capacity?round(served/capacity*100):null,breakEvenPassengers,breakEvenCapacityPct:capacity&&breakEvenPassengers!==null?round(breakEvenPassengers/capacity*100):null,publicMarket:{gross:l.gross,external:l.external,available:l.available,served:l.served,unmet:l.unmet},alerts});
 }
 return {...base,status:rows.length?'available':'no-own-line-evidence',lines:rows,limitations:['仅本组已结算逐车定线模型，不含未分配线路成本、总部、融资及税费；并非企业净利润。','低利用率和低未满足需求是教学诊断信号，不证明竞争过度或未来盈利。','盈亏平衡为分动力组向上取整合计，仅同票价且有完整证据时展示。','不读取对手私有报价，不自动改价、调度或审批。']};
}
module.exports={build};
