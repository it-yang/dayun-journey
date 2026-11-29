'use strict';
const round=(n)=>Math.round((n+Number.EPSILON)*100)/100;
function fail(code,message,details={}){throw Object.assign(new Error(message),{code,details});}
function nonneg(v,name){if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>1e12)fail('FINANCE_AMOUNT_INVALID',`${name}必须为非负有限金额`,{name,value:v});return round(v);}
function signed(v,name){if(typeof v!=='number'||!Number.isFinite(v)||Math.abs(v)>1e12)fail('FINANCE_AMOUNT_INVALID',`${name}金额非法`,{name,value:v});return round(v);}
function pct(v,name){if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>100)fail('FINANCE_PERCENT_INVALID',`${name}必须在0至100之间`,{name,value:v});return v;}
function sum(rows,key){return round(rows.reduce((s,x)=>s+(x[key]||0),0));}
const BS_FIELDS=['cash','accountsReceivable','inventory','prepayments','fixedAssetsGross','accumulatedDepreciation','investments','otherAssets','accountsPayable','accruedLiabilities','taxPayable','debt','otherLiabilities','shareCapital','retainedEarnings','otherEquity'];
function normalizeBS(input={},name='balanceSheet'){
  const b={};for(const f of BS_FIELDS){const v=input[f]??0;b[f]=['retainedEarnings','otherEquity'].includes(f)?signed(v,`${name}.${f}`):nonneg(v,`${name}.${f}`);}
  if(b.accumulatedDepreciation>b.fixedAssetsGross+0.01)fail('ACCUMULATED_DEPRECIATION_EXCEEDS_GROSS','累计折旧不能超过固定资产原值',{name});
  const netPPE=round(b.fixedAssetsGross-b.accumulatedDepreciation);
  const totalAssets=round(b.cash+b.accountsReceivable+b.inventory+b.prepayments+netPPE+b.investments+b.otherAssets);
  const totalLiabilities=round(b.accountsPayable+b.accruedLiabilities+b.taxPayable+b.debt+b.otherLiabilities);
  const totalEquity=round(b.shareCapital+b.retainedEarnings+b.otherEquity);
  return {...b,netPPE,totalCurrentAssets:round(b.cash+b.accountsReceivable+b.inventory+b.prepayments),totalAssets,totalLiabilities,totalEquity,balanceDifference:round(totalAssets-totalLiabilities-totalEquity)};
}
function buildThreeStatements({periodId,opening,income,movements={},closing={}}){
  if(!/^Y(?:[1-9]|10)Q[1-4]$/.test(String(periodId)))fail('FINANCE_PERIOD_INVALID','期间必须为Y1Q1至Y10Q4格式');
  const o=normalizeBS(opening,'opening');
  if(Math.abs(o.balanceDifference)>0.01)fail('OPENING_BALANCE_SHEET_UNBALANCED','期初资产负债表不平衡',{balanceDifference:o.balanceDifference});
  const inc={revenue:nonneg(income?.revenue??0,'revenue'),directCost:nonneg(income?.directCost??0,'directCost'),operatingExpenses:nonneg(income?.operatingExpenses??0,'operatingExpenses'),depreciation:nonneg(income?.depreciation??0,'depreciation'),interestExpense:nonneg(income?.interestExpense??0,'interestExpense'),incomeTax:nonneg(income?.incomeTax??0,'incomeTax'),nonOperatingIncome:nonneg(income?.nonOperatingIncome??0,'nonOperatingIncome'),nonOperatingExpense:nonneg(income?.nonOperatingExpense??0,'nonOperatingExpense'),impairmentLoss:nonneg(income?.impairmentLoss??0,'impairmentLoss')};
  inc.grossProfit=round(inc.revenue-inc.directCost);
  inc.operatingProfit=round(inc.grossProfit-inc.operatingExpenses-inc.depreciation);
  inc.profitBeforeTax=round(inc.operatingProfit-inc.interestExpense+inc.nonOperatingIncome-inc.nonOperatingExpense-inc.impairmentLoss);
  inc.netProfit=round(inc.profitBeforeTax-inc.incomeTax);
  const m={capex:nonneg(movements.capex??0,'capex'),assetDisposalProceeds:nonneg(movements.assetDisposalProceeds??0,'assetDisposalProceeds'),assetDisposalBookValue:nonneg(movements.assetDisposalBookValue??0,'assetDisposalBookValue'),grossCostDisposed:nonneg(movements.grossCostDisposed??0,'grossCostDisposed'),accumulatedDepreciationDisposed:nonneg(movements.accumulatedDepreciationDisposed??0,'accumulatedDepreciationDisposed'),investmentsPurchase:nonneg(movements.investmentsPurchase??0,'investmentsPurchase'),investmentsSale:nonneg(movements.investmentsSale??0,'investmentsSale'),equityContributions:nonneg(movements.equityContributions??0,'equityContributions'),debtProceeds:nonneg(movements.debtProceeds??0,'debtProceeds'),debtRepayments:nonneg(movements.debtRepayments??0,'debtRepayments'),dividends:nonneg(movements.dividends??0,'dividends'),fxEffect:signed(movements.fxEffect??0,'fxEffect'),otherOperatingNonCashExpenses:nonneg(movements.otherOperatingNonCashExpenses??0,'otherOperatingNonCashExpenses'),retainedEarningsAdjustments:signed(movements.retainedEarningsAdjustments??0,'retainedEarningsAdjustments'),otherEquityMovements:signed(movements.otherEquityMovements??0,'otherEquityMovements'),shareCapitalAdjustments:signed(movements.shareCapitalAdjustments??0,'shareCapitalAdjustments'),otherDebtMovements:signed(movements.otherDebtMovements??0,'otherDebtMovements')};
  const noncashLeaseWan=nonneg(movements.noncashLeaseWan??0,'noncashLeaseWan');
  if(noncashLeaseWan>m.capex||noncashLeaseWan>m.debtProceeds)fail('LEASE_NONCASH_INVALID','租赁非现金金额不得超过资产新增及债务新增');
  const rawClosing={...closing};
  const cashProvided=rawClosing.cash!==undefined; rawClosing.cash=rawClosing.cash??o.cash; rawClosing.retainedEarnings=rawClosing.retainedEarnings??round(o.retainedEarnings+inc.netProfit-m.dividends+m.retainedEarningsAdjustments);
  rawClosing.otherEquity=rawClosing.otherEquity??round(o.otherEquity+m.otherEquityMovements);
  rawClosing.shareCapital=rawClosing.shareCapital??round(o.shareCapital+m.equityContributions+m.shareCapitalAdjustments);
  rawClosing.debt=rawClosing.debt??round(o.debt+m.debtProceeds-m.debtRepayments+m.otherDebtMovements);
  rawClosing.investments=rawClosing.investments??round(o.investments+m.investmentsPurchase-m.investmentsSale);
  rawClosing.fixedAssetsGross=rawClosing.fixedAssetsGross??round(o.fixedAssetsGross+m.capex-m.grossCostDisposed);
  rawClosing.accumulatedDepreciation=rawClosing.accumulatedDepreciation??round(o.accumulatedDepreciation+inc.depreciation-m.accumulatedDepreciationDisposed);
  for(const f of BS_FIELDS)if(rawClosing[f]===undefined)rawClosing[f]=o[f];
  let c=normalizeBS(rawClosing,'closing');
  const delta=(f)=>round(c[f]-o[f]);
  const disposalGain=round(Math.max(0,m.assetDisposalProceeds-m.assetDisposalBookValue));
  const disposalLoss=round(Math.max(0,m.assetDisposalBookValue-m.assetDisposalProceeds));
  const netBookDisposed=round(m.grossCostDisposed-m.accumulatedDepreciationDisposed);
  if(netBookDisposed< -0.01||Math.abs(netBookDisposed-m.assetDisposalBookValue)>0.01)fail('ASSET_DISPOSAL_BOOK_RECONCILIATION_FAILED','处置资产原值减累计折旧必须等于处置账面净值',{netBookDisposed,assetDisposalBookValue:m.assetDisposalBookValue});
  const cfo=round(inc.netProfit+inc.depreciation+inc.impairmentLoss+m.otherOperatingNonCashExpenses-disposalGain+disposalLoss-delta('accountsReceivable')-delta('inventory')-delta('prepayments')+delta('accountsPayable')+delta('accruedLiabilities')+delta('taxPayable'));
  const cfi=round(-m.capex+noncashLeaseWan+m.assetDisposalProceeds-m.investmentsPurchase+m.investmentsSale);
  const cff=round(m.equityContributions+m.debtProceeds-noncashLeaseWan-m.debtRepayments-m.dividends);
  const netChange=round(cfo+cfi+cff+m.fxEffect),expectedCash=round(o.cash+netChange);
  if(!cashProvided){rawClosing.cash=expectedCash;c=normalizeBS(rawClosing,'closing');}
  const cashDifference=round(c.cash-expectedCash);
  const retainedExpected=round(o.retainedEarnings+inc.netProfit-m.dividends+m.retainedEarningsAdjustments);
  const otherEquityExpected=round(o.otherEquity+m.otherEquityMovements);
  const retainedDifference=round(c.retainedEarnings-retainedExpected);
  const shareCapitalExpected=round(o.shareCapital+m.equityContributions+m.shareCapitalAdjustments);
  const shareCapitalDifference=round(c.shareCapital-shareCapitalExpected);
  const debtExpected=round(o.debt+m.debtProceeds-m.debtRepayments+m.otherDebtMovements);
  const debtDifference=round(c.debt-debtExpected);
  const investmentExpected=round(o.investments+m.investmentsPurchase-m.investmentsSale);
  const investmentDifference=round(c.investments-investmentExpected);
  const fixedAssetsGrossDifference=round(c.fixedAssetsGross-(o.fixedAssetsGross+m.capex-m.grossCostDisposed));
  const accumulatedDepreciationDifference=round(c.accumulatedDepreciation-(o.accumulatedDepreciation+inc.depreciation-m.accumulatedDepreciationDisposed));
  const otherEquityDifference=round(c.otherEquity-otherEquityExpected);
  const reconciliation={cashDifference,retainedEarningsDifference:retainedDifference,otherEquityDifference,shareCapitalDifference,debtDifference,investmentDifference,fixedAssetsGrossDifference,accumulatedDepreciationDifference,balanceSheetDifference:c.balanceDifference,ok:[cashDifference,retainedDifference,otherEquityDifference,shareCapitalDifference,debtDifference,investmentDifference,fixedAssetsGrossDifference,accumulatedDepreciationDifference,c.balanceDifference].every(x=>Math.abs(x)<=0.01)};
  if(!reconciliation.ok)fail('THREE_STATEMENT_RECONCILIATION_FAILED','三张报表勾稽失败',{periodId,reconciliation,expectedCash,actualCash:c.cash,retainedExpected,shareCapitalExpected,debtExpected,investmentExpected});
  const cashFlow={...(noncashLeaseWan?{noncashLeaseWan}:{}),netProfit:inc.netProfit,operatingCashFlow:cfo,investingCashFlow:cfi,financingCashFlow:cff,fxEffect:m.fxEffect,netCashChange:netChange,openingCash:o.cash,closingCash:c.cash};
  return {periodId,incomeStatement:inc,balanceSheet:c,cashFlow,reconciliation,assumptions:{moneyUnit:'万元',moneyPrecision:0.01,method:'indirect-cash-flow',note:'教学财务模型；实际总账科目映射、税务口径及现金流分类需按原主工程配置。'}};
}
function workingCapitalMetrics({revenue,directCost,accountsReceivable,inventory,accountsPayable,prepayments=0,accruedLiabilities=0,periodDays=90,invoices=[]}){
  const rev=nonneg(revenue,'revenue'),cogs=nonneg(directCost,'directCost'),ar=nonneg(accountsReceivable,'accountsReceivable'),inv=nonneg(inventory,'inventory'),ap=nonneg(accountsPayable,'accountsPayable'),pre=nonneg(prepayments,'prepayments'),accr=nonneg(accruedLiabilities,'accruedLiabilities');
  if(!Number.isFinite(periodDays)||periodDays<=0||periodDays>366)fail('WORKING_CAPITAL_DAYS_INVALID','期间天数必须在0至366之间');
  const dso=rev>0?round(ar/rev*periodDays):null,dio=cogs>0?round(inv/cogs*periodDays):null,dpo=cogs>0?round(ap/cogs*periodDays):null;
  const buckets={'未逾期':0,'逾期1-30天':0,'逾期31-60天':0,'逾期61-90天':0,'逾期90天以上':0};
  for(const x of invoices){const amt=nonneg(x.amount,'invoice.amount');if(!Number.isInteger(x.daysPastDue))fail('INVOICE_AGING_INVALID','账龄天数必须为整数');const k=x.daysPastDue<=0?'未逾期':x.daysPastDue<=30?'逾期1-30天':x.daysPastDue<=60?'逾期31-60天':x.daysPastDue<=90?'逾期61-90天':'逾期90天以上';buckets[k]=round(buckets[k]+amt);}
  const agingTotal=round(Object.values(buckets).reduce((s,x)=>s+x,0));
  if(invoices.length&&Math.abs(agingTotal-ar)>0.01)fail('INVOICE_AGING_RECONCILIATION_FAILED','账龄明细合计必须与应收账款余额一致',{agingTotal,accountsReceivable:ar});
  return {periodDays:dso===null?periodDays:periodDays,dso,dio,dpo,cashConversionCycle:dso===null||dio===null||dpo===null?null:round(dso+dio-dpo),netWorkingCapital:round(ar+inv+pre-ap-accr),agingBuckets:Object.entries(buckets).map(([bucket,amount])=>({bucket,amount,sharePct:agingTotal?round(amount/agingTotal*100):0})),agingTotal,overdueReceivables:round(agingTotal-buckets['未逾期']),note:'DSO/DIO/DPO为期末余额近似法；正式管理报表建议采用期初期末平均余额并按业务季节性校准。'};
}
function purchasePriceAllocation({consideration,ownershipPct,bookNetAssets,assetFairValueAdjustments=0,liabilityFairValueAdjustments=0,nciMeasurement='proportionate',nciFairValue}){
  const price=nonneg(consideration,'consideration'),own=pct(ownershipPct,'ownershipPct');if(own<=0)fail('PPA_OWNERSHIP_INVALID','并购持股比例必须大于0');
  const book= signed(bookNetAssets,'bookNetAssets'),assetAdj=signed(assetFairValueAdjustments,'assetFairValueAdjustments'),liabAdj=signed(liabilityFairValueAdjustments,'liabilityFairValueAdjustments');
  const fairNetAssets=round(book+assetAdj-liabAdj);
  let nci;if(nciMeasurement==='proportionate')nci=round(fairNetAssets*(100-own)/100);else if(nciMeasurement==='fair_value')nci=nonneg(nciFairValue,'nciFairValue');else fail('PPA_NCI_METHOD_INVALID','少数股东权益计量方式非法');
  const goodwill=round(price+nci-fairNetAssets);
  return {consideration:price,ownershipPct:own,bookNetAssets:book,assetFairValueAdjustments:assetAdj,liabilityFairValueAdjustments:liabAdj,fairValueNetIdentifiableAssets:fairNetAssets,nciMeasurement,nciValue:nci,goodwill:Math.max(0,goodwill),bargainPurchaseGain:Math.max(0,round(-goodwill)),note:'购买价分摊教学模型；未包含递延所得税、或有负债、无形资产识别及完整准则判断。'};
}
function goodwillImpairment({goodwillCarryingAmount,recoverableAmount}){const carrying=nonneg(goodwillCarryingAmount,'goodwillCarryingAmount'),recoverable=nonneg(recoverableAmount,'recoverableAmount');const loss=round(Math.max(0,carrying-recoverable));return {goodwillCarryingAmount:carrying,recoverableAmount:recoverable,impairmentLoss:loss,closingGoodwill:round(carrying-loss),impaired:loss>0};}
function eliminateIntercompany(input={}){
  const e={sales:nonneg(input.sales??0,'sales'),costOfSales:nonneg(input.costOfSales??0,'costOfSales'),receivable:nonneg(input.receivable??0,'receivable'),payable:nonneg(input.payable??0,'payable'),unrealizedInventoryProfit:nonneg(input.unrealizedInventoryProfit??0,'unrealizedInventoryProfit'),internalAssetProfit:nonneg(input.internalAssetProfit??0,'internalAssetProfit'),excessDepreciation:nonneg(input.excessDepreciation??0,'excessDepreciation'),dividendIncome:nonneg(input.dividendIncome??0,'dividendIncome'),internalOperatingCashFlow:signed(input.internalOperatingCashFlow??0,'internalOperatingCashFlow'),internalInvestingCashFlow:signed(input.internalInvestingCashFlow??0,'internalInvestingCashFlow'),internalFinancingCashFlow:signed(input.internalFinancingCashFlow??0,'internalFinancingCashFlow')};
  if(Math.abs(e.receivable-e.payable)>0.01)fail('INTERCOMPANY_BALANCE_MISMATCH','集团内部应收与应付必须一致',{receivable:e.receivable,payable:e.payable});
  if(e.costOfSales>e.sales+0.01)fail('INTERCOMPANY_COST_EXCEEDS_SALES','内部销售对应成本不能超过内部销售额');
  const cashReclass=round(e.internalOperatingCashFlow+e.internalInvestingCashFlow+e.internalFinancingCashFlow);if(Math.abs(cashReclass)>0.01)fail('CASH_FLOW_RECLASS_NOT_ZERO_SUM','集团内部现金流分类调整合计必须为0，不得改变集团现金净增加额',{cashReclass});
  return {revenueReduction:e.sales,directCostReduction:e.costOfSales,receivableReduction:e.receivable,payableReduction:e.payable,inventoryReduction:e.unrealizedInventoryProfit,internalAssetProfitReduction:e.internalAssetProfit,excessDepreciationReversal:e.excessDepreciation,dividendIncomeReduction:e.dividendIncome,cashFlowEliminations:{operating:e.internalOperatingCashFlow,investing:e.internalInvestingCashFlow,financing:e.internalFinancingCashFlow},profitAdjustment:round(-e.sales+e.costOfSales-e.unrealizedInventoryProfit-e.internalAssetProfit+e.excessDepreciation-e.dividendIncome),note:'内部销售及成本必须按同一交易链匹配；未实现利润和内部资产交易利润在集团层面抵销。'};
}
function consolidateStatements({parentId,entities,eliminations={},investmentElimination=0,goodwill=0,nciMeasurement='proportionate',nciFairValues={}}){
  if(!Array.isArray(entities)||!entities.length||!entities.some(e=>e.id===parentId))fail('CONSOLIDATION_ENTITIES_INVALID','必须提供母公司及纳入合并的企业');
  const ids=new Set();for(const e of entities){if(!e.id||ids.has(e.id))fail('CONSOLIDATION_ENTITY_DUPLICATE','合并企业编号缺失或重复');ids.add(e.id);if(!e.balanceSheet||!e.incomeStatement||!e.cashFlow)fail('CONSOLIDATION_STATEMENTS_REQUIRED','每家企业必须提供三张报表',{id:e.id});}
  const elim=eliminateIntercompany(eliminations),invElim=nonneg(investmentElimination,'investmentElimination'),gw=nonneg(goodwill,'goodwill');
  const parent=entities.find(e=>e.id===parentId),subs=entities.filter(e=>e.id!==parentId&&e.controlled!==false),included=[parent,...subs];
  const sumBS=(f)=>round(included.reduce((s,e)=>s+nonneg(e.balanceSheet[f]??0,`${e.id}.${f}`),0));
  const sumIS=(f)=>round(included.reduce((s,e)=>s+signed(e.incomeStatement[f]??0,`${e.id}.${f}`),0));
  const sumCF=(f)=>round(included.reduce((s,e)=>s+signed(e.cashFlow[f]??0,`${e.id}.${f}`),0));
  if(invElim>sumBS('investments')+0.01)fail('INVESTMENT_ELIMINATION_EXCEEDS_BALANCE','长期股权投资抵销金额超过集团投资余额',{investmentElimination:invElim,investments:sumBS('investments')});
  if(elim.receivableReduction>sumBS('accountsReceivable')+0.01||elim.payableReduction>sumBS('accountsPayable')+0.01)fail('INTERCOMPANY_ELIMINATION_EXCEEDS_BALANCE','内部往来抵销金额超过应收或应付余额');
  if(elim.inventoryReduction>sumBS('inventory')+0.01||elim.internalAssetProfitReduction>sumBS('netPPE')+0.01)fail('UNREALIZED_PROFIT_ELIMINATION_EXCEEDS_ASSET','未实现利润抵销金额超过相关资产余额');
  const bs={cash:sumBS('cash'),accountsReceivable:round(sumBS('accountsReceivable')-elim.receivableReduction),inventory:round(sumBS('inventory')-elim.inventoryReduction),prepayments:sumBS('prepayments'),netPPE:round(sumBS('netPPE')-elim.internalAssetProfitReduction+elim.excessDepreciationReversal),otherAssets:sumBS('otherAssets'),investments:round(sumBS('investments')-invElim+gw),accountsPayable:round(sumBS('accountsPayable')-elim.payableReduction),otherLiabilities:sumBS('otherLiabilities'),debt:sumBS('debt'),taxPayable:sumBS('taxPayable'),accruedLiabilities:sumBS('accruedLiabilities')};
  bs.totalAssets=round(bs.cash+bs.accountsReceivable+bs.inventory+bs.prepayments+bs.netPPE+bs.otherAssets+bs.investments);bs.totalLiabilities=round(bs.accountsPayable+bs.otherLiabilities+bs.debt+bs.taxPayable+bs.accruedLiabilities);bs.totalEquity=round(bs.totalAssets-bs.totalLiabilities);
  if([bs.accountsReceivable,bs.inventory,bs.netPPE,bs.investments,bs.accountsPayable].some(v=>v< -0.01))fail('CONSOLIDATED_BALANCE_NEGATIVE','合并抵销后资产或负债项目出现负数',{balanceSheet:bs});
  const nciRows=subs.map(e=>{const own=pct(e.ownershipPct??100,`${e.id}.ownershipPct`);const equity=round(nonneg(e.balanceSheet.totalAssets??0,`${e.id}.totalAssets`)-nonneg(e.balanceSheet.totalLiabilities??0,`${e.id}.totalLiabilities`));if(nciMeasurement==='fair_value'&&nciFairValues[e.id]===undefined)fail('NCI_FAIR_VALUE_REQUIRED','全额商誉法必须提供每家子公司的少数股东公允价值',{companyId:e.id});const nci=nciMeasurement==='fair_value'?nonneg(nciFairValues[e.id],`nciFairValues.${e.id}`):round(equity*(100-own)/100);return {companyId:e.id,ownershipPct:own,nciValue:nci,profitAttributableToNci:round(signed(e.incomeStatement.netProfit??0,`${e.id}.netProfit`)*(100-own)/100)};});
  if(!['proportionate','fair_value'].includes(nciMeasurement))fail('CONSOLIDATION_NCI_METHOD_INVALID','少数股东计量方式非法');
  const nci=round(nciRows.reduce((s,x)=>s+x.nciValue,0));
  const is={revenue:round(sumIS('revenue')-elim.revenueReduction),directCost:round(sumIS('directCost')-elim.directCostReduction+elim.inventoryReduction),operatingExpenses:sumIS('operatingExpenses'),depreciation:round(sumIS('depreciation')-elim.excessDepreciationReversal),interestExpense:sumIS('interestExpense'),incomeTax:sumIS('incomeTax'),nonOperatingIncome:round(sumIS('nonOperatingIncome')-elim.dividendIncomeReduction),nonOperatingExpense:round(sumIS('nonOperatingExpense')+elim.internalAssetProfitReduction)};
  is.grossProfit=round(is.revenue-is.directCost);is.operatingProfit=round(is.grossProfit-is.operatingExpenses-is.depreciation);is.profitBeforeTax=round(is.operatingProfit-is.interestExpense+is.nonOperatingIncome-is.nonOperatingExpense);is.netProfit=round(is.profitBeforeTax-is.incomeTax);is.profitAttributableToNci=round(nciRows.reduce((s,x)=>s+x.profitAttributableToNci,0));is.profitAttributableToParent=round(is.netProfit-is.profitAttributableToNci);
  const cf={operatingCashFlow:round(sumCF('operatingCashFlow')-elim.cashFlowEliminations.operating),investingCashFlow:round(sumCF('investingCashFlow')-elim.cashFlowEliminations.investing),financingCashFlow:round(sumCF('financingCashFlow')-elim.cashFlowEliminations.financing),netCashChange:sumCF('netCashChange'),closingCash:bs.cash};
  cf.cashFlowReconciliationDifference=round(cf.operatingCashFlow+cf.investingCashFlow+cf.financingCashFlow-cf.netCashChange);if(Math.abs(cf.cashFlowReconciliationDifference)>0.01)fail('CONSOLIDATED_CASH_FLOW_UNBALANCED','集团合并现金流三类活动净额与现金净增加额不一致',{cashFlow:cf});
  if(included.every(e=>e.cashFlow.openingCash!==undefined)){cf.openingCash=sumCF('openingCash');const cashBalanceDifference=round(cf.closingCash-cf.openingCash-cf.netCashChange);cf.cashBalanceDifference=cashBalanceDifference;if(Math.abs(cashBalanceDifference)>0.01)fail('CONSOLIDATED_CASH_BALANCE_MISMATCH','集团期初期末现金与现金净增加额不一致',{cashBalanceDifference});}
  return {parentId,subsidiaryCount:subs.length,excludedEntities:entities.filter(e=>e.id!==parentId&&e.controlled===false).map(e=>e.id),balanceSheet:bs,incomeStatement:is,cashFlow:cf,minorityInterests:nciRows,totalNci:nci,equityAttributableToParent:round(bs.totalEquity-nci),eliminations:elim,investmentElimination:invElim,goodwill:gw,scope:'full consolidation for controlled subsidiaries',disclaimer:'教学合并模型；需要完整购买价分摊、内部交易底稿、税务和少数股东数据。当前不自动识别控制权，调用方必须传入已审核的controlled标记及投资抵销金额；内部抵销对少数股东损益的精确归属仍需交易级数据。'};
}

