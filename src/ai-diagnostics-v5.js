'use strict';
// Local-only, read-only operating evidence. Never send the detailed payload to a model provider.
const catalog=require('../config/business-catalog.json');
const round=n=>Math.round(n*100)/100;
const sum=(xs,f)=>xs.reduce((n,x)=>n+f(x),0);
function publicPool(p){return p?{poolId:p.poolId,gross:p.gross,external:p.external,served:p.served,unmet:p.unmet,unit:p.unit}:null;}
function build(s,actor){
 if(actor.host)return null;
 const l=s.league,h=l.history.at(-1),t=l.teams.find(x=>x.id===actor.teamId),row=h?.rows.find(x=>x.teamId===actor.teamId),risks=[];
 const businesses=catalog.businesses.map(b=>{const x=row?.byBusiness.find(r=>r.id===b.id),p=h?.pools.find(p=>p.poolId===b.marketPoolId);const contribution=x?round(x.revenueWan-x.costWan-x.depreciationWan):null;
 return {id:b.id,name:b.name,revenuePolicy:b.revenuePolicy,active:x?.active??null,servedUnits:x?.servedUnits??null,revenueWan:x?.revenueWan??null,directCostWan:x?.costWan??null,depreciationWan:x?.depreciationWan??null,contributionWan:contribution,sharedPool:publicPool(p),note:b.id==='fastbus'?'独立票务收入，不叠加撮合佣金；共享市场需求不重复相加':b.revenuePolicy==='net_commission'?'撮合佣金口径，不把GMV当收入':'按既有业务收入政策'};});
 const lines=[];
 for(const p of h?.pools??[])for(const line of p.lines??[]){const grouped=new Map();for(const o of line.offers??[]){if(o.teamId!==actor.teamId||!Number.isFinite(o.revenueYuan)||!Number.isFinite(o.allocatedDirectCostYuan))continue;const b=catalog.businesses.find(b=>b.id===o.businessId);if(b?.revenuePolicy!=='ticket_gross')continue;const a=grouped.get(o.businessId)??[];a.push(o);grouped.set(o.businessId,a);}
 for(const [id,os] of grouped){const capacity=sum(os,o=>o.capacityUnits),served=sum(os,o=>o.servedUnits),revenue=sum(os,o=>o.revenueYuan),cost=sum(os,o=>o.allocatedDirectCostYuan),dedicated=os.every(o=>o.lineOperating?.basis==='dedicated-quarter-modeled-not-actual'),dep=dedicated?sum(os,o=>o.lineOperating.depreciationYuan):null,total=cost+(dep??0),b=l.snapshot.businesses[id],price=served?revenue/served:null;
 // Fixed-volume mechanical sensitivity; excludes behavioral response, tax, and HQ expense.
 const scenarios=price===null?[]:[.9,1,1.1].map(k=>{const fare=Math.max(b.price.minPrice,Math.min(b.price.maxPrice,round(price*k)));return {fareYuan:fare,heldServedUnits:served,revenueWan:round(fare*served/10000),directContributionWan:round((fare*served-total)/10000)};});
 lines.push({lineId:line.id,name:`${line.origin}—${line.destination}`,businessId:id,distanceKm:line.distanceKm,marketUnmet:line.unmet,capacityUnits:capacity,servedUnits:served,utilizationPct:capacity?round(served/capacity*100):null,revenueWan:round(revenue/10000),directCostWan:round(cost/10000),depreciationWan:dep===null?null:round(dep/10000),contributionWan:round((revenue-total)/10000),basis:dedicated?'含逐车折旧直接收益':'分摊直接收益（未含折旧）',breakEvenFareAtHeldVolumeYuan:served?round(total/served):null,scenarios});}
 }
 if(t.balance.cash<Math.max(500,t.balance.debt*.25))risks.push({code:'LIQUIDITY',evidence:`现金${t.balance.cash}万元，债务${t.balance.debt}万元`,action:'先核对经营现金缓冲和到期债务，再批准新增投资'});
 if(row?.statements.cashFlow.operatingCashFlow<0)risks.push({code:'NEGATIVE_CFO',evidence:`经营现金流${row.statements.cashFlow.operatingCashFlow}万元`,action:'检查应收、应付及直接成本'});
 for(const b of businesses.filter(b=>b.active&&b.contributionWan<0))risks.push({code:'BUSINESS_LOSS',businessId:b.id,evidence:`直接贡献${b.contributionWan}万元`,action:'比较定价、运力与退出方案；固定成本未必随停线消失'});
 for(const x of lines.filter(x=>x.capacityUnits>0&&x.contributionWan<0))risks.push({code:'LINE_LOSS',businessId:x.businessId,lineId:x.lineId,evidence:`${x.basis}${x.contributionWan}万元`,action:'复核票价、班次、车型及容量利用率，不突破安全约束'});
 return {source:'local-settled-evidence',periodId:h?.periodId??null,teamId:actor.teamId,businesses,lines,risks,limitations:['仅本组经营证据及公开市场汇总','固定成交量票价敏感性不是动态成交预测；成本、税费及总部费用不随情景改变','未满足需求不等于可盈利机会；共享市场不可重复相加','不自动执行、不计入总账、不发送至外部模型']};
}
module.exports={publicPool,build};
