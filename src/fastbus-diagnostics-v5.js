'use strict';
// Read-only diagnostics from settled fastbus results. Capacity is modeled saleable units,
// not measured seat-km utilization; no extrapolation of fixed vs variable cost.
const round=x=>Math.round(x*100)/100,sum=(a,f)=>a.reduce((n,x)=>n+f(x),0);
function quarter(h,row){
 if(row.financialCloseAudit?.status!=='reconciled')throw Error('unverified financial close');
 const b=row.byBusiness.find(x=>x.id==='fastbus'),rs=h.results.filter(x=>x.teamId===row.teamId&&x.businessId==='fastbus');
 if(!b){if(row.exited&&!rs.length)return null;throw Error('fastbus row missing');}
 if(rs.some(x=>![x.capacityUnits,x.servedUnits,x.recognizedRevenue,x.gmv,x.supplierSettlement,x.directCost,x.vehicleKm].every(n=>Number.isFinite(n)&&n>=0)||x.servedUnits>x.capacityUnits||x.recognizedRevenue!==x.gmv||x.supplierSettlement!==0))throw Error('fastbus source mismatch');
 const served=sum(rs,x=>x.servedUnits),capacity=sum(rs,x=>x.capacityUnits),revenue=round(sum(rs,x=>x.recognizedRevenue)/10000),cost=round(sum(rs,x=>x.directCost)/10000),dep=b.depreciationWan;
 if(served!==b.servedUnits||revenue!==b.revenueWan||cost!==b.costWan||!Number.isFinite(dep)||dep<0)throw Error('fastbus settled amount mismatch');
 const groups=(row.energyLedger?.groups??[]).filter(g=>g.businessId==='fastbus'),energy=round(sum(groups,g=>g.energyCostYuan)/10000);
 if(energy>cost||round(sum(groups,g=>g.directCostYuan)/10000)!==cost)throw Error('fastbus energy reconciliation');
 return {periodId:h.periodId,servedUnits:served,capacityUnits:capacity,vehicleKm:round(sum(rs,x=>x.vehicleKm)),revenueWan:revenue,directCostWan:cost,energyCostWan:energy,otherDirectCostWan:round(cost-energy),depreciationWan:dep,contributionWan:round(revenue-cost-dep)};
}
function aggregate(rows){
 const keys=['servedUnits','capacityUnits','vehicleKm','revenueWan','directCostWan','energyCostWan','otherDirectCostWan','depreciationWan','contributionWan'],valid=rows.filter(Boolean),x=Object.fromEntries(keys.map(k=>[k,round(sum(valid,r=>r[k]))]));
 if(round(x.revenueWan-x.directCostWan-x.depreciationWan)!==x.contributionWan||round(x.energyCostWan+x.otherDirectCostWan)!==x.directCostWan)throw Error('fastbus aggregate mismatch');
 return {...x,quarters:valid.length,excludedQuarters:rows.length-valid.length,saleableCapacityUtilizationPct:x.capacityUnits?round(x.servedUnits/x.capacityUnits*100):null,revenuePerServedYuan:x.servedUnits?round(x.revenueWan*10000/x.servedUnits):null,costPlusDepPerServedYuan:x.servedUnits?round((x.directCostWan+x.depreciationWan)*10000/x.servedUnits):null,revenueGapWan:round(Math.max(0,-x.contributionWan)),notice:'仅为已结算教学直接成本+折旧贡献，未含总部费用、税、融资或真实客座率；收入缺口不是提价建议。'};
}
module.exports={quarter,aggregate};
