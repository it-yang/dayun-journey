'use strict';
// Read-only diagnostics from settled fastbus results. Capacity is modeled saleable units,
// not measured seat-km utilization; no extrapolation of fixed vs variable cost.
const round=x=>Math.round(x*100)/100,sum=(a,f)=>a.reduce((n,x)=>n+f(x),0);
function quarter(h,row){
 if(row.financialCloseAudit?.status!=='reconciled')throw Error('unverified financial close');
 const bs=row.byBusiness.filter(x=>x.id==='fastbus'),b=bs[0],rs=h.results.filter(x=>x.teamId===row.teamId&&x.businessId==='fastbus');
 if(bs.length>1)throw Error('duplicate fastbus row');
 if(!b){if(row.exited&&!rs.length)return null;throw Error('fastbus row missing');}
 if(rs.some(x=>x.revenuePolicy!=='ticket_gross'||![x.capacityUnits,x.servedUnits,x.recognizedRevenue,x.gmv,x.supplierSettlement,x.directCost,x.vehicleKm].every(n=>Number.isFinite(n)&&n>=0)||x.servedUnits>x.capacityUnits||x.recognizedRevenue!==x.gmv||x.supplierSettlement!==0))throw Error('fastbus source mismatch');
 const served=sum(rs,x=>x.servedUnits),capacity=sum(rs,x=>x.capacityUnits),revenue=round(sum(rs,x=>x.recognizedRevenue)/10000),cost=round(sum(rs,x=>x.directCost)/10000),dep=b.depreciationWan;
 if(served!==b.servedUnits||revenue!==b.revenueWan||cost!==b.costWan||!Number.isFinite(dep)||dep<0)throw Error('fastbus settled amount mismatch');
 const groups=(row.energyLedger?.groups??[]).filter(g=>g.businessId==='fastbus');
 if(groups.some(g=>![g.energyCostYuan,g.directCostYuan].every(n=>Number.isFinite(n)&&n>=0)||g.energyCostYuan>g.directCostYuan))throw Error('fastbus energy source mismatch');
 const energy=round(sum(groups,g=>g.energyCostYuan)/10000);
 if(energy>cost||round(sum(groups,g=>g.directCostYuan)/10000)!==cost)throw Error('fastbus energy reconciliation');
 return {periodId:h.periodId,servedUnits:served,capacityUnits:capacity,vehicleKm:round(sum(rs,x=>x.vehicleKm)),revenueWan:revenue,directCostWan:cost,energyCostWan:energy,otherDirectCostWan:round(cost-energy),depreciationWan:dep,contributionWan:round(revenue-cost-dep)};
}
function aggregate(rows){
 const keys=['servedUnits','capacityUnits','vehicleKm','revenueWan','directCostWan','energyCostWan','otherDirectCostWan','depreciationWan','contributionWan'],valid=rows.filter(Boolean),x=Object.fromEntries(keys.map(k=>[k,round(sum(valid,r=>r[k]))]));
 if(round(x.revenueWan-x.directCostWan-x.depreciationWan)!==x.contributionWan||round(x.energyCostWan+x.otherDirectCostWan)!==x.directCostWan)throw Error('fastbus aggregate mismatch');
 return {...x,quarters:valid.length,excludedQuarters:rows.length-valid.length,saleableCapacityUtilizationPct:x.capacityUnits?round(x.servedUnits/x.capacityUnits*100):null,revenuePerServedYuan:x.servedUnits?round(x.revenueWan*10000/x.servedUnits):null,costPlusDepPerServedYuan:x.servedUnits?round((x.directCostWan+x.depreciationWan)*10000/x.servedUnits):null,revenueGapWan:round(Math.max(0,-x.contributionWan)),contributionPerServedYuan:x.servedUnits?round(x.contributionWan*10000/x.servedUnits):null,energyShareOfDirectCostPct:x.directCostWan?round(x.energyCostWan/x.directCostWan*100):null,notice:'仅为已结算教学直接成本+折旧贡献，未含总部费用、税、融资或真实客座率；收入缺口不是提价建议。'};
}
// Read-only workspace projection. One incomplete quarter suppresses cumulative claims.
function history(league,teamId){
 const periods=league.history.map((h,i)=>{try{const expected=`Y${Math.floor(i/4)+1}Q${i%4+1}`;if(h.periodId!==expected)throw Error('fastbus quarter sequence mismatch');const rows=h.rows.filter(r=>r.teamId===teamId);if(rows.length!==1)throw Error('missing team close');const x=quarter(h,rows[0]);return {periodId:h.periodId,status:x?'verified':'exited',metrics:x};}catch{return {periodId:h.periodId,status:'review_required',metrics:null};}});
 if((league.period!==undefined&&league.period!==periods.length)||periods.some(p=>p.status==='review_required'))return {status:'review_required',periods,totals:null,notice:'部分历史结算无法核对，不汇总或补造快巴数据。'};
 try{return {status:periods.length?'verified':'not_settled',periods,totals:periods.length?aggregate(periods.map(p=>p.metrics)):null,notice:'只读原结算票务诊断；容量利用率并非真实客座率；不包含独立客户合同收入。'};}catch{return {status:'review_required',periods,totals:null,notice:'累计勾稽不通过，暂不汇总。'};}
}
module.exports={quarter,aggregate,history};