function equityMovementStatement({opening, closing, netProfit, movements = {}}) {
  const o = normalizeBS(opening || {}, 'equityOpening');
  const c = normalizeBS(closing || {}, 'equityClosing');
  const profit = signed(netProfit, 'netProfit');
  const m = {
    capitalContributions: signed(movements.capitalContributions ?? movements.equityContributions ?? 0, 'capitalContributions'),
    shareCapitalAdjustments: signed(movements.shareCapitalAdjustments ?? 0, 'shareCapitalAdjustments'),
    dividends: nonneg(movements.dividends ?? 0, 'dividends'),
    retainedEarningsAdjustments: signed(movements.retainedEarningsAdjustments ?? 0, 'retainedEarningsAdjustments'),
    otherEquityMovements: signed(movements.otherEquityMovements ?? 0, 'otherEquityMovements')
  };
  const openingEquity = round(o.shareCapital + o.retainedEarnings + o.otherEquity);
  const closingEquity = round(c.shareCapital + c.retainedEarnings + c.otherEquity);
  const expectedShareCapital = round(o.shareCapital + m.capitalContributions + m.shareCapitalAdjustments);
  const expectedRetained = round(o.retainedEarnings + profit - m.dividends + m.retainedEarningsAdjustments);
  const expectedOther = round(o.otherEquity + m.otherEquityMovements);
  const rows = [
    { item: '期初所有者权益', amount: openingEquity },
    { item: '股东投入及股本调整', amount: round(m.capitalContributions + m.shareCapitalAdjustments) },
    { item: '本期净利润', amount: profit },
    { item: '股利分配', amount: -m.dividends },
    { item: '留存收益其他调整', amount: m.retainedEarningsAdjustments },
    { item: '其他权益变动', amount: m.otherEquityMovements }
  ];
  const expectedClosing = round(rows.reduce((s, r) => s + r.amount, 0));
  const componentDifferences = {
    shareCapital: round(c.shareCapital - expectedShareCapital),
    retainedEarnings: round(c.retainedEarnings - expectedRetained),
    otherEquity: round(c.otherEquity - expectedOther),
    totalEquity: round(closingEquity - expectedClosing)
  };
  const ok = Object.values(componentDifferences).every(x => Math.abs(x) <= 0.01);
  if (!ok) fail('EQUITY_MOVEMENT_RECONCILIATION_FAILED', '所有者权益变动表与期末权益不一致', { componentDifferences, expectedClosing, closingEquity });
  return {
    openingEquity, movements: rows.slice(1), closingEquity, componentDifferences, ok,
    basis: 'source movements supplied by caller', note: '教学权益变动表；股权转让属于股东之间交易时不改变被投资企业总权益，需在投资方/股东层面另行记录。'
  };
}
function capitalEfficiencyMetrics({ openingBalanceSheet, closingBalanceSheet, incomeStatement, cashFlow = {}, taxRate = 0.25, taxOnOperatingProfit, segments = [] }) {
  const o = normalizeBS(openingBalanceSheet || {}, 'kpiOpening');
  const c = normalizeBS(closingBalanceSheet || {}, 'kpiClosing');
  const rev = nonneg(incomeStatement?.revenue ?? 0, 'incomeStatement.revenue');
  const ebit = signed(incomeStatement?.operatingProfit ?? 0, 'incomeStatement.operatingProfit');
  const netProfit = signed(incomeStatement?.netProfit ?? 0, 'incomeStatement.netProfit');
  if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 1) fail('KPI_TAX_RATE_INVALID', '税率必须在0至1之间');
  const taxOnEbit = taxOnOperatingProfit === undefined ? round(Math.max(0, ebit) * taxRate) : nonneg(taxOnOperatingProfit, 'taxOnOperatingProfit');
  const nopat = round(ebit - taxOnEbit);
  const invested = b => round(b.totalEquity + b.debt - b.cash);
  const avgAssets = round((o.totalAssets + c.totalAssets) / 2);
  const avgEquity = round((o.totalEquity + c.totalEquity) / 2);
  const avgInvestedCapital = round((invested(o) + invested(c)) / 2);
  const ratio = (numerator, denominator) => denominator > 0 ? round(numerator / denominator * 100) : null;
  const avgCapitalEmployed = avgInvestedCapital;
  const operatingCashFlow = signed(cashFlow.operatingCashFlow ?? 0, 'cashFlow.operatingCashFlow');
  const segmentRows = segments.map((s, i) => {
    const name = String(s.name || s.businessId || `业务${i + 1}`);
    const revenue = nonneg(s.revenue ?? 0, `${name}.revenue`);
    const op = signed(s.operatingProfit ?? 0, `${name}.operatingProfit`);
    const capital = nonneg(s.averageInvestedCapital ?? s.investedCapital ?? 0, `${name}.investedCapital`);
    const segmentNopat = s.nopat === undefined ? round(op - Math.max(0, op) * taxRate) : signed(s.nopat, `${name}.nopat`);
    return { name, revenue, operatingProfit: op, nopat: segmentNopat, averageInvestedCapital: capital,
      roicPct: ratio(segmentNopat, capital), capitalTurnover: capital > 0 ? round(revenue / capital) : null };
  });
  return {
    moneyUnit: '万元',
    definitions: {
      nopat: '税后经营利润 = EBIT - max(EBIT,0) × 教学税率；如提供taxOnOperatingProfit则使用该税额',
      investedCapital: '投入资本 = 所有者权益 + 有息债务 - 现金；本候选模型以期初期末平均余额计算',
      roa: '净利润 / 平均总资产',
      roe: '净利润 / 平均所有者权益',
      assetTurnover: '营业收入 / 平均总资产',
      cashReturnOnInvestedCapital: '经营活动现金流 / 平均投入资本'
    },
    opening: { totalAssets: o.totalAssets, totalEquity: o.totalEquity, debt: o.debt, cash: o.cash, investedCapital: invested(o) },
    closing: { totalAssets: c.totalAssets, totalEquity: c.totalEquity, debt: c.debt, cash: c.cash, investedCapital: invested(c) },
    averages: { totalAssets: avgAssets, totalEquity: avgEquity, investedCapital: avgInvestedCapital },
    numerator: { revenue: rev, ebit, nopat, netProfit, operatingCashFlow },
    metrics: {
      roicPct: ratio(nopat, avgInvestedCapital),
      roaPct: ratio(netProfit, avgAssets),
      roePct: ratio(netProfit, avgEquity),
      assetTurnover: avgAssets > 0 ? round(rev / avgAssets) : null,
      cashReturnOnInvestedCapitalPct: ratio(operatingCashFlow, avgCapitalEmployed)
    },
    unavailableReasons: {
      roicPct: avgInvestedCapital <= 0 ? '平均投入资本不大于0，ROIC不适用' : null,
      roaPct: avgAssets <= 0 ? '平均总资产不大于0，ROA不适用' : null,
      roePct: avgEquity <= 0 ? '平均所有者权益不大于0，ROE不适用' : null
    },
    segments: segmentRows,
    note: '教学管理指标，不替代法定财务指标；需按真实企业会计科目、税率及有息负债口径校准。'
  };
}
function financialKpiPack({ openingBalanceSheet, closingBalanceSheet, incomeStatement, cashFlow = {}, taxRate = 0.25, periodDays = 90, invoices = [], segments = [] }) {
  const o = normalizeBS(openingBalanceSheet || {}, 'packOpening');
  const c = normalizeBS(closingBalanceSheet || {}, 'packClosing');
  const workingCapital = workingCapitalMetrics({
    revenue: incomeStatement?.revenue ?? 0, directCost: incomeStatement?.directCost ?? 0,
    accountsReceivable: c.accountsReceivable, inventory: c.inventory, accountsPayable: c.accountsPayable,
    prepayments: c.prepayments, accruedLiabilities: c.accruedLiabilities, periodDays, invoices
  });
  const capitalEfficiency = capitalEfficiencyMetrics({
    openingBalanceSheet: o, closingBalanceSheet: c, incomeStatement, cashFlow, taxRate, segments
  });
  const equityMovement = equityMovementStatement({
    opening: o, closing: c, netProfit: incomeStatement?.netProfit ?? 0,
    movements: {
      capitalContributions: round(c.shareCapital - o.shareCapital),
      dividends: 0,
      retainedEarningsAdjustments: round(c.retainedEarnings - o.retainedEarnings - (incomeStatement?.netProfit ?? 0)),
      otherEquityMovements: round(c.otherEquity - o.otherEquity)
    }
  });
  return { workingCapital, capitalEfficiency, equityMovement: { ...equityMovement, basis: 'inferred from opening/closing balances; not a substitute for transaction-level source records' }, balanceSheetReconciliation: c.balanceDifference };
}

module.exports={buildThreeStatements,workingCapitalMetrics,purchasePriceAllocation,goodwillImpairment,eliminateIntercompany,consolidateStatements,normalizeBS,equityMovementStatement,capitalEfficiencyMetrics,financialKpiPack};
