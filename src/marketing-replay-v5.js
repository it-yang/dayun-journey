'use strict';
const QT=require('./quarterly-transactions'),L=require('./league');
const round=x=>Math.round(x*100)/100;
function compare({league,transactions,plans,event={},teamId,budgetWan}){
 if(!league.config.customerAssetPolicy?.commercial||!Number.isFinite(budgetWan)||budgetWan<=0)throw Error('须启用营销策略且追加预算为正');
 const target=plans.find(x=>x.teamId===teamId);if(!target||target.marketingExtraWan>0)throw Error('目标组基准追加营销须为零');
 const original=L.hash({league,transactions,plans,event}), run=(budget)=>{const p=structuredClone(plans);p.find(x=>x.teamId===teamId).marketingExtraWan=budget;const r=QT.settle(structuredClone(transactions),structuredClone(league),p,structuredClone(event)),h=r.league.history.at(-1),row=h.rows.find(x=>x.teamId===teamId),i=row.statements.incomeStatement;if(row.financialCloseAudit?.status!=='reconciled'||h.pools.some(p=>p.gross!==p.external+p.served+p.unmet))throw Error('结算未通过');const f=row.byBusiness.find(b=>b.id==='fastbus');return {period:h.periodId,revenueWan:i.revenue,netProfitWan:i.netProfit,operatingExpensesWan:i.operatingExpenses,marketingWan:row.managementMetrics.customerCommercial.marketingExtraWan,fastbus:{servedUnits:f.servedUnits,revenueWan:f.revenueWan,contributionWan:round(f.revenueWan-f.costWan-f.depreciationWan)}};};
 const baseline=run(0),treatment=run(budgetWan);if(L.hash({league,transactions,plans,event})!==original||treatment.marketingWan!==budgetWan)throw Error('对照输入变更或未确认费用');
 const netProfitDeltaWan=round(treatment.netProfitWan-baseline.netProfitWan);return {source:'controlled-engine-replay',openingHash:original,teamId,baseline,treatment,netProfitDeltaWan,netProfitDeltaPerExtraMarketing:netProfitDeltaWan/budgetWan,notice:'模拟当季净利润差已包含营销费用与税费；不是现实归因或长期投资回报，不写入赛局'};
}
module.exports={compare};
