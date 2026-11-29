'use strict';
// Read-only settled route portfolio; never posts accounting or changes capacity.
const E=require('./business-economics');
const sum=(rs,f)=>rs.reduce((n,r)=>n+f(r),0),round=x=>Math.round(x*100)/100;
function view(state,teamId){
 const s=state.league,h=s.history.at(-1),policy=s.config.lineMarketPolicy;
 if(!policy||policy.vehicleRouting!=='dedicated-quarter'||!h)return null;
 const row=h.rows.find(r=>r.teamId===teamId);if(!row)throw Error('未知企业');
 const review=state.reviews.find(r=>r.period===s.period),plan=review?.decisions.find(d=>d.teamId===teamId)?.plan;
 const businesses=[],lines=[];
 for(const [poolId,definitions] of Object.entries(policy.pools)){
  const pool=h.pools.find(p=>p.poolId===poolId);if(!pool?.lines)continue;
  for(const b of E.CATALOG.businesses.filter(b=>b.marketPoolId===poolId&&b.revenuePolicy==='ticket_gross'&&s.snapshot.businesses[b.id].fleet.initialVehicles!=null)){
   const actual=row.byBusiness.find(x=>x.id===b.id);if(!actual)continue;
   const current=[];
   for(const l of definitions){const settled=pool.lines.find(x=>x.id===l.id);if(!settled)throw Error('线路结算缺失');
    const offers=settled.offers.filter(o=>o.teamId===teamId&&o.businessId===b.id&&o.lineOperating),key=b.id+':'+l.id;
    const qty=sum(offers,o=>o.servedUnits),cap=sum(offers,o=>o.capacityUnits),vehicles=sum(offers,o=>o.lineOperating.vehicleCount);
    const revenue=round(sum(offers,o=>o.revenueYuan)),cost=round(sum(offers,o=>o.allocatedDirectCostYuan)),dep=round(sum(offers,o=>o.lineOperating.depreciationYuan));
    const variable=round(sum(offers,o=>o.lineOperating.costBreakdownYuan.variable+o.lineOperating.costBreakdownYuan.delivery));
    const unitMargin=qty?(revenue-variable)/qty:null, fixed=round(cost-variable+dep);
    const breakEven=qty&&unitMargin>0?Math.ceil(fixed/unitMargin):null;
    const weight=plan?.lineWeights?.[key]??null,trips=plan?.lineTrips?.[key]??null;
    const status=!actual.active?'locked':weight===0?'closed':cap>0?'operating':vehicles?'zero_capacity':'no_fleet';
    const item={key,businessId:b.id,businessName:b.name,lineId:l.id,origin:l.origin,destination:l.destination,distanceKm:l.distanceKm,status,approvedWeight:weight,approvedTrips:trips,vehicles,capacityUnits:cap,servedUnits:qty,vehicleKm:round(sum(offers,o=>o.lineOperating.vehicleKm)),revenueYuan:revenue,directCostYuan:cost,depreciationYuan:dep,contributionYuan:round(revenue-cost-dep),utilizationPct:cap?round(qty/cap*100):null,breakEvenPassengers:breakEven,breakEvenCapacityPct:breakEven!==null&&cap?round(breakEven/cap*100):null};
    current.push(item);lines.push(item);
   }
   const unallocated={revenueYuan:round(actual.revenueWan*10000-sum(current,l=>l.revenueYuan)),directCostYuan:round(actual.costWan*10000-sum(current,l=>l.directCostYuan)),depreciationYuan:round(actual.depreciationWan*10000-sum(current,l=>l.depreciationYuan)),servedUnits:actual.servedUnits-sum(current,l=>l.servedUnits)};
   businesses.push({businessId:b.id,businessName:b.name,active:actual.active,unallocated,scope:'business-close-minus-dedicated-lines; includes unassigned/closed fleet, rounding and possible transaction adjustment'});
  }
 }
 return {periodId:h.periodId,basis:'settled-dedicated-line-operating-before-transaction-adjustments',lines,businesses,warning:'仅本组已结算线路直接贡献；不含总部、网络营销、利息、税费及交易层调整。盈亏平衡按已成交单位边际贡献估算，零成交或负边际贡献不计算；停线仍可能承担固定成本。'};
}
module.exports={view};
