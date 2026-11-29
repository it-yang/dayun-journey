'use strict';
// Read-only counterfactual, deliberately independent of opponents' private state.
const G=require('./governance'),L=require('./league'),E=require('./business-economics');
const round=n=>Math.round(n*100)/100;
function fail(ok,msg,code='INVALID'){if(!ok)throw Object.assign(Error(msg),{code});}
function compare(s,key,request={}){
 const a=G.authenticate(s,key);fail(!a.host,'仅本组学员可推演','FORBIDDEN');
 fail(request&&typeof request==='object'&&!Array.isArray(request)&&Object.keys(request).every(k=>['businessId','lineId','expectedPeriod','revision'].includes(k)),'推演参数非法');
 const l=s.league,g=s.teams[a.teamId],p=l.period+1,own=l.teams.find(t=>t.id===a.teamId);
 fail(p<=l.config.years*4,'赛季已结束');fail(own.status!=='exited'&&own.crisisPhase==='normal','退出或危机保护企业暂不支持推演','FORBIDDEN');
 fail(request.expectedPeriod===undefined||request.expectedPeriod===p,'季度已变化','CONFLICT');fail(request.revision===undefined||request.revision===g.revision,'草稿已变化','CONFLICT');
 const businessId=request.businessId??(Object.hasOwn(g.draft.prices,'fastbus')?'fastbus':'county_route');
 const b=E.CATALOG.businesses.find(x=>x.id===businessId);fail(b?.revenuePolicy==='ticket_gross'&&Object.hasOwn(g.draft.prices,businessId),'仅支持已解锁票务业务');
 const lineId=request.lineId??null;const lines=l.config.lineMarketPolicy?.pools?.[b.marketPoolId]??[];fail(lineId===null||lines.some(x=>x.id===lineId),'线路不属于目标业务');
 const lineKey=lineId===null?null:`${businessId}:${lineId}`,bounds=l.snapshot.businesses[businessId].price,draft=structuredClone(g.submitted?.plan??g.draft),base=lineKey?(draft.linePrices?.[lineKey]??draft.prices[businessId]):draft.prices[businessId];
 // Reconstruct seven synthetic opponents from the public starting configuration, never read their current assets, plans, histories, or scores.
 const sandbox=L.initial(l.config,l.snapshot);sandbox.period=l.period;sandbox.teams=sandbox.teams.map(t=>t.id===a.teamId?structuredClone(own):t);
 const last=l.history.at(-1);if(last)sandbox.history=[{rows:structuredClone(last.rows.filter(r=>r.teamId===a.teamId))}];
 const plans=L.plans(sandbox,p,'equal'),event=structuredClone(s.event),cases=[['baseline','当前草稿',1,1],['lower','票价下调10%',.9,1],['higher','票价上调10%',1.1,1],['stress','需求下降20%',1,.8]];
 const scenarios=cases.map(([id,label,mult,demand])=>{
  const plan=structuredClone(draft),price=Math.max(bounds.minPrice,Math.min(bounds.maxPrice,round(base*mult)));
  if(lineKey){if(mult!==1)plan.linePrices={...plan.linePrices,[lineKey]:price};}else{plan.prices[businessId]=price;if(mult!==1&&plan.linePrices)for(const k of Object.keys(plan.linePrices))if(k.startsWith(businessId+':'))plan.linePrices[k]=Math.max(bounds.minPrice,Math.min(bounds.maxPrice,round(plan.linePrices[k]*mult)));}
  const inputs=plans.map(x=>x.teamId===a.teamId?plan:structuredClone(x)),shock={...event,demand:(event.demand??1)*demand};
  try{const next=L.runQuarter(sandbox,inputs,shock),h=next.history.at(-1),r=h.rows.find(r=>r.teamId===a.teamId),f=r.statements,br=r.byBusiness.find(x=>x.id===businessId),fast=r.byBusiness.find(x=>x.id==='fastbus'),pool=h.pools.find(x=>x.poolId===b.marketPoolId),offers=(pool?.lines??[]).filter(x=>!lineId||x.id===lineId).flatMap(x=>x.offers??[]).filter(x=>x.teamId===a.teamId&&x.businessId===businessId),line=lineId?{servedUnits:offers.reduce((n,x)=>n+x.servedUnits,0),revenueWan:round(offers.reduce((n,x)=>n+(x.revenueYuan??0),0)/10000)}:null;
   return {id,label,priceYuan:price,demandMultiplier:shock.demand,status:'simulated',revenueWan:f.incomeStatement.revenue,netProfitWan:f.incomeStatement.netProfit,operatingCashFlowWan:f.cashFlow.operatingCashFlow,closingCashWan:f.balanceSheet.cash,closingDebtWan:f.balanceSheet.debt,balanceDifferenceWan:f.balanceSheet.balanceDifference,business:{servedUnits:br?.servedUnits??0,revenueWan:br?.revenueWan??0,directContributionWan:round((br?.revenueWan??0)-(br?.costWan??0)-(br?.depreciationWan??0))},fastbus:{servedUnits:fast?.servedUnits??0,revenueWan:fast?.revenueWan??0},line};
  }catch(e){return {id,label,priceYuan:price,demandMultiplier:shock.demand,status:'unavailable',reason:'经营引擎未能完成该假设下的结算；不得作为可执行建议'};}
 });
 const baseline=scenarios[0];for(const x of scenarios)if(x.status==='simulated'&&baseline.status==='simulated')x.deltaProfitWan=round(x.netProfitWan-baseline.netProfitWan);
 return {source:'local-counterfactual-engine',teamId:a.teamId,period:p,revision:g.revision,parameterHash:l.parameterHash,businessId,lineId,scenarios,limitations:['仅推演下一季度，使用本组现有车辆、财务和草稿；七个对手为公开初始资源及均衡策略的合成企业，不读取其真实资产、草稿或历史。','使用已发布事件；压力情景额外降低需求20%。实际对手策略与市场事件可能变化。','只执行季度经营引擎，不执行合同、集团内部融资、资本交易、清算及合并财务等期末交易层；并非正式结算或财务预测。','票价受上下限约束；变更全业务报价时同比调整已有单线覆盖价。','结果只读，不发送外部模型，不采纳、不投票、不结算。']};
}
module.exports={compare};
