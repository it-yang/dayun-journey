'use strict';
// PT19 strategy definitions, adapted to the actual quarterly decision contract.
const {STRATEGIES,BY_ID}=require('../vendor/pt19/src/strategy-archetypes');
const catalog=require('../config/business-catalog.json');
const Adaptive=require('./adaptive-strategy-v5');
const round=n=>Math.round(n*100)/100, clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const core=['custom_mobility_brokerage','enterprise_commute','tourism_charter','study_tourism','airport_shuttle','fastbus'];
function contributionWeights(weights,previous){
 if(!previous)return structuredClone(weights);
 const observed=previous.byBusiness.filter(b=>b.active&&Object.hasOwn(weights,b.id)&&weights[b.id]>0&&Number.isFinite(b.vehicles)&&b.vehicles>0&&[b.revenueWan,b.costWan,b.depreciationWan].every(Number.isFinite)).map(b=>({id:b.id,vehicles:b.vehicles,unit:(b.revenueWan-b.costWan-b.depreciationWan)/b.vehicles}));
 const positive=observed.filter(b=>b.unit>0);
 if(!positive.length)return structuredClone(weights);
 const mean=positive.reduce((n,b)=>n+b.unit*b.vehicles,0)/positive.reduce((n,b)=>n+b.vehicles,0);
 return Object.fromEntries(Object.entries(weights).map(([id,w])=>{const b=observed.find(b=>b.id===id);const factor=!b?1:b.unit<=0?.25:Math.max(.75,Math.min(2,b.unit/mean));return [id,w>0?Math.max(.01,Math.min(10000,round(w*factor))):0];}));
}
function build(f,mode){
 if(!Object.hasOwn(BY_ID,mode)||f.nextPeriod===null)throw Error('策略不存在或赛季已结束');
 const last=f.history.at(-1),low=f.finance.cash<Math.max(500,f.finance.debt*.25)||f.finance.creditHeadroom<100;
 let chosen=mode,reason='指定策略';
 const adaptive=mode==='adaptive-ai'?Adaptive.choose(f,low):null;if(adaptive){chosen=adaptive.chosen;reason=adaptive.reason;}
 const weights={},prices={},buy={diesel:0,gasoline:0,electric:0},businesses=[];let service=1;
 for(const b of f.businesses){const old=last?.byBusiness.find(x=>x.id===b.id),m=f.markets.find(x=>x.id===b.pool),margin=old?.active?old.revenueWan-old.costWan-old.depreciationWan:null;let w=f.draft.weights[b.id]??0,price=f.draft.prices[b.id]??b.basePrice;
 if(b.active){const elastic=m.elasticity??1,shock=f.event.demand??1;let pf=shock<.8&&elastic>1?.97:1;
 if(chosen==='cost-leadership'){pf*=.96;service=.9;}
 // Optional experiment: cost leadership means avoiding unsustainable discounting and
 // allocating existing fleet to positive contribution, not an artificial cost subsidy.
 if(f.strategyDecisionProfile==='margin-aware-v1'&&chosen==='cost-leadership'){
   if(margin!==null&&margin<0){pf=Math.max(1,pf/.96);if(b.fleet)w*=.5;}
   else if(margin!==null&&margin>0&&b.fleet){const sales=old.revenueWan,marginRate=sales>0?margin/sales:0;pf=marginRate<.08?Math.max(1,pf/.96):pf;w*=1.25;}
 }
 if(chosen==='service-differentiation'){pf*=1.04;service=1.15;}
 if(chosen==='scale-expansion'){pf*=.98;if(b.fleet&&w===0)w=1;}
 if(chosen==='innovation'){if(core.includes(b.id)&&b.fleet)w=Math.max(1,w*1.3);service=1.08;}
 if(chosen==='focused'&&margin!==null&&b.fleet)w*=margin>0?1.3:.6;
 if(chosen==='asset-light'){if(b.fleet&&margin!==null&&margin<0)w*=.6;service=.9;}
 if(low){service=Math.min(service,1);if(b.fleet&&margin!==null&&margin<0)w*=.8;}
 weights[b.id]=clamp(round(w),0,10000);prices[b.id]=clamp(round(price*pf),b.minPrice,b.maxPrice);if(adaptive){const result=Adaptive.adjust(b,adaptive.evidence.find(x=>x.id===b.id),prices[b.id],weights[b.id],adaptive);weights[b.id]=result.weight;prices[b.id]=result.price;const signal=adaptive.evidence.find(x=>x.id===b.id);signal.action=result.reason;signal.suggestedPrice=result.price;signal.suggestedWeight=result.weight;}}
 if(core.includes(b.id))businesses.push({id:b.id,name:b.name,active:b.active,priorContributionWan:margin,revenuePolicy:catalog.businesses.find(x=>x.id===b.id).revenuePolicy,marketPool:b.pool,weight:weights[b.id]??null,price:prices[b.id]??null,note:!b.active?'未解锁，不投放':b.id==='fastbus'?'短途共享需求池；票务收入仅确认一次':b.id==='custom_mobility_brokerage'?'仅确认撮合佣金，不确认GMV':'按本业务收入政策核算'});
 }
 if(['unit-contribution-v2','unit-service-v3'].includes(f.strategyDecisionProfile)&&mode==='cost-leadership'){
  Object.assign(weights,contributionWeights(weights,last));
  for(const b of businesses)if(b.active)b.weight=weights[b.id]??null;
 }
 // Isolated optional teaching hypothesis: cost leadership does not require below-baseline service.
 // Restore service to 1 only after positive own profit and operating cash flow, without a demand shock.
 const serviceTrial=f.strategyDecisionProfile==='unit-service-v3'&&mode==='cost-leadership';
 const restoreService=serviceTrial&&!low&&Number.isFinite(last?.profit)&&last.profit>0&&Number.isFinite(last?.cfo)&&last.cfo>0&&(f.event.demand??1)>=.8;
 if(restoreService)service=1;
 if(!low&&['scale-expansion','innovation'].includes(chosen)&&last?.profit>0&&last?.cfo>0&&(f.event.demand??1)>=1&&f.nextPeriod%4===1){const v=f.fleet.find(x=>x.type===(chosen==='innovation'&&f.chargeLimitKwh>0?'electric':'diesel'));if(v&&f.finance.cash-v.purchaseWan>=Math.max(500,f.finance.cash*.8))buy[v.type]=1;}
 const cp=f.customerCommercialPolicy;let marketingExtraWan;
 if(cp){const purchase=Object.entries(buy).reduce((n,[type,count])=>n+count*(f.fleet.find(v=>v.type===type)?.purchaseWan??0),0),serviceSpend=Math.max(0,service-1)*cp.serviceCostWan,available=Math.max(0,f.finance.cash-Math.max(500,f.finance.cash*.8)-purchase-serviceSpend-(f.draft.aiInvestment??0));const ratio=low?0:({'cost-leadership':.1,'service-differentiation':.5,'scale-expansion':.4,'innovation':.3,'focused':.25,'balanced':.2,'asset-light':0}[chosen]??0);marketingExtraWan=Math.floor(Math.min(cp.maxMarketingWan*ratio,available)*100)/100;}
 return {plan:{teamId:f.teamId,weights,prices,service,buy,...(cp?{marketingExtraWan}:{})},trace:{strategyId:mode,chosen,reason,lowLiquidity:low,businesses,...(adaptive?{marketResponse:{defensive:adaptive.defensive,evidence:adaptive.evidence,limitations:"仅使用已结算公开市场池汇总和本企业直接贡献；相对运力非新增车辆；单线覆盖价不自动变更；教学阈值非实证或最优策略"}}:{}),...(f.strategyDecisionProfile==='margin-aware-v1'?{decisionProfile:'margin-aware-v1：成本领先按自身已结算贡献收缩亏损业务相对运力，薄利不盲目降价；不降低真实成本、不改变冠军评分'}:{}),...(f.strategyDecisionProfile==='unit-contribution-v2'&&mode==='cost-leadership'?{decisionProfile:'unit-contribution-v2：依据自身上一已结算季度每车直接贡献调整相对运力；未观察业务保留原权重；不保证派车、利润或公平性，不改变成本及冠军评分'}:{}),...(serviceTrial?{decisionProfile:'unit-service-v3：沿用单位贡献运力；仅在自身已结算利润、经营现金流为正、无流动性预警及重大需求冲击时恢复基准服务1，否则维持0.9；不改变服务成本公式或冠军评分',serviceTrial:{restored:restoreService,service}}:{}),competition:'价格弹性、共享市场容量与自身贡献反馈；不读取对手私有决策，不保证均衡或最优解',...(cp?{customerInvestment:'按策略及现金缓冲生成追加营销预算，需人工审批；不保证投资回报'}:{}),digitalInvestment:'AI项目由有权限的团队成员独立编辑并经多数审批；本建议不自动启动项目'}};
}
module.exports={build,STRATEGIES,contributionWeights};
