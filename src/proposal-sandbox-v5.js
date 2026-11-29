'use strict';
// Read-only sandbox for an open-text hypothesis paired with explicitly bounded inputs.
// Natural language is never executed. No external model or actual transaction is invoked.
const G=require('./governance'),L=require('./league');
const round=n=>Math.round(n*100)/100;
const fields=['prices','weights','service','buy','linePrices','lineWeights','lineTrips','marketingExtraWan','trainingWan','aiInvestment','networkInvestmentWan'];
function fail(ok,msg,code='INVALID'){if(!ok)throw Object.assign(Error(msg),{code});}
function compare(s,key,request){
 const a=G.authenticate(s,key);fail(!a.host,'仅本组学员可推演','FORBIDDEN');
 fail(request&&typeof request==='object'&&!Array.isArray(request)&&request.kind==='proposal'&&Object.keys(request).every(k=>['kind','hypothesis','patch','expectedPeriod','revision'].includes(k)),'提案参数非法');
 const l=s.league,g=s.teams[a.teamId],period=l.period+1,own=l.teams.find(t=>t.id===a.teamId);
 fail(period<=l.config.years*4,'赛季已结束');
 fail(own.status!=='exited'&&own.crisisPhase==='normal','退出或危机保护企业暂不支持推演','FORBIDDEN');
 fail(request.expectedPeriod===period&&request.revision===g.revision,'季度或草稿已变化','CONFLICT');
 fail(!g.proposal&&!g.submitted,'已有正式提案或提交，请先处理正式流程','CONFLICT');
 fail(typeof request.hypothesis==='string'&&request.hypothesis.trim().length>0&&request.hypothesis.length<=500,'经营假设须为1–500字');
 const patch=request.patch;
 fail(patch&&typeof patch==='object'&&!Array.isArray(patch)&&Object.keys(patch).length>0&&Object.keys(patch).every(k=>fields.includes(k)),'仅支持明确的经营字段；禁止合同、资本交易及未知字段');
 // Validate against the existing authoritative edit and role rules on an isolated copy.
 // This validates price bounds, active businesses, line permissions, procurement and optional policies.
 const isolated=structuredClone(s);
 const edited=G.transition(isolated,key,{action:'edit',expectedPeriod:period,revision:g.revision,patch:structuredClone(patch)});
 const baseline=structuredClone(g.draft),candidate=structuredClone(edited.teams[a.teamId].draft);
 const sandbox=L.initial(l.config,l.snapshot);sandbox.period=l.period;
 sandbox.teams=sandbox.teams.map(t=>t.id===a.teamId?structuredClone(own):t);
 const last=l.history.at(-1);if(last)sandbox.history=[{rows:structuredClone(last.rows.filter(r=>r.teamId===a.teamId))}];
 const opponents=L.plans(sandbox,period,'equal');
 function run(id,label,plan,event){
  try{
   const h=L.runQuarter(structuredClone(sandbox),opponents.map(p=>structuredClone(p.teamId===a.teamId?plan:p)),event).history.at(-1);
   const r=h.rows.find(r=>r.teamId===a.teamId),f=r.statements;
   const businesses=r.byBusiness.map(b=>({id:b.id,active:b.active,servedUnits:b.servedUnits,revenueWan:b.revenueWan,costWan:b.costWan,depreciationWan:b.depreciationWan,contributionWan:round(b.revenueWan-b.costWan-b.depreciationWan)}));
   return {id,label,status:'simulated',netProfitWan:f.incomeStatement.netProfit,revenueWan:f.incomeStatement.revenue,operatingCashFlowWan:f.cashFlow.operatingCashFlow,closingCashWan:f.balanceSheet.cash,closingDebtWan:f.balanceSheet.debt,balanceDifferenceWan:Object.is(f.balanceSheet.balanceDifference,-0)?0:f.balanceSheet.balanceDifference,businesses,fastbus:businesses.find(b=>b.id==='fastbus')};
  }catch(e){return {id,label,status:'unavailable',reason:'经营引擎未能完成该假设下的结算，不得作为可执行结论'};}
 }
 const event=structuredClone(s.event),stress={...event,demand:(event.demand??1)*.8};
 const scenarios=[run('baseline','当前草稿',baseline,event),run('proposal','创新假设方案',candidate,event),run('stress','创新方案 · 需求再降20%',candidate,stress)];
 for(const x of scenarios)if(x.status==='simulated'&&scenarios[0].status==='simulated')x.deltaProfitWan=round(x.netProfitWan-scenarios[0].netProfitWan);
 return {source:'local-open-proposal-sandbox',readOnly:true,teamId:a.teamId,period,revision:g.revision,parameterHash:l.parameterHash,hypothesis:request.hypothesis.trim(),patch:structuredClone(patch),scenarios,limitations:['自由文本仅记录假设，规则引擎仅计算明确输入的经营字段；不自动理解或执行文本。','本组实际资源与七个合成均衡对手；不读取对手私有资产、草稿、历史。','仅下一季度经营引擎；不含期末合同、资本交易、清算及集团合并。','不采纳、不修改草稿、不投票、不提交、不结算。若决定采纳，请返回治理中心，按权限录入并正式审批。','新业务独立损益另归AUD-03；外部AI生成与授权归AUD-19。']};
}
module.exports={compare};
