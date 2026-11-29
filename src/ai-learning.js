'use strict';
// Read-only teaching scenarios; no accounting entries or plan mutations.
const core=['custom_mobility_brokerage','enterprise_commute','tourism_charter','study_tourism','airport_shuttle','fastbus'];
const round=n=>Math.round(n*100)/100;
function investment({budgetWan,quarterlyEligibleCostWan,savingRate,quarterlyMaintenanceWan,quarters=8,discountRate=.02}){
 for(const n of [budgetWan,quarterlyEligibleCostWan,savingRate,quarterlyMaintenanceWan,discountRate])if(!Number.isFinite(n)||n<0)throw Error('投资参数无效');
 if(savingRate>1||!Number.isInteger(quarters)||quarters<1||quarters>40)throw Error('投资参数范围');
 const net=quarterlyEligibleCostWan*savingRate-quarterlyMaintenanceWan;let pv=-budgetWan;for(let t=1;t<=quarters;t++)pv+=net/(1+discountRate)**t;
 return {budgetWan,quarterlyEligibleCostWan,savingRate,quarterlyMaintenanceWan,quarters,discountRate,quarterlyNetSavingWan:round(net),npvWan:round(pv),roi:budgetWan?round((net*quarters-budgetWan)/budgetWan*100):null,paybackQuarters:net>0?round(budgetWan/net):null};
}
function build(f){const last=f.history.at(-1),prev=f.history.at(-2),active=f.businesses.filter(b=>b.active),cost=last?.byBusiness.reduce((n,b)=>n+b.costWan,0)??0;
 // Explicit illustrative assumptions: 10% of observed direct cost is eligible, not a verified addressable cost base.
 const eligible=round(Math.max(0,cost)*.1),budget=20,maintenance=1,quarters=8;
 const scenarios=[.05,.10,.20].map(savingRate=>investment({budgetWan:budget,quarterlyEligibleCostWan:eligible,savingRate,quarterlyMaintenanceWan:maintenance,quarters}));
 const competition=active.map(b=>{const m=f.markets.find(x=>x.id===b.pool),base=f.draft.prices[b.id]??b.basePrice;return {id:b.id,pool:b.pool,basePrice:base,scenarios:[.95,1,1.05].map(k=>{const price=Math.max(b.minPrice,Math.min(b.maxPrice,round(base*k))),demandIndex=round((price/base)**-(m.elasticity??1)*(f.event.demand??1)*100);return {price,demandIndex,revenueIndex:round(demandIndex*price/base)};})};});
 const businesses=core.map(id=>{const b=f.businesses.find(x=>x.id===id),r=last?.byBusiness.find(x=>x.id===id);return {id,name:b.name,active:b.active,contributionWan:r?.active?round(r.revenueWan-r.costWan-r.depreciationWan):null,servedUnits:r?.servedUnits??null};});
 return {source:'illustrative-read-only',investment:{observedCostWan:last?round(cost):null,eligibleFraction:.1,scenarios,cashAfterInvestmentWan:round(f.finance.cash-budget),available:last!==undefined,warning:'教学假设：20万元投入、每季1万元维护、10%直接成本可优化、8季度、折现率2%/季度；不入账，不保证收益'},competition:{businesses:competition,warning:'固定其他因素的价格弹性敏感性指数；非市场份额、非成交预测、非博弈均衡；共享需求不可相加'},review:{periodId:last?.periodId??null,profitWan:last?.profit??null,cfoWan:last?.cfo??null,profitChangeWan:last&&prev?round(last.profit-prev.profit):null,businesses,warning:'仅已结算结果；相关性不代表因果，不自动评价个人'}};
}
module.exports={investment,build};
