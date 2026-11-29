'use strict';
// Teaching pilot only: no official plan edits, ledger writes or championship score.
const L=require('./league');
const ids=Array.from({length:8},(_,i)=>'T'+(i+1));
const fail=(ok,msg)=>{if(!ok)throw Error(msg)};
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
function validatePolicy(p){
 fail(exact(p,['version','source','marketId','unit','quarterDemand','minPriceYuan','maxPriceYuan','variableCostYuan','fixedCostYuan','maxCapacity','maxQuarterCostYuan']),'创新教学市场参数不完整');
 fail(p.version==='innovation-pilot-v1'&&p.source==='teaching-assumption'&&p.marketId==='innovation_luggage_storage'&&p.unit==='寄存单','仅支持独立行李寄存教学市场，不得使用客运票务或既有业务市场');
 for(const k of ['quarterDemand','maxCapacity'])fail(integer(p[k],1,1000000),'市场需求或容量非法');
 for(const k of ['minPriceYuan','maxPriceYuan','variableCostYuan','fixedCostYuan','maxQuarterCostYuan'])fail(integer(p[k],0,100000000),'金额非法 '+k);
 fail(p.minPriceYuan>0&&p.minPriceYuan<=p.maxPriceYuan&&p.maxQuarterCostYuan>=p.fixedCostYuan,'价格或预算边界非法');
}
function evaluate(policy,offers,{period=1,demandMultiplier=1}={}){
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
 const allocation=L.allocate(demand,bids);
 const rows=order.map((id,i)=>{const q=byId.get(id).proposal,served=allocation.alloc[i],revenueYuan=served*(q?.priceYuan??0),variableCostYuan=served*policy.variableCostYuan,fixedCostYuan=q?policy.fixedCostYuan:0,costYuan=variableCostYuan+fixedCostYuan;
  return {teamId:id,marketId:policy.marketId,unit:policy.unit,hypothesis:q?.hypothesis.trim()??null,capacity:q?.capacity??0,servedUnits:served,revenueYuan,variableCostYuan,fixedCostYuan,costYuan,contributionYuan:revenueYuan-costYuan};
 }).sort((a,b)=>ids.indexOf(a.teamId)-ids.indexOf(b.teamId));
 const served=rows.reduce((n,r)=>n+r.servedUnits,0);fail(served+allocation.remaining===demand,'创新市场需求不守恒');
 return {source:'local-innovation-pilot-preview',readOnly:true,accountingBasis:'pre-tax incremental contribution only; not posted',marketId:policy.marketId,period,demand,served,unmet:allocation.remaining,rows};
}
module.exports={validatePolicy,evaluate};
