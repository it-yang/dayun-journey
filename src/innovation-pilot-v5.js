'use strict';
// Shared bounded teaching market; official posting is owned solely by league/quarterly-transactions.
const ids=Array.from({length:8},(_,i)=>'T'+(i+1));
const fail=(ok,msg)=>{if(!ok)throw Error(msg)};
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
function validatePolicy(p){
 const keys=['version','source','marketId','unit','quarterDemand','minPriceYuan','maxPriceYuan','variableCostYuan','fixedCostYuan','maxCapacity','maxQuarterCostYuan'];
 const repeat=p?.version==='innovation-pilot-v2';fail(exact(p,repeat?[...keys,'retentionRatePct']:keys),'创新教学市场参数不完整');if(repeat)fail(integer(p.retentionRatePct,0,100),'复购比例非法');
 fail(['innovation-pilot-v1','innovation-pilot-v2'].includes(p.version)&&p.source==='teaching-assumption'&&p.marketId==='innovation_luggage_storage'&&p.unit==='寄存单','仅支持独立行李寄存教学市场，不得使用客运票务或既有业务市场');
 for(const k of ['quarterDemand','maxCapacity'])fail(integer(p[k],1,1000000),'市场需求或容量非法');
 for(const k of ['minPriceYuan','maxPriceYuan','variableCostYuan','fixedCostYuan','maxQuarterCostYuan'])fail(integer(p[k],0,100000000),'金额非法 '+k);
 fail(p.minPriceYuan>0&&p.minPriceYuan<=p.maxPriceYuan&&p.maxQuarterCostYuan>=p.fixedCostYuan,'价格或预算边界非法');
}
function budgetWan(policy,proposal,cashWan){
 if(proposal===undefined||proposal===null)return 0;
 fail(!!policy,'未启用创新业务');validatePolicy(policy);
 fail(exact(proposal,['hypothesis','priceYuan','capacity']),'创新提案字段非法');
 fail(typeof proposal.hypothesis==='string'&&proposal.hypothesis.trim().length>0&&proposal.hypothesis.length<=500,'创新假设须为1–500字');
 fail(integer(proposal.priceYuan,policy.minPriceYuan,policy.maxPriceYuan)&&integer(proposal.capacity,1,policy.maxCapacity),'创新报价或供给越界');
 const yuan=policy.fixedCostYuan+policy.variableCostYuan*proposal.capacity;
 const reserve=Math.ceil(yuan/100)/100;
 fail(yuan<=policy.maxQuarterCostYuan&&Number.isFinite(cashWan)&&reserve<=cashWan,'创新最坏成本超过现金预算或政策上限');
 return reserve;
}
function evaluate(policy,offers,{period=1,demandMultiplier=1,priorServed={}}={}){
 validatePolicy(policy);fail(integer(period,1,40)&&Number.isFinite(demandMultiplier)&&demandMultiplier>=0&&demandMultiplier<=5,'季度或需求倍率非法');
 fail(Array.isArray(offers)&&offers.length===8&&new Set(offers.map(x=>x?.teamId)).size===8,'必须提供八组独立报价');
 const byId=new Map();
 for(const x of offers){
  fail(exact(x,['teamId','cashBudgetYuan','proposal'])&&ids.includes(x.teamId)&&integer(x.cashBudgetYuan,0,1000000000000),'企业或预算非法');
  const q=x.proposal;if(q!==null){
   fail(exact(q,['hypothesis','priceYuan','capacity']),'创新提案字段非法');
   fail(typeof q.hypothesis==='string'&&q.hypothesis.trim().length>0&&q.hypothesis.length<=500,'创新假设须为1–500字');
   fail(integer(q.priceYuan,policy.minPriceYuan,policy.maxPriceYuan)&&integer(q.capacity,1,policy.maxCapacity),'创新报价或供给越界');
   fail(policy.fixedCostYuan+policy.variableCostYuan*q.capacity<=Math.min(x.cashBudgetYuan,policy.maxQuarterCostYuan),'创新最坏成本超过现金预算或政策上限');
  }byId.set(x.teamId,x);
 }
 const demand=Math.floor(policy.quarterDemand*demandMultiplier),rotation=(period-1)%8,order=[...ids.slice(rotation),...ids.slice(0,rotation)];
 // Same integer, capacity-bounded allocator used by existing quarterly markets.
 const bids=order.map(id=>{const q=byId.get(id).proposal;return {cap:q?.capacity??0,factor:1,weight:q?policy.maxPriceYuan/q.priceYuan:0}});
 const allocate=require('./league').allocate,repeat=policy.version==='innovation-pilot-v2';
 // Prior settled units are only a proxy for potential repeat orders, never extra demand or named customers.
 if(repeat)fail(priorServed&&typeof priorServed==='object'&&!Array.isArray(priorServed)&&Object.entries(priorServed).every(([id,n])=>ids.includes(id)&&integer(n,0,1000000)),'上季成交证据非法');
 const eligible=order.map((id,i)=>repeat?Math.min(bids[i].cap,Math.floor((priorServed[id]??0)*policy.retentionRatePct/100)):0);
 const reserved=repeat?allocate(demand,eligible.map(cap=>({cap,factor:1,weight:cap}))):{alloc:order.map(()=>0),remaining:demand};
 const fresh=allocate(reserved.remaining,bids.map((b,i)=>({...b,cap:b.cap-reserved.alloc[i]})));
 const allocation={alloc:fresh.alloc.map((n,i)=>n+reserved.alloc[i]),remaining:fresh.remaining};
 const rows=order.map((id,i)=>{const q=byId.get(id).proposal,served=allocation.alloc[i],revenueYuan=served*(q?.priceYuan??0),variableCostYuan=served*policy.variableCostYuan,fixedCostYuan=q?policy.fixedCostYuan:0,costYuan=variableCostYuan+fixedCostYuan;
  return {teamId:id,marketId:policy.marketId,unit:policy.unit,hypothesis:q?.hypothesis.trim()??null,capacity:q?.capacity??0,servedUnits:served,...(repeat?{priorServedUnits:priorServed[id]??0,repeatEligibleUnits:eligible[i],repeatServedUnits:reserved.alloc[i],competitiveServedUnits:fresh.alloc[i]}:{}),revenueYuan,variableCostYuan,fixedCostYuan,costYuan,contributionYuan:revenueYuan-costYuan};
 }).sort((a,b)=>ids.indexOf(a.teamId)-ids.indexOf(b.teamId));
 const served=rows.reduce((n,r)=>n+r.servedUnits,0);fail(served+allocation.remaining===demand,'创新市场需求不守恒');
 return {source:'local-innovation-pilot-preview',readOnly:true,accountingBasis:'pre-tax incremental contribution only; not posted',marketId:policy.marketId,period,demand,served,unmet:allocation.remaining,rows};
}
function settleMarket(league,plans,event,period){
 const policy=league.config.innovationPilotPolicy;
 for(const t of league.teams){
  const plan=plans.find(x=>x.teamId===t.id);fail(!!plan,'缺失小组');
  if(plan.innovationProposal!=null)fail(t.status!=='exited'&&t.crisisPhase==='normal','退出或危机企业不可新增创新业务');
  budgetWan(policy,plan.innovationProposal,t.balance.cash);
 }
 if(!policy)return null;
 const offers=league.teams.map(t=>({teamId:t.id,cashBudgetYuan:Math.max(0,Math.min(1000000000000,Math.floor(t.balance.cash*10000+1e-6))),proposal:plans.find(x=>x.teamId===t.id).innovationProposal??null}));
 const priorServed=policy.version==='innovation-pilot-v2'?Object.fromEntries(league.teams.map(t=>{const prior=league.history.at(-1)?.rows.find(x=>x.teamId===t.id)?.innovationPilot;return [t.id,prior?.marketId===policy.marketId?prior.servedUnits:0];})):{};
 const r=evaluate(policy,offers,{period,demandMultiplier:event.demand??1,priorServed});
 return {...r,source:'approved-innovation-quarter',readOnly:false,accountingBasis:'official quarter revenue and direct cost; no second posting'};
}
function resultRow(r){
 return {teamId:r.teamId,businessId:r.marketId,propulsion:null,servedUnits:r.servedUnits,gmv:r.revenueYuan,recognizedRevenue:r.revenueYuan,supplierSettlement:0,directCost:r.costYuan,capabilityInvestment:0,vehicles:{total:0},vehicleKm:0,fuelDetails:[],costBreakdown:{fuel:0,energy:0}};
}
module.exports={validatePolicy,evaluate,budgetWan,settleMarket,resultRow};
